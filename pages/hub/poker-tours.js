import useOriginPicker from '../../src/components/poker-near-me/useOriginPicker';
import { manualOnly } from '../../src/lib/poker-near-me/manualOrigin.mjs';
import { scopeTourDirectory } from '../../src/lib/poker-near-me/scheduleDiscovery.mjs';
import { savedDiscovery, hostPoint, localTours } from '../../src/lib/poker-near-me/localDiscovery.mjs';
/**
 * Poker Tours — Premium Touring Poker Series Directory
 * ═══════════════════════════════════════════════════════
 * Standalone page modeled after Poker Near Me
 * Left sidebar + map + premium tour cards
 */
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';
import { resolveEntityCoordinates, haversineDistance } from '../../src/lib/geoUtils';
import TourCard from '../../src/components/poker-series/TourCard';
import { PokerNearMePanelShell, PokerNearMeConsoleIcon } from '../../src/components/poker-near-me/PokerNearMeConsole';
import PokerNearMeFamilyNav from '../../src/components/poker-near-me/PokerNearMeFamilyNav';
import PnmImageHeader from '../../src/components/poker-near-me/PnmImageHeader';
import SkipToMainLink from '../../src/components/poker-near-me/SkipToMainLink';
import VenueOfflineBanner from '../../src/components/poker-near-me/VenueOfflineBanner';
import HubPageSummary from '../../src/components/seo/HubPageSummary';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import { normalizeJsonLdGraph } from '../../src/components/seo/SEOHead';
import { datasetSchema, faqSchema, breadcrumbSchema } from '../../src/lib/seo/hubPageSchema';
import { serializePokerJsonLd } from '../../src/lib/poker-near-me/structuredData';
import { tourCanonical } from '../../src/lib/seo/tourPageSeo';
import { etagFetchJson } from '../../src/lib/poker-near-me/offlineCache';

const POKER_TOURS_FAQS = [
    {
        question: 'Which Major Poker Tours Are Tracked On Smarter.Poker?',
        answer: 'Smarter.Poker Tracks The World Series Of Poker (WSOP), WSOP Circuit (WSOPC), World Poker Tour (WPT), Mid-States Poker Tour (MSPT), RunGood Poker Series (RGPS), PokerGO Tour (PGT), Triton, EPT, And Iconic Casino House Series.',
    },
    {
        question: 'How Can I See Where A Traveling Poker Tour Is Stopping Next?',
        answer: 'Each Tour Card Displays Its Current Live Stop Or Next Scheduled Venue Destination Along With Dates, Host Casino, City/State, And A Direct Link To The Full Series Schedule.',
    },
    {
        question: 'Does The Poker Tours Directory Include An Interactive Stop Map?',
        answer: 'Yes. The Directory Includes An Interactive Geographic Map Plotting Current And Upcoming Tour Stops Across North America.',
    },
];
import { parseCalendarDate, parseStopDates, pokerCalendarStart } from '../../src/utils/tourGeoUtils';
import {
    isTourStopLive,
    tourCalendarToday,
    tourSeasonLabel,
    tourStopRange,
} from '../../src/lib/poker-near-me/tourStopCalendar.mjs';

import FullScreenPageOverlay from '../../src/components/ui/FullScreenPageOverlay';

// ─── Lazy-load components ───
import UniversalHeader from '../../src/components/ui/UniversalHeader';
const HamburgerMenu = dynamic(() => import('../../src/components/ui/HamburgerMenu'), { ssr: false });
const VenueMap = dynamic(() => import('../../src/components/poker-near-me/VenueMap').then(m => ({ default: m.default })), { ssr: false });
const MapErrorBoundary = dynamic(() => import('../../src/components/poker-near-me/VenueMap').then(m => ({ default: m.MapErrorBoundary })), { ssr: false });
const IframeModal = dynamic(() => import('../../src/components/ui/IframeModal'), { ssr: false });
import useSWR from 'swr';
import { getMenuConfig } from '../../src/config/hamburgerMenus';

function safeHref(url) {
    if (!url) return undefined;
    const s = String(url).replace(/[\x00-\x20\x7F]/g, '');
    if (/^(javascript|data|vbscript|file):/i.test(s)) return '#xss';
    return s;
}

// ─── Menu Config ───

// ─── Tour Colors (matching TourCard.js) ───
const TOUR_COLORS = {
    'WSOP': { bg: 'linear-gradient(135deg, #38bdf8, #14638b)', text: '#000', border: '#38bdf8', fill: '#38bdf8' },
    'WPT': { bg: 'linear-gradient(135deg, #dc2626, #991b1b)', text: '#fff', border: '#dc2626', fill: '#dc2626' },
    'WSOPC': { bg: 'linear-gradient(135deg, #38bdf8, #14638b)', text: '#000', border: '#38bdf8', fill: '#38bdf8' },
    'MSPT': { bg: 'linear-gradient(135deg, #1e40af, #1e3a8a)', text: '#fff', border: '#3b82f6', fill: '#3b82f6' },
    'RGPS': { bg: 'linear-gradient(135deg, #398acc, #2e6ea3)', text: '#fff', border: '#46aafb', fill: '#46aafb' },
    'PGT': { bg: 'linear-gradient(135deg, #2f7fe0, #2184b6)', text: '#fff', border: '#4f9cff', fill: '#4f9cff' },
    'TRITON': { bg: 'linear-gradient(135deg, #0891b2, #0e7490)', text: '#fff', border: '#06b6d4', fill: '#06b6d4' },
    'NAPT': { bg: 'linear-gradient(135deg, #dc2626, #991b1b)', text: '#fff', border: '#f87171', fill: '#f87171' },
    'CPPT': { bg: 'linear-gradient(135deg, #1e293b, #18212f)', text: '#fff', border: '#808791', fill: '#808791' },
    'FPN': { bg: 'linear-gradient(135deg, #4338ca, #312e81)', text: '#fff', border: '#818cf8', fill: '#818cf8' },
    'LIPS': { bg: 'linear-gradient(135deg, #1887be, #185f83)', text: '#fff', border: '#5aa9ff', fill: '#5aa9ff' },
    'ROUGHRIDER': { bg: 'linear-gradient(135deg, #0e5d85, #125171)', text: '#fff', border: '#5fb8ec', fill: '#5fb8ec' },
    'PAT': { bg: 'linear-gradient(135deg, #3074ab, #265c89)', text: '#fff', border: '#57b3ff', fill: '#57b3ff' },
    'GCPT': { bg: 'linear-gradient(135deg, #0e7490, #155e75)', text: '#fff', border: '#06b6d4', fill: '#06b6d4' },
    'default': { bg: 'linear-gradient(135deg, #374151, #1f2937)', text: '#fff', border: '#4b5563', fill: '#6b7280' }
};

const TOUR_TYPE_INFO = {
    major: { label: 'Major Tour', color: '#38bdf8' },
    circuit: { label: 'Circuit', color: '#3b82f6' },
    high_roller: { label: 'High Roller', color: '#4f9cff' },
    regional: { label: 'Regional', color: '#46aafb' },
    grassroots: { label: 'Grassroots', color: '#38bdf8' },
    charity: { label: 'Charity', color: '#5aa9ff' },
};

function formatMoney(amount) {
    if (amount === null || amount === undefined || amount === '') return '';
    const num = typeof amount === 'string' ? parseFloat(amount) : amount;
    if (isNaN(num)) return '';
    if (num >= 1000000) return '$' + (num / 1000000).toFixed(0) + 'M';
    if (num >= 1000) return '$' + (num / 1000).toFixed(0) + 'K';
    return '$' + num.toLocaleString();
}

