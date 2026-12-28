/**
 * GET /api/feeds/home-games.json
 *
 * Edge-cached JSON Feed 1.1 syndication feed mirroring /api/feeds/home-games.xml
 * from the exact same HOME_GAMES_FEED_ITEMS source of truth.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { HOME_GAMES_FEED_ITEMS, buildHomeGamesJsonFeed } from '../../../src/lib/home-games/homeGameSolvers.mjs';

export { HOME_GAMES_FEED_ITEMS, buildHomeGamesJsonFeed };

export default function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(405).end('Method Not Allowed');
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return undefined;

  res.setHeader('Content-Type', 'application/feed+json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400');
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'HEAD') {
    return res.status(200).end();
  }
  return res.status(200).json(buildHomeGamesJsonFeed());
}
