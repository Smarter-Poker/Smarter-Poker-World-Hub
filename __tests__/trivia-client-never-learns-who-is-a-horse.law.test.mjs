// LAW: THE BROWSER NEVER LEARNS WHICH TRIVIA PLAYER IS A HORSE (ledger 190).
//
// Dan, 2026-12-17: horses are treated exactly like people in everything
// (CLAUDE.md 10.5), nothing player-facing ever shows "5 humans, 12 horses" or
// labels anyone human, horse or house player, and horses show their own screen
// names like anyone else. A value in a JSON payload is visible in devtools, so
// a flag the screen never renders is still a tell.
//
// Why it broke: every Trivia DTO projection copied the database's
// identification fields through "for later" (`isHorse`, `kind: 'horse'`,
// `matchKind: 'human_horse'`, `participantKind`, separate human and horse
// counts, a house label in the PvP quote), client code then branched on them
// (rematch payloads, analytics `opponent_kind`, spectator `isHorse`), and two
// leaderboards offered an `includeHorses=false` view whose difference from the
// full board named every horse. Each surface was fixed for wording one at a
// time, but nothing asserted the payload itself.
//
// This law holds two things:
//   1. Every player-facing DTO builder, fed a horse and a person that differ
//      only in their identification fields, emits byte-identical JSON with no
//      horse-identity key or value.
//   2. No player-facing client file or player API route names a horse-identity
//      field, so a future change cannot quietly read or forward one again.
//
// `is_horse` stays legitimate on the server for plumbing and for operator
// tools (/horses, /admin, cron money watch), which this law does not scan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { toPvpDto, toPvpHistoryDto, toPvpQuoteDto } from '../src/lib/trivia/pvpMatchmakingPolicy.mjs';
import { buildPvpRivalryCards } from '../src/lib/trivia/pvpRivalriesModel.mjs';
import { sanitizePvpResume, sanitizeNightlySchedule, formatPlayerCount } from '../src/lib/trivia/competitiveLobbyModel.mjs';
import { runbackPendingPollMs, RUNBACK_PENDING_POLL_MS } from '../src/lib/trivia/pvpRunback.mjs';
import { buildCompetitiveJourneyEvent } from '../src/lib/trivia/competitiveJourneyAnalytics.mjs';
import { buildPostAnswerCommunitySplit } from '../src/lib/trivia/communitySplitRemap.mjs';
import { projectNightlyDto } from '../src/lib/trivia/nightlyTournamentPolicy.mjs';
import { nightlyEventFacts } from '../src/lib/trivia/nightlyScheduleClient.mjs';
import {
    extractSpectatorFollowTargets,
    resolveFollowedPlayerStatus,
    deriveOpponentProgressPulse,
    buildPostRoundRecap,
    participantLabel,
} from '../src/components/trivia/tournaments/tournamentModel.mjs';
import {
    mapRpcRivalryCard,
    toPublicStandings,
    toPublicEventStatus,
    sanitizeFastestDraw,
    sanitizeBiggestUpset,
} from '../src/lib/trivia/playerFacingProjections.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

// Keys that identify a horse, or split players by kind, anywhere in a payload.
const FORBIDDEN_KEYS = new Set([
    'isHorse', 'is_horse', 'isHouse', 'horseSide', 'horse_side', 'matchKind', 'match_kind', 'matchType', 'match_type',
    'participantKind', 'participant_kind', 'opponentKind', 'opponent_kind', 'winnerKind', 'loserKind',
    'opponentIsHorse', 'horsesEntered', 'humansEntered', 'horseTarget', 'humanSeatsRemaining', 'horsesDisclosed',
    'humans', 'horses', 'humanPrizeTotal', 'horsePrizeTotal', 'horseLabel', 'humanFirst', 'includeHorses',
    'humanAnswers', 'humanCorrectPct', 'scope',
    // Ledger 192: when the search may seat a horse dates the opponent who appears then.
    'horseWaitSeconds', 'horseEligibleAt', 'secondsUntilHorseEligible', 'horseFallbackEnabled',
]);
// Values that say what kind of player someone is.
const FORBIDDEN_VALUE = /^(?:horse|human|house|human_horse|human_human|smarter_horse|house player|smarter horse)$/i;

