// LAW: ONE PROMOTIONAL MESSAGE A PLAYER A DAY, WHOEVER SENDS IT (2026-12-25).
// The hourly job has a dozen senders and none knew about the others. They now get
// their transports from promoLimit.mjs, which asks the database first. The database
// half (one lock a player, 24 hours, twenty senders at once) is proven on a real
// PostgreSQL 17 by scripts/qualify-low-chips-pg17.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { MESSAGE_RULES, classifyMessage, createPromoLimit } from '../src/lib/promoCampaigns/promoLimit.mjs';
import { runWelcomeBack } from '../src/lib/welcomeBack/run.mjs';
import { runJoinClubReminder } from '../src/lib/hub/joinClubReminder.mjs';
import { withLowChipsHealth } from '../src/lib/acquisition/funnelHealthAlerts.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

/** The database's rule, in memory: one message a player, its channels each once. */
function database({ down = false } = {}) {
    const day = new Map();
    const calls = [];
    return {
        day, calls,
        // The player's own choices: nothing turned off (every-promo-sender-passes-the-gate.law.test.mjs has the rest).
        from: () => { const q = {}; for (const f of ['select', 'eq', 'in', 'gte', 'limit']) q[f] = () => q; q.then = (done) => done({ data: [], error: null }); return q; },
        rpc: async (name, a) => {
            if (name === 'fn_player_text_choice') return { data: { opted_in: true, chosen_at: '2026-12-24T18:00:00Z', phone_verified: true }, error: null };
            calls.push([name, a]);
            if (down) return { data: null, error: { message: 'permission denied' } };
            if (name === 'fn_promo_message_finish') { day.get(a.p_id).channels[a.p_channel] = a.p_result; return { data: null, error: null }; }
            assert.equal(name, 'fn_promo_message_claim');
            const held = day.get(a.p_user);
            if (held && held.key !== a.p_key && a.p_limited) return { data: { ok: false, reason: 'told_today' }, error: null };
            if (held?.key === a.p_key && held.channels[a.p_channel] === 'sent') return { data: { ok: false, reason: 'already_sent' }, error: null };
            const row = held?.key === a.p_key ? held : { key: a.p_key, stage: a.p_stage, channels: {} };
            row.channels[a.p_channel] = 'claimed';
            day.set(a.p_user, row);
            return { data: { ok: true, id: a.p_user }, error: null };
        },
    };
}
const NOON = new Date('2026-12-26T18:00:00Z');
function limited(sb) {
    const out = { mail: [], text: [], bell: [] };
    out.limit = createPromoLimit(sb, {
        now: () => NOON,
        sendEmail: async (m) => { out.mail.push(m); return { ok: true, id: 'm' }; },
        sendSms: async (body, o) => { out.text.push({ body, ...o }); return { ok: true, id: 't' }; },
        notify: async (_sb, n) => { out.bell.push(n); return { ok: true }; },
    });
    return out;
}

test('the second promotional sender is held, the same message on another channel is not, and tomorrow is another day', async () => {
    const sb = database();
    const w = limited(sb);
    assert.equal((await w.limit.sendEmail({ to: ['a'], idempotencyKey: `kings-club-invite-25:${A}` })).ok, true);
    assert.equal((await w.limit.sendSms('hi', { to: '+1', messageKey: `kings-club-invite-25:${A}` })).ok, true);
    for (const key of [`organic-welcome-day1-${A}`, `kc-offer-first-hand-nudge:${A}`, `step2-recovery:${A}`, `welcome-back-play-nudge-${A}`]) {
        assert.deepEqual(await w.limit.sendEmail({ to: ['a'], idempotencyKey: key }), { ok: false, held: true, error: 'held: one promotional message a day' });
    }
    assert.equal((await w.limit.sendEmail({ to: ['b'], idempotencyKey: `step2-recovery:${B}` })).ok, true, 'another player');
    assert.deepEqual([w.mail.length, w.text.length, w.limit.summary.held, w.limit.summary.errors], [2, 1, 4, []]);
    assert.deepEqual(sb.day.get(A), { key: `kings-club-invite-25:${A}`, stage: 'club_invite', channels: { email: 'sent', sms: 'sent' } });
    assert.equal((await w.limit.sendEmail({ to: ['a'], idempotencyKey: `kings-club-invite-25:${A}` })).alreadySent, true, 'a lost receipt does not send twice');
    assert.equal(w.mail.length, 2);
});

