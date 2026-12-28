/**
 * GET /api/feeds/home-games.xml
 *
 * Edge-cached RSS 2.0 syndication feed for Smarter.Poker Home Games &
 * Club Commander Home Game Software resources.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { HOME_GAMES_FEED_ITEMS, buildHomeGamesRssXml } from '../../../src/lib/home-games/homeGameSolvers.mjs';

export { HOME_GAMES_FEED_ITEMS, buildHomeGamesRssXml };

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
  return res.status(200).send(buildHomeGamesRssXml());
}
