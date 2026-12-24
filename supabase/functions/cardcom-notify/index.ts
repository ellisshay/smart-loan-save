import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { adminClient, tokenMatches } from "../_shared/auth.ts";
import { notifyAdminIfReady } from "../_shared/readyNotice.ts";
import { sendEmail, wrap, esc, ADMIN_EMAIL, SITE_URL } from "../_shared/gmail.ts";

// Cardcom server-to-server webhook ("WebHookUrl" / hidden report page).
// Cardcom POSTs the transaction result here; we NEVER trust it directly —
// we re-verify server-side via LowProfile/GetLpResult before marking the case paid.
// The token in the configured URL (?token=...) is the first gate; GetLpResult is the real one.

const AMOUNT = 3450;
const VERIFY_URL = "https://secure.cardcom.solutions/api/v11/LowProfile/GetLpResult";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ack = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const pickNumber = (obj: Record<string, unknown>, keys: string[]): number | null => {
  for (const k of Object.keys(obj ?? {})) {
    if (keys.some((key) => key.toLowerCase() === k.toLowerCase())) {
      const n = Number(obj[k]);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
};

const pickString = (obj: Record<string, unknown>, re: RegExp): string => {
  for (const k of Object.keys(obj ?? {})) {
    if (re.test(k)) return String(obj[k] ?? "");
  }
  return "";
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const admin = adminClient();

    const given = new URL(req.url).searchParams.get("token");
    if (!(await tokenMatches(admin, "cardcom_notify", given))) {
      console.error("cardcom-notify: invalid or missing token");
      return ack({ ok: false, reason: "unauthorized" }, 401);
    }

    const terminal = Number(Deno.env.get("CARDCOM_TERMINAL_NUMBER") || "");
    const apiName = Deno.env.get("CARDCOM_API_NAME") || "";
    const apiPassword = Deno.env.get("CARDCOM_API_PASSWORD") || "";
    if (!terminal || !apiName) {
      console.error("cardcom-notify: missing credentials");
      return ack({ ok: false, reason: "cardcom_not_configured" });
    }

    // Cardcom may POST JSON or form-encoded — accept both, extract LowProfileId only.
    const raw = await req.text();
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = Object.fromEntries(new URLSearchParams(raw));
    }
    const lowProfileId = String(payload.LowProfileId ?? payload.lowProfileId ?? "").trim();
    if (!lowProfileId) {
      console.error("cardcom-notify: missing LowProfileId");
      return ack({ ok: false, reason: "missing_low_profile_id" });
    }

    // Verify server-to-server — the webhook body alone is never trusted.
    const verifyRes = await fetch(VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        TerminalNumber: terminal,
        ApiName: apiName,
        ...(apiPassword ? { ApiPassword: apiPassword } : {}),
        LowProfileId: lowProfileId,
      }),
    });
    const result = await verifyRes.json().catch(() => ({}));
    if (result.ResponseCode !== 0) {
      // Declined or incomplete deal — ack so Cardcom stops retrying.
      console.log("cardcom-notify: not approved", { lowProfileId, code: result.ResponseCode });
      // Only a clear answer from Cardcom closes the page. An unreadable answer leaves it open, so the
      // next request for a payment page asks Cardcom about it instead of opening a second one.
      if (verifyRes.ok && typeof result.ResponseCode === "number") await markFailed(admin, lowProfileId, "not_completed");
      return ack({ ok: false, reason: "not_approved", responseCode: result.ResponseCode });
    }

    const caseId = String(result.ReturnValue ?? "");
    if (!UUID_RE.test(caseId)) {
      console.error("cardcom-notify: bad ReturnValue", caseId.slice(0, 60));
      return ack({ ok: false, reason: "missing_case" });
    }

    // Per Cardcom API v11 (LowProfileResult): the top-level ResponseCode only reports the API call.
    // The charge itself is approved only when TranzactionInfo.ResponseCode === 0 (ChargeOnly).
    const tranzactionInfo = (result.TranzactionInfo ?? null) as Record<string, unknown> | null;
    if (!tranzactionInfo || Number(tranzactionInfo.ResponseCode) !== 0) {
      console.log("cardcom-notify: transaction not approved", { lowProfileId, code: tranzactionInfo?.ResponseCode ?? null });
      await markFailed(admin, lowProfileId, "declined");
      return ack({ ok: false, reason: "not_approved" });
    }
    // The deal must belong to our terminal and be in ILS (CoinId 1).
    if (Number(tranzactionInfo.TerminalNumber ?? result.TerminalNumber) !== terminal || Number(tranzactionInfo.CoinId ?? 1) !== 1) {
      console.error("cardcom-notify: terminal or currency mismatch", { lowProfileId });
      return ack({ ok: false, reason: "terminal_or_currency_mismatch" });
    }
    const amount = pickNumber(tranzactionInfo, ["Amount"]);
    if (amount === null || Math.abs(amount - AMOUNT) > 0.01) {
      console.error("cardcom-notify: amount mismatch", amount);
      return ack({ ok: false, reason: "amount_mismatch" });
    }

    const { data: caseRow, error: caseErr } = await admin
      .from("cases")
      .select("id, status, payment_succeeded, case_number")
      .eq("id", caseId)
      .single();
    if (caseErr || !caseRow) {
      console.error("cardcom-notify: case not found", caseId);
      return ack({ ok: false, reason: "case_not_found" });
    }
    // Payment is allowed before intake completion, so the case may be in any pre-payment status.
    // Exactly one call per payment page gets the claim. Only that call may report a second charge,
    // so a repeated report about the same page is never mistaken for one.
    const claimed = await claimAttempt(admin, lowProfileId);
    if (caseRow.payment_succeeded) {
      console.log("cardcom-notify: already paid", caseId);
      if (claimed) await flagDuplicate(admin, caseId, String(caseRow.case_number ?? ""), lowProfileId, String(result.TranzactionId ?? ""));
      return ack({ ok: true, already: true });
    }

    const last4 = String(tranzactionInfo.Last4CardDigitsString ?? "").slice(-4) ||
      String(tranzactionInfo.Last4CardDigits ?? "").padStart(4, "0").slice(-4);
    const numOfPayments = pickNumber(result.UIValues ?? tranzactionInfo, ["NumOfPayments"]);
    const tranzactionId = String(result.TranzactionId ?? "");

    // Idempotent: only the call that actually flips payment_succeeded continues to the event and email.
    const { data: updated, error: updateErr } = await admin
      .from("cases")
      .update({
        status: "PaymentSucceeded",
        payment_succeeded: true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", caseId)
      .eq("payment_succeeded", false)
      .select("id");
    if (updateErr) throw updateErr;
    if (!updated?.length) {
      console.log("cardcom-notify: already paid (concurrent)", caseId);
      if (claimed) await flagDuplicate(admin, caseId, String(caseRow.case_number ?? ""), lowProfileId, tranzactionId);
      return ack({ ok: true, already: true });
    }

    const { error: evErr } = await admin.from("case_events").insert({
      case_id: caseId,
      event_name: "payment_succeeded",
      payload: {
        provider: "cardcom",
        amount: AMOUNT,
        low_profile_id: lowProfileId,
        tranzaction_id: tranzactionId,
        card_last4: last4,
        num_of_payments: numOfPayments,
      },
    });
    if (evErr) console.error("case_events insert failed", evErr);

    // Notify the client and admin by email (best-effort)
    // invoke() returns HTTP errors instead of throwing; log the status so a failed email is visible.
    try {
      const { error: mailErr } = await admin.functions.invoke("case-email", {
        body: { case_id: caseId, event: "payment_confirmed" },
      });
      if (mailErr) console.error("cardcom-notify: payment email failed", mailErr.name);
    } catch (e) {
      console.error("cardcom-notify: payment email failed", e instanceof Error ? e.name : "error");
    }

    // If the file is already complete, the 72-hour window has just started: tell the administrator once.
    await notifyAdminIfReady(admin, caseId);

    console.log("cardcom-notify: marked paid", { caseId, previousStatus: caseRow.status, lowProfileId });
    return ack({ ok: true });
  } catch (err) {
    console.error("cardcom-notify error", err instanceof Error ? err.name : "error");
    return ack({ ok: false, error: "internal_error" });
  }
});

