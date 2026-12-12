import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import SEOHead from '../../../src/components/seo/SEOHead';
import { hubProductSchema } from '../../../src/lib/seo/hubPageSchema';
import { authedFetch, getFreshAccessToken } from '../../../src/lib/authUtils';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';

import { ArrowRight } from 'lucide-react';
import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import s from '../../../src/styles/training/training-play.module.css';
import { supabase } from '../../../src/lib/supabase';
const PRACTICE_ROUTE = '/hub/training/arena/mtt-015?level=1&source=pvp-lobby';

const PVP_LOBBY_FAQS = Object.freeze([
  {
    question: 'How Do Ranked PvP GTO Duels Work On Smarter.Poker?',
    answer:
      'Both Players Receive The Exact Same Locked Sequence Of Solver-Verified Poker Spots Across NLHE, PLO4, PLO5, PLO6, Or PLO8. Every Action Is Graded By The Server Against Audited Frequencies, And The Player With Lower Cumulative EV Loss Wins The Match.',
  },
  {
    question: 'How Are Elo Ratings And Season Divisions Calculated?',
    answer:
      'Live Blitz Matches Update Each Player Using Standard K=32 Elo Rating Math Against Real Human Opponents. Players Climb Six Divisions From Bronze (Under 1,100 Elo) Through Silver, Gold, Platinum, Diamond, And Apex At 1,800+ Elo.',
  },
  {
    question: 'What Prevents Stalling In 8-Player Blitz Brackets And Live Duels?',
    answer:
      'Every Active Blitz Match Runs A Server-Enforced 10-Minute Anti-Stall Match Clock And Per-Hand Shot Clock With Auto-Pair Matchmaking And Instant Rematch Support. Matches Are 100% Free With Zero Real-Money Gambling.',
  },
]);

const PVP_LOBBY_SCHEMA = hubProductSchema({
  path: '/hub/training/pvp-lobby',
  name: 'Smarter.Poker PvP GTO Poker Arena And Ranked Blitz Duels',
  description:
    'Compete In Free Ranked Heads-Up GTO Duels And 8-Player Blitz Brackets With Real Elo Ratings, Anti-Stall Clocks, And Verified Solver Grading On Smarter.Poker.',
  applicationCategory: 'GameApplication',
  applicationSubCategory: 'Poker',
  trail: [
    ['Hub', '/hub'],
    ['GTO Training', '/hub/training'],
    ['PvP GTO Arena', '/hub/training/pvp-lobby'],
  ],
  featureList: [
    'Free Ranked Heads-Up GTO Duels With Locked Identical Hand Cohorts',
    '8-Player Blitz Elimination Brackets And Auto-Pair Matchmaking Queue',
    'Live Elo K=32 Rating Divisions From Bronze To Apex',
    'Anti-Stall Match Clocks And Per-Hand Shot Clocks',
    'Cryptographically Signed Async Duels And Side-By-Side EV-Loss Spot Replays',
  ],
  faqs: PVP_LOBBY_FAQS,
});

const SEASON_DIVISIONS = Object.freeze([
  { id: 'bronze', label: 'Bronze', minElo: 0, rangeLabel: 'Under 1,100 Elo', accent: '#94a3b8' },
  { id: 'silver', label: 'Silver', minElo: 1100, rangeLabel: '1,100 To 1,249 Elo', accent: '#cbd5e1' },
  { id: 'gold', label: 'Gold', minElo: 1250, rangeLabel: '1,250 To 1,399 Elo', accent: '#e2e8f0' },
  { id: 'platinum', label: 'Platinum', minElo: 1400, rangeLabel: '1,400 To 1,599 Elo', accent: '#34d399' },
  { id: 'diamond', label: 'Diamond', minElo: 1600, rangeLabel: '1,600 To 1,799 Elo', accent: '#38bdf8' },
  { id: 'apex', label: 'Apex', minElo: 1800, rangeLabel: '1,800+ Elo', accent: '#22d3ee' },
]);

function resolveSeasonDivision(eloRating) {
  const num = Number(eloRating);
  if (!Number.isFinite(num)) return null;
  let matched = SEASON_DIVISIONS[0];
  for (const div of SEASON_DIVISIONS) {
    if (num >= div.minElo) matched = div;
  }
  return matched;
}


const capabilityRows = [
  ['Ranked Elo Ratings', 'Live'],
  ['Live Blitz Match Rooms', 'Live'],
  ['Realtime Match Progress Sync', 'Live'],
  ['Signed Async Duels', 'Live'],
  ['Auto-Pair Matchmaking Queue', 'Live'],
];

const duelArenas = [
  {
    id: 'mtt-015',
    title: 'Heads-Up Duel',
    format: 'HU Tournament · Wide Ranges',
    href: '/hub/training/arena/mtt-015?level=1&source=pvp-lobby',
  },
  {
    id: 'cash-002',
    title: '3-Bet Pot Battle',
    format: '6-Max Cash · 100BB Deep',
    href: '/hub/training/arena/cash-002?level=1&source=pvp-lobby',
  },
  {
    id: 'mtt-004',
    title: 'Final Table ICM Duel',
    format: 'MTT Pay-Jump Pressure',
    href: '/hub/training/arena/mtt-004?level=1&source=pvp-lobby',
  },
  {
    id: 'spins-001',
    title: 'Hyper Spin Opener',
    format: '3-Max Short-Stack Speed',
    href: '/hub/training/arena/spins-001?level=1&source=pvp-lobby',
  },
];

