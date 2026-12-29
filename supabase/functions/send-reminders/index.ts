import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { sendEmail, wrapClient } from "../_shared/gmail.ts";
import { isTrustedJobCaller } from "../_shared/auth.ts";
import { progressOf, borrowers } from "../_shared/caseInfo.ts";
import { verifiedRecipient } from "../_shared/securityPolicy.ts";
import { isMissingSchema } from "../_shared/paymentAttempts.ts";
import {
  duePaymentReminder, remindersStopped, canRetryReminder, reminderEmail, intakeLink,
  PAYMENT_REMINDER_STAGES, REMINDER_MAX_HOURS, type ReminderKind, paymentRemindersSwitchedOn,
} from "../_shared/paymentReminders.ts";
import { notifyAdminIfReady } from "../_shared/readyNotice.ts";

// deno-lint-ignore no-explicit-any
type Admin = any;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// Runs on a schedule. Three independent parts:
// 1. one reminder per unfinished questionnaire, 48h after the last activity (as before);
// 2. payment reminders 24h, 72h and 7 days after the questionnaire was submitted;
// 3. a safety net for the "case ready for review" notice to the administrator.
// Parts 2 and 3 do nothing until their tables exist (migration 20261224120000).
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  if (!(await isTrustedJobCaller(req, admin as Admin))) return json({ error: "Unauthorized" }, 401);

  const optedOut = await optOuts(admin);
  const drafts = await draftReminders(admin, optedOut);
  const payment = await paymentReminders(admin, optedOut);
  const ready = await readySweep(admin);
  return json({ ok: true, sent: drafts, payment, ready });
});

// null: the opt-out table is not there yet, so payment reminders are not active.
async function optOuts(admin: Admin): Promise<Set<string> | null> {
  const { data, error } = await admin.from("reminder_optouts").select("user_id").limit(1000);
  return error ? null : new Set((data || []).map((r: { user_id: string }) => r.user_id));
}

async function draftReminders(admin: Admin, optedOut: Set<string> | null) {
  const cutoff = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  const { data: cases, error } = await admin.from("cases")
    .select("id, user_id, case_number, intake_data, emails_sent, status")
    .eq("intake_complete", false).lt("updated_at", cutoff).limit(50);
  if (error) { console.error("send-reminders: drafts not read", error.code ?? "error"); return 0; }
  let count = 0;
  for (const c of cases || []) {
    const sent = (c.emails_sent || {}) as Record<string, unknown>;
    if (sent.reminder_48h || c.status === "ClosedLost" || c.status === "ClosedWon" || optedOut?.has(c.user_id)) continue;
    const { data: profile } = await admin.from("profiles").select("*").eq("user_id", c.user_id).maybeSingle();
    const { data: ownerAuth } = await admin.auth.admin.getUserById(c.user_id);
    const to = verifiedRecipient(ownerAuth?.user);
    if (!to) continue;
    try {
      const name = borrowers(c.intake_data, profile)[0]?.firstName || "";
      // The link opens this case at the step where the client stopped.
      await sendEmail(to, "תזכורת: התיק שלך מחכה להשלמה", wrapClient(`שלום ${name}, עוד לא סיימת`, `<p>התיק שלך הושלם ב-<b>${progressOf(c.intake_data)}%</b>. כל מה שמילאת שמור, ואפשר להמשיך בדיוק מאותה נקודה.</p>`, "להמשך מהנקודה שבה עצרת", intakeLink(c.id)));
      sent.reminder_48h = new Date().toISOString();
      await admin.from("cases").update({ emails_sent: sent }).eq("id", c.id);
      count++;
    } catch { console.error("send-reminders: draft reminder failed", c.id); }
  }
  return count;
}

