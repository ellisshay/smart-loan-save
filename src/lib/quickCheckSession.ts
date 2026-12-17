export const QUICK_CHECK_SESSION_KEY = "easymort_quick_check_session";

const ANSWER_KEYS = ["goal", "timing", "propertyType", "city", "value", "equity", "borrowers", "firstName", "phone", "income", "obligations", "balance", "currentPayment", "yearsLeft"] as const;

export type QuickCheckSession = Record<string, unknown> & { __token?: string };

export function readQuickCheckSession(): QuickCheckSession | null {
  try {
    const raw = sessionStorage.getItem(QUICK_CHECK_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as QuickCheckSession;
  } catch {
    return null;
  }
}

export function writeQuickCheckSession(draft: QuickCheckSession) {
  sessionStorage.setItem(QUICK_CHECK_SESSION_KEY, JSON.stringify(draft));
}

export function sessionAnswers(draft: QuickCheckSession | null): Record<string, unknown> {
  if (!draft) return {};
  const out: Record<string, unknown> = {};
  for (const key of ANSWER_KEYS) {
    if (draft[key] !== undefined) out[key] = draft[key];
  }
  return out;
}

export function stepFromList(steps: readonly string[], step: string | null): number {
  if (!step) return 0;
  const index = steps.indexOf(step);
  return index >= 0 ? index : 0;
}
