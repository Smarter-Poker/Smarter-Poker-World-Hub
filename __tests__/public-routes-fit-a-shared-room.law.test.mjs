// LAW (2026-12-21, PUBLIC-ROUTES-FIT-A-SHARED-ROOM-1): a route signed-out
// people use at a designed pace is sized for a room, not for one person.
//
// What a person saw: two people in one card room (one Wi-Fi, one network
// address), both signed out, both using Poker Near Me search, a public club
// page or Reels exactly as the page is built: the second one was answered
// "Too many requests". The limiter counts a caller with no proven account by
// address alone, and these three caps were each one person's designed pace.
//
// The fix (src/lib/requestPace/sharedAddressRoom.mjs): each route states a
// room (SIGNED_OUT_ROOM_PEOPLE) and applies its cap through countedCaller().
// A proven account is counted by account at one person's cap; anyone else is
// counted by address at (one person's cap) x (room), and a token that proves
// nothing is not given a counter of its own.
//
// Also pinned: the Flashcards timed-save ceiling counts a closed limiter
// window (window / gap + 1), like every other ceiling (windowCeiling.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';

import { rateLimit, verifiedAccountId, installSigningKeys, resetSigningKeysForTest, resetRateLimitCountsForTest } from '../src/lib/apiRateLimit.js';
import { VENUE_SEARCH, CLUB_FLOOR_REFRESH, SIGNUP_ALIAS_CHECK, SIGNED_OUT_ROOM_PEOPLE, countedCaller } from '../src/lib/requestPace/pacedRouteBudget.mjs';
import { REELS_TELEMETRY_CAPS, REELS_TELEMETRY_LIMIT, REELS_TELEMETRY_ROOM_PEOPLE } from '../src/lib/reelsDeliveryContract.mjs';
import { mostCallsInWindow } from '../src/lib/requestPace/windowCeiling.mjs';
import { FLASHCARD_TIMED_SAVE_CEILING, FLASHCARD_SAVE_MIN_INTERVAL_MS, FLASHCARD_SAVE_WINDOW_MS } from '../src/lib/training/snapshotSaveCoalescer.mjs';

const read = rel => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const START = Date.UTC(2027, 0, 11, 15, 0, 0); // passed in, never the wall clock

const ROUTES = [
    { name: 'Poker Near Me venue search', caps: VENUE_SEARCH, budget: 'VENUE_SEARCH', file: 'pages/api/poker/venues.js', url: '/api/poker/venues' },
    { name: 'public club floor read', caps: CLUB_FLOOR_REFRESH, budget: 'CLUB_FLOOR_REFRESH', file: 'pages/api/public/venue/[id].js', url: '/api/public/venue/77' },
    { name: 'poker alias check at sign-up', caps: SIGNUP_ALIAS_CHECK, budget: 'SIGNUP_ALIAS_CHECK', file: 'pages/api/profile/signup-alias.js', url: '/api/profile/signup-alias' },
    { name: 'reels telemetry', caps: REELS_TELEMETRY_CAPS, budget: 'REELS_TELEMETRY_CAPS', file: 'pages/api/reels/delivery-metrics.js', url: '/api/reels/delivery-metrics' },
];

/** The limiter reads Date.now(): replace it for one test body only, and always put it back. */
function withClock(run) {
    const realNow = Date.now;
    const clock = { at: START };
    Date.now = () => clock.at;
    // Counts start and end empty: other laws in this process use the same routes and accounts.
    resetRateLimitCountsForTest();
    try { return run(clock); } finally { Date.now = realNow; resetSigningKeysForTest(); resetRateLimitCountsForTest(); }
}

let windowCount = 0;
/** `people` each send one person's full cap, spread over one window. Returns refusals. */
function oneWindow(clock, route, people, perPerson = route.caps.limit.max) {
    clock.at = START + (++windowCount) * 10 * 60_000; // a fresh window every call
    const gap = route.caps.limit.windowMs / perPerson;
    let refused = 0;
    for (let i = 0; i < perPerson; i++) {
        clock.at += i === 0 ? 0 : gap;
        for (const req of people) {
            const caller = countedCaller(req, route.caps, verifiedAccountId(req));
            if (!rateLimit(caller.request, caller.limit).ok) refused += 1;
        }
    }
    return refused;
}
const stranger = (route, address, authorization) => ({ url: route.url, headers: { 'x-real-ip': address, ...(authorization ? { authorization } : {}) } });

