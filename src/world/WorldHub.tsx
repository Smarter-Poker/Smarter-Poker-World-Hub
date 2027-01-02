// @ts-nocheck
/* ═══════════════════════════════════════════════════════════════════════════
   HUB VANGUARD: POKERBROS WORLD HUB
   Main card carousel with a clean, uncluttered footer
   
   v19.1 — Baked-in Assets Standard (no duplicate labels)
   ═══════════════════════════════════════════════════════════════════════════ */

import { Suspense, useCallback, useMemo, useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useWorldTour } from '../tutorials/useWorldTour';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/router';
import { Canvas } from '@react-three/fiber';
import { Float } from '@react-three/drei';
import * as THREE from 'three';
import { CarouselEngine } from './carousel/CarouselEngine';
import { triggerHaptic, getHiddenCardIds, hydrateHiddenCardIds } from '../state/userPreferences';
import { useRecentWorldVisits } from '../hooks/useRecentWorldVisits';
import { getAuthUser, getAuthUserId } from '../lib/authUtils';
import { openClubCommander } from '../lib/commander/openClubCommander';
import { getOwnerOnlyHiddenCardIds, getRecentWorldHiddenCardIds } from '../config/ownerOnlyHubCards';
import { useWorldStore } from '../state/worldStore';
import { COMMANDER_ORB, POKER_IQ_ORBS, TOKE_TRACKER_ORB, PINNED_ORB_IDS, POKER_ARENA_ORB } from '../orbs/manifest/registry';
import { orderWorldHubCards } from '../orbs/manifest/hubCardOrder';
import { getHubSection, getPortalSection, getHubViewCards, HUB_SECTION_PORTALS } from '../orbs/manifest/hubCardSections';
import { NeuronLights } from './components/NeuronLights';
import { useLaunchAnimation } from './components/LaunchPad';
import { beginHubOpening, browserRecordFirstSignInOpening } from '../lib/firstSignInOpening.mjs';
import { useCinematicIntro } from './components/CinematicIntro';
import { useReturnBurst } from './components/ReturnBurst';
import { HubErrorBoundary } from '../components/ui/HubErrorBoundary';
import { hasHubGraphics } from './hubGraphics';
import { hubReturnCard, rememberHubCard } from './hubReturnPosition.mjs';
import { HubCardNavigation } from './HubCardNavigation';
import usePokerNights from '../components/home-games/usePokerNights';
import dynamic from 'next/dynamic';
import { useHubShortcuts } from '../hooks/useHubShortcuts';
import { describePlace, isRemembered, rowHeading, rowIds } from '../lib/hub/shortcuts.mjs';
import { phrase } from '../lib/hub/words.mjs';
import { RecentWorldCards } from './RecentWorldCards';
import { useHubGames } from '../hooks/useHubGames';
import { useHubSwitches } from '../hooks/useHubSwitches';
import { gamesStrip, leftClub } from '../lib/hub/myGames.mjs';
import { townQuestionDue } from '../lib/growth/cityWelcome.mjs';
import { OPEN_SEARCH } from '../lib/hub/openSearch.mjs';
import { hubNightCard } from '../lib/home-games/tonightCard.mjs';
import { HubTools, ExploreButton } from './HubTools';
import { HubCardGrid } from './HubCardGrid';
import { SpatialCarouselControls } from './HubCarouselControls';
import { countNavigation } from '../lib/hub/navigationCounts.mjs';
import { HubWhatsThis } from './HubWhatsThis';
import { useHubDisplay } from '../hooks/useHubDisplay';
import { HUB_VIEW_CHANGED, readHubView, saveHubView } from './hubViewPreference.mjs';
import NightlyHubCountdown from '../components/trivia/NightlyHubCountdown';
import HubFirstMatchFreeBadge from '../components/trivia/HubFirstMatchFreeBadge';
import styles from './WorldHubLayout.module.css';

// Opened by choice, so it is not part of the Hub's first download.
const HubShortcutsPanel = dynamic(() => import('./HubShortcutsPanel'), { ssr: false });

// ─────────────────────────────────────────────────────────────────────────────
// 📱 MOBILE DETECTION HOOK
// ─────────────────────────────────────────────────────────────────────────────
function useIsMobile() {
    // The Hub renders in the browser only, so the first frame already knows.
    const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768);

    useEffect(() => {
        const checkMobile = () => {
            setIsMobile(window.innerWidth < 768);
        };

        checkMobile();
        window.addEventListener('resize', checkMobile);
        return () => window.removeEventListener('resize', checkMobile);
    }, []);

    return isMobile;
}

// Reserve the existing guest banner without changing any global chrome.
function useGuestBannerHeight() {
    const [height, setHeight] = useState(0);

    useLayoutEffect(() => {
        const selector = '[data-testid="guest-conversion-bar"]';
        let banner = null;
        const measure = () => setHeight(Math.ceil(banner?.getBoundingClientRect().height || 0));
        const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
        const bindBanner = () => {
            const next = document.querySelector(selector);
            if (next !== banner) {
                if (banner) resizeObserver?.unobserve(banner);
                banner = next;
                if (banner) resizeObserver?.observe(banner);
            }
            measure();
        };

        // The banner can disappear after auth initializes or the guest dismisses it.
        // React mounts/removes it outside this page, so observe only those changes.
        const mutations = new MutationObserver((records) => {
            if (banner && !banner.isConnected) {
                bindBanner();
                return;
            }
            const addedBanner = records.some((record) => Array.from(record.addedNodes).some((node) =>
                node.nodeType === 1 && (node.matches(selector) || node.querySelector(selector))
            ));
            if (addedBanner) bindBanner();
        });
        mutations.observe(document.body, { childList: true, subtree: true });
        window.addEventListener('resize', measure);
        bindBanner();
        return () => {
            mutations.disconnect();
            resizeObserver?.disconnect();
            window.removeEventListener('resize', measure);
        };
    }, []);

    return height;
}

// UI Components
// WelcomeBack removed — was showing hardcoded 'PokerPro' mock data
import { StreakPopup } from './components/StreakPopup';
import { SearchOverlay } from './components/GlobalSearch';