function formatDate(dateStr) {
    if (!dateStr) return '';
    const date = parseCalendarDate(dateStr);
    if (!date) return '';
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

// ═══════════════════════════════════════════════
// MAIN PAGE COMPONENT
// ═══════════════════════════════════════════════
export default function PokerToursPage({ initialTours = [], houseSeries = [] }) {
    const router = useRouter();
    const [menuOpen, setMenuOpen] = useState(false);
    const menuConfig = useMemo(() => getMenuConfig('events'), []);

    // ─── Data State & SWR Hydration ───
    const [allTours, setTours] = useState(initialTours || []);
    const [loading, setLoading] = useState(false);
    
    const fetcher = async (url) => {
        const d = await etagFetchJson(url);
        if (d?.success === false) throw new Error(d?.error || 'Tours directory returned an error');
        const arr = Array.isArray(d) ? d : d?.data;
        if (!Array.isArray(arr)) throw new Error('Tours directory returned an invalid payload');
        return arr;
    };
    const { data: liveTours, error: swrError, mutate: refreshTours } = useSWR('/api/poker/tours?include_series=true&limit=100&traveling_only=true', fetcher, {
        fallbackData: initialTours,
        refreshInterval: 300000, // 5 min background refresh
        revalidateOnFocus: true
    });
    
    // Sync SWR payload to local state
    useEffect(() => {
        if (liveTours && Array.isArray(liveTours)) {
            setTours(liveTours);
            setLoading(false);
        }
    }, [liveTours]);
    const [allVenues, setAllVenues] = useState([]);
    const [userLocation, setUserLocation] = useState(null);
    const [iframeModal, setIframeModal] = useState({ isOpen: false, url: '', title: '' });
    const [geoNotice, setGeoNotice] = useState('');

    // ─── Filter State ───
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedType, setSelectedType] = useState('all');
    const [selectedRegion, setSelectedRegion] = useState('all');
    const [selectedState, setSelectedState] = useState('all');
    const [minGuaranteed, setMinGuaranteed] = useState('');
    const [sortBy, setSortBy] = useState('distance');
    const [dateRange, setDateRange] = useState('all');
    const [buyinFilter, setBuyinFilter] = useState('all');
    const [distanceFilter, setDistanceFilter] = useState('all');

    const [liveOnly, setLiveOnly] = useState(false);
    const searchInputRef = useRef(null);
    const [searchFocused, setSearchFocused] = useState(false);
    const [isInitialized, setIsInitialized] = useState(false);
    const [nowTick, setNowTick] = useState(0);

    // ─── Date range cutoff computation ───
    const dateRangeCutoff = useMemo(() => {
        if (dateRange === 'all') return null;
        const now = pokerCalendarStart();
        const daysMap = {
            '7d': 7, '14d': 14, '30d': 30, '60d': 60, '90d': 90,
            '6m': 180, '1y': 365,
        };
        const days = daysMap[dateRange];
        if (!days) return null;
        const cutoff = new Date(now);
        cutoff.setUTCDate(cutoff.getUTCDate() + days);
        return { start: now, end: cutoff };
    }, [dateRange, nowTick]);

    const tours = useMemo(() => {
        if (distanceFilter !== 'all' && !userLocation) return [];
        const nearby = localTours(allTours, userLocation, distanceFilter, allVenues);
        if (distanceFilter === 'all' && selectedState === 'all') return nearby;
        const range = dateRangeCutoff && {
            start: dateRangeCutoff.start.toISOString().slice(0, 10),
            end: dateRangeCutoff.end.toISOString().slice(0, 10),
        };
        return scopeTourDirectory(nearby, selectedState, searchQuery, range, tourStopRange);
    }, [allTours, userLocation, distanceFilter, allVenues, selectedState, searchQuery, dateRangeCutoff]);

    // Hydrate device-only favorites after mount so SSR and initial client render match.
    const [favorites, setFavorites] = useState({});

    // ─── Midnight safe ticker for date range cutoff ───
    useEffect(() => {
        const i = setInterval(() => setNowTick(Date.now()), 60000);
        return () => clearInterval(i);
    }, []);

    // ─── Cross-Tab Favorites Sync + Hydration ───
    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            const stored = localStorage.getItem('pnm_tour_favorites');
            if (stored) setFavorites(JSON.parse(stored));
        } catch {
            setFavorites({});
        }
        const handleStorage = (e) => {
            if (e.key === 'pnm_tour_favorites') {
                try {
                    setFavorites(JSON.parse(e.newValue || '{}'));
                } catch {
                    setFavorites({});
                }
            }
        };
        window.addEventListener('storage', handleStorage);
        return () => window.removeEventListener('storage', handleStorage);
    }, []);

    // ─── URL Deep-link: read all filter params on mount ───
    useEffect(() => {
        if (!router.isReady || isInitialized) return;
        
        const safeString = (val) => Array.isArray(val) ? val[0] : val;
        const q = safeString(router.query.q);
        const range = safeString(router.query.range);
        const type = safeString(router.query.type);
        const distance = safeString(router.query.distance);
        const buyin = safeString(router.query.buyin);
        const region = safeString(router.query.region);
        
        if (q) setSearchQuery(q);
        if (range && ['7d','14d','30d','60d','90d','6m','1y'].includes(range)) {
            setDateRange(range);
            setSortBy('date');
        }
        if (type && ['major','circuit','high_roller','regional','grassroots','charity'].includes(type)) {
            setSelectedType(type);
        }
        if (!(manualOnly() && savedDiscovery()) && distance && ['10','25','50','100','150','250','500','1000'].includes(distance)) {
            setDistanceFilter(distance);
        }
        if (buyin && ['low','mid','high','super'].includes(buyin)) {
            setBuyinFilter(buyin);
        }
        if (region && region !== 'all') {
            setSelectedRegion(region);
        }
        
        setIsInitialized(true);
    }, [router.isReady, router.query, isInitialized]);

    // ─── URL sync: update URL when filters change (without page reload) ───
    useEffect(() => {
        if (!isInitialized || !router.isReady) return;
        
        const params = {};
        if (searchQuery) params.q = searchQuery;
        if (dateRange !== 'all') params.range = dateRange;
        if (selectedType !== 'all') params.type = selectedType;
        if (distanceFilter !== 'all') params.distance = distanceFilter;
        if (buyinFilter !== 'all') params.buyin = buyinFilter;
        if (selectedRegion !== 'all') params.region = selectedRegion;

        const url = new URL(window.location);
        url.search = new URLSearchParams(params).toString();
        
        if (url.search !== window.location.search) {
            router.replace(url, undefined, { shallow: true });
        }
    }, [searchQuery, dateRange, selectedType, distanceFilter, buyinFilter, selectedRegion, isInitialized, router.isReady, router]);

    // ─── Keyboard shortcut: Cmd/Ctrl+K to focus search ───
    useEffect(() => {
        const handleKeyDown = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
                e.preventDefault();
                searchInputRef.current?.focus();
            }
            if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
                const tag = (e.target?.tagName || '').toLowerCase();
                if (tag !== 'input' && tag !== 'textarea' && tag !== 'select' && !e.target?.isContentEditable) {
                    e.preventDefault();
                    searchInputRef.current?.focus();
                }
            }
            // Escape to clear search
            if (e.key === 'Escape' && searchQuery) {
                setSearchQuery('');
                searchInputRef.current?.blur();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [searchQuery]);

    // ─── Auto-sort by date when date range is selected ───
    const handleDateRangeChange = useCallback((range) => {
        setDateRange(range);
        if (range !== 'all') {
            setSortBy('date');
        }
    }, []);

    // ─── Distance filter: auto-request geolocation when radius selected ───
    const origin = useOriginPicker(userLocation, point => {
        setUserLocation(point);
        setDistanceFilter(String(point.radius));
    }, distanceFilter === 'all' ? undefined : distanceFilter);
    const handleDistanceChange = useCallback((val) => {
        if (manualOnly()) origin.rememberRadius(val);
        if (val === 'all') {
            setDistanceFilter(val);
            return;
        }
        // If we already have user location, apply filter immediately
        if (userLocation) {
            setDistanceFilter(val);
            return;
        }
        if (manualOnly()) { setDistanceFilter(val); origin.open(); return; }
        // Need GPS — request it, then apply filter only on success
        if (!manualOnly() && typeof navigator !== 'undefined' && navigator.geolocation) {
            // Show the dropdown selection immediately for visual feedback
            setDistanceFilter(val);
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                    setGeoNotice('');
                },
                () => {
                    setGeoNotice('Location access is required for distance filtering. Enable location services, then try again.');

                },
                { timeout: 10000, enableHighAccuracy: false }
            );
        } else {
            setGeoNotice('This browser does not support geolocation. You can still browse tours by date, type, region, and buy-in.');
            setDistanceFilter(val);
        }
    }, [userLocation, origin.open, origin.rememberRadius]);

    // ─── Haversine distance calculation (miles) ───

    // ─── Fetch tours data (SWR replaces this, only location fetch remains) ───
    useEffect(() => {
        const scope = savedDiscovery();
        if (!scope && manualOnly()) return;
        if (scope) {
            setUserLocation(scope);
            setDistanceFilter(manualOnly() ? String(scope.radius) : new URLSearchParams(window.location.search).get('distance') || String(scope.radius));
            return;
        }

        let isMounted = true;
        // Try to get user location for the map (not tied to loading state)
        if (!manualOnly() && typeof navigator !== 'undefined' && navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (pos) => { if (isMounted) setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }) },
                () => {} // silent fail
            );
        }
        return () => { isMounted = false; };
    }, []);

    // ─── Fetch all venues for coordinate lookup ───
    useEffect(() => {
        let isMounted = true;
        const abortController = new AbortController();
        fetch('/data/poker-venue-directory-snapshot.json', { signal: abortController.signal })
            .then(r => r.json())
            .then(json => {
                if (!isMounted) return;
                const v = json.venues || json.data || json || [];
                setAllVenues(Array.isArray(v) ? v : []);
            })
            .catch((e) => {
                if (!isMounted || e.name === 'AbortError') return;
                setAllVenues([]);
            });
            
        return () => {
            isMounted = false;
            abortController.abort();
        };
    }, []);

    // ─── Fallback city coordinates for common poker tour locations ───
    
    // ─── Find venue coordinates by fuzzy name + city fallback ───
    const findVenueCoords = useCallback((stop) => {
        return hostPoint(stop, allVenues);
    }, [allVenues]);

    // ─── Compute current/next stop for each tour (used by both map and cards) ───
    // LIVE NOW needs today inside the stop's own dates AND the stop to belong
    // to the tour printing the badge. Every stop is read through
    // tourStopRange (its ISO dates) against the same America/Chicago poker
    // day the tours API uses, so the card and the API's upcoming list can no
    // longer disagree about whether a stop is still running.
    const tourCurrentStops = useMemo(() => {
        const today = tourCalendarToday();
        const result = {};

        tours.forEach(tour => {
            const stops = [
                ...(tour.stops_2026 || []),
                ...(tour.series_2026 || [])
            ];
            if (stops.length === 0) { result[tour.tour_code] = null; return; }

            let currentRunning = null;
            let currentRange = null;
            let nextUpcoming = null;
            let nextRange = null;

            for (const stop of stops) {
                const range = tourStopRange(stop);
                if (!range) continue;

                if (isTourStopLive(stop, tour.tour_code, today)) {
                    // The running stop that finishes first is the one to show.
                    if (!currentRange || range.end < currentRange.end) {
                        currentRunning = stop;
                        currentRange = range;
                    }
                } else if (range.start > today) {
                    if (!nextRange || range.start < nextRange.start) {
                        nextUpcoming = stop;
                        nextRange = range;
                    }
                }
            }

            result[tour.tour_code] = {
                currentRunning,
                nextUpcoming,
                activeStop: currentRunning || nextUpcoming,
                isLive: !!currentRunning,
            };
        });

        return result;
    }, [tours]);

    // The season label comes from the dates of the stops still to come.
    const seasonLabel = useMemo(() => tourSeasonLabel(
        tours.flatMap(tour => [...(tour.stops_2026 || []), ...(tour.series_2026 || []), ...(tour.upcoming_series || [])]),
        tourCalendarToday(),
    ), [tours]);

    // Build map markers: one active published stop per tour.
    // A tour headquarters is not a tour stop. Previous code fabricated a
    // headquarters stop (and ultimately fell back to the geographic center of
    // the US) so every tour appeared on the map even when no schedule-backed
    // location existed. The map now shows at most one current-or-next stop per
    // tour, and only when that stop's geography can be resolved.
    const tourPins = useMemo(() => {
        if (tours.length === 0) return [];
        const markers = [];
        const seen = new Set();

        tours.forEach(tour => {
            const stopInfo = tourCurrentStops[tour.tour_code];
            const stop = stopInfo?.activeStop;
            if (!stop) return;

            const venueMatch = findVenueCoords(stop);

            if (!venueMatch) return;

            // Use tour_code as key instead of lat/lng to guarantee one per tour
            if (seen.has(tour.tour_code)) return;
            seen.add(tour.tour_code);

            const stopCity = stop.location?.split(',')[0]?.trim() || stop.city || venueMatch.city || '';
            const stopState = stop.location?.split(',')[1]?.trim() || stop.state || venueMatch.state || '';

            markers.push({
                id: `tour-${tour.tour_code}-${stop.name || stop.venue || 'stop'}`,
                name: `${tour.tour_code}: ${stop.name || stop.venue || 'Tour Stop'}`,
                city: stopCity,
                state: stopState,
                latitude: venueMatch.latitude,
                longitude: venueMatch.longitude,
                venue_type: 'tour_stop',
                // Tour registry membership is not a five-star user trust
                // rating. Leave this unset rather than inventing confidence.
                trust_score: null,
                tour_code: tour.tour_code,
                tour_name: tour.tour_name || tour.tour_code,
                host_venue_logo_url: venueMatch.logo_url || null,
                stop_name: stop.name || stop.venue || 'Tour Stop',
                stop_venue: stop.venue || '',
                dates: stop.dates || '',
                is_running: stopInfo?.isLive || false,
            });
        });

        return markers;
    }, [tours, tourCurrentStops, findVenueCoords]);

    // ─── Get unique regions and types ───
    const availableTypes = useMemo(() => {
        const types = new Set();
        tours.forEach(t => { if (t.tour_type) types.add(t.tour_type); });
        return Array.from(types).sort();
    }, [tours]);

    const availableRegions = useMemo(() => {
        const regions = new Set();
        tours.forEach(t => {
            (t.regions || []).forEach(r => regions.add(r));
        });
        return Array.from(regions).sort();
    }, [tours]);

    // ─── Filtered & sorted tours ───
    const filteredTours = useMemo(() => {
        let result = [...tours];

        // Filter by live now
        if (liveOnly) {
            result = result.filter(t => Boolean(tourCurrentStops[t.tour_code]?.isLive));
        }

        // Filter by type
        if (selectedType !== 'all') {
            result = result.filter(t => t.tour_type === selectedType);
        }

        // Filter by region
        if (selectedRegion !== 'all') {
            result = result.filter(t =>
                (t.regions || []).some(r =>
                    r.toLowerCase().includes(selectedRegion.toLowerCase())
                )
            );
        }

        // Deep search — search across tour name, code, headquarters, AND all stops/venues/locations
        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase().trim();
            result = result.filter(t => {
                // Tour-level fields
                if ((t.tour_name || '').toLowerCase().includes(q)) return true;
                if ((t.tour_code || '').toLowerCase().includes(q)) return true;
                if ((t.headquarters || '').toLowerCase().includes(q)) return true;
                // Search through all stops and series
                const allStops = [...(t.stops_2026 || []), ...(t.series_2026 || []), ...(t.upcoming_series || [])];
                for (const stop of allStops) {
                    if ((stop.name || '').toLowerCase().includes(q)) return true;
                    if ((stop.venue || '').toLowerCase().includes(q)) return true;
                    if ((stop.location || '').toLowerCase().includes(q)) return true;
                    if ((stop.city || '').toLowerCase().includes(q)) return true;
                    if ((stop.state || '').toLowerCase().includes(q)) return true;
                    if ((stop.short_name || '').toLowerCase().includes(q)) return true;
                    if ((stop.dates || '').toLowerCase().includes(q)) return true;
                }
                // Search regions
                if ((t.regions || []).some(r => r.toLowerCase().includes(q))) return true;
                return false;
            });
        }

        // Buy-in range filter
        if (buyinFilter !== 'all') {
            const ranges = {
                'low':    { min: 0,     max: 400 },
                'mid':    { min: 400,   max: 1500 },
                'high':   { min: 1500,  max: 10000 },
                'super':  { min: 10000, max: Infinity },
            };
            const range = ranges[buyinFilter];
            if (range) {
                result = result.filter(t => {
                    const min = t.typical_buyins?.min || 0;
                    const max = t.typical_buyins?.max || min;
                    // Tour's buyin range overlaps with filter range
                    return max >= range.min && min <= range.max;
                });
            }
        }

        if (selectedState !== 'all') {
            const stUpper = selectedState.toUpperCase();
            result = result.filter(t => {
                const stops = [...(t.stops_2026 || []), ...(t.series_2026 || []), ...(t.upcoming_series || [])];
                if (String(t.state || '').toUpperCase() === stUpper) return true;
                return stops.some(s => {
                    if (String(s.state || '').toUpperCase() === stUpper) return true;
                    const loc = String(s.location || s.city || '');
                    return new RegExp(`\\b${stUpper}\\b`, 'i').test(loc);
                });
            });
        }
        if (minGuaranteed) {
            const minG = Number(minGuaranteed);
            if (Number.isFinite(minG) && minG > 0) {
                result = result.filter(t => {
                    const stops = [...(t.stops_2026 || []), ...(t.series_2026 || []), ...(t.upcoming_series || [])];
                    const topGtd = Math.max(
                        Number(t.main_event_guaranteed || t.total_guaranteed || 0),
                        ...stops.map(s => Number(s.guaranteed || s.main_event_guaranteed || s.total_guaranteed || 0)),
                    );
                    return topGtd >= minG;
                });
            }
        }

        // Distance filter — keep tours with at least one stop within radius
        if (distanceFilter !== 'all' && userLocation) {
            const maxMiles = parseInt(distanceFilter, 10);
            if (!isNaN(maxMiles)) {
                result = result.filter(t => {
                    // 1. If the API itself provided distance or coordinates directly on the tour, trust it!
                    if (t.latitude && t.longitude) {
                        const dist = haversineDistance(userLocation.lat, userLocation.lng, t.latitude, t.longitude);
                        if (dist <= maxMiles) return true;
                    }

                    // 2. Check stops_2026 and series_2026 (registry data with venue/location)
                    const allStops = [...(t.stops_2026 || []), ...(t.series_2026 || [])];
                    for (const stop of allStops) {
                        const coords = findVenueCoords(stop);
                        if (coords && coords.latitude && coords.longitude) {
                            const dist = haversineDistance(userLocation.lat, userLocation.lng, coords.latitude, coords.longitude);
                            if (dist <= maxMiles) return true;
                        }
                    }
                    // 3. Also check upcoming_series (API data) — resolve by venue/name/location
                    const upcomingSeries = t.upcoming_series || [];
                    for (const s of upcomingSeries) {
                        const coords = findVenueCoords({
                            venue: s.venue || s.short_name || '',
                            location: s.location || '',
                            name: s.short_name || s.name || '',
                        });
                        if (coords && coords.latitude && coords.longitude) {
                            const dist = haversineDistance(userLocation.lat, userLocation.lng, coords.latitude, coords.longitude);
                            if (dist <= maxMiles) return true;
                        }
                    }
                    return false;
                });
            }
        }

        // Date range filter — keep tours with at least one stop in range
        if (dateRangeCutoff) {
            const { start: rangeStart, end: rangeEnd } = dateRangeCutoff;
            result = result.filter(t => {
                const allStops = [...(t.stops_2026 || []), ...(t.series_2026 || [])];
                // Also check upcoming_series (API-provided pre-parsed dates)
                const upcomingSeries = t.upcoming_series || [];
                for (const s of upcomingSeries) {
                    if (s.start_date) {
                        const sDate = parseCalendarDate(s.start_date);
                        const eDate = parseCalendarDate(s.end_date) || sDate;
                        if (!sDate) continue;
                        if (eDate >= rangeStart && sDate <= rangeEnd) return true;
                    }
                }
                for (const stop of allStops) {
                    const dates = parseStopDates(stop.dates);
                    if (!dates) continue;
                    // Stop overlaps with range if stop.end >= rangeStart AND stop.start <= rangeEnd
                    if (dates.end >= rangeStart && dates.start <= rangeEnd) return true;
                }
                return false;
            });
        }

        // Sort
        switch (sortBy) {
            case 'distance':
                if (userLocation && userLocation.lat && userLocation.lng) {
                    const distCache = new Map();
                    for (const t of result) {
                        let minD = Infinity;
                        const allStops = [...(t.stops_2026 || []), ...(t.series_2026 || [])];
                        for (const stop of allStops) {
                            const coords = findVenueCoords(stop);
                            if (coords && coords.latitude && coords.longitude) {
                                const d = haversineDistance(userLocation.lat, userLocation.lng, coords.latitude, coords.longitude);
                                if (d < minD) minD = d;
                            }
                        }
                        const upcomingSeries = t.upcoming_series || [];
                        for (const s of upcomingSeries) {
                            const coords = findVenueCoords({
                                venue: s.venue || s.short_name || '',
                                location: s.location || '',
                                name: s.short_name || s.name || '',
                            });
                            if (coords && coords.latitude && coords.longitude) {
                                const d = haversineDistance(userLocation.lat, userLocation.lng, coords.latitude, coords.longitude);
                                if (d < minD) minD = d;
                            }
                        }
                        distCache.set(t, minD);
                    }
                    result.sort((a, b) => {
                        const distA = distCache.get(a) ?? Infinity;
                        const distB = distCache.get(b) ?? Infinity;
                        if (distA === Infinity && distB === Infinity) {
                            return (a.priority || 99) - (b.priority || 99);
                        }
                        return distA - distB;
                    });
                } else {
                    // Fallback to priority if no user location
                    result.sort((a, b) => (a.priority || 99) - (b.priority || 99));
                }
                break;
            case 'priority': result.sort((a, b) => (a.priority || 99) - (b.priority || 99)); break;
            case 'date': 
                result.sort((a, b) => {
                    const getNextDate = (t) => {
                        // 1. Check upcoming_series (from API merge)
                        const series = t.upcoming_series || [];
                        if (series.length > 0 && series[0].start_date) {
                            return series[0].start_date;
                        }
                        // 2. Parse stops_2026 / series_2026 dates
                        const allStops = [...(t.stops_2026 || []), ...(t.series_2026 || [])];
                        if (allStops.length === 0) return '9999-12-31';
                        const parsed = allStops.map(s => parseStopDates(s.dates)).filter(Boolean);
                        const today = pokerCalendarStart();
                        const upcoming = parsed.filter(d => d.end >= today).sort((x, y) => x.start - y.start);
                        if (upcoming.length > 0) return upcoming[0].start.toISOString().split('T')[0];
                        return '9999-12-31';
                    };
                    return getNextDate(a).localeCompare(getNextDate(b));
                }); 
                break;
            case 'name': result.sort((a, b) => (a.tour_name || '').localeCompare(b.tour_name || '')); break;
            case 'type': result.sort((a, b) => (a.tour_type || '').localeCompare(b.tour_type || '')); break;
            case 'series': result.sort((a, b) => (b.upcoming_series?.length || 0) - (a.upcoming_series?.length || 0)); break;
            default: break;
        }

        return result;
    }, [tours, liveOnly, tourCurrentStops, selectedType, selectedRegion, selectedState, minGuaranteed, searchQuery, sortBy, parseStopDates, dateRangeCutoff, buyinFilter, distanceFilter, userLocation, findVenueCoords, haversineDistance]);
    const tourVenuesForMap = useMemo(() => {
        const allowed = new Set(filteredTours.map(t => t.tour_code));
        return tourPins.filter(pin => allowed.has(pin.tour_code));
    }, [filteredTours, tourPins]);


    // ─── Compute total matching stops across filtered tours (deduplicated) ───
    const totalMatchingStops = useMemo(() => {
        let count = 0;
        const today = pokerCalendarStart();
        filteredTours.forEach(t => {
            const seenKeys = new Set();
            const allStops = [...(t.stops_2026 || []), ...(t.series_2026 || [])];
            allStops.forEach(s => {
                const dates = parseStopDates(s.dates);
                if (!dates) return;
                if (dates.end >= today) {
                    if (!dateRangeCutoff || (dates.end >= dateRangeCutoff.start && dates.start <= dateRangeCutoff.end)) {
                        const startIso = dates.start.toISOString().slice(0, 10);
                        const normName = String(s.name || s.venue || '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 24);
                        const key = `${startIso}:${normName}`;
                        if (!seenKeys.has(key)) {
                            seenKeys.add(key);
                            count++;
                        }
                    }
                }
            });
            // Only add upcoming_series entries not already counted above
            (t.upcoming_series || []).forEach(s => {
                if (s.start_date) {
                    const sDate = parseCalendarDate(s.start_date);
                    const eDate = parseCalendarDate(s.end_date) || sDate;
                    if (!sDate) return;
                    if (eDate >= today) {
                        if (!dateRangeCutoff || (eDate >= dateRangeCutoff.start && sDate <= dateRangeCutoff.end)) {
                            const startIso = sDate.toISOString().slice(0, 10);
                            const normName = String(s.short_name || s.name || s.venue || '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 24);
                            const key = `${startIso}:${normName}`;
                            if (!seenKeys.has(key)) {
                                seenKeys.add(key);
                                count++;
                            }
                        }
                    }
                }
            });
        });
        return count;
    }, [filteredTours, parseStopDates, dateRangeCutoff]);

    // ─── Compute matching stops for a given tour (for highlighting) ───
    const getMatchingStops = useCallback((tour) => {
        if (!searchQuery.trim() && !dateRangeCutoff) return null;
        const q = searchQuery.toLowerCase().trim();
        const allStops = [...(tour.stops_2026 || []), ...(tour.series_2026 || [])];
        const today = pokerCalendarStart();
        const matched = [];

        for (const stop of allStops) {
            const dates = parseStopDates(stop.dates);
            if (!dates || dates.end < today) continue;

            let dateMatch = true;
            if (dateRangeCutoff) {
                dateMatch = dates.end >= dateRangeCutoff.start && dates.start <= dateRangeCutoff.end;
            }
            if (!dateMatch) continue;

            let textMatch = !q; // If no search query, all date-matching stops pass
            if (q) {
                textMatch = [
                    stop.name, stop.venue, stop.location, stop.city, stop.state, stop.short_name, stop.dates
                ].some(field => (field || '').toLowerCase().includes(q));
            }

            // When search + date are both active, require BOTH to match
            // When only date is active, show all date-matching stops
            // When only search is active, show all text-matching stops
            const include = q ? (textMatch && dateMatch) : dateMatch;
            if (include) {
                matched.push({
                    ...stop,
                    start_date: dates.start.toISOString().split('T')[0],
                    end_date: dates.end.toISOString().split('T')[0],
                    isSearchMatch: textMatch && !!q,
                });
            }
        }
        return matched.length > 0 ? matched.sort((a, b) => a.start_date.localeCompare(b.start_date)) : null;
    }, [searchQuery, dateRangeCutoff, parseStopDates]);

    // ─── Count active filters ───
    const activeFilterCount = useMemo(() => {
        let count = 0;
        if (searchQuery) count++;
        if (dateRange !== 'all') count++;
        if (selectedType !== 'all') count++;
        if (selectedRegion !== 'all') count++;
        if (selectedState !== 'all') count++;
        if (minGuaranteed) count++;
        if (buyinFilter !== 'all') count++;
        if (distanceFilter !== 'all') count++;
        if (liveOnly) count++;
        return count;
    }, [searchQuery, dateRange, selectedType, selectedRegion, selectedState, minGuaranteed, buyinFilter, distanceFilter, liveOnly]);

    // Stationary directory entries carry no verified stop coordinates.
    // Keep their crawlable links on the full directory only.
    const directorySeries = activeFilterCount === 0 ? houseSeries : [];

    // ─── Favorites toggle ───
    const toggleFavorite = useCallback((tourCode, e) => {
        if (e) { e.stopPropagation(); e.preventDefault(); }
        setFavorites(prev => {
            // Read from localStorage synchronously to ensure we don't overwrite changes from other tabs
            let current = prev;
            try {
                const stored = localStorage.getItem('pnm_tour_favorites');
                if (stored) current = JSON.parse(stored);
            } catch (error) {
                console.warn('[App] Handled exception:', error?.message || error);
                current = prev;
            }
            
            const next = { ...current };
            if (next[tourCode]) delete next[tourCode];
            else next[tourCode] = Date.now();
            try {
                localStorage.setItem('pnm_tour_favorites', JSON.stringify(next));
            } catch (error) {
                console.warn('[App] Handled exception:', error?.message || error);
                return next;
            }
            return next;
        });
    }, []);

    // ─── Navigate to tour detail ───
    // The card click and the card's Details link go to the same URL, and it is
    // the URL the sitemap offers. Built once in pages/api/poker/tours.js, so a
    // tour held under two database codes cannot send a click to the duplicate.
    const handleTourClick = useCallback((tour) => {
        const href = tour.detail_path || (tour.tour_code ? tourCanonical(tour.tour_code) : null);
        if (href) {
            router.push(href);
        }
    }, [router]);

    return (
        <>
            <Head>
                <title>Poker Tours: Series And Circuits | Smarter.Poker</title>
                <meta name="description" content="Browse all major US poker tours including WSOP, WPT, MSPT, RGPS, and Heartland Poker Tour. Find upcoming series, tour stops, schedules, and venues." />
                <link key="canonical" rel="canonical" href="https://smarter.poker/hub/poker-tours" />
                <link key="hreflang-en" rel="alternate" hrefLang="en" href="https://smarter.poker/hub/poker-tours" />
                <link key="hreflang-default" rel="alternate" hrefLang="x-default" href="https://smarter.poker/hub/poker-tours" />
                <link key="alternate-markdown" rel="alternate" type="text/markdown" title="Markdown" href="https://smarter.poker/hub/poker-tours.md" />
                <link key="alternate-rss" rel="alternate" type="application/rss+xml" title="Smarter.Poker RSS Feed" href="https://smarter.poker/feed.xml" />
                <link key="alternate-llms" rel="alternate" type="text/plain" title="LLMs Index" href="https://smarter.poker/llms.txt" />
                <meta key="og-title" property="og:title" content="Poker Tours Directory | Smarter.Poker" />
                <meta key="og-description" property="og:description" content="Browse traveling poker tours, upcoming stops, and tournament circuits in one national directory." />
                <meta key="og-url" property="og:url" content="https://smarter.poker/hub/poker-tours" />
                <meta key="og-image" property="og:image" content="https://smarter.poker/api/og/tool-card?tool=series&title=Poker+Tours+Directory&subtitle=Browse+WSOP%2C+WPT%2C+MSPT%2C+RGPS+And+Major+Poker+Circuits&statLabel=POKER+TOURS&statValue=2026+CIRCUITS" />
                <meta key="og-image-type" property="og:image:type" content="image/png" />
                <meta key="og-image-width" property="og:image:width" content="1200" />
                <meta key="og-image-height" property="og:image:height" content="630" />
                <meta key="twitter-card" name="twitter:card" content="summary_large_image" />
                <meta key="twitter-image" name="twitter:image" content="https://smarter.poker/api/og/tool-card?tool=series&title=Poker+Tours+Directory&subtitle=Browse+WSOP%2C+WPT%2C+MSPT%2C+RGPS+And+Major+Poker+Circuits&statLabel=POKER+TOURS&statValue=2026+CIRCUITS" />
            
                <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializePokerJsonLd({
                    "@context": "https://schema.org",
                    "@type": "ItemList",
                    "itemListElement": [...filteredTours, ...directorySeries]
                        .filter(t => t && t.detail_path && t.tour_name)
                        .map((t, i) => ({
                            "@type": "ListItem",
                            "position": i + 1,
                            "item": {
                                "@type": "SportsOrganization",
                                "name": t.tour_name,
                                "url": "https://smarter.poker" + t.detail_path
                            }
                        }))
                })}} />
                <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializePokerJsonLd({
                    '@context': 'https://schema.org',
                    '@graph': normalizeJsonLdGraph([
                        datasetSchema({
                            path: '/hub/poker-tours',
                            name: 'Smarter.Poker Major Traveling Poker Tours & Circuits Dataset',
                            description: 'National Directory Of Major Traveling Poker Tours, Circuit Stops, And Championship Festivals Including WSOP, WPT, MSPT, RGPS, And PokerGO Tour.',
                            keywords: ['Poker Tours', 'WSOP Circuit', 'World Poker Tour', 'Mid-States Poker Tour', 'RunGood Poker Series'],
                            variableMeasured: ['Tour Stop Dates', 'Host Venue Location', 'Main Event Buy-In', 'Series Schedule'],
                        }),
                        {
                            '@type': 'CollectionPage',
                            '@id': 'https://smarter.poker/hub/poker-tours#page',
                            url: 'https://smarter.poker/hub/poker-tours',
                            name: 'Poker Tours Directory | Smarter.Poker',
                            description: 'Browse traveling poker tours, upcoming stops, and tournament circuits in one national directory.',
                            speakable: {
                                '@type': 'SpeakableSpecification',
                                cssSelector: ['h1', 'p'],
                            },
                        },
                        faqSchema(POKER_TOURS_FAQS, '/hub/poker-tours'),
                        breadcrumbSchema([
                            ['Home', '/'],
                            ['Poker Near Me', '/hub/poker-near-me/lobby'],
                            ['Poker Tours', '/hub/poker-tours'],
                        ]),
                    ].filter(Boolean)),
                }) }} />
