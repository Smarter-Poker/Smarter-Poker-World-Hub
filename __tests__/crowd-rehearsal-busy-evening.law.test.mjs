// LAW (2026-12-21, CROWD-REHEARSAL-1): a busy evening, everything at once.
//
// What happened: the messenger said "Too many requests" to a person who was
// only sending messages, because several features hit the same person at the
// same time. many-players-at-full-pace-are-never-refused.law.test.mjs drives
// each route on its own; this one drives them together.
//
// 200 signed-in players, each with four tabs open (the messenger in front;
// feed and reels; training and trivia; Club Arena), 100 of them behind the card
// room's one address beside a room of signed-out people who are signing up.
// Half way through, everybody reloads every tab within three seconds.
//
// Nothing here is a copy of a cap: each route's own limiter argument is read
// out of the route file and evaluated, then given to the real limiter with a
// simulated clock. No network, no database.
//
// Paces are the clients' exported constants. Where a page keeps its number to
// itself the number is read out of that file (`fromSource`), so it cannot
// drift. Club Arena is another repository: its three numbers are written here
// with their file and line.
//
// NOT covered: the network, database speed, and several server instances (the
// in-memory counts here are one instance's). Caps counted in Postgres are only
// checked for who they count (the last test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';

import {
    rateLimit, LIMITS, applyDurableRateLimit, installSigningKeys, resetSigningKeysForTest, resetRateLimitCountsForTest, verifiedAccountId,
} from '../src/lib/apiRateLimit.js';
import { countedCaller, SIGNED_OUT_ROOM_PEOPLE } from '../src/lib/requestPace/sharedAddressRoom.mjs';
import * as paced from '../src/lib/requestPace/pacedRouteBudget.mjs';
import * as continuity from '../src/lib/messenger/continuityBudget.mjs';
import * as sends from '../src/lib/messenger/sendBudget.mjs';
import * as receipts from '../src/lib/messenger/readReceiptBudget.mjs';
import * as trivia from '../src/lib/trivia/requestBudget.mjs';
import * as training from '../src/lib/training/answerRecordingBudget.mjs';
import * as reels from '../src/lib/reelsDeliveryContract.mjs';
import * as chipOffer from '../src/lib/seo/pendingChipOfferRead.mjs';
import { persistReadWithRetry } from '../src/lib/messengerReadRetry.mjs';
import { promoCheckLimit, PROMO_CHECKS_PER_PERSON } from '../src/lib/promo/promoGuessLimits.mjs';
import { FRONT_DOOR_ACTIONS } from '../src/lib/security/frontDoor.mjs';

const read = rel => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const PLAYERS = 200;
const IN_THE_ROOM = 100; // of them, behind the card room's address
const CHAT_PEOPLE = 3; // the smallest group chat: two others talking to you
const EVENING_MS = 6 * 60_000; // every in-memory window is one minute
const RELOAD_AT = 3 * 60_000;
const RELOAD_WITHIN_MS = 3_000;
const ABUSE = 4;
const MINUTE = 60_000;
const START = Date.UTC(2027, 1, 6, 1, 0, 0); // passed in, never the wall clock

// ── numbers a page keeps to itself, read out of the page ────────────────────
function fromSource(rel, pattern) {
    const found = read(rel).match(pattern);
    assert.ok(found, `${rel}: the pace ${pattern} is no longer there; point this at the new one`);
    const value = Number(found[1].replace(/_/g, ''));
    assert.ok(value > 0, `${rel}: ${found[1]} is not a number`);
    return value;
}

// Club Arena (repository Smarter-Poker-Club-Arena, read 2026-12-21 at 5848d6474):
const ARENA_BADGE_POLL_MS = 60_000; // src/stores/useHeaderDataStore.ts:1010
const ARENA_TRIVIA_BANNER_POLL_MS = 20_000; // src/trivia/triviaLiveBannerModel.ts:20, a live round
// ... and ARENA_BADGE_READ_GAP_MS, src/stores/useHeaderDataStore.ts:247, exported by pacedRouteBudget.mjs

