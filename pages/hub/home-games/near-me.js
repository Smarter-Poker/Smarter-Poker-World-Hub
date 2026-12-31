import useOriginPicker from '../../../src/components/poker-near-me/useOriginPicker';
import { manualOnly, manualArea } from '../../../src/lib/poker-near-me/manualOrigin.mjs';
import { discoverPages, coarsePoint } from '../../../src/lib/home-games/savedSearchMatch.mjs';
import { readReturnedRequest } from '../../../src/lib/home-games/localInterest.mjs';
import LookingForGame from '../../../src/components/home-games/LookingForGame';
// ═══════════════════════════════════════════════════════════════════════
//  HOME GAMES NEAR ME
// ═══════════════════════════════════════════════════════════════════════
//
//  Phase 21 — dedicated discovery surface for home games. SEPARATE from
//  Poker Near Me (which surfaces venues, charities, tour events, AND
//  home groups as a side union). This page is home-games only.
//
//  Flow
//  ────
//    1. On mount, request browser geolocation.
//    2. On allow: fetch /api/public/home-games/discover with
//       lat/lng/radius_miles. The API:
//         • Filters to public + active groups
//         • Applies the Phase 18 45-day inactivity auto-hide
//         • Haversine-filters by radius + sorts by distance ascending
//         • Jitters returned lat/lng ~0.3mi for host-privacy
//    3. Render cards sorted by distance, each linking to the group's
//       public page (/home-games/{slug} or fallback via club_code).
//    4. On deny: fall back to a manual state/city search. Still works
//       (radius filter is skipped when GPS not available).
//
//  Privacy model
//  ─────────────
//    - Only is_active=true AND is_private=false groups come back.
//    - Private groups are invisible to non-members.
//    - General area only. Players contact the host directly for the address.
// ═══════════════════════════════════════════════════════════════════════

import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey';
import Head from 'next/head';
import SEOHead from '../../../src/components/seo/SEOHead';
import HomeGameSeoFooterKit from '../../../src/components/home-games/HomeGameSeoFooterKit';
import Link from 'next/link';
import { handleCommanderLinkClick } from '../../../src/lib/commander/openClubCommander';
import PokerNearMeFamilyNav from '../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import PokerNearMeConsole, {
  PokerNearMePanelShell,
  PokerNearMeConsoleIcon,
} from '../../../src/components/poker-near-me/PokerNearMeConsole';
import homeGameStyles from '../../../src/components/poker-near-me/PokerNearMeHomeGameConsole.module.css';
import { useEffect, useState, useCallback, useRef } from 'react';
// The flat lucide set this page used to draw its chrome with is gone: every
// pictogram now comes from the painted Poker Near Me control kit, and anything
// the kit does not paint is printed as a text label instead.
import { hubCollectionSchema } from '../../../src/lib/seo/hubPageSchema';
import { createClient } from '@supabase/supabase-js';
import { listingFields, useNightDirectory, NightBadges } from '../../../src/components/home-games/NightDirectory';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import { getAccessToken } from '../../../src/lib/authUtils';
import { safeImageUrl } from '../../../src/lib/security/imageHosts.js';
import {
  US_STATES_BY_CODE,
  stateCodeToName,
  buildGeoUrl,
  isGroupPubliclyVisible,
} from '../../../src/lib/home-games/locationUtils';
import {
  fetchAllHomeGameDirectoryRows,
  fetchHomeGameGroupsInChunks,
} from '../../../src/lib/home-games/geoDirectoryServer.mjs';

// AEO phase 3 (2026-09-17): this page had copy and no structured data.
const NEAR_ME_SCHEMA = hubCollectionSchema({
  path: '/hub/home-games/near-me',
  name: 'Poker Home Games Near Me | Smarter.Poker',
  description:
    'Private Poker Home Games Near You: Cash Games And Tournaments Hosted By Players In Your Area, With The Stakes And Schedule Each Host Publishes.',
  trail: [['Hub', '/hub'], ['Home Games', '/hub/home-games'], ['Near Me', '/hub/home-games/near-me']],
});

import { savedDiscovery, homeGameRadius } from '../../../src/lib/poker-near-me/localDiscovery.mjs';

const RADIUS_OPTIONS = [
  { value: 10,  label: '10 MI' },
  { value: 25,  label: '25 MI' },
  { value: 50,  label: '50 MI' },
  { value: 100, label: '100 MI' },
  { value: 150, label: '150 MI' },
  { value: 250, label: '250 MI' },
];

// US state abbreviations for the manual-fallback select
const US_STATES = [
  'AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA',
  'KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ',
  'NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT',
  'VA','WA','WV','WI','WY','DC',
];

