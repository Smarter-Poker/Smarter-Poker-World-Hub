import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 19 Hardening Law 1: daily-tournaments liveCashByVenueId reads honest tables_running_total from live-tables compact API only when live_count_known && !is_simulated && data_mode === live', () => {
  const daily = read('pages/hub/daily-tournaments.js');
  assert.match(
    daily,
    /const isHonestLive = v\?\.live_count_known === true && !v\?\.is_simulated && v\?\.data_mode === 'live';/,
    'liveCashByVenueId must enforce honest live provenance (never fabricate counts from catalog/estimated rows)'
  );
  assert.match(
    daily,
    /Number\(v\?\.tables_running_total \?\? 0\)/,
    'liveCashByVenueId must read tables_running_total (the actual /api/poker/live-tables?compact=1 field)'
  );
  assert.doesNotMatch(
    daily,
    /v\?\.total_tables\s*\?\?\s*v\?\.table_count/,
    'must not regress to nonexistent total_tables/table_count fields'
  );
});

test('Phase 19 Hardening Law 2: daily-tournaments handleExportPlanIcs emits RFC 5545 DTSTAMP, exclusive DTEND, local date fallback, and honors p.event_date', () => {
  const daily = read('pages/hub/daily-tournaments.js');
  assert.match(daily, /DTSTAMP:\$\{dtstamp\}/, 'Session Plan ICS export must emit RFC 5545 DTSTAMP');
  assert.match(daily, /DTEND;VALUE=DATE:\$\{nextYmd\(rawDate\)\}/, 'Session Plan ICS export must emit exclusive DTEND');
  assert.match(daily, /p\?\.event_date/, 'Session Plan ICS export must honor each planned event real event_date');
  assert.match(daily, /CALSCALE:GREGORIAN/, 'Session Plan ICS export must include CALSCALE:GREGORIAN');
});

test('Phase 19 Hardening Law 3: events-calendar calendarCells respects active dayOfWeek and weekend filter', () => {
  const cal = read('pages/hub/events-calendar.js');
  assert.match(
    cal,
    /count:\s*matchesDay \? \(dateCounts\[dateKey\] \|\| 0\) : 0/,
    'calendarCells must zero out non-matching weekdays when dayOfWeek or weekend filter is active'
  );
  assert.match(
    cal,
    /}, \[calYear, calMonth, dateCounts, todayKey, dayOfWeek\]\);/,
    'calendarCells memo must depend on dayOfWeek'
  );
});

test('Phase 19 Hardening Law 4: compare.js syncs compareMode bidirectionally on router.query.mode changes (back-navigation resets to rooms)', () => {
  const cmp = read('pages/hub/poker-near-me/compare.js');
  assert.match(
    cmp,
    /setCompareMode\(router\?\.query\?\.mode === 'tournaments' \? 'tournaments' : 'rooms'\);/,
    'compareMode must reset back to rooms when navigating away from ?mode=tournaments'
  );
});
