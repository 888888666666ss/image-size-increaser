/**
 * Static site validator. No dependencies.
 * Checks every HTML file for:
 *   - exactly one <h1>
 *   - non-empty <title> and <meta name="description">
 *   - a <link rel="canonical">
 *   - all JSON-LD blocks parse as valid JSON
 *   - every internal href resolves to a file that exists
 *
 * Run: node tools/validate.mjs
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const files = readdirSync(ROOT).filter((f) => f.endsWith('.html'));
let errors = 0;
let warnings = 0;

const err = (f, m) => { errors++; console.log(`  \u2717 ${f}: ${m}`); };
const warn = (f, m) => { warnings++; console.log(`  \u26a0 ${f}: ${m}`); };

function resolvesTo(href) {
  let p = href.split('#')[0].split('?')[0];
  if (!p) return true;               // pure fragment
  if (p.startsWith('http') || p.startsWith('mailto:') || p.startsWith('tel:')) return true;
  if (p.startsWith('/')) p = p.slice(1);
  if (p === '' ) return true;
  const abs = join(ROOT, p);
  if (existsSync(abs)) return true;
  // Cloudflare Pages pretty URLs: /about -> about.html
  if (!p.endsWith('.html') && existsSync(abs + '.html')) return true;
  if (p.endsWith('/') && existsSync(join(abs, 'index.html'))) return true;
  return false;
}

console.log(`Validating ${files.length} HTML files\n`);

for (const f of files) {
  const html = readFileSync(join(ROOT, f), 'utf8');
  const isSpecial = f === '404.html';   // noindex utility page

  // h1
  const h1s = html.match(/<h1[\s>]/g) || [];
  if (h1s.length === 0) err(f, 'no <h1>');
  else if (h1s.length > 1) err(f, `${h1s.length} <h1> elements (expected 1)`);

  // title
  const title = html.match(/<title>([\s\S]*?)<\/title>/);
  if (!title || !title[1].trim()) err(f, 'missing or empty <title>');
  else if (title[1].length > 65) warn(f, `title is ${title[1].length} chars (aim <= 65 for SERP)`);

  // description
  const desc = html.match(/<meta\s+name="description"\s+content="([^"]*)"/);
  if (!desc) {
    if (!isSpecial) err(f, 'missing meta description');
  } else if (desc[1].length < 70) warn(f, `description only ${desc[1].length} chars`);
  else if (desc[1].length > 175) warn(f, `description is ${desc[1].length} chars (aim <= 175)`);

  // canonical
  if (!/<link\s+rel="canonical"/.test(html) && !isSpecial) err(f, 'missing canonical link');

  // JSON-LD
  const lds = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (lds.length === 0 && !isSpecial) warn(f, 'no JSON-LD structured data');
  for (const [, body] of lds) {
    try {
      JSON.parse(body);
    } catch (e) {
      err(f, 'invalid JSON-LD: ' + e.message);
    }
  }

  // internal links
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  const broken = new Set();
  for (const h of hrefs) {
    if (h.startsWith('data:')) continue;
    if (!resolvesTo(h)) broken.add(h);
  }
  if (broken.size) err(f, 'broken internal links: ' + [...broken].join(', '));

  // script/style asset existence
  const assets = [
    ...[...html.matchAll(/<link[^>]+href="(css\/[^"]+)"/g)].map((m) => m[1]),
    ...[...html.matchAll(/src="(js\/[^"]+)"/g)].map((m) => m[1])
  ];
  for (const a of assets) if (!existsSync(join(ROOT, a))) err(f, 'missing asset: ' + a);
}

// sitemap coverage
const sitemap = readFileSync(join(ROOT, 'sitemap.xml'), 'utf8');
const locs = [...sitemap.matchAll(/<loc>https?:\/\/[^/]+\/([^<]*)<\/loc>/g)].map((m) => m[1]);

// every URL in the sitemap must use the same domain as the canonical tag
const canonicalSite = (readFileSync(join(ROOT, 'index.html'), 'utf8')
  .match(/<link\s+rel="canonical"\s+href="https?:\/\/([^/"]+)/) || [])[1];
const sitemapSite = (sitemap.match(/<loc>https?:\/\/([^/]+)\//) || [])[1];
console.log('\nSitemap');
if (canonicalSite !== sitemapSite) {
  err('sitemap.xml', `domain mismatch: canonical uses ${canonicalSite}, sitemap uses ${sitemapSite}`);
}
for (const loc of locs) {
  const p = loc === '' ? 'index.html' : loc;
  if (!existsSync(join(ROOT, p))) err('sitemap.xml', `listed page does not exist: ${loc}`);
}
const indexable = files.filter((f) => f !== '404.html');
for (const f of indexable) {
  if (!locs.includes(f) && !(f === 'index.html' && locs.includes(''))) {
    warn('sitemap.xml', `${f} is not listed in the sitemap`);
  }
}
console.log(`  ${locs.length} URLs listed`);

console.log(`\n${errors} error(s), ${warnings} warning(s)`);
process.exit(errors ? 1 : 0);
