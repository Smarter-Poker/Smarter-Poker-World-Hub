/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DYNAMIC VENUES SITEMAP GENERATOR - /sitemap-venues.xml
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
import {
  buildClubMicrositeUrls,
  buildClubSeriesSitemapUrls,
} from '../src/lib/seo/buildClubMicrositeUrls.mjs';

export async function getServerSideProps({ req, res }) {
  const [homeGameUrls, pokerVenueUrls, clubMicrositeUrls, clubSeriesUrls, tournamentIntent] = await Promise.all([
    buildHomeGameUrls(),
    buildPokerVenueUrls(),
    buildClubMicrositeUrls(),
    typeof buildClubSeriesSitemapUrls === 'function' ? buildClubSeriesSitemapUrls() : Promise.resolve([]),
    // Tournament landing pages that exist this week (intentPages.mjs). An
    // incomplete schedule read lists none rather than a page that may 404.
    fetchTournamentIntentInventory({ origin: requestOrigin(req) }).catch(() => ({ complete: false, pages: [] })),
  ]);

  const allUrls = [
    ...homeGameUrls,
    ...pokerVenueUrls,
    ...clubMicrositeUrls,
    ...clubSeriesUrls,
    ...tournamentIntent.pages.map((page) => ({ path: page.path, priority: '0.6', changefreq: 'daily' })),
  ];
  if (allUrls.length === 0) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '600');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/plain');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.write('Venues sitemap temporarily unavailable');
    res.end();
    return { props: {} };
  }

  const sitemap = generateSitemapXml(allUrls);

  res.setHeader('Content-Type', 'text/xml');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400');
  sendSitemapXmlResponse(req, res, sitemap);

  return { props: {} };
}

export default function VenuesSitemap() {
  return null;
}
