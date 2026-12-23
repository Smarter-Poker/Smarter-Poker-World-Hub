/**
 * MAGAZINE ROOM INVITES AND PLAYER STORIES: THE LAWS (Dan, 2026-12-22).
 *
 * Dan approved print copies for poker rooms and permission-based player
 * stories on two conditions: room invites wait for his approval before going
 * out, and player stories need each player's permission. His standing ruling
 * also holds: simulated players are ordinary players under their screen names
 * and are never labelled or revealed anywhere. These laws pin:
 *
 *   1. No send path without a per-send admin confirmation (room invites and
 *      player story requests), and no cron or key-only send.
 *   2. Recipients exclude test or synthetic addresses, rooms that already
 *      asked for copies, and rooms with no usable address.
 *   3. Simulated players are never picked and never labelled.
 *   4. A player story prints only when its permission is granted.
 *   5. A player answers only their own row (route and database).
 *   6. The root cause of "0 room requests": the integer poker_venues id goes
 *      in poker_venue_id, never in the legacy uuid venue_id column.
 *
 * Pure: no database, no network. Run:
 *   node --test __tests__/magazine-rooms-players.law.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    ROOM_INVITE_FORM_URL,
    buildRoomInviteDraft,
    buildRoomInviteRecipients,
    roomInviteDraftProblems,
    verifyRoomInviteConfirmation,
} from '../src/lib/magazine/roomInvites.mjs';
import {
    attachPlayerStoriesToManifest,
    buildPlayerStoryRequestDraft,
    decidePlayerAnswer,
    pickClubChampion,
    pickHandOfMonthPlayer,
    playerStoryCopyProblems,
    selectPrintablePlayerStories,
    verifyPlayerStoryRequestConfirmation,
} from '../src/lib/magazine/playerStories.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

const HUMAN_A = '11111111-1111-4111-8111-111111111111';
const HUMAN_B = '22222222-2222-4222-8222-222222222222';
const SIM_FLAG = '33333333-3333-4333-8333-333333333333';
const SIM_FLEET = '44444444-4444-4444-8444-444444444444';
const ADMIN = '55555555-5555-4555-8555-555555555555';
const PERIOD = '2026-11';

const profiles = new Map([
    [HUMAN_A, { id: HUMAN_A, username: 'RiverRat', is_horse: false, role: 'user' }],
    [HUMAN_B, { id: HUMAN_B, username: 'NutPeddler', is_horse: false, role: 'user' }],
    [SIM_FLAG, { id: SIM_FLAG, username: 'DeepStackDan', is_horse: true, role: 'user' }],
    [SIM_FLEET, { id: SIM_FLEET, username: 'QuietTiger', is_horse: false, role: 'user' }],
    [ADMIN, { id: ADMIN, username: 'HouseAccount', is_horse: false, role: 'admin', is_admin: true }],
]);
const simulatedIds = new Set([SIM_FLEET]);

function cash(user, tournament, position, prize) {
    return { user_id: user, tournament_id: tournament, position, prize, club_id: 'c', ended_at: '2026-11-10T00:00:00Z' };
}

/** A chainable stand-in for the Supabase client that records every write. */
function fakeClient(tables = {}, { errors = {} } = {}) {
    const writes = [];
    const client = {
        writes,
        from(table) {
            const q = { table, filters: [], op: 'select', payload: null };
            const result = () => {
                if (errors[table]) return { data: null, error: { message: errors[table] } };
                if (q.op === 'insert') return { data: [{ id: 'new-row-id', ...q.payload }], error: null };
                if (q.op === 'update') {
                    const rows = (tables[table] || []).filter((r) => q.filters.every(([k, v]) => String(r[k]) === String(v)));
                    return { data: rows.map((r) => ({ ...r, ...q.payload })), error: null };
                }
                const rows = (tables[table] || []).filter((r) => q.filters.every(([k, v]) => String(r[k]) === String(v)));
                return { data: rows, error: null };
            };
            const chain = {
                select: () => chain,
                eq: (k, v) => { q.filters.push([k, v]); return chain; },
                gte: () => chain, lt: () => chain, gt: () => chain, is: () => chain, in: () => chain, order: () => chain,
                range: async () => result(),
                limit: async () => result(),
                then: (res, rej) => Promise.resolve(result()).then(res, rej),
                insert: (payload) => { q.op = 'insert'; q.payload = payload; writes.push({ table, op: 'insert', payload }); return chain; },
                update: (payload) => { q.op = 'update'; q.payload = payload; writes.push({ table, op: 'update', payload, filters: q.filters }); return chain; },
            };
            return chain;
        },
    };
    return client;
}

