/**
 * TournamentAlerts.jsx — Feature #6: Tournament Alerts Engine
 * Custom notification preferences for tournament matching.
 */
import { trackPnmAttribution } from '../../lib/poker-near-me/attribution';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { getRegistration, enablePush as enrollDevice } from '../../lib/push-client';
import { savedAreas } from '../../lib/poker-near-me/manualOrigin.mjs';
import { alertDates, loadAlertSchedule } from '../../lib/poker-near-me/alertSchedule.mjs';
import { alertGameMatches, calendarLinkForMatch, upcomingAlertMatches } from '../../lib/poker-near-me/alertWindow.mjs';
import { milesFrom } from '../../lib/poker-near-me/localDiscovery.mjs';
import { showTournamentMatch, withinAlertRadius } from '../../lib/poker-near-me/showTournamentMatch.mjs';
import { rememberAlerts } from '../../lib/poker-near-me/alertPrompt.mjs';
import { weekdayOfIsoDate } from '../../lib/poker-near-me/pnmToday.mjs';
import { getAccessToken, getFreshAccessToken } from '../../lib/authUtils';
import { buildWebcalFeedUrl } from '../../lib/poker-near-me/tournamentValue.mjs';
import { PokerNearMeConsoleIcon, PokerNearMePanelShell } from './PokerNearMeConsole';
import { TOURNAMENT_ALERTS_SAVE, pacedTimeout } from '../../lib/requestPace/pacedRouteBudget.mjs';

const GAME_TYPES = ['NLH', 'PLO', 'Mixed', 'Omaha Hi-Lo', 'Stud'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CADENCE = {
    earliest: ['Earliest Eligible', 'Next 24 Hours · First Eligible Match · At Most Once Per 24 Hours'],
    daily: ['Daily', 'Biggest Guarantee In The Next 24 Hours · From 8 AM · At Most Once Per 24 Hours'],
    weekly: ['Weekly', 'Biggest Guarantee In The Next 7 Days · From 8 AM · At Most Once Per 7 Days'],
};
const STORAGE_KEY = 'poker-tournament-alert-prefs';
const SYNC_DEBOUNCE_MS = 400;
const EMPTY_LIST = Object.freeze([]);
// Format the published venue date without shifting it into the device zone.
const MATCH_DAY = new Intl.DateTimeFormat('en-US', {weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});

function storageKey(account) {
    return account ? STORAGE_KEY + ':' + account : STORAGE_KEY;
}

function loadPrefs(account) {
    try {
        const raw = localStorage.getItem(storageKey(account));
        return raw ? JSON.parse(raw) : null;
    } catch { return null; }
}

function writePrefsLocal(prefs, account) {
    try {
        localStorage.setItem(storageKey(account), JSON.stringify(prefs));
    } catch { /* ignore */ }
}

// Associate only filter choices with a named bookmark on this device. Never
// persist coordinates, subscription status or a pause in an area preset.
function areaPreset(account, point, prefs) {
    if (!account || !point) return null;
    try {
        const areas = savedAreas(localStorage, account);
        const area = areas.find(a => a.lat === point.lat && a.lng === point.lng);
        if (!area) return null;
        const key = storageKey(account) + ':area-filters';
        const existing = JSON.parse(localStorage.getItem(key) || '[]');
        const records = Array.isArray(existing) ? existing.filter(x => areas.some(a => a.name === x?.name)) : [];
        if (prefs) {
            const {gameTypes, days, minBuyin, maxBuyin, frequency} = prefs;
            const item = {name:area.name, gameTypes, days, minBuyin, maxBuyin, frequency};
            localStorage.setItem(key, JSON.stringify([item,...records.filter(x => x.name !== area.name)].slice(0,12)));
        }
        const found = records.find(x => x.name === area.name);
        if (!found || !Object.hasOwn(CADENCE,found.frequency)
            || !Array.isArray(found.days) || !found.days.every(day => DAYS.includes(day))
            || !Array.isArray(found.gameTypes) || !found.gameTypes.every(game => GAME_TYPES.includes(game))
            || ![found.minBuyin,found.maxBuyin].every(v => v === '' || (Number.isSafeInteger(v) && v >= 0))) return null;
        const {gameTypes, days, minBuyin, maxBuyin, frequency} = found;
        return {name:area.name, filters:{gameTypes, days, minBuyin, maxBuyin, frequency}};
    } catch { return null; }
}

async function syncPrefsToServer(prefs, authToken, account, action) {
    const token = await getFreshAccessToken() || authToken;
    if (!token) throw new Error('Sign In To Save Automatic Alerts.');
    const response = await fetch('/api/poker/tournament-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(action?.delivery_action ? {account,...action} : {
            game_types: prefs.gameTypes,
            min_buyin: prefs.minBuyin === '' ? null : prefs.minBuyin,
            max_buyin: prefs.maxBuyin === '' ? null : prefs.maxBuyin,
            distance_mi: prefs.distanceMi,
            days: prefs.days,
            push_enabled: !!prefs.pushEnabled,
            enabled: !!prefs.enabled,
            account, ...action,
        }),
    });
    const json = await response.json();
    if (!response.ok || !json.synced || !json.prefs) throw new Error(json.error || 'Could Not Save Alerts. Please Retry.');
    return json.prefs;
}

