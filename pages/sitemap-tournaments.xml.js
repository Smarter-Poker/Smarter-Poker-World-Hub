/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  TOURNAMENTS, FREEROLLS & SERIES GUIDES SITEMAP -- /sitemap-tournaments.xml
 * ═══════════════════════════════════════════════════════════════════════════════
 * Dedicated segmented sitemap for recurring tournament schedules, freerolls,
 * weekend schedules, event calendars, and major series strategy guides.
 * Individual /hub/series/[id] and /hub/tours/[code] detail URLs live in
 * /sitemap-series.xml to keep child sitemaps cleanly deduplicated.
 * Serves at https://smarter.poker/sitemap-tournaments.xml
 */

import { createClient } from '@supabase/supabase-js';
import {
  SERIES_GUIDE_PAGES,
  generateSitemapXml,
  sendSitemapXmlResponse,
} from '../src/lib/seo/sitemapBuilders.mjs';
import {
  getActiveDailyTournamentStates,
  dailyTournamentsStatePath,
} from '../src/lib/seo/usDailyTournamentStates.mjs';

const TOP_US_POKER_CITY_HUBS = [
  '/daily-tournaments/nevada/las-vegas',
  '/daily-tournaments/texas/austin',
  '/daily-tournaments/texas/houston',
  '/daily-tournaments/texas/dallas',
  '/daily-tournaments/california/los-angeles',
  '/daily-tournaments/california/san-jose',
  '/daily-tournaments/florida/hollywood',
  '/daily-tournaments/florida/tampa',
  '/daily-tournaments/florida/jacksonville',
  '/daily-tournaments/new-jersey/atlantic-city',
  '/daily-tournaments/pennsylvania/philadelphia',
  '/daily-tournaments/arizona/scottsdale',
  '/daily-tournaments/oklahoma/durant',
  '/daily-tournaments/oregon/portland',
  '/daily-tournaments/colorado/black-hawk',
];

const TOURNAMENT_HUB_PAGES = [
  { path: '/freerolls', priority: '0.9', changefreq: 'daily' },
  { path: '/daily-tournaments', priority: '0.9', changefreq: 'daily' },
  ...getActiveDailyTournamentStates().map((s) => ({
    path: dailyTournamentsStatePath(s),
    priority: '0.85',
    changefreq: 'daily',
  })),
  ...TOP_US_POKER_CITY_HUBS.map((path) => ({
    path,
    priority: '0.85',
    changefreq: 'daily',
  })),
  { path: '/hub/daily-tournaments', priority: '0.85', changefreq: 'daily' },
  { path: '/hub/tournaments/this-weekend', priority: '0.9', changefreq: 'daily' },
  { path: '/hub/events-calendar', priority: '0.85', changefreq: 'daily' },
  { path: '/hub/poker-series', priority: '0.85', changefreq: 'daily' },
  { path: '/hub/poker-tours', priority: '0.85', changefreq: 'daily' },
  { path: '/hub/commander/tournaments', priority: '0.8', changefreq: 'daily' },
];

async function fetchLatestTournamentEvidenceLastmod() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  try {
    const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await sb
      .from('venue_daily_tournaments')
      .select('scrape_timestamp')
      .eq('is_active', true)
      .not('scrape_timestamp', 'is', null)
      .order('scrape_timestamp', { ascending: false })
      .limit(1);
    if (error || !Array.isArray(data) || !data[0]?.scrape_timestamp) return null;
    const iso = String(data[0].scrape_timestamp).slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : null;
  } catch {
    return null;
  }
}

export async function getServerSideProps({ req, res }) {
  const evidenceLastmod = await fetchLatestTournamentEvidenceLastmod();
  const sitemap = generateSitemapXml([
    ...TOURNAMENT_HUB_PAGES.map((entry) => (evidenceLastmod ? { ...entry, lastmod: evidenceLastmod } : entry)),
    ...SERIES_GUIDE_PAGES,
  ]);

  res.setHeader('Content-Type', 'text/xml');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400');
  sendSitemapXmlResponse(req, res, sitemap);

  return { props: {} };
}

export default function TournamentsSitemap() {
  return null;
}
