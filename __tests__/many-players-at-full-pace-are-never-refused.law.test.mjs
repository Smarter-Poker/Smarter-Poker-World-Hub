// LAW (2026-12-21, LOAD-MODEL-MANY-PLAYERS-1): a request cap is proven with a
// room full of players, never with one.
//
// What happened: every request-cap fix of 2026-12-20 and 2026-12-21 was proven
// by driving ONE simulated player against the limiter. A calculation by hand
// with many players then found a real flaw (every signed-in player behind one
// network address drew on one address allowance), which no test could see.
//
// The rule now. For every budget file in the repository this test drives the
// REAL limiter (src/lib/apiRateLimit.js, and the poker shim over it) with a
// simulated clock:
//   (a) 200 signed-in players behind ONE network address, each at the page's
//       designed worst-case pace for five minutes: nobody is refused;
//   (b) the same 200 players, each behind their own address: nobody is refused;
//   (c) on routes signed-out people use, as many signed-out people behind one
//       address as the budget file says it supports: nobody is refused, and
//       one more person IS refused (so the number cannot shrink or be
//       overstated without this test changing);
//   (d) one player at three times the designed pace IS refused (for a cap
//       sized for a stated room, the room at three times the pace).
//
// A route signed-out people use at a designed pace states a room
// (src/lib/requestPace/sharedAddressRoom.mjs) and applies its cap through
// countedCaller(): a proven account is counted by account at one person's
// cap, anyone else by address at (one person's cap) x (room). Its row names
// that room cap as `signedOut.cap`, and (c) and (d) drive both sides.
//
// Every pace is built from the budget files' own exports. Two shapes only:
//   every(gapMs)        a timer or a pacing gap: calls exactly gapMs apart. A
//                       limiter window is closed at both ends and starts on a
//                       request, so it can hold floor(window / gap) + 1 calls.
//   upTo(n)             an allowance of n calls a window: calls spaced so that
//                       the (n + 1)th is more than one window after the first.
// The designed worst case is every stream of a route running at once.
//
// A new budget file, a new paced route, or a route that starts using a budget
// file without a row here fails the coverage tests at the bottom.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
    rateLimit, LIMITS, applyDurableRateLimit, installSigningKeys, resetSigningKeysForTest, resetRateLimitCountsForTest, verifiedAccountId,
} from '../src/lib/apiRateLimit.js';
import { countedCaller, SIGNED_OUT_ROOM_PEOPLE } from '../src/lib/requestPace/sharedAddressRoom.mjs';
import * as continuity from '../src/lib/messenger/continuityBudget.mjs';
import * as sends from '../src/lib/messenger/sendBudget.mjs';
import * as receipts from '../src/lib/messenger/readReceiptBudget.mjs';
import * as trivia from '../src/lib/trivia/requestBudget.mjs';
import * as beacon from '../src/lib/trivia/rumBeaconBudget.mjs';
import * as training from '../src/lib/training/answerRecordingBudget.mjs';
import * as leaks from '../src/lib/personal-assistant/leakAuditBudget.mjs';
import * as table from '../src/lib/poker-engine/tableRequestBudget.mjs';
import * as uploads from '../src/lib/social/uploadUrlBudget.mjs';
import * as paced from '../src/lib/requestPace/pacedRouteBudget.mjs';
import * as reels from '../src/lib/reelsDeliveryContract.mjs';
import * as crossServer from '../src/lib/security/crossServerCaps.mjs';
import * as promo from '../src/lib/promo/promoGuessLimits.mjs';
import * as drill from '../src/lib/sandbox/quickDrillBudget.mjs';
import * as joinRelay from '../src/lib/home-games/joinCodeRelayBudget.mjs';
import * as cashout from '../src/lib/club-arena/cashoutDecisionBudget.mjs';
import * as survey from '../src/lib/playerSurvey/requestBudget.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const pokerLimiter = require('../src/lib/poker-engine/RateLimiter.js');

const PLAYERS = 200;
const SIMULATED_MS = 5 * 60_000;
const OVER_PACE = 3;
// The simulated day. Passed in, never read from the wall clock.
const SIM_START = Date.UTC(2027, 0, 4, 12, 0, 0);

// ── the two pace shapes ─────────────────────────────────────────────────────
const every = (gapMs, copies = 1) => ({ gapMs, copies });
const upTo = (count, windowMs = 60_000) => ({ gapMs: Math.floor(windowMs / count) + 1, copies: 1 });

/** Every call one person makes in the simulated time, as sorted offsets in ms. */
function timeline(streams, speed = 1) {
    const times = [];
    for (const { gapMs, copies } of streams) {
        const gap = gapMs / speed;
        for (let i = 0; i * gap < SIMULATED_MS; i++) {
            const at = Math.floor(i * gap);
            for (let c = 0; c < copies; c++) times.push(at);
        }
    }
    return times.sort((a, b) => a - b);
}

/** The most calls one person's streams put in any limiter window. */
function designedPerWindow(streams, windowMs) {
    return streams.reduce((sum, s) => sum + (Math.floor(windowMs / s.gapMs) + 1) * s.copies, 0);
}

