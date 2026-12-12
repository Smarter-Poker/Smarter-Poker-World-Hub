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
import {
  SERIES_2027_BASE_PATH,
  SERIES_2027_SCHEDULES,
} from '../src/content/guides/series2027Schedules';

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

  const series2027Urls = [
    { path: SERIES_2027_BASE_PATH, priority: '0.9', changefreq: 'weekly' },
    ...SERIES_2027_SCHEDULES.map((s) => ({
      path: `${SERIES_2027_BASE_PATH}/${s.slug}`,
      priority: '0.85',
      changefreq: 'weekly',
    })),
  ];

  const sitemap = generateSitemapXml([
    ...series2027Urls,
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
