import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AUTH_ERROR_MESSAGES, AUTH_RETURN_SEARCH_KEY, isUserCancelledOAuth } from '../src/lib/authErrors.js';

function read(rel) {
    return readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
}

test('club invite resolution enriches host name, avatar, and club logo', () => {
    const binding = read('src/lib/signupReferralBinding.js');
    assert.match(binding, /clubLogoUrl:\s*raw\.club\?\.logo_url \|\| null/);
    assert.match(binding, /export async function enrichClubReferralHost\(referral\)/);
    assert.match(binding, /select\('full_name,avatar_url,alias,username'\)/);
    assert.match(binding, /inviterName/);
    assert.match(binding, /inviterAvatarUrl/);

    const invitePage = read('pages/i/[code].js');
    assert.match(invitePage, /enrichClubReferralHost/);

    const api = read('pages/api/auth/signup-referral.js');
    assert.match(api, /enrichClubReferralHost/);
});

test('useSignupReferral displays the real invite code (ZG9YGMZ) instead of player number 1', () => {
    const src = read('src/components/auth/useSignupReferral.js');
    assert.match(src, /checked\?\.code \|\| linkCode \|\| checked\?\.playerNumber/);
    assert.doesNotMatch(src, /value=\{locked \|\| linkCode \? checked\?\.playerNumber \|\| '' : value\}/);
    assert.match(src, /referral:\s*checked/);
    assert.match(src, /if \(locked && checked && !lookupFailed\.current\) return checked;/);
});

test('Facebook cancel (access_denied / Permissions error) is classified as user-cancelled and returns immediately', () => {
    assert.equal(AUTH_RETURN_SEARCH_KEY, 'oauth_return_search');
    assert.ok(AUTH_ERROR_MESSAGES.cancelled);
    assert.equal(isUserCancelledOAuth('access_denied', 'Permissions error'), true);
    assert.equal(isUserCancelledOAuth('server_error', 'Permissions error'), true);
    assert.equal(isUserCancelledOAuth('user_cancelled', ''), true);
    assert.equal(isUserCancelledOAuth('server_error', 'Unable to exchange external code'), false);

    const callbackSrc = read('pages/auth/callback.js');
    assert.match(callbackSrc, /isUserCancelledOAuth\(providerError, desc\)/);
    assert.match(callbackSrc, /authError=cancelled/);
});

test('signup page brands club invite, shows host card, keeps Google first, fixes Continue, and shows ticket username screen', () => {
    const src = read('pages/auth/signup.js');
    assert.match(src, /Join \$\{clubDisplayName\} On Smarter\.Poker/);
    assert.match(src, /data-testid="club-invite-brand-card"/);
    assert.match(src, /data-testid="club-invite-host"/);
    assert.match(src, /data-testid="club-invite-step-note"/);
    assert.match(src, /const facebookFirst = clubReferral \? Boolean\(iabInfo\.googleBlocked\) : promoteFacebook;/);
    assert.match(src, /<form className="bridge-signup-form" noValidate/);
    assert.match(src, /data-testid="club-invite-complete"/);
    const promoSrc = read('src/lib/clubInvitePromo.mjs');
    assert.match(promoSrc, /Send This Username To Your Host/);
    assert.match(src, /resolveClubInvitePromo/);
    assert.match(src, /Could Not Reach \$\{providerLabel\}/);
});
