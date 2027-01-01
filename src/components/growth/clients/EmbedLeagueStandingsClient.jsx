import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { buildPoweredByOrganizerUrl } from '../../../lib/growth/pokerLeadEngine.mjs';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;

function normalizeRows(rawRows) {
  if (!Array.isArray(rawRows)) return [];
  const list = rawRows.map((row, idx) => {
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
        row?.seasonPoints ?? row?.season_points ?? row?.totalPoints ?? row?.total_points ?? 0
      ),
      wins: Number(row?.wins ?? row?.wins_count ?? 0),
      podiums: Number(row?.podiums ?? row?.podiums_count ?? 0),
      bounties: Number(row?.bounties ?? row?.bounties_won ?? 0),
      gamesPlayed: Number(row?.gamesPlayed ?? row?.games_played ?? 1),
      isClaimed: Boolean(
        row?.isClaimed || row?.is_claimed || row?.claimedAt || row?.claimed_at
      ),
    };
  });
  list.sort((a, b) => b.seasonPoints - a.seasonPoints || b.wins - a.wins);
  list.forEach((r, idx) => {
    r.rank = idx + 1;
  });
  return list.slice(0, 27);
}

export default function EmbedLeagueStandingsClient({
  initialCode = 'BL-SEASON',
  initialStandings = [],
}) {
  const router = useRouter();
  const [activeCode, setActiveCode] = useState(initialCode || 'BL-SEASON');
  const [codeInput, setCodeInput] = useState(initialCode || 'BL-SEASON');
  const [leagueTitle, setLeagueTitle] = useState('Smarter.Poker Season League Standings');
  const [circuitCode, setCircuitCode] = useState('');
  const [qualifyingSpots, setQualifyingSpots] = useState(9);
  const [rollupMode, setRollupMode] = useState('venue');
  const [standings, setStandings] = useState(() => normalizeRows(initialStandings));
  const [loading, setLoading] = useState(
    () => !Array.isArray(initialStandings) || initialStandings.length === 0
  );
  const [embedDrawerOpen, setEmbedDrawerOpen] = useState(false);
  const [copiedEmbed, setCopiedEmbed] = useState(false);
  const [selectedPlayerName, setSelectedPlayerName] = useState('');
  const [copiedBragPlayer, setCopiedBragPlayer] = useState('');

  useEffect(() => {
    if (!router.isReady) return;
    const qCode = typeof router.query.code === 'string' ? router.query.code.trim().toUpperCase() : '';
    if (CODE_RE.test(qCode)) {
      setActiveCode(qCode);
      setCodeInput(qCode);
    }
    if (router.query.rollup === 'circuit') {
      setRollupMode('circuit');
    }
    const qPlayer = typeof router.query.player === 'string' ? router.query.player.trim() : '';
    if (qPlayer) {
      setSelectedPlayerName(qPlayer);
    }
  }, [router.isReady, router.query.code, router.query.rollup, router.query.player]);

  const selectedPlayer = useMemo(() => {
    const needle = String(selectedPlayerName || '').trim().toLowerCase();
    if (!needle || standings.length === 0) return null;
    return (
      standings.find((r) => r.playerName.trim().toLowerCase() === needle) ||
      standings.find((r) => r.playerName.trim().toLowerCase().includes(needle)) ||
      null
    );
  }, [selectedPlayerName, standings]);

  const loadStandings = useCallback(async (codeStr, scopeMode = 'venue') => {
    const clean = String(codeStr || '').trim().toUpperCase();
    if (!CODE_RE.test(clean)) return;
    setLoading(true);
    try {
      const rollupQs = scopeMode === 'circuit' ? '&rollup=circuit' : '';
      const res = await fetch(
        `/api/growth/clock-sync?code=${encodeURIComponent(clean)}&include=league${rollupQs}`
      );
      const body = await res.json().catch(() => ({}));
      if (res.ok && body?.ok) {
        if (body.eventTitle || body.clock?.event_title) {
          setLeagueTitle(String(body.eventTitle || body.clock?.event_title));
        }
        const meta = body.clock?.metadata || {};
        const incomingCircuit = body.circuitCode || body.circuit_code || meta.circuit_code || '';
        if (typeof incomingCircuit === 'string' && incomingCircuit.trim()) {
          setCircuitCode(incomingCircuit.trim().toUpperCase());
        } else if (scopeMode === 'venue') {
          setCircuitCode('');
        }
        const incomingSpots = Number(
          body.qualifyingSpots ?? body.qualifying_spots ?? meta.qualifying_spots
        );
        if (Number.isFinite(incomingSpots) && incomingSpots > 0) {
          setQualifyingSpots(incomingSpots);
        }
        const rawRows =
          (Array.isArray(body.standings) && body.standings) ||
          (Array.isArray(body.leagueStandings) && body.leagueStandings) ||
          [];
        setStandings(normalizeRows(rawRows));
      } else {
        setStandings([]);
      }
    } catch {
      setStandings([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStandings(activeCode, rollupMode);
  }, [activeCode, rollupMode, loadStandings]);

  const handleApplyCode = (e) => {
    e.preventDefault();
    const clean = codeInput.trim().toUpperCase();
    if (!CODE_RE.test(clean)) return;
    setRollupMode('venue');
    setActiveCode(clean);
  };

  const safeCutline = Math.max(1, Number(qualifyingSpots) || 9);
  const cutlinePoints = useMemo(() => {
    if (standings.length === 0) return 0;
    const idx = Math.min(standings.length - 1, safeCutline - 1);
    return Number(standings[idx]?.seasonPoints || 0);
  }, [standings, safeCutline]);

  const embedSnippet = useMemo(
    () =>
      `<iframe src="https://smarter.poker/embed/league-standings?code=${encodeURIComponent(activeCode)}${
        rollupMode === 'circuit' ? '&rollup=circuit' : ''
      }" title="Smarter.Poker Live League Standings" width="100%" height="580" style="border:0;border-radius:12px;overflow:hidden;" loading="lazy"></iframe>`,
    [activeCode, rollupMode]
  );

  const poweredByHref = useMemo(
    () =>
      buildPoweredByOrganizerUrl({
        surface: 'embed_league_standings',
        vertical: 'bar_leagues',
        code: activeCode,
      }),
    [activeCode]
  );

  const handleCopyEmbed = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(embedSnippet)
        .then(() => {
          setCopiedEmbed(true);
          window.setTimeout(() => setCopiedEmbed(false), 2500);
        })
        .catch(() => {});
    }
  };

  const buildPlayerRankBragUrl = useCallback(
    (row) =>
      `/api/og/podium-card?mode=player_rank&code=${encodeURIComponent(activeCode)}&title=${encodeURIComponent(
        leagueTitle
      )}&player=${encodeURIComponent(row.playerName)}&rank=${row.rank}&total=${
        standings.length
      }&points=${row.seasonPoints}&wins=${row.wins}&bounties=${row.bounties}&cutline=${safeCutline}`,
    [activeCode, leagueTitle, standings.length, safeCutline]
  );

  const handleShareEmbedPlayerRank = async (row) => {
    const bragPath = buildPlayerRankBragUrl(row);
    const fullBragUrl = `https://smarter.poker${bragPath}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullBragUrl);
        setCopiedBragPlayer(row.playerName);
        window.setTimeout(() => {
          setCopiedBragPlayer((prev) => (prev === row.playerName ? '' : prev));
        }, 2500);
      }
    } catch {
      /* ignore */
    }
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(bragPath, '_blank', 'noopener,noreferrer');
    }
  };

  const leaderRow = standings[0] || null;

  return (
    <div
      style={{
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        background: '#060d1a',
        color: '#f8fafc',
        padding: '16px',
        minHeight: '100vh',
        boxSizing: 'border-box',
        display: 'grid',
        gap: '14px',
        alignContent: 'start',
        maxWidth: '100%',
        overflowX: 'hidden',
      }}
    >
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px',
          paddingBottom: '12px',
          borderBottom: '1px solid rgba(56, 189, 248, 0.28)',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
            {`Zero-Cookie Live Season Leaderboard · ${
              rollupMode === 'circuit' && circuitCode ? circuitCode : activeCode
            }`}
          </div>
          <h1 style={{ margin: '2px 0 0', fontSize: '18px', fontWeight: 900, color: '#f8fafc' }}>
            {leagueTitle}
          </h1>
        </div>

        <form onSubmit={handleApplyCode} style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <input
            type="search"
            autoComplete="off"
            spellCheck={false}
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && codeInput) {
                e.preventDefault();
                setCodeInput('');
              }
            }}
            placeholder="Search League Code (BL-SEASON)"
            aria-label="Search League Code"
            style={{
              minHeight: '40px',
              width: '175px',
              maxWidth: '100%',
              borderRadius: '10px',
              border: '1px solid rgba(148, 184, 224, 0.32)',
              background: '#081121',
              color: '#f8fafc',
              padding: '0 12px',
              fontSize: '16px',
              boxSizing: 'border-box',
            }}
          />
          <button
            type="submit"
            style={{
              minHeight: '40px',
              padding: '0 14px',
              borderRadius: '10px',
              border: 'none',
              background: '#1d4ed8',
              color: '#f8fafc',
              fontWeight: 800,
              fontSize: '13px',
              cursor: 'pointer',
            }}
          >
            {loading ? 'Loading...' : 'Load / Refresh'}
          </button>
        </form>
      </header>

      {/* VENUE STANDINGS VS REGIONAL CIRCUIT TOGGLE */}
      {circuitCode ? (
        <div
          role="group"
          aria-label="Venue Standings Versus Regional Circuit Toggle"
          style={{
            display: 'inline-flex',
            flexWrap: 'wrap',
            gap: '6px',
            background: '#081121',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            borderRadius: '10px',
            padding: '4px',
            justifySelf: 'start',
          }}
        >
          <button
            type="button"
            onClick={() => setRollupMode('venue')}
            style={{
              minHeight: '36px',
              padding: '0 12px',
              borderRadius: '8px',
              border: 'none',
              background: rollupMode === 'venue' ? '#1d4ed8' : 'transparent',
              color: rollupMode === 'venue' ? '#f8fafc' : '#cbd5e1',
              fontWeight: 800,
              fontSize: '12.5px',
              cursor: 'pointer',
            }}
          >
            {`Venue Standings (${activeCode})`}
          </button>

          <button
            type="button"
            onClick={() => setRollupMode('circuit')}
            style={{
              minHeight: '36px',
              padding: '0 12px',
              borderRadius: '8px',
              border: 'none',
              background: rollupMode === 'circuit' ? '#38bdf8' : 'transparent',
              color: rollupMode === 'circuit' ? '#060d1a' : '#38bdf8',
              fontWeight: 900,
              fontSize: '12.5px',
              cursor: 'pointer',
            }}
          >
            {`Regional Circuit (${circuitCode})`}
          </button>
        </div>
      ) : null}

      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 155px), 1fr))',
          gap: '10px',
        }}
      >
        <div
          style={{
            background: '#081121',
            border: '1px solid rgba(56, 189, 248, 0.38)',
            borderRadius: '12px',
            padding: '12px',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
            Points Leader
          </div>
          <div style={{ fontSize: '17px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
            {leaderRow ? `${leaderRow.playerName} (${leaderRow.seasonPoints} Pts)` : 'Season Open'}
          </div>
        </div>

        <div
          style={{
            background: '#081121',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            borderRadius: '12px',
            padding: '12px',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
            Playoff Cutline
          </div>
          <div style={{ fontSize: '18px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
            {`Top ${safeCutline} (${cutlinePoints} Pts)`}
          </div>
        </div>

        <div
          style={{
            background: '#081121',
            border: '1px solid rgba(148, 184, 224, 0.24)',
            borderRadius: '12px',
            padding: '12px',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>
            Ranked Players
          </div>
          <div style={{ fontSize: '18px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
            {standings.length}
          </div>
        </div>
      </section>

      <section
        style={{
          background: '#081121',
          border: '1px solid rgba(148, 184, 224, 0.26)',
          borderRadius: '14px',
          overflow: 'hidden',
        }}
      >
        {loading ? (
          <div style={{ padding: '24px', textAlign: 'center', color: '#38bdf8', fontWeight: 800, fontSize: '13.5px' }}>
            Loading Official League Standings...
          </div>
        ) : standings.length === 0 ? (
          <div style={{ padding: '22px', textAlign: 'center', color: '#cbd5e1', fontSize: '13.5px', lineHeight: 1.5 }}>
            {`No Completed League Sessions Recorded Yet For ${activeCode}. Results Appear Automatically As Soon As The Tournament Director Records Final Table Podiums.`}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
              <thead>
                <tr
                  style={{
                    background: '#0c192e',
                    borderBottom: '1px solid rgba(148, 184, 224, 0.22)',
                    color: '#cbd5e1',
                    textAlign: 'left',
                  }}
                >
                  <th style={{ padding: '10px 12px' }}>Rank</th>
                  <th style={{ padding: '10px 12px' }}>Player</th>
                  <th style={{ padding: '10px 12px' }}>Cutline</th>
                  <th style={{ padding: '10px 12px' }}>Points</th>
                  <th style={{ padding: '10px 12px' }}>Wins</th>
                  <th style={{ padding: '10px 12px' }}>Bounties</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((row, idx) => {
                  const isQualified = row.rank <= safeCutline;
                  const ptsGap = Math.max(1, cutlinePoints - row.seasonPoints);
                  const isSelectedRow =
                    Boolean(selectedPlayer) &&
                    selectedPlayer.playerName === row.playerName &&
                    selectedPlayer.rank === row.rank;
                  const showCutlineAfter =
                    row.rank === safeCutline ||
                    (standings.length < safeCutline && idx === standings.length - 1);

                  return (
                    <React.Fragment key={`${row.rank}-${row.playerName}`}>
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
                            padding: '9px 12px',
                            fontWeight: 900,
                            color: row.rank <= 3 ? '#38bdf8' : '#cbd5e1',
                          }}
                        >
                          {`#${row.rank}`}
                        </td>
                        <td style={{ padding: '9px 12px', fontWeight: 800, color: '#f8fafc' }}>
                          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                            <span style={{ textDecoration: 'underline', textDecorationColor: 'rgba(56, 189, 248, 0.45)' }}>
                              {row.playerName}
                            </span>
                            {row.isClaimed ? (
                              <span
                                style={{
                                  display: 'inline-block',
                                  padding: '1px 7px',
                                  borderRadius: '999px',
                                  fontSize: '10px',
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
                        <td style={{ padding: '9px 12px' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '2px 8px',
                              borderRadius: '999px',
                              fontSize: '11px',
                              fontWeight: 800,
                              background: isQualified
                                ? 'rgba(244, 248, 255, 0.18)'
                                : 'rgba(56, 189, 248, 0.14)',
                              color: isQualified ? '#f4f8ff' : '#38bdf8',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {isQualified ? 'Playoff Lock' : `+${ptsGap} Pts To Cutline`}
                          </span>
                        </td>
                        <td style={{ padding: '9px 12px', fontWeight: 900, color: '#38bdf8' }}>
                          {row.seasonPoints.toLocaleString()}
                        </td>
                        <td style={{ padding: '9px 12px', color: '#f8fafc' }}>{row.wins}</td>
                        <td style={{ padding: '9px 12px', color: '#38bdf8', fontWeight: 700 }}>
                          {row.bounties}
                        </td>
                      </tr>

                      {showCutlineAfter ? (
                        <tr data-testid="embed-playoff-cutline-divider">
                          <td
                            colSpan={6}
                            style={{
                              padding: '6px 12px',
                              background: 'rgba(56, 189, 248, 0.16)',
                              borderTop: '1.5px dashed #38bdf8',
                              borderBottom: '1.5px dashed #38bdf8',
                              color: '#38bdf8',
                              fontWeight: 900,
                              fontSize: '11.5px',
                              textAlign: 'center',
                              textTransform: 'uppercase',
                            }}
                          >
                            {`--- Top ${safeCutline} Qualify For Season Championship ---`}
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
      </section>

      {selectedPlayer ? (
        <section
          role="region"
          aria-label="Player Season Career Profile"
          data-testid="embed-player-season-career-drawer"
          style={{
            background: '#081121',
            border: '2px solid #38bdf8',
            borderRadius: '14px',
            padding: '14px',
            display: 'grid',
            gap: '12px',
            minWidth: 0,
            maxWidth: '100%',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                <span
                  style={{
                    padding: '3px 9px',
                    borderRadius: '999px',
                    background: '#1d4ed8',
                    color: '#f8fafc',
                    fontSize: '11px',
                    fontWeight: 900,
                  }}
                >
                  {`Rank #${selectedPlayer.rank}`}
                </span>
                {selectedPlayer.isClaimed ? (
                  <span
                    style={{
                      padding: '3px 9px',
                      borderRadius: '999px',
                      background: 'rgba(56, 189, 248, 0.2)',
                      border: '1px solid #38bdf8',
                      color: '#38bdf8',
                      fontSize: '11px',
                      fontWeight: 900,
                    }}
                  >
                    Verified Claimed Profile
                  </span>
                ) : null}
              </div>
              <h2 style={{ margin: 0, fontSize: '16.5px', fontWeight: 900, color: '#f8fafc' }}>
                {`${selectedPlayer.displayName} - Season Career Profile`}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setSelectedPlayerName('')}
              style={{
                minHeight: '34px',
                padding: '0 10px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 184, 224, 0.28)',
                background: '#060d1a',
                color: '#cbd5e1',
                fontWeight: 800,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              Close Profile
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 115px), 1fr))',
              gap: '8px',
              fontSize: '12.5px',
            }}
          >
            <div style={{ background: '#060d1a', border: '1px solid rgba(56, 189, 248, 0.3)', borderRadius: '10px', padding: '10px' }}>
              <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>Season Points</div>
              <div style={{ fontSize: '17px', fontWeight: 900, color: '#38bdf8', marginTop: '2px' }}>
                {selectedPlayer.seasonPoints.toLocaleString()}
              </div>
            </div>
            <div style={{ background: '#060d1a', border: '1px solid rgba(148, 184, 224, 0.22)', borderRadius: '10px', padding: '10px' }}>
              <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>Games Played</div>
              <div style={{ fontSize: '17px', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
                {selectedPlayer.gamesPlayed}
              </div>
            </div>
            <div style={{ background: '#060d1a', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: '10px', padding: '10px' }}>
              <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>Wins / Podiums</div>
              <div style={{ fontSize: '17px', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
                {`${selectedPlayer.wins}W / ${selectedPlayer.podiums}P`}
              </div>
            </div>
            <div style={{ background: '#060d1a', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: '10px', padding: '10px' }}>
              <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>KO Bounties</div>
              <div style={{ fontSize: '17px', fontWeight: 900, color: '#38bdf8', marginTop: '2px' }}>
                {selectedPlayer.bounties}
              </div>
            </div>
            <div style={{ background: '#060d1a', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: '10px', padding: '10px' }}>
              <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                {`Cutline (Top ${safeCutline})`}
              </div>
              <div style={{ fontSize: '13px', fontWeight: 900, color: selectedPlayer.rank <= safeCutline ? '#f4f8ff' : '#38bdf8', marginTop: '4px' }}>
                {selectedPlayer.rank <= safeCutline
                  ? `Playoff Lock (+${Math.max(0, selectedPlayer.seasonPoints - cutlinePoints)} Pts)`
                  : `+${Math.max(1, cutlinePoints - selectedPlayer.seasonPoints)} Pts To Cutline`}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              type="button"
              onClick={() => void handleShareEmbedPlayerRank(selectedPlayer)}
              style={{
                minHeight: '38px',
                padding: '0 12px',
                borderRadius: '8px',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                background: '#060d1a',
                color: '#38bdf8',
                fontWeight: 800,
                fontSize: '12.5px',
                cursor: 'pointer',
              }}
            >
              {copiedBragPlayer === selectedPlayer.playerName
                ? 'Copied Brag Card Link'
                : 'Share Player Rank Brag Card'}
            </button>

            <a
              href={`https://smarter.poker/auth/signup?table=${encodeURIComponent(activeCode)}&player=${encodeURIComponent(selectedPlayer.displayName)}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '38px',
                padding: '0 14px',
                borderRadius: '8px',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                background: '#1d4ed8',
                color: '#f8fafc',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '12.5px',
              }}
            >
              Claim &amp; Lock My Career Stats
            </a>
          </div>
        </section>
      ) : null}

      {embedDrawerOpen ? (
        <section
          style={{
            background: '#0c192e',
            border: '1px solid rgba(56, 189, 248, 0.36)',
            borderRadius: '12px',
            padding: '12px',
            display: 'grid',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8' }}>
              Copy Iframe Embed Snippet For Any Website
            </span>
            <button
              type="button"
              onClick={handleCopyEmbed}
              style={{
                minHeight: '36px',
                padding: '0 12px',
                borderRadius: '8px',
                border: 'none',
                background: '#1d4ed8',
                color: '#f8fafc',
                fontWeight: 800,
                fontSize: '12.5px',
                cursor: 'pointer',
              }}
            >
              {copiedEmbed ? 'Copied Snippet' : 'Copy Iframe Code'}
            </button>
          </div>
          <pre
            style={{
              margin: 0,
              padding: '10px',
              borderRadius: '8px',
              background: '#060d1a',
              color: '#cbd5e1',
              fontSize: '12px',
              overflowX: 'auto',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
            }}
          >
            {embedSnippet}
          </pre>
        </section>
      ) : null}

      <footer
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px',
          paddingTop: '10px',
          borderTop: '1px solid rgba(148, 184, 224, 0.2)',
          fontSize: '12.5px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button
            type="button"
            onClick={() => setEmbedDrawerOpen((v) => !v)}
            style={{
              minHeight: '38px',
              padding: '0 12px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              background: '#081121',
              color: '#38bdf8',
              fontWeight: 800,
              fontSize: '12.5px',
              cursor: 'pointer',
            }}
          >
            {embedDrawerOpen ? 'Hide Embed Snippet' : 'Embed Snippet'}
          </button>

          <a
            href={`https://smarter.poker/league/${encodeURIComponent(activeCode)}`}
            target="_blank"
            rel="noopener"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '38px',
              padding: '0 12px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 184, 224, 0.28)',
              background: '#081121',
              color: '#cbd5e1',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '12.5px',
            }}
          >
            Open Full Standings
          </a>

          <a
            href="https://smarter.poker/leagues"
            target="_blank"
            rel="noopener"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '38px',
              padding: '0 12px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              background: '#081121',
              color: '#38bdf8',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '12.5px',
            }}
          >
            All Leagues
          </a>

          <a
            href={`https://smarter.poker/auth/signup?table=${encodeURIComponent(activeCode)}`}
            target="_blank"
            rel="noopener"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '38px',
              padding: '0 12px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: '#1d4ed8',
              color: '#f8fafc',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '12.5px',
            }}
          >
            Claim Player Stats
          </a>
        </div>

        <a
          href={poweredByHref}
          target="_blank"
          rel="noopener"
          style={{ color: '#38bdf8', fontWeight: 800, textDecoration: 'none' }}
        >
          Powered By Smarter.Poker - Run Your Own No-Cost Poker League
        </a>
      </footer>
    </div>
  );
}
