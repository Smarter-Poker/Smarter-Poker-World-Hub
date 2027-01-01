import { offlineStateSchedule, calendarDay, calendarStart, calendarStatus, planEventKey, privateCalendarEntry, tournamentSelectionQuery } from '../../src/lib/poker-near-me/calendarSchedule.mjs';
import { scheduleCountLine } from '../../src/lib/poker-near-me/dailyTournamentData.mjs';
import useOriginPicker from '../../src/components/poker-near-me/useOriginPicker';
import { manualOnly } from '../../src/lib/poker-near-me/manualOrigin.mjs';
import { savedDiscovery } from '../../src/lib/poker-near-me/localDiscovery.mjs';
/**
 * DAILY TOURNAMENTS - Find poker tournaments happening today
 * Live data from venue_daily_tournaments — VENUE_COUNT_LABEL venues, several thousand served rows
 */

import SEOHead, { normalizeJsonLdGraph } from '../../src/components/seo/SEOHead';
import Link from 'next/link';
import { useState, useEffect, useRef, useCallback, useMemo, memo } from 'react';
// 2026-05-07 — UI-UX-Pro-Max: Lucide icons replace inline SVG + HTML entities
import {
    Calendar as CalendarLuc,
    X as XLuc, ChevronLeft as ChevLeft, ChevronRight as ChevRight,
} from 'lucide-react';
import { useRouter } from 'next/router';
import useSWR from 'swr';
import { sourceVerificationTime } from '../../src/lib/poker-near-me/scheduleTemporal.mjs';

import useVenueRealtime from '../../src/hooks/useVenueRealtime';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../src/components/poker-near-me/PokerNearMeFamilyNav';
import PnmImageHeader from '../../src/components/poker-near-me/PnmImageHeader';
import { PokerNearMeConsoleIcon } from '../../src/components/poker-near-me/PokerNearMeConsole';
import HamburgerMenu from '../../src/components/ui/HamburgerMenu';
import { getMenuConfig } from '../../src/config/hamburgerMenus';
import PokerIdentityMark from '../../src/components/poker-near-me/PokerIdentityMark';
import NextStartingEventBanner from '../../src/components/poker-near-me/NextStartingEventBanner';
import PrintScheduleButton from '../../src/components/poker-near-me/PrintScheduleButton';
import TournamentValueBadges, { TournamentReminderButton } from '../../src/components/poker-near-me/TournamentValueBadges';
import VenueOfflineBanner from '../../src/components/poker-near-me/VenueOfflineBanner';
import SkipToMainLink from '../../src/components/poker-near-me/SkipToMainLink';
import TopPicksTonightCard from '../../src/components/poker-near-me/TopPicksTonightCard';
import ThinGeoDemandCaptureCard from '../../src/components/growth/ThinGeoDemandCaptureCard';
import { detectHolidayScheduleWarning } from '../../src/lib/poker-near-me/scheduleIntelligence.mjs';
import { getSavedOfflineState, isBrowserOffline, listSavedOfflineStates, etagFetchJson } from '../../src/lib/poker-near-me/offlineCache';
import TournamentFormatSelect from '../../src/components/poker-near-me/TournamentFormatSelect';
import { GoingButton, ShareTournamentButton } from '../../src/components/poker-near-me/TournamentTogether';
import { tournamentPagePath } from '../../src/lib/poker-near-me/tournamentPage.mjs';
import { playingToday } from '../../src/lib/poker-near-me/lobbyGames.mjs';
import { TOURNAMENT_FORMATS, matchesTournamentFormat, describeLateRegWindow, gradeTournamentStructure, findBustOutBackups, parseTimeToMinutes } from '../../src/lib/poker-near-me/tournamentValue.mjs';
import useDistanceUnit from '../../src/hooks/useDistanceUnit';
import { formatRadiusOption } from '../../src/lib/poker-near-me/constants.mjs';
import { driveFrom, rankByDrive } from '../../src/lib/poker-near-me/worthTheDrive.mjs';
import { parseSmartDiscoveryQuery } from '../../src/lib/poker-near-me/smartSearch.mjs';
import { formatRoomTimezoneAbbr, buildBankrollSessionHandoffUrl } from '../../src/lib/poker-near-me/tournamentIntelligence.mjs';

