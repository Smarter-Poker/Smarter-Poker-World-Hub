/**
 * SMS backup for important notices no device displayed, and send-path
 * retirement of silently dead Web Push subscriptions (2026-12-11).
 *
 * Runs the real modules against a fake database and a FAKE Twilio sender:
 * nothing here can reach a phone. The SQL half (candidates, one claim per
 * notice, daily cap, finish-once, receipt gap) is proven natively in Club
 * Arena scripts/ci/test-notice-sms-backup.py.
 *
 * Run: node --test __tests__/notice-sms-backup.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { dispatchNoticeSmsBackups, smsDeclineReason, dialable } from '../src/lib/push/sms-backup.mjs';
import { RULES, WAIT_MINUTES, MAX_AGE_MINUTES, DAILY_CAP, smsBackupBody } from '../src/config/smsBackupNotices.mjs';
import { notePushAccepted, THRESHOLD, MIN_SPAN_HOURS } from '../src/lib/push/receipt-gap.mjs';
import { isSystemRetirement, isDeadEndpointReason, endpointIsExpired, hasRepairableEnrollment } from '../src/lib/push/subscription-repair.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OP = '10000000-0000-4000-8000-000000000001';
const OTHER = '10000000-0000-4000-8000-000000000002';
const NOON_CHICAGO = new Date('2026-12-11T18:00:00Z');
const MIDNIGHT_CHICAGO = new Date('2026-12-12T06:00:00Z');

function candidate(n, over = {}) {
    return {
        push_outbox_id: `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`,
        recipient_user_id: OP, event: 'club_join_request', title: 'New Join Request',
        body: 'Ace requested to join KINGS CLUB.', url: '/hub/club-arena/clubs/x', phone: '+15550000001',
        push_status: 'skipped', ...over,
    };
}

/** A fake Supabase client recording every RPC; claims behave like the SQL. */
function fakeDb({ candidates = [], prefs = [], prefsError = null, candidatesError = null, claimed = new Set() } = {}) {
    const calls = [];
    const finishes = [];
    let n = 0;
    return {
        calls, finishes,
        rpc: async (name, args) => {
            calls.push([name, args]);
            if (name === 'fn_notice_sms_backup_candidates') return { data: candidatesError ? null : candidates, error: candidatesError };
            if (name === 'fn_claim_notice_sms_backup') {
                if (claimed.has(args.p_push_outbox_id)) return { data: { ok: false, result: 'already_decided' }, error: null };
                claimed.add(args.p_push_outbox_id);
                if (args.p_decline_reason) return { data: { ok: true, result: 'declined', reason: args.p_decline_reason, backup_id: `b${++n}` }, error: null };
                return { data: { ok: true, result: 'sending', backup_id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` }, error: null };
            }
            if (name === 'fn_finish_notice_sms_backup') { finishes.push(args); return { data: true, error: null }; }
            return { data: null, error: { message: `unexpected rpc ${name}` } };
        },
        from: (table) => {
            assert.equal(table, 'notification_preferences');
            return { select: () => ({ in: async () => ({ data: prefsError ? null : prefs, error: prefsError }) }) };
        },
    };
}

function fakeTwilio(result = { ok: true, id: 'SM00000000000000000000000000000001' }) {
    const sent = [];
    const send = async (body, opts) => { sent.push({ body, to: opts.to }); return typeof result === 'function' ? result() : result; };
    send.sent = sent;
    return send;
}

test('the reviewed config: rules passed to SQL, 5 minute wait, 60 minute ceiling, cap 3', () => {
    assert.equal(WAIT_MINUTES, 5);
    assert.equal(MAX_AGE_MINUTES, 60);
    assert.equal(DAILY_CAP, 3);
    for (const event of ['club_join_request', 'chip_transfer_received', 'tournament_cash']) {
        assert.ok(Object.prototype.hasOwnProperty.call(RULES, event), event);
    }
    for (const event of ['club_invite_signup', 'club_invite_joined', 'member_joined']) {
        assert.equal(Object.hasOwn(RULES, event), false, 'no second alert by SMS for ' + event);
    }
    assert.equal(RULES.chip_transfer_received.min_amount, 500);
    assert.equal(RULES.tournament_cash.min_amount, 25);
    assert.ok(!('promo_play_through' in RULES));
});

test('a notice no device displayed is texted once, through the fake sender, and recorded sent', async () => {
    const db = fakeDb({ candidates: [candidate(1)] });
    const twilio = fakeTwilio();
    const s = await dispatchNoticeSmsBackups(db, { sendSms: twilio, now: () => NOON_CHICAGO });
    assert.deepEqual([s.candidates, s.sent, s.declined, s.failed], [1, 1, 0, 0]);
    assert.equal(twilio.sent.length, 1);
    assert.equal(twilio.sent[0].to, '+15550000001');
    assert.match(twilio.sent[0].body, /^Smarter\.Poker: New Join Request - Ace requested/);
    assert.match(twilio.sent[0].body, /https:\/\/smarter\.poker\/hub\/club-arena\/clubs\/x Reply STOP to opt out\.$/);
    const [, cand] = db.calls[0];
    assert.equal(cand.p_wait_minutes, 5);
    assert.deepEqual(cand.p_rules, RULES);
    const claim = db.calls.find(([n]) => n === 'fn_claim_notice_sms_backup')[1];
    assert.equal(claim.p_decline_reason, null);
    assert.equal(claim.p_daily_cap, 3);
    assert.equal(db.finishes[0].p_status, 'sent');
    assert.equal(db.finishes[0].p_provider_message_id, 'SM00000000000000000000000000000001');
});

test('a retry of the same notice never sends a second text', async () => {
    const claimed = new Set();
    const twilio = fakeTwilio();
    await dispatchNoticeSmsBackups(fakeDb({ candidates: [candidate(1)], claimed }), { sendSms: twilio, now: () => NOON_CHICAGO });
    const again = await dispatchNoticeSmsBackups(fakeDb({ candidates: [candidate(1)], claimed }), { sendSms: twilio, now: () => NOON_CHICAGO });
    assert.equal(twilio.sent.length, 1);
    assert.equal(again.sent, 0);
});

test('preferences: sms off, mute all, the event type off and quiet hours are declined and recorded, never texted', async () => {
    const cases = [
        [{ user_id: OP, sms_enabled: false }, 'sms_disabled'],
        [{ user_id: OP, mute_all: true }, 'mute_all'],
        [{ user_id: OP, quiet_hours_start: 11, quiet_hours_end: 13, quiet_hours_tz: 'America/Chicago' }, 'quiet_hours'],
    ];
    for (const [pref, reason] of cases) {
        const db = fakeDb({ candidates: [candidate(1)], prefs: [pref] });
        const twilio = fakeTwilio();
        const expected = reason;
        await dispatchNoticeSmsBackups(db, { sendSms: twilio, now: () => NOON_CHICAGO });
        assert.equal(twilio.sent.length, 0, JSON.stringify(pref));
        assert.equal(db.calls.find(([n]) => n === 'fn_claim_notice_sms_backup')[1].p_decline_reason, expected);
    }
});

test('the person\'s own per-type push choice is honoured for an event that has one', () => {
    assert.equal(smsDeclineReason({ push_type_prefs: { new_message: false } }, 'new_message', NOON_CHICAGO), 'type_disabled');
    assert.equal(smsDeclineReason({ push_type_prefs: { new_message: true } }, 'new_message', NOON_CHICAGO), null);
});

test('no preferences row: platform quiet hours 22:00-08:00 Chicago apply; daytime is allowed', () => {
    assert.equal(smsDeclineReason(null, 'club_invite_joined', NOON_CHICAGO), null);
    assert.equal(smsDeclineReason(null, 'club_invite_joined', MIDNIGHT_CHICAGO), 'quiet_hours');
    // The person's own window wins over the default.
    assert.equal(smsDeclineReason({ quiet_hours_start: 1, quiet_hours_end: 2, quiet_hours_tz: 'America/Chicago' }, 'club_invite_joined', MIDNIGHT_CHICAGO), null);
});

test('a failed preference read texts nobody that pass', async () => {
    const twilio = fakeTwilio();
    const s = await dispatchNoticeSmsBackups(fakeDb({ candidates: [candidate(1)], prefsError: { message: 'x' } }), { sendSms: twilio, now: () => NOON_CHICAGO });
    assert.equal(twilio.sent.length, 0);
    assert.equal(s.skipped, 1);
    assert.deepEqual(s.errors, ['preferences_unavailable']);
});

test('an undialable phone and a phone shared by two accounts are declined, not texted twice', async () => {
    const db = fakeDb({ candidates: [candidate(1, { phone: '0123' }), candidate(2), candidate(3, { recipient_user_id: OTHER })] });
    const twilio = fakeTwilio();
    await dispatchNoticeSmsBackups(db, { sendSms: twilio, now: () => NOON_CHICAGO });
    assert.equal(twilio.sent.length, 1);
    const reasons = db.calls.filter(([n]) => n === 'fn_claim_notice_sms_backup').map(([, a]) => a.p_decline_reason);
    assert.deepEqual(reasons, ['undialable', null, 'duplicate_phone']);
});

test('provider outcomes: a refusal is failed, a timeout is unconfirmed and never resent, a throw is failed', async () => {
    for (const [result, status] of [
        [{ ok: false, error: 'twilio 400: invalid' }, 'failed'],
        [{ ok: false, suppressed: true, error: 'number refused by the carrier (suppressed)' }, 'failed'],
        [{ ok: false, error: 'twilio threw: The operation was aborted due to timeout' }, 'unconfirmed'],
        [() => { throw new Error('boom'); }, 'failed'],
    ]) {
        const db = fakeDb({ candidates: [candidate(1)] });
        const s = await dispatchNoticeSmsBackups(db, { sendSms: fakeTwilio(result), now: () => NOON_CHICAGO });
        assert.equal(db.finishes[0].p_status, status);
        assert.equal(s[status], 1);
    }
});

test('the dispatcher never throws: missing RPC, missing sender, past deadline', async () => {
    const s1 = await dispatchNoticeSmsBackups(fakeDb({ candidatesError: { message: 'function does not exist' } }), { sendSms: fakeTwilio() });
    assert.match(s1.errors[0], /^candidates:/);
    const s2 = await dispatchNoticeSmsBackups(null, { sendSms: fakeTwilio() });
    assert.deepEqual(s2.errors, ['not_configured']);
    const twilio = fakeTwilio();
    const s3 = await dispatchNoticeSmsBackups(fakeDb({ candidates: [candidate(1)] }), { sendSms: twilio, deadline: Date.now() - 1, now: () => NOON_CHICAGO });
    assert.equal(twilio.sent.length, 0);
    assert.equal(s3.skipped, 1);
});

test('the text is bounded, carries an absolute smarter.poker link and the STOP line', () => {
    const t = smsBackupBody({ title: 'x'.repeat(500), body: 'y', url: 'https://evil.example/' });
    assert.ok(t.length <= 300, t.length);
    assert.match(t, /https:\/\/smarter\.poker\/hub Reply STOP to opt out\.$/);
    assert.equal(dialable('(555) 000-0001'), '+15550000001');
    assert.equal(dialable('+44 20 7946 0958'), '+442079460958');
    assert.equal(dialable('12'), null);
});

test('the dispatcher runs the SMS channel in its existing pass, with the platform sender and no new schedule', () => {
    const src = readFileSync(join(ROOT, 'pages/api/cron/push-dispatch.js'), 'utf8');
    assert.match(src, /stats\.smsBackups = await dispatchNoticeSmsBackups\(supabase, \{ deadline: Date\.now\(\) \+ 20_000 \}\)/);
    const channel = readFileSync(join(ROOT, 'src/lib/push/sms-backup.mjs'), 'utf8');
    assert.match(channel, /import \{ sendSms as platformSendSms \} from '..\/dailyDigest\/delivery\.mjs'/);
    const vercel = readFileSync(join(ROOT, 'vercel.json'), 'utf8');
    assert.doesNotMatch(vercel, /sms-backup/);
});

// ---- dead subscriptions -------------------------------------------------

test('every provider-accepted send is noted in the send path of both delivery routes', () => {
    const dispatch = readFileSync(join(ROOT, 'pages/api/cron/push-dispatch.js'), 'utf8');
    assert.match(dispatch, /if \(await notePushAccepted\(supabase, sub\)\) stats\.deactivated \+= 1;/);
    const inline = readFileSync(join(ROOT, 'src/lib/push/push-deliver.js'), 'utf8');
    assert.match(inline, /if \(await notePushAccepted\(supabase, sub\)\) result\.expired \+= 1;/);
    // 404/410 is still retired at the moment the provider says so.
    assert.match(dispatch, /last_failure_reason: `expired_\$\{result\.statusCode \|\| 410\}`/);
    assert.match(inline, /last_failure_reason: `expired_\$\{res\.statusCode \|\| 410\}`/);
});

test('notePushAccepted: webpush only, fixed threshold, never throws', async () => {
    const calls = [];
    const db = { rpc: async (n, a) => { calls.push([n, a]); return { data: { retired: true }, error: null }; } };
    assert.equal(await notePushAccepted(db, { id: 's1', transport: 'webpush' }), true);
    assert.equal(await notePushAccepted(db, { id: 's2', transport: null }), true);
    assert.equal(await notePushAccepted(db, { id: 's3', transport: 'fcm' }), false);
    assert.deepEqual(calls.map(([, a]) => a.p_subscription_id), ['s1', 's2']);
    assert.deepEqual([calls[0][1].p_threshold, calls[0][1].p_min_span_hours], [THRESHOLD, MIN_SPAN_HOURS]);
    assert.deepEqual([THRESHOLD, MIN_SPAN_HOURS], [8, 48]);
    assert.equal(await notePushAccepted({ rpc: async () => { throw new Error('down'); } }, { id: 's' }), false);
    assert.equal(await notePushAccepted({ rpc: async () => ({ data: null, error: { message: 'missing' } }) }, { id: 's' }), false);
    assert.equal(await notePushAccepted(null, { id: 's' }), false);
});

test('a no-receipt retirement is a system retirement and a dead endpoint, so the device silently re-subscribes', async () => {
    assert.equal(isSystemRetirement('no_receipt_8_sends'), true);
    assert.equal(isDeadEndpointReason('no_receipt_8_sends'), true);
    assert.equal(isDeadEndpointReason('expired_410'), true);
    assert.equal(isDeadEndpointReason('user_disabled'), false);
    assert.equal(isSystemRetirement('user_disabled'), false);

    const rows = [{ is_active: false, last_failure_reason: 'no_receipt_9_sends', updated_at: '2026-12-11T00:00:00Z' }];
    const db = { from: () => {
        const q = { select: () => q, eq: () => q, order: () => q, limit: async () => ({ data: rows, error: null }) };
        return q;
    } };
    // The subscribe route answers 410 for the old endpoint (the client rotates),
    assert.equal(await endpointIsExpired(db, OP, 'https://web.push.apple.com/dead'), true);
    // and the repair-only save of the replacement is allowed, because the
    // retired row is this account's enrollment on this device.
    assert.equal(await hasRepairableEnrollment(db, OP, { endpoint: 'https://web.push.apple.com/new', replaces_endpoint: 'https://web.push.apple.com/dead' }), true);
});
