import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { CONSENT_VERSIONS } from "@/lib/privacy";
import { quickCheckContactSchema } from "@/lib/quickCheckContact";
import { readQuickCheckSession, writeQuickCheckSession } from "@/lib/quickCheckSession";
import { trackEvent } from "@/lib/analytics";

const STORE = "easymort_quick_check";

export interface QuickCheckContactInput { firstName: string; phone: string; consent: boolean }

/** A Hebrew message when the contact details or consent are missing, otherwise null. */
export function quickCheckContactError(input: QuickCheckContactInput): string | null {
  const contact = quickCheckContactSchema.safeParse(input);
  if (!contact.success) return contact.error.issues[0]?.message || "יש להשלים שם וטלפון";
  if (!input.consent) return "כדי לשמור את התוצאה יש לאשר את שמירת הפרטים";
  return null;
}

/**
 * Saves the quick check as a first inquiry. The only place it is saved on the server, and only
 * with contact details and the visitor's consent. Returns the inquiry token.
 */
export async function saveQuickCheckInquiry(answers: Record<string, unknown>, input: QuickCheckContactInput): Promise<string> {
  const invalid = quickCheckContactError(input);
  if (invalid) throw new Error(invalid);
  const contact = quickCheckContactSchema.parse(input);
  const full: Record<string, unknown> = { ...answers, ...contact };
  const { data: token, error } = await supabase.rpc("save_quick_check_inquiry", { _answers: full as Json, _consent_version: CONSENT_VERSIONS.quick_check, _ua: navigator.userAgent });
  if (error || !token) throw new Error("לא הצלחנו לשמור את התוצאה כרגע. נסו שוב בעוד רגע.");
  localStorage.setItem(STORE, JSON.stringify({ token, answers: full }));
  writeQuickCheckSession({ ...(readQuickCheckSession() || {}), ...full, __token: String(token) });
  trackEvent("generate_lead", { goal: full.goal });
  return String(token);
}
