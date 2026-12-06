/**
 * GET /api/trivia/quiz-feed.xml
 *
 * Edge-cached RSS 2.0 syndication feed for Smarter.Poker's public interactive
 * poker quiz library so blogs, newsletters, and Discord bots can syndicate
 * verified poker quizzes with backlinks to smarter.poker.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { buildQuizFeedRssXml } from '../../../src/lib/trivia/quizFeedBuilders.mjs';

export default function handler(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(405).end('Method Not Allowed');
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return undefined;

    res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400');
    if (req.method === 'HEAD') {
        return res.status(200).end();
    }
    return res.status(200).send(buildQuizFeedRssXml());
}