</Head>

            <div className="pnm-page pnm-map-directory">
                {/* Space Background */}
                <div className="space-bg" />
                <div className="space-overlay" />

                {/* Header */}
                <UniversalHeader pageDepth={1} onMenuClick={() => setMenuOpen(true)} onBackClick={() => {
                    router.back();
                }} />

                <PokerNearMeFamilyNav />

                {/* Hamburger Menu */}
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

                {/* ═══ PAGE TITLE ═══ */}
                <div className="pnm-title-bar pnm-sd-titlebar">
                    <div className="smarterdesign"><PnmImageHeader route="tours" /></div>
                    <p className="pnm-subtitle">{filteredTours.length} {filteredTours.length === 1 ? 'Tour' : 'Tours'} &bull; {availableTypes.length} {availableTypes.length === 1 ? 'Type' : 'Types'}{seasonLabel ? <> &bull; {seasonLabel}</> : null}</p>

                    {/* ═══ MAIN SEARCH BAR + DATE DROPDOWN ═══ */}
                    <form className="tours-search-bar" onSubmit={e => e.preventDefault()}>
                        <div className={`tours-search-wrap${searchFocused ? ' focused' : ''}`}>
                            <PokerNearMeConsoleIcon name="search" className="tours-glyph" />
                            <input
                                ref={searchInputRef}
                                type="text"
                                className="tours-search-bar-input"
                                placeholder="Search Tours, Venues Or Cities"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                spellCheck={false}
                                onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                                onFocus={() => setSearchFocused(true)}
                                onBlur={() => setSearchFocused(false)}
                                autoComplete="off"
                                aria-label="Search poker tours, venues, and cities"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    className="tours-search-clear"
                                    onClick={() => { setSearchQuery(''); searchInputRef.current?.focus(); }}
                                    aria-label="Clear search"
                                >
                                    <PokerNearMeConsoleIcon name="close" className="tours-glyph" />
                                </button>
                            )}

                        </div>
                    </form>
                </div>

                {origin.picker}
                {origin.manual && <button type="button" className="pnm-console-cta" onClick={origin.open}>
                    {userLocation ? 'Change Area' : 'Enter ZIP Or Drop A Pin'}
                </button>}
                <details className="pnm-map-directory-filters">
                    <summary>Dates And Distance</summary>
                    <div className="pnm-map-directory-filter-row">
                            {/* Date Range Dropdown — integrated into search bar */}
                            <div className="tours-date-divider" />
                            <select
                                className="tours-date-select"
                                value={dateRange}
                                onChange={e => handleDateRangeChange(e.target.value)}
                                aria-label="Filter by date range"
                            >
                                <option value="all">All Dates</option>
                                <option value="7d">Next 7 Days</option>
                                <option value="14d">Next 2 Weeks</option>
                                <option value="30d">Next 30 Days</option>
                                <option value="60d">Next 2 Months</option>
                                <option value="90d">Next 3 Months</option>
                                <option value="6m">Next 6 Months</option>
                                <option value="1y">Next Year</option>
                            </select>
                            {/* Distance Radius Dropdown */}
                            <div className="tours-date-divider" />
                            <select
                                className="tours-date-select tours-distance-select"
                                value={distanceFilter}
                                onChange={e => handleDistanceChange(e.target.value)}
                                aria-label="Filter by distance"
                            >
                                {(!origin.manual || !userLocation) && <option value="all">Any Distance</option>}
                                <option value="10">Within 10 Miles</option>
                            <option value="25">Within 25 Miles</option>
                            <option value="150">Within 150 Miles</option>
                            <option value="50">Within 50 Miles</option>
                                <option value="100">Within 100 Miles</option>
                                {(!origin.manual || !userLocation) && <option value="250">Within 250 Miles</option>}
                                {(!origin.manual || !userLocation) && <option value="500">Within 500 Miles</option>}
                                {(!origin.manual || !userLocation) && <option value="1000">Within 1,000 Miles</option>}
                            </select>
                        {distanceFilter !== 'all' && !userLocation && (
                            <span role="status">Choose An Area To See Matches, Or Choose Any Distance.</span>
                        )}                    </div>
                </details>

                {geoNotice && (
                    <div className="tours-geo-notice" role="alert">
                        <span>{geoNotice}</span>
                        <button type="button" onClick={() => setGeoNotice('')} aria-label="Dismiss location notice">Dismiss</button>
                    </div>
                )}

                {swrError && (
                    <VenueOfflineBanner
                        cachedAt={Date.now()}
                        entityLabel="Poker Tours Directory"
                        onRetry={() => refreshTours()}
                    />
                )}

                {/* ═══ SIDEBAR + MAIN LAYOUT ═══ */}
                <div className="pnm-layout">

                    

                    {/* ─── MAIN CONTENT ─── */}
                    <SkipToMainLink targetId="main-content" />
                    <main id="main-content" className="pnm-main">

                        {/* ═══ MAP ═══ */}
                        <div className="tours-map-container">
                            <MapErrorBoundary>
                            <VenueMap
                                venues={tourVenuesForMap}
                                userLocation={userLocation}
                                hideLegend={true}
                                uniformColor="#ffffff"
                                disableClustering={true}
                                mapEyebrow="Tour circuit map"
                                mapTitle="Traveling Poker Tours"
                                mapDetail={`${tourVenuesForMap.length} upcoming destinations · select a marker for tour details`}
                                onOpenIframeModal={(url, title) => setIframeModal({ isOpen: true, url: safeHref(url), title })}
                            />
                        </MapErrorBoundary>
                        </div>

                        {/* ═══ RESULTS BAR ═══ */}
                        <div className="tours-results-bar">
                            <div className="tours-results-count">
                                <strong>{filteredTours.length}</strong> {filteredTours.length === 1 ? 'Tour' : 'Tours'}
                                {totalMatchingStops > 0 && <span className="tours-stops-count"> &bull; {totalMatchingStops} Upcoming {totalMatchingStops !== 1 ? 'Stops' : 'Stop'}</span>}
                                {searchQuery && <span className="tours-results-query"> &bull; Matching "{searchQuery}"</span>}
                                {dateRange !== 'all' && <span className="tours-results-query"> &bull; {{
                                    '7d': 'Next 7 Days', '14d': 'Next 2 Weeks', '30d': 'Next 30 Days',
                                    '60d': 'Next 2 Months', '90d': 'Next 3 Months', '6m': 'Next 6 Months', '1y': 'Next Year'
                                }[dateRange]}</span>}
                                {buyinFilter !== 'all' && <span className="tours-results-query"> &bull; {{
                                    'low': 'Low Stakes', 'mid': 'Mid Stakes', 'high': 'High Stakes', 'super': 'Super High'
                                }[buyinFilter]}</span>}
                                {distanceFilter !== 'all' && <span className="tours-results-query"> &bull; Within {distanceFilter} Miles</span>}
                            </div>
                            <div className="tours-results-actions">
                                {activeFilterCount > 0 && (
                                    <button
                                        className="tours-clear-all-btn"
                                        onClick={() => { setSearchQuery(''); setDateRange('all'); setSelectedType('all'); setSelectedRegion('all'); setSelectedState('all'); setMinGuaranteed(''); setBuyinFilter('all'); setDistanceFilter(manualOnly() && savedDiscovery() ? String(savedDiscovery().radius) : 'all'); setLiveOnly(false); setSortBy('distance'); }}
                                    >
                                        Clear All ({activeFilterCount})
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="tours-clear-all-btn"
                                    aria-pressed={liveOnly}
                                    onClick={() => setLiveOnly(v => !v)}
                                    style={liveOnly ? { borderColor: '#57b3ff', color: '#8dccff' } : undefined}
                                >
                                    {liveOnly ? 'Live Now Only: On' : 'Live Now Only'}
                                </button>
                                <div className="tours-results-sort">
                                    <label htmlFor="tour-type-filter">Type:</label>
                                    <select id="tour-type-filter" aria-label="Filter tours by type" value={selectedType} onChange={e => setSelectedType(e.target.value)}>
                                        <option value="all">All Types</option>
                                        {availableTypes.map(tp => (
                                            <option key={tp} value={tp}>{TOUR_TYPE_INFO[tp]?.label || tp}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="tours-results-sort">
                                    <label htmlFor="tour-buyin-filter">Buy-In:</label>
                                    <select id="tour-buyin-filter" aria-label="Filter tours by buy-in" value={buyinFilter} onChange={e => setBuyinFilter(e.target.value)}>
                                        <option value="all">All</option>
                                        <option value="low">Low ($0 - $400)</option>
                                        <option value="mid">Mid ($400 - $1.5K)</option>
                                        <option value="high">High ($1.5K - $10K)</option>
                                        <option value="super">Super ($10K+)</option>
                                    </select>
                                </div>
                                <div className="tours-results-sort">
                                    <label htmlFor="tour-region-filter">Region:</label>
                                    <select id="tour-region-filter" aria-label="Filter tours by region" value={selectedRegion} onChange={e => setSelectedRegion(e.target.value)}>
                                        <option value="all">All</option>
                                        {availableRegions.map(r => (
                                            <option key={r} value={r}>{r}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="tours-results-sort">
                                    <label htmlFor="tour-state-filter">State:</label>
                                    <select id="tour-state-filter" data-testid="tour-state-filter" aria-label="Filter tours by state" value={selectedState} onChange={e => setSelectedState(e.target.value)}>
                                        <option value="all">All States</option>
                                        {['AZ', 'CA', 'CO', 'CT', 'FL', 'IA', 'IL', 'IN', 'LA', 'MA', 'MD', 'MI', 'MN', 'MS', 'NC', 'ND', 'NJ', 'NV', 'NY', 'OH', 'OK', 'OR', 'PA', 'SD', 'TX', 'WA', 'WI'].map(st => (
                                            <option key={st} value={st}>{st}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="tours-results-sort">
                                    <label htmlFor="tour-gtd-filter">GTD:</label>
                                    <select id="tour-gtd-filter" data-testid="tour-gtd-filter" aria-label="Filter tours by guarantee" value={minGuaranteed} onChange={e => setMinGuaranteed(e.target.value)}>
                                        <option value="">Any GTD</option>
                                        <option value="100000">$100K+ GTD</option>
                                        <option value="500000">$500K+ GTD</option>
                                        <option value="1000000">$1M+ GTD</option>
                                    </select>
                                </div>
                                <div className="tours-results-sort">
                                    <label htmlFor="tour-sort-order">Sort:</label>
                                    <select id="tour-sort-order" aria-label="Sort poker tours" value={sortBy} onChange={e => setSortBy(e.target.value)}>
                                        <option value="distance">Nearest To You</option>
                                        <option value="priority">Priority</option>
                                        <option value="date">Next Upcoming Date</option>
                                        <option value="name">Name A-Z</option>
                                        <option value="type">Tour Type</option>
                                        <option value="series">Upcoming Series</option>
                                    </select>
                                </div>
                            </div>
                        </div>

                        {/* ═══ TOUR CARDS GRID ═══ */}
                        {loading ? (
                            <div className="tours-loading">
                                <div className="tours-spinner" />
                                <span>Loading Tours...</span>
                            </div>
                        ) : filteredTours.length === 0 ? (
                            <div className="tours-empty">
                                <PokerNearMeConsoleIcon name="info" className="tours-glyph" />
                                <h3>No Matching Tours</h3>
                                <p>No Tours Match Your Current Filters{searchQuery ? ` for "${searchQuery}"` : ''}{dateRange !== 'all' ? ` within ${{'7d':'7 days','14d':'2 weeks','30d':'30 days','60d':'2 months','90d':'3 months','6m':'6 months','1y':'1 year'}[dateRange]}` : ''}{distanceFilter !== 'all' ? ` within ${distanceFilter} miles` : ''}.</p>
                                <button
                                    className="tours-empty-reset"
                                    onClick={() => { setSearchQuery(''); setDateRange('all'); setSelectedType('all'); setSelectedRegion('all'); setSelectedState('all'); setMinGuaranteed(''); setBuyinFilter('all'); setDistanceFilter(manualOnly() && savedDiscovery() ? String(savedDiscovery().radius) : 'all'); setLiveOnly(false); setSortBy('distance'); }}
                                >
                                    Reset All Filters
                                </button>
                            </div>
                        ) : (
                            <div className="tours-grid">
                                {filteredTours.map(tour => (
                                    <TourCard 
                                        key={tour.tour_code || tour.tour_name}
                                        tour={tour}
                                        tourCurrentStops={tourCurrentStops}
                                        favorites={favorites}
                                        toggleFavorite={toggleFavorite}
                                        handleTourClick={handleTourClick}
                                        searchQuery={searchQuery}
                                        dateRangeCutoff={dateRangeCutoff}
                                        getMatchingStops={getMatchingStops}
                                    />
                                ))}
                            </div>
                        )}

                        {/* ═══ HOUSE SERIES AT ONE VENUE ═══
                            These are real pages in the sitemap that the
                            traveling tours grid excludes on purpose, so
                            nothing on the site linked to them and a crawler
                            following links never reached any of the six.
                            Server rendered, plain links, no filters. */}
                        {directorySeries.length > 0 && (
                            <section className="house-series" aria-labelledby="house-series-heading">
                                <h2 id="house-series-heading" className="house-series-title">House Series At One Venue</h2>
                                <p className="house-series-note">
                                    These Series Run At A Single Property Rather Than Travelling
                                    Between Stops, So They Sit Outside The Tour Grid Above. Each One
                                    Keeps Its Own Schedule Page.
                                </p>
                                <ul className="house-series-list">
                                    {directorySeries.filter(h => h && h.detail_path).map(h => (
                                        <li key={h.tour_code}>
                                            <Link href={h.detail_path} className="house-series-link">
                                                <span className="house-series-name">{h.tour_name || h.tour_code}</span>
                                                {h.headquarters && (
                                                    <span className="house-series-where">{h.headquarters}</span>
                                                )}
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}

                        <div style={{ maxWidth: 1120, margin: '24px auto', padding: '0 16px' }}>
                            <SmarterAccountUnlockGate compact
                                variant="live-venue-intel"
                                context="hub-poker-tours"
                                redirectPath="/hub/poker-tours"
                            />
                        </div>
                        <FaqSection faqs={POKER_TOURS_FAQS} />
                        <HubPageSummary page="poker-tours" />
                    </main>
                </div>

                {/* Modals */}
                {iframeModal.isOpen && (
                    <IframeModal
                        isOpen={iframeModal.isOpen}
                        onClose={() => setIframeModal({ isOpen: false, url: '', title: '' })}
                        url={iframeModal.url}
                        title={iframeModal.title}
                    />
                )}

                {/* ═══════════════════════════════════════ */}
                {/* STYLES — Reuses PNM architecture       */}
                {/* ═══════════════════════════════════════ */}
                <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `
                    /* ═══ HOUSE SERIES INDEX ═══ */
                    .house-series {
                        width: min(calc(100% - 32px), 1200px);
                        margin: 28px auto 8px;
                        padding: 18px 20px 20px;
                        border: 1px solid rgba(148,163,184,0.18);
                        border-radius: 14px;
                        background: rgba(15,23,42,0.45);
                    }
                    .house-series-title {
                        margin: 0 0 6px;
                        font-size: clamp(15px, 1.8vw, 19px);
                        font-weight: 800;
                        letter-spacing: 0.6px;
                        color: #e2e8f0;
                    }
                    .house-series-note {
                        margin: 0 0 14px;
                        font-size: 13px;
                        line-height: 1.55;
                        color: rgba(148,163,184,0.85);
                        max-width: 70ch;
                    }
                    .house-series-list {
                        list-style: none;
                        margin: 0;
                        padding: 0;
                        display: grid;
                        grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
                        gap: 10px;
                    }
                    .house-series-link {
                        display: flex;
                        flex-direction: column;
                        gap: 3px;
                        padding: 11px 13px;
                        border: 1px solid rgba(148,163,184,0.22);
                        border-radius: 10px;
                        background: rgba(30,41,59,0.55);
                        color: #f1f5f9;
                        text-decoration: none;
                        transition: border-color 0.15s ease, background 0.15s ease;
                    }
                    .house-series-link:hover,
                    .house-series-link:focus-visible {
                        border-color: rgba(56,189,248,0.6);
                        background: rgba(30,41,59,0.85);
                    }
                    .house-series-name { font-size: 14px; font-weight: 700; }
                    .house-series-where { font-size: 12px; color: rgba(148,163,184,0.8); }

                    .pnm-page {
                        min-height: 100vh;
                        padding-bottom: 70px;
                        display: flex;
                        flex-direction: column;
                        position: relative;
                        color: #fff;
                        font-family: 'Inter', -apple-system, sans-serif;
                        overflow-x: hidden;
                    }

                    /* ═══ PAGE TITLE BAR ═══ */
                    .pnm-title-bar {
                        text-align: center;
                        padding: clamp(12px, 2vh, 28px) 20px clamp(8px, 1.5vh, 18px);
                        position: relative;
                        flex-shrink: 0;
                    }
                    .pnm-title {
                        font-size: clamp(22px, 3.5vw, 36px);
                        font-weight: 900;
                        letter-spacing: clamp(1.5px, 0.3vw, 3px);
                        margin: 0;
                        background: linear-gradient(135deg, #ffffff 0%, #ffffff 40%, #ffffff 60%, #ffffff 100%);
                        -webkit-background-clip: text;
                        -webkit-text-fill-color: transparent;
                        background-clip: text;
                        text-shadow: none;
                        filter: drop-shadow(0 0 20px rgba(255,255,255,0.3));
                    }
                    .pnm-subtitle {
                        margin: clamp(3px, 0.5vh, 6px) 0 0;
                        font-size: clamp(11px, 1.2vw, 14px);
                        color: rgba(148,163,184,0.6);
                        letter-spacing: 1px;
                        font-weight: 500;
                    }
                    .tours-geo-notice {
                        width: min(calc(100% - 32px), 760px);
                        min-height: 46px;
                        margin: 0 auto 14px;
                        padding: 10px 12px 10px 14px;
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        gap: 12px;
                        border: 1px solid #526071;
                        border-radius: 3px;
                        background: #090e16;
                        box-shadow: inset 2px 0 0 #38bdf8, inset 0 0 0 1px rgba(255,255,255,.035);
                        color: #cbd5e1;
                        font-size: 13px;
                        line-height: 1.45;
                    }
                    .tours-geo-notice button {
                        min-height: 40px;
                        flex: 0 0 auto;
                        border: 1px solid #526071;
                        border-radius: 2px;
                        padding: 0 13px;
                        background: #0d131c;
                        color: #bae6fd;
                        font: inherit;
                        font-size: 12px;
                        font-weight: 800;
                        letter-spacing: .08em;
                        cursor: pointer;
                    }
                    .tours-geo-notice button:focus-visible {
                        outline: 2px solid #e0f2fe;
                        outline-offset: 2px;
                    }

                    /* ═══ MAIN SEARCH BAR ═══ */
                    .tours-search-bar {
                        max-width: 440px;
                        margin: 16px auto 0;
                        width: 100%;
                        padding: 0 16px;
                    }
                    .tours-search-wrap {
                        display: flex;
                        align-items: center;
                        gap: 10px;
                        padding: 0 16px;
                        height: 44px;
                        background: rgba(6, 21, 37, 0.7);
                        backdrop-filter: blur(16px);
                        -webkit-backdrop-filter: blur(16px);
                        border: 1px solid rgba(110, 231, 239, 0.2);
                        border-radius: 28px;
                        transition: all 0.3s cubic-bezier(0.4,0,0.2,1);
                        box-shadow: 0 4px 20px rgba(0,0,0,0.25);
                    }
                    .tours-search-wrap.focused {
                        border-color: rgba(110, 231, 239, 0.5);
                        box-shadow: 0 0 24px rgba(110, 231, 239, 0.12);
                    }
                    .tours-search-bar-icon {
                        flex-shrink: 0;
                        color: rgba(255,255,255,0.5);
                        transition: color 0.3s;
                    }
                    .tours-search-wrap.focused .tours-search-bar-icon {
                        color: rgba(255,255,255,0.5);
                    }
                    .tours-search-bar-input {
                        flex: 1;
                        background: transparent;
                        border: none;
                        color: #e0e8f0;
                        font-size: 16px;
                        font-family: inherit;
                        font-weight: 500;
                        outline: none;
                        min-width: 0;
                        letter-spacing: 0.02em;
                    }
                    .tours-search-bar-input::placeholder {
                        color: #9aa8b5;
                        font-weight: 400;
                    }
                    .tours-search-clear {
                        flex-shrink: 0;
                        width: 30px;
                        height: 30px;
                        border-radius: 50%;
                        border: none;
                        background: rgba(255,255,255,0.08);
                        color: rgba(148,163,184,0.6);
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        cursor: pointer;
                        transition: all 0.2s;
                    }
                    .tours-search-clear:hover {
                        background: rgba(239,68,68,0.15);
                        color: #ef4444;
                    }

                    /* ═══ DATE DROPDOWN (inside search bar) ═══ */
                    .tours-date-divider {
                        width: 1px;
                        height: 28px;
                        background: rgba(255,255,255,0.2);
                        flex-shrink: 0;
                    }
                    .tours-date-select {
                        flex-shrink: 0;
                        background: transparent;
                        border: none;
                        color: #ffffff;
                        font-size: 13px;
                        font-weight: 600;
                        font-family: inherit;
                        cursor: pointer;
                        outline: none;
                        padding: 6px 4px;
                        appearance: auto;
                        min-width: 120px;
                    }
                    .tours-date-select option {
                        background: #0c1423;
                        color: #e2e8f0;
                    }

                    /* ═══ SIDEBAR + MAIN LAYOUT ═══ */
                    .pnm-layout {
                        display: flex;
                        width: 100%;
                        min-height: calc(100vh - 160px);
                        gap: 0;
                    }

                    /* ═══ LEFT SIDEBAR ═══ */
                    .pnm-sidebar {
                        width: clamp(130px, 12vw, 175px);
                        min-width: clamp(130px, 12vw, 175px);
                        flex-shrink: 0;
                        background: linear-gradient(180deg, rgba(12,20,35,0.97) 0%, rgba(8,14,26,0.99) 100%);
                        border-right: 2px solid rgba(148,163,184,0.12);
                        padding: 6px 0;
                        position: sticky;
                        top: 64px;
                        height: calc(100vh - 64px);
                        overflow-y: auto;
                        overflow-x: hidden;
                        z-index: 50;
                        box-shadow: 4px 0 24px rgba(0,0,0,0.3);
                        scrollbar-width: thin;
                        scrollbar-color: rgba(255,255,255,0.3) transparent;
                    }
                    .pnm-sidebar::-webkit-scrollbar { width: 4px; }
                    .pnm-sidebar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.25); border-radius: 2px; }

                    .sidebar-nav {
                        display: flex;
                        flex-direction: column;
                        gap: 1px;
                        padding: 0 6px;
                        margin-bottom: 10px;
                    }

                    .sidebar-tab {
                        display: flex;
                        align-items: center;
                        gap: 8px;
                        width: 100%;
                        padding: 7px 8px;
                        border-radius: 6px;
                        background: transparent;
                        border: 1.5px solid transparent;
                        cursor: pointer;
                        transition: all 0.2s;
                        color: rgba(148,163,184,0.65);
                        position: relative;
                        text-align: left;
                    }
                    .sidebar-tab:hover {
                        background: rgba(148,163,184,0.06);
                        color: rgba(200,214,229,0.85);
                    }
                    .sidebar-tab.active {
                        background: linear-gradient(135deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.06) 100%);
                        border-color: rgba(255,255,255,0.3);
                        color: #ffffff;
                        box-shadow: inset 0 0 12px rgba(255,255,255,0.06), 0 0 8px rgba(255,255,255,0.08);
                    }
                    .sidebar-tab.active::before {
                        content: '';
                        position: absolute;
                        left: 0;
                        top: 6px;
                        bottom: 6px;
                        width: 3px;
                        background: #ffffff;
                        border-radius: 0 3px 3px 0;
                        box-shadow: 0 0 8px rgba(255,255,255,0.4);
                    }
                    .sidebar-tab-icon {
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        width: 24px;
                        height: 24px;
                        flex-shrink: 0;
                    }
                    .sidebar-tab-label {
                        font-size: 12px;
                        font-weight: 600;
                        white-space: nowrap;
                    }
                    .sidebar-tab-count {
                        margin-left: auto;
                        font-size: 12px;
                        font-weight: 700;
                        color: #9aa8b5;
                        min-width: 18px;
                        text-align: center;
                    }
                    .sidebar-tab.active .sidebar-tab-count { color: #d4dde6; }

                    /* ═══ SIDEBAR FILTERS ═══ */
                    .sidebar-filters {
                        padding: 0 8px;
                        border-top: 1px solid rgba(148,163,184,0.08);
                        margin-top: 6px;
                        padding-top: 8px;
                    }
                    .sidebar-search-form {
                        display: flex;
                        align-items: center;
                        gap: 8px;
                        margin-bottom: 10px;
                        background: rgba(0,0,0,0.35);
                        border: 1.5px solid rgba(148,163,184,0.15);
                        border-radius: 8px;
                        padding: 0 10px;
                        transition: border-color 0.2s;
                    }
                    .sidebar-search-form:focus-within { border-color: rgba(255,255,255,0.4); }
                    .sidebar-search-icon {
                        flex-shrink: 0;
                        color: rgba(148,163,184,0.45);
                        transition: color 0.2s;
                    }
                    .sidebar-search-form:focus-within .sidebar-search-icon { color: rgba(255,255,255,0.7); }
                    .sidebar-search-input {
                        flex: 1;
                        padding: 8px 0;
                        background: transparent;
                        border: none;
                        color: #e2e8f0;
                        font-size: 13px;
                        font-family: inherit;
                        outline: none;
                        min-width: 0;
                    }
                    .sidebar-search-input::placeholder { color: rgba(148,163,184,0.35); }
                    .sidebar-filter-group { margin-bottom: 10px; }
                    .sidebar-filter-group label {
                        display: block;
                        font-size: 12px;
                        font-weight: 700;
                        color: rgba(255,255,255,0.5);
                        margin-bottom: 4px;
                        padding: 0 2px;
                        letter-spacing: 0.5px;
                    }

                    /* Sidebar Active Filters */
                    .sidebar-active-filters {
                        margin-top: 6px;
                        padding: 8px;
                        background: rgba(255,255,255,0.06);
                        border: 1px solid rgba(255,255,255,0.15);
                        border-radius: 8px;
                    }
                    .sidebar-active-filters-header {
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        font-size: 12px;
                        color: rgba(255,255,255,0.7);
                        font-weight: 600;
                    }
                    .sidebar-clear-btn {
                        background: none;
                        border: 1px solid rgba(239,68,68,0.25);
                        color: #ff8a8f;
                        font-size: 12px;
                        font-weight: 600;
                        font-family: inherit;
                        cursor: pointer;
                        padding: 3px 8px;
                        border-radius: 4px;
                        transition: all 0.2s;
                    }
                    .sidebar-clear-btn:hover {
                        background: rgba(239,68,68,0.1);
                        color: #ff8a8f;
                    }
                    .sidebar-select {
                        width: 100%;
                        padding: 7px 8px;
                        background: rgba(0,0,0,0.35);
                        border: 1.5px solid rgba(148,163,184,0.15);
                        border-radius: 6px;
                        color: #e2e8f0;
                        font-size: 12px;
                        font-family: inherit;
                        cursor: pointer;
                        appearance: auto;
                    }
                    .sidebar-select:focus { border-color: rgba(255,255,255,0.4); outline: none; }

                    /* ═══ MAIN CONTENT ═══ */
                    .pnm-main {
                        flex: 1;
                        min-width: 0;
                        padding: 0;
                    }

                    /* ═══ MAP CONTAINER ═══ */
                    .tours-map-container {
                        margin-bottom: 0;
                        border-radius: 0;
                        overflow: hidden;
                        width: 100%;
                    }

                    /* ═══ RESULTS BAR ═══ */
                    .tours-results-bar {
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        flex-wrap: wrap;
                        gap: 12px;
                        padding: 12px 16px;
                        margin-bottom: 16px;
                        margin-left: clamp(10px, 1.5vw, 20px);
                        margin-right: clamp(10px, 1.5vw, 20px);
                        background: linear-gradient(90deg, rgba(12,20,35,0.9) 0%, rgba(8,14,26,0.9) 100%);
                        border: 1px solid rgba(148,163,184,0.1);
                        border-radius: 10px;
                    }
                    .tours-results-count {
                        font-size: 14px;
                        color: rgba(148,163,184,0.7);
                    }
                    .tours-results-count strong {
                        color: #ffffff;
                        font-weight: 800;
                    }
                    .tours-stops-count {
                        color: #83c7ff;
                        font-weight: 600;
                        font-size: 13px;
                    }
                    .tours-results-query {
                        color: rgba(255,255,255,0.6);
                        font-style: italic;
                        font-size: 13px;
                    }
                    .tours-results-actions {
                        display: flex;
                        align-items: center;
                        gap: 12px;
                    }
                    .tours-clear-all-btn {
                        padding: 6px 14px;
                        border-radius: 6px;
                        border: 1px solid rgba(239,68,68,0.25);
                        background: rgba(239,68,68,0.08);
                        color: #ff8a8f;
                        font-size: 12px;
                        font-weight: 600;
                        font-family: inherit;
                        cursor: pointer;
                        transition: all 0.2s;
                        white-space: nowrap;
                    }
                    .tours-clear-all-btn:hover {
                        background: rgba(239,68,68,0.15);
                        border-color: rgba(239,68,68,0.4);
                        color: #ff8a8f;
                    }
                    .tours-results-sort {
                        display: flex;
                        align-items: center;
                        gap: 8px;
                        font-size: 13px;
                        color: #9aa8b5;
                    }
                    .tours-results-sort select {
                        padding: 6px 10px;
                        background: rgba(0,0,0,0.35);
                        border: 1px solid rgba(148,163,184,0.15);
                        border-radius: 6px;
                        color: #ffffff;
                        font-size: 12px;
                        font-weight: 600;
                        font-family: inherit;
                        cursor: pointer;
                    }

                    /* ═══ TOUR CARDS GRID ═══ */
                    body.world-poker-near-me .tours-glyph {
                        width: 20px;
                        height: 20px;
                        flex: 0 0 20px;
                    }
                    body.world-poker-near-me .tours-empty .tours-glyph {
                        width: 40px;
                        height: 40px;
                        flex: 0 0 40px;
                        opacity: 0.75;
                    }
                    .tours-grid {
                        display: grid;
                        grid-template-columns: repeat(2, 1fr);
                        gap: 16px;
                        margin: 0 clamp(10px, 1.5vw, 20px);
                    }

                    /* ═══ PREMIUM TOUR CARD ═══ */
                    /* The frame is master art. Nothing here draws one.
                       FRAMES NEVER SIT ON FRAMES: a shared world rule dresses
                       every class named "card", this one included, in a
                       gradient face, a 1px border, a 5px radius and a 46px
                       drop shadow with !important. Switched off longhand by
                       longhand at higher specificity. */
                    body.world-poker-near-me .pnc-panel.tour-card-premium {
                        position: relative;
                        padding: 0 !important;
                        border: 0 !important;
                        border-radius: 0 !important;
                        background: none !important;
                        background-color: transparent !important;
                        background-image: none !important;
                        box-shadow: none !important;
                        cursor: pointer;
                        overflow: visible !important;
                        transform: none !important;
                    }
                    .tour-card-premium__body {
                        display: flex;
                        flex-direction: column;
                        padding-top: 4px;
                        padding-bottom: 14px;
                    }
                    body.world-poker-near-me .tour-card-premium .tour-card-location-live {
                        padding: 9px 0 !important;
                        border: 0 !important;
                        border-top: 1px solid #000 !important;
                        border-radius: 0 !important;
                        background: none !important;
                        box-shadow: inset 0 1px 0 rgba(255,255,255,0.08) !important;
                    }
                    body.world-poker-near-me .tour-card-premium .tour-card-series {
                        border-radius: 0 !important;
                        background: none !important;
                        box-shadow: none !important;
                    }
                    body.world-poker-near-me .tour-card-premium .tour-fav-btn .pnc-icon {
                        width: 26px;
                        height: 26px;
                        flex: 0 0 26px;
                    }
                    body.world-poker-near-me .tour-card-premium .tour-card-glyph {
                        width: 18px;
                        height: 18px;
                        flex: 0 0 18px;
                    }

                    /* Card Header */
                    .tour-card-header {
                        display: flex;
                        align-items: center;
                        gap: 10px;
                        margin-bottom: 12px;
                        padding-right: 96px;
                    }
                    .tour-code-badge {
                        display: inline-flex;
                        align-self: flex-start;
                        align-items: center;
                        padding: 0;
                        border: 0 !important;
                        border-radius: 0 !important;
                        background: none !important;
                    }
                    .tour-code-badge span {
                        color: #45adff !important;
                        font-size: 13px;
                        font-weight: 800;
                        letter-spacing: 0.16em;
                        text-shadow: 0 0 6px rgba(49,168,255,0.55), 0 1px 2px rgba(0,0,0,0.85);
                    }
                    .tour-logo-container {
                        width: 42px;
                        height: 42px;
                        border-radius: 8px;
                        overflow: hidden;
                        background: rgba(255,255,255,0.08);
                        border: 1px solid rgba(255,255,255,0.15);
                        flex-shrink: 0;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                    }
                    .tour-logo-img {
                        width: 100%;
                        height: 100%;
                        object-fit: contain;
                        padding: 2px;
                    }
                    body.world-poker-near-me .tour-card-premium .tour-type-pill {
                        padding: 0 0 0 12px !important;
                        border: 0 !important;
                        border-left: 1px solid #000 !important;
                        border-radius: 0 !important;
                        background: none !important;
                        box-shadow: inset 1px 0 0 rgba(255,255,255,0.08) !important;
                        color: #9aa5b3 !important;
                        font-size: 12px;
                        font-weight: 700;
                        letter-spacing: 0.12em;
                    }

                    /* Card Name */
                    .tour-card-name {
                        font-size: 17px;
                        font-weight: 700;
                        color: #fff;
                        margin: 0 0 8px;
                        line-height: 1.3;
                    }

                    /* Card Location */
                    .tour-card-location {
                        display: flex;
                        align-items: center;
                        gap: 6px;
                        font-size: 12px;
                        color: #9aa8b5;
                        margin: 0 0 8px;
                    }
                    .tour-card-location-live {
                        display: flex;
                        flex-direction: column;
                        gap: 3px;
                        margin: 0 0 10px;
                        padding: 8px 10px;
                        background: rgba(0,0,0,0.25);
                        border: 1px solid rgba(148,163,184,0.08);
                        border-radius: 8px;
                    }
                    .tour-stop-venue {
                        font-size: 13px;
                        font-weight: 600;
                        color: rgba(255,255,255,0.85);
                        padding-left: 20px;
                    }
                    .tour-stop-location {
                        font-size: 12px;
                        color: #9aa8b5;
                        padding-left: 20px;
                    }

                    /* Buy-ins */
                    .tour-card-buyins {
                        display: flex;
                        align-items: center;
                        gap: 6px;
                        font-size: 12px;
                        color: rgba(255,255,255,0.85);
                        font-weight: 600;
                        margin-bottom: 10px;
                    }

                    /* Region Tags */
                    .tour-card-tags {
                        display: flex;
                        flex-wrap: wrap;
                        gap: 6px;
                        margin-bottom: 10px;
                    }
                    /* Figures print on the glass, an engraved rule between
                       them; nothing is a rounded, tinted chip. */
                    .tour-region-tag {
                        padding: 0 12px;
                        border: 0;
                        border-left: 1px solid #000;
                        border-radius: 0;
                        background: none;
                        box-shadow: inset 1px 0 0 rgba(255,255,255,0.08);
                        color: #9aa5b3;
                        font-size: 12px;
                        font-weight: 700;
                        letter-spacing: 0.08em;
                    }
                    .tour-card-tags .tour-region-tag:first-child {
                        padding-left: 0;
                        border-left: 0;
                        box-shadow: none;
                    }

                    /* Upcoming Series */
                    .tour-card-series {
                        margin-bottom: 12px;
                        padding: 10px 12px;
                        background: rgba(0,0,0,0.2);
                        border: 1px solid rgba(148,163,184,0.06);
                        border-radius: 8px;
                        transition: all 0.3s;
                    }
                    .tour-card-series.highlighted {
                        background: rgba(255,255,255,0.06);
                        border-color: rgba(255,255,255,0.2);
                        box-shadow: inset 0 0 12px rgba(255,255,255,0.05);
                    }
                    .tour-card-series.highlighted .tour-series-header {
                        color: rgba(255,255,255,0.8);
                    }
                    .tour-series-header {
                        display: flex;
                        align-items: center;
                        gap: 6px;
                        font-size: 12px;
                        font-weight: 700;
                        color: #9aa8b5;
                        letter-spacing: 0.5px;
                        margin-bottom: 8px;
                    }
                    .tour-series-item {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        padding: 4px 0;
                        border-top: 1px solid rgba(148,163,184,0.06);
                    }
                    .tour-series-item:first-of-type { border-top: none; }
                    .tour-series-name {
                        font-size: 12px;
                        color: rgba(255,255,255,0.8);
                        font-weight: 500;
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                        max-width: 60%;
                    }
                    .tour-series-dates {
                        font-size: 12px;
                        color: #83c7ff;
                        font-weight: 600;
                        white-space: nowrap;
                    }
                    .tour-series-item.search-match {
                        background: rgba(255,255,255,0.08);
                        border-radius: 4px;
                        padding: 4px 6px;
                        margin: 2px -6px;
                    }
                    .tour-series-item.search-match .tour-series-name {
                        color: #ffffff;
                        font-weight: 700;
                    }
                    .tour-series-item.search-match .tour-series-dates {
                        color: rgba(255,255,255,0.8);
                    }
                    .tour-series-more {
                        font-size: 12px;
                        color: #9aa8b5;
                        text-align: center;
                        padding-top: 6px;
                        border-top: 1px solid rgba(148,163,184,0.06);
                        margin-top: 4px;
                        font-style: italic;
                    }

                    /* Card Footer */
                    .tour-card-footer {
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        margin-top: auto;
                        padding-top: 12px;
                        border-top: 1px solid rgba(148,163,184,0.08);
                    }
                    .tour-card-established {
                        font-size: 12px;
                        color: #9aa8b5;
                        font-weight: 500;
                    }
                    .tour-card-actions {
                        display: flex;
                        gap: 8px;
                        margin-left: auto;
                    }
                    /* The action plates are painted. "Details" was a flat
                       white gradient; the plate exists in the art. */
                    .tour-action-btn {
                        display: inline-flex;
                        min-width: 122px;
                        min-height: 44px;
                        align-items: center;
                        justify-content: center;
                        padding: 0 16px;
                        color: #e4e7ec;
                        font-size: 12px;
                        font-weight: 800;
                        letter-spacing: 0.1em;
                        text-decoration: none;
                        text-shadow: 0 1px 0 #050607, 0 2px 4px rgba(0,0,0,0.85);
                        border: 3px solid transparent;
                        border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch);
                        outline: var(--sd-body-outline);
                        outline-offset: var(--sd-body-offset);
                        background: linear-gradient(180deg, #263f58, #112338 39%, #071420 77%, #12283c) padding-box;
                        border-radius: var(--sd-body-radius, 0);
                        box-shadow: none;
                        color: #f2f7ff;
                    }
                    .tour-action-btn:active {
                        filter: brightness(1.2);
                    }
                    .tour-action-btn:focus-visible {
                        outline: 2px solid #8fd4ff;
                        outline-offset: -6px;
                    }
                    .tour-action-btn.primary {
                        color: #f4f7fb;
                        font-weight: 800;
                        text-shadow: 0 0 8px rgba(140,210,255,0.85), 0 2px 4px rgba(0,0,0,0.7);
                        border: 3px solid transparent;
                        border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-active-v2.webp') 11 / 4px stretch);
                        outline: var(--sd-body-outline);
                        outline-offset: var(--sd-body-offset);
                        background: linear-gradient(180deg, #1981ec, #0c55c0 26%, #07377e 76%, #125bba) padding-box;
                        border-radius: var(--sd-body-radius, 0);
                        box-shadow: none;
                        color: #ffffff;
                    }

                    /* Favorite Button */
                    /* 32px is under the 44px floor. Painted controls in their
                       own holders, clear of the header's type. */
                    .tour-fav-btn {
                        position: absolute;
                        top: 0;
                        right: 0;
                        z-index: 2;
                        display: flex;
                        width: 44px;
                        height: 44px;
                        align-items: center;
                        justify-content: center;
                        padding: 0;
                        border: 0;
                        border-radius: 0;
                        background: transparent;
                        cursor: pointer;
                    }
                    .tour-fav-btn:active {
                        filter: brightness(1.3);
                    }
                    .tour-fav-btn:focus-visible {
                        outline: 2px solid #8fd4ff;
                        outline-offset: -4px;
                    }
                    .tour-fav-btn.active {
                        background: rgba(239,68,68,0.15);
             play: flex;
                        flex-direction: column;
                        align-items: center;
                        gap: 16px;
                        padding: 60px 20px;
                        color: rgba(255,255,255,0.6);
                        font-size: 14px;
                        font-weight: 600;
                    }
                    .tours-spinner {
                        width: 40px;
                        height: 40px;
                        border: 3px solid rgba(255,255,255,0.15);
                        border-top-color: #ffffff;
                        border-radius: 50%;
                        animation: spin 1s linear infinite;
                    }
                    .tours-empty {
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        gap: 12px;
                        padding: 60px 20px;
                        text-align: center;
                    }
                    .tours-empty h3 {
                        font-size: 18px;
                        font-weight: 700;
                        color: rgba(255,255,255,0.7);
                        margin: 0;
                    }
                    .tours-empty p {
                        font-size: 13px;
                        color: #9aa8b5;
                        margin: 0;
                        max-width: 400px;
                    }
                    .tours-empty-reset {
                        margin-top: 8px;
                        padding: 10px 24px;
                        border-radius: 8px;
                        border: 1.5px solid rgba(255,255,255,0.3);
                        background: rgba(255,255,255,0.08);
                        color: #ffffff;
                        font-size: 13px;
                        font-weight: 600;
                        font-family: inherit;
                        cursor: pointer;
                        transition: all 0.25s;
                    }
                    .tours-empty-reset:hover {
                        background: rgba(255,255,255,0.15);
                        border-color: rgba(255,255,255,0.5);
                        box-shadow: 0 0 16px rgba(255,255,255,0.1);
                    }

                    /* ═══ SPACE BACKGROUND ═══ */
                    .space-bg {
                        position: fixed;
                        inset: 0;
                        background:
                            radial-gradient(ellipse at 20% 20%, rgba(59, 130, 246, 0.12) 0%, transparent 50%),
                            radial-gradient(ellipse at 80% 80%, rgba(79,156,255, 0.08) 0%, transparent 50%),
                            radial-gradient(ellipse at 50% 50%, rgba(6, 182, 212, 0.06) 0%, transparent 60%),
                            linear-gradient(180deg, #020408 0%, #0a1628 30%, #0d1b2a 50%, #0a1628 70%, #020408 100%);
                        z-index: -2;
                    }
                    .space-bg::before {
                        content: '';
                        position: absolute;
                        inset: 0;
                        background-image:
                            repeating-linear-gradient(0deg, transparent, transparent 39px, rgba(148,163,184,0.04) 39px, rgba(148,163,184,0.04) 40px),
                            repeating-linear-gradient(90deg, transparent, transparent 39px, rgba(148,163,184,0.04) 39px, rgba(148,163,184,0.04) 40px);
                        background-size: 40px 40px;
                    }
                    .space-overlay {
                        position: fixed;
                        inset: 0;
                        background:
                            radial-gradient(ellipse at 50% 0%, rgba(148,163,184,0.05) 0%, transparent 50%),
                            linear-gradient(180deg, rgba(3,7,18,0.4) 0%, transparent 15%, transparent 85%, rgba(3,7,18,0.6) 100%);
                        z-index: -1;
                    }

                    .universal-header { flex-shrink: 0; }
                    @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

                    /* ═══ MOBILE ═══ */
                    @media (max-width: 768px) {
                        .pnm-title-bar {
                            padding: clamp(6px, 1.5vh, 14px) 14px clamp(4px, 1vh, 10px);
                        }
                        .pnm-title {
                            font-size: clamp(20px, 5.5vw, 28px);
                            letter-spacing: clamp(1px, 0.4vw, 2px);
                        }
                        .tours-search-bar { padding: 0 10px; margin-top: 12px; }
                        .tours-search-wrap { height: 44px; border-radius: 28px; padding: 0 12px; }
                        .tours-search-bar-input { font-size: 16px; }
                        .tours-date-select { font-size: 12px; min-width: 100px; }
                        .pnm-layout { flex-direction: column; }
                        .pnm-sidebar {
                            width: 100%;
                            min-width: 100%;
                            height: auto;
                            flex-shrink: 0;
                            max-height: none;
                            border-right: none;
                            border-bottom: 2px solid rgba(148,163,184,0.12);
                            box-shadow: 0 4px 24px rgba(0,0,0,0.3);
                            padding: 6px 0 8px;
                            position: sticky;
                            top: 56px;
                            z-index: 100;
                        }
                        .sidebar-nav {
                            flex-direction: row;
                            overflow-x: auto;
                            -webkit-overflow-scrolling: touch;
                            scrollbar-width: none;
                            gap: 4px;
                            padding: 0 10px;
                            margin-bottom: 6px;
                        }
                        .sidebar-nav::-webkit-scrollbar { display: none; }
                        .sidebar-tab {
                            flex-direction: column;
                            gap: 3px;
                            padding: 8px 12px;
                            min-width: 60px;
                            align-items: center;
                            text-align: center;
                        }
                        .sidebar-tab.active::before { display: none; }
                        .sidebar-tab.active {
                            box-shadow: inset 0 -2px 0 #ffffff, inset 0 0 8px rgba(255,255,255,0.08);
                        }
                        .sidebar-tab-label { font-size: 12px; }
                        .sidebar-tab-icon { width: 20px; height: 20px; }
                        .sidebar-tab-count { display: none; }
                        .sidebar-filters {
                            padding: 0 10px 6px;
                            display: flex;
                            flex-wrap: wrap;
                            gap: 6px;
                            align-items: flex-start;
                        }
                        .sidebar-filter-group { margin-bottom: 0; flex: 1; min-width: 120px; }
                        .sidebar-active-filters { flex-basis: 100%; }
                        .pnm-main { padding: 0; }
                        .tours-grid {
                            grid-template-columns: 1fr;
                            margin: 0 10px;
                        }
                        .tour-card-name { font-size: 15px; }
                        .tours-results-bar { flex-direction: column; align-items: flex-start; gap: 8px; }
                        .tours-results-actions {
                            width: 100%;
                            min-width: 0;
                            flex-direction: column;
                            align-items: stretch;
                            justify-content: flex-start;
                            gap: 8px;
                        }
                        .tours-results-sort {
                            display: grid;
                            grid-template-columns: minmax(56px, auto) minmax(0, 1fr);
                            width: 100%;
                            min-width: 0;
                        }
                        .tours-results-sort select {
                            width: 100%;
                            min-width: 0;
                            min-height: 44px;
                        }
                        .tours-clear-all-btn { width: 100%; min-height: 44px; }
                    }

                    @media (max-width: 480px) {
                        .tours-results-bar {
                            flex-direction: column;
                            align-items: flex-start;
                            gap: 8px;
                            padding: 10px 14px;
                        }
                        .tour-card-premium__body {
                            padding-bottom: 12px;
                        }
                    }
                ` }} />
            </div>
        </>
    );
}


// ═══════════════════════════════════════════════
// ON-DEMAND STATIC DATA (ISR)
// ═══════════════════════════════════════════════
import { getAllToursForSSR, getHouseSeriesForSSR } from '../api/poker/tours';


// ─── Build-time safety valve ────────────────────────────────────────────────
// getStaticProps runs during `next build`. Its try/catch only fires on a
// REJECTION — a hung request never rejects, so a slow or unreachable database
// stalls the build forever and Vercel kills the deploy at its 45-minute cap.
// (Three consecutive hub-vanguard builds died exactly that way at ~45m.)
// Racing the query against a timer makes the build independent of the DB:
// worst case we ship empty props and ISR fills the page in on the first real
// request, which is the same path a cache miss already takes.
const BUILD_FETCH_TIMEOUT_MS = 15000;
function withBuildTimeout(promise, label) {
    let timer;
    const timeout = new Promise((resolve) => {
        timer = setTimeout(() => {
            console.warn(`[build] ${label} exceeded ${BUILD_FETCH_TIMEOUT_MS}ms - continuing without it; ISR will populate on first request.`);
            resolve(null);
        }, BUILD_FETCH_TIMEOUT_MS);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const SSR_MAX_PAST_STOPS_PER_TOUR = 12;

function sanitizeTourStopForSsr(stop) {
    if (!stop || typeof stop !== 'object') return stop;
    const {
        source_url: _su,
        scrape_timestamp: _st,
        data_quality: _dq,
        schedule_source: _ss,
        short_name: _sn,
        tour: _tr,
        ...rest
    } = stop;
    const out = {};
    for (const [k, v] of Object.entries(rest)) {
        if (v !== null && v !== undefined && v !== '') out[k] = v;
    }
    return out;
}

function capTourStopsForSsr(stops, todayIso) {
    if (!Array.isArray(stops)) return [];
    const activeOrUpcoming = [];
    const past = [];
    for (const raw of stops) {
        const clean = sanitizeTourStopForSsr(raw);
        const endIso = clean?.end_date || clean?.start_date || '';
        if (!endIso || String(endIso) >= todayIso) {
            activeOrUpcoming.push(clean);
        } else {
            past.push(clean);
        }
    }
    // Keep 100% of current + upcoming stops and cap historical stops in __NEXT_DATA__
    // (SWR hydrates the complete historical archive after mount).
    return [...activeOrUpcoming, ...past.slice(-SSR_MAX_PAST_STOPS_PER_TOUR)];
}

function sanitizeTourForSsr(tour) {
    if (!tour || typeof tour !== 'object') return tour;
    const {
        scrape_method: _sm,
        scrape_selectors: _sc,
        requires_auth: _ra,
        refresh_interval_days: _ri,
        last_checked_at: _lc,
        next_check_at: _nc,
        last_successful_scrape: _ls,
        scrape_status: _ss,
        error_count: _ec,
        last_error: _le,
        created_at: _ca,
        updated_at: _ua,
        alternate_urls: _au,
        notes: _nt,
        schedule_source: _scsrc,
        ...rest
    } = tour;
    const out = {};
    for (const [k, v] of Object.entries(rest)) {
        if (v !== null && v !== undefined && v !== '') out[k] = v;
    }
    const todayIso = tourCalendarToday();
    if (Array.isArray(out.stops_2026)) out.stops_2026 = capTourStopsForSsr(out.stops_2026, todayIso);
    if (Array.isArray(out.series_2026)) out.series_2026 = capTourStopsForSsr(out.series_2026, todayIso);
    if (Array.isArray(out.upcoming_series)) out.upcoming_series = out.upcoming_series.map(sanitizeTourStopForSsr);
    return out;
}

export async function getStaticProps() {
    try {
        const [data, house] = await Promise.all([
            withBuildTimeout(getAllToursForSSR(), 'poker-tours getAllToursForSSR'),
            withBuildTimeout(getHouseSeriesForSSR(), 'poker-tours getHouseSeriesForSSR'),
        ]);

        return {
            props: {
                initialTours: Array.isArray(data) ? data.map(sanitizeTourForSsr) : [],
                houseSeries: Array.isArray(house) ? house.map(sanitizeTourForSsr) : [],
            },
            revalidate: 3600, // 60 second Edge caching
        };
    } catch (e) {
        console.warn('ISR Build Failed:', e.message);
        return { props: { initialTours: [], houseSeries: [] }, revalidate: 3600 };
    }
}
