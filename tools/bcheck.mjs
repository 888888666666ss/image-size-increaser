/**
 * Runs test/browser-check.html in a headless browser over CDP and prints the
 * result block. Avoids --virtual-time-budget, which stalls real async tasks
 * like canvas.toBlob().
 *
 * Usage: node tools/bcheck.mjs [port] [url]
 */
const PORT = process.argv[2] || '9222';
const URL_ = process.argv[3] || 'http://127.0.0.1:8899/test/browser-check.html';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  let targets = [];
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      targets = await res.json();
      if (targets.length) break;
    } catch { /* browser not up yet */ }
    await sleep(250);
  }
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('no page target on port ' + PORT);

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let nextId = 1;
  const pending = new Map();

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = nextId++;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });

  await new Promise((r) => ws.addEventListener('open', r));

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: URL_ });

  // Poll the result node until the page stops saying "running…"
  let text = '';
  for (let i = 0; i < 60; i++) {
    await sleep(400);
    const r = await send('Runtime.evaluate', {
      expression: "document.getElementById('out')?.textContent || ''",
      returnByValue: true
    });
    text = r.result?.result?.value || '';
    if (text && !text.startsWith('running')) break;
  }

  console.log(text || '(no output — page never finished)');
  ws.close();
  process.exit(text.includes('FAIL') || !text ? 1 : 0);
}

main().catch((e) => { console.error('driver error:', e.message); process.exit(2); });
