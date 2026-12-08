/**
 * Generates og.png (1200x630) with zero dependencies.
 * Renders a 5x7 bitmap font into an RGBA buffer, then writes a valid PNG
 * using Node's built-in zlib for the IDAT stream.
 *
 * Run: node tools/make-og.mjs
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const W = 1200;
const H = 630;

/* ---------- 5x7 bitmap font ---------- */
const FONT = {
  A: ['01110','10001','10001','11111','10001','10001','10001'],
  B: ['11110','10001','10001','11110','10001','10001','11110'],
  C: ['01110','10001','10000','10000','10000','10001','01110'],
  D: ['11110','10001','10001','10001','10001','10001','11110'],
  E: ['11111','10000','10000','11110','10000','10000','11111'],
  F: ['11111','10000','10000','11110','10000','10000','10000'],
  G: ['01110','10001','10000','10111','10001','10001','01111'],
  H: ['10001','10001','10001','11111','10001','10001','10001'],
  I: ['00100','00100','00100','00100','00100','00100','00100'],
  J: ['00111','00010','00010','00010','00010','10010','01100'],
  K: ['10001','10010','10100','11000','10100','10010','10001'],
  L: ['10000','10000','10000','10000','10000','10000','11111'],
  M: ['10001','11011','10101','10101','10001','10001','10001'],
  N: ['10001','11001','10101','10011','10001','10001','10001'],
  O: ['01110','10001','10001','10001','10001','10001','01110'],
  P: ['11110','10001','10001','11110','10000','10000','10000'],
  Q: ['01110','10001','10001','10001','10101','10010','01101'],
  R: ['11110','10001','10001','11110','10100','10010','10001'],
  S: ['01111','10000','10000','01110','00001','00001','11110'],
  T: ['11111','00100','00100','00100','00100','00100','00100'],
  U: ['10001','10001','10001','10001','10001','10001','01110'],
  V: ['10001','10001','10001','10001','10001','01010','00100'],
  W: ['10001','10001','10001','10101','10101','11011','10001'],
  X: ['10001','10001','01010','00100','01010','10001','10001'],
  Y: ['10001','10001','01010','00100','00100','00100','00100'],
  Z: ['11111','00001','00010','00100','01000','10000','11111'],
  ' ': ['00000','00000','00000','00000','00000','00000','00000'],
  '-': ['00000','00000','00000','11111','00000','00000','00000'],
  '.': ['00000','00000','00000','00000','00000','01100','01100'],
  '·': ['00000','00000','00000','01100','01100','00000','00000'],
  '/': ['00001','00010','00010','00100','01000','01000','10000']
};

/* ---------- canvas ---------- */
const px = new Uint8Array(W * H * 4);

function setPx(x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  const na = a / 255;
  px[i]     = px[i]     * (1 - na) + r * na;
  px[i + 1] = px[i + 1] * (1 - na) + g * na;
  px[i + 2] = px[i + 2] * (1 - na) + b * na;
  px[i + 3] = 255;
}

function fillRect(x0, y0, w, h, r, g, b, a = 255) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) setPx(x, y, r, g, b, a);
}

function roundRect(x0, y0, w, h, rad, r, g, b, a = 255) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const dx = Math.min(x - x0, x0 + w - 1 - x);
      const dy = Math.min(y - y0, y0 + h - 1 - y);
      if (dx < rad && dy < rad) {
        const cx = rad - dx, cy = rad - dy;
        if (Math.hypot(cx, cy) > rad) continue;
      }
      setPx(x, y, r, g, b, a);
    }
  }
}

/* background: vertical gradient #132a63 -> #2563eb */
for (let y = 0; y < H; y++) {
  const t = y / (H - 1);
  // ease
  const e = t * t * (3 - 2 * t);
  const r = Math.round(0x14 + (0x25 - 0x14) * e);
  const g = Math.round(0x2c + (0x63 - 0x2c) * e);
  const b = Math.round(0x66 + (0xeb - 0x66) * e);
  for (let x = 0; x < W; x++) setPx(x, y, r, g, b);
}

/* soft radial glow top-left */
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const d = Math.hypot((x - 180) / 520, (y - 90) / 420);
    if (d < 1) {
      const a = (1 - d) * 26;
      setPx(x, y, 255, 255, 255, a);
    }
  }
}

/* faint grid lines for a "tool" feel */
for (let x = 0; x < W; x += 60) fillRect(x, 0, 1, H, 255, 255, 255, 8);
for (let y = 0; y < H; y += 60) fillRect(0, y, W, 1, 255, 255, 255, 8);

/* ---------- text ---------- */
function textWidth(str, scale, gap) {
  return str.length * (5 * scale + gap) - gap;
}

function drawText(str, x, y, scale, gap, r, g, b, alpha = 255) {
  let cx = x;
  for (const ch of str.toUpperCase()) {
    const glyph = FONT[ch] || FONT[' '];
    for (let gy = 0; gy < 7; gy++) {
      const row = glyph[gy];
      for (let gx = 0; gx < 5; gx++) {
        if (row[gx] === '1') fillRect(cx + gx * scale, y + gy * scale, scale, scale, r, g, b, alpha);
      }
    }
    cx += 5 * scale + gap;
  }
}

/* logo mark */
roundRect(96, 92, 66, 66, 16, 255, 255, 255, 245);
// three ascending bars inside the mark
fillRect(112, 130, 8, 16, 0x25, 0x63, 0xeb);
fillRect(126, 116, 8, 30, 0x25, 0x63, 0xeb);
fillRect(140, 106, 8, 40, 0x25, 0x63, 0xeb);

drawText('IMAGE SIZE', 176, 104, 6, 10, 255, 255, 255, 235);

/* main headline */
const l1 = 'INCREASE';
const l2 = 'ANY IMAGE';
const s = 14;
const gap = 24;
const y1 = 178;
const y2 = y1 + 7 * s + 38;

drawText(l1, Math.round((W - textWidth(l1, s, gap)) / 2), y1, s, gap, 255, 255, 255, 255);
drawText(l2, Math.round((W - textWidth(l2, s, gap)) / 2), y2, s, gap, 255, 255, 255, 255);

/* accent underline */
const lineW = 220;
fillRect(Math.round((W - lineW) / 2), y2 + 7 * s + 30, lineW, 4, 0xa8, 0xc8, 0xff, 255);

/* subhead */
const sub = 'KB · PIXELS · IN YOUR BROWSER';
drawText(sub, Math.round((W - textWidth(sub, 4, 10)) / 2), y2 + 7 * s + 64, 4, 10, 0xcf, 0xe0, 0xff, 255);

/* ---------- PNG writer ---------- */
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0, 0);
  return Buffer.concat([len, body, crc]);
}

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
  return c ^ 0xffffffff;
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;   // bit depth
ihdr[9] = 6;   // colour type RGBA

const raw = Buffer.alloc(H * (1 + W * 4));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 4)] = 0; // filter: none
  px.slice(y * W * 4, (y + 1) * W * 4).forEach((v, i) => {
    raw[y * (1 + W * 4) + 1 + i] = v;
  });
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0))
]);

mkdirSync(ROOT, { recursive: true });
writeFileSync(resolve(ROOT, 'og.png'), png);
console.log('Wrote og.png —', W + 'x' + H + ',', (png.length / 1024).toFixed(1) + ' KB');
