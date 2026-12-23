/**
 * GA4 and Google Ads measurement.
 * - Off unless VITE_GA4_ID or VITE_GOOGLE_ADS_ID is set.
 * - Nothing loads before the visitor accepts measurement cookies (CookieConsent).
 * - Never on staff areas or document pages.
 * - Only whitelisted, non-identifying fields leave the browser: no name, phone, email, ID number,
 *   questionnaire amounts or case ID. Page addresses lose their query string and any ID in the path.
 */
/** Conversion value reported to Google Ads only. The charged amount is set by the payment functions. */
const MORTGAGE_PRICE_ILS = 3450;

type Env = Record<string, string | undefined>;
const env = (): Env => (import.meta.env as unknown as Env) ?? {};

export interface AnalyticsConfig { ga4Id?: string; adsId?: string; adsLeadLabel?: string; adsPurchaseLabel?: string }

const ID = /^[A-Z]{1,3}-[A-Z0-9]{4,20}$/;
const LABEL = /^[A-Za-z0-9_-]{4,64}$/;

export function analyticsConfig(e: Env = env()): AnalyticsConfig {
  const pick = (v: string | undefined, re: RegExp) => (v && re.test(v.trim()) ? v.trim() : undefined);
  return {
    ga4Id: pick(e.VITE_GA4_ID, ID),
    adsId: pick(e.VITE_GOOGLE_ADS_ID, ID),
    adsLeadLabel: pick(e.VITE_GOOGLE_ADS_LEAD_LABEL, LABEL),
    adsPurchaseLabel: pick(e.VITE_GOOGLE_ADS_PURCHASE_LABEL, LABEL),
  };
}

export const analyticsConfigured = (c: AnalyticsConfig = analyticsConfig()) => !!(c.ga4Id || c.adsId);

// ---- consent -------------------------------------------------------------
export const CONSENT_KEY = "easymort_cookie_consent";
/** Window event that reopens the cookie choice (footer link "הגדרות עוגיות"). */
export const OPEN_COOKIE_SETTINGS = "easymort:open-cookie-settings";
export const COOKIE_CONSENT_VERSION = "2026-12";
export type CookieChoice = "granted" | "denied";

export function readCookieChoice(): CookieChoice | null {
  try {
    const v = JSON.parse(localStorage.getItem(CONSENT_KEY) || "null");
    return v && v.version === COOKIE_CONSENT_VERSION && (v.choice === "granted" || v.choice === "denied") ? v.choice : null;
  } catch {
    return null;
  }
}

export function saveCookieChoice(choice: CookieChoice) {
  try { localStorage.setItem(CONSENT_KEY, JSON.stringify({ choice, version: COOKIE_CONSENT_VERSION, at: new Date().toISOString() })); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent("easymort:cookie-choice", { detail: choice }));
}

