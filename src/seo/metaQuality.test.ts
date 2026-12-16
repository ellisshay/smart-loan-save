import { describe, expect, it } from "vitest";
import { staticPages } from "./pages";
import { articlesData } from "@/data/articlesData";
import { knowledgeArticles } from "@/data/knowledge";

// Search-result quality: every public page has its own title and description, at a length results show in full.
const entries = [
  ...staticPages.map((p) => ({ id: p.path, title: p.title, description: p.description })),
  ...articlesData.map((a) => ({ id: `/blog/${a.slug}`, title: `${a.title} | EASY MORTE`, description: a.metaDescription })),
  ...knowledgeArticles.map((a) => ({ id: `/knowledge/${a.slug}`, title: `${a.metaTitle ?? a.title} | EASY MORTE`, description: a.metaDescription })),
];

describe("page titles and meta descriptions", () => {
  it("keeps every description between 70 and 160 characters", () => {
    expect(entries.filter((e) => e.description.length < 70 || e.description.length > 160).map((e) => e.id)).toEqual([]);
  });

  it("never repeats a description and always spells משכנתא", () => {
    const seen = new Set<string>();
    for (const e of entries) {
      expect(seen.has(e.description), e.id).toBe(false);
      seen.add(e.description);
      expect(`${e.title} ${e.description}`, e.id).not.toContain("משכנתה");
    }
  });
});
