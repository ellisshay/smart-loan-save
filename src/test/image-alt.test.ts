import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Issue 40 (ALT across the sites). Content images need a description; empty
// ALT is allowed only where the image repeats adjacent text or is a background.
const read = (p: string) => readFileSync(p, "utf8");

describe("EASY MORTE image ALT", () => {
  it("uses only the lenders' own logo files, with the name as text next to each logo", () => {
    const section = read("src/components/home/BankLogosSection.tsx");
    expect(section).not.toMatch(/assets\/banks\//);
    // The lender name is visible text in the same link, so the logo image repeats it and takes an empty ALT.
    expect(section).toMatch(/<img src=\{l\.logo\} alt=""/);
    const data = read("src/data/mortgageLenders.ts");
    for (const name of ["בנק הפועלים", "בנק לאומי", "בנק דיסקונט", "בנק מזרחי טפחות", "הבנק הבינלאומי"]) {
      expect(data).toContain(name);
    }
  });

  it("uses the owner's requested personal description for founder images", () => {
    for (const p of ["src/pages/HomePage.tsx", "src/pages/AboutPage.tsx"]) {
      const alt = read(p).match(/src=\{founderImage\}\s*alt="([^"]*)"/)?.[1] ?? "";
      expect(alt).toBe("שי אליס יזם פיננסי");
      expect(alt).not.toMatch(/מורשה|יועץ/);
    }
  });

  it("shows a real solo founder portrait on /about with its own ALT and fixed size", () => {
    const s = read("src/pages/AboutPage.tsx");
    const tag = s.match(/<img\s+src=\{founderPortrait\}[^>]*>/)?.[0] ?? "";
    expect(tag).toContain('alt="שי אליס, מייסד EASY MORTE, יושב ליד שולחן עבודה במשרד בחליפה כחולה"');
    expect(tag).toContain("width={928}");
    expect(tag).toContain("height={1152}");
    expect(statSync("src/assets/shay-ellis-portrait-office.webp").size).toBeLessThan(80 * 1024);
  });

  it("gives every knowledge article that has an image its own imageAlt", () => {
    const dir = "src/data/knowledge/articles";
    for (const f of readdirSync(dir)) {
      const s = read(join(dir, f));
      const keys = (s.match(/imageKey:\s*"/g) ?? []).length;
      const alts = (s.match(/imageAlt:\s*"[^"]+"/g) ?? []).length;
      expect(alts, f).toBeGreaterThanOrEqual(keys);
    }
  });
});
