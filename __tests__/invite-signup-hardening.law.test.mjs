/**
 * LAW: CLUB INVITE SIGNUP HARDENING & COLD-LEAD FUNNEL (2026-12-19)
 * ═══════════════════════════════════════════════════════════════════════════
 * Root-cause regression guards for every failure found in the live 2026-12-18
 * tap-through of https://smarter.poker/i/ZG9YGMZ -> /auth/signup:
 *
 *   1. Referral box showed "1" instead of "ZG9YGMZ":
 *      Root cause: useSignupReferral rendered `checked?.playerNumber` instead
 *      of `checked?.code`. Hardened: `checked?.code` MUST precede `playerNumber`.
 *
 *   2. Cold lead landed on bare "Create Free Account" with zero club/host/ticket context:
 *      Root cause: /auth/signup never consumed resolved club referral data or SSR'd it.
 *      Hardened: getServerSideProps hydrates initialClubReferral (zero 100ms flash),
 *      enrichClubReferralHost attaches host full_name + avatar_url + clubLogoUrl,
 *      and Step 1 / Step 2 render the branded Kings Club hero, host card, and ticket copy.
 *
 *   3. Continue button appeared silent when tapped on Step 1:
 *      Root cause: <form> lacked noValidate (native browser validation silently blocked
 *      onSubmit on mobile Safari) and had no busy state during referral verification.
 *      Hardened: noValidate, continuing state, focus-on-first-missing-field, and
 *      visible "Still Needed:" hint after tap.
 *
 *   4. Facebook OAuth stalled 10+ seconds and returned raw "Load failed":
 *      Root cause: handleOAuthSignIn re-fetched /api/auth/signup-referral even when
 *      already locked/verified, requestSignupReferral had no timeout/retry, and
 *      handleOAuthSignIn dumped raw Safari TypeError("Load failed") to the user.
 *      Hardened: locked referrals reuse cached result without network round-trip;
 *      requestSignupReferral has 6s AbortSignal.timeout + 1 retry; handleOAuthSignIn
 *      retries transient network errors once and renders friendly recovery copy.
 *
 *   5. Cancelling on Facebook flashed a giant red "Permissions error" page for 1.5s:
 *      Root cause: /auth/callback treated access_denied / Permissions error as a
 *      fatal provider error and waited 1500ms before bouncing without invite params.
 *      Hardened: isUserCancelledOAuth intercepts cancel, redirects immediately (0ms)
 *      preserving invite query params via AUTH_RETURN_SEARCH_KEY, and renders a calm
 *      neutral status notice (not role="alert").
 *
 *   6. Google was demoted below Facebook on SMS invite links:
 *      Root cause: promoteFacebook triggered on utm_source/fbclid even in normal
 *      Safari/Chrome where Google OAuth works best.
 *      Hardened: club invites keep Google FIRST unless iabInfo.googleBlocked is true.
 *
 *   7. Completion screen & retargeting:
 *      Hardened: club invite completion displays the player's username big with Copy
 *      + one-tap sms: host button + exact ticket instruction; Step 1 fires Meta Pixel
 *      ViewContent for retargeting; PostHog tracks step-by-step funnel milestones;
 *      ?fn=/?ln=/?email= pre-fill name/email from CRM SMS links.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    AUTH_ERROR_MESSAGES,
    AUTH_RETURN_SEARCH_KEY,
    isUserCancelledOAuth,
} from '../src/lib/authErrors.js';
import { requestSignupReferral } from '../src/lib/signupReferralEntry.mjs';

function read(rel) {
    return readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
}

test('Root Cause 1: referral box ALWAYS prioritizes real invite code over playerNumber', () => {
    const src = read('src/components/auth/useSignupReferral.js');
    const codeIdx = src.indexOf('checked?.code');
    const numIdx = src.indexOf('checked?.playerNumber');
    assert.ok(codeIdx > 0 && numIdx > codeIdx, 'checked?.code must precede checked?.playerNumber in displayCode');
    assert.match(src, /export default function useSignupReferral\(router, initialReferral = null\)/);
});

test('Root Cause 2: /auth/signup SSRs initialClubReferral and enriches host full_name + avatar_url', () => {
    const signup = read('pages/auth/signup.js');
    assert.match(signup, /export async function getServerSideProps\(\{ req, res, query \}\)/);
    assert.match(signup, /initialClubReferral/);
    assert.match(signup, /useSignupReferral\(router, initialClubReferral\)/);

    const binding = read('src/lib/signupReferralBinding.js');
    assert.match(binding, /export async function enrichClubReferralHost\(referral\)/);
    assert.match(binding, /clubLogoUrl:\s*raw\.club\?\.logo_url \|\| null/);
    assert.match(binding, /select\('full_name,avatar_url,alias,username'\)/);
});

test('Root Cause 3: Step 1 form uses noValidate, focuses first missing field, and shows busy state', () => {
    const signup = read('pages/auth/signup.js');
    assert.match(signup, /<form className="bridge-signup-form" noValidate/);
    assert.match(signup, /const \[continuing, setContinuing\] = useState\(false\)/);
    assert.match(signup, /const \[step1Attempted, setStep1Attempted\] = useState\(false\)/);
    assert.match(signup, /firstMissingId/);
    assert.match(signup, /continuing \? 'Checking…' : 'Continue'/);
    // Live check 2026-12-19 showed "Still Needed" twice: the alert and the hint. One message only.
    assert.match(signup, /formStep === 1 && step1Attempted && accountMissing\.length > 0 && !error &&/);
});

test('Root Cause 4: requestSignupReferral retries once on Safari Load failed and OAuth reuses locked referral', async () => {
    const originalFetch = globalThis.fetch;
    let attempts = 0;
    globalThis.fetch = async () => {
        attempts++;
        if (attempts === 1) throw new TypeError('Load failed');
        return {
            ok: true,
            status: 200,
            json: async () => ({ referral: { code: 'ZG9YGMZ', kind: 'club', playerNumber: '1' }, locked: true }),
        };
    };
    try {
        const res = await requestSignupReferral('link', 'ZG9YGMZ', 'club');
        assert.equal(attempts, 2, 'must retry once on transient Load failed');
        assert.equal(res.referral.code, 'ZG9YGMZ');
    } finally {
        globalThis.fetch = originalFetch;
    }

    const signup = read('pages/auth/signup.js');
    assert.match(signup, /referralEntry\.locked && referralEntry\.referral/);
    assert.match(signup, /isLoadFail/);
    assert.match(signup, /Could Not Reach \$\{providerLabel\}/);
});

test('Root Cause 5: OAuth cancel returns immediately (0ms) with preserved query and calm status notice', () => {
    assert.equal(AUTH_RETURN_SEARCH_KEY, 'oauth_return_search');
    assert.ok(AUTH_ERROR_MESSAGES.cancelled);
    for (const [err, desc] of [
        ['access_denied', 'Permissions error'],
        ['access_denied', ''],
        ['user_cancelled', ''],
        ['server_error', 'Permissions error'],
        ['provider', 'User denied access'],
    ]) {
        assert.equal(isUserCancelledOAuth(err, desc), true, `should classify (${err}, ${desc}) as cancelled`);
    }
    assert.equal(isUserCancelledOAuth('server_error', 'Unable to exchange external code'), false);

    const cb = read('pages/auth/callback.js');
    const cancelIdx = cb.indexOf('isUserCancelledOAuth(providerError, desc)');
    const goLoginIdx = cb.indexOf("return goLogin(desc || 'Sign-in failed. Please try again.', 'provider')");
    assert.ok(cancelIdx > 0 && cancelIdx < goLoginIdx, 'cancel check must execute before fatal goLogin red error');
    assert.match(cb, /sessionStorage\.getItem\(AUTH_RETURN_SEARCH_KEY\)/);
    assert.match(cb, /router\.replace\(`\$\{dest\}\$\{preservedSearch\}`\)/);

    const signup = read('pages/auth/signup.js');
    assert.match(signup, /data-testid="signup-info-notice"/);
    assert.match(signup, /if \(code === 'cancelled'\)/);
});

test('Root Cause 6: club invites keep Google FIRST unless Google is hard-blocked by an embedded WebView', () => {
    const signup = read('pages/auth/signup.js');
    assert.match(signup, /const facebookFirst = clubReferral \? Boolean\(iabInfo\.googleBlocked\) : promoteFacebook;/);
});

test('Root Cause 7 & Phase 2: completion screen has big username, Copy, one-tap sms: button, SMS prefill, and Meta ViewContent retargeting', () => {
    const signup = read('pages/auth/signup.js');
    assert.match(signup, /data-testid="club-invite-username"/);
    assert.match(signup, /data-testid="club-invite-dm-btn"/);
    assert.match(signup, /data-testid="club-invite-sms-btn"/);
    assert.match(signup, /href=\{`sms:\$\{hostSmsNumber\}\?&body=\$\{encodeURIComponent/);
    assert.match(signup, /href=\{`\/hub\/messenger\?recipientId=/);
    const promoSrc = read('src/lib/clubInvitePromo.mjs');
    assert.match(promoSrc, /Send This Username To Your Host/);
    assert.match(signup, /resolveClubInvitePromo/);
    assert.match(signup, /const prefill = initialPrefill \|\| \{/);
    assert.match(signup, /trackMetaOnce\(`vc:club-invite:\$\{clubReferral\.code\}`/);
    assert.match(signup, /capture\('invite_signup_viewed'/);
    assert.match(signup, /capture\('invite_signup_step2_reached'/);
    assert.match(signup, /capture\('invite_signup_completed'/);
});

test('getServerSideProps on /auth/signup dynamically imports signupReferralBinding and fails open to null', () => {
    const signup = read('pages/auth/signup.js');
    assert.match(signup, /export async function getServerSideProps\(\{ req, res, query \}\)/);
    assert.match(signup, /await import\('\.\.\/\.\.\/src\/lib\/signupReferralBinding'\)/);
    assert.match(signup, /return \{ props: \{ initialClubReferral: null, initialPrefill, initialGeo \} \};/);
});
