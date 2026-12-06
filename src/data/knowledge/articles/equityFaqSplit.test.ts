import { describe, expect, it } from "vitest";
import { aiQuestions2027Articles } from "./aiQuestions2027";
import { firstMortgageArticles } from "./firstMortgage";

const short = aiQuestions2027Articles.find((a) => a.slug === "first-home-equity-2027")!;
const full = firstMortgageArticles.find((a) => a.slug === "how-much-equity-first-apartment")!;
const norm = (q: string) => q.replace(/^האם /, "").replace(/[?\s]/g, "");

describe("equity guides FAQ roles", () => {
  it("share no FAQ question", () => {
    const fullQs = new Set(full.faqs!.map((f) => norm(f.q)));
    for (const f of short.faqs!) expect(fullQs.has(norm(f.q))).toBe(false);
  });

  it("short guide covers low appraisal and points to the full guide for funding sources", () => {
    expect(short.faqs!.some((f) => f.q.includes("שמאות"))).toBe(true);
    expect(short.faqs!.some((f) => f.a.includes("במדריך המלא"))).toBe(true);
  });

  it("full guide keeps the loan and parents' gift questions", () => {
    expect(full.faqs!.some((f) => f.q.includes("הלוואה"))).toBe(true);
    expect(full.faqs!.some((f) => f.q.includes("מתנה מההורים"))).toBe(true);
  });
});
