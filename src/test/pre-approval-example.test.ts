import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// #33, 5.12: the comparison example states its terms, and the 12 day exception is in the direct answer.
const src = readFileSync("src/data/knowledge/articles/preApproval.ts", "utf8");

function spitzer(principal: number, annualPct: number, months: number) {
  const r = annualPct / 1200;
  return (principal * r) / (1 - (1 + r) ** -months);
}

describe("pre-approval example", () => {
  it("states rate, term and track", () => {
    for (const t of ["ל 25 שנים", "ריבית קבועה לא צמודה", "שפיצר", "4%", "4.35%", "לפני עמלות"]) expect(src).toContain(t);
  });

  it("the stated figures match an independent Spitzer calculation", () => {
    const a = spitzer(1_000_000, 4, 300);
    const b = spitzer(1_000_000, 4.35, 300);
    expect(Math.round(a)).toBe(5278);
    expect(Math.round(b)).toBe(5474);
    expect(Math.round(((b - a) * 300) / 100) / 10).toBe(58.5); // thousands
    expect(src).toContain("5,278");
    expect(src).toContain("5,474");
    expect(src).toContain("כ 58.5 אלף שקל");
  });

  it("direct answer and FAQ both carry 24 days and the 12 day exception", () => {
    const direct = src.match(/directAnswer:\s*"([^"]+)"/)![1];
    expect(direct).toContain("24 ימים");
    expect(direct).toContain("12 ימים");
    const faq = src.match(/q: "כמה זמן תקף אישור עקרוני\?",\s*a: "([^"]+)"/)![1];
    expect(faq).toContain("24 ימים");
    expect(faq).toContain("12 ימים");
  });
});
