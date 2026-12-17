import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { adminClient, getCallerId, canAccessCase } from "../_shared/auth.ts";
import { sendEmail, wrapClient, SITE_URL } from "../_shared/gmail.ts";
import { verifiedRecipient } from "../_shared/securityPolicy.ts";
import { caseSummaryHtml, summaryCooldownLeft, type SummaryDoc } from "../_shared/caseSummary.ts";

const Body = z.object({
  case_id: z.string().uuid(),
  // Labels of the documents this case type needs; only used as display text for the owner's own email.
  docs: z.array(z.object({ type: z.string().max(60), label: z.string().max(120) })).max(40).default([]),
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const db = adminClient();
    const callerId = await getCallerId(req, db);
    if (!callerId) return json({ error: "unauthorized" }, 401);

    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: "invalid", fields: parsed.error.flatten().fieldErrors }, 400);
    const { case_id, docs } = parsed.data;
    if (!(await canAccessCase(db, callerId, case_id))) return json({ error: "forbidden" }, 403);

    const { data: c } = await db.from("cases")
      .select("id, user_id, case_number, case_type, intake_data, intake_complete, emails_sent")
      .eq("id", case_id).single();
    if (!c) return json({ error: "not_found" }, 404);

    // Always the case owner's confirmed sign-in address, never an address from the request or the form.
    const { data: owner } = await db.auth.admin.getUserById(c.user_id);
    const to = verifiedRecipient(owner?.user);
    if (!to) return json({ error: "no_verified_email" }, 409);

    const sent = (c.emails_sent || {}) as Record<string, unknown>;
    const wait = summaryCooldownLeft(sent.client_summary, Date.now());
    if (wait > 0) return json({ error: "too_soon", retry_after: wait }, 429);

    const { data: files } = await db.from("case_documents").select("doc_type, file_name").eq("case_id", case_id);
    const deferred: string[] = Array.isArray(c.intake_data?.deferred_docs) ? c.intake_data.deferred_docs : [];
    const rows: SummaryDoc[] = docs.map((d) => {
      const f = (files || []).find((x: { doc_type: string }) => x.doc_type === d.type);
      return { label: d.label, fileName: f?.file_name, state: f ? "uploaded" : deferred.includes(d.type) ? "deferred" : "missing" };
    });
    for (const f of files || []) if (!docs.some((d) => d.type === f.doc_type)) rows.push({ label: "מסמך נוסף", fileName: f.file_name, state: "uploaded" });

    const resume = c.intake_complete ? `${SITE_URL}/dashboard?caseId=${c.id}` : `${SITE_URL}/intake?caseId=${c.id}`;
    await sendEmail(to, `סיכום הפרטים שמסרת, תיק ${c.case_number}`,
      wrapClient("סיכום הפרטים בתיק שלך", caseSummaryHtml(c, rows), c.intake_complete ? "לאזור האישי" : "להמשך מאותה נקודה", resume));
    await db.from("cases").update({ emails_sent: { ...sent, client_summary: new Date().toISOString() } }).eq("id", case_id);
    return json({ ok: true });
  } catch (e) {
    console.error("case-summary-email error:", (e as Error).message);
    return json({ error: "send_failed" }, 500);
  }
});
