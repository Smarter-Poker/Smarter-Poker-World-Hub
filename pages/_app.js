import '../src/components/messenger/dock/MessengerDock.css';
/* ═══════════════════════════════════════════════════════════════════════════
   NEXT.JS APP WRAPPER — Vanguard Silver + Anti-Gravity Auto-Boot
   Global styles, providers, and Diamond Celebration System
   
   FIX: Global navigation guard to prevent loading freeze on back button
   ═══════════════════════════════════════════════════════════════════════════ */

import { getAuthUser } from '../src/lib/authUtils';
import { vipPriorKey } from '../src/lib/store/phoneWelcomeOfferTerms.mjs';
import '../src/lib/server-stability'; // Server-side crash prevention (dev mode only)
import '../src/lib/hmr-reconnect-guard'; // Client-side HMR death loop prevention (dev mode only)
import '../src/lib/iosHaptics'; // navigator.vibrate on iOS, where WebKit has never shipped it
import '../src/index.css';
import '../src/styles/premium.css';
import '../src/styles/global-tokens.css';
import '../src/styles/worlds/club-arena.css';
// The shared poker-table skin. Global CSS can only be imported here in Next,
// so this is what lets any of the six table implementations opt in by adding
// `ca-table` classes rather than inventing a seventh look.
import '../src/styles/club-arena-table.css';
import '../src/styles/worlds/social-hub.css';
import '../src/styles/worlds/training.css';
import '../src/styles/worlds/marketplace.css';
import '../src/styles/worlds/news.css';
import '../src/styles/worlds/poker-near-me.css';
import '../src/styles/worlds/poker-near-me-lobby.css';
import '../src/styles/worlds/personal-assistant.css';
import '../src/styles/worlds/bankroll.css';
import '../styles/smarterdesign.css';
import '../styles/tools-smarterdesign.css';
import '../src/styles/worlds/preflop-smarterdesign.css';
import '../src/styles/worlds/training-lobby-arena.css';
import '../src/styles/tutorial.css';
import '../src/styles/worlds/trivia.css';
import '../src/styles/worlds/trivia-console.css';
import '../src/styles/worlds/trivia-console-progress.css';
import '../src/styles/worlds/trivia-console-play.css';
import '../src/styles/worlds/trivia-console-challenge.css';
import '../src/styles/worlds/trivia-console-strategy.css';
import '../src/styles/worlds/trivia-console-pvp.css';
import '../src/styles/commander-futuristic.css';
import '../styles/landing.css';
import '../styles/avatar-shimmer.css';
import '../styles/poker-near-me.css';
import '../src/styles/worlds/poker-near-me-machined.css';
import '../src/styles/worlds/poker-near-me-command-surfaces.css';
import '../src/styles/worlds/poker-near-me-console.css';
import '../src/styles/worlds/poker-near-me-console-deep.css';
import '../src/styles/worlds/poker-near-me-console-search.css';
import '../src/styles/worlds/poker-near-me-console-nav.css';
import '../src/styles/worlds/poker-near-me-console-dialogs.css';
import '../src/styles/worlds/poker-near-me-console-surfaces.css';
import '../src/styles/worlds/poker-near-me-console-map.css';
import '../src/styles/worlds/poker-near-me-console-cards.css';
import '../src/styles/worlds/poker-near-me-console-tools.css';
import '../src/styles/worlds/poker-near-me-console-pods.css';
import '../src/styles/worlds/poker-near-me-console-menu.css';
import '../src/styles/worlds/poker-near-me-home-games-directory.css';
import '../src/styles/worlds/poker-near-me-smarterdesign.css';
import '../src/styles/single-field-focus.css';
// magazine-print.css is imported by the pages that render magazine markup (site-wide-payload-budget).
import { installSingleFieldFocus } from '../src/lib/singleFieldFocus.mjs';
import {
  Orbitron,
  Inter,
  Plus_Jakarta_Sans,
  Space_Grotesk,
  Rajdhani,
  Roboto_Condensed,
  IBM_Plex_Mono,
} from 'next/font/google';

const orbitron = Orbitron({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800', '900'],
  variable: '--font-orbitron',
  display: 'swap',
  preload: true,
  adjustFontFallback: true,
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
  preload: true,
  adjustFontFallback: true,
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
  preload: false,
  adjustFontFallback: true,
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-space-grotesk',
  display: 'swap',
  preload: false,
  adjustFontFallback: true,
});

const rajdhani = Rajdhani({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-rajdhani',
  display: 'swap',
  preload: false,
  // The stand-in faces are declared by hand in styles/smarterdesign.css
  // (RAJDHANI-FALLBACK-METRICS-1): the automatic one matches only the regular
  // weight and only where Arial is installed, so bold headings re-wrapped
  // when the web font arrived.
  adjustFontFallback: false,
  fallback: ['Rajdhani Fallback Arial', 'Rajdhani Fallback Roboto'],
});

const robotoCondensed = Roboto_Condensed({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-roboto-condensed',
  display: 'swap',
  preload: false,
  adjustFontFallback: true,
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
  preload: false,
  adjustFontFallback: true,
});

import dynamic from 'next/dynamic';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { SWRConfig } from 'swr';
import { swrLocalStorageProvider, SWR_DEFAULTS } from '../src/lib/swrCacheProvider';
import { useEffect, createContext, useState, useContext } from 'react';
import { releaseMediaStreamOnLeave } from '../src/lib/mediaStreamSingleton';
import { AntiGravityProvider } from '../src/providers/AntiGravityProvider';
import { ThemeProvider } from '../src/providers/ThemeProvider';
import { UnreadProvider } from '../src/hooks/useUnreadCount';
import { SoundEngine } from '../src/audio/SoundEngine';
import { AvatarProvider, useAvatar } from '../src/contexts/AvatarContext';
import useEasterEggSweep from '../src/hooks/useEasterEggSweep';
import usePresenceHeartbeat from '../src/hooks/usePresenceHeartbeat';
import { usePresenceLocation } from '../src/hooks/usePresenceHeartbeat';
import { ExternalLinkProvider } from '../src/components/ui/ExternalLinkContext';
import { PushProvider } from '../src/contexts/PushContext';
import { TrainingSettingsProvider } from '../src/contexts/TrainingSettingsContext';
import { ActiveIdentityProvider } from '../src/contexts/ActiveIdentityContext';
import CallProvider from '../src/components/calls/CallProvider';
import ToastContainer from '../src/components/ui/ToastContainer';
const SiteSearch = dynamic(() => import('../src/components/ui/SiteSearch'), { ssr: false });
const GlobalPageOverlay = dynamic(() => import('../src/components/ui/GlobalPageOverlay'), {
  ssr: false,
  loading: () => null,
});
import { isOperatorConsoleRoute } from '../src/components/admin/operatorConsoleRoutes';
// Static on purpose: __tests__/sw-update.test.mjs requires the update prompt
// in the shell, and it is the control that tells a reader a new build is
// waiting - the earlier it can speak, the better.
import ServiceWorkerUpdater from '../src/components/ui/ServiceWorkerUpdater';
const PwaUpdatePill = dynamic(() => import('../src/components/ui/PwaUpdatePill'), {
  ssr: false,
  loading: () => null,
});
import PageErrorBoundary, { usePageInstanceKey } from '../src/components/ui/PageErrorBoundary';
import UniversalHeader from '../src/components/ui/UniversalHeader';
import {
  GlobalHeaderSlot,
  GlobalHeaderSlotContext,
  createGlobalHeaderStore,
} from '../src/components/ui/UniversalHeader';
// Static on purpose: GuestConversionBar renders in document flow above
// PageErrorBoundary on SSR for unauthenticated /hub/* visitors; deferring it
// with ssr:false shifts the viewport after hydration (0.159 CLS on /hub/trivia).
// It imports openQuickSignup from quickSignup.js so SmarterQuickSignupSheet
// remains 100% lazy via QuickSignupOnDemand.
import GuestConversionBar from '../src/components/seo/GuestConversionBar';
import SmarterQuickSignupSheet from '../src/components/seo/QuickSignupOnDemand';
const SmarterEngagedConversionPrompt = dynamic(
  () => import('../src/components/seo/SmarterEngagedConversionPrompt'),
  { ssr: false, loading: () => null }
);
const KingsClubOfferBanner = dynamic(() => import('../src/components/seo/KingsClubOfferBanner'), { ssr: false });
const SmarterMobileStickyCta = dynamic(() => import('../src/components/seo/SmarterMobileStickyCta'), { ssr: false });
const SmarterStarterChecklistBanner = dynamic(() => import('../src/components/seo/SmarterStarterChecklistBanner'), { ssr: false });
import { forMembers } from '../src/components/ui/MembersOnDemand';
const SmarterUnlockedWelcomeBanner = forMembers(() => import('../src/components/seo/SmarterUnlockedWelcomeBanner'));
const VipWeekOffer = forMembers(() => import('../src/components/vip/VipWeekOffer'));
const KingsClubAdOfferBanner = forMembers(() => import('../src/components/acquisition/KingsClubAdOfferBanner'));
import WorldCopyPolicy from '../src/components/ui/WorldCopyPolicy';
import BottomNavBar, { BottomNavSpacer } from '../src/components/ui/BottomNavBar';
const ActivePokerSeatLink = dynamic(() => import('../src/components/ui/ActivePokerSeatLink'), {
  ssr: false,
  loading: () => null,
});
const BackToClubLink = dynamic(() => import('../src/components/ui/BackToClubLink'), {
  ssr: false,
  loading: () => null,
});
const OfflineBar = dynamic(() => import('../src/components/ui/OfflineBar'), {
  ssr: false,
  loading: () => null,
});
const TutorialProvider = dynamic(() => import('../src/components/tutorial/TutorialProvider'), {
  ssr: false,
  loading: () => null,
});
import bottomNavRoutes from '../src/config/bottom-nav-routes.json';
import {
  getFallbackFooter,
  isClubArenaOwnedRoute,
  resolveWorldFooter,
} from '../src/config/worldFooterNavigation';
import { HubErrorBoundary } from '../src/components/ui/HubErrorBoundary';
import { WorldThemeProvider } from '../src/components/WorldThemeProvider';
const ProactiveHelp = dynamic(
  () => import('../src/world/components/Geeves/ProactiveHelp').then((m) => m.ProactiveHelp),
  { ssr: false, loading: () => null }
);
import { useJarvis } from '../src/world/components/Jarvis/useJarvis';
import { ToastProvider } from '../src/components/club-arena/ToastProvider';
import { isStandaloneAcademyPage, WORLD_COPY_SCOPE_CLASS } from '../src/lib/world-copy-policy.mjs';
import { installLastRouteRecorder } from '../src/lib/resumeRoute';
import {
  advanceScrollLockGeneration,
  sweepStaleScrollLocks,
  clearBodyScrollLockIfUnheld,
} from '../src/lib/scrollLock';

