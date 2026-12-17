import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { adminClient, getCallerId } from "../_shared/auth.ts";
import { canContinueQuickCheck } from "../_shared/securityPolicy.ts";

const Body = z.object({ token: z.string().uuid() });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const db = adminClient();
  const callerId = await getCallerId(req, db);
  if (!callerId) return json({ error: "unauthorized" }, 401);

  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return json({ error: "invalid", fields: parsed.error.flatten().fieldErrors }, 400);

  const { data: session } = await db.from("quiz_sessions")
    .select("id, user_id, quiz_data")
    .eq("session_token", parsed.data.token)
    .maybeSingle();
  const { data: consent } = await db.from("consents")
    .select("id")
    .eq("session_token", parsed.data.token)
    .eq("consent_type", "quick_check")
    .limit(1);

  if (!canContinueQuickCheck(session?.user_id, callerId, Boolean(consent?.length))) {
    return json({ error: "forbidden" }, 403);
  }

  const quizData = session.quiz_data && typeof session.quiz_data === "object" ? session.quiz_data : {};
  const answers = (quizData as Record<string, unknown>).quick_check;
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) {
    return json({ error: "unknown_session" }, 403);
  }

  return json({ ok: true, answers });
});
