/**
 * ═══════════════════════════════════════════════════════════════════════════
 * UNIVERSAL HEADER COMPONENT - Hub-Style Dark Theme
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * CRITICAL: This is the GLOBAL STANDARD header for ALL smarter.poker pages.
 * DO NOT MODIFY without running /social-feed-protection workflow.
 *
 * Features:
 * - Dark background with neon blue accents
 * - "Smarter.Poker" in white text
 * - Diamond wallet with + (REAL balance from user_diamond_balance)
 * - Profile picture (uploaded photo by default; Arena avatar only by opt-in)
 * - VIP card entitlement state without selector boxes
 * - Return to Hub button (for major pages) or Back button (for nested pages)
 */

import React, { Fragment, createContext, useContext, useId, useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';

import { createPortal } from 'react-dom';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { supabase } from '../../lib/supabase';

import { useLiveHelp, LiveHelpPanel } from '../../world/components/Geeves';

import { usePageOverlayStore } from '../../stores/pageOverlayStore';

// ── PERF: Lazy-load DiamondWalletModal only when opened (saves ~95KB from initial bundle) ──
const DiamondWalletModal = dynamic(() => import('../store/DiamondWalletModal'), {
  ssr: false,
  loading: () => null, // No visible flash - modal has its own skeleton
});
const HamburgerMenu = dynamic(() => import('./HamburgerMenu'), {
  ssr: false,
  loading: () => null,
});
import { useAvatar } from '../../contexts/AvatarContext';
import { useUnreadCount } from '../../hooks/useUnreadCount';
import { useDiamondBalance } from '../../hooks/useDiamondBalance';
import useCurrentUser from '../../hooks/useCurrentUser';
import { useActiveIdentity } from '../../contexts/ActiveIdentityContext';
import { eventBus, EventType } from '../../engine/EventBus';
import { listenBroadcast } from '../../lib/broadcastSync';
import { getHeaderStats } from '../../lib/headerStats';
import { resolveWorldMenu } from '../../config/worldMenuNavigation';
import { resolveActiveVip, resolveHeaderPortrait } from '../../lib/headerPortrait';
import { OWNER_PROFILE_RPC } from '../../lib/ownProfile';

// Dark theme colors matching hub
const C = {
  bg: '#000000',
  border: 'rgba(0, 136, 255, 0.2)',
  cyan: '#00f5ff',
  blue: '#0088ff',
  gold: '#ffd700',
  white: '#ffffff',
  textSec: 'rgba(255,255,255,0.6)',
};

/**
 * @param {Object} props
 * @param {Function} [props.onMenuClick]
 * @param {Function} [props.onBackClick]
 * @param {Array} [props.commandMenuItems]
 * @param {Array} [props.commandMenuBottomLinks]
 * @param {boolean} [props.commandMenuShowProfile]
 * @param {React.ReactNode} [props.commandMenuProfileExtras]
 * @param {Array} [props.commandMenuShortcuts]
 */
// ── Header data cache freshness window ────────────────────────────────────
// The header is rendered per-page (it is NOT mounted in _app), so it remounts on
// EVERY route change. Without this guard each navigation fired a
// /api/user/get-header-stats read - up to ~8 DB round-trips - purely to re-derive
// data already sitting in localStorage. Inside this window we trust the cache.
const HEADER_CACHE_FRESH_MS = 60 * 1000;

// ── Module-level singleflight fetch deduplication (~10s TTL) ──────────────
// Collapses duplicate bootstrap reads across concurrent header mounts and
// hydrations (ensure-profile, vip/check-status, get-header-stats,
// get-conversations) keyed by authenticated user identity.
const HEADER_SINGLEFLIGHT_TTL_MS = 10_000;
export const HEADER_DEFAULT_AVATAR = '/images/global-header/header-default-avatar-192.62d36efb33.png';

const HEADER_SINGLEFLIGHT_PATHS = new Set([
  '/api/auth/ensure-profile',
  '/api/vip/check-status',
  '/api/user/get-header-stats',
  '/api/messenger/get-conversations',
]);
const HEADER_SINGLEFLIGHT_SYMBOL = Symbol.for('smarterPoker.headerFetchSingleflight');
const headerSingleflightInflight = new Map();
const headerSingleflightCache = new Map();
let headerSingleflightLastUserId = null;

function readSingleflightUserId() {
  if (typeof window === 'undefined') return 'anon';
  try {
    const explicit = localStorage.getItem('smarter-poker-auth');
    if (explicit) {
      const uid = JSON.parse(explicit)?.user?.id;
      if (uid) return String(uid);
    }
    const sbKey = Object.keys(localStorage || {}).find(
      (k) => k.startsWith('sb-') && k.endsWith('-auth-token')
    );
    if (sbKey) {
      const uid = JSON.parse(localStorage.getItem(sbKey) || '{}')?.user?.id;
      if (uid) return String(uid);
    }
  } catch (_) {}
  return 'anon';
}

function extractSingleflightPath(input) {
  try {
    const rawUrl = typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : typeof input?.url === 'string'
          ? input.url
          : '';
    if (!rawUrl) return null;
    const baseOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://smarter.poker';
    const parsed = new URL(rawUrl, baseOrigin);
    if (typeof window !== 'undefined' && parsed.origin !== window.location.origin) return null;
    return HEADER_SINGLEFLIGHT_PATHS.has(parsed.pathname) ? parsed.pathname : null;
  } catch (_) {
    return null;
  }
}

function buildSingleflightKey(pathname, input, init, userId) {
  const method = String(
    init?.method || (typeof input === 'object' && input?.method) || 'GET'
  ).toUpperCase();
  // ensure-profile payloads represent the same user's bootstrap profile sync;
  // key by user + method + path so slight metadata key-order differences still coalesce.
  const bodyPart = pathname === '/api/auth/ensure-profile'
    ? ''
    : typeof init?.body === 'string'
      ? init.body
      : '';
  return `${userId}::${method}::${pathname}::${bodyPart}`;
}

function clearHeaderSingleflightPath(pathname) {
  const marker = `::${pathname}::`;
  for (const key of headerSingleflightCache.keys()) {
    if (key.includes(marker)) headerSingleflightCache.delete(key);
  }
  for (const key of headerSingleflightInflight.keys()) {
    if (key.includes(marker)) headerSingleflightInflight.delete(key);
  }
}

function installHeaderFetchSingleflight() {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  if (window.fetch[HEADER_SINGLEFLIGHT_SYMBOL]) return;

  const nativeFetch = window.fetch.bind(window);
  const wrappedFetch = function headerSingleflightFetch(input, init) {
    const pathname = extractSingleflightPath(input);
    if (!pathname) return nativeFetch(input, init);

    const userId = readSingleflightUserId();
    if (headerSingleflightLastUserId !== null && headerSingleflightLastUserId !== userId) {
      headerSingleflightInflight.clear();
      headerSingleflightCache.clear();
    }
    headerSingleflightLastUserId = userId;

    const key = buildSingleflightKey(pathname, input, init, userId);
    const now = Date.now();
    const cachedEntry = headerSingleflightCache.get(key);
    if (cachedEntry && now - cachedEntry.ts < HEADER_SINGLEFLIGHT_TTL_MS) {
      return Promise.resolve(cachedEntry.response.clone());
    }
    if (cachedEntry) {
      headerSingleflightCache.delete(key);
    }

    const existingInflight = headerSingleflightInflight.get(key);
    if (existingInflight) {
      return existingInflight.then((res) => res.clone());
    }

    const sharedInit = init && typeof init === 'object' && 'signal' in init
      ? (() => {
          const { signal: _ignoredSignal, ...rest } = init;
          return rest;
        })()
      : init;

    const promise = nativeFetch(input, sharedInit)
      .then((res) => {
        headerSingleflightInflight.delete(key);
        if (res && res.ok) {
          headerSingleflightCache.set(key, {
            ts: Date.now(),
            response: res.clone(),
          });
        }
        return res;
      })
      .catch((err) => {
        headerSingleflightInflight.delete(key);
        throw err;
      });

    headerSingleflightInflight.set(key, promise);
    return promise.then((res) => res.clone());
  };

  wrappedFetch[HEADER_SINGLEFLIGHT_SYMBOL] = true;
  window.fetch = wrappedFetch;
}

installHeaderFetchSingleflight();

// The overlay's page->url->title table moved to src/stores/pageOverlayStore.js
// on 2026-09-02, along with the open flag itself. Dan: "IT SHOULD CREATE A
// 'FULL SCREEN POP UP' SO YOU STAY ON THE PAGE YOU WERE ON... INSIDE THE WORLD
// HUB, CLUB ARENA AND CLUB COMMANDER PAGES." This header is rendered per-page
// and Commander never mounts it, so an overlay owned here could only ever be
// opened by this header's own buttons - which is why the bottom nav, the
// hamburger and Commander all still navigated. One store, one overlay mounted
// in _app (GlobalPageOverlay), every door the same.

// useLayoutEffect warns when it runs during SSR, so fall back to useEffect on the
// server. On the client this flushes BEFORE the browser paints, which means the
// isMounted gate below never shows the un-hydrated (avatar-less) frame to the user.
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * THE GLOBAL HEADER IS RENDERED ONCE, OUTSIDE EVERY PAGE WRAPPER (2026-11-28)
 *
 * UniversalHeader is rendered per page, inside whatever wrappers the page
 * owns. The fixed header has to paint above all of them, and a page wrapper
 * with a transform, a filter or a z-index (the Training route shell is
 * isolated, the Video Library header area sits at z 40) would capture it. It
 * used to escape with a portal into document.body once the component
 * mounted. The server HTML could not contain a portal, so the header was
 * rendered in place first and then destroyed and rebuilt in <body> after
 * hydration: 1.2 to 2.1 s into a phone load the artwork was painted a second
 * time and became the page's last LCP element, and the rebuilt <img> fetched
 * the 296 KB PNG fallback because React set its src before it was inside its
 * <picture>.
 *
 * Now _app renders <GlobalHeaderSlot /> as the last child of the React root
 * (#__next), after the font-variable wrapper and every page shell, so its
 * only ancestors are #__next, <body> and <html>, exactly as the portal had.
 * Each UniversalHeader hands its <header> element to the slot instead of
 * rendering it:
 *
 *   - server and hydration: the page renders before the slot (it comes
 *     earlier in the tree), so the header offers its element during render
 *     and the slot renders it in the same pass. The server HTML has the
 *     header at its final place and hydration adopts it; nothing is rebuilt.
 *   - after mount: every header render publishes its element from a layout
 *     effect, and the slot re-renders before paint. A route change replaces
 *     the element in the same position, so the header DOM is updated, not
 *     rebuilt, across navigations as well.
 *
 * Paint order matches the portal: the header is the last thing in #__next,
 * #__next is not a stacking context (src/index.css gives it position
 * relative and no z-index), and while the command menu is open its ancestor
 * rule lifts #__next and the drawer's own wrappers above the header's 10050.
 * Pinned by __tests__/the-global-header-is-rendered-once.law.test.mjs and
 * measured by e2e/mobile-budget.spec.ts (no header removed after parse).
 *
 * Outside the slot's provider (an isolated render) the header keeps the old
 * behaviour so it still escapes page stacking contexts.
 */
export const GlobalHeaderSlotContext = createContext(null);

export function createGlobalHeaderStore() {
  const entries = new Map();
  const confirmed = new Set();
  const listeners = new Set();
  let mounted = false;
  const emit = () => {
    for (const listener of listeners) listener();
  };
  return {
    // Render phase, only until the slot has mounted (the server render and
    // the hydration pass), so the slot can render the element in that pass.
    offer(id, element) {
      if (!mounted) entries.set(id, element);
    },
    publish(id, element) {
      entries.set(id, element);
      confirmed.add(id);
      if (mounted) emit();
    },
    release(id) {
      entries.delete(id);
      confirmed.delete(id);
      if (mounted) emit();
    },
    // Runs in the slot's layout effect, after every header in the same commit
    // has published. A header that rendered but never committed (a page that
    // threw into its error boundary) is dropped here.
    mount() {
      mounted = true;
      for (const id of Array.from(entries.keys())) {
        if (!confirmed.has(id)) entries.delete(id);
      }
    },
    snapshot() {
      return Array.from(entries.values());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const sameHeaders = (a, b) => a.length === b.length && a.every((element, index) => element === b[index]);

export function GlobalHeaderSlot({ store }) {
  const [headers, setHeaders] = useState(() => store.snapshot());
  useIsomorphicLayoutEffect(() => {
    const sync = () => setHeaders((previous) => {
      const next = store.snapshot();
      return sameHeaders(previous, next) ? previous : next;
    });
    const unsubscribe = store.subscribe(sync);
    store.mount();
    sync();
    return unsubscribe;
  }, [store]);
  // Positional keys: the next route's header reuses the same DOM.
  return headers.map((header, index) => <Fragment key={index}>{header}</Fragment>);
}

/**
 * Called by UniversalHeader with its <header> element. Returns what the
 * component renders in place: nothing when the slot renders the header.
 */
export function useGlobalHeaderSlot(header, isMounted) {
  const store = useContext(GlobalHeaderSlotContext);
  const id = useId();
  if (store) store.offer(id, header);
  useIsomorphicLayoutEffect(() => {
    if (store) store.publish(id, header);
  });
  useIsomorphicLayoutEffect(() => () => {
    if (store) store.release(id);
  }, [store, id]);
  if (store) return null;
  return isMounted ? createPortal(header, document.body) : header;
}


export default function UniversalHeader({
  onMenuClick, // Callback for hamburger menu click
  onBackClick, // Override for back navigation
  commandMenuOpen,
  onCommandMenuOpenChange,
  commandMenuItems = [],
  commandMenuBottomLinks = [],
  commandMenuShowProfile = true,
  commandMenuProfileExtras = null,
  commandMenuShortcuts = null,
}) {
  const router = useRouter();
  const [fallbackMenuOpen, setFallbackMenuOpen] = useState(false);
  const resolvedHeaderWorld = useMemo(
    () => resolveWorldMenu(router?.asPath || router?.pathname || ''),
    [router?.asPath, router?.pathname]
  );
  // Social still carries a legacy feed sidebar, so its approved header owns
  // the canonical drawer directly. Other worlds keep their page-owned
  // handlers so contextual actions such as search and tutorials stay wired.
  const ownsCanonicalMenu = resolvedHeaderWorld?.id === 'social-media';
  const isCommandMenuControlled = typeof commandMenuOpen === 'boolean';
  const resolvedCommandMenuOpen = isCommandMenuControlled
    ? commandMenuOpen
    : fallbackMenuOpen;
  const commandMenuId = `sp-world-command-menu-${resolvedHeaderWorld?.id || 'global'}`;
  const [observedCommandMenuOpen, setObservedCommandMenuOpen] = useState(false);
  const setCommandMenuOpen = (nextOpen) => {
    if (!isCommandMenuControlled) setFallbackMenuOpen(nextOpen);
    onCommandMenuOpenChange?.(nextOpen);
  };

  // A fallback trigger can be tapped during a slow page-header hydration. If
  // this approved owner arrives while that fallback drawer is open, accept a
  // one-shot handoff so the user's tap is not lost when the fallback unmounts.
  useIsomorphicLayoutEffect(() => {
    const acceptMenuHandoff = (event) => {
      if (event.detail?.id !== resolvedHeaderWorld?.id) return;
      if (onMenuClick && !ownsCanonicalMenu) onMenuClick();
      else setCommandMenuOpen(true);
    };
    window.addEventListener('sp:open-approved-world-menu', acceptMenuHandoff);
    return () => window.removeEventListener('sp:open-approved-world-menu', acceptMenuHandoff);
  }, [resolvedHeaderWorld?.id, onMenuClick, ownsCanonicalMenu, isCommandMenuControlled, onCommandMenuOpenChange]);

  useIsomorphicLayoutEffect(() => {
    window.dispatchEvent(new CustomEvent('sp:approved-world-menu-owner', {
      detail: { id: resolvedHeaderWorld?.id || null },
    }));
  }, [resolvedHeaderWorld?.id]);

  useEffect(() => {
    const syncCommandMenuState = (event) => {
      if (event.detail?.id === commandMenuId) {
        setObservedCommandMenuOpen(Boolean(event.detail.open));
      }
    };
    window.addEventListener('sp:world-command-menu-state', syncCommandMenuState);
    return () => window.removeEventListener('sp:world-command-menu-state', syncCommandMenuState);
  }, [commandMenuId]);

  // 🛡️ INSTANT UI: Single-parse helper with 24h cache TTL
  // Parses localStorage once and returns the cached header object (or null if expired/missing).
  // This prevents double JSON.parse and ensures stale data (>24h) is discarded.
  // PERF (header-audit follow-up): this was a bare IIFE, so it re-read localStorage
  // TWICE and re-parsed TWO JSON payloads on every single render - and this component
  // re-renders on every notification tick, balance tick and realtime event. Nothing
  // downstream wants a fresh read: the value feeds a useState initializer and two
  // effects with [] deps, all of which only ever see the first-render value. Memoising
  // with [] deps is therefore behaviour-preserving and drops the work to once per mount.
  const _cachedHeader = useMemo(() => {
    if (typeof window === 'undefined') return null;
    try {
      // Get current user ID to prevent cross-session cache bleed
      let currentUserId = null;
      const authData = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}');
      currentUserId = authData?.user?.id;
      if (!currentUserId) {
        const sbKeys = Object.keys(localStorage).filter(
          (k) => k.startsWith('sb-') && k.endsWith('-auth-token')
        );
        if (sbKeys.length > 0)
          currentUserId = JSON.parse(localStorage.getItem(sbKeys[0]) || '{}')?.user?.id;
      }

      const raw = localStorage.getItem('sp-cached-header-user');
      if (!raw) return null;
      const data = JSON.parse(raw);

      // TTL check: discard cache older than 24 hours, OR if it belongs to a different user
      if (data?._ts && Date.now() - data._ts > 24 * 60 * 60 * 1000) return null;
      if (data?.userId && data.userId !== currentUserId) return null;
      // Older cache entries stored a single ambiguous `avatar` value. They can
      // point at the Club Arena character even when "Use Avatar" is off, so
      // they are not safe to paint on a global surface.
      if (data?.portraitPolicyVersion !== 2) return null;

      return data;
    } catch (_) {
      return null;
    }
  }, []);

  const [user, setUser] = useState(_cachedHeader);
  const [notificationCount, setNotificationCount] = useState(() => {
    if (typeof window === 'undefined') return 0;
    try {
      const n = parseInt(localStorage.getItem('sp-notif-count') || '0', 10);
      return isNaN(n) ? 0 : Math.max(0, n); // NaN-safe + clamp to 0
    } catch (_) {
      return 0;
    }
  });

  const [isWalletOpen, setIsWalletOpen] = useState(false);

  // ── FULL-SCREEN OVERLAY ──
  // The flag lives in the shared store so the bottom nav, the hamburger and
  // Commander can open the same popup this header opens. Rendered by
  // GlobalPageOverlay in _app; nothing is rendered from this file.
  const openPageOverlay = usePageOverlayStore((s) => s.openOverlay);
  const notifCleared = usePageOverlayStore((s) => s.notifCleared);
  const [isVip, setIsVip] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('sp-profile-vip') === 'true';
    } catch (_) {
      return false;
    }
  });
  const [isAdmin, setIsAdmin] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('sp-profile-admin') === 'true';
    } catch (_) {
      return false;
    }
  });
  const [isMounted, setIsMounted] = useState(false);

  // ── Diamond balance: shared hook handles caching, realtime, cross-tab sync ──
  const { balance: diamondBalance, setBalance: setDiamondBalance } = useDiamondBalance(user?.id);

  // ── INSTANT PROFILE LINK: Resolve cached username for direct navigation ──
  const [profileHref, setProfileHref] = useState(() => {
    if (typeof window === 'undefined') return '/hub/profile';
    try {
      // Get current user ID to prevent cross-session cache bleed
      let currentUserId = null;
      const authData = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}');
      currentUserId = authData?.user?.id;
      if (!currentUserId) {
        const sbKeys = Object.keys(localStorage).filter(
          (k) => k.startsWith('sb-') && k.endsWith('-auth-token')
        );
        if (sbKeys.length > 0)
          currentUserId = JSON.parse(localStorage.getItem(sbKeys[0]) || '{}')?.user?.id;
      }

      const nameCache = localStorage.getItem('sp-profile-username');
      if (nameCache) {
        const { userId, username } = JSON.parse(nameCache);
        if (username && (!userId || userId === currentUserId)) return `/hub/user/${username}`;
      }
      // Fallback: extract username from header user cache
      const headerCache = localStorage.getItem('sp-cached-header-user');
      if (headerCache) {
        const { userId, username } = JSON.parse(headerCache);
        if (username && (!userId || userId === currentUserId)) return `/hub/user/${username}`;
      }
    } catch (_) {
      console.warn('[App] Handled exception:', _?.message || _);
    }
    return '/hub/profile';
  });

  // Global Avatar State (instant caching)
  const { avatar: contextAvatar } = useAvatar();

  // Global Active Identity State (for Commander/Page Owners)
  const { isClubMode, clubPage } = useActiveIdentity();

  // Global Unread Messages State (instant caching)
  // BUG-FIX-LIVE-6: useUnreadCount is now the single source of truth for
  // BOTH unread DM count AND unread notification count, with a Realtime
  // subscription. Header badges now mirror the bottom-nav badges in
  // real time - no more "header shows old count until you open the
  // overlay and close it" lag.
  const { unreadCount, notificationCount: liveNotificationCount } = useUnreadCount();

  // Header keeps a localStorage-cached `notificationCount` for first-paint
  // (avoids a 0→N flicker on hard reload). Once the realtime hook reports
  // a non-null number, we trust it as the source of truth. setNotificationCount
  // remains for the overlay-close path which still re-fetches via API to
  // capture both social + poker counts the bare `notifications` table query
  // does not include.
  useEffect(() => {
    if (typeof liveNotificationCount === 'number') {
      setNotificationCount(liveNotificationCount);
      try {
        localStorage.setItem('sp-notif-count', String(liveNotificationCount));
      } catch (_) {
        /* private browsing - ignore */
      }
    }
  }, [liveNotificationCount]);

  // 🛡️ INSTANT UI: Mark mounted for hydration-safe gates.
  // Cache read is now synchronous in _cachedHeader above - no extra effect needed.
  useIsomorphicLayoutEffect(() => {
    setIsMounted(true);
    // Seed diamond balance from cache (hook needs explicit init)
    if (_cachedHeader?.diamonds !== undefined) {
      setDiamondBalance(_cachedHeader.diamonds);
    }
  }, []);

  // Derived values - gated behind isMounted for SSR hydration safety.
  // Because user/isVip are initialized synchronously from localStorage,
  // the FIRST post-mount render (when isMounted flips true) already has
  // cached data - so there is zero visual flash despite the gate.

  const profilePhotoUrl = user?.profilePhotoUrl || user?.avatar || null;
  const arenaAvatarUrl = user?.arenaAvatarUrl || contextAvatar?.imageUrl || null;
  const resolvedPortrait = resolveHeaderPortrait(
    profilePhotoUrl,
    arenaAvatarUrl,
    user?.useAvatarAsProfilePic === true
  );
  // The header seats the fallback portrait at under 70 CSS px, so it reads a
  // 192px derivative of /default-avatar.png (25 KB instead of 70 KB on every
  // signed-out page). Same artwork, same crop; onError still falls back to
  // the full file. Pinned by __tests__/site-wide-payload-budget.test.mjs.
  const displayAvatar = isMounted ? resolvedPortrait || HEADER_DEFAULT_AVATAR : null;
  const safeUnreadCount = isMounted ? unreadCount : 0;
  const safeNotificationCount = isMounted ? liveNotificationCount : 0;
  const safeIsVip = isMounted ? isVip : false;

  // Live Help state
  const liveHelp = useLiveHelp();

  // ── OVERLAY HELPERS ──
  // `profile` is the one page whose address depends on who is signed in, so it
  // passes an explicit url; every other key resolves from OVERLAY_PAGES in the
  // store. Keeping this thin wrapper means every call site in this file below
  // still reads `openOverlay('notifications')`, which is also what
  // __tests__/global-header-approved.test.mjs pins.
  const openOverlay = useCallback(
    (page) => {
      openPageOverlay(page, page === 'profile' ? { url: profileHref, title: 'My Profile' } : {});
    },
    [openPageOverlay, profileHref]
  );

  // Fresh count pushed up from the notifications iframe's postMessage bridge,
  // now relayed through the store because the overlay is mounted in _app.
  //
  // BUGFIX (header-audit #2/#10), still true: closing an overlay does NOT
  // schedule an 800ms poll of /api/user/get-header-stats. The bridge is both
  // faster and authoritative; the old timer RACED it, so every notification
  // close produced two competing writes and one redundant API call. Anything
  // the bridge misses is reconciled by useUnreadCount's realtime subscription.
  useEffect(() => {
    if (notifCleared && typeof notifCleared.count === 'number') {
      setNotificationCount(notifCleared.count);
    }
    // Keyed on the whole object, which carries a timestamp, so a second clear
    // to the same number still fires. See the note in pageOverlayStore.
  }, [notifCleared]);

  // `markAllNotificationsRead` used to live here and was called by the bell's
  // onClick alone. It moved into src/stores/pageOverlayStore.js so that opening
  // notifications from ANY door acknowledges the badge - see the note there.
  // Deleted rather than left in place: a mark-all-read helper sitting unused in
  // a header is one `onClick` away from a second, competing writer.

  useEffect(() => {
    let mounted = true; // Prevent state updates after unmount
    let cleanupNotifSync = null;

    const loadUser = async () => {
      try {
        // 🛡️ BULLETPROOF: Bypass Supabase client entirely to avoid AbortError
        // Read user directly from localStorage instead of calling getUser()
        let authUser = null;
        if (typeof window !== 'undefined') {
          try {
            // Check explicit storage key first
            const explicitAuth = localStorage.getItem('smarter-poker-auth');
            if (explicitAuth) {
              const tokenData = JSON.parse(explicitAuth);
              authUser = tokenData?.user || null;
            }
            // Fallback to legacy sb-* keys
            if (!authUser) {
              const sbKeys = Object.keys(localStorage || {}).filter(
                (k) => k.startsWith('sb-') && k.endsWith('-auth-token')
              );
              if (sbKeys.length > 0) {
                const tokenData = JSON.parse(localStorage.getItem(sbKeys[0]) || '{}');
                authUser = tokenData?.user || null;
              }
            }
          } catch (e) {
            console.warn('[UniversalHeader] Error reading localStorage:', e);
          }
        }

        if (!mounted) return;

        if (authUser) {
          // BUGFIX (header-audit, primary cause of the avatar reloading on every
          // navigation): this was `setUser(authUser)` - a full REPLACE. `authUser`
          // is the raw Supabase auth object read out of localStorage and carries
          // no `avatar` / `name` keys, so the replace destroyed the cached avatar
          // that was seeded synchronously at mount and dropped the orb to
          // /default-avatar.png for the ENTIRE get-header-stats round-trip (up to
          // 3 retries with backoff plus a REST fallback). Merging keeps the cached
          // avatar painted until fresh data actually arrives.
          setUser((prev) => ({ ...(prev || {}), ...authUser }));
          console.debug('[UniversalHeader] User found in localStorage:', authUser.email);

          // 🛡️ BULLETPROOF: Retry logic with exponential backoff
          const MAX_RETRIES = 3;
          const fetchProfileWithRetry = async (attempt = 1) => {
            if (!mounted) return false;
            try {
              // PERF (2026-08-24): this hand-rolled fetch was one of THREE
              // concurrent /api/user/get-header-stats calls per page load (the
              // others being UnreadProvider and useDiamondBalance), each ~8 DB
              // round-trips. getHeaderStats() memoises the in-flight promise so
              // they collapse into a single request.
              // force from attempt 2 on: a retry must re-hit the network rather
              // than be handed back the cached failure it is retrying.
              const result = await getHeaderStats({
                userId: authUser.id,
                force: attempt > 1,
              });
              console.debug(`[UniversalHeader] API fetch attempt ${attempt}:`, result);

              if (result?.success && result.profile && mounted) {
                const {
                  diamonds,
                  full_name,
                  username,
                  avatar_url,
                  arena_avatar_url,
                  use_avatar_as_profile_pic,
                  is_vip,
                  vip_expires_at,
                  is_admin,
                } = result.profile;
                const vipActive = resolveActiveVip(!!is_vip, vip_expires_at);
                setDiamondBalance(diamonds ?? 0);
                setIsVip(vipActive);
                setIsAdmin(!!is_admin);
                try {
                  localStorage.setItem('sp-profile-diamonds', String(diamonds ?? 0));
                } catch (_) {}
                try {
                  localStorage.setItem('sp-profile-vip', String(vipActive));
                } catch (_) {}
                try {
                  localStorage.setItem('sp-profile-admin', String(!!is_admin));
                } catch (_) {}
                setUser((prev) => ({
                  ...prev,
                  avatar: avatar_url,
                  profilePhotoUrl: avatar_url,
                  arenaAvatarUrl: arena_avatar_url,
                  useAvatarAsProfilePic: use_avatar_as_profile_pic === true,
                  name: username || full_name,
                }));
                if (typeof result.notificationCount === 'number') {
                  setNotificationCount(result.notificationCount);
                }
                // 🛡️ INSTANT UI: Cache user data for next page load (with TTL timestamp)
                // Lowercase username before caching - prevents stale mixed-case
                // values propagating into profileHref via the cache init path.
                const normalizedUsername = username ? username.toLowerCase() : null;
                try {
                  localStorage.setItem(
                    'sp-cached-header-user',
                    JSON.stringify({
                      userId: authUser.id,
                      id: authUser.id,
                      avatar: avatar_url,
                      profilePhotoUrl: avatar_url,
                      arenaAvatarUrl: arena_avatar_url,
                      useAvatarAsProfilePic: use_avatar_as_profile_pic === true,
                      portraitPolicyVersion: 2,
                      name: normalizedUsername || full_name,
                      username: normalizedUsername,
                      diamonds: diamonds ?? 0,
                      is_vip: vipActive,
                      _ts: Date.now(),
                    })
                  );
                } catch (_) {
                  console.warn('[App] Handled exception:', _?.message || _);
                }

                // Update direct profile link if we got the username
                // ALWAYS lowercase - DB trigger enforces this, but
                // the API response may return a mixed-case value
                // if the profile was created before the trigger.
                if (username) {
                  const directHref = `/hub/user/${username.toLowerCase()}`;
                  setProfileHref(directHref);
                  // Idle, not immediate: this is the signed-in user's own
                  // profile route (159KB) and it was prefetched on EVERY page
                  // load the moment the username resolved, competing with
                  // whatever that page was still fetching. The header avatar is
                  // a likely click, so keep the warm-up - just not in the way.
                  if (typeof window !== 'undefined') {
                    const warm = () => {
                      // router.prefetch is async: its rejection (a warm-up
                      // fetch cancelled by a reload or navigation, which
                      // WebKit reports as an access-control failure) escapes
                      // a try/catch and surfaces as an unhandled rejection.
                      try { Promise.resolve(router.prefetch(directHref)).catch(() => { /* best effort */ }); } catch (_) { /* best effort */ }
                    };
                    if (typeof window.requestIdleCallback === 'function') {
                      window.requestIdleCallback(warm, { timeout: 5000 });
                    } else {
                      setTimeout(warm, 3000);
                    }
                  }
                }
                return true; // Success
              }
              return false; // API returned error
            } catch (e) {
              console.warn(`[UniversalHeader] Attempt ${attempt} failed:`, e.message);
              return false;
            }
          };

          // PERF (header-audit): skip the network entirely when the cached header
          // payload is younger than HEADER_CACHE_FRESH_MS and belongs to THIS user.
          // Everything the fetch would set - avatar, name, VIP, admin, diamonds -
          // is already seeded synchronously from localStorage at mount, so a route
          // change no longer costs an API round-trip.
          const cacheIsFresh = !!(
            _cachedHeader &&
            _cachedHeader.userId === authUser.id &&
            _cachedHeader._ts &&
            Date.now() - _cachedHeader._ts < HEADER_CACHE_FRESH_MS
          );

          // Try up to MAX_RETRIES times with exponential backoff
          let success = cacheIsFresh ? true : await fetchProfileWithRetry(1);
          for (let attempt = 2; attempt <= MAX_RETRIES && !success && mounted; attempt++) {
            const delay = Math.pow(2, attempt - 1) * 500; // 500ms, 1000ms, 2000ms
            console.debug(`[UniversalHeader] Retrying in ${delay}ms...`);
            await new Promise((r) => setTimeout(r, delay));
            success = await fetchProfileWithRetry(attempt);
          }

          // Final fallback: direct REST API call (not Supabase client)
          if (!success && mounted) {
            console.debug('[UniversalHeader] All API retries failed, trying direct REST...');
            try {
              // SECURITY/OPS (header-audit #13): no baked-in literals. A
              // hardcoded project URL and anon JWT silently survive a key
              // rotation and then fail in a way nobody can trace back here.
              // If the env is not configured we skip the fallback instead.
              const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
              const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
              if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
                console.warn(
                  '[UniversalHeader] REST fallback skipped - Supabase env not configured'
                );
                throw new Error('supabase-env-missing');
              }

              // Get access token for authenticated query
              let accessToken = SUPABASE_ANON_KEY;
              try {
                const authData = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}');
                if (authData.access_token) accessToken = authData.access_token;
              } catch (e) {
                console.warn('[App] Handled exception:', e?.message || e);
              }

              // The balance and the legal name are the owner's alone
              // (2026-09-30): the table refuses them to every signed-in
              // account, so this reads the caller's own row through the
              // owner path, never profiles?select=.
              const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${OWNER_PROFILE_RPC}`, {
                method: 'POST',
                headers: {
                  apikey: SUPABASE_ANON_KEY,
                  Authorization: `Bearer ${accessToken}`,
                  'Content-Type': 'application/json',
                },
                body: '{}',
              });
              const profiles = await response.json();
              const ownRow = Array.isArray(profiles) ? profiles[0] : profiles;
              const profile = ownRow && ownRow.id === authUser.id ? ownRow : null;

              if (profile && mounted) {
                const vipActive = resolveActiveVip(!!profile.is_vip, profile.vip_expires_at);
                setDiamondBalance(profile.diamonds ?? 0);
                setIsVip(vipActive);
                setIsAdmin(!!profile.is_admin);
                setUser((prev) => ({
                  ...prev,
                  avatar: profile.avatar_url,
                  profilePhotoUrl: profile.avatar_url,
                  arenaAvatarUrl: profile.arena_avatar_url,
                  useAvatarAsProfilePic: profile.use_avatar_as_profile_pic === true,
                  name: profile.username || profile.full_name,
                }));
                // Cache the REST fallback data too - lowercase username
                const normalizedFallbackUsername = profile.username
                  ? profile.username.toLowerCase()
                  : null;
                try {
                  localStorage.setItem(
                    'sp-cached-header-user',
                    JSON.stringify({
                      userId: authUser.id,
                      id: authUser.id,
                      avatar: profile.avatar_url,
                      profilePhotoUrl: profile.avatar_url,
                      arenaAvatarUrl: profile.arena_avatar_url,
                      useAvatarAsProfilePic: profile.use_avatar_as_profile_pic === true,
                      portraitPolicyVersion: 2,
                      name: normalizedFallbackUsername || profile.full_name,
                      username: normalizedFallbackUsername,
                      diamonds: profile.diamonds ?? 0,
                      is_vip: vipActive,
                      _ts: Date.now(),
                    })
                  );
                } catch (_) {
                  console.warn('[App] Handled exception:', _?.message || _);
                }
                // Update direct profile link - lowercase username
                if (normalizedFallbackUsername) {
                  const directHref = `/hub/user/${normalizedFallbackUsername}`;
                  setProfileHref(directHref);
                  // Idle, not immediate: this is the signed-in user's own
                  // profile route (159KB) and it was prefetched on EVERY page
                  // load the moment the username resolved, competing with
                  // whatever that page was still fetching. The header avatar is
                  // a likely click, so keep the warm-up - just not in the way.
                  if (typeof window !== 'undefined') {
                    const warm = () => {
                      // router.prefetch is async: its rejection (a warm-up
                      // fetch cancelled by a reload or navigation, which
                      // WebKit reports as an access-control failure) escapes
                      // a try/catch and surfaces as an unhandled rejection.
                      try { Promise.resolve(router.prefetch(directHref)).catch(() => { /* best effort */ }); } catch (_) { /* best effort */ }
                    };
                    if (typeof window.requestIdleCallback === 'function') {
                      window.requestIdleCallback(warm, { timeout: 5000 });
                    } else {
                      setTimeout(warm, 3000);
                    }
                  }
                }
                console.debug('[UniversalHeader] Direct REST fallback SUCCESS:', {
                  diamonds: profile.diamonds,
                });
              }
            } catch (e) {
              console.warn('[UniversalHeader] Direct REST fallback failed:', e);
            }
          }

          // BUG-11 FIX: fetchProfileWithRetry already sets notificationCount (line 291-292)
          // above. The separate fetchUnreadCount() call here was a duplicate 3s API hit.
          // fetchUnreadCount is now only used by the BroadcastChannel refresh listener below.
          const fetchUnreadCount = async () => {
            try {
              // force: this only runs from the cross-tab "notifications were
              // read elsewhere" broadcast, which exists precisely to pick up a
              // change the cached payload predates.
              clearHeaderSingleflightPath('/api/user/get-header-stats');
              const result = await getHeaderStats({ userId: authUser.id, force: true });
              if (result?.success && typeof result.notificationCount === 'number' && mounted) {
                setNotificationCount(result.notificationCount);
                try {
                  localStorage.setItem('sp-notif-count', String(result.notificationCount));
                } catch (_) {
                  console.warn('[App] Handled exception:', _?.message || _);
                }
              }
            } catch (e) {
              console.warn('[UniversalHeader] fetchUnreadCount failed:', e);
            }
          };
          // NOTE: Do NOT call fetchUnreadCount() here - count already set by fetchProfileWithRetry above.

          // ── CROSS-TAB SYNC: Listen for read notifications in other tabs ──
          // BUGFIX (header-audit #5): the awaits above (up to 3 retries with
          // 500/1000/2000ms backoff plus a REST fallback) can easily outlive the
          // component. Without this guard the channel was opened AFTER unmount, so
          // the effect cleanup - which had already run while cleanupNotifSync was
          // still null - could never close it. That leaked one live channel per
          // navigation, each still hitting the API forever.
          if (!mounted) return;
          cleanupNotifSync = listenBroadcast('smarter_poker_notif_sync', (msg) => {
            // Support both legacy string and new object payloads
            const isRefresh =
              msg === 'refresh_notifications' || msg?.action === 'refresh_notifications';
            if (isRefresh) {
              console.debug('[UniversalHeader] received refresh_notifications broadcast');
              fetchUnreadCount();
            }
          });

          // NOTE: Removed redundant Supabase Realtime channel for notifications.
          // useUnreadCount hook (line 150) already maintains a Realtime subscription
          // to the notifications table and feeds liveNotificationCount into this
          // component via the useEffect on line 158. Having TWO channels for the
          // same INSERT event caused a transient +2 flash before the reconciliation
          // useEffect corrected the count, and wasted a Supabase connection.

          // Global useUnreadCount handles social_messages naturally
        }
      } catch (e) {
        console.warn('[UniversalHeader] Data fetch error:', e);
      } finally {
        // loadUser complete
      }
    };
    loadUser();

    return () => {
      mounted = false;
      if (cleanupNotifSync) cleanupNotifSync();
    };
  }, []);

  // ── EventBus: Instant badge update when notifications are read (same-tab) ──
  // NOTE: eventBus.on() callback receives the full event object: { type, payload, timestamp, source }
  // The actual count lives at event.payload.count
  useEffect(() => {
    const unsub = eventBus.on(EventType.NOTIFICATIONS_READ, (event) => {
      const count = event?.payload?.count || 1;
      setNotificationCount((prev) => Math.max(0, prev - count));
    });
    return () => unsub();
  }, []);

  // ── Diamond balance: All refresh/realtime/cross-tab logic handled by useDiamondBalance hook ──

  // ── TIER 2: Avatar Changes Cross-Tab Sync ──
  // Listen for avatar changes from AvatarContext and other tabs
  useEffect(() => {
    if (!user?.id) return;

    const cleanup = listenBroadcast('smarter_poker_avatar_sync', (msg) => {
      if (msg === 'refresh') {
        console.debug('[UniversalHeader] Avatar refresh via BroadcastChannel');
        // Trigger a profile re-fetch so avatar + name update in the header
        window.dispatchEvent(new CustomEvent('profile-updated'));
      }
    });

    return cleanup;
  }, [user?.id]);

  // ── TIER 2: Club Arena Chip Balance Cross-Tab Sync ──
  // Now handled by useDiamondBalance hook

  // ── VIP status bus listener - updates VIP badge in real time ──
  // Triggered by /hub/verify-phone after a successful phone verification
  useEffect(() => {
    const handleVipChange = (e) => {
      console.debug('[UniversalHeader] 🚌 VIP status change event received:', e.detail);
      clearHeaderSingleflightPath('/api/vip/check-status');
      clearHeaderSingleflightPath('/api/user/get-header-stats');
      if (e.detail?.vipGranted) {
        setIsVip(true);
      }
    };

    const handleProfileUpdate = async () => {
      // Re-fetch header stats to pick up all profile changes
      if (!user?.id) return;
      try {
        clearHeaderSingleflightPath('/api/user/get-header-stats');
        const result = await getHeaderStats({ userId: user.id, force: true });
        if (result.success && result.profile) {
          const vipActive = resolveActiveVip(
            !!result.profile.is_vip,
            result.profile.vip_expires_at
          );
          setDiamondBalance(result.profile.diamonds ?? 0);
          setIsVip(vipActive);
          setIsAdmin(!!result.profile.is_admin);
          setUser((prev) => ({
            ...prev,
            avatar: result.profile.avatar_url || prev?.avatar,
            profilePhotoUrl: result.profile.avatar_url || null,
            arenaAvatarUrl: result.profile.arena_avatar_url || null,
            useAvatarAsProfilePic: result.profile.use_avatar_as_profile_pic === true,
            name: result.profile.username || result.profile.full_name || prev?.name,
          }));
          // Update localStorage cache with fresh profile data - lowercase username
          const refreshedUsername = result.profile.username
            ? result.profile.username.toLowerCase()
            : null;
          try {
            localStorage.setItem(
              'sp-cached-header-user',
              JSON.stringify({
                userId: user.id,
                id: user.id,
                avatar: result.profile.avatar_url,
                profilePhotoUrl: result.profile.avatar_url,
                arenaAvatarUrl: result.profile.arena_avatar_url,
                useAvatarAsProfilePic: result.profile.use_avatar_as_profile_pic === true,
                portraitPolicyVersion: 2,
                name: refreshedUsername || result.profile.full_name,
                username: refreshedUsername,
                diamonds: result.profile.diamonds ?? 0,
                is_vip: vipActive,
                _ts: Date.now(),
              })
            );
          } catch (_) {
            console.warn('[App] Handled exception:', _?.message || _);
          }
          // Update direct profile link if username changed - always lowercase
          if (refreshedUsername) {
            const directHref = `/hub/user/${refreshedUsername}`;
            setProfileHref(directHref);
          }
          console.debug('[UniversalHeader] 🚌 Profile refreshed via bus event');
        }
      } catch (e) {
        console.warn('[UniversalHeader] Profile refresh failed:', e.message);
      }
    };

    window.addEventListener('vip-status-changed', handleVipChange);
    window.addEventListener('profile-updated', handleProfileUpdate);
    return () => {
      window.removeEventListener('vip-status-changed', handleVipChange);
      window.removeEventListener('profile-updated', handleProfileUpdate);
    };
  }, [user?.id]);

  // ── useCurrentUser: keep profileHref in sync with fresh DB username ──────
  // This runs after AvatarContext resolves and gives us a guaranteed
  // lowercase username straight from the profiles table, overriding any
  // stale cache value that was used for the initial render.
  const { user: currentUserProfile } = useCurrentUser();
  useEffect(() => {
    if (!currentUserProfile?.username) return;
    const freshHref = `/hub/user/${currentUserProfile.username}`; // username is lowercased by DB trigger + hook
    setProfileHref((prev) => (prev !== freshHref ? freshHref : prev));
  }, [currentUserProfile?.username]);
  const goToProfile = useCallback(() => {
    router.push(isClubMode && clubPage ? `/hub/social-pages/${clubPage.id}` : profileHref);
  }, [router, isClubMode, clubPage, profileHref]);

  // Guard against rapid double-click on back button
  const backInProgressRef = useRef(false);

  // Mobile standard, sticky offsets: the artwork header is ~38px at 375px
  // and ~56px on desktop, so any `position: sticky; top: 56px` sub-bar sits
  // 18px too low on a phone. Publish the REAL rendered height as
  // --sp-header-height on <html>; sub-bars use `top: var(--sp-header-height)`.
  const headerObserverRef = useRef(null);
  const publishHeaderHeight = useCallback((el) => {
    if (typeof window === 'undefined') return;
    if (headerObserverRef.current) {
      headerObserverRef.current.disconnect();
      headerObserverRef.current = null;
    }
    if (!el) return;
    const root = document.documentElement;
    // Writing a custom property on <html> re-styles the whole page (~470ms per
    // write on /hub/training in WebKit), and this used to write the same 40px
    // four times during startup. Only a changed value is written, and the
    // ResizeObserver's own measurement is used instead of forcing a layout
    // (2026-10-12, same fix as --sp-footer-height in BottomNavBar).
    const write = (measured) => {
      const h = Math.round(measured ?? el.getBoundingClientRect().height);
      if (!(h > 0)) return;
      const value = `${h}px`;
      if (root.style.getPropertyValue('--sp-header-height') !== value) root.style.setProperty('--sp-header-height', value);
    };
    write();
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver((entries) => {
        const entry = entries[entries.length - 1];
        const box = entry?.borderBoxSize?.[0] || entry?.borderBoxSize;
        write(box?.blockSize);
      });
      ro.observe(el);
      headerObserverRef.current = ro;
    }
  }, []);

  const handleBack = () => {
    if (typeof window === 'undefined') return;
    // Block re-entrant clicks while a back navigation is in flight
    if (backInProgressRef.current) return;
    backInProgressRef.current = true;

    // CRITICAL: Use router.back() - NOT window.history.back().
    // window.history.back() updates the URL bar but does NOT trigger
    // Next.js re-renders, so the user sees the old page content.
    // router.back() is always correct for SPA navigation. Do NOT gate
    // on window.history.length - it is unreliable in Mobile Chrome
    // and across SPA sessions (can be 1 even after several pushes).
    router.back();

    // Release the guard after a short delay to prevent double-clicks
    setTimeout(() => {
      backInProgressRef.current = false;
    }, 500);
  };


  // The header is rendered by <GlobalHeaderSlot /> in _app, outside every
  // page-owned stacking context and scroll container, from the server HTML
  // on (GlobalHeaderSlot, above). It is never rebuilt after
  // hydration.
  const globalHeader = (
      <header className="approved-global-header" data-artwork="approved-global-header" ref={publishHeaderHeight}>
        <picture className="approved-global-header__picture">
          {/* Lossless, responsive derivatives preserve the byte-pinned approved
              artwork while phones stop downloading the full desktop PNG.
              AVIF first: same widths, 4:4:4 at q90, PSNR 47.3-47.9 dB and SSIM
              0.993-0.994 against the lossless WebP (max 10/255 on any channel),
              about a third of the bytes. The composition is unchanged; the
              profile disc still masks the ring (CLAUDE.md 10.4). Budget pinned
              by __tests__/site-wide-payload-budget.test.mjs. */}
          <source
            type="image/avif"
            srcSet="/images/global-header/global-header-desktop-824.0ecdd8c0c2.avif 824w, /images/global-header/global-header-desktop-1200.91e724a2ee.avif 1200w, /images/global-header/global-header-desktop-1648.8b4c719189.avif 1648w"
            sizes="100vw"
          />
          <source
            type="image/webp"
            srcSet="/images/global-header/global-header-desktop-824.625ee4e7dd.webp 824w, /images/global-header/global-header-desktop-1200.c58360aee1.webp 1200w, /images/global-header/global-header-desktop-1648.0660349552.webp 1648w"
            sizes="100vw"
          />
          {/* The full PNG is the last source, never the <img> src. React sets
              an element's attributes before it appends it to its parent, so a
              src on the <img> was fetched while the element was still outside
              its <picture>: every client-built header downloaded the 296 KB
              PNG beside the AVIF it then displayed. With no src the <img>
              selects only once it sits after these sources. Pinned by
              __tests__/the-global-header-is-rendered-once.law.test.mjs and
              e2e/mobile-budget.spec.ts. */}
          <source
            srcSet="/images/global-header/global-header-desktop.png 1648w"
            sizes="100vw"
          />
          <img
            alt=""
            width="1648"
            height="168"
            className="approved-global-header__art"
            aria-hidden="true"
            fetchpriority="high"
            decoding="sync"
          />
        </picture>
        <div className="approved-global-header__controls">
          <button
            type="button"
            data-compact="true"
            className="approved-global-header__button approved-global-header__menu"
            data-world-menu-trigger="approved-header"
            data-menu-symbol="hamburger"
            aria-haspopup="dialog"
            aria-expanded={resolvedCommandMenuOpen || observedCommandMenuOpen}
            aria-controls={commandMenuId}
            onClick={() => (
              onMenuClick && !ownsCanonicalMenu
                ? onMenuClick()
                : setCommandMenuOpen(true)
            )}
            aria-label={resolvedHeaderWorld
              ? `Open ${resolvedHeaderWorld.label} Command Menu`
              : 'Open Menu'}
          />
          <button
            type="button"
            data-compact="true"
            className="approved-global-header__button approved-global-header__back"
            onClick={onBackClick || handleBack}
            aria-label="Go Back"
          />
          <button
            type="button"
            data-compact="true"
            className="approved-global-header__button approved-global-header__hub"
            onClick={() => router.push('/hub')}
            aria-label="Go To The Hub"
          />
          <button
            type="button"
            data-compact="true"
            className="approved-global-header__button approved-global-header__profile"
            onClick={goToProfile}
            aria-label="My Profile"
          >
            <span className="approved-global-header__avatar-slot" aria-hidden="true">
              <img
                src={displayAvatar || '/default-avatar.png'}
                alt=""
                width="48"
                height="48"
                decoding="async"
                className="approved-global-header__avatar"
                onError={(event) => {
                  event.currentTarget.src = '/default-avatar.png';
                }}
              />
            </span>
          </button>
          <button
            type="button"
            data-compact="true"
            className="approved-global-header__button approved-global-header__wallet"
            onClick={() => setIsWalletOpen(true)}
            aria-label="Diamond Wallet"
          />
          <button
            type="button"
            data-compact="true"
            className={`approved-global-header__button approved-global-header__vip${
              safeIsVip ? ' approved-global-header__vip--active' : ''
            }`}
            onClick={() => router.push('/hub/vip-membership')}
            aria-label={safeIsVip ? 'VIP Membership Active' : 'VIP Membership Inactive'}
            data-vip-active={safeIsVip ? 'true' : 'false'}
          />
          <button
            type="button"
            data-compact="true"
            className="approved-global-header__button approved-global-header__messenger"
            onClick={() => router.push('/hub/messenger')}
            aria-label="Messages"
          >
            {safeUnreadCount > 0 && (
              <span className="approved-global-header__badge" aria-live="polite" aria-atomic="true">
                {safeUnreadCount > 99 ? '99+' : safeUnreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            data-compact="true"
            className="approved-global-header__button approved-global-header__notifications"
            /* Zeroing the badge, writing sp-notif-count and POSTing mark-read
               used to be written out here, which meant the badge cleared from
               THIS control and from nowhere else - the bottom nav, the
               hamburger, /hub/pages and Commander opened the identical popup
               and left the count sitting there. All of it moved into the
               store's openOverlay, so acknowledging is now part of opening
               notifications rather than a property of one button. */
            onClick={() => openOverlay('notifications')}
            aria-label="Notifications"
          >
            {safeNotificationCount > 0 && (
              <span className="approved-global-header__badge" aria-live="polite" aria-atomic="true">
                {safeNotificationCount > 99 ? '99+' : safeNotificationCount}
              </span>
            )}
          </button>
        </div>
      </header>
  );
  const headerInPlace = useGlobalHeaderSlot(globalHeader, isMounted);

  return (
    <>
      <Head>
        {/* Aggressive background cache of the Club Arena integration. This downloads the HTML document and triggers sub-resource fetching before the user clicks. */}
        <link rel="prefetch" href="/hub/club-arena" as="document" />
        {/* 🛡️ PRELOAD avatar image so it stays in browser cache across page navigations */}
        {displayAvatar && <link rel="preload" as="image" href={displayAvatar} />}
      </Head>

      {/* Mobile-responsive CSS */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
                .universal-header {
                    background: ${C.bg};
                    /*
                     * THE NOTCH. In a standalone PWA the document starts at
                     * y=0, UNDERNEATH the status bar, so an 8px top pad put
                     * the header contents directly beneath the clock. On an
                     * iPhone the time overlapped the word "Settings".
                     * The bottom nav has reserved the home indicator from the
                     * start (env(safe-area-inset-bottom)); the top was simply
                     * never done. padding-top MUST come after the shorthand,
                     * or the shorthand resets it back to 8px.
                     */
                    padding: 8px 12px;
                    padding-top: calc(8px + env(safe-area-inset-top, 0px));
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    border-bottom: 3px solid rgba(200, 200, 200, 0.8);
                    position: sticky;
                    top: 0;
                    z-index: 100;
                    gap: 8px;
                    flex-wrap: nowrap;
                }
                
                .header-left {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    flex-shrink: 0;
                }
                
                .header-center {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex: 1;
                    min-width: 0;
                }
                
                .header-right {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    flex-shrink: 0;
                    justify-content: flex-end;
                }

                /* Force all children (Links render as inline <a>) to be flex items */
                .header-right > * {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                    height: 40px;
                }
                
                .nav-btn {
                    display: flex;
                    align-items: center;
                    gap: 4px;
                    padding: 6px 10px;
                    border-radius: 6px;
                    background: linear-gradient(135deg, rgba(0, 136, 255, 0.2) 0%, rgba(0, 102, 204, 0.3) 100%);
                    border: 1px solid rgba(0, 136, 255, 0.4);
                    color: white;
                    font-weight: 600;
                    font-size: 13px;
                    cursor: pointer;
                    box-shadow: 0 2px 8px rgba(0,136,255,0.2);
                }
                
                .header-img-btn {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    background: none;
                    border: none;
                    padding: 0;
                    cursor: pointer;
                    height: 36px;
                    width: 36px;
                    flex-shrink: 0;
                    transition: transform 0.1s ease, opacity 0.15s ease;
                }

                .header-img-btn:hover {
                    opacity: 0.85;
                    transform: scale(1.05);
                }

                .header-img-btn:active {
                    transform: scale(0.95);
                }

                .header-nav-btn {
                    width: auto;
                    min-width: 72px;
                    height: 32px;
                    padding: 0 16px;
                    border: 1px solid transparent;
                    border-radius: 999px;
                    background:
                        linear-gradient(#111315, #111315) padding-box,
                        repeating-linear-gradient(
                            90deg,
                            #777d82 0,
                            #c9ced1 1px,
                            #8d9398 2px,
                            #d4d8da 4px,
                            #7f858a 5px
                        ) border-box;
                    box-shadow:
                        inset 0 1px 0 rgba(255,255,255,0.1),
                        inset 0 -1px 0 rgba(0,0,0,0.72),
                        0 1px 2px rgba(0,0,0,0.55);
                    color: #c9ced1;
                    font-family: 'Orbitron', 'Rajdhani', system-ui, sans-serif;
                    font-size: 11px;
                    font-weight: 800;
                    line-height: 1;
                    letter-spacing: 1.45px;
                    text-transform: uppercase;
                    overflow: hidden;
                    white-space: nowrap;
                }

                .header-nav-btn > span {
                    background: repeating-linear-gradient(
                        90deg,
                        #8c9297 0,
                        #d9dddf 1px,
                        #a1a7ab 2px,
                        #e0e3e5 4px,
                        #8f959a 5px
                    );
                    -webkit-background-clip: text;
                    background-clip: text;
                    color: transparent;
                    text-shadow: 0 1px 0 rgba(0,0,0,0.75);
                }

                .header-nav-btn:hover {
                    opacity: 1;
                    border-color: transparent;
                    background:
                        linear-gradient(#171a1d, #171a1d) padding-box,
                        repeating-linear-gradient(
                            90deg,
                            #858b90 0,
                            #d8dcde 1px,
                            #999fa4 2px,
                            #e0e3e5 4px,
                            #898f94 5px
                        ) border-box;
                }

                .header-nav-btn:focus-visible {
                    outline: 2px solid #00d4ff;
                    outline-offset: 3px;
                }

                .hamburger-btn {
                    width: 40px;
                    height: 40px;
                    background: transparent;
                    border: none;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    position: relative;
                    flex-shrink: 0;
                    overflow: visible;
                    padding: 0;
                    transition: transform 0.1s ease, opacity 0.15s ease;
                }

                .hamburger-btn:hover {
                    opacity: 0.8;
                    transform: scale(1.1);
                }

                .hamburger-btn:active {
                    transform: scale(0.95);
                }
                
                .brand-text {
                    color: white;
                    font-size: 16px;
                    font-weight: 700;
                    letter-spacing: 0.3px;
                    white-space: nowrap;
                }

                .brand-text-img {
                    flex-shrink: 0;
                    height: 32px;
                    object-fit: contain;
                }
                
                .diamond-wallet {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 4px;
                    background: transparent;
                    border: none;
                    padding: 0 10px;
                    border-radius: 0;
                    text-decoration: none;
                    color: white;
                    width: auto;
                    height: 40px;
                    box-sizing: border-box;
                }
                

                
                .orb-btn {
                    width: 40px;
                    height: 40px;
                    background: transparent;
                    border: none;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    position: relative;
                    flex-shrink: 0;
                    overflow: visible;
                    transition: transform 0.1s ease, opacity 0.15s ease;
                }

                .orb-btn:hover {
                    opacity: 0.8;
                    transform: scale(1.1);
                }

                .orb-btn:active {
                    transform: scale(0.95);
                }
                
                .orb-badge {
                    position: absolute;
                    top: 0;
                    right: 0;
                    background: #e41e3f;
                    color: white;
                    border-radius: 10px;
                    padding: 2px 6px;
                    font-size: 11px;
                    font-weight: 700;
                    min-width: 18px;
                    text-align: center;
                    box-shadow: 0 2px 4px rgba(0,0,0,0.3);
                    border: 2px solid #000000;
                }
                
                .profile-orb {
                    width: 40px;
                    height: 40px;
                    border-radius: 50%;
                    border: 2px solid rgba(0, 245, 255, 0.5);
                    box-shadow: 0 0 12px rgba(0, 245, 255, 0.3);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 18px;
                    flex-shrink: 0;
                    background-size: cover;
                    background-position: center;
                    transition: transform 0.1s ease, opacity 0.15s ease;
                    cursor: pointer;
                    animation: pulse-orb 2s ease-in-out infinite;
                }

                .profile-orb[style*="url("] {
                    animation: none;
                }

                @keyframes pulse-orb {
                    0%, 100% { box-shadow: 0 0 12px rgba(0, 245, 255, 0.3); }
                    50% { box-shadow: 0 0 18px rgba(0, 245, 255, 0.6), 0 0 4px rgba(0, 245, 255, 0.2); }
                }

                .profile-orb:hover {
                    opacity: 0.85;
                    transform: scale(1.08);
                }

                .profile-orb:active {
                    transform: scale(0.92);
                }
                
                /* MOBILE: Compact layout with all icons visible */
                @media (max-width: 640px) {
                    .universal-header {
                        padding: calc(4px + env(safe-area-inset-top, 0px)) 6px 4px;
                        gap: 2px;
                    }
                    
                    .header-left {
                        gap: 4px;
                    }

                    .header-center {
                        height: 24px;
                    }
                    
                    .header-right {
                        gap: 4px;
                    }
                    
                    /* Reset flex items */
                    .header-right > * {
                        align-items: center;
                        justify-content: center;
                        height: 24px;
                    }
                    
                    .brand-text {
                        display: none; /* Hide brand text on mobile */
                    }
                    
                    /* Hamburger button - mobile sizing */
                    .header-img-btn {
                        height: 24px;
                        width: 24px;
                        padding: 2px;
                    }

                    /* The shared navigation control remains a true pill on mobile. */
                    .header-nav-btn {
                        height: 24px;
                        width: auto;
                        min-width: 58px;
                        max-width: none;
                        padding: 0 10px;
                        font-size: 9px;
                        letter-spacing: 1.05px;
                    }
                    
                    .hamburger-btn {
                        width: 24px;
                        height: 24px;
                        padding: 4px;
                    }
                    
                    /* Diamond wallet - mobile sizing */
                    .diamond-wallet {
                        width: auto;
                        min-width: 40px;
                        height: 24px;
                        padding: 0 4px;
                        font-size: 10px;
                    }
                    
                    .hide-mobile {
                        display: none !important;
                    }
                    
                    /* Shrink all orb icons to fit on mobile */
                    .orb-btn, .profile-orb {
                        width: 24px;
                        height: 24px;
                        font-size: 10px;
                    }
                    
                    .orb-badge {
                        top: -2px;
                        right: -2px;
                        padding: 0 3px;
                        font-size: 8px;
                        min-width: 12px;
                    }
                }
                
                /* Tablets and Desktops */
                @media (min-width: 641px) {
                    .universal-header {
                        padding: 8px 16px;
                        gap: 12px;
                    }
                    
                    .orb-btn, .profile-orb {
                        width: 40px;
                        height: 40px;
                        font-size: 18px;
                    }
                }

                /* Approved 2026-08-29 global header. The complete desktop artwork
                   is the header at every width; mobile only scales the same row. */
                .approved-global-header,
                .approved-global-header__clearance {
                    --approved-header-safe-top: env(safe-area-inset-top, 0px);
                }

                .approved-global-header {
                    position: fixed;
                    inset: 0 0 auto;
                    z-index: 10050;
                    width: 100%;
                    box-sizing: border-box;
                    padding-top: env(safe-area-inset-top, 0px);
                    overflow: hidden;
                    background: #000000;
                    line-height: 0;
                    isolation: isolate;
                }

                .approved-global-header__clearance {
                    height: calc(var(--approved-header-safe-top) +
                        (100vw - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)) * 168 / 1648);
                    flex: 0 0 auto;
                }

                .approved-global-header__picture {
                    display: block;
                    width: 100%;
                }

                .approved-global-header__art {
                    display: block;
                    width: calc(100% - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px));
                    height: auto;
                    margin-inline: env(safe-area-inset-left, 0px) env(safe-area-inset-right, 0px);
                    aspect-ratio: 1648 / 168;
                    object-fit: contain;
                    object-position: center;
                    user-select: none;
                    pointer-events: none;
                }

                .approved-global-header__controls {
                    position: absolute;
                    top: var(--approved-header-safe-top);
                    right: env(safe-area-inset-right, 0px);
                    left: env(safe-area-inset-left, 0px);
                    aspect-ratio: 1648 / 168;
                }

                .approved-global-header__button {
                    position: absolute;
                    top: 13%;
                    height: 74%;
                    margin: 0;
                    padding: 0;
                    appearance: none;
                    border: 0;
                    border-radius: 8px;
                    background: transparent;
                    cursor: pointer;
                    -webkit-tap-highlight-color: transparent;
                    touch-action: manipulation;
                }

                /* NO BOXES OVER HEADER ICONS (Dan, 2026-09-01, binding).
                   The icons are baked into the approved artwork and these
                   buttons are transparent hit regions laid over it, so ANY
                   ring -- outline, box-shadow, or a bordered ::before -- is a
                   rectangle drawn on top of the picture of the icon.

                   The pulled-inside ::before ring this replaces was itself a
                   fix for detached corner strokes from a negative outline. Both
                   attempts were shapes with straight edges; the answer is not a
                   better-placed box, it is no box. Safari on macOS matches
                   :focus-visible on a plain mouse click, so the ring stuck to
                   the hamburger after every tap.

                   Keyboard focus is a soft radial glow: visible, no edges. */
                .approved-global-header__button:focus,
                .approved-global-header__button:focus-visible {
                    outline: none;
                    box-shadow: none;
                }

                .approved-global-header__button:focus-visible {
                    background: radial-gradient(
                        closest-side,
                        rgba(54, 186, 255, 0.32),
                        rgba(54, 186, 255, 0) 78%
                    );
                }

                .approved-global-header__button:active { opacity: .76; }

                /* THE ARTWORK OWNS THE GEOMETRY, NOT A GLOBAL TOUCH FLOOR.
                   src/index.css ships a mobile touch floor - a max-width 768px
                   media query setting min-height 44px on a, button (except
                   .sp-icon-btn), input, select and textarea. That rule is
                   (0,1,1) and beat the
                   (0,1,0) rules below it, so on every phone each of these hit
                   regions was forced to 44px tall against a header that is only
                   38.2px tall at 375px - and aspect-ratio 1 on the profile
                   button was silently defeated, making its box 26.8 x 44 instead
                   of 26.8 x 26.8. It bought nothing even as a touch target: the
                   header clips its overflow, so the extra 11.5px was
                   never hittable. What it did buy was a portrait sitting 8px
                   below the ornament it belongs in. This selector is (0,2,0) so
                   it wins without !important. */
                .approved-global-header .approved-global-header__button {
                    min-height: 0;
                }
                .approved-global-header__menu { left: 1.7%; width: 7%; }
                .approved-global-header__back { left: 8%; width: 12%; }
                .approved-global-header__hub { left: 19.1%; width: 12.9%; }
                /* ═══════════════════════════════════════════════════════════════════════
                   THE PROFILE FRAME IS A 0.5px BLACK HAIRLINE. THE BAKED ORNAMENT IS MASKED.
                   (LAW - GLOBAL_HEADER_PROFILE_FRAME_LAW.md,
                   __tests__/global-header-profile-frame-law.test.mjs)

                   Dan, 2026-09-07, with a screenshot of the chrome ring showing around his
                   photo: "the profile pic is supposed to be a .5 pixel black frame that
                   'appears invisible' instead of this thick broken frame that exists now."
                   Dan, 2026-09-05: "the thin .5 pixel invisible black frame". Dan,
                   2026-09-03: "INSTEAD OF HAVING THE .50 PIXEL BLACK INVISIBLE CIRCLE
                   FRAME". Dan, 2026-08-31: remove the profile ring.

                   The approved artwork bakes a silver ring with a blue glow around a blue
                   placeholder silhouette. That ring is the "thick broken frame": the live
                   photo and the baked ring are two circles that never agree to the pixel,
                   so wherever the ring shows it reads as a chipped bezel. It is never shown.
                   This button paints an opaque black disc over the whole ornament - ring,
                   glow and silhouette - and the only frame the photo has is the hairline on
                   the slot below.

                   HOW THIS REGRESSED, SO IT IS NOT DONE AGAIN. On 2026-09-01 (#1216 here,
                   #2515 in Club Arena) "the profile image needs to be fixed" was read as
                   "show the ring": the disc was removed, the photo was seated in the ring's
                   aperture, and the tests were rewritten to FORBID the disc as "a shape
                   drawn over approved artwork". Every fix since then obeyed those tests and
                   restored only the hairline, so the ring stayed. The "NO BOXES OVER HEADER
                   ICONS" rule above is about focus rings on icons; this disc is the mask
                   Dan asked for and is its one deliberate exception.

                   GEOMETRY, measured off images/global-header/global-header-desktop.png
                   (1648 x 168, the file this header renders; the plane every % is on).
                   Ornament centre (1159.75, 80.5). Ring r 40-48, glow gone by r 52, the
                   header's silver rails begin at r 62. The disc is centred on the ornament
                   with radius 56: 112 units = 6.8% wide, left (1159.75 - 56) / 1648 =
                   66.98%, top (80.5 - 56) / 168 = 14.58%. It covers the glow with 4 units
                   to spare and stops 6 short of the rails: black on black at every width.
                   The law test checks this arithmetic, not these literals - move the disc
                   so the ring peeks out, or onto a rail, and CI fails. */
                .approved-global-header__profile {
                    top: 14.58%;
                    left: 66.98%;
                    width: 6.8%;
                    height: auto;
                    aspect-ratio: 1;
                    position: absolute !important;
                    box-sizing: border-box;
                    overflow: hidden;
                    contain: layout paint;
                    isolation: isolate;
                    border: 0;
                    border-radius: 50%;
                    background: #000;
                }

                /* Keyboard focus keeps the mask: the shared :focus-visible rule swaps the
                   button background for the radial glow, which here would show the ring
                   for as long as the button is focused. The glow is layered over black. */
                .approved-global-header__profile:focus-visible {
                    background:
                        radial-gradient(closest-side, rgba(54, 186, 255, 0.32), rgba(54, 186, 255, 0) 78%),
                        #000;
                }
                .approved-global-header__wallet { left: 73.2%; width: 7.1%; }
                .approved-global-header__vip {
                    left: 79.9%;
                    width: 6.5%;
                    overflow: hidden;
                    isolation: isolate;
                }
                .approved-global-header__messenger { left: 86%; width: 6.9%; }
                .approved-global-header__notifications { left: 92.3%; width: 6.2%; }

                @media (max-width: 430px) {
                    /* Keep the approved hamburger target at the WCAG 2.2 minimum on
                       narrow phones without covering the adjacent Back zone. */
                    .approved-global-header__menu {
                        left: .75%;
                        width: 8%;
                        min-width: 24px;
                    }
                    .approved-global-header__back {
                        left: 8.75%;
                        width: 11.5%;
                    }
                }

                /* The live photo: a circle of 72% of the disc (80.6 units, the size of the
                   well the ornament used to show), centred on it, with the 0.5px hairline as
                   its ONLY frame. Half a pixel of near-black is invisible as a border and
                   does the whole job as an anti-alias mask on the photo's edge. This is the
                   one rule allowed to declare the slot's border - one copy to regress.
                   THESE PERCENTAGES ARE OF THE BUTTON BOX, AND THE BUTTON BOX MUST BE
                   SQUARE - see the min-height reset above; do not reintroduce a
                   min-height, a fixed height, or padding on these buttons. */
                .approved-global-header__avatar-slot {
                    position: absolute !important;
                    top: 50% !important;
                    left: 50% !important;
                    z-index: 1;
                    display: block;
                    width: 72%;
                    height: auto;
                    aspect-ratio: 1;
                    transform: translate(-50%, -50%) !important;
                    overflow: hidden;
                    box-sizing: border-box;
                    border: 0.5px solid rgba(0, 0, 0, 0.94);
                    border-radius: 50%;
                    background: transparent;
                    max-width: 100%;
                    max-height: 100%;
                    pointer-events: none;
                }

                .approved-global-header__avatar-slot > .approved-global-header__avatar {
                    position: absolute !important;
                    inset: 0 !important;
                    display: block !important;
                    width: 100% !important;
                    height: 100% !important;
                    max-width: none !important;
                    aspect-ratio: auto !important;
                    transform: none !important;
                    border: 0 !important;
                    border-radius: 50% !important;
                    background: transparent !important;
                    object-fit: cover !important;
                    object-position: center !important;
                    opacity: 1 !important;
                    pointer-events: none;
                }

                .approved-global-header__vip:not(.approved-global-header__vip--active)::after {
                    content: '';
                    position: absolute;
                    inset: 0;
                    z-index: 1;
                    background: rgba(0, 0, 0, .42);
                    pointer-events: none;
                }

                .approved-global-header__badge {
                    position: absolute;
                    top: 3px;
                    right: 3px;
                    display: grid;
                    min-width: 20px;
                    min-height: 20px;
                    place-items: center;
                    box-sizing: border-box;
                    padding: 1px 5px;
                    border: 2px solid #050505;
                    border-radius: 999px;
                    background: #d91136;
                    color: #fff;
                    box-shadow: 0 2px 8px rgba(0,0,0,.72);
                    font: 800 11px/1 system-ui, sans-serif;
                }

                @media (max-width: 900px) {
                    .approved-global-header__badge {
                        top: 0;
                        right: -2px;
                        min-width: clamp(12px, 1.7vw, 18px);
                        min-height: clamp(12px, 1.7vw, 18px);
                        padding: 0 2px;
                        border-width: 1px;
                        box-shadow: 0 1px 3px rgba(0,0,0,.72);
                        font-size: clamp(7px, 1vw, 10px);
                    }
                }

                @media (display-mode: standalone), (display-mode: fullscreen) {
                    .approved-global-header,
                    .approved-global-header__clearance {
                        --approved-header-safe-top: max(env(safe-area-inset-top, 0px), 24px);
                    }
                    .approved-global-header { padding-top: var(--approved-header-safe-top); }
                }
            `,
        }}
      />

      {(!onMenuClick || ownsCanonicalMenu) && (
        <HamburgerMenu
          isOpen={resolvedCommandMenuOpen}
          onClose={() => setCommandMenuOpen(false)}
          direction="left"
          theme="dark"
          user={user}
          menuItems={commandMenuItems}
          bottomLinks={commandMenuBottomLinks}
          showProfile={commandMenuShowProfile}
          profileExtras={commandMenuProfileExtras}
          shortcuts={commandMenuShortcuts}
          menuKey={router.asPath || 'global-header-default'}
        />
      )}

      <div className="approved-global-header__clearance" aria-hidden="true" />
      {headerInPlace}


      {/* Live Help Panel */}
      <LiveHelpPanel {...liveHelp} />

      <DiamondWalletModal
        isOpen={isWalletOpen}
        onClose={() => setIsWalletOpen(false)}
        onBuyClick={() => openOverlay('diamond-store')}
        initialBalance={diamondBalance}
      />

      {/* The full-screen popup used to be rendered HERE, driven by a useState
                in this component. It moved to <GlobalPageOverlay /> in _app.js on
                2026-09-02 so that every door opens it, not only this header's buttons
                - Commander never mounts this header at all, and the bottom nav sits
                in _app, so both were stuck navigating. The two earlier fixes recorded
                on this block still hold in its new home: it is rendered
                unconditionally and driven by isOpen (it once had a hardcoded
                isOpen={true} behind a `{overlayPage && ...}` gate, making the
                component's entire !isOpen branch dead code), and its callbacks are
                stable identities rather than inline arrows, which used to tear down
                and re-add the keydown and postMessage listeners on every
                notification/balance tick. */}
    </>
  );
}

// GEEVES LIVE HELP PANEL EXPORT
export { LiveHelpPanel } from '../../world/components/Geeves';
// trigger deploy
