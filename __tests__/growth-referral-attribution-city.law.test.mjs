/**
 * Growth loop round 3: personal invite links, fraud guards, attribution
 * persistence, and the skippable city welcome.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    normalizePlayerInviteCode,
    playerInvitePath,
    playerInviteUrl,
    playerInviteSignupHref,
    codeFromJoinPath,
} from '../src/lib/growth/playerInviteLink.mjs';
import { referralFraudVerdict, phonesMatch, devicesOverlap } from '../src/lib/growth/referralFraud.mjs';
import { attributionRowFromMetadata, summarizeAttributionRows } from '../src/lib/growth/signupAttribution.mjs';
import { cityWelcomeDue, cleanCityName } from '../src/lib/growth/cityWelcome.mjs';
import { parseFirstTouch, recordFirstTouch, firstTouchMetadata } from '../src/lib/acquisition/firstTouch.mjs';
import { isInvitedDestination } from '../src/lib/firstStops.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('personal invite links use /join/<code> and still resolve to signup ref', () => {
    assert.equal(normalizePlayerInviteCode('0042'), '42');
    assert.equal(normalizePlayerInviteCode('sp-56737b'), 'SP-56737B');
    assert.equal(normalizePlayerInviteCode('WELCOME500'), null);
    assert.equal(playerInvitePath(42), '/join/42');
    assert.equal(playerInviteUrl('SP-56737B'), 'https://smarter.poker/join/SP-56737B');
    assert.equal(playerInviteSignupHref('42'), '/auth/signup?ref=42');
    assert.equal(codeFromJoinPath('/join/42'), '42');
    assert.equal(isInvitedDestination('/join/42'), true);
});

test('referral fraud guards refuse self, same phone, same device and the daily cap', () => {
    const base = {
        referrerId: 'a',
        refereeId: 'b',
        referrerPhone: '+15551212',
        refereePhone: '+15559876',
        referrerDevices: ['dev-1'],
        refereeDevices: ['dev-2'],
        paidToday: 0,
    };
    assert.deepEqual(referralFraudVerdict(base), { hold: false, reason: null });
    assert.equal(referralFraudVerdict({ ...base, refereeId: 'a' }).reason, 'self_referral');
    assert.equal(referralFraudVerdict({ ...base, refereePhone: '5551212' }).reason, 'same_phone');
    assert.equal(referralFraudVerdict({ ...base, refereeDevices: ['dev-1'] }).reason, 'same_device');
    assert.equal(referralFraudVerdict({ ...base, paidToday: 10 }).reason, 'daily_cap');
    assert.equal(phonesMatch('+1 (555) 1212', '5551212'), true);
    assert.equal(devicesOverlap(['x'], ['y']), false);
});

test('attribution persistence keeps landing, source and ref, and the report groups counts', () => {
    const row = attributionRowFromMetadata({
        acquisition_landing_path: '/join',
        acquisition_utm_source: 'Member_Share',
        acquisition_utm_medium: 'referral',
        acquisition_referrer: 'https://www.facebook.com/story',
        acquisition_ref_code: '42',
    });
    assert.equal(row.landing_path, '/join');
    assert.equal(row.utm_source, 'member_share');
    assert.equal(row.referrer_host, 'facebook.com');
    assert.equal(row.ref_code, '42');
    const summary = summarizeAttributionRows([
        { landing_path: '/join', utm_source: 'member_share' },
        { landing_path: '/join', utm_source: 'member_share' },
        { landing_path: '/daily-tournaments', referrer_host: 'google.com' },
    ]);
    assert.equal(summary.total, 3);
    assert.equal(summary.byLanding[0].key, '/join');
    assert.equal(summary.byLanding[0].count, 2);
});

test('first touch stores /join without the invite code and keeps the ref separately', () => {
    const store = new Map();
    const win = {
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
        },
        location: { pathname: '/join/42', search: '?utm_source=member_share&utm_medium=referral', protocol: 'https:' },
        document: { cookie: '', referrer: 'https://facebook.com/' },
    };
    recordFirstTouch(win, Date.parse('2026-12-27T18:00:00Z'));
    const meta = firstTouchMetadata(win, Date.parse('2026-12-27T18:00:01Z'));
    assert.equal(meta.acquisition_landing_path, '/join');
    assert.equal(meta.acquisition_ref_code, '42');
    assert.equal(parseFirstTouch('?utm_source=member_share', '/join/42', 0, '').landing_path, '/join');
});

test('city welcome is skippable and never due while a first screen is pending', () => {
    const user = { id: 'u1', created_at: new Date().toISOString() };
    assert.equal(cityWelcomeDue({ user, city: '', firstScreenPending: true }), false);
    assert.equal(cityWelcomeDue({ user, city: 'Austin' }), false);
    assert.equal(cityWelcomeDue({ user, city: '', skipped: true }), false);
    assert.equal(cityWelcomeDue({ user, city: '' }), true);
    assert.equal(cleanCityName('Las Vegas'), 'Las Vegas');
    assert.equal(cleanCityName('<script>'), null);
});

test('wired pages and the settlement path stay on the real ledger', () => {
    assert.match(read('pages/join/[code].js'), /bindSignupReferral/);
    assert.match(read('pages/hub/invite.js'), /\/api\/social\/referral/);
    assert.match(read('pages/api/social/referral.js'), /playerInviteUrl/);
    assert.match(read('pages/api/growth/attribution.js'), /fn_growth_record_signup_attribution/);
    assert.match(read('pages/api/admin/signup-attribution.js'), /withAdminSecondFactor/);
    assert.match(read('src/lib/growth/settleReferralWithFraud.mjs'), /fn_settle_signup_referral/);
    assert.doesNotMatch(read('supabase/migrations/20261227191000_growth_referral_tables_rls.sql'), /CREATE OR REPLACE FUNCTION public\.fn_settle_signup_referral/);
    assert.match(read('supabase/migrations/20261227191000_growth_referral_tables_rls.sql'), /ENABLE ROW LEVEL SECURITY/);
    assert.match(read('src/config/diamondRewards.js'), /referrer: 500/);
    assert.match(read('src/config/diamondRewards.js'), /referee: 100/);
    assert.equal(read('public/start/lib/firstTouch.mjs'), read('src/lib/acquisition/firstTouch.mjs'));
    const firstTouchTest = read('__tests__/first-touch-attribution.test.mjs');
    assert.match(firstTouchTest, /acquisition_ref_code: '123'/);
    assert.match(firstTouchTest, /acquisition_referrer: 'chatgpt.com'/);
});
