import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import { createClient } from '../../src/lib/supabaseServerClient';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';

const CANONICAL_URL = 'https://smarter.poker/leagues';
const isSyntheticGrowthRow = (row, meta = null) =>
  Boolean(pokerLeadEngine.isSyntheticGrowthRecord(row) || (meta && pokerLeadEngine.isSyntheticGrowthRecord(meta)));
const PAGE_DESC =
  'Browse Public No-Cost Bar, Pub, University Campus, Corporate, And Creator Poker Leagues By State And Regional Circuit With Live Season Standings On Smarter.Poker.';

const LEAGUES_FAQS = [
  {
    question: 'How Do Bar, Campus, And Creator Poker Leagues List In This Public Directory?',
    answer: 'Organizers Launch A No-Cost League At /start/bar-league, /start/campus-league, Or /start/creator And Enable Public Directory Opt-In With Optional Regional Circuit Codes.',
  },
  {
    question: 'How Do Season Championship Playoff Cutlines And Regional Circuits Work?',
    answer: 'Each Venue Tracks Nightly Participation, Podium Finishes, And Knockout Bounties While Rolling Shared Regional Circuit Standings Toward Top-9, Top-18, Or Top-27 Playoff Cutlines.',
  },
];

const LeaguesDirectoryClient = dynamic(
  () => import('../../src/components/growth/clients/LeaguesDirectoryClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', background: '#060d1a', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1140px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
            Public Bar, Campus &amp; Creator Poker Leagues Directory
          </h1>
        </div>
      </main>
    ),
  }
);

function unpackPublicLeagueRow(row) {
  if (!row || !row.table_code) return null;
  const meta = Array.isArray(row.payout_structure)
    ? row.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true) || {}
    : {};
  if (isSyntheticGrowthRow(row, meta)) return null;
  const explicitlyOptedOut =
    meta.is_public_league === false || (row.is_public_league === false && meta.is_public_league !== true);
  if (explicitlyOptedOut) return null;
  const isPublic =
    row.is_public_league === true ||
    meta.is_public_league === true ||
    row.vertical === 'bar_leagues';
  if (!isPublic) return null;
  const inferredVert = pokerLeadEngine.inferVerticalFromTableCode(row.table_code, row.vertical || 'bar_leagues');
  const rawCircuit = row.circuit_code ?? meta.circuit_code;
  const rawCity = row.league_city ?? meta.league_city;
  const rawState = row.league_state ?? meta.league_state;
  const rawSpots = Number(row.qualifying_spots ?? meta.qualifying_spots);
  const rawChampDate = row.championship_date ?? meta.championship_date;
  const scansTotal = Math.max(Number(row.qr_scans_count || 0), Number(meta.qr_scans_total || 0));
  return {
    table_code: String(row.table_code),
    vertical: inferredVert,
    event_title: String(row.event_title || 'No-Cost Season Poker League'),
    cobrand_vendor_name: row.cobrand_vendor_name ? String(row.cobrand_vendor_name) : null,
    max_seats: Number(row.max_seats || 27),
    game_mode: String(row.game_mode || 'tournament'),
    updated_at: row.updated_at ? String(row.updated_at) : null,
    is_public_league: true,
    listing_origin: typeof (row.listing_origin ?? meta.listing_origin) === 'string' ? String(row.listing_origin ?? meta.listing_origin).trim() : null,
    circuit_code: typeof rawCircuit === 'string' && rawCircuit.trim() ? rawCircuit.trim().toUpperCase() : null,
    league_city: typeof rawCity === 'string' && rawCity.trim() ? rawCity.trim() : null,
    league_state: typeof rawState === 'string' && rawState.trim() ? rawState.trim().toUpperCase().slice(0, 2) : null,
    qualifying_spots: Number.isFinite(rawSpots) && rawSpots > 0 ? Math.round(rawSpots) : null,
    championship_date: typeof rawChampDate === 'string' && rawChampDate.trim() ? rawChampDate.trim() : null,
    qr_scans_total: scansTotal,
  };
}

