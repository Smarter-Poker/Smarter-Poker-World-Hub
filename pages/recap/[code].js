import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { createClient } from '../../src/lib/supabaseServerClient';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;
const PAGE_DESC =
  'Official Smarter.Poker Tournament Night Podium Winners, Knockout Bounties, And Updated Multi-Week Season Points Leaderboard Recap.';

const SessionRecapClient = dynamic(
  () => import('../../src/components/growth/SessionRecapClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', padding: '32px 0' }}>
        <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>Poker Night Podium &amp; Season Recap</h1>
      </main>
    ),
  }
);

function normalizePodiumList(rawWinners) {
  if (!Array.isArray(rawWinners)) return [];
  return rawWinners
    .map((w, idx) => {
      if (!w) return null;
      if (typeof w === 'string') return { place: idx + 1, name: w.trim() };
      const name = String(w.name || w.displayName || w.playerName || w.player || '').trim();
      return name ? { place: Number(w.place || idx + 1), name } : null;
    })
    .filter(Boolean)
    .slice(0, 10);
}

export async function getServerSideProps({ req, res, params, query }) {
  const rawCode = typeof params?.code === 'string' ? params.code.trim().toUpperCase() : 'BL-SEASON';
  const initialCode = CODE_RE.test(rawCode) ? rawCode : 'BL-SEASON';
  const canonicalUrl = `https://smarter.poker/recap/${encodeURIComponent(initialCode)}`;
  const lang = pokerLeadEngine.normalizeGrowthLang(query?.lang);
  const wantsMd = query?.format === 'md' || String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  let initialEventTitle = 'Poker Night Official Recap';
  let initialSeasonLabel = '2027 Season 1';
  let initialVertical = 'bar_leagues';
  let initialCircuitCode = '';
  let initialQualifyingSpots = 9;
  let initialTotalEntrants = 0;
  let initialRebuyCount = 0;
  let initialBountiesCount = 0;
  let initialPodiumWinners = [];
  let initialStandings = [];

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const hasServerKey = Boolean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);

  if (supabaseUrl && hasServerKey && CODE_RE.test(rawCode)) {
    try {
      const adm = createClient(supabaseUrl);
      const clockCols = 'table_code, event_title, vertical, total_entrants, rebuy_count, podium_winners, payout_structure, circuit_code, qualifying_spots';
      const baseCols = 'league_code, season_label, display_name, games_played, wins_count, podiums_count, bounties_won, season_points';
      let [clockRes, standingsRes] = await Promise.all([
        adm.from('growth_live_clocks').select(clockCols).eq('table_code', initialCode).limit(1),
        adm.from('growth_league_standings').select(`${baseCols}, claimed_at`).or(`league_code.eq.${initialCode},circuit_code.eq.${initialCode}`).order('season_points', { ascending: false }).order('wins_count', { ascending: false }).limit(30),
      ]);
      if (standingsRes.error) {
        standingsRes = await adm.from('growth_league_standings').select(baseCols).or(`league_code.eq.${initialCode},circuit_code.eq.${initialCode}`).order('season_points', { ascending: false }).limit(30);
      }
      const clockRow = !clockRes.error && Array.isArray(clockRes.data) ? clockRes.data[0] : clockRes?.data;
      if (clockRow) {
        const c = clockRow;
        if (c.event_title) initialEventTitle = String(c.event_title);
        if (c.vertical) initialVertical = String(c.vertical);
        initialTotalEntrants = Math.max(0, Number(c.total_entrants || 0));
        initialPodiumWinners = normalizePodiumList(c.podium_winners);
        const meta = Array.isArray(c.payout_structure) ? c.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true) || {} : {};
        initialRebuyCount = Math.max(Number(c.rebuy_count || 0), Number(meta.rebuy_count || 0));
        initialBountiesCount = Math.max(0, Number(meta.bounty_claims_approved || 0));
        const circ = c.circuit_code || meta.circuit_code;
        if (typeof circ === 'string' && circ.trim()) initialCircuitCode = circ.trim().toUpperCase();
        const spots = Number(c.qualifying_spots ?? meta.qualifying_spots);
        if (Number.isFinite(spots) && spots > 0) initialQualifyingSpots = Math.round(spots);
      }
      if (!standingsRes.error && Array.isArray(standingsRes.data)) {
        if (standingsRes.data[0]?.season_label) initialSeasonLabel = String(standingsRes.data[0].season_label);
        initialStandings = standingsRes.data.map((row, idx) => ({
          rank: idx + 1,
          displayName: String(row.display_name || `Player ${idx + 1}`),
          playerName: String(row.display_name || `Player ${idx + 1}`),
          seasonPoints: Number(row.season_points || 0),
          gamesPlayed: Number(row.games_played || 1),
          wins: Number(row.wins_count || 0),
          podiums: Number(row.podiums_count || 0),
          bounties: Number(row.bounties_won || 0),
          isClaimed: Boolean(row.claimed_at),
        }));
      }
    } catch { /* graceful offline fallback */ }
  }

  if (wantsMd && res) {
    let md = typeof pokerLeadEngine.renderGrowthPageMarkdown === 'function'
      ? pokerLeadEngine.renderGrowthPageMarkdown({ pageKey: 'session_recap', lang, code: initialCode, leagueCode: initialCode, eventTitle: initialEventTitle, podiumWinners: initialPodiumWinners, standings: initialStandings })
      : '';
    if (!md || !md.includes('/recap/')) {
      const podLines = initialPodiumWinners.map((w) => `- #${w.place}: ${w.name}`).join('\n');
      const stdLines = initialStandings.slice(0, 10).map((r) => `- #${r.rank} ${r.displayName}: ${r.seasonPoints} Pts (${r.wins}W / ${r.bounties} KO)`).join('\n');
      md = `# ${initialEventTitle} (${initialCode}) | Smarter.Poker\n\nCanonical URL: ${canonicalUrl}\n\n${PAGE_DESC}\n\n## Official Podium\n${podLines || '- Official Podium Standings Ready'}\n\n## Season Standings\n${stdLines || '- Standings Open'}\n`;
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<${canonicalUrl}>; rel="canonical"`);
    res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }

  if (res) res.setHeader('Vary', 'Accept');
  return {
    props: { initialCode, initialEventTitle, initialSeasonLabel, initialVertical, initialCircuitCode, initialQualifyingSpots, initialTotalEntrants, initialRebuyCount, initialBountiesCount, initialPodiumWinners, initialStandings },
  };
}

export default function SessionRecapPage(props) {
  const { initialCode = 'BL-SEASON', initialEventTitle = 'Poker Night Official Recap', initialStandings = [] } = props;
  const canonicalUrl = `https://smarter.poker/recap/${encodeURIComponent(initialCode)}`;
  const ogTitle = `${initialEventTitle} (${initialCode}) | Podium & Season Recap`;
  const ogImage = `https://smarter.poker/api/og/podium-card?code=${encodeURIComponent(initialCode)}`;
  const jsonLd = useMemo(() => {
    const base = pokerLeadEngine.buildGrowthToolJsonLd({ name: `${initialEventTitle} | Smarter.Poker Session Recap`, description: PAGE_DESC, canonicalPath: `/recap/${initialCode}`, faqs: [] });
    return { '@context': 'https://schema.org', '@graph': [...(base['@graph'] || []), { '@type': 'ItemList', name: initialEventTitle, numberOfItems: initialStandings.length }] };
  }, [initialCode, initialEventTitle, initialStandings.length]);

  return (
    <div style={{ minHeight: '100vh', background: '#060d1a', color: '#f8fafc', fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", padding: '20px 16px 72px' }}>
      <Head>
        <title>Poker Night Podium &amp; Season Recap | Smarter.Poker</title>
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
        <SessionRecapClient {...props} />
      </div>
    </div>
  );
}
