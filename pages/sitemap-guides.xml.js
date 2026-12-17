/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FIELD GUIDES SITEMAP -- /sitemap-guides.xml
 * ═══════════════════════════════════════════════════════════════════════════════
 * Every page under /guides: the tool articles, the feature articles for every
 * World Hub and Poker Arena screen, the manual, the practical questions and
 * the research pages. Built from the same file list that generates the pages
 * (src/lib/guides/content.mjs), so the sitemap and the site cannot disagree.
 * Serves at https://smarter.poker/sitemap-guides.xml
 */

import { generateSitemapXml, sendSitemapXmlResponse } from '../src/lib/seo/sitemapBuilders.mjs';

export async function getServerSideProps({ req, res }) {
  const { listGuideRoutes, guideSource } = await import('../src/lib/guides/content.mjs');
  const source = guideSource();
  const lastmod = source && source.synced_at ? source.synced_at : undefined;
  const urls = listGuideRoutes().map(({ file, route }) => ({
    path: route,
    lastmod,
    changefreq: 'monthly',
    priority: /(^|\/)README\.md$/.test(file) || file === 'topics.md' ? '0.6' : '0.5',
  }));
  res.setHeader('Content-Type', 'text/xml');
  sendSitemapXmlResponse(req, res, generateSitemapXml(urls));
  return { props: {} };
}

export default function GuidesSitemap() {
  return null;
}
