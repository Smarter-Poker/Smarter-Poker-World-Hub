/**
 * Weekly Games digest: double opt in, unsubscribe, and real shaped nearby rows.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { POSTAL_ADDRESS } from '../src/lib/email/postalAddress.mjs';
import {
    buildWeeklyGamesEmail,
    createWeeklyGamesStore,
    handleWeeklyGamesConfirm,
    handleWeeklyGamesSubscribe,
    handleWeeklyGamesUnsubscribe,
    hashConfirmToken,
    makeWeeklyGamesUnsubscribeToken,
    runWeeklyGamesDigest,
    selectDigestRecipients,
    selectNearbyDigestRows,
    weekKeyFromDate,
} from '../src/lib/retention/weeklyGamesDigest.mjs';

const ENV = {
    CRON_SECRET: 'unit-test-cron-secret-0123456789',
    RESEND_API_KEY: 're_test_key',
    DIGEST_PUBLIC_BASE_URL: 'https://smarter.poker',
};

const SUB_ID = '11111111-1111-4111-8111-111111111111';
const PENDING_ID = '22222222-2222-4222-8222-222222222222';

function memoryStore(seed = {}) {
    const subscriptions = [...(seed.subscriptions || [])];
    const sends = [...(seed.sends || [])];
    return {
        subscriptions,
        sends,
        async findByEmail(email) {
            return subscriptions.find((row) => row.email === email) || null;
        },
        async findById(id) {
            return subscriptions.find((row) => row.id === id) || null;
        },
        async upsertPending(row) {
            const existing = subscriptions.find((item) => item.email === row.email);
            if (existing) {
                Object.assign(existing, {
                    city: row.city,
                    state: row.state,
                    latitude: row.latitude,
                    longitude: row.longitude,
                    radius_miles: row.radiusMiles,
                    status: existing.status === 'confirmed' ? 'confirmed' : 'pending',
                    confirm_token_hash: existing.status === 'confirmed' ? existing.confirm_token_hash : row.confirmTokenHash,
                });
                return existing;
            }
            const created = {
                id: seed.nextId || PENDING_ID,
                email: row.email,
                user_id: row.userId || null,
                city: row.city,
                state: row.state,
                latitude: row.latitude,
                longitude: row.longitude,
                radius_miles: row.radiusMiles,
                status: 'pending',
                confirm_token_hash: row.confirmTokenHash,
                confirm_expires_at: row.confirmExpiresAt,
            };
            subscriptions.push(created);
            return created;
        },
        async confirmByHash(tokenHash) {
            const row = subscriptions.find((item) => item.confirm_token_hash === tokenHash);
            if (!row) return { ok: false, reason: 'invalid' };
            row.status = 'confirmed';
            row.confirm_token_hash = null;
            return { ok: true, id: row.id };
        },
        async unsubscribe(id) {
            const row = subscriptions.find((item) => item.id === id);
            if (row) {
                row.status = 'unsubscribed';
                row.unsubscribed_at = new Date().toISOString();
            }
        },
        async listConfirmed() {
            return subscriptions.filter((row) => row.status === 'confirmed');
        },
        async listSent(weekKey) {
            return sends.filter((row) => row.week_key === weekKey && row.status === 'sent').map((row) => row.subscription_id);
        },
        async claimSend({ subscriptionId, weekKey }) {
            const existing = sends.find((row) => row.subscription_id === subscriptionId && row.week_key === weekKey);
            if (existing) return { claimed: false, reason: 'duplicate' };
            const row = { id: `send-${sends.length + 1}`, subscription_id: subscriptionId, week_key: weekKey, status: 'pending' };
            sends.push(row);
            return { claimed: true, id: row.id };
        },
        async markSent(id) {
            const row = sends.find((item) => item.id === id);
            if (row) row.status = 'sent';
        },
        async releaseClaim(id) {
            const index = sends.findIndex((item) => item.id === id);
            if (index >= 0) sends.splice(index, 1);
        },
        async loadCityCandidates() {
            return {
                venues: [{
                    id: 10,
                    name: 'Chicago Room',
                    slug: 'chicago-room',
                    city: 'Chicago',
                    state: 'IL',
                    latitude: 41.88,
                    longitude: -87.63,
                    is_active: true,
                    is_suppressed: false,
                    canonical_venue_id: null,
                    source: 'pokeratlas',
                    data_quality: 'scraped_verified',
                    venue_type: 'casino',
                }],
                homeGroups: [],
            };
        },
        async loadNearbySources() {
            return seed.sources || {
                venues: [],
                tournaments: [],
                commanderGroups: [],
                homeGameGroups: [],
            };
        },
    };
}

function mockRes() {
    return {
        statusCode: 200,
        headers: {},
        body: null,
        setHeader(key, value) { this.headers[key] = value; },
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
        send(payload) { this.body = payload; return this; },
    };
}

const LISTED_VENUE = {
    id: 10,
    name: 'Chicago Room',
    slug: 'chicago-room',
    city: 'Chicago',
    state: 'IL',
    latitude: 41.88,
    longitude: -87.63,
    is_active: true,
    is_suppressed: false,
    canonical_venue_id: null,
    source: 'pokeratlas',
    data_quality: 'scraped_verified',
    venue_type: 'casino',
};

test('digest rows keep only nearby listed tournaments and public home games', () => {
    const now = new Date('2026-12-30T15:10:00.000Z');
    const digest = selectNearbyDigestRows({
        venues: [
            LISTED_VENUE,
            { ...LISTED_VENUE, id: 99, name: 'Far Room', latitude: 34.05, longitude: -118.24 },
        ],
        tournaments: [
            {
                id: 1,
                venue_id: 10,
                venue_name: 'Chicago Room',
                tournament_name: 'Wednesday Night',
                buy_in: 100,
                start_time: '7:00 PM',
                day_of_week: 'Wednesday',
                event_date: '2026-12-30',
                is_active: true,
                is_suppressed: false,
                is_recurring: false,
            },
            {
                id: 2,
                venue_id: 99,
                venue_name: 'Far Room',
                tournament_name: 'West Coast',
                buy_in: 200,
                start_time: '7:00 PM',
                day_of_week: 'Wednesday',
                event_date: '2026-12-30',
                is_active: true,
            },
        ],
        commanderGroups: [
            {
                id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                name: 'Public Home Game',
                city: 'Chicago',
                state: 'IL',
                latitude: 41.89,
                longitude: -87.64,
                is_private: false,
                is_active: true,
                default_stakes: '2/5',
                typical_day: 'Friday',
            },
            {
                id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
                name: 'Private Home Game',
                city: 'Chicago',
                state: 'IL',
                latitude: 41.89,
                longitude: -87.64,
                is_private: true,
                is_active: true,
                default_stakes: '5/10',
            },
        ],
        homeGameGroups: [
            {
                id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
                name: 'City Public Group',
                slug: 'city-public-group',
                city: 'Chicago',
                state: 'IL',
                default_stakes: '1/2',
                is_private: false,
                is_active: true,
            },
            {
                id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
                name: 'City Private Group',
                slug: 'city-private-group',
                city: 'Chicago',
                state: 'IL',
                is_private: true,
                is_active: true,
            },
        ],
        lat: 41.88,
        lng: -87.63,
        radiusMiles: 25,
        now,
    });
    assert.equal(digest.tournaments.length, 1);
    assert.equal(digest.tournaments[0].title, 'Wednesday Night');
    assert.equal(digest.tournaments[0].buyIn, '$100');
    assert.equal(digest.homeGames.some((row) => row.name === 'Private Home Game'), false);
    assert.equal(digest.homeGames.some((row) => row.name === 'City Private Group'), false);
    assert.equal(digest.homeGames.some((row) => row.stakes === '$2/$5'), true);
});

test('weekly email carries imported postal address and unsubscribe', () => {
    const mail = buildWeeklyGamesEmail({
        city: 'Chicago',
        radiusMiles: 25,
        digest: { tournaments: [], homeGames: [] },
        unsubscribeHref: 'https://smarter.poker/api/retention/weekly-games-unsubscribe?t=abc',
        pageUrl: 'https://smarter.poker/hub/weekly-games',
    });
    assert.match(mail.subject, /Weekly Games Near Chicago/);
    assert.ok(mail.html.includes(POSTAL_ADDRESS));
    assert.ok(mail.text.includes(POSTAL_ADDRESS));
    assert.ok(mail.html.includes('Unsubscribe'));
    assert.equal(mail.html.includes('PO Box 1905, 9624 Cicero Ave, Oak Lawn, IL 60453'), true);
    const source = buildWeeklyGamesEmail.toString();
    assert.equal(source.includes('9624 Cicero'), false);
});

test('selectDigestRecipients skips pending and unsubscribed rows', () => {
    const rows = selectDigestRecipients([
        { id: SUB_ID, email: 'confirmed@player.test', status: 'confirmed' },
        { id: PENDING_ID, email: 'pending@player.test', status: 'pending' },
        { id: '33333333-3333-4333-8333-333333333333', email: 'gone@player.test', status: 'unsubscribed' },
    ], []);
    assert.deepEqual(rows.map((row) => row.email), ['confirmed@player.test']);
});

test('runWeeklyGamesDigest never sends to unconfirmed rows', async () => {
    const store = memoryStore({
        subscriptions: [
            {
                id: SUB_ID,
                email: 'confirmed@player.test',
                city: 'Chicago',
                state: 'IL',
                latitude: 41.88,
                longitude: -87.63,
                radius_miles: 25,
                status: 'confirmed',
            },
            {
                id: PENDING_ID,
                email: 'pending@player.test',
                city: 'Chicago',
                state: 'IL',
                latitude: 41.88,
                longitude: -87.63,
                radius_miles: 25,
                status: 'pending',
            },
        ],
        sources: {
            venues: [LISTED_VENUE],
            tournaments: [{
                id: 1,
                venue_id: 10,
                tournament_name: 'Wednesday Night',
                buy_in: '$80',
                start_time: '7:00 PM',
                day_of_week: 'Wednesday',
                event_date: '2026-12-30',
                is_active: true,
            }],
            commanderGroups: [],
            homeGameGroups: [],
        },
    });
    const sent = [];
    const result = await runWeeklyGamesDigest({
        env: ENV,
        now: new Date('2026-12-30T15:10:00.000Z'),
        store,
        sendEmail: async (message) => {
            sent.push(message);
            return { ok: true, id: 're_1' };
        },
    });
    assert.equal(result.sent, 1);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'confirmed@player.test');
    assert.equal(sent[0].headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
    const again = await runWeeklyGamesDigest({
        env: ENV,
        now: new Date('2026-12-30T16:10:00.000Z'),
        store,
        sendEmail: async (message) => {
            sent.push(message);
            return { ok: true, id: 're_2' };
        },
    });
    assert.equal(again.sent, 0);
    assert.equal(sent.length, 1);
    assert.equal(weekKeyFromDate(new Date('2026-12-30T15:10:00.000Z')), '2026-W53');
});

test('subscribe stays pending until confirm, and confirm is required before send', async () => {
    const store = memoryStore();
    const mailed = [];
    const req = {
        method: 'POST',
        body: { city: 'Chicago', state: 'IL', radiusMiles: 25, email: 'visitor@player.test' },
    };
    const res = mockRes();
    await handleWeeklyGamesSubscribe(req, res, {
        env: ENV,
        store,
        sendConfirmEmail: async (message) => {
            mailed.push(message);
            return { ok: true, id: 'confirm_1' };
        },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(store.subscriptions[0].status, 'pending');
    assert.equal(mailed.length, 1);
    const tokenMatch = mailed[0].text.match(/weekly-games-confirm\?t=([A-Za-z0-9_-]+)/);
    assert.ok(tokenMatch);
    const sendAttempt = [];
    const before = await runWeeklyGamesDigest({
        env: ENV,
        now: new Date('2026-12-30T15:10:00.000Z'),
        store,
        sendEmail: async (message) => {
            sendAttempt.push(message);
            return { ok: true, id: 'nope' };
        },
    });
    assert.equal(before.sent, 0);
    assert.equal(sendAttempt.length, 0);

    const confirmRes = mockRes();
    await handleWeeklyGamesConfirm({ method: 'GET', query: { t: tokenMatch[1] } }, confirmRes, { store });
    assert.equal(confirmRes.statusCode, 200);
    assert.equal(store.subscriptions[0].status, 'confirmed');
    assert.equal(hashConfirmToken(tokenMatch[1]).length, 64);
});

test('unsubscribe GET confirms and POST is one click', async () => {
    const store = memoryStore({
        subscriptions: [{
            id: SUB_ID,
            email: 'confirmed@player.test',
            status: 'confirmed',
        }],
    });
    const token = makeWeeklyGamesUnsubscribeToken(SUB_ID, ENV);
    const getRes = mockRes();
    await handleWeeklyGamesUnsubscribe({ method: 'GET', query: { t: token } }, getRes, { env: ENV, store });
    assert.equal(getRes.statusCode, 200);
    assert.match(String(getRes.body), /You Are Unsubscribed/);
    assert.equal(store.subscriptions[0].status, 'unsubscribed');

    store.subscriptions[0].status = 'confirmed';
    const postRes = mockRes();
    await handleWeeklyGamesUnsubscribe({ method: 'POST', query: { t: token } }, postRes, { env: ENV, store });
    assert.equal(postRes.statusCode, 200);
    assert.equal(postRes.body.unsubscribed, true);
    assert.equal(store.subscriptions[0].status, 'unsubscribed');

    const bad = mockRes();
    await handleWeeklyGamesUnsubscribe({ method: 'POST', query: { t: 'nope' } }, bad, { env: ENV, store });
    assert.equal(bad.statusCode, 400);
});

test('createWeeklyGamesStore is exported for the routes', () => {
    assert.equal(typeof createWeeklyGamesStore, 'function');
});
