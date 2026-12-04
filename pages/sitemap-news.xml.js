/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DYNAMIC NEWS & ARTICLES SITEMAP GENERATOR — /sitemap-news.xml
 * ═══════════════════════════════════════════════════════════════════════════════
 * Dedicated segmented sitemap for published Smarter.Poker news articles
 * (/hub/article?id=<uuid>) with real publication/update <lastmod> timestamps
 * and Google News <news:news> annotations for articles published within 48h.
 * Serves at https://smarter.poker/sitemap-news.xml
 */

import {
  buildNewsArticleUrls,
  generateNewsSitemapXml,
  sendSitemapXmlResponse,
} from '../src/lib/seo/sitemapBuilders.mjs';

export async function getServerSideProps({ req, res }) {
  const articles = await buildNewsArticleUrls();
  if (!Array.isArray(articles) || articles.length === 0) {
    // Never emit or cache an empty 200 sitemap on transient DB failure —
    // a 503 tells search engines to retry without de-indexing live articles.
    res.statusCode = 503;
    res.setHeader('Retry-After', '600');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/plain');
    res.write('News sitemap temporarily unavailable');
    res.end();
    return { props: {} };
  }
  const xml = generateNewsSitemapXml(articles);

  res.setHeader('Content-Type', 'text/xml');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400');
  sendSitemapXmlResponse(req, res, xml);

  return { props: {} };
}

export default function NewsSitemap() {
  return null;
}
