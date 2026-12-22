// How many Home Games join requests this site's relay passes to Commander
// (pages/api/commander/home-games/join/[code].js). HG-JOIN-FITS-A-ROOM-1
//
// WHO GUARDS AGAINST GUESSING: Commander, not this file. It counts only wrong
// codes, in Postgres, 30 in ten minutes and 200 a day, by account for a
// signed-in caller and by the relayed address for a signed-out one, and while a
// caller is locked it answers nothing about any code
// (src/lib/home-games/joinCodeGuessBudget.js there). This cap only bounds how
// many requests one caller can make this site send on.
//
// 2026-12-21 root cause: the relay was given LIMITS.auth (10 a minute) in
// August as its guessing guard, before Commander had one. It never was one: the
// limiter names a counter by the request path, and the path carries the code,
// so every new code started a new counter. What it did stop was ten people on
// one Wi-Fi using the SAME code without a proven sign-in: they shared one
// address count of 10, and a lookup and a join each is 20.
//
// So now: one counter per caller for the whole route, whatever the code; a
// proven account is counted by account; everyone else by address, sized for a
// room; a token that proves nothing opens no counter of its own.
import { SIGNED_OUT_ROOM_PEOPLE, sharedRoomLimit, countedCaller } from '../requestPace/sharedAddressRoom.mjs';

/**
 * One person's requests in a minute. No page calls the route on a timer or
 * while typing: a join is one request when the invite link opens or the button
 * is pressed, and the pages refuse a second press while one is in flight. A
 * lookup and a join is 2, so this leaves room for several retries and codes.
 */
export const JOIN_REQUESTS_PER_PERSON = 10;

const limit = Object.freeze({ max: JOIN_REQUESTS_PER_PERSON, windowMs: 60_000 });

export const JOIN_RELAY_CAPS = Object.freeze({
    limit,
    room: SIGNED_OUT_ROOM_PEOPLE,
    roomLimit: sharedRoomLimit(limit),
});

/** The one name every join request is counted (and any refusal recorded) under: never the code. */
export const JOIN_RELAY_COUNTER_PATH = '/api/commander/home-games/join/[code]';

/** What the limiter should count. `account` is verifiedAccountId(req). The handler keeps the real request. */
export function joinRelayCaller(req, account) {
    const caller = countedCaller(req, JOIN_RELAY_CAPS, account);
    const request = Object.create(caller.request);
    request.url = JOIN_RELAY_COUNTER_PATH;
    return { request, limit: caller.limit };
}
