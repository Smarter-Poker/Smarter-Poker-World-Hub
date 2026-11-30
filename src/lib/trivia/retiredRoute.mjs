/**
 * Database-free 410 tombstone for a retired Trivia HTTP route.
 *
 * Same shape as the tombstones in pages/api/trivia/tournament-lifecycle.js and
 * pages/api/cron/trivia-tournament-tick.js: method check, no-store, one
 * structured `[trivia-retired-route]` provider-log line with
 * event 'retired_route_invoked', then 410 Gone naming the replacement. No
 * database client is created, so a retired route can never read or write a
 * row again, whatever flag a deployment carries.
 *
 * The answer is the same for every caller and every release state, so it
 * reveals nothing; player-facing routes therefore answer without asking for
 * the operator secret the cron-facing tombstones require.
 */

export const RETIRED_ROUTE_LOG_TAG = '[trivia-retired-route]';

export function sendRetiredTriviaRoute(req, res, { route, methods, error, replacement }) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    const allowed = Array.isArray(methods) && methods.length > 0 ? methods : ['GET'];
    if (!allowed.includes(req?.method)) {
        res.setHeader('Allow', allowed.join(', '));
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    console.warn(RETIRED_ROUTE_LOG_TAG, JSON.stringify({
        event: 'retired_route_invoked',
        route,
        method: req.method,
        replacement,
        occurred_at: new Date().toISOString(),
    }));
    return res.status(410).json({ success: false, error, replacement });
}
