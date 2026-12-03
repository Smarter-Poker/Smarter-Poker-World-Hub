/**
 * Answer-key release for Nightly tournament sessions (2026-12-03).
 *
 * Root cause: trivia_post_settlement_review_v1 released a Nightly session once
 * the player's own matchup resolved. Every matchup in a Nightly round plays the
 * same questions, so a player whose matchup finished early could read the
 * round's answer key while other matchups were still answering it. The
 * in-page question recap (#3593) made that read automatic. The review route is
 * the only path to the function (browser roles cannot execute it), so the route
 * now requires the engine's own scope-closure row before releasing it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { REVIEW_LOCKED_UNTIL_ROUND_CLOSES, reviewReleaseDecision } from '../src/lib/trivia/reviewReleaseGate.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('a Nightly seat review waits for its round to close for every matchup', () => {
    const seat = { tournament_id: 't', round_number: 2 };
    const session = { roster_snapshot_id: 'snap', roster_round_no: 2 };
    assert.equal(reviewReleaseDecision({ seat, tournamentState: 'live', session, closures: [] }).allowed, false);
    assert.equal(reviewReleaseDecision({ seat, tournamentState: 'live', session, closures: [] }).reason, REVIEW_LOCKED_UNTIL_ROUND_CLOSES);
    // A different round closing, or another event's closure, does not open it.
    assert.equal(reviewReleaseDecision({ seat, tournamentState: 'live', session, closures: [{ snapshot_id: 'snap', round_no: 1 }] }).allowed, false);
    assert.equal(reviewReleaseDecision({ seat, tournamentState: 'live', session, closures: [{ snapshot_id: 'other', round_no: 2 }] }).allowed, false);
    assert.equal(reviewReleaseDecision({ seat, tournamentState: 'live', session, closures: [{ snapshot_id: 'snap', round_no: 2 }] }).allowed, true);
    assert.equal(reviewReleaseDecision({ seat, tournamentState: 'live', session, closures: [{ snapshot_id: 'snap', round_no: 0 }] }).allowed, true);
    assert.equal(reviewReleaseDecision({ seat, tournamentState: 'settled', session, closures: [] }).allowed, true);
    assert.equal(reviewReleaseDecision({ seat, tournamentState: 'cancelled', session: null, closures: [] }).allowed, true);
    // Missing roster data fails closed while the event is running.
    assert.equal(reviewReleaseDecision({ seat, tournamentState: 'live', session: {}, closures: [] }).allowed, false);
    // Solo and head-to-head sessions are not tournament seats and are untouched.
    assert.equal(reviewReleaseDecision({ seat: null }).allowed, true);
});

test('the review route applies the gate before it calls the answer-key function', () => {
    const route = read('pages/api/trivia/session-review.js');
    const gateAt = route.indexOf('reviewReleaseDecision(');
    const rpcAt = route.indexOf("client.rpc('trivia_post_settlement_review_v1'");
    assert.ok(gateAt > 0 && rpcAt > gateAt, 'gate runs before the RPC');
    assert.match(route, /from\('trivia_roster_scope_closures'\)/);
    assert.match(route, /status\(409\)\.json\(\{ success: false, error: REVIEW_LOCKED_UNTIL_ROUND_CLOSES \}\)/);
    // A failed lookup refuses; it never falls through to releasing the key.
    assert.match(route, /seatError\) \{[\s\S]*?status\(503\)/);
    assert.match(route, /closureError\) \{[\s\S]*?status\(503\)/);
});

test('every screen that reads the review handles the locked round and tries again', () => {
    const recap = read('src/components/trivia/tournaments/RoundQuestionRecap.jsx');
    assert.match(recap, /response\.status === 409\) return LOCKED/);
    assert.match(recap, /setTimeout\(attempt, RECAP_LOCKED_RETRY_MS\)/);
    assert.match(recap, /clearTimeout\(timer\)/);
    const drawer = read('src/components/trivia/PostSettlementReviewDrawer.jsx');
    assert.match(drawer, /review_not_available_until_round_closes/);
    const page = read('pages/hub/trivia/tournaments.js');
    assert.match(page, /\[eliminationReviewRound, postRoundRecap\?\.decidedReason/);
});
