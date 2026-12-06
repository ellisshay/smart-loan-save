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