/**
 * Byte-level tests for the two padding routines.
 * These do not need a browser: they build synthetic but structurally valid
 * JPEG and PNG containers, pad them, and assert the output is both the right
 * size and still a well-formed file with the original bytes intact.
 *
 * Run: node test/pad.test.mjs
 */
import { readFileSync } from 'node:fs';
import { padJpeg, padPng } from '../js/engine.js';

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log('  \u2713 ' + label); }
  else { fail++; console.log('  \u2717 ' + label); }
}

/* ---------------- build a minimal valid-looking JPEG ---------------- */
// SOI + APP0(JFIF) + a fake SOS blob + EOI. Enough structure for the segment
// walker to be meaningful.
function makeJpeg(payloadBytes = 900) {
  const jfif = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  const body = new Uint8Array(payloadBytes);
  for (let i = 0; i < body.length; i++) body[i] = (i * 37) & 0xff;
  const out = new Uint8Array(2 + jfif.length + body.length + 2);
  out[0] = 0xff; out[1] = 0xd8;
  out.set(jfif, 2);
  out.set(body, 2 + jfif.length);
  out[out.length - 2] = 0xff; out[out.length - 1] = 0xd9;
  return out;
}

/* ---------------- build a minimal valid PNG ---------------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  out[0] = (data.length >>> 24) & 0xff;
  out[1] = (data.length >>> 16) & 0xff;
  out[2] = (data.length >>> 8) & 0xff;
  out[3] = data.length & 0xff;
  const typed = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i++) typed[i] = type.charCodeAt(i);
  typed.set(data, 4);
  out.set(typed, 4);
  const crc = crc32(typed);
  out[8 + data.length] = (crc >>> 24) & 0xff;
  out[9 + data.length] = (crc >>> 16) & 0xff;
  out[10 + data.length] = (crc >>> 8) & 0xff;
  out[11 + data.length] = crc & 0xff;
  return out;
}
function makePng() {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const ihdrData = new Uint8Array(13);
  ihdrData[0] = 0; ihdrData[1] = 0; ihdrData[2] = 0; ihdrData[3] = 4; // width 4
  ihdrData[4] = 0; ihdrData[5] = 0; ihdrData[6] = 0; ihdrData[7] = 4; // height 4
  ihdrData[8] = 8; ihdrData[9] = 6; ihdrData[10] = 0; ihdrData[11] = 0; ihdrData[12] = 0;
  const ihdr = pngChunk('IHDR', ihdrData);
  const idat = pngChunk('IDAT', new Uint8Array([1, 2, 3, 4, 5]));
  const iend = pngChunk('IEND', new Uint8Array(0));
  const total = sig.length + ihdr.length + idat.length + iend.length;
  const out = new Uint8Array(total);
  let o = 0;
  out.set(sig, o); o += sig.length;
  out.set(ihdr, o); o += ihdr.length;
  out.set(idat, o); o += idat.length;
  out.set(iend, o);
  return out;
}

/* ---------------- JPEG tests ---------------- */
console.log('\nJPEG padding');
const jpg = makeJpeg(900);
console.log('  source:', jpg.length, 'bytes');

for (const target of [1024, 4096, 5000, 65535, 65536, 65537, 131072, 100000]) {
  const padded = padJpeg(jpg, target);
  const exact = padded.length === target;
  const soi = padded[0] === 0xff && padded[1] === 0xd8;
  const tail = padded[padded.length - 2] === 0xff && padded[padded.length - 1] === 0xd9;
  // walk the segment chain to confirm the inserted COM segments are well formed
  let i = 2, comCount = 0, chainOk = true, guard = 0;
  while (i < padded.length && guard++ < 5000) {
    if (padded[i] !== 0xff) { // reached entropy-coded data; stop walking
      break;
    }
    const marker = padded[i + 1];
    if (marker === 0xd9) break;
    if (marker === 0xfe) {
      const len = (padded[i + 2] << 8) | padded[i + 3];
      if (len < 2 || i + 2 + len > padded.length) chainOk = false;
      comCount++;
      i += 2 + len;
    } else {
      const len = (padded[i + 2] << 8) | padded[i + 3];
      i += 2 + len;
    }
  }
  ok(exact, `target ${target}: output is exactly ${target} bytes (got ${padded.length})`);
  ok(soi && tail, `target ${target}: SOI marker kept, EOI marker still last`);
  ok(chainOk, `target ${target}: all COM segment length fields valid`);
  ok(comCount >= 1, `target ${target}: ${comCount} COM segment(s) inserted`);
}

