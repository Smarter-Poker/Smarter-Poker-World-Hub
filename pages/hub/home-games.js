import useOriginPicker from '../../src/components/poker-near-me/useOriginPicker';
import { areaName, manualOnly, manualArea } from '../../src/lib/poker-near-me/manualOrigin.mjs';
import { savedDiscovery } from '../../src/lib/poker-near-me/localDiscovery.mjs';
/**
 *  HOME GAMES - Find Poker Home Games Near You
 *  Same layout as Poker Near Me but filtered to home games only.
 */

import HomeGameTravel from '../../src/components/home-games/HomeGameTravel';
import ImportedHomeGames from '../../src/components/home-games/ImportedHomeGames';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import HostReliabilityChip from '../../src/components/home-games/HostReliabilityChip';
import { viewerHeaders } from '../../src/lib/home-games/viewerHeaders.mjs';
import SEOHead from '../../src/components/seo/SEOHead';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';

import { HOME_GAMES_FAQS as HOME_GAMES_DISCOVERY_FAQS, HOME_GAMES_INTRO } from '../../src/content/seo/discoveryFeatureCopy.mjs';

const HOME_GAMES_FAQS = HOME_GAMES_DISCOVERY_FAQS;

// AEO phase 3 (2026-09-17): 4,942 server-rendered words, the largest page
// on the site, and no structured data at all.
const HOME_GAMES_SCHEMA = hubProductSchema({
    path: '/hub/home-games',
    name: 'Smarter.Poker Home Games',
    description:
        'Find Private Poker Home Games Near You, Join The Local Community, Or Host Your Own With Invites, Seating And Results Handled For You. Free To Play. No Buy-In Necessary.',
    trail: [['Hub', '/hub'], ['Home Games', '/hub/home-games']],
    faqs: HOME_GAMES_FAQS,
});
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';
import { useNightDirectory, NightBadges, SavedHomeSearch } from '../../src/components/home-games/NightDirectory';
// One definition of the discovery request, the directory row and the directory
// filters, shared with the server's saved search alerts.
import LookingForGame from '../../src/components/home-games/LookingForGame';
import { coarsePoint, discoveryParams, directoryRow, uniqueGroups, directoryFilter, DISCOVERY_MAX_PAGES } from '../../src/lib/home-games/savedSearchMatch.mjs';
import { activeFilters, applyPrompt, directoryPath, directoryQuery, DIRECTORY_OWNED_KEYS, readDirectoryQuery, readSearchPrompt, removeFilter, toggleNight } from '../../src/lib/home-games/searchFilters.mjs';
import { matchReasons } from '../../src/lib/home-games/matchReasons.mjs';
import HomeGameCompare, { buyinLabel, COMPARE_ANCHOR, COMPARE_LIMIT } from '../../src/components/home-games/HomeGameCompare';
import HomeGameQuickFilters from '../../src/components/home-games/HomeGameQuickFilters';
import PokerNearMeRecentRail from '../../src/components/poker-near-me/PokerNearMeRecentRail';
import { viewerTimeZone } from '../../src/lib/poker-near-me/pnmToday.mjs';
import { useAvatar } from '../../src/contexts/AvatarContext';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../src/components/poker-near-me/PokerNearMeFamilyNav';
import SkipToMainLink from '../../src/components/poker-near-me/SkipToMainLink';
import useDistanceUnit from '../../src/hooks/useDistanceUnit';
import { formatDistance, formatRadiusOption } from '../../src/lib/poker-near-me/constants.mjs';
import PnmImageHeader from '../../src/components/poker-near-me/PnmImageHeader';
import HamburgerMenu from '../../src/components/ui/HamburgerMenu';
import { getVenueFavorites, addVenueFavorite, removeVenueFavorite } from '../../src/services/pokerNearMeFavorites';
import useTrainingBus from '../../src/hooks/useTrainingBus';
// LocationEnableModal owns its full-screen chrome and close-control clearance
// with env(safe-area-inset-top, 0px) inside the shared accessible dialog.
import LocationEnableModal from '../../src/components/ui/LocationEnableModal';

const VenueMap = dynamic(() => import('../../src/components/poker-near-me/VenueMap'), { ssr: false });
import { MapErrorBoundary } from '../../src/components/poker-near-me/VenueMap';
import NearestRooms from '../../src/components/poker-near-me/NearestRooms';
import HostHomeGameButton from '../../src/components/poker-near-me/HostHomeGameButton';
import { HOME_GAME_CREATE } from '../../src/lib/home-games/signupIntent.mjs';
import {
    PokerNearMeConsoleIcon,
    PokerNearMePanelShell,
} from '../../src/components/poker-near-me/PokerNearMeConsole';
import { homeGameUrl } from '../../src/lib/home-games/urls';
import { parsePlace, US_STATES_BY_CODE } from '../../src/lib/home-games/locationUtils';
import HubPageSummary from '../../src/components/seo/HubPageSummary';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import HomeGameSeoFooterKit, { MoreDetails } from '../../src/components/home-games/HomeGameSeoFooterKit';
import HomeGameMatchmakerCard from '../../src/components/commander/home-games/HomeGameMatchmakerCard';

const PAGE_SIZE = 12;
const SEARCH_PAUSE_MS = 350;
const NO_FILTERS = { radius: 'Any', gameType: 'all', format: 'all', selectedState: 'all' };