/*
 * ITEM 2 (2026-09-08): these two were STATIC imports, so every page on the site
 * paid for them in the _app chunk - 1,511 KB decoded, on a feed whose own chunk
 * is 252 KB.
 *
 * JarvisPanel is the expensive one, and not because of the panel. It imports
 * JarvisAdvancedToolbar -> CustomRangeBuilder -> RangeGradingEngine ->
 * solverRanges (71 KB), and -> TrainingProgressTracker -> useAssistant (51 KB),
 * plus postflopSolverData (65 KB) and PostflopStrategyEngine (46 KB) behind
 * them. The entire GTO solver shipped on every page of the estate, including
 * pages with no poker maths anywhere near them. It renders `null` until it is
 * opened (JarvisPanel.tsx:239).
 *
 * GlobalPiPManager drags LiveStreamService (71 KB) the same way and returns
 * `null` unless a stream is actually active (GlobalPiPManager.jsx:75).
 *
 * ssr:false because both are client-only surfaces anyway, and loading:null so
 * nothing flashes while the chunk arrives. Behaviour is unchanged - they still
 * render unconditionally, just from their own chunk instead of the shell's.
 */
/*
 * Two post-interaction prompts. Each returns null until its own condition
 * fires - an install banner, a notification ask - so neither is on the
 * first-paint path, and neither needs to be in the chunk every page of the
 * estate downloads.
 *
 * ServiceWorkerUpdater was deferred too and then put back: sw-update.test.mjs
 * requires it in the shell, and that law is right. It is the control that tells
 * a reader a new build is waiting, so it should be able to speak as early as
 * possible. ~18KB is not worth widening someone else's law for.
 *
 * WorldCopyPolicy and GlobalPageOverlay are deliberately NOT deferred:
 * WorldCopyPolicy normalizes visible copy in a useEffect on load, and
 * GlobalPageOverlay renders immediately. Deferring either would show a frame
 * of un-normalized text or an unstyled overlay.
 */
const GlobalNotificationPrompt = dynamic(
  () => import('../src/components/ui/GlobalNotificationPrompt'),
  { ssr: false, loading: () => null }
);
const PassportVisit = dynamic(() => import('../src/components/rewards/PassportVisit'), { ssr: false, loading: () => null });
const WorldHubVisitTracker = dynamic(() => import('../src/world/WorldHubVisitTracker'), {
  ssr: false,
  loading: () => null,
});
const PWAInstallPrompt = dynamic(() => import('../src/components/ui/PWAInstallPrompt'), {
  ssr: false,
  loading: () => null,
});
const JarvisPanel = dynamic(
  () => import('../src/world/components/Jarvis/JarvisPanel').then((m) => m.JarvisPanel),
  { ssr: false, loading: () => null }
);
const GlobalPiPManager = dynamic(() => import('../src/components/social/GlobalPiPManager'), {
  ssr: false,
  loading: () => null,
});

const WorldCommandDock = dynamic(() => import('../src/components/ui/WorldCommandDock'), {
  ssr: false,
  loading: () => null,
});

const NewsletterCaptureBar = dynamic(
  () => import('../src/components/news/NewsletterCaptureBar'),
  { ssr: false, loading: () => null }
);

// Operator chrome is substantial and belongs only to admin routes.
// Keep its custom vector and machined-frame stylesheet out of the public shell.
const OperatorConsoleShell = dynamic(() => import('../src/components/admin/OperatorConsoleShell'));

const TRAINING_ROUTES_WITH_HEADER = new Set([
  '/hub/poker-academy',
  '/hub/training/academy',
  '/hub/training/academy/felt-lab',
  '/hub/training/academy/[phaseId]/[courseId]',
  '/hub/training/academy/exam/[examId]',
  '/hub/training/academy/verify/[code]',
  '/hub/training',
  '/hub/training/achievements',
  '/hub/training/blind-defense',
  '/hub/training/category/[categoryId]',
  '/hub/training/challenges',
  '/hub/training/clinic/[clinicId]',
  '/hub/training/final-table-sim',
  '/hub/training/hand-lab',
  '/hub/training/jarvis',
  '/hub/training/leaderboard',
  '/hub/training/live-hud-sync',
  '/hub/training/play/[gameId]',
  '/hub/training/progress',
  '/hub/training/pvp-lobby',
  '/hub/training/streaks',
  '/hub/training/study-group',
  '/hub/training/table-wizard',
  '/hub/training/tournament-prep',
  '/hub/training/tournament/[id]',
  '/hub/training/tournaments',
]);
const TRAINING_STANDALONE_ART_IDS = new Set([
  'tournament-prep',
  'final-table-sim',
  'quiz-gauntlet',
  'hand-lab',
  'bluff-catcher',
  'mixed-strategy-lab',
  'study-group',
]);

// Hub routes that do not mount UniversalHeader (or another shared shell) in
// their page module receive the exact same approved header here. This manifest
// is deliberately regression-tested because unrelated route-shell work must
// never remove global navigation from legacy and dynamic Hub pages again.
const HUB_ROUTES_WITHOUT_SHARED_HEADER = new Set([
  '/hub/admin',
  '/hub/admin/autofix',
  '/hub/admin/daily-content',
  '/hub/admin/pnm-search-gaps',
  '/hub/admin/home-game-operations',
  '/hub/admin/diamond-liability',
  '/hub/admin/player-survey',
  '/hub/email-preferences',
  '/hub/godmode',
  '/hub/gto-trainer',
  '/hub/hand-history',
  '/hub/home-games/in',
  '/hub/home-games/in/[state]',
  '/hub/home-games/in/[state]/[city]',
  '/hub/home-games/near-me',
  '/hub/install',
  '/hub/live/guest',
  '/hub/lives',
  '/hub/magazine',
  '/hub/magazine/[issue]',
  '/hub/magazine/[issue]/[story]',
  '/hub/magazine/live',
  '/hub/magazine/permission',
  '/hub/magazine/poker-rooms',
  '/hub/magazine/print/[issue]',
  '/hub/magazine/table-tent',
  '/hub/marketplace',
  '/hub/messenger/document-designs',
  '/hub/my-tournaments',
  '/hub/poker-near-me',
  '/hub/poker-tools',
  '/hub/poker/table/[tableId]',
  '/hub/post/[id]',
  '/hub/profile',
  '/hub/reliability/incidents/[id]',
  '/hub/reset-auth',
  '/hub/session-history',
  '/hub/settings/notifications',
  '/hub/social-media/[slug]',
  '/hub/social-media/compose',
  '/hub/take-a-seat',
  '/hub/tournaments',
  '/hub/trivia/survival',
  '/hub/verify-phone',
  '/hub/welcome',
  '/hub/wire',
  '/hub/wire/[edition]',
]);
// GlobalReportBugButton removed — bug reporting is inside every HamburgerMenu via ReportBugWidget
// ═══════════════════════════════════════════════════════════════════════════
// CACHE BUSTER — Clears stale caches on new deploys
// Uses build timestamp to detect version changes
// ═══════════════════════════════════════════════════════════════════════════
const BUILD_VERSION =
  process.env.NEXT_PUBLIC_BUILD_ID ||
  (typeof window !== 'undefined' && window.__NEXT_DATA__?.buildId) ||
  'stable'; // CRITICAL: Never use Date.now() — it changes every load and triggers cache clears every time

