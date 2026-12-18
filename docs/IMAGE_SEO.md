# Image SEO standard (group wide)

Applies to every public page. Definition of Done for any page, product, article or landing page with meaningful images.

## Chain that must hold for every meaningful image
PAGE KEYWORD → SEARCH INTENT → IMAGE CONTENT → FILENAME → ALT → SURROUNDING CONTENT → LANDING PAGE

1. Look at the image before writing anything. ALT describes what is actually seen, in the page language (Hebrew here).
2. Use the page keyword in ALT only when the image really shows it. Never put a product name on an image of something else.
3. One image, one product. A shared stock image on several products is `GENERIC` or `MISMATCH` and goes to the images to create list below, not to a new ALT.
4. Decorative images (logos in the footer, ornaments) get `alt=""` and are not listed in the sitemap.
5. New files get descriptive names, for example `chocolate-gift-box.webp`. Never `image-1.jpg`, `screenshot.png`, `generated-image.webp`.
6. Existing image URLs are not renamed in bulk. A rename needs every reference updated and a redirect.
7. AI images are marked as illustration and never presented as a real product or a real project.
8. `width` and `height` on every `<img>`. No `loading="lazy"` on the LCP image.

## Infrastructure in this repo
- `scripts/prerender.mjs` collects the content images of every prerendered public page (same origin, non-empty ALT, no logos, SVG or signed URLs) and writes them as `<image:image>` entries into `dist/sitemap.xml` on every build. Tested in `src/seo/sitemap-images.test.ts`. Local build: 65 URLs, 22 image entries.
- Lender logos and the site logo stay decorative (`alt=""`) and out of the sitemap.
- `scripts/image-seo-audit.py`: read-only audit of the live site. Run: `python3 -I scripts/image-seo-audit.py easymorte.co.il /tmp/out 400`

## Images to create or replace (status 18.12.2026)
| Pages | Current image | Match | Needed |
|---|---|---|---|
| 15 knowledge articles | three shared images (family home, dream house, apartments) | GENERIC | one image per article that shows its topic (pre-approval letter, document checklist, pensioner couple, bank auction notice) |
| service pages without an image (bank auction, self employed, pensioners and more) | none | none | one relevant image per service page |

## Measurement
Search Console, Search type: Image. Keep a baseline before changes and compare after 7, 14, 30, 60 and 90 days. An image listed in the sitemap is not proof of indexing.
