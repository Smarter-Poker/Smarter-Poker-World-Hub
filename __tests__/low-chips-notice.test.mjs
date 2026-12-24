// Out of chips / low on chips notice (Dan, 2026-12-24). Runs the real sender
// against a fake database; the database rules themselves are proven on a real
// PostgreSQL 17 by scripts/qualify-low-chips-pg17.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decideLowChips, inSendHours, runLowChipsNotices } from '../src/lib/promoCampaigns/lowChipsNotice.mjs';
import { LIFECYCLE_TRIGGERS, buildLowChipsCopy, renderLifecycleEmail } from '../src/lib/promoCampaigns/lifecycleEngine.mjs';

process.env.NEWS_UNSUBSCRIBE_SECRET ||= 'test-only-secret';
process.env.CRON_SECRET ||= 'test-only-secret';
const NOON = new Date('2026-12-24T18:00:00Z'); // noon in Chicago
const CLUB = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
const row = (over = {}) => ({
    user_id: '11111111-1111-4111-8111-111111111111', club_id: CLUB, club_name: 'KINGS CLUB', username: 'grinder',
    stage: 'out', chips: 0, bust_key: '22222222-2222-4222-8222-222222222222', email: 'grinder@gmail.com', phone: '3122340100',
    sms_consent: true, sms_enabled: true, timezone: null, bonus_percent: null, bonus_max: null, blocked: null, ...over,
});

function world({ rows = [row()], subscribers = [], fail = {} } = {}) {
    const claimed = new Set();
    const w = { emails: [], texts: [], pushes: [], finished: [], claims: 0 };
    w.sb = {
        async rpc(name, args) {
            if (fail[name]) return { data: null, error: { message: 'down' } };
            if (name === 'fn_low_chips_candidates') return { data: rows, error: null };
            if (name === 'fn_low_chips_claim') {
                w.claims += 1;
                const key = `${args.p_user}:${args.p_stage}:${args.p_bust_key}`;
                if (claimed.has(key)) return { data: { ok: false, reason: 'capped' }, error: null };
                claimed.add(key);
                return { data: { ok: true, id: `notice-${claimed.size}` }, error: null };
            }
            if (name === 'fn_low_chips_finish') { w.finished.push(args); return { data: null, error: null }; }
            throw new Error(`unexpected rpc ${name}`);
        },
        from(table) {
            assert.equal(table, 'newsletter_subscribers');
            const q = { select: () => q, order: () => q, range: async () => (fail.subscribers ? { data: null, error: { message: 'down' } } : { data: subscribers, error: null }) };
            return q;
        },
    };
    w.run = (over = {}) => runLowChipsNotices(w.sb, {
        dryRun: false, now: NOON,
        sendEmailFn: async (m) => { w.emails.push(m); return { ok: true, id: 'e' }; },
        sendSmsFn: async (body, o) => { w.texts.push({ body, ...o }); return { ok: true, id: 's' }; },
        notifyFn: async (_sb, n) => { w.pushes.push(n); return { ok: true }; },
        ...over,
    });
    return w;
}

test('a player who is out gets one email, one text and one push, and a retry sends nothing', async () => {
    const w = world();
    const first = await w.run();
    assert.deepEqual([first.emailed, first.texted, first.pushed, first.failed], [1, 1, 1, 0]);
    assert.equal(w.emails[0].subject, 'You Are Out Of Chips In KINGS CLUB');
    assert.equal(w.emails[0].idempotencyKey, 'low-chips:notice-1');
    assert.match(w.emails[0].headers['List-Unsubscribe'], /^<https:\/\/smarter\.poker\/api\/news\/subscribe\?unsubscribe=.+>$/);
    assert.equal(w.texts[0].to, '+13122340100');
    assert.equal(w.pushes[0].type, 'bonus');
    assert.deepEqual(w.finished[0].p_channels, { email: 'sent', sms: 'sent', push: 'sent' });

    const second = await w.run();
    assert.deepEqual([w.emails.length, w.texts.length, w.pushes.length], [1, 1, 1]);
    assert.deepEqual(second.skipped, { capped: 1 });
});

