import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { exactGuideTargetKB, checkExactGuideTarget } from '../lib/exact-guide-target.ts';
const config = JSON.parse(readFileSync(new URL('../lib/site-config.json', import.meta.url)));
const registry = readFileSync(new URL('../components/native/registry.tsx', import.meta.url),'utf8');
const home = readFileSync(new URL('../content/home.json', import.meta.url),'utf8');
for (const target of [50,100,200]) {
 const path = `/increase-image-size-to-${target}-kb/`;
 const route = config.routes.find(r=>r.path===path);
 assert.ok(route?.index && route.canonical===path && route.publicExposure);
 assert.equal(exactGuideTargetKB(path),target);
 assert.ok(config.nav.some(l=>l.href===path));
 assert.ok(config.footerGroups.some(g=>g.links.some(l=>l.href===path)));
 assert.ok(registry.includes(`"${path}": GuidePage`));
 assert.ok(home.includes(path));
 const c=JSON.parse(readFileSync(new URL(`../content/${route.contentKey}.json`,import.meta.url)));
 assert.ok(c.sections.length>=4 && c.faq.length>=2);
 for(const source of [2158,target*1000]) assert.equal(checkExactGuideTarget(source,target*1000),true);
 assert.equal(checkExactGuideTarget(target*1000+1,target*1000),false);
}
assert.equal(exactGuideTargetKB('/pricing/'),undefined);
assert.equal(checkExactGuideTarget(1,NaN),false);
assert.equal(checkExactGuideTarget(1,Infinity),false);
assert.equal(config.publicSalesAllowed,false);
assert.equal(config.runtimeCapabilityTruth.billingE2E,false);
console.log('PASS: 3 exact-guide routes, content, canonical/index flags, 3-way nav, footer, home links, and target validation; billing remains disabled.');