function fakeRes() {
    return {
        statusCode: 200, body: null, headers: {},
        setHeader(k, v) { this.headers[k] = v; },
        status(c) { this.statusCode = c; return this; },
        json(p) { this.body = p; return this; },
    };
}

// ─── 1. No send without a per-send admin confirmation ────────────────────────

test('LAW 1a: a room invite is confirmed by a signed-in admin for that room, address and exact draft', () => {
    const recipient = { venueId: 7, email: 'gm@lodgecardclub.com', ...buildRoomInviteDraft({ roomName: 'The Lodge' }) };
    recipient.draftHash = 'abcdef12';
    const good = { venueId: 7, email: 'gm@lodgecardclub.com', draftHash: 'abcdef12', confirmedByAdmin: true };
    assert.equal(verifyRoomInviteConfirmation({ auth: { kind: 'admin', userId: ADMIN }, recipient, confirmation: good }).ok, true);
    for (const kind of ['cron', 'operator']) {
        assert.equal(verifyRoomInviteConfirmation({ auth: { kind, userId: null }, recipient, confirmation: good }).reason, 'admin_session_required', kind);
    }
    const bad = [
        undefined,
        { ...good, confirmedByAdmin: false },
        { ...good, confirmedByAdmin: 'true' },
        { ...good, venueId: 8 },
        { ...good, email: 'someone@else.com' },
        { ...good, draftHash: '00000000' },
    ];
    for (const confirmation of bad) {
        assert.equal(verifyRoomInviteConfirmation({ auth: { kind: 'admin', userId: ADMIN }, recipient, confirmation }).ok, false);
    }
});

