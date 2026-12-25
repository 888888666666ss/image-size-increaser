# 50/100/200 KB tools — local preview acceptance (2026-12-25)

Scope: the Next.js preview branch, based on main 5c4924b. No production deployment or payment changes.

- Production-mode static compilation and TypeScript checking completed.
- Three exact-size guide URLs have self-canonicals and index/follow directives; sitemap includes six URLs; homepage, header and footer link to the size guides.
- A Chromium browser at a 390 × 844 viewport uploaded original generated JPG, PNG and WebP samples and downloaded each exact result at 50,000 / 100,000 / 200,000 bytes (nine combinations). Independent decoding confirmed 320 × 240 dimensions, original MIME format, and pixel-identical decoded content for all nine. PNG chunk CRC and final IEND, JPEG leading segment structure and final EOI, and WebP RIFF length and all chunk boundaries passed independent checks.
- A 230,988-byte source on the 50 KB page was rejected rather than silently raising its target.
- An odd exact WebP request (50,001 bytes) was rejected rather than producing a malformed RIFF file. Range 50,001–50,002 bytes yielded a structurally valid 50,002-byte WebP.
- This improves file-container correctness; third-party upload portals can still reject files for their own restrictions.
- Commands: `node test/exact-guide-target.test.mjs`, `node test/format-safe-padding.test.mjs`, `NEXT_PUBLIC_BUILD_ENV=production npm run build`.
- Pending: ShipSite sealed-version preview/platform checks, production release by authorized owner, post-release Google/Bing sitemap and index verification. Legacy Cloudflare Pages workflow builds the static legacy site and its pre-existing padding test references a missing og.png fixture; do not merge directly to main as a substitute for ShipSite's preview and release path.

## Upload-help page follow-up (2026-12-25)
- Added /photo-file-size-too-small/ to the same preview branch, with a live image tool, examples distinguishing minimum, maximum and pixel requirements, four FAQs and contextual links from five other pages.
- Next.js production-mode compilation and TypeScript passed; generated sitemap contains seven URLs, canonical and index directives are correct.
- Actual 390px viewport browser test: selected source and 50 KB, downloaded 50,000-byte PNG with unchanged pixels and all CRCs valid. An already compliant file for a 40–60 KB range downloaded unchanged. An oversized source was rejected rather than silently changing range. Desktop and mobile document widths stayed within viewport.
- This is local acceptance; ShipSite preview, production release and actual indexing still need verification.
