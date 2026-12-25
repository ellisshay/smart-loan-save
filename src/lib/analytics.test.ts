import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  __resetAnalyticsForTests, analyticsConfig, analyticsConfigured, consentPurposes, GTM_CONTAINER_ID, safeParams,
  sanitizePath, syncAnalytics, trackEvent, trackOnce, trackPageView, trackingAllowedOn,
} from "./analytics";
import { saveChoices, type Choice } from "./consent";

// The choice is the one saved by the site's cookie window (src/lib/consent.ts).
const choose = (analytics: Choice, advertising: Choice = analytics) => saveChoices({ analytics, advertising });
const entries = () => (window.dataLayer || []) as Record<string, unknown>[];
const events = () => entries().filter((e) => e && typeof e === "object" && "event" in e && e.event !== "gtm.js");
const gtmScripts = () => document.querySelectorAll("script[src*='googletagmanager.com/gtm.js']");
let reloads = 0;

beforeEach(() => {
  reloads = 0;
  __resetAnalyticsForTests(() => { reloads += 1; });
  localStorage.clear();
  delete window.dataLayer; delete window.gtag;
  document.head.querySelectorAll("script[src*='googletagmanager']").forEach((s) => s.remove());
  window.history.replaceState(null, "", "/mortgage-check");
});
afterEach(() => vi.unstubAllEnvs());

describe("configuration", () => {
  it("uses the site's container, VITE_GTM_ID overrides it, and an empty or malformed value turns measurement off", () => {
    expect(analyticsConfig({})).toEqual({ gtmId: GTM_CONTAINER_ID });
    expect(GTM_CONTAINER_ID).toBe("GTM-5PLL8ZGX");
    expect(analyticsConfig({ VITE_GTM_ID: "GTM-ABCD123" })).toEqual({ gtmId: "GTM-ABCD123" });
    expect(analyticsConfigured(analyticsConfig({ VITE_GTM_ID: "" }))).toBe(false);
    expect(analyticsConfigured(analyticsConfig({ VITE_GTM_ID: "<script>" }))).toBe(false);
  });

  it("with the container, the window asks about measurement and advertising", () => {
    expect(consentPurposes({ gtmId: "GTM-ABCD123" })).toEqual(["analytics", "advertising"]);
    expect(consentPurposes({})).toEqual(["analytics"]);
  });
});

