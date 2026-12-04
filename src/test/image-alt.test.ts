import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Issue 40 (ALT across the sites). Content images need a description; empty
// ALT is allowed only where the image repeats adjacent text or is a background.
const read = (p: string) => readFileSync(p, "utf8");

describe("EASY MORTE image ALT", () => {
  it("does not render the generated bank logo files with misspelled bank names", () => {
    const section = read("src/components/home/BankLogosSection.tsx");
    expect(section).not.toMatch(/assets\/banks\//);
    expect(section).not.toContain("<img");
    for (const name of ["בנק הפועלים", "בנק לאומי", "בנק דיסקונט", "בנק מזרחי טפחות", "הבנק הבינלאומי"]) {
      expect(section).toContain(name);
    }
  });

  it("describes the founder image beyond the caption next to it", () => {
    for (const p of ["src/pages/HomePage.tsx", "src/pages/AboutPage.tsx"]) {
      const alt = read(p).match(/src=\{founderImage\}\s*alt="([^"]*)"/)?.[1] ?? "";
      expect(alt.startsWith("שי אליס")).toBe(true);
      expect(alt.length).toBeGreaterThan("שי אליס, מייסד EASY MORTE".length);
      expect(alt).not.toMatch(/מורשה|יועץ/);
    }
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
