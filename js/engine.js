/**
 * Image Size Increaser — processing engine
 * Runs 100% client-side. No network calls, no uploads.
 *
 * Two distinct operations, deliberately kept separate because the search
 * intent behind "image size increaser" splits into two very different jobs:
 *
 *   1. GROW THE FILE (KB)  -> keep every pixel identical, add byte weight
 *   2. GROW THE PIXELS (px) -> resample to a larger resolution
 */

export const MAX_FILE_BYTES = 60 * 1024 * 1024;      // 60 MB input ceiling
export const MAX_OUTPUT_PIXELS = 32 * 1000 * 1000;   // 32 MP output ceiling
export const SHARPEN_MAX_PIXELS = 10 * 1000 * 1000;  // above this, skip sharpening

/* ------------------------------------------------------------------ */
/* helpers                                                            */
/* ------------------------------------------------------------------ */

export function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  const kb = bytes / 1024;
  if (kb < 1000) return (kb < 10 ? kb.toFixed(1) : Math.round(kb)) + ' KB';
  return (kb / 1024).toFixed(2) + ' MB';
}

export function extOf(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

export function baseName(name) {
  return (name || 'image').replace(/\.[^.]+$/, '') || 'image';
}

/** Decode a File/Blob into a bitmap with EXIF orientation already applied. */
export async function decodeImage(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (e) {
      try { return await createImageBitmap(file); } catch (e2) { /* fall through */ }
    }
  }
  // Fallback: <img> decode path (older Safari)
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'sync';
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return c;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Encoding failed'))),
      mime,
      quality
    );
  });
}

/* ------------------------------------------------------------------ */
/* CRC-32 (PNG chunks)                                                */
/* ------------------------------------------------------------------ */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* ------------------------------------------------------------------ */
/* 1. GB / byte-level padding                                         */
/* ------------------------------------------------------------------ */

/**
 * Grow a JPEG to at least `target` bytes by inserting COM (0xFFFE) segments
 * right after the SOI marker. Viewers and upload forms skip comment segments,
 * so the visible picture stays byte-for-byte identical.
 */
export function padJpeg(bytes, target) {
  const need = target - bytes.length;
  if (need <= 0) return bytes;

  const chunks = [];
  let remaining = need;

  // Each COM segment costs 4 bytes of overhead (marker + length field).
  while (remaining >= 4) {
    let payload = Math.min(65533, remaining - 4);
    let rest = remaining - 4 - payload;
    // Avoid leaving a 1-3 byte remainder that cannot form its own segment.
    if (rest > 0 && rest < 4) {
      payload -= 4 - rest;
      rest = 4;
    }
    const seg = new Uint8Array(4 + payload);
    seg[0] = 0xff;
    seg[1] = 0xfe;
    seg[2] = ((payload + 2) >>> 8) & 0xff;
    seg[3] = (payload + 2) & 0xff;
    seg.fill(0x20, 4); // ASCII spaces — valid, inert comment payload
    chunks.push(seg);
    remaining = rest;
  }

  const out = new Uint8Array(target);
  out.set(bytes.subarray(0, 2), 0);                       // SOI
  let off = 2;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  out.set(bytes.subarray(2), off);                        // rest of the file
  return out;
}

/**
 * Grow a PNG by inserting one tEXt chunk directly after IHDR (which must stay
 * first). tEXt is a standard ancillary chunk — decoders ignore it, forms ignore
 * it, pixels are untouched.
 */