function horseIdentityIn(value, path = '$', out = []) {
    if (Array.isArray(value)) {
        value.forEach((item, index) => horseIdentityIn(item, `${path}[${index}]`, out));
    } else if (value && typeof value === 'object') {
        for (const [key, inner] of Object.entries(value)) {
            if (FORBIDDEN_KEYS.has(key)) out.push(`${path}.${key}`);
            // `kind` is fine on a receipt (a wallet transaction type) but never names a player.
            if (key === 'kind' && typeof inner === 'string' && FORBIDDEN_VALUE.test(inner)) out.push(`${path}.kind=${inner}`);
            horseIdentityIn(inner, `${path}.${key}`, out);
        }
    } else if (typeof value === 'string' && FORBIDDEN_VALUE.test(value.trim())) {
        out.push(`${path}=${value}`);
    }
    return out;
}

/** Build the same DTO for a horse and a person; they must be identical and clean. */
function assertBlind(label, build) {
    const horse = build(true);
    const person = build(false);
    assert.deepEqual(horseIdentityIn(horse), [], `${label}: horse payload names a kind`);
    assert.deepEqual(horseIdentityIn(person), [], `${label}: person payload names a kind`);
    assert.equal(JSON.stringify(horse), JSON.stringify(person), `${label}: a horse and a person must look identical`);
}

const U = '11111111-1111-4111-8111-111111111111';
const M = '22222222-2222-4222-8222-222222222222';
const S = '33333333-3333-4333-8333-333333333333';
const KEY = 'a'.repeat(64);

// What the database sends for one opponent, horse or person.
const dbOpponent = (horse) => ({
    kind: horse ? 'horse' : 'human',
    is_horse: horse,
    label: horse ? 'Smarter Horse' : 'RiverLane77',
    display_name: 'RiverLane77',
    opponent_key: KEY,
    avatar_url: 'https://cdn.example/avatar.png',
    answered: 4,
    finished: false,
});

test('PvP status, resume and history DTOs are identical for a horse and a person', () => {
    for (const state of ['searching', 'playing', 'result']) {
        assertBlind(`toPvpDto ${state}`, (horse) => toPvpDto({
            state,
            server_now: '2026-12-17T00:00:00Z',
            ticket: {
                id: U, status: state === 'searching' ? 'waiting' : 'matched', stake: 25,
                match_kind: horse ? 'horse' : 'human', presence: 'live',
                horse_wait_seconds: 20, horse_eligible_at: '2026-12-17T00:00:20Z', horse_fallback_enabled: true,
            },
            match: state === 'searching' ? null : {
                id: M, kind: horse ? 'human_horse' : 'human_human', horse_side: horse ? 2 : null,
                status: 'active', stake: 25, my_side: 1, my_session_id: S,
                me: { answered: 4, finished: false, display_name: 'Me' },
                opponent: dbOpponent(horse),
            },
            result: state !== 'result' ? null : {
                outcome: 'win', decision: 'win', stake: 25, pot: 50, rake: 5, payout: 45, net: 20,
                receipts: [{ reference: `pvp_match_win_${M}`, kind: 'pvp_win', amount: 45 }],
                stake_reference: 'pvp_stake', settlement_reference: 'pvp_settlement', settled_at: '2026-12-17T00:05:00Z',
            },
        }));
    }
    assertBlind('sanitizePvpResume', (horse) => sanitizePvpResume(toPvpDto({
        state: 'playing',
        ticket: { id: U, status: 'matched', stake: 25, match_kind: horse ? 'horse' : 'human' },
        match: { id: M, kind: horse ? 'human_horse' : 'human_human', opponent: dbOpponent(horse) },
    })));
    assertBlind('toPvpHistoryDto', (horse) => toPvpHistoryDto({
        total: 1,
        items: [{
            match_id: M, outcome: 'loss', settled_at: '2026-12-17T00:05:00Z', stake: 25, net: -25,
            match_type: horse ? 'human_horse' : 'human_human', opponent: dbOpponent(horse),
        }],
    }));
});

