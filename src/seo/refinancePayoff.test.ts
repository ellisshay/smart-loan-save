import { describe, expect, it } from "vitest";
import { landingContent } from "./landingContent";

const page = landingContent["/mortgage-refinance"];
const BOI_451 = "https://www.boi.org.il/media/utld2tgp/451.pdf";

describe("/mortgage-refinance payoff report and bank switch", () => {
  const payoff = page.sections.find((s) => s.h2.startsWith("דוח יתרות לסילוק"));
  const sw = page.sections.find((s) => s.h2.startsWith("מעבר לבנק אחר"));

  it("has both sections, each citing directive 451", () => {
    for (const s of [payoff, sw]) {
      expect(s).toBeDefined();
      expect(s!.sources?.map((x) => x.url)).toContain(BOI_451);
    }
  });

  it("states the deadlines from directive 451", () => {
    const text = JSON.stringify(sw);
    expect(text).toContain("שלושה ימי עסקים");
    expect(text).toContain("חמישה ימי עסקים");
    // 451 section 15c(b): a foreign currency check extends the period to 16 business days.
    expect(text).toContain("ככלל תוך חמישה ימי עסקים");
    expect(text).toContain("בשיק במטבע חוץ");
    expect(text).toContain("שישה עשר ימי עסקים");
    expect(text).toContain("שני ימי עסקים");
  });

  it("keeps the free check as the next step", () => {
    expect(page.cta?.href).toBe("/balance-check");
    expect(page.links.map((l) => l.href)).toContain("/balance-check");
  });

  it("uses no dashes in reader text", () => {
    const text = JSON.stringify([payoff, sw, page.faqs]).replace(/https?:\/\/[^"]+/g, "");
    expect(text).not.toMatch(/[–—]| - /);
  });
});

describe("/mortgage-refinance FAQ on payoff confirmation timing", () => {
  it("states five business days as the rule and the foreign currency check exception", () => {
    const faq = page.faqs.find((f) => f.q.includes("מכתב כוונות"))!;
    expect(faq.a).toContain("ככלל תוך חמישה ימי עסקים");
    expect(faq.a).toContain("שישה עשר ימי עסקים");
  });
});
