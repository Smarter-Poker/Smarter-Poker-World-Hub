/**
 * GET /api/trivia/daily - retired (legacy anonymous Daily question route).
 *
 * Nothing calls it: the Daily plays through /api/trivia/session-start
 * (trivia_start_solo_session_v3 builds the day's roster snapshot itself). It
 * was an anonymous GET that could run the v1 roster builder and stamp the
 * Daily date onto question rows, and its outer catch answered 200 success:true
 * with invented placeholder questions, so a database outage looked like a
 * working Daily to every monitor.
 *
 * Database-free 410 tombstone, same shape as tournament-lifecycle.js: see
 * src/lib/trivia/retiredRoute.mjs.
 */
import { sendRetiredTriviaRoute } from '../../../src/lib/trivia/retiredRoute.mjs';

export default function handler(req, res) {
    return sendRetiredTriviaRoute(req, res, {
        route: '/api/trivia/daily',
        methods: ['GET'],
        error: 'legacy_daily_route_retired',
        replacement: '/api/trivia/session-start',
    });
}
