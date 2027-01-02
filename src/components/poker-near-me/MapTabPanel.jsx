/**
 * MapTabPanel — Full Map view with compact, reachable map filters.
 */
import React from 'react';
import { getVenueOpenStatus } from '../../lib/poker-near-me/openNow.mjs';
import { extractVenueAmenities } from '../../lib/poker-near-me/tournamentValue.mjs';
import { playingToday, scheduleRows } from '../../lib/poker-near-me/lobbyGames.mjs';
import { coarsePoint } from '../../lib/home-games/savedSearchMatch.mjs';
import dynamic from 'next/dynamic';
import { PokerNearMeConsoleIcon } from './PokerNearMeConsole';

const VenueMap = dynamic(() => import('./VenueMap'), { ssr: false });
import { MapErrorBoundary } from './VenueMap';

// Helper: identify tour stops — these are MTT venues, NOT cash game venues
const isTour = (v) => v.venue_type === 'tour_stop' || v.venue_type === 'poker_tour';
// This is a temporary viewport, separate from persistent filter chips. A
// symbol keeps coordinates out of the shared localStorage filter record.
const AREA = Symbol('selectedViewport');
const MAP_FILTER_OPTIONS = [
    ['gamesNow', 'Games Going Now'],
    ['cashGames', 'Cash Games'],
    ['tournaments', 'Tournaments'],
    ['enterToday', 'Can Still Enter Today'],
    ['openNow', 'Open Now'],
    ['is24Hours', 'Open 24 Hours'],
    ['plo', 'PLO / Omaha'],
    ['lowStakes', 'Low Stakes'],
    ['age18', '18+ Poker'],
];

const isOpen24Hours = venue => getVenueOpenStatus(venue).is24Hours;
const isOpenNow = venue => {
    const state = getVenueOpenStatus(venue).state;
    return state === 'open' || state === 'open_24h' || state === 'closing_soon';
};
const spreadsPlo = venue => Array.isArray(venue?.games_offered)
    && venue.games_offered.some(g => /\b(?:plo|plo8|omaha|big\s*o)\b/i.test(String(g)));
const isAge18Venue = venue => extractVenueAmenities(venue).some(a => a.id === 'age_18');

