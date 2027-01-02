// LAW: THE $1 VIP OFFER REACHES A NEW KINGS CLUB PLAYER 2 HOURS AFTER JOINING (Dan, 2027-01-01; it was 20 minutes).
// A message and a push, an email only when they are not online, once ever, never to
// somebody who subscribed or who asked us to stop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createPromoLimit } from '../src/lib/promoCampaigns/promoLimit.mjs';
import { runVipSignupNudges, runVipSignupSweep, VIP_SWEEP, vipNudgeCopy, vipNudgeEmail, VIP_NUDGE_STAGE } from '../src/lib/promoCampaigns/vipSignupNudge.mjs';
import { VIP_SIGNUP_PROMO_COPY } from '../src/lib/store/vipSignupPromo.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const A = '11111111-1111-4111-8111-111111111111';
const OWNER = '99999999-9999-4999-8999-999999999999';
// 2:17 AM in Chicago: they joined two hours ago, so the hour does not hold it.
const NOW = Date.parse('2026-12-26T08:17:00Z');
const ago = (minutes) => new Date(NOW - minutes * 60_000).toISOString();

function world({ joined = 121, lastSeen = 30, offer = { eligible: true }, prefs = [], role = 'player', email = 'real.player@gmail.com', login = { email }, claimDown = false, subscriber = [], stopped = [], messageStatus = 'sent', now = NOW, subscribed = false } = {}) {
    const notices = [];
    const got = { message: [], bell: [], mail: [], support: [] };
    const data = {
        club_members: [{ club_id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', user_id: A, joined_at: ago(joined), role, is_active: true, status: 'active' }],
        vip_subscriptions: subscribed ? [{ user_id: A, stripe_subscription_id: 'sub_1' }] : [],
        profiles: [{ id: A, created_at: ago(60 * 24 * 40), username: 'Gary8713', email, is_horse: false, last_seen: lastSeen === null ? null : ago(lastSeen) }],
        clubs: [{ id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', owner_id: OWNER }],
        low_chip_notices: notices, notification_preferences: prefs, newsletter_subscribers: subscriber, email_preferences: stopped,
    };
    const sb = {
        auth: { admin: { getUserById: async () => ({ data: { user: { id: A, ...login } }, error: null }) } },
        from: (table) => {
            let found = [...(data[table] || [])];
            const q = {};
            for (const f of ['select', 'order', 'limit', 'range', 'not']) q[f] = () => q;
            q.or = () => q;
            q.lt = (c, v) => where((r) => Date.parse(r[c]) < Date.parse(v));
            q.insert = async (r) => { got.support.push(r); return { error: null }; };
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
            if (name === 'fn_get_or_create_conversation') return { data: { success: true, conversation_id: 'c' }, error: null };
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
    const gate = createPromoLimit(sb, { now: () => new Date(now), sendEmail: async (m) => { got.mail.push(m); return { ok: true, id: 'm' }; }, sendSms: null, notify });
    const tools = { push: gate.push, sendEmail: gate.sendEmail, notify, resolveOffer: async () => offer };
    const run = () => runVipSignupNudges(sb, { ...tools, now: NOW });
    const sweep = () => runVipSignupSweep(sb, { ...tools, now });
    return { got, run, sweep, count: () => [got.message.length, got.bell.length, got.mail.length] };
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

test('not before 2 hours, and never an older member', async () => {
    for (const [joined, sent] of [[20, 0], [119, 0], [120, 1], [239, 1], [241, 0], [60 * 24, 0]]) {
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

test('staff, test accounts and players who asked us to stop get nothing', async () => {
    for (const over of [{ role: 'agent' }, { email: 'probe@example.invalid' }, { prefs: [{ mute_all: true }] },
        { stopped: [{ unsubscribed_at: ago(5) }] }, { subscriber: [{ email: 'real.player@gmail.com', is_active: false, source: 'unsubscribe' }] },
        { subscriber: [{ email: 'real.player@gmail.com', is_active: false, source: 'resend_complaint' }] },
        { subscriber: [{ email: 'real.player@gmail.com', is_active: true, source: 'pref:wire_only' }], prefs: [{ marketing_enabled: false }] }]) {
        const w = world(over);
        await w.run();
        assert.deepEqual(w.count(), [0, 0, 0], JSON.stringify(over));
    }
});

test('the promotions switch is created off for everybody, so on its own it is not a choice', async () => {
    // 2026-12-31: turning on push creates the row, so the first 92 people told had no phone that rings.
    const w = world({ prefs: [{ user_id: A, marketing_enabled: false }] });
    await w.run();
    assert.deepEqual(w.count(), [1, 1, 1]);
    const swept = world({ prefs: [{ user_id: A, marketing_enabled: false, mute_all: false }], now: DAY });
    await swept.sweep();
    assert.deepEqual(swept.count(), [1, 1, 1]);
    // A dead mailbox gets no email. The player still gets the message and the notice.
    const bounced = world({ prefs: [{ marketing_enabled: false }], subscriber: [{ email: 'real.player@gmail.com', is_active: false, source: 'resend_bounce' }] });
    await bounced.run();
    assert.deepEqual(bounced.count(), [1, 1, 0]);
    // Every other promotion keeps the switch as it was.
    assert.match(read('src/lib/promoCampaigns/promoLimit.mjs'), /onlyRealChoices: rule\.kind === 'timed'/);
    assert.match(read('src/lib/promoCampaigns/sendRules.mjs'), /onlyRealChoices = false/);
});

test('a Facebook player whose profile has no email is told, by the email of the login when there is one', async () => {
    // 2026-12-31: 39 real players, 33 with an email on the login, were passed over as if they were test accounts.
    const facebook = { app_metadata: { provider: 'facebook' } };
    for (const now of [NOW, DAY]) for (const [login, sent] of [[{ ...facebook, email: 'real.player@gmail.com' }, [1, 1, 1]], [{ ...facebook, email: '' }, [1, 1, 0]], [{ email: 'probe@probe.smarter.poker' }, [0, 0, 0]], [{ email: '' }, [0, 0, 0]]]) {
        const w = world({ email: '', login, now });
        await (now === DAY ? w.sweep() : w.run());
        assert.deepEqual(w.count(), sent, JSON.stringify(login));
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

const DAY = Date.parse('2026-12-31T21:00:00Z');
test('every account that has not signed up gets all three, online or not, and only once', async () => {
    const w = world({ now: DAY, lastSeen: 0, joined: 60 * 24 * 40 });
    assert.equal((await w.sweep()).told, 1);
    assert.deepEqual(w.count(), [1, 1, 1]);
    assert.doesNotMatch(w.got.mail[0].text, /Welcome To KINGS CLUB/);
    await w.sweep();
    assert.deepEqual(w.count(), [1, 1, 1]);
});

test('the sweep skips members, opt-outs and the night, and ends', async () => {
    for (const over of [{ subscribed: true }, { prefs: [{ user_id: A, mute_all: true }] }, { now: Date.parse('2027-01-01T08:00:00Z') }, { now: Date.parse(VIP_SWEEP.until) }]) {
        const w = world({ now: DAY, ...over });
        await w.sweep();
        assert.deepEqual(w.count(), [0, 0, 0], JSON.stringify(over));
    }
});

test('a player outside KINGS CLUB hears from Support, with the same card', async () => {
    const w = world({ now: DAY, messageStatus: 'cancelled' });
    assert.equal((await w.sweep()).messaged, 1);
    assert.equal(w.got.support[0].media_metadata.welcome_kind, VIP_NUDGE_STAGE);
});

test('Messenger draws the card with the email art and a button to the sign-up page', () => {
    const card = read('src/components/messenger/VipOfferCard.jsx');
    assert.ok(card.includes(`welcome_kind === '${VIP_NUDGE_STAGE}'`));
    assert.ok(card.includes(VIP_SIGNUP_PROMO_COPY.renewalDisclosure));
    assert.match(card, /<a href=\{VIP_OFFER_URL\}/);
    assert.match(card, /\/hub\/vip-membership\/monthly/);
    for (const [, file] of card.matchAll(/((?:vip|btn)-[\w-]+\.(?:jpg|png))/g)) assert.ok(existsSync(new URL(`../public/images/email/${file}`, import.meta.url)), file);
    for (const file of ['MessageBubble.js', 'dock/MessengerChat.jsx']) assert.match(read(`src/components/messenger/${file}`), /<VipOfferCard key=/, file);
});

test('the job that runs it fires every minute', () => {
    assert.match(read('scripts/openclaw-cron-dispatcher.py'), /\('\/api\/messenger\/dispatch-scheduled',\s*dict\(minute='\*'\)\)/);
    assert.match(read('pages/api/messenger/dispatch-scheduled.js'), /runVipSignupNudges\(sb, tools\)[\s\S]+runVipSignupSweep\(sb, tools\)/);
    assert.equal(VIP_NUDGE_STAGE, 'vip_signup_20m');
});
