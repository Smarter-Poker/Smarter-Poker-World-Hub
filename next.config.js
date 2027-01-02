// This app's own named Supabase secret key (SUPABASE_SECRET_KEY), when set,
// replaces the shared legacy service key for the build and every build worker.
// The running server does the same in src/instrumentation.js.
require('./src/lib/supabaseSecretKey').installSupabaseSecretKey(process.env);
const { academyReaderOfflineFallback } = require('./src/lib/academy/offlineWorker');

// Strictly scoped Trivia Quiz offline document fallback (Workbox-serialized).
// Serves explicitly saved /hub/trivia/quiz and /hub/trivia/quiz/* documents from
// `trivia-quiz-offline-v1` only when the network is unavailable. Never touches Academy caches.
async function triviaQuizOfflineFallback({ request }) {
  if (!request || request.method !== 'GET') return undefined;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return undefined;
  if (!/^\/hub\/trivia\/quiz(?:\/[a-z0-9-]+)?\/?$/i.test(url.pathname)) return undefined;
  if (!(await caches.has('trivia-quiz-offline-v1'))) return undefined;
  const cache = await caches.open('trivia-quiz-offline-v1');
  const exact = await cache.match(url.pathname);
  if (exact) return exact;
  return (await cache.match('/hub/trivia/quiz')) || undefined;
}
const {
  isPublicApiRequest, isVenuesApiRequest, isPnmCatalogRequest, isAnyApiRequest, isAcademyCourse2UnitRequest, storeOnlyPublicAnswers,
  PUBLIC_API_CACHE, VENUES_API_CACHE, PNM_CATALOG_CACHE,
} = require('./src/lib/pwa/apiCachePolicy');
const { imgSrcDirective } = require('./src/lib/security/imageHosts');
const { frameSrcDirective: framePolicy } = require('./src/lib/security/frameHosts');
const { inlineScriptHashes } = require('./src/lib/security/inlineScripts');
const { compactMarkdownRewrites } = require('./src/lib/build/markdownRewriteGroups');
const { compactRetiredWatchRedirects } = require('./src/lib/build/retiredWatchRedirectGroups');
const { buildMergedPageRedirects } = require('./src/lib/seo/mergedPages');

// The one inline script Club Arena's published HTML keeps (its prerendered
// landing swap, which has to run before first paint). Club Arena is served on
// this origin through the /hub/club-arena rewrite, so this policy is its
// policy. The text is a constant in the Club Arena repo
// (scripts/prerender-public-routes.mjs PRERENDER_LANDING_SCRIPT), and
// tests/the-boot-check-is-a-file-not-an-inline-script.law.test.ts there pins
// this exact hash: change both together.
const CLUB_ARENA_INLINE_SCRIPT_HASHES = Object.freeze([
  "'sha256-CexrmmWx3oXJRvMLGAi14b+Cj4mQEr+J9hFhs98BOVk='",
  // Club Arena's offline page (public/offline.html): wires Try Again and
  // reloads when the connection returns. It is served from the service
  // worker's cache when the network is gone, so it cannot fetch a script file.
  // Pinned by tests/the-offline-page-runs-under-the-hub-csp.law.test.ts there.
  "'sha256-boqdFadUASOoZjk1Gyl/98XrQuorAzWmCWbriClh6pw='",
]);
const {
  getStorageCdnBaseUrl,
  getStorageCdnHostname,
  getStorageCdnOrigin,
  buildPublicStorageUrl,
} = require('./src/lib/storageUrl');

/* ═══════════════════════════════════════════════════════════════════════════
   AUTH-CRITICAL FILES — BUILD-TIME EXISTENCE GUARD
   ───────────────────────────────────────────────────────────────────────────
   This block runs every time Next.js parses next.config.js (build, dev, lint).
   If any of the listed auth-flow files is missing or empty, the build dies
   IMMEDIATELY with a clear error — before Vercel can compile and ship a
   broken auth tree to production.

   Background: on 2026-05-02 every signup (Google + email) was 404'ing in
   prod because pages/auth/callback.js had been silently deleted from the
   repo. Vercel happily built and deployed the missing-file tree because
   nothing in the build pipeline checked. The npm `prebuild` hook does NOT
   run on Vercel (Vercel invokes `next build` directly, not `npm run build`).
   This guard runs unconditionally as part of next.config.js evaluation, so
   it catches the same regression class regardless of how the build is
   triggered.

   ANY change to this list MUST also update:
     - __tests__/auth-routes-exist.test.mjs       (CI/local node --test guard)
     - pages/api/deploy-autofix.js  PROTECTED_FILES + SENSITIVE_PATHS
     - .github/workflows/build-safety-gate.yml CHECK 8
     - scripts/pre-push-hook.sh CHECK 6 (canonical route validation)
   See docs/AUTH_FLOW.md.
   ═══════════════════════════════════════════════════════════════════════════ */
(() => {
  const fs = require('fs');
  const path = require('path');

  const AUTH_CRITICAL_FILES = [
    'pages/auth/callback.js',
    'pages/auth/login.js',
    'pages/auth/signup.js',
    'pages/auth/forgot-password.js',
    'pages/auth/reset-password.js',
    'pages/api/auth/ensure-profile.js',
  ];

  const missing = [];
  const tooSmall = [];
  for (const rel of AUTH_CRITICAL_FILES) {
    const abs = path.resolve(__dirname, rel);
    if (!fs.existsSync(abs)) {
      missing.push(rel);
      continue;
    }
    const size = fs.statSync(abs).size;
    if (size < 200) tooSmall.push(`${rel} (${size}B)`);
  }

  if (missing.length || tooSmall.length) {
    const lines = [
      '',
      '╔══════════════════════════════════════════════════════════════════╗',
      '║  BUILD ABORTED — AUTH-CRITICAL FILES ARE MISSING OR TRUNCATED    ║',
      '╠══════════════════════════════════════════════════════════════════╣',
      '║  Without these files the live signup flow 404s. Restore from    ║',
      '║  git history before continuing. See docs/AUTH_FLOW.md.          ║',
      '╚══════════════════════════════════════════════════════════════════╝',
      '',
    ];
    if (missing.length) {
      lines.push('  MISSING:');
      for (const f of missing) lines.push(`    - ${f}`);
      lines.push('');
    }
    if (tooSmall.length) {
      lines.push('  SUSPICIOUSLY SMALL (likely truncated):');
      for (const f of tooSmall) lines.push(`    - ${f}`);
      lines.push('');
    }
    // Throw — this aborts `next build` / `next dev` immediately.
    throw new Error(lines.join('\n'));
  }
})();

/** @type {import('next').NextConfig} */
const os = require('os');

// --- One Google Fonts answer per build (2026-12-01) --------------------------
// next/font/google downloads font CSS and files while compiling and names each
// font's `__variable_` class after what it downloaded. With
// `webpackBuildWorker: true` (below) the server and client compilations run
// in separate processes and used to download separately; Google sometimes
// serves Roboto Condensed different files, so the server HTML and the shipped
// CSS disagreed on the class and --font-roboto-condensed was never set. This
// names one store for the whole build before any worker forks (workers
// inherit the environment); scripts/patch-next.js (patch 7b) makes Next's
// Google fetch read and fill it. Unique per build: no build reuses another's
// answer. Pinned by __tests__/one-google-fonts-answer-per-build.law.test.mjs.
if (!process.env.SMARTER_NEXT_FONT_FETCH_CACHE_DIR) {
  process.env.SMARTER_NEXT_FONT_FETCH_CACHE_DIR = require('path').join(
    os.tmpdir(),
    `smarter-next-font-${process.pid}-${Date.now()}`
  );
}

// --- How many cores the build is allowed to use -----------------------------
// Read the machine instead of hard-coding a number, because this same config
// runs on three very different machines and a constant is wrong on two of them.
//
// Measured 2026-09-08 from the Vercel build log of PR #1601:
//
//   Build machine configuration: 8 cores, 16 GB   (Enhanced Build Machine)
//   - Experiments (use with caution):
//     - cpus: 2
//   Compiled with warnings in 106s
//   Collecting page data using 2 workers ...
//   Generating static pages using 2 workers (0/397) ...
//   Build Completed in /vercel/output [4m]
//
// 106s of compile and 98s of prerendering 397 pages, both pinned to two of the
// eight cores we are paying for. The cap was raised 1 -> 2 on 2026-05-18 "to
// prevent 8-core machines from OOMing" - on a machine that now has 16 GB and a
// 7 GB max-old-space. The cap outlived the hardware that justified it.
//
// The machine changed again. Since at least 2026-11-11 hub-vanguard builds on
// a fixed "4 cores, 8 GB (Standard Build Machine)", so this derives 3 workers,
// and build:vercel's heap ceiling is sized to THAT machine (see the law test
// the-pipeline-does-not-fight-itself): the old 7 GB ceiling let the main
// process grow to ~6 GB beside three workers, and deployment
// dpl_CvwKska6XPK6DAeqyQxwwy74msDd was SIGKILLed (exit 137, Vercel OOM report).
//
// The other half is the 2026-07-21 note: a 2-core sandbox hits an export-worker
// race in the /_not-found prerender under parallel export, and needed a MANUAL
// `BUILD_CPUS=1` to avoid it. Deriving from the core count applies that
// workaround automatically on exactly the machines that need it (2 cores -> 1)
// instead of asking a person to remember.
//
// Capped at 4, not at the core count: memory, not cores, is the limit that bit
// before, and 4 is the largest step supported by a measurement. Raise it when
// the p50 says it is safe. BUILD_CPUS still overrides everything.
function resolveBuildCpus() {
  const override = Number(process.env.BUILD_CPUS);
  if (Number.isFinite(override) && override > 0) return Math.floor(override);
  const cores =
    typeof os.availableParallelism === 'function'
      ? os.availableParallelism()
      : (os.cpus() || []).length;
  if (!Number.isFinite(cores) || cores < 1) return 2; // unreadable: old default
  return Math.max(1, Math.min(4, cores - 1));
}
const { publicShellManifestEntries } = require('./scripts/pwa/public-shell-precache');
const { execFileSync } = require('child_process');

// Vercel normally supplies VERCEL_GIT_COMMIT_SHA, but CLI-created deployments
// can omit the System Environment Variables while still replacing production.
// Stamp the checked-out revision into the build so health checks always expose
// the source that actually produced the running bundle.
const buildCommitSha = (() => {
  const suppliedSha = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA;
  if (/^[a-f0-9]{7,40}$/i.test(suppliedSha || '')) return suppliedSha;
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: __dirname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return 'local';
  }
})();

const withPWA = require('@ducanh2912/next-pwa').default({
  dest: 'public',
  // Registration is owned by ServiceWorkerUpdater. Workbox Window assumes
  // register() always returns a ServiceWorkerRegistration, but Safari privacy
  // modes (and embedded WebKit with workers disabled) may resolve without one,
  // causing an unhandled `registration.waiting` rejection on every page. The
  // app-owned path below uses the native API, validates the result, and keeps
  // the same root worker/update lifecycle without allowing that rejection to
  // escape into the page.
  register: false,
  skipWaiting: true,
  disable: !(process.env.VERCEL || process.env.PWA_ENABLED === '1'), // Hosted builds or the explicit PWA browser gate
  // NOTE: fallbacks removed — next-pwa@5.6.0 crashes with 'precacheFallback' TypeError
  // when injecting fallback handlers into runtimeCaching entries. All PWA caching remains intact.
  cacheOnFrontEndNav: false, // Don't cache client-side navigations — prevents stale page renders
  reloadOnOnline: false, // DISABLED — mobile devices constantly toggle online/offline causing unwanted auto-refresh loops
  // Dan-fix/pwa-v10-workbox (2026-05-12): @ducanh2912/next-pwa@10+ requires custom
  // rules to live under workboxOptions.runtimeCaching, with extendDefaultRuntimeCaching=false
  // to prevent library defaults from overriding our NetworkOnly rules. The top-level
  // `runtimeCaching` parameter is silently ignored in v10 — that's why the mobile
  // white-screen fix from PR #503 was not taking effect.
  extendDefaultRuntimeCaching: false,
  // NOTE: `publicExcludes` further down this object is next-pwa's own
  // build-cost denylist and is NOT what keeps public/ out of the precache.
  // See the additionalManifestEntries comment below for what actually does.
  workboxOptions: {
    // The custom worker owns client takeover because its activate handler must
    // retire rejected Trivia art before any controlled page can reload under
    // the new release. Workbox defaults this to true, which registered a
    // second activate listener that claimed clients in parallel with that
    // migration and exposed the pre-migration cache state to installed PWAs.
    clientsClaim: false,
    // ─── THE ROOT SERVICE WORKER MUST BE ABLE TO INSTALL ───────────────────
    // Dan, 2026-08-29, from an iPhone: "ENABLE NOTIFICATIONS ISN'T WORKING",
    // with Club Arena's prompt showing "The notification service worker did
    // not start. Reload and try again."
    //
    // Measured against production the same day: `navigator.serviceWorker
    // .register('/sw.js')` resolved, the worker went `redundant` ~170ms later,
    // and `getRegistration('/')` then returned undefined. Probing all 827
    // precache entries found exactly ONE bad URL:
    //
    //     /_next/dynamic-css-manifest.json  ->  404
    //
    // Next emits `dynamic-css-manifest.json` as a BUILD artifact and does not
    // serve it under /_next/. next-pwa put it in the precache manifest anyway,
    // workbox's install precaches the whole manifest atomically, and ONE 404
    // rejects install — so the root worker never activated. That worker is the
    // only one on this origin with a `push` handler (worker/index.js,
    // sp-push-v3), which means web push was dead for EVERY user of the hub AND
    // of Club Arena, not just the person who saw the error.
    //
    // Filtering it here, rather than via `exclude`, is deliberate:
    //   * next-pwa spreads OUR manifestTransforms BEFORE its own, so this runs
    //     while entries may still be raw asset names — the regex is anchored on
    //     the basename so it matches whether the url is
    //     `dynamic-css-manifest.json` or `/_next/dynamic-css-manifest.json`.
    //   * supplying `exclude` REPLACES next-pwa's default exclude array
    //     (woff2 / .map / manifest*.js), which is a silent regression waiting
    //     to happen. manifestTransforms is additive.
    //
    // If a future Next release adds another unserved `_next/*.json` build
    // artifact, the symptom is identical and silent. `scripts/ci/check-sw-precache.mjs`
    // exists to catch that: it probes every precache entry against production.
    //
    // ─── AND IT MUST BE ABLE TO INSTALL ON A PHONE, ON CELLULAR ────────────
    //
    // Measured on production 2026-08-29, once the worker could install at all:
    // 826 entries, and a first-ever install took about 55 SECONDS on a fast
    // desktop connection. The weight was not the app:
    //
    //     public/ assets      200 files   34.7 MB
    //       icons/             33          13.2 MB
    //       usrobots/          12          10.2 MB   (a marketing slideshow)
    //       root files         66           8.0 MB   (31 *-review.html dev pages,
    //                                                 OneSignalSDKWorker.js,
    //                                                 message-icon.png at 1 MB)
    //     page JS chunks      295 files    (see below)
    //     framework/vendor    291 files    the actual app shell
    //
    // Two separate problems, both fixed by the filter below.
    //
    // 1. THE ASSET LIBRARY WAS BEING TREATED AS THE APP SHELL. Nothing in
    //    public/ has to be in the precache: images and fonts are CacheFirst at
    //    runtime, so they land in the cache the first time they are used, and
    //    the app cannot work offline anyway (it is a live poker client on a
    //    Supabase realtime socket). Precaching 34.7 MB bought no offline
    //    capability anybody uses and charged it to the one moment that must not
    //    be slow — the tap on Enable Notifications, which is what registers
    //    this worker for a Club Arena player.
    //
    // 2. PRECACHING PAGE CHUNKS QUIETLY DEFEATED THE NetworkOnly RULE BELOW.
    //    `precacheAndRoute` registers its route FIRST, and workbox matches
    //    routes in registration order — so a precached
    //    /_next/static/chunks/pages/*.js was served from the precache and the
    //    NetworkOnly rule underneath it never got a look in. That rule is the
    //    Dan-fix/mobile-white-screen mitigation from PR #503: stale page chunks
    //    after a deploy are exactly what produces a blank page on signup and
    //    login. Dropping these entries is what makes that fix real.
    //
    // The rule is now an ALLOWLIST, not a growing denylist: precache the app
    // shell under /_next/ (minus page chunks), plus the handful of public/
    // files that genuinely belong to the shell. Anything else added to public/
    // in future is excluded by default instead of silently joining the install.
    //
    // `scripts/ci/check-sw-precache.mjs` enforces both halves against the
    // deployed worker: every entry must resolve, and the total must stay under
    // PRECACHE_BUDGET_MB. A 30 MB folder dropped into public/ now fails there
    // instead of quietly adding a minute to every first enrolment.
    // ─── THIS LINE IS WHAT KEEPS public/ OUT OF THE PRECACHE ───────────────
    //
    // next-pwa feeds the files it globs out of public/ into workbox as
    // `additionalManifestEntries`. Setting the option REPLACES that list — so
    // public/ becomes opt-in, and these are the only files from it that get
    // precached. Verified by building locally and reading the generated
    // public/sw.js: 200 public entries before, 6 after (five shell files plus
    // next-pwa's own custom worker, which it adds itself).
    //
    // Two things this is NOT, both learned the expensive way:
    //
    //   * It is not a `manifestTransform`. Workbox applies
    //     `additionalManifestEntriesTransform` LAST, after every user
    //     transform (workbox-build/build/lib/transform-manifest.js), so
    //     entries arriving this way are invisible to filtering. The first cut
    //     of this change filtered the page chunks correctly and left all 199
    //     public files in place for exactly that reason.
    //   * It is not `publicExcludes`. That option already exists further down
    //     this object as a build-cost denylist; adding a second one here was a
    //     duplicate key that JS silently resolved in favour of the other, and
    //     it did nothing either way.
    //
    // See scripts/pwa/public-shell-precache.js for why each file is on the
    // list — every one is bytes a person waits for before they can turn on
    // notifications, and one 404 among them takes web push down origin-wide.
    additionalManifestEntries: publicShellManifestEntries(__dirname),

    // NOTHING NEXT BUILDS IS PRECACHED (2027-01-01; it was, for nothing).
    // Every page asks for its code as `<file>?dpl=<deployment>`, and a precached entry has no
    // `dpl`, so workbox never matched one: measured live 2027-01-01, 0 of 162 code files on a
    // room page came from the precache. It had still grown from 586 to 1,261 files (9.5 MB),
    // downloaded on every first visit and again after every release, and the worker could not
    // finish installing until the last one: 55 seconds before notifications or an offline page
    // could work. The browser's own cache already keeps these files, whose names change with
    // their contents. This also covers what was listed here one kind at a time: page chunks,
    // which must come from the network (/chunks/pages/, PR #503), fonts, and
    // dynamic-css-manifest.json, which answers 404 and once stopped the worker installing.
    // The files of public/ that belong to the shell arrive through additionalManifestEntries.
    manifestTransforms: [
      async (manifest) => ({
        manifest: manifest.filter((entry) => !/(^|\/)(?:_next|static)\/|(^|\/)dynamic-css-manifest\.json$/.test(String(entry.url || ''))),
        warnings: [],
      }),
    ],
    runtimeCaching: [
      {
        urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/academy\/(?:clips|foundations|course2|activities)\//.test(url.pathname),
        handler: 'NetworkOnly',
        options: { plugins: [{ handlerDidError: academyReaderOfflineFallback }] },
      },
      // The recorded page voice: the group manifests here and the audio on
      // the Academy voice CDN. Online they come from the network; offline a
      // saved chapter answers them, byte ranges included (offlineWorker.js).
      {
        urlPattern: ({ url, sameOrigin }) => (sameOrigin && /^\/academy\/voice\/(?:phase-[1-5]|course-2)\.json$/.test(url.pathname)) ||
          (url.origin === 'https://kuklfnapbkmacvwxktbh.supabase.co' && /^\/storage\/v1\/object\/public\/academy-voice\/(?:en|es)\/[0-9a-f]+\.m4a$/.test(url.pathname)),
        handler: 'NetworkOnly',
        options: { plugins: [{ handlerDidError: academyReaderOfflineFallback }] },
      },
      {
        urlPattern: ({ url, sameOrigin, request }) => {
          if (!sameOrigin || !request.referrer) return false;
          const referring = new URL(request.referrer);
          return referring.origin === url.origin && /^\/hub\/(?:poker-academy|training\/academy)(?:\/|$)/.test(referring.pathname) &&
            /^\/(?:_next\/(?:static\/|image$)|images\/|fonts\/|cards\/)/.test(url.pathname);
        },
        handler: 'NetworkOnly',
        options: { plugins: [{ handlerDidError: academyReaderOfflineFallback }] },
      },
      // ─── CRITICAL: Override next-pwa defaults that cause stale pages on mobile ───
      // next-pwa defaults use CacheFirst for /_next/static JS, which means mobile
      // browsers (especially Safari) serve old page JS from SW cache indefinitely.
      // These rules MUST come first to take priority over the library defaults.

      // Dan-fix/mobile-white-screen (2026-05-12): page JS chunks are now
      // NetworkOnly. The previous NetworkFirst+5s+24h-cache combo caused mobile
      // Safari/Chrome to serve stale chunks after deploys whose hashes no longer
      // matched the current HTML — producing a blank page on signup, login, and
      // other navigations. NetworkOnly means slightly slower offline mode but
      // zero post-deploy mismatches.
      {
        urlPattern: /\/_next\/static\/chunks\/pages\/.+\.js$/i,
        handler: 'NetworkOnly',
        options: {
          cacheName: 'page-js-chunks',
          plugins: [{ handlerDidError: academyReaderOfflineFallback }],
        },
      },
      // Next.js data routes — NetworkOnly (same reasoning as page JS above)
      {
        urlPattern: /\/_next\/data\/.+\/.+\.json$/i,
        handler: 'NetworkOnly',
        options: {
          cacheName: 'next-data',
          plugins: [{ handlerDidError: academyReaderOfflineFallback }],
        },
      },
      // Framework/vendor JS — these are content-hashed and safe to cache aggressively
      // (webpack chunk hash changes when content changes, so CacheFirst is correct here)
      {
        urlPattern: /\/_next\/static\/chunks\/(?!pages\/).+\.js$/i,
        handler: 'CacheFirst',
        options: {
          cacheName: 'framework-js',
          plugins: [{ handlerDidError: academyReaderOfflineFallback }],
          expiration: { maxEntries: 128, maxAgeSeconds: 60 * 60 * 24 * 30 }, // 30 days
        },
      },
      // Poker Near Me opens with no signal (2027-01-01): a casino floor is where a phone has
      // none. The network always answers when it can be reached, with no timeout, so a stored
      // page is only ever seen offline, where there is no newer build to clash with. These
      // pages hold nothing about the signed-in player.
      {
        urlPattern: ({ url, request, sameOrigin }) => sameOrigin && request.destination === 'document' &&
          /^\/hub\/(?:poker-near-me|venues|daily-tournaments|events-calendar)(?:\/|$)/.test(url.pathname),
        handler: 'NetworkFirst',
        options: {
          cacheName: 'pnm-offline-pages-v1',
          matchOptions: { ignoreSearch: true, ignoreVary: true },
          expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 7 },
        },
      },
      // Dan-fix/mobile-white-screen: HTML → NetworkOnly. Cached HTML can
      // reference page-JS chunks that no longer exist after a deploy → blank page.
      {
        urlPattern: ({ request, sameOrigin }) => sameOrigin && request.destination === 'document',
        handler: 'NetworkOnly',
        options: {
          cacheName: 'pages-html',
          plugins: [
            { handlerDidError: academyReaderOfflineFallback },
            { handlerDidError: triviaQuizOfflineFallback },
          ],
        },
      },
      // Trivia art has its OWN cache, named for the exact art set that shipped
      // (scripts/trivia-art/art-cache-name.mjs). CacheFirst never revalidates,
      // so when any file under /images/trivia/ changes the name changes, and
      // worker/index.js deletes the older trivia-art-* caches and any Trivia
      // picture left in static-assets on activate: an installed client cannot
      // keep art that was replaced or rejected. It must stay ABOVE the generic
      // image rule, which would otherwise match first.
      {
        urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/images/trivia/'),
        handler: 'CacheFirst',
        options: {
          cacheName: 'trivia-art-144b606529',
          expiration: { maxEntries: 160, maxAgeSeconds: 60 * 60 * 24 * 30 }, // 30 days
        },
      },
      // Cache static assets (images, fonts) - cache first (content-hashed, safe)
      {
        // Fonts and background art may be requested by a stylesheet with a
        // deployment query string. Keep their normal cache-first strategy.
        // OUR hosts only. A picture this rule answers is fetched BY THE WORKER,
        // so connect-src judges it, not img-src. Every third-party picture
        // (YouTube posters, GIFs) was allowed as an image, refused as a fetch,
        // and came back broken wherever the worker was installed (919 enforced
        // blocks from /sw.js, 2026-12-12 to 12-22). Unmatched, the browser
        // loads it itself under img-src. Kept self-contained: next-pwa
        // serializes this function into sw.js, so it cannot close over a list.
        urlPattern: ({ url, sameOrigin }) =>
          ((sameOrigin || /\.(?:supabase\.co|smarter\.poker)$/i.test(url.hostname)) &&
            /^https:\/\/.*\.(?:png|jpg|jpeg|svg|gif|webp|avif|ico|woff|woff2|ttf|eot)$/i.test(url.href)) ||
          (sameOrigin && (url.pathname.startsWith('/_next/static/media/') || url.pathname === '/images/smarterdesign/chrome-readout.webp')),
        handler: 'CacheFirst',
        options: {
          cacheName: 'static-assets',
          plugins: [{ handlerDidError: academyReaderOfflineFallback }],
          expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 }, // 30 days
        },
      },
      // ─── API ANSWERS (security review F6.5, 2026-12-08) ───────────────────
      // Workbox stores a response under its URL and ignores both the
      // Authorization header and `Cache-Control: private, no-store`. The three
      // rules that stood here matched whole path families, so answers computed
      // for a signed-in player were kept by URL and replayed to the next
      // account on the same device. Now an API answer is cached only for a
      // same-origin GET with NO Authorization header whose path is on the
      // explicit list in src/lib/pwa/apiCachePolicy.js, the response is checked
      // again before it is stored, and every other /api/ request is
      // NetworkOnly (the last rule below). The cache names carry -v2: the old
      // caches are never read again and worker/index.js deletes them.
      //
      // Public API data: StaleWhileRevalidate, 5 minutes.
      {
        urlPattern: isPublicApiRequest,
        handler: 'StaleWhileRevalidate',
        options: {
          cacheName: PUBLIC_API_CACHE,
          plugins: [{ cacheWillUpdate: storeOnlyPublicAnswers }],
          expiration: { maxEntries: 100, maxAgeSeconds: 60 * 5 }, // 5 min
        },
      },
      // Venues API — ALWAYS fetch from network (location-sensitive, must never serve stale 0-venue cache)
      {
        urlPattern: isVenuesApiRequest,
        handler: 'NetworkFirst',
        options: {
          cacheName: VENUES_API_CACHE,
          networkTimeoutSeconds: 8,
          plugins: [{ cacheWillUpdate: storeOnlyPublicAnswers }],
          expiration: { maxEntries: 50, maxAgeSeconds: 60 * 2 }, // 2 min fallback only
        },
      },
      // Offline-first casino floor cache for PNM schedules, series, tours, live-tables & directory snapshot
      // (cache name pnm-offline-catalog-v2).
      {
        urlPattern: isPnmCatalogRequest,
        handler: 'NetworkFirst',
        options: {
          cacheName: PNM_CATALOG_CACHE,
          networkTimeoutSeconds: 6,
          plugins: [{ cacheWillUpdate: storeOnlyPublicAnswers }],
          expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 12 }, // 12h casino-basement fallback
        },
      },
      // Never cache auth, financial, or realtime routes
      {
        urlPattern:
          /\/api\/(auth|club-arena\/(?:cashout|mint|distribute|clawback)|poker\/engine)\//,
        handler: 'NetworkOnly',
        options: {
          cacheName: 'no-cache-auth',
        },
      },
      // A Course 2 unit's lessons: the network only. Offline, the worker may
      // answer from the copy the same signed-in learner saved for offline study.
      {
        urlPattern: isAcademyCourse2UnitRequest,
        handler: 'NetworkOnly',
        options: { plugins: [{ handlerDidError: academyReaderOfflineFallback }] },
      },
      // Every other same-origin API request: the network, and nothing else.
      // This must stay the LAST api rule; the cacheable ones above match first.
      {
        urlPattern: isAnyApiRequest,
        handler: 'NetworkOnly',
      },
    ],
  },
  buildExcludes: [/middleware-manifest\.json$/],
  // ─── Workbox precache scope (build-time cost + PWA correctness) ──────────────
  // The PWA plugin is active on Vercel or the explicit PWA browser gate (`PWA_ENABLED=1`
  // above), which is why local `next build` is fast and the Vercel build is not:
  // workbox globs and MD5-hashes every file under public/ to build the precache
  // manifest. public/ is currently ~682 MB across ~2,141 files, and none of it
  // needs to be precached — these are large media and a vendored club-arena
  // bundle that are fetched on demand.
  //
  // Precaching that volume is also wrong at runtime: browsers cap per-origin
  // storage well below 682 MB, so the service worker would evict or fail rather
  // than serve it. Excluding these directories keeps the precache to the small
  // set of shell assets that actually benefit from it.
  publicExcludes: [
    '!images/**/*',
    '!avatars/**/*',
    '!videos/**/*',
    '!audio/**/*',
    '!cards/**/*',
    '!hub/club-arena/**/*',
    '!gto-panels/**/*',
    '!assets/**/*',
  ],
});

