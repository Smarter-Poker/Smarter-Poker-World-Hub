/**
 * WORLD HUB AUTH PARITY, CRASH HARDENING & VERCEL WARM-CACHE BUILD HEADROOM LAW
 * =============================================================================
 * Permanent regression protection for:
 *   1. Cross-tab / HubFrame `navigator.locks` contention elimination via
 *      post-construction lock-free `accessToken` fast path (>= 60s margin),
 *      bounded 300ms single wakeup retry strictly on idempotent GET/HEAD, and
 *      recoverable Realtime transport on `online` / `pageshow` / `visibilitychange`.
 *   2. `/hub/events-calendar` (`?state=AR`) and Leaflet map coordinate hardening
 *      against `null`, `undefined`, `NaN`, whitespace, boolean/array coercions,
 *      `"null"` strings, and `(0, 0)` Null Island coordinates.
 *   3. `/hub/messenger` owned portal container lifecycle (`useSafePortalHost`)
 *      preventing `NotFoundError: Failed to execute 'removeChild' on 'Node'`,
 *      keyed conditional DOM siblings, and `/auth/login` non-crash handling of
 *      expected `invalid_credentials` user password typos.
 *   4. Vercel 8 GB warm-cache webpack client worker headroom
 *      (`config.cache.allowCollectingMemory = true` + client-worker-only
 *      `next-pwa` gating) and `/hub/club-arena` immutable vs uncached header
 *      contracts across `vercel.json` and `next.config.js`.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

import {
    AUTH_STORAGE_KEY,
    REQUEST_TOKEN_MARGIN_MS,
    WAKEUP_RETRY_DELAY_MS,
    WAKEUP_RETRY_WINDOW_MS,
    attachLockFreeAccessToken,
    createWakeupResilientFetch,
    decodeJwtExpMs,
    readStoredSessionToken,
} from '../src/lib/supabaseBrowserResilience.mjs';
import {
    createHardenedSupabaseClient,
    isHardenedRealtimeDegraded,
    recoverHardenedRealtime,
} from '../src/lib/realtimeTransportGuard.js';
import {
    aggregateEventsCalendarVenues,
    mapPoint,
    toLeafletLatLng,
} from '../src/lib/poker-near-me/mapPoint.mjs';
import { isVenueMapEligible, venueLocationState } from '../src/lib/poker-near-me/venueIntegrity.js';
import { createSafePortalHost, removeSafePortalHost } from '../src/lib/messenger/useSafePortalHost.js';

const require = createRequire(import.meta.url);
const { createClient } = require('@supabase/supabase-js');
const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (relPath) => readFileSync(join(ROOT, relPath), 'utf8');

function makeJwt(expSeconds) {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
        JSON.stringify({ sub: '11111111-2222-4333-8444-555555555555', role: 'authenticated', exp: expSeconds })
    ).toString('base64url');
    return `${header}.${payload}.signature`;
}

function makeMemoryStorage(initial = {}) {
    const map = new Map(Object.entries(initial));
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v)),
        removeItem: (k) => map.delete(k),
    };
}

function createEventHub(initialExtra = {}) {
    const listeners = new Map();
    return {
        ...initialExtra,
        addEventListener(type, fn) {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type).add(fn);
        },
        removeEventListener(type, fn) {
            listeners.get(type)?.delete(fn);
        },
        dispatch(type, event = {}) {
            for (const fn of [...(listeners.get(type) || [])]) {
                fn(event);
            }
        },
    };
}

describe('1. World Hub Browser Supabase Lock-Free Token Fast Path, Wakeup Retry & Realtime Recovery', () => {
    it('bypasses auth.getSession() (navigator.locks) when localStorage holds a token >= 60s from expiry while keeping client.auth.* intact', async () => {
        const nowMs = 1_800_000_000_000;
        const validJwt = makeJwt(Math.floor((nowMs + 300_000) / 1000)); // +300s
        const storage = makeMemoryStorage({
            [AUTH_STORAGE_KEY]: JSON.stringify({
                access_token: validJwt,
                expires_at: Math.floor((nowMs + 300_000) / 1000),
            }),
        });

        const seenAuthHeaders = [];
        const client = createHardenedSupabaseClient(
            createClient,
            'https://example.supabase.co',
            'anon-public-key',
            {
                auth: {
                    storageKey: AUTH_STORAGE_KEY,
                    storage,
                    persistSession: false,
                    autoRefreshToken: false,
                    detectSessionInUrl: false,
                },
                global: {
                    fetch: async (_url, init) => {
                        const headers = new Headers(init?.headers || {});
                        seenAuthHeaders.push(headers.get('authorization'));
                        return new Response(JSON.stringify([{ id: 'ok' }]), {
                            status: 200,
                            headers: { 'content-type': 'application/json' },
                        });
                    },
                },
            }
        );

        try {
            // Post-construction attach must preserve full client.auth.* surface (not throwing proxy)
            assert.equal(typeof client.auth.signInWithPassword, 'function');
            assert.equal(typeof client.auth.signOut, 'function');
            assert.equal(typeof client.auth.onAuthStateChange, 'function');

            let getSessionCalls = 0;
            const refreshedJwt = makeJwt(Math.floor((nowMs + 3_600_000) / 1000));
            client.auth.getSession = async () => {
                getSessionCalls += 1;
                return { data: { session: { access_token: refreshedJwt } }, error: null };
            };

            const { markRealtimeSignedOut } = attachLockFreeAccessToken(client, {
                storage,
                storageKey: AUTH_STORAGE_KEY,
                marginMs: REQUEST_TOKEN_MARGIN_MS,
                now: () => nowMs,
                isBrowser: false,
            });

            // 1) Valid stored token (+300s >= 60s): 0 calls to auth.getSession()
            const res1 = await client.from('profiles').select('id');
            assert.equal(res1.error, null);
            assert.equal(getSessionCalls, 0, 'must not acquire navigator.locks via getSession() when stored JWT is fresh');
            assert.equal(seenAuthHeaders.at(-1), `Bearer ${validJwt}`);

            // 2) Expiring token (+30s < 60s): falls back to auth.getSession()
            const expiringJwt = makeJwt(Math.floor((nowMs + 30_000) / 1000));
            storage.setItem(
                AUTH_STORAGE_KEY,
                JSON.stringify({
                    access_token: expiringJwt,
                    expires_at: Math.floor((nowMs + 30_000) / 1000),
                })
            );
            await client.from('profiles').select('id');
            assert.equal(getSessionCalls, 1, 'must fall back to auth.getSession() within 60s of expiry');
            assert.equal(seenAuthHeaders.at(-1), `Bearer ${refreshedJwt}`);

            // 3) Explicit sign-out refuses lingering stale token in localStorage
            storage.setItem(
                AUTH_STORAGE_KEY,
                JSON.stringify({
                    access_token: validJwt,
                    expires_at: Math.floor((nowMs + 300_000) / 1000),
                })
            );
            markRealtimeSignedOut();
            const postSignoutToken = await client.accessToken();
            assert.equal(
                postSignoutToken,
                null,
                'signed-out state must return null (not anon key and not lingering pre-signout JWT)'
            );

            // 4) Decoding fallback works when expires_at is omitted from stored JSON
            const jwtOnlyStorage = makeMemoryStorage({
                [AUTH_STORAGE_KEY]: JSON.stringify({ access_token: validJwt }),
            });
            const decoded = readStoredSessionToken({ storage: jwtOnlyStorage });
            assert.equal(decoded?.accessToken, validJwt);
            assert.equal(decoded?.expiresAtMs, decodeJwtExpMs(validJwt));
        } finally {
            await client.removeAllChannels?.();
            client.realtime?.disconnect?.();
        }
    });

    it('retries idempotent GET/HEAD once after 300ms within 5s of wakeup, and NEVER retries POST/PATCH/PUT/DELETE', async () => {
        let clock = 10_000;
        const win = createEventHub();
        const doc = createEventHub({ visibilityState: 'visible' });
        const delays = [];

        let attempts = 0;
        const baseFetch = async (_input, _init) => {
            attempts += 1;
            if (attempts === 1) {
                throw new TypeError('Load failed');
            }
            return new Response('{"ok":true}', { status: 200 });
        };

        const resilientFetch = createWakeupResilientFetch({
            baseFetch,
            now: () => clock,
            win,
            doc,
            sleep: async (ms) => {
                delays.push(ms);
            },
        });

        // Before wakeup: no retry even on GET
        await assert.rejects(() => resilientFetch('https://example.supabase.co/rest/v1/profiles'), /Load failed/);
        assert.equal(attempts, 1);

        // Trigger visibilitychange -> visible wakeup; GET within 5s retries once after 300ms
        doc.dispatch('visibilitychange');
        clock += 1_200;
        attempts = 0;
        const okRes = await resilientFetch('https://example.supabase.co/rest/v1/profiles', { method: 'GET' });
        assert.equal(okRes.status, 200);
        assert.equal(attempts, 2);
        assert.deepEqual(delays, [WAKEUP_RETRY_DELAY_MS]);

        // HEAD also retries within the 5s window
        attempts = 0;
        const headRes = await resilientFetch('https://example.supabase.co/rest/v1/profiles', { method: 'HEAD' });
        assert.equal(headRes.status, 200);
        assert.equal(attempts, 2);

        // Non-idempotent methods MUST NEVER retry, even immediately after wakeup
        win.dispatch('online');
        for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
            attempts = 0;
            await assert.rejects(
                () =>
                    resilientFetch('https://example.supabase.co/rest/v1/rpc/mutate_wallet', {
                        method,
                    }),
                /Load failed/,
                `${method} must never be retried`
            );
            assert.equal(attempts, 1, `${method} must execute at most 1 attempt`);
        }

        // Outside the 5s wakeup window: GET no longer retries
        clock += WAKEUP_RETRY_WINDOW_MS + 100;
        attempts = 0;
        await assert.rejects(() => resilientFetch('https://example.supabase.co/rest/v1/profiles'), /Load failed/);
        assert.equal(attempts, 1);

        resilientFetch.detach();
    });

    it('recovers Realtime degradation state on online/visibilitychange instead of latching dead for the tab lifetime', () => {
        const win = createEventHub();
        const doc = createEventHub({ visibilityState: 'visible' });

        let shouldFailSocket = true;
        function FlakySocket() {
            if (shouldFailSocket) {
                throw new DOMException('The operation is insecure.', 'SecurityError');
            }
        }
        FlakySocket.CONNECTING = 0;
        FlakySocket.OPEN = 1;
        FlakySocket.CLOSING = 2;
        FlakySocket.CLOSED = 3;

        let connectCalls = 0;
        let activeTransport = null;
        const fakeClient = {
            realtime: {
                isConnected: () => false,
                channels: [{ state: 'errored' }],
                connect() {
                    connectCalls += 1;
                    const Sock = activeTransport;
                    return new Sock('wss://example.supabase.co/realtime/v1/websocket');
                },
            },
            removeAllChannels: async () => [],
        };

        createHardenedSupabaseClient(
            (_url, _key, opts) => {
                activeTransport = opts?.realtime?.transport;
                return fakeClient;
            },
            'https://example.supabase.co',
            'anon-key',
            {},
            { NativeSocket: FlakySocket, win, doc, warn: () => {} }
        );

        // Initial connection attempt trips degradation cleanly without throwing
        fakeClient.realtime.connect();
        assert.equal(isHardenedRealtimeDegraded(fakeClient), true, 'refused WebSocket marks transport degraded');

        // While still degraded, redundant connect() calls are suppressed (no reconnect storm)
        fakeClient.realtime.connect();
        assert.equal(connectCalls, 1, 'degraded client suppresses tight reconnect storms until recovery signal');

        // Network recovers: browser fires `online`, clearing latch and reconnecting active channels
        shouldFailSocket = false;
        win.dispatch('online');
        assert.equal(isHardenedRealtimeDegraded(fakeClient), false, 'online event must clear latched degradation state');
        assert.equal(connectCalls, 2, 'recovery must trigger realtime.connect() when active channels exist');

        // Also test visibilitychange -> visible recovery after a subsequent failure
        shouldFailSocket = true;
        fakeClient.realtime.connect();
        assert.equal(isHardenedRealtimeDegraded(fakeClient), true);
        shouldFailSocket = false;
        doc.dispatch('visibilitychange');
        assert.equal(isHardenedRealtimeDegraded(fakeClient), false, 'visibilitychange (visible) must also recover Realtime');
        assert.equal(connectCalls, 4);

        // Direct helper returns false when already healthy
        assert.equal(recoverHardenedRealtime(fakeClient), false);
    });

    it('wires attachLockFreeAccessToken and createWakeupResilientFetch in src/lib/supabase.ts', () => {
        const supabaseSrc = read('src/lib/supabase.ts');
        assert.equal(AUTH_STORAGE_KEY, 'smarter-poker-auth');
        assert.match(supabaseSrc, /storageKey:\s*(?:AUTH_STORAGE_KEY|'smarter-poker-auth')/);
        assert.match(supabaseSrc, /attachLockFreeAccessToken\(_supabase\b/);
        assert.match(supabaseSrc, /createWakeupResilientFetch\(/);
    });
});

describe('2. Events Calendar (?state=AR) & Leaflet Null/Invalid Coordinate Hardening', () => {
    it('reproduces the ?state=AR null.lat crash vector and rejects every null/coerced/(0,0) coordinate shape', () => {
        // Legacy pre-fix check in pages/hub/events-calendar.js was `if (!e.latitude || !e.longitude) return;`
        // which allowed string "null", "NaN", "   ", "0", and arrays through to Leaflet / .toFixed(4).
        const legacyCheck = (e) => Boolean(e.latitude && e.longitude);
        assert.equal(legacyCheck({ latitude: 'null', longitude: '-92.2896' }), true, 'baseline: legacy check let "null" through');
        assert.equal(legacyCheck({ latitude: '   ', longitude: '   ' }), true, 'baseline: legacy check let whitespace through');

        // Hardened mapPoint & toLeafletLatLng reject every invalid/coercible shape including (0, 0) Null Island
        const invalidLocations = [
            null,
            undefined,
            {},
            { lat: null, lng: null, state: 'AR' },
            { lat: 34.7465, lng: null, state: 'AR' },
            { lat: null, lng: -92.2896 },
            { lat: '', lng: '' },
            { lat: '   ', lng: '   ' },
            { lat: 'null', lng: '-92.2896' },
            { lat: 'NaN', lng: '-92.2896' },
            { lat: false, lng: false },
            { lat: true, lng: true },
            { lat: [], lng: [] },
            { lat: [null], lng: [null] },
            { lat: 0, lng: 0 },
            { lat: '0', lng: '0' },
            { lat: 90.5, lng: -92.28 },
            { lat: 34.74, lng: -181 },
        ];
        for (const bad of invalidLocations) {
            assert.equal(mapPoint(bad), null, `mapPoint must reject ${JSON.stringify(bad)}`);
            assert.equal(toLeafletLatLng(bad?.lat, bad?.lng), null, `toLeafletLatLng must reject ${JSON.stringify(bad)}`);
        }

        // Valid coordinates preserve object identity in mapPoint and coerce to finite numbers in toLeafletLatLng
        const arkansasRoom = { lat: '35.1495', lng: '-90.0490', state: 'AR' };
        assert.equal(mapPoint(arkansasRoom), arkansasRoom);
        assert.deepEqual(toLeafletLatLng(arkansasRoom.lat, arkansasRoom.lng), [35.1495, -90.049]);
        assert.ok(mapPoint({ lat: 0, lng: 10 }), 'equatorial non-zero point stays valid');

        // venueIntegrity rejects booleans, whitespace, arrays, and (0, 0) Null Island
        assert.equal(isVenueMapEligible({ latitude: null, longitude: null }), false);
        assert.equal(isVenueMapEligible({ latitude: 0, longitude: 0 }), false);
        assert.equal(isVenueMapEligible({ latitude: '   ', longitude: '   ' }), false);
        assert.equal(isVenueMapEligible({ latitude: false, longitude: false }), false);
        assert.equal(isVenueMapEligible({ latitude: [], longitude: [] }), false);
        assert.equal(venueLocationState({ latitude: 0, longitude: 0 }), 'missing');
        assert.equal(isVenueMapEligible({ latitude: '34.5087', longitude: '-93.0552' }), true);
    });

    it('aggregates /hub/events-calendar?state=AR payloads cleanly with numeric coordinates and zero crashes on string/null rows', () => {
        const arEventsPayload = [
            // Un-geocoded Arkansas tournament rows that previously triggered null.lat or .toFixed crashes
            { event_name: 'Arkansas State Championship', venue_name: 'TBD AR Venue', state: 'AR', latitude: null, longitude: null },
            { event_name: 'Little Rock Charity Classic', venue_name: 'LR Charity', state: 'AR', latitude: 'null', longitude: '-92.2896' },
            { event_name: 'Null Island Row', venue_name: 'Zero Room', state: 'AR', latitude: 0, longitude: 0 },
            { event_name: 'Whitespace Coercion Row', venue_name: 'Blank Room', state: 'AR', latitude: '   ', longitude: '   ' },
            // String coordinates WITHOUT venue_id (previously crashed on `e.latitude.toFixed(4)`)
            {
                event_name: 'Hot Springs Deepstack',
                venue_name: 'Oaklawn Racing Casino Resort',
                city: 'Hot Springs',
                state: 'AR',
                source: 'daily',
                latitude: '34.4839',
                longitude: '-93.0582',
                event_date: '2026-12-19', // Saturday
            },
            // Valid numeric coordinates
            {
                venue_id: 501,
                venue_slug: 'southland-casino-hotel',
                event_name: 'West Memphis Nightly',
                venue_name: 'Southland Casino Hotel',
                city: 'West Memphis',
                state: 'AR',
                source: 'daily',
                latitude: 35.1612,
                longitude: -90.1745,
                event_date: '2026-12-16', // Wednesday
            },
        ];

        const venues = aggregateEventsCalendarVenues(arEventsPayload);
        assert.equal(venues.length, 2, 'only the 2 genuinely geocoded AR venues may enter VenueMap');
        assert.equal(venues[0].id, 'loc-34.4839--93.0582');
        assert.equal(typeof venues[0].latitude, 'number');
        assert.equal(typeof venues[0].longitude, 'number');
        assert.equal(venues[1].detailUrl, '/hub/venues/southland-casino-hotel');

        // Weekend filter keeps Saturday Oaklawn and excludes Wednesday Southland
        const weekendVenues = aggregateEventsCalendarVenues(arEventsPayload, 'weekend');
        assert.deepEqual(weekendVenues.map((v) => v.name), ['Oaklawn Racing Casino Resort']);

        // Source contract check on events-calendar.js and map components
        const calendarSrc = read('pages/hub/events-calendar.js');
        assert.match(calendarSrc, /aggregateEventsCalendarVenues\(events,\s*dayOfWeek\)/);
        assert.match(calendarSrc, /const geoPoint = mapPoint\(userLocation\);/);
        assert.match(calendarSrc, /\{mapPoint\(userLocation\) && \(/);

        for (const mapFile of [
            'src/components/poker-near-me/VenueMap.jsx',
            'src/components/poker-near-me/VenueMapPanel.jsx',
            'src/components/poker-near-me/RoadTripPlanner.jsx',
        ]) {
            assert.match(read(mapFile), /toLeafletLatLng/, `${mapFile} must guard Leaflet coordinates with toLeafletLatLng`);
        }
    });
});

describe('3. Messenger Owned Portal Container Lifecycle & Login Invalid-Credentials Noise Guard', () => {
    it('isolates Messenger portals from document.body removeChild collisions even when external DOM scripts reparent nodes', () => {
        const bodyChildren = [];
        const makeNode = (tag) => {
            const attrs = new Map();
            const node = {
                tagName: tag.toUpperCase(),
                className: '',
                parentNode: null,
                setAttribute: (k, v) => attrs.set(k, String(v)),
                getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
                remove() {
                    if (this.parentNode) {
                        this.parentNode.removeChild(this);
                    }
                },
            };
            return node;
        };
        const fakeBody = {
            children: bodyChildren,
            appendChild(child) {
                child.parentNode = fakeBody;
                bodyChildren.push(child);
                return child;
            },
            removeChild(child) {
                const idx = bodyChildren.indexOf(child);
                if (idx === -1) {
                    const err = new Error("Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node.");
                    err.name = 'NotFoundError';
                    throw err;
                }
                bodyChildren.splice(idx, 1);
                child.parentNode = null;
                return child;
            },
        };
        const fakeDoc = {
            body: fakeBody,
            createElement: makeNode,
        };

        const host = createSafePortalHost(fakeDoc, { name: 'bug-report-inbox', childOverlay: true });
        assert.ok(host);
        assert.equal(host.getAttribute('data-sp-portal-root'), 'bug-report-inbox');
        assert.equal(host.getAttribute('translate'), 'no');
        assert.equal(host.className, 'notranslate');
        assert.equal(host.getAttribute('data-world-command-child-overlay'), 'true');
        assert.equal(bodyChildren.length, 1);

        // Simulate Chrome Translate / third-party extension reparenting the node out of document.body:
        // direct `document.body.removeChild(host)` throws NotFoundError, whereas `removeSafePortalHost` never throws.
        bodyChildren.length = 0;
        assert.throws(() => fakeBody.removeChild(host), { name: 'NotFoundError' });
        assert.doesNotThrow(() => removeSafePortalHost(host));

        // MediaViewer and BugReportInboxWidget must portal into owned portalHost, never directly into document.body
        for (const rel of [
            'src/components/messenger/MediaViewer.jsx',
            'src/components/messenger/BugReportInboxWidget.jsx',
        ]) {
            const src = read(rel);
            assert.match(src, /useSafePortalHost\(/, `${rel} must use useSafePortalHost`);
            assert.doesNotMatch(src, /createPortal\([\s\S]*?,\s*document\.body\s*\)/, `${rel} must not portal directly into document.body`);
        }
    });

    it('suppresses client_crash_log reporting for expected invalid_credentials user typos in /auth/login while reporting real errors', () => {
        const loginSrc = read('pages/auth/login.js');
        assert.match(loginSrc, /const isExpectedInvalidCredentials\s*=/);
        assert.match(loginSrc, /err\?\.code === 'invalid_credentials'/);
        assert.match(
            loginSrc,
            /if \(!isExpectedInvalidCredentials\)\s*\{\s*reportAuthError\('login_form_submit',\s*err\);\s*\}/
        );
    });
});

describe('4. Vercel 8 GB Warm-Cache Client Build Headroom & Club Arena Immutable/Uncached Asset Headers', () => {
    it('enables webpack filesystem cache allowCollectingMemory = true and gates next-pwa strictly to the client build worker', () => {
        const pwaCalls = [];
        const exportsObj = { exports: {} };
        const prevWorker = process.env.NEXT_PRIVATE_BUILD_WORKER;
        const prevCompiler = process.env.NEXT_COMPILER_NAME;
        const prevVercel = process.env.VERCEL;

        try {
            runInNewContext(read('next.config.js'), {
                module: exportsObj,
                require: (name) => {
                    if (name === '@ducanh2912/next-pwa') {
                        return {
                            default: () => (baseConfig) => ({
                                ...baseConfig,
                                webpack(config, options) {
                                    pwaCalls.push({ isServer: Boolean(options?.isServer), compiler: process.env.NEXT_COMPILER_NAME || null });
                                    return baseConfig.webpack(config, options);
                                },
                            }),
                        };
                    }
                    return createRequire(join(ROOT, 'next.config.js'))(name);
                },
                __dirname: ROOT,
                process,
                console,
            });

            const exportedConfig = exportsObj.exports;
            assert.equal(typeof exportedConfig.webpack, 'function');

            // 1) Server worker constructing client & server configs: next-pwa must NOT run!
            process.env.VERCEL = '1';
            process.env.NEXT_PRIVATE_BUILD_WORKER = '1';
            process.env.NEXT_COMPILER_NAME = 'server';
            const serverWorkerCache = { type: 'filesystem', compression: false };
            exportedConfig.webpack({ plugins: [], resolve: {}, cache: serverWorkerCache }, { dev: false, isServer: false });
            exportedConfig.webpack({ plugins: [], resolve: {}, cache: serverWorkerCache }, { dev: false, isServer: true });
            assert.equal(pwaCalls.length, 0, 'server build worker must never invoke next-pwa child worker compilation');

            // 2) Edge-server worker constructing client config: next-pwa must NOT run!
            process.env.NEXT_COMPILER_NAME = 'edge-server';
            exportedConfig.webpack({ plugins: [], resolve: {}, cache: { type: 'filesystem', compression: false } }, { dev: false, isServer: false });
            assert.equal(pwaCalls.length, 0, 'edge-server build worker must never invoke next-pwa child worker compilation');

            // 3) Client build worker: next-pwa runs ONLY for isServer: false, and webpack cache collects deserialized pack buffers!
            process.env.NEXT_COMPILER_NAME = 'client';
            const clientCache = { type: 'filesystem', compression: false };
            exportedConfig.webpack({ plugins: [], resolve: {}, cache: clientCache }, { dev: false, isServer: true });
            assert.equal(pwaCalls.length, 0, 'isServer: true inside client worker must still skip next-pwa');

            const client = exportedConfig.webpack({ plugins: [], resolve: {}, cache: clientCache }, { dev: false, isServer: false });
            assert.equal(pwaCalls.length, 1, 'client compiler in client build worker must invoke next-pwa exactly once');
            // Since 2027-01-01 the client compiler reads no cache pack at all
            // (dpl_E1fqGmfg7jfj6Waf4mhhTxYX5zv2 was killed while holding one).
            assert.equal(client.cache, false, 'the browser compiler must not load a restored cache pack');

            // The edge compiler still keeps its pack, and its buffers stay collectible.
            const edgeCache = { type: 'filesystem', compression: false };
            exportedConfig.webpack({ plugins: [], resolve: {}, cache: edgeCache }, { dev: false, isServer: true, nextRuntime: 'edge' });
            assert.equal(edgeCache.maxMemoryGenerations, 0);
            assert.equal(edgeCache.allowCollectingMemory, true, 'warm-cache pack ArrayBuffers must be collectible during compilation');
            assert.equal(edgeCache.compression, false, 'Vercel filesystem cache compression contract remains untouched');
        } finally {
            if (prevWorker === undefined) delete process.env.NEXT_PRIVATE_BUILD_WORKER;
            else process.env.NEXT_PRIVATE_BUILD_WORKER = prevWorker;
            if (prevCompiler === undefined) delete process.env.NEXT_COMPILER_NAME;
            else process.env.NEXT_COMPILER_NAME = prevCompiler;
            if (prevVercel === undefined) delete process.env.VERCEL;
            else process.env.VERCEL = prevVercel;
        }
    });

    it('preserves immutable caching on hashed assets/fonts while keeping /hub/club-arena shell, sw-bus.js, and build-info.json uncached and 404s unpoisoned', async () => {
        const vercelConfig = JSON.parse(read('vercel.json'));
        const exportsObj = { exports: {} };
        runInNewContext(read('next.config.js'), {
            module: exportsObj,
            require: (name) =>
                name === '@ducanh2912/next-pwa'
                    ? { default: () => (cfg) => cfg }
                    : createRequire(join(ROOT, 'next.config.js'))(name),
            __dirname: ROOT,
            process,
            console,
        });
        const nextHeaders = await exportsObj.exports.headers();

        const findCacheValues = (rules, targetPath) =>
            rules
                .filter((rule) => pathToRegexp(rule.source).test(targetPath))
                .flatMap((rule) =>
                    rule.headers
                        .filter((h) => h.key.toLowerCase() === 'cache-control')
                        .map((h) => h.value)
                );

        // 1) Hashed Club Arena font CSS & .woff2 font binaries are immutable, while unhashed fonts.css is NOT immutable
        assert.ok(
            findCacheValues(vercelConfig.headers, '/hub/club-arena/fonts/fonts-a1b2c3d4.css').some((v) =>
                v.includes('max-age=31536000') && v.includes('immutable')
            )
        );
        assert.ok(
            findCacheValues(vercelConfig.headers, '/hub/club-arena/fonts/inter-var.woff2').some((v) =>
                v.includes('max-age=31536000') && v.includes('immutable')
            )
        );
        assert.equal(
            findCacheValues(vercelConfig.headers, '/hub/club-arena/fonts/fonts.css').some((v) => v.includes('immutable')),
            false,
            'unhashed fonts.css must never be marked immutable'
        );

        // 2) Hub orb assets remain immutable, while /hub/club-arena/assets/* defers to ca-static.smarter.poker's
        //    status-dependent headers (200 -> public, max-age=31536000, immutable; 404 -> no-store)
        assert.ok(
            findCacheValues(vercelConfig.headers, '/hub/marketplace/assets/bundle-123.js').some((v) =>
                v.includes('max-age=31536000') && v.includes('immutable')
            )
        );
        assert.deepEqual(findCacheValues(vercelConfig.headers, '/hub/club-arena/assets/index-hash.js'), []);
        assert.deepEqual(findCacheValues(nextHeaders, '/hub/club-arena/assets/index-hash.js'), []);

        // 3) Shell, sw-bus.js, and build-info.json stay uncached in browsers across both vercel.json and next.config.js
        assert.ok(
            findCacheValues(vercelConfig.headers, '/hub/club-arena').some((v) => v.includes('max-age=0'))
        );
        for (const rules of [vercelConfig.headers, nextHeaders]) {
            assert.ok(
                findCacheValues(rules, '/hub/club-arena/sw-bus.js').some((v) => v.includes('no-cache') && v.includes('must-revalidate'))
            );
            assert.ok(
                findCacheValues(rules, '/hub/club-arena/build-info.json').some(
                    (v) => v.includes('no-store') && v.includes('no-cache') && v.includes('max-age=0')
                )
            );
        }
    });
});