// ── streams: when one person calls ──────────────────────────────────────────
// A reload spends the by-hand allowance: those calls arrive together at the
// reload and none is made by hand in the minute before or after it. A timer
// starts again from the reload, so its first tick is one gap later.
const every = (gapMs, copies = 1) => (speed) => {
    const gap = gapMs / speed;
    const times = [];
    for (const [from, to] of [[0, RELOAD_AT], [RELOAD_AT + gap, EVENING_MS]]) {
        for (let i = 0; from + i * gap < to; i++) for (let c = 0; c < copies; c++) times.push(Math.floor(from + i * gap));
    }
    return times;
};
const byHand = (count, windowMs = MINUTE) => (speed) => {
    const gap = (Math.floor(windowMs / count) + 1) / speed;
    const times = [];
    for (const [from, to] of [[0, RELOAD_AT - windowMs], [RELOAD_AT + windowMs + RELOAD_WITHIN_MS + 1, EVENING_MS]]) {
        for (let i = 0; from + i * gap < to; i++) times.push(Math.floor(from + i * gap));
    }
    for (let i = 0; i < count * speed; i++) times.push(RELOAD_AT + Math.floor((i / (count * speed)) * RELOAD_WITHIN_MS));
    return times;
};
const pacedStreams = budget => [every(budget.minGapMs), byHand(budget.direct)];

// ── the chat: what arrives, and what each tab does about it ─────────────────
// Everybody in the chat sends at the pace the send route accepts.
const sendTimes = byHand(sends.MESSAGE_SEND_LIMIT.max);
const lineGap = Math.floor(sends.MESSAGE_SEND_LIMIT.windowMs / sends.MESSAGE_SEND_LIMIT.max);
const arrivals = speed => Array.from({ length: CHAT_PEOPLE - 1 }, (_, n) => sendTimes(speed).map(t => t + Math.floor(((n + 1) * lineGap) / CHAT_PEOPLE)))
    .flat().filter(t => t < EVENING_MS).sort((a, b) => a - b);

/** Receipts from the open conversation, through the page's real pace. */
function receiptTimes(speed) {
    let at = 0;
    const pace = receipts.createReadReceiptPace({ now: () => at });
    const tickets = arrivals(1).map((t) => { at = t; return pace.claim('open-chat'); });
    const out = tickets.filter(ticket => !ticket.superseded).map(ticket => ticket.slot);
    return speed === 1 ? out : byHand(receipts.READ_RECEIPT_LIMIT.max)(speed);
}

/**
 * Header-stats reads of one World Hub tab. The scheduler is the real one, cut
 * out of src/hooks/useUnreadCount.jsx, over the real src/lib/headerStats.js,
 * with a simulated clock; one module instance is one tab.
 */
async function hubTabHeaderReads(tab, hidden) {
    const stats = await import(`../src/lib/headerStats.js?crowd-tab=${tab}`);
    const source = read('src/hooks/useUnreadCount.jsx');
    const from = source.indexOf('    const refreshCounts =');
    const to = source.indexOf('    const refreshNotifications =', from);
    assert.ok(from > 0 && to > from, 'useUnreadCount.jsx: the count refresh moved; point this at it');
    // Every arrival writes a notification row (300 ms coalesced) and, once read
    // in the front tab, a "refresh_unread" broadcast.
    const ownDelay = fromSource('src/hooks/useUnreadCount.jsx', /scheduleRefresh\((\d{2,})\)/);
    const events = [...arrivals(1).map(at => ({ at, kind: 'row' })), ...receiptTimes(1).map(at => ({ at, kind: 'read' }))];
    const reads = [];
    const realNow = Date.now;
    const realFetch = globalThis.fetch;
    let now = 0;
    let timer = null;
    try {
        Date.now = () => START + now;
        globalThis.fetch = () => { reads.push(now); return new Promise(() => {}); };
        const context = {
            userId: 'player', identityRef: { current: 'player' }, refreshSequence: { current: 0 }, notifDebounceRef: { current: null },
            getHeaderStats: stats.getHeaderStats, headerStatsDelay: stats.headerStatsDelay, invalidateHeaderStats: stats.invalidateHeaderStats,
            setMessageCount() {}, setNotificationCount() {}, setMessengerUnread() {},
            document: { visibilityState: hidden ? 'hidden' : 'visible' },
            setTimeout: (run, ms) => { timer = { run, at: now + ms }; return 1; },
        };
        const { refreshUnread, scheduleRefresh } = new Function(...Object.keys(context), `${source.slice(from, to)}\nreturn { refreshUnread, scheduleRefresh };`)(...Object.values(context));
        for (const event of events.sort((a, b) => a.at - b.at)) {
            while (timer && timer.at <= event.at) { const due = timer; timer = null; now = due.at; due.run(); }
            now = event.at;
            if (event.kind === 'read') refreshUnread(); else scheduleRefresh(ownDelay);
        }
    } finally { Date.now = realNow; globalThis.fetch = realFetch; }
    return reads;
}

