import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CookieConsent, { openCookieSettings } from "./CookieConsent";
import AnalyticsTracker from "./AnalyticsTracker";
import { __resetAnalyticsForTests, trackEvent } from "@/lib/analytics";
import { readChoice } from "@/lib/consent";

// The one cookie window (Lovable's) together with the GA4 / Google Ads tracker.
const view = (path = "/") =>
  render(<MemoryRouter initialEntries={[path]}><CookieConsent /><AnalyticsTracker /></MemoryRouter>);

const tagScript = () => document.querySelector("script[src*='googletagmanager']");
const calls = () => (window.dataLayer || []).map((x) => Array.from(x as ArrayLike<unknown>));
const configured = () => calls().filter((c) => c[0] === "config").map((c) => c[1]);
const disabled = (id: string) => (window as unknown as Record<string, unknown>)[`ga-disable-${id}`];
const ids = () => { vi.stubEnv("VITE_GA4_ID", "G-ABC1234"); vi.stubEnv("VITE_GOOGLE_ADS_ID", "AW-123456789"); vi.stubEnv("VITE_GOOGLE_ADS_LEAD_LABEL", "LeadLabel1"); };

beforeEach(() => {
  __resetAnalyticsForTests();
  localStorage.clear();
  delete window.dataLayer; delete window.gtag;
  delete (window as unknown as Record<string, unknown>)["ga-disable-G-ABC1234"];
  delete (window as unknown as Record<string, unknown>)["ga-disable-AW-123456789"];
  document.head.querySelectorAll("script[src*='googletagmanager']").forEach((s) => s.remove());
  (window as unknown as { consentAskEverywhere?: boolean }).consentAskEverywhere = true;
  window.history.replaceState(null, "", "/");
});
afterEach(() => vi.unstubAllEnvs());

describe("one cookie window for GA4 and Google Ads", () => {
  it("without tag IDs it asks only about the site's own measurement and names no Google tool", async () => {
    vi.stubEnv("VITE_GA4_ID", "");
    vi.stubEnv("VITE_GOOGLE_ADS_ID", "");
    view();
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).not.toMatch(/Google Analytics|Google Ads/);
    fireEvent.click(screen.getByRole("button", { name: "הגדרות עוגיות" }));
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "חזרה" }));
    fireEvent.click(screen.getByRole("button", { name: "אישור הכול" }));
    expect(tagScript()).toBeNull();
  });

  it("with tag IDs nothing loads before the visitor answers, and both purposes are asked about", async () => {
    ids();
    view();
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toMatch(/Google Analytics/);
    expect(dialog.textContent).toMatch(/Google Ads/);
    expect(tagScript()).toBeNull();
    expect(window.gtag).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "הגדרות עוגיות" }));
    const switches = screen.getAllByRole("switch");
    expect(switches).toHaveLength(2);
    for (const s of switches) expect(s).toHaveAttribute("aria-checked", "false");
  });

  it("rejecting all loads nothing", async () => {
    ids();
    view();
    fireEvent.click(await screen.findByRole("button", { name: "דחיית הכול" }));
    expect(readChoice("analytics")).toBe("denied");
    expect(readChoice("advertising")).toBe("denied");
    expect(tagScript()).toBeNull();
    expect(configured()).toEqual([]);
  });

  it("accepting all loads the tag once and configures GA4 and Google Ads", async () => {
    ids();
    view();
    fireEvent.click(await screen.findByRole("button", { name: "אישור הכול" }));
    expect(document.querySelectorAll("script[src*='googletagmanager']")).toHaveLength(1);
    expect(configured()).toEqual(["G-ABC1234", "AW-123456789"]);
    expect(calls().some((c) => c[0] === "event" && c[1] === "page_view")).toBe(true);
  });

  it("measurement alone turns on GA4 only: Google Ads is not configured and gets no conversion", async () => {
    ids();
    view();
    fireEvent.click(await screen.findByRole("button", { name: "הגדרות עוגיות" }));
    fireEvent.click(screen.getAllByRole("switch")[0]);
    fireEvent.click(screen.getByRole("button", { name: "שמירת הבחירה" }));
    expect(readChoice("analytics")).toBe("granted");
    expect(readChoice("advertising")).toBe("denied");
    expect(configured()).toEqual(["G-ABC1234"]);
    window.history.replaceState(null, "", "/mortgage-check");
    trackEvent("generate_lead", { goal: "first" });
    expect(calls().some((c) => c[1] === "conversion")).toBe(false);
    expect(disabled("AW-123456789")).toBe(true);
  });

  it("withdrawing stops both tags, removes their cookies and sends nothing more", async () => {
    ids();
    view();
    fireEvent.click(await screen.findByRole("button", { name: "אישור הכול" }));
    document.cookie = "_ga=GA1.1.1.1; path=/";
    document.cookie = "_gcl_au=1.1.1; path=/";
    act(() => openCookieSettings());
    for (const s of await screen.findAllByRole("switch")) {
      expect(s).toHaveAttribute("aria-checked", "true");
      fireEvent.click(s);
    }
    fireEvent.click(screen.getByRole("button", { name: "שמירת הבחירה" }));
    expect(readChoice("analytics")).toBe("denied");
    expect(readChoice("advertising")).toBe("denied");
    expect(disabled("G-ABC1234")).toBe(true);
    expect(disabled("AW-123456789")).toBe(true);
    expect(document.cookie).not.toMatch(/_ga=|_gcl_au=/);
    const before = calls().length;
    window.history.replaceState(null, "", "/mortgage-check");
    trackEvent("generate_lead", { goal: "first" });
    expect(calls().length).toBe(before);
  });

  it("an earlier refusal saved in the window keeps everything off on the next visit", () => {
    ids();
    localStorage.setItem("cookie_consent_analytics", JSON.stringify({ choice: "denied", at: Date.now() }));
    localStorage.setItem("cookie_consent_advertising", JSON.stringify({ choice: "denied", at: Date.now() }));
    view();
    expect(tagScript()).toBeNull();
  });

  it("an earlier approval loads the tags on the next visit without asking again", () => {
    ids();
    localStorage.setItem("cookie_consent_analytics", JSON.stringify({ choice: "granted", at: Date.now() }));
    localStorage.setItem("cookie_consent_advertising", JSON.stringify({ choice: "granted", at: Date.now() }));
    view();
    expect(tagScript()).not.toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("never measures on staff pages, even with approval", () => {
    ids();
    localStorage.setItem("cookie_consent_analytics", JSON.stringify({ choice: "granted", at: Date.now() }));
    window.history.replaceState(null, "", "/admin/cases");
    view("/admin/cases");
    expect(tagScript()).toBeNull();
    expect(calls().some((c) => c[0] === "event")).toBe(false);
    trackEvent("case_opened", { case_type: "new" });
    expect(calls().some((c) => c[0] === "event")).toBe(false);
  });
});
