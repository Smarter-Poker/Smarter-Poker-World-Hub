# 2026-12-10 W2-B: script-src by hash, and `*` CORS only on public data

The 2026-12-08 ZAP scan (`2026-12-08-zap-scan-dependency-fixes.md`, "Mediums the
production scan printed") left two items this lane closes in the World Hub.

## Content Security Policy: no 'unsafe-inline', no 'unsafe-eval'

- `script-src` was `'self' 'unsafe-inline' 'unsafe-eval'` plus hosts. It now
  lists the sha256 of each executable inline script plus `'wasm-unsafe-eval'`.
- Every inline script `_document` renders (speculation rules, the PWA route
  restore, the stale-chunk buster, the magazine stylesheet loader) is defined
  once in `src/lib/security/inlineScripts.js`; `_document` renders the string
  and `next.config.js` hashes the same string, so they cannot drift. The
  magazine loader's text used to embed the build's CSS URLs; it now reads them
  from `data-full-css` on the trimmed sheet, so its text is constant.
- Club Arena runs under this policy through the rewrite. Its one inline script
  (the prerendered landing swap) is a constant in that repo, listed here by
  hash as `CLUB_ARENA_INLINE_SCRIPT_HASHES`; Club Arena's
  `tests/the-boot-check-is-a-file-not-an-inline-script.law.test.ts` pins the
  same value. Club Arena PR (same branch name) moves its boot self-heal script
  and two inline `on*=` handlers out of the HTML. Merge Club Arena's PR first,
  or its post-deploy `production-csp-violations.spec.ts` reports the inline
  boot script until it lands.
- Added `script-src-attr 'none'` and hosts that were loaded but never listed
  (Google One Tap's `accounts.google.com`, PostHog's loader).
- Why nonces were not used: a nonce needs every page dynamically rendered, and
  this site is largely static/ISR (Next's own guide, "Static vs Dynamic
  Rendering with CSP"). Hashes keep static generation. The production build is
  webpack, whose Pages Router document emits no inline executable script;
  Turbopack's would (a per-page chunk bootstrap). The law pins `--webpack`.
- Why still report-only: the script directives join the rest of the loading
  directives in the report-only header (report-uri `/api/security/csp-report`)
  because the signed-in surfaces, third-party loaders (Maps, pixels, One Tap)
  and the Poker Near Me map markers (which still carry `onerror=` attributes in
  `src/components/poker-near-me/mapPresentation.js`) could not be rendered from
  this container. The enforced header is unchanged. The reports name every
  remaining violation; graduate script-src to the enforced header once they are
  clean, and fix the map marker `onerror` attributes first.

Pinned by `__tests__/inline-scripts-are-hashed-not-unsafe-inline.law.test.mjs`.

## CORS

- Pages answered `Access-Control-Allow-Origin: *`; nothing in the repo set it,
  so it is the platform default for static/prerendered responses. Every
  non-API, non-`/_next/` path now states `https://smarter.poker`.
- API: private routes already use `src/lib/cors.js` (allowlist, W3H #3801 and
  F6.9). The 46 routes that still send `*` are public, stateless data meant for
  third parties (`/api/ai/*`, `/api/mcp`, datasets, feeds, oEmbed, badges,
  streamer command bots); they keep `*`. The law lists them by name and refuses
  `*` on any other route, `*` with Allow-Credentials, or a `*` route that reads
  the caller's session.

Pinned by `__tests__/cors-wildcards-are-public-and-credential-free.law.test.mjs`.