// ---- where measurement is allowed ---------------------------------------
const STAFF_OR_DOCUMENT = /^\/(admin|team|advisor)(\/|$)|documents/i;
export const trackingAllowedOn = (pathname: string) => !STAFF_OR_DOCUMENT.test(pathname);

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
/** Path only: no query string, no fragment, IDs and long numbers replaced. */
export function sanitizePath(pathname: string): string {
  const path = (pathname.split(/[?#]/)[0] || "/").replace(UUID, ":id").replace(/\d{5,}/g, ":n");
  return path.length > 100 ? path.slice(0, 100) : path;
}

// ---- events --------------------------------------------------------------
const GOALS = ["first", "upgrade", "refi"] as const;
const CASE_TYPES = ["new", "refi"] as const;

/** Each event and the only fields it may carry, with their allowed values. */
const EVENTS = {
  quick_check_start: { goal: GOALS },
  quick_check_result: { goal: GOALS },
  generate_lead: { goal: GOALS },
  case_opened: { case_type: CASE_TYPES },
  docs_complete: { case_type: CASE_TYPES },
  payment_confirmed: { case_type: CASE_TYPES },
} as const;
export type AnalyticsEvent = keyof typeof EVENTS;

/** Keeps only whitelisted fields with whitelisted values. Exported for tests. */
export function safeParams(event: AnalyticsEvent, params: Record<string, unknown> = {}): Record<string, string> {
  const allowed = EVENTS[event] as Record<string, readonly string[]>;
  const out: Record<string, string> = {};
  for (const [k, values] of Object.entries(allowed)) {
    const v = params[k];
    if (typeof v === "string" && values.includes(v)) out[k] = v;
  }
  return out;
}

type Gtag = (...args: unknown[]) => void;
declare global { interface Window { dataLayer?: unknown[]; gtag?: Gtag } }

let loaded = false;
let currentPath = "/";

/** Loads the tags once, only with consent and a configured ID. Returns whether they are active. */
export function loadAnalytics(config: AnalyticsConfig = analyticsConfig()): boolean {
  if (loaded) return true;
  if (typeof window === "undefined" || !analyticsConfigured(config) || readCookieChoice() !== "granted") return false;
  window.dataLayer = window.dataLayer || [];
  // gtag must push the arguments object itself.
  window.gtag = function gtag() { window.dataLayer!.push(arguments); } as Gtag; // eslint-disable-line prefer-rest-params
  window.gtag("consent", "default", { analytics_storage: "granted", ad_storage: "granted", ad_user_data: "denied", ad_personalization: "denied" });
  window.gtag("js", new Date());
  const common = { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false };
  if (config.ga4Id) window.gtag("config", config.ga4Id, common);
  if (config.adsId) window.gtag("config", config.adsId, common);
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(config.ga4Id || config.adsId!)}`;
  document.head.appendChild(s);
  loaded = true;
  return true;
}

const active = () => loaded && typeof window !== "undefined" && !!window.gtag && trackingAllowedOn(window.location.pathname);

function setPage(pathname: string) {
  currentPath = sanitizePath(pathname);
  window.gtag!("set", { page_location: `${window.location.origin}${currentPath}`, page_referrer: "", page_title: currentPath });
}

export function trackPageView(pathname: string) {
  if (!active() || !trackingAllowedOn(pathname)) return;
  setPage(pathname);
  window.gtag!("event", "page_view", { page_location: `${window.location.origin}${currentPath}`, page_title: currentPath });
}

export function trackEvent(event: AnalyticsEvent, params: Record<string, unknown> = {}) {
  if (!active()) return;
  setPage(window.location.pathname);
  window.gtag!("event", event, safeParams(event, params));
  const c = analyticsConfig();
  if (event === "generate_lead" && c.adsId && c.adsLeadLabel) window.gtag!("event", "conversion", { send_to: `${c.adsId}/${c.adsLeadLabel}` });
  if (event === "payment_confirmed" && c.adsId && c.adsPurchaseLabel) {
    window.gtag!("event", "conversion", { send_to: `${c.adsId}/${c.adsPurchaseLabel}`, value: MORTGAGE_PRICE_ILS, currency: "ILS" });
  }
}

const ONCE_KEY = "easymort_tracked_once";
/**
 * Sends an event at most once per key in this browser. The key (for example a case id) is kept
 * only in local storage to remember what was sent; it is never sent itself.
 */
export function trackOnce(event: AnalyticsEvent, key: string, params: Record<string, unknown> = {}) {
  if (!active()) return;
  let sent: string[] = [];
  try { sent = JSON.parse(localStorage.getItem(ONCE_KEY) || "[]"); } catch { sent = []; }
  const id = `${event}:${key}`;
  if (sent.includes(id)) return;
  trackEvent(event, params);
  try { localStorage.setItem(ONCE_KEY, JSON.stringify([...sent, id].slice(-200))); } catch { /* ignore */ }
}

/** For tests only. */
export function __resetAnalyticsForTests() { loaded = false; }
