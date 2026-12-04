import { describe, expect, it } from "vitest";
import { selfEmployedArticles } from "./articles/selfEmployed";
import { landingContent } from "../../seo/landingContent";

// smart-loan-save#76 review: directive 329 asks for documentation and proof of payment; a self-transfer
// is not proof of income by itself. The car loan is deducted once. 40% is a risk threshold, not a cap.
const a = selfEmployedArticles.find((x) => x.slug === "self-employed-mortgage")!;
const text = JSON.stringify(a.blocks) + JSON.stringify(a.takeaways);

describe("self-employed guide: directive 329 claims stay within the source", () => {
  it("a transfer from the business account helps tracking but does not prove income", () => {
    expect(text).toContain("לא מוכיחה הכנסה בעצמה");
    expect(text).toContain("אסמכתאות למקור הכספים");
    const faq = landingContent["/mortgage"]!.faqs.find((f) => f.q.includes("עצמאים"))!;
    expect(faq.a).toContain("לא מוכיחה הכנסה בעצמה");
    expect(faq.a).not.toMatch(/מוכחת בהפקדות/);
  });

  it("the example deducts the car loan once and adds up", () => {
    const monthly = 180000 / 12, disposable = monthly - 1200;
    expect([monthly, disposable, disposable * 0.5, disposable * 0.4]).toEqual([15000, 13800, 6900, 5520]);
    expect(text).toContain("מנכים אותו פעם אחת בלבד");
    for (const n of ["15,000", "13,800", "6,900", "5,520"]) expect(text).toContain(n);
  });

  it("40% is a risk threshold, not a second approval cap", () => {
    expect(text).toContain("40% הוא סף לחישוב הסיכון אצל הבנק, לא תקרה נוספת לאישור");
    expect(text).toContain("זה לא גבול נוסף לאישור");
  });
});
