import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import { createClient } from '../../src/lib/supabaseServerClient';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';
import { isHeadlineListingCode } from '../../src/lib/growth/publicCharityListings.mjs';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;
const isSyntheticProbeToken = (val) => pokerLeadEngine.isSyntheticGrowthRecord({ tableCode: val });
const isSyntheticGrowthRow = (row) => {
  const meta = Array.isArray(row?.payout_structure) ? row.payout_structure.find((x) => x?.__clockMeta === true) : null;
  return Boolean(pokerLeadEngine.isSyntheticGrowthRecord(row) || (meta && pokerLeadEngine.isSyntheticGrowthRecord(meta)));
};
const PAGE_DESC =
  'Official Smarter.Poker Multi-Week Season Points Leaderboard Tracking Nightly Tournament Wins, Podium Finishes, Knockout Bounties, And Attendance Points.';

const LEAGUE_FAQS = [
  {
    question: 'How Are Season Poker League Points Calculated Each Night?',
    answer: 'Every Checked-In Player Earns 10 Participation Points Plus Top-10 Placement Points Scaled By Field Turnout (1.1x For 20+ Players, 1.25x For 36+ Players) And 5 Points Per Knockout Bounty.',
  },
  {
    question: 'How Does The Host Post Official Nightly Podium Results To This Leaderboard?',
    answer: 'When A Game Finishes, The Tournament Director Taps Save Podium And Record Season League Points Inside The Mobile Host Remote Control At The Table Check-In Page.',
  },
];

const LeagueStandingsClient = dynamic(
  () => import('../../src/components/growth/clients/LeagueStandingsClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', padding: '32px 0' }}>
        <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>Poker League Season Points &amp; Standings</h1>
      </main>
    ),
  }
);

