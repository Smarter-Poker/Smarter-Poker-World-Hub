/**
 * Approved mobile-first Trivia gallery. Presentation stays separate from the
 * canonical mode registry, entry pricing, availability and recovery contracts.
 */

import { opponentDisplayName } from '../../lib/trivia/opponentLabel.mjs';
import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { authedFetch } from '../../lib/authUtils';
import CompetitiveLobbyBriefing from './competitive/CompetitiveLobbyBriefing';
import SeatTicketCountdownPill from './SeatTicketCountdownPill';
import TriviaUpcomingCountdownBanner from './TriviaUpcomingCountdownBanner';
import PvpInviteCard from './pvp/PvpInviteCard';
import TriviaBodyIcon from './TriviaBodyIcon';
import TriviaConsoleDialog from './console/TriviaConsoleDialog';
import styles from './TriviaLobby.module.css';
import { getModeConfig } from '../../lib/trivia/triviaEngine';
import { readSoloRunRecovery } from '../../lib/trivia/soloRunRecovery.mjs';
import { getQuestionBoxMeta, readSpacedRepetitionMap } from '../../lib/trivia/spacedRepetition.mjs';
import {
  clearGuestQuizHandoff,
  readGuestQuizHandoff,
  readGuestQuizHandoffFromUrl,
  saveGuestQuizHandoff,
} from '../../lib/trivia/guestQuizHandoff.mjs';
import { LOBBY_SUBPAGE_PREFETCH_DELAY_MS, runAfterLoadIdle } from '../../lib/trivia/afterLoadIdle.mjs';
import {
  TRIVIA_FEATURED_MODE,
  TRIVIA_MODE_BY_ID,
  TRIVIA_QUICK_STAKES_MODE,
  getTriviaModeRoute as getModeRoute,
  resolveTriviaModeAvailability,
} from '../../config/triviaModeRegistry.mjs';
import {
  TRIVIA_LOBBY_CARDS,
  TRIVIA_LOBBY_EXTRA_MODES,
  filterTriviaLobbyCards,
} from '../../config/triviaLobbyPresentation.mjs';
import { sanitizePvpResume } from '../../lib/trivia/competitiveLobbyModel.mjs';

