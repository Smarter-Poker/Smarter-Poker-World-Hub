// Out of chips / low on chips notice (Dan, 2026-12-24). Runs the real sender
// against a fake database; the database rules themselves are proven on a real
// PostgreSQL 17 by scripts/qualify-low-chips-pg17.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { decideLowChips, inSendHours, runLowChipsNotices } from '../src/lib/promoCampaigns/lowChipsNotice.mjs';
import { LIFECYCLE_TRIGGERS, renderLifecycleEmail } from '../src/lib/promoCampaigns/lifecycleEngine.mjs';
import { buildLowChipsCopy, chipsText, hostMessage, smsSegments } from '../src/lib/promoCampaigns/lowChipsEmail.mjs';
import { funnelHealthEvents, withLowChipsHealth } from '../src/lib/acquisition/funnelHealthAlerts.mjs';
import { LOW_CHIP_TEXTS_LABEL, LOW_CHIP_TEXTS_TERMS } from '../src/config/lowChipTexts.mjs';

const NOON = new Date('2026-12-24T18:00:00Z'); // noon in Chicago
const CLUB = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
const row = (over = {}) => ({
    user_id: '11111111-1111-4111-8111-111111111111', club_id: CLUB, club_name: 'KINGS CLUB', username: 'grinder',
    stage: 'out', chips: 0, bust_key: '22222222-2222-4222-8222-222222222222', email: 'grinder@gmail.com', phone: '3122340100',
    sms_consent: true, marketing_off: false, host_kind: 'agent', reload_pushed: false, timezone: null, bonus_percent: null, bonus_max: null, blocked: null, ...over,
});

function world({ rows = [row()], firstPlay = [], subscribers = [], textsSent = 0, claimSays = {}, fail = {}, phone = { sent: false, outboxId: 'o1' } } = {}) {
    const claimed = new Set();
    const w = { emails: [], texts: [], pushes: [], finished: [], claims: 0 };
    w.sb = {
        async rpc(name, args) {
            if (fail[name]) return { data: null, error: { message: 'down' } };
            if (name === 'fn_low_chips_candidates') return { data: rows, error: null };
            if (name === 'fn_first_play_candidates') return { data: firstPlay, error: null };
            if (name === 'fn_low_chips_claim') {
                w.claims += 1;
                const key = `${args.p_user}:${args.p_stage}:${args.p_bust_key}`;
                if (claimed.has(key)) return { data: { ok: false, reason: 'capped' }, error: null };
                claimed.add(key);
                return { data: { ok: true, id: `notice-${claimed.size}`, code: 'abcdef012345', ...claimSays }, error: null };
            }
            if (name === 'fn_low_chips_finish') { w.finished.push(args); return { data: null, error: null }; }
            throw new Error(`unexpected rpc ${name}`);
        },
        from(table) {
            if (table === 'low_chip_notices') {
                const q = { then: (done) => done(fail.texts ? { data: null, error: { message: 'down' } } : { data: Array.from({ length: textsSent }, (_, id) => ({ id })), error: null }) };
                for (const f of ['select', 'eq', 'gte', 'limit']) q[f] = () => q;
                return q;
            }
            assert.equal(table, 'newsletter_subscribers');
            const q = { select: () => q, order: () => q, range: async () => (fail.subscribers ? { data: null, error: { message: 'down' } } : { data: subscribers, error: null }) };
            return q;
        },
    };
    w.run = (over = {}) => runLowChipsNotices(w.sb, {
        dryRun: false, now: NOON,
        sendEmailFn: async (m) => { w.emails.push(m); return { ok: true, id: 'e' }; },
        sendSmsFn: async (body, o) => { w.texts.push({ body, ...o }); return { ok: true, id: 's' }; },
        notifyFn: async (_sb, n) => { w.pushes.push(n); return { ok: true, push: phone }; },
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
    assert.equal(w.pushes[0].url, '/go/c/abcdef012345?via=push');
    assert.equal(w.emails[0].replyTo, 'Support@Smarter.Poker');
    assert.match(w.emails[0].html, /href="https:\/\/smarter\.poker\/go\/c\/abcdef012345[?"]/);
    assert.deepEqual(w.finished[0].p_channels, { email: 'sent', sms: 'sent', bell: 'sent', push: 'sent' });

    const second = await w.run();
    assert.deepEqual([w.emails.length, w.texts.length, w.pushes.length], [1, 1, 1]);
    assert.deepEqual(second.skipped, { capped: 1 });
});

