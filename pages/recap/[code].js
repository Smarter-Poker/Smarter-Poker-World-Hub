import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { createClient } from '../../src/lib/supabaseServerClient';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';
import { isHeadlineListingCode } from '../../src/lib/growth/publicCharityListings.mjs';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;
const SYNTHETIC_PROBE_RE =
  /(?:^|[-_\s:])(?:e2e|postdeploy|synthetic|crest[-_]?cert|playwright|cypress|audit[-_]?probe|qa[\s_-]?(?:walkthrough|table|test)|smoke[\s_-]?test)(?:$|[-_\s:0-9])/i;

function isSyntheticProbeToken(val) {
  if (!val) return false;
  const s = String(val).trim();
  if (!s) return false;
  return SYNTHETIC_PROBE_RE.test(s) || /audit\.smarter\.poker/i.test(s);
}

function isSyntheticGrowthRow(row) {
  if (!row || typeof row !== 'object') return false;
  if (row.isSyntheticProbe === true || row.is_synthetic_probe === true) return true;
  if (
    row.payout_structure &&
    !Array.isArray(row.payout_structure) &&
    row.payout_structure.__clockMeta?.isSyntheticProbe
  ) {
    return true;
  }
  const meta = Array.isArray(row.payout_structure)
    ? row.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true)
    : row.metadata && typeof row.metadata === 'object'
      ? row.metadata
      : null;
  if (meta && (meta.isSyntheticProbe === true || meta.is_synthetic_probe === true)) return true;
  return [
    row.slug,
    row.table_code,
    row.league_code,
    row.organization_name,
    row.event_title,
    row.cobrand_vendor_name,
    row.circuit_code,
    meta?.circuit_code,
    row.display_name,
    row.player_key,
  ].some(isSyntheticProbeToken);
}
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

  const hasSensitiveQuery = Boolean(
    (typeof query?.ht === 'string' && query.ht.trim()) ||
      (query?.advance !== undefined && String(query.advance).trim() !== '')
  );
  let isSyntheticRecap = isSyntheticProbeToken(initialCode);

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
      if (await isHeadlineListingCode(adm, rawCode)) return { notFound: true };
      const clockCols = 'table_code, event_title, cobrand_vendor_name, vertical, total_entrants, rebuy_count, podium_winners, payout_structure, circuit_code, qualifying_spots';
      const baseCols = 'league_code, circuit_code, player_key, season_label, display_name, games_played, wins_count, podiums_count, bounties_won, season_points';
      const legacyBaseCols = 'league_code, season_label, display_name, games_played, wins_count, podiums_count, bounties_won, season_points';
      let [clockRes, standingsRes] = await Promise.all([
        adm.from('growth_live_clocks').select(clockCols).eq('table_code', initialCode).limit(1),
        adm.from('growth_league_standings').select(`${baseCols}, claimed_at`).or(`league_code.eq.${initialCode},circuit_code.eq.${initialCode}`).order('season_points', { ascending: false }).order('wins_count', { ascending: false }).limit(40),
      ]);
      if (standingsRes.error) {
        standingsRes = await adm.from('growth_league_standings').select(baseCols).or(`league_code.eq.${initialCode},circuit_code.eq.${initialCode}`).order('season_points', { ascending: false }).limit(40);
      }
      if (standingsRes.error) {
        standingsRes = await adm.from('growth_league_standings').select(legacyBaseCols).or(`league_code.eq.${initialCode},circuit_code.eq.${initialCode}`).order('season_points', { ascending: false }).limit(40);
      }
      const clockRow = !clockRes.error && Array.isArray(clockRes.data) ? clockRes.data[0] : null;
      if (clockRow) {
        const c = clockRow;
        if (isSyntheticGrowthRow(c)) {
          isSyntheticRecap = true;
        }
        if (c.event_title && !isSyntheticProbeToken(c.event_title)) initialEventTitle = String(c.event_title);
        if (c.vertical) initialVertical = String(c.vertical);
        initialTotalEntrants = Math.max(0, Number(c.total_entrants || 0));
        initialPodiumWinners = normalizePodiumList(c.podium_winners).filter((w) => !isSyntheticProbeToken(w.name));
        const meta = Array.isArray(c.payout_structure) ? c.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true) || {} : {};
        initialRebuyCount = Math.max(Number(c.rebuy_count || 0), Number(meta.rebuy_count || 0));
        initialBountiesCount = Math.max(0, Number(meta.bounty_claims_approved || 0));
        const circ = c.circuit_code || meta.circuit_code;
        if (typeof circ === 'string' && circ.trim() && !isSyntheticProbeToken(circ)) {
          initialCircuitCode = circ.trim().toUpperCase();
        }
        const spots = Number(c.qualifying_spots ?? meta.qualifying_spots);
        if (Number.isFinite(spots) && spots > 0) initialQualifyingSpots = Math.round(spots);
      }
      if (!standingsRes.error && Array.isArray(standingsRes.data)) {
        const cleanRows = standingsRes.data.filter((row) => !isSyntheticGrowthRow(row)).slice(0, 30);
        if (cleanRows[0]?.season_label) initialSeasonLabel = String(cleanRows[0].season_label);
        initialStandings = cleanRows.map((row, idx) => ({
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

  const isPrivateRecap = Boolean(hasSensitiveQuery || isSyntheticRecap);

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
    res.setHeader('X-Robots-Tag', isPrivateRecap ? 'noindex, nofollow' : 'noindex, follow');
    res.setHeader('Link', `<${canonicalUrl}>; rel="canonical"`);
    res.setHeader(
      'Cache-Control',
      isPrivateRecap ? 'private, no-store' : 'public, s-maxage=120, stale-while-revalidate=86400'
    );
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }

  if (res) {
    if (isPrivateRecap) {
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Referrer-Policy', 'no-referrer');
    } else {
      try {
        setPublicSeoHtmlCache(res, { req });
      } catch {
        /* ignore in unit tests */
      }
    }
    res.setHeader('Vary', 'Accept');
  }
  return {
    props: { initialCode, initialEventTitle, initialSeasonLabel, initialVertical, initialCircuitCode, initialQualifyingSpots, initialTotalEntrants, initialRebuyCount, initialBountiesCount, initialPodiumWinners, initialStandings, isPrivateRecap },
  };
}

export default function SessionRecapPage(props) {
  const {
    initialCode = 'BL-SEASON',
    initialEventTitle = 'Poker Night Official Recap',
    initialStandings = [],
    isPrivateRecap = false,
  } = props;
  const canonicalUrl = `https://smarter.poker/recap/${encodeURIComponent(initialCode)}`;
  const ogTitle = `${initialEventTitle} (${initialCode}) | Podium & Season Recap`;
  const ogImage = `https://smarter.poker/api/og/podium-card?code=${encodeURIComponent(initialCode)}`;
  const jsonLd = useMemo(() => {
    const base = pokerLeadEngine.buildGrowthToolJsonLd({ name: `${initialEventTitle} | Smarter.Poker Session Recap`, description: PAGE_DESC, canonicalPath: `/recap/${initialCode}` });
    return { '@context': 'https://schema.org', '@graph': [...(base['@graph'] || []), { '@type': 'ItemList', name: initialEventTitle, numberOfItems: initialStandings.length }] };
  }, [initialCode, initialEventTitle, initialStandings.length]);

  return (
    <div style={{ minHeight: '100vh', background: '#060d1a', color: '#f8fafc', fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", padding: '20px 16px 72px' }}>
      <Head>
        <title>Poker Night Podium &amp; Season Recap | Smarter.Poker</title>
        <meta name="description" content={PAGE_DESC} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="referrer" content="no-referrer" />
        {isPrivateRecap ? <meta name="robots" content="noindex, nofollow" /> : null}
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
