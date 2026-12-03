/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DYNAMIC SERIES SITEMAP GENERATOR — /sitemap-series.xml
 * ═══════════════════════════════════════════════════════════════════════════════
 * Dedicated segmented sitemap for all poker tournament series, festivals,
 * and major tour detail routes with real evidence scrape lastmod timestamps.
 * Serves at https://smarter.poker/sitemap-series.xml
 */

import {
  buildPokerEventDetailUrls,
  generateSitemapXml,
  sendSitemapXmlResponse,
} from '../src/lib/seo/sitemapBuilders.mjs';

export async function getServerSideProps({ req, res }) {
  const pokerEventDetailUrls = await buildPokerEventDetailUrls();
  if (!Array.isArray(pokerEventDetailUrls) || pokerEventDetailUrls.length === 0) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '600');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/plain');
    res.write('Series sitemap temporarily unavailable');
    res.end();
    return { props: {} };
  }

  const sitemap = generateSitemapXml([
    ...pokerEventDetailUrls,
  ]);

  res.setHeader('Content-Type', 'text/xml');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400');
  sendSitemapXmlResponse(req, res, sitemap);

  return { props: {} };
}

export default function SeriesSitemap() {
  return null;
}