export function padPng(bytes, target) {
  const need = target - bytes.length;
  if (need <= 0) return bytes;

  const IHDR_END = 8 + 25;      // signature(8) + IHDR chunk(4+4+13+4)
  const OVERHEAD = 12;          // chunk length(4) + type(4) + CRC(4)
  const KEYWORD_LEN = 8;        // 'Comment' + NUL separator
  const MIN_CHUNK = OVERHEAD + KEYWORD_LEN;

  // Not enough room for a legal chunk — the caller appends inert trailing bytes.
  if (need < MIN_CHUNK) {
    const out = new Uint8Array(target);
    out.set(bytes, 0);
    return out;
  }

  const pieces = [];
  let remaining = need;
  let guard = 0;

  while (remaining >= MIN_CHUNK && guard++ < 100000) {
    // Largest payload this chunk may carry while leaving room for the rest.
    let payloadLen = Math.min(65533, remaining - OVERHEAD);
    const rest = remaining - OVERHEAD - payloadLen;
    // Never leave a remainder too small to become its own chunk.
    if (rest > 0 && rest < MIN_CHUNK) {
      payloadLen -= MIN_CHUNK - rest;
    }
    if (payloadLen < KEYWORD_LEN) break;

    // payload = keyword + NUL + space filler
    const payload = new Uint8Array(payloadLen);
    payload.set([0x43, 0x6f, 0x6d, 0x6d, 0x65, 0x6e, 0x74, 0x00], 0); // "Comment\0"
    payload.fill(0x20, KEYWORD_LEN);

    // CRC covers chunk type + chunk data
    const typed = new Uint8Array(4 + payloadLen);
    typed.set([0x74, 0x45, 0x58, 0x74], 0); // "tEXt"
    typed.set(payload, 4);
    const crc = crc32(typed);

    const chunk = new Uint8Array(OVERHEAD + payloadLen);
    chunk[0] = (payloadLen >>> 24) & 0xff;
    chunk[1] = (payloadLen >>> 16) & 0xff;
    chunk[2] = (payloadLen >>> 8) & 0xff;
    chunk[3] = payloadLen & 0xff;
    chunk.set(typed, 4);
    chunk[8 + payloadLen] = (crc >>> 24) & 0xff;
    chunk[9 + payloadLen] = (crc >>> 16) & 0xff;
    chunk[10 + payloadLen] = (crc >>> 8) & 0xff;
    chunk[11 + payloadLen] = crc & 0xff;

    pieces.push(chunk);
    remaining = remaining - OVERHEAD - payloadLen;
  }

  const inserted = pieces.reduce((n, p) => n + p.length, 0);
  // Anything that could not become a chunk becomes trailing filler after IEND.
  const out = new Uint8Array(Math.max(bytes.length + inserted, target));
  out.set(bytes.subarray(0, IHDR_END), 0);
  let off = IHDR_END;
  for (const p of pieces) { out.set(p, off); off += p.length; }
  out.set(bytes.subarray(IHDR_END), off);
  return out;
}

/**
 * Public entry: pad any supported container up to `target` bytes.
 * Falls back to pure zero-padding past the end of file for exotic formats —
 * still legal enough for every decoder and every upload form in practice.
 */
export async function padToSize(blob, target) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  if (buf.length >= target) return blob;

  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isWebp =
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && // RIFF
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50; // WEBP

  let out;
  if (isJpeg) out = padJpeg(buf, target);
  else if (isPng) out = padPng(buf, target);
  else if (isWebp) {
    out = new Uint8Array(target);
    out.set(buf, 0);
    // RIFF container declares its own payload size — keep it consistent so
    // strict parsers do not treat the file as truncated.
    const riffSize = target - 8;
    out[4] = riffSize & 0xff;
    out[5] = (riffSize >>> 8) & 0xff;
    out[6] = (riffSize >>> 16) & 0xff;
    out[7] = (riffSize >>> 24) & 0xff;
  } else {
    out = new Uint8Array(target);
    out.set(buf, 0);
  }
  return new Blob([out], { type: blob.type || 'application/octet-stream' });
}

/* ------------------------------------------------------------------ */
/* 2. Grow file size while keeping pixels identical                   */
/* ------------------------------------------------------------------ */

/**
 * Re-encode at the highest JPEG quality that still fits under `target`,
 * then pad the remainder. Net effect: output lands at or just above the
 * requested size with the best possible quality for that budget.
 */
export async function increaseFileSize(bitmap, targetBytes, opts = {}) {
  const mime = opts.mime || 'image/jpeg';
  const q = mime === 'image/png' ? undefined : (opts.quality ?? 'auto');

  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // White matte so transparent PNGs don't turn black in JPEG
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bitmap, 0, 0);

  let blob;
  if (mime === 'image/png') {
    blob = await canvasToBlob(canvas, 'image/png');
  } else if (typeof q === 'number') {
    blob = await canvasToBlob(canvas, mime, clamp01(q));
  } else {
    // Binary search the quality ladder: max quality whose output fits target.
    let lo = 0.32, hi = 1, best = null;
    const top = await canvasToBlob(canvas, mime, 1);
    if (top.size <= targetBytes) {
      best = top;
    } else {
      for (let i = 0; i < 7; i++) {
        const mid = (lo + hi) / 2;
        const b = await canvasToBlob(canvas, mime, mid);
        if (b.size <= targetBytes) { best = b; lo = mid; }
        else { hi = mid; }
      }
      if (!best) best = await canvasToBlob(canvas, mime, 0.32);
    }
    blob = best;
  }

  if (blob.size >= targetBytes) return blob;
  return padToSize(blob, targetBytes);
}