test('what the player asked for or is a receipt is never held; chips arriving and a deadline are never counted', async () => {
    const sb = database();
    const w = limited(sb);
    await w.limit.sendEmail({ to: ['a'], idempotencyKey: `step2-recovery:${A}` });
    const asked = sb.calls.length;
    for (const key of [`kc-ad-offer-paid:${A}:chips25`, `series-event-reminder-${A}-spot`, `referral-verification:${B}`]) {
        assert.equal(classifyMessage(key).kind, 'free', key);
        assert.equal((await w.limit.sendEmail({ to: ['a'], idempotencyKey: key })).ok, true, key);
    }
    for (const type of ['academy_reminder', 'tournament_starting']) assert.equal((await w.limit.notify(sb, { userId: A, type, title: 't' })).ok, true, type);
    for (const key of [`welcome-back-${A}`, `kc-offer-verify-nudge:${A}`, `kc-ticket-expiry-warn:${B}:2d`]) {
        assert.equal(classifyMessage(key).kind, 'news', key);
        assert.equal((await w.limit.sendEmail({ to: ['a'], userId: A, idempotencyKey: key })).ok, true, key);
    }
    assert.equal(sb.calls.length, asked, 'no claim is made for any of them');
});

test('a news text is recorded, so two a month counts it, and one that cannot be recorded waits', async () => {
    const sb = database();
    const w = limited(sb);
    const key = `welcome-back-${A}`;
    assert.equal((await w.limit.sendSms('hi', { to: '+13122340100', messageKey: key })).ok, true);
    assert.deepEqual(sb.day.get(A), { key, stage: 'welcome_back_chips', channels: { sms: 'sent' } });
    assert.equal(sb.calls[0][1].p_limited, false, 'it never waits for the one a day');
    const down = limited(database({ down: true }));
    assert.equal((await down.limit.sendSms('hi', { to: '+13122340100', messageKey: key })).held, true);
    assert.equal(down.text.length, 0);
});

test('the database leaves out of the one a day exactly the messages called news here', () => {
    // Two lists of one rule: a news stage missing from the database would take the player's day.
    const dir = new URL('../supabase/migrations/', import.meta.url);
    const defines = readdirSync(dir).filter((f) => /^\d{14}_.*\.sql$/.test(f)).sort()
        .map((f) => readFileSync(new URL(f, dir), 'utf8').match(/CREATE (?:OR REPLACE )?FUNCTION public\.fn_promo_told_today\([\s\S]*?\$function\$;/)?.[0]).filter(Boolean);
    const listed = defines.at(-1).match(/x\.stage NOT IN \(([^)]+)\)/)[1].match(/'([a-z_]+)'/g).map((q) => q.slice(1, -1));
    assert.deepEqual(listed.sort(), [...new Set(MESSAGE_RULES.filter(([, kind]) => kind === 'news').map(([, , stage]) => stage))].sort());
});

test('an owner announcement goes out even when the day is taken or the limit cannot be read', async () => {
    const w = limited(database());
    await w.limit.sendEmail({ to: ['a'], idempotencyKey: `step2-recovery:${A}` });
    assert.equal((await w.limit.sendEmail({ to: ['a'], idempotencyKey: `announcement-new-year-${A}` })).ok, true);
    const down = limited(database({ down: true }));
    assert.equal((await down.limit.sendSms('hi', { to: '+1', messageKey: `announcement-new-year-${A}` })).ok, true);
    assert.equal(down.limit.summary.errors.length, 1, 'and the alert still opens');
});

