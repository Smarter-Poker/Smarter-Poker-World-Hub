/**
 * LAW (2026-12-12, Security Wave 3):
 *   1. Enforced CSP reconciles live production `csp_violation_shapes` and
 *      enforces connect-src, img-src, frame-src, media-src, and font-src
 *      alongside script-src, script-src-attr, worker-src, object-src,
 *      base-uri, path-scoped form-action, and frame-ancestors.
 *   2. /hub/diamond-arena (and Pages Router 404s) render Pages Router
 *      Custom404 without App Router inline RSC scripts, eliminating enforced
 *      `script-src-elem blocked=inline` violations.
 *   3. Browser Isolation headers (COOP: same-origin-allow-popups and
 *      CORP: same-site) ship site-wide with explicit cross-origin CORP
 *      exemptions for intentionally public embed, SDK, OG, badge, and open API
 *      endpoints.
 *   4. No World Hub page/component loads an external CDN script without
 *      SHA-384 SRI (`integrity` + `crossOrigin="anonymous"`), and jsDelivr
 *      remains narrowed to the pinned jsQR 1.4.0 path.
 *   5. `safeRedirectPath` rejects every open-redirect vector and is wired
 *      across `pages/auth/*` and `src/lib/clubInvite.js`.
 *   6. `package.json` carries zero floating `"latest"` / `"*"` dependency
 *      specifiers and no unexpected install-time lifecycle scripts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { isSafeRedirectPath, safeRedirectPath } from '../src/lib/security/safeRedirect.mjs';
import { isSafeRelativePath, authSwitchHref } from '../src/lib/clubInvite.js';
import { getServerSideProps as signinGssp } from '../pages/auth/signin.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const require = createRequire(import.meta.url);

async function loadNextConfig() {
  const mod = { exports: {} };
  runInNewContext(read('next.config.js'), {
    module: mod,
    require: (name) => name === '@ducanh2912/next-pwa'
      ? { default: () => (config) => config }
      : createRequire(path.join(ROOT, 'next.config.js'))(name),
    __dirname: ROOT,
    process,
    console,
  });
  return mod.exports;
}

function parseDirectives(policy) {
  const map = new Map();
  for (const part of String(policy).split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) map.set(name.toLowerCase(), values);
  }
  return map;
}

function resolveHeadersFor(rules, pathname) {
  const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');
  const resolved = new Map();
  for (const rule of rules) {
    if (pathToRegexp(rule.source).test(pathname)) {
      for (const h of rule.headers) {
        resolved.set(h.key.toLowerCase(), String(h.value));
      }
    }
  }
  return resolved;
}

test('1. enforced CSP promotes connect-src, img-src, frame-src, media-src, font-src and reconciles live violation hosts', async () => {
  const config = await loadNextConfig();
  const rules = await config.headers();
  const headers = resolveHeadersFor(rules, '/hub');
  const enforced = parseDirectives(headers.get('content-security-policy'));
  const reportOnly = parseDirectives(headers.get('content-security-policy-report-only'));

  // Promoted directives present in ENFORCED policy
  for (const name of [
    'script-src',
    'script-src-attr',
    'connect-src',
    'img-src',
    'frame-src',
    'media-src',
    'font-src',
    'worker-src',
    'object-src',
    'base-uri',
    'form-action',
    'frame-ancestors',
    'report-uri',
  ]) {
    assert.ok(enforced.has(name), `enforced CSP must declare ${name}`);
  }

  // Reconciled live production hosts + Club Commander Desktop localhost print bridge
  for (const host of ['https://api.pwnedpasswords.com', 'https://server.arcgisonline.com', 'http://127.0.0.1:18100', 'blob:', 'data:']) {
    assert.ok(enforced.get('connect-src').includes(host), `enforced connect-src must include ${host}`);
  }
  assert.deepEqual(
    enforced.get('connect-src').filter((v) => /^http:/i.test(v)),
    ['http://127.0.0.1:18100'],
    'enforced connect-src must strictly pin plaintext http: to http://127.0.0.1:18100 only',
  );
  assert.ok(enforced.get('img-src').includes('https://connect.facebook.net'), 'enforced img-src must include connect.facebook.net');
  assert.ok(enforced.get('img-src').includes('https://www.facebook.com'), 'enforced img-src must include www.facebook.com');
  assert.ok(enforced.get('frame-src').includes('https://www.facebook.com'), 'enforced frame-src must include www.facebook.com');
  assert.ok(enforced.get('font-src').includes('https://fonts.gstatic.com'), 'enforced font-src must include fonts.gstatic.com');
  assert.ok(enforced.get('media-src').includes('blob:'), 'enforced media-src must include blob:');
  assert.ok(
    enforced.get('media-src').includes('https://commander.smarter.poker'),
    'enforced media-src must allow https://commander.smarter.poker for proxied Commander announcements'
  );

  // Commander announcement audio proxy rewrite & origin-owned Cache-Control pin
  const vercelCfg = JSON.parse(read('vercel.json'));
  const rewrites = Array.isArray(vercelCfg.rewrites) ? vercelCfg.rewrites : [];
  assert.ok(
    rewrites.some(
      (r) => r.source === '/audio/announcements/:path*'
        && r.destination === 'https://commander.smarter.poker/audio/announcements/:path*'
    ),
    'vercel.json must proxy /audio/announcements/:path* to commander.smarter.poker'
  );
  assert.ok(
    !rewrites.some((r) => r.source === '/audio/:path*'),
    'vercel.json must not shadow World Hub local /audio/* files'
  );
  const vercelHeaders = Array.isArray(vercelCfg.headers) ? vercelCfg.headers : [];
  assert.ok(
    !vercelHeaders.some((h) => h.source === '/audio/(.*)'),
    'vercel.json must exclude /audio/announcements/ from the status-blind 30-day /audio/ Cache-Control override'
  );
  assert.ok(
    vercelHeaders.some((h) => h.source === '/audio/((?!announcements/).*)'),
    'vercel.json must scope the 30-day audio Cache-Control header to non-announcement local audio'
  );

  // Service worker must stay out of .mp3 range requests so 206 Partial Content audio never breaks
  const nextCfgSrc = read('next.config.js');
  assert.match(nextCfgSrc, /extendDefaultRuntimeCaching:\s*false/);
  const staticAssetsMatch = nextCfgSrc.match(/static-assets[\s\S]{0,400}/);
  assert.ok(!staticAssetsMatch || !/mp3/i.test(staticAssetsMatch[0]), 'static-assets CacheFirst rule must not intercept .mp3 audio');
  const workerSrc = read('worker/index.js');
  assert.ok(!workerSrc.includes('/audio/announcements'), 'worker/index.js must not intercept /audio/announcements/*');

  // form-action is path-scoped to Meta Pixel /tr only (never bare facebook.com or wildcard)
  assert.deepEqual(enforced.get('form-action'), [
    "'self'",
    'https://www.facebook.com/tr',
    'https://www.facebook.com/tr/',
  ]);

  // Enforced and Report-Only stay in exact lockstep on every promoted fetch directive
  for (const name of ['script-src', 'connect-src', 'img-src', 'frame-src', 'media-src', 'font-src', 'worker-src', 'form-action']) {
    assert.deepEqual(reportOnly.get(name), enforced.get(name), `report-only and enforced must agree on ${name}`);
  }
});

test('2. Pages Router 404 fix prevents App Router inline RSC scripts on /hub/diamond-arena and other SSR 404s', () => {
  const orbPage = read('pages/hub/[orbId].js');
  assert.match(orbPage, /import Custom404 from '\.\.\/404';/);
  assert.match(orbPage, /res\.statusCode = 404/);
  assert.match(orbPage, /notFoundPage:\s*true/);
  assert.doesNotMatch(orbPage, /return\s*\{[^}]*notFound:\s*true/);

  const patchNext = read('scripts/patch-next.js');
  assert.match(patchNext, /next-pages-404-precedence-patch\.cjs/);
  const { patchBaseServerSource, patchCompiledProdServerSource } = require('../scripts/next-pages-404-precedence-patch.cjs');

  for (const [rel, patcher] of [
    ['node_modules/next/dist/server/base-server.js', patchBaseServerSource],
    ['node_modules/next/dist/esm/server/base-server.js', patchBaseServerSource],
    ['node_modules/next/dist/compiled/next-server/server.runtime.prod.js', patchCompiledProdServerSource],
  ]) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    const raw = fs.readFileSync(abs, 'utf8');
    const first = patcher(raw);
    assert.ok(first.status === 'patched' || first.status === 'already-patched', `${rel}: unexpected status ${first.status}`);
    const second = patcher(first.source);
    assert.equal(second.changed, false, `${rel}: patch must be idempotent`);
    assert.ok(first.source.indexOf('/404') < first.source.indexOf('isAppPath: true') || first.source.includes('/*sp-pages-404-first*/'));
  }
});

