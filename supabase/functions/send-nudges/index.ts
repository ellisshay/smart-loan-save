import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

// Switched off. This job used to simulate WhatsApp reminders: nothing was ever delivered, yet each
// run was logged as sent. Real reminders are emails from send-reminders. The function stays only so
// that a schedule still pointing at it gets a clear answer; it reads nothing and sends nothing.
Deno.serve((req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  return new Response(JSON.stringify({ ok: true, disabled: true, sent: 0 }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
