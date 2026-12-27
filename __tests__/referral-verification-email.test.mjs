import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emailReferralVerification, verificationEmail } from '../src/lib/referrals/verificationEmail.mjs';

function db({ notifications = [], profiles = [], notification_preferences = [], fail = null }) {
    const tables = { notifications, profiles, notification_preferences };
    return { from: (table) => {
        const tests = []; let patch = null;
        const q = { select: () => q, order: () => q, limit: () => q,
            eq: (c, v) => { tests.push((r) => (c === 'data->>source' ? r.data?.source : r[c]) === v); return q; },
            gte: (c, v) => { tests.push((r) => r[c] >= v); return q; },
            in: (c, v) => { tests.push((r) => v.includes(r[c])); return q; },
            update: (p) => { patch = p; return q; },
            then: (ok, no) => {
                if (fail === table) return Promise.resolve({ data: null, error: { message: 'down' } }).then(ok, no);
                const rows = tables[table].filter((r) => tests.every((t) => t(r)));
                if (patch) rows.forEach((r) => Object.assign(r, patch));
                return Promise.resolve({ data: rows, error: null }).then(ok, no);
            } };
        return q;
    } };
}
const now = Date.parse('2026-12-23T15:17:00Z');
const notice = (id, extra = {}, data = {}) => ({ id, user_id: id, type: 'bonus', action_url: '/hub/verify-phone', metadata: null,
    created_at: new Date(now - 60_000).toISOString(), data: { source: 'referral_verification', step: 'phone', ...data }, ...extra });
const person = (id, extra = {}) => ({ id, username: id, email: `${id}@x.test`, phone_verified: false, email_verified: false, ...extra });

test('each waiting player is emailed once, and nobody else', async () => {
    const all = ['waits', 'verified', 'muted', 'noemail', 'off', 'old', 'mail', 'done'];
    const sb = db({
        notifications: [notice('waits'), notice('verified'), notice('muted'), notice('noemail'), notice('off', {}, { turned_off: true }),
            notice('old', { created_at: new Date(now - 100 * 3_600_000).toISOString() }), notice('mail', { action_url: '/hub/club-arena/x' }, { step: 'email' }),
            notice('done', { metadata: { email_sent_at: 'x' } }), notice('boss', {}, { source: 'referral_verification_referrer' })],
        profiles: [...all, 'boss'].map((id) => person(id, id === 'verified' ? { phone_verified: true } : id === 'noemail' ? { email: null } : id === 'mail' ? { phone_verified: true } : {})),
        notification_preferences: [{ user_id: 'muted', mute_all: true }],
    });
    const sent = [];
    const run = () => emailReferralVerification(sb, { now, sendEmail: async (m) => { sent.push(m); return { ok: true }; } });
    assert.deepEqual(await run(), { emailed: 2, emailFailed: 0 });
    assert.deepEqual(sent.map((m) => m.to[0]), ['waits@x.test', 'mail@x.test']);
    assert.equal(sent[0].subject, 'Complete Your Verification By Verifying Your Phone Number');
    assert.match(sent[0].text, /https:\/\/smarter\.poker\/hub\/verify-phone/);
    assert.equal(sent[1].subject, 'Complete Your Verification By Verifying Your Email');
    assert.equal(sent[0].idempotencyKey, 'referral-verification:waits');
    assert.deepEqual(await run(), { emailed: 0, emailFailed: 0 });
});

test('a refused email is tried again next hour, and a failed read is reported', async () => {
    const sb = db({ notifications: [notice('waits')], profiles: [person('waits')] });
    assert.deepEqual(await emailReferralVerification(sb, { now, sendEmail: async () => ({ ok: false }) }), { emailed: 0, emailFailed: 1 });
    assert.deepEqual(await emailReferralVerification(sb, { now, sendEmail: async () => ({ ok: true }) }), { emailed: 1, emailFailed: 0 });
    await assert.rejects(emailReferralVerification(db({ notifications: [notice('a')], fail: 'notification_preferences' }), { now, sendEmail: async () => ({ ok: true }) }), /preferences: down/);
});

test('names are safe, and a placeholder name is not used', () => {
    assert.match(verificationEmail({ username: '<b>x', step: 'phone', path: '/hub/verify-phone' }).html, /&lt;b&gt;x/);
    assert.match(verificationEmail({ username: 'Player35c7cfd68', step: 'phone', path: '/hub/verify-phone' }).text, /^Hi there,/);
});

test('the hourly job sends them', () => {
    const job = readFileSync(new URL('../pages/api/cron/signup-welcome-back.js', import.meta.url), 'utf8');
    assert.ok(job.indexOf('await emailReferralVerification(sb') > job.indexOf("rpc('fn_send_referral_verification_reminders')"));
});
