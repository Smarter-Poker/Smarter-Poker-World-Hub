import useOriginPicker from '../../src/components/poker-near-me/useOriginPicker';
import { manualOnly } from '../../src/lib/poker-near-me/manualOrigin.mjs';
import { savedDiscovery, hostPoint } from '../../src/lib/poker-near-me/localDiscovery.mjs';
/**
 * Poker Series — Live Tournament Series Directory
 * Smarter.Poker Hub
 * ═══════════════════════════════════════════════════════
 * Matches Poker Tours page layout: sidebar + map + 2-col card grid
 * Shows currently running and upcoming series by default, soonest first
 */
import React, { useState, useEffect, useMemo, useCallback, useRef, useDeferredValue } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';
import FullScreenPageOverlay from '../../src/components/ui/FullScreenPageOverlay';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../src/components/poker-near-me/PokerNearMeFamilyNav';
import PnmImageHeader from '../../src/components/poker-near-me/PnmImageHeader';
import SkipToMainLink from '../../src/components/poker-near-me/SkipToMainLink';
import HubPageSummary from '../../src/components/seo/HubPageSummary';
const HamburgerMenu = dynamic(() => import('../../src/components/ui/HamburgerMenu'), { ssr: false });
import { etagFetchJson } from '../../src/lib/poker-near-me/offlineCache';
import { getMenuConfig } from '../../src/config/hamburgerMenus';
import useVenueRealtime from '../../src/hooks/useVenueRealtime';
import { resolveEntityCoordinates, haversineDistance } from '../../src/lib/geoUtils';
import { mapPoint, toLeafletLatLng } from '../../src/lib/poker-near-me/mapPoint.mjs';
import useSWR from 'swr';
import PokerIdentityMark from '../../src/components/poker-near-me/PokerIdentityMark';
import { PokerNearMePanelShell, PokerNearMeConsoleIcon } from '../../src/components/poker-near-me/PokerNearMeConsole';
import {
    DEFAULT_SERIES_STATUS_FILTER,
    SERIES_STATUS_FILTERS,
    SERIES_STATUS_LABELS,
    compareSeriesSoonestFirst,
    localCalendarDay,
    matchesSeriesStatusFilter,
    seriesDirectoryToday,
    seriesFilterIncludesPast,
    seriesStatus,
} from '../../src/lib/poker-near-me/seriesDirectory.mjs';

/**
 * How many series get a full painted panel before the rest become an index.
 * A panel is about 380px tall; an index row is 48px. The directory carries
 * 227 series, so the whole list as panels is 86,741px of phone scrolling.
 */
const SERIES_PANEL_LIMIT = 12;
import { buildSeriesDirectorySchema, serializePokerJsonLd } from '../../src/lib/poker-near-me/structuredData';
import { datasetSchema, faqSchema, breadcrumbSchema } from '../../src/lib/seo/hubPageSchema';
import { normalizeJsonLdGraph } from '../../src/components/seo/SEOHead';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SeriesOrganizerCrewBridge from '../../src/components/poker-series/SeriesOrganizerCrewBridge';

const POKER_SERIES_FAQS = [
    {
        question: 'What Is Included In The Smarter.Poker Live Poker Series Directory?',
        answer: 'The Live Poker Series Directory Catalogs Multi-Event Tournament Festivals, Casino Championship Series, And Regional Circuit Stops Across The United States And Canada.',
    },
    {
        question: 'How Can I Filter Upcoming Poker Series?',
        answer: 'Players Can Filter Poker Series By Tour Affiliation (WSOP, WPT, MSPT, RGPS, Independent), State, Date Window, Status (Live Now Or Upcoming), And Distance.',
    },
    {
        question: 'Does Each Series Include Its Full Event-By-Event Schedule?',
        answer: 'Yes. Selecting Any Series In The Directory (/hub/poker-series) Opens Its Dedicated Schedule Page Featuring Individual Event Dates, Buy-Ins, Starting Stacks, And Guaranteed Prize Pools.',
    },
];

// ─── Lazy-load components ───
const VenueMap = dynamic(() => import('../../src/components/poker-near-me/VenueMap').then(m => ({ default: m.default })), { ssr: false });
const MapErrorBoundary = dynamic(() => import('../../src/components/poker-near-me/VenueMap').then(m => ({ default: m.MapErrorBoundary })), { ssr: false });

// ─── Tour Colors ───
const TOUR_COLORS = {
    'WSOP':    { bg: 'linear-gradient(135deg, #38bdf8, #14638b)', text: '#000', border: '#38bdf8', fill: '#38bdf8' },
    'WPT':     { bg: 'linear-gradient(135deg, #dc2626, #991b1b)', text: '#fff', border: '#dc2626', fill: '#dc2626' },
    'WSOPC':   { bg: 'linear-gradient(135deg, #38bdf8, #14638b)', text: '#000', border: '#38bdf8', fill: '#38bdf8' },
    'MSPT':    { bg: 'linear-gradient(135deg, #1e40af, #1e3a8a)', text: '#fff', border: '#3b82f6', fill: '#3b82f6' },
    'RGPS':    { bg: 'linear-gradient(135deg, #055a96, #044878)', text: '#fff', border: '#7dd3fc', fill: '#7dd3fc' },
    'PGT':     { bg: 'linear-gradient(135deg, #2f7fe0, #2184b6)', text: '#fff', border: '#4f9cff', fill: '#4f9cff' },
    'DSE':     { bg: 'linear-gradient(135deg, #0891b2, #0e7490)', text: '#fff', border: '#06b6d4', fill: '#06b6d4' },
    'MPT':     { bg: 'linear-gradient(135deg, #4338ca, #312e81)', text: '#fff', border: '#818cf8', fill: '#818cf8' },
    'LIPS':    { bg: 'linear-gradient(135deg, #1887be, #185f83)', text: '#fff', border: '#5aa9ff', fill: '#5aa9ff' },
    'VENETIAN':{ bg: 'linear-gradient(135deg, #075985, #0c4a6e)', text: '#fff', border: '#38bdf8', fill: '#0284c7' },
    'default': { bg: 'linear-gradient(135deg, #374151, #1f2937)', text: '#fff', border: '#4b5563', fill: '#6b7280' }
};

// ─── Tour Logo Map — maps tour codes to existing /public/images/tours/ assets ───
// Used as fallback when poker_series.logo_url is null (most scraped series)
const TOUR_LOGO_MAP = {
    'WSOP':       '/images/tours/wsop.png',
    'WSOPC':      '/images/tours/wsopc.png',
    'WPT':        '/images/tours/wpt.png',
    'MSPT':       '/images/tours/mspt.png',
    'RGPS':       '/images/tours/rgps.png',
    'PGT':        '/images/tours/pgt.png',
    'CPPT':       '/images/tours/cppt.jpg',
    'NAPT':       '/images/tours/napt.png',
    'FPN':        '/images/tours/fpn.png',
    'LIPS':       '/images/tours/lips.png',
    'BPO':        '/images/tours/bpo.png',
    'GCPT':       '/images/tours/gcpt.jpg',
    'ROUGHRIDER': '/images/tours/roughrider.png',
    'PAT':        '/images/tours/pat.jpg',
};

const SERIES_TYPE_INFO = {
    major:      { label: 'Major', color: '#38bdf8' },
    circuit:    { label: 'Circuit', color: '#3b82f6' },
    high_roller:{ label: 'High Roller', color: '#4f9cff' },
    regional:   { label: 'Regional', color: '#7dd3fc' },
    grassroots: { label: 'Grassroots', color: '#38bdf8' },
    charity:    { label: 'Charity', color: '#5aa9ff' },
};

