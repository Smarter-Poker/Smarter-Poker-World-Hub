import PokerNearMeFamilyNav from '../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import { getVenueOpenStatus } from '../../../src/lib/poker-near-me/openNow.mjs';
import {
  buildVenueNavigationLinks,
  buildWebcalFeedUrl,
  classifyWaitlistPressure,
  computeEntriesToCover,
  computeOverlayIndicator,
  computeStartingStackBBs,
  describeLateRegWindow,
  describeVenueVisitorRules,
  estimateTournamentDuration,
  extractVenueAmenities,
  findNextStartingTournament,
  gradeTournamentStructure,
} from '../../../src/lib/poker-near-me/tournamentValue.mjs';
import useOriginPicker from '../../../src/components/poker-near-me/useOriginPicker';
import { manualOnly } from '../../../src/lib/poker-near-me/manualOrigin.mjs';
import { useTravelGps } from '../../../src/lib/poker-near-me/useTravelGps';
import { comparisonRooms, savedDiscovery, discardDeniedGps } from '../../../src/lib/poker-near-me/localDiscovery.mjs';
import PokerIdentityMark from '../../../src/components/poker-near-me/PokerIdentityMark';
import { getVenueLogoUrl, haversineMiles } from '../../../src/components/poker-near-me/pnm-utils';
import { readPnmOfflineCache, writePnmOfflineCache } from '../../../src/lib/poker-near-me/offlineCache';
import SkipToMainLink from '../../../src/components/poker-near-me/SkipToMainLink';
import CalendarSubscribeMenu from '../../../src/components/poker-near-me/CalendarSubscribeMenu';
import PrintScheduleButton from '../../../src/components/poker-near-me/PrintScheduleButton';
import VenueOfflineBanner from '../../../src/components/poker-near-me/VenueOfflineBanner';
import dynamic from 'next/dynamic';
import { fetchVenueOfferings } from '../../../src/lib/poker-near-me/venueOfferings.mjs';
import { etagFetchJson } from '../../../src/lib/poker-near-me/offlineCache';
const RakeCostCalculator = dynamic(() => import('../../../src/components/poker-near-me/RakeCostCalculator'), { ssr: false });
const RoadTripCorridorPlanner = dynamic(() => import('../../../src/components/poker-near-me/RoadTripCorridorPlanner'), { ssr: false });
import { trackPnmAttribution } from '../../../src/lib/poker-near-me/attribution';
import useDistanceUnit from '../../../src/hooks/useDistanceUnit';
import { formatDistance } from '../../../src/lib/poker-near-me/constants.mjs';

const MAX_COMPARE_ROOMS = 4;
const DEFAULT_COMPARE_IDS = ['1828', '2499', '1832'];

export function buildCompareSeoMeta(venues = [], isCustomComparison = false) {
  const defaultTitle = 'Compare Poker Rooms Side By Side - Smarter.Poker';
  const defaultDesc = 'Compare live cash games, hours, table counts, daily tournaments, drive times, and visitor rules across up to 4 US poker rooms side by side.';
  const defaultOg = 'https://smarter.poker/api/og/tool-card?tool=pnm&title=Compare+Poker+Rooms+Side+By+Side&subtitle=Compare+Live+Cash+Games%2C+Daily+Tournaments%2C+Hours+%26+Drive+Times&statLabel=SIDE-BY-SIDE+COMPARE&statValue=UP+TO+4+ROOMS';
  const names = (Array.isArray(venues) ? venues : [])
    .map((v) => String(v?.name || '').trim())
    .filter(Boolean);
  if (!isCustomComparison || names.length < 2) {
    return { title: defaultTitle, description: defaultDesc, ogImage: defaultOg };
  }
  const shortLabel = names.length <= 2
    ? `${names[0]} vs ${names[1]}`
    : `${names[0]} vs ${names[1]} (+${names.length - 2} More)`;
  const headline = shortLabel.length > 44 ? `${shortLabel.slice(0, 41)}...` : shortLabel;
  const metaList = (Array.isArray(venues) ? venues : [])
    .slice(0, 3)
    .map((v) => [v.city, v.state].filter(Boolean).join(', ') || 'US Poker Room');
  return {
    title: `${headline} - Compare Rooms`,
    description: `Side-by-side comparison of ${names.slice(0, 4).join(', ')}: live cash games, hours, table counts, daily tournaments, drive times, and visitor rules.`,
    ogImage: `https://smarter.poker/api/og/compare-card?names=${encodeURIComponent(names.slice(0, 3).join('|'))}&meta=${encodeURIComponent(metaList.join('|'))}`,
  };
}

function pickCompactVenue(v) {
  if (!v || v.id == null) return null;
  return {
    id: v.id,
    slug: v.slug || null,
    logo_url: getVenueLogoUrl(v),
    name: v.name || '',
    city: v.city || null,
    state: v.state || null,
    venue_type: v.venue_type || null,
    poker_tables: v.poker_tables ?? null,
    trust_score: Number(v.trust_score) > 0 ? Number(v.trust_score) : null,
    has_tournaments: Boolean(v.has_tournaments),
    phone: v.phone || null,
    stakes_cash: Array.isArray(v.stakes_cash) ? v.stakes_cash.slice(0, 6) : [],
    games_offered: Array.isArray(v.games_offered) ? v.games_offered.slice(0, 6) : [],
    hours_weekday: v.hours_weekday || null,
    hours_weekend: v.hours_weekend || null,
    hours: v.hours || null,
    timezone: v.timezone || null,
    latitude: v.latitude ?? null,
    longitude: v.longitude ?? null,
    commander_enabled: Boolean(v.commander_enabled || v.commander_venue_id),
    commander_venue_id: v.commander_venue_id || null,
  };
}

