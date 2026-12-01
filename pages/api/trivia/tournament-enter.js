/**
 * POST /api/trivia/tournament-enter - retired (legacy tournament entry alias).
 *
 * It had been a thin alias for the nightly 'enter' action since Phase 6, and
 * nothing in pages/, src/, scripts/, e2e/ or the workers repo calls it: the
 * lobby enters through /api/trivia/nightly/enter. A second public door onto
 * the same diamond hold is one more thing to keep consistent and nothing to
 * gain.
 *
 * Database-free 410 tombstone, same shape as tournament-lifecycle.js: see
 * src/lib/trivia/retiredRoute.mjs.
 */
import { sendRetiredTriviaRoute } from '../../../src/lib/trivia/retiredRoute.mjs';

export default function handler(req, res) {
    return sendRetiredTriviaRoute(req, res, {
        route: '/api/trivia/tournament-enter',
        methods: ['POST'],
        error: 'legacy_tournament_entry_retired',
        replacement: '/api/trivia/nightly/enter',
    });
}
