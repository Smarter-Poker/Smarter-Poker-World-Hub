import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import * as pokerLeadEngine from '../../../lib/growth/pokerLeadEngine.mjs';

const {
  BAR_LEAGUE_POINTS_SCALE,
  buildPoweredByOrganizerUrl,
  calculateLeaguePoints,
} = pokerLeadEngine;

function normalizeStandingsRows(rawRows) {
  if (!Array.isArray(rawRows)) return [];
  const mapped = rawRows.map((row, idx) => {
    const resolvedName = String(
      row?.displayName ||
        row?.display_name ||
        row?.playerName ||
        row?.player_name ||
        row?.name ||
        `Player ${idx + 1}`
    );
    return {
      rank: Number(row?.rank || idx + 1),
      displayName: resolvedName,
      playerName: resolvedName,
      seasonPoints: Number(
        row?.seasonPoints ??
          row?.season_points ??
          row?.totalPoints ??
          row?.total_points ??
          row?.points ??
          0
      ),
      wins: Number(row?.wins ?? row?.wins_count ?? row?.firstPlaceCount ?? row?.first_place_count ?? 0),
      podiums: Number(row?.podiums ?? row?.podiums_count ?? row?.top3Count ?? row?.top3_count ?? 0),
      bounties: Number(
        row?.bounties ?? row?.bounties_won ?? row?.knockoutBounties ?? row?.knockout_bounties ?? 0
      ),
      gamesPlayed: Number(row?.gamesPlayed ?? row?.games_played ?? row?.sessions ?? 1),
      isClaimed: Boolean(
        row?.isClaimed || row?.is_claimed || row?.claimedAt || row?.claimed_at
      ),
    };
  });
  mapped.sort((a, b) => b.seasonPoints - a.seasonPoints || b.wins - a.wins);
  mapped.forEach((r, idx) => {
    r.rank = idx + 1;
  });
  return mapped;
}