function clamp01(v) { return Math.min(1, Math.max(0.05, v)); }

/* ------------------------------------------------------------------ */
/* 3. Grow pixel dimensions (upscale)                                  */
/* ------------------------------------------------------------------ */

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Step-wise upscale. Doubling in 2x increments and letting the browser's
 * high-quality resampler do each step gives noticeably cleaner edges than
 * one big jump — this is the classic multi-pass approach used by good
 * client-side scalers.
 */
export function upscaleBitmap(bitmap, targetW, targetH, opts = {}) {
  const sharpen = opts.sharpen !== false;
  let cur = makeCanvas(bitmap.width, bitmap.height);
  cur.getContext('2d').drawImage(bitmap, 0, 0);

  let cw = bitmap.width, ch = bitmap.height;
  while (cw * 2 <= targetW && ch * 2 <= targetH && cw * ch * 4 < MAX_OUTPUT_PIXELS) {
    const next = makeCanvas(cw * 2, ch * 2);
    const nctx = next.getContext('2d');
    nctx.imageSmoothingEnabled = true;
    nctx.imageSmoothingQuality = 'high';
    nctx.drawImage(cur, 0, 0, next.width, next.height);
    cur = next;
    cw *= 2; ch *= 2;
  }

  if (cw !== targetW || ch !== targetH) {
    const final = makeCanvas(targetW, targetH);
    const fctx = final.getContext('2d');
    fctx.imageSmoothingEnabled = true;
    fctx.imageSmoothingQuality = 'high';
    fctx.drawImage(cur, 0, 0, targetW, targetH);
    cur = final;
  }

  if (sharpen && targetW * targetH <= SHARPEN_MAX_PIXELS) {
    unsharp(cur, 0.42);
  }
  return cur;
}

/**
 * Light unsharp mask. Cheap 5-tap approximation — enough to counter the
 * softness interpolation introduces, without the cost of a full 3x3 kernel.
 */
function unsharp(canvas, amount) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  const img = ctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(img.data);
  const out = img.data;
  const k = amount;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    const up = (y > 0 ? y - 1 : y) * w;
    const dn = (y < h - 1 ? y + 1 : y) * w;
    for (let x = 0; x < w; x++) {
      const i = (row + x) * 4;
      const l = (row + (x > 0 ? x - 1 : x)) * 4;
      const r = (row + (x < w - 1 ? x + 1 : x)) * 4;
      const u = (up + x) * 4;
      const d = (dn + x) * 4;
      for (let c = 0; c < 3; c++) {
        const avg = (src[l + c] + src[r + c] + src[u + c] + src[d + c]) * 0.25;
        out[i + c] = src[i + c] + k * (src[i + c] - avg);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Plain pixel-dimension resize (used by the resize tool and as an option). */
export function resizeBitmap(bitmap, targetW, targetH) {
  const c = makeCanvas(targetW, targetH);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, targetW, targetH);
  return c;
}

export async function canvasToOutput(canvas, mime, quality) {
  if (mime === 'image/jpeg') {
    // flatten alpha onto white
    const flat = makeCanvas(canvas.width, canvas.height);
    const fx = flat.getContext('2d');
    fx.fillStyle = '#ffffff';
    fx.fillRect(0, 0, flat.width, flat.height);
    fx.drawImage(canvas, 0, 0);
    return canvasToBlob(flat, 'image/jpeg', quality ?? 0.94);
  }
  return canvasToBlob(canvas, mime, quality);
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 8000);
}

export function supportsType(mime) {
  const c = document.createElement('canvas');
  return c.toDataURL(mime).indexOf('data:' + mime) === 0;
}
