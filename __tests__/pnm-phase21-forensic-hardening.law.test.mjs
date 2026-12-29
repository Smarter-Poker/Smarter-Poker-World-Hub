import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const REPO = process.cwd();
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

test('Phase 21 Law 1: daily-tournaments UI fixes webcal selectedState.abbr, single-decode ?plan=, and HH:MM:SS / hour-only PM conflict parser', () => {
    const src = read('pages/hub/daily-tournaments.js');

    assert.match(src, /encodeURIComponent\(selectedState\.abbr\)/, 'calendar links must serialize the state abbreviation');
    assert.doesNotMatch(src, /selectedState\?\.abbr\s*\|\|\s*'NV'/, 'missing plan IDs must never subscribe someone to Nevada');
    assert.match(src, /tournamentSelectionQuery\(plannedEvents\)/);
    assert.match(src, /tournamentSelectionQuery\(sortedTournaments\)/);
    assert.doesNotMatch(src, /JSON\.parse\(decodeURIComponent\(sharedPlanRaw\)\)/, 'URLSearchParams.get("plan") is already decoded once; never double-decode');
    assert.match(src, /JSON\.parse\(sharedPlanRaw\)/, 'shared ?plan= must parse URLSearchParams value directly');
    assert.match(src, /\^\(\\d\{1,2\}\)\(\?::\(\\d\{2\}\)\(\?::\\d\{2\}\)\?\)\?\\s\*\(am\|pm\)\?\$/, 'plannedConflicts toMins must support hour-only AM/PM and HH:MM:SS AM/PM');
});

test('Phase 21 Law 2: events-calendar month grid uses valid WAI-ARIA role="grid" > role="row" > role="columnheader" | role="gridcell" hierarchy', () => {
    const src = read('pages/hub/events-calendar.js');

    assert.match(src, /<div role="grid" aria-label=\{`\$\{MONTH_NAMES\[calMonth\]\} \$\{calYear\} Calendar`\}>\s*\n\s*<div className="ec-grid-header" role="row">/, 'ec-grid-header role="row" must sit inside role="grid"');
    assert.match(src, /role="row"\s+style=\{\{\s*display:\s*'contents'\s*\}\}/, 'week rows must carry role="row" inside role="grid"');
    assert.match(src, /role="gridcell"\s+style=\{\{\s*display:\s*'contents'\s*\}\}/, 'calendar cells must carry role="gridcell" inside role="row"');
});

test('Phase 21 Law 3: poker-tours includes selectedState and minGuaranteed in activeFilterCount, Clear All, and Reset All Filters', () => {
    const src = read('pages/hub/poker-tours.js');

    assert.match(src, /if\s*\(selectedState !== 'all'\)\s*count\+\+;/, 'activeFilterCount must count selectedState');
    assert.match(src, /if\s*\(minGuaranteed\)\s*count\+\+;/, 'activeFilterCount must count minGuaranteed');
    const resetMatches = src.match(/setSelectedState\('all'\);\s*setMinGuaranteed\(''\);/g) || [];
    assert.ok(resetMatches.length >= 2, 'Both Clear All and empty-state Reset All Filters must reset selectedState and minGuaranteed');
});

test('Phase 21 Law 4: compare.js guards against Number(null) === 0 (Null Island) when venue coordinates are missing', () => {
    const src = read('pages/hub/poker-near-me/compare.js');

    assert.match(src, /v\.latitude != null && v\.latitude !== '' && v\.longitude != null && v\.longitude !== ''/, 'compare.js must reject null/empty coords before Number() coercion');
});

