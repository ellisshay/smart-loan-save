/**
 * GA4 and Google Ads measurement.
 * - Off unless VITE_GA4_ID or VITE_GOOGLE_ADS_ID is set.
 * - The visitor's choice is the one saved by the site's cookie window (src/lib/consent.ts):
 *   GA4 needs "analytics", Google Ads needs "advertising". Nothing is loaded or sent for a tool
 *   until its purpose is explicitly granted; withdrawing it stops that tool at once and removes
 *   its cookies.
 * - Consent Mode defaults (everything denied) are set by the head script in index.html.
 * - Never on staff areas or document pages.
 * - Only whitelisted, non-identifying fields leave the browser: no name, phone, email, ID number,
 *   questionnaire amounts or case ID. Page addresses lose their query string and any ID in the path.
 */
import { readChoice, type Purpose } from "@/lib/consent";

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

/** The purposes the cookie window must ask about: measurement always, advertising only with Google Ads. */
export function consentPurposes(c: AnalyticsConfig = analyticsConfig()): Purpose[] {
  return c.adsId ? ["analytics", "advertising"] : ["analytics"];
}

const granted = (purpose: Purpose) => readChoice(purpose) === "granted";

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

const SIGNALS: Record<Purpose, string[]> = {
  analytics: ["analytics_storage"],
  advertising: ["ad_storage", "ad_user_data", "ad_personalization"],
};

let scriptLoaded = false;
const configuredIds = new Set<string>();
let currentPath = "/";

function ensureGtag() {
  if (window.gtag) return;
  // No head script (tests, or an old cached page): start from "everything denied", like index.html.
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer!.push(arguments); } as Gtag; // eslint-disable-line prefer-rest-params
  window.gtag("consent", "default", Object.fromEntries(Object.values(SIGNALS).flat().map((s) => [s, "denied"])));
  for (const purpose of Object.keys(SIGNALS) as Purpose[]) {
    if (granted(purpose)) window.gtag("consent", "update", Object.fromEntries(SIGNALS[purpose].map((s) => [s, "granted"])));
  }
}

/** Google's own opt-out switch for one tag ID. */
function setDisabled(id: string, disabled: boolean) {
  (window as unknown as Record<string, boolean>)[`ga-disable-${id}`] = disabled;
}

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

export interface ActiveTags { ga4: boolean; ads: boolean }

/**
 * Brings the tags in line with the saved choice: loads and configures what is granted,
 * disables what is not and removes its cookies. Safe to call on every route and consent change.
 */
export function syncAnalytics(config: AnalyticsConfig = analyticsConfig(), pathname?: string): ActiveTags {
  const off = { ga4: false, ads: false };
  if (typeof window === "undefined") return off;
  const want: ActiveTags = { ga4: !!config.ga4Id && granted("analytics"), ads: !!config.adsId && granted("advertising") };

  if (!want.ga4) { if (config.ga4Id) setDisabled(config.ga4Id, true); removeCookies("analytics"); }
  if (!want.ads) { if (config.adsId) setDisabled(config.adsId, true); removeCookies("advertising"); }
  if (!want.ga4 && !want.ads) return off;
  // Staff areas and document pages never load the tag (a tag loaded earlier sends nothing there).
  if (!trackingAllowedOn(pathname ?? window.location.pathname) && !scriptLoaded) return off;

  ensureGtag();
  const common = { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false };
  const ids = [want.ga4 && config.ga4Id, want.ads && config.adsId].filter(Boolean) as string[];
  if (!scriptLoaded) {
    window.gtag!("js", new Date());
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ids[0])}`;
    document.head.appendChild(s);
    scriptLoaded = true;
  }
  for (const id of ids) {
    setDisabled(id, false);
    if (!configuredIds.has(id)) { window.gtag!("config", id, common); configuredIds.add(id); }
  }
  return want;
}

/** Kept for callers that only need to know whether any tag is on. */
export function loadAnalytics(config: AnalyticsConfig = analyticsConfig()): boolean {
  const on = syncAnalytics(config);
  return on.ga4 || on.ads;
}

/** Which tags may send right now, on the current page. */
function activeTags(c: AnalyticsConfig = analyticsConfig()): ActiveTags {
  const ok = scriptLoaded && typeof window !== "undefined" && !!window.gtag && trackingAllowedOn(window.location.pathname);
  return {
    ga4: ok && !!c.ga4Id && configuredIds.has(c.ga4Id) && granted("analytics"),
    ads: ok && !!c.adsId && configuredIds.has(c.adsId) && granted("advertising"),
  };
}

function setPage(pathname: string) {
  currentPath = sanitizePath(pathname);
  window.gtag!("set", { page_location: `${window.location.origin}${currentPath}`, page_referrer: "", page_title: currentPath });
}

export function trackPageView(pathname: string) {
  const c = analyticsConfig();
  if (!activeTags(c).ga4 || !trackingAllowedOn(pathname)) return;
  setPage(pathname);
  window.gtag!("event", "page_view", { page_location: `${window.location.origin}${currentPath}`, page_title: currentPath, send_to: c.ga4Id });
}

export function trackEvent(event: AnalyticsEvent, params: Record<string, unknown> = {}) {
  const c = analyticsConfig();
  const on = activeTags(c);
  if (!on.ga4 && !on.ads) return;
  setPage(window.location.pathname);
  if (on.ga4) window.gtag!("event", event, { ...safeParams(event, params), send_to: c.ga4Id });
  if (on.ads && event === "generate_lead" && c.adsLeadLabel) window.gtag!("event", "conversion", { send_to: `${c.adsId}/${c.adsLeadLabel}` });
  if (on.ads && event === "payment_confirmed" && c.adsPurchaseLabel) {
    window.gtag!("event", "conversion", { send_to: `${c.adsId}/${c.adsPurchaseLabel}`, value: MORTGAGE_PRICE_ILS, currency: "ILS" });
  }
}

const ONCE_KEY = "easymort_tracked_once";
/**
 * Sends an event at most once per key in this browser. The key (for example a case id) is kept
 * only in local storage to remember what was sent; it is never sent itself.
 */
export function trackOnce(event: AnalyticsEvent, key: string, params: Record<string, unknown> = {}) {
  const on = activeTags();
  if (!on.ga4 && !on.ads) return;
  let sent: string[] = [];
  try { sent = JSON.parse(localStorage.getItem(ONCE_KEY) || "[]"); } catch { sent = []; }
  const id = `${event}:${key}`;
  if (sent.includes(id)) return;
  trackEvent(event, params);
  try { localStorage.setItem(ONCE_KEY, JSON.stringify([...sent, id].slice(-200))); } catch { /* ignore */ }
}

/** For tests only. */
export function __resetAnalyticsForTests() { scriptLoaded = false; configuredIds.clear(); }