// ── the limiter under test ──────────────────────────────────────────────────
const fakeRes = { setHeader() {}, status() { return this; }, json() {} };
const api = opts => req => rateLimit(req, opts).ok;
// A route with a stated room: the caller is counted exactly as the route counts it.
const roomApi = caps => (req) => {
    const caller = countedCaller(req, caps, verifiedAccountId(req));
    return rateLimit(caller.request, caller.limit).ok;
};
// The row of a route sized for a room of signed-out people. `stated` names the
// export that states the room; `cap` is the cap those people share.
const room = (caps, stated) => ({
    uses: 'countedCaller', check: roomApi(caps),
    signedOut: { people: caps.room, stated, cap: caps.roomLimit },
});
const poker = key => req => pokerLimiter.applyRateLimit(req, fakeRes, key);
const pokerCap = key => ({ max: pokerLimiter.ENDPOINT_LIMITS[key], windowMs: table.TABLE_REQUEST_WINDOW_MS });

// ── every budgeted surface ──────────────────────────────────────────────────
// route:    the file that applies the cap (read by the coverage test below).
// uses:     the name that file must mention, so the row is the route's cap.
// token:    false when the page's call cannot carry a sign-in token
//           (navigator.sendBeacon), so every caller is counted by address.
// signedOut: signed-out people use the route. `people` is how many behind one
//           address the budget file says it supports; `stated` names the
//           export, or is null when the file states no number (a finding);
//           `cap` is the room cap when the route counts a room separately.
const pacedRow = (budget, route, url, extra = {}) => ({
    id: `paced:${budget.name}`, module: 'requestPace/pacedRouteBudget.mjs', route, url,
    uses: `.limit`, cap: budget.limit, check: api(budget.limit),
    streams: [every(budget.minGapMs), upTo(budget.direct)], ...extra,
});

