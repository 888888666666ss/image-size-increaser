/**
 * Builds a clean deployable directory (dist/) from the site sources.
 * Used for direct uploads via wrangler; the Git integration path does not
 * need this because .assetsignore handles exclusion instead.
 *
 * Run: node tools/build.mjs
 */
import { cpSync, mkdirSync, rmSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');

const FILES = ['robots.txt', 'sitemap.xml', 'llms.txt', '_headers', '_redirects', 'og.png'];
const DIRS = ['css', 'js'];
const HTML = readdirSync(ROOT).filter((f) => f.endsWith('.html'));

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

for (const f of FILES) {
  const src = join(ROOT, f);
  if (!existsSync(src)) { console.warn('missing:', f); continue; }
  cpSync(src, join(DIST, f));
}
for (const d of DIRS) {
  cpSync(join(ROOT, d), join(DIST, d), { recursive: true });
}
for (const h of HTML) {
  cpSync(join(ROOT, h), join(DIST, h));
}

// report
let count = 0, bytes = 0;
(function walk(p) {
  for (const e of readdirSync(p)) {
    const full = join(p, e);
    if (statSync(full).isDirectory()) walk(full);
    else { count++; bytes += statSync(full).size; }
  }
})(DIST);

console.log(`dist/ built — ${count} files, ${(bytes / 1024).toFixed(1)} KB`);
