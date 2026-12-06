/**
 * GET /api/trivia/quiz-feed.json
 *
 * Edge-cached JSON syndication feed of the Smarter.Poker free interactive
 * poker quiz library (30 topics), including daily featured rotation,
 * markdown mirror URLs, and iframe embed endpoints. Zero DB writes.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { buildQuizFeedJson } from '../../../src/lib/trivia/quizFeedBuilders.mjs';

export default function handler(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return undefined;

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400');

    if (req.method === 'HEAD') {
        return res.status(200).end();
    }

    return res.status(200).json(buildQuizFeedJson());
}