test('a promotion the limit cannot check, and a message nobody classified, are not sent and open the alert', async () => {
    const down = limited(database({ down: true }));
    assert.equal((await down.limit.sendEmail({ to: ['a'], idempotencyKey: `step2-recovery:${A}` })).held, true);
    const fresh = limited(database());
    assert.equal((await fresh.limit.sendEmail({ to: ['a'], idempotencyKey: `brand-new-promo-${A}` })).held, true);
    assert.equal((await fresh.limit.sendSms('hi', { to: '+1' })).held, true);
    assert.deepEqual([down.mail.length, fresh.mail.length, fresh.text.length], [0, 0, 0]);
    assert.doesNotMatch(fresh.limit.summary.errors.join(), new RegExp(A), 'no player id in an alert');
    for (const w of [down, fresh]) {
        const [issue] = withLowChipsHealth({ issues: [] }, null, w.limit.summary).issues;
        assert.deepEqual([issue.code, issue.severity], ['promo_limit_failed', 'critical']);
    }
    assert.deepEqual(withLowChipsHealth({ issues: [] }, null, { held: 40, errors: [] }), { issues: [] }, 'holding messages is normal');
});

test('a send that throws is recorded as failed, so another message may still go that day', async () => {
    const sb = database();
    const limit = createPromoLimit(sb, { now: () => NOON, sendEmail: async () => { throw new Error('mail down'); }, sendSms: null, notify: null });
    assert.deepEqual(await limit.sendEmail({ to: ['a'], idempotencyKey: `step2-recovery:${A}` }), { ok: false, error: 'mail down' });
    assert.equal(sb.day.get(A).channels.email, 'failed: mail down');
});