export default function MapTabPanel({
    allVenuesForMap,
    mapFilters,
    setMapFilters,
    filters,
    setFilters,
    userLocation,
    mapCenter,
    onMapVenueClick,
    manual, requestGpsLocation,
    setIframeModal,
    openVenueModal,
}) {
    const [daylight, setDaylight] = React.useState(false);
    React.useEffect(() => {
        try { setDaylight(window.localStorage.getItem('pnm-map-tone') === 'day'); } catch { /* Optional */ }
    }, []);
    function changeTone(value) {
        setDaylight(value);
        try { window.localStorage.setItem('pnm-map-tone',value ? 'day' : 'night'); } catch { /* Session only */ }
    }
    const scope = [userLocation?.lat, userLocation?.lng, filters.radius].join('/');
    const boundsFilter = mapFilters?.[AREA]?.scope === scope ? mapFilters[AREA].bounds : null;
    const setBoundsFilter = (bounds) => {
        if (typeof setMapFilters === 'function') {
            setMapFilters((prev) => ({ ...prev, mapBounds: null, [AREA]: bounds ? {scope, bounds} : null }));
        }
    };
    // Rooms with a tournament a player can still enter today, by the lobby's own rule. Read
    // once the filter is on; a failed read says so and hides no room.
    const [todayRooms, setTodayRooms] = React.useState(null);
    const wantsToday = Boolean(mapFilters.enterToday);
    React.useEffect(() => {
        if (!wantsToday) { setTodayRooms(null); return undefined; }
        let here = true;
        const day = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
        fetch(`/api/poker/daily-tournaments?exact_date=${day}&limit=999&compact=1`)
            .then((answer) => { if (!answer.ok) throw new Error('schedule'); return answer.json(); })
            .then((body) => { if (here) setTodayRooms(new Set(playingToday(scheduleRows(body), '').map(({ row }) => String(row.venue_id)))); })
            .catch(() => { if (here) setTodayRooms('failed'); });
        return () => { here = false; };
    }, [wantsToday]);
    // Public poker nights with a street address: the fifty closest to the player. A private
    // host has no address, so none can ever be a pin.
    const [nights, setNights] = React.useState([]);
    const from = coarsePoint(userLocation);
    const near = from ? new URLSearchParams({ lat: String(from.lat), lng: String(from.lng), radius: String(Math.min(500, Math.max(1, Number(filters.radius) || 50))), bars: '1', limit: '50' }).toString() : '';
    React.useEffect(() => {
        setNights([]);
        if (!near) return undefined;
        const controller = new AbortController();
        fetch('/api/public/home-games/imported?' + near, { signal: controller.signal })
            .then((answer) => (answer.ok ? answer.json() : null))
            .then((body) => setNights((body?.listings || []).filter((row) => row.contact?.address && Number.isFinite(row.contact.lat)).map((row) => ({
                id: 'night-' + row.id, name: [row.title, row.when].filter(Boolean).join(', '), city: row.city, state: row.state, venue_type: 'bar_game',
                latitude: row.contact.lat, longitude: row.contact.lng, address: row.contact.address, phone: row.contact.phone,
                detailUrl: '/hub/home-games/imported/' + row.id,
            }))))
            .catch(() => { /* The rooms stand without them. */ });
        return () => controller.abort();
    }, [near]);
    // Apply map-specific filter chips:
    // Tours are MTTs — they survive cash-game chip filter, but NOT cash/stakes-only map chips.
    // PERF: memoized — an unmemoized chain handed VenueMap a fresh array identity on every
    // render, which tore down and rebuilt every marker (and slammed shut any open popup).
    const filteredVenues = React.useMemo(() => {
        let list = Array.isArray(allVenuesForMap) ? allVenuesForMap : [];
        if (nights.length) list = [...list, ...nights];
        if (boundsFilter) {
            list = list.filter((v) => {
                const lat = Number(v?.latitude ?? v?.lat);
                const lng = Number(v?.longitude ?? v?.lng);
                if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
                return (
                    lat >= boundsFilter.south &&
                    lat <= boundsFilter.north &&
                    lng >= boundsFilter.west &&
                    lng <= boundsFilter.east
                );
            });
        }
        if (mapFilters.cashGames) {
            // Cash games chip: exclude tour stops (they have no cash tables).
            // `games_offered` is the cash signal used everywhere else in the app (see the
            // gameType === 'cash' branch of useTourMapStops.js); `stakes_cash` is optional
            // enrichment and is left undefined for many rooms and social pages, so keying
            // the chip off it would silently hide venues that do spread cash.
            list = list.filter(v => !isTour(v) && (v.games_offered && v.games_offered.length > 0));
        }
        if (mapFilters.tournaments) {
            // Tournaments chip: tour stops ARE tournaments — include them
            list = list.filter(v => isTour(v) || v.has_tournaments);
        }
        if (mapFilters.enterToday && todayRooms instanceof Set) {
            list = list.filter(v => todayRooms.has(String(v.id)));
        }
        if (mapFilters.openNow) {
            list = list.filter(v => !isTour(v) && isOpenNow(v));
        }
        if (mapFilters.is24Hours) {
            // Charity rooms and home games never run 24/7 (mirrors NEVER_24_7_TYPES in pnm-utils)
            list = list.filter(v => !isTour(v) && !['charity', 'home_game', 'bar_game'].includes(v.venue_type) && isOpen24Hours(v));
        }
        if (mapFilters.plo) {
            list = list.filter(v => !isTour(v) && spreadsPlo(v));
        }
        if (mapFilters.lowStakes) {
            // Low stakes chip: tours have no stakes — exclude them
            list = list.filter(v => !isTour(v) && (Array.isArray(v.stakes_cash) && v.stakes_cash.some(s => {
                const match = String(s).match(/\$?(\d+)/);
                return match && parseInt(match[1], 10) <= 2;
            })));
        }
        if (mapFilters.age18) {
            list = list.filter(v => !isTour(v) && isAge18Venue(v));
        }
        if (mapFilters.gamesNow) {
            // Reported or estimated: the card says which.
            list = list.filter(v => !isTour(v) && Number(v.live_data?.tables_running) > 0);
        }
        return list;
    }, [allVenuesForMap, nights, mapFilters, boundsFilter, todayRooms]);

    // (Sidebar filters are now applied upstream in poker-near-me.js to keep feeds in sync)

    const toggleMapFilter = (key) => {
        setMapFilters(prev => ({ ...prev, [key]: !prev[key] }));
    };
    const activeMapFilterCount = MAP_FILTER_OPTIONS.filter(([key]) => mapFilters[key]).length + (boundsFilter ? 1 : 0);
    const resetMapFilters = () => {
        setMapFilters({
            ...Object.fromEntries(MAP_FILTER_OPTIONS.map(([key]) => [key, false])),
            mapBounds: null,
        });
    };

    return (
        <div className="map-desktop-layout">
            {/* Full-width map; saved predicates always have reachable controls. */}
            <div className="map-main-section">
                <details className="pnm-map-filter-disclosure">
                    <summary>Map Filters{activeMapFilterCount > 0 ? ` · ${activeMapFilterCount} Active` : ''}</summary>
                    <div className="pnm-map-filter-options" role="group" aria-label="Map Filters">
                        {MAP_FILTER_OPTIONS.map(([key, label]) => (
                            <button type="button" key={key} aria-pressed={Boolean(mapFilters[key])} onClick={() => toggleMapFilter(key)}>
                                {label}
                            </button>
                        ))}
                        <button type="button" onClick={resetMapFilters} disabled={activeMapFilterCount === 0}>Reset Map Filters</button>
                    </div>
                    {todayRooms === 'failed' && <p role="status">Today’s Schedule Did Not Load. Showing Every Room.</p>}
                    <div className="pnm-map-filter-options" role="group" aria-label="Map Appearance">
                        <button type="button" aria-pressed={!daylight} onClick={()=>changeTone(false)}>Night Map</button>
                        <button type="button" aria-pressed={daylight} onClick={()=>changeTone(true)}>Day Map</button>
                    </div>
                </details>
                <div className="map-tab-container" style={{ position: 'relative' }}>
                    <MapErrorBoundary>
                        <VenueMap
                            key="map-tab-main"
                            daylight={daylight}
                            rememberView
                            usOnly
                            venues={filteredVenues}
                            userLocation={userLocation}
                            centerLocation={mapCenter}
                            fullHeight
                            onVenueClick={onMapVenueClick}
                            onSearchBounds={setBoundsFilter}
                            onChooseArea={requestGpsLocation}
                            radiusMiles={userLocation ? filters.radius : null}
                            mapEyebrow={userLocation ? 'Within ' + filters.radius + ' mi' : 'Every Poker Room'}
                            mapTitle="Poker Room Map"
                            mapDetail={boundsFilter
                                ? `${filteredVenues.length} listings in selected map area`
                                : `${filteredVenues.length} matching listings · drag to explore`}
                            mapControls={(
                                <>
                                    {boundsFilter && (
                                        <button
                                            type="button"
                                            className="pnm-map-recenter-control"
                                            onClick={() => setBoundsFilter(null)}
                                            aria-label="Clear map area filter"
                                        >
                                            Clear Area
                                        </button>
                                    )}
                                    <label className="pnm-map-radius-control">
                                        <span>Radius</span>
                                        <select
                                            aria-label="Map search radius"
                                            value={Math.min(Number(filters.radius) || 100, 150)}
                                            onChange={e => setFilters(p => ({ ...p, radius: Math.min(Number(e.target.value) || 100, 150) }))}
                                        >
                                            <option value={10}>10 Mi</option>
                                            <option value={25}>25 Mi</option>
                                            <option value={50}>50 Mi</option>
                                            <option value={100}>100 Mi</option>
                                            <option value={150}>150 Mi</option>
                                        </select>
                                    </label>
                                    {requestGpsLocation && (
                                        <button type="button" className="pnm-map-recenter-control" onClick={requestGpsLocation} aria-label={manual ? "Enter ZIP Or drop a pin" : userLocation ? 'Recenter map on my location' : 'Use my location'}>
                                            <PokerNearMeConsoleIcon name="location" />
                                        </button>
                                    )}
                                    <a className="pnm-map-recenter-control" href="/hub/poker-near-me/venues" aria-label="Browse venues without the map">
                                        <PokerNearMeConsoleIcon name="menu" />
                                    </a>
                                </>
                            )}
                            onOpenIframeModal={openVenueModal || (setIframeModal ? (url, title) => setIframeModal({ isOpen: true, url, title }) : undefined)}
                        />
                    </MapErrorBoundary>
                </div>
            </div>
        </div>
    );
}
