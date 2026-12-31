import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CookieConsent, { openCookieSettings } from "@/components/CookieConsent";
import { readChoice } from "@/lib/consent";

const show = (path = "/") => render(<MemoryRouter initialEntries={[path]}><CookieConsent /></MemoryRouter>);

describe("cookie consent", () => {
  beforeEach(() => {
    localStorage.clear();
    (window as unknown as { consentAskEverywhere?: boolean }).consentAskEverywhere = true;
    // The window on its own, without the Tag Manager container (covered in CookieConsent.test.tsx).
    vi.stubEnv("VITE_GTM_ID", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("asks every visitor and grants nothing until they choose", async () => {
    show();
    const banner = await screen.findByRole("region", { name: "עוגיות ופרטיות באתר" });
    expect(banner).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(document.querySelector("[data-radix-alert-dialog-overlay], .bg-black\\/60")).toBeNull();
    expect(readChoice("analytics")).toBeNull();
  });

  it("rejecting keeps measurement off and closes the banner", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "דחיית הכול" }));
    expect(readChoice("analytics")).toBe("denied");
    expect(screen.queryByRole("region", { name: "עוגיות ופרטיות באתר" })).not.toBeInTheDocument();
  });

  it("accepting turns measurement on", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "אישור הכול" }));
    expect(readChoice("analytics")).toBe("granted");
  });

  it("the settings switch starts off and saving it unchanged records a refusal", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "הגדרות עוגיות" }));
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    fireEvent.click(screen.getByRole("button", { name: "שמירת הבחירה" }));
    expect(readChoice("analytics")).toBe("denied");
  });

  it("does not block the policy page the banner links to", async () => {
    show("/cookies");
    expect(await screen.findByRole("region", { name: "עוגיות ופרטיות באתר" })).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("opens cookie settings as a dialog from the banner", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "הגדרות עוגיות" }));
    expect(await screen.findByRole("alertdialog", { name: "הגדרות עוגיות" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "עוגיות ופרטיות באתר" })).not.toBeInTheDocument();
  });

  it("a visitor who accepted can reopen the settings and withdraw", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "אישור הכול" }));
    openCookieSettings();
    const toggle = await screen.findByRole("switch");
    expect(toggle).toHaveAttribute("aria-checked", "true");
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "שמירת הבחירה" }));
    expect(readChoice("analytics")).toBe("denied");
  });
});