// Club Arena restarts a 1.2 s timer on every message row: one read per quiet spell.
function arenaBadgeReads() {
    const rows = arrivals(1);
    const settled = rows.filter((t, i) => (rows[i + 1] ?? Infinity) - t >= paced.ARENA_BADGE_READ_GAP_MS).map(t => t + paced.ARENA_BADGE_READ_GAP_MS);
    return [...settled, ...every(ARENA_BADGE_POLL_MS)(1)];
}

// ── the route's own limit, read out of the route ────────────────────────────
const NAMES = { LIMITS, ...paced, ...continuity, ...sends, ...receipts, ...trivia, ...training, ...reels };

/** The text between `open` and its closing parenthesis. */
function argumentsAt(source, open) {
    let depth = 0;
    for (let i = open; i < source.length; i++) {
        if (source[i] === '(') depth += 1;
        else if (source[i] === ')' && --depth === 0) return source.slice(open + 1, i);
    }
    throw new Error('unbalanced');
}

/** How this route counts a call: `req => limiter result`, from the route's first limiter line for this call. */
function routeLimiter(file, call = {}, line = 0) {
    const source = read(file);
    const calls = [...source.matchAll(/applyRateLimit\((?=req\b|caller\.request)/g)];
    assert.ok(calls[line], `${file}: no limiter call`);
    const args = argumentsAt(source, calls[line].index + 'applyRateLimit'.length);
    const expression = args.replace(/^\s*[\w.]+\s*,\s*res\s*,/, '');
    const known = { ...NAMES, req: { method: 'POST', body: {}, ...call.req }, ...call.names };
    const scope = new Proxy({}, {
        has: () => true,
        get(_, name) {
            if (name === Symbol.unscopables) return undefined;
            if (name in known) return known[name];
            const local = source.match(new RegExp(`const ${String(name)}\\s*=\\s*([^;]+);`));
            assert.ok(local, `${file}: cannot read ${String(name)} in its limiter argument`);
            return evaluate(local[1]);
        },
    });
    const evaluate = text => new Function('scope', `with (scope) { return (${text}); }`)(scope);
    if (/^\s*caller\.limit\s*$/.test(expression)) {
        const budget = source.match(/countedCaller\(req,\s*(\w+),\s*verifiedAccountId\(req\)\)/);
        assert.ok(budget && NAMES[budget[1]], `${file}: the counted caller's budget is not readable`);
        const caps = NAMES[budget[1]];
        const counted = (req) => {
            const caller = countedCaller(req, caps, verifiedAccountId(req));
            return rateLimit(caller.request, caller.limit);
        };
        counted.max = caps.limit.max;
        return counted;
    }
    const limit = evaluate(expression);
    assert.ok(limit?.max > 0 && limit.windowMs === MINUTE, `${file}: ${expression.trim()} is not a one-minute cap`);
    const count = req => rateLimit(req, limit);
    count.sampled = Boolean(limit.sampled);
    count.max = limit.max;
    return count;
}

const surface = (name, url, file, streams, call, extra) => ({ name, url, count: routeLimiter(file, call), streams, ...extra });
const GET = { req: { method: 'GET', body: {} } };
const nightly = kind => ({ req: { method: kind === 'play' ? 'POST' : 'GET', body: {} }, names: { spec: { limit: kind } } });

async function playerSurfaces() {
    const frontReads = await hubTabHeaderReads('front', false);
    const hiddenReads = [await hubTabHeaderReads('feed', true), await hubTabHeaderReads('games', true)];
    const fixed = times => () => times;
    const headerFile = 'pages/api/user/get-header-stats.js';
    const headerUrl = '/api/user/get-header-stats';
    const postsPerPage = fromSource('pages/hub/social-media/index.js', /const POSTS_PER_PAGE = (\d+);/);
    // The quickest a person takes in one item (training's own figure), a page of posts at a time.
    const feedPageMs = postsPerPage * training.FASTEST_DECISION_MS;
    const reelsPerPage = fromSource('src/lib/reelsFeedClient.js', /\n\s*limit = (\d+),/);
    const reelsPerMinute = reels.REELS_MOBILE_BUDGETS.maxTelemetryEventsPerSession / reels.REELS_TELEMETRY_EVENTS_PER_REEL;
    const presenceFlushMs = fromSource('src/hooks/usePresence.js', /const FLUSH_DELAY_MS = (\d+);/);
    const presenceTtlMs = fromSource('src/hooks/usePresence.js', /PRESENCE_TTL_MS = ([\d_]+);/);
    const inboxPollMs = fromSource('pages/hub/messenger.js', /setInterval\(pollTick, (\d+)\)/);
    return [
        // the messenger, in front
        surface('messenger: save draft and position', '/api/messenger/continuity', 'pages/api/messenger/continuity.js',
            [every(continuity.DRAFT_SAVE_DELAY_MS), every(continuity.POSITION_SAVE_DELAY_MS), byHand(continuity.EXPLICIT_SAVE_ALLOWANCE)], { names: { body: { action: 'write' } } }),
        surface('messenger: re-read draft and position', '/api/messenger/continuity', 'pages/api/messenger/continuity.js',
            [every(continuity.DRAFT_SAVE_DELAY_MS), every(continuity.POSITION_SAVE_DELAY_MS), byHand(continuity.EXPLICIT_SAVE_ALLOWANCE), byHand(continuity.DIRECT_READ_ALLOWANCE)], { names: { body: { action: 'read' } } }),
        surface('messenger: send', '/api/messenger/send-message', 'pages/api/messenger/send-message.js', [sendTimes]),
        surface('messenger: read receipts', '/api/messenger/mark-read', 'pages/api/messenger/mark-read.js', [receiptTimes]),
        // the inbox is read again after each receipt, on each rise of the badge, and on its timer
        surface('messenger: inbox', '/api/messenger/get-conversations', 'pages/api/messenger/get-conversations.js', [receiptTimes, fixed(frontReads), every(inboxPollMs)]),
        surface('messenger: who is online', '/api/social/presence', 'pages/api/social/presence.js', [() => arrivals(1).map(t => t + presenceFlushMs), every(presenceTtlMs)]),
        surface('messenger: notice board', '/api/messenger/notice-board', 'pages/api/messenger/notice-board.js', pacedStreams(paced.NOTICE_BOARD_REFRESH)),
        surface('messenger: gif search', '/api/messenger/gif-search', 'pages/api/messenger/gif-search.js', pacedStreams(paced.GIF_SEARCH), GET),
        // the badges of every tab
        surface('badges: tab in front', headerUrl, headerFile, [fixed(frontReads)], GET),
        surface('badges: hidden feed tab', headerUrl, headerFile, [fixed(hiddenReads[0])], GET),
        surface('badges: hidden games tab', headerUrl, headerFile, [fixed(hiddenReads[1])], GET),
        surface('badges: opened by hand', headerUrl, headerFile, [byHand(paced.HEADER_STATS_BY_HAND)]),
        surface('club arena: messages badge', headerUrl, headerFile, [fixed(arenaBadgeReads())], GET),
        // feed and reels
        surface('feed: next page', '/api/social/feed', 'pages/api/social/feed.js', [every(feedPageMs)], GET),
        surface('feed: link previews', '/api/link-preview/batch', 'pages/api/link-preview/batch.js', [every(feedPageMs)]),
        surface('feed: who is online', '/api/social/presence', 'pages/api/social/presence.js', [every(feedPageMs), every(presenceTtlMs)]),
        surface('feed: clubs live now', '/api/social/live-clubs', 'pages/api/social/live-clubs.js', [every(fromSource('src/components/social/LiveClubsFeedStrip.jsx', /setInterval\([\s\S]*?\}, (\d+)\)/))], GET),
        surface('feed: my waiting list', '/api/social/my-active-waitlist', 'pages/api/social/my-active-waitlist.js', [every(fromSource('src/components/social/ActiveWaitlistPill.jsx', /const interval = setInterval\([\s\S]*?\}, (\d+)\)/))], GET),
        surface('reels: next page', '/api/reels/feed', 'pages/api/reels/feed.js', [every((reelsPerPage / reelsPerMinute) * MINUTE)], GET),
        surface('reels: delivery reports', '/api/reels/delivery-metrics', 'pages/api/reels/delivery-metrics.js', [byHand(reels.REELS_MOBILE_BUDGETS.maxTelemetryEventsPerSession)]),
        // training
        surface('training: answers', '/api/training/record-question', 'pages/api/training/record-question.js',
            [every(training.FASTEST_DECISION_MS), byHand(training.RECORD_OUTBOX_MAX_ENTRIES), every(training.OUTBOX_RETRY_BACKOFF_MS, training.OUTBOX_MAX_FAILURES_PER_RUN)]),
        surface('training: next hand', '/api/training/get-question', 'pages/api/training/get-question.js',
            [every(training.FASTEST_DECISION_MS), byHand(training.MAX_SIMULTANEOUS_TABLES)], GET), // each open table asks for its first hand again
        surface('training: next street', '/api/training/next-street', 'pages/api/training/next-street.js', [every(training.FASTEST_DECISION_MS)]),
        surface('training: table preferences', '/api/training/preferences', 'pages/api/training/preferences.js', pacedStreams(paced.TRAINING_PREFERENCES_SAVE), { req: { method: 'PUT', body: {} } }),
        surface('training: planner and notes', '/api/training/tool-records', 'pages/api/training/tool-records.js', pacedStreams(paced.TOOL_RECORDS_SAVE)),
        surface('training: streak', '/api/training/streak', 'pages/api/training/streak.js', [every(fromSource('pages/hub/training/streaks.js', /refreshInterval: ([\d_]+)/))], GET),
        // trivia
        surface('trivia: solo answers', '/api/trivia/session-answer', 'pages/api/trivia/session-answer.js',
            [every(trivia.TIME_ATTACK_ANSWER_CYCLE_MS), every(trivia.TIME_ATTACK_GAME_SECONDS * 1000), byHand(trivia.SOLO_ANSWER_RETAP_ALLOWANCE)]),
        surface('trivia: review list', '/api/trivia/study-srs', 'pages/api/trivia/study-srs.js',
            [every(trivia.SRS_MISS_FLUSH_DELAY_MS), byHand(trivia.SRS_MISS_LEAVE_POSTS_PER_WINDOW), every(trivia.STUDY_REVIEW_MIN_INTERVAL_MS), byHand(trivia.STUDY_REVIEW_LEAVE_POST_ALLOWANCE), byHand(trivia.STUDY_DIRECT_POST_ALLOWANCE)]),
        surface('trivia: nightly round', '/api/trivia/nightly/play', 'src/lib/trivia/nightlyTournamentApiHandler.js',
            [byHand(trivia.NIGHTLY_ROUNDS_PER_WINDOW * trivia.NIGHTLY_PLAY_POSTS_PER_ROUND), byHand(trivia.NIGHTLY_PLAY_RECOVERY_ALLOWANCE)], nightly('play')),
        surface('trivia: nightly bracket', '/api/trivia/nightly/bracket', 'src/lib/trivia/nightlyTournamentApiHandler.js',
            [every(trivia.NIGHTLY_LIVE_RELOAD_MIN_INTERVAL_MS, trivia.NIGHTLY_BRACKET_GETS_PER_RELOAD), byHand(trivia.NIGHTLY_BRACKET_DIRECT_READ_ALLOWANCE)], nightly('read')),
        surface('trivia: friend challenges', '/api/trivia/challenges', 'pages/api/trivia/challenges.js', [every(fromSource('src/components/trivia/FriendChallengePanel.jsx', /OPEN_CHALLENGE_POLL_MS = ([\d_]+)/))], GET),
        surface('trivia: speed beacon', '/api/trivia/rum-beacon', 'pages/api/trivia/rum-beacon.js', [byHand(trivia.RUM_BEACON_TAB_MAX_PER_WINDOW)], {}, { beacon: true }),
        // venues and Club Arena
        surface('venues: search', '/api/poker/venues', 'pages/api/poker/venues.js', pacedStreams(paced.VENUE_SEARCH), GET),
        surface('venues: club floor', '/api/public/venue/123', 'pages/api/public/venue/[id].js', pacedStreams(paced.CLUB_FLOOR_REFRESH), GET),
        surface('every page: chip offer', chipOffer.CHIP_OFFER_PATH, 'pages/api/club-arena/my-pending-chip-offer.js', [every(chipOffer.CHIP_OFFER_MIN_GAP_MS, 1 + paced.HEADER_STATS_HIDDEN_TABS)], GET),
        surface('club arena: trivia schedule', '/api/trivia/nightly/schedule', 'src/lib/trivia/nightlyTournamentApiHandler.js', [every(ARENA_TRIVIA_BANNER_POLL_MS)], nightly('read')),
        surface('club arena: my trivia run', '/api/trivia/nightly/my-run', 'src/lib/trivia/nightlyTournamentApiHandler.js', [every(ARENA_TRIVIA_BANNER_POLL_MS)], nightly('read')),
        surface('club arena: jackpot', '/api/club-arena/bbj', 'pages/api/club-arena/bbj.js', [every(fromSource('src/components/poker/BBJTicker.jsx', /POLL_INTERVAL_MS = ([\d_]+)/))], GET),
    ];
}

