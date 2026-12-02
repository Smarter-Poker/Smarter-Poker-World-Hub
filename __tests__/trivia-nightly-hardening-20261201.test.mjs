// Trivia sweep hardening guards (2026-12-01, continuation pass):
//
// 1. Trivia Lobby home page (/hub/trivia) preserves server-published
//    projectedPrizePool, projectedEntrants, prizePoolBasis and viewer
//    firstNightlyFree/freeEntry while keeping all private identifiers dropped,
//    so the lobby never shows "Prize Pool: 0 Diamonds" all day.
// 2. Time-bounded Trivia Web Pushes (trivia_nightly_reminder, trivia_round_open,
//    trivia_nightly_invite) carry exact expiry TTLs instead of falling back to
//    the 24-hour sendWebPush default.
// 3. NightlyReminderButton receives `entered` from pages/hub/trivia/tournaments.js
//    and immediately treats entered players as armed so Enable Device Push Alerts
//    surfaces before the 7:57 PM CT dispatch job inserts the reminder row.
// 4. Daily question cron (pages/api/cron/generate-trivia.js) checks v3 Daily
//    roster servability (solo.daily/roster@1) instead of tagging the retired
//    daily_date column twice, and computes summary.ok from Phase V refill health
//    and v3 Daily servability.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
    formatLobbyHorseMetric,
    getLobbyPrizePoolDisplay,
    sanitizeNightlySchedule,
} from '../src/lib/trivia/competitiveLobbyModel.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const OPEN_NIGHTLY = {
    tournamentId: '3574d0f0-67f6-4cd6-8074-c2b46655670a',
    name: 'Tonight at 8 - Trivia Nightly Dec 1, 2026',
    officialTimezone: 'America/Chicago',
    localDate: '2026-12-01',
    localStartTime: '20:00',
    startsAt: '2026-12-02T02:00:00.000Z',
    registrationOpensAt: '2026-12-01T02:00:00.000Z',
    registrationClosesAt: '2026-12-02T02:00:00.000Z',
    state: 'registration',
    entryFee: 100,
    rakePerEntry: 10,
    bracketCapacity: 256,
    horseTarget: 112,
    horsesEntered: 0,
    humansEntered: 0,
    humanSeatsRemaining: 144,
    estimatedPrizePool: 0,
    projectedEntrants: 256,
    projectedPrizePool: 23040,
    prizePoolBasis: 'projected',
    viewer: {
        entered: false,
        entrantId: '22222222-2222-4222-8222-222222222222',
        entryReference: 'private-entry-ref',
        entryState: null,
        freeEntry: false,
        firstNightlyFree: true,
    },
};

test('lobby schedule allowlist forwards projected prize pool and firstNightlyFree while dropping private IDs', () => {
    const projected = sanitizeNightlySchedule({
        success: true,
        serverTime: '2026-12-02T00:28:00.000Z',
        instances: [OPEN_NIGHTLY],
    });
    assert.equal(projected.instances.length, 1);
    const inst = projected.instances[0];
    assert.equal(inst.projectedPrizePool, 23040);
    assert.equal(inst.projectedEntrants, 256);
    assert.equal(inst.prizePoolBasis, 'projected');
    assert.equal(inst.viewer.firstNightlyFree, true);
    assert.equal(inst.viewer.freeEntry, false);

    // Private identifiers must remain stripped on the lobby surface.
    const rawText = JSON.stringify(projected);
    assert.doesNotMatch(rawText, /tournamentId|entrantId|entryReference|private-entry-ref/);

    // Before lock, the lobby shows Projected Prize Pool (23,040) and horse target (0 / 112 Target).
    assert.deepEqual(getLobbyPrizePoolDisplay(inst), {
        label: 'Projected Prize Pool',
        amount: 23040,
        isProjected: true,
    });
    assert.equal(formatLobbyHorseMetric(inst), '0 / 112 Target');

    // After lock, only the actual prize pool and entered horse count are shown.
    const live = { ...inst, state: 'live', horsesEntered: 256, estimatedPrizePool: 23040, prizePoolBasis: 'actual' };
    assert.deepEqual(getLobbyPrizePoolDisplay(live), {
        label: 'Prize Pool',
        amount: 23040,
        isProjected: false,
    });
    assert.equal(formatLobbyHorseMetric(live), '256');

    // CompetitiveLobbyBriefing consumes both helpers and renders First Nightly Free.
    const briefing = read('src/components/trivia/competitive/CompetitiveLobbyBriefing.jsx');
    assert.match(briefing, /getLobbyPrizePoolDisplay\(featuredTournament\)/);
    assert.match(briefing, /formatLobbyHorseMetric\(featuredTournament\)/);
    assert.match(briefing, /Free \(First Nightly\)/);
    assert.match(briefing, /Your First Nightly Is Free\./);
});

