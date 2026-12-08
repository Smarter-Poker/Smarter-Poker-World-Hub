# 2026-12-08: OWASP ZAP scan, Next.js and dependency fixes

Branch `security/zap-next-and-deps-2026-12-08`. States are kept separate below:
implemented, built, tested. Nothing here is pushed, merged or live.

## What was reported

OWASP ZAP against https://smarter.poker:

- HIGH (retire.js): the shipped Next.js runtime was 16.3.3. `npm audit` rates
  `next` 16.0.0 - 16.4.4 critical.
- LOW: `X-Powered-By: Next.js` on some routes (/compare, /features,
  /freerolls and others) and not on others.

`npm audit --package-lock-only` on main at d21c42ad:

| Scope | moderate | high | critical | total |
|---|---|---|---|---|
| all dependencies | 33 | 23 | 4 | 60 |
| `--omit=dev` | 15 | 13 | 2 | 30 |

## Cause

1. `package.json` allowed `next` `^16.2.12`, but `package-lock.json` had
   resolved 16.3.3 and nothing compared the resolved release with the patched
   line. The range was never the control; the lock was, and it had no floor.
2. `poweredByHeader` was not set in `next.config.js`, so it was Next's default,
   true. Next writes the header on every HTML response it renders at request
   time. Measured on production before the change: /compare, /features,
   /freerolls and /about (all `getServerSideProps`, `x-vercel-cache: MISS`)
   sent it; `/` and `/hub` (prerendered, served by the CDN) and `/api/health`
   did not. The header comes from this repository's own Next server, not from
   another origin, middleware or a rewrite.

## What changed

| Package | Before | After | Kind |
|---|---|---|---|
| next (and @next/swc-*) | 16.3.3 | 16.5.1 | production, direct |
| @next/env | 16.2.4 | 16.5.1 | production, direct, kept in step |
| eslint-config-next, @next/eslint-plugin-next | 16.2.4 | 16.5.1 | dev, kept in step |
| sharp | 0.34.5 | 0.35.6 | production, direct (0.x minor, treated as major) |
| serialize-javascript (override) | 6.0.2 | 7.1.5 | production graph, build time only |
| @vercel/functions | 3.9.11 | 3.12.2 | production, direct |
| @vercel/oidc | 4.0.0 | 5.0.2 | transitive of @vercel/functions |
| @vercel/cli-config | 0.3.1 | 0.5.0 | transitive of @vercel/functions |
| ws | 8.21.3 | 8.23.1 | production, direct |
| zod (top level) | 4.4.3 | 4.6.7 | production, direct |
| undici | 6.28.0 | 6.29.2 | override |
| dompurify | 3.4.14 | 3.5.1 | override, shipped to browsers |
| follow-redirects | 1.16.0 | 1.16.3 | override |
| brace-expansion | 2.1.4 | 2.1.8 | override |
| fast-uri | 3.1.6 | 3.1.9 | transitive |
| cross-spawn | 7.0.6 | 7.1.2 | transitive |
| source-map-js | 1.2.1 | 1.3.0 | transitive |
| vite | 7.3.6 | 7.3.8 | dev transitive |

`npm audit fix` also moved, within their ranges: hono 4.13.24, ip-address
10.7.7, qs 6.17.1, terser 5.51.4, typescript-eslint 8.75.0,
postcss-selector-parser 6.1.6 (nested), and it moved eslint from 9.39.5 to
9.39.3 because 9.39.4 and later are flagged through @eslint/config-array.

`package.json` floors were raised to the installed releases for the direct
dependencies and overrides above, so a fresh resolution cannot go back below
them. The lock was written with npm 11 (the lock on main carries npm 11 `libc`
fields; npm 10 strips them).

Next 16.3 to 16.5 upgrade notes (`node_modules/next/dist/docs`, version-16
guide): the only removals after 16.3 are `experimental.appNewScrollHandler`
(16.4) and `experimental.lockDistDir` (16.5). Neither is in `next.config.js`.
`scripts/patch-next.js` was run against 16.5.1: every patch reported applied or
already healthy, and none reported a missing target file (the optional
`next/font/google` esm loader patch 7a reported that loader absent and skipped).

`next.config.js`: `poweredByHeader: false`.

Regression protection: `__tests__/the-shipped-next-is-patched-and-unadvertised.law.test.mjs`,
imported by `__tests__/_test-guards-exist.test.mjs`, which build-safety-gate
CHECK 8 executes. It fails if any `next` in `package-lock.json` is below
16.5.1, if `@next/env` or `@next/swc-*` are a different release from `next`,
if `dependencies.next` allows a release below the floor, if
`poweredByHeader: false` is missing or set more than once, or if a config,
middleware, `_document` or `_app` file writes the header by hand. Run against
the files from main it fails four of its seven tests.

## What was verified

On the final tree, in a 6 GB cloud sandbox, Node 22.23.5:

- `npm ci` (npm 11.21.3): completed. `npm ci --dry-run` with npm 10.9.9 also
  resolves the lock.
- `npm audit --package-lock-only` after: 28 moderate, 10 high, 2 critical
  (40). `--omit=dev` after: 10 moderate, 0 high, 0 critical (10).
- Build-safety-gate CHECK 8 command as the workflow runs it: 7,781 pass, 0
  fail, 5 skipped. CHECK 24, CHECK 28, CHECK 29 commands, the agent policy
  tests, the hand clip tests and `check-undefined-identifiers.mjs`: pass.
- Every test stage of `npm run build` (`prebuild`, then `build` up to
  `patch-next.js`): exit 0, 1,788 and 3,568 passing, 0 failing.
- sharp 0.35.6: the six sharp test files pass (66 tests); resize, WebP, PNG
  and SVG composite work on the installed binary (libvips 8.18.8).