describe("loading", () => {
  it("loads nothing without consent", () => {
    expect(syncAnalytics()).toBe(false);
    choose("denied");
    expect(syncAnalytics()).toBe(false);
    expect(gtmScripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
  });

  it("loads the container once after either purpose is granted", () => {
    choose("denied", "granted");
    expect(syncAnalytics()).toBe(true);
    expect(syncAnalytics()).toBe(true);
    expect(gtmScripts()).toHaveLength(1);
    expect(gtmScripts()[0].getAttribute("src")).toContain("id=GTM-5PLL8ZGX");
    expect(entries().filter((e) => e.event === "gtm.js")).toHaveLength(1);
  });

  it("never loads on staff or document pages, even with consent", () => {
    for (const p of ["/admin", "/admin/cases/1", "/team", "/team/cases/x", "/advisor", "/dashboard/documents"]) expect(trackingAllowedOn(p)).toBe(false);
    for (const p of ["/", "/mortgage-check", "/dashboard/payment", "/intake"]) expect(trackingAllowedOn(p)).toBe(true);
    choose("granted");
    expect(syncAnalytics(undefined, "/admin/cases")).toBe(false);
    expect(gtmScripts()).toHaveLength(0);
  });

  it("withdrawing a purpose that was granted at load removes Google cookies and reloads the page", () => {
    choose("granted");
    syncAnalytics();
    document.cookie = "_ga=GA1.1.1.1; path=/";
    document.cookie = "_gcl_au=1.1.1; path=/";
    saveChoices({ advertising: "denied" });
    syncAnalytics();
    expect(reloads).toBe(1);
    expect(document.cookie).not.toMatch(/_gcl_au=/);
    expect(document.cookie).toMatch(/_ga=/);
  });

  it("granting a second purpose later does not reload", () => {
    choose("granted", "denied");
    syncAnalytics();
    saveChoices({ advertising: "granted" });
    expect(syncAnalytics()).toBe(true);
    expect(reloads).toBe(0);
  });
});

describe("what may be sent", () => {
  it("keeps only whitelisted fields and values", () => {
    expect(safeParams("generate_lead", { goal: "first", firstName: "דנה", phone: "0501234567", email: "a@b.c", value: 2_000_000, case_id: "x" })).toEqual({ goal: "first" });
    expect(safeParams("case_opened", { case_type: "new", income: 30000 })).toEqual({ case_type: "new" });
    expect(safeParams("quick_check_start", { goal: "<x>" })).toEqual({});
  });

  it("page addresses lose the query string and IDs", () => {
    expect(sanitizePath("/intake?quickCheck=tok&caseId=1")).toBe("/intake");
    expect(sanitizePath("/dashboard/status/123e4567-e89b-42d3-a456-426614174000")).toBe("/dashboard/status/:id");
    expect(sanitizePath("/x/0501234567")).toBe("/x/:n");
  });

  it("sends nothing before the container is loaded, and nothing on staff or document pages", () => {
    trackEvent("case_opened", { case_type: "new" });
    expect(window.dataLayer).toBeUndefined();
    choose("granted");
    syncAnalytics();
    window.history.replaceState(null, "", "/admin/cases");
    trackEvent("case_opened", { case_type: "new" });
    trackPageView("/team");
    window.history.replaceState(null, "", "/dashboard/documents");
    trackEvent("docs_complete", { case_type: "new" });
    expect(events()).toHaveLength(0);
  });

  it("events carry safe fields and the sanitized page only", () => {
    choose("granted");
    syncAnalytics();
    window.history.replaceState(null, "", "/intake?quickCheck=secret-token");
    trackEvent("generate_lead", { goal: "refi", phone: "0501234567" });
    expect(JSON.stringify(entries())).not.toMatch(/secret-token|0501234567/);
    expect(events()[0]).toEqual({ event: "generate_lead", goal: "refi", page_location: `${window.location.origin}/intake`, page_path: "/intake", page_title: "/intake", page_referrer: "" });
  });

  it("trackOnce sends a case event once with the service price, and never the case id", () => {
    choose("granted");
    syncAnalytics();
    window.history.replaceState(null, "", "/dashboard/payment");
    trackOnce("payment_confirmed", "case-uuid-1", { case_type: "new" });
    trackOnce("payment_confirmed", "case-uuid-1", { case_type: "new" });
    const paid = events().filter((e) => e.event === "payment_confirmed");
    expect(paid).toHaveLength(1);
    expect(paid[0]).toMatchObject({ case_type: "new", value: 3450, currency: "ILS" });
    expect(JSON.stringify(entries())).not.toContain("case-uuid-1");
  });

  it("payment is counted only after the database confirms it, on the return from paying", () => {
    const src = readFileSync("src/pages/dashboard/DashboardPayment.tsx", "utf8");
    expect(src).toMatch(/if \(data\.payment_succeeded && paidParam === "1" && !staffMode\) trackOnce\("payment_confirmed"/);
    expect((src.match(/payment_confirmed/g) || []).length).toBe(1);
  });
});

describe("where the container may come from", () => {
  it("index.html sets every Google signal to denied by default and never loads Tag Manager itself", () => {
    const html = readFileSync("index.html", "utf8");
    expect(html).not.toMatch(/googletagmanager|GTM-/);
    expect(html).toMatch(/consentAskEverywhere = true/);
    for (const signal of ["analytics_storage", "ad_storage", "ad_user_data", "ad_personalization"]) expect(html).toMatch(new RegExp(`${signal}: outsideConsentRegions`));
  });

  it("only the tracker loads it, from the choice saved in the one cookie window", () => {
    expect(readFileSync("src/components/AnalyticsTracker.tsx", "utf8")).toContain("syncAnalytics");
    expect(readFileSync("src/App.tsx", "utf8").match(/<CookieConsent \/>/g)).toHaveLength(1);
    const srcFiles = ["src/App.tsx", "src/main.tsx", "src/components/Layout.tsx", "src/components/CookieConsent.tsx"];
    for (const f of srcFiles) expect(readFileSync(f, "utf8"), f).not.toMatch(/googletagmanager/);
  });
});
