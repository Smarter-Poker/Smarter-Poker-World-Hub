// LAW: THE WHOLE SIGNUP IS WALKED EVERY DAY, AND THE WALK CAN NEVER BE PAID (2026-12-31).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIVE_ART, checkLivePages, sweepOldProbeAccounts, walkSignupChain } from '../src/lib/signupChainProbe.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const EMAIL = 'signup-probe-1-abc@example.invalid';

/** A database that answers as the live one does, with parts that can be broken. */
function database(broken = {}) {
    const user = { id: 'u1', email: EMAIL, app_metadata: { provider: 'email' }, email_confirmed_at: null };
    const profile = { phone_verified: false, email_verified: false };
    const asked = [];
    const row = { eq: () => row, select: () => row, maybeSingle: async () => ({ data: { ...profile }, error: null }) };
    return {
        asked,
        auth: { admin: { updateUserById: async (_id, change) => {
            if (change.app_metadata && !broken.provider) user.app_metadata = { ...user.app_metadata, ...change.app_metadata };
            if (change.email_confirm) { user.email_confirmed_at = 'now'; if (!broken.sync) profile.email_verified = true; }
            return { data: { user: { ...user } }, error: null };
        } } },
        from: () => ({ update: (change) => { if (!broken.phone) Object.assign(profile, change); return row; }, select: () => row }),
        rpc: async (name) => {
            if (name !== 'fn_ca_signup_bonus') return broken.frozenError ? { data: null, error: { message: 'x' } } : { data: broken.frozen === true, error: null };
            asked.push(name);
            if (broken.pays) return { data: { success: true, status: 'granted', amount: 25 } };
            if (!profile.phone_verified && !broken.phoneGate) return { data: { success: false, status: 'phone_not_verified', amount: 0 } };
            if (!profile.email_verified && !broken.emailGate) return { data: { success: false, status: 'email_not_verified', amount: 0 } };
            return { data: { success: false, status: 'ineligible_account', amount: 0 } };
        },
    };
}
const walk = (broken) => walkSignupChain(database(broken), { userId: 'u1', email: EMAIL });
const brokenSteps = (checks) => Object.keys(checks).filter((k) => checks[k].ok === false);

test('a healthy chain passes every step', async () => {
    const checks = await walk();
    assert.deepEqual(Object.keys(checks), ['chain_account', 'chips_need_the_phone', 'phone_verified', 'chips_need_the_email', 'email_verified', 'chips_open_when_both_are_proven']);
    assert.ok(Object.values(checks).every((c) => c.ok === true));
});

test('each broken step is the one named', async () => {
    for (const [broken, step] of [['provider', 'chain_account'], ['phoneGate', 'chips_need_the_phone'], ['phone', 'phone_verified'],
        ['emailGate', 'chips_need_the_email'], ['sync', 'email_verified'], ['pays', 'chips_need_the_phone'], ['frozenError', 'chips_open_when_both_are_proven']]) {
        assert.deepEqual(brokenSteps(await walk({ [broken]: true })), [step], broken);
    }
});

test('in a break the last step is not asked and not called passed', async () => {
    const db = database({ frozen: true });
    const checks = await walkSignupChain(db, { userId: 'u1', email: EMAIL });
    assert.equal(db.asked.length, 2);
    assert.equal(checks.chips_open_when_both_are_proven.ok, null);
});

test('only a probe address is ever walked or swept', async () => {
    const db = database();
    const checks = await walkSignupChain(db, { userId: 'u1', email: 'player@gmail.com' });
    assert.deepEqual([brokenSteps(checks), db.asked.length], [['chain_account'], 0]);
    const gone = [];
    const q = { like: () => q, lt: () => q, order: () => q, limit: async () => ({ data: [{ id: 'a', email: EMAIL }, { id: 'b', email: 'signup-probe-fan@example.com' }] }) };
    const out = await sweepOldProbeAccounts({ from: () => ({ select: () => q }), auth: { admin: { deleteUser: async (id) => { gone.push(id); return {}; } } } });
    assert.deepEqual([gone, out.deleted], [['a'], 1]);
});

test('the live page and every picture on it are checked', async () => {
    const jsx = read('src/components/gates/VerifyRewardScene.jsx');
    assert.deepEqual([...LIVE_ART], [...jsx.matchAll(/src: '(\/images\/[^']+)'/g)].map((m) => m[1]));
    const site = (bad) => async (url) => new Response(url.includes('verify-phone') ? '<script src="/_next/static/chunks/pages/hub/verify-phone-1a.js">' : 'x', {
        status: bad && url.endsWith(bad) ? 404 : 200, headers: { 'content-type': url.endsWith('.webp') ? 'image/webp' : 'text/html; charset=utf-8' } });
    assert.ok(Object.values(await checkLivePages({ fetchImpl: site() })).every((c) => c.ok));
    assert.equal((await checkLivePages({ fetchImpl: site(LIVE_ART[2]) })).verify_art_live.ok, false);
    assert.equal((await checkLivePages({ fetchImpl: site('/hub/verify-phone') })).verify_page_live.ok, false);
});

test('the probe walks it daily, sends nothing, pays nothing and deletes the account', () => {
    const probe = read('pages/api/cron/signup-probe.js');
    const chain = read('src/lib/signupChainProbe.mjs');
    assert.match(probe, /walkSignupChain\(admin[\s\S]*finally \{[\s\S]*deleteThrowaway\(admin, probeUserId\)/);
    assert.match(probe, /email_confirm: false/);
    assert.doesNotMatch(chain + probe, /fn_promo_disburse|award_diamonds|sendTransactionalEmail|twilio|phone: /i);
});
