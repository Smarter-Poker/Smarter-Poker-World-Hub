# 2026-12-10 W3-C: security follow-ups (World Hub)

## script-src: ready to enforce (the move is a separate stacked PR)

This PR removes every inline handler and lists every inline script by hash, so
`script-src` (hashes plus listed hosts, no `'unsafe-inline'`, no
`'unsafe-eval'`) and `script-src-attr 'none'` can move to the enforced header.
The move itself is its own stacked PR because, with it, the footer workflow's
"Verify Stable Admin tab and nested navigation" step
(`e2e/025-horses-console-phase9.spec.ts`) failed at 53747167 and 2395f74a and
passed on #3893 without it; the job log (not readable without a GitHub login)
names the error. Checked for the move:

- Inline handlers removed: Poker Near Me markers/dossiers
  (`mapPresentation.js`, now `data-pnm-fallback` plus one capture-phase
  document `error` listener), `public/offline.html` (Try Again is a link to
  the same address), the newsletter label print window and the dev HMR banner.
  Law: `__tests__/no-inline-event-handler-attributes.law.test.mjs`.
- Inline scripts: only `_document`'s four constants (hashed) render; JSON-LD
  is not executable. Club Arena's landing swap and offline page scripts are
  listed by hash and pinned in that repo.
- `'strict-dynamic'` is not used: it needs a nonce or hash on every Next
  `<script src>`, and nonces need per-request rendering (the site is
  static/ISR). Instead each third-party loader's host is listed and its
  secondary loads stay on that host: One Tap (`accounts.google.com`), Meta
  pixel (`connect.facebook.net`), Reddit pixel (`www.redditstatic.com`),
  PostHog (`us.i.posthog.com` -> `us-assets.i.posthog.com`), tesseract
  (`cdn.jsdelivr.net`, wasm via `'wasm-unsafe-eval'`), Leaflet (`unpkg.com`),
  YouTube. The Google Maps JS API (whose own CSP guide lists `'unsafe-eval'`)
  has no importer: `GoogleMapPicker` is dead code and every map is Leaflet.
- Production report log, last 23 hours (Vercel runtime logs,
  `[csp-report]`): the only `script-src-elem` report was `https://vercel.live`
  (the Vercel toolbar for team members; deliberately not allowed).
- NOT measured: eval inside a library on a signed-in surface (it was allowed
  until now, so nothing could report it), and Club Commander pages proxied
  through `/commander/*` (their `pages/commander/staff.js` badge print window
  used `onload=`; fixed in the Commander PR of this lane). `report-uri` stays
  on the enforced header; reverting is moving two lines back to `csp`.

- Proxied apps (coordinator's live finding): `/commander/*` pages load their
  `/_next/*` fonts and raw `/images/commander/*` from
  `https://commander.smarter.poker` (assetPrefix). script-src, style-src and
  connect-src already named it; font-src and img-src now do too (both stay
  report-only). `/hub/club-arena/*` is a same-origin rewrite to ca-static, so
  `'self'` covers it; its two inline scripts are hashed. Pinned by
  `__tests__/proxied-apps-are-named-by-every-directive.test.mjs`.

Merge order: Club Arena #13139 (boot script out of index.html) and this
lane's Club Arena PR (offline page) and Commander PR publish first, then
#3893, then this.

## Service key, session stats, video rights, npm cache

- `geeves/ask`, `public/live-games/{index,[id],nearby}`, `auth/ensure-profile`
  and `poker/engine/session-stats` fail closed (503) without
  `SUPABASE_SERVICE_ROLE_KEY` instead of building an anon-key client. About
  230 other files still carry the same `|| ANON_KEY` fallback (most are pages
  reading public data); not changed here.
- `poker/engine/session-stats` (W2-D Low): patched server client, write
  limiter, id validation, every self-reported figure bounded
  (`src/lib/poker/sessionStatsBounds.mjs`).
- `video-rights/portal` (W2-D Low): a fixed sentence per refusal class, the
  database message is logged only (`src/lib/videoRightsRefusal.mjs`).
- `.npm-cache-temp/` (604 files) untracked and ignored.

Test: `__tests__/session-stats-are-bounded.test.mjs`.

## npm audit --omit=dev

14 moderate before, 12 after. Fixed: `postcss-selector-parser` (scoped
override under `@tailwindcss/typography`, 6.0.10 -> 6.1.6). Left (each fix is
a major or has none): `css-what`/`css-select`/`cheerio-select`/`cheerio`
(needs css-what 8.1), `satori`/`@vercel/og` (needs @vercel/og 1.x),
`minimatch`/`glob`/`filelist`/`workbox-build`/`workbox-webpack-plugin`/
`@ducanh2912/next-pwa` (build-time PWA tooling; minimatch fix is 11.0.8+).