test('3. COOP and CORP browser isolation headers apply site-wide with explicit cross-origin exemptions for public embeds/OG/APIs', async () => {
  const config = await loadNextConfig();
  const rules = await config.headers();

  for (const privateRoute of ['/', '/hub', '/hub/settings', '/auth/login', '/api/auth/front-door']) {
    const h = resolveHeadersFor(rules, privateRoute);
    assert.equal(h.get('cross-origin-opener-policy'), 'same-origin-allow-popups', `${privateRoute} sets COOP`);
    assert.equal(h.get('cross-origin-resource-policy'), 'same-site', `${privateRoute} sets CORP same-site`);
  }

  for (const publicCrossOriginRoute of [
    '/embed/poker-venue/bellagio',
    '/tools/poker-odds-calculator',
    '/embed-sdk.js',
    '/api/og/tool-card',
    '/api/seo/badge',
    '/api/seo/qr',
    '/api/news/email-image',
    '/api/ai/facts',
    '/api/datasets/catalog',
    '/api/feeds/research',
    '/api/mcp/index',
    '/api/stream/cmd',
    '/images/og-card.jpg',
    '/icons/smarter-crest-192.png',
  ]) {
    const h = resolveHeadersFor(rules, publicCrossOriginRoute);
    assert.equal(h.get('cross-origin-opener-policy'), 'same-origin-allow-popups', `${publicCrossOriginRoute} keeps COOP`);
    assert.equal(h.get('cross-origin-resource-policy'), 'cross-origin', `${publicCrossOriginRoute} allows cross-origin embedding`);
  }
});

