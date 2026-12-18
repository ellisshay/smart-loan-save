#!/usr/bin/env python3
"""Group Image SEO audit (server HTML only, honest UA, read-only).

Usage: python3 -I image_audit.py <site-host> <outdir> [max_pages]
Writes <outdir>/<host>.json and <outdir>/<host>.csv
Checks per page: <img> in initial HTML (src, alt, loading, width/height, srcset),
CSS background images in inline style, og:image, JSON-LD image fields.
Checks per unique image: HTTP status, content-type, x-robots-tag, redirect, size,
robots.txt of image host (Googlebot-Image and *), signed/temporary URL patterns.
"""
import csv, gzip, html, json, re, sys, time, urllib.parse, urllib.request, urllib.robotparser, zlib
from html.parser import HTMLParser

UA = 'GroupImageAudit/1.0 (site owner audit; read-only)'
TIMEOUT = 25
GENERIC_ALT = re.compile(r'^(image|img|photo|תמונה|picture|logo|banner|untitled|screenshot|hero|לוגו|באנר)\s*\d*$', re.I)
GENERIC_FILE = re.compile(r'(^|/)(image|img|photo|screenshot|untitled|generated[-_ ]?image|download|unnamed|IMG_\d+|DSC_?\d+|\d{6,})[-_ .\d]*\.(png|jpe?g|webp|gif|avif)$', re.I)
SIGNED = re.compile(r'(token=|X-Amz-Signature|signature=|/object/sign/|expires=|Expires=)', re.I)
HEB = re.compile(r'[\u0590-\u05FF]')


def fetch(url, method='GET', limit=None):
    url = urllib.parse.quote(url, safe=":/?&=%#+,;@!$'()*[]~")
    req = urllib.request.Request(url, method=method, headers={'User-Agent': UA, 'Accept-Encoding': 'gzip, deflate'})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            body = b'' if method == 'HEAD' else (r.read(limit) if limit else r.read())
            enc = r.headers.get('Content-Encoding', '')
            if enc == 'gzip':
                body = gzip.decompress(body)
            elif enc == 'deflate':
                body = zlib.decompress(body)
            return {'status': r.status, 'url': r.geturl(), 'headers': dict(r.headers), 'body': body}
    except urllib.error.HTTPError as e:
        return {'status': e.code, 'url': url, 'headers': dict(e.headers or {}), 'body': b''}
    except Exception as e:  # network
        return {'status': 0, 'url': url, 'headers': {}, 'body': b'', 'error': str(e)[:120]}


class Parser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.imgs, self.bg, self.meta, self.ld, self.canonical, self.title = [], [], {}, [], '', ''
        self._ld, self._title, self.lang, self.robots = False, False, '', ''
        self.ctx = []  # nearest heading text for context
        self._h = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'html':
            self.lang = a.get('lang', '')
        if tag == 'img':
            a['_heading'] = self.ctx[-1] if self.ctx else ''
            self.imgs.append(a)
        if tag == 'source' and a.get('srcset'):
            self.imgs.append({'src': a['srcset'].split(',')[0].split()[0], 'alt': None, '_source': True, '_heading': self.ctx[-1] if self.ctx else ''})
        st = a.get('style') or ''
        for m in re.finditer(r'url\((["\']?)([^)"\']+)\1\)', st):
            self.bg.append(m.group(2))
        if tag == 'meta':
            k = (a.get('property') or a.get('name') or '').lower()
            if k in ('og:image', 'twitter:image', 'robots', 'googlebot', 'description'):
                self.meta.setdefault(k, a.get('content', ''))
        if tag == 'link' and (a.get('rel') or '').lower() == 'canonical':
            self.canonical = a.get('href', '')
        if tag == 'script' and (a.get('type') or '') == 'application/ld+json':
            self._ld = True
            self.ld.append('')
        if tag == 'title':
            self._title = True
        if tag in ('h1', 'h2', 'h3'):
            self._h = ''

    def handle_endtag(self, tag):
        if tag == 'script':
            self._ld = False
        if tag == 'title':
            self._title = False
        if tag in ('h1', 'h2', 'h3') and self._h is not None:
            self.ctx.append(self._h.strip()[:80])
            self._h = None

    def handle_data(self, d):
        if self._ld:
            self.ld[-1] += d
        if self._title:
            self.title += d
        if self._h is not None:
            self._h += d


