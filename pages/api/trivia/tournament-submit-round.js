/**
 * POST /api/trivia/tournament-submit-round - retired (legacy tournament round grader).
 *
 * It graded and wrote rounds of the pre-Phase 6 bracket
 * (trivia_tournament_rounds, last row 2026-02-12). The fenced nightly engine
 * grades through /api/trivia/nightly/play, and nothing calls this route; an
 * uncalled write path is still a write path.
 *
 * Database-free 410 tombstone, same shape as tournament-lifecycle.js: see
 * src/lib/trivia/retiredRoute.mjs.
 */
import { sendRetiredTriviaRoute } from '../../../src/lib/trivia/retiredRoute.mjs';

export default function handler(req, res) {
    return sendRetiredTriviaRoute(req, res, {
        route: '/api/trivia/tournament-submit-round',
        methods: ['POST'],
        error: 'legacy_tournament_submit_round_retired',
        replacement: '/api/trivia/nightly/play',
    });
}
