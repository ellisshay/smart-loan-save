import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CookieConsent from "./CookieConsent";
import { __resetAnalyticsForTests, readCookieChoice } from "@/lib/analytics";

const view = (path = "/") => render(<MemoryRouter initialEntries={[path]}><CookieConsent /></MemoryRouter>);

beforeEach(() => {
  __resetAnalyticsForTests();
  localStorage.clear();
  delete window.dataLayer; delete window.gtag;
  document.head.querySelectorAll("script[src*='googletagmanager']").forEach((s) => s.remove());
});
afterEach(() => vi.unstubAllEnvs());

describe("cookie consent", () => {
  it("does not appear and loads nothing when no ID is configured", () => {
    vi.stubEnv("VITE_GA4_ID", "");
    vi.stubEnv("VITE_GOOGLE_ADS_ID", "");
    view();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector("script[src*='googletagmanager']")).toBeNull();
  });

  it("asks first, with nothing loaded, and declining keeps it off", () => {
    vi.stubEnv("VITE_GA4_ID", "G-ABC1234");
    view();
    expect(screen.getByRole("dialog", { name: "עוגיות מדידה" })).toBeTruthy();
    expect(document.querySelector("script[src*='googletagmanager']")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "לא מאשר/ת" }));
    expect(readCookieChoice()).toBe("denied");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector("script[src*='googletagmanager']")).toBeNull();
  });

  it("accepting loads the tag", () => {
    vi.stubEnv("VITE_GA4_ID", "G-ABC1234");
    view();
    fireEvent.click(screen.getByRole("button", { name: "מאשר/ת" }));
    expect(readCookieChoice()).toBe("granted");
    expect(document.querySelector("script[src*='googletagmanager']")).not.toBeNull();
  });

  it("is not shown in staff areas", () => {
    vi.stubEnv("VITE_GA4_ID", "G-ABC1234");
    view("/admin");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