// ═══════════════════════════════════════════════════════════════════
// HomeGameCard - venue-card density pattern (redesigned 2026-05-12).
// Old design: a flat 16:9 fallback cover dominated the card and the
// adapter stripped default_game_type/stakes/frequency/typical_day/
// time/buyin/games_hosted before they reached the card, so the body
// had nothing to show. New design mirrors the poker-near-me venue
// card: compact 48x48 avatar + name + host + city/state header,
// optional NEXT GAME status row when scheduled, two-column STAKES |
// SCHEDULE grid, member/follower/games-hosted footer with a Details
// action. Cover photo (when uploaded) renders as a thin 90px banner
// instead of the 16:9 dominant area. All data comes from
// /api/public/home-games/discover.
// ═══════════════════════════════════════════════════════════════════
function HomeGameCard({ planning, game, onCamera, venue, onNavigate, onFavorite, isFavorited, favoriteRequiresSignIn = false, reasons, isCompared, compareFull, compareReady, onCompare }) {
    const distanceUnit = useDistanceUnit();
    // ── Format helpers ──────────────────────────────────────────────
    const formatTime = (t) => {
        if (!t) return null;
        const parts = String(t).split(':');
        const h = parseInt(parts[0], 10);
        const m = parseInt(parts[1] || '0', 10);
        if (isNaN(h)) return null;
        const isPM = h >= 12;
        const h12 = h % 12 === 0 ? 12 : h % 12;
        return `${h12}:${String(m).padStart(2, '0')} ${isPM ? 'PM' : 'AM'}`;
    };
    const formatDays = (d) => {
        if (!d) return null;
        const map = { monday: 'MON', tuesday: 'TUE', wednesday: 'WED', thursday: 'THU', friday: 'FRI', saturday: 'SAT', sunday: 'SUN' };
        return String(d).split(',')
            .map(x => map[x.trim().toLowerCase()] || x.trim().slice(0, 3).toUpperCase())
            .join('/');
    };
    // ── Derived values ──────────────────────────────────────────────
    const stakesLine = [
        venue.games_offered?.length ? venue.games_offered.join(' · ') : venue.default_game_type ? venue.default_game_type.toUpperCase() : '',
        venue.default_stakes || '',
    ].filter(Boolean).join(' ');
    // The same amounts the Max Buy-In filter reads.
    const buyinLine = buyinLabel(venue);
    const daysLine = formatDays(venue.typical_day);
    const timeLine = formatTime(venue.typical_time);
    const nextTimeLine = formatTime(venue.next_game_time);
    const freqLabel = venue.frequency
        ? venue.frequency.charAt(0).toUpperCase() + venue.frequency.slice(1)
        : null;
    const nextGameDate = venue.next_game_date
        ? new Date(venue.next_game_date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
        : null;
    const seatsLeft = venue.next_game_seats_left;
    const isFull = seatsLeft === 0;
    const hasSeats = seatsLeft != null && seatsLeft > 0;
    const hasNextGame = !!nextGameDate;
    const seatLink = hasNextGame && venue.slug && venue.next_game_id && !venue.next_game_rsvp_closed
        ? homeGameUrl({ slug: venue.slug, seat_event_id: venue.next_game_id }) : null;

    // ── Handlers ────────────────────────────────────────────────────
    const handleCardClick = (e) => {
        if (e?.target?.closest?.('button, a')) return;
        if (onNavigate) onNavigate();
    };
    const handleKey = (e) => {
        if (e.target === e.currentTarget && e.key === 'Enter') {
            e.preventDefault();
            if (onNavigate) onNavigate();
        }
    };

    return (
        <PokerNearMePanelShell
            as="article"
            className="hgd-card"
            bodyClassName="hgd-card__surface"
            tabIndex={0}
            role="link"
            aria-label={`Open ${venue.name || 'Home Game'} Details`}
            onClick={handleCardClick}
            onKeyDown={handleKey}
        >
            {venue.cover_url && (
                <figure className="hgd-card__cover">
                    <img src={venue.cover_url} alt="" loading="lazy" />
                </figure>
            )}

            <header className="hgd-card__header">
                <div className="hgd-card__avatar" aria-hidden="true">
                    {venue.avatar_url ? (
                        <img src={venue.avatar_url} alt="" loading="lazy" />
                    ) : (
                        <span>{(venue.name || 'H').charAt(0)}</span>
                    )}
                </div>
                <div className="hgd-card__identity">
                    <h3 title={venue.name}>{venue.name}</h3>
                    <p>{venue.host_display_name ? `Hosted By ${venue.host_display_name}` : 'Home Game'}</p>
                    <div className="hgd-card__location">
                        <PokerNearMeConsoleIcon name="location" />
                        <span>{venue.city || ''}{venue.state ? `, ${venue.state}` : ''}</span>
                        <strong>Home Game</strong>
                    </div>
                </div>
                <div className="hgd-card__commands">
                    {venue.distance_miles != null && (
                        <span className="hgd-card__distance">
                            <PokerNearMeConsoleIcon name="directions" />
                            {formatDistance(venue.distance_miles, distanceUnit) || `${Math.round(Number(venue.distance_miles))} mi`}
                        </span>
                    )}
                    {onFavorite && (
                        <button
                            type="button"
                            className={`hgd-icon-button${isFavorited ? ' is-active' : ''}`}
                            onClick={(e) => { e.stopPropagation(); onFavorite(e); }}
                            aria-label={favoriteRequiresSignIn
                                ? 'Sign In To Save Home Game'
                                : isFavorited ? 'Remove From Saved Home Games' : 'Save Home Game'}
                            aria-pressed={isFavorited}
                        >
                            <PokerNearMeConsoleIcon name="saved" />
                        </button>
                    )}
                </div>
            </header>

            {hasNextGame && (
                <div className="hgd-card__next-game">
                    <PokerNearMeConsoleIcon name="calendar" />
                    <div>
                        <span>{planning ? 'Next Match' : 'Next Game'}{venue.next_game_format === 'tournament' ? ' · Tournament' : ''}</span>
                        <strong>{nextGameDate}{nextTimeLine ? ` · ${nextTimeLine}` : ''}</strong>
                        {planning && venue.next_game_zone ? <small>{venue.next_game_zone.replaceAll('_', ' ')}</small> : null}
                        {venue.next_game_title ? <small>{venue.next_game_title}</small> : null}
                        {venue.next_game_format === 'tournament' && (Number(venue.next_game_starting_stack) > 0 || venue.next_game_structure) ? (
                            <small>
                                {[
                                    Number(venue.next_game_starting_stack) > 0 ? `${Number(venue.next_game_starting_stack).toLocaleString()} Chips` : null,
                                    venue.next_game_structure || null,
                                ].filter(Boolean).join(' · ')}
                            </small>
                        ) : null}
                    </div>
                    {hasSeats ? <b>{seatsLeft} Seat{seatsLeft === 1 ? '' : 's'} Left</b> : null}
                    {isFull ? <b className="is-full">Full</b> : null}
                </div>
            )}

            <div className="hgd-card__facts">
                <section>
                    <span>Stakes</span>
                    <strong>{stakesLine || 'Not Listed'}</strong>
                    {buyinLine ? <small>Buy-In {buyinLine}</small> : null}
                    {venue.max_players ? <small>{venue.max_players} Max Players</small> : null}
                </section>
                <section>
                    <span>Typical Schedule</span>
                    <strong>{freqLabel || 'On Demand'}</strong>
                    {daysLine ? <small>{daysLine}</small> : null}
                    {timeLine ? <small>{timeLine}</small> : null}
                </section>
            </div>

            {reasons.length > 0 && <p className="hgd-card__reasons"><strong>Why This Fits:</strong> {reasons.join(' · ')}</p>}
            <HostReliabilityChip reliability={venue.host_reliability} />
            <NightBadges game={game} compact onCamera={onCamera} />
            <footer className="hgd-card__footer">
                <div className="hgd-card__stats">
                    <span><strong>{venue.member_count || 0}</strong> {venue.member_count === 1 ? 'Member' : 'Members'}</span>
                    <span><strong>{venue.saves_count || 0}</strong> {venue.saves_count === 1 ? 'Follower' : 'Followers'}</span>
                    {venue.games_hosted > 0 ? <span><strong>{venue.games_hosted}</strong> Hosted</span> : null}
                </div>
                <button
                    type="button"
                    className="hgd-chip"
                    aria-pressed={isCompared}
                    aria-label={(isCompared ? 'Remove From Comparison: ' : 'Compare ') + venue.name}
                    disabled={!isCompared && compareFull}
                    onClick={(e) => { e.stopPropagation(); onCompare(); }}
                >
                    {isCompared ? 'Comparing' : 'Compare'}
                </button>
                {isCompared && compareReady && <a className="hgd-chip" href={'#' + COMPARE_ANCHOR} onClick={(e) => e.stopPropagation()}>View Comparison</a>}
                <button
                    type="button"
                    className="hgd-painted-button hgd-painted-button--secondary hgd-card__details"
                    onClick={(e) => { e.stopPropagation(); if (onNavigate) onNavigate(seatLink); }}
                >
                    <PokerNearMeConsoleIcon name="more" />
                    <span>{seatLink ? 'View Seats' : 'Details'}</span>
                </button>
            </footer>
        </PokerNearMePanelShell>
    );
}

// ═══════════════════════════════════════════════════════════════════
// Mock seed data removed. Real home games are now loaded from
// /api/public/home-games/discover which joins commander_home_groups
// with social_pages. See migration unify_home_games_with_social_pages.
// ═══════════════════════════════════════════════════════════════════

export default function HomeGamesPage() {
    const distanceUnit = useDistanceUnit();
    const router = useRouter();
    const { user } = useAvatar();
    useTrainingBus();
    const userId = user?.id;

    // Data states
    const [venues, setVenues] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [loadRevision, setLoadRevision] = useState(0);
    // What is in the box, and what the directory is searching for. Typing
    // changes the first; the second follows after a short pause.
    const [searchText, setSearchText] = useState('');
    const [searchQuery, applySearch] = useState('');
    const setSearchQuery = value => { setSearchText(value); applySearch(value); };
    const [savedOnly, setSavedOnly] = useState(false);
    const [compareRows, setCompareRows] = useState([]);
    const [homeLocation, setUserLocation] = useState(null);
    const [gpsLoading, setGpsLoading] = useState(false);
    const [gpsLocationLabel, setGpsLocationLabel] = useState(null);
    const savedSearchPanel=useRef(null);
    const [displayCount, setDisplayCount] = useState(PAGE_SIZE);
    const [sortBy, setSortBy] = useState('default');
    const [favorites, setFavorites] = useState({});

    // audit F-12: getVenueFavorites was imported but never called, so this
    // map stayed empty for the whole session - every heart rendered unfilled
    // even for venues the user had already favourited, and tapping one
    // re-added a duplicate instead of toggling it off. Hydrate on sign-in.
    useEffect(() => {
        if (!userId) { setFavorites({}); return; }
        let cancelled = false;
        (async () => {
            try {
                const rows = await getVenueFavorites(userId);
                if (cancelled) return;
                const map = {};
                for (const r of rows || []) {
                    // Key must match toggleFavorite's: 'venue-' + venueId.
                    // Use venue_id ONLY - r.id is the favourite row's own PK
                    // and would build a key that never matches a venue.
                    if (r.venue_id != null) map['venue-' + r.venue_id] = true;
                }
                setFavorites(map);
            } catch (e) {
                console.warn('[home-games] favorites hydrate failed:', e?.message || e);
            }
        })();
        return () => { cancelled = true; };
    }, [userId]);
    const [showLocationModal, setShowLocationModal] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);

    // Filters
    const [filters, setFilters] = useState(NO_FILTERS);
    const night = useNightDirectory(venues, userId, sortBy === 'default' ? 'recommended' : 'preserve');
    // A sentence ("PLO in Austin tonight") is offered as filters, not searched as a name.
    const prompt = useMemo(() => {
        const read = readSearchPrompt(searchText);
        return read.sentence || (read.facts && !parsePlace(searchText)) ? read : null;
    }, [searchText]);
    useEffect(() => {
        if (searchText === searchQuery || prompt?.sentence) return;
        const timer = setTimeout(() => applySearch(searchText), SEARCH_PAUSE_MS);
        return () => clearTimeout(timer);
    }, [searchText, searchQuery, prompt]);
    const applySentence = () => {
        const next = applyPrompt(prompt, filters, night.prefs, viewerTimeZone());
        setFilters(next.filters);
        night.setPrefs(next.prefs);
        setSearchQuery('');
        setDisplayCount(PAGE_SIZE);
    };
    const planning = filters.tripCity != null;
    const userLocation = filters.tripCity ? null : homeLocation;
    const homeRadius = useRef('Any');
    useEffect(() => {
        if (!filters.tripCity) homeRadius.current = filters.radius;
    }, [filters.tripCity, filters.radius]);
    const [urlHydrated, setUrlHydrated] = useState(false);

    // Hydrate shareable filter parameters from URL on initial readiness.
    // Using React state (not a ref) guarantees the sync effect below runs
    // ONLY after the hydrated filter state commits, preventing mount clobber.
    useEffect(() => {
        if (urlHydrated || !router?.isReady) return;
        const q = router.query || {};
        const asked = typeof q.radius === 'string' && (q.radius === 'Any' || Number(q.radius) > 0) ? q.radius : '';
        const radius = (manualOnly() && savedDiscovery()?.radius) || asked || savedDiscovery()?.radius || 'Any';
        const linked = readDirectoryQuery(q, { radius, zone: viewerTimeZone() });
        homeRadius.current = radius;
        setFilters(linked.filters);
        night.setPrefs(linked.prefs);
        setSortBy(linked.sortBy);
        setSavedOnly(linked.savedOnly);
        if (linked.search) setSearchQuery(linked.search);
        setUrlHydrated(true);
    }, [urlHydrated, router?.isReady, router?.query]);

    // Sync active home-game filters into URL query string (shallow),
    // preserving unrelated query params (utm_*, ref, etc.).
    useEffect(() => {
        if (!urlHydrated || !router?.isReady || typeof router?.replace !== 'function') return;
        const currentQuery = router.query || {};
        const nextQuery = directoryQuery({ filters, search: searchQuery, sortBy, prefs: night.prefs, savedOnly });
        const changed = DIRECTORY_OWNED_KEYS.some((k) => String(currentQuery[k] ?? '') !== String(nextQuery[k] ?? ''));
        if (!changed) return;
        Object.keys(currentQuery).forEach((k) => {
            if (!DIRECTORY_OWNED_KEYS.includes(k)) nextQuery[k] = currentQuery[k];
        });
        router.replace({ pathname: '/hub/home-games', query: nextQuery }, undefined, { shallow: true }).catch(() => {});
    }, [urlHydrated, filters, night.prefs, sortBy, searchQuery, savedOnly]);
    // Where sign-in returns to: this same search.
    const returnPath = directoryPath({ filters, search: searchQuery, sortBy, prefs: night.prefs, savedOnly });

    // Revalidate after a network outage or a restored tab. A background
    // directory must not keep inviting players to a paused listing.
    useEffect(() => {
        if (typeof document === 'undefined') return;
        const refresh = () => { if (!document.hidden) setLoadRevision(value=>value+1); };
        const restored = event => { if (event.persisted) refresh(); };
        document.addEventListener('visibilitychange', refresh);
        window.addEventListener('online', refresh);
        window.addEventListener('pageshow', restored);
        return () => {
            document.removeEventListener('visibilitychange', refresh);
            window.removeEventListener('online', refresh);
            window.removeEventListener('pageshow', restored);
        };
    }, []);
    const tripGame = planning && filters.gameType;
    const tripFormat = planning && filters.format;
    // Load home games from the unified public discovery API. This hits
    // /api/public/home-games/discover which joins commander_home_groups
    // with their social_pages (auto-created by the unify migration).
    // Each result carries lat/lng (if set), slug (canonical URL), and
    // the next upcoming session for inline RSVP teasers.
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const ac = new AbortController();
        setLoading(true);
        setLoadError('');

        // audit H-1: this used to request `?limit=100` with NO lat/lng and a
        // `[]` dep array. Without coordinates discover takes its non-GPS
        // branch - order by member_count, limit 100 - so the page was a
        // NATIONAL TOP-100 LIST that was then filtered client-side. A user in
        // a small market whose local game is not in the national top 100 saw
        // "0 Home Games Found" at any radius, and the State dropdown
        // contradicted /hub/home-games/in/[state], which queries the DB
        // directly. GPS was acquired later but never triggered a refetch.
        //
        // Same fix already shipped in PodHomeGames; it was never applied here.
        const params = new URLSearchParams(discoveryParams({ filters, search: searchQuery }, userLocation, { keepRadius: manualOnly() }));
        setDisplayCount(PAGE_SIZE);

        (async () => {
            const rows = [];
            let offset = 0;
            let hasMore = true;
            let pageCount = 0;
            while (hasMore && pageCount < DISCOVERY_MAX_PAGES) {
                params.set('offset', String(offset));
                const response = await fetch(
                    `/api/public/home-games/discover?${params.toString()}`,
                    { signal: ac.signal, credentials: 'omit', cache: 'no-store', headers: viewerHeaders() },
                );
                const json = await response.json();
                if (ac.signal.aborted) return;
                if (!response.ok || json?.success !== true || !Array.isArray(json.groups)) {
                    throw new Error(json?.error || `Discover Failed (${response.status})`);
                }
                const pageRows = Array.isArray(json.groups) ? json.groups : [];
                rows.push(...pageRows);
                hasMore = json?.pagination?.has_more === true;
                const previousOffset = offset;
                offset = Number(json?.pagination?.next_offset);
                if (hasMore && (!Number.isSafeInteger(offset) || offset <= previousOffset)) {
                    throw new Error('Discover Pagination Cursor Is Invalid');
                }
                pageCount += 1;
            }
            if (hasMore) throw new Error('Discover Pagination Exceeded Its Safety Bound');

            // A row can move between pages while activity changes. Keep the
            // first occurrence so a live refresh never renders duplicate cards.
            const uniqueRows = uniqueGroups(rows);
                // Adapt to the shape VenueCard/VenueMap and the directory
                // filters expect. directoryRow is the shared definition (the
                // saved search alerts match on the same row); this page adds
                // only its own link.
                // UNIFICATION (audit 2026-08-14): detailUrl is the canonical
                // destination from the shared builder. VenueMap's popup reads
                // it; without it the popup went to /hub/venues/<uuid> while
                // the marker handler used slug/club_code.
                const adapted = uniqueRows.map(g => ({ ...directoryRow(g), detailUrl: homeGameUrl(g) }));
                setVenues(adapted);
                setLoadError('');
                setLoading(false);
        })().catch((e) => {
                if (ac.signal.aborted || e?.name === 'AbortError') return;
                console.warn('[home-games] discover load failed:', e);
                setVenues([]);
                setLoadError('Home Games Could Not Be Loaded. Please Try Again.');
                setLoading(false);
            });
        return () => ac.abort();
        // Re-query when the user's location or scope changes. Previously `[]`,
        // so the GPS fix acquired below never reached the API.
    }, [userLocation, filters.selectedState, filters.radius, searchQuery, loadRevision,
        filters.tripCity, filters.tripFrom, filters.tripTo, filters.tripWhen, filters.tripZone, filters.tripStakes, tripGame, tripFormat]);

    // Restore a recent, previously accepted location without prompting. Fresh
    // geolocation requests are always initiated by the visible Enable GPS
    // control; never steal focus with a browser prompt or recovery dialog on
    // page load, including after the user dismissed that prompt before.
    const gpsRequestRef = useRef(0);
    const gpsMountedRef = useRef(false);
    const reverseGeocodeRef = useRef(null);
    const invalidateGpsRequest = () => {
        gpsRequestRef.current += 1;
        reverseGeocodeRef.current?.abort();
        reverseGeocodeRef.current = null;
    };
    useEffect(() => {
        gpsMountedRef.current = true;
        const restoreLocation = () => {
            invalidateGpsRequest();
            setGpsLoading(false);
            setUserLocation(null);
            setGpsLocationLabel(null);
            try {
                if (manualOnly()) {
                    const point = manualArea();
                    if (point) {
                        setUserLocation(coarsePoint(point));
                        setGpsLocationLabel(point.source === 'zip' ? areaName(point) : 'Dropped Pin');
                        setFilters(prev => prev.tripCity ? prev : ({...prev,radius:point.radius}));
                    }
                    return;
                }
                const saved = localStorage.getItem('sp-user-gps');
                if (saved) {
                    const parsed = JSON.parse(saved);
                    if (Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng)
                        && Math.abs(parsed.lat) <= 90 && Math.abs(parsed.lng) <= 180
                        && parsed.time && (Date.now() - parsed.time) >= 0 && (Date.now() - parsed.time) < 86400000) {
                        const area = coarsePoint(parsed);
                        setUserLocation(area);
                        // A sibling picker can leave a precise coordinate or street label.
                        const city = typeof parsed.label === 'string' && /^[\p{L} .'’-]{1,65}, [A-Z]{2}$/u.test(parsed.label);
                        setGpsLocationLabel(city ? parsed.label : 'General Location');
                    }
                }
            } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
        };
        const handleStorage = (event) => {
            if (event.key === 'sp-user-gps' || event.key === null) restoreLocation();
        };
        restoreLocation();
        window.addEventListener('sp_user_gps_updated', restoreLocation);
        window.addEventListener('storage', handleStorage);
        // No saved location: wait for an explicit Enable GPS action.
        return () => {
            gpsMountedRef.current = false;
            invalidateGpsRequest();
            window.removeEventListener('sp_user_gps_updated', restoreLocation);
            window.removeEventListener('storage', handleStorage);
        };
    }, []);

    const clearLocation = () => {
        invalidateGpsRequest();
        setUserLocation(null);
        setGpsLocationLabel(null);
        setGpsLoading(false);
        setShowLocationModal(false);
        // Match discovery's persisted clear contract so sibling pages cannot
        // restore this location from a second key on the next visit.
        try {
            for (const key of ['pnm_manual_area_v1', 'sp-user-gps', 'pnm_last_location', 'pnm_last_city', 'pnm_last_state', 'pnm_last_selected_city']) {
                localStorage.removeItem(key);
            }
            localStorage.setItem('pnm_location_enabled', '0');
        } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
        window.dispatchEvent(new Event('sp_user_gps_updated'));
    };

    // The existing storage listener applies the privacy-preserving coarse point.
    const origin = useOriginPicker(homeLocation, () => {});
    const requestGpsLocation = () => {
        if (manualOnly()) return origin.open();
        if (typeof navigator === 'undefined' || !navigator.geolocation) return;
        invalidateGpsRequest();
        const request = gpsRequestRef.current;
        const isCurrent = () => gpsMountedRef.current && request === gpsRequestRef.current;
        setGpsLoading(true);
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                if (!isCurrent()) return;
                // Round before any state, third-party reverse lookup, discovery or storage.
                const loc = coarsePoint({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                if (!loc) { setGpsLoading(false); return; }
                setUserLocation(loc);
                setGpsLocationLabel('General Location');
                setGpsLoading(false);
                // Reverse geocode
                const ac = new AbortController();
                reverseGeocodeRef.current = ac;
                fetch(`https://nominatim.openstreetmap.org/reverse?lat=${loc.lat}&lon=${loc.lng}&format=json&zoom=10`, { signal: ac.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
                    .then(r => r.json())
                    .then(data => {
                        if (!isCurrent()) return;
                        const city = data?.address?.city || data?.address?.town || data?.address?.village || '';
                        const state = data?.address?.state || '';
                        const stateAbbr = state.length > 2 ? getStateAbbr(state) : state;
                        const label = city && stateAbbr ? `${city}, ${stateAbbr}` : 'General Location';
                        setGpsLocationLabel(label);
                        try {
                            localStorage.setItem('sp-user-gps', JSON.stringify({ ...loc, time: Date.now(), label }));
                        } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
                    })
                    .catch(() => {
                        if (!isCurrent()) return;
                        setGpsLocationLabel('General Location');
                    });
            },
            (err) => {
                if (!isCurrent()) return;
                setGpsLoading(false);
                if (err && err.code === 1) {
                    // The location instructions are themselves a modal dialog.
                    // Retire any expanded discovery map before mounting them so
                    // focus, Escape and scroll locking always have one owner.
                    window.dispatchEvent(new Event('pnm:close-map-fullscreen'));
                    setShowLocationModal(true);
                }
            },
            { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 }
        );
    };

    // State abbreviation helper
    const getStateAbbr = (stateName) => {
        const states = {
            'Alabama': 'AL', 'Alaska': 'AK', 'Arizona': 'AZ', 'Arkansas': 'AR', 'California': 'CA',
            'Colorado': 'CO', 'Connecticut': 'CT', 'Delaware': 'DE', 'Florida': 'FL', 'Georgia': 'GA',
            'Hawaii': 'HI', 'Idaho': 'ID', 'Illinois': 'IL', 'Indiana': 'IN', 'Iowa': 'IA',
            'Kansas': 'KS', 'Kentucky': 'KY', 'Louisiana': 'LA', 'Maine': 'ME', 'Maryland': 'MD',
            'Massachusetts': 'MA', 'Michigan': 'MI', 'Minnesota': 'MN', 'Mississippi': 'MS', 'Missouri': 'MO',
            'Montana': 'MT', 'Nebraska': 'NE', 'Nevada': 'NV', 'New Hampshire': 'NH', 'New Jersey': 'NJ',
            'New Mexico': 'NM', 'New York': 'NY', 'North Carolina': 'NC', 'North Dakota': 'ND', 'Ohio': 'OH',
            'Oklahoma': 'OK', 'Oregon': 'OR', 'Pennsylvania': 'PA', 'Rhode Island': 'RI', 'South Carolina': 'SC',
            'South Dakota': 'SD', 'Tennessee': 'TN', 'Texas': 'TX', 'Utah': 'UT', 'Vermont': 'VT',
            'Virginia': 'VA', 'Washington': 'WA', 'West Virginia': 'WV', 'Wisconsin': 'WI', 'Wyoming': 'WY',
        };
        return states[stateName] || stateName;
    };

    // Toggle favorite (Optimistic with Rollback)
    const toggleFavorite = async (venueId, e, venueData) => {
        if (e) e.stopPropagation();
        if (!userId) {
            router.push(`/auth/login?redirect=${encodeURIComponent(returnPath)}`);
            return;
        }
        const key = 'venue-' + venueId;
        const isFav = !!favorites[key];
        if (isFav) {
            const backup = favorites[key];
            setFavorites(prev => { const n = { ...prev }; delete n[key]; return n; });
            try { 
                await removeVenueFavorite(userId, venueId); 
            } catch (e) { 
                console.warn('[App] Failed to remove favorite, rolling back:', e?.message || e); 
                setFavorites(prev => ({ ...prev, [key]: backup }));
            }
        } else {
            setFavorites(prev => ({ ...prev, [key]: Date.now() }));
            try { 
                await addVenueFavorite(userId, venueId, venueData); 
            } catch (e) { 
                console.warn('[App] Failed to add favorite, rolling back:', e?.message || e); 
                setFavorites(prev => { const n = { ...prev }; delete n[key]; return n; });
            }
        }
    };

    // Sort venues
    const byGroup = new Map(night.matches.map(game => [game.row.id, game]));
    const sortedVenues = useMemo(() => {
        // Search text, state, game, format and radius: the shared directory
        // filter, so a saved search alert matches exactly what this list shows.
        let filtered = directoryFilter(night.matches.map(game => game.row),
            { filters, search: searchQuery }, userLocation);

        // Sort
        switch (sortBy) {
            case 'distance':
                filtered.sort((a, b) => (a._distance ?? 99999) - (b._distance ?? 99999));
                break;
            case 'members-desc':
                filtered.sort((a, b) => (b.member_count || 0) - (a.member_count || 0) || (a.name || '').localeCompare(b.name || ''));
                break;
            case 'next-game':
                filtered.sort((a, b) => {
                    const da = a.next_game_date || '9999-12-31';
                    const db = b.next_game_date || '9999-12-31';
                    return da.localeCompare(db) || (b.member_count || 0) - (a.member_count || 0);
                });
                break;
            case 'saves-desc':
                filtered.sort((a, b) => (b.saves_count || 0) - (a.saves_count || 0) || (b.member_count || 0) - (a.member_count || 0));
                break;
            case 'name-az':
                filtered.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
                break;
            case 'name-za':
                filtered.sort((a, b) => (b.name || '').localeCompare(a.name || ''));
                break;
            default:
                break; // useNightDirectory ranked the matching rows.
        }

        return filtered;
    }, [night.matches, searchQuery, filters, sortBy, userLocation]);

    // Saved Only narrows what is shown. It is not part of the search itself, so
    // a saved search and its alerts still cover every matching game.
    const shownVenues = savedOnly && userId ? sortedVenues.filter(v => favorites['venue-' + v.id]) : sortedVenues;
    const displayed = shownVenues.slice(0, displayCount);
    const remaining = shownVenues.length - displayed.length;
    const distanceOf = venue => {
        const miles = venue._distance ?? venue.distance_miles;
        if (miles == null) return '';
        return miles < 1 ? 'Under ' + formatRadiusOption(1, distanceUnit) : formatRadiusOption(miles, distanceUnit);
    };
    const compared = compareRows.map(row => sortedVenues.find(v => v.id === row.id) || row);
    const toggleCompare = venue => setCompareRows(rows => (rows.some(r => r.id === venue.id)
        ? rows.filter(r => r.id !== venue.id) : rows.length < COMPARE_LIMIT ? [...rows, venue] : rows));
    const dropFilter = key => {
        const next = removeFilter(key, filters, night.prefs);
        // Leaving a city brings back the distance chosen around home.
        setFilters(key === 'tripCity' ? { ...next.filters, radius: homeRadius.current } : next.filters);
        night.setPrefs(next.prefs);
    };

    // Handle search
    const handleSearchChange = (e) => {
        setSearchText(e.target.value);
    };

    const handleSearch = (e) => {
        e.preventDefault();
        if (prompt?.sentence) applySentence();
        else applySearch(searchText);
    };

    // Match the manual origin store's 150 mile ceiling. Keep a custom
    // saved radius visible even when it is between the standard choices.
    const radiusOptions = origin.manual ? [10,25,50,100,150] : [10,25,50,100,150,200,500];
    const miles = Number(filters.radius);
    if (miles > 0 && miles <= radiusOptions.at(-1) && !radiusOptions.includes(miles)) {
        radiusOptions.push(miles);
        radiusOptions.sort((a,b)=>a-b);
    }
    const widerRadius = userLocation && miles > 0 ? radiusOptions.find(option=>option>miles) : null;
    const changeRadius = value => {
        origin.rememberRadius(String(value));
        setFilters(current=>({...current,radius:value==='Any'?'Any':Number(value)}));
    };
    const hasFilters = filters.tripCity != null || searchQuery.trim() || filters.selectedState!=='all' || filters.gameType!=='all' ||
        filters.format!=='all' || Object.values(night.prefs || {}).some(Boolean);
    function clearMatches() {
        setFilters(current=>({
            radius: current.tripCity ? (manualOnly() && manualArea()?.radius || homeRadius.current) : current.radius,
            selectedState:'all',gameType:'all',format:'all',
        }));
        setSearchQuery('');
        night.setPrefs({});
        setDisplayCount(PAGE_SIZE);
    }
    function showSearchAlerts() {
        const panel=savedSearchPanel.current?.querySelector('details');
        if (!panel) return;
        panel.open=true;
        panel.querySelector('summary')?.focus();
        panel.scrollIntoView({block:'center'});
    }

    // Get unique states from home game venues
    const availableStates = useMemo(() => Object.keys(US_STATES_BY_CODE).sort(), []);

    return (
        <>
            <SEOHead
                title="Poker Home Games Near You: Find Or Host One"
                description="Find Private Poker Home Games Near You On Smarter.Poker Or Host Your Own With Invites, Seating, And Results Tracking. No Buy-In Necessary."
                canonical="/hub/home-games"
                ogImage="https://smarter.poker/api/og/tool-card?tool=pnm&title=Poker%20Home%20Games%20Near%20You&statLabel=DIRECTORY&statValue=HOME%20GAMES"
                jsonLd={HOME_GAMES_SCHEMA}
            />
            <Head>
                <link
                    rel="alternate"
                    type="application/rss+xml"
                    title="Smarter.Poker Home Games Directory Hub RSS Feed"
                    href="https://smarter.poker/api/feeds/home-games.xml"
                />
                <link
                    rel="alternate"
                    type="application/feed+json"
                    title="Smarter.Poker Home Games Directory Hub JSON Feed Feed"
                    href="https://smarter.poker/api/feeds/home-games.json"
                />
            </Head>

            <div className="hgd-backdrop" aria-hidden="true" />

            <div className="hg-page hgd-page" data-pnm-home-games-directory="true">
                <SkipToMainLink targetId="main-content" />
                <UniversalHeader
                    pageDepth={1}
                    onMenuClick={() => setMenuOpen(true)}
                    onBackClick={() => router.back()}
                />

                <PokerNearMeFamilyNav />

                <HamburgerMenu
                    isOpen={menuOpen}
                    onClose={() => setMenuOpen(false)}
                    user={user}
                />

                <main id="main-content" className="hgd-directory pnm-map-directory" data-pnm-secondary-foundation="interaction-v1">
                    <div className="smarterdesign pnm-sd-top">
                        <PnmImageHeader route="home-games" titleId="home-games-directory-title" />
                    </div>
                    <nav className="hgd-quick" aria-label="Home Game Shortcuts">
                        <Link href={Number(filters.radius) > 0 ? `/hub/home-games/near-me?radius=${Number(filters.radius)}` : '/hub/home-games/near-me'}><img alt="" src="/images/smarterdesign/icons-v3/location.webp"/>Near Me</Link>
                        <Link href="/hub/home-games/in"><img alt="" src="/images/smarterdesign/icons-v3/globe.webp"/>By State</Link>
                        <Link href={userId ? '/hub/my-poker-nights' : HOME_GAME_CREATE + '?from=poker_near_me'}><img alt="" src={userId ? '/images/smarterdesign/icons-v3/calendar.webp' : '/images/smarterdesign/icons-v3/home.webp'}/>{userId ? 'My Nights' : 'Host A Game'}</Link>
                    </nav>
                    <header className="pnm-map-directory-header">
                        <div>
                        <p role="status" aria-live="polite">{loading ? 'Searching' : shownVenues.length + (shownVenues.length === 1 ? ' Home Game Group' : ' Home Game Groups')} · General Location Only. Contact The Host Directly For The Address.</p></div>
                            <form className="hgd-search-well" role="search" onSubmit={handleSearch}>
                                <PokerNearMeConsoleIcon name="search" />
                                <input
                                    type="search"
                                    placeholder="Search Home Games..."
                                    value={searchText}
                                    onChange={handleSearchChange}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Escape' && searchText) {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            setSearchQuery('');
                                        }
                                    }}
                                    autoComplete="off"
                                    spellCheck={false}
                                    aria-label="Search Home Games"
                                />
                            </form>                    </header>
                    <HomeGameQuickFilters
                        filters={filters}
                        prefs={night.prefs}
                        prompt={prompt ? {
                            sentence: prompt.sentence && searchText !== searchQuery,
                            labels: activeFilters(applyPrompt(prompt, NO_FILTERS, {}, viewerTimeZone())).map(chip => chip.label),
                        } : null}
                        onPrompt={applySentence}
                        onExactText={() => applySearch(searchText)}
                        onNight={when => setFilters(f => toggleNight(f, when, viewerTimeZone()))}
                        onPref={(key, value) => night.setPrefs(prev => ({ ...prev, [key]: value }))}
                        onRemove={dropFilter}
                        onClear={clearMatches}
                        savedOnly={savedOnly}
                        onSavedOnly={userId ? () => setSavedOnly(on => !on) : null}
                    />

        {!filters.tripCity && origin.manual && <button type="button" className="pnm-console-cta" onClick={origin.open}>
          {userLocation ? 'Change Area' : 'Enter ZIP Or Drop A Pin'}
        </button>}
                    <div className="hgd-layout">
                        <details className="pnm-map-directory-filters">
                            <summary>Filters, Location And Hosting</summary>
                        <aside
                            className="hgd-filter-console"
                            aria-label="Home Game Discovery Controls"
                        >
                            <header className="hgd-panel-heading">
                                <PokerNearMeConsoleIcon name="filter" />
                                <div>
                                    <span>Discovery Controls</span>
                                    <strong>Refine The Directory</strong>
                                </div>
                            </header>

                            {!filters.tripCity && !userLocation ? (
                                <button
                                    type="button"
                                    className="hgd-painted-button hgd-painted-button--secondary hgd-gps-button"
                                    onClick={requestGpsLocation}
                                    disabled={gpsLoading}
                                >
                                    <PokerNearMeConsoleIcon name="location" />
                                    <span>{origin.manual ? 'ZIP Or Pin' : gpsLoading ? 'Locating...' : 'Enable GPS'}</span>
                                </button>
                            ) : null}

                            {userLocation && gpsLocationLabel ? (
                                <div className="hgd-location-readout" aria-live="polite">
                                    <PokerNearMeConsoleIcon name="location" />
                                    <div>
                                        <span>Your Location</span>
                                        <strong>{gpsLocationLabel}</strong>
                                    </div>
                                    <button
                                        type="button"
                                        className="hgd-icon-button"
                                        onClick={clearLocation}
                                        aria-label="Clear Location"
                                        title="Clear Location"
                                    >
                                        <PokerNearMeConsoleIcon name="close" />
                                    </button>
                                </div>
                            ) : null}



                            <div className="hgd-filter-console__section">
                                <span>Filters</span>
                                <div className="hgd-filter-field">
                                    <label htmlFor="home-games-radius">Radius</label>
                                    <div className="hgd-select-well">
                                        <select
                                            id="home-games-radius"
                                            value={filters.radius}
                                            disabled={!userLocation}
                                            aria-describedby={!userLocation ? 'home-games-radius-hint' : undefined}
                                            onChange={e => changeRadius(e.target.value)}
                                        >
                                            {radiusOptions.map(value=><option key={value} value={value}>{formatRadiusOption(value, distanceUnit)}</option>)}
                                            {(!origin.manual || !userLocation || filters.radius === 'Any') && <option value="Any">Any</option>}
                                        </select>
                                    </div>
                                    {!userLocation ? (
                                        <small id="home-games-radius-hint">{filters.tripCity ? 'Exit Trip To Use Distance.' : 'Choose An Area To Filter By Distance.'}</small>
                                    ) : null}
                                </div>

                                <div className="hgd-filter-field">
                                    <label htmlFor="home-games-game-type">Game Type</label>
                                    <div className="hgd-select-well">
                                        <select
                                            id="home-games-game-type"
                                            value={filters.gameType}
                                            onChange={e => setFilters(f => ({ ...f, gameType: e.target.value }))}
                                        >
                                            <option value="all">All Games</option>
                                            <option value="nlh">No-Limit Hold&apos;Em</option>
                                            <option value="plo">Pot-Limit Omaha (PLO)</option>
                                            <option value="mixed">Mixed Games</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="hgd-filter-field">
                                    <label htmlFor="home-games-format">Format</label>
                                    <div className="hgd-select-well">
                                        <select
                                            id="home-games-format"
                                            value={filters.format}
                                            onChange={e => setFilters(f => ({ ...f, format: e.target.value }))}
                                        >
                                            <option value="all">All Formats</option>
                                            <option value="cash">Cash Games</option>
                                            <option value="tournament">Tournaments</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="hgd-filter-field">
                                    <label htmlFor="home-games-state">State</label>
                                    <div className="hgd-select-well">
                                        <select
                                            id="home-games-state"
                                            value={filters.selectedState}
                                            onChange={e => setFilters(f => ({ ...f, selectedState: e.target.value }))}
                                        >
                                            <option value="all">All States</option>
                                            {availableStates.map(st => (
                                                <option key={st} value={st}>{st}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                            </div>

                            <HostHomeGameButton className="hgd-host-action" />
                        </aside>                        </details>

                        <section className="hgd-results" aria-label="Home Game Search Results">
                            <HomeGameTravel
                                key={JSON.stringify([filters, night.prefs.open, night.prefs.style, night.prefs.maxBuyin, night.prefs.hostVerified])}
                                filters={filters} prefs={night.prefs}
                                onApply={(trip, prefs) => {
                                    setFilters(trip.tripCity ? trip : { ...trip, radius: homeRadius.current });
                                    setSortBy('next-game');
                                    setSearchQuery('');
                                    night.setPrefs(prev => ({ ...prev, ...prefs }));
                                    setDisplayCount(PAGE_SIZE);
                                }}
                                onClear={clearMatches}
                                onSave={userId ? showSearchAlerts : null}
                            />
                            <ImportedHomeGames defaultState={filters.selectedState} near={userLocation} startOpen />
                            <HomeGameMatchmakerCard
                                defaultState={filters.selectedState !== 'all' ? filters.selectedState : ''}
                                defaultGameType={filters.gameType}
                                defaultCity={filters.tripCity || ''}
                                // Not before the address is read: its first request must ask for these filters.
                                autoLoadWhenSignedIn={urlHydrated}
                                returnPath={returnPath}
                                listings={venues}
                                className="mb-4"
                            />
                            {userId && (
                                <Link href="/hub/commander/home-games" className="cmd-btn min-h-[44px] inline-flex items-center mb-4">
                                    Manage Seat Requests In Club Commander
                                </Link>
                            )}
                            {userId && <div ref={savedSearchPanel}><SavedHomeSearch key={userId} userId={userId}
                                value={{ filters, search: searchQuery, sortBy, prefs: night.prefs }}
                                rows={sortedVenues} loading={loading || !!loadError || night.loading || night.failed}
                                location={userLocation}
                                openId={typeof router?.query?.saved === 'string' ? router.query.saved : null}
                                restore={saved => {
                                    setFilters(!saved.filters.tripCity && manualOnly() && homeLocation
                                        ? {...saved.filters,radius:manualArea()?.radius || homeRadius.current} : saved.filters);
                                    setSearchQuery(saved.search);
                                    setSortBy(saved.sortBy);
                                    night.setPrefs(saved.prefs);
                                    setLoadRevision(v => v + 1);
                                }} /></div>}
                            {!loadError && night.controls}
                            {/* Results stay on screen while a changed search loads. */}
                            {loading && sortedVenues.length === 0 ? (
                                <PokerNearMePanelShell
                                    as="section"
                                    className="hgd-state-console"
                                    bodyClassName="hgd-state-console__body"
                                    aria-live="polite"
                                    aria-busy="true"
                                >
                                    <PokerNearMeConsoleIcon name="globe" className="hgd-state-console__spinner" />
                                    <h2>Finding Home Games Near You</h2>
                                    <p>Scanning The Community Directory And Privacy-Safe Map.</p>
                                </PokerNearMePanelShell>
                            ) : loadError ? (
                                <PokerNearMePanelShell
                                    as="section"
                                    className="hgd-state-console"
                                    bodyClassName="hgd-state-console__body"
                                    role="alert"
                                >
                                    <PokerNearMeConsoleIcon name="info" />
                                    <h2>Directory Connection Interrupted</h2>
                                    <p>{loadError}</p>
                                    <button
                                        type="button"
                                        className="hgd-painted-button hgd-painted-button--primary"
                                        onClick={() => setLoadRevision(value => value + 1)}
                                    >
                                        <PokerNearMeConsoleIcon name="globe" />
                                        <span>Try Again</span>
                                    </button>
                                </PokerNearMePanelShell>
                            ) : (
                                <>
                                    <div className="hgd-map-stage">
                                        <MapErrorBoundary>
                                            <VenueMap
                                                venues={shownVenues}
                                                userLocation={userLocation}
                                                hideLegend={true}
                                                homeGameDirectory
                                                radiusMiles={userLocation && Number(filters.radius)>0 ? filters.radius : undefined}
                                                mapEyebrow="Community Game Map"
                                                mapTitle={filters.tripCity ? 'Home Games On Your Trip' : 'Home Games Near You'}
                                                mapDetail={`${shownVenues.length} Privacy Safe Locations · Exact Addresses Stay Private`}
                                                onVenueClick={(venue) => router.push(homeGameUrl(venue))}
                                            />
                                        </MapErrorBoundary>
                                    </div>

                                    <PokerNearMePanelShell
                                        as="section"
                                        className="hgd-results-console"
                                        bodyClassName="hgd-results-console__body"
                                        aria-label="Result Count And Sorting"
                                    >
                                        <div className="hgd-results-count">
                                            <PokerNearMeConsoleIcon name="community" />
                                            <span>{shownVenues.length} {shownVenues.length === 1 ? 'Home Game' : 'Home Games'} Found</span>
                                        </div>
                                        <div className="hgd-sort-control">
                                            <label htmlFor="home-games-sort">Sort</label>
                                            <div className="hgd-select-well">
                                                <select
                                                    id="home-games-sort"
                                                    value={sortBy}
                                                    onChange={e => setSortBy(e.target.value)}
                                                >
                                                    <option value="default">Recommended</option>
                                                    <option value="distance">Distance (Nearest)</option>
                                                    <option value="next-game">Next Scheduled Game</option>
                                                    <option value="members-desc">Most Members</option>
                                                    <option value="saves-desc">Most Followers</option>
                                                    <option value="name-az">Name (A To Z)</option>
                                                    <option value="name-za">Name (Z To A)</option>
                                                </select>
                                            </div>
                                        </div>
                                    </PokerNearMePanelShell>

                                    <HomeGameCompare
                                        rows={compared}
                                        distanceOf={distanceOf}
                                        onOpen={row => router.push(homeGameUrl(row))}
                                        onRemove={toggleCompare}
                                        onClear={() => setCompareRows([])}
                                    />

                                    {sortedVenues.length === 0 ? (
                                        <PokerNearMePanelShell
                                            as="section"
                                            className="hgd-state-console"
                                            bodyClassName="hgd-state-console__body"
                                        >
                                            <PokerNearMeConsoleIcon name="home" />
                                            <h2>{night.loading?'Checking Game Matches':night.failed?'Some Matches Are Unavailable':'No Home Games Found'}</h2>
                                            <p>{hasFilters?'Try Fewer Filters In The Same Area.':'Try Another Area Or Browse Nearby Venues.'}</p>
                                            <HostHomeGameButton />
                                            <NearestRooms origin={userLocation} />
                                            {hasFilters && <button type="button" className="hgd-painted-button hgd-painted-button--secondary" onClick={clearMatches}>
                                                <span>Clear Search And Filters</span>
                                            </button>}
                                            {widerRadius && <button type="button" className="hgd-painted-button hgd-painted-button--primary" onClick={()=>changeRadius(widerRadius)}>
                                                <span>Expand To {formatRadiusOption(widerRadius,distanceUnit)}</span>
                                            </button>}
                                            {userId && <button type="button" className="hgd-painted-button hgd-painted-button--secondary" onClick={showSearchAlerts}>
                                                <span>Saved Searches And Alerts</span>
                                            </button>}
                                            <Link className="hgd-painted-button hgd-painted-button--secondary" href="/hub/poker-near-me/lobby">
                                                <span>All Of Poker Near Me</span>
                                            </Link>
                                            {!night.loading && !night.failed && <LookingForGame area={filters.tripCity ? '' : gpsLocationLabel || ''} city={filters.tripCity || ''} state={filters.selectedState} />}
                                        </PokerNearMePanelShell>
                                    ) : (
                                        <div className="hgd-cards-section">
                                            {shownVenues.length === 0 && <div role="status" className="hgd-chips">
                                                <span>None Of Your Saved Home Games Match This Search.</span>
                                                <button type="button" className="hgd-chip" onClick={() => setSavedOnly(false)}>Show All Matches</button>
                                            </div>}
                                            <div className="hgd-card-grid">
                                                {displayed.map((venue, i) => (
                                                    <HomeGameCard
                                                        key={venue.id || i}
                                                        planning={planning}
                                                        game={byGroup.get(venue.id)}
                                                        onCamera={url => router.push(url)}
                                                        venue={venue}
                                                        reasons={matchReasons(byGroup.get(venue.id), { filters, prefs: night.prefs, distance: distanceOf(venue) })}
                                                        isCompared={compareRows.some(row => row.id === venue.id)}
                                                        compareFull={compareRows.length >= COMPARE_LIMIT}
                                                        compareReady={compareRows.length > 1}
                                                        onCompare={() => toggleCompare(venue)}
                                                        isFavorited={!!favorites['venue-' + venue.id]}
                                                        favoriteRequiresSignIn={!userId}
                                                        onFavorite={(e) => toggleFavorite(venue.id, e, venue)}
                                                        onNavigate={destination => router.push(destination || homeGameUrl(venue))}
                                                    />
                                                ))}
                                            </div>
                                            {remaining > 0 ? (
                                                <div className="hgd-load-more">
                                                    <button
                                                        type="button"
                                                        className="hgd-painted-button hgd-painted-button--secondary"
                                                        onClick={() => setDisplayCount(prev => prev + PAGE_SIZE)}
                                                    >
                                                        <PokerNearMeConsoleIcon name="more" />
                                                        <span>Show More ({remaining} Remaining)</span>
                                                    </button>
                                                </div>
                                            ) : null}
                                        </div>
                                    )}
                                </>
                            )}
                        </section>
                    </div>

                    <PokerNearMeRecentRail currentHref="/hub/home-games" />

                    <PokerNearMePanelShell
                        as="footer"
                        className="hgd-location-console"
                        bodyClassName="hgd-location-console__body"
                    >
                        <PokerNearMeConsoleIcon name="location" />
                        <div>
                            <span>Location Signal</span>
                            <strong>{gpsLocationLabel || (origin.manual ? 'Choose An Area' : 'GPS Not Enabled')}</strong>
                        </div>
                    </PokerNearMePanelShell>
                </main>

                {origin.picker}
                <LocationEnableModal
                    isOpen={showLocationModal}
                    onClose={() => setShowLocationModal(false)}
                    onRetry={() => {
                        setShowLocationModal(false);
                        requestGpsLocation();
                    }}
                />
            </div>

            {/* A player came for a game: everything below the games is one short host call,
                and closed panels. The words and links stay in the HTML. */}
            <div className="hgd-below">
                <section className="hgd-host-call" aria-labelledby="hgd-host-call-title">
                    <h2 id="hgd-host-call-title">Host A Home Game</h2>
                    <p>List Your Game And Players Near You Can Find It And Request A Seat. Your Address Stays Private.</p>
                    <div>
                        <HostHomeGameButton />
                        <Link href="/hub/home-games/host-guide" className="hgd-chip">Read The Host Guide</Link>
                    </div>
                </section>

                <MoreDetails title="Home Game Questions And Answers">
                    <FaqSection faqs={HOME_GAMES_FAQS} />
                </MoreDetails>

                <MoreDetails title="About The Home Games Directory">
                    <p>{HOME_GAMES_INTRO}</p>
                    <p>
                        <Link href="/hub/home-games/in">Browse Public Home Games By State</Link>
                        {' · '}
                        Every Player Gets 500+ Free Diamonds When They Sign Up.
                    </p>
                    <SmarterAccountUnlockGate
                        variant="live-venue-intel"
                        context="hub-home-games"
                        title="Request Seats, Save Local Home Games & Host Your Own Poker Night"
                        redirectPath={returnPath}
                    />
                    <HubPageSummary page="home-games" />
                </MoreDetails>

                <MoreDetails title="New Players: Free 10-Minute Crash Course">
                    <section
                        aria-label="Home Game Beginner Crash Course Invite Kit"
                        style={{
                            padding: '18px 20px',
                            background: 'linear-gradient(160deg, #0b192c 0%, #050d1a 100%)',
                            border: '1px solid rgba(56, 189, 248, 0.34)',
                            borderRadius: 0,
                            display: 'grid',
                            gap: 10,
                        }}
                    >
                        <div style={{ fontSize: 12, fontWeight: 800, color: '#86DAFF', letterSpacing: '0.03em' }}>
                            Free Home-Game Host Onboarding Kit · Zero Paywall
                        </div>
                        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: '#f8fafc' }}>
                            Hosting First-Time Players Tonight? Send The Free 10-Minute Poker Crash Course
                        </h2>
                        <p style={{ margin: 0, fontSize: 13.5, color: '#cbd5e1', lineHeight: 1.55 }}>
                            Help Invited Friends Learn Hand Rankings, Betting Order, And Table Etiquette Before Game Night Using The Always-Free Smarter.Poker Zero-To-Hero Academy And Playable 6-Max Felt Lab Table.
                        </p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                            <Link
                                href="/hub/poker-academy"
                                style={{
                                    minHeight: 44,
                                    padding: '0 16px',
                                    background: '#00d4ff',
                                    color: '#06101f',
                                    fontSize: 13,
                                    fontWeight: 900,
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                }}
                            >
                                Open Free 10-Minute Beginner Crash Course
                            </Link>
                            <Link
                                href="/hub/training/academy/felt-lab"
                                style={{
                                    minHeight: 44,
                                    padding: '0 16px',
                                    background: 'rgba(56, 189, 248, 0.14)',
                                    border: '1px solid rgba(56, 189, 248, 0.45)',
                                    color: '#bae6fd',
                                    fontSize: 13,
                                    fontWeight: 800,
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                }}
                            >
                                Practice 5 Free Hands At The Felt Lab
                            </Link>
                            <Link
                                href="/hub/poker-academy/lingo"
                                style={{
                                    minHeight: 44,
                                    padding: '0 16px',
                                    background: '#06101f',
                                    border: '1px solid rgba(148, 163, 184, 0.3)',
                                    color: '#e2e8f0',
                                    fontSize: 13,
                                    fontWeight: 700,
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                }}
                            >
                                Bilingual English &amp; Spanish Table Lingo
                            </Link>
                        </div>
                    </section>
                    <NextStepSessionChain
                        heading="Next Steps For Home Game Players & Hosts"
                        steps={[
                            { href: '/tools/home-game-director', label: 'Live Home Game Director' },
                            { href: '/tools/home-game-kit', label: 'Home Game Kit & Seating' },
                            { href: '/hub/home-games/host-guide', label: 'Host Guide & Zero-Rake Pledge' },
                            { href: '/club-commander/home-game-and-league-software', label: 'Club Commander Home Games' },
                        ]}
                    />
                </MoreDetails>

                <HomeGameSeoFooterKit
                    collapsed
                    canonicalPath="/hub/home-games"
                    title="Poker Home Games Directory & Club Commander Software"
                    slug="hub-home-games"
                    includeUnlockGate={false}
                />
            </div>
        </>
    );
}
