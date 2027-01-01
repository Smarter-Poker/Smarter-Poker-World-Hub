/**
 * Universal Hamburger Menu Component
 * ═══════════════════════════════════════════════════════════════════════════
 * Reusable slide-out menu for all World Hub pages.
 * Supports navigation links, toggle switches, action buttons, grids, search,
 * collapsible sections, per-menu favourites and a "jump back in" recents list.
 *
 * Mobile-first (375x667 baseline) per PA_DESIGN_SPEC v1:
 *  - every row is >= 44px tall with >= 8px between adjacent targets
 *  - nothing renders below 12px; the search input is exactly 16px (no iOS zoom)
 *  - full safe-area padding, 100dvh, contained overscroll
 *  - real dialog semantics: role=dialog, focus trap, focus restore, Esc, backdrop
 *  - press feedback via CSS :active (never hover-only)
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion.js';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { getOwnerOnlyHiddenCardIds } from '../../config/ownerOnlyHubCards';
import { openClubCommander } from '../../lib/commander/openClubCommander';
import { hubFavorite, mergeHubMenuResults, openHubAction } from '../../lib/hub/search.mjs';
import { rememberHelpOrigin } from '../../lib/guides/helpContext.mjs';
import { X, Search, ChevronRight, ChevronDown, Star, Clock, WifiOff, Pencil, Menu } from 'lucide-react';
import { useActiveIdentity } from '../../contexts/ActiveIdentityContext';
import { useAvatar } from '../../contexts/AvatarContext';
import { getAuthUser, clearAuth } from '../../lib/authUtils';
import { T } from '../sandbox/paTokens';
import { homeGamePageUrl } from '../../lib/home-games/urls';
import { applyWorldMenuDeck, getMenuConfigForPath, MenuIcons } from '../../config/hamburgerMenus';
import { getWorldMenuStyleVariables, resolveWorldMenu } from '../../config/worldMenuNavigation';

/**
 * NOTIFICATIONS IS THE TOP SETTING IN EVERY WORLD HUB DRAWER (2026-11-07).
 * Dan, verbatim: "THE TOP SETTING IN THE WORLD HUB HAMBURGER MENU NEEDS TO BE
 * 'NOTIFICATIONS'. CURRENTLY ITS NOT EVEN IN THE HAMBURGER MENU."
 * It is rendered by the drawer itself, above shortcuts, favourites, recents and
 * every config's items, so no page's menu config can push it down or leave it
 * out. It opens the notification settings screen (push on/off per device).
 */
export const NOTIFICATIONS_MENU_ROW = Object.freeze({
  id: 'notifications-settings',
  type: 'navigation',
  label: 'Notifications',
  href: '/hub/settings/notifications',
  description: 'Turn On Push Alerts For This Device',
  icon: MenuIcons.bell,
});
import SearchEverywhereRow from './SearchEverywhereRow';
import { openPageOverlay } from '../../stores/pageOverlayStore';
import { guideForPage, watchGuide } from '../../tutorials/pageGuideRoutes.mjs';
import { watchWorldTour } from '../../tutorials/useWorldTour';
import { getTutorialForPath, requestPageTutorial } from '../../tutorials';
import { usePush } from '../../contexts/PushContext';
import * as pushClient from '../../lib/push-client';
import { pushMenuState, PUSH_MENU_DESTINATIONS } from '../../lib/pushMenuState.mjs';
import { toast } from '../../stores/toastStore';
import {
  sanitizeFallbackMenuConfig,
  sanitizeProvidedMenuConfig,
  isAccountSettingsHref,
} from '../../config/fallbackMenuSafety.mjs';
import {
  evaluateWorldMenuActivation,
  getActiveWorldMenuHref,
  parseWorldMenuHref,
} from '../../lib/world-menu/navigationState.mjs';
import WorldCommandMenuBoundary from './WorldCommandMenuBoundary';
import { releaseMediaStreamOnLogout } from '../../lib/mediaStreamSingleton';
import { isAcademyRoute } from '../../lib/academy/academyHeaderSettings.mjs';
import InstallTutorialRow from './InstallTutorialRow';
import VipSignupMenuRow from './VipSignupMenuRow';

const InviteFriendsModal = dynamic(() => import('./InviteFriendsModal'), { ssr: false });
const GeevesMenuWidget = dynamic(() => import('./GeevesMenuWidget'), { ssr: false });
const ReportBugWidget = dynamic(() => import('./ReportBugWidget'), { ssr: false });
// Poker Academy course language and course settings. Loaded only on Academy
// pages (isAcademyRoute), so no other world downloads Academy code. The
// offline reader pack saves this chunk with every downloaded chapter
// (src/lib/build/academyReaderManifest.js).
const AcademyHeaderSettings = dynamic(() => import('../training/academy/AcademyHeaderSettings'), { ssr: false, loading: () => null });

const FALLBACK_AVATAR = '/default-avatar.png';

const FOCUSABLE =
  'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Club Arena / Commander are getServerSideProps SPAs — a client-side Next.js
 * transition into them leaves the app in a broken half-hydrated state, so they
 * need a real document load. Config items may also opt in with `hardNav: true`.
 */
const HARD_NAV_PREFIXES = ['/hub/club-arena', '/hub/commander'];
const needsHardNav = (item) =>
  !!item?.hardNav ||
  (typeof item?.href === 'string' && HARD_NAV_PREFIXES.some((p) => item.href.startsWith(p)));

/**
 * Notifications is a popup, not a destination. Matches the bare route and any
 * filtered variant (`/hub/notifications?filter=mentions`), and nothing else —
 * `/hub/settings/notifications` is a real settings page and must keep
 * navigating.
 */
const isNotificationsHref = (href) =>
  typeof href === 'string' &&
  (href === '/hub/notifications' || href.startsWith('/hub/notifications?'));

/** A click the browser has already promised to handle its own way. */
const isModifiedActivation = (e) =>
  !!e?.defaultPrevented ||
  (typeof e?.button === 'number' && e.button !== 0) ||
  !!e?.metaKey ||
  !!e?.ctrlKey ||
  !!e?.shiftKey ||
  !!e?.altKey;

const lsGet = (key, fallback) => {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch (_) {
    return fallback;
  }
};
const lsSet = (key, value) => {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* quota / private mode */ }
};

const ACTIONABLE = new Set(['navigation', 'action', 'toggle', 'grid']);
const labelOf = (item) => (typeof item?.label === 'string' ? item.label : '');
const matchesId = (item, id) => item?.id === id;
const looksLikeSignOut = (item) => /sign\s*out|log\s*out|logout/i.test(labelOf(item));

/**
 * Presentation-only mapping to Poker Near Me's painted command controls
 * (the PokerNearMeConsoleIcon names). Known destinations map by route, so a
 * reworded label cannot change the pictogram; anything else maps only on an
 * unambiguous word. When no painted pictogram means the same thing the row is
 * printed as text: returning null is deliberate, never a generic stand-in.
 */
const PNM_COMMAND_ICON_BY_ROUTE = Object.freeze({
  '/hub/poker-near-me/lobby': 'location',
  '/hub/poker-near-me/venues': 'directions',
  '/hub/poker-near-me/series': 'event-ticket',
  '/hub/poker-near-me/events': 'event-ticket',
  '/hub/poker-near-me/live-games': 'live-games',
  '/hub/poker-near-me/map': 'globe',
  '/hub/poker-near-me/saved': 'saved',
  '/hub/poker-near-me/roadtrip': 'roadtrip',
  '/hub/poker-near-me/alerts': 'alert',
  '/hub/poker-near-me/more': 'more',
  '/hub/poker-near-me/lobby?pod=gametrends': 'live-games',
  '/hub/poker-near-me/lobby?pod=peakheatmap': 'calendar',
  '/hub/poker-near-me/lobby?pod=compare': 'filter',
  '/hub/events-calendar': 'calendar',
  '/hub/daily-tournaments': 'trophy',
  '/hub/poker-tours': 'trophy',
  '/hub/poker-series': 'trophy',
  '/hub/series': 'trophy',
  '/hub/tours': 'trophy',
  '/hub/leaderboards': 'trophy',
  '/hub/home-games': 'home',
  '/hub/promotions': 'event-ticket',
});

function pokerNearMeCommandIcon(item) {
  const href = typeof item?.href === 'string' ? item.href.split('#')[0] : '';
  if (href) {
    const [path, query = ''] = href.split('?');
    const pod = /(?:^|&)pod=([^&]+)/.exec(query)?.[1];
    const routeIcon = (pod && PNM_COMMAND_ICON_BY_ROUTE[`${path}?pod=${pod}`])
      || PNM_COMMAND_ICON_BY_ROUTE[path.replace(/\/+$/, '')];
    if (routeIcon) return routeIcon;
  }
  const words = `${labelOf(item)} ${item?.description || ''}`.toLowerCase();
  if (/\bsearch\b/.test(words)) return 'search';
  if (/\b(?:saved|favou?rites?|bookmarks?)\b/.test(words)) return 'saved';
  if (/\b(?:alerts?|notifications?|geofence)\b/.test(words)) return 'alert';
  if (/\b(?:location|nearby|near me)\b/.test(words)) return 'location';
  if (/\b(?:newcomer|community|friends|players?)\b/.test(words)) return 'community';
  if (/\b(?:calendar|schedule|upcoming)\b/.test(words)) return 'calendar';
  if (/\bevents?\b/.test(words)) return 'event-ticket';
  if (/\b(?:tournaments?|series|tours?|leaderboards?)\b/.test(words)) return 'trophy';
  if (/\b(?:road ?trip|trip cost)\b/.test(words)) return 'roadtrip';
  if (/\b(?:live|cash) games?\b/.test(words)) return 'live-games';
  if (/\bhome games?\b/.test(words)) return 'home';
  if (/\bmaps?\b/.test(words)) return 'globe';
  if (/\breviews?\b/.test(words)) return 'review';
  return null;
}

/** Split a flat menu array into [{ label, items:[{item,index}] }] groups. */
function buildGroups(items) {
  const groups = [];
  let current = { key: '__top', label: null, items: [] };
  (items || []).forEach((item, index) => {
    if (item?.type === 'section') {
      if (current.items.length) groups.push(current);
      current = { key: `sec-${index}-${labelOf(item)}`, label: labelOf(item), items: [] };
    } else {
      current.items.push({ item, index });
    }
  });
  if (current.items.length) groups.push(current);
  return groups;
}

function countActionable(items) {
  return (items || []).reduce((n, item) => (ACTIONABLE.has(item?.type) ? n + 1 : n), 0);
}

/** Flatten every href-bearing entry (rows + grid tiles) so favourites resolve. */
function collectLinkables(items) {
  const out = [];
  (items || []).forEach((item) => {
    if (item?.type === 'navigation' && item.href) out.push(item);
    if (item?.type === 'grid') {
      (item.items || []).forEach((g) => {
        if (g?.href) out.push({ type: 'navigation', label: g.label, href: g.href, icon: g.icon, hardNav: g.hardNav });
      });
    }
  });
  return out;
}

