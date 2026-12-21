// Build-time public prerender plus empty, noindex app shells. Runs after Vite builds.
// Writes dist/<route>/index.html with full HTML + head tags, plus sitemap.xml.
// Never fails the build: on any error the SPA build stays intact.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const SITE_URL = "https://easymorte.co.il";
const DIST = resolve(process.env.PRERENDER_DIST || "dist");
const SSR_DIR = resolve(process.env.PRERENDER_SSR || "dist-ssr");

// Minimal browser globals so modules that touch storage at import time can load in Node.
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
globalThis.localStorage ??= mem();
globalThis.sessionStorage ??= mem();

const escapeXml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Content images really present in a rendered page: same origin, non-empty ALT (empty = decorative),
// not a logo, icon or SVG, never a signed URL. Used for <image:image> entries in sitemap.xml.
export function pageImages(html, pageUrl) {
  const out = [];
  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    const src = /\ssrc="([^"]+)"/i.exec(tag)?.[1];
    const alt = /\salt="([^"]*)"/i.exec(tag)?.[1] ?? "";
    if (!src || !alt.trim() || src.startsWith("data:")) continue;
    let url;
    try { url = new URL(src.replace(/&amp;/g, "&"), pageUrl); } catch { continue; }
    if (url.origin !== new URL(SITE_URL).origin) continue;
    if (/(token|signature|expires)=/i.test(url.search)) continue;
    if (/(^|\/)(logo|favicon|icon|apple-touch|og-)[^/]*$/i.test(url.pathname) || url.pathname.endsWith(".svg")) continue;
    if (!out.includes(url.href)) out.push(url.href);
  }
  return out;
}

