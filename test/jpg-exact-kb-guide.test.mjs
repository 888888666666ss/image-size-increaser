import assert from "node:assert/strict";
import fs from "node:fs";
import { padImageBytes, PaddingConstraintError } from "../lib/format-safe-image-padding.ts";
const read = p => fs.readFileSync(new URL("../"+p, import.meta.url),"utf8");
const route = "/increase-image-size-in-kb-jpg/";
const config = JSON.parse(read("lib/site-config.json"));
const info = config.routes.find(r => r.path === route);
assert.ok(info?.index && info.publicExposure && info.canonical === route);
assert.ok(config.nav.some(x => x.href === route));
assert.ok(config.footerGroups.some(g => g.links.some(x => x.href === route)));
assert.ok(read("content/home.json").includes(route));
assert.ok(read("components/native/registry.tsx").includes('"'+route+'": GuidePage'));
assert.ok(read("components/native/GuidePage.tsx").includes("jpgOnly={jpgOnly}"));
const tool = read("components/native/ImageByteTool.tsx");
assert.match(tool,/jpgOnly \? \["image\/jpeg"\] : allowed/);
const copy = JSON.parse(read("content/increase-image-size-in-kb-jpg.json"));
assert.ok(copy.sections.length >= 5 && copy.faq.length >= 4);
assert.match(copy.heroText,/not resolution or sharpness/);
assert.match(copy.sections.find(s=>s.id==="why-jpg").body,/does not guarantee acceptance/);
assert.ok(copy.sections.find(s=>s.id==="related-tools").body.includes("/photo-file-size-too-small/"));
const fixture = Buffer.from(JSON.parse(read("test/format-safe-padding.test.mjs").match(/const fixtures = (\{[^\n]+\});/)[1])["image/jpeg"],"base64");
for (const exact of [50000,100000]) {
  const out = Buffer.from(padImageBytes(fixture,"image/jpeg",exact));
  assert.equal(out.length,exact);
  assert.deepEqual(out.subarray(0,2),fixture.subarray(0,2));
  assert.deepEqual(out.subarray(-2),fixture.subarray(-2));
  // Remove each injected JPEG COM marker immediately after APP headers and
  // recover the original file byte-for-byte, including its encoded scan.
  let pos = 2;
  while (out[pos]===255 && out[pos+1]>=224 && out[pos+1]<=239) pos+=2+out.readUInt16BE(pos+2);
  const before = out.subarray(0,pos);
  while(out[pos]===255 && out[pos+1]===254) pos+=2+out.readUInt16BE(pos+2);
  assert.deepEqual(Buffer.concat([before,out.subarray(pos)]),fixture);
}
assert.throws(()=>padImageBytes(fixture,"image/jpeg",fixture.length+3),PaddingConstraintError);
console.log("PASS: registered canonical JPG route, reciprocal links and JPG-only input; 50/100 KB JPEG outputs preserve original encoded byte stream.");