function MatchCalendarLinks({ event }) {
    const href = calendarLinkForMatch(event);
    if (!href) return null;
    return (
        <span className="ta-match-links">
            <a href={href} className="ta-chip small">Calendar (ICS)</a>
            <a href={buildWebcalFeedUrl(href)} className="ta-chip small">Subscribe Live</a>
        </span>
    );
}

function matchesTournament(prefs, tournament, userLocation, venueCoords) {
    if (!prefs?.enabled || !alertGameMatches(prefs.gameTypes,tournament.game_type)) return false;
    // Automatic digests accept exact room IDs or names. A preview must not
    // include a nearby room that the saved venue restriction excludes.
    if (prefs.venues?.length) {
        if (!Array.isArray(prefs.venues)) return false;
        const name = String(venueCoords.get(String(tournament.venue_id))?.name || tournament.venue_name || '').trim().toLowerCase();
        if (!prefs.venues.some(value => {
            const key = String(value ?? '').trim().toLowerCase();
            return key && (key === String(tournament.venue_id) || key === name);
        })) return false;
    }
    // Buy-in range
    const buyIn = tournament.buy_in ?? tournament.buyin;
    if ((prefs.minBuyin !== '' || prefs.maxBuyin !== '') && (buyIn == null || !String(buyIn).trim() || !Number.isFinite(Number(buyIn)))) return false;
    if (prefs.minBuyin !== '' && Number(buyIn) < Number(prefs.minBuyin)) return false;
    if (prefs.maxBuyin !== '' && Number(buyIn) > Number(prefs.maxBuyin)) return false;
    // A dated Daily listing only qualifies on the weekday it actually starts.
    if (prefs.days?.length && !prefs.days.includes(weekdayOfIsoDate(tournament.event_date)?.slice(0,3))) return false;
    return withinAlertRadius(userLocation, tournament, venueCoords, prefs.distanceMi);
}

// The alerts players ask for most, each one tap. The rest of the setup stays as it was.
export const QUICK_ALERTS = [
    ['Under $200 Near Me', { gameTypes: [], minBuyin: '', maxBuyin: 200, days: [], frequency: 'earliest' }],
    ['PLO Near Me', { gameTypes: ['PLO'], minBuyin: '', maxBuyin: '', days: [], frequency: 'earliest' }],
    ['Weekends Near Me', { gameTypes: [], minBuyin: '', maxBuyin: '', days: ['Fri', 'Sat', 'Sun'], frequency: 'earliest' }],
    ['The Week Ahead, Once A Week', { gameTypes: [], minBuyin: '', maxBuyin: '', days: [], frequency: 'weekly' }],
];

const DEFAULT_ALERT_PREFS = {
    enabled: false,
    gameTypes: [],
    minBuyin: '',
    maxBuyin: '',
    distanceMi: 50,
    days: [],
    pushEnabled: false,
    frequency: 'earliest',
};

const DELIVERY_LABELS = {
    sent:'Push Sent', processing:'Sending', pending:'Queued',
    failed:'Push Failed', skipped:'Push Skipped', unknown:'Push Status Unavailable',
};

function filtersFromDigest(row) {
    return {
        gameTypes: row.preferred_formats || [], days: row.days || [],
        minBuyin: row.min_buyin ?? '', maxBuyin: row.max_buyin ?? '',
        frequency: Object.hasOwn(CADENCE,row.digest_frequency) ? row.digest_frequency : 'earliest',
    };
}

function describeFilters(prefs) {
    return [
        CADENCE[prefs.frequency]?.[0],
        prefs.gameTypes?.join(', ') || 'Any Game',
        prefs.days?.join(', ') || 'Any Day',
        prefs.minBuyin === '' ? null : 'Min $' + prefs.minBuyin,
        prefs.maxBuyin === '' ? null : 'Max $' + prefs.maxBuyin,
    ].filter(Boolean).join(' · ');
}

function formatNoticeTime(value) {
    if (!value || !Number.isFinite(Date.parse(value))) return 'Time Unavailable';
    return new Date(value).toLocaleString(undefined, {
        month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit', timeZoneName:'short',
    });
}

