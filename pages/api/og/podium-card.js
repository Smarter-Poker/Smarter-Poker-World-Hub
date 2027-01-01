/**
 * Dynamic OpenGraph 9:16 Story & Group-Chat Winner Podium Brag Card (1080x1920)
 * GET /api/og/podium-card?title=Thursday+Holdem+League&first=Mike+R&second=Sarah+C&third=Carlos+V&players=18&code=HG-88K9P2
 *
 * House style: #SMARTERDESIGN (0px corners, navy/cyan/emerald hardware, zero
 * banned gold hexes, zero em/en dashes). Every JSX <div> MUST have display:'flex'
 * for Satori compatibility.
 */
import React from 'react';
import { ImageResponse } from '@vercel/og';
import { buildQrMatrix } from '../../../src/lib/growth/qrSvg.mjs';
import {
  computeLeaguePlayoffCutline,
  isSyntheticGrowthRecord,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';

export const config = { runtime: 'edge' };
const OG_PODIUM_CACHE_CONTROL = 'public, max-age=120, s-maxage=120, stale-while-revalidate=600';

function box(style, ...children) {
  return React.createElement(
    'div',
    { style: { display: 'flex', ...style } },
    ...children
  );
}

function cleanCardText(raw, fallback = '', maxLen = 64) {
  const cleaned = String(raw ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u0000-\u001F\u007F\u2013\u2014]/g, '-')
    .replace(/[^\u0020-\u007E\u00A0-\u017F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || fallback).slice(0, maxLen);
}

function cleanPlayersInt(raw, fallback = 9) {
  const s = String(raw ?? '').trim();
  if (!/^\d+$/.test(s)) return fallback;
  const n = Number.parseInt(s, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(2, Math.min(10000, n));
}

function cleanBoundedInt(raw, fallback = 0, min = 0, max = 1000000) {
  const s = String(raw ?? '').trim();
  if (!/^\d+$/.test(s)) return fallback;
  const n = Number.parseInt(s, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

const CODE_LOOKUP_RE = /^[A-Z0-9-]{4,24}$/;

async function fetchPublicPodiumDataByCode(rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!CODE_LOOKUP_RE.test(code)) return null;
  const baseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = String(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  ).trim();
  if (!baseUrl || !serviceKey) return null;

  const headers = {
    apikey: serviceKey,
    ...(serviceKey.startsWith('eyJ') ? { Authorization: `Bearer ${serviceKey}` } : {}),
    Accept: 'application/json',
  };

  try {
    const signal = AbortSignal.timeout(2500);
    // Privacy law: NEVER select claimed_user_id or payout_structure on public OG card routes.
    const clockEndpoint = `${baseUrl}/rest/v1/growth_live_clocks?table_code=eq.${encodeURIComponent(
      code
    )}&select=table_code,event_title,podium_winners,total_entrants,qualifying_spots,circuit_code,cobrand_vendor_name&limit=1`;
    const standingsEndpoint = `${baseUrl}/rest/v1/growth_league_standings?league_code=eq.${encodeURIComponent(
      code
    )}&select=player_key,display_name,season_label,season_points,wins_count,podiums_count,bounties_won,games_played,claimed_at&order=season_points.desc,wins_count.desc,podiums_count.desc&limit=200`;

    const [clockResp, standingsResp] = await Promise.all([
      fetch(clockEndpoint, { method: 'GET', headers, signal }).catch(() => null),
      fetch(standingsEndpoint, { method: 'GET', headers, signal }).catch(() => null),
    ]);

    const clockRows = clockResp && clockResp.ok ? await clockResp.json().catch(() => []) : [];
    const standingsRows =
      standingsResp && standingsResp.ok ? await standingsResp.json().catch(() => []) : [];

    const rawClockRow = Array.isArray(clockRows) && clockRows[0] ? clockRows[0] : null;
    const clockRow =
      rawClockRow && !isSyntheticGrowthRecord(rawClockRow) ? rawClockRow : null;
    const filteredStandings = (Array.isArray(standingsRows) ? standingsRows : []).filter(
      (r) => r && !isSyntheticGrowthRecord(r)
    );
    if (!clockRow && filteredStandings.length === 0) return null;

    const qualifyingSpots =
      Number.isFinite(Number(clockRow?.qualifying_spots)) && Number(clockRow?.qualifying_spots) >= 1
        ? Math.max(1, Math.min(500, Math.round(Number(clockRow.qualifying_spots))))
        : 9;
    const rankedStandings = computeLeaguePlayoffCutline(filteredStandings, qualifyingSpots);
    const standings = rankedStandings.map((r) => ({
      rank: r.rank,
      player_key: r.player_key || null,
      display_name: r.display_name || null,
      season_label: r.season_label || null,
      season_points: Number(r.season_points || 0),
      wins_count: Number(r.wins_count || 0),
      podiums_count: Number(r.podiums_count || 0),
      bounties_won: Number(r.bounties_won || 0),
      games_played: Number(r.games_played || 0),
      isClaimed: Boolean(r.isClaimed || r.claimed_at),
      inPlayoffPosition: Boolean(r.inPlayoffPosition),
      pointsToCutline: Number(r.pointsToCutline || 0),
    }));

    const winners = Array.isArray(clockRow?.podium_winners) ? clockRow.podium_winners : [];
    const pickClockWinner = (place, idx) => {
      const hit = winners.find((w) => Number(w?.place) === place) ?? winners[idx];
      if (!hit) return '';
      if (typeof hit === 'string') return hit;
      return String(hit.name || hit.displayName || hit.player || '');
    };

    const clockFirst = pickClockWinner(1, 0);
    const clockSecond = pickClockWinner(2, 1);
    const clockThird = pickClockWinner(3, 2);

    return {
      title: clockRow?.event_title || null,
      qualifyingSpots,
      circuitCode: clockRow?.circuit_code || null,
      standings,
      clockFirst: clockFirst || null,
      clockSecond: clockSecond || null,
      clockThird: clockThird || null,
      clockPlayers: Number(clockRow?.total_entrants) >= 2 ? Number(clockRow.total_entrants) : null,
      leagueFirst: standings[0]?.display_name || null,
      leagueSecond: standings[1]?.display_name || null,
      leagueThird: standings[2]?.display_name || null,
      leaguePlayers: standings.length >= 2 ? standings.length : null,
      seasonLabel: standings[0]?.season_label || null,
    };
  } catch {
    return null;
  }
}

function normalizePlayerLookupKey(val) {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function matchPlayerInStandings(playerQuery, standings) {
  if (!Array.isArray(standings) || standings.length === 0) return null;
  const q = normalizePlayerLookupKey(playerQuery);
  if (!q) return null;
  const exact = standings.find(
    (s) =>
      normalizePlayerLookupKey(s?.display_name) === q ||
      normalizePlayerLookupKey(s?.player_key) === q
  );
  if (exact) return exact;
  const strippedQ = q.replace(/[^a-z0-9]/g, '');
  if (!strippedQ) return null;
  return (
    standings.find(
      (s) =>
        normalizePlayerLookupKey(s?.display_name).replace(/[^a-z0-9]/g, '') === strippedQ ||
        normalizePlayerLookupKey(s?.player_key).replace(/[^a-z0-9]/g, '') === strippedQ
    ) || null
  );
}

export function buildPodiumCardModel(searchParams, dbHydration = null) {
  const get = (k) => {
    if (!searchParams) return null;
    if (typeof searchParams.get === 'function') return searchParams.get(k);
    const v = searchParams[k];
    return Array.isArray(v) ? v[0] : (v ?? null);
  };
  const hasExplicitParam = (k) => {
    const val = get(k);
    return val !== null && val !== undefined && String(val).trim() !== '';
  };

  const hydratedStandings = Array.isArray(dbHydration?.standings) ? dbHydration.standings : [];
  const rawMode = cleanCardText(get('mode'), '', 24).toLowerCase();
  if (rawMode === 'vip_pass') {
    const code = cleanCardText(get('code'), 'BL-SEASON', 24).toUpperCase();
    const title = cleanCardText(
      get('title') || dbHydration?.title,
      'Smarter.Poker Verified League',
      64
    );
    const rawPlayerInput = get('player') || get('name');
    const matchedRow = rawPlayerInput
      ? matchPlayerInStandings(rawPlayerInput, hydratedStandings)
      : hydratedStandings[0] || null;
    const hasExplicitRank = hasExplicitParam('rank');
    const player = cleanCardText(
      rawPlayerInput || matchedRow?.display_name || dbHydration?.leagueFirst,
      'Checked-In Player',
      44
    );
    const rank = hasExplicitRank
      ? cleanBoundedInt(get('rank'), 1, 1, 10000)
      : matchedRow
        ? cleanBoundedInt(matchedRow.rank, 1, 1, 10000)
        : null;
    const points = hasExplicitParam('points')
      ? cleanBoundedInt(get('points'), 0, 0, 1000000)
      : matchedRow
        ? cleanBoundedInt(matchedRow.season_points, 0, 0, 1000000)
        : 0;
    const season = cleanCardText(
      get('season') || matchedRow?.season_label || dbHydration?.seasonLabel,
      '2027 Season 1',
      32
    );
    let isVerified = false;
    if (hasExplicitParam('verified')) {
      const rawVerified = String(get('verified')).trim().toLowerCase();
      isVerified = rawVerified === '1' || rawVerified === 'true';
    } else {
      isVerified = matchedRow ? Boolean(matchedRow.isClaimed) : false;
    }
    const scanDisplayPath = `Smarter.Poker/table-scan/${code}`;
    const scanTargetUrl = `https://smarter.poker/table-scan/${encodeURIComponent(code)}`;

    return {
      mode: 'vip_pass',
      isVipPass: true,
      isPlayerRank: false,
      isLeague: false,
      width: 1200,
      height: 630,
      code,
      title,
      player,
      rank,
      points,
      season,
      isVerified,
      matchedStanding: Boolean(matchedRow),
      verifiedLabel: isVerified ? 'VERIFIED LEAGUE PLAYER' : 'LEAGUE PLAYER PASS',
      rankHeadline: rank !== null ? `RANK #${rank}` : 'CHECKED-IN PLAYER',
      pointsHeadline: `${points} PTS`,
      scanDisplayPath,
      scanTargetUrl,
    };
  }

  if (rawMode === 'player_rank') {
    const code = cleanCardText(get('code'), 'BL-SEASON', 24).toUpperCase();
    const title = cleanCardText(
      get('title') || dbHydration?.title,
      'Smarter.Poker Season League',
      64
    );
    const rawPlayerInput = get('player') || get('name');
    const matchedRow = rawPlayerInput
      ? matchPlayerInStandings(rawPlayerInput, hydratedStandings)
      : hydratedStandings[0] || null;
    const hasExplicitRank = hasExplicitParam('rank');
    const player = cleanCardText(
      rawPlayerInput || matchedRow?.display_name,
      'League Contender',
      44
    );
    const rank = hasExplicitRank
      ? cleanBoundedInt(get('rank'), 1, 1, 10000)
      : matchedRow
        ? cleanBoundedInt(matchedRow.rank, 1, 1, 10000)
        : null;
    const defaultTotal = hydratedStandings.length > 0 ? hydratedStandings.length : 28;
    const minTotal = rank !== null ? rank : 1;
    const total = Math.max(
      minTotal,
      cleanBoundedInt(get('total') || get('players'), Math.max(minTotal, defaultTotal), 1, 10000)
    );
    const points = hasExplicitParam('points')
      ? cleanBoundedInt(get('points'), 0, 0, 1000000)
      : matchedRow
        ? cleanBoundedInt(matchedRow.season_points, 0, 0, 1000000)
        : 0;
    const wins = hasExplicitParam('wins')
      ? cleanBoundedInt(get('wins'), 0, 0, 10000)
      : matchedRow
        ? cleanBoundedInt(matchedRow.wins_count, 0, 0, 10000)
        : 0;
    const bounties = hasExplicitParam('bounties')
      ? cleanBoundedInt(get('bounties'), 0, 0, 10000)
      : matchedRow
        ? cleanBoundedInt(matchedRow.bounties_won, 0, 0, 10000)
        : 0;
    const cutline = cleanBoundedInt(
      get('cutline') ?? dbHydration?.qualifyingSpots,
      9,
      1,
      500
    );
    const rawCircuit = cleanCardText(
      get('circuit') || dbHydration?.circuitCode,
      '',
      24
    )
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '');
    const circuit = rawCircuit.length >= 4 ? rawCircuit : '';
    let isVerified = false;
    if (hasExplicitParam('verified')) {
      const rawVerified = String(get('verified')).trim().toLowerCase();
      isVerified = rawVerified === '1' || rawVerified === 'true';
    } else {
      isVerified = matchedRow ? Boolean(matchedRow.isClaimed) : false;
    }
    const inPlayoffPosition = rank !== null && rank <= cutline;
    const playoffBadgeLabel =
      rank === null
        ? 'CHECKED-IN PLAYER'
        : inPlayoffPosition
          ? `IN PLAYOFF POSITION (TOP ${cutline})`
          : `CHASING TOP ${cutline} CHAMPIONSHIP CUTLINE`;

    return {
      mode: 'player_rank',
      isPlayerRank: true,
      isLeague: false,
      width: 1200,
      height: 630,
      code,
      title,
      player,
      rank,
      total,
      points,
      wins,
      bounties,
      cutline,
      circuit,
      isVerified,
      matchedStanding: Boolean(matchedRow),
      inPlayoffPosition,
      badgeLabel: circuit ? `CIRCUIT ${circuit}` : 'SEASON RANK CARD',
      playoffBadgeLabel,
      rankHeadline: rank !== null ? `#${rank} OF ${total}` : 'CHECKED-IN PLAYER',
      pointsHeadline: `${points} PTS`,
      winsBountiesHeadline: `${wins} WINS / ${bounties} KOS`,
      hostedLine: `Smarter.Poker/League/${code} | Check-In Code: ${code}`,
    };
  }

  const isLeague = rawMode === 'league';
  const mode = isLeague ? 'league' : 'podium';
  const dbFirst = isLeague
    ? (dbHydration?.leagueFirst || dbHydration?.clockFirst)
    : (dbHydration?.clockFirst || dbHydration?.leagueFirst);
  const dbSecond = isLeague
    ? (dbHydration?.leagueSecond || dbHydration?.clockSecond)
    : (dbHydration?.clockSecond || dbHydration?.leagueSecond);
  const dbThird = isLeague
    ? (dbHydration?.leagueThird || dbHydration?.clockThird)
    : (dbHydration?.clockThird || dbHydration?.leagueThird);
  const dbPlayers = isLeague
    ? (dbHydration?.leaguePlayers || dbHydration?.clockPlayers)
    : (dbHydration?.clockPlayers || dbHydration?.leaguePlayers);

  const title = cleanCardText(
    get('title') || dbHydration?.title,
    isLeague ? 'Season Poker League Standings' : 'Poker Night Official Results',
    64
  );
  const first = cleanCardText(
    get('first') || get('p1') || get('leader') || dbFirst,
    isLeague ? 'Season Points Leader' : 'Champion',
    44
  );
  const second = cleanCardText(
    get('second') || get('p2') || dbSecond,
    isLeague ? '2nd In Season Points' : 'Runner-Up',
    44
  );
  const third = cleanCardText(
    get('third') || get('p3') || dbThird,
    isLeague ? '3rd In Season Points' : 'Third Place',
    44
  );
  const players = cleanPlayersInt(
    get('players') ?? (dbPlayers ? String(dbPlayers) : null),
    isLeague ? 28 : 9
  );
  const code = cleanCardText(get('code'), isLeague ? 'BL-SEASON' : 'HG-LIVE01', 20).toUpperCase();
  const season = cleanCardText(get('season') || dbHydration?.seasonLabel, 'Active Season', 32);

  return {
    mode,
    isPlayerRank: false,
    isLeague,
    width: 1080,
    height: 1920,
    title,
    first,
    second,
    third,
    players,
    code,
    season,
    badgeLabel: isLeague ? 'SEASON STANDINGS' : 'OFFICIAL PODIUM',
    subHeadline: isLeague
      ? `${players} Ranked Players | ${season} Points Leaderboard`
      : `${players} Entrants | Verified Tournament Clock Finish`,
    firstLabel: isLeague ? '1ST IN SEASON POINTS' : '1ST PLACE CHAMPION',
    firstPill: isLeague ? '#1 LEADER' : '#1 WINNER',
    secondLabel: isLeague ? '2ND IN SEASON POINTS' : '2ND PLACE RUNNER-UP',
    thirdLabel: isLeague ? '3RD IN SEASON POINTS' : '3RD PLACE PODIUM',
    hostedLine: isLeague
      ? `Smarter.Poker/League/${code} - League Code: ${code}`
      : `Hosted On Smarter.Poker - Table Code: ${code}`,
  };
}

export default async function handler(req) {
  try {
    const { searchParams } = new URL(req.url);
    const rawCode = String(searchParams.get('code') || '').trim().toUpperCase();
    const rawMode = String(searchParams.get('mode') || '').trim().toLowerCase();
    const needsStandingLookup = rawMode === 'vip_pass' || rawMode === 'player_rank';
    const hasExplicitWinners = Boolean(
      searchParams.get('first') ||
        searchParams.get('p1') ||
        searchParams.get('leader') ||
        searchParams.get('second') ||
        searchParams.get('p2') ||
        searchParams.get('third') ||
        searchParams.get('p3')
    );
    const dbHydration =
      rawCode && (needsStandingLookup || !hasExplicitWinners)
        ? await fetchPublicPodiumDataByCode(rawCode)
        : null;
    const model = buildPodiumCardModel(searchParams, dbHydration);

    if (model.isVipPass) {
      const badgeColor = model.isVerified ? '#f4f8ff' : '#38bdf8';
      let qrSvgEl = null;
      try {
        const matrix = buildQrMatrix(model.scanTargetUrl);
        const modCount = matrix.length;
        const quiet = 2;
        const viewSize = modCount + quiet * 2;
        const rects = [
          React.createElement('rect', {
            key: 'bg',
            x: 0,
            y: 0,
            width: viewSize,
            height: viewSize,
            fill: '#f8fafc',
          }),
        ];
        for (let r = 0; r < modCount; r += 1) {
          for (let c = 0; c < modCount; c += 1) {
            if (matrix[r][c]) {
              rects.push(
                React.createElement('rect', {
                  key: `${r}-${c}`,
                  x: c + quiet,
                  y: r + quiet,
                  width: 1,
                  height: 1,
                  fill: '#060d1a',
                })
              );
            }
          }
        }
        qrSvgEl = React.createElement(
          'svg',
          {
            width: 224,
            height: 224,
            viewBox: `0 0 ${viewSize} ${viewSize}`,
          },
          ...rects
        );
      } catch {
        qrSvgEl = box(
          {
            width: 224,
            height: 224,
            alignItems: 'center',
            justifyContent: 'center',
            background: '#f8fafc',
            color: '#060d1a',
            fontSize: 22,
            fontWeight: 900,
          },
          model.code
        );
      }

      return new ImageResponse(
        box(
          {
            width: '100%',
            height: '100%',
            flexDirection: 'column',
            justifyContent: 'space-between',
            background: 'linear-gradient(155deg, #060d1a 0%, #0f172a 55%, #060d1a 100%)',
            fontFamily: 'sans-serif',
            padding: '42px 54px',
            position: 'relative',
            border: '3px solid #1d4ed8',
          },
          box({
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: 8,
            background: 'linear-gradient(90deg, #1d4ed8 0%, #38bdf8 52%, #0284c7 100%)',
          }),
          box(
            {
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
            },
            box(
              { flexDirection: 'column' },
              box(
                {
                  fontSize: 24,
                  fontWeight: 900,
                  color: '#38bdf8',
                  letterSpacing: 2.5,
                },
                'SMARTER.POKER VIP PLAYER PASS'
              ),
              box(
                {
                  fontSize: 28,
                  fontWeight: 800,
                  color: '#f8fafc',
                  marginTop: 6,
                },
                model.title
              )
            ),
            box(
              {
                padding: '10px 18px',
                borderRadius: 0,
                background: '#0f172a',
                border: `2px solid ${badgeColor}`,
                color: badgeColor,
                fontSize: 18,
                fontWeight: 900,
                letterSpacing: 1.5,
                textTransform: 'uppercase',
              },
              model.verifiedLabel
            )
          ),
          box(
            {
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
              padding: '28px 36px',
              background: '#0f172a',
              border: '2px solid #1e293b',
              borderRadius: 0,
            },
            box(
              { flexDirection: 'column', maxWidth: '64%' },
              box(
                {
                  fontSize: 18,
                  fontWeight: 800,
                  color: '#94a3b8',
                  letterSpacing: 1.8,
                  textTransform: 'uppercase',
                },
                `${model.season} | PASS CODE ${model.code}`
              ),
              box(
                {
                  fontSize: model.player.length > 22 ? 44 : 54,
                  fontWeight: 900,
                  color: '#f8fafc',
                  marginTop: 10,
                  lineHeight: 1.1,
                },
                model.player
              ),
              box(
                {
                  marginTop: 20,
                  alignItems: 'center',
                },
                box(
                  {
                    padding: '10px 18px',
                    background: '#060d1a',
                    border: '2px solid #38bdf8',
                    color: '#38bdf8',
                    fontSize: 24,
                    fontWeight: 900,
                    marginRight: 16,
                  },
                  model.rankHeadline
                ),
                box(
                  {
                    padding: '10px 18px',
                    background: '#060d1a',
                    border: '2px solid #38bdf8',
                    color: '#f8fafc',
                    fontSize: 24,
                    fontWeight: 900,
                  },
                  model.pointsHeadline
                )
              )
            ),
            box(
              {
                flexDirection: 'column',
                alignItems: 'center',
                padding: '14px',
                background: '#060d1a',
                border: '2px solid #38bdf8',
                borderRadius: 0,
              },
              qrSvgEl,
              box(
                {
                  fontSize: 13,
                  fontWeight: 800,
                  color: '#cbd5e1',
                  marginTop: 8,
                  letterSpacing: 1,
                },
                'SCAN TO JOIN TABLE'
              )
            )
          ),
          box(
            {
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
              paddingTop: 14,
              borderTop: '2px solid #1e293b',
            },
            box(
              { fontSize: 20, fontWeight: 800, color: '#f8fafc' },
              model.scanDisplayPath
            ),
            box(
              { fontSize: 18, fontWeight: 700, color: '#38bdf8' },
              'Verified Season Standings & Live Pocket Blind Clock'
            )
          )
        ),
        {
          width: 1200,
          height: 630,
          headers: {
            'Cache-Control': OG_PODIUM_CACHE_CONTROL,
          },
        }
      );
    }

    if (model.isPlayerRank) {
      const accentColor = model.inPlayoffPosition ? '#f4f8ff' : '#38bdf8';
      const accentBg = model.inPlayoffPosition
        ? 'rgba(244,248,255,0.16)'
        : 'rgba(56,189,248,0.16)';

      return new ImageResponse(
        box(
          {
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            background: 'linear-gradient(155deg, #060d1a 0%, #0c192e 55%, #060d1a 100%)',
            fontFamily: 'sans-serif',
            padding: '46px 56px',
            position: 'relative',
            border: '3px solid #1d4ed8',
          },
          box({
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: 8,
            background: 'linear-gradient(90deg, #1d4ed8 0%, #38bdf8 52%, #0284c7 100%)',
            display: 'flex',
          }),
          box(
            {
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
            },
            box(
              { display: 'flex', flexDirection: 'column' },
              box(
                {
                  display: 'flex',
                  fontSize: 24,
                  fontWeight: 900,
                  color: '#38bdf8',
                  letterSpacing: 2.5,
                },
                'SMARTER.POKER'
              ),
              box(
                {
                  display: 'flex',
                  fontSize: 30,
                  fontWeight: 800,
                  color: '#f8fafc',
                  marginTop: 6,
                },
                model.title
              )
            ),
            box(
              {
                display: 'flex',
                padding: '10px 18px',
                borderRadius: 0,
                background: accentBg,
                border: `2px solid ${accentColor}`,
                color: accentColor,
                fontSize: 18,
                fontWeight: 900,
                letterSpacing: 1.4,
                textTransform: 'uppercase',
              },
              model.playoffBadgeLabel
            )
          ),
          box(
            {
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
              padding: '32px 40px',
              background: '#0c192e',
              border: `2px solid ${accentColor}`,
              borderRadius: 0,
            },
            box(
              { display: 'flex', flexDirection: 'column', maxWidth: '62%' },
              box(
                {
                  display: 'flex',
                  fontSize: 18,
                  fontWeight: 800,
                  color: '#38bdf8',
                  letterSpacing: 2,
                  textTransform: 'uppercase',
                },
                model.badgeLabel
              ),
              box(
                {
                  display: 'flex',
                  fontSize: model.player.length > 22 ? 46 : 56,
                  fontWeight: 900,
                  color: '#f8fafc',
                  marginTop: 8,
                  lineHeight: 1.1,
                },
                model.player
              ),
              box(
                {
                  display: 'flex',
                  fontSize: 24,
                  fontWeight: 800,
                  color: '#38bdf8',
                  marginTop: 14,
                  letterSpacing: 1.2,
                },
                model.winsBountiesHeadline
              )
            ),
            box(
              {
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
                padding: '20px 28px',
                background: '#060d1a',
                border: '2px solid #1d4ed8',
                borderRadius: 0,
              },
              box(
                {
                  display: 'flex',
                  fontSize: 42,
                  fontWeight: 900,
                  color: accentColor,
                  letterSpacing: 1,
                },
                model.rankHeadline
              ),
              box(
                {
                  display: 'flex',
                  fontSize: 34,
                  fontWeight: 900,
                  color: '#f8fafc',
                  marginTop: 8,
                },
                model.pointsHeadline
              )
            )
          ),
          box(
            {
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
              paddingTop: 16,
              borderTop: '2px solid #1d4ed8',
            },
            box(
              { display: 'flex', fontSize: 20, fontWeight: 800, color: '#f8fafc' },
              model.hostedLine
            ),
            box(
              { display: 'flex', fontSize: 18, fontWeight: 700, color: '#38bdf8' },
              'No-Cost League Clocks & Standings At Smarter.Poker'
            )
          )
        ),
        {
          width: 1200,
          height: 630,
          headers: {
            'Cache-Control': OG_PODIUM_CACHE_CONTROL,
          },
        }
      );
    }

    return new ImageResponse(
      box(
        {
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: 'linear-gradient(165deg, #050b16 0%, #0b1830 50%, #040914 100%)',
          fontFamily: 'sans-serif',
          padding: '88px 76px',
          position: 'relative',
          border: '3px solid #2b4663',
        },
        box({
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: 10,
          background: 'linear-gradient(90deg, #2563eb 0%, #38bdf8 52%, #0284c7 100%)',
          display: 'flex',
        }),
        box(
          { display: 'flex', flexDirection: 'column', width: '100%' },
          box(
            {
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
            },
            box(
              {
                display: 'flex',
                fontSize: 38,
                fontWeight: 900,
                color: '#F2F7FF',
                letterSpacing: 3,
              },
              'SMARTER.POKER'
            ),
            box(
              {
                display: 'flex',
                padding: '10px 20px',
                borderRadius: 0,
                background: 'rgba(56,189,248,0.16)',
                border: '2px solid #38bdf8',
                color: '#38bdf8',
                fontSize: 20,
                fontWeight: 800,
                letterSpacing: 1.5,
                textTransform: 'uppercase',
              },
              model.badgeLabel
            )
          ),
          box(
            {
              display: 'flex',
              fontSize: model.title.length > 36 ? 58 : 68,
              fontWeight: 900,
              color: '#F2F7FF',
              lineHeight: 1.12,
              marginTop: 52,
            },
            model.title
          ),
          box(
            {
              display: 'flex',
              fontSize: 28,
              fontWeight: 700,
              color: '#38bdf8',
              marginTop: 18,
              letterSpacing: 1,
              textTransform: 'uppercase',
            },
            model.subHeadline
          )
        ),
        box(
          {
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            marginTop: 32,
            marginBottom: 32,
          },
          box(
            {
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
              padding: '44px 48px',
              background: 'linear-gradient(135deg, #0f2642 0%, #0b1a2e 100%)',
              border: '3px solid #38bdf8',
              borderRadius: 0,
              marginBottom: 28,
            },
            box(
              {
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                width: '100%',
              },
              box(
                {
                  display: 'flex',
                  fontSize: 22,
                  fontWeight: 900,
                  color: '#38bdf8',
                  letterSpacing: 2,
                  textTransform: 'uppercase',
                },
                model.firstLabel
              ),
              box(
                {
                  display: 'flex',
                  padding: '6px 16px',
                  background: 'rgba(56,189,248,0.16)',
                  border: '1px solid #38bdf8',
                  color: '#38bdf8',
                  fontSize: 18,
                  fontWeight: 800,
                },
                model.firstPill
              )
            ),
            box(
              {
                display: 'flex',
                fontSize: 64,
                fontWeight: 900,
                color: '#FFFFFF',
                marginTop: 14,
              },
              model.first
            )
          ),
          box(
            {
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
              padding: '36px 44px',
              background: '#0d192b',
              border: '2px solid #38bdf8',
              borderRadius: 0,
              marginBottom: 24,
            },
            box(
              {
                display: 'flex',
                fontSize: 20,
                fontWeight: 800,
                color: '#38bdf8',
                letterSpacing: 1.8,
                textTransform: 'uppercase',
              },
              model.secondLabel
            ),
            box(
              {
                display: 'flex',
                fontSize: 48,
                fontWeight: 800,
                color: '#F2F7FF',
                marginTop: 10,
              },
              model.second
            )
          ),
          box(
            {
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
              padding: '34px 44px',
              background: '#0a1424',
              border: '2px solid #1d4ed8',
              borderRadius: 0,
            },
            box(
              {
                display: 'flex',
                fontSize: 20,
                fontWeight: 800,
                color: '#38bdf8',
                letterSpacing: 1.8,
                textTransform: 'uppercase',
              },
              model.thirdLabel
            ),
            box(
              {
                display: 'flex',
                fontSize: 44,
                fontWeight: 800,
                color: '#cbd5e1',
                marginTop: 10,
              },
              model.third
            )
          )
        ),
        box(
          {
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            paddingTop: 36,
            borderTop: '2px solid #2b4663',
          },
          box(
            { display: 'flex', fontSize: 28, fontWeight: 800, color: '#F2F7FF' },
            model.hostedLine
          ),
          box(
            {
              display: 'flex',
              fontSize: 22,
              fontWeight: 600,
              color: '#86DAFF',
              marginTop: 12,
            },
            'Run Free TV Blind Clocks, QR Seat Check-Ins & Charity Nights At Smarter.Poker/Start/Hub'
          )
        )
      ),
      {
        width: 1080,
        height: 1920,
        headers: {
          'Cache-Control': OG_PODIUM_CACHE_CONTROL,
        },
      }
    );
  } catch {
    return new Response('Failed to generate podium winner brag card', { status: 500 });
  }
}
