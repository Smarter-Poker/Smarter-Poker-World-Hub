/**
 * GET / POST /api/cron/seo-indexnow
 *
 * Scheduled IndexNow sitemap submission cron for Smarter.Poker.
 * Reads live sitemap URLs from sitemap-core.xml, sitemap-compare.xml, and
 * sitemap-tools.xml with a bounded timeout, merges priority Wave 18/19 paths,
 * deduplicates, and submits to IndexNow endpoints.
 */
import { validateCronAuth } from '../../../src/utils/cron-auth.js';
import { withCronHealth } from '../../../src/lib/cronHealth.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { SITE_ORIGIN, pingIndexNow } from '../../../src/lib/seo/indexNowPing.mjs';
import { STATE_CHARITY_GUIDES } from '../../../src/lib/growth/stateCharityGuides.mjs';

export const config = { maxDuration: 30 };

const SITEMAP_FETCH_TIMEOUT_MS = 6000;

export const SITEMAP_SOURCES = Object.freeze([
  `${SITE_ORIGIN}/sitemap-core.xml`,
  `${SITE_ORIGIN}/sitemap-compare.xml`,
  `${SITE_ORIGIN}/sitemap-tools.xml`,
  `${SITE_ORIGIN}/sitemap-authority.xml`,
  `${SITE_ORIGIN}/sitemap-learn.xml`,
  // The field guides (2026-12-17): new and updated guides reach IndexNow on
  // the existing schedule with no separate ping to forget.
  `${SITE_ORIGIN}/sitemap-guides.xml`,
]);

export const PRIORITY_WAVE_PATHS = Object.freeze([
  '/compare/best-free-gto-wizard-alternatives',
  '/compare/best-free-plo-trainers-and-calculators',
  '/compare/best-free-pko-bounty-calculators',
  '/compare/best-free-poker-preflop-charts-and-range-trainers',
  '/compare/best-free-online-poker-clubs-with-friends',
  '/compare/smarter-poker-vs-dto-poker',
  '/compare/finder',
  '/hub/training/spot-lab',
  '/hub/training/diagnostic',
  '/hub/training/pvp-lobby',
  '/hub/training/solutions',
  '/hub/training/multi-table',
  '/hub/training/weakness-scanner',
  '/hub/training/tournament-prep',
  '/hub/training/range-builder',
  '/hub/training/coach-mode',
  '/hub/training/hand-history-upload',
  '/hub/training/custom-solve',
  '/hub/training/daily-challenge',
  '/hub/training/gto-preloader',
  '/hub/training/drills/cash-006',
  '/hub/training/drills/cash-002',
  '/es/herramientas-poker',
  '/pt/ferramentas-poker',
  '/tools/plo-matchups/aakk-ds-vs-jt98-ds',
  '/tools/push-fold/10bb-btn-push-fold',
  '/hub/personal-assistant',
  '/start/hub',
  '/start/home-game',
  '/start/poker-club',
  '/start/charity-poker',
  '/start/play-online',
  '/start/casino-vendor',
  '/start/campus-league',
  '/start/bar-league',
  '/compare/smarter-poker-vs-meetup',
  '/compare/club-commander-vs-pokeratlas',
  '/templates/charity-poker-blind-structure',
  '/guides/charity-poker-by-state',
  ...STATE_CHARITY_GUIDES.map((g) => `/guides/charity-poker-by-state/${g.slug}`),
  '/charity',
  '/leagues',
  '/start/creator',
  '/tools/gto-leak-finder',
]);

export function extractSitemapLocs(xml) {
  if (typeof xml !== 'string' || !xml) return [];
  const locs = [];
  const matches = xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi);
  for (const m of matches) {
    const raw = String(m[1] || '')
      .replace(/&amp;/g, '&')
      .trim();
    if (raw.startsWith(`${SITE_ORIGIN}/`) || raw === SITE_ORIGIN) {
      locs.push(raw);
    }
  }
  return locs;
}

async function fetchSitemapUrls(url, fetchImpl = globalThis.fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SITEMAP_FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/xml, text/xml;q=0.9, */*;q=0.8' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { source: url, ok: false, status: res.status, urls: [] };
    }
    const xml = await res.text();
    const urls = extractSitemapLocs(xml);
    return { source: url, ok: true, status: res.status, urls };
  } catch {
    return { source: url, ok: false, status: 0, urls: [] };
  } finally {
    clearTimeout(timer);
  }
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  }

  let authorized = false;
  try {
    authorized = validateCronAuth(req);
  } catch {
    return res.status(500).json({ ok: false, error: 'cron_auth_unconfigured' });
  }

  if (!authorized) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }

  try {
    const dryRun = req.query?.dry_run === '1';
    const sitemapResults = await Promise.all(
      SITEMAP_SOURCES.map((sourceUrl) => fetchSitemapUrls(sourceUrl))
    );

    const anySitemapSucceeded = sitemapResults.some((s) => s.ok);
    if (!anySitemapSucceeded) {
      return res.status(502).json({
        ok: false,
        error: 'all_sitemaps_failed',
        dry_run: dryRun,
        submitted_count: 0,
        upstream_status: 502,
        results: [],
        sitemaps: sitemapResults.map((s) => ({
          source: s.source,
          ok: s.ok,
          status: s.status,
          count: s.urls.length,
        })),
        checked_at: new Date().toISOString(),
      });
    }

    const urlSet = new Set();
    for (const p of PRIORITY_WAVE_PATHS) {
      urlSet.add(`${SITE_ORIGIN}${p}`);
    }
    for (const result of sitemapResults) {
      for (const u of result.urls) {
        urlSet.add(u);
      }
    }

    const urls = Array.from(urlSet);
    const pingResult = await pingIndexNow(urls, { dryRun });

    const ok = Boolean(pingResult?.ok);
    return res.status(ok ? 200 : 502).json({
      ok,
      dry_run: dryRun,
      submitted_count: dryRun ? 0 : (pingResult?.submittedCount ?? 0),
      discovered_count: urls.length,
      upstream_status: Number(pingResult?.status || (ok ? 200 : 502)),
      results: pingResult?.results || [],
      sitemaps: sitemapResults.map((s) => ({
        source: s.source,
        ok: s.ok,
        status: s.status,
        count: s.urls.length,
      })),
      checked_at: new Date().toISOString(),
    });
  } catch (err) {
    try {
      reportApiError(err, req);
    } catch {
      // Best-effort error telemetry only.
    }
    return res.status(500).json({ ok: false, error: 'seo_indexnow_failed' });
  }
}

export default withCronHealth('seo-indexnow', handler);
