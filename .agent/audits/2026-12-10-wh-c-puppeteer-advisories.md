# 2026-12-10: The Hand Clip Driver And The Puppeteer Advisories (Lane WH-C)

Branch `wip/security-wh-c-puppeteer-2026-12-10`. Continuation of
`2026-12-08-zap-scan-dependency-fixes.md` (PR #3791), which left the puppeteer
chain open. States are kept separate: implemented and tested here; not built,
not merged, not live.

## What Was Actually Open

Measured on this branch's base (`7a16bb00`) against registry.npmjs.org, after
one `npm ci`:

| Report | Critical | High | Moderate |
|---|---|---|---|
| `npm audit --omit=dev` before | 0 | 0 | 13 |
| `npm audit` (dev included) before | 2 | 10 | 32 |

The ten High were all one chain, and the production report did not list a
single one of them. That was the finding, not good news:

- `pages/api/cron/render-hand-clips.js` loads `puppeteer-core` in production
  (Vercel cron, every two minutes).
- `package.json` never declared `puppeteer-core`. It was installed only because
  the devDependency `puppeteer` depends on it, so the lockfile marked it
  `dev: true`.
- Vercel installs devDependencies and the build tracer copies whatever the
  route loads, so the function shipped `puppeteer-core` 24.43.1 and its
  dependencies anyway. `npm audit --omit=dev` skips `dev: true` packages, so
  the report the review reads could not see a package production runs.

The ten High entries and their paths (all `fixAvailable: puppeteer 26.1.0`):

| Package (installed) | Advisory or cause | Path |
|---|---|---|
| extract-zip 2.0.1 | GHSA-jmr9-qjv8-65gv, GHSA-7pqw-9j4j-h8q3 (symlink entries write outside the target) | puppeteer-core > @puppeteer/browsers 2.13.2 > extract-zip |
| basic-ftp 5.3.1 | GHSA-c475-qrg2-pj4r (High), GHSA-5pm8-86m8-9m6r, GHSA-r4jh-29pc-gfqr | @puppeteer/browsers > proxy-agent > pac-proxy-agent > get-uri > basic-ftp |
| get-uri 6.0.5 | via basic-ftp | same |
| pac-proxy-agent 7.2.0 | via get-uri | same |
| proxy-agent 6.5.0 | via pac-proxy-agent | same |
| @puppeteer/browsers 2.13.2 | via extract-zip, proxy-agent | puppeteer-core and puppeteer |
| zod 3.25.76 | GHSA-mrhx-c7xc-m3w5 (memory exhaustion) | puppeteer-core > chromium-bidi 14.0.0 > zod |
| chromium-bidi 14.0.0 | via zod | puppeteer-core and puppeteer |
| puppeteer-core 24.43.1 | via @puppeteer/browsers, chromium-bidi | the render route; puppeteer |
| puppeteer 24.43.1 | via the three above | devDependency |

Exposure in the function is narrow in practice (the route launches a local
binary and never downloads a browser or uses a proxy or BiDi), but the code was
in the bundle and unaudited.

## Who Loads A Browser

| Importer | Package | How It Launches | Where It Runs |
|---|---|---|---|
| `pages/api/cron/render-hand-clips.js` | puppeteer-core + @sparticuz/chromium 153.0.0 | `launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: 'shell', defaultViewport 1080x1350, env TZ })` | Vercel function (production) |
| `scripts/ci/test-messenger-accounting-ui.mjs`, `scripts/ci/test-notice-payout-ui.mjs` | puppeteer (`import`) | system Chrome or `puppeteer.executablePath()`, `--no-sandbox` | build-safety-gate.yml, Node 24.12.0 |
| `scripts/run-full-pipeline.js`, `scrape-bravo-poker.js`, `scrape-cardplayer.js`, `scrape-hendonmob.js`, `scrape-pokeratlas-directory.js`, `scrape-verified-puppeteer.js`, `scrape-with-curl.js`, `verify-all-venues.js`, `fix-cardplayer-images.js` | puppeteer-extra + stealth (`require`) | downloaded Chrome | daily-scraper.yml (Node 24.12.0, `npx puppeteer browsers install chrome`) and the Mac |
| `scripts/comprehensive-tour-scraper.js`, `pokeratlas-daily-scraper.js`, `puppeteer-scraper.js`, `tour-refresh-checker.js`, `test-article-fix.js`, `test-article-reader.js` | puppeteer (`require`) | downloaded Chrome | manual or Mac |
| `tmp/check_console.js` | puppeteer-core (`require`) | scratch file | nowhere scheduled |

Nothing under `src/` or any other `pages/api` route loads a browser.

## The Change

1. `package.json`: `puppeteer-core` is now a production dependency, pinned
   exact at `25.19.0`. `puppeteer` (devDependency) moves from `^24.36.0` to
   exact `25.19.0`, so the tree holds one driver. `package-lock.json` was
   produced by `npm install`, not by hand.
2. `pages/api/cron/render-hand-clips.js`: `require('puppeteer-core')` became
   `await import('puppeteer-core')`. puppeteer-core 25 and later is
   `type: module`, and Next 16.5.1 refuses a `require()` of an ESM external in
   the Pages Router (`node_modules/next/dist/build/handle-externals.js:217`,
   "ESM packages need to be imported"). That is the build failure the earlier
   agent hit. It is the same pattern the route already uses for
   `@sparticuz/chromium`. `launchChromium` is exported so the render test uses
   the route's own launch. Launch arguments are unchanged.
3. Tests (below).

Why 25.19.0: the advisories mark puppeteer-core `19.8.4 - 25.12.0` as
affected, so 25.13.0 is the first clean release. 25.19.0 is the last 25.x
(published 2026-11-25) and is the major @sparticuz/chromium 153 itself tests
against (`puppeteer-core ^25.0.4` in its devDependencies). 26.1.0 was published
on 2026-12-09, hours before this work, and was passed over for that reason.

Lockfile effect: 40 packages removed (extract-zip, yauzl, proxy-agent,
pac-proxy-agent, get-uri, basic-ftp, socks-proxy-agent, degenerator, cosmiconfig
and their dependencies, and the nested zod 3), 14 added (modern-tar and the
yargs 18 string-width set), 12 changed. One change is outside the chain:
`lilconfig` 3.1.3 to 3.1.5 (puppeteer asks for `^3.1.5`; tailwindcss shares the
copy; patch release inside tailwind's own range).

## Result

| Report | Critical | High | Moderate |
|---|---|---|---|
| `npm audit --omit=dev` after | 0 | 0 | 14 |
| `npm audit` (dev included) after | 2 | 0 | 32 |

- High: 10 to 0 in the full report. The production report now covers the
  driver (it is a production package) and finds nothing in it.
- The production Moderate count reads 14 instead of 13. The extra row is
  `filelist` 1.0.6 (via `minimatch`, under `@ducanh2912/next-pwa`). The package,
  its version and its place in the tree are byte-identical before and after and
  it was already in the full report before; npm lists it in the production
  report now. It is not from this change and not from puppeteer.
- The two Critical are `vitest` 3.2.7 and `tinypool` (GHSA-5gmw-xhrv-c9v3,
  GHSA-85c8-ppgw-ccpr): devDependency test runner, fix is the vitest 5 major.
  Not this lane.

## The Render Test

`__tests__/hand-clip-real-render.test.mjs`, run here as
`HAND_CLIP_REAL_RENDER=1 node --test __tests__/hand-clip-real-render.test.mjs`
on linux x64, Node 22.23.5:

```
HeadlessChrome/153.0.8010.0, puppeteer-core 25.19.0: 6 stills,
MP4 116189 bytes (21.500000 s), poster 30530 bytes, render 5139 ms
tests 2, pass 2, fail 0
```

What ran for real: the route's `launchChromium()` (the packed Chromium inflated
by `@sparticuz/chromium`, the route's arguments, the font provisioning), the
real `createHandler` and `renderClipJob` (inject, goto, plan, six seeks, six
`Page.captureScreenshot` calls), the route's real ffmpeg adapter (MP4 and
poster), and ffprobe and sharp reading the output back (h264, 1080x1350; six
JPEG stills, each full frame, none flat, no two alike).

What was stood in for, and why:

- The clip page. The Club Arena replayer is not in this repository and a test
  must not read production, so `https://smarter.poker/hub/club-arena/replay?clip=1`
  is answered by request interception with a fixture that speaks the page
  contract. **The real replayer page was not rendered.**
- The service client and the storage upload (fakes that record calls and keep
  the bytes).

The test is opt-in because `executablePath()` inflates about 200 MB into /tmp
(the reason `hand-clip-config.test.mjs` never calls it). Without the variable
it runs one check only: the driver loads by dynamic import and the route no
longer requires it. It is imported by `__tests__/_test-guards-exist.test.mjs`
like the other hand clip tests.

Other tests:

- `__tests__/hand-clip-config.test.mjs`, new law "everything the render route
  loads is a production package, and none of it is a package the advisories
  named": walks the lockfile from `puppeteer-core` and `@sparticuz/chromium`
  and fails on any `dev` package, any of the five advisory packages anywhere in
  the lockfile, a version below the fixed ones, a second copy of the driver, or
  `puppeteer` in `dependencies`.
- `__tests__/render-hand-clips-cron.test.mjs`: the source pin now requires the
  dynamic import and forbids the `require`.

Against the pre-change sources all three fail (the law: driver is `dev: true`
and absent from `dependencies`; the cron pin: no dynamic import; the render
test: the route has no `launchChromium` export). After: 45 tests, 44 pass, 1
skipped (the opt-in render), and the opt-in run passes 2 of 2.

Development scripts, checked by hand with the system Chrome
(`/usr/bin/google-chrome` 158): the scraper pattern
(`require('puppeteer-extra')` plus stealth) and `require('puppeteer')` both
launch, evaluate and screenshot; `import puppeteer from 'puppeteer'` resolves
`launch` and `executablePath`; `puppeteer browsers` (the daily-scraper install
step) still exists. The scrapers themselves were not run.

## Configuration

No change needed in `next.config.js` or `vercel.json`:

- `serverExternalPackages` already lists `puppeteer-core` and
  `@sparticuz/chromium`.
- `outputFileTracingIncludes['pages/api/cron/render-hand-clips']` already
  includes `node_modules/puppeteer-core/**/*` and the packed Chromium; the
  driver's dependencies are traced from its imports as before.
- The `'*'` excludes still name `node_modules/puppeteer/**` (the dev package),
  never `puppeteer-core` or `@puppeteer/*`; `hand-clip-config.test.mjs` pins it.
- `vercel.json` has no per-function entry and names none of these packages.

Function size: the packed Chromium is unchanged (66.9 MB on disk). The driver
side gets smaller: puppeteer-core 13 MB to 8.7 MB, chromium-bidi 20 MB to
9.8 MB, @puppeteer/browsers 1.6 MB to 0.7 MB, and the zip and proxy chain is
gone. Chromium plus the driver and every package they reach is 106 MB on disk;
the two ffmpeg and ffprobe linux-x64 packages the function also carries are
66 MB and 76 MB and are untouched. The function therefore ships less than it
does today. The real traced size was not measured (no build was run in this
lane).

## Not Verified, And Prerequisites

- **No `next build` was run** (lane rule). The dynamic import of an ESM
  external is the pattern the same function already uses for
  `@sparticuz/chromium`, but the first proof of the bundled route is the CI
  build and the first live render after deploy. Check one
  `/api/cron/render-hand-clips` fire with a queued job after it ships.
- **Node version.** puppeteer-core 25 needs Node 22.12 or later.
  `@sparticuz/chromium` 153 already needs `^22.17.0 || >=24.0.0`, so a function
  that renders today already satisfies it; the Vercel project setting was not
  read from this lane. `.nvmrc` says 20: a Mac shell on Node 20 can no longer
  run the scraper scripts (GitHub's daily-scraper and build-safety-gate jobs
  use 24.12.0).
- **Driver and browser versions.** puppeteer-core 25.19.0 is built against
  Chrome 158; the packed Chromium is 153. The previous pair was 148 against
  153, so a five-version gap is what production has been running. No clean
  puppeteer-core release targets 153 (25.13.0, the first, targets 155). The
  render above passed on the real 153 binary. Moving `@sparticuz/chromium` to
  158.0.1 would match exactly; it was left alone because it replaces the
  browser binary, which is a larger change than this advisory fix needs.

## Left

- `vitest` and `tinypool` Critical (dev only), vitest 5 major upgrade.
- The 14 production Moderate rows (`@ducanh2912/next-pwa` workbox chain,
  `cheerio` css-what chain, `@vercel/og` satori, `@tailwindcss/typography`
  postcss-selector-parser, `minimatch`, `filelist`): all need a major change or
  have no fix published.

## Addendum: The Messenger Invoice Browser Check (PR #3829)

The required check "Pre-Deploy Safety Checks" failed on the first run of the PR
at `node scripts/ci/test-messenger-accounting-ui.mjs` with
"TimeoutError: Waiting failed: 30000ms exceeded" from the `text` helper
(line 57), called at line 72. Reproduced here with the system Chrome
(158.0.8127.107) and puppeteer 25.19.0.

Cause: line 71 selected the prefilled receipt amount with
`fields[0].click({clickCount:3})` before typing the corrected amount.
`clickCount` was a deprecated click option that puppeteer 24 still honoured
(`cdp/Input.js`: `const { delay, count = 1, clickCount = count } = options`).
Puppeteer 25 removed it and reads `count` only, so the call became a single
click, the existing 250 was not selected, the typed 100 was inserted into it,
and "Remaining After Correction: 150.00 Chips" (line 72) never appeared. The
wait was correct; the input before it was wrong. No timeout was changed.

Fix: `fields[0].click({count:3})`, the supported option (it also exists in 24).

Sweep for the same class: the type declarations of 24.43.1 mark 22 members
deprecated; four are absent from 25.19.0: `clickCount`, `isConnected`,
`sameParty`, `product`. None of the 24 files in this repository that mention
puppeteer uses any of the other three, and `clickCount` had this one use.

Local results after the fix (system Chrome, `MESSENGER_UI_ROOT` scratch):

- `scripts/ci/test-messenger-accounting-ui.mjs`: passed ("Real browser
  components passed: outstanding invoices, two-tap mark paid, unknown-outcome
  retry, invoice card, saved deletion/reopen, all six mobile/desktop designs.")
- `scripts/ci/test-notice-payout-ui.mjs`: passed, unchanged.

Those two are the only puppeteer callers in `build-safety-gate.yml`
(lines 490 and 495). Run on Node 22.23.5 here; CI uses 24.12.0.

Correction to the section above: the development script check there covered
launch, evaluate and screenshot only, which is why it did not catch an input
option. The puppeteer v25.0.0 release notes page could not be opened from this
lane, so the removed-API list comes from comparing the two packages' type
declarations, not from the changelog.