export default function PvPLobbyPage() {
  const router = useRouter();
  const [selectedGameId, setSelectedGameId] = useState('mtt-015');
  const [selectedVariant, setSelectedVariant] = useState('nlh');
  const [creatingDuel, setCreatingDuel] = useState(false);
  const [activeDuel, setActiveDuel] = useState(null);
  const [duelTokenInput, setDuelTokenInput] = useState('');
  const [scoreboard, setScoreboard] = useState(null);
  const [loadingScoreboard, setLoadingScoreboard] = useState(false);
  const [duelError, setDuelError] = useState('');
  const [blitzState, setBlitzState] = useState({ openRooms: [], leaderboard: [], viewerRating: null, myMatches: [] });
  const [blitzLoading, setBlitzLoading] = useState(true);
  const [blitzBusy, setBlitzBusy] = useState(false);
  const [blitzMsg, setBlitzMsg] = useState('');
  const [autoQueueing, setAutoQueueing] = useState(false);
  const [replayMatch, setReplayMatch] = useState(null);
  const [replayScoreboard, setReplayScoreboard] = useState(null);
  const [replayLoading, setReplayLoading] = useState(false);
  const [replayError, setReplayError] = useState('');
  const [clockNowMs, setClockNowMs] = useState(() => Date.now());
  const hostedRoomCodeRef = useRef('');
  const viewerUserIdRef = useRef('');
  const launchedRoomsRef = useRef(new Set());
  const scoreboardAbortRef = useRef(null);
  const replayAbortRef = useRef(null);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNowMs(Date.now()), 1000);
    return () => {
      window.clearInterval(timer);
      if (replayAbortRef.current) replayAbortRef.current.abort();
    };
  }, []);

  const formatMatchClockRemaining = (createdAtIso) => {
    const createdMs = createdAtIso ? Date.parse(createdAtIso) : NaN;
    if (!Number.isFinite(createdMs)) return '10:00';
    const remainingMs = Math.max(0, 10 * 60 * 1000 - (clockNowMs - createdMs));
    const mins = Math.floor(remainingMs / 60000);
    const secs = Math.floor((remainingMs % 60000) / 1000);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleAutoPairQueue = async () => {
    const authToken = await getFreshAccessToken();
    if (!authToken) {
      setBlitzMsg('Sign In Required To Enter The Auto-Pair Matchmaking Queue.');
      return;
    }
    setAutoQueueing(true);
    setBlitzBusy(true);
    setBlitzMsg('Scanning Open Blitz Rooms For An Immediate Match...');
    try {
      const viewerId = blitzState.viewerRating?.user_id || viewerUserIdRef.current || '';
      const joinableRooms = (blitzState.openRooms || []).filter(
        (rm) => rm?.match_code && (!viewerId || rm.challenger_id !== viewerId),
      );
      const exactFormatRoom = joinableRooms.find((rm) => rm.game_id === selectedGameId);
      const targetRoom = exactFormatRoom || joinableRooms[0] || null;
      if (targetRoom) {
        await handleJoinBlitzRoom(targetRoom.match_code);
      } else {
        await handleCreateBlitzRoom(selectedGameId || 'mtt-015', 10, 15);
      }
    } finally {
      setAutoQueueing(false);
      setBlitzBusy(false);
    }
  };

  const handleOpenPostMatchReplay = async (match) => {
    if (!match) return;
    setReplayMatch(match);
    setReplayScoreboard(null);
    setReplayError('');
    if (!match.duel_token) {
      setReplayError('Detailed Spot Receipts Are Not Attached To This Legacy Match.');
      return;
    }
    const authToken = await getFreshAccessToken();
    if (!authToken) {
      setReplayError('Sign In Required To Inspect Side-By-Side EV-Loss Spot Replays.');
      return;
    }
    if (replayAbortRef.current) replayAbortRef.current.abort();
    const ctrl = new AbortController();
    replayAbortRef.current = ctrl;
    setReplayLoading(true);
    try {
      const res = await authedFetch(
        `/api/training/tool-records?toolId=async-duel&duelToken=${encodeURIComponent(match.duel_token)}`,
        { signal: ctrl.signal },
      );
      if (ctrl.signal.aborted) return;
      const json = await res.json().catch(() => null);
      if (ctrl.signal.aborted) return;
      if (res.ok && json?.success && json.duelScoreboard) {
        setReplayScoreboard(json.duelScoreboard);
      } else {
        setReplayError(json?.error || 'Could Not Load Verified Side-By-Side EV-Loss Spots For This Match.');
      }
    } catch (err) {
      if (!ctrl.signal.aborted && err?.name !== 'AbortError') {
        setReplayError('Unable To Reach The Match Replay Service Right Now.');
      }
    } finally {
      if (!ctrl.signal.aborted) setReplayLoading(false);
    }
  };

  const launchActiveBlitzRoom = (room) => {
    if (!room?.match_code || !room?.game_id) return;
    if (launchedRoomsRef.current.has(room.match_code)) return;
    launchedRoomsRef.current.add(room.match_code);
    if (hostedRoomCodeRef.current === room.match_code) {
      hostedRoomCodeRef.current = '';
    }
    setBlitzMsg(`Opponent Joined ${room.match_code}. Launching Arena...`);
    const href = `/hub/training/arena/${encodeURIComponent(room.game_id)}?level=1&source=pvp-blitz&matchCode=${encodeURIComponent(room.match_code)}${room.duel_token ? `&duelToken=${encodeURIComponent(room.duel_token)}` : ''}`;
    router.push(href);
  };

  const refreshBlitzLobby = async (signal) => {
    try {
      const res = await authedFetch('/api/training/pvp-match', signal ? { signal } : undefined);
      if (signal?.aborted) return;
      const json = await res.json().catch(() => null);
      if (!signal?.aborted && res.ok && json?.success) {
        const nextViewerId = json.viewerRating?.user_id || '';
        if (nextViewerId) viewerUserIdRef.current = nextViewerId;
        const myMatches = json.myMatches || [];
        setBlitzState({
          openRooms: json.openRooms || [],
          leaderboard: json.leaderboard || [],
          viewerRating: json.viewerRating || null,
          myMatches,
        });
        if (hostedRoomCodeRef.current) {
          const matchedActive = myMatches.find(
            (m) => m.match_code === hostedRoomCodeRef.current && m.status === 'active',
          );
          if (matchedActive) {
            launchActiveBlitzRoom(matchedActive);
          }
        }
      }
    } catch { /* non-blocking refresh */ } finally {
      if (!signal?.aborted) setBlitzLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    refreshBlitzLobby(controller.signal);
    if (typeof window === 'undefined' || !supabase) return () => controller.abort();
    let channel = null;
    try {
      channel = supabase
        .channel('training-pvp-matches-live')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'training_pvp_matches' },
          (payload) => {
            if (controller.signal.aborted) return;
            const room = payload?.new;
            const isHostedByViewer = Boolean(
              room?.status === 'active'
              && (
                (hostedRoomCodeRef.current && room.match_code === hostedRoomCodeRef.current)
                || (viewerUserIdRef.current && room.challenger_id === viewerUserIdRef.current)
              ),
            );
            if (isHostedByViewer) {
              launchActiveBlitzRoom(room);
              return;
            }
            refreshBlitzLobby(controller.signal);
          },
        )
        .subscribe();
    } catch { /* non-blocking realtime fallback */ }
    return () => {
      controller.abort();
      if (scoreboardAbortRef.current) scoreboardAbortRef.current.abort();
      if (channel && supabase) {
        try { supabase.removeChannel(channel); } catch { /* ignore */ }
      }
    };
  }, []);

  const handleCancelBlitzRoom = async (matchCode) => {
    const authToken = await getFreshAccessToken();
    if (!authToken) {
      setBlitzMsg('Sign In Required To Cancel A Waiting Room.');
      return;
    }
    setBlitzBusy(true);
    setBlitzMsg('');
    try {
      const res = await authedFetch('/api/training/pvp-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel', matchCode }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setBlitzMsg(json?.error || 'Could Not Cancel Waiting Room.');
      } else {
        if (hostedRoomCodeRef.current === matchCode) hostedRoomCodeRef.current = '';
        setBlitzMsg(`Cancelled Waiting Room ${matchCode}.`);
        await refreshBlitzLobby();
      }
    } catch {
      setBlitzMsg('Unable To Cancel Waiting Room Right Now.');
    }
    setBlitzBusy(false);
  };

  const handleCreateBlitzRoom = async (gameIdOverride, handCountOverride, shotClockOverride) => {
    const authToken = await getFreshAccessToken();
    if (!authToken) {
      setBlitzMsg('Sign In Required To Host A Ranked Blitz Room.');
      return;
    }
    setBlitzBusy(true);
    setBlitzMsg('');
    const targetGameId = typeof gameIdOverride === 'string' && gameIdOverride ? gameIdOverride : (selectedGameId || 'mtt-015');
    const targetHands = Number.isFinite(Number(handCountOverride)) ? Number(handCountOverride) : 10;
    const targetClock = Number.isFinite(Number(shotClockOverride)) ? Number(shotClockOverride) : 15;
    try {
      const res = await authedFetch('/api/training/pvp-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', gameId: targetGameId, handCount: targetHands, shotClockSec: targetClock }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setBlitzMsg(json?.error || 'Sign In Required To Host A Ranked Blitz Room.');
      } else {
        hostedRoomCodeRef.current = json.match?.match_code || '';
        setBlitzMsg(`Blitz Room ${json.match.match_code} Opened For ${json.match.game_id}. Waiting For Opponent (Auto-Launch Armed)...`);
        await refreshBlitzLobby();
      }
    } catch {
      setBlitzMsg('Unable To Create Blitz Room Right Now.');
    }
    setBlitzBusy(false);
  };

  const handleJoinBlitzRoom = async (matchCode) => {
    const authToken = await getFreshAccessToken();
    if (!authToken) {
      setBlitzMsg('Sign In Required To Join A Ranked Blitz Room.');
      return;
    }
    setBlitzBusy(true);
    setBlitzMsg('');
    try {
      const res = await authedFetch('/api/training/pvp-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'join', matchCode }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setBlitzMsg(json?.error || 'Could Not Join Blitz Room.');
      } else {
        const duelSuffix = json.match?.duel_token ? `&duelToken=${encodeURIComponent(json.match.duel_token)}` : '';
        setBlitzMsg(`Joined Blitz Room ${matchCode}. Launching Arena...`);
        router.push(`/hub/training/arena/${encodeURIComponent(json.match.game_id)}?level=1&source=pvp-blitz&matchCode=${encodeURIComponent(matchCode)}${duelSuffix}`);
      }
    } catch {
      setBlitzMsg('Unable To Join Blitz Room Right Now.');
    }
    setBlitzBusy(false);
  };



  const loadScoreboard = async (tokenToLoad) => {
    const cleanToken = String(tokenToLoad || duelTokenInput || '').trim();
    if (!cleanToken) {
      setDuelError('Paste A Signed Duel Challenge Token First.');
      return;
    }
    if (scoreboardAbortRef.current) scoreboardAbortRef.current.abort();
    const controller = new AbortController();
    scoreboardAbortRef.current = controller;
    setLoadingScoreboard(true);
    setDuelError('');
    try {
      const authToken = await getFreshAccessToken();
      if (!authToken) {
        setDuelError('Sign In Required To Verify Duel Scoreboards.');
        setLoadingScoreboard(false);
        return;
      }
      const res = await authedFetch(
        `/api/training/tool-records?toolId=async-duel&duelToken=${encodeURIComponent(cleanToken)}`,
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      const json = await res.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!res.ok || !json?.success) {
        setDuelError(json?.error || 'Could Not Verify Duel Challenge Token.');
        setScoreboard(null);
      } else {
        setScoreboard(json.duelScoreboard || null);
      }
    } catch (err) {
      if (controller.signal.aborted || err?.name === 'AbortError') return;
      setDuelError(err?.message || 'Scoreboard Request Failed.');
    } finally {
      if (!controller.signal.aborted) setLoadingScoreboard(false);
    }
  };

  useEffect(() => {
    if (!router.isReady) return;
    const queryToken = typeof router.query.duelToken === 'string' ? router.query.duelToken.trim() : '';
    if (queryToken) {
      setDuelTokenInput(queryToken);
      loadScoreboard(queryToken);
    }
  }, [router.isReady, router.query.duelToken]);

  const handleCreateSignedDuel = async (gameIdOverride, variantOverride) => {
    const targetGame = gameIdOverride || selectedGameId || 'mtt-015';
    const targetVariant = variantOverride || selectedVariant || 'nlh';
    setSelectedGameId(targetGame);
    setSelectedVariant(targetVariant);
    setCreatingDuel(true);
    setDuelError('');
    try {
      const authToken = await getFreshAccessToken();
      if (!authToken) {
        setDuelError('Sign In Required To Mint A Signed Duel Challenge.');
        setCreatingDuel(false);
        return;
      }
      const sessionSeed = `duel_seed_${Date.now().toString(36)}`;
      const res = await authedFetch(
        `/api/training/batch-preload?gameId=${encodeURIComponent(targetGame)}&level=1&variant=${encodeURIComponent(targetVariant)}&sessionId=${encodeURIComponent(sessionSeed)}&createDuel=1`
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success || !json?.duel?.duelToken) {
        setDuelError(json?.error || 'Could Not Create Signed Duel Challenge.');
      } else {
        setActiveDuel({
          ...json.duel,
          challengerSessionId: json.sessionId || sessionSeed,
        });
        setDuelTokenInput(json.duel.duelToken);
        await loadScoreboard(json.duel.duelToken);
      }
    } catch (err) {
      setDuelError(err?.message || 'Duel Challenge Creation Failed.');
    } finally {
      setCreatingDuel(false);
    }
  };

  const handleInstantRematch = async (completedBoard) => {
    const rematchGameId = completedBoard?.gameId || completedBoard?.game_id || selectedGameId || 'mtt-015';
    const rematchVariant = completedBoard?.variant || selectedVariant || 'nlh';
    await handleCreateSignedDuel(rematchGameId, rematchVariant);
  };

  const buildDuelArenaHref = (duelObj, role) => {
    if (!duelObj?.duelToken) return PRACTICE_ROUTE;
    const params = new URLSearchParams({
      level: String(duelObj.level || 1),
      variant: String(duelObj.variant || 'nlh'),
      duelToken: String(duelObj.duelToken),
      source: 'pvp-duel',
    });
    if (role === 'challenger') {
      const chalSession = duelObj.challengerSessionId || `duel_chal_${duelObj.duelId}`;
      params.set('session', chalSession);
      params.set('sessionId', chalSession);
      params.set('duelRole', 'challenger');
    } else if (role === 'opponent') {
      const oppSession = `duel_opp_${duelObj.duelId}`;
      params.set('session', oppSession);
      params.set('sessionId', oppSession);
      params.set('duelRole', 'opponent');
    }
    return `/hub/training/arena/${encodeURIComponent(duelObj.gameId || 'mtt-015')}?${params.toString()}`;
  };

  return (
    <>
      <SEOHead
        title="Free PvP GTO Arena And Ranked Blitz Duels"
        description="Compete In Free Ranked Heads-Up GTO Duels And 8-Player Blitz Brackets With Real Elo Ratings, Anti-Stall Clocks, And Verified Solver Grading On Smarter.Poker."
        canonical="/hub/training/pvp-lobby"
        jsonLd={PVP_LOBBY_SCHEMA}
      />
      <UniversalHeader pageDepth={2} />
      <div className={s.shell}>
        <main className={s.page}>
          <TrainingPageHead slug="training-pvp-lobby" title="PvP Lobby" />

          <section className={`sd-panel ${s.panel}`} aria-labelledby="pvp-status-title">
            <p className={s.tag}><span className={s.dot} aria-hidden />Competitive Service Status</p>
            <h2 id="pvp-status-title" className={s.sectionTitle}>Live Matchmaking Status</h2>
            <p className={s.copy}>Ranked Elo Ratings, Blitz Match Rooms, Auto-Pair Matchmaking Queue, Signed Async Duels, And Realtime Room Sync Are Backed By Verified Production Tables With Zero Simulated Opponents Or Invented Scores.</p>
            <div className={s.metrics2}>
              {capabilityRows.map(([label, value]) => (
                <div key={label} className={`sd-metric ${s.metric} ${s.metricLeft}`}>
                  <span className={s.metricLabel}>{label}</span>
                  <strong className={s.metricValue} data-tone={value === 'Live' || value === 'Available' ? 'ice' : undefined}>{value}</strong>
                </div>
              ))}
            </div>
          </section>

          <section className={`sd-panel ${s.panel}`} aria-labelledby="pvp-available-title">
            <p className={s.eyebrow}>Available Now</p>
            <h2 id="pvp-available-title" className={s.sectionTitle}>Heads-Up Duel</h2>
            <p className={s.copy}>Practice Heads-Up Tournament Decisions On The Club Arena Training Table. Every Decision Uses The Authored Scenario Corpus, Explicit Grading, And Manual Next Progression.</p>
            <a href={PRACTICE_ROUTE} className={`sd-button sd-primary ${s.primaryAction}`}>
              Enter Heads-Up Training <ArrowRight size={18} aria-hidden />
            </a>
          </section>

          {/* 4-Variant Duel Spot Horse Brain Preview & Warmup Launcher */}
          <section className={`sd-panel ${s.panel}`} aria-labelledby="pvp-formats-title">
            <h2 id="pvp-formats-title" className={s.sectionTitle}>Duel Formats</h2>
            <div data-pvp-duel-arenas="true" className={s.formatList}>
              {duelArenas.map((duel) => (
                <div key={duel.id} className={s.formatRow}>
                  <div className={s.formatText}>
                    <p className={s.subTitle}>{duel.title}</p>
                    <p className={s.small}>{duel.format}</p>
                  </div>
                  <div className={s.formatActions}>
                    <a href={duel.href} className={`sd-button ${s.button}`}>
                      Launch Format
                    </a>
                    <button
                      type="button"
                      data-create-duel-format={duel.id}
                      onClick={() => handleCreateSignedDuel(duel.id)}
                      className={`sd-button ${s.button}`}
                    >
                      Mint Signed Duel
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Signed Asynchronous Duels & Server Scoreboard */}
          <section data-async-duel-panel="true" className={`sd-panel ${s.panel}`} aria-labelledby="pvp-async-title">
            <h2 id="pvp-async-title" className={s.sectionTitle}>Signed Asynchronous Challenge &amp; Server Scoreboard</h2>
            <p className={s.copy}>
              Mint A Cryptographically Signed Challenge Token That Locks An Exact Question Sequence And Grades Challenger And Opponent From Server-Owned Training Receipts.
            </p>
            <div className={s.formGrid}>
              <label className={s.fieldLabel}>
                Duel Format
                <select
                  aria-label="Duel Format"
                  data-duel-format-select="true"
                  value={selectedGameId}
                  onChange={(e) => setSelectedGameId(e.target.value)}
                  className={s.field}
                >
                  {duelArenas.map((d) => (
                    <option key={d.id} value={d.id}>{d.title} ({d.id})</option>
                  ))}
                </select>
              </label>
              <label className={s.fieldLabel}>
                Duel Variant
                <select
                  aria-label="Duel Variant"
                  data-duel-variant-select="true"
                  value={selectedVariant}
                  onChange={(e) => setSelectedVariant(e.target.value)}
                  className={s.field}
                >
                  <option value="nlh">NLHE (2 Cards)</option>
                  <option value="plo4">PLO4 (4 Cards)</option>
                  <option value="plo5">PLO5 (5 Cards)</option>
                  <option value="plo6">PLO6 (6 Cards)</option>
                  <option value="plo8">PLO8 (Hi-Lo)</option>
                </select>
              </label>
            </div>
            <button
              type="button"
              data-create-duel-btn="true"
              disabled={creatingDuel}
              onClick={() => handleCreateSignedDuel(selectedGameId)}
              className={`sd-button sd-primary ${s.primaryAction}`}
            >
              {creatingDuel ? 'Minting Challenge...' : 'Create Signed Duel Challenge'}
            </button>

            {duelError ? (
              <p data-duel-error="true" role="alert" className={s.error}>
                {duelError}
              </p>
            ) : null}

            {activeDuel ? (
              <div data-signed-duel-created="true" className={`sd-metric ${s.card}`}>
                <div className={s.list}>
                  <div className={s.kv}><span>Duel ID</span><strong data-duel-id="true">{activeDuel.duelId}</strong></div>
                  <div className={s.kv}><span>Format</span><strong>{activeDuel.gameId} · {String(activeDuel.variant || 'nlh').toUpperCase()}</strong></div>
                  <div className={s.kv}><span>Locked Cohort</span><strong><span data-duel-question-count="true">{activeDuel.questionIds?.length || activeDuel.targetHands}</span> Identical Hands</strong></div>
                </div>
                <div className={s.small}>
                  Signed Token: <code data-signed-duel-token="true" className={s.code}>{activeDuel.duelToken}</code>
                </div>
                <div className={s.actions}>
                  <a
                    href={buildDuelArenaHref(activeDuel, 'challenger')}
                    data-play-challenger-duel="true"
                    className={`sd-button sd-primary ${s.button}`}
                  >
                    Play Challenger Hands
                  </a>
                  <a
                    href={buildDuelArenaHref(activeDuel, 'opponent')}
                    data-play-opponent-duel="true"
                    className={`sd-button ${s.button}`}
                  >
                    Accept &amp; Play As Opponent
                  </a>
                </div>
              </div>
            ) : null}

            <hr className={s.rule} />
            <label className={s.fieldLabel}>
              Inspect A Duel Scoreboard
              <input
                type="text"
                data-duel-token-input="true"
                value={duelTokenInput}
                onChange={(e) => setDuelTokenInput(e.target.value)}
                placeholder="Paste Signed Duel Token"
                className={s.field}
              />
            </label>
            <button
              type="button"
              data-load-duel-scoreboard="true"
              disabled={loadingScoreboard}
              onClick={() => loadScoreboard(duelTokenInput)}
              className={`sd-button ${s.button}`}
            >
              {loadingScoreboard ? 'Verifying...' : 'Load Verified Scoreboard'}
            </button>

            {scoreboard ? (
              <div data-duel-scoreboard="true" data-duel-status={scoreboard.status} className={`sd-metric ${s.card}`}>
                <div className={s.row}>
                  <p className={s.subTitle}>
                    Verified Two-Player Server Scoreboard ({scoreboard.duelId})
                  </p>
                  <span data-duel-winner-badge="true" className={s.tag}>
                    {scoreboard.winner ? `Winner: ${scoreboard.winner}` : `Status: ${scoreboard.status}`}
                  </span>
                </div>
                {scoreboard.status === 'completed' ? (
                  <button
                    type="button"
                    data-duel-rematch-btn="true"
                    data-rematch-game-id={scoreboard.gameId || selectedGameId}
                    data-rematch-variant={scoreboard.variant || selectedVariant}
                    data-rematch-opponent={scoreboard.opponent?.name || 'Opponent'}
                    disabled={creatingDuel}
                    onClick={() => handleInstantRematch(scoreboard)}
                    className={`sd-button sd-primary ${s.button}`}
                  >
                    {creatingDuel ? 'Minting Rematch...' : 'Instant 10-Hand Rematch'}
                  </button>
                ) : null}
                <div className={s.metrics2}>
                  {[scoreboard.challenger, scoreboard.opponent].filter(Boolean).map((side) => (
                    <div
                      key={side.role}
                      data-duel-side={side.role.toLowerCase()}
                      className={`sd-metric ${s.metric} ${s.metricLeft}`}
                    >
                      <span className={s.metricLabel}>{side.role}: {side.name}</span>
                      <strong className={s.metricValue} data-tone="ice" data-duel-side-accuracy={side.role.toLowerCase()}>{side.accuracyPct}% Accuracy</strong>
                      <span className={s.small} data-duel-side-hands={side.role.toLowerCase()}>Hands Graded: {side.handsAnswered}/{scoreboard.targetHands}</span>
                      <span className={s.small} data-duel-side-evloss={side.role.toLowerCase()}>EV Loss: {side.totalEvLoss} BB</span>
                    </div>
                  ))}
                </div>

                {scoreboard.status === 'completed' ? (
                  <div data-duel-hand-by-hand="true" className={s.tableWrap}>
                    <p className={s.eyebrow}>
                      Hand 1 To {Number(scoreboard.handsCount || scoreboard.targetHands || 10)} Side-By-Side Duel Breakdown
                    </p>
                    <p className={s.small}>
                      Each Cell: Grade, Action, EV Loss. {scoreboard.challenger?.name || 'Challenger'} Vs {scoreboard.opponent?.name || 'Opponent'} · {scoreboard.gameId || selectedGameId} ({String(scoreboard.variant || selectedVariant || 'nlh').toUpperCase()})
                    </p>
                    <table className={s.table}>
                      <thead>
                        <tr>
                          <th>Hand</th>
                          <th>Challenger</th>
                          <th>Opponent</th>
                          <th>Winner</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Array.from({ length: Number(scoreboard.handsCount || scoreboard.targetHands || 10) }, (_, idx) => {
                          const chalGrade = scoreboard.challenger?.grades?.[idx] || null;
                          const oppGrade = scoreboard.opponent?.grades?.[idx] || null;
                          const chalCorrect = Boolean(chalGrade?.isCorrect);
                          const oppCorrect = Boolean(oppGrade?.isCorrect);
                          const hasChalEv = chalGrade?.evLoss !== null && chalGrade?.evLoss !== undefined && String(chalGrade.evLoss).trim() !== '' && Number.isFinite(Number(chalGrade.evLoss));
                          const hasOppEv = oppGrade?.evLoss !== null && oppGrade?.evLoss !== undefined && String(oppGrade.evLoss).trim() !== '' && Number.isFinite(Number(oppGrade.evLoss));
                          const chalEvLoss = hasChalEv ? Number(Number(chalGrade.evLoss).toFixed(2)) : (chalCorrect ? 0 : null);
                          const oppEvLoss = hasOppEv ? Number(Number(oppGrade.evLoss).toFixed(2)) : (oppCorrect ? 0 : null);
                          const chalAction = String(chalGrade?.selectedAction || chalGrade?.answerId || chalGrade?.classification || (chalCorrect ? 'Best Line' : 'Suboptimal'));
                          const oppAction = String(oppGrade?.selectedAction || oppGrade?.answerId || oppGrade?.classification || (oppCorrect ? 'Best Line' : 'Suboptimal'));

                          let handWinner = 'Tie';
                          if (chalCorrect && !oppCorrect) {
                            handWinner = 'Challenger';
                          } else if (oppCorrect && !chalCorrect) {
                            handWinner = 'Opponent';
                          } else if (chalEvLoss !== null && oppEvLoss !== null && chalEvLoss < oppEvLoss) {
                            handWinner = 'Challenger';
                          } else if (chalEvLoss !== null && oppEvLoss !== null && oppEvLoss < chalEvLoss) {
                            handWinner = 'Opponent';
                          }

                          return (
                            <tr
                              key={`duel-hand-${idx + 1}`}
                              data-duel-hand-row={idx + 1}
                              data-hand-winner={handWinner}
                            >
                              <td className={s.ice}>{idx + 1}</td>
                              <td>
                                <span className={`${s.cellMain} ${chalCorrect ? s.up : s.down}`}>{chalCorrect ? 'Correct' : 'Mistake'}</span>
                                <span className={s.cellSub}>{chalAction}</span>
                                <span className={s.cellSub}>{chalEvLoss !== null ? `-${chalEvLoss} BB` : 'N/A'}</span>
                              </td>
                              <td>
                                <span className={`${s.cellMain} ${oppCorrect ? s.up : s.down}`}>{oppCorrect ? 'Correct' : 'Mistake'}</span>
                                <span className={s.cellSub}>{oppAction}</span>
                                <span className={s.cellSub}>{oppEvLoss !== null ? `-${oppEvLoss} BB` : 'N/A'}</span>
                              </td>
                              <td className={handWinner === 'Tie' ? undefined : s.ice}>{handWinner}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Ranked Season Divisions & 8-Player GTO Blitz Bracket */}
          <section
            className={`sd-panel ${s.panel}`}
            data-pvp-season-divisions="true"
            aria-labelledby="pvp-season-divisions-title"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <p className={s.eyebrow}>Competitive Ladder</p>
                <h2 id="pvp-season-divisions-title" className={s.sectionTitle}>
                  Ranked Season Divisions &amp; 8-Player GTO Blitz Bracket
                </h2>
                <p className={s.copy}>
                  {(() => {
                    const activeDiv = blitzState.viewerRating
                      ? resolveSeasonDivision(blitzState.viewerRating.elo_rating)
                      : null;
                    return activeDiv
                      ? `Current Division: ${activeDiv.label} (${blitzState.viewerRating.elo_rating} Elo)`
                      : 'Complete Verified Ranked Blitz Matches To Place Into Your Season Division (Starting Baseline 1,200 Elo).';
                  })()}
                </p>
              </div>
              <Link
                href="/hub/social-media?compose=1&topic=gto-pvp"
                className="sd-button sd-primary"
                data-share-pvp-feed="true"
                style={{ textDecoration: 'none' }}
              >
                Share Match To Feed
              </Link>
            </div>

            <div
              role="list"
              aria-label="Season Division Ladder"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                gap: 8,
                marginTop: 10,
              }}
            >
              {SEASON_DIVISIONS.map((div) => {
                const viewerDiv = blitzState.viewerRating
                  ? resolveSeasonDivision(blitzState.viewerRating.elo_rating)
                  : null;
                const isCurrent = viewerDiv?.id === div.id;
                return (
                  <div
                    key={div.id}
                    role="listitem"
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: isCurrent ? 'rgba(14, 165, 233, 0.2)' : 'rgba(15, 23, 42, 0.72)',
                      border: isCurrent ? `2px solid ${div.accent}` : '1px solid rgba(148, 163, 184, 0.24)',
                      display: 'grid',
                      gap: 4,
                    }}
                  >
                    <strong style={{ fontSize: 13, color: div.accent }}>
                      {div.label}{isCurrent ? ' (Active)' : ''}
                    </strong>
                    <span style={{ fontSize: 12, color: '#cbd5e1' }}>{div.rangeLabel}</span>
                  </div>
                );
              })}
            </div>

            <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
              <strong style={{ fontSize: 13, color: '#f8fafc' }}>
                8-Player GTO Blitz Bracket Preview (Quarterfinals To Final)
              </strong>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: 8,
                }}
              >
                {[0, 1, 2, 3].map((matchIdx) => {
                  const seedA = matchIdx * 2;
                  const seedB = seedA + 1;
                  const playerA = blitzState.leaderboard?.[seedA];
                  const playerB = blitzState.leaderboard?.[seedB];
                  const labelA = playerA
                    ? `#${seedA + 1} ${playerA.username || (playerA.user_id ? `Player ${String(playerA.user_id).slice(0, 6)}` : 'Player')} (${playerA.elo_rating})`
                    : `Open Seed #${seedA + 1}`;
                  const labelB = playerB
                    ? `#${seedB + 1} ${playerB.username || (playerB.user_id ? `Player ${String(playerB.user_id).slice(0, 6)}` : 'Player')} (${playerB.elo_rating})`
                    : `Open Seed #${seedB + 1}`;
                  return (
                    <div
                      key={matchIdx}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 8,
                        background: 'rgba(15, 23, 42, 0.78)',
                        border: '1px solid rgba(56, 189, 248, 0.24)',
                        display: 'grid',
                        gap: 6,
                        fontSize: 12,
                      }}
                    >
                      <span style={{ color: '#38bdf8', fontWeight: 700 }}>Quarterfinal {matchIdx + 1}</span>
                      <span style={{ color: '#e2e8f0' }}>{labelA}</span>
                      <span style={{ color: '#94a3b8' }}>Vs.</span>
                      <span style={{ color: '#e2e8f0' }}>{labelB}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* GTO Blitz Match Rooms & Ranked Elo Leaderboard */}
          <section className={`sd-panel ${s.panel}`} data-pvp-blitz-rooms="true" aria-label="GTO Blitz Rooms And Ranked Elo">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 className="sd-section-title">GTO Blitz Match Rooms &amp; Ranked Elo</h2>
                <p className={s.copy}>
                  {blitzState.viewerRating
                    ? `Your Blitz Elo: ${blitzState.viewerRating.elo_rating} (${blitzState.viewerRating.wins}W-${blitzState.viewerRating.losses}L)`
                    : 'Host Or Join A 10-Hand 15-Second Shot-Clock Match Room Backed By Ranked Elo.'}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span
                  data-pvp-anti-stall-clock="true"
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '6px 10px',
                    borderRadius: 6,
                    background: 'rgba(15, 23, 42, 0.82)',
                    border: '1px solid rgba(0, 212, 255, 0.35)',
                    color: '#38BDF8',
                  }}
                >
                  10 Min Match Clock · Anti-Stall Forfeit
                </span>
                <button
                  type="button"
                  className="sd-button sd-primary"
                  data-pvp-auto-match="true"
                  disabled={blitzBusy || autoQueueing}
                  onClick={handleAutoPairQueue}
                >
                  {autoQueueing ? 'Pairing Opponent...' : 'Auto-Pair Matchmaking Queue'}
                </button>
                <button
                  type="button"
                  className="sd-button"
                  disabled={blitzBusy}
                  onClick={() => handleCreateBlitzRoom()}
                >
                  {blitzBusy ? 'Opening...' : 'Host Ranked Blitz Room'}
                </button>
              </div>
            </div>
            {blitzMsg && <p className={s.copy}>{blitzMsg}</p>}
            {blitzLoading ? (
              <div data-blitz-loading-skeleton="true" aria-busy="true" style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    style={{
                      height: 40,
                      borderRadius: 8,
                      background: 'rgba(30, 41, 59, 0.72)',
                      border: '1px solid rgba(148, 163, 184, 0.16)',
                    }}
                  />
                ))}
              </div>
            ) : blitzState.openRooms.length > 0 ? (
              <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                {blitzState.openRooms.map((rm) => {
                  const isOwnRoom = Boolean(blitzState.viewerRating?.user_id && rm.challenger_id === blitzState.viewerRating.user_id);
                  return (
                    <div key={rm.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: 8, background: 'rgba(15,23,42,0.75)', border: '1px solid rgba(134,218,255,0.22)' }}>
                      <span>
                        <strong>{rm.match_code}</strong> · {rm.game_id} · {countLabel(rm.hand_count, 'Hand')} · {rm.shot_clock_sec}s Clock · Match Clock {formatMatchClockRemaining(rm.created_at)}
                      </span>
                      {isOwnRoom ? (
                        <button type="button" className="sd-button" disabled={blitzBusy} onClick={() => handleCancelBlitzRoom(rm.match_code)}>
                          Cancel Room
                        </button>
                      ) : (
                        <button type="button" className="sd-button" disabled={blitzBusy} onClick={() => handleJoinBlitzRoom(rm.match_code)}>
                          Join Match
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className={s.copy} style={{ marginTop: 8 }}>No Open Blitz Rooms Right Now. Host A Ranked Blitz Room Above To Invite An Opponent.</p>
            )}

            {blitzState.myMatches?.some((m) => m.status === 'completed') && (
              <div data-pvp-completed-matches="true" style={{ marginTop: 14 }}>
                <strong style={{ fontSize: 13, color: '#e2e8f0' }}>Recent Completed Blitz Matches</strong>
                <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
                  {blitzState.myMatches
                    .filter((m) => m.status === 'completed')
                    .slice(0, 5)
                    .map((match) => {
                      const viewerId = blitzState.viewerRating?.user_id;
                      const won = Boolean(viewerId && match.winner_id === viewerId);
                      const drew = !match.winner_id;
                      return (
                        <div
                          key={match.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            flexWrap: 'wrap',
                            padding: '8px 10px',
                            borderRadius: 8,
                            background: 'rgba(15, 23, 42, 0.72)',
                            border: '1px solid rgba(56, 189, 248, 0.22)',
                            fontSize: 12,
                          }}
                        >
                          <span>
                            <strong>{match.match_code}</strong> · {match.game_id} ·{' '}
                            <span style={{ color: won ? '#6ee7b7' : drew ? '#94a3b8' : '#f87171', fontWeight: 700 }}>
                              {won ? 'Victory' : drew ? 'Draw' : 'Defeat'}
                            </span>
                          </span>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                            <button
                              type="button"
                              className="sd-button"
                              data-open-pvp-replay={match.match_code}
                              onClick={() => handleOpenPostMatchReplay(match)}
                            >
                              EV-Loss Spot Replay
                            </button>
                            <button
                              type="button"
                              className="sd-button sd-primary"
                              data-blitz-instant-rematch="true"
                              disabled={blitzBusy}
                              onClick={() => handleCreateBlitzRoom(match.game_id, match.hand_count, match.shot_clock_sec)}
                            >
                              Instant Rematch
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Post-Match Side-By-Side EV-Loss Spot Replay Drawer */}
            <div
              data-pvp-postmatch-replay="true"
              style={{
                marginTop: 14,
                padding: '12px 14px',
                borderRadius: 8,
                background: 'rgba(15, 23, 42, 0.84)',
                border: '1px solid rgba(56, 189, 248, 0.32)',
                display: 'grid',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div>
                  <strong style={{ fontSize: 13, color: '#E4E6EB' }}>
                    Post-Match Side-By-Side EV-Loss Spot Replay
                  </strong>
                  <p className={s.small} style={{ margin: '2px 0 0' }}>
                    {replayMatch
                      ? `Match ${replayMatch.match_code} · ${replayMatch.game_id} · Score ${replayMatch.challenger_score ?? '-'} Vs ${replayMatch.opponent_score ?? '-'}`
                      : 'Select Any Completed Blitz Match Above To Inspect Hand-By-Hand EV Loss Against Your Opponent.'}
                  </p>
                </div>
                {replayMatch && (
                  <button
                    type="button"
                    className="sd-button"
                    onClick={() => {
                      setReplayMatch(null);
                      setReplayScoreboard(null);
                      setReplayError('');
                    }}
                  >
                    Close Drawer
                  </button>
                )}
              </div>

              {replayLoading && (
                <p className={s.small} role="status">Loading Verified EV-Loss Spot Receipts...</p>
              )}
              {replayError && (
                <p className={s.small} style={{ color: '#EF4444' }} role="alert">{replayError}</p>
              )}
              {replayScoreboard && (
                <div className={s.tableWrap}>
                  <table className={s.table}>
                    <thead>
                      <tr>
                        <th>Spot</th>
                        <th>{replayScoreboard.challenger?.name || 'Challenger'} EV Loss</th>
                        <th>{replayScoreboard.opponent?.name || 'Opponent'} EV Loss</th>
                        <th>Edge</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from({ length: Number(replayScoreboard.handsCount || replayScoreboard.targetHands || 10) }, (_, idx) => {
                        const cGrade = replayScoreboard.challenger?.grades?.[idx] || null;
                        const oGrade = replayScoreboard.opponent?.grades?.[idx] || null;
                        const cEv = Number.isFinite(Number(cGrade?.evLoss)) ? Number(cGrade.evLoss) : null;
                        const oEv = Number.isFinite(Number(oGrade?.evLoss)) ? Number(oGrade.evLoss) : null;
                        const edge = cEv !== null && oEv !== null
                          ? (cEv < oEv ? 'Challenger' : oEv < cEv ? 'Opponent' : 'Even')
                          : (cGrade?.isCorrect && !oGrade?.isCorrect ? 'Challenger' : oGrade?.isCorrect && !cGrade?.isCorrect ? 'Opponent' : 'Even');
                        return (
                          <tr key={`replay-spot-${idx + 1}`}>
                            <td className={s.ice}>#{idx + 1}</td>
                            <td style={{ color: cGrade?.isCorrect ? '#22C55E' : '#EF4444' }}>
                              {cEv !== null ? `-${cEv.toFixed(2)} BB` : (cGrade?.isCorrect ? '0.00 BB' : 'N/A')}
                            </td>
                            <td style={{ color: oGrade?.isCorrect ? '#22C55E' : '#EF4444' }}>
                              {oEv !== null ? `-${oEv.toFixed(2)} BB` : (oGrade?.isCorrect ? '0.00 BB' : 'N/A')}
                            </td>
                            <td className={s.ice}>{edge}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {blitzState.leaderboard.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <strong style={{ fontSize: 13 }}>Top Ranked GTO Blitz Players</strong>
                <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
                  {blitzState.leaderboard.slice(0, 5).map((row, idx) => (
                    <div key={row.user_id || `rank-${idx}`} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '4px 8px', borderRadius: 6, background: 'rgba(15,23,42,0.5)' }}>
                      <span>#{idx + 1} · {row.username || (row.user_id ? `Player ${String(row.user_id).slice(0, 8)}` : 'Player')}</span>
                      <strong>{row.elo_rating} Elo ({row.wins}W-{row.losses}L)</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section
            data-pvp-seo-guide="true"
            className={`sd-panel ${s.panel}`}
            aria-labelledby="pvp-guide-title"
          >
            <p className={s.eyebrow}>Competitive GTO Methodology</p>
            <h2 id="pvp-guide-title" className={s.sectionTitle}>
              Ranked PvP GTO Duels, 8-Player Blitz Brackets, And Elo Divisions
            </h2>
            <p className={s.copy}>
              The Smarter.Poker PvP GTO Arena Turns Solitary Solver Study Into Head-To-Head Competitive Skill Testing With Zero Real-Money Gambling. Both Players Play The Exact Same Locked Sequence Of Verified Spots Across Heads-Up Tournaments, 6-Max 3-Bet Pots, Final Table ICM Nodes, And Hyper-Turbo Openers In NLHE, PLO4, PLO5, PLO6, Or PLO8.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              <div style={{ padding: '10px 12px', borderRadius: 8, background: 'rgba(15, 23, 42, 0.72)', border: '1px solid rgba(56, 189, 248, 0.24)' }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 13, color: '#38BDF8', fontWeight: 700 }}>Ranked PvP GTO Duels</h3>
                <p className={s.small} style={{ margin: 0, color: '#E4E6EB', lineHeight: 1.55 }}>
                  Mint Cryptographically Signed Async Challenge Tokens Or Enter Live Auto-Pair Matchmaking. Every Spot Is Graded On The Server With Side-By-Side EV-Loss Receipts And One-Tap Instant Rematches.
                </p>
              </div>
              <div style={{ padding: '10px 12px', borderRadius: 8, background: 'rgba(15, 23, 42, 0.72)', border: '1px solid rgba(56, 189, 248, 0.24)' }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 13, color: '#38BDF8', fontWeight: 700 }}>8-Player Blitz Brackets &amp; Clocks</h3>
                <p className={s.small} style={{ margin: 0, color: '#E4E6EB', lineHeight: 1.55 }}>
                  Compete In Fast Elimination Brackets Governed By A Server-Enforced 10-Minute Anti-Stall Match Clock And Per-Hand Shot Clocks So Every Decision Simulates Real Table Pressure.
                </p>
              </div>
              <div style={{ padding: '10px 12px', borderRadius: 8, background: 'rgba(15, 23, 42, 0.72)', border: '1px solid rgba(56, 189, 248, 0.24)' }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 13, color: '#38BDF8', fontWeight: 700 }}>Elo K=32 Rating Divisions</h3>
                <p className={s.small} style={{ margin: 0, color: '#E4E6EB', lineHeight: 1.55 }}>
                  Verified Match Results Update Your Seasonal Elo Rating Using K=32 Adjustments Across Six Divisions: Bronze (Under 1,100), Silver (1,100), Gold (1,250), Platinum (1,400), Diamond (1,600), And Apex (1,800+).
                </p>
              </div>
            </div>

            <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
              <h3 style={{ margin: 0, fontSize: 14, color: '#E4E6EB', fontWeight: 700 }}>
                Frequently Asked Questions
              </h3>
              {PVP_LOBBY_FAQS.map((faq) => (
                <details
                  key={faq.question}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'rgba(15, 23, 42, 0.65)',
                    border: '1px solid rgba(56, 189, 248, 0.2)',
                  }}
                >
                  <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 700, color: '#E4E6EB' }}>
                    {faq.question}
                  </summary>
                  <p className={s.small} style={{ margin: '8px 0 0', color: '#94a3b8', lineHeight: 1.55 }}>
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              <Link href="/hub/training" className={`sd-button ${s.button}`}>
                Explore All 107 GTO Training Games
              </Link>
              <Link href="/hub/training/daily-challenge" className={`sd-button ${s.button}`}>
                Play Daily GTO Hand Challenge
              </Link>
              <Link href="/compare/best-free-gto-wizard-alternatives" className={`sd-button ${s.button}`}>
                Compare Free GTO Wizard Alternatives
              </Link>
            </div>
          </section>
        </main>
      </div>
    </>
  );
}
