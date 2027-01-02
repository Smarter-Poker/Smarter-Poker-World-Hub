import { savedDiscovery } from '../../lib/poker-near-me/localDiscovery.mjs';
/**
 * NearMeNowFeed.jsx — Feature #10: "Near Me Now" Live Feed
 * Real-time scrolling feed combining live games, check-ins, tournament starts, and promotions.
 * v2.0 — Enhanced with CTA-rich empty states and skeleton loading
 */
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { haversineMiles, timeAgo, getZonedNow, resolveVenueTimeZone } from './pnm-utils';
import { PokerNearMeConsoleIcon, PokerNearMePanelShell } from './PokerNearMeConsole';

const FEED_REFRESH_MS = 60000; // 1 minute

const FEED_ICON_NAMES = {
    live_game: 'globe',
    checkin: 'location',
    tournament: 'calendar',
    promotion: 'saved',
};

const TYPE_COLORS = {
    live_game: { bg: 'rgba(56,189,248,0.1)', border: 'rgba(56,189,248,0.3)', text: '#7dd3fc', label: 'Live Game' },
    checkin: { bg: 'rgba(59,130,246,0.1)', border: 'rgba(59,130,246,0.3)', text: '#3b82f6', label: 'Check-In' },
    tournament: { bg: 'rgba(34,211,238,0.1)', border: 'rgba(34,211,238,0.3)', text: '#22d3ee', label: 'Tournament' },
    promotion: { bg: 'rgba(90,169,255,0.1)', border: 'rgba(90,169,255,0.3)', text: '#5aa9ff', label: 'Promotion' },
};

const RADIUS_OPTIONS = [10, 25, 50, 100, 150];

// How far ahead a tournament start counts as "upcoming" for this feed.
const TOURNAMENT_LOOKAHEAD_MIN = 6 * 60;

/**
 * Parse a daily-tournament start_time ("7:00 PM", "19:00", "11:00 AM") into
 * minutes since midnight. Returns null when unparseable.
 */
