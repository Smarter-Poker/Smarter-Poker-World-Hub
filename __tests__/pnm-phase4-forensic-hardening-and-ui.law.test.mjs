/**
 * Poker Near Me — Phase 4 Forensic Hardening & UI Regression Law Suite
 *
 * Every test in this suite locks down a root-cause bug discovered during the
 * Phase 4 forensic swarm audit so it can NEVER regress again. Each test documents
 * WHY the original implementation broke and asserts the permanent behavioral
 * and/or structural contract.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  computeTournamentValueBadges,
  getItineraryEventKey,
} from '../src/lib/poker-near-me/tournamentValue.mjs';
import { buildVenueIntegrityStateRows } from '../src/lib/poker-near-me/venueIntegrityState.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 4 Law 1: Daily Tournaments Subscribe Calendar link & /api/poker/calendar-feed support bounded state/day feeds', () => {
  // ROOT CAUSE: pages/hub/daily-tournaments.js linked to /api/poker/calendar-feed?state=NV (or no params),
  // while calendar-feed.js only accepted venue_id/venue_ids/series_ids and returned HTTP 400.
  const apiSrc = read('pages/api/poker/calendar-feed.js');
  const pageSrc = read('pages/hub/daily-tournaments.js');

  assert.match(apiSrc, /rawState/, 'calendar-feed.js must parse state parameter');
  assert.match(apiSrc, /rawDay/, 'calendar-feed.js must parse day parameter');
  assert.match(apiSrc, /hasStateOrDayMode/, 'calendar-feed.js must support bounded state/day mode');
  assert.match(apiSrc, /\/\^\[A-Z\]\{2\}\$\//, 'calendar-feed.js must strictly validate 2-letter US state codes');
  assert.match(apiSrc, /is_suppressed\.is\.null,is_suppressed\.eq\.false/, 'calendar-feed.js state mode must restrict to active, unsuppressed canonical venues');
  assert.match(pageSrc, /calendar-feed\?\$\{selectedState \? `state=/, 'daily-tournaments.js must always pass valid day/state query to calendar-feed');
});

test('Phase 4 Law 2: URL filter sync uses state-gated urlHydrated (not ref) and preserves unknown query params', () => {
  // ROOT CAUSE: Setting urlHydratedRef.current = true in Effect 1 let Effect 2 fire in the SAME React commit
  // while filter state was still at defaults, wiping shared query params (?state=NV&game=PLO) and utm_* params.
  for (const rel of [
    'pages/hub/daily-tournaments.js',
    'pages/hub/events-calendar.js',
    'pages/hub/home-games.js',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /urlHydratedRef/, `${rel} must not use mutable ref for URL hydration gating`);
    assert.match(src, /const \[urlHydrated, setUrlHydrated\] = useState\(false\)/, `${rel} must gate URL sync on React state`);
    assert.match(src, /OWNED_KEYS/, `${rel} must compare only owned keys and preserve unrelated query params`);
  }
});

test('Phase 4 Law 3: Numeric-prefix venue slugs (e.g. 101-casino, 52-social) never collide with numeric IDs', () => {
  // ROOT CAUSE: parseInt('101-casino', 10) returned 101, routing slug lookups into numeric venue ID 101
  // and skipping Supabase slug lookup + is_suppressed guards.
  const src = read('pages/api/poker/venues.js');
  assert.match(src, /const isPureNumericId = \/\^\\d\{1,12\}\$\/\.test\(trimmedId\)/, 'venues.js must guard numeric ID branch with strict full-string digit regex');
  assert.match(src, /\.in\('slug', cleanSlugTokens\)/, 'venues.js slug branch must query live Supabase poker_venues by slug before snapshot fallback');
  assert.match(src, /!v\.is_suppressed && v\.is_active !== false/, 'venues.js snapshot slug fallback must exclude suppressed/inactive venues');
});

test('Phase 4 Law 4: Public home-game endpoints enforce club parity, private-group gates, no-store, and event coordinate jitter', () => {
  // ROOT CAUSE:
  // 1) request-seat.js filtered page_type='home_game' alone, 404ing club-promoted home games.
  // 2) vouch.js omitted page.is_public / group.is_private checks and Cache-Control: private, no-store.
  // 3) [slug].js returned raw approximate_lat / approximate_lng without passing through jitterCoord().
  const seatSrc = read('pages/api/public/home-games/[slug]/events/[eventId]/request-seat.js');
  const vouchSrc = read('pages/api/public/home-games/[slug]/vouch.js');
  const slugSrc = read('pages/api/public/home-games/[slug].js');

  assert.match(seatSrc, /\.in\('page_type',\s*\['home_game',\s*'club'\]\)/, 'request-seat.js must match [slug].js and accept both home_game and club page_types');
  assert.match(vouchSrc, /res\.setHeader\('Cache-Control',\s*'private, no-store'\)/, 'vouch.js must set private, no-store');
  assert.match(vouchSrc, /page\.is_public !== true/, 'vouch.js must reject unlisted pages with 404');
  assert.match(vouchSrc, /group\.is_private === true \|\| group\.is_active === false/, 'vouch.js GET must reject private/inactive groups');
  assert.match(slugSrc, /import \{ jitterCoord \} from/, '[slug].js must import shared geoPrivacy jitterCoord');
  assert.match(slugSrc, /jitterCoord\(group\.id, ev\.approximate_lat, ev\.approximate_lng\)/, '[slug].js must use one stable area per group across multiple events');
});

test('Phase 4 Law 5: profile-aggregate emits JSON-serializable nextBadge, tournament-alerts honors venues_filter, claim-page GET includes under_review', () => {
  // ROOT CAUSE:
  // 1) badges._nextBadge was attached to an Array, which JSON.stringify silently drops.
  // 2) tournament-alerts GET ?match=true ignored stored prefs.venues_filter.
  // 3) claim-page GET omitted 'under_review' that POST treated as blocking.
  const aggSrc = read('pages/api/poker/profile-aggregate.js');
  const alertsSrc = read('pages/api/poker/tournament-alerts.js');
  const claimSrc = read('pages/api/poker/claim-page.js');

  assert.doesNotMatch(aggSrc, /badges\._nextBadge\s*=/, 'profile-aggregate.js must not attach _nextBadge onto an Array');
  assert.match(aggSrc, /nextBadge:\s*nextBadge \|\| null/, 'profile-aggregate.js must emit top-level nextBadge');
  assert.match(alertsSrc, /prefs\.venues_filter/, 'tournament-alerts.js must honor prefs.venues_filter during match filtering');
  assert.match(claimSrc, /'under_review'/, 'claim-page.js GET must include under_review alongside pending/approved/verified');
});

test('Phase 4 Law 6: Public poker GET APIs never set public s-maxage before DB queries succeed (zero CDN cache poisoning)', () => {
  // ROOT CAUSE: Setting public, s-maxage=... at the top of GET handlers caused 400/404/500/degraded
  // responses to be cached at the Vercel CDN for 5-30 minutes.
  for (const rel of [
    'pages/api/poker/venue-tournament-calendar.js',
    'pages/api/poker/peak-activity.js',
    'pages/api/poker/results.js',
    'pages/api/poker/tours.js',
  ]) {
    const src = read(rel);
    const firstNoStore = src.indexOf("Cache-Control', 'private, no-store'");
    const firstPublic = src.indexOf("Cache-Control', 'public, s-maxage=");
    assert.ok(firstNoStore !== -1, `${rel} must default Cache-Control to private, no-store`);
    assert.ok(firstPublic !== -1, `${rel} must emit public, s-maxage on verified success`);
    assert.ok(
      firstNoStore < firstPublic,
      `${rel} must set private, no-store BEFORE any public s-maxage header so errors never poison CDN`,
    );
  }
});

test('Phase 4 Law 7: Venue integrity state & admin ops clear stale on last_verified_at, catch malformed JSON, sync after mutations, and refresh selected revision', () => {
  // ROOT CAUSE:
  // 1) staleSource() ignored last_verified_at, leaving freshly enriched rooms stuck as 'stale'.
  // 2) parseBody() threw raw SyntaxError (500) on invalid JSON instead of 400.
  // 3) enrich/retire_duplicate/venue-contributions skipped syncVenueIntegrityState().
  // 4) Reload Queue with preserveSelection=true left selected pinned to the old revision (409 loop).
  const now = Date.parse('2026-12-05T12:00:00Z');
  const rows = buildVenueIntegrityStateRows([
    {
      id: 9001,
      name: 'Fresh Verified Room',
      venue_type: 'casino',
      address: '100 Main St',
      city: 'Las Vegas',
      state: 'NV',
      latitude: 36.1147,
      longitude: -115.1728,
      phone: '(702) 555-0100',
      website: 'https://example.com',
      logo_url: '/images/test.png',
      is_active: true,
      is_suppressed: false,
      last_scraped_at: '2025-01-01T00:00:00Z',
      last_verified_at: '2026-12-04T00:00:00Z',
    },
  ], now);
  assert.equal(rows.length, 1);
  assert.ok(!rows[0].issue_types.includes('stale'), 'venue verified 1 day ago via last_verified_at must NOT be marked stale');

  const apiIntegritySrc = read('pages/api/admin/venue-integrity.js');
  const pageIntegritySrc = read('pages/admin/venue-integrity.js');
  const contribApiSrc = read('pages/api/admin/venue-contributions.js');

  assert.match(apiIntegritySrc, /Invalid JSON request body/, 'admin/venue-integrity API must catch malformed JSON as 400');
  assert.match(apiIntegritySrc, /venue\?\.latitude \?\? venue\?\.lat \?\? row\.latitude/, 'admin/venue-integrity API must coalesce lat/lng without clobbering with null');
  assert.ok((apiIntegritySrc.match(/syncVenueIntegrityState\(/g) || []).length >= 4, 'admin/venue-integrity API must sync integrity state on location, enrichment, refresh, and duplicate retirement');
  assert.match(contribApiSrc, /syncVenueIntegrityState\(/, 'admin/venue-contributions API must sync integrity state after applying location/closure corrections');
  assert.match(pageIntegritySrc, /getSessionToken/, 'admin/venue-integrity page must use shared getSessionToken()');
  assert.match(pageIntegritySrc, /const refreshed = nextIssues\.find/, 'admin/venue-integrity page must refresh selected item revision when preserveSelection is true');
  assert.match(pageIntegritySrc, /\/auth\/mfa\?next=/, 'admin/venue-integrity page must provide direct MFA verification link');
});

test('Phase 4 Law 8: Venue detail page shows Owner Claim card when signed out, dual-keys offline cache by id+slug, and removes render-time getAuthUser()', () => {
  // ROOT CAUSE:
  // 1) VenueContributions called onAccessChange(null) when signed out, making venueContributionAccess?.is_claimed === false ALWAYS false.
  // 2) Offline cache wrote under numeric venue.id but read under slug routeId (100% miss on canonical slug URLs).
  // 3) Calling getAuthUser() directly in render caused SSR/client hydration divergence.
  const src = read('pages/hub/venues/[id].js');
  assert.doesNotMatch(src, /venueContributionAccess\?\.is_claimed === false/, 'VenueOwnerClaimCard must not require signed-in venueContributionAccess === false');
  assert.match(src, /venue\.is_claimed !== true && venueContributionAccess\?\.is_claimed !== true/, 'VenueOwnerClaimCard must render for unclaimed rooms even when visitor is signed out');
  assert.match(src, /venue\.slug \? \['venue:' \+ String\(venue\.slug\)\]/, 'venues/[id].js must dual-write offline cache by slug as well as numeric ID');
  // TDZ regression guard: offlineFallback useEffect sits ABOVE `const id = ...`, so it must NEVER
  // reference `id` in its dependency array or body (otherwise React crashes with ReferenceError TDZ).
  const offlineBlockStart = src.indexOf('const [offlineFallback, setOfflineFallback] = useState(null);');
  const idDeclStart = src.indexOf('const id = venue?.id != null');
  assert.ok(offlineBlockStart !== -1 && idDeclStart > offlineBlockStart, 'offlineFallback hook must precede const id declaration');
  const offlineBlock = src.slice(offlineBlockStart, idDeclStart);
  assert.doesNotMatch(offlineBlock, /\[routeId,\s*id\b/, 'offlineFallback useEffect deps must never reference TDZ const id before initialization');
  assert.match(src, /const \[clientAuthUser, setClientAuthUser\] = useState\(null\)|var \[clientAuthUser, setClientAuthUser\] = useState\(null\)/, 'venues/[id].js must read auth user post-mount in clientAuthUser state');
  assert.match(src, /PrintScheduleButton/, 'venues/[id].js must mount PrintScheduleButton in Daily Tournament Schedule');
  assert.match(src, /calc\(116px \+ env\(safe-area-inset-bottom/, 'venues/[id].js must clear the sticky mobile action bar on <=768px screens');
});

test('Phase 4 Law 9: Zero SSR hydration mismatches in NextStartingEventBanner, series/[id], tours/[code], daily-tournaments, and home-games/[slug]', () => {
  // ROOT CAUSE: Reading window/localStorage inside SWR fallbackData or calling new Date() / unzoned toLocaleDateString()
  // during initial render produced different HTML on SSR vs client hydration (React #418/#425).
  const bannerSrc = read('src/components/poker-near-me/NextStartingEventBanner.jsx');
  const seriesSrc = read('pages/hub/series/[id].js');
  const tourSrc = read('pages/hub/tours/[code].js');
  const dailySrc = read('pages/hub/daily-tournaments.js');
  const hgSlugSrc = read('pages/hub/home-games/[slug].js');

  assert.doesNotMatch(bannerSrc, /useState\(\(\) => new Date\(\)\)/, 'NextStartingEventBanner must not initialize wall clock during SSR render');
  assert.match(bannerSrc, /useState\(null\)/, 'NextStartingEventBanner must hydrate clock in useEffect');
  assert.doesNotMatch(seriesSrc, /fallbackData:.*readPnmOfflineCache/, 'series/[id].js must not pass localStorage cache into SSR-evaluated SWR fallbackData');
  assert.doesNotMatch(tourSrc, /fallbackData:.*readPnmOfflineCache/, 'tours/[code].js must not pass localStorage cache into SSR-evaluated SWR fallbackData');
  assert.doesNotMatch(dailySrc, /fallbackData:\s*readDailyOfflineCache/, 'daily-tournaments.js must not pass localStorage cache into SWR fallbackData');
  assert.match(dailySrc, /daily_tournaments:\$\{swrParams\.toString\(\)\}/, 'daily-tournaments.js offline cache key must include active filters');
  assert.match(hgSlugSrc, /timeZone:\s*'UTC'/, 'home-games/[slug].js date formatter must pin timeZone: UTC for SSR parity');
});

test('Phase 4 Law 10: FestivalItineraryBuilder uses filter/sort-invariant keys & Value Badges support tour starting_chips', () => {
  // ROOT CAUSE:
  // 1) Filtered/sorted table rows passed filtered index `i`/`idx` while FestivalItineraryBuilder matched unfiltered indices.
  // 2) computeTournamentValueBadges only read starting_stack, missing tour events that provide starting_chips.
  const raw = [
    { event_name: 'Event A', start_date: '2026-12-10', buy_in: 400 },
    { event_name: 'Event B', start_date: '2026-12-11', buy_in: 1500 },
  ];
  const keyed = raw.map((ev, idx) => ({ ...ev, _itineraryKey: getItineraryEventKey(ev, idx) }));
  // Reverse / filter to only Event B (filtered index 0, original index 1)
  const filtered = keyed.filter((ev) => ev.buy_in >= 1000);
  assert.equal(filtered.length, 1);
  assert.equal(getItineraryEventKey(filtered[0], 0), keyed[1]._itineraryKey);
  assert.notEqual(getItineraryEventKey(filtered[0], 0), keyed[0]._itineraryKey);

  // Tour event using `starting_chips` (50,000 chips = 250 BB -> Deepstack)
  const tourBadges = computeTournamentValueBadges({
    event_name: 'WPT Main Event',
    buy_in: 3500,
    guarantee: 1000000,
    starting_chips: 50000,
  });
  assert.ok(tourBadges.some((b) => b.id === 'deepstack'), 'computeTournamentValueBadges must detect Deepstack from tour starting_chips');
  assert.ok(tourBadges.some((b) => b.id === 'high-gtd'), 'computeTournamentValueBadges must detect High GTD Value');

  const seriesSrc = read('pages/hub/series/[id].js');
  const tourSrc = read('pages/hub/tours/[code].js');
  const builderSrc = read('src/components/poker-near-me/FestivalItineraryBuilder.jsx');
  assert.match(seriesSrc, /_itineraryKey:\s*(?:getItineraryEventKey|resolveItineraryKey)/, 'series/[id].js must stamp _itineraryKey before sorting/filtering');
  assert.match(tourSrc, /_itineraryKey:\s*getItineraryEventKey/, 'tours/[code].js must stamp _itineraryKey before sorting/filtering');
  assert.match(builderSrc, /getItineraryEventKey\(evt, idx\)/, 'FestivalItineraryBuilder must resolve keys via getItineraryEventKey');
});

test('Phase 4 Law 11: Discovery privacy, modal accessibility, offline banners, and UI polish hold permanently', () => {
  // ROOT CAUSE:
  // 1) [pnmTab].js passed user?.email as public VenueReviews display name.
  // 2) LocationEnableModal overwrote overflowY:'auto' with overflow:'hidden' and rendered literal \U2014 + gold hues.
  // 3) GlobalSearchOverlay kept Escape keydown bound even when closed.
  // 4) NearMeNowFeed swallowed all 4 fetch errors silently as "No Activity Nearby".
  // 5) useTourMapStops hardcoded year 2026 and asymmetric card_room/poker_club filter.
  // 6) Embed page lacked empty-slug loading guard and responsive minmax(min(240px, 100%), 1fr).
  // 7) PrintScheduleButton hid all <header> elements including <article><header>.
  const pnmTabSrc = read('pages/hub/poker-near-me/[pnmTab].js');
  const locModalSrc = read('src/components/ui/LocationEnableModal.jsx');
  const searchSrc = read('src/components/poker-near-me/GlobalSearchOverlay.jsx');
  const feedSrc = read('src/components/poker-near-me/NearMeNowFeed.jsx');
  const stopsSrc = read('src/hooks/useTourMapStops.js');
  const embedSrc = read('pages/embed/poker-venue/[slug].js');
  const iframeSrc = read('src/components/ui/IframeModal.jsx');
  const stopModalSrc = read('src/components/tours/StopScheduleModal.js');
  const printSrc = read('src/components/poker-near-me/PrintScheduleButton.jsx');
  const guidesSrc = read('pages/poker-series/guides/index.js');

  assert.doesNotMatch(pnmTabSrc, /userName=\{user\?\.display_name \|\| user\?\.email\}/, '[pnmTab].js must never expose raw user?.email as review display name');
  assert.doesNotMatch(locModalSrc, /overflow:\s*'hidden'/, 'LocationEnableModal must not overwrite overflowY:auto with overflow:hidden');
  assert.doesNotMatch(locModalSrc, /\\U2014/, 'LocationEnableModal must not render literal \\U2014');
  assert.doesNotMatch(locModalSrc, /#d4a853|212,\s*168,\s*83/i, 'LocationEnableModal must not use retired gold hues');
  assert.match(searchSrc, /if \(!isOpen\) return undefined;\s*\n\s*const handleKey/, 'GlobalSearchOverlay Escape listener must be gated on isOpen');
  assert.match(feedSrc, /data-testid="nmf-feed-error"/, 'NearMeNowFeed must surface explicit error/retry UI when live sources fail');
  assert.match(stopsSrc, /const currentYear = today\.getFullYear\(\)/, 'useTourMapStops must compute currentYear dynamically instead of hardcoding 2026');
  assert.match(stopsSrc, /isCardClubPair/, 'useTourMapStops must treat card_room and poker_club symmetrically');
  assert.match(embedSrc, /minmax\(min\(240px, 100%\), 1fr\)/, 'embed poker-venue grid must avoid overflow on narrow iframes');
  assert.match(embedSrc, /setError\('Poker Room Not Specified\.'\)/, 'embed poker-venue must exit loading state when slug is empty');
  assert.match(iframeSrc, /role="dialog"[\s\S]*aria-modal="true"/, 'IframeModal must declare dialog ARIA semantics');
  assert.match(iframeSrc, /e\.key === 'Escape'/, 'IframeModal must close on Escape');
  assert.match(stopModalSrc, /role="dialog"[\s\S]*aria-modal="true"/, 'StopScheduleModal must declare dialog ARIA semantics');
  assert.doesNotMatch(printSrc, /^\s*header,\s*$/m, 'PrintScheduleButton must not blindly hide every semantic <header> tag');
  assert.doesNotMatch(guidesSrc, /Venue&apos;S/, 'poker-series/guides must not contain broken Venue&apos;S casing');
  assert.match(guidesSrc, /Reset Guide Filter/, 'poker-series/guides must offer a Reset Guide Filter CTA on empty filter results');

  const claimCardSrc = read('src/components/poker-near-me/VenueOwnerClaimCard.jsx');
  assert.doesNotMatch(claimCardSrc, /#0284c7/i, 'VenueOwnerClaimCard primary CTA must not use #0284c7 (4.10:1 contrast < 4.5:1 WCAG AA)');
  assert.match(claimCardSrc, /#0369a1/i, 'VenueOwnerClaimCard primary CTA must use WCAG AA >=4.5:1 royal/sky background (#0369a1, 5.93:1)');
  assert.doesNotMatch(claimCardSrc, /minHeight:\s*['"]40px['"]/, 'VenueOwnerClaimCard interactive controls must meet >=44px touch target height');
});