export async function getServerSideProps({ req, res, params, query }) {
  const rawCode = typeof params?.code === 'string' ? params.code.trim().toUpperCase() : 'BL-SEASON';
  const initialCode = CODE_RE.test(rawCode) ? rawCode : 'BL-SEASON';
  const canonicalUrl = `https://smarter.poker/league/${encodeURIComponent(initialCode)}`;
  const lang = pokerLeadEngine.normalizeGrowthLang(query?.lang);
  const wantsMd = query?.format === 'md' || String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  let initialLeagueTitle = initialCode.startsWith('CIRCUIT-') ? `${initialCode} Regional Circuit Standings` : 'Poker Season Points & Standings';
  let initialSeasonLabel = '2027 Season 1';
  let initialCircuitCode = initialCode.startsWith('CIRCUIT-') ? initialCode : '';
  let initialQualifyingSpots = 9;
  let initialStandings = [];
  let initialCity = '';
  let initialState = '';
  let initialStartDate = '';
  let initialOrganizerName = '';
  let initialListingOrigin = '';
  let initialOnlineWarmupClubUrl = '';
  let isSyntheticLeague = isSyntheticProbeToken(initialCode);

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const hasServerKey = Boolean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);

  if (supabaseUrl && hasServerKey && CODE_RE.test(rawCode)) {
    try {
      const adm = createClient(supabaseUrl);
      if (await isHeadlineListingCode(adm, rawCode)) return { notFound: true };
      const baseCols = 'league_code, circuit_code, season_label, player_key, display_name, games_played, wins_count, podiums_count, bounties_won, season_points, last_finish_place, last_played_at';
      const legacyBaseCols = 'league_code, season_label, player_key, display_name, games_played, wins_count, podiums_count, bounties_won, season_points, last_finish_place, last_played_at';
      const queryStandings = (cols, byCircuit = true) => {
        const q = adm.from('growth_league_standings').select(cols);
        const scoped = byCircuit ? q.or(`league_code.eq.${initialCode},circuit_code.eq.${initialCode}`) : q.eq('league_code', initialCode);
        return scoped.order('season_points', { ascending: false }).order('wins_count', { ascending: false }).limit(40);
      };
      const clockCols = 'table_code, event_title, vertical, cobrand_vendor_name, payout_structure, circuit_code, qualifying_spots, league_city, league_state, championship_date, updated_at';
      let [clockRes, standingsRes] = await Promise.all([
        adm.from('growth_live_clocks').select(`${clockCols}, listing_origin, online_warmup_club_url`).or(`table_code.eq.${initialCode},circuit_code.eq.${initialCode}`).limit(1),
        queryStandings(`${baseCols}, claimed_at`, true),
      ]);
      if (clockRes.error) {
        clockRes = await adm.from('growth_live_clocks').select(clockCols).or(`table_code.eq.${initialCode},circuit_code.eq.${initialCode}`).limit(1);
      }
      if (standingsRes.error) standingsRes = await queryStandings(baseCols, true);
      if (standingsRes.error) standingsRes = await queryStandings(legacyBaseCols, false);
      const clockRow = !clockRes.error && Array.isArray(clockRes.data) ? clockRes.data[0] : null;
      if (clockRow) {
        if (isSyntheticGrowthRow(clockRow)) {
          isSyntheticLeague = true;
        } else {
          if (clockRow.event_title && !initialCode.startsWith('CIRCUIT-')) initialLeagueTitle = String(clockRow.event_title);
          const meta = Array.isArray(clockRow.payout_structure) ? clockRow.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true) || {} : {};
          const rawCirc = clockRow.circuit_code || meta.circuit_code;
          if (typeof rawCirc === 'string' && rawCirc.trim()) initialCircuitCode = rawCirc.trim().toUpperCase();
          const rawSpots = Number(clockRow.qualifying_spots ?? meta.qualifying_spots);
          if (Number.isFinite(rawSpots) && rawSpots > 0) initialQualifyingSpots = Math.round(rawSpots);
          initialCity = String(clockRow.league_city || meta.league_city || '').trim();
          initialState = String(clockRow.league_state || meta.league_state || '').trim().toUpperCase();
          initialStartDate = String(clockRow.championship_date || meta.championship_date || '').slice(0, 10);
          initialOrganizerName = String(clockRow.cobrand_vendor_name || initialLeagueTitle).trim();
          initialListingOrigin = String(clockRow.listing_origin || meta.listing_origin || '').trim();
          initialOnlineWarmupClubUrl = String(clockRow.online_warmup_club_url || meta.online_warmup_club_url || '').trim();
        }
      }
      if (!standingsRes.error && Array.isArray(standingsRes.data)) {
        const cleanRows = standingsRes.data.filter((row) => !isSyntheticGrowthRow(row)).slice(0, 25);
        if (cleanRows[0]?.season_label) initialSeasonLabel = String(cleanRows[0].season_label);
        initialStandings = cleanRows.map((row, idx) => {
          const pts = Number(row.season_points || 0);
          const gp = Number(row.games_played || 0);
          const w = Number(row.wins_count || 0);
          const p = Number(row.podiums_count || 0);
          const b = Number(row.bounties_won || 0);
          return {
            rank: idx + 1, display_name: row.display_name, displayName: row.display_name, player_name: row.display_name, playerName: row.display_name,
            season_label: row.season_label || initialSeasonLabel, season_points: pts, total_points: pts, seasonPoints: pts,
            games_played: gp, gamesPlayed: gp, wins_count: w, wins: w, podiums_count: p, podiums: p, bounties_won: b, bounties: b,
            isClaimed: Boolean(row.claimed_at),
          };
        });
      }
    } catch {
      /* graceful offline fallback */
    }
  }

  if (wantsMd && res) {
    const md = typeof pokerLeadEngine.renderGrowthPageMarkdown === 'function'
      ? pokerLeadEngine.renderGrowthPageMarkdown({ pageKey: 'league_standings', lang, leagueCode: initialCode, leagueTitle: initialLeagueTitle, standings: initialStandings })
      : `# ${initialLeagueTitle} (${initialCode}) | Smarter.Poker\n\nCanonical URL: ${canonicalUrl}\n\n${PAGE_DESC}\n`;
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<${canonicalUrl}>; rel="canonical"`);
    res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }

  if (res) {
    res.setHeader('Vary', 'Accept');
    if (isSyntheticLeague) {
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
  }
  return { props: { initialCode, initialLeagueTitle, initialSeasonLabel, initialCircuitCode, initialQualifyingSpots, initialStandings, initialCity, initialState, initialStartDate, initialOrganizerName, initialListingOrigin, initialOnlineWarmupClubUrl } };
}

export default function LeagueSeasonLeaderboardPage({
  initialCode = 'BL-SEASON', initialLeagueTitle = 'Poker Season Points & Standings', initialSeasonLabel = '2027 Season 1', initialCircuitCode = '', initialQualifyingSpots = 9, initialStandings = [], initialCity = '', initialState = '', initialStartDate = '', initialOrganizerName = '', initialListingOrigin = '', initialOnlineWarmupClubUrl = '',
}) {
  const canonicalUrl = `https://smarter.poker/league/${encodeURIComponent(initialCode)}`;
  const ogTitle = `${initialLeagueTitle} (${initialCode}) | Smarter.Poker Standings`;
  const ogParams = new URLSearchParams({ mode: 'league', code: initialCode, title: initialLeagueTitle });
  if (Array.isArray(initialStandings) && initialStandings.length > 0) {
    const [p1, p2, p3] = [0, 1, 2].map((i) => initialStandings[i]?.playerName || initialStandings[i]?.display_name || '');
    if (p1) ogParams.set('first', String(p1));
    if (p2) ogParams.set('second', String(p2));
    if (p3) ogParams.set('third', String(p3));
    ogParams.set('players', String(initialStandings.length));
    if (initialSeasonLabel) ogParams.set('season', String(initialSeasonLabel));
  }
  const ogImage = `https://smarter.poker/api/og/podium-card?${ogParams.toString()}`;

  const jsonLd = useMemo(() => {
    const base = pokerLeadEngine.buildGrowthToolJsonLd({ name: `${initialLeagueTitle} | Smarter.Poker League Standings`, description: PAGE_DESC, canonicalPath: `/league/${initialCode}`, faqs: LEAGUE_FAQS });
    // A league is an Event only on a date and in a town its organizer stated.
    const place = [initialCity, initialState].filter(Boolean).join(', ');
    const eventNode = /^\d{4}-\d{2}-\d{2}$/.test(initialStartDate) && place && {
      '@type': 'Event', name: initialLeagueTitle, startDate: initialStartDate,
      eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', url: canonicalUrl,
      location: { '@type': 'Place', name: place, address: { '@type': 'PostalAddress', ...(initialCity ? { addressLocality: initialCity } : {}), ...(initialState ? { addressRegion: initialState } : {}), addressCountry: 'US' } },
      organizer: { '@type': 'Organization', name: initialOrganizerName || initialLeagueTitle },
    };
    const itemList = {
      '@type': 'ItemList', name: `${initialLeagueTitle} (${initialSeasonLabel})`, numberOfItems: initialStandings.length,
      itemListElement: initialStandings.map((row, idx) => ({ '@type': 'ListItem', position: idx + 1, name: `${row.playerName || row.display_name || `Player ${idx + 1}`} (${row.seasonPoints ?? row.season_points ?? 0} Pts)` })),
    };
    return { '@context': 'https://schema.org', '@graph': [...(base['@graph'] || []), ...(eventNode ? [eventNode] : []), itemList] };
  }, [initialCode, initialLeagueTitle, initialSeasonLabel, initialStandings, initialCity, initialState, initialStartDate, initialOrganizerName, canonicalUrl]);

  return (
    <div style={{ minHeight: '100vh', background: '#060d1a', color: '#f8fafc', fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", padding: '20px 16px 72px' }}>
      <Head>
        <title>Poker League Season Standings | Smarter.Poker</title>
        <meta name="description" content={PAGE_DESC} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={canonicalUrl} />
        <link rel="alternate" type="text/markdown" href={`${canonicalUrl}?format=md`} />
        <meta property="og:title" content={ogTitle} />
        <meta property="og:description" content={PAGE_DESC} />
        <meta property="og:url" content={canonicalUrl} />
        <meta property="og:image" content={ogImage} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={ogTitle} />
        <meta name="twitter:description" content={PAGE_DESC} />
        <meta name="twitter:image" content={ogImage} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </Head>
      <div style={{ maxWidth: '1080px', margin: '0 auto' }}>
        <LeagueStandingsClient
          initialCode={initialCode} initialLeagueTitle={initialLeagueTitle} initialSeasonLabel={initialSeasonLabel}
          initialCircuitCode={initialCircuitCode} initialQualifyingSpots={initialQualifyingSpots} initialStandings={initialStandings}
          initialListingOrigin={initialListingOrigin} initialOnlineWarmupClubUrl={initialOnlineWarmupClubUrl}
        />
        <FaqSection faqs={LEAGUE_FAQS} />
      </div>
    </div>
  );
}
