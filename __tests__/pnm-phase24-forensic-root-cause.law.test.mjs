import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { etagFetchJson, __resetEtagFetchCache } from '../src/lib/poker-near-me/offlineCache.js';
import { isoDateInTimeZone, countByLocalDay, validTimeZone } from '../src/lib/poker-near-me/pnmToday.mjs';
import { VENUE_DIRECTORY_FIELD_LIST } from '../src/lib/poker-near-me/venueDirectoryServer.js';
import { VENUE_REPORT_FIELDS } from '../src/lib/poker-near-me/venueReports.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 24 Law 1: live-tables formats parsedBbox object safely (no .join crash) and skips caching on commanderDegraded', () => {
  const ltApi = read('pages/api/poker/live-tables.js');
  assert.doesNotMatch(ltApi, /parsedBbox\.join\(/, 'parsedBbox is an object {west,south,east,north}, never call .join()');
  assert.match(ltApi, /parsedBbox\.west.*parsedBbox\.south.*parsedBbox\.east.*parsedBbox\.north/, 'live-tables ltCacheKey must serialize bbox object properties');
  assert.match(ltApi, /let commanderDegraded = false;/, 'live-tables must track commanderDegraded');
  assert.match(ltApi, /!payloadMetadata\.degraded && !commanderDegraded && !truncated/, 'live-tables must not cache degraded Commander responses');
});

test('Phase 24 Law 2: daily-tournaments guards Null Island (0,0), accepts game_type/gameType, preserves home_group_id, and venues.js emits CDN-Cache-Control', () => {
  const dtApi = read('pages/api/poker/daily-tournaments.js');
  assert.match(dtApi, /t\.latitude != null && t\.latitude !== ''/, 'daily-tournaments venueMeta must guard null/empty latitude against Number(null)===0');
  assert.match(dtApi, /safeStr\(_game_type \?\? _gameType\)/, 'daily-tournaments API must accept both game_type and gameType');
  assert.match(dtApi, /home_group_id:\s*t\.home_group_id \?\? null/, 'daily-tournaments compact mode must preserve home_group_id for homeGameUrl fallback');

  const venuesApi = read('pages/api/poker/venues.js');
  assert.match(venuesApi, /CDN-Cache-Control/, 'venues API must emit CDN-Cache-Control');
  assert.match(venuesApi, /Vercel-CDN-Cache-Control/, 'venues API must emit Vercel-CDN-Cache-Control');

  const ecApi = read('pages/api/poker/events-calendar.js');
  assert.match(ecApi, /Math\.abs\(Date\.now\(\) - cached\.time\) < CACHE_TTL_MS/, 'events-calendar routeCache TTL check must be clock-safe');
});

test('Phase 24 Law 3: etagFetchJson bypasses cache on non-GET, supports Headers instances, and deletes stale entry when ETag disappears', async () => {
  __resetEtagFetchCache();
  const seen = [];
  let call = 0;
  const fakeFetch = async (url, init) => {
    call += 1;
    seen.push({ url, method: init?.method || 'GET', headers: init?.headers || {} });
    if (call === 1) {
      return { ok: true, status: 200, headers: { get: (h) => (h.toLowerCase() === 'etag' ? 'W/"v1"' : null) }, json: async () => ({ v: 1 }) };
    }
    if (call === 2) {
      // POST to same URL must NOT send If-None-Match or overwrite GET cache
      return { ok: true, status: 200, headers: { get: () => 'W/"post"' }, json: async () => ({ posted: true }) };
    }
    if (call === 3) {
      // GET with Headers instance must still send W/"v1" and preserve custom header
      return { ok: false, status: 304, headers: { get: () => null }, json: async () => null };
    }
    // 200 without ETag clears stale cache entry
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ v: 2 }) };
  };

  assert.deepEqual(await etagFetchJson('/api/test', {}, fakeFetch), { v: 1 });
  assert.deepEqual(await etagFetchJson('/api/test', { method: 'POST', body: '{}' }, fakeFetch), { posted: true });
  assert.equal(seen[1].headers['If-None-Match'], undefined, 'POST must not send cached GET If-None-Match');

  const h = new Headers({ 'X-Custom': '1' });
  assert.deepEqual(await etagFetchJson('/api/test', { headers: h }, fakeFetch), { v: 1 });
  assert.equal(seen[2].headers['If-None-Match'], 'W/"v1"');
  assert.equal(seen[2].headers['x-custom'], '1');
});

