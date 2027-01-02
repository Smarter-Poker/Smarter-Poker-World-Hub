import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';

function normalizeStandings(rawRows) {
  if (!Array.isArray(rawRows)) return [];
  const mapped = rawRows.map((row, idx) => {
    const resolvedName = String(
      row?.displayName ||
        row?.display_name ||
        row?.playerName ||
        row?.player_name ||
        row?.name ||
        `Player ${idx + 1}`
    ).trim();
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
  mapped.sort((a, b) => b.seasonPoints - a.seasonPoints || b.wins - a.wins);
  mapped.forEach((r, idx) => {
    r.rank = idx + 1;
  });
  return mapped;
}

function normalizeWinners(rawWinners) {
  if (!Array.isArray(rawWinners)) return [];
  return rawWinners
    .map((w, idx) => {
      if (!w) return null;
      if (typeof w === 'string') return { place: idx + 1, name: w.trim() };
      const name = String(w.name || w.displayName || w.playerName || w.player || '').trim();
      if (!name) return null;
      return { place: Number(w.place || idx + 1), name };
    })
    .filter(Boolean)
    .slice(0, 10);
}

export default function SessionRecapClient({
  initialCode = 'BL-SEASON',
  initialEventTitle = 'Poker Night Official Recap',
  initialSeasonLabel = '2027 Season 1',
  initialCircuitCode = '',
  initialQualifyingSpots = 9,
  initialTotalEntrants = 0,
  initialRebuyCount = 0,
  initialBountiesCount = 0,
  initialPodiumWinners = [],
  initialStandings = [],
}) {
  const router = useRouter();
  const rawQueryCode =
    typeof router.query.code === 'string' && router.query.code.trim()
      ? router.query.code.trim().toUpperCase()
      : '';
  const code = rawQueryCode || initialCode || 'BL-SEASON';

  const [eventTitle, setEventTitle] = useState(initialEventTitle || 'Poker Night Official Recap');
  const [seasonLabel, setSeasonLabel] = useState(initialSeasonLabel || '2027 Season 1');
  const [circuitCode, setCircuitCode] = useState(initialCircuitCode || '');
  const [qualifyingSpots, setQualifyingSpots] = useState(
    Number(initialQualifyingSpots) > 0 ? Number(initialQualifyingSpots) : 9
  );
  const [totalEntrants, setTotalEntrants] = useState(Number(initialTotalEntrants || 0));
  const [rebuyCount, setRebuyCount] = useState(Number(initialRebuyCount || 0));
  const [bountiesCount, setBountiesCount] = useState(Number(initialBountiesCount || 0));
  const [podiumWinners, setPodiumWinners] = useState(() => normalizeWinners(initialPodiumWinners));
  const [standings, setStandings] = useState(() => normalizeStandings(initialStandings));
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedRecap, setCopiedRecap] = useState(false);

  // #10: 1-Tap Host Next-Game Rollover State (?advance=1&ht=<token>)
  const [hostPin, setHostPin] = useState('');
  const [savedHostToken, setSavedHostToken] = useState('');
  const [rolloverBusy, setRolloverBusy] = useState(false);
  const [rolloverError, setRolloverError] = useState('');
  const [rolloverResult, setRolloverResult] = useState(null);

  const [latchedAdvance, setLatchedAdvance] = useState(() => {
    if (router.query.advance === '1') return true;
    if (typeof window !== 'undefined') {
      try {
        return new URLSearchParams(window.location.search || '').get('advance') === '1';
      } catch {
        return false;
      }
    }
    return false;
  });
  const [latchedHostToken, setLatchedHostToken] = useState(() => {
    if (typeof router.query.ht === 'string' && router.query.ht.trim()) {
      return router.query.ht.trim();
    }
    if (typeof window !== 'undefined') {
      try {
        const fromSearch = (new URLSearchParams(window.location.search || '').get('ht') || '').trim();
        return fromSearch;
      } catch {
        return '';
      }
    }
    return '';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let shouldScrub = false;
    try {
      const sp = new URLSearchParams(window.location.search || '');
      const qAdv = sp.get('advance') || (typeof router.query.advance === 'string' ? router.query.advance : '');
      const qHt = (sp.get('ht') || (typeof router.query.ht === 'string' ? router.query.ht : '')).trim();
      if (qAdv === '1') {
        setLatchedAdvance(true);
      }
      if (qHt) {
        setLatchedHostToken((prev) => prev || qHt);
      }
      if (sp.has('advance') || sp.has('ht')) {
        sp.delete('advance');
        sp.delete('ht');
        shouldScrub = true;
        const nextQs = sp.toString();
        const cleanHref = `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}${window.location.hash || ''}`;
        if (window.history && typeof window.history.replaceState === 'function') {
          window.history.replaceState(window.history.state, '', cleanHref);
        }
      }
    } catch {
      /* ignore URL / history restrictions */
    }
    if (!shouldScrub && (router.query.advance === '1' || (typeof router.query.ht === 'string' && router.query.ht.trim()))) {
      if (router.query.advance === '1') setLatchedAdvance(true);
      if (typeof router.query.ht === 'string' && router.query.ht.trim()) {
        const cleanHt = router.query.ht.trim();
        setLatchedHostToken((prev) => prev || cleanHt);
      }
    }
  }, [router.isReady, router.query.advance, router.query.ht]);

  const isAdvanceMode = latchedAdvance || router.query.advance === '1';
  const hostRolloverToken =
    latchedHostToken ||
    (typeof router.query.ht === 'string' && router.query.ht.trim() ? router.query.ht.trim() : '');

  useEffect(() => {
    if (typeof window === 'undefined' || !code) return;
    try {
      const tok = window.localStorage.getItem(`sp_host_token_${code}`) || '';
      if (tok) setSavedHostToken(tok);
    } catch {
      /* ignore storage errors */
    }
  }, [code]);

  const refreshLiveRecap = useCallback(async (targetCode) => {
    if (!targetCode) return;
    try {
      const res = await fetch(
        `/api/growth/clock-sync?code=${encodeURIComponent(targetCode)}&include=league`
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) return;
      if (body.eventTitle || body.clock?.event_title) {
        setEventTitle(String(body.eventTitle || body.clock.event_title));
      }
      if (body.seasonLabel) setSeasonLabel(String(body.seasonLabel));
      const clock = body.clock || {};
      const meta = clock.metadata || {};
      if (Number(clock.total_entrants) > 0) setTotalEntrants(Number(clock.total_entrants));
      const nextRebuys = Number(body.rebuyCount ?? clock.rebuy_count ?? meta.rebuy_count);
      if (Number.isFinite(nextRebuys) && nextRebuys >= 0) setRebuyCount(nextRebuys);
      const nextBounties = Number(
        body.bountyClaimsApproved ?? meta.bounty_claims_approved ?? clock.bounties_count
      );
      if (Number.isFinite(nextBounties) && nextBounties >= 0) setBountiesCount(nextBounties);
      const nextWinners = normalizeWinners(clock.podium_winners || body.podiumWinners);
      if (nextWinners.length > 0) setPodiumWinners(nextWinners);
      const rawStandings =
        (Array.isArray(body.standings) && body.standings) ||
        (Array.isArray(body.leagueStandings) && body.leagueStandings) ||
        [];
      if (rawStandings.length > 0) {
        setStandings(normalizeStandings(rawStandings));
      }
      const incomingCircuit = body.circuitCode || clock.circuit_code || meta.circuit_code || '';
      if (typeof incomingCircuit === 'string' && incomingCircuit.trim()) {
        setCircuitCode(incomingCircuit.trim().toUpperCase());
      }
      const incomingSpots = Number(
        body.qualifyingSpots ?? clock.qualifying_spots ?? meta.qualifying_spots
      );
      if (Number.isFinite(incomingSpots) && incomingSpots > 0) {
        setQualifyingSpots(incomingSpots);
      }
    } catch {
      /* keep SSR snapshot gracefully */
    }
  }, []);

  useEffect(() => {
    void refreshLiveRecap(code);
  }, [code, refreshLiveRecap]);

  const resolvedPodium = useMemo(() => {
    if (podiumWinners.length > 0) {
      const pick = (place, idx) =>
        podiumWinners.find((w) => Number(w.place) === place) || podiumWinners[idx] || null;
      return [
        { place: 1, label: '1st Place Champion', winner: pick(1, 0) },
        { place: 2, label: '2nd Place Runner-Up', winner: pick(2, 1) },
        { place: 3, label: '3rd Place Podium', winner: pick(3, 2) },
      ];
    }
    return [
      {
        place: 1,
        label: '1st In Season Points',
        winner: standings[0] ? { place: 1, name: standings[0].displayName } : null,
      },
      {
        place: 2,
        label: '2nd In Season Points',
        winner: standings[1] ? { place: 2, name: standings[1].displayName } : null,
      },
      {
        place: 3,
        label: '3rd In Season Points',
        winner: standings[2] ? { place: 3, name: standings[2].displayName } : null,
      },
    ];
  }, [podiumWinners, standings]);

  const totalSeasonBounties = useMemo(() => {
    const sumStandings = standings.reduce((acc, r) => acc + Number(r.bounties || 0), 0);
    return Math.max(bountiesCount, sumStandings);
  }, [bountiesCount, standings]);

  const effectiveEntrants = useMemo(
    () => Math.max(totalEntrants, standings.length, podiumWinners.length),
    [totalEntrants, standings.length, podiumWinners.length]
  );

  const filteredStandings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return standings;
    return standings.filter((r) => r.displayName.toLowerCase().includes(q));
  }, [standings, searchQuery]);

  const handleShareRecap = async () => {
    const recapUrl = `https://smarter.poker/recap/${encodeURIComponent(code)}`;
    const firstWinner = resolvedPodium[0]?.winner?.name || '';
    const shareText = firstWinner
      ? `${eventTitle} (${code}) Official Podium Recap - 1st Place: ${firstWinner}! Full Standings & VIP Passes: ${recapUrl}`
      : `${eventTitle} (${code}) Official Podium & Season Standings Recap: ${recapUrl}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `${eventTitle} - Podium & Season Recap`,
          text: shareText,
          url: recapUrl,
        });
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
      }
      setCopiedRecap(true);
      window.setTimeout(() => setCopiedRecap(false), 2600);
    } catch {
      /* user cancelled share */
    }
  };

  const handleHostNextGameRollover = async (e) => {
    if (e) e.preventDefault();
    if (rolloverBusy) return;
    setRolloverBusy(true);
    setRolloverError('');
    try {
      const res = await fetch('/api/growth/clock-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableCode: code,
          code,
          action: 'rollover_next_game_and_blast',
          hostRolloverToken: hostRolloverToken || undefined,
          captureToken: savedHostToken || undefined,
          hostPin: hostPin.trim() || undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setRolloverError(
          body?.error ||
            'Could Not Advance Session. Verify Your Host Rollover Link Or Enter Your Host PIN.'
        );
        return;
      }
      setRolloverResult({
        nextEventDate:
          body.nextEventDate ||
          body.next_event_date ||
          body.scheduledDate ||
          'Upcoming Recurring Game Night',
        rollCallsQueued: Number(body.rollCallsQueued ?? body.roll_calls_queued ?? 0),
      });
    } catch {
      setRolloverError('Network Error Scheduling Next Session & Roll-Call Blast.');
    } finally {
      setRolloverBusy(false);
    }
  };

  return (
    <div
      style={{
        display: 'grid',
        gap: '22px',
        minWidth: 0,
        maxWidth: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* TOP NAVIGATION */}
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          paddingBottom: '16px',
          borderBottom: '1px solid rgba(148, 184, 224, 0.22)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px' }}>
          <Link
            href={`/league/${encodeURIComponent(code)}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '44px',
              color: '#38bdf8',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '14px',
            }}
          >
            {'<- Full Season Standings'}
          </Link>

          <Link
            href={`/table-scan/${encodeURIComponent(code)}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '42px',
              padding: '0 14px',
              borderRadius: '10px',
              border: '1px solid rgba(148, 184, 224, 0.28)',
              background: '#081121',
              color: '#cbd5e1',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '13px',
            }}
          >
            Next Game Seat Check-In
          </Link>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          <button
            type="button"
            onClick={() => void handleShareRecap()}
            data-testid="share-session-recap-btn"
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
            {copiedRecap ? 'Recap Link Copied!' : 'Share / Copy Session Recap'}
          </button>

          <a
            href={`/api/og/podium-card?code=${encodeURIComponent(code)}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 16px',
              borderRadius: '10px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: '#1d4ed8',
              color: '#f8fafc',
              textDecoration: 'none',
              fontWeight: 900,
              fontSize: '13.5px',
            }}
          >
            Download Story Podium Card
          </a>
        </div>
      </header>

      {/* #10: 1-TAP HOST NEXT-GAME ROLLOVER CONFIRMATION CARD */}
      {isAdvanceMode ? (
        <section
          aria-label="1-Tap Host Next-Game Rollover"
          data-testid="host-next-game-rollover-card"
          style={{
            background: '#0c192e',
            border: '2px solid #38bdf8',
            borderRadius: '18px',
            padding: '20px',
            display: 'grid',
            gap: '14px',
            minWidth: 0,
          }}
        >
          <div>
            <div
              style={{
                fontSize: '12px',
                fontWeight: 900,
                color: '#38bdf8',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
              }}
            >
              {`1-Tap Host Next-Game Rollover · ${code}`}
            </div>
            <h2 style={{ margin: '4px 0 6px', fontSize: '21px', fontWeight: 900, color: '#f8fafc' }}>
              Schedule Next Session &amp; Blast Roll-Call
            </h2>
            <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
              Reset Level 1 Blind Clock For Next Game Night, Preserve All Cumulative Season Points, And Queue 1-Tap IN/OUT Seat Roll-Calls To Your Opted-In Roster.
            </p>
          </div>

          {rolloverError ? (
            <div
              role="alert"
              style={{
                padding: '10px 14px',
                borderRadius: '10px',
                background: 'rgba(239, 68, 68, 0.16)',
                border: '1px solid #ef4444',
                color: '#fecaca',
                fontSize: '13px',
                fontWeight: 800,
              }}
            >
              {rolloverError}
            </div>
          ) : null}

          {rolloverResult ? (
            <div
              role="status"
              data-testid="host-rollover-confirmation"
              style={{
                padding: '14px 16px',
                borderRadius: '12px',
                background: 'rgba(56, 189, 248, 0.16)',
                border: '1.5px solid #38bdf8',
                color: '#f8fafc',
                display: 'grid',
                gap: '10px',
              }}
            >
              <div style={{ display: 'grid', gap: '4px' }}>
                <div style={{ fontSize: '15px', fontWeight: 900, color: '#38bdf8' }}>
                  Next Session Scheduled &amp; Roll-Call Queued!
                </div>
                <div style={{ fontSize: '13.5px', fontWeight: 800 }}>
                  {`Next Event Date: ${rolloverResult.nextEventDate} · Roll-Calls Queued: ${rolloverResult.rollCallsQueued}`}
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                <Link
                  href={`/tv/${encodeURIComponent(code)}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '42px',
                    padding: '0 16px',
                    borderRadius: '10px',
                    background: '#38bdf8',
                    color: '#060d1a',
                    textDecoration: 'none',
                    fontWeight: 900,
                    fontSize: '13px',
                  }}
                >
                  Open 4K TV Clock
                </Link>
                <Link
                  href={`/table-scan/${encodeURIComponent(code)}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '42px',
                    padding: '0 16px',
                    borderRadius: '10px',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    background: '#081121',
                    color: '#38bdf8',
                    textDecoration: 'none',
                    fontWeight: 800,
                    fontSize: '13px',
                  }}
                >
                  Open Player Check-In
                </Link>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleHostNextGameRollover}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
                gap: '10px',
                alignItems: 'center',
              }}
            >
              <input
                type="password"
                autoComplete="off"
                value={hostPin}
                onChange={(e) => setHostPin(e.target.value)}
                placeholder="Optional Host PIN (If Protected)"
                aria-label="Host PIN"
                style={{
                  width: '100%',
                  minHeight: '46px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.32)',
                  background: '#060d1a',
                  color: '#f8fafc',
                  padding: '0 14px',
                  fontSize: '16px',
                  boxSizing: 'border-box',
                }}
              />
              <button
                type="submit"
                disabled={rolloverBusy}
                data-testid="confirm-rollover-blast-btn"
                style={{
                  minHeight: '46px',
                  padding: '0 18px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#38bdf8',
                  color: '#060d1a',
                  fontWeight: 900,
                  fontSize: '14px',
                  cursor: rolloverBusy ? 'wait' : 'pointer',
                }}
              >
                {rolloverBusy
                  ? 'Scheduling Next Session...'
                  : 'Schedule Next Session & Blast Roll-Call'}
              </button>
            </form>
          )}
        </section>
      ) : null}

      {/* HERO & SUMMARY METRICS */}
      <section style={{ display: 'grid', gap: '12px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <span
            style={{
              padding: '4px 12px',
              borderRadius: '999px',
              background: 'rgba(56, 189, 248, 0.16)',
              border: '1px solid rgba(56, 189, 248, 0.42)',
              color: '#38bdf8',
              fontSize: '12px',
              fontWeight: 900,
              textTransform: 'uppercase',
            }}
          >
            {`OFFICIAL SESSION RECAP · ${code}`}
          </span>
          {seasonLabel ? (
            <span
              style={{
                padding: '4px 12px',
                borderRadius: '999px',
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.36)',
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
                padding: '4px 12px',
                borderRadius: '999px',
                background: '#0c192e',
                border: '1px solid rgba(56, 189, 248, 0.42)',
                color: '#f8fafc',
                fontSize: '12px',
                fontWeight: 900,
              }}
            >
              {`CIRCUIT: ${circuitCode}`}
            </span>
          ) : null}
        </div>

        <h1 style={{ margin: 0, fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900, color: '#f8fafc' }}>
          {eventTitle}
        </h1>
        <p style={{ margin: 0, fontSize: '15px', color: '#cbd5e1', lineHeight: 1.55, maxWidth: '820px' }}>
          Verified Final Table Podium Finishes, Knockout Bounty Totals, VIP Player League Passes, And Updated Championship Cutline Standings.
        </p>
      </section>

      {/* PODIUM WINNERS (1ST, 2ND, 3RD) */}
      <section
        aria-label="Official Podium Winners"
        data-testid="recap-podium-cards"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
          gap: '14px',
        }}
      >
        {resolvedPodium.map((slot) => {
          const isFirst = slot.place === 1;
          const winnerName = slot.winner?.name || 'Seat Open';
          const matchedStanding = slot.winner?.name
            ? standings.find(
                (r) =>
                  r.displayName.trim().toLowerCase() === slot.winner.name.trim().toLowerCase()
              ) || null
            : null;
          const podiumPoints = matchedStanding ? matchedStanding.seasonPoints : 0;
          const podiumVerified = matchedStanding?.isClaimed ? '1' : '0';
          const podiumRank = matchedStanding ? matchedStanding.rank : slot.place;
          return (
            <div
              key={slot.place}
              style={{
                background: isFirst ? '#0c192e' : '#081121',
                border: isFirst
                  ? '2px solid #f4f8ff'
                  : '1px solid rgba(56, 189, 248, 0.36)',
                borderRadius: '16px',
                padding: '18px',
                display: 'grid',
                gap: '8px',
                minWidth: 0,
              }}
            >
              <div
                style={{
                  fontSize: '12px',
                  fontWeight: 900,
                  color: isFirst ? '#f4f8ff' : '#38bdf8',
                  textTransform: 'uppercase',
                }}
              >
                {`#${slot.place} · ${slot.label}`}
              </div>
              <div style={{ fontSize: '22px', fontWeight: 900, color: '#f8fafc', wordBreak: 'break-word' }}>
                {winnerName}
              </div>
              {slot.winner?.name ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '4px' }}>
                  <a
                    href={`/api/og/podium-card?mode=vip_pass&code=${encodeURIComponent(code)}&title=${encodeURIComponent(eventTitle)}&season=${encodeURIComponent(seasonLabel || '2027 Season 1')}&player=${encodeURIComponent(slot.winner.name)}&rank=${podiumRank}&points=${podiumPoints}&verified=${podiumVerified}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      minHeight: '36px',
                      padding: '0 12px',
                      borderRadius: '8px',
                      background: '#1d4ed8',
                      color: '#f8fafc',
                      textDecoration: 'none',
                      fontSize: '12px',
                      fontWeight: 800,
                    }}
                  >
                    Download My VIP League Pass
                  </a>
                  <Link
                    href={`/auth/signup?table=${encodeURIComponent(code)}&player=${encodeURIComponent(slot.winner.name)}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      minHeight: '36px',
                      padding: '0 12px',
                      borderRadius: '8px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: '#060d1a',
                      color: '#38bdf8',
                      textDecoration: 'none',
                      fontSize: '12px',
                      fontWeight: 800,
                    }}
                  >
                    Claim &amp; Lock My Career Stats
                  </Link>
                </div>
              ) : null}
            </div>
          );
        })}
      </section>

      {/* ENTRANTS / REBUYS / BOUNTIES SUMMARY STRIP */}
      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))',
          gap: '12px',
        }}
      >
        <div
          style={{
            background: '#081121',
            border: '1px solid rgba(56, 189, 248, 0.32)',
            borderRadius: '14px',
            padding: '14px 16px',
          }}
        >
          <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
            Field Entrants
          </div>
          <div style={{ fontSize: '22px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
            {`${effectiveEntrants} Players`}
          </div>
        </div>

        <div
          style={{
            background: '#081121',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            borderRadius: '14px',
            padding: '14px 16px',
          }}
        >
          <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
            Knockout Bounties
          </div>
          <div style={{ fontSize: '22px', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
            {`${totalSeasonBounties} KOs`}
          </div>
        </div>

        <div
          style={{
            background: '#081121',
            border: '1px solid rgba(148, 184, 224, 0.24)',
            borderRadius: '14px',
            padding: '14px 16px',
          }}
        >
          <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>
            Rebuys &amp; Playoff Cutline
          </div>
          <div style={{ fontSize: '20px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
            {`${rebuyCount} Rebuys · Top ${qualifyingSpots}`}
          </div>
        </div>
      </section>

      {/* SEASON STANDINGS TABLE WITH CLAIM & VIP LEAGUE PASS LINKS */}
      <section
        style={{
          background: '#081121',
          border: '1px solid rgba(56, 189, 248, 0.32)',
          borderRadius: '18px',
          padding: '20px',
          display: 'grid',
          gap: '14px',
          minWidth: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 900, color: '#f8fafc' }}>
            Current Season Standings &amp; VIP Player Passes
          </h2>

          <input
            type="search"
            autoComplete="off"
            spellCheck={false}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setSearchQuery('');
              }
            }}
            placeholder="Search Player Name"
            aria-label="Search Player Name In Season Recap"
            style={{
              width: '240px',
              maxWidth: '100%',
              minHeight: '42px',
              borderRadius: '10px',
              border: '1px solid rgba(148, 184, 224, 0.3)',
              background: '#060d1a',
              color: '#f8fafc',
              padding: '0 12px',
              fontSize: '16px',
              boxSizing: 'border-box',
            }}
          />
        </div>

        {filteredStandings.length === 0 ? (
          <div
            style={{
              background: '#060d1a',
              border: '1px solid rgba(148, 184, 224, 0.22)',
              borderRadius: '12px',
              padding: '20px',
              textAlign: 'center',
              color: '#cbd5e1',
              fontSize: '14px',
            }}
          >
            {`No Ranked Players Recorded Yet For ${code}.`}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
              <thead>
                <tr
                  style={{
                    background: '#060d1a',
                    borderBottom: '1px solid rgba(148, 184, 224, 0.22)',
                    color: '#cbd5e1',
                    textAlign: 'left',
                  }}
                >
                  <th style={{ padding: '10px 12px' }}>Rank</th>
                  <th style={{ padding: '10px 12px' }}>Player</th>
                  <th style={{ padding: '10px 12px' }}>Points</th>
                  <th style={{ padding: '10px 12px' }}>Wins / Pod</th>
                  <th style={{ padding: '10px 12px' }}>KOs</th>
                  <th style={{ padding: '10px 12px' }}>Career Stats &amp; VIP Pass</th>
                </tr>
              </thead>
              <tbody>
                {filteredStandings.map((row) => (
                  <tr
                    key={`${row.rank}-${row.displayName}`}
                    style={{
                      borderBottom: '1px solid rgba(148, 184, 224, 0.12)',
                      background: row.rank <= 3 ? 'rgba(56, 189, 248, 0.06)' : 'transparent',
                    }}
                  >
                    <td
                      style={{
                        padding: '10px 12px',
                        fontWeight: 900,
                        color: row.rank <= 3 ? '#38bdf8' : '#cbd5e1',
                      }}
                    >
                      {`#${row.rank}`}
                    </td>
                    <td style={{ padding: '10px 12px', fontWeight: 800, color: '#f8fafc' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                        <span>{row.displayName}</span>
                        {row.isClaimed ? (
                          <span
                            style={{
                              padding: '2px 7px',
                              borderRadius: '999px',
                              background: 'rgba(56, 189, 248, 0.2)',
                              border: '1px solid #38bdf8',
                              color: '#38bdf8',
                              fontSize: '10.5px',
                              fontWeight: 900,
                            }}
                          >
                            Verified
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td style={{ padding: '10px 12px', fontWeight: 900, color: '#38bdf8' }}>
                      {`${row.seasonPoints.toLocaleString()} Pts`}
                    </td>
                    <td style={{ padding: '10px 12px', color: '#f8fafc' }}>
                      {`${row.wins}W / ${row.podiums}P`}
                    </td>
                    <td style={{ padding: '10px 12px', fontWeight: 800, color: '#38bdf8' }}>
                      {row.bounties}
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                        <Link
                          href={`/auth/signup?table=${encodeURIComponent(code)}&player=${encodeURIComponent(row.displayName)}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            minHeight: '36px',
                            padding: '0 10px',
                            borderRadius: '8px',
                            background: '#1d4ed8',
                            color: '#f8fafc',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: '12px',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Claim &amp; Lock My Career Stats
                        </Link>
                        <a
                          href={`/api/og/podium-card?mode=vip_pass&code=${encodeURIComponent(code)}&title=${encodeURIComponent(eventTitle)}&season=${encodeURIComponent(seasonLabel || '2027 Season 1')}&player=${encodeURIComponent(row.displayName)}&rank=${row.rank}&points=${row.seasonPoints}&verified=${row.isClaimed ? '1' : '0'}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            minHeight: '36px',
                            padding: '0 10px',
                            borderRadius: '8px',
                            border: '1px solid rgba(56, 189, 248, 0.45)',
                            background: '#060d1a',
                            color: '#38bdf8',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: '12px',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Download My VIP League Pass
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* VIRAL CONVERSION CARDS: PRACTICE AGAINST AI HORSES & CLONE LIVE CLOCK (#12 & #13) */}
      <section
        data-testid="recap-warmup-and-clone-cards"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
          gap: '14px',
        }}
      >
        <div
          style={{
            background: '#081526',
            border: '1.5px solid rgba(56, 189, 248, 0.45)',
            borderRadius: '16px',
            padding: '18px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
              Year-Round Online Practice Club
            </div>
            <h2 style={{ margin: '4px 0 6px', fontSize: '18px', fontWeight: 900, color: '#f8fafc' }}>
              {"Practice Tonight's Blinds Against AI Horses In Club Arena"}
            </h2>
            <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
              Sharpen Final-Table ICM And Short-Stack Spots Online Against AI Horses Before Next Session Night.
            </p>
          </div>
          <a
            href={`/hub/club-arena/?warmup=1&auto=1&table=${encodeURIComponent(code)}&title=${encodeURIComponent(eventTitle)}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '46px',
              padding: '0 16px',
              borderRadius: '11px',
              background: '#1d4ed8',
              color: '#f8fafc',
              fontWeight: 900,
              fontSize: '13.5px',
              textDecoration: 'none',
            }}
          >
            {"Practice Tonight's Blinds Against AI Horses In Club Arena"}
          </a>
        </div>

        <div
          style={{
            background: '#081526',
            border: '1.5px solid rgba(56, 189, 248, 0.45)',
            borderRadius: '16px',
            padding: '18px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
              1-Click Viral Host Cloning
            </div>
            <h2 style={{ margin: '4px 0 6px', fontSize: '18px', fontWeight: 900, color: '#f8fafc' }}>
              Run This Same Live Clock At Your Own Home Game
            </h2>
            <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
              Launch Your Own 4K Smart-TV Blind Clock, Door QR Check-In, And Automatic Podium Recaps In 60 Seconds.
            </p>
          </div>
          <Link
            href={`/start/home-game?ref=${encodeURIComponent(code)}&title=My%20Home%20Game`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '46px',
              padding: '0 16px',
              borderRadius: '11px',
              background: '#38bdf8',
              color: '#060d1a',
              fontWeight: 900,
              fontSize: '13.5px',
              textDecoration: 'none',
            }}
          >
            Run This Same Live Clock At Your Own Home Game
          </Link>
        </div>
      </section>

      {/* PROMINENT VIRAL FOOTER CTA */}
      <footer
        data-testid="recap-viral-footer-cta"
        style={{
          background: '#0c192e',
          border: '2px solid rgba(56, 189, 248, 0.48)',
          borderRadius: '18px',
          padding: '22px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
        }}
      >
        <div style={{ minWidth: 0, maxWidth: '640px' }}>
          <div style={{ fontSize: '12px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
            Zero-Cost Smarter.Poker Organizer Suite
          </div>
          <div style={{ fontSize: '19px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
            Host Your Own Free Poker Night - Live TV Clock &amp; Leaderboard
          </div>
          <p style={{ margin: '4px 0 0', fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
            Launch Synchronized 4K Smart-TV Blind Clocks, Door QR Check-Ins, And Automatic Season Standings In 60 Seconds.
          </p>
        </div>

        <Link
          href={`/start/hub?utm_source=session_recap&utm_medium=viral_footer&ref=${encodeURIComponent(code)}`}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '48px',
            padding: '0 20px',
            borderRadius: '12px',
            background: '#38bdf8',
            color: '#060d1a',
            textDecoration: 'none',
            fontWeight: 900,
            fontSize: '14px',
          }}
        >
          Host Your Own Free Poker Night - Live TV Clock &amp; Leaderboard
        </Link>
      </footer>
    </div>
  );
}
