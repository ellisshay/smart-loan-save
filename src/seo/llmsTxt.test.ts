import { describe, expect, it } from "vitest";
import { buildLlmsTxt } from "./llmsTxt";
import { knowledgeArticles } from "@/data/knowledge";

describe("llms.txt", () => {
  const txt = buildLlmsTxt();
  it("starts with the site name and lists every guide on the canonical domain", () => {
    expect(txt.startsWith("# EASY MORTE\n")).toBe(true);
    for (const a of knowledgeArticles) expect(txt, a.slug).toContain(`https://easymorte.co.il/knowledge/${a.slug}`);
  });
  it("never lists private or legal pages", () => {
    for (const p of ["/dashboard", "/admin", "/privacy", "/terms"]) expect(txt).not.toContain(`easymorte.co.il${p})`);
  });
});