test('every key a sender in the hourly job writes is classified', () => {
    const files = ['src/lib/welcomeBack/run.mjs', 'src/lib/tournamentRelaunch/notice.mjs', 'src/lib/playerAnnouncements/notice.mjs', 'src/lib/seo/organicWelcomeDripRunner.mjs',
        'src/lib/promoCampaigns/lifecycleEngine.mjs', 'src/lib/acquisition/kingsClubInviteOffers.mjs', 'src/lib/acquisition/step2Recovery.mjs', 'src/lib/referrals/verificationEmail.mjs',
        'src/lib/acquisition/kingsClubAdOfferPayout.mjs', 'src/lib/hub/joinClubReminder.mjs'];
    const fill = (key) => key.replace(/\$\{t\.kind\}/, 'play').replace(/\$\{candidate\.trigger\}/, 'welcome_back_21d').replace(/\$\{[^}]+\}/g, A);
    let keys = 0;
    for (const file of files) {
        const source = read(file);
        const own = [...source.matchAll(/(?:messageKey|idempotencyKey): `([^`]+)`/g), ...source.matchAll(/(?<!errors\.)\bpush\(`([^`]+)`/g)].map((m) => m[1])
            // The lifecycle email names its message separately; this one is for the mail provider.
            .filter((key) => !key.startsWith('lifecycle-') && !key.startsWith('${step.message}'));
        // The new player emails keep one key a step in a table.
        own.push(...[...source.matchAll(/\bmessage: '(organic-[^']+)'/g)].map((m) => `${m[1]}${A}`));
        assert.ok(own.length > 0, file);
        for (const key of own) assert.ok(classifyMessage(fill(key)), `${file}: ${key}`);
        // A text has no key of its own, so each one must name its message.
        for (const call of source.matchAll(/sendSms(?:Fn)?\((?!body)[^;]*;/g)) if (/\bto\b/.test(call[0])) assert.match(call[0], /messageKey/, `${file}: ${call[0].slice(0, 80)}`);
        keys += own.length;
    }
    assert.ok(keys >= 25, `only ${keys} keys were found`);
    assert.deepEqual([classifyMessage(`organic-habit-day21-${A}`).stage, classifyMessage(`lifecycle:unverified_48h:${A}`).stage], ['new_player_day21', 'lifecycle_unverified_48h']);
});

test('the job hands every sender the limited transports and never the real ones', () => {
    const job = read('pages/api/cron/signup-welcome-back.js');
    const body = job.slice(job.indexOf('async function handler'));
    for (const real of ['bulkEmail', 'textMessage', 'notifyPlayer', 'defaultSendLifecycleEmail']) {
        for (const line of body.split('\n').filter((l) => new RegExp(`\\b${real}\\b`).test(l))) {
            assert.ok(/createPromoLimit\(/.test(line) || /notifyFn: notifyPlayer/.test(line), `${real} is used outside the limit: ${line.trim()}`);
        }
    }
    // The one exception claims in the database itself, under the same lock.
    assert.match(job, /runLowChipsNotices\(sb, \{\s*dryRun: [^\n]+\n\s*notifyFn: notifyPlayer/);
    assert.match(job, /runKingsClubInviteOffers\(sb, \{[^}]*push: promoLimit\.push/);
    assert.match(job, /runJoinClubReminder\(sb, \{ push: promoLimit\.push/);
    assert.match(job, /runLifecycleRetention\(sb, \{[^}]*sendEmailFn: sendLifecycleEmail,\s*sendSmsFn: sendSms/);
    assert.match(job, /runKingsClubAdOfferSweep\(sb, \{[^}]*notify,/);
    assert.ok(job.indexOf('await runKingsClubAdOfferSweep(sb') < job.indexOf('withLowChipsHealth(health, lowChips, promoLimit.summary)'), 'the alert is filed after the last sender');
    assert.match(read('pages/api/news/lifecycle.js'), /sendEmailFn: promoLimit\.sendEmail,\s*sendSmsFn: promoLimit\.sendSms/, 'the admin run obeys it too');
});

test('a held welcome back reminder keeps no receipt, so the next hour asks again', async () => {
    const marks = [];
    const empty = () => { const q = {}; for (const f of ['select', 'eq', 'gte', 'or', 'order', 'in', 'limit', 'maybeSingle']) q[f] = () => q; q.then = (done) => done({ data: [], error: null }); return q; };
    const sb = {
        from: empty,
        rpc: async (name, a) => {
            if (name === 'fn_sp_signup_welcome_back_run') return { data: { play_nudges: [{ user_id: A, username: 'grinder', club: 'KINGS CLUB', email: 'a@gmail.com', phone: '3122340100', amount: 25 }], play_nudge_count: 1 }, error: null };
            marks.push(a);
            return { data: null, error: null };
        },
    };
    const held = async () => ({ ok: false, held: true, error: 'held' });
    const out = await runWelcomeBack(sb, { sendEmail: held, sendSms: held });
    assert.deepEqual([out.nudges_held, out.nudge_emails_failed, out.nudge_texts_failed, marks.length], [2, 0, 0, 0]);
});

test('a held join a club reminder writes no bell row', async () => {
    const now = Date.parse('2026-12-25T18:00:00Z');
    const inserted = [];
    const table = (name) => {
        const q = { insert: async (r) => { inserted.push(r); return { error: null }; } };
        for (const f of ['select', 'gte', 'lt', 'order', 'limit', 'in', 'eq']) q[f] = () => q;
        q.then = (done) => done({ data: name === 'profiles' ? [{ id: A, username: 'realplayer', email: 'realplayer@gmail.com', is_horse: false, created_at: '2026-12-22T00:00:00Z' }] : [], error: null });
        return q;
    };
    const out = await runJoinClubReminder({ from: table }, { now, push: async () => ({ ok: false, held: true }) });
    assert.deepEqual([out.held, out.sent, out.failed, inserted.length], [1, 0, 0, 0]);
    assert.equal((await runJoinClubReminder({ from: table }, { now })).sent, 1);
});
