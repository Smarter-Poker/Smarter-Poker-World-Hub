/**
 * POKER NEAR ME — LOBBY
 *
 * Mobile phase 3 (2026-09-04): the lobby sits on HubPageShell (the standard
 * shell, no fixed-viewport stage, no absolute header), the hotspot grid and the stats
 * bar flow in the document and the page scrolls normally, PullToRefresh owns
 * the refresh gesture, every overlay (pod panel, login prompt,
 * location sheets, reviews) is a back-gesture sheet, and the page tutorial is
 * the shared one in src/tutorials/poker-near-me.js (never launched here).
 *
 * Architecture:
 *   Layer 1 — Background (LobbyCanvas: cinematic background image, radar, sonar pulses)
 *   Layer 2 — UI Overlay (LobbyOverlay: search, dock, panels)
 *   Layer 3 — Feature Modules (existing components loaded into panels)
 *
 * Data layer:
 *   - API endpoints (/api/poker/venues, etc.)
 *   - Supabase services (favorites, preferences, search history)
 *   - Caching, retry, and analytics logic
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';
import SEOHead, { schemas } from '../../../src/components/seo/SEOHead';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../src/components/ui/HubPageShell';
import PullToRefresh from '../../../src/components/ui/PullToRefresh';
import { useLoadFailsafe, useInitialLoadRef } from '../../../src/hooks/useLoadFailsafe';
import { useOnlineStatus, OFFLINE_TOAST } from '../../../src/hooks/useOnlineStatus';
import { useHaptics } from '../../../src/hooks/useHaptics';
import { useModalHistory } from '../../../src/hooks/useModalHistory';
import toast from '../../../src/stores/toastStore';
import { TUTORIAL_WILL_OPEN_EVENT } from '../../../src/tutorials';
import HamburgerMenu from '../../../src/components/ui/HamburgerMenu';
import { getMenuConfig } from '../../../src/config/hamburgerMenus';
import { getVenueFavorites, addVenueFavorite, removeVenueFavorite } from '../../../src/services/pokerNearMeFavorites';
import { addSearchHistory as addSearchHistoryToDb, getSearchHistory } from '../../../src/services/pokerNearMeSearchHistory';
import { getPokerNearMePreferences, updatePokerNearMePreferences } from '../../../src/services/pokerNearMePreferences';
import { getAuthUser } from '../../../src/lib/authUtils';
import { PreferenceRecovery } from '../../../src/components/poker-near-me/PlayerPlanningPanel';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import useVenueRealtime from '../../../src/hooks/useVenueRealtime';
import { eventBus, EventType } from '../../../src/engine/EventBus';
import { PodErrorBoundary } from '../../../src/components/poker-near-me/ControllerRecovery';
import PokerNearMeFamilyNav from '../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import PnmImageHeader from '../../../src/components/poker-near-me/PnmImageHeader';
import HomeMarketBar from '../../../src/components/poker-near-me/HomeMarketBar';
import { PokerNearMeConsoleIcon, PokerNearMePanelShell } from '../../../src/components/poker-near-me/PokerNearMeConsole';
// BottomNavBar removed — Poker Near Me has its own navigation grid

// ─── Extracted Utilities (Bundle Splitting) ───
import { playClickSound, playPanelOpenSound, playPanelCloseSound } from '../../../src/components/poker-near-me/lobby/PnmSoundUtils';
import { cachedFetch, fetchWithRetry, invalidateCache, PAGE_SIZE } from '../../../src/components/poker-near-me/lobby/PnmApiCache';

import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import FaqSection from '../../../src/components/seo/FaqSection';
import { POKER_NEAR_ME_INTRO } from '../../../src/content/seo/discoveryFeatureCopy.mjs';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import {
  CHECKIN_BATCH_MAX_IDS,
  CHECKIN_BATCH_SIZE,
  GAME_TYPE_API_PARAM,
  LOBBY_DESTINATIONS,
  POD_FEATURES,
  WIDE_VENUE_LIMIT,
  clearSharedGpsLocation,
  createLobbyJsonLd,
  persistSharedGpsLocation,
} from '../../../src/components/poker-near-me/lobby/lobbyController';
import {
  useLobbyDialogController,
  useLobbyShareController,
} from '../../../src/components/poker-near-me/lobby/useLobbyInteractionController';
import {
  buildLiveCashGameIndex,
  findLiveCashGameEntry,
  liveCashGameEntrySignature,
} from '../../../src/lib/poker-near-me/liveCashGameData';

// Dynamic import — 2D lobby background (client-only, no SSR)
const LobbyOverlay = dynamic(
  () => import('../../../src/components/poker-near-me/lobby/LobbyOverlay').catch(err => {
    console.warn('[PokerNearMeLobby] LobbyOverlay failed to load:', err);
    return { default: () => null };
  }),
  {
    ssr: false,
    // First paint: the painted search well and the grid's reserved square,
    // where the overlay lands. No generic shimmering card.
    loading: () => (
      <div className="pnm-lobby-skeleton" aria-hidden="true">
        <div className="pnm-lobby-skeleton__well" />
        <div className="pnm-lobby-skeleton__grid" />
      </div>
    ),
  }
);

// Feature modules — loaded into the panel when a pod is clicked
const ManualLocationModal = dynamic(() => import('../../../src/components/poker-near-me/modals/ManualLocationModal'), { ssr: false });
const LocationEnablePopup = dynamic(() => import('../../../src/components/poker-near-me/modals/LocationEnablePopup'), { ssr: false });
const LoginPromptModal = dynamic(() => import('../../../src/components/poker-near-me/modals/LoginPromptModal'), { ssr: false });
const VenueCard = dynamic(() => import('../../../src/components/poker-near-me/VenueCard'), { ssr: false });
const LiveGamesFeed = dynamic(() => import('../../../src/components/poker-near-me/LiveGamesFeed'), { ssr: false });
const VenueCompare = dynamic(() => import('../../../src/components/poker-near-me/VenueCompare'), { ssr: false });
const RoadTripPlanner = dynamic(() => import('../../../src/components/poker-near-me/RoadTripPlanner'), { ssr: false });
const SocialLayer = dynamic(() => import('../../../src/components/poker-near-me/SocialLayer'), { ssr: false });
const TournamentAlerts = dynamic(() => import('../../../src/components/poker-near-me/TournamentAlerts'), { ssr: false });
const SeasonalCalendar = dynamic(() => import('../../../src/components/poker-near-me/SeasonalCalendar'), { ssr: false });
const TripCostCalculator = dynamic(() => import('../../../src/components/poker-near-me/TripCostCalculator'), { ssr: false });
const VenueReviews = dynamic(() => import('../../../src/components/poker-near-me/VenueReviews'), { ssr: false });
const VenueMapPanel = dynamic(() => import('../../../src/components/poker-near-me/VenueMapPanel'), { ssr: false });
const ScraperHealthDashboard = dynamic(() => import('../../../src/components/poker-near-me/ScraperHealthDashboard'), { ssr: false });
const PeakActivityHeatmap = dynamic(() => import('../../../src/components/poker-near-me/PeakActivityHeatmap'), { ssr: false });
const GameTrendsDashboard = dynamic(() => import('../../../src/components/poker-near-me/GameTrendsDashboard'), { ssr: false });
const DailyTournamentsPanel = dynamic(() => import('../../../src/components/poker-near-me/DailyTournamentsPanel'), { ssr: false });
const VenueGameAlerts = dynamic(() => import('../../../src/components/poker-near-me/VenueGameAlerts'), { ssr: false });
const GeofenceAlertBanner = dynamic(() => import('../../../src/components/poker-near-me/GeofenceAlertBanner'), { ssr: false });
import {
  sanitizePersistedFilterObject,
  parseSanitizedPersistedFilters,
} from '../../../src/lib/searchInputHardening.mjs';

const GlobalSearchOverlay = dynamic(() => import('../../../src/components/poker-near-me/GlobalSearchOverlay'), { ssr: false });
const PodVenueSearchEngine = dynamic(() => import('../../../src/components/poker-near-me/lobby/PodVenueSearchEngine'), { ssr: false });
const PodHomeGames = dynamic(() => import('../../../src/components/poker-near-me/lobby/PodHomeGames'), { ssr: false });
const PodTours = dynamic(() => import('../../../src/components/poker-near-me/lobby/PodTours'), { ssr: false });
const PodSeries = dynamic(() => import('../../../src/components/poker-near-me/lobby/PodSeries'), { ssr: false });
const ClubWaitlistModal = dynamic(() => import('../../../src/components/social/ClubWaitlistModal'), { ssr: false });
const ActiveWaitlistPill = dynamic(() => import('../../../src/components/social/ActiveWaitlistPill'), { ssr: false });

// ─── Constants (cache/retry/page-size imported from PnmApiCache) ───

// fetchWithRetry imported from PnmApiCache

// Maps the lobby's own game-type filter values onto the query params
// /api/poker/venues actually implements. The endpoint has no `game_type`,
// `stakes` or `sort` param — sending those did nothing except fragment the
// CDN cache key and leave game filtering to a client-side pass that could
// only narrow the currently loaded page.
// ─── Crawlable destinations ────────────────────────────────────────────────
// Both visual layers of this page (LobbyCanvas, LobbyOverlay) are ssr:false, so
// the delivered HTML used to contain no headline and none of the twelve
// internal links the overlay renders — on a page listed in sitemap.xml at
// priority 0.9 / changefreq daily. This list is rendered by the PAGE (server
// side) as a visually-hidden landmark and also feeds the ItemList JSON-LD.
// Mirrors GRID_HOTSPOTS in src/components/poker-near-me/lobby/LobbyOverlay.jsx
// and POD_ROUTES below — keep all three in step.
// schemas.website carries the SearchAction that targets this exact URL; the
// ItemList exposes the twelve destinations as structured data.
const LOBBY_FAQS = [
    {
        question: 'How Do I Find Poker Games Near Me?',
        answer: 'Open Poker Near Me, Search A City Or State, Or Browse Rooms By State And City. Each Listing Shows The Games, Stakes, Hours And Phone Number On File. Call The Room Before You Travel.',
    },
    {
        question: 'Where Can I Browse Poker Rooms By City?',
        answer: 'Open The State And City Directory. Each City Page Lists Only The Real Rooms The Live Directory Holds For That City.',
    },
    {
        question: 'Does A Listed Game Mean The Table Is Running Right Now?',
        answer: 'No. A Listing Shows The Games A Room Spreads. Call The Room To Confirm What Is Running Tonight.',
    },
    {
        question: 'Is Poker Near Me Free?',
        answer: 'Yes. The Directory, Schedules And Map Are Free. Trip Tools Need VIP Or A 24 Hour Pass For 25 Diamonds.',
    },
    {
        question: 'Can I See Cash Game Stakes Before I Go?',
        answer: 'Yes. When A Room Publishes Cash Stakes, The Listing Shows Them In Dollars, Such As $1/$3 Or $2/$5.',
    },
    {
        question: 'How Do I Find Tournaments Near Me?',
        answer: 'Open Daily Tournaments Or A Venue Profile. Start Times And Buy Ins Come From What The Room Or Series Publishes.',
    },
];

const LOBBY_JSON_LD = (() => {
    const base = createLobbyJsonLd(schemas.website);
    return {
        '@graph': [
            ...base['@graph'],
            {
                '@type': 'FAQPage',
                '@id': 'https://smarter.poker/hub/poker-near-me/lobby#faq',
                mainEntity: LOBBY_FAQS.map((faq) => ({
                    '@type': 'Question',
                    name: faq.question,
                    acceptedAnswer: { '@type': 'Answer', text: faq.answer },
                })),
            },
            {
                '@type': 'WebApplication',
                '@id': 'https://smarter.poker/hub/poker-near-me/lobby#app',
                name: 'Smarter.Poker Poker Near Me',
                applicationCategory: 'TravelApplication',
                operatingSystem: 'Any',
                url: 'https://smarter.poker/hub/poker-near-me/lobby',
                description: 'Find Live Poker Rooms, Casinos And Card Rooms Near You By State And City.',
            },
        ],
    };
})();

// Every "wide" venue request (GPS, saved location, deep link, pod search) asks
// for this many rows in one shot. Kept in one place so the refresh path can
// rebuild the same request instead of collapsing the list back to one page.
// DailyTournamentsPanel — loaded via dynamic import above (Bundle Splitting)

export default function PokerNearMeLobby() {
  const router = useRouter();
  const { user } = useAvatar();
  const userId = user?.id;
  const haptic = useHaptics();
  const online = useOnlineStatus();
  // Offline: mutations explain instead of firing (OfflineBar in pages/_app.js
  // is the global banner; this is the per-action guard).
  const requireOnline = useCallback(() => {
    if (online) return true;
    toast.error(OFFLINE_TOAST);
    return false;
  }, [online]);

  const fetchSequenceRef = useRef(0);
  const fetchDailySeqRef = useRef(0);

  // Training bus - emit SESSION_START on mount, SESSION_END on unmount
  const bus = useTrainingBus('poker-near-me-lobby');

  // ─── Global EventBus for cross-component communication ───
  // Listen for venue:favorite / venue:unfavorite events on the GLOBAL eventBus
  // NOTE: useTrainingBus returns emit-only helpers — it does NOT support .on() subscriptions.
  //       All listeners MUST use eventBus.on() directly.
  useEffect(() => {
    try {
      const saved = parseSanitizedPersistedFilters(localStorage.getItem('poker-near-me-search-filters') || '{}', {});
      const radius = Number(saved.radius);
      if (radius > 0 && radius <= 150) setFilters(prev => ({...prev, radius, nmRadius: String(radius)}));
    } catch (error) { console.warn('Location preferences unavailable', error.message); }

    const unsubFav = eventBus.on('venue:favorite', (event) => {
      const venueId = event?.payload?.venueId || event?.venueId;
      if (venueId) setFavorites(prev => ({ ...prev, ['venue-' + venueId]: true }));
    });
    
    const unsubFilters = eventBus.on('PNM_FILTERS_UPDATED', (event) => {
      const activeFilters = event?.payload || event;
      if (activeFilters && activeFilters.radius != null) {
        // Cap incoming radius to prevent rogue events from setting huge values
        const raw = activeFilters.radius;
        const capped = raw === 'any' ? 'any' : String(Math.min(parseInt(raw, 10) || 50, 150));
        setFilters(prev => ({ ...prev, radius: capped, nmRadius: capped }));
      }
    });

    const unsubUnfav = eventBus.on('venue:unfavorite', (event) => {
      const venueId = event?.payload?.venueId || event?.venueId;
      if (venueId) {
        setFavorites(prev => {
          const newState = { ...prev };
          delete newState['venue-' + venueId];
          return newState;
        });
      }
    });

    const unsubSeriesFav = eventBus.on('series:favorite', (event) => {
      const seriesId = event?.payload?.seriesId || event?.seriesId;
      if (seriesId) setFavorites(prev => ({ ...prev, ['series-' + seriesId]: true }));
    });

    const unsubSeriesUnfav = eventBus.on('series:unfavorite', (event) => {
      const seriesId = event?.payload?.seriesId || event?.seriesId;
      if (seriesId) {
        setFavorites(prev => {
          const next = { ...prev };
          delete next['series-' + seriesId];
          return next;
        });
      }
    });

    return () => {
      if (typeof unsubFav === 'function') unsubFav();
      if (typeof unsubUnfav === 'function') unsubUnfav();
      if (typeof unsubSeriesFav === 'function') unsubSeriesFav();
      if (typeof unsubSeriesUnfav === 'function') unsubSeriesUnfav();
      if (typeof unsubFilters === 'function') unsubFilters();
    };
  }, []);

  // ─── Listen for VENUE_CHECKIN_CREATED events to update badge counts in real-time ───
  useEffect(() => {
    const unsub = eventBus.on(EventType.VENUE_CHECKIN_CREATED, (event) => {
      // EventBus wraps data in { type, payload, timestamp, source }
      const venueId = event?.payload?.venueId || event?.venueId;
      if (venueId) {
        setCheckinCounts(prev => ({ ...prev, [String(venueId)]: (prev[String(venueId)] || 0) + 1 }));
      }
    });
    return () => { if (typeof unsub === 'function') unsub(); };
  }, []);

  // ─── Listen for review submissions to refresh review stats for that venue ───
  useEffect(() => {
    const handleReviewSubmitted = (e) => {
      const venueId = e?.detail?.venueId;
      if (!venueId) return;
      // Re-fetch stats for this specific venue to show updated rating
      fetch('/api/poker/reviews?stats_only=true&venue_ids=' + venueId)
        .then(r => r.json())
        .then(j => {
          if (j.success && j.stats) {
            setReviewStatsMap(prev => ({ ...prev, ...j.stats }));
          }
        })
        .catch(e => { console.warn('[App] Handled promise rejection:', e?.message || e); });
    };
    window.addEventListener('pnm:review-submitted', handleReviewSubmitted);
    return () => window.removeEventListener('pnm:review-submitted', handleReviewSubmitted);
  }, []);

  // ─── Core State ───
  const [activePod, setActivePod] = useState(null);
  const [waitlistModalClub, setWaitlistModalClub] = useState(null);
  const handleOpenWaitlistModal = useCallback((club) => {
    if (club) setWaitlistModalClub(club);
  }, []);
  const [showPanel, setShowPanel] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  // ═══ GLOBAL SEARCH OVERLAY ═══
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [sortBy, setSortBy] = useState('distance');
  const [filters, setFilters] = useState({});

  const [selectedVenueForReview, setSelectedVenueForReview] = useState(null);
  const [gpsError, setGpsError] = useState(null);
  const [fetchError, setFetchError] = useState(null);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [searchHistory, setSearchHistory] = useState([]);
  const [preferences, setPreferences] = useState({ geofenceAlerts: true, locationEnabled: true, showNewcomerFriendly: true });
  const [preferenceError, setPreferenceError] = useState('');
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;
  const preferenceWrites = useRef(new Map());
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [geofenceAlert, setGeofenceAlert] = useState(null);
  const [geofenceStatus, setGeofenceStatus] = useState(null); // 'active' | 'denied' | 'error'
  const geofenceRef = useRef(null);
  // ─── Location Prompt Dismissal (ONE-TIME-AND-DONE) ───
  // Once the user enables location OR dismisses the prompt, we never auto-show it again.
  // Persisted via localStorage (instant, no-auth) + Supabase prefs (cross-device).
  // Also restored from pnm_location_enabled flag (set on GPS success).
  // Initialized to a constant and hydrated after mount: reading localStorage in a
  // useState initializer makes the server HTML and the first client render
  // disagree (React #116088). Deferring is safe here — the only consumer is the
  // auto-prompt effect further down, which returns early until `prefsLoaded`
  // flips, and `prefsLoaded` is only ever set from the mount data-load effect
  // that is declared AFTER this one (so this hydration lands first).
  const [locationPromptDismissed, setLocationPromptDismissed] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem('pnm_location_prompt_dismissed') === '1'
        || localStorage.getItem('pnm_location_enabled') === '1') {
        setLocationPromptDismissed(true);
      }
    } catch { /* private browsing */ }
  }, []);

  // ─── Data State ───
  const [venues, setVenues] = useState([]);
  const [tours, setTours] = useState([]);
  const [toursLoaded, setToursLoaded] = useState(false);
  const [series, setSeries] = useState([]);
  const [seriesLoaded, setSeriesLoaded] = useState(false);
  const [dailyTournaments, setDailyTournaments] = useState([]);
  const [podSearchVenues, setPodSearchVenues] = useState(null);
  const [podHomeGames, setPodHomeGames] = useState(null);
  // liveGames state removed — LiveGamesFeed manages its own live data via WebSocket
  const [favorites, setFavorites] = useState({});
  const [favoritedVenues, setFavoritedVenues] = useState([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(0);
  const [checkinCounts, setCheckinCounts] = useState({});
  const [liveGameCount, setLiveGameCount] = useState(0);
  // 'live' | 'mixed' | 'estimated' | 'catalog' | 'none' from live-tables metadata
  const [liveDataMode, setLiveDataMode] = useState(null);
  const [totalVenueCount, setTotalVenueCount] = useState(0);
  const [todaysTournamentCount, setTodaysTournamentCount] = useState(0);
  // Stats sources report 'loading' until they answer, then 'ready' or 'error'.
  // The lobby prints Loading or Unknown for a count it never received instead
  // of a zero it never observed.
  const [platformCountsStatus, setPlatformCountsStatus] = useState('loading');
  const [dailyCountStatus, setDailyCountStatus] = useState('loading');
  const [lastFetchTime, setLastFetchTime] = useState(null);

  // ─── Location State ───
  const [userLocation, setUserLocation] = useState(null);
  const [gpsActive, setGpsActive] = useState(false);
  const [locationToast, setLocationToast] = useState(null); // { city, state } for success toast
  const [showManualLocation, setShowManualLocation] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [manualGeocoding, setManualGeocoding] = useState(false);
  // ─── Smart Permission State ───
  const [permissionState, setPermissionState] = useState('prompt'); // 'prompt' | 'denied' | 'granted'
  const [showEnablePopup, setShowEnablePopup] = useState(false);
  const [deviceType, setDeviceType] = useState('desktop'); // 'ios' | 'android' | 'desktop'
  const [manualCity, setManualCity] = useState('');
  const [manualState, setManualState] = useState('');
  const [locationCity, setLocationCity] = useState('');
  const [locationState, setLocationState] = useState('');
  const locationToastTimeoutRef = useRef(null);
  const openManualLocation = useCallback(() => {
    window.dispatchEvent(new Event('pnm:close-map-fullscreen'));
    setShowManualLocation(true);
  }, []);
  const openEnableLocation = useCallback(() => {
    window.dispatchEvent(new Event('pnm:close-map-fullscreen'));
    setShowEnablePopup(true);
  }, []);
  // ─── Menu config ───
  // Built further down the component (see "Hamburger menu config"), after
  // handleGpsClick is declared, so the 'Location Services' toggle can drive the
  // real GPS handler instead of a dead setter.

  // ─── Page tutorial ───
  // Owned by TutorialProvider (pages/_app.js) and registered for the whole
  // /hub/poker-near-me prefix in src/tutorials/poker-near-me.js. The lobby
  // never launches it; it only returns to the top and closes its own overlays
  // when the tour is about to open so the spotlight lands on the hotspots.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onWillOpen = (e) => {
      if (e && e.detail && e.detail.id && e.detail.id !== 'poker-near-me') return;
      setShowPanel(false);
      setActivePod(null);
      setShowGlobalSearch(false);
      setMenuOpen(false);
      try {
        window.scrollTo({ top: 0, behavior: 'auto' });
      } catch (_) {
        window.scrollTo(0, 0);
      }
    };
    window.addEventListener(TUTORIAL_WILL_OPEN_EVENT, onWillOpen);
    return () => window.removeEventListener(TUTORIAL_WILL_OPEN_EVENT, onWillOpen);
  }, []);

  // Loading rules from the standard: the pod skeleton clears itself after 8s,
  // and the first fetch is the only one allowed to replace content with it.
  useLoadFailsafe(loading, setLoading);
  const isInitialLoad = useInitialLoadRef();

  // ─── Wide venue result tracking ───────────────────────────────────────────
  // GPS success, saved-location restore, the ?q= deep link and the pod searches
  // all fetch WIDE_VENUE_LIMIT venues in one request. The 5-minute background
  // poll used to replace that list with a plain 50-row page-0 fetch, so an
  // idling user watched the Near Me list silently shrink from 200 rows to 50.
  // Remember the request the current list came from so the refresh can replay it.
  const wideVenueFetchRef = useRef(null); // { url, limit } | null
  const pageRef = useRef(0);
  pageRef.current = page;

  const applyWideVenueFetch = useCallback((url, data) => {
    const commercial = data?.data || data?.venues || (Array.isArray(data) ? data : []);
    const homeGroups = Array.isArray(data?.home_groups) ? data.home_groups : [];
    const newVenues = homeGroups.length > 0 ? [...commercial, ...homeGroups] : commercial;
    wideVenueFetchRef.current = { url, limit: WIDE_VENUE_LIMIT };
    setVenues(newVenues);
    setHasMore(newVenues.length >= WIDE_VENUE_LIMIT);
    // limit=200 fetch = 4 pages of PAGE_SIZE — next loadMore must start at offset 200
    setPage(Math.max(0, Math.ceil(WIDE_VENUE_LIMIT / PAGE_SIZE) - 1));
  }, []);

  // ─── Deep Link: hydration guard ───
  // Prevents the write-back effect from clearing URL params before mount reads them
  const hasHydratedRef = useRef(false);
  const [urlHydrated, setUrlHydrated] = useState(false);

  // ─── Deep Link: read URL params on mount ───
  // Uses URLSearchParams directly instead of router.query (which can be empty on first render)
  // Panel opening is delayed via double-rAF to survive React #116088 hydration mismatches
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pod = params.get('pod');
    const q = params.get('q');
    if (params.has('pnm_planning')) {
      setSearchQuery(q || '');
      requestAnimationFrame(() => requestAnimationFrame(() => setShowGlobalSearch(true)));
    }
    if (q) {
      setSearchQuery(q);
      // Deep-link search: fetch venues matching the URL query
      const deepUrl = `/api/poker/venues?limit=200&offset=0&search=${encodeURIComponent(q)}`;
      // Claim a slot in the SAME sequence counter fetchVenues uses. Without this
      // the guard only protected fetchVenues against itself, so any concurrent
      // fetchVenues('') (e.g. the poll-driven refresh) could land after the
      // deep-linked results and overwrite them with the generic venue list.
      const deepSeq = ++fetchSequenceRef.current;
      cachedFetch(deepUrl).then(data => {
        if (fetchSequenceRef.current !== deepSeq) return; // superseded
        applyWideVenueFetch(deepUrl, data);
        // Flip the search-pod gate so deep-linked results actually render
        setFilters(prev => ({ ...prev, svSearched: true }));
      }).catch(err => console.warn('Deep-link venue fetch failed:', err));
    }

    if (pod && POD_FEATURES[pod]) {
      // Read filter params from URL for deep-link restoration
      const state = params.get('state');
      const game = params.get('game');
      const sort = params.get('sort');
      const radius = params.get('radius');
      if (state || game || sort || radius) {
        // Cap URL-supplied radius to 150mi to prevent deep-link abuse
        const safeUrlRadius = radius && radius !== 'any'
          ? String(Math.min(parseInt(radius, 10) || 50, 150))
          : radius;
        setFilters(prev => ({
          ...prev,
          ...(state ? { selectedState: state, nmState: state } : {}),
          ...(game ? { gameType: game, nmGameType: game } : {}),
          ...(safeUrlRadius ? { radius: safeUrlRadius, nmRadius: safeUrlRadius } : {}),
        }));
        if (sort) setSortBy(sort);
      }
      // Double requestAnimationFrame ensures React has fully committed hydration
      // before we trigger a state update that adds new DOM nodes (the panel).
      // Single rAF isn't enough because React may still be reconciling.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setActivePod(pod);
          setShowPanel(true);
          hasHydratedRef.current = true;
        });
      });
    } else {
      hasHydratedRef.current = true;
    }
    // State commits with the parsed query. A ref set in this effect is already
    // true when the first write-back effect still sees the empty initial state.
    setUrlHydrated(true);
  }, []);

  // ─── Deep Link: write URL params on state change ───
  // IMPORTANT: Use window.history.replaceState — NOT router.replace.
  // router.replace causes a re-render cycle that resets component state,
  // killing the panel and 3D scene. replaceState updates the URL silently.
  useEffect(() => {
    // Skip write-back until mount effect has read the URL params
    if (!urlHydrated || !hasHydratedRef.current) return;

    const params = new URLSearchParams();
    const planning = new URLSearchParams(window.location.search).get('pnm_planning');
    if (planning) params.set('pnm_planning', planning);
    if (activePod) params.set('pod', activePod);
    if (searchQuery) params.set('q', searchQuery);
    // Persist filter state for shareable URLs
    if (filters.selectedState && filters.selectedState !== 'all') params.set('state', filters.selectedState);
    if (filters.gameType) params.set('game', filters.gameType);
    // Omit params that match the page's ACTUAL defaults, otherwise a user who
    // changed nothing gets ?sort=distance in the URL and an explicit 100mi
    // radius is silently dropped from the shareable link.
    // Real defaults: sortBy = 'distance' (useState), radius = 50 (fetchVenues).
    if (sortBy && sortBy !== 'distance') params.set('sort', sortBy);
    if (filters.radius && String(filters.radius) !== '50') params.set('radius', filters.radius);
    const qs = params.toString();
    const newUrl = qs ? `/hub/poker-near-me/lobby?${qs}` : '/hub/poker-near-me/lobby';
    const currentUrl = window.location.pathname + window.location.search;
    if (currentUrl !== newUrl) {
      window.history.replaceState(null, '', newUrl);
    }
  }, [urlHydrated, activePod, searchQuery, filters.selectedState, filters.gameType, sortBy, filters.radius]);

  // ─── Fetch venues ───
  const userLocationRef = useRef(userLocation);
  userLocationRef.current = userLocation;
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  // `limitOverride` lets the background refresh re-request as many rows as the
  // user currently has loaded (page 0 through `page`) in one call, instead of
  // truncating the list back to a single page.
  const fetchVenues = useCallback(async (query = '', pageNum = 0, append = false, limitOverride = null) => {
    const currentSeq = ++fetchSequenceRef.current;
    const effectiveLimit = (Number(limitOverride) > 0) ? Number(limitOverride) : PAGE_SIZE;
    // The skeleton is for the first load and for an explicit paging request;
    // a background replay of the same request keeps the list on screen.
    if (isInitialLoad.current || append) setLoading(true);
    setFetchError(null);
    try {
      let url = `/api/poker/venues?limit=${effectiveLimit}&offset=${pageNum * PAGE_SIZE}&compact=1`;
      if (query) url += `&search=${encodeURIComponent(query)}`;
      const activeLoc = userLocationRef.current;
      const activeFilters = filtersRef.current;

      if (activeLoc) {
        // STRICT RADIUS ENFORCEMENT: parse, cap at 150mi, default 50mi.
        // Never trust raw filter string — stale URL params or sessions
        // can carry old large values (100, 200, etc.) and bypass the 50mi default.
        const rawRadius = activeFilters.radius;
        const parsedRadius = rawRadius === 'any' ? null : parseInt(rawRadius, 10);
        const safeRadius = (!parsedRadius || isNaN(parsedRadius))
          ? 50
          : Math.min(parsedRadius, 150);
        if (rawRadius === 'any') {
          url += `&lat=${activeLoc.lat}&lng=${activeLoc.lng}`;
        } else {
          url += `&lat=${activeLoc.lat}&lng=${activeLoc.lng}&radius=${safeRadius}`;
        }
      }
      // Apply filters.
      // `sort` and `stakes` were dropped: /api/poker/venues implements neither,
      // so sending them only fragmented the CDN cache key. `game_type` is mapped
      // onto the params the endpoint actually reads (hasNLH/hasPLO/hasMixed) so
      // the filter applies across the whole result set, not just the loaded page.
      const gameParam = GAME_TYPE_API_PARAM[String(activeFilters.gameType || '').toLowerCase()];
      if (gameParam) url += `&${gameParam}=true`;
      if (activeFilters.venueType) url += `&venue_type=${activeFilters.venueType}`;
      if (activeFilters.selectedState && activeFilters.selectedState !== 'all') url += `&state=${activeFilters.selectedState}`;

      const data = await fetchWithRetry(url);
      if (fetchSequenceRef.current !== currentSeq) return;
      let newVenues = data?.data || data?.venues || (Array.isArray(data) ? data : []);
      if (append) {
        setVenues(prev => [...prev, ...newVenues]);
      } else {
        setVenues(newVenues);
        // This request now defines the visible list — it is not one of the wide
        // GPS/pod fetches, so the refresh path must stop replaying those.
        wideVenueFetchRef.current = null;
      }
      setHasMore(newVenues.length >= effectiveLimit);
      setPage(effectiveLimit > PAGE_SIZE ? Math.max(0, Math.ceil(effectiveLimit / PAGE_SIZE) - 1) : pageNum);
    } catch (err) {
      if (fetchSequenceRef.current !== currentSeq) return;
      console.warn('Failed to fetch venues:', err);
      setFetchError('Unable to load venues. Please try again.');
    } finally {
      isInitialLoad.current = false;
      if (fetchSequenceRef.current === currentSeq) {
        setLoading(false);
      }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Load more ───
  const loadMore = useCallback(() => {
    fetchVenues(searchQuery, page + 1, true);
  }, [fetchVenues, searchQuery, page]);

  // Reset searchQuery on browser bfcache restore (pageshow persisted) & pod tab switches
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onPageShow = (event) => {
      if (event?.persisted) {
        setSearchQuery('');
        setShowGlobalSearch(false);
      }
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  const prevActivePodRef = useRef(activePod);
  useEffect(() => {
    if (prevActivePodRef.current !== activePod) {
      prevActivePodRef.current = activePod;
      if (hasHydratedRef.current && !showGlobalSearch) {
        setSearchQuery('');
      }
    }
  }, [activePod, showGlobalSearch]);

  const closeGlobalSearchOverlay = useCallback(() => {
    setShowGlobalSearch(false);
    setSearchQuery('');
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      if (sp.has('q') || sp.has('pnm_planning')) {
        sp.delete('q');
        sp.delete('pnm_planning');
        const qs = sp.toString();
        const cleanUrl = window.location.pathname + (qs ? `?${qs}` : '');
        window.history.replaceState(null, '', cleanUrl);
      }
    }
  }, []);

  // ─── Fetch tours (traveling tours from poker_tours API) ───
  const fetchTours = useCallback(async () => {
    try {
      let url = '/api/poker/tours?include_series=true';
      // We don't apply userLocation radius here because tours are traveling; we filter them locally based on upcoming stops.
      const data = await cachedFetch(url);
      const tourData = data?.data || data?.tours || (Array.isArray(data) ? data : []);
      setTours(tourData);
    } catch (err) {
      console.warn('Failed to fetch tours:', err);
    } finally {
      setToursLoaded(true);
    }
  }, []);

  // [AUDIT] Removed the local getNearestTourDistance + CITY_COORDS duplicate.
  // Nothing in this page called it — its only effect was pulling the whole
  // city-coordinates dataset into the lobby client bundle. PodVenueSearchEngine
  // imports the shared getNearestTourDistance from pnm-utils instead.

  // ─── Fetch favorites ───
  const fetchFavorites = useCallback(async () => {
    const favMap = {};
    const favVenueList = [];

    // 1. Sync Series/Tours from LocalStorage
    try {
      const followedSeries = JSON.parse(localStorage.getItem('followed-series') || '[]');
      followedSeries.forEach(id => { favMap[`series-${id}`] = true; });
    } catch (e) { console.warn('[App] Handled exception:', e); }

    // 2. Fetch Venues from DB if logged in
    if (userId) {
      try {
        const favs = await getVenueFavorites(userId);
        (favs || []).forEach(f => {
          if (!f || !f.venue_id) return; // skip malformed entries
          favMap['venue-' + f.venue_id] = true;
          // poker_near_me_favorites only stores venue_id + venue_name —
          // address/city/state columns don't exist on that table.
          favVenueList.push({
            id: f.venue_id,
            name: f.venue_name || 'Unknown Venue',
            address: '',
            city: '',
            state: '',
            _fromFavorites: true,
          });
        });
      } catch (err) {
        console.warn('Failed to fetch venue favorites:', err);
      }
    }
    
    setFavorites(favMap);
    setFavoritedVenues(favVenueList);
  }, [userId]);

  // ─── Fetch series (from actual tournament_series table via /api/poker/series) ───
  const fetchSeries = useCallback(async () => {
    try {
      let url = '/api/poker/series?upcoming=true&limit=200';
      if (userLocation) url += `&lat=${userLocation.lat}&lng=${userLocation.lng}&radius=${Number(filtersRef.current.radius) || 50}`;
      const data = await cachedFetch(url);
      const seriesData = data?.data || data?.series || (Array.isArray(data) ? data : []);
      setSeries(seriesData);
    } catch (err) {
      console.warn('Failed to fetch series:', err);
    } finally {
      setSeriesLoaded(true);
    }
  }, [userLocation]);

  const nearbyRadius = Number(filters.radius || filters.nmRadius) || 50;
  const fetchDaily = useCallback(async (dayFilter = '') => {
    const currentSeq = ++fetchDailySeqRef.current;
    if (!userLocation) {
      setDailyTournaments([]);
      return;
    }
    try {
      const query = new URLSearchParams({lat:userLocation.lat, lng:userLocation.lng, radius:nearbyRadius});
      if (dayFilter) query.set('day',dayFilter);
      const url = '/api/poker/daily-tournaments?' + query;
      const data = await cachedFetch(url);
      if (fetchDailySeqRef.current !== currentSeq) return;
      const rawRows = data?.data || data?.tournaments || (Array.isArray(data) ? data : null);
      if (rawRows) {
        const vmMap = data?.venueMeta && typeof data.venueMeta === 'object' ? data.venueMeta : null;
        setDailyTournaments(vmMap ? rawRows.map((row) => {
          const vm = row?.venue_id != null ? vmMap[String(row.venue_id)] : null;
          if (!vm) return row;
          return {
            ...row,
            logo_url: row.logo_url || vm.logo || null,
            venue_slug: row.venue_slug || vm.slug || null,
            latitude: row.latitude ?? vm.lat ?? null,
            longitude: row.longitude ?? vm.lng ?? null,
          };
        }) : rawRows);
      }
      // Use authoritative count from API (includes venue daily + charity + tour series events).
      // [BUG FIX] This used to run for every call, including the day-tab calls
      // the Daily pod makes via onDayChange — so browsing to Saturday rewrote
      // the lobby's headline stat with Saturday's national count while it stayed
      // labelled "Today's Tournaments". Only an unfiltered call (or one that
      // happens to ask for today) may update the today-count.
      const todayName = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][new Date().getDay()];
      const isTodayRequest = !dayFilter || String(dayFilter).toLowerCase() === todayName.toLowerCase();
      if (isTodayRequest && data?.stats?.total != null) {
        setTodaysTournamentCount(data.stats.total);
      }
      if (isTodayRequest) setDailyCountStatus('ready');
    } catch (err) {
      if (fetchDailySeqRef.current !== currentSeq) return;
      console.warn('Failed to fetch daily tournaments:', err);
      if (!dayFilter) setDailyCountStatus(prev => (prev === 'ready' ? prev : 'error'));
    }
  }, [userLocation, nearbyRadius]);

  useEffect(() => {
    setDailyTournaments([]);
    setDailyCountStatus('loading');
    fetchDaily();
  }, [fetchDaily]);

  // ─── Live games are fetched by <LiveGamesFeed> component directly ───

  // ─── Fetch search history ───
  const fetchSearchHistory = useCallback(async () => {
    if (!userId) return;
    try {
      const history = await getSearchHistory(userId, 10);
      setSearchHistory(history || []);
    } catch (err) {
      console.warn('Failed to fetch search history:', err);
    }
  }, [userId]);

  // ─── Fetch user preferences ───
  const fetchPreferences = useCallback(async () => {
    if (!userId) {
      setPrefsLoaded(true); // No user — use defaults, allow auto-prompt
      return;
    }
    try {
      const prefs = await getPokerNearMePreferences(userId);
      if (getAuthUser()?.id === userId) setPreferences(prefs);
    } catch (err) {
      if (getAuthUser()?.id === userId) setPreferenceError('Account Preferences Could Not Be Read. Current Local Settings Are Not Confirmed Saved.');
    } finally {
      setPrefsLoaded(true);
    }
  }, [userId]);

  // ─── Initial data load — mount only ───
  const didMountRef = useRef(false);
  useEffect(() => {
    if (didMountRef.current) return; // Already loaded
    didMountRef.current = true;
    // Skip default venue fetch if a deep-link search query is present
    // (the deep-link effect already fetched the correct filtered results)
    const deepQ = new URLSearchParams(window.location.search).get('q');
    if (!deepQ) fetchVenues();
    fetchTours();
    fetchSeries();
    fetchFavorites();
    fetchSearchHistory();
    fetchPreferences();
    setLastFetchTime(Date.now());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Background data refresh ───
  // useVenueRealtime is NO LONGER a Supabase Realtime subscription. It was
  // replaced by a 5-minute poller that invokes this callback with `null` and
  // never with a per-table payload, so the old poker_venues /
  // tour_source_registry / tournament_series / venue_daily_tournaments
  // reconciliation branches that used to live here were unreachable and have
  // been deleted. Behaviour is: a full refresh every poll tick (and on tab
  // visibility recovery). Live venue edits therefore appear within ~5 minutes
  // rather than instantly.
  //
  // The hook also fires once immediately on mount. That first call is skipped
  // here: the mount data-load effect above (and the deep-link effect) have
  // already fetched everything, so acting on it duplicated every request and —
  // with a `?q=` deep link — raced an unfiltered fetchVenues('') against the
  // deep-linked results.
  const didFirstRealtimeTickRef = useRef(false);
  useVenueRealtime(() => {
    if (!didFirstRealtimeTickRef.current) {
      didFirstRealtimeTickRef.current = true;
      return;
    }
    handleRefreshAll();
  });

  // ─── Batch fetch check-in counts when venues change ───
  // [LB5 FIX] URL was unbounded (up to 200 IDs * 37 chars = 7,400 chars) — approaching nginx URL length limits.
  // Requests are chunked to CHECKIN_BATCH_SIZE (the server's own cap), which
  // also keeps every URL far below the 8,192-char limit.
  const checkinCountsRef = useRef(checkinCounts);
  checkinCountsRef.current = checkinCounts;
  
  useEffect(() => {
    if (venues.length === 0) return;
    // Only fetch counts for IDs we haven't already fetched
    const newIds = venues
      .map(v => v.id)
      .filter(id => id && checkinCountsRef.current[String(id)] === undefined)
      .slice(0, CHECKIN_BATCH_MAX_IDS);

    if (newIds.length === 0) return;

    // [BUG FIX] This used to send up to 100 IDs in ONE request, but
    // /api/poker/checkins/batch-counts does `.slice(0, 50)` on the incoming
    // list — IDs 51-100 came back absent, so those cards rendered a permanent
    // 0 check-ins badge (after a 200-venue GPS fetch, only the first 50 cards
    // ever showed a badge). Chunk to the server's real cap instead.
    let cancelled = false;
    for (let i = 0; i < newIds.length; i += CHECKIN_BATCH_SIZE) {
      const ids = newIds.slice(i, i + CHECKIN_BATCH_SIZE).join(',');
      fetch('/api/poker/checkins/batch-counts?venue_ids=' + ids)
        .then(r => r.json())
        .then(j => {
          if (cancelled) return;
          if (j.success && j.counts) setCheckinCounts(prev => ({ ...prev, ...j.counts }));
        })
        .catch(e => { console.warn('[App] Handled promise rejection:', e?.message || e); });
    }
    return () => { cancelled = true; };
  }, [venues]);

  // ─── Batch fetch review stats for venue cards (star ratings) ───
  const [reviewStatsMap, setReviewStatsMap] = useState({});
  const requestedReviewIdsRef = useRef(new Set());
  useEffect(() => {
    if (venues.length === 0) return;
    // Only fetch stats for numeric catalog venue IDs we haven't requested yet
    const newIds = venues
      .map(v => String(v?.id || '').trim())
      .filter(id => /^\d+$/.test(id) && !requestedReviewIdsRef.current.has(id));
    if (newIds.length === 0) return;
    newIds.forEach(id => requestedReviewIdsRef.current.add(id));
    const chunks = [];
    for (let i = 0; i < newIds.length; i += 50) {
      chunks.push(newIds.slice(i, i + 50));
    }
    let cancelled = false;
    Promise.all(
      chunks.map((chunk) =>
        fetch('/api/poker/reviews?stats_only=true&venue_ids=' + chunk.join(','))
          .then(r => (r.ok ? r.json() : null))
          .catch(() => null),
      ),
    ).then((results) => {
      if (cancelled) return;
      const merged = {};
      for (const j of results) {
        if (j?.success && j.stats) Object.assign(merged, j.stats);
      }
      if (Object.keys(merged).length > 0) {
        setReviewStatsMap(prev => ({ ...prev, ...merged }));
      }
    });
    return () => { cancelled = true; };
  }, [venues]);

  // [AUDIT] The global check-in leaderboard fetch was removed. `globalLeaders`
  // was written on every lobby visit and never read, passed down or rendered —
  // every visitor paid for a cross-venue aggregation query that was discarded.

  // ─── Fetch live game count + build live data map for VenueCards ───
  // FIXED: was one-shot on mount. Now refreshes every 15 minutes to match scraper cadence.
  const [liveDataMap, setLiveDataMap] = useState({});
  const buildLobbyLiveDataMap = useCallback(() => {
    fetch('/api/poker/live-tables')
      .then(r => {
        if (!r.ok) throw new Error(`Live table feed returned ${r.status}`);
        return r.json();
      })
      .then(j => {
        // data_mode is 'live' | 'mixed' | 'estimated' | 'catalog' | 'none'. The published
        // total_tables_running can be a MODEL output, so it must never be
        // labelled "Live Tables" unconditionally (see
        // .agent/workflows/live-cash-games-policy.md).
        setLiveDataMode(j.metadata?.data_mode || null);
        if (j.metadata?.total_tables_running != null) {
          setLiveGameCount(j.metadata.total_tables_running);
        } else if (Array.isArray(j.venues)) {
          const total = j.venues.reduce((sum, v) => sum + (v.games || []).reduce((s, g) => s + (g.tables_running || 0), 0), 0);
          setLiveGameCount(total);
        }
        // Build name-keyed map for card injection
        if (Array.isArray(j.venues)) {
          setLiveDataMap(buildLiveCashGameIndex(j));
        }
      })
      .catch(e => { console.warn('[App] Handled promise rejection:', e?.message || e); });
  }, []);
  useEffect(() => {
    buildLobbyLiveDataMap(); // Initial fetch on mount
    const refreshTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      buildLobbyLiveDataMap();
    }, 15 * 60 * 1000); // 15-min refresh
    const onVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) buildLobbyLiveDataMap();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(refreshTimer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [buildLobbyLiveDataMap]);

  // Merge live_data into venue objects whenever venues or liveDataMap changes
  // FIXED: was guarded by _liveMerged one-shot flag — venues only merged once and never updated.
  // Now always re-merges on liveDataMap change, using last_updated timestamp to skip unchanged venues.
  const venueLiveMergeRevision = useMemo(() => venues.map((venue) => (
    `${venue?.id || venue?.slug || ''}:${liveCashGameEntrySignature(venue?.live_data)}`
  )).join(','), [venues]);
  useEffect(() => {
    if (venues.length === 0) return;
    setVenues(prev => {
      let changed = false;
      const next = prev.map(venue => {
        const liveEntry = findLiveCashGameEntry(venue, liveDataMap);
        const newLiveData = liveEntry && Array.isArray(liveEntry.games) && liveEntry.games.length > 0
          ? liveEntry
          : null;
        if (!newLiveData && !venue.live_data) return venue;
        if (liveCashGameEntrySignature(venue.live_data) === liveCashGameEntrySignature(newLiveData)) return venue;
        changed = true;
        return newLiveData
          ? { ...venue, live_data: newLiveData }
          : { ...venue, live_data: null };
      });
      return changed ? next : prev;
    });
  }, [liveDataMap, venueLiveMergeRevision]);



  // ─── Shared platform count contract ───
  // One small server endpoint now owns catalog, public-directory, map-ready,
  // observed, and modeled totals. The browser no longer downloads the full
  // venue snapshot just to derive one ambiguous number.
  const fetchPlatformCounts = useCallback(async () => {
    try {
      const response = await fetch('/api/poker/platform-counts');
      if (!response.ok) throw new Error(`Platform counts returned ${response.status}`);
      const payload = await response.json();
      const publicPlayable = payload?.directory?.public_playable;
      if (Number.isFinite(publicPlayable) && publicPlayable >= 0) {
        setTotalVenueCount(publicPlayable);
      }

      const tableSourceFailed = payload?.degraded_sources?.includes('current_tables');
      const tables = payload?.current_tables;
      if (!tableSourceFailed && tables) {
        setLiveDataMode(tables.data_mode || 'none');
        if (Number.isFinite(tables.published)) setLiveGameCount(tables.published);
      }
      setPlatformCountsStatus('ready');
    } catch (error) {
      console.warn('[PokerNearMeLobby] Platform count contract unavailable:', error?.message || error);
      setPlatformCountsStatus(prev => (prev === 'ready' ? prev : 'error'));
    }
  }, []);

  useEffect(() => {
    fetchPlatformCounts();
    const refreshTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchPlatformCounts();
    }, 5 * 60 * 1000);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) fetchPlatformCounts();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(refreshTimer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fetchPlatformCounts]);

  // ─── Refresh all data callback ───
  const handleRefreshAll = useCallback(() => {
    setLastFetchTime(Date.now());
    // Prefix invalidation — daily tournaments are cached per ?day= value, so an
    // exact-key delete on the bare path left every day-filtered entry stale.
    invalidateCache('/api/poker/daily-tournaments');
    // [BUG FIX] This used to be a bare `fetchVenues(searchQuery)`, i.e.
    // limit=50&offset=0 with `setPage(0)`. Every wide result set — GPS success,
    // saved-location restore, the ?q= deep link, the Near Me pod search, plus
    // anything the user paged in with "Load More Venues" — was replaced with a
    // 50-row page 0 after at most five minutes of idling, and the scroll
    // position landed past the end of the list. Replay the request the current
    // list was actually built from, widened to cover the pages already loaded.
    const pagesLoaded = Math.max(1, (pageRef.current || 0) + 1);
    const wide = wideVenueFetchRef.current;
    if (wide?.url) {
      const desiredLimit = Math.max(wide.limit || WIDE_VENUE_LIMIT, pagesLoaded * PAGE_SIZE);
      const refreshUrl = wide.url.replace(/([?&])limit=\d+/, `$1limit=${desiredLimit}`);
      const refreshSeq = ++fetchSequenceRef.current;
      fetchWithRetry(refreshUrl).then(data => {
        if (fetchSequenceRef.current !== refreshSeq) return; // superseded
        const newVenues = data?.data || data?.venues || (Array.isArray(data) ? data : []);
        setVenues(newVenues);
        setHasMore(newVenues.length >= desiredLimit);
        setPage(Math.max(0, Math.ceil(desiredLimit / PAGE_SIZE) - 1));
      }).catch(err => console.warn('Venue refresh failed:', err));
    } else {
      fetchVenues(searchQuery, 0, false, pagesLoaded > 1 ? pagesLoaded * PAGE_SIZE : null);
    }
    fetchTours();
    fetchSeries();
    fetchDaily();
    if (userId) {
      fetchFavorites();
      fetchSearchHistory();
    }
    // Re-fetch live game count + rebuild liveDataMap so VenueCards update too
    buildLobbyLiveDataMap();
    fetchPlatformCounts();
  }, [fetchVenues, searchQuery, fetchTours, fetchSeries, fetchDaily, fetchFavorites, fetchSearchHistory, userId, buildLobbyLiveDataMap, fetchPlatformCounts]);

  // ─── Live games refresh handled by <LiveGamesFeed> component ───

  // [AUDIT] searchTimeoutRef was declared and cleared in two cleanup effects but
  // never assigned by anything — the search debounce it belonged to is gone.



  // ─── Re-fetch when sort or filters change ───
  const sortFilterMountRef = useRef(true);
  useEffect(() => {
    // Skip the initial mount — the initial data load effect or deep-link effect
    // already handles the first fetch. This should only re-fetch on CHANGES.
    if (sortFilterMountRef.current) {
      sortFilterMountRef.current = false;
      return;
    }
    // Skip re-fetch when GOAT pod filters change — they do their own API calls
    // This prevents double-fetch race conditions where the stale fetchVenues
    // overwrites the properly-filtered results from triggerNmSearch/doVenueSearch
    if (filters.nmSearched || filters.svSearched || filters.hgHasSearched) return;
    fetchVenues(searchQuery);
  }, [sortBy]); // Only re-fetch on sortBy changes, not on every filter change // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Cross-page favorites sync (Native Storage Event) ───
  useEffect(() => {
    const handleStorageSync = (e) => {
      // Listen to cross-tab updates from localStorage 'sp-favorites' (venues)
      if (e.key === 'sp-favorites' && e.newValue) {
        try {
          const rawFavs = JSON.parse(e.newValue);
          setFavorites(prev => {
            const next = { ...prev };
            let changed = false;
            // Map venue-* back to lobby namespace
            const newFavIds = Object.keys(rawFavs || {})
              .filter(k => k.startsWith('venue-'))
              .map(k => k.split('-')[1]);
            
            // Clean old venues
            Object.keys(next || {}).forEach(k => {
               if (k.startsWith('venue-')) {
                 const id = k.split('-')[1];
                 if (!newFavIds.includes(id)) { delete next[k]; changed = true; }
               }
            });
            
            // Add new venues
            newFavIds.forEach(id => {
              if (!next[`venue-${id}`]) { next[`venue-${id}`] = true; changed = true; }
            });
            return changed ? next : prev;
          });
        } catch (e) { console.warn('[App] Handled exception:', e); }
      }
      
      // Listen to cross-tab updates from localStorage 'followed-series'
      if (e.key === 'followed-series' && e.newValue) {
        try {
          const rawSeriesIds = JSON.parse(e.newValue); // Array of string IDs
          setFavorites(prev => {
            const next = { ...prev };
            let changed = false;
            
            // Clean old series
            Object.keys(next || {}).forEach(k => {
               if (k.startsWith('series-')) {
                 const id = k.split('-')[1];
                 if (!rawSeriesIds.includes(id)) { delete next[k]; changed = true; }
               }
            });
            
            // Add new series
            rawSeriesIds.forEach(id => {
              if (!next[`series-${id}`]) { next[`series-${id}`] = true; changed = true; }
            });
            return changed ? next : prev;
          });
        } catch (e) { console.warn('[App] Handled exception:', e); }
      }
    };

    window.addEventListener('storage', handleStorageSync);

    return () => {
      window.removeEventListener('storage', handleStorageSync);
    };
  }, []);

  // ─── Cleanup timeouts on unmount (prevent setState on unmounted component) ───
  useEffect(() => {
    return () => {
      if (locationToastTimeoutRef.current) clearTimeout(locationToastTimeoutRef.current);
      if (gpsErrorTimeoutRef.current) clearTimeout(gpsErrorTimeoutRef.current);
    };
  }, []);

  // ─── Smart Permission & Device Detection ───
  // Holds the CURRENT handleGpsClick (assigned just after its useCallback below)
  // so mount-only listeners never invoke a stale render-1 closure.
  const handleGpsClickRef = useRef(null);
  useEffect(() => {
    // Detect device type for platform-specific instructions
    if (typeof navigator !== 'undefined') {
      const ua = navigator.userAgent || '';
      if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
        setDeviceType('ios');
      } else if (/android/i.test(ua)) {
        setDeviceType('android');
      } else {
        setDeviceType('desktop');
      }
    }
    // Monitor geolocation permission state (Permissions API)
    // Capture the PermissionStatus object so the onchange handler can be
    // detached on unmount (PermissionStatus is long-lived — without cleanup
    // the handler fires setState on an unmounted component).
    // [AUDIT] The handler is registered inside a mount-only effect, so calling
    // handleGpsClick directly captured the render-1 instance forever
    // (gpsActive=false, gpsLoading=false, userId=undefined). Go through the ref
    // so the current callback — with a live concurrency guard and a resolved
    // userId for the preference write-back — is invoked instead.
    let permStatus = null;
    let unmounted = false;
    if (typeof navigator !== 'undefined' && navigator.permissions) {
      navigator.permissions.query({ name: 'geolocation' }).then(status => {
        if (unmounted) return;
        permStatus = status;
        setPermissionState(status.state); // 'granted' | 'denied' | 'prompt'
        // Listen for real-time changes (user toggles permission in browser settings)
        status.onchange = () => {
          setPermissionState(status.state);
          if (status.state === 'granted') {
            // Permission just got enabled — auto-trigger GPS
            setShowEnablePopup(false);
            setShowManualLocation(false);
            handleGpsClickRef.current?.({ fromModal: true });
          }
        };
      }).catch(e => { console.warn('[App] Handled promise rejection:', e?.message || e); });
    }
    return () => {
      unmounted = true;
      if (permStatus) permStatus.onchange = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Geofence Proximity Alerts ───
  // Notification permission is requested ONCE per page lifetime (ref guard) —
  // repeated requestPermission() calls would re-prompt undecided browsers.
  //
  // [AUDIT] The effect used to depend on the `venues` ARRAY. `venues` gets a new
  // identity on every fetch, every 15-minute live-data merge and every poll
  // refresh, so the service was stopped and restarted (re-registering a
  // geolocation watch, losing in-flight proximity state, waking the GPS) several
  // times per session. It now depends only on booleans/coords, reads the venue
  // list from a ref, and a separate effect pushes list updates into the running
  // service instead of tearing it down.
  const notifPermissionRequestedRef = useRef(false);
  const venuesRef = useRef(venues);
  venuesRef.current = venues;
  const hasVenues = venues.length > 0;
  const geofenceEnabled = !!preferences.geofenceAlerts;
  const geoLat = userLocation?.lat ?? null;
  const geoLng = userLocation?.lng ?? null;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (geoLat == null || geoLng == null || !geofenceEnabled) return;
    if (!hasVenues) return;

    // Cancellation flag: a late-resolving dynamic import must not start an
    // orphaned GeofenceService (with its geolocation watch) that nothing stops.
    let cancelled = false;
    let gfService = null;

    import('../../../src/lib/geofence').then(function (mod) {
      if (cancelled) return;
      const GeofenceService = mod.default;
      gfService = new GeofenceService();

      import('../../../src/lib/pushAlerts').then(function (pushMod) {
        if (cancelled) return;
        if (!notifPermissionRequestedRef.current) {
          notifPermissionRequestedRef.current = true;
          pushMod.requestPermission().then(function (permission) {
            if (permission === 'denied') setGeofenceStatus('denied');
          }).catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
        }

        gfService.start(venuesRef.current, function (venue) {
          pushMod.showVenueAlert(venue, 'checkin');
          setGeofenceAlert(venue);
        });

        setGeofenceStatus(prev => (prev === 'denied' ? prev : 'active'));
        geofenceRef.current = gfService;
      }).catch(function () {
        if (cancelled) return;
        gfService.start(venuesRef.current, function (venue) {
          setGeofenceAlert(venue);
        });
        setGeofenceStatus(prev => (prev === 'denied' ? prev : 'active'));
        geofenceRef.current = gfService;
      });
    }).catch(function () {
      if (!cancelled) setGeofenceStatus('error');
    });

    return function () {
      cancelled = true;
      if (gfService) {
        try { gfService.stop(); } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
      }
      if (geofenceRef.current) {
        if (geofenceRef.current !== gfService) {
          try { geofenceRef.current.stop(); } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
        }
        geofenceRef.current = null;
      }
    };
  }, [geoLat, geoLng, hasVenues, geofenceEnabled]);

  // Push a refreshed venue list into the already-running geofence service
  // without restarting its geolocation watch.
  useEffect(() => {
    const svc = geofenceRef.current;
    if (!svc) return;
    if (typeof svc.updateVenues === 'function') svc.updateVenues(venues);
    else svc._venues = venues; // GeofenceService reads this on each position tick
  }, [venues]);

  // ─── Reverse Geocode: lat/lng → city, state ───
  const reverseGeocode = useCallback(async (lat, lng) => {
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&zoom=14&addressdetails=1`, {
        headers: { 'Accept-Language': 'en' }
      });
      if (!res.ok) return null;
      const data = await res.json();
      const addr = data?.address || {};
      // zoom=14 returns neighborhood/suburb-level data so Oak Lawn beats Chicago.
      // Priority: suburb (Oak Lawn) → town → village → city (Chicago) → county
      const city = addr.suburb || addr.town || addr.village || addr.city || addr.county || '';
      const state = addr.state || '';
      return { city, state };
    } catch {
      return null;
    }
  }, []);

  // ─── Show location success toast (auto-dismiss after 2s) ───
  const showLocationSuccessToast = useCallback((cityState) => {
    if (locationToastTimeoutRef.current) clearTimeout(locationToastTimeoutRef.current);
    setLocationToast(cityState);
    if (cityState?.city) setLocationCity(cityState.city);
    if (cityState?.state) setLocationState(cityState.state);
    locationToastTimeoutRef.current = setTimeout(() => setLocationToast(null), 2500);
  }, []);

  // Local GPS/manual settings stay useful even when account persistence fails.
  const persistLocalPreference = useCallback((account, patch) => {
    return updatePokerNearMePreferences(account, patch).catch((cause) => {
      console.warn('[PokerNearMe] Account preference save not confirmed:', cause?.message || cause);
      if (getAuthUser()?.id !== account) return;
      setPreferenceError(cause?.confirmedRefusal
        ? 'This Setting Is Device-Only. It Was Not Saved To Your Account.'
        : 'This Setting Is Device-Only Until The Account Save Is Confirmed. Check The Original Preference Request Before Retrying.');
      window.dispatchEvent(new Event('pnm-preference-request'));
    });
  }, []);

  // ─── GPS Success handler (shared between auto + manual click) ───
  const onGpsSuccess = useCallback(async (pos, options = {}) => {
    const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    setUserLocation(loc);
    setGpsActive(true);
    setSortBy('distance'); // Auto-switch to distance sort when GPS enables
    // ── ONE-AND-DONE: Mark prompt dismissed permanently on GPS success ──
    // User enabled location — never ask again unless they explicitly turn it off.
    setLocationPromptDismissed(true);
    setShowEnablePopup(false);
    try { localStorage.setItem('pnm_location_prompt_dismissed', '1'); } catch { /* private browsing */ }
    try { localStorage.setItem('pnm_location_enabled', '1'); } catch { /* */ }
    try { localStorage.setItem('pnm_last_location', JSON.stringify(loc)); } catch { /* */ }
    persistSharedGpsLocation(loc);
    const geo = await reverseGeocode(loc.lat, loc.lng);
    if (geo?.city) {
      showLocationSuccessToast(geo);
      try { localStorage.setItem('pnm_last_city', geo.city); } catch { /* */ }
      try { localStorage.setItem('pnm_last_state', geo.state || ''); } catch { /* */ }
    }
    // Persist enabled state + coordinates to Supabase
    if (userId) {
      persistLocalPreference(userId, {
        locationEnabled: true,
        lastLocation: loc,
        lastLocationCity: geo?.city || '',
        lastLocationState: geo?.state || '',
        locationEnabledAt: new Date().toISOString(),
        locationPromptDismissed: true,
      });
    }
    // Fetch ALL venues with GPS coordinates for distance sorting
    const gpsUrl = `/api/poker/venues?limit=200&offset=0&compact=1&lat=${loc.lat}&lng=${loc.lng}&radius=${Number(filtersRef.current.radius) || 50}`;
    cachedFetch(gpsUrl).then(data => applyWideVenueFetch(gpsUrl, data))
      .catch(err => console.warn('GPS venue fetch failed:', err));
    // GPS updates location + venues silently — user must click search to see results
  }, [reverseGeocode, showLocationSuccessToast, userId, applyWideVenueFetch, persistLocalPreference]);

  // ─── GPS Click handler (2-tier: high accuracy → low accuracy fallback) ───
  const gpsErrorTimeoutRef = useRef(null);
  const gpsRequestIdRef = useRef(0); // Generation counter to cancel stale GPS callbacks
  const handleGpsClick = useCallback((options = {}) => {
    const { fromModal = false } = options;
    haptic('light');
    if (gpsErrorTimeoutRef.current) clearTimeout(gpsErrorTimeoutRef.current);

    // Prevent concurrent GPS requests (race condition on rapid clicks)
    if (gpsLoading) return;

    if (gpsActive && !fromModal) {
      setGpsActive(false);
      setGpsLoading(false);
      setUserLocation(null);
      userLocationRef.current = null;
      setLocationToast(null);
      setLocationCity('');
      setLocationState('');
      setSortBy('trust'); // Revert to trust sort when GPS disabled
      // Clear persistence — user explicitly turned it off
      try { localStorage.removeItem('pnm_location_enabled'); } catch { /* */ }
      try { localStorage.removeItem('pnm_last_location'); } catch { /* */ }
      // Drop the shared key too, or GlobalSearchOverlay keeps searching from
      // the location the user just turned off.
      clearSharedGpsLocation();
      try { localStorage.removeItem('pnm_last_city'); } catch { /* */ }
      try { localStorage.removeItem('pnm_last_state'); } catch { /* */ }
      // Keep pnm_location_prompt_dismissed so we don't re-prompt
      if (userId) {
        persistLocalPreference(userId, { locationEnabled: false });
      }
      // Re-fetch venues to clear GPS radius filter
      fetchVenues(searchQuery);
      return;
    }
    if (!navigator.geolocation) {
      setGpsError('GPS not supported on this device');
      setGpsLoading(false);
      gpsErrorTimeoutRef.current = setTimeout(() => setGpsError(null), 3500);
      if (!fromModal) openManualLocation();
      return;
    }

    setGpsLoading(true);
    setGpsError(null);
    const requestId = ++gpsRequestIdRef.current;

    // ── Tier 1: Try high accuracy (GPS/cellular) — 15s timeout ──
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (gpsRequestIdRef.current !== requestId) return; // Stale callback
        setGpsLoading(false);
        setShowManualLocation(false);
        onGpsSuccess(pos);
      },
      (highAccErr) => {
        // ── PERMISSION DENIED (code 1) — show smart Enable Location popup ──
        if (highAccErr.code === 1) {
          if (gpsRequestIdRef.current !== requestId) return; // Stale callback
          setGpsActive(false);
          setGpsLoading(false);
          setPermissionState('denied');
          openEnableLocation();
          setShowManualLocation(false); // Don't show manual — show smart popup instead
          if (userId) {
            persistLocalPreference(userId, { locationEnabled: false });
          }
          return;
        }

        // ── Tier 2: Fallback to low accuracy (WiFi/IP-based) — works on desktops ──
        // High accuracy failed (POSITION_UNAVAILABLE or TIMEOUT) — try without GPS
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            if (gpsRequestIdRef.current !== requestId) return; // Stale callback
            setGpsLoading(false);
            setShowManualLocation(false);
            onGpsSuccess(pos);
          },
          (lowAccErr) => {
            if (gpsRequestIdRef.current !== requestId) return; // Stale callback
            setGpsActive(false);
            setGpsLoading(false);
            if (lowAccErr.code === 1) {
              setPermissionState('denied');
              openEnableLocation();
              setShowManualLocation(false);
            } else {
              setGpsError('Could not determine location - set your location manually below');
              gpsErrorTimeoutRef.current = setTimeout(() => setGpsError(null), 5000);
              openManualLocation();
            }
            if (userId) {
              persistLocalPreference(userId, { locationEnabled: false });
            }
          },
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    );
  }, [gpsActive, gpsLoading, userId, onGpsSuccess, haptic, openEnableLocation, openManualLocation, persistLocalPreference]);

  // Keep the ref used by the mount-only Permissions API listener current.
  handleGpsClickRef.current = handleGpsClick;

  // ═══════════════════════════════════════════════════════════════════════
  // Hamburger menu config
  // Declared here (not with the other state) because the 'Location Services'
  // toggle needs handleGpsClick, which is defined directly above.
  // ═══════════════════════════════════════════════════════════════════════

  // Optimistic local update + write-through to the same Supabase preference
  // store the rest of this page uses (getPokerNearMePreferences).
  const updateMenuPreference = useCallback((key, value) => {
    const prior = preferencesRef.current[key];
    const operation = Symbol(key);
    preferenceWrites.current.set(key, operation);
    const account = userId;
    setPreferenceError('');
    setPreferences(prev => ({ ...prev, [key]: value }));
    if (userId) {
      updatePokerNearMePreferences(userId, { [key]: value })
        .catch(() => {
          if (getAuthUser()?.id !== account || preferenceWrites.current.get(key) !== operation) return;
          setPreferences(prev => ({ ...prev, [key]: prior }));
          setPreferenceError('Preference Save Was Not Confirmed. The Previous Setting Has Been Restored. Check The Original Request Before Retrying.');
          window.dispatchEvent(new Event('pnm-preference-request'));
        });
    }
  }, [userId]);

  // 'Location Services' reflects live GPS state and routes through handleGpsClick,
  // which owns the enable (permission prompt) and disable (clear coords + persist
  // locationEnabled:false) paths.
  const handleSetLocationEnabled = useCallback((val) => {
    const next = !!val;
    if (next === gpsActive) return;
    handleGpsClick();
  }, [gpsActive, handleGpsClick]);

  const menuConfig = useMemo(() => getMenuConfig('poker-near-me', null, {
    geofenceAlerts: preferences?.geofenceAlerts !== false,
    locationEnabled: gpsActive,
    showNewcomerFriendly: preferences?.showNewcomerFriendly !== false,
  }, {
    openGlobalSearch: () => { setShowGlobalSearch(true); setMenuOpen(false); },
    setGeofenceAlerts: (val) => updateMenuPreference('geofenceAlerts', !!val),
    setLocationEnabled: handleSetLocationEnabled,
    setShowNewcomerFriendly: (val) => updateMenuPreference('showNewcomerFriendly', !!val),
  }), [
    preferences?.geofenceAlerts,
    preferences?.showNewcomerFriendly,
    gpsActive,
    updateMenuPreference,
    handleSetLocationEnabled,
  ]);

  // ─── Persist dismissal helper (localStorage + Supabase) ───
  const dismissLocationPrompt = useCallback(() => {
    setLocationPromptDismissed(true);
    try { localStorage.setItem('pnm_location_prompt_dismissed', '1'); } catch { /* private browsing */ }
    if (userId) {
      persistLocalPreference(userId, {
        locationEnabled: false,
        locationPromptDismissed: true,
      });
    }
  }, [userId, persistLocalPreference]);

  // ─── Sync Supabase dismissal flag into state (for cross-device persistence) ───
  useEffect(() => {
    if (prefsLoaded && preferences?.locationPromptDismissed && !locationPromptDismissed) {
      setLocationPromptDismissed(true);
      try { localStorage.setItem('pnm_location_prompt_dismissed', '1'); } catch { /* */ }
    }
  }, [prefsLoaded, preferences?.locationPromptDismissed, locationPromptDismissed]);

  // ─── Silently restore GPS only when previously accepted ───
  const gpsAutoRef = useRef(false);
  useEffect(() => {
    if (!prefsLoaded) return; // Wait for real preferences from Supabase before deciding
    if (gpsAutoRef.current || gpsActive) return;
    gpsAutoRef.current = true;

    // Check persisted preferences from Supabase
    const locationPref = preferences?.locationEnabled;
    const savedLoc = preferences?.lastLocation;

    // ── FAST PATH: Restore from localStorage if Supabase hasn't loaded yet ──
    // This provides instant location on page load without waiting for DB.
    let fastLoc = null;
    let fastCity = '';
    let fastState = '';
    if (!savedLoc?.lat && typeof window !== 'undefined') {
      try {
        const lsLoc = localStorage.getItem('pnm_last_location');
        if (lsLoc) {
          fastLoc = JSON.parse(lsLoc);
          fastCity = localStorage.getItem('pnm_last_city') || '';
          fastState = localStorage.getItem('pnm_last_state') || '';
        }
      } catch { /* */ }
    }

    // CASE 1: User PREVIOUSLY DECLINED → do NOT auto-prompt (respect their choice)
    if (locationPref === false && !fastLoc) return;

    // CASE 2: User PREVIOUSLY ACCEPTED → silently re-enable GPS
    // If we have saved coordinates (Supabase or localStorage), use them immediately
    // (instant, no permission prompt). Then silently refresh in background.
    const restoreLoc = (savedLoc?.lat && savedLoc?.lng) ? savedLoc : (fastLoc?.lat && fastLoc?.lng) ? fastLoc : null;
    const restoreCity = (savedLoc?.lat ? preferences?.lastLocationCity : fastCity) || '';
    const restoreState = (savedLoc?.lat ? preferences?.lastLocationState : fastState) || '';

    if ((locationPref === true || fastLoc) && restoreLoc) {
      setUserLocation(restoreLoc);
      setGpsActive(true);
      setSortBy('distance'); // BUG-05 fix: auto-distance sort for returning users
      // ── ONE-AND-DONE: mark prompt dismissed since user previously enabled location ──
      setLocationPromptDismissed(true);
      try { localStorage.setItem('pnm_location_prompt_dismissed', '1'); } catch { /* */ }
      persistSharedGpsLocation(restoreLoc);
      showLocationSuccessToast({
        city: restoreCity,
        state: restoreState,
      });
      // Fetch venues with saved location immediately
      const gpsUrl = `/api/poker/venues?limit=200&offset=0&lat=${restoreLoc.lat}&lng=${restoreLoc.lng}&radius=${Number(filtersRef.current.radius) || 50}`;
      cachedFetch(gpsUrl).then(data => applyWideVenueFetch(gpsUrl, data))
        .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
      // Silently refresh GPS in background for accuracy (no error if it fails)
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            setUserLocation(loc);
            persistSharedGpsLocation(loc);
            const movedSignificantly = Math.abs(loc.lat - restoreLoc.lat) > 0.01 || Math.abs(loc.lng - restoreLoc.lng) > 0.01;
            if (movedSignificantly) {
              const freshUrl = `/api/poker/venues?limit=200&offset=0&lat=${loc.lat}&lng=${loc.lng}&radius=${Number(filtersRef.current.radius) || 50}`;
              cachedFetch(freshUrl).then(data => applyWideVenueFetch(freshUrl, data))
                .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
              if (userId) {
                reverseGeocode(loc.lat, loc.lng).then(geo => {
                  if (geo?.city) {
                    showLocationSuccessToast(geo);
                    persistLocalPreference(userId, {
                      locationEnabled: true,
                      lastLocation: loc,
                      lastLocationCity: geo.city,
                      lastLocationState: geo.state || '',
                    });
                  }
                }).catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
              }
            }
          },
          (highAccErr) => {
            if (highAccErr.code === 1) return;
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                setUserLocation(loc);
                persistSharedGpsLocation(loc);
                const movedSignificantly = Math.abs(loc.lat - restoreLoc.lat) > 0.01 || Math.abs(loc.lng - restoreLoc.lng) > 0.01;
                if (movedSignificantly) {
                  const freshUrl = `/api/poker/venues?limit=200&offset=0&lat=${loc.lat}&lng=${loc.lng}&radius=${Number(filtersRef.current.radius) || 50}`;
                  cachedFetch(freshUrl).then(data => applyWideVenueFetch(freshUrl, data))
                    .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
                  if (userId) {
                    reverseGeocode(loc.lat, loc.lng).then(geo => {
                      if (geo?.city) {
                        showLocationSuccessToast(geo);
                        persistLocalPreference(userId, {
                          locationEnabled: true,
                          lastLocation: loc,
                          lastLocationCity: geo.city,
                          lastLocationState: geo.state || '',
                        });
                      }
                    }).catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
                  }
                }
              },
              () => { /* Both tiers failed — saved location is still good */ },
              { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
            );
          },
          { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
        );
      };
      return;
    }

    // CASE 3: FIRST VISIT (no saved preference)
    // Never open a permission sheet or browser prompt on mount. The lobby has a
    // persistent Enable Location control, so first-time permission requests are
    // initiated only by an explicit user action. This also prevents the location
    // sheet and first-run tutorial from competing for focus on the same paint.
    if (locationPromptDismissed) return;

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      if (permissionState === 'granted') {
        // Permission already granted — just acquire GPS silently
        navigator.geolocation.getCurrentPosition(
          (pos) => onGpsSuccess(pos, { silent: false }),
          (firstErr) => {
            if (firstErr.code === 1) {
              setPermissionState('denied');
              openEnableLocation();
              return;
            }
            navigator.geolocation.getCurrentPosition(
              (pos) => onGpsSuccess(pos, { silent: false }),
              () => { /* Silent fail — don't show manual modal automatically */ },
              { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
            );
          },
          { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
        );
      } else {
        // 'prompt' and 'denied' wait for the explicit Enable Location control.
        // A denied explicit request still opens the recovery sheet from
        // handleGpsClick, so the manual-location fallback remains available.
      }
    }
  }, [prefsLoaded, preferences?.locationEnabled, locationPromptDismissed]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Manual Location Set ───
  const handleManualLocationSet = useCallback(async () => {
    if (!manualCity.trim()) return;
    if (manualGeocoding || gpsLoading) return; // Prevent concurrent rapid clicks
    setManualGeocoding(true);
    setGpsLoading(false);
    gpsRequestIdRef.current++; // Invalidate any in-flight GPS callbacks
    // Geocode the manual city/state input using Nominatim
    try {
      const query = manualState ? `${manualCity.trim()}, ${manualState}` : manualCity.trim();
      const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1&countrycodes=us`, {
        headers: { 'Accept-Language': 'en' }
      });
      const data = await res.json();
      if (data && data.length > 0) {
        const loc = { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
        setUserLocation(loc);
        setGpsActive(true);
        setSortBy('distance'); // BUG-02 fix: auto-distance sort on manual set
        setShowManualLocation(false);
        showLocationSuccessToast({ city: manualCity.trim(), state: manualState || '' });
        // ── ONE-AND-DONE: Persist to localStorage so user is never re-prompted ──
        setLocationPromptDismissed(true);
        try { localStorage.setItem('pnm_location_prompt_dismissed', '1'); } catch { /* */ }
        try { localStorage.setItem('pnm_location_enabled', '1'); } catch { /* */ }
        try { localStorage.setItem('pnm_last_location', JSON.stringify(loc)); } catch { /* */ }
        persistSharedGpsLocation(loc);
        try { localStorage.setItem('pnm_last_city', manualCity.trim()); } catch { /* */ }
        try { localStorage.setItem('pnm_last_state', manualState || ''); } catch { /* */ }
        // Persist to Supabase (cross-device)
        if (userId) {
          persistLocalPreference(userId, {
            locationEnabled: true,
            lastLocation: loc,
            lastLocationCity: manualCity.trim(),
            lastLocationState: manualState || '',
            locationEnabledAt: new Date().toISOString(),
            manualLocation: true,
            locationPromptDismissed: true,
          });
        }
        // Fetch venues near this location
        const gpsUrl = `/api/poker/venues?limit=200&offset=0&compact=1&lat=${loc.lat}&lng=${loc.lng}&radius=${Number(filtersRef.current.radius) || 50}`;
        cachedFetch(gpsUrl).then(result => applyWideVenueFetch(gpsUrl, result))
          .catch(err => console.warn('Manual location venue fetch failed:', err));
        // Manual location set — user must click search to see results
      } else {
        setGpsError('Could not find that location - try a different city');
        if (gpsErrorTimeoutRef.current) clearTimeout(gpsErrorTimeoutRef.current);
        gpsErrorTimeoutRef.current = setTimeout(() => setGpsError(null), 3500);
      }
    } catch (err) {
      console.warn('Manual geocode failed:', err);
      setGpsError('Geocoding failed - check your connection');
      if (gpsErrorTimeoutRef.current) clearTimeout(gpsErrorTimeoutRef.current);
      gpsErrorTimeoutRef.current = setTimeout(() => setGpsError(null), 3500);
    } finally {
      setManualGeocoding(false);
    }
  }, [manualCity, manualState, userId, showLocationSuccessToast, manualGeocoding, gpsLoading, applyWideVenueFetch, persistLocalPreference]);

  // ─── Pod click → navigate directly to standalone pages ───
  // All 12 lobby grid icons route to their full standalone pages.
  // No more inline panel overlays — every feature gets its own page.
  const POD_ROUTES = {
    nearme:    '/hub/poker-near-me/venues',
    homegames: '/hub/home-games',
    livegames: '/hub/poker-near-me/live-games',
    tours:     '/hub/poker-tours',
    mapview:   '/hub/poker-near-me/map',
    calendar:  '/hub/events-calendar',
    series:    '/hub/poker-near-me/series',
    roadtrip:  '/hub/poker-near-me/roadtrip',
    daily:     '/hub/daily-tournaments',
    favorites: '/hub/poker-near-me/saved',
    social:    '/hub/friends',
    alerts:    '/hub/poker-near-me/alerts',
  };

  const handlePodClick = useCallback((podId) => {
    playClickSound();
    haptic('light');
    const route = POD_ROUTES[podId];
    if (route) {
      router.push(route);
    }
    // Emit TrainingBus event for pod interaction tracking
    try { bus?.emitHandComplete?.({ action: 'pod_click', pod: podId }); } catch (e) { console.warn('[App] Handled exception:', e); }
  }, [bus, router, haptic]);

  // [AUDIT] The "auto-open panel for GPS-gated pods" effect and its
  // GPS_REQUIRED_PODS set lived here. They were unreachable: the effect only
  // fires when a pod is pending with the panel closed, but handlePodClick
  // routes to a standalone page and never sets activePod, and every remaining
  // writer of activePod (the ?pod= deep link, the in-panel cross-links) opens
  // the panel in the same breath. The `new Set([...])` was also reallocated on
  // every render for a condition that could never be satisfied. Both removed;
  // if GPS gating is wanted back, it belongs in handlePodClick.

  const handlePanelClose = useCallback(() => {
    playPanelCloseSound();
    setShowPanel(false);
    setActivePod(null);
  }, []);

  const panelTitleRef = useRef('');
  const {
    panelRef,
    panelBackBtnRef,
  } = useLobbyDialogController({
    showPanel,
    onPanelClose: handlePanelClose,
  });
  const { shareCopied, handleShareClick } = useLobbyShareController(panelTitleRef);

  // ─── Series/Tour token helper ───
  // [LB6 FIX] Defined BEFORE handleToggleFavorite to avoid temporal dead zone (TDZ).
  // const declarations are not hoisted; calling getAuthToken() before its declaration
  // would throw ReferenceError at runtime.
  // Uses the sanctioned authUtils helper (repo rule: never call the Supabase
  // client's auth.getSession()/getUser() directly — it can throw AbortError).
  // getFreshAccessToken() also refreshes a token that is within 60s of expiry.
  const getAuthToken = useCallback(async () => {
    try {
      const { getFreshAccessToken } = await import('../../../src/lib/authUtils');
      return await getFreshAccessToken();
    } catch {
      return null;
    }
  }, []);

  // ─── Review modal auth ───
  // Fetch a real JWT when the review modal opens. VenueReviews sends it as a
  // bearer token on POST /api/poker/reviews.
  const [reviewAuthToken, setReviewAuthToken] = useState(null);
  useEffect(() => {
    if (!selectedVenueForReview) { setReviewAuthToken(null); return; }
    let cancelled = false;
    getAuthToken().then(t => { if (!cancelled) setReviewAuthToken(t || null); });
    return () => { cancelled = true; };
  }, [selectedVenueForReview, getAuthToken]);

  // Never publish an email address or a real name (full_name / name, which are
  // owner-only Google OAuth data) as the public reviewer_name. Supabase users
  // carry the public handle under user_metadata, not at the top level.
  const reviewerDisplayName = useMemo(() => (
    user?.user_metadata?.display_name
    || user?.user_metadata?.username
    || user?.user_metadata?.poker_alias
    || user?.display_name
    || ''
  ), [user]);

  // ─── Favorite toggle ───
  const handleToggleFavorite = useCallback(async (id, dataObj, type = 'venue') => {
    if (!requireOnline()) return;
    haptic('light');
    // [AUDIT] Both of these used to `return` silently, so tapping the heart while
    // logged out did nothing at all — no toast, no prompt, no visual change.
    // Favouriting is the most common first action a logged-out visitor takes, so
    // route them to the same LoginPromptModal check-in and review already use.
    if (!userId && type === 'venue') { setShowLoginPrompt(true); return; } // Venues require userId for PG tables
    // [LB6 FIX] Was window.__supabaseToken — bypassed SDK auth, silent failure if undefined.
    // Now uses authUtils getFreshAccessToken() via the getAuthToken() helper for reliable JWT retrieval.
    const token = type !== 'venue' ? await getAuthToken() : null;
    if (!token && type !== 'venue') { setShowLoginPrompt(true); return; } // Series/Tours follow API requires JWT
    
    // For venues we use favorites map, for series/tours we will use the same local map for now 
    // to keep UI synchronous, though technically they store in page_followers on backend.
    const favKey = type + '-' + id;
    const wasFavorited = !!favorites[favKey];
    // [GAP 4.1 FIX] Use Date.now() timestamp (not boolean) to match main page convention
    setFavorites(prev => ({ ...prev, [favKey]: wasFavorited ? null : Date.now() }));
    
    const entry = { id, name: dataObj?.name || 'Unknown', address: dataObj?.address || '', city: dataObj?.city || '', state: dataObj?.state || '', _fromFavorites: true, _type: type };
    if (wasFavorited) {
      setFavoritedVenues(prev => prev.filter(f => f.id !== id));
    } else {
      setFavoritedVenues(prev => [...prev, entry]);
    }
    
    try {
      if (type === 'venue') {
        if (wasFavorited) {
          await removeVenueFavorite(userId, id);
        } else {
          await addVenueFavorite(userId, id, dataObj);
        }
      } else {
        // Series & Tours routing via Unified Follow API
        const res = await fetch('/api/poker/follow', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
          body: JSON.stringify({
            page_type: type,
            page_id: id,
            action: wasFavorited ? 'unfollow' : 'follow',
          })
        });
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Failed to sync follow');
      }
      
      // Write to localStorage to trigger cross-tab state syncing via native 'storage' event
      if (typeof window !== 'undefined') {
        if (type === 'venue') {
          const rawFavs = localStorage.getItem('sp-favorites');
          try {
            const spFavs = rawFavs ? JSON.parse(rawFavs) : {};
            if (wasFavorited) delete spFavs[`venue-${id}`];
            else spFavs[`venue-${id}`] = Date.now();
            localStorage.setItem('sp-favorites', JSON.stringify(spFavs));
          } catch (e) { console.warn('[App] Handled exception:', e); }
        } else if (type === 'series') {
          // Sync with the Series Detail Page persistence
          try {
            const followed = JSON.parse(localStorage.getItem('followed-series') || '[]');
            const updated = wasFavorited ? followed.filter(x => x !== String(id)) : (followed.includes(String(id)) ? followed : [...followed, String(id)]);
            localStorage.setItem('followed-series', JSON.stringify(updated));
          } catch (e) { console.warn('[App] Handled exception:', e); }
        }
      }
    } catch (err) {
      console.warn(`Failed to toggle favorite for ${type} ${id}:`, err);
      // Full rollback on error — both state maps
      setFavorites(prev => ({ ...prev, [favKey]: wasFavorited }));
      if (wasFavorited) {
        setFavoritedVenues(prev => [...prev, entry]);
      } else {
        setFavoritedVenues(prev => prev.filter(f => f.id !== id));
      }
    }
  }, [userId, favorites, getAuthToken, requireOnline, haptic]);

  // ─── Auth-gated venue navigation ───
  const handleVenueNavigate = useCallback((url, venue) => {
    const needsAuth = url.includes('action=checkin') || url.includes('action=review');
    if (needsAuth && !userId) {
      setShowLoginPrompt(true);
      return;
    }
    if (url.includes('action=review') && venue) {
      setSelectedVenueForReview({ id: venue.id, name: venue.name });
    } else {
      router.push(url);
    }
  }, [userId, router]);

  // ─── Build panel content based on active pod ───
  const panelContent = useMemo(() => {
    if (!activePod) return null;
    const feature = POD_FEATURES[activePod];
    if (!feature) return null;

    let component = null;

    switch (activePod) {
      case 'search': {
        const doVenueSearch = () => {
          setFilters(prev => ({
            ...prev,
            // NOTE: PodVenueSearchEngine gates results on `${prefix}Searched`
            // (svSearched) — the old svHasSearched key never matched and
            // results stayed hidden after tapping Search.
            svSearched: true,
            selectedState: prev.svState || 'all',
            venueType: prev.svVenueType === 'all' ? undefined : prev.svVenueType,
            gameType: prev.svGameType === 'all' ? undefined : prev.svGameType,
            radius: prev.svRadius === 'any' ? undefined : prev.svRadius,
          }));
          const svState = filters.svState || 'all';
          const svVenueType = filters.svVenueType || 'all';
          const rawSvRadius = filters.svRadius || '100';
          const svRadius = rawSvRadius === 'any' ? 'any' : String(Math.min(parseInt(rawSvRadius) || 100, 150));
          
          const apiState = svState !== 'all' ? `&state=${svState}` : '';
          const apiVenueType = svVenueType !== 'all' ? `&venue_type=${svVenueType}` : '';
          const apiRadius = userLocation && svRadius !== 'any' ? `&radius=${svRadius}` : '';
          const apiLoc = userLocation ? `&lat=${userLocation.lat}&lng=${userLocation.lng}` : '';
          // svSort drives the client-side ordering inside PodVenueSearchEngine.
          // /api/poker/venues has no `sort` param, so sending it only fragmented
          // the CDN cache key.
          const apiGame = GAME_TYPE_API_PARAM[String(filters.svGameType || '').toLowerCase()];
          const apiGameParam = apiGame ? `&${apiGame}=true` : '';
          const apiCommanderParam = filters.svCommanderOnly ? '&commander_only=true' : '';
          const apiSortParam = ['most_tables', 'shortest_wait', 'starting_soon'].includes(filters.svSort) ? `&sort=${filters.svSort}` : '';
          const apiUrl = `/api/poker/venues?limit=200&offset=0${apiLoc}${apiRadius}${apiState}${apiVenueType}${apiGameParam}${apiCommanderParam}${apiSortParam}`;
          
          setLoading(true);
          cachedFetch(apiUrl).then(data => {
            const commercial = data?.data || data?.venues || (Array.isArray(data) ? data : []);
            const homeGroups = Array.isArray(data?.home_groups) ? data.home_groups : [];
            setPodSearchVenues(homeGroups.length > 0 ? [...commercial, ...homeGroups] : commercial);
          }).catch(err => console.warn('Search fetch failed:', err))
          .finally(() => setLoading(false));
        };

        component = (
          <PodVenueSearchEngine
            prefix="sv"
            title="Search Venues"
            subtitle="Search All Venues"
            subtitleDesc="Set Your Filters Above and Tap Search. Enable GPS for Distance-Based Results."
            showBuyIn={false}
            filters={filters} setFilters={setFilters}
            venues={podSearchVenues || venues}
            dailyTournaments={[]}
            tours={tours} series={series}
            userLocation={userLocation} gpsLoading={gpsLoading} handleGpsClick={handleGpsClick}
            loading={loading} loadMore={loadMore}
            hasMore={!podSearchVenues && hasMore}
            favorites={favorites} handleToggleFavorite={handleToggleFavorite}
            checkinCounts={checkinCounts} reviewStatsMap={reviewStatsMap}
            handleVenueNavigate={handleVenueNavigate} router={router}
            onOpenWaitlistModal={handleOpenWaitlistModal}
            triggerSearch={doVenueSearch}
            fetchError={fetchError}
            onRetry={() => fetchVenues(searchQuery)}
          />
        );
        break;
      }

      case 'homegames': {
        component = (
          <PodHomeGames
            filters={filters} setFilters={setFilters}
            venues={venues} podHomeGames={podHomeGames} setPodHomeGames={setPodHomeGames}
            userId={userId} userLocation={userLocation}
            loading={loading} setLoading={setLoading}
            favorites={favorites} handleToggleFavorite={handleToggleFavorite}
            checkinCounts={checkinCounts} reviewStatsMap={reviewStatsMap}
            handleVenueNavigate={handleVenueNavigate} router={router}
          />
        );
        break;
      }

      case 'nearme': {
        const triggerNmSearch = () => {
          setFilters(prev => ({
            ...prev,
            nmSearched: true,
            selectedState: prev.nmState || 'all',
            venueType: prev.nmVenueType === 'all' ? undefined : prev.nmVenueType,
            gameType: prev.nmGameType === 'all' ? undefined : prev.nmGameType,
            radius: prev.nmRadius === 'any' ? undefined : prev.nmRadius,
          }));
          const nmState = filters.nmState || 'all';
          const nmVenueType = filters.nmVenueType || 'all';
          const rawNmRadius = filters.nmRadius || '50';
          const nmRadius = rawNmRadius === 'any' ? 'any' : String(Math.min(parseInt(rawNmRadius) || 50, 150));

          const apiState = nmState !== 'all' ? `&state=${nmState}` : '';
          const apiVenueType = nmVenueType !== 'all' ? `&venue_type=${nmVenueType}` : '';
          const apiRadius = userLocation && nmRadius !== 'any' ? `&radius=${nmRadius}` : '';
          const apiLoc = userLocation ? `&lat=${userLocation.lat}&lng=${userLocation.lng}` : '';
          // nmSort drives client-side ordering; the endpoint has no `sort` param.
          const apiGame = GAME_TYPE_API_PARAM[String(filters.nmGameType || '').toLowerCase()];
          const apiGameParam = apiGame ? `&${apiGame}=true` : '';
          const apiCommanderParam = filters.nmCommanderOnly ? '&commander_only=true' : '';
          const apiSortParam = ['most_tables', 'shortest_wait', 'starting_soon'].includes(filters.nmSort) ? `&sort=${filters.nmSort}` : '';
          const apiUrl = `/api/poker/venues?limit=200&offset=0${apiLoc}${apiRadius}${apiState}${apiVenueType}${apiGameParam}${apiCommanderParam}${apiSortParam}`;
          
          setLoading(true);
          cachedFetch(apiUrl).then(data => applyWideVenueFetch(apiUrl, data))
            .catch(err => console.warn('Search fetch failed:', err))
            .finally(() => setLoading(false));
        };

        component = (
          <PodVenueSearchEngine
            prefix="nm"
            title="Search Poker Near Me"
            subtitle="Find Poker Anywhere"
            subtitleDesc="Enable GPS to Find Games Near You, or Set Your Search Parameters Above and Tap Search. Filter by Venue Type, Game Type, Distance, and Buy-In Range."
            showBuyIn={true}
            filters={filters} setFilters={setFilters}
            venues={venues}
            dailyTournaments={dailyTournaments}
            tours={tours} series={series}
            userLocation={userLocation} gpsLoading={gpsLoading} handleGpsClick={handleGpsClick}
            loading={loading} loadMore={loadMore}
            hasMore={hasMore}
            favorites={favorites} handleToggleFavorite={handleToggleFavorite}
            checkinCounts={checkinCounts} reviewStatsMap={reviewStatsMap}
            handleVenueNavigate={handleVenueNavigate} router={router}
            onOpenWaitlistModal={handleOpenWaitlistModal}
            triggerSearch={triggerNmSearch}
            fetchError={fetchError}
            onRetry={() => fetchVenues(searchQuery)}
          />
        );
        break;
      }

      case 'livegames':
        component = <LiveGamesFeed 
          venues={venues} 
          userLocation={userLocation} 
          favorites={favorites} 
          handleToggleFavorite={handleToggleFavorite} 
          checkinCounts={checkinCounts} 
          router={router} 
          setSelectedVenueForReview={setSelectedVenueForReview}
          user={user}
        />;
        break;

      case 'mapview': {
        const mapStateFilter = filters.mapState || 'all';
        // ═══ MERGE TOUR STOPS INTO MAP — Convert tours to venue-like objects ═══
        const tourMapPins = (tours || []).reduce((acc, tour) => {
          // Direct tour coordinates
          if (tour.latitude && tour.longitude) {
            acc.push({
              id: 'tour-' + (tour.id || tour.tour_code),
              name: tour.name || tour.tour_name || tour.tour_code,
              venue_type: 'tour_stop',
              tour_code: tour.tour_code,
              tour_name: tour.name || tour.tour_name,
              logo_url: tour.logo_url,
              latitude: tour.latitude,
              longitude: tour.longitude,
              city: tour.city || '',
              state: tour.state || '',
              is_running: tour.is_running,
            });
          }
          // Upcoming series/stops with city coords
          const allStops = [
            ...(tour.upcoming_series || []),
            ...(tour.stops_2026 || []),
            ...(tour.series_2026 || []),
          ];
          allStops.forEach((stop, idx) => {
            if (stop.latitude && stop.longitude) {
              acc.push({
                id: 'tour-stop-' + (tour.id || tour.tour_code) + '-' + idx,
                name: stop.name || stop.venue || tour.name || tour.tour_code,
                venue_type: 'tour_stop',
                tour_code: tour.tour_code,
                tour_name: tour.name || tour.tour_name,
                logo_url: tour.logo_url,
                latitude: stop.latitude,
                longitude: stop.longitude,
                city: stop.city || '',
                state: stop.state || '',
                stop_name: stop.name || stop.venue,
                dates: stop.dates || '',
                is_running: stop.is_running,
              });
            }
          });
          return acc;
        }, []);
        const allMapItems = [...venues, ...tourMapPins];
        const mapVenues = mapStateFilter !== 'all'
          ? allMapItems.filter(v => v.state === mapStateFilter)
          : allMapItems;
        component = (
          <div>
            <div style={{ display: 'flex', gap: 10, marginBottom: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                className="pnm-lobby-map-state-select"
                aria-label="Filter Map By State"
                value={mapStateFilter}
                onChange={(e) => setFilters(prev => ({ ...prev, mapState: e.target.value }))}
                style={{ background: 'rgba(134,218,255,0.08)', border: '1px solid rgba(148,163,184,0.15)', borderRadius: 8, padding: '6px 12px', color: '#e0e8f0', fontSize: 12, fontFamily: 'inherit', cursor: 'pointer', outline: 'none', minWidth: 100, minHeight: 44, boxSizing: 'border-box' }}>
                <option value="all" style={{ background: '#0d1a2a' }}>All States</option>
                {['AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY','DC'].map(st => (
                  <option key={st} value={st} style={{ background: '#0d1a2a' }}>{st}</option>
                ))}
              </select>
              <span style={{ fontSize: 12, color: 'rgba(200,214,229,0.4)', marginLeft: 'auto' }}>
                <span style={{ color: '#86daff', fontWeight: 700 }}>{mapVenues.filter(v => v.latitude && v.longitude).length}</span> Venues On Map
              </span>
            </div>
            <VenueMapPanel
              venues={mapVenues}
              userLocation={userLocation}
              radiusMiles={filters.nmRadius}
              enableViewportSearch
              viewportState={mapStateFilter === 'all' ? '' : mapStateFilter}
            />
          </div>
        );
        break;
      }

      case 'tours': {
        component = (
          <PodTours
            filters={filters} setFilters={setFilters}
            tours={tours} toursLoaded={toursLoaded}
            favorites={favorites} handleToggleFavorite={handleToggleFavorite}
            router={router}
          />
        );
        break;
      }

      case 'series': {
        component = (
          <PodSeries
            filters={filters} setFilters={setFilters}
            series={series} seriesLoaded={seriesLoaded}
            favorites={favorites} handleToggleFavorite={handleToggleFavorite}
            router={router}
          />
        );
        break;
      }

      case 'daily':
        if (loading && dailyTournaments.length === 0) {
          component = (
            <div style={{ display: 'grid', gap: 10 }}>
              {[1,2,3,4,5].map(n => (
                <div key={n} style={{
                  height: 80, borderRadius: 12,
                  background: 'linear-gradient(90deg, rgba(30,40,55,0.5) 25%, rgba(50,60,80,0.5) 50%, rgba(30,40,55,0.5) 75%)',
                  backgroundSize: '200% 100%', animation: 'pnm-shimmer 1.5s ease-in-out infinite',
                  border: '1px solid rgba(148,163,184,0.08)',
                }} />
              ))}
              <div style={{ textAlign: 'center', padding: 12, color: 'rgba(200,214,229,0.4)', fontSize: 13 }}>
                Loading Daily Tournaments...
              </div>
            </div>
          );
        } else {
          component = <DailyTournamentsPanel tournaments={dailyTournaments} onDayChange={fetchDaily} openVenueModal={(url) => router.push(url)} />;
        }
        break;

      case 'calendar':
        component = (
          <SeasonalCalendar
            series={series}
            tours={tours}
            onEventClick={(ev) => {
              if (!ev) return;
              if (ev.eventType === 'tour_stop' && ev.tour_code) {
                router.push(`/hub/tours/${encodeURIComponent(ev.tour_code)}`);
              } else if (ev.id) {
                router.push(`/hub/series/${encodeURIComponent(ev.id)}`);
              } else if (ev.tour_code) {
                router.push(`/hub/tours/${encodeURIComponent(ev.tour_code)}`);
              }
            }}
          />
        );
        break;

      case 'roadtrip':
        component = (
          <div>
            {/* [WIRING FIX] dailyTournaments/series were omitted, so
                RoadTripPlanner defaulted both to [] and its "Tournaments" and
                "Series" route sections were permanently empty. */}
            <RoadTripPlanner
              venues={venues}
              userLocation={userLocation}
              dailyTournaments={dailyTournaments}
              series={series}
              locationCity={locationCity}
              locationState={locationState}
            />
            {/* Trip Cost Calculator — accessible from Trip Planner */}
            <div style={{ marginTop: 20, padding: '16px 0', borderTop: '1px solid rgba(134,218,255,0.1)' }}>
              <button
                onClick={() => { setActivePod('tripcost'); playPanelOpenSound(); }}
                style={{
                  width: '100%', padding: '12px 20px', borderRadius: 12,
                  border: '1px solid rgba(134,218,255,0.3)',
                  background: 'linear-gradient(135deg, rgba(134,218,255,0.08), rgba(134,218,255,0.03))',
                  color: '#86daff', fontSize: 14, fontWeight: 700,
                  cursor: 'pointer', fontFamily: 'inherit',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  transition: 'all 0.2s',
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/>
                </svg>
                Estimate Trip Costs
              </button>
            </div>
          </div>
        );
        break;

      case 'favorites': {
        // Merge: show full venue data if in current search, fallback to favorites data.
        // Favorite keys are namespaced ('venue-123', 'series-45', 'tour-7').
        //
        // [AUDIT] This used to strip the prefix off EVERY key and look the bare id
        // up in `venues` / `favoritedVenues` (both poker_venues-shaped). A saved
        // series or followed tour could never match, so .filter(Boolean) silently
        // dropped it while savedCount still counted it — a user following three
        // series and saving one venue saw "Saved: 4" over a single card, and a
        // user with only series saw the "No Saved Venues Yet" empty state.
        // Series/tour saves are now rendered in their own section.
        const savedKeys = Object.keys(favorites || {}).filter(k => favorites[k]);
        const favVenues = savedKeys
          .filter(k => k.startsWith('venue-'))
          .map(favKey => {
            const rawId = favKey.slice('venue-'.length);
            const fromSearch = venues.find(v => String(v.id) === rawId);
            if (fromSearch) return fromSearch;
            return favoritedVenues.find(f => String(f.id) === rawId);
          }).filter(Boolean);

        // Saved series / followed tours, resolved against the lists already in
        // state. Unresolved ids still render (with a generic label) so the panel
        // can never disagree with the Saved badge.
        const favFollows = savedKeys
          .filter(k => k.startsWith('series-') || k.startsWith('tour-'))
          .map(favKey => {
            const isSeries = favKey.startsWith('series-');
            const rawId = favKey.slice(isSeries ? 'series-'.length : 'tour-'.length);
            const match = isSeries
              ? (series || []).find(x => String(x.id) === rawId)
              : (tours || []).find(x => String(x.id) === rawId || String(x.tour_code) === rawId);
            return {
              key: favKey,
              type: isSeries ? 'series' : 'tour',
              id: rawId,
              name: match?.name || match?.series_name || match?.tour_name || (isSeries ? 'Saved Series' : 'Saved Tour'),
              subtitle: [match?.city, match?.state].filter(Boolean).join(', '),
              href: isSeries
                ? `/hub/series/${encodeURIComponent(rawId)}`
                : `/hub/tours/${encodeURIComponent(match?.tour_code || rawId)}`,
            };
          });

        component = (
          <div style={{ display: 'grid', gap: 12 }}>
            {favVenues.map(v => (
              <VenueCard
                key={v.id}
                venue={v}
                isFavorited={true}
                onFavorite={(e) => { e?.stopPropagation(); handleToggleFavorite(v.id, v); }}
                onNavigate={(url) => handleVenueNavigate(url, v)}
                onOpenWaitlistModal={handleOpenWaitlistModal}
                userLocation={userLocation}
                checkinCount={checkinCounts[String(v.id)] || 0}
                reviewStats={reviewStatsMap[String(v.id)]}
              />
            ))}
            {favFollows.length > 0 && (
              <div style={{ display: 'grid', gap: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', color: 'rgba(200,214,229,0.45)' }}>
                  Saved Series &amp; Tours
                </div>
                {favFollows.map(f => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => router.push(f.href)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left',
                      padding: '10px 14px', borderRadius: 0, cursor: 'pointer', fontFamily: 'inherit',
                      border: '1px solid rgba(56,189,248,0.28)',
                      background: 'linear-gradient(135deg, rgba(13,31,51,0.9), rgba(7,19,33,0.95))',
                      color: '#e0e8f0',
                    }}
                  >
                    <span style={{
                      flexShrink: 0, padding: '2px 8px', borderRadius: 0, fontSize: 12, fontWeight: 800,
                      letterSpacing: '0.06em',
                      background: f.type === 'series' ? 'rgba(159,211,255,0.15)' : 'rgba(159,216,255,0.15)',
                      color: f.type === 'series' ? '#9fd3ff' : '#9fd8ff',
                    }}>{f.type}</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 14, fontWeight: 700 }}>{f.name}</span>
                      {f.subtitle && <span style={{ display: 'block', fontSize: 12, color: 'rgba(200,214,229,0.45)' }}>{f.subtitle}</span>}
                    </span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(200,214,229,0.4)" strokeWidth="2" style={{ flexShrink: 0 }}>
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </button>
                ))}
              </div>
            )}
            {favVenues.length === 0 && favFollows.length === 0 && (
              <div style={{ textAlign: 'center', padding: 40, color: 'rgba(200,214,229,0.4)' }}>
                <p style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>Nothing Saved Yet</p>
                <p style={{ fontSize: 13 }}>Tap The Heart On Any Venue, Series Or Tour To Save It Here.</p>
              </div>
            )}
            {favVenues.length >= 2 && (
              <button
                onClick={() => {
                  const ids = favVenues.map((v) => String(v.id)).filter((vid) => /^\d+$/.test(vid)).slice(0, 4);
                  if (ids.length >= 2) {
                    router.push(`/hub/poker-near-me/compare?venues=${encodeURIComponent(ids.join(','))}`);
                  } else {
                    setActivePod('compare');
                  }
                }}
                style={{
                  width: '100%', padding: '10px 16px', borderRadius: 10, marginTop: 12,
                  border: '1px solid rgba(134,218,255,0.25)',
                  background: 'linear-gradient(135deg, rgba(134,218,255,0.06), rgba(134,218,255,0.02))',
                  color: '#86daff', fontSize: 13, fontWeight: 700,
                  cursor: 'pointer', fontFamily: 'inherit',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  transition: 'all 0.2s',
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>
                </svg>
                Compare Venues
              </button>
            )}
          </div>
        );
        break;
      }

      case 'social':
        component = <SocialLayer userId={userId} venues={venues} userLocation={userLocation} />;
        break;

      case 'alerts':
        component = <TournamentAlerts dailyTournaments={dailyTournaments} venues={venues} userId={userId} userLocation={userLocation} />;
        break;

      case 'tripcost':
        component = (
          <div>
            <TripCostCalculator venues={venues} userLocation={userLocation} />
            <div style={{ marginTop: 16, textAlign: 'center' }}>
              <button
                onClick={() => { setActivePod('roadtrip'); }}
                style={{
                  background: 'none', border: '1px solid rgba(148,163,184,0.15)',
                  borderRadius: 8, padding: '8px 20px', color: '#86daff',
                  fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                  transition: 'all 0.2s',
                }}
              >
                Back To Trip Planner
              </button>
            </div>
          </div>
        );
        break;

      case 'compare': {
        const rawCompare = Array.isArray(router.query.compareIds) ? router.query.compareIds[0] : router.query.compareIds;
        const initialCompareIds = rawCompare ? String(rawCompare).split(',').map((s) => s.trim()).filter(Boolean).slice(0, 3) : [];
        component = <VenueCompare venues={venues} userLocation={userLocation} initialSelectedIds={initialCompareIds} />;
        break;
      }

      case 'scraperhealth':
        component = <ScraperHealthDashboard />;
        break;

      case 'peakheatmap':
        component = <PeakActivityHeatmap />;
        break;

      case 'gametrends':
        component = <GameTrendsDashboard />;
        break;

      case 'gamealerts':
        component = <VenueGameAlerts userId={userId} venues={venues} />;
        break;

      default:
        component = (
          <div style={{ textAlign: 'center', padding: 40, color: 'rgba(200,214,229,0.4)' }}>
            <p style={{ fontSize: 16, fontWeight: 600 }}>{feature.title}</p>
            <p style={{ fontSize: 13, marginTop: 8 }}>This Module Is Being Wired Up.</p>
          </div>
        );
    }

    return { title: feature.title, component };
    // [AUDIT] podSearchVenues, podHomeGames, reviewStatsMap, gpsLoading,
    // handleGpsClick, locationCity/State, user and handleVenueNavigate are all
    // read inside this switch but were missing from the dep list. The
    // reviewStatsMap omission was user-visible: the batch star-rating fetch is
    // triggered by a `venues` change and resolves afterwards, so setReviewStatsMap
    // landed when no listed dep had changed and the open panel kept rendering
    // VenueCards with reviewStats={undefined} until an unrelated state change
    // forced a recompute. podSearchVenues/podHomeGames only worked by accident
    // because their fetches also toggle `loading`.
  }, [activePod, venues, tours, series, dailyTournaments, favorites, loading, userLocation, userId, router, handleToggleFavorite, sortBy, filters, hasMore, page, fetchDaily, loadMore, favoritedVenues, fetchError, fetchVenues, searchQuery, toursLoaded, seriesLoaded, checkinCounts, podSearchVenues, podHomeGames, reviewStatsMap, gpsLoading, handleGpsClick, handleVenueNavigate, locationCity, locationState, user, setPodHomeGames, applyWideVenueFetch]);

  // Keep the share-sheet title current without adding panelContent to the
  // (deliberately empty) handleShareClick dep list.
  panelTitleRef.current = panelContent?.title || '';

  // ─── Live stats bar data ───
  // [AUDIT] This memo used to also emit venueCount, totalVenueCount,
  // liveDataMode, tourCount, seriesCount, calendarCount, alertCount, savedCount,
  // homeGameCount, mappableCount and lastFetchTime — plus the tours/series/
  // venues/favorites array scans that produced them — on every change to any of
  // nine dependencies. Its ONLY consumer is <LobbyOverlay liveData=...>, which
  // reads liveGameCount, liveGameLabel and dailyCount; the twelve hotspots
  // render no badges and the one component that wanted the richer shape
  // (RadarDisc) is not mounted on this page. The unread fields and their scans
  // are removed rather than recomputed and discarded.
  const liveData = useMemo(() => {
    const today = new Date();
    const todayDay = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][today.getDay()];
    // Compare calendar dates as local YYYY-MM-DD strings. Date-only strings
    // ('2026-07-25') parse as UTC midnight, so `new Date(str) >= now` wrongly
    // excludes events happening today for any user west of UTC.
    const toLocalDateStr = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const todayDateStr = toLocalDateStr(today);

    // Today's tournaments — match by day_of_week OR by actual event date
    // Use local date (not UTC) — matches todayDay which uses local getDay()
    const todaysTournaments = dailyTournaments.filter(t => {
      // Match by day_of_week name (e.g., "Monday") or "Daily"
      const day = t.day_of_week || t.day;
      if (day && day.toLowerCase() === todayDay.toLowerCase()) return true;
      if (day && day.toLowerCase() === 'daily') return true;
      // Tour/charity events store date strings in day_of_week (e.g., "2026-04-03")
      if (day && day.startsWith(todayDateStr)) return true;
      // Fallback: check dedicated event_date or date field (NOT start_time — that's a time string)
      const eventDate = t.event_date || t.date;
      if (eventDate && String(eventDate).startsWith(todayDateStr)) return true;
      return false;
    });

    // Only a live, mixed or estimated feed publishes a table count. Catalog-only
    // and no-data feeds, and a feed that never answered, are Unknown, not 0;
    // null (nothing received yet) prints as Loading.
    const tablesPublished = liveDataMode === 'live' || liveDataMode === 'mixed' || liveDataMode === 'estimated';
    return {
      liveGameCount: tablesPublished
        ? liveGameCount
        : (liveDataMode == null && platformCountsStatus === 'loading' ? null : 'Unknown'),
      // /api/poker/live-tables publishes data_mode ('live' | 'mixed' | 'estimated'
      // | 'catalog' | 'none'). The lobby used to render the number under a hardcoded "Live
      // Tables" label even when the value was a MODEL output. Label it honestly:
      // modelled is Estimated, observed plus modelled is Live + Estimated.
      liveGameLabel: liveDataMode === 'estimated'
        ? 'Estimated Tables'
        : liveDataMode === 'mixed'
          ? 'Live + Estimated Tables'
          : liveDataMode === 'live'
            ? 'Live Tables'
            : 'Live Count',
      liveGameObserved: liveDataMode === 'live',
      // Daily Grind: today's tournaments — authoritative count from API
      // (includes venue daily tournaments + charity events + tour series events)
      dailyCount: dailyCountStatus === 'ready'
        ? (todaysTournamentCount || todaysTournaments.length)
        : (dailyCountStatus === 'error' ? 'Unknown' : null),
    };
  }, [dailyTournaments, liveGameCount, liveDataMode, todaysTournamentCount, platformCountsStatus, dailyCountStatus]);

  // Overlays this page owns: the phone back gesture closes them first
  // (useModalHistory), a tap that merely ENDED on the scrim does not
  // (useScrimDismiss), and pull-to-refresh stands down while any is open.
  const closePanel = useCallback(() => handlePanelClose(), [handlePanelClose]);
  useModalHistory(showPanel && !!panelContent, closePanel);
  const closeLoginPrompt = useCallback(() => setShowLoginPrompt(false), []);
  useModalHistory(showLoginPrompt, closeLoginPrompt);
  const closeEnablePopup = useCallback(() => setShowEnablePopup(false), []);
  useModalHistory(showEnablePopup, closeEnablePopup);
  const closeManualLocation = useCallback(() => setShowManualLocation(false), []);
  useModalHistory(showManualLocation, closeManualLocation);
  const anySheetOpen =
    (showPanel && !!panelContent) || showLoginPrompt || showEnablePopup ||
    showManualLocation || showGlobalSearch || !!selectedVenueForReview || menuOpen;

  // Global "/" shortcut opens search from anywhere on the Lobby when no sheet or field is active
  useEffect(() => {
    if (typeof document === 'undefined' || anySheetOpen) return undefined;
    const onSlash = (e) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const tag = String(e.target?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      e.preventDefault();
      setShowGlobalSearch(true);
    };
    document.addEventListener('keydown', onSlash);
    return () => document.removeEventListener('keydown', onSlash);
  }, [anySheetOpen]);

  return (
    <>
      <SEOHead
        title="Poker Near Me: Live Poker Rooms And Casinos"
        description="Discover Live Poker Rooms, Casinos, And Card Rooms Near You. Real-Time Game Info, Tournament Schedules, And Interactive Maps."
        canonical="/hub/poker-near-me/lobby"
        jsonLd={LOBBY_JSON_LD}
      />

      <a className="pnm-lobby-skip" href="#pnm-lobby-main">Skip To Poker Near Me Choices</a>

      <HubPageShell
        className="pnm"
        maxWidth={1080}
        header={
          <UniversalHeader
            pageDepth={2}
            onBackClick={() => {
              if (typeof window !== 'undefined') {
                const referrer = document.referrer || '';
                let safeBack = false;
                try {
                  if (referrer) {
                    const refUrl = new URL(referrer);
                    if (refUrl.hostname === window.location.hostname) safeBack = true;
                  }
                } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }

                if (safeBack) {
                  router.back();
                } else {
                  router.push('/hub');
                }
              }
            }}
            onMenuClick={() => setMenuOpen(true)}
          />
        }
        onMenuClick={() => setMenuOpen(true)}
      >
      <PokerNearMeFamilyNav />
      <div className="smarterdesign pnm-sd-top">
        <PnmImageHeader route="lobby" />
      </div>
      <div className="pnm-lobby-page" data-pnm-realism="machined-v2">
        {/* ═══ SERVER-RENDERED CRAWLABLE LAYER ═══
            LobbyCanvas and LobbyOverlay are both ssr:false, so without this
            block the delivered HTML has no h1 and none of the twelve internal
            links out of the lobby. The heading stays available to assistive
            tech; the link list is aria-hidden and not tab-focusable because it
            duplicates the hotspot grid the overlay renders once hydrated. */}
        <div className="pnm-lobby-seo">
          <p>Find Live Poker Rooms, Casinos, Card Rooms, Home Games And Tournaments Near You.</p>
          <nav aria-hidden="true" aria-label="Poker Near Me sections">
            <ul>
              {LOBBY_DESTINATIONS.map(d => (
                <li key={d.href}><a href={d.href} tabIndex={-1}>{d.label}</a></li>
              ))}
            </ul>
          </nav>
        </div>

        {/* Hamburger menu */}
        <HamburgerMenu
          isOpen={menuOpen}
          onClose={() => setMenuOpen(false)}
          direction="left"
          theme="dark"
          user={null}
          showProfile={false}
          menuItems={menuConfig.menuItems}
          bottomLinks={menuConfig.bottomLinks}
        />

        <PullToRefresh onRefresh={handleRefreshAll} disabled={anySheetOpen}>
        <section id="pnm-lobby-main" className="pnm-lobby-stage" aria-label="Poker Near Me discovery lobby">
          {preferenceError && <p role="alert" className="pnm-section__hint">{preferenceError}</p>}
          <PreferenceRecovery userId={userId} />
          {/* Layer 1 — Background */}


          {/* Layer 2 — UI Overlay */}
          <LobbyOverlay
            onPodSelect={handlePodClick}
            center={userLocation}
            tournaments={dailyTournaments}
            rooms={venues}
            status={dailyCountStatus}
            radius={nearbyRadius}
            onRadiusChange={radius => {
              setFilters(prev => ({ ...prev, radius, nmRadius: String(radius) }));
              try {
                const key = 'poker-near-me-search-filters';
                const saved = parseSanitizedPersistedFilters(localStorage.getItem(key) || '{}', {});
                localStorage.setItem(key, JSON.stringify({...saved, radius}));
              } catch (error) { console.warn('Radius unavailable',error.message); }
              filtersRef.current = {...filtersRef.current, radius};
              fetchVenues();
            }}
            searchQuery={searchQuery}
            liveData={liveData}
            gpsActive={gpsActive}
            gpsLoading={gpsLoading}
            onGpsClick={handleGpsClick}
            gpsError={gpsError}
            locationCity={locationCity}
            locationState={locationState}
            onManualLocation={openManualLocation}
            onShowEnablePopup={openEnableLocation}
            savedLocation={preferences?.lastLocation}
            savedLocationCity={preferences?.lastLocationCity}
            savedLocationState={preferences?.lastLocationState}
            onUseSavedLocation={() => {
              const saved = preferences?.lastLocation;
              if (saved?.lat && saved?.lng) {
                setUserLocation(saved);
                setGpsActive(true);
                setSortBy('distance');
                persistSharedGpsLocation(saved);
                showLocationSuccessToast({
                  city: preferences?.lastLocationCity || '',
                  state: preferences?.lastLocationState || '',
                });
                const usedRadius = filters.radius || 50;
                const gpsUrl = `/api/poker/venues?limit=200&offset=0&lat=${saved.lat}&lng=${saved.lng}&radius=${usedRadius}`;
                cachedFetch(gpsUrl).then(data => applyWideVenueFetch(gpsUrl, data))
                  .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
              }
            }}
            // The public directory total from /api/poker/platform-counts. The
            // loaded page length is not that total, so it is never shown as one.
            venueCount={totalVenueCount > 0 ? totalVenueCount : (platformCountsStatus === 'loading' ? null : 'Unknown')}
            onSearchBarClick={() => setShowGlobalSearch(true)}
          />
        </section>
        </PullToRefresh>


        {/* Layer 3 — Feature Panel (page level to escape overlay z-index stacking context) */}
        {showPanel && panelContent && (
          <>
            {/* Full-screen panel overlay */}
            <div
              className="lobby-panel-page smarterdesign pnm-sd-panel-page"
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="pnm-panel-title"
              style={{
                // The panel is an aria-modal dialog and must sit above the
                // fixed global header (z-index 10050). At 51 its Back/Close
                // controls rendered underneath the header and could not be
                // clicked, particularly at desktop widths.
                position: 'fixed', inset: 0, zIndex: 10100,
                background: 'var(--sd-ink, #040d18)',
                display: 'flex', flexDirection: 'column', overflow: 'hidden',
                animation: 'lobby-panelSlideUp 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94) forwards',
              }}
            >
              {/* Header. Full-screen layer: the top chrome sits below the status
                  bar (mobile phase 0b) and both controls are 44px. */}
              <div className="pnm-sd-panel-bar">
                <button
                  ref={panelBackBtnRef}
                  type="button"
                  onClick={handlePanelClose}
                  aria-label="Back To Poker Near Me"
                  className="sd-button pnm-sd-panel-bar__back"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                  Back
                </button>
                <h2 className="pnm-sd-panel-bar__title" id="pnm-panel-title">{panelContent.title}</h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {/* Share deep link button */}
                  {/* [AUDIT] The clipboard fallback used to do
                      btn.textContent = 'Copied!' then btn.textContent = '',
                      which replaced React's <svg> child with a text node and then
                      emptied it — the share button stayed permanently blank for the
                      rest of the session because React never knew. The label is now
                      state-driven, writeText has a .catch(), and the timeout is
                      cleared on unmount. */}
                  <button
                    type="button"
                    onClick={handleShareClick}
                    id="pnm-share-btn"
                    className="sp-icon-btn"
                    aria-label="Share Link"
                    title="Copy Shareable Link"
                    style={{ '--sp-btn-size': '44px',
                      background: 'none', border: 'none',
                      color: shareCopied ? '#3fb950' : '#bdd0e2',
                      cursor: 'pointer', padding: 0, borderRadius: 8,
                      transition: 'color 0.2s', fontSize: 12, fontWeight: 700,
                      fontFamily: 'inherit',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      minWidth: 44, minHeight: 44, width: 44, height: 44,
                      touchAction: 'manipulation',
                    }}
                  >
                    {shareCopied ? (
                      <span>Copied</span>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
                        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
                      </svg>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handlePanelClose}
                    className="sp-icon-btn"
                    aria-label="Close Panel"
                    style={{ '--sp-btn-size': '44px',
                      background: 'none', border: 'none',
                      color: '#bdd0e2',
                      cursor: 'pointer', padding: 0, borderRadius: 8,
                      minWidth: 44, minHeight: 44, width: 44, height: 44,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      touchAction: 'manipulation',
                    }}
                  >
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>
              </div>
              {/* Quick Pod Navigation — switch between pods without closing.
                  Mobile phase 3: a wrapping row (it used to be a hidden-scrollbar
                  rail, so on a phone the last five pods were only reachable by
                  sliding). */}
              <div className="sd-tabs pnm-sd-panel-tabs" role="group" aria-label="Switch Poker Near Me Section">
                {[
                  { id: 'nearme', icon: 'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z', label: 'Near Me' },
                  { id: 'search', icon: 'M10.5 18a7.5 7.5 0 100-15 7.5 7.5 0 000 15zM21 21l-5.2-5.2', label: 'Search' },
                  { id: 'homegames', icon: 'M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z', label: 'Home' },
                  { id: 'daily', icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z', label: 'Daily' },
                  { id: 'livegames', icon: 'M13 10V3L4 14h7v7l9-11h-7z', label: 'Live' },
                  { id: 'mapview', icon: 'M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7', label: 'Map' },
                  { id: 'tours', icon: 'M3 21l1.65-3.8a9 9 0 1112.7 0L21 21', label: 'Tours' },
                  { id: 'calendar', icon: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z', label: 'Calendar' },
                  { id: 'series', icon: 'M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z', label: 'Series' },
                  { id: 'favorites', icon: 'M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z', label: 'Saved' },
                  { id: 'alerts', icon: 'M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 01-3.46 0', label: 'Alerts' },
                ].map(p => (
                  <button key={p.id} type="button" onClick={() => { haptic('light'); setActivePod(p.id); playClickSound(); }}
                    aria-current={activePod === p.id ? 'true' : undefined}
                    aria-pressed={activePod === p.id}>
                    <svg width="14" height="14" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d={p.icon}/></svg>
                    {p.label}
                  </button>
                ))}
              </div>
              {/* Travel Mode & Saved Home Market Bar (location-aware discovery pods only) */}
              {(activePod === 'nearme' || activePod === 'search' || activePod === 'livegames') && (
                <HomeMarketBar
                  currentLocation={userLocation}
                  currentCity={locationCity}
                  currentState={locationState}
                  onSelectMarket={(preset) => {
                    if (!preset || !Number.isFinite(Number(preset.lat)) || !Number.isFinite(Number(preset.lng))) return;
                    const loc = { lat: Number(preset.lat), lng: Number(preset.lng) };
                    const rad = preset.radius || 50;
                    setPodSearchVenues(null);
                    setUserLocation(loc);
                    setGpsActive(true);
                    setSortBy('distance');
                    setLocationCity(preset.city || '');
                    setLocationState(preset.state || '');
                    setFilters((prev) => ({
                      ...prev,
                      svState: 'all',
                      nmState: 'all',
                      svSearched: true,
                      nmSearched: true,
                      nmRadius: String(rad),
                    }));
                    persistSharedGpsLocation(loc);
                    try {
                      if (preset.city) localStorage.setItem('pnm_last_city', preset.city);
                      if (preset.state) localStorage.setItem('pnm_last_state', preset.state);
                    } catch { /* non-fatal */ }
                    showLocationSuccessToast({ city: preset.city || preset.label || '', state: preset.state || '' });
                    const hubUrl = `/api/poker/venues?limit=200&offset=0&lat=${loc.lat}&lng=${loc.lng}&radius=${rad}`;
                    cachedFetch(hubUrl).then(data => applyWideVenueFetch(hubUrl, data))
                      .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
                  }}
                />
              )}
              {/* GPS Intel Banner — contextual stats when GPS active */}
              {userLocation && (activePod === 'nearme' || activePod === 'search' || activePod === 'livegames' || activePod === 'daily') && (
                <div className="pnm-sd-panel-intel">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#86daff" strokeWidth="2" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>
                    <span className="pnm-sd-panel-intel__value">{venues.filter(v => v.distance_mi != null && v.distance_mi <= 50).length}</span> Venues Nearby
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#86daff" strokeWidth="2" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 010-5C7 4 7 7 7 7"/><path d="M18 9h1.5a2.5 2.5 0 000-5C17 4 17 7 17 7"/></svg>
                    <span className="pnm-sd-panel-intel__value">{dailyTournaments.length.toLocaleString()}</span> Tournaments
                  </span>
                  {locationCity && (
                    <span className="pnm-sd-panel-intel__place">
                      {locationCity}{locationState ? `, ${locationState}` : ''}
                    </span>
                  )}
                </div>
              )}
              {/* Content — full remaining height with error recovery */}
              <div id="pnm-panel-scroll" style={{ flex: 1, overflowY: 'auto', padding: '16px 20px 90px', WebkitOverflowScrolling: 'touch', position: 'relative' }}>
                <PodErrorBoundary podName={panelContent?.title || activePod} onReset={() => setActivePod(null)}>
                  {panelContent.component}
                </PodErrorBoundary>
                {/* Scroll-to-Top FAB */}
                <button
                  id="pnm-scroll-top"
                  type="button"
                  className="sp-icon-btn"
                  onClick={() => { document.getElementById('pnm-panel-scroll')?.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  style={{ '--sp-btn-size': '44px',
                    position: 'sticky', bottom: 20, left: '50%', transform: 'translateX(-50%)',
                    width: 44, height: 44, borderRadius: '50%', cursor: 'pointer',
                    background: 'var(--sd-control, #0e2236)',
                    border: '2px solid #6f8ea9',
                    color: '#f2f7ff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.3)',
                    transition: 'all 0.2s', zIndex: 5,
                  }}
                  aria-label="Scroll To Top"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="18 15 12 9 6 15"/>
                  </svg>
                </button>
              </div>
            </div>
          </>
        )}

        {/* Login Prompt Modal — auth gate for Check In / Review */}
                    {showLoginPrompt && (
                <LoginPromptModal
                    showLoginPrompt={showLoginPrompt}
                    setShowLoginPrompt={setShowLoginPrompt}
                />
            )}

        {/* Venue Reviews Modal — VenueReviews renders its own overlay + panel.
            Must receive isOpen/venueName/userName/authToken or it returns null
            (empty modal) and review POSTs 401 with an undefined bearer token.
            [AUDIT] authToken used to be `user?.access_token`. `user` comes from
            useAvatar() and is a Supabase User object — the access token lives on
            the SESSION, not the user — so it was always undefined and every
            review POST sent the literal string "Bearer undefined". It now comes
            from getAuthToken() (getFreshAccessToken) via reviewAuthToken state.
            userName likewise read a non-existent top-level display_name and fell
            through to the raw email, which reviews.js persists as the public
            reviewer_name — a PII leak. Read user_metadata instead. */}
        {selectedVenueForReview && (
          <VenueReviews
            venueId={selectedVenueForReview.id}
            venueName={selectedVenueForReview.name}
            userId={userId}
            userName={reviewerDisplayName}
            authToken={reviewAuthToken}
            isOpen={!!selectedVenueForReview}
            onClose={() => setSelectedVenueForReview(null)}
          />
        )}

      </div>

        {/* ═══ GPS LOCATION SUCCESS TOAST ═══ */}
        {/* Printed on the painted result panel with the painted location holder:
            no glass card, glow or vector glyphs. Announced as a status. */}
        {locationToast && (
          <PokerNearMePanelShell
            as="div"
            role="status"
            className="pnm-lobby-toast pnm-lobby-toast--location"
            bodyClassName="pnm-lobby-toast__body"
          >
            <PokerNearMeConsoleIcon name="location" className="pnm-lobby-toast__icon" />
            <div className="pnm-lobby-toast__copy">
              <div className="pnm-lobby-toast__label pnc-ink--green">Location Found</div>
              <div className="pnm-lobby-toast__value">
                {locationToast.city}{locationToast.state ? `, ${locationToast.state}` : ''}
              </div>
            </div>
          </PokerNearMePanelShell>
        )}

        {/* ═══ GEOFENCE STATUS NOTICE ═══
             [AUDIT] geofenceStatus was written in three places and read nowhere:
             a user who denied notification permission got no feedback at all, and
             the Geofence Alerts toggle stayed on while never firing. */}
        {preferences?.geofenceAlerts && (geofenceStatus === 'denied' || geofenceStatus === 'error') && (
          <PokerNearMePanelShell
            as="div"
            role="status"
            className="pnm-lobby-toast pnm-lobby-toast--geofence"
            bodyClassName="pnm-lobby-toast__body"
          >
            <PokerNearMeConsoleIcon name="alert" className="pnm-lobby-toast__icon" />
            <span className="pnm-lobby-toast__text">
              {geofenceStatus === 'denied'
                ? 'Geofence Alerts Are On, But Notifications Are Blocked For This Site. Enable Notifications In Your Browser Settings To Get Venue Proximity Alerts.'
                : 'Geofence Alerts Could Not Start On This Device.'}
            </span>
            <button
              type="button"
              className="sp-icon-btn pnm-lobby-toast__close"
              onClick={() => setGeofenceStatus(null)}
              aria-label="Dismiss geofence notice"
              style={{ '--sp-btn-size': '44px' }}
            ><PokerNearMeConsoleIcon name="close" /></button>
          </PokerNearMePanelShell>
        )}

        {/* ═══ SMART ENABLE LOCATION POPUP ═══ */}
                    {showEnablePopup && (
                <LocationEnablePopup
                    showEnablePopup={showEnablePopup}
                    setShowEnablePopup={setShowEnablePopup}
                    handleGpsClick={handleGpsClick}
                    deviceType={deviceType}
                    setShowManualLocation={setShowManualLocation}
                    dismissLocationPrompt={dismissLocationPrompt}
                />
            )}

        {/* ═══ MANUAL LOCATION SETTER MODAL ═══ */}
                    {showManualLocation && (
                <ManualLocationModal
                    showManualLocation={showManualLocation}
                    setShowManualLocation={setShowManualLocation}
                    manualCity={manualCity}
                    setManualCity={setManualCity}
                    manualState={manualState}
                    setManualState={setManualState}
                    handleManualLocationSet={handleManualLocationSet}
                    manualGeocoding={manualGeocoding}
                    gpsLoading={gpsLoading}
                    gpsError={gpsError}
                    handleGpsClick={handleGpsClick}
                    dismissLocationPrompt={dismissLocationPrompt}
                />
            )}

      {/* ═══ GLOBAL SEARCH OVERLAY ═══
           Full-screen Google-style search: city, state, venue, tour, series, tournament.
           Location = null. Fuzzy match across all content types. */}
      <GlobalSearchOverlay
        rooms={venues}
        center={userLocation}
        radius={nearbyRadius}
        isOpen={showGlobalSearch}
        onClose={closeGlobalSearchOverlay}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        allTours={tours}
        allSeries={series}
        searchHistory={searchHistory}
        onHistorySelect={(q) => {
          setSearchQuery(q);
          if (typeof addSearchHistoryToDb === 'function' && userId) {
            addSearchHistoryToDb(userId, q).catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
          }
        }}
        cachedFetch={cachedFetch}
        locationLabel={preferences?.lastLocationCity && preferences?.lastLocationState ? `${preferences.lastLocationCity}, ${preferences.lastLocationState}` : ''}
        onVenueClick={(venue) => {
          closeGlobalSearchOverlay();
          // Open the venue detail panel/page
          const url = '/hub/venues/' + venue.id;
          router.push(url);
        }}
        onTourClick={(tour) => {
          closeGlobalSearchOverlay();
          router.push('/hub/poker-near-me/tours');
        }}
        onSeriesClick={(s) => {
          closeGlobalSearchOverlay();
          router.push('/hub/poker-near-me/series');
        }}
      />

      {/* Geofence Alert Banner */}
      {geofenceAlert && (
          <GeofenceAlertBanner
              venue={geofenceAlert}
              onCheckin={() => {
                  const gfUrl = geofenceAlert.is_social_page
                      ? '/club/' + geofenceAlert.social_page_id
                      : '/hub/venues/' + geofenceAlert.id;
                  router.push(gfUrl + '?action=checkin');
                  setGeofenceAlert(null);
              }}
              onReview={() => {
                  const gfUrl = geofenceAlert.is_social_page
                      ? '/club/' + geofenceAlert.social_page_id
                      : '/hub/venues/' + geofenceAlert.id;
                  router.push(gfUrl + '?action=review');
                  setGeofenceAlert(null);
              }}
              onDismiss={() => setGeofenceAlert(null)}
          />
      )}

      <ClubWaitlistModal
        isOpen={Boolean(waitlistModalClub)}
        onClose={() => setWaitlistModalClub(null)}
        club={waitlistModalClub}
      />

      <ActiveWaitlistPill />

      </HubPageShell>

      {/* Global keyframes + VenueCard CSS (required for VenueCard component styling) */}
      <style suppressHydrationWarning>{`
      /* Server-rendered SEO/a11y layer: present in the HTML for crawlers and
         screen readers, visually hidden so the cinematic lobby is unchanged.
         Not display:none / visibility:hidden — both are treated as hidden
         content by assistive tech and devalued by search engines. */
      .pnm-lobby-seo {
        position: absolute;
        width: 1px;
        height: 1px;
        margin: -1px;
        padding: 0;
        overflow: hidden;
        clip: rect(0 0 0 0);
        clip-path: inset(50%);
        white-space: nowrap;
        border: 0;
      }
      @keyframes spin { to { transform: rotate(360deg); } }
      @keyframes lobby-panelSlideUp {
        from { transform: translateY(100%); opacity: 0.5; }
        to { transform: translateY(0); opacity: 1; }
      }
      @keyframes lobby-toastSlideIn {
        from { transform: translateX(-50%) translateY(-20px); opacity: 0; }
        to { transform: translateX(-50%) translateY(0); opacity: 1; }
      }
      @keyframes lobby-fadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      @keyframes lobby-gpsPulse {
        0%, 100% { box-shadow: 0 0 0 0 rgba(34,197,94,0.3); }
        50% { box-shadow: 0 0 0 10px rgba(34,197,94,0); }
      }
      @keyframes lobby-badgePulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.1); }
      }
      @keyframes pnm-shimmer {
        0% { background-position: -200% 0; }
        100% { background-position: 200% 0; }
      }

      /* Respect the OS reduced-motion preference. Every keyframe on this page
         (shimmer, gpsPulse, badgePulse, livePulse, vc3-pulse, panel slide) is
         infinite or large-area motion; users with vestibular sensitivity get
         continuous movement behind all content without this guard. */
      @media (prefers-reduced-motion: reduce) {
        .pnm-lobby-page *,
        .lobby-panel-page * {
          animation: none !important;
          transition-duration: 0.01ms !important;
          scroll-behavior: auto !important;
        }
      }

      /* ═══ ENTITY CARD BASE — v2.1 ═══ */
      .entity-card {
        background: linear-gradient(145deg, rgba(15, 23, 42, 0.75), rgba(10, 18, 32, 0.9));
        border: 1px solid rgba(255,255,255,0.14);
        border-radius: 16px;
        padding: 16px 18px;
        transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        box-shadow: 0 2px 16px rgba(0,0,0,0.25), inset 0 1px 0 rgba(255,255,255,0.04);
        position: relative;
      }
      .entity-card:hover,
      .entity-card:active {
        border-color: rgba(134,218,255,0.3);
        background: linear-gradient(145deg, rgba(15, 23, 42, 0.88), rgba(10, 18, 32, 0.96));
        box-shadow: 0 6px 28px rgba(134,218,255,0.1), 0 2px 12px rgba(0,0,0,0.35);
        transform: translateY(-2px);
      }
      .entity-card h4 {
        font-size: 16px;
        font-weight: 600;
        margin: 0 0 4px;
        color: #fff;
      }

      /* ═══ PREMIUM VENUE CARD v2.1 ═══ */
      .venue-card {
        position: relative;
        overflow: hidden;
      }

      /* Accent Line — always visible, uses venue type color */
      .venue-accent-line {
        position: absolute;
        top: 0; left: 0; right: 0;
        height: 3px;
        border-radius: 16px 16px 0 0;
        opacity: 0.7;
        transition: opacity 0.3s;
      }
      .venue-card:hover .venue-accent-line,
      .venue-card:active .venue-accent-line {
        opacity: 1;
      }

      /* Distance Pill */
      .venue-distance-pill {
        position: absolute;
        top: 14px; right: 50px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 4px 10px;
        background: rgba(34,197,94,0.14);
        border: 1px solid rgba(34,197,94,0.3);
        border-radius: 20px;
        font-size: 12px;
        font-weight: 600;
        color: #4ade80;
        z-index: 1;
      }

      /* Favorite Button */
      .fav-btn {
        position: absolute;
        top: 10px; right: 10px;
        background: rgba(0,0,0,0.5);
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 50%;
        width: 44px; height: 44px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        z-index: 2;
        transition: all 0.2s;
      }
      .fav-btn:hover,
      .fav-btn:active {
        background: rgba(239,68,68,0.35);
        transform: scale(1.12);
        border-color: rgba(239,68,68,0.3);
      }
      .fav-btn.active {
        background: rgba(239,68,68,0.2);
        border-color: rgba(239,68,68,0.4);
      }

      /* Venue Type Badge */
      .venue-type-badge {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 10px;
        border-radius: 6px;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.4px;
        margin-bottom: 8px;
      }

      /* Venue Name — enhanced typography */
      .venue-name {
        font-size: 18px !important;
        font-weight: 800 !important;
        margin: 0 0 6px !important;
        color: #f0f4f8;
        padding-right: 80px;
        line-height: 1.3;
        letter-spacing: -0.2px;
      }

      /* Venue Address — improved contrast */
      .venue-address {
        display: flex;
        align-items: center;
        gap: 5px;
        font-size: 13px;
        color: rgba(255,255,255,0.58);
        margin: 0 0 10px;
        line-height: 1.4;
      }

      /* Venue Host Row */
      .venue-host-row {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-top: 4px;
        margin-bottom: 6px;
      }

      /* Venue Stakes */
      .venue-stakes {
        font-size: 13px;
        color: rgba(134,218,255,0.9);
        margin: 0 0 8px;
        font-weight: 600;
      }

      /* Trust Score Row — upgraded bar height + animation */
      .trust-score-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 0 8px;
        border-top: 1px solid rgba(255,255,255,0.07);
        margin-top: 4px;
      }
      .trust-score-label {
        font-size: 12px;
        font-weight: 700;
        white-space: nowrap;
      }
      .trust-score-bar {
        flex: 1;
        height: 6px;
        background: rgba(255,255,255,0.08);
        border-radius: 3px;
        overflow: hidden;
      }
      .trust-score-fill {
        height: 100%;
        border-radius: 3px;
        transition: width 0.8s cubic-bezier(0.4, 0, 0.2, 1);
      }
      .trust-score-val {
        font-size: 12px;
        font-weight: 800;
        white-space: nowrap;
      }

      /* ═══ UNIFIED ACTION BAR v2.1 ═══ */
      .venue-action-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding-top: 10px;
        border-top: 1px solid rgba(255,255,255,0.07);
        margin-top: 6px;
      }

      /* Secondary icon-only buttons (Web/Call/Map) */
      .venue-secondary-actions {
        display: flex;
        gap: 6px;
      }
      .venue-icon-btn {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 44px; height: 44px;
        border-radius: 10px;
        border: 1px solid rgba(255,255,255,0.12);
        background: rgba(255,255,255,0.05);
        color: rgba(255,255,255,0.6);
        text-decoration: none;
        cursor: pointer;
        transition: all 0.2s;
      }
      .venue-icon-btn:hover,
      .venue-icon-btn:active {
        background: rgba(255,255,255,0.1);
        border-color: rgba(255,255,255,0.25);
        color: #fff;
        transform: translateY(-1px);
        box-shadow: 0 2px 8px rgba(0,0,0,0.2);
      }

      /* Primary action pills (Check In/Review/Details) */
      .venue-primary-actions {
        display: flex;
        gap: 6px;
        flex: 1;
        justify-content: flex-end;
      }
      .venue-action-pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 7px 12px;
        border-radius: 10px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        border: 1px solid transparent;
        transition: all 0.2s;
        font-family: inherit;
        white-space: nowrap;
      }
      .venue-action-pill span {
        font-size: 12px;
      }
      .venue-action-pill.checkin {
        background: rgba(34,197,94,0.12);
        color: #4ade80;
        border-color: rgba(34,197,94,0.25);
      }
      .venue-action-pill.checkin:hover,
      .venue-action-pill.checkin:active {
        background: rgba(34,197,94,0.22);
        box-shadow: 0 0 12px rgba(34,197,94,0.15);
      }
      .venue-action-pill.review {
        background: rgba(59,130,246,0.12);
        color: #60a5fa;
        border-color: rgba(59,130,246,0.25);
      }
      .venue-action-pill.review:hover,
      .venue-action-pill.review:active {
        background: rgba(59,130,246,0.22);
        box-shadow: 0 0 12px rgba(59,130,246,0.15);
      }
      .venue-action-pill.details {
        background: rgba(134,218,255,0.12);
        color: #86daff;
        border-color: rgba(134,218,255,0.25);
      }
      .venue-action-pill.details:hover,
      .venue-action-pill.details:active {
        background: rgba(134,218,255,0.22);
        box-shadow: 0 0 12px rgba(134,218,255,0.15);
      }

      /* Legacy action classes preserved for compatibility */
      .venue-action-row { display: none; }
      .venue-quick-actions { display: none; }

      /* ═══════════════════════════════════════════════
         VC3 DESIGN SYSTEM — VenueCard v4.0
         Complete CSS for the vc3-* component library
         ═══════════════════════════════════════════════ */

      /* Card Container */
      .vc3-card {
        background: linear-gradient(145deg, rgba(15, 23, 42, 0.75), rgba(10, 18, 32, 0.9));
        border: 1px solid rgba(255,255,255,0.14);
        border-radius: 16px;
        padding: 16px 18px;
        transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        box-shadow: 0 2px 16px rgba(0,0,0,0.25), inset 0 1px 0 rgba(255,255,255,0.04);
        position: relative;
        overflow: hidden;
        cursor: pointer;
      }
      .vc3-card:hover,
      .vc3-card:active {
        filter: brightness(1.08);
        background: linear-gradient(145deg, rgba(15, 23, 42, 0.88), rgba(10, 18, 32, 0.96));
        box-shadow: 0 6px 28px rgba(134,218,255,0.1), 0 2px 12px rgba(0,0,0,0.35);
        transform: translateY(-2px);
      }

      /* Header Zone */
      .vc3-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 10px;
      }

      /* Status Group (right side) */
      .vc3-status-group {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      /* Open/Closed Pill */
      .vc3-open-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 10px;
        border-radius: 20px;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.3px;
        background: rgba(34,197,94,0.12);
        border: 1px solid rgba(34,197,94,0.3);
        color: #4ade80;
      }
      .vc3-open-dot {
        width: 6px; height: 6px;
        border-radius: 50%;
        background: #4ade80;
        box-shadow: 0 0 6px rgba(74,222,128,0.5);
        animation: vc3-pulse 2s ease-in-out infinite;
      }
      @keyframes vc3-pulse {
        0%, 100% { box-shadow: 0 0 3px rgba(74,222,128,0.3); }
        50% { box-shadow: 0 0 8px rgba(74,222,128,0.6); }
      }

      /* Distance pill */
      .vc3-distance {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 10px;
        background: rgba(34,197,94,0.1);
        border: 1px solid rgba(34,197,94,0.25);
        border-radius: 20px;
        font-size: 12px;
        font-weight: 600;
        color: #4ade80;
      }

      /* Type Badge */
      .vc3-type-badge {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 10px;
        border-radius: 6px;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.4px;
        border: 1px solid;
      }

      /* Favorite Button */
      .vc3-fav {
        position: absolute;
        top: 10px; right: 10px;
        background: rgba(0,0,0,0.5);
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 50%;
        width: 44px; height: 44px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        z-index: 2;
        transition: all 0.2s;
      }
      .vc3-fav:hover,
      .vc3-fav:active { background: rgba(239,68,68,0.35); transform: scale(1.12); border-color: rgba(239,68,68,0.3); }
      .vc3-fav.active { background: rgba(239,68,68,0.2); border-color: rgba(239,68,68,0.4); }

      /* Name */
      .vc3-name {
        font-size: 18px;
        font-weight: 800;
        margin: 0 0 6px;
        color: #f0f4f8;
        padding-right: 80px;
        line-height: 1.3;
        letter-spacing: -0.2px;
      }

      /* Address */
      .vc3-address {
        display: flex;
        align-items: center;
        gap: 5px;
        font-size: 13px;
        color: rgba(255,255,255,0.58);
        margin: 0 0 10px;
        line-height: 1.4;
      }

      /* Host for Home Games */
      .vc3-host {
        display: flex;
        align-items: center;
        gap: 6px;
        margin: 4px 0 6px;
      }
      .vc3-host-name { font-size: 13px; color: #86daff; font-weight: 600; }
      .vc3-host-link { font-size: 12px; color: #86daff; text-decoration: none; margin-left: auto; padding: 2px 8px; border: 1px solid rgba(134,218,255,0.3); border-radius: 4px; }
      .vc3-host-link:hover,
      .vc3-host-link:active { background: rgba(134,218,255,0.15); }
      .vc3-description { font-size: 13px; color: rgba(255,255,255,0.5); margin: 0 0 8px; font-style: italic; }

      /* Badge Row */
      .vc3-badges {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 8px;
      }
      .vc3-badge {
        padding: 3px 9px;
        border-radius: 5px;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.4px;
      }
      .vc3-badge-featured { background: rgba(134,218,255,0.2); color: #86daff; border: 1px solid rgba(134,218,255,0.35); }
      .vc3-badge-newcomer { background: rgba(34,197,94,0.15); color: #4ade80; border: 1px solid rgba(34,197,94,0.3); }
      .vc3-badge-promo { background: rgba(79,156,255,0.15); color: #9fd3ff; border: 1px solid rgba(79,156,255,0.3); }
      .vc3-badge-tourney { background: rgba(239,68,68,0.12); color: #f87171; border: 1px solid rgba(239,68,68,0.25); }
      .vc3-badge-live {
        background: rgba(239,68,68,0.18); color: #ef4444; border: 1px solid rgba(239,68,68,0.4);
        box-shadow: 0 0 8px rgba(239,68,68,0.2); animation: livePulse 2s ease-in-out infinite;
        display: inline-flex; align-items: center; gap: 5px;
      }
      .vc3-live-dot {
        width: 6px; height: 6px; border-radius: 50%; background: #ef4444;
        box-shadow: 0 0 6px rgba(239,68,68,0.5); animation: livePulse 2s ease-in-out infinite;
      }
      .vc3-badge-checkin { background: rgba(116,223,255,0.12); color: #86daff; border: 1px solid rgba(116,223,255,0.32); cursor: pointer; }
      .vc3-badge-checkin:hover,
      .vc3-badge-checkin:active { background: rgba(116,223,255,0.2); }

      /* Data Zone */
      .vc3-data-zone { margin-top: 4px; }

      /* Live Info Row */
      .vc3-live-info {
        display: flex;
        gap: 16px;
        margin-bottom: 8px;
        padding: 8px 10px;
        background: rgba(0,0,0,0.15);
        border-radius: 8px;
        border: 1px solid rgba(255,255,255,0.04);
      }
      .vc3-live-stat { display: flex; align-items: center; gap: 6px; }
      .vc3-live-stat-val { font-size: 16px; font-weight: 800; color: #fff; }
      .vc3-live-stat-label { font-size: 12px; color: rgba(255,255,255,0.5); letter-spacing: 0.3px; }

      /* Hours */
      .vc3-hours {
        display: flex;
        align-items: center;
        gap: 5px;
        font-size: 12.5px;
        color: rgba(255,255,255,0.55);
        margin: 0 0 6px;
        font-style: italic;
      }

      /* Game Chips */
      .vc3-games {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 8px;
      }
      .vc3-game-chip {
        padding: 4px 10px;
        border-radius: 5px;
        font-size: 12px;
        font-weight: 600;
        border: 1px solid;
      }

      /* Stakes */
      .vc3-stakes {
        display: flex;
        align-items: center;
        gap: 5px;
        font-size: 13px;
        color: rgba(134,218,255,0.9);
        margin: 0 0 8px;
        font-weight: 600;
      }

      /* Trust Score */
      .vc3-trust {
        padding: 10px 0 8px;
        border-top: 1px solid rgba(255,255,255,0.07);
        margin-top: 4px;
      }
      .vc3-trust-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 4px;
      }
      .vc3-trust-label { font-size: 12px; font-weight: 700; }
      .vc3-trust-val { font-size: 12px; font-weight: 800; }
      .vc3-trust-track {
        height: 6px;
        background: rgba(255,255,255,0.08);
        border-radius: 3px;
        overflow: hidden;
      }
      .vc3-trust-fill {
        height: 100%;
        border-radius: 3px;
        transition: width 0.8s cubic-bezier(0.4, 0, 0.2, 1);
      }

      /* Action Bar */
      .vc3-actions {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding-top: 10px;
        border-top: 1px solid rgba(255,255,255,0.07);
        margin-top: 6px;
      }
      .vc3-actions-secondary { display: flex; gap: 6px; }
      .vc3-icon-btn {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 44px; height: 44px;
        border-radius: 10px;
        border: 1px solid rgba(255,255,255,0.12);
        background: rgba(255,255,255,0.05);
        color: rgba(255,255,255,0.6);
        text-decoration: none;
        cursor: pointer;
        transition: all 0.2s;
      }
      .vc3-icon-btn:hover,
      .vc3-icon-btn:active {
        background: rgba(255,255,255,0.1);
        border-color: rgba(255,255,255,0.25);
        color: #fff;
        transform: translateY(-1px);
        box-shadow: 0 2px 8px rgba(0,0,0,0.2);
      }
      .vc3-actions-primary {
        display: flex;
        gap: 6px;
        flex: 1;
        justify-content: flex-end;
      }
      .vc3-pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 7px 12px;
        border-radius: 10px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        border: 1px solid transparent;
        transition: all 0.2s;
        font-family: inherit;
        white-space: nowrap;
        background: none;
      }
      .vc3-pill span { font-size: 12px; }
      .vc3-pill-checkin { background: rgba(34,197,94,0.12); color: #4ade80; border-color: rgba(34,197,94,0.25); }
      .vc3-pill-checkin:hover,
      .vc3-pill-checkin:active { background: rgba(34,197,94,0.22); box-shadow: 0 0 12px rgba(34,197,94,0.15); }
      .vc3-pill-review { background: rgba(59,130,246,0.12); color: #60a5fa; border-color: rgba(59,130,246,0.25); }
      .vc3-pill-review:hover,
      .vc3-pill-review:active { background: rgba(59,130,246,0.22); box-shadow: 0 0 12px rgba(59,130,246,0.15); }
      .vc3-pill-details { background: rgba(134,218,255,0.12); color: #86daff; border-color: rgba(134,218,255,0.25); }
      .vc3-pill-details:hover,
      .vc3-pill-details:active { background: rgba(134,218,255,0.22); box-shadow: 0 0 12px rgba(134,218,255,0.15); }

      /* ═══ VC3 MOBILE RESPONSIVE ═══ */
      @media (max-width: 768px) {
        .vc3-actions { flex-direction: column; gap: 8px; }
        .vc3-actions-secondary { width: 100%; justify-content: flex-start; }
        .vc3-actions-primary { width: 100%; justify-content: stretch; }
        .vc3-pill { flex: 1; justify-content: center; }
        .vc3-name { font-size: 16px; padding-right: 70px; }
        .vc3-header { flex-wrap: wrap; gap: 8px; }
        .vc3-status-group { flex-wrap: wrap; gap: 4px; }
      }

      /* Badge Row — improved sizing */
      .badge-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 8px;
      }
      .mini-badge {
        padding: 3px 9px;
        border-radius: 5px;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.4px;
      }
      .featured-badge {
        background: rgba(134,218,255,0.2);
        color: #86daff;
        border: 1px solid rgba(134,218,255,0.35);
      }
      .newcomer-badge {
        background: rgba(34,197,94,0.15);
        color: #4ade80;
        border: 1px solid rgba(34,197,94,0.3);
      }
      .promo-badge {
        background: rgba(79,156,255,0.15);
        color: #9fd3ff;
        border: 1px solid rgba(79,156,255,0.3);
      }
      .tourney-badge {
        background: rgba(239,68,68,0.12);
        color: #f87171;
        border: 1px solid rgba(239,68,68,0.25);
      }
      .live-badge {
        background: rgba(239,68,68,0.18);
        color: #ef4444;
        border: 1px solid rgba(239,68,68,0.4);
        box-shadow: 0 0 8px rgba(239,68,68,0.2);
        animation: livePulse 2s ease-in-out infinite;
      }
      .checkin-badge {
        background: rgba(116,223,255,0.12);
        color: #86daff;
        border: 1px solid rgba(116,223,255,0.32);
        cursor: pointer;
      }
      .checkin-badge:hover,
      .checkin-badge:active {
        background: rgba(116,223,255,0.2);
      }
      @keyframes livePulse {
        0%, 100% { box-shadow: 0 0 8px rgba(239,68,68,0.2); }
        50% { box-shadow: 0 0 14px rgba(239,68,68,0.35); }
      }

      /* Card Tags — improved contrast */
      .card-tags {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 8px;
      }
      .tag {
        padding: 4px 10px;
        border-radius: 5px;
        font-size: 12px;
        font-weight: 500;
        background: rgba(134,218,255,0.08);
        color: rgba(255,255,255,0.75);
        border: 1.5px solid rgba(148,163,184,0.1);
      }
      .tag.game {
        background: rgba(134,218,255,0.08);
        border: 1.5px solid rgba(148,163,184,0.1);
      }
      .tag.distance { background: rgba(34,197,94,0.15); color: #4ade80; border: 1px solid rgba(34,197,94,0.2); }

      /* Card Hours */
      .card-hours {
        font-size: 12.5px;
        color: rgba(255,255,255,0.55);
        margin: 0 0 6px;
        font-style: italic;
      }

      /* ═══ MOBILE RESPONSIVE ═══ */
      @media (max-width: 768px) {
        .venue-action-bar {
          flex-direction: column;
          gap: 8px;
        }
        .venue-secondary-actions {
          width: 100%;
          justify-content: flex-start;
        }
        .venue-primary-actions {
          width: 100%;
          justify-content: stretch;
        }
        .venue-action-pill {
          flex: 1;
          justify-content: center;
        }
        .venue-name {
          font-size: 16px !important;
          padding-right: 70px;
        }
      }
    `}</style>
    {/* ABOUT POKER NEAR ME.
        The summary used to sit under the console as bare copy over three
        1px rounded rectangles, the one unframed block on the surface. It
        now prints on the same painted three-slice chassis every other
        Poker Near Me panel uses (PokerNearMePanelShell -> painted-panels-v1
        head / mid / foot). The words, the links and the schema are
        untouched; only the dress follows the page. */}
    <div className="pnm-lobby-summary" style={{ marginBottom: 20 }}>
      <SmarterAccountUnlockGate
        variant="live-venue-intel"
        context="poker-near-me-lobby"
        title="Unlock Live Room Waitlists, Peak Hours & Saved Poker Rooms Free"
        redirectPath="/hub/poker-near-me/lobby"
      />
    </div>
    <div className="pnm-lobby-summary">
      <PokerNearMePanelShell
        as="div"
        className="pnm-lobby-summary__panel"
        bodyClassName="pnm-lobby-summary__body"
      >
        <HubPageSummary page="poker-near-me" />
        <p style={{ margin: '16px 0', lineHeight: 1.6 }}>{POKER_NEAR_ME_INTRO}</p>
        <p style={{ margin: '0 0 12px' }}>
          <a href="/hub/poker-near-me/in">Browse Poker Rooms By State And City</a>
          {' · '}
          <a href="/features/poker-near-me">Poker Near Me Overview</a>
          {' · '}
          <a href="/guides/how-to-find-poker-rooms-near-you">How To Find Poker Rooms Near You</a>
        </p>
        <FaqSection faqs={LOBBY_FAQS} />
      </PokerNearMePanelShell>
    </div>
    </>
  );
}
/* audit-trigger: 1774471099 */
// GOAT Search Engine rebuild trigger 1774534082
