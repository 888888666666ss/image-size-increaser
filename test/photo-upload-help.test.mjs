import fs from 'node:fs';
import assert from 'node:assert/strict';
const route='/photo-file-size-too-small/';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const cfg=JSON.parse(read('lib/site-config.json'));
const r=cfg.routes.find(x=>x.path===route);
assert.ok(r&&r.index&&r.publicExposure&&r.canonical===route);
assert.ok(cfg.nav.some(x=>x.href===route));
assert.ok(cfg.footerGroups.some(g=>g.links.some(x=>x.href===route)));
assert.ok(read('components/native/registry.tsx').includes('"'+route+'": GuidePage'));
assert.ok(read('components/native/GuidePage.tsx').includes("'/photo-file-size-too-small'"));
const page=JSON.parse(read('content/photo-file-size-too-small.json'));
assert.ok(page.sections.length>=5&&page.faq.length>=4);
assert.match(page.heroText,/example, not a universal upload rule/);
for(const name of ['home','increase-image-size-to-50-kb','increase-image-size-to-100-kb','increase-image-size-to-200-kb','increase-image-size-without-changing-dimensions']){
 assert.ok(read('content/'+name+'.json').includes(route));
}
assert.ok(cfg.publicSalesAllowed===false);
console.log('PASS: indexed upload-help route, live tool registry, honest requirement guidance and all five contextual inward links.');