// The room: signed out, one address, all signing up from the same invite.
function roomSurfaces() {
    return [
        surface('sign up: name check', '/api/profile/signup-alias', 'pages/api/profile/signup-alias.js', pacedStreams(paced.SIGNUP_ALIAS_CHECK)),
        surface('sign up: promo code check', '/api/promo/validate-promo-code', 'pages/api/promo/validate-promo-code.js', pacedStreams(paced.PROMO_CODE_CHECK)),
        // once a person, each of these: the invite is confirmed, the account is made
        surface('sign up: invite', '/api/auth/signup-referral', 'pages/api/auth/signup-referral.js', [byHand(1)]),
        surface('sign up: create account', '/api/auth/signup-email', 'pages/api/auth/signup-email.js', [byHand(1)]),
        // the steps pages/auth/signup.js reports on the way: seen, email chosen, step two, and one slip
        surface('sign up: invite steps', '/api/analytics/invite-funnel', 'pages/api/analytics/invite-funnel.js', [byHand(4)]),
        surface('signed out: venue search', '/api/poker/venues', 'pages/api/poker/venues.js', pacedStreams(paced.VENUE_SEARCH), GET),
        surface('signed out: club floor', '/api/public/venue/123', 'pages/api/public/venue/[id].js', pacedStreams(paced.CLUB_FLOOR_REFRESH), GET),
        surface('signed out: reels reports', '/api/reels/delivery-metrics', 'pages/api/reels/delivery-metrics.js', [byHand(reels.REELS_MOBILE_BUDGETS.maxTelemetryEventsPerSession)]),
    ];
}

