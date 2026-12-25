/**
 * Measurement through Google Tag Manager.
 * - The container (GTM-5PLL8ZGX, or VITE_GTM_ID) is loaded only by AnalyticsTracker, and only after
 *   the visitor granted a purpose in the site's one cookie window (src/lib/consent.ts). index.html
 *   sets Consent Mode to "denied" for every signal and never loads the container itself.
 * - The tags inside the container decide what runs: Google tags follow the Consent Mode signals
 *   ("analytics" -> analytics_storage, "advertising" -> ad_storage / ad_user_data / ad_personalization).
 *   Every tag must be set up as docs/ANALYTICS.md says.
 * - Withdrawing a purpose that was granted when the container loaded removes the Google cookies and
 *   reloads the page, so the container is gone; it loads again only if another purpose is still granted.
 * - Never on staff areas or document pages.
 * - Only whitelisted, non-identifying fields reach the data layer: no name, phone, email, ID number,
 *   questionnaire amounts or case ID. Page addresses lose their query string and any ID in the path.
 */
import { readChoice, type Purpose } from "@/lib/consent";

/** Conversion value of a confirmed payment. The charged amount is set by the payment functions. */
const MORTGAGE_PRICE_ILS = 3450;

/** The site's Google Tag Manager container. VITE_GTM_ID overrides it; an empty value turns measurement off. */
export const GTM_CONTAINER_ID = "GTM-5PLL8ZGX";

type Env = Record<string, string | undefined>;
const env = (): Env => (import.meta.env as unknown as Env) ?? {};

export interface AnalyticsConfig { gtmId?: string }

const GTM_ID = /^GTM-[A-Z0-9]{4,12}$/;

export function analyticsConfig(e: Env = env()): AnalyticsConfig {
  const raw = e.VITE_GTM_ID === undefined ? GTM_CONTAINER_ID : e.VITE_GTM_ID.trim();
  return { gtmId: GTM_ID.test(raw) ? raw : undefined };
}

export const analyticsConfigured = (c: AnalyticsConfig = analyticsConfig()) => !!c.gtmId;

/** The purposes the cookie window asks about: with the container, measurement and advertising. */
export function consentPurposes(c: AnalyticsConfig = analyticsConfig()): Purpose[] {
  return c.gtmId ? ["analytics", "advertising"] : ["analytics"];
}

const PURPOSES: Purpose[] = ["analytics", "advertising"];
const granted = (purpose: Purpose) => readChoice(purpose) === "granted";
const grantedPurposes = () => PURPOSES.filter(granted);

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

declare global { interface Window { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void } }

let loadedWith: Purpose[] | null = null;

let reloadPage = () => window.location.reload();

const COOKIE_PREFIXES: Record<Purpose, RegExp> = {
  analytics: /^_ga(_|$)|^_gid$|^_gat/,
  advertising: /^_gcl_|^_gac_/,
};

/** Removes the Google cookies of a purpose from this host and its parent domains. */
function removeCookies(purpose: Purpose) {
  if (typeof document === "undefined") return;
  const names = document.cookie.split(";").map((c) => c.split("=")[0].trim()).filter((n) => COOKIE_PREFIXES[purpose].test(n));
  if (names.length === 0) return;
  const parts = window.location.hostname.split(".");
  const domains = [""];
  for (let i = 0; i < parts.length - 1; i++) domains.push(`; domain=.${parts.slice(i).join(".")}`);
  for (const name of names) for (const d of domains) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${d}`;
}

/**
 * Brings measurement in line with the saved choice. Loads the container once a purpose is granted
 * (not on staff or document pages); removes the cookies of every purpose that is not granted; and
 * reloads when a purpose granted at load time was withdrawn. Returns whether the container is active.
 */
export function syncAnalytics(config: AnalyticsConfig = analyticsConfig(), pathname?: string): boolean {
  if (typeof window === "undefined" || !config.gtmId) return false;
  const now = grantedPurposes();
  for (const purpose of PURPOSES) if (!now.includes(purpose)) removeCookies(purpose);

  if (loadedWith) {
    if (loadedWith.some((p) => !now.includes(p))) {
      // The container cannot be unloaded: a reload is the only sure way to stop every tag in it.
      loadedWith = null;
      reloadPage();
      return false;
    }
    loadedWith = now;
    return true;
  }

  if (now.length === 0) return false;
  if (!trackingAllowedOn(pathname ?? window.location.pathname)) return false;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(config.gtmId)}`;
  document.head.appendChild(s);
  loadedWith = now;
  return true;
}

/** Kept for callers that only need to know whether measurement is on. */
export const loadAnalytics = (config: AnalyticsConfig = analyticsConfig()) => syncAnalytics(config);

const active = () =>
  !!loadedWith && typeof window !== "undefined" && grantedPurposes().length > 0 && trackingAllowedOn(window.location.pathname);

const pageFields = (pathname: string) => {
  const path = sanitizePath(pathname);
  return { page_location: `${window.location.origin}${path}`, page_path: path, page_title: path, page_referrer: "" };
};

const push = (data: Record<string, unknown>) => { window.dataLayer = window.dataLayer || []; window.dataLayer.push(data); };

export function trackPageView(pathname: string) {
  if (!active() || !trackingAllowedOn(pathname)) return;
  push({ event: "page_view", ...pageFields(pathname) });
}

export function trackEvent(event: AnalyticsEvent, params: Record<string, unknown> = {}) {
  if (!active()) return;
  const value = event === "payment_confirmed" ? { value: MORTGAGE_PRICE_ILS, currency: "ILS" } : {};
  push({ event, ...pageFields(window.location.pathname), ...safeParams(event, params), ...value });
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
export function __resetAnalyticsForTests(reload?: () => void) {
  loadedWith = null;
  reloadPage = reload ?? (() => window.location.reload());
}