const SURFACES = [
    {
        id: 'player survey answers', module: 'playerSurvey/requestBudget.mjs',
        route: 'pages/api/player-survey/answer.js', uses: 'SURVEY_ANSWER_LIMIT', url: '/api/player-survey/answer',
        cap: survey.SURVEY_ANSWER_LIMIT, check: api(survey.SURVEY_ANSWER_LIMIT),
        streams: [every(survey.SURVEY_ANSWER_MIN_GAP_MS)],
    },
    {
        id: 'messenger continuity save', module: 'messenger/continuityBudget.mjs',
        route: 'pages/api/messenger/continuity.js', uses: 'CONTINUITY_LIMITS.write', url: '/api/messenger/continuity',
        cap: continuity.CONTINUITY_LIMITS.write, check: api(continuity.CONTINUITY_LIMITS.write),
        streams: [every(continuity.DRAFT_SAVE_DELAY_MS), every(continuity.POSITION_SAVE_DELAY_MS), upTo(continuity.EXPLICIT_SAVE_ALLOWANCE)],
    },
    {
        id: 'messenger continuity read', module: 'messenger/continuityBudget.mjs',
        route: 'pages/api/messenger/continuity.js', uses: 'CONTINUITY_LIMITS.read', url: '/api/messenger/continuity',
        cap: continuity.CONTINUITY_LIMITS.read, check: api(continuity.CONTINUITY_LIMITS.read),
        // one re-read per accepted save, plus the reads a person causes directly
        streams: [every(continuity.DRAFT_SAVE_DELAY_MS), every(continuity.POSITION_SAVE_DELAY_MS), upTo(continuity.EXPLICIT_SAVE_ALLOWANCE), upTo(continuity.DIRECT_READ_ALLOWANCE)],
    },
    {
        id: 'messenger send', module: 'messenger/sendBudget.mjs',
        route: 'pages/api/messenger/send-message.js', uses: 'LIMITS.write', url: '/api/messenger/send-message',
        cap: sends.MESSAGE_SEND_LIMIT, check: api(sends.MESSAGE_SEND_LIMIT),
        streams: [upTo(sends.PACED_SEND_BUDGET), upTo(sends.INTERACTIVE_SEND_RESERVE)],
    },
    {
        id: 'messenger read receipt', module: 'messenger/readReceiptBudget.mjs',
        route: 'pages/api/messenger/mark-read.js', uses: 'READ_RECEIPT_LIMIT', url: '/api/messenger/mark-read',
        cap: receipts.READ_RECEIPT_LIMIT, check: api(receipts.READ_RECEIPT_LIMIT),
        streams: [upTo(receipts.READ_RECEIPT_BURST), every(receipts.READ_RECEIPT_MIN_GAP_MS)],
    },
    {
        id: 'trivia review list and study cards', module: 'trivia/requestBudget.mjs',
        route: 'pages/api/trivia/study-srs.js', uses: 'STUDY_SRS_POST_LIMIT', url: '/api/trivia/study-srs',
        cap: trivia.STUDY_SRS_POST_LIMIT, check: api({ ...trivia.STUDY_SRS_POST_LIMIT, scope: 'trivia-study-srs' }),
        streams: [
            every(trivia.SRS_MISS_FLUSH_DELAY_MS), upTo(trivia.SRS_MISS_LEAVE_POSTS_PER_WINDOW), every(trivia.STUDY_REVIEW_MIN_INTERVAL_MS),
            upTo(trivia.STUDY_REVIEW_LEAVE_POST_ALLOWANCE), upTo(trivia.STUDY_DIRECT_POST_ALLOWANCE),
        ],
    },
    {
        id: 'trivia solo answers', module: 'trivia/requestBudget.mjs',
        route: 'pages/api/trivia/session-answer.js', uses: 'SOLO_ANSWER_LIMIT', url: '/api/trivia/session-answer',
        cap: trivia.SOLO_ANSWER_LIMIT, check: api({ ...trivia.SOLO_ANSWER_LIMIT, scope: 'trivia-session-answer' }),
        // one answer per cycle, one more as each game's clock runs out, and the retaps
        streams: [every(trivia.TIME_ATTACK_ANSWER_CYCLE_MS), every(trivia.TIME_ATTACK_GAME_SECONDS * 1000), upTo(trivia.SOLO_ANSWER_RETAP_ALLOWANCE)],
    },
    {
        id: 'trivia nightly round play', module: 'trivia/requestBudget.mjs',
        route: 'src/lib/trivia/nightlyTournamentApiHandler.js', uses: 'NIGHTLY_PLAY_LIMIT', url: '/api/trivia/nightly/play',
        cap: trivia.NIGHTLY_PLAY_LIMIT, check: api({ ...trivia.NIGHTLY_PLAY_LIMIT, scope: 'trivia-nightly-play' }),
        streams: [upTo(trivia.NIGHTLY_ROUNDS_PER_WINDOW * trivia.NIGHTLY_PLAY_POSTS_PER_ROUND), upTo(trivia.NIGHTLY_PLAY_RECOVERY_ALLOWANCE)],
    },
    {
        id: 'trivia nightly bracket reloads', module: 'trivia/requestBudget.mjs',
        route: 'src/lib/trivia/nightlyTournamentApiHandler.js', uses: 'LIMITS.read', url: '/api/trivia/nightly/bracket',
        cap: LIMITS.read, check: api({ ...LIMITS.read, scope: 'trivia-nightly-read' }),
        streams: [every(trivia.NIGHTLY_LIVE_RELOAD_MIN_INTERVAL_MS, trivia.NIGHTLY_BRACKET_GETS_PER_RELOAD), upTo(trivia.NIGHTLY_BRACKET_DIRECT_READ_ALLOWANCE)],
    },
    {
        id: 'trivia speed beacon', module: 'trivia/rumBeaconBudget.mjs',
        route: 'pages/api/trivia/rum-beacon.js', uses: 'RUM_BEACON_LIMIT', url: '/api/trivia/rum-beacon',
        cap: beacon.RUM_BEACON_LIMIT, check: api({ ...beacon.RUM_BEACON_LIMIT, scope: 'trivia-rum-beacon' }),
        streams: [upTo(beacon.RUM_BEACON_TAB_MAX_PER_WINDOW, beacon.RUM_BEACON_WINDOW_MS)],
        token: false,
        signedOut: { people: beacon.RUM_BEACON_SHARED_ADDRESS_TABS, stated: 'RUM_BEACON_SHARED_ADDRESS_TABS' },
    },
    {
        id: 'training answers', module: 'training/answerRecordingBudget.mjs',
        route: 'pages/api/training/record-question.js', uses: 'ANSWER_RECORDING_LIMIT', url: '/api/training/record-question',
        cap: training.ANSWER_RECORDING_LIMIT, check: api(training.ANSWER_RECORDING_LIMIT),
        streams: [
            // the budget file takes the smaller of "every table at Speed Grind pace" and "one person's fastest decisions"
            ...(training.ANSWERS_PER_TABLE_CEILING * training.MAX_SIMULTANEOUS_TABLES <= training.ANSWERS_PER_PERSON_CEILING
                ? [every(training.SPEED_GRIND_ADVANCE_DELAY_MS + training.FASTEST_DECISION_MS, training.MAX_SIMULTANEOUS_TABLES)]
                : [every(training.FASTEST_DECISION_MS)]),
            upTo(training.RECORD_OUTBOX_MAX_ENTRIES),
            every(training.OUTBOX_RETRY_BACKOFF_MS, training.OUTBOX_MAX_FAILURES_PER_RUN),
        ],
    },
    {
        id: 'training next street', module: 'training/answerRecordingBudget.mjs',
        route: 'pages/api/training/next-street.js', uses: 'NEXT_STREET_LIMIT', url: '/api/training/next-street',
        cap: training.NEXT_STREET_LIMIT, check: api(training.NEXT_STREET_LIMIT),
        streams: [every(training.FASTEST_DECISION_MS)],
    },
    {
        id: 'training next question', module: 'training/answerRecordingBudget.mjs',
        route: 'pages/api/training/get-question.js', uses: 'QUESTION_DELIVERY_LIMIT', url: '/api/training/get-question',
        cap: training.QUESTION_DELIVERY_LIMIT, check: api(training.QUESTION_DELIVERY_LIMIT),
        streams: [every(training.FASTEST_DECISION_MS), upTo(training.MAX_SIMULTANEOUS_TABLES * training.QUESTION_OPENS_PER_TABLE)],
    },
    {
        id: 'quick drill result', module: 'sandbox/quickDrillBudget.mjs',
        route: 'pages/api/sandbox/_routes/coach-result.js', uses: 'QUICK_DRILL_RESULT_LIMIT', url: '/api/sandbox/coach/result',
        cap: drill.QUICK_DRILL_RESULT_LIMIT, check: api(drill.QUICK_DRILL_RESULT_LIMIT),
        streams: [every(drill.QUICK_DRILL_MIN_SEND_GAP_MS)],
    },
    {
        id: 'quick drill answer', module: 'sandbox/quickDrillBudget.mjs',
        route: 'pages/api/assistant/leaks/drill-answer.js', uses: 'QUICK_DRILL_ANSWER_LIMIT', url: '/api/assistant/leaks/drill-answer',
        cap: drill.QUICK_DRILL_ANSWER_LIMIT, check: api(drill.QUICK_DRILL_ANSWER_LIMIT),
        streams: [every(drill.QUICK_DRILL_MIN_SEND_GAP_MS)],
    },
    {
        // An operator's bulk cancel plus the single decisions left room for beside it.
        id: 'cashier decisions', module: 'club-arena/cashoutDecisionBudget.mjs',
        route: 'pages/api/club-arena/approve-cashout.js', uses: "'club-arena/approve-cashout'", url: '/api/club-arena/approve-cashout',
        cap: pokerCap('club-arena/approve-cashout'), check: poker('club-arena/approve-cashout'),
        streams: [upTo(cashout.BULK_CANCEL_BUDGET), upTo(cashout.BULK_CANCEL_HEADROOM)],
    },
    {
        id: 'leak finder progress', module: 'personal-assistant/leakAuditBudget.mjs',
        route: 'pages/api/assistant/leaks/audit-jobs.js', uses: 'LEAK_AUDIT_LIMITS.read', url: '/api/assistant/leaks/audit-jobs',
        cap: leaks.LEAK_AUDIT_LIMITS.read, check: api(leaks.LEAK_AUDIT_LIMITS.read),
        streams: [every(leaks.LEAK_AUDIT_POLL_INTERVAL_MS, leaks.LEAK_AUDIT_OPEN_VIEWS), upTo(leaks.LEAK_AUDIT_DIRECT_READ_ALLOWANCE)],
    },
    {
        id: 'leak finder start', module: 'personal-assistant/leakAuditBudget.mjs',
        route: 'pages/api/assistant/leaks/audit-jobs.js', uses: 'LEAK_AUDIT_LIMITS.write', url: '/api/assistant/leaks/audit-jobs',
        cap: leaks.LEAK_AUDIT_LIMITS.write, check: api(leaks.LEAK_AUDIT_LIMITS.write),
        streams: [upTo(leaks.LEAK_AUDIT_START_ALLOWANCE)],
    },
    {
        id: 'table presence', module: 'poker-engine/tableRequestBudget.mjs',
        route: 'pages/api/poker/engine/connect.js', uses: 'connectLimitKey', url: '/api/poker/engine/connect',
        cap: pokerCap(table.connectLimitKey('POST', 'heartbeat')), check: poker(table.connectLimitKey('POST', 'heartbeat')),
        streams: [every(table.TABLE_HEARTBEAT_MS, table.MAX_OPEN_TABLES), upTo(table.MAX_OPEN_TABLES * table.PRESENCE_EVENTS_PER_TABLE)],
    },
    {
        id: 'table chat', module: 'poker-engine/tableRequestBudget.mjs',
        route: 'pages/api/poker/engine/connect.js', uses: 'connectLimitKey', url: '/api/poker/engine/connect',
        cap: pokerCap(table.connectLimitKey('POST', 'chat')), check: poker(table.connectLimitKey('POST', 'chat')),
        streams: [upTo(table.TABLE_CHAT_PER_WINDOW)],
    },
    {
        id: 'table state reads', module: 'poker-engine/tableRequestBudget.mjs',
        route: 'pages/api/poker/engine/state.js', uses: "'poker/engine/state'", url: '/api/poker/engine/state',
        cap: pokerCap('poker/engine/state'), check: poker('poker/engine/state'),
        streams: [every(table.MIN_ACTION_GAP_MS, table.MAX_OPEN_TABLES * table.STATE_READS_PER_ACTION)],
    },
    {
        id: 'tournament table poll', module: 'poker-engine/tableRequestBudget.mjs',
        route: 'pages/api/poker/engine/tournament.js', uses: "'poker/engine/tournament'", url: '/api/poker/engine/tournament',
        cap: pokerCap('poker/engine/tournament'), check: poker('poker/engine/tournament'),
        streams: [every(table.TOURNAMENT_STATE_POLL_MS, table.MAX_OPEN_TABLES), upTo(table.TOURNAMENT_DIRECT_CALLS_PER_WINDOW)],
    },
    {
        id: 'signed upload addresses', module: 'social/uploadUrlBudget.mjs',
        route: 'pages/api/social/upload-url.js', uses: 'UPLOAD_URL_LIMIT', url: '/api/social/upload-url',
        cap: uploads.UPLOAD_URL_LIMIT, check: api(uploads.UPLOAD_URL_LIMIT),
        streams: [upTo(uploads.POST_UPLOAD_CEILING, uploads.UPLOAD_URL_WINDOW_MS), upTo(uploads.SINGLE_UPLOAD_ALLOWANCE, uploads.UPLOAD_URL_WINDOW_MS)],
    },
    {
        id: 'reels telemetry', module: 'reelsDeliveryContract.mjs',
        route: 'pages/api/reels/delivery-metrics.js', uses: 'REELS_TELEMETRY_LIMIT', url: '/api/reels/delivery-metrics',
        cap: reels.REELS_TELEMETRY_LIMIT,
        // the page stops itself at this many reports per page load
        streams: [upTo(reels.REELS_MOBILE_BUDGETS.maxTelemetryEventsPerSession, reels.REELS_TELEMETRY_WINDOW_MS)],
        ...room(reels.REELS_TELEMETRY_CAPS, 'REELS_TELEMETRY_ROOM_PEOPLE'),
    },
    {
        // Ten people at a home game opening one invite on one Wi-Fi.
        id: 'home games join relay', module: 'home-games/joinCodeRelayBudget.mjs',
        route: 'pages/api/commander/home-games/join/[code].js', url: '/api/commander/home-games/join/ABC123',
        cap: joinRelay.JOIN_RELAY_CAPS.limit, streams: [upTo(joinRelay.JOIN_REQUESTS_PER_PERSON)],
        ...room(joinRelay.JOIN_RELAY_CAPS, 'JOIN_RELAY_CAPS.room'),
        // counted the way the route counts it: one counter whatever the code
        uses: 'joinRelayCaller(req, verifiedAccountId(req))',
        check: (req) => {
            const caller = joinRelay.joinRelayCaller(req, verifiedAccountId(req));
            return rateLimit(caller.request, caller.limit).ok;
        },
    },
    {
        // Unshadowed production home-game join relay outside vercel.json's /api/commander/:path* rewrite.
        id: 'home games unshadowed join relay', module: 'home-games/joinCodeRelayBudget.mjs',
        route: 'pages/api/commander-home-join/[code].js', url: '/api/commander-home-join/ABC123',
        cap: joinRelay.JOIN_RELAY_CAPS.limit, streams: [upTo(joinRelay.JOIN_REQUESTS_PER_PERSON)],
        ...room(joinRelay.JOIN_RELAY_CAPS, 'JOIN_RELAY_CAPS.room'),
        uses: 'joinRelayCaller(req, verifiedAccountId(req))',
        check: (req) => {
            const caller = joinRelay.joinRelayCaller(req, verifiedAccountId(req));
            return rateLimit(caller.request, caller.limit).ok;
        },
    },
    pacedRow(paced.MESSENGER_SEARCH, 'pages/api/messenger/global-search.js', '/api/messenger/global-search'),
    pacedRow(paced.GIF_SEARCH, 'pages/api/messenger/gif-search.js', '/api/messenger/gif-search'),
    pacedRow(paced.VENUE_SEARCH, 'pages/api/poker/venues.js', '/api/poker/venues', room(paced.VENUE_SEARCH, 'VENUE_SEARCH.room')),
    pacedRow(paced.VENUE_SEARCH, 'pages/api/growth/venue-demand.js', '/api/growth/venue-demand', room(paced.VENUE_SEARCH, 'VENUE_SEARCH.room')),
    pacedRow(paced.USERNAME_CHECK, 'pages/api/profile/check-username.js', '/api/profile/check-username'),
    // A room since 2026-12-21: people signing up in a card room are signed out.
    pacedRow(paced.SIGNUP_ALIAS_CHECK, 'pages/api/profile/signup-alias.js', '/api/profile/signup-alias', room(paced.SIGNUP_ALIAS_CHECK, 'SIGNUP_ALIAS_CHECK.room')),
    pacedRow(paced.PAGE_SLUG_CHECK, 'pages/api/social/pages/check-slug.js', '/api/social/pages/check-slug'),
    pacedRow(paced.VENUE_INTEGRITY_QUEUE, 'pages/api/admin/venue-integrity.js', '/api/admin/venue-integrity'),
    pacedRow(paced.NOTICE_BOARD_REFRESH, 'pages/api/messenger/notice-board.js', '/api/messenger/notice-board'),
    pacedRow(paced.CLUB_FLOOR_REFRESH, 'pages/api/public/venue/[id].js', '/api/public/venue/123', room(paced.CLUB_FLOOR_REFRESH, 'CLUB_FLOOR_REFRESH.room')),
    pacedRow(paced.HEADER_STATS_REFRESH, 'pages/api/user/get-header-stats.js', '/api/user/get-header-stats'),
    pacedRow(paced.TOURNAMENT_ALERTS_SAVE, 'pages/api/poker/tournament-alerts.js', '/api/poker/tournament-alerts'),
    pacedRow(paced.TRAINING_PREFERENCES_SAVE, 'pages/api/training/preferences.js', '/api/training/preferences'),
    pacedRow(paced.TOOL_RECORDS_SAVE, 'pages/api/training/tool-records.js', '/api/training/tool-records'),
    // A room since 2026-12-21: wrong codes are now counted on their own in the
    // database, so a room checking a real code is no longer more guesses.
    pacedRow(paced.PROMO_CODE_CHECK, 'pages/api/promo/validate-promo-code.js', '/api/promo/validate-promo-code', room(paced.PROMO_CODE_CHECK, 'PROMO_CODE_CHECK.room')),
];