// ─── Helpers ───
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
    const parts = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (parts) {
        const date = new Date(parseInt(parts[1]), parseInt(parts[2]) - 1, parseInt(parts[3]));
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return '';
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDateShort(dateStr) {
    if (!dateStr) return '';
    const parts = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (parts) {
        const date = new Date(parseInt(parts[1]), parseInt(parts[2]) - 1, parseInt(parts[3]));
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
    return '';
}

/**
 * The index spans finished series and ones months away, so unlike the cards
 * it carries the year. A date with no year in a list that crosses one is a
 * date a reader has to guess at.
 */
function formatIndexDates(entry) {
    const stamp = (value) => {
        const parts = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!parts) return '';
        const date = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    };
    const start = stamp(entry?.start_date);
    const end = stamp(entry?.end_date);
    if (start && end && start !== end) return `${start} To ${end}`;
    return start || end || 'Dates Not Announced';
}

function cleanHtml(s) {
    return (s || '').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"');
}

function safeHref(url) {
    if (!url) return undefined;
    const s = String(url).replace(/[\x00-\x20\x7F]/g, '');
    if (/^(javascript|data|vbscript|file):/i.test(s)) return '#xss';
    return s;
}

// Smart date range — detects multi-month/season series and labels them properly
function formatSeriesDateRange(start, end) {
    if (!start) return '';
    const startFmt = formatDate(start);
    if (!end) return startFmt;
    try {
        const s = new Date(start + 'T00:00:00');
        const e = new Date(end + 'T23:59:59');
        const days = Math.round((e - s) / (1000 * 60 * 60 * 24));
        if (days <= 0) return startFmt; // same-day fallback
        if (days > 180) return `${startFmt} - Season Series`;
        if (days > 45) return `${startFmt} - ${formatDateShort(end)} · ${days}-Day Series`;
        return `${startFmt} - ${formatDate(end)}`;
    } catch {
        return startFmt;
    }
}

// ── Derive short venue identifier for series without a named tour brand ──
// Scraper stores venue name in city field ("Wynn Las Vegas Las Vegas") or it
// can be extracted from the series name itself. Returns ≤14-char uppercase label.
function deriveVenueBadge(series, seriesName) {
    // 1. Explicit venue_name / venue field
    const venue = (series.venue || series.venue_name || '').trim();
    if (venue) return venue.split(/\s+/).slice(0, 2).join(' ').toUpperCase().slice(0, 14);
    // 2. city field — scraper format: "VenueName CityName" merged together
    const cityRaw = (series.city || '').trim();
    if (cityRaw) {
        const words = cityRaw.split(/\s+/);
        const venueWords = words.length >= 3 ? words.slice(0, 2) : words.slice(0, Math.max(1, words.length - 1));
        const badge = venueWords.join(' ').toUpperCase().slice(0, 14);
        if (badge.length >= 3) return badge;
    }
    // 3. Extract venue portion from series name — stop at first generic keyword
    const STOP = /^(poker|series|championship|open|classic|tournament|cup|challenge|circuit|festival|main|event|invitational|showdown|spring|summer|fall|winter|january|february|march|april|may|june|july|august|september|october|november|december|\d{4})$/i;
    const words = seriesName.split(/\s+/);
    const stopIdx = words.findIndex(w => STOP.test(w));
    const venueWords = stopIdx > 0 ? words.slice(0, stopIdx) : words.slice(0, 2);
    return venueWords.join(' ').toUpperCase().slice(0, 14) || 'SERIES';
}

// ── Derive venue category pill for series typed as 'regional' ──
// Returns same shape as SERIES_TYPE_INFO entries: { label, color }
function deriveSeriesCategory(seriesName, city) {
    const n = ((seriesName || '') + ' ' + (city || '')).toLowerCase();
    if (/\b(card house|card room|cardroom|lounge|poker room|poker lounge|tcl\b|tch\b|lodge|hustler|bay 101|kings|lucky hearts|peppermill|bicycle|commerce|garden|rivers casino|harlow|foxhole|bestbet|parx|prime social|social poker|elite poker|live poker classic)\b/.test(n))
        return { label: 'Card Room', color: '#4f9cff' };
    if (/\b(park|downs|kennel|track|meadow|racing|fairground)\b/.test(n))
        return { label: 'Card Room', color: '#4f9cff' };
    if (/\b(charity|benefit|foundation)\b/.test(n))
        return { label: 'Charity', color: '#5aa9ff' };
    if (/\b(online|social club)\b/.test(n))
        return { label: 'Poker Club', color: '#06b6d4' };
    // Everything else is hosted by a casino
    return { label: 'Casino', color: '#38bdf8' };
}

/**
 * The colour each status label prints in. The label text itself comes from
 * SERIES_STATUS_LABELS, so a finished series says "Completed" and never
 * falls through to a label that reads as if it were still to come.
 */
const SERIES_STATUS_INK = {
    live: { color: '#7dd3fc', fontWeight: 700 },
    upcoming: { color: '#60a5fa', fontWeight: 700 },
    completed: { color: '#9aa8b5', fontWeight: 600 },
    undated: { color: '#9aa8b5', fontWeight: 600 },
};

// Geographic logic has been centralized to src/lib/geoUtils.js

// ═══════════════════════════════════════════════
// MAIN PAGE COMPONENT
// ═══════════════════════════════════════════════
export default function PokerSeriesPage({ initialSeries = [], seriesIndex = [], initialSeriesMeta = null }) {
    const router = useRouter();
    // Finished series used to sit among the upcoming ones, A to Z: 361 of 423 were over.
    const seriesAhead = useMemo(() => seriesIndex.filter((entry) => entry.ahead)
        .sort((a, b) => String(a.start_date || '').localeCompare(String(b.start_date || ''))), [seriesIndex]);
    const seriesFinished = useMemo(() => seriesIndex.filter((entry) => !entry.ahead), [seriesIndex]);
    const [isMenuOpen, setMenuOpen] = useState(false);
    const [isScrolled, setIsScrolled] = useState(false);
    // ─── Data State ───
    const [allSeries, setAllSeries] = useState(initialSeries);
    const directorySchema = useMemo(
        () => buildSeriesDirectorySchema(allSeries, initialSeriesMeta?.totalCount || allSeries.length),
        [allSeries, initialSeriesMeta?.totalCount]
    );
    const [loading, setLoading] = useState(initialSeries.length === 0);
    const [allVenues, setAllVenues] = useState([]);
    // When the series data was last read at its source, never the time this
    // page happened to fetch it. No recorded time, no stamp.
    const [lastSuccessfulSync, setLastSuccessfulSync] = useState(initialSeriesMeta?.lastUpdated || null);
    const refreshSeriesRef = useRef(() => {});
    const venueRealtimeMountedRef = useRef(false);

    // The shared poll/recovery hook now revalidates the canonical API resource.
    // Ignore the synchronous mount-time null tick because useSWR already owns
    // initial hydration/mount state; 5-min poll ticks and visibility recovery still fire.
    useVenueRealtime((payload) => {
        if (!payload) {
            if (!venueRealtimeMountedRef.current) {
                venueRealtimeMountedRef.current = true;
                return;
            }
            refreshSeriesRef.current();
            return;
        }
        if (payload.table === 'poker_series' || payload.table === 'tournament_series') {
            refreshSeriesRef.current();
        }
    });
    const [userLocation, setUserLocation] = useState(null);
    const [iframeModal, setIframeModal] = useState({ isOpen: false, url: '', title: '' });

    // ─── Filter State ───
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedTour, setSelectedTour] = useState('all');
    // The default view is what a reader can still go to: running and
    // upcoming series. Finished ones appear only when a past filter is picked.
    const [selectedStatus, setSelectedStatus] = useState(DEFAULT_SERIES_STATUS_FILTER);
    const [selectedState, setSelectedState] = useState('all');
    const [buyinFilter, setBuyinFilter] = useState('all');
    const [minGuaranteed, setMinGuaranteed] = useState('');
    const [sortBy, setSortBy] = useState('date');
    const [dateRange, setDateRange] = useState('all'); // BUG FIX: default 'all' not '60d'
    // '60d' default was hiding 51% of series (105/206 have null start_date, all filtered out)
    const [distanceFilter, setDistanceFilter] = useState('all');
    const searchInputRef = useRef(null);
    const [searchFocused, setSearchFocused] = useState(false);
    const [isInitialized, setIsInitialized] = useState(false);
    // SSG and the first browser render must not differ on device-only state.
    const [favorites, setFavorites] = useState({});

    // ─── Cross-Tab Favorites Sync ───
    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            const stored = localStorage.getItem('pnm_series_favorites');
            setFavorites(stored ? JSON.parse(stored) : {});
        } catch { setFavorites({}); }
        const handleStorage = (e) => {
            if (e.key === 'pnm_series_favorites') {
                try { setFavorites(JSON.parse(e.newValue || '{}')); }
                catch { setFavorites({}); }
            }
        };
        window.addEventListener('storage', handleStorage);
        return () => window.removeEventListener('storage', handleStorage);
    }, []);

    // ─── URL Deep-link ───
    useEffect(() => {
        if (!router.isReady || isInitialized) return;
        const safeString = (val) => Array.isArray(val) ? val[0] : val;
        const q = safeString(router.query.q);
        const range = safeString(router.query.range);
        const tour = safeString(router.query.tour);
        const state = safeString(router.query.state);
        const buyin = safeString(router.query.buyin);
        const minGtd = safeString(router.query.minGuaranteed);
        const distance = safeString(router.query.distance);
        const sort = safeString(router.query.sort);
        const status = safeString(router.query.status);

        if (q) {
            setSearchQuery(q);
            if (!range) setDateRange('all');
        }
        if (range && ['7d','14d','30d','60d','90d','6m','1y','all'].includes(range)) setDateRange(range);
        if (tour) setSelectedTour(tour);
        if (state && /^[A-Za-z]{2}$/.test(state.trim())) setSelectedState(state.trim().toUpperCase());
        if (buyin && ['under500','500-2000','2000+'].includes(buyin)) setBuyinFilter(buyin);
        if (minGtd && /^\d+$/.test(minGtd)) setMinGuaranteed(minGtd);
        if (!(manualOnly() && savedDiscovery()) && distance && ['10','25','50','100','150','250','500','1000'].includes(distance)) setDistanceFilter(distance);
        if (sort) setSortBy(sort);
        if (status && SERIES_STATUS_FILTERS.includes(status)) setSelectedStatus(status);
        setIsInitialized(true);
    }, [router.isReady, router.query, isInitialized]);

    // ─── URL sync ───
    useEffect(() => {
        if (!isInitialized || !router.isReady) return;
        const params = {};
        if (searchQuery) params.q = searchQuery;
        if (dateRange !== 'all') params.range = dateRange;
        if (selectedTour !== 'all') params.tour = selectedTour;
        if (selectedState !== 'all') params.state = selectedState;
        if (buyinFilter !== 'all') params.buyin = buyinFilter;
        if (minGuaranteed) params.minGuaranteed = minGuaranteed;
        if (distanceFilter !== 'all') params.distance = distanceFilter;
        if (sortBy !== 'date') params.sort = sortBy;
        if (selectedStatus !== DEFAULT_SERIES_STATUS_FILTER) params.status = selectedStatus;
        
        // Use clean Next.js object syntax to avoid DOM URL serialization bugs
        router.replace(
            { pathname: router.pathname, query: params },
            undefined, 
            { shallow: true }
        );
    }, [searchQuery, dateRange, selectedTour, selectedState, buyinFilter, minGuaranteed, distanceFilter, sortBy, selectedStatus, isInitialized, router.isReady]);

    // ─── Keyboard shortcut ─── (stable ref: no re-register on every searchQuery change)
    const searchQueryRef = useRef(searchQuery);
    searchQueryRef.current = searchQuery;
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
            if (e.key === 'Escape' && searchQueryRef.current) {
                setSearchQuery('');
                searchInputRef.current?.blur();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []); // empty deps — no re-registration on every keystroke

    // Haversine distance imported from geoUtils.js
    // ─── Distance filter: auto-request geolocation ───
    const origin = useOriginPicker(userLocation, point => {
        setUserLocation(point);
        setDistanceFilter(String(point.radius));
    }, distanceFilter === 'all' ? undefined : distanceFilter);
    const handleDistanceChange = useCallback((val) => {
        if (manualOnly()) origin.rememberRadius(val);
        setDistanceFilter(val);
        if (val === 'all' || userLocation) return;
        if (manualOnly()) { origin.open(); return; }
        if (!manualOnly() && typeof navigator !== 'undefined' && navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                },
                () => {
                    // Never block JS thread with alert() — show accessible notification instead
                    console.warn('[Geo] Location access required for distance filter');
                },
                { timeout: 10000, enableHighAccuracy: false }
            );
        } else {
            console.warn('[Geo] Geolocation not supported');
        }
    }, [userLocation, origin.open, origin.rememberRadius]);

    // ─── Initial GPS for map centering ONLY ───
    useEffect(() => {
        const scope = savedDiscovery();
        if (!scope && manualOnly()) return;
        if (scope) {
            setUserLocation(scope);
            setDistanceFilter(manualOnly() ? String(scope.radius) : new URLSearchParams(window.location.search).get('distance') || String(scope.radius));
            return;
        }

        if (!manualOnly() && typeof navigator !== 'undefined' && navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                },
                () => {} // silent fail
            );
        }
    }, []);

    const menuConfig = getMenuConfig('events');
    // ─── Fetch series data ───
    const fetcher = async (url) => {
        const payload = await etagFetchJson(url, { headers: { Accept: 'application/json' } });
        if (payload?.success === false) {
            throw new Error(payload?.error || 'Series directory returned an error');
        }
        const data = Array.isArray(payload) ? payload : payload?.data;
        if (!Array.isArray(data)) throw new Error('Series directory returned an invalid payload');
        return Array.isArray(payload) ? { data, total: data.length, meta: null } : payload;
    };
    // Current and upcoming series unless the reader asked for finished ones:
    // the full catalog is 361 rows, 295 of them over.
    const seriesKey = seriesFilterIncludesPast(selectedStatus)
        ? '/api/poker/series?limit=999'
        : '/api/poker/series?upcoming=true&limit=999';
    const { data: seriesPayload, error: swrError, isValidating, mutate: refreshSeries } = useSWR(seriesKey, fetcher, {
        fallbackData: {
            success: true,
            data: initialSeries,
            total: initialSeriesMeta?.totalCount || initialSeries.length,
            meta: initialSeriesMeta,
        },
        refreshInterval: 300000,
        revalidateOnFocus: true,
        focusThrottleInterval: 30000,
    });
    refreshSeriesRef.current = refreshSeries;
    const liveSeries = seriesPayload?.data;
    useEffect(() => {
        if (Array.isArray(liveSeries)) {
            setAllSeries(liveSeries);
            setLoading(false);
            if (!swrError) setLastSuccessfulSync(seriesPayload?.meta?.lastUpdated || null);
        }
    }, [liveSeries, seriesPayload?.meta?.lastUpdated, swrError]);

    const syncState = swrError
        ? (allSeries.length > 0 ? 'cached' : 'error')
        : (isValidating ? 'syncing' : seriesPayload?.meta?.degraded ? 'degraded' : 'live');
    const syncLabel = syncState === 'cached'
        ? 'Cached directory · live refresh unavailable'
        : syncState === 'error'
            ? 'Directory unavailable'
            : syncState === 'syncing'
                ? 'Synchronizing live directory'
                : syncState === 'degraded'
                    ? 'Live directory · partial source coverage'
                    : 'Live directory synchronized';
    const freshnessLabel = lastSuccessfulSync
        ? `${lastSuccessfulSync.slice(0, 10)} ${lastSuccessfulSync.slice(11, 16)} UTC`
        : null;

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
        return () => { isMounted = false; abortController.abort(); };
    }, []);

    const findVenueCoords = useCallback((series) => {
        return hostPoint(series, allVenues);
    }, [allVenues]);

    // ─── Get unique tours from series data ───
    const availableTours = useMemo(() => {
        const tours = new Set();
        allSeries.forEach(s => {
            const tour = (s.tour || s.tour_code || s.short_name || '').toUpperCase();
            // Exclude scraper default values — only show real recognized tour brands
            if (tour && tour !== 'INDEPENDENT' && TOUR_COLORS[tour]) tours.add(tour);
        });
        return Array.from(tours).sort();
    }, [allSeries]);

    // ─── Get unique states from series data ───
    const availableStates = useMemo(() => {
        const states = new Set();
        allSeries.forEach(s => {
            const state = (s.state || '').toUpperCase().trim();
            if (state) states.add(state);
        });
        return Array.from(states).sort();
    }, [allSeries]);

    // ─── Date range cutoff computation ───
    // BUG FIX: Recalculate at midnight so users who leave the page open overnight see
    // correct date boundaries without needing to reload/change filter
    // Cached SSG HTML has no current browser clock. Establish one only after
    // hydration, then share it across counts, cards, events, filters and pins.
    const [browserNow, setBrowserNow] = useState(null);
    useEffect(() => {
        setBrowserNow(new Date());
        const msUntilMidnight = () => {
            const n = new Date();
            const midnight = new Date(n); midnight.setHours(24, 0, 0, 0);
            return midnight.getTime() - n.getTime();
        };
        let timer;
        const scheduleMidnightRefresh = () => {
            timer = setTimeout(() => {
                setBrowserNow(new Date());
                scheduleMidnightRefresh(); // set tomorrow's timer
            }, msUntilMidnight());
        };
        scheduleMidnightRefresh();
        return () => clearTimeout(timer);
    }, []);
    // One calendar day for every label, filter, count and sort on the page.
    // Before hydration it is the (America/Chicago) day the server snapshot was
    // taken, so the server HTML and the first browser render agree; after it,
    // the reader's own day, refreshed at their midnight.
    const directoryToday = useMemo(
        () => (browserNow
            ? localCalendarDay(browserNow)
            : seriesDirectoryToday(initialSeriesMeta?.generatedAt || new Date())),
        [browserNow, initialSeriesMeta?.generatedAt],
    );
    const dateRangeCutoff = useMemo(() => {
        if (dateRange === 'all' || !browserNow) return null;
        const now = new Date(browserNow);
        now.setHours(0, 0, 0, 0);
        const daysMap = {
            '7d': 7, '14d': 14, '30d': 30, '60d': 60, '90d': 90,
            '6m': 180, '1y': 365,
        };
        const days = daysMap[dateRange];
        if (!days) return null;
        const cutoff = new Date(now);
        cutoff.setDate(cutoff.getDate() + days);
        return { start: now, end: cutoff };
    }, [dateRange, browserNow]);

    // ─── Deferred Filter States for 120hz Unblocked Input ───
    const deferredSearchQuery = useDeferredValue(searchQuery);

    // ─── Filtered & sorted series ───
    const filteredSeries = useMemo(() => {
        let result = [...allSeries];
        const today = browserNow ? new Date(browserNow) : null;
        today?.setHours(0, 0, 0, 0);

        // Date range filter — show currently running + upcoming within window
        if (dateRangeCutoff) {
            result = result.filter(s => {
                if (!s.start_date) return false;
                // Bug #9 Fix: guard against non-ISO start_date values like "TBD" or "Spring 2026"
                const startMs = Date.parse(s.start_date + 'T00:00:00');
                if (isNaN(startMs)) return false;
                const startDate = new Date(startMs);
                const endMs = s.end_date ? Date.parse(s.end_date + 'T23:59:59') : startMs;
                const endDate = new Date(isNaN(endMs) ? startMs : endMs);
                const isRunning = endDate >= today && startDate <= today;
                const isUpcoming = startDate > today && startDate <= dateRangeCutoff.end;
                return isRunning || isUpcoming;
            });
        }

        // Status filter
        result = result.filter(s => matchesSeriesStatusFilter(s, selectedStatus, directoryToday));

        // Tour filter
        if (selectedTour !== 'all') {
            result = result.filter(s => {
                const tour = (s.tour || s.tour_code || s.short_name || '').toUpperCase();
                return tour === selectedTour;
            });
        }

        // State filter
        if (selectedState !== 'all') {
            result = result.filter(s => {
                return (s.state || '').toUpperCase().trim() === selectedState;
            });
        }

        // Main Event / Series Buy-In filter
        if (buyinFilter !== 'all') {
            result = result.filter(s => {
                const b = Number(s.main_event_buyin || s.min_buyin || 0);
                if (b <= 0) return false;
                if (buyinFilter === 'under500') return b < 500;
                if (buyinFilter === '500-2000') return b >= 500 && b <= 2000;
                if (buyinFilter === '2000+') return b > 2000;
                return true;
            });
        }

        // Minimum Guarantee filter
        if (minGuaranteed) {
            const minG = Number(minGuaranteed);
            if (Number.isFinite(minG) && minG > 0) {
                result = result.filter(s => Number(s.total_guaranteed || s.main_event_guaranteed || 0) >= minG);
            }
        }

        // Search filter (uses deferred value to never block input thread)
        if (deferredSearchQuery.trim()) {
            const q = deferredSearchQuery.toLowerCase().trim();
            result = result.filter(s =>
                cleanHtml(s.name || s.series_name || '').toLowerCase().includes(q) ||
                (s.tour || '').toLowerCase().includes(q) ||
                (s.short_name || '').toLowerCase().includes(q) ||
                (s.city || '').toLowerCase().includes(q) ||
                (s.state || '').toLowerCase().includes(q) ||
                (s.venue || s.venue_name || '').toLowerCase().includes(q)
            );
        }

        // Distance filter
        if (distanceFilter !== 'all' && !userLocation) return [];
        if (distanceFilter !== 'all' && userLocation) {
            const maxMiles = parseInt(distanceFilter, 10);
            if (!isNaN(maxMiles)) {
                result = result.filter(s => {
                    const coords = findVenueCoords(s);
                    if (coords && coords.latitude && coords.longitude) {
                        const dist = haversineDistance(userLocation.lat, userLocation.lng, coords.latitude, coords.longitude);
                        return dist <= maxMiles;
                    }
                    return false;
                });
            }
        }

        // Sort
        switch (sortBy) {
            case 'date':
                result.sort((a, b) => compareSeriesSoonestFirst(a, b, directoryToday));
                break;
            case 'name':
                result.sort((a, b) => cleanHtml(a.name || a.series_name || '').localeCompare(cleanHtml(b.name || b.series_name || '')));
                break;
            case 'tour':
                result.sort((a, b) => (a.tour || 'z').localeCompare(b.tour || 'z'));
                break;
            case 'events':
                result.sort((a, b) => (b.events_count || b.total_events || 0) - (a.events_count || a.total_events || 0));
                break;
            case 'gtd':
                result.sort((a, b) => (Number(b.total_guaranteed || b.guaranteed_pool || b.main_event_guaranteed || 0)) - (Number(a.total_guaranteed || a.guaranteed_pool || a.main_event_guaranteed || 0)));
                break;
            case 'distance': {
                const origin = mapPoint(userLocation);
                if (origin) {
                    // Pre-calculate to avoid O(N^2) bottleneck mapping findVenueCoords inside sort comparator
                    const distCache = new Map();
                    result.forEach(s => {
                        const c = findVenueCoords(s);
                        const pair = c ? toLeafletLatLng(c.latitude, c.longitude) : null;
                        distCache.set(s, pair ? haversineDistance(origin.lat, origin.lng, pair[0], pair[1]) : Infinity);
                    });
                    result.sort((a, b) => distCache.get(a) - distCache.get(b));
                }
                break;
            }
            default: break;
        }

        return result;
    }, [allSeries, selectedTour, selectedStatus, selectedState, buyinFilter, minGuaranteed, deferredSearchQuery, sortBy, dateRangeCutoff, distanceFilter, userLocation, findVenueCoords, browserNow, directoryToday]);

    // ─── Stats ───
    const liveCount = useMemo(() => directoryToday ? filteredSeries.filter(s => seriesStatus(s, directoryToday) === 'live').length : null, [filteredSeries, directoryToday]);
    const totalEvents = useMemo(() => filteredSeries.reduce((acc, s) => acc + (s.events_count || s.total_events || 0), 0), [filteredSeries]);

    // ─── Build map markers ───
    const seriesVenuesForMap = useMemo(() => {
        if (filteredSeries.length === 0) return [];
        const markers = [];


        filteredSeries.forEach(series => {
            const venueMatch = findVenueCoords(series);
            const coords = venueMatch ? toLeafletLatLng(venueMatch.latitude, venueMatch.longitude) : null;
            if (!coords) return;

            const [renderLat, renderLng] = coords;
            const live = seriesStatus(series, directoryToday) === 'live';
            const seriesName = cleanHtml(series.name || series.series_name || 'Poker Series');
            markers.push({
                id: `series-${series.id || series.series_uid || seriesName}`,
                name: seriesName,
                city: series.city || venueMatch.city || '',
                state: series.state || venueMatch.state || '',
                latitude: renderLat,
                longitude: renderLng,
                venue_type: live ? 'casino' : 'poker_club', // casino=white=live, poker_club=green=upcoming
                trust_score: venueMatch.trust_score ?? null,
                is_open: live,
                logo_url: venueMatch.logo_url || null, // ← renders as the circle image on the map dot
                // Series-specific metadata for popups
                detailUrl: series.id ? `/hub/series/${series.id}` : null,
                series_start: series.start_date,
                series_end: series.end_date,
                dates: series.start_date && series.end_date
                    ? `${formatDateShort(series.start_date)} - ${formatDateShort(series.end_date)}`
                    : '',
                is_running: live,
            });
        });

        return markers;
    }, [filteredSeries, findVenueCoords, directoryToday]);

    // ─── Active filter count ───
    // Bug #10 Fix: baseline is 'all' (matching initial state), not '60d'.
    // '60d' was the old default, now we use 'all' so Clear All badge doesn't appear on fresh load.
    const activeFilterCount = useMemo(() => {
        let count = 0;
        if (searchQuery) count++;
        if (dateRange !== 'all') count++; // baseline is 'all', not '60d'
        if (selectedTour !== 'all') count++;
        if (selectedStatus !== DEFAULT_SERIES_STATUS_FILTER) count++;
        if (selectedState !== 'all') count++;
        if (buyinFilter !== 'all') count++;
        if (minGuaranteed) count++;
        if (distanceFilter !== 'all') count++;
        return count;
    }, [searchQuery, dateRange, selectedTour, selectedStatus, selectedState, buyinFilter, minGuaranteed, distanceFilter]);

    // ─── Favorites toggle ───
    const toggleFavorite = useCallback((seriesId, e) => {
        if (e) { e.stopPropagation(); e.preventDefault(); }
        setFavorites(prev => {
            let current = prev;
            try {
                const stored = localStorage.getItem('pnm_series_favorites');
                if (stored) current = JSON.parse(stored);
            } catch (error) {
                const storageError = error instanceof Error ? error.message : String(error);
                console.warn('[PokerSeries] Invalid saved favorites were ignored:', storageError);
                current = {};
            }
            const next = { ...current };
            if (next[seriesId]) delete next[seriesId];
            else next[seriesId] = Date.now();
            try {
                localStorage.setItem('pnm_series_favorites', JSON.stringify(next));
            } catch (error) {
                const storageError = error instanceof Error ? error.message : String(error);
                console.warn('[PokerSeries] Favorites remain in memory because persistence failed:', storageError);
            }
            return next;
        });
    }, []);

    // ─── Reset all filters ───
    // Bug #1/#2 Fix: reset to 'all' not '60d' — must match initial state default
    const resetFilters = useCallback(() => {
        setSearchQuery('');
        setDateRange('all'); // matches useState default on line 252
        setSelectedTour('all');
        setSelectedStatus(DEFAULT_SERIES_STATUS_FILTER);
        setSelectedState('all');
        setBuyinFilter('all');
        setMinGuaranteed('');
        setDistanceFilter(manualOnly() && savedDiscovery() ? String(savedDiscovery().radius) : 'all');
        setSortBy('date');
    }, []);

    return (
        <>
            <Head>
                <title>Live Poker Series Directory | Smarter.Poker</title>
                <meta name="description" content="Browse all live and upcoming poker tournament series. Filter by tour (WSOP, WPT, MSPT, RGPS), date, buy-in, and location." />
                <link key="canonical" rel="canonical" href="https://smarter.poker/hub/poker-series" />
                <link key="hreflang-en" rel="alternate" hrefLang="en" href="https://smarter.poker/hub/poker-series" />
                <link key="hreflang-default" rel="alternate" hrefLang="x-default" href="https://smarter.poker/hub/poker-series" />
                <link key="alternate-markdown" rel="alternate" type="text/markdown" title="Markdown" href="https://smarter.poker/hub/poker-series.md" />
                <link key="alternate-rss" rel="alternate" type="application/rss+xml" title="Smarter.Poker RSS Feed" href="https://smarter.poker/feed.xml" />
                <link key="alternate-llms" rel="alternate" type="text/plain" title="LLMs Index" href="https://smarter.poker/llms.txt" />
                <meta key="og-title" property="og:title" content="Poker Series Directory | Smarter.Poker" />
                <meta key="og-description" property="og:description" content="Live and upcoming poker series tracked in real-time. Find your next big tournament." />
                <meta key="og-url" property="og:url" content="https://smarter.poker/hub/poker-series" />
                <meta key="og-image" property="og:image" content="https://smarter.poker/api/og/tool-card?tool=series&title=Live+Poker+Series+Directory&subtitle=Live+And+Upcoming+Multi-Event+Poker+Tournament+Series+Across+North+America&statLabel=LIVE+SERIES&statValue=2026+SCHEDULE" />
                <meta key="og-image-type" property="og:image:type" content="image/png" />
                <meta key="og-image-width" property="og:image:width" content="1200" />
                <meta key="og-image-height" property="og:image:height" content="630" />
                <meta key="twitter-card" name="twitter:card" content="summary_large_image" />
                <meta key="twitter-image" name="twitter:image" content="https://smarter.poker/api/og/tool-card?tool=series&title=Live+Poker+Series+Directory&subtitle=Live+And+Upcoming+Multi-Event+Poker+Tournament+Series+Across+North+America&statLabel=LIVE+SERIES&statValue=2026+SCHEDULE" />
                <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializePokerJsonLd(directorySchema) }} />
                <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializePokerJsonLd({
                    '@context': 'https://schema.org',
                    '@graph': normalizeJsonLdGraph([
                        datasetSchema({
                            path: '/hub/poker-series',
                            name: 'Smarter.Poker Live Poker Tournament Series Directory Dataset',
                            description: 'Live And Upcoming Multi-Event Poker Tournament Series, Casino Festivals, And Regional Circuit Stops Across North America.',
                            keywords: ['Live Poker Series', 'Poker Tournament Festivals', 'WSOP Circuit Series', 'WPT Series Schedules'],
                            variableMeasured: ['Series Date Range', 'Main Event Buy-In', 'Total Series Guarantee', 'Event Count'],
                        }),
                        faqSchema(POKER_SERIES_FAQS, '/hub/poker-series'),
                        breadcrumbSchema([
                            ['Home', '/'],
                            ['Poker Near Me', '/hub/poker-near-me/lobby'],
                            ['Poker Series', '/hub/poker-series'],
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
                    isOpen={isMenuOpen}
                    onClose={() => setMenuOpen(false)}
                    direction="left"
                    theme="dark"
                    user={null}
                    showProfile={false}
                    menuItems={menuConfig.menuItems}
                    bottomLinks={menuConfig.bottomLinks}
                />

                <SkipToMainLink targetId="main-content" />
                <main id="main-content" data-pnm-secondary-foundation="interaction-v1">

                {/* ═══ PAGE TITLE ═══ */}
                <div className="pnm-title-bar pnm-sd-titlebar">
                    <div className="smarterdesign"><PnmImageHeader route="series" /></div>
                    <p className="pnm-subtitle">
                        {filteredSeries.length} Series &bull; {liveCount == null ? 'Status Updating' : `${liveCount} Live Now`} &bull; {totalEvents} Events
                    </p>

                    {/* ═══ MAIN SEARCH BAR ═══ */}
                    <form className="tours-search-bar" onSubmit={e => e.preventDefault()}>
                        <div className={`tours-search-wrap${searchFocused ? ' focused' : ''}`}>
                            <PokerNearMeConsoleIcon name="search" className="tours-glyph" />
                            <input
                                ref={searchInputRef}
                                type="text"
                                className="tours-search-bar-input outline-none focus:outline-none focus:ring-0"
                                placeholder="Search Series, Venues Or Cities"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                spellCheck={false}
                                onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                                onFocus={() => setSearchFocused(true)}
                                onBlur={() => setSearchFocused(false)}
                                autoComplete="off"
                                aria-label="Search poker series"
                                id="series-search"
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
                    <summary>Filters And Sorting{activeFilterCount > 0 ? ' (' + activeFilterCount + ')' : ''}</summary>
                {/* ═══ TOP FILTERS BAR — outside title bar, full-width row ═══ */}
                <div className="pnm-top-filters">
                    <div className="pnm-top-filters-inner">
                        <select className="pnm-filter-select" value={selectedStatus} onChange={e => setSelectedStatus(e.target.value)} aria-label="Filter by status">
                            <option value="current">Status: Live And Upcoming</option>
                            <option value="live">Status: Live Now</option>
                            <option value="upcoming">Status: Upcoming</option>
                            <option value="completed">Status: Completed</option>
                            <option value="all">Status: All, Including Completed</option>
                        </select>

                        <select className="pnm-filter-select" value={selectedTour} onChange={e => setSelectedTour(e.target.value)} aria-label="Filter by tour">
                            <option value="all">Tour: All</option>
                            {availableTours.map(tour => (
                                <option key={tour} value={tour}>{tour}</option>
                            ))}
                        </select>

                        <select className="pnm-filter-select" value={selectedState} onChange={e => setSelectedState(e.target.value)} aria-label="Filter by state">
                            <option value="all">State: All</option>
                            {availableStates.map(st => (
                                <option key={st} value={st}>{st}</option>
                            ))}
                        </select>

                        <select className="pnm-filter-select" value={buyinFilter} onChange={e => setBuyinFilter(e.target.value)} aria-label="Filter by buy-in">
                            <option value="all">Buy-In: All</option>
                            <option value="under500">Under $500</option>
                            <option value="500-2000">$500 - $2,000</option>
                            <option value="2000+">$2,000+</option>
                        </select>

                        <select className="pnm-filter-select" value={minGuaranteed} onChange={e => setMinGuaranteed(e.target.value)} aria-label="Filter by guaranteed prize pool">
                            <option value="">GTD: Any</option>
                            <option value="100000">$100K+ GTD</option>
                            <option value="500000">$500K+ GTD</option>
                            <option value="1000000">$1M+ GTD</option>
                            <option value="5000000">$5M+ GTD</option>
                        </select>

                        <select className="pnm-filter-select" value={dateRange} onChange={e => setDateRange(e.target.value)} aria-label="Filter by date range">
                            <option value="all">Dates: All</option>
                            <option value="7d">Next 7 Days</option>
                            <option value="14d">Next 2 Weeks</option>
                            <option value="30d">Next 30 Days</option>
                            <option value="60d">Next 2 Months</option>
                            <option value="90d">Next 3 Months</option>
                            <option value="6m">Next 6 Months</option>
                            <option value="1y">Next Year</option>
                        </select>

                        <select className="pnm-filter-select" value={distanceFilter} onChange={e => handleDistanceChange(e.target.value)} aria-label="Filter by distance">
                            {(!origin.manual || !userLocation) && <option value="all">Within: Any Distance</option>}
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
                        )}

                        <select className="pnm-filter-select" value={sortBy} onChange={e => setSortBy(e.target.value)} aria-label="Sort by">
                            <option value="date">Sort: Start Date</option>
                            <option value="name">Sort: Name A-Z</option>
                            <option value="tour">Sort: Tour</option>
                            <option value="events">Sort: Most Events</option>
                            <option value="gtd">Sort: Highest Guarantee</option>
                            <option value="distance">Sort: Nearest To You</option>
                        </select>

                        {activeFilterCount > 0 && (
                            <button className="pnm-filter-clear-btn" onClick={resetFilters}>
                                Clear All
                            </button>
                        )}
                    </div>
                </div>

                </details>

                {/* ═══ MAP ═══ */}
                <div className="tours-map-container" style={{ margin: '0 auto', maxWidth: '1400px', width: '100%', padding: '0 20px', boxSizing: 'border-box' }}>
                    <MapErrorBoundary>
                        <VenueMap
                            venues={seriesVenuesForMap}
                            userLocation={userLocation}
                            centerLocation={userLocation || undefined}
                            radiusMiles={distanceFilter !== 'all' ? distanceFilter : undefined}
                            hideLegend={true}
                            uniformColor="#ffffff"
                            clusterTourStops={true}
                            mapEyebrow="Series circuit map"
                            mapTitle="Poker Series Destinations"
                            mapDetail={`${seriesVenuesForMap.length} series locations · select a marker for schedules`}
                            onOpenIframeModal={(url, title) => setIframeModal({ isOpen: true, url: safeHref(url), title })}
                        />
                    </MapErrorBoundary>
                </div>

                        {/* ═══ RESULTS BAR ═══ */}
                        <section
                            data-testid="series-online-warmup-capture-bar"
                            aria-label="Online Series Warmup Tables"
                            style={{
                                margin: '12px auto 14px',
                                maxWidth: '1400px',
                                width: '100%',
                                padding: '0 20px',
                                boxSizing: 'border-box',
                            }}
                        >
                            <div
                                style={{
                                    background: 'linear-gradient(135deg, #09182c 0%, #0d2748 100%)',
                                    border: '1px solid rgba(56, 189, 248, 0.45)',
                                    borderRadius: '12px',
                                    padding: '14px 18px',
                                    display: 'flex',
                                    flexWrap: 'wrap',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '12px',
                                }}
                            >
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#f8fafc' }}>
                                        Preparing For Your Next Live Poker Series? Warm Up Online Right Now
                                    </div>
                                    <div style={{ fontSize: '12.5px', color: '#bae6fd', marginTop: '2px' }}>
                                        Jump Into Instant Online Warmup Tables In Club Arena Or Subscribe To Local Series &amp; Freeroll Alerts.
                                    </div>
                                </div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                                    <a
                                        href="/hub/club-arena/?warmup=1&utm_source=hub_poker_series&utm_medium=warmup_bar&utm_campaign=online_player_warmup"
                                        style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            minHeight: '44px',
                                            padding: '0 16px',
                                            borderRadius: '9px',
                                            background: '#1d4ed8',
                                            border: '1px solid #38bdf8',
                                            color: '#ffffff',
                                            fontSize: '13px',
                                            fontWeight: 800,
                                            textDecoration: 'none',
                                        }}
                                    >
                                        Play Online Warmup Tables Now
                                    </a>
                                    <Link
                                        href="/start/play-online?utm_source=hub_poker_series&utm_medium=warmup_bar&utm_campaign=series_alerts"
                                        style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            minHeight: '44px',
                                            padding: '0 14px',
                                            borderRadius: '9px',
                                            background: 'rgba(15, 23, 42, 0.85)',
                                            border: '1px solid rgba(56, 189, 248, 0.42)',
                                            color: '#7dd3fc',
                                            fontSize: '13px',
                                            fontWeight: 700,
                                            textDecoration: 'none',
                                        }}
                                    >
                                        Series &amp; Online Game Alerts
                                    </Link>
                                </div>
                            </div>
                        </section>

                        <div className="tours-results-bar" style={{ margin: '0 auto', maxWidth: '1400px', width: '100%', padding: '0 20px', boxSizing: 'border-box' }}>
                            <div className="tours-results-count">
                                <strong>{filteredSeries.length}</strong> {filteredSeries.length === 1 ? 'Series' : 'Series Found'}
                                {liveCount > 0 && <span className="tours-stops-count"> &bull; {liveCount} Live Now</span>}
                                {totalEvents > 0 && <span className="tours-stops-count"> &bull; {totalEvents} Events</span>}
                                {searchQuery && <span className="tours-results-query"> &bull; Matching &ldquo;{searchQuery}&rdquo;</span>}
                                {dateRange !== 'all' && <span className="tours-results-query"> &bull; {{
                                    '7d': 'Next 7 Days', '14d': 'Next 2 Weeks', '30d': 'Next 30 Days',
                                    '60d': 'Next 2 Months', '90d': 'Next 3 Months', '6m': 'Next 6 Months', '1y': 'Next Year'
                                }[dateRange]}</span>}
                                {distanceFilter !== 'all' && <span className="tours-results-query"> &bull; Within {distanceFilter} Miles</span>}
                            </div>
                            <div className={`pnm-source-state pnm-source-state--${syncState}`} role="status" aria-live="polite" data-source-state={syncState}>
                                <span className="pnm-source-state__signal" aria-hidden="true" />
                                <span>{syncLabel}</span>
                                {freshnessLabel && (
                                    <time dateTime={lastSuccessfulSync}>Data Updated {freshnessLabel}</time>
                                )}
                                <button type="button" onClick={() => refreshSeries()} disabled={isValidating}>
                                    {syncState === 'cached' || syncState === 'error' ? 'Retry' : isValidating ? 'Syncing…' : 'Refresh'}
                                </button>
                            </div>
                        </div>

                        {/* ═══ SERIES CARDS GRID ═══ */}
                        {loading ? (
                            <div className="tours-grid" style={{ margin: '0 auto', maxWidth: '1400px', width: '100%', padding: '0 20px', boxSizing: 'border-box' }}>
                                {[...Array(8)].map((_, i) => (
                                    <div key={i} className="tour-card skeleton-pulse" style={{ pointerEvents: 'none' }}>
                                        <div className="tour-card-banner" style={{ background: 'rgba(255, 255, 255, 0.05)', height: '140px' }} />
                                        <div className="tour-card-content" style={{ padding: '20px' }}>
                                            <div style={{ width: '40%', height: '12px', background: 'rgba(255, 255, 255, 0.1)', borderRadius: '4px', marginBottom: '12px' }} />
                                            <div style={{ width: '80%', height: '24px', background: 'rgba(255, 255, 255, 0.1)', borderRadius: '6px', marginBottom: '16px' }} />
                                            <div style={{ width: '60%', height: '14px', background: 'rgba(255, 255, 255, 0.05)', borderRadius: '4px', marginBottom: '16px' }} />
                                            <div style={{ display: 'flex', gap: '8px', borderTop: '1px solid rgba(255, 255, 255, 0.05)', paddingTop: '16px' }}>
                                                <div style={{ width: '45%', height: '36px', background: 'rgba(255, 255, 255, 0.05)', borderRadius: '8px' }} />
                                                <div style={{ width: '45%', height: '36px', background: 'rgba(255, 255, 255, 0.05)', borderRadius: '8px' }} />
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : filteredSeries.length === 0 ? (
                            <div className="tours-empty">
                                <PokerNearMeConsoleIcon name="info" className="tours-glyph" />
                                <h3>No Matching Series</h3>
                                <p>No Series Match Your Current Filters{searchQuery ? ` for "${searchQuery}"` : ''}{dateRange !== 'all' ? ` within ${{'7d':'7 days','14d':'2 weeks','30d':'30 days','60d':'2 months','90d':'3 months','6m':'6 months','1y':'1 year'}[dateRange]}` : ''}.</p>
                                <button className="tours-empty-reset" onClick={resetFilters}>
                                    Reset All Filters
                                </button>
                            </div>
                        ) : (
                            <div className="tours-grid" style={{ margin: '0 auto', maxWidth: '1400px', width: '100%', padding: '0 20px', boxSizing: 'border-box' }}>
                                {filteredSeries.slice(0, SERIES_PANEL_LIMIT).map((series, idx) => {
                                    const rawTourCode = (series.tour || series.tour_code || series.short_name || '').toUpperCase();
                                    const isKnownTour = rawTourCode && rawTourCode !== 'INDEPENDENT' && TOUR_COLORS[rawTourCode];
                                    const tourCode = isKnownTour ? rawTourCode : '';
                                    const colors = TOUR_COLORS[rawTourCode] || TOUR_COLORS.default;
                                    const seriesName = cleanHtml(series.name || series.series_name || 'Poker Series');
                                    const venueName = cleanHtml(series.venue || series.venue_name || '');
                                    const status = seriesStatus(series, directoryToday);
                                    const seriesType = series.series_type || 'regional';
                                    // Only use SERIES_TYPE_INFO for non-regional known types
                                    const typeInfo = (seriesType !== 'regional' && SERIES_TYPE_INFO[seriesType])
                                        ? SERIES_TYPE_INFO[seriesType]
                                        : deriveSeriesCategory(seriesName, series.city);
                                    // Badge label: known tour code OR derived venue name
                                    const badgeLabel = tourCode || deriveVenueBadge(series, seriesName);
                                    const evtCount = series.events_count || series.total_events || series.event_count || 0;
                                    // BUG FIX: Use series_uid as primary key (stable across data sources)
                                    // series.id is index-based from JSON fallback vs real DB int — unstable
                                    const isFav = !!(favorites[series.series_uid || series.id]);
                                    const favKey = series.series_uid || series.id;
                                    // BUG FIX: idx + 1 is position-based — wrong when filtered list changes order.
                                    // Use stable real DB id or series_uid-derived slug; omit link if neither available.
                                    const detailUrl = series.id ? '/hub/series/' + series.id : null;
                                    const location = [series.city, series.state].filter(Boolean).join(', ') || '';

                                    // Build event preview (up to 5)
                                    const events = series.events || [];
                                    const upcomingEvents = events.filter(e => {
                                        if (!e.start_date || !browserNow) return true;
                                        const d = new Date(e.start_date + 'T00:00:00');
                                        const today = new Date(browserNow); today.setHours(0, 0, 0, 0);
                                        return d >= today;
                                    }).slice(0, 5);

                                    return (
                                        // PAINT WHAT NEVER CHANGES (2026-09-29). The row was a CSS
                                        // card: a 145deg gradient face, a 2px tinted border, a 14px
                                        // radius, three stacked shadows and a 3px gradient bar across
                                        // the top, all of it drawn in the stylesheet and all of it
                                        // different per tour. The frame is master art now; the row
                                        // prints its live data on the glass between the rails.
                                        <PokerNearMePanelShell
                                            key={series.series_uid || series.id || idx}
                                            className="tour-card-premium"
                                            bodyClassName="tour-card-premium__body"
                                            style={{ cursor: detailUrl ? 'pointer' : 'default', contentVisibility: 'auto', containIntrinsicSize: '320px' }}
                                            onClick={() => { if (detailUrl) router.push(detailUrl); }}
                                        >
                                            {/* Favorite Button */}
                                            <button
                                                type="button"
                                                className={'tour-fav-btn' + (isFav ? ' active' : '')}
                                                onClick={e => toggleFavorite(favKey, e)}
                                                aria-label="Favorite series"
                                                aria-pressed={isFav ? 'true' : 'false'}
                                            >
                                                <PokerNearMeConsoleIcon name="saved" />
                                            </button>

                                            {/* Card Header — Square Logo + Badge col + Type pill */}
                                            <div className="tour-card-header" style={{ alignItems: 'flex-start' }}>
                                                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 0 }}>
                                                    {/* Square venue logo — top-left corner */}
                                                    <PokerIdentityMark src={series.logo_url} name={seriesName} size={58} />
                                                    {/* Tour badge + series name stacked */}
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 0 }}>
                                                        {/* The tour code was a boxed chip filled with a
                                                            135deg gradient and outlined in a colour
                                                            chosen per tour. It is a label: it prints as
                                                            one, in the console's own lit ink. */}
                                                        <div className="tour-code-badge" data-known={isKnownTour ? 'true' : 'false'}>
                                                            <span>{badgeLabel}</span>
                                                        </div>
                                                        {/* Series Name lives inside header col when logo present */}
                                                        <h3 className="tour-card-name" style={{ margin: 0 }}>{seriesName}</h3>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Venue + Location with LIVE/UPCOMING badge */}
                                            <div className="tour-card-location-live">
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                    <PokerNearMeConsoleIcon name="location" className="tour-card-glyph" />
                                                    <span
                                                        data-series-status={status}
                                                        style={{ ...SERIES_STATUS_INK[status], fontSize: 12, letterSpacing: '0.3px' }}
                                                    >
                                                        {SERIES_STATUS_LABELS[status]}
                                                    </span>
                                                </div>
                                                {venueName && <span className="tour-stop-venue">{venueName}</span>}
                                                {location && <span className="tour-stop-location">{location}</span>}
                                            </div>

                                            {/* Date Range */}
                                            {(series.start_date || series.end_date) && (
                                                <div className="tour-card-buyins">
                                                    <PokerNearMeConsoleIcon name="calendar" className="tour-card-glyph" />
                                                    <span>
                                                        {formatSeriesDateRange(series.start_date, series.end_date)}
                                                    </span>
                                                </div>
                                            )}

                                            {/* Buy-In + Guarantee + Event Count Tags */}
                                            {/* THE LABEL AND THE HEART NO LONGER SHARE A CORNER
                                                (2026-09-29). The room-type label sat at the header's
                                                right edge with margin-left:auto while the save control
                                                was absolutely positioned over that same corner, so
                                                "Casino" printed under the heart on every row. The
                                                label belongs with the rest of the row's facts, and
                                                they are printed as lit values on the glass rather
                                                than as tinted, rounded pills. */}
                                            <div className="tour-card-tags">
                                                {typeInfo.label && (
                                                    <span className="tour-region-tag tour-region-tag--type">
                                                        {typeInfo.label}
                                                    </span>
                                                )}
                                                {evtCount > 0 ? (
                                                    <span className="tour-region-tag tour-region-tag--count">
                                                        {evtCount} Events
                                                    </span>
                                                ) : (series.events_count === 0 || seriesPayload?.meta?.source === 'database') ? (
                                                    <span className="tour-region-tag" data-testid="series-schedule-pending-badge">
                                                        Schedule Pending
                                                    </span>
                                                ) : null}
                                                {series.main_event_buyin && (
                                                    <span className="tour-region-tag tour-region-tag--money">
                                                        {formatMoney(series.main_event_buyin)} Main
                                                    </span>
                                                )}
                                                {(series.total_guaranteed || series.main_event_guaranteed) && (
                                                    <span className="tour-region-tag tour-region-tag--money">
                                                        {formatMoney(series.total_guaranteed || series.main_event_guaranteed)} GTD
                                                    </span>
                                                )}
                                            </div>

                                            {/* Event Preview (up to 5 events) */}
                                            {upcomingEvents.length > 0 && (
                                                <div className="tour-card-series">
                                                    <div className="tour-series-header">
                                                        <PokerNearMeConsoleIcon name="event-ticket" className="tour-card-glyph" />
                                                        Events ({events.length})
                                                    </div>
                                                    {upcomingEvents.map((evt, i) => (
                                                        <div key={evt.id || evt.event_uid || i} className="tour-series-item">
                                                            <span className="tour-series-name">{cleanHtml(evt.event_name || evt.name || `Event ${i + 1}`)}</span>
                                                            <span className="tour-series-dates">
                                                                {evt.buy_in ? formatMoney(evt.buy_in) : formatDateShort(evt.start_date)}
                                                            </span>
                                                        </div>
                                                    ))}
                                                    {events.length > 5 && (
                                                        <div className="tour-series-more">
                                                            +{events.length - 5} More {events.length - 5 > 1 ? 'events' : 'event'}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {/* Card Footer */}
                                            <div className="tour-card-footer">
                                                <span className="tour-card-established"></span>
                                                <div className="tour-card-actions">
                                                    {/* A REAL LINK, NOT A CLICK (AEO phase 3, 2026-09-19).
                                                        The card navigated only through the wrapper's
                                                        onClick, so the server HTML carried no href and
                                                        none of the 225 series pages could be reached by
                                                        following links. */}
                                                    {detailUrl && (
                                                        <Link
                                                            href={detailUrl}
                                                            className="tour-action-btn primary"
                                                            onClick={e => e.stopPropagation()}
                                                        >
                                                            View Schedule
                                                        </Link>
                                                    )}
                                                    {(series.venue_slug || series.venue_id) && (
                                                        <Link
                                                            href={`/hub/venues/${series.venue_slug || series.venue_id}`}
                                                            className="tour-action-btn"
                                                            onClick={e => e.stopPropagation()}
                                                        >
                                                            Host Room
                                                        </Link>
                                                    )}
                                                    {series.id && (
                                                        <a
                                                            href={`webcal://smarter.poker/api/poker/series-calendar?id=${encodeURIComponent(String(series.id))}&inline=1`}
                                                            className="tour-action-btn"
                                                            onClick={e => e.stopPropagation()}
                                                            title="Subscribe To This Series In Your Calendar"
                                                        >
                                                            Subscribe
                                                        </a>
                                                    )}
                                                    {series.source_url && (
                                                        <a
                                                            href={safeHref(series.source_url)}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="tour-action-btn"
                                                            onClick={e => e.stopPropagation()}
                                                        >
                                                            Source
                                                        </a>
                                                    )}
                                                </div>
                                            </div>
                                        </PokerNearMePanelShell>
                                    );
                                })}

                                {/* A DIRECTORY MUST STILL BE READABLE (2026-09-29).
                                    227 painted rows stand 86,741px tall on a phone,
                                    which is 103 screens to the footer. Past the panel
                                    limit each series keeps a real, visible, server
                                    rendered link, printed as a row on the console
                                    glass. Nothing is hidden behind a toggle and every
                                    series page is still reachable by following a
                                    link, which is the contract the "View Schedule"
                                    link above exists to keep. */}
                                {filteredSeries.length > SERIES_PANEL_LIMIT && (
                                    <PokerNearMePanelShell
                                        as="section"
                                        className="series-more"
                                        aria-labelledby="series-more-heading"
                                    >
                                        <h3 id="series-more-heading" className="series-more__heading">
                                            More Series Matching These Filters
                                        </h3>
                                        <ul className="series-more__list">
                                            {filteredSeries.slice(SERIES_PANEL_LIMIT).map((series, idx) => {
                                                const href = series.id ? '/hub/series/' + series.id : null;
                                                const label = cleanHtml(series.name || series.series_name || 'Poker Series');
                                                const where = [series.city, series.state].filter(Boolean).join(', ');
                                                const metaParts = [
                                                    where || null,
                                                    Number(series.events_count || series.total_events) > 0 ? `${series.events_count || series.total_events} Events` : null,
                                                    Number(series.total_guaranteed || series.main_event_guaranteed) > 0 ? `$${Number(series.total_guaranteed || series.main_event_guaranteed).toLocaleString()} GTD` : null,
                                                    Number(series.main_event_buyin) > 0 ? `$${Number(series.main_event_buyin).toLocaleString()} Main` : null,
                                                ].filter(Boolean).join(' · ');
                                                return (
                                                    <li key={series.series_uid || series.id || 'idx-' + idx}>
                                                        {href ? (
                                                            <Link href={href} className="series-more__link">
                                                                <span className="series-more__name">{label}</span>
                                                                {metaParts && <span className="series-more__where" data-testid="series-more-meta">{metaParts}</span>}
                                                            </Link>
                                                        ) : (
                                                            <span className="series-more__link">
                                                                <span className="series-more__name">{label}</span>
                                                                {metaParts && <span className="series-more__where" data-testid="series-more-meta">{metaParts}</span>}
                                                            </span>
                                                        )}
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    </PokerNearMePanelShell>
                                )}
                            </div>
                        )}
    
                        {/* EVERY SERIES, AS A LINK (AEO phase 3, 2026-09-19).
                            The cards above are capped and ordered by what is
                            running soonest, which is right for a reader and
                            left 67 of the 225 series pages reachable from
                            nowhere. This is the rest of them. */}
                        {activeFilterCount === 0 && seriesIndex.length > 0 && (
                            <section className="series-index" aria-labelledby="series-index-heading">
                                <h2 id="series-index-heading" className="series-index-title">
                                    Every Series In The Directory
                                </h2>
                                <p className="series-index-note">
                                    {seriesAhead.length} Running Now Or Coming Up, Soonest First.
                                </p>
                                {[seriesAhead, seriesFinished].map((list, finished) => list.length > 0 && <React.Fragment key={finished}>
                                {finished === 1 && <h3 className="series-index-title">Past And Undated Series ({list.length})</h3>}
                                <ul className="series-index-list">
                                    {list.map(entry => (
                                        <li key={entry.id}>
                                            <Link href={'/hub/series/' + entry.id} className="series-index-link">
                                                <span className="series-index-name">{entry.name}</span>
                                                <span className="series-index-meta">
                                                    {[entry.where, formatIndexDates(entry)].filter(Boolean).join(' · ')}
                                                </span>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                                </React.Fragment>)}
                            </section>
                        )}

                        <div style={{ maxWidth: 1120, margin: '20px auto 0', padding: '0 16px' }}>
                            <SeriesOrganizerCrewBridge
                                seriesSlug={selectedTour && selectedTour !== 'all' ? selectedTour : 'poker-series-directory'}
                                seriesName={selectedTour && selectedTour !== 'all' ? selectedTour : 'Live Poker Series Directory'}
                                state={selectedState && selectedState !== 'all' ? selectedState : ''}
                                surface="hub_poker_series_directory"
                            />
                        </div>

                        <div style={{ maxWidth: 1120, margin: '20px auto 0', padding: '0 16px' }}>
                            <div style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: '14px 18px', display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'space-between' }}>
                                <span style={{ color: '#e2e8f0', fontSize: 14, fontWeight: 600 }}>
                                    Planning Ahead For 2027 Major Festivals Or Nightly Room Schedules?
                                </span>
                                <span style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 14 }}>
                                    <Link href="/poker-series/2027" style={{ color: '#38bdf8', fontWeight: 700, textDecoration: 'underline' }}>
                                        2027 Major Series Schedules
                                    </Link>
                                    <Link href="/daily-tournaments" style={{ color: '#38bdf8', fontWeight: 700, textDecoration: 'underline' }}>
                                        U.S. Daily Tournaments By State
                                    </Link>
                                </span>
                            </div>
                        </div>

                        <div style={{ maxWidth: 1120, margin: '24px auto', padding: '0 16px' }}>
                            <SmarterAccountUnlockGate compact
                                variant="live-venue-intel"
                                context="hub-poker-series"
                                redirectPath="/hub/poker-series"
                            />
                        </div>
                        <FaqSection faqs={POKER_SERIES_FAQS} />
                        <HubPageSummary page="poker-series" />
                </main>

                <FullScreenPageOverlay
                    isOpen={iframeModal.isOpen}
                    onClose={() => setIframeModal({ isOpen: false, url: '', title: '' })}
                    url={iframeModal.url}
                    title={iframeModal.title}
                />

                {/* ═══════════════════════════════════════ */}
                {/* STYLES — Matching Poker Tours layout   */}
                {/* ═══════════════════════════════════════ */}
                <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `
                    /* ═══ A TO Z SERIES INDEX ═══ */
                    .series-index {
                        width: min(calc(100% - 32px), 1200px);
                        margin: 30px auto 10px;
                        padding: 18px 20px 22px;
                        border: 1px solid rgba(148,163,184,0.18);
                        border-radius: 14px;
                        background: rgba(15,23,42,0.45);
                    }
                    .series-index-title {
                        margin: 0 0 6px;
                        font-size: clamp(15px, 1.8vw, 19px);
                        font-weight: 800;
                        letter-spacing: 0.6px;
                        color: #e2e8f0;
                    }
                    .series-index-note {
                        margin: 0 0 14px;
                        font-size: 13px;
                        line-height: 1.55;
                        color: rgba(148,163,184,0.85);
                        max-width: 70ch;
                    }
                    .series-index-list {
                        list-style: none;
                        margin: 0;
                        padding: 0;
                        display: grid;
                        grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
                        gap: 8px;
                    }
                    .series-index-link {
                        display: flex;
                        flex-direction: column;
                        gap: 2px;
                        padding: 9px 11px;
                        border-radius: 9px;
                        border: 1px solid rgba(148,163,184,0.16);
                        background: rgba(30,41,59,0.45);
                        color: #f1f5f9;
                        text-decoration: none;
                        transition: border-color 0.15s ease, background 0.15s ease;
                    }
                    .series-index-link:hover,
                    .series-index-link:focus-visible {
                        border-color: rgba(56,189,248,0.6);
                        background: rgba(30,41,59,0.8);
                    }
                    .series-index-name { font-size: 13.5px; font-weight: 700; line-height: 1.35; }
                    .series-index-meta { font-size: 12px; color: rgba(148,163,184,0.85); }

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
                        padding: clamp(12px, 2vh, 28px) 20px clamp(8px, 1.5vh, 12px);
                        position: relative;
                        flex-shrink: 0;
                    }

                    /* ═══ TOP FILTERS BAR ═══ */
                    .pnm-top-filters {
                        width: 100%;
                        box-sizing: border-box;
                        padding: 8px 20px 10px;
                        background: rgba(6, 14, 26, 0.6);
                        border-top: 1px solid rgba(255,255,255,0.1);
                        border-bottom: 1px solid rgba(255,255,255,0.1);
                        flex-shrink: 0;
                    }
                    .pnm-top-filters-inner {
                        display: flex;
                        flex-direction: row;
                        flex-wrap: nowrap;
                        align-items: stretch;
                        gap: 8px;
                        max-width: 1400px;
                        margin: 0 auto;
                        overflow-x: auto;
                        scrollbar-width: none;
                        -webkit-overflow-scrolling: touch;
                    }
                    .pnm-top-filters-inner::-webkit-scrollbar { display: none; }
                    .pnm-filter-select {
                        flex: 1 1 140px;
                        min-width: 120px;
                        max-width: 200px;
                        height: 36px;
                        padding: 0 10px 0 10px;
                        background: rgba(12, 22, 40, 0.85);
                        border: 1.5px solid rgba(255,255,255,0.25);
                        border-radius: 8px;
                        color: #ffffff;
                        font-size: 12px;
                        font-weight: 600;
                        font-family: inherit;
                        cursor: pointer;
                        outline: none;
                        appearance: auto;
                        transition: border-color 0.2s;
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                        box-sizing: border-box;
                    }
                    .pnm-filter-select:hover, .pnm-filter-select:focus {
                        border-color: rgba(255,255,255,0.55);
                    }
                    .pnm-filter-select option {
                        background: #0c1423;
                        color: #e2e8f0;
                    }
                    .pnm-filter-clear-btn {
                        flex-shrink: 0;
                        height: 36px;
                        padding: 0 14px;
                        background: rgba(255,255,255,0.12);
                        border: 1.5px solid rgba(255,255,255,0.3);
                        border-radius: 8px;
                        color: #ffffff;
                        font-size: 12px;
                        font-weight: 600;
                        font-family: inherit;
                        cursor: pointer;
                        transition: all 0.2s;
                        white-space: nowrap;
                    }
                    .pnm-filter-clear-btn:hover {
                        background: rgba(255,255,255,0.22);
                        border-color: rgba(255,255,255,0.5);
                    }
                    .pnm-title {
                        font-size: clamp(22px, 3.5vw, 36px);
                        font-weight: 900;
                        letter-spacing: clamp(1.5px, 0.3vw, 3px);
                        margin: 0;
                        background: linear-gradient(135deg, #ffffff 0%, #e2e8f0 40%, #ffffff 60%, #94a3b8 100%);
                        -webkit-background-clip: text;
                        -webkit-text-fill-color: transparent;
                        background-clip: text;
                        text-shadow: none;
                        filter: drop-shadow(0 0 20px rgba(255,255,255,0.3));
                    }
                    .pnm-subtitle {
                        margin: clamp(3px, 0.5vh, 6px) 0 0;
                        font-size: clamp(11px, 1.2vw, 14px);
                        color: #9aa8b5;
                        letter-spacing: 1px;
                        font-weight: 500;
                    }

                    /* ═══ MAIN SEARCH BAR ═══ */
                    .tours-search-bar {
                        max-width: 680px;
                        margin: 16px auto 0;
                        width: 100%;
                        padding: 0 16px;
                    }
                    .tours-search-wrap {
                        display: flex;
                        align-items: center;
                        gap: 10px;
                        padding: 0 16px;
                        height: 52px;
                        background: rgba(6, 21, 37, 0.7);
                        backdrop-filter: blur(16px);
                        -webkit-backdrop-filter: blur(16px);
                        border: 1.5px solid rgba(255,255,255,0.2);
                        border-radius: 14px;
                        transition: all 0.3s cubic-bezier(0.4,0,0.2,1);
                        box-shadow: 0 4px 20px rgba(0,0,0,0.25);
                    }
                    .tours-search-wrap.focused {
                        /* Removed per user request to prevent secondary rectangle */
                    }
                    .tours-search-bar-icon {
                        flex-shrink: 0;
                        color: rgba(255,255,255,0.5);
                        transition: color 0.3s;
                    }
                    .tours-search-wrap.focused .tours-search-bar-icon {
                        color: #ffffff;
                    }
                    .tours-search-bar-input {
                        flex: 1;
                        padding-left: 10px;
                        background: transparent;
                        border: none !important;
                        color: #e2e8f0;
                        font-size: 16px;
                        font-family: inherit;
                        font-weight: 500;
                        outline: none !important;
                        min-width: 0;
                        letter-spacing: 0.2px;
                        box-shadow: none !important;
                    }
                    .tours-search-bar-input:focus {
                        outline: none !important;
                        box-shadow: none !important;
                        border: none !important;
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
                        color: #9fbacc;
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

                    /* ═══ DATE DROPDOWN ═══ */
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
                        max-width: 1600px;
                        margin: 0 auto;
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
                        color: #9fbacc;
                        position: relative;
                        text-align: left;
                    }
                    .sidebar-tab:hover {
                        background: rgba(148,163,184,0.06);
                        color: rgba(200,214,229,0.85);
                    }
                    .sidebar-tab.active {
                        background: linear-gradient(135deg, rgba(255,255,255,0.12) 0%, rgba(148,163,184,0.06) 100%);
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

                    /* ═══ MAIN CONTENT ═══ */
                    .pnm-main {
                        flex: 1;
                        min-width: 0;
                        padding: 0 clamp(10px, 1.5vw, 20px) 20px;
                    }

                    /* ═══ MAP CONTAINER ═══ */
                    .tours-map-container {
                        margin-bottom: 16px;
                        border-radius: 12px;
                        overflow: hidden;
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
                        background: linear-gradient(90deg, rgba(12,20,35,0.9) 0%, rgba(8,14,26,0.9) 100%);
                        border: 1px solid rgba(148,163,184,0.1);
                        border-radius: 10px;
                    }
                    .tours-results-count {
                        font-size: 14px;
                        color: #9fbacc;
                    }
                    .tours-results-count strong {
                        color: #ffffff;
                        font-weight: 800;
                    }
                    .pnm-source-state {
                        display: flex;
                        align-items: center;
                        justify-content: flex-end;
                        flex-wrap: wrap;
                        gap: 7px;
                        color: rgba(210, 225, 237, 0.72);
                        font-size: 12px;
                        font-weight: 700;
                        letter-spacing: 0.035em;
                    }
                    .pnm-source-state__signal {
                        width: 7px;
                        height: 7px;
                        border-radius: 50%;
                        background: #0369a1;
                        box-shadow: 0 0 10px rgba(56, 189, 248, 0.65);
                    }
                    .pnm-source-state--syncing .pnm-source-state__signal {
                        background: #60a5fa;
                        box-shadow: 0 0 10px rgba(96, 165, 250, 0.68);
                    }
                    .pnm-source-state--cached .pnm-source-state__signal,
                    .pnm-source-state--error .pnm-source-state__signal,
                    .pnm-source-state--degraded .pnm-source-state__signal {
                        background: #46b7f0;
                        box-shadow: 0 0 10px rgba(70, 183, 240, 0.62);
                    }
                    .pnm-source-state time {
                        color: #aeb9c8;
                        font-weight: 600;
                        text-transform: none;
                    }
                    .pnm-source-state button {
                        min-height: 32px;
                        padding: 5px 10px;
                        border: 1px solid rgba(70, 183, 240, 0.42);
                        border-radius: 5px;
                        background: rgba(70, 183, 240, 0.08);
                        color: #7dccf4;
                        font: inherit;
                        cursor: pointer;
                    }
                    .pnm-source-state button:disabled {
                        cursor: wait;
                        opacity: 0.62;
                    }
                    .tours-stops-count {
                        color: #7dd3fc;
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

                    /* ═══ SERIES CARDS GRID ═══ */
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
                    }

                    /* The overflow index: every remaining series as a row on
                       the console glass, engraved rule between them, one
                       column on a phone and as many as the glass holds on a
                       wide screen. */
                    body.world-poker-near-me .pnc-panel.series-more {
                        width: min(100%, 1000px);
                        margin: 8px auto 0;
                        padding: 0 !important;
                        border: 0 !important;
                        border-radius: 0 !important;
                        background: none !important;
                        background-image: none !important;
                        box-shadow: none !important;
                        grid-column: 1 / -1;
                    }
                    .series-more__heading {
                        margin: 0;
                        padding: 0 0 8px;
                        color: #45adff;
                        font-size: 13px;
                        font-weight: 700;
                        letter-spacing: 0.14em;
                        text-shadow: 0 0 6px rgba(49,168,255,0.55), 0 1px 2px rgba(0,0,0,0.85);
                    }
                    .series-more__list {
                        display: grid;
                        margin: 0;
                        padding: 0;
                        column-gap: 24px;
                        grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
                        list-style: none;
                    }
                    .series-more__link {
                        display: grid;
                        min-height: 48px;
                        align-items: center;
                        gap: 0 14px;
                        grid-template-columns: minmax(0, 1fr) auto;
                        padding: 8px 0;
                        border: 0;
                        border-top: 1px solid #000;
                        border-radius: 0;
                        background: none;
                        box-shadow: inset 0 1px 0 rgba(255,255,255,0.08);
                        text-decoration: none;
                    }
                    .series-more__name {
                        min-width: 0;
                        color: #e4e7ec;
                        font-size: 14px;
                        font-weight: 700;
                        overflow-wrap: anywhere;
                        text-shadow: 0 1px 2px rgba(0,0,0,0.8);
                    }
                    .series-more__where {
                        color: #9aa5b3;
                        font-size: 12px;
                        font-weight: 600;
                        letter-spacing: 0.08em;
                        text-align: right;
                        white-space: nowrap;
                    }
                    a.series-more__link:active .series-more__name {
                        color: #f4f7fb;
                    }
                    a.series-more__link:focus-visible {
                        outline: 2px solid #8fd4ff;
                        outline-offset: -3px;
                    }

                    /* ═══ PREMIUM SERIES CARD ═══ */
                    /* The frame is master art. Nothing here draws one.
                       FRAMES NEVER SIT ON FRAMES: a shared rule dresses every
                       class named "card" on this world, this one included, in
                       a 152deg gradient face, a 1px border, a 5px radius and a
                       46px drop shadow, all with !important. Switched off
                       longhand by longhand at higher specificity so the panel
                       art is the only frame on the row. */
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
                    /* The venue block was a second inset card inside the row:
                       a 25% black fill, a 1px border and an 8px radius. Rows on
                       the glass, with an engraved rule above them. */
                    body.world-poker-near-me .tour-card-premium .tour-card-location-live {
                        padding: 9px 0 !important;
                        border: 0 !important;
                        border-top: 1px solid #000 !important;
                        border-radius: 0 !important;
                        background: none !important;
                        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08) !important;
                    }
                    body.world-poker-near-me .tour-card-premium .tour-card-buyins,
                    body.world-poker-near-me .tour-card-premium .tour-card-series {
                        border-radius: 0 !important;
                        background: none !important;
                        box-shadow: none !important;
                    }

                    /* Card Header */
                    .tour-card-header {
                        display: flex;
                        align-items: center;
                        gap: 10px;
                        margin-bottom: 12px;
                        padding-right: 46px;
                    }
                    /* Painted pictograms from the console kit, printed at
                       reading size beside the line they belong to. The row
                       used to draw its own line-art in inline SVG. */
                    .tour-card-premium .tour-card-glyph {
                        width: 18px;
                        height: 18px;
                        flex: 0 0 18px;
                    }
                    .tour-fav-btn .pnc-icon {
                        width: 26px;
                        height: 26px;
                        flex: 0 0 26px;
                    }
                    .tour-code-badge {
                        display: inline-flex;
                        align-self: flex-start;
                        align-items: center;
                        padding: 0;
                        border: 0;
                        border-radius: 0;
                        background: none;
                    }
                    .tour-code-badge span {
                        color: #45adff;
                        font-size: 12px;
                        font-weight: 800;
                        letter-spacing: 0.16em;
                        text-shadow:
                            0 0 6px rgba(49,168,255,0.55),
                            0 1px 2px rgba(0,0,0,0.85);
                    }
                    .tour-code-badge[data-known='true'] span {
                        font-size: 14px;
                    }

                    .tour-card-name {
                        font-size: 17px;
                        font-weight: 700;
                        color: #fff;
                        margin: 0 0 8px;
                        line-height: 1.3;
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

                    .tour-card-buyins {
                        display: flex;
                        align-items: center;
                        gap: 6px;
                        font-size: 12px;
                        color: rgba(255,255,255,0.85);
                        font-weight: 600;
                        margin-bottom: 10px;
                    }

                    .tour-card-tags {
                        display: flex;
                        flex-wrap: wrap;
                        gap: 4px 0;
                        margin-bottom: 10px;
                        padding-top: 9px;
                        border-top: 1px solid #000;
                        box-shadow: inset 0 1px 0 rgba(255,255,255,0.08);
                    }
                    /* Figures print on the glass. An engraved rule separates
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
                    .tour-region-tag--type {
                        color: #45adff;
                        text-shadow: 0 0 6px rgba(49,168,255,0.5), 0 1px 2px rgba(0,0,0,0.85);
                    }
                    .tour-region-tag--count {
                        color: #bae6fd;
                        text-shadow: 0 0 6px rgba(56,189,248,0.55), 0 1px 2px rgba(0,0,0,0.8);
                    }
                    .tour-region-tag--money {
                        color: #e4e7ec;
                        text-shadow: 0 1px 0 #050607, 0 2px 4px rgba(0,0,0,0.85);
                    }

                    .tour-card-series {
                        margin-bottom: 12px;
                        padding: 10px 12px;
                        background: rgba(0,0,0,0.2);
                        border: 1px solid rgba(148,163,184,0.06);
                        border-radius: 8px;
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
                        color: #7dd3fc;
                        font-weight: 600;
                        white-space: nowrap;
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
                    /* The action plates are painted. "View Schedule" was a
                       135deg white gradient with a lift on hover; a phone
                       cannot hover and the plate exists in the art. */
                    .tour-action-btn {
                        display: inline-flex;
                        min-width: 132px;
                        min-height: 44px;
                        align-items: center;
                        justify-content: center;
                        padding: 0 18px;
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
                    .tour-action-btn.primary {
                        color: #f4f7fb;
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
                    .tour-action-btn:active {
                        filter: brightness(1.2);
                    }
                    .tour-action-btn:focus-visible {
                        outline: 2px solid #8fd4ff;
                        outline-offset: -6px;
                    }

                    /* 32px on a phone is under the 44px floor, and the ring
                       sat over the room-type label. It is a painted control
                       in its own holder now, clear of the header's type. */
                    .tour-fav-btn {
                        position: absolute;
                        top: 10px;
                        right: 8px;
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
                    .tour-fav-btn.active {
                        filter: brightness(1.25);
                    }
                    .tour-fav-btn:active {
                        filter: brightness(1.3);
                    }
                    .tour-fav-btn:focus-visible {
                        outline: 2px solid #8fd4ff;
                        outline-offset: -4px;
                    }

                    /* Loading & Empty States */
                    .tours-loading {
                        display: flex;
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

                    /* ═══ SKELETON ═══ */
                    .skeleton-pulse {
                        animation: skeletonPulse 1.5s cubic-bezier(0.4, 0, 0.6, 1) infinite;
                    }
                    @keyframes skeletonPulse {
                        0%, 100% { opacity: 1; }
                        50% { opacity: 0.5; }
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
                        .pnm-top-filters { padding: 8px 10px 10px; }
                        .pnm-top-filters-inner {
                            width: 100%;
                            min-width: 0;
                            flex-wrap: wrap;
                            overflow-x: visible;
                        }
                        .pnm-filter-select {
                            flex: 1 1 calc(50% - 4px);
                            min-width: 120px;
                            max-width: none;
                            height: 44px;
                        }
                        .pnm-filter-clear-btn {
                            flex: 1 1 100%;
                            width: 100%;
                            height: 44px;
                        }
                        .pnm-title-bar {
                            padding: clamp(6px, 1.5vh, 14px) 14px clamp(4px, 1vh, 10px);
                        }
                        .pnm-title {
                            font-size: clamp(20px, 5.5vw, 28px);
                            letter-spacing: clamp(1px, 0.4vw, 2px);
                        }
                        .tours-search-bar { padding: 0 10px; margin-top: 12px; }
                        .tours-search-wrap { height: 46px; border-radius: 12px; padding: 0 12px; }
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
                        .pnm-main { padding: 0 10px 40px; }
                        .tours-grid {
                            grid-template-columns: 1fr;
                        }
                        .tour-card-name { font-size: 15px; }
                        .tours-results-bar { flex-direction: column; align-items: flex-start; gap: 8px; }
                        .tours-results-actions { width: 100%; justify-content: space-between; }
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
import { supabaseAdmin } from '../../src/lib/supabaseAdmin';
import allVenuesData from '../../data/poker-venue-directory-snapshot.json';
import { buildVenueIndex, cleanScrapedCity } from '../../src/lib/poker-near-me/cityFromScrape';

/**
 * A CITY IS A CITY (AEO phase 3, 2026-09-19). The cards and the A to Z index
 * read city straight out of the two series tables, where 64 of the 225 rows
 * hold the venue and the city run together. The detail API resolves this for
 * the series pages; these two queries do not go through it, so they resolve
 * it the same way against the same directory.
 */
const seriesVenueIndex = buildVenueIndex(
  Array.isArray(allVenuesData) ? allVenuesData : allVenuesData.venues || [],
);
const withCleanCity = (row) => (row && row.city
  ? { ...row, city: cleanScrapedCity(row.city, seriesVenueIndex) }
  : row);
import {
    isServableSeriesParentEvidence,
    reconcileTournamentSeriesEvidence,
    toPokerSeriesRouteId,
} from '../../src/lib/poker-near-me/seriesRouteIdentity.mjs';
import { latestSeriesDataTimestamp, orderSeriesSoonestFirst } from '../../src/lib/poker-near-me/seriesDirectory.mjs';


// ─── Build-time safety valve ────────────────────────────────────────────────
// getStaticProps runs during `next build`. Its try/catch only fires on a
// REJECTION — a hung request never rejects, so a slow or unreachable database
// stalls the build forever and Vercel kills the deploy at its 45-minute cap.
// (Three consecutive hub-vanguard builds died exactly that way at ~45m.)
// Racing the query against a timer makes the build independent of the DB:
// worst case we ship empty props and ISR fills the page in on the first real
// request, which is the same path a cache miss already takes.
const BUILD_FETCH_TIMEOUT_MS = 15000;
const SSR_SERIES_PREVIEW_LIMIT = 160;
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

function buildSeriesPreview(rows, generatedAt) {
    // The same order and the same calendar day the page itself uses, so the
    // server HTML opens on what is running and starting soonest.
    const today = seriesDirectoryToday(generatedAt);
    const compact = (series) => {
        const allowed = [
            'id', 'name', 'series_name', 'short_name', 'series_uid', 'tour', 'tour_code',
            'venue', 'venue_name', 'venue_id', 'city', 'state', 'start_date', 'end_date',
            'logo_url', 'main_event_buyin',
            'main_event_guaranteed', 'total_guaranteed', 'is_featured', 'series_type', 'source_table',
        ];
        return Object.fromEntries(allowed
            .filter((key) => series[key] !== null && series[key] !== undefined && series[key] !== '')
            .map((key) => [key, series[key]]));
    };

    return orderSeriesSoonestFirst(rows, today)
        .slice(0, SSR_SERIES_PREVIEW_LIMIT)
        .map(compact);
}

/**
 * EVERY SERIES, AS A LINK (AEO phase 3, 2026-09-19).
 *
 * The cards above are capped at SSR_SERIES_PREVIEW_LIMIT so the page does
 * not ship a thousand of them, and they are ordered by what is running or
 * starting soon, which is the right order for a reader. Measured after the
 * directory started rendering links at all, that left 67 of the 225 series
 * pages in the sitemap reachable from nowhere: listed, indexed, and linked
 * by nothing.
 *
 * This is the rest of them, as a plain list of names and dates. A link is
 * about eighty bytes; the whole index is under twenty kilobytes, which is
 * cheaper than the alternative of the sitemap inviting a crawler to pages
 * no road leads to.
 */
function buildSeriesIndex(rows, today) {
    const seen = new Set();
    const out = [];
    for (const series of rows) {
        const id = series?.id;
        const name = String(series?.name || series?.series_name || '').trim();
        if (!id || !name || seen.has(String(id))) continue;
        seen.add(String(id));
        out.push({
            id,
            name,
            start_date: series.start_date || null,
            end_date: series.end_date || null,
            where: [series.city, series.state].filter(Boolean).join(', ') || null,
            // Decided where the page is built, so the phone and the server agree.
            ahead: String(series.end_date || series.start_date || '') >= today,
        });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getStaticProps() {
    const generatedAt = new Date().toISOString();
    try {
        // NOTE: poker_series uses 'series_name' (not 'name'), and lacks venue/latitude/longitude/country/logo_url
        // tournament_series uses 'name' (not 'series_name'), and lacks venue_id/logo_url/latitude/longitude/country
        // Each table gets its own column list to avoid "column does not exist" ISR errors.
        const evidenceColumns = 'data_quality, source_url, scrape_url, scrape_html_hash, scrape_timestamp, scrape_batch_id';
        const psColumns = `id, series_name, start_date, end_date, venue_name, city, state, logo_url, series_uid, is_suppressed, venue_id, created_at, updated_at, last_scraped, tour_code, tour, series_type, buy_in_min, buy_in_max, main_event_buyin, main_event_guaranteed, total_guaranteed, total_events, events_count, event_count, website, schedule_pdf_url, structure_pdf_url, is_featured, short_name, ${evidenceColumns}`;
        const tsColumns = `id, name, start_date, end_date, venue, venue_name, city, state, series_uid, is_suppressed, tour_code, series_type, main_event_buyin, main_event_guaranteed, total_events, events_count, website, is_featured, short_name, last_scraped, ${evidenceColumns}`;
        const servableQualities = ['scraped_verified', 'scraped_inferred', 'manual_research'];

        const raced = await withBuildTimeout(Promise.all([
            supabaseAdmin.from('poker_series').select(psColumns).or('is_suppressed.is.null,is_suppressed.eq.false').in('data_quality', servableQualities).order('start_date', { ascending: true }).range(0, 999),
            supabaseAdmin.from('tournament_series').select(tsColumns).or('is_suppressed.is.null,is_suppressed.eq.false').in('data_quality', servableQualities).order('start_date', { ascending: true }).range(0, 499)
        ]), 'poker-series supabase queries');
        if (!raced) return {
            props: {
                initialSeries: [],
                seriesIndex: [],
                initialSeriesMeta: { generatedAt, previewCount: 0, totalCount: 0, degraded: true, source: 'isr-timeout' },
            },
            revalidate: 3600,
        };
        const [psRes, tsRes] = raced;

        if (psRes.error) throw psRes.error;
        if (tsRes.error) throw tsRes.error;

        // Normalize poker_series rows: map series_name -> name so downstream code is unified
        const rawPokerSeries = (psRes.data || []).filter(
            row => isServableSeriesParentEvidence(row),
        );
        const normalizedPs = rawPokerSeries.map(ps => ({
            ...ps,
            id: toPokerSeriesRouteId(ps.id),
            name: ps.series_name,
            series_name: ps.series_name,
            tour: ps.tour_code,
            source_table: 'poker_series',
        }));

        const allData = (tsRes.data || [])
            .filter(row => isServableSeriesParentEvidence(row))
            .map(ts => ({ ...ts, source_table: 'tournament_series' }));
        const seriesByUid = new Map(
            allData.filter(series => series.series_uid).map(series => [series.series_uid, series]),
        );
        for (let index = 0; index < normalizedPs.length; index += 1) {
            const ps = normalizedPs[index];
            const rawPs = rawPokerSeries[index];
            const uid = ps.series_uid;
            const existing = uid ? seriesByUid.get(uid) : null;
            if (existing) {
                const reconciled = reconcileTournamentSeriesEvidence(existing, rawPs);
                if (reconciled !== existing) {
                    Object.assign(existing, reconciled);
                    continue;
                }
            }
            allData.push(ps);
            if (uid && !seriesByUid.has(uid)) seriesByUid.set(uid, ps);
        }

        const cleaned = allData.map(withCleanCity);
        const initialSeries = buildSeriesPreview(cleaned, generatedAt);
        const seriesIndex = buildSeriesIndex(cleaned, new Date().toISOString().slice(0, 10));
        return {
            props: {
                initialSeries,
                seriesIndex,
                initialSeriesMeta: {
                    generatedAt,
                    lastUpdated: latestSeriesDataTimestamp(allData),
                    previewCount: initialSeries.length,
                    totalCount: allData.length,
                    degraded: false,
                    source: 'isr-preview',
                },
            },
            revalidate: 3600, // 1-hour ISR snapshot; SWR keeps the client live
        };
    } catch (e) {
        console.warn('ISR Build Failed:', e.message);
        return {
            props: {
                initialSeries: [],
                seriesIndex: [],
                initialSeriesMeta: { generatedAt, previewCount: 0, totalCount: 0, degraded: true, source: 'isr-error' },
            },
            revalidate: 3600,
        };
    }
}
