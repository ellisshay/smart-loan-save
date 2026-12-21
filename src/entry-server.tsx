import { renderToPipeableStream } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { HelmetProvider } from "react-helmet-async";
import { Writable } from "node:stream";
import { AppProviders, AppRoutes } from "./App";
import { staticPages, redirects } from "./seo/pages";
import { knowledgeArticles } from "./data/knowledge";
import { articlesData } from "./data/articlesData";

export { redirects };
export { buildLlmsTxt } from "./seo/llmsTxt";
export { PRIVATE_PREFIXES as privateShellRoutes } from "./seo/config";
export { buildFallbackBodyScript, buildFallbackHeadScript, NOT_FOUND_TITLE, PRIVATE_AREA_TITLE } from "./seo/fallbackHead";

/** Every public, indexable URL. Private areas are never listed here. */
export function getPublicRoutes() {
  return ([
    ...staticPages.map((p) => ({ path: p.path, changefreq: p.changefreq, priority: p.priority, lastmod: undefined as string | undefined })),
    ...knowledgeArticles.map((a) => ({ path: `/knowledge/${a.slug}`, changefreq: "monthly" as const, priority: a.isPillar ? "0.8" : "0.6", lastmod: a.updatedDate })),
    ...articlesData.map((a) => ({ path: `/blog/${a.slug}`, changefreq: "monthly" as const, priority: "0.5", lastmod: a.publishDate })),
  ]).filter((r) => !(r.path in redirects));
}

/** Removes NUL characters left by React 18's stream encoder (see render). */
export const stripNul = (s: string) => s.split("\u0000").join("");

export function render(url: string): Promise<{ html: string; head: string }> {
  HelmetProvider.canUseDOM = false;
  const helmetContext: { helmet?: any } = {};
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const sink = new Writable({
      write(chunk, _enc, cb) { chunks.push(Buffer.from(chunk)); cb(); },
      final(cb) {
        // React 18's server renderer can flush its whole 2048-byte view when a multi-byte (Hebrew) character
        // does not fit at the end, leaving an unused zero byte inside the text ("ה\0כוללת"). NUL is never valid
        // in HTML, so it is removed here. Fixed upstream in React 19.
        const html = stripNul(Buffer.concat(chunks).toString("utf8"));
        const h = helmetContext.helmet;
        const head = h ? [h.title, h.meta, h.link, h.script].map((x: any) => x.toString()).join("\n") : "";
        resolve({ html, head });
        cb();
      },
    });
    const stream = renderToPipeableStream(
      <HelmetProvider context={helmetContext}>
        <AppProviders>
          <StaticRouter location={url}>
            <AppRoutes />
          </StaticRouter>
        </AppProviders>
      </HelmetProvider>,
      {
        onAllReady() { stream.pipe(sink); },
        onShellError: reject,
        onError(err) { console.warn(`[prerender] ${url}:`, (err as Error)?.message); },
      },
    );
    setTimeout(() => { stream.abort(); }, 20000);
  });
}
