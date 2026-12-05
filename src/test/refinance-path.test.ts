import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { getArticle } from "@/data/knowledge";

// #33 P1: guide -> calculator (estimate) -> check or service.
describe("refinance path", () => {
  const a = getArticle("is-refinance-worth-it")!;

  it("the guide's main button goes to the refinance calculator", () => {
    expect(a.calculator).toEqual({ label: "מחשבון מחזור: אומדן ראשוני", href: "/refinance-calculator" });
  });

  it("the next step block lists estimate, report check, quick check and service, in that order", () => {
    const blocks = a.blocks as { type: string; title?: string; items?: { href: string }[] }[];
    const next = blocks.find((b) => b.type === "links" && b.title === "הצעד הבא")!;
    expect(next.items!.map((i) => i.href)).toEqual(["/refinance-calculator", "/balance-check", "/mortgage-check", "/mortgage-refinance"]);
  });

  it("says plainly that the calculator is an estimate", () => {
    const text = JSON.stringify(a.blocks);
    expect(text).toContain("זה אומדן בלבד");
    expect(text).toContain("ריבית ממוצעת אחת");
  });

  it("the calculator CTA separates estimate from check and keeps both next steps", () => {
    const src = readFileSync("src/pages/RefinanceCalculator.tsx", "utf8");
    expect(src).toContain("זה אומדן לפי ריבית ממוצעת אחת");
    expect(src).toContain('href: "/balance-check"');
    expect(src).toContain('href: "/mortgage-check"');
  });
});