export async function getServerSideProps({ req, res, query }) {
  const wantsMd = query?.format === 'md' || String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');
  const lang = pokerLeadEngine.normalizeGrowthLang(query?.lang);
  const stateFilter = typeof query?.state === 'string' ? query.state.trim().toUpperCase().slice(0, 2) : '';
  let initialLeagues = [];

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const hasServerKey = Boolean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (supabaseUrl && hasServerKey) {
    try {
      const adm = createClient(supabaseUrl);
      const { data, error } = await adm
        .from('growth_live_clocks')
        .select('table_code, vertical, event_title, cobrand_vendor_name, max_seats, game_mode, payout_structure, is_public_league, circuit_code, league_city, league_state, qualifying_spots, championship_date, qr_scans_count, updated_at')
        .order('updated_at', { ascending: false })
        .limit(80);
      if (!error && Array.isArray(data)) {
        initialLeagues = data.map(unpackPublicLeagueRow).filter(Boolean);
      }
    } catch {
      /* graceful offline fallback */
    }
  }

  if (wantsMd && res) {
    const filteredLeagues = stateFilter
      ? initialLeagues.filter((lg) => lg.league_state === stateFilter)
      : initialLeagues;
    let md = typeof pokerLeadEngine.renderGrowthPageMarkdown === 'function'
      ? pokerLeadEngine.renderGrowthPageMarkdown({ pageKey: 'leagues_directory', lang, leagues: filteredLeagues, stateFilter })
      : '';
    if (!md || !md.includes('/leagues')) {
      const rows = filteredLeagues.map((l) => `| ${l.event_title} | ${l.table_code} | ${[l.league_city, l.league_state].filter(Boolean).join(', ') || 'US'} | ${l.circuit_code || '-'} | Top ${l.qualifying_spots} | https://smarter.poker/league/${encodeURIComponent(l.table_code)} |`);
      md = [`# Public Bar, Campus & Creator Poker Leagues${stateFilter ? ` (${stateFilter})` : ''} | Smarter.Poker`, '', `Canonical URL: ${CANONICAL_URL}`, '', PAGE_DESC, '', '| League | Code | Location | Circuit | Cutline | Standings URL |', '| --- | --- | --- | --- | --- | --- |', ...(rows.length ? rows : ['| Open Season Directory | BL-SEASON | United States | - | Top 9 | https://smarter.poker/start/bar-league |']), ''].join('\n');
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<${CANONICAL_URL}>; rel="canonical"`);
    res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }

  try {
    if (res) { setPublicSeoHtmlCache(res); res.setHeader('Vary', 'Accept'); }
  } catch { /* ignore in unit tests */ }

  return { props: { initialLeagues, initialStateFilter: stateFilter } };
}

export default function PublicLeaguesDirectoryPage({ initialLeagues = [], initialStateFilter = '' }) {
  const jsonLd = useMemo(() => {
    const base = pokerLeadEngine.buildGrowthToolJsonLd({
      name: 'Smarter.Poker Public Bar, Campus & Creator Poker Leagues Directory',
      description: PAGE_DESC,
      canonicalPath: '/leagues',
      faqs: LEAGUES_FAQS,
    });
    const eventSeries = {
      '@type': 'EventSeries',
      '@id': `${CANONICAL_URL}#eventseries`,
      name: 'Smarter.Poker No-Cost Bar, Campus & Creator Poker Leagues',
      description: PAGE_DESC,
      url: CANONICAL_URL,
      subEvent: (Array.isArray(initialLeagues) ? initialLeagues : []).slice(0, 30).map((lg) => ({
        '@type': 'Event',
        name: lg.event_title,
        url: `https://smarter.poker/league/${encodeURIComponent(lg.table_code)}`,
      })),
    };
    return { '@context': 'https://schema.org', '@graph': [eventSeries, ...(base['@graph'] || [])] };
  }, [initialLeagues]);

  return (
    <div style={{ background: '#060d1a', color: '#f8fafc', minHeight: '100vh' }}>
      <Head>
        <title>Bar, Campus &amp; Creator Poker Leagues | Smarter.Poker</title>
        <meta name="description" content={PAGE_DESC} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={CANONICAL_URL} />
        <link rel="alternate" type="text/markdown" href={`${CANONICAL_URL}?format=md`} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </Head>
      <LeaguesDirectoryClient initialLeagues={initialLeagues} initialStateFilter={initialStateFilter} />
      <div style={{ maxWidth: '1140px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={LEAGUES_FAQS} />
      </div>
    </div>
  );
}
