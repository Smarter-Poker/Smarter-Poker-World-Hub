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

export async function getServerSideProps({ req, res }) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const sitemap = generateSitemapXml([
    ...TOURNAMENT_HUB_PAGES.map((entry) => ({ ...entry, lastmod: todayIso })),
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
