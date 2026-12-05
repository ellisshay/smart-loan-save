import { supabase } from "@/integrations/supabase/client";

export type ContactForm = { name: string; phone: string; email: string; message: string; website: string };
export type ContactOutcome = "saved" | "error" | "too_many";

/**
 * Sends the /contact form to the contact-message function. Returns "saved" only when the server
 * confirms the message was stored (saved: true), even if its email notification failed.
 */
export async function submitContactMessage(requestId: string, form: ContactForm, path = "/contact"): Promise<ContactOutcome> {
  try {
    const { data, error } = await supabase.functions.invoke("contact-message", {
      body: { request_id: requestId, ...form, source_path: path },
    });
    if (data?.saved === true && !error) return "saved";
    const status = (error as { context?: { status?: number } } | null)?.context?.status;
    return status === 429 ? "too_many" : "error";
  } catch {
    return "error";
  }
}
