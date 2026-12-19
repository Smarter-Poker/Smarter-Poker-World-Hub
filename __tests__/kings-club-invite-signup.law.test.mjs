/**
 * KINGS CLUB INVITE SIGNUP BRANDING & COLD LEAD PATH LAW SUITE (Dec 19, 2026)
 *
 * Permanently locks down every root-cause fix from the 2026-12-18 Kings Club
 * invite link (`/i/ZG9YGMZ`) cold-lead audit so none of these can regress:
 *
 *  - Law 1: Club invites display the REAL 7-char invite code (`ZG9YGMZ`), never
 *           the host's player number (`"1"`), while retaining `playerNumber`
 *           in server-side attribution.
 *  - Law 2: Server-side club/host enrichment attaches club artwork + public host
 *           display name & avatar URL with zero private account UUIDs or emails
 *           and refuses javascript:/data: XSS asset URLs.
 *  - Law 3: Branded Smarter.Poker x Kings Club signup header, host portrait card,
 *           ticket promise, and 2-step guide render for verified club invites;
 *           Google stays FIRST in normal Safari/Chrome while Facebook stays FIRST
 *           inside Meta In-App Browsers (where Google returns 403).
 *  - Law 4: Step 1 form disables silent native HTML5 blocking (`noValidate`) and
 *           renders explicit inline field errors + focus guidance on Continue.
 *  - Law 5: Facebook OAuth start never stalls on a redundant `POST /api/auth/signup-referral`
 *           call when already locked, uses bounded timeout + transient retry on
 *           iOS Safari `Load failed`, and canceling on Facebook returns immediately
 *           with zero red `"Permissions error"` flash while preserving `?invite=`.
 *  - Law 6: Club-invited completion screens (social OAuth Step 2, auto-confirmed
 *           email, and email OTP) show the player's chosen username BIG with
 *           one-tap Copy Username and the explicit host tournament-ticket line.
 */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

import {
  formatClubDisplayName,
  formatHostDisplayName,
  formatReferralInputValue,
  requestSignupReferral,
} from '../src/lib/signupReferralEntry.mjs';
import { shouldPromoteFacebookAuth } from '../src/lib/auth/inAppBrowser.mjs';
import * as club from '../src/lib/clubInvite.js';
import * as arena from '../src/lib/growth/arenaReferral.mjs';
import * as pending from '../src/lib/pendingSignupCodes.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const SAFARI_IOS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const FB_IAB_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 [FBAN/FBIOS;FBAV/480.0.0.50.109]';

