import { beforeEach, describe, expect, it } from "vitest";
import { buildEntryAttribution, entrySummary, readEntryAttribution, recordEntry, withEntryAttribution } from "./entryAttribution";

const now = new Date("2026-12-06T10:00:00Z");

describe("entry attribution (#33 inquiry measurement)", () => {
  beforeEach(() => localStorage.clear());

  it("keeps the path, the referrer host and utm tags only", () => {
    const a = buildEntryAttribution("/mortgage-refinance", "?utm_source=google&utm_medium=cpc&gclid=abc&email=x@y.z", "https://www.google.com/search?q=x", "easymorte.co.il", now)!;
    expect(a).toEqual({ entry_path: "/mortgage-refinance", referrer_host: "www.google.com", utm_source: "google", utm_medium: "cpc", utm_campaign: null, first_seen: now.toISOString() });
    expect(JSON.stringify(a)).not.toContain("gclid");
    expect(JSON.stringify(a)).not.toContain("@");
  });

  it("ignores private pages and own-site referrers", () => {
    expect(buildEntryAttribution("/admin/cases", "", "", "easymorte.co.il", now)).toBeNull();
    expect(buildEntryAttribution("/", "", "https://www.easymorte.co.il/x", "easymorte.co.il", now)!.referrer_host).toBeNull();
  });

  it("first visit wins and expires after 30 days", () => {
    recordEntry("/mortgage-refinance", "", now);
    recordEntry("/first-mortgage", "", now);
    expect(readEntryAttribution(now)!.entry_path).toBe("/mortgage-refinance");
    expect(readEntryAttribution(new Date("2027-01-10T10:00:00Z"))).toBeNull();
  });

  it("adds attribution to a case once and never overwrites it", () => {
    const a = buildEntryAttribution("/first-mortgage", "", "", "easymorte.co.il", now)!;
    expect(withEntryAttribution({ personal: {} }, a)).toEqual({ personal: {}, attribution: a });
    expect(withEntryAttribution({ attribution: { entry_path: "/x" } }, a)).toBeNull();
    expect(withEntryAttribution({}, null)).toBeNull();
  });

  it("summarizes for the admin case page", () => {
    expect(entrySummary(undefined)).toBe("לא נרשם");
    expect(entrySummary({ entry_path: "/mortgage-refinance", referrer_host: "www.google.com" })).toBe("/mortgage-refinance (www.google.com)");
    expect(entrySummary({ entry_path: "/", utm_source: "google", utm_medium: "cpc" })).toBe("/ (google / cpc)");
    expect(entrySummary({ entry_path: "/" })).toBe("/ (כניסה ישירה)");
  });
});
