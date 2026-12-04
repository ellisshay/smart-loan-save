import { describe, it, expect } from "vitest";
import { preApprovalArticles } from "@/data/knowledge/articles/preApproval";
import { landingContent } from "@/seo/landingContent";

// Issue 33 item 06: the pre-approval guide leads from documents to the initial
// check, and /first-mortgage links back to it. The validity period follows
// Bank of Israel directive 451 section 4C, not an unsourced range.
const article = preApprovalArticles.find((a) => a.slug === "pre-approval-explained")!;
const text = JSON.stringify(article);

describe("pre-approval guide", () => {
  it("states the directive 451 terms period with its source, not 30 to 90 days", () => {
    expect(text).not.toContain("30 עד 90");
    expect(text).toContain("24 ימים");
    expect(article.sources?.some((s) => s.url.includes("boi.org.il") && s.label.includes("451"))).toBe(true);
  });

  it("separates salaried and self employed preparation and says it guarantees nothing", () => {
    const h3 = article.blocks.filter((b) => b.type === "h3").map((b) => (b as { text: string }).text);
    expect(h3).toEqual(expect.arrayContaining(["שכירים", "עצמאים"]));
    expect(text).toContain("לא מבטיח אישור");
  });

  it("links to the free check, the full checklist and the first mortgage page", () => {
    const links = article.blocks.flatMap((b) => (b.type === "links" ? b.items.map((i) => i.href) : []));
    expect(links).toEqual(expect.arrayContaining(["/mortgage-check", "/knowledge/documents-checklist", "/first-mortgage"]));
  });

  it("marks the bank comparison example as an illustration", () => {
    const ex = article.blocks.find((b) => b.type === "example") as { text: string };
    expect(ex.text.startsWith("דוגמה להמחשה")).toBe(true);
  });
});

describe("/first-mortgage", () => {
  it("links to the pre-approval guide and the documents checklist", () => {
    const g = (landingContent["/first-mortgage"].guides ?? []).map((l) => l.href);
    expect(g).toEqual(expect.arrayContaining(["/knowledge/pre-approval-explained", "/knowledge/documents-checklist"]));
  });
});
