import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('every active US tour in data/tour-source-registry.json exposes official_website', () => {
  const reg = JSON.parse(read('data/tour-source-registry.json'));
  const tours = reg.tours || reg;
  const activeTours = Object.entries(tours).filter(([, t]) => t.is_active !== false);
  assert.ok(activeTours.length >= 25, `Expected at least 25 active tours, got ${activeTours.length}`);
  for (const [code, tour] of activeTours) {
    assert.ok(
      typeof tour.official_website === 'string' && /^https?:\/\//.test(tour.official_website),
      `Tour ${code} must have a valid official_website URL`
    );
  }
});

test('pages/api/poker/tours.js falls back to official_url and exposes upcoming_series_total', () => {
  const src = read('pages/api/poker/tours.js');
  assert.match(src, /tour\.official_website \|\| tour\.official_url \|\| null/);
  assert.match(src, /dbTour\.official_website \|\| registryTour\.official_website \|\| registryTour\.official_url \|\| null/);
  assert.match(src, /upcoming_series:\s*upcoming\.slice\(0,\s*12\)/);
  assert.match(src, /upcoming_series_total:\s*upcoming\.length/);
});

test('pages/api/poker/series.js preserves poker_series enrichment fields and filters by tour_code', () => {
  const src = read('pages/api/poker/series.js');
  assert.match(src, /ps\.total_events \|\| ps\.events_count \|\| ps\.event_count \|\| 0/);
  assert.match(src, /short_name:\s*ps\.short_name \|\| ps\.tour_code \|\| ps\.tour \|\| null/);
  assert.match(src, /buy_in_min:\s*ps\.buy_in_min \?\? null/);
  assert.match(src, /buy_in_max:\s*ps\.buy_in_max \?\? null/);
  assert.match(src, /schedule_pdf_url:\s*ps\.schedule_pdf_url \|\| null/);
  assert.match(src, /structure_pdf_url:\s*ps\.structure_pdf_url \|\| null/);
  assert.match(src, /tour_code\.ilike\.%\$\{safeTour\}%/);
});

test('pages/api/poker/events-calendar.js preserves daily, series, and tour detail fields', () => {
  const src = read('pages/api/poker/events-calendar.js');
  // Daily structure & provenance fields
  for (const col of ['level_duration_minutes', 'blind_levels', 'late_registration', 'rebuy_addon', 'bounty_amount', 'structure_sheet_url']) {
    assert.ok(src.includes(col), `events-calendar.js must select and emit daily field ${col}`);
  }
  // Series enrichment & provenance fields
  for (const col of ['schedule_pdf_url', 'structure_pdf_url', 'source_url']) {
    assert.ok(src.includes(col), `events-calendar.js must emit series field ${col}`);
  }
  // Tour stop event details + venue resolution
  for (const col of ['starting_chips', 'blind_levels_min', 'late_reg_levels', 'entry_fee', 're_entry', 'day_1_flights', 'event_number']) {
    assert.ok(src.includes(col), `events-calendar.js must select and emit tour field ${col}`);
  }
  assert.match(src, /venue_id:\s*venueInfo\?\.id \|\| null/);
});

test('pages/api/poker/venues.js exposes full today_tournaments details up to 10 events', () => {
  const src = read('pages/api/poker/venues.js');
  assert.match(src, /v\.today_tournaments_count = todayTours\.length/);
  assert.match(src, /todayTours\.slice\(0,\s*10\)/);
  assert.match(src, /level_duration_minutes:\s*t\.level_duration_minutes \|\| null/);
  assert.match(src, /late_registration:\s*t\.late_registration \|\| null/);
  assert.match(src, /structure_sheet_url:\s*t\.structure_sheet_url \|\| null/);
});

test('UI pages request PDF tour details and render full blind/rebuy/bounty details', () => {
  const tourPage = read('pages/hub/tours/[code].js');
  assert.match(tourPage, /all_stops=true&pdf_detail=true/);
  assert.match(tourPage, /\.slice\(0,\s*120\)/);

  const tourCard = read('src/components/poker-near-me/RichTourCard.jsx');
  assert.match(tourCard, /all_stops=true&pdf_detail=true/);

  const dailyPanel = read('src/components/poker-near-me/DailyTournamentsPanel.jsx');
  assert.match(dailyPanel, /t\.blind_levels \|\| t\.late_registration \|\| t\.rebuy_addon \|\| t\.bounty_amount > 0/);

  const seriesDetail = read('pages/hub/series/[id].js');
  assert.match(seriesDetail, /\(evt\.levels \|\| evt\.blind_levels \|\| evt\.level_duration_minutes\)/);

  const seriesIndex = read('pages/hub/poker-series.js');
  assert.match(seriesIndex, /buy_in_min, buy_in_max, main_event_buyin, main_event_guaranteed/);
  assert.match(seriesIndex, /schedule_pdf_url, structure_pdf_url/);
});
