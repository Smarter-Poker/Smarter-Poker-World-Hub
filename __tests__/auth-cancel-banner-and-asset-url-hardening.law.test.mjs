/**
 * LAW: AUTH ERROR/CANCEL BANNER PERSISTENCE & REFERRAL ASSET URL HARDENING (2026-12-19)
 * ═══════════════════════════════════════════════════════════════════════════
 * Root-cause regression guards for two production defects caught by live
 * real-browser testing of https://smarter.poker/i/ZG9YGMZ:
 *
 *  1. Shallow `?authError=` cleanup on `/auth/signup` and `/auth/login`
 *     previously changed `router.asPath`, which caused `<PageErrorBoundary key={pageErrorBoundaryKey}>`
 *     in `pages/_app.js` to unmount and remount the page in 1 frame — wiping
 *     `infoNotice` (Facebook cancel notice), `error`, `errorDetail`, and
 *     prefilled lead inputs before the player could read them.
 *     Fix: `pageErrorBoundaryKey` pins `/auth/signup` and `/auth/login` to
 *     `resolvedPath` (the same proven pattern used for `/hub/bankroll-manager`,
 *     `/hub/reels`, and `/hub/personal-assistant/leaks`).
 *
 *  2. `enrichClubReferralHost` in `src/lib/signupReferralBinding.js` previously
 *     forwarded raw `clubLogoUrl` and `avatar_url` strings without scheme
 *     validation. Fix: `safePublicAssetUrl` strictly allows only `https:` URLs
 *     and safe root-relative `/...` paths (rejecting `javascript:`, `data:`,
 *     protocol-relative `//`, `http:`, and control characters).
 *
 *  3. Real mobile Chromium E2E (`e2e/meta-growth-hardening.spec.ts`) stays
 *     wired in `Required browser gates` so future remount or cancel-return
 *     regressions fail CI in a real browser.
 */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

import * as club from '../src/lib/clubInvite.js';
import * as arena from '../src/lib/growth/arenaReferral.mjs';
import * as pending from '../src/lib/pendingSignupCodes.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');

function read(rel) {
  return readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
}

function loadServerModule(relative, imports) {
  const source = read(relative);
  const js = ts.transpileModule(source, {
    fileName: 'module.tsx',
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(js, {
    module: mod,
    exports: mod.exports,
    Buffer,
    URL,
    URLSearchParams,
    Date,
    console,
    process: { env: { NODE_ENV: 'production', SIGNUP_REFERRAL_SIGNING_SECRET: 'unit-testing-only' } },
    require: (name) => imports[name] ?? require(name),
  });
  return mod.exports;
}

describe('Law 1: /auth/signup and /auth/login never remount on shallow ?authError= query cleanup', () => {
  test('pages/_app.js pageErrorBoundaryKey resolves /auth/signup and /auth/login to resolvedPath, not router.asPath', () => {
    const app = read('pages/_app.js');
    const match = app.match(/const pageErrorBoundaryKey = ([\s\S]*?);/);
    assert.ok(match, 'pages/_app.js must declare pageErrorBoundaryKey');
    const evalKey = new Function('resolvedPath', 'router', `return (${match[1]});`);

    assert.equal(
      evalKey('/auth/signup', { asPath: '/auth/signup?invite=ZG9YGMZ&authError=cancelled' }),
      '/auth/signup',
      'stripping ?authError=cancelled on /auth/signup must keep the same PageErrorBoundary key'
    );
    assert.equal(
      evalKey('/auth/signup', { asPath: '/auth/signup?invite=ZG9YGMZ' }),
      '/auth/signup',
      '/auth/signup before and after shallow router.replace must share the exact same key'
    );
    assert.equal(
      evalKey('/auth/login', { asPath: '/auth/login?authError=provider' }),
      '/auth/login',
      'stripping ?authError=provider on /auth/login must keep the same PageErrorBoundary key'
    );
    assert.equal(
      evalKey('/auth/login', { asPath: '/auth/login' }),
      '/auth/login'
    );
    // Unrelated routes keep full-URL boundary reset behavior
    assert.equal(
      evalKey('/hub/clubs', { asPath: '/hub/clubs?tab=my' }),
      '/hub/clubs?tab=my'
    );
  });
});

describe('Law 2: Referral club logo and host avatar URLs are strictly scheme-validated', () => {
  test('safePublicAssetUrl & enrichClubReferralHost allow HTTPS / root-relative and reject javascript:/data://http:', async () => {
    const db = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                full_name: 'Dan Bekavac',
                avatar_url: 'javascript:alert(1)',
                alias: 'KingFish',
                username: 'kingfish',
              },
            }),
          }),
        }),
      }),
    };
    const binding = loadServerModule('src/lib/signupReferralBinding.js', {
      '../../lib/supabaseAdmin': { getSupabaseAdmin: () => db },
      './clubInvite.js': club,
      './growth/arenaReferral.mjs': arena,
      './pendingSignupCodes.mjs': pending,
    });

    assert.equal(binding.safePublicAssetUrl('/hub/club-arena/images/kings-club-logo.png'), '/hub/club-arena/images/kings-club-logo.png');
    assert.equal(
      binding.safePublicAssetUrl('https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/avatars/a/avatar.jpg'),
      'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/avatars/a/avatar.jpg'
    );
    for (const bad of [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      '//evil.example/logo.png',
      'http://insecure.example/logo.png',
      '/bad\npath.png',
      '',
      null,
    ]) {
      assert.equal(binding.safePublicAssetUrl(bad), null, `must reject unsafe asset URL: ${String(bad)}`);
    }

    const enriched = await binding.enrichClubReferralHost({
      code: 'ZG9YGMZ',
      kind: 'club',
      playerNumber: '1',
      clubName: 'KINGS CLUB',
      clubLogoUrl: 'javascript:alert(2)',
    });
    assert.equal(enriched.inviterName, 'Dan Bekavac');
    assert.equal(enriched.clubLogoUrl, null, 'unsafe clubLogoUrl must be stripped to null');
    assert.equal(enriched.inviterAvatarUrl, undefined, 'unsafe DB avatar_url must not be attached');

    // Already-populated referral passed back from signed cookie is also sanitized
    const resanitized = await binding.enrichClubReferralHost({
      code: 'ZG9YGMZ',
      kind: 'club',
      playerNumber: '1',
      clubName: 'KINGS CLUB',
      clubLogoUrl: '//evil.example/x.png',
      inviterName: 'Dan Bekavac',
      inviterAvatarUrl: 'data:image/svg+xml,<svg/>',
    });
    assert.equal(resanitized.clubLogoUrl, null);
    assert.equal(resanitized.inviterAvatarUrl, null);
  });
});

describe('Law 3: Real-browser Playwright E2E guards Kings Club invite + cancel banner persistence', () => {
  test('e2e/meta-growth-hardening.spec.ts covers Kings Club invite branding and cancel-return banner survival', () => {
    const spec = read('e2e/meta-growth-hardening.spec.ts');
    assert.match(spec, /invite=ZG9YGMZ/);
    assert.match(spec, /club-invite-brand-card/);
    assert.match(spec, /signup-info-notice/);
    assert.match(spec, /\/auth\/login\?authError=provider/);
  });
});
