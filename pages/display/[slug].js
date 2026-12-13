/**
 * Zero-Hardware Room Wall-TV Display Board
 * Route: /display/[slug]
 *
 * Full-screen 1080p/4K always-desktop dark-mode TV display for poker clubs,
 * charities, and home games. Scales a logical 1920x1080 3-column desktop board
 * edge-to-edge on any landscape Smart TV browser (640x360, 854x480, 960x484,
 * 960x540, 1280x720, 1366x768, 1920x1080, 3840x2160) with zero chrome,
 * incremental Realtime delta patching, cold-boot localStorage offline cache,
 * W3C Screen Wake Lock, remote fullscreen trigger, optional voice callouts,
 * and dark-themed crash recovery.
 */
import React, { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { Volume2, VolumeX, Contrast, RefreshCw, Users, Clock, Trophy, WifiOff } from 'lucide-react';
import { supabase } from '../../src/lib/supabase';
import { getAccessToken } from '../../src/lib/authUtils';
import { estimateWaitMinutes } from '../../src/lib/social/clubLiveSnapshot.mjs';
import { applyRealtimeFloorDelta } from '../../src/lib/social/realtimeFloorPatch.mjs';
import LivePromoTickerBar from '../../src/components/social/LivePromoTickerBar';
import TvDisplayErrorBoundary from '../../src/components/display/TvDisplayErrorBoundary';
import {
  TV_LOGICAL_WIDTH,
  TV_LOGICAL_HEIGHT,
  computeTvViewportFit,
  parseTvDisplayOptions,
  saveTvDisplaySnapshot,
  loadTvDisplaySnapshot,
  formatTvFreshnessLabel,
} from '../../src/lib/display/tvViewportFit.mjs';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
const CURSOR_IDLE_MS = 3000;

function buildTvQrMatrix(seedText) {
  const size = 21;
  const grid = Array.from({ length: size }, () => Array(size).fill(false));
  const drawFinder = (r0, c0) => {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const edge = r === 0 || r === 6 || c === 0 || c === 6;
        const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = edge || inner;
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  const str = String(seedText || 'smarter-poker');
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const inFinder = (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
      if (inFinder) continue;
      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      grid[r][c] = ((hash >>> 0) % 3) !== 0;
    }
  }
  return grid;
}

function requestElementFullscreen(el) {
  if (!el || typeof document === 'undefined') return;
  if (document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement) {
    return;
  }
  try {
    if (typeof el.requestFullscreen === 'function') {
      const p = el.requestFullscreen({ navigationUI: 'hide' });
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          try {
            const p2 = el.requestFullscreen();
            if (p2 && typeof p2.catch === 'function') p2.catch(() => {});
          } catch {
            // Fullscreen rejected by browser policy
          }
        });
      }
      return;
    }
    const vendor = el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
    if (typeof vendor === 'function') {
      const p = vendor.call(el);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch {
    // Fullscreen optional when disallowed by browser gesture rules
  }
}