if (typeof window !== 'undefined') {
  const CACHE_VERSION_KEY = 'smarter_poker_cache_version';
  // localStorage THROWS SecurityError when storage is blocked (Safari "Block All
  // Cookies", locked-down enterprise webviews, Firefox with dom.storage disabled).
  // This runs at MODULE SCOPE, so an uncaught throw here means React never mounts
  // and the entire site is a white screen for those users.
  let storedVersion = null;
  try {
    storedVersion = localStorage.getItem(CACHE_VERSION_KEY);
  } catch (e) {
    storedVersion = null;
  }

  if (storedVersion && storedVersion !== BUILD_VERSION) {
    console.log('[Cache Buster] New version detected! Clearing caches...');
    console.log(
      `[Cache Buster] Old: ${storedVersion.slice(0, 8)}, New: ${BUILD_VERSION.slice(0, 8)}`
    );

    // Clear all caches
    if ('caches' in window) {
      caches.keys().then((names) => {
        names.forEach((name) => {
          console.log(`[Cache Buster] Deleting cache: ${name}`);
          caches.delete(name);
        });
      });
    }

    // ═══════════════════════════════════════════════════════════════════════
    // WEB PUSH FIX (2026-08-19) — DO NOT unregister the PWA service worker here.
    //
    // This block used to call registration.unregister() on EVERY service worker
    // on every version bump. Unregistering a service worker DESTROYS its
    // PushSubscription. Since BUILD_VERSION changes on every deploy, every
    // deploy silently wiped every user's push subscription while the server
    // kept reporting success against endpoints that no longer existed. That is
    // the root cause of "notifications never actually push to the phone."
    //
    // Caches are still cleared above, which is what actually fixes stale
    // chunks. Only FOREIGN service workers (legacy OneSignal, old scopes) are
    // unregistered now; the current /sw.js is left alone, and
    // PushSubscriptionSync repairs the subscription on the next boot.
    // ═══════════════════════════════════════════════════════════════════════
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        registrations.forEach((registration) => {
          // `waiting` MUST be in this chain. A registration that has installed
          // but not yet activated has active === null and installing === null,
          // so the old two-term lookup produced '' and fell through to
          // unregister() — destroying the push subscription of the very worker
          // this guard exists to protect.
          const worker = registration.active || registration.waiting || registration.installing;
          const url = worker?.scriptURL || '';
          // Fail CLOSED: an unknown scriptURL is left alone, never unregistered.
          if (!url) return;
          if (/\/sw\.js(\?|$)/.test(url)) return; // keep it — it owns the push subscription
          console.log('[Cache Buster] Unregistering foreign service worker:', url);
          registration.unregister();
        });
      });
    }
  } else if (process.env.NODE_ENV === 'development') {
    // ALWAYS aggressively unregister service workers in DEV mode to prevent HMR infinite loops
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        registrations.forEach((registration) => {
          console.log('[DEV PWA BUSTER] Forcing ServiceWorker unregistration');
          registration.unregister();
        });
      });
    }
  }

  // Store current version (same storage-blocked hazard as the read above)
  try {
    localStorage.setItem(CACHE_VERSION_KEY, BUILD_VERSION);
  } catch (e) {
    /* storage blocked — cache-busting simply no-ops */
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SUPABASE ABORT ERROR DEFENSE — Suppress harmless navigator.locks AbortError
  // This MUST run BEFORE React mounts to prevent the dev overlay from catching it.
  // The AbortError from @supabase/auth-js/locks.js is a known non-critical issue
  // that occurs during page transitions when in-flight session refreshes are aborted.
  // ═══════════════════════════════════════════════════════════════════════════
  window.addEventListener(
    'unhandledrejection',
    function earlyAbortSuppressor(event) {
      const msg = String(event?.reason?.message || event?.reason || '').toLowerCase();
      if (
        msg.includes('aborterror') ||
        msg.includes('signal is aborted') ||
        msg.includes('aborted without reason')
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        // Silently swallow — this is Supabase auth-js lock cleanup, not a real error
      }
    },
    true
  ); // 'true' = capture phase, fires before React's handler

  // ═══════════════════════════════════════════════════════════════════════════
  // GLOBAL AUTH FETCH INTERCEPTOR — Auto-inject JWT for all /api/ calls
  // ═══════════════════════════════════════════════════════════════════════════
  // This wraps window.fetch to automatically add the Authorization: Bearer header
  // to ALL internal API route calls (/api/*). This prevents 401 errors caused by
  // pages that forget to include the JWT token in their fetch requests.
  // Existing Authorization headers are preserved (not overwritten).
  // ═══════════════════════════════════════════════════════════════════════════
  const _originalFetch = window.fetch;
  // REQUEST-RUNAWAY-GUARD-1: loaded after the page starts, not with the
  // site-wide bundle (which has a module ceiling). Until it arrives nothing is
  // stopped, which is how the page behaved before the guard existed.
  let stopRunawayRequest = null;
  import('../src/lib/requestRunawayGuard.mjs')
    .then((guard) => { stopRunawayRequest = guard.stopRunawayRequest; })
    .catch(() => { /* the page works without the guard */ });
  // REFUSED-REQUESTS-READ-PLAINLY-EVERYWHERE-1: the limiter's generic refusal
  // is given its plain sentence here, once, for every plain fetch of one of
  // our routes. Loaded after the page starts for the same reason as the guard;
  // until it arrives an answer is returned exactly as before.
  let plainRefusals = null;
  import('../src/lib/refusedRequest.mjs')
    .then((refusals) => { plainRefusals = refusals.plainRefusals; })
    .catch(() => { /* the page works without it */ });
  window.fetch = function patchedFetch(input, init) {
    const runaway = stopRunawayRequest ? stopRunawayRequest(input, init) : null; if (runaway) return plainRefusals ? plainRefusals(input, runaway, window.location.origin) : runaway;
    // Determine the URL from the input
    let url = '';
    if (typeof input === 'string') {
      url = input;
    } else if (input instanceof Request) {
      url = input.url;
    } else if (input?.toString) {
      url = input.toString();
    }

    // Only intercept internal /api/ calls (not external Supabase REST calls)
    const isInternalApi =
      url.startsWith('/api/') || url.startsWith(window.location.origin + '/api/');

    // A public preview must read exactly what a signed-out visitor can read.
    // The browser omits cookies but cannot undo a bearer header we add here.
    const credentials = init?.credentials ?? (input instanceof Request ? input.credentials : undefined);
    if (isInternalApi && credentials !== 'omit') {
      // Check if Authorization header is already present
      const existingHeaders = init?.headers || {};
      let hasAuthHeader = false;

      if (existingHeaders instanceof Headers) {
        hasAuthHeader = existingHeaders.has('Authorization');
      } else if (Array.isArray(existingHeaders)) {
        hasAuthHeader = existingHeaders.some(([key]) => key.toLowerCase() === 'authorization');
      } else if (typeof existingHeaders === 'object') {
        hasAuthHeader = Object.keys(existingHeaders || {}).some(
          (k) => k.toLowerCase() === 'authorization'
        );
      }

      // If no Authorization header, inject one from localStorage
      if (!hasAuthHeader) {
        try {
          const authData = localStorage.getItem('smarter-poker-auth');
          if (authData) {
            const parsed = JSON.parse(authData);
            const token = parsed?.access_token;
            if (token) {
              init = init || {};
              if (existingHeaders instanceof Headers) {
                existingHeaders.set('Authorization', `Bearer ${token}`);
                init.headers = existingHeaders;
              } else if (typeof existingHeaders === 'object' && !Array.isArray(existingHeaders)) {
                init.headers = { ...existingHeaders, Authorization: `Bearer ${token}` };
              } else {
                init.headers = { Authorization: `Bearer ${token}` };
              }
            }
          }
        } catch (e) {
          console.warn('[App] Handled exception:', e?.message || e);
        }
      }
    }

    const sent = _originalFetch.call(window, input, init);
    return plainRefusals ? plainRefusals(input, sent, window.location.origin) : sent;
  };
  console.log('[ANTIGRAVITY] Global auth fetch interceptor installed');
}

// Dynamic import to avoid SSR issues with celebration animations
const CelebrationManager = dynamic(
  () =>
    import('../src/components/diamonds/CelebrationManager').then((mod) => mod.CelebrationManager),
  { ssr: false }
);

// Dynamic import for DiamondToast (3-second auto-dismiss popup)
const DiamondToast = dynamic(() => import('../src/components/diamonds/DiamondToast'), {
  ssr: false,
});


// Dynamic import for Global Error Catcher (catches async/event handler errors)
const GlobalErrorCatcher = dynamic(() => import('../src/components/ui/GlobalErrorCatcher'), {
  ssr: false,
});

// Dynamic import for Chunk Load Recovery (auto-reloads on stale chunks after deploy)
const ChunkLoadRecovery = dynamic(() => import('../src/components/ui/ChunkLoadRecovery'), {
  ssr: false,
});

// Dynamic import for New User Welcome Modal (never opened since 2026-12-17: its art announces a free VIP card)
const NewUserWelcomeModal = dynamic(() => import('../src/components/gates/NewUserWelcomeModal'), {
  ssr: false,
});

// ═══════════════════════════════════════════════════════════════════════════
// NAVIGATION GUARD — Prevents loading freeze when pressing back button
// Uses SYNCHRONOUS DOM manipulation for instant hiding (no React state delay)
// ═══════════════════════════════════════════════════════════════════════════
const NavigationContext = createContext({ isNavigating: false });

export function useNavigation() {
  return useContext(NavigationContext);
}

