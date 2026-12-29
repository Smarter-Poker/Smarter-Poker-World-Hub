import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));

test('Phase 15 Law 1: tour-source-registry includes CSOP and PLON active US traveling tours with verified official websites', () => {
  const data = readJson('data/tour-source-registry.json');
  const tours = data.tours || data;
  assert.ok(tours.CSOP && tours.CSOP.is_active === true, 'CSOP must be active in tour-source-registry.json');
  assert.match(tours.CSOP.official_website, /^https:\/\//, 'CSOP must have https official_website');
  assert.ok(tours.PLON && tours.PLON.is_active === true, 'PLON must be active in tour-source-registry.json');
  assert.match(tours.PLON.official_website, /^https:\/\//, 'PLON must have https official_website');
});

test('Phase 15 Law 2: series_source_registry includes The Lodge Championship Series (TX)', () => {
  const data = readJson('data/series_source_registry.json');
  const series = data.series || data;
  assert.ok(series['venue_lodge-championship-series_2026'], 'The Lodge Championship Series must exist in series_source_registry.json');
  assert.match(series['venue_lodge-championship-series_2026'].source_url, /^https:\/\//);
});

test('Phase 15 Law 3: scrape-targets-tournaments covers 200+ flagship US rooms across 41+ states including VA, ID, GA, WA, OR, AZ, IL with zero duplicate slugs', () => {
  const data = readJson('data/scrape-targets-tournaments.json');
  const list = Array.isArray(data) ? data : (data.targets || []);
  const slugs = list.map((x) => (x.pa_slug || '').toLowerCase()).filter(Boolean);
  assert.equal(new Set(slugs).size, slugs.length, 'scrape-targets-tournaments.json must have zero duplicate pa_slugs');
  assert.ok(list.length >= 200, `expected >= 200 US nightly targets, got ${list.length}`);
  const states = new Set(list.map((x) => (x.state || '').toUpperCase()).filter(Boolean));
  assert.ok(states.size >= 41, `expected >= 41 US states, got ${states.size}`);
  for (const requiredSlug of [
    'rivers-casino-portsmouth',
    'caesars-virginia-danville',
    'hard-rock-casino-rockford',
    'lone-butte-casino-chandler',
    'tulalip-resort-casino-tulalip',
    'muckleshoot-casino-auburn',
    'portland-meadows-portland',
    'coeur-dalene-casino-worley',
    'emerald-princess-casino-brunswick',
  ]) {
    assert.ok(slugs.includes(requiredSlug), `missing flagship US room slug: ${requiredSlug}`);
  }
});

test('Phase 15 Law 4: tournament-schedule-daemon parse_pa_html extracts inline bounty_amount and passes bounty=inline_bounty to make_rec', () => {
  const src = read('scripts/tournament-schedule-daemon.py');
  assert.match(src, /inline_bounty\s*=\s*None/, 'parse_pa_html must extract inline_bounty');
  assert.match(src, /bounty=inline_bounty,/, 'parse_pa_html must pass bounty=inline_bounty to make_rec');
});

test('Phase 15 Law 5: pages/api/poker/tours.js always computes and returns upcoming_series_total on every tour row', () => {
  const api = read('pages/api/poker/tours.js');
  assert.match(api, /const upcomingTotal = upcoming\.length;/, 'only current or upcoming dates count');
  assert.doesNotMatch(api, /fallbackStopCount/, 'prior seasons must never be counted as upcoming');
  assert.match(api, /upcoming_series_total:\s*upcomingTotal,/, 'tours API must always attach upcoming_series_total');
});

test('Phase 15 Law 6: daily-tournaments CSV export includes full tournament details (Bounty, Rebuy/Addon, Structure Sheet URL, Timezone) and live canary enforces check #24 tours_upcoming_series_total', () => {
  const daily = read('pages/hub/daily-tournaments.js');
  assert.match(daily, /'Bounty',\s*'Starting Stack',\s*'Level Minutes',\s*'Late Reg',\s*'Rebuy\/Addon',\s*'Structure Sheet URL',\s*'Timezone'/, 'CSV export must include all rich tournament detail columns');
  const canary = read('scripts/pnm_live_canary.py');
  assert.match(canary, /tours_upcoming_series_total/, 'pnm_live_canary.py must enforce check #24 tours_upcoming_series_total');
});