import { useLiveHelp } from './components/Geeves/useLiveHelp';
import NewUserWelcomeModal from '../components/gates/NewUserWelcomeModal';
import { useAvatar } from '../contexts/AvatarContext';
// ─────────────────────────────────────────────────────────────────────────────
// 🎮 LOADING FALLBACK
// ─────────────────────────────────────────────────────────────────────────────
function LoadingFallback() {
    return (
        <Float speed={2.5} rotationIntensity={0.6}>
            <mesh>
                <icosahedronGeometry args={[1.5, 1]} />
                <meshBasicMaterial color="#00f6ff" wireframe />
            </mesh>
        </Float>
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// 🔔 HUD ICON (Messages, Notifications - same size as profile orb)
// ─────────────────────────────────────────────────────────────────────────────
interface HudIconProps {
    iconUrl: string;
    title: string;
    badgeCount?: number;
    size?: number;
    onClick: () => void;
}

function HudIconOrb({ iconUrl, title, badgeCount = 0, size = 60, onClick }: HudIconProps) {
    const [edgeOpacity, setEdgeOpacity] = useState(0.3);

    // Gentle pulsing edge glow - same as ProfileOrbInline
    useEffect(() => {
        let animFrame: number;
        const startTime = Date.now();

        const animate = () => {
            const elapsed = (Date.now() - startTime) / 1000;
            const pulse = (Math.sin(elapsed * 0.5) + 1) / 2;
            setEdgeOpacity(0.2 + pulse * 0.3);
            animFrame = requestAnimationFrame(animate);
        };

        animate();
        return () => cancelAnimationFrame(animFrame);
    }, []);

    return (
        <div
            style={{
                position: 'relative',
                width: size,
                height: size,
                borderRadius: '50%',
                background: `url('${iconUrl}') center/cover`,
                border: '2px solid rgba(255, 255, 255, 0.8)',
                boxShadow: `
                    0 0 ${8 + edgeOpacity * 12}px rgba(0, 212, 255, ${edgeOpacity}),
                    0 4px 16px rgba(0, 0, 0, 0.4)
                `,
                cursor: 'pointer',
                transition: 'transform 0.2s ease-out',
                flexShrink: 0,
            }}
            onClick={onClick}
            onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'scale(1.1)';
            }}
            onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'scale(1)';
            }}
            title={title}
        >
            {/* Badge - only shows when count > 0 */}
            {badgeCount > 0 && (
                <div
                    style={{
                        position: 'absolute',
                        top: -4,
                        right: -4,
                        minWidth: 22,
                        height: 22,
                        borderRadius: 11,
                        background: '#ff3b3b',
                        color: '#ffffff',
                        fontSize: 12,
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '0 6px',
                        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.4)',
                        border: '2px solid #0a0a0f',
                    }}
                >
                    {badgeCount > 99 ? '99+' : badgeCount}
                </div>
            )}
        </div>
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// 🔮 PROFILE ORB INLINE (for flexbox layout, no absolute positioning)
// ─────────────────────────────────────────────────────────────────────────────
interface ProfileOrbInlineProps {
    onClick?: () => void;
    size?: number;
    avatarUrl?: string | null;
}

function ProfileOrbInline({ onClick, size = 48, avatarUrl }: ProfileOrbInlineProps) {
    const [edgeOpacity, setEdgeOpacity] = useState(0.3);

    // Gentle pulsing edge glow
    useEffect(() => {
        let animFrame: number;
        const startTime = Date.now();

        const animate = () => {
            const elapsed = (Date.now() - startTime) / 1000;

            // Soft pulse cycle
            const pulse = (Math.sin(elapsed * 0.5) + 1) / 2;
            setEdgeOpacity(0.2 + pulse * 0.3); // Range: 0.2 - 0.5

            animFrame = requestAnimationFrame(animate);
        };

        animate();
        return () => cancelAnimationFrame(animFrame);
    }, []);

    return (
        <div
            style={{
                width: size,
                height: size,
                borderRadius: '50%',
                background: `url('${avatarUrl || '/default-avatar.png'}') center/cover`,
                border: '2px solid rgba(255, 255, 255, 0.8)',
                boxShadow: `
                    0 0 ${8 + edgeOpacity * 12}px rgba(0, 212, 255, ${edgeOpacity}),
                    0 4px 16px rgba(0, 0, 0, 0.4)
                `,
                cursor: 'pointer',
                transition: 'transform 0.2s ease-out',
                flexShrink: 0,
            }}
            onClick={onClick}
            onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'scale(1.1)';
            }}
            onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'scale(1)';
            }}
            title="View Profile / Social Media"
        />
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// 🌍 POKERBROS WORLD HUB — MAIN EXPORT
// ─────────────────────────────────────────────────────────────────────────────
// Outlives a remount between asking for a panel and the address being cleaned.
let pendingPanel: string | null = null;

