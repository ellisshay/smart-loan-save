import { isPrivatePath } from "@/seo/config";

/**
 * First public page a visitor landed on, so each case shows which page brought it.
 * Stored only in this browser, and only: the path (no query), the referrer host and utm tags.
 * No personal data. Kept for 30 days, first visit wins.
 */
export type EntryAttribution = {
  entry_path: string;
  referrer_host: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  first_seen: string;
};

const KEY = "easymort_entry";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

const clip = (v: string | null | undefined, n: number) => (v ? v.slice(0, n) : null);

export function buildEntryAttribution(pathname: string, search: string, referrer: string, ownHost: string, now: Date): EntryAttribution | null {
  if (!pathname.startsWith("/") || isPrivatePath(pathname)) return null;
  const q = new URLSearchParams(search);
  let referrer_host: string | null = null;
  try { referrer_host = referrer ? new URL(referrer).hostname : null; } catch { referrer_host = null; }
  if (referrer_host && (referrer_host === ownHost || referrer_host === `www.${ownHost}` || `www.${referrer_host}` === ownHost)) referrer_host = null;
  return {
    entry_path: pathname.slice(0, 200),
    referrer_host: clip(referrer_host, 100),
    utm_source: clip(q.get("utm_source"), 60),
    utm_medium: clip(q.get("utm_medium"), 60),
    utm_campaign: clip(q.get("utm_campaign"), 100),
    first_seen: now.toISOString(),
  };
}

export function readEntryAttribution(now = new Date()): EntryAttribution | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!v || typeof v.entry_path !== "string" || typeof v.first_seen !== "string") return null;
    if (now.getTime() - new Date(v.first_seen).getTime() > TTL_MS) return null;
    return v as EntryAttribution;
  } catch {
    return null;
  }
}

/** Records the landing page once. Later pages in the visit do not overwrite it. */
export function recordEntry(pathname: string, search: string, now = new Date()): void {
  if (typeof window === "undefined" || readEntryAttribution(now)) return;
  const a = buildEntryAttribution(pathname, search, document.referrer, window.location.hostname, now);
  if (!a) return;
  try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* storage blocked */ }
}

/** Forgets the stored landing page, used when the visitor refuses measurement. */
export function clearEntry(): void {
  try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

/** Adds the entry page to intake data if the case has none yet. Returns null when nothing changes. */
export function withEntryAttribution<T extends Record<string, unknown>>(intake: T, a: EntryAttribution | null): (T & { attribution: EntryAttribution }) | null {
  const cur = intake.attribution as { entry_path?: unknown } | null | undefined;
  if (!a || (cur && typeof cur.entry_path === "string")) return null;
  return { ...intake, attribution: a };
}

/** Which public page brought the case, from intake_data.attribution. Older cases have none. */
export function entrySummary(a: Partial<EntryAttribution> | null | undefined): string {
  if (!a || typeof a.entry_path !== "string") return "לא נרשם";
  const from = a.utm_source ? `${a.utm_source}${a.utm_medium ? ` / ${a.utm_medium}` : ""}` : a.referrer_host || "כניסה ישירה";
  return `${a.entry_path} (${from})`;
}