test('the low stage says how many chips are left', async () => {
    const w = world({ rows: [row({ stage: 'low', chips: '3.4' })] });
    await w.run();
    assert.equal(w.emails[0].subject, 'You Are Down To 3.4 Chips In KINGS CLUB');
    assert.match(w.texts[0].body, /You Are Down To 3\.4 Chips In KINGS CLUB\./);
});

test('a dry run counts and sends and claims nothing', async () => {
    const w = world({ rows: [row({ bonus_percent: 25, bonus_max: 250 }), row({ user_id: 'b', stage: 'low', sms_consent: false }), row({ user_id: 'c', blocked: 'capped' })] });
    const out = await w.run({ dryRun: true });
    assert.deepEqual(out.due, { out: 1, low: 1 });
    assert.deepEqual([out.withEmail, out.withText, out.withBonus], [2, 1, 1]);
    assert.deepEqual(out.skipped, { capped: 1 });
    assert.deepEqual([w.claims, w.emails.length, w.texts.length, w.pushes.length], [0, 0, 0, 0]);
    assert.equal((await runLowChipsNotices(w.sb, { now: NOON })).dryRun, true, 'dry is the default');
});

test('a text needs the separate opt-in, texts left on, and a real phone', async () => {
    for (const over of [{ sms_consent: false }, { sms_enabled: false }, { phone: null }]) {
        const w = world({ rows: [row(over)] });
        const out = await w.run();
        assert.equal(w.texts.length, 0, JSON.stringify(over));
        assert.equal(out.emailed, 1);
    }
});

test('every reason the database gives stops every channel', async () => {
    for (const blocked of ['test_account', 'self_excluded', 'own_limit', 'marketing_off', 'in_tournament', 'cashout_pending', 'holds_ticket', 'still_playing', 'capped']) {
        const w = world({ rows: [row({ blocked })] });
        assert.deepEqual((await w.run()).skipped, { [blocked]: 1 });
        assert.deepEqual([w.claims, w.emails.length, w.texts.length, w.pushes.length], [0, 0, 0, 0]);
    }
});

test('unsubscribed, wire only and snoozed players hear nothing', async () => {
    const subs = [
        { email: 'grinder@gmail.com', is_active: false },
        { email: 'GRINDER@gmail.com', is_active: true, source: 'pref:wire_only' },
        { email: 'other@gmail.com', user_id: row().user_id, is_active: true, source: 'snooze:2027-01-30T00:00:00Z' },
    ];
    for (const sub of subs) {
        const w = world({ subscribers: [sub] });
        assert.deepEqual((await w.run()).skipped, { unsubscribed: 1 });
        assert.equal(w.pushes.length, 0);
    }
    const past = world({ subscribers: [{ email: 'grinder@gmail.com', is_active: true, source: 'snooze:2026-12-01T00:00:00Z' }] });
    assert.equal((await past.run()).emailed, 1, 'a snooze that ended no longer holds');
});

test('sends run from 9 AM to 8 PM on the player clock, Chicago when unknown', () => {
    const at = (iso, tz) => inSendHours(tz, new Date(iso));
    assert.equal(at('2026-12-24T14:59:00Z', null), false); // 8:59 AM Chicago
    assert.equal(at('2026-12-24T15:00:00Z', null), true);
    assert.equal(at('2026-12-25T01:59:00Z', null), true); // 7:59 PM
    assert.equal(at('2026-12-25T02:00:00Z', null), false);
    assert.equal(at('2026-12-25T02:00:00Z', 'America/Los_Angeles'), true); // 6 PM there
    assert.equal(at('2026-12-24T15:00:00Z', 'Not/AZone'), true, 'a bad timezone falls back to Chicago');
    assert.equal(decideLowChips(row(), { emails: new Set(), users: new Set(), phones: new Set() }, new Date('2026-12-24T08:00:00Z')).skip, 'quiet_hours');
});

