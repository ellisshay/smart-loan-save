import { supabase } from "@/integrations/supabase/client";
import { hasConsent, logAudit } from "@/lib/privacy";
import { ISRAELI_BANKS } from "@/types/intake";
import type { CaseStatus } from "@/types/admin";

/**
 * Staff actions on a case's status. The customer is notified only after the database
 * accepted the change, so a failed save can never send a misleading status email.
 */

// Flat result shapes: this project compiles without strictNullChecks, where unions on `ok` do not narrow.
export type StatusChangeResult = { ok: boolean; error?: string };

export async function changeCaseStatus(caseId: string, status: CaseStatus): Promise<StatusChangeResult> {
  const { error } = await supabase.from("cases").update({ status }).eq("id", caseId);
  if (error) return { ok: false, error: error.message || "העדכון לא נשמר" };
  supabase.functions.invoke("case-email", { body: { case_id: caseId, event: "status_update" } }).catch(console.error);
  return { ok: true };
}

/** How the file reached the bank. Nothing is sent from the site; staff record what they did. */
export const SEND_TO_BANK_METHODS = [
  { value: "bank_portal", label: "פורטל הבנק" },
  { value: "office_email", label: "מייל מתיבת המשרד" },
  { value: "in_person", label: "מסירה ביד" },
  { value: "other", label: "אחר" },
] as const;

export type SendToBankMethod = (typeof SEND_TO_BANK_METHODS)[number]["value"];

export interface SentToBankInput {
  bank: string;
  /** Free-text bank name, required when bank is "אחר". */
  otherBank?: string;
  /** YYYY-MM-DD, local date the file was sent. */
  sentOn: string;
  method: SendToBankMethod | "";
}

export function todayIsoDate(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Returns a Hebrew error for the first invalid field, or null when the record is complete. */
export function validateSentToBank(input: SentToBankInput, today = todayIsoDate()): string | null {
  if (!input.bank || !(ISRAELI_BANKS as readonly string[]).includes(input.bank)) return "בחרו בנק";
  if (input.bank === "אחר" && (input.otherBank ?? "").trim().length < 2) return "כתבו את שם הבנק";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.sentOn) || Number.isNaN(Date.parse(input.sentOn))) return "בחרו תאריך שליחה";
  if (input.sentOn > today) return "תאריך השליחה לא יכול להיות בעתיד";
  if (!SEND_TO_BANK_METHODS.some((m) => m.value === input.method)) return "בחרו דרך שליחה";
  return null;
}

export type SentToBankResult = {
  ok: boolean;
  auditLogged?: boolean;
  reason?: "invalid" | "no_consent" | "save_failed";
  error?: string;
};

/**
 * Records that staff sent the file to a bank outside the site: checks the separate bank
 * consent, saves the status, writes the details to the audit log, and only then notifies
 * the customer. No email is sent to the bank.
 */
export async function markSentToBank(caseId: string, ownerId: string, input: SentToBankInput): Promise<SentToBankResult> {
  const invalid = validateSentToBank(input);
  if (invalid) return { ok: false, reason: "invalid", error: invalid };

  const bank = input.bank === "אחר" ? (input.otherBank ?? "").trim() : input.bank;
  const metadata = { bank, sent_on: input.sentOn, method: input.method };

  if (!(await hasConsent(ownerId, "bank_data_transfer"))) {
    await logAudit("share_with_bank", { caseId, objectType: "case", objectId: caseId, success: false, metadata: { ...metadata, reason: "no_consent" } });
    return { ok: false, reason: "no_consent", error: "הלקוח טרם אישר העברת מידע לבנקים." };
  }

  const { error } = await supabase.from("cases").update({ status: "SentToBank" }).eq("id", caseId);
  if (error) {
    await logAudit("share_with_bank", { caseId, objectType: "case", objectId: caseId, success: false, metadata: { ...metadata, reason: "save_failed" } });
    return { ok: false, reason: "save_failed", error: error.message || "העדכון לא נשמר" };
  }

  const auditLogged = await logAudit("share_with_bank", { caseId, objectType: "case", objectId: caseId, metadata });
  supabase.functions.invoke("case-email", { body: { case_id: caseId, event: "status_update" } }).catch(console.error);
  return { ok: true, auditLogged };
}