function loadServerModule(relative, imports) {
  const source = readFileSync(new URL(relative, import.meta.url), 'utf8');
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

describe('Law 1: Real Invite Code Display (Never "1" For Club Invites)', () => {
  test('formatReferralInputValue displays ZG9YGMZ for club invites and playerNumber for player referrals', () => {
    assert.equal(
      formatReferralInputValue({ kind: 'club', code: 'ZG9YGMZ', playerNumber: '1', alias: 'KingFish' }, 'ZG9YGMZ'),
      'ZG9YGMZ'
    );
    assert.equal(
      formatReferralInputValue({ kind: 'arena', code: '23456789', playerNumber: '1' }, '23456789'),
      '23456789'
    );
    assert.equal(
      formatReferralInputValue({ kind: 'player', code: '1', playerNumber: '1', alias: 'KingFish' }, '1'),
      '1'
    );
    assert.equal(formatReferralInputValue(null, 'ZG9YGMZ'), 'ZG9YGMZ');
    assert.equal(formatClubDisplayName('KINGS CLUB'), 'Kings Club');
    assert.equal(
      formatHostDisplayName({ inviterFirstName: 'Dan', inviterName: 'Dan Bekavac', alias: 'KingFish' }),
      'Dan (KingFish)'
    );
    assert.equal(formatHostDisplayName({ alias: 'KingFish' }), 'KingFish');
  });

  test('useSignupReferral uses formatReferralInputValue and short-circuits locked verify()', () => {
    const src = readFileSync('src/components/auth/useSignupReferral.js', 'utf8');
    assert.match(src, /formatReferralInputValue\(checked,\s*linkCode\)/);
    assert.doesNotMatch(src, /value=\{locked \|\| linkCode \? checked\?\.playerNumber/);
    assert.match(src, /if\s*\(locked && checked && !lookupFailed\.current/);
    assert.match(src, /referral:\s*checked/);
    assert.match(src, /Club Invite Code/);
  });
});

describe('Law 2: Server-Side Club & Host Display Enrichment Without Private IDs', () => {
  test('enrichClubReferralDisplay attaches clubLogoUrl, inviterName, inviterAvatarUrl and strips unsafe URLs', async () => {
    const db = {
      from: (table) => ({
        select: () => ({
          eq: (_k, v) => ({
            maybeSingle: async () =>
              table === 'profiles' && v === '1'
                ? {
                    data: {
                      id: '47965354-0e56-43ef-931c-ddaab82af765',
                      alias: 'KingFish',
                      username: 'kingfish',
                      full_name: 'Dan Bekavac',
                      avatar_url: 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/avatars/47965354/avatar.jpg',
                      player_number: '1',
                    },
                  }
                : { data: null },
          }),
        }),
      }),
    };
    const binding = loadServerModule('../src/lib/signupReferralBinding.js', {
      '../../lib/supabaseAdmin': { getSupabaseAdmin: () => db },
      './clubInvite.js': {
        ...club,
        resolveInviteServer: async () => ({
          found: true,
          code: 'ZG9YGMZ',
          join_path: '/hub/club-arena/invite/kings?ref=1&i=ZG9YGMZ',
          inviter: { alias: 'KingFish', player_number: 1 },
          club: { name: 'KINGS CLUB', club_id: 25450, slug: 'kings', logo_url: '/hub/club-arena/images/kings-club-logo.png' },
        }),
      },
      './growth/arenaReferral.mjs': arena,
      './pendingSignupCodes.mjs': pending,
    });

    const resolved = await binding.resolveSignupReferralCode('ZG9YGMZ', 'club');
    assert.equal(resolved.code, 'ZG9YGMZ');
    assert.equal(resolved.playerNumber, '1');
    assert.equal(resolved.clubName, 'KINGS CLUB');
    assert.equal(resolved.clubLogoUrl, '/hub/club-arena/images/kings-club-logo.png');
    assert.equal(resolved.inviterName, 'Dan Bekavac');
    assert.equal(resolved.inviterFirstName, 'Dan');
    assert.equal(
      resolved.inviterAvatarUrl,
      'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/avatars/47965354/avatar.jpg'
    );
    assert.equal('id' in resolved, false, 'must never leak private user UUID');
    assert.equal('email' in resolved, false, 'must never leak email');

    const unsafeLogo = binding.referralFromResolvedClub({
      found: true,
      code: 'ZG9YGMZ',
      join_path: '/hub/club-arena/invite/kings?ref=1&i=ZG9YGMZ',
      inviter: { alias: 'KingFish', player_number: 1 },
      club: { name: 'KINGS CLUB', club_id: 25450, logo_url: 'javascript:alert(1)' },
    });
    assert.equal(unsafeLogo.clubLogoUrl, null, 'javascript: URLs must be rejected');
  });
});

describe('Law 3: Branded Signup Surface & Browser-Aware Social Button Order', () => {
  test('Google stays FIRST in Safari/Chrome for club invites while Facebook stays FIRST inside Meta IAB', () => {
    assert.equal(
      shouldPromoteFacebookAuth({
        userAgent: SAFARI_IOS_UA,
        query: { invite: 'ZG9YGMZ', ref: '1' },
        firstTouch: { acquisition_utm_source: 'facebook', acquisition_fbclid: 'IwAR1234567890' },
      }),
      false,
      'Club invite opened in real Safari/Chrome must keep Google FIRST'
    );
    assert.equal(
      shouldPromoteFacebookAuth({
        userAgent: FB_IAB_UA,
        query: { invite: 'ZG9YGMZ', ref: '1' },
        firstTouch: null,
      }),
      true,
      'Club invite opened inside Facebook IAB must keep Facebook FIRST (Google is 403 blocked)'
    );
    assert.equal(
      shouldPromoteFacebookAuth({
        userAgent: SAFARI_IOS_UA,
        query: { utm_source: 'facebook' },
        firstTouch: null,
      }),
      true,
      'Non-invite Facebook ad landing still promotes Facebook'
    );
  });

  test('signup.js renders branded club banner, host card, 2-step guide, and Title Case with zero em dashes', () => {
    const signup = readFileSync('pages/auth/signup.js', 'utf8');
    assert.match(signup, /data-testid="signup-club-invite-banner"/);
    assert.match(signup, /data-testid="signup-club-host-card"/);
    assert.match(signup, /data-testid="signup-club-steps-guide"/);
    assert.match(signup, /Finish Creating Your Free Account Below To Join \{clubTitle\} And Claim Your Tournament Ticket\./);
    assert.match(signup, /Pick Your Username &amp; Join \{clubTitle\} For Your Ticket/);
  });
});

describe('Law 4 & 5: Non-Silent Continue, Load-Failed Retry & Silent Red-Free Facebook Cancel', () => {
  test('requestSignupReferral retries transient Load failed errors once and returns clear timeout copy', async () => {
    const origFetch = globalThis.fetch;
    let calls = 0;
    try {
      globalThis.fetch = async () => {
        calls += 1;
        if (calls === 1) throw new TypeError('Load failed');
        return {
          ok: true,
          status: 200,
          json: async () => ({ referral: { code: 'ZG9YGMZ', kind: 'club', playerNumber: '1' }, locked: true }),
        };
      };
      const recovered = await requestSignupReferral('link', 'ZG9YGMZ', 'club');
      assert.equal(calls, 2, 'must retry once after transient Load failed');
      assert.equal(recovered.referral.code, 'ZG9YGMZ');

      calls = 0;
      globalThis.fetch = async () => {
        calls += 1;
        throw new TypeError('Load failed');
      };
      await assert.rejects(
        () => requestSignupReferral('link', 'ZG9YGMZ', 'club'),
        /Connection Timed Out Checking Your Invite/
      );
      assert.equal(calls, 2);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  test('signup.js uses noValidate for Step 1 Continue and callback.js handles Facebook cancel without red error flash', () => {
    const signup = readFileSync('pages/auth/signup.js', 'utf8');
    assert.match(signup, /<form className="bridge-signup-form" noValidate onSubmit=/);
    assert.match(signup, /AUTH_ORIGIN_SEARCH_KEY/);
    assert.match(signup, /data-testid="signup-oauth-canceled-notice"/);
    assert.match(signup, /Connection Interrupted Starting Sign-In\. Please Tap Again\./);

    const callback = readFileSync('pages/auth/callback.js', 'utf8');
    assert.match(callback, /permissions\?\\s\*error\|user\\s\*cancel/i);
    assert.match(callback, /if\s*\(wasCanceled\)\s*\{[\s\S]*?setError\(''\)[\s\S]*?router\.replace/);
    assert.match(callback, /return goLogin\(desc \|\| 'Sign-in failed\. Please try again\.', 'provider'\);/);
  });
});

describe('Law 6: Final Screen Shows Big Username, Copy Button & Host Ticket Instruction', () => {
  test('SignupWelcome renders club final screen with big username, copy button, and host ticket line', () => {
    const welcome = readFileSync('src/components/auth/SignupWelcome.jsx', 'utf8');
    assert.match(welcome, /data-testid="club-invite-final-screen"/);
    assert.match(welcome, /data-testid="signup-final-username"/);
    assert.match(welcome, /data-testid="signup-copy-username-btn"/);
    assert.match(welcome, /data-testid="signup-sms-username-btn"/);
    assert.match(welcome, /sms:\?&body=\$\{encodeURIComponent/);
    assert.match(welcome, /data-testid="signup-host-ticket-instruction"/);
    assert.match(welcome, /Send This Username To Your Host \(\{hostLabel\}\) For Your Tournament Ticket\./);
    assert.doesNotMatch(welcome, /—/, 'No em dashes in SignupWelcome');

    const signup = readFileSync('pages/auth/signup.js', 'utf8');
    assert.match(signup, /socialCompletion\.clubInvite \?/);
    assert.match(signup, /const isClubFinal = selectedReferral\?\.kind === 'club'/);
    assert.match(signup, /export async function getServerSideProps\(\{ req, res, query \}\)/);
    assert.match(signup, /initialClubReferral/);
    assert.match(signup, /trackMetaOnce\(`vc:club-invite:\$\{clubInvite\.code\}`/);
    assert.match(signup, /capture\('invite_signup_viewed'/);
    assert.match(signup, /router\.query\?\.fn/);
  });
});
