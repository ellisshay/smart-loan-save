import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { LENDER_GAPS, MORTGAGE_LENDERS } from "@/data/mortgageLenders";

describe("mortgage lenders list (issue 91)", () => {
  it("links every lender to its own official site over https", () => {
    const hosts: Record<string, RegExp> = {
      leumi: /leumi\.co\.il$/, hapoalim: /bankhapoalim\.co\.il$/, mizrahi: /mizrahi-tefahot\.co\.il$/,
      discount: /discountbank\.co\.il$/, mercantile: /mercantile\.co\.il$/, fibi: /fibi\.co\.il$/,
      jerusalem: /bankjerusalem\.co\.il$/, harel: /harel-group\.co\.il$/, clal: /clalbit\.co\.il$/,
      menora: /menoramivt\.co\.il$/, phoenix: /fnx\.co\.il$/, btb: /btbisrael\.co\.il$/,
    };
    for (const l of MORTGAGE_LENDERS) {
      const u = new URL(l.url);
      expect(u.protocol, l.id).toBe("https:");
      expect(u.hostname, l.id).toMatch(hosts[l.id]);
    }
  });

  it("keeps logo files local, present and sourced from the same lender", () => {
    for (const l of MORTGAGE_LENDERS.filter((x) => x.logo)) {
      expect(existsSync(`public${l.logo}`), l.id).toBe(true);
      const own = new URL(l.url).hostname.split(".").slice(-3).join(".");
      expect(new URL(l.logoSource!).hostname.endsWith(own.replace(/^(www|mortgage)\./, "")), l.id).toBe(true);
    }
  });

  it("separates banks from non-bank lenders and lists a product for each", () => {
    expect(MORTGAGE_LENDERS.filter((l) => l.kind === "bank").length).toBeGreaterThan(0);
    expect(MORTGAGE_LENDERS.filter((l) => l.kind === "nonbank").length).toBeGreaterThan(0);
    for (const l of MORTGAGE_LENDERS) expect(l.products.length, l.id).toBeGreaterThan(0);
    expect(new Set(MORTGAGE_LENDERS.map((l) => l.id)).size).toBe(MORTGAGE_LENDERS.length);
  });

  it("never claims a partnership", () => {
    const section = readFileSync("src/components/home/BankLogosSection.tsx", "utf8");
    expect(section).not.toMatch(/השותפים שלנו|עובדים עם כל הבנקים/);
    expect(section).toContain("אינה מעידה כשלעצמה על שותפות");
  });

  it("documents every lender that is shown without a logo, with the exact blocker", () => {
    const noLogo = MORTGAGE_LENDERS.filter((l) => !l.logo).map((l) => l.name);
    const textOnly = LENDER_GAPS.filter((g) => g.status === "text only").map((g) => g.name);
    expect(noLogo.sort()).toEqual(textOnly.sort());
    for (const g of LENDER_GAPS) expect(g.blocker.length, g.name).toBeGreaterThan(20);
  });
});
