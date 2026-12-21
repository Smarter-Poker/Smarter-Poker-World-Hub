#!/usr/bin/env node
/**
 * scripts/seo/verify-sitemap-zero-redirects.mjs
 *
 * Post-deploy live production canary verifying that:
 * 1. https://smarter.poker/sitemap_index.xml and all child sitemaps return HTTP 200.
 * 2. Sampled URLs from every child sitemap + all Club Commander B2B routes + daily
 *    tournament filter hubs return HTTP 200 with ZERO 3xx redirects and ZERO 4xx/5xx.
 *
 * Usage:
 *   node scripts/seo/verify-sitemap-zero-redirects.mjs
 *   node scripts/seo/verify-sitemap-zero-redirects.mjs --origin https://smarter.poker --sample 15
 */

const args = process.argv.slice(2);
const originIdx = args.indexOf('--origin');
const sampleIdx = args.indexOf('--sample');
const ORIGIN = (originIdx >= 0 && args[originIdx + 1] ? args[originIdx + 1] : 'https://smarter.poker').replace(/\/$/, '');
const SAMPLE_PER_SITEMAP = Math.max(5, Math.min(100, Number(sampleIdx >= 0 ? args[sampleIdx + 1] : 15) || 15));

async function probeUrl(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', redirect: 'manual' });
    return { url, status: res.status, location: res.headers.get('location') || '' };
  } catch (err) {
    return { url, status: 0, location: err.message };
  }
}

async function main() {
  const idxUrl = `${ORIGIN}/sitemap_index.xml`;
  const idxRes = await fetch(idxUrl, { redirect: 'manual' });
  if (idxRes.status !== 200) {
    console.error(`[sitemap-canary] FAIL: ${idxUrl} returned ${idxRes.status}`);
    process.exit(1);
  }
  const idxXml = await idxRes.text();
  const sitemaps = [...idxXml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  if (sitemaps.length === 0) {
    console.error('[sitemap-canary] FAIL: sitemap_index.xml contained 0 child sitemaps');
    process.exit(1);
  }

  const urlsToProbe = new Set([
    `${ORIGIN}/club-commander`,
    `${ORIGIN}/club-commander/pricing`,
    `${ORIGIN}/club-commander/room-audit`,
    `${ORIGIN}/club-commander/embeds`,
    `${ORIGIN}/club-commander/blind-structures`,
    `${ORIGIN}/club-commander/payout-structures`,
    `${ORIGIN}/club-commander/2027-cardroom-benchmark`,
    `${ORIGIN}/club-commander/international`,
    `${ORIGIN}/club-commander/states/texas`,
    `${ORIGIN}/club-commander/cities/las-vegas`,
    `${ORIGIN}/es/club-commander`,
    `${ORIGIN}/pt/club-commander`,
    `${ORIGIN}/daily-tournaments/tonight`,
    `${ORIGIN}/daily-tournaments/plo`,
    `${ORIGIN}/daily-tournaments/guaranteed`,
    `${ORIGIN}/daily-tournaments/seniors`,
  ]);

  const failures = [];
  for (const sm of sitemaps) {
    const r = await fetch(sm, { redirect: 'manual' });
    if (r.status !== 200) {
      failures.push({ url: sm, status: r.status, location: r.headers.get('location') || '' });
      continue;
    }
    const xml = await r.text();
    const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
    const step = Math.max(1, Math.floor(locs.length / SAMPLE_PER_SITEMAP));
    for (let i = 0; i < locs.length && i < step * SAMPLE_PER_SITEMAP; i += step) {
      urlsToProbe.add(locs[i]);
    }
  }

  const list = [...urlsToProbe];
  const CONC = 16;
  let cursor = 0;
  async function worker() {
    while (cursor < list.length) {
      const target = list[cursor++];
      const result = await probeUrl(target);
      if (result.status !== 200) {
        failures.push(result);
      }
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));

  console.log(`[sitemap-canary] Checked ${sitemaps.length} child sitemaps & ${list.length} URLs on ${ORIGIN}: ${list.length - failures.length}/${list.length} HTTP 200`);
  if (failures.length > 0) {
    for (const f of failures) {
      console.error(`  FAIL ${f.status} ${f.url}${f.location ? ` -> ${f.location}` : ''}`);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[sitemap-canary] FATAL:', err);
  process.exit(1);
});