function escapeCsvCell(raw) {
  const str = String(raw ?? '').replace(/\r?\n/g, ' ').trim();
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function buildFallbackSocialPost({
  leagueCode,
  leagueTitle,
  seasonLabel,
  standings,
  qualifyingSpots,
  circuitCode,
}) {
  const scopeTag = circuitCode ? `${leagueTitle} (${circuitCode})` : `${leagueTitle} (${leagueCode})`;
  const topRows = standings.slice(0, 10);
  const lines = [
    `**${scopeTag} - ${seasonLabel} Top-10 Standings**`,
    `Playoff Cutline: Top ${qualifyingSpots} Qualify For Season Championship`,
    '',
    ...topRows.map(
      (r) =>
        `#${r.rank} ${r.playerName} - ${r.seasonPoints} Pts (${r.wins}W / ${r.podiums} Pod / ${r.bounties} KO)`
    ),
    '',
    `Full Live Standings & Door Check-In: https://smarter.poker/league/${encodeURIComponent(leagueCode)}`,
  ];
  return lines.join('\n');
}

function buildFallbackStandingsCsv(standings, qualifyingSpots, cutlinePoints) {
  const header =
    'Rank,Player,Season Points,Wins,Podiums,Knockout Bounties,Games Played,Playoff Status';
  const rows = standings.map((r) => {
    const status =
      r.rank <= qualifyingSpots
        ? 'Playoff Lock'
        : `+${Math.max(1, cutlinePoints - r.seasonPoints)} Pts To Cutline`;
    return [
      r.rank,
      r.playerName,
      r.seasonPoints,
      r.wins,
      r.podiums,
      r.bounties,
      r.gamesPlayed,
      status,
    ]
      .map(escapeCsvCell)
      .join(',');
  });
  return `${[header, ...rows].join('\r\n')}\r\n`;
}

export default function LeagueStandingsClient({
  initialCode = 'BL-SEASON',
  initialLeagueTitle = 'Poker Season Points & Standings',
  initialSeasonLabel = '2027 Season 1',
  initialCircuitCode = '',
  initialQualifyingSpots = 9,
  initialStandings = [],
  initialListingOrigin = '',
  initialOnlineWarmupClubUrl = '',
}) {
  const router = useRouter();
  const [standings, setStandings] = useState(() => normalizeStandingsRows(initialStandings));
  const [loading, setLoading] = useState(
    () => !Array.isArray(initialStandings) || initialStandings.length === 0
  );
  const [leagueTitle, setLeagueTitle] = useState(
    initialLeagueTitle || 'Poker Season Points & Standings'
  );
  const [seasonLabel, setSeasonLabel] = useState(initialSeasonLabel || '2027 Season 1');
  const [circuitCode, setCircuitCode] = useState(initialCircuitCode || '');
  const [qualifyingSpots, setQualifyingSpots] = useState(
    Number(initialQualifyingSpots) > 0 ? Number(initialQualifyingSpots) : 9
  );
  const [championshipDate, setChampionshipDate] = useState('');
  const [rollupMode, setRollupMode] = useState('venue');

  const [previewEntrants, setPreviewEntrants] = useState(24);
  const [previewFinish, setPreviewFinish] = useState(1);
  const [previewBounties, setPreviewBounties] = useState(2);
  const [copiedEmbed, setCopiedEmbed] = useState(false);
  const [copiedSocialPost, setCopiedSocialPost] = useState(false);
  const [copiedRankRowKey, setCopiedRankRowKey] = useState('');
  const [selectedPlayerName, setSelectedPlayerName] = useState('');
  const [listingOrigin, setListingOrigin] = useState(initialListingOrigin || '');
  const [onlineWarmupClubUrl, setOnlineWarmupClubUrl] = useState(initialOnlineWarmupClubUrl || '');
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [claimHostName, setClaimHostName] = useState('');
  const [claimEmail, setClaimEmail] = useState('');
  const [claimPhone, setClaimPhone] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimErr, setClaimErr] = useState('');
  const [claimResult, setClaimResult] = useState(null);

  const rawQueryCode =
    typeof router.query.code === 'string' ? router.query.code.trim().toUpperCase() : '';
  const activeCode = rawQueryCode || initialCode || 'BL-SEASON';

  useEffect(() => {
    if (!router.isReady) return;
    const qPlayer = typeof router.query.player === 'string' ? router.query.player.trim() : '';
    if (qPlayer) {
      setSelectedPlayerName(qPlayer);
    }
  }, [router.isReady, router.query.player]);

  const selectedPlayer = useMemo(() => {
    const needle = String(selectedPlayerName || '').trim().toLowerCase();
    if (!needle || standings.length === 0) return null;
    return (
      standings.find((r) => r.playerName.trim().toLowerCase() === needle) ||
      standings.find((r) => r.playerName.trim().toLowerCase().includes(needle)) ||
      null
    );
  }, [selectedPlayerName, standings]);

  const loadLeaderboard = useCallback(async (codeStr, scopeMode = 'venue') => {
    if (!codeStr) return;
    setLoading(true);
    try {
      const rollupQs = scopeMode === 'circuit' ? '&rollup=circuit' : '';
      const res = await fetch(
        `/api/growth/clock-sync?code=${encodeURIComponent(codeStr)}&include=league${rollupQs}`
      );
      const body = await res.json().catch(() => ({}));
      if (res.ok && body?.ok) {
        if (body.eventTitle || body.clock?.event_title || body.league?.title) {
          setLeagueTitle(String(body.eventTitle || body.league?.title || body.clock?.event_title));
        }
        if (body.seasonLabel) {
          setSeasonLabel(String(body.seasonLabel));
        }
        const meta = body.clock?.metadata || {};
        const incomingCircuit =
          body.circuitCode || body.circuit_code || meta.circuit_code || '';
        if (typeof incomingCircuit === 'string' && incomingCircuit.trim()) {
          setCircuitCode(incomingCircuit.trim().toUpperCase());
        }
        const incomingSpots = Number(
          body.qualifyingSpots ?? body.qualifying_spots ?? meta.qualifying_spots
        );
        if (Number.isFinite(incomingSpots) && incomingSpots > 0) {
          setQualifyingSpots(incomingSpots);
        }
        const incomingChampDate =
          body.championshipDate || body.championship_date || meta.championship_date || '';
        if (typeof incomingChampDate === 'string' && incomingChampDate.trim()) {
          setChampionshipDate(incomingChampDate.trim());
        }
        const incomingOrigin =
          body.listingOrigin || body.clock?.listing_origin || meta.listing_origin || '';
        if (typeof incomingOrigin === 'string' && incomingOrigin.trim()) {
          setListingOrigin(incomingOrigin.trim());
        }
        const incomingWarmup =
          body.onlineWarmupClubUrl || body.clock?.online_warmup_club_url || meta.online_warmup_club_url || '';
        if (typeof incomingWarmup === 'string' && incomingWarmup.trim()) {
          setOnlineWarmupClubUrl(incomingWarmup.trim());
        }
        const rawRows =
          (Array.isArray(body.standings) && body.standings) ||
          (Array.isArray(body.leagueStandings) && body.leagueStandings) ||
          (Array.isArray(body.leaderboard) && body.leaderboard) ||
          (Array.isArray(body.league?.standings) && body.league.standings) ||
          [];
        setStandings(normalizeStandingsRows(rawRows));
      }
    } catch {
      /* keep hydrated or empty state gracefully */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLeaderboard(activeCode, rollupMode);
  }, [activeCode, rollupMode, loadLeaderboard]);

  const safeCutline = Math.max(1, Number(qualifyingSpots) || 9);
  const cutlinePoints = useMemo(() => {
    if (standings.length === 0) return 0;
    const idx = Math.min(standings.length - 1, safeCutline - 1);
    return Number(standings[idx]?.seasonPoints || 0);
  }, [standings, safeCutline]);

  const simPoints = useMemo(
    () =>
      calculateLeaguePoints({
        finishPlace: previewFinish,
        totalEntrants: previewEntrants,
        bountiesWon: previewBounties,
      }),
    [previewFinish, previewEntrants, previewBounties]
  );

  const poweredByHref = useMemo(
    () =>
      buildPoweredByOrganizerUrl({
        surface: 'league_leaderboard',
        vertical: 'bar_leagues',
        code: activeCode,
      }),
    [activeCode]
  );

  const embedIframeSnippet = useMemo(
    () =>
      `<iframe src="https://smarter.poker/embed/league-standings?code=${encodeURIComponent(activeCode)}" title="Smarter.Poker Live League Standings" width="100%" height="580" style="border:0;border-radius:12px;overflow:hidden;" loading="lazy"></iframe>`,
    [activeCode]
  );

  const handleCopyEmbedSnippet = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(embedIframeSnippet)
        .then(() => {
          setCopiedEmbed(true);
          window.setTimeout(() => setCopiedEmbed(false), 2500);
        })
        .catch(() => {});
    }
  };

  const buildPlayerRankBragPath = useCallback(
    (row) =>
      `/api/og/podium-card?mode=player_rank&code=${encodeURIComponent(activeCode)}&title=${encodeURIComponent(
        rollupMode === 'circuit' && circuitCode
          ? `Regional Circuit Standings (${circuitCode})`
          : leagueTitle
      )}&player=${encodeURIComponent(row.playerName)}&rank=${row.rank}&total=${
        standings.length
      }&points=${row.seasonPoints}&wins=${row.wins}&bounties=${row.bounties}&cutline=${safeCutline}`,
    [activeCode, rollupMode, circuitCode, leagueTitle, standings.length, safeCutline]
  );

  const buildPlayerVipPassPath = useCallback(
    (row) => {
      const effectiveTitle =
        rollupMode === 'circuit' && circuitCode
          ? `Regional Circuit Standings (${circuitCode})`
          : leagueTitle;
      const effectiveSeason = seasonLabel || '2027 Season 1';
      return `/api/og/podium-card?mode=vip_pass&code=${encodeURIComponent(activeCode)}&title=${encodeURIComponent(
        effectiveTitle
      )}&season=${encodeURIComponent(effectiveSeason)}&player=${encodeURIComponent(
        row.displayName
      )}&rank=${row.rank}&points=${row.seasonPoints}&verified=${row.isClaimed ? '1' : '0'}`;
    },
    [activeCode, rollupMode, circuitCode, leagueTitle, seasonLabel]
  );

  const handleSharePlayerRank = async (row) => {
    const bragPath = buildPlayerRankBragPath(row);
    const fullUrl = `https://smarter.poker${bragPath}`;
    const bragScanUrl = `https://smarter.poker/table-scan/${encodeURIComponent(activeCode)}?src=brag_card`;
    const shareCopyText = `${row.playerName} Is Ranked #${row.rank} (${row.seasonPoints} Pts) In ${leagueTitle} On Smarter.Poker! Join Next Game: ${bragScanUrl}`;
    const rowKey = `${row.rank}-${row.playerName}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `${row.playerName} - Rank #${row.rank} In ${leagueTitle}`,
          text: shareCopyText,
          url: bragScanUrl,
        });
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${shareCopyText}\nRank Card: ${fullUrl}`);
      }
      setCopiedRankRowKey(rowKey);
      window.setTimeout(() => {
        setCopiedRankRowKey((prev) => (prev === rowKey ? '' : prev));
      }, 2600);
    } catch {
      /* user dismissed native share or clipboard restricted */
    }
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(bragPath, '_blank', 'noopener,noreferrer');
    }
  };

  const handleCopyWeeklySocialPost = async () => {
    let text = '';
    if (typeof pokerLeadEngine.formatWeeklyLeagueSocialPost === 'function') {
      try {
        text = pokerLeadEngine.formatWeeklyLeagueSocialPost({
          leagueCode: activeCode,
          code: activeCode,
          leagueTitle,
          title: leagueTitle,
          seasonLabel,
          standings,
          qualifyingSpots: safeCutline,
          cutline: safeCutline,
          circuitCode: rollupMode === 'circuit' ? circuitCode : '',
        });
      } catch {
        text = '';
      }
    }
    if (!text) {
      text = buildFallbackSocialPost({
        leagueCode: activeCode,
        leagueTitle,
        seasonLabel,
        standings,
        qualifyingSpots: safeCutline,
        circuitCode: rollupMode === 'circuit' ? circuitCode : '',
      });
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedSocialPost(true);
        window.setTimeout(() => setCopiedSocialPost(false), 2600);
      }
    } catch {
      /* ignore */
    }
  };

  const handleDownloadStandingsCsv = () => {
    let csvText = '';
    if (typeof pokerLeadEngine.formatLeagueStandingsCsv === 'function') {
      try {
        csvText = pokerLeadEngine.formatLeagueStandingsCsv(standings, {
          leagueCode: activeCode,
          leagueTitle,
          seasonLabel,
          qualifyingSpots: safeCutline,
        });
      } catch {
        csvText = '';
      }
    }
    if (!csvText || typeof csvText !== 'string') {
      csvText = buildFallbackStandingsCsv(standings, safeCutline, cutlinePoints);
    }
    if (typeof window !== 'undefined' && typeof Blob !== 'undefined') {
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute(
        'download',
        `${activeCode.toLowerCase()}-${rollupMode === 'circuit' ? 'circuit' : 'season'}-standings.csv`
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
    }
  };

  const leaderRow = standings[0] || null;
  const maxGamesLogged = standings.reduce((m, r) => Math.max(m, r.gamesPlayed), 0);
  const resolvedWarmupClubUrl =
    onlineWarmupClubUrl ||
    `https://smarter.poker/hub/club-arena/?warmup=1&auto=1&table=${encodeURIComponent(
      activeCode
    )}&title=${encodeURIComponent(leagueTitle)}`;

  const handleClaimUnclaimedLeague = async (e) => {
    e.preventDefault();
    if (!activeCode || claimBusy) return;
    if (!claimEmail.trim() && !claimPhone.trim()) {
      setClaimErr('Enter Your League Director Email Or Mobile Number To Claim Controls.');
      return;
    }
    setClaimBusy(true);
    setClaimErr('');
    try {
      const res = await fetch('/api/growth/clock-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'claim_unclaimed_listing',
          code: activeCode,
          tableCode: activeCode,
          displayName: claimHostName.trim() || undefined,
          email: claimEmail.trim(),
          phone: claimPhone.trim(),
          smsOptIn: true,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setClaimErr(body?.error || 'Could Not Claim League Controls. Verify Contact Details.');
        return;
      }
      if (typeof window !== 'undefined' && body.captureToken) {
        try {
          window.localStorage.setItem(`sp_host_token_${activeCode}`, body.captureToken);
        } catch {
          /* ignore */
        }
      }
      setClaimResult({ tableCode: activeCode });
      setListingOrigin('organizer_claimed');
    } catch {
      setClaimErr('Network Error Claiming League Controls.');
    } finally {
      setClaimBusy(false);
    }
  };

  return (
    <div style={{ minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          paddingBottom: '18px',
          borderBottom: '1px solid rgba(148, 184, 224, 0.22)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '14px' }}>
          <Link
            href="/leagues"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '46px',
              color: '#38bdf8',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '14.5px',
            }}
          >
            <span>{'<- All Public Poker Leagues'}</span>
          </Link>

          <Link
            href="/start/bar-league"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '42px',
              padding: '0 12px',
              borderRadius: '10px',
              border: '1px solid rgba(148, 184, 224, 0.28)',
              background: '#081121',
              color: '#cbd5e1',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '13px',
            }}
          >
            League Director Suite
          </Link>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          <Link
            href={`/table-scan/${encodeURIComponent(activeCode)}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 16px',
              borderRadius: '12px',
              background: '#38bdf8',
              color: '#060d1a',
              textDecoration: 'none',
              fontWeight: 900,
              fontSize: '13.5px',
            }}
          >
            Open Mobile Seat Check-In &amp; Clock
          </Link>

          <Link
            href={`/tv/${encodeURIComponent(activeCode)}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 16px',
              borderRadius: '12px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: '#1d4ed8',
              color: '#f8fafc',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '13.5px',
            }}
          >
            Open 4K TV Clock Display
          </Link>

          <Link
            href={`/auth/signup?table=${encodeURIComponent(activeCode)}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 16px',
              borderRadius: '12px',
              border: '1px solid rgba(148, 184, 224, 0.3)',
              background: '#081121',
              color: '#38bdf8',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '13.5px',
            }}
          >
            Claim Season Player Account
          </Link>

          <Link
            href={`/recap/${encodeURIComponent(activeCode)}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 16px',
              borderRadius: '12px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: '#081121',
              color: '#38bdf8',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '13.5px',
            }}
          >
            Session Recap &amp; Podium
          </Link>

          <a
            href={`/api/og/event-flyer?code=${encodeURIComponent(activeCode)}`}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="download-league-event-flyer-link"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 16px',
              borderRadius: '12px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: '#1d4ed8',
              color: '#f8fafc',
              textDecoration: 'none',
              fontWeight: 900,
              fontSize: '13.5px',
            }}
          >
            Download Printable Event Flyer &amp; Story QR Card
          </a>

          <a
            href={`/api/calendar/charity-event.ics?code=${encodeURIComponent(activeCode)}&recurrence=weekly`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 16px',
              borderRadius: '12px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: '#081121',
              color: '#38bdf8',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '13.5px',
            }}
          >
            {'Add Game Night To Calendar (.ics)'}
          </a>
        </div>
      </header>

      <section style={{ padding: '26px 0 20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
          <span
            style={{
              padding: '5px 12px',
              borderRadius: '999px',
              background: 'rgba(56, 189, 248, 0.16)',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              color: '#38bdf8',
              fontSize: '12px',
              fontWeight: 800,
              textTransform: 'uppercase',
            }}
          >
            {`LEAGUE CODE: ${activeCode}`}
          </span>
          {seasonLabel ? (
            <span
              style={{
                padding: '5px 12px',
                borderRadius: '999px',
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                color: '#38bdf8',
                fontSize: '12px',
                fontWeight: 800,
              }}
            >
              {seasonLabel}
            </span>
          ) : null}
          {circuitCode ? (
            <span
              style={{
                padding: '5px 12px',
                borderRadius: '999px',
                background: '#0c192e',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#f8fafc',
                fontSize: '12px',
                fontWeight: 900,
              }}
            >
              {`CIRCUIT: ${circuitCode}`}
            </span>
          ) : null}
          <span
            style={{
              padding: '5px 12px',
              borderRadius: '999px',
              background: 'rgba(56, 189, 248, 0.14)',
              border: '1px solid rgba(56, 189, 248, 0.38)',
              color: '#38bdf8',
              fontSize: '12px',
              fontWeight: 900,
            }}
          >
            {`Playoff Cutline: Top ${safeCutline}${championshipDate ? ` · Finale ${championshipDate}` : ''}`}
          </span>

          {listingOrigin === 'public_unclaimed' ? (
            <span
              data-testid="unclaimed-public-league-badge"
              style={{
                padding: '5px 12px',
                borderRadius: '999px',
                background: 'rgba(56, 189, 248, 0.18)',
                border: '1.5px solid #38bdf8',
                color: '#f8fafc',
                fontSize: '12px',
                fontWeight: 900,
              }}
            >
              Unclaimed Public Event Listing
            </span>
          ) : null}
        </div>

        {listingOrigin === 'public_unclaimed' ? (
          <div
            data-testid="claim-unclaimed-league-banner"
            style={{
              marginBottom: '16px',
              background: '#0c192e',
              border: '1.5px solid #38bdf8',
              borderRadius: '16px',
              padding: '16px 18px',
              display: 'grid',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <div>
                <div style={{ fontSize: '12px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                  Unclaimed Public Event Listing
                </div>
                <div style={{ fontSize: '16.5px', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
                  Are You The Event Organizer? Claim Live TV Clock &amp; RSVP Controls
                </div>
              </div>
              <button
                type="button"
                onClick={() => setClaimModalOpen((v) => !v)}
                style={{
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#38bdf8',
                  color: '#060d1a',
                  fontWeight: 900,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                }}
              >
                {claimModalOpen ? 'Close Organizer Claim' : 'Are You The Event Organizer? Claim Live TV Clock & RSVP Controls'}
              </button>
            </div>

            {claimModalOpen ? (
              <form
                onSubmit={handleClaimUnclaimedLeague}
                role="dialog"
                aria-label="Claim Live League TV Clock And Standings Controls"
                style={{
                  background: '#060d1a',
                  border: '1px solid rgba(56, 189, 248, 0.38)',
                  borderRadius: '12px',
                  padding: '14px',
                  display: 'grid',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '8px' }}>
                  <input
                    type="text"
                    value={claimHostName}
                    onChange={(e) => setClaimHostName(e.target.value)}
                    placeholder="League Director Name"
                    aria-label="League Director Name"
                    style={{ minHeight: '44px', borderRadius: '9px', border: '1px solid rgba(148,184,224,0.3)', background: '#081121', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                  />
                  <input
                    type="email"
                    value={claimEmail}
                    onChange={(e) => setClaimEmail(e.target.value)}
                    placeholder="Organizer Email Address"
                    aria-label="Organizer Email Address"
                    style={{ minHeight: '44px', borderRadius: '9px', border: '1px solid rgba(148,184,224,0.3)', background: '#081121', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                  />
                  <input
                    type="tel"
                    value={claimPhone}
                    onChange={(e) => setClaimPhone(e.target.value)}
                    placeholder="Mobile Number For Host Remote"
                    aria-label="Mobile Number For Host Remote"
                    style={{ minHeight: '44px', borderRadius: '9px', border: '1px solid rgba(148,184,224,0.3)', background: '#081121', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                  />
                  <button
                    type="submit"
                    disabled={claimBusy}
                    style={{ minHeight: '44px', borderRadius: '9px', border: 'none', background: '#1d4ed8', color: '#f8fafc', fontWeight: 900, fontSize: '13.5px', cursor: claimBusy ? 'wait' : 'pointer' }}
                  >
                    {claimBusy ? 'Claiming Controls...' : 'Unlock League TV Clock & Standings'}
                  </button>
                </div>
                {claimErr ? <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>{claimErr}</div> : null}
              </form>
            ) : null}
          </div>
        ) : null}

        {claimResult ? (
          <div
            role="status"
            style={{
              marginBottom: '16px',
              padding: '14px 16px',
              borderRadius: '14px',
              background: 'rgba(56, 189, 248, 0.16)',
              border: '1.5px solid #38bdf8',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
            }}
          >
            <span style={{ fontSize: '14px', fontWeight: 900, color: '#f8fafc' }}>
              {`League Director Controls Claimed For ${claimResult.tableCode}!`}
            </span>
            <Link
              href={`/tv/${encodeURIComponent(claimResult.tableCode)}`}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 16px', borderRadius: '10px', background: '#38bdf8', color: '#060d1a', fontWeight: 900, fontSize: '13.5px', textDecoration: 'none' }}
            >
              Launch 4K TV Clock
            </Link>
          </div>
        ) : null}

        <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(28px, 4.6vw, 40px)', fontWeight: 900 }}>
          {leagueTitle}
        </h1>

        <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '820px' }}>
          Official Cumulative Season Standings Tracking Participation Points, Top-10 Final Table Finishes, Knockout Bounties, And Season Championship Playoff Cutlines.
        </p>

        {/* VENUE STANDINGS VS REGIONAL CIRCUIT TOGGLE */}
        {circuitCode ? (
          <div
            role="group"
            aria-label="Venue Standings Versus Regional Circuit Toggle"
            style={{
              marginTop: '16px',
              display: 'inline-flex',
              flexWrap: 'wrap',
              gap: '6px',
              background: '#081121',
              border: '1px solid rgba(56, 189, 248, 0.38)',
              borderRadius: '12px',
              padding: '4px',
            }}
          >
            <button
              type="button"
              onClick={() => setRollupMode('venue')}
              style={{
                minHeight: '42px',
                padding: '0 16px',
                borderRadius: '9px',
                border: 'none',
                background: rollupMode === 'venue' ? '#1d4ed8' : 'transparent',
                color: rollupMode === 'venue' ? '#f8fafc' : '#cbd5e1',
                fontWeight: 900,
                fontSize: '13.5px',
                cursor: 'pointer',
              }}
            >
              {`Venue Standings (${activeCode})`}
            </button>

            <button
              type="button"
              onClick={() => setRollupMode('circuit')}
              style={{
                minHeight: '42px',
                padding: '0 16px',
                borderRadius: '9px',
                border: 'none',
                background: rollupMode === 'circuit' ? '#38bdf8' : 'transparent',
                color: rollupMode === 'circuit' ? '#060d1a' : '#38bdf8',
                fontWeight: 900,
                fontSize: '13.5px',
                cursor: 'pointer',
              }}
            >
              {`Regional Circuit (${circuitCode})`}
            </button>
          </div>
        ) : null}
      </section>

      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
          gap: '14px',
          marginBottom: '22px',
        }}
      >
        <div
          style={{
            background: '#081121',
            border: '1px solid rgba(56, 189, 248, 0.38)',
            borderRadius: '16px',
            padding: '16px 18px',
          }}
        >
          <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
            Current Points Leader
          </div>
          <div style={{ fontSize: '22px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
            {leaderRow ? `${leaderRow.playerName} (${leaderRow.seasonPoints} Pts)` : 'Season Open'}
          </div>
        </div>

        <div
          style={{
            background: '#081121',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            borderRadius: '16px',
            padding: '16px 18px',
          }}
        >
          <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
            Playoff Cutline Threshold
          </div>
          <div style={{ fontSize: '24px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
            {`Top ${safeCutline} (${cutlinePoints} Pts)`}
          </div>
        </div>

        <div
          style={{
            background: '#081121',
            border: '1px solid rgba(148, 184, 224, 0.28)',
            borderRadius: '16px',
            padding: '16px 18px',
          }}
        >
          <div style={{ fontSize: '12px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>
            Ranked Players &amp; Sessions
          </div>
          <div style={{ fontSize: '24px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
            {`${standings.length} Players · ${maxGamesLogged} Sessions`}
          </div>
        </div>
      </section>

      <section
        style={{
          background: '#081121',
          border: '1px solid rgba(56, 189, 248, 0.32)',
          borderRadius: '20px',
          padding: '22px',
          marginBottom: '26px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            marginBottom: '16px',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 900 }}>
            {rollupMode === 'circuit' && circuitCode
              ? `Regional Circuit Standings (${circuitCode})`
              : 'Official Season Standings Table'}
          </h2>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              type="button"
              disabled={standings.length === 0}
              onClick={() => void handleCopyWeeklySocialPost()}
              style={{
                minHeight: '42px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                background: '#1d4ed8',
                color: '#f8fafc',
                fontWeight: 900,
                fontSize: '13px',
                cursor: standings.length === 0 ? 'default' : 'pointer',
              }}
            >
              {copiedSocialPost ? 'Copied Top-10 Post!' : 'Copy Facebook / Discord Top-10 Post'}
            </button>

            <button
              type="button"
              disabled={standings.length === 0}
              onClick={handleDownloadStandingsCsv}
              style={{
                minHeight: '42px',
                padding: '0 14px',
                borderRadius: '10px',
                border: 'none',
                background: '#38bdf8',
                color: '#060d1a',
                fontWeight: 900,
                fontSize: '13px',
                cursor: standings.length === 0 ? 'default' : 'pointer',
              }}
            >
              Download Standings CSV
            </button>

            <button
              type="button"
              onClick={() => void loadLeaderboard(activeCode, rollupMode)}
              style={{
                minHeight: '42px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid rgba(148, 184, 224, 0.28)',
                background: '#060d1a',
                color: '#38bdf8',
                fontWeight: 800,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              {loading ? 'Refreshing...' : 'Refresh Standings'}
            </button>
          </div>
        </div>

        {loading && standings.length === 0 ? (
          <div style={{ padding: '28px', textAlign: 'center', color: '#38bdf8', fontWeight: 800 }}>
            Loading Official League Standings...
          </div>
        ) : standings.length === 0 ? (
          <div
            style={{
              background: '#060d1a',
              border: '1px solid rgba(148, 184, 224, 0.22)',
              borderRadius: '14px',
              padding: '24px',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '17px', fontWeight: 900, color: '#f8fafc', marginBottom: '6px' }}>
              No Completed League Sessions Recorded Yet For {activeCode}
            </div>
            <p
              style={{
                margin: '0 auto 16px',
                maxWidth: '620px',
                fontSize: '14px',
                color: '#cbd5e1',
                lineHeight: 1.55,
              }}
            >
              As Soon As Your Host Saves Tonight Final Table Podium From The Mobile Host Remote Control, Player Points, Wins, Podiums, Knockout Bounties, And Playoff Cutlines Appear Here Automatically.
            </p>
            <Link
              href={`/table-scan/${encodeURIComponent(activeCode)}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '46px',
                padding: '0 18px',
                borderRadius: '12px',
                background: '#1d4ed8',
                color: '#f8fafc',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '14px',
              }}
            >
              Check In At Table {activeCode}
            </Link>
          </div>
        ) : (
          <div
            style={{
              overflowX: 'auto',
              borderRadius: '14px',
              border: '1px solid rgba(148, 184, 224, 0.22)',
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '14px' }}>
              <thead>
                <tr
                  style={{
                    background: '#060d1a',
                    borderBottom: '1px solid rgba(148, 184, 224, 0.22)',
                    color: '#cbd5e1',
                    textAlign: 'left',
                  }}
                >
                  <th style={{ padding: '12px 14px' }}>Rank</th>
                  <th style={{ padding: '12px 14px' }}>Player</th>
                  <th style={{ padding: '12px 14px' }}>Playoff Status</th>
                  <th style={{ padding: '12px 14px' }}>Season Points</th>
                  <th style={{ padding: '12px 14px' }}>Wins</th>
                  <th style={{ padding: '12px 14px' }}>Podiums</th>
                  <th style={{ padding: '12px 14px' }}>KO Bounties</th>
                  <th style={{ padding: '12px 14px' }}>Games</th>
                  <th style={{ padding: '12px 14px' }}>Brag Card</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((row, idx) => {
                  const isTop3 = row.rank <= 3;
                  const isQualified = row.rank <= safeCutline;
                  const ptsGap = Math.max(1, cutlinePoints - row.seasonPoints);
                  const rowKey = `${row.rank}-${row.playerName}`;
                  const isSelectedRow =
                    Boolean(selectedPlayer) &&
                    selectedPlayer.playerName === row.playerName &&
                    selectedPlayer.rank === row.rank;
                  const showCutlineAfter =
                    row.rank === safeCutline ||
                    (standings.length < safeCutline && idx === standings.length - 1);

                  return (
                    <React.Fragment key={rowKey}>
                      <tr
                        role="button"
                        tabIndex={0}
                        aria-label={`Open Season Career Profile For ${row.playerName}`}
                        onClick={() => setSelectedPlayerName(row.playerName)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedPlayerName(row.playerName);
                          }
                        }}
                        style={{
                          borderBottom: '1px solid rgba(148, 184, 224, 0.12)',
                          background: isSelectedRow
                            ? 'rgba(29, 78, 216, 0.28)'
                            : row.rank === 1
                              ? 'rgba(56, 189, 248, 0.1)'
                              : 'transparent',
                          cursor: 'pointer',
                        }}
                      >
                        <td
                          style={{
                            padding: '12px 14px',
                            fontWeight: 900,
                            color: isTop3 ? '#38bdf8' : '#cbd5e1',
                          }}
                        >
                          {`#${row.rank}`}
                        </td>
                        <td style={{ padding: '12px 14px', fontWeight: 800, color: '#f8fafc' }}>
                          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                            <span style={{ textDecoration: 'underline', textDecorationColor: 'rgba(56, 189, 248, 0.45)' }}>
                              {row.playerName}
                            </span>
                            {row.isClaimed ? (
                              <span
                                style={{
                                  display: 'inline-block',
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  fontSize: '10.5px',
                                  fontWeight: 900,
                                  background: 'rgba(56, 189, 248, 0.2)',
                                  border: '1px solid #38bdf8',
                                  color: '#38bdf8',
                                }}
                              >
                                Verified Claimed Profile
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td style={{ padding: '12px 14px' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 10px',
                              borderRadius: '999px',
                              fontSize: '11.5px',
                              fontWeight: 900,
                              background: isQualified
                                ? 'rgba(244, 248, 255, 0.18)'
                                : 'rgba(56, 189, 248, 0.14)',
                              border: isQualified
                                ? '1px solid rgba(244, 248, 255, 0.45)'
                                : '1px solid rgba(56, 189, 248, 0.35)',
                              color: isQualified ? '#f4f8ff' : '#38bdf8',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {isQualified ? 'Playoff Lock' : `+${ptsGap} Pts To Cutline`}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: '12px 14px',
                            fontWeight: 900,
                            color: '#38bdf8',
                            fontSize: '15px',
                          }}
                        >
                          {`${row.seasonPoints.toLocaleString()} Pts`}
                        </td>
                        <td style={{ padding: '12px 14px', fontWeight: 700, color: '#f8fafc' }}>
                          {row.wins}
                        </td>
                        <td style={{ padding: '12px 14px', fontWeight: 700, color: '#f8fafc' }}>
                          {row.podiums}
                        </td>
                        <td style={{ padding: '12px 14px', fontWeight: 700, color: '#38bdf8' }}>
                          {row.bounties}
                        </td>
                        <td style={{ padding: '12px 14px', color: '#cbd5e1' }}>
                          {row.gamesPlayed}
                        </td>
                        <td style={{ padding: '12px 14px' }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleSharePlayerRank(row);
                              }}
                              style={{
                                minHeight: '34px',
                                padding: '0 12px',
                                borderRadius: '8px',
                                border: '1px solid rgba(56, 189, 248, 0.45)',
                                background:
                                  copiedRankRowKey === rowKey ? '#38bdf8' : '#1d4ed8',
                                color:
                                  copiedRankRowKey === rowKey ? '#060d1a' : '#f8fafc',
                                fontWeight: 800,
                                fontSize: '12px',
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {copiedRankRowKey === rowKey ? 'Rank Card Copied' : 'Share Rank'}
                            </button>
                            <a
                              href={buildPlayerVipPassPath(row)}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                minHeight: '34px',
                                padding: '0 10px',
                                borderRadius: '8px',
                                border: '1px solid rgba(56, 189, 248, 0.45)',
                                background: '#081121',
                                color: '#38bdf8',
                                textDecoration: 'none',
                                fontWeight: 800,
                                fontSize: '12px',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              VIP Pass
                            </a>
                          </div>
                        </td>
                      </tr>

                      {showCutlineAfter ? (
                        <tr data-testid="playoff-cutline-divider">
                          <td
                            colSpan={9}
                            style={{
                              padding: '8px 14px',
                              background: 'rgba(56, 189, 248, 0.16)',
                              borderTop: '2px dashed #38bdf8',
                              borderBottom: '2px dashed #38bdf8',
                              color: '#38bdf8',
                              fontWeight: 900,
                              fontSize: '12.5px',
                              textAlign: 'center',
                              textTransform: 'uppercase',
                              letterSpacing: '0.6px',
                            }}
                          >
                            {`--- Top ${safeCutline} Qualify For Season Championship${
                              championshipDate ? ` (${championshipDate})` : ''
                            } ---`}
                          </td>
                        </tr>
                      ) : null}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {selectedPlayer ? (
          <div
            role="region"
            aria-label="Player Season Career Profile"
            data-testid="player-season-career-drawer"
            style={{
              marginTop: '18px',
              background: '#060d1a',
              border: '2px solid #38bdf8',
              borderRadius: '16px',
              padding: '20px',
              display: 'grid',
              gap: '16px',
              minWidth: 0,
              maxWidth: '100%',
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                  <span
                    style={{
                      padding: '4px 10px',
                      borderRadius: '999px',
                      background: '#1d4ed8',
                      color: '#f8fafc',
                      fontSize: '11.5px',
                      fontWeight: 900,
                    }}
                  >
                    {`Rank #${selectedPlayer.rank} Of ${standings.length}`}
                  </span>
                  {selectedPlayer.isClaimed ? (
                    <span
                      style={{
                        padding: '4px 10px',
                        borderRadius: '999px',
                        background: 'rgba(56, 189, 248, 0.2)',
                        border: '1px solid #38bdf8',
                        color: '#38bdf8',
                        fontSize: '11.5px',
                        fontWeight: 900,
                      }}
                    >
                      Verified Claimed Profile
                    </span>
                  ) : (
                    <span
                      style={{
                        padding: '4px 10px',
                        borderRadius: '999px',
                        background: 'rgba(56, 189, 248, 0.14)',
                        border: '1px solid rgba(56, 189, 248, 0.4)',
                        color: '#38bdf8',
                        fontSize: '11.5px',
                        fontWeight: 800,
                      }}
                    >
                      Unclaimed Season Profile
                    </span>
                  )}
                </div>
                <h3 style={{ margin: 0, fontSize: '22px', fontWeight: 900, color: '#f8fafc' }}>
                  {`${selectedPlayer.displayName} - Player Season Career Profile`}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSelectedPlayerName('')}
                style={{
                  minHeight: '38px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.3)',
                  background: '#081121',
                  color: '#cbd5e1',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  cursor: 'pointer',
                }}
              >
                Close Profile
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 135px), 1fr))',
                gap: '10px',
              }}
            >
              <div style={{ background: '#081121', border: '1px solid rgba(56, 189, 248, 0.3)', borderRadius: '12px', padding: '12px' }}>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>Season Points</div>
                <div style={{ fontSize: '20px', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
                  {selectedPlayer.seasonPoints.toLocaleString()}
                </div>
              </div>
              <div style={{ background: '#081121', border: '1px solid rgba(148, 184, 224, 0.22)', borderRadius: '12px', padding: '12px' }}>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>Games Played</div>
                <div style={{ fontSize: '20px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
                  {selectedPlayer.gamesPlayed}
                </div>
              </div>
              <div style={{ background: '#081121', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: '12px', padding: '12px' }}>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>Nightly Wins</div>
                <div style={{ fontSize: '20px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
                  {selectedPlayer.wins}
                </div>
              </div>
              <div style={{ background: '#081121', border: '1px solid rgba(148, 184, 224, 0.22)', borderRadius: '12px', padding: '12px' }}>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>Top-3 Podiums</div>
                <div style={{ fontSize: '20px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
                  {selectedPlayer.podiums}
                </div>
              </div>
              <div style={{ background: '#081121', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: '12px', padding: '12px' }}>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>KO Bounties</div>
                <div style={{ fontSize: '20px', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
                  {selectedPlayer.bounties}
                </div>
              </div>
              <div style={{ background: '#081121', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: '12px', padding: '12px' }}>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                  {`Cutline Delta (Top ${safeCutline})`}
                </div>
                <div style={{ fontSize: '15px', fontWeight: 900, color: selectedPlayer.rank <= safeCutline ? '#f4f8ff' : '#38bdf8', marginTop: '6px' }}>
                  {selectedPlayer.rank <= safeCutline
                    ? `Playoff Lock (+${Math.max(0, selectedPlayer.seasonPoints - cutlinePoints)} Pts)`
                    : `+${Math.max(1, cutlinePoints - selectedPlayer.seasonPoints)} Pts To Cutline`}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <button
                type="button"
                onClick={() => void handleSharePlayerRank(selectedPlayer)}
                style={{
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: '#081121',
                  color: '#38bdf8',
                  fontWeight: 900,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                }}
              >
                Share Player Rank Brag Card
              </button>

              <a
                href={buildPlayerRankBragPath(selectedPlayer)}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.3)',
                  background: '#081121',
                  color: '#f8fafc',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '13.5px',
                }}
              >
                Open Rank Card Image
              </a>

              <a
                href={buildPlayerVipPassPath(selectedPlayer)}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="download-verified-vip-pass-link"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  background: '#38bdf8',
                  color: '#060d1a',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '13.5px',
                }}
              >
                Download Verified VIP Pass
              </a>

              <Link
                href={`/recap/${encodeURIComponent(activeCode)}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: '#081121',
                  color: '#38bdf8',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '13.5px',
                }}
              >
                View Latest Session Recap
              </Link>

              <Link
                href={`/auth/signup?table=${encodeURIComponent(activeCode)}&player=${encodeURIComponent(selectedPlayer.displayName)}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 18px',
                  borderRadius: '10px',
                  border: '1px solid rgba(56, 189, 248, 0.5)',
                  background: '#1d4ed8',
                  color: '#f8fafc',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '13.5px',
                }}
              >
                Claim &amp; Lock My Career Stats
              </Link>
            </div>
          </div>
        ) : null}
      </section>

      <section
        style={{
          background: '#081121',
          border: '1px solid rgba(148, 184, 224, 0.24)',
          borderRadius: '20px',
          padding: '22px',
          marginBottom: '26px',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
          gap: '20px',
        }}
      >
        <div>
          <h2 style={{ margin: '0 0 10px', fontSize: '19px', fontWeight: 900 }}>
            Season Points Formula Explainer
          </h2>
          <p style={{ margin: '0 0 14px', fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.55 }}>
            Smarter.Poker League Standings Combine Consistent Attendance With Deep Final Table Runs And Knockout Action:
          </p>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
              gap: '8px',
              marginBottom: '12px',
            }}
          >
            {BAR_LEAGUE_POINTS_SCALE.map((pts, idx) => (
              <div
                key={idx}
                style={{
                  background: '#060d1a',
                  border: '1px solid rgba(148, 184, 224, 0.2)',
                  borderRadius: '10px',
                  padding: '8px',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '11.5px', color: '#cbd5e1', fontWeight: 700 }}>
                  {`#${idx + 1}`}
                </div>
                <div style={{ fontSize: '14px', color: '#38bdf8', fontWeight: 900 }}>
                  {`+${pts}`}
                </div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: '12.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
            Plus +10 Participation Points Every Session, +5 Points Per Knockout Bounty, And Field Multiplier Bonuses (1.1x At 20+ Entrants, 1.25x At 36+ Entrants).
          </div>
        </div>

        <div
          style={{
            background: '#060d1a',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            borderRadius: '16px',
            padding: '18px',
            display: 'grid',
            gap: '12px',
          }}
        >
          <div style={{ fontSize: '13px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
            Check Nightly Points Earned
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)',
              gap: '10px',
            }}
          >
            <div>
              <label
                htmlFor="lg-place"
                style={{
                  display: 'block',
                  fontSize: '12px',
                  fontWeight: 700,
                  color: '#cbd5e1',
                  marginBottom: '4px',
                }}
              >
                Finish Place
              </label>
              <input
                id="lg-place"
                type="number"
                min="1"
                max="100"
                value={previewFinish}
                onChange={(e) => setPreviewFinish(Math.max(1, Number(e.target.value) || 1))}
                style={{
                  width: '100%',
                  minHeight: '44px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  background: '#081121',
                  color: '#f8fafc',
                  padding: '0 10px',
                  fontSize: '16px',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div>
              <label
                htmlFor="lg-entrants"
                style={{
                  display: 'block',
                  fontSize: '12px',
                  fontWeight: 700,
                  color: '#cbd5e1',
                  marginBottom: '4px',
                }}
              >
                Total Entrants
              </label>
              <input
                id="lg-entrants"
                type="number"
                min="2"
                max="500"
                value={previewEntrants}
                onChange={(e) => setPreviewEntrants(Math.max(2, Number(e.target.value) || 18))}
                style={{
                  width: '100%',
                  minHeight: '44px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  background: '#081121',
                  color: '#f8fafc',
                  padding: '0 10px',
                  fontSize: '16px',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div>
              <label
                htmlFor="lg-kos"
                style={{
                  display: 'block',
                  fontSize: '12px',
                  fontWeight: 700,
                  color: '#cbd5e1',
                  marginBottom: '4px',
                }}
              >
                KO Bounties
              </label>
              <input
                id="lg-kos"
                type="number"
                min="0"
                max="50"
                value={previewBounties}
                onChange={(e) => setPreviewBounties(Math.max(0, Number(e.target.value) || 0))}
                style={{
                  width: '100%',
                  minHeight: '44px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  background: '#081121',
                  color: '#f8fafc',
                  padding: '0 10px',
                  fontSize: '16px',
                  boxSizing: 'border-box',
                }}
              />
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px',
              paddingTop: '10px',
              borderTop: '1px solid rgba(148, 184, 224, 0.16)',
            }}
          >
            <span style={{ fontSize: '13px', color: '#cbd5e1', fontWeight: 700 }}>
              {`${simPoints.participationPoints} Base + ${simPoints.placementPoints} Finish + ${simPoints.bountyPoints} KO`}
            </span>
            <span style={{ fontSize: '22px', fontWeight: 900, color: '#38bdf8' }}>
              {`${simPoints.totalPoints} Pts`}
            </span>
          </div>
        </div>
      </section>

      {/* YEAR-ROUND ONLINE WARMUP CLUB CARD (#12) */}
      <section
        data-testid="league-year-round-warmup-card"
        style={{
          background: '#0c192e',
          border: '1.5px solid rgba(56, 189, 248, 0.45)',
          borderRadius: '18px',
          padding: '20px 22px',
          marginBottom: '26px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '14px',
        }}
      >
        <div style={{ maxWidth: '680px' }}>
          <div style={{ fontSize: '12px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
            Between-Game Online League Club
          </div>
          <h2 style={{ margin: '4px 0 4px', fontSize: '19px', fontWeight: 900, color: '#f8fafc' }}>
            Join Official Year-Round Online Warmup Club In Club Arena
          </h2>
          <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
            Keep Your League Rivalry Running All Week Online And Practice Deepstack Spots Against AI Horses Between Live Sessions.
          </p>
        </div>

        <a
          href={resolvedWarmupClubUrl}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '46px',
            padding: '0 20px',
            borderRadius: '12px',
            background: '#38bdf8',
            color: '#060d1a',
            textDecoration: 'none',
            fontWeight: 900,
            fontSize: '14px',
          }}
        >
          Join Official Year-Round Online Warmup Club In Club Arena
        </a>
      </section>

      {/* EMBED LIVE STANDINGS CARD */}
      <section
        style={{
          background: '#0c192e',
          border: '1px solid rgba(56, 189, 248, 0.36)',
          borderRadius: '18px',
          padding: '20px 22px',
          marginBottom: '26px',
          display: 'grid',
          gap: '12px',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
              Zero-Cookie Website &amp; Tavern Embed Widget
            </div>
            <h2 style={{ margin: '4px 0 0', fontSize: '19px', fontWeight: 900, color: '#f8fafc' }}>
              Embed Live Standings On Your Bar, Club, Or Stream Website
            </h2>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <button
              type="button"
              onClick={handleCopyEmbedSnippet}
              style={{
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                background: '#1d4ed8',
                color: '#f8fafc',
                fontWeight: 800,
                fontSize: '13.5px',
                cursor: 'pointer',
              }}
            >
              {copiedEmbed ? 'Iframe Snippet Copied' : 'Copy Live Iframe Snippet'}
            </button>

            <Link
              href={`/embed/league-standings?code=${encodeURIComponent(activeCode)}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                border: '1px solid rgba(148, 184, 224, 0.32)',
                background: '#081121',
                color: '#cbd5e1',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '13.5px',
              }}
            >
              Preview Embed Widget
            </Link>
          </div>
        </div>

        <pre
          style={{
            margin: 0,
            padding: '12px 14px',
            borderRadius: '12px',
            background: '#060d1a',
            border: '1px solid rgba(148, 184, 224, 0.24)',
            color: '#38bdf8',
            fontSize: '12.5px',
            overflowX: 'auto',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-all',
          }}
        >
          {embedIframeSnippet}
        </pre>
      </section>

      <footer
        style={{
          marginBottom: '26px',
          background: '#081121',
          border: '1px solid rgba(56, 189, 248, 0.35)',
          borderRadius: '18px',
          padding: '22px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '14px',
        }}
      >
        <div>
          <div style={{ fontSize: '16px', fontWeight: 900, color: '#f8fafc' }}>
            Powered By Smarter.Poker - Launch A No-Cost Poker League
          </div>
          <div style={{ fontSize: '13.5px', color: '#cbd5e1', marginTop: '3px' }}>
            Run Multi-Week Pub, Home, Campus, Or Club Leagues With 4K TV Blind Clocks And Automatic Standings.
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          <Link
            href={`/auth/signup?table=${encodeURIComponent(activeCode)}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '46px',
              padding: '0 18px',
              borderRadius: '12px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: '#1d4ed8',
              color: '#f8fafc',
              textDecoration: 'none',
              fontWeight: 900,
              fontSize: '14px',
            }}
          >
            Claim Lifetime Player Stats
          </Link>

          <a
            href={poweredByHref}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '46px',
              padding: '0 20px',
              borderRadius: '12px',
              background: '#38bdf8',
              color: '#060d1a',
              textDecoration: 'none',
              fontWeight: 900,
              fontSize: '14px',
            }}
          >
            Launch Your No-Cost League Now
          </a>
        </div>
      </footer>
    </div>
  );
}