test('the bell and the phone alert are two results, and a player with no alerts on is not a failure', async () => {
    const quiet = world({ phone: { sent: false, skipped: true, outboxId: null, reason: 'no_subscription' } });
    const out = await quiet.run();
    assert.deepEqual([out.belled, out.pushed, out.failed], [1, 0, 0]);
    assert.deepEqual(quiet.finished[0].p_channels, { email: 'sent', sms: 'sent', bell: 'sent', push: 'not sent: no_subscription' });
    const lost = world();
    await lost.run({ notifyFn: async () => ({ ok: false, refused: 'insert failed' }) });
    assert.deepEqual(lost.finished[0].p_channels, { email: 'sent', sms: 'sent', bell: 'failed: insert failed' }, 'no bell, so no claim about a phone alert');
    const table = readFileSync(new URL('../src/components/admin/PromoNoticeResults.jsx', import.meta.url), 'utf8');
    assert.match(table, /bell: 'Bell', push: 'Phone Alert'/);
    assert.match(table, /r\.channel === 'push' && !r\.opens_tracked \? CHANNELS\.bell/, 'the other senders only write the bell row');
});

test('the low stage says how many chips are left', async () => {
    const w = world({ rows: [row({ stage: 'low', chips: '3.4' })] });
    await w.run();
    assert.equal(w.emails[0].subject, 'You Are Down To 3.40 Chips In KINGS CLUB');
    assert.match(w.texts[0].body, /You Are Down To 3\.40 Chips In KINGS CLUB\./);
});

test('a dry run counts and sends and claims nothing', async () => {
    const w = world({ rows: [row({ bonus_percent: 25, bonus_max: 250 }), row({ user_id: 'b', stage: 'low', sms_consent: false }), row({ user_id: 'c', blocked: 'capped' })] });
    const out = await w.run({ dryRun: true });
    assert.deepEqual(out.due, { out: 1, low: 1, promo: 0, first_play: 0 });
    assert.deepEqual([out.withEmail, out.withText, out.withBonus], [2, 1, 1]);
    assert.deepEqual(out.skipped, { capped: 1 });
    assert.deepEqual([w.claims, w.emails.length, w.texts.length, w.pushes.length], [0, 0, 0, 0]);
    assert.equal((await runLowChipsNotices(w.sb, { now: NOON })).dryRun, true, 'dry is the default');
});

test('a text needs the separate opt-in and a real phone', async () => {
    for (const over of [{ sms_consent: false }, { phone: null }]) {
        const w = world({ rows: [row(over)] });
        const out = await w.run();
        assert.equal(w.texts.length, 0, JSON.stringify(over));
        assert.equal(out.emailed, 1);
    }
});

test('the claim has the last word on the text: another job may have sent the second one since', async () => {
    const w = world({ claimSays: { text_ok: false } });
    const out = await w.run();
    assert.deepEqual([w.emails.length, w.texts.length, w.pushes.length, out.failed], [1, 0, 1, 0]);
    assert.deepEqual(out.skipped, { text_cap: 1 });
    assert.equal(w.finished[0].p_channels.sms, 'not sent: two texts this month already');
    const allowed = world({ claimSays: { text_ok: true } });
    await allowed.run();
    assert.equal(allowed.texts.length, 1);
});

