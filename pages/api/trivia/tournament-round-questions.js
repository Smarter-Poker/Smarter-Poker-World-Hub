/**
 * GET, POST /api/trivia/tournament-round-questions - retired (legacy tournament round question server).
 *
 * It served rounds of the pre-Phase 6 bracket (trivia_tournament_rounds,
 * last row 2026-02-12). The fenced nightly engine serves its questions
 * through /api/trivia/nightly/play, and nothing calls this route.
 *
 * Database-free 410 tombstone, same shape as tournament-lifecycle.js: see
 * src/lib/trivia/retiredRoute.mjs.
 */
import { sendRetiredTriviaRoute } from '../../../src/lib/trivia/retiredRoute.mjs';

export default function handler(req, res) {
    return sendRetiredTriviaRoute(req, res, {
        route: '/api/trivia/tournament-round-questions',
        methods: ['GET', 'POST'],
        error: 'legacy_tournament_round_questions_retired',
        replacement: '/api/trivia/nightly/play',
    });
}