def ld_images(blobs):
    out = []

    def walk(o, typ=''):
        if isinstance(o, dict):
            t = o.get('@type', typ)
            t = ','.join(t) if isinstance(t, list) else t
            for k, v in o.items():
                if k in ('image', 'logo', 'thumbnailUrl', 'contentUrl'):
                    for u in (v if isinstance(v, list) else [v]):
                        if isinstance(u, str):
                            out.append((t, k, u))
                        elif isinstance(u, dict):
                            out.append((t, k, u.get('url') or u.get('contentUrl') or ''))
                walk(v, t)
        elif isinstance(o, list):
            for i in o:
                walk(i, typ)
    types = []
    for b in blobs:
        try:
            j = json.loads(b)
        except Exception:
            continue
        walk(j)
        for m in re.finditer(r'"@type"\s*:\s*"([A-Za-z]+)"', b):
            types.append(m.group(1))
    return out, sorted(set(types))


def sitemap_urls(host, base):
    urls, images, seen = [], {}, set()
    robots = fetch(base + '/robots.txt')
    sms = re.findall(r'(?im)^sitemap:\s*(\S+)', robots['body'].decode('utf-8', 'ignore')) or [base + '/sitemap.xml']
    queue = list(sms)
    while queue:
        sm = queue.pop(0)
        if sm in seen:
            continue
        seen.add(sm)
        r = fetch(sm)
        x = r['body'].decode('utf-8', 'ignore')
        if '<sitemapindex' in x:
            queue += re.findall(r'<loc>\s*([^<\s]+)\s*</loc>', x)
            continue
        for block in re.findall(r'<url>(.*?)</url>', x, re.S):
            m = re.search(r'<loc>\s*([^<\s]+)', block)
            if not m:
                continue
            u = html.unescape(m.group(1))
            urls.append(u)
            images[u] = [html.unescape(i) for i in re.findall(r'<image:loc>\s*([^<\s]+)', block)]
    return robots['body'].decode('utf-8', 'ignore'), sms, urls, images


ROBOTS = {}


def robots_allows(url, agent):
    p = urllib.parse.urlsplit(url)
    origin = f'{p.scheme}://{p.netloc}'
    if origin not in ROBOTS:
        rp = urllib.robotparser.RobotFileParser()
        r = fetch(origin + '/robots.txt')
        if r['status'] == 200:
            rp.parse(r['body'].decode('utf-8', 'ignore').splitlines())
        else:
            rp.parse([])  # 404 => allowed
        ROBOTS[origin] = rp
    return ROBOTS[origin].can_fetch(agent, url)