export function resolveCompareVenues(rawParam, catalog = []) {
  const byKey = new Map();
  for (const v of catalog) {
    if (!v || v.id == null) continue;
    byKey.set(String(v.id), v);
    if (v.slug) byKey.set(String(v.slug).toLowerCase(), v);
  }
  const rawList = String(rawParam || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const picked = [];
  const seen = new Set();
  for (const key of rawList) {
    const match = byKey.get(key) || byKey.get(key.toLowerCase());
    if (match && !seen.has(match.id)) {
      seen.add(match.id);
      picked.push(pickCompactVenue(match));
      if (picked.length >= MAX_COMPARE_ROOMS) break;
    }
  }
  return picked;
}

export default function PokerRoomComparePage({
  initialVenues = [],
  defaultVenues = [],
  hadUnknownParam = false,
  isCustomComparison = false,
}) {
  const router = useRouter();
  const distanceUnit = useDistanceUnit();
  const [pickedRooms, setSelectedVenues] = useState(isCustomComparison ? initialVenues : null);
  const [directory, setCatalog] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);
  const [liveByVenueId, setLiveByVenueId] = useState({});
  const [tourneyCountByVenueId, setTourneyCountByVenueId] = useState({});
  const [offeringsByVenueId, setOfferingsByVenueId] = useState({});
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [partialFeedWarning, setPartialFeedWarning] = useState(false);
  const [metricsRetryNonce, setMetricsRetryNonce] = useState(0);
  const [shareCopied, setShareCopied] = useState(false);
  const [userCoords, setUserCoords] = useState(null);
  const nearby = useMemo(() => comparisonRooms(directory, userCoords), [directory, userCoords]);
  const catalog = userCoords ? nearby : directory;
  const nearest = useMemo(() => nearby.slice(0, 3), [nearby]);
  const selectedVenues = pickedRooms ?? nearest;
  const [gpsStatus, setGpsStatus] = useState('idle');
  const [sortByNearest, setSortByNearest] = useState(false);
  const [compareMode, setCompareMode] = useState(() => (router?.query?.mode === 'tournaments' ? 'tournaments' : 'rooms'));
  const [offlineCatalogCachedAt, setOfflineCatalogCachedAt] = useState(null);
  const shareTimerRef = useRef(null);
  const pickerRef = useRef(null);

  useEffect(() => {
    if (!router?.isReady) return;
    setCompareMode(router?.query?.mode === 'tournaments' ? 'tournaments' : 'rooms');
  }, [router?.isReady, router?.query?.mode]);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onKey = (e) => {
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target?.tagName || '').toLowerCase();
        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select' && !e.target?.isContentEditable) {
          const input = document.getElementById('pnm-cmp-search');
          if (input && typeof input.focus === 'function') {
            e.preventDefault();
            input.focus();
          }
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    fetch('/api/poker/search-telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_type: 'compare_opened', surface: 'compare', result_count: initialVenues.length }),
    }).catch(() => {});
  }, [initialVenues.length]);

  // Silently restore cached user GPS if previously granted on Smarter.Poker
  useEffect(() => {
    setUserCoords(savedDiscovery());
    return () => {
      if (shareTimerRef.current) clearTimeout(shareTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/data/poker-venue-directory-snapshot.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((snap) => {
        if (cancelled || !snap) return;
        const list = Array.isArray(snap) ? snap : (snap.venues || []);
        const compactList = list.map(pickCompactVenue).filter(Boolean);
        setCatalog(compactList);
        writePnmOfflineCache('compare_catalog', compactList.slice(0, 600));
      })
      .catch(() => {
        if (cancelled) return;
        const cached = readPnmOfflineCache('compare_catalog', { allowExpiredWhenOffline: true });
        if (Array.isArray(cached?.data) && cached.data.length > 0) {
          setCatalog(cached.data);
          setOfflineCatalogCachedAt(cached.cachedAt || Date.now());
        }
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!selectedVenues.length) {
      setLiveByVenueId({});
      setTourneyCountByVenueId({});
      setOfferingsByVenueId({});
      setMetricsLoading(false);
      return;
    }
    let cancelled = false;
    setMetricsLoading(true);
    setPartialFeedWarning(false);
    Promise.all(
      selectedVenues.map(async (v) => {
        let hadErr = false;
        const [lt, dt, offerings] = await Promise.all([
          etagFetchJson(`/api/poker/live-tables?venue_id=${encodeURIComponent(v.id)}&compact=1`)
            .catch(() => { hadErr = true; return null; }),
          etagFetchJson(`/api/poker/daily-tournaments?venue_id=${encodeURIComponent(v.id)}&limit=50&compact=1`)
            .catch(() => { hadErr = true; return null; }),
          fetchVenueOfferings(v.id).catch(() => { hadErr = true; return null; }),
        ]);
        return {
          id: v.id,
          hadErr,
          live: Array.isArray(lt?.venues) ? lt.venues.find((x) => String(x.venue_id) === String(v.id)) || null : null,
          tournaments: Array.isArray(dt?.tournaments) ? dt.tournaments : [],
          offerings: offerings || null,
        };
      }),
    ).then((results) => {
      if (cancelled) return;
      const nextLive = {};
      const nextT = {};
      const nextOff = {};
      let anyErr = false;
      for (const r of results) {
        if (r.hadErr) anyErr = true;
        nextLive[r.id] = r.live;
        nextT[r.id] = r.tournaments;
        nextOff[r.id] = r.offerings;
      }
      setPartialFeedWarning(anyErr);
      setLiveByVenueId(nextLive);
      setTourneyCountByVenueId(nextT);
      setOfferingsByVenueId(nextOff);
      setMetricsLoading(false);
    });
    return () => { cancelled = true; };
  }, [selectedVenues, metricsRetryNonce]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setActiveSuggestionIdx(-1);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const searchMatches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (q.length < 2) return [];
    const chosenIds = new Set(selectedVenues.map((v) => v.id));
    return catalog
      .filter((v) => !chosenIds.has(v.id) && (
        String(v.name || '').toLowerCase().includes(q)
        || String(v.city || '').toLowerCase().includes(q)
        || String(v.state || '').toLowerCase().includes(q)
      ))
      .slice(0, 8);
  }, [searchTerm, selectedVenues, catalog]);

  const syncUrl = (nextList, nextMode = compareMode) => {
    const ids = nextList.map((v) => v.id).join(',');
    const query = { ...(router.query || {}) };
    delete query.venues;
    delete query.mode;
    if (ids) query.venues = ids;
    if (nextMode === 'tournaments') query.mode = 'tournaments';
    router.replace({ pathname: '/hub/poker-near-me/compare', query }, undefined, { shallow: true });
  };

  const handleAddVenue = (venue) => {
    if (selectedVenues.length >= MAX_COMPARE_ROOMS) return;
    const next = [...selectedVenues, venue];
    setSelectedVenues(next);
    setSearchTerm('');
    setActiveSuggestionIdx(-1);
    syncUrl(next);
  };

  const handleRemoveVenue = (id) => {
    const next = selectedVenues.filter((v) => v.id !== id);
    setSelectedVenues(next);
    syncUrl(next);
  };

  const handleClearAll = () => {
    setSelectedVenues([]);
    syncUrl([]);
  };

  const handleRestoreDefaults = () => {
    const rooms = userCoords ? nearest : defaultVenues;
    setSelectedVenues(rooms);
    syncUrl(rooms);
  };

  const handleApplyPreset = (stateCode) => {
    if (!catalog.length) return;
    const picked = catalog
      .filter((v) => String(v.state || '').toUpperCase() === stateCode)
      .sort((a, b) => (Number(b.poker_tables) || 0) - (Number(a.poker_tables) || 0))
      .slice(0, 3);
    if (picked.length > 0) {
      setSelectedVenues(picked);
      syncUrl(picked);
    }
  };

  const handleCopyShareLink = () => {
    if (typeof window === 'undefined') return;
    const shareUrl = new URL(window.location.href);
    if (selectedVenues.length) shareUrl.searchParams.set('venues', selectedVenues.map(v => v.id).join(','));
    const url = shareUrl.toString();
    const onCopied = () => {
      setShareCopied(true);
      if (shareTimerRef.current) clearTimeout(shareTimerRef.current);
      shareTimerRef.current = setTimeout(() => setShareCopied(false), 2500);
    };
    const fallbackCopy = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) onCopied();
      } catch { /* non-fatal */ }
    };
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(onCopied).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  };

  const [gpsError, setGpsError] = useState('');
  const [travel, liveGps, gpsBlocked] = useTravelGps({
    onPending(_explicit, precise) { setGpsStatus('loading'); setGpsError(precise ? '' : 'Trying Standard Accuracy…'); },
    onFix(pos) {
      const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude, radius: savedDiscovery()?.radius ?? 50 };
      setUserCoords(coords);
      setGpsStatus('ready');
      try {
        localStorage.setItem('sp-user-gps', JSON.stringify({ ...coords, time: Date.now() }));
        localStorage.setItem('pnm_location_enabled', '1');
        localStorage.setItem('pnm_location_mode', 'gps');
        for (const key of ['pnm_last_location','pnm_last_city','pnm_last_state','pnm_last_selected_city']) localStorage.removeItem(key);
        window.dispatchEvent(new Event('sp_user_gps_updated'));
      } catch { /* storage unavailable */ }
    },
    onFailure(message) {
      if (discardDeniedGps()) setUserCoords(null);
      setGpsError(message);
      setGpsStatus('unavailable');
    },
  });
  const {manual, open, picker} = useOriginPicker(userCoords, () => setUserCoords(savedDiscovery()));
  const handleRequestGps = () => manualOnly() ? open() : travel.start(true);
  useEffect(() => {
    let cancelled = false;
    async function resume() {
      if (manualOnly()) return;
      try {
        if (localStorage.getItem('pnm_location_mode') !== 'gps' || !savedDiscovery()) return;
        const grant = await navigator.permissions?.query({name:'geolocation'});
        if (cancelled || localStorage.getItem('pnm_location_enabled') === '0') return;
        if (grant?.state === 'granted') travel.start(false);
        if (grant?.state === 'denied' && discardDeniedGps()) setUserCoords(null);
      } catch { /* No grant available. Wait for an explicit tap. */ }
    }
    resume();
    return () => { cancelled = true; };
  }, [travel]);

  const handlePickerKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (searchTerm) {
        e.preventDefault();
        e.stopPropagation();
        setSearchTerm('');
      }
      setActiveSuggestionIdx(-1);
      return;
    }
    if (!searchMatches.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveSuggestionIdx((prev) => (prev + 1) % searchMatches.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveSuggestionIdx((prev) => (prev <= 0 ? searchMatches.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeSuggestionIdx >= 0 && searchMatches[activeSuggestionIdx]) {
      e.preventDefault();
      handleAddVenue(searchMatches[activeSuggestionIdx]);
    }
  };

  // Compute distance & comparison winners across displayed venues
  const enrichedVenues = useMemo(() => {
    const list = selectedVenues.map((v) => {
      const hasCoords = v.latitude != null && v.latitude !== '' && v.longitude != null && v.longitude !== ''
        && Number.isFinite(Number(v.latitude)) && Number.isFinite(Number(v.longitude));
      const distMi = (userCoords && hasCoords)
        ? Math.round(haversineMiles(userCoords.lat, userCoords.lng, Number(v.latitude), Number(v.longitude)) * 10) / 10
        : null;
      const live = liveByVenueId[v.id] || null;
      const tourneys = tourneyCountByVenueId[v.id] || [];
      const offerings = offeringsByVenueId[v.id] || null;
      const runningTables = live?.live_count_known && Number(live.tables_running_total) > 0 ? Number(live.tables_running_total) : 0;
      const topGtd = tourneys.reduce((max, t) => Math.max(max, Number(t.guaranteed) || 0), 0);
      return { v, distMi, live, tourneys, offerings, runningTables, topGtd };
    });
    if (sortByNearest && userCoords) {
      list.sort((a, b) => (a.distMi ?? 99999) - (b.distMi ?? 99999));
    }
    return list;
  }, [selectedVenues, userCoords, liveByVenueId, tourneyCountByVenueId, offeringsByVenueId, sortByNearest]);

  const bestMetrics = useMemo(() => {
    if (enrichedVenues.length < 2) return { bestTablesId: null, bestGtdId: null, closestId: null, shortestWaitId: null };
    let bestTables = { id: null, val: 0 };
    let bestGtd = { id: null, val: 0 };
    let closest = { id: null, val: Infinity };
    let shortestWait = { id: null, val: Infinity };
    for (const item of enrichedVenues) {
      if (item.runningTables > bestTables.val) bestTables = { id: item.v.id, val: item.runningTables };
      if (item.topGtd > bestGtd.val) bestGtd = { id: item.v.id, val: item.topGtd };
      if (item.distMi !== null && item.distMi < closest.val) closest = { id: item.v.id, val: item.distMi };
      if (item.live?.live_count_known && item.runningTables > 0) {
        const waitTotal = Number(item.live?.players_waiting_total) || 0;
        if (waitTotal < shortestWait.val) shortestWait = { id: item.v.id, val: waitTotal };
      }
    }
    return {
      bestTablesId: bestTables.val > 0 ? bestTables.id : null,
      bestGtdId: bestGtd.val > 0 ? bestGtd.id : null,
      closestId: Number.isFinite(closest.val) ? closest.id : null,
      shortestWaitId: Number.isFinite(shortestWait.val) ? shortestWait.id : null,
    };
  }, [enrichedVenues]);

  const seoMeta = useMemo(
    () => buildCompareSeoMeta(selectedVenues, isCustomComparison || Boolean(router?.query?.venues)),
    [selectedVenues, isCustomComparison, router?.query?.venues],
  );

  return (
    <>
      <SEOHead
        title={seoMeta.title}
        description={seoMeta.description}
        canonical="/hub/poker-near-me/compare"
        ogImage={seoMeta.ogImage}
        jsonLd={{
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'WebApplication',
              name: 'Smarter.Poker Live Poker Room Comparison Tool',
              applicationCategory: 'UtilitiesApplication',
              operatingSystem: 'Web, iOS, Android',
              url: 'https://smarter.poker/hub/poker-near-me/compare',
              description: seoMeta.description,
              offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
              publisher: { '@id': 'https://smarter.poker/#organization' },
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
                { '@type': 'ListItem', position: 2, name: 'Poker Near Me', item: 'https://smarter.poker/hub/poker-near-me/lobby' },
                { '@type': 'ListItem', position: 3, name: 'Compare Poker Rooms', item: 'https://smarter.poker/hub/poker-near-me/compare' },
              ],
            },
            {
              '@type': 'FAQPage',
              mainEntity: [
                {
                  '@type': 'Question',
                  name: 'How Many Poker Rooms Can I Compare Side By Side?',
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: 'You can compare up to 4 US poker rooms side by side across live running tables, waitlists, daily tournament structures, guarantees, rake vs. time-charge cost, and drive time.',
                  },
                },
                {
                  '@type': 'Question',
                  name: 'Does The Comparison Include Live Table Counts And Road-Trip Stops?',
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: 'Yes. Smarter.Poker pulls live running table and waitlist counts alongside daily tournament schedules, effective rake comparisons, and a corridor planner for rooms along your highway route.',
                  },
                },
              ],
            },
          ],
        }}
      />
      <SkipToMainLink targetId="main-content" />
      <UniversalHeader pageDepth={2} />
      <PokerNearMeFamilyNav />
      <main id="main-content" className="pnm-cmp-page">
        <div className="pnm-cmp-container">
          <div className="pnm-cmp-topbar">
            <div>
              <Link href="/hub/poker-near-me/lobby" className="pnm-cmp-back">
                Back To Poker Near Me
              </Link>
              <h1 className="pnm-cmp-heading">Compare Poker Rooms Side By Side</h1>
              <p className="pnm-cmp-sub">
                Compare Up To {MAX_COMPARE_ROOMS} Rooms Across Live Games, Hours, Daily Tournaments, Drive Times, And Room Details.
              </p>
            </div>
            <div className="pnm-cmp-top-actions">
              <button type="button" onClick={handleCopyShareLink} className="pnm-cmp-tool-btn" aria-live="polite">
                {shareCopied ? 'Link Copied' : 'Copy Share Link'}
              </button>
              {gpsError && <p role={gpsStatus === "loading" ? "status" : "alert"} className="pnm-gps-status">{gpsError}</p>}
              {picker}
              {gpsBlocked && <button type="button" className="pnm-cmp-tool-btn" onClick={() => window.location.reload()}>Reload After Permission Change</button>}
              {!liveGps && (
                <button type="button" disabled={gpsStatus === 'loading'} onClick={handleRequestGps} className="pnm-cmp-tool-btn">
                  {manual ? 'Enter ZIP Or Drop A Pin' : gpsStatus === 'loading' ? 'Locating...' : 'Use My Location'}
                </button>
              )}
              {liveGps && <button type="button" className="pnm-cmp-tool-btn" onClick={() => {
                travel.stop();
                setUserCoords(null);
                discardDeniedGps();
                try { localStorage.setItem('pnm_location_enabled', '0'); } catch { /* private mode */ }
              }}>Stop Live GPS</button>}
              {userCoords && (
                <button
                  type="button"
                  onClick={() => setSortByNearest((p) => !p)}
                  aria-pressed={sortByNearest}
                  className={`pnm-cmp-tool-btn ${sortByNearest ? 'is-active' : ''}`}
                >
                  {sortByNearest ? 'Sorted By Nearest' : 'Sort By Nearest'}
                </button>
              )}
              {selectedVenues.length > 0 && (
                <>
                  <PrintScheduleButton label="Print Comparison" />
                  <button type="button" onClick={handleClearAll} className="pnm-cmp-tool-btn">
                    Clear All
                  </button>
                </>
              )}
            </div>
          </div>

          {offlineCatalogCachedAt && (
            <VenueOfflineBanner
              cachedAt={offlineCatalogCachedAt}
              entityLabel="Room Comparison Directory"
              onRetry={() => typeof window !== 'undefined' && window.location.reload()}
            />
          )}
          {partialFeedWarning && (
            <div className="pnm-cmp-notice" role="status" data-testid="compare-partial-feed-warning" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span>Some Live Table Or Schedule Feeds Timed Out. Showing Available Data.</span>
              <button
                type="button"
                onClick={() => setMetricsRetryNonce((n) => n + 1)}
                style={{ minHeight: '44px', padding: '0 14px', borderRadius: '8px', border: '1px solid rgba(56,189,248,0.45)', background: 'rgba(15,23,42,0.85)', color: '#7dd3fc', fontWeight: 700, cursor: 'pointer' }}
              >
                Retry Live Data
              </button>
            </div>
          )}
          {hadUnknownParam && (
            <div className="pnm-cmp-notice" role="status">
              Requested Room IDs Were Not Found In The Active Directory.
            </div>
          )}

          <div className="pnm-cmp-picker-bar">
            <div className="pnm-cmp-picker" ref={pickerRef}>
              <label htmlFor="pnm-cmp-search" className="pnm-cmp-label">
                Add A Room To Compare ({selectedVenues.length}/{MAX_COMPARE_ROOMS})
              </label>
              <input
                id="pnm-cmp-search"
                type="search"
                autoComplete="off"
                spellCheck={false}
                role="combobox"
                aria-expanded={searchMatches.length > 0}
                aria-controls="pnm-cmp-suggestions-list"
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setActiveSuggestionIdx(-1); }}
                onKeyDown={handlePickerKeyDown}
                placeholder="Search By Room Name, City, Or State..."
                disabled={selectedVenues.length >= MAX_COMPARE_ROOMS}
                className="pnm-cmp-input"
              />
              {searchMatches.length > 0 && (
                <ul id="pnm-cmp-suggestions-list" className="pnm-cmp-suggestions" role="listbox" aria-label="Room Search Results">
                  {searchMatches.map((v, idx) => (
                    <li key={v.id} role="option" aria-selected={idx === activeSuggestionIdx}>
                      <button
                        type="button"
                        className={`pnm-cmp-suggestion-btn ${idx === activeSuggestionIdx ? 'is-focused' : ''}`}
                        onClick={() => handleAddVenue(v)}
                      >
                        <span>{v.name}</span>
                        <span className="pnm-cmp-suggestion-loc">{[v.city, v.state].filter(Boolean).join(', ')}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {!userCoords && catalog.length > 0 && (
              <div className="pnm-cmp-presets" aria-label="Quick Matchup Presets">
                <span className="pnm-cmp-preset-label">Quick Matchups:</span>
                <button type="button" onClick={() => handleApplyPreset('NV')} className="pnm-cmp-preset-btn">Las Vegas</button>
                <button type="button" onClick={() => handleApplyPreset('TX')} className="pnm-cmp-preset-btn">Texas Clubs</button>
                <button type="button" onClick={() => handleApplyPreset('FL')} className="pnm-cmp-preset-btn">Florida Rooms</button>
                <button type="button" onClick={() => handleApplyPreset('CA')} className="pnm-cmp-preset-btn">California</button>
              </div>
            )}
          </div>

          <div className="pnm-cmp-live-region" aria-live="polite">
            {userCoords && !pickedRooms && <span>Within {userCoords.radius} Mi · </span>}
            Comparing {selectedVenues.length} Poker {selectedVenues.length === 1 ? 'Room' : 'Rooms'}
            {metricsLoading ? ' · Updating Live Metrics...' : ''}
          </div>

          <div
            role="tablist"
            aria-label="Comparison Mode"
            data-testid="pnm-compare-mode-tabs"
            style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}
          >
            {[
              ['rooms', 'Compare Rooms & Fee Models'],
              ['tournaments', 'Compare Tournament Structures'],
            ].map(([modeKey, modeLabel]) => {
              const active = compareMode === modeKey;
              return (
                <button
                  key={modeKey}
                  type="button"
                  role="tab"
                  aria-selected={active ? 'true' : 'false'}
                  onClick={() => {
                    setCompareMode(modeKey);
                    syncUrl(selectedVenues, modeKey);
                  }}
                  style={{
                    minHeight: '44px',
                    padding: '0 16px',
                    borderRadius: '10px',
                    border: active ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.3)',
                    background: active ? '#0369a1' : 'rgba(15, 23, 42, 0.85)',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {modeLabel}
                </button>
              );
            })}
          </div>

          {enrichedVenues.length >= 2 && (
            <nav className="pnm-cmp-jump-bar" aria-label="Jump To Room Card">
              {enrichedVenues.map(({ v }) => (
                <a key={v.id} href={`#compare-room-${v.id}`} className="pnm-cmp-jump-pill">
                  {v.name}
                </a>
              ))}
            </nav>
          )}

          {selectedVenues.length === 0 ? (
            <div className="pnm-cmp-empty">
              <p>No Rooms Selected. Search Above Or Choose An Area To Find Nearby Rooms.</p>
              <button type="button" onClick={handleRestoreDefaults} disabled={!!userCoords && !nearest.length} className="pnm-cmp-primary-btn">
                {userCoords ? 'Restore Nearby Rooms' : 'Restore Featured Rooms'}
              </button>
            </div>
          ) : (
            <section className="pnm-cmp-grid" aria-label="Room Comparison Grid">
              {enrichedVenues.map(({ v, distMi, live, tourneys, offerings, topGtd }) => {
                const openInfo = getVenueOpenStatus(v);
                const rules = describeVenueVisitorRules(v);
                const amenities = extractVenueAmenities(v);
                const nav = buildVenueNavigationLinks(v);
                const pricedTourneys = tourneys.filter((t) => Number(t.buy_in) > 0);
                const avgBuyin = pricedTourneys.length > 0
                  ? Math.round(pricedTourneys.reduce((acc, t) => acc + Number(t.buy_in), 0) / pricedTourneys.length)
                  : null;
                const nextEvent = tourneys.length > 0 ? findNextStartingTournament(tourneys, v.timezone) : null;
                const waitTotal = Number(live?.players_waiting_total) || 0;
                const driveMin = distMi !== null ? Math.max(2, Math.round((distMi / 50) * 60)) : null;

                const liveLabel = metricsLoading && !live
                  ? 'Loading Live Action...'
                  : live?.live_count_known && Number(live.tables_running_total) > 0
                    ? `${live.is_simulated || live.data_mode === 'estimated'
                      ? `~${live.tables_running_total} Est. ${live.tables_running_total === 1 ? 'Table' : 'Tables'}`
                      : `${live.tables_running_total} ${live.tables_running_total === 1 ? 'Table' : 'Tables'} Running`}${waitTotal > 0 ? ` · ${waitTotal} Waiting` : ''}`
                    : live?.games_count > 0
                      ? `${live.games_count} Games Spread`
                      : 'Check Room Page';

                const statusTone = openInfo?.state === 'open' || openInfo?.state === 'open_24h'
                  ? 'is-open'
                  : openInfo?.state === 'closing_soon'
                    ? 'is-soon'
                    : 'is-muted';
                const webcalHref = /^\d+$/.test(String(v.id))
                  ? buildWebcalFeedUrl(`/api/poker/calendar-feed?venue_id=${encodeURIComponent(v.id)}`)
                  : '';

                return (
                  <article key={v.id} id={`compare-room-${v.id}`} className="pnm-cmp-card">
                    <div>
                      <div className="pnm-cmp-card-head">
                        <PokerIdentityMark src={getVenueLogoUrl(v)} name={v.name} size={56} />
                        <div>
                          <h2 className="pnm-cmp-room-name">
                            <Link href={`/hub/venues/${encodeURIComponent(v.slug || v.id)}`}>{v.name}</Link>
                          </h2>
                          <p className="pnm-cmp-room-loc">
                            {[v.city, v.state].filter(Boolean).join(', ')}
                            {distMi !== null ? ` · ${formatDistance(distMi, distanceUnit) || `${distMi} mi`} (${driveMin} Min)` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveVenue(v.id)}
                          className="pnm-cmp-remove"
                          aria-label={`Remove ${v.name} From Comparison`}
                        >
                          Remove
                        </button>
                      </div>

                      {(bestMetrics.bestTablesId === v.id || bestMetrics.bestGtdId === v.id || bestMetrics.closestId === v.id || bestMetrics.shortestWaitId === v.id) && (
                        <div className="pnm-cmp-winners">
                          {bestMetrics.bestTablesId === v.id && <span className="pnm-cmp-win-pill">Most Running Tables</span>}
                          {bestMetrics.shortestWaitId === v.id && <span className="pnm-cmp-win-pill">Shortest Waitlist</span>}
                          {bestMetrics.bestGtdId === v.id && <span className="pnm-cmp-win-pill">Highest Guarantee</span>}
                          {bestMetrics.closestId === v.id && <span className="pnm-cmp-win-pill">Closest Room</span>}
                        </div>
                      )}

                      <dl className="pnm-cmp-metrics">
                        <div className="pnm-cmp-metric-row">
                          <dt>Status</dt>
                          <dd>
                            <span className={`pnm-cmp-status ${statusTone}`}>
                              {openInfo?.label || 'Hours Not Listed'}
                            </span>
                          </dd>
                        </div>
                        <div className="pnm-cmp-metric-row">
                          <dt>Cash Action</dt>
                          <dd>
                            {liveLabel}
                            {(() => {
                              const pressure = live?.live_count_known ? classifyWaitlistPressure(live.tables_running_total, waitTotal) : null;
                              return pressure ? (
                                <span
                                  data-testid="compare-waitlist-pressure"
                                  style={{ marginLeft: '6px', padding: '2px 7px', borderRadius: '999px', fontSize: '12px', fontWeight: 700, background: pressure.tier === 'walk_in' ? 'rgba(120, 194, 255, 0.18)' : 'rgba(56, 189, 248, 0.16)', color: pressure.tier === 'walk_in' ? '#a7d8ff' : '#bae6fd' }}
                                >
                                  {pressure.label}
                                </span>
                              ) : null;
                            })()}
                          </dd>
                        </div>
                        <div className="pnm-cmp-metric-row">
                          <dt>Top Cash Games</dt>
                          <dd>
                            {(live?.top_games || []).slice(0, 3).join(', ')
                              || (Array.isArray(v.stakes_cash) && v.stakes_cash.length > 0 ? v.stakes_cash.slice(0, 3).join(', ') : null)
                              || (Array.isArray(v.games_offered) && v.games_offered.length > 0 ? v.games_offered.slice(0, 3).join(', ') : 'Listed On Profile')}
                          </dd>
                        </div>
                        <div className="pnm-cmp-metric-row">
                          <dt>Daily Tournaments</dt>
                          <dd>
                            {metricsLoading && !tourneyCountByVenueId[v.id]
                              ? 'Loading Schedule...'
                              : tourneys.length > 0
                                ? `${tourneys.length} Scheduled${avgBuyin ? ` · Avg $${avgBuyin}` : ''}${topGtd > 0 ? ` · Up To $${topGtd.toLocaleString()} GTD` : ''}${nextEvent?.label ? ` · ${nextEvent.label}` : ''}`
                                : 'None Scheduled Today'}
                          </dd>
                        </div>
                        <div className="pnm-cmp-metric-row">
                          <dt>Tables &amp; Trust</dt>
                          <dd>
                            {[
                              v.poker_tables ? `${v.poker_tables} Poker Tables` : 'Table Count Not Published',
                              v.trust_score ? `Trust ${v.trust_score}/5` : null,
                            ].filter(Boolean).join(' · ')}
                          </dd>
                        </div>
                        <div className="pnm-cmp-metric-row">
                          <dt>Fee &amp; Rake Model</dt>
                          <dd>
                            {(() => {
                              const st = String(v.state || '').toUpperCase();
                              const vt = String(v.venue_type || '').toLowerCase();
                              if (st === 'TX' && (vt === 'poker_club' || vt === 'card_room')) {
                                return 'Time-Charge Club (Hourly Seat Fee, 0% Pot Rake)';
                              }
                              if (vt === 'charity') return 'Charity Room (Published Event / Seat Rules)';
                              return 'Pot-Rake Room (Standard Table Rake; Check Floor For Cap)';
                            })()}
                          </dd>
                        </div>
                        <div className="pnm-cmp-metric-row">
                          <dt>Room Type &amp; Features</dt>
                          <dd>
                            {rules?.badge || v.venue_type || 'Poker Room'}
                            {amenities.length > 0 ? ` · ${amenities.slice(0, 3).map((a) => a.label).join(' · ')}` : ''}
                          </dd>
                        </div>
                        <div className="pnm-cmp-metric-row" data-testid="compare-membership-rewards">
                          <dt>Memberships &amp; Rewards</dt>
                          <dd>
                            {offerings ? (
                              <>
                                {[
                                  offerings.plans?.length > 0
                                    ? offerings.plans.slice(0, 2).map((p) => `${p.name}${p.price ? ` (${p.price})` : ''}`).join(' · ')
                                    : null,
                                  offerings.rewards
                                    ? `${offerings.rewards.name || 'Rewards Ladder'}${offerings.rewards.pointsPerHour > 0 ? ` (${offerings.rewards.pointsPerHour} Pts/Hr)` : ''}`
                                    : null,
                                ].filter(Boolean).join(' · ')}
                                {' · '}
                                <Link
                                  href={`/commander/rewards/${encodeURIComponent(String(v.id))}`}
                                  style={{ color: '#7dd3fc', fontWeight: 700, textDecoration: 'underline' }}
                                >
                                  View Program
                                </Link>
                              </>
                            ) : (
                              'Check Room Desk For Comp Program'
                            )}
                            {(v.commander_enabled || v.commander_venue_id) && (
                              <span style={{ display: 'inline-flex', gap: '10px', marginLeft: '8px', flexWrap: 'wrap' }}>
                                <Link
                                  href={`/hub/commander/waitlist/${encodeURIComponent(String(v.id))}`}
                                  data-testid="compare-commander-waitlist-link"
                                  style={{ color: '#a7d8ff', fontWeight: 700, textDecoration: 'underline' }}
                                >
                                  Join Waitlist
                                </Link>
                                <Link
                                  href={`/hub/commander/check-in/${encodeURIComponent(String(v.id))}`}
                                  style={{ color: '#bae6fd', fontWeight: 700, textDecoration: 'underline' }}
                                >
                                  Check-In
                                </Link>
                              </span>
                            )}
                          </dd>
                        </div>
                        {tourneys.some((t) => Number(t.fee_pct) > 0) && (
                          <div className="pnm-cmp-metric-row" data-testid="compare-fee-pct">
                            <dt>Lowest Tournament Fee</dt>
                            <dd>
                              {Math.min(...tourneys.filter((t) => Number(t.fee_pct) > 0).map((t) => Number(t.fee_pct))).toFixed(1)}% House Fee
                            </dd>
                          </div>
                        )}
                      </dl>
                      {compareMode === 'tournaments' && (
                        <div
                          data-testid={`compare-tournaments-${v.id}`}
                          style={{
                            marginTop: '12px',
                            paddingTop: '12px',
                            borderTop: '1px solid rgba(148, 163, 184, 0.2)',
                          }}
                        >
                          <div style={{ fontSize: '12px', fontWeight: 700, color: '#7dd3fc', marginBottom: '8px' }}>
                            Tournament Structure Breakdown
                          </div>
                          {tourneys.length === 0 ? (
                            <p style={{ margin: 0, fontSize: '13px', color: '#cbd5e1' }}>
                              No Daily Tournaments Published For This Room.
                            </p>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                              {tourneys.slice(0, 3).map((t, idx) => {
                                const cover = computeEntriesToCover(t.guaranteed, t.buy_in);
                                const stackInfo = computeStartingStackBBs(t.starting_stack ?? t.starting_chips);
                                const dur = estimateTournamentDuration(t);
                                const overlay = computeOverlayIndicator(t);
                                const lateReg = describeLateRegWindow(t, v.timezone);
                                const grade = gradeTournamentStructure(t);
                                return (
                                  <div
                                    key={t.id || idx}
                                    style={{
                                      padding: '10px 12px',
                                      borderRadius: '10px',
                                      background: 'rgba(15, 23, 42, 0.72)',
                                      border: '1px solid rgba(56, 189, 248, 0.22)',
                                      fontSize: '12px',
                                      color: '#e2e8f0',
                                    }}
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontWeight: 700, color: '#ffffff', marginBottom: '4px' }}>
                                      <span>{t.tournament_name || t.name || 'Daily Tournament'}</span>
                                      {grade && (
                                        <span data-testid="compare-structure-grade" style={{ padding: '2px 7px', borderRadius: '999px', fontSize: '12px', background: 'rgba(56, 189, 248, 0.18)', color: '#7dd3fc', whiteSpace: 'nowrap' }}>
                                          {grade.label}
                                        </span>
                                      )}
                                    </div>
                                    <div style={{ color: '#cbd5e1', lineHeight: 1.5 }}>
                                      {[
                                        t.buy_in ? `$${Number(t.buy_in).toLocaleString()} Buy-In` : null,
                                        t.guaranteed ? `$${Number(t.guaranteed).toLocaleString()} GTD` : null,
                                        Number(t.fee_pct) > 0 ? `${Number(t.fee_pct).toFixed(0)}% Fee` : null,
                                        cover ? `${cover.entries} To Cover` : null,
                                        stackInfo ? `${stackInfo.bbs} BB Start` : null,
                                        dur ? dur.label : null,
                                        lateReg?.label ? `Late Reg: ${lateReg.label}` : null,
                                      ].filter(Boolean).join(' · ')}
                                    </div>
                                    {overlay && (
                                      <div style={{ marginTop: '4px', color: '#a7d8ff', fontWeight: 700 }}>
                                        {overlay.label}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pnm-cmp-actions">
                      <Link href={`/hub/venues/${encodeURIComponent(v.slug || v.id)}`} className="pnm-cmp-primary-btn">
                        View Full Room
                      </Link>
                      {nav?.googleMapsUrl && (
                        <a href={nav.googleMapsUrl} target="_blank" rel="noopener noreferrer" className="pnm-cmp-secondary-btn">
                          Directions
                        </a>
                      )}
                      {nav?.uber && (
                        <a href={nav.uber} target="_blank" rel="noopener noreferrer" className="pnm-cmp-secondary-btn">
                          Uber
                        </a>
                      )}
                      {nav?.waze && (
                        <a href={nav.waze} target="_blank" rel="noopener noreferrer" className="pnm-cmp-secondary-btn">
                          Waze
                        </a>
                      )}
                      <Link
                        href={`/hub/bankroll-manager?view=log-session&category=cash&venue_id=${encodeURIComponent(v.id || '')}&venue_name=${encodeURIComponent(v.name || '')}`}
                        className="pnm-cmp-secondary-btn"
                        onClick={() => trackPnmAttribution('bankroll_prefill', { surface: 'compare', venueId: v.id, target: 'cash' })}
                      >
                        Log Session
                      </Link>
                      {webcalHref && (
                        <CalendarSubscribeMenu
                          webcalHref={webcalHref}
                          httpsHref={`https://smarter.poker/api/poker/calendar-feed?venue_id=${encodeURIComponent(String(v.id))}`}
                          venueId={v.id}
                          surface="compare"
                          buttonClassName="pnm-cmp-secondary-btn"
                        />
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
          )}
          {compareMode === 'tournaments' && (() => {
            const topPair = enrichedVenues
              .filter((item) => Array.isArray(item.tourneys) && item.tourneys.length > 0)
              .slice(0, 2)
              .map((item) => ({
                venueName: item.v.name,
                t: item.tourneys[0],
                grade: gradeTournamentStructure(item.tourneys[0]),
                cover: computeEntriesToCover(item.tourneys[0]?.guaranteed, item.tourneys[0]?.buy_in),
                stack: computeStartingStackBBs(item.tourneys[0]?.starting_stack ?? item.tourneys[0]?.starting_chips),
              }));
            if (topPair.length < 2) return null;
            const [a, b] = topPair;
            return (
              <section
                aria-label="Head To Head Tournament Comparison"
                data-testid="compare-h2h-tournaments"
                style={{
                  margin: '18px 0',
                  padding: '16px',
                  borderRadius: '12px',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  background: 'rgba(15, 23, 42, 0.88)',
                  color: '#f8fafc',
                }}
              >
                <h2 style={{ margin: '0 0 10px', fontSize: '16px', fontWeight: 800, color: '#ffffff' }}>
                  Head-To-Head Top Daily Tournament Matchup
                </h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
                  {[a, b].map((side, i) => {
                    const other = i === 0 ? b : a;
                    const gtdWinner = (Number(side.t.guaranteed) || 0) > (Number(other.t.guaranteed) || 0);
                    const gradeWinner = (side.grade?.score || 0) > (other.grade?.score || 0);
                    const buyinWinner = (Number(side.t.buy_in) || 999999) < (Number(other.t.buy_in) || 999999);
                    return (
                      <div key={side.venueName} style={{ padding: '12px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.72)', border: '1px solid rgba(148, 163, 184, 0.25)' }}>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: '#7dd3fc' }}>{side.venueName}</div>
                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#ffffff', margin: '4px 0 8px' }}>
                          {side.t.tournament_name || side.t.name || 'Daily Tournament'}
                        </div>
                        <div style={{ fontSize: '13px', color: '#cbd5e1', lineHeight: 1.6 }}>
                          <div>Buy-In: <strong>{side.t.buy_in ? `$${Number(side.t.buy_in).toLocaleString()}` : 'TBD'}</strong>{buyinWinner ? ' (Lower)' : ''}</div>
                          <div>Guarantee: <strong>{side.t.guaranteed ? `$${Number(side.t.guaranteed).toLocaleString()}` : 'Not Listed'}</strong>{gtdWinner ? ' (Higher)' : ''}</div>
                          <div>Structure: <strong>{side.grade?.label || 'Standard'}</strong>{gradeWinner ? ' (Deeper)' : ''}</div>
                          {side.stack && <div>Starting Stack: <strong>{side.stack.bbs} BB</strong></div>}
                          {side.cover && <div>Entries To Cover: <strong>{side.cover.entries}</strong></div>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })()}
          <RakeCostCalculator />
          <RoadTripCorridorPlanner venues={catalog.length > 0 ? catalog : selectedVenues} />
        </div>
      </main>

      <style jsx>{`
        .pnm-cmp-page {
          min-height: 100vh;
          background: #0b1120;
          color: #e2e8f0;
          padding: 24px 16px calc(var(--sp-bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px) + 36px);
        }
        .pnm-cmp-container {
          max-width: 1200px;
          margin: 0 auto;
        }
        .pnm-cmp-topbar {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          flex-wrap: wrap;
          gap: 14px;
          margin-bottom: 16px;
        }
        .pnm-cmp-top-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .pnm-cmp-tool-btn {
          min-height: 44px;
          padding: 0 14px;
          border-radius: 8px;
          border: 1px solid rgba(56, 189, 248, 0.35);
          background: #0f172a;
          color: #7dd3fc;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
        .pnm-cmp-tool-btn.is-active {
          background: rgba(56, 189, 248, 0.2);
          border-color: #38bdf8;
          color: #f8fafc;
        }
        .pnm-cmp-back {
          display: inline-block;
          color: #38bdf8;
          font-size: 14px;
          font-weight: 600;
          text-decoration: none;
          margin-bottom: 10px;
        }
        .pnm-cmp-heading {
          margin: 0;
          font-size: 28px;
          font-weight: 800;
          color: #f8fafc;
        }
        .pnm-cmp-sub {
          margin: 8px 0 0;
          font-size: 14px;
          color: #94a3b8;
        }
        .pnm-cmp-notice {
          padding: 10px 14px;
          margin-bottom: 14px;
          border-radius: 10px;
          background: rgba(56, 189, 248, 0.12);
          border: 1px solid rgba(56, 189, 248, 0.35);
          color: #bae6fd;
          font-size: 13px;
        }
        .pnm-cmp-picker-bar {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-end;
          justify-content: space-between;
          gap: 14px;
          margin-bottom: 16px;
        }
        .pnm-cmp-picker {
          position: relative;
          flex: 1 1 320px;
          max-width: 520px;
        }
        .pnm-cmp-presets {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
        }
        .pnm-cmp-preset-label {
          font-size: 12px;
          font-weight: 700;
          color: #94a3b8;
        }
        .pnm-cmp-preset-btn {
          min-height: 44px;
          padding: 0 12px;
          border-radius: 8px;
          border: 1px solid rgba(148, 163, 184, 0.28);
          background: #111827;
          color: #cbd5e1;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
        .pnm-cmp-label {
          display: block;
          font-size: 13px;
          font-weight: 600;
          color: #cbd5e1;
          margin-bottom: 6px;
        }
        .pnm-cmp-input {
          width: 100%;
          min-height: 44px;
          padding: 10px 14px;
          border-radius: 10px;
          border: 1px solid rgba(148, 163, 184, 0.3);
          background: #111827;
          color: #f8fafc;
          font-size: 16px;
          box-sizing: border-box;
        }
        .pnm-cmp-suggestions {
          position: absolute;
          z-index: 20;
          left: 0;
          right: 0;
          margin: 4px 0 0;
          padding: 6px;
          list-style: none;
          background: #0f172a;
          border: 1px solid rgba(56, 189, 248, 0.35);
          border-radius: 10px;
          box-shadow: 0 12px 32px rgba(2, 6, 23, 0.7);
        }
        .pnm-cmp-suggestion-btn {
          width: 100%;
          min-height: 44px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 8px 12px;
          border: none;
          border-radius: 8px;
          background: transparent;
          color: #f1f5f9;
          font-size: 14px;
          cursor: pointer;
          text-align: left;
        }
        .pnm-cmp-suggestion-btn.is-focused {
          background: rgba(56, 189, 248, 0.16);
        }
        .pnm-cmp-suggestion-loc {
          color: #94a3b8;
          font-size: 13px;
        }
        .pnm-cmp-live-region {
          font-size: 13px;
          color: #7dd3fc;
          font-weight: 600;
          margin-bottom: 12px;
        }
        .pnm-cmp-jump-bar {
          display: none;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 14px;
        }
        .pnm-cmp-jump-pill {
          min-height: 44px;
          display: inline-flex;
          align-items: center;
          padding: 0 12px;
          border-radius: 8px;
          border: 1px solid rgba(56, 189, 248, 0.3);
          background: #111827;
          color: #7dd3fc;
          font-size: 13px;
          font-weight: 600;
          text-decoration: none;
        }
        .pnm-cmp-empty {
          padding: 24px;
          border-radius: 14px;
          background: #111827;
          border: 1px solid rgba(148, 163, 184, 0.2);
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
          font-size: 14px;
          color: #cbd5e1;
        }
        .pnm-cmp-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr));
          gap: 16px;
        }
        .pnm-cmp-card {
          background: #111827;
          border: 1px solid rgba(148, 163, 184, 0.2);
          border-radius: 14px;
          padding: 16px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 14px;
        }
        .pnm-cmp-card-head {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 10px;
          margin-bottom: 10px;
        }
        .pnm-cmp-winners {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-bottom: 10px;
        }
        .pnm-cmp-win-pill {
          padding: 3px 8px;
          border-radius: 6px;
          background: rgba(87, 179, 255, 0.16);
          border: 1px solid rgba(87, 179, 255, 0.4);
          color: #a7d8ff;
          font-size: 12px;
          font-weight: 700;
        }
        .pnm-cmp-status {
          display: inline-block;
          padding: 2px 8px;
          border-radius: 6px;
          font-size: 13px;
          font-weight: 600;
        }
        .pnm-cmp-status.is-open {
          background: rgba(87, 179, 255, 0.16);
          color: #a7d8ff;
        }
        .pnm-cmp-status.is-soon {
          background: rgba(56, 189, 248, 0.16);
          color: #7dd3fc;
        }
        .pnm-cmp-status.is-muted {
          background: rgba(148, 163, 184, 0.14);
          color: #cbd5e1;
        }
        .pnm-cmp-room-name {
          margin: 0;
          font-size: 17px;
          font-weight: 700;
        }
        .pnm-cmp-room-name a {
          color: #f8fafc;
          text-decoration: none;
        }
        .pnm-cmp-room-loc {
          margin: 4px 0 0;
          font-size: 13px;
          color: #94a3b8;
        }
        .pnm-cmp-remove {
          min-height: 44px;
          padding: 0 12px;
          border-radius: 8px;
          border: 1px solid rgba(148, 163, 184, 0.3);
          background: transparent;
          color: #cbd5e1;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
        .pnm-cmp-metrics {
          margin: 0;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .pnm-cmp-metric-row {
          padding-bottom: 8px;
          border-bottom: 1px solid rgba(148, 163, 184, 0.12);
        }
        .pnm-cmp-metric-row dt {
          font-size: 12px;
          font-weight: 600;
          color: #94a3b8;
          margin-bottom: 2px;
        }
        .pnm-cmp-metric-row dd {
          margin: 0;
          font-size: 14px;
          color: #f1f5f9;
          font-weight: 500;
        }
        .pnm-cmp-actions {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
        }
        .pnm-cmp-primary-btn,
        .pnm-cmp-secondary-btn {
          flex: 1 1 110px;
          min-height: 44px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 600;
          text-decoration: none;
          padding: 0 12px;
          border: none;
          cursor: pointer;
          text-align: center;
        }
        .pnm-cmp-primary-btn {
          background: #0284c7;
          color: #ffffff;
        }
        .pnm-cmp-secondary-btn {
          border: 1px solid rgba(56, 189, 248, 0.35);
          color: #7dd3fc;
        }
        @media (max-width: 600px) {
          .pnm-cmp-heading {
            font-size: 22px;
          }
          .pnm-cmp-jump-bar {
            display: flex;
          }
        }
      `}</style>
    </>
  );
}

export async function getServerSideProps(context) {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const rawSnap = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'data/poker-venue-directory-snapshot.json'), 'utf8'),
  );
  const allVenues = Array.isArray(rawSnap) ? rawSnap : (rawSnap?.venues || []);
  const defaultVenues = resolveCompareVenues(DEFAULT_COMPARE_IDS.join(','), allVenues);
  const rawQuery = context.query?.venues;
  const queryStr = Array.isArray(rawQuery) ? rawQuery.join(',') : (rawQuery || '');
  const requested = queryStr ? resolveCompareVenues(queryStr, allVenues) : [];
  const hadUnknownParam = Boolean(queryStr.trim()) && requested.length === 0;
  const finalVenues = requested.length > 0 ? requested : defaultVenues;
  const acceptHeader = String(context.req?.headers?.accept || '');
  const reqUrl = String(context.req?.url || '');
  const wantsMarkdown =
    acceptHeader.includes('text/markdown') ||
    context.query?.format === 'md' ||
    reqUrl.includes('format=md');
  if (wantsMarkdown) {
    const { renderVenueCompareMarkdown } = await import('../../../src/lib/seo/markdownIngestion.mjs');
    const md = renderVenueCompareMarkdown(finalVenues, { isCustomComparison: requested.length > 0 });
    context.res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    context.res.setHeader('Vary', 'Accept');
    context.res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
    context.res.write(md);
    context.res.end();
    return { props: {} };
  }
  context.res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
  return {
    props: {
      initialVenues: requested,
      defaultVenues,
      hadUnknownParam,
      isCustomComparison: requested.length > 0,
    },
  };
}