function readDailyOfflineCache(key) {
    if (typeof window === 'undefined' || !key) return null;
    try {
        const raw = window.localStorage?.getItem(`pnm_offline_v1:${key}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed?.data) return null;
        return { cachedAt: parsed.cachedAt || Date.now(), data: parsed.data };
    } catch {
        return null;
    }
}

function writeDailyOfflineCache(key, data) {
    if (typeof window === 'undefined' || !key || !data) return false;
    try {
        window.localStorage.setItem(`pnm_offline_v1:${key}`, JSON.stringify({ cachedAt: Date.now(), data }));
        return true;
    } catch {
        return false;
    }
}
import { homeGameUrl } from '../../src/lib/home-games/urls';
import { buildDailyTournamentSchema, serializePokerJsonLd } from '../../src/lib/poker-near-me/structuredData';
import { datasetSchema, faqSchema, breadcrumbSchema } from '../../src/lib/seo/hubPageSchema';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import { VENUE_COUNT_LABEL } from '../../src/lib/venueCount.mjs';
import { US_STATES_BY_CODE } from '../../src/lib/home-games/locationUtils';

const SCHEDULE_OVERDUE_MS = 36 * 60 * 60 * 1000;

const DAILY_TOURNAMENTS_FAQS = [
    {
        question: 'How Many Daily Poker Tournaments Are Tracked On Smarter.Poker?',
        answer: `Smarter.Poker Tracks 1,800+ Live Poker Tournaments A Week Across ${VENUE_COUNT_LABEL} Casino Poker Rooms And Licensed Cardrooms In The United States.`,
    },
    {
        question: 'Can I Filter Daily Poker Tournaments By Day Of Week And Buy-In?',
        answer: 'Yes. You Can Filter Daily Tournaments By Day Of The Week, State, Distance, Buy-In Range, Game Variant (NLH, PLO, Mixed), And Guaranteed Prize Pool.',
    },
    {
        question: 'Does Smarter.Poker Also Offer Free Online Daily Tournaments?',
        answer: 'Yes. Smarter.Poker Runs Five Free Online Poker Tournaments Every Day With Zero Entry Fees At Smarter.Poker/Freerolls. Funded Diamond Games Are Not Open For Play Yet.',
    },
];

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * The viewer's own date for the next `dayName` (today included). The page
 * sends it as exact_date so the API never has to guess the viewer's day: it
 * used New York's clock, so a West Coast player's "today" after 9 PM was
 * tomorrow's schedule.
 */
export function viewerDateForWeekday(dayName, now) {
    const index = DAYS.indexOf(dayName);
    if (index < 0 || !now || !Number.isFinite(now.getTime?.())) return null;
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
    d.setDate(d.getDate() + ((index - d.getDay() + 7) % 7));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * State filter options from the schedules actually served. This was four
 * hard-coded states while tournaments run in about 35. Codes seen in earlier
 * responses stay listed, so choosing a state never hides the others.
 */
export function mergeStateOptions(previous, byState, selected) {
    const codes = new Set((previous || []).map(option => option.abbr));
    for (const code of Object.keys(byState || {})) {
        const clean = String(code || '').trim().toUpperCase();
        if (US_STATES_BY_CODE[clean]) codes.add(clean);
    }
    if (selected?.abbr && US_STATES_BY_CODE[selected.abbr]) codes.add(selected.abbr);
    const next = [...codes]
        .map(abbr => ({ abbr, name: US_STATES_BY_CODE[abbr] }))
        .sort((a, b) => a.name.localeCompare(b.name));
    const unchanged = previous && previous.length === next.length
        && previous.every((option, i) => option.abbr === next[i].abbr);
    return unchanged ? previous : next;
}

const VENUE_TYPES = [
    { label: 'All Venues', value: '' },
    { label: 'Casinos', value: 'Casino' },
    { label: 'Card Rooms', value: 'Card Room' },
    { label: 'Charity', value: 'Charity' },
];

const BUYIN_RANGES = [
    { label: 'All Buy-Ins', min: null, max: null },
    { label: 'Under $50', min: null, max: 50 },
    { label: '$50 - $100', min: 50, max: 100 },
    { label: '$100 - $200', min: 100, max: 200 },
    { label: '$200+', min: 200, max: null },
];

function formatTime(timeStr) {
    if (!timeStr) return '';

    // ── Step 1: Strip HH:MM:SS seconds (keep only HH:MM) ──────────────────
    const clean = timeStr.trim().replace(/^(\d{1,2}:\d{2}):\d{2}\s*(AM|PM)?/i, (_, hm, ap) => ap ? `${hm}${ap}` : hm);

    // ── Step 2: Handle bare 24-hr or ambiguous HH:MM (no AM/PM) ──────────
    if (!clean.match(/[AP]M/i)) {
        const parts = clean.split(':');
        if (parts.length >= 2) {
            let h = parseInt(parts[0], 10);
            const m = parts[1].replace(/\D/g, '').slice(0, 2).padStart(2, '0');
            if (!isNaN(h)) {
                const ampm = h >= 12 ? 'PM' : 'AM';
                if (h === 0) h = 12;
                else if (h > 12) h -= 12;
                return `${h}:${m} ${ampm}`;
            }
        }
        // No-colon bare hour: "10AM", "6PM"
        const noColon = clean.match(/^(\d{1,2})([AP]M)$/i);
        if (noColon) {
            return `${parseInt(noColon[1])}:00 ${noColon[2].toUpperCase()}`;
        }
        return clean;
    }

    // ── Step 3: Already has AM/PM — normalize whitespace & capitalization ──
    // Handles: "7:00PM" → "7:00 PM", "1 PM" → "1:00 PM", "10AM" → "10:00 AM"
    // No-colon with period: "7PM" "1 PM"
    const noColonAMPM = clean.match(/^(\d{1,2})\s*([AP]M)$/i);
    if (noColonAMPM) {
        return `${parseInt(noColonAMPM[1])}:00 ${noColonAMPM[2].toUpperCase()}`;
    }

    // HH:MM[AM/PM] with optional space — strip leading hour zero, collapse double spaces
    return clean
        .replace(/(\d)(([AP]M))$/i, (_, d, ampm) => `${d} ${ampm.toUpperCase()}`)
        .replace(/\s{2,}/g, ' ')
        .replace(/([ap]m)/i, s => s.toUpperCase())
        .replace(/^0(\d)/, '$1'); // "06:00 PM" → "6:00 PM"
}

function formatGameType(raw) {
    if (!raw) return 'NLH';
    const lower = raw.toLowerCase();
    if (lower === 'holdem' || lower === 'hold\'em' || lower === 'texas hold\'em') return 'Hold\'em';
    if (lower === 'nlh' || lower === 'no limit holdem' || lower === 'no limit hold\'em') return 'NLH';
    if (lower === 'plo' || lower === 'omaha') return 'PLO';
    if (lower === 'horse') return 'HORSE';
    if (lower === 'mixed') return 'Mixed';
    if (lower === 'stud') return 'Stud';
    if (lower === 'deepstack' || lower === 'deep stack') return 'Deep Stack';
    // Capitalize first letter of each word for anything else
    return raw.replace(/[_-]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function formatVenueType(raw) {
    if (!raw || raw === 'Unknown') return null;
    return raw.replace(/[_-]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function formatMoney(amount) {
    if (amount === null || amount === undefined || amount === '') return '';
    if (amount === 0) return 'Free'; // BUG FIX: freerolls show 'Free' — must check BEFORE !amount (0 is falsy)
    if (!amount) return '';
    if (amount >= 1000) return `$${(amount / 1000).toFixed(0)}K`;
    return `$${amount.toLocaleString()}`;
}

function safeHref(url) {
    if (!url) return '';
    const cleanUrl = String(url).replace(/[\x00-\x20]/g, '');
    const lower = cleanUrl.toLowerCase();
    if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) return '#';
    return cleanUrl;
}

// [B2 FIX] haversine at module level — stable reference across renders.
// Previously declared inside the component, creating a new function ref on every render
// which busted the sortedTournaments useMemo dep comparison (always computed as "changed").
function haversine(lat1, lng1, lat2, lng2) {
    if (lat1 == null || lng1 == null || lat2 == null || lng2 == null || isNaN(lat1) || isNaN(lng1) || isNaN(lat2) || isNaN(lng2)) return Infinity;
    const R = 3958.8;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) * Math.sin(dLng/2)**2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}


export default function DailyTournaments() {
    const router = useRouter();
    const [menuOpen, setMenuOpen] = useState(false);
    // Cached HTML and the browser's first render cannot share a wall clock.
    // Resolve the viewer's local day only after hydration, before reading schedules.
    const [viewerNow, setViewerNow] = useState(null);
    const [selectedDay, setSelectedDay] = useState('');
    const [selectedState, setSelectedState] = useState(null);
    const [selectedType, setSelectedType] = useState('');
    const [selectedBuyin, setSelectedBuyin] = useState(BUYIN_RANGES[0]);
    const [selectedGameType, setSelectedGameType] = useState('all');
    const [minGuaranteed, setMinGuaranteed] = useState('');
    const [sortBy, setSortBy] = useState('start_time');
    const [lateRegOpenOnly, setLateRegOpenOnly] = useState(false);
    // Only what a player can still enter today, soonest deadline first.
    const [tonightOnly, setTonightOnly] = useState(false);
    const [allFilters, setAllFilters] = useState(false); // a phone starts with the five that matter
    const [formatFilter, setFormatFilter] = useState('all');
    const [gradeFilter, setGradeFilter] = useState('all'); // 'all' | 'A' | 'B'
    const [timeSlotFilter, setTimeSlotFilter] = useState('all'); // 'all' | 'morning' | 'afternoon' | 'nightly'
    const [valueOnly, setValueOnly] = useState(false);
    const [submitModalOpen, setSubmitModalOpen] = useState(false);
    const [submitForm, setSubmitForm] = useState({ room: '', cityState: '', details: '', venueId: null });
    const [submitStatus, setSubmitStatus] = useState('idle'); // 'idle' | 'submitting' | 'sent' | 'error'
    const [submitError, setSubmitError] = useState('');
    const [submitReference, setSubmitReference] = useState('');
    const [visibleCount, setVisibleCount] = useState(60);
    const firstPage = () => (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 640px)').matches ? 15 : 60);
    const [plannedEvents, setPlannedEvents] = useState([]);
    const [sharedPreview, setSharedPreview] = useState(null);
    const [planNotice, setPlanNotice] = useState('');
    const planSelection = tournamentSelectionQuery(plannedEvents);
    const cloudPlanMetaRef = useRef({ id: null, revision: 0, hydrated: false });
    const distanceUnit = useDistanceUnit();
    const [searchQuery, setSearchQuery] = useState('');
    // Calendar state
    const [calendarOpen, setCalendarOpen] = useState(false);
    const [calendarMonth, setCalendarMonth] = useState(null);
    const [selectedDate, setSelectedDate] = useState(null); // null = use day-of-week mode

    const [urlHydrated, setUrlHydrated] = useState(false);

    useEffect(() => {
        if (typeof document === 'undefined') return undefined;
        const onKey = (e) => {
            if (e.key === 'Escape' && submitModalOpen) {
                setSubmitModalOpen(false);
                return;
            }
            if (e.key === 'Escape' && calendarOpen) {
                setCalendarOpen(false);
                return;
            }
            if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !submitModalOpen && !calendarOpen) {
                const tag = (e.target?.tagName || '').toLowerCase();
                if (tag !== 'input' && tag !== 'textarea' && tag !== 'select' && !e.target?.isContentEditable && !e.target?.closest?.('[role="dialog"], [aria-modal="true"]')) {
                    const searchEl = document.getElementById('venue-search') || document.querySelector('.dt-search-input, input[aria-label*="Search"], input[placeholder*="Search"]');
                    if (searchEl && typeof searchEl.focus === 'function') {
                        e.preventDefault();
                        searchEl.focus();
                    }
                }
            }
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [calendarOpen, submitModalOpen]);

    useEffect(() => {
        const now = new Date();
        setViewerNow(now);
        setSelectedDay(day => day || DAYS[now.getDay()]);
        setCalendarMonth({ year: now.getFullYear(), month: now.getMonth() });
        try {
            const urlParams = new URLSearchParams(window.location.search || '');
            const sharedPlanRaw = urlParams.get('plan');
            if (sharedPlanRaw) {
                const decoded = JSON.parse(sharedPlanRaw);
                if (Array.isArray(decoded) && decoded.length > 0) {
                    const sanitized = decoded.slice(0, 12).filter(p => p && !privateCalendarEntry(p)).map((p) => ({
                        _planKey: planEventKey(p),
                        id: p.id ?? null,
                        venue_id: p.venue_id ?? null,
                        venue_name: String(p.venue_name || '').slice(0, 120),
                        tournament_name: String(p.tournament_name || 'Daily Tournament').slice(0, 140),
                        start_time: String(p.start_time || '').slice(0, 32),
                        timezone: typeof p.timezone === 'string' ? p.timezone.slice(0, 80) : null,
                        event_date: p.event_date ? String(p.event_date).slice(0, 10) : null,
                        buy_in: Number(p.buy_in) || 0,
                        guaranteed: Number(p.guaranteed) || 0,
                        city: p.city ? String(p.city).slice(0, 60) : null,
                        state: p.state ? String(p.state).slice(0, 8) : null,
                    }));
                    if (tournamentSelectionQuery(sanitized)) setSharedPreview(sanitized);
                    else setPlanNotice('This Link Has No Valid Dated Public Plan.');
                }
            }
        } catch {
            setPlanNotice('This Plan Link Is Invalid.');
        }
        // A shared URL can preview a plan but must never overwrite a saved plan.
        try {
            const savedPlan = window.localStorage?.getItem('sp_pnm_daily_plan_v1');
            const parsed = savedPlan ? JSON.parse(savedPlan) : readDailyOfflineCache('saved_session_plan_v1')?.data?.tournaments;
            if (Array.isArray(parsed)) {
                setPlannedEvents(parsed.filter(p => p && !privateCalendarEntry(p)).slice(0, 12));
            }
        } catch { /* non-fatal */ }
        // Best-effort signed-in cross-device sync via existing player-plans search contract
        import('../../src/services/pokerNearMePlayerPlanning')
            .then(({ listPlayerPlans }) => listPlayerPlans('search'))
            .then((plans) => {
                if (!Array.isArray(plans)) return;
                const cloudRow = plans.find((pl) => pl.name === 'My Daily Session Plan');
                if (cloudRow) {
                    cloudPlanMetaRef.current = { id: cloudRow.id, revision: Number(cloudRow.revision) || 1, hydrated: true };
                } else {
                    cloudPlanMetaRef.current.hydrated = true;
                }
            })
            .catch(() => {
                cloudPlanMetaRef.current.hydrated = true;
            });
    }, []);

    useEffect(() => {
        if (typeof document === 'undefined') return;
        const refreshClock = () => { if (!document.hidden) setViewerNow(new Date()); };
        const tick = setInterval(refreshClock, 60000);
        document.addEventListener('visibilitychange', refreshClock);
        return () => {
            clearInterval(tick);
            document.removeEventListener('visibilitychange', refreshClock);
        };
    }, []);

    const syncCloudPlan = useCallback((nextList) => {
        if (typeof window === 'undefined' || !cloudPlanMetaRef.current.hydrated) return;
        Promise.all([
            import('../../src/services/pokerNearMePlayerPlanning'),
            import('../../src/lib/poker-near-me/playerPlanning'),
        ])
            .then(async ([{ mutatePlayerPlan }, { newPlanningOperationId }]) => {
                const meta = cloudPlanMetaRef.current;
                const operation_id = newPlanningOperationId();
                if (!nextList.length) {
                    if (!meta.id) return;
                    const res = await mutatePlayerPlan({ action: 'delete', id: meta.id, operation_id, expected_revision: meta.revision });
                    if (res?.success) cloudPlanMetaRef.current = { id: null, revision: 0, hydrated: true };
                    return;
                }
                const compactTokens = nextList.slice(0, 12).map((p) => `${p.id || p.venue_id || 0}@${(p.start_time || '').replace(/\s+/g, '')}`).join(',').slice(0, 185);
                const doc = {
                    schemaVersion: 1,
                    query: `plan_v1:${compactTokens}`,
                    filters: { state: '', game: '', stakes: '', date: '', type: 'tournaments' },
                    location: null,
                };
                if (!meta.id) {
                    const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : null;
                    if (!id) return;
                    const res = await mutatePlayerPlan({ action: 'create', id, operation_id, kind: 'search', name: 'My Daily Session Plan', document: doc });
                    if (res?.success && res?.plan) {
                        cloudPlanMetaRef.current = { id: res.plan.id, revision: Number(res.plan.revision) || 1, hydrated: true };
                    }
                } else {
                    const res = await mutatePlayerPlan({ action: 'update', id: meta.id, operation_id, kind: 'search', name: 'My Daily Session Plan', document: doc, expected_revision: meta.revision });
                    if (res?.success && res?.plan) {
                        cloudPlanMetaRef.current = { id: res.plan.id, revision: Number(res.plan.revision) || (meta.revision + 1), hydrated: true };
                    }
                }
            })
            .catch(() => {});
    }, []);

    const togglePlannedEvent = useCallback((t) => {
        if (!t) return;
        setPlanNotice('');
        if (privateCalendarEntry(t)) {
            setPlanNotice('Private Games Cannot Be Added To A Shareable Plan.');
            return;
        }
        if (plannedEvents.length >= 12 && !plannedEvents.some(p => planEventKey(p) === planEventKey(t))) {
            setPlanNotice('Your Plan Has 12 Events. Remove One Before Adding Another.');
            return;
        }
        const key = planEventKey(t);
        setPlannedEvents((prev) => {
            const exists = prev.some((p) => planEventKey(p) === key);
            const next = exists
                ? prev.filter((p) => planEventKey(p) !== key)
                : [...prev, {
                    _planKey: key,
                    id: t.id ?? null,
                    venue_id: t.venue_id ?? null,
                    venue_name: t.venue_name || '',
                    tournament_name: t.tournament_name || 'Daily Tournament',
                    start_time: t.start_time || '',
                    event_date: t.event_date || null,
                    timezone: t.timezone || t.venue_timezone || null,
                    buy_in: Number(t.buy_in) || 0,
                    guaranteed: Number(t.guaranteed) || 0,
                    city: t.city || null,
                    state: t.state || null,
                    latitude: t.latitude != null && Number.isFinite(Number(t.latitude)) ? Number(t.latitude) : null,
                    longitude: t.longitude != null && Number.isFinite(Number(t.longitude)) ? Number(t.longitude) : null,
                }];
            try { window.localStorage?.setItem('sp_pnm_daily_plan_v1', JSON.stringify(next)); } catch { /* non-fatal */ }
            syncCloudPlan(next);
            return next;
        });
    }, [plannedEvents, syncCloudPlan]);

    const clearPlannedEvents = useCallback(() => {
        setPlanNotice('');
        setPlannedEvents([]);
        try {
            window.localStorage?.removeItem('pnm_offline_v1:saved_session_plan_v1');
            window.localStorage?.removeItem('sp_pnm_daily_plan_v1');
        } catch { setPlanNotice('Unable To Clear The Stored Plan.'); }
        syncCloudPlan([]);
    }, [syncCloudPlan]);

    const plannedKeySet = useMemo(() => new Set(plannedEvents.map(planEventKey)), [plannedEvents]);
    const [planLinkCopied, setPlanLinkCopied] = useState(false);

    const plannedConflicts = useMemo(() => {
        if (plannedEvents.length < 2) return [];
        const toMins = (timeStr) => {
            const m = String(timeStr || '').trim().match(/^(\d{1,2})(?::(\d{2})(?::\d{2})?)?\s*(am|pm)?$/i);
            if (!m || (!m[2] && !m[3])) return null;
            let h = parseInt(m[1], 10);
            const mins = m[2] ? parseInt(m[2], 10) : 0;
            const ap = (m[3] || '').toLowerCase();
            if (ap && (h < 1 || h > 12)) return null;
            if (ap === 'pm' && h < 12) h += 12;
            if (ap === 'am' && h === 12) h = 0;
            if (h < 0 || h > 23 || mins < 0 || mins > 59) return null;
            return h * 60 + mins;
        };
        const out = [];
        for (let i = 0; i < plannedEvents.length; i += 1) {
            for (let j = i + 1; j < plannedEvents.length; j += 1) {
                const a = plannedEvents[i];
                const b = plannedEvents[j];
                const ma = calendarStart(a, null, toMins(a.start_time));
                const mb = calendarStart(b, null, toMins(b.start_time));
                if (!ma || !mb) continue;
                const diff = Math.abs(ma.instant - mb.instant) / 60000;
                const hasBothCoords = a.latitude != null && a.longitude != null && b.latitude != null && b.longitude != null;
                const distMi = hasBothCoords ? haversine(Number(a.latitude), Number(a.longitude), Number(b.latitude), Number(b.longitude)) : 0;
                const estDriveMin = Number.isFinite(distMi) && distMi > 2 ? Math.round((distMi / 45) * 60) : 0;
                if (diff <= 90 + estDriveMin) {
                    const driveSuffix = estDriveMin > 0 ? ` (~${Math.round(distMi)} Mi / ${estDriveMin}m Drive)` : '';
                    out.push(`${a.venue_name || a.tournament_name} (${a.start_time}) vs ${b.venue_name || b.tournament_name} (${b.start_time})${driveSuffix}`);
                }
            }
        }
        return out;
    }, [plannedEvents]);

    const [planOfflineSaved, setPlanOfflineSaved] = useState(false);
    const [radarSavedToast, setRadarSavedToast] = useState(false);
    const [reportReason, setReportReason] = useState('Wrong Start Time');

    const handleSaveDefaultRadar = useCallback(() => {
        if (typeof window === 'undefined') return;
        try {
            window.localStorage?.setItem('sp_pnm_player_radar_v1', JSON.stringify({
                state: selectedState?.abbr || '',
                game: selectedGameType || 'all',
                buyin: selectedBuyin?.label || 'All Buy-Ins',
                savedAt: Date.now(),
            }));
            setRadarSavedToast(true);
            setTimeout(() => setRadarSavedToast(false), 2500);
        } catch { /* ignore storage quota */ }
    }, [selectedState, selectedGameType, selectedBuyin]);

    const handleSavePlanOffline = useCallback(() => {
        if (typeof window === 'undefined' || plannedEvents.length === 0) return;
        try {
            const saved = writeDailyOfflineCache('saved_session_plan_v1', {
                tournaments: plannedEvents.slice(0, 12),
                savedAt: Date.now(),
            });
            if (!saved) { setPlanNotice('Unable To Save This Plan Offline.'); return; }
            setPlanNotice('');
            setPlanOfflineSaved(true);
            setTimeout(() => setPlanOfflineSaved(false), 2500);
        } catch { /* ignore storage quota */ }
    }, [plannedEvents]);

    const handleCopyPlanLink = useCallback(async () => {
        if (typeof window === 'undefined' || plannedEvents.length === 0) return;
        try {
            if (!planSelection) {
                setPlanNotice('Choose Dated Public Tournaments To Share Your Plan.');
                return;
            }
            const compact = plannedEvents.slice(0, 12).map((p) => ({
                id: p.id,
                timezone: p.timezone || null,
                venue_id: p.venue_id ?? null,
                venue_name: p.venue_name || '',
                city: p.city || '',
                state: p.state || '',
                tournament_name: p.tournament_name || 'Daily Tournament',
                start_time: p.start_time || '',
                event_date: p.event_date || null,
                buy_in: Number(p.buy_in) || 0,
                guaranteed: Number(p.guaranteed) || 0,
            }));
            const url = new URL('/hub/daily-tournaments', window.location.origin);
            url.searchParams.set('plan', JSON.stringify(compact));
            await navigator.clipboard.writeText(url.toString());
            setPlanNotice('');
            setPlanLinkCopied(true);
            setTimeout(() => setPlanLinkCopied(false), 2500);
        } catch {
            setPlanLinkCopied(false);
            setPlanNotice('Could Not Copy Your Plan. Check Clipboard Access And Retry.');
        }
    }, [plannedEvents, planSelection]);

    const menuConfig = useMemo(() => getMenuConfig('tournaments', null, {}, {}), []);

    // Debounce search query — only fires API request after 500ms of no typing
    const [debouncedSearch, setDebouncedSearch] = useState(searchQuery);
    const searchDebounceRef = useRef(null);
    const handleSearchChange = (val) => {
        setSearchQuery(val);
        if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
        searchDebounceRef.current = setTimeout(() => setDebouncedSearch(val), 500);
    };
    useEffect(() => () => { if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current); }, []);

    // Hydrate shareable filter parameters from URL on initial readiness.
    // Using React state (not a ref) guarantees the sync effect below runs
    // ONLY after hydrated filter state commits, preventing mount clobber.
    useEffect(() => {
        if (urlHydrated || !router?.isReady) return;
        const q = router.query || {};
        if (typeof q.day === 'string' && (DAYS.includes(q.day) || q.day.toLowerCase() === 'all')) {
            setSelectedDay(q.day.toLowerCase() === 'all' ? 'All' : q.day);
        }
        if (typeof q.state === 'string' && q.state.trim()) {
            const abbr = q.state.trim().toUpperCase();
            if (US_STATES_BY_CODE[abbr]) setSelectedState({ abbr, name: US_STATES_BY_CODE[abbr] });
        }
        if (typeof q.format === 'string' && Object.hasOwn(TOURNAMENT_FORMATS, q.format)) setFormatFilter(q.format);
        if (typeof q.type === 'string' && q.type) setSelectedType(q.type);
        if (typeof q.game === 'string' && q.game) setSelectedGameType(q.game);
        if (typeof q.minGtd === 'string' && /^\d+$/.test(q.minGtd)) setMinGuaranteed(q.minGtd);
        if (typeof q.sort === 'string' && q.sort) setSortBy(q.sort);
        if (typeof q.q === 'string' && q.q.trim()) {
            setSearchQuery(q.q.trim());
            setDebouncedSearch(q.q.trim());
        }
        if (q.lateReg === '1' || q.lateReg === 'true') {
            setLateRegOpenOnly(true);
        }
        if (q.tonight === '1') setTonightOnly(true);
        if (q.grade === 'A' || q.grade === 'B') {
            setGradeFilter(q.grade);
        }
        if (q.slot === 'morning' || q.slot === 'afternoon' || q.slot === 'nightly') {
            setTimeSlotFilter(q.slot);
        }
        if (q.value === '1' || q.value === 'true') {
            setValueOnly(true);
        }
        if (typeof q.event === 'string' && q.event.trim() && !q.day) {
            setSelectedDay('All');
        }
        if (typeof q.buyin === 'string' && q.buyin) {
            const matchedRange = BUYIN_RANGES.find((r) => r.label === q.buyin);
            if (matchedRange) setSelectedBuyin(matchedRange);
        } else if (typeof q.maxBuyin === 'string' && /^\d+$/.test(q.maxBuyin)) {
            const maxNum = Number(q.maxBuyin);
            const matchedRange = BUYIN_RANGES.find((r) => r.max === maxNum) || { label: `Up To $${maxNum}`, min: null, max: maxNum };
            setSelectedBuyin(matchedRange);
        }
        if (!q.state && !q.game && !q.buyin && !q.maxBuyin && q.tonight !== '1' && typeof window !== 'undefined') {
            try {
                const rawRadar = window.localStorage?.getItem('sp_pnm_player_radar_v1');
                if (rawRadar) {
                    const radar = JSON.parse(rawRadar);
                    if (radar?.state && typeof radar.state === 'string') {
                        const up = radar.state.trim().toUpperCase();
                        if (US_STATES_BY_CODE[up]) setSelectedState({ abbr: up, name: US_STATES_BY_CODE[up] });
                    }
                    if (radar?.game && radar.game !== 'all') setSelectedGameType(radar.game);
                    if (radar?.buyin && radar.buyin !== 'All Buy-Ins') {
                        const mRange = BUYIN_RANGES.find((r) => r.label === radar.buyin);
                        if (mRange) setSelectedBuyin(mRange);
                    }
                }
            } catch { /* ignore */ }
        }
        setUrlHydrated(true);
    }, [urlHydrated, router?.isReady, router?.query]);

    // Sync active filters into URL query string while preserving unknown params (utm_*, ref, etc.)
    useEffect(() => {
        if (!urlHydrated || !router?.isReady || typeof router?.replace !== 'function') return;
        const OWNED_KEYS = ['day', 'state', 'type', 'game', 'minGtd', 'sort', 'q', 'lateReg', 'tonight', 'format', 'buyin', 'grade', 'slot', 'value'];
        const currentQuery = router.query || {};
        const nextQuery = {};
        Object.keys(currentQuery).forEach((k) => {
            if (!OWNED_KEYS.includes(k)) nextQuery[k] = currentQuery[k];
        });
        if (selectedDay) nextQuery.day = selectedDay;
        if (selectedState?.abbr) nextQuery.state = selectedState.abbr;
        if (selectedType) nextQuery.type = selectedType;
        if (selectedGameType && selectedGameType !== 'all') nextQuery.game = selectedGameType;
        if (minGuaranteed) nextQuery.minGtd = minGuaranteed;
        if (sortBy && sortBy !== 'start_time') nextQuery.sort = sortBy;
        if (debouncedSearch) nextQuery.q = debouncedSearch;
        if (formatFilter !== 'all') nextQuery.format = formatFilter;
        if (lateRegOpenOnly) nextQuery.lateReg = '1';
        if (tonightOnly) nextQuery.tonight = '1';
        if (gradeFilter && gradeFilter !== 'all') nextQuery.grade = gradeFilter;
        if (timeSlotFilter && timeSlotFilter !== 'all') nextQuery.slot = timeSlotFilter;
        if (valueOnly) nextQuery.value = '1';
        if (selectedBuyin && (selectedBuyin.min !== null || selectedBuyin.max !== null)) nextQuery.buyin = selectedBuyin.label;
        const changed = OWNED_KEYS.some((k) => String(currentQuery[k] ?? '') !== String(nextQuery[k] ?? ''));
        if (changed) {
            router.replace({ pathname: '/hub/daily-tournaments', query: nextQuery }, undefined, { shallow: true }).catch(() => {});
        }
    }, [urlHydrated, selectedDay, selectedState, selectedType, selectedGameType, minGuaranteed, sortBy, debouncedSearch, lateRegOpenOnly, tonightOnly, selectedBuyin, formatFilter, gradeFilter, timeSlotFilter, valueOnly]);

    // Natural-language search parsing ("PLO under $200 in Florida", "biggest guarantee")
    const smartSearchParsed = useMemo(
        () => (debouncedSearch && typeof parseSmartDiscoveryQuery === 'function' ? parseSmartDiscoveryQuery(debouncedSearch) : null),
        [debouncedSearch],
    );

    // Lightweight live cash-table counts by venue_id so busted tournament players
    // immediately see live cash action running in the same room.
    const { data: liveTablesData } = useSWR(
        '/api/poker/live-tables?countsOnly=1',
        async (url) => {
            try {
                return await etagFetchJson(url);
            } catch {
                return null;
            }
        },
        { revalidateOnFocus: false, dedupingInterval: 120000 }
    );
    const liveCashByVenueId = useMemo(() => {
        const m = new Map();
        const rows = Array.isArray(liveTablesData?.venues) ? liveTablesData.venues : (Array.isArray(liveTablesData?.data) ? liveTablesData.data : []);
        for (const v of rows) {
            const vid = Number(v?.venue_id ?? v?.id);
            const isHonestLive = v?.live_count_known === true && !v?.is_simulated && v?.data_mode === 'live';
            const count = Number(v?.tables_running_total ?? 0);
            if (Number.isFinite(vid) && vid > 0 && isHonestLive && Number.isFinite(count) && count > 0) {
                m.set(vid, count);
            }
        }
        return m;
    }, [liveTablesData]);

    const estimatedCashByVenueId = useMemo(() => {
        const m = new Map();
        const rows = Array.isArray(liveTablesData?.venues) ? liveTablesData.venues : [];
        for (const v of rows) {
            const vid = Number(v?.venue_id ?? v?.id);
            const isEst = v?.live_count_known === true && (v?.is_simulated === true || v?.data_mode === 'estimated');
            const simCount = Number(v?.tables_running_simulated ?? v?.tables_running_total ?? 0);
            if (Number.isFinite(vid) && vid > 0 && isEst && Number.isFinite(simCount) && simCount > 0) {
                m.set(vid, simCount);
            }
        }
        return m;
    }, [liveTablesData]);

    const handleReportOutdated = useCallback((t) => {
        if (!t) return;
        const vid = Number(t.venue_id);
        setSubmitForm({
            room: t.venue_name || '',
            cityState: [t.city, t.state].filter(Boolean).join(', '),
            details: `Outdated Schedule Report: ${t.tournament_name || 'Daily Tournament'} (${formatTime(t.start_time) || 'TBD'}, $${t.buy_in || 0})`,
            venueId: Number.isFinite(vid) && vid > 0 ? vid : null,
        });
        setReportReason('Wrong Start Time');
        setSubmitStatus('idle');
        setSubmitError('');
        setSubmitReference('');
        setSubmitModalOpen(true);
    }, []);

    // [B14 FIX] useMemo prevents swrParams from rebuilding on every render
    // — only recalculates when actual filter dependencies change, preventing SWR key churn
    const [userLocation, setUserLocation] = useState(null); // { lat, lng }
    const [gpsStatus, setGpsStatus] = useState('idle'); // idle | requesting | granted | denied
    const [distanceFilter, setDistanceFilter] = useState('all'); // 'all' | '25' | '50' | '100' | '250'
    const swrParams = useMemo(() => {
        const p = new URLSearchParams({ day: selectedDay, compact: '1' });
        if (userLocation && distanceFilter !== 'all') {
            p.set('lat', String(userLocation.lat));
            p.set('lng', String(userLocation.lng));
            p.set('radius', distanceFilter);
        }
        const effState = selectedState?.abbr || smartSearchParsed?.stateCode || null;
        if (effState) p.set('state', effState);
        if (selectedType) p.set('type', selectedType);
        if (selectedBuyin.min) p.set('minBuyin', selectedBuyin.min.toString());
        const effMaxBuyin = selectedBuyin.max || smartSearchParsed?.maxBuyin || null;
        if (effMaxBuyin) p.set('maxBuyin', String(effMaxBuyin));
        const effGame = (selectedGameType && selectedGameType !== 'all') ? selectedGameType : (smartSearchParsed?.gameFamily || null);
        if (effGame) p.set('game_type', effGame);
        const effMinGtd = minGuaranteed || (smartSearchParsed?.minGuaranteed ? String(smartSearchParsed.minGuaranteed) : null);
        if (effMinGtd) p.set('minGuaranteed', effMinGtd);
        const hasNlOnlyIntent = Boolean(smartSearchParsed && (smartSearchParsed.stateCode || smartSearchParsed.maxBuyin || smartSearchParsed.minGuaranteed || smartSearchParsed.gameFamily || smartSearchParsed.sortBy));
        if (debouncedSearch && !hasNlOnlyIntent) p.set('venue', debouncedSearch);
        if (selectedDate) {
            p.set('day', DAYS[new Date(selectedDate + 'T12:00:00').getDay()]);
            p.set('exact_date', selectedDate);
        } else {
            // A weekday tab is the viewer's next such date, read on the
            // viewer's own clock, never the server's.
            const tabDate = viewerDateForWeekday(selectedDay, viewerNow);
            if (tabDate) p.set('exact_date', tabDate);
        }
        return p;
    }, [selectedDay, selectedState, selectedType, selectedBuyin, selectedGameType, minGuaranteed, debouncedSearch, selectedDate, viewerNow, smartSearchParsed, userLocation, distanceFilter]);

    // Do not persist GPS coordinates in offline cache keys.
    const offlineCacheKey = selectedDay && !swrParams.has('lat') ? `daily_tournaments:${swrParams.toString()}` : null;
    const [offlineSchedule, setOfflineDailyFallback] = useState(null);
    const offlineDailyFallback = offlineCacheKey && offlineSchedule?.key === offlineCacheKey ? offlineSchedule : null;
    const hydrateVenueMetaPayload = useCallback((d) => {
        if (!d || !Array.isArray(d.tournaments) || !d.venueMeta || typeof d.venueMeta !== 'object') return d;
        return {
            ...d,
            tournaments: d.tournaments.map((row) => {
                const vm = row?.venue_id != null ? d.venueMeta[String(row.venue_id)] : null;
                if (!vm) return row;
                return {
                    ...row,
                    venue_slug: row.venue_slug || vm.slug || null,
                    logo_url: row.logo_url || vm.logo || null,
                    latitude: row.latitude ?? vm.lat ?? null,
                    longitude: row.longitude ?? vm.lng ?? null,
                };
            }),
        };
    }, []);

    const { data: liveSwrData, error, isLoading: scheduleLoading, isValidating, mutate: refreshTournaments } = useSWR(
        selectedDay ? `/api/poker/daily-tournaments?${swrParams}` : null,
        (url) => etagFetchJson(url).then((d) => {
            // BUG FIX: SWR gracefully passes soft 200 JSON errors. Force strict extraction.
            if (d && d.success === false) throw new Error(d.error || 'Failed to fetch API events');
            d = hydrateVenueMetaPayload(d);
            if (d?.tournaments?.length > 0 && offlineCacheKey) {
                writeDailyOfflineCache(offlineCacheKey, { ...d, tournaments: d.tournaments.slice(0, 150) });
            }
            return d;
        }),
        {
            // dedupingInterval=0 ensures realtime triggers always cause a fresh fetch
            dedupingInterval: 0,
            // Don’t auto-refetch on window focus (realtime handles updates)
            revalidateOnFocus: false,
        }
    );
    useEffect(() => {
        if (!offlineCacheKey || liveSwrData || (!error && !isBrowserOffline())) {
            setOfflineDailyFallback(null);
            return;
        }
        const cached = readDailyOfflineCache(offlineCacheKey);
        if (cached?.data) {
            setOfflineDailyFallback({ ...cached, key: offlineCacheKey });
            return;
        }
        const stateCode = swrParams.get('state');
        const available = stateCode && listSavedOfflineStates().some(pack => pack.stateCode === stateCode);
        const statePack = available ? getSavedOfflineState(stateCode) : null;
        const data = offlineStateSchedule(statePack?.data, swrParams);
        setOfflineDailyFallback(data ? { key: offlineCacheKey, data, cachedAt: statePack.cachedAt } : null);
    }, [offlineCacheKey, liveSwrData, error, swrParams]);
    const swrData = liveSwrData || offlineDailyFallback?.data || null;
    const loading = !selectedDay || (scheduleLoading && !swrData);

    // [HARDENING] Periodic synchronization for global table/venue changes.
    // Served through the Edge cache (see the DB-load note below) and the
    // result is injected directly into SWR.
    // [DT4 FIX] Added retry fallback — if the RT fetch fails, fall back to SWR mutate() to at
    // least invalidate the cache so the next navigation gets fresh data.
    useVenueRealtime(() => {
        if (!selectedDay) return;
        // [2026-08-30 DB-load pass] This fired with `_rt=Date.now()`, punching
        // through the Edge cache on every mount and every 5-minute poll tick
        // from every open tab - the venue_daily_tournaments ILIKE query behind
        // it runs 1-4s and was one of the top CPU consumers in
        // pg_stat_statements. useVenueRealtime is a 5-minute POLL, not a push:
        // data at most s-maxage seconds stale meets the same freshness
        // contract, so let the CDN collapse the herd. Scraped schedules change
        // on scraper cadence (hours), not seconds.
        const rtUrl = `/api/poker/daily-tournaments?${swrParams.toString()}`;
        etagFetchJson(rtUrl)
            .then(d => {
                const hydrated = hydrateVenueMetaPayload(d);
                if (hydrated?.success) refreshTournaments(hydrated, { revalidate: false });
                else refreshTournaments(); // Soft invalidate if payload is bad
            })
            .catch(e => { console.warn('[App] Handled promise rejection:', e?.message || e); });
    });
    const tournaments = swrData?.tournaments || [];
    const stats = swrData?.stats || {};
    const [stateOptions, setStateOptions] = useState([]);
    useEffect(() => {
        const stateSource = swrData?.stateCounts || swrData?.byState;
        if (!stateSource) return;
        setStateOptions(previous => mergeStateOptions(previous, stateSource, selectedState));
    }, [swrData, selectedState]);
    // Server HTML and the first paint have no schedule yet: say it is loading
    // instead of publishing "0 Tournaments" to crawlers and first paint.
    const scheduleCountLabel = swrData
        ? scheduleCountLine(stats.total, swrData.totalVenues ?? stats.venueCount, userLocation && distanceFilter !== 'all' ? distanceFilter : null)
        : error ? 'Schedules Unavailable' : 'Loading Tournament Schedules';
    const scheduleMeta = swrData?.meta || null;
    const scheduleFreshness = sourceVerificationTime(swrData?.lastUpdated);
    // The collectors refresh once a day. A schedule older than a day and a
    // half means a run was missed, and the page must not call that current.
    const scheduleOverdue = Boolean(scheduleFreshness)
        && Date.now() - Date.parse(scheduleFreshness) > SCHEDULE_OVERDUE_MS;
    const scheduleState = error ? 'error'
        : scheduleMeta?.degraded ? 'degraded'
            : isValidating ? 'syncing'
                : scheduleOverdue ? 'overdue' : 'live';
    const scheduleStatusLabel = scheduleState === 'error'
        ? 'Schedules Unavailable'
        : scheduleState === 'degraded'
            ? 'Some Schedules Unavailable'
            : scheduleState === 'syncing'
                ? 'Refreshing'
                : scheduleState === 'overdue'
                    ? 'Update Overdue'
                    : 'Up To Date';
    // Schedules only arrive after mount (SWR, no server fallback), so the
    // reader's own clock and time zone are safe to use here.
    const scheduleUpdatedLabel = scheduleFreshness
        ? new Date(scheduleFreshness).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
        : '';

    // ── GPS / Distance Filter ─────────────────────────────────────────────
    // [P1-B FIX] Moved above clearFilters — useState setters must be declared before
    // being referenced in non-hook code (clearFilters calls setDistanceFilter at runtime).


    const clearFilters = () => {
        setSelectedState(null);
        setSelectedType('');
        setSelectedBuyin(BUYIN_RANGES[0]);
        setSelectedGameType('all');
        setMinGuaranteed('');
        setSortBy('start_time');
        setSearchQuery('');
        setDebouncedSearch('');
        setSelectedDate(null);
        setDistanceFilter(manualOnly() && savedDiscovery() ? String(savedDiscovery().radius) : 'all');
        setLateRegOpenOnly(false);
        setTonightOnly(false);
        setFormatFilter('all');
        setGradeFilter('all');
        setTimeSlotFilter('all');
        setValueOnly(false);
        setVisibleCount(firstPage());
    };

    // Request GPS — triggered when user picks a distance
    const origin = useOriginPicker(userLocation, point => {
        setUserLocation(point);
        setDistanceFilter(String(point.radius));
    }, distanceFilter === 'all' ? undefined : distanceFilter);
    const handleDistanceChange = (val) => {
        if (manualOnly()) origin.rememberRadius(val);
        setDistanceFilter(val);
        if (val === 'all' || userLocation) return;
        if (manualOnly()) { origin.open(); return; }
        if (!manualOnly() && typeof navigator !== 'undefined' && navigator.geolocation) {
            setGpsStatus('requesting');
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                    setGpsStatus('granted');
                },
                () => {
                    setGpsStatus('denied');
                },
                { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
            );
        } else {
            setGpsStatus('denied');
        }
    };

    // Needs a start.
    const driveSort = (sortBy !== 'start_time' ? sortBy : smartSearchParsed?.sortBy) === 'worth_the_drive';
    const chooseSort = (value) => {
        setSortBy(value);
        if (value === 'worth_the_drive' && !userLocation) handleDistanceChange('150');
    };

    // Auto-request GPS on mount (silent — just pre-fetches for when user picks a distance)
    useEffect(() => {
        const scope = savedDiscovery();
        if (!scope && manualOnly()) return;
        if (scope) {
            setUserLocation(scope);
            setDistanceFilter(manualOnly() ? String(scope.radius) : new URLSearchParams(window.location.search).get('distance') || String(scope.radius));
            return;
        }

        if (typeof navigator === 'undefined' || !navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                setGpsStatus('granted');
            },
            () => setGpsStatus('denied'),
            { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
        );
    }, []);

    // Still enterable means near the player.
    useEffect(() => {
        if (tonightOnly && userLocation) setDistanceFilter((miles) => (miles === 'all' ? '50' : miles));
    }, [tonightOnly, userLocation]);

    // [DT1+DT5 FIX] useMemo prevents re-sorting on unrelated state changes (calendarOpen, menuOpen, etc.)
    // [DT5] Pre-compute distance Map once — avoids O(2N) haversine calls (filter pass + sort pass)
    const sortedTournaments = useMemo(() => {
        let list = [...tournaments];
        if (formatFilter !== 'all') list = list.filter(t => matchesTournamentFormat(t, formatFilter));
        if (selectedGameType && selectedGameType !== 'all') {
            const gLower = selectedGameType.toLowerCase();
            list = list.filter(t => String(t.game_type || '').toLowerCase().includes(gLower));
        }
        if (minGuaranteed) {
            const minG = Number(minGuaranteed);
            if (Number.isFinite(minG) && minG > 0) {
                list = list.filter(t => Number(t.guaranteed || 0) >= minG);
            }
        }
        if (lateRegOpenOnly) {
            list = list.filter((t) => {
                const win = describeLateRegWindow(t, t.timezone, viewerNow);
                // Level-based windows cannot account for breaks or delays.
                return !win?.estimated && (win?.status === 'late_reg_open' || win?.status === 'open');
            });
        }
        if (timeSlotFilter !== 'all') {
            list = list.filter((t) => {
                const mins = parseTimeToMinutes(t.start_time);
                if (!Number.isFinite(mins) || mins >= 9999) return false;
                if (timeSlotFilter === 'morning') return mins < 720;
                if (timeSlotFilter === 'afternoon') return mins >= 720 && mins < 1020;
                if (timeSlotFilter === 'nightly') return mins >= 1020;
                return true;
            });
        }
        const distanceMap = new Map();
        if (distanceFilter !== 'all' && !userLocation) return [];
        if (distanceFilter !== 'all' && userLocation) {
            // Compute all distances once
            list.forEach(t => {
                if (t.latitude && t.longitude) {
                    distanceMap.set(t, haversine(userLocation.lat, userLocation.lng, parseFloat(t.latitude), parseFloat(t.longitude)));
                }
            });
            const maxMiles = parseInt(distanceFilter, 10);
            list = list.filter(t => {
                if (!distanceMap.has(t)) return false;
                return distanceMap.get(t) <= maxMiles;
            });
        }
        if (gradeFilter === 'A') {
            list = list.filter((t) => (gradeTournamentStructure(t)?.score ?? 0) >= 85);
        } else if (gradeFilter === 'B') {
            list = list.filter((t) => (gradeTournamentStructure(t)?.score ?? 0) >= 70);
        }
        if (valueOnly) {
            list = list.filter((t) => {
                const gtd = Number(t.guaranteed || 0);
                const buyin = Number(t.buy_in || 0);
                const ratio = buyin > 0 && gtd > 0 ? gtd / buyin : 0;
                const score = gradeTournamentStructure(t)?.score ?? 0;
                return ratio >= 40 || score >= 80 || (gtd >= 5000 && buyin > 0 && buyin <= 200);
            });
        }
        const effectiveSortBy = sortBy !== 'start_time' ? sortBy : (smartSearchParsed?.sortBy || 'start_time');
        if (effectiveSortBy === 'guaranteed_desc') {
            list.sort((a, b) => (Number(b.guaranteed || 0) - Number(a.guaranteed || 0)) || (parseTimeToMinutes(a.start_time) - parseTimeToMinutes(b.start_time)));
        } else if (effectiveSortBy === 'structure_desc') {
            list.sort((a, b) => ((gradeTournamentStructure(b)?.score ?? 0) - (gradeTournamentStructure(a)?.score ?? 0)) || (parseTimeToMinutes(a.start_time) - parseTimeToMinutes(b.start_time)));
        } else if (effectiveSortBy === 'worth_the_drive') {
            list = rankByDrive(list, userLocation, viewerNow || new Date());
        } else if (effectiveSortBy === 'buyin_asc') {
            list.sort((a, b) => (Number(a.buy_in || 999999) - Number(b.buy_in || 999999)) || (parseTimeToMinutes(a.start_time) - parseTimeToMinutes(b.start_time)));
        } else if (effectiveSortBy === 'buyin_desc') {
            list.sort((a, b) => (Number(b.buy_in || 0) - Number(a.buy_in || 0)) || (parseTimeToMinutes(a.start_time) - parseTimeToMinutes(b.start_time)));
        } else if (distanceFilter !== 'all' && userLocation) {
            list.sort((a, b) => (distanceMap.get(a) ?? 99999) - (distanceMap.get(b) ?? 99999));
        } else {
            list.sort((a, b) => parseTimeToMinutes(a.start_time) - parseTimeToMinutes(b.start_time));
        }
        if (tonightOnly) {
            const shown = new Set(list);
            return playingToday(list, '', Number(viewerNow) || Date.now()).map(({ row }) => row).filter((row) => shown.has(row));
        }
        return list;
    }, [tournaments, tonightOnly, distanceFilter, userLocation, selectedGameType, minGuaranteed, sortBy, lateRegOpenOnly, viewerNow, smartSearchParsed, formatFilter, gradeFilter, timeSlotFilter, valueOnly]);
    const filteredTournaments = sortedTournaments;
    const activeDemandStateCode = selectedState?.abbr || smartSearchParsed?.stateCode || '';
    const activeDemandStateName = selectedState?.name || (activeDemandStateCode && US_STATES_BY_CODE[activeDemandStateCode]) || '';
    const activeDemandCity = filteredTournaments[0]?.city || '';

    useEffect(() => {
        setVisibleCount(firstPage());
    }, [selectedDay, selectedState, selectedType, selectedBuyin, selectedGameType, minGuaranteed, sortBy, debouncedSearch, lateRegOpenOnly, tonightOnly, formatFilter, gradeFilter, timeSlotFilter, valueOnly, distanceFilter]);

    const top3CompareHref = useMemo(() => {
        const ids = [];
        for (const t of sortedTournaments) {
            const vid = t?.venue_id != null && /^\d+$/.test(String(t.venue_id)) ? String(t.venue_id) : null;
            if (vid && !ids.includes(vid)) {
                ids.push(vid);
                if (ids.length >= 3) break;
            }
        }
        return ids.length >= 2
            ? `/hub/poker-near-me/compare?mode=tournaments&venues=${encodeURIComponent(ids.join(','))}`
            : '/hub/poker-near-me/compare?mode=tournaments';
    }, [sortedTournaments]);

    // A calendar provider must never receive a player's location or free-text search.
    // A narrowed feed follows only the public event IDs shown when subscribing.
    const narrowedFeed = distanceFilter !== 'all' || selectedDate || selectedType || searchQuery || debouncedSearch ||
        selectedBuyin.min !== null || selectedBuyin.max !== null || selectedGameType !== 'all' || minGuaranteed ||
        lateRegOpenOnly || tonightOnly || formatFilter !== 'all' || gradeFilter !== 'all' || timeSlotFilter !== 'all' || valueOnly;
    const exactSelection = narrowedFeed && !loading && !error && searchQuery.trim() === debouncedSearch.trim()
        ? tournamentSelectionQuery(sortedTournaments) : null;
    const subscriptionHref = narrowedFeed
        ? (exactSelection ? `webcal://smarter.poker/api/poker/calendar-feed?day=all&${exactSelection}` : null)
        : `webcal://smarter.poker/api/poker/calendar-feed?${selectedState ? `state=${encodeURIComponent(selectedState.abbr)}&` : ''}day=${encodeURIComponent((selectedDay || 'all').toLowerCase())}`;

    const handleExportPlanIcs = useCallback(() => {
        if (typeof window === 'undefined' || !plannedEvents.length) return;
        const now = new Date();
        const dtstamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
        if (plannedEvents.some(p => privateCalendarEntry(p) || !calendarDay(p?.event_date))) {
            setPlanNotice('Choose Dated Public Tournaments To Export Your Plan.');
            return;
        }
        setPlanNotice('');
        const nextYmd = (iso) => {
            const [y, m, d] = iso.split('-').map(Number);
            const dt = new Date(Date.UTC(y, m - 1, d + 1));
            return `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(dt.getUTCDate()).padStart(2, '0')}`;
        };
        const escIcs = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/[\r\n]+/g, ' ').replace(/,/g, '\\,').replace(/;/g, '\\;');
        const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Smarter.Poker//Daily Session Plan//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
        plannedEvents.forEach(p => {
            const rawDate = calendarDay(p.event_date);
            const start = calendarStart(p);
            lines.push('BEGIN:VEVENT');
            lines.push(`UID:sp-plan-${encodeURIComponent(planEventKey(p))}@smarter.poker`);
            lines.push(`DTSTAMP:${dtstamp}`);
            lines.push('STATUS:' + calendarStatus(p));
            if (start) lines.push(`DTSTART;TZID=${start.zone}:${start.local}`);
            else {
                lines.push(`DTSTART;VALUE=DATE:${rawDate.replace(/-/g, '')}`);
                lines.push(`DTEND;VALUE=DATE:${nextYmd(rawDate)}`);
            }
            lines.push(`SUMMARY:${escIcs(`${p.tournament_name || 'Daily Tournament'} (${p.start_time || 'TBD'})`)}`);
            lines.push(`LOCATION:${escIcs(p.venue_name || '')}`);
            lines.push(`DESCRIPTION:${escIcs(`Buy-In $${p.buy_in || 0}${p.guaranteed ? ` | GTD $${p.guaranteed}` : ''}`)}`);
            lines.push('END:VEVENT');
        });
        lines.push('END:VCALENDAR');
        const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'smarter-poker-session-plan.ics';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, [plannedEvents]);

    const handleExportCsv = useCallback(() => {
        if (typeof window === 'undefined' || !Array.isArray(sortedTournaments) || sortedTournaments.length === 0) return;
        const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const header = ['Start Time', 'Venue', 'City', 'State', 'Tournament', 'Game', 'Buy-In', 'Guaranteed', 'Bounty', 'Starting Stack', 'Level Minutes', 'Late Reg', 'Rebuy/Addon', 'Structure Sheet URL', 'Timezone'];
        const rows = sortedTournaments.slice(0, 1000).map((t) => [
            t.start_time, t.venue_name, t.city, t.state, t.tournament_name, t.game_type,
            t.buy_in, t.guaranteed, t.bounty_amount, t.starting_stack, t.level_duration_minutes,
            t.late_registration, t.rebuy_addon, t.structure_sheet_url, t.timezone || t.venue_timezone,
        ].map(esc).join(','));
        const csv = [header.map(esc).join(','), ...rows].join('\r\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `smarter-poker-daily-tournaments-${(selectedDay || 'schedule').toLowerCase()}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, [sortedTournaments, selectedDay]);
    const scheduleSchema = useMemo(
        () => buildDailyTournamentSchema(sortedTournaments, scheduleMeta?.generatedAt || scheduleFreshness),
        [scheduleFreshness, scheduleMeta?.generatedAt, sortedTournaments]
    );

    // [DT3 FIX] today memoized — was computed + mutated on every render
    const today = useMemo(() => {
        if (!viewerNow) return null;
        const d = new Date(viewerNow); d.setHours(0,0,0,0); return d;
    }, [viewerNow]);
    const calDays = useCallback(() => {
        const { year, month } = calendarMonth;
        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        return { firstDay, daysInMonth, year, month };
    }, [calendarMonth]);

    function toDateStr(year, month, day) {
        return `${year}-${String(month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    }

    function handleCalendarDateClick(dateStr) {
        setViewerNow(new Date());
        const d = new Date(dateStr + 'T12:00:00');
        const dayName = DAYS[d.getDay()];
        setSelectedDate(dateStr);
        setSelectedDay(dayName);
        setTonightOnly(false);
        setCalendarOpen(false);
    }

    return (
        <>
            <SEOHead
                title="Daily Poker Tournaments - Compete Every Day"
                description="Live poker tournaments running today at US casino poker rooms and card rooms. Compare start times, buy-ins, guarantees, and daily schedules by state."
                canonical="/hub/daily-tournaments"
                markdownUrl="https://smarter.poker/hub/daily-tournaments.md"
                ogImage="https://smarter.poker/api/og/tool-card?tool=pnm&title=Daily%20Live%20Poker%20Tournaments&statLabel=SCHEDULE&statValue=UPDATED%20DAILY"
            >

                <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
                <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializePokerJsonLd(scheduleSchema) }} />
                <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializePokerJsonLd({
                    '@context': 'https://schema.org',
                    '@graph': normalizeJsonLdGraph([
                        datasetSchema({
                            path: '/hub/daily-tournaments',
                            name: 'Smarter.Poker Daily Live Poker Tournaments Directory Dataset',
                            description: `Recurring Weekly Live Poker Tournament Schedules Across ${VENUE_COUNT_LABEL} US Cardrooms Including Buy-Ins, Starting Stacks, Blind Levels, And Guarantees.`,
                            keywords: ['Daily Poker Tournaments', 'Live Poker Schedules', 'Casino Poker Tournaments', 'Guaranteed Poker Prize Pools'],
                            variableMeasured: ['Tournament Buy-In', 'Guaranteed Prize Pool', 'Starting Chip Stack', 'Blind Level Duration'],
                        }),
                        faqSchema(DAILY_TOURNAMENTS_FAQS, '/hub/daily-tournaments'),
                        breadcrumbSchema([
                            ['Home', '/'],
                            ['Poker Near Me', '/hub/poker-near-me/lobby'],
                            ['Daily Tournaments', '/hub/daily-tournaments'],
                        ]),
                    ].filter(Boolean)),
                }) }} />

            </SEOHead>

            <div className="dt-page">
                {/* Space Background */}
                <div className="space-bg"></div>
                <div className="space-overlay"></div>

                <SkipToMainLink targetId="main-content" />
                <UniversalHeader pageDepth={1} onMenuClick={() => setMenuOpen(true)} onBackClick={() => {
                    router.back();
                }} />
                <PokerNearMeFamilyNav />
                <HamburgerMenu
                    isOpen={menuOpen}
                    onClose={() => setMenuOpen(false)}
                    direction="right"
                    theme="dark"
                    menuItems={menuConfig.menuItems}
                    bottomLinks={menuConfig.bottomLinks}
                />

                {/* Page Header — Title left, Search right */}
                <main id="main-content" aria-labelledby="daily-tournaments-heading">
                <div className="smarterdesign pnm-sd-top">
                    <PnmImageHeader route="daily-tournaments" titleId="daily-tournaments-heading" />
                </div>
                <div className="dt-header">
                    <div className="dt-header-left">
                        <span className="subtitle">{scheduleCountLabel}</span>
                        <div className={`dt-source-state dt-source-state--${scheduleState}`} role="status" aria-live="polite" data-source-state={scheduleState}>
                            <span className="dt-source-state__signal" aria-hidden="true" />
                            <span>{scheduleStatusLabel}</span>
                            {scheduleFreshness && (
                                <time dateTime={scheduleFreshness}>
                                    Updated {scheduleUpdatedLabel}
                                </time>
                            )}
                        </div>
                    </div>
                    <div className="dt-header-right">
                        <form role="search" className="pnm-search-box" style={{ position: 'relative' }} onSubmit={(e) => { e.preventDefault(); setDebouncedSearch(searchQuery); }}>
                            <label htmlFor="venue-search" className="dt-sr-only">Search Tournaments By Venue</label>
                            <PokerNearMeConsoleIcon name="search" className="dt-search-icon" />
                            <input
                                type="text"
                                id="venue-search"
                                className="dt-search-input"
                                placeholder="Search venues"
                                value={searchQuery}
                                onChange={(e) => handleSearchChange(e.target.value)}
                                autoComplete="off"
                                spellCheck={false}
                                onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); handleSearchChange(''); } }}
                            />
                        </form>
                    </div>
                </div>

                {/* Day Selector + Calendar Button */}
                <div className="day-selector">
                    <div className="day-tabs-row">
                        <div className="day-tabs">
                            {DAYS.map(day => {
                                // Find the upcoming date for this day-of-week
                                const todayIdx = viewerNow?.getDay();
                                const dayIdx = DAYS.indexOf(day);
                                let daysAhead = dayIdx - todayIdx;
                                if (daysAhead < 0) daysAhead += 7;
                                const tabDate = viewerNow ? new Date(viewerNow) : null;
                                if (tabDate) tabDate.setDate(tabDate.getDate() + daysAhead);
                                const tabDateStr = tabDate ? toDateStr(tabDate.getFullYear(), tabDate.getMonth(), tabDate.getDate()) : null;
                                const isActive = selectedDate
                                    ? selectedDate === tabDateStr
                                    : selectedDay === day;
                                const isToday = !!viewerNow && daysAhead === 0;
                                return (
                                    <button
                                        key={day}
                                        className={`day-tab ${isActive ? 'active' : ''}`}
                                        onClick={() => {
                                            setViewerNow(new Date());
                                            setSelectedDay(day);
                                            setTonightOnly(false);
                                            setSelectedDate(null);
                                        }}
                                        aria-pressed={isActive}
                                    >
                                        {isToday && <span className="day-today-dot" />}
                                        <span className="day-short">{day.substring(0, 3)}</span>
                                        <span className="day-full">{day}</span>
                                    </button>
                                );
                            })}
                        </div>
                        <button
                            className="calendar-btn"
                            disabled={!calendarMonth}
                            onClick={() => { setViewerNow(new Date()); setCalendarOpen(true); }}
                            aria-label="Browse by calendar date"
                            aria-haspopup="dialog"
                            title="Browse by calendar date"
                        >
                            <CalendarLuc size={18} aria-hidden />
                            <span>Calendar</span>
                        </button>
                    </div>
                    {selectedDate && (
                        <div className="selected-date-banner">
                            Showing Schedule For: <strong>{new Date(selectedDate + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}</strong>
                            <button onClick={() => setSelectedDate(null)} className="clear-date-btn" aria-label="Back to week view"><XLuc size={12} aria-hidden /> Back To Week</button>
                        </div>
                    )}
                </div>

                {/* Calendar Modal */}
                {calendarOpen && (() => {
                    const { firstDay, daysInMonth, year, month } = calDays();
                    const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
                    const calCells = [];
                    for (let i = 0; i < firstDay; i++) calCells.push(null);
                    for (let d = 1; d <= daysInMonth; d++) calCells.push(d);
                    const maxDate = new Date(); maxDate.setDate(maxDate.getDate() + 365);
                    return (
                        <div className="cal-overlay" onClick={() => setCalendarOpen(false)}>
                            <div className="cal-modal" role="dialog" aria-modal="true" aria-labelledby="cal-modal-title" onClick={e => e.stopPropagation()}>
                                <div className="cal-nav">
                                    <button className="cal-nav-btn" aria-label="Previous month" onClick={() => setCalendarMonth(m => {
                                        if (m.month === 0) return { year: m.year - 1, month: 11 };
                                        return { year: m.year, month: m.month - 1 };
                                    })}><ChevLeft size={18} aria-hidden /></button>
                                    <span className="cal-month-label" id="cal-modal-title">{MONTH_NAMES[month]} {year}</span>
                                    <button className="cal-nav-btn" aria-label="Next month" onClick={() => setCalendarMonth(m => {
                                        if (m.month === 11) return { year: m.year + 1, month: 0 };
                                        return { year: m.year, month: m.month + 1 };
                                    })}><ChevRight size={18} aria-hidden /></button>
                                    <button className="cal-close-btn" aria-label="Close calendar" onClick={() => setCalendarOpen(false)}><XLuc size={16} aria-hidden /></button>
                                </div>
                                <div className="cal-weekdays">
                                    {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => <div key={d} className="cal-wd">{d}</div>)}
                                </div>
                                <div className="cal-grid">
                                    {calCells.map((d, i) => {
                                        if (!d) return <div key={`e-${i}`} className="cal-cell empty" />;
                                        const dateStr = toDateStr(year, month, d);
                                        const cellDate = new Date(dateStr + 'T12:00:00');
                                        const isPast = cellDate < today;
                                        const isFuture = cellDate > maxDate;
                                        const isSelected = selectedDate === dateStr;
                                        const isToday2 = dateStr === toDateStr(today.getFullYear(), today.getMonth(), today.getDate());
                                        return (
                                            <button
                                                key={dateStr}
                                                className={`cal-cell ${isPast || isFuture ? 'disabled' : ''} ${isSelected ? 'selected' : ''} ${isToday2 ? 'today' : ''}`}
                                                disabled={isPast || isFuture}
                                                aria-pressed={isSelected}
                                                aria-label={`${MONTH_NAMES[month]} ${d}, ${year}${isToday2 ? ' (today)' : ''}`}
                                                onClick={() => handleCalendarDateClick(dateStr)}
                                            >
                                                {d}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    );
                })()}

                {/* Top Level Filters Command Bar — centered dropdowns only, no search here */}
                <div className="pnm-top-filters">
                    <div className="filters-dropdown-group" data-all={allFilters}>
                        <button type="button" className="pnm-filter-select pnm-filter-toggle dt-all-filters" aria-expanded={allFilters} onClick={() => setAllFilters((v) => !v)}>
                            {allFilters ? 'Fewer Filters' : 'All Filters'}
                        </button>
                        <label htmlFor="dt-state-filter" className="dt-sr-only">State</label>
                        <select id="dt-state-filter" className="pnm-filter-select" value={selectedState ? selectedState.abbr : ''} onChange={(e) => {
                            const st = stateOptions.find(s => s.abbr === e.target.value);
                            setSelectedState(st || null);
                        }}>
                            <option value="">All States</option>
                            {stateOptions.map(state => (
                                <option key={state.abbr} value={state.abbr}>{state.name}</option>
                            ))}
                        </select>

                        <label htmlFor="dt-type-filter" className="dt-sr-only">Venue Type</label>
                        <select id="dt-type-filter" className="pnm-filter-select" value={selectedType} onChange={(e) => setSelectedType(e.target.value)}>
                            {VENUE_TYPES.map(type => (
                                <option key={type.value} value={type.value}>{type.label}</option>
                            ))}
                        </select>

                        <TournamentFormatSelect className="pnm-filter-select" value={formatFilter} onChange={setFormatFilter} />
                        <label htmlFor="dt-buyin-filter" className="dt-sr-only">Buy-In Range</label>
                        <select id="dt-buyin-filter" className="pnm-filter-select" value={selectedBuyin.label} onChange={(e) => {
                            const range = BUYIN_RANGES.find(r => r.label === e.target.value);
                            setSelectedBuyin(range || BUYIN_RANGES[0]);
                        }}>
                            {BUYIN_RANGES.map((range, i) => (
                                <option key={i} value={range.label}>{range.label}</option>
                            ))}
                        </select>

                        <label htmlFor="dt-game-filter" className="dt-sr-only">Game Type</label>
                        <select id="dt-game-filter" className="pnm-filter-select" value={selectedGameType} onChange={(e) => setSelectedGameType(e.target.value)}>
                            <option value="all">All Games</option>
                            <option value="nlh">NLH</option>
                            <option value="plo">PLO</option>
                            <option value="mixed">Mixed</option>
                            <option value="horse">HORSE</option>
                        </select>

                        <label htmlFor="dt-gtd-filter" className="dt-sr-only">Guaranteed Prize Pool</label>
                        <select id="dt-gtd-filter" className="pnm-filter-select" value={minGuaranteed} onChange={(e) => setMinGuaranteed(e.target.value)}>
                            <option value="">Any Guarantee</option>
                            <option value="1">Guaranteed Only</option>
                            <option value="5000">$5K+ GTD</option>
                            <option value="10000">$10K+ GTD</option>
                            <option value="25000">$25K+ GTD</option>
                        </select>

                        <label htmlFor="dt-sort-filter" className="dt-sr-only">Sort Tournaments</label>
                        <select id="dt-sort-filter" className="pnm-filter-select" value={sortBy} onChange={(e) => chooseSort(e.target.value)}>
                            <option value="start_time">Sort: Start Time</option>
                            <option value="guaranteed_desc">Sort: Highest GTD</option>
                            <option value="buyin_asc">Sort: Lowest Buy-In</option>
                            <option value="buyin_desc">Sort: Highest Buy-In</option>
                            <option value="structure_desc">Sort: Best Structure</option>
                            <option value="worth_the_drive">Sort: Worth The Drive</option>
                        </select>

                        <button
                            type="button"
                            className="pnm-filter-select pnm-filter-toggle"
                            data-testid="playing-tonight-filter-btn"
                            aria-pressed={tonightOnly ? 'true' : 'false'}
                            onClick={() => {
                                setSelectedDate(null);
                                setSelectedDay(DAYS[new Date().getDay()]);
                                setViewerNow(new Date());
                                setTonightOnly((prev) => !prev);
                            }}
                        >
                            {tonightOnly ? 'Still Enterable Today: On' : 'Still Enterable Today'}
                        </button>
                        <button
                            type="button"
                            className="pnm-filter-select pnm-filter-toggle"
                            data-testid="late-reg-open-filter-btn"
                            aria-pressed={lateRegOpenOnly ? 'true' : 'false'}
                            onClick={() => setLateRegOpenOnly((prev) => !prev)}
                        >
                            {lateRegOpenOnly ? 'Late Reg Open: On' : 'Late Reg Open Now'}
                        </button>

                        <label htmlFor="dt-distance-filter" className="dt-sr-only">Distance</label>
                        <select
                            id="dt-distance-filter"
                            className="pnm-filter-select"
                            value={distanceFilter}
                            onChange={(e) => handleDistanceChange(e.target.value)}
                            title={gpsStatus === 'denied' ? 'Location access denied - enable in browser settings' : ''}
                        >
                            {(!origin.manual || !userLocation) && <option value="all">Any Distance</option>}
                            <option value="25">Within {formatRadiusOption(25, distanceUnit) || '25 Mi'}</option>
                            <option value="10">Within 10 Miles</option>
                            <option value="150">Within 150 Miles</option>
                            <option value="50">Within {formatRadiusOption(50, distanceUnit) || '50 Mi'}</option>
                            <option value="100">Within {formatRadiusOption(100, distanceUnit) || '100 Mi'}</option>
                            {(!origin.manual || !userLocation) && <option value="250">Within {formatRadiusOption(250, distanceUnit) || '250 Mi'}</option>}
                        </select>
                        {origin.picker}
                        {origin.manual && <button type="button" className="pnm-console-cta" onClick={origin.open}>
                            {userLocation ? 'Change Area' : 'Enter ZIP Or Drop A Pin'}
                        </button>}
                        {distanceFilter !== 'all' && !userLocation && (
                            <span role="status">Choose An Area To See Matches, Or Choose Any Distance.</span>
                        )}

                        <label htmlFor="dt-time-slot-filter" className="dt-sr-only">Time Of Day</label>
                        <select
                            id="dt-time-slot-filter"
                            data-testid="daily-time-slot-filter"
                            className="pnm-filter-select"
                            value={timeSlotFilter}
                            onChange={(e) => setTimeSlotFilter(e.target.value)}
                        >
                            <option value="all">All Start Times</option>
                            <option value="morning">Morning (Before 12 PM)</option>
                            <option value="afternoon">Afternoon (12 PM - 5 PM)</option>
                            <option value="nightly">Nightly (5 PM+)</option>
                        </select>

                        <label htmlFor="dt-grade-filter" className="dt-sr-only">Structure Grade</label>
                        <select
                            id="dt-grade-filter"
                            data-testid="daily-grade-filter"
                            className="pnm-filter-select"
                            value={gradeFilter}
                            onChange={(e) => setGradeFilter(e.target.value)}
                        >
                            <option value="all">All Structures</option>
                            <option value="A">Grade A+ / A Deepstack</option>
                            <option value="B">Grade B &amp; Better</option>
                        </select>

                        <button
                            type="button"
                            className={`pnm-filter-select${valueOnly ? ' is-active' : ''}`}
                            data-testid="daily-value-filter-btn"
                            aria-pressed={valueOnly ? 'true' : 'false'}
                            onClick={() => setValueOnly((v) => !v)}
                        >
                            {valueOnly ? 'High-Value Watch On' : 'High-Value / Overlay Watch'}
                        </button>

                        <button
                            type="button"
                            className="pnm-filter-select"
                            data-testid="daily-export-csv-btn"
                            onClick={handleExportCsv}
                            disabled={!sortedTournaments.length}
                        >
                            Export CSV
                        </button>

                        <PrintScheduleButton label="Print Schedule" />

                        <Link href={top3CompareHref} legacyBehavior>
                            <a className="pnm-filter-select dt-subscribe-link" data-testid="daily-compare-top3-link">
                                Compare Top 3
                            </a>
                        </Link>

                        {subscriptionHref ? (
                            <a href={subscriptionHref} className="pnm-filter-select dt-subscribe-link"
                                data-testid="daily-webcal-subscribe-link">
                                {narrowedFeed ? 'Subscribe To These Events' : 'Subscribe Calendar'}
                            </a>
                        ) : !loading && sortedTournaments.length > 0 ? (
                            <span role="status" className="dt-plan-note">Add Up To 12 Dated Public Events To Your Plan To Subscribe.</span>
                        ) : null}

                        {(searchQuery || selectedState || selectedType || selectedBuyin.min !== null || selectedBuyin.max !== null || selectedGameType !== 'all' || minGuaranteed || sortBy !== 'start_time' || distanceFilter !== 'all' || lateRegOpenOnly || formatFilter !== 'all' || gradeFilter !== 'all' || timeSlotFilter !== 'all' || valueOnly) ? (
                            <button className="pnm-filter-select pnm-clear-btn" onClick={clearFilters}>
                                Clear
                            </button>
                        ) : null}
                    </div>
                </div>

                {/* Main Layout */}

                <div className="dt-layout">
                    

                    {/* Center - Tournament Cards */}
                    <div className="tournament-feed">
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px' }}>
                            <button
                                type="button"
                                data-testid="daily-save-radar-btn"
                                onClick={handleSaveDefaultRadar}
                                style={{ minHeight: '44px', padding: '0 12px', borderRadius: '8px', border: '1px solid rgba(56,189,248,0.35)', background: 'rgba(15,23,42,0.85)', color: '#bae6fd', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                            >
                                {radarSavedToast ? 'Default Poker Radar Saved' : 'Save As Default Radar'}
                            </button>
                            <span role="status" aria-live="polite" style={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>
                                {loading ? 'Loading Daily Tournaments' : `${sortedTournaments.length.toLocaleString()} Daily Tournaments Shown`}
                            </span>
                        </div>
                        {!liveSwrData && offlineDailyFallback && (
                            <VenueOfflineBanner
                                cachedAt={offlineDailyFallback.cachedAt}
                                entityLabel="Daily Schedule"
                                stateCode={selectedState?.abbr || null}
                                onRetry={() => refreshTournaments()}
                            />
                        )}
                        {(() => {
                            const holidayWarn = viewerNow ? detectHolidayScheduleWarning(viewerNow) : null;
                            if (!holidayWarn) return null;
                            return (
                                <div data-testid="holiday-schedule-warning" role="note" style={{ marginBottom: '12px', padding: '10px 14px', borderRadius: '10px', border: '1px solid rgba(56, 189, 248, 0.35)', background: 'rgba(15, 23, 42, 0.85)', color: '#e0f2fe', fontSize: '13px' }}>
                                    <strong>{holidayWarn.holiday}:</strong> {holidayWarn.message}
                                </div>
                            );
                        })()}
                        {sharedPreview && (
                            <section aria-label="Shared Plan Preview">
                                <strong>Shared Plan · Review Before Saving</strong>
                                <ul>{sharedPreview.map((event, index) => (
                                    <li key={index}>{event.event_date} · {event.venue_name} · {event.tournament_name} {event.start_time}</li>
                                ))}</ul>
                                <button type="button" className="pnm-filter-select" onClick={() => {
                                    const events = [...new Map([...sharedPreview, ...plannedEvents].map(p => [planEventKey(p), p])).values()];
                                    if (events.length > 12) {
                                        setPlanNotice('Remove Some Events First. Plans Hold Up To 12 Events.');
                                        return;
                                    }
                                    try {
                                        window.localStorage.setItem('sp_pnm_daily_plan_v1', JSON.stringify(events));
                                        setPlannedEvents(events);
                                        syncCloudPlan(events);
                                        setPlanNotice('Shared Events Saved To Your Plan.');
                                        setSharedPreview(null);
                                    } catch { setPlanNotice('Cannot Save This Plan On Your Device.'); }
                                }}>Add To My Plan</button>
                                <button type="button" className="pnm-filter-select" onClick={() => setSharedPreview(null)}>Dismiss</button>
                            </section>
                        )}
                        {planNotice && <p role="status">{planNotice}</p>}
                            {plannedEvents.length > 0 && (
                            <section
                                aria-label="Tonight's Tournament Plan"
                                data-testid="daily-session-plan-tray"
                                style={{
                                    marginBottom: '14px',
                                    padding: '12px 14px',
                                    borderRadius: '10px',
                                    border: '1px solid rgba(56, 189, 248, 0.35)',
                                    background: 'rgba(15, 23, 42, 0.9)',
                                    color: '#f8fafc',
                                }}
                            >
                                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                                    <div>
                                        <strong style={{ fontSize: '14px' }}>My Session Plan ({plannedEvents.length})</strong>
                                        <span style={{ marginLeft: '10px', fontSize: '13px', color: '#38bdf8', fontWeight: 700 }}>
                                            Total Buy-Ins: ${plannedEvents.reduce((s, p) => s + (p.buy_in || 0), 0).toLocaleString()}
                                        </span>
                                        {plannedEvents.some((p) => p.guaranteed > 0) && (
                                            <span style={{ marginLeft: '10px', fontSize: '13px', color: '#78c2ff', fontWeight: 700 }}>
                                                Combined GTD: ${plannedEvents.reduce((s, p) => s + (p.guaranteed || 0), 0).toLocaleString()}
                                            </span>
                                        )}
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                                        <a
                                            href={`/api/og/plan-card?title=${encodeURIComponent(`My ${plannedEvents.length}-Event Poker Plan`)}&venue=${encodeURIComponent(plannedEvents[0]?.venue_name || 'Live US Poker Rooms')}&buyin=${encodeURIComponent(`$${plannedEvents.reduce((s, p) => s + (p.buy_in || 0), 0).toLocaleString()}`)}&events=${encodeURIComponent(plannedEvents.slice(0, 4).map((p) => `${p.start_time || 'TBD'} ${p.venue_name} ($${p.buy_in || 0})`).join('|'))}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            data-testid="daily-plan-share-card"
                                            style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 12px', borderRadius: '8px', background: '#0369a1', color: '#ffffff', fontSize: '12px', fontWeight: 700, textDecoration: 'none' }}
                                        >
                                            Share Session Card
                                        </a>
                                        <a
                                            href={`/api/og/plan-card?title=${encodeURIComponent(`My ${plannedEvents.length}-Event Poker Plan`)}&venue=${encodeURIComponent(plannedEvents[0]?.venue_name || 'Live US Poker Rooms')}&buyin=${encodeURIComponent(`$${plannedEvents.reduce((s, p) => s + (p.buy_in || 0), 0).toLocaleString()}`)}&events=${encodeURIComponent(plannedEvents.slice(0, 6).map((p) => `${p.start_time || 'TBD'} ${p.venue_name} ($${p.buy_in || 0})`).join('|'))}&format=mobile`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            data-testid="daily-plan-mobile-card"
                                            style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 12px', borderRadius: '8px', border: '1px solid rgba(56,189,248,0.45)', background: 'rgba(15,23,42,0.85)', color: '#7dd3fc', fontSize: '12px', fontWeight: 700, textDecoration: 'none' }}
                                        >
                                            Pocket Card (9:16)
                                        </a>
                                        <button
                                            type="button"
                                            data-testid="daily-plan-copy-link"
                                            onClick={handleCopyPlanLink}
                                            style={{ minHeight: '44px', padding: '0 12px', borderRadius: '8px', border: '1px solid rgba(56,189,248,0.4)', background: 'rgba(15,23,42,0.85)', color: '#e0f2fe', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                                        >
                                            {planLinkCopied ? 'Plan Link Copied' : 'Copy Plan Link'}
                                        </button>
                                        <button
                                            type="button"
                                            data-testid="daily-plan-export-ics"
                                            onClick={handleExportPlanIcs}
                                            style={{ minHeight: '44px', padding: '0 12px', borderRadius: '8px', border: '1px solid rgba(56,189,248,0.4)', background: 'rgba(15,23,42,0.85)', color: '#e0f2fe', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                                        >
                                            Export Plan ICS
                                        </button>
                                        <button
                                            type="button"
                                            data-testid="daily-plan-save-offline-btn"
                                            onClick={handleSavePlanOffline}
                                            style={{ minHeight: '44px', padding: '0 12px', borderRadius: '8px', border: '1px solid rgba(120,194,255,0.4)', background: 'rgba(15,23,42,0.85)', color: '#cbe8ff', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                                        >
                                            {planOfflineSaved ? 'Plan Saved Offline' : 'Save Plan Offline'}
                                        </button>
                                        {plannedEvents[0] && (plannedEvents[0].latitude != null && plannedEvents[0].longitude != null && plannedEvents[0].latitude !== '' && plannedEvents[0].longitude !== '' && Number.isFinite(Number(plannedEvents[0].latitude)) && Number.isFinite(Number(plannedEvents[0].longitude)) && (Number(plannedEvents[0].latitude) !== 0 || Number(plannedEvents[0].longitude) !== 0) ? (
                                            <a
                                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${plannedEvents[0].latitude},${plannedEvents[0].longitude}`)}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                data-testid="daily-plan-maps-link"
                                                style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 12px', borderRadius: '8px', border: '1px solid rgba(56,189,248,0.4)', background: 'rgba(15,23,42,0.85)', color: '#bae6fd', fontSize: '12px', fontWeight: 700, textDecoration: 'none' }}
                                            >
                                                Open In Maps
                                            </a>
                                        ) : plannedEvents[0].venue_name ? (
                                            <a
                                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([plannedEvents[0].venue_name, plannedEvents[0].city, plannedEvents[0].state].filter(Boolean).join(', '))}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                data-testid="daily-plan-maps-link"
                                                style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 12px', borderRadius: '8px', border: '1px solid rgba(56,189,248,0.4)', background: 'rgba(15,23,42,0.85)', color: '#bae6fd', fontSize: '12px', fontWeight: 700, textDecoration: 'none' }}
                                            >
                                                Open In Maps
                                            </a>
                                        ) : null)}
                                        {planSelection && <a
                                            href={`webcal://smarter.poker/api/poker/calendar-feed?day=all&${planSelection}`}
                                            data-testid="daily-subscribe-feed-link"
                                            style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 12px', borderRadius: '8px', border: '1px solid rgba(56,189,248,0.4)', background: 'rgba(15,23,42,0.85)', color: '#bae6fd', fontSize: '12px', fontWeight: 700, textDecoration: 'none' }}
                                        >
                                            Subscribe Live Feed
                                        </a>}
                                        <Link
                                            href={`/hub/bankroll-manager?view=log-session&category=tournament&venue_name=${encodeURIComponent(plannedEvents[0]?.venue_name || '')}&buy_in=${encodeURIComponent(plannedEvents.reduce((s, p) => s + (p.buy_in || 0), 0))}&description=${encodeURIComponent(`Session Plan (${plannedEvents.length} Events)`)}`}
                                            legacyBehavior
                                        >
                                            <a
                                                data-testid="daily-plan-bankroll-link"
                                                style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 12px', borderRadius: '8px', border: '1px solid rgba(120,194,255,0.45)', background: 'rgba(30,72,106,0.55)', color: '#e4f3ff', fontSize: '12px', fontWeight: 700, textDecoration: 'none' }}
                                            >
                                                Track In Bankroll
                                            </a>
                                        </Link>
                                        <Link
                                            href="/hub/training/icm-calculator"
                                            legacyBehavior
                                        >
                                            <a
                                                data-testid="daily-plan-icm-link"
                                                style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 12px', borderRadius: '8px', border: '1px solid rgba(56,189,248,0.4)', background: 'rgba(15,23,42,0.85)', color: '#e0f2fe', fontSize: '12px', fontWeight: 700, textDecoration: 'none' }}
                                            >
                                                ICM / Chop Calc
                                            </a>
                                        </Link>
                                        <button
                                            type="button"
                                            onClick={clearPlannedEvents}
                                            style={{ minHeight: '44px', padding: '0 12px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: 'rgba(30,41,59,0.8)', color: '#f8fafc', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                                        >
                                            Clear Plan
                                        </button>
                                    </div>
                                </div>
                                {plannedConflicts.length > 0 && (
                                    <div
                                        data-testid="daily-plan-conflict-alert"
                                        role="status"
                                        aria-live="polite"
                                        style={{ marginTop: '10px', padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(248, 113, 113, 0.5)', background: 'rgba(127, 29, 29, 0.45)', color: '#fee2e2', fontSize: '12px', fontWeight: 600 }}
                                    >
                                        Schedule Overlap Warning: {plannedConflicts[0]}{plannedConflicts.length > 1 ? ` (+${plannedConflicts.length - 1} More)` : ''}
                                    </div>
                                )}
                                {(() => {
                                    if (!viewerNow) return null;
                                    const startedEvt = plannedEvents.find((p) => {
                                        const win = describeLateRegWindow(p, null, viewerNow);
                                        return win && (win.status === 'started' || win.status === 'closed');
                                    });
                                    if (!startedEvt) return null;
                                    return (
                                        <div
                                            data-testid="daily-post-session-prompt"
                                            style={{ marginTop: '10px', padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(120, 194, 255, 0.4)', background: 'rgba(30, 72, 106, 0.4)', color: '#e4f3ff', fontSize: '12px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}
                                        >
                                            <span>Finished {startedEvt.venue_name || startedEvt.tournament_name}? Log Your Cash Or Bust In One Tap:</span>
                                            <Link
                                                href={`/hub/bankroll-manager?view=log-session&category=tournament&venue_id=${encodeURIComponent(startedEvt.venue_id || '')}&venue_name=${encodeURIComponent(startedEvt.venue_name || '')}&buy_in=${encodeURIComponent(startedEvt.buy_in || 0)}&description=${encodeURIComponent(startedEvt.tournament_name || 'Daily Tournament')}`}
                                                legacyBehavior
                                            >
                                                <a style={{ minHeight: '44px', padding: '0 12px', borderRadius: '8px', background: '#398acc', color: '#ffffff', fontWeight: 700, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
                                                    Log Result In Bankroll
                                                </a>
                                            </Link>
                                        </div>
                                    );
                                })()}
                                {(() => {
                                    const backups = findBustOutBackups(plannedEvents, sortedTournaments, 3);
                                    if (!backups.length) return null;
                                    return (
                                        <div
                                            data-testid="daily-bustout-backups"
                                            style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid rgba(148,163,184,0.2)', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}
                                        >
                                            <span style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 700 }}>Plan B Bust-Out Backups:</span>
                                            {backups.map((b, bi) => (
                                                <button
                                                    key={`backup-${b.id || bi}`}
                                                    type="button"
                                                    onClick={() => togglePlannedEvent(b)}
                                                    style={{ minHeight: '36px', padding: '0 10px', borderRadius: '8px', border: '1px solid rgba(56,189,248,0.35)', background: 'rgba(30,41,59,0.8)', color: '#e0f2fe', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                                                >
                                                    + {b.start_time || 'Later'} {b.venue_name} (${b.buy_in || 0})
                                                </button>
                                            ))}
                                        </div>
                                    );
                                })()}
                            </section>
                        )}
                        {!loading && !tonightOnly && Array.isArray(sortedTournaments) && sortedTournaments.length > 0 && (
                            <TopPicksTonightCard tournaments={sortedTournaments} viewerNow={viewerNow} center={userLocation} />
                        )}
                        {error && !loading && !offlineDailyFallback ? (
                            <div className="empty-state error-state" style={{ color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.3)' }}>
                                <p>Failed To Load Schedule</p>
                                <p style={{ fontSize: '13px', opacity: 0.7, marginTop: '8px' }}>{error.message || 'Unknown network collision'}</p>
                                <button onClick={() => refreshTournaments()} style={{ borderColor: 'rgba(239, 68, 68, 0.5)', color: '#ef4444' }}>Retry Connection</button>
                            </div>
                        ) : loading ? (
                            <div className="loading-state" role="status" aria-live="polite" aria-busy="true">
                                <div className="spinner"></div>
                                <span>Finding Tournaments…</span>
                            </div>
                        ) : sortedTournaments.length === 0 ? (
                            <div className="empty-state">
                                <p>{driveSort ? (userLocation ? 'Nothing You Can Reach In Time' : 'Choose Your Location') : tonightOnly ? 'Nothing Left To Enter Today' + (distanceFilter !== 'all' ? ` Within ${distanceFilter} Mi` : '') : `No Tournaments Found For ${selectedDay}`}</p>
                                <button onClick={clearFilters}>Clear Filters</button>
                            </div>
                        ) : (
                            <>
                                {/* With one tournament, the banner would only repeat the card under it. */}
                                {sortedTournaments.length > 1 && <div style={{ marginBottom: 16 }}>
                                    <NextStartingEventBanner
                                        tournaments={sortedTournaments}
                                        title={`Next Starting ${selectedDay} Tournament`}
                                    />
                                </div>}
                                <div className="tournament-list">
                                    {(() => {
                                        const highlightedId = router?.query?.event ? String(router.query.event) : '';
                                        const baseSlice = sortedTournaments.slice(0, visibleCount);
                                        const highlightedMatch = highlightedId
                                            ? sortedTournaments.find((x) => String(x?.id || '') === highlightedId)
                                            : null;
                                        const renderList = highlightedMatch && !baseSlice.some((x) => String(x?.id || '') === highlightedId)
                                            ? [highlightedMatch, ...baseSlice]
                                            : baseSlice;
                                        return renderList.map((t, i) => {
                                            const planKey = planEventKey(t);
                                            const isHighlighted = Boolean(highlightedId && String(t?.id || '') === highlightedId);
                                            return (
                                                <TournamentCard
                                                    key={`${t.id || t.venue_id || t.tournament_name || 't'}-${t.start_time}-${i}`}
                                                    tournament={t}
                                                    isPlanned={plannedKeySet.has(planKey)}
                                                    isHighlighted={isHighlighted}
                                                    liveCashTables={liveCashByVenueId.get(Number(t.venue_id)) || 0}
                                                    estimatedCashTables={estimatedCashByVenueId.get(Number(t.venue_id)) || 0}
                                                    viewerNow={viewerNow}
                                                    origin={driveSort ? userLocation : null}
                                                    onTogglePlan={togglePlannedEvent}
                                                    onReportOutdated={handleReportOutdated}
                                                />
                                            );
                                        });
                                    })()}
                                </div>
                                {visibleCount < sortedTournaments.length && (
                                    <div style={{ display: 'flex', justifyContent: 'center', marginTop: '18px' }}>
                                        <button
                                            type="button"
                                            data-testid="daily-load-more-btn"
                                            onClick={() => setVisibleCount((c) => c + firstPage())}
                                            style={{
                                                minHeight: '44px',
                                                padding: '0 22px',
                                                borderRadius: '10px',
                                                border: '1px solid rgba(56, 189, 248, 0.45)',
                                                background: 'rgba(15, 23, 42, 0.88)',
                                                color: '#e0f2fe',
                                                fontSize: '14px',
                                                fontWeight: 700,
                                                cursor: 'pointer',
                                            }}
                                        >
                                            Load More Tournaments ({sortedTournaments.length - visibleCount} Remaining)
                                        </button>
                                    </div>
                                )}
                            </>
                        )}
                        {!loading && filteredTournaments.length <= 2 && (!error || offlineDailyFallback) && (
                            <ThinGeoDemandCaptureCard
                                stateCode={activeDemandStateCode}
                                stateName={activeDemandStateName}
                                city={activeDemandCity}
                                resultCount={filteredTournaments.length}
                            />
                        )}
                    </div>

                    
                </div>

                <section
                    data-testid="tournaments-online-warmup-capture-bar"
                    aria-label="Online Tournament Warmup Tables"
                    style={{
                        maxWidth: '1360px',
                        width: '100%',
                        margin: '12px auto 4px',
                        padding: '0 16px',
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
                                {"Waiting On Tonight's Cardroom Clock? Play Online Warmup Tables Right Now"}
                            </div>
                            <div style={{ fontSize: '12.5px', color: '#bae6fd', marginTop: '2px' }}>
                                Warm Up At Live Online Tables In Club Arena Or Unlock Local Daily Tournament &amp; Freeroll Alerts.
                            </div>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                            <a
                                href="/hub/club-arena/?warmup=1&utm_source=hub_daily_tournaments&utm_medium=warmup_bar&utm_campaign=online_player_warmup"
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
                                href="/start/play-online?utm_source=hub_daily_tournaments&utm_medium=warmup_bar&utm_campaign=daily_tournament_alerts"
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
                                Daily Tournament &amp; Game Alerts
                            </Link>
                        </div>
                    </div>
                </section>
                <div style={{ maxWidth: 1120, margin: '20px auto 0', padding: '0 16px' }}>
                    <div style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: '14px 18px', display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ color: '#e2e8f0', fontSize: 14, fontWeight: 600 }}>
                            Browse Complete State-By-State Nightly Schedules &amp; 2027 Series Hubs:
                        </span>
                        <span style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 14 }}>
                            <Link href="/daily-tournaments" style={{ color: '#38bdf8', fontWeight: 700, textDecoration: 'underline' }}>
                                U.S. Daily Tournaments By State
                            </Link>
                            <Link href="/poker-series/2027" style={{ color: '#38bdf8', fontWeight: 700, textDecoration: 'underline' }}>
                                2027 Major Series Schedules
                            </Link>
                        </span>
                    </div>
                </div>
                <div style={{ maxWidth: 1120, margin: '24px auto', padding: '0 16px' }}>
                    <SmarterAccountUnlockGate
                        variant="live-venue-intel"
                        context="daily-tournaments"
                        redirectPath="/hub/daily-tournaments"
                    />
                </div>
                <div
                    data-testid="daily-submit-schedule-cta"
                    style={{
                        maxWidth: 1120,
                        margin: '20px auto 0',
                        padding: '14px 18px',
                        borderRadius: '12px',
                        border: '1px solid rgba(56, 189, 248, 0.3)',
                        background: 'rgba(15, 23, 42, 0.85)',
                        color: '#e2e8f0',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                    }}
                >
                    <div>
                        <strong style={{ color: '#ffffff', fontSize: '14px' }}>Missing A Nightly Tournament Or Local Room?</strong>
                        <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#cbd5e1' }}>
                            Help Keep Every US Casino, Card Room, And Charity Schedule Up To Date.
                        </p>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                        <button
                            type="button"
                            data-testid="daily-open-submit-modal-btn"
                            onClick={() => { setSubmitStatus('idle'); setSubmitError(''); setSubmitReference(''); setSubmitModalOpen(true); }}
                            style={{ minHeight: '44px', padding: '0 14px', borderRadius: '8px', background: '#0369a1', color: '#ffffff', border: 'none', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}
                        >
                            Submit Missing Schedule
                        </button>
                        <Link href="/hub/poker-near-me/venues" legacyBehavior>
                            <a style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 14px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: 'rgba(30,41,59,0.85)', color: '#ffffff', fontSize: '13px', fontWeight: 700, textDecoration: 'none' }}>
                                Browse All US Rooms
                            </a>
                        </Link>
                    </div>
                </div>
                {submitModalOpen && (
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Submit Missing Tournament Schedule"
                        data-testid="daily-submit-schedule-modal"
                        onClick={(e) => { if (e.target === e.currentTarget) setSubmitModalOpen(false); }}
                        style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(2, 6, 23, 0.78)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
                    >
                        <div style={{ width: '100%', maxWidth: '460px', borderRadius: '14px', border: '1px solid rgba(56, 189, 248, 0.4)', background: '#0f172a', color: '#f8fafc', padding: '20px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                                <strong style={{ fontSize: '16px' }}>Submit Missing Schedule</strong>
                                <button
                                    type="button"
                                    aria-label="Close Submit Schedule Modal"
                                    onClick={() => setSubmitModalOpen(false)}
                                    style={{ minWidth: '44px', minHeight: '44px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: 'rgba(30,41,59,0.85)', color: '#ffffff', fontWeight: 700, cursor: 'pointer' }}
                                >
                                    Close
                                </button>
                            </div>
                            {submitStatus === 'sent' ? (
                                <p style={{ color: '#a7d8ff', fontSize: '14px', margin: '8px 0' }} role="status">
                                    Thank You - Schedule Tip Logged For Verification{submitReference ? ` (Ref ${submitReference})` : ''}.
                                </p>
                            ) : (
                                <form
                                    onSubmit={async (e) => {
                                        e.preventDefault();
                                        const roomName = submitForm.room.trim();
                                        if (!roomName) return;
                                        setSubmitStatus('submitting');
                                        setSubmitError('');
                                        try {
                                            let targetVenueId = submitForm.venueId;
                                            if (!targetVenueId) {
                                                const searchRes = await fetch(`/api/poker/venues?search=${encodeURIComponent(roomName)}&limit=1`);
                                                const searchJson = searchRes.ok ? await searchRes.json() : null;
                                                const matchedVenue = Array.isArray(searchJson?.data) && searchJson.data[0]?.id ? searchJson.data[0] : null;
                                                if (!matchedVenue) {
                                                    setSubmitStatus('error');
                                                    setSubmitError('Could Not Match That Room In Our Directory Yet. Please Check The Room Name Or Browse All US Rooms.');
                                                    return;
                                                }
                                                targetVenueId = matchedVenue.id;
                                            }
                                            const detailText = [
                                                `[${reportReason}] ${roomName}`,
                                                submitForm.cityState.trim() ? `Location: ${submitForm.cityState.trim()}` : '',
                                                submitForm.details.trim() || 'Missing Daily Or Nightly Tournament Schedule',
                                            ].filter(Boolean).join(' | ');
                                            const reportRes = await fetch('/api/poker/venue-reports', {
                                                method: 'POST',
                                                headers: { 'Content-Type': 'application/json' },
                                                body: JSON.stringify({
                                                    venue_id: targetVenueId,
                                                    field: reportReason === 'Wrong Start Time' ? 'time' : reportReason === 'Event Canceled' ? 'closed' : 'other',
                                                    details: detailText.slice(0, 1000),
                                                    tournament: roomName.slice(0, 200),
                                                }),
                                            });
                                            const reportJson = await reportRes.json().catch(() => ({}));
                                            if (!reportRes.ok || !reportJson?.success) {
                                                setSubmitStatus('error');
                                                setSubmitError(reportJson?.error || 'Could Not Submit Schedule Tip Right Now. Please Try Again.');
                                                return;
                                            }
                                            setSubmitReference(reportJson.reference || '');
                                            setSubmitStatus('sent');
                                            setSubmitForm({ room: '', cityState: '', details: '', venueId: null });
                                            setReportReason('Wrong Start Time');
                                        } catch {
                                            setSubmitStatus('error');
                                            setSubmitError('Network Error Submitting Schedule Tip. Please Try Again.');
                                        }
                                    }}
                                    style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
                                >
                                    <select
                                        aria-label="Report Reason"
                                        data-testid="daily-report-reason-select"
                                        value={reportReason}
                                        onChange={(e) => setReportReason(e.target.value)}
                                        style={{ minHeight: '44px', padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: '#1e293b', color: '#ffffff', fontSize: '16px' }}
                                    >
                                        <option value="Wrong Start Time">Wrong Start Time</option>
                                        <option value="Wrong Buy-In">Wrong Buy-In</option>
                                        <option value="Event Canceled">Event Canceled</option>
                                        <option value="Updated Guarantee">Updated Guarantee</option>
                                        <option value="Missing Schedule">Missing Schedule</option>
                                    </select>
                                    <input
                                        type="text"
                                        required
                                        placeholder="Poker Room Or Casino Name"
                                        value={submitForm.room}
                                        onChange={(e) => setSubmitForm((f) => ({ ...f, room: e.target.value }))}
                                        style={{ minHeight: '44px', padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: '#1e293b', color: '#ffffff', fontSize: '16px' }}
                                    />
                                    <input
                                        type="text"
                                        placeholder="City, State (e.g. Austin, TX)"
                                        value={submitForm.cityState}
                                        onChange={(e) => setSubmitForm((f) => ({ ...f, cityState: e.target.value }))}
                                        style={{ minHeight: '44px', padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: '#1e293b', color: '#ffffff', fontSize: '16px' }}
                                    />
                                    <textarea
                                        rows={3}
                                        placeholder="Days, Start Times, Buy-Ins, Or Link To Schedule"
                                        value={submitForm.details}
                                        onChange={(e) => setSubmitForm((f) => ({ ...f, details: e.target.value }))}
                                        style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: '#1e293b', color: '#ffffff', fontSize: '16px' }}
                                    />
                                    {submitError && (
                                        <p role="alert" style={{ color: '#fca5a5', fontSize: '12px', margin: 0 }}>
                                            {submitError}
                                        </p>
                                    )}
                                    <button
                                        type="submit"
                                        disabled={submitStatus === 'submitting'}
                                        style={{ minHeight: '44px', borderRadius: '8px', background: '#0369a1', color: '#ffffff', border: 'none', fontWeight: 700, cursor: submitStatus === 'submitting' ? 'wait' : 'pointer', opacity: submitStatus === 'submitting' ? 0.7 : 1 }}
                                    >
                                        {submitStatus === 'submitting' ? 'Submitting Tip...' : 'Submit Schedule Tip'}
                                    </button>
                                </form>
                            )}
                        </div>
                    </div>
                )}
                <FaqSection faqs={DAILY_TOURNAMENTS_FAQS} />
                </main>

                <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `
                    /* Metal UI Variables */
                    :root {
                        --metal-dark: #0a0a15;
                        --metal-base: #0d1117;
                        --metal-mid: #1a2332;
                        --metal-highlight: #3d4f5f;
                        --neon-cyan: #00D4FF;
                        --neon-cyan-glow: rgba(0, 212, 255, 0.6);
                        --metal-gradient: linear-gradient(180deg, #3d4f5f 0%, #1a2332 50%, #0d1117 100%);
                        --glow-cyan: 0 0 10px var(--neon-cyan), 0 0 20px var(--neon-cyan-glow);
                    }

                    
                    /* GPS Badge */
                    .gps-badge {
                        display: inline-block;
                        margin-top: 6px;
                        padding: 4px 12px;
                        background: rgba(0,212,255,0.12);
                        border: 1px solid rgba(0,212,255,0.3);
                        border-radius: 20px;
                        font-size: 12px;
                        color: #00D4FF;
                        letter-spacing: 0.5px;
                    }
                    .gps-badge.gps-denied {
                        background: rgba(255,255,255,0.05);
                        border-color: rgba(255,255,255,0.1);
                        color: #aeb9c8;
                    }

                    /* Filter Bar */
                    .pnm-top-filters {
                        padding: 0 20px;
                        margin-bottom: 20px;
                        display: flex;
                        flex-direction: column;
                        gap: 10px;
                        max-width: 1400px;
                        margin-left: auto;
                        margin-right: auto;
                    }
                    /* ROW 1: search in upper right */
                    .filters-row-top {
                        display: flex;
                        justify-content: flex-end;
                        align-items: center;
                        gap: 8px;
                    }
                    .filters-row-top-spacer { flex: 1; }
                    .pnm-search-box {
                        width: 240px;
                        max-width: 100%;
                    }
                    @media (max-width: 600px) {
                        .pnm-search-box { width: 100%; }
                        .filters-row-top { flex-direction: column; align-items: stretch; }
                    }
                    /* ROW 2: dropdowns centered */
                    .filters-dropdown-group {
                        display: flex;
                        gap: 8px;
                        flex-wrap: wrap;
                        justify-content: center;
                        align-items: center;
                    }
                    .pnm-clear-btn {
                        flex: 0 0 auto;
                        padding: 0 16px;
                        background: rgba(255,0,0,0.1);
                        border-color: rgba(255,0,0,0.3);
                        color: #ff4444;
                        cursor: pointer;
                    }
                    
                    .pnm-filter-select {
                        flex: 1 1 140px;
                        min-width: 120px;
                        max-width: 200px;
                        height: 40px;
                        padding: 0 10px;
                        background: rgba(12, 22, 40, 0.85);
                        border: 1.5px solid rgba(0,212,255,0.25);
                        border-radius: 8px;
                        color: #fff;
                        font-size: 13px;
                        font-weight: 500;
                        outline: none;
                        appearance: none;
                        transition: all 0.2s;
                        box-sizing: border-box;
                    }
                    .pnm-filter-select:hover, .pnm-filter-select:focus {
                        border-color: rgba(0,212,255,0.55);
                        box-shadow: 0 0 10px rgba(0,212,255,0.1);
                    }
                    select.pnm-filter-select {
                        background-image: url("data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22292.4%22%20height%3D%22292.4%22%3E%3Cpath%20fill%3D%22%2300D4FF%22%20d%3D%22M287%2069.4a17.6%2017.6%200%200%200-13-5.4H18.4c-5%200-9.3%201.8-12.9%205.4A17.6%2017.6%200%200%200%200%2082.2c0%205%201.8%209.3%205.4%2012.9l128%20127.9c3.6%203.6%207.8%205.4%2012.8%205.4s9.2-1.8%2012.8-5.4L287%2095c3.5-3.5%205.4-7.8%205.4-12.8%200-5-1.9-9.2-5.5-12.8z%22%2F%3E%3C%2Fsvg%3E");
                        background-repeat: no-repeat;
                        background-position: right 10px top 50%;
                        background-size: 8px auto;
                    }

                    .dt-page {
                        min-height: 100vh; padding-bottom: 70px;
                        position: relative;
                        color: #fff;
                        font-family: 'Rajdhani', 'Inter', -apple-system, sans-serif;
                        overflow-x: hidden;
                    }

                    /* Space Background */
                    .space-bg {
                        position: fixed;
                        inset: 0;
                        background:
                            radial-gradient(ellipse at 20% 20%, rgba(59, 130, 246, 0.15) 0%, transparent 50%),
                            radial-gradient(ellipse at 80% 80%, rgba(79,156,255, 0.1) 0%, transparent 50%),
                            radial-gradient(ellipse at 50% 50%, rgba(6, 182, 212, 0.08) 0%, transparent 60%),
                            linear-gradient(180deg, #030712 0%, #0a1628 30%, #0f172a 50%, #0a1628 70%, #030712 100%);
                        z-index: -2;
                    }
                    .space-overlay {
                        position: fixed;
                        inset: 0;
                        background: linear-gradient(180deg, rgba(3,7,18,0.3) 0%, transparent 20%, transparent 80%, rgba(3,7,18,0.5) 100%);
                        z-index: -1;
                    }

                    /* Header — title left, search right */
                    .dt-header {
                        padding: 20px 24px;
                        display: flex;
                        flex-direction: row;
                        align-items: center;
                        justify-content: space-between;
                        gap: 16px;
                        max-width: 1400px;
                        margin: 0 auto;
                        width: 100%;
                    }
                    .dt-header-left {
                        display: flex;
                        flex-direction: column;
                        gap: 4px;
                    }
                    .dt-header-right {
                        flex-shrink: 0;
                    }
                    .dt-search-input {
                        background: rgba(255,255,255,0.05);
                        border: 1px solid rgba(255,255,255,0.15);
                        border-radius: 8px;
                        color: #fff;
                        font-size: 13px;
                        padding: 9px 12px 9px 34px;
                        width: 220px;
                        outline: none;
                        transition: border-color 0.2s;
                    }
                    .dt-search-input::placeholder { color: #9aa8b5; }
                    .dt-search-input:focus {
                        border-color: rgba(0,212,255,0.5);
                        box-shadow: 0 0 0 2px rgba(0,212,255,0.1);
                    }
                    @media (max-width: 600px) {
                        .dt-header { flex-direction: column; align-items: flex-start; }
                        .dt-search-input { width: 100%; }
                        .dt-header-right { width: 100%; }
                        .pnm-search-box { width: 100%; }
                    }
                    .dt-header h1 {
                        font-family: 'Orbitron', 'Rajdhani', sans-serif;
                        font-size: 28px;
                        font-weight: 700;
                        margin: 0;
                        letter-spacing: 2px;
                        text-shadow: 0 0 20px rgba(0,212,255,0.3);
                    }
                    .dt-header .white { color: #fff; }
                    .dt-header .gold { 
                        color: #00D4FF; 
                        text-shadow: 0 0 15px rgba(0,212,255,0.6);
                    }
                    .dt-header .subtitle {
                        font-size: 14px;
                        color: rgba(255,255,255,0.5);
                        font-weight: 400;
                        letter-spacing: 1px;
                    }
                    .dt-source-state {
                        display: flex;
                        align-items: center;
                        flex-wrap: wrap;
                        gap: 7px;
                        margin-top: 4px;
                        color: rgba(205, 224, 236, 0.7);
                        font-size: 12px;
                        font-weight: 700;
                        letter-spacing: 0.055em;
                    }
                    .dt-source-state__signal {
                        width: 7px;
                        height: 7px;
                        border-radius: 50%;
                        background: #8dccff;
                        box-shadow: 0 0 10px rgba(141, 204, 255, 0.65);
                    }
                    .dt-source-state--syncing .dt-source-state__signal {
                        background: #60a5fa;
                        box-shadow: 0 0 10px rgba(96, 165, 250, 0.65);
                    }
                    .dt-source-state--degraded .dt-source-state__signal,
                    .dt-source-state--overdue .dt-source-state__signal,
                    .dt-source-state--error .dt-source-state__signal {
                        background: #46b7f0;
                        box-shadow: 0 0 10px rgba(70, 183, 240, 0.62);
                    }
                    .dt-source-state time {
                        color: #aeb9c8;
                        font-weight: 600;
                        text-transform: none;
                    }

                    .day-selector {
                        padding: 0 20px 16px;
                        overflow-x: auto;
                    }
                    .day-tabs-row {
                        display: flex;
                        align-items: center;
                        gap: 8px;
                        min-width: 0;
                    }
                    .day-tabs {
                        display: flex;
                        gap: 4px;
                        min-width: min-content;
                        overflow-x: auto;
                        flex: 1;
                    }
                    .day-tabs::-webkit-scrollbar { display: none; }
                    .day-tab {
                        position: relative;
                        padding: 10px 16px;
                        background: linear-gradient(180deg, rgba(61, 79, 95, 0.2) 0%, rgba(26, 35, 50, 0.4) 100%);
                        border: 1px solid var(--metal-highlight);
                        border-radius: 8px;
                        color: rgba(255,255,255,0.7);
                        font-size: 14px;
                        font-weight: 600;
                        font-family: 'Rajdhani', sans-serif;
                        cursor: pointer;
                        transition: all 0.2s;
                        white-space: nowrap;
                        letter-spacing: 0.5px;
                    }
                    .day-today-dot {
                        position: absolute;
                        top: 5px; right: 5px;
                        width: 5px; height: 5px;
                        border-radius: 50%;
                        background: #00D4FF;
                    }
                    .day-tab:hover {
                        background: linear-gradient(180deg, rgba(61, 79, 95, 0.4) 0%, rgba(26, 35, 50, 0.6) 100%);
                        border-color: var(--neon-cyan);
                        box-shadow: 0 0 10px rgba(0, 212, 255, 0.2);
                    }
                    .day-tab.active {
                        background: linear-gradient(135deg, #00D4FF, #0099CC);
                        border-color: #00D4FF;
                        color: #000;
                        box-shadow: 0 0 15px rgba(0, 212, 255, 0.5), 0 0 30px rgba(0, 212, 255, 0.2);
                    }
                    .calendar-btn {
                        display: flex;
                        align-items: center;
                        gap: 6px;
                        padding: 8px 14px;
                        background: rgba(0,212,255,0.1);
                        border: 1.5px solid rgba(0,212,255,0.35);
                        border-radius: 8px;
                        color: #00D4FF;
                        font-size: 13px;
                        font-weight: 600;
                        font-family: 'Rajdhani', sans-serif;
                        cursor: pointer;
                        white-space: nowrap;
                        flex-shrink: 0;
                        transition: all 0.2s;
                    }
                    .calendar-btn:hover {
                        background: rgba(0,212,255,0.2);
                        border-color: rgba(0,212,255,0.6);
                        box-shadow: 0 0 12px rgba(0,212,255,0.2);
                    }
                    @media (max-width: 768px) {
                        .day-selector {
                            padding: 0 10px 14px;
                            overflow-x: visible;
                        }
                        .day-tabs-row {
                            flex-direction: column;
                            align-items: stretch;
                        }
                        .day-tabs {
                            display: grid;
                            grid-template-columns: repeat(4, minmax(0, 1fr));
                            width: 100%;
                            min-width: 0;
                            overflow-x: visible;
                        }
                        .day-tab {
                            min-width: 0;
                            min-height: 44px;
                            padding: 9px 6px;
                        }
                        .calendar-btn {
                            width: 100%;
                            min-height: 44px;
                            justify-content: center;
                        }
                    }
                    .selected-date-banner {
                        margin-top: 10px;
                        padding: 8px 14px;
                        background: rgba(0,212,255,0.08);
                        border: 1px solid rgba(0,212,255,0.25);
                        border-radius: 8px;
                        font-size: 13px;
                        color: rgba(255,255,255,0.8);
                        display: flex;
                        align-items: center;
                        gap: 10px;
                        flex-wrap: wrap;
                    }
                    .selected-date-banner strong { color: #00D4FF; }
                    .clear-date-btn {
                        background: none;
                        border: none;
                        color: rgba(255,255,255,0.5);
                        cursor: pointer;
                        font-size: 12px;
                        padding: 2px 6px;
                        margin-left: auto;
                        transition: color 0.15s;
                    }
                    .clear-date-btn:hover { color: #fff; }

                    /* Calendar Modal */
                    .cal-overlay {
                        position: fixed;
                        inset: 0;
                        background: rgba(0,0,0,0.7);
                        z-index: 1000;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        padding: 20px;
                        padding-top: max(env(safe-area-inset-top, 0px), 20px);
                        padding-bottom: max(env(safe-area-inset-bottom, 0px), 20px);
                        box-sizing: border-box;
                    }
                    .cal-modal {
                        background: #0d1117;
                        border: 1.5px solid rgba(0,212,255,0.35);
                        border-radius: 16px;
                        padding: 20px;
                        width: 320px;
                        max-width: 100%;
                        box-shadow: 0 0 40px rgba(0,212,255,0.15), 0 20px 60px rgba(0,0,0,0.6);
                    }
                    .cal-nav {
                        display: flex;
                        align-items: center;
                        gap: 8px;
                        margin-bottom: 14px;
                    }
                    .cal-month-label {
                        flex: 1;
                        text-align: center;
                        font-size: 16px;
                        font-weight: 700;
                        color: #fff;
                        font-family: 'Rajdhani', sans-serif;
                        letter-spacing: 0.5px;
                    }
                    .cal-nav-btn {
                        width: 30px; height: 30px;
                        background: rgba(255,255,255,0.05);
                        border: 1px solid rgba(255,255,255,0.15);
                        border-radius: 6px;
                        color: #fff;
                        font-size: 18px;
                        cursor: pointer;
                        display: flex; align-items: center; justify-content: center;
                        transition: all 0.15s;
                    }
                    .cal-nav-btn:hover {
                        background: rgba(0,212,255,0.15);
                        border-color: rgba(0,212,255,0.4);
                    }
                    .cal-close-btn {
                        width: 28px; height: 28px;
                        background: rgba(255,255,255,0.05);
                        border: 1px solid rgba(255,255,255,0.15);
                        border-radius: 6px;
                        color: rgba(255,255,255,0.6);
                        font-size: 14px;
                        cursor: pointer;
                        display: flex; align-items: center; justify-content: center;
                        transition: all 0.15s;
                        margin-left: auto;
                    }
                    .cal-close-btn:hover { background: rgba(255,0,0,0.1); border-color: rgba(255,0,0,0.3); color: #ff4444; }
                    .cal-weekdays {
                        display: grid;
                        grid-template-columns: repeat(7, 1fr);
                        gap: 2px;
                        margin-bottom: 6px;
                    }
                    .cal-wd {
                        text-align: center;
                        font-size: 12px;
                        font-weight: 600;
                        color: #aeb9c8;
                        padding: 4px 0;
                    }
                    .cal-grid {
                        display: grid;
                        grid-template-columns: repeat(7, 1fr);
                        gap: 3px;
                    }
                    .cal-cell {
                        aspect-ratio: 1;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        border-radius: 6px;
                        font-size: 13px;
                        font-weight: 500;
                        cursor: pointer;
                        background: rgba(255,255,255,0.04);
                        border: 1px solid transparent;
                        color: rgba(255,255,255,0.8);
                        transition: all 0.15s;
                    }
                    .cal-cell.empty { background: none; border: none; cursor: default; }
                    .cal-cell.disabled { color: rgba(255,255,255,0.2); cursor: not-allowed; background: none; }
                    .cal-cell:not(.disabled):not(.empty):hover {
                        background: rgba(0,212,255,0.15);
                        border-color: rgba(0,212,255,0.4);
                        color: #00D4FF;
                    }
                    .cal-cell.today {
                        border-color: rgba(0,212,255,0.5);
                        color: #00D4FF;
                        font-weight: 700;
                    }
                    .cal-cell.selected {
                        background: linear-gradient(135deg, #00D4FF, #0099CC);
                        border-color: #00D4FF;
                        color: #000;
                        font-weight: 700;
                    }
                    .day-full { display: none; }
                    @media (min-width: 768px) {
                        .day-short { display: none; }
                        .day-full { display: inline; }
                    }

                    /* Layout */
                    .dt-layout {
                        display: flex;
                        flex-direction: column;
                        min-height: calc(100vh - 350px);
                        padding: 0 20px;
                    }
                    .tournament-feed { flex: 1; }

                    /* Loading / Empty State */
                    .loading-state, .empty-state {
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                        padding: 80px 20px;
                        color: rgba(255,255,255,0.5);
                    }
                    .spinner {
                        width: 40px;
                        height: 40px;
                        border: 3px solid rgba(255,255,255,0.1);
                        border-top-color: #00D4FF;
                        border-radius: 50%;
                        animation: spin 1s linear infinite;
                        margin-bottom: 16px;
                    }
                    @keyframes spin { to { transform: rotate(360deg); } }
                    .empty-state button {
                        margin-top: 16px;
                        padding: 12px 24px;
                        background: rgba(0,212,255,0.2);
                        border: 1px solid rgba(0,212,255,0.4);
                        border-radius: 8px;
                        color: #00D4FF;
                        cursor: pointer;
                        transition: all 0.2s;
                    }

                    /* Time Sections */
                    .tournament-sections { display: flex; flex-direction: column; gap: 32px; }
                    .time-section { }
                    .time-header {
                        display: flex;
                        align-items: center;
                        gap: 12px;
                        font-size: 16px;
                        font-weight: 600;
                        margin: 0 0 16px;
                        padding-bottom: 12px;
                        border-bottom: 1px solid rgba(255,255,255,0.1);
                    }
                    .time-icon {
                        display: inline-flex;
                        align-items: center;
                        justify-content: center;
                        width: 36px;
                        height: 24px;
                        background: rgba(59,130,246,0.2);
                        border: 1px solid rgba(59,130,246,0.4);
                        border-radius: 4px;
                        font-size: 12px;
                        font-weight: 700;
                        color: #3b82f6;
                    }
                    .time-icon.afternoon {
                        background: rgba(159,216,255,0.2);
                        border-color: rgba(159,216,255,0.4);
                        color: #38bdf8;
                    }
                    .time-icon.evening {
                        background: rgba(79,156,255,0.2);
                        border-color: rgba(79,156,255,0.4);
                        color: #4f9cff;
                    }
                    .time-count {
                        margin-left: auto;
                        font-size: 13px;
                        font-weight: 500;
                        color: rgba(255,255,255,0.5);
                    }

                    .tournament-list {
                        display: flex;
                        flex-direction: column;
                        gap: 12px;
                    }


                    /* Responsive */
                    @media (min-width: 768px) {
                        .tournament-list {
                            display: grid;
                            grid-template-columns: repeat(2, 1fr);
                            gap: 14px;
                        }
                    }

                    @media (min-width: 1024px) {
                        .tournament-list { grid-template-columns: repeat(3, 1fr); }
                        .dt-layout { padding: 0 40px; }
                    }

                    @media (min-width: 1280px) {
                        .tournament-list { grid-template-columns: repeat(4, 1fr); }
                    }

                    /* ═══ A11y: visually-hidden labels for screen readers ═══ */
                    .dt-sr-only {
                        position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
                        overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
                    }

                    /* ═══ Touch-target compliance (UI-UX-Pro-Max priority 2 — 44pt minimum) ═══ */
                    .cal-nav-btn {
                        min-width: 44px; min-height: 44px;
                        display: inline-flex; align-items: center; justify-content: center;
                        background: rgba(0,212,255,0.08); border: 1px solid rgba(0,212,255,0.25);
                        border-radius: 8px; color: #00D4FF; cursor: pointer;
                    }
                    .cal-nav-btn:hover { background: rgba(0,212,255,0.18); }
                    .cal-close-btn {
                        min-width: 44px; min-height: 44px;
                        display: inline-flex; align-items: center; justify-content: center;
                        background: transparent; border: none;
                        color: rgba(255,255,255,0.6); cursor: pointer; border-radius: 8px;
                    }
                    .cal-close-btn:hover { color: #fff; background: rgba(255,255,255,0.06); }
                    .clear-date-btn {
                        min-height: 36px; padding: 6px 10px;
                        display: inline-flex; align-items: center; gap: 4px;
                        background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.15);
                        border-radius: 6px; color: rgba(255,255,255,0.7);
                        font-size: 12px; cursor: pointer;
                    }
                    .clear-date-btn:hover { background: rgba(255,255,255,0.1); color: #fff; }

                    /* ═══ Motion guard (UI-UX-Pro-Max priority 7 — WCAG 2.3.3) ═══ */
                    @media (prefers-reduced-motion: reduce) {
                        .day-tab, .calendar-btn, .pnm-filter-select, .tournament-card,
                        .card-link, .clear-date-btn, .cal-cell, .dt-search-input { transition: none !important; }
                        /* Slow the spinner rather than halt — needed to convey loading state */
                        .spinner { animation-duration: 2s !important; }
                    }

                    /* ═══ Ink-Friendly Print Schedule View (@media print) ═══ */
                    @media print {
                        .space-bg, .space-overlay, .dt-header, .day-selector, .calendar-btn,
                        .filters-dropdown-group, .card-actions, [data-testid="daily-session-plan-tray"],
                        .cal-overlay, nav, header, footer { display: none !important; }
                        .dt-page, .dt-layout, .tournament-card {
                            background: #ffffff !important;
                            color: #111827 !important;
                            box-shadow: none !important;
                        }
                        .tournament-card {
                            border: 1px solid #cbd5e1 !important;
                            break-inside: avoid;
                            page-break-inside: avoid;
                            margin-bottom: 10px !important;
                        }
                        .card-time, .card-venue, .card-tournament-name, .card-buyin, .card-location, .tag {
                            color: #111827 !important;
                            background: transparent !important;
                            border-color: #94a3b8 !important;
                        }
                    }

                    /* Hoisted TournamentCard styles (single page stylesheet instead of per-card DOM duplication) */
                    .dt-subscribe-link {
                        display: inline-flex;
                        align-items: center;
                        justify-content: center;
                        text-decoration: none;
                        color: #38bdf8;
                        border-color: rgba(56, 189, 248, 0.35);
                        white-space: nowrap;
                    }
                    .tournament-card {
                        display: flex;
                        flex-direction: column;
                        padding: 14px 16px;
                        background: rgba(15, 23, 42, 0.5);
                        border: 1px solid rgba(255, 255, 255, 0.12);
                        border-radius: 12px;
                        transition: all 0.2s ease;
                        height: 100%;
                        box-sizing: border-box;
                        content-visibility: auto;
                        contain-intrinsic-size: 240px;
                    }
                    .tournament-card:hover {
                        border-color: rgba(255, 255, 255, 0.25);
                        background: rgba(15, 23, 42, 0.7);
                    }
                    .card-top {
                        display: flex;
                        gap: 12px;
                        align-items: flex-start;
                        flex: 1;
                    }
                    .card-logo-wrap {
                        flex-shrink: 0;
                        width: 56px;
                    }
                    .card-top-meta {
                        flex: 1;
                        min-width: 0;
                    }
                    .card-time {
                        display: inline-block;
                        font-size: 12px;
                        font-weight: 600;
                        color: #57b3ff;
                        padding: 3px 8px;
                        background: rgba(87, 179, 255, 0.15);
                        border-radius: 4px;
                        margin-bottom: 6px;
                    }
                    .card-buyin {
                        font-size: 17px;
                        font-weight: 700;
                        color: #00D4FF;
                        white-space: nowrap;
                        flex-shrink: 0;
                    }
                    .card-venue {
                        font-size: 16px;
                        font-weight: 600;
                        margin: 0 0 4px;
                        color: #fff;
                    }
                    .card-tournament-name {
                        font-size: 13px;
                        font-weight: 500;
                        color: rgba(255, 255, 255, 0.7);
                        margin: 0 0 6px;
                        line-height: 1.3;
                    }
                    .card-location {
                        font-size: 13px;
                        color: rgba(255, 255, 255, 0.5);
                        margin: 0 0 12px;
                    }
                    .card-tags {
                        display: flex;
                        flex-wrap: wrap;
                        gap: 6px;
                        margin-bottom: 12px;
                    }
                    .tag {
                        font-size: 12px;
                        padding: 4px 8px;
                        background: rgba(255, 255, 255, 0.08);
                        border-radius: 4px;
                        color: rgba(255, 255, 255, 0.75);
                    }
                    .tag.game-type.nlh {
                        background: rgba(59, 130, 246, 0.2);
                        color: #60a5fa;
                    }
                    .tag.game-type.plo {
                        background: rgba(239, 68, 68, 0.2);
                        color: #f87171;
                    }
                    .tag.format {
                        background: rgba(79,156,255, 0.2);
                        color: #9fd3ff;
                    }
                    .tag.guaranteed {
                        background: rgba(87, 179, 255, 0.2);
                        color: #8dccff;
                    }
                    .card-venue-link {
                        display: block;
                        font-size: 16px;
                        font-weight: 600;
                        margin: 0 0 4px;
                        color: #fff;
                        text-decoration: none;
                        transition: color 0.15s;
                    }
                    .card-venue-link:hover {
                        color: #00D4FF;
                        text-decoration: underline;
                    }
                    .card-actions {
                        display: flex;
                        flex-wrap: wrap;
                        gap: 8px;
                        margin-top: auto;
                        padding-top: 12px;
                    }
                    .card-link {
                        font-family: inherit;
                        flex: 1;
                        display: block;
                        text-align: center;
                        padding: 8px;
                        background: rgba(255, 255, 255, 0.05);
                        border: 1px solid rgba(255, 255, 255, 0.1);
                        border-radius: 6px;
                        color: rgba(255, 255, 255, 0.8);
                        text-decoration: none;
                        font-size: 12px;
                        transition: all 0.2s;
                        white-space: nowrap;
                    }
                    .card-link:hover {
                        background: rgba(255, 255, 255, 0.1);
                        color: #fff;
                    }
                    .card-link.venue-link {
                        border-color: rgba(0, 212, 255, 0.3);
                        color: #00D4FF;
                    }
                    .card-link.venue-link:hover {
                        background: rgba(0, 212, 255, 0.15);
                        border-color: rgba(0, 212, 255, 0.5);
                    }
                ` }} />
            </div>
        </>
    );
}

// Tournament Card Component (memoized to prevent full-list re-renders on filter ticks)
const TournamentCard = memo(function TournamentCard({ tournament, isPlanned = false, isHighlighted = false, liveCashTables = 0, estimatedCashTables = 0, viewerNow = null, origin = null, onTogglePlan = null, onReportOutdated = null }) {
    const t = tournament;
    const isHomeGame = Boolean(t.is_home_game);
    const isRealVenue = Number.isFinite(Number(t.venue_id)) && Number(t.venue_id) > 0;
    const detailUrl = isHomeGame ? homeGameUrl(t) : (t.venue_slug ? `/hub/venues/${t.venue_slug}` : (isRealVenue ? `/hub/venues/${t.venue_id}` : null));
    const structureHref = t.structure_sheet_url && /^https?:\/\//i.test(String(t.structure_sheet_url).trim())
        ? String(t.structure_sheet_url).trim()
        : null;
    const lateRegWin = viewerNow ? describeLateRegWindow(t, t.timezone || t.venue_timezone, viewerNow) : null;
    const trip = driveFrom(origin, t, viewerNow);
    const isBountyEvt = Number(t.bounty_amount) > 0 || /bounty|pko/i.test(`${t.tournament_name || ''} ${t.format || ''}`);
    const isTurboEvt = Number(t.level_duration_minutes) > 0 && Number(t.level_duration_minutes) <= 15;
    const warmupHref = isBountyEvt
        ? '/hub/training/bounty-trainer'
        : isTurboEvt
            ? '/hub/training/quick-warmup?stack=20bb'
            : '/hub/training/tournament-prep';

    return (
        <div
            className="tournament-card"
            data-testid={isHighlighted ? 'daily-highlighted-event' : undefined}
            style={isHighlighted ? { outline: '2px solid #38bdf8', boxShadow: '0 0 0 4px rgba(56, 189, 248, 0.25)' } : undefined}
        >
            {/* ── TOP ROW: Logo + Time badge (left) + Buy-in (right) ── */}
            <div className="card-top">
                <div className="card-logo-wrap">
                    <PokerIdentityMark src={t.logo_url} name={t.venue_name} size={56} />
                </div>
                <div className="card-top-meta">
                    <span className="card-time">
                        {formatTime(t.start_time)}
                        {(() => {
                            const tzAbbr = formatRoomTimezoneAbbr(t.state, t.timezone || t.venue_timezone);
                            return tzAbbr ? <span className="card-tz" data-testid="daily-card-tz"> {tzAbbr}</span> : null;
                        })()}
                    </span>
                    {t.tournament_name && t.tournament_name !== t.venue_name && !t.tournament_name.match(/Buy In$/i) && !t.tournament_name.match(/^(pdf_action|viewport|fc-head|rh-flat|cookie|null|undefined)$/i) && t.tournament_name.length < 120 && (
                        <p className="card-tournament-name">{tournamentPagePath(t.id) ? <Link href={tournamentPagePath(t.id)}>{t.tournament_name}</Link> : t.tournament_name}</p>
                    )}
                    {detailUrl ? (
                        <Link href={detailUrl} legacyBehavior>
                            <a className="card-venue card-venue-link">{t.venue_name}</a>
                        </Link>
                    ) : (
                        <h4 className="card-venue">{t.venue_name}</h4>
                    )}
                    {(t.city || t.state) && <p className="card-location">{[t.city, t.state].filter(Boolean).join(', ')}</p>}
                    {trip && <p className="card-location" data-testid="daily-worth-the-drive">{trip.line}</p>}
                    <div className="card-tags">
                        {t.is_commander_tournament && (
                            <span
                                className="tag"
                                data-testid="daily-commander-verified-badge"
                                style={{ borderColor: 'rgba(56, 189, 248, 0.55)', background: 'rgba(14, 165, 233, 0.18)', color: '#e0f2fe', fontWeight: 700 }}
                            >
                                Official Commander{Number(t.current_entries) > 0 ? ` • ${Number(t.current_entries)} Entries` : ''}
                            </span>
                        )}
                        <span className={`tag game-type ${(t.game_type || '').toLowerCase()}`}>{formatGameType(t.game_type)}</span>
                        {t.format && <span className="tag format">{t.format}</span>}
                        {t.guaranteed > 0 && <span className="tag guaranteed">{formatMoney(t.guaranteed)} GTD</span>}
                        {Number(t.bounty_amount) > 0 && <span className="tag" data-testid="daily-bounty-badge">${Number(t.bounty_amount).toLocaleString()} Bounty</span>}
                        {liveCashTables > 0 ? (
                            <span className="tag" data-testid="daily-live-cash-pill" style={{ borderColor: 'rgba(120, 194, 255, 0.45)', color: '#a7d8ff' }}>
                                {liveCashTables} Live Cash {liveCashTables === 1 ? 'Table' : 'Tables'}
                            </span>
                        ) : estimatedCashTables > 0 ? (
                            <span className="tag" data-testid="daily-est-cash-pill" style={{ borderColor: 'rgba(56, 189, 248, 0.4)', color: '#bae6fd' }}>
                                ~{estimatedCashTables} Est. Cash {estimatedCashTables === 1 ? 'Table' : 'Tables'}
                            </span>
                        ) : null}
                        {lateRegWin?.status === 'starting_soon' && <span className="tag">{lateRegWin.label}</span>}
                        {lateRegWin?.status === 'late_reg_open' && Number(lateRegWin.minutesRemaining) > 0 && (
                            <span className="tag" data-testid="daily-latereg-countdown">
                                {lateRegWin.estimated ? 'Est. Late Reg Closes In' : 'Late Reg Closes In'} {lateRegWin.minutesRemaining >= 60 ? `${Math.floor(lateRegWin.minutesRemaining / 60)}h ${lateRegWin.minutesRemaining % 60}m` : `${lateRegWin.minutesRemaining}m`}
                            </span>
                        )}
                        {t.late_registration && <span className="tag">Late Reg: {t.late_registration}</span>}
                        <TournamentValueBadges tournament={t} max={2} />
                    </div>
                </div>
                <span className="card-buyin">{typeof t.buy_in === 'number' && t.buy_in > 0 ? `$${t.buy_in}` : (t.buy_in === 0 ? 'Free' : 'TBD')}</span>
            </div>

            {/* Two things to do, and everything else behind More. */}
            <div className="card-actions">
                <TournamentReminderButton key={t.id} tournament={t} className="card-link" />
                <GoingButton tournament={t} timeZone={t.timezone || t.venue_timezone} className="card-link" />
                <details className="card-more">
                    <summary className="card-link" aria-label={`More About ${t.tournament_name || 'This Tournament'}`}>More</summary>
                    <div className="card-tags">
                        {t.structure_speed && <span className="tag">{t.structure_speed}</span>}
                        {Number(t.starting_stack) > 0 && <span className="tag">{Number(t.starting_stack).toLocaleString()} Chips</span>}
                        {Number(t.starting_stack) > 0 && (
                            <span className="tag" data-testid="daily-stack-depth">
                                {Math.max(10, Math.round(Number(t.starting_stack) / 100))} BB {Number(t.level_duration_minutes) >= 30 ? 'Deepstack' : Number(t.level_duration_minutes) > 0 && Number(t.level_duration_minutes) <= 15 ? 'Turbo' : 'Standard'}
                            </span>
                        )}
                        {Number(t.level_duration_minutes) > 0 && <span className="tag">{Number(t.level_duration_minutes)}m Levels</span>}
                        {Number(t.level_duration_minutes) > 0 && (
                            <span className="tag" data-testid="daily-est-duration-pill">
                                Est. {Number(t.level_duration_minutes) <= 15 ? '2-3 Hr' : Number(t.level_duration_minutes) <= 20 ? '4-5 Hr' : '5-7 Hr'}
                            </span>
                        )}
                        {t.rebuy_addon && <span className="tag" data-testid="daily-rebuy-tag">Rebuy/Addon: {t.rebuy_addon}</span>}
                        {Number(t.entries_to_cover) > 0 && <span className="tag" data-testid="daily-cover-tag">{Number(t.entries_to_cover)} To Cover</span>}
                        {Number(t.fee_pct) > 0 && <span className="tag" data-testid="daily-fee-tag">{Number(t.fee_pct).toFixed(0)}% Fee</span>}
                        {t.venueType && t.venueType !== 'Unknown' && <span className="tag venue-type">{formatVenueType(t.venueType)}</span>}
                        {(() => {
                            const grade = gradeTournamentStructure(t);
                            return grade ? <span className="tag" data-testid="structure-grade-pill">{grade.label}</span> : null;
                        })()}
                    </div>
                    <div className="card-more-actions">
                {detailUrl && (
                    <Link href={detailUrl} legacyBehavior>
                        <a className="card-link venue-link">{isHomeGame ? 'View Home Game' : 'View Venue Page'}</a>
                    </Link>
                )}
                {isRealVenue && !isHomeGame && (
                    <Link href={`/hub/poker-near-me/compare?mode=tournaments&venues=${encodeURIComponent(String(t.venue_id))}`} legacyBehavior>
                        <a className="card-link" data-testid="daily-compare-room-link">Compare Room</a>
                    </Link>
                )}
                {structureHref && (
                    <a href={structureHref} target="_blank" rel="noopener noreferrer" className="card-link">
                        Structure PDF
                    </a>
                )}
                {t.pokerAtlasUrl && (
                    <a href={safeHref(t.pokerAtlasUrl)} target="_blank" rel="noopener noreferrer" className="card-link">
                        View Details
                    </a>
                )}
                {t.is_commander_tournament && t.commander_tournament_id && (
                    <>
                        <Link href={`/hub/commander/tournament/${encodeURIComponent(String(t.commander_tournament_id))}/register?ref=pnm_daily_tournaments`} legacyBehavior>
                            <a className="card-link" data-testid="daily-commander-prereg-link">Pre-Register</a>
                        </Link>
                        <Link href={`/hub/commander/tournament/${encodeURIComponent(String(t.commander_tournament_id))}/clock?ref=pnm_daily_tournaments`} legacyBehavior>
                            <a className="card-link" data-testid="daily-commander-clock-link">Live Clock</a>
                        </Link>
                    </>
                )}
                {t.commander_enabled && isRealVenue && !isHomeGame && (
                    <>
                        <Link href={`/hub/commander/waitlist/${encodeURIComponent(String(t.venue_id))}?ref=pnm_daily_tournaments`} legacyBehavior>
                            <a className="card-link" data-testid="daily-commander-waitlist-link">Join Waitlist</a>
                        </Link>
                        <Link href={`/hub/commander/check-in/${encodeURIComponent(String(t.venue_id))}?ref=pnm_daily_tournaments`} legacyBehavior>
                            <a className="card-link" data-testid="daily-commander-checkin-link">Check-In &amp; Remind</a>
                        </Link>
                    </>
                )}
                <Link href={warmupHref} legacyBehavior>
                    <a className="card-link" data-testid="daily-warmup-link">
                        {isBountyEvt ? 'PKO Warmup' : isTurboEvt ? '20BB Warmup' : 'GTO Warmup'}
                    </a>
                </Link>
                {typeof onReportOutdated === 'function' && isRealVenue && (
                    <button
                        type="button"
                        className="card-link"
                        data-testid="daily-report-outdated-btn"
                        onClick={() => onReportOutdated(t)}
                        style={{ cursor: 'pointer' }}
                    >
                        Report Outdated
                    </button>
                )}
                <Link
                    href={buildBankrollSessionHandoffUrl(t)}
                    legacyBehavior
                >
                    <a className="card-link" data-testid="daily-log-tournament-link">Log Tournament</a>
                </Link>
                {typeof onTogglePlan === 'function' && (
                    <button
                        type="button"
                        className="card-link"
                        data-testid="daily-plan-toggle-btn"
                        aria-pressed={isPlanned ? 'true' : 'false'}
                        onClick={() => onTogglePlan(t)}
                        style={{ cursor: 'pointer' }}
                    >
                        {isPlanned ? 'In Plan' : '+ Plan'}
                    </button>
                )}
                <ShareTournamentButton tournament={t} className="card-link" testId="daily-share-event" />
                    </div>
                </details>
            </div>
        </div>
    );
});
