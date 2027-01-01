/**
 * TOUR DETAIL PAGE - Tour information and series overview
 * Displays tour details, about info, upcoming series,
 * activity feed, tournament results, and notification opt-in
 */

import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey';
import SEOHead from '../../../src/components/seo/SEOHead';
import useHasMounted from '../../../src/hooks/useHasMounted';
import Link from 'next/link';
import { useState, useEffect } from 'react';
import useSWR from 'swr';
import { detailSnapshot } from '../../../src/lib/poker-near-me/detailSnapshot.mjs';
import { useRouter } from 'next/router';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import PnmImageHeader from '../../../src/components/poker-near-me/PnmImageHeader';
import HamburgerMenu from '../../../src/components/ui/HamburgerMenu';
import StopScheduleModal from '../../../src/components/tours/StopScheduleModal';
import { busEmit, eventBus, EventType } from '../../../src/engine/EventBus';
import TourPageSummary from '../../../src/components/seo/TourPageSummary';
import { tourSeo, tourSchema, registryCodeForTour, tourCanonical } from '../../../src/lib/seo/tourPageSeo';
import { DeepRouteNotice } from '../../../src/components/poker-near-me/DeepRouteSignalDeck';
import { PokerNearMeConsoleIcon, PokerNearMePanelShell } from '../../../src/components/poker-near-me/PokerNearMeConsole';
import tourSourceRegistry from '../../../data/tour-source-registry.json';
import {
  tourCalendarToday,
  tourPageSchedule,
  upcomingRegistryEvents,
} from '../../../src/lib/poker-near-me/tourStopCalendar.mjs';
import { formatPokerMoney, inferCurrencyForEvent } from '../../../src/lib/poker-near-me/currencyFormat.mjs';
import FestivalItineraryBuilder from '../../../src/components/poker-near-me/FestivalItineraryBuilder';
import FestivalBudgetEstimator from '../../../src/components/poker-near-me/FestivalBudgetEstimator';
import SkipToMainLink from '../../../src/components/poker-near-me/SkipToMainLink';
import PrintScheduleButton from '../../../src/components/poker-near-me/PrintScheduleButton';
import TournamentValueBadges from '../../../src/components/poker-near-me/TournamentValueBadges';
import VenueOfflineBanner from '../../../src/components/poker-near-me/VenueOfflineBanner';
import { getItineraryEventKey } from '../../../src/lib/poker-near-me/tournamentValue.mjs';
import { readPnmOfflineCache, writePnmOfflineCache, isBrowserOffline } from '../../../src/lib/poker-near-me/offlineCache';

/**
 * A server read that cannot stall the page: the tour page renders from the
 * bundle if the catalog does not answer in time, and the browser refreshes
 * the schedule over SWR either way.
 */
const TOUR_SSR_READ_TIMEOUT_MS = 4000;
function withTourReadTimeout(promise) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true }), TOUR_SSR_READ_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}


const TOUR_COLORS = {
  'WSOP': { bg: '#3f90b9', text: '#05080c', tone: 'gold' },
  'WPT': { bg: '#123753', text: '#f4f7fb', tone: 'blue' },
  'WSOPC': { bg: '#3f90b9', text: '#05080c', tone: 'gold' },
  'MSPT': { bg: '#123753', text: '#f4f7fb', tone: 'blue' },
  'RGPS': { bg: '#123753', text: '#f4f7fb', tone: 'blue' },
  'PGT': { bg: '#123753', text: '#f4f7fb', tone: 'blue' },
  'TRITON': { bg: '#123753', text: '#f4f7fb', tone: 'blue' },
  'NAPT': { bg: '#123753', text: '#f4f7fb', tone: 'blue' },
  'CPPT': { bg: '#123753', text: '#f4f7fb', tone: 'blue' },
  'BPO': { bg: '#123753', text: '#f4f7fb', tone: 'blue' },
  'FPN': { bg: '#123753', text: '#f4f7fb', tone: 'blue' },
  'LIPS': { bg: '#123753', text: '#f4f7fb', tone: 'blue' },
  'ROUGHRIDER': { bg: '#123753', text: '#f4f7fb', tone: 'blue' },
  'default': { bg: '#123753', text: '#f4f7fb', tone: 'blue' },
};

const TOUR_TYPE_LABELS = {
  major: 'Major',
  circuit: 'Circuit',
  regional: 'Regional',
  high_roller: 'High Roller',
  grassroots: 'Grassroots',
  charity: 'Charity',
};

const ACTIVITY_TYPE_LABELS = {
  update: 'Update',
  announcement: 'Announcement',
  promotion: 'Promotion',
  result: 'Result',
};

function formatDate(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr + 'T00:00:00');
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDateRange(startDate, endDate) {
  if (!startDate) return 'TBD';
  const start = new Date(startDate + 'T00:00:00');
  const end = endDate ? new Date(endDate + 'T00:00:00') : null;

  const startFormatted = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  if (!end) return startFormatted;

  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  const sameYear = start.getFullYear() === end.getFullYear();

  if (sameMonth) {
    return startFormatted + ' - ' + end.getDate() + ', ' + end.getFullYear();
  }
  if (sameYear) {
    const endFormatted = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return startFormatted + ' - ' + endFormatted + ', ' + end.getFullYear();
  }

  const endFull = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return startFormatted + ', ' + start.getFullYear() + ' - ' + endFull;
}

function formatMoney(amount, currency = 'USD') {
  return formatPokerMoney(amount, { currency, compact: true, freeLabel: 'Free', emptyLabel: '' });
}

function timeAgo(dateStr) {
  if (!dateStr) return '';
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just Now';
  if (diffMins < 60) return diffMins + 'm Ago';
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return diffHours + 'h Ago';
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return diffDays + 'd Ago';
  const diffMonths = Math.floor(diffDays / 30);
  return diffMonths + 'mo Ago';
}

function getBuyInTier(amount) {
  if (!amount) return 'tbd';
  if (amount < 500) return 'value';
  if (amount < 1000) return 'low';
  if (amount < 2500) return 'mid';
  if (amount < 10000) return 'midhi';
  if (amount < 25000) return 'high';
  if (amount < 100000) return 'super';
  return 'ultra';
}

/**
 * AEO phase 3 (2026-09-18). This page had no data function at all, so Next
 * statically optimised it, router.isReady was false on the server, and the
 * guard below returned null for every crawler: 29 tour routes in the sitemap
 * answered 200 with zero words and no title.
 *
 * This resolves the tour's identity on the server. The bundled registry
 * covers 25 tours and needs no network; the sitemap also lists tours that
 * live only in Supabase, so those are looked up, briefly, and a failure
 * falls back to the code rather than taking the page down.
 *
 * 2026-09-19: THE SCHEDULE COMES WITH IT. The earlier note here said the
 * schedule stays on SWR. Measured afterwards, that left every tour page
 * serving the same 190 words with only the name changed, while the summary
 * copy promised a list of stops. The bundled registry holds 82 stops across
 * the tours it covers and needs no network, so the stops and the published
 * events are resolved here and rendered on the server. What lives only in
 * Supabase still arrives over SWR, unchanged.
 */
