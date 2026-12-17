import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCallerId, isAdminUser } from "../_shared/auth.ts";
import { sendEmail, wrapClient, SITE_URL, esc } from "../_shared/gmail.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const callerId = await getCallerId(req, supabase as any);
    if (!callerId) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const { offer_id, lead_id } = await req.json().catch(() => ({}));

    if (!lead_id || !offer_id) {
      return new Response(
        JSON.stringify({ error: "Missing lead_id" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const callerIsAdmin = await isAdminUser(supabase as any, callerId);
    if (!callerIsAdmin) {
      const [{ data: advisorRole }, { data: purchase }] = await Promise.all([
        supabase.from("user_roles").select("user_id").eq("user_id", callerId).eq("role", "advisor").maybeSingle(),
        supabase.from("lead_purchases").select("id").eq("advisor_id", callerId).eq("lead_id", lead_id).maybeSingle(),
      ]);
      if (!advisorRole || !purchase) {
        return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }

    // Get lead → client_id
    const { data: lead } = await supabase
      .from("leads")
      .select("client_id")
      .eq("id", lead_id)
      .single();

    if (!lead) {
      return new Response(
        JSON.stringify({ error: "Lead not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: offer } = await supabase
      .from("offers")
      .select("advisor_id, lead_id")
      .eq("id", offer_id)
      .maybeSingle();
    if (!offer || offer.lead_id !== lead_id || (offer.advisor_id !== callerId && !(await isAdminUser(supabase as any, callerId)))) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    // Get client profile for email
    const { data: profile } = await supabase
      .from("profiles")
      .select("email, first_name")
      .eq("user_id", lead.client_id)
      .single();

    if (!profile?.email) {
      return new Response(
        JSON.stringify({ error: "Client email not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const clientName = esc(profile.first_name || "לקוח/ה יקר/ה");

    const htmlBody = wrapClient(`שלום ${clientName}, התקבלה הצעת משכנתא חדשה`, `
        <p>פרטי ההצעה המלאים זמינים לצפייה באזור האישי שלך באתר.</p>`, "לצפייה בהצעות", `${SITE_URL}/dashboard/offers`);

    await sendEmail(profile.email, "יש לך הצעה חדשה מ-EASY MORTE!", htmlBody);

    return new Response(
      JSON.stringify({ success: true }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("notify-client-offer error:", error);
    return new Response(
      JSON.stringify({ error: "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
