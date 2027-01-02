// LAW: A NOTICE THAT REACHED NOBODY IS FOLLOWED BY AN EMAIL, ONCE, TO WHOEVER IS STILL OWED.
// 2026-12-31: 29 Facebook players were "sent" the verify notice, none had phone alerts on,
// 1 came back. And no visit from the $1 VIP nudge was ever recorded (760 sent, 0 opened).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
    CHIPS_WAITING_AGAIN, CHIPS_WAITING_EVERY_SIGNUP, chipsStillOwed, chipsWaitingEmail, chipsWaitingKey, runChipsWaitingEmail,
} from '../src/lib/promoCampaigns/chipsWaitingEmail.mjs';
import { runVipSignupFollowupNudges, runVipSignupNudges, vipFollowupKey } from '../src/lib/promoCampaigns/vipSignupNudge.mjs';
import { classifyMessage, createPromoLimit, rangPhone } from '../src/lib/promoCampaigns/promoLimit.mjs';
import { NOTICE_PAGES, TRACKED_STAGES, noticePage, recordClickedLink, recordOwnNoticeVisit } from '../src/lib/promoCampaigns/noticeVisits.mjs';
import { attachedEmailConfirmed } from '../src/lib/auth/noEmailSignup.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const NOON = Date.parse('2027-01-05T18:00:00Z');
const NIGHT = Date.parse('2027-01-05T08:00:00Z');
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A small PostgREST: real filters on real rows, so a wrong column or a missing test shows. */
function database(tables, users, calls = []) {
    const builder = (table) => {
        let found = [...(tables[table] || [])];
        const keep = (test) => { found = found.filter(test); return q; };
        const like = (value, pattern) => new RegExp(`^${pattern.replace(/[.]/g, '\\.').replace(/%/g, '.*')}$`, 'i').test(String(value ?? ''));
        const q = {
            select: () => q, order: () => q, limit: (n) => { found = found.slice(0, n); return q; }, range: (a, b) => { found = found.slice(a, b + 1); return q; },
            eq: (c, v) => keep((r) => r[c] === v), in: (c, v) => keep((r) => v.includes(r[c])),
            gte: (c, v) => keep((r) => Date.parse(r[c]) >= Date.parse(v)), lte: (c, v) => keep((r) => Date.parse(r[c]) <= Date.parse(v)),
            like: (c, v) => keep((r) => like(r[c], v)), or: () => q,
            not: (c, op, v) => keep((r) => (op === 'is' ? (v === null ? r[c] != null : r[c] !== v) : !like(r[c], v))),
            then: (ok, no) => Promise.resolve({ data: found, error: null }).then(ok, no),
        };
        return q;
    };
    return {
        calls,
        from: builder,
        auth: { admin: { getUserById: async (who) => ({ data: { user: users[who] || null }, error: null }) } },
        rpc: async (name, args) => {
            calls.push([name, args]);
            if (name === 'fn_promo_message_claim') {
                const row = { id: `n-${tables.low_chip_notices.length}`, code: 'abcdef012345', user_id: args.p_user, stage: args.p_stage, message_key: args.p_key, created_at: new Date(NOON).toISOString() };
                tables.low_chip_notices.push(row);
                return { data: { ok: true, id: row.id }, error: null };
            }
            return { data: null, error: null };
        },
    };
}

const DAYS = 86_400_000;
const at = (days) => new Date(NOON - days * DAYS).toISOString();
function player(n, { provider = 'facebook', days = 3, ...over } = {}) {
    const email = over.email ?? `player${n}@gmail.com`;
    return {
        profile: { id: id(n), username: `shark${n}`, email, is_horse: false, phone_verified: false, created_at: at(days), last_seen: at(days), ...over.profile },
        user: { id: id(n), email, email_confirmed_at: at(days), created_at: at(days), app_metadata: { provider }, ...over.user },
    };
}
function world(people, rows = {}) {
    const tables = {
        profiles: people.map((p) => p.profile), low_chip_notices: [], club_invite_promo_offers: [], club_invite_ticket_queue: [],
        sp_signup_welcome_back_awards: [], ca_signup_bonus_reviews: [], chip_transactions: [], notification_preferences: [],
        email_preferences: [], newsletter_subscribers: [], responsible_gaming_limits: [], vip_subscriptions: [], ...rows,
    };
    return { tables, sb: database(tables, Object.fromEntries(people.map((p) => [p.user.id, p.user]))) };
}
const run = async (w, options = {}) => {
    const mails = [];
    const gate = createPromoLimit(w.sb, { now: () => new Date(options.now ?? NOON), sendEmail: async (mail) => { mails.push(mail); return { ok: true, id: 'x' }; } });
    const out = await runChipsWaitingEmail(w.sb, { sendEmail: gate.sendEmail, now: NOON, everySignup: true, ...options });
    return { out, mails, gate };
};