// ── people ──────────────────────────────────────────────────────────────────
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
function signIn(count) {
    const kid = 'crowd-rehearsal-key';
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    resetSigningKeysForTest();
    assert.equal(installSigningKeys({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256', use: 'sig' }] }), 1);
    return Array.from({ length: count }, (_, n) => {
        const signed = `${b64({ alg: 'ES256', typ: 'JWT', kid })}.${b64({ sub: `00000000-0000-4000-9000-${String(n + 1).padStart(12, '0')}`, role: 'authenticated', exp: START / 1000 + 86_400 })}`;
        return `Bearer ${signed}.${crypto.sign('sha256', Buffer.from(signed), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
    });
}
const ROOM_ADDRESS = '198.51.100.20';
const person = (authorization, address) => ({ authorization, address });
const seat = n => (n < IN_THE_ROOM ? ROOM_ADDRESS : `203.0.113.${n - IN_THE_ROOM + 1}`);
const request = (who, s) => ({ url: s.url, headers: { 'x-real-ip': who.address, ...(who.authorization && !s.beacon ? { authorization: who.authorization } : {}) } });

/** The limiter reads Date.now(): replaced for one synchronous run, counts empty before and after. */
function withClock(run) {
    const realNow = Date.now;
    const clock = { at: START };
    resetRateLimitCountsForTest();
    try { Date.now = () => clock.at; return run(clock); } finally { Date.now = realNow; resetSigningKeysForTest(); resetRateLimitCountsForTest(); }
}

/** Everybody at once, in time order. `groups`: { who, people, surfaces, speed }. Returns refusals per group and surface. */
function evening(clock, groups, until = EVENING_MS) {
    const calls = [];
    const refused = new Map();
    for (const { who, people, surfaces, speed = 1 } of groups) {
        for (const s of surfaces) {
            const requests = people.map(p => request(p, s));
            for (const stream of s.streams) for (const at of stream(speed)) if (at < until) calls.push({ at, s, who, requests });
        }
    }
    calls.sort((a, b) => a.at - b.at);
    let sent = 0;
    for (const { at, s, who, requests } of calls) {
        clock.at = START + at;
        for (const req of requests) {
            sent += 1;
            // a sample past its cap is answered 202 and told to nobody (RATELIMIT-SAMPLED-1)
            if (!s.count(req).ok && !s.count.sampled) refused.set(`${who}: ${s.name}`, (refused.get(`${who}: ${s.name}`) || 0) + 1);
        }
    }
    return { sent, refused, lines: [...refused].map(([where, n]) => `${where}: ${n} refused`) };
}

// ── the evening ─────────────────────────────────────────────────────────────
test(`a busy evening: ${PLAYERS} players in four tabs each, a signed-out room, and everyone reloading at once: nobody real is refused, the abuser is`, async () => {
    const surfaces = await playerSurfaces();
    const signingUp = roomSurfaces();
    withClock((clock) => {
        const tokens = signIn(PLAYERS + 1);
        const abuser = person(tokens[PLAYERS], ROOM_ADDRESS);
        const { lines, refused, sent } = evening(clock, [
            { who: 'player', people: tokens.slice(0, PLAYERS).map((token, n) => person(token, seat(n))), surfaces },
            { who: 'signed out', people: Array.from({ length: SIGNED_OUT_ROOM_PEOPLE }, () => person(null, ROOM_ADDRESS)), surfaces: signingUp },
            // one account sending each route's own cap several times over, from the same room
            { who: 'abuser', people: [abuser], surfaces: surfaces.filter(s => !s.beacon).map(s => ({ ...s, streams: [byHand(s.count.max * ABUSE)] })) },
        ]);
        assert.deepEqual(lines.filter(line => !line.startsWith('abuser')), [], 'real people refused at the pace the pages are built to');
        const caught = new Set([...refused.keys()].filter(key => key.startsWith('abuser')));
        assert.deepEqual(surfaces.filter(s => !s.beacon && !caught.has(`abuser: ${s.name}`)).map(s => s.name), [], `never refused at ${ABUSE}x the cap`);
        assert.ok(sent > 1_000_000, `only ${sent} calls: the crowd did not turn up`);
    });
});


// ── one counter, one feature ────────────────────────────────────────────────
// Surfaces that are meant to draw on one counter. The evening above proves
// that everything in a group fits together.
const SHARED_ON_PURPOSE = [
    ['badges: hidden feed tab', 'badges: hidden games tab', 'badges: opened by hand', 'badges: tab in front', 'club arena: messages badge'],
    ['feed: who is online', 'messenger: who is online'],
];

test('no two features share a counter by accident', async () => {
    const surfaces = await playerSurfaces();
    withClock(() => {
        const [token] = signIn(1);
        const left = (s, before) => {
            resetRateLimitCountsForTest();
            if (before) before.count(request(person(token, ROOM_ADDRESS), before));
            return s.count(request(person(token, ROOM_ADDRESS), s)).remaining;
        };
        const partners = surfaces.map(s => surfaces.filter(other => other !== s && left(s, other) !== left(s)).map(other => other.name));
        const groups = new Set(surfaces.map((s, i) => (partners[i].length ? JSON.stringify([s.name, ...partners[i]].sort()) : null)).filter(Boolean));
        assert.deepEqual([...groups].map(group => JSON.parse(group)).sort(), SHARED_ON_PURPOSE,
            'these surfaces use up each other\'s allowance: give them separate scopes, or size one budget for all of them and record it here');
    });
});

test('a flood from the card room\'s address, with and without made-up tokens, refuses nobody who is signed in there', async () => {
    const surfaces = (await playerSurfaces()).filter(s => !s.beacon);
    withClock((clock) => {
        const players = signIn(IN_THE_ROOM).map(token => person(token, ROOM_ADDRESS));
        const flood = [person(null, ROOM_ADDRESS), ...Array.from({ length: 50 }, (_, n) => person(`Bearer ${'x'.repeat(40)}${String(n).padStart(8, '0')}`, ROOM_ADDRESS))];
        const { lines, refused } = evening(clock, [
            { who: 'flood', people: flood, surfaces: surfaces.map(s => ({ ...s, streams: [every(MINUTE / s.count.max)] })) },
            { who: 'player', people: players, surfaces },
        ], MINUTE);
        assert.deepEqual(lines.filter(line => line.startsWith('player')), []);
        assert.deepEqual(surfaces.filter(s => !refused.has(`flood: ${s.name}`)).map(s => s.name), [], 'the flood itself must be refused');
        // Said plainly: people who are signed OUT share the flooded counter and are
        // refused with it. Nothing tells them apart from the flood.
    });
});

// ── the rehearsal has teeth ─────────────────────────────────────────────────
test('put back, each original defect empties a seat', async () => {
    const surfaces = await playerSurfaces();
    const signingUp = roomSurfaces();
    const withLimit = (list, name, limit) => list.map(s => (s.name === name ? { ...s, count: req => rateLimit(req, limit) } : s));
    const refusedWith = (groups, forgetKeys = false) => withClock((clock) => {
        const tokens = signIn(IN_THE_ROOM);
        if (forgetKeys) resetSigningKeysForTest();
        return evening(clock, groups(tokens.map(token => person(token, ROOM_ADDRESS)))).lines.map(line => line.replace(/: \d+ refused$/, ''));
    });
    const strangers = Array.from({ length: SIGNED_OUT_ROOM_PEOPLE }, () => person(null, ROOM_ADDRESS));
    // the 2026-12-20 messenger report: saves on the generic write cap
    assert.deepEqual(refusedWith(players => [{ who: 'player', people: players.slice(0, 2), surfaces: withLimit(surfaces, 'messenger: save draft and position', LIMITS.write) }]),
        ['player: messenger: save draft and position']);
    // a cap sized for one person, met by a room
    assert.deepEqual(refusedWith(() => [{ who: 'signed out', people: strangers, surfaces: withLimit(signingUp, 'sign up: name check', paced.SIGNUP_ALIAS_CHECK.limit) }]),
        ['signed out: sign up: name check']);
    // signed-in players counted by the address they share instead of by account
    assert.ok(refusedWith(players => [{ who: 'player', people: players, surfaces: surfaces.filter(s => s.name.startsWith('trivia: nightly')) }], true).includes('player: trivia: nightly round'));
});

test('a refused read receipt waits for the time the server named, and a newer one replaces a waiting one', async () => {
    let now = 0;
    const waits = [];
    const wait = async (ms) => { waits.push(ms); now += ms; };
    const pace = receipts.createReadReceiptPace({ now: () => now });
    let calls = 0;
    const saved = await persistReadWithRetry(async () => { if (calls++ === 0) throw Object.assign(new Error('refused'), { status: 429, retryAfterMs: 41_000 }); return 'saved'; }, { pace, wait, conversationId: 'a' });
    assert.deepEqual([saved.ok, waits], [true, [41_000]]);

    now += MINUTE * 2;
    for (let i = 0; i < receipts.READ_RECEIPT_BURST; i++) assert.equal(pace.claim(`opened-${i}`).delayMs, 0, 'opening conversations is not slowed');
    const older = pace.claim('a');
    const newer = pace.claim('a');
    assert.equal(older.delayMs, receipts.READ_RECEIPT_MIN_GAP_MS);
    assert.equal(older.superseded, true);
    assert.equal(newer.slot, older.slot, 'the newer receipt takes the waiting one\'s turn, so a busy chat never pushes it back');
});

// ── the two sign-up counters kept in Postgres ───────────────────────────────
test('a signed-out room can sign up and check its promo code inside the database-counted caps', async () => {
    assert.ok(FRONT_DOOR_ACTIONS.signup.address.max >= SIGNED_OUT_ROOM_PEOPLE, 'one new account per person in the room');
    const counts = new Map();
    const db = { rpc: async (_name, { p_key: key, p_limit: limit }) => { counts.set(key, (counts.get(key) || 0) + 1); return { data: counts.get(key) <= limit, error: null }; } };
    const res = { setHeader() {}, status() { return this; }, json() {} };
    const check = () => applyDurableRateLimit(db, res, promoCheckLimit('a:card-room'));
    for (let call = 0; call < PROMO_CHECKS_PER_PERSON * SIGNED_OUT_ROOM_PEOPLE; call++) assert.equal(await check(), true);
    assert.equal(await check(), false, 'one more than the room is refused');
});
