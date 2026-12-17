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