import { staticPages, HOME_DESCRIPTION } from "./pages";
import { knowledgeArticles, clusters } from "@/data/knowledge";
import { SITE_URL } from "./config";

/**
 * /llms.txt (llmstxt.org): a plain summary of the site for AI answer engines, built from the same data as the
 * pages and the sitemap so it never lists a page that does not exist. Legal pages are left out.
 */
export function buildLlmsTxt(): string {
  const url = (path: string) => (path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path}`);
  const skip = new Set(["/privacy", "/terms", "/cookies", "/cancel", "/accessibility"]);
  const services = staticPages.filter((p) => p.service);
  const tools = staticPages.filter((p) => p.path === "/mortgage-check" || p.path.startsWith("/calculators") || p.path.endsWith("-calculator"));
  const shown = new Set([...services, ...tools].map((p) => p.path));
  const company = staticPages.filter((p) => !shown.has(p.path) && !skip.has(p.path) && p.path !== "/");
  const line = (title: string, path: string, desc: string) => `- [${title}](${url(path)}): ${desc}`;
  const pageLines = (list: typeof staticPages) => list.map((p) => line(p.label, p.path, p.description));

  const guideSections = clusters
    .map((c) => {
      const items = knowledgeArticles.filter((a) => a.clusterId === c.id);
      if (!items.length) return "";
      return [`### ${c.label}`, ...items.map((a) => line(a.title, `/knowledge/${a.slug}`, a.metaDescription))].join("\n");
    })
    .filter(Boolean);

  return [
    "# EASY MORTE",
    "",
    `> ${HOME_DESCRIPTION}`,
    "",
    "EASY MORTE (easymorte.co.il) is an Israeli digital mortgage service, in Hebrew. Clients run the whole process online: a free eligibility check, document upload, a mortgage mix built from Bank of Israel data, and a rate tender with up to 3 banks, while a human team reviews every case. The full process has a fixed price of 3,450 ILS, with no percentage of the loan. Contact: info@easymorte.co.il.",
    "",
    "## Services",
    ...pageLines(services),
    "",
    "## Free checks and calculators",
    ...pageLines(tools),
    "",
    "## Mortgage guides (Hebrew)",
    ...guideSections,
    "",
    "## About and contact",
    ...pageLines(company),
    "",
  ].join("\n");
}