function writeSitemap(routes, imagesByPath = new Map()) {
  const seen = new Set();
  const urls = routes
    .filter((r) => !seen.has(r.path) && seen.add(r.path))
    .map((r) => {
      const loc = r.path === "/" ? `${SITE_URL}/` : `${SITE_URL}${r.path}`;
      const lastmod = r.lastmod && /^\d{4}-\d{2}-\d{2}$/.test(r.lastmod)
        ? `\n    <lastmod>${r.lastmod}</lastmod>` : "";
      const cf = r.changefreq ? `\n    <changefreq>${r.changefreq}</changefreq>` : "";
      const pr = r.priority ? `\n    <priority>${r.priority}</priority>` : "";
      const img = (imagesByPath.get(r.path) ?? []).map((u) => `\n    <image:image><image:loc>${escapeXml(u)}</image:loc></image:image>`).join("");
      return `  <url>\n    <loc>${escapeXml(loc)}</loc>${lastmod}${cf}${pr}${img}\n  </url>`;
    });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join("\n")}\n</urlset>\n`;
  writeFileSync(join(DIST, "sitemap.xml"), xml);
  if (process.env.PRERENDER_WRITE_PUBLIC) writeFileSync(resolve("public/sitemap.xml"), xml);
  const imageCount = [...imagesByPath.values()].reduce((n, list) => n + list.length, 0);
  console.log(`[prerender] sitemap.xml: ${urls.length} URLs, ${imageCount} images`);
}

function stripDefaultHead(tpl) {
  return tpl
    .replace(/<title>[\s\S]*?<\/title>\s*/i, "")
    .replace(/<meta\s+name="description"[^>]*>\s*/gi, "")
    .replace(/<meta\s+name="robots"[^>]*>\s*/gi, "")
    .replace(/<meta\s+property="og:(title|description|url|image|type)"[^>]*>\s*/gi, "")
    .replace(/<meta\s+name="twitter:(card|title|description|image)"[^>]*>\s*/gi, "")
    .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, "");
}

function outFile(path) {
  return path === "/" ? join(DIST, "index.html") : join(DIST, path.replace(/^\//, ""), "index.html");
}

async function main() {
  const entry = join(SSR_DIR, "entry-server.js");
  if (!existsSync(entry)) { console.warn("[prerender] SSR bundle missing, skipping"); return; }
  const template = readFileSync(join(DIST, "index.html"), "utf8");
  const base = stripDefaultHead(template);
  const privateBase = base.replace(/<script\b[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>\s*/gi, "");
  const { render, getPublicRoutes, buildLlmsTxt, redirects, privateShellRoutes, buildFallbackHeadScript, buildFallbackBodyScript, NOT_FOUND_TITLE, PRIVATE_AREA_TITLE } = await import(pathToFileURL(entry).href);
  const privateShell = privateBase.replace("</head>", `<title>${PRIVATE_AREA_TITLE}</title>\n<meta name="robots" content="noindex,nofollow">\n</head>`);
  // No data-prerendered marker: the unchanged client entry renders the app fresh.
  writeFileSync(join(DIST, "spa.html"), privateShell);
  for (const path of privateShellRoutes) {
    const file = outFile(path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, privateShell);
  }
  const routes = getPublicRoutes();
  // Written first so a failure below still leaves a sitemap; rewritten with images at the end.
  writeSitemap(routes);
  if (buildLlmsTxt) {
    writeFileSync(join(DIST, "llms.txt"), buildLlmsTxt());
    console.log("[prerender] llms.txt written");
  }
  const imagesByPath = new Map();

  let ok = 0, failed = 0;
  for (const r of routes) {
    try {
      const { html, head } = await render(r.path);
      imagesByPath.set(r.path, pageImages(html, r.path === "/" ? `${SITE_URL}/` : `${SITE_URL}${r.path}`));
      if (!html.includes("<h1")) throw new Error("no <h1> rendered");
      if (html.includes("\u0000")) throw new Error("NUL character in rendered HTML");
      let page = base.replace("</head>", `${head}\n</head>`).replace('<div id="root"></div>', `<div id="root" data-prerendered="${r.path}">${html}</div>`);
      // index.html is also the host's SPA fallback. Correct homepage head tags when that file is reused.
      if (r.path === "/") {
        page = page
          .replace("</head>", `<script>${buildFallbackHeadScript()}</script>\n</head>`)
          .replace("</body>", `<script>${buildFallbackBodyScript()}</script>\n</body>`);
      }
      const file = outFile(r.path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, page);
      ok++;
    } catch (e) {
      failed++;
      console.warn(`[prerender] failed ${r.path}: ${e?.message}`);
    }
  }
  writeSitemap(routes, imagesByPath);
  // Old URLs: static meta-refresh + canonical so crawlers consolidate on the new URL.
  for (const [from, to] of Object.entries(redirects)) {
    const target = `${SITE_URL}${to}`;
    const file = outFile(from);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `<!doctype html><html lang="he" dir="rtl"><head><meta charset="UTF-8"><title>הועבר</title><link rel="canonical" href="${target}"><meta name="robots" content="noindex,follow"><meta http-equiv="refresh" content="0;url=${to}"><script>location.replace(${JSON.stringify(to)})</script></head><body><a href="${to}">המשך לעמוד</a></body></html>`);
  }
  try {
    const notFound = await render("/404");
    const hasTitle = notFound.head.includes(NOT_FOUND_TITLE);
    const hasNoindex = notFound.head.includes("noindex");
    const hasCanonical = /rel="canonical"|rel='canonical'/i.test(notFound.head);
    if (!hasTitle || !hasNoindex || hasCanonical || !notFound.html.includes("<h1")) {
      throw new Error("not-found head must have its own title and noindex, and no canonical");
    }
    // No data-prerendered marker: the client renders the real URL, not this placeholder path.
    const notFoundPage = base
      .replace("</head>", `${notFound.head}\n</head>`)
      .replace('<div id="root"></div>', `<div id="root">${notFound.html}</div>`);
    writeFileSync(join(DIST, "404.html"), notFoundPage);
    console.log("[prerender] 404.html");
  } catch (e) {
    failed++;
    console.warn(`[prerender] failed 404.html: ${e?.message}`);
  }
  console.log(`[prerender] ${ok} pages prerendered, ${failed} failed, ${privateShellRoutes.length} private shells, ${Object.keys(redirects).length} redirects`);
  rmSync(SSR_DIR, { recursive: true, force: true });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main().then(() => process.exit(0)).catch((e) => { console.warn("[prerender] skipped:", e?.message); process.exit(0); });
