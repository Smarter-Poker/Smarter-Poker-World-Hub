/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FIELD GUIDES SITEMAP -- /sitemap-guides.xml
 * ═══════════════════════════════════════════════════════════════════════════════
 * Every page under /guides. This page renders on each request, so it imports
 * its route list (routes.json, written by scripts/sync-guides-content.mjs
 * from the same bundle that generates the pages) instead of reading files by
 * path: a serverless function contains only what the bundler sees imported.
 * Reading bundle.json by path here returned 500 in production on 2026-12-17.
 * Serves at https://smarter.poker/sitemap-guides.xml
 */

import { generateSitemapXml, sendSitemapXmlResponse } from '../src/lib/seo/sitemapBuilders.mjs';
import GUIDE_ROUTES from '../src/content/field-guides/routes.json';
import GUIDE_SOURCE from '../src/content/field-guides/SOURCE.json';

export async function getServerSideProps({ req, res }) {
  const lastmod = GUIDE_SOURCE && GUIDE_SOURCE.synced_at ? GUIDE_SOURCE.synced_at : undefined;
  const urls = GUIDE_ROUTES.map(({ route, index }) => ({
    path: route,
    lastmod,
    changefreq: 'monthly',
    priority: index ? '0.6' : '0.5',
  }));
  res.setHeader('Content-Type', 'text/xml');
  sendSitemapXmlResponse(req, res, generateSitemapXml(urls));
  return { props: {} };
}

export default function GuidesSitemap() {
  return null;
}