// ── people ──────────────────────────────────────────────────────────────────
const b64 = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
const accountId = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function signInPlayers(count) {
    const kid = 'load-model-law-key';
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    resetSigningKeysForTest();
    assert.equal(installSigningKeys({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256', use: 'sig' }] }), 1);
    const head = b64({ alg: 'ES256', typ: 'JWT', kid });
    const exp = Math.floor(SIM_START / 1000) + 7 * 24 * 3600;
    return Array.from({ length: count }, (_, n) => {
        const body = b64({ sub: accountId(n + 1), role: 'authenticated', exp });
        const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
        return `Bearer ${head}.${body}.${sig}`;
    });
}

// Each scenario gets its own stretch of simulated time, far enough from the
// last that no limiter window is carried over.
let scenarioClock = SIM_START;
const nextScenarioStart = () => { scenarioClock += SIMULATED_MS + 30 * 60_000; return scenarioClock; };

/** The limiter reads Date.now(): replace it for one test body only, and always put it back. */
function withSimulatedClock(run) {
    const realNow = Date.now;
    const clock = { at: SIM_START };
    Date.now = () => clock.at;
    // Every count starts empty and is left empty: other laws in this process use the same routes and accounts.
    resetRateLimitCountsForTest();
    try { return run(clock); } finally { Date.now = realNow; resetSigningKeysForTest(); resetRateLimitCountsForTest(); }
}

/** Drive `people` (request objects) through one surface; returns how many calls were refused. */
function drive(surface, people, clock, speed = 1) {
    const start = nextScenarioStart();
    let refused = 0;
    let sent = 0;
    for (const offset of timeline(surface.streams, speed)) {
        clock.at = start + offset;
        for (const req of people) {
            sent += 1;
            if (!surface.check(req)) refused += 1;
        }
    }
    return { refused, sent };
}

const requestFor = (surface, authorization, address) => ({
    url: surface.url,
    headers: { ...(authorization && surface.token !== false ? { authorization } : {}), 'x-real-ip': address },
});

// ── (a) and (b) ─────────────────────────────────────────────────────────────
test('the designed worst case of every route fits inside its cap', () => {
    const short = [];
    for (const surface of SURFACES) {
        const designed = designedPerWindow(surface.streams, surface.cap.windowMs);
        if (designed > surface.cap.max) short.push(`${surface.id}: built to send ${designed} calls in one window, the route accepts ${surface.cap.max}`);
    }
    assert.deepEqual(short, []);
});

test(`(a) ${PLAYERS} signed-in players behind one network address, each at full pace for five minutes: nobody is refused`, () => {
    withSimulatedClock((clock) => {
        const players = signInPlayers(PLAYERS);
        clock.at = SIM_START;
        assert.equal(verifiedAccountId({ headers: { authorization: players[0] } }), accountId(1), 'the fixture token must be proven, or this test counts by address');
        const refusals = [];
        for (const surface of SURFACES) {
            if (surface.token === false) continue; // counted by address whoever calls: see (c)
            const people = players.map(authorization => requestFor(surface, authorization, '198.51.100.7'));
            const { refused, sent } = drive(surface, people, clock);
            if (refused) refusals.push(`${surface.id}: ${refused} of ${sent} calls refused`);
        }
        assert.deepEqual(refusals, [], `${PLAYERS} players on one address`);
    });
});

test(`(b) ${PLAYERS} players, each behind their own network address, each at full pace for five minutes: nobody is refused`, () => {
    withSimulatedClock((clock) => {
        const players = signInPlayers(PLAYERS);
        const refusals = [];
        for (const surface of SURFACES) {
            const people = players.map((authorization, n) => requestFor(surface, authorization, `203.0.${Math.floor(n / 250)}.${(n % 250) + 1}`));
            const { refused, sent } = drive(surface, people, clock);
            if (refused) refusals.push(`${surface.id}: ${refused} of ${sent} calls refused`);
        }
        assert.deepEqual(refusals, [], 'each player on their own address');
    });
});

// ── (c) ─────────────────────────────────────────────────────────────────────
test('(c) signed-out people behind one address: as many as the budget file supports are never refused, and one more is', () => {
    withSimulatedClock((clock) => {
        const signedOut = SURFACES.filter(surface => surface.signedOut);
        assert.ok(signedOut.length >= 5, 'the signed-out routes must stay in this test');
        for (const surface of signedOut) {
            const { people, stated, cap: roomCap } = surface.signedOut;
            const shared = roomCap || surface.cap;
            const perPerson = designedPerWindow(surface.streams, shared.windowMs);
            const supported = Math.floor(shared.max / perPerson);
            if (roomCap) {
                // The room cap is computed from the room: exactly that many people fit.
                assert.equal(supported, people, `${surface.id}: the room cap supports ${supported} signed-out people, the budget file says ${people} (${stated})`);
            } else if (stated) {
                assert.ok(supported >= people, `${surface.id}: the budget file says ${people} people (${stated}); the cap supports ${supported}`);
            } else {
                // FINDING (2026-12-21): the budget file states no number of people behind one
                // address. The cap is one person's designed pace, so it supports exactly
                // this many. Pinned here so it is a recorded fact and cannot shrink silently.
                assert.equal(supported, people, `${surface.id}: the cap supports ${supported} signed-out people behind one address, recorded as ${people}`);
            }
            const room = n => Array.from({ length: n }, () => requestFor(surface, null, '192.0.2.44'));
            const fits = drive(surface, room(supported), clock);
            assert.equal(fits.refused, 0, `${surface.id}: ${fits.refused} of ${fits.sent} calls refused with ${supported} signed-out people on one address`);
            const over = drive(surface, room(supported + 1), clock);
            assert.ok(over.refused > 0, `${surface.id}: ${supported + 1} signed-out people on one address must pass the cap`);
            if (roomCap) {
                // A token that proves no account does not buy a counter of its own:
                // one more person than the room, each sending a made-up token, is refused.
                const madeUp = Array.from({ length: supported + 1 }, (_, n) => requestFor(surface, `Bearer ${'m'.repeat(40)}${String(n).padStart(8, '0')}`, '192.0.2.45'));
                const forged = drive(surface, madeUp, clock);
                assert.ok(forged.refused > 0, `${surface.id}: made-up tokens let ${supported + 1} people on one address pass the room cap`);
            }
        }
    });
});

// ── (d) ─────────────────────────────────────────────────────────────────────
test(`(d) one player at ${OVER_PACE}x the designed pace is refused on every route: each cap is still a cap`, () => {
    withSimulatedClock((clock) => {
        const [player] = signInPlayers(1);
        for (const surface of SURFACES) {
            // A cap sized for a stated number of people on one address (the speed
            // beacon: its sender stops each tab itself) is a cap on that room, so
            // it is the room that is driven over pace.
            const roomCap = surface.signedOut?.cap;
            const callers = surface.signedOut?.stated && !roomCap ? surface.signedOut.people : 1;
            const people = Array.from({ length: callers }, () => requestFor(surface, player, '198.51.100.9'));
            const { refused } = drive(surface, people, clock, OVER_PACE);
            assert.ok(refused > 0, `${surface.id}: ${OVER_PACE}x the designed pace was never refused`);
            if (roomCap) {
                // A route with a room cap: a signed-in person keeps one person's cap
                // (above), and the signed-out room at three times the pace is refused.
                const roomOfStrangers = Array.from({ length: surface.signedOut.people }, () => requestFor(surface, null, '198.51.100.10'));
                const overRoom = drive(surface, roomOfStrangers, clock, OVER_PACE);
                assert.ok(overRoom.refused > 0, `${surface.id}: the signed-out room at ${OVER_PACE}x the designed pace was never refused`);
            }
        }
    });
});

// ── caps counted in the database (not the in-memory limiter) ────────────────
// These use check_rate_limit_strict in Postgres. The stand-in below counts per
// key in a fixed window, which is all this test relies on. What it proves is
// the part this repository decides: WHO a count belongs to. A signed-in person
// is counted by account, so a room of them never share an allowance.
function durableCounter() {
    const counts = new Map();
    return {
        rpc: async (name, { p_key: key, p_limit: limit }) => {
            assert.equal(name, 'check_rate_limit_strict');
            const next = (counts.get(key) || 0) + 1;
            counts.set(key, next);
            return { data: next <= limit, error: null };
        },
    };
}
const quietRes = () => ({ setHeader() {}, status() { return this; }, json() {} });

test('database-counted caps: signed-in people are counted by account, and signed-out rooms get the stated number', async () => {
    const byAccount = [
        ['email code send', n => crossServer.emailCodeSendLimit(accountId(n)), crossServer.EMAIL_CODE_SENDS_PER_WINDOW],
        ['page geocode', n => crossServer.pageGeocodeLimit(accountId(n)), crossServer.PAGE_GEOCODE_REQUESTS_PER_WINDOW],
        ['promo redeem', n => promo.promoRedeemLimit(accountId(n)), promo.PROMO_REDEEMS_PER_WINDOW],
        ['newsletter (own address, signed in)', n => crossServer.newsletterSignupLimit({ ownerId: accountId(n), callerKey: 'a:shared' }), crossServer.NEWSLETTER_SIGNUPS_PER_WINDOW],
    ];
    for (const [name, limitFor, perWindow] of byAccount) {
        const db = durableCounter();
        let refused = 0;
        for (let call = 0; call < perWindow; call++) {
            for (let n = 1; n <= PLAYERS; n++) if (!(await applyDurableRateLimit(db, quietRes(), limitFor(n)))) refused += 1;
        }
        assert.equal(refused, 0, `${name}: ${PLAYERS} signed-in people each used their whole allowance and ${refused} calls were refused`);
        let overRefused = 0;
        for (let call = 0; call < perWindow * (OVER_PACE - 1); call++) if (!(await applyDurableRateLimit(db, quietRes(), limitFor(1)))) overRefused += 1;
        assert.equal(overRefused, perWindow * (OVER_PACE - 1), `${name}: an account past its allowance must be refused`);
    }

    // Signed-out, counted by address. The newsletter file says one person
    // subscribes once and sizes the allowance "for a room": that is this many people.
    const newsletter = durableCounter();
    const limit = crossServer.newsletterSignupLimit({ callerKey: 'a:one-room' });
    for (let person = 1; person <= crossServer.NEWSLETTER_SIGNUPS_PER_WINDOW; person++) {
        assert.equal(await applyDurableRateLimit(newsletter, quietRes(), limit), true, `newsletter: person ${person} in one room`);
    }
    assert.equal(await applyDurableRateLimit(newsletter, quietRes(), limit), false, 'newsletter: one more than the room allowance is refused');

    // The promo check (2026-12-21): every check from one address shares a
    // ceiling sized for the room, and only codes that do not exist are counted
    // as guesses, in their own counter, also sized for the room.
    const promoCheck = durableCounter();
    const check = promo.promoCheckLimit('a:one-room');
    const perPerson = promo.PROMO_CHECKS_PER_PERSON;
    for (let person = 1; person <= SIGNED_OUT_ROOM_PEOPLE; person++) {
        for (let i = 1; i <= perPerson; i++) assert.equal(await applyDurableRateLimit(promoCheck, quietRes(), check), true, `promo check: person ${person} in one room`);
    }
    assert.equal(await applyDurableRateLimit(promoCheck, quietRes(), check), false, 'promo check: one more than the room is refused');
    assert.equal(promo.PROMO_WRONG_GUESSES_PER_WINDOW, promo.PROMO_WRONG_GUESSES_PER_PERSON * SIGNED_OUT_ROOM_PEOPLE, 'wrong codes: a room of people typing');
    assert.equal(promo.promoCheckLimit(null).key, null, 'an address that cannot be named is refused, never uncounted');
});

// ── coverage: nothing budgeted is left out of the room ──────────────────────
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
function walk(dir, out = []) {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(rel, out); else out.push(rel);
    }
    return out;
}
// Budget files with no in-memory route cap of their own: covered by the database test above.
const DATABASE_COUNTED = ['security/crossServerCaps.mjs', 'promo/promoGuessLimits.mjs'];

test('every budget file under src/lib is driven by this test', () => {
    const budgetFiles = walk('src/lib')
        .filter(rel => /(Budget|Limits|Caps)\.mjs$/.test(rel))
        .map(rel => rel.replace('src/lib/', ''));
    assert.ok(budgetFiles.length >= 11, `found only ${budgetFiles.length} budget files: the search is broken`);
    const driven = new Set([...SURFACES.map(surface => surface.module), ...DATABASE_COUNTED]);
    assert.deepEqual(budgetFiles.filter(rel => !driven.has(rel)), [],
        'a budget file with no row in SURFACES: add its routes, with their designed pace, to this test');
});

test('every paced route budget is driven by this test', () => {
    const driven = new Set(SURFACES.map(surface => surface.id));
    assert.deepEqual(paced.PACED_ROUTE_BUDGETS.map(budget => `paced:${budget.name}`).filter(id => !driven.has(id)), []);
});

test('every route that applies a budgeted cap has a row, and each row is the cap its route applies', () => {
    const budgetImport = /from\s+['"][^'"]*\/(?:[A-Za-z]+Budget|reelsDeliveryContract)\.mjs['"]|require\(['"][^'"]*RateLimiter['"]\)/;
    const pokerKeys = Object.keys(table.TABLE_ENDPOINT_LIMITS);
    const routes = walk('pages/api').filter(rel => /\.js$/.test(rel)).filter((rel) => {
        const source = read(rel);
        if (!budgetImport.test(source) || !/applyRateLimit\(/.test(source)) return false;
        // the poker shim serves many typed-in caps; only the budgeted keys belong here
        if (/RateLimiter['"]\)/.test(source)) return pokerKeys.some(key => source.includes(`'${key}'`)) || /connectLimitKey/.test(source);
        return /applyRateLimit\([^)]*(_LIMITS?\b|\.limit\b|limitGroup|limitConfig)/.test(source);
    });
    assert.ok(routes.length >= 25, `found only ${routes.length} budgeted routes: the search is broken`);
    const covered = new Set(SURFACES.map(surface => surface.route));
    assert.deepEqual(routes.filter(rel => !covered.has(rel)), [],
        'a route applies a cap from a budget file and has no row in SURFACES');
    for (const surface of SURFACES) {
        assert.ok(read(surface.route).includes(surface.uses), `${surface.route} no longer mentions ${surface.uses}`);
    }
});
