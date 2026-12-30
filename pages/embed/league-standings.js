import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { createClient } from '../../src/lib/supabaseServerClient';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;
const SYNTHETIC_PROBE_RE =
  /(?:^|[-_\s:])(?:e2e|postdeploy|synthetic|crest[-_]?cert|playwright|cypress|audit[-_]?probe|qa[\s_-]?(?:walkthrough|table|test)|smoke[\s_-]?test)(?:$|[-_\s:0-9])/i;

function isSyntheticProbeToken(raw) {
  if (!raw) return false;
  const s = String(raw).trim();
  if (!s) return false;
  return SYNTHETIC_PROBE_RE.test(s) || /audit\.smarter\.poker/i.test(s);
}

function isSyntheticStandingsRow(row) {
  if (!row || typeof row !== 'object') return false;
  return [
    row.league_code,
    row.circuit_code,
    row.display_name,
    row.player_key,
  ].some(isSyntheticProbeToken);
}

const EmbedLeagueStandingsClient = dynamic(
  () => import('../../src/components/growth/clients/EmbedLeagueStandingsClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '100vh', background: '#060d1a', color: '#f8fafc', padding: '20px' }}>
        <h1 style={{ fontSize: '18px', fontWeight: 900, margin: 0 }}>
          Smarter.Poker Live Season League Standings
        </h1>
      </main>
    ),
  }
);

export async function getServerSideProps({ res, query }) {
  if (res) {
    setPublicSeoHtmlCache(res, { sMaxAge: 300, staleWhileRevalidate: 3600 });
    res.setHeader('X-Robots-Tag', 'noindex, follow');
  }
  const rawCode = typeof query?.code === 'string' ? query.code.trim().toUpperCase() : 'BL-SEASON';
  const initialCode = CODE_RE.test(rawCode) ? rawCode : 'BL-SEASON';
  let initialStandings = [];

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const hasServerKey = Boolean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (supabaseUrl && hasServerKey && CODE_RE.test(rawCode) && !isSyntheticProbeToken(initialCode)) {
    try {
      const adm = createClient(supabaseUrl);
      const baseCols = 'league_code, circuit_code, player_key, display_name, games_played, wins_count, podiums_count, bounties_won, season_points';
      const legacyBaseCols = 'league_code, player_key, display_name, games_played, wins_count, podiums_count, bounties_won, season_points';
      let standingsRes = await adm
        .from('growth_league_standings')
        .select(`${baseCols}, claimed_at`)
        .or(`league_code.eq.${initialCode},circuit_code.eq.${initialCode}`)
        .order('season_points', { ascending: false })
        .order('wins_count', { ascending: false })
        .limit(40);
      if (standingsRes.error) {
        standingsRes = await adm
          .from('growth_league_standings')
          .select(baseCols)
          .or(`league_code.eq.${initialCode},circuit_code.eq.${initialCode}`)
          .order('season_points', { ascending: false })
          .order('wins_count', { ascending: false })
          .limit(40);
      }
      if (standingsRes.error) {
        standingsRes = await adm
          .from('growth_league_standings')
          .select(legacyBaseCols)
          .eq('league_code', initialCode)
          .order('season_points', { ascending: false })
          .order('wins_count', { ascending: false })
          .limit(40);
      }
      if (!standingsRes.error && Array.isArray(standingsRes.data)) {
        const cleanRows = standingsRes.data.filter((r) => !isSyntheticStandingsRow(r)).slice(0, 27);
        initialStandings = cleanRows.map((r, idx) => ({
          rank: idx + 1,
          displayName: String(r.display_name || `Player ${idx + 1}`),
          playerName: String(r.display_name || `Player ${idx + 1}`),
          seasonPoints: Number(r.season_points || 0),
          gamesPlayed: Number(r.games_played || 1),
          wins: Number(r.wins_count || 0),
          podiums: Number(r.podiums_count || 0),
          bounties: Number(r.bounties_won || 0),
          isClaimed: Boolean(r.claimed_at),
        }));
      }
    } catch {
      /* graceful offline fallback */
    }
  }

  return {
    props: {
      initialCode,
      initialStandings,
    },
  };
}

export default function EmbedLeagueStandingsWidget({
  initialCode = 'BL-SEASON',
  initialStandings = [],
}) {
  return (
    <>
      <Head>
        <title>Embed Poker League Standings | Smarter.Poker</title>
        <meta
          name="description"
          content="Embeddable Zero-Cookie Poker League Season Points Leaderboard Widget For Sports Bars, Pub Leagues, Campus Clubs, And Streamers From Smarter.Poker."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex, follow" />
        <link rel="canonical" href="https://smarter.poker/start/bar-league" />
      </Head>
      <EmbedLeagueStandingsClient initialCode={initialCode} initialStandings={initialStandings} />
    </>
  );
}
