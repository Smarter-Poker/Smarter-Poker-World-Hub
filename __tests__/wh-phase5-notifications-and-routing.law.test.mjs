import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveNotificationRoute } from '../src/lib/notificationRoute.js';
import { formatNotificationDisplayText } from '../src/lib/notifications/operationalCopy.mjs';
import { FEED_VISIBLE_TYPE_OR_FILTER } from '../src/lib/notificationVisibility.mjs';
import { LEGACY_PREF_COLUMNS } from '../src/lib/push/push-prefs.js';
import * as realPushGate from '../src/lib/push/push-gate.js';
import { notifyUser, notifyClubAdmins, notifyAgent } from '../src/lib/club-arena/notify.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

async function loadHandlerWithMocks(relPath, mocksBySpecifier, globals = {}) {
    const context = vm.createContext({
        console: { log() {}, warn() {}, error() {} },
        process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://test.supabase.co', ...globals.env } },
        fetch: globals.fetch || (async () => ({ ok: true, json: async () => ({}) })),
        Date,
        Map,
        Set,
        Array,
        Object,
        String,
        Number,
        Boolean,
        RegExp,
        Error,
        Promise,
        JSON,
        encodeURIComponent,
        URLSearchParams,
        Intl,
        setTimeout,
        clearTimeout,
        ...globals.extra,
    });
    const mod = new vm.SourceTextModule(read(relPath), { context, identifier: relPath });
    await mod.link((specifier) => {
        const exportsObj = mocksBySpecifier[specifier];
        if (!exportsObj) {
            throw new Error(`Unmocked import "${specifier}" in ${relPath}`);
        }
        return new vm.SyntheticModule(
            Object.keys(exportsObj),
            function () {
                for (const [k, v] of Object.entries(exportsObj)) {
                    this.setExport(k, v);
                }
            },
            { context, identifier: specifier }
        );
    });
    await mod.evaluate();
    return mod.namespace.default || mod.namespace;
}

function makeRes() {
    return {
        statusCode: 200,
        headers: {},
        body: null,
        setHeader(k, v) { this.headers[k] = v; },
        status(c) { this.statusCode = c; return this; },
        json(b) { this.body = b; return this; },
    };
}

