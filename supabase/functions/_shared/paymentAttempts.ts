// Pure rules for payment attempts (one row per Cardcom payment page), shared by the payment
// functions and their regression tests. No network or database access here.

export const PAYMENT_AMOUNT = 3450;
/** A page that is still being created by another request is treated as live for this long. */
export const RESERVATION_SECONDS = 90;
const RESERVED_PREFIX = "pending:";

export const reservedId = (uuid: string) => `${RESERVED_PREFIX}${uuid}`;
export const isReserved = (lowProfileId: string) => lowProfileId.startsWith(RESERVED_PREFIX);

/**
 * How long an unpaid Cardcom payment page may still take a charge. Cardcom's documentation
 * ("ביטול קוד פרופיל נמוך לעסקה") states that a page expires at most 24 hours after it was requested;
 * the terminal's own TimeOut setting can only shorten this. One hour is added as a margin.
 * The API (v11) has no call that reports whether a page is still open, so age is the only proof.
 */
export const PAGE_CAN_CHARGE_HOURS = 25;
/** Rows that never reached the client, were found expired, or were released by an administrator. */
const NOT_LIVE_CODES = ["create_failed", "abandoned", "expired", "admin_released"];

export type PageRow = {
  id: string; low_profile_id: string; status: string; created_at: string;
  page_url?: string | null; failure_code?: string | null;
};

/**
 * The newest payment page of a case that may still take a charge, or whose outcome is not settled.
 * An open page counts at any age (its charge may have gone through unreported); a page marked failed
 * or closed counts while it is young enough to still accept a card. null: no such page.
 */
export function livePage(rows: readonly PageRow[], now: number): PageRow | null {
  const live = rows.filter((r) => {
    if (isReserved(r.low_profile_id) || NOT_LIVE_CODES.includes(String(r.failure_code ?? ""))) return false;
    if (r.status === "open") return true;
    if (r.status !== "failed" && r.status !== "closed") return false;
    return !pageExpired(r, now);
  });
  live.sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));
  return live[0] ?? null;
}

/** True only when the page is provably too old to charge. An unreadable date counts as not expired. */
export function pageExpired(page: { created_at: string }, now: number) {
  const ageHours = (now - Date.parse(page.created_at)) / 3_600_000;
  return Number.isFinite(ageHours) && ageHours >= PAGE_CAN_CHARGE_HOURS;
}

const CARDCOM_PAGE_RE = /^https:\/\/secure\.cardcom\.solutions\//;

export type ProviderState = "approved" | "not_paid" | "unknown";
export type OpenAttempt = { low_profile_id: string; created_at: string };
export type NextStep =
  | { action: "open_new" }
  | { action: "close_then_open"; closeAs: "closed" | "failed"; failureCode?: string }
  | { action: "ask_provider" }
  | { action: "reuse"; url: string; lowProfileId: string }
  | { action: "refuse"; error: "payment_in_progress" | "payment_pending_verification" | "payment_status_unknown" | "payment_page_open"; status: 409 | 503 };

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

/**
 * What to do once the provider answered about the earlier page. An unclear answer never opens a page.
 * An unpaid page that can still take a charge is handed to the client again instead of opening a second
 * one, so a case never has two pages that can both be paid. A new page opens only once the earlier one
 * is provably expired.
 */
export function afterProviderAnswer(state: ProviderState, page: PageRow, now: number): NextStep {
  if (state === "approved") return { action: "refuse", error: "payment_pending_verification", status: 409 };
  if (state === "unknown") return { action: "refuse", error: "payment_status_unknown", status: 503 };
  if (pageExpired(page, now)) return { action: "close_then_open", closeAs: "closed", failureCode: "expired" };
  if (page.page_url && CARDCOM_PAGE_RE.test(page.page_url)) return { action: "reuse", url: page.page_url, lowProfileId: page.low_profile_id };
  // The page may still be payable, but its address is not on record: only an administrator can release it.
  return { action: "refuse", error: "payment_page_open", status: 409 };
}

/** Postgres/PostgREST answers that mean the table or column does not exist yet (migration not applied). */
export function isMissingSchema(error: { code?: string } | null | undefined) {
  return !!error && ["42P01", "42703", "PGRST204", "PGRST205"].includes(String(error.code));
}
