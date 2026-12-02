/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DYNAMIC VENUES SITEMAP GENERATOR — /sitemap-venues.xml
 * ═══════════════════════════════════════════════════════════════════════════════
 * Dedicated segmented sitemap for all physical poker card rooms, casinos,
 * state & city location discovery routes, and home games.
 * Serves at https://smarter.poker/sitemap-venues.xml
 */

import {
  buildHomeGameUrls,
  buildPokerVenueUrls,
  generateSitemapXml,
  sendSitemapXmlResponse,
} from '../src/lib/seo/sitemapBuilders.mjs';
import { fetchTournamentIntentInventory, requestOrigin } from '../src/lib/poker-near-me/intentPagesServer.mjs';

export async function getServerSideProps({ req, res }) {
  const [homeGameUrls, pokerVenueUrls, tournamentIntent] = await Promise.all([
    buildHomeGameUrls(),
    buildPokerVenueUrls(),
    // Tournament landing pages that exist this week (intentPages.mjs). An
    // incomplete schedule read lists none rather than a page that may 404.
    fetchTournamentIntentInventory({ origin: requestOrigin(req) }).catch(() => ({ complete: false, pages: [] })),
  ]);

  const sitemap = generateSitemapXml([
    ...homeGameUrls,
    ...pokerVenueUrls,
    ...tournamentIntent.pages.map((page) => ({ path: page.path, priority: '0.6', changefreq: 'daily' })),
  ]);

  res.setHeader('Content-Type', 'text/xml');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400');
  sendSitemapXmlResponse(req, res, sitemap);

  return { props: {} };
}

export default function VenuesSitemap() {
  return null;
}
