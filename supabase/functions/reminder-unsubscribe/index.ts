import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { adminClient } from "../_shared/auth.ts";

// Public: the link at the bottom of a payment reminder. The random token in that email is the only
// credential, it identifies one reminder, and the only thing it can do is stop reminders for that
// customer. Nothing about the customer or the case is returned.
const Body = z.object({ token: z.string().uuid() });
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    const admin = adminClient();
    const { data: reminder, error } = await admin.from("case_reminders").select("case_id").eq("stop_token", parsed.data.token).maybeSingle();
    if (error) return json({ error: "unavailable" }, 503);
    if (reminder) {
      const { data: c } = await admin.from("cases").select("user_id").eq("id", reminder.case_id).maybeSingle();
      if (c?.user_id) {
        const { error: saveErr } = await admin.from("reminder_optouts").upsert({ user_id: c.user_id }, { onConflict: "user_id", ignoreDuplicates: true });
        if (saveErr) return json({ error: "unavailable" }, 503);
      }
    }
    // The same answer whether or not the token is known.
    return json({ ok: true });
  } catch {
    return json({ error: "unavailable" }, 503);
  }
});
