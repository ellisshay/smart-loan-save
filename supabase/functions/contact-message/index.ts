import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { sendEmail, wrap, ADMIN_EMAIL } from "../_shared/gmail.ts";
import { handleContact, contactEmailBody, type ContactRow } from "../_shared/contactMessage.ts";

// #13: the /contact form. Saves the message first, then notifies ADMIN_EMAIL (info@easymorte.co.il).
// The browser shows "sent" only when this returns saved: true.
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ saved: false, error: "method" }, 405);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const cols = "id, notify_status, notify_attempts, name, phone, email, message, source_path";
  const raw = await req.json().catch(() => ({}));

  const r = await handleContact(raw, {
    async findByRequest(requestId) {
      const { data, error } = await db.from("contact_messages").select(cols).eq("request_id", requestId).maybeSingle();
      if (error) throw new Error("read");
      return (data as ContactRow | null) ?? null;
    },
    async insert(input) {
      const { data, error } = await db.from("contact_messages").insert(input).select(cols).single();
      if (error?.code === "23505") return "duplicate";
      if (error || !data) throw new Error("insert");
      return data as ContactRow;
    },
    async countRecentByPhone(phone) {
      const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { count, error } = await db.from("contact_messages").select("id", { count: "exact", head: true })
        .eq("phone", phone).gte("created_at", since);
      if (error) throw new Error("count");
      return count ?? 0;
    },
    async claimNotify(id, maxAttempts) {
      const { data, error } = await db.rpc("claim_contact_notify", { _id: id, _max_attempts: maxAttempts });
      if (error) throw new Error("claim");
      return typeof data === "number" ? data : null;
    },
    async finishNotify(id, patch) {
      const now = new Date().toISOString();
      const { data, error } = await db.from("contact_messages").update({
        ...patch,
        updated_at: now,
        ...(patch.notify_status === "sent" ? { notified_at: now } : {}),
      }).eq("id", id).eq("notify_status", "sending").select("id");
      if (error || !data || data.length !== 1) throw new Error("finish");
    },
    async notify(input) {
      await sendEmail(ADMIN_EMAIL, `פנייה חדשה מהאתר: ${input.name}`, wrap("פנייה חדשה מטופס צור קשר", contactEmailBody(input)));
    },
  });
  // 5xx: not saved. 200 with an error: saved, but the notification state needs a look.
  if (r.body.error) console.error("contact-message:", r.status, r.body.error);
  return json(r.body, r.status);
});
