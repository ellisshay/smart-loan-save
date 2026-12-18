// Pure policy helpers shared by request handlers and regression tests.
export function callerHistory(value: unknown, maxLength = 2000) {
  if (!Array.isArray(value)) return [];
  return value.slice(-10)
    .filter((turn) => turn?.role === "user" && typeof turn.content === "string")
    .map((turn) => ({ role: "user" as const, content: turn.content.slice(0, maxLength) }));
}

export function verifiedRecipient(user: { email?: string; email_confirmed_at?: string } | null | undefined) {
  return user?.email_confirmed_at && user.email ? user.email : null;
}

export function canContinueQuickCheck(sessionUserId: string | null | undefined, callerId: string | null, hasConsent: boolean) {
  return Boolean(callerId && sessionUserId === callerId && hasConsent);
}

export function ownsDocumentPath(path: string, userId: string, caseId: string) {
  return path.startsWith(`${userId}/${caseId}/`) && !path.split("/").some((part) => part === "." || part === "..");
}

export function documentOutcome<T extends "verified" | "review" | "rejected">(outcome: T, ownerIsAdmin: boolean): T | "review" {
  return ownerIsAdmin && outcome === "verified" ? "review" : outcome;
}

export function canSendCaseEvent(event: string, trustedStaff: boolean, intakeComplete: boolean) {
  if (event === "tender_update" || event === "status_update") return trustedStaff;
  return event !== "intake_complete" || intakeComplete;
}

const STAFF_ROLES = new Set(["admin", "operations", "mortgage_advisor", "supervisor"]);
const ASSIGNED_ADVISOR_ROLES = new Set(["advisor", "mortgage_advisor", "operations", "supervisor"]);

export function hasStaffRole(roles: readonly string[]) {
  return roles.some((role) => STAFF_ROLES.has(role));
}

export function isAuthorizedCaseStaff(roles: readonly string[], isAssignedAdvisor: boolean) {
  if (roles.includes("admin")) return true;
  return isAssignedAdvisor && roles.some((role) => ASSIGNED_ADVISOR_ROLES.has(role));
}

export function canGenerateSubmissionDoc(isOwner: boolean, isStaff: boolean, paymentSucceeded: boolean) {
  if (isStaff) return true;
  return isOwner && paymentSucceeded;
}

export function verifiedCancelRecipient(
  user: { email?: string; email_confirmed_at?: string } | null | undefined,
  contact: string,
) {
  const verified = verifiedRecipient(user);
  if (!verified) return null;
  return verified.trim().toLowerCase() === contact.trim().toLowerCase() ? verified : null;
}

export function resolveInvoiceDelivery(verifiedOwnerEmail: string | null) {
  if (verifiedOwnerEmail) return { isSendByEmail: true, email: verifiedOwnerEmail };
  return { isSendByEmail: false, email: null };
}

// Text the customer sees for each bank status. Mirrors BANK_STATUSES[status].client in src/lib/tender.ts (parity is tested).
export const TENDER_CLIENT_STATUS: Record<string, string> = {
  submitted: "הבקשה שלכם הועברה לבנק לבדיקה.",
  waiting: "הבנק בודק את הבקשה. נעדכן ברגע שתתקבל תשובה.",
  docs_needed: "הבנק ביקש מסמך נוסף. נעדכן אתכם מה נדרש.",
  principle_approval: "התקבל אישור עקרוני מהבנק.",
  offer_received: "התקבלה הצעה מהבנק.",
  negotiation: "אנחנו עובדים מול הבנק על שיפור תנאי המשכנתא.",
  improved_offer: "התקבלה הצעה משופרת מהבנק.",
  final_offer: "התקבלה הצעה מעודכנת מהבנק והיא זמינה לצפייה.",
  rejected: "הבנק לא הציע תנאים מתאימים בשלב זה. אנחנו ממשיכים מול הבנקים האחרים.",
  client_selected: "בחרתם בהצעה של בנק זה. אנחנו מתקדמים לביצוע.",
  closed: "הטיפול מול בנק זה הסתיים.",
};
export const TENDER_UPDATE_FALLBACK = "יש עדכון חדש בתיק שלך.";

/** Tender update email text is built only from the saved bank and status, never from request text. */
export function tenderUpdateMessage(bankName: string | null | undefined, status: string | null | undefined) {
  const text = status ? TENDER_CLIENT_STATUS[status] : undefined;
  if (!text) return TENDER_UPDATE_FALLBACK;
  return `${bankName?.trim() || "הבנק"}: ${text}`;
}

type Field = "text" | "number";
const DOC_FIELDS: Record<string, Field> = { doc_type: "text", file_name: "text" };
const EVENT_FIELDS: Record<string, Record<string, Field>> = {
  case_created: { case_type: "text" },
  case_submitted: {},
  docs_uploaded: DOC_FIELDS,
  doc_uploaded: DOC_FIELDS,
  intake_updated: { step: "text" },
  mix_selected: { mix: "text" },
  offer_submitted: { bank_name: "text", interest_rate: "number", monthly_payment: "number", track_type: "text", loan_period: "number" },
  status_changed: {},
  lead_created: { property_area: "text", purpose: "text", income_range: "text" },
};
const STAFF_ONLY_EVENTS = new Set(["offer_submitted", "status_changed"]);

export function isKnownCaseEvent(event: unknown): event is string {
  return typeof event === "string" && Object.prototype.hasOwnProperty.call(EVENT_FIELDS, event);
}

/** Events that describe staff work cannot be written into a case history by its owner. */
export function canLogCaseEvent(event: string, isStaff: boolean) {
  return isKnownCaseEvent(event) && (isStaff || !STAFF_ONLY_EVENTS.has(event));
}

/** Keeps only the fields an event is known to carry, as short plain values. Everything else is dropped. */
export function eventPayload(event: string, payload: unknown): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (!isKnownCaseEvent(event) || !payload || typeof payload !== "object" || Array.isArray(payload)) return out;
  for (const [key, kind] of Object.entries(EVENT_FIELDS[event])) {
    const v = (payload as Record<string, unknown>)[key];
    if (typeof v !== "string" && typeof v !== "number") continue;
    if (kind === "number") {
      const n = Number(v);
      if (v !== "" && Number.isFinite(n)) out[key] = n;
    } else {
      // deno-lint-ignore no-control-regex
      const text = String(v).replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 120);
      if (text) out[key] = text;
    }
  }
  return out;
}
