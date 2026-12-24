// Pure rules for payment attempts (one row per Cardcom payment page), shared by the payment
// functions and their regression tests. No network or database access here.

export const PAYMENT_AMOUNT = 3450;
/** A page that is still being created by another request is treated as live for this long. */
export const RESERVATION_SECONDS = 90;
const RESERVED_PREFIX = "pending:";

export const reservedId = (uuid: string) => `${RESERVED_PREFIX}${uuid}`;
export const isReserved = (lowProfileId: string) => lowProfileId.startsWith(RESERVED_PREFIX);

export type ProviderState = "approved" | "not_paid" | "unknown";
export type OpenAttempt = { low_profile_id: string; created_at: string };
export type NextStep =
  | { action: "open_new" }
  | { action: "close_then_open"; closeAs: "closed" | "failed"; failureCode?: string }
  | { action: "ask_provider" }
  | { action: "refuse"; error: "payment_in_progress" | "payment_pending_verification" | "payment_status_unknown"; status: 409 | 503 };

/** What to do with a request for a payment page, before the provider was asked about an earlier page. */
export function beforeNewPage(previous: OpenAttempt | null, now: number): NextStep {
  if (!previous) return { action: "open_new" };
  if (!isReserved(previous.low_profile_id)) return { action: "ask_provider" };
  const ageSeconds = (now - new Date(previous.created_at).getTime()) / 1000;
  // Another request (second click, second tab, refresh) is creating a page right now.
  if (ageSeconds >= 0 && ageSeconds < RESERVATION_SECONDS) {
    return { action: "refuse", error: "payment_in_progress", status: 409 };
  }
  return { action: "close_then_open", closeAs: "failed", failureCode: "abandoned" };
}

/** What to do once the provider answered about the earlier page. An unclear answer never opens a page. */
export function afterProviderAnswer(state: ProviderState): NextStep {
  if (state === "approved") return { action: "refuse", error: "payment_pending_verification", status: 409 };
  if (state === "unknown") return { action: "refuse", error: "payment_status_unknown", status: 503 };
  return { action: "close_then_open", closeAs: "closed" };
}

/** Postgres/PostgREST answers that mean the table or column does not exist yet (migration not applied). */
export function isMissingSchema(error: { code?: string } | null | undefined) {
  return !!error && ["42P01", "42703", "PGRST204", "PGRST205"].includes(String(error.code));
}
