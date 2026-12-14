import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const REPO = process.cwd();
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

test('Phase 20 Law 1: live-tables supports lightweight countsOnly=1 projection and daily-tournaments consumes it', () => {
    const apiSrc = read('pages/api/poker/live-tables.js');
    const pageSrc = read('pages/hub/daily-tournaments.js');

    assert.match(apiSrc, /countsOnlyParam\s*=\s*safeParam\(req\.query\.countsOnly\)/, 'live-tables must parse countsOnly query parameter');
    assert.match(apiSrc, /if\s*\(countsOnlyMode\)\s*\{/, 'live-tables must branch on countsOnlyMode');
    assert.match(apiSrc, /tables_running_total:\s*knownLive\s*\?\s*\(v\.tables_running_total\s*\?\?\s*0\)\s*:\s*null/, 'countsOnly must preserve honest live_count_known semantics');
    assert.match(pageSrc, /\/api\/poker\/live-tables\?countsOnly=1/, 'daily-tournaments must fetch lightweight countsOnly=1 projection');
});

test('Phase 20 Law 2: daily-tournaments API upper-bounds minGuaranteed, minBuyin, and maxBuyin against int4 overflow', () => {
    const apiSrc = read('pages/api/poker/daily-tournaments.js');

    assert.match(apiSrc, /query\.gte\('guaranteed',\s*Math\.min\(parsedMinGtd,\s*10000000\)\)/, 'minGuaranteed must be clamped');
    assert.match(apiSrc, /query\.gte\('buy_in',\s*Math\.min\(parsedMinBuyin,\s*10000000\)\)/, 'minBuyin must be clamped');
    assert.match(apiSrc, /query\.lte\('buy_in',\s*Math\.min\(parsedMaxBuyin,\s*10000000\)\)/, 'maxBuyin must be clamped');
});

test('Phase 20 Law 3: daily-tournaments My Plan supports shareable ?plan= links, overlap warnings, venue_id/event_date persistence, and content-visibility', () => {
    const pageSrc = read('pages/hub/daily-tournaments.js');

    assert.match(pageSrc, /urlParams\.get\('plan'\)/, 'daily-tournaments must hydrate shared ?plan= URLs');
    assert.match(pageSrc, /data-testid="daily-plan-copy-link"/, 'My Plan tray must expose Copy Plan Link button');
    assert.match(pageSrc, /data-testid="daily-plan-conflict-alert"/, 'My Plan tray must surface schedule overlap warnings');
    assert.match(pageSrc, /venue_id:\s*t\.venue_id\s*\?\?\s*null/, 'togglePlannedEvent must persist venue_id');
    assert.match(pageSrc, /event_date:\s*t\.event_date\s*\|\|\s*null/, 'togglePlannedEvent must persist event_date');
    assert.match(pageSrc, /content-visibility:\s*auto;\s*\n\s*contain-intrinsic-size:\s*240px;/, 'tournament-card must set content-visibility: auto');
});

test('Phase 20 Law 4: events-calendar month grid exposes ARIA grid semantics and arrow-key navigation', () => {
    const calSrc = read('pages/hub/events-calendar.js');

    assert.match(calSrc, /className="ec-grid-header"\s+role="row"/, 'calendar header must carry role="row"');
    assert.match(calSrc, /role="columnheader"/, 'weekday headers must carry role="columnheader"');
    assert.match(calSrc, /role="grid"/, 'calendar cells container must carry role="grid"');
    assert.match(calSrc, /ArrowRight.*ArrowLeft.*ArrowDown.*ArrowUp/s, 'calendar grid must support arrow-key navigation');
});

test('Phase 20 Law 5: tours API flags has_schedule, TourCard renders Schedule TBA for unscheduled tours, and poker-series uses contentVisibility auto', () => {
    const toursApi = read('pages/api/poker/tours.js');
    const tourCard = read('src/components/poker-series/TourCard.js');
    const seriesPage = read('pages/hub/poker-series.js');

    assert.match(toursApi, /has_schedule:\s*upcomingTotal\s*>\s*0/, 'tours API must attach has_schedule boolean');
    assert.match(tourCard, /data-testid="tour-schedule-tba"/, 'TourCard must render Schedule TBA badge when unscheduled');
    assert.match(seriesPage, /contentVisibility:\s*'auto'/, 'poker-series cards must use contentVisibility: auto');
});

test('Phase 20 Law 6: post-deploy verify checks countsOnly payload budget + sitemap index, and Playwright smoke covers 7 routes + interactive E2E', () => {
    const verifySrc = read('scripts/pnm_post_deploy_verify.mjs');
    const smokeSrc = read('scripts/pnm_playwright_smoke.mjs');

    assert.match(verifySrc, /live-tables\?countsOnly=1/, 'post-deploy verify must probe countsOnly=1');
    assert.match(verifySrc, /sitemap_index\.xml/, 'post-deploy verify must verify sitemap_index.xml');
    assert.match(verifySrc, /payloadBudgetsOk/, 'post-deploy verify must gate on payloadBudgetsOk');
    assert.match(smokeSrc, /\/hub\/events-calendar/, 'Playwright smoke must include /hub/events-calendar');
    assert.match(smokeSrc, /events_calendar_weekend_filter/, 'Playwright smoke must assert weekend filter interaction');
    assert.match(smokeSrc, /compare_rooms_tournaments_toggle/, 'Playwright smoke must assert compare tab toggle interaction');
    assert.match(smokeSrc, /daily_plan_tray_and_export_wiring/, 'Playwright smoke must assert My Plan tray + copy link + ICS wiring');
});
