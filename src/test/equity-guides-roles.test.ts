import { describe, expect, it } from "vitest";
import { getArticle } from "@/data/knowledge";
import { calculatorContent } from "@/seo/landingContent";

// #33 P1, first purchase: one full guide, one short answer, linked both ways. No URL removed.
type B = { type: string; title?: string; items?: { href: string }[] };
const hrefs = (slug: string) =>
  ((getArticle(slug)!.blocks as B[]).filter((b) => b.type === "links").flatMap((b) => b.items!.map((i) => i.href)));

describe("equity guides", () => {
  it("both URLs still exist", () => {
    expect(getArticle("how-much-equity-first-apartment")).toBeDefined();
    expect(getArticle("first-home-equity-2027")).toBeDefined();
  });

  it("the 2027 answer sends readers to the full guide, the affordability calculator and /first-mortgage", () => {
    expect(hrefs("first-home-equity-2027")).toEqual([
      "/knowledge/how-much-equity-first-apartment",
      "/calculators/affordability",
      "/first-mortgage",
    ]);
  });

  it("the full guide keeps its next steps and links to the appraisal answer", () => {
    const h = hrefs("how-much-equity-first-apartment");
    for (const x of ["/first-mortgage", "/calculators/affordability", "/knowledge/first-home-equity-2027"]) expect(h).toContain(x);
  });

  it("the affordability example no longer reads 25% as the full price you can buy", () => {
    const c = calculatorContent["/calculators/affordability"];
    expect(c.example).toContain("לפני ההוצאות שהמשכנתא לא מממנת");
    expect(c.links.map((l) => l.href)).toContain("/knowledge/how-much-equity-first-apartment");
  });
});

describe("service page CTA on mobile", () => {
  it("long CTA labels wrap instead of overflowing (39px on /first-mortgage at 390px)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/pages/ServiceLandingPage.tsx", "utf8");
    expect(src.match(/whitespace-normal/g)?.length).toBe(2);
  });
});
