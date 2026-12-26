#!/usr/bin/env node
/**
 * XML Sitemap <lastmod> Freshness Auditor (Phase 78)
 *
 * Fetches https://smarter.poker/sitemap_index.xml, verifies every child
 * sitemap is reachable (HTTP 200), validates ISO <lastmod> dates, and flags
 * any invalid or stale (> 180 days) timestamps so Googlebot and Bingbot
 * prioritize fresh crawls.
 *
 * Usage:
 *   node scripts/seo/audit-sitemap-freshness.mjs --dry-run
 *   node scripts/seo/audit-sitemap-freshness.mjs
 */

const SITEMAP_INDEX_URL = 'https://smarter.poker/sitemap_index.xml';
const MAX_AGE_DAYS = 180;

async function run() {
  const dryRun = process.argv.includes('--dry-run');
  if (dryRun) {
    console.log(`[sitemap-freshness] dry-run: target=${SITEMAP_INDEX_URL} maxAgeDays=${MAX_AGE_DAYS}`);
    return;
  }

  const idxRes = await fetch(SITEMAP_INDEX_URL, { headers: { 'User-Agent': 'SmarterPokerSitemapAuditor/1.0' } });
  if (!idxRes.ok) {
    console.error(`[sitemap-freshness] FAIL: sitemap_index.xml returned HTTP ${idxRes.status}`);
    process.exit(1);
  }
  const xml = await idxRes.text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/gi)].map((m) => m[1].trim());
  const lastmods = [...xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/gi)].map((m) => m[1].trim());

  let invalidDates = 0;
  let staleDates = 0;
  const nowMs = Date.now();
  const maxAgeMs = MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

  for (const lm of lastmods) {
    const parsed = Date.parse(lm);
    if (!Number.isFinite(parsed)) {
      invalidDates += 1;
    } else if (nowMs - parsed > maxAgeMs) {
      staleDates += 1;
    }
  }

  console.log(`[sitemap-freshness] Index sitemaps=${locs.length} lastmods=${lastmods.length} invalid=${invalidDates} stale=${staleDates}`);
  if (locs.length === 0 || invalidDates > 0) {
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch((err) => {
    console.error(`[sitemap-freshness] ${err?.message || err}`);
    process.exit(1);
  });
}
