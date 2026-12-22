/**
 *  HOME GAMES — Find Poker Home Games Near You
 *  Same layout as Poker Near Me but filtered to home games only.
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';

const HOME_GAMES_FAQS = [
    {
        question: 'How Do I Find Poker Home Games Near Me?',
        answer: 'Smarter.Poker Home Games Directory Provides An Interactive Map And Verified Listings Of Private Poker Home Games, Social Clubs, And Player-Hosted Games Nationwide With Location And Schedule Details.',
    },
    {
        question: 'Are Poker Home Games Legal To Host?',
        answer: 'In Most US Jurisdictions, Private Poker Games In A Residence Where No Rake, Admission Fee, Or Commercial Profit Is Taken By The Host Are Legal Social Gambling. Always Review Local Municipal Ordinances.',
    },
    {
        question: 'Can I Charge Rake At A Private Poker Home Game?',
        answer: 'No. Taking A Rake, Seat Fee, Or Time Collection From Poker Pots Generally Violates Social Gambling Exemptions And Requires Commercial Casino Licensing. Smarter.Poker Is Free To Use And Prohibits Real-Money Gambling On Platform.',
    },
    {
        question: 'How Does Smarter.Poker Help Home Game Hosts?',
        answer: 'Smarter.Poker Provides Free Host Tools Including RSVP Seat Management, Digital Waitlists, Blind Timer Clocks, Automated Player SMS Reminders, And Chip Distribution Calculators.',
    },
    {
        question: 'Can Players RSVP And Join Waitlists Online?',
        answer: 'Yes. Players Can Browse Upcoming Home Game Schedules, Reserve Open Seats, And Join Digital Waitlists Directly From Mobile And Desktop Browsers.',
    },
];

// AEO phase 3 (2026-09-17): 4,942 server-rendered words, the largest page
// on the site, and no structured data at all.
const HOME_GAMES_SCHEMA = hubProductSchema({
    path: '/hub/home-games',
    name: 'Smarter.Poker Home Games',
    description:
        'Find Private Poker Home Games Near You, Join The Local Community, Or Host Your Own With Invites, Seating And Results Handled For You. Free To Play, No Real-Money Gambling.',
    trail: [['Hub', '/hub'], ['Home Games', '/hub/home-games']],
    faqs: HOME_GAMES_FAQS,
});
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';
import { listingFields, useNightDirectory, NightBadges, SavedHomeSearch } from '../../src/components/home-games/NightDirectory';
import { useAvatar } from '../../src/contexts/AvatarContext';
import { getAccessToken } from '../../src/lib/authUtils';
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
import HostHomeGameButton from '../../src/components/poker-near-me/HostHomeGameButton';
import {
    PokerNearMeConsoleIcon,
    PokerNearMePanelShell,
} from '../../src/components/poker-near-me/PokerNearMeConsole';
import { homeGameUrl } from '../../src/lib/home-games/urls';
import { US_STATES_BY_CODE } from '../../src/lib/home-games/locationUtils';
import HubPageSummary from '../../src/components/seo/HubPageSummary';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';

const PAGE_SIZE = 12;

// ═══════════════════════════════════════════════════════════════════
// HomeGameCard — venue-card density pattern (redesigned 2026-05-12).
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
function HomeGameCard({ game, onCamera, venue, onNavigate, onFavorite, isFavorited, favoriteRequiresSignIn = false }) {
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
    const formatBuyin = () => {
        const lo = venue.typical_buyin_min;
        const hi = venue.typical_buyin_max;
        if (lo != null && hi != null) return `$${lo}-$${hi}`;
        if (lo != null) return `$${lo}+`;
        if (hi != null) return `Up To $${hi}`;
        return null;
    };

    // ── Derived values ──────────────────────────────────────────────
    const stakesLine = [
        venue.default_game_type ? venue.default_game_type.toUpperCase() : '',
        venue.default_stakes || '',
    ].filter(Boolean).join(' ');
    const buyinLine = formatBuyin();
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
                        <span>Next Game{venue.next_game_format === 'tournament' ? ' · Tournament' : ''}</span>
                        <strong>{nextGameDate}{nextTimeLine ? ` · ${nextTimeLine}` : ''}</strong>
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
                    <span>Schedule</span>
                    <strong>{freqLabel || 'On Demand'}</strong>
                    {daysLine ? <small>{daysLine}</small> : null}
                    {timeLine ? <small>{timeLine}</small> : null}
                </section>
            </div>

            <NightBadges game={game} compact onCamera={onCamera} />
            <footer className="hgd-card__footer">
                <div className="hgd-card__stats">
                    <span><strong>{venue.member_count || 0}</strong> Members</span>
                    <span><strong>{venue.saves_count || 0}</strong> Followers</span>
                    {venue.games_hosted > 0 ? <span><strong>{venue.games_hosted}</strong> Hosted</span> : null}
                </div>
                <button
                    type="button"
                    className="hgd-painted-button hgd-painted-button--secondary hgd-card__details"
                    onClick={(e) => { e.stopPropagation(); if (onNavigate) onNavigate(); }}
                >
                    <PokerNearMeConsoleIcon name="more" />
                    <span>Details</span>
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
    const [searchQuery, setSearchQuery] = useState('');
    const [userLocation, setUserLocation] = useState(null);
    const [gpsLoading, setGpsLoading] = useState(false);
    const [gpsLocationLabel, setGpsLocationLabel] = useState(null);
    const [displayCount, setDisplayCount] = useState(PAGE_SIZE);
    const [sortBy, setSortBy] = useState('default');
    const [favorites, setFavorites] = useState({});

    // audit F-12: getVenueFavorites was imported but never called, so this
    // map stayed empty for the whole session — every heart rendered unfilled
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
                    // Use venue_id ONLY — r.id is the favourite row's own PK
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
    const [filters, setFilters] = useState({
        radius: 'Any',
        gameType: 'all',
        format: 'all',
        selectedState: 'all',
    });
    const [urlHydrated, setUrlHydrated] = useState(false);

    // Hydrate shareable filter parameters from URL on initial readiness.
    // Using React state (not a ref) guarantees the sync effect below runs
    // ONLY after the hydrated filter state commits, preventing mount clobber.
    useEffect(() => {
        if (urlHydrated || !router?.isReady) return;
        const q = router.query || {};
        const nextFilters = {
            radius: typeof q.radius === 'string' && q.radius ? q.radius : 'Any',
            gameType: typeof q.game === 'string' && q.game ? q.game : 'all',
            format: typeof q.format === 'string' && ['cash', 'tournament'].includes(q.format.trim().toLowerCase())
                ? q.format.trim().toLowerCase()
                : 'all',
            selectedState: typeof q.state === 'string' && /^[A-Za-z]{2}$/.test(q.state.trim())
                ? q.state.trim().toUpperCase()
                : 'all',
        };
        setFilters(nextFilters);
        if (typeof q.sort === 'string' && q.sort) setSortBy(q.sort);
        if (typeof q.q === 'string' && q.q.trim()) setSearchQuery(q.q.trim());
        setUrlHydrated(true);
    }, [urlHydrated, router?.isReady, router?.query]);

    // Sync active home-game filters into URL query string (shallow),
    // preserving unrelated query params (utm_*, ref, etc.).
    useEffect(() => {
        if (!urlHydrated || !router?.isReady || typeof router?.replace !== 'function') return;
        const OWNED_KEYS = ['state', 'game', 'format', 'radius', 'sort', 'q'];
        const currentQuery = router.query || {};
        const nextQuery = {};
        Object.keys(currentQuery).forEach((k) => {
            if (!OWNED_KEYS.includes(k)) nextQuery[k] = currentQuery[k];
        });
        if (filters.selectedState && filters.selectedState !== 'all') nextQuery.state = filters.selectedState;
        if (filters.gameType && filters.gameType !== 'all') nextQuery.game = filters.gameType;
        if (filters.format && filters.format !== 'all') nextQuery.format = filters.format;
        if (filters.radius && filters.radius !== 'Any') nextQuery.radius = filters.radius;
        if (sortBy && sortBy !== 'default') nextQuery.sort = sortBy;
        if (searchQuery.trim()) nextQuery.q = searchQuery.trim();
        const changed = OWNED_KEYS.some((k) => String(currentQuery[k] ?? '') !== String(nextQuery[k] ?? ''));
        if (changed) {
            router.replace({ pathname: '/hub/home-games', query: nextQuery }, undefined, { shallow: true }).catch(() => {});
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [urlHydrated, filters.selectedState, filters.gameType, filters.format, filters.radius, sortBy, searchQuery]);

    // Load home games from the unified public discovery API. This hits
    // /api/public/home-games/discover which joins commander_home_groups
    // with their social_pages (auto-created by the unify migration).
    // Each result carries lat/lng (if set), slug (canonical URL), and
    // the next upcoming session for inline RSVP teasers.
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const ac = new AbortController();
        const token = getAccessToken();
        const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
        setLoading(true);
        setLoadError('');

        // audit H-1: this used to request `?limit=100` with NO lat/lng and a
        // `[]` dep array. Without coordinates discover takes its non-GPS
        // branch — order by member_count, limit 100 — so the page was a
        // NATIONAL TOP-100 LIST that was then filtered client-side. A user in
        // a small market whose local game is not in the national top 100 saw
        // "0 Home Games Found" at any radius, and the State dropdown
        // contradicted /hub/home-games/in/[state], which queries the DB
        // directly. GPS was acquired later but never triggered a refetch.
        //
        // Same fix already shipped in PodHomeGames; it was never applied here.
        // Scoped queries (explicit state or a search term) intentionally skip
        // the geo params so they search nationally, as the pod does.
        const params = new URLSearchParams({ limit: '100' });
        const scoped = (filters.selectedState && filters.selectedState !== 'all')
                       || !!searchQuery.trim();
        if (filters.selectedState && filters.selectedState !== 'all') {
            params.set('state', filters.selectedState);
        }
        if (searchQuery.trim()) params.set('search', searchQuery.trim());
        if (
            !scoped
            && filters.radius !== 'Any'
            && userLocation?.lat != null
            && userLocation?.lng != null
        ) {
            params.set('lat', String(userLocation.lat));
            params.set('lng', String(userLocation.lng));
            params.set('radius_miles', String(Math.min(Number(filters.radius) || 100, 500)));
        }
        setDisplayCount(PAGE_SIZE);

        (async () => {
            const rows = [];
            let offset = 0;
            let hasMore = true;
            let pageCount = 0;
            while (hasMore && pageCount < 501) {
                params.set('offset', String(offset));
                const response = await fetch(
                    `/api/public/home-games/discover?${params.toString()}`,
                    { signal: ac.signal, headers },
                );
                const json = await response.json();
                if (!response.ok || !json?.success) {
                    throw new Error(json?.error || `Discover Failed (${response.status})`);
                }
                const pageRows = Array.isArray(json.groups) ? json.groups : [];
                rows.push(...pageRows);
                hasMore = json?.pagination?.has_more === true;
                offset = Number(json?.pagination?.next_offset);
                if (hasMore && (!Number.isFinite(offset) || offset < 0)) {
                    throw new Error('Discover Pagination Cursor Is Invalid');
                }
                pageCount += 1;
            }
            if (hasMore) throw new Error('Discover Pagination Exceeded Its Safety Bound');

            // A row can move between pages while activity changes. Keep the
            // first occurrence so a live refresh never renders duplicate cards.
            const uniqueRows = Array.from(new Map(rows.map((row) => [String(row.id), row])).values());
                // Adapt to the shape VenueCard/VenueMap expect: they look for
                // id, name, city, state, latitude, longitude, venue_type.
                const adapted = uniqueRows.map(g => ({
                    id: g.id,
                    slug: g.slug,                       // canonical URL key
                    club_code: g.club_code,             // share fallback
                    name: g.name,
                    description: g.description,
                    city: g.city,
                    state: g.state,
                    // commander_home_groups stores coords on the group row;
                    // they're not exposed publicly by the discover endpoint
                    // yet (privacy). Cards still render without a pin.
                    latitude: g.latitude ?? null,
                    longitude: g.longitude ?? null,
                    distance_miles: g.distance_miles ?? null,
                    venue_type: 'home_game',
                    // Pass through raw game/schedule fields so HomeGameCard
                    // can format them inline. The prior adapter flattened
                    // these into `games_offered` and `schedule` strings that
                    // HomeGameCard never consumed, so the card body had no
                    // data to show.
                    default_game_type: g.next_game_type || g.default_game_type,
                    default_stakes: g.next_game_stakes || g.default_stakes,
                    typical_buyin_min: g.typical_buyin_min,
                    typical_buyin_max: g.typical_buyin_max,
                    typical_day: g.typical_day,
                    typical_time: g.typical_time,
                    max_players: g.max_players || null,
                    // Host
                    host_display_name: g.host?.display_name || null,
                    host_avatar_url: g.host?.avatar_url || null,
                    // Social counts
                    member_count: g.member_count || 0,
                    saves_count: g.follower_count || 0,
                    games_hosted: g.games_hosted || 0,
                    // Next scheduled game
                    ...listingFields(g),
                    // Media
                    cover_url: g.cover_url,
                    avatar_url: g.avatar_url,
                    // Legacy passthrough — kept for any downstream consumers
                    // (sort/filter logic, share cards, etc.) that still
                    // reference these flattened representations.
                    games_offered: (g.next_game_type || g.default_game_type)
                        ? [`${(g.next_game_type || g.default_game_type || '').toUpperCase()}${g.next_game_stakes || g.default_stakes ? ' ' + (g.next_game_stakes || g.default_stakes) : ''}`.trim()]
                        : [],
                    schedule: [g.frequency, g.typical_day].filter(Boolean).join(' · ') || null,
                    trust_score: null,
                    // UNIFICATION (audit 2026-08-14):
                    // - detailUrl: canonical destination from the shared
                    //   builder — VenueMap's popup reads it; without it the
                    //   popup went to /hub/venues/<uuid> while the marker
                    //   handler used slug/club_code.
                    // - distance_mi: alias — VenueCard reads distance_mi,
                    //   this adapter only emitted distance_miles.
                    // - has_tournaments: MapTabPanel's tournaments chip
                    //   filters on it; omitting it dropped every row here
                    //   from that chip.
                    detailUrl: homeGameUrl(g),
                    distance_mi: g.distance_miles ?? null,
                    has_tournaments: !!g.next_game_date,
                }));
                setVenues(adapted);
                setLoadError('');
                setLoading(false);
        })().catch((e) => {
                if (e?.name === 'AbortError') return;
                console.warn('[home-games] discover load failed:', e);
                setVenues([]);
                setLoadError('Home Games Could Not Be Loaded. Please Try Again.');
                setLoading(false);
            });
        return () => ac.abort();
        // Re-query when the user's location or scope changes. Previously `[]`,
        // so the GPS fix acquired below never reached the API.
    }, [userLocation, filters.selectedState, filters.radius, searchQuery, loadRevision]);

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
                const saved = localStorage.getItem('sp-user-gps');
                if (saved) {
                    const parsed = JSON.parse(saved);
                    if (Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng)
                        && Math.abs(parsed.lat) <= 90 && Math.abs(parsed.lng) <= 180
                        && parsed.time && (Date.now() - parsed.time) >= 0 && (Date.now() - parsed.time) < 86400000) {
                        setUserLocation({ lat: parsed.lat, lng: parsed.lng });
                        setGpsLocationLabel(parsed.label || `${parsed.lat.toFixed(3)}, ${parsed.lng.toFixed(3)}`);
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
            for (const key of ['sp-user-gps', 'pnm_last_location', 'pnm_last_city', 'pnm_last_state', 'pnm_last_selected_city']) {
                localStorage.removeItem(key);
            }
            localStorage.setItem('pnm_location_enabled', '0');
        } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
        window.dispatchEvent(new Event('sp_user_gps_updated'));
    };

    const requestGpsLocation = () => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) return;
        invalidateGpsRequest();
        const request = gpsRequestRef.current;
        const isCurrent = () => gpsMountedRef.current && request === gpsRequestRef.current;
        setGpsLoading(true);
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                if (!isCurrent()) return;
                const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                setUserLocation(loc);
                setGpsLocationLabel(`${loc.lat.toFixed(3)}, ${loc.lng.toFixed(3)}`);
                setGpsLoading(false);
                // Reverse geocode
                const ac = new AbortController();
                reverseGeocodeRef.current = ac;
                fetch(`https://nominatim.openstreetmap.org/reverse?lat=${loc.lat}&lon=${loc.lng}&format=json`, { signal: ac.signal })
                    .then(r => r.json())
                    .then(data => {
                        if (!isCurrent()) return;
                        const city = data?.address?.city || data?.address?.town || data?.address?.village || '';
                        const state = data?.address?.state || '';
                        const stateAbbr = state.length > 2 ? getStateAbbr(state) : state;
                        const label = city && stateAbbr ? `${city}, ${stateAbbr}` : `${loc.lat.toFixed(3)}, ${loc.lng.toFixed(3)}`;
                        setGpsLocationLabel(label);
                        try {
                            localStorage.setItem('sp-user-gps', JSON.stringify({ ...loc, time: Date.now(), label }));
                        } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
                    })
                    .catch(() => {
                        if (!isCurrent()) return;
                        setGpsLocationLabel(`${loc.lat.toFixed(3)}, ${loc.lng.toFixed(3)}`);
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
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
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
            router.push(`/auth/login?redirect=${encodeURIComponent('/hub/home-games')}`);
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

    // Haversine distance
    const haversineMiles = (lat1, lng1, lat2, lng2) => {
        const R = 3958.8;
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLng = (lng2 - lng1) * Math.PI / 180;
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    // Sort venues
    const night = useNightDirectory(venues, userId, sortBy === 'default' ? 'recommended' : 'preserve');
    const byGroup = new Map(night.matches.map(game => [game.row.id, game]));
    const sortedVenues = useMemo(() => {
        let filtered = night.matches.map(game => game.row);

        // Apply search filter locally
        if (searchQuery) {
            const lower = searchQuery.toLowerCase();
            filtered = filtered.filter(v =>
                (v.name || '').toLowerCase().includes(lower) ||
                (v.city || '').toLowerCase().includes(lower) ||
                (v.state || '').toLowerCase().includes(lower)
            );
        }

        // Apply state filter
        if (filters.selectedState && filters.selectedState !== 'all') {
            filtered = filtered.filter(v => v.state === filters.selectedState);
        }

        // Apply game type filter
        if (filters.gameType && filters.gameType !== 'all') {
            const targetGame = filters.gameType.toLowerCase();
            filtered = filtered.filter(v => {
                const raw = String(v.default_game_type || '').toLowerCase();
                const offered = Array.isArray(v.games_offered) ? v.games_offered.join(' ').toLowerCase() : '';
                if (targetGame === 'nlh') return raw === 'nlh' || raw === 'nlhe' || offered.includes('nlh') || offered.includes('hold');
                if (targetGame === 'plo') return raw.startsWith('plo') || offered.includes('plo') || offered.includes('omaha');
                if (targetGame === 'mixed') return raw === 'mixed' || offered.includes('mixed') || offered.includes('horse') || offered.includes('dealer');
                return raw.includes(targetGame) || offered.includes(targetGame);
            });
        }

        // Apply format filter (cash vs tournament)
        if (filters.format && filters.format !== 'all') {
            filtered = filtered.filter(v => {
                const fmt = String(v.next_game_format || '').toLowerCase();
                if (filters.format === 'tournament') return fmt === 'tournament';
                return fmt === 'cash' || (!fmt && Boolean(v.default_stakes));
            });
        }

        // Calculate distance if we have user location
        if (userLocation) {
            filtered = filtered.map(v => {
                const apiDist = v.distance_miles != null && Number.isFinite(Number(v.distance_miles))
                    ? Number(v.distance_miles)
                    : null;
                const coordDist = (v.latitude && v.longitude)
                    ? haversineMiles(userLocation.lat, userLocation.lng, v.latitude, v.longitude)
                    : null;
                return {
                    ...v,
                    _distance: apiDist ?? coordDist ?? null,
                };
            });

            // Apply radius filter only against known distances so privacy-omitted
            // coordinates returned by the geo API are never silently dropped.
            if (filters.radius !== 'Any') {
                const maxMiles = Number(filters.radius);
                filtered = filtered.filter(v => v._distance == null || v._distance <= maxMiles);
            }
        }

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

    const displayed = sortedVenues.slice(0, displayCount);
    const remaining = sortedVenues.length - displayed.length;

    // Handle search
    const handleSearchChange = (e) => {
        setSearchQuery(e.target.value);
    };

    const handleSearch = (e) => {
        e.preventDefault();
    };

    // Get unique states from home game venues
    const availableStates = useMemo(() => Object.keys(US_STATES_BY_CODE).sort(), []);

    return (
        <>
            <SEOHead
                title="Poker Home Games Near You: Find Or Host One"
                description="Find Private Poker Home Games Near You On Smarter.Poker Or Host Your Own With Free Invites, Seating, And Results Tracking. No Real-Money Gambling."
                canonical="/hub/home-games"
                ogImage="https://smarter.poker/api/og/tool-card?tool=pnm&title=Poker%20Home%20Games%20Near%20You&statLabel=DIRECTORY&statValue=HOME%20GAMES"
                jsonLd={HOME_GAMES_SCHEMA}
            />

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
                    <header className="pnm-map-directory-header">
                        <div>
                        <p role="status" aria-live="polite">{loading ? 'Searching' : sortedVenues.length + ' Published Games'} · Exact Addresses Stay Private</p></div>
                            <form className="hgd-search-well" role="search" onSubmit={handleSearch}>
                                <PokerNearMeConsoleIcon name="search" />
                                <input
                                    type="search"
                                    placeholder="Search Home Games..."
                                    value={searchQuery}
                                    onChange={handleSearchChange}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Escape' && searchQuery) {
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

                            {!userLocation ? (
                                <button
                                    type="button"
                                    className="hgd-painted-button hgd-painted-button--secondary hgd-gps-button"
                                    onClick={requestGpsLocation}
                                    disabled={gpsLoading}
                                >
                                    <PokerNearMeConsoleIcon name="location" />
                                    <span>{gpsLoading ? 'Locating...' : 'Enable GPS'}</span>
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
                                            onChange={e => setFilters({ ...filters, radius: e.target.value === 'Any' ? 'Any' : Number(e.target.value) })}
                                        >
                                            <option value={25}>{formatRadiusOption(25, distanceUnit) || '25 Mi'}</option>
                                            <option value={50}>{formatRadiusOption(50, distanceUnit) || '50 Mi'}</option>
                                            <option value={100}>{formatRadiusOption(100, distanceUnit) || '100 Mi'}</option>
                                            <option value={200}>{formatRadiusOption(200, distanceUnit) || '200 Mi'}</option>
                                            <option value={500}>{formatRadiusOption(500, distanceUnit) || '500 Mi'}</option>
                                            <option value="Any">Any</option>
                                        </select>
                                    </div>
                                    {!userLocation ? (
                                        <small id="home-games-radius-hint">Enable Location To Filter By Distance.</small>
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

                                <div className="hgd-filter-field">
                                    <span>Browse Directories</span>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                                        <Link href="/hub/home-games/in" className="hgd-painted-button hgd-painted-button--secondary">
                                            Browse By State
                                        </Link>
                                        <Link href="/hub/home-games/near-me" className="hgd-painted-button hgd-painted-button--secondary">
                                            Near Me Finder
                                        </Link>
                                    </div>
                                </div>
                            </div>

                            <HostHomeGameButton className="hgd-host-action" />
                        </aside>                        </details>

                        <section className="hgd-results" aria-label="Home Game Search Results">
                            {userId && <a className="sd-button mb-2 inline-flex items-center" href="/hub/my-poker-nights">My Poker Nights</a>}
                            {userId && <SavedHomeSearch key={userId} userId={userId}
                                value={{ filters, search: searchQuery, sortBy, prefs: night.prefs }}
                                rows={sortedVenues} loading={loading || !!loadError || night.loading || night.failed}
                                restore={saved => {
                                    setFilters(saved.filters);
                                    setSearchQuery(saved.search);
                                    setSortBy(saved.sortBy);
                                    night.setPrefs(saved.prefs);
                                    setLoadRevision(v => v + 1);
                                }} />}
                            {!loading && !loadError && night.controls}
                            {loading ? (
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
                                                venues={sortedVenues}
                                                userLocation={userLocation}
                                                hideLegend={true}
                                                radiusMiles={filters.radius}
                                                mapEyebrow="Community Game Map"
                                                mapTitle="Home Games Near You"
                                                mapDetail={`${sortedVenues.length} Privacy Safe Locations · Exact Addresses Stay Private`}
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
                                            <span>{sortedVenues.length} Home Game{sortedVenues.length !== 1 ? 's' : ''} Found</span>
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

                                    {sortedVenues.length === 0 ? (
                                        <PokerNearMePanelShell
                                            as="section"
                                            className="hgd-state-console"
                                            bodyClassName="hgd-state-console__body"
                                        >
                                            <PokerNearMeConsoleIcon name="home" />
                                            <h2>No Home Games Found</h2>
                                            <p>Adjust Your Filters Or Expand Your Search Radius.</p>
                                            <HostHomeGameButton />
                                        </PokerNearMePanelShell>
                                    ) : (
                                        <div className="hgd-cards-section">
                                            <div className="hgd-card-grid">
                                                {displayed.map((venue, i) => (
                                                    <HomeGameCard
                                                        key={venue.id || i}
                                                        game={byGroup.get(venue.id)}
                                                        onCamera={url => router.push(url)}
                                                        venue={venue}
                                                        isFavorited={!!favorites['venue-' + venue.id]}
                                                        favoriteRequiresSignIn={!userId}
                                                        onFavorite={(e) => toggleFavorite(venue.id, e, venue)}
                                                        onNavigate={() => router.push(homeGameUrl(venue))}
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

                    <PokerNearMePanelShell
                        as="footer"
                        className="hgd-location-console"
                        bodyClassName="hgd-location-console__body"
                    >
                        <PokerNearMeConsoleIcon name="location" />
                        <div>
                            <span>Location Signal</span>
                            <strong>{gpsLocationLabel || 'GPS Not Enabled'}</strong>
                        </div>
                    </PokerNearMePanelShell>
                </main>

                <LocationEnableModal
                    isOpen={showLocationModal}
                    onClose={() => setShowLocationModal(false)}
                    onRetry={() => {
                        setShowLocationModal(false);
                        requestGpsLocation();
                    }}
                />
            </div>

            <div style={{ maxWidth: 1120, margin: '24px auto', padding: '0 16px', display: 'grid', gap: 18 }}>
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

                <SmarterAccountUnlockGate
                    variant="live-venue-intel"
                    context="hub-home-games"
                    title="Request Seats, Save Local Home Games & Host Your Own Poker Night Free"
                    redirectPath="/hub/home-games"
                />
            </div>
            <FaqSection faqs={HOME_GAMES_FAQS} />
            <HubPageSummary page="home-games" />
        </>
    );
}
