/**
 * Follow a player after busting (2026-12-02): a spectator picks anyone still
 * in the bracket from public matchup data, sees that player pinned, and is
 * prompted to watch the final when it is live. In-page only.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    buildFollowCandidates,
    mergeSpectatorMatchups,
    shouldPromptWatchFinal,
} from '../src/components/trivia/tournaments/followPlayerModel.mjs';
import { resolveFollowedPlayerStatus } from '../src/components/trivia/tournaments/tournamentModel.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const seat = (entrantId, displayName, participantKind = 'human') => ({ entrantId, displayName, participantKind, answered: 3 });
const MATCHUPS = [
    { matchupId: 'm1', roundNumber: 2, slot: 0, status: 'live', seats: [seat('me', 'Me'), seat('h1', 'RiverKing', 'horse')] },
    { matchupId: 'm2', roundNumber: 2, slot: 1, status: 'resolved', winnerEntrantId: 'a', seats: [seat('a', 'AlicePro'), seat('b', 'BobBust')] },
];

test('candidates are everyone still in, without the viewer, by name', () => {
    const ctx = { tournament: { state: 'live' }, featuredMatchups: MATCHUPS, totalRounds: 8, currentRound: 2, semiRound: 7, finalRound: 8 };
    const list = buildFollowCandidates(ctx, { excludeKey: 'me' });
    assert.deepEqual(list.map(c => c.name), ['AlicePro', 'RiverKing']);
    assert.ok(list.every(c => !/horse/i.test(JSON.stringify(c))), 'no opponent is labelled Horse');
    assert.ok(!list.some(c => c.id === 'b'), 'an eliminated player is not offered');
    assert.deepEqual(buildFollowCandidates(null), []);
});

test('matchups from the bracket page and the featured desk are merged, one row each', () => {
    const newer = { ...MATCHUPS[0], status: 'resolved', winnerEntrantId: 'h1' };
    const merged = mergeSpectatorMatchups(MATCHUPS, [newer], null, [undefined]);
    assert.equal(merged.length, 2);
    assert.equal(merged.find(m => m.matchupId === 'm1').status, 'resolved');
    const status = resolveFollowedPlayerStatus({ tournament: { state: 'live' }, featuredMatchups: merged, totalRounds: 8, currentRound: 2, semiRound: 7, finalRound: 8 }, 'a');
    assert.equal(status.name, 'AlicePro');
    assert.equal(status.status, 'advanced');
});

test('the Watch Final prompt shows only to a spectator while the final is live', () => {
    const base = { tournamentState: 'live', currentRound: 8, finalRound: 8, totalRounds: 8 };
    assert.equal(shouldPromptWatchFinal(base), true);
    assert.equal(shouldPromptWatchFinal({ ...base, currentRound: 7 }), false);
    assert.equal(shouldPromptWatchFinal({ ...base, viewerActive: true }), false, 'a finalist is playing, not watching');
    assert.equal(shouldPromptWatchFinal({ ...base, dismissed: true }), false);
    assert.equal(shouldPromptWatchFinal({ ...base, tournamentState: 'settled' }), false);
    assert.equal(shouldPromptWatchFinal({ ...base, totalRounds: 0 }), false);
    assert.equal(shouldPromptWatchFinal(), false);
});

test('the spectator desk wires the picker and sends nothing to the server', () => {
    const banner = read('src/components/trivia/NightlySpectatorBanner.jsx');
    assert.match(banner, /<FollowPlayerPicker/);
    assert.match(banner, /mergeSpectatorMatchups\(followCandidates, safeMatchups\)/);
    assert.match(banner, /excludeKey: followKeyForEntity\(myRun\?\.entrant\)/);
    const picker = read('src/components/trivia/tournaments/FollowPlayerPicker.jsx');
    assert.doesNotMatch(picker + read('src/components/trivia/tournaments/followPlayerModel.mjs'), /fetch\(|authedFetch|supabase/);
    assert.match(picker, /data-watch-final-prompt="true"/);
    assert.match(read('pages/hub/trivia/tournaments.js'), /followCandidates=\{bracket\?\.items \|\| \[\]\}/);
});