test('time-bounded Trivia Web Pushes expire with their event window, never defaulting to 24h', () => {
    const dispatchSrc = read('pages/api/cron/push-dispatch.js');
    assert.match(dispatchSrc, /trivia_nightly_reminder:\s*8 \* 60/);
    assert.match(dispatchSrc, /trivia_round_open:\s*5 \* 60/);
    assert.match(dispatchSrc, /trivia_nightly_invite:\s*30 \* 60/);
    assert.match(dispatchSrc, /trivia_round_open:\s*'live trivia rounds'/);
    assert.match(dispatchSrc, /trivia_nightly_invite:\s*'nightly trivia invites'/);
    assert.match(dispatchSrc, /const ttl = resolveEventTtlSeconds\(row\);/);

    // Execute the exact EVENT_TTL_SECONDS + resolveEventTtlSeconds definitions from push-dispatch.js.
    const ttlBlockMatch = dispatchSrc.match(/const EVENT_TTL_SECONDS = \{[\s\S]*?\n\};\s*\n\s*function resolveEventTtlSeconds\(row\) \{[\s\S]*?\n\}/);
    assert.ok(ttlBlockMatch, 'push-dispatch.js must define EVENT_TTL_SECONDS and resolveEventTtlSeconds');
    const resolveEventTtlSeconds = new Function(`${ttlBlockMatch[0]}; return resolveEventTtlSeconds;`)();

    // 7:57 PM CT reminder: 3 min before start + 5 min Round 1 window = 8 min.
    assert.equal(resolveEventTtlSeconds({ event: 'trivia_nightly_reminder' }), 8 * 60);
    // Live round push: 5-minute round window.
    assert.equal(resolveEventTtlSeconds({ event: 'trivia_round_open' }), 5 * 60);
    // 7:30 PM CT 30-min call: 30 minutes.
    assert.equal(
        resolveEventTtlSeconds({
            event: 'trivia_nightly_invite',
            tag: 'trivia_nightly_invite:final_30:3574d0f0-67f6-4cd6-8074-c2b46655670a',
        }),
        30 * 60,
    );
    // Noon invite: 8 hours (expires at 8:00 PM CT).
    assert.equal(
        resolveEventTtlSeconds({
            event: 'trivia_nightly_invite',
            tag: 'trivia_nightly_invite:noon:3574d0f0-67f6-4cd6-8074-c2b46655670a',
        }),
        8 * 60 * 60,
    );
});

test('NightlyReminderButton immediately arms on tournament entry and exposes Enable Device Push Alerts', () => {
    const page = read('pages/hub/trivia/tournaments.js');
    const button = read('src/components/trivia/NightlyReminderButton.jsx');

    assert.match(page, /<NightlyReminderButton[\s\S]*?entered=\{Boolean\(myRun\?\.entered \|\| tournament\?\.viewer\?\.entered\)\}/);
    assert.match(button, /entered\s*=\s*false/);
    assert.match(button, /const effectiveOptedIn = Boolean\(entered \|\| optedIn\);/);
    assert.match(button, /const showDevicePushCta = signedIn\s*&& effectiveOptedIn/);
    assert.match(button, /Entered Players Automatically Receive The 7:57 PM CT And Live Round Alerts\./);
});

test('generate-trivia checks v3 Daily servability once, does not rewrite daily_date on scheduled runs, and scores ok honestly', () => {
    const cron = read('pages/api/cron/generate-trivia.js');
    const handler = cron.slice(cron.indexOf('async function handler'));

    assert.match(cron, /import \{ CATEGORY_DAILY_DEMAND, checkV3DailyRoster \} from '\.\/trivia-pool-guard';/);
    assert.match(handler, /const legacyRosterRequested = req\.query\.legacyRoster === '1' \|\| req\.query\.rosterOnly === '1';/);
    assert.match(handler, /summary\.v3Daily = await checkV3DailyRoster\(supabase, todayCST\);/);
    assert.match(handler, /if \(legacyRosterRequested\) \{/);
    assert.equal(
        (handler.match(/await tagRosterForDay\(/g) || []).length,
        1,
        'legacy tagRosterForDay must appear at most once (gated behind legacyRosterRequested)',
    );
    assert.equal(
        (handler.match(/await buildDepthReport\(/g) || []).length,
        1,
        'buildDepthReport runs once per cron invocation',
    );
    assert.match(handler, /const refillOk = !summary\.refill\s*\|\|\s*\(!summary\.refill\.error && refillErrorCount === 0 && refillReviewErrors === 0\);/);
    assert.match(handler, /const v3DailyOk = summary\.v3Daily \? summary\.v3Daily\.servable === true : true;/);
    assert.match(handler, /summary\.ok = refillOk && v3DailyOk && legacyRosterShortfall === 0;/);
});
