// LAW: THE $1 VIP OFFER REACHES A NEW KINGS CLUB PLAYER 20 MINUTES AFTER JOINING (Dan, 2026-12-31).
// A message and a push, an email only when they are not online, once ever, never to
// somebody who subscribed or who turned marketing off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createPromoLimit } from '../src/lib/promoCampaigns/promoLimit.mjs';
import { runVipSignupNudges, vipNudgeCopy, vipNudgeEmail, VIP_NUDGE_STAGE } from '../src/lib/promoCampaigns/vipSignupNudge.mjs';
import { VIP_SIGNUP_PROMO_COPY } from '../src/lib/store/vipSignupPromo.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const A = '11111111-1111-4111-8111-111111111111';
const OWNER = '99999999-9999-4999-8999-999999999999';
// 2:17 AM in Chicago: they joined twenty minutes ago, so the hour does not hold it.
const NOW = Date.parse('2026-12-26T08:17:00Z');
const ago = (minutes) => new Date(NOW - minutes * 60_000).toISOString();

function world({ joined = 21, lastSeen = 30, offer = { eligible: true }, prefs = [], role = 'player', email = 'real.player@gmail.com', claimDown = false, messageStatus = 'sent' } = {}) {
    const notices = [];
    const got = { message: [], bell: [], mail: [], errors: [] };
    const data = {
        club_members: [{ club_id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', user_id: A, joined_at: ago(joined), role, is_active: true, status: 'active' }],
        profiles: [{ id: A, username: 'Gary8713', email, is_horse: false, last_seen: lastSeen === null ? null : ago(lastSeen) }],
        clubs: [{ id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', owner_id: OWNER }],
        low_chip_notices: notices, notification_preferences: prefs,
    };
    const sb = {
        auth: { admin: { getUserById: async () => ({ data: { user: { id: A, email } }, error: null }) } },
        from: (table) => {
            let found = [...(data[table] || [])];
            const q = {};
            for (const f of ['select', 'order', 'limit']) q[f] = () => q;
            const where = (keep) => { found = found.filter(keep); return q; };
            q.eq = (c, v) => where((r) => !(c in r) || r[c] === v);
            q.in = (c, v) => where((r) => !(c in r) || v.includes(r[c]));
            q.gte = (c, v) => where((r) => r[c] >= v);
            q.lte = (c, v) => where((r) => r[c] <= v);
            q.then = (ok) => ok({ data: found, error: null });
            return q;
        },
        rpc: async (name, a) => {
            if (name === 'fn_send_club_welcome_text') { got.message.push(a); return { data: { status: messageStatus }, error: null }; }
            if (claimDown) return { data: null, error: { message: 'down' } };
            if (name === 'fn_promo_message_claim') {
                assert.equal(a.p_limited, false, 'never held for the one a day');
                if (a.p_channel === 'push') notices.push({ user_id: a.p_user, stage: a.p_stage });
                return { data: { ok: true, id: 'n' }, error: null };
            }
            return { data: null, error: null };
        },
    };
    const notify = async (_sb, n) => { got.bell.push(n); return { ok: true }; };
    const gate = createPromoLimit(sb, { now: () => new Date(NOW), sendEmail: async (m) => { got.mail.push(m); return { ok: true, id: 'm' }; }, sendSms: null, notify });
    const run = () => runVipSignupNudges(sb, { push: gate.push, sendEmail: gate.sendEmail, notify, resolveOffer: async () => offer, now: NOW });
    return { got, run, count: () => [got.message.length, got.bell.length, got.mail.length] };
}

test('offline: a message, a push and an email, even at night, and never again', async () => {
    const w = world();
    const out = await w.run();
    assert.deepEqual(w.count(), [1, 1, 1]);
    assert.deepEqual([out.told, out.messaged, out.emailed, out.failed], [1, 1, 1, 0]);
    assert.equal(w.got.message[0].p_sender, OWNER);
    assert.equal(w.got.mail[0].to[0], 'real.player@gmail.com');
    assert.match(w.got.mail[0].text, /Unsubscribe: /);
    await w.run();
    assert.deepEqual(w.count(), [1, 1, 1], 'once ever');
});

test('online: a message and a push, no email; never seen counts as offline', async () => {
    const online = world({ lastSeen: 2 });
    await online.run();
    assert.deepEqual(online.count(), [1, 1, 0]);
    const unseen = world({ lastSeen: null });
    await unseen.run();
    assert.deepEqual(unseen.count(), [1, 1, 1]);
});

test('not before 20 minutes, and never an older member', async () => {
    for (const [joined, sent] of [[19, 0], [20, 1], [119, 1], [121, 0], [60 * 24, 0]]) {
        const w = world({ joined });
        await w.run();
        assert.equal(w.count()[1], sent, `${joined} minutes`);
    }
});

test('only somebody who can still take the $1 month', async () => {
    const cases = [
        [{ eligible: false, reason: 'already_subscribed' }, 0], [{ eligible: false, reason: 'vip_term_running' }, 0],
        [{ eligible: false, reason: 'offer_off' }, 0], [{ eligible: null, reason: 'eligibility_unknown' }, 0], [{ eligible: false, reason: 'verify_contact' }, 1],
    ];
    for (const [offer, sent] of cases) {
        const w = world({ offer });
        await w.run();
        assert.deepEqual(w.count(), [sent, sent, sent], offer.reason);
    }
});

test('staff, test accounts and players who turned marketing off get nothing', async () => {
    for (const over of [{ role: 'agent' }, { email: 'probe@example.invalid' }, { prefs: [{ marketing_enabled: false }] }, { prefs: [{ mute_all: true }] }]) {
        const w = world(over);
        await w.run();
        assert.deepEqual(w.count(), [0, 0, 0], JSON.stringify(over));
    }
});

test('nothing goes out when the receipt cannot be written; a refused message still rings the phone', async () => {
    const down = world({ claimDown: true });
    assert.equal((await down.run()).held, 1);
    assert.deepEqual(down.count(), [0, 0, 0]);
    const blocked = world({ messageStatus: 'blocked' });
    const out = await blocked.run();
    assert.deepEqual([out.messaged, out.told], [0, 1]);
});

test('every version names all three rewards, and the next charge', () => {
    const copy = vipNudgeCopy('Gary8713');
    const mail = vipNudgeEmail('Gary8713');
    for (const words of [copy.body, copy.message, mail.text]) {
        assert.match(words, /25 Chips, 500 Diamonds And One Month Of VIP/);
        assert.match(words, /\$20/);
    }
    assert.ok(copy.message.includes(VIP_SIGNUP_PROMO_COPY.renewalDisclosure) && mail.html.includes(VIP_SIGNUP_PROMO_COPY.renewalDisclosure));
    assert.ok(copy.body.length <= 500 && copy.title.length <= 120, 'the notice is not cut');
    for (const [, file] of mail.html.matchAll(/smarter\.poker\/images\/email\/([\w.-]+)/g)) assert.ok(existsSync(new URL(`../public/images/email/${file}`, import.meta.url)), file);
    // Dan, 2026-12-31: "DON'T WE HAVE EXISTING $1 VIP ART WORK?" The VIP page's art, not another offer's.
    assert.match(mail.html, /vip-pass-hero\.jpg/);
    assert.doesNotMatch(mail.html, /first-deposit-hero|low-chips-hero/);
    assert.doesNotMatch(vipNudgeCopy('Player1a2b3c4d').message, /Player1a2b/);
});

test('the job that runs it fires every minute', () => {
    assert.match(read('scripts/openclaw-cron-dispatcher.py'), /\('\/api\/messenger\/dispatch-scheduled',\s*dict\(minute='\*'\)\)/);
    assert.match(read('pages/api/messenger/dispatch-scheduled.js'), /runVipSignupNudges\(sb, \{/);
    assert.equal(VIP_NUDGE_STAGE, 'vip_signup_20m');
});