function DigestHistory({ account, authToken, active, digest }) {
    const [history, setHistory] = useState(null);
    const [request, setRequest] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        const load = async () => {
            const token = await getFreshAccessToken() || authToken;
            if (signal.aborted) return;
            if (!token) throw new Error();
            const response = await fetch('/api/poker/tournament-alerts?history=true', {
                headers:{Authorization:'Bearer ' + token}, cache:'no-store', signal,
            });
            if (!response.ok) throw new Error();
            const json = await response.json();
            if (String(json.account) !== String(account) || !Array.isArray(json.items)) throw new Error();
            if (!signal.aborted) setHistory(json);
        };
        setHistory(null);
        load().catch(() => { if (!signal.aborted) setHistory({error:true}); });
        return () => controller.abort();
    }, [account, authToken, request]);
    const weekly = digest?.digest_frequency === 'weekly';
    const earliest = Math.max(Date.parse(digest?.snoozed_until) || 0, Date.parse(history?.weeklyUntil) || 0,
        (Date.parse(history?.items?.[0]?.created) || 0) + (weekly ? 168 : 24) * 3600000);
    if (!history) return <p role="status" className="ta-empty">Checking Recent Alerts…</p>;
    return (
        <div className="ta-match-list">
            {history.error ? <p className="ta-empty" role="alert">Could Not Load Alert History.</p> : <>
                {active && <p className="ta-no-matches__hint">
                    {history.registered == null ? 'Device Registration Unavailable.'
                        : history.registered ? 'Push Registered On Your Account.'
                            : 'No Active Push Device. Check Notification Settings.'}
                    {' '}Up To One Digest Every {weekly ? '7 Days' : '24 Hours'} When Tournaments Qualify. Quiet Hours Apply.
                </p>}
                {active && !digest?.digest_paused && earliest > Date.now() && <p className="ta-empty">
                    Next Eligible Check After {formatNoticeTime(new Date(earliest).toISOString())}
                </p>}
                {!history.items.length && <p className="ta-empty">No Recent Tournament Alerts.</p>}
                {history.items.map(item => (
                    <div key={item.digest} className="ta-match-card">
                        <div className="ta-match-header">
                            <strong className="ta-match-name">
                                {item.total ? item.total + (item.total === 1 ? ' Tournament' : ' Tournaments') : 'Daily Digest'}
                                {' · '}{item.digest.slice(0,6).toUpperCase()}
                            </strong>
                        </div>
                        {item.frequency === 'weekly' && <div className="ta-match-details">Weekly Digest · 7 Days</div>}
                        {item.message && <div className="ta-match-details">{item.message}</div>}
                        <div className="ta-match-details">{DELIVERY_LABELS[item.status] || DELIVERY_LABELS.unknown}</div>
                        <div className="ta-match-details">{item.sent ? 'Sent' : 'Created'} · {formatNoticeTime(item.sent || item.created)}</div>
                        {['failed','skipped'].includes(item.status) && <a className="pnm-console-cta" href="/hub/settings/notifications">
                            Check Devices And Quiet Hours
                        </a>}
                        {item.venue && <a className="pnm-console-cta" href={`/hub/venues/${item.venue}?pnm_digest=${item.digest}`}>
                            View Featured Venue
                        </a>}
                    </div>
                ))}
                {history.items.length > 0 && <p className="ta-no-matches__hint">Past Alerts Use The Search Area At Send Time. Push Sent Does Not Confirm Display On A Device.</p>}
            </>}
            <button type="button" className="ta-setup-toggle" onClick={() => setRequest(n => n + 1)}>
                <PokerNearMeConsoleIcon name="alert" /> Refresh History
            </button>
        </div>
    );
}

function matchDistance(point, tournament, venues) {
    const room = venues.get(String(tournament.venue_id ?? '')) ?? {
        lat:tournament.latitude ?? tournament.venue_lat ?? tournament.lat,
        lng:tournament.longitude ?? tournament.venue_lng ?? tournament.lng,
    };
    const miles = milesFrom(point, room);
    if (!Number.isFinite(miles)) return null;
    return <strong>{miles < 0.1 ? 'Under 0.1' : miles.toFixed(1)} Mi · </strong>;
}

export default function TournamentAlerts(props) {
    return <AccountAlerts key={props.userId || 'guest'} {...props} />;
}

