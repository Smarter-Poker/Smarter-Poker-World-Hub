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
import { Volume2, VolumeX, Bell, BellOff, Contrast, RefreshCw, Users, Clock, Trophy, WifiOff, Megaphone } from 'lucide-react';
import { supabase } from '../../src/lib/supabase';
import { getAccessToken } from '../../src/lib/authUtils';
import { estimateWaitMinutes } from '../../src/lib/social/clubLiveSnapshot.mjs';
import { applyRealtimeFloorDelta } from '../../src/lib/social/realtimeFloorPatch.mjs';
import LivePromoTickerBar from '../../src/components/social/LivePromoTickerBar';
import TvDisplayErrorBoundary from '../../src/components/display/TvDisplayErrorBoundary';
import {
  TV_LOGICAL_WIDTH,
  TV_LOGICAL_HEIGHT,
  parseTvDisplayOptions,
  saveTvDisplaySnapshot,
  loadTvDisplaySnapshot,
  formatTvFreshnessLabel,
} from '../../src/lib/display/tvViewportFit.mjs';
import {
  PROMO_ROTATION_INTERVAL_MS,
  parseTvParityOptions,
  computeTvStageFit,
  resolveAmbientMode,
  buildPromoRotationItems,
  getPromoRotationIndex,
  detectNewHighHandLeader,
  playSoftCasinoChime,
} from '../../src/lib/display/tvDisplayParity.mjs';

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
  const parityOptions = useMemo(
    () => parseTvParityOptions(router.query, router.asPath),
    [router.query, router.asPath]
  );
  const { isPreview, showControls } = tvOptions;

  const [club, setClub] = useState(null);
  const [floor, setFloor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(tvOptions.initialVoice);
  const [chimeEnabled, setChimeEnabled] = useState(parityOptions.initialChime);
  const [highContrast, setHighContrast] = useState(tvOptions.initialHighContrast);
  const [clockLabel, setClockLabel] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [ambientNowMs, setAmbientNowMs] = useState(null);
  const [promoTick, setPromoTick] = useState(0);
  const [lastAnnounced, setLastAnnounced] = useState('');
  const [isOffline, setIsOffline] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [cursorHidden, setCursorHidden] = useState(false);
  const [audioSuspended, setAudioSuspended] = useState(false);
  const [stageFit, setStageFit] = useState(() =>
    computeTvStageFit({
      viewportWidth: TV_LOGICAL_WIDTH,
      viewportHeight: TV_LOGICAL_HEIGHT,
      orientation: parityOptions.orientation,
      overscanPct: parityOptions.overscanPct,
    })
  );

  const stageRef = useRef(null);
  const announcedIdsRef = useRef(new Set());
  const highHandTrackRef = useRef({ initialized: false, signature: null });
  const reconcileRef = useRef(null);
  const audioCtxRef = useRef(null);
  const optionsInitializedRef = useRef(false);

  // Reset high-hand chime tracking when switching slugs so initial load never chimes
  useEffect(() => {
    highHandTrackRef.current = { initialized: false, signature: null };
  }, [slug]);

  // Sync URL query flags (?voice=1, ?chime=1, ?contrast=high) once router is ready
  useEffect(() => {
    if (!router.isReady || optionsInitializedRef.current) return;
    optionsInitializedRef.current = true;
    if (tvOptions.initialVoice) setVoiceEnabled(true);
    if (parityOptions.initialChime) setChimeEnabled(true);
    if (tvOptions.initialHighContrast) setHighContrast(true);
  }, [router.isReady, tvOptions.initialVoice, parityOptions.initialChime, tvOptions.initialHighContrast]);

  // Real-time adaptive TV stage measurement (landscape 1920x1080, portrait 1080x1920, overscan inset)
  useIsomorphicLayoutEffect(() => {
    if (typeof window === 'undefined') return undefined;

    setAmbientNowMs((prev) => (prev === null ? Date.now() : prev));

    const measure = () => {
      const vw = Math.round(window.visualViewport?.width || window.innerWidth || document.documentElement?.clientWidth || TV_LOGICAL_WIDTH);
      const vh = Math.round(window.visualViewport?.height || window.innerHeight || document.documentElement?.clientHeight || TV_LOGICAL_HEIGHT);
      const next = computeTvStageFit({
        viewportWidth: vw,
        viewportHeight: vh,
        orientation: parityOptions.orientation,
        overscanPct: parityOptions.overscanPct,
      });
      setStageFit((prev) => (
        prev.mode === next.mode &&
        prev.orientation === next.orientation &&
        prev.scale === next.scale &&
        prev.canvasWidth === next.canvasWidth &&
        prev.canvasHeight === next.canvasHeight &&
        prev.overscanPct === next.overscanPct &&
        prev.offsetX === next.offsetX &&
        prev.offsetY === next.offsetY &&
        prev.transform === next.transform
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
  }, [parityOptions.orientation, parityOptions.overscanPct]);

  const resolvedAmbient = useMemo(() => {
    if (parityOptions.ambient === 'auto' && ambientNowMs === null) {
      return resolveAmbientMode('off');
    }
    return resolveAmbientMode(parityOptions.ambient, ambientNowMs ?? nowMs, floor?.timezone || null);
  }, [parityOptions.ambient, ambientNowMs, nowMs, floor?.timezone]);

  const activeBgMain = highContrast ? '#000000' : resolvedAmbient.palette.bgMain;

  // Lock TV viewport scroll/overscroll/selection on direct non-preview wall TV launches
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
    body.style.backgroundColor = activeBgMain;

    return () => {
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
      body.style.backgroundColor = prevBodyBg;
    };
  }, [isPreview, stageFit.mode, activeBgMain]);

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
    if (!voiceEnabled && !chimeEnabled) {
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
  }, [voiceEnabled, chimeEnabled, ensureAudioContext]);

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

  // Clock, ambient auto-transition, and freshness ticker
  useEffect(() => {
    const updateClock = () => {
      const now = Date.now();
      setNowMs(now);
      setAmbientNowMs(now);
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

  // Opt-in soft casino chime when a genuinely new high hand arrives (never on initial page load)
  useEffect(() => {
    if (!floor) return;
    const outcome = detectNewHighHandLeader({
      initialized: highHandTrackRef.current.initialized,
      previousSignature: highHandTrackRef.current.signature,
      nextFloor: floor,
    });
    highHandTrackRef.current = {
      initialized: outcome.initialized,
      signature: outcome.nextSignature,
    };
    if (outcome.shouldChime && chimeEnabled) {
      const ctx = ensureAudioContext();
      const played = playSoftCasinoChime(ctx);
      if (!played.played && played.reason === 'suspended') {
        setAudioSuspended(true);
      }
    }
  }, [floor, chimeEnabled, ensureAudioContext]);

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
            upcoming_tournaments: json.upcoming_tournaments || [],
            promotions: json.promotions || [],
            announcements: json.announcements || [],
            venue_news: json.venue_news || [],
            daily_schedule: json.daily_schedule || [],
            timezone: json.timezone || json.page?.timezone || null,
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
            upcoming_tournaments: d.upcoming_tournaments || [],
            promotions: d.promotions || [],
            announcements: d.announcements || [],
            venue_news: d.venue_news || [],
            daily_schedule: d.daily_schedule || [],
            timezone: v.timezone || (Array.isArray(d.daily_schedule) && d.daily_schedule[0]?.timezone) || null,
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

  // Sponsor / Room Promo Rotation Strip items (gracefully hidden when empty)
  const promoItems = useMemo(() => buildPromoRotationItems(floor, nowMs), [floor, nowMs]);
  useEffect(() => {
    if (promoItems.length <= 1) {
      setPromoTick(0);
      return undefined;
    }
    const id = setInterval(() => {
      setPromoTick((t) => t + 1);
    }, PROMO_ROTATION_INTERVAL_MS);
    return () => clearInterval(id);
  }, [promoItems.length]);

  const activePromoIndex = getPromoRotationIndex(promoItems.length, promoTick);
  const activePromo = activePromoIndex >= 0 ? promoItems[activePromoIndex] : null;

  const ambientPalette = resolvedAmbient.palette;
  const bgMain = activeBgMain;
  const bgCard = highContrast ? '#0A0A0A' : ambientPalette.bgCard;
  const bgSubcard = highContrast ? '#111111' : ambientPalette.bgSubcard;
  const borderCard = highContrast ? '2px solid #FFFFFF' : ambientPalette.borderCard;
  const borderSubcard = highContrast ? '1px solid #94A3B8' : ambientPalette.borderSubcard;
  const textPrimary = highContrast ? '#FFFFFF' : ambientPalette.textPrimary;
  const textBody = highContrast ? '#FFFFFF' : ambientPalette.textBody;
  const textSecondary = highContrast ? '#E2E8F0' : ambientPalette.textSecondary;
  const textMuted = highContrast ? '#CBD5E1' : ambientPalette.textMuted;
  const qrSurface = highContrast ? '#FFFFFF' : ambientPalette.qrSurface;
  const canvasFilter = highContrast ? 'none' : ambientPalette.canvasFilter;
  const promoBg = highContrast ? '#0A0A0A' : ambientPalette.promoBg;

  const isPhonePortrait = stageFit.mode === 'portrait';
  const isPortraitWall = stageFit.isPortraitWall;
  const hasStageTransform = Boolean(stageFit.transform);
  const freshnessLabel = isOffline
    ? formatTvFreshnessLabel(lastSyncedAt, nowMs, { offline: true })
    : '';

  const outerStageStyle = isPhonePortrait
    ? {
        minHeight: '100vh',
        width: '100%',
        overflowX: 'hidden',
        background: bgMain,
        color: textBody,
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
        color: textBody,
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
        boxSizing: 'border-box',
      };

  const innerCanvasStyle = isPhonePortrait
    ? {
        width: '100%',
        padding: `${16 + stageFit.insetY}px ${14 + stageFit.insetX}px`,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        filter: canvasFilter,
      }
    : hasStageTransform
      ? {
          width: `${stageFit.canvasWidth}px`,
          height: `${stageFit.canvasHeight}px`,
          transform: stageFit.transform,
          transformOrigin: 'top left',
          padding: isPortraitWall ? '24px 24px' : '22px 26px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: isPortraitWall ? 18 : 16,
          overflow: 'hidden',
          filter: canvasFilter,
        }
      : {
          width: '100%',
          height: '100%',
          padding: isPortraitWall ? '24px 24px' : '22px 26px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: isPortraitWall ? 18 : 16,
          overflow: 'hidden',
          filter: canvasFilter,
        };

  const promoBadgeStyle = (accent) => {
    if (accent === 'emerald') {
      return {
        background: 'rgba(244, 248, 255, 0.18)',
        border: '1px solid rgba(245, 249, 255, 0.45)',
        color: '#F5F9FF',
      };
    }
    if (accent === 'cyan') {
      return {
        background: 'rgba(34, 211, 238, 0.16)',
        border: '1px solid rgba(34, 211, 238, 0.45)',
        color: '#22D3EE',
      };
    }
    return {
      background: 'rgba(56, 189, 248, 0.16)',
      border: '1px solid rgba(56, 189, 248, 0.45)',
      color: '#38BDF8',
    };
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
        data-tv-orientation={stageFit.orientation}
        data-tv-overscan={String(stageFit.overscanPct)}
        data-tv-ambient={resolvedAmbient.mode}
        data-tv-chime={chimeEnabled ? 'on' : 'off'}
        onClick={handleStageTap}
        style={outerStageStyle}
      >
        <div data-testid="tv-stage-inner-canvas" style={innerCanvasStyle}>
          {/* Top Broadcast Bar */}
          <header
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: isPhonePortrait ? 'wrap' : 'nowrap',
              gap: 16,
              padding: isPhonePortrait ? '14px 16px' : '16px 24px',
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
                  background: isOffline ? '#94A3B8' : '#5CC8FB',
                  boxShadow: isOffline ? 'none' : '0 0 12px rgba(92, 200, 251, 0.85)',
                  flexShrink: 0,
                }}
              />
              <div style={{ minWidth: 0 }}>
                <h1
                  style={{
                    margin: 0,
                    fontSize: isPhonePortrait ? 24 : 34,
                    fontWeight: 900,
                    letterSpacing: '-0.02em',
                    color: textPrimary,
                    lineHeight: 1.15,
                  }}
                >
                  {club?.name || 'Live Poker Floor'}
                </h1>
                <div style={{ fontSize: isPhonePortrait ? 13 : 16, color: textMuted, fontWeight: 600, marginTop: 2 }}>
                  {[club?.city, club?.state].filter(Boolean).join(', ') || 'Smarter.Poker Live Floor Display'}
                  {clockLabel && showControls ? ` · ${clockLabel}` : ''}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
              {(voiceEnabled || (chimeEnabled && showControls)) && audioSuspended && (
                <button
                  type="button"
                  data-testid="tv-audio-unlock-pill"
                  onClick={handleAudioUnlockClick}
                  style={{
                    padding: '9px 14px',
                    borderRadius: 999,
                    border: '1px solid #38BDF8',
                    background: bgCard,
                    color: textBody,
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
                    border: borderSubcard,
                    background: bgSubcard,
                    color: textSecondary,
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
                      background: voiceEnabled ? '#1877F2' : bgSubcard,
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
                    data-testid="tv-chime-toggle"
                    onClick={() => setChimeEnabled((v) => !v)}
                    aria-pressed={chimeEnabled}
                    style={{
                      padding: '9px 14px',
                      borderRadius: 10,
                      border: borderCard,
                      background: chimeEnabled ? '#0369A1' : bgSubcard,
                      color: '#FFFFFF',
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    {chimeEnabled ? <Bell size={16} /> : <BellOff size={16} />}
                    {chimeEnabled ? 'High-Hand Chime On' : 'High-Hand Chime Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setHighContrast((v) => !v)}
                    aria-pressed={highContrast}
                    style={{
                      padding: '9px 14px',
                      borderRadius: 10,
                      border: borderCard,
                      background: highContrast ? '#38BDF8' : bgSubcard,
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
                      background: bgSubcard,
                      color: textSecondary,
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
                      background: isOffline ? 'rgba(148, 163, 184, 0.16)' : 'rgba(244, 248, 255, 0.16)',
                      border: isOffline ? '1px solid rgba(148, 163, 184, 0.45)' : '1px solid rgba(244, 248, 255, 0.45)',
                      color: isOffline ? textSecondary : '#5CC8FB',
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
                        fontSize: isPhonePortrait ? 20 : 28,
                        fontWeight: 900,
                        color: textPrimary,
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
                color: textPrimary,
                fontSize: 18,
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              Now Calling: {lastAnnounced}
            </div>
          )}

          {/* Main Wall TV Desktop Grid: 3-Column Landscape (1920x1080) or Stacked Desktop Portrait (1080x1920) */}
          <main
            data-testid="tv-desktop-grid"
            data-tv-layout={isPortraitWall ? 'portrait-wall' : isPhonePortrait ? 'phone-stack' : 'landscape-3col'}
            style={{
              flex: 1,
              minHeight: 0,
              display: 'grid',
              gridTemplateColumns:
                isPortraitWall || isPhonePortrait
                  ? '1fr'
                  : 'minmax(0, 1.35fr) minmax(0, 1.15fr) 310px',
              gridTemplateRows: isPortraitWall
                ? 'minmax(0, 1.05fr) minmax(0, 1.15fr) auto'
                : undefined,
              gap: 18,
              alignItems: isPhonePortrait ? 'start' : 'stretch',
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
                <h2 style={{ margin: 0, fontSize: isPhonePortrait ? 19 : 24, fontWeight: 900, color: textPrimary, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Users size={22} color="#5CC8FB" />
                  Live Cash Tables
                </h2>
                <span style={{ fontSize: isPhonePortrait ? 14 : 17, fontWeight: 800, color: '#5CC8FB' }}>
                  {Number(summary.tables_running || 0)} Running · {Number(summary.open_seats || 0)} Open Seats
                </span>
              </div>
              {loading ? (
                <div style={{ padding: 32, textAlign: 'center', color: textMuted, fontSize: 18 }}>Loading Live Floor...</div>
              ) : gamesSummary.length === 0 ? (
                <div style={{ padding: 28, textAlign: 'center', color: textMuted, fontSize: 17 }}>
                  No Cash Tables Running Right Now. Scan QR To Join An Interest List.
                </div>
              ) : (
                <div
                  style={{
                    display: isPortraitWall ? 'grid' : 'flex',
                    flexDirection: isPortraitWall ? undefined : 'column',
                    gridTemplateColumns: isPortraitWall
                      ? gamesSummary.length > 1
                        ? 'repeat(2, minmax(0, 1fr))'
                        : '1fr'
                      : undefined,
                    gap: 12,
                    overflow: 'hidden',
                  }}
                >
                  {gamesSummary.map((gs) => {
                    const eta = gs.estimated_wait_minutes ?? estimateWaitMinutes(gs.waitlist_count, gs.tables_running);
                    return (
                      <div
                        key={gs.key}
                        style={{
                          padding: '16px 20px',
                          borderRadius: 12,
                          background: bgSubcard,
                          border: borderSubcard,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 14,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: isPhonePortrait ? 19 : 24, fontWeight: 900, color: textPrimary }}>{gs.label}</div>
                          <div style={{ fontSize: isPhonePortrait ? 13 : 16, color: textSecondary, marginTop: 3 }}>
                            {gs.tables_running > 0 ? `${gs.tables_running} Tables Live` : 'Forming List'}
                            {gs.open_seats > 0 ? ` · ${gs.open_seats} Seats Open` : ''}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: isPhonePortrait ? 17 : 22, fontWeight: 900, color: '#22D3EE' }}>
                            {gs.waitlist_count} Waiting
                          </div>
                          {eta > 0 && (
                            <div style={{ fontSize: isPhonePortrait ? 12 : 14, color: textMuted, fontWeight: 700 }}>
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
                <h2 style={{ margin: '0 0 14px', fontSize: isPhonePortrait ? 19 : 24, fontWeight: 900, color: textPrimary, display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                  <Clock size={22} color="#22D3EE" />
                  Live Waitlists ({Number(summary.total_waiting || 0)})
                </h2>
                {waitlists.length === 0 ? (
                  <div style={{ fontSize: 16, color: textMuted }}>Zero Wait Right Now - Open Seats Available.</div>
                ) : (
                  <div
                    style={{
                      display: isPortraitWall ? 'grid' : 'flex',
                      flexDirection: isPortraitWall ? undefined : 'column',
                      gridTemplateColumns: isPortraitWall
                        ? waitlists.length > 1
                          ? 'repeat(2, minmax(0, 1fr))'
                          : '1fr'
                        : undefined,
                      gap: 12,
                      overflow: 'hidden',
                    }}
                  >
                    {waitlists.slice(0, 6).map((wl) => (
                      <div key={wl.key} style={{ padding: 14, borderRadius: 10, background: bgSubcard, border: borderSubcard }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                          <span style={{ fontSize: 17, fontWeight: 800, color: textPrimary }}>{wl.label}</span>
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
                                background: p.status === 'called' ? '#1877F2' : bgCard,
                                color: textBody,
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
                  <h2 style={{ margin: '0 0 12px', fontSize: 21, fontWeight: 900, color: textPrimary, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Trophy size={20} color="#5CC8FB" />
                    Live Tournaments
                  </h2>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {tournaments.slice(0, 4).map((t) => (
                      <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 8, background: bgSubcard }}>
                        <div>
                          <div style={{ fontSize: 16, fontWeight: 800, color: textPrimary }}>{t.name}</div>
                          <div style={{ fontSize: 13, color: textMuted }}>
                            {t.current_level ? `Level ${t.current_level}` : t.status}
                            {t.players_remaining != null ? ` · ${t.players_remaining} Left` : ''}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: 16, fontWeight: 800, color: '#5CC8FB' }}>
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
                padding: isPortraitWall ? '18px 26px' : 22,
                display: 'flex',
                flexDirection: isPortraitWall ? 'row' : 'column',
                alignItems: 'center',
                justifyContent: isPortraitWall ? 'space-between' : 'center',
                textAlign: isPortraitWall ? 'left' : 'center',
                gap: isPortraitWall ? 24 : 16,
              }}
            >
              {isPortraitWall ? (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 24, fontWeight: 900, color: '#38BDF8' }}>
                      Scan To Join Waitlist
                    </div>
                    <div style={{ fontSize: 17, color: textSecondary, fontWeight: 600, lineHeight: 1.45 }}>
                      Join Any Cash Waitlist, Check In From Your Phone, And Follow {club?.name || 'This Club'} On Smarter.Poker.
                    </div>
                    <div style={{ fontSize: 14, color: textMuted, wordBreak: 'break-all' }}>
                      <code>{`smarter.poker/hub/social-pages/${club?.slug || slug || ''}`}</code>
                    </div>
                  </div>
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      background: qrSurface,
                      display: 'inline-block',
                      flexShrink: 0,
                    }}
                  >
                    <svg
                      width="172"
                      height="172"
                      viewBox="0 0 21 21"
                      role="img"
                      aria-label="Scan To Join Waitlist QR Code"
                    >
                      <rect width="21" height="21" fill={qrSurface} />
                      {qrGrid.map((row, r) =>
                        row.map((on, c) =>
                          on ? <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#0F172A" /> : null
                        )
                      )}
                    </svg>
                  </div>
                </>
              ) : (
                <>
                  <div style={{ fontSize: 20, fontWeight: 900, color: '#38BDF8' }}>
                    Scan To Join Waitlist
                  </div>
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      background: qrSurface,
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
                      <rect width="21" height="21" fill={qrSurface} />
                      {qrGrid.map((row, r) =>
                        row.map((on, c) =>
                          on ? <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#0F172A" /> : null
                        )
                      )}
                    </svg>
                  </div>
                  <div style={{ fontSize: 15, color: textSecondary, fontWeight: 600, lineHeight: 1.45 }}>
                    Join Any Cash Waitlist, Check In From Your Phone, And Follow {club?.name || 'This Club'} On Smarter.Poker.
                  </div>
                  <div style={{ fontSize: 12, color: textMuted, wordBreak: 'break-all' }}>
                    <code>{`smarter.poker/hub/social-pages/${club?.slug || slug || ''}`}</code>
                  </div>
                </>
              )}
            </aside>
          </main>

          {/* Sponsor / Room Promo Rotation Strip (12s interval, fixed height, zero layout shift, hidden when empty) */}
          {activePromo && (
            <div
              data-testid="tv-promo-rotation-strip"
              data-promo-count={String(promoItems.length)}
              data-promo-index={String(activePromoIndex)}
              role="status"
              aria-live="polite"
              style={{
                height: isPhonePortrait ? 52 : 56,
                flexShrink: 0,
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                padding: isPhonePortrait ? '0 14px' : '0 22px',
                borderRadius: 12,
                background: promoBg,
                border: borderCard,
                boxSizing: 'border-box',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                <span
                  style={{
                    ...promoBadgeStyle(activePromo.accent),
                    padding: '4px 10px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 800,
                    letterSpacing: '0.04em',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    flexShrink: 0,
                  }}
                >
                  <Megaphone size={13} />
                  {activePromo.badge}
                </span>
                <span
                  style={{
                    fontSize: isPhonePortrait ? 15 : 18,
                    fontWeight: 800,
                    color: textPrimary,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    flexShrink: 0,
                    maxWidth: '46%',
                  }}
                >
                  {activePromo.title}
                </span>
                {activePromo.detail && (
                  <span
                    style={{
                      fontSize: isPhonePortrait ? 13 : 16,
                      fontWeight: 600,
                      color: textSecondary,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      minWidth: 0,
                      flex: 1,
                    }}
                  >
                    {activePromo.detail}
                  </span>
                )}
              </div>

              {promoItems.length > 1 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    {promoItems.slice(0, 8).map((item, idx) => (
                      <span
                        key={item.id || idx}
                        style={{
                          width: idx === activePromoIndex % Math.min(promoItems.length, 8) ? 18 : 6,
                          height: 6,
                          borderRadius: 999,
                          background: idx === activePromoIndex % Math.min(promoItems.length, 8) ? '#38BDF8' : '#334155',
                          transition: 'width 200ms ease',
                        }}
                      />
                    ))}
                  </div>
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 800,
                      color: textMuted,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {activePromoIndex + 1} / {promoItems.length}
                  </span>
                </div>
              )}
            </div>
          )}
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
