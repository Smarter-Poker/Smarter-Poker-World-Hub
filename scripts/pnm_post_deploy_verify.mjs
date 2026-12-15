#!/usr/bin/env node
/**
 * One-Command Read-Only Post-Deploy Production Verifier for Poker Near Me.
 * Runs:
 *   1) Live /api/health SHA check (+ fail-closed git merge-base --is-ancestor against --expected-sha)
 *   2) Full Python live canary (`scripts/pnm_live_canary.py --origin ... --json`)
 *   3) Direct HTTP + magic-byte probes for Compare OG PNG, Passport OG PNG, and Compare ?format=md
 *
 * Usage:
 *   node scripts/pnm_post_deploy_verify.mjs --origin https://smarter.poker [--expected-sha <sha>]
 */

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CANARY_SCRIPT = path.join(__dirname, 'pnm_live_canary.py');
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

function parseArgs(argv) {
  const out = { origin: 'https://smarter.poker', expectedSha: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--origin') {
      if (!argv[i + 1]) throw new Error('--origin requires a value');
      out.origin = argv[++i].replace(/\/+$/, '');
    } else if (arg.startsWith('--origin=')) {
      out.origin = arg.slice('--origin='.length).replace(/\/+$/, '');
    } else if (arg === '--expected-sha') {
      if (!argv[i + 1]) throw new Error('--expected-sha requires a value');
      out.expectedSha = argv[++i].trim();
    } else if (arg.startsWith('--expected-sha=')) {
      out.expectedSha = arg.slice('--expected-sha='.length).trim();
    }
  }
  return out;
}

async function probePng(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const buf = Buffer.from(await res.arrayBuffer());
  return res.status === 200 && ct.includes('image/png') && buf.length >= 100 && buf.subarray(0, 4).equals(PNG_MAGIC);
}

async function probeApiTelemetry(url, { maxBytes = null, probe304 = true } = {}) {
  const start = Date.now();
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  const buf = await res.arrayBuffer();
  const bytes = buf.byteLength;
  const etag = res.headers.get('etag') || null;
  let etag304Status = null;
  let etag304LatencyMs = null;
  if (probe304 && etag && res.status === 200) {
    const revalStart = Date.now();
    try {
      const res304 = await fetch(url, {
        headers: { 'If-None-Match': etag },
        signal: AbortSignal.timeout(15000),
      });
      etag304Status = res304.status;
      etag304LatencyMs = Date.now() - revalStart;
      if (res304.body) await res304.body.cancel().catch(() => {});
    } catch {
      etag304Status = null;
    }
  }
  return {
    status: res.status,
    latencyMs: Date.now() - start,
    bytes,
    withinBudget: maxBytes ? bytes <= maxBytes : true,
    vercelCache: res.headers.get('x-vercel-cache') || null,
    cacheControl: res.headers.get('cache-control') || null,
    cdnCacheControl: res.headers.get('cdn-cache-control') || res.headers.get('vercel-cdn-cache-control') || null,
    hasEtag: Boolean(etag),
    etag304Status,
    etag304Ok: etag304Status === 304,
    etag304LatencyMs,
  };
}