export async function getServerSideProps({ params, req, res, query }) {
  const rawCode = String(params?.code || '').trim().replace(/\.(md|ics)$/i, '');
  if (rawCode === '[code]' || /^\[.+\]$/.test(rawCode)) {
    return { redirect: { destination: '/hub/poker-tours', permanent: true } };
  }
  const code = rawCode.toUpperCase();
  if (!/^[A-Z0-9_-]{1,32}$/.test(code)) return { notFound: true };

  const registryEntry = tourSourceRegistry?.tours?.[code] || null;
  let dbName = null;
  let dbType = null;
  let dbSite = null;
  let dbRow = null;

  // DOES THIS TOUR EXIST AT ALL (2026-09-29).
  //
  // A code the bundled registry does not carry and the catalog has never
  // heard of used to be answered with a complete tour page assembled out of
  // the code itself: /hub/tours/NOPE123 served "NOPE123 Poker Tour" with the
  // line "is a Poker Tour Followed On Smarter.Poker", status 200 and an
  // indexable canonical. That is a soft 404, and worse than a missing page,
  // because it states as fact that a tour exists. `identity` carries the
  // honest answer and the page below refuses to name a tour it cannot find.
  let identity = registryEntry ? 'known' : 'not-found';
  let client = null;

  // The live catalog row is read for every tour, not only for tours the
  // bundle lacks: it carries the tour's current type and the sites its
  // schedule is published on. A failure here is fatal only for a tour the
  // bundle does not know.
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = serviceRoleKeyOrNull('page:hub/tours/[code]');
    if (url && key) {
      const { createClient } = await import('@supabase/supabase-js');
      client = createClient(url, key);
      const result = await withTourReadTimeout(client
        .from('tour_source_registry')
        .select('tour_name, tour_type, official_website, schedule_url, alternate_urls, headquarters, established_year, notes, regions')
        .eq('tour_code', code)
        .maybeSingle());
      const { data, error, timedOut } = result || {};
      if (error || timedOut) {
        console.warn('[tours] identity lookup failed:', timedOut ? 'timeout' : (error?.message || error));
        if (!registryEntry) identity = 'unavailable';
      } else if (data) {
        identity = 'known';
      }
      // A bundled tour keeps its bundled name (its pages are indexed under
      // it); its type follows the live row, as /api/poker/tours does.
      dbName = registryEntry ? null : (data?.tour_name || null);
      dbType = data?.tour_type || null;
      dbSite = data?.official_website || null;
      dbRow = data || null;
    } else if (!registryEntry) {
      // The catalog was never asked. Fifteen of the tours in the sitemap
      // live only in the database, so "no such tour" would be a guess
      // here; "come back" is the truth.
      identity = 'unavailable';
    }
  } catch (e) {
    console.warn('[tours] identity lookup failed:', e?.message || e);
    if (!registryEntry) identity = 'unavailable';
  }

  if (identity !== 'known') {
    // A 404 caches briefly, so one bad code costs one lookup and a mistake
    // clears itself; an unreachable catalog is a 503 that is not cached at
    // all. Same shape as pages/hub/series/[id].js.
    if (identity === 'not-found') {
      res.statusCode = 404;
      res.setHeader('Cache-Control', 'public, s-maxage=60');
    } else {
      res.statusCode = 503;
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Retry-After', '120');
    }
    return {
      props: {
        seo: { code, name: null, type: null, website: null, canonical: tourCanonical(code) },
        stops: [],
        events: [],
        facts: null,
        identity,
      },
    };
  }

  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    String(params?.code || '').endsWith('.md') ||
    req?.url?.includes('format=md');
  const isCalendarRequested =
    acceptHeader.includes('text/calendar') ||
    query?.format === 'ics' ||
    String(params?.code || '').endsWith('.ics') ||
    req?.url?.includes('format=ics');

  // ONE URL FOR A TOUR (AEO phase 3, 2026-09-18). ROUGHRIDER and RRPT are
  // the same tour under two codes, and both pages declared themselves
  // canonical. The sitemap now offers only the registry code; this hands
  // the duplicate's authority to it rather than splitting the two.
  const seo = tourSeo(code, registryEntry, dbName, dbType);
  const canonicalCode = registryCodeForTour(
    { code, name: seo.name, website: dbSite },
    tourSourceRegistry?.tours,
  );
  if (canonicalCode && canonicalCode !== code) seo.canonical = tourCanonical(canonicalCode);

  const canonicalTargetCode = canonicalCode && canonicalCode !== code ? canonicalCode : code;
  if (!isMarkdownRequested && !isCalendarRequested && rawCode !== canonicalTargetCode) {
    return {
      redirect: {
        destination: `/hub/tours/${encodeURIComponent(canonicalTargetCode)}`,
        permanent: true,
      },
    };
  }

  // THE SCHEDULE ON THE SERVER (2026-11-30). This used to print the bundled
  // stops_2026 list with no date filter and no year: on 2026-11-29 the LIPS
  // page offered April 2026 stops while the database held its December ones,
  // and every past stop was published as EventScheduled. The database stops
  // come first now (upcoming soonest first, then past ones marked past); the
  // bundled list is used only when the database has none, and then only its
  // stops that have not ended. Every date carries its year.
  const today = tourCalendarToday();
  let databaseStops = [];
  if (client) {
    try {
      const { databaseTourStops, readTourScheduleRowsForTour, tourScheduleSourceIdentity } = await import('../../../src/lib/poker/tourSchedule.mjs');
      const rows = await withTourReadTimeout(readTourScheduleRowsForTour(client, code));
      if (Array.isArray(rows)) {
        databaseStops = databaseTourStops(rows, [tourScheduleSourceIdentity(code, registryEntry, dbRow)]);
      }
    } catch (e) {
      // The catalog could not be read: the page falls back to the bundled
      // stops that have not ended, and the browser refreshes over SWR.
      databaseStops = [];
      console.warn('[tours] schedule read failed:', e?.message || e);
    }
  }
  const schedule = tourPageSchedule({
    databaseStops,
    registryStops: Array.isArray(registryEntry?.stops_2026) ? registryEntry.stops_2026 : [],
    today,
  });
  // Caps are generous enough to carry every tour (WSOP publishes 100 events)
  // without letting one grow the server HTML without limit.
  const stops = schedule.stops.slice(0, 40).map((stop) => ({
    name: String(stop?.name || '').trim(),
    venue: String(stop?.venue || '').trim() || null,
    location: String(stop?.location || '').trim() || null,
    dates: stop.dates || null,
    start_date: stop.start_date,
    end_date: stop.end_date,
    timing: stop.timing,
    buyin_range: stop?.buyin_range || null,
    buyin: Number.isFinite(stop?.buyin) ? stop.buyin : null,
    events_count: Number.isFinite(stop?.events_count) ? stop.events_count : null,
    flagship: stop?.flagship || null,
    status: stop?.status || null,
  })).filter((stop) => stop.name);
  // The bundled events belong to the bundled schedule: shown only when the
  // page is showing that schedule, and only the ones still to come.
  const events = schedule.source !== 'database'
    ? upcomingRegistryEvents(Array.isArray(registryEntry?.series_2026) ? registryEntry.series_2026 : [], today)
      .slice(0, 120).map((event) => ({
        name: String(event?.name || '').trim(),
        dates: event.dates || null,
        buyin: Number.isFinite(event?.buyin) ? event.buyin : null,
        game: event?.game || null,
      })).filter((event) => event.name)
    : [];
  // The graph publishes only stops still to come: a finished stop marked
  // EventScheduled is a false statement to a crawler.
  const schemaStops = stops.filter((stop) => stop.timing !== 'past');

  // WHAT IS KNOWN ABOUT THE TOUR ITSELF. Fifteen of the twenty eight tours
  // in the sitemap live only in Supabase and have no stops anywhere, so
  // without these the pages for LODGE, VENETIAN, SEMINOLE and the rest are
  // the same words with a different name. Measured on production, three of
  // them were byte identical below the title.
  const buyins = registryEntry?.typical_buyins || null;
  const facts = {
    headquarters: (registryEntry?.headquarters || dbRow?.headquarters || '').trim() || null,
    established: registryEntry?.established || dbRow?.established_year || null,
    regions: Array.isArray(registryEntry?.regions)
      ? registryEntry.regions.slice(0, 8)
      : (Array.isArray(dbRow?.regions) ? dbRow.regions.slice(0, 8) : []),
    notes: (registryEntry?.notes || dbRow?.notes || '').trim() || null,
    buyinMin: Number.isFinite(buyins?.min) ? buyins.min : null,
    buyinMax: Number.isFinite(buyins?.max) ? buyins.max : null,
    mainEvent: Number.isFinite(buyins?.main_event) ? buyins.main_event : null,
  };

  if (isMarkdownRequested) {
    const { renderTourMarkdown } = await import('../../../src/lib/seo/markdownIngestion.mjs');
    const mdStops = stops.map((stop) => (stop.timing === 'past'
      ? { ...stop, dates: `${stop.dates || 'Dates Not Announced'} (Past)` }
      : stop));
    const mdContent = renderTourMarkdown({ seo, stops: mdStops, events, facts });
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  if (isCalendarRequested) {
    const { buildTourIcs } = await import('../../../src/lib/poker-near-me/calendarExport.mjs');
    // A calendar file carries only what is still to come.
    const icsContent = buildTourIcs({ seo, stops: schemaStops, events });
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="${code.toLowerCase()}-schedule.ics"`);
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.write(icsContent);
    res.end();
    return { props: {} };
  }

  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
  return { props: { seo, stops, schemaStops, events, facts } };
}

export default function TourDetailPage({ seo, stops = [], schemaStops = null, events = [], facts = null, identity = 'known' }) {
  const hasMounted = useHasMounted();
  const router = useRouter();
  const { code } = router.query;
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('schedule');
  const [eventFilter, setEventFilter] = useState('');
  useEffect(() => {
    setEventFilter('');
  }, [activeTab]);
  const [gameFilter, setGameFilter] = useState('all');
  const [buyinFilter, setBuyinFilter] = useState('all');
  const [gtdOnly, setGtdOnly] = useState(false);
  const [eventSort, setEventSort] = useState('default');
  const [selectedStop, setSelectedStop] = useState(null);


  const [isFollowed, setIsFollowed] = useState(false);
  const [shareMessage, setShareMessage] = useState('');
  const [notifPermission, setNotifPermission] = useState('default');

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) setNotifPermission(Notification.permission);
  }, []);

  // Fast-load follow state from localStorage (instant, zero network round-trip)
  useEffect(() => {
    if (!code) return;
    try {
      const followed = JSON.parse(localStorage.getItem('followed-tours') || '[]');
      if (followed.includes(String(code))) setIsFollowed(true);
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
  }, [code]);

  // Load follow state from Supabase API (with JWT for authenticated users)
  // CRITICAL: Only call check_user with a real UUID - fake IDs always return false and override localStorage
  useEffect(() => {
    if (!code) return;
    let accessToken = null;
    let userId = null;
    try {
      const _pa = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}');
      accessToken = _pa?.access_token || null;
      if (!accessToken) {
        const sbKeys = Object.keys(localStorage || {}).filter(k => k.startsWith('sb-') && k.endsWith('-auth-token'));
        if (sbKeys.length > 0) accessToken = JSON.parse(localStorage.getItem(sbKeys[0]) || '{}')?.access_token || null;
      }
      // Extract user UUID from JWT payload
      if (accessToken) {
        try {
          const sub = JSON.parse(atob(accessToken.split('.')[1]));
          userId = sub?.sub || null;
        } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
      }
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
    // Only query follow state if we have a real authenticated UUID
    if (!userId) return;
    const headers = { 'Authorization': 'Bearer ' + accessToken };
    fetch('/api/poker/follow?page_type=tour&page_id=' + encodeURIComponent(code) + '&check_user=' + encodeURIComponent(userId), { headers })
      .then(r => r.json())
      .then(d => { if (d.is_following !== undefined) setIsFollowed(d.is_following); })
      .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
  }, [code]);

  // Listen to cross-tab Follow events
  useEffect(() => {
    if (!code) return;
    const unsub = eventBus.on(EventType.SOCIAL_FOLLOW_CHANGED, (e) => {
      const { followedId, added } = e.payload || {};
      if (followedId === String(code) && typeof added === 'boolean') {
        setIsFollowed(added);
      }
    });
    return () => unsub();
  }, [code]);

  // SWR — parallel fetch all tour data
  const swrKey = code && identity === 'known'
    ? `/api/poker/tours?tour_code=${encodeURIComponent(code)}&include_series=true`
    : null;
  const detailResponse = useSWR(swrKey, async () => {
    const [tourRes, activityRes, resultsRes, followRes] = await Promise.all([
      fetch('/api/poker/tours?tour_code=' + encodeURIComponent(code) + '&include_series=true').catch(() => ({ ok: false })),
      fetch('/api/poker/activity?page_type=tour&page_id=' + encodeURIComponent(code) + '&limit=10').catch(() => ({ ok: false })),
      fetch('/api/poker/results?tour_code=' + encodeURIComponent(code) + '&limit=10').catch(() => ({ ok: false })),
      fetch('/api/poker/follow?page_type=tour&page_id=' + encodeURIComponent(code)).catch(() => ({ ok: false }))
    ]);
    if (!tourRes.ok) throw new Error(`Request failed (${tourRes.status})`);
    const tj = await tourRes.json();
    const aj = activityRes.ok ? await activityRes.json().catch(() => ({})) : {};
    const rj = resultsRes.ok ? await resultsRes.json().catch(() => ({})) : {};
    const fj = followRes.ok ? await followRes.json().catch(() => ({})) : {};
    const tourPayload = {
      tour: tj.data && tj.data.length > 0 ? tj.data[0] : null,
      activities: aj.success ? (Array.isArray(aj.activities || aj.data) ? (aj.activities || aj.data) : []) : [],
      results: rj.success && Array.isArray(rj.data) ? rj.data : [],
      followerCount: fj.success ? (fj.follower_count || 0) : 0
    };
    if (tourPayload.tour && code && typeof writePnmOfflineCache === 'function') {
      writePnmOfflineCache(`tour:${code}`, tourPayload);
    }
    return tourPayload;
  });
  const { data: swrData, isLoading: loading, error, mutate: mutateTour } = detailSnapshot(hasMounted, detailResponse);
  const [offlineTourFallback, setOfflineTourFallback] = useState(null);
  useEffect(() => {
    if (!code || swrData) {
      if (offlineTourFallback) setOfflineTourFallback(null);
      return;
    }
    if (error || (typeof isBrowserOffline === 'function' && isBrowserOffline())) {
      const cached = typeof readPnmOfflineCache === 'function'
        ? readPnmOfflineCache(`tour:${code}`, { allowExpiredWhenOffline: true, allowExpired: Boolean(error) })
        : null;
      if (cached?.data) setOfflineTourFallback(cached);
    }
  }, [code, swrData, error]);
  const effectiveTourData = swrData || offlineTourFallback?.data || null;
  const tour = effectiveTourData?.tour || null;
  const activities = effectiveTourData?.activities || [];
  const results = effectiveTourData?.results || [];
  const [localFollowerCount, setFollowerCount] = useState(null);
  const followerCount = localFollowerCount !== null ? localFollowerCount : (effectiveTourData?.followerCount || 0);

  // Smarter.Poker Standard: fetch full event schedule (only when tour identity is known)
  const scheduleKey = code && identity === 'known'
    ? `/api/poker/tour-schedule?tour_code=${encodeURIComponent(code)}&all_stops=true&pdf_detail=true`
    : null;
  const scheduleResponse = useSWR(scheduleKey, url => fetch(url).then(r => r.json()).catch(() => null));
  const { data: scheduleData } = detailSnapshot(hasMounted, scheduleResponse);
  const allStops = scheduleData?.stops || [];
  const currentStop = allStops.find(s => s.stop_type === 'current') || allStops.find(s => s.stop_type === 'next') || null;
  const allEvents = scheduleData?.events ||
    allStops.flatMap(s => (s.events || []).map(e => ({ ...e, _stop_type: s.stop_type }))) || [];
  const currentStopType = currentStop?.stop_type || null;

  // The tour payload's own stop list, read the same way the server read it:
  // database stops with past ones marked, or the bundled list's stops that
  // have not ended. Bundled events are offered only alongside the bundled
  // schedule, and only the ones still to come.
  const calendarToday = tourCalendarToday();
  const payloadIsDatabase = tour?.schedule_source === 'database_recorded';
  const payloadSchedule = tourPageSchedule({
    databaseStops: payloadIsDatabase ? (tour?.stops_2026 || []) : [],
    registryStops: payloadIsDatabase ? [] : (tour?.stops_2026 || []),
    today: calendarToday,
  });
  const payloadStops = payloadSchedule.stops;
  const registryEvents = payloadIsDatabase ? [] : upcomingRegistryEvents(tour?.series_2026 || [], calendarToday);
  const stopTypeLabel = (type) => ({ current: 'Live Now', next: 'Next', past: 'Past' }[type] || null);

  function handleFollow() {
    const newState = !isFollowed;
    const prevState = isFollowed;
    const prevCount = localFollowerCount !== null ? localFollowerCount : (swrData?.followerCount || 0);
    setIsFollowed(newState);
    setFollowerCount(prev => {
      const base = prev !== null ? prev : (swrData?.followerCount || 0);
      return newState ? base + 1 : Math.max(0, base - 1);
    });

    // Persist follow state to localStorage for instant load next visit
    try {
      const tourCode = String(code);
      const followed = JSON.parse(localStorage.getItem('followed-tours') || '[]');
      const updated = newState
        ? (followed.includes(tourCode) ? followed : [...followed, tourCode])
        : followed.filter(t => t !== tourCode);
      localStorage.setItem('followed-tours', JSON.stringify(updated));
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

    // Persist follow state via API (JWT required)
    const fetchHeaders = { 'Content-Type': 'application/json' };
    try {
      const _hf_auth = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}');
      const _hf_tok = _hf_auth?.access_token || null;
      if (_hf_tok) {
        fetchHeaders['Authorization'] = 'Bearer ' + _hf_tok;
      } else {
        const sbKeys = Object.keys(localStorage || {}).filter(k => k.startsWith('sb-') && k.endsWith('-auth-token'));
        if (sbKeys.length > 0) {
          const tokenData = JSON.parse(localStorage.getItem(sbKeys[0]) || '{}');
          if (tokenData.access_token) fetchHeaders['Authorization'] = 'Bearer ' + tokenData.access_token;
        }
      }
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
    const rollbackTourFollow = () => {
      setIsFollowed(prevState);
      setFollowerCount(prevCount);
      try {
        const tourCode = String(code);
        const followed = JSON.parse(localStorage.getItem('followed-tours') || '[]');
        const rolled = prevState
          ? (followed.includes(tourCode) ? followed : [...followed, tourCode])
          : followed.filter(t => t !== tourCode);
        localStorage.setItem('followed-tours', JSON.stringify(rolled));
      } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
    };
    if (!fetchHeaders['Authorization']) {
      rollbackTourFollow();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sp:open-quick-signup', { detail: { source: 'tour_follow' } }));
      }
      return;
    }
    fetch('/api/poker/follow', {
      method: 'POST',
      headers: fetchHeaders,
      body: JSON.stringify({
        page_type: 'tour',
        page_id: code,
        action: newState ? 'follow' : 'unfollow',
      }),
    })
    .then(r => r.json())
    .then(data => {
      if (!data.success && data.error !== undefined) {
        rollbackTourFollow();
      } else {
        try { busEmit.socialFollowChanged(code, 'tour-detail', { added: newState }); } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
      }
    })
    .catch(e => {
      console.warn('[App] Handled promise rejection:', e?.message || e);
      rollbackTourFollow();
    });
  }

  function getAnonymousUserId() {
    try {
      let uid = localStorage.getItem('sp-anon-uid');
      if (!uid) {
        uid = 'anon-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem('sp-anon-uid', uid);
      }
      return uid;
    } catch {
      return 'anon-fallback';
    }
  }

  const [tourItineraryIds, setTourItineraryIds] = useState([]);
  useEffect(() => {
    if (typeof window === 'undefined' || !code) return;
    try {
      const urlItinerary = new URLSearchParams(window.location.search).get('itinerary');
      if (urlItinerary) {
        const parsed = urlItinerary.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 40);
        if (parsed.length > 0) {
          setTourItineraryIds(parsed);
          return;
        }
      }
      const saved = JSON.parse(window.localStorage.getItem(`sp_pnm_itinerary_v1:tour:${code}`) || '[]');
      if (Array.isArray(saved)) setTourItineraryIds(saved.map(String));
    } catch { /* ignore */ }
  }, [code, router.asPath]);
  function toggleTourPlanEvent(evtId) {
    const key = String(evtId);
    setTourItineraryIds((prev) => {
      const next = prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key];
      try {
        if (typeof window !== 'undefined' && code) {
          window.localStorage.setItem(`sp_pnm_itinerary_v1:tour:${code}`, JSON.stringify(next));
        }
      } catch { /* ignore */ }
      return next;
    });
  }
  function clearTourPlan() {
    setTourItineraryIds([]);
    try {
      if (typeof window !== 'undefined' && code) {
        window.localStorage.removeItem(`sp_pnm_itinerary_v1:tour:${code}`);
        const url = new URL(window.location.href);
        if (url.searchParams.has('itinerary')) {
          url.searchParams.delete('itinerary');
          window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        }
      }
    } catch { /* ignore */ }
  }

  function handleShare() {
    const url = window.location.href;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(() => {
        setShareMessage('Link Copied');
        setTimeout(() => setShareMessage(''), 2000);
      }).catch(() => {
        setShareMessage('Failed To Copy');
        setTimeout(() => setShareMessage(''), 2000);
      });
    } else {
      setShareMessage('Copy Not Supported');
      setTimeout(() => setShareMessage(''), 2000);
    }
  }

  function handleEnableNotifications() {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    Notification.requestPermission().then(function (permission) {
      setNotifPermission(permission);
    }).catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
  }

  const upperCode = String(code || seo?.code || '').trim().toUpperCase();
  const tourColor = TOUR_COLORS[upperCode] || TOUR_COLORS['default'];
  const tourTypeLabel = tour ? (TOUR_TYPE_LABELS[tour.tour_type] || tour.tour_type) : '';

  // NOTHING TRUE TO SHOW (2026-09-29). A code with no tour behind it, or a
  // catalog that could not be reached, gets a painted answer that names no
  // tour, carries noindex, and offers the real places to go next. The server
  // has already answered 404 or 503; this is what a reader sees.
  if (identity !== 'known') {
    const missing = identity === 'not-found';
    return (
      <>
        <SEOHead
          title={missing ? 'Tour Not Found' : 'Tour Directory Unavailable'}
          description={missing
            ? 'This poker tour code is not in the Smarter.Poker tour directory. Browse every poker tour and stop schedule on Smarter.Poker instead.'
            : 'The Smarter.Poker tour directory could not be reached. Browse every poker tour and stop schedule on Smarter.Poker.'}
          noindex={true}
        />
        <UniversalHeader
          pageDepth={2}
          onMenuClick={() => setMenuOpen(true)}
          onBackClick={() => {
            router.back();
          }}
        />
        <PokerNearMeFamilyNav />
        <HamburgerMenu isOpen={menuOpen} onClose={() => setMenuOpen(false)} />
        <SkipToMainLink targetId="main-content" />
        <main id="main-content" className="tour-page" data-pnm-secondary-foundation="interaction-v1">
          <DeepRouteNotice
            eyebrow="Poker Tours"
            title={missing ? 'Tour Not Found' : 'Directory Unavailable'}
            titleId="tour-notice-title"
            pill={missing ? 'Not Found' : 'Retry Soon'}
            pillInk={missing ? 'red' : 'gold'}
            crest="locator"
            body={missing
              ? `No poker tour is published under the code ${seo?.code || ''}. Smarter.Poker does not invent a tour to fill a page, so there is nothing here to show.`
              : 'The tour directory could not be reached just now, so this page cannot say whether any tour uses this code. Please try again in a few minutes.'}
            detail={missing ? 'Every tour Smarter.Poker tracks is listed in the tour directory.' : null}
            links={[
              { href: '/hub/poker-tours', label: 'All Poker Tours' },
              { href: '/hub/poker-series', label: 'All Poker Series' },
              { href: '/hub/poker-near-me/lobby', label: 'Poker Near Me' },
            ]}
          />
        </main>
      </>
    );
  }

  // The head and the summary are built from props alone, not from
  // router.query and not from SWR, so the server HTML, the hydrating render
  // and every later render agree, and they are present whether or not the
  // rest of the page ever paints. Deriving the name from SWR instead would
  // rewrite the title and the JSON-LD after hydration, which no crawler
  // would ever see and which only risks a mismatch.
  const seoHead = (
    <SEOHead
      title={seo.title}
      description={seo.description}
      canonical={seo.canonical}
      ogImage={`https://smarter.poker/api/og/tool-card?tool=tours&title=${encodeURIComponent(seo.name || seo.code || 'Poker Tour')}&statLabel=POKER%20TOUR&statValue=${encodeURIComponent(stops.length > 0 ? `${stops.length} STOPS` : 'SCHEDULE')}`}
      jsonLd={tourSchema({ ...seo, stops: Array.isArray(schemaStops) ? schemaStops : stops })}
      markdownUrl={seo?.canonical ? `https://smarter.poker${seo.canonical}.md` : undefined}
      calendarUrl={seo?.canonical ? `https://smarter.poker${seo.canonical}.ics` : undefined}
    />
  );
  const seoSummary = (
    <TourPageSummary
      code={seo.code}
      name={seo.name}
      type={seo.type}
      website={seo.website}
      stops={stops}
      events={events}
      facts={facts}
    />
  );

  // Server render, and the hydrating render, take this branch. The summary
  // sits at the foot of the full page below, where it reads as a footer
  // rather than as something wedged above the header.
  if (!router.isReady) {
    return (
      <>
        {seoHead}
        {seoSummary}
      </>
    );
  }

  return (
    <>
      {seoHead}

      <UniversalHeader 
        pageDepth={2} 
        onMenuClick={() => setMenuOpen(true)}
        onBackClick={() => {
          router.back();
        }}
      />
      <PokerNearMeFamilyNav />
      <div className="smarterdesign pnm-sd-top">
        <PnmImageHeader route="tours" title="Poker Tour" heading="p" />
      </div>

      <HamburgerMenu
          isOpen={menuOpen}
          onClose={() => setMenuOpen(false)}
      />

      {/* ── Full-Screen Stop Schedule Modal ── */}
      {selectedStop && (
        <StopScheduleModal
          stop={selectedStop}
          tourCode={String(code)}
          tourName={tour?.tour_name}
          tourColor={tourColor}
          onClose={() => setSelectedStop(null)}
        />
      )}

      <SkipToMainLink targetId="main-content" />
      <main id="main-content" className="tour-page" data-pnm-secondary-foundation="interaction-v1">
        {!loading && !error && typeof FestivalBudgetEstimator === 'function' && (
          <FestivalBudgetEstimator
            currency={inferCurrencyForEvent(tour || {})}
            events={events}
            metadata={{
              mainEventBuyin: facts?.mainEvent,
              buyinMin: facts?.buyinMin,
              buyinMax: facts?.buyinMax,
              stops: stops,
            }}
            title={tour?.tour_name || seo?.name || code || 'Poker Tour'}
          />
        )}
        {/* The spinner is for the reader who is waiting. On the server
            nothing is waiting, and the summary already carries the stops, so
            saying it is still loading contradicts the page it sits in
            (AEO phase 3, 2026-09-19). */}
        {hasMounted && loading && (
          <PokerNearMePanelShell as="section" className="tour-state" bodyClassName="tour-state__body" aria-live="polite">
            <PokerNearMeConsoleIcon name="calendar" className="tour-state__icon" />
            <p className="loading-text">Loading Tour Details...</p>
          </PokerNearMePanelShell>
        )}

        {error && !loading && (
          <PokerNearMePanelShell as="section" className="tour-state" bodyClassName="tour-state__body" role="alert">
            <PokerNearMeConsoleIcon name="alert" className="tour-state__icon" />
            <h2 className="error-title">Tour Not Found</h2>
            <p className="error-text">{error?.message || 'An Error Occurred Loading This Tour.'}</p>
          </PokerNearMePanelShell>
        )}

        {tour && !loading && (
          <>
            {/* Header Section */}
            <PokerNearMePanelShell as="section" className="tour-header" bodyClassName="tour-header__body">
              <div className="header-content">

                <nav className="breadcrumb-nav" aria-label="Breadcrumb">
                  <ol className="breadcrumb-list">
                    <li className="breadcrumb-item">
                      <Link href="/hub" legacyBehavior><a className="breadcrumb-link">Hub</a></Link>
                      <span className="breadcrumb-sep">/</span>
                    </li>
                    <li className="breadcrumb-item">
                      <Link href="/hub/poker-near-me/lobby" legacyBehavior><a className="breadcrumb-link">Poker Near Me</a></Link>
                      <span className="breadcrumb-sep">/</span>
                    </li>
                    <li className="breadcrumb-item">
                      <Link href="/hub/poker-tours" legacyBehavior><a className="breadcrumb-link">Poker Tours</a></Link>
                      <span className="breadcrumb-sep">/</span>
                    </li>
                    <li className="breadcrumb-item breadcrumb-current">
                      {tour.tour_name}
                    </li>
                  </ol>
                </nav>

                <div className="header-top-row">
                  <h2 className="tour-name">{tour.tour_name}</h2>
                  <div className="header-actions">
                    <button
                      type="button"
                      className={'tour-action follow-btn' + (isFollowed ? ' followed' : '')}
                      onClick={handleFollow}
                    >
                      <PokerNearMeConsoleIcon name="saved" className="tour-action__icon" />
                      {isFollowed ? 'Following' : 'Follow'}
                      {followerCount > 0 && <span className="follow-count">{followerCount}</span>}
                    </button>
                    <button type="button" className="tour-action share-btn" onClick={handleShare}>
                      <PokerNearMeConsoleIcon name="share" className="tour-action__icon" />
                      Share
                    </button>
                    {seo?.canonical && (
                      <a
                        href={`webcal://smarter.poker${seo.canonical}.ics`}
                        className="tour-action share-btn"
                        title="Subscribe To Tour Schedule Calendar Feed"
                      >
                        <PokerNearMeConsoleIcon name="calendar" className="tour-action__icon" />
                        Subscribe ICS
                      </a>
                    )}
                    {shareMessage && <span className="share-message">{shareMessage}</span>}
                  </div>
                </div>

                <div className="badges-row">
                  <span className="tour-code-badge" data-tone={tourColor.tone}>
                    {tour.tour_code}
                  </span>
                  {tourTypeLabel && (
                    <span className="tour-type-badge">
                      {tourTypeLabel}
                    </span>
                  )}
                </div>

                {tour.headquarters && (
                  <div className="headquarters">
                    <PokerNearMeConsoleIcon name="location" className="tour-meta-icon" />
                    <span>{tour.headquarters}</span>
                  </div>
                )}
              </div>
            </PokerNearMePanelShell>

                        {/* ══ SMARTER.POKER STANDARD: Tab Navigation ══ */}
            <PokerNearMePanelShell as="section" className="sp-tabs-bar" bodyClassName="sp-tabs-shell__body" aria-label="Tour Sections">
              <div className="sp-tabs-inner" aria-label="Tour Sections">
                {[
                  { id: 'schedule', label: currentStopType === 'current' ? 'Current Event' : currentStopType === 'next' ? 'Next Event' : 'Event Schedule' },
                  { id: 'stops',    label: 'All Stops',      count: allStops.length || payloadStops.length },
                  { id: 'about',    label: 'About' },
                  { id: 'results',  label: 'Results', count: results.length || null },
                ].map(tab => (
                  <button
                    type="button"
                    key={tab.id}
                    aria-pressed={activeTab === tab.id}
                    className={`sp-tab${activeTab === tab.id ? ' sp-tab-active' : ''}`}
                    onClick={() => setActiveTab(tab.id)}
                  >
                    {tab.label}
                    {tab.count > 0 && <span className="sp-tab-count">{tab.count}</span>}
                  </button>
                ))}
              </div>
            </PokerNearMePanelShell>

            {/* ══ TAB: EVENT SCHEDULE (Smarter.Poker Standard) ══ */}
            {activeTab === 'schedule' && (
            <PokerNearMePanelShell as="section" className="sp-schedule-section" bodyClassName="sp-schedule-section__body">
              {/* Current / Next Stop Banner */}
              {currentStop && (
                <PokerNearMePanelShell
                  as="article"
                  className={`sp-stop-banner sp-stop-banner-clickable ${currentStopType === 'current' ? 'sp-stop-live' : 'sp-stop-next'}`}
                  bodyClassName="sp-stop-banner__body"
                  onClick={() => setSelectedStop(currentStop)}
                  role="button" tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelectedStop(currentStop);
                    }
                  }}
                >
                  <div className="sp-stop-banner-left">
                    <PokerNearMeConsoleIcon name="live-games" className="sp-stop-status-icon" />
                    <span className="sp-stop-status-label">
                      {currentStopType === 'current' ? 'Live Now' : 'Next Stop'}
                    </span>
                    <span className="sp-stop-name">{currentStop.stop_name}</span>
                  </div>
                  <div className="sp-stop-banner-right">
                    {currentStop.stop_venue && <span className="sp-stop-venue">{currentStop.stop_venue}</span>}
                    {(currentStop.stop_city || currentStop.stop_state) && (
                      <span className="sp-stop-loc">
                        {[currentStop.stop_city, currentStop.stop_state].filter(Boolean).join(', ')}
                      </span>
                    )}
                    {currentStop.stop_start_date && (
                      <span className="sp-stop-dates">
                        {formatDateRange(currentStop.stop_start_date, currentStop.stop_end_date)}
                      </span>
                    )}
                    <span className="sp-view-sched-hint">
                      <PokerNearMeConsoleIcon name="calendar" className="tour-inline-icon" />
                      View Full Schedule
                    </span>
                  </div>
                </PokerNearMePanelShell>
              )}


              {/* Filter Bar */}
              {!swrData && offlineTourFallback && typeof VenueOfflineBanner === 'function' && (
                <VenueOfflineBanner
                  cachedAt={offlineTourFallback.cachedAt}
                  isExpired={offlineTourFallback.isExpired}
                  entityLabel="Tour Schedule"
                  onRetry={() => mutateTour()}
                />
              )}
              {(() => {
                const rawSrcEvents = currentStop?.events?.length ? currentStop.events
                  : allEvents.length ? allEvents
                  : registryEvents.map((s, i) => ({
                      event_number: i+1, event_name: s.name, game_type: s.game || 'NLH',
                      buy_in: s.buyin, start_display: s.dates || 'TBD', data_quality: 'pending'
                    }));
                // Stamp stable itinerary keys BEFORE filtering/sorting so rows toggle the exact event
                const srcEvents = rawSrcEvents.map((ev, origIdx) => ({
                  ...ev,
                  _itineraryKey: getItineraryEventKey(ev, origIdx),
                }));
                const hasActiveTourFilter = Boolean(eventFilter || gameFilter !== 'all' || buyinFilter !== 'all' || gtdOnly);
                const gameTypes = [...new Set(srcEvents.map(e => e.game_type).filter(Boolean))];
                const filtered = srcEvents
                  .filter(e => {
                    const nameMatch = !eventFilter || (e.event_name || '').toLowerCase().includes(eventFilter.toLowerCase());
                    const gameMatch = gameFilter === 'all' || e.game_type === gameFilter;
                    const b = Number(e.buy_in || 0);
                    const buyinMatch = buyinFilter === 'all'
                      || (buyinFilter === 'under500' && b > 0 && b < 500)
                      || (buyinFilter === '500-2000' && b >= 500 && b <= 2000)
                      || (buyinFilter === '2000+' && b > 2000);
                    const gtdMatch = !gtdOnly || Number(e.guarantee || e.guaranteed || 0) > 0;
                    return nameMatch && gameMatch && buyinMatch && gtdMatch;
                  })
                  .sort((a, b) => {
                    if (eventSort === 'buyin_asc') return (Number(a.buy_in || 9999999) - Number(b.buy_in || 9999999));
                    if (eventSort === 'buyin_desc') return (Number(b.buy_in || 0) - Number(a.buy_in || 0));
                    if (eventSort === 'gtd_desc') return (Number(b.guarantee || b.guaranteed || 0) - Number(a.guarantee || a.guaranteed || 0));
                    return 0;
                  });
                return (
                  <>
                    {srcEvents.length === 1 && typeof PrintScheduleButton === 'function' && (
                      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '10px' }}>
                        <PrintScheduleButton label="Print Schedule" />
                      </div>
                    )}
                    {srcEvents.length > 1 && (
                      <div className="sp-filter-bar">
                        <input
                          className="sp-filter-input"
                          placeholder="Search Events"
                          aria-label="Search Tour Events"
                          value={eventFilter}
                          onChange={e => setEventFilter(e.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                          onKeyDown={(e) => { if (e.key === 'Escape' && (eventFilter)) { e.preventDefault(); e.stopPropagation(); setEventFilter(''); } }}
                          id="event-search-input"
                        />
                        <select
                          className="sp-filter-select"
                          value={gameFilter}
                          onChange={e => setGameFilter(e.target.value)}
                          id="game-type-filter"
                          aria-label="Filter By Game Type"
                        >
                          <option value="all">All Games</option>
                          {gameTypes.map(g => <option key={g} value={g}>{g}</option>)}
                        </select>
                        <select
                          className="sp-filter-select"
                          value={buyinFilter}
                          onChange={e => setBuyinFilter(e.target.value)}
                          aria-label="Filter By Buy-In"
                        >
                          <option value="all">All Buy-Ins</option>
                          <option value="under500">Under $500</option>
                          <option value="500-2000">$500 - $2,000</option>
                          <option value="2000+">$2,000+</option>
                        </select>
                        <select
                          className="sp-filter-select"
                          value={eventSort}
                          onChange={e => setEventSort(e.target.value)}
                          aria-label="Sort Tour Events"
                        >
                          <option value="default">Sort: Schedule</option>
                          <option value="gtd_desc">Sort: Highest GTD</option>
                          <option value="buyin_asc">Sort: Lowest Buy-In</option>
                          <option value="buyin_desc">Sort: Highest Buy-In</option>
                        </select>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#cbd5e1', cursor: 'pointer' }}>
                          <input type="checkbox" checked={gtdOnly} onChange={e => setGtdOnly(e.target.checked)} />
                          <span>GTD Only</span>
                        </label>
                        <span className="sp-filter-count" aria-live="polite">{filtered.length} Events</span>
                        {typeof PrintScheduleButton === 'function' && (
                          <PrintScheduleButton label="Print Schedule" />
                        )}
                      </div>
                    )}

                    {/* ── Smarter.Poker Standard Event Table ── */}
                    {filtered.length === 0 && (
                      <div className="sp-empty">
                        <PokerNearMeConsoleIcon name="calendar" className="tour-state__icon" />
                        <p>
                          {hasActiveTourFilter
                            ? (eventFilter ? `No Events Found Matching "${eventFilter}".` : 'No Events Match Your Active Schedule Filters.')
                            : 'No Events Found. Schedule Coming Soon.'}
                        </p>
                        {hasActiveTourFilter && (
                          <button
                            type="button"
                            onClick={() => { setEventFilter(''); setGameFilter('all'); setBuyinFilter('all'); setGtdOnly(false); setEventSort('default'); }}
                            style={{
                              marginTop: '10px',
                              minHeight: '38px',
                              padding: '6px 14px',
                              borderRadius: '8px',
                              border: '1px solid rgba(56, 189, 248, 0.45)',
                              background: 'rgba(2, 132, 199, 0.16)',
                              color: '#7dd3fc',
                              fontSize: '13px',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            Reset Schedule Filters
                          </button>
                        )}
                      </div>
                    )}

                    {srcEvents.length > 0 && (
                        <FestivalItineraryBuilder
                          title={tour?.tour_name || code || 'Poker Tour'}
                          events={srcEvents}
                          selectedIds={tourItineraryIds}
                          currency={inferCurrencyForEvent(tour || srcEvents[0] || {})}
                          surface="tour_detail"
                          onClear={clearTourPlan}
                        />
                    )}
                    {filtered.length > 0 && (
                      <>
                      <div className="sp-event-table-wrap">
                        {/* Column Headers */}
                        <div className="sp-event-header-row">
                          <div className="sp-col-num">#</div>
                          <div className="sp-col-name">Event</div>
                          <div className="sp-col-buyin">Buy-In</div>
                          <div className="sp-col-date">Date</div>
                          <div className="sp-col-time">Start Time</div>
                          <div className="sp-col-latereg">Late Reg</div>
                          <div className="sp-col-chips">Chips</div>
                          <div className="sp-col-gtd">Guarantee</div>
                        </div>

                        {filtered.map((evt, idx) => {
                          const tier = getBuyInTier(evt.buy_in);
                          const isMain = evt.is_main_event || (evt.event_name||'').toLowerCase().includes('main event');
                          const isHR = evt.is_high_roller || (evt.buy_in >= 25000);
                          const stableTourEvtKey = evt._itineraryKey || getItineraryEventKey(evt, idx);
                          return (
                            <div key={idx} className={`sp-event-row${isMain ? ' sp-event-main' : ''}${isHR ? ' sp-event-hr' : ''}`}>
                              <div className="sp-col-num">
                                {isMain ? (
                                  <PokerNearMeConsoleIcon name="trophy" className="sp-main-star" />
                                ) : (
                                  <span className="sp-evt-num">{evt.event_number || (idx+1)}</span>
                                )}
                              </div>
                              <div className="sp-col-name">
                                <span className="sp-evt-name">{evt.event_name}</span>
                                <span className="sp-game-badge">
                                  {evt.game_type || 'NLH'}
                                </span>
                                {evt.re_entry && <span className="sp-flag-badge sp-flag-reentry">Re-Entry</span>}
                                {isMain && <span className="sp-flag-badge sp-flag-main">Main Event</span>}
                                {isHR && !isMain && <span className="sp-flag-badge sp-flag-hr">High Roller</span>}
                                {evt.is_ladies_event && <span className="sp-flag-badge sp-flag-ladies">Ladies</span>}
                                {evt.is_seniors_event && <span className="sp-flag-badge sp-flag-seniors">Seniors</span>}
                                {typeof TournamentValueBadges === 'function' && (
                                  <TournamentValueBadges tournament={evt} max={2} />
                                )}
                              </div>
                              <div className="sp-col-buyin">
                                <span className="sp-buyin-chip" data-tier={tier}>
                                  {evt.buy_in ? formatMoney(evt.buy_in, inferCurrencyForEvent(evt)) : 'TBD'}
                                </span>
                                {evt.entry_fee > 0 && <span className="sp-fee">+{formatMoney(evt.entry_fee, inferCurrencyForEvent(evt))}</span>}
                              </div>
                              <div className="sp-col-date">
                                <span className="sp-date-val">{evt.start_display || evt.start_date || 'TBD'}</span>
                              </div>
                              <div className="sp-col-time">
                                <span className="sp-time-val">{evt.start_time || 'TBD'}</span>
                              </div>
                              <div className="sp-col-latereg">
                                <span className="sp-latereg-val">{evt.late_registration || (evt.late_reg_levels ? `Level ${evt.late_reg_levels}` : '-')}</span>
                              </div>
                              <div className="sp-col-chips">
                                <span className="sp-chips-val">{evt.starting_chips_display || (evt.starting_chips ? evt.starting_chips.toLocaleString() : 'TBD')}</span>
                              </div>
                              <div className="sp-col-gtd" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                {evt.guarantee ? (
                                  <span className="sp-gtd-chip">{formatMoney(evt.guarantee, inferCurrencyForEvent(evt))}</span>
                                ) : <span className="sp-na">-</span>}
                                <button
                                  type="button"
                                  data-testid={`tour-event-plan-btn-${idx}`}
                                  aria-pressed={tourItineraryIds.includes(stableTourEvtKey)}
                                  onClick={() => toggleTourPlanEvent(stableTourEvtKey)}
                                  style={{
                                    padding: '3px 8px',
                                    borderRadius: '6px',
                                    border: '1px solid rgba(56, 189, 248, 0.35)',
                                    background: tourItineraryIds.includes(stableTourEvtKey) ? '#2563eb' : 'rgba(15, 23, 42, 0.7)',
                                    color: '#f8fafc',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                  }}
                                >
                                  {tourItineraryIds.includes(stableTourEvtKey) ? 'In Plan' : '+ Plan'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      </>
                    )}
                    {srcEvents.length > 0 && srcEvents[0]?.data_quality === 'pending' && (
                      <p className="sp-data-note"><PokerNearMeConsoleIcon name="alert" className="tour-inline-icon" />Preliminary Tour Dates - Full Event Schedule Pending</p>
                    )}
                  </>
                );
              })()}
            </PokerNearMePanelShell>
            )}

            {/* ══ TAB: ALL STOPS ══ */}
            {activeTab === 'stops' && (
            <PokerNearMePanelShell as="section" className="tour-series" bodyClassName="tour-section__body">
              <h2 className="section-title">
                {/* The season is in every stop's own dates; a heading that
                    printed the viewer's current year was wrong for any
                    schedule crossing New Year. */}
                Tour Stops
                {(() => {
                  const hasGranular = allStops.some(s => s.stop_city || s.stop_venue);
                  const count = hasGranular ? allStops.length : (payloadStops.length || allStops.length);
                  return count > 0 ? <span className="series-count">{count}</span> : null;
                })()}
              </h2>

              {!allStops.some(s => s.stop_city || s.stop_venue) && payloadStops.length === 0 && (
                <div className="empty-state">
                  <PokerNearMeConsoleIcon name="calendar" className="tour-state__icon" />
                  <p>No Upcoming Stops Announced Yet.</p>
                  <p className="empty-subtext">Check Back Soon For Updates.</p>
                </div>
              )}
              <div className="series-grid">
                {/* Prefer registry venue stops over generic consolidated DB stops (e.g. "RGPS 2026") */}
                {(() => {
                  // If all DB stops are generic consolidated (no venue/city data), prefer registry
                  const hasGranularDbStops = allStops.some(s => s.stop_city || s.stop_venue);
                  return hasGranularDbStops ? allStops : [];
                })().map((s, idx) => (
                  <PokerNearMePanelShell
                    as="article"
                    key={'db-' + idx}
                    className="series-card series-card-clickable"
                    bodyClassName="series-card__body"
                    onClick={() => setSelectedStop(s)}
                    role="button" tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelectedStop(s);
                      }
                    }}
                  >
                    <div className="series-card-header">
                      <h3 className="series-name">{s.stop_name || s.short_name || s.name}</h3>
                      {stopTypeLabel(s.stop_type) && <span className={`sp-stop-type-badge sp-stype-${s.stop_type}`}>{stopTypeLabel(s.stop_type)}</span>}
                    </div>
                    {(s.stop_city || s.stop_state || s.city || s.state) && (
                      <div className="series-location">
                        <PokerNearMeConsoleIcon name="location" className="tour-inline-icon" />
                        <span>{[s.stop_city||s.city, s.stop_state||s.state].filter(Boolean).join(', ')}</span>
                      </div>
                    )}
                    {s.stop_venue && <div className="series-venue"><span>{s.stop_venue}</span></div>}
                    <div className="series-dates">
                      <PokerNearMeConsoleIcon name="calendar" className="tour-inline-icon" />
                      <span>{formatDateRange(s.stop_start_date, s.stop_end_date) || s.dates || 'TBD'}</span>
                    </div>
                    {s.events?.length > 0 && <div className="sp-stop-event-count">{s.events.length} Events</div>}
                    <div className="sp-view-sched-cta">
                      <PokerNearMeConsoleIcon name="calendar" className="tour-inline-icon" />
                      View Full Schedule
                    </div>
                  </PokerNearMePanelShell>
                ))}
                {/* Also render the payload's stops when the schedule endpoint has only generic consolidated stops (no granular venue/city data) */}
                {!allStops.some(s => s.stop_city || s.stop_venue) && payloadStops.map((s, idx) => {
                  // A stop with its own series page opens that page; any other
                  // stop opens its schedule card.
                  const seriesHref = !payloadIsDatabase && Number.isSafeInteger(s.series_id) && s.series_id > 0
                    ? '/hub/series/' + s.series_id : null;
                  // Convert registry stop to stop shape for modal
                  const stopShape = {
                    stop_name: s.name,
                    stop_venue: s.venue || null,
                    stop_city: s.location ? s.location.split(',')[0]?.trim() : null,
                    stop_state: s.location ? s.location.split(',')[1]?.trim() : null,
                    dates: s.dates,
                    events: registryEvents.map((e, i) => ({
                      event_number: i + 1, event_name: e.name,
                      buy_in: e.buyin, game_type: e.game || 'NLH',
                      start_display: e.dates || 'TBD', data_quality: 'pending'
                    }))
                  };
                  return (
                    <PokerNearMePanelShell
                      as="article"
                      key={'reg-' + idx}
                      className="series-card series-card-clickable"
                      bodyClassName="series-card__body"
                      onClick={() => (seriesHref ? router.push(seriesHref) : setSelectedStop(stopShape))}
                      role="button" tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          if (seriesHref) router.push(seriesHref);
                          else setSelectedStop(stopShape);
                        }
                      }}
                    >
                      <div className="series-card-header">
                        <h3 className="series-name">{s.name}</h3>
                        {s.timing === 'past' && <span className="sp-stop-type-badge sp-stype-past">Past</span>}
                        {s.timing === 'live' && <span className="sp-stop-type-badge sp-stype-current">Live Now</span>}
                      </div>
                      {s.location && <div className="series-location"><PokerNearMeConsoleIcon name="location" className="tour-inline-icon" /><span>{s.location}</span></div>}
                      <div className="series-dates"><PokerNearMeConsoleIcon name="calendar" className="tour-inline-icon" /><span>{s.dates || 'TBD'}</span></div>
                      <div className="sp-view-sched-cta">
                        <PokerNearMeConsoleIcon name="calendar" className="tour-inline-icon" />
                        View Schedule
                      </div>
                    </PokerNearMePanelShell>
                  );
                })}
              </div>
              {(() => {
                const pastStops = (allStops || []).filter((st) => st.stop_type === 'past' || st.timing === 'past');
                if (pastStops.length === 0) return null;
                return (
                  <div className="tour-past-editions" style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px solid rgba(148,163,184,0.2)' }}>
                    <h3 className="section-title" style={{ fontSize: '15px', marginBottom: '10px' }}>Past Editions ({pastStops.length})</h3>
                    <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '8px' }}>
                      {pastStops.slice(0, 12).map((ps, pIdx) => (
                        <li key={'past-' + pIdx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', fontSize: '13px', color: 'rgba(226,232,240,0.82)' }}>
                          <span>
                            <strong>{ps.stop_name || ps.name}</strong>
                            {ps.stop_city || ps.stop_state ? ` (${[ps.stop_city, ps.stop_state].filter(Boolean).join(', ')})` : ''}
                          </span>
                          <span>
                            {formatDateRange(ps.stop_start_date, ps.stop_end_date) || ps.dates || 'Completed'}
                            {ps.events?.length > 0 ? ` · ${ps.events.length} Events` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })()}
            </PokerNearMePanelShell>
            )}

            {/* ══ TAB: ABOUT ══ */}
            {activeTab === 'about' && (
            <PokerNearMePanelShell as="section" className="tour-about" bodyClassName="tour-section__body">
              <h2 className="section-title">About</h2>
              <div className="about-grid">
                {tour.official_website && (
                  <div className="about-item">
                    <span className="about-label">Official Website</span>
                    <a
                      href={tour.official_website.startsWith('http') ? tour.official_website : ('https://' + tour.official_website)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="about-link"
                    >
                      {tour.official_website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                      <PokerNearMeConsoleIcon name="globe" className="tour-inline-icon" />
                    </a>
                  </div>
                )}
                {tour.established && (
                  <div className="about-item">
                    <span className="about-label">Established</span>
                    <span className="about-value">{tour.established}</span>
                  </div>
                )}
                {tour.typical_buyins && (tour.typical_buyins.min != null || tour.typical_buyins.max != null) && (
                  <div className="about-item">
                    <span className="about-label">Typical Buy-In Range</span>
                    <span className="about-value">
                      {tour.typical_buyins.min != null && tour.typical_buyins.max != null
                        ? (formatMoney(tour.typical_buyins.min) + ' - ' + formatMoney(tour.typical_buyins.max))
                        : tour.typical_buyins.min != null
                          ? ('From ' + formatMoney(tour.typical_buyins.min))
                          : ('Up to ' + formatMoney(tour.typical_buyins.max))}
                      {tour.typical_buyins.main_event && (
                        <span className="main-event-buyin">{' (Main Event: ' + formatMoney(tour.typical_buyins.main_event) + ')'}</span>
                      )}
                    </span>
                  </div>
                )}
                {tour.regions && tour.regions.length > 0 && (
                  <div className="about-item about-item-full">
                    <span className="about-label">Regions</span>
                    <div className="regions-list">
                      {tour.regions.map((region, idx) => (
                        <span key={idx} className="region-tag">{region}</span>
                      ))}
                    </div>
                  </div>
                )}
                {tour.notes && (
                  <div className="about-item about-item-full">
                    <span className="about-label">Notes</span>
                    <p className="about-notes">{tour.notes}</p>
                  </div>
                )}
              </div>
            </PokerNearMePanelShell>
            )}

            {/* ══ TAB: RESULTS ══ */}
            {activeTab === 'results' && (
            <>
              <PokerNearMePanelShell as="section" className="tour-activity" bodyClassName="tour-section__body">
                <h2 className="section-title">Latest Updates</h2>
                <div className="activity-container">
                  {activities.length === 0 && (
                    <div className="empty-state">
                      <PokerNearMeConsoleIcon name="info" className="tour-state__icon" />
                      <p>No Updates Yet.</p>
                    </div>
                  )}
                  {activities.length > 0 && (
                    <div className="activity-list">
                      {activities.map((activity, idx) => {
                        const typeKey = ACTIVITY_TYPE_LABELS[activity.type] ? activity.type : 'update';
                        return (
                          <div key={idx} className="activity-item">
                            <div className="activity-header">
                              <span className="activity-type-badge" data-activity-type={typeKey}>
                                {ACTIVITY_TYPE_LABELS[typeKey]}
                              </span>
                              <span className="activity-time">{timeAgo(activity.created_at)}</span>
                            </div>
                            <p className="activity-content">{activity.content}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </PokerNearMePanelShell>
              <PokerNearMePanelShell as="section" className="tour-results" bodyClassName="tour-section__body">
                <h2 className="section-title">Recent Results</h2>
                <div className="results-container">
                  {results.length === 0 && (
                    <div className="empty-state">
                      <PokerNearMeConsoleIcon name="trophy" className="tour-state__icon" />
                      <p>No Results Available Yet.</p>
                    </div>
                  )}
                  {results.length > 0 && (
                    <div className="results-grid">
                      {results.map((result, idx) => (
                        <div key={idx} className="result-card">
                          <div className="result-event-name">{result.event_name}</div>
                          {result.event_date && <div className="result-event-date">{formatDate(result.event_date)}</div>}
                          <div className="result-details">
                            {result.winner_name && <div className="result-row"><span className="result-label">Winner</span><span className="result-winner">{result.winner_name}</span></div>}
                            {result.winner_prize && <div className="result-row"><span className="result-label">Prize</span><span className="result-prize">{formatMoney(result.winner_prize)}</span></div>}
                            {result.total_entries && <div className="result-row"><span className="result-label">Entries</span><span className="result-value">{result.total_entries}</span></div>}
                            {result.prize_pool && <div className="result-row"><span className="result-label">Prize Pool</span><span className="result-value">{formatMoney(result.prize_pool)}</span></div>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </PokerNearMePanelShell>
            </>
            )}

            {/* Notifications — always visible */}
            <PokerNearMePanelShell as="section" className="tour-notifications" bodyClassName="tour-section__body">
              <div className="notif-card">
                <div className="notif-content">
                  <p className="notif-text">{'Get Notified About New ' + tour.tour_name + ' Events And Results'}</p>
                  {notifPermission === 'granted' ? (
                    <span className="notif-enabled"><PokerNearMeConsoleIcon name="saved" className="tour-inline-icon" />Notifications Enabled</span>
                  ) : (
                    <button type="button" className="notif-btn" onClick={handleEnableNotifications}>
                      <PokerNearMeConsoleIcon name="saved" className="tour-inline-icon" />
                      Enable Notifications
                    </button>
                  )}
                </div>
              </div>
            </PokerNearMePanelShell>
          </>
        )}
      </main>

      {seoSummary}

      <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: styles }} />
    </>
  );
}

const styles = `
  :root {
    --tour-black: #020407;
    --tour-black-raised: #071018;
    --tour-silver: #c6d0db;
    --tour-muted: #8f9aa8;
    --tour-dim: #9fbacc;
    --tour-blue: #31a8ff;
    --tour-blue-soft: #8fd4ff;
    --tour-gold: #6ab2d6;
    --tour-alert: #ff5b6e;
  }

  .tour-page {
    min-height: 100vh;
    box-sizing: border-box;
    overflow-x: clip;
    padding: 20px 0 96px;
    background: var(--tour-black);
    color: var(--tour-silver);
    font-family: var(--font-rajdhani), Rajdhani, var(--font-inter), Inter, sans-serif;
  }

  body.world-poker-near-me .tour-page {
    background: var(--tour-black) !important;
  }

  body.world-poker-near-me .tour-page .pnc-panel.sp-tabs-bar {
    padding: 0 !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: none !important;
    box-shadow: none !important;
  }

  body.world-poker-near-me .tour-page .sp-tabs-inner {
    gap: 8px !important;
    padding: 0 !important;
    overflow: visible !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: none !important;
    box-shadow: none !important;
  }

  body.world-poker-near-me .tour-page .sp-tab,
  body.world-poker-near-me .tour-page .tour-action,
  body.world-poker-near-me .tour-page .notif-btn {
    border: 3px solid transparent !important;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch) !important;
    outline: var(--sd-body-outline) !important;
    outline-offset: var(--sd-body-offset) !important;
    background: linear-gradient(180deg, #263f58, #112338 39%, #071420 77%, #12283c) padding-box !important;
    border-radius: var(--sd-body-radius, 0) !important;
    box-shadow: none !important;
    color: #f2f7ff !important;
  }

  body.world-poker-near-me .tour-page .sp-tab-active,
  body.world-poker-near-me .tour-page .tour-action.follow-btn,
  body.world-poker-near-me .tour-page .notif-btn {
    border: 3px solid transparent !important;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-active-v2.webp') 11 / 4px stretch) !important;
    outline: var(--sd-body-outline) !important;
    outline-offset: var(--sd-body-offset) !important;
    background: linear-gradient(180deg, #1981ec, #0c55c0 26%, #07377e 76%, #125bba) padding-box !important;
    border-radius: var(--sd-body-radius, 0) !important;
    box-shadow: none !important;
    color: #ffffff !important;
  }

  body.world-poker-near-me .tour-page .sp-filter-bar {
    border: 0 !important;
    border-radius: 0 !important;
    background: none !important;
  }

  body.world-poker-near-me .tour-page .sp-filter-input,
  body.world-poker-near-me .tour-page .sp-filter-select {
    height: auto !important;
    border: 3px solid transparent !important;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch) !important;
    outline: var(--sd-body-outline) !important;
    outline-offset: var(--sd-body-offset) !important;
    background: #06111d padding-box !important;
    border-radius: var(--sd-body-radius, 0) !important;
    box-shadow: none !important;
  }

  body.world-poker-near-me .tour-page .sp-filter-select {
    width: min(100%, 260px) !important;
    padding: 0 14% !important;
  }

  body.world-poker-near-me .tour-page .sp-filter-input {
    padding: 0 10% !important;
  }

  body.world-poker-near-me .tour-page .sp-filter-select:is(:hover, :focus),
  body.world-poker-near-me .tour-page .sp-filter-input:is(:hover, :focus) {
    border: 0 !important;
    outline: 0 !important;
  }

  body.world-poker-near-me .tour-page .sp-filter-select:focus-visible,
  body.world-poker-near-me .tour-page .sp-filter-input:focus-visible {
    outline: 2px solid var(--tour-blue-soft) !important;
    outline-offset: -5px !important;
  }

  .tour-page *,
  .tour-page *::before,
  .tour-page *::after {
    box-sizing: border-box;
  }

  .tour-page > .pnc-panel,
  .tour-page > .tour-header {
    width: min(calc(100% - 24px), 940px);
    margin: 0 auto 18px;
  }

  .tour-state__body {
    display: grid;
    justify-items: center;
    gap: 10px;
    min-height: 240px;
    align-content: center;
    padding: 28px clamp(18px, 4vw, 42px);
    text-align: center;
  }

  .tour-state__icon {
    width: 48px;
    height: 48px;
    flex: 0 0 48px;
    opacity: 0.84;
  }

  .loading-text,
  .error-text {
    margin: 0;
    color: var(--tour-muted);
    font: 600 14px/1.5 var(--font-inter), Inter, sans-serif;
  }

  .error-title {
    margin: 0;
    color: #f4f7fb;
    font-size: 22px;
    font-weight: 800;
    letter-spacing: 0.04em;
  }

  .tour-header__body {
    display: grid;
    gap: 16px;
    padding: 24px clamp(18px, 4vw, 40px) 22px;
  }

  .tour-header__body .header-content {
    display: grid;
    gap: 14px;
    min-width: 0;
  }

  .breadcrumb-nav {
    min-width: 0;
  }

  .breadcrumb-list {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .breadcrumb-item {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    min-height: 44px;
    color: var(--tour-dim);
    font: 700 12px/1.2 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.08em;
  }

  .breadcrumb-link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--tour-muted);
    text-decoration: none;
  }

  .breadcrumb-link:focus-visible {
    outline: 2px solid var(--tour-blue-soft);
    outline-offset: 3px;
  }

  .breadcrumb-sep {
    display: inline-flex;
    align-items: center;
    margin-left: 6px;
    color: var(--tour-dim);
  }

  .breadcrumb-current {
    max-width: min(48vw, 360px);
    overflow: hidden;
    color: var(--tour-blue-soft);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .header-top-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 18px;
    min-width: 0;
  }

  .tour-name {
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
    color: #f4f7fb;
    font-size: clamp(28px, 5vw, 42px);
    font-weight: 700;
    letter-spacing: 0.015em;
    line-height: 1.02;
  }

  .header-actions {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
  }

  .tour-action,
  .notif-btn,
  .sp-tab {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    padding: 0 17px;
    color: var(--tour-silver);
    cursor: pointer;
    font: 800 12px/1 var(--font-rajdhani), Rajdhani, sans-serif;
    letter-spacing: 0.1em;
    text-shadow: 0 1px 0 #000;
    touch-action: manipulation;
    border: 3px solid transparent;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch);
    outline: var(--sd-body-outline);
    outline-offset: var(--sd-body-offset);
    background: linear-gradient(180deg, #263f58, #112338 39%, #071420 77%, #12283c) padding-box;
    border-radius: var(--sd-body-radius, 0);
    box-shadow: none;
    color: #f2f7ff;
  }

  .tour-action {
    width: 156px;
    max-width: 100%;
  }

  .tour-action.follow-btn,
  .sp-tab-active,
  .notif-btn {
    color: #f4f7fb;
    border: 3px solid transparent;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-active-v2.webp') 11 / 4px stretch);
    outline: var(--sd-body-outline);
    outline-offset: var(--sd-body-offset);
    background: linear-gradient(180deg, #1981ec, #0c55c0 26%, #07377e 76%, #125bba) padding-box;
    border-radius: var(--sd-body-radius, 0);
    box-shadow: none;
    color: #ffffff;
  }

  .tour-action:active,
  .notif-btn:active,
  .sp-tab:active,
  .series-card-clickable:active,
  .sp-stop-banner-clickable:active {
    filter: brightness(1.16);
  }

  .tour-action:focus-visible,
  .notif-btn:focus-visible,
  .sp-tab:focus-visible,
  .series-card-clickable:focus-visible,
  .sp-stop-banner-clickable:focus-visible,
  .sp-filter-input:focus-visible,
  .sp-filter-select:focus-visible {
    outline: 2px solid var(--tour-blue-soft);
    outline-offset: -5px;
  }

  .tour-action__icon {
    width: 19px;
    height: 19px;
    flex: 0 0 19px;
  }

  .follow-count {
    padding-left: 7px;
    border-left: 1px solid #6d7b89;
    color: inherit;
  }

  .share-message {
    width: 100%;
    color: var(--tour-blue-soft);
    font: 700 12px/1.2 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.05em;
    text-align: right;
  }

  .badges-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0;
    min-height: 30px;
  }

  .tour-code-badge,
  .tour-type-badge {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    padding: 0 14px;
    border-left: 1px solid #3a4652;
    color: var(--tour-muted);
    font: 800 12px/1 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.13em;
  }

  .tour-code-badge[data-tone='gold'] {
    color: var(--tour-gold);
  }

  .tour-code-badge[data-tone='blue'] {
    color: var(--tour-blue-soft);
  }

  .headquarters,
  .series-location,
  .series-dates,
  .series-venue {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    color: var(--tour-muted);
    font: 600 13px/1.4 var(--font-inter), Inter, sans-serif;
  }

  .tour-meta-icon,
  .tour-inline-icon {
    width: 18px;
    height: 18px;
    flex: 0 0 18px;
  }

  .sp-tabs-shell__body {
    padding: 14px clamp(14px, 3vw, 28px);
  }

  .sp-tabs-inner {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
  }

  .sp-tab {
    width: 100%;
    min-width: 0;
    white-space: nowrap;
  }

  .sp-tab-count {
    padding-left: 6px;
    border-left: 1px solid #6d7b89;
    color: inherit;
  }

  .sp-schedule-section__body,
  .tour-section__body {
    display: grid;
    gap: 18px;
    padding: 22px clamp(18px, 4vw, 38px) 26px;
  }

  .sp-stop-banner {
    width: 100%;
    margin: 0;
    cursor: pointer;
  }

  .sp-stop-banner__body {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    padding: 16px clamp(16px, 3vw, 28px);
  }

  .sp-stop-banner-left,
  .sp-stop-banner-right {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 9px 12px;
    min-width: 0;
  }

  .sp-stop-banner-right {
    justify-content: flex-end;
  }

  .sp-stop-status-icon {
    width: 28px;
    height: 28px;
    flex: 0 0 28px;
  }

  .sp-stop-status-label {
    color: var(--tour-blue-soft);
    font: 800 12px/1 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.13em;
  }

  .sp-stop-next .sp-stop-status-label {
    color: var(--tour-gold);
  }

  .sp-stop-name {
    color: #f4f7fb;
    font-size: 16px;
    font-weight: 800;
  }

  .sp-stop-venue,
  .sp-stop-loc {
    color: var(--tour-muted);
    font: 600 13px/1.3 var(--font-inter), Inter, sans-serif;
  }

  .sp-stop-dates {
    color: var(--tour-blue-soft);
    font: 800 12px/1.3 var(--font-inter), Inter, sans-serif;
  }

  .sp-view-sched-hint,
  .sp-view-sched-cta {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--tour-blue-soft);
    font: 800 12px/1.2 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.07em;
  }

  .sp-filter-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
  }

  .sp-filter-input,
  .sp-filter-select {
    min-width: 0;
    min-height: 44px;
    color: #f4f7fb;
    font: 700 13px/1 var(--font-inter), Inter, sans-serif;
    outline: var(--sd-body-outline, 0);
    border: 3px solid transparent;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch);
    outline-offset: var(--sd-body-offset);
    background: #06111d padding-box;
    border-radius: var(--sd-body-radius, 0);
    box-shadow: none;
  }

  .sp-filter-input {
    flex: 1 1 320px;
    aspect-ratio: 1829 / 313;
    padding: 0 10%;
  }

  .sp-filter-select {
    flex: 0 1 260px;
    aspect-ratio: 1829 / 313;
    padding: 0 14%;
    appearance: none;
    cursor: pointer;
  }

  .sp-filter-input::placeholder {
    color: var(--tour-dim);
  }

  .sp-filter-select option {
    background: var(--tour-black-raised);
    color: #f4f7fb;
  }

  .sp-filter-count {
    color: var(--tour-dim);
    font: 700 12px/1.2 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.05em;
    white-space: nowrap;
  }

  .sp-event-table-wrap {
    min-width: 0;
    overflow-x: auto;
    scrollbar-color: #30516c var(--tour-black);
  }

  .sp-event-header-row,
  .sp-event-row {
    display: grid;
    grid-template-columns: 44px minmax(190px, 1fr) 92px 100px 86px 92px 82px 92px;
    align-items: center;
    min-width: 800px;
    padding: 0 10px;
  }

  .sp-event-header-row {
    min-height: 38px;
    border-bottom: 1px solid #33404c;
    color: var(--tour-dim);
    font: 800 12px/1.2 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.08em;
  }

  .sp-event-row {
    min-height: 58px;
    border-bottom: 1px solid #202a33;
  }

  .sp-event-row:last-child {
    border-bottom: 0;
  }

  .sp-event-main {
    border-left: 2px solid var(--tour-gold);
  }

  .sp-event-hr:not(.sp-event-main) {
    border-left: 2px solid var(--tour-blue);
  }

  .sp-col-num {
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .sp-main-star {
    width: 24px;
    height: 24px;
    flex: 0 0 24px;
  }

  .sp-evt-num,
  .sp-fee,
  .sp-time-val,
  .sp-latereg-val,
  .sp-na {
    color: var(--tour-dim);
    font: 700 12px/1.3 var(--font-inter), Inter, sans-serif;
  }

  .sp-col-name {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px 7px;
    min-width: 0;
    padding: 8px 8px 8px 0;
  }

  .sp-evt-name {
    flex: 1 1 150px;
    min-width: 120px;
    overflow: hidden;
    color: var(--tour-silver);
    font: 700 13px/1.3 var(--font-inter), Inter, sans-serif;
    text-overflow: ellipsis;
  }

  .sp-game-badge,
  .sp-flag-badge,
  .sp-buyin-chip,
  .sp-gtd-chip,
  .sp-stop-type-badge {
    display: inline-flex;
    align-items: center;
    min-height: 20px;
    padding-left: 7px;
    border-left: 1px solid #526170;
    color: var(--tour-blue-soft);
    font: 800 12px/1.2 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.05em;
    white-space: nowrap;
  }

  .sp-flag-main,
  .sp-buyin-chip[data-tier='high'],
  .sp-buyin-chip[data-tier='super'],
  .sp-buyin-chip[data-tier='ultra'],
  .sp-gtd-chip {
    border-left-color: var(--tour-gold);
    color: var(--tour-gold);
  }

  .sp-flag-hr,
  .sp-flag-reentry {
    color: var(--tour-blue-soft);
  }

  .sp-flag-ladies,
  .sp-flag-seniors,
  .sp-buyin-chip[data-tier='tbd'],
  .sp-buyin-chip[data-tier='value'] {
    color: var(--tour-muted);
  }

  .sp-col-buyin,
  .sp-col-date,
  .sp-col-time,
  .sp-col-latereg,
  .sp-col-chips,
  .sp-col-gtd {
    display: flex;
    align-items: flex-start;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .sp-date-val,
  .sp-chips-val {
    color: var(--tour-muted);
    font: 600 12px/1.3 var(--font-inter), Inter, sans-serif;
  }

  .sp-empty,
  .empty-state {
    display: grid;
    justify-items: center;
    gap: 10px;
    padding: 34px 18px;
    color: var(--tour-muted);
    text-align: center;
  }

  .sp-empty p,
  .empty-state p {
    margin: 0;
    color: inherit;
    font: 600 14px/1.5 var(--font-inter), Inter, sans-serif;
  }

  .empty-subtext {
    color: var(--tour-dim) !important;
    font-size: 13px !important;
  }

  .sp-data-note {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    margin: 0;
    padding-top: 12px;
    border-top: 1px solid #35414c;
    color: var(--tour-gold);
    font: 700 12px/1.4 var(--font-inter), Inter, sans-serif;
    text-align: center;
  }

  .section-title {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin: 0;
    color: #f4f7fb;
    font-size: 21px;
    font-weight: 800;
    letter-spacing: 0.06em;
    line-height: 1.15;
  }

  .series-count {
    padding-left: 9px;
    border-left: 1px solid #526170;
    color: var(--tour-blue-soft);
    font-size: 13px;
  }

  .series-grid {
    display: grid;
    gap: 12px;
  }

  .series-card {
    width: 100%;
    margin: 0;
    cursor: pointer;
  }

  .series-card__body {
    display: grid;
    gap: 9px;
    padding: 18px clamp(16px, 3vw, 28px);
  }

  .series-card-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .series-name {
    min-width: 0;
    margin: 0;
    color: #f4f7fb;
    font-size: 17px;
    font-weight: 800;
    line-height: 1.25;
  }

  .series-venue {
    color: var(--tour-dim);
    font-size: 12px;
  }

  .sp-stop-type-badge {
    flex: 0 0 auto;
  }

  .sp-stype-current {
    color: var(--tour-blue-soft);
  }

  .sp-stype-next {
    color: var(--tour-gold);
  }

  .sp-stype-future,
  .sp-stype-past {
    color: var(--tour-muted);
  }

  .sp-stop-event-count {
    color: var(--tour-dim);
    font: 700 12px/1.3 var(--font-inter), Inter, sans-serif;
  }

  .about-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0;
  }

  .about-item {
    display: grid;
    gap: 6px;
    min-width: 0;
    padding: 15px 18px;
    border-top: 1px solid #27333e;
  }

  .about-item:nth-child(even) {
    border-left: 1px solid #27333e;
  }

  .about-item-full {
    grid-column: 1 / -1;
    border-left: 0 !important;
  }

  .about-label,
  .result-label {
    color: var(--tour-dim);
    font: 800 12px/1.2 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.09em;
  }

  .about-value,
  .about-notes {
    margin: 0;
    color: var(--tour-silver);
    font: 600 14px/1.55 var(--font-inter), Inter, sans-serif;
    overflow-wrap: anywhere;
  }

  .main-event-buyin {
    color: var(--tour-gold);
    font-weight: 800;
  }

  .about-link {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    color: var(--tour-blue-soft);
    font: 700 14px/1.4 var(--font-inter), Inter, sans-serif;
    overflow-wrap: anywhere;
    text-decoration: none;
  }

  .about-link:focus-visible {
    outline: 2px solid var(--tour-blue-soft);
    outline-offset: 3px;
  }

  .regions-list {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
  }

  .region-tag {
    padding-left: 8px;
    border-left: 1px solid #526170;
    color: var(--tour-muted);
    font: 700 12px/1.3 var(--font-inter), Inter, sans-serif;
  }

  .activity-container,
  .results-container {
    min-width: 0;
  }

  .activity-list,
  .results-grid {
    display: grid;
  }

  .activity-item,
  .result-card {
    display: grid;
    gap: 9px;
    padding: 16px 4px;
    border-bottom: 1px solid #27333e;
  }

  .activity-item:last-child,
  .result-card:last-child {
    border-bottom: 0;
  }

  .activity-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .activity-type-badge {
    padding-left: 8px;
    border-left: 1px solid #526170;
    color: var(--tour-blue-soft);
    font: 800 12px/1.2 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.08em;
  }

  .activity-type-badge[data-activity-type='result'] {
    color: var(--tour-gold);
  }

  .activity-time,
  .result-event-date {
    color: var(--tour-dim);
    font: 700 12px/1.3 var(--font-inter), Inter, sans-serif;
  }

  .activity-content {
    margin: 0;
    color: var(--tour-silver);
    font: 600 14px/1.55 var(--font-inter), Inter, sans-serif;
  }

  .result-event-name {
    color: #f4f7fb;
    font: 800 15px/1.35 var(--font-inter), Inter, sans-serif;
  }

  .result-details {
    display: flex;
    flex-wrap: wrap;
    gap: 14px 24px;
  }

  .result-row {
    display: grid;
    gap: 3px;
    min-width: 90px;
  }

  .result-winner,
  .result-prize,
  .result-value {
    color: var(--tour-silver);
    font: 700 14px/1.3 var(--font-inter), Inter, sans-serif;
  }

  .result-prize {
    color: var(--tour-gold);
  }

  .notif-card {
    min-width: 0;
  }

  .notif-content {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .notif-text {
    margin: 0;
    color: var(--tour-muted);
    font: 700 14px/1.5 var(--font-inter), Inter, sans-serif;
  }

  .notif-btn {
    flex: 0 0 204px;
    width: 204px;
    max-width: 100%;
    min-height: 44px;
  }

  .notif-enabled {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: var(--tour-blue-soft);
    font: 800 12px/1.2 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.08em;
  }

  @media (max-width: 760px) {
    .tour-page {
      padding-top: 12px;
    }

    .tour-page > .pnc-panel,
    .tour-page > .tour-header {
      width: min(calc(100% - 16px), 940px);
      margin-bottom: 12px;
    }

    .header-top-row {
      display: grid;
    }

    .header-actions {
      width: 100%;
      justify-content: flex-start;
    }

    .tour-action {
      flex: 1 1 145px;
      width: auto;
      max-width: 180px;
    }

    .share-message {
      text-align: left;
    }

    .sp-tabs-inner {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    body.world-poker-near-me .tour-page .sp-tabs-inner {
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    }

    .sp-stop-banner__body {
      display: grid;
    }

    .sp-stop-banner-right {
      justify-content: flex-start;
    }

    .sp-filter-input,
    .sp-filter-select {
      flex-basis: 100%;
      width: 100%;
    }

    body.world-poker-near-me .tour-page .sp-filter-select {
      width: 100% !important;
    }

    .sp-filter-select {
      aspect-ratio: 1829 / 313;
    }

    .sp-event-table-wrap {
      overflow: visible;
    }

    .sp-event-header-row {
      display: none;
    }

    .sp-event-row {
      display: grid;
      grid-template-columns: 1fr;
      gap: 7px;
      min-width: 0;
      padding: 14px 8px;
    }

    .sp-col-num {
      justify-content: flex-start;
    }

    .sp-col-name {
      display: flex;
      align-items: flex-start;
      flex-direction: column;
      padding: 0;
    }

    .sp-col-buyin,
    .sp-col-date,
    .sp-col-time,
    .sp-col-latereg,
    .sp-col-chips,
    .sp-col-gtd {
      display: grid;
      grid-template-columns: 72px minmax(0, 1fr);
      align-items: center;
      margin-left: 32px;
    }

    .sp-col-buyin::before,
    .sp-col-date::before,
    .sp-col-time::before,
    .sp-col-latereg::before,
    .sp-col-chips::before,
    .sp-col-gtd::before {
      color: var(--tour-dim);
      font: 800 12px/1.2 var(--font-inter), Inter, sans-serif;
      letter-spacing: 0.05em;
    }

    .sp-col-buyin::before { content: 'Buy-In'; }
    .sp-col-date::before { content: 'Date'; }
    .sp-col-time::before { content: 'Start Time'; }
    .sp-col-latereg::before { content: 'Late Reg'; }
    .sp-col-chips::before { content: 'Chips'; }
    .sp-col-gtd::before { content: 'Guarantee'; }

    .about-grid {
      grid-template-columns: 1fr;
    }

    .about-item,
    .about-item:nth-child(even) {
      grid-column: 1;
      border-left: 0 !important;
    }

    .notif-content {
      align-items: flex-start;
      flex-direction: column;
    }
  }

  @media (max-width: 390px) {
    .tour-header__body,
    .sp-schedule-section__body,
    .tour-section__body {
      padding-left: 14px;
      padding-right: 14px;
    }

    .tour-name {
      font-size: 26px;
    }

    .tour-action {
      flex-basis: calc(50% - 4px);
      min-width: 0;
      padding: 0 10px;
      font-size: 12px;
    }

    .sp-tab {
      padding: 0 9px;
      font-size: 12px;
      letter-spacing: 0.06em;
    }

    .sp-stop-banner-left,
    .sp-stop-banner-right {
      align-items: flex-start;
      flex-direction: column;
    }

    .breadcrumb-current {
      max-width: 70vw;
    }

    .result-details {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
`;
