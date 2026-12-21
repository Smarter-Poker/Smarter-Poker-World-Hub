// Signed-out people who share one network address (a card room's Wi-Fi, a
// home game, a phone carrier's shared address). One source for every route
// that signed-out people use at a designed pace.
//
// LOAD-MODEL-MANY-PLAYERS-1 (2026-12-21) root cause, found by
// __tests__/many-players-at-full-pace-are-never-refused.law.test.mjs: the
// limiter (src/lib/apiRateLimit.js) counts a caller whose token does not prove
// an account by network address alone, at the route's cap. Poker Near Me venue
// search, the public club floor read and reels telemetry were each capped at
// ONE person's designed pace, and none of their budget files stated a number
// of people per address. So the second signed-out person in the same room,
// using the page exactly as built, was refused. The caps were sized when the
// only caller anyone pictured was one person on their own connection.
//
// The fix: each such route states a room, and its cap for a caller that is
// not a proven account is (one person's designed pace) x (room). A proven
// account keeps the one-person cap, counted by account, so one person going
// three times the designed pace is still refused. This file imports nothing,
// so pages and routes can both load it.

/**
 * How many signed-out people behind one address a public route is sized for:
 * a home-game table and a few more on one connection, each at the page's
 * designed worst-case pace (ordinary use is far below it). One number for every
 * signed-out route, so "a room" means the same thing everywhere. It is 10, not
 * the newsletter's 20 (crossServerCaps.mjs, a once-a-person signup): these are
 * repeated public reads, and every extra person in the room is also that much
 * more a scraper on one address may pull (decided 2026-12-21; signed-in
 * players are always counted by account, never by this room).
 */
export const SIGNED_OUT_ROOM_PEOPLE = 10;

/** A cap for a room: one person's cap times the number of people. */
export function sharedRoomLimit(personLimit, people = SIGNED_OUT_ROOM_PEOPLE) {
    return Object.freeze({ ...personLimit, max: personLimit.max * people });
}

/**
 * Which request and which cap the limiter should count this caller under.
 * `account` is verifiedAccountId(req): a proven sign-in is counted by account
 * at the one-person `limit`. Anyone else is counted by network address at the
 * room cap, with the Authorization header left out of what the limiter sees:
 * a token that proves nothing must not open a counter of its own (or the
 * address headroom the limiter gives a token), or a made-up token per request
 * would multiply the room cap. The handler itself still sees the real request.
 */
export function countedCaller(req, { limit, roomLimit }, account) {
    if (account || !roomLimit) return { request: req, limit };
    const { authorization: _ignored, ...headers } = req?.headers || {};
    const request = Object.create(req);
    request.headers = headers;
    return { request, limit: roomLimit };
}
