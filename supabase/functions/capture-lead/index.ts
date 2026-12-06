import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

// Retired: public inquiries use save_quick_check_inquiry with consent.
// This legacy endpoint must never provision confirmed accounts or profiles.
Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  return new Response(JSON.stringify({ error: "This endpoint is no longer available" }), {
    status: 410, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
