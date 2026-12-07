/**
 * Wave 1 Trivia Forensic Sweep & Hardening Guards (2026-12-01).
 *
 * One regression gate per root-caused defect fixed in Wave 1:
 *   N1  - nightlyTournamentApiHandler stops broadcast storm on view/open/question/mid-round answer
 *   N3  - Results tab refreshes after settlement + Refresh Results CTA + Field refreshes on enter
 *   N4  - Shot-clock auto-timeout never overwrites an unresolved failed answer or reuses its nonce
 *   N5  - Bracket Viewport renders 1-based Match numbers (never Match 0)
 *   N6  - Changing Field Player Type triggers loadField(0) with the new kind; no per-keystroke storm
 *   N7  - Cashing non-champion ITM finishers render 'paid' (not red 'eliminated')
 *   N8  - NightlyReminderButton clears stale status and styles errors red (never green); settled/cancelled
 *         hides reminders; /api/trivia/nightly-reminder enforces release gate, scoped limit, and auth try/catch
 *   N9  - NightlySpectatorBanner labels 'held' and 'settling' accurately (not "Live")
 *   N10 - Full ?tab= deep-link support, asPath redirect preservation, deduped loadReceipt,
 *         first_nightly_free_not_eligible refresh action, Return To Current Nightly from history receipt
 *   P1  - pvpDecisionSummary replaces raw DB enum ("win" under "Defeat") with Title-Case copy
 *   P4  - FriendChallengePanel re-fetches on signedIn hydration, clears incoming without code,
 *         forwards challengedUserId on rematch, clears rematchDraft on create, maps create errors
 *   P5  - handleRematch consumes fresh quote returned by handlePlayAgain()
 *   P6  - /api/trivia/challenges & /api/trivia/pvp/ratings enforce isTriviaPvpReleased gate
 *   P8  - PvP matchActive covers all active states (searching/dealing/playing/waiting/settling)
 *   P9  - PvP matchSeconds === 0 displays expiry notice and triggers one-shot status sync
 *   P10 - PvP clears answerTransitionRef on reset/play-again/result and guards loadMatchSession staleness
 *   P11 - /api/trivia/pvp/ratings computes exact viewer rank on ?limit=1; PvpEloHeaderBadge renders #Rank
 *   P12 - formatPvpTimestamp formats settledAt and endedAt cleanly (never raw ISO)
 *   H9  - session-start awaits recordQuestionsSeen before flushing V3 and PvP serverless responses
 *   H10/M14 - generate-trivia records Phase V catch errors into summary.refill, checks refill errors
 *             in refillOk, and measures Phase D AUDIT_BUDGET_MS from Phase D start
 *   M13 - trivia-pool-guard awaits runPhase3Health before finalizing top-level healthy
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { loadSurface } from './social-poker-card-harness.mjs';
import * as nightlyPolicy from '../src/lib/trivia/nightlyTournamentPolicy.mjs';
import {
    resolveTournamentTabParam,
    tournamentEntryDialogAction,
    tournamentViewState,
} from '../src/components/trivia/tournaments/tournamentModel.mjs';
import {
    formatPvpTimestamp,
    pvpDecisionSummary,
} from '../src/components/trivia/pvp/pvpModel.mjs';
import { friendChallengeCreateError } from '../src/components/trivia/friendChallengeCopy.mjs';

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

function mockRes() {
    return {
        statusCode: 200,
        body: null,
        headers: {},
        setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
    };
}

test('N1: nightlyTournamentApiHandler only broadcasts on enter, finish, or terminal seat/matchup/tournament transitions', async () => {
    const broadcasts = [];
    const { module } = loadSurface('src/lib/trivia/nightlyTournamentApiHandler.js', {
        mocks: {
            '../serverAuth': { getServerUserWithFallback: async () => ({ user: { id: '22222222-2222-4222-8222-222222222222' } }) },
            '../apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
            '../apiErrorHandler': { reportApiError: () => {} },
            './tournamentReleaseControl.mjs': {
                areTriviaTournamentsReleased: () => true,
                rejectUnavailableTriviaTournament: () => {},
            },
            './nightlyTournamentPolicy.mjs': nightlyPolicy,
            './realtimeBroadcast.mjs': {
                emitTriviaRealtimeBroadcast: async (msg) => { broadcasts.push(msg); return { ok: true }; },
            },
        },
    });

    const tournamentId = '11111111-1111-4111-8111-111111111111';
    const questionId = '33333333-3333-4333-8333-333333333333';
    const sb = (data) => ({ rpc: async () => ({ data, error: null }) });

    // Read-only view, open, question, and mid-round answer must emit ZERO broadcasts.
    for (const [body, rpcData] of [
        [{ tournamentId, action: 'view' }, { success: true, session: { status: 'open', questions: [] } }],
        [{ tournamentId, action: 'open' }, { success: true, session: { status: 'open', questions: [] } }],
        [{ tournamentId, action: 'question', position: 1 }, { success: true, question: { id: questionId, position: 1, options: ['A', 'B'] } }],
        [{ tournamentId, action: 'answer', questionId, displayIndex: 0 }, { success: true, seat_finished: false }],
    ]) {
        const res = mockRes();
        await module.runNightlyAction('play', { method: 'POST', body, query: {}, headers: {} }, res, sb(rpcData));
        assert.equal(res.statusCode, 200, `play(${body.action}) succeeds`);
    }
    assert.equal(broadcasts.length, 0, 'view, open, question, and mid-round answer must never trigger broadcasts');

    // Finishing a seat via final answer, explicit finish, and enter MUST broadcast.
    for (const [action, body, rpcData, expectedEvent] of [
        ['play', { tournamentId, action: 'answer', questionId, displayIndex: 1 }, { success: true, seat_finished: true }, 'round_update'],
        ['play', { tournamentId, action: 'finish' }, { success: true, seat_finished: true }, 'round_update'],
        ['enter', { tournamentId }, { success: true, tournament: { id: tournamentId, state: 'registration' } }, 'tournament_update'],
    ]) {
        const before = broadcasts.length;
        const res = mockRes();
        await module.runNightlyAction(action, { method: 'POST', body, query: {}, headers: {} }, res, sb(rpcData));
        assert.equal(res.statusCode, 200);
        assert.equal(broadcasts.length, before + 1, `${action}(${body.action || ''}) emits 1 broadcast`);
        assert.equal(broadcasts[broadcasts.length - 1].event, expectedEvent);
    }
});

test('N3, N4, N5, N6, N7, N9, N10: Nightly model, sections, spectator banner, and tournaments page wiring', () => {
    // N7: Cashing non-champion ITM finisher shows 'paid', non-cashing stays 'eliminated'.
    const settledTournament = { tournamentId: 't1', state: 'settled' };
    assert.equal(
        tournamentViewState({
            tournament: settledTournament,
            myRun: { entrant: { status: 'eliminated' } },
            receipt: { payout: { amount: 2500 } },
        }),
        'paid',
    );
    assert.equal(
        tournamentViewState({
            tournament: settledTournament,
            myRun: { entrant: { status: 'eliminated' } },
            receipt: { payout: { amount: 0 } },
        }),
        'eliminated',
    );
    assert.equal(
        tournamentViewState({
            tournament: settledTournament,
            myRun: { entrant: { status: 'eliminated' } },
            receipt: null,
        }),
        'eliminated',
    );

    // N10: Deep-link ?tab= resolver accepts all valid TOURNAMENT_TABS IDs and rejects unknown values.
    for (const valid of ['run', 'bracket', 'field', 'results', 'championship', 'challenges', 'club-nights', 'receipt', 'history']) {
        assert.equal(resolveTournamentTabParam(valid), valid);
        assert.equal(resolveTournamentTabParam(`  ${valid.toUpperCase()}  `), valid);
    }
    assert.equal(resolveTournamentTabParam('invalid-tab'), null);
    assert.equal(resolveTournamentTabParam(''), null);

    // N10: first_nightly_free_not_eligible offers 'refresh' while participant_already_entered stays 'close'.
    assert.equal(tournamentEntryDialogAction('first_nightly_free_not_eligible'), 'refresh');
    assert.equal(tournamentEntryDialogAction('participant_already_entered'), 'close');

    // N5, N3, N8 in TournamentSections.jsx
    const sections = read('src/components/trivia/tournaments/TournamentSections.jsx');
    assert.match(sections, /Number\.isFinite\(Number\(matchup\.slot\)\) \? Number\(matchup\.slot\) \+ 1 : 1/, 'N5: bracket slot is 1-based');
    assert.match(sections, /label: 'Refresh Results'/, 'N3: Results Not Final provides Refresh Results action');
    assert.match(sections, /const showReminders = !\['settled', 'cancelled'\]\.includes\(tournament\.state\);/, 'N8: reminders hidden on settled/cancelled');
    assert.match(sections, /label="Return To Current Nightly"/, 'N10: historical receipt has Return To Current Nightly');

    // N9 in NightlySpectatorBanner.jsx
    const spectator = read('src/components/trivia/NightlySpectatorBanner.jsx');
    assert.match(spectator, /tournament\.state === 'held'[\s\S]{0,80}'Field Locked - Starting Soon'/);
    assert.match(spectator, /tournament\.state === 'settling'[\s\S]{0,80}'Finalizing Results'/);

    // N3, N4, N6, N10 in pages/hub/trivia/tournaments.js
    const page = read('pages/hub/trivia/tournaments.js');
    assert.match(page, /resolveTournamentTabParam\(tabParam\)/, 'N10: supports all TOURNAMENT_TABS in ?tab=');
    assert.match(page, /if \(selectedAnswer !== null \|\| Boolean\(playError\)\) \{[\s\S]{0,100}void refreshSession\(\);/, 'N4: shot-clock timeout guards unresolved failed answer');
    assert.match(page, /void loadField\(0, undefined, \{ kind: nextKind \}\);/, 'N6: Player Type select immediately reloads field');
    assert.match(page, /resultsSettledReloadedForIdRef\.current !== tournamentId|resultsSettledReloadedForIdRef\.current === tournamentId/, 'N3: settled transition refreshes Results tab');
    assert.match(page, /entryDialogAction === 'refresh'[\s\S]{0,120}Refresh Entry Terms/, 'N10: refresh dialog action wired');
});

test('N8: NightlyReminderButton clears stale status, styles errors red, and nightly-reminder API enforces release gate', async () => {
    const btn = read('src/components/trivia/NightlyReminderButton.jsx');
    assert.match(btn, /const \[statusIsError, setStatusIsError\] = useState\(false\);/);
    assert.match(btn, /statusIsError \? 'tc-ink--red' :/);
    assert.match(btn, /role=\{statusIsError \? 'alert' : 'status'\}/);

    const api = read('pages/api/trivia/nightly-reminder.js');
    assert.match(api, /areTriviaTournamentsReleased\(process\.env\)/);
    assert.match(api, /rejectUnavailableTriviaTournament\(res\)/);
    assert.match(api, /scope: 'trivia-nightly-reminder'/);

    const { module } = loadSurface('pages/api/trivia/nightly-reminder.js', {
        mocks: {
            '../../../src/lib/supabaseServerClient': { createClient: () => ({}) },
            '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
            '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
            '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: null }) },
            '../../../src/lib/trivia/tournamentReleaseControl.mjs': {
                areTriviaTournamentsReleased: () => false,
                rejectUnavailableTriviaTournament: (res) => res.status(503).json({ success: false, error: 'tournaments_temporarily_unavailable' }),
            },
        },
    });
    const res = mockRes();
    await module.default({ method: 'GET', headers: {}, query: {} }, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.error, 'tournaments_temporarily_unavailable');
});

test('P1 & P12: pvpDecisionSummary never exposes raw DB enum and formatPvpTimestamp formats ISO timestamps cleanly', () => {
    assert.equal(pvpDecisionSummary({ outcome: 'loss', decision: 'win', forfeit: false }), 'Your Opponent Finished Ahead On The Server Scorecard.');
    assert.equal(pvpDecisionSummary({ outcome: 'win', decision: 'win', forfeit: false }), 'You Outscored Your Opponent. The Server Awarded The Pot.');
    assert.equal(pvpDecisionSummary({ outcome: 'win', decision: 'forfeit', forfeit: true }), 'Opponent Forfeited Before Finishing. The Server Awarded The Match.');
    assert.equal(pvpDecisionSummary({ outcome: 'loss', decision: 'forfeit', forfeit: true }), 'Match Closed By Forfeit After The Server Deadline.');
    assert.equal(pvpDecisionSummary({ outcome: 'tie', decision: 'tie', forfeit: false }), 'Scores Tied On The Server Scorecard. Both Stakes Were Refunded.');
    assert.equal(pvpDecisionSummary({ outcome: 'refund', decision: 'refund', forfeit: false }), 'Match Closed Without A Result. Your Stake Was Refunded.');
    assert.equal(pvpDecisionSummary({ outcome: 'void', decision: 'void', forfeit: false }), 'This Match Was Voided By The Server. Your Stake Was Returned.');

    const formatted = formatPvpTimestamp('2026-12-01T20:15:00.000Z');
    assert.notEqual(formatted, '2026-12-01T20:15:00.000Z');
    assert.notEqual(formatted, 'Unavailable');
    assert.equal(formatPvpTimestamp(''), 'Unavailable');
    assert.equal(formatPvpTimestamp('not-a-date'), 'Unavailable');
    assert.equal(formatPvpTimestamp(null), 'Unavailable');
});

test('P4, P5, P8, P9, P10, P11: PvP experience, FriendChallengePanel, and ratings rank hardening', () => {
    // P4: friendChallengeCreateError maps real server refusals and offers Diamond Store when challenger is short.
    assert.equal(friendChallengeCreateError('challenger_insufficient_diamonds').offerDiamondStore, true);
    assert.equal(friendChallengeCreateError('too_many_open_challenges').offerDiamondStore, false);
    assert.match(friendChallengeCreateError('pvp_joins_paused').message, /Paused/i);

    const panel = read('src/components/trivia/FriendChallengePanel.jsx');
    assert.match(panel, /const CHALLENGE_CODE_RE = \/\^\[A-Z0-9\]\{6,16\}\$\/;/);
    assert.match(panel, /\[codeFromQuery, loadIncoming, signedIn\]/, 'P4: reloads incoming challenge on signedIn hydration');
    assert.match(panel, /if \(!codeFromQuery\) \{[\s\S]{0,60}setIncoming\(null\);/, 'P4: clears incoming when code removed');
    assert.match(panel, /challengedUserId/, 'P4: forwards targeted challengedUserId on rematch');
    assert.match(panel, /onClearRematchDraft\(\);/, 'P4: clears rematchDraft after create');
    assert.match(panel, /friendChallengeCreateError\(/, 'P4: maps create errors honestly');

    const exp = read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx');
    assert.match(exp, /pvpDecisionSummary\(result\)/, 'P1: uses pvpDecisionSummary');
    assert.match(exp, /formatPvpTimestamp\(result\?\.settledAt\)/, 'P12: formats settledAt');
    assert.match(exp, /formatPvpTimestamp\(dto\.ticket\?\.endedAt\)/, 'P12: formats endedAt');
    assert.match(exp, /const isActive = !showLobby && isActivePvpState\(dto\?\.state \|\| ''\);/, 'P8: matchActive covers all active PvP states');
    assert.match(exp, /Time Expired - Confirming Final Score From Server\./, 'P9: matchSeconds === 0 shows expiry banner');
    assert.match(exp, /deadlineSyncMatchRef\.current = dto\.match\.id/, 'P9: triggers one-shot status sync at 0:00');
    assert.match(exp, /freshQuote = await handlePlayAgain\(\);[\s\S]{0,180}const activeQuote = isAuthoritativePvpQuote\(freshQuote\) \? freshQuote : quote;/, 'P5: handleRematch uses fresh quote');
    assert.match(exp, /if \(currentDto\?\.match\?\.id !== match\.id \|\| !ACTIVE_SESSION_STATES\.has\(currentDto\?\.state \|\| ''\)\)/, 'P10: loadMatchSession guards staleness');

    const pvpPage = read('pages/hub/trivia/pvp.js');
    assert.match(pvpPage, /Rank #\{formatExactCount\(rating\.rank\)\}/, 'P11: PvpEloHeaderBadge displays viewer rank');
});

test('P6 & P11: /api/trivia/challenges and /api/trivia/pvp/ratings enforce isTriviaPvpReleased gate and compute viewer rank', async () => {
    const challengesSrc = read('pages/api/trivia/challenges.js');
    assert.match(challengesSrc, /isTriviaPvpReleased\(process\.env\)/);
    assert.match(challengesSrc, /rejectUnavailableTriviaPvp\(res\)/);
    assert.match(challengesSrc, /scope: 'trivia-challenges'/);

    const ratingsSrc = read('pages/api/trivia/pvp/ratings.js');
    assert.match(ratingsSrc, /isTriviaPvpReleased\(process\.env\)/);
    assert.match(ratingsSrc, /rejectUnavailableTriviaPvp\(res\)/);
    assert.match(ratingsSrc, /\.gt\('elo', ownElo\)/, 'P11: computes exact rank when viewer is outside sliced limit');

    for (const [routePath, relPrefix] of [
        ['pages/api/trivia/challenges.js', '../../../src/lib'],
        ['pages/api/trivia/pvp/ratings.js', '../../../../src/lib'],
    ]) {
        const { module } = loadSurface(routePath, {
            mocks: {
                [`${relPrefix}/supabaseServerClient`]: { createClient: () => ({}) },
                [`${relPrefix}/apiRateLimit`]: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
                [`${relPrefix}/apiErrorHandler`]: { reportApiError: () => {} },
                [`${relPrefix}/serverAuth`]: { getServerUserWithFallback: async () => ({ user: null }) },
                [`${relPrefix}/trivia/realtimeBroadcast.mjs`]: { emitTriviaRealtimeBroadcasts: async () => {} },
                [`${relPrefix}/trivia/integrityAndElo.mjs`]: {
                    DEFAULT_PVP_ELO: 1200,
                    DEFAULT_PVP_TIER: 'Bronze',
                    eloTierForRating: () => 'Bronze',
                    sanitizeDisplayName: () => 'Player',
                },
                [`${relPrefix}/trivia/pvpReleaseControl.mjs`]: {
                    isTriviaPvpReleased: () => false,
                    rejectUnavailableTriviaPvp: (res) => res.status(503).json({ success: false, error: 'pvp_temporarily_unavailable' }),
                },
            },
        });
        const res = mockRes();
        await module.default({ method: 'GET', headers: {}, query: {} }, res);
        assert.equal(res.statusCode, 503, `${routePath} returns 503 when PvP is not released`);
        assert.equal(res.body.error, 'pvp_temporarily_unavailable');
    }
});

test('H9, H10, M13, M14: session-start awaits history writes, generate-trivia reports refill errors and protects Phase D budget, pool-guard folds phase3 health', () => {
    const startSrc = read('pages/api/trivia/session-start.js');
    const calls = [...startSrc.matchAll(/recordQuestionsSeen\(/g)];
    assert.equal(calls.length, 3, 'all 3 session-start paths call recordQuestionsSeen');
    const awaited = [...startSrc.matchAll(/await recordQuestionsSeen\(/g)];
    assert.equal(awaited.length, 3, 'H9: all 3 session-start paths await recordQuestionsSeen before flushing serverless response');

    const genSrc = read('pages/api/cron/generate-trivia.js');
    assert.match(genSrc, /summary\.refill = \{ error: msg \};/, 'H10: Phase V catch records error into summary.refill');
    assert.match(genSrc, /const refillErrorCount = Array\.isArray\(summary\.refill\?\.errors\) \? summary\.refill\.errors\.length : 0;/, 'H10: refillOk checks summary.refill.errors');
    assert.match(genSrc, /const refillReviewErrors = Number\(summary\.refill\?\.reviewed\?\.errors \|\| 0\);/, 'H10: refillOk checks summary.refill.reviewed.errors');
    assert.match(genSrc, /const auditStarted = Date\.now\(\);[\s\S]{0,200}auditStarted \+ AUDIT_BUDGET_MS/, 'M14: Phase D measures AUDIT_BUDGET_MS from Phase D start');

    const guardSrc = read('pages/api/cron/trivia-pool-guard.js');
    assert.match(guardSrc, /const phase3 = await runPhase3Health\(supabase\);[\s\S]{0,900}const healthy = poolHealthy && phase3Healthy && stepsHealthy;/, 'M13: trivia-pool-guard folds phase3 health into top-level healthy');
});
