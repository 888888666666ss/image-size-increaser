import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolveFixedSizeTarget } from '../lib/size-target.ts';

test('50 and 200 KB routes use exact decimal byte targets', () => {
  assert.deepEqual(resolveFixedSizeTarget('exact', 31000, 50000, 60000), { bytes: 50000 });
  assert.deepEqual(resolveFixedSizeTarget('exact', 132000, 200000, 240000), { bytes: 200000 });
});
test('an already exact file stays exact and an oversized file is not silently retargeted', () => {
  assert.deepEqual(resolveFixedSizeTarget('exact', 50000, 50000, 60000), { bytes: 50000 });
  assert.deepEqual(resolveFixedSizeTarget('exact', 200001, 200000, 240000), { error: 'too-large' });
});
test('ranges retain already valid source size and reject invalid ranges and oversize files', () => {
  assert.deepEqual(resolveFixedSizeTarget('range', 132000, 100000, 200000), { bytes: 132000 });
  assert.deepEqual(resolveFixedSizeTarget('range', 80000, 100000, 200000), { bytes: 100000 });
  assert.deepEqual(resolveFixedSizeTarget('range', 200001, 100000, 200000), { error: 'too-large' });
  assert.deepEqual(resolveFixedSizeTarget('range', 40000, 100000, 90000), { error: 'invalid' });
  assert.deepEqual(resolveFixedSizeTarget('exact', 1000, 0, 0), { error: 'invalid' });
});
test('both new public sitemap routes and the old 100 KB guide have a crawlable homepage entry', async () => {
  const json = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
  const site = await json('../lib/site-config.json'), home = await json('../content/home.json');
  const entry = home.sections.find(s => s.id === 'popular-targets');
  for (const kb of [50, 100, 200]) {
    const path = '/increase-image-size-to-' + kb + '-kb/';
    assert.ok(entry.body.includes('(' + path + ')'));
    const route = site.routes.find(r => r.path === path);
    const content = await json('../content/' + route.contentKey + '.json');
    assert.equal(route.canonical, path);
    assert.ok(route.index && content.h1.includes(String(kb)));
  }
  assert.ok(!home.sections.some(s => s.id === 'tool'), 'the original tool component owns the anchor');
});