async function paymentReminders(admin: Admin, optedOut: Set<string> | null) {
  // Off unless the owner set PAYMENT_REMINDERS_ENABLED=true. Checked before any customer row is read.
  if (!paymentRemindersSwitchedOn(Deno.env.get("PAYMENT_REMINDERS_ENABLED"))) return { active: false, reason: "switched_off", sent: 0 };
  if (!optedOut) return { active: false, sent: 0 };
  const now = Date.now();
  const from = new Date(now - REMINDER_MAX_HOURS * 3_600_000).toISOString();
  const to = new Date(now - PAYMENT_REMINDER_STAGES[0].hours * 3_600_000).toISOString();
  const { data: cases, error } = await admin.from("cases")
    .select("id, user_id, case_number, intake_data, status, intake_complete, payment_succeeded, intake_completed_at")
    .eq("intake_complete", true).eq("payment_succeeded", false)
    .gte("intake_completed_at", from).lte("intake_completed_at", to)
    .order("intake_completed_at", { ascending: true }).order("id", { ascending: true }).limit(100);
  if (error) {
    if (!isMissingSchema(error)) console.error("send-reminders: unpaid cases not read", error.code ?? "error");
    return { active: false, sent: 0 };
  }
  let sent = 0, failed = 0;
  for (const c of cases || []) {
    const cancelRequested = await hasCancelRequest(admin, c.case_number);
    if (remindersStopped(c, optedOut.has(c.user_id), cancelRequested)) continue;
    const { data: rows, error: rowsErr } = await admin.from("case_reminders").select("id, kind, status, attempts").eq("case_id", c.id);
    if (rowsErr) return { active: false, sent };
    const list = (rows || []) as Array<{ id: string; kind: string; status: string; attempts: number }>;
    const retryable = list.filter((r) => canRetryReminder(r.status, r.attempts));
    const { send, skip } = duePaymentReminder(c.intake_completed_at, now, list.filter((r) => !retryable.includes(r)).map((r) => r.kind));
    if (!send) continue;

    const { data: ownerAuth } = await admin.auth.admin.getUserById(c.user_id);
    const recipient = verifiedRecipient(ownerAuth?.user);
    if (!recipient) continue;

    // Claim the reminder before sending: the unique (case, kind) key lets only one run through.
    const claim = await claimReminder(admin, c.id, send, retryable.find((r) => r.kind === send));
    if (!claim) continue;
    for (const kind of skip) {
      await admin.from("case_reminders").upsert({ case_id: c.id, kind, status: "skipped", updated_at: new Date().toISOString() }, { onConflict: "case_id,kind" });
    }
    try {
      const { data: profile } = await admin.from("profiles").select("first_name, last_name, email, phone").eq("user_id", c.user_id).maybeSingle();
      const mail = reminderEmail(send, borrowers(c.intake_data, profile)[0]?.firstName || "", c.case_number, c.id, claim.stop_token);
      await sendEmail(recipient, mail.subject, wrapClient(mail.title, mail.body, mail.ctaText, mail.ctaUrl));
      await admin.from("case_reminders").update({ status: "sent", sent_at: new Date().toISOString(), updated_at: new Date().toISOString(), last_error: null }).eq("id", claim.id);
      sent++;
    } catch {
      await admin.from("case_reminders").update({ status: "failed", last_error: "send_failed", updated_at: new Date().toISOString() }).eq("id", claim.id);
      failed++;
    }
  }
  return { active: true, sent, failed };
}

async function claimReminder(admin: Admin, caseId: string, kind: ReminderKind, retry?: { id: string; attempts: number }) {
  if (retry) {
    const { data } = await admin.from("case_reminders")
      .update({ status: "sending", attempts: retry.attempts + 1, updated_at: new Date().toISOString() })
      .eq("id", retry.id).eq("status", "failed").eq("attempts", retry.attempts).select("id, stop_token");
    return data?.[0] ?? null;
  }
  const { data, error } = await admin.from("case_reminders").insert({ case_id: caseId, kind, status: "sending" }).select("id, stop_token").single();
  return error ? null : data;
}

// A cancellation request that names this case stops its reminders.
async function hasCancelRequest(admin: Admin, caseNumber: string) {
  if (!caseNumber) return false;
  const { data } = await admin.from("cancellation_requests").select("id").ilike("case_number", caseNumber.replace(/[%_\\]/g, "")).limit(1);
  return !!data?.length;
}

// Cases whose 72-hour window started recently and whose administrator notice was not sent yet.
async function readySweep(admin: Admin) {
  const since = new Date(Date.now() - 7 * 24 * 3_600_000).toISOString();
  const { data: cases, error } = await admin.from("cases").select("id")
    .eq("payment_succeeded", true).eq("intake_complete", true).gte("sla_started_at", since).limit(50);
  if (error) return 0;
  let sent = 0;
  for (const c of cases || []) if ((await notifyAdminIfReady(admin, c.id)) === "sent") sent++;
  return sent;
}