function signedInToken() {
    const kid = 'room-law-key';
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    resetSigningKeysForTest();
    installSigningKeys({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256', use: 'sig' }] });
    const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url');
    const head = b64({ alg: 'ES256', typ: 'JWT', kid });
    const body = b64({ sub: '00000000-0000-4000-8000-000000000099', role: 'authenticated', exp: Math.floor(START / 1000) + 30 * 24 * 3600 });
    const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    return `Bearer ${head}.${body}.${sig}`;
}

test('each public route states its room and its room cap is one person times the room', () => {
    assert.equal(SIGNED_OUT_ROOM_PEOPLE, 10);
    // reelsDeliveryContract.mjs imports nothing, so it writes the room out: it must be the same room.
    assert.equal(REELS_TELEMETRY_ROOM_PEOPLE, SIGNED_OUT_ROOM_PEOPLE);
    for (const route of ROUTES) {
        assert.equal(route.caps.room, SIGNED_OUT_ROOM_PEOPLE, `${route.name}: no room stated`);
        assert.equal(route.caps.roomLimit.max, route.caps.limit.max * route.caps.room, `${route.name}: room cap is not computed from the room`);
        assert.equal(route.caps.roomLimit.windowMs, route.caps.limit.windowMs);
    }
    assert.equal(REELS_TELEMETRY_CAPS.limit, REELS_TELEMETRY_LIMIT, 'a signed-in viewer keeps the one-page reels cap');
});

test('a room of signed-out people on one address at full pace is never refused; one more person is', () => {
    withClock((clock) => {
        for (const route of ROUTES) {
            const room = n => Array.from({ length: n }, () => stranger(route, '192.0.2.80'));
            assert.equal(oneWindow(clock, route, room(route.caps.room)), 0, `${route.name}: a room of ${route.caps.room} was refused`);
            assert.ok(oneWindow(clock, route, room(route.caps.room + 1)) > 0, `${route.name}: ${route.caps.room + 1} people passed the room cap`);
        }
    });
});

test('a token that proves no account does not buy a counter of its own', () => {
    withClock((clock) => {
        for (const route of ROUTES) {
            const forged = Array.from({ length: route.caps.room + 1 }, (_, n) => stranger(route, '192.0.2.81', `Bearer ${'f'.repeat(40)}${String(n).padStart(8, '0')}`));
            assert.ok(oneWindow(clock, route, forged) > 0, `${route.name}: made-up tokens carried ${route.caps.room + 1} people past the room cap`);
        }
    });
});

test('a signed-in person keeps one person\'s cap: three times the pace is refused', () => {
    withClock((clock) => {
        const token = signedInToken();
        for (const route of ROUTES) {
            const me = stranger(route, '198.51.100.81', token);
            clock.at = START;
            assert.ok(verifiedAccountId(me), 'the fixture token must be proven');
            assert.equal(oneWindow(clock, route, [me]), 0, `${route.name}: a signed-in person at the designed pace was refused`);
            assert.ok(oneWindow(clock, route, [me], route.caps.limit.max * 3) > 0, `${route.name}: 3x the pace was never refused`);
        }
    });
});

test('each route applies its cap through countedCaller with the proven account', () => {
    for (const route of ROUTES) {
        const source = read(route.file);
        assert.match(source, new RegExp(`countedCaller\\(req, ${route.budget}, verifiedAccountId\\(req\\)\\)`), `${route.file}: not counted as a room`);
        assert.match(source, /applyRateLimit\(caller\.request, res, caller\.limit\)/, `${route.file}: the counted caller is not what the limiter sees`);
    }
});

test('the Flashcards timed-save ceiling counts a closed limiter window', () => {
    // Saves exactly one interval apart, from the first save to the end of its window (inclusive).
    let fit = 0;
    for (let at = 0; at <= FLASHCARD_SAVE_WINDOW_MS; at += FLASHCARD_SAVE_MIN_INTERVAL_MS) fit += 1;
    assert.equal(FLASHCARD_TIMED_SAVE_CEILING, fit);
    assert.equal(FLASHCARD_TIMED_SAVE_CEILING, mostCallsInWindow(FLASHCARD_SAVE_MIN_INTERVAL_MS, FLASHCARD_SAVE_WINDOW_MS));
    assert.doesNotMatch(read('src/lib/training/snapshotSaveCoalescer.mjs'), /Math\.ceil\(FLASHCARD_SAVE_WINDOW_MS/);
});