test('Phase 21 Law 5: live-tables API computes filtered_tables from tables_running_total and isolates ?venue= queries from Commander nationwide merge', () => {
    const src = read('pages/api/poker/live-tables.js');

    assert.match(src, /v\.tables_running_total\s*\?\?\s*v\.total_tables_running/, 'dedup_stats.filtered_tables must read tables_running_total');
    assert.match(src, /if\s*\(!venue\)\s*\{\s*\n\s*for\s*\(const cv of commanderBridge\.commanderVenues[\s\S]{0,160}venueIdParam && String\(cv\.venue_id\) !== String\(venueIdParam\)/, 'Commander nationwide merge must stay isolated from ?venue= and scoped to matching ?venue_id=');
});

test('Phase 21 Law 6: daily-tournaments API aligns byTimeSlot guard with effectiveCompactMode ETag and filters home games by minGuaranteed', () => {
    const src = read('pages/api/poker/daily-tournaments.js');

    assert.match(src, /if\s*\(includeGroups && !effectiveCompactMode\)\s*\{\s*\n\s*payload\.byTimeSlot\s*=\s*groupByTimeSlot/, 'byTimeSlot must match effectiveCompactMode so ETag never collides');
    assert.match(src, /const clampedMinGtd = Math\.min\(parsedMinGtdPost, 10000000\);\s*\n\s*tournaments = tournaments\.filter\(t => \(Number\(t\.guaranteed\) \|\| 0\) >= clampedMinGtd\);/, 'minGuaranteed must filter post-UNION home games');
});

test('Phase 21 Law 7: events-calendar API includes day/eventType/gameType in KNOWN_EC_KEYS and clamps minBuyin/maxBuyin against int4 overflow', () => {
    const src = read('pages/api/poker/events-calendar.js');

    assert.match(src, /'dateRange',\s*'day',\s*'eventType',\s*'gameType'/, 'KNOWN_EC_KEYS must include day, eventType, and gameType to prevent cache collisions');
    const minClamps = src.match(/query\.gte\('buy_in',\s*Math\.min\(parsedMinBuyin,\s*10000000\)\)/g) || [];
    const maxClamps = src.match(/query\.lte\('buy_in',\s*Math\.min\(parsedMaxBuyin,\s*10000000\)\)/g) || [];
    assert.equal(minClamps.length, 2, 'Both daily and tour queries must clamp minBuyin');
    assert.equal(maxClamps.length, 2, 'Both daily and tour queries must clamp maxBuyin');
});

test('Phase 21 Law 8: series API avoids early truncation for state/minGuaranteed, preserves real filtered total, and preserves null degraded event counts', () => {
    const src = read('pages/api/poker/series.js');

    assert.match(src, /\.limit\(\(venueFilterId \|\| hasStateFilterForLimit \|\| hasMinGtdFilterForLimit\) \? 999 : Math\.min\(parsedLimit, 999\)\)/, 'state and minGuaranteed filters must not truncate tournament_series early');
    assert.match(src, /events_count:\s*s\.events_count \?\? s\.event_count \?\? s\.total_events \?\? null,/, 'compact=1 must preserve null degraded event counts');
    assert.match(src, /data:\s*limited,\s*\n\s*total,\s*\n\s*untruncatedTotal:\s*total,/, 'total must reflect full filtered count, not limited.length');
});

test('Phase 21 Law 9: calendar-feed preserves namespaced poker_series route_id, honors start/end/event_ids on fallback, uses US poker day, and plan-card clamps events before split', () => {
    const calSrc = read('pages/api/poker/calendar-feed.js');
    const ogSrc = read('pages/api/og/plan-card.js');

    assert.match(calSrc, /route_id:\s*toPokerSeriesRouteId\(s\.id\)/, 'calendar-feed must preserve namespaced poker_series route_id');
    assert.match(calSrc, /if\s*\(normalized\.length === 0 && rawEvts\.length === 0 && \(!eventFilterSet \|\| eventFilterSet\.size === 0\)\)/, 'series parent fallback must not bypass start/end or event_ids filters');
    assert.match(calSrc, /const todayIso = new Date\(\)\.toLocaleDateString\('en-CA',\s*\{\s*timeZone:\s*'America\/Chicago'\s*\}\);/, 'calendar-feed todayIso must use US poker day timezone');
    assert.match(ogSrc, /\.slice\(0,\s*600\)\s*\n\s*\.split\('\|'\)\s*\n\s*\.slice\(0,\s*12\)/, 'plan-card OG must bound events query string before split');
});
