// Poker table client: how often an open table calls the engine routes, and
// how many calls the server must therefore accept. One source for both sides.
//
// 2026-12-20 root causes:
//   1. Table chat and the presence heartbeat went through the same route
//      (/api/poker/engine/connect) and the same 20-a-minute counter. Each
//      open table sends a heartbeat every TABLE_HEARTBEAT_MS, so chat was
//      refused after about 14 lines a minute at one table, and the refused
//      line was never shown to the person who typed it. With all
//      MAX_OPEN_TABLES tables open the heartbeats alone (24 a minute) were
//      over the cap, so presence beats were refused too.
//   2. /api/poker/engine/state was capped at 120 a minute for the account,
//      but every table re-reads its state after each action at that table.
//      Four busy tables are built to ask more often than that, and a refused
//      read on your own turn means no action buttons.
//
// TABLE-REQUEST-BUDGET-1: the caps below are computed from the client's own
// pacing. Change the pacing and the caps follow;
// __tests__/social-reels-table-request-caps.law.test.mjs fails if the client
// or the engine stops matching these numbers.
//
// Nothing here changes how a hand is played: these are limiter arguments.

import { mostCallsInWindow } from '../requestPace/windowCeiling.mjs';

export const TABLE_REQUEST_WINDOW_MS = 60_000;

/** One presence heartbeat per open table (src/hooks/useTableConnection.js). */
export const TABLE_HEARTBEAT_MS = 10_000;

/** The most tables one person can have open (src/hooks/useMultiTable.js). */
export const MAX_OPEN_TABLES = 4;

const perWindow = everyMs => mostCallsInWindow(everyMs, TABLE_REQUEST_WINDOW_MS);

/** Timer heartbeats from every open table in one window. */
export const HEARTBEAT_CEILING = MAX_OPEN_TABLES * perWindow(TABLE_HEARTBEAT_MS);

/**
 * Presence calls a person causes directly, per open table, in one window:
 * returning to the tab or coming back online sends one heartbeat from each
 * table, and leaving a table sends one disconnect.
 */
export const PRESENCE_EVENTS_PER_TABLE = 10;

/**
 * Chat lines one person types in a window, across their tables. Human
 * paced: one line every two seconds, sustained for the whole minute.
 */
export const TABLE_CHAT_PER_WINDOW = 30;

/**
 * The fastest the engine lets a seat act: the floor on a Horse's think time
 * (src/lib/poker-engine/brain/router.js and brain/core.js clamp to it).
 * Actions at one table are sequential, so this bounds actions per window.
 */
export const MIN_ACTION_GAP_MS = 800;

/**
 * State reads one action can cause at one table: the re-read after the
 * action itself, and one for what the action led to (your own turn, a new
 * street, the showdown or the next hand).
 */
export const STATE_READS_PER_ACTION = 2;

export const STATE_READ_CEILING = MAX_OPEN_TABLES * perWindow(MIN_ACTION_GAP_MS) * STATE_READS_PER_ACTION;

/**
 * Each open tournament table re-reads the tournament (level, clock, break)
 * on this timer (src/components/poker/LivePokerTable.jsx). 2026-12-21: the
 * route was typed in at 30 a minute for the account, but four open
 * tournament tables poll 48 times a minute, and registering or rebuying is
 * counted on the same route. A refused poll leaves the level clock stale.
 */
export const TOURNAMENT_STATE_POLL_MS = 5_000;

/** Tournament calls a person makes directly in one window: register, rebuy, add-on, unregister. */
export const TOURNAMENT_DIRECT_CALLS_PER_WINDOW = 12;

/** Caps per minute, in the shape src/lib/poker-engine/RateLimiter.js keys them. */
export const TABLE_ENDPOINT_LIMITS = Object.freeze({
    'poker/engine/tournament': MAX_OPEN_TABLES * perWindow(TOURNAMENT_STATE_POLL_MS) + TOURNAMENT_DIRECT_CALLS_PER_WINDOW,
    // Heartbeat, disconnect and the stats read. Chat has its own counter.
    'poker/engine/connect': HEARTBEAT_CEILING + MAX_OPEN_TABLES * PRESENCE_EVENTS_PER_TABLE,
    'poker/engine/chat': TABLE_CHAT_PER_WINDOW,
    'poker/engine/state': STATE_READ_CEILING,
});

/** Which counter a call to /api/poker/engine/connect is charged to. */
export function connectLimitKey(method, type) {
    return method === 'POST' && type === 'chat' ? 'poker/engine/chat' : 'poker/engine/connect';
}