function printTitle(text) {
  return String(text ?? '')
    .replace(/(\d)\s?(am|pm)\b/gi, (match, digit, meridiem) => `${digit} ${meridiem.toUpperCase()}`)
    .replace(/(^|[\s_\-/(])(\p{Ll})/gu, (match, lead, letter) => lead + letter.toUpperCase());
}

/** What the user will actually be charged when they enter this mode. */
function getEntryCost(modeId) {
  const configured = getModeConfig(modeId)?.diamondCost;
  return Number.isFinite(configured) && configured > 0 ? configured : 0;
}

/** Modes whose entry price is a stake / tournament fee rather than fixed. */
const VARIABLE_COST_MODES = new Set(['pvp', 'tournaments']);

/** Strictly FREE (cost === 0) modes eligible for safe 1-tap ?autostart=1 from the Lobby. */
const FREE_AUTOSTART_MODES = Object.freeze(new Set(['daily', 'history', 'rules', 'pro']));

/** Solo modes scanned for active, non-expired recoverable runs. */
const SOLO_RECOVERY_MODES = Object.freeze([
  'daily',
  'arcade',
  'mtt',
  'cash',
  'icm',
  'gto',
  'mixed',
  'endless',
  'survival',
  'time-attack',
  'history',
  'rules',
  'pro',
]);

function countSpacedRepetitionDueLeaks(accountKey, nowMs = Date.now()) {
  if (typeof window === 'undefined' || !accountKey) return 0;
  const map = readSpacedRepetitionMap(accountKey);
  let dueCount = 0;
  for (const qid of Object.keys(map)) {
    const meta = getQuestionBoxMeta(map, qid, nowMs);
    if (meta.isDue && !meta.isMastered) {
      dueCount += 1;
    }
  }
  return dueCount;
}

function findActiveSoloRecovery(accountKey, now = Date.now()) {
  if (typeof window === 'undefined' || !accountKey) return null;
  let best = null;
  for (const modeId of SOLO_RECOVERY_MODES) {
    const record = readSoloRunRecovery(window.localStorage, modeId, accountKey, now);
    if (!record) continue;
    // Strictly respect exact expiresAt so expired sessions are never offered.
    if (record.expiresAt && Date.parse(record.expiresAt) <= now) continue;
    if (!best || record.createdAt > best.createdAt) {
      best = record;
    }
  }
  return best;
}

function formatRecoveryProgress(record) {
  if (!record) return '';
  if (Number.isInteger(record.answeredCount) && Number.isInteger(record.totalQuestions) && record.totalQuestions > 0) {
    const nextQ = Math.min(record.answeredCount + 1, record.totalQuestions);
    return `Question ${nextQ} Of ${record.totalQuestions}`;
  }
  if (record.mode === 'survival' && Number.isInteger(record.survivalLevel)) {
    return `Level ${record.survivalLevel} In Progress`;
  }
  if (record.phase === 'settling') return 'Settlement Pending';
  return 'Active Session Ready To Resume';
}

const PVP_RATINGS_CACHE_TTL_MS = 15_000;
const pvpRatingsFetchCache = new Map();
const PVP_RESUME_CACHE_TTL_MS = 15_000;
const pvpResumeFetchCache = new Map();

function readDeduplicatedPvpResume(accountKey) {
  const cacheKey = String(accountKey || '');
  const now = Date.now();
  const cached = pvpResumeFetchCache.get(cacheKey);
  if (cached && cached.promise) return cached.promise;
  if (cached && cached.receivedAt && (now - cached.receivedAt) < PVP_RESUME_CACHE_TTL_MS) {
    return Promise.resolve(cached.resume);
  }
  const promise = authedFetch('/api/trivia/pvp/resume', {
    method: 'GET',
    cache: 'no-store',
  })
    .then(async (response) => {
      if (!response.ok) {
        pvpResumeFetchCache.delete(cacheKey);
        return null;
      }
      const payload = await response.json().catch(() => null);
      const resume = sanitizePvpResume(payload);
      if (!resume) {
        pvpResumeFetchCache.delete(cacheKey);
        return null;
      }
      pvpResumeFetchCache.set(cacheKey, { resume, receivedAt: Date.now(), promise: null });
      return resume;
    })
    .catch(() => {
      pvpResumeFetchCache.delete(cacheKey);
      return null;
    });
  pvpResumeFetchCache.set(cacheKey, { resume: null, receivedAt: 0, promise });
  return promise;
}

function formatPvpRecoveryCopy(pvp) {
  if (!pvp?.resumeAvailable) return { title: 'Resume Active Match', detail: '' };
  let title = 'Resume Active Match';
  if (pvp.state === 'searching') title = 'Match Search In Progress';
  else if (pvp.state === 'settling') title = 'Match Settlement In Progress';
  else if (pvp.state === 'result') title = 'Match Result Ready';

  const stake = pvp.match?.stake ?? pvp.ticket?.stake ?? pvp.result?.stake;
  const opponent = pvp.match?.opponent ? opponentDisplayName(pvp.match.opponent) : null;
  const details = [
    opponent,
    Number.isInteger(stake) ? `${stake.toLocaleString('en-US')} ${Math.abs(stake) === 1 ? 'Diamond' : 'Diamonds'} Stake` : null,
  ].filter(Boolean);

  return {
    title,
    detail: details.length > 0 ? details.join(' / ') : 'Your Active 1v1 Match Is Ready To Continue.',
  };
}

function readDeduplicatedPvpRatings(accountKey) {
  const cacheKey = String(accountKey || '');
  const now = Date.now();
  const cached = pvpRatingsFetchCache.get(cacheKey);
  if (cached && cached.promise) return cached.promise;
  if (cached && cached.receivedAt && (now - cached.receivedAt) < PVP_RATINGS_CACHE_TTL_MS) {
    return Promise.resolve(cached.badge);
  }
  const promise = authedFetch('/api/trivia/pvp/ratings?limit=1', {
    method: 'GET',
    cache: 'no-store',
  })
    .then(async (response) => {
      if (!response.ok) {
        pvpRatingsFetchCache.delete(cacheKey);
        return null;
      }
      const payload = await response.json().catch(() => null);
      if (payload?.success !== true) {
        pvpRatingsFetchCache.delete(cacheKey);
        return null;
      }
      const viewer = payload?.viewer;
      const badge = viewer && Number.isFinite(Number(viewer.elo))
        ? {
            elo: Math.round(Number(viewer.elo)),
            tier: typeof viewer.tier === 'string' && viewer.tier ? viewer.tier : 'Bronze',
            unrated: viewer.unrated === true,
          }
        : null;
      pvpRatingsFetchCache.set(cacheKey, { badge, receivedAt: Date.now(), promise: null });
      return badge;
    })
    .catch(() => {
      pvpRatingsFetchCache.delete(cacheKey);
      return null;
    });
  pvpRatingsFetchCache.set(cacheKey, { badge: null, receivedAt: 0, promise });
  return promise;
}

function TriviaModeArt({ mode, priority }) {
  const [shouldLoad, setShouldLoad] = useState(Boolean(priority));
  const [fallback, setFallback] = useState(false);
  const [failed, setFailed] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (shouldLoad) return undefined;
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      setShouldLoad(true);
      return undefined;
    }
    const node = containerRef.current;
    if (!node) {
      setShouldLoad(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [shouldLoad]);

  return (
    <div ref={containerRef} className={styles.art} aria-hidden="true">
      {!failed ? (
        shouldLoad ? (
          <img
            src={fallback ? mode.fallbackImage : mode.image}
            srcSet={fallback ? undefined : `${mode.imageSmall} 576w, ${mode.image} ${mode.imageWidth}w`}
            sizes="(max-width: 599px) calc((100vw - 42px) / 2), (max-width: 940px) calc((100vw - 62px) / 2), 439px"
            alt=""
            width={mode.imageWidth}
            height={mode.imageHeight}
            loading={priority ? 'eager' : 'lazy'}
            // React 18 drops camelCase fetchPriority (console error, no hint sent).
            fetchpriority={priority ? 'high' : undefined}
            decoding="async"
            onError={() => {
              if (!fallback && mode.fallbackImage) setFallback(true);
              else setFailed(true);
            }}
          />
        ) : (
          <noscript>
            <img
              src={mode.image}
              srcSet={`${mode.imageSmall} 576w, ${mode.image} ${mode.imageWidth}w`}
              sizes="(max-width: 599px) calc((100vw - 42px) / 2), (max-width: 940px) calc((100vw - 62px) / 2), 439px"
              alt=""
              width={mode.imageWidth}
              height={mode.imageHeight}
              loading="lazy"
              decoding="async"
            />
          </noscript>
        )
      ) : (
        <TriviaBodyIcon name="duel" className={styles.artFallback} />
      )}
    </div>
  );
}

export default function TriviaLobby({
  userDiamonds = 0,
  isVip = false,
  arcadeTicketCount = 0,
  dailyCompleted = false,
  currentStreak = 0,
  onDiamondsChange,
  modeAvailability,
  authState = 'loading',
  accountKey = null,
  playerDataLoading = false,
  playerDataStatus = { profile: 'loading', daily: 'loading', streak: 'loading' },
  onRetryPlayerData,
  onSeatTicketVisibilityChange = null,
  helpSummary = null,
}) {
  const router = useRouter();
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const prevTriviaFilterRef = useRef(activeFilter);
  useEffect(() => {
    if (prevTriviaFilterRef.current !== activeFilter) {
      prevTriviaFilterRef.current = activeFilter;
      setSearchQuery('');
    }
  }, [activeFilter]);
  const [helpOpen, setHelpOpen] = useState(false);
  const searchInputRef = useRef(null);
  const routingRef = useRef(false);
  const prefetchedRoutesRef = useRef(new Set());
  const [isRouting, setIsRouting] = useState(false);
  const [routeError, setRouteError] = useState('');
  const [pvpEloBadge, setPvpEloBadge] = useState(null);
  const [activeSoloRecovery, setActiveSoloRecovery] = useState(null);
  const [activePvpRecovery, setActivePvpRecovery] = useState(null);
  const [guestQuizHandoff, setGuestQuizHandoff] = useState(null);
  const [dueLeaksCount, setDueLeaksCount] = useState(0);

  useEffect(() => {
    try {
      sessionStorage.removeItem('trivia_paid');
      sessionStorage.removeItem('trivia_mode');
    } catch (e) {
      console.warn('[App] Handled exception:', e?.message || e);
    }
  }, []);

  useEffect(() => {
    if (!router.isReady) return;
    const fromUrl = readGuestQuizHandoffFromUrl(router.query);
    if (fromUrl) {
      saveGuestQuizHandoff(fromUrl);
      setGuestQuizHandoff(fromUrl);
      return;
    }
    setGuestQuizHandoff(readGuestQuizHandoff());
  }, [
    router.isReady,
    router.query?.quizTopic,
    router.query?.quizScore,
    router.query?.quizTotal,
    router.query?.quizTitle,
    router.query?.quizSource,
  ]);

  useEffect(() => {
    if (authState !== 'authenticated' || !accountKey) {
      setDueLeaksCount(0);
      return undefined;
    }
    let active = true;
    const refreshDue = () => setDueLeaksCount(countSpacedRepetitionDueLeaks(accountKey, Date.now()));
    refreshDue();
    authedFetch('/api/trivia/study-srs', {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
    })
      .then((resp) => (resp.ok ? resp.json().catch(() => null) : null))
      .then((payload) => {
        if (!active || !payload || payload.ok !== true) return;
        const serverDue = Number(payload?.summary?.dueNow ?? payload?.dueCount);
        if (Number.isFinite(serverDue) && serverDue >= 0) {
          setDueLeaksCount(Math.trunc(serverDue));
        }
      })
      .catch(() => {
        // Retain local count when offline or unavailable.
      });
    if (typeof window === 'undefined') {
      return () => { active = false; };
    }
    window.addEventListener('storage', refreshDue);
    return () => {
      active = false;
      window.removeEventListener('storage', refreshDue);
    };
  }, [accountKey, authState]);

  // Scan local solo run recovery pointers for the current account and expire them on time.
  const refreshSoloRecovery = useCallback(() => {
    if (authState !== 'authenticated' || !accountKey) {
      setActiveSoloRecovery(null);
      return;
    }
    setActiveSoloRecovery(findActiveSoloRecovery(accountKey, Date.now()));
  }, [accountKey, authState]);

  useEffect(() => {
    refreshSoloRecovery();
    if (typeof window === 'undefined') return undefined;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshSoloRecovery();
    };
    window.addEventListener('storage', refreshSoloRecovery);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('storage', refreshSoloRecovery);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refreshSoloRecovery]);

  useEffect(() => {
    if (!activeSoloRecovery?.expiresAt) return undefined;
    const msUntilExpiry = Date.parse(activeSoloRecovery.expiresAt) - Date.now();
    if (msUntilExpiry <= 0) {
      setActiveSoloRecovery(null);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      refreshSoloRecovery();
    }, Math.min(msUntilExpiry + 50, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [activeSoloRecovery?.expiresAt, refreshSoloRecovery]);

  useEffect(() => {
    setPvpEloBadge(null);
    if (authState !== 'authenticated' || !accountKey) return undefined;
    const controller = new AbortController();
    let active = true;
    void readDeduplicatedPvpRatings(accountKey).then((badge) => {
      if (active && !controller.signal.aborted && badge) {
        setPvpEloBadge(badge);
      }
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [accountKey, authState]);

  useEffect(() => {
    setActivePvpRecovery(null);
    if (authState !== 'authenticated' || !accountKey || modeAvailability?.pvp !== true) return undefined;
    const controller = new AbortController();
    let active = true;
    const refreshPvpRecovery = () => {
      void readDeduplicatedPvpResume(accountKey).then((resume) => {
        if (active && !controller.signal.aborted) {
          setActivePvpRecovery(resume?.resumeAvailable ? resume : null);
        }
      });
    };
    refreshPvpRecovery();
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        refreshPvpRecovery();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      active = false;
      controller.abort();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [accountKey, authState, modeAvailability?.pvp]);

  const filteredModes = filterTriviaLobbyCards(searchQuery, activeFilter);
  const availabilityFor = (modeId) => resolveTriviaModeAvailability(modeId, modeAvailability);
  const liveModeCount = filteredModes.filter((mode) => availabilityFor(mode.id).enabled).length;
  const maintenanceModeCount = filteredModes.length - liveModeCount;
  const dailyAvailability = availabilityFor(TRIVIA_FEATURED_MODE.id);
  const quickStakesAvailability = availabilityFor(TRIVIA_QUICK_STAKES_MODE.id);
  const failedPlayerReads = Object.entries(playerDataStatus)
    .filter(([, state]) => state === 'error')
    .map(([name]) => name);
  const playerDataPartial = failedPlayerReads.length > 0;
  const allPlayerReadsFailed = failedPlayerReads.length === 3;
  const profileDataReady = playerDataStatus.profile === 'ready' || playerDataStatus.profile === 'signed-out';
  const dailyDataUnavailable = playerDataStatus.daily === 'error';

  // Honor both ?tab= and ?filter= deep-link query params.
  useEffect(() => {
    if (!router.isReady) return;
    const rawRequested = typeof router.query.tab === 'string'
      ? router.query.tab
      : (typeof router.query.filter === 'string' ? router.query.filter : '');
    setActiveFilter(rawRequested.trim().toLowerCase() || 'all');
  }, [router.isReady, router.query.tab, router.query.filter]);

  const prefetchRoute = useCallback((route) => {
    if (!route || prefetchedRoutesRef.current.has(route)) return;
    prefetchedRoutesRef.current.add(route);
    router.prefetch(route).catch(() => prefetchedRoutesRef.current.delete(route));
  }, [router]);

  const prefetchMode = (modeId) => {
    if (!availabilityFor(modeId).enabled) return;
    prefetchRoute(getModeRoute(modeId));
  };

  // Polite idle prefetch for the 5 Trivia subpages, counted from window load
  // (not mount) so it can never land inside the cold first view.
  useEffect(() => runAfterLoadIdle(() => {
    [
      '/hub/trivia/study',
      '/hub/trivia/leaderboard',
      '/hub/trivia/stats',
      '/hub/trivia/achievements',
      '/hub/trivia/settings',
    ].forEach((route) => prefetchRoute(route));
  }, { delayMs: LOBBY_SUBPAGE_PREFETCH_DELAY_MS, idleTimeoutMs: 2500 }), [prefetchRoute]);

  useEffect(() => {
    const resetRouting = () => {
      routingRef.current = false;
      setIsRouting(false);
    };
    router.events?.on?.('routeChangeComplete', resetRouting);
    router.events?.on?.('routeChangeError', resetRouting);
    window.addEventListener('pageshow', resetRouting);
    return () => {
      router.events?.off?.('routeChangeComplete', resetRouting);
      router.events?.off?.('routeChangeError', resetRouting);
      window.removeEventListener('pageshow', resetRouting);
    };
  }, [router.events]);

  const routeToMode = async (modeId, { autostart = false } = {}) => {
    if (routingRef.current) return;
    routingRef.current = true;
    setRouteError('');
    setIsRouting(true);
    try {
      // ZERO SILENT SPENDING: ?autostart=1 is strictly restricted to FREE (cost === 0) modes
      // with no active solo recovery session blocking it.
      const allowAutostart = Boolean(
        autostart
        && FREE_AUTOSTART_MODES.has(modeId)
        && getEntryCost(modeId) === 0
        && activeSoloRecovery?.mode !== modeId
      );
      const didNavigate = allowAutostart
        ? await router.push(`${getModeRoute(modeId)}?autostart=1`)
        : await router.push(getModeRoute(modeId));
      if (didNavigate === false) throw new Error('Navigation was cancelled');
    } catch (error) {
      console.warn('[TriviaLobby] Could not open mode:', error?.message || error);
      routingRef.current = false;
      setIsRouting(false);
      setRouteError('That Game Could Not Be Opened. Please Try Again.');
    }
  };

  // Synchronous re-entry guard. Navigates directly to mode pregame (zero lobby double-modal).
  const _startModeInFlightRef = useRef(false);
  const startMode = (modeId) => {
    if (_startModeInFlightRef.current) return;
    _startModeInFlightRef.current = true;
    try {
      if (playerDataLoading) {
        setRouteError('Player Access Is Still Loading.');
        return;
      }
      const availability = availabilityFor(modeId);
      if (!availability.enabled) {
        setRouteError(availability.message);
        return;
      }
      if (modeId === 'daily' && dailyCompleted) return;
      const shouldAutostart = FREE_AUTOSTART_MODES.has(modeId)
        && getEntryCost(modeId) === 0
        && activeSoloRecovery?.mode !== modeId;
      void routeToMode(modeId, { autostart: shouldAutostart });
    } finally {
      setTimeout(() => {
        _startModeInFlightRef.current = false;
      }, 400);
    }
  };

  const formatEntryCost = (modeId, unavailable) => {
    if (playerDataLoading) return 'Checking Access';
    if (unavailable) return 'Unavailable';
    const cost = getEntryCost(modeId);
    const variableCost = VARIABLE_COST_MODES.has(modeId);
    // Check Free (cost === 0) FIRST so VIP users never see false "VIP Free" on free modes.
    if (!variableCost && cost === 0) return 'Free';
    if (!profileDataReady) return 'Verified At Entry';
    if (variableCost) return 'Variable';
    if (arcadeTicketCount > 0 && modeId === 'arcade') return '1 Free Entry Ticket';
    if (isVip) return 'VIP Free';
    return `${cost} ${cost === 1 ? 'Diamond' : 'Diamonds'}`;
  };

  const quickStakesCostText = formatEntryCost(TRIVIA_QUICK_STAKES_MODE.id, !quickStakesAvailability.enabled);
  const recoveryModeDef = activeSoloRecovery ? TRIVIA_MODE_BY_ID[activeSoloRecovery.mode] : null;
  const pvpRecoveryCopy = formatPvpRecoveryCopy(activePvpRecovery);

  const clearSearch = () => {
    setSearchQuery('');
    setActiveFilter('all');
    searchInputRef.current?.focus();
  };
  const hasSearch = searchQuery.trim().length > 0 || activeFilter !== 'all';

  return (
    <div className={`trivia-lobby smarterdesign ${styles.lobby}`}>
      <header className={`lobby-masthead ${styles.hero}`}>
        <div className={styles.heroCopy}>
          <h1 className={`lobby-masthead__title ${styles.title}`}>Poker Trivia</h1>
          <p className={styles.heroCount}>{TRIVIA_LOBBY_CARDS.length} Games</p>
        </div>
        <button
          type="button"
          className={styles.helpButton}
          aria-label="Poker Trivia Help"
          aria-haspopup="dialog"
          aria-expanded={helpOpen}
          onClick={() => setHelpOpen(true)}
        >
          <TriviaBodyIcon name="help" className={styles.helpIcon} />
        </button>
      </header>

      <button
        type="button"
        className={`lobby-daily-cta ${styles.button} ${styles.primaryButton} ${styles.dailyButton}`}
        onClick={() => {
          if (!dailyCompleted && dailyAvailability.enabled) startMode(TRIVIA_FEATURED_MODE.id);
        }}
        onPointerDown={() => dailyAvailability.enabled && !dailyCompleted && prefetchMode(TRIVIA_FEATURED_MODE.id)}
        onFocus={() => dailyAvailability.enabled && !dailyCompleted && prefetchMode(TRIVIA_FEATURED_MODE.id)}
        disabled={playerDataLoading || dailyDataUnavailable || dailyCompleted || !dailyAvailability.enabled || isRouting}
        aria-label={
          playerDataLoading
            ? 'Checking Daily Trivia Status'
            : dailyDataUnavailable
              ? 'Daily Trivia Status Unavailable'
              : dailyCompleted
                ? 'Daily Trivia Completed'
                : dailyAvailability.enabled
                  ? 'Play Daily Trivia - Free, 10 Questions Fresh Every Day'
                  : dailyAvailability.message
        }
      >
        <TriviaBodyIcon name="play" className={styles.dailyPlayIcon} />
        <span>
          {playerDataLoading
            ? 'Checking Daily...'
            : dailyDataUnavailable
              ? 'Daily Status Unavailable'
              : dailyCompleted
                ? 'Daily Trivia Completed'
                : !dailyAvailability.enabled
                  ? 'Daily Maintenance'
                  : 'Play Daily Trivia'}
        </span>
      </button>

      {/* PvP entry point (2026-12-17): a visible way into 1v1 from the lobby. */}
      <PvpInviteCard
        pvpEnabled={modeAvailability?.pvp === true}
        authState={authState}
        accountKey={accountKey}
        surface="lobby"
      />

      <dl className={`lobby-metrics ${styles.metrics}`} aria-label="Player Trivia Summary">
        <div className={styles.metric}>
          <dt className={styles.srOnly}>Diamonds</dt>
          <dd className={styles.metricValue}>
            <TriviaBodyIcon name="diamonds" className={styles.metricIcon} />
            <div className={styles.metricCopy}>
              <strong>
                {playerDataLoading
                  ? 'Checking'
                  : authState === 'signed-out'
                    ? (
                      <Link
                        href="/auth/login?redirect=/hub/trivia"
                        prefetch={false}
                        style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '2px' }}
                      >
                        Sign In
                      </Link>
                    )
                    : profileDataReady
                      ? Number(userDiamonds || 0).toLocaleString('en-US')
                      : 'Server Verified'}
              </strong>
              <span aria-hidden="true">Diamonds</span>
            </div>
          </dd>
        </div>
        <div className={styles.metric} title={currentStreak > 0 && !dailyCompleted ? 'Play Daily Trivia To Keep Your Streak Alive' : undefined}>
          <dt className={styles.srOnly}>Day Streak</dt>
          <dd className={styles.metricValue}>
            <TriviaBodyIcon name="streak" className={styles.metricIcon} />
            <div className={styles.metricCopy}>
              <strong>
                {playerDataLoading
                  ? 'Checking'
                  : playerDataStatus.streak === 'error'
                    ? 'Unavailable'
                    : Number(currentStreak || 0).toLocaleString('en-US')}
              </strong>
              <span aria-hidden="true">Day Streak</span>
              {!playerDataLoading && currentStreak > 0 && !dailyCompleted ? (
                <span className={styles.streakCue} aria-hidden="true" />
              ) : null}
            </div>
          </dd>
        </div>
      </dl>

      <TriviaUpcomingCountdownBanner
        signedIn={authState === 'authenticated'}
        enabled={modeAvailability?.tournaments === true}
      />

      <SeatTicketCountdownPill
        signedIn={authState === 'authenticated'}
        enabled={modeAvailability?.tournaments === true}
        onVisibilityChange={onSeatTicketVisibilityChange}
      />

      {guestQuizHandoff ? (
        <section
          className={`lobby-guest-handoff-card ${styles.notice} ${styles.continueCard}`}
          aria-label="Carried Over Quiz Score"
          data-guest-quiz-handoff-banner="true"
        >
          <div>
            <span className={styles.eyebrow}>Welcome Back From Free Quiz</span>
            <h2 className={styles.continueTitle}>
              {`Your ${guestQuizHandoff.score}/${guestQuizHandoff.total} Quiz Score Carried Over - Ready For Today's Daily!`}
            </h2>
            <p>{guestQuizHandoff.topicTitle}</p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            {!dailyCompleted && dailyAvailability.enabled ? (
              <button
                type="button"
                className={`${styles.button} ${styles.primaryButton}`}
                disabled={isRouting || playerDataLoading}
                onClick={() => startMode(TRIVIA_FEATURED_MODE.id)}
              >
                <TriviaBodyIcon name="play" className={styles.playIcon} />
                Play Daily Trivia
              </button>
            ) : null}
            <button
              type="button"
              className={styles.button}
              aria-label="Dismiss Carried Over Quiz Banner"
              onClick={() => {
                clearGuestQuizHandoff();
                setGuestQuizHandoff(null);
                const nextQuery = { ...router.query };
                let hasQuizParam = false;
                for (const key of ['quizTopic', 'quizScore', 'quizTotal', 'quizTitle', 'quizSource']) {
                  if (key in nextQuery) {
                    delete nextQuery[key];
                    hasQuizParam = true;
                  }
                }
                if (hasQuizParam) {
                  router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
                }
              }}
            >
              Dismiss
            </button>
          </div>
        </section>
      ) : null}

      {activePvpRecovery?.resumeAvailable && availabilityFor('pvp').enabled ? (
        <section
          className={`lobby-pvp-recovery-card ${styles.notice} ${styles.continueCard}`}
          aria-labelledby="lobby-pvp-recovery-title"
          data-pvp-recovery-state={activePvpRecovery.state}
        >
          <div>
            <span className={styles.eyebrow}>Active 1v1 Battle</span>
            <h2 id="lobby-pvp-recovery-title" className={styles.continueTitle}>{pvpRecoveryCopy.title}</h2>
            <p>{pvpRecoveryCopy.detail}</p>
          </div>
          <button
            type="button"
            className={`lobby-pvp-recovery-card__action ${styles.button} ${styles.primaryButton}`}
            disabled={isRouting}
            onClick={() => void routeToMode('pvp')}
          >
            <TriviaBodyIcon name="play" className={styles.playIcon} />
            Resume 1v1 Battle
          </button>
        </section>
      ) : null}

      {arcadeTicketCount > 0 && quickStakesAvailability.enabled ? (
        <section
          className={`lobby-arcade-ticket-card ${styles.notice} ${styles.continueCard}`}
          aria-labelledby="lobby-arcade-ticket-title"
          data-arcade-ticket-banner="true"
        >
          <div>
            <span className={styles.eyebrow}>Free Arcade Entry Ready</span>
            <h2 id="lobby-arcade-ticket-title" className={styles.continueTitle}>{TRIVIA_QUICK_STAKES_MODE.name}</h2>
            <p>
              {arcadeTicketCount} Free {arcadeTicketCount === 1 ? 'Entry Ticket' : 'Entry Tickets'} Ready. 20 Questions In 3 Minutes, Cash Out After 6 Correct.
            </p>
          </div>
          <button
            type="button"
            className={`${styles.button} ${styles.primaryButton}`}
            disabled={isRouting || playerDataLoading}
            onClick={() => startMode(TRIVIA_QUICK_STAKES_MODE.id)}
            onPointerDown={() => prefetchMode(TRIVIA_QUICK_STAKES_MODE.id)}
            onFocus={() => prefetchMode(TRIVIA_QUICK_STAKES_MODE.id)}
          >
            <TriviaBodyIcon name="play" className={styles.playIcon} />
            Play Quick Stakes
          </button>
        </section>
      ) : null}

      {activeSoloRecovery && recoveryModeDef ? (
        <section
          className={`lobby-continue-card ${styles.notice} ${styles.continueCard}`}
          aria-labelledby="lobby-continue-title"
          data-solo-recovery-mode={activeSoloRecovery.mode}
        >
          <div>
            <span className={styles.eyebrow}>Active Solo Session</span>
            <h2 id="lobby-continue-title" className={styles.continueTitle}>{recoveryModeDef.name}</h2>
            <p>{formatRecoveryProgress(activeSoloRecovery)}</p>
          </div>
          <button
            type="button"
            className={`lobby-continue-card__action ${styles.button} ${styles.primaryButton}`}
            disabled={isRouting}
            onClick={() => void routeToMode(activeSoloRecovery.mode)}
          >
            <TriviaBodyIcon name="play" className={styles.playIcon} />
            Continue Game
          </button>
        </section>
      ) : null}

      {playerDataPartial ? (
        <div className={`player-data-notice ${styles.notice}`} role="status" aria-live="polite">
          <p>
            {allPlayerReadsFailed
              ? 'Player Details Are Unavailable. Game Charges Stay Server Verified.'
              : 'Some Player Details Are Unavailable. Successful Reads Were Kept And Game Charges Stay Server Verified.'}
          </p>
          {typeof onRetryPlayerData === 'function' ? (
            <button type="button" className={styles.button} onClick={onRetryPlayerData}>
              Refresh Player Status
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={styles.discoveryRow}>
        <Link
          href={dueLeaksCount > 0 ? '/hub/trivia/study?filter=due' : '/hub/trivia/study'}
          className={`${styles.button} ${styles.studyButton}`}
          data-lobby-due-leaks={dueLeaksCount > 0 ? String(dueLeaksCount) : undefined}
          onPointerDown={() => prefetchRoute('/hub/trivia/study')}
          onFocus={() => prefetchRoute('/hub/trivia/study')}
        >
          <TriviaBodyIcon name="study" className={styles.discoveryIcon} />
          <span>{dueLeaksCount > 0 ? `Due Leaks (${dueLeaksCount})` : 'Study My Misses'}</span>
        </Link>
        <label className={styles.searchField}>
          <TriviaBodyIcon name="search" className={styles.discoveryIcon} />
          <span className={styles.srOnly}>Search Trivia Games</span>
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            spellCheck={false}
            onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
            placeholder={`Search ${TRIVIA_LOBBY_CARDS.length} Games`}
            aria-controls="trivia-game-grid"
            autoComplete="off"
          />
        </label>
      </div>

      <nav className={`lobby-utility-bar ${styles.utilityBar}`} aria-label="Trivia Quick Access">
        <Link
          href="/hub/trivia/leaderboard"
          className={styles.utilityLink}
          onPointerDown={() => prefetchRoute('/hub/trivia/leaderboard')}
          onFocus={() => prefetchRoute('/hub/trivia/leaderboard')}
        >
          <TriviaBodyIcon name="leaderboards" className={styles.utilityIcon} />
          <span>Leaderboards</span>
        </Link>
        <Link
          href="/hub/trivia/stats"
          className={styles.utilityLink}
          onPointerDown={() => prefetchRoute('/hub/trivia/stats')}
          onFocus={() => prefetchRoute('/hub/trivia/stats')}
        >
          <TriviaBodyIcon name="stats" className={styles.utilityIcon} />
          <span>Stats</span>
        </Link>
        <Link
          href="/hub/trivia/achievements"
          className={styles.utilityLink}
          onPointerDown={() => prefetchRoute('/hub/trivia/achievements')}
          onFocus={() => prefetchRoute('/hub/trivia/achievements')}
        >
          <TriviaBodyIcon name="achievements" className={styles.utilityIcon} />
          <span>Achievements</span>
        </Link>
        <Link
          href="/hub/trivia/settings"
          className={styles.utilityLink}
          onPointerDown={() => prefetchRoute('/hub/trivia/settings')}
          onFocus={() => prefetchRoute('/hub/trivia/settings')}
        >
          <TriviaBodyIcon name="settings" className={styles.utilityIcon} />
          <span>Settings</span>
        </Link>
      </nav>

      <section className={`modes-section ${styles.modesSection}`} aria-labelledby="trivia-modes-title">
        <div className={styles.sectionBar}>
          <div className={styles.sectionHeading}>
            <TriviaBodyIcon name="duel" className={styles.sectionIcon} />
            <h2 id="trivia-modes-title">Choose Your Game</h2>
          </div>
          <span className={styles.gameCount} role="status" aria-live="polite" aria-atomic="true">
            {filteredModes.length} {filteredModes.length === 1 ? 'Game' : 'Games'}
            <span className={styles.srOnly}>. {liveModeCount} Live. {maintenanceModeCount} In Maintenance.</span>
          </span>
        </div>
        {hasSearch ? (
          <div className={styles.searchSummary}>
            <p>{searchQuery.trim() ? `Results For “${searchQuery.trim()}”` : `${printTitle(activeFilter)} Games`}</p>
            <button type="button" className={styles.button} onClick={clearSearch}>Show All Games</button>
          </div>
        ) : null}

        <div id="trivia-game-grid" className={`modes-grid ${styles.gameGrid}`}>
          {filteredModes.map((mode, index) => {
            const availability = availabilityFor(mode.id);
            const unavailable = !availability.enabled;
            const modeName = printTitle(mode.displayName);
            const modeDescription = printTitle(mode.description);
            const costText = formatEntryCost(mode.id, unavailable);
            const rewardText = typeof mode.diamondReward === 'number'
              ? `+${mode.diamondReward}${mode.perfectBonus ? ` / +${mode.perfectBonus} Perfect` : ''}`
              : printTitle(mode.diamondReward);
            const canOpenCard = !isRouting && !playerDataLoading && !unavailable;
            const isRecoverableCard = Boolean(activeSoloRecovery?.mode === mode.id);
            let cardBadgeText = '';
            let cardBadgeHighlight = false;
            if (!unavailable) {
              if (isRecoverableCard) {
                cardBadgeText = 'Resume';
                cardBadgeHighlight = true;
              } else if (mode.id === 'tournaments') {
                cardBadgeText = '1 PM & 8 PM CT';
                cardBadgeHighlight = true;
              } else if (mode.id === 'pvp' && pvpEloBadge) {
                cardBadgeText = `${printTitle(pvpEloBadge.tier)} ${pvpEloBadge.elo.toLocaleString('en-US')}`;
              } else if (costText === 'Free' || costText === 'VIP Free' || costText === '1 Free Entry Ticket') {
                cardBadgeText = costText === '1 Free Entry Ticket' ? 'Free Ticket' : costText;
                cardBadgeHighlight = true;
              } else if (costText !== 'Checking Access' && costText !== 'Verified At Entry' && costText !== 'Variable') {
                cardBadgeText = costText;
              }
            }
            return (
              <article
                key={mode.id}
                className={`mode-card ${styles.gameCard}${canOpenCard ? ` ${styles.gameCardInteractive}` : ''}`}
                data-mode-id={mode.id}
                data-mode-availability={availability.state}
                aria-labelledby={`trivia-card-${mode.id}`}
                onClick={() => {
                  if (canOpenCard) startMode(mode.id);
                }}
                onPointerDown={() => {
                  if (availability.enabled) prefetchMode(mode.id);
                }}
              >
                <TriviaModeArt mode={mode} priority={index < 2} />
                {unavailable ? (
                  <span className={styles.maintenanceBadge}>Maintenance</span>
                ) : cardBadgeText ? (
                  <span className={`${styles.cardBadge}${cardBadgeHighlight ? ` ${styles.cardBadgeCobalt}` : ''}`} aria-hidden="true">
                    {cardBadgeText}
                  </span>
                ) : null}
                <div className={styles.cardContent}>
                  <h3 id={`trivia-card-${mode.id}`} className={styles.cardTitle}>{modeName}</h3>
                  <p className={styles.cardCaption}>{mode.caption}</p>
                  <button
                    type="button"
                    className={`mode-card__action ${styles.button} ${styles.cardButton}${unavailable ? '' : ` ${styles.primaryButton}`}`}
                    data-mode-availability={availability.state}
                    onClick={(event) => {
                      event.stopPropagation();
                      startMode(mode.id);
                    }}
                    onPointerDown={() => availability.enabled && prefetchMode(mode.id)}
                    onFocus={() => availability.enabled && prefetchMode(mode.id)}
                    disabled={isRouting || playerDataLoading || unavailable}
                    aria-disabled={playerDataLoading || unavailable}
                    title={unavailable ? availability.message : `Entry: ${costText}`}
                    aria-label={
                      unavailable
                        ? `${modeName}. ${availability.message}`
                        : `Play ${modeName}. ${modeDescription}. Entry ${costText}. Reward ${rewardText}${typeof mode.diamondReward === 'number' ? ' Diamonds' : ''}.`
                    }
                  >
                    {!unavailable ? <TriviaBodyIcon name="play" className={styles.playIcon} /> : null}
                    <span>{unavailable ? 'Maintenance' : 'Play'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        {filteredModes.length === 0 ? (
          <div className={styles.emptyState}>
            <h3>No Games Found</h3>
            <p>Try A Game Name, Poker Topic, Or Category.</p>
          </div>
        ) : null}
      </section>

      <section
        className={`lobby-extra-modes ${styles.modesSection}`}
        aria-labelledby="trivia-extra-modes-title"
        data-lobby-extra-modes="true"
      >
        <div className={styles.sectionBar}>
          <div className={styles.sectionHeading}>
            <TriviaBodyIcon name="play" className={styles.sectionIcon} />
            <h2 id="trivia-extra-modes-title">More Modes</h2>
          </div>
          <span className={styles.gameCount}>
            {TRIVIA_LOBBY_EXTRA_MODES.length} Modes
          </span>
        </div>
        <div style={{ display: 'grid', gap: '10px' }}>
          {TRIVIA_LOBBY_EXTRA_MODES.map((mode) => {
            const availability = availabilityFor(mode.id);
            const unavailable = !availability.enabled;
            const costText = formatEntryCost(mode.id, unavailable);
            const isRecoverable = Boolean(activeSoloRecovery?.mode === mode.id);
            return (
              <article
                key={mode.id}
                className={`${styles.notice} ${styles.continueCard}`}
                data-extra-mode-id={mode.id}
                data-mode-availability={availability.state}
                aria-labelledby={`trivia-extra-${mode.id}`}
              >
                <div>
                  <span className={styles.eyebrow}>
                    {isRecoverable ? 'Resume Session' : costText}
                  </span>
                  <h3 id={`trivia-extra-${mode.id}`} className={styles.continueTitle}>
                    {printTitle(mode.displayName)}
                  </h3>
                  <p>{mode.caption}</p>
                </div>
                <button
                  type="button"
                  className={`${styles.button}${unavailable ? '' : ` ${styles.primaryButton}`}`}
                  disabled={isRouting || playerDataLoading || unavailable}
                  aria-disabled={playerDataLoading || unavailable}
                  onClick={() => startMode(mode.id)}
                  onPointerDown={() => availability.enabled && prefetchMode(mode.id)}
                  onFocus={() => availability.enabled && prefetchMode(mode.id)}
                  aria-label={
                    unavailable
                      ? `${printTitle(mode.displayName)}. ${availability.message}`
                      : `Play ${printTitle(mode.displayName)}. ${mode.caption}. Entry ${costText}.`
                  }
                >
                  {!unavailable ? <TriviaBodyIcon name="play" className={styles.playIcon} /> : null}
                  <span>{unavailable ? 'Maintenance' : isRecoverable ? `Resume ${printTitle(mode.displayName)}` : `Play ${printTitle(mode.displayName)}`}</span>
                </button>
              </article>
            );
          })}
          <article
            className={`${styles.notice} ${styles.continueCard}`}
            data-extra-mode-id="group-quiz"
            aria-labelledby="trivia-extra-group-quiz"
          >
            <div>
              <span className={styles.eyebrow}>Free Group Challenge</span>
              <h3 id="trivia-extra-group-quiz" className={styles.continueTitle}>
                Group Mini-Quiz
              </h3>
              <p>Challenge Your Poker Crew Or Home Game With A Shared 5-Question Quiz Link.</p>
            </div>
            <Link
              href="/hub/trivia/group-quiz"
              prefetch={false}
              data-lobby-group-quiz-link="true"
              className={`${styles.button} ${styles.primaryButton}`}
              style={{ textDecoration: 'none' }}
            >
              <TriviaBodyIcon name="play" className={styles.playIcon} />
              <span>Open Group Mini-Quiz</span>
            </Link>
          </article>
        </div>
      </section>

      <TriviaConsoleDialog
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        eyebrow="Poker Trivia"
        title="How To Play"
        subtitle="Choose Your Challenge And Build Your Poker Knowledge"
        primaryAction={{ label: 'Close Help', onClick: () => setHelpOpen(false) }}
      >
        <div className={styles.helpContent}>
          <section>
            <h2>Daily Trivia</h2>
            <p>Play 10 Free Questions Each Day. Review Missed Answers In Study My Misses And Track Your Progress In Stats.</p>
            <dl className={styles.helpFacts}>
              <div>
                <dt>Daily Status</dt>
                <dd>{playerDataLoading ? 'Checking' : dailyDataUnavailable ? 'Unavailable' : dailyCompleted ? 'Completed' : dailyAvailability.enabled ? 'Ready (10 Questions)' : 'Maintenance'}</dd>
              </div>
              <div>
                <dt>Player Access</dt>
                <dd>{playerDataLoading ? 'Checking' : !profileDataReady ? 'Verified At Entry' : isVip ? 'VIP Member' : arcadeTicketCount > 0 ? `${arcadeTicketCount} Free ${arcadeTicketCount === 1 ? 'Ticket' : 'Tickets'}` : 'Standard'}</dd>
              </div>
            </dl>
          </section>
          <section>
            <h2>Game Entry And Rewards</h2>
            <p>Entry Details Are Verified Before A Paid Game Starts. Maintenance Games Will Return When Available.</p>
            <dl className={styles.helpFacts}>
              {TRIVIA_LOBBY_CARDS.map((mode) => (
                <div key={mode.id}>
                  <dt>{mode.displayName}</dt>
                  <dd>{formatEntryCost(mode.id, !availabilityFor(mode.id).enabled)}</dd>
                </div>
              ))}
            </dl>
          </section>
          {pvpEloBadge ? (
            availabilityFor('pvp').enabled ? (
              <Link href="/hub/trivia/pvp" className={`lobby-elo-pill ${styles.eloPill}`}>
                PvP Elo {pvpEloBadge.elo.toLocaleString('en-US')} / {printTitle(pvpEloBadge.tier)}
              </Link>
            ) : (
              <p className={`lobby-elo-pill ${styles.eloPill}`}>
                PvP Elo {pvpEloBadge.elo.toLocaleString('en-US')} / {printTitle(pvpEloBadge.tier)}
              </p>
            )
          ) : null}
          <section className={`quick-stakes-card ${styles.quickStakes}`} aria-labelledby="quick-stakes-title">
            <h2 id="quick-stakes-title">{TRIVIA_QUICK_STAKES_MODE.name}</h2>
            <p>{TRIVIA_QUICK_STAKES_MODE.description}. 20 Questions In 3 Minutes, Cash Out After 6 Correct.</p>
            <p>Entry: <strong>{quickStakesCostText}</strong></p>
            <button
              type="button"
              className={`quick-stakes-card__action ${styles.button} ${styles.primaryButton}`}
              onClick={() => startMode(TRIVIA_QUICK_STAKES_MODE.id)}
              onPointerDown={() => prefetchMode(TRIVIA_QUICK_STAKES_MODE.id)}
              onFocus={() => prefetchMode(TRIVIA_QUICK_STAKES_MODE.id)}
              disabled={isRouting || playerDataLoading || !quickStakesAvailability.enabled}
              aria-label={
                playerDataLoading
                  ? 'Checking Quick Stakes Access'
                  : quickStakesAvailability.enabled
                    ? `Play ${TRIVIA_QUICK_STAKES_MODE.name}. Entry ${quickStakesCostText}.`
                    : quickStakesAvailability.message
              }
            >
              <TriviaBodyIcon name="play" className={styles.playIcon} />
              {quickStakesAvailability.enabled ? 'Play Quick Stakes' : 'Maintenance'}
            </button>
          </section>
          <CompetitiveLobbyBriefing
            key={`competitive-lobby:${accountKey || 'no-account'}`}
            authState={authState}
            accountKey={accountKey}
            modeAvailability={modeAvailability}
          />
          {helpSummary ? (
            <div className={styles.helpSummary}>{helpSummary}</div>
          ) : null}
        </div>
      </TriviaConsoleDialog>

      {routeError && (
        <p className={styles.routeError} role="alert">{printTitle(routeError)}</p>
      )}
      {isRouting && (
        <div className={styles.routingOverlay} role="status" aria-live="polite" aria-label="Opening Game">
          <span>Opening Game</span>
        </div>
      )}
    </div>
  );
}
