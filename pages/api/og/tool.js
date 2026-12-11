/**
 * Dynamic SVG OpenGraph Social Card Endpoint for Smarter.Poker Calculators & Authority Hubs
 * GET /api/og/tool?title=...&subtitle=...&metric=...&badge=...
 *
 * Returns a crisp, high-contrast 1200x630 SVG social preview card styled in the
 * Smarter.Poker dark casino gold/cyan aesthetic.
 */
import { TOOL_OG_CATALOG, renderOgCardSvg, renderToolOgCard } from '../seo/badge.js';
import { withVenueStats } from '../../../src/lib/venueClaims.mjs';
import { getVenueStats } from '../../../src/lib/server/venueStats.mjs';

export { TOOL_OG_CATALOG, renderOgCardSvg, renderToolOgCard };

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  // The default subtitle states one live room-count read (snapshot fallback), as /api/ai/facts does.
  const venueStats = await getVenueStats();
  const svg = withVenueStats(venueStats, () => renderToolOgCard(req, null));
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
  return res.status(200).send(svg);
}
