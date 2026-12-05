import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { landingContent } from "./landingContent";
import { advisorArticles } from "@/data/knowledge/articles/advisor";

const DASH = /[-‐-―־]/;

describe("service page content images (#74, visibility package)", () => {
  const figures = ["/mortgage-refinance", "/first-mortgage"].map((p) => ({ p, f: landingContent[p]!.sections.find((s) => s.figure)!.figure! }));
  for (const { p, f } of figures) {
    it(`${p} has a content image marked as a rendering, with size and no dashes`, () => {
      expect(f.alt.startsWith("הדמיה")).toBe(true);
      expect(f.caption.startsWith("הדמיה")).toBe(true);
      expect(f.width).toBeGreaterThan(0);
      expect(f.height).toBeGreaterThan(0);
      expect(`${f.alt} ${f.caption}`).not.toMatch(DASH);
    });
  }
  it("the generated source images carry an OpenAI C2PA manifest or are visibly synthetic", () => {
    // first-apartment-couple is cropped from home-everyday-couple.jpg, which carries C2PA (OpenAI).
    expect(readFileSync("src/assets/home-everyday-couple.jpg").includes(Buffer.from("C2PA"))).toBe(true);
  });
});

describe("advisor guides lead to the advisor service page", () => {
  for (const a of advisorArticles) {
    it(`${a.slug} links to /mortgage-advisor and the sibling guides`, () => {
      const links = a.blocks.filter((b) => b.type === "links").flatMap((b) => ("items" in b ? b.items : []));
      const hrefs = links.map((l) => l.href);
      expect(hrefs[0]).toBe("/mortgage-advisor");
      for (const o of advisorArticles.filter((x) => x.slug !== a.slug)) expect(hrefs).toContain(`/knowledge/${o.slug}`);
      expect(links.map((l) => l.label).join(" ")).not.toMatch(DASH);
    });
  }
  it("the advisor service page lists all three advisor guides", () => {
    const hrefs = (landingContent["/mortgage-advisor"]!.guides ?? []).map((g) => g.href);
    for (const a of advisorArticles) expect(hrefs).toContain(`/knowledge/${a.slug}`);
  });
});