// deno-lint-ignore no-explicit-any
type Admin = any;

// A page that ended without an approved charge. Only an open page changes, so a paid one never goes back.
async function markFailed(admin: Admin, lowProfileId: string, failureCode: string) {
  try {
    await admin.from("payment_attempts")
      .update({ status: "failed", failure_code: failureCode, updated_at: new Date().toISOString() })
      .eq("low_profile_id", lowProfileId).eq("status", "open");
  } catch {
    console.error("cardcom-notify: attempt not updated");
  }
}

// Marks the page as paid. True only for the one call that changed it; false when it was already
// marked, when there is no row for it, or when the table is not there yet.
async function claimAttempt(admin: Admin, lowProfileId: string): Promise<boolean> {
  try {
    const { data, error } = await admin.from("payment_attempts")
      .update({ status: "paid", updated_at: new Date().toISOString() })
      .eq("low_profile_id", lowProfileId).in("status", ["open", "closed", "failed"]).select("id");
    return !error && !!data?.length;
  } catch {
    return false;
  }
}

// A verified charge arrived for a case that is already paid, from a page nobody reported before.
// Unless that same page is the one that just paid the case (a parallel report), record a second charge
// and alert the administrator once so it can be refunded. Nothing is refunded here.
async function flagDuplicate(admin: Admin, caseId: string, caseNumber: string, lowProfileId: string, tranzactionId: string) {
  try {
    await new Promise((r) => setTimeout(r, 3000));
    const { data: own } = await admin.from("case_events").select("id")
      .eq("case_id", caseId).eq("event_name", "payment_succeeded").eq("payload->>low_profile_id", lowProfileId).limit(1);
    if (own?.length) return;
    const { data: flagged } = await admin.from("payment_attempts")
      .update({ status: "duplicate", updated_at: new Date().toISOString() })
      .eq("low_profile_id", lowProfileId).eq("status", "paid").select("id");
    if (!flagged?.length) return;
    await admin.from("case_events").insert({
      case_id: caseId, event_name: "payment_duplicate",
      payload: { provider: "cardcom", amount: AMOUNT, low_profile_id: lowProfileId, tranzaction_id: tranzactionId },
    });
    await sendEmail(ADMIN_EMAIL, `נדרש טיפול: חיוב נוסף בתיק ${caseNumber}`, wrap("התקבל חיוב נוסף בתיק שכבר שולם",
      `<p>בתיק <b dir="ltr">${esc(caseNumber)}</b> אומת חיוב נוסף של ${AMOUNT.toLocaleString("en-US")} ₪, אף שהתיק כבר סומן כשולם.</p>
<p>מספר עסקה בקרדקום: <b dir="ltr">${esc(tranzactionId)}</b>. יש לבדוק ולזכות את הלקוח במידת הצורך. המערכת אינה מבצעת זיכוי.</p>`,
      "לפתיחת התיק", `${SITE_URL}/admin/cases/${caseId}`));
  } catch {
    console.error("cardcom-notify: duplicate charge not flagged");
  }
}
