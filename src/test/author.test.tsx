import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { AuthorByline } from "@/components/AuthorByline";
import { knowledgeArticles } from "@/data/knowledge";
import { articlesData } from "@/data/articlesData";
import { ABOUT_BRAND, ABOUT_SHAY, AUTHOR_ROLES, AUTHOR_URL, authorJsonLd, authorTopicFor, isShay } from "@/lib/author";

const read = (p: string) => readFileSync(p, "utf8");

describe("author signature", () => {
  it("uses the owner's wording and a plain followed link to shayellis.co.il", () => {
    expect(AUTHOR_ROLES.finance).toBe("יועץ עסקי ופיננסי");
    expect(AUTHOR_ROLES.realEstate).toBe("יזם ומשקיע נדל״ן");
    const html = renderToStaticMarkup(<AuthorByline topic="finance" />);
    expect(html).toContain(`<a href="${AUTHOR_URL}" rel="author"`);
    expect(html).toContain(">שי אליס</a>, יועץ עסקי ופיננסי.");
    expect(html).not.toMatch(/nofollow|target=/);
  });

  it("signs every blog article once, at the end, with matching structured data", () => {
    const page = read("src/pages/ArticlePage.tsx");
    expect(page.match(/<AuthorByline/g)?.length).toBe(1);
    expect(page.indexOf("<AuthorByline")).toBeGreaterThan(page.indexOf("נקודות מפתח"));
    expect(page).toContain("author: authorJsonLd(authorTopicFor(article))");
    for (const a of articlesData) expect(authorTopicFor(a), a.slug).toBe("finance");
    expect(authorJsonLd("finance")).toEqual({ "@type": "Person", name: "שי אליס", url: AUTHOR_URL, jobTitle: "יועץ עסקי ופיננסי" });
  });

  it("keeps the existing team attribution on knowledge articles and shows no Shay signature there", () => {
    const page = read("src/pages/KnowledgeArticle.tsx");
    expect(page).toContain("{isShay(article.author) && <AuthorByline");
    expect(page).toContain('{!isShay(article.author) && <span');
    for (const a of knowledgeArticles) expect(isShay(a.author), a.slug).toBe(false);
  });

  it("is ready for a knowledge article written by Shay (default finance, per article override)", () => {
    expect(isShay("שי אליס")).toBe(true);
    expect(authorTopicFor({})).toBe("finance");
    expect(authorTopicFor({ authorTopic: "realEstate" })).toBe("realEstate");
    expect(knowledgeArticles.find((a) => a.slug === "bank-auction-guide")?.authorTopic).toBe("realEstate");
  });

  it("puts the about text in the founder card and keeps the brand story", () => {
    const about = read("src/pages/AboutPage.tsx");
    expect(about).toContain("bio: [...ABOUT_SHAY, ABOUT_BRAND]");
    expect(ABOUT_SHAY.join(" ")).toContain("יוזמי ומייסדי לובי 99 בשנת 2015, כחבר המועצה המייסדת של הארגון");
    expect(read("src/pages/AboutPage.tsx")).toContain('href="https://lobby99.org.il/"');
    expect(ABOUT_SHAY.join(" ")).toContain("לבחון החלטה פיננסית");
    expect(ABOUT_BRAND).toContain("EASY MORTE");
    expect([...ABOUT_SHAY, ABOUT_BRAND].join(" ")).not.toMatch(/ארגון הצרכנים|[–—]| - |שנים של/);
  });
});