export default function WorldHub({ tutorialReady = false, onOpenCardCustomizer, sentToFirstScreen }: { sentToFirstScreen?: { current: boolean }; tutorialReady?: boolean; onOpenCardCustomizer?: () => void } = {}) {
    // Get store actions for navigation
    const selectOrb = useWorldStore((state) => state.selectOrb);
    const exitOrb = useWorldStore((state) => state.exitOrb);

    // NEW USER WELCOME: Get modal state from AvatarContext
    const { showWelcomeModal, dismissWelcomeModal, user: avatarUser, avatar } = useAvatar();

    // Next.js router for actual page navigation
    const router = useRouter();
    const section = getHubSection(router.query?.section);
    const viewKey = section ?? 'home';
    const carouselStage = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (section) carouselStage.current?.focus({ preventScroll: true });
    }, [section]);

    // Mobile detection
    const isMobile = useIsMobile();
    const guestBannerHeight = useGuestBannerHeight();
    const [graphicsAvailable, setGraphicsAvailable] = useState(false);
    // The Hub control also works when already on /hub. Next retains the
    // same page instance there, so reset only the carousel, not the intro.
    const [homeReset, setHomeReset] = useState(0);
    useEffect(() => {
        if (section) return;
        const reset = (url: string) => {
            if (url === '/hub') setHomeReset(value => value + 1);
        };
        router.events.on('routeChangeComplete', reset);
        return () => router.events.off('routeChangeComplete', reset);
    }, [section, router.events]);
    useEffect(() => { setGraphicsAvailable(hasHubGraphics()); }, []);

    // Real-time Cloud Hydration for Hub Preferences
    useEffect(() => {
        const user = getAuthUser();
        if (user?.id) {
            hydrateHiddenCardIds(user.id);
        }
    }, []);

    const [hiddenCardIds, setHiddenCardIdsState] = useState<string[]>(
        // Lazy init: reads localStorage on first render (client-side only, no SSR flash)
        () => getHiddenCardIds()
    );

    // OWNER-ONLY CARDS: none since 2026-12-02 (Dan: "NOTHING SHOULD BE HIDDEN
    // ANYMORE"). Trivia, Personal Assistant and Club Commander are public.
    // The list in src/config/ownerOnlyHubCards.js is empty and must stay so.
    const [ownerOnlyHiddenIds, setOwnerOnlyHiddenIds] = useState<string[]>(
        () => getOwnerOnlyHiddenCardIds(getAuthUser()?.id)
    );
    const effectiveHiddenIds = useMemo(
        () => [...hiddenCardIds, ...ownerOnlyHiddenIds],
        [hiddenCardIds, ownerOnlyHiddenIds]
    );

    // ═══════════════════════════════════════════════════════════════════════
    // UI STATE
    // ═══════════════════════════════════════════════════════════════════════
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const [openPanel, setOpenPanel] = useState<string | null>(null);
    const [startQuery, setStartQuery] = useState('');
    const closeSearch = useCallback(() => { setIsSearchOpen(false); setOpenPanel(null); setStartQuery(''); }, []);
    useEffect(() => {
        const open = (event: Event) => { setStartQuery((event as CustomEvent).detail?.query || ''); setIsSearchOpen(true); };
        window.addEventListener(OPEN_SEARCH, open);
        return () => window.removeEventListener(OPEN_SEARCH, open);
    }, []);
    // Read after mount so the server and first client render agree.
    const [savedView, setHubView] = useState('carousel');
    const isOn = useHubSwitches();
    const hubView = isOn('views') ? savedView : 'carousel';
    useEffect(() => {
        const sync = () => setHubView(readHubView());
        sync();
        window.addEventListener(HUB_VIEW_CHANGED, sync);
        return () => window.removeEventListener(HUB_VIEW_CHANGED, sync);
    }, []);
    const chooseView = (next: string) => { setHubView(next); saveHubView(next); };
    const { display, words } = useHubDisplay(avatarUser?.id ?? null);

    // What's This? While it is on, a tap explains a card instead of opening it.
    const [explaining, setExplaining] = useState(false);
    const [explained, setExplained] = useState(null);
    const stopExplaining = () => { setExplaining(false); setExplained(null); };

    // On phones the view choice and What's This? are rows in the lobby menu
    // (owner, 2026-12-22), which sits outside this component.
    useEffect(() => {
        const explain = () => setExplaining(true);
        window.addEventListener('sp:hub-explain', explain);
        return () => window.removeEventListener('sp:hub-explain', explain);
    }, []);

    // A link or menu row can open the directory at one part, such as display.
    // The address is cleaned first, so Back never opens it a second time.
    const requestedPanel = router.isReady ? router.query?.panel : undefined;
    useEffect(() => {
        if (!router.isReady) return;
        if (requestedPanel === 'display' || requestedPanel === 'search' || requestedPanel === 'shortcuts') {
            pendingPanel = requestedPanel;
            const { panel, ...query } = router.query;
            router.replace({ pathname: '/hub', query }, undefined, { shallow: true, scroll: false });
            return;
        }
        // Open from the cleaned address itself, not from the replace promise: on
        // a first load Next is still settling and that promise can outlive us.
        if (!pendingPanel) return;
        if (pendingPanel === 'shortcuts') {
            openShortcuts();
        } else {
            setOpenPanel(pendingPanel === 'search' ? null : pendingPanel);
            setIsSearchOpen(true);
        }
        pendingPanel = null;
    }, [router.isReady, requestedPanel]);
    const carouselStep = useRef<((direction: number) => void) | null>(null);

    // ═══════════════════════════════════════════════════════════════════════
    // LOGIN DETECTION — Cinematic intro ONLY on login, not navigation
    // Check sessionStorage SYNCHRONOUSLY during initial render so the hook
    // gets the correct value on first render (useEffect would be too late)
    // ═══════════════════════════════════════════════════════════════════════
    const [shouldShowCinematic] = useState(() => {
        try {
            // The dynamic Hub can finish loading after the redirect has begun.
            return !sentToFirstScreen?.current && sessionStorage.getItem('just_authenticated') === 'true'
                && sessionStorage.getItem('signin_opening_played') !== 'true';
        } catch { return false; }
    });
    const { showIntro, introComplete, CinematicIntroComponent } = useCinematicIntro(shouldShowCinematic);

    // Only a committed Hub may consume the login flags. Preserve the account
    // record before clearing them so the next page cannot repeat the film.
    useLayoutEffect(() => {
        const userId = getAuthUserId();
        if (!introComplete) return beginHubOpening(userId);
        try {
            if (sessionStorage.getItem('signin_opening_played') === 'true' || shouldShowCinematic) {
                if (userId) {
                    browserRecordFirstSignInOpening(userId);
                    sessionStorage.removeItem('signin_opening_played');
                }
                sessionStorage.removeItem('just_authenticated');
            }
        } catch { /* storage unavailable */ }
    }, [introComplete, shouldShowCinematic]);

    // Return burst is NOT used - no animations on navigation
    const { showBurst, burstComplete, ReturnBurstComponent, triggerBurst } = useReturnBurst();

    // DO NOT trigger return burst - we want no animations on navigation

    // Launch animation disabled - cards appear immediately
    const { isLaunching, isComplete: isIntroComplete, onBurst } = useLaunchAnimation();

    // Notification counts - users start with 0 (no seed data)
    const [messageCount] = useState(0);
    const [notificationCount] = useState(0);
    const [userAvatarUrl, setUserAvatarUrl] = useState<string | null>(null);
    const [hasCommanderAccount, setHasCommanderAccount] = useState(false);
    // hasLinkedVenues removed — Work Schedule merged into Toke Tracker
    const [isAuthenticated, setIsAuthenticated] = useState(false);

    // Check if user has a Commander account — localStorage first for instant display
    useEffect(() => {
        try {
            const stored = localStorage.getItem('commander_staff');
            if (stored) {
                const parsed = JSON.parse(stored);
                // Accept any valid staff record — venue_id may be null for owners without a venue
                if (parsed?.id || parsed?.venue_id || parsed?.role) setHasCommanderAccount(true);
            }
        } catch (e) { console.warn('[App] Handled exception:', e); }
        // Load hidden card preferences
        setHiddenCardIdsState(getHiddenCardIds());
    }, []);

    // 🔴 BUS LISTENER — Real-time card visibility sync from CardCustomizerPanel
    // Fires whenever user toggles or resets cards in the customizer panel
    // Updates carousel cards instantly without page reload
    useEffect(() => {
        const handleCardsHiddenChanged = (e: Event) => {
            const detail = (e as CustomEvent<{ hiddenIds: string[] }>).detail;
            if (detail && Array.isArray(detail.hiddenIds)) {
                setHiddenCardIdsState(detail.hiddenIds);
            } else {
                // Fallback: re-read from localStorage
                setHiddenCardIdsState(getHiddenCardIds());
            }
        };
        window.addEventListener('hub-cards-hidden-changed', handleCardsHiddenChanged);
        return () => window.removeEventListener('hub-cards-hidden-changed', handleCardsHiddenChanged);
    }, []);

    // Build carousel orbs — inject Toke Tracker and Club Commander for every
    // account (Dan, 2026-12-02: "NOTHING SHOULD BE HIDDEN ANYMORE"). Commander
    // used to appear only for accounts with a Commander login.
    const carouselOrbs = useMemo(() => {
        const orbs = [...POKER_IQ_ORBS];
        // Always inject Toke Tracker at index 2 (third card in the base list)
        if (!orbs.find(o => o.id === 'toke-tracker')) {
            orbs.splice(2, 0, TOKE_TRACKER_ORB);
        }
        orbs.splice(1, 0, COMMANDER_ORB);
        // Filter out user-hidden and owner-only cards — PINNED cards are immune to filtering
        const visible = effectiveHiddenIds.length > 0
            ? orbs.filter(o => !effectiveHiddenIds.includes(o.id) || PINNED_ORB_IDS.includes(o.id))
            : orbs;
        // Enforce the approved circular neighbors after preferences and injections.
        return orderWorldHubCards(visible, { arena: POKER_ARENA_ORB });
    }, [effectiveHiddenIds]);

    const viewOrbs = useMemo(() => getHubViewCards(carouselOrbs, section), [carouselOrbs, section]);

    const recentWorldOptions = useMemo(() => {
        const hidden = getRecentWorldHiddenCardIds(avatarUser?.id);
        return [...POKER_IQ_ORBS, TOKE_TRACKER_ORB, COMMANDER_ORB]
            .filter((orb) => orb.id !== 'club-arena' && !hidden.includes(orb.id));
    }, [avatarUser?.id]);
    // The player's own pins and blue boxes, and the pages they opened by name.
    const { shortcuts, activity } = useHubShortcuts(avatarUser?.id ?? null, { sync: true, words });
    const recentWorldIds = useMemo(() => [...recentWorldOptions.map((orb) => orb.id), ...Object.keys(shortcuts.places).filter((id) => isRemembered(id) && !shortcuts.places[id].gone)], [recentWorldOptions, shortcuts.places]);
    const [editingShortcuts, setEditingShortcuts] = useState(false);
    // Shortcuts belong to an account, so a guest signs in first and lands back in the editor.
    const openShortcuts = () => {
        if (getAuthUserId()) setEditingShortcuts(true);
        else router.push('/auth/login?redirect=' + encodeURIComponent('/hub?panel=shortcuts'));
    };
    const openLatest = useRef(openShortcuts);
    openLatest.current = openShortcuts;
    useEffect(() => {
        const open = () => openLatest.current();
        window.addEventListener('hub-open-shortcuts', open);
        return () => window.removeEventListener('hub-open-shortcuts', open);
    }, []);
    const { cardIds: recentCardIds, heading: suggestedHeading, recentIds, recordVisit: recordRecentWorldVisit } = useRecentWorldVisits(recentWorldIds);
    const gamesFor = section || !isOn('live-games') ? null : avatarUser?.id;
    // The editor needs the player's clubs in every view, even where the strip is not shown.
    const liveGames = useHubGames(gamesFor ?? (editingShortcuts && isOn('live-games') ? avatarUser?.id : null), { ...shortcuts, review: Boolean(gamesFor) && shortcuts.right === 'auto' });
    const liveClubs = new Map<string, any>((liveGames?.clubs ?? []).map((club: any) => ['club:' + club.id, club]));
    const placeOf = (id: string): any => {
        const place = describePlace(id, shortcuts.places);
        const club = liveClubs.get(id);
        return place && {
            ...place, label: club?.name || place.label, image: club?.image ?? place.image ?? null, activity: activity[id],
            ...(leftClub(id, liveGames) ? { gone: true } : {}),
        };
    };
    const { events: nights } = usePokerNights(section ? null : avatarUser?.id, true);
    // Read once a visit, so the question does not leave the screen while it is being read.
    const [askTown] = useState(() => townQuestionDue());
    const games = gamesFor ? gamesStrip(liveGames, new Date(), {
        left: placeOf(shortcuts.left),
        right: shortcuts.right === 'none' ? 'none' : placeOf(shortcuts.right),
        words, language: display.language, askTown,
    }) : null;
    // One slot under the cards. A held seat, or a home game that is tonight or
    // needs an answer, comes first; a later home game yields to games running now.
    // Boxes the player chose yield only to a seat offer or a game under way.
    const night = nights?.[0];
    const nightCard = night && hubNightCard(night);
    const nextNight = night && (!games || (games.kind === 'arena' && !games.custom) || (!['seat', 'tournament'].includes(games.kind) && ((nightCard?.tonight && !games.custom) || night.queue === 'offered' || night.status === 'in_progress'))) ? night : undefined;
    // A pinned card opens like any card; a page, club or feature opens as a link.
    const cardFor = (id: string) => [...recentWorldOptions, ...POKER_IQ_ORBS].find((orb) => orb.id === id) ?? placeOf(id);
    const pinnedCards = shortcuts.pins.map(cardFor).filter(Boolean);
    const recentCards = rowIds(shortcuts.pins, recentCardIds).map(cardFor).filter(Boolean);
    const recentHeading = phrase(words, rowHeading(shortcuts.pins) ?? suggestedHeading);
    const customize = avatarUser?.id ? () => setEditingShortcuts(true) : null;

    // Fetch user profile data including avatar + Commander account detection via Supabase
    useEffect(() => {
        const fetchUserProfile = async () => {
            try {
                // 🛡️ BULLETPROOF: Use authUtils instead of getUser() to avoid AbortError
                const { getAuthUser } = await import('../lib/authUtils');
                const user = getAuthUser();

                if (user) {
                    // Mark user as authenticated immediately. This used to sit
                    // AFTER the two awaits below, so authentication state was
                    // gated on a profile query plus an API round-trip that it
                    // does not depend on.
                    setIsAuthenticated(true);
                    setOwnerOnlyHiddenIds(getOwnerOnlyHiddenCardIds(user?.id));

                    // PERF (2026-08-24): the profiles.avatar_url query that used
                    // to live here has been removed. AvatarContext already holds
                    // that value (and get-header-stats already fetched it for
                    // the header), so this was a third read of the same column
                    // on every hub load. It is now derived from context in the
                    // effect below.

                    // 🔑 Commander account detection — use server-side API to bypass RLS.
                    // PERF (2026-08-24): fire-and-forget. Nothing after this
                    // point in the effect depends on the answer; it only calls
                    // setHasCommanderAccount when it lands, which re-renders the
                    // carousel on its own.
                    if (!hasCommanderAccount) {
                        void (async () => {
                            try {
                                // Get access token from authUtils (same pattern as all Commander APIs)
                                const { getAccessToken } = await import('../lib/authUtils');
                                const token = getAccessToken();
                                if (!token) return;
                                const res = await fetch('/api/check-access', {
                                    headers: { 'Authorization': `Bearer ${token}` },
                                });
                                if (!res.ok) return;
                                const data = await res.json();
                                if (!data.hasAccess) return;
                                setHasCommanderAccount(true);
                                // Backfill localStorage so future visits are instant
                                try {
                                    localStorage.setItem('commander_staff', JSON.stringify({ role: 'owner', venue_id: data.venueIds?.[0] || '1' }));
                                    // Store tier for tier-gated sidebar
                                    if (data.tier) {
                                        const sub = JSON.parse(localStorage.getItem('commander_subscription') || '{}');
                                        sub.tier = data.tier;
                                        localStorage.setItem('commander_subscription', JSON.stringify(sub));
                                    }
                                    console.log('[WorldHub] Commander account detected via API');
                                } catch (e) { console.warn('[App] Handled exception:', e); }
                            } catch (e) {
                                console.warn('[WorldHub] Commander check failed (non-critical):', e);
                            }
                        })();
                    }

                    // Employee Portal removed — Work Schedule merged into Toke Tracker
                }
            } catch (e) {
                console.warn('Failed to fetch user profile:', e);
            }
        };
        fetchUserProfile();
    }, []);

    // PERF (2026-08-24): the avatar URL now comes from AvatarContext, which
    // already loaded it, instead of a dedicated profiles.avatar_url query on
    // every hub mount. AvatarContext resolves it from the profile row it
    // reads once, falling back to the auth user's metadata.
    useEffect(() => {
        const fromContext =
            (avatar as { imageUrl?: string } | null)?.imageUrl
            || (avatarUser as { user_metadata?: { avatar_url?: string } } | null)?.user_metadata?.avatar_url
            || null;
        // Always assign, including null. Guarding on truthiness meant a
        // REMOVED avatar stayed on screen until a full reload.
        setUserAvatarUrl(fromContext);
    }, [avatar, avatarUser]);

    // Handle buy diamonds click - navigate to store
    const handleBuyDiamonds = () => {
        console.log('Buy diamonds clicked - navigating to diamond store');
        router.push('/hub/diamond-store');
    };

    // Live Help state
    const liveHelp = useLiveHelp();

    // Keyboard shortcut for search (Ctrl+K / Cmd+K)
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
                e.preventDefault();
                setIsSearchOpen(prev => !prev);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    // Listen for Live Help open event from header button
    useEffect(() => {
        const handleOpenLiveHelp = () => {
            liveHelp.setIsOpen(true);
        };
        window.addEventListener('openLiveHelp', handleOpenLiveHelp);
        return () => window.removeEventListener('openLiveHelp', handleOpenLiveHelp);
    }, [liveHelp]);

    // Navigate to settings page
    const handleSettings = () => {
        console.log('Settings clicked - navigating to settings page');
        router.push('/hub/settings');
    };

    // ═══════════════════════════════════════════════════════════════════════
    // NAVIGATION HANDLERS — Use Next.js router for actual page navigation
    // ═══════════════════════════════════════════════════════════════════════

    // Handle logo click → Return to hub home
    const handleLogoClick = () => {
        console.log('Logo clicked - Returning to World Hub home');
        exitOrb();
        router.push('/hub');
    };

    // Handle main carousel card click → Navigate to that world page
    // Save a stable ID instead of a position. A late preference load can
    // remove the card or shift its index while the deck is already mounted.
    const accountId = avatarUser?.id ?? null;
    useWorldTour(!section ? 'poker' : null, accountId, !section && router.isReady && tutorialReady && introComplete && router.query?.guide !== 'club-commander');
    const entry = useMemo(() => ({
        id: hubReturnCard(section, accountId),
    }), [section, accountId, homeReset]);
    const [centred, setCentred] = useState(null);
    const requestedId = centred?.entry === entry ? centred.id : entry.id;
    const centredCardId = viewOrbs.find(card => card.id === requestedId)?.id ?? viewOrbs[0]?.id ?? null;
    const carouselKey = section
        ? JSON.stringify([section, accountId, ...viewOrbs.map(card => card.id)])
        : 'home-' + homeReset;
    const setCentredCardIndex = useCallback((index: number) => {
        // The spatial carousel reports an unbounded position.
        const n = viewOrbs.length;
        const id = n ? viewOrbs[((index % n) + n) % n].id : null;
        setCentred(previous => previous?.entry === entry && previous.id === id ? previous : { entry, id });
    }, [entry, viewOrbs]);
    const handleCarouselIndexChange = setCentredCardIndex;

    // Links such as the countdown and header also leave the deck. Capture the
    // outgoing entry once, before Next replaces it, never on each drag frame.
    const launchingCard = useRef<string | null>(null);
    useEffect(() => {
        if (!section) return;
        const remember = () => {
            rememberHubCard(section, launchingCard.current ?? centredCardId, accountId);
            launchingCard.current = null;
        };
        router.events.on('routeChangeStart', remember);
        return () => router.events.off('routeChangeStart', remember);
    }, [section, centredCardId, accountId, router.events]);

    const cardArt = (id: string) => [...viewOrbs, ...carouselOrbs, ...recentWorldOptions].find(orb => orb.id === id);
    const handleOrbSelect = (orbId: string, open = false) => {
        if (explaining && !open) {
            setExplained({ id: orbId, label: cardArt(orbId)?.label, open: () => handleOrbSelect(orbId, true) });
            return;
        }
        console.log(`Main card selected: ${orbId}`);
        triggerHaptic('heavy');
        const nextSection = getPortalSection(orbId);
        if (nextSection) {
            router.push({ pathname: '/hub', query: { ...router.query, section: nextSection } }, undefined, { shallow: true, scroll: false });
            return;
        }
        countNavigation('open', orbId, 'card');
        // Also covers keyboard activation without first swiping to the card.
        const selectedId = viewOrbs.some(card => card.id === orbId) ? orbId : centredCardId;
        selectOrb(orbId as any);

        const targetRoute = `/hub/${orbId}`;

        // Commander card -> Club Commander (standalone app on its own origin).
        // 2026-11-27 root-cause fix: this handler read
        // localStorage['smarter-poker-auth'].session.access_token, but
        // supabase-js v2 stores the session FLAT (access_token at the top
        // level), so the token was always undefined, the SSO hop never ran,
        // and every click landed on the Commander password form. It now asks
        // the SDK for the live session (refreshed if the access token is
        // stale) and hands it to the one-time SSO endpoint. Pinned by
        // __tests__/commander-orb-sso.test.mjs.
        if (orbId === 'club-commander') {
            rememberHubCard(section, selectedId, accountId);
            recordRecentWorldVisit(orbId);
            openClubCommander();
            return;
        }

        // Club Arena is a full SPA served via getServerSideProps — needs full page load
        if (orbId === 'club-arena') {
            window.location.href = '/hub/club-arena';
            return;
        }

        if (section) launchingCard.current = selectedId;

        // Toke Tracker card routes to dedicated hub page with 4 icon cards
        if (orbId === 'toke-tracker') {
            router.push('/hub/toke-tracker');
            return;
        }

        // Poker Near Me routes to the 12-icon lobby
        if (orbId === 'poker-near-me') {
            router.push('/hub/poker-near-me/lobby');
            return;
        }

        router.push(targetRoute);
    };

    // Handle HUD icon navigation
    const handleNavigate = (destination: string) => {
        console.log(`Navigating to: ${destination}`);
        triggerHaptic('light');
        // Map destination names to page routes
        const routeMap: Record<string, string> = {
            'profile': '/hub/social-media',
            'messages': '/hub/messenger',
            'notifications': '/hub/social-media?tab=notifications',
        };
        const route = routeMap[destination] || `/hub/${destination}`;
        router.push(route);
    };



    return (
        <>
            {/* NEW USER WELCOME MODAL — Shows once on first signup */}
            <NewUserWelcomeModal
                isOpen={showWelcomeModal}
                onClose={dismissWelcomeModal}
                userName={avatarUser?.user_metadata?.poker_alias || avatarUser?.user_metadata?.full_name || ''}
            />

            {/* EPIC CINEMATIC INTRO - Shows ONLY on login (Authentication Handshake Exception) */}
            <HubErrorBoundary name="Cinematic Intro" fallback={<></>}>
                {CinematicIntroComponent}
            </HubErrorBoundary>


            <div className={styles.shell} data-hub-world-shell data-upcoming={!!(nextNight || games)} data-explaining={explaining || undefined} style={{
                '--hub-guest-banner-height': `${guestBannerHeight}px`,
                position: 'fixed',
                top: 0,
                left: 0,
                width: '100vw',
                height: '100dvh',  // dvh = dynamic viewport height, eliminates white gap on mobile browsers
                background: 'linear-gradient(180deg, #0a0a12 0%, #050510 50%, #0a1218 100%)',
                overflow: 'visible',
                opacity: showIntro ? 0 : 1,
                transition: 'opacity 0.5s ease-out',
                pointerEvents: showIntro ? 'none' : 'auto',
            }}>
                {/* ═══════════════════════════════════════════════════════════════
                HEXAGON GRID FLOOR — Premium video game aesthetic
                ═══════════════════════════════════════════════════════════════ */}
                <div
                    style={{
                        position: 'absolute',
                        bottom: 0,
                        left: 0,
                        right: 0,
                        height: '50vh',
                        background: `
                        linear-gradient(180deg, transparent 0%, rgba(0, 212, 255, 0.03) 100%),
                        repeating-linear-gradient(
                            0deg,
                            transparent,
                            transparent 40px,
                            rgba(0, 212, 255, 0.05) 40px,
                            rgba(0, 212, 255, 0.05) 41px
                        ),
                        repeating-linear-gradient(
                            90deg,
                            transparent,
                            transparent 40px,
                            rgba(0, 212, 255, 0.05) 40px,
                            rgba(0, 212, 255, 0.05) 41px
                        )
                    `,
                        transform: 'perspective(500px) rotateX(60deg) translateY(50%)',
                        transformOrigin: 'center bottom',
                        zIndex: 1,
                        pointerEvents: 'none',
                    }}
                />

                {/* Volumetric light beam from top center */}
                <div
                    style={{
                        position: 'absolute',
                        top: 0,
                        left: '50%',
                        width: '60vw',
                        height: '70vh',
                        transform: 'translateX(-50%)',
                        background: 'radial-gradient(ellipse at top center, rgba(0, 212, 255, 0.08) 0%, transparent 60%)',
                        pointerEvents: 'none',
                        zIndex: 1,
                    }}
                />

                {/* ═══════════════════════════════════════════════════════════════
                3D SPATIAL LAYER — Camera for massive main card
                z-index: 5 puts cards ABOVE background but BELOW HUD (z-index: 10)
                ═══════════════════════════════════════════════════════════════ */}
                {explaining ? (
                    <HubWhatsThis picked={explained} art={cardArt(explained?.id)?.imageUrl} words={words} display={display}
                        onPick={(id, label, open) => setExplained({ id, label, open })}
                        onOpen={() => { const open = explained?.open; flushSync(stopExplaining); open?.(); }}
                        onClose={stopExplaining} />
                ) : (
                    <HubTools view={hubView} onView={isOn('views') ? chooseView : undefined} onSearch={isOn('search') ? () => setIsSearchOpen(true) : undefined} onExplain={isOn('whats-this') ? () => setExplaining(true) : undefined} words={words} display={display} />
                )}
                {hubView !== 'carousel' && (section ? viewOrbs : carouselOrbs).length > 0 ? (
                    <HubCardGrid key={viewKey} section={viewKey} orbs={section ? viewOrbs : carouselOrbs} simple={hubView === 'simple'} words={words} display={display} games={games} pins={section ? [] : pinnedCards} onCustomize={section ? null : customize} onOrbSelect={handleOrbSelect} onExplore={isOn('search') ? () => setIsSearchOpen(true) : undefined} />
                ) : <>
                <div
                    ref={carouselStage}
                    className={styles.carouselStage}
                    role="region"
                    aria-label={section ? HUB_SECTION_PORTALS[section].label : 'World Hub'}
                    tabIndex={-1}
                    data-hub-carousel-stage
                    data-hub-section={viewKey}
                >
                {viewOrbs.length === 0 ? (
                    <div className={styles.emptySection}>
                        <p>All Cards In This Section Are Hidden.</p>
                        {onOpenCardCustomizer && <button type="button" onClick={onOpenCardCustomizer}>Customize My Hub</button>}
                    </div>
                ) : (
                <HubErrorBoundary name="3D Canvas Engine" fallback={<HubCardNavigation key={carouselKey} returnCardId={centredCardId} orbs={viewOrbs} portalLayout={!section} onOrbSelect={handleOrbSelect} onActiveIndexChange={setCentredCardIndex} />}>
                    {graphicsAvailable ? <Canvas
                        style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', zIndex: 5 }}
                        dpr={[1, 2]}
                        camera={{ position: [0, 0, 24], fov: 60 }}
                        gl={{
                            antialias: true,
                            powerPreference: 'high-performance',
                            outputColorSpace: THREE.SRGBColorSpace,
                            toneMapping: THREE.ACESFilmicToneMapping,
                            toneMappingExposure: 1.1,
                            alpha: true,
                        }}
                    >
                        <Suspense fallback={<LoadingFallback />}>
                            {/* Premium Lighting — Cyan/Blue/Green palette only */}
                            <ambientLight intensity={0.4} />
                            <pointLight position={[0, 12, 15]} intensity={2.5} color="#ffffff" />
                            <pointLight position={[-15, 5, 8]} intensity={0.3} color="#ffffff" />
                            <pointLight position={[15, 5, 8]} intensity={0.3} color="#ffffff" />
                            <pointLight position={[0, -10, 10]} intensity={0.2} color="#ffffff" />
                            <spotLight
                                position={[0, 20, 12]}
                                angle={0.5}
                                penumbra={0.6}
                                intensity={1.5}
                                color="#ffffff"
                            />
                            {/* Rim light from behind */}
                            <directionalLight
                                position={[0, 5, -15]}
                                intensity={0.4}
                                color="#ffffff"
                            />

                            {/* Launch Pad Animation */}
                            {/* LaunchPad disabled - no cinematic intro except on login */}
                            {/* <LaunchPad isActive={isLaunching} onBurst={onBurst} /> */}

                            {/* Card Carousel with Snap */}
                            <CarouselEngine
                                key={carouselKey}
                                returnCardId={centredCardId}
                                portalLayout={!section}
                                onOrbSelect={handleOrbSelect}
                                // Card zero is Arena at home and the first visible leaf in a section.
                                initialIndex={0}
                                onIndexChange={handleCarouselIndexChange}
                                isIntroComplete={isIntroComplete}
                                orbs={viewOrbs}
                                isMobile={isMobile}
                                stepRef={carouselStep}
                            />
                        </Suspense>
                    </Canvas> : <HubCardNavigation key={carouselKey} returnCardId={centredCardId} orbs={viewOrbs} portalLayout={!section} onOrbSelect={handleOrbSelect} onActiveIndexChange={setCentredCardIndex} />}
                    {graphicsAvailable && (
                        <SpatialCarouselControls
                            index={Math.max(0, viewOrbs.findIndex(orb => orb.id === centredCardId))}
                            total={viewOrbs.length}
                            label={viewOrbs.find(orb => orb.id === centredCardId)?.label}
                            onStep={direction => carouselStep.current?.(direction)}
                        />
                    )}
                    {graphicsAvailable && (
                        <nav className={styles.keyboardWorlds} aria-label="World Hub destinations">
                            {viewOrbs.map(orb => (
                                <button key={orb.id} type="button" onClick={() => handleOrbSelect(orb.id)}>
                                    {orb.label}
                                </button>
                            ))}
                        </nav>
                    )}
                </HubErrorBoundary>
                )}
                <HubErrorBoundary name="Nightly Countdown Plate" fallback={<></>}>
                    <NightlyHubCountdown active={centredCardId === 'trivia'} />
                </HubErrorBoundary>
                {/* First Match Free (2026-12-22): above the centred Trivia card, only
                    for a signed-in account the server's PvP quote says is eligible. */}
                <HubErrorBoundary name="First Match Free Badge" fallback={<></>}>
                    <HubFirstMatchFreeBadge active={centredCardId === 'trivia'} accountKey={accountId} />
                </HubErrorBoundary>
                </div>

                <RecentWorldCards cards={recentCards} onOrbSelect={handleOrbSelect} heading={recentHeading} upcoming={nextNight} games={games} onCustomize={customize} editText={phrase(words, 'cutEdit')} editLabel={phrase(words, 'cutTitle')} goneText={phrase(words, 'cutGone')} openText={phrase(words, 'openIt')} gamesLabel={phrase(words, 'gGames')} />
                {isOn('search') && <ExploreButton onClick={() => setIsSearchOpen(true)} words={words} />}
                </>}


                {/* Keyframe animations for shine, pedestal, and holographic inner effects */}
                <style dangerouslySetInnerHTML={{ __html: `
                @keyframes pedestalPulse {
                    0%, 100% { opacity: 0.6; transform: translateX(-50%) rotateX(75deg) scale(1); }
                    50% { opacity: 1; transform: translateX(-50%) rotateX(75deg) scale(1.05); }
                }
                @keyframes shineFlash {
                    0% { opacity: 0; transform: translate(-50%, -50%) scale(0.5); }
                    50% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
                    100% { opacity: 0; transform: translate(-50%, -50%) scale(1.5); }
                }
                /* Holographic inner image floating - each card gets unique animation */
                @keyframes holoFloat0 {
                    0%, 100% { transform: translate(0, 0) rotateX(0deg) rotateY(0deg) scale(1); }
                    25% { transform: translate(2%, 1%) rotateX(3deg) rotateY(-2deg) scale(1.02); }
                    50% { transform: translate(-1%, 2%) rotateX(-2deg) rotateY(3deg) scale(1); }
                    75% { transform: translate(-2%, -1%) rotateX(2deg) rotateY(-1deg) scale(1.01); }
                }
                @keyframes holoFloat1 {
                    0%, 100% { transform: translate(0, 0) rotateX(0deg) rotateY(0deg) scale(1); }
                    25% { transform: translate(-2%, 2%) rotateX(-3deg) rotateY(2deg) scale(1.01); }
                    50% { transform: translate(2%, -1%) rotateX(2deg) rotateY(-3deg) scale(1.02); }
                    75% { transform: translate(1%, 1%) rotateX(-1deg) rotateY(2deg) scale(1); }
                }
                @keyframes holoFloat2 {
                    0%, 100% { transform: translate(0, 0) rotateX(0deg) rotateY(0deg) scale(1); }
                    25% { transform: translate(1%, -2%) rotateX(2deg) rotateY(3deg) scale(1.02); }
                    50% { transform: translate(-2%, 1%) rotateX(-3deg) rotateY(-2deg) scale(1); }
                    75% { transform: translate(2%, 2%) rotateX(1deg) rotateY(-3deg) scale(1.01); }
                }
                @keyframes holoFloat3 {
                    0%, 100% { transform: translate(0, 0) rotateX(0deg) rotateY(0deg) scale(1); }
                    25% { transform: translate(-1%, 1%) rotateX(-2deg) rotateY(-3deg) scale(1.01); }
                    50% { transform: translate(2%, 2%) rotateX(3deg) rotateY(2deg) scale(1.02); }
                    75% { transform: translate(-2%, -2%) rotateX(-1deg) rotateY(1deg) scale(1); }
                }
                @keyframes holoFloat4 {
                    0%, 100% { transform: translate(0, 0) rotateX(0deg) rotateY(0deg) scale(1); }
                    25% { transform: translate(2%, -1%) rotateX(3deg) rotateY(2deg) scale(1); }
                    50% { transform: translate(-1%, -2%) rotateX(-2deg) rotateY(-3deg) scale(1.01); }
                    75% { transform: translate(1%, 2%) rotateX(2deg) rotateY(1deg) scale(1.02); }
                }
                @keyframes holoFloat5 {
                    0%, 100% { transform: translate(0, 0) rotateX(0deg) rotateY(0deg) scale(1); }
                    25% { transform: translate(-2%, -1%) rotateX(-1deg) rotateY(3deg) scale(1.02); }
                    50% { transform: translate(1%, 2%) rotateX(2deg) rotateY(-2deg) scale(1); }
                    75% { transform: translate(2%, -2%) rotateX(-3deg) rotateY(-1deg) scale(1.01); }
                }
                /* Light sweep animation */
                @keyframes lightSweep {
                    0%, 100% { left: -100%; opacity: 0; }
                    40% { opacity: 0; }
                    50% { left: 50%; opacity: 1; }
                    60% { opacity: 0; }
                    100% { left: 200%; opacity: 0; }
                }
                /* Hide scrollbar for mobile footer */
                div::-webkit-scrollbar {
                    display: none;
                }
            `}} />

                {/* ═══════════════════════════════════════════════════════════════
                CIRCUIT BRAIN BACKGROUND OVERLAY
                ═══════════════════════════════════════════════════════════════ */}
                <div
                    style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: '100%',
                        backgroundImage: `url('/circuit-brain-bg.webp')`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                        opacity: 0.2,
                        zIndex: 2,
                        pointerEvents: 'none',
                    }}
                />

                {/* Subtle vignette overlay for cinematic feel */}
                <div
                    style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: '100%',
                        background: 'radial-gradient(ellipse at center, transparent 40%, rgba(0, 0, 0, 0.4) 100%)',
                        zIndex: 3,
                        pointerEvents: 'none',
                    }}
                />

                {/* ═══════════════════════════════════════════════════════════════
                NEURON LIGHTS — Subtle traveling pulses along circuit paths
                ═══════════════════════════════════════════════════════════════ */}
                <HubErrorBoundary name="Neuron Lights" fallback={<></>}>
                    <NeuronLights />
                </HubErrorBoundary>

                {/* ═══════════════════════════════════════════════════════════════
                HUD OVERLAY LAYER — All interactive UI elements
                z-index: 10 ensures cards and UI are ABOVE background/neurons
                NOTE: TOP BAR REMOVED - Using UniversalHeader from pages/hub/index.js
                ═══════════════════════════════════════════════════════════════ */}
                <div className="hud-overlay" style={{ zIndex: 10 }}>
                    {/* TOP BAR is now provided by UniversalHeader in pages/hub/index.js */}

                    {/* WELCOME BACK REMOVED — was showing hardcoded mock username */}

                    {/* ═══════════════════════════════════════════════════════════════
                    STREAK POPUP — Subtle toast that appears and fades
                    ═══════════════════════════════════════════════════════════════ */}
                    <HubErrorBoundary name="Streak Popup" fallback={<></>}>
                        <StreakPopup />
                    </HubErrorBoundary>


                </div>

                {/* ═══════════════════════════════════════════════════════════════
                OVERLAYS — Search, Live Help (highest z-index)
                ═══════════════════════════════════════════════════════════════ */}
                <HubErrorBoundary name="Search Overlay" fallback={<></>}>
                    <SearchOverlay isOpen={isSearchOpen} onClose={closeSearch} panel={openPanel} startQuery={startQuery} onExplain={() => setExplaining(true)} />
                </HubErrorBoundary>

                {editingShortcuts && avatarUser?.id && (
                    <HubErrorBoundary name="My Shortcuts" fallback={<></>}>
                        <HubShortcutsPanel userId={avatarUser.id} clubs={liveGames?.clubs ?? null} manages={Boolean(liveGames?.requests)} recentIds={recentIds} words={words} display={display} onClose={() => setEditingShortcuts(false)} />
                    </HubErrorBoundary>
                )}

                {/* Live Help Panel - DISABLED per user request (no Jarvis/Geeves popups)
                <LiveHelpPanel
                    isOpen={liveHelp.isOpen}
                    onClose={() => liveHelp.setIsOpen(false)}
                    messages={liveHelp.messages}
                    currentAgent={liveHelp.currentAgent}
                    isAgentTyping={liveHelp.isAgentTyping}
                    inputValue={liveHelp.inputValue}
                    onInputChange={liveHelp.setInputValue}
                    onSendMessage={liveHelp.sendMessage}
                    onSwitchAgent={liveHelp.switchAgent}
                />
                */}
            </div>
        </>
    );
}