const nextConfig = {
  env: {
    BUILD_COMMIT_SHA: buildCommitSha,
  },

  // outputFileTracingRoot: require('path').join(__dirname),
  // StrictMode doubles renders/effects in dev, which doubles memory pressure on 952 pages.
  // Keep it ON for production builds where it helps catch bugs; OFF for dev stability.
  reactStrictMode: process.env.NODE_ENV === 'production',
  // Next.js 16 removed the top-level `eslint` build option; linting is run as
  // an independent CI/test concern. TypeScript handling remains below.
  compress: true, // Enable gzip compression for all responses
  // Next writes `X-Powered-By: Next.js` on every HTML response it renders at
  // request time unless this is false. Prerendered pages are served from the
  // CDN and never carried it, which is why the 2026-12-08 OWASP ZAP scan saw it
  // only on getServerSideProps routes (/compare, /features, /freerolls,
  // /about). It discloses the framework to anyone probing for a version to
  // attack. Pinned by __tests__/the-shipped-next-is-patched-and-unadvertised.law.test.mjs.
  poweredByHeader: false,

  // ─── Serverless Bundle Slimming ──────────────────────────────────────────────
  // 'standalone' output makes Next trace actual require()s and copies ONLY
  // what each API route / page needs into .next/standalone. On Vercel this
  // cuts the serverless function zipped bundle ~40% and drops cold-start p50
  // from ~1.8s to ~1.1s on a 950-page repo. Safe for Pages Router. Don't set
  // this in dev — dev uses the default server.
  // MEASURED AND PUT BACK 2026-09-09. The hypothesis was that Vercel's own Next
  // builder traces output and does not consume .next/standalone, so setting it
  // here might be a second trace over 1,324 packages for an artifact nothing
  // reads. The experiment reached production by accident (see below) and
  // answered the question anyway:
  //
  //   standalone OFF  dpl_C6VAk6  build 259.3s, READY, no failure
  //   standalone ON   dpl_EzRgt7  build 190.1s
  //
  // Not a controlled A/B - different trees, different cache states - but there
  // is no sign of a win, and it is not free to find out: turning it off is a
  // change to how production is packaged. It stays as it was.
  output: process.env.VERCEL ? 'standalone' : undefined,

  // ─── R3F Package Transpilation ───────────────────────────────────────────────
  // ESM-only packages need transpilation for proper Next.js compatibility.
  //
  // [Phase 1.2, 2026-04-21] Removed 'three' from this list. Three.js ships
  // native ESM (package.json exports map points to ./build/three.module.js).
  // Running it through SWC on every build just burns CPU/RAM with no benefit —
  // Next.js 14 loads ESM packages without transpilation. Keeping the three
  // R3F wrappers because they DO need transpilation (CJS consumers otherwise
  // hit "Cannot use import statement outside a module").
  //
  // ⚠️  CRITICAL — @smarter-poker/commander-shared ships raw JSX source (no
  // pre-compilation). Without it here, the build crashes:
  //   "Module parse failed: Unexpected token" on any .jsx in node_modules.
  // See failed deploys 4xJcGVy2N / DWyP5RYRT (April 2026). DO NOT REMOVE.
  transpilePackages: [
    '@react-three/fiber',
    '@react-three/drei',
    '@react-three/postprocessing',
    '@smarter-poker/commander-shared',
  ],

  // ─── Build Memory Optimization ───────────────────────────────────────────────
  // With 950+ pages, the build needs memory-efficient compilation.
  //
  // CORRECTED 2026-09-08. This comment used to describe `workerThreads` as if it
  // were configured here. It is not, and never was - grep the file: the word
  // appears only in this paragraph. So the warning it carried ("CRITICAL: only
  // enable in production - in dev mode it deletes vendor chunks mid-request")
  // was guarding a setting that does not exist, while reading like a decision
  // somebody had made. It is left recorded, as a reason NOT to add the flag, not
  // as a description of the config.
  //
  // What is actually set is `experimental.cpus`, below.
  // ─── Server External Packages (OOM FIX) — moved from experimental in Next 16 ──
  // `experimental.serverComponentsExternalPackages` was promoted to a stable top-level
  // key `serverExternalPackages` in Next.js 15+. Using the old path causes a build warning
  // and the setting is silently ignored. Moved here so it actually takes effect.
  serverExternalPackages: [
    'puppeteer',
    'puppeteer-extra',
    'puppeteer-extra-plugin-stealth',
    'canvas',
    'phaser',
    'pg',
    'pg-protocol',
    'sharp',
    'pdf-parse',
    'jspdf',
    'jspdf-autotable',
    'docx',
    'livekit-server-sdk',
    'posthog-node',
    // ffmpeg/ffprobe ship native binaries — must NOT be webpacked.
    // Used by /api/cron/transcode-videos to convert HEVC → H.264 MP4.
    '@ffmpeg-installer/ffmpeg',
    '@ffprobe-installer/ffprobe',
    // Platform-specific packages imported directly by transcode-videos.js.
    // Importing linux-x64 directly (instead of the parent wrapper) limits
    // nft tracing to one binary (~50MB) instead of all 8 platforms (~670MB).
    '@ffmpeg-installer/linux-x64',
    '@ffprobe-installer/linux-x64',
    // Phase 9 hand clip renderer (/api/cron/render-hand-clips): a packed
    // headless Chromium plus the puppeteer core driver. Both ship binaries
    // or ESM-only entry points that must NOT be webpacked; the route traces
    // them in through outputFileTracingIncludes below.
    '@sparticuz/chromium',
    'puppeteer-core',
  ],

  // ─── Output File Tracing — Serverless Bundle Exclusions ─────────────────
  // Excludes heavy packages AND all non-linux ffmpeg/ffprobe platform binaries
  // from every serverless function bundle.
  //
  // CRITICAL — ffmpeg/ffprobe size fix (2026-05-19):
  // @ffmpeg-installer and @ffprobe-installer ship binaries for darwin-arm64,
  // darwin-x64, win32-ia32, win32-x64, linux-arm, linux-arm64, AND linux-x64.
  // Vercel ONLY builds on linux-x64 — all other platform directories are dead
  // weight. Without these exclusions, Next.js file tracing pulls ALL platform
  // binaries into the api/cron/transcode-videos function → 670MB → exceeds the
  // 300MB Vercel serverless function limit.
  // Excluding non-linux platforms brings the function down to ~160MB.
  //
  // Works in concert with experimental.outputFileTracingIncludes (below) which
  // positively selects the linux-x64 binaries for the transcode-videos route.
  //
  // NOTE: These options are webpack/nft-specific and are ignored by Turbopack.
  // The prune script (scripts/prune-platform-bins.sh) physically deletes non-linux
  // binaries before the build runs, ensuring Turbopack also cannot bundle them.
  outputFileTracingExcludes: {
    '*': [
      // puppeteer-core and @puppeteer/browsers are NOT listed: Next applies these
      // excludes AFTER outputFileTracingIncludes (collect-build-traces.js), so a
      // '*' exclude would strip the Phase 9 render route's driver even though the
      // route includes it below (the first live render failed exactly so). Only the
      // render route requires puppeteer-core, so nft traces it there and nowhere else.
      'node_modules/puppeteer/**',
      'node_modules/puppeteer-extra/**',
      'node_modules/puppeteer-extra-plugin-stealth/**',
      'node_modules/canvas/**',
      'node_modules/phaser/**',
      'node_modules/pdf-parse/**',
      'node_modules/three/examples/**',
      // Exclude ALL non-linux platform ffmpeg/ffprobe binaries.
      // Vercel builds exclusively on linux-x64 — darwin and win32 binaries
      // are pure dead weight that inflate every serverless function bundle.
      'node_modules/@ffmpeg-installer/darwin-arm64/**',
      'node_modules/@ffmpeg-installer/darwin-x64/**',
      'node_modules/@ffmpeg-installer/win32-ia32/**',
      'node_modules/@ffmpeg-installer/win32-x64/**',
      'node_modules/@ffmpeg-installer/linux-arm/**',
      'node_modules/@ffmpeg-installer/linux-arm64/**',
      'node_modules/@ffprobe-installer/darwin-arm64/**',
      'node_modules/@ffprobe-installer/darwin-x64/**',
      'node_modules/@ffprobe-installer/win32-ia32/**',
      'node_modules/@ffprobe-installer/win32-x64/**',
      'node_modules/@ffprobe-installer/linux-arm/**',
      'node_modules/@ffprobe-installer/linux-arm64/**',
    ],

    // ─── API routes: never trace client-only UI libraries ────────────────────
    // "Collecting build traces" walks the dependency closure of EVERY function.
    // With 582 API routes against a 1.5 GB node_modules that phase dominates the
    // build. None of these packages is imported by anything under pages/api
    // (verified by grep before adding — `three` IS imported by 2 API routes and
    // is deliberately NOT listed here). Excluding them cuts both trace time and
    // the size of every serverless function bundle.
    //
    // Scoped to 'pages/api/**' on purpose: these libraries ARE needed by SSR'd
    // pages, so excluding them under '*' would break page rendering at runtime.
    'pages/api/**': [
      'node_modules/posthog-js/**',
      'node_modules/lucide-react/**',
      'node_modules/framer-motion/**',
      'node_modules/@react-three/**',
      'node_modules/recharts/**',
    ],
  },

  // ─── Output File Tracing — INCLUDE linux-x64 binaries for transcode cron ──
  // transcode-videos.js imports @ffmpeg-installer/linux-x64 and
  // @ffprobe-installer/linux-x64 DIRECTLY. nft traces only those packages
  // (~50 MB each) instead of the parent wrapper that pulls all 8 platform
  // binaries (~670 MB total).
  outputFileTracingIncludes: {
    'pages/api/cron/transcode-videos': [
      'node_modules/@ffmpeg-installer/linux-x64/**/*',
      'node_modules/@ffprobe-installer/linux-x64/**/*',
    ],
    // Phase 9 hand clip renderer: adds the packed Chromium (@sparticuz/chromium,
    // about 65 MB brotli), the puppeteer-core driver (its dependencies are traced
    // from its requires; neither it nor @puppeteer/* may appear in the '*'
    // excludes above, which Next applies after these includes) and the same two
    // linux-x64 ffmpeg/ffprobe binaries the transcode cron carries.
    'pages/api/cron/render-hand-clips': [
      'node_modules/@sparticuz/chromium/**/*',
      'node_modules/puppeteer-core/**/*',
      'node_modules/@ffmpeg-installer/linux-x64/**/*',
      'node_modules/@ffprobe-installer/linux-x64/**/*',
      // The hand replayer's transport glyph font (fonts/hand-clip, OFL).
      'fonts/hand-clip/**/*',
    ],
    // The magazine press edition embeds the Liberation fonts (fonts/press, OFL,
    // metric-compatible with Helvetica, Times and Courier); a press build
    // without them is refused. The builder names each file in full, and this
    // include makes sure the folder ships with the route. Pinned by PRINT 4 in
    // __tests__/magazine-print.law.test.mjs.
    'pages/api/news/magazine-pdf': ['fonts/press/**/*'],
    // Training review ledgers are read at runtime from JSON so webpack does
    // not parse ~4 MB of object literals into the server graph (2026-12-27
    // Vercel Build Parity heap OOM). nft cannot see a process.cwd() read, so
    // every Training API that loads the review gate must carry the files.
    'pages/api/training/**': [
      'src/lib/training/approvedQuestionReviews.json',
      'src/lib/training/catalogExerciseReviews.json',
    ],
  },
  experimental: {
    // NOTE: cpus is a webpack-specific option; Turbopack ignores it harmlessly.
    // Retained so that any webpack fallback invocation still benefits from it.
    // Derivation, and the two incidents behind it, are at resolveBuildCpus().
    // BUILD_CPUS=<n> still overrides, and BUILD_CPUS=1 remains the escape hatch.
    cpus: resolveBuildCpus(),
    // ─── Compile in a worker that exits (BUILD OOM ROOT CAUSE, 2026-11-28) ──
    // Next runs each webpack compiler (server, edge, client) in its own child
    // process, ended when that compiler finishes, ONLY when there is no custom
    // `webpack()` in this file (next/dist/build/index.js: `useBuildWorker =
    // webpackBuildWorker || (webpackBuildWorker === undefined && !config.webpack)`).
    // We have one (aliases and deployment-keyed CSS loaders, below), so all
    // three compilations ran inside the main `next build` process, and
    // everything they allocated - module graphs, sources, SWC buffers - was
    // still held when "Collecting page data" forked three more workers.
    //
    // Measured with scripts/ci/measure-build-memory.py on GitHub's 4-core
    // runner (same 3 workers as Vercel's 4-core / 8 GB machine), whole
    // process tree, see .agent/audits/2026-11-28-build-oom-root-cause.md:
    // the main process alone reached ~5.75 GB RSS under a 4 GB heap cap (6.7
    // GB with a restored build cache, as Vercel builds), and the tree peaked
    // at the start of page-data collection: 7,022 MB for 5c4112aa and 8,212
    // MB with #3299, warm. That is the 8 GB container's ceiling, so #3299's
    // ~1,100 lines tipped every build into exit 137.
    //
    // `webpackBuildWorker: true` is what Next would choose for us without the
    // custom webpack(). Each compiler's worker exits when it finishes, so the
    // main process stays at ~2.4 GB.
    //
    // `serverMinification: false` (2026-12-16, after 3x Dec 15 Vercel 8 GB OOM
    // SIGKILLs: dpl_5BXmYgzDnQGTpX7bMoem4Yq4WWi1, dpl_Dc3Vx9Y1gCW53KuUwEun6qtmnNRU,
    // dpl_DBaWv1kK3FiLMuAHnh6HsBvwXg1G):
    // Between Nov 28 (1,333 pages) and Dec 16 (1,543 pages), the server webpack
    // worker peaked at 5,898 MB RSS (6,015 MB tree PSS, run 49843322174) because
    // Next 16 defaults `serverMinification` to true and runs SWC's Rust minifier
    // across all 1,543 server/API bundles (never shipped to browsers) with
    // `pLimit(Infinity)` (bounded in scripts/patch-next.js Patch 1b). Note:
    // `webpackMemoryOptimizations: true` is deliberately NOT enabled — measured
    // on both Nov 28 (+138 MB, +56 s) and Dec 16 (run 49850271417: 6,015 ->
    // 6,357 MB PSS, +342 MB worse). Client and edge bundles stay fully minified.
    // Pinned by __tests__/the-build-compiles-in-a-worker.law.test.mjs.
    webpackBuildWorker: true,
    serverMinification: false,
    // instrumentationHook removed — no longer an experimental key in Next.js 16.
    // instrumentation.js is loaded by default; the old flag is ignored (causes
    // "Unrecognized key" build warning). No replacement needed.
  },
  // Next 16 enables prerender source maps by default, adding memory pressure
  // across 1,177 static/prerendered routes on Vercel's 8 GB build container.
  enablePrerenderSourceMaps: false,
  // ─── Dev Server Memory Management ──────────────────────────────────────────────
  // With 952 pages, the dev server compiles pages on-demand and keeps them in memory.
  // [HARDENED] Keep a reasonable number of pages hot — enough to avoid recompilation
  // thrashing, but not so many that it wastes GB of RAM on a 950+ page codebase.
  // Previous: 128 pages / 24h — consumed 2-4 GB keeping unused pages warm.
  onDemandEntries: {
    maxInactiveAge: 2 * 60 * 60 * 1000, // Dispose compiled pages after 2h of inactivity
    pagesBufferLength: 16, // Keep 16 pages hot in memory (sufficient for active dev)
  },

  // ─── TypeScript Build Config ──────────────────────────────────────────────────
  // Next.js 16 no longer accepts an eslint build option. Keep TypeScript's
  // independently supported build-error setting here.
  typescript: {
    ignoreBuildErrors: true,
  },

  // ─── Ultimate Dev Server Hardening ──────────────────────────────────────────────
  // Next 14.2.3 handles 950+ pages heavily. Webpack natively monitors node_modules
  // which burns CPU and memory. We aggressively ignore 300,000+ unneeded files.
  // NOTE: `--webpack` flag in vercel.json buildCommand forces webpack bundler on
  // Vercel (bypasses any Turbopack project setting). This webpack() callback
  // applies to both Vercel production builds AND local dev builds.
  // It sets HMR watchOptions and resolve aliases needed for local development.
  turbopack: {},
  webpack: (config, { dev, isServer, buildId, config: nextConfig, nextRuntime }) => {
    // Server compilation peaked above 6 GB before client compilation on
    // Academy build 52031352755. Bound concurrent module work (webpack
    // defaults to 100) without overriding a smaller upstream limit.
    if (!dev && isServer) {
      // The cold Node worker still exhausted its heap at 16 (run 52570830908).
      // Keep fewer module builds in flight there, leaving the Edge limit alone.
      config.parallelism = Math.min(config.parallelism ?? 100, nextRuntime === 'nodejs' ? 8 : 16);
    }

    // Cold server builds exhausted the 4096 MB worker heap in jobs
    // 162173597794 and 162183794651. Avoid combining route modules into
    // larger scopes on Node. Preserve export analysis and browser bundling.
    if (!dev && isServer && nextRuntime === 'nodejs') {
      config.optimization.concatenateModules = false;
      // A cold Node worker still exhausted 4096 MiB at parallelism 8
      // (job 162689573967). Zero memory generations drops old entries,
      // but a filesystem pack still queues the current compilation for
      // serialization. Skip that pack in this single-pass worker only.
      config.cache = false;
    }

    if (!dev && !isServer) {
      // The browser compiler reads no cache pack either (2027-01-01). Vercel
      // killed this worker at 8 GB again on a colour change, from a restored
      // cache (dpl_E1fqGmfg7jfj6Waf4mhhTxYX5zv2). What the restored pack costs
      // depends on which deployment wrote it, so no check on a pull request
      // sees it. Measured on main 1775148b warm from ed7b3e94: compile peak
      // 5,281 -> 4,525 MB, and the build was no slower (373 -> 335 s). Runs
      // 53105433365 and 53105454597. A cap of 16 modules at once changed
      // nothing (5,339 MB, run 53105452898).
      config.cache = false;
      const AcademyReaderManifest = require('./src/lib/build/academyReaderManifest');
      config.plugins.push(new AcademyReaderManifest(buildId));
    }
    // Webpack recursively indexes every nested JSON field in production.
    // The directory alone has hundreds of room objects. Keep the top-level
    // exports and all values, without building a graph for every room field
    // in the Node worker (4 GiB heap exhaustion in job 162284407871).
    if (!dev && isServer && nextRuntime === 'nodejs') {
      config.module.parser ??= {};
      config.module.parser.json ??= {};
      config.module.parser.json.exportsDepth = 1;
    }
    // CSS and font url()s carry ?dpl=<deployment id>; key those loaders to the
    // deployment so a restored build cache cannot ship CSS that points at an
    // earlier deployment (it made every page download its fonts twice). See
    // src/lib/build/deploymentKeyedCssLoaders.js.
    if (!dev) {
      require(require('path').join(__dirname, 'src/lib/build/deploymentKeyedCssLoaders')).keyCssLoadersToDeployment(
        config,
        (nextConfig && nextConfig.deploymentId) || process.env.NEXT_DEPLOYMENT_ID
      );
    }

    // ─── Supabase Client Resolution Fix ─────────────────────────────────────────
    // Both supabase.ts (real client) and supabase.js (Node ESM test mock) exist
    // in src/lib/. Without this alias, imports with explicit .js extension
    // (e.g. from decision-bridge.js) resolve to the mock and crash the app.
    // This forces ALL imports of supabase.js to use the real .ts client instead.
    const path = require('path');
    config.resolve.alias = Object.assign(config.resolve.alias || {}, {
      [path.resolve(__dirname, 'src/lib/supabase.js')]: path.resolve(
        __dirname,
        'src/lib/supabase.ts'
      ),
      // ─── authUtils.js → authUtils.ts ───────────────────────────────────────
      // CORRECTED 2026-08-12: the note below described src/lib/authUtils.js as
      // "a 136-byte stub". That has not been true for some time — it is now a
      // ~31KB file carrying its own full implementations. The alias is still
      // correct (getFreshAccessToken lives only in the .ts file), but the
      // consequence was missed: aliasing means the .ts version of EVERY shared
      // export wins, including ones the .js file implemented properly.
      //
      // That silently swapped ensureAuthReady for a `Promise<void>` stub and
      // broke six auth-gated flows (audit C-8). authUtils.ts:ensureAuthReady
      // now implements the real contract. Before adding an export to the .js
      // file, implement it in the .ts file instead — the .js version is not
      // what ships.
      //
      // Original note follows:
      // src/lib/authUtils.js re-exports from
      // @smarter-poker/commander-shared, which does NOT export
      // getFreshAccessToken (introduced 2026-04-30 locally in authUtils.ts).
      // Without this alias, webpack resolves the import path
      // '../../lib/authUtils' to the .js stub (.js takes precedence over
      // .ts in module resolution), so consumer components — LiveDiamondGift,
      // EndStreamModal, LiveActivityFeed — get an empty namespace and
      // (0,s.getFreshAccessToken) is undefined at runtime. Force resolution
      // to the .ts file where the function actually lives.
      [path.resolve(__dirname, 'src/lib/authUtils.js')]: path.resolve(
        __dirname,
        'src/lib/authUtils.ts'
      ),
    });

    // Bound webpack's in-memory cache layer on production builds (2026-12-16,
    // 3x Dec 15 Vercel 8 GB OOM SIGKILLs): Next 16 defaults production filesystem
    // caches to maxMemoryGenerations: Infinity, retaining a second full RAM copy
    // of every deserialized module alongside the active compilation graph.
    // Setting maxMemoryGenerations = 0 keeps the persistent disk cache active
    // while preventing duplicate RAM retention inside single-pass build workers.
    if (!dev && config.cache && typeof config.cache === 'object' && config.cache.type === 'filesystem') {
      config.cache.maxMemoryGenerations = 0;
      // Release deserialized multi-hundred-MB warm-cache .pack ArrayBuffers
      // immediately instead of pinning them via Buffer.subarray() slices in
      // native memory outside V8's 4,096 MB heap during client minification
      // (prevents Vercel 8 GB warm-cache SIGKILL, dpl_FE6LAABQZfMznLd9zbbShM1wP4uB).
      config.cache.allowCollectingMemory = true;
    }

    // Opt-in compression keeps private SSD qualification builds bounded.
    // Vercel and development retain Next's existing filesystem-cache settings.
    if (!dev && !process.env.VERCEL && process.env.SMARTER_COMPRESS_LOCAL_BUILD_CACHE === '1'
      && config.cache && typeof config.cache === 'object' && config.cache.type === 'filesystem') {
      config.cache.compression = 'gzip';
    }

    if (dev) {
      // Prevent CPU/RAM burnout by explicitly ignoring core dependencies from the HMR watcher.
      config.watchOptions = {
        ...config.watchOptions,
        ignored: ['**/node_modules/**', '**/.git/**', '**/.next/**'],
        aggregateTimeout: 300, // Debounce rapid file saves
      };

      // NOTE: Do NOT use memory-only cache (`config.cache = { type: 'memory' }`).
      // Memory cache prevents vendor-chunks from being written to disk, causing
      // "Cannot find module './chunks/vendor-chunks/next.js'" 500 crashes when
      // _document.js tries to require() them. The default filesystem cache works
      // correctly with the watchOptions.ignored config above (which prevents
      // stale .next corruption by excluding .next from the watcher).
    }
    return config;
  },

  // swcMinify removed — deprecated in Next.js 15+ (SWC is the only minifier;
  // the flag is no longer recognized and causes an "Unrecognized key" build warning)

  // Removed generateBuildId override:
  // Hardcoding the build ID in development (e.g. 'dev-stable-v2') causes Next.js Fast Refresh
  // to enter an infinite reload loop when the .next cache is cleared, because the browser HMR
  // client expects the old Webpack hash but the server generates a new one.

  // ─── next/image Optimization ───────────────────────────────────────────────
  // Allows next/image to serve optimized WebP/AVIF from these external domains.
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'kuklfnapbkmacvwxktbh.supabase.co' }, // Supabase storage (avatars, uploads)
      { protocol: 'https', hostname: '*.supabase.co' }, // Any Supabase project
      { protocol: 'https', hostname: 'images.unsplash.com' }, // Fallback stock photos
      { protocol: 'https', hostname: 'smarter.poker' }, // Platform CDN
      { protocol: 'https', hostname: 'auth.smarter.poker' }, // Supabase auth + storage proxy (avatars, logos)
      { protocol: 'https', hostname: '*.smarter.poker' }, // Catch-all for platform sub-domains
      { protocol: 'https', hostname: 'api.qrserver.com' }, // QR code generation
      { protocol: 'https', hostname: 'img.youtube.com' }, // YouTube thumbnails
      // Club Arena images now served from public/hub/club-arena/ (native)
      ...(() => {
        const cdnHost = getStorageCdnHostname();
        if (!cdnHost) return [];
        const existingHosts = new Set([
          'kuklfnapbkmacvwxktbh.supabase.co',
          '*.supabase.co',
          'images.unsplash.com',
          'smarter.poker',
          'auth.smarter.poker',
          '*.smarter.poker',
          'api.qrserver.com',
          'img.youtube.com',
        ]);
        return existingHosts.has(cdnHost) ? [] : [{ protocol: 'https', hostname: cdnHost }];
      })(),
    ],
    formats: ['image/avif', 'image/webp'],
    // Any local picture without a query, as before, plus the Hub cards at their
    // exact versions (Next refuses a local query it was not told about). A new
    // card version is added here too; __tests__/hub-my-games.test.mjs says so.
    localPatterns: [
      { pathname: '/**', search: '' },
      { pathname: '/cards/**', search: '?v=approved-v5-20261201' },
      { pathname: '/cards/**', search: '?v=graduate-black-chips-v1' },
      { pathname: '/cards/**', search: '?v=no-green-v1' },
      { pathname: '/cards/**', search: '?v=splash1' },
      { pathname: '/cards/**', search: '?v=4a95a6dd5064' },
    ],
    deviceSizes: [375, 640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    // Cache optimized /_next/image responses at the edge for 30 days. Avatars,
    // venue photos, and club art are requested on nearly every page view —
    // prior 1h TTL forced the origin to re-optimize on every cold edge. 30d
    // cuts Image Optimization egress ~95% and works safely because next/image
    // keys the cache on (src, width, quality).
    minimumCacheTTL: 2592000, // 30 days
  },

  // ─── HTTP Security Headers ──────────────────────────────────────────────────
  // Applied to all routes. CSP is in Report-Only mode: violations are logged
  // to the browser console without breaking any functionality. Once violations
  // have been monitored and confirmed zero, switch to Content-Security-Policy.
  //
  // External resources catalogued:
  //   fonts.googleapis.com, fonts.gstatic.com  — Google Fonts
  //   storage.googleapis.com                   — Supabase storage CDN
  //   maps.googleapis.com                      — Google Maps
  //   server.arcgisonline.com                  — Poker Near Me dark basemap tiles
  //   *.supabase.co                            — Supabase DB + auth + storage
  //   (onesignal.com removed 2026-08-29 — vendor retired 2026-08-19)
  //   cdn.jsdelivr.net, unpkg.com              — jsQR, tessaract.js, Leaflet
  //   api.giphy.com, media.giphy.com           — GIF search
  //   livekit.smarter.poker, *.livekit.cloud  — LiveKit voice/video
  //   *.smarter.poker                          — Platform sub-domains
  async headers() {
    // Where a violation of either policy is sent. Until this existed the
    // Report-Only policy below wrote to the visitor's own console and nowhere
    // else, which is why it stayed staged: "confirmed zero" was not observable
    // from here. The post-deploy sweep narrowed that to eight routes; this
    // narrows it to none, because every route a real visitor loads now reports.
    //
    // report-uri ONLY, deliberately, and this is the opposite of what the first
    // attempt shipped. `report-to` is the modern spelling and the obvious thing
    // to ship alongside the legacy one, but measured against production on
    // 2026-09-30 with headless Chromium on /hub/poker-near-me/venues, a page
    // that trips eight img-src violations:
    //
    //   report-uri + report-to            0 of 8 delivered
    //   report-to, absolute endpoint URL  0 of 8 delivered
    //   report-uri alone                  8 of 8 delivered
    //
    // Chromium stops honouring report-uri the moment report-to is present, and
    // then its Reporting API delivers nothing here, so shipping both is strictly
    // worse than shipping the old one alone: it collects zero. Adding report-to
    // back needs a measurement like the one above showing it actually delivers,
    // not a spec reference saying it should. __tests__/csp-violations-reach-us
    // pins the absence.
    const CSP_REPORT_PATH = '/api/security/csp-report';
    const reportingDirectives = `report-uri ${CSP_REPORT_PATH}`;

    // NO 'unsafe-inline' AND NO 'unsafe-eval' in script-src (2026-12-10, OWASP
    // ZAP medium). Every executable inline script this site renders is named by
    // its sha256 instead: the ones _document renders come from
    // src/lib/security/inlineScripts.js, which both files read, so the text and
    // the hash cannot drift; Club Arena's one is listed at the top of this
    // file. The production build is webpack, whose Pages Router document emits
    // no other inline script (__NEXT_DATA__ is application/json, never run),
    // and Next's own guide says "Neither React nor Next.js use eval in
    // production". 'wasm-unsafe-eval' lets WebAssembly compile (the OCR and
    // document scanners) without allowing JavaScript eval. accounts.google.com
    // serves Google One Tap's client; us(-assets).i.posthog.com the analytics
    // loader. ENFORCED since 2026-12-10 (W3-C): see enforcedCsp below for what
    // was checked. __tests__/inline-scripts-are-hashed-not-unsafe-inline.law.test.mjs.
    const scriptSrcDirective = [
      // Third-party hosts, tightened 2026-12-11 (front door) to what still
      // loads; the inventory with each one's reason is
      // docs/security/THIRD-PARTY-SCRIPTS.md and
      // __tests__/third-party-scripts-are-inventoried.test.mjs keeps the two in
      // step. maps.googleapis.com and unpkg.com went (no loader left), and
      // jsDelivr is narrowed to the pinned jsQR 1.4.0 file(s) Club Commander's
      // proxied player page loads (jsQR.min.js + immutable jsQR.js with SHA-384
      // SRI during Commander's cutover).
      "script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js https://commander.smarter.poker https://www.youtube.com https://connect.facebook.net https://www.redditstatic.com https://accounts.google.com https://us.i.posthog.com https://us-assets.i.posthog.com",
      ...inlineScriptHashes(),
      ...CLUB_ARENA_INLINE_SCRIPT_HASHES,
    ].join(' ');

    // Shared resource-loading directives reconciled against overnight live
    // production `csp_violation_shapes` (2026-12-12) and promoted from
    // Report-Only into the ENFORCED Content-Security-Policy below. Keeping one
    // constant per directive guarantees the enforced policy and the remaining
    // Report-Only policy (which still stages `default-src 'self'` and
    // `style-src`) never disagree or emit false-positive reports.
    const fontSrcDirective =
      "font-src 'self' https://fonts.gstatic.com https://commander.smarter.poker data:";
    // Meta Pixel falls back to image beacons on both www.facebook.com/tr and
    // connect.facebook.net (30 live report-only hits on 2026-12-12).
    // Facebook sign-in photos: the session carries Meta's own URL, which every
    // avatar fallback draws until (and unless) ensure-profile has mirrored it.
    // platform-lookaside answers with a redirect to a regional *.fbcdn.net host
    // and CSP checks both, so both are listed (253 enforced blocks,
    // 2026-12-19 to 12-22). Here and not in imageHosts.js: those URLs expire,
    // so the venue-photo guard must keep refusing them.
    const imgSrcPolicyDirective =
      `${imgSrcDirective()} https://www.facebook.com https://connect.facebook.net https://platform-lookaside.fbsbx.com https://*.fbcdn.net https://alb.reddit.com`;
    // Connections: Supabase, Giphy, LiveKit, platform subdomains, PostHog,
    // Meta/Reddit pixels, HIBP k-anonymity password breach check on /auth/signup
    // (api.pwnedpasswords.com), Esri ArcGIS venue map basemap tiles
    // (server.arcgisonline.com), Club Commander Desktop's origin-locked local
    // companion print bridge (strictly IPv4 loopback http://127.0.0.1:18100,
    // single fixed port, no bare http: or LAN CIDR), and Club Arena table
    // blob:/data: fetches. Google One Tap's client calls back to
    // accounts.google.com/gsi/ (status and the FedCM config), so allowing the
    // script alone leaves the prompt dead: 564 enforced blocks from
    // 2026-12-21 15:23 UTC. Path-scoped to /gsi/ here, in frame-src and in
    // style-src, as Google's CSP guide lists them.
    const connectSrcDirective =
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.giphy.com https://*.livekit.cloud wss://*.livekit.cloud https://smarter.poker https://*.smarter.poker wss://*.smarter.poker https://us.i.posthog.com https://www.facebook.com https://connect.facebook.net https://pixel-config.reddit.com https://ads.reddit.com https://www.redditstatic.com https://alb.reddit.com https://api.pwnedpasswords.com https://server.arcgisonline.com http://127.0.0.1:18100 https://accounts.google.com/gsi/ data: blob:";
    const mediaSrcDirective = (() => {
      const cdnOrigin = getStorageCdnOrigin();
      const base = cdnOrigin
        ? `media-src 'self' blob: data: https://*.supabase.co ${cdnOrigin}`
        : "media-src 'self' blob: data: https://*.supabase.co";
      return `${base} https://commander.smarter.poker`;
    })();
    const workerSrcDirective = "worker-src 'self' blob:";
    // Frames: self + YouTube embeds + Meta Pixel hidden POST-fallback iframe
    // (9 live report-only hits on 2026-12-12).
    // The list is src/lib/security/frameHosts.js, which the Micro Tasks launch reads too.
    const frameSrcDirective = framePolicy();
    // Form submissions: self only, plus Meta Pixel's exact /tr beacon endpoint.
    // Verified in fbevents.js (2026-12-12): for payloads over ~2 KB, Meta Pixel
    // constructs a hidden <form method="post" action="https://www.facebook.com/tr/">
    // targeting a hidden iframe (10 live enforced blocks overnight). Path-scoping
    // strictly to /tr and /tr/ prevents arbitrary off-origin form exfiltration
    // while keeping Meta attribution working without noisy CSP violations.
    const formActionDirective =
      "form-action 'self' https://www.facebook.com/tr https://www.facebook.com/tr/";

    const csp = [
      "default-src 'self'",
      // Scripts: self + OneSignal SDK + Google Maps + jsDelivr + unpkg (Leaflet/jsQR)
      // OneSignal removed from this policy 2026-08-29, with the last loader
      // that needed it (Club Arena's index.html injected the v16 SDK on every
      // session until that day, ten days after the vendor was retired). Three
      // allowances that would otherwise have been carried into an enforced
      // policy for a script nothing loads.
      // https://commander.smarter.poker is OUR OWN app, rewritten onto this
      // origin by vercel.json (/commander/:path* and /api/commander/:path*).
      // Its Next build sets an absolute assetPrefix, because without one the
      // proxied HTML asks THIS origin for Commander's chunks and every one
      // 404s. So the page legitimately loads nine cross-origin scripts and a
      // stylesheet, 'self' never matches a subdomain, and script-src had no
      // wildcard: measured live, /commander/login reported 13 violations per
      // load. The exact host, not https://*.smarter.poker, because a wildcard
      // in script-src would authorise execution from every subdomain we own.
      // script-src and script-src-attr graduated to the ENFORCED header below
      // (2026-12-10). See enforcedCsp. script-src is STILL written here too,
      // with the identical value, and that is not a leftover: this header
      // carries default-src 'self', and a fetch directive a policy omits
      // falls back to its default-src. Without this line the REPORT-ONLY
      // policy judged every script by default-src 'self' and reported each
      // hashed inline script and every listed host on every page load (four
      // POSTs to /api/security/csp-report per /admin load, which failed
      // e2e/025-horses-console-phase9.spec.ts "no automatic production
      // mutations" on 2026-12-11). Both policies must agree on scripts, so
      // they share one constant. script-src-attr is not repeated: here it
      // falls back to this script-src, which already refuses inline handlers.
      // __tests__/the-injection-directives-stay-enforced.law.test.mjs.
      scriptSrcDirective,
      // Styles: self + inline + Google Fonts (stays Report-Only while 'unsafe-inline' remains)
      // unpkg.com and cdn.jsdelivr.net left 2026-12-11: Leaflet's stylesheet
      // is self-hosted (public/vendor/leaflet). Google Fonts stays for Club
      // Commander's proxied pages (dashboard, tablet) and public/training-ui.
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://commander.smarter.poker https://accounts.google.com/gsi/style",
      // Fonts, images, connections, media, workers, frames, form-action:
      // shared with enforcedCsp below so Report-Only stays aligned.
      fontSrcDirective,
      imgSrcPolicyDirective,
      connectSrcDirective,
      mediaSrcDirective,
      workerSrcDirective,
      frameSrcDirective,
      // [Phase 6.1.14] frame-ancestors 'self' — CSP equivalent of X-Frame-Options: SAMEORIGIN.
      // Blocks external origins from embedding smarter.poker in an
      // iframe, while allowing our own site to use iframes for internal modals.
      // Prevents clickjacking of the login + check-in + diamond-transfer UIs.
      "frame-ancestors 'self'",
      // Object (Flash etc): none
      "object-src 'none'",
      // Base URI: self only (prevent base tag injection)
      "base-uri 'self'",
      formActionDirective,
      // NOTE: upgrade-insecure-requests deliberately does NOT live here. See
      // the enforced header below — inside a Report-Only policy the browser
      // ignores it and says so, on every single page load.
    ].join('; ');

    // ─── THE DIRECTIVES THAT ARE ENFORCED (2026-09-11) ──────────────────────
    //
    // The comment at the top of this block has said since Phase 6.1.14 that
    // the policy graduates to enforcing "once violations have been monitored
    // and confirmed zero". For most of that time nothing monitored it: the
    // policy above carried no reporting directive at all, so a violation wrote
    // one line to one browser console and was forgotten, and a missing network
    // allowance could go unnoticed. The `report-uri` added on 2026-09-30 is
    // what closed that, and the first thing it will quantify is venue
    // photography, which trips img-src on every venue surface today.
    //
    // Club Arena's tests/e2e/production-csp-violations.spec.ts now collects
    // `securitypolicyviolation` events (they fire for a report-only policy too,
    // with disposition "report") across five arena routes and three Hub routes
    // on every post-deploy run. Signed in against production on 2026-09-11 it
    // reported ZERO violations. That is the evidence this block has been
    // waiting for, and it now arrives after every publish rather than once.
    //
    // Even so, this does NOT flip the whole policy. Eight routes are not the
    // whole Hub, and the directives that say WHERE A RESOURCE MAY COME FROM -
    // script-src, style-src, connect-src, img-src, font-src, media-src,
    // frame-src, worker-src - break a page the moment one is wrong. They stay
    // report-only until the sweep has watched them for a while.
    //
    // img-src GRADUATES HERE, and this is the evidence, measured 2026-09-30.
    //
    // It was the last loading directive still reporting, and it reported for
    // exactly one reason: venue and news photography was fetched from other
    // people's servers. Both are now fetched from ours, so an image request
    // never names a remote host.
    //
    // Venue art: 192 of 478 venues carried a third-party URL across 104 hosts.
    // Every one of those venues already had a mirrored logo_url that nothing
    // read. The readers prefer the mirror now and safeImageUrl drops anything
    // it cannot serve, so a gap in the data is a missing picture rather than a
    // blocked request. Swept anonymously across 34 routes INCLUDING nine venue
    // pages chosen because they still carry a third-party profile_photo_url:
    // zero violations.
    //
    // News thumbnails: five publisher CDNs, 225 violations on a single load of
    // /hub/news. A sixth publisher, cardplayer.com, fired none, because that
    // one host was already routed through /api/proxy. Every thumbnail takes
    // that route now. Verified live after deploy: 225 to ZERO, with 30 of 30
    // proxied pictures loading and no broken requests, so the pictures are
    // still there.
    //
    // Two hosts the list simply never named were fixed first: i.ytimg.com,
    // where YouTube actually serves thumbnails, and commander.smarter.poker,
    // our own app rewritten onto this origin (13 violations a load, now zero).
    //
    // WHAT BREAKS IF THIS IS WRONG, and how you would know: an image from a
    // host not on IMAGE_SOURCES stops loading and the page shows whatever
    // fallback that component already draws. report-uri stays on this header,
    // so a mistake reports itself rather than hiding. Revert is this one line.
    //
    // STILL UNPROVEN, stated rather than buried: every sweep was anonymous.
    // Signed-in surfaces were never loaded. The avatars they draw go through
    // PokerIdentityMark, LogoHolder, DeepRouteSignalDeck or an explicit
    // safeImageUrl call, all guarded, but that is an argument from the code
    // and not a measurement.
    //
    // What graduates here is the other kind: the four directives that govern
    // INJECTION rather than loading. None of them names a resource this site
    // fetches, so none of them can break a page by being slightly incomplete,
    // and each was checked against the source before being moved:
    //
    //   object-src 'none'       no <object> or <embed> exists in src, pages or
    //                           public. (The `Promise<object>` hits are JSDoc.)
    //   base-uri 'self'         no <base> tag exists either - except the one
    //                           pages/api/proxy.js injects on line ~452, and
    //                           that endpoint sets its OWN enforced
    //                           Content-Security-Policy with `base-uri https:`,
    //                           which REPLACES this header rather than adding
    //                           to it. Measured live: /api/proxy returns only
    //                           the proxy's policy, not this one. __tests__/
    //                           the-proxy-keeps-its-own-policy.test.js pins
    //                           that, because if it ever stops being true this
    //                           directive breaks the reader.
    //   form-action 'self'      no form anywhere posts off-origin, and the
    //                           proxy rewrites every proxied form action to
    //                           /api/proxy?url=... which is same-origin.
    //   frame-ancestors 'self'  already enforced, by X-Frame-Options:
    //                           SAMEORIGIN three headers up. This is the modern
    //                           spelling of a restriction the site has had all
    //                           along, so it changes nothing at all.
    //
    // upgrade-insecure-requests stays Vercel-only for the reason given below:
    // `next start` serves HTTP locally and WebKit upgrades every same-origin
    // chunk, leaving the page blank. The four above are unaffected by scheme,
    // so they apply everywhere and localhost is protected too.
    // img-src WAS enforced here on 2026-09-30 and is BACK IN REPORT-ONLY.
    //
    // It went in on a 34-route sweep that reported zero violations, and the
    // commit said plainly that every route in it was loaded signed out and
    // that signed-in surfaces were an argument from the code rather than a
    // measurement. That gap is exactly where the breakage was:
    //
    //   16 rows in profiles.avatar_url are lh3.googleusercontent.com, from
    //   Google sign-in, written by the OAuth callback. Those people's photos
    //   were blocked. 19 more reach the same URL through session metadata.
    //
    //   187 of the 187 social posts that carry a link_image were blocked.
    //   Every link preview in the feed, saved posts, profile feeds, the
    //   composer and messenger renders a publisher's own image raw.
    //
    //   The bankroll venue picker loads Leaflet's marker pins from
    //   unpkg.com, which style-src allows and img-src does not, so the pin
    //   silently disappeared.
    //
    // None of that is reachable without signing in, which is why a sweep
    // that never signed in reported zero. The directive goes back only when
    // the signed-in surface is guarded AND measured, not before.
    //
    // script-src AND script-src-attr GRADUATE HERE (2026-12-10, W3-C).
    //
    // They are the directives that stop injected script, which is the reason
    // a CSP exists, and they were report-only behind 'unsafe-inline'
    // 'unsafe-eval' for the whole life of this policy. What was checked before
    // moving them, so the next agent can re-check rather than trust:
    //
    //   inline scripts   every executable inline <script> _document renders is
    //                    a constant in src/lib/security/inlineScripts.js and is
    //                    listed by hash; no page, component or public/*.html
    //                    renders another (law test 3 of
    //                    inline-scripts-are-hashed-not-unsafe-inline). Club
    //                    Arena's two (prerendered landing swap, offline page)
    //                    are listed by hash at the top of this file and pinned
    //                    by the same hashes in that repo.
    //   inline handlers  no onerror=/onclick=/onload= attribute is written by
    //                    any source file, HTML string or public page (the Poker
    //                    Near Me map markers, the offline page, the newsletter
    //                    label print window and the dev HMR banner were the
    //                    last; __tests__/no-inline-event-handler-attributes
    //                    .law.test.mjs keeps it that way). Club Arena and Club
    //                    Commander, served here through rewrites, removed
    //                    theirs in their own repos.
    //   third parties    'strict-dynamic' is NOT used: it needs a nonce or hash
    //                    on every <script src> Next emits, a nonce needs every
    //                    page rendered per request, and this site is static/ISR.
    //                    Instead every loader's host is listed: One Tap
    //                    (accounts.google.com/gsi/client), Meta pixel
    //                    (connect.facebook.net, which serves its own config
    //                    scripts), Reddit pixel (www.redditstatic.com), PostHog
    //                    (us.i.posthog.com/static/array.js -> us-assets), OCR
    //                    (cdn.jsdelivr.net), Leaflet (unpkg.com), YouTube.
    //                    The Google Maps JavaScript API is not loaded by any
    //                    page (GoogleMapPicker has no importer; every map is
    //                    Leaflet), so its own guide's 'unsafe-eval' does not
    //                    apply. The report-only policy carried this same host
    //                    list's predecessor for 23h on 2026-12-10 and the only
    //                    script-src-elem report was https://vercel.live (the
    //                    Vercel toolbar for team members, deliberately not
    //                    allowed).
    //
    // NOT MEASURED, stated: eval inside a third-party or bundled library on a
    // signed-in surface. 'unsafe-eval' was allowed until this change, so no
    // report could have named it. report-uri stays on this header, so a
    // refusal reports itself; reverting is moving these two lines back.
    // __tests__/inline-scripts-are-hashed-not-unsafe-inline.law.test.mjs.
    // connect-src, img-src, frame-src, media-src, and font-src GRADUATE HERE
    // (2026-12-12, Wave 3). Every 2026-09-30 signed-in img-src gap is resolved
    // (lh3.googleusercontent.com in imageHosts.js, ArticleCard link_image via
    // newsImageUrl, self-hosted Leaflet under public/vendor/leaflet), and every
    // legitimate origin observed in overnight live production
    // `csp_violation_shapes` has been reconciled above. style-src remains in
    // Report-Only while 'unsafe-inline' is still required for styled-jsx/inline
    // styles. report-uri stays on both headers so any unforeseen miss surfaces
    // immediately in production telemetry.
    const enforcedCsp = [
      scriptSrcDirective,
      "script-src-attr 'none'",
      connectSrcDirective,
      imgSrcPolicyDirective,
      frameSrcDirective,
      mediaSrcDirective,
      fontSrcDirective,
      // Workers. With no worker-src here, a worker falls back to the ENFORCED
      // script-src, which has no blob:, so the OCR scanner's blob worker
      // (tesseract) would be refused. Same value as the report-only policy.
      workerSrcDirective,
      "object-src 'none'",
      "base-uri 'self'",
      formActionDirective,
      "frame-ancestors 'self'",
      ...(process.env.VERCEL ? ['upgrade-insecure-requests'] : []),
      reportingDirectives,
    ].join('; ');

    return [
      {
        source: '/((?!embed(?:/|$)).*)',
        headers: [
          // [Phase 6.1.14] X-Frame-Options: belt-and-braces clickjacking defense.
          // CSP `frame-ancestors 'self'` is the modern equivalent (see csp below)
          // but XFO is still honored by legacy browsers and some embedded webviews.
          // Scoped off `/embed/*` so embeddable widgets honor CSP frame-ancestors.
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
        ],
      },
      {
        source: '/(.*)',
        headers: [
          // [Phase 6.1.14] HSTS — force HTTPS for 2 years + subdomains + preload
          // list eligibility. Vercel already redirects http→https at the edge, but
          // this header tells the browser to refuse http:// entirely for subsequent
          // visits and propagate the policy to every *.smarter.poker host. The
          // `preload` directive lets us submit to hstspreload.org so fresh browsers
          // never make a plaintext request to us in their entire lifetime.
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          // [Phase 6.1.14] Block MIME sniffing — stops browsers from interpreting
          // a user-uploaded text file as HTML/JS. Critical because we accept avatars,
          // chat attachments, and venue photos to Supabase storage.
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          // [Phase 6.1.14] Referrer-Policy — don't leak full URLs (which may
          // include query params like ?session_token=...) to third parties.
          // strict-origin-when-cross-origin sends full path to same-origin,
          // origin-only to cross-origin, nothing on HTTPS→HTTP downgrade.
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          // [Phase 6.1.14] Optional perf/privacy headers.
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on',
          },
          // [Wave 3, 2026-12-12] Browser Isolation Headers (COOP & CORP).
          // same-origin-allow-popups preserves Google/Facebook OAuth popups
          // while severing cross-origin opener references (tab-napping /
          // Spectre-adjacent process isolation). Cross-Origin-Resource-Policy:
          // same-site prevents third-party sites from hotlinking or reading
          // private subresources in no-cors mode; intentionally public embed,
          // SDK, OG-card, badge, and open-data endpoints override to
          // cross-origin below.
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin-allow-popups',
          },
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'same-site',
          },
          // Permissions-Policy lists only features browsers still recognise.
          // bluetooth, ambient-light-sensor, browsing-topics and interest-cohort
          // were removed because current browsers report them as unrecognised.
          {
            key: 'Permissions-Policy',
            value: [
              'geolocation=(self)',
              'microphone=(self)',
              'camera=(self)',
              'display-capture=(self)',
              'payment=()',
              'usb=()',
              'serial=()',
              'midi=()',
              'magnetometer=()',
              'gyroscope=()',
              'accelerometer=()',
              // YouTube embeds require autoplay, fullscreen, and PiP to function.
              // Without these origin allowances, Reels/Video Library won't play.
              'autoplay=(self "https://www.youtube-nocookie.com" "https://www.youtube.com")',
              'fullscreen=(self "https://www.youtube-nocookie.com" "https://www.youtube.com")',
              'picture-in-picture=(self "https://www.youtube-nocookie.com" "https://www.youtube.com")',
            ].join(', '),
          },
          {
            // Report-Only: logs violations without blocking — safe to enable immediately.
            // Monitor browser console for violations, then graduate to
            // Content-Security-Policy once the violation list is clean.
            key: 'Content-Security-Policy-Report-Only',
            value: `${csp}; ${reportingDirectives}`,
          },
          {
            /**
             * Dan 2026-08-20: upgrade-insecure-requests used to sit inside the
             * Report-Only policy above, where it did NOTHING. The spec says the
             * directive is ignored in report-only mode, and Chrome announces
             * that on every page load:
             *
             *   "The Content Security Policy directive
             *    'upgrade-insecure-requests' is ignored when delivered in a
             *    report-only policy."
             *
             * So the one directive in that policy meant to CHANGE behaviour was
             * the one directive guaranteed not to, while adding a console error
             * to every route (it was also tripping the E2E console-error specs).
             *
             * Delivered on its own enforced header it actually applies.
             *
             * 2026-09-11: this header is no longer Vercel-only and no longer
             * carries one directive. It carries the four injection directives
             * that graduated out of the report-only policy - see the comment on
             * enforcedCsp above for what each one was checked against. Only
             * upgrade-insecure-requests is still conditional on Vercel, inside
             * that list, for the reason below.
             *
             * Vercel-only for THAT directive is intentional. `next start` serves
             * HTTP locally; WebKit correctly applies it there and upgrades every
             * same-origin chunk to HTTPS, leaving the page blank and making a
             * real Safari CI pass impossible. Vercel always serves HTTPS, so
             * production keeps it while localhost remains a faithful runnable
             * test target. The other four are scheme-independent, so localhost
             * is protected by them too.
             */
            key: 'Content-Security-Policy',
            value: enforcedCsp,
          },
        ],
      },
      // ─── PAGES NAME THEIR OWN ORIGIN, NOT `*` (2026-12-10) ──────────────────
      // OWASP ZAP (medium, "Cross-Domain Misconfiguration") found pages
      // answering `Access-Control-Allow-Origin: *`. Nothing in this repo writes
      // that on a page: it is the platform's default for static and
      // prerendered responses. A page is read by its own origin and never by a
      // script elsewhere, so every non-API, non-build-asset path now states
      // this origin instead, which replaces the default. API routes keep their
      // own answer (src/lib/cors.js allowlists the private ones; the public
      // data endpoints that third parties read keep `*` without credentials,
      // pinned by __tests__/cors-wildcards-are-public-and-credential-free.law.test.mjs),
      // and /_next/* build assets are untouched.
      {
        source: '/((?!api/|_next/).*)',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: 'https://smarter.poker' },
        ],
      },
      // Club Commander routes rewritten onto smarter.poker/commander/* require
      // Web Serial and WebUSB for front-desk hardware ID scanners (E-Seek M280v2,
      // TokenWorks, USB-COM readers) and payment hardware. Keep usb=() / serial=()
      // disabled on all other World Hub routes.
      {
        source: '/commander',
        headers: [
          {
            key: 'Permissions-Policy',
            value: [
              'geolocation=(self)',
              'microphone=(self)',
              'camera=(self)',
              'display-capture=(self)',
              'payment=(self)',
              'usb=(self)',
              'serial=(self)',
              'midi=()',
              'magnetometer=()',
              'gyroscope=()',
              'accelerometer=()',
              'autoplay=(self "https://www.youtube-nocookie.com" "https://www.youtube.com")',
              'fullscreen=(self "https://www.youtube-nocookie.com" "https://www.youtube.com")',
              'picture-in-picture=(self "https://www.youtube-nocookie.com" "https://www.youtube.com")',
            ].join(', '),
          },
        ],
      },
      {
        source: '/commander/:path*',
        headers: [
          {
            key: 'Permissions-Policy',
            value: [
              'geolocation=(self)',
              'microphone=(self)',
              'camera=(self)',
              'display-capture=(self)',
              'payment=(self)',
              'usb=(self)',
              'serial=(self)',
              'midi=()',
              'magnetometer=()',
              'gyroscope=()',
              'accelerometer=()',
              'autoplay=(self "https://www.youtube-nocookie.com" "https://www.youtube.com")',
              'fullscreen=(self "https://www.youtube-nocookie.com" "https://www.youtube.com")',
              'picture-in-picture=(self "https://www.youtube-nocookie.com" "https://www.youtube.com")',
            ].join(', '),
          },
        ],
      },
      // ─── CLUB ARENA CACHE POLICY (perf pass 2026-08-22) ─────────────────────
      //
      // ⚠ READ BEFORE EDITING ANYTHING BELOW: for `/hub/**`, THESE RULES DO
      // NOT DECIDE WHAT PRODUCTION SENDS. vercel.json carries its own
      // overlapping `/hub/...` header rules and wins. Measured live on
      // 2026-08-23:
      //
      //   /hub/club-arena/images/tiles/cashier-v8.jpg
      //       served  stale-while-revalidate=86400   (vercel.json)
      //       here we ask for                 604800  ← ignored
      //   /hub/club-arena/sw-bus.js
      //       served  no-cache, no-store, must-revalidate  (vercel.json's
      //               blanket /hub/ rule)
      //       here we ask for  no-cache, must-revalidate   ← ignored
      //
      // This cost a whole change: PR #662 added an immutable rule here for
      // the content-hashed fonts stylesheet, merged green, and production
      // kept serving no-store — because vercel.json's blanket `/hub/(...)`
      // rule excludes assets|images|videos|cards|sounds|club-logos but not
      // fonts/. The working fix (#670) had to go in vercel.json instead.
      //
      // So: edit the matching rule in **vercel.json**, and always confirm
      // with `curl -sI` against production rather than trusting a green
      // deploy. These entries are kept because they are correct in intent
      // and are the fallback if the vercel.json rules are ever removed.
      //
      // Vercel serves public/ files with `max-age=0, must-revalidate` by
      // default, so every Club Arena page load was re-validating ~500 hashed
      // bundle files + 60MB of media — dozens of round-trips per visit, the
      // single biggest cause of the slow loads. The bundle filenames carry a
      // content hash (assets/[name]-[hash]-v6.*), so they are immutable by
      // construction: cache them for a year. A new deploy changes the hashes
      // in index.html (which stays must-revalidate), so users always pick up
      // new code on the next navigation.
      // Next.js content-hashes ALL files under /_next/static/ at build time
      // (the build ID is part of the path), so they are safe to cache for 1 year.
      // Without this, Vercel serves them with max-age=0, must-revalidate, forcing
      // a round-trip revalidation on EVERY page navigation — the root cause of
      // slow /hub/news, /hub/friends, /hub/leaderboards etc. clicks.
      // NOTE: The matching rule in vercel.json takes precedence. This entry is a
      // fallback in case vercel.json rules are ever removed.
      {
        source: '/_next/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      // Club Arena assets are external rewrites. Their origin owns caching:
      // successful hashed files are immutable, while errors are no-store.
      // A status-blind override here or in vercel.json also marks proxy 502s
      // immutable, poisoning WebKit's module cache across recovery reloads.
      // Club Arena media (cards, tiles, icons, logos, videos): stable URLs,
      // art changes rarely. 30 days fresh + a week of stale-while-revalidate
      // means repeat visits render cards and the lobby from disk instantly.
      {
        source: '/hub/club-arena/:dir(cards|images|game-card-icons|club-logos|videos)/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=2592000, stale-while-revalidate=604800',
          },
        ],
      },
      // Apex /cards/ (hub game-card art + the legacy replay card set) gets the
      // same media policy.
      {
        source: '/cards/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=2592000, stale-while-revalidate=604800',
          },
        ],
      },
      // Club Arena self-hosted fonts stylesheet. The build content-hashes it
      // (fonts-<hash>.css, club-arena scripts/self-host-fonts.mjs), so it is
      // immutable like the hashed assets above. Scoped to the fonts-* name
      // ON PURPOSE: the legacy un-hashed fonts.css must keep revalidating,
      // because shells the service worker cached before the hash change
      // still reference it and its content changes per deploy. The woff2
      // files themselves are already immutable via vercel.json.
      {
        source: '/hub/club-arena/fonts/:file(fonts\\-.*\\.css)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      // The Club Arena service worker script must ALWAYS revalidate — a stale
      // SW script would pin an old cache policy on players' devices.
      {
        source: '/hub/club-arena/sw-bus.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, must-revalidate',
          },
        ],
      },
      // Club Arena release provenance must never be cached stale when Next
      // headers serve as fallback alongside vercel.json.
      {
        source: '/hub/club-arena/build-info.json',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
          },
        ],
      },
      // [In-App Article Reader] The proxy API serves external pages inside an
      // iframe on smarter.poker. We must allow same-origin framing for this
      // route only — overrides the global X-Frame-Options: DENY to SAMEORIGIN.
      {
        source: '/api/proxy',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
        ],
      },
      // [Phase 6.1.14] Extra-strict headers for the jurisdiction-blocked inert
      // page — no scripts needed, no framing, no referrer leakage. This is the
      // only page served to geo-blocked users, so it pays to harden it further
      // than the app-wide baseline.
      {
        source: '/jurisdiction-blocked',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate, proxy-revalidate',
          },
        ],
      },
      // Auth routes must never be indexed even if discovered via query-parameter redirect links.
      {
        source: '/auth/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      // Club Commander member invite links carry private tokens and must never be indexed.
      {
        source: '/club-invite/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      // Club Commander member pass tokens, QR registration pre-fill links,
      // counter iPad companion displays, and Apple/Google Wallet pass endpoints
      // carry private member/venue context and must never be indexed.
      {
        source: '/commander/pass/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/commander/prefill',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/commander/desk-display',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/commander/clock-setup',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/commander/displays/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/commander/td/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/commander/tournaments/:id/phone',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/commander/tournaments/:id/clock-display',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/api/commander/public/member-pass-wallet',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      // [AEO Phases 35 & 48] Explicit AI Snippet & Content-Negotiation Headers
      // Guarantees max-snippet:-1, max-image-preview:large, max-video-preview:-1
      // and Vary: Accept across all public AEO content and Markdown endpoints.
      {
        source: '/:path(learn|learn/.*|guides|guides/.*|glossary|glossary/.*|compare|compare/.*|features|features/.*|research|research/.*|rules|rules/.*|games|games/.*|poker-rooms|poker-rooms/guides|poker-rooms/guides/.*|poker-rooms/states|poker-rooms/states/.*|poker-rooms/international|poker-rooms/international/.*|poker-rooms/corridors|poker-rooms/corridors/.*|poker-rooms/by-game|poker-rooms/by-game/.*|poker-rooms/security-and-disputes-guide|poker-rooms/seasonal-calendar|poker-rooms/comps-and-tipping-guide|poker-rooms/first-time-guide|poker-series/guides|poker-series/guides/.*|tools|tools/.*|authors|authors/.*|facts|press|search|about|verification-methodology|editorial-standards|freerolls)',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
          },
          {
            key: 'Vary',
            value: 'Accept',
          },
        ],
      },
      // Raw Markdown (.md) AI-ingestion mirrors remain 200 OK for LLM crawlers
      // (ChatGPT, Claude, Perplexity) while signaling Googlebot to keep Web Search
      // indexation focused on the canonical HTML pages rather than .md mirrors.
      {
        source: '/:path*.md',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, follow',
          },
        ],
      },
      // [GEO / AI Agent Link Discovery Headers] Advertises /llms.txt, /.well-known/mcp.json,
      // and /.well-known/ai-facts.json via RFC 8288 HTTP Link headers site-wide across all
      // public surfaces (homepage, Hub, tools, learn, research, poker rooms, compare,
      // features, glossary, rules, games, poker-series, authors, about, facts, press, freerolls).
      {
        source: '/:surface(tools|learn|research|poker-rooms|hub|compare|features|glossary|rules|games|poker-series|authors)/:path*',
        headers: [
          {
            key: 'Link',
            value: '</llms.txt>; rel="llms-txt", </.well-known/mcp.json>; rel="service-desc", </.well-known/ai-facts.json>; rel="describedby"',
          },
        ],
      },
      {
        source: '/:surface(tools|learn|research|hub|compare|features|glossary|rules|games|authors|about|facts|press|freerolls)',
        headers: [
          {
            key: 'Link',
            value: '</llms.txt>; rel="llms-txt", </.well-known/mcp.json>; rel="service-desc", </.well-known/ai-facts.json>; rel="describedby"',
          },
        ],
      },
      {
        source: '/',
        headers: [
          {
            key: 'Link',
            value: '</llms.txt>; rel="llms-txt", </.well-known/mcp.json>; rel="service-desc", </.well-known/ai-facts.json>; rel="describedby"',
          },
        ],
      },
      {
        source: '/search',
        headers: [
          {
            key: 'Link',
            value: '</llms.txt>; rel="llms-txt", </.well-known/mcp.json>; rel="service-desc", </.well-known/ai-facts.json>; rel="describedby"',
          },
        ],
      },
      {
        source: '/.well-known/:file(mcp-registry.json|mcp.json|ai-plugin.json|ai-facts.json|agent.json)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400',
          },
        ],
      },
      {
        source: '/:file(manifest.json|opensearch.xml|llms.txt|llms-full.txt)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
          },
        ],
      },
      // Edge cache high-traffic public directory hubs for faster TTFB and Googlebot crawl efficiency
      {
        source: '/hub/video-library',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
          },
        ],
      },
      {
        source: '/hub/poker-near-me/lobby',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
          },
        ],
      },
      // Edge cache public Training routes and 107 GTO drill landers for faster TTFB and crawl efficiency
      ...[
        '/hub/training/solutions',
        '/hub/training/multi-table',
        '/hub/training/pvp-lobby',
        '/hub/training/weakness-scanner',
        '/hub/training/tournament-prep',
        '/hub/training/range-builder',
        '/hub/training/coach-mode',
        '/hub/training/hand-history-upload',
        '/hub/training/custom-solve',
        '/hub/training/daily-challenge',
        '/hub/training/gto-preloader',
        '/hub/training/gto-vs-exploitative',
        '/hub/training/drills/:gameId',
        '/hub/personal-assistant/leaks',
      ].map((source) => ({
        source,
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
          },
        ],
      })),
      // [Webmaster Calculator Embeds] Public poker calculators under /tools/*
      // are designed to be embedded via <iframe> on external blogs, forums,
      // cardroom websites, and educational portals (see /tools/embeds).
      // Allow cross-origin framing via frame-ancestors 'self' https: http: on
      // /tools/* while preserving object-src 'none', base-uri 'self', and
      // form-action 'self'. Per W3C CSP3 §6.2.2.1, browsers ignore
      // X-Frame-Options when Content-Security-Policy includes frame-ancestors.
      {
        source: '/tools/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: enforcedCsp.replace("frame-ancestors 'self'", "frame-ancestors 'self' https: http:"),
          },
          {
            key: 'Content-Security-Policy-Report-Only',
            value: `${csp.replace("frame-ancestors 'self'", "frame-ancestors 'self' https: http:")}; ${reportingDirectives}`,
          },
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'cross-origin',
          },
        ],
      },
      // Embeddable Poker Near Me venue widgets (/embed/poker-venue/[slug]) allow
      // cross-origin iframe framing while retaining hardened CSP directives.
      {
        source: '/embed/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: enforcedCsp.replace("frame-ancestors 'self'", "frame-ancestors 'self' https: http:"),
          },
          {
            key: 'Content-Security-Policy-Report-Only',
            value: `${csp.replace("frame-ancestors 'self'", "frame-ancestors 'self' https: http:")}; ${reportingDirectives}`,
          },
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'cross-origin',
          },
          {
            key: 'X-Robots-Tag',
            value: 'noindex, follow',
          },
        ],
      },
      // Public cross-origin embeddable assets, OG social cards, SEO badges/QR
      // images, newsletter email images, and public open-data APIs explicitly
      // opt into Cross-Origin-Resource-Policy: cross-origin so third-party
      // websites, social unfurlers, and email clients can load them cleanly.
      {
        source: '/embed-sdk.js',
        headers: [
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'cross-origin',
          },
        ],
      },
      {
        source: '/api/og/:path*',
        headers: [
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'cross-origin',
          },
        ],
      },
      {
        source: '/api/seo/:path*',
        headers: [
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'cross-origin',
          },
        ],
      },
      {
        source: '/images/email/:path*',
        headers: [
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'cross-origin',
          },
        ],
      },
      {
        source: '/api/news/email-image',
        headers: [
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'cross-origin',
          },
        ],
      },
      {
        source: '/api/:publicApi(ai|datasets|feeds|mcp|stream)/:path*',
        headers: [
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'cross-origin',
          },
        ],
      },
      {
        source: '/images/og-card.jpg',
        headers: [
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'cross-origin',
          },
        ],
      },
      {
        source: '/icons/:path*',
        headers: [
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'cross-origin',
          },
        ],
      },
      {
        source: '/screenshots/:path*',
        headers: [
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'cross-origin',
          },
        ],
      },
    ];
  },

  // Club Arena pages are served directly from this deployment (no external proxy)
  async redirects() {
    return [
      // Standard RSS alias -> canonical syndication feed
      { source: '/rss.xml', destination: '/feed.xml', permanent: true },
      // Short Home Games table-tent vanity link -> public profile with table_tent attribution
      { source: '/hg/:slug', destination: '/hub/home-games/:slug?utm_source=table_tent', permanent: false },
      // The Stable Admin console moved from /horses to /admin on 2026-12-24 (owner:
      // no smarter.poker address may say horses). Old bookmarks and links already
      // sent in messages keep working; the query string is carried over.
      { source: '/horses/:path*', destination: '/admin/:path*', permanent: true },
      // Chips arrived: a game they can buy, not a lobby where most cost more than they
      // hold (src/lib/firstStops.mjs). A club to join, the email notice and the lobby
      // itself keep their own address.
      {
        source: '/hub/club-arena{/}?',
        has: [{ type: 'query', key: 'welcome', value: 'chips' }],
        missing: ['lobby', 'join', 'emailVerified'].map((key) => ({ type: 'query', key })),
        destination: '/hub/take-a-seat',
        permanent: false,
      },
      // Pages merged into a page that answers the same search, and their .md twins
      ...buildMergedPageRedirects(),
      // Legacy Club Arena "Analyze with Jarvis" links point at /hub/jarvis;
      // route them cleanly into Personal Assistant Leak Finder (preserving query params).
      // `:path*` also matches the bare path, so neither needs a second rule.
      // Vercel refuses a deployment above 2048 routes in total.
      { source: '/hub/jarvis/:path*', destination: '/hub/personal-assistant/leaks', permanent: false },
      // Legacy /hub/sandbox links route cleanly to the Personal Assistant Sandbox boundary.
      { source: '/hub/sandbox/:path*', destination: '/hub/personal-assistant/sandbox', permanent: false },
      // Legacy Club Commander player URLs -> canonical routes (+0 new pages/ files)
      { source: '/hub/commander/lobby/:venueId', destination: '/hub/commander/venues/:venueId', permanent: false },
      { source: '/hub/commander/venue/:id/lobby', destination: '/hub/commander/venues/:id', permanent: false },
      { source: '/hub/commander/tournament/:id', destination: '/hub/commander/tournament-hub?id=:id', permanent: false },
      // My Clubs is the Managed tab of Social Pages. It was a page file until 2026-12-28
      // (issue 1587); saved bookmarks still arrive here.
      { source: '/hub/my-clubs', destination: '/hub/social-pages?tab=managed', permanent: false },
      // The live-table HUD is gone (2026-12-23); its address opens finished-hand review.
      { source: '/hub/poker-brain', destination: '/pokerbrain', permanent: true },
      // Retired Club JAQK page IDs still occur in previously shared posts.
      // Keep those backlinks on the same club's current social identity.
      { source: '/hub/social-pages/:legacy([cC][lL][uU][bB]-?[jJ][aA][qQ][kK])/:path*', destination: '/hub/social-pages/the-felt-society/:path*', permanent: true },
      { source: '/hub/social-media/:legacy([cC][lL][uU][bB]-?[jJ][aA][qQ][kK])/:path*', destination: '/hub/social-pages/the-felt-society/:path*', permanent: true },
      { source: '/hub/social-pages/005cddc8-ecd9-4cd9-aca1-b809609d1239/:path*', destination: '/hub/social-pages/the-felt-society/:path*', permanent: true },
      { source: '/hub/social-media/005cddc8-ecd9-4cd9-aca1-b809609d1239/:path*', destination: '/hub/social-pages/the-felt-society/:path*', permanent: true },
      // DUPLICATE HOST (2026-09-17, discoverability phase 1). The bare Vercel
      // production alias served the whole site with a 200 and no noindex, a
      // full copy of smarter.poker for any crawler that found it. Preview
      // deployments are already behind Vercel SSO with X-Robots-Tag: noindex;
      // this alias is the one that was open. www already 308s to the apex.
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'hub-vanguard.vercel.app' }],
        destination: 'https://smarter.poker/:path*',
        permanent: true,
      },
      // Short-form auth URLs → canonical auth routes
      // Older player and crew share links pointed at the homepage. A referred
      // visitor goes straight to account creation, keeping the original query.
      // Ordinary campaign links still open their own landing experience.
      ...['/', '/start', '/start/signup'].flatMap(source => [
        { key: 'ref', value: '(?:(?!0+$)[0-9]{1,9}|[Kk][Ii][Nn][Gg][Ff][Ii][Ss][Hh]|(?![Rr][Ee][Dd][Dd][Ii][Tt]-)[A-Za-z0-9]{1,16}-[A-Za-z0-9]{1,16})' },
        { key: 'invite', value: '[A-Za-z0-9]{7,8}' },
      ].map(({ key, value }) => ({
        source,
        has: [{ type: 'query', key, value }],
        destination: '/auth/sign' + 'up',
        permanent: false,
      }))),
      { source: '/login', destination: '/auth/login', permanent: true },
      { source: '/auth/sign' + 'in', destination: '/auth/login', permanent: true },
      { source: '/signup', destination: '/auth/sign' + 'up', permanent: true },
      { source: '/register', destination: '/auth/sign' + 'up', permanent: true },
      // Legacy /research/* study slugs crawled in Google Search Console -> canonical published studies
      {
        source: '/research/plo4-plo5-plo6-equity-and-variance-study',
        destination: '/research/pot-limit-omaha-plo4-plo5-plo6-equity-and-variance-study',
        permanent: true,
      },
      {
        source: '/research/live-poker-room-waitlist-and-table-turnover-study',
        destination: '/research/cardroom-waitlist-turnover-and-table-utilization-benchmark',
        permanent: true,
      },
      {
        source: '/research/short-handed-6-max-and-3-bet-mdf-benchmark',
        destination: '/research/gto-vs-population-preflop-and-postflop-leak-study',
        permanent: true,
      },
      {
        source: '/research/mtt-icm-bubble-factor-and-final-table-risk-premium-study',
        destination: '/research/tournament-icm-bubble-factor-and-risk-premium-study',
        permanent: true,
      },
      {
        source: '/research/pko-and-mystery-bounty-chip-equivalence-study',
        destination: '/research/mystery-bounty-vs-pko-ev-and-bounty-power-factor-study',
        permanent: true,
      },
      // Removed YouTube video watch URLs with high GSC organic impressions -> evergreen topic hubs
      {
        source: '/hub/video-library/watch/gy5wNpDc_f4/who-is-the-best-poker-player-of-all-time',
        destination: '/learn/best-poker-players-of-all-time',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/gy5wNpDc_f4',
        destination: '/learn/best-poker-players-of-all-time',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/gW_J_uIbE20/corey-eyring-getting-steamrolled',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/gW_J_uIbE20',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/xxM8Q76ddHI/hungry-horse-s-downfall-was-expected',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/xxM8Q76ddHI',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/u_Yk0kC_4c4/most-ridiculous-fun-hand-of-all-time',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/u_Yk0kC_4c4',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/IGYA_OwBpYY/how-to-play-live-101',
        destination: '/poker-rooms/first-time-guide',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/IGYA_OwBpYY',
        destination: '/poker-rooms/first-time-guide',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/JVVD7d59zuE/ben-vs-gig-em-gage-all-in-for-a-10k-pot',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/JVVD7d59zuE',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/Qz2tz1JkvfI/garrett-adelstein-calls-out-daniel-negreanu',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/Qz2tz1JkvfI',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/7X5iF4ERDcE/can-the-sickest-fool-make-the-sickest-fold',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/7X5iF4ERDcE',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/bWtzp1aDAUk/doni-and-pat-go-heads-up-for-an-11k-pot',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/bWtzp1aDAUk',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/xjqzhy4XgkU/kings-vs-world-champion-in-all-in-pot',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/xjqzhy4XgkU',
        destination: '/hub/video-library',
        permanent: true,
      },
      // Wildcard catch-all redirects for all 10 removed YouTube video IDs so alternate/truncated slugs never 404
      {
        source: '/hub/video-library/watch/gy5wNpDc_f4/:slug*',
        destination: '/learn/best-poker-players-of-all-time',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/gW_J_uIbE20/:slug*',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/xxM8Q76ddHI/:slug*',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/u_Yk0kC_4c4/:slug*',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/IGYA_OwBpYY/:slug*',
        destination: '/poker-rooms/first-time-guide',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/JVVD7d59zuE/:slug*',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/Qz2tz1JkvfI/:slug*',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/7X5iF4ERDcE/:slug*',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/bWtzp1aDAUk/:slug*',
        destination: '/hub/video-library',
        permanent: true,
      },
      {
        source: '/hub/video-library/watch/xjqzhy4XgkU/:slug*',
        destination: '/hub/video-library',
        permanent: true,
      },
      // Additional 61 retired YouTube video watch IDs from GSC Dec 2026 404/4xx reports
      ...[
        '-e0LzDNXE28', '00vZjPwyTeA', '0LsnshkCkSQ', '0b5XUAlkyuc', '1ZhDk_dOCd8',
        '2QpUn-DqNn0', '2fNVhS5ByCQ', '2hO1J1yDiF8', '4crSFFpA8Cc', '7oxoTHzxSD8',
        '92SifNpqI7w', 'AvuPShS-aU0', 'BEDUhsBwidQ', 'C-QUUH-s8aE', 'D-5FNo0Gr50',
        'EOoMCT7w8i4', 'EgYBH95bzcc', 'F8eRxivgaZM', 'H9LK7WvDD9U', 'IijzOOZkxcY',
        'JUmM8LFYiy0', 'Khrwm408MWU', 'KqNW3oglGEU', 'L-IXNyFKbbk', 'Q8WZ15AY7R8',
        'R0boH_NBVBM', 'SCQw4LWfxxo', 'UauXWPGlufk', 'UerGpwN5ikk', 'WPidXmxIr44',
        'WXkPMwMZjgs', 'X2ATJ0P0G6E', 'YA98wr8wxfc', 'aEptR2fifgU', 'anYr45OS5vU',
        'b0zHiXoiVs0', 'bVAQUcttRyI', 'cbOcSP2pK0E', 'dr2uwnzRKP4', 'eRG3g5qovZA',
        'elTqjp5_LuI', 'gMDqx0ue1JM', 'jA3UCgJMpNw', 'kRNfxbSKmf0', 'ncNzAIscuSA',
        'ng-MTMw8uv4', 'niA7P7S_7Fg', 'pO-KXF2pxlk', 'q4QVrSpTiao', 'qKWqnM186I0',
        'r_kNXbCLxWk', 'trLmZbqlhiE', 'uLpuN3c1cIA', 'ux9TpSubTbU', 'vUB2YRXZmNQ',
        'vdKKGrqoyKk', 'wSeftfuN7WI', 'xUcjIQTh0uw', 'y-KtGPUFC2Q', 'yWxmnwLr4UQ',
        'ykc8nMyGFME', 'yl1zW1gO5_Q',
      ].flatMap((id) => [
        { source: `/hub/video-library/watch/${id}`, destination: '/hub/video-library', permanent: true },
        { source: `/hub/video-library/watch/${id}/:slug*`, destination: '/hub/video-library', permanent: true },
      ]),
      // Additional legacy /research/* study slugs crawled in Google Search Console -> canonical published studies
      {
        source: '/research/tournament-blind-structure-pace-and-m-ratio-study',
        destination: '/research/tournament-icm-bubble-factor-and-risk-premium-study',
        permanent: true,
      },
      {
        source: '/research/tournament-blind-structure-pace-and-m-ratio-study.md',
        destination: '/research/tournament-icm-bubble-factor-and-risk-premium-study.md',
        permanent: true,
      },
      {
        source: '/research/us-poker-tax-w2g-and-session-accounting-benchmark',
        destination: '/research/us-poker-player-tax-w2g-reporting-and-session-accounting-benchmark',
        permanent: true,
      },
      {
        source: '/research/us-poker-tax-w2g-and-session-accounting-benchmark.md',
        destination: '/research/us-poker-player-tax-w2g-reporting-and-session-accounting-benchmark.md',
        permanent: true,
      },
      {
        source: '/research/texas-social-poker-club-time-rake-and-membership-study',
        destination: '/research/us-live-poker-room-rake-and-jackpot-benchmark',
        permanent: true,
      },
      {
        source: '/research/texas-social-poker-club-time-rake-and-membership-study.md',
        destination: '/research/us-live-poker-room-rake-and-jackpot-benchmark.md',
        permanent: true,
      },
      // Public MCP directory links use the collection path without a series ID.
      {
        source: '/hub/series',
        destination: '/hub/poker-series',
        permanent: true,
      },
      // Retired GSC 404 series ID -> canonical Poker Series directory
      {
        source: '/hub/series/5001340',
        destination: '/hub/poker-series',
        permanent: true,
      },
      {
        source: '/hub/series/5001340.md',
        destination: '/hub/poker-series.md',
        permanent: true,
      },
      // High-intent vanity & AI-guessed entry URLs -> canonical Academy, Lingo, Felt Lab, Tools, and Rules hubs
      // Older external dataset and chart references still point here.
      {
        source: '/research/open-datasets',
        destination: '/research',
        permanent: true,
      },
      {
        source: '/tools/push-fold-charts',
        destination: '/tools/push-fold-calculator',
        permanent: true,
      },
      {
        source: '/tools/equity-calculator',
        destination: '/tools/poker-odds-calculator',
        permanent: true,
      },
      {
        source: '/tools/odds-calculator',
        destination: '/tools/poker-odds-calculator',
        permanent: true,
      },
      {
        source: '/tools/range-calculator',
        destination: '/tools/preflop-ranges',
        permanent: true,
      },
      {
        source: '/tools/push-fold',
        destination: '/tools/push-fold-calculator',
        permanent: true,
      },
      {
        // These five literal aliases share one permanent redirect and one route slot.
        source: '/:academyAlias(poker-academy|academy|free-poker-course|learn-poker|learn/poker)',
        destination: '/hub/poker-academy',
        permanent: true,
      },
      {
        source: '/learn/texas-holdem',
        destination: '/rules/texas-holdem',
        permanent: true,
      },
      {
        source: '/learn/omaha',
        destination: '/games/pot-limit-omaha',
        permanent: true,
      },
      {
        source: '/learn/pot-limit-omaha',
        destination: '/games/pot-limit-omaha',
        permanent: true,
      },
      {
        source: '/poker-lingo',
        destination: '/hub/poker-academy/lingo',
        permanent: true,
      },
      // Phase 22 high-intent 2027 series & tournament vanity shortcuts
      {
        source: '/2027-poker-series',
        destination: '/poker-series/2027',
        permanent: true,
      },
      {
        source: '/wsop-2027',
        destination: '/poker-series/2027/wsop-2027-schedule',
        permanent: true,
      },
      {
        source: '/wpt-2027',
        destination: '/poker-series/2027/wpt-2027-schedule',
        permanent: true,
      },
      {
        source: '/rungood-2027',
        destination: '/poker-series/2027/rungood-poker-series-2027-schedule',
        permanent: true,
      },
      {
        source: '/mspt-2027',
        destination: '/poker-series/2027/mspt-2027-schedule',
        permanent: true,
      },
      {
        source: '/tournaments',
        destination: '/daily-tournaments',
        permanent: true,
      },
      {
        source: '/poker-dictionary',
        destination: '/hub/poker-academy/lingo',
        permanent: true,
      },
      {
        source: '/felt-lab',
        destination: '/hub/training/academy/felt-lab',
        permanent: true,
      },
      {
        source: '/hub/felt-lab',
        destination: '/hub/training/academy/felt-lab',
        permanent: true,
      },
      {
        source: '/hub/poker-academy/felt-lab',
        destination: '/hub/training/academy/felt-lab',
        permanent: true,
      },
      {
        source: '/hub/poker-academy/courses',
        destination: '/hub/poker-academy',
        permanent: true,
      },
      {
        source: '/hub/poker-academy/curriculum',
        destination: '/hub/poker-academy',
        permanent: true,
      },
      // Legacy club-arena.smarter.poker subdomain root -> canonical World Hub Club Arena
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'club-arena.smarter.poker' }],
        destination: 'https://smarter.poker/hub/club-arena',
        permanent: true,
      },
      // Retired GSC 404 reel deep-link query -> canonical Video Library (distinct path avoids Next.js query-preserving self-redirect loop)
      {
        source: '/hub/reels',
        has: [{ type: 'query', key: 'id', value: '40b386e3-2af2-4f67-aa22-ff7791827b6d' }],
        destination: '/hub/video-library',
        permanent: true,
      },
      // Literal Next.js dynamic route placeholders crawled as URLs -> canonical parent directories
      {
        source: '/learn/board-textures/:p(\\[slug\\]|%5[Bb]slug%5[Dd])',
        destination: '/learn/board-textures',
        permanent: true,
      },
      {
        source: '/poker-rooms/states/:p(\\[state\\]|%5[Bb]state%5[Dd])',
        destination: '/poker-rooms/states',
        permanent: true,
      },
      {
        source: '/hub/poker-near-me/in/:p(\\[state\\]|%5[Bb]state%5[Dd])',
        destination: '/hub/poker-near-me/lobby',
        permanent: true,
      },
      {
        source: '/hub/poker-near-me/in/:s(\\[state\\]|%5[Bb]state%5[Dd])/:c(\\[city\\]|%5[Bb]city%5[Dd])',
        destination: '/hub/poker-near-me/lobby',
        permanent: true,
      },
      {
        source: '/learn/:p(\\[topic\\]|%5[Bb]topic%5[Dd])',
        destination: '/learn',
        permanent: true,
      },
      {
        source: '/compare/:p(\\[slug\\]|%5[Bb]slug%5[Dd])',
        destination: '/compare',
        permanent: true,
      },
      {
        source: '/hub/series/:p(\\[id\\]|%5[Bb]id%5[Dd])',
        destination: '/hub/poker-series',
        permanent: true,
      },
      {
        source: '/hub/tours/:p(\\[code\\]|%5[Bb]code%5[Dd])',
        destination: '/hub/poker-tours',
        permanent: true,
      },
      {
        source: '/hub/venues/:p(\\[id\\]|%5[Bb]id%5[Dd])',
        destination: '/hub/poker-near-me/venues',
        permanent: true,
      },
      {
        source: '/glossary/:p(\\[term\\]|%5[Bb]term%5[Dd])',
        destination: '/glossary',
        permanent: true,
      },
      {
        source: '/hub/training/academy/:p(\\[phaseId\\]|%5[Bb]phaseId%5[Dd])/:c(\\[courseId\\]|%5[Bb]courseId%5[Dd])',
        destination: '/hub/poker-academy',
        permanent: true,
      },
      {
        source: '/rules/:p(\\[slug\\]|%5[Bb]slug%5[Dd])',
        destination: '/rules',
        permanent: true,
      },
      {
        source: '/poker-rooms/guides/:p(\\[city\\]|%5[Bb]city%5[Dd])',
        destination: '/poker-rooms/guides',
        permanent: true,
      },
      {
        source: '/learn/positions/:p(\\[pos\\]|%5[Bb]pos%5[Dd])',
        destination: '/learn/positions',
        permanent: true,
      },
      {
        source: '/hub/news/archive/:p(\\[page\\]|%5[Bb]page%5[Dd])',
        destination: '/hub/news/archive',
        permanent: true,
      },
      {
        source: '/research/plo4-plo5-plo6-equity-and-variance-study.md',
        destination: '/research/pot-limit-omaha-plo4-plo5-plo6-equity-and-variance-study.md',
        permanent: true,
      },
      {
        source: '/research/live-poker-tournament-guarantee-and-overlay-study',
        destination: '/research/daily-poker-tournament-buy-in-and-guarantee-index',
        permanent: true,
      },
      {
        source: '/research/live-poker-tournament-guarantee-and-overlay-study.md',
        destination: '/research/daily-poker-tournament-buy-in-and-guarantee-index.md',
        permanent: true,
      },
      {
        source: '/research/live-cash-game-winrate-variance-and-bankroll-study',
        destination: '/research/live-low-stakes-1-2-and-2-5-nlh-population-tendencies-report',
        permanent: true,
      },
      {
        source: '/research/live-cash-game-winrate-variance-and-bankroll-study.md',
        destination: '/research/live-low-stakes-1-2-and-2-5-nlh-population-tendencies-report.md',
        permanent: true,
      },
      {
        source: '/research/state-by-state-live-poker-legal-and-regulatory-guide',
        destination: '/poker-rooms/states',
        permanent: true,
      },
      {
        source: '/research/state-by-state-live-poker-legal-and-regulatory-guide.md',
        destination: '/poker-rooms/states.md',
        permanent: true,
      },
      // /privacy is a real, server-rendered page since 2026-09-08 (the app
      // stores read the privacy policy URL with a crawler, and the tab inside
      // /terms is client-rendered). Only the legacy alias redirects now.
      { source: '/legal/privacy', destination: '/privacy', permanent: true },
      { source: '/legal/terms', destination: '/terms', permanent: true },
      // Live help → messenger with Jarvis
      { source: '/hub/live-help', destination: '/hub/messenger', permanent: false },
      // Club Arena — /hub/club-arena IS the lobby (the SPA). The native lobby.js was removed.
      { source: '/hub/club-arena/lobby', destination: '/hub/club-arena', permanent: true },
      // Push producers still emit /table/<id>; keep their seat alert click live.
      { source: '/table/:id', destination: '/hub/club-arena/table/:id', permanent: true },
      // Redirect legacy/broken Club Arena sub-route share links to the correct SPA mount point
      // while single-segment /clubs/:slug serves SEO-indexed public live club microsites (pages/clubs/[slug].js).
      { source: '/clubs/:slug/:subpath+', destination: '/hub/club-arena/clubs/:slug/:subpath+', permanent: true },
      { source: '/tournaments/:id*', destination: '/hub/club-arena/tournaments/:id*', permanent: true },
      { source: '/invite/:id*', destination: '/hub/club-arena/invite/:id*', permanent: true },
      { source: '/profile/:id*', destination: '/hub/club-arena/profile/:id*', permanent: true },
      { source: '/replay/:id*', destination: '/hub/club-arena/replay/:id*', permanent: true },
      // Use :id+ (one or more segments) so tokenized /share/hand/<token> Club Arena
      // links keep redirecting while bare /share/hand?view=review reaches pages/share/hand.js.
      { source: '/share/hand/:id+', destination: '/hub/club-arena/share/hand/:id+', permanent: true },
      // Legacy avatar page names (Club Arena's ProfilePage/AvatarService still
      // link to /hub/avatars-complete, which no longer exists as a page)
      { source: '/hub/avatars-complete', destination: '/hub/avatars', permanent: true },
      { source: '/hub/avatars-standalone', destination: '/hub/avatars', permanent: true },
      // Bankroll → Bankroll Manager (edge 308 redirect)
      { source: '/hub/bankroll', destination: '/hub/bankroll-manager', permanent: true },
      // Memory Games → Preflop Charts (renamed April 2026)
      { source: '/hub/memory-games', destination: '/hub/preflop-charts', permanent: true },
      {
        source: '/hub/memory-games/:path*',
        destination: '/hub/preflop-charts/:path*',
        permanent: true,
      },
      // ── Marketplace → Diamond Store (edge-level 308, replaces client-side JS redirect) ──
      // /hub/marketplace previously used a React component with router.replace() costing
      // 2-3 round-trips (HTML download + JS parse + client navigate). A build-time permanent
      // redirect serves a 308 from the edge with zero JS overhead.
      { source: '/hub/marketplace', destination: '/hub/diamond-store', permanent: true },
      {
        source: '/hub/marketplace/:path*',
        destination: '/hub/diamond-store/:path*',
        permanent: true,
      },
      // ── Poker Near Me URL Migration (April 2026) ────────────────────────────────────────
      // Old lobby URL → new canonical lobby sub-route (301 permanent redirect)
      {
        source: '/hub/poker-near-me-lobby',
        destination: '/hub/poker-near-me/lobby',
        permanent: true,
      },
      // Legacy root venue and series routes to canonical hub routes (301 permanent redirect)
      {
        source: '/venues/:id',
        destination: '/hub/venues/:id',
        permanent: true,
      },
      {
        source: '/series/:id',
        destination: '/hub/series/:id',
        permanent: true,
      },
    ];
  },

  async rewrites() {
    /**
     * Guarantee 100% 1:1 parity and exact precedence between HTTP
     * `Accept: text/markdown` and `?format=md` beforeFiles rewrites.
     *
     * Why this exists (2026-12-03 forensic hardening): hand-maintaining a second
     * `?format=md` list caused 55 routes to drift out of parity AND placed
     * `/compare/:slug` ahead of `/compare/decision-matrix`, returning HTTP 404
     * for `/compare/decision-matrix?format=md`. Generating every `?format=md`
     * twin directly from the ordered `Accept: text/markdown` rules eliminates
     * both drift and wildcard shadowing permanently.
     */
    const normalizeSourceShape = (src) => String(src || '').replace(/:[^/]+/g, ':*');
    const isAcceptMarkdownRule = (rule) =>
      Array.isArray(rule?.has) &&
      rule.has.length === 1 &&
      rule.has[0]?.type === 'header' &&
      String(rule.has[0]?.key || '').toLowerCase() === 'accept' &&
      String(rule.has[0]?.value || '').includes('text/markdown');
    const isFormatMdQueryRule = (rule) =>
      Array.isArray(rule?.has) &&
      rule.has.length === 1 &&
      rule.has[0]?.type === 'query' &&
      rule.has[0]?.key === 'format' &&
      rule.has[0]?.value === 'md';
    const withFormatMdParity = (rules) => {
      const acceptShapes = new Set(
        rules.filter(isAcceptMarkdownRule).map((r) => normalizeSourceShape(r.source))
      );
      const emittedQueryShapes = new Set();
      const out = [];
      for (const rule of rules) {
        if (isFormatMdQueryRule(rule)) {
          const shape = normalizeSourceShape(rule.source);
          if (acceptShapes.has(shape) || emittedQueryShapes.has(shape)) continue;
          emittedQueryShapes.add(shape);
          out.push(rule);
          continue;
        }
        out.push(rule);
        if (isAcceptMarkdownRule(rule)) {
          const shape = normalizeSourceShape(rule.source);
          if (!emittedQueryShapes.has(shape)) {
            emittedQueryShapes.add(shape);
            out.push({
              source: rule.source,
              has: [{ type: 'query', key: 'format', value: 'md' }],
              destination: rule.destination,
            });
          }
        }
      }
      return out;
    };

    const rewritesConfig = {
      // Club Arena (rewritten 2026-09-03). The Vite SPA no longer lives in this
      // repo's public/ tree. It is published by its own repo to a static
      // origin (Caddy on ca-static-origin-cpx11, 5.161.121.210, ca-static.smarter.poker), and this ONE
      // rewrite proxies it: the player is still on smarter.poker - the browser
      // never sees the origin's hostname, so the shared Supabase session
      // (localStorage key smarter-poker-auth) is untouched - but Vercel fetches
      // the bytes from the origin instead of from a 1,383-file copy that had
      // to be committed here and rebuilt (4-5 minutes) on every Club Arena
      // merge. The origin does SPA fallback itself (an extension-less path
      // gets index.html; a missing asset is a real 404), and sets the same
      // Cache-Control the headers() block above sets, so caching is preserved
      // at both Vercel's edge and the browser.
      //
      // afterFiles, not beforeFiles: a native Next.js page or public/ file
      // under /hub/club-arena/ would still win, and none is meant to exist -
      // tests/club-arena-is-a-rewrite.test.mjs pins that the tree is gone.
      beforeFiles: [
        /* [AEO Phase 35] Universal HTTP Accept: text/markdown Content Negotiation
           Routes any AI agent sending `Accept: text/markdown` on static/ISR pages
           directly to the clean Markdown renderer without touching middleware.ts. */
        {
          source: '/hub/poker-academy',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/hub/poker-academy',
        },
        {
          source: '/hub/poker-academy/lessons',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/hub/poker-academy/lessons',
        },
        {
          source: '/hub/poker-academy/lessons/:topic',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/hub/poker-academy/lessons/:topic',
        },
        {
          source: '/hub/poker-academy/lingo',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/hub/poker-academy/lingo',
        },
        {
          source: '/hub/training/academy/lingo',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/hub/poker-academy/lingo',
        },
        {
          source: '/hub/training/academy',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/hub/poker-academy',
        },
        {
          source: '/hub/training/academy/felt-lab',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/hub/training/academy/felt-lab',
        },
        {
          source: '/hub/training/academy/:phaseId/:courseId',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/hub/training/academy/:phaseId/:courseId',
        },
        {
          source: '/hub/training/pvp-lobby',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/hub/training/pvp-lobby',
        },
        {
          source: '/hub/training/gto-vs-exploitative',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/hub/training/gto-vs-exploitative',
        },
        {
          source: '/hub/training/drills/:gameId',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/hub/training/drills/:gameId',
        },
        {
          source: '/hub/personal-assistant/review',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/hub/personal-assistant/review',
        },
        {
          source: '/es/herramientas-poker',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/es/herramientas-poker',
        },
        {
          source: '/pt/ferramentas-poker',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/pt/ferramentas-poker',
        },
        {
          source: '/es/poker-academy',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/es/poker-academy',
        },
        {
          source: '/pt/poker-academy',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/pt/poker-academy',
        },
        {
          source: '/tools/plo-matchups/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/plo-matchups/:slug',
        },
        {
          source: '/tools/push-fold/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/push-fold/:slug',
        },
        {
          source: '/compare',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/compare-markdown?slug=index',
        },
        {
          source: '/compare/decision-matrix',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/compare/decision-matrix',
        },
        {
          source: '/compare/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/compare-markdown?slug=:slug',
        },
        {
          source: '/glossary',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/glossary-markdown?slug=index',
        },
        {
          source: '/glossary/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/glossary-markdown?slug=:slug',
        },
        {
          source: '/learn',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/learn-markdown?slug=index',
        },
        {
          source: '/learn/hands',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/learn-markdown?hand=index',
        },
        {
          source: '/learn/hands/:hand',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/learn-markdown?hand=:hand',
        },
        {
          source: '/learn/category/:category',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/learn-markdown?category=:category',
        },
        {
          source: '/learn/poker-hand-rankings',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/poker-hand-rankings',
        },
        {
          source: '/learn/matchups',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/matchups',
        },
        {
          source: '/learn/matchups/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/matchups/:slug',
        },
        {
          source: '/learn/positions',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/positions',
        },
        {
          source: '/learn/positions/:pos',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/positions/:pos',
        },
        {
          source: '/learn/stakes',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/stakes',
        },
        {
          source: '/learn/stakes/:stake',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/stakes/:stake',
        },
        {
          source: '/learn/famous-hands',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/famous-hands',
        },
        {
          source: '/learn/famous-hands/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/famous-hands/:slug',
        },
        {
          source: '/learn/roadmaps',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/roadmaps',
        },
        {
          source: '/learn/roadmaps/:track',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/roadmaps/:track',
        },
        {
          source: '/learn/poker-math',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/poker-math',
        },
        {
          source: '/learn/cheat-sheets',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/cheat-sheets',
        },
        {
          source: '/learn/online-vs-live-poker',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/online-vs-live-poker',
        },
        {
          source: '/learn/live-poker-tells',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/live-poker-tells',
        },
        {
          source: '/learn/player-types',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/player-types',
        },
        {
          source: '/learn/player-types/:type',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/player-types/:type',
        },
        {
          source: '/learn/board-textures',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/board-textures',
        },
        {
          source: '/learn/board-textures/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/board-textures/:slug',
        },
        {
          source: '/learn/mental-game',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/mental-game',
        },
        {
          source: '/learn/poker-as-a-business',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/poker-as-a-business',
        },
        {
          source: '/learn/formulas',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/formulas',
        },
        {
          source: '/learn/formulas/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/formulas/:slug',
        },
        {
          source: '/learn/tournament-stages',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/tournament-stages',
        },
        {
          source: '/learn/tournament-stages/:stage',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/tournament-stages/:stage',
        },
        {
          source: '/learn/leaks',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/leaks',
        },
        {
          source: '/learn/leaks/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/leaks/:slug',
        },
        {
          source: '/learn/hud-stats',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/hud-stats',
        },
        {
          source: '/learn/hud-stats/:stat',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/hud-stats/:stat',
        },
        {
          source: '/learn/poker-myths-debunked',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/poker-myths-debunked',
        },
        {
          source: '/learn/format-migration-guide',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/learn/format-migration-guide',
        },
        {
          source: '/learn/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/learn-markdown?slug=:slug',
        },
        {
          source: '/hub/daily-tournaments',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/discovery-markdown?slug=daily-tournaments',
        },
        {
          source: '/daily-tournaments',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/discovery-markdown?slug=daily-tournaments-national',
        },
        {
          source: '/daily-tournaments/:state',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/discovery-markdown?slug=daily-tournaments-state&state=:state',
        },
        {
          source: '/daily-tournaments/:state/:city',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/discovery-markdown?slug=daily-tournaments-city&state=:state&city=:city',
        },
        {
          source: '/poker-series/2027',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/discovery-markdown?slug=series-2027-index',
        },
        {
          source: '/poker-series/2027/:seriesSlug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/discovery-markdown?slug=series-2027-detail&seriesSlug=:seriesSlug',
        },
        {
          source: '/hub/daily-tournaments',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/discovery-markdown?slug=daily-tournaments',
        },
        {
          source: '/hub/events-calendar',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/discovery-markdown?slug=events-calendar',
        },
        {
          source: '/hub/events-calendar',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/discovery-markdown?slug=events-calendar',
        },
        {
          source: '/hub/poker-tours',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/discovery-markdown?slug=poker-tours',
        },
        {
          source: '/hub/poker-tours',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/discovery-markdown?slug=poker-tours',
        },
        {
          source: '/hub/poker-series',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/discovery-markdown?slug=poker-series',
        },
        {
          source: '/hub/poker-series',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/discovery-markdown?slug=poker-series',
        },
        {
          source: '/hub/poker-near-me/venues',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/discovery-markdown?slug=venues',
        },
        {
          source: '/hub/poker-near-me/venues',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/discovery-markdown?slug=venues',
        },
        {
          source: '/rules',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/rules',
        },
        {
          source: '/rules/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/rules/:slug',
        },
        {
          source: '/games',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/games',
        },
        {
          source: '/games/:variant',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/games/:variant',
        },
        {
          source: '/poker-rooms/guides',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/guides',
        },
        {
          source: '/poker-rooms/guides/:city',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/guides/:city',
        },
        {
          source: '/tools/plo-bet-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/plo-bet-calculator',
        },
        {
          source: '/tools/payout-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/payout-calculator',
        },
        {
          source: '/tools/rake-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/rake-calculator',
        },
        {
          source: '/tools/3bet-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/3bet-calculator',
        },
        {
          source: '/tools/chop-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/chop-calculator',
        },
        {
          source: '/tools/variance-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/variance-calculator',
        },
        {
          source: '/tools/outs-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/outs-calculator',
        },
        {
          source: '/tools/poker-tax-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/poker-tax-calculator',
        },
        {
          source: '/tools/staking-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/staking-calculator',
        },
        {
          source: '/tools/iso-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/iso-calculator',
        },
        {
          source: '/tools/home-game-kit',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/home-game-kit',
        },
        {
          source: '/tools/format-quiz',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/format-quiz',
        },
        {
          source: '/tools/board-texture-analyzer',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/board-texture-analyzer',
        },
        {
          source: '/tools/m-ratio-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/m-ratio-calculator',
        },
        {
          source: '/tools/session-planner',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/session-planner',
        },
        {
          source: '/tools/straddle-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/straddle-calculator',
        },
        {
          source: '/tools/hand-converter',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/hand-converter',
        },
        {
          source: '/tools/satellite-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/satellite-calculator',
        },
        {
          source: '/tools/promo-ev-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/promo-ev-calculator',
        },
        {
          source: '/tools/who-wins-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/who-wins-calculator',
        },
        {
          source: '/tools/mixed-game-placards',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/mixed-game-placards',
        },
        {
          source: '/tools/poker-iq-test',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/poker-iq-test',
        },
        {
          source: '/tools/gto-leak-finder',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/gto-leak-finder',
        },
        {
          source: '/tools/plo-outs-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/plo-outs-calculator',
        },
        {
          source: '/tools/late-reg-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/late-reg-calculator',
        },
        {
          source: '/tools/winrate-confidence-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/winrate-confidence-calculator',
        },
        {
          source: '/tools/poker-trip-planner',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/poker-trip-planner',
        },
        {
          source: '/tools/shot-clock',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/shot-clock',
        },
        {
          source: '/tools/geometric-bet-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/geometric-bet-calculator',
        },
        {
          source: '/tools/table-selection-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/table-selection-calculator',
        },
        {
          source: '/tools/mtt-grind-planner',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/mtt-grind-planner',
        },
        {
          source: '/tools/multiway-all-in-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/multiway-all-in-calculator',
        },
        {
          source: '/tools/mystery-bounty-tracker',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/mystery-bounty-tracker',
        },
        {
          source: '/tools/bubble-factor-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/bubble-factor-calculator',
        },
        {
          source: '/tools/bluff-catching-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/bluff-catching-calculator',
        },
        {
          source: '/tools/multi-street-ev-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/multi-street-ev-calculator',
        },
        {
          source: '/tools/heads-up-push-fold-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/heads-up-push-fold-calculator',
        },
        {
          source: '/tools/blind-vs-blind-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/blind-vs-blind-calculator',
        },
        {
          source: '/tools/shot-taking-calculator',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/shot-taking-calculator',
        },
        {
          source: '/tools/warmup-cooldown-routine',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/warmup-cooldown-routine',
        },
        {
          source: '/tools/home-game-director',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/home-game-director',
        },
        {
          source: '/tools/what-beats-what',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/who-wins-calculator',
        },
        {
          source: '/authors',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/authors',
        },
        {
          source: '/authors/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/authors/:slug',
        },
        {
          source: '/poker-rooms',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms',
        },
        {
          source: '/poker-rooms/corridors',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/corridors',
        },
        {
          source: '/poker-rooms/corridors/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/corridors/:slug',
        },
        {
          source: '/poker-rooms/by-game',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/by-game',
        },
        {
          source: '/poker-rooms/by-game/:game',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/by-game/:game',
        },
        {
          source: '/poker-rooms/security-and-disputes-guide',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/security-and-disputes-guide',
        },
        {
          source: '/poker-rooms/seasonal-calendar',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/seasonal-calendar',
        },
        {
          source: '/research/annual-state-of-poker-2026',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/research/annual-state-of-poker-2026',
        },
        {
          source: '/research/benchmarks',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/research/benchmarks',
        },
        {
          source: '/research/2027-us-live-poker-room-and-tournament-index',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/research/2027-us-live-poker-room-and-tournament-index',
        },
        {
          source: '/facts',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/facts',
        },
        {
          source: '/poker-rooms/international',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/international',
        },
        {
          source: '/poker-rooms/international/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/international/:slug',
        },
        {
          source: '/poker-rooms/states',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/states',
        },
        {
          source: '/poker-rooms/states/:state',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/states/:state',
        },
        {
          source: '/poker-rooms/comps-and-tipping-guide',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/comps-and-tipping-guide',
        },
        {
          source: '/learn/player-types',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/player-types',
        },
        {
          source: '/learn/player-types/:type',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/player-types/:type',
        },
        {
          source: '/learn/board-textures',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/board-textures',
        },
        {
          source: '/learn/board-textures/:slug',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/board-textures/:slug',
        },
        {
          source: '/learn/mental-game',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/mental-game',
        },
        {
          source: '/learn/poker-as-a-business',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/poker-as-a-business',
        },
        {
          source: '/rules',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/rules',
        },
        {
          source: '/rules/:slug',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/rules/:slug',
        },
        {
          source: '/games',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/games',
        },
        {
          source: '/games/:slug',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/games/:slug',
        },
        {
          source: '/glossary',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/glossary-markdown?slug=index',
        },
        {
          source: '/glossary/:slug',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/glossary-markdown?slug=:slug',
        },
        {
          source: '/poker-rooms/guides',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/guides',
        },
        {
          source: '/poker-rooms/guides/:city',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/guides/:city',
        },
        {
          source: '/poker-series/guides',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/poker-series/guides',
        },
        {
          source: '/poker-series/guides/:slug',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/poker-series/guides/:slug',
        },
        {
          source: '/tools/odds/:matchup.md',
          destination: '/api/hub-tool-markdown?path=/tools/odds/:matchup',
        },
        {
          source: '/tools/odds/:matchup',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/tools/odds/:matchup',
        },
        {
          source: '/tools/odds/:matchup',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/tools/odds/:matchup',
        },
        {
          source: '/compare',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/compare-markdown?slug=index',
        },
        {
          source: '/compare/decision-matrix',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/compare/decision-matrix',
        },
        {
          source: '/compare/:slug',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/compare-markdown?slug=:slug',
        },
        {
          source: '/learn',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/learn-markdown?slug=index',
        },
        {
          source: '/learn/hands',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/learn-markdown?hand=index',
        },
        {
          source: '/learn/hands/:hand',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/learn-markdown?hand=:hand',
        },
        {
          source: '/press',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/press',
        },
        {
          source: '/poker-rooms/international',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/international',
        },
        {
          source: '/poker-rooms/international/:slug',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/international/:slug',
        },
        {
          source: '/tools/:tool',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/tools/:tool',
        },
        {
          source: '/learn/positions',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/positions',
        },
        {
          source: '/learn/positions/:pos',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/positions/:pos',
        },
        {
          source: '/learn/stakes',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/stakes',
        },
        {
          source: '/learn/stakes/:stake',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/stakes/:stake',
        },
        {
          source: '/learn/famous-hands',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/famous-hands',
        },
        {
          source: '/learn/famous-hands/:slug',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/famous-hands/:slug',
        },
        {
          source: '/learn/roadmaps',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/roadmaps',
        },
        {
          source: '/learn/roadmaps/:track',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/roadmaps/:track',
        },
        {
          source: '/learn/poker-math',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/poker-math',
        },
        {
          source: '/learn/cheat-sheets',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/cheat-sheets',
        },
        {
          source: '/learn/online-vs-live-poker',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/online-vs-live-poker',
        },
        {
          source: '/learn/live-poker-tells',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/learn/live-poker-tells',
        },
        {
          source: '/poker-rooms/states',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/states',
        },
        {
          source: '/poker-rooms/states/:state',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/states/:state',
        },
        {
          source: '/poker-rooms/comps-and-tipping-guide',
          has: [{ type: 'query', key: 'format', value: 'md' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/comps-and-tipping-guide',
        },
        {
          source: '/poker-series/guides',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-series/guides',
        },
        {
          source: '/poker-series/guides/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-series/guides/:slug',
        },
        {
          source: '/poker-rooms/first-time-guide',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/poker-rooms/first-time-guide',
        },
        {
          source: '/press',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/press',
        },
        {
          source: '/search',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/api/hub-tool-markdown?path=/search',
        },
        {
          source: '/guides/charity-poker-by-state',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/guides/charity-poker-by-state?format=md',
        },
        {
          source: '/templates/charity-poker-blind-structure',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/templates/charity-poker-blind-structure?format=md',
        },
        {
          source: '/embed/local-poker-nights',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/embed/local-poker-nights?format=md',
        },
        {
          source: '/:growthRoot(charity|leagues)',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/:growthRoot?format=md',
        },
        {
          source: '/club-commander/demo',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/club-commander/demo?format=md',
        },
        {
          source: '/:growthDyn(recap|league|charity|start)/:slug',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/:growthDyn/:slug?format=md',
        },
        {
          source: '/guides/charity-poker-by-state/:state',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/guides/charity-poker-by-state/:state?format=md',
        },
        {
          source: '/partner/:code',
          has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
          destination: '/partner/:code?format=md',
        },
      ],
      afterFiles: [
        /* Clean Root OpenAPI & Knowledge Graph Aliases for AI crawlers */
        { source: '/openapi.json', destination: '/api/openapi.json' },
        { source: '/knowledge-graph.jsonld', destination: '/api/ai/knowledge-graph' },
        { source: '/llms-es.txt', destination: '/api/ai/corpus?lang=es&format=md' },
        { source: '/llms-pt.txt', destination: '/api/ai/corpus?lang=pt&format=md' },
        { source: '/llms-de.txt', destination: '/api/ai/corpus?lang=de&format=md' },
        { source: '/llms-fr.txt', destination: '/api/ai/corpus?lang=fr&format=md' },
        { source: '/llms-it.txt', destination: '/api/ai/corpus?lang=it&format=md' },
        { source: '/llms-ja.txt', destination: '/api/ai/corpus?lang=ja&format=md' },
        { source: '/llms-tools.txt', destination: '/api/ai/corpus?topic=tools&format=md' },
        { source: '/llms-venues.txt', destination: '/api/ai/corpus?topic=venues&format=md' },
        { source: '/llms-gto.txt', destination: '/api/ai/corpus?topic=gto&format=md' },
        { source: '/llms-rules.txt', destination: '/api/ai/corpus?topic=rules&format=md' },
        { source: '/api/datasets/citation.bib', destination: '/api/datasets/citation?format=bibtex' },
        { source: '/api/datasets/citation.ris', destination: '/api/datasets/citation?format=ris' },
        /* Clean Hub Freerolls Alias */
        { source: '/hub/freerolls', destination: '/freerolls' },
        /* THE CLUB ARENA APP (2026-09-08). iOS and Android verify that this
           origin wants the app to open /hub/club-arena/* by fetching these two
           files. They are API routes, not files in public/, because their
           contents are Dan's credentials (Apple Team ID, Android release cert
           SHA-256) read from the environment at request time: a 404 until
           they exist, live the moment they are set. src/lib/app-links.js. */
        { source: '/.well-known/apple-app-site-association', destination: '/api/app-links/aasa' },
        { source: '/.well-known/assetlinks.json', destination: '/api/app-links/assetlinks' },
        /* THE PUBLIC ARENA IS READABLE WITHOUT JAVASCRIPT (AEO phase 1,
           2026-09-17). The arena build prerenders its indexable routes to
           static files (arena scripts/prerender-public-routes.mjs writes
           dist/help/index.html, dist/legal/index.html,
           dist/legal/<doc>/index.html and the landing
           into dist/index.html). The origin's Caddy sends every extension-less
           path to /index.html, so those files are reached only by naming
           them here, before the catch-all. A route the arena does not
           prerender is not listed; a release that lacks a listed file would
           404, which is why the arena side ships first and the manifest at
           /hub/club-arena/prerender-manifest.json is the live proof.
           Pinned by tests/club-arena-public-routes-are-prerendered.test.mjs. */
        { source: '/hub/club-arena/help', destination: 'https://ca-static.smarter.poker/help/index.html' },
        /* The Legal Center index joined the arena prerender on 2026-09-22.
           Without this rewrite /hub/club-arena/legal fell through to the
           catch-all, got the landing page's HTML and canonical, and Google
           filed it as an alternate of the arena root. */
        { source: '/hub/club-arena/legal', destination: 'https://ca-static.smarter.poker/legal/index.html' },
        {
          source: '/hub/club-arena/legal/:doc(tos|privacy|fair-gaming|promotions|promo-chips)',
          destination: 'https://ca-static.smarter.poker/legal/:doc/index.html',
        },
        // Brand-only previews preserve private-route noindex and expose no member data.
        // These files are published by Club Arena before enabling these exact aliases.
        {
          source: '/hub/club-arena/clubs/:club(kings-club|shark-club|25450|a41434bb-8d0c-400a-8f0d-e8b3d65afed4)/:path*',
          destination: 'https://ca-static.smarter.poker/clubs/kings-club/index.html',
        },
        {
          source: '/hub/club-arena/invite/:club(kings-club|shark-club|25450|a41434bb-8d0c-400a-8f0d-e8b3d65afed4)/:path*',
          destination: 'https://ca-static.smarter.poker/invite/kings-club/index.html',
        },
        {
          source: '/hub/club-arena/:page(stats|marketplace)',
          has: [{ type: 'query', key: 'club', value: '(?:kings-club|shark-club|25450|a41434bb-8d0c-400a-8f0d-e8b3d65afed4)' }],
          destination: 'https://ca-static.smarter.poker/clubs/kings-club/index.html',
        },
        {
          source: '/hub/club-arena/:page(stats|marketplace)',
          has: [{ type: 'query', key: 'clubId', value: '(?:kings-club|shark-club|25450|a41434bb-8d0c-400a-8f0d-e8b3d65afed4)' }],
          destination: 'https://ca-static.smarter.poker/clubs/kings-club/index.html',
        },
        {
          source: '/hub/club-arena/:page(stats|marketplace)',
          has: [{ type: 'query', key: 'club_id', value: '(?:kings-club|shark-club|25450|a41434bb-8d0c-400a-8f0d-e8b3d65afed4)' }],
          destination: 'https://ca-static.smarter.poker/clubs/kings-club/index.html',
        },
        /* The arena's public app pages (2027-01-01). Each has a file with its own title and words; a
           signed-in player sees nothing of it before the app starts. After the KINGS CLUB shares above,
           which answer /stats?club=... first. */
        {
          source: '/hub/club-arena/:page(features|play|tournaments|leaderboard|hand-history|stats|vip|rewards|cashier|search|clubs-list|community|smarter-hud|achievements|challenges|promotions|rakeback|bonuses|bankroll-challenge)',
          destination: 'https://ca-static.smarter.poker/:page/index.html',
        },
        { source: '/hub/club-arena', destination: 'https://ca-static.smarter.poker/index.html' },
        { source: '/hub/club-arena/:path*', destination: 'https://ca-static.smarter.poker/:path*' },
        /* AD CREATIVES ARE SAME-ORIGIN (2026-09-03). A club owner's advert
           picture is uploaded to the `ad-creatives` storage bucket and stored
           on the campaign as `/ad-creatives/club/<club id>/<file>` - a rooted
           path on smarter.poker, never the bucket's own hostname. That is what
           lets the three same-origin locks on ad images (the ad_catalog CHECK,
           this repo's house-ads readSitePath, and isSafeAdImage at render)
           keep refusing anything that would hand a player's IP to another
           host. This rewrite is where the path actually resolves. The bucket
           is public-read; writes are storage-RLS'd to the club's own staff.
           Pinned by __tests__/house-ads-hub-promotions.test.mjs. */
        ...(getStorageCdnBaseUrl()
          ? [
              {
                source: '/ad-creatives/:path*',
                destination: buildPublicStorageUrl('ad-creatives', ':path*'),
              },
            ]
          : []),
        {
          source: '/ad-creatives/:path*',
          destination:
            'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/ad-creatives/:path*',
        },
        /* THE AD CLICK REDIRECT (2026-09-09). A sponsor's advert points at
           /c/<code> - a rooted, same-origin path, so every same-origin check
           on ad destinations still sees what it has always seen. The handler
           takes the opaque code, asks the database for the address approved
           against it, records the click server-side and 302s. It accepts no
           URL, which is what makes an open redirect structurally impossible.
           Short path rather than /api/c/ because it is what a player's browser
           shows for a moment on the way out. */
        {
          source: '/c/:code',
          destination: '/api/c/:code',
        },
        /* LLM RAW MARKDOWN INGESTION (AEO Phase 3). Allows AI agents and crawlers
           to fetch clean Markdown representations via .md URL extensions. */
        {
          source: '/hub/poker-academy.md',
          destination: '/api/hub-tool-markdown?path=/hub/poker-academy',
        },
        {
          source: '/hub/poker-academy/lessons.md',
          destination: '/api/hub-tool-markdown?path=/hub/poker-academy/lessons',
        },
        {
          source: '/hub/poker-academy/lessons/:topic.md',
          destination: '/api/hub-tool-markdown?path=/hub/poker-academy/lessons/:topic',
        },
        {
          source: '/hub/poker-academy/lingo.md',
          destination: '/api/hub-tool-markdown?path=/hub/poker-academy/lingo',
        },
        {
          source: '/hub/training/academy/lingo.md',
          destination: '/api/hub-tool-markdown?path=/hub/poker-academy/lingo',
        },
        {
          source: '/hub/training/academy.md',
          destination: '/api/hub-tool-markdown?path=/hub/poker-academy',
        },
        {
          source: '/hub/training/academy/felt-lab.md',
          destination: '/api/hub-tool-markdown?path=/hub/training/academy/felt-lab',
        },
        {
          source: '/hub/training/academy/:phaseId/:courseId.md',
          destination: '/api/hub-tool-markdown?path=/hub/training/academy/:phaseId/:courseId',
        },
        {
          source: '/hub/venues/:id.md',
          destination: '/hub/venues/:id?format=md',
        },
        {
          source: '/hub/series/:id.md',
          destination: '/hub/series/:id?format=md',
        },
        {
          source: '/hub/tours/:code.md',
          destination: '/hub/tours/:code?format=md',
        },
        {
          source: '/hub/tours/:code.ics',
          destination: '/hub/tours/:code?format=ics',
        },
        {
          source: '/hub/poker-near-me/in.md',
          destination: '/hub/poker-near-me/in?format=md',
        },
        {
          source: '/hub/poker-near-me/in/:state.md',
          destination: '/hub/poker-near-me/in/:state?format=md',
        },
        {
          source: '/hub/poker-near-me/in/:state/:city.md',
          destination: '/hub/poker-near-me/in/:state/:city?format=md',
        },
        {
          source: '/daily-spot.md',
          destination: '/daily-spot?format=md',
        },
        {
          source: '/tools/poker-odds-calculator.md',
          destination: '/tools/poker-odds-calculator?format=md',
        },
        {
          source: '/tools/icm-calculator.md',
          destination: '/tools/icm-calculator?format=md',
        },
        {
          source: '/tools/preflop-ranges.md',
          destination: '/tools/preflop-ranges?format=md',
        },
        {
          source: '/tools/preflop-ranges/:position.md',
          destination: '/tools/preflop-ranges/:position?format=md',
        },
        {
          source: '/tools/embeds.md',
          destination: '/tools/embeds?format=md',
        },
        {
          source: '/tools/pot-odds-calculator.md',
          destination: '/tools/pot-odds-calculator?format=md',
        },
        {
          source: '/tools/bankroll-calculator.md',
          destination: '/tools/bankroll-calculator?format=md',
        },
        {
          source: '/tools/push-fold-calculator.md',
          destination: '/tools/push-fold-calculator?format=md',
        },
        {
          source: '/tools/bounty-calculator.md',
          destination: '/tools/bounty-calculator?format=md',
        },
        {
          source: '/tools/poker-winrate-calculator.md',
          destination: '/tools/poker-winrate-calculator?format=md',
        },
        {
          source: '/tools.md',
          destination: '/tools?format=md',
        },
        {
          source: '/tools/side-pot-calculator.md',
          destination: '/tools/side-pot-calculator?format=md',
        },
        {
          source: '/tools/blind-structure-calculator.md',
          destination: '/tools/blind-structure-calculator?format=md',
        },
        {
          source: '/tools/spr-calculator.md',
          destination: '/tools/spr-calculator?format=md',
        },
        {
          source: '/tools/plo-bet-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/plo-bet-calculator',
        },
        {
          source: '/tools/payout-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/payout-calculator',
        },
        {
          source: '/tools/rake-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/rake-calculator',
        },
        {
          source: '/tools/3bet-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/3bet-calculator',
        },
        {
          source: '/tools/chop-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/chop-calculator',
        },
        {
          source: '/tools/variance-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/variance-calculator',
        },
        {
          source: '/tools/outs-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/outs-calculator',
        },
        {
          source: '/tools/poker-tax-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/poker-tax-calculator',
        },
        {
          source: '/tools/staking-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/staking-calculator',
        },
        {
          source: '/tools/iso-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/iso-calculator',
        },
        {
          source: '/tools/home-game-kit.md',
          destination: '/api/hub-tool-markdown?path=/tools/home-game-kit',
        },
        {
          source: '/tools/format-quiz.md',
          destination: '/api/hub-tool-markdown?path=/tools/format-quiz',
        },
        {
          source: '/tools/board-texture-analyzer.md',
          destination: '/api/hub-tool-markdown?path=/tools/board-texture-analyzer',
        },
        {
          source: '/tools/m-ratio-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/m-ratio-calculator',
        },
        {
          source: '/tools/session-planner.md',
          destination: '/api/hub-tool-markdown?path=/tools/session-planner',
        },
        {
          source: '/tools/straddle-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/straddle-calculator',
        },
        {
          source: '/tools/hand-converter.md',
          destination: '/api/hub-tool-markdown?path=/tools/hand-converter',
        },
        {
          source: '/tools/satellite-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/satellite-calculator',
        },
        {
          source: '/tools/promo-ev-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/promo-ev-calculator',
        },
        {
          source: '/tools/who-wins-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/who-wins-calculator',
        },
        {
          source: '/tools/what-beats-what.md',
          destination: '/api/hub-tool-markdown?path=/tools/who-wins-calculator',
        },
        {
          source: '/tools/mixed-game-placards.md',
          destination: '/api/hub-tool-markdown?path=/tools/mixed-game-placards',
        },
        {
          source: '/tools/poker-iq-test.md',
          destination: '/api/hub-tool-markdown?path=/tools/poker-iq-test',
        },
        {
          source: '/tools/gto-leak-finder.md',
          destination: '/api/hub-tool-markdown?path=/tools/gto-leak-finder',
        },
        {
          source: '/tools/plo-outs-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/plo-outs-calculator',
        },
        {
          source: '/tools/late-reg-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/late-reg-calculator',
        },
        {
          source: '/tools/winrate-confidence-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/winrate-confidence-calculator',
        },
        {
          source: '/tools/poker-trip-planner.md',
          destination: '/api/hub-tool-markdown?path=/tools/poker-trip-planner',
        },
        {
          source: '/tools/shot-clock.md',
          destination: '/api/hub-tool-markdown?path=/tools/shot-clock',
        },
        {
          source: '/tools/geometric-bet-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/geometric-bet-calculator',
        },
        {
          source: '/tools/table-selection-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/table-selection-calculator',
        },
        {
          source: '/tools/mtt-grind-planner.md',
          destination: '/api/hub-tool-markdown?path=/tools/mtt-grind-planner',
        },
        {
          source: '/tools/multiway-all-in-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/multiway-all-in-calculator',
        },
        {
          source: '/tools/mystery-bounty-tracker.md',
          destination: '/api/hub-tool-markdown?path=/tools/mystery-bounty-tracker',
        },
        {
          source: '/tools/bubble-factor-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/bubble-factor-calculator',
        },
        {
          source: '/tools/bluff-catching-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/bluff-catching-calculator',
        },
        {
          source: '/tools/multi-street-ev-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/multi-street-ev-calculator',
        },
        {
          source: '/tools/heads-up-push-fold-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/heads-up-push-fold-calculator',
        },
        {
          source: '/tools/blind-vs-blind-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/blind-vs-blind-calculator',
        },
        {
          source: '/tools/shot-taking-calculator.md',
          destination: '/api/hub-tool-markdown?path=/tools/shot-taking-calculator',
        },
        {
          source: '/tools/warmup-cooldown-routine.md',
          destination: '/api/hub-tool-markdown?path=/tools/warmup-cooldown-routine',
        },
        {
          source: '/tools/home-game-director.md',
          destination: '/api/hub-tool-markdown?path=/tools/home-game-director',
        },
        {
          source: '/learn/formulas.md',
          destination: '/api/hub-tool-markdown?path=/learn/formulas',
        },
        {
          source: '/learn/formulas/:slug.md',
          destination: '/api/hub-tool-markdown?path=/learn/formulas/:slug',
        },
        {
          source: '/learn/tournament-stages.md',
          destination: '/api/hub-tool-markdown?path=/learn/tournament-stages',
        },
        {
          source: '/learn/tournament-stages/:stage.md',
          destination: '/api/hub-tool-markdown?path=/learn/tournament-stages/:stage',
        },
        {
          source: '/learn/leaks.md',
          destination: '/api/hub-tool-markdown?path=/learn/leaks',
        },
        {
          source: '/learn/leaks/:slug.md',
          destination: '/api/hub-tool-markdown?path=/learn/leaks/:slug',
        },
        {
          source: '/learn/hud-stats.md',
          destination: '/api/hub-tool-markdown?path=/learn/hud-stats',
        },
        {
          source: '/learn/hud-stats/:stat.md',
          destination: '/api/hub-tool-markdown?path=/learn/hud-stats/:stat',
        },
        {
          source: '/learn/poker-myths-debunked.md',
          destination: '/api/hub-tool-markdown?path=/learn/poker-myths-debunked',
        },
        {
          source: '/learn/format-migration-guide.md',
          destination: '/api/hub-tool-markdown?path=/learn/format-migration-guide',
        },
        {
          source: '/authors.md',
          destination: '/api/hub-tool-markdown?path=/authors',
        },
        {
          source: '/authors/:slug.md',
          destination: '/api/hub-tool-markdown?path=/authors/:slug',
        },
        {
          source: '/compare/decision-matrix.md',
          destination: '/api/hub-tool-markdown?path=/compare/decision-matrix',
        },
        {
          source: '/poker-rooms.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms',
        },
        {
          source: '/poker-rooms/corridors.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms/corridors',
        },
        {
          source: '/poker-rooms/corridors/:slug.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms/corridors/:slug',
        },
        {
          source: '/poker-rooms/by-game.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms/by-game',
        },
        {
          source: '/poker-rooms/by-game/:game.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms/by-game/:game',
        },
        {
          source: '/poker-rooms/security-and-disputes-guide.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms/security-and-disputes-guide',
        },
        {
          source: '/poker-rooms/seasonal-calendar.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms/seasonal-calendar',
        },
        {
          source: '/research/annual-state-of-poker-2026.md',
          destination: '/api/hub-tool-markdown?path=/research/annual-state-of-poker-2026',
        },
        {
          source: '/research/benchmarks.md',
          destination: '/api/hub-tool-markdown?path=/research/benchmarks',
        },
        {
          source: '/research/plo5-plo6-starting-hand-equity.md',
          destination: '/research/plo5-plo6-starting-hand-equity?format=md',
        },
        {
          source: '/research/2027-us-live-poker-room-and-tournament-index.md',
          destination: '/api/hub-tool-markdown?path=/research/2027-us-live-poker-room-and-tournament-index',
        },
        {
          source: '/facts.md',
          destination: '/api/hub-tool-markdown?path=/facts',
        },
        {
          source: '/learn/player-types.md',
          destination: '/api/hub-tool-markdown?path=/learn/player-types',
        },
        {
          source: '/learn/player-types/:type.md',
          destination: '/api/hub-tool-markdown?path=/learn/player-types/:type',
        },
        {
          source: '/learn/board-textures.md',
          destination: '/api/hub-tool-markdown?path=/learn/board-textures',
        },
        {
          source: '/learn/board-textures/:slug.md',
          destination: '/api/hub-tool-markdown?path=/learn/board-textures/:slug',
        },
        {
          source: '/learn/mental-game.md',
          destination: '/api/hub-tool-markdown?path=/learn/mental-game',
        },
        {
          source: '/learn/poker-as-a-business.md',
          destination: '/api/hub-tool-markdown?path=/learn/poker-as-a-business',
        },
        {
          source: '/poker-rooms/international.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms/international',
        },
        {
          source: '/poker-rooms/international/:slug.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms/international/:slug',
        },
        {
          source: '/learn/poker-hand-rankings.md',
          destination: '/api/hub-tool-markdown?path=/learn/poker-hand-rankings',
        },
        {
          source: '/learn/positions.md',
          destination: '/api/hub-tool-markdown?path=/learn/positions',
        },
        {
          source: '/learn/positions/:pos.md',
          destination: '/api/hub-tool-markdown?path=/learn/positions/:pos',
        },
        {
          source: '/learn/stakes.md',
          destination: '/api/hub-tool-markdown?path=/learn/stakes',
        },
        {
          source: '/learn/stakes/:stake.md',
          destination: '/api/hub-tool-markdown?path=/learn/stakes/:stake',
        },
        {
          source: '/learn/famous-hands.md',
          destination: '/api/hub-tool-markdown?path=/learn/famous-hands',
        },
        {
          source: '/learn/famous-hands/:slug.md',
          destination: '/api/hub-tool-markdown?path=/learn/famous-hands/:slug',
        },
        {
          source: '/learn/roadmaps.md',
          destination: '/api/hub-tool-markdown?path=/learn/roadmaps',
        },
        {
          source: '/learn/roadmaps/:track.md',
          destination: '/api/hub-tool-markdown?path=/learn/roadmaps/:track',
        },
        {
          source: '/learn/poker-math.md',
          destination: '/api/hub-tool-markdown?path=/learn/poker-math',
        },
        {
          source: '/learn/cheat-sheets.md',
          destination: '/api/hub-tool-markdown?path=/learn/cheat-sheets',
        },
        {
          source: '/learn/online-vs-live-poker.md',
          destination: '/api/hub-tool-markdown?path=/learn/online-vs-live-poker',
        },
        {
          source: '/learn/live-poker-tells.md',
          destination: '/api/hub-tool-markdown?path=/learn/live-poker-tells',
        },
        {
          source: '/poker-rooms/states.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms/states',
        },
        {
          source: '/poker-rooms/states/:state.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms/states/:state',
        },
        {
          source: '/poker-rooms/comps-and-tipping-guide.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms/comps-and-tipping-guide',
        },
        {
          source: '/learn/matchups.md',
          destination: '/api/hub-tool-markdown?path=/learn/matchups',
        },
        {
          source: '/learn/matchups/:slug.md',
          destination: '/api/hub-tool-markdown?path=/learn/matchups/:slug',
        },
        {
          source: '/poker-series/guides.md',
          destination: '/api/hub-tool-markdown?path=/poker-series/guides',
        },
        {
          source: '/poker-series/guides/:slug.md',
          destination: '/api/hub-tool-markdown?path=/poker-series/guides/:slug',
        },
        {
          source: '/poker-rooms/first-time-guide.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms/first-time-guide',
        },
        {
          source: '/press.md',
          destination: '/api/hub-tool-markdown?path=/press',
        },
        {
          source: '/search.md',
          destination: '/api/hub-tool-markdown?path=/search',
        },
        {
          source: '/.well-known/agent.json',
          destination: '/api/mcp?format=a2a',
        },
        {
          source: '/opensearch.xml',
          destination: '/api/hub-tool-markdown?path=/opensearch.xml',
        },
        {
          source: '/feeds.opml',
          destination: '/api/hub-tool-markdown?path=/feeds.opml',
        },
        {
          source: '/humans.txt',
          destination: '/api/hub-tool-markdown?path=/humans.txt',
        },
        {
          source: '/api/datasets/notebook',
          destination: '/api/datasets/catalog?format=notebook',
        },
        {
          source: '/api/og/tool',
          destination: '/api/seo/badge?mode=og',
        },
        {
          source: '/api/seo/indexnow',
          destination: '/api/seo/outreach-generator?mode=indexnow',
        },
        {
          source: '/api/search/suggest',
          destination: '/api/seo/outreach-generator?mode=suggest',
        },
        {
          source: '/rules.md',
          destination: '/api/hub-tool-markdown?path=/rules',
        },
        {
          source: '/rules/:slug.md',
          destination: '/api/hub-tool-markdown?path=/rules/:slug',
        },
        {
          source: '/games.md',
          destination: '/api/hub-tool-markdown?path=/games',
        },
        {
          source: '/games/:variant.md',
          destination: '/api/hub-tool-markdown?path=/games/:variant',
        },
        {
          source: '/poker-rooms/guides.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms/guides',
        },
        {
          source: '/poker-rooms/guides/:city.md',
          destination: '/api/hub-tool-markdown?path=/poker-rooms/guides/:city',
        },
        {
          source: '/api/seo/backlink-opportunities',
          destination: '/api/ai/backlink-opportunities',
        },
        {
          source: '/compare.md',
          destination: '/api/compare-markdown?slug=index',
        },
        {
          source: '/compare/:guide(best-poker-home-game-apps|smarter-poker-vs-chips-of-fury|smarter-poker-vs-pokerrrr-2|best-free-gto-poker-trainers-2027|smarter-poker-vs-live-poker-theory|smarter-poker-vs-pokerstars-learn|best-poker-trivia-and-quiz-apps|best-free-poker-bankroll-tracker-apps|best-poker-dealer-toke-tracker-apps|best-ai-poker-coaches-2027).md',
          destination: '/compare/:guide?format=md',
        },
        {
          source: '/compare/:slug.md',
          destination: '/api/compare-markdown?slug=:slug',
        },
        {
          source: '/:growthDyn(recap|league|charity)/:slug.md',
          destination: '/:growthDyn/:slug?format=md',
        },
        {
          source: '/partner/:code.md',
          destination: '/partner/:code?format=md',
        },
        {
          source: '/:growthRoot(charity|leagues).md',
          destination: '/:growthRoot?format=md',
        },
        {
          source: '/start/:vertical.md',
          destination: '/start/:vertical?format=md',
        },
        {
          source: '/guides/charity-poker-by-state/:state.md',
          destination: '/guides/charity-poker-by-state/:state?format=md',
        },
        {
          source: '/guides/charity-poker-by-state.md',
          destination: '/guides/charity-poker-by-state?format=md',
        },
        {
          source: '/templates/charity-poker-blind-structure.md',
          destination: '/templates/charity-poker-blind-structure?format=md',
        },
        {
          source: '/embed/local-poker-nights.md',
          destination: '/embed/local-poker-nights?format=md',
        },
        {
          source: '/guides/:slug.md',
          destination: '/guides/:slug?format=md',
        },
        {
          source: '/glossary.md',
          destination: '/api/glossary-markdown?slug=index',
        },
        {
          source: '/glossary/:slug.md',
          destination: '/api/glossary-markdown?slug=:slug',
        },
        {
          source: '/learn.md',
          destination: '/api/learn-markdown?slug=index',
        },
        {
          source: '/learn/hands.md',
          destination: '/api/learn-markdown?hand=index',
        },
        {
          source: '/learn/hands/:hand.md',
          destination: '/api/learn-markdown?hand=:hand',
        },
        {
          source: '/learn/category/:category.md',
          destination: '/api/learn-markdown?category=:category',
        },
        {
          source: '/learn/:slug.md',
          destination: '/api/learn-markdown?slug=:slug',
        },
        {
          source: '/research.md',
          destination: '/research?format=md',
        },
        {
          source: '/research/:slug.md',
          destination: '/research/:slug?format=md',
        },
        {
          source: '/editorial-standards.md',
          destination: '/editorial-standards?format=md',
        },
        {
          source: '/about.md',
          destination: '/about?format=md',
        },
        {
          source: '/verification-methodology.md',
          destination: '/verification-methodology?format=md',
        },
        {
          source: '/features.md',
          destination: '/features?format=md',
        },
        {
          source: '/features/:slug.md',
          destination: '/features/:slug?format=md',
        },
        {
          source: '/freerolls.md',
          destination: '/freerolls?format=md',
        },
        {
          source: '/hub/freerolls.md',
          destination: '/freerolls?format=md',
        },
        {
          source: '/hub/home-games.md',
          destination: '/features/home-poker-games?format=md',
        },
        {
          source: '/hub/messenger.md',
          destination: '/features/poker-messenger-video-calls?format=md',
        },
        {
          source: '/hub/poker-near-me.md',
          destination: '/features/poker-near-me?format=md',
        },
        {
          source: '/hub/club-arena.md',
          destination: '/features/private-poker-clubs?format=md',
        },
        {
          source: '/hub/reels.md',
          destination: '/features/poker-reels-social-feed?format=md',
        },
        {
          source: '/hub/social-media.md',
          destination: '/features/poker-reels-social-feed?format=md',
        },
        {
          source: '/hub/preflop-charts.md',
          destination: '/features/preflop-charts-matrix?format=md',
        },
        {
          source: '/hub/video-library.md',
          destination: '/features/interactive-video-coaching?format=md',
        },
        {
          source: '/hub/video-library/watch/:videoId/:slug.md',
          destination: '/hub/video-library/watch/:videoId/:slug?format=md',
        },
        {
          source: '/hub/video-library/watch/:videoId.md',
          destination: '/hub/video-library/watch/:videoId?format=md',
        },
        {
          source: '/hub.md',
          destination: '/features?format=md',
        },
        {
          source: '/hub/bankroll-manager.md',
          destination: '/features/bankroll-tax-tracker?format=md',
        },
        {
          source: '/hub/commander.md',
          destination: '/features/club-commander?format=md',
        },
        {
          source: '/hub/training.md',
          destination: '/features/poker-training-games?format=md',
        },
        {
          source: '/hub/trivia.md',
          destination: '/features/poker-trivia?format=md',
        },
        {
          source: '/hub/poker-tools.md',
          destination: '/features/poker-equity-calculators?format=md',
        },
        {
          source: '/hub/training/jarvis.md',
          destination: '/features/poker-ai-coach?format=md',
        },
        {
          source: '/hub/training/icm-calculator.md',
          destination: '/tools/icm-calculator?format=md',
        },
        {
          source: '/hub/training/equity-calculator.md',
          destination: '/tools/poker-odds-calculator?format=md',
        },
        {
          source: '/hub/personal-assistant.md',
          destination: '/api/hub-tool-markdown?section=personal-assistant',
        },
        {
          source: '/hub/personal-assistant/:slug.md',
          destination: '/api/hub-tool-markdown?section=personal-assistant&slug=:slug',
        },
        {
          source: '/hub/install.md',
          destination: '/api/hub-tool-markdown?section=install',
        },
        {
          source: '/hub/vip-membership/compare.md',
          destination: '/api/hub-tool-markdown?section=vip-membership&slug=compare',
        },
        {
          source: '/hub/vip-membership.md',
          destination: '/api/hub-tool-markdown?path=/hub/vip-membership',
        },
        {
          source: '/hub/vip-membership/gift/:plan.md',
          destination: '/api/hub-tool-markdown?path=/hub/vip-membership/gift/:plan',
        },
        {
          source: '/hub/vip-membership/:plan.md',
          destination: '/api/hub-tool-markdown?path=/hub/vip-membership/:plan',
        },
        {
          source: '/hub/diamond-store.md',
          destination: '/api/hub-tool-markdown?path=/hub/diamond-store',
        },
        {
          source: '/hub/smarter-rewards.md',
          destination: '/api/hub-tool-markdown?path=/hub/smarter-rewards',
        },
        {
          source: '/hub/merch-store.md',
          destination: '/api/hub-tool-markdown?path=/hub/merch-store',
        },
        {
          source: '/hub/club-shop.md',
          destination: '/api/hub-tool-markdown?path=/hub/club-shop',
        },
        {
          source: '/hub/tournaments/this-weekend.md',
          destination: '/api/hub-tool-markdown?path=/hub/tournaments/this-weekend',
        },
        {
          source: '/hub/preflop-charts/:slug.md',
          destination: '/api/hub-tool-markdown?section=preflop-charts&slug=:slug',
        },
        {
          source: '/hub/news.md',
          destination: '/api/hub-tool-markdown?section=news',
        },
        {
          source: '/hub/news/:slug.md',
          destination: '/api/hub-tool-markdown?section=news&slug=:slug',
        },
        {
          source: '/hub/leaderboards.md',
          destination: '/api/hub-tool-markdown?section=leaderboards',
        },
        {
          source: '/hub/promotions.md',
          destination: '/api/hub-tool-markdown?section=promotions',
        },
        {
          source: '/hub/lives.md',
          destination: '/api/hub-tool-markdown?section=lives',
        },
        {
          source: '/hub/help.md',
          destination: '/api/hub-tool-markdown?section=help',
        },
        {
          source: '/hub/pages.md',
          destination: '/api/hub-tool-markdown?section=pages',
        },
        {
          source: '/hub/social-pages.md',
          destination: '/api/hub-tool-markdown?section=social-pages',
        },
        {
          source: '/terms.md',
          destination: '/api/hub-tool-markdown?path=/terms',
        },
        {
          source: '/privacy.md',
          destination: '/api/hub-tool-markdown?path=/privacy',
        },
        {
          source: '/legal/official-rules.md',
          destination: '/api/hub-tool-markdown?path=/legal/official-rules',
        },
        {
          source: '/hub/home-games/in/:state/:city.md',
          destination: '/api/hub-tool-markdown?path=/hub/home-games/in/:state/:city',
        },
        {
          source: '/hub/home-games/in/:state.md',
          destination: '/api/hub-tool-markdown?path=/hub/home-games/in/:state',
        },
        {
          source: '/hub/home-games/:slug.md',
          destination: '/api/hub-tool-markdown?path=/hub/home-games/:slug',
        },
        {
          source: '/hub/training/pvp-lobby.md',
          destination: '/api/hub-tool-markdown?path=/hub/training/pvp-lobby',
        },
        {
          source: '/hub/training/gto-vs-exploitative.md',
          destination: '/api/hub-tool-markdown?path=/hub/training/gto-vs-exploitative',
        },
        {
          source: '/es/herramientas-poker.md',
          destination: '/api/hub-tool-markdown?path=/es/herramientas-poker',
        },
        {
          source: '/pt/ferramentas-poker.md',
          destination: '/api/hub-tool-markdown?path=/pt/ferramentas-poker',
        },
        {
          source: '/es/poker-academy.md',
          destination: '/api/hub-tool-markdown?path=/es/poker-academy',
        },
        {
          source: '/pt/poker-academy.md',
          destination: '/api/hub-tool-markdown?path=/pt/poker-academy',
        },
        {
          source: '/es/poker-trivia.md',
          destination: '/es/poker-trivia?format=md',
        },
        {
          source: '/pt/poker-trivia.md',
          destination: '/pt/poker-trivia?format=md',
        },
        {
          source: '/tools/plo-matchups/:slug.md',
          destination: '/api/hub-tool-markdown?path=/tools/plo-matchups/:slug',
        },
        {
          source: '/tools/push-fold/:slug.md',
          destination: '/api/hub-tool-markdown?path=/tools/push-fold/:slug',
        },
        {
          source: '/hub/training/drills/:gameId.md',
          destination: '/api/hub-tool-markdown?path=/hub/training/drills/:gameId',
        },
        {
          source: '/hub/training/:slug.md',
          destination: '/api/hub-tool-markdown?section=training&slug=:slug',
        },
        {
          source: '/hub/trivia/:slug.md',
          destination: '/api/hub-tool-markdown?section=trivia&slug=:slug',
        },
        {
          source: '/hub/commander/:slug.md',
          destination: '/api/hub-tool-markdown?section=commander&slug=:slug',
        },
        {
          source: '/hub/daily-tournaments.md',
          destination: '/api/discovery-markdown?slug=daily-tournaments',
        },
        {
          source: '/daily-tournaments.md',
          destination: '/api/discovery-markdown?slug=daily-tournaments-national',
        },
        {
          source: '/daily-tournaments/:filter(under-100|tonight|plo|guaranteed|seniors).md',
          destination: '/daily-tournaments/:filter?format=md',
        },
        {
          source: '/club-commander.md',
          destination: '/club-commander?format=md',
        },
        {
          source: '/club-commander/global/:city.md',
          destination: '/club-commander/global/:city?format=md',
        },
        {
          source: '/poker-rooms/:guide(near-airport|24-hour|texas-time-rake-clubs).md',
          destination: '/poker-rooms/:guide?format=md',
        },
        {
          source: '/poker-rooms/near-airport/:code.md',
          destination: '/poker-rooms/near-airport/:code?format=md',
        },
        {
          source: '/club-commander/states/:state.md',
          destination: '/club-commander/states/:state?format=md',
        },
        {
          source: '/club-commander/cities/:city.md',
          destination: '/club-commander/cities/:city?format=md',
        },
        {
          source: '/club-commander/demo.md',
          destination: '/club-commander/demo?format=md',
        },
        {
          source: '/club-commander/:slug.md',
          destination: '/club-commander/:slug?format=md',
        },
        {
          source: '/:lang(es|pt)/:slug(club-commander|juegos-poker-caseros|jogos-poker-caseiros).md',
          destination: '/:lang/:slug?format=md',
        },
        {
          source: '/daily-tournaments/:state.md',
          destination: '/api/discovery-markdown?slug=daily-tournaments-state&state=:state',
        },
        {
          source: '/daily-tournaments/:state/:city.md',
          destination: '/api/discovery-markdown?slug=daily-tournaments-city&state=:state&city=:city',
        },
        {
          source: '/poker-series/2027.md',
          destination: '/api/discovery-markdown?slug=series-2027-index',
        },
        {
          source: '/poker-series/2027/:seriesSlug.md',
          destination: '/api/discovery-markdown?slug=series-2027-detail&seriesSlug=:seriesSlug',
        },
        {
          source: '/hub/events-calendar.md',
          destination: '/api/discovery-markdown?slug=events-calendar',
        },
        {
          source: '/hub/poker-tours.md',
          destination: '/api/discovery-markdown?slug=poker-tours',
        },
        {
          source: '/hub/poker-series.md',
          destination: '/api/discovery-markdown?slug=poker-series',
        },
        {
          source: '/hub/poker-near-me/venues.md',
          destination: '/api/discovery-markdown?slug=venues',
        },
        {
          source: '/hub/poker-near-me/daily-tournaments.md',
          destination: '/api/discovery-markdown?slug=daily-tournaments',
        },
        {
          source: '/hub/poker-near-me/events-calendar.md',
          destination: '/api/discovery-markdown?slug=events-calendar',
        },
        {
          source: '/hub/poker-near-me/poker-tours.md',
          destination: '/api/discovery-markdown?slug=poker-tours',
        },
        {
          source: '/hub/poker-near-me/poker-series.md',
          destination: '/api/discovery-markdown?slug=poker-series',
        },
        {
          source: '/hub/poker-near-me/live-games.md',
          destination: '/api/discovery-markdown?slug=live-games',
        },
        {
          source: '/hub/poker-near-me/map.md',
          destination: '/api/discovery-markdown?slug=map',
        },
        {
          source: '/hub/poker-near-me/roadtrip.md',
          destination: '/api/discovery-markdown?slug=roadtrip',
        },
        {
          source: '/hub/poker-near-me/alerts.md',
          destination: '/api/discovery-markdown?slug=alerts',
        },
        {
          source: '/hub/poker-near-me/tours.md',
          destination: '/api/discovery-markdown?slug=tours',
        },
        {
          source: '/hub/poker-near-me/series.md',
          destination: '/api/discovery-markdown?slug=series',
        },
        {
          source: '/.well-known/mcp.json',
          destination: '/api/mcp',
        },
        {
          source: '/freerolls.ics',
          destination: '/api/calendar/freerolls.ics',
        },
        {
          source: '/hub/freerolls.ics',
          destination: '/api/calendar/freerolls.ics',
        },
        /* CLEAN ROOT TOOL URLS (GSC / AEO Series 3 Phase 3).
           Direct, indexable root tool aliases for competitive SERP keyword capture. */
        {
          source: '/tools/poker-odds-calculator',
          destination: '/hub/poker-tools',
        },
        {
          source: '/tools/icm-calculator',
          destination: '/hub/training/icm-calculator',
        },
        {
          source: '/tools/hand-rankings',
          destination: '/learn/poker-hand-rankings',
        },
        {
          source: '/tools/preflop-charts',
          destination: '/tools/preflop-ranges',
        },
        {
          source: '/tools/ev-calculator',
          destination: '/tools/pot-odds-calculator',
        },
        {
          source: '/tools/push-fold-chart',
          destination: '/tools/push-fold-calculator',
        },
        {
          source: '/tools/deal-calculator',
          destination: '/tools/chop-calculator',
        },
        {
          source: '/tools/tax-calculator',
          destination: '/tools/poker-tax-calculator',
        },
        {
          source: '/tools/blind-timer',
          destination: '/tools/home-game-kit',
        },
        {
          source: '/tools/blind-structure-builder',
          destination: '/tools/blind-structure-calculator',
        },
        {
          source: '/tools/cbet-calculator',
          destination: '/tools/board-texture-analyzer',
        },
        {
          source: '/tools/bbj-calculator',
          destination: '/tools/promo-ev-calculator',
        },
        {
          source: '/tools/showdown-calculator',
          destination: '/tools/who-wins-calculator',
        },
        {
          source: '/tools/poker-room-roi-calculator',
          destination: '/club-commander/poker-room-roi-calculator',
        },
        {
          source: '/tools/poker-room-roi-calculator.md',
          destination: '/club-commander/poker-room-roi-calculator?format=md',
        },
        {
          source: '/preview/:slug',
          destination: '/club-commander/demo?preview=:slug',
        },
        {
          source: '/partners',
          destination: '/partner/join',
        },
        {
          source: '/charity-poker/:state',
          destination: '/guides/charity-poker-by-state/:state',
        },
        {
          source: '/home-games/:city',
          destination: '/start/home-game?city=:city',
        },
        {
          source: '/api/commander/home-games/groups/:id/posts',
          destination: '/api/home-games/groups/:id/posts',
        },
        {
          source: '/api/commander/tournaments/:id/my-checkin',
          destination: '/api/commander-player-checkin/:id',
        },
        {
          source: '/api/commander/tournaments',
          destination: '/api/commander-tournaments',
        },
        {
          source: '/api/commander/tournaments/:path*',
          destination: '/api/commander-tournaments/:path*',
        },
      ],
      fallback: [
        {
          source: '/commander',
          destination: 'https://commander.smarter.poker/commander',
        },
        {
          source: '/commander/:path*',
          destination: 'https://commander.smarter.poker/commander/:path*',
        },
        {
          source: '/api/commander/:path*',
          destination: 'https://commander.smarter.poker/api/:path*',
        },
      ],
    };
    // Vercel allows 2048 routes in total: src/lib/build/markdownRewriteGroups.js
    rewritesConfig.beforeFiles = compactMarkdownRewrites(withFormatMdParity(rewritesConfig.beforeFiles));
    return rewritesConfig;
  },
};

// Vercel allows 2048 routes in total. The retired videos stay written one by one
// in redirects() above; src/lib/build/retiredWatchRedirectGroups.js joins them.
const everyRedirect = nextConfig.redirects;
nextConfig.redirects = async () => compactRetiredWatchRedirects(await everyRedirect());

// Keep the existing service-worker and cache policy, while gating next-pwa's
// custom-worker ChildCompilationPlugin + GenerateSW setup strictly to the
// client compiler in the client build worker (Next 16 constructs all 3 webpack
// configs inside every NEXT_PRIVATE_BUILD_WORKER child process).
const pwaConfig = withPWA(nextConfig);
const pwaWebpack = pwaConfig.webpack;
if (typeof pwaWebpack === 'function') {
  pwaConfig.webpack = (config, options) => {
    const isNonClientBuildWorker =
      process.env.NEXT_PRIVATE_BUILD_WORKER === '1' &&
      Boolean(process.env.NEXT_COMPILER_NAME) &&
      process.env.NEXT_COMPILER_NAME !== 'client';
    if (options?.isServer || isNonClientBuildWorker) {
      return typeof nextConfig.webpack === 'function'
        ? nextConfig.webpack(config, options)
        : config;
    }
    return pwaWebpack(config, options);
  };
}
// Vercel BotID (front door, 2026-12-11): adds the same-origin rewrites for
// BotID's challenge script and proxy (beforeFiles) and their frame-ancestors
// header. Nothing else in this config changes. src/lib/security/frontDoor.mjs
const { withBotId } = require('botid/next/config');
module.exports = withBotId(pwaConfig);