def main():
    host, out = sys.argv[1], sys.argv[2]
    maxp = int(sys.argv[3]) if len(sys.argv) > 3 else 400
    base = 'https://' + host
    robots_txt, sms, urls, sm_images = sitemap_urls(host, base)
    if not urls:
        urls = [base + '/']
    urls = urls[:maxp]
    pages, imgs = [], {}
    for u in urls:
        r = fetch(u)
        body = r['body'].decode('utf-8', 'ignore')
        p = Parser()
        try:
            p.feed(body)
        except Exception:
            pass
        ldimgs, types = ld_images(p.ld)
        root_empty = bool(re.search(r'<div id="root">\s*</div>', body))
        page = {'url': u, 'status': r['status'], 'final': r['url'], 'title': p.title.strip()[:120], 'lang': p.lang,
                'canonical': p.canonical, 'robots_meta': p.meta.get('robots', ''), 'x_robots': r['headers'].get('X-Robots-Tag', r['headers'].get('x-robots-tag', '')),
                'og_image': p.meta.get('og:image', ''), 'ld_types': types, 'ld_images': ldimgs, 'root_empty': root_empty,
                'n_img': len([i for i in p.imgs if not i.get('_source')]), 'bg_images': p.bg, 'sitemap_images': sm_images.get(u, []), 'imgs': []}
        for i in p.imgs:
            src = i.get('src') or i.get('data-src') or ''
            if not src or src.startswith('data:'):
                continue
            absu = urllib.parse.urljoin(r['url'], html.unescape(src))
            alt = i.get('alt')
            page['imgs'].append({'src': absu, 'alt': alt, 'loading': i.get('loading', ''), 'w': i.get('width', ''), 'h': i.get('height', ''),
                                 'srcset': bool(i.get('srcset')), 'heading': i.get('_heading', ''), 'source_tag': bool(i.get('_source'))})
            imgs.setdefault(absu, {'pages': []})['pages'].append(u)
        for b in p.bg:
            absu = urllib.parse.urljoin(r['url'], b)
            imgs.setdefault(absu, {'pages': []})['pages'].append(u)
            imgs[absu]['css_bg'] = True
        pages.append(page)
        time.sleep(0.15)
    # image checks
    for src, meta in imgs.items():
        r = fetch(src, limit=65536)
        h = {k.lower(): v for k, v in r['headers'].items()}
        meta.update({'status': r['status'], 'final': r['url'], 'redirected': r['url'] != src, 'type': h.get('content-type', ''),
                     'length': h.get('content-length', ''), 'x_robots': h.get('x-robots-tag', ''), 'cache': h.get('cache-control', ''),
                     'signed': bool(SIGNED.search(src)), 'generic_name': bool(GENERIC_FILE.search(urllib.parse.urlsplit(src).path)),
                     'robots_googlebot_image': robots_allows(src, 'Googlebot-Image'), 'robots_star': robots_allows(src, '*'),
                     'same_host': urllib.parse.urlsplit(src).netloc.endswith(host)})
        time.sleep(0.05)
    # summary
    all_tags = [i for p in pages for i in p['imgs'] if not i['source_tag']]
    s = {'host': host, 'sitemaps': sms, 'pages': len(pages), 'pages_ok': sum(1 for p in pages if p['status'] == 200),
         'pages_empty_root': sum(1 for p in pages if p['root_empty']), 'pages_with_img_in_html': sum(1 for p in pages if p['n_img']),
         'unique_images': len(imgs), 'img_tags': len(all_tags),
         'missing_alt_attr': sum(1 for i in all_tags if i['alt'] is None),
         'empty_alt': sum(1 for i in all_tags if i['alt'] == ''),
         'generic_alt': sum(1 for i in all_tags if i['alt'] and GENERIC_ALT.match(i['alt'].strip())),
         'non_hebrew_alt_on_he': sum(1 for p in pages if p['lang'].startswith('he') for i in p['imgs'] if i['alt'] and not HEB.search(i['alt']) and len(i['alt']) > 3),
         'broken': sum(1 for m in imgs.values() if m['status'] != 200),
         'blocked_robots': sum(1 for m in imgs.values() if not m['robots_googlebot_image']),
         'x_robots_noindex': sum(1 for m in imgs.values() if 'noindex' in m['x_robots'].lower()),
         'signed_urls': sum(1 for m in imgs.values() if m['signed']),
         'css_bg_only': sum(1 for m in imgs.values() if m.get('css_bg')),
         'non_image_type': sum(1 for m in imgs.values() if m['status'] == 200 and not m['type'].startswith('image/')),
         'generic_filenames': sum(1 for m in imgs.values() if m['generic_name']),
         'sitemap_image_entries': sum(len(p['sitemap_images']) for p in pages),
         'pages_with_og_image': sum(1 for p in pages if p['og_image']),
         'pages_with_ld_image': sum(1 for p in pages if p['ld_images']),
         'lazy_no_dims': sum(1 for i in all_tags if not (i['w'] and i['h'])),
         'robots_txt_mentions_googlebot_image': 'googlebot-image' in robots_txt.lower()}
    json.dump({'summary': s, 'pages': pages, 'images': imgs}, open(f'{out}/{host}.json', 'w'), ensure_ascii=False, indent=1)
    with open(f'{out}/{host}.csv', 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['page', 'title', 'image', 'alt', 'heading_context', 'status', 'type', 'loading', 'w', 'h', 'in_sitemap', 'robots_ok', 'filename_generic'])
        for p in pages:
            for i in p['imgs']:
                m = imgs.get(i['src'], {})
                w.writerow([p['url'], p['title'], i['src'], i['alt'], i['heading'], m.get('status'), m.get('type'), i['loading'], i['w'], i['h'],
                            i['src'] in p['sitemap_images'], m.get('robots_googlebot_image'), m.get('generic_name')])
    print(json.dumps(s, ensure_ascii=False))


if __name__ == '__main__':
    main()