test('rivalry cards from the RPC and from history are identical for a horse and a person', () => {
    assertBlind('mapRpcRivalryCard', (horse) => mapRpcRivalryCard({
        opponentKey: KEY, isHorse: horse, displayName: 'RiverLane77', matchesPlayed: 3, wins: 2, losses: 1,
        lastStakeAmount: 25, lastMatchId: M, lastPlayedAt: '2026-12-17T00:05:00Z',
    }));
    assertBlind('buildPvpRivalryCards', (horse) => buildPvpRivalryCards(toPvpHistoryDto({
        items: [{ match_id: M, outcome: 'win', settled_at: '2026-12-17T00:05:00Z', stake: 25, net: 20, opponent: dbOpponent(horse) }],
    }).items));
});

test('the PvP quote carries no house label and no human-first flag', () => {
    const quote = toPvpQuoteDto({
        success: true, serverNow: '2026-12-17T00:00:00Z', balance: 100, rulesVersion: 'pvp.standard@1',
        joinsEnabled: true, horseFallbackEnabled: true, humanFirst: true, horseLabel: 'House Player',
        stakes: [{ stake: 25, pot: 50, rake: 5, possibleReturn: 45, netWin: 20 }], questionCount: 10,
        horseWaitSeconds: { min: 15, max: 30 }, cancellation: 'search_only_before_match', tie: 'stake_refund',
    }, { horsesAllowed: true });
    assert.deepEqual(horseIdentityIn(quote), []);
});