function parseStartMinutes(startTime) {
    const match = String(startTime || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (!match) return null;
    let hour = parseInt(match[1], 10);
    const minute = parseInt(match[2], 10);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
    const ampm = match[3];
    if (ampm) {
        const upper = ampm.toUpperCase();
        if (upper === 'PM' && hour !== 12) hour += 12;
        if (upper === 'AM' && hour === 12) hour = 0;
    }
    if (hour > 23 || minute > 59) return null;
    return hour * 60 + minute;
}


// The feed's identity: the venues it would show, nearest first. Venue ids are
// numeric or short slugs, so the joined string stays small even for a
// nationwide list, and it is equal across re-renders that only rebuilt the
// array.
export function nearMeFeedKey(venues, isWithinRadius, computeDistance) {
    return (venues || [])
        .filter(v => v && v.id != null && isWithinRadius(v))
        .map(v => ({ id: String(v.id), d: computeDistance(v) }))
        .sort((a, b) => (a.d === null ? Infinity : a.d) - (b.d === null ? Infinity : b.d))
        .map(entry => entry.id)
        .join(',');
}

// How far back a start still counts as "underway" for this feed.
const TOURNAMENT_UNDERWAY_MIN = 30;
// The daily-tournaments API accepts at most this many venue ids per request.
const MAX_FEED_VENUE_IDS = 300;

/**
 * The tournament request for this feed. It used to be
 * `/api/poker/daily-tournaments?limit=100`: the first 100 starts in the whole
 * country, sorted by start time, so by early afternoon every row was a
 * morning start and the "next 6 hours near you" filter had nothing left.
 * The server now does the scoping: the nearby rooms' ids (catalog venues
 * only, nearest first, sent sorted so equal sets share one cached URL) and a
 * start window read on each venue's own clock. With no GPS fix every room is
 * "nearby", so the ids are omitted and only the window applies.
 */
export function nearMeTournamentRequestPath(venues, isWithinRadius, computeDistance, hasUserFix) {
    const params = new URLSearchParams({
        starts_after_min: String(-TOURNAMENT_UNDERWAY_MIN),
        starts_before_min: String(TOURNAMENT_LOOKAHEAD_MIN),
        compact: '1',
    });
    if (hasUserFix) {
        const ids = (venues || [])
            .filter(v => v && /^\d+$/.test(String(v.id)) && isWithinRadius(v))
            .map(v => ({ id: Number(v.id), d: computeDistance(v) }))
            .sort((a, b) => (a.d === null ? Infinity : a.d) - (b.d === null ? Infinity : b.d))
            .slice(0, MAX_FEED_VENUE_IDS)
            .map(entry => entry.id)
            .sort((a, b) => a - b);
        // Nothing nearby is a real answer: ask for nothing rather than the nation.
        if (ids.length === 0) return null;
        params.set('venue_ids', ids.join(','));
    }
    return `/api/poker/daily-tournaments?${params.toString()}`;
}

// Skeleton placeholder for loading state
function FeedSkeleton({ count = 3 }) {
    return (
        <div className="nmf-feed-list">
            {Array.from({ length: count }).map((_, i) => (
                <div key={`skel-${i}`} className="nmf-item nmf-skeleton">
                    <div className="nmf-skel-icon" />
                    <div className="nmf-skel-content">
                        <div className="nmf-skel-line nmf-skel-title" />
                        <div className="nmf-skel-line nmf-skel-sub" />
                    </div>
                    <div className="nmf-skel-badge" />
                </div>
            ))}
        </div>
    );
}

export default function NearMeNowFeed({ searchRadius, onSearchRadiusChange, userLocation, venues = [], onRequestGPS, onSwitchTab, onNavigateVenue }) {
    const [feedItems, setFeedItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [localRadius, setRadius] = useState(50);
    const radius = searchRadius ?? localRadius;
    useEffect(() => { const scope = savedDiscovery(); if (scope) setRadius(scope.radius); }, []);
    const [filter, setFilter] = useState('all');
    const refreshRef = useRef(null);
    const abortRef = useRef(null);
    const isMounted = useRef(true);
    const [lastRefresh, setLastRefresh] = useState(null);
    const [feedError, setFeedError] = useState(null);

    useEffect(() => {
        isMounted.current = true;
        return () => {
            isMounted.current = false;
            if (abortRef.current) abortRef.current.abort();
        };
    }, []);

    // REQUEST FLOOD FIX (2026-11-28): the feed used to re-fetch whenever the
    // `venues` ARRAY or the `userLocation` OBJECT changed identity. The page
    // rebuilds both on every venue poll, live-data merge and GPS refresh, so a
    // single phone session re-ran all four sources (including 20 per-venue
    // check-in requests) many times a minute. The fetch is now keyed on what it
    // actually reads: the user's coordinates as numbers, the radius, and the
    // ids of the venues inside that radius (nearest first). A new array with
    // the same venues is the same key and costs nothing.
    const userLat = userLocation ? Number(userLocation.lat) : null;
    const userLng = userLocation ? Number(userLocation.lng) : null;
    const hasUserFix = Number.isFinite(userLat) && Number.isFinite(userLng);
    const venuesRef = useRef(venues);
    venuesRef.current = venues;

    const computeDistance = useCallback((venue) => {
        if (!hasUserFix || !venue.latitude || !venue.longitude) return null;
        return haversineMiles(userLat, userLng, parseFloat(venue.latitude), parseFloat(venue.longitude));
    }, [hasUserFix, userLat, userLng]);

    // Distance filter helper
    const isWithinRadius = useCallback((venue) => {
        const dist = computeDistance(venue);
        if (dist === null) return false;
        return dist <= radius;
    }, [computeDistance, radius]);

    const feedKey = useMemo(() => nearMeFeedKey(venues, isWithinRadius, computeDistance), [venues, isWithinRadius, computeDistance]);

    // Fetch all feed data
    const fetchFeed = useCallback(async () => {
        if (abortRef.current) abortRef.current.abort();
        const ac = new AbortController();
        abortRef.current = ac;
        const signal = ac.signal;
        const venues = venuesRef.current || [];
        // Each source fills its own list. The four sources are independent, so they
        // load concurrently (they used to run one after another, which held the
        // skeleton on screen for the sum of all four round trips). Every source keeps
        // its own parsing, filtering and failure handling; one failing never hides
        // the others.
        const failedSources = [];
        const attemptedSources = [];
        const loadLiveGames = async (items) => {
            attemptedSources.push('live_games');
            try {
                // Live games
                const liveRes = await fetch('/api/poker/live-games?active=true', { signal });
                if (!liveRes.ok) throw new Error(`Live games: HTTP ${liveRes.status}`);
                const liveData = await liveRes.json();
                // WIRING FIX: the active=true branch of /api/poker/live-games answers
                // { success, venues: { [venue_id]: [game, ...] } } — `games` is only returned
                // by the venue_id branch. Reading `liveData.games || liveData.data` was always
                // undefined, so the live_game feed type (the first filter chip) was always
                // empty. Read the grouped shape, keeping the flat keys as a fallback.
                // (`limit` was also dropped from the request: the handler hardcodes .limit(100).)
                const liveGames = Array.isArray(liveData.games)
                    ? liveData.games
                    : (Array.isArray(liveData.data)
                        ? liveData.data
                        : Object.values(liveData.venues || {}).flat());
                liveGames.forEach(g => {
                    if (!g) return;
                    const venue = venues.find(v => String(v.id) === String(g.venue_id));
                    if (venue && isWithinRadius(venue)) {
                        items.push({
                            type: 'live_game',
                            title: `${g.game_type || 'Cash Game'} ${g.stakes || ''}`.trim(),
                            subtitle: venue.name,
                            // SCHEMA FIX: `players` is not a live_games column (the table has
                            // table_count and wait_time), so this detail line was always empty.
                            detail: [
                                g.table_count ? `${g.table_count} table${Number(g.table_count) === 1 ? '' : 's'}` : null,
                                g.wait_time ? `${g.wait_time} waiting` : null,
                            ].filter(Boolean).join(' - '),
                            venue,
                            // `updated_at` is also absent from live_games — created_at is the real column.
                            time: g.created_at || new Date().toISOString(),
                            id: `live-${g.id || g.venue_id}`,
                        });
                    }
                });
            } catch (err) {
                if (err?.name !== 'AbortError') failedSources.push('live_games');
            }
        };
        const loadCheckins = async (items) => {
            try {
                // Recent check-ins at the nearest catalog venues (one batched request).
                const now = new Date();
                const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000).toISOString();
                // BUG FIX: this used to be `venues.filter(isWithinRadius).slice(0, 20)`.
                // isWithinRadius keeps every venue that has no lat/lng, and nothing sorted the
                // survivors, so the 20 sampled venues were whatever happened to sit first in
                // array order — the user's own local room was frequently never queried while
                // rooms 2,000 miles away filled the stream. Sort nearest-first (unknown last).
                // Only catalog venues carry check-ins (venue_checkins.venue_id is the
                // numeric poker_venues id); social pages, tour stops and home groups
                // use synthetic ids the API rejects.
                const nearbyVenues = venues
                    .filter(v => v && /^\d+$/.test(String(v.id)) && isWithinRadius(v))
                    .map(v => ({ v, d: computeDistance(v) }))
                    .sort((a, b) => (a.d === null ? Infinity : a.d) - (b.d === null ? Infinity : b.d))
                    .slice(0, 20)
                    .map(entry => entry.v);
            
                // REQUEST FLOOD FIX (2026-11-28): one batched request for every
                // nearby venue (it used to be one request PER venue, up to 20 per
                // load). The window start is floored to the minute so repeat loads
                // share one CDN-cacheable URL.
                if (nearbyVenues.length === 0) return;
                attemptedSources.push('checkins');
                const sinceParam = new Date(Math.floor(Date.parse(twoHoursAgo) / 60000) * 60000).toISOString();
                const ids = nearbyVenues.map(v => v.id).join(',');
                const res = await fetch(`/api/poker/checkins?venue_ids=${ids}&since=${encodeURIComponent(sinceParam)}`, { signal });
                if (!res.ok) throw new Error(`Check-ins: HTTP ${res.status}`);
                const data = await res.json();
                if (!isMounted.current || ac.signal.aborted) return;
                const byVenue = (data && data.venues) || {};
                nearbyVenues.forEach(v => {
                    const checkins = (byVenue[String(v.id)] && byVenue[String(v.id)].checkins) || [];
                    checkins.forEach(c => {
                        items.push({
                            type: 'checkin',
                            title: `${c.user_name || 'Someone'} checked in`,
                            subtitle: v.name,
                            detail: c.message || '',
                            venue: v,
                            time: c.created_at,
                            id: `checkin-${c.id}`,
                        });
                    });
                });
            } catch (err) {
                if (err?.name !== 'AbortError') failedSources.push('checkins');
            }
        };
        const loadTournaments = async (items) => {
            try {
                // Upcoming tournament starts.
                // GAP FIX: TYPE_COLORS/FEED_ICONS have always defined a 'tournament' type
                // with its own filter chip, but nothing ever fetched tournaments — selecting
                // the chip showed the empty state and the tournament click-through branch
                // below was dead code. The request is scoped server-side to the
                // nearby rooms and to starts in this feed's window (see
                // nearMeTournamentRequestPath); no arbitrary row cap.
                const tourneyPath = nearMeTournamentRequestPath(venues, isWithinRadius, computeDistance, hasUserFix);
                if (!tourneyPath) return;
                attemptedSources.push('tournaments');
                const tourneyRes = await fetch(tourneyPath, { signal });
                if (!tourneyRes.ok) throw new Error(`Daily tournaments: HTTP ${tourneyRes.status}`);
                const tourneyData = await tourneyRes.json();
                const nowDate = new Date();
                (tourneyData.tournaments || tourneyData.data || []).forEach(t => {
                    const venue = venues.find(v =>
                        String(v.id) === String(t.venue_id) ||
                        (t.venue_name && (v.name || '').toLowerCase() === String(t.venue_name).toLowerCase())
                    );
                    if (!venue || !isWithinRadius(venue)) return;
                    const startMinutes = parseStartMinutes(t.start_time);
                    if (startMinutes === null) return;
                    // BUG FIX: "now" used to be the BROWSER's clock (nowDate.getHours()), but
                    // start_time is the venue's posted LOCAL time. On a nationwide directory
                    // that is wrong by the whole timezone offset — an East-Coast user saw a
                    // 7:00 PM Las Vegas tournament as three hours past (and the minsAway < -30
                    // filter dropped it). Compare wall clocks inside the VENUE's zone.
                    const venueTz = resolveVenueTimeZone({
                        timezone: venue.timezone,
                        state: venue.state || t.venue_state || t.state,
                    });
                    const zoned = venueTz ? getZonedNow(venueTz, nowDate) : null;
                    // No usable zone means we cannot honestly say how far away the start is.
                    if (!zoned) return;
                    const nowMinutes = zoned.minutes;
                    const minsAway = startMinutes - nowMinutes;
                    // Only surface starts still ahead of us (or just underway) today.
                    if (minsAway < -TOURNAMENT_UNDERWAY_MIN || minsAway > TOURNAMENT_LOOKAHEAD_MIN) return;
                    const buyIn = Number(t.buy_in) || 0;
                    // Absolute instant of the start, derived from the venue-local offset
                    // (setHours would re-anchor it to the viewer's clock and undo the fix).
                    const startDate = new Date(nowDate.getTime() + minsAway * 60000);
                    const hoursAway = Math.floor(Math.abs(minsAway) / 60);
                    items.push({
                        type: 'tournament',
                        title: t.tournament_name || t.name || `${t.game_type || 'Tournament'}`,
                        subtitle: venue.name,
                        detail: [
                            minsAway <= 0 ? 'Underway' : `Starts ${t.start_time}`,
                            buyIn > 0 ? `$${buyIn.toLocaleString()} Buy-In` : null,
                            Number(t.guaranteed) > 0 ? `$${Number(t.guaranteed).toLocaleString()} GTD` : null,
                            t.structure_speed || null,
                        ].filter(Boolean).join(' - '),
                        venue,
                        time: startDate.toISOString(),
                        // timeAgo() would render a future start as "Just now"; show the wait instead.
                        timeLabel: minsAway <= 0
                            ? 'Now'
                            : (minsAway < 60 ? `in ${minsAway}m` : `in ${hoursAway}h ${minsAway % 60}m`),
                        // The feed sorts newest-first; anchor imminent starts near the top
                        // instead of letting a start 6 hours out outrank a 1-minute-old check-in.
                        sortTime: new Date(nowDate.getTime() - Math.max(minsAway, 0) * 60000).toISOString(),
                        id: `tournament-${t.id || `${t.venue_id}-${t.start_time}`}`,
                    });
                });
            } catch (err) {
                if (err?.name !== 'AbortError') failedSources.push('tournaments');
            }
        };
        const loadPromotions = async (items) => {
            attemptedSources.push('promotions');
            try {
                // Promotions
                const promoRes = await fetch('/api/poker/promotions?limit=30', { signal });
                // [NMF2 FIX] Was missing .ok check — a 500 response body would still be parsed
                // and then crash accessing .promotions on the error JSON object.
                if (!promoRes.ok) throw new Error(`Promotions: HTTP ${promoRes.status}`);
                const promoData = await promoRes.json();
                (promoData.promotions || promoData.data || []).forEach(p => {
                    // WIRING FIX: page_id is only a venue id when page_type === 'venue'.
                    // Matching it unconditionally misattributed a tour/series promotion to
                    // whichever venue happened to share that numeric id.
                    const venue = venues.find(v =>
                        (p.venue_id != null && String(v.id) === String(p.venue_id)) ||
                        (p.page_type === 'venue' && String(v.id) === String(p.page_id))
                    );
                    if (venue && isWithinRadius(venue)) {
                        items.push({
                            type: 'promotion',
                            // WIRING FIX: /api/poker/promotions emits { title, content, ... } —
                            // there is no `description` key, so every promotion rendered with an
                            // empty body, and activity-sourced rows (title hardcoded null) showed
                            // only the generic literal "Promotion".
                            title: p.title || p.page_name || 'Promotion',
                            subtitle: venue.name,
                            detail: p.content || p.description || '',
                            venue,
                            time: p.created_at || new Date().toISOString(),
                            id: `promo-${p.id}`,
                        });
                    }
                });
            } catch (err) {
                if (err?.name !== 'AbortError') failedSources.push('promotions');
            }
        };

        const sourceItems = [[], [], [], []];
        await Promise.allSettled([
            loadLiveGames(sourceItems[0]),
            loadCheckins(sourceItems[1]),
            loadTournaments(sourceItems[2]),
            loadPromotions(sourceItems[3]),
        ]);
        const items = sourceItems.flat();

        if (!isMounted.current || ac.signal.aborted) return;
        // Sort by time descending
        items.sort((a, b) => new Date(b.sortTime || b.time) - new Date(a.sortTime || a.time));
        const allFailed = attemptedSources.length > 0 && failedSources.length >= attemptedSources.length;
        setFeedError(
            allFailed
                ? 'Live Activity Sources Are Temporarily Unavailable. Retry To Reload.'
                : failedSources.length > 0
                    ? `Some Live Sources Could Not Load (${failedSources.length} Of ${attemptedSources.length}).`
                    : null
        );
        setFeedItems(items);
        setLoading(false);
        if (!allFailed) {
            setLastRefresh(new Date());
        }
    // feedKey stands in for `venues`: the fetch reads the latest list through
    // venuesRef and re-runs only when the nearby venue set really changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [feedKey, isWithinRadius, computeDistance, hasUserFix]);

    useEffect(() => {
        fetchFeed();
        // Disabled auto-refresh per user request!
        // refreshRef.current = setInterval(fetchFeed, FEED_REFRESH_MS);
        return () => { if (refreshRef.current) clearInterval(refreshRef.current); };
    }, [fetchFeed]);

    const filteredItems = filter === 'all' ? feedItems : feedItems.filter(f => f.type === filter);

    return (
        <PokerNearMePanelShell
            as="section"
            className="near-me-feed pnm-console-tool"
            bodyClassName="pnm-console-tool__body"
            aria-labelledby="pnm-near-me-feed-title"
        >
            <div className="nmf-header">
                <div className="nmf-icon">
                    <PokerNearMeConsoleIcon name="location" className="pnm-console-tool__header-icon" />
                </div>
                <h2 id="pnm-near-me-feed-title">Near Me Now</h2>
                {lastRefresh && (
                    <span className="nmf-refresh-time">Updated {timeAgo(lastRefresh.toISOString())}</span>
                )}
            </div>

            {/* Radius filter */}
            <div className="nmf-controls">
                <div className="nmf-radius">
                    <span className="nmf-ctrl-label">Radius:</span>
                    {RADIUS_OPTIONS.map(r => (
                        <button type="button" key={r} className={'nmf-chip' + (radius === r ? ' active' : '')} aria-pressed={radius === r} onClick={() => searchRadius ? onSearchRadiusChange(r) : setRadius(r)}>{r} Mi</button>
                    ))}
                </div>
                <div className="nmf-type-filter">
                    <button type="button" className={'nmf-chip' + (filter === 'all' ? ' active' : '')} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
                    {Object.entries(TYPE_COLORS || {}).map(([key, val]) => (
                        <button type="button" key={key} className={`nmf-chip nmf-chip--${key}${filter === key ? ' active' : ''}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                            {val.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* Feed */}
            {loading && <FeedSkeleton count={4} />}

            {!loading && feedError && (
                <div role="alert" data-testid="nmf-feed-error" className="nmf-feed-error">
                    <span>{feedError}</span>
                    <button
                        type="button"
                        className="nmf-chip nmf-retry-btn"
                        onClick={() => { setLoading(true); fetchFeed(); }}
                    >
                        Retry Feed
                    </button>
                </div>
            )}

            {!loading && filteredItems.length === 0 && !feedError && (
                <div className="nmf-empty">
                    <div className="nmf-empty-icon">
                        <PokerNearMeConsoleIcon name="location" className="pnm-console-tool__state-icon" />
                    </div>
                    <p className="nmf-empty-title">{hasUserFix ? 'No Activity Nearby Right Now' : 'Choose An Area To See What Is On'}</p>
                    <p className="nmf-empty-hint">{hasUserFix ? 'Try Increasing Your Radius Or Check Back Soon' : 'Nothing Can Be Near You Until We Know Where To Look'}</p>
                    
                    {/* CTA Buttons */}
                    <div className="nmf-empty-ctas">
                        {!userLocation && onRequestGPS && (
                            <button type="button" className="nmf-cta-btn nmf-cta-gps" onClick={onRequestGPS}>
                                <PokerNearMeConsoleIcon name="location" />
                                Choose Search Area
                            </button>
                        )}
                        {onSwitchTab && (
                            <button type="button" className="nmf-cta-btn nmf-cta-live" onClick={() => onSwitchTab('live')}>
                                <PokerNearMeConsoleIcon name="globe" />
                                View Live Games
                            </button>
                        )}
                        {onSwitchTab && (
                            <button type="button" className="nmf-cta-btn nmf-cta-map" onClick={() => onSwitchTab('map')}>
                                <PokerNearMeConsoleIcon name="location" />
                                Browse Map
                            </button>
                        )}
                    </div>
                </div>
            )}

            {!loading && filteredItems.length > 0 && (
                <div className="nmf-feed-list">
                    {filteredItems.map((item, i) => {
                        const typeKey = TYPE_COLORS[item.type] ? item.type : 'live_game';
                        const typeStyle = TYPE_COLORS[typeKey];
                        // A11Y FIX: these rows were click-only divs — no role, no tabIndex, no key
                        // handler and no accessible name — so the entire feed was unreachable
                        // without a pointer. Matches PeakActivityHeatmap / SeasonalCalendar.
                        const activateItem = () => {
                            if (item.venue?.id && onNavigateVenue) {
                                onNavigateVenue(item.venue.id);
                            } else if (item.type === 'tournament' && onSwitchTab) {
                                onSwitchTab('daily');
                            } else if (onSwitchTab) {
                                onSwitchTab('live');
                            }
                        };
                        return (
                            <div key={item.id || i} className={`nmf-item nmf-item--${typeKey}`}
                                role="button"
                                tabIndex={0}
                                aria-label={[item.title, item.subtitle].filter(Boolean).join(' at ')}
                                onClick={activateItem}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                                        e.preventDefault();
                                        activateItem();
                                    }
                                }}>
                                <div className="nmf-item-icon">
                                    <PokerNearMeConsoleIcon name={FEED_ICON_NAMES[typeKey]} />
                                </div>
                                <div className="nmf-item-content">
                                    <div className="nmf-item-top">
                                        <span className="nmf-item-title">{item.title}</span>
                                        <span className="nmf-item-time">{item.timeLabel || timeAgo(item.time)}</span>
                                    </div>
                                    <div className="nmf-item-subtitle">
                                        {item.subtitle}
                                        {item.venue && (() => {
                                            const d = computeDistance(item.venue);
                                            return d !== null ? (
                                                <span className="nmf-item-distance">
                                                    {d < 1 ? '<1' : Math.round(d)} Mi
                                                </span>
                                            ) : null;
                                        })()}
                                    </div>
                                    {item.detail && <div className="nmf-item-detail">{item.detail}</div>}
                                </div>
                                <span className="nmf-item-type">
                                    {typeStyle.label}
                                </span>
                            </div>
                        );
                    })}
                </div>
            )}

        </PokerNearMePanelShell>
    );
}