- puppeteer-core 24.43.1 with @sparticuz/chromium 153 launches, evaluates and
  takes a screenshot with the render route's launch options.
- Immutable rule greps on the added lines: no hits. No emoji, no em dashes.

NOT verified here: the full `next build`. The server compiler was killed by
the sandbox's 6 GB memory limit three times (at 4.2, 5.0 and 4.6 GB resident),
with both the 7,168 MB and the 4,096 MB heap caps. This repository's own
measurement puts the build at about 5.3 GB on an 8 GB machine. The required
`Vercel Build Parity` check must be read on the pull request before merge.

In its place a reduced copy was built with the real `next.config.js`,
`middleware.ts`, `app/`, `src/`, the same `node_modules` and a subset of pages
(`/`, `/hub`, `/about`, `/compare`, `/features`, `/freerolls`, the auth pages,
`/api/health`, `/api/cron/render-hand-clips`, `/api/avatar/edit-avatar`,
`/api/seo/*`, `/api/stream/*`), `PWA_ENABLED=1`, placeholder
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. It compiled,
generated `sw.js` (84 precache entries, parses) with serialize-javascript 7,
and was started with `next start`:

- `x-powered-by` absent on `/`, `/hub`, `/about`, `/compare`, `/features`,
  `/freerolls` and `/api/health`.
- On `/` and `/compare`, byte for byte the same as production: report-only
  CSP (1,561 characters), HSTS, X-Frame-Options, X-Content-Type-Options,
  Referrer-Policy, Permissions-Policy.
- The enforced CSP is the same except `upgrade-insecure-requests`, which
  `next.config.js` adds only when `process.env.VERCEL` is set.
- The served `main-*.js` chunk reports Next 16.5.1.

## Deliberately left, and why

- **puppeteer 24.43.1 (9 high: puppeteer, puppeteer-core, @puppeteer/browsers,
  chromium-bidi and its nested zod 3, extract-zip, basic-ftp, get-uri,
  pac-proxy-agent, proxy-agent).** The fix is puppeteer 25.13 or later, and
  every release from 25.0 is an ES module only. It was tried at 26.0.0: the
  browser launched with @sparticuz/chromium 153 and with puppeteer-extra and
  the stealth plugin, but `next build` failed with "ESM packages
  (puppeteer-core) need to be imported" on `pages/api/cron/render-hand-clips.js`,
  whose `require('puppeteer-core')` is pinned by
  `__tests__/render-hand-clips-cron.test.mjs`. Reverted. Doing it properly
  means moving that route to a dynamic import and checking a real render on
  Vercel. Exposure meanwhile: the advisories are in the browser download and
  proxy code and in WebDriver BiDi validation; the render route launches a
  packed Chromium by path over CDP and opens only this site's own replay page.
  Note: `puppeteer-core` is required by that production route but is installed
  only as a dependency of the dev dependency `puppeteer`, so
  `npm audit --omit=dev` does not count it.
- **vitest 3.2.7 (2 critical: vitest, tinypool; moderate @vitest/mocker).**
  Dev only, three test files, run by `prebuild` and not on Vercel. vitest
  5.1.2 was tried: it needs `vite` as a separate peer dependency and failed
  with `Cannot find package 'vite'`, so the suite does not pass unchanged.
  Reverted.
- **Moderate, no non-major fix:** @ducanh2912/next-pwa, workbox-build,
  workbox-webpack-plugin, @rollup/plugin-terser (no fixed release);
  @vercel/og and satori (fix is @vercel/og 1.x); @tailwindcss/typography and
  postcss-selector-parser; glob, rimraf, minimatch, filelist and the
  puppeteer-extra plugins; eslint plugin chain. Not in scope for a high and
  critical pass.
- **`.github/workflows/build-safety-gate.yml` CHECK 8** still names
  `sharp@0.34` in a fallback that only runs when `sharp` cannot be resolved
  after `npm ci`. Left because a workflow edit needs a token with the
  `workflow` permission; it should move to 0.35 in a later change.
- `npm run lint` exits 1 on three `react-hooks/rules-of-hooks` errors in
  `pages/hub/trivia/[mode].js`, a file this change does not touch, from a
  plugin release this change does not move. It is not run by a workflow.

## The Scan Is Now Part Of A Required Check

The scan above was run by hand against production. The `Required browser
gates` job in `.github/workflows/global-footer-e2e.yml` now runs the same
passive scan against the production build it has already started, after the
zero-pageerror canary:

- `scripts/security/zap-plan.yaml` is the ZAP automation plan: spider, passive
  rules, JSON report. Nothing is attacked and no form is submitted.
- `scripts/security/zap-gate.mjs` reads the report. Exit 0 means no High
  alert, exit 1 means at least one High alert, exit 3 means it could not tell
  (missing, unreadable or empty report). Mediums and lows are printed and do
  not fail the job.
- `__tests__/zap-gate.test.mjs` pins those three outcomes and is imported by
  `_test-guards-exist.test.mjs`, which build-safety-gate CHECK 8 runs.

Measured on 2026-12-08: against production (Next 16.3.3) the gate exits 1
naming rule 10003. The identical step in the Club Commander repository ran in
its required check against a 16.5.1 build, reached 84 URLs and exited 0. In
this repository the first execution of the step is the pull request's own run.

Mediums the production scan printed and that are left as they are, because
each is its own piece of work and none is an emergency: the enforced Content
Security Policy still allows inline script and style (a stricter policy is
already running in report-only mode), pages answer with
`Access-Control-Allow-Origin: *`, and two third-party resources load without
Subresource Integrity. The four "Source Code Disclosure - SQL" alerts are
false positives: marketing copy containing the words "Select ... From" and a
line in `llms.txt`.
