import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  __resetAnalyticsForTests, analyticsConfig, analyticsConfigured, loadAnalytics, readCookieChoice, safeParams,
  sanitizePath, saveCookieChoice, trackEvent, trackOnce, trackPageView, trackingAllowedOn,
} from "./analytics";

const calls = () => (window.dataLayer || []).map((x) => Array.from(x as ArrayLike<unknown>));
const events = () => calls().filter((c) => c[0] === "event");

beforeEach(() => {
  __resetAnalyticsForTests();
  localStorage.clear();
  delete window.dataLayer; delete window.gtag;
  document.head.querySelectorAll("script[src*='googletagmanager']").forEach((s) => s.remove());
  window.history.replaceState(null, "", "/mortgage-check");
});
afterEach(() => vi.unstubAllEnvs());

describe("analytics configuration", () => {
  it("is off when no ID is set, and ignores malformed IDs", () => {
    expect(analyticsConfigured(analyticsConfig({}))).toBe(false);
    expect(analyticsConfigured(analyticsConfig({ VITE_GA4_ID: "<script>" }))).toBe(false);
    expect(analyticsConfig({ VITE_GA4_ID: "G-ABC1234", VITE_GOOGLE_ADS_ID: "AW-123456789" })).toMatchObject({ ga4Id: "G-ABC1234", adsId: "AW-123456789" });
  });

  it("loads nothing without consent, even with IDs", () => {
    expect(loadAnalytics({ ga4Id: "G-ABC1234" })).toBe(false);
    saveCookieChoice("denied");
    expect(loadAnalytics({ ga4Id: "G-ABC1234" })).toBe(false);
    expect(document.querySelector("script[src*='googletagmanager']")).toBeNull();
    expect(window.gtag).toBeUndefined();
  });

  it("loads once after consent, without automatic page views or ad personalization", () => {
    saveCookieChoice("granted");
    expect(readCookieChoice()).toBe("granted");
    expect(loadAnalytics({ ga4Id: "G-ABC1234" })).toBe(true);
    expect(document.querySelectorAll("script[src*='googletagmanager']")).toHaveLength(1);
    const config = calls().find((c) => c[0] === "config");
    expect(config?.[2]).toMatchObject({ send_page_view: false, allow_ad_personalization_signals: false });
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

  it("never runs on staff areas or document pages", () => {
    for (const p of ["/admin", "/admin/cases/1", "/team", "/team/cases/x", "/advisor", "/dashboard/documents"]) expect(trackingAllowedOn(p)).toBe(false);
    for (const p of ["/", "/mortgage-check", "/dashboard/payment", "/intake"]) expect(trackingAllowedOn(p)).toBe(true);
    saveCookieChoice("granted");
    vi.stubEnv("VITE_GA4_ID", "G-ABC1234");
    loadAnalytics({ ga4Id: "G-ABC1234" });
    window.history.replaceState(null, "", "/admin/cases");
    trackEvent("case_opened", { case_type: "new" });
    trackPageView("/team");
    window.history.replaceState(null, "", "/dashboard/documents");
    trackEvent("docs_complete", { case_type: "new" });
    expect(events()).toHaveLength(0);
  });

  it("sends events with safe fields and the sanitized page only", () => {
    saveCookieChoice("granted");
    loadAnalytics({ ga4Id: "G-ABC1234" });
    window.history.replaceState(null, "", "/intake?quickCheck=secret-token");
    trackEvent("generate_lead", { goal: "refi", phone: "0501234567" });
    const sent = JSON.stringify(calls());
    expect(sent).not.toMatch(/secret-token|0501234567/);
    expect(events()[0]).toEqual(["event", "generate_lead", { goal: "refi" }]);
  });

  it("trackOnce sends a case event once and never sends the case id", () => {
    saveCookieChoice("granted");
    loadAnalytics({ ga4Id: "G-ABC1234" });
    window.history.replaceState(null, "", "/dashboard/payment");
    trackOnce("payment_confirmed", "case-uuid-1", { case_type: "new" });
    trackOnce("payment_confirmed", "case-uuid-1", { case_type: "new" });
    expect(events().filter((e) => e[1] === "payment_confirmed")).toHaveLength(1);
    expect(JSON.stringify(calls())).not.toContain("case-uuid-1");
  });

  it("payment is counted only after the database confirms it, on the return from paying", () => {
    const src = readFileSync("src/pages/dashboard/DashboardPayment.tsx", "utf8");
    expect(src).toMatch(/if \(data\.payment_succeeded && paidParam === "1" && !staffMode\) trackOnce\("payment_confirmed"/);
    expect((src.match(/payment_confirmed/g) || []).length).toBe(1);
  });

  it("the tag never loads in index.html or outside the consent path", () => {
    expect(readFileSync("index.html", "utf8")).not.toMatch(/googletagmanager|gtag\(/);
    expect(readFileSync("src/components/CookieConsent.tsx", "utf8")).toContain("loadAnalytics");
  });
});