test('an unreadable player list or unsubscribe list sends to nobody', async () => {
    for (const fail of [{ fn_low_chips_candidates: true }, { subscribers: true }]) {
        const w = world({ fail });
        await assert.rejects(w.run(), /unreadable/);
        assert.deepEqual([w.claims, w.emails.length, w.texts.length], [0, 0, 0]);
    }
    const w = world({ fail: { fn_low_chips_claim: true } });
    assert.deepEqual((await w.run()).skipped, { claim_failed: 1 });
    assert.equal(w.emails.length, 0);
});

test('one failed channel is recorded and does not stop the others', async () => {
    const w = world();
    const out = await w.run({ sendEmailFn: async () => { throw new Error('mail down'); } });
    assert.equal(out.failed, 1);
    assert.equal(out.texted, 1);
    assert.equal(w.finished[0].p_channels.email, 'failed: mail down');
});

test('the bonus is named only when it is on offer, and links to its page', () => {
    const plain = buildLowChipsCopy({ stage: 'out', clubId: CLUB, clubName: 'KINGS CLUB' });
    assert.equal(plain.ask, 'Re-Up Or Deposit To Get More Chips. Contact Your Agent Or Club Owner.');
    assert.equal(plain.path, `/hub/club-arena/wallet?club=${CLUB}`);
    const bonus = buildLowChipsCopy({ stage: 'out', clubId: CLUB, clubName: 'KINGS CLUB', bonusPercent: 25, bonusMax: 250 });
    assert.equal(bonus.ask, 'Make Your First Deposit And Get 25% More Chips, Up To 250 Bonus Chips. Contact Your Agent Or Club Owner To Deposit.');
    assert.equal(bonus.path, `/hub/club-arena/clubs/${CLUB}/promotions`);
});

test('the words: capitalised, no em dashes, no money, no yellow, always a way out', () => {
    assert.ok(LIFECYCLE_TRIGGERS.includes('low_chips'));
    for (const lowChips of [{ stage: 'out' }, { stage: 'low', chips: 1 }, { stage: 'out', bonusPercent: 25, bonusMax: 250 }]) {
        const copy = buildLowChipsCopy({ clubId: CLUB, clubName: 'KINGS CLUB', ...lowChips });
        const mail = renderLifecycleEmail({ trigger: 'low_chips', username: 'grinder', lowChips: { clubId: CLUB, clubName: 'KINGS CLUB', ...lowChips }, unsubscribeUrl: 'https://smarter.poker/u' });
        const all = [mail.subject, mail.preheader, mail.html, mail.text, copy.sms, copy.body].join('\n');
        assert.doesNotMatch(all, /[\u2013\u2014]|\$|dollar|cash|money|yellow|gold|#f[a-f0-9][bcd][0-9a-f]{0,3}\b/i);
        assert.match(copy.sms, /Reply STOP to opt out\.$/);
        assert.ok(copy.sms.length <= 320, `${copy.sms.length}`);
        for (const line of [mail.subject, copy.headline, copy.ask, copy.ctaLabel]) assert.doesNotMatch(line, /(^|\s)[a-z]/, line);
        assert.match(mail.html, /Unsubscribe/);
        assert.match(mail.text, /PO Box/i);
    }
    assert.match(buildLowChipsCopy({ stage: 'low', chips: 1 }).headline, /1 Chip$/);
});

test('it rides the hourly route, outside the once-a-day hour, with no new cron', () => {
    const cron = readFileSync(new URL('../pages/api/cron/signup-welcome-back.js', import.meta.url), 'utf8');
    const call = cron.indexOf('await runLowChipsNotices(sb');
    const daily = cron.indexOf("reason: 'outside_16h_utc_window'");
    assert.ok(daily > 0 && call > daily, 'after the daily block, not inside it');
    assert.match(cron.slice(call - 200, call), /let lowChips = null;\s*try \{\s*lowChips = $/);
    const dispatcher = readFileSync(new URL('../scripts/openclaw-cron-dispatcher.py', import.meta.url), 'utf8');
    assert.match(dispatcher, /signup-welcome-back/);
    assert.doesNotMatch(dispatcher, /low-chips/);
});
