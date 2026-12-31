import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CookieConsent, { openCookieSettings } from "./CookieConsent";
import AnalyticsTracker from "./AnalyticsTracker";
import { __resetAnalyticsForTests, trackEvent } from "@/lib/analytics";
import { readChoice } from "@/lib/consent";

// The one cookie window (Lovable's) together with the Tag Manager tracker.
const view = (path = "/") =>
  render(<MemoryRouter initialEntries={[path]}><CookieConsent /><AnalyticsTracker /></MemoryRouter>);

const gtm = () => document.querySelector("script[src*='googletagmanager.com/gtm.js']");
const entries = () => (window.dataLayer || []) as Record<string, unknown>[];
const saved = (choice: string) => JSON.stringify({ choice, at: Date.now() });
let reloads = 0;

beforeEach(() => {
  reloads = 0;
  __resetAnalyticsForTests(() => { reloads += 1; });
  localStorage.clear();
  delete window.dataLayer; delete window.gtag;
  document.head.querySelectorAll("script[src*='googletagmanager']").forEach((s) => s.remove());
  (window as unknown as { consentAskEverywhere?: boolean }).consentAskEverywhere = true;
  window.history.replaceState(null, "", "/");
});
afterEach(() => vi.unstubAllEnvs());

describe("one cookie window for Google Tag Manager", () => {
  it("without a container it asks only about the site's own measurement and names no Google tool", async () => {
    vi.stubEnv("VITE_GTM_ID", "");
    view();
    const dialog = await screen.findByRole("region", { name: "עוגיות ופרטיות באתר" });
    expect(dialog.textContent).not.toMatch(/Google/);
    fireEvent.click(screen.getByRole("button", { name: "הגדרות עוגיות" }));
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "חזרה" }));
    fireEvent.click(screen.getByRole("button", { name: "אישור הכול" }));
    expect(gtm()).toBeNull();
  });

  it("with the container nothing loads before the visitor answers, and both purposes are asked about", async () => {
    view();
    const dialog = await screen.findByRole("region", { name: "עוגיות ופרטיות באתר" });
    expect(dialog.textContent).toMatch(/Google Tag Manager/);
    expect(gtm()).toBeNull();
    expect(window.dataLayer).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "הגדרות עוגיות" }));
    const switches = screen.getAllByRole("switch");
    expect(switches).toHaveLength(2);
    for (const s of switches) expect(s).toHaveAttribute("aria-checked", "false");
  });

  it("rejecting all loads nothing", async () => {
    view();
    fireEvent.click(await screen.findByRole("button", { name: "דחיית הכול" }));
    expect(readChoice("analytics")).toBe("denied");
    expect(readChoice("advertising")).toBe("denied");
    expect(gtm()).toBeNull();
    expect(window.dataLayer).toBeUndefined();
  });

  it("accepting all loads the container once and sends a clean page view", async () => {
    view();
    fireEvent.click(await screen.findByRole("button", { name: "אישור הכול" }));
    expect(document.querySelectorAll("script[src*='googletagmanager.com/gtm.js']")).toHaveLength(1);
    expect(gtm()?.getAttribute("src")).toContain("id=GTM-5PLL8ZGX");
    expect(entries().find((e) => e.event === "page_view")).toMatchObject({ page_path: "/" });
  });

  it("measurement alone also loads the container, with advertising still refused", async () => {
    view();
    fireEvent.click(await screen.findByRole("button", { name: "הגדרות עוגיות" }));
    fireEvent.click(screen.getAllByRole("switch")[0]);
    fireEvent.click(screen.getByRole("button", { name: "שמירת הבחירה" }));
    expect(readChoice("analytics")).toBe("granted");
    expect(readChoice("advertising")).toBe("denied");
    expect(gtm()).not.toBeNull();
  });

  it("withdrawing removes Google cookies, reloads the page and sends nothing more", async () => {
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
    expect(reloads).toBe(1);
    expect(document.cookie).not.toMatch(/_ga=|_gcl_au=/);
    const before = entries().length;
    window.history.replaceState(null, "", "/mortgage-check");
    trackEvent("generate_lead", { goal: "first" });
    expect(entries().length).toBe(before);
  });

  it("an earlier refusal keeps everything off on the next visit", () => {
    localStorage.setItem("cookie_consent_analytics", saved("denied"));
    localStorage.setItem("cookie_consent_advertising", saved("denied"));
    view();
    expect(gtm()).toBeNull();
  });

  it("an earlier approval loads the container on the next visit without asking again", () => {
    localStorage.setItem("cookie_consent_analytics", saved("granted"));
    localStorage.setItem("cookie_consent_advertising", saved("granted"));
    view();
    expect(gtm()).not.toBeNull();
    expect(screen.queryByRole("region", { name: "עוגיות ופרטיות באתר" })).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("never loads on staff pages, even with approval", () => {
    localStorage.setItem("cookie_consent_analytics", saved("granted"));
    localStorage.setItem("cookie_consent_advertising", saved("granted"));
    window.history.replaceState(null, "", "/admin/cases");
    view("/admin/cases");
    expect(gtm()).toBeNull();
    expect(window.dataLayer).toBeUndefined();
  });
});