function AccountAlerts({ searchRadius, onSearchRadiusChange, userId, authToken, userLocation = null, venues = EMPTY_LIST, requireOnline }) {
    // Initialize identically on server and client to avoid SSR hydration mismatches,
    // then load saved device preferences and sync from the server after mount.
    const [prefs, setPrefs] = useState(DEFAULT_ALERT_PREFS);
    const [digest, setDigest] = useState(null);
    const [loaded, setLoaded] = useState(false);
    const [refresh, setRefresh] = useState(0);
    const version = useRef(null);
    const recentArea = useRef(null);
    const inFlight = useRef(null);
    const account = userId || null;
    useEffect(() => {
        let cancelled = false;
        const local = { ...DEFAULT_ALERT_PREFS, ...loadPrefs(account) };
        if (!account || !Object.hasOwn(CADENCE,local.frequency)) local.frequency = 'earliest';
        local.venues = [];
        const token = authToken || getAccessToken();
        setDigest(null);
        setLoaded(false);
        version.current = null;
        recentArea.current = null;
        lastSyncedRef.current = null;
        setNotificationError('');
        const restore = (next) => {
            lastSyncedRef.current = JSON.stringify(next);
            setPrefs(next);
            setLoaded(true);
        };
        if (!account) {
            restore(local);
            return;
        }
        getFreshAccessToken().then(fresh => fetch('/api/poker/tournament-alerts', {
            headers: { Authorization: `Bearer ${fresh || token || ''}` }
        }))
            .then(r => {
                if (!r.ok) throw new Error();
                return r.json();
            })
            .then(json => {
                if (cancelled) return;
                // A location update can commit while this preference read is in flight.
                const fetched = json?.prefs || json?.preferences;
                if (fetched && String(fetched.user_id) !== String(account)) throw new Error();
                const sp = recentArea.current && (!fetched || Date.parse(recentArea.current.updated_at) > Date.parse(fetched.updated_at))
                    ? recentArea.current : fetched;
                if (!sp) return restore(local);
                version.current = sp.updated_at;
                const active = sp.enabled === true && sp.notify_via_push === true;
                setDigest(active ? sp : null);
                restore({
                    ...local,
                    enabled: active || local.enabled,
                    ...filtersFromDigest(sp),
                    venues: sp.venues_filter || [],
                    pushEnabled: !active && local.pushEnabled,
                    distanceMi: sp.distance_mi ?? local.distanceMi,
                    days: active ? (sp.days || []) : local.days,
                });
            })
            .catch(() => { if (!cancelled) setNotificationError('Could Not Load Saved Alerts. Reload To Retry.'); });
        return () => { cancelled = true; };
    }, [authToken, account, refresh]);

    const [showHistory, setShowHistory] = useState(false);
    const [expandedKey, setExpandedKey] = useState(null);
    const [showSetup, setShowSetup] = useState(false);
    const displayClaimed = useRef(false);
    const [notificationError, setNotificationError] = useState('');
    const [requesting, setRequesting] = useState(false);

    // Tracks the last payload we pushed to the server so an unchanged prefs
    // object (mount, echo from another tab) never costs a write.
    const lastSyncedRef = useRef(null);

    // Venue coordinates by venue_id — the daily-tournaments payload has none,
    // so the distance chips can only be enforced when a venue list is supplied.
    const venueCoords = useMemo(() => {
        const map = new Map();
        (venues || []).forEach(v => {
            const lat = v?.latitude ?? v?.lat;
            const lng = v?.longitude ?? v?.lng;
            if (v?.id != null && lat != null && lng != null) {
                map.set(String(v.id), { lat, lng, name:v.name, timezone:v.timezone, state:v.state, venue_type:v.venue_type, is_private:v.is_private, is_home_game:v.is_home_game });
            }
        });
        return map;
    }, [venues]);

    // Sync prefs to localStorage immediately; debounce the authenticated POST.
    useEffect(() => {
        if (!loaded || digest || requesting) return;
        writePrefsLocal(prefs, account);
        const serialized = JSON.stringify(prefs);
        if (serialized === lastSyncedRef.current || !account) return;
        const timer = pacedTimeout(TOURNAMENT_ALERTS_SAVE, () => {
            if (typeof requireOnline === 'function' && !requireOnline()) return;
            const save = syncPrefsToServer(prefs, authToken || getAccessToken(), account);
            inFlight.current = save;
            save.then(row => {
                if (inFlight.current !== save) return;
                version.current = row.updated_at;
                lastSyncedRef.current = serialized;
            }).catch(() => {
                if (inFlight.current === save) setNotificationError('Saved On This Device Only. Reload Before Enabling Push.');
            });
        }, SYNC_DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [prefs, authToken, account, requireOnline, loaded, digest, requesting]);

    useEffect(() => {
        const handler = e => {
            if (e.key !== storageKey(account) || !e.newValue) return;
            if (account) { setRefresh(n => n + 1); return; }
            try { setPrefs({ ...DEFAULT_ALERT_PREFS, ...JSON.parse(e.newValue), frequency:'earliest', venues:[] }); } catch { /* invalid device data */ }
        };
        window.addEventListener('storage', handler);
        return () => window.removeEventListener('storage', handler);
    }, [account]);

    const center = useMemo(() => searchRadius && userLocation ? userLocation :
        digest ? {lat:digest.center_lat, lng:digest.center_lng} : userLocation, [searchRadius, digest, userLocation]);
    useEffect(() => {
        const saved = ({detail}) => {
            if (!account || detail?.user_id !== account || !detail.enabled || !detail.notify_via_push) return;
            if (Date.parse(detail.updated_at) < Date.parse(version.current)) return;
            recentArea.current = detail;
            version.current = detail.updated_at;
            setDigest(detail);
            setPrefs(p => ({...p, venues:detail.venues_filter || []}));
        };
        window.addEventListener('pnm:alert-area-saved', saved);
        return () => window.removeEventListener('pnm:alert-area-saved', saved);
    }, [account]);
    const [previewTime, setPreviewTime] = useState(Date.now);
    useEffect(() => {
        if (!loaded || !prefs.enabled || typeof document === 'undefined') return;
        const tick = () => { if (!document.hidden) setPreviewTime(Date.now()); };
        tick();
        const timer = setInterval(tick, 30000);
        document.addEventListener('visibilitychange', tick);
        return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
    }, [loaded, prefs.enabled]);
    const [schedule, setSchedule] = useState(null);
    const [retry, setRetry] = useState(0);
    const radius = Number(searchRadius ?? prefs.distanceMi);
    const lat = center?.lat;
    const lng = center?.lng;
    const horizon = prefs.frequency === 'weekly' ? 'Next 7 Days' : 'Next 24 Hours';
    const dates = useMemo(() => alertDates(previewTime,prefs.frequency).join(','), [previewTime,prefs.frequency]);
    const scheduleKey = loaded && prefs.enabled && center
        ? JSON.stringify([lat,lng,radius,dates,retry]) : null;
    useEffect(() => {
        if (!scheduleKey) { setSchedule(null); return; }
        let current = true;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000);
        loadAlertSchedule(lat,lng,radius,dates.split(','),controller.signal)
            .then(rows => { if (current) setSchedule({key:scheduleKey,rows}); })
            .catch(() => { if (current) setSchedule({key:scheduleKey,failed:true}); })
            .finally(() => clearTimeout(timeout));
        return () => { current=false; clearTimeout(timeout); controller.abort(); };
    }, [scheduleKey,lat,lng,radius,dates]);
    const currentSchedule = scheduleKey && schedule?.key === scheduleKey ? schedule : null;
    const dailyTournaments = currentSchedule?.rows ?? EMPTY_LIST;
    // Keep the rendered list and the notification tied to the same area.
    // Waiting for an effect here briefly exposed rows from the previous radius.
    const matches = useMemo(() => {
        if (!loaded || !prefs.enabled || !center || !dailyTournaments.length) return EMPTY_LIST;
        const filters = searchRadius ? {...prefs, distanceMi:searchRadius} : prefs;
        const local = dailyTournaments.filter(t => matchesTournament(filters, t, center, venueCoords));
        return upcomingAlertMatches(local, venueCoords, Math.max(previewTime, Date.now()), prefs.frequency);
    }, [loaded, prefs, searchRadius, dailyTournaments, center, venueCoords, previewTime]);

    useEffect(() => {
        const matched = matches;
        if (account || !loaded || digest || requesting || !matched.length || !prefs.pushEnabled || displayClaimed.current) return;
        if (window.Notification?.permission !== 'granted') {
            setNotificationError('Allow Notifications On This Device To Receive Tournament Alerts.');
            return;
        }

        let cancelled = false;
        const claimDisplay = () => {
            if (cancelled || displayClaimed.current || window.Notification?.permission !== 'granted' ||
                upcomingAlertMatches(matched, venueCoords, Date.now()).length !== matched.length) return false;
            displayClaimed.current = true;
            return true;
        };
        showTournamentMatch(matched, getRegistration, claimDisplay).catch(() => {
            displayClaimed.current = false;
            if (!cancelled) setNotificationError('Could Not Show This Alert. Check Device Notifications And Try Again.');
        });
        return () => { cancelled = true; };
    }, [matches, prefs.pushEnabled, digest, loaded, requesting, account, venueCoords]);

    const toggleGameType = (type) => {
        setPrefs(p => ({
            ...p,
            gameTypes: p.gameTypes.includes(type)
                ? p.gameTypes.filter(g => g !== type)
                : [...p.gameTypes, type],
        }));
    };

    const toggleDay = (day) => {
        setPrefs(p => ({
            ...p,
            days: p.days.includes(day)
                ? p.days.filter(d => d !== day)
                : [...p.days, day],
        }));
    };

    const saveDigest = async (on, point = center) => {
        if (!loaded || requesting || !account) return;
        if (on && !point) { setNotificationError('Select A Location In Nearby First.'); return; }
        if (typeof requireOnline === 'function' && !requireOnline()) return;
        setRequesting(true);
        setNotificationError('');
        try {
            if (on && ([prefs.minBuyin, prefs.maxBuyin].some(v => v !== '' && (!Number.isSafeInteger(v) || v < 0))
                || (prefs.minBuyin !== '' && prefs.maxBuyin !== '' && prefs.minBuyin > prefs.maxBuyin))) {
                throw new Error('Check Your Buy-In Range.');
            }
            if (on && !digest) {
                const enrollment = await enrollDevice();
                if (!enrollment.ok) throw new Error(enrollment.error || 'Could Not Register This Device.');
            }
            if (inFlight.current) await inFlight.current.catch(() => {});
            const next = {...prefs, distanceMi:searchRadius ?? prefs.distanceMi, enabled:on, pushEnabled:false};
            const row = await syncPrefsToServer({...next, pushEnabled:on}, authToken, account, {
                background_enabled:on, version:version.current,
                ...(on ? {digest_frequency:next.frequency} : {}),
                center_lat:on ? point.lat : null, center_lng:on ? point.lng : null,
            });
            if (row.user_id !== account || row.enabled !== on || row.notify_via_push !== on
                || (on && row.digest_frequency !== next.frequency)) throw new Error('Check Your Alert Settings.');
            // Counted when an alert is really on, not each time the preview is edited.
            if (on && !digest) trackPnmAttribution('alert_saved', { surface: 'alerts' });
            if (on) areaPreset(account, point, next);
            version.current = row.updated_at;
            lastSyncedRef.current = JSON.stringify(next);
            setDigest(on ? row : null);
            setPrefs(next);
            writePrefsLocal({...next, enabled:false}, account);
        } catch (error) {
            setNotificationError(error.message || 'Could Not Save Alerts. Retry Or Reload.');
        } finally { setRequesting(false); }
    };

    // Explore stops suggesting alerts once this player has them.
    useEffect(() => { if (loaded && account) rememberAlerts(account, digest ? 'on' : null); }, [loaded, account, digest]);

    const savedFilters = digest && filtersFromDigest(digest);
    const edited = savedFilters && describeFilters(savedFilters) !== describeFilters(prefs);
    const expanded = !!scheduleKey && expandedKey === scheduleKey;
    const preset = useMemo(() => loaded ? areaPreset(account,center) : null, [loaded,account,center]);
    const snoozed = Date.parse(digest?.snoozed_until) > previewTime;
    const changeDelivery = async action => {
        if (!digest || !loaded || requesting || !account || !version.current) return;
        if (typeof requireOnline === 'function' && !requireOnline()) return;
        setRequesting(true);
        setNotificationError('');
        try {
            const row = await syncPrefsToServer(null, authToken, account, {delivery_action:action, version:version.current});
            if (row.user_id !== account || !row.enabled || !row.notify_via_push || !row.updated_at
                || row.digest_paused !== (action === 'pause')
                || (action.startsWith('snooze_') ? !(Date.parse(row.snoozed_until) > Date.now()) : row.snoozed_until != null)) {
                throw new Error('Could Not Verify Alert Timing. Reload Alerts.');
            }
            version.current = row.updated_at;
            setDigest(row);
        } catch (error) { setNotificationError(error.message || 'Alert Timing Not Saved.'); }
        finally { setRequesting(false); }
    };

    const enablePush = async () => {
        if (requesting) return;
        if (!window.Notification?.requestPermission || !navigator.serviceWorker) {
            setNotificationError('Device Notifications Are Unavailable In This Browser.');
            return;
        }
        setRequesting(true);
        let timer;
        setNotificationError('');
        try {
            // Ask in the tap handler. Let the user finish the native prompt.
            const permission = await Promise.race([
                Notification.requestPermission(),
                new Promise(resolve => { timer = setTimeout(() => resolve('default'), 90_000); }),
            ]);
            if (permission !== 'granted') {
                setNotificationError('Allow Notifications On This Device To Receive Tournament Alerts.');
                return;
            }
            setPrefs(p => ({ ...p, pushEnabled: true }));
        } catch {
            setNotificationError('Could Not Request Notification Permission On This Device.');
        } finally {
            clearTimeout(timer);
            setRequesting(false);
        }
    };

    return (
        <PokerNearMePanelShell
            as="section"
            className="tournament-alerts pnm-console-tool"
            bodyClassName="pnm-console-tool__body"
            aria-labelledby="pnm-tournament-alerts-title"
        >
            <div className="ta-header">
                <PokerNearMeConsoleIcon name="calendar" className="pnm-console-tool__header-icon" />
                <h2 id="pnm-tournament-alerts-title">Tournament Alerts</h2>
                <button
                    type="button"
                    className={'ta-toggle' + (prefs.enabled ? ' active' : '')}
                    aria-pressed={!!prefs.enabled}
                    aria-label={account && !digest ? 'Preview Matches' : 'Tournament Alerts'}
                    disabled={!loaded || requesting}
                    onClick={() => digest ? saveDigest(false) : setPrefs(p => ({ ...p, enabled: !p.enabled }))}
                >
                    {prefs.enabled ? 'On' : 'Off'}
                </button>
            </div>

            <p className="ta-empty" role="status">
                {digest?.digest_paused ? 'Automatic Alerts Paused · Resume When Ready'
                    : snoozed ? 'Snoozed Until ' + formatNoticeTime(digest.snoozed_until)
                    : digest ? `Automatic Alerts On · ${digest.distance_mi} Mi From Your Saved Location`
                    : account && prefs.enabled ? 'Match Preview On · Automatic Push Off'
                    : 'Get Nearby Tournament Alerts Even With The App Closed.'}
            </p>
            {loaded && <div className="ta-chips" role="group" aria-label="Popular Alerts">
                {QUICK_ALERTS.map(([label, filters]) => {
                    const on = prefs.enabled && Object.entries(filters).every(([key, value]) => JSON.stringify(prefs[key]) === JSON.stringify(value));
                    return <button type="button" key={label} className={'ta-chip' + (on ? ' active' : '')} aria-pressed={on} disabled={requesting}
                        onClick={() => setPrefs(p => ({...p, ...filters, enabled:true}))}>{label}</button>;
                })}
            </div>}
            {account && loaded && (
                <div className="ta-pref-group">
                    <p className="ta-no-matches__hint">
                        {digest ? 'Save Changes To Apply New Filters. Turn Off Above To Remove Your Saved Location.'
                            : `Save This Search Location And Your ${searchRadius ?? prefs.distanceMi} Mi Radius For Alerts. No Background GPS Tracking.`}
                    </p>
                    <div className="ta-chips" role="group" aria-label="Automatic Alert Frequency">
                        {Object.entries(CADENCE).map(([key,[label]]) => (
                            <button type="button" key={key} disabled={requesting}
                                className={'ta-chip' + (prefs.frequency === key ? ' active' : '')}
                                aria-pressed={prefs.frequency === key}
                                onClick={() => setPrefs(p => ({...p,frequency:key}))}>{label}</button>
                        ))}
                    </div>
                    <p className="ta-no-matches__hint">
                        {CADENCE[prefs.frequency]?.[1]}. Quiet Hours Apply. Times Use Your Notification Time Zone (Central By Default).
                    </p>
                    {savedFilters && <div className="ta-match-card">
                        <strong className="ta-match-name">Saved Push Filters</strong>
                        <div className="ta-match-details">{describeFilters(savedFilters)}</div>
                        {edited && <>
                            <p className="ta-no-matches__hint" role="status">Preview Changes Only. Save Changes To Update Automatic Alerts.</p>
                            <button type="button" className="ta-setup-toggle" disabled={requesting}
                                onClick={() => setPrefs(p => ({...p,...savedFilters}))}>
                                <PokerNearMeConsoleIcon name="back" /> Restore Saved Filters
                            </button>
                        </>}
                    </div>}
                    {Array.isArray(prefs.venues) && prefs.venues.length > 0 && <p className="ta-no-matches__hint">
                        Limited To {prefs.venues.map(v => venueCoords.get(String(v))?.name || v).join(', ')}
                    </p>}
                    {digest && <div className="ta-chips" role="group" aria-label="Pause Or Resume Automatic Alerts">
                        {digest.digest_paused || snoozed ? (
                            <button type="button" className="ta-chip" disabled={requesting} onClick={() => changeDelivery('resume')}>Resume Alerts</button>
                        ) : <>
                            <button type="button" className="ta-chip" disabled={requesting} onClick={() => changeDelivery('snooze_24h')}>Snooze 24 Hours</button>
                            <button type="button" className="ta-chip" disabled={requesting} onClick={() => changeDelivery('snooze_7d')}>Snooze 7 Days</button>
                            <button type="button" className="ta-chip" disabled={requesting} onClick={() => changeDelivery('pause')}>Pause Alerts</button>
                        </>}
                    </div>}
                    {preset && <button type="button" className="ta-setup-toggle" disabled={requesting}
                        onClick={() => setPrefs(p => ({...p,...preset.filters}))}>
                        Load {preset.name} Filters From This Device
                    </button>}
                    {center ? <button type="button" className="ta-setup-toggle" disabled={requesting}
                        onClick={() => saveDigest(true)}>
                        <PokerNearMeConsoleIcon name="calendar" />
                        {requesting ? 'Saving…' : digest ? 'Save Changes' : 'Enable Automatic Push'}
                    </button> : <a className="pnm-console-cta" href="/hub/poker-near-me/lobby">Choose Location</a>}
                    {digest && userLocation && (!searchRadius || digest.center_lat !== userLocation.lat || digest.center_lng !== userLocation.lng || digest.distance_mi !== searchRadius) && <button type="button" className="ta-setup-toggle" disabled={requesting}
                        onClick={() => saveDigest(true, userLocation)}>Update To Current Search Location</button>}
                </div>
            )}
            {!account && <p className="ta-no-matches__hint">Sign In To Enable Automatic Push. Guest Alerts Only Work While This Page Is Open.</p>}
            {notificationError && <p className="ta-empty" role="alert">{notificationError}</p>}
            {notificationError && account && <button type="button" className="ta-setup-toggle" onClick={() => setRefresh(n => n + 1)}>Reload Alerts</button>}

            {account && loaded && <>
                <button type="button" className="ta-setup-toggle" aria-expanded={showHistory}
                    onClick={() => setShowHistory(open => !open)}>
                    <PokerNearMeConsoleIcon name="alert" />
                    {showHistory ? 'Hide Alert History' : 'Alert History'}
                    <PokerNearMeConsoleIcon name="back" className={'pnm-console-tool__disclosure' + (showHistory ? ' is-open' : '')} />
                </button>
                <a className="pnm-console-cta" href="/hub/settings/notifications">Device Push And Quiet Hours</a>
                {showHistory && <DigestHistory account={account} authToken={authToken} active={!!digest} digest={digest} />}
            </>}

            {/* Alert matches banner */}
            {prefs.enabled && matches.length > 0 && (
                <div className="ta-matches-banner">
                    <div className="ta-matches-pulse" />
                    <PokerNearMeConsoleIcon name="calendar" />
                    <span><strong>{matches.length}</strong> {matches.length > 1 ? 'Matching Tournaments' : 'Matching Tournament'} · {horizon}</span>
                </div>
            )}

            {/* Setup panel */}
            <button type="button" className="ta-setup-toggle" aria-expanded={showSetup} onClick={() => setShowSetup(!showSetup)}>
                <PokerNearMeConsoleIcon name="saved" />
                {showSetup ? 'Hide Preferences' : 'Set Preferences'}
                <PokerNearMeConsoleIcon
                    name="back"
                    className={'pnm-console-tool__disclosure' + (showSetup ? ' is-open' : '')}
                />
            </button>

            {showSetup && (
                <div className="ta-prefs-panel">
                    <div className="ta-pref-group">
                        <label>Game Types</label>
                        <div className="ta-chips">
                            {GAME_TYPES.map(g => (
                                <button type="button" key={g} className={'ta-chip' + (prefs.gameTypes.includes(g) ? ' active' : '')} aria-pressed={prefs.gameTypes.includes(g)} onClick={() => toggleGameType(g)}>{g}</button>
                            ))}
                        </div>
                    </div>

                    <div className="ta-pref-group">
                        <label>Buy-In Range</label>
                        <div className="ta-range-row">
                            <input type="number" min="0" step="1" aria-label="Minimum buy-in" placeholder="Min $" value={prefs.minBuyin} onChange={e => setPrefs(p => ({ ...p, minBuyin: e.target.value ? Number(e.target.value) : '' }))} className="ta-range-input" />
                            <span className="ta-range-sep">-</span>
                            <input type="number" min="0" step="1" aria-label="Maximum buy-in" placeholder="Max $" value={prefs.maxBuyin} onChange={e => setPrefs(p => ({ ...p, maxBuyin: e.target.value ? Number(e.target.value) : '' }))} className="ta-range-input" />
                        </div>
                    </div>

                    <div className="ta-pref-group">
                        <label>{searchRadius ? 'Distance · Shared With Nearby' : 'Distance'}</label>
                        <div className="ta-chips">
                            {[10, 25, 50, 100, 150].map(d => (
                                <button type="button" key={d} className={'ta-chip' + ((searchRadius ?? prefs.distanceMi) === d ? ' active' : '')} aria-pressed={(searchRadius ?? prefs.distanceMi) === d} onClick={() => searchRadius ? onSearchRadiusChange(d) : setPrefs(p => ({ ...p, distanceMi: d }))}>{d} Mi</button>
                            ))}
                        </div>
                        {!center && (
                            <p className="ta-no-matches__hint">
                                Choose A Search Area To Filter Alert Matches By Distance.
                            </p>
                        )}
                    </div>

                    <div className="ta-pref-group">
                        <label>Days Of Week</label>
                        <div className="ta-chips">
                            {DAYS.map(d => (
                                <button type="button" key={d} className={'ta-chip small' + (prefs.days.includes(d) ? ' active' : '')} aria-pressed={prefs.days.includes(d)} onClick={() => toggleDay(d)}>{d}</button>
                            ))}
                        </div>
                    </div>

                    {!account && <div className="ta-pref-group push-row">
                        <label>Push Notifications</label>
                        <button type="button" className="ta-push-btn" onClick={enablePush} disabled={requesting}>
                            {requesting ? 'Waiting' : notificationError ? 'Try Again' : prefs.pushEnabled ? '✓ Enabled' : 'Enable Push'}
                        </button>
                    </div>}
                </div>
            )}

            {/* Matching tournaments */}
            {prefs.enabled && matches.length > 0 && (
                <div className="ta-match-list">
                    <h3>Matching Tournaments</h3>
                    <p className="ta-no-matches__hint">
                        Within {searchRadius ?? prefs.distanceMi} Mi
                        {prefs.gameTypes?.length > 0 && ' · ' + prefs.gameTypes.join(', ')}
                        {prefs.days?.length > 0 && ' · ' + prefs.days.join(', ')}
                        {prefs.minBuyin !== '' && ' · Min $' + prefs.minBuyin}
                        {prefs.maxBuyin !== '' && ' · Max $' + prefs.maxBuyin}
                    </p>
                    {matches.slice(0, expanded ? matches.length : 10).map((t, i) => (
                        <div key={i} className="ta-match-card">
                            <div className="ta-match-header">
                                {t.venue_id ? (
                                    <a href={`/hub/venues/${encodeURIComponent(String(t.venue_id))}`} className="ta-match-name">
                                        {t.name || t.tournament_name || 'Tournament'}
                                    </a>
                                ) : (
                                    <span className="ta-match-name">{t.name || t.tournament_name || 'Tournament'}</span>
                                )}
                                {t.buy_in > 0 && <span className="ta-match-buyin">${t.buy_in}</span>}
                            </div>
                            <div className="ta-match-details">
                                <span>
                                    {matchDistance(center, t, venueCoords)}
                                    {t.venue_name && <span>{t.venue_name}</span>}
                                    {t.game_type && <span> · {t.game_type}</span>}
                                    <span> · {MATCH_DAY.format(new Date(t.event_date + 'T12:00:00Z'))}</span>
                                    {t.start_time && <span> · {t.start_time} Local</span>}
                                </span>
                                <MatchCalendarLinks event={t} />
                            </div>
                        </div>
                    ))}
                    {matches.length > 10 && <button type="button" className="ta-setup-toggle" aria-expanded={expanded}
                        onClick={() => setExpandedKey(expanded ? null : scheduleKey)}>
                        <PokerNearMeConsoleIcon name="calendar" />
                        {expanded ? 'Show First 10' : 'Show All ' + matches.length + ' Matches'}
                    </button>}
                </div>
            )}

            {loaded && prefs.enabled && center && currentSchedule && (
                <button type="button" className="ta-setup-toggle" onClick={() => setRetry(n => n + 1)}>
                    <PokerNearMeConsoleIcon name="alert" />
                    {currentSchedule.failed ? 'Retry Preview' : 'Refresh Preview'}
                </button>
            )}
            {loaded && prefs.enabled && matches.length === 0 && (
                <div className="ta-no-matches">
                    <PokerNearMeConsoleIcon name="search" className="pnm-console-tool__state-icon" />
                    <p>{!center ? 'Choose A Search Area To Preview Matches.'
                        : !currentSchedule ? 'Checking The ' + horizon + '…'
                        : currentSchedule.failed ? 'Could Not Load The Full Schedule.'
                        : dailyTournaments.length === 0 ? 'No Schedule Available To Preview.'
                        : 'No Tournaments Match Your Current Preferences.'}</p>
                    {center && <p className="ta-no-matches__hint">
                        Within {searchRadius ?? prefs.distanceMi} Mi · Review Distance And Filters In Preferences.
                    </p>}
                    {!center && !account && <a className="pnm-console-cta" href="/hub/poker-near-me/lobby">Choose Location</a>}
                </div>
            )}

        </PokerNearMePanelShell>
    );
}
