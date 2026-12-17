import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";
import { sendEmail, wrapClient, esc, SITE_URL } from "../_shared/gmail.ts";
import { verifiedRecipient } from "../_shared/securityPolicy.ts";
import { computeQuickResultFromSession, quickResultContinuationUrl, type ComputedQuickResult } from "../_shared/quickResult.ts";

const Body = z.object({
  token: z.string().uuid(),
});
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const nis = (v: number) => `${Math.round(v).toLocaleString("he-IL")} ₪`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const authHeader = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!authHeader) return json({ error: "unauthorized" }, 401);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: authData } = await db.auth.getUser(authHeader);
  const user = authData?.user;
  if (!user) return json({ error: "unauthorized" }, 401);
  const recipient = verifiedRecipient(user);
  if (!recipient) return json({ error: "unverified_email" }, 403);

  const p = Body.safeParse(await req.json().catch(() => ({})));
  if (!p.success) return json({ error: "invalid" }, 400);
  const token = p.data.token;
  const { data: s } = await db.from("quiz_sessions").select("id, user_id, quiz_data").eq("session_token", token).maybeSingle();
  const { data: c } = await db.from("consents").select("id").eq("session_token", token).eq("consent_type", "quick_check").limit(1);
  // A consented quick-check inquiry deliberately remains incomplete: it is not a full case.
  if (!s?.id || !c?.length) return json({ error: "unknown session" }, 403);
  if (s.user_id && s.user_id !== user.id) return json({ error: "forbidden" }, 403);

  const { data: rates } = await db.from("market_rates")
    .select("prime,fixed_not_linked,fixed_linked,variable_5,cpi_annual")
    .order("updated_at", { ascending: false }).limit(1).maybeSingle();
  const computed = computeQuickResultFromSession(s.quiz_data, rates);
  if (!computed) return json({ error: "unknown session" }, 403);

  if (!s.user_id) {
    await db.from("quiz_sessions").update({ user_id: user.id }).eq("id", s.id).is("user_id", null);
  }

  const rows = computed.mixes.map((m) => `<li><strong>${esc(m.name)}</strong> (חשיפה לשינויים: ${esc(m.risk)}): החזר חודשי ${nis(m.monthly)}, החזר כולל ${nis(m.total)}</li>`).join("");
  const body = `${computed.first_name ? `שלום ${esc(computed.first_name)},<br>` : ""}
${computed.ltv !== null ? `אחוז מימון: ${computed.ltv.toFixed(0)}%<br>` : ""}${computed.dti !== null ? `יחס החזר להכנסה: ${computed.dti.toFixed(0)}%<br>` : ""}
<ul>${rows}</ul><small>הערכה לפי ריביות ממוצעות שמפורסמות על ידי בנק ישראל. התנאים הסופיים נקבעים על ידי הבנק.</small>`;
  // Save the request before sending, so a provider failure never loses it. Retrying the same check and
  // address updates one row. Saving is best effort: if it fails, the email is still attempted.
  const requestId = await saveRequest(db, token, recipient, computed);
  if (requestId === "too_many") return json({ error: "too many attempts" }, 429);
  try {
    await sendEmail(recipient, "תוצאת בדיקת המשכנתא שלך – EASY MORTE", wrapClient("תוצאת בדיקת המשכנתא שלך", body, "ממשיכים לפתיחת תיק ומכרז בנקים", quickResultContinuationUrl(SITE_URL, token)));
  } catch (e) {
    console.error("send-quick-result: provider failed", e instanceof Error ? e.name : "error");
    await markRequest(db, requestId, { status: "failed", last_error: "provider_failed" });
    return json({ error: "send failed", saved: Boolean(requestId) }, 502);
  }
  await markRequest(db, requestId, { status: "sent", last_error: null, sent_at: new Date().toISOString() });
  return json({ ok: true });
});

const MAX_ATTEMPTS = 5;

// deno-lint-ignore no-explicit-any
async function saveRequest(db: any, token: string, recipient: string, payload: ComputedQuickResult): Promise<string | null | "too_many"> {
  try {
    const email = recipient.toLowerCase();
    const { data: existing } = await db.from("quick_result_requests")
      .select("id, attempts, status").eq("session_token", token).eq("email", email).maybeSingle();
    if (existing?.id) {
      if (existing.status !== "sent" && existing.attempts >= MAX_ATTEMPTS) return "too_many";
      const { error } = await db.from("quick_result_requests")
        .update({ payload, status: "pending", attempts: existing.attempts + 1, updated_at: new Date().toISOString() })
        .eq("id", existing.id);
      return error ? null : existing.id;
    }
    const { data: row, error } = await db.from("quick_result_requests")
      .insert({ session_token: token, email, payload, status: "pending", attempts: 1 })
      .select("id").single();
    return error || !row?.id ? null : row.id;
  } catch {
    console.error("send-quick-result: request not saved");
    return null;
  }
}

// deno-lint-ignore no-explicit-any
async function markRequest(db: any, id: string | null | "too_many", patch: Record<string, unknown>) {
  if (!id || id === "too_many") return;
  try {
    await db.from("quick_result_requests").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
  } catch {
    console.error("send-quick-result: status not saved");
  }
}