test('two promotional texts this month, from any sender, stop the text and nothing else', async () => {
    const w = world({ textsSent: 2 });
    const out = await w.run();
    assert.deepEqual([w.emails.length, w.texts.length, w.pushes.length], [1, 0, 1]);
    assert.deepEqual(out.skipped, { text_cap: 1 });
    const textOnly = world({ textsSent: 2, rows: [row({ marketing_off: true })] });
    await textOnly.run();
    assert.equal(textOnly.claims, 0, 'nothing left to send, so the notice is not used up');
    const blind = world({ fail: { texts: true } });
    assert.deepEqual((await blind.run()).skipped, { texts_unreadable: 1 });
    assert.deepEqual([blind.claims, blind.texts.length], [0, 0], 'the next hour asks again');
});

test('every reason the database gives stops every channel', async () => {
    for (const blocked of ['test_account', 'self_excluded', 'own_limit', 'muted', 'in_tournament', 'cashout_pending', 'holds_ticket', 'still_playing', 'capped']) {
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
        const w = world({ rows: [row({ sms_consent: false })], subscribers: [sub] });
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

test('an unreadable player list or unsubscribe list sends to nobody, and says so', async () => {
    const off = world({ fail: { subscribers: true } });
    await assert.rejects(off.run(), /unreadable/);
    assert.deepEqual([off.claims, off.emails.length, off.texts.length], [0, 0, 0]);
    const none = world({ fail: { fn_low_chips_candidates: true, fn_first_play_candidates: true } });
    assert.match((await none.run()).error, /low chips players unreadable: down; first play players unreadable: down/);
    assert.equal(none.claims, 0);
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

test('marketing off stops email and push, and only a text the player asked for by name still goes', async () => {
    const asked = world({ rows: [row({ marketing_off: true })] });
    const out = await asked.run();
    assert.deepEqual([out.emailed, out.texted, out.pushed], [0, 1, 0]);
    const never = world({ rows: [row({ marketing_off: true, sms_consent: false })] });
    assert.deepEqual((await never.run()).skipped, { marketing_off: 1 });
    const stopped = world({ rows: [row({ marketing_off: true })], subscribers: [{ email: 'sms:+13122340100', is_active: false }] });
    assert.deepEqual((await stopped.run()).skipped, { marketing_off: 1 }, 'a STOP reply beats the yes');
});

test('a player the Kings Club reload push just reached is not rung a second time', async () => {
    const w = world({ rows: [row({ reload_pushed: true })] });
    const out = await w.run();
    assert.deepEqual([out.emailed, out.texted, out.pushed], [1, 1, 0]);
});

const PROMO = { locked: 25, fee_target: 100, fee_progress: 0, open_grants: 1, expires_at: '2027-01-04T03:00:00Z' };
const CASES = [{ stage: 'first_play', chips: 25, promo: PROMO }, { stage: 'first_play', chips: 1234.56, promo: null }, { stage: 'promo', promo: PROMO }, { stage: 'promo', promo: { ...PROMO, locked: 1234.56, fee_target: 4938.24, fee_progress: 1204.44, open_grants: 3 } }, { stage: 'out' }, { stage: 'low', chips: 1 }, { stage: 'low', chips: 3.4 }, { stage: 'out', bonusPercent: 25, bonusMax: 250 }]
    .flatMap((c) => [null, 'agent', 'club'].map((hostKind) => ({ clubId: CLUB, clubName: 'KINGS CLUB', code: 'abcdef012345', hostKind, ...c })));

test('the main button texts the agent or owner who published a number; otherwise it opens the bonus or the wallet', () => {
    const of = (c) => { const x = buildLowChipsCopy({ clubId: CLUB, clubName: 'KINGS CLUB', code: 'abcdef012345', ...c }); return [x.main.label, x.mainPath, x.second?.label ?? null]; };
    const wallet = `/hub/club-arena/wallet?club=${CLUB}`;
    const link = '/go/c/abcdef012345?via=email';
    assert.deepEqual(of({ hostKind: 'agent' }), ['Text My Agent', link, 'Open My Club Wallet']);
    assert.deepEqual(of({ hostKind: 'club' }), ['Text My Club Owner', link, 'Open My Club Wallet']);
    // The link decides where to go when it is tapped, and counts the tap.
    assert.deepEqual(of({}), ['Open My Club Wallet', link, null]);
    assert.deepEqual(of({ bonusPercent: 25 }), ['See My First Deposit Bonus', link, 'Open My Club Wallet']);
    assert.deepEqual(of({ code: null }), ['Open My Club Wallet', wallet, null], 'without a code, straight there');
    assert.deepEqual(of({ code: null, bonusPercent: 25 })[1], `/hub/club-arena/clubs/${CLUB}/promotions`);
    assert.equal(hostMessage({ stage: 'out', bonusPercent: 25, playerNumber: '777' }), 'Hi, I Would Like To Make My First Deposit And Get The 25% First Deposit Bonus. I Am Player 777 On Smarter.Poker.');
    assert.equal(hostMessage({ stage: 'low' }), 'Hi, I Am Low On Chips And Would Like To Re-Up.');
});

test('the promo reminder uses the wallet figures and the real date, and opens the lobby', async () => {
    const w = world({ rows: [row({ stage: 'promo', chips: 25, host_kind: null, promo: PROMO, reload_pushed: true })] });
    const out = await w.run();
    assert.deepEqual([out.due.promo, out.emailed, out.texted, out.pushed], [1, 1, 1, 1]);
    const { html, subject } = w.emails[0];
    assert.equal(subject, 'You Have 25 Free Chips Waiting In KINGS CLUB');
    assert.match(html, /Play With All Of Them Now\. Pay 100 In Fees To Unlock All 25\./);
    assert.match(html, /They Expire January 3, 2027\./, 'the player calendar, not UTC');
    assert.match(html, /<a href="https:\/\/smarter\.poker\/go\/c\/abcdef012345\?via=email[^>]*><img [^>]*alt="Play Now"/);
    assert.equal(w.pushes[0].title, 'You Have 25 Free Chips Waiting');

    const started = buildLowChipsCopy({ stage: 'promo', clubId: CLUB, clubName: 'KINGS CLUB', promo: { ...PROMO, fee_progress: 39.5, expires_at: null } });
    assert.equal(started.offer, 'Play With All Of Them Now. Pay 60.50 More In Fees To Unlock All 25.', 'the whole 4x, less what is paid');
    // Dan, 2026-12-25: strictly the 4x and the 2x, never a part of a promo.
    assert.doesNotMatch(started.offer + started.sms, /Every|Unlocks|Quarter/);
    assert.doesNotMatch(started.how, /Expire/, 'no date is made up');
    assert.equal(buildLowChipsCopy({ stage: 'promo', clubId: CLUB, promo: { ...PROMO, open_grants: 2 } }).how, 'The First Of Them Expire January 3, 2027.');
});

test('day one: the exact chips, the end date, one tap to a table, on every channel the player allows', async () => {
    const player = row({ stage: 'first_play', chips: '10.62', host_kind: null, promo: { locked: 10.62, expires_at: '2027-01-04T03:00:00Z' }, sms_consent: false });
    const w = world({ rows: [], firstPlay: [player] });
    const out = await w.run();
    assert.deepEqual([out.due.first_play, out.emailed, out.texted, out.pushed, out.error], [1, 1, 0, 1, undefined], 'no recorded yes, no text');
    assert.equal(w.emails[0].subject, 'Your 10.62 Free Chips Are Ready To Play In KINGS CLUB');
    assert.match(w.emails[0].html, /Your Chips Expire January 3, 2027\./);
    assert.match(w.emails[0].html, /<a href="https:\/\/smarter\.poker\/go\/c\/abcdef012345\?via=email[^>]*><img [^>]*alt="Play Now"/);
    assert.equal(w.pushes[0].url, '/go/c/abcdef012345?via=push');
    const said = world({ rows: [], firstPlay: [{ ...player, sms_consent: true }] });
    await said.run();
    assert.match(said.texts[0].body, /^Smarter\.Poker: Your 10\.62 Free Chips Are Ready To Play In KINGS CLUB\. They Expire Jan 3\. Play Now: https:\/\/smarter\.poker\/go\/c\/abcdef012345 Reply STOP To Opt Out$/);
    const stopped = world({ rows: [], firstPlay: [{ ...player, marketing_off: true }] });
    assert.deepEqual((await stopped.run()).skipped, { marketing_off: 1 });
    const both = world({ rows: [row()], firstPlay: [player] });
    assert.deepEqual([(await both.run()).emailed, both.emails.length], [1, 1], 'a player on both lists is told once');
    // No date known: none is made up.
    assert.doesNotMatch(buildLowChipsCopy({ stage: 'first_play', chips: 25, clubId: CLUB }).how, /Expire/);
});

test('one list that cannot be read does not stop the other, and still opens the alert', async () => {
    for (const [broken, rest] of [['fn_first_play_candidates', { rows: [row()] }], ['fn_low_chips_candidates', { firstPlay: [row({ stage: 'first_play', chips: 25 })] }]]) {
        const w = world({ ...rest, fail: { [broken]: true } });
        const out = await w.run();
        assert.equal(out.emailed, 1, broken);
        assert.equal(withLowChipsHealth({ issues: [] }, out).issues[0].code, 'low_chips_notice_failed');
    }
    // One stage whose every send fails, while another stage goes out.
    const w = world({ rows: [row()], firstPlay: [row({ user_id: 'b', stage: 'first_play', chips: 25, email: 'new@gmail.com', sms_consent: false })] });
    const refuse = (m) => ({ ok: !/Ready To Play/.test(m.subject || m.title), error: 'refused' });
    const out = await w.run({ sendEmailFn: async (m) => refuse(m), notifyFn: async (_sb, n) => refuse(n) });
    assert.deepEqual([out.emailed, out.failedStages], [1, ['first_play']]);
    assert.match(withLowChipsHealth({ issues: [] }, out).issues[0].message, /every send failed for: first_play/);
});

test('the link page picks the table when it is tapped and falls back to the club lobby', () => {
    const page = readFileSync(new URL('../pages/go/c/[code].js', import.meta.url), 'utf8');
    assert.match(page, /rpc\('fn_low_chips_visit'/);
    assert.ok(page.indexOf("notice.stage === 'first_play' && notice.table_id") < page.indexOf("notice.stage === 'promo' || notice.stage === 'first_play'"));
    assert.ok(page.indexOf('isLinkPreviewBot(req') < page.indexOf("'fn_low_chips_visit'"), 'a preview is not an open');
});

test('chips read with two decimals unless they are whole', () => {
    assert.deepEqual([3.4, 0.05, 250, 1234.5, 0].map(chipsText), ['3.40', '0.05', '250', '1,234.50', '0']);
});

test('a text is one or two segments, carries only the short link, and STOP', () => {
    assert.deepEqual([smsSegments('a'.repeat(160)), smsSegments('a'.repeat(161)), smsSegments('é'), smsSegments('é'.repeat(71))], [1, 2, 1, 2]);
    for (const c of CASES) for (const clubName of ['KINGS CLUB', 'X'.repeat(60), 'Café ♠ Club']) {
        const { sms } = buildLowChipsCopy({ ...c, clubName });
        assert.ok(smsSegments(sms) <= 2, `${sms.length}: ${sms}`);
        assert.deepEqual(sms.match(/https?:\S+/g), ['https://smarter.poker/go/c/abcdef012345']);
        assert.match(sms, / Reply STOP To Opt Out$/);
    }
});

test('the look and the words: official logo, his address, a real link behind every button, no gold, no em dashes', () => {
    assert.ok(LIFECYCLE_TRIGGERS.includes('low_chips'));
    for (const lowChips of CASES) {
        const copy = buildLowChipsCopy(lowChips);
        const mail = renderLifecycleEmail({ trigger: 'low_chips', username: 'grinder', lowChips, unsubscribeUrl: 'https://smarter.poker/u' });
        const all = [mail.subject, mail.preheader, mail.html, mail.text, copy.sms, copy.body].join('\n');
        assert.doesNotMatch(all, /[\u2013\u2014]|\$|dollar|cash|money|yellow|gold|#4fc1b3|undefined|null/i);
        for (const line of [mail.subject, copy.headline, copy.offer, copy.how, copy.main.label]) assert.doesNotMatch(line, /(^|\s)[a-z]/, line);
        for (const part of [mail.html, mail.text]) {
            assert.match(part, /PO Box 1905, 9624 Cicero Ave, Oak Lawn, IL 60453/);
            assert.match(part, /708-886-3172/);
            assert.match(part, /Just Reply To This Email/);
            assert.match(part, /Unsubscribe/);
        }
        for (const [, src] of mail.html.matchAll(/<img src="https:\/\/smarter\.poker\/([^"]+)"/g)) assert.ok(existsSync(new URL(`../public/${src}`, import.meta.url)), src);
        assert.match(mail.html, /smarter-poker-logo\.png" width="150" alt="Smarter\.Poker"/);
        assert.match(mail.html, new RegExp(`<a href="[^"]+"[^>]*><img [^>]*alt="${copy.main.label}"`));
    }
});

test('the text choice says what the law asks for and is never made for the player', () => {
    assert.equal(LOW_CHIP_TEXTS_LABEL, 'Text Me When I Am Low On Chips Or Have Free Chips Waiting');
    for (const must of [/Up To 2 Texts A Month/, /Message And Data Rates May Apply/, /Reply STOP/, /HELP/, /Not A Condition/, /Automated Promotional Texts/, /Free Chips Waiting/]) assert.match(LOW_CHIP_TEXTS_TERMS, must);
    const card = readFileSync(new URL('../src/components/notifications/LowChipTextsCard.jsx', import.meta.url), 'utf8');
    assert.match(card, /\[checked, setChecked\] = useState\(false\)/);
    assert.match(readFileSync(new URL('../pages/hub/settings/notifications.js', import.meta.url), 'utf8'), /<LowChipTextsCard /);
});

test('the route hands out the exact words with the version it accepts, from the one file that holds them', () => {
    const route = readFileSync(new URL('../pages/api/notifications/low-chip-texts.js', import.meta.url), 'utf8');
    assert.match(route, /import \{ LOW_CHIP_TEXTS_LABEL, LOW_CHIP_TEXTS_TERMS, LOW_CHIP_TEXTS_VERSION \} from '[^']+lowChipTexts\.mjs'/);
    assert.match(route, /const wording = \{ version: LOW_CHIP_TEXTS_VERSION, label: LOW_CHIP_TEXTS_LABEL, terms: LOW_CHIP_TEXTS_TERMS \};/);
    assert.match(route, /status\(200\)\.json\(\{[^}]*\bwording \}\)/);
    assert.match(route, /if \(on && wordingVersion !== LOW_CHIP_TEXTS_VERSION\) return res\.status\(409\)/);
});

test('the promo rules have one copy, and it is what Club Arena enforces', async () => {
    const { PROMO_CHIP_RULES, VIP_RENEWAL_BONUS_ANSWER } = await import('../src/lib/promo/promoChipRules.mjs');
    const { CLUB_ARENA_ENTRIES } = await import('../src/lib/geevesKB/clubsAndFinancials.js');
    const help = CLUB_ARENA_ENTRIES.find((entry) => entry.id === 'ca-promo-cashout').answer;
    assert.ok(help.includes(PROMO_CHIP_RULES));
    assert.ok(help.includes('There Is No Part Release'));
    for (const line of [
        'Active Promo Chips Require Four Times Their Amount In Qualifying Fees Before They Can Be Cashed Out.',
        'Losing Or Returning All Promo Chips And Restricted Promo Profits Ends That Requirement Permanently.',
        'If You Hold Under 25 Promo Chips And Have Over 25 Chips In Unrestricted Net Deposits, Your Deposited Chips And Real Profits Can Be Cashed Out Immediately While Only The Promo Chips Keep Their Play-Through Requirement.',
        'To Cash Out Promo Winnings, Pay Twice Those Winnings In Additional Qualifying Fees.',
        'Cashouts Open 14 Days After Signup.',
        'A Deposit Does Not End The Rules On Promo Chips Or On Winnings From Them.',
        'Promo Chips Can Be Used At Any Cash Stakes And For Tournament Entries, Rebuys, Re-Entries And Add-Ons Of Any Price.',
        'Total Cashouts Are Limited To 100 Times The Promo Chips Received Plus Net Deposits Until Net Deposits Reach 100 Chips',
        'Return To Their Fund If The Player Plays No Hand Or Event Within 7 Days.',
        'Promo Chips Do Not Expire,',
    ]) assert.ok(PROMO_CHIP_RULES.includes(line), line);

    // Dan, 2026-12-26: "7 days never used = expired. if they played one cent = never expired". On
    // December 27 signup and help still said 30 days, 0.25/0.50 and 50 chip events, and the store
    // said the VIP chips expire: each page had its own typed copy and only some were changed.
    const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
    const pages = {
        signup: read('../pages/auth/signup.js'),
        help: read('../src/lib/geevesKB/clubsAndFinancials.js'),
        store: read('../pages/hub/diamond-store.js'),
    };
    assert.match(pages.signup, /const promoPlayThroughTerms = PROMO_CHIP_RULES;/);
    assert.match(pages.store, /a: VIP_RENEWAL_BONUS_ANSWER,/);
    for (const [name, text] of Object.entries({ ...pages, rules: PROMO_CHIP_RULES, answer: help, vip: VIP_RENEWAL_BONUS_ANSWER })) {
        assert.doesNotMatch(text, /Up To 0\.25\/0\.50|Events Up To 50 Chips|Promo Chips[^.]{0,60} Expire (After )?30 Days(?! Without)|\d+x The Promo|Promo Chips Are Locked|A Promo Unlocks/, name);
    }
    for (const [name, text] of Object.entries(pages)) {
        assert.doesNotMatch(text, /Four Times All Promo Chips Ever Received|Four Times The Promo Chips Received|Total Cashouts Are Limited To/, `${name} types the rule itself`);
    }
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

test('a send that reaches nobody opens one critical alert, and the next good run closes it', () => {
    const healthy = { issues: [], unreadCodes: [], metrics: {} };
    const at = NOON.getTime();
    const good = { emailed: 3, texted: 0, pushed: 0, failed: 1, skipped: {} };
    for (const bad of [{ error: 'low chips players unreadable: statement timeout' }, { ...good, emailed: 0, failed: 4 }, { ...good, skipped: { claim_failed: 2 } }]) {
        const [event, ...rest] = funnelHealthEvents(withLowChipsHealth(healthy, bad), [], at);
        assert.deepEqual([event.status, event.severity, event.payload.subject, rest.length], ['firing', 'critical', 'low_chips_notice_failed', 0]);
    }
    const open = [{ id: 7, payload: { subject: 'low_chips_notice_failed' } }];
    assert.deepEqual(funnelHealthEvents(withLowChipsHealth(healthy, good), open, at).map((e) => [e.status, e.payload.resolves_event_ids]), [['resolved', [7]]]);
    assert.equal(withLowChipsHealth(healthy, null), healthy);
    assert.match(readFileSync(new URL('../pages/api/cron/signup-welcome-back.js', import.meta.url), 'utf8'), /recordFunnelHealth\(sb, withLowChipsHealth\(health, lowChips, promoLimit\.summary\)\)/);
});
