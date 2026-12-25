import { handleBillingSandbox, sandboxEnabled } from "./lib/billing-sandbox.mjs";

// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
const cspManifestCache = new WeakMap();

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

export function publicHostRedirect(request, env) {
  if (env.SHIPSITE_ENVIRONMENT !== "production" || !["GET", "HEAD"].includes(request.method)) return null;
  const url = new URL(request.url);
  let site;
  try { site = new URL(env.NEXT_PUBLIC_SITE_URL); } catch { return null; }
  if (site.protocol !== "https:" || site.port || site.pathname !== "/" || url.port || url.protocol !== "https:" ||
      !site.hostname.includes(".") || /(?:^|\.)(?:workers\.dev|pages\.dev|localhost)$/.test(site.hostname)) return null;
  const twin = site.hostname.startsWith("www.") ? site.hostname.slice(4) : "www." + site.hostname;
  if (url.hostname !== twin || !/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*$|^\/(?:robots\.txt|sitemap\.xml)$/i.test(url.pathname) ||
      /\/(?:api|auth|oauth|callback|login|logout|sign-?in|sign-?up|account|billing|checkout|pay|payment|webhook|admin)(?:\/|$)/i.test(url.pathname) ||
      /(?:^|[?&])(?:code|token|state|session_id)=/i.test(url.search)) return null;
  url.hostname = site.hostname;
  return url.href;
}

async function retainedStyle(request, response, env, ctx) {
  const url = new URL(request.url);
  if (env.SHIPSITE_ENVIRONMENT !== "production" || request.method !== "GET" || url.search ||
      request.headers.has("Authorization") || request.headers.has("Range") ||
      !/^\/(?:_next\/static\/(?:chunks|css)|__shipsite\/static)\/(?:recipe\.)?[a-z0-9_-]{8,}\.css$/i.test(url.pathname)) return response;
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return response;
    if (response.status === 404) {
      const old = await cache.match(url.href);
      if (old?.status === 200 && old.headers.get("X-Shipsite-Style") === "1" && /^text\/css\b/i.test(old.headers.get("Content-Type"))) return old;
    }
    if (ctx?.waitUntil && response.status === 200 && /^text\/css\b/i.test(response.headers.get("Content-Type")) &&
        !response.headers.has("Set-Cookie") && !/private|no-store/i.test(response.headers.get("Cache-Control"))) {
      const copy = new Response(response.clone().body, { headers: {
        "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=2592000, immutable", "X-Shipsite-Style": "1",
      } });
      ctx.waitUntil(cache.put(url.href, copy).catch(() => {}));
    }
  } catch { /* Cache availability never blocks asset delivery. */ }
  return response;
}

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra } });
}

const plans = [
  { id: "free", name: "免费版", price_usd: 0, batch: 1, max_file_mb: 50, monthly_jobs: null, saved_specs: 0 },
  { id: "pro-monthly", name: "专业版月付", price_usd: 6.99, period: "month", batch: 20, max_file_mb: 50, monthly_jobs: 2000, saved_specs: 20 },
  { id: "pro-yearly", name: "专业版年付", price_usd: 60, period: "year", batch: 20, max_file_mb: 50, monthly_jobs: 2000, saved_specs: 20 },
  { id: "studio-monthly", name: "工作室版月付", price_usd: 9.99, period: "month", batch: 100, max_file_mb: 1024, monthly_jobs: 10000, saved_specs: 100 },
  { id: "studio-yearly", name: "工作室版年付", price_usd: 90, period: "year", batch: 100, max_file_mb: 1024, monthly_jobs: 10000, saved_specs: 100 }
];