test('LAW 1b: the room invite route sends only after the confirmation gate, one room per request', () => {
    const src = read('pages/api/news/magazine-room-invites.js');
    const gate = src.indexOf('verifyRoomInviteConfirmation({ auth, recipient, confirmation: body.confirm })');
    const send = src.indexOf('await sendOne(');
    assert.ok(gate > 0 && send > gate, 'sendOne runs only after the confirmation gate');
    assert.equal((src.match(/await sendOne\(/g) || []).length, 1, 'exactly one send call site');
    assert.equal((src.match(/api\.resend\.com/g) || []).length, 1, 'exactly one mail call, inside sendOne');
    assert.ok(src.indexOf('api.resend.com') > src.indexOf('async function sendOne'), 'the mail call lives in sendOne');
    assert.doesNotMatch(src, /\.map\([^)]*sendOne|for \([^)]*recipients[\s\S]{0,80}sendOne/, 'no loop sends to many rooms');
    assert.match(src, /if \(!claimId\)/, 'a send is claimed in magazine_room_invite_sends before mail goes out');
});

test('LAW 1c: a cron secret can read the drafts but can never send', async () => {
    const saved = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'law-cron-secret-0123456789abcdef';
    let mailCalls = 0;
    try {
        const { default: handler } = await import('../pages/api/news/magazine-room-invites.js');
        const sb = fakeClient({
            poker_venues: [{ id: 9, name: 'Lodge Card Club', city: 'Austin', state: 'TX', email: 'gm@lodgecardclub.com', is_active: true, is_suppressed: false, venue_type: 'card_room', commander_enabled: true }],
        });
        const res = fakeRes();
        await handler(
            {
                method: 'POST',
                headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
                body: { action: 'send', venueId: 9, confirm: { venueId: 9, email: 'gm@lodgecardclub.com', draftHash: 'x', confirmedByAdmin: true } },
                _supabase: sb,
                _rateLimitFn: () => true,
                _fetchImpl: async () => { mailCalls += 1; return { ok: true, status: 200, json: async () => ({}) }; },
            },
            res
        );
        assert.equal(res.statusCode, 403);
        assert.equal(res.body?.reason, 'admin_session_required');
        assert.equal(mailCalls, 0, 'no mail left');
        assert.equal(sb.writes.length, 0, 'nothing was written');
    } finally {
        if (saved === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = saved;
    }
});

test('LAW 1d: a player story request is created and notified only after the admin confirms that player', () => {
    const candidate = pickClubChampion([cash(HUMAN_A, 't1', 1, 500)], { profiles, simulatedIds });
    const draft = buildPlayerStoryRequestDraft(candidate, PERIOD);
    const good = { kind: draft.kind, userId: draft.userId, token: draft.confirmToken, confirmedByAdmin: true };
    assert.equal(verifyPlayerStoryRequestConfirmation({ auth: { kind: 'admin', userId: ADMIN }, draft, confirmation: good }).ok, true);
    assert.equal(verifyPlayerStoryRequestConfirmation({ auth: { kind: 'cron' }, draft, confirmation: good }).ok, false);
    assert.equal(verifyPlayerStoryRequestConfirmation({ auth: { kind: 'admin', userId: ADMIN }, draft, confirmation: { ...good, token: 'ffffffff' } }).ok, false);
    assert.equal(verifyPlayerStoryRequestConfirmation({ auth: { kind: 'admin', userId: ADMIN }, draft, confirmation: { ...good, userId: HUMAN_B } }).ok, false);

    const src = read('pages/api/news/magazine-player-stories.js');
    const gate = src.indexOf('verifyPlayerStoryRequestConfirmation({ auth, draft, confirmation })');
    const insert = src.indexOf(".from('magazine_story_consents')\n            .insert(");
    const notify = src.indexOf('await notify(sb, req,');
    assert.ok(gate > 0 && insert > gate && notify > insert, 'gate, then the request row, then the notification');
    assert.equal((src.match(/await notify\(/g) || []).length, 1, 'one notification call site');
});

test('LAW 1e: no scheduled job reaches the send paths', () => {
    const vercel = read('vercel.json');
    assert.doesNotMatch(vercel, /magazine-room-invites|magazine-player-stories/);
    const workflows = readdirSync(join(ROOT, '.github/workflows')).map((f) => read(`.github/workflows/${f}`)).join('\n');
    assert.doesNotMatch(workflows, /api\/news\/magazine-room-invites|api\/news\/magazine-player-stories/);
});

// ─── 2. Recipients ───────────────────────────────────────────────────────────

test('LAW 2: recipients exclude test addresses, rooms already asking for copies and rooms with no address', async () => {
    const { isBlockedMagazineRoomEmail } = await import('../pages/api/news/magazine-rooms.js');
    const base = { is_active: true, is_suppressed: false, venue_type: 'card_room', commander_enabled: true, canonical_venue_id: null };
    const venues = [
        { ...base, id: 1, name: 'Good Room', city: 'Austin', state: 'TX', email: 'GM@GoodRoom.com' },
        { ...base, id: 2, name: 'Test Address Room', city: 'Austin', state: 'TX', email: 'floor@example.com' },
        { ...base, id: 3, name: 'Synthetic Room', city: 'Austin', state: 'TX', email: 'x@horse.ai' },
        { ...base, id: 4, name: 'Already Asked', city: 'Dallas', state: 'TX', email: 'boss@asked.com' },
        { ...base, id: 5, name: 'No Address Room', city: 'Waco', state: 'TX', email: null },
        { ...base, id: 6, name: 'Commander Floor Sandbox (Never A Real Room)', email: 'real@room.com' },
        { ...base, id: 7, name: 'Closed Room', email: 'closed@room.com', is_active: false },
        { ...base, id: 8, name: 'House Room', email: 'house@room.com', claimed_by: ADMIN },
        { ...base, id: 9, name: 'Staff Address Room', city: 'Reno', state: 'NV', email: '' },
        { ...base, id: 10, name: 'Asked By Name', city: 'Tulsa', state: 'OK', email: 'new@askedbyname.com' },
    ];
    const staff = [{ venue_id: 9, role: 'owner', is_active: true, email: 'owner@staffroom.com', display_name: 'Pat Owner' }];
    const { recipients, leftOut } = buildRoomInviteRecipients({
        venues,
        staff,
        profiles,
        roomRequests: [
            { poker_venue_id: 4, contact_email: 'other@asked.com', room_name: 'Already Asked', city: 'Dallas', state: 'TX' },
            { poker_venue_id: null, contact_email: 'manager@tulsa.com', room_name: 'Asked By Name', city: 'Tulsa', state: 'OK' },
        ],
        isBlockedEmail: isBlockedMagazineRoomEmail,
    });
    assert.deepEqual(recipients.map((r) => r.venueId).sort(), [1, 9]);
    const good = recipients.find((r) => r.venueId === 1);
    assert.equal(good.email, 'gm@goodroom.com');
    assert.equal(good.source, 'room_listing');
    assert.equal(recipients.find((r) => r.venueId === 9).source, 'commander_owner');
    assert.match(recipients.find((r) => r.venueId === 9).text, /^Hi Pat,/);
    const reason = Object.fromEntries(leftOut.map((r) => [r.venueId, r.reason]));
    assert.equal(reason[2], 'no_usable_address');
    assert.equal(reason[3], 'no_usable_address');
    assert.equal(reason[4], 'already_subscribed');
    assert.equal(reason[5], 'no_usable_address');
    assert.equal(reason[6], 'sandbox');
    assert.equal(reason[7], 'not_open');
    assert.equal(reason[8], 'house_room');
    assert.equal(reason[10], 'already_subscribed');
    for (const r of recipients) assert.equal(isBlockedMagazineRoomEmail(r.email), false);
    assert.throws(() => buildRoomInviteRecipients({ venues }), /blocklist/, 'the blocklist is mandatory');
    assert.match(read('pages/api/news/magazine-room-invites.js'), /isBlockedEmail: isBlockedMagazineRoomEmail/, 'the route reuses the magazine-rooms blocklist');
});

test('LAW 2b: the invite is Dan, first person, short, no dashes, and links the form', () => {
    const d = buildRoomInviteDraft({ roomName: 'The Lodge Card Club', contactName: 'sam smith' });
    assert.deepEqual(roomInviteDraftProblems(d), []);
    assert.ok(d.text.includes(ROOM_INVITE_FORM_URL));
    assert.match(d.text, /^Hi Sam,/);
    assert.match(d.text, /I'm Dan/);
    assert.doesNotMatch(`${d.subject}\n${d.text}`, /[\u2013\u2014]|\s-\s|--/);
    assert.ok(d.text.split(/\s+/).length < 170, 'short');
    assert.deepEqual(roomInviteDraftProblems({ ...d, text: `${d.text} \u2014 x` }), ['has_dash']);
});

// ─── 3. Simulated players ────────────────────────────────────────────────────

test('LAW 3: simulated players are never picked and never labelled', () => {
    const results = [
        // Simulated players and the house account cash far more often...
        ...Array.from({ length: 9 }, (_, i) => cash(SIM_FLAG, `s${i}`, 1, 9000)),
        ...Array.from({ length: 8 }, (_, i) => cash(SIM_FLEET, `f${i}`, 1, 9000)),
        ...Array.from({ length: 7 }, (_, i) => cash(ADMIN, `a${i}`, 1, 9000)),
        // ...but only people can say yes.
        cash(HUMAN_A, 'h1', 3, 400), cash(HUMAN_A, 'h2', 1, 900),
        cash(HUMAN_B, 'h3', 2, 700),
    ];
    const champ = pickClubChampion(results, { profiles, simulatedIds });
    assert.equal(champ.userId, HUMAN_A);
    assert.equal(champ.facts.cashes, 2);
    assert.equal(pickClubChampion(results.filter((r) => r.user_id !== HUMAN_A && r.user_id !== HUMAN_B), { profiles, simulatedIds }), null);

    const hand = (sender, pot) => ({
        token: sender === SIM_FLEET ? 'Abcdefgh' : 'Bcdefghj',
        sender_id: sender,
        created_at: '2026-11-05T00:00:00Z',
        view_count: 1,
        preview: { senderName: profiles.get(sender).username, pot: String(pot), stakes: '1/2', board: 'As Kd 7c 2h 9s', variant: 'NLH' },
    });
    assert.equal(pickHandOfMonthPlayer([hand(SIM_FLEET, 900), hand(HUMAN_B, 100)], { profiles, simulatedIds }), null,
        'the printed hand belongs to a simulated sender: no story, and no substitute');
    assert.equal(pickHandOfMonthPlayer([hand(HUMAN_B, 900)], { profiles, simulatedIds }).userId, HUMAN_B);

    const draft = buildPlayerStoryRequestDraft(champ, PERIOD);
    const everything = JSON.stringify({ champ, draft });
    assert.doesNotMatch(everything, /horse|simulat|fleet|\bbot\b/i, 'nothing returned names or counts simulated players');
    assert.deepEqual(playerStoryCopyProblems(draft), []);
    for (const f of ['src/lib/magazine/playerStories.mjs', 'src/lib/magazine/playerStoryServer.mjs']) {
        const src = read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
        assert.doesNotMatch(src, /skipped|horseCount|simulatedCount|isHorse:/, `${f}: no count or label of dropped accounts`);
    }
    assert.doesNotMatch(read('src/components/admin/MagazineOutreachPanel.jsx'), /horse|simulat/i);
    assert.doesNotMatch(read('pages/hub/magazine/permission.js'), /horse|simulat/i);
});

test('LAW 3b: a Club Champion tied on cashes is never called "more than any other player"', () => {
    const HUMAN_C = '66666666-6666-4666-8666-666666666666';
    const prof = new Map([...profiles, [HUMAN_C, { id: HUMAN_C, username: 'FlopZilla', is_horse: false, role: 'user' }]]);
    const words = (c) => {
        const d = buildPlayerStoryRequestDraft(c, PERIOD);
        return [d.notification.message, d.story.headline, ...d.story.body].join('\n');
    };
    const claimsSole = /more than any other player,|more Club Arena tournaments than anyone|than anyone in/;

    // Tied on three cashes, ahead on prize chips: the tie is named, the prize lead is true.
    const tiedAhead = pickClubChampion([
        cash(HUMAN_A, 'a1', 18, 300), cash(HUMAN_A, 'a2', 20, 300), cash(HUMAN_A, 'a3', 30, 246),
        cash(HUMAN_B, 'b1', 1, 100), cash(HUMAN_B, 'b2', 9, 50), cash(HUMAN_B, 'b3', 9, 25),
    ], { profiles: prof, simulatedIds });
    assert.equal(tiedAhead.userId, HUMAN_A);
    assert.equal(tiedAhead.facts.tiedOnCashes, 1);
    assert.equal(tiedAhead.facts.aheadOnPrize, true);
    const ta = words(tiedAhead);
    assert.doesNotMatch(ta, claimsSole, 'a tie is not a sole lead');
    assert.match(ta, /tied for the most Club Arena tournament cashes/);
    assert.match(ta, /more than any other player who cashed 3 times/);
    assert.deepEqual(playerStoryCopyProblems(buildPlayerStoryRequestDraft(tiedAhead, PERIOD)), []);

    // Tied on cashes and on prize chips: no claim of any lead at all.
    const tiedLevel = pickClubChampion([
        cash(HUMAN_A, 'a1', 5, 100), cash(HUMAN_C, 'c1', 6, 100),
    ], { profiles: prof, simulatedIds });
    assert.equal(tiedLevel.facts.aheadOnPrize, false);
    const tl = words(tiedLevel);
    assert.doesNotMatch(tl, claimsSole);
    assert.doesNotMatch(tl, /more than any other player|most prize chips/);

    // A clear leader keeps the sole-lead wording.
    const sole = pickClubChampion([
        cash(HUMAN_A, 'a1', 3, 400), cash(HUMAN_A, 'a2', 1, 900), cash(HUMAN_B, 'b1', 2, 700),
    ], { profiles: prof, simulatedIds });
    assert.equal(sole.facts.tiedOnCashes, 0);
    assert.match(words(sole), /more than any other player, with 1 win/);
});

// ─── 4. Prints only when granted ─────────────────────────────────────────────

test('LAW 4: a player story prints only when its permission is granted', async () => {
    const facts = { screenName: 'RiverRat', cashes: 4, wins: 1, bestFinish: 1, prizeChips: 2100 };
    const row = (status, extra = {}) => ({ id: `id-${status}`, issue_period: PERIOD, story_kind: 'club_champion', user_id: HUMAN_A, status, story_facts: facts, ...extra });
    for (const status of ['requested', 'declined', 'withdrawn', 'GRANTED', '', undefined]) {
        const out = selectPrintablePlayerStories([row(status)], PERIOD);
        assert.deepEqual(out, [], `status ${status} prints nothing`);
        const manifest = attachPlayerStoriesToManifest({ meta: {} }, out);
        assert.doesNotMatch(JSON.stringify(manifest), /RiverRat/, `status ${status} names nobody`);
    }
    assert.deepEqual(selectPrintablePlayerStories([row('granted', { issue_period: '2026-10' })], PERIOD), [], 'another month never prints');
    const printed = selectPrintablePlayerStories([row('granted')], PERIOD);
    assert.equal(printed.length, 1);
    assert.equal(printed[0].headline, 'Club Champion: RiverRat');
    const manifest = attachPlayerStoriesToManifest({ meta: { a: 1 } }, printed);
    assert.equal(manifest.playerStories.length, 1);
    assert.equal(manifest.meta.playerStoryCount, 1);
    assert.equal(manifest.meta.a, 1);
    assert.deepEqual(attachPlayerStoriesToManifest({}, [{ kind: 'club_champion', headline: 'Club Champion: X' }]).playerStories, [],
        'a story without a consent row is refused');

    const { loadPrintablePlayerStories } = await import('../src/lib/magazine/playerStoryServer.mjs');
    assert.deepEqual(await loadPrintablePlayerStories(fakeClient({}, { errors: { magazine_story_consents: 'boom' } }), PERIOD), [],
        'an unreadable consent table prints no player story');
    const fromDb = await loadPrintablePlayerStories(fakeClient({ magazine_story_consents: [row('granted'), row('declined', { story_kind: 'hand_of_month' })] }), PERIOD);
    assert.deepEqual(fromDb.map((s) => s.kind), ['club_champion']);
    const hookSrc = read('src/lib/magazine/playerStoryServer.mjs');
    assert.match(hookSrc, /\.eq\('status', 'granted'\)/, 'the print hook reads granted rows only');
});

// ─── 5. A player answers only their own row ──────────────────────────────────

test('LAW 5a: only the row\'s own player may answer, and only grant, decline or withdraw', () => {
    const row = { id: 'r', user_id: HUMAN_A, status: 'requested' };
    assert.equal(decidePlayerAnswer({ row, userId: HUMAN_B, decision: 'grant' }).reason, 'not_yours');
    assert.equal(decidePlayerAnswer({ row, userId: HUMAN_A, decision: 'requested' }).reason, 'bad_decision');
    assert.equal(decidePlayerAnswer({ row, userId: HUMAN_A, decision: 'grant' }).status, 'granted');
    assert.equal(decidePlayerAnswer({ row: { ...row, status: 'granted' }, userId: HUMAN_A, decision: 'withdraw' }).status, 'withdrawn');
    assert.equal(decidePlayerAnswer({ row: undefined, userId: HUMAN_A, decision: 'grant' }).reason, 'not_found');
});

test('LAW 5b: the answer route uses the player\'s own session and never another player\'s row', async () => {
    const src = read('pages/api/news/magazine-story-consent.js');
    assert.doesNotMatch(src, /SERVICE_ROLE|SUPABASE_SECRET_KEY|serviceRoleKey|createClient\(\)/, 'never the service key');
    assert.match(src, /NEXT_PUBLIC_SUPABASE_ANON_KEY/);
    assert.equal((src.match(/\.eq\('user_id', user\.id\)/g) || []).length, 3, 'every read and write is scoped to the caller');

    const { default: handler } = await import('../pages/api/news/magazine-story-consent.js');
    const otherRow = { id: '66666666-6666-4666-8666-666666666666', issue_period: PERIOD, story_kind: 'club_champion', user_id: HUMAN_B, status: 'requested', story_facts: { screenName: 'NutPeddler', cashes: 2 } };
    const db = fakeClient({ magazine_story_consents: [otherRow] });
    const res = fakeRes();
    await handler(
        {
            method: 'POST',
            headers: { authorization: `Bearer ${'t'.repeat(40)}` },
            body: { id: otherRow.id, decision: 'grant' },
            _rateLimitFn: () => true,
            _userFn: async () => ({ id: HUMAN_A }),
            _playerClientFn: () => db,
        },
        res
    );
    assert.equal(res.statusCode, 404);
    assert.equal(db.writes.length, 0, 'another player\'s row is never written');

    const own = { ...otherRow, user_id: HUMAN_A };
    const db2 = fakeClient({ magazine_story_consents: [own] });
    const res2 = fakeRes();
    await handler(
        {
            method: 'POST',
            headers: { authorization: `Bearer ${'t'.repeat(40)}` },
            body: { id: own.id, decision: 'grant' },
            _rateLimitFn: () => true,
            _userFn: async () => ({ id: HUMAN_A }),
            _playerClientFn: () => db2,
        },
        res2
    );
    assert.equal(res2.statusCode, 200);
    assert.deepEqual(db2.writes.map((w) => w.payload), [{ status: 'granted' }], 'the player writes the status column only');
});

test('LAW 5c: the database lets a player read and answer only their own row', () => {
    const files = readdirSync(join(ROOT, 'supabase/migrations')).filter((f) => /_magazine_story_consents\.sql$/.test(f));
    assert.equal(files.length, 1);
    const sql = read(`supabase/migrations/${files[0]}`);
    assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
    assert.match(sql, /REVOKE ALL ON TABLE public\.magazine_story_consents FROM PUBLIC, anon, authenticated, service_role;/);
    assert.match(sql, /GRANT UPDATE \(status\) ON TABLE public\.magazine_story_consents TO authenticated;/);
    assert.doesNotMatch(sql, /GRANT (?:INSERT|DELETE)[^;]*TO authenticated/);
    assert.match(sql, /FOR SELECT TO authenticated\s+USING \(user_id = \(SELECT auth\.uid\(\)\)\)/);
    assert.match(sql, /FOR UPDATE TO authenticated\s+USING \(user_id = \(SELECT auth\.uid\(\)\)\)\s+WITH CHECK \(user_id = \(SELECT auth\.uid\(\)\) AND status IN \('granted', 'declined', 'withdrawn'\)\)/);
    assert.match(sql, /CONSTRAINT magazine_story_consents_once UNIQUE \(issue_period, story_kind, user_id\)/);
});

// ─── 6. The root cause of "no room ever subscribed" ──────────────────────────

test('LAW 6: the integer poker_venues id is stored in poker_venue_id, never in the uuid venue_id', () => {
    const src = read('pages/api/news/magazine-rooms.js');
    const code = src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\{\s*venue_id:\s*(?:explicitVenueId|record\.)/, 'no poker_venues id is written to venue_id');
    assert.doesNotMatch(code, /recordToSave\.venue_id\s*=/);
    assert.match(code, /recordToSave\.poker_venue_id = venueMatch\.venueId/);
    const mig = readdirSync(join(ROOT, 'supabase/migrations')).filter((f) => /_magazine_room_invites\.sql$/.test(f));
    assert.equal(mig.length, 1);
    assert.match(read(`supabase/migrations/${mig[0]}`), /ADD COLUMN poker_venue_id integer/);
});

// ─── 7. One blocklist, one month window ──────────────────────────────────────

test('LAW 7a: the room email blocklist is the same list in the route and in the shared schema', async () => {
    const list = (src, name) => {
        const m = src.match(new RegExp(`const ${name} = (?:new Set\\()?\\[([\\s\\S]*?)\\]`));
        assert.ok(m, `${name} found`);
        return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]).sort();
    };
    const route = read('pages/api/news/magazine-rooms.js');
    const schema = read('src/lib/magazine/magazineSchema.mjs');
    for (const name of ['BLOCKED_ROOM_EMAIL_DOMAINS', 'BLOCKED_ROOM_EMAIL_SUFFIXES']) {
        assert.deepEqual(list(route, name), list(schema, name), `${name} drifted between the route and magazineSchema.mjs`);
    }
    const { isBlockedMagazineRoomEmail } = await import('../src/lib/magazine/magazineSchema.mjs');
    for (const e of ['a@example.com', 'b@horse.ai', 'c@x.smarter.poker', 'd@mailinator.com', 'e@room.test']) {
        assert.equal(isBlockedMagazineRoomEmail(e), true, e);
    }
    assert.equal(isBlockedMagazineRoomEmail('gm@lodgecardclub.com'), false);
});

test('LAW 7b: the player story month is the same UTC window the vault harvests', async () => {
    const { issueMonthWindow } = await import('../src/lib/magazine/playerStoryServer.mjs');
    const { computeIssuePeriodBounds } = await import('../src/lib/magazine/vaultHarvester.mjs');
    for (const p of ['2026-01', '2026-11', '2026-12', '2027-02']) {
        const a = issueMonthWindow(p);
        const b = computeIssuePeriodBounds(p);
        assert.equal(a.startIso, b.startIso, p);
        assert.equal(a.endIso, b.endIso, p);
    }
});