test('the PvP search names no moment a particular kind of opponent may be seated (ledger 192)', () => {
    const raw = {
        success: true, state: 'searching', server_now: '2026-12-18T00:00:00Z', poll_after_ms: 1050, heartbeat_seconds: 5,
        ticket: {
            id: U, status: 'waiting', stake: 25, joined_at: '2026-12-17T23:59:50Z', presence: 'live',
            search_expires_at: '2026-12-18T00:01:50Z', horse_wait_seconds: 21,
            horse_eligible_at: '2026-12-18T00:00:01Z', seconds_until_horse_eligible: 1, horse_fallback_enabled: true,
        },
        match: null,
    };
    const dto = toPvpDto(raw);
    assert.deepEqual(horseIdentityIn(dto), []);
    assert.doesNotMatch(JSON.stringify(dto), /horse/i);
    // The database shortens the searching poll toward the horse instant; the
    // browser gets the plain heartbeat whether or not a horse may be seated.
    assert.equal(JSON.stringify(dto), JSON.stringify(toPvpDto({
        ...raw, poll_after_ms: 5000,
        ticket: { ...raw.ticket, horse_wait_seconds: null, horse_eligible_at: null, seconds_until_horse_eligible: null, horse_fallback_enabled: false },
    })));
    const resume = sanitizePvpResume({ ...dto, ticket: { ...dto.ticket, ...raw.ticket, horseEligibleAt: raw.ticket.horse_eligible_at, horseFallbackEnabled: true, secondsUntilHorseEligible: 1 } });
    assert.doesNotMatch(JSON.stringify(resume), /horse/i);
    const quote = toPvpQuoteDto({
        success: true, serverNow: '2026-12-18T00:00:00Z', balance: 100, rulesVersion: 'pvp.standard@1',
        joinsEnabled: true, horseFallbackEnabled: true, horseWaitSeconds: { min: 15, max: 30 },
        stakes: [{ stake: 25, pot: 50, rake: 5, possibleReturn: 45, netWin: 20 }], questionCount: 10,
        cancellation: 'search_only_before_match', tie: 'stake_refund',
    }, { horsesAllowed: true });
    assert.doesNotMatch(JSON.stringify(quote), /horse/i);
    // And no screen copy announces the widening or labels the fleet.
    const screen = stripComments(read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx'));
    assert.doesNotMatch(screen, /AI Opponent|Opponent Gate|Search Expands|House Player|Eligible After/i);
});

test('client analytics never report an opponent kind', () => {
    for (const opponent_kind of ['smarter_horse', 'human', 'unknown']) {
        const event = buildCompetitiveJourneyEvent('pvp', 'play', { source: 'pvp', state: 'playing', opponent_kind });
        assert.deepEqual(horseIdentityIn(event), []);
        assert.equal('opponent_kind' in event.properties, false);
    }
});

test('the post-answer community split never separates people from horses', () => {
    const split = buildPostAnswerCommunitySplit({
        total_answers: 100, correct_pct: 60, human_answers: 42, human_correct_pct: 50, option_pcts: [10, 60, 20, 10],
    }, [0, 1, 2, 3], { optionCount: 4 });
    assert.deepEqual(horseIdentityIn(split), []);
});

// A Nightly entrant as the database describes it.
const dbEntrant = (horse) => ({
    entrantId: 'ent-1', displayName: 'Clover', participantKind: horse ? 'horse' : 'human', seed: 3,
    state: 'playing', status: 'active', answered: 5, correct: 4, answerTimeMs: 9000, payout: 0, rank: 2,
});

test('every Nightly projection is identical for a horse and a person and never splits the field', () => {
    const tournament = (horse) => ({
        tournamentId: U, name: 'Nightly', state: 'registration', bracketCapacity: 256,
        horseTarget: 100, horsesEntered: horse ? 98 : 0, humansEntered: horse ? 71 : 169,
        humanSeatsRemaining: 85, format: { shotClockSeconds: 20, horsesDisclosed: true },
        viewer: { entered: false },
    });
    // The split between kinds differs; the browser only ever sees the total.
    assertBlind('schedule', (horse) => projectNightlyDto('schedule', { success: true, instances: [tournament(horse)] }));
    const scheduled = projectNightlyDto('schedule', { success: true, instances: [tournament(true)] });
    assert.equal(scheduled.instances[0].playersEntered, 169);
    assert.equal(scheduled.instances[0].seatsRemaining, 85);
    assertBlind('summary', (horse) => projectNightlyDto('summary', {
        success: true, tournament: tournament(horse),
        field: { entrants: 169, humans: horse ? 71 : 169, horses: horse ? 98 : 0, bracketSize: 256 },
        result: { grossPool: 100, prizePool: 90, humanPrizeTotal: horse ? 10 : 90, horsePrizeTotal: horse ? 80 : 0,
            champion: { displayName: 'Clover', participantKind: horse ? 'horse' : 'human', rank: 1 } },
    }));
    assertBlind('field', (horse) => projectNightlyDto('field', { success: true, items: [dbEntrant(horse)] }));
    assertBlind('bracket', (horse) => projectNightlyDto('bracket', { success: true, items: [{ matchupId: M, seats: [dbEntrant(horse)] }] }));
    assertBlind('match', (horse) => projectNightlyDto('match', { success: true, matchup: { matchupId: M, seats: [dbEntrant(horse)] } }));
    assertBlind('my-run', (horse) => projectNightlyDto('my-run', {
        success: true, entered: true, entrant: dbEntrant(false),
        current: { roundNumber: 1, matchupId: M, phase: 'playing', seat: dbEntrant(false), opponent: dbEntrant(horse) },
        history: [{ roundNumber: 1, matchupId: M, result: 'won', mine: dbEntrant(false), opponent: dbEntrant(horse) }],
    }));
    assertBlind('results', (horse) => projectNightlyDto('results', { success: true, items: [dbEntrant(horse)] }));
});

test('Nightly client models name every entrant alike and carry no horse flag', () => {
    const projectedSeat = (horse) => projectNightlyDto('match', { success: true, matchup: { seats: [dbEntrant(horse)] } }).matchup.seats[0];
    const spectator = (horse) => ({
        tournament: { tournamentId: U, state: 'live', format: { rounds: 1 }, currentRound: 1 },
        summary: { field: { rounds: 1 }, currentRound: 1 },
        featuredMatchups: [{ matchupId: M, roundNumber: 1, slot: 0, status: 'live',
            seats: [{ ...projectedSeat(false), entrantId: 'ent-me' }, projectedSeat(horse)] }],
    });
    assertBlind('extractSpectatorFollowTargets', (horse) => extractSpectatorFollowTargets(spectator(horse)));
    assertBlind('resolveFollowedPlayerStatus', (horse) => resolveFollowedPlayerStatus(spectator(horse), 'ent-1'));
    const myRun = (horse) => projectNightlyDto('my-run', {
        success: true, entered: true,
        current: { roundNumber: 1, matchupId: M, phase: 'playing', opponent: dbEntrant(horse) },
        history: [{ roundNumber: 1, matchupId: M, result: 'won', mine: dbEntrant(false), opponent: dbEntrant(horse) }],
    });
    assertBlind('deriveOpponentProgressPulse', (horse) => deriveOpponentProgressPulse({
        myRun: myRun(horse), currentMatch: { matchup: { matchupId: M, seats: [projectedSeat(horse)] } }, session: { questionCount: 10 },
    }));
    assertBlind('buildPostRoundRecap', (horse) => buildPostRoundRecap({ myRun: myRun(horse), summary: { field: { rounds: 3 } } }));
    // One name rule for everyone: a person cannot be told apart by how a name is shown.
    for (const displayName of ['Clover', 'Horse 14', 'House Player', '']) {
        assert.equal(participantLabel({ displayName, participantKind: 'horse' }), participantLabel({ displayName, participantKind: 'human' }));
    }
    assert.equal(formatPlayerCount({ playersEntered: 169 }), '169');
    assert.equal(nightlyEventFacts({ playersEntered: 169 }).enteredLabel, '169 Entered');
    assert.deepEqual(horseIdentityIn(sanitizeNightlySchedule({
        success: true, serverTime: '2026-12-17T00:00:00Z',
        instances: [{ ...projectNightlyDto('schedule', { success: true, instances: [{
            name: 'Nightly', state: 'registration', startsAt: '2026-12-18T02:00:00Z', officialTimezone: 'America/Chicago',
            horsesEntered: 98, humansEntered: 71, horseTarget: 100, humanSeatsRemaining: 85,
        }] }).instances[0] }],
    })), []);
});

test('championship standings and tournament highlights carry no participant kind', () => {
    assertBlind('toPublicStandings', (horse) => toPublicStandings({
        success: true, month: '2026-12', includeHorses: true, settledTournaments: 3,
        items: [{ rank: 1, participantId: U, participantKind: horse ? 'horse' : 'human', displayName: 'Clover', points: 10 }],
    }));
    // Ledger 191: the event status repeats the standings as `qualifiers`; the
    // first live check after row 190 found participantKind there.
    assertBlind('toPublicEventStatus', (horse) => toPublicEventStatus({
        success: true, month: '2026-12', qualifierCutoff: 20, viewerRank: null,
        qualifiers: [{ rank: 1, participantId: U, participantKind: horse ? 'horse' : 'human', displayName: 'Clover', points: 10 }],
        awards: [{ id: U, userId: U, displayName: 'Clover', rank: 1, participantKind: horse ? 'horse' : 'human' }],
        viewerBadges: [], viewer_badges: [],
    }));
    assert.match(read('pages/api/trivia/championship.js'), /const eventStatus = toPublicEventStatus\(rawEventStatus\);/);
    assertBlind('sanitizeFastestDraw', (horse) => sanitizeFastestDraw({
        entrantId: 'ent-1', displayName: 'Clover', participantKind: horse ? 'horse' : 'human', finalRank: 1, avgMsPerCorrect: 900,
    }));
    assertBlind('sanitizeBiggestUpset', (horse) => sanitizeBiggestUpset({
        roundNumber: 2, winnerName: 'Clover', winnerKind: horse ? 'horse' : 'human', winnerSeed: 9,
        loserName: 'Ace', loserKind: horse ? 'human' : 'horse', loserSeed: 1, seedGap: 8,
    }));
});

// Player-facing client code and player API routes. Operator surfaces
// (/admin, /horses, cron) are deliberately not listed: they may identify horses.
const CLIENT_ROOTS = ['src/components/trivia', 'pages/hub/trivia', 'pages/embed/trivia-live'];
const CLIENT_FILES = [
    'src/lib/trivia/competitiveLobbyModel.mjs',
    'src/lib/trivia/opponentLabel.mjs',
    'src/lib/trivia/pvpRivalriesModel.mjs',
    'src/lib/trivia/competitiveJourneyAnalytics.mjs',
    'src/lib/trivia/nightlyScheduleClient.mjs',
    'src/lib/trivia/pvpRunback.mjs',
    'src/lib/trivia/pvpMatchmakingPolicy.mjs',
    'src/lib/trivia/communitySplitRemap.mjs',
    'src/lib/trivia/playerFacingProjections.mjs',
];
const PLAYER_ROUTES = [
    'pages/api/trivia/pvp/rivalries.js',
    'pages/api/trivia/pvp/ratings.js',
    'pages/api/trivia/pvp/season.js',
    'pages/api/trivia/championship.js',
    'pages/api/trivia/challenges.js',
    'pages/api/trivia/daily-leaderboard.js',
    'pages/api/trivia/daily-ghost.js',
    'pages/api/trivia/tournament-highlights.js',
    'pages/api/trivia/og-result-card.js',
    'pages/api/trivia/weekly-quests.js',
];
const FORBIDDEN_IDENTIFIERS = /\b(?:isHorse|is_horse|isHouse|horse_side|horseSide|human_horse|smarter_horse|isPvpHorseOpponent|isHouseOpponent|includeHorses|opponent_kind|participantKind|participant_kind|horsesEntered|humansEntered|humanSeatsRemaining|horseTarget|horsesDisclosed|opponentIsHorse|horseLabel|humanFirst|matchKind|match_kind|winnerKind|loserKind|humanAnswers|humanCorrectPct|horseWaitSeconds|horseEligibleAt|secondsUntilHorseEligible|horseFallbackEnabled)\b/;

const stripComments = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

function walk(rel) {
    const abs = join(ROOT, rel);
    if (statSync(abs).isFile()) return [rel];
    return readdirSync(abs).flatMap((name) => walk(`${rel}/${name}`))
        .filter((file) => /\.(?:m?js|jsx)$/.test(file) && !file.includes('/admin/'));
}

test('no player-facing client file or player route names a horse-identity field', () => {
    const files = [...CLIENT_ROOTS.flatMap(walk), ...CLIENT_FILES, ...PLAYER_ROUTES];
    assert.ok(files.length > 40, `scanned ${files.length} files`);
    const offenders = [];
    for (const rel of files) {
        stripComments(read(rel)).split('\n').forEach((line, index) => {
            if (FORBIDDEN_IDENTIFIERS.test(line)) offenders.push(`${rel}:${index + 1}: ${line.trim().slice(0, 140)}`);
        });
    }
    assert.deepEqual(offenders, []);
});

test('leaderboards always rank everyone: no people-only view exists to diff against', () => {
    for (const rel of ['pages/api/trivia/pvp/ratings.js', 'pages/api/trivia/championship.js']) {
        const code = stripComments(read(rel));
        assert.match(code, /p_include_horses: true,/, rel);
        assert.doesNotMatch(code, /req\.query\?\.includeHorses|p_include_horses: (?!true)/, rel);
    }
    const nightly = read('src/lib/trivia/nightlyTournamentPolicy.mjs');
    assert.doesNotMatch(nightly, /\['human', 'horse'\]\.includes\(input\.kind\)/, 'no browser kind filter on field or results');
    assert.match(nightly, /p_kind: null/);
});

test('the PvP tables grant no browser role their match kind', () => {
    const sql = read('supabase/migrations/20261218031557_trivia_players_are_never_labelled_in_the_browser.sql');
    assert.match(sql, /REVOKE SELECT \(match_kind\) ON public\.trivia_pvp_matches FROM authenticated;/);
    assert.match(sql, /REVOKE SELECT \(match_kind\) ON public\.trivia_pvp_queue FROM authenticated;/);
    assert.match(sql, /md5\(pg_get_functiondef\('public\.trivia_tournament_highlights_v2\(uuid\)'::regprocedure\)\)/);
    const quests = read('supabase/migrations/20261218031815_trivia_weekly_pvp_quest_counts_every_opponent.sql');
    const body = quests.slice(quests.indexOf('CREATE OR REPLACE FUNCTION'), quests.indexOf('$function$;'));
    assert.doesNotMatch(body.toLowerCase(), /human|horse|match_kind|participant_kind/, 'every PvP win counts, and no quest names a kind');
});

test('a horse answers a rematch the way a person does: later, and never with an instant refusal (ledger 193)', () => {
    // The newest definition of trivia_pvp_runback_v1 is the one that ships.
    const dir = join(ROOT, 'supabase/migrations');
    const defining = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
        .filter((f) => /CREATE OR REPLACE FUNCTION public\.trivia_pvp_runback_v1\(/.test(readFileSync(join(dir, f), 'utf8')));
    const latest = defining.at(-1);
    assert.equal(latest, '20261218142100_trivia_pvp_runback_horse_answers_like_a_person.sql');
    const sql = read(`supabase/migrations/${latest}`);
    const body = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.trivia_pvp_runback_v1('), sql.indexOf('$function$;', sql.indexOf('CREATE OR REPLACE FUNCTION public.trivia_pvp_runback_v1(')));
    assert.doesNotMatch(body, /IF automatic OR r\.offered_by/, 'confirming never pairs a horse at once');
    assert.match(body, /IF NOT automatic AND r\.offered_by<>p_user_id THEN/);
    assert.match(body, /THEN willing := false; END IF;/, 'a rematch the horse will not play is one it never answers');
    assert.match(body, /paired := public\.trivia_pvp__pair_runback\(r,true\);/, 'the answer pairs through the same pairing');
    assert.match(sql, /md5\(pg_get_functiondef\('public\.trivia_pvp_runback_v1\(uuid,uuid,text,text,integer,text,boolean\)'::regprocedure\)\)\s*<> '033fa6842d1bcbb3ccd6cc4769eec84a'/);
    const table = read('supabase/migrations/20261218142000_trivia_pvp_runback_horse_answers.sql');
    assert.match(table, /REVOKE ALL ON public\.trivia_pvp_runback_horse_answers FROM PUBLIC, anon, authenticated, service_role;/);
    assert.match(table, /ENABLE ROW LEVEL SECURITY/);
    // The rematch screen reads a pending invitation on one rhythm for everyone.
    assert.equal(RUNBACK_PENDING_POLL_MS, 5000);
    assert.equal(runbackPendingPollMs(300000), 5000);
    assert.equal(runbackPendingPollMs(2000), 2250);
    assert.equal(runbackPendingPollMs(-5000), 1000);
    const screen = read('src/components/trivia/pvp/PvpRunback.jsx');
    assert.match(screen, /window\.setTimeout\(read,runbackPendingPollMs\(expiry\)\)/);
    // The replica qualification runs the migration on the shipped body.
    assert.match(read('scripts/trivia/pvp-runback-replica/run.sh'), /runback-horse\.sql/);
});