// the original bytes must survive intact, only shifted forward
{
  const target = 4096;
  const padded = padJpeg(jpg, target);
  const shift = target - jpg.length;
  let intact = true;
  // every original byte after the SOI marker should appear `shift` bytes later
  for (let k = 2; k < jpg.length; k++) {
    if (padded[k + shift] !== jpg[k]) { intact = false; break; }
  }
  ok(intact, 'original pixel stream preserved, only shifted (no byte replaced)');
}

// already-large file must be returned untouched
{
  const padded = padJpeg(jpg, 100);
  ok(padded.length === jpg.length, 'already larger than target: returned unchanged');
}

/* ---------------- PNG tests ---------------- */
console.log('\nPNG padding');
const png = makePng();
console.log('  source:', png.length, 'bytes');

for (const target of [1024, 4096, 70000, 100000]) {
  const padded = padPng(png, target);
  const exact = padded.length === target;
  const sigOk = padded[0] === 0x89 && padded[1] === 0x50 && padded[2] === 0x4e && padded[3] === 0x47;
  // IHDR must still be the first chunk
  const firstType = String.fromCharCode(padded[12], padded[13], padded[14], padded[15]);
  // walk chunks, verify every CRC
  let i = 8, crcOk = true, textCount = 0, sawIend = false, guard = 0;
  while (i < padded.length && guard++ < 10000) {
    const len = (padded[i] << 24 | padded[i + 1] << 16 | padded[i + 2] << 8 | padded[i + 3]) >>> 0;
    const type = String.fromCharCode(padded[i + 4], padded[i + 5], padded[i + 6], padded[i + 7]);
    if (len > padded.length) { crcOk = false; break; }
    const body = padded.subarray(i + 4, i + 8 + len);
    const stored = ((padded[i + 8 + len] << 24) | (padded[i + 9 + len] << 16) | (padded[i + 10 + len] << 8) | padded[i + 11 + len]) >>> 0;
    if (crc32(body) !== stored) { crcOk = false; }
    if (type === 'tEXt') textCount++;
    if (type === 'IEND') { sawIend = true; }
    i += 12 + len;
    if (sawIend) break;
  }
  ok(exact, `target ${target}: output is exactly ${target} bytes (got ${padded.length})`);
  ok(sigOk, `target ${target}: PNG signature intact`);
  ok(firstType === 'IHDR', `target ${target}: IHDR still the first chunk (got ${firstType})`);
  ok(crcOk, `target ${target}: every chunk CRC-32 validates`);
  ok(sawIend, `target ${target}: IEND chunk present`);
  if (target > 1024) ok(textCount >= 1, `target ${target}: ${textCount} tEXt chunk(s) inserted`);
}

/* ---------------- real-file round trip ---------------- */
console.log('\nReal file integrity');
{
  const real = new Uint8Array(readFileSync(new URL('../public/images/byte-field-background.png', import.meta.url)));
  const target = real.length + 150000;
  const padded = padPng(real, target);
  ok(padded.length === target, `real PNG padded to exactly ${target} bytes`);

  // every original byte must appear, in order, with only the inserted chunk
  // shifting the tail — nothing overwritten
  const head = 33; // signature + IHDR
  let headIntact = true;
  for (let i = 0; i < head; i++) if (padded[i] !== real[i]) { headIntact = false; break; }
  ok(headIntact, 'signature and IHDR byte-identical');

  const shift = target - real.length;
  let tailIntact = true;
  for (let i = head; i < real.length; i++) {
    if (padded[i + shift] !== real[i]) { tailIntact = false; break; }
  }
  ok(tailIntact, `all ${real.length - head} original bytes preserved verbatim after the inserted chunk`);
}

/* ---------------- summary ---------------- */
console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