function ClubWallTvDisplayBoard() {
  const router = useRouter();
  const slug = useMemo(() => {
    if (typeof router.query.slug === 'string' && router.query.slug) {
      return router.query.slug;
    }
    const match = String(router.asPath || '').match(/^\/display\/([^/?#]+)/);
    if (match && match[1] && match[1] !== '[slug]') {
      try {
        return decodeURIComponent(match[1]);
      } catch {
        return match[1];
      }
    }
    return '';
  }, [router.query.slug, router.asPath]);

  const tvOptions = useMemo(
    () => parseTvDisplayOptions(router.query, router.asPath),
    [router.query, router.asPath]
  );
  const { isPreview, showControls } = tvOptions;

  const [club, setClub] = useState(null);
  const [floor, setFloor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(tvOptions.initialVoice);
  const [highContrast, setHighContrast] = useState(tvOptions.initialHighContrast);
  const [clockLabel, setClockLabel] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [lastAnnounced, setLastAnnounced] = useState('');
  const [isOffline, setIsOffline] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [cursorHidden, setCursorHidden] = useState(false);
  const [audioSuspended, setAudioSuspended] = useState(false);
  const [stageFit, setStageFit] = useState(() =>
    computeTvViewportFit({ viewportWidth: TV_LOGICAL_WIDTH, viewportHeight: TV_LOGICAL_HEIGHT })
  );

  const stageRef = useRef(null);
  const announcedIdsRef = useRef(new Set());
  const reconcileRef = useRef(null);
  const audioCtxRef = useRef(null);
  const optionsInitializedRef = useRef(false);

  // Sync URL query flags (?voice=1, ?contrast=high) once router is ready
  useEffect(() => {
    if (!router.isReady || optionsInitializedRef.current) return;
    optionsInitializedRef.current = true;
    if (tvOptions.initialVoice) setVoiceEnabled(true);
    if (tvOptions.initialHighContrast) setHighContrast(true);
  }, [router.isReady, tvOptions.initialVoice, tvOptions.initialHighContrast]);

  // Real-time adaptive 1920x1080 desktop TV stage measurement (zero polling)
  useIsomorphicLayoutEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const measure = () => {
      const vw = Math.round(window.visualViewport?.width || window.innerWidth || document.documentElement?.clientWidth || TV_LOGICAL_WIDTH);
      const vh = Math.round(window.visualViewport?.height || window.innerHeight || document.documentElement?.clientHeight || TV_LOGICAL_HEIGHT);
      const next = computeTvViewportFit({ viewportWidth: vw, viewportHeight: vh });
      setStageFit((prev) => (
        prev.mode === next.mode &&
        prev.scale === next.scale &&
        prev.canvasWidth === next.canvasWidth &&
        prev.canvasHeight === next.canvasHeight
          ? prev
          : next
      ));
    };

    measure();
    window.addEventListener('resize', measure, { passive: true });
    document.addEventListener('fullscreenchange', measure);
    document.addEventListener('webkitfullscreenchange', measure);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', measure);
    }

    let ro = null;
    if (typeof ResizeObserver === 'function' && document.documentElement) {
      ro = new ResizeObserver(measure);
      ro.observe(document.documentElement);
    }

    return () => {
      window.removeEventListener('resize', measure);
      document.removeEventListener('fullscreenchange', measure);
      document.removeEventListener('webkitfullscreenchange', measure);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', measure);
      }
      if (ro) ro.disconnect();
    };
  }, []);

  // Lock TV viewport scroll/overscroll/selection on direct non-preview landscape launch
  useEffect(() => {
    if (typeof document === 'undefined' || isPreview || stageFit.mode === 'portrait') return undefined;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    const prevBodyBg = body.style.backgroundColor;

    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
    body.style.backgroundColor = highContrast ? '#000000' : '#060D1A';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
      body.style.backgroundColor = prevBodyBg;
    };
  }, [isPreview, stageFit.mode, highContrast]);

  // Auto-hide mouse cursor after 3s idle on non-preview TV
  useEffect(() => {
    if (typeof window === 'undefined' || isPreview) {
      setCursorHidden(false);
      return undefined;
    }

    let idleTimer = null;
    const armTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        setCursorHidden(true);
        if (document.documentElement) document.documentElement.style.cursor = 'none';
      }, CURSOR_IDLE_MS);
    };

    const handleActivity = () => {
      setCursorHidden(false);
      if (document.documentElement) document.documentElement.style.cursor = '';
      armTimer();
    };

    armTimer();
    window.addEventListener('pointermove', handleActivity, { passive: true });
    window.addEventListener('mousemove', handleActivity, { passive: true });
    window.addEventListener('mousedown', handleActivity, { passive: true });
    window.addEventListener('touchstart', handleActivity, { passive: true });

    return () => {
      if (idleTimer) clearTimeout(idleTimer);
      if (document.documentElement) document.documentElement.style.cursor = '';
      window.removeEventListener('pointermove', handleActivity);
      window.removeEventListener('mousemove', handleActivity);
      window.removeEventListener('mousedown', handleActivity);
      window.removeEventListener('touchstart', handleActivity);
    };
  }, [isPreview]);

  // W3C Screen Wake Lock with visibilitychange and focus re-acquisition
  useEffect(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined' || isPreview) return undefined;
    if (!navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') return undefined;

    let active = true;
    let sentinel = null;

    const acquire = async () => {
      if (!active || document.visibilityState === 'hidden') return;
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (!active) {
          lock.release?.().catch(() => {});
          return;
        }
        sentinel = lock;
        lock.addEventListener?.('release', () => {
          if (sentinel === lock) sentinel = null;
        });
      } catch {
        // Wake Lock may be unavailable on low battery or unsupported TV firmware
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && !sentinel) {
        acquire();
      }
    };
    const handleFocus = () => {
      if (!sentinel) acquire();
    };

    acquire();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      if (sentinel) {
        sentinel.release?.().catch(() => {});
        sentinel = null;
      }
    };
  }, [isPreview]);

  // Fire TV / Smart TV remote fullscreen trigger (Enter, Select, Space)
  useEffect(() => {
    if (typeof window === 'undefined' || isPreview) return undefined;

    const handleKeyDown = (event) => {
      const tag = String(event.target?.tagName || '').toUpperCase();
      if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        return;
      }
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar' || event.key === 'Select') {
        requestElementFullscreen(stageRef.current || document.documentElement);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPreview]);

  // AudioContext autoplay-suspended detection and gesture unlock ONLY when voice callouts enabled
  const ensureAudioContext = useCallback(() => {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (!voiceEnabled) {
      setAudioSuspended(false);
      return undefined;
    }
    const ctx = ensureAudioContext();
    if (!ctx) {
      setAudioSuspended(false);
      return undefined;
    }

    const syncState = () => {
      setAudioSuspended(ctx.state === 'suspended');
    };
    syncState();
    ctx.onstatechange = syncState;

    const unlockOnGesture = () => {
      if (!audioCtxRef.current) return;
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().then(syncState).catch(() => {});
      } else {
        setAudioSuspended(false);
      }
    };

    window.addEventListener('pointerdown', unlockOnGesture, { passive: true });
    window.addEventListener('click', unlockOnGesture, { passive: true });
    window.addEventListener('keydown', unlockOnGesture);

    return () => {
      if (ctx.onstatechange === syncState) ctx.onstatechange = null;
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('click', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
    };
  }, [voiceEnabled, ensureAudioContext]);

  const playSeatChime = useCallback(() => {
    try {
      const ctx = ensureAudioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        setAudioSuspended(true);
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch {
      // Audio playback may be blocked until first user gesture
    }
  }, [ensureAudioContext]);

  // Clock and freshness ticker
  useEffect(() => {
    const updateClock = () => {
      const now = Date.now();
      setNowMs(now);
      try {
        setClockLabel(new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      } catch {
        setClockLabel('');
      }
    };
    updateClock();
    const id = setInterval(updateClock, 15000);
    return () => clearInterval(id);
  }, []);

  const announceCalledSeat = useCallback((entry) => {
    if (!voiceEnabled || !entry || !entry.id) return;
    if (announcedIdsRef.current.has(String(entry.id))) return;
    announcedIdsRef.current.add(String(entry.id));
    const msg = `Seat Open For ${entry.stakes || ''} ${entry.game_type || 'Poker'} - ${entry.player_name || 'Next Player'}, Please Report To The Brush Desk.`;
    setLastAnnounced(msg);
    playSeatChime();
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        const utter = new SpeechSynthesisUtterance(msg);
        utter.rate = 0.96;
        window.speechSynthesis.speak(utter);
      }
    } catch {
      // SpeechSynthesis optional
    }
  }, [voiceEnabled, playSeatChime]);

  // Cold-boot localStorage offline snapshot hydration before network resolves
  useEffect(() => {
    if (!slug) return;
    const cached = loadTvDisplaySnapshot(slug);
    if (cached) {
      setClub((prev) => prev || cached.club);
      setFloor((prev) => prev || cached.floor);
      setLastSyncedAt((prev) => prev || cached.savedAt);
      setLoading(false);
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOffline(true);
      }
    }
  }, [slug]);

  const loadBoard = useCallback(async () => {
    if (!slug) return;
    try {
      const target = encodeURIComponent(String(slug));
      // The session goes along when there is one: a private Home Game answers only its host and approved players.
      const res = await fetch(`/api/social/pages/games?slug=${target}`, { cache: 'no-store', headers: ((t) => (t ? { Authorization: `Bearer ${t}` } : {}))(getAccessToken()) });
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          const nextClub = {
            id: json.page?.id || String(slug),
            name: json.page?.name || 'Live Poker Floor',
            slug: json.page?.slug || json.page?.canonical_slug || String(slug),
            city: json.page?.location_city || null,
            state: json.page?.location_state || null,
            venue_id: json.venue_id || null,
          };
          const nextFloor = {
            games: json.data || [],
            waitlists: json.waitlists || [],
            summary: json.summary || null,
            high_hands: json.high_hands || [],
            high_hand_ticker: json.high_hand_ticker || null,
            progressive_jackpots: json.progressive_jackpots || [],
            active_tournaments: json.active_tournaments || [],
            interest_signals: json.interest_signals || [],
            room_open: json.room_open === true,
            venue_id: json.venue_id || null,
          };
          const syncedAt = Date.now();
          setClub(nextClub);
          setFloor(nextFloor);
          setIsOffline(false);
          setLastSyncedAt(syncedAt);
          saveTvDisplaySnapshot(slug, nextClub, nextFloor, null, syncedAt);
          setLoading(false);
          return;
        }
      }
      // Fallback: numeric venue or public venue route
      const vRes = await fetch(`/api/public/venue/${target}`, { cache: 'no-store', headers: ((t) => (t ? { Authorization: `Bearer ${t}` } : {}))(getAccessToken()) });
      if (vRes.ok) {
        const vj = await vRes.json();
        const d = vj?.data;
        if (d) {
          const v = d.venue || {};
          const nextClub = {
            id: d.social_page_id || v.id || String(slug),
            name: v.name || d.name || 'Live Poker Floor',
            slug: v.slug || String(slug),
            city: v.city || null,
            state: v.state || null,
            venue_id: v.linked_venue_id || (Number.isFinite(Number(v.id)) ? Number(v.id) : null),
          };
          const nextFloor = {
            games: d.live_games || [],
            waitlists: d.waitlists || [],
            summary: d.live_summary || null,
            high_hands: d.high_hands || [],
            high_hand_ticker: d.high_hand_ticker || null,
            progressive_jackpots: d.progressive_jackpots || [],
            active_tournaments: d.active_tournaments || d.tournaments || [],
            interest_signals: [],
            room_open: d.room_open === true,
            venue_id: v.linked_venue_id || (Number.isFinite(Number(v.id)) ? Number(v.id) : null),
          };
          const syncedAt = Date.now();
          setClub(nextClub);
          setFloor(nextFloor);
          setIsOffline(false);
          setLastSyncedAt(syncedAt);
          saveTvDisplaySnapshot(slug, nextClub, nextFloor, null, syncedAt);
          setLoading(false);
          return;
        }
      }
      // Both routes failed: hydrate offline cache if present and mark offline
      const cached = loadTvDisplaySnapshot(slug);
      if (cached) {
        setClub((prev) => prev || cached.club);
        setFloor((prev) => prev || cached.floor);
        setLastSyncedAt((prev) => prev || cached.savedAt);
        setIsOffline(true);
      } else if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOffline(true);
      }
    } catch {
      const cached = loadTvDisplaySnapshot(slug);
      if (cached) {
        setClub((prev) => prev || cached.club);
        setFloor((prev) => prev || cached.floor);
        setLastSyncedAt((prev) => prev || cached.savedAt);
      }
      setIsOffline(true);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  // Browser online/offline recovery hooks
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleOffline = () => setIsOffline(true);
    const handleOnline = () => {
      setIsOffline(false);
      loadBoard();
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [loadBoard]);

  // Incremental Realtime Delta Patching (<50ms in-memory updates, full fetch only on unknown parent)
  useEffect(() => {
    const venueId = floor?.venue_id || club?.venue_id;
    if (!venueId || !supabase || typeof supabase.channel !== 'function') return undefined;

    const handleDelta = (tableName) => (payload) => {
      if (tableName === 'commander_waitlist' && payload?.new?.status === 'called') {
        announceCalledSeat(payload.new);
      }
      setFloor((prev) => {
        if (!prev) return prev;
        const { floor: nextFloor, needsFullRefresh } = applyRealtimeFloorDelta(prev, {
          ...payload,
          table: tableName,
        });
        const syncedAt = Date.now();
        setIsOffline(false);
        setLastSyncedAt(syncedAt);
        if (club && slug) {
          saveTvDisplaySnapshot(slug, club, nextFloor, null, syncedAt);
        }
        if (needsFullRefresh) {
          if (reconcileRef.current) clearTimeout(reconcileRef.current);
          reconcileRef.current = setTimeout(loadBoard, 600);
        }
        return nextFloor;
      });
    };

    const ch = supabase
      .channel(`tv-display:${venueId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_tables', filter: `venue_id=eq.${venueId}` }, handleDelta('commander_tables'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_table_sessions', filter: `venue_id=eq.${venueId}` }, handleDelta('commander_table_sessions'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist', filter: `venue_id=eq.${venueId}` }, handleDelta('commander_waitlist'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_high_hands', filter: `venue_id=eq.${venueId}` }, handleDelta('commander_high_hands'))
      .subscribe();

    return () => {
      if (reconcileRef.current) clearTimeout(reconcileRef.current);
      supabase.removeChannel(ch);
    };
  }, [floor?.venue_id, club, slug, loadBoard, announceCalledSeat]);

  const handleStageTap = useCallback((event) => {
    if (isPreview) return;
    const interactive = event.target?.closest?.('button, a, input, select, textarea');
    if (interactive) return;
    requestElementFullscreen(stageRef.current || document.documentElement);
  }, [isPreview]);

  const handleAudioUnlockClick = useCallback((event) => {
    event.stopPropagation();
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().then(() => setAudioSuspended(false)).catch(() => {});
    } else {
      setAudioSuspended(false);
    }
  }, [ensureAudioContext]);

  const summary = floor?.summary || {};
  const gamesSummary = Array.isArray(summary.games_summary) ? summary.games_summary : [];
  const waitlists = Array.isArray(floor?.waitlists) ? floor.waitlists : [];
  const tournaments = Array.isArray(floor?.active_tournaments) ? floor.active_tournaments : [];
  const joinUrl = `https://smarter.poker/hub/social-pages/${encodeURIComponent(String(club?.slug || slug || ''))}?tab=games`;
  const qrGrid = useMemo(() => buildTvQrMatrix(joinUrl), [joinUrl]);

  const bgMain = highContrast ? '#000000' : '#060D1A';
  const bgCard = highContrast ? '#0A0A0A' : '#0F172A';
  const borderCard = highContrast ? '2px solid #FFFFFF' : '1px solid #334155';

  const isPortrait = stageFit.mode === 'portrait';
  const isScaled = stageFit.mode === 'scaled';
  const freshnessLabel = isOffline
    ? formatTvFreshnessLabel(lastSyncedAt, nowMs, { offline: true })
    : '';

  const outerStageStyle = isPortrait
    ? {
        minHeight: '100vh',
        width: '100%',
        overflowX: 'hidden',
        background: bgMain,
        color: '#F8FAFC',
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
        boxSizing: 'border-box',
      }
    : {
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        overscrollBehavior: 'none',
        userSelect: isPreview ? 'auto' : 'none',
        WebkitUserSelect: isPreview ? 'auto' : 'none',
        WebkitTouchCallout: isPreview ? 'default' : 'none',
        cursor: !isPreview && cursorHidden ? 'none' : 'default',
        background: bgMain,
        color: '#F8FAFC',
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
        boxSizing: 'border-box',
      };

  const innerCanvasStyle = isPortrait
    ? {
        width: '100%',
        padding: '16px 14px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }
    : isScaled
      ? {
          width: `${stageFit.canvasWidth}px`,
          height: `${stageFit.canvasHeight}px`,
          transform: `scale(${stageFit.scale})`,
          transformOrigin: 'top left',
          padding: '22px 26px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          overflow: 'hidden',
        }
      : {
          width: '100%',
          height: '100%',
          padding: '22px 26px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          overflow: 'hidden',
        };

  return (
    <>
      <Head>
        <title>{club?.name ? `${club.name} Live Wall TV Board | Smarter.Poker` : 'Live Poker Room Wall TV | Smarter.Poker'}</title>
        <meta name="robots" content="noindex" />
      </Head>
      <div
        ref={stageRef}
        data-testid="room-wall-tv-display"
        data-tv-stage-canvas={stageFit.mode}
        data-tv-scale={String(Number(stageFit.scale.toFixed(4)))}
        onClick={handleStageTap}
        style={outerStageStyle}
      >
        <div style={innerCanvasStyle}>
          {/* Top Broadcast Bar */}
          <header
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: isPortrait ? 'wrap' : 'nowrap',
              gap: 16,
              padding: isPortrait ? '14px 16px' : '16px 24px',
              borderRadius: 14,
              background: bgCard,
              border: borderCard,
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
              <span
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: '50%',
                  background: isOffline ? '#94A3B8' : '#34D399',
                  boxShadow: isOffline ? 'none' : '0 0 12px rgba(52, 211, 153, 0.85)',
                  flexShrink: 0,
                }}
              />
              <div style={{ minWidth: 0 }}>
                <h1
                  style={{
                    margin: 0,
                    fontSize: isPortrait ? 24 : 34,
                    fontWeight: 900,
                    letterSpacing: '-0.02em',
                    color: '#FFFFFF',
                    lineHeight: 1.15,
                  }}
                >
                  {club?.name || 'Live Poker Floor'}
                </h1>
                <div style={{ fontSize: isPortrait ? 13 : 16, color: '#94A3B8', fontWeight: 600, marginTop: 2 }}>
                  {[club?.city, club?.state].filter(Boolean).join(', ') || 'Smarter.Poker Live Floor Display'}
                  {clockLabel && showControls ? ` · ${clockLabel}` : ''}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
              {voiceEnabled && audioSuspended && (
                <button
                  type="button"
                  data-testid="tv-audio-unlock-pill"
                  onClick={handleAudioUnlockClick}
                  style={{
                    padding: '9px 14px',
                    borderRadius: 999,
                    border: '1px solid #38BDF8',
                    background: '#0F172A',
                    color: '#F8FAFC',
                    fontSize: 14,
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Volume2 size={16} color="#38BDF8" />
                  Press OK / Tap To Enable Audio
                </button>
              )}

              {freshnessLabel && (
                <div
                  data-testid="tv-offline-freshness"
                  role="status"
                  style={{
                    padding: '8px 14px',
                    borderRadius: 10,
                    border: '1px solid #334155',
                    background: '#1E293B',
                    color: '#CBD5E1',
                    fontSize: 14,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 7,
                  }}
                >
                  <WifiOff size={15} color="#38BDF8" />
                  {freshnessLabel}
                </div>
              )}

              {showControls ? (
                <>
                  <button
                    type="button"
                    onClick={() => setVoiceEnabled((v) => !v)}
                    aria-pressed={voiceEnabled}
                    style={{
                      padding: '9px 14px',
                      borderRadius: 10,
                      border: borderCard,
                      background: voiceEnabled ? '#1877F2' : '#1E293B',
                      color: '#FFFFFF',
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    {voiceEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
                    {voiceEnabled ? 'Voice Callouts On' : 'Voice Callouts Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setHighContrast((v) => !v)}
                    aria-pressed={highContrast}
                    style={{
                      padding: '9px 14px',
                      borderRadius: 10,
                      border: borderCard,
                      background: highContrast ? '#38BDF8' : '#1E293B',
                      color: highContrast ? '#000000' : '#FFFFFF',
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Contrast size={16} />
                    High Contrast
                  </button>
                  <button
                    type="button"
                    onClick={loadBoard}
                    aria-label="Refresh Wall Board"
                    style={{
                      padding: '9px 12px',
                      borderRadius: 10,
                      border: borderCard,
                      background: '#1E293B',
                      color: '#CBD5E1',
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <RefreshCw size={15} />
                    Sync
                  </button>
                </>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <span
                    style={{
                      padding: '7px 14px',
                      borderRadius: 999,
                      background: isOffline ? 'rgba(148, 163, 184, 0.16)' : 'rgba(16, 185, 129, 0.16)',
                      border: isOffline ? '1px solid rgba(148, 163, 184, 0.45)' : '1px solid rgba(16, 185, 129, 0.45)',
                      color: isOffline ? '#CBD5E1' : '#34D399',
                      fontSize: 14,
                      fontWeight: 800,
                      letterSpacing: '0.03em',
                    }}
                  >
                    {isOffline ? 'Cached Floor' : 'Live Floor'}
                  </span>
                  {clockLabel && (
                    <div
                      style={{
                        fontSize: isPortrait ? 20 : 28,
                        fontWeight: 900,
                        color: '#F8FAFC',
                        fontVariantNumeric: 'tabular-nums',
                        letterSpacing: '-0.02em',
                      }}
                    >
                      {clockLabel}
                    </div>
                  )}
                </div>
              )}
            </div>
          </header>

          {/* Live High Hand, Progressive Jackpot & Tournament Overlay Ticker */}
          <div style={{ flexShrink: 0 }}>
            <LivePromoTickerBar
              highHandTicker={floor?.high_hand_ticker || summary.high_hand_ticker || null}
              tournaments={tournaments}
              progressiveJackpots={floor?.progressive_jackpots || summary.progressive_jackpots || []}
              highContrast={highContrast}
            />
          </div>

          {lastAnnounced && (
            <div
              role="status"
              aria-live="polite"
              style={{
                padding: '12px 18px',
                borderRadius: 10,
                background: 'rgba(24, 119, 242, 0.2)',
                border: '1px solid #38BDF8',
                color: '#F8FAFC',
                fontSize: 18,
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              Now Calling: {lastAnnounced}
            </div>
          )}

          {/* Main 3-Column 1080p/4K Desktop Grid */}
          <main
            data-testid="tv-desktop-grid"
            style={{
              flex: 1,
              minHeight: 0,
              display: 'grid',
              gridTemplateColumns: isPortrait ? '1fr' : 'minmax(0, 1.35fr) minmax(0, 1.15fr) 310px',
              gap: 18,
              alignItems: isPortrait ? 'start' : 'stretch',
            }}
          >
            {/* Column 1: Active Cash Games */}
            <section
              style={{
                background: bgCard,
                border: borderCard,
                borderRadius: 14,
                padding: 20,
                display: 'flex',
                flexDirection: 'column',
                minHeight: 0,
                overflow: 'hidden',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexShrink: 0 }}>
                <h2 style={{ margin: 0, fontSize: isPortrait ? 19 : 24, fontWeight: 900, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Users size={22} color="#34D399" />
                  Live Cash Tables
                </h2>
                <span style={{ fontSize: isPortrait ? 14 : 17, fontWeight: 800, color: '#34D399' }}>
                  {Number(summary.tables_running || 0)} Running · {Number(summary.open_seats || 0)} Open Seats
                </span>
              </div>
              {loading ? (
                <div style={{ padding: 32, textAlign: 'center', color: '#94A3B8', fontSize: 18 }}>Loading Live Floor...</div>
              ) : gamesSummary.length === 0 ? (
                <div style={{ padding: 28, textAlign: 'center', color: '#94A3B8', fontSize: 17 }}>
                  No Cash Tables Running Right Now. Scan QR To Join An Interest List.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, overflow: 'hidden' }}>
                  {gamesSummary.map((gs) => {
                    const eta = gs.estimated_wait_minutes ?? estimateWaitMinutes(gs.waitlist_count, gs.tables_running);
                    return (
                      <div
                        key={gs.key}
                        style={{
                          padding: '16px 20px',
                          borderRadius: 12,
                          background: highContrast ? '#111111' : '#1E293B',
                          border: highContrast ? '1px solid #94A3B8' : '1px solid #334155',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 14,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: isPortrait ? 19 : 24, fontWeight: 900, color: '#FFFFFF' }}>{gs.label}</div>
                          <div style={{ fontSize: isPortrait ? 13 : 16, color: '#CBD5E1', marginTop: 3 }}>
                            {gs.tables_running > 0 ? `${gs.tables_running} Tables Live` : 'Forming List'}
                            {gs.open_seats > 0 ? ` · ${gs.open_seats} Seats Open` : ''}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: isPortrait ? 17 : 22, fontWeight: 900, color: '#22D3EE' }}>
                            {gs.waitlist_count} Waiting
                          </div>
                          {eta > 0 && (
                            <div style={{ fontSize: isPortrait ? 12 : 14, color: '#94A3B8', fontWeight: 700 }}>
                              Est. {eta}m Wait
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Column 2: Live Waitlists & Active Tournaments */}
            <section style={{ display: 'flex', flexDirection: 'column', gap: 16, minHeight: 0, overflow: 'hidden' }}>
              <div
                style={{
                  background: bgCard,
                  border: borderCard,
                  borderRadius: 14,
                  padding: 20,
                  flex: 1,
                  minHeight: 0,
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <h2 style={{ margin: '0 0 14px', fontSize: isPortrait ? 19 : 24, fontWeight: 900, display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                  <Clock size={22} color="#22D3EE" />
                  Live Waitlists ({Number(summary.total_waiting || 0)})
                </h2>
                {waitlists.length === 0 ? (
                  <div style={{ fontSize: 16, color: '#94A3B8' }}>Zero Wait Right Now - Open Seats Available.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12, overflow: 'hidden' }}>
                    {waitlists.slice(0, 6).map((wl) => (
                      <div key={wl.key} style={{ padding: 14, borderRadius: 10, background: '#1E293B', border: '1px solid #334155' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                          <span style={{ fontSize: 17, fontWeight: 800, color: '#FFFFFF' }}>{wl.label}</span>
                          <span style={{ fontSize: 15, fontWeight: 800, color: '#22D3EE' }}>
                            {wl.count} Waiting{wl.estimated_wait_minutes > 0 ? ` · Est. ${wl.estimated_wait_minutes}m` : ''}
                          </span>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                          {(wl.players || []).slice(0, 8).map((p, idx) => (
                            <span
                              key={p.id || idx}
                              style={{
                                padding: '5px 10px',
                                borderRadius: 6,
                                background: p.status === 'called' ? '#1877F2' : '#0F172A',
                                color: '#F8FAFC',
                                fontSize: 14,
                                fontWeight: 700,
                              }}
                            >
                              {idx + 1}. {p.player_name}
                              {p.status === 'called' ? ' (Called)' : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {tournaments.length > 0 && (
                <div style={{ background: bgCard, border: borderCard, borderRadius: 14, padding: 20, flexShrink: 0 }}>
                  <h2 style={{ margin: '0 0 12px', fontSize: 21, fontWeight: 900, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Trophy size={20} color="#34D399" />
                    Live Tournaments
                  </h2>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {tournaments.slice(0, 4).map((t) => (
                      <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 8, background: '#1E293B' }}>
                        <div>
                          <div style={{ fontSize: 16, fontWeight: 800, color: '#FFFFFF' }}>{t.name}</div>
                          <div style={{ fontSize: 13, color: '#94A3B8' }}>
                            {t.current_level ? `Level ${t.current_level}` : t.status}
                            {t.players_remaining != null ? ` · ${t.players_remaining} Left` : ''}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: 16, fontWeight: 800, color: '#34D399' }}>
                            {t.buyin_amount ? `$${Number(t.buyin_amount).toLocaleString()}` : 'Open'}
                          </div>
                          {Number(t.overlay_amount || 0) > 0 && (
                            <div style={{ fontSize: 13, fontWeight: 800, color: '#22D3EE' }}>
                              ${Number(t.overlay_amount).toLocaleString()} Overlay
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Column 3: Scan To Join QR Acquisition Billboard */}
            <aside
              style={{
                background: bgCard,
                border: borderCard,
                borderRadius: 14,
                padding: 22,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                gap: 16,
              }}
            >
              <div style={{ fontSize: 20, fontWeight: 900, color: '#38BDF8' }}>
                Scan To Join Waitlist
              </div>
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: '#FFFFFF',
                  display: 'inline-block',
                }}
              >
                <svg
                  width="220"
                  height="220"
                  viewBox="0 0 21 21"
                  role="img"
                  aria-label="Scan To Join Waitlist QR Code"
                >
                  <rect width="21" height="21" fill="#FFFFFF" />
                  {qrGrid.map((row, r) =>
                    row.map((on, c) =>
                      on ? <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#0F172A" /> : null
                    )
                  )}
                </svg>
              </div>
              <div style={{ fontSize: 15, color: '#CBD5E1', fontWeight: 600, lineHeight: 1.45 }}>
                Join Any Cash Waitlist, Check In From Your Phone, And Follow {club?.name || 'This Club'} On Smarter.Poker.
              </div>
              <div style={{ fontSize: 12, color: '#94A3B8', wordBreak: 'break-all' }}>
                <code>{`smarter.poker/hub/social-pages/${club?.slug || slug || ''}`}</code>
              </div>
            </aside>
          </main>
        </div>
      </div>
    </>
  );
}

export default function ClubWallTvDisplay() {
  return (
    <TvDisplayErrorBoundary>
      <ClubWallTvDisplayBoard />
    </TvDisplayErrorBoundary>
  );
}