function NavigationGuard({ children }) {
  const router = useRouter();
  const [isNavigating, setIsNavigating] = useState(false);

  // ═══════════════════════════════════════════════════════════════════════
  // MOUNT-TIME SCROLL UNLOCK — runs on every fresh page load / hydration.
  // The routeChangeComplete valve only fires during in-app navigation.
  // If a user loads a page fresh (bookmark, direct URL, browser refresh)
  // after a Reels session left .reels-lock or overflow:hidden stranded,
  // scroll stays broken forever. This effect fires once on mount and
  // guarantees a clean scroll state before the page becomes interactive.
  // ═══════════════════════════════════════════════════════════════════════
  useEffect(() => {
    // Child dialogs can acquire a current lock before this parent effect runs.
    // The shared guard clears only stranded body/root locks and never stomps a
    // live registry owner.
    clearBodyScrollLockIfUnheld();
    document.body.style.position = '';
    document.body.style.width = '';
    document.body.style.touchAction = '';
    document.body.classList.remove('reels-lock');
    document.documentElement.classList.remove('reels-lock');

    // SCROLL-TO-TOP ON HARD REFRESH / MOUNT (Platform-wide) - ONCE.
    //
    // Corrected 2026-09-04. This used to re-issue scrollTo(0, 0) every 100ms
    // for the first half second "to defeat browser scroll restoration cache",
    // and it defeated the READER instead: any thumb that started scrolling
    // within 500ms of a page landing was yanked back to the top, on every
    // page of the hub. It is also why the footer hide-on-scroll contract
    // (e2e/global-footer-visual) was red on main from the day it landed -
    // the bar hid, then the interval scrolled the page to 0, which correctly
    // showed it again, 100 to 200ms after the flick.
    //
    // `history.scrollRestoration = 'manual'` is what stops the browser
    // restoring a position; it needs no belt. One immediate scrollTo covers
    // the first paint, and after that the scroll position belongs to the
    // person holding the phone.
    if (typeof window !== 'undefined') {
      if ('scrollRestoration' in window.history) {
        window.history.scrollRestoration = 'manual';
      }
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // ═══════════════════════════════════════════════════════════════════════
    // AUTH MIGRATION v6: Migrate to explicit 'smarter-poker-auth' key
    // Ensures cross-window session persistence by using consistent storage key
    // ═══════════════════════════════════════════════════════════════════════
    const AUTH_MIGRATION_VERSION = 'v6_2026_01_21_explicit_storage_key';
    const migrationKey = 'smarter_poker_auth_migration';
    const NEW_AUTH_KEY = 'smarter-poker-auth';

    if (typeof window !== 'undefined') {
      const completedMigration = localStorage.getItem(migrationKey);

      if (completedMigration !== AUTH_MIGRATION_VERSION) {
        console.log('[Auth Migration v6] Running storage key migration...');

        // Look for existing Supabase auth sessions with old auto-generated keys
        let migratedSession = false;
        const oldKeysToRemove = [];

        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('sb-') && key.includes('-auth-token')) {
            try {
              const sessionData = localStorage.getItem(key);
              if (sessionData && !localStorage.getItem(NEW_AUTH_KEY)) {
                // Migrate to new explicit key
                localStorage.setItem(NEW_AUTH_KEY, sessionData);
                console.log(`[Auth Migration v6] Migrated session from ${key} to ${NEW_AUTH_KEY}`);
                migratedSession = true;
              }
              // CRITICAL: Remove old Supabase key to prevent token refresh failure loop
              // If old key exists, Supabase will try to refresh it → 400 error → SIGNED_OUT
              oldKeysToRemove.push(key);
            } catch (e) {
              console.warn('[Auth Migration v6] Failed to migrate:', e);
            }
          }
        }

        // Remove old Supabase auth keys AFTER migration completes
        oldKeysToRemove.forEach((key) => {
          console.log(`[Auth Migration v6] Removing old key: ${key.substring(0, 20)}...`);
          localStorage.removeItem(key);
        });

        // Also clear any corrupted keys with newlines
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.includes('\n') || key.includes('\r'))) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach((key) => {
          console.log(`[Auth Migration v6] Removing corrupted key`);
          localStorage.removeItem(key);
        });

        localStorage.setItem(migrationKey, AUTH_MIGRATION_VERSION);
        console.log(`[Auth Migration v6] Complete! Migrated: ${migratedSession}`);
      }

      // ═══════════════════════════════════════════════════════════════════
      // CROSS-DEVICE SETTINGS SEED — Load DB settings into localStorage
      // This runs once on mount. If user is logged in on a new device,
      // their preferences (theme, poker felt, Geeves language, etc.)
      // are restored from profiles.app_settings JSONB.
      // Skip on /auth/* routes so cold-lead mobile signup/login stay lean.
      // ═══════════════════════════════════════════════════════════════════
      const isAuthEntryPath = /^\/auth(?:\/|$)/.test(window.location.pathname || '');
      if (!isAuthEntryPath) {
        import('../src/lib/appSettingsSync')
          .then(({ seedLocalStorageFromDB }) => {
            seedLocalStorageFromDB().catch((e) =>
              console.warn('[App] Handled promise rejection:', e?.message || e)
            );
          })
          .catch((e) => console.warn('[App] Handled promise rejection:', e?.message || e));
      }
    }

    // Skip SoundEngine preload on /auth/* routes (cinematicIntro warms explicitly on tap)
    const isAuthBootPath = typeof window !== 'undefined' && /^\/auth(?:\/|$)/.test(window.location.pathname || '');
    if (!isAuthBootPath) {
      SoundEngine.init().catch((err) => console.warn('[App] SoundEngine init failed:', err));
    }

    // Inject the hiding CSS on mount
    const style = document.createElement('style');
    style.id = 'nav-guard-style';
    style.textContent = `
      body.page-transitioning * {
        animation-play-state: paused !important;
        transition: none !important;
      }
      body.page-transitioning video,
      body.page-transitioning audio,
      body.page-transitioning iframe,
      body.page-transitioning canvas,
      body.page-transitioning .loading-overlay,
      body.page-transitioning [class*="loading"],
      body.page-transitioning [class*="spinner"],
      body.page-transitioning [class*="intro"],
      body.page-transitioning [class*="outro"],
      body.page-transitioning [class*="modal"],
      body.page-transitioning [class*="overlay"] {
        display: none !important;
        visibility: hidden !important;
        opacity: 0 !important;
      }
    `;
    if (!document.getElementById('nav-guard-style')) {
      document.head.appendChild(style);
    }

    const preservesReelsMedia = (nextUrl, routeOptions) => {
      if (window.location.pathname !== '/hub/reels') return false;
      try {
        const target = new URL(nextUrl, window.location.href);
        return target.origin === window.location.origin && target.pathname === '/hub/reels';
      } catch (_urlError) {
        return false;
      }
    };
    let transitionOwned = false;
    const handleStart = (nextUrl, routeOptions) => {
      if (/^\/hub\/(vip-membership|diamond-store)(?:[/?#]|$)/.test(nextUrl) &&
          !/^\/hub\/(vip-membership|diamond-store|verify-phone|welcome)(?:[/?#]|$)/.test(location.pathname)) {
        try {
          const key = vipPriorKey(getAuthUser());
          if (key) sessionStorage.setItem(key, location.pathname + location.search);
        } catch { /* optional */ }
      }
      // Both the canonical menu and shallow feed tabs change this same page.
      // Reels commits channel media only after its feed response succeeds.
      if (preservesReelsMedia(nextUrl, routeOptions)) return;
      // SYNCHRONOUS: Add class immediately (no React state delay)
      document.body.classList.add('page-transitioning');
      transitionOwned = true;

      // Force stop all media SYNCHRONOUSLY
      document.querySelectorAll('video').forEach((video) => {
        try {
          video.pause();
          video.currentTime = 0;
          video.src = '';
          video.load();
        } catch (e) {
          console.warn('[App] Handled exception:', e?.message || e);
        }
      });
      document.querySelectorAll('audio').forEach((audio) => {
        try {
          audio.pause();
        } catch (e) {
          console.warn('[App] Handled exception:', e?.message || e);
        }
      });
      document.querySelectorAll('iframe').forEach((iframe) => {
        try {
          iframe.src = 'about:blank';
        } catch (e) {
          console.warn('[App] Handled exception:', e?.message || e);
        }
      });

      // roadmap #47: advance only when the pathname actually changes. Query,
      // hash, and shallow updates keep the current page mounted; treating them
      // as a new generation would make handleComplete sweep a dialog that is
      // still open and unlock the document behind it.
      let pathnameChanged = true;
      try {
        pathnameChanged = new URL(nextUrl, window.location.href).pathname !== window.location.pathname;
      } catch (_urlError) {
        // An unparseable target is safest to treat as a real navigation.
      }
      if (pathnameChanged) advanceScrollLockGeneration();

      // Also set React state (for components that check it)
      setIsNavigating(true);
    };

    const handleComplete = (nextUrl, routeOptions) => {
      const preserveMedia = preservesReelsMedia(nextUrl, routeOptions);
      if (preserveMedia && !transitionOwned) return;
      // Entry from another page must reveal the incoming Reels player. The
      // destination pathname cannot tell whether this guard hid the old page.
      document.body.classList.remove('page-transitioning');
      transitionOwned = false;
      setIsNavigating(false);
      if (preserveMedia) return;
      // Scroll to the very top so the global header is always visible, unless the
      // link named a section of the new page (`/page#section`): land on that.
      const land = () => {
        const id = String(nextUrl || '').split('#')[1];
        const section = id ? document.getElementById(id) : null;
        if (section) section.scrollIntoView({ block: 'start', behavior: 'instant' });
        else window.scrollTo({ top: 0, behavior: 'instant' });
      };
      land();
      setTimeout(() => requestAnimationFrame(land), 100);
      // ═══════════════════════════════════════════════════════════════════
      // SCROLL SAFETY VALVE — Clear any stale overflow:hidden left by
      // modals, reels, or overlays that failed to restore body scroll
      // during their unmount cleanup. This prevents the "can't scroll"
      // regression on mobile and desktop when components set
      // document.body.style.overflow = 'hidden' but don't reset it.
      // Also clears .reels-lock class in case Reels left it on body.
      //
      // roadmap #47: this used to clear `overflow` unconditionally, which made
      // it the exact opposite of the counter-aware failsafe further down this
      // same file — one stomped a lock a live arena legitimately held while
      // the other refused to. Sweep the previous page's leaked locks first,
      // then clear only if nobody is left holding one. The other properties
      // below have no reference count and no live holder, so they stay
      // unconditional.
      // ═══════════════════════════════════════════════════════════════════
      sweepStaleScrollLocks();
      clearBodyScrollLockIfUnheld();
      document.body.style.position = '';
      document.body.style.width = '';
      document.body.style.touchAction = '';
      document.body.classList.remove('reels-lock'); // FIX: clear Reels class lock
      // The shared registry now locks the document root as well as the body;
      // the guarded helper above preserves any incoming live lock.
      document.documentElement.classList.remove('reels-lock'); // FIX: clear html lock too
    };

    // Leaving the streaming surfaces releases the camera and mic. Nothing did
    // this before 2026-09-08: GoLiveModal's teardown pointed at a page-level
    // handler that did not exist, so the stream survived modal close, every
    // client-side navigation and logout, until a full page reload.
    const handleMediaRelease = (url) => {
      try {
        releaseMediaStreamOnLeave(router.pathname, url);
      } catch (_) {
        /* never let a cleanup helper block navigation */
      }
    };

    const handleError = (_error, nextUrl, routeOptions) => handleComplete(nextUrl, routeOptions);

    router.events.on('routeChangeStart', handleStart);
    router.events.on('routeChangeStart', handleMediaRelease);
    router.events.on('routeChangeComplete', handleComplete);
    router.events.on('routeChangeError', handleError);

    return () => {
      router.events.off('routeChangeStart', handleMediaRelease);
      router.events.off('routeChangeStart', handleStart);
      router.events.off('routeChangeComplete', handleComplete);
      router.events.off('routeChangeError', handleError);
      // Cleanup class if component unmounts during transition
      document.body.classList.remove('page-transitioning');
    };
  }, [router.events]);

  return (
    <NavigationContext.Provider value={{ isNavigating }}>{children}</NavigationContext.Provider>
  );
}

/**
 * App Root - AntiGravityProvider wraps everything for automatic boot.
 * ThemeProvider handles dark/light mode with localStorage persistence.
 * UnreadProvider tracks unread message count globally.
 * NavigationGuard prevents loading freeze on back button navigation.
 * On startup, Anti-Gravity:
 *   1. Verifies required env vars
 *   2. Initializes runtime
 *   3. Connects to Supabase
 *   4. Prints heartbeat proof to console
 *
 * If any requirement fails → fail-closed → SystemOffline screen
 */
// PHONE VERIFY VIP GATE — RETIRED (2026-10-07). Nothing set its
// `needs_phone_verify` flag any more and its modal advertised a 90-day card.
// Phone verification lives on /hub/verify-phone (500 Diamonds, never VIP
// since 2026-12-17), reached as a new player's first screen and from the hub
// hamburger menu until verified.

// ═══════════════════════════════════════════════════════════════════════════
// WELCOME MODAL GATE — Renders NewUserWelcomeModal on first hub visit
// Reads showWelcomeModal / dismissWelcomeModal from AvatarContext
// ═══════════════════════════════════════════════════════════════════════════
function WelcomeModalGate() {
  const router = useRouter();
  const { showWelcomeModal, dismissWelcomeModal, user } = useAvatar();

  // Only show on hub pages
  const path = router.asPath;
  if (!path.startsWith('/hub')) return null;
  if (!showWelcomeModal) return null;

  return (
    <NewUserWelcomeModal
      isOpen={true}
      onClose={dismissWelcomeModal}
      userName={user?.user_metadata?.full_name || user?.user_metadata?.poker_alias || ''}
    />
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// EASTER EGG WATCHER — makes the 67-egg catalog reachable
// Renders nothing. Asks the server to re-check which eggs this user has earned
// (on sign-in, and whenever a surface fires `sp-egg-check`) and toasts the
// ones that land. Detection is entirely server-side: this never names an egg.
// @see src/lib/rewards/eggVerifiers.js
// ═══════════════════════════════════════════════════════════════════════════
function EasterEggWatcher() {
  const { user } = useAvatar();
  useEasterEggSweep(user?.id || null);
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// PRESENCE HEARTBEAT (2026-11-11) - the signed-in person's one heartbeat on
// every World Hub page, so Messenger, the feed and profiles read them Online
// while they use the app. Renders nothing. @see src/lib/presenceHeartbeat.mjs
// ═══════════════════════════════════════════════════════════════════════════
function PresenceHeartbeat() {
  const { user } = useAvatar();
  usePresenceHeartbeat(user?.id || null);
  // Where they are, for their club's Player Management (2026-12-31).
  // @see src/lib/presenceLocation.mjs
  usePresenceLocation(user?.id || null);
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// JARVIS MOUNTS ON FIRST OPEN (2026-11-27)
//
// next/dynamic kept JarvisPanel out of the _app chunk, but it was rendered
// unconditionally, so its chunk (~33 KB compressed) was still fetched on
// every page right after hydration, counted against every route's mobile JS
// budget (e2e/mobile-budget.spec.ts). JarvisPanel returns null while closed
// and does no work then (its only effect starts a conversation when isOpen
// turns true), so it mounts on the first open and STAYS mounted - closing and
// reopening keeps the conversation exactly as before. (GlobalPiPManager no
// longer imports LiveStreamService, #3259, so it stays rendered as it is.)
// ═══════════════════════════════════════════════════════════════════════════
function DeferredJarvisPanel({ isOpen, onClose }) {
  const [opened, setOpened] = useState(isOpen);
  useEffect(() => {
    if (isOpen) setOpened(true);
  }, [isOpen]);
  if (!opened && !isOpen) return null;
  return <JarvisPanel isOpen={isOpen} onClose={onClose} />;
}

// ═════════════════════════════════════════════════════════════════════════════
// MARKETPLACE ROUTES THAT OWN THEIR FOOTER
// ═════════════════════════════════════════════════════════════════════════════
// These five addresses are one page component rendered with a different
// `initialTab`. That page owns a restrained in-flow Marketplace commerce
// footer, so the fixed illustrated footer must not mount on top of it.
//
// Measured on production at 1440x1000 before this set existed: the fixed
// footer is 132px tall at z-index 900, and neither body nor main reserved any
// clearance for it. On /hub/vip-membership it covered all three VIP plan
// purchase buttons and every Marketplace commerce link; on /hub/merch-store,
// /hub/smarter-rewards and /hub/club-shop it covered the commerce links and
// the Club Shop heading.
//
// Only fixed-footer rendering is suppressed. Each route keeps its Marketplace
// world copy identity, so Title Case and long-bar normalization stay active.
// Marketplace subpages (cart, orders, wishlist, fulfillment, compare, manage
// and the dynamic detail routes) are audited separately and keep their
// existing footer behavior.
const MARKETPLACE_PAGE_OWNED_FOOTER_ROUTES = new Set([
  '/hub/diamond-store',
  '/hub/vip-membership',
  '/hub/vip-membership/[plan]',
  '/hub/vip-membership/gift/[plan]',
  '/hub/merch-store',
  '/hub/smarter-rewards',
  '/hub/club-shop',
]);

const MessengerDockHost = dynamic(() => import('../src/components/messenger/MessengerDockHost'), { ssr: false });

export default function App({ Component, pageProps }) {
  useEffect(() => installSingleFieldFocus(document), []);
  useEffect(() => {
    let cancelled = false;
    import('../src/lib/offerwall/preloadEarnFeed.mjs')
      .then((m) => {
        if (!cancelled) return m.preloadEarnDiamondsFeed();
        return false;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    let cleanup = null;
    let cancelled = false;
    import('../src/lib/searchInputHardening.mjs')
      .then((m) => {
        if (cancelled) return;
        cleanup = m.installGlobalSearchInputHardening(document, window);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (typeof cleanup === 'function') cleanup();
    };
  }, []);
  // One global header store per app instance (per request on the server).
  const [globalHeaderStore] = useState(createGlobalHeaderStore);
  const router = useRouter();
  const { isOpen: isJarvisOpen, onClose: onJarvisClose } = useJarvis();
  const isCommander = router.asPath.startsWith('/commander');

  // Determine if this route requires global capitalization per User specification
  const path = router.asPath.split(/[?#]/, 1)[0];
  const automaticPlayerWrites = path !== '/admin' && !path.startsWith('/admin/');
  const isTrainingRoute = path === '/hub/poker-academy' || path === '/hub/training' || path.startsWith('/hub/training/');
  const trainingPathLeaf = path.split('/').filter(Boolean).at(-1);
  const candidateTrainingArtId =
    typeof router.query.gameId === 'string'
      ? router.query.gameId
      : TRAINING_STANDALONE_ART_IDS.has(trainingPathLeaf)
        ? trainingPathLeaf
        : null;
  const trainingArtId =
    candidateTrainingArtId && /^[a-z0-9-]{3,40}$/.test(candidateTrainingArtId)
      ? candidateTrainingArtId
      : null;
  const trainingRouteArt = trainingArtId
    ? `/images/training/casino-realism/${trainingArtId}.webp`
    : null;

  // Several legacy training pages already own the unchanged global header.
  // All other training routes receive the same component here so the complete
  // training library has consistent navigation without duplicating headers.
  const trainingPageOwnsHeader = TRAINING_ROUTES_WITH_HEADER.has(router.pathname);
  // A page may declare `Page.getLayout = (page) => <Shell>{page}</Shell>` so
  // that every state it renders (loading, not-found, error, content) sits in
  // the same frame. Club Commander player pages use it for CommanderPageShell.
  const renderWithPageLayout = typeof Component.getLayout === 'function' ? Component.getLayout : (page) => page;
  // `/hub/club-arena` is served by the embedded Club Arena SPA, but Next can
  // classify it as the dynamic `/hub/[orbId]` page before the static rewrite
  // takes over. Resolve ownership from the real URL first so the generic orb
  // footer can never leak onto Club Arena's footerless lobby or double-mount
  // over its internal routes.
  const resolvedPath =
    (router.asPath || router.pathname).split(/[?#]/, 1)[0].replace(/\/+$/, '') || '/';
  const isErrorRoute =
    router.pathname === '/404' ||
    router.pathname === '/500' ||
    router.pathname === '/_error' ||
    resolvedPath === '/404' ||
    resolvedPath === '/500';
  const hasUnexpandedDynamicBracket = /\[[^\]]+\]/.test(resolvedPath);
  const defaultCanonical = hasUnexpandedDynamicBracket || isErrorRoute
    ? null
    : resolvedPath === '/'
      ? 'https://smarter.poker/'
      : `https://smarter.poker${resolvedPath}`;
  // Query-state changes must not remount the full-screen Reel viewer or the
  // Stable Admin console, browsing search, or Personal Assistant settings while
  // their in-flight work and keyboard state settle. Leaks consumes settings=1
  // after opening its sheet; Review changes ?hand= after selecting a saved hand.
  // Remounting either would close the sheet or reset the player's active filters.
  // Bankroll Manager switches every section with ?view= / ?type=: a remount per
  // tap re-read the whole ledger and reset its location and game-type filters.
  // Academy course tabs and lessons use shallow query navigation within a course.
  // Auth pages strip ?authError= / ?provider= with shallow router.replace after
  // reading them; remounting <PageErrorBoundary> on that query cleanup wiped the
  // OAuth cancel notice, provider error banner, and prefilled lead inputs in 1 frame.
  // Other routes are rebuilt by a real navigation to another URL and kept through
  // a shallow one: usePageInstanceKey, which is why no new page belongs in this list.
  const pageErrorBoundaryKey = resolvedPath === '/hub/reels' || resolvedPath === '/admin' || resolvedPath === '/hub/bankroll-manager' || resolvedPath === '/hub/video-library' || resolvedPath === '/hub/personal-assistant/leaks' || resolvedPath === '/hub/personal-assistant/review' || resolvedPath === '/auth/signup' || resolvedPath === '/auth/login' || /^\/hub\/training\/academy\/phase-\d+\/course-\d+-\d+$/.test(resolvedPath)
    ? resolvedPath
    : router.asPath;
  const pageInstanceKey = usePageInstanceKey(pageErrorBoundaryKey, router.asPath);
  // Every Poker Near Me route owns a complete SEOHead. Keeping the generic
  // social defaults mounted as a separate next/head instance causes both the
  // default and route-specific Open Graph/Twitter tags to survive SSR, leaving
  // crawlers to choose between contradictory previews. Scope the suppression
  // to this fully-covered route family; unrelated pages still inherit the
  // platform defaults.
  const pokerNearMeOwnsSocialMetadata =
    resolvedPath === '/hub/poker-near-me' || resolvedPath.startsWith('/hub/poker-near-me/');
  const isClubArenaRoute = isClubArenaOwnedRoute(resolvedPath);
  const isOperatorConsole = isOperatorConsoleRoute(resolvedPath);
  const isPrintProofRoute =
    router.pathname === '/hub/magazine/print/[issue]' ||
    router.pathname === '/hub/magazine/table-tent' ||
    resolvedPath.startsWith('/hub/magazine/print/') ||
    resolvedPath === '/hub/magazine/table-tent' ||
    resolvedPath.startsWith('/hub/magazine/table-tent/');
  const isTvDisplayRoute =
    router.pathname === '/display/[slug]' ||
    resolvedPath === '/display' ||
    resolvedPath.startsWith('/display/');
  const hubPageNeedsHeader =
    HUB_ROUTES_WITHOUT_SHARED_HEADER.has(router.pathname) && !isTvDisplayRoute;
  const isTvDisplayPreview =
    isTvDisplayRoute &&
    (router.query?.preview === '1' ||
      router.query?.preview === 'true' ||
      /[?&]preview=(?:1|true)(?:&|#|$)/i.test(router.asPath || ''));
  const suppressWorldFooterOnMarketplaceStore =
    MARKETPLACE_PAGE_OWNED_FOOTER_ROUTES.has(resolvedPath) ||
    MARKETPLACE_PAGE_OWNED_FOOTER_ROUTES.has(router.pathname);
  const bottomNavRouteConfig =
    isTvDisplayRoute || isClubArenaRoute || suppressWorldFooterOnMarketplaceStore || isPrintProofRoute
      ? null
      : bottomNavRoutes[router.pathname] || null;
  // All five Marketplace storefronts own an in-flow commerce footer instead of
  // the fixed artwork footer, not just Page 1. Keep their Marketplace identity
  // independent from footer rendering so Title Case and banned-long-bar
  // normalization remain active on those routes.
  const routeWorldFooterConfig = isClubArenaRoute ? null : resolveWorldFooter(resolvedPath);
  const worldCopyWorldId = routeWorldFooterConfig?.id || (isStandaloneAcademyPage(resolvedPath) ? 'training' : null);
  const bottomNavConfig = suppressWorldFooterOnMarketplaceStore || isTvDisplayRoute
    ? null
    : routeWorldFooterConfig || (bottomNavRouteConfig ? getFallbackFooter() : null);
  const [isEmbedded, setIsEmbedded] = useState(false);

  // Two legacy settings surfaces intentionally suppress platform chrome when
  // embedded. Evaluate after hydration so server and first client render agree.
  // 2026-09-04: notice a revoked session. PostgREST checks signatures, not
  // session rows, so a session deleted behind the user keeps answering 200
  // here for seven days. See src/lib/sessionLiveness.js.
  useEffect(() => {
    import('../src/lib/sessionLiveness')
      .then((m) => m.installSessionLivenessWatch())
      .catch(() => {});
  }, []);

  // 2026-11-11: keep the first UTM-tagged landing so sign-up can record
  // which channel brought the account. See src/lib/acquisition/firstTouch.mjs.
  useEffect(() => {
    import('../src/lib/acquisition/firstTouch.mjs')
      .then((m) => m.recordFirstTouch())
      .catch(() => {});
    import('../src/lib/growth/persistSignupAttribution.mjs')
      .then((m) => m.persistSignupAttribution())
      .catch(() => {});
  }, []);

  // Meta Pixel PageView. The dataset id defaults on; NEXT_PUBLIC_META_PIXEL_ID=off
  // disables it, and Do Not Track / Global Privacy Control skip it. The first
  // load is not a routeChangeComplete, so it is fired here, and client
  // navigations are fired below.
  useEffect(() => {
    import('../src/lib/meta/pixel')
      .then((m) => {
        m.bootMetaPixel();
        m.trackMetaPageView();
      })
      .catch(() => {});
    // Reddit Pixel PageVisit (off until NEXT_PUBLIC_REDDIT_PIXEL_ID is set).
    import('../src/lib/reddit/pixel')
      .then((m) => {
        m.bootRedditPixel();
        m.trackRedditPageVisit();
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onRoute = () => {
      import('../src/lib/meta/pixel')
        .then((m) => m.trackMetaPageView())
        .catch(() => {});
      import('../src/lib/reddit/pixel')
        .then((m) => m.trackRedditPageVisit())
        .catch(() => {});
    };
    router.events.on('routeChangeComplete', onRoute);
    return () => router.events.off('routeChangeComplete', onRoute);
  }, [router.events]);

  useEffect(() => {
    try {
      setIsEmbedded(window.self !== window.top);
    } catch (_) {
      setIsEmbedded(true);
    }
  }, []);

  const isEmbedRoute = Boolean(
    (router?.pathname && router.pathname.startsWith('/embed/')) ||
    resolvedPath.startsWith('/embed/')
  );
  // /hub/welcome is a new player's first screens. No header, dock, banner or
  // prompt may draw over or before them (CLAUDE.md 10.73).
  const isFirstRunScreen = router.pathname === '/hub/welcome' || router.pathname === '/hub/take-a-seat';
  const hideGlobalChrome = isEmbedded || isEmbedRoute || isFirstRunScreen;
  const isAcademyLessonReader =
    (router.pathname === '/hub/training/academy/[phaseId]/[courseId]' && router.query.tab !== 'lab') ||
    (router.pathname === '/hub/training/academy/exam/[examId]' && /\/(?:(?:testout-)?course-\d+-\d+|phase-\d+|capstone)$/.test(resolvedPath));
  const showBottomNav = Boolean(
    !isTvDisplayRoute && !isAcademyLessonReader && !isPrintProofRoute && !isEmbedRoute && !isFirstRunScreen && bottomNavConfig && !(bottomNavRouteConfig?.hideInIframe && hideGlobalChrome)
  );

  // Do NOT capitalize specific poker/trainer tool screens where exact statistical/range string casing (e.g., AQs, cbet, EV) is mathematically critical
  const isPokerTool =
    path === '/hub/poker-academy' ||
    path.includes('/training') ||
    path.includes('/gto') ||
    path.includes('/solver') ||
    path.includes('/sandbox');

  // Apply to Settings, Hub, Commander, Club Arena, and Union screens
  const shouldCapitalize =
    (path.includes('/settings') ||
      path.startsWith('/hub') ||
      path.startsWith('/commander') ||
      path.includes('/club') ||
      path.includes('/union')) &&
    !isPokerTool;

  // Global Failsafe: Clear stranded scroll locks on route change.
  // roadmap #47: kept as a second, independent pass because the handler above
  // lives inside a large effect that other work could regress; this one does
  // nothing unless the page is genuinely stranded (locked with no holder), so
  // running it twice costs nothing and it cannot free a live lock.
  useEffect(() => {
    const handleRouteChange = () => {
      clearBodyScrollLockIfUnheld();
    };
    router.events.on('routeChangeComplete', handleRouteChange);
    return () => router.events.off('routeChangeComplete', handleRouteChange);
  }, [router]);

  // THE APP REOPENS WHERE YOU LEFT IT (Dan, 2026-09-13). Record the route
  // the player is on, so the standalone PWA can come back to it instead of to
  // start_url. The restore half is the inline script in pages/_document.js;
  // the contract and the exclusions are documented in src/lib/resumeRoute.js.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => installLastRouteRecorder(router), [router]);

  // First-party GEO attribution: record inbound visits referred by AI answer engines
  // (ChatGPT, Perplexity, Claude, Copilot, Gemini, etc.) once per browser session.
  useEffect(() => {
    import('../src/lib/seo/aiReferralTracker')
      .then(({ recordAiReferralVisit }) => recordAiReferralVisit())
      .catch(() => null);
  }, []);

  return (
    <SWRConfig value={{ ...SWR_DEFAULTS, provider: swrLocalStorageProvider }}>
      <GlobalHeaderSlotContext.Provider value={globalHeaderStore}>
      <div
        className={`${orbitron.variable} ${inter.variable} ${plusJakartaSans.variable} ${spaceGrotesk.variable} ${rajdhani.variable} ${robotoCondensed.variable} ${ibmPlexMono.variable} ${shouldCapitalize ? 'capitalize-world' : ''} ${worldCopyWorldId ? WORLD_COPY_SCOPE_CLASS : ''}`}
        data-sp-scroll-shell={showBottomNav ? 'docked' : suppressWorldFooterOnMarketplaceStore ? 'store' : undefined}
        style={{ minHeight: showBottomNav ? '100dvh' : 'inherit' }}
      >
        <>
          {/* PWA Manifest — route-based: Commander gets its own manifest/icon/title */}
          <Head>
            {/* Nobody ever declared a viewport meta - production served
                Next's bare default 'width=device-width' with NO
                initial-scale. Without initial-scale=1, mobile Safari applies
                its own scaling heuristics, which amplified the
                native-input-chrome bug on /auth/login (oversized fields,
                focus zoom). Declared once here per Next.js convention
                (_app, not _document). */}
            <meta
              name="viewport"
              content={
                isTvDisplayRoute && !isTvDisplayPreview
                  ? 'width=1920, viewport-fit=cover'
                  : 'width=device-width, initial-scale=1, viewport-fit=cover'
              }
            />
            {defaultCanonical && <link key="canonical" rel="canonical" href={defaultCanonical} />}
            <meta key="fb-app-id" property="fb:app_id" content="838993589254717" />
            <meta key="facebook-domain-verification" name="facebook-domain-verification" content="4biffukm6rd9wm7ogpjnepwrimua7c" />
            {/* These defaults must live inside next/head. _document metadata
                cannot be deduplicated, so route-level SEOHead used to produce
                two contradictory social previews. */}
            {!pokerNearMeOwnsSocialMetadata && (
              <>
                <meta key="og-site-name" property="og:site_name" content="Smarter.Poker" />
                <meta key="og-type" property="og:type" content="website" />
                <meta key="og-locale" property="og:locale" content="en_US" />
                {!isErrorRoute && (
                  <meta key="og-url" property="og:url" content={defaultCanonical || 'https://smarter.poker/'} />
                )}
                <meta key="og-title" property="og:title" content="Smarter.Poker: Free Poker Training, Clubs And Live Games" />
                <meta key="og-description" property="og:description" content="Free Poker Platform: GTO Training, Private Clubs In Poker Arena, Live Venues & Bankroll Tools. Free To Play. No Buy-In Necessary." />
                {/* og-card.jpg is the 1200x630 hero crop of og-default.png
                    (2026-09-17). The full poster is 1200x2151; every social
                    card crops to about 1.91:1, so it showed a random band of
                    the poster. The crop shows the title, the tagline and the
                    table. og-default.png stays for the pages that still name
                    it. */}
                <meta key="og-image" property="og:image" content="https://smarter.poker/images/og-card.jpg" />
                <meta key="og-image-width" property="og:image:width" content="1200" />
                <meta key="og-image-height" property="og:image:height" content="630" />
                <meta key="og-image-type" property="og:image:type" content="image/jpeg" />
                <meta key="og-image-alt" property="og:image:alt" content="Smarter.Poker: Free GTO Poker Training, Private Poker Clubs And Live Games" />
                <meta key="twitter-card" name="twitter:card" content="summary_large_image" />
                <meta key="twitter-site" name="twitter:site" content="@SmarterPoker" />
                <meta key="twitter-title" name="twitter:title" content="Smarter.Poker: Free Poker Training, Clubs And Live Games" />
                <meta key="twitter-description" name="twitter:description" content="Free Poker Platform: GTO Training, Private Clubs In Poker Arena, Live Venues & Bankroll Tools. Free To Play. No Buy-In Necessary." />
                <meta key="twitter-image" name="twitter:image" content="https://smarter.poker/images/og-card.jpg" />
              </>
            )}

            {shouldCapitalize && (
              <style
                dangerouslySetInnerHTML={{
                  __html: `
              /* Target ONLY structural UI elements, buttons, headers, and discrete labels */
              .capitalize-world .settingLabel,
              .capitalize-world .settingDesc,
              .capitalize-world button,
              .capitalize-world a.nav-link,
              .capitalize-world .orb-badge,
              .capitalize-world label,
              .capitalize-world .ui-heading,
              .capitalize-world .menu-item,
              .capitalize-world .tab-label,
              .capitalize-world .btn,
              .capitalize-world .button-text {
                text-transform: capitalize !important;
                white-space: normal !important;
                word-wrap: break-word !important;
              }

              /* Protect user inputs and system globals from capitalization */
              .capitalize-world input, 
              .capitalize-world textarea, 
              .capitalize-world select, 
              .capitalize-world [contenteditable="true"], 
              .capitalize-world .no-capitalize,
              .capitalize-world .no-capitalize *,
              .capitalize-world [data-pa-verbatim],
              .capitalize-world [data-pa-verbatim] * {
                text-transform: none !important;
              }
            `,
                }}
              />
            )}

            {isCommander ? (
              <>
                <link rel="manifest" href="/commander-manifest.json" />
                <link
                  rel="apple-touch-icon"
                  sizes="180x180"
                  href="/icons/commander-apple-touch-icon.png"
                />
                <link
                  rel="icon"
                  type="image/png"
                  sizes="192x192"
                  href="/icons/commander-icon-192.png"
                />
                <link
                  rel="icon"
                  type="image/png"
                  sizes="512x512"
                  href="/icons/commander-icon-512.png"
                />
                <meta name="apple-mobile-web-app-title" content="Club Commander" />
                <meta name="application-name" content="Club Commander" />
              </>
            ) : (
              <>
                <link rel="manifest" href="/manifest.json" />
                <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
                <link rel="icon" type="image/png" sizes="48x48" href="/icons/smarter-serp-48.png" />
                <link
                  rel="apple-touch-icon"
                  sizes="180x180"
                  href="/icons/smarter-crest-180.png"
                />
                <link rel="icon" type="image/png" sizes="192x192" href="/icons/smarter-crest-192.png" />
                <link rel="icon" type="image/png" sizes="512x512" href="/icons/smarter-crest-512.png" />
                <meta name="apple-mobile-web-app-title" content="Smarter.Poker" />
                <meta name="application-name" content="Smarter.Poker" />
              </>
            )}
          </Head>
          <AntiGravityProvider skipHealthCheck={resolvedPath.startsWith('/auth/')}>
            <WorldCopyPolicy worldId={worldCopyWorldId} />
            <ThemeProvider>
              <UnreadProvider>
                <AvatarProvider automaticPlayerWrites={automaticPlayerWrites}>
                  <WorldHubVisitTracker />
                  <ExternalLinkProvider>
                    <PushProvider>
                      <TrainingSettingsProvider>
                        <NavigationGuard>
                          <ActiveIdentityProvider>
                            <CallProvider>
                            <WorldThemeProvider>
                              {!isTvDisplayRoute && !isAcademyLessonReader && !hideGlobalChrome && !isPrintProofRoute && !isOperatorConsole && !isClubArenaRoute && (
                                <HubErrorBoundary name="Guest Conversion Bar" fallback={<></>}>
                                  <GuestConversionBar />
                                  <SmarterQuickSignupSheet />
                                  <SmarterEngagedConversionPrompt />
                                  <SmarterUnlockedWelcomeBanner />
                                  <KingsClubOfferBanner />
                                  {automaticPlayerWrites && <KingsClubAdOfferBanner />}
                                  <SmarterMobileStickyCta />
                                  <SmarterStarterChecklistBanner />
                                </HubErrorBoundary>
                              )}
                              <PageErrorBoundary key={pageInstanceKey} resetOn={router.asPath}>
                                {isTrainingRoute ? (
                                  <div
                                    className="sp-training-route-shell"
                                    data-training-route={router.pathname}
                                    data-training-art={trainingRouteArt ? trainingArtId : undefined}
                                    style={
                                      trainingRouteArt
                                        ? {
                                            '--sp-training-route-art': `url("${trainingRouteArt}")`,
                                          }
                                        : undefined
                                    }
                                  >
                                    {!trainingPageOwnsHeader && <UniversalHeader pageDepth={2} />}
                                    <div className="sp-training-page-stage smarterdesign">
                                      <Component {...pageProps} />
                                    </div>
                                  </div>
                                ) : isOperatorConsole ? (
                                  <OperatorConsoleShell>
                                    {hubPageNeedsHeader && <UniversalHeader />}
                                    <Component {...pageProps} />
                                  </OperatorConsoleShell>
                                ) : (
                                  <>
                                    {!isFirstRunScreen && hubPageNeedsHeader && <UniversalHeader />}
                                    {renderWithPageLayout(<Component {...pageProps} />)}
                                  </>
                                )}
                              </PageErrorBoundary>
                              {!isTvDisplayRoute && !isAcademyLessonReader && !hideGlobalChrome && !isPrintProofRoute && !isClubArenaRoute && <WorldCommandDock />}
                              {!isTvDisplayRoute && !isAcademyLessonReader && !hideGlobalChrome && !isClubArenaRoute && !isPrintProofRoute && !isOperatorConsole && path.startsWith('/hub') && automaticPlayerWrites && <ActivePokerSeatLink />}
                              {!isTvDisplayRoute && !isAcademyLessonReader && !hideGlobalChrome && !isClubArenaRoute && !isPrintProofRoute && !isOperatorConsole && path.startsWith('/hub') && <BackToClubLink />}
                              {!isTvDisplayRoute && !isAcademyLessonReader && !hideGlobalChrome && !isClubArenaRoute && !isPrintProofRoute && !isOperatorConsole && path !== '/hub/messenger' && !path.startsWith('/auth/') && automaticPlayerWrites && <MessengerDockHost />}
                              {showBottomNav && (
                                <BottomNavSpacer
                                  config={bottomNavConfig}
                                  noSafeArea={Boolean(bottomNavRouteConfig?.noSafeArea)}
                                />
                              )}
                              {showBottomNav && (
                                <BottomNavBar
                                  config={bottomNavConfig}
                                  theme={bottomNavRouteConfig?.theme || bottomNavConfig.theme}
                                  noSafeArea={Boolean(bottomNavRouteConfig?.noSafeArea)}
                                />
                              )}
                              {/* Mobile foundation (Phase 0a): one offline pill for
                                  every route. SSR-safe (renders null until the
                                  browser reports offline after hydration). */}
                              {!isEmbedRoute && !isTvDisplayRoute && (
                                <HubErrorBoundary name="Offline Bar" fallback={<></>}>
                                  <OfflineBar />
                                </HubErrorBoundary>
                              )}
                              <HubErrorBoundary name="Newsletter Capture" fallback={<></>}>
                                {!isTvDisplayRoute && !isAcademyLessonReader && !hideGlobalChrome && !isPrintProofRoute && <NewsletterCaptureBar />}
                              </HubErrorBoundary>
                              {/* Page tutorials (Dan 2026-09-03): one provider for
                                  every route; the prompt, the tour and the
                                  hamburger "Page Tutorial" row all read from
                                  src/tutorials/index.js. */}
                              <HubErrorBoundary name="Page Tutorial" fallback={<></>}>
                                {!isTvDisplayRoute && !hideGlobalChrome && !isPrintProofRoute && <TutorialProvider />}
                              </HubErrorBoundary>
                              {!isEmbedRoute && !isTvDisplayRoute && (
                                <>
                                  <HubErrorBoundary name="Celebrations" fallback={<></>}>
                                    <CelebrationManager />
                                  </HubErrorBoundary>
                                  <HubErrorBoundary name="Diamond Toast" fallback={<></>}>
                                    <DiamondToast />
                                  </HubErrorBoundary>
                                  <HubErrorBoundary name="Toast Container" fallback={<></>}>
                                    <ToastContainer />
                                  </HubErrorBoundary>
                                  {/* The full-screen notifications popup, and the other
                                      pages that open the same way. Dan, 2026-09-02: "IT
                                      SHOULD CREATE A 'FULL SCREEN POP UP' SO YOU STAY ON
                                      THE PAGE YOU WERE ON... INSIDE THE WORLD HUB, CLUB
                                      ARENA AND CLUB COMMANDER PAGES." Mounted here rather
                                      than in UniversalHeader because that header is
                                      rendered per-page and Commander never renders it, so
                                      a header-owned overlay was unopenable from most of
                                      the doors that lead to it. Renders null until
                                      something calls the store. */}
                                  <HubErrorBoundary name="Global Page Overlay" fallback={<></>}>
                                    <GlobalPageOverlay />
                                  </HubErrorBoundary>
                                  <HubErrorBoundary name="Site Search" fallback={<></>}>
                                    <SiteSearch />
                                  </HubErrorBoundary>
                                </>
                              )}
                              <ToastProvider>
                                {!isFirstRunScreen && !isTvDisplayRoute && !isPrintProofRoute && !isEmbedRoute && (
                                  <HubErrorBoundary name="Notification Prompt" fallback={<></>}>
                                    {automaticPlayerWrites && <GlobalNotificationPrompt />}
                                  </HubErrorBoundary>
                                )}
                                {!isEmbedRoute && (
                                  <HubErrorBoundary name="PWA Install Prompt" fallback={<></>}>
                                    <ServiceWorkerUpdater />
                                    {!isTvDisplayRoute && !isPrintProofRoute && <PwaUpdatePill />}
                                    {!isFirstRunScreen && !isTvDisplayRoute && !isPrintProofRoute && !isOperatorConsole && (
                                      <>{automaticPlayerWrites && <PWAInstallPrompt />}</>
                                    )}
                                  </HubErrorBoundary>
                                )}
                                {!isEmbedRoute && !isTvDisplayRoute && !isFirstRunScreen && (
                                  <HubErrorBoundary name="Proactive Help" fallback={<></>}>
                                    <ProactiveHelp
                                      onAccept={() => {
                                        // Open Jarvis when user accepts help
                                        if (typeof window !== 'undefined') {
                                          window.dispatchEvent(new CustomEvent('open-jarvis'));
                                        }
                                      }}
                                      onDismiss={() => {
                                        console.log('[ProactiveHelp] User dismissed help prompt');
                                      }}
                                    />
                                  </HubErrorBoundary>
                                )}
                                {!isEmbedRoute && !isTvDisplayRoute && (
                                  <HubErrorBoundary name="Jarvis Panel" fallback={<></>}>
                                    <DeferredJarvisPanel isOpen={isJarvisOpen} onClose={onJarvisClose} />
                                  </HubErrorBoundary>
                                )}
                                {!isEmbedRoute && !isTvDisplayRoute && (
                                  <HubErrorBoundary name="Global PiP Manager" fallback={<></>}>
                                    <GlobalPiPManager />
                                  </HubErrorBoundary>
                                )}

                                <HubErrorBoundary name="Global Error Catcher" fallback={<></>}>
                                  <GlobalErrorCatcher />
                                </HubErrorBoundary>
                                <HubErrorBoundary name="Chunk Load Recovery" fallback={<></>}>
                                  <ChunkLoadRecovery />
                                </HubErrorBoundary>
                                <HubErrorBoundary name="Welcome Modal" fallback={<></>}>
                                  {!isTvDisplayRoute && !hideGlobalChrome && !isPrintProofRoute && <WelcomeModalGate />}
                                </HubErrorBoundary>
                                {!isEmbedRoute && !isTvDisplayRoute && (
                                  <HubErrorBoundary name="Easter Egg Watcher" fallback={<></>}>
                                    {automaticPlayerWrites && <EasterEggWatcher />}
                                  </HubErrorBoundary>
                                )}
                                <HubErrorBoundary name="Presence Heartbeat" fallback={<></>}>
                                  {automaticPlayerWrites && !hideGlobalChrome && <PresenceHeartbeat />}
                                  {!isTvDisplayRoute && automaticPlayerWrites && !hideGlobalChrome && !isPrintProofRoute && !isOperatorConsole && !isClubArenaRoute && <PassportVisit />}
                                  {!isTvDisplayRoute && automaticPlayerWrites && !hideGlobalChrome && !isPrintProofRoute && !isOperatorConsole && !isClubArenaRoute && <VipWeekOffer />}
                                </HubErrorBoundary>
                              </ToastProvider>
                            </WorldThemeProvider>
                            </CallProvider>
                          </ActiveIdentityProvider>
                        </NavigationGuard>
                      </TrainingSettingsProvider>
                    </PushProvider>
                  </ExternalLinkProvider>
                </AvatarProvider>
              </UnreadProvider>
            </ThemeProvider>
          </AntiGravityProvider>
        </>
      </div>
      {/* The global header, server-rendered at its final place: the last
          child of #__next, after every page shell, so no page-owned stacking
          context or transform can capture it and nothing is rebuilt after
          hydration. See GlobalHeaderSlot in src/components/ui/UniversalHeader.js. */}
      <GlobalHeaderSlot store={globalHeaderStore} />
      </GlobalHeaderSlotContext.Provider>
    </SWRConfig>
  );
}

// Keep local development Web Vitals and route-scoped first-party analytics.
export function reportWebVitals({ id, name, label, value }) {
  try {

    // Also log to console in development
    if (process.env.NODE_ENV === 'development') {
      console.log(`[WebVital] ${name}: ${Math.round(value)}${name === 'CLS' ? '' : 'ms'}`);
    }

    // Poker Near Me owns a route-scoped performance budget. Send only those
    // public discovery surfaces through the existing consent-aware analytics
    // wrapper; unrelated Hub routes remain untouched.
    if (typeof window !== 'undefined') {
      const pathname = window.location?.pathname || '';
      const isDiscoveryRoute =
        /^\/hub\/(?:poker-near-me|venues|home-games|poker-series|series|daily-tournaments|events-calendar|poker-tours|tours)(?:\/|$)/.test(
          pathname
        );
      if (isDiscoveryRoute) {
        import('../src/lib/poker-near-me/activity')
          .then(({ capturePokerNearMeVital }) =>
            capturePokerNearMeVital({ id, name, label, value }, pathname)
          )
          .catch(() => null);
      }
    }
  } catch (_) {
    console.warn('[App] Handled exception:', _?.message || _);
  }
}