async function main() {
  const { origin, expectedSha } = parseArgs(process.argv.slice(2));
  const healthRes = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(15000) });
  if (!healthRes.ok) {
    throw new Error(`Health check failed: HTTP ${healthRes.status}`);
  }
  const health = await healthRes.json();
  if (!health || typeof health !== 'object' || health.status !== 'ok') {
    throw new Error(`Health check returned non-ok status: ${health?.status || 'unknown'}`);
  }

  let expectedShaVerified = true;
  if (expectedSha) {
    if (!health.commitSha) {
      expectedShaVerified = false;
      throw new Error(`Expected SHA ${expectedSha} requested, but /api/health omitted commitSha`);
    }
    execFileSync('git', ['merge-base', '--is-ancestor', expectedSha, health.commitSha], {
      stdio: 'pipe',
      timeout: 15000,
    });
    expectedShaVerified = true;
  }

  let canary = null;
  try {
    const canaryRaw = execFileSync('python3', [CANARY_SCRIPT, '--origin', origin, '--json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 90000,
    });
    canary = JSON.parse(canaryRaw);
  } catch (err) {
    const rawStdout = String(err?.stdout || '').trim();
    if (rawStdout) {
      try {
        canary = JSON.parse(rawStdout);
      } catch {
        throw new Error(`Canary failed with non-JSON output: ${err.message || err}`);
      }
    } else {
      throw err;
    }
  }

  const [compareOgOk, passportOgOk, planOgOk, planMobileOgOk, compareMdRes, calRes, sitemapRes, geoCityHtmlRes, geoCityMdRes, geoWeekendMdRes, dailyMdRes, llmsRes, offeringsRes, dailyTel, toursTel, seriesTel, liveCountsTel, eventsCalTel, venuesTel] = await Promise.all([
    probePng(`${origin}/api/og/compare-card?names=Bellagio%20Poker%20Room|ARIA%20Poker%20Room`),
    probePng(`${origin}/api/og/passport-card?rooms=5&states=3`),
    probePng(`${origin}/api/og/plan-card?title=7PM%20Daily&venue=Bellagio&buyin=%24200`),
    probePng(`${origin}/api/og/plan-card?title=Weekend%20Grind&events=7PM%20Bellagio|9PM%20ARIA&format=mobile`),
    fetch(`${origin}/hub/poker-near-me/compare?format=md`, { signal: AbortSignal.timeout(15000) }),
    fetch(`${origin}/api/poker/calendar-feed?venue_id=1828`, { signal: AbortSignal.timeout(15000) }),
    fetch(`${origin}/sitemap_index.xml`, { signal: AbortSignal.timeout(15000) }),
    fetch(`${origin}/hub/poker-near-me/in/nv/las-vegas`, { signal: AbortSignal.timeout(20000) }),
    fetch(`${origin}/hub/poker-near-me/in/nv/las-vegas?format=md`, { signal: AbortSignal.timeout(20000) }),
    fetch(`${origin}/hub/poker-near-me/in/nv/las-vegas/this-weekend?format=md`, { signal: AbortSignal.timeout(20000) }),
    fetch(`${origin}/hub/daily-tournaments?format=md`, { signal: AbortSignal.timeout(15000) }),
    fetch(`${origin}/llms.txt`, { signal: AbortSignal.timeout(15000) }),
    fetch(`${origin}/api/commander/public/venue-offerings?venue_id=1828`, { signal: AbortSignal.timeout(15000) }),
    probeApiTelemetry(`${origin}/api/poker/daily-tournaments?day=all`, { maxBytes: 2500000 }),
    probeApiTelemetry(`${origin}/api/poker/tours?limit=100`, { maxBytes: 500000 }),
    probeApiTelemetry(`${origin}/api/poker/series?limit=100`, { maxBytes: 1000000 }),
    probeApiTelemetry(`${origin}/api/poker/live-tables?countsOnly=1`, { maxBytes: 120000 }),
    probeApiTelemetry(`${origin}/api/poker/events-calendar`, { maxBytes: 600000 }),
    probeApiTelemetry(`${origin}/api/poker/venues?limit=100`, { maxBytes: 500000 }),
  ]);
  const compareMdCt = (compareMdRes.headers.get('content-type') || '').toLowerCase();
  const compareMdText = await compareMdRes.text();
  const compareMdOk = compareMdRes.status === 200 && compareMdCt.includes('text/markdown') && compareMdText.trim().length > 20;
  const calCt = (calRes.headers.get('content-type') || '').toLowerCase();
  const calText = await calRes.text();
  const calendarFeedOk = calRes.status === 200 && calCt.includes('text/calendar') && calText.includes('BEGIN:VCALENDAR');
  const sitemapText = await sitemapRes.text();
  const sitemapIndexOk = sitemapRes.status === 200 && sitemapText.includes('<sitemapindex');
  const geoCityHtml = await geoCityHtmlRes.text();
  const geoCitySeoOk = geoCityHtmlRes.status === 200 && geoCityHtml.includes('application/ld+json') && geoCityHtml.includes('/hub/daily-tournaments') && geoCityHtml.includes('/hub/poker-near-me/compare');
  const geoCityMdCt = (geoCityMdRes.headers.get('content-type') || '').toLowerCase();
  const geoCityMdText = await geoCityMdRes.text();
  const geoCityMdOk = geoCityMdRes.status === 200 && geoCityMdCt.includes('text/markdown') && geoCityMdText.includes('Las Vegas');
  const geoWeekendMdCt = (geoWeekendMdRes.headers.get('content-type') || '').toLowerCase();
  const geoWeekendMdText = await geoWeekendMdRes.text();
  const geoWeekendMdOk = geoWeekendMdRes.status === 200 && geoWeekendMdCt.includes('text/markdown') && geoWeekendMdText.trim().length > 50;
  const dailyMdCt = (dailyMdRes.headers.get('content-type') || '').toLowerCase();
  const dailyMdText = await dailyMdRes.text();
  const dailyMdOk = dailyMdRes.status === 200 && dailyMdCt.includes('text/markdown') && dailyMdText.trim().length > 50;
  const llmsText = await llmsRes.text();
  const llmsTxtOk = llmsRes.status === 200 && llmsText.includes('/hub/poker-near-me/in/nv/las-vegas?format=md');
  const offeringsJson = await offeringsRes.json().catch(() => null);
  const commanderOfferingsFeedOk = offeringsRes.status === 200 && typeof offeringsJson?.success === 'boolean';
  const payloadBudgetsOk = dailyTel.status === 200 && dailyTel.withinBudget && dailyTel.hasEtag && toursTel.status === 200 && toursTel.withinBudget && toursTel.hasEtag && seriesTel.status === 200 && seriesTel.withinBudget && seriesTel.hasEtag && liveCountsTel.status === 200 && liveCountsTel.withinBudget && liveCountsTel.hasEtag && eventsCalTel.status === 200 && eventsCalTel.withinBudget && eventsCalTel.hasEtag && venuesTel.status === 200 && venuesTel.withinBudget && venuesTel.hasEtag;
  const etag304Ok = dailyTel.etag304Ok && toursTel.etag304Ok && seriesTel.etag304Ok && liveCountsTel.etag304Ok && eventsCalTel.etag304Ok && venuesTel.etag304Ok;
  const coverageFloorsOk = canary.passed >= 24 && canary.failed === 0 && dailyTel.bytes >= 100000 && toursTel.bytes >= 20000 && seriesTel.bytes >= 10000 && venuesTel.bytes >= 20000;

  const report = {
    origin,
    commitSha: health.commitSha || null,
    deploymentId: health.deploymentId || null,
    expectedShaVerified,
    canaryPassed: canary.passed,
    canaryFailed: canary.failed,
    failedChecks: Array.isArray(canary.checks) ? canary.checks.filter((c) => !c.ok).map((c) => c.name) : [],
    compareOgOk,
    passportOgOk,
    planOgOk,
    planMobileOgOk,
    compareMdOk,
    calendarFeedOk,
    sitemapIndexOk,
    geoCitySeoOk,
    geoCityMdOk,
    geoWeekendMdOk,
    dailyMdOk,
    llmsTxtOk,
    commanderOfferingsFeedOk,
    payloadBudgetsOk,
    etag304Ok,
    coverageFloorsOk,
    apiTelemetry: {
      dailyTournaments: dailyTel,
      tours: toursTel,
      series: seriesTel,
      liveTablesCountsOnly: liveCountsTel,
      eventsCalendar: eventsCalTel,
      venues: venuesTel,
    },
  };
  console.log(JSON.stringify(report, null, 2));
  if (!expectedShaVerified || !canary.ok || !compareOgOk || !passportOgOk || !planOgOk || !planMobileOgOk || !compareMdOk || !calendarFeedOk || !sitemapIndexOk || !geoCitySeoOk || !geoCityMdOk || !geoWeekendMdOk || !dailyMdOk || !llmsTxtOk || !commanderOfferingsFeedOk || !payloadBudgetsOk || !etag304Ok || !coverageFloorsOk) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[pnm_post_deploy_verify] FAILED:', err.message || err);
  process.exit(1);
});