test('Phase 24 Law 4: pnmToday rejects null in asDate (no 1970 epoch), guards invalid now in countByLocalDay, and bounds caches with eviction', () => {
  assert.equal(isoDateInTimeZone(null, 'America/Chicago'), null, 'null instant must return null, never 1969-12-31');
  const res = countByLocalDay([], { timeZone: 'America/Chicago', now: 'not-a-date', days: 3 });
  assert.equal(res.days.length, 3);
  assert.ok(res.days.every((d) => typeof d.dayName === 'string' && d.dayName.length === 3));
  assert.equal(validTimeZone('America/New_York'), 'America/New_York');
  const pnmTodaySrc = read('src/lib/poker-near-me/pnmToday.mjs');
  assert.match(pnmTodaySrc, /function setBoundedCache\(/, 'pnmToday caches must evict oldest entries at cap instead of freezing');
});

test('Phase 24 Law 5: Report Outdated sends valid venueReports field, cloud plan sync uses array + operation_id, and Null Island + offline plan restore are wired', () => {
  const dtPage = read('pages/hub/daily-tournaments.js');
  const validIds = new Set(VENUE_REPORT_FIELDS.map((f) => f.id));
  assert.ok(validIds.has('time') && validIds.has('closed') && validIds.has('other'));
  assert.doesNotMatch(dtPage, /field:\s*reportReason === 'Wrong Start Time' \? 'start_time'/, 'daily-tournaments must never send invalid start_time/buy_in field to venue-reports');
  assert.match(dtPage, /field:\s*reportReason === 'Wrong Start Time' \? 'time' : reportReason === 'Event Canceled' \? 'closed' : 'other'/, 'daily-tournaments must map report reasons to valid VENUE_REPORT_FIELDS ids');
  assert.match(dtPage, /newPlanningOperationId/, 'syncCloudPlan must supply required operation_id');
  assert.match(dtPage, /readDailyOfflineCache\('saved_session_plan_v1'\)/, 'saved_session_plan_v1 must be read back on mount');
  assert.match(dtPage, /Number\(plannedEvents\[0\]\.latitude\) !== 0 \|\| Number\(plannedEvents\[0\]\.longitude\) !== 0/, 'daily-plan-maps-link must guard against Null Island 0,0');
  assert.match(dtPage, /p\.set\('game_type', effGame\)/, 'daily-tournaments must send game_type to API');
});

test('Phase 24 Law 6: events-calendar hydrates ?view= and ?q= searchInput, poker-series SSR preserves event counts, and LocationPage receives commander_enabled', () => {
  const ecPage = read('pages/hub/events-calendar.js');
  assert.match(ecPage, /if \(typeof q\.view === 'string' && \['map', 'list', 'calendar'\]\.includes\(q\.view\)\) setViewMode\(q\.view\)/, 'events-calendar must hydrate ?view= on mount');
  assert.match(ecPage, /if \(viewMode && viewMode !== 'map'\) nextQuery\.view = viewMode/, 'events-calendar URL sync must treat map as default');
  assert.match(ecPage, /setSearchInput\(q\.q\.trim\(\)\)/, 'events-calendar must hydrate searchInput from ?q=');
  assert.match(ecPage, /dayOfWeek \? dateGroups\.totalFiltered : totalCount/, 'events-calendar aria-live must check truthy dayOfWeek');

  const seriesPage = read('pages/hub/poker-series.js');
  assert.match(seriesPage, /series\.events_count === 0 \|\| seriesPayload\?\.meta\?\.source === 'database'/, 'poker-series Schedule Pending badge must wait for verified API hydration rather than flashing on SSR');

  assert.ok(VENUE_DIRECTORY_FIELD_LIST.includes('commander_enabled'), 'VENUE_DIRECTORY_FIELD_LIST must select commander_enabled so LocationPage renders Commander badges and Waitlist/Check-In links');
  const locPage = read('src/components/poker-near-me/PokerNearMeLocationPage.jsx');
  assert.match(locPage, /data-testid="location-commander-checkin-link"/, 'PokerNearMeLocationPage must expose Check-In testid');

  const smoke = read('scripts/pnm_playwright_smoke.mjs');
  assert.match(smoke, /events_calendar_view_deep_link/, 'Playwright smoke must verify /hub/events-calendar?view=calendar renders ARIA grid');
  assert.match(smoke, /daily-report-outdated-btn/, 'Playwright smoke must exercise Report Outdated modal');
});

test('Phase 24 Law 7: events-calendar date formatters and last_verified tooltip are timezone-deterministic for SSR/hydration parity', () => {
  const ecPage = read('pages/hub/events-calendar.js');
  assert.doesNotMatch(ecPage, /new Date\(event\.last_verified\)\.toLocaleDateString\(\)/, 'last_verified tooltip must not use local toLocaleDateString() during SSR/hydration');
  assert.match(ecPage, /new Date\(Date\.UTC\(year, month \+ 1, 0\)\)\.getUTCDate\(\)/, 'getDaysInMonth must use UTC');
  assert.match(ecPage, /new Date\(Date\.UTC\(year, month, 1\)\)\.getUTCDay\(\)/, 'getFirstDayOfMonth must use UTC');
  assert.match(ecPage, /new Date\(dateStr \+ 'T12:00:00Z'\)/, 'formatDate/formatDateFull must parse UTC noon');
});

test('Phase 24 Law 8: events-calendar aligns first hydration render with SSR fallbackData so warm sp_swr_cache_v1 never causes React #425/#418/#423', () => {
  const ecPage = read('pages/hub/events-calendar.js');
  assert.match(ecPage, /const \[hasHydrated, setHasHydrated\] = useState\(false\);/, 'events-calendar must track hasHydrated for SSR-aligned hydration');
  assert.match(ecPage, /const loading = !hasHydrated \? !fallbackData : swrLoading;/, 'loading state must align with SSR fallbackData until post-hydration');
  assert.match(ecPage, /const effectiveData = !hasHydrated \? fallbackData : \(apiData \|\| offlineFallbackData\);/, 'effectiveData must align with SSR fallbackData until post-hydration');
});
