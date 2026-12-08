/**
 * UI controller for the Image Size Increaser tool.
 * Reads a fully rendered markup block from the page and wires it up.
 */
import {
  decodeImage, increaseFileSize, upscaleBitmap, resizeBitmap,
  canvasToOutput, downloadBlob, formatSize, baseName, extOf,
  MAX_FILE_BYTES, MAX_OUTPUT_PIXELS
} from './engine.js';

const MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp'
};

export function initTool(root, options = {}) {
  if (!root) return;

  const q = (sel) => root.querySelector(sel);
  const qa = (sel) => Array.from(root.querySelectorAll(sel));

  const dz = q('[data-dz]');
  const fileInput = q('[data-file-input]');
  const modeBtns = qa('[data-mode-btn]');
  const panels = qa('[data-panel]');
  const runBtn = q('[data-run]');
  const clearBtn = q('[data-clear]');
  const resultsEl = q('[data-results]');
  const resList = q('[data-reslist]');
  const resMeta = q('[data-resmeta]');
  const dlAllBtn = q('[data-dlall]');
  const statusEl = q('[data-status]');

  const state = {
    mode: options.mode || 'kb',
    files: [],
    results: [],
    busy: false
  };

  /* ---------------- mode switching ---------------- */

  function setMode(mode) {
    state.mode = mode;
    modeBtns.forEach((b) => {
      const on = b.dataset.modeBtn === mode;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    panels.forEach((p) => p.classList.toggle('on', p.dataset.panel === mode));
    updateRunLabel();
  }

  modeBtns.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.modeBtn)));

  function updateRunLabel() {
    if (state.busy) return;
    const label = q('[data-run-label]');
    if (!label) return;
    label.textContent = {
      kb: 'Increase file size',
      upscale: 'Upscale image',
      resize: 'Resize image'
    }[state.mode] || 'Process';
  }

  /* ---------------- file intake ---------------- */

  function addFiles(list) {
    const incoming = Array.from(list || []);
    let rejected = [];
    for (const f of incoming) {
      if (!f.type.startsWith('image/')) { rejected.push(f.name + ' (not an image)'); continue; }
      if (f.size > MAX_FILE_BYTES) { rejected.push(f.name + ' (over 60 MB)'); continue; }
      state.files.push(f);
    }
    if (rejected.length && statusEl) {
      statusEl.textContent = 'Skipped: ' + rejected.join(', ');
      statusEl.style.display = 'block';
    }
    if (state.files.length) {
      q('[data-settings]')?.classList.add('on');
      runBtn.disabled = false;
      if (state.files.length === 1) seedDimensions();
      if (dz) {
        const hint = q('[data-dzcount]');
        if (hint) {
          hint.textContent = state.files.length + (state.files.length === 1 ? ' image ready' : ' images ready');
          hint.style.display = 'block';
        }
      }
    }
  }

  if (dz) {
    dz.addEventListener('click', (e) => {
      if (e.target.closest('input')) return;
      fileInput?.click();
    });
    dz.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput?.click(); }
    });
    ['dragenter', 'dragover'].forEach((ev) =>
      dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('hot'); })
    );
    ['dragleave', 'drop'].forEach((ev) =>
      dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('hot'); })
    );
    dz.addEventListener('drop', (e) => {
      if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
    });
  }

  fileInput?.addEventListener('change', () => {
    addFiles(fileInput.files);
    fileInput.value = '';
  });

  // Paste support (Ctrl/Cmd+V) — a small touch that competing tools have.
  document.addEventListener('paste', (e) => {
    if (!root.isConnected) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    const files = [];
    for (const it of items) {
      if (it.kind === 'file' && it.type.startsWith('image/')) {
        const f = it.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length) { e.preventDefault(); addFiles(files); }
  });

  /* ---------------- settings readers ---------------- */

  function targetBytes() {
    const raw = parseFloat(q('[data-kb-value]')?.value || '0');
    if (!raw || raw <= 0) return 0;
    const unit = q('[data-kb-unit][aria-pressed="true"]')?.dataset.kbUnit || 'KB';
    const mult = unit === 'MB' ? 1024 * 1024 : 1024;
    const buffer = q('[data-buffer]')?.checked ? 1.05 : 1;
    return Math.round(raw * mult * buffer);
  }

  function outFormat() {
    const sel = q('[data-format]');
    const v = sel ? sel.value : 'jpg';
    return MIME[v] || 'image/jpeg';
  }

  function outExt() {
    const sel = q('[data-format]');
    return sel ? sel.value : 'jpg';
  }

  /* ---------------- presets + unit toggles ---------------- */

  qa('[data-preset]').forEach((b) => {
    b.addEventListener('click', () => {
      qa('[data-preset]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true');
      const v = q('[data-kb-value]');
      const unitKB = q('[data-kb-unit][data-kb-unit="KB"]');
      const unitMB = q('[data-kb-unit][data-kb-unit="MB"]');
      const val = parseFloat(b.dataset.preset);
      if (b.dataset.presetUnit === 'MB') {
        if (unitMB) unitMB.setAttribute('aria-pressed', 'true');
        if (unitKB) unitKB.setAttribute('aria-pressed', 'false');
      } else {
        if (unitKB) unitKB.setAttribute('aria-pressed', 'true');
        if (unitMB) unitMB.setAttribute('aria-pressed', 'false');
      }
      if (v) v.value = val;
    });
  });

  qa('[data-kb-unit]').forEach((b) => {
    b.addEventListener('click', () => {
      qa('[data-kb-unit]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true');
      qa('[data-preset]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    });
  });

  qa('[data-scale]').forEach((b) => {
    b.addEventListener('click', () => {
      qa('[data-scale]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true');
      const custom = q('[data-custom-dims]');
      if (custom) custom.classList.remove('on');
    });
  });

  q('[data-enable-custom]')?.addEventListener('change', (e) => {
    q('[data-custom-dims]')?.classList.toggle('on', e.target.checked);
    if (e.target.checked) {
      qa('[data-scale]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    }
  });

  /* ---------------- main run ---------------- */

  async function run() {
    if (state.busy || !state.files.length) return;

    const mode = state.mode;
    let target = 0;
    let scale = 2;
    let customW = 0, customH = 0;

    if (mode === 'kb') {
      target = targetBytes();
      if (!target) {
        setStatus('Enter a target size first — for example 50 KB.');
        return;
      }
    } else if (mode === 'upscale') {
      const customOn = q('[data-enable-custom]')?.checked;
      if (customOn) {
        customW = Math.round(parseFloat(q('[data-cw]')?.value || '0'));
        customH = Math.round(parseFloat(q('[data-ch]')?.value || '0'));
        const keep = q('[data-keep-ratio]');
        if (!customW || !customH) {
          setStatus('Enter both a width and a height, or turn the custom size off.');
          return;
        }
      } else {
        scale = parseFloat(q('[data-scale][aria-pressed="true"]')?.dataset.scale || '2');
      }
    } else if (mode === 'resize') {
      customW = Math.round(parseFloat(q('[data-rw]')?.value || '0'));
      customH = Math.round(parseFloat(q('[data-rh]')?.value || '0'));
      if (!customW || !customH) {
        setStatus('Enter a target width and height in pixels.');
        return;
      }
    }

    state.busy = true;
    runBtn.disabled = true;
    clearResults();
    const labelNode = q('[data-run-label]');
    const origLabel = labelNode?.textContent;

    const mime = outFormat();
    const ext = outExt();
    const out = [];

    try {
      for (let i = 0; i < state.files.length; i++) {
        const file = state.files[i];
        if (labelNode) labelNode.textContent = `Processing ${i + 1} of ${state.files.length}…`;

        let bitmap;
        try {
          bitmap = await decodeImage(file);
        } catch (err) {
          out.push({ name: file.name, error: 'Could not read this file. Try a JPG, PNG or WebP.' });
          continue;
        }

        const rec = {
          name: file.name,
          before: file.size,
          beforeW: bitmap.width,
          beforeH: bitmap.height,
          status: 'ok'
        };

        try {
          if (mode === 'kb') {
            if (file.size >= target) {
              rec.blob = file;
              rec.after = file.size;
              rec.afterW = bitmap.width;
              rec.afterH = bitmap.height;
              rec.status = 'unchanged';
            } else {
              const blob = await increaseFileSize(bitmap, target, { mime });
              rec.blob = blob;
              rec.after = blob.size;
              rec.afterW = bitmap.width;
              rec.afterH = bitmap.height;
              rec.filename = `${baseName(file.name)}-${Math.round(target / 1024)}kb.${ext}`;
            }
          } else if (mode === 'upscale') {
            const tw = customW || Math.round(bitmap.width * scale);
            const th = customH || Math.round(bitmap.height * scale);
            if (tw * th > MAX_OUTPUT_PIXELS) {
              out.push({ name: file.name, error: `Output would be ${(tw * th / 1e6).toFixed(0)} megapixels. Keep it under 32 MP.` });
              continue;
            }
            const canvas = upscaleBitmap(bitmap, tw, th, { sharpen: true });
            const blob = await canvasToOutput(canvas, mime, 0.94);
            rec.blob = blob;
            rec.after = blob.size;
            rec.afterW = tw;
            rec.afterH = th;
            rec.filename = `${baseName(file.name)}-${tw}x${th}.${ext}`;
          } else {
            const tw = customW, th = customH;
            if (tw * th > MAX_OUTPUT_PIXELS) {
              out.push({ name: file.name, error: `Output would be ${(tw * th / 1e6).toFixed(0)} megapixels. Keep it under 32 MP.` });
              continue;
            }
            const canvas = resizeBitmap(bitmap, tw, th);
            const blob = await canvasToOutput(canvas, mime, 0.94);
            rec.blob = blob;
            rec.after = blob.size;
            rec.afterW = tw;
            rec.afterH = th;
            rec.filename = `${baseName(file.name)}-${tw}x${th}.${ext}`;
          }
        } catch (err) {
          out.push({ name: file.name, error: err.message || 'Processing failed.' });
          continue;
        }

        if (!rec.filename) rec.filename = `${baseName(file.name)}.${extOf(file.name) || ext}`;
        rec.url = URL.createObjectURL(rec.blob);
        out.push(rec);
        if (bitmap.close) bitmap.close();
        // yield to the paint loop so the counter updates
        await new Promise((r) => setTimeout(r, 0));
      }

      state.results = out.filter((r) => r.blob);
      renderResults(out);
    } finally {
      state.busy = false;
      runBtn.disabled = false;
      if (labelNode) labelNode.textContent = origLabel || 'Process';
      updateRunLabel();
      setStatus('');
    }
  }

  runBtn?.addEventListener('click', run);

  clearBtn?.addEventListener('click', () => {
    state.files = [];
    clearResults();
    q('[data-settings]')?.classList.remove('on');
    runBtn.disabled = true;
    const hint = q('[data-dzcount]');
    if (hint) { hint.textContent = ''; hint.style.display = 'none'; }
    if (fileInput) fileInput.value = '';
    setStatus('');
  });

  function setStatus(msg) {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.style.display = msg ? 'block' : 'none';
  }

  function clearResults() {
    state.results.forEach((r) => r.url && URL.revokeObjectURL(r.url));
    state.results = [];
    if (resList) resList.innerHTML = '';
    resultsEl?.classList.remove('on');
  }

  function renderResults(items) {
    if (!resList || !items.length) return;
    resList.innerHTML = '';

    let totalBefore = 0, totalAfter = 0;
    for (const r of items) {
      if (r.error) {
        const div = document.createElement('div');
        div.className = 'res-item';
        div.innerHTML = `<div class="thumb"></div>
          <div class="info"><div class="fname"></div><div class="stat"></div></div>`;
        div.querySelector('.fname').textContent = r.name;
        div.querySelector('.stat').textContent = r.error;
        resList.appendChild(div);
        continue;
      }

      totalBefore += r.before;
      totalAfter += r.after;

      const samePixels = r.beforeW === r.afterW && r.beforeH === r.afterH;
      const arrow = r.after > r.before ? 'arrow' : '';
      const div = document.createElement('div');
      div.className = 'res-item';

      const thumb = document.createElement('div');
      thumb.className = 'thumb';
      if (r.blob.type !== 'image/jpeg' || r.after < 8 * 1024 * 1024) {
        const im = document.createElement('img');
        im.src = r.url;
        im.alt = `Processed preview of ${r.name}`;
        im.loading = 'lazy';
        thumb.appendChild(im);
      }

      const info = document.createElement('div');
      info.className = 'info';

      const fname = document.createElement('div');
      fname.className = 'fname';
      fname.textContent = r.name;

      const stat = document.createElement('div');
      stat.className = 'stat';
      const bits = [
        `<b>${formatSize(r.before)}</b> <span class="${arrow}">→</span> <b>${formatSize(r.after)}</b>`,
        `${r.afterW} × ${r.afterH} px`
      ];
      stat.innerHTML = bits.join(' · ');
      if (r.status === 'unchanged') {
        stat.innerHTML += ' · <span class="badge warn">already at target</span>';
      } else if (samePixels) {
        stat.innerHTML += ' · <span class="badge ok">pixels unchanged</span>';
      }

      info.append(fname, stat);

      const dl = document.createElement('button');
      dl.className = 'btn sm';
      dl.type = 'button';
      dl.textContent = 'Download';
      dl.addEventListener('click', () => downloadBlob(r.blob, r.filename));

      div.append(thumb, info, dl);
      resList.appendChild(div);
    }

    if (resMeta) {
      const n = items.filter((r) => r.blob).length;
      resMeta.textContent = `${n} ${n === 1 ? 'file' : 'files'} · ${formatSize(totalBefore)} → ${formatSize(totalAfter)}`;
    }

    if (dlAllBtn) {
      dlAllBtn.style.display = state.results.length > 1 ? 'inline-flex' : 'none';
    }

    resultsEl?.classList.add('on');
  }

  dlAllBtn?.addEventListener('click', () => {
    state.results.forEach((r, i) => setTimeout(() => downloadBlob(r.blob, r.filename), i * 400));
  });

  // Keep-ratio helper for the resize panel: the first image seeds the ratio.
  const ratioBox = q('[data-keep-ratio]');
  const rw = q('[data-rw]');
  const rh = q('[data-rh]');

  if (rw && rh) {
    rw.addEventListener('input', () => {
      if (!ratioBox?.checked) return;
      const a = parseFloat(rw.dataset.ratio || '0');
      if (a) rh.value = Math.max(1, Math.round(parseFloat(rw.value) / a));
    });
    rh.addEventListener('input', () => {
      if (!ratioBox?.checked) return;
      const a = parseFloat(rw.dataset.ratio || '0');
      if (a) rw.value = Math.max(1, Math.round(parseFloat(rh.value) * a));
    });
  }

  /** Pre-fill the dimension fields from the first image, once. */
  let seeded = false;
  async function seedDimensions() {
    if (seeded || !state.files.length) return;
    seeded = true;
    try {
      const bmp = await decodeImage(state.files[0]);
      if (rw) { rw.value = bmp.width; rw.dataset.ratio = String(bmp.width / bmp.height); }
      if (rh) rh.value = bmp.height;
      const cw = q('[data-cw]'), ch = q('[data-ch]');
      if (cw) cw.value = bmp.width * 2;
      if (ch) ch.value = bmp.height * 2;
      bmp.close?.();
    } catch (_) { /* silently ignore — fields stay editable */ }
  }

  setMode(state.mode);
  updateRunLabel();

  return { setMode, addFiles, seedDimensions };
}