function HamburgerMenuContent({
  isOpen,
  onClose,
  direction = 'left',
  theme = 'light',
  user = null,
  menuItems: providedMenuItems = [],
  showProfile = true,
  profileExtras = null,
  bottomLinks: providedBottomLinks = [],
  width = 320,
  shortcuts = null, // External shortcuts array: [{ id, name, avatar_url, href, isArena, page }]
  menuKey = null,   // Optional stable key for persisting collapse/favourite state
}) {
  const router = useRouter();
  const activeWorld = useMemo(
    () => resolveWorldMenu(router?.asPath || router?.pathname || ''),
    [router?.asPath, router?.pathname],
  );
  const commandMenuId = `sp-world-command-menu-${activeWorld?.id || 'global'}`;
  const isPokerNearMeMenu = activeWorld?.id === 'poker-near-me';
  // Poker Near Me prints its drawer on painted console art. Each icon slot is
  // a painted holder whose pictogram means what the row means, or the slot is
  // removed and the row is printed as text. Other worlds get no class at all.
  const pokerNearMeIconClass = (item) => (isPokerNearMeMenu
    ? `sp-command-item-icon sp-command-item-icon--${pokerNearMeCommandIcon(item) || 'text-only'}`
    : undefined);
  const worldAccent = activeWorld?.menuPalette?.accent || activeWorld?.accent || '#2e9bff';
  const isFacebookMenu = activeWorld?.menuPalette?.scheme === 'facebook';
  const worldMenuStyle = useMemo(
    () => getWorldMenuStyleVariables(activeWorld),
    [activeWorld],
  );
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [localUser, setLocalUser] = useState(null);
  const {
    switchToPersonal = () => {},
    switchToClub = () => {},
    isClubMode = false,
    clubPage = null,
    ownedPages = [],
  } = useActiveIdentity() || {};
  const { notifications = [] } = useAvatar() || {};
  const [globalThemeState, setGlobalThemeState] = useState(() => {
    if (typeof window !== 'undefined' && typeof window.__spThemeBridge?.getState === 'function') {
      return window.__spThemeBridge.getState();
    }
    if (typeof document !== 'undefined') {
      const ds = document.documentElement?.dataset || {};
      const m = ds.sdThemeMode === 'light' || ds.sdThemeMode === 'auto' ? ds.sdThemeMode : 'dark';
      return { mode: m, isDark: ds.sdTheme !== 'light' };
    }
    return { mode: 'dark', isDark: true };
  });
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (typeof window.__spThemeBridge?.getState === 'function') {
      setGlobalThemeState(window.__spThemeBridge.getState());
    }
    const onThemeState = (ev) => {
      const d = ev?.detail;
      if (d && typeof d.isDark === 'boolean') {
        setGlobalThemeState({ mode: d.mode || 'dark', isDark: d.isDark });
      }
    };
    window.addEventListener('sp-world-hub-theme-state', onThemeState);
    return () => window.removeEventListener('sp-world-hub-theme-state', onThemeState);
  }, []);
  const globalIsDark = globalThemeState.isDark;
  const globalThemeMode = globalThemeState.mode;
  const setGlobalTheme = useCallback((nextMode) => {
    if (typeof window !== 'undefined' && typeof window.__spThemeBridge?.setTheme === 'function') {
      window.__spThemeBridge.setTheme(nextMode);
    }
  }, []);

  const storeKey = menuKey || router?.pathname || 'default';

  const drawerRef = useRef(null);
  const closeBtnRef = useRef(null);
  const searchInputRef = useRef(null);
  const restoreFocusRef = useRef(null);
  const wasOpenRef = useRef(false);
  const navigationLockRef = useRef(null);
  const navigationTimerRef = useRef(null);

  const [query, setQuery] = useState('');
  const [editFavs, setEditFavs] = useState(false);
  const [favs, setFavs] = useState([]);
  const [recents, setRecents] = useState([]);
  const [collapseOverrides, setCollapseOverrides] = useState({});
  const [online, setOnline] = useState(true);
  const reduceMotion = usePrefersReducedMotion();
  // Latch: only mount the heavy in-drawer widgets once the menu has been opened.
  const [everOpened, setEverOpened] = useState(false);
  const [pendingHref, setPendingHref] = useState('');
  const [childDialogOpen, setChildDialogOpen] = useState(false);

  useEffect(() => { setLocalUser(getAuthUser()); }, []);
  useEffect(() => {
    if (isOpen) setEverOpened(true);
    else setQuery('');
  }, [isOpen]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('sp:world-command-menu-state', {
      detail: { id: commandMenuId, open: isOpen },
    }));
  }, [commandMenuId, isOpen]);

  useEffect(() => {
    navigationLockRef.current = null;
    setPendingHref('');
    if (navigationTimerRef.current) clearTimeout(navigationTimerRef.current);
  }, [router?.asPath, isOpen]);

  useEffect(() => () => {
    if (navigationTimerRef.current) clearTimeout(navigationTimerRef.current);
  }, []);

  const activeUser = user || localUser;
  const automaticConfig = useMemo(
    () => sanitizeFallbackMenuConfig(
      getMenuConfigForPath(router?.asPath || router?.pathname || '/', activeUser)
    ),
    [router?.asPath, router?.pathname, activeUser],
  );
  const usesAutomaticConfig = providedMenuItems.length === 0;
  const providedConfig = useMemo(
    () => sanitizeProvidedMenuConfig(
      applyWorldMenuDeck(
        { menuItems: providedMenuItems, bottomLinks: providedBottomLinks },
        activeWorld
      )
    ),
    [providedMenuItems, providedBottomLinks, activeWorld]
  );
  const menuItems = usesAutomaticConfig ? automaticConfig.menuItems : providedConfig.menuItems;
  const bottomLinks = usesAutomaticConfig ? automaticConfig.bottomLinks : providedConfig.bottomLinks;

  // ── Persisted state ───────────────────────────────────────────────────────
  useEffect(() => {
    setFavs(lsGet(`sp-menu-favs:${storeKey}`, []) || []);
    setCollapseOverrides(lsGet(`sp-menu-collapsed:${storeKey}`, {}) || {});
  }, [storeKey]);

  useEffect(() => {
    if (isOpen) setRecents(lsGet('sp-menu-recents', []) || []);
  }, [isOpen]);

  // ── Connectivity ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (typeof navigator === 'undefined') return undefined;
    setOnline(navigator.onLine !== false);
    const goOn = () => setOnline(true);
    const goOff = () => setOnline(false);
    window.addEventListener('online', goOn);
    window.addEventListener('offline', goOff);
    return () => {
      window.removeEventListener('online', goOn);
      window.removeEventListener('offline', goOff);
    };
  }, []);

  /**
   * SOVEREIGN LOGOUT — the one the user asked for, not a soft cache flush.
   *
   * 2026-09-04: "click the hamburger, click Log Out, it silently fails."
   * Two independent reasons, both fixed here:
   *
   * 1. THE SESSION BACKUP WAS NEVER CLEARED. This handler removed
   *    `smarter-poker-auth` but not `smarter-poker-auth-backup` (authUtils
   *    AUTH_BACKUP_KEY, 30-minute TTL). useRequireAuth refreshes that backup on
   *    every successful auth, so it is always fresh; ensureAuthReady then calls
   *    restoreSessionBackup() whenever the primary key is missing and copies
   *    the session straight back. The redirect to `/` fired, the backup was
   *    restored on the way in, and the user landed signed in — indistinguishable
   *    from the click doing nothing. clearAuth(true) is the only code path that
   *    drops the backup, the sb-*-auth-token keys and the sp_auth_confirmed
   *    fast-path flag together. It already existed; nothing live called it.
   *
   * 2. signOut REPORTS FAILURE BY RETURN VALUE, NOT BY THROWING. GoTrue
   *    resolves with { error } for anything that is not 401/403/404 — offline,
   *    5xx, a 429 — and on that path it returns before _removeSession(), so the
   *    JWT survives. A bare try/catch never fires. We no longer depend on
   *    signOut having cleared anything: the local clear below is what makes the
   *    sign-out real, and it runs on every path.
   */
  const signingOutRef = useRef(false);
  const handleLogout = useCallback(async () => {
    // A second tap while the first is in flight fired a second network call and
    // a second redirect. Latch it.
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    // Whose account state is being put away, read before the session goes.
    // Loaded on demand: this menu is inside the app shell's module budget.
    let accountState = null;
    let accountOwnerBefore = null;
    try {
      accountState = await import('../../lib/accountState.mjs');
      accountOwnerBefore = accountState.accountOwner() || accountState.sessionUserId();
      // Put the account's own state away now, while its owner is known: the
      // assistant thread, recent Diamond recipients, the request cache and the
      // rest. This does not depend on the sign-out call below succeeding.
      if (accountOwnerBefore) accountState.clearAccountStorage({ ownerId: accountOwnerBefore });
    } catch (_) {
      /* never block sign-out on a cleanup helper */
    }
    try {
      const { supabase } = await import('../../lib/supabase');
      // A logged-out browser must not keep this user's camera and mic open.
      // The stream is cached at module scope for the whole page session, so
      // signing out without this leaves it live until a full reload.
      try {
        releaseMediaStreamOnLogout();
      } catch (_) {
        /* never block sign-out on a cleanup helper */
      }
      const { error } = (await supabase.auth.signOut()) || {};
      if (error) console.warn('[HamburgerMenu] signOut reported:', error?.message || error);
    } catch (error) {
      const signOutError = error instanceof Error ? error.message : String(error);
      console.warn('Signout warning:', signOutError);
    } finally {
      // Runs whether or not the server round-trip worked. Order matters:
      // clearAuth(true) first so the backup is gone before anything can read it.
      try { clearAuth(true); } catch (_) {}
      ['sp-social-user', 'sp-vip-status', 'smarter-poker-auth', 'sp-cached-header-user',
        'sp-cached-settings-profile', 'sp-notif-count'].forEach((k) => {
        try { localStorage.removeItem(k); } catch (_) {}
      });
      // Cache Storage, IndexedDB and realtime channels are cleared before the
      // page is replaced, with a short ceiling so a slow browser cannot hold
      // the sign-out.
      try {
        if (accountState) {
          const { supabase } = await import('../../lib/supabase');
          await Promise.race([
            accountState.clearAccountCaches({ supabase }),
            new Promise((resolve) => setTimeout(resolve, 1500)),
          ]);
        }
      } catch (_) {
        /* never block sign-out on a cleanup helper */
      }
      // `/` is the public landing page (pages/index.js — no auth guard), so this
      // is a real destination, not a bounce. window.top throws a SecurityError
      // inside a cross-origin iframe.
      try { window.top.location.href = '/'; } catch (_) { window.location.href = '/'; }
    }
  }, []);

  // ── Modal keyboard boundary ───────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return undefined;
    const containOutsideKey = (e) => {
      if (
        drawerRef.current?.contains(e.target)
        || e.target?.closest?.('[data-world-command-child-dialog="true"]')
      ) return;
      // Until focus lands in the dialog, no page shortcut may act underneath
      // the modal. Escape still closes from that brief transition state.
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', containOutsideKey, true);
    return () => window.removeEventListener('keydown', containOutsideKey, true);
  }, [isOpen, onClose]);

  // ── Focus management ──────────────────────────────────────────────────────
  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
      if (typeof document !== 'undefined') {
        const activeElement = document.activeElement;
        restoreFocusRef.current = activeElement?.matches?.('[data-world-menu-trigger]')
          ? activeElement
          : document.querySelector('[data-world-menu-trigger="approved-header"]')
            || document.querySelector('[data-world-menu-trigger="route-fallback"]')
            || activeElement;
      }
      const t = setTimeout(() => { try { closeBtnRef.current?.focus(); } catch (_) {} }, 60);
      return () => clearTimeout(t);
    }
    // A closed drawer also renders on initial page load. Do not treat that
    // first render as a close event: focusing the menu trigger here steals
    // focus from route-owned status messages, dialogs, and form controls.
    if (!wasOpenRef.current) return undefined;
    wasOpenRef.current = false;
    const prev = restoreFocusRef.current;
    restoreFocusRef.current = null;
    const focusTarget = prev?.isConnected
      ? prev
      : document.querySelector('[data-world-menu-trigger="approved-header"]')
        || document.querySelector('[data-world-menu-trigger="route-fallback"]');
    // The inert-isolation effect is declared later and restores the page after
    // this effect runs. Defer focus by one frame so browsers do not reject a
    // focus request against a trigger that is still inert during cleanup.
    const restoreFrame = window.requestAnimationFrame(() => {
      if (focusTarget && typeof focusTarget.focus === 'function') {
        try { focusTarget.focus(); } catch (_) {}
      }
    });
    setQuery('');
    setEditFavs(false);
    return () => window.cancelAnimationFrame(restoreFrame);
  }, [isOpen]);

  const trapTab = useCallback((e) => {
    // The dialog is a keyboard event boundary. Let controls receive their key
    // first, then prevent window-level shortcuts on Reels, Messenger, and the
    // Social feed from mutating the obscured page.
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose?.();
      return;
    }
    if (e.key !== 'Tab' || !drawerRef.current) return;
    const nodes = Array.from(drawerRef.current.querySelectorAll(FOCUSABLE))
      .filter((n) => n.offsetParent !== null || n === document.activeElement);
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }, [onClose]);

  // ── Swipe-to-close (axis aware, ignores horizontal scrollers) ─────────────
  const touchStartRef = useRef(null);
  const handleTouchStart = (e) => {
    if (e.target?.closest?.(
      '[data-hscroll], a, button, input, textarea, select, [role="button"], [contenteditable="true"]'
    )) {
      touchStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };
  const handleTouchEnd = (e) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = start.x - t.clientX;
    const dy = Math.abs(start.y - t.clientY);
    if (Math.abs(dx) < 60 || Math.abs(dx) < dy * 1.5) return; // not a decisive horizontal swipe
    if (direction === 'left' && dx > 0) onClose?.();
    if (direction === 'right' && dx < 0) onClose?.();
  };
  const handleTouchCancel = () => {
    touchStartRef.current = null;
  };

  // ── Body scroll lock (iOS-safe, restores the original inline values) ──────
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return undefined;
    const body = document.body;
    const prev = {
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
      overflow: body.style.overflow,
    };
    const y = window.scrollY || window.pageYOffset || 0;
    body.style.position = 'fixed';
    body.style.top = `-${y}px`;
    body.style.width = '100%';
    body.style.overflow = 'hidden';
    return () => {
      body.style.position = prev.position;
      body.style.top = prev.top;
      body.style.width = prev.width;
      body.style.overflow = prev.overflow;
      window.scrollTo(0, y);
    };
  }, [isOpen]);

  // A modal dialog must remove the obscured page from sequential and virtual
  // navigation, not merely paint a backdrop over it. The drawer can live deep
  // inside a page-owned header, so isolate sibling branches at every ancestor
  // and restore their exact prior attributes on close. Global prompts can mount
  // asynchronously after the drawer opens (the page-tutorial offer is one real
  // example), so keep the branch boundary current for the lifetime of the modal.
  useEffect(() => {
    if (!isOpen || !drawerRef.current || typeof document === 'undefined') return undefined;
    const changes = new Map();
    const isolateBranches = () => {
      let branch = drawerRef.current;
      while (branch?.parentElement) {
        const parent = branch.parentElement;
        for (const sibling of parent.children) {
          if (
            sibling === branch
            || sibling.classList?.contains('sp-command-backdrop')
            || sibling.matches?.('[data-world-command-child-overlay="true"]')
            || sibling.matches?.('[data-world-command-child-dialog="true"]')
          ) continue;
          if (!changes.has(sibling)) {
            changes.set(sibling, {
              inert: sibling.hasAttribute('inert'),
              ariaHidden: sibling.getAttribute('aria-hidden'),
            });
          }
          sibling.setAttribute('inert', '');
          sibling.setAttribute('aria-hidden', 'true');
        }
        if (parent === document.body) break;
        branch = parent;
      }
    };
    isolateBranches();
    const branchObserver = new MutationObserver(isolateBranches);
    branchObserver.observe(document.body, { childList: true, subtree: true });
    return () => {
      branchObserver.disconnect();
      for (const [element, { inert, ariaHidden }] of changes) {
        if (!element.isConnected) continue;
        if (!inert) element.removeAttribute('inert');
        if (ariaHidden === null) element.removeAttribute('aria-hidden');
        else element.setAttribute('aria-hidden', ariaHidden);
      }
    };
  }, [isOpen]);

  // ── Palette ───────────────────────────────────────────────────────────────
  // NOTE: the 'light' and 'dark' objects are consumed by other worlds — do not
  // change them. 'pa' is the Neon Slate branch (PA_DESIGN_SPEC v1 §1).
  const colors = useMemo(() => {
    if (!isPokerNearMeMenu && globalIsDark) {
      return {
        bg: '#041122', text: '#f4f8ff', textSec: '#bddcf6', border: '#516f90',
        blue: '#68c5ff', blueHover: '#247bd6', cardBg: '#091d37',
        hoverBg: '#124689', tileBg: '#071a32', inputBg: '#041022', danger: '#ffb4b4',
      };
    }
    if (theme === 'light' || isFacebookMenu || !globalIsDark) {
      return {
        bg: '#FFFFFF', text: '#0B1C2E', textSec: '#334D68', border: '#C2D3E4',
        blue: worldAccent, blueHover: activeWorld?.menuPalette?.accentPressed || '#0C4796',
        cardBg: '#EDF3F9', hoverBg: '#E4EFFB',
        tileBg: '#FFFFFF', inputBg: '#EDF3F9', danger: '#B91C1C',
      };
    }
    if (theme === 'pa' && !activeWorld) {
      return {
        bg: T.bg, text: T.text, textSec: T.textMuted, border: T.border,
        blue: T.accent, blueHover: T.accentPress, cardBg: T.surface,
        hoverBg: 'rgba(69,153,255,0.12)', tileBg: T.surface, inputBg: T.surface2,
        danger: T.danger,
      };
    }
    const palette = activeWorld?.menuPalette;
    return {
      bg: palette?.canvas || '#03070b', text: palette?.text || '#edf4fb',
      textSec: palette?.muted || '#8b9aaa', border: palette?.border || 'rgba(174, 194, 212, 0.24)',
      blue: worldAccent, blueHover: palette?.accentPressed || worldAccent,
      cardBg: palette?.panel || 'rgba(12, 19, 26, 0.96)',
      hoverBg: palette?.tileActive || `${worldAccent}18`,
      tileBg: palette?.tile || 'linear-gradient(145deg, rgba(25, 34, 43, 0.96), rgba(4, 8, 12, 0.98))',
      inputBg: palette?.canvasRaised || 'rgba(2, 6, 10, 0.94)', danger: '#ff697f',
    };
  }, [theme, worldAccent, isFacebookMenu, activeWorld, globalIsDark, isPokerNearMeMenu]);

  // ── Derived menu structure ────────────────────────────────────────────────
  const actionableCount = useMemo(() => countActionable(menuItems), [menuItems]);
  const showSearch = Boolean(activeWorld) || actionableCount > 12;
  const autoCollapse = actionableCount > 20;
  const groups = useMemo(() => buildGroups(menuItems), [menuItems]);
  const linkables = useMemo(() => collectLinkables(menuItems), [menuItems]);
  const currentPath = router?.asPath || '';
  const activeMenuHref = useMemo(
    () => getActiveWorldMenuHref(currentPath, linkables),
    [currentPath, linkables],
  );

  const groupHasActiveRoute = useCallback(
    (group) => group.items.some(({ item }) => item?.href && item.href === activeMenuHref),
    [activeMenuHref],
  );

  const isCollapsed = useCallback((group, groupIdx) => {
    if (!group.label) return false;
    if (Object.prototype.hasOwnProperty.call(collapseOverrides, group.label)) {
      return !!collapseOverrides[group.label];
    }
    if (!autoCollapse) return false;
    // Long menus (>20 rows) open with only the first two sections expanded so
    // the drawer is scannable on a 667px screen; everything else is one tap or
    // one search away, and the choice persists per menu.
    const firstLabeled = groups.findIndex((g) => g.label);
    if (firstLabeled >= 0 && groupIdx <= firstLabeled + 1) return false;
    return !groupHasActiveRoute(group);
  }, [collapseOverrides, autoCollapse, groups, groupHasActiveRoute]);

  const toggleSection = (label, collapsed) => {
    setCollapseOverrides((prev) => {
      const wasCollapsed = Object.prototype.hasOwnProperty.call(prev, label)
        ? !!prev[label]
        : collapsed;
      const next = { ...prev, [label]: !wasCollapsed };
      lsSet(`sp-menu-collapsed:${storeKey}`, next);
      return next;
    });
  };

  const toggleFav = (href) => {
    if (!href) return;
    setFavs((prev) => {
      const next = prev.includes(href) ? prev.filter((h) => h !== href) : [...prev, href].slice(-8);
      lsSet(`sp-menu-favs:${storeKey}`, next);
      return next;
    });
  };

  const rememberRecent = useCallback((item) => {
    if (!item?.href) return;
    // Help learns which screen it was opened from (src/lib/guides/helpContext.mjs).
    rememberHelpOrigin(item.href);
    // Settings has exactly one door, the footer link (fallbackMenuSafety).
    if (isAccountSettingsHref(item.href)) return;
    const entry = { href: item.href, label: labelOf(item) };
    if (!entry.label) return;
    const next = [entry, ...(lsGet('sp-menu-recents', []) || []).filter((r) => r?.href !== entry.href)]
      .slice(0, 5);
    lsSet('sp-menu-recents', next);
    setRecents(next);
  }, []);

  const isHubHome = router?.pathname === '/hub';
  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const out = [];
    (menuItems || []).forEach((item, index) => {
      if (item?.type === 'grid') {
        (item.items || []).forEach((g, gi) => {
          if (`${labelOf(g)} ${g?.description || ''}`.toLowerCase().includes(q)) {
            out.push({
              item: { type: g.href ? 'navigation' : 'action', label: g.label, href: g.href, icon: g.icon, onClick: g.onClick, hardNav: g.hardNav },
              index: `g-${index}-${gi}`,
            });
          }
        });
        return;
      }
      if (!ACTIONABLE.has(item?.type)) return;
      if (`${labelOf(item)} ${item?.description || ''}`.toLowerCase().includes(q)) out.push({ item, index });
    });
    if (!isHubHome) return out;
    return mergeHubMenuResults(q, out, getOwnerOnlyHiddenCardIds(activeUser?.id),
      action => openHubAction(action, { openClubCommander, openPageOverlay }));
  }, [query, menuItems, isHubHome, activeUser?.id]);

  const favItems = useMemo(
    () => favs.filter((href) => !isAccountSettingsHref(href))
      .map((href) => linkables.find((l) => l.href === href) || (isHubHome && hubFavorite(href))).filter(Boolean),
    [favs, linkables, isHubHome],
  );

  const recentItems = useMemo(
    () => (recents || [])
      .filter((r) => r?.href && parseWorldMenuHref(r.href).pathname !== parseWorldMenuHref(currentPath).pathname)
      // A Settings visit recorded before 2026-11-05 must not reappear as a
      // second way into Settings (Dan: remove all the duplicate ways in).
      .filter((r) => !isAccountSettingsHref(r.href))
      .filter((r, index, rows) => r.href !== NOTIFICATIONS_MENU_ROW.href
        && !favs.includes(r.href)
        && !linkables.some((entry) => entry.href === r.href)
        && !bottomLinks.some((entry) => entry.href === r.href)
        && rows.findIndex((entry) => entry.href === r.href) === index)
      .slice(0, 4),
    [recents, currentPath, favs, linkables, bottomLinks],
  );

  // Offline is ADVISORY, not a lock. This is an installed PWA: the service
  // worker serves cached routes, so hard-disabling every link offline made the
  // whole menu dead. Destinations that genuinely need the network opt in with
  // `requiresNetwork: true` and only those are blocked.
  const isBlockedOffline = useCallback(
    (item) => !online && !!item?.requiresNetwork,
    [online],
  );

  const beginNavigation = useCallback((event, item) => {
    const decision = evaluateWorldMenuActivation({
      event,
      href: item?.href,
      lock: navigationLockRef.current,
    });
    if (!decision.allow) {
      event?.preventDefault?.();
      return decision;
    }
    if (decision.modified) return decision;

    navigationLockRef.current = decision.nextLock;
    setPendingHref(item?.href || '');
    if (navigationTimerRef.current) clearTimeout(navigationTimerRef.current);
    navigationTimerRef.current = setTimeout(() => {
      navigationLockRef.current = null;
      setPendingHref('');
    }, 1_200);
    return decision;
  }, []);

  // ── Row renderers ─────────────────────────────────────────────────────────
  const rowBase = {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    width: '100%',
    minHeight: 52,
    padding: '8px 16px',
    boxSizing: 'border-box',
    textDecoration: 'none',
    background: 'transparent',
    border: 'none',
    borderRadius: 8,
    fontFamily: 'inherit',
    fontSize: 15,
    textAlign: 'left',
    cursor: 'pointer',
  };

  const renderNavigation = (item, key) => {
    const isCurrent = item.href && item.href === activeMenuHref;
    const pinned = favs.includes(item.href);
    const disabled = isBlockedOffline(item);
    const content = (
      <>
        {/* Reserve the icon slot so every label shares one left edge */}
        <span
          aria-hidden="true"
          className={pokerNearMeIconClass(item)}
          style={{ width: 24, height: 24, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: item.danger ? colors.danger : 'inherit' }}
        >
          {item.icon || null}
        </span>
        <span className="sp-menu-row-copy" style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>{item.label}</span>
          {item.description ? (
            <span className="sp-menu-description" style={{ display: 'block', marginTop: 3, color: colors.textSec, fontSize: 11, lineHeight: 1.3 }}>
              {item.description}
            </span>
          ) : null}
        </span>
        {item.badge ? (
          <span
            style={{
              background: colors.blue, color: '#fff', borderRadius: 10,
              minWidth: 20, height: 20, padding: '0 6px',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 12, fontWeight: 700, flexShrink: 0,
            }}
          >
            {Number(item.badge) > 99 ? '99+' : item.badge}
          </span>
        ) : null}
        {editFavs ? (
          <Star
            size={18}
            aria-hidden="true"
            fill={pinned ? colors.blue : 'none'}
            color={pinned ? colors.blue : colors.textSec}
          />
        ) : (
          <ChevronRight size={16} aria-hidden="true" color={colors.textSec} />
        )}
      </>
    );

    const style = {
      ...rowBase,
      color: item.danger ? colors.danger : colors.text,
      background: isCurrent && !editFavs ? colors.hoverBg : 'transparent',
      opacity: disabled ? 0.45 : 1,
      ...(item.danger ? { marginTop: 8, borderTop: `1px solid ${colors.border}`, borderRadius: 0, paddingTop: 16 } : null),
    };

    const onActivate = (e) => {
      if (editFavs) {
        e.preventDefault();
        toggleFav(item.href);
        return;
      }
      if (disabled) { e.preventDefault(); return; }
      /**
       * NOTIFICATIONS OPENS A POPUP (Dan, 2026-09-02): "IT SHOULDN'T OPEN TO
       * ITS OWN PAGE, IT SHOULD CREATE A 'FULL SCREEN POP UP' SO YOU STAY ON
       * THE PAGE YOU WERE ON." Intercepted here, in the shared row handler, so
       * every notifications entry in every menu config behaves the same — there
       * are four of them across two menus (All / Mentions / Friend Requests /
       * the world-menu row), and pinning the behaviour to one of them is how
       * the header and the footer ended up disagreeing in the first place.
       *
       * The filtered variants keep their query string, so "Mentions" opens the
       * popup already filtered. A modified click still loads the page in a new
       * tab, which is why this runs only for a plain left click.
       */
      if (isNotificationsHref(item.href) && !isModifiedActivation(e)) {
        e.preventDefault();
        openPageOverlay('notifications', { url: item.href });
        rememberRecent(item);
        onClose?.();
        return;
      }
      const activation = beginNavigation(e, item);
      if (!activation.allow || activation.modified) return;
      if (item.onClick) item.onClick();
      rememberRecent(item);
      onClose?.();
    };

    const aria = {
      'aria-current': isCurrent ? 'page' : undefined,
      'aria-disabled': disabled ? 'true' : undefined,
      'aria-busy': pendingHref === item.href ? 'true' : undefined,
      'data-command-pending': pendingHref === item.href ? 'true' : undefined,
      'data-command-pinned': isPokerNearMeMenu && editFavs ? (pinned ? 'true' : 'false') : undefined,
      'aria-label': editFavs
        ? `${pinned ? 'Unpin' : 'Pin'} ${item.label}`
        : (item.badge ? `${item.label}, ${item.badge} new` : undefined),
    };

    if (editFavs) {
      return (
        <button key={key} type="button" className="sp-menu-row" style={style} onClick={onActivate} {...aria}>
          {content}
        </button>
      );
    }
    if (needsHardNav(item)) {
      return (
        <a key={key} href={item.href} className="sp-menu-row" style={style} onClick={onActivate} {...aria}>
          {content}
        </a>
      );
    }
    return (
      <Link key={key} href={item.href} prefetch={false} className="sp-menu-row" style={style} onClick={onActivate} {...aria}>
        {content}
      </Link>
    );
  };

  const renderMenuItem = (item, key) => {
    switch (item?.type) {
      case 'navigation':
        if (!item.href) return null;
        return renderNavigation(item, key);

      case 'toggle': {
        const isUnavailable = typeof item.onChange !== 'function';
        if (isUnavailable) return null;
        const hintId = item.hint ? `sp-hint-${String(key).replace(/[^a-zA-Z0-9]/g, '')}` : undefined;
        return (
          <button
            key={key}
            type="button"
            role="switch"
            aria-checked={!!item.checked}
            aria-label={item.label}
            aria-describedby={hintId}
            className="sp-menu-row"
            onClick={() => item.onChange(!item.checked)}
            style={{ ...rowBase, color: colors.text, alignItems: 'center' }}
          >
            <span
              aria-hidden="true"
              className={pokerNearMeIconClass(item)}
              style={{ width: 24, height: 24, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              {item.icon || null}
            </span>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 15, fontWeight: 500 }}>{item.label}</span>
              {item.hint ? (
                <span id={hintId} style={{ fontSize: 12, lineHeight: 1.35, color: colors.textSec }}>
                  {item.hint}
                </span>
              ) : null}
            </span>
            {isPokerNearMeMenu ? (
              <span className="sp-command-switch-state" data-state={item.checked ? 'on' : 'off'} aria-hidden="true">
                {item.checked ? 'On' : 'Off'}
              </span>
            ) : (
            <span
              aria-hidden="true"
              style={{
                width: 52, height: 28, borderRadius: 999, padding: 2, flexShrink: 0,
                backgroundColor: item.checked ? '#0369a1' : '#64748b',
                transition: reduceMotion ? 'none' : 'background-color .2s ease',
                display: 'flex', alignItems: 'center', boxSizing: 'border-box',
              }}
            >
              <span
                style={{
                  width: 24, height: 24, borderRadius: '50%', backgroundColor: '#fff',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                  transform: item.checked ? 'translateX(24px)' : 'translateX(0)',
                  transition: reduceMotion ? 'none' : 'transform .2s ease',
                }}
              />
            </span>
            )}
          </button>
        );
      }

      case 'action': {
        const isStub = typeof item.onClick !== 'function' && !item.openInviteModal && !item.href;
        if (isStub) return null;
        const isFlat = item.variant === 'flat' || item.noBorder;
        return (
          <button
            key={key}
            type="button"
            className="sp-menu-row"
            data-menu-primary={item.primary || undefined}
            onClick={() => {
              if (item.openInviteModal) {
                onClose?.();
                setShowInviteModal(true);
                return;
              }
              if (typeof item.onClick === 'function') item.onClick();
              if (item.closeOnClick !== false) onClose?.();
            }}
            style={{
              ...rowBase,
              padding: isFlat ? '10px 0' : '8px 16px',
              background: item.primary ? colors.blue : 'transparent',
              border: item.primary || isFlat ? '1px solid transparent' : `1px solid ${colors.border}`,
              borderRadius: isFlat ? 0 : 8,
              color: item.primary ? '#fff' : colors.text,
              cursor: 'pointer',
            }}
          >
            <span
              aria-hidden="true"
              className={pokerNearMeIconClass(item)}
              style={{ width: 24, height: 24, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              {item.icon || null}
            </span>
            <span style={{ flex: 1, minWidth: 0, textAlign: 'left', fontWeight: 500 }}>{item.label}</span>
          </button>
        );
      }

      case 'divider':
        return <div key={key} style={{ height: 1, background: colors.border, margin: '12px 16px' }} />;

      case 'grid': {
        const activeGridHref = getActiveWorldMenuHref(currentPath, item.items || []);
        return (
          <div
            key={key}
            data-menu-columns={item.columns || 2}
            data-world-primary-commands={item.worldPrimary ? activeWorld?.id : undefined}
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${item.columns || 2}, minmax(0, 1fr))`,
              gap: 8,
              padding: '0 16px',
              marginBottom: 16,
            }}
          >
            {(item.items || []).map((gridItem, gridIndex) => {
              const isCurrentGridItem = Boolean(gridItem.href && gridItem.href === activeGridHref);
              const isPendingGridItem = Boolean(gridItem.href && gridItem.href === pendingHref);
              const tileStyle = {
                display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
                justifyContent: 'center', gap: 6,
                minHeight: 84, padding: '12px 11px', minWidth: 0,
                background: colors.tileBg, borderRadius: 3, textDecoration: 'none',
                border: `1px solid ${colors.border}`, color: colors.text,
                fontSize: 14, fontWeight: 600, textAlign: 'left', cursor: 'pointer',
                boxSizing: 'border-box', fontFamily: 'inherit',
              };
              const iconSlot = (gridItem.icon || isPokerNearMeMenu) ? (
                <span
                  aria-hidden="true"
                  className={pokerNearMeIconClass(gridItem)}
                  style={{ width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  {gridItem.icon || null}
                </span>
              ) : null;
              const labelSlot = (
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: colors.text, lineHeight: 1.2, overflowWrap: 'anywhere' }}>
                    {gridItem.label}
                  </span>
                  {gridItem.description && gridItem.description !== gridItem.label ? (
                    <span className="sp-grid-description" style={{ display: 'block', marginTop: 4, color: colors.textSec, fontSize: 10, lineHeight: 1.25 }}>
                      {gridItem.description}
                    </span>
                  ) : null}
                </span>
              );

              if (!gridItem.href) {
                const stub = typeof gridItem.onClick !== 'function';
                if (stub) return null;
                return (
                  <button
                    key={gridIndex}
                    type="button"
                    className="sp-grid-tile"
                    onClick={() => {
                      gridItem.onClick();
                      onClose?.();
                    }}
                    style={{ ...tileStyle, cursor: 'pointer' }}
                  >
                    {iconSlot}
                    {labelSlot}
                  </button>
                );
              }

              const tileBlocked = isBlockedOffline(gridItem);
              const onTile = (e) => {
                if (tileBlocked) { e.preventDefault(); return; }
                const activation = beginNavigation(e, gridItem);
                if (!activation.allow || activation.modified) return;
                if (gridItem.onClick) gridItem.onClick();
                rememberRecent(gridItem);
                onClose?.();
              };
              if (needsHardNav(gridItem)) {
                return (
                  <a key={gridIndex} href={gridItem.href} className="sp-grid-tile" style={{ ...tileStyle, opacity: tileBlocked ? 0.45 : 1 }} onClick={onTile} aria-disabled={tileBlocked ? 'true' : undefined} aria-current={isCurrentGridItem ? 'page' : undefined} aria-busy={isPendingGridItem ? 'true' : undefined} data-command-target={gridItem.href} data-command-pending={isPendingGridItem ? 'true' : undefined}>
                    {iconSlot}
                    {labelSlot}
                  </a>
                );
              }
              return (
                <Link
                  key={gridIndex}
                  href={gridItem.href}
                  prefetch={false}
                  className="sp-grid-tile"
                  style={{ ...tileStyle, opacity: tileBlocked ? 0.45 : 1 }}
                  onClick={onTile}
                  aria-disabled={tileBlocked ? 'true' : undefined}
                  aria-current={isCurrentGridItem ? 'page' : undefined}
                  aria-busy={isPendingGridItem ? 'true' : undefined}
                  data-command-target={gridItem.href}
                  data-command-pending={isPendingGridItem ? 'true' : undefined}
                >
                  {iconSlot}
                  {labelSlot}
                </Link>
              );
            })}
          </div>
        );
      }

      default:
        return null;
    }
  };

  const renderSectionTitle = (label, extra = null) => (
    <div style={{ padding: '16px 16px 8px', display: 'flex', alignItems: 'center', gap: 8 }}>
      <span
        style={{
          fontSize: 13, fontWeight: 700, color: colors.textSec, margin: 0,
          textTransform: 'uppercase', letterSpacing: '0.6px', flex: 1, minWidth: 0,
        }}
      >
        {label}
      </span>
      {extra}
    </div>
  );

  // ── Turn On Notifications (Dan 2026-10-31, "ADDED BACK IN GLOBALLY") ──────
  // One row in every hamburger menu for a signed-in user whose device can take
  // push and is not receiving it yet (src/lib/pushMenuState.js). Re-read each
  // time the menu opens: permission and the subscription change elsewhere.
  const push = usePush();
  const [pushRow, setPushRow] = useState(null);
  useEffect(() => {
    if (!isOpen || !getAuthUser()) { setPushRow(null); return undefined; }
    let live = true;
    pushMenuState(pushClient).then((state) => { if (live) setPushRow(state); }).catch(() => { if (live) setPushRow(null); });
    return () => { live = false; };
  }, [isOpen, push.isSubscribed, push.permission]);
  const turnOnNotifications = useCallback(() => {
    if (pushRow !== 'ask') {
      if (typeof onClose === 'function') onClose();
      router.push(PUSH_MENU_DESTINATIONS[pushRow] || '/hub/settings/notifications');
      return;
    }
    // DELIBERATE: subscribe() calls enablePush() before anything is awaited.
    // iOS only shows its permission prompt inside the tap itself.
    const pending = push.subscribe();
    if (typeof onClose === 'function') onClose();
    Promise.resolve(pending).then((result) => {
      if (result?.ok) toast.success('Notifications Are On For This Device');
      else if (pushClient.notificationPermission() === 'denied') toast.error('Notifications Are Blocked. Allow Them In Your Browser Site Settings.');
      else toast.error(result?.error || 'Notifications Could Not Be Turned On. Try Settings, Notifications.');
    }).catch(() => toast.error('Notifications Could Not Be Turned On. Try Settings, Notifications.'));
  }, [push, pushRow, onClose, router]);

  // ── Bottom links (single source of truth for sign-out) ────────────────────
  const finalLinks = useMemo(() => {
    const links = [...(bottomLinks || [])];
    if (pushRow && !links.some((i) => matchesId(i, 'turn-on-notifications'))) {
      links.unshift({
        id: 'turn-on-notifications',
        label: 'Turn On Notifications',
        action: true,
        onClick: turnOnNotifications,
        icon: (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
        ),
      });
    }
    // Page tutorials (Dan 2026-09-03) are hidden by default, here: one row
    // above Log Out on every route that has a tour in src/tutorials.
    if (router?.pathname === '/hub' && router.query?.section === 'training') {
      links.unshift({
        id: 'commander-tutorial',
        label: 'Club Commander Tutorial',
        action: true,
        onClick: () => { onClose?.(); watchGuide('club-commander'); },
        icon: MenuIcons.help,
      });
    }
    const pageTutorial = getTutorialForPath(router?.asPath || router?.pathname || '');
    if (pageTutorial && !links.some((i) => matchesId(i, 'page-tutorial'))) {
      links.unshift({
        id: 'page-tutorial',
        label: 'Page Tutorial',
        action: true,
        onClick: () => {
          if (typeof onClose === 'function') onClose();
          requestPageTutorial();
        },
        icon: (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
          </svg>
        ),
      });
    }
    // A row only counts as "there is already a sign-out here" if it can
    // actually sign the user out. Matching on the label alone was a live
    // foot-gun: a config row labelled "Log Out" with no handler would suppress
    // the working row below AND then be dropped by the stub guard at render, so
    // the drawer would ship with no Log Out at all. Nothing in MENU_CONFIGS
    // does this today — which is exactly why it would have gone unnoticed.
    const isWiredSignOut = (i) =>
      (matchesId(i, 'sign-out') || looksLikeSignOut(i)) &&
      (typeof i?.onClick === 'function' || typeof i?.href === 'string');
    const hasSignOut = [...links, ...(menuItems || [])].some(isWiredSignOut);
    if (!hasSignOut) {
      links.push({
        id: 'sign-out',
        label: 'Log Out',
        action: true,
        onClick: handleLogout,
        icon: (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        ),
      });
    }
    return links;
  }, [bottomLinks, menuItems, handleLogout, router?.asPath, router?.pathname, onClose, pushRow, turnOnNotifications]);

  const shortcutItems = useMemo(() => {
    if (shortcuts && shortcuts.length > 0) return shortcuts;
    return (ownedPages || []).map((p) => ({
      id: p.id,
      name: p.name,
      avatar_url: p.avatar_url,
      href:
        p.page_type === 'home_game'
          // audit 2026-08-14: `p.slug || p.id` pushed a social_pages.id into
          // the slug-only route — a 404. homeGamePageUrl falls back to
          // /hub/social-pages/<id>, which SSR-resolves and redirects.
          ? homeGamePageUrl(p)
          : p.page_type === 'club'
            ? '/hub/commander'
            : `/hub/social-pages/${p.id}`,
      isArena: p.page_type === 'club',
      page: p,
    }));
  }, [shortcuts, ownedPages]);

  const searching = !!(searchResults && query.trim());
  const pageGuide = guideForPage(router?.pathname);
  const watchLabel = isHubHome
    ? (!router?.query?.section ? 'World Hub' : null)
    : pageGuide?.title;
  const showInstall = !searching || 'install the web app install app iphone android watch tutorial geeves home screen safari chrome'.includes(query.trim().toLowerCase());
  const showWatch = watchLabel && (!searching ||
    ('watch tutorial replay tour geeves ' + watchLabel).toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <>
      {/* Backdrop — always mounted so it can fade in step with the drawer */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className="sp-command-backdrop"
        data-responsive-composition={isFacebookMenu ? 'preserved' : 'adaptive'}
        style={{
          position: 'fixed', inset: 0, background: 'rgba(0, 2, 5, 0.86)',
          zIndex: 10099,
          opacity: isOpen ? 1 : 0,
          pointerEvents: isOpen ? 'auto' : 'none',
          visibility: isOpen ? 'visible' : 'hidden',
          transition: reduceMotion ? 'none' : 'opacity .3s ease, visibility .3s ease',
        }}
      />

      {/* Drawer */}
      <div
        id={commandMenuId}
        ref={drawerRef}
        className="sp-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`${activeWorld?.label || 'Smarter.Poker'} Command Menu`}
        aria-hidden={childDialogOpen ? 'true' : undefined}
        inert={childDialogOpen ? '' : undefined}
        aria-busy={pendingHref ? 'true' : 'false'}
        data-menu-finish={isPokerNearMeMenu ? undefined : globalIsDark ? 'navy' : 'silver'}
        data-world-command-menu={activeWorld?.id || 'global'}
        data-pnm-console={isPokerNearMeMenu ? 'painted-command-drawer-v1' : undefined}
        data-world-menu-scheme={activeWorld?.menuPalette?.scheme || 'global'}
        data-world-menu-texture={activeWorld?.menuPalette?.texture || 'none'}
        data-direction={direction}
        data-open={isOpen ? 'true' : 'false'}
        data-responsive-composition={isFacebookMenu ? 'preserved' : 'adaptive'}
        data-menu-symbol="hamburger"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        onKeyDown={trapTab}
        style={{
          position: 'fixed',
          top: 0,
          // `bottom: 0` is the load-bearing constraint. Engines without `dvh`
          // (iOS Safari < 15.4, Chrome < 108) drop the height declaration
          // entirely, and a fixed element with height:auto never scrolls — the
          // Geeves widget, Report Bug and Log Out became unreachable.
          bottom: 0,
          [direction]: 0,
          width: '100%',
          maxWidth: `min(${Math.max(width, 400)}px, 100vw)`,
          height: '100dvh',
          maxHeight: '100dvh',
          background: colors.bg,
          borderRight: direction === 'left' ? `1px solid ${colors.border}` : 0,
          borderLeft: direction === 'right' ? `1px solid ${colors.border}` : 0,
          boxShadow:
            direction === 'left' ? '2px 0 10px rgba(0,0,0,0.2)' : '-4px 0 20px rgba(0, 0, 0, 0.5)',
          zIndex: 10100,
          transform: isOpen
            ? 'translateX(0)'
            : direction === 'left'
              ? 'translateX(-100%)'
              : 'translateX(100%)',
          transition: reduceMotion ? 'none' : 'transform 0.3s ease',
          display: 'flex',
          flexDirection: 'column',
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          WebkitOverflowScrolling: 'touch',
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingBottom: 'calc(88px + env(safe-area-inset-bottom, 0px))',
          // When closed, remove from hit-testing entirely so the off-screen
          // fixed drawer cannot capture wheel events on desktop.
          pointerEvents: isOpen ? 'auto' : 'none',
          visibility: isOpen ? 'visible' : 'hidden',
          ...worldMenuStyle,
        }}
      >
        {/* World command identity and utilities. THE SYMBOL IS THE HAMBURGER
            (Dan 2026-09-05: "hamburger menu of the World Hub lobby has the 6
            dots, instead of the hamburger menu icon when you click on it from
            the lobby. The open hamburger menu displays it").

            It used to be a six-node command grid. That was defensible while the
            grid was read as a "world command" mark rather than a menu icon, but
            it is the only icon in the drawer's header and it sits exactly where
            the control that opened the drawer was - so it reads as that
            control, wearing the wrong face. The header's own trigger is the
            hamburger baked into the approved artwork; the drawer now agrees
            with it. Same tile chrome, one honest symbol. */}
        <div className="sp-command-utility-rail" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '10px 12px 9px' }}>
          <div className="sp-command-brand">
            <span className="sp-command-grid-mark" aria-hidden="true">
              <Menu size={20} strokeWidth={2.25} />
            </span>
            <span>
              <span className="sp-command-eyebrow">World Command</span>
              <strong className="sp-command-title">{activeWorld?.label || 'Smarter.Poker'}</strong>
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <button
            type="button"
            className="sp-command-utility-button sp-command-utility-button--edit"
            onClick={() => setEditFavs((v) => !v)}
            aria-pressed={editFavs}
            aria-label={editFavs ? 'Done pinning menu items' : 'Pin menu items to favourites'}
            style={{
              width: 44, height: 44, borderRadius: 3, border: `1px solid ${colors.border}`, padding: 0,
              background: editFavs ? colors.blue : ((theme === 'light' || isFacebookMenu) ? '#f0f0f0' : 'rgba(255,255,255,0.1)'),
              color: editFavs ? '#fff' : colors.text,
              display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
            }}
          >
            {editFavs ? <Star size={18} aria-hidden="true" /> : <Pencil size={18} aria-hidden="true" />}
          </button>
          <button
            ref={closeBtnRef}
            type="button"
            className="sp-command-utility-button sp-command-utility-button--close"
            onClick={onClose}
            aria-label="Close menu"
            style={{
              width: 72, height: 44, borderRadius: 3, border: `1px solid ${colors.border}`, padding: 0,
              background: (theme === 'light' || isFacebookMenu) ? '#f0f0f0' : 'rgba(255, 255, 255, 0.1)',
              color: colors.text,
              display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
            }}
          >
            <X size={18} aria-hidden="true" />
            <span className="sp-command-close-label">Close</span>
          </button>
          </div>
        </div>

        {isPokerNearMeMenu ? (
          <div className="sp-command-context" style={{ '--world-accent': worldAccent }}>
            <span className="sp-command-status"><i aria-hidden="true" />{online ? 'Connected' : 'Offline Cache'}</span>
            <p>{activeWorld.purpose}</p>
          </div>
        ) : null}

        {/* Offline banner */}
        {!online && (
          <div
            role="status"
            className="sp-command-offline"
            style={{
              margin: '0 16px 12px', padding: '10px 12px', borderRadius: 8,
              background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.4)',
              color: colors.text, fontSize: 13, display: 'flex', alignItems: 'center', gap: 8,
            }}
          >
            <WifiOff size={18} aria-hidden="true" color={colors.danger} />
            <span style={{ minWidth: 0 }}>You Are Offline. Cached Pages Still Open - Anything That Needs The Network Will Wait.</span>
          </div>
        )}

        {/* Search */}
        {showSearch && (
          <div className="sp-command-search" style={{ padding: '0 14px 12px', position: 'relative', zIndex: 4, background: colors.bg }}>
            <div className="sp-command-search__well" style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={18} aria-hidden="true" color={colors.textSec} style={{ position: 'absolute', left: 12 }} />
              <input
                ref={searchInputRef}
                type="search"
                autoComplete="off"
                spellCheck={false}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && query) {
                    e.preventDefault();
                    e.stopPropagation();
                    setQuery('');
                  }
                }}
                placeholder="Search menu"
                aria-label="Search menu"
                style={{
                  width: '100%', minHeight: 44, boxSizing: 'border-box',
                  padding: '0 40px 0 38px', borderRadius: 8,
                  border: `1px solid ${colors.border}`, background: colors.inputBg,
                  color: colors.text, fontSize: 16, fontFamily: 'inherit',
                }}
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    if (isPokerNearMeMenu) searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="sp-icon-btn"
                  style={{ '--sp-btn-size': '44px',
                    position: 'absolute', right: 0, width: 44, height: 44, borderRadius: '50%',
                    border: 'none', background: 'transparent', color: colors.textSec,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
                  }}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>
        )}

        <SearchEverywhereRow query={query} onClose={onClose} />
        {showWatch && (
          <button
            type="button"
            data-menu-guide=""
            aria-label={'Watch Tutorial · ' + watchLabel + ' With Geeves'}
            onClick={() => { onClose?.(); if (pageGuide) watchGuide(pageGuide.id); else watchWorldTour(); }}
            style={{
              display: 'flex', width: 'calc(100% - 24px)', alignItems: 'center', flexShrink: 0,
              margin: '6px 12px 10px', padding: '8px 14px', minHeight: 64, boxSizing: 'border-box',
              textAlign: 'left', font: 'inherit', cursor: 'pointer', gap: 14,
              color: '#fff', border: '2px solid #96daff', borderRadius: 10,
              background: 'linear-gradient(155deg,#094fa3,#031836 80%)',
              boxShadow: 'inset 0 0 16px #126ec8,0 0 10px #0663cb99',
            }}
          >
            <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32">
              <circle cx="16" cy="16" r="15" fill="none" stroke="#96daff" strokeWidth="1.5" />
              <path d="M12 9L24 16L12 23Z" fill="white" />
            </svg>
            <span style={{ flex: 1, fontSize: 18, fontWeight: 750 }}>
              Watch Tutorial
              <small style={{ display: 'block', color: '#bde5ff', fontSize: 13, marginTop: 3 }}>
                {watchLabel} · With Geeves
              </small>
            </span>
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        )}
        {showInstall && <InstallTutorialRow onClose={onClose} />}
        {searching ? (
          <div style={{ flex: 1 }}>
            {searchResults.length === 0 && !showWatch && !showInstall ? (
              <div style={{ padding: '24px 16px', textAlign: 'center', color: colors.textSec, fontSize: 14, lineHeight: 1.45 }}>
                <div style={{ fontSize: 16, fontWeight: 700, color: colors.text, marginBottom: 6 }}>
                  No Matches
                </div>
                Nothing In This Menu Matches &ldquo;{query.trim()}&rdquo;. Search Everywhere Above, Or Try A Shorter Word.
              </div>
            ) : (
              <div role="group" aria-label="Search results">
                {searchResults.map(({ item, index }) => renderMenuItem(item, `s-${index}`))}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* ── SIGN UP FOR VIP: the top setting for everyone who is not a member
                (Dan, 2026-12-17). A member sees nothing here, so Notifications
                stays the first row of a member's drawer. ── */}
            <VipSignupMenuRow isOpen={isOpen} onClose={onClose} />
            {/* ── NOTIFICATIONS: the top setting under it (Dan, 2026-11-07) ── */}
            <div role="group" aria-label="Notifications" data-menu-top="notifications">
              {renderNavigation(NOTIFICATIONS_MENU_ROW, 'notifications-top')}
            </div>
            {/* ── POKER ACADEMY SETTINGS — Academy pages only, under Notifications ── */}
            {isAcademyRoute(currentPath) && <AcademyHeaderSettings colors={colors} />}
            {/* ── YOUR SHORTCUTS — directly under Notifications ── */}
            {shortcutItems.length > 0 && (
              <div>
                {renderSectionTitle('Your Shortcuts')}
                <div
                  data-hscroll="true"
                  style={{
                    display: 'flex', gap: 12, overflowX: 'auto',
                    padding: '0 16px 16px',
                    scrollSnapType: 'x mandatory', WebkitOverflowScrolling: 'touch',
                  }}
                >
                  {shortcutItems.slice(0, 6).map((sc) => {
                    const initial = (sc.name || '?').charAt(0).toUpperCase();
                    const inner = (
                      <>
                        <div
                          style={{
                            width: 56, height: 56, margin: '0 auto', borderRadius: 12,
                            background: 'linear-gradient(135deg, #1e3a5f 0%, #0e2440 100%)',
                            border: `2px solid ${colors.border}`,
                            boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            color: '#fff', fontWeight: 700, fontSize: 20, flexShrink: 0,
                            position: 'relative', overflow: 'hidden',
                          }}
                        >
                          <span aria-hidden="true">{initial}</span>
                          {sc.avatar_url ? (
                            <img
                              src={sc.avatar_url}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              onError={(e) => { e.currentTarget.style.display = 'none'; }}
                              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : null}
                        </div>
                        <div
                          style={{
                            fontSize: 12, marginTop: 6, color: colors.textSec,
                            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                            maxWidth: 72,
                          }}
                        >
                          {sc.name}
                        </div>
                      </>
                    );
                    const tileStyle = {
                      textAlign: 'center', textDecoration: 'none', color: 'inherit',
                      flexShrink: 0, width: 72, scrollSnapAlign: 'start',
                    };
                    if (sc.isArena) {
                      return (
                        <a
                          key={sc.id}
                          href={sc.href}
                          className="sp-sc-tile"
                          aria-label={`Open ${sc.name}`}
                          onClick={(e) => {
                            e.preventDefault();
                            if (sc.page) switchToClub(sc.page);
                            onClose?.();
                            window.location.href = sc.href;
                          }}
                          style={tileStyle}
                        >
                          {inner}
                        </a>
                      );
                    }
                    return (
                      <Link
                        key={sc.id}
                        href={sc.href}
                        prefetch={false}
                        className="sp-sc-tile"
                        aria-label={`Open ${sc.name}`}
                        onClick={() => {
                          if (sc.page) switchToClub(sc.page);
                          onClose?.();
                        }}
                        style={tileStyle}
                      >
                        {inner}
                      </Link>
                    );
                  })}
                  {shortcutItems.length > 6 && (
                    <Link
                      href="/hub/social-pages"
                      prefetch={false}
                      className="sp-sc-tile"
                      aria-label="See all your pages"
                      onClick={() => onClose?.()}
                      style={{
                        textAlign: 'center', textDecoration: 'none', color: colors.textSec,
                        flexShrink: 0, width: 72, scrollSnapAlign: 'start',
                      }}
                    >
                      <div
                        style={{
                          width: 56, height: 56, margin: '0 auto', borderRadius: 12,
                          border: `2px dashed ${colors.border}`, display: 'flex',
                          alignItems: 'center', justifyContent: 'center', color: colors.textSec,
                        }}
                      >
                        <ChevronRight size={20} aria-hidden="true" />
                      </div>
                      <div style={{ fontSize: 12, marginTop: 6 }}>See All</div>
                    </Link>
                  )}
                </div>
              </div>
            )}

            {/* Active Identity Switcher */}
            {showProfile && activeUser && (
              <div
                className="sp-command-identity"
                style={{
                  margin: '0 12px 16px',
                  background: (theme === 'light' || isFacebookMenu) ? colors.bg : colors.cardBg,
                  borderRadius: 12,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.15)',
                  border: `1px solid ${colors.border}`,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px',
                    borderBottom: ownedPages.length > 0 ? `1px solid ${colors.border}` : 'none',
                  }}
                >
                  <img
                    src={
                      isClubMode && clubPage
                        ? clubPage.avatar_url || FALLBACK_AVATAR
                        : activeUser.avatar || FALLBACK_AVATAR
                    }
                    alt=""
                    loading="lazy"
                    decoding="async"
                    onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_AVATAR; }}
                    style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 700, fontSize: 16, color: isClubMode ? colors.blue : colors.text,
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}
                    >
                      {isClubMode && clubPage ? clubPage.name : activeUser.name}
                    </div>
                    <Link
                      href={isClubMode && clubPage ? `/hub/social-pages/${clubPage.id}` : '/hub/profile'}
                      prefetch={false}
                      onClick={() => onClose?.()}
                      className="sp-menu-row"
                      style={{
                        display: 'inline-flex', alignItems: 'center', minHeight: 44,
                        fontSize: 13, color: colors.textSec, textDecoration: 'none',
                      }}
                    >
                      View Profile
                    </Link>
                  </div>
                  {(() => {
                    const unread = (notifications || []).filter((n) => !n.read).length;
                    if (!unread || isClubMode) return null;
                    return (
                      <div
                        aria-label={`${unread} unread notifications`}
                        role="status"
                        style={{
                          background: colors.blue, color: '#fff', borderRadius: 999,
                          minWidth: 24, height: 24, padding: '0 6px',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 12, fontWeight: 700, flexShrink: 0,
                        }}
                      >
                        {unread > 9 ? '9+' : unread}
                      </div>
                    );
                  })()}
                </div>

                {/* Switch Options */}
                {ownedPages.length > 0 && (
                  <div
                    style={{
                      background: (theme === 'light' || isFacebookMenu) ? 'rgba(0,0,0,0.02)' : 'rgba(0,0,0,0.2)',
                      padding: '8px 0',
                    }}
                  >
                    <div style={{ padding: '0 16px 8px', fontSize: 12, fontWeight: 700, color: colors.textSec, textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                      Switch Account
                    </div>

                    {isClubMode && (
                      <button
                        type="button"
                        className="sp-menu-row"
                        onClick={() => { switchToPersonal(); onClose?.(); }}
                        style={{ ...rowBase, minHeight: 48, color: colors.text }}
                      >
                        <img
                          src={activeUser.avatar || FALLBACK_AVATAR}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_AVATAR; }}
                          style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                        />
                        <span style={{ fontSize: 14, fontWeight: 500, flex: 1, minWidth: 0, textAlign: 'left' }}>
                          {activeUser.name} (Personal)
                        </span>
                      </button>
                    )}

                    {ownedPages.map((page) => {
                      if (isClubMode && clubPage?.id === page.id) return null;
                      return (
                        <button
                          key={page.id}
                          type="button"
                          className="sp-menu-row"
                          onClick={() => {
                            switchToClub(page);
                            onClose?.();
                            if (page.page_type === 'home_game') {
                              router.push(homeGamePageUrl(page)); // audit 2026-08-14: was slug||id into the slug route
                            } else if (page.page_type === 'club') {
                              window.location.href = '/hub/commander';
                            } else {
                              router.push(`/hub/social-pages/${page.id}`);
                            }
                          }}
                          style={{ ...rowBase, minHeight: 48, color: colors.text }}
                        >
                          <img
                            src={page.avatar_url || FALLBACK_AVATAR}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_AVATAR; }}
                            style={{
                              width: 32, height: 32, borderRadius: '50%', objectFit: 'cover',
                              background: (theme === 'light' || isFacebookMenu) ? '#eee' : '#333', flexShrink: 0,
                            }}
                          />
                          <span style={{ fontSize: 14, fontWeight: 500, flex: 1, minWidth: 0, textAlign: 'left' }}>
                            {page.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Profile Extras (e.g., Poker Resume) */}
            {profileExtras}

            {/* Favourites */}
            {(favItems.length > 0 || editFavs) && (
              <div role="group" aria-label="Favourites">
                {renderSectionTitle('Favourites')}
                {favItems.length === 0 ? (
                  <div style={{ padding: '0 16px 12px', fontSize: 13, color: colors.textSec, lineHeight: 1.45 }}>
                    Tap Any Link Below To Pin It Here, Then Tap The Star Button Again When You Are Done.
                  </div>
                ) : (
                  favItems.map((item, i) => renderNavigation(item, `fav-${i}`))
                )}
              </div>
            )}

            {/* Jump back in */}
            {recentItems.length > 0 && !editFavs && (
              <div role="group" aria-label="Recently visited">
                {renderSectionTitle('Jump Back In')}
                {recentItems.map((r, i) =>
                  renderNavigation(
                    { type: 'navigation', label: r.label, href: r.href, icon: <Clock size={18} aria-hidden="true" /> },
                    `rec-${i}`,
                  ),
                )}
              </div>
            )}

            {/* Menu Items */}
            <div style={{ flex: 1 }}>
              {groups.map((group, gi) => {
                if (!group.label) {
                  return (
                    <div key={group.key}>
                      {group.items.map(({ item, index }) => renderMenuItem(item, index))}
                    </div>
                  );
                }
                const collapsed = isCollapsed(group, gi);
                const panelId = `sp-sec-${gi}`;
                return (
                  <div key={group.key} role="group" aria-label={group.label}>
                    <button
                      type="button"
                      className="sp-menu-row"
                      onClick={() => toggleSection(group.label, collapsed)}
                      aria-expanded={!collapsed}
                      aria-controls={panelId}
                      style={{
                        ...rowBase,
                        minHeight: 44,
                        padding: '10px 16px',
                        marginTop: gi > 0 ? 4 : 0,
                        color: colors.textSec,
                      }}
                    >
                      <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', textAlign: 'left' }}>
                        {group.label}
                      </span>
                      {collapsed
                        ? <ChevronRight size={16} aria-hidden="true" />
                        : <ChevronDown size={16} aria-hidden="true" />}
                    </button>
                    {!collapsed && (
                      <div id={panelId}>
                        {group.items.map(({ item, index }) => renderMenuItem(item, index))}
                      </div>
                    )}
                  </div>
                );
              })}

              {menuItems.length === 0 && (
                <div style={{ padding: '24px 16px', textAlign: 'center', color: colors.textSec, fontSize: 14, lineHeight: 1.45 }}>
                  <div style={{ fontSize: 16, fontWeight: 700, color: colors.text, marginBottom: 6 }}>
                    Nothing Here Yet
                  </div>
                  Use The Links Below To Get Back To The Hub.
                </div>
              )}

            </div>
          </>
        )}

        {/* ── SHARED APPEARANCE MODE (Synced With Club Commander via sp_theme) ── */}
        {!searching && (
          <div
            role="group"
            aria-label="Appearance Mode"
            data-hub-theme-toggle=""
            style={{ padding: '12px 16px', borderTop: `1px solid ${colors.border}` }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: colors.textSec, marginBottom: 8 }}>
              Appearance
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 8,
                padding: 4,
                borderRadius: 10,
                border: `1px solid ${colors.border}`,
                background: colors.inputBg,
              }}
            >
              {[
                { id: 'dark', label: 'Dark' },
                { id: 'light', label: 'Light' },
                { id: 'auto', label: 'Auto' },
              ].map((opt) => {
                const active = globalThemeMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-hub-theme-option={opt.id}
                    aria-pressed={active}
                    onClick={() => setGlobalTheme(opt.id)}
                    style={{
                      minHeight: 44,
                      minWidth: 44,
                      borderRadius: 8,
                      border: active ? '1px solid #46627d' : '1px solid transparent',
                      background: active ? '#1054AE' : 'transparent',
                      color: active ? '#FFFFFF' : colors.text,
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Geeves AI Help + Report Bug — mounted only after the first open, and
            kept mounted (hidden) during search so they never refetch. */}
        {everOpened && (
          <div className={isPokerNearMeMenu ? 'sp-command-assist' : undefined} style={{ display: searching ? 'none' : 'block' }}>
            <GeevesMenuWidget onNavigate={onClose} />
            <div className={isPokerNearMeMenu ? 'sp-command-report-bug' : undefined} style={{ padding: '8px 16px' }}>
              <ReportBugWidget onOpenChange={setChildDialogOpen} />
            </div>
          </div>
        )}

        {/* Bottom Links */}
        {finalLinks.length > 0 && !searching && (
          <div data-menu-footer="" className={isPokerNearMeMenu ? 'sp-command-utility-links' : undefined} style={{ padding: '12px 16px 16px', borderTop: `1px solid ${colors.border}` }}>
            {finalLinks.map((link, index) => {
              const commonStyle = {
                display: 'flex', alignItems: 'center', gap: 12, width: '100%',
                minHeight: 48, padding: '10px 0', boxSizing: 'border-box',
                textDecoration: 'none', color: colors.text,
                borderTop: index > 0 ? `1px solid ${colors.border}` : 'none',
                fontSize: 15, fontFamily: 'inherit', textAlign: 'left',
              };
              const iconSlot = (
                <span
                  aria-hidden="true"
                  className={isPokerNearMeMenu ? 'sp-command-item-icon sp-command-item-icon--text-only' : undefined}
                  style={{ width: 24, height: 24, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  {link.icon || null}
                </span>
              );

              if (link.action || link.openInviteModal) {
                const stub = typeof link.onClick !== 'function' && !link.openInviteModal;
                if (stub) return null;
                return (
                  <button
                    key={index}
                    type="button"
                    className="sp-menu-row"
                    onClick={() => {
                      if (link.openInviteModal) {
                        onClose?.();
                        setShowInviteModal(true);
                        return;
                      }
                      if (typeof link.onClick === 'function') link.onClick();
                      onClose?.();
                    }}
                    style={{ ...commonStyle, background: 'none', border: 'none', cursor: 'pointer' }}
                  >
                    {iconSlot}
                    <span style={{ flex: 1, minWidth: 0, fontSize: 15, textAlign: 'left' }}>{link.label}</span>
                    <ChevronRight size={16} aria-hidden="true" color={colors.textSec} />
                  </button>
                );
              }

              if (needsHardNav(link)) {
                return (
                  <a key={index} href={link.href} className="sp-menu-row" onClick={() => onClose?.()} style={commonStyle}>
                    {iconSlot}
                    <span style={{ flex: 1, minWidth: 0, fontSize: 15 }}>{link.label}</span>
                    <ChevronRight size={16} aria-hidden="true" color={colors.textSec} />
                  </a>
                );
              }

              return (
                <Link
                  key={index}
                  href={link.href}
                  prefetch={false}
                  className="sp-menu-row"
                  onClick={() => { rememberRecent(link); onClose?.(); }}
                  style={commonStyle}
                >
                  {iconSlot}
                  <span style={{ flex: 1, minWidth: 0, fontSize: 15 }}>{link.label}</span>
                  <ChevronRight size={16} aria-hidden="true" color={colors.textSec} />
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Invite Friends Modal — rendered outside the drawer's stacking context */}
      {everOpened && (
        <div style={{ position: 'relative', zIndex: 10200 }}>
          <InviteFriendsModal
            isOpen={showInviteModal}
            onClose={() => setShowInviteModal(false)}
            user={activeUser}
          />
        </div>
      )}

      {/* Raw <style> injection, NOT styled-jsx. A large global styled-jsx block on
          this surface deadlocked the SWC compiler for 45 minutes and broke production
          deploys (maintainer fix 17409efc08). Never reintroduce styled-jsx here.
          The CSS is emitted verbatim and unscoped, exactly as `<style jsx global>`
          emitted it — but styled-jsx hoisted global styles into <head> and this tag
          renders inline in the body, so these rules now sit later in the cascade and
          win same-specificity ties against head stylesheets they used to lose. If a
          rule ever needs to lose such a tie, bump the other rule's specificity
          explicitly instead of relying on document order. */}
      <style dangerouslySetInnerHTML={{ __html: `
        /* The open menu is a modal, but UniversalHeader renders it in place
           while _app renders the header outside every page wrapper at z 10050. Any page wrapper
           that makes a stacking context (Training's isolated route shell, the
           Video Library header area at z 40) capped the drawer at that
           wrapper's level, so the header, the guest bar (850) and the footer
           (900) painted over its title and close controls. While it is open,
           every ancestor is lifted to the drawer's own layer. z-index has no
           effect on a static, non-flex ancestor, so only the wrappers that
           actually trap it change, and only until the drawer closes. */
        body :has(.sp-drawer[data-open='true']) {
          z-index: 10100 !important;
        }
        .sp-command-backdrop {
          backdrop-filter: blur(7px) saturate(.72);
          -webkit-backdrop-filter: blur(7px) saturate(.72);
        }
        .sp-drawer {
          isolation: isolate;
          overflow-x: hidden !important;
          background:
            linear-gradient(90deg, color-mix(in srgb, var(--world-accent, #2e9bff) 9%, transparent), transparent 2px),
            repeating-linear-gradient(135deg, rgba(255,255,255,.018) 0, rgba(255,255,255,.018) 1px, transparent 1px, transparent 5px),
            linear-gradient(180deg, var(--world-canvas-raised, #050a0f), var(--world-canvas, #010407)) !important;
          color: var(--world-text, #eef5fb);
          box-shadow: 14px 0 48px rgba(0,0,0,.82), inset -12px 0 26px rgba(0,0,0,.5), inset -1px 0 var(--world-border, #607080) !important;
          font-family: var(--font-inter), Inter, system-ui, sans-serif;
        }
        .sp-drawer[data-world-menu-texture='circuit'] {
          background:
            linear-gradient(rgba(69,153,255,.055) 1px, transparent 1px),
            linear-gradient(90deg, rgba(155,124,255,.045) 1px, transparent 1px),
            radial-gradient(circle at 84% 18%, var(--world-glow), transparent 34%),
            linear-gradient(180deg, var(--world-canvas-raised), var(--world-canvas)) !important;
          background-size: 28px 28px, 28px 28px, auto, auto !important;
        }
        .sp-drawer[data-world-menu-texture='pulse'] {
          background:
            repeating-linear-gradient(165deg, rgba(56,189,248,.045) 0 1px, transparent 1px 18px),
            radial-gradient(ellipse at 50% 0, var(--world-glow), transparent 42%),
            linear-gradient(180deg, var(--world-canvas-raised), var(--world-canvas)) !important;
        }
        .sp-drawer[data-world-menu-texture='ticker'] {
          background:
            repeating-linear-gradient(90deg, rgba(255,122,26,.045) 0 1px, transparent 1px 38px),
            linear-gradient(180deg, transparent 0 31px, rgba(255,255,255,.025) 32px 33px, transparent 34px),
            linear-gradient(180deg, var(--world-canvas-raised), var(--world-canvas)) !important;
        }
        .sp-drawer[data-world-menu-texture='scanline'] {
          background:
            repeating-linear-gradient(0deg, rgba(32,214,255,.035) 0 1px, transparent 1px 5px),
            radial-gradient(circle at 88% 14%, rgba(139,92,246,.2), transparent 34%),
            linear-gradient(180deg, var(--world-canvas-raised), var(--world-canvas)) !important;
        }
        .sp-drawer[data-world-menu-texture='facets'],
        .sp-drawer[data-world-menu-texture='luxury-facets'] {
          background:
            linear-gradient(135deg, transparent 0 47%, rgba(255,227,77,.045) 48% 50%, transparent 51%) 0 0 / 52px 52px,
            linear-gradient(45deg, transparent 0 47%, rgba(255,255,255,.025) 48% 50%, transparent 51%) 0 0 / 52px 52px,
            radial-gradient(circle at 82% 10%, var(--world-glow), transparent 30%),
            linear-gradient(180deg, var(--world-canvas-raised), var(--world-canvas)) !important;
        }
        .sp-drawer[data-world-menu-texture='crest'] {
          background:
            linear-gradient(90deg, transparent 0 49.7%, rgba(40,201,255,.075) 50%, transparent 50.3%),
            repeating-linear-gradient(150deg, rgba(56,189,248,.025) 0 1px, transparent 1px 16px),
            linear-gradient(180deg, var(--world-canvas-raised), var(--world-canvas)) !important;
        }
        .sp-drawer[data-world-menu-texture='cinema'] {
          background:
            radial-gradient(ellipse at center, transparent 32%, rgba(0,0,0,.52) 100%),
            repeating-linear-gradient(90deg, rgba(255,91,91,.035) 0 2px, transparent 2px 40px),
            linear-gradient(180deg, var(--world-canvas-raised), var(--world-canvas)) !important;
        }
        .sp-drawer[data-world-menu-texture='analytic-grid'] {
          background:
            linear-gradient(rgba(78,156,255,.05) 1px, transparent 1px),
            linear-gradient(90deg, rgba(34,211,238,.04) 1px, transparent 1px),
            linear-gradient(180deg, var(--world-canvas-raised), var(--world-canvas)) !important;
          background-size: 18px 18px, 18px 18px, auto !important;
        }
        .sp-drawer[data-world-menu-texture='ledger'] {
          background:
            repeating-linear-gradient(90deg, transparent 0 47px, rgba(241,90,255,.055) 48px 49px),
            repeating-linear-gradient(0deg, transparent 0 23px, rgba(56,189,248,.025) 24px 25px),
            linear-gradient(180deg, var(--world-canvas-raised), var(--world-canvas)) !important;
        }
        .sp-drawer[data-world-menu-texture='chip-rings'] {
          background:
            radial-gradient(circle at 86% 14%, transparent 0 20px, rgba(255,176,32,.065) 21px 22px, transparent 23px 34px, rgba(57,157,235,.04) 35px 36px, transparent 37px),
            linear-gradient(180deg, var(--world-canvas-raised), var(--world-canvas)) !important;
        }
        .sp-drawer[data-world-menu-texture='range-matrix'] {
          background:
            linear-gradient(rgba(34,230,230,.045) 1px, transparent 1px),
            linear-gradient(90deg, rgba(216,180,90,.035) 1px, transparent 1px),
            radial-gradient(circle at 86% 12%, var(--world-glow), transparent 28%),
            linear-gradient(180deg, var(--world-canvas-raised), var(--world-canvas)) !important;
          background-size: 22px 22px, 22px 22px, auto, auto !important;
        }
        .sp-drawer::after {
          content: '';
          position: fixed;
          top: 0;
          left: 0;
          width: min(400px, 100vw);
          height: 2px;
          pointer-events: none;
          background: linear-gradient(90deg, transparent, #d6e1ea 18%, var(--world-accent, #2e9bff) 50%, #d6e1ea 82%, transparent);
          box-shadow: 0 0 14px color-mix(in srgb, var(--world-accent, #2e9bff) 70%, transparent);
          z-index: 8;
        }
        /* NOT STICKY (Dan, 2026-11-05: "this weird thing at the top follows
           you down instead of disappearing"). The World Command rail and the
           search box scroll away with the menu like any page header. On iPhone
           the sticky offset (safe-area inset on top of the drawer's own
           safe-area padding) also parked the rail over the menu tiles. */
        .sp-command-utility-rail {
          position: relative;
          z-index: 6;
          min-height: 64px;
          background: linear-gradient(180deg, var(--world-rail, #070b10) 74%, color-mix(in srgb, var(--world-rail, #070b10) 86%, transparent));
          border-bottom: 1px solid color-mix(in srgb, var(--world-border, #607080) 58%, transparent);
        }
        .sp-command-brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
        /* The tile chrome is unchanged - only the symbol inside it. The two
           repeat() tracks and the round dot nodes they laid out are gone with
           the six-node grid (Dan 2026-09-05).
           NO BACKTICKS IN THIS COMMENT: the whole stylesheet is one template
           literal, so a backtick here closes it and the build dies with
           "Unexpected token" - which is exactly what happened, and what
           __tests__/pa-no-undef.test.mjs caught. */
        .sp-command-grid-mark {
          width: 34px;
          height: 34px;
          flex: 0 0 34px;
          display: grid;
          place-items: center;
          border: 1px solid color-mix(in srgb, var(--world-border, #607080) 84%, white);
          border-radius: 3px;
          background: linear-gradient(145deg, var(--world-panel, #1a232c), var(--world-canvas, #05080c));
          box-shadow: inset 0 1px rgba(255,255,255,.12), 0 0 12px var(--world-glow, rgba(46,155,255,.18));
          color: var(--world-accent, #2e9bff);
        }
        .sp-command-grid-mark svg {
          display: block;
          filter: drop-shadow(0 0 6px var(--world-accent, #2e9bff));
        }
        .sp-command-eyebrow, .sp-command-title { display: block; line-height: 1; }
        .sp-command-eyebrow {
          margin-bottom: 5px;
          color: var(--world-muted, #718395);
          font-size: 9px;
          font-weight: 800;
          letter-spacing: .2em;
          text-transform: uppercase;
        }
        .sp-command-title {
          overflow: hidden;
          color: var(--world-text, #eef5fb);
          font-family: var(--font-rajdhani), Rajdhani, sans-serif;
          font-size: 16px;
          font-weight: 600;
          letter-spacing: .08em;
          text-overflow: ellipsis;
          text-transform: uppercase;
          white-space: nowrap;
        }
        .sp-command-close-label { margin-left: 5px; font-size: 9px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
        .sp-command-context {
          margin: 10px 12px 12px;
          padding: 10px 12px;
          border: 1px solid color-mix(in srgb, var(--world-border, #607080) 72%, transparent);
          border-radius: 3px;
          background: linear-gradient(145deg, var(--world-panel, #111b24), var(--world-canvas, #03070b));
          box-shadow: inset 0 1px rgba(255,255,255,.045);
        }
        .sp-command-context p { margin: 7px 0 0; color: var(--world-muted, #8fa0b2); font-size: 11px; line-height: 1.35; }
        .sp-command-status { display: flex; align-items: center; gap: 7px; color: var(--world-muted, #9fb0bf); font-size: 9px; font-weight: 800; letter-spacing: .13em; text-transform: uppercase; }
        .sp-command-status i { width: 7px; height: 7px; border-radius: 50%; background: var(--world-accent); box-shadow: 0 0 9px var(--world-accent); }
        .sp-command-search input { border-radius: 2px !important; }
        .sp-menu-row,
        .sp-grid-tile,
        .sp-sc-tile,
        .sp-icon-btn,
        .sp-command-utility-button {
          -webkit-tap-highlight-color: transparent;
          touch-action: manipulation;
          transition: background 0.15s ease, transform 0.12s ease, box-shadow 0.15s ease;
        }
        .sp-menu-row {
          width: calc(100% - 8px) !important;
          margin: 0 4px 3px !important;
          border: 1px solid transparent !important;
          border-radius: 2px !important;
          color: var(--world-text, #edf4fb) !important;
          background: linear-gradient(90deg, color-mix(in srgb, var(--world-tile, #121920) 92%, transparent), color-mix(in srgb, var(--world-canvas, #05090d) 84%, transparent)) !important;
        }
        .sp-menu-row[aria-current='page'] {
          border-color: color-mix(in srgb, var(--world-accent, #2e9bff) 52%, transparent) !important;
          box-shadow: inset 2px 0 var(--world-accent, #2e9bff), 0 0 15px rgba(0,0,0,.28);
        }
        .sp-grid-tile {
          position: relative;
          overflow: hidden;
          border-radius: 3px !important;
          box-shadow: inset 0 1px rgba(255,255,255,.05), 0 8px 18px rgba(0,0,0,.2);
        }
        .sp-grid-tile::after {
          content: '';
          position: absolute;
          right: 10px;
          bottom: 0;
          left: 10px;
          height: 1px;
          background: linear-gradient(90deg, transparent, var(--world-accent, #2e9bff), transparent);
          opacity: .72;
        }
        .sp-grid-tile[aria-current='page'] {
          border-color: color-mix(in srgb, var(--world-accent, #2e9bff) 74%, #dbe9f5) !important;
          background: linear-gradient(145deg, var(--world-tile-active, #18222b), var(--world-canvas, #05090d)) !important;
          box-shadow: inset 3px 0 var(--world-accent, #2e9bff), inset 0 1px rgba(255,255,255,.13), 0 0 18px color-mix(in srgb, var(--world-accent, #2e9bff) 26%, transparent);
        }
        .sp-grid-tile[aria-current='page']::after { height: 2px; opacity: 1; }
        .sp-grid-tile[data-command-pending='true'] {
          cursor: progress !important;
          filter: saturate(1.2) brightness(1.08);
        }
        /* One steel edge per control. The menu scrolls as a single sheet. */
        .sp-drawer[data-menu-finish] .sp-command-brand > span:last-child { min-width: 0; }
        .sp-drawer[data-menu-finish] .sp-command-title {
          font-family: var(--font-inter), Arial, sans-serif;
          line-height: 1.18;
          letter-spacing: -.025em;
          text-transform: none;
          white-space: normal;
          font-weight: 750;
        }
        .sp-drawer[data-menu-finish] .sp-command-eyebrow { font-size: 12px; letter-spacing: .08em; }
        .sp-drawer[data-menu-finish] .sp-command-utility-rail { height: auto; }
        .sp-drawer[data-menu-finish] .sp-grid-tile > span:last-child > span:first-child {
          font-size: 15px !important;
          letter-spacing: -.015em;
        }
        .sp-drawer[data-menu-finish] > * { flex-shrink: 0; min-width: 0; }
        .sp-drawer[data-menu-finish] .sp-menu-row {
          box-sizing: border-box;
          width: calc(100% - 24px) !important;
          margin: 0 12px 9px !important;
          padding: 10px 14px !important;
          min-height: 54px !important;
          gap: 12px;
          line-height: 1.25;
          overflow-wrap: anywhere;
        }
        .sp-drawer[data-menu-finish] [data-menu-footer] { padding-inline: 0 !important; }
        .sp-drawer[data-menu-finish] .sp-menu-row[aria-expanded] { min-height: 46px !important; }
        .sp-drawer[data-menu-finish] .sp-command-identity .sp-menu-row {
          width: 100% !important;
          margin: 4px 0 0 !important;
          min-height: 44px !important;
        }
        .sp-drawer[data-menu-finish] :is(.sp-grid-tile,.sp-menu-row,.sp-sc-tile) {
          border-radius: 10px !important;
          white-space: normal;
          overflow-wrap: anywhere;
        }
        .sp-drawer[data-menu-finish] [data-menu-columns="2"] > .sp-grid-tile:last-child:nth-child(odd) {
          grid-column: 1 / -1;
          flex-direction: row !important;
          align-items: center !important;
          justify-content: flex-start !important;
          gap: 12px !important;
          min-height: 54px !important;
        }
        .sp-drawer[data-menu-finish] .sp-grid-tile::after { content: none; }
        .sp-drawer[data-menu-finish] .sp-menu-row-copy > span:first-child { font-size: 16px !important; font-weight: 720 !important; }
        .sp-drawer[data-menu-finish] :is(.sp-menu-description, .sp-grid-description) { font-size: 13px !important; line-height: 1.3 !important; }
        .sp-drawer[data-menu-finish] .sp-command-search { padding: 12px !important; background: transparent !important; }
        .sp-drawer[data-menu-finish] .sp-command-search input { min-height: 48px !important; border-radius: 10px !important; box-shadow: inset 0 2px 6px #0005; }
        .sp-drawer[data-menu-finish='navy'] {
          --world-text: #f4f8ff;
          --world-muted: #bddcf6;
          --world-rail: #091d34;
          --menu-depth: inset 0 1px 1px #eaf8ff57, inset 0 -2px 4px #010919ab, 0 3px 6px #0009;
          --menu-blue: linear-gradient(180deg,#1457a8 0%,#0b3472 36%,#031832 100%);
          background: repeating-linear-gradient(135deg,#a3caff08 0 1px,transparent 1px 5px),
            linear-gradient(160deg,#09192b,#010812 72%) !important;
          box-shadow: inset -1px 0 #88a4c3, inset 1px 0 #415a75, 14px 0 36px #0009 !important;
          color: #f4f8ff;
          scrollbar-color: #446786 #030b18;
          scrollbar-width: thin;
        }
        .sp-drawer[data-menu-finish='navy'] .sp-command-utility-rail {
          background: linear-gradient(#142d49,#051226);
          border-bottom-color: #6685a6;
        }
        .sp-drawer[data-menu-finish='navy'] :is(.sp-command-eyebrow,.sp-menu-description,.sp-grid-description) { color: #bddcf6 !important; }
        .sp-drawer[data-menu-finish='navy'] .sp-command-title { color: #fff; }
        .sp-drawer[data-menu-finish='navy'] :is(.sp-command-utility-button,.sp-command-grid-mark,.sp-grid-tile,.sp-menu-row,.sp-sc-tile,[data-search-everywhere],[data-menu-guide],[data-hub-theme-toggle] button) {
          color: #f4f8ff !important;
          border: 1px solid #597799 !important;
          border-radius: 10px !important;
          background: linear-gradient(180deg,#0c2341,#06172e 45%,#051326) !important;
          box-shadow: var(--menu-depth) !important;
          text-shadow: 0 2px 3px #0008;
        }
        .sp-drawer[data-menu-finish='navy'] :is(.sp-menu-row,.sp-grid-tile,.sp-command-grid-mark) > span[aria-hidden]:first-child { color: #8bd8ff !important; }
        .sp-drawer[data-menu-finish='navy'] .sp-menu-row > span:empty:first-child { display: none !important; }
        .sp-drawer[data-menu-finish='navy'] :is([data-menu-guide],[data-menu-primary],.sp-command-utility-button[aria-pressed=true],.sp-menu-row[aria-expanded='true'],.sp-menu-row[aria-current='page'],.sp-grid-tile[aria-current='page'],[data-hub-theme-toggle] :where(button)[aria-pressed='true']) {
          background: var(--menu-blue) !important;
          box-shadow: var(--menu-depth), inset 0 0 12px #1471ee66 !important;
          border-color: #78bbf5 !important;
        }
        .sp-drawer[data-menu-finish='navy'] .sp-grid-tile[aria-current='page'] {
          border-color: color-mix(in srgb, var(--world-accent, #2e9bff) 74%, #dbe9f5) !important;
        }
        .sp-drawer[data-world-command-menu='social-media'][data-menu-finish='navy'] .sp-grid-tile[aria-current='page'] {
          border-color: #83c5ff !important;
        }
        .sp-drawer[data-menu-finish='navy'] :is(button,a,input):focus-visible { outline: 2px solid #a2e1ff !important; outline-offset: 2px; }
        @media (hover: hover) {
          .sp-drawer[data-menu-finish='navy'] :is(button,a):hover { filter: brightness(1.2); }
        }
        /* Global Light Mode World Command Drawer (strictly gated on html[data-sd-theme="light"]
           so default Dark Mode world drawers keep 100% pixel-identical baselines). */
        html[data-sd-theme="light"] .sp-drawer,
        html[data-sd-theme="light"] .sp-drawer[data-world-menu-texture] {
          --world-canvas: #f3f7fc;
          --world-canvas-raised: #ffffff;
          --world-panel: #f7fafd;
          --world-rail: #ffffff;
          --world-tile: #ffffff;
          --world-tile-active: #e4effb;
          --world-text: #0b1c2e;
          --world-muted: #334d68;
          --world-border: #c2d3e4;
          --world-accent: #1054ae;
          --world-focus: #1054ae;
          --world-glow: rgba(16, 84, 174, 0.14);
          background:
            linear-gradient(90deg, rgba(16, 84, 174, 0.06), transparent 2px),
            linear-gradient(180deg, #ffffff, #f2f6fb) !important;
          color: #0b1c2e !important;
          box-shadow: 14px 0 44px rgba(11, 28, 46, 0.22), inset -1px 0 #c2d3e4 !important;
        }
        html[data-sd-theme="light"] .sp-drawer .sp-command-utility-rail {
          background: linear-gradient(180deg, #ffffff 74%, rgba(247, 250, 253, 0.94)) !important;
          border-bottom-color: #c2d3e4 !important;
        }
        html[data-sd-theme="light"] .sp-drawer .sp-command-grid-mark {
          border-color: #b4c7da !important;
          background: linear-gradient(145deg, #ffffff, #e6f0fb) !important;
          box-shadow: inset 0 1px #ffffff, 0 0 10px rgba(16, 84, 174, 0.16) !important;
          color: #1054ae !important;
        }
        html[data-sd-theme="light"] .sp-drawer .sp-command-eyebrow,
        html[data-sd-theme="light"] .sp-drawer .sp-command-context p,
        html[data-sd-theme="light"] .sp-drawer .sp-command-status {
          color: #334d68 !important;
        }
        html[data-sd-theme="light"] .sp-drawer .sp-command-title {
          color: #0b1c2e !important;
        }
        html[data-sd-theme="light"] .sp-drawer .sp-command-context {
          border-color: #b8cde2 !important;
          background: linear-gradient(145deg, #f8fbff, #eaf2fb) !important;
          box-shadow: inset 0 1px #ffffff !important;
        }
        html[data-sd-theme="light"] .sp-drawer .sp-command-utility-button {
          background: #edf3f9 !important;
          border-color: #c2d3e4 !important;
          color: #0b1c2e !important;
        }
        html[data-sd-theme="light"] .sp-drawer .sp-menu-row {
          background: linear-gradient(90deg, #ffffff, #f2f6fb) !important;
          border-color: #d6e2ee !important;
          color: #0b1c2e !important;
        }
        html[data-sd-theme="light"] .sp-drawer .sp-menu-row[aria-current='page'] {
          border-color: #1054ae !important;
          background: #e6f0fb !important;
          box-shadow: inset 3px 0 #1054ae, 0 2px 8px rgba(16, 84, 174, 0.12) !important;
        }
        html[data-sd-theme="light"] .sp-drawer .sp-grid-tile {
          color: #0b1c2e !important;
          border-color: #c2d3e4 !important;
          background: #ffffff !important;
          box-shadow: 0 2px 8px rgba(11, 28, 46, 0.08) !important;
        }
        html[data-sd-theme="light"] .sp-drawer .sp-grid-tile[aria-current='page'] {
          border-color: #1054ae !important;
          background: #e6f0fb !important;
          box-shadow: inset 3px 0 #1054ae, 0 2px 10px rgba(16, 84, 174, 0.14) !important;
        }
        @media (hover: hover) {
          html[data-sd-theme="light"] .sp-drawer .sp-menu-row:hover {
            background: #e6f0fb !important;
          }
        }
        .sp-menu-row:active,
        .sp-icon-btn:active,
        .sp-command-utility-button:active { transform: scale(0.985); filter: brightness(1.08); }
        .sp-grid-tile:active,
        .sp-sc-tile:active { transform: scale(0.97); filter: brightness(1.08); }
        .sp-menu-row:focus-visible,
        .sp-grid-tile:focus-visible,
        .sp-sc-tile:focus-visible,
        .sp-icon-btn:focus-visible,
        .sp-command-utility-button:focus-visible {
          outline: 2px solid var(--world-focus, #4599FF);
          outline-offset: -2px;
          border-radius: 3px;
        }
        @media (hover: hover) {
          :where(.sp-drawer:not([data-world-command-menu='poker-near-me'])) .sp-menu-row:hover { background: var(--world-tile-active, rgba(127, 148, 190, 0.14)) !important; }
          :where(.sp-drawer:not([data-world-command-menu='poker-near-me'])) .sp-grid-tile:hover { transform: translateY(-2px); box-shadow: 0 4px 8px rgba(0, 0, 0, 0.18); }
        }
        @media (max-width: 420px) {
          .sp-command-backdrop[data-responsive-composition='adaptive'] {
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
          }
          .sp-command-title { max-width: 124px; font-size: 14px; }
          .sp-command-close-label { display: none; }
          .sp-drawer[data-menu-finish] .sp-command-utility-button--close { width: 44px !important; }
          .sp-drawer[data-responsive-composition='adaptive'] .sp-command-utility-rail .sp-command-utility-button:last-child { width: 44px !important; }
          .sp-drawer[data-responsive-composition='adaptive'] {
            box-sizing: border-box;
            padding-right: env(safe-area-inset-right, 0px);
            padding-bottom: calc(24px + env(safe-area-inset-bottom, 0px)) !important;
            padding-left: env(safe-area-inset-left, 0px);
            scroll-padding-block: 64px calc(24px + env(safe-area-inset-bottom, 0px));
          }
          .sp-drawer[data-responsive-composition='adaptive'] .sp-command-eyebrow,
          .sp-drawer[data-responsive-composition='adaptive'] .sp-command-status,
          .sp-drawer[data-responsive-composition='adaptive'] .sp-command-context p,
          .sp-drawer[data-responsive-composition='adaptive'] .sp-menu-description,
          .sp-drawer[data-responsive-composition='adaptive'] .sp-grid-description {
            font-size: 12px !important;
          }
          .sp-drawer[data-responsive-composition='adaptive'] [data-world-primary-commands] {
            gap: 7px !important;
            padding-right: 10px !important;
            padding-left: 10px !important;
          }
          .sp-drawer[data-responsive-composition='adaptive'] [data-world-primary-commands] .sp-grid-tile {
            min-height: 78px !important;
            padding: 10px !important;
          }
        }
        @media (max-height: 620px) {
          .sp-drawer[data-responsive-composition='adaptive'] .sp-command-context { margin-top: 6px; margin-bottom: 8px; padding-top: 8px; padding-bottom: 8px; }
          .sp-drawer[data-responsive-composition='adaptive'] .sp-command-search { padding-bottom: 8px !important; }
        }
        @media (max-height: 480px) and (orientation: landscape) {
          .sp-drawer[data-responsive-composition='adaptive'] .sp-command-utility-rail {
            min-height: 56px;
            padding-top: 6px !important;
            padding-bottom: 6px !important;
          }
          .sp-drawer[data-responsive-composition='adaptive'] .sp-command-context p { display: none; }
          .sp-drawer[data-responsive-composition='adaptive'] .sp-command-context {
            margin: 4px 10px 6px;
            padding: 6px 10px;
          }
          .sp-drawer[data-responsive-composition='adaptive'] [data-world-primary-commands] .sp-grid-tile {
            min-height: 64px !important;
            padding: 8px 10px !important;
          }
        }
        .sp-drawer input[type='search']::-webkit-search-cancel-button { display: none; }
        @media (prefers-reduced-motion: reduce) {
          .sp-drawer,
          .sp-drawer *,
          .sp-menu-row,
          .sp-grid-tile,
          .sp-sc-tile,
          .sp-icon-btn,
          .sp-command-utility-button {
            transition: none !important;
            animation: none !important;
          }
          .sp-menu-row:active,
          .sp-grid-tile:active,
          .sp-sc-tile:active,
          .sp-icon-btn:active,
          .sp-command-utility-button:active { transform: none; }
        }
      ` }} />
    </>
  );
}

export default function HamburgerMenu(props) {
  const router = useRouter();
  const currentRoute = router?.asPath || router?.pathname || '/';
  const recoveryWorld = useMemo(() => resolveWorldMenu(currentRoute), [currentRoute]);
  return (
    <WorldCommandMenuBoundary
      isOpen={props.isOpen}
      onClose={props.onClose}
      world={recoveryWorld}
      resetKey={`${props.isOpen ? 'open' : 'closed'}:${currentRoute}`}
    >
      <HamburgerMenuContent {...props} />
    </WorldCommandMenuBoundary>
  );
}