test('WH-P5-1: geofence-alert validates inputs/auth, applies rate limit, never crashes on pushResult without .result, and commits 4h cooldown only after success', async () => {
    let rateLimitedAllowed = true;
    let authUser = { id: uuid(101) };
    let internalAuthorized = false;
    let pushOutcome = {
        success: true,
        notificationId: 'outbox-uuid-1',
        delivered: 2,
        queued: 0,
        skipped: 0,
        recipients: 2,
    };

    const handler = await loadHandlerWithMocks('pages/api/notifications/geofence-alert.js', {
        '../../../src/lib/server/serviceRoleKey': {
            requireServiceRoleKey: () => 'svc-key',
            sendServiceKeyMissing: () => false,
        },
        '../../../src/lib/supabaseServerClient': { createClient: () => ({}) },
        '../../../src/lib/serverAuth': {
            getServerUserWithFallback: async () => ({ user: authUser }),
        },
        '../../../src/lib/apiRateLimit': {
            LIMITS: { write: 'write' },
            applyRateLimit: (_req, res) => {
                if (!rateLimitedAllowed) {
                    res.status(429).json({ success: false, error: 'Too many requests' });
                    return false;
                }
                return true;
            },
        },
        '../../../src/lib/operationalAlerts.mjs': {
            authorizedAlert: () => internalAuthorized,
        },
        '../../../src/lib/onesignal-server': {
            sendPushNotification: async () => pushOutcome,
        },
        '../../../src/lib/push/web-push': {
            isPushConfigured: () => true,
        },
        '../../../src/lib/apiErrorHandler': {
            reportApiError: () => {},
        },
    });

    // 1. Rate-limit rejection returns 429 immediately:
    rateLimitedAllowed = false;
    let res = makeRes();
    await handler({ method: 'POST', body: { userId: uuid(101), venueId: 42, venueName: 'Bellagio' }, headers: {} }, res);
    assert.equal(res.statusCode, 429);
    rateLimitedAllowed = true;

    // 2. Input validation rejects non-UUID userId, overlong venueId (>64), or overlong/blank venueName (>160):
    res = makeRes();
    await handler({ method: 'POST', body: { userId: 'not-a-uuid', venueId: 42, venueName: 'Bellagio' }, headers: {} }, res);
    assert.equal(res.statusCode, 400);

    res = makeRes();
    await handler({ method: 'POST', body: { userId: uuid(101), venueId: 'v'.repeat(65), venueName: 'Bellagio' }, headers: {} }, res);
    assert.equal(res.statusCode, 400);

    res = makeRes();
    await handler({ method: 'POST', body: { userId: uuid(101), venueId: '42', venueName: '   ' }, headers: {} }, res);
    assert.equal(res.statusCode, 400);

    res = makeRes();
    await handler({ method: 'POST', body: { userId: uuid(101), venueId: '42', venueName: 'X'.repeat(161) }, headers: {} }, res);
    assert.equal(res.statusCode, 400);

    // 3. Cross-user mismatch rejected with 403 unless authorized internal caller:
    res = makeRes();
    await handler({ method: 'POST', body: { userId: uuid(999), venueId: '42', venueName: 'Bellagio' }, headers: {} }, res);
    assert.equal(res.statusCode, 403);

    // 4. Failed push does NOT lock user out for 4 hours:
    pushOutcome = { success: false, error: 'Temporary VAPID failure' };
    res = makeRes();
    await handler({ method: 'POST', body: { userId: uuid(101), venueId: '42', venueName: 'Bellagio' }, headers: {} }, res);
    assert.equal(res.statusCode, 500);

    // 5. Immediate retry succeeds (no TypeError on missing `.result`), returning `{ success: true, messageId, delivered, queued }`:
    pushOutcome = { success: true, notificationId: 'outbox-uuid-77', delivered: 1, queued: 1 };
    res = makeRes();
    await handler({ method: 'POST', body: { userId: uuid(101), venueId: '42', venueName: 'Bellagio' }, headers: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(JSON.parse(JSON.stringify(res.body)), {
        success: true,
        messageId: 'outbox-uuid-77',
        delivered: 1,
        queued: 1,
    });

    // 6. Subsequent duplicate within 4h hits cooldown AFTER the successful send:
    res = makeRes();
    await handler({ method: 'POST', body: { userId: uuid(101), venueId: '42', venueName: 'Bellagio' }, headers: {} }, res);
    assert.equal(res.statusCode, 429);
    assert.equal(res.body.success, false);
});

test('WH-P5-2 & WH-P5-10: notifications/send, game-threshold-cron, and late-reg-cron batch .in() <= 100, validate UUIDs, cap concurrency <= 20, check update errors, and emit /hub/venues/<slug|id> URLs', async () => {
    // 1. Runtime test of `pages/api/notifications/send.js` with 250 recipients:
    const prefBatches = [];
    let activeEnqueue = 0;
    let peakEnqueue = 0;
    let totalEnqueued = 0;

    const sendHandler = await loadHandlerWithMocks('pages/api/notifications/send.js', {
        '../../../src/lib/server/serviceRoleKey': {
            requireServiceRoleKey: () => 'svc-key',
            sendServiceKeyMissing: () => false,
        },
        '../../../src/lib/serverAuth': {
            getServerUserWithFallback: async () => ({ user: null }),
        },
        '../../../src/lib/supabaseServerClient': {
            createClient: () => ({
                from(table) {
                    assert.equal(table, 'user_notification_preferences');
                    const q = {
                        select() { return q; },
                        in(_col, vals) {
                            prefBatches.push(vals.length);
                            return Promise.resolve({ data: [], error: null });
                        },
                    };
                    return q;
                },
            }),
        },
        '../../../src/lib/apiRateLimit': {
            LIMITS: { write: 'write' },
            applyRateLimit: () => true,
        },
        '../../../src/lib/push/push-enqueue': {
            enqueuePush: async () => {
                activeEnqueue += 1;
                if (activeEnqueue > peakEnqueue) peakEnqueue = activeEnqueue;
                await new Promise((r) => setImmediate(r));
                activeEnqueue -= 1;
                totalEnqueued += 1;
                return { sent: true, accepted: 1, outboxId: 'ob-1' };
            },
        },
        '../../../src/lib/push/web-push': { isPushConfigured: () => true },
        '../../../src/lib/push/push-prefs': { LEGACY_PREF_COLUMNS },
        '../../../src/lib/push/operational-push-routing.mjs': { isOwnerOperationalPush: () => false },
        '../../../src/lib/notifications/operationalCopy.mjs': { formatNotificationDisplayText },
        '../../../src/lib/operationalAlerts.mjs': { authorizedAlert: () => true },
        '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
    }, { extra: { setImmediate } });

    // Explicit non-empty externalUserIds with zero valid UUIDs returns HTTP 400:
    let res = makeRes();
    await sendHandler({
        method: 'POST',
        headers: {},
        body: { title: 'Test', message: 'Hello', externalUserIds: ['bad-id-1', '00000000-0000-0000-0000-000000000000'] },
    }, res);
    assert.equal(res.statusCode, 400);

    // 250 valid UUIDs + 2 invalid entries: filters invalid, batches prefs in [100, 100, 50], caps concurrency <= 20:
    const recipients = [...Array.from({ length: 250 }, (_, i) => uuid(2000 + i)), 'not-a-uuid', ''];
    res = makeRes();
    await sendHandler({
        method: 'POST',
        headers: {},
        body: { title: 'Tourney Starting', message: 'Take your seat', category: 'tournament_reminders', externalUserIds: recipients },
    }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(prefBatches, [100, 100, 50], 'user_notification_preferences .in() must batch by <= 100');
    assert.equal(totalEnqueued, 250);
    assert.ok(peakEnqueue <= 20, `enqueuePush concurrency exceeded 20: ${peakEnqueue}`);

    // 2. Runtime test of `game-threshold-cron.js` (slug/id venue URL + <=100 batching + update error logging):
    const gameThresholdUrls = [];
    const gameUpdateBatches = [];
    const gameCron = await loadHandlerWithMocks('pages/api/notifications/game-threshold-cron.js', {
        '../../../src/lib/supabaseServerClient': {
            createClient: () => ({
                from(table) {
                    if (table === 'poker_venues') {
                        return {
                            select(cols) {
                                assert.equal(cols, 'id, name, slug');
                                return {
                                    in(_col, batch) {
                                        assert.ok(batch.length <= 100);
                                        return Promise.resolve({
                                            data: [
                                                { id: 11, name: 'Bellagio Poker Room', slug: 'bellagio-poker-room' },
                                                { id: 22, name: 'Aria Poker Room', slug: null },
                                            ],
                                            error: null,
                                        });
                                    },
                                };
                            },
                        };
                    }
                    if (table === 'user_pwa_alerts') {
                        let eqCount = 0;
                        const q = {
                            select() { return q; },
                            eq() {
                                eqCount += 1;
                                if (eqCount >= 2) {
                                    return Promise.resolve({
                                        data: [
                                            { id: uuid(3001), user_id: uuid(4001), venue_id: 11, threshold: 2, last_triggered_at: null },
                                            { id: uuid(3002), user_id: uuid(4002), venue_id: 22, threshold: 1, last_triggered_at: null },
                                        ],
                                        error: null,
                                    });
                                }
                                return q;
                            },
                            update() {
                                return {
                                    in(_col, ids) {
                                        assert.ok(ids.length <= 100);
                                        gameUpdateBatches.push(ids.length);
                                        return Promise.resolve({ error: null });
                                    },
                                };
                            },
                        };
                        return q;
                    }
                    if (table === 'venue_live_tables') {
                        const q = {
                            select() { return q; },
                            gte() { return q; },
                            order() { return q; },
                            limit() {
                                return Promise.resolve({
                                    data: [
                                        { venue_name: 'Bellagio Poker Room', source: 'bravo', tables_running: 4, scrape_batch_id: 'b-1' },
                                        { venue_name: 'Aria Poker Room', source: 'bravo', tables_running: 2, scrape_batch_id: 'b-2' },
                                    ],
                                    error: null,
                                });
                            },
                        };
                        return q;
                    }
                    throw new Error(`Unexpected table ${table}`);
                },
            }),
        },
        '../poker/venue-dedup': {
            normalizeForMatch: (s) => String(s || '').toLowerCase().trim(),
            resolveVenueName: (s) => s,
        },
        '../../../src/lib/operationalAlerts.mjs': { authorizedAlert: () => true },
        '../../../src/lib/onesignal-server': {
            sendPushNotification: async (opts) => {
                gameThresholdUrls.push(opts.url);
                return { success: true, delivered: 1 };
            },
        },
        '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
    }, { env: { CRON_SECRET: 'cron-sec' } });

    res = makeRes();
    await gameCron({ method: 'GET', headers: { authorization: 'Bearer cron-sec' } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(
        gameThresholdUrls.map((u) => u.replace(/^https?:\/\/[^/]+/, '')),
        ['/hub/venues/bellagio-poker-room', '/hub/venues/22']
    );
    assert.ok(gameUpdateBatches.length >= 2);

    // 3. Source & URL verification on `late-reg-cron.js`:
    const lateRegSrc = read('pages/api/notifications/late-reg-cron.js');
    assert.match(lateRegSrc, /const IN_BATCH_SIZE = 100;/);
    assert.match(lateRegSrc, /select\('id,\s*venue_id,\s*venue_name,\s*tournament_name,\s*start_time,\s*event_date,\s*late_registration'\)/);
    assert.match(lateRegSrc, /slugifyVenueName\(tournament\.venue_name\)/);
    assert.match(lateRegSrc, /const \{\s*error:\s*updateErr\s*\}\s*=\s*await supabase\s*\.from\('user_pwa_alerts'\)\s*\.update\(/);
});

test('WH-P5-3: push-enqueue formats display copy before outbox insert and inline delivery, merges safe data keys, and push-dispatch passes pushFacts notifData', async () => {
    const insertedRows = [];
    const deliveredPayloads = [];

    const pushEnqueueMod = await loadHandlerWithMocks('src/lib/push/push-enqueue.js', {
        '../notifications/deliveryPolicy.mjs': {
            mayDeliverNotification: () => true,
            isRoutedToProductionAlerts: () => false,
        },
        '../notifications/operationalCopy.mjs': { formatNotificationDisplayText },
        './push-deliver': {
            deliverPushNow: async (_sb, _uid, payload) => {
                deliveredPayloads.push(payload);
                return { accepted: 1, rejected: 0, deferred: 0, subs: 1 };
            },
        },
        './push-gate': {
            ...realPushGate,
            loadGateContext: async () => new Map(),
            gateDecision: () => ({ allowed: true, reason: 'ok' }),
            needsDailyCount: () => false,
            countSentToday: async () => 0,
            reserveOptionalPush: async () => true,
        },
        './web-push': { isPushConfigured: () => true },
        './operational-push-routing.mjs': {
            isOwnerOperationalPush: () => false,
            enqueueOperationalPush: async () => ({}),
        },
    });

    const fakeSb = {
        from(table) {
            assert.equal(table, 'push_outbox');
            const q = {
                insert(row) {
                    insertedRows.push(row);
                    return {
                        select() {
                            return {
                                single: async () => ({ data: { id: 'outbox-99', status: 'processing' }, error: null }),
                                maybeSingle: async () => ({ data: { id: 'outbox-99', status: 'processing' }, error: null }),
                            };
                        },
                    };
                },
                update() { return q; },
                eq() { return Promise.resolve({ error: null }); },
            };
            return q;
        },
    };

    const result = await pushEnqueueMod.enqueuePush(fakeSb, {
        userId: uuid(77),
        event: 'system',
        title: 'alert fn_ca_hand_gap_watch',
        body: 'phase cash_bust/all_in_showdown delayed',
        url: '/hub/club-arena',
        data: {
            source: 'owner-attention',
            alert: 'fn_ca_hand_gap_watch',
            club_id: uuid(88),
            secret_internal_blob: { nested: 'must-not-leak' },
        },
    });

    assert.equal(result.sent, true);
    assert.equal(insertedRows.length, 1);
    assert.equal(insertedRows[0].title, 'alert Hand Gap Watch');
    assert.equal(insertedRows[0].body, 'phase Cash Bust/All-In Showdown delayed');
    assert.equal(deliveredPayloads.length, 1);
    assert.equal(deliveredPayloads[0].title, 'alert Hand Gap Watch');
    assert.equal(deliveredPayloads[0].body, 'phase Cash Bust/All-In Showdown delayed');
    assert.deepEqual(JSON.parse(JSON.stringify(deliveredPayloads[0].data)), {
        source: 'owner-attention',
        alert: 'fn_ca_hand_gap_watch',
        club_id: uuid(88),
        event: 'system',
        outboxId: 'outbox-99',
    });
});

test('WH-P5-8, WH-P5-11, WH-P5-12, WH-P5-13: Club Arena push URL parity, trailing-slash attribution, strict /hub/club-arena prefix boundary, Realtime UPDATE propagation, mark-seen scoping, and track-tour validation', async () => {
    // 1. WH-P5-11: notifyUser, notifyClubAdmins, notifyAgent, and leave-club.js use resolveNotificationRoute:
    const clubId = uuid(501);
    const pushRequests = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        pushRequests.push({ url, body: JSON.parse(init.body) });
        return { ok: true, json: async () => ({ success: true }) };
    };
    try {
        const fakeAdminDb = {
            from(table) {
                if (table === 'notifications') {
                    return { insert: async () => ({ error: null }) };
                }
                if (table === 'club_members') {
                    const q = {
                        select() { return q; },
                        eq() { return q; },
                        in: async () => ({ data: [{ user_id: uuid(601) }], error: null }),
                        maybeSingle: async () => ({ data: { agent_id: uuid(602) }, error: null }),
                    };
                    return q;
                }
                throw new Error(`Unexpected table ${table}`);
            },
        };

        await notifyClubAdmins(fakeAdminDb, {
            clubId,
            type: 'cashout_requested',
            title: 'Cashout Requested',
            message: 'Player requested 500 chips',
        });
        await notifyAgent(fakeAdminDb, {
            clubId,
            playerId: uuid(609),
            type: 'credit_request',
            title: 'Credit Request',
            message: 'Player requested 1000 credit',
        });
        await notifyUser(fakeAdminDb, {
            userId: uuid(603),
            type: 'club_member_left',
            title: 'Member Left',
            message: 'Left club',
            data: { club_id: clubId },
        });
    } finally {
        globalThis.fetch = origFetch;
    }

    assert.equal(pushRequests[0].body.url, `/hub/club-arena/clubs/${clubId}/financials`);
    assert.equal(pushRequests[1].body.url, `/hub/club-arena/clubs/${clubId}/agent-dashboard`);
    assert.equal(pushRequests[2].body.url, `/hub/club-arena/clubs/${clubId}/members`);

    const leaveClubSrc = read('pages/api/club-arena/leave-club.js');
    assert.doesNotMatch(leaveClubSrc, /\/hub\/club-arena\/admin\?/);
    assert.match(leaveClubSrc, /resolveNotificationRoute\(\{\s*type:\s*'club_member_left'/);

    // 2. WH-P5-12: Trailing-slash & full-origin `/hub/club-arena/` attribution for owner-real-alert & owner-attention:
    const tournId = uuid(701);
    const tableId = uuid(702);
    const handId = uuid(703);
    assert.equal(
        resolveNotificationRoute({
            type: 'system',
            action_url: '/hub/club-arena/',
            data: { source: 'owner-real-alert', tournament_id: tournId },
        }),
        `/hub/club-arena/tournaments/${tournId}`
    );
    assert.equal(
        resolveNotificationRoute({
            type: 'system',
            action_url: 'https://smarter.poker/hub/club-arena///',
            data: { source: 'owner-attention', table_id: tableId },
        }),
        `/hub/club-arena/table/${tableId}`
    );
    assert.equal(
        resolveNotificationRoute({
            type: 'system',
            action_url: '/hub/club-arena/',
            data: { source: 'owner-attention', hand_id: handId },
        }),
        `/hub/club-arena/hand-history?hand=${handId}`
    );
    assert.equal(
        resolveNotificationRoute({
            type: 'system',
            action_url: '/hub/club-arena/',
            data: { source: 'owner-attention', club_id: clubId },
        }),
        `/hub/club-arena/clubs/${clubId}`
    );

    // Prefix boundary checks in HubNotificationsFeed.jsx, useUnreadCount.jsx, live-notify.js, social-media/index.js:
    const hubFeedSrc = read('src/components/notifications/HubNotificationsFeed.jsx');
    const unreadHookSrc = read('src/hooks/useUnreadCount.jsx');
    const liveNotifySrc = read('pages/api/notifications/live-notify.js');
    const socialSrc = read('pages/hub/social-media/index.js');

    assert.match(hubFeedSrc, /localPath === '\/hub\/club-arena' \|\| \/\^\\\/hub\\\/club-arena\[\/\?#\]\/\.test\(localPath\)/);
    assert.match(unreadHookSrc, /pathname === '\/hub\/club-arena' \|\| \/\^\\\/hub\\\/club-arena\[\/\?#\]\/\.test\(pathname\)/);
    assert.match(liveNotifySrc, /const encodedStreamId = encodeURIComponent\(String\(streamId\)\);[\s\S]{0,220}link:\s*`\/hub\/lives\?id=\$\{encodedStreamId\}`/);
    assert.match(socialSrc, /params\.get\('stream'\)\s*\|\|\s*params\.get\('id'\)/);

    // WH-P5-8: Realtime UPDATE propagation & resolution_label rendering in social-media/index.js & HubNotificationsFeed.jsx:
    assert.match(socialSrc, /resolution_label/);
    assert.match(socialSrc, /resolveNotificationRoute\(routeSource\)/);
    assert.match(hubFeedSrc, /resolveNotificationRoute\(candidateForRoute\)/);

    // 3. WH-P5-13: Runtime test of `mark-seen.js` mark-all scoping with FEED_VISIBLE_TYPE_OR_FILTER:
    const orFiltersApplied = [];
    const markSeenHandler = await loadHandlerWithMocks('pages/api/notifications/mark-seen.js', {
        '../../../src/lib/server/serviceRoleKey': {
            requireServiceRoleKey: () => 'svc-key',
            sendServiceKeyMissing: () => false,
        },
        '../../../src/lib/supabaseServerClient': { createClient: () => ({}) },
        '../../../src/lib/serverAuth': {
            getServerUserWithFallback: async () => ({ user: { id: uuid(801) } }),
        },
        '../../../src/lib/apiRateLimit': { LIMITS: { write: 'write' }, applyRateLimit: () => true },
        '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
        './feed': { invalidateFeedCache: () => {} },
        './unread-count': { invalidateUnreadCache: () => {} },
        '../../../src/lib/notificationVisibility.mjs': { FEED_VISIBLE_TYPE_OR_FILTER },
        '../../../src/lib/server/callerSupabase': {
            callerSupabase: () => ({
                from() {
                    const q = {
                        update() { return q; },
                        eq() { return q; },
                        or(filter) {
                            orFiltersApplied.push(filter);
                            return q;
                        },
                        select: async () => ({ data: [{ id: uuid(802) }], error: null }),
                    };
                    return q;
                },
            }),
        },
    });

    let res = makeRes();
    await markSeenHandler({ method: 'POST', body: {}, headers: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.ok(
        orFiltersApplied.includes(FEED_VISIBLE_TYPE_OR_FILTER),
        `expected mark-seen mark-all to apply FEED_VISIBLE_TYPE_OR_FILTER, got: ${JSON.stringify(orFiltersApplied)}`
    );

    // 4. WH-P5-13: Runtime test of `track-tour.js` validation (/^[A-Za-z0-9_ .-]{1,64}$/) and <= 100 cap:
    let storedTours = [];
    const trackTourHandler = await loadHandlerWithMocks('pages/api/notifications/track-tour.js', {
        '../../../src/lib/server/serviceRoleKey': {
            requireServiceRoleKey: () => 'svc-key',
            sendServiceKeyMissing: () => false,
        },
        '../../../src/lib/supabaseServerClient': {
            createClient: () => ({
                from() {
                    return {
                        select() {
                            return {
                                eq() {
                                    return {
                                        maybeSingle: async () => ({
                                            data: { tracked_tours: storedTours },
                                            error: null,
                                        }),
                                    };
                                },
                            };
                        },
                        upsert: async (row) => {
                            storedTours = row.tracked_tours;
                            return { error: null };
                        },
                    };
                },
            }),
        },
        '../../../src/lib/serverAuth': {
            getServerUserWithFallback: async () => ({ user: { id: uuid(901) } }),
        },
        '../../../src/lib/apiRateLimit': { LIMITS: { write: 'write' }, applyRateLimit: () => true },
        '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
    });

    for (const badTour of [null, 123, '', '   ', '<script>alert(1)</script>', 'A'.repeat(65)]) {
        res = makeRes();
        await trackTourHandler({ method: 'POST', body: { tour: badTour }, headers: {} }, res);
        assert.equal(res.statusCode, 400, `expected 400 for invalid tour: ${String(badTour)}`);
    }

    res = makeRes();
    await trackTourHandler({ method: 'POST', body: { tour: '  WSOP Circuit 2026-27  ' }, headers: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.isTracking, true);
    assert.deepEqual(res.body.tracked_tours, ['WSOP Circuit 2026-27']);

    // Enforce <= 100 tracked tours cap when adding a 101st distinct tour:
    storedTours = Array.from({ length: 100 }, (_, i) => `Tour_${i + 1}`);
    res = makeRes();
    await trackTourHandler({ method: 'POST', body: { tour: 'Tour_101' }, headers: {} }, res);
    assert.equal(res.statusCode, 400);

    // Unsubscribing an existing tour when at 100 still succeeds:
    res = makeRes();
    await trackTourHandler({ method: 'POST', body: { tour: 'Tour_50' }, headers: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.isTracking, false);
    assert.equal(res.body.tracked_tours.length, 99);
});