function formatStakes(minBuyin, maxBuyin, stakes) {
  if (stakes) return stakes;
  if (minBuyin != null && maxBuyin != null) return `$${minBuyin}-$${maxBuyin}`;
  if (minBuyin != null) return `$${minBuyin}+`;
  return 'Stakes TBD';
}

// Date/time from the API are raw DB values — `commander_home_games.scheduled_date`
// is a `date` and `start_time`/`typical_time` are `time` — so they render as
// '2026-08-12' and '19:00:00' unless formatted. Same helpers as the public
// group page (pages/hub/home-games/[slug].js). The date is parsed with an
// explicit T00:00:00 so it is local midnight, not UTC midnight shifted back a
// day for western timezones.
function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(String(dateStr) + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatTime(t) {
  if (!t) return '';
  const [h, m] = String(t).split(':').map(Number);
  if (!Number.isFinite(h)) return String(t);
  const date = new Date();
  date.setHours(h || 0, m || 0, 0, 0);
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

// Every home-games page lives under /hub/home-games — there is no top-level
// /home-games route and no rewrite for one, so a bare `/home-games/...` href
// is a guaranteed 404.
//
// The canonical destination is the group's social-page slug. Club/invite codes
// are NOT valid segments of /hub/home-games/in/[state] (that route parses its
// segment as a state slug and 404s on anything else), so a group without a
// slug falls back to the state listing it appears on, then to this page.
function groupHref(g) {
  if (g.slug) return `/hub/home-games/${g.slug}`;
  if (g.state) return `/hub/home-games/in/${String(g.state).toLowerCase()}`;
  return '/hub/home-games/near-me';
}

// A FEED PAGE SHOWS ITS FEED (2026-09-22). This page is driven by the
// visitor's location, so the server cannot know which games are near them,
// and a crawler measured 93 words here: a heading and a search form. What the
// server can know is where public home games exist at all. It lists those
// cities, each linking to its /hub/home-games/in/[state]/[city] page, using
// the same visibility rule as that directory (public page, active non-private
// group, not auto-hidden). Only a city, a state and a count leave the server:
// no group names, hosts, ids, addresses or coordinates.
export async function getServerSideProps({ res }) {
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  const empty = { props: { publicCities: [] } };
  const failEmpty = () => {
    res.setHeader('Cache-Control', 'no-store');
    return empty;
  };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = serviceRoleKeyOrNull('page:hub/home-games/near-me');
  if (!url || !key) return failEmpty();
  try {
    const supabase = createClient(url, key);
    const pageResult = await fetchAllHomeGameDirectoryRows((from, to) => supabase
      .from('social_pages')
      .select('id, location_state, location_city, linked_entity_id')
      .eq('page_type', 'home_game')
      .eq('is_public', true)
      .not('location_state', 'is', null)
      .not('location_city', 'is', null)
      .order('id', { ascending: true })
      .range(from, to));
    if (pageResult.error || !pageResult.complete) return failEmpty();
    const groupIds = pageResult.rows.map((p) => p.linked_entity_id).filter(Boolean);
    const groupResult = await fetchHomeGameGroupsInChunks(groupIds, (ids) => supabase
      .from('commander_home_groups')
      .select('id, is_active, is_private, last_activity_at, created_at, visibility_override_until')
      .in('id', ids));
    if (groupResult.error || !groupResult.complete) return failEmpty();
    const groupMap = Object.fromEntries(groupResult.rows.map((g) => [String(g.id), g]));

    const byCity = new Map();
    for (const p of pageResult.rows) {
      const code = String(p.location_state || '').toUpperCase();
      const city = String(p.location_city || '').trim();
      if (!US_STATES_BY_CODE[code] || !city) continue;
      if (!isGroupPubliclyVisible(groupMap[String(p.linked_entity_id)])) continue;
      const href = buildGeoUrl(code, city);
      if (!href || href.split('/').length < 6) continue;
      const rec = byCity.get(href) || { href, city, stateName: stateCodeToName(code), count: 0 };
      rec.count += 1;
      byCity.set(href, rec);
    }
    const publicCities = Array.from(byCity.values())
      .sort((a, b) => a.stateName.localeCompare(b.stateName) || a.city.localeCompare(b.city));
    return { props: { publicCities } };
  } catch (e) {
    console.warn('[home-games/near-me] city directory unavailable:', e?.message || e);
    return failEmpty();
  }
}

export default function HomeGamesNearMePage({ publicCities = [] }) {
  const [status, setStatus]   = useState('idle');   // idle | locating | searching | ready | error | denied
  const [error, setError]     = useState(null);
  const [coords, setCoords]   = useState(null);     // { lat, lng }
  const [areaLabel, setAreaLabel] = useState('');   // 'Austin, TX' when a saved area named its city
  const [groups, setGroups]   = useState([]);
  const { user } = useAvatar();
  const night = useNightDirectory(groups, user?.id);
  const [radius, setRadius]   = useState(50);

  // Which search the results on screen belong to. Geolocation used to be a
  // one-way door: once `coords` was set the manual form unmounted forever and
  // there was no way to browse another city (the single most common secondary
  // intent on a nationwide directory). `mode` decouples "we know where you are"
  // from "you are currently browsing near yourself".
  const [mode, setMode] = useState('nearby'); // 'nearby' | 'manual'
  // User explicitly opened the "search another city" panel while a GPS fix is held.
  const [manualOpen, setManualOpen] = useState(false);

  // Manual search — the fallback when geolocation is denied, and the explicit
  // "search another city" path when it was granted.
  const [manualState, setManualState] = useState('');
  const [manualCity,  setManualCity]  = useState('');

  // Last search that was actually issued — lets the error card retry the
  // user's own query instead of re-prompting for geolocation.
  const lastSearchRef = useRef(null);
  // Monotonic request id + abort handle so stale requests never overwrite newer
  // results or leak after unmount.
  const searchSeqRef = useRef(0);
  const searchAbortRef = useRef(null);

  const search = useCallback(async (args) => {
    const { lat, lng, state, city, radiusMiles } = args || {};
    lastSearchRef.current = args || {};
    const seq = ++searchSeqRef.current;
    if (searchAbortRef.current) {
      try { searchAbortRef.current.abort(); } catch { /* ignore */ }
    }
    const ac = new AbortController();
    searchAbortRef.current = ac;
    setStatus('searching');
    setError(null);
    try {
      const params = new URLSearchParams();
      // Every caller's point is rounded here, so none can send a precise fix.
      const point = coarsePoint({ lat, lng });
      if (point) {
        params.set('lat', String(point.lat));
        params.set('lng', String(point.lng));
        params.set('radius_miles', String(radiusMiles || 50));
      }
      if (state) params.set('state', state);
      if (city)  params.set('city', city);
      params.set('limit', '50');

      const token = await Promise.resolve(getAccessToken()).catch(() => null);
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      const found = await discoverPages(async offset => {
      params.set('offset', String(offset));
      const res = await fetch(`/api/public/home-games/discover?${params.toString()}`, {
        signal: ac.signal,
        headers,
      });
      // A 5xx answers with an HTML error page, and parsing that as JSON threw a
      // SyntaxError whose raw text ("Unexpected token '<'") was rendered to the
      // person as the failure message.
      //
      // Only the HTML case is swallowed. Guarding on !res.ok alone also threw
      // away the 400 this endpoint sends for a search that is too long, which is
      // the one failure the person can actually act on, and replaced it with
      // "please try again" for a condition retrying never fixes.
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) throw new Error('Home Games Could Not Be Loaded Right Now. Please Try Again.');
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Discover Failed');
      return json;
      });
      if (seq !== searchSeqRef.current) return; // superseded by a newer search
      setGroups(found.map(row => ({ ...row, ...listingFields(row),
        default_game_type: row.next_game_type || row.default_game_type, default_stakes: row.next_game_stakes || row.default_stakes })));
      setStatus('ready');
    } catch (e) {
      if (e?.name === 'AbortError' || seq !== searchSeqRef.current) return;
      setError(e.message || String(e));
      setStatus('error');
    }
  }, []);

  const origin = useOriginPicker(coords, ({lat,lng,radius:chosen}) => {
    setRadius(chosen);
    setCoords({lat,lng});
    setAreaLabel('');
    setMode('nearby');
    search({lat,lng,radiusMiles:chosen});
  }, radius);
  const requestGeolocation = useCallback(() => {
    if (manualOnly()) return origin.open();
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('denied');
      setError('Your Browser Does Not Support Location. Use Manual Search Below.');
      return;
    }
    setStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        // Round before any state, discovery or storage, as /hub/home-games does.
        const point = coarsePoint({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        if (!point) {
          setStatus('denied');
          setError('Could Not Get Your Location.');
          return;
        }
        const { lat, lng } = point;
        setCoords(point);
        setAreaLabel('');
        setMode('nearby');
        try {
          localStorage.setItem('sp-user-gps', JSON.stringify({ lat, lng, time: Date.now() }));
        } catch { /* ignore storage errors */ }
        search({ lat, lng, radiusMiles: radius });
      },
      (err) => {
        setStatus('denied');
        if (err.code === err.PERMISSION_DENIED) {
          setError('Location Access Denied. You Can Still Search By State/City Below.');
        } else {
          setError(err.message || 'Could Not Get Your Location.');
        }
      },
      { timeout: 10000, enableHighAccuracy: false, maximumAge: 5 * 60 * 1000 }
    );
  }, [search, radius, origin.open]);

  // Retry the last query the user actually ran. Falls back to re-requesting
  // geolocation only when no search has been issued yet — a manual searcher
  // who already declined the permission prompt should never be re-prompted.
  const retryLastSearch = useCallback(() => {
    if (lastSearchRef.current) {
      search(lastSearchRef.current);
      return;
    }
    requestGeolocation();
  }, [search, requestGeolocation]);

  // Restore a recently saved location silently without popping an unsolicited
  // browser geolocation prompt on page load. Visitors without a cached fix can
  // tap "Use My Location" or search directly by state and city.
  useEffect(() => {
    try {
      const storedArea = manualOnly() && manualArea();
      const initialRadius = storedArea?.radius || homeGameRadius(new URLSearchParams(window.location.search).get('radius'), savedDiscovery());
      setRadius(initialRadius);
      // Back from sign in with a game request: run the city search it was for.
      const returned = readReturnedRequest(window.location.search);
      if (returned?.state) {
        setMode('manual');
        setManualState(returned.state);
        setManualCity(returned.city);
        search({ state: returned.state, city: returned.city || undefined });
      }
      const saved = returned?.state ? null : storedArea ? JSON.stringify(storedArea) : !manualOnly() && typeof localStorage !== 'undefined' ? localStorage.getItem('sp-user-gps') : null;
      if (saved) {
        const parsed = JSON.parse(saved);
        if (
          Number.isFinite(parsed?.lat)
          && Number.isFinite(parsed?.lng)
          && Math.abs(parsed.lat) <= 90
          && Math.abs(parsed.lng) <= 180
          && parsed.time
          && (Date.now() - parsed.time) >= 0
          && (storedArea || (Date.now() - parsed.time) < 86400000)
        ) {
          // Another page may have stored a precise fix under this key.
          const point = coarsePoint(parsed);
          setCoords(point);
          setAreaLabel(typeof parsed.label === 'string' ? parsed.label : '');
          setMode('nearby');
          search({ ...point, radiusMiles: initialRadius });
        }
      }
    } catch { /* ignore */ }
    return () => {
      if (searchAbortRef.current) {
        try { searchAbortRef.current.abort(); } catch { /* ignore */ }
      }
    };
  }, []);

  function chooseRadius(miles) {
    if (!coords || mode !== 'nearby') return;
    origin.rememberRadius(miles);
    setRadius(miles);
    search({ lat: coords.lat, lng: coords.lng, radiusMiles: miles });
  }

  const radiusOptions = RADIUS_OPTIONS.some(opt => opt.value === radius)
    ? RADIUS_OPTIONS
    : [...RADIUS_OPTIONS, { value: radius, label: `${radius} MI` }].sort((a, b) => a.value - b.value);

  function handleManualSearch(e) {
    e.preventDefault();
    // Switch the whole surface into manual mode so the header copy, the radius
    // pills and the empty state all describe the query the user actually ran.
    setMode('manual');
    search({
      ...(origin.manual && coords ? {lat:coords.lat,lng:coords.lng,radiusMiles:radius} : {}),
      state: manualState || undefined,
      city:  manualCity || undefined,
    });
  }

  // Back to "near me" without re-prompting for permission — we already hold
  // the fix in `coords`.
  function handleUseMyLocation() {
    if (!coords) {
      requestGeolocation();
      return;
    }
    setMode('nearby');
    search({ lat: coords.lat, lng: coords.lng, radiusMiles: radius });
  }

  // The manual form is always reachable: as the fallback when we have no fix,
  // and on demand (via "Search another city") when we do.
  const showManualForm = (!coords && status !== 'locating') || mode === 'manual' || manualOpen;
  const isNearbyMode = mode === 'nearby' && !!coords;

  const isLoading = status === 'locating' || status === 'searching';
  const requestCard = isNearbyMode
    ? <LookingForGame area={areaLabel} />
    : <LookingForGame city={lastSearchRef.current?.city} state={lastSearchRef.current?.state} />;

  return (
    <div className={homeGameStyles.page}>
      {/* audit M-5: this was the ONLY home-games surface using a raw next/head
          instead of SEOHead, so it emitted no <link rel="canonical">, no
          Open Graph and no Twitter tags — despite being the page every other
          home-games BreadcrumbList nominates as the "Home Games" node. */}
      <SEOHead
        title="Home Games Near Me"
        description="Find Local Poker Home Games Near You On Smarter.Poker: Public Cash Games And Tournaments By State And City With Host Schedules. Free To Browse And Host."
        canonical="/hub/home-games/near-me"
        ogImage="https://smarter.poker/api/og/tool-card?tool=pnm&title=Poker%20Home%20Games%20Near%20Me&statLabel=NEAR%20ME&statValue=HOME%20GAMES"
        jsonLd={NEAR_ME_SCHEMA}
      />
      {origin.picker}
      <Head>
        <link
          rel="alternate"
          type="application/rss+xml"
          title="Poker Home Games Near Me RSS - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
        <link
          rel="alternate"
          type="application/feed+json"
          title="Poker Home Games Near Me JSON Feed - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.json"
        />
      </Head>

      <PokerNearMeFamilyNav className="pnm-family-nav--standalone" />

      {/* Top bar */}
      <div className={`pnm-location-topbar ${homeGameStyles.topbar}`}>
        <div className={homeGameStyles.topbarInner}>
          <Link href="/hub/home-games/in" className={`${homeGameStyles.paintedAction} ${homeGameStyles.topbarAction}`}>
            <PokerNearMeConsoleIcon name="back" />
            <span>Home Games</span>
          </Link>
          <Link
            href="https://commander.smarter.poker/commander/register?tier=home_game&from=poker_near_me&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate"
            onClick={(e) => handleCommanderLinkClick(e, '/commander/register?tier=home_game&from=poker_near_me&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate')}
            className={`${homeGameStyles.paintedAction} ${homeGameStyles.paintedActionPrimary} ${homeGameStyles.topbarAction}`}
          >
            Host A Game
          </Link>
        </div>
      </div>

      <main className={homeGameStyles.main} data-pnm-secondary-foundation="interaction-v1">
        {/* Header. This is a public Poker Near Me route, so its chassis is the
            painted Poker Near Me console, not the Club Commander panel system
            it used to borrow. The crest, rails and closing cap are master art;
            the heading and the copy below are the only live DOM here. */}
        <PokerNearMeConsole
          crest="locator"
          eyebrow="Poker Near Me"
          title="Home Games Near Me"
          titleAs="h1"
          titleId="home-games-near-me-title"
          pill="Near Me"
          pillInk="blue"
          foot="foot"
        >
          <p className="pnc-copy">
            Find Local Home Games And Tournaments Hosted By Players In Your Area.
          </p>
        </PokerNearMeConsole>

        <nav
          aria-label="Top Poker Home Game States And Tools"
          data-testid="near-me-top-states-bar"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '12px 0', padding: '10px 12px', background: 'rgba(10, 22, 40, 0.85)', border: '1px solid rgba(56, 189, 248, 0.25)' }}
        >
          <span style={{ fontSize: 11.5, fontWeight: 800, color: '#94a3b8', alignSelf: 'center', marginRight: 4 }}>Top States:</span>
          {[
            ['TX', 'tx'], ['CA', 'ca'], ['FL', 'fl'], ['NV', 'nv'], ['NY', 'ny'],
            ['IL', 'il'], ['PA', 'pa'], ['OH', 'oh'], ['GA', 'ga'], ['NC', 'nc'],
          ].map(([label, code]) => (
            <Link key={code} href={`/hub/home-games/in/${code}`} style={{ fontSize: 12, fontWeight: 700, color: '#7dd3fc', padding: '4px 8px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.3)', textDecoration: 'none' }}>
              {label}
            </Link>
          ))}
          <Link href="/club-commander/bar-poker-league-software" style={{ fontSize: 12, fontWeight: 700, color: '#e2e8f0', padding: '4px 8px', background: '#06101f', border: '1px solid rgba(148,184,224,0.3)', textDecoration: 'none' }}>
            Bar Leagues
          </Link>
          <Link href="/tools/home-game-director" style={{ fontSize: 12, fontWeight: 700, color: '#e2e8f0', padding: '4px 8px', background: '#06101f', border: '1px solid rgba(148,184,224,0.3)', textDecoration: 'none' }}>
            Free Blind Clock
          </Link>
        </nav>

        {/* Radius selector (only while browsing near the user's own position) */}
        {isNearbyMode && (
          <PokerNearMePanelShell bodyClassName={homeGameStyles.panelBody}>
            <div className={homeGameStyles.radiusControls}>
              <div className={homeGameStyles.sectionLabel}>
                <PokerNearMeConsoleIcon name="location" />
                <span className="pnc-label">Within</span>
              </div>
              <div className={homeGameStyles.radiusOptions} role="group" aria-label="Search Radius">
                {radiusOptions.filter(opt => !origin.manual || opt.value <= 150).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => chooseRadius(opt.value)}
                    disabled={status === 'locating'}
                    aria-pressed={radius === opt.value}
                    className={`${homeGameStyles.paintedAction} ${homeGameStyles.radiusAction} ${
                      radius === opt.value ? homeGameStyles.paintedActionPrimary : ''
                    }`.trim()}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setManualOpen(true)}
                className={`${homeGameStyles.paintedAction} ${homeGameStyles.cityAction}`}
              >
                Search Another City
              </button>
            </div>
          </PokerNearMePanelShell>
        )}

        {/* Manual search — the fallback when we have no GPS fix, and an
            always-available escape hatch once we do. Granting location used to
            unmount this form permanently, leaving no way to browse another
            city (for a trip, say) short of a full page reload. */}
        {showManualForm && (
          <PokerNearMePanelShell bodyClassName={homeGameStyles.panelBody}>
            {coords ? (
              <div className={homeGameStyles.manualHeader}>
                <p className="pnc-label">Search Another City</p>
                <button
                  type="button"
                  onClick={() => { setManualOpen(false); handleUseMyLocation(); }}
                  disabled={isLoading}
                  className={`${homeGameStyles.paintedAction} ${homeGameStyles.locationAction}`}
                >
                  <PokerNearMeConsoleIcon name="location" />
                  Back To Near Me
                </button>
              </div>
            ) : (
              <div className={homeGameStyles.manualHeader}>
                <p className="pnc-label">Find By Location Or City</p>
                <button
                  type="button"
                  onClick={requestGeolocation}
                  disabled={isLoading}
                  className={`${homeGameStyles.paintedAction} ${homeGameStyles.locationAction}`}
                >
                  <PokerNearMeConsoleIcon name="location" />
                  {origin.manual ? 'Enter ZIP Or Drop A Pin' : 'Use My Location'}
                </button>
              </div>
            )}
            {status === 'denied' && (
              <div className={homeGameStyles.noticeRow}>
                <PokerNearMeConsoleIcon name="location" />
                <p className="pnc-copy pnc-ink--gold" role="status">{error || 'Search By State Or City Instead.'}</p>
              </div>
            )}
            <form onSubmit={handleManualSearch} className={homeGameStyles.manualForm}>
              <label className={homeGameStyles.fieldGroup}>
                <span className={homeGameStyles.fieldLabel}>State</span>
                <span className={homeGameStyles.fieldWell}>
                  <select
                    aria-label="Search Home Games By State"
                    value={manualState}
                    onChange={(e) => setManualState(e.target.value)}
                    className={homeGameStyles.fieldControl}
                  >
                    <option value="">Any State</option>
                    {US_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </span>
              </label>
              <label className={homeGameStyles.fieldGroup}>
                <span className={homeGameStyles.fieldLabel}>City</span>
                <span className={homeGameStyles.fieldWell}>
                  <input
                    aria-label="Search Home Games By City"
                    type="text"
                    value={manualCity}
                    onChange={(e) => setManualCity(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    onKeyDown={(e) => { if (e.key === 'Escape' && (manualCity)) { e.preventDefault(); e.stopPropagation(); setManualCity(''); } }}
                    placeholder="City (Optional)"
                    className={homeGameStyles.fieldControl}
                  />
                </span>
              </label>
              <button
                type="submit"
                disabled={!manualState && !manualCity}
                className={`${homeGameStyles.paintedAction} ${homeGameStyles.paintedActionPrimary} ${homeGameStyles.searchAction}`}
              >
                <PokerNearMeConsoleIcon name="search" />
                Search
              </button>
            </form>
          </PokerNearMePanelShell>
        )}

        {/* Error banner (non-denied) */}
        {status === 'error' && (
          <PokerNearMePanelShell role="alert" bodyClassName={homeGameStyles.panelBody}>
            <div className={homeGameStyles.stateRow}>
              <PokerNearMeConsoleIcon name="info" />
              <div className={homeGameStyles.stateCopy}>
                <p className="pnc-label pnc-ink--red">Search Failed</p>
                <p className="pnc-copy">{error}</p>
              </div>
              <button
                type="button"
                onClick={retryLastSearch}
                className={`${homeGameStyles.paintedAction} ${homeGameStyles.retryAction}`}
              >
                Retry
              </button>
            </div>
          </PokerNearMePanelShell>
        )}

        {/* Loading state */}
        {isLoading && (
          <PokerNearMePanelShell aria-busy="true" bodyClassName={homeGameStyles.panelBody}>
            <div className={homeGameStyles.centeredState}>
              <PokerNearMeConsoleIcon name="location" />
              <p className="pnc-copy pnc-copy--center" role="status" aria-live="polite">
                {status === 'locating' ? 'Finding Your Location…' : 'Searching Nearby Home Games…'}
              </p>
            </div>
          </PokerNearMePanelShell>
        )}

        {/* Results */}
        {status === 'ready' && groups.length === 0 && (
          <PokerNearMePanelShell bodyClassName={homeGameStyles.panelBody}>
            <div className={homeGameStyles.centeredState}>
              <PokerNearMeConsoleIcon name="home" />
              <h2 className="pnc-label">No Home Games Found Nearby</h2>
              <p className="pnc-copy pnc-copy--center">
                {isNearbyMode ? 'Try Expanding Your Radius, Or Start A Game Yourself.' : 'Try A Different State Or City.'}
              </p>
              <Link
                href="https://commander.smarter.poker/commander/register?tier=home_game&from=poker_near_me&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate"
                onClick={(e) => handleCommanderLinkClick(e, '/commander/register?tier=home_game&from=poker_near_me&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate')}
                className={`${homeGameStyles.paintedAction} ${homeGameStyles.paintedActionPrimary} ${homeGameStyles.emptyAction}`}
              >
                Host A Home Game
              </Link>
            </div>
            {requestCard}
          </PokerNearMePanelShell>
        )}

        {status === 'ready' && groups.length > 0 && (
          <div className="space-y-3">
            <p className="pnc-label">
              {night.matches.length} {night.matches.length === 1 ? 'Game' : 'Games'} Found
              {isNearbyMode
                ? ` Within ${radius} Miles`
                : (manualCity || manualState
                  ? ` In ${[manualCity, manualState].filter(Boolean).join(', ')}`
                  : '')}
            </p>

            {night.controls}
            {night.matches.length === 0 && !night.loading && !night.failed && (
              <PokerNearMePanelShell bodyClassName={homeGameStyles.panelBody}>
                <div className={homeGameStyles.centeredState}>
                  <h2 className="pnc-label">No Games Match Your Filters</h2>
                  <p className="pnc-copy pnc-copy--center">
                    {groups.length} {groups.length === 1 ? 'Game Is' : 'Games Are'} Hidden By Your Game Night Filters.
                  </p>
                  <button type="button" onClick={night.reset} className={`${homeGameStyles.paintedAction} ${homeGameStyles.paintedActionPrimary} ${homeGameStyles.recoveryAction}`}>
                    Clear Game Night Filters
                  </button>
                </div>
                {requestCard}
              </PokerNearMePanelShell>
            )}
            <div className="grid sm:grid-cols-2 gap-4">
              {night.matches.map(game => {
                const g = game.row;
                const maxSeats = Number(g.next_game_max_players || g.max_players || 0);
                const seatsLeft = g.next_game_seats_left != null ? Number(g.next_game_seats_left) : null;
                const rsvpTaken = g.next_game_rsvp_yes != null
                  ? Number(g.next_game_rsvp_yes)
                  : (maxSeats && seatsLeft != null ? Math.max(0, maxSeats - seatsLeft) : null);

                return (
                  <PokerNearMePanelShell key={g.id} className="block">
                    <div style={{ paddingBottom: '3cqw' }}>
                      <Link href={groupHref(g)} className="block" style={{ textDecoration: 'none', color: 'inherit' }}>
                        <div className="flex items-start gap-3">
                          {safeImageUrl(g.avatar_url) ? (
                            <img
                              src={safeImageUrl(g.avatar_url)}
                              alt=""
                              width={44}
                              height={44}
                              loading="lazy"
                              decoding="async"
                              style={{ width: 44, height: 44, flex: '0 0 44px', objectFit: 'cover' }}
                            />
                          ) : (
                            <PokerNearMeConsoleIcon name="home" />
                          )}

                          <div className="flex-1 min-w-0">
                            <h3 className="pnc-data-row__value" style={{ textAlign: 'left' }}>{g.name}</h3>
                            <p className="pnc-copy">
                              {g.city}{g.state ? `, ${g.state}` : ''}
                              {g.distance_miles != null ? ` · ${g.distance_miles} Mi` : ''}
                            </p>
                          </div>
                        </div>

                        {g.description && (
                          <p className="pnc-copy line-clamp-2" style={{ marginTop: '2cqw' }}>{g.description}</p>
                        )}

                        {(g.default_game_type || g.default_stakes) && (
                          <div className="pnc-data-row">
                            <span className="pnc-data-row__label">Stakes</span>
                            <span className="pnc-data-row__value">
                              {g.default_game_type ? g.default_game_type.toUpperCase() : ''}
                              {g.default_game_type && g.default_stakes ? ' · ' : ''}
                              {formatStakes(g.typical_buyin_min, g.typical_buyin_max, g.default_stakes)}
                            </span>
                          </div>
                        )}
                        {g.typical_day && (
                          <div className="pnc-data-row">
                            <span className="pnc-data-row__label">Schedule</span>
                            <span className="pnc-data-row__value">{g.typical_day}{g.typical_time ? ` · ${formatTime(g.typical_time)}` : ''}</span>
                          </div>
                        )}
                        <div className="pnc-data-row">
                          <span className="pnc-data-row__label">Members</span>
                          <span className="pnc-data-row__value">{g.member_count} {g.member_count === 1 ? 'Member' : 'Members'}</span>
                        </div>

                        {g.next_game_date && (
                          <div className="pnc-data-row">
                            <span className="pnc-data-row__label">Next Game</span>
                            <span className="pnc-data-row__value">
                              {formatDate(g.next_game_date)}{g.next_game_time ? ` · ${formatTime(g.next_game_time)}` : ''}
                              {g.next_game_rsvp_closed ? ' · Seat Requests Closed' : rsvpTaken != null ? ` · ${rsvpTaken}/${maxSeats} Seats` : ''}
                            </span>
                          </div>
                        )}
                      </Link>
                      <NightBadges game={game} compact onCamera={url => window.location.assign(url)} />

                      <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                        <span
                          style={{
                            padding: '3px 8px',
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 700,
                            background: 'rgba(56, 189, 248, 0.14)',
                            border: '1px solid rgba(56, 189, 248, 0.35)',
                            color: '#38BDF8',
                          }}
                        >
                          General Location · Contact The Host Directly For The Address
                        </span>
                        <Link
                          href={`/hub/commander/home-games/${encodeURIComponent(String(g.id))}`}
                          style={{
                            padding: '4px 10px',
                            borderRadius: 8,
                            background: '#1877F2',
                            color: '#FFFFFF',
                            fontSize: 12,
                            fontWeight: 700,
                            textDecoration: 'none',
                          }}
                        >
                          RSVP In Commander
                        </Link>
                        {/* The calendar file reads the group's next game itself. No dated game, no button. */}
                        {g.next_game_date && <a
                          href={`/api/social/calendar-ics?type=home_game&id=${encodeURIComponent(String(g.id))}`}
                          style={{
                            padding: '4px 10px',
                            borderRadius: 8,
                            border: '1px solid #334155',
                            background: '#0F172A',
                            color: '#E2E8F0',
                            fontSize: 12,
                            fontWeight: 700,
                            textDecoration: 'none',
                          }}
                        >
                          Add To Calendar (.ICS)
                        </a>}
                      </div>
                    </div>
                  </PokerNearMePanelShell>
                );
              })}
            </div>
          </div>
        )}
        {/* Where public home games exist today. Server rendered (see
            getServerSideProps): each link is a real city directory page. */}
        {publicCities.length > 0 && (
          <PokerNearMePanelShell as="section" aria-labelledby="home-games-by-city">
            <div style={{ paddingBottom: '3cqw' }}>
              <h2 id="home-games-by-city" className="pnc-label">Browse Home Games By City</h2>
              <ul className="grid sm:grid-cols-2 gap-2" style={{ marginTop: '2cqw' }}>
                {publicCities.map((c) => (
                  <li key={c.href}>
                    <Link href={c.href} className="pnc-copy flex items-center gap-2" style={{ minHeight: 44 }}>
                      <PokerNearMeConsoleIcon name="location" />
                      <span>Poker Home Games In {c.city}, {c.stateName}</span>
                      <span className="pnc-ink--muted">({c.count} {c.count === 1 ? 'Game' : 'Games'})</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href="/hub/home-games/in" className="pnc-label inline-flex items-center" style={{ marginTop: '3cqw', minHeight: 44 }}>
                All States
              </Link>
            </div>
          </PokerNearMePanelShell>
        )}
        <div style={{ maxWidth: 980, margin: '24px auto 0', padding: '0 12px 40px' }}>
          <HomeGameSeoFooterKit
            canonicalPath="/hub/home-games/near-me"
            title="Poker Home Games Near Me"
            slug="near-me"
            summary="Discover Active Poker Home Games Near You On Smarter.Poker Free For Hosts And Players. Smarter.Poker Takes No Rake. Hosts And Recurring Leagues Can Upgrade To Club Commander Home Game Software ($49 A Month After A $1 First Month) For Smart TV Blind Clocks, Seat Waitlists, And Season Standings."
          />
        </div>
      </main>
    </div>
  );
}