test('4. jsDelivr stays narrowed to pinned jsQR 1.4.0 and no World Hub file loads an external CDN script without SHA-384 SRI', async () => {
  const config = await loadNextConfig();
  const rules = await config.headers();
  const enforced = parseDirectives(resolveHeadersFor(rules, '/hub').get('content-security-policy'));
  const scriptSrc = enforced.get('script-src');
  assert.ok(!scriptSrc.includes('https://cdn.jsdelivr.net'), 'bare cdn.jsdelivr.net origin must never return to script-src');
  assert.ok(scriptSrc.includes('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js'), 'immutable jsQR 1.4.0 SRI file is allowed on jsDelivr');
  assert.ok(scriptSrc.includes('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js'), 'legacy jsQR 1.4.0 path stays allowed during Commander cutover');

  const thirdPartyDoc = read('docs/security/THIRD-PARTY-SCRIPTS.md');
  assert.match(thirdPartyDoc, /sha384-b5Ya4Bq3qCyz39m2ISh\+4DxjAIljdeFwK\/BsXLuj9gugaNwAcj\/ia15fxNZL9Nlx/);

  const walk = (dir, out = []) => {
    for (const ent of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(rel, out);
      else if (/\.(js|jsx|ts|tsx|mjs)$/.test(ent.name)) out.push(rel);
    }
    return out;
  };
  const offenders = [];
  const cdnTagRe = /<[Ss]cript\b[^>]*src\s*=\s*["'`]https:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com)[^"'`]+["'`][^>]*>/g;
  for (const file of [...walk('pages'), ...walk('src')]) {
    const src = read(file);
    for (const m of src.matchAll(cdnTagRe)) {
      const tag = m[0];
      const hasSri = /integrity\s*=\s*["']sha384-[A-Za-z0-9+/=]+["']/.test(tag);
      const hasCors = /crossOrigin\s*=\s*["']anonymous["']/i.test(tag);
      if (!hasSri || !hasCors) offenders.push(`${file}: ${tag.slice(0, 120)}`);
    }
  }
  assert.deepEqual(offenders, [], 'external CDN <script>/<Script> tags must carry sha384 integrity and crossOrigin="anonymous"');
});

test('5. safeRedirectPath rejects every open-redirect bypass vector and pages/auth/* wire it', async () => {
  const vectors = [
    '',
    null,
    undefined,
    123,
    ['/hub'],
    'hub',
    'evil.com',
    '//evil.com',
    '///evil.com',
    '//smarter.poker/hub',
    '/\\evil.com',
    '/\\/evil.com',
    '/hub\\evil',
    'https://evil.com',
    'https://smarter.poker/hub',
    'http://evil.com/path',
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'blob:https://evil.com/1',
    '/\t/evil.com',
    '/\n/evil.com',
    '/\r/evil.com',
    '/hub\r\nSet-Cookie: a=1',
    ' /hub',
    '/hub ',
    '/hub\u0000',
    '/hub\u007f',
    '/hub\u2028/evil',
    '/%2f/evil.com',
    '/%2Fevil.com',
    '/%5cevil.com',
    '/hub%0d%0aInjected:1',
    '/hub%00',
    '/' + 'a'.repeat(3000),
  ];
  for (const bad of vectors) {
    assert.equal(isSafeRedirectPath(bad), false, `must reject ${JSON.stringify(bad)}`);
    assert.equal(safeRedirectPath(bad), '/hub', `must fall back to /hub for ${JSON.stringify(bad)}`);
    assert.equal(safeRedirectPath(bad, '/custom'), '/custom', `must honour custom fallback for ${JSON.stringify(bad)}`);
    assert.equal(isSafeRelativePath(bad), false, `clubInvite.isSafeRelativePath stays in parity for ${JSON.stringify(bad)}`);
  }

  const allowed = [
    '/',
    '/hub',
    '/hub/settings',
    '/hub/club-arena/invite/x?ref=1&i=ABCDEFG',
    '/hub/personal-assistant/review?hand=123&next=%2Fhub',
    '/tools/odds-calculator#chart',
    '/auth/reset-password',
  ];
  for (const ok of allowed) {
    assert.equal(isSafeRedirectPath(ok), true, `must allow ${ok}`);
    assert.equal(safeRedirectPath(ok), ok, `must preserve ${ok}`);
  }

  // authSwitchHref strips malicious redirect params while keeping valid ones
  assert.equal(authSwitchHref('/auth/login', { redirect: '//evil.com', invite: 'ABCDEFG' }), '/auth/login?invite=ABCDEFG');
  assert.equal(authSwitchHref('/auth/login', { returnTo: '/\\evil.com' }), '/auth/login');
  assert.equal(authSwitchHref('/auth/login', { returnTo: '/hub/settings' }), '/auth/login?redirect=%2Fhub%2Fsettings');

  // pages/auth/signin.js drops malicious redirect params on SSR redirect
  const badSignin = await signinGssp({
    query: {
      redirect: '//evil.com',
      next: '/\\evil.com',
      returnTo: 'javascript:alert(1)',
      callbackUrl: 'https://evil.com/phish',
      provider: 'google',
    },
  });
  assert.equal(badSignin.redirect.destination, '/auth/login?provider=google');

  const okSignin = await signinGssp({ query: { redirect: '/hub/settings', provider: 'google' } });
  assert.equal(okSignin.redirect.destination, '/auth/login?redirect=%2Fhub%2Fsettings&provider=google');

  // Every auth route reading redirect parameters imports safeRedirectPath
  for (const rel of [
    'pages/auth/signin.js',
    'pages/auth/login.js',
    'pages/auth/callback.js',
    'pages/auth/mfa.js',
    'pages/auth/signup.js',
  ]) {
    assert.match(read(rel), /safeRedirect\.mjs/, `${rel} must import src/lib/security/safeRedirect.mjs`);
  }
});

test('6. package.json has zero floating "latest" or "*" tags, lockfile stays synced, and lifecycle scripts are strictly allowlisted', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const FLOATING_RE = /^(?:latest|next|canary|alpha|beta|rc|\*|x|X|\s*)$/;

  const floating = [];
  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    for (const [name, spec] of Object.entries(pkg[section] || {})) {
      if (typeof spec !== 'string' || FLOATING_RE.test(spec.trim()) || /\b(?:latest|\*)\b/.test(spec)) {
        floating.push(`${section}.${name}=${JSON.stringify(spec)}`);
      }
    }
  }
  assert.deepEqual(floating, [], `floating dependency tags are forbidden in package.json: ${floating.join(', ')}`);

  // @supabase/ssr is pinned to exact semver and matches package-lock.json
  assert.match(pkg.dependencies['@supabase/ssr'], /^\d+\.\d+\.\d+$/, '@supabase/ssr must be pinned to an exact semver');
  assert.equal(
    lock.packages?.['']?.dependencies?.['@supabase/ssr'],
    pkg.dependencies['@supabase/ssr'],
    'package-lock.json root @supabase/ssr specifier must match package.json',
  );
  assert.equal(
    lock.packages?.['node_modules/@supabase/ssr']?.version,
    pkg.dependencies['@supabase/ssr'],
    '@supabase/ssr pin must match the installed lockfile version',
  );

  // Lifecycle script audit: no unreviewed install-time hooks
  const scripts = pkg.scripts || {};
  assert.equal(scripts.preinstall, undefined, 'preinstall lifecycle script is forbidden');
  assert.equal(scripts.install, undefined, 'install lifecycle script is forbidden');
  assert.equal(
    scripts.postinstall,
    'bash scripts/install-hooks.sh 2>/dev/null || true',
    'postinstall must stay limited to installing repo git hooks',
  );
  assert.equal(
    scripts.prepare,
    'git config core.hooksPath .husky 2>/dev/null || true',
    'prepare must stay limited to configuring core.hooksPath',
  );
});
