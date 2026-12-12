/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APP & CLUB COMPARISONS SITEMAP -- /sitemap-compare.xml
 * ═══════════════════════════════════════════════════════════════════════════════
 * Dedicated segmented sitemap for all poker app comparisons, platform versus
 * teardowns, commercial Best Free Category Hubs, and venue comparative analyses
 * with deterministic lastmod.
 * Serves at https://smarter.poker/sitemap-compare.xml
 */

import {
  COMPARE_PAGES,
  generateSitemapXml,
  sendSitemapXmlResponse,
} from '../src/lib/seo/sitemapBuilders.mjs';

export async function getServerSideProps({ req, res }) {
  const seen = new Set();
  const uniqueCompareUrls = COMPARE_PAGES.filter((entry) => {
    const key = entry?.path || entry?.loc || '';
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const sitemap = generateSitemapXml(uniqueCompareUrls);

  res.setHeader('Content-Type', 'text/xml');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400');
  sendSitemapXmlResponse(req, res, sitemap);

  return { props: {} };
}

export default function CompareSitemap() {
  return null;
}