async function apiResponse(request, env, url) {
  const path = url.pathname;
  const billing = await handleBillingSandbox(request, env, url, plans);
  if (billing) return billing;
  if (path === "/api/_site/events" && request.method === "POST") {
    if (!env.DB) return json({ stored: false, error: "storage_unavailable" }, 503);
    let body;
    try { body = await request.json(); } catch { return json({ stored: false, error: "invalid_json" }, 400); }
    const name = String(body?.name ?? "");
    const eventPath = String(body?.path ?? "");
    if (!/^[a-z][a-z0-9_]{1,39}$/.test(name) || !eventPath.startsWith("/") || eventPath.length > 2048) {
      return json({ stored: false, error: "invalid_event" }, 400);
    }
    const props = body?.props && typeof body.props === "object" && !Array.isArray(body.props) ? body.props : {};
    const id = `evt_${Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, "0")).join("")}`;
    const occurredAt = new Date().toISOString();
    await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at) VALUES (?, ?, ?, ?, ?)")
      .bind(id, name, eventPath, JSON.stringify(props), occurredAt).run();
    return json({ stored: true, id }, 201);
  }
  if (path === "/api/_site/recent-results" && request.method === "GET") {
    if (!env.DB) return json({ count: 0, windowDays: 7 });
    const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM shipsite_events WHERE name = ? AND occurred_at >= datetime('now', '-7 days')").bind("task_complete").first();
    return json({ count: Number(row?.count ?? 0), windowDays: 7 }, 200, { "Cache-Control": "public, max-age=300" });
  }
  if (path === "/api/auth/config" && request.method === "GET") return json({ connected: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), provider: "google" });
  if (path === "/api/auth/me" && request.method === "GET") return json({ authenticated: false, user: null, plan: "free" });
  if (path === "/api/auth/logout" && request.method === "POST") return json({ ok: true }, 200, { "Set-Cookie": "shipsite_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0" });
  if ((path === "/api/auth/google/start" || path === "/api/auth/google/callback") && request.method === "GET") {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return json({ error: "google_not_connected", detail: "Google 登录尚未设置" }, 503);
    return json({ error: "authentication_unavailable", detail: "登录尚未开放" }, 503);
  }
  if (path === "/api/pay/plan" && request.method === "GET") return json({ publicSalesAllowed: false, plans });
  if (path === "/api/pay/status" && request.method === "GET") return json({ keysBound: false, mode: env.SHIPSITE_ENVIRONMENT === "production" ? "live" : "test" });
  if (path.startsWith("/api/pay")) return json({ checkout_url: null, order_id: null, error: "payments_not_connected", detail: "支付尚未设置" }, 503);
  if (path === "/api/_site/contact" && request.method === "POST") {
    let body;
    try { body = await request.json(); } catch { return json({ stored: false, error: "invalid_json", detail: "请提交有效内容" }, 400); }
    const email = String(body?.email ?? "").trim();
    const message = String(body?.message ?? "").trim();
    if (!email || !/^\S+@\S+\.\S+$/.test(email) || message.length < 2 || message.length > 5000) return json({ stored: false, error: "invalid_contact", detail: "请填写有效邮箱和 2 至 5000 字的消息" }, 400);
    if (!env.DB) return json({ stored: false, error: "storage_unavailable", detail: "消息存储暂不可用" }, 503);
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO shipsite_contact_messages (id, path, payload, email, message, status, created_at) VALUES (?, ?, ?, ?, ?, 'new', ?)").bind(id, url.pathname, JSON.stringify({ email, message }), email, message, new Date().toISOString()).run();
    return json({ stored: true, id, detail: "消息已收到" }, 201);
  }
  return null;
}

export default {
  async fetch(request, env, ctx) {
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600" } });
    const url = new URL(request.url);
    if (env.BILLING_SANDBOX_DEPLOYMENT === "true" && url.pathname === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", {headers:{"Content-Type":"text/plain; charset=utf-8","X-Robots-Tag":"noindex, nofollow","Cache-Control":"no-store"}});
    if (env.BILLING_SANDBOX_DEPLOYMENT === "true" && url.pathname === "/sitemap.xml") return new Response("Not available on testing host.",{status:404,headers:{"X-Robots-Tag":"noindex, nofollow"}});
    if (env.BILLING_SANDBOX_DEPLOYMENT === "true" && url.pathname === "/api/_site/events") return json({stored:false,sandbox:true});
    if (url.pathname.startsWith("/api/")) {
      const api = await apiResponse(request, env, url);
      if (api) return api;
      return json({ error: "not_found" }, 404);
    }
    const publicRedirect = publicHostRedirect(request, env);
    const response = publicRedirect
      ? new Response(null, { status: 301, headers: { Location: publicRedirect, "Cache-Control": "public, max-age=3600" } })
      : await retainedStyle(request, await env.ASSETS.fetch(request), env, ctx);
    const headers = new Headers(response.headers);
    if (env.BILLING_SANDBOX_DEPLOYMENT === "true" || sandboxEnabled(env,url)) headers.set("X-Robots-Tag","noindex, nofollow");
    const cacheControl = cacheControlFor(new URL(request.url).pathname, response.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const status = permanentRedirectStatus(response.status);
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : "Permanent Redirect", headers });
  },
};
