/**
 * Replace the placeholder domain across the whole site with the real one.
 *
 *   node tools/set-domain.mjs example.com
 *
 * Rewrites canonical / og:url / og:image / JSON-LD @id + url / sitemap.xml /
 * robots.txt / llms.txt / mailto address.
 */
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Read the domain currently used by the site, straight from the canonical tag. */
function currentDomain() {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const m = html.match(/<link\s+rel="canonical"\s+href="https?:\/\/([^/"]+)/);
  if (!m) throw new Error('could not detect the current domain from index.html canonical');
  return m[1];
}

const OLD = currentDomain();

const raw = process.argv[2] || '';
const NEW = raw.replace(/^https?:\/\//, '').replace(/\/+$/, '');

if (!NEW || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(NEW)) {
  console.error('Usage: node tools/set-domain.mjs yourdomain.com');
  process.exit(1);
}
console.log(`Current domain: ${OLD}`);
if (NEW === OLD) {
  console.log('Already set — nothing to do.');
  process.exit(0);
}

const targets = [];
(function walk(dir) {
  for (const e of readdirSync(dir)) {
    const full = join(dir, e);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (['node_modules', 'dist', '.git'].includes(e)) continue;
      walk(full);
    } else if (/\.(html|xml|txt|md)$/i.test(e) || e === '_headers' || e === '_redirects') {
      targets.push(full);
    }
  }
})(ROOT);

let changed = 0, occurrences = 0;
for (const f of targets) {
  const src = readFileSync(f, 'utf8');
  if (!src.includes(OLD)) continue;
  const n = src.split(OLD).length - 1;
  writeFileSync(f, src.split(OLD).join(NEW), 'utf8');
  changed++; occurrences += n;
  console.log(`  updated ${f.replace(ROOT, '.')} (${n})`);
}

console.log(`\n${occurrences} occurrence(s) across ${changed} file(s) → ${NEW}`);
console.log('Reminder: update the contact address too if it uses the old domain.');