test('the words are the ones Dan approved, with the vault, the link and the address', () => {
    const mail = chipsWaitingEmail('Sonny');
    assert.equal(mail.subject, 'Your 25 Free Chips Are Waiting');
    assert.ok(mail.html.includes('Hi Sonny, Your 25 Free Chips Are Reserved At KINGS CLUB. Verify Your Phone Number And We Add Them To Your Wallet.'));
    assert.ok(mail.html.includes('alt="Get My 25 Free Chips"'));
    assert.ok(mail.html.includes('https://smarter.poker/hub/verify-phone'));
    assert.ok(chipsWaitingEmail('x', { code: 'abcdef012345' }).html.includes('https://smarter.poker/go/c/abcdef012345?via=email'));
    assert.match(chipsWaitingEmail('Player0123456789').text, /Hi There, Your 25 Free Chips/);
    for (const [, file] of mail.html.matchAll(/images\/email\/([\w.-]+)/g)) assert.ok(existsSync(new URL(`../public/images/email/${file}`, import.meta.url)), file);
    assert.doesNotMatch(mail.html, /#(?:22c55e|4ade80|10b981|34d399|75eda7|ffd700|facc15)/i);
    assert.doesNotMatch(mail.html, /verify your email/i);
});

test('a Facebook player the bell told is emailed once, with an unsubscribe link, and never again', async () => {
    const w = world([player(1)], { low_chip_notices: [{ user_id: id(1), stage: 'verify_for_chips', created_at: at(1) }] });
    const first = await run(w);
    assert.equal(first.out.emailed, 1);
    assert.equal(first.out.facebook, 1);
    assert.deepEqual(first.mails[0].to, ['player1@gmail.com']);
    assert.match(first.mails[0].html, /\/go\/c\/abcdef012345\?via=email/);
    assert.match(first.mails[0].html, /Unsubscribe/);
    assert.match(first.mails[0].text, /Smarter\.Poker, .+\d{5}/);
    assert.equal(w.sb.calls.find(([name]) => name === 'fn_promo_message_claim')[1].p_stage, 'chips_waiting');
    const second = await run(w);
    assert.equal(second.out.emailed, 0);
    assert.equal(second.mails.length, 0);
});

test('a Facebook player whose profile has no email is found through the bell list', async () => {
    const p = player(2, { profile: { email: null } });
    const w = world([p], { low_chip_notices: [{ user_id: id(2), stage: 'verify_for_chips', created_at: at(1) }] });
    assert.deepEqual((await run(w)).mails.map((m) => m.to[0]), ['player2@gmail.com']);
});

test('nobody is emailed who is not owed, not ready, or said stop', async () => {
    const offer = (n, offer_type, status) => ({ club_invite_promo_offers: [{ user_id: id(n), offer_type, status }] });
    const cases = {
        'phone verified': [player(3, { profile: { phone_verified: true } })],
        'email not confirmed': [player(3, { user: { email_confirmed_at: null } })],
        'holds the 35 ticket': [player(3), offer(3, 'ticket35', 'pending')],
        'offer already settled': [player(3), offer(3, 'chips25', 'auto_issued')],
        'paid by the signup door': [player(3), { sp_signup_welcome_back_awards: [{ user_id: id(3), status: 'awarded' }] }],
        'refused on review': [player(3), { ca_signup_bonus_reviews: [{ user_id: id(3), decision: 'denied' }] }],
        'sent 25 by hand': [player(3), { chip_transactions: [{ to_user_id: id(3), transaction_type: 'promo_wallet_send', amount: 25, is_reversed: false }] }],
        'signed up before the offer': [player(3, { provider: 'google', profile: { created_at: '2026-12-01T00:00:00Z' }, user: { created_at: '2026-12-01T00:00:00Z' } })],
        'a test account': [player(3, { email: 'x@example.invalid' })],
        'a horse': [player(3, { profile: { is_horse: true } })],
        'unsubscribed': [player(3), { email_preferences: [{ user_id: id(3), unsubscribed_at: at(1) }] }],
        'muted': [player(3), { notification_preferences: [{ user_id: id(3), mute_all: true }] }],
        'on the site now': [player(3, { profile: { last_seen: new Date(NOON - 5000).toISOString() } })],
        'an email signup an hour old': [player(3, { provider: 'email', days: 1 / 24 })],
    };
    for (const [why, [person, rows]] of Object.entries(cases)) assert.equal((await run(world([person], rows))).mails.length, 0, why);
    assert.equal((await run(world([player(3, { provider: 'google' })]))).mails.length, 1, 'any other signup still owed hears too');
    assert.equal((await run(world([player(3)]), { now: NIGHT })).out, null, 'never at night');
    assert.equal((await run(world([player(3)], { notification_preferences: [{ user_id: id(3), marketing_enabled: false }] }))).mails.length, 1, 'the switch nobody was offered is not a choice');
});

test('only Facebook signups are emailed until Dan opens it to every signup', async () => {
    assert.equal(CHIPS_WAITING_EVERY_SIGNUP.live, false);
    const w = world([player(5), player(6, { provider: 'google' }), player(7, { provider: 'email' })]);
    const { out, mails } = await run(w, { everySignup: undefined });
    assert.deepEqual(mails.map((m) => m.to[0]), ['player5@gmail.com']);
    assert.equal(out.otherSignups, 2);
});

test('the database decides who is paid, so the two tests must read the same facts', () => {
    const owed = { user: player(4).user, profile: player(4).profile };
    assert.equal(chipsStillOwed(owed), true);
    const early = player(4, { profile: { created_at: '2026-12-20T00:00:00Z' }, user: { created_at: '2026-12-20T00:00:00Z' } });
    assert.equal(chipsStillOwed(early), false);
    assert.equal(chipsStillOwed({ ...early, offers: [{ offer_type: 'chips25', status: 'pending' }] }), true);
});

test('the reminder Dan has not read is off, and off means nothing is read or sent', async () => {
    assert.equal(CHIPS_WAITING_AGAIN.live, false);
    const silent = { from: () => assert.fail('read while off'), rpc: () => assert.fail('sent while off') };
    assert.equal(await runChipsWaitingEmail(silent, { again: true, now: NOON }), null);
});

test('switched on, the chips reminder goes once, after its wait, and not to a player who finished', async () => {
    const told = (n, days, stage) => ({ user_id: id(n), stage, created_at: at(days) });
    const w = world([player(5), player(6), player(7, { profile: { phone_verified: true } })], { low_chip_notices: [told(5, 5, 'chips_waiting'), told(6, 1, 'chips_waiting'), told(7, 5, 'chips_waiting')] });
    const first = await run(w, { again: true, live: true });
    assert.deepEqual(first.mails.map((m) => m.to[0]), ['player5@gmail.com']);
    assert.equal(first.mails[0].subject, 'Your 25 Free Chips Are Still Waiting');
    assert.equal((await run(w, { again: true, live: true })).mails.length, 0);
});

test('the VIP nudge and its 48 hour reminder go through the code that counts the visit', async () => {
    for (const [runNudge, hours, entry, now] of [[runVipSignupNudges, 2.5, 'vip_nudge', NOON], [runVipSignupFollowupNudges, 50, 'vip_nudge_48h', NOON]]) {
        const joined = new Date(NOON - hours * 3_600_000).toISOString();
        const w = world([player(5)], { club_members: [{ user_id: id(5), club_id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', role: 'player', is_active: true, status: 'active', joined_at: joined }], clubs: [{ id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', owner_id: id(99) }], messenger_blocked: [], social_messages: [] });
        const mails = []; const bells = [];
        const gate = createPromoLimit(w.sb, { now: () => new Date(now), sendEmail: async (mail) => { mails.push(mail); return { ok: true }; } });
        const out = await runNudge(w.sb, { push: gate.push, sendEmail: gate.sendEmail, notify: async (_sb, bell) => { bells.push(bell); return { ok: true, push: { sent: false, accepted: 0 } }; }, resolveOffer: async () => ({ eligible: true }), now });
        assert.equal(out.emailed, 1, entry);
        assert.equal(out.phones, 0, 'a bell is not counted as a phone');
        assert.equal(bells[0].url, '/go/c/abcdef012345?via=push');
        assert.match(mails[0].html, /\/go\/c\/abcdef012345\?via=email/);
        assert.match(mails[0].text, /\/go\/c\/abcdef012345\?via=email/);
        assert.doesNotMatch(mails[0].html + mails[0].text, /entry=vip_nudge/, 'no second, uncounted link');
    }
});

test('every new message is classified, has its own receipt, and its link is counted', async () => {
    assert.deepEqual(classifyMessage(chipsWaitingKey(id(1))), { kind: 'timed', stage: 'chips_waiting' });
    assert.deepEqual(classifyMessage(chipsWaitingKey(id(1), true)), { kind: 'timed', stage: 'chips_waiting_again' });
    assert.deepEqual(classifyMessage(vipFollowupKey(id(1))), { kind: 'promo', stage: 'vip_signup_48h' });
    for (const stage of TRACKED_STAGES) assert.match(NOTICE_PAGES[stage]('email'), /^\/hub\/(verify-phone|vip-membership\/monthly\?entry=vip_nudge_(48h_)?email)$/);

    const { sb } = world([], { low_chip_notices: [{ user_id: id(1), stage: 'vip_signup_20m', code: 'abcdef012345', created_at: at(1) }] });
    assert.equal(await noticePage(sb, 'abcdef012345', 'email'), '/hub/vip-membership/monthly?entry=vip_nudge_email');
    assert.equal(await recordClickedLink(sb, 'https://smarter.poker/go/c/abcdef012345?via=email'), true);
    assert.equal(await recordClickedLink(sb, 'https://smarter.poker/hub'), false);
    assert.equal(await recordOwnNoticeVisit(sb, id(1), 'message'), true);
    assert.equal(await recordOwnNoticeVisit(sb, id(2), 'push'), false);
    assert.deepEqual(sb.calls, [['fn_low_chips_visit', { p_code: 'abcdef012345', p_via: 'email' }], ['fn_low_chips_visit', { p_code: 'abcdef012345', p_via: null }]]);
});

test('"sent" on a push receipt is never read as a phone that rang', () => {
    assert.equal(rangPhone({ ok: true, push: { sent: false, accepted: 0 } }), false);
    assert.equal(rangPhone({ ok: true, push: { sent: true, accepted: 2 } }), true);
    assert.equal(rangPhone(null), false);
});

test('the minute job sends it, and the page that asks for a missing email goes on by itself', () => {
    const job = read('pages/api/messenger/dispatch-scheduled.js');
    assert.match(job, /await emailWhoseChipsWait\(/);
    assert.equal(attachedEmailConfirmed({ email: 'a@b.co', email_confirmed_at: at(0) }), true);
    assert.equal(attachedEmailConfirmed({ email: 'a@b.co' }), false);
    assert.equal(attachedEmailConfirmed({ new_email: 'a@b.co' }), false);
    const callback = read('pages/auth/callback.js');
    assert.match(callback, /refreshSession\(\);\s+if \(stopped \|\| !attachedEmailConfirmed\(data\?\.session\?\.user\)\) return;[\s\S]{0,200}attachEmailReturnUrl\(window\.location\.origin\)/);
    assert.doesNotMatch(callback, /#75eda7/i);
});
