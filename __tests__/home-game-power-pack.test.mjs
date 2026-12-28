import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BUILT_IN_EMBLEMS,
  QUICK_GAME_PRESETS,
  computeChipSettlement,
  normalizeHouseRules,
  formatHouseRulesLines,
  buildHomeGameOgSvg,
  buildGroupCalendarFeed,
  readAttributionSource,
  loadDeskDisplayPrefs,
  saveDeskDisplayPrefs,
} from '../src/lib/home-games/powerPack.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('non-cash chip settlement computes exact totals, discrepancies, and minimum-transfer reconciliation', () => {
  const balanced = computeChipSettlement([
    { user_id: 'u1', player_name: 'Ana', starting_chips: 5000, rebuy_count: 1, rebuy_chips: 5000, final_chips: 14000 },
    { user_id: 'u2', player_name: 'Ben', starting_chips: 5000, rebuy_count: 0, rebuy_chips: 0, final_chips: 2000 },
    { user_id: 'u3', player_name: 'Cal', starting_chips: 5000, rebuy_count: 0, rebuy_chips: 0, final_chips: 4000 },
  ]);
  assert.equal(balanced.totalIn, 20000);
  assert.equal(balanced.totalOut, 20000);
  assert.equal(balanced.discrepancy, 0);
  assert.equal(balanced.balanced, true);
  assert.deepEqual(balanced.transfers, [
    { from: 'Ben', to: 'Ana', chips: 3000 },
    { from: 'Cal', to: 'Ana', chips: 1000 },
  ]);

  const off = computeChipSettlement([
    { user_id: 'u1', player_name: 'Ana', starting_chips: 5000, rebuy_chips: 0, final_chips: 6200 },
  ]);
  assert.equal(off.balanced, false);
  assert.equal(off.discrepancy, 1200);
});

test('structured house rules sanitize inputs to allowlisted toggles, presets, and roll-call hours', () => {
  const clean = normalizeHouseRules({
    straddles: true,
    bomb_pots: 1,
    payout_preset: 'top_3_50_30_20',
    rebuy_cutoff_level: 6,
    roll_call_hours: 24,
    address: '123 Main St',
  });
  assert.equal(clean.straddles, true);
  assert.equal(clean.bomb_pots, true);
  assert.equal(clean.payout_preset, 'top_3_50_30_20');
  assert.equal(clean.rebuy_cutoff_level, 6);
  assert.equal(clean.roll_call_hours, 24);
  assert.equal('address' in clean, false);

  const fallback = normalizeHouseRules({ payout_preset: 'invalid', roll_call_hours: 99, rebuy_cutoff_level: -5 });
  assert.equal(fallback.payout_preset, 'cash_no_payout');
  assert.equal(fallback.roll_call_hours, 0);
  assert.equal(fallback.rebuy_cutoff_level, 0);

  const lines = formatHouseRulesLines(clean);
  assert.ok(lines.includes('Straddles Allowed'));
  assert.ok(lines.includes('Roll Call · 24 Hours Before Start'));
});

test('built-in emblems and quick presets use only #SMARTERDESIGN hues and valid data URLs', () => {
  assert.equal(BUILT_IN_EMBLEMS.length, 6);
  for (const e of BUILT_IN_EMBLEMS) {
    assert.ok(e.dataUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
    assert.doesNotMatch(e.dataUrl, /#(ff0|ffd|a855|ec48|f59e)/i);
  }
  assert.equal(QUICK_GAME_PRESETS.length, 3);
});

test('dynamic OG SVG escapes XML and never leaks street addresses, and webcal feed excludes cancelled games', () => {
  const svg = buildHomeGameOgSvg({
    name: 'Midway <Club> & Friends',
    area: 'Oak Lawn, IL',
    schedule: '2026-12-30 · 19:00',
    stakes: 'NLHE · 1/2',
    openSeats: 3,
  });
  assert.match(svg, /Midway &lt;Club&gt; &amp; Friends/);
  assert.match(svg, /3 Seats Open/);
  assert.match(svg, /General Area Only/);

  const ics = buildGroupCalendarFeed({
    group: { id: 'g1', slug: 'midway', name: 'Midway Club', city: 'Oak Lawn', state: 'IL' },
    events: [
      { id: 'e1', title: 'Friday Night', scheduled_date: '2026-12-30', start_time: '19:00', status: 'scheduled', game_type: 'nlhe', stakes: '1/2' },
      { id: 'e2', title: 'Cancelled Night', scheduled_date: '2026-12-31', start_time: '19:00', status: 'cancelled' },
    ],
  });
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /SUMMARY:Friday Night/);
  assert.doesNotMatch(ics, /Cancelled Night/);
  assert.match(ics, /LOCATION:Oak Lawn  IL|LOCATION:Oak Lawn IL/);
});

test('attribution parser maps aliases safely and display prefs persist without throwing', () => {
  assert.equal(readAttributionSource('?src=qr'), 'qr_poster');
  assert.equal(readAttributionSource('?utm_source=saved_search_alert'), 'saved_search_alert');
  assert.equal(readAttributionSource('', 'https://smarter.poker/hub/poker-near-me/venues'), 'pnm_directory');
  assert.equal(readAttributionSource('?src=evil_script'), 'direct');

  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  saveDeskDisplayPrefs({ dark: true, large: true }, store);
  assert.deepEqual(loadDeskDisplayPrefs(store), { dark: true, large: true });
});

test('public OG and webcal routes enforce private no-store caching and hide private/paused listings', () => {
  for (const file of [
    'pages/api/public/home-games/[slug]/og.js',
    'pages/api/public/home-games/[slug]/calendar.ics.js',
  ]) {
    const src = read(file);
    assert.match(src, /Cache-Control.*private, no-store/);
    assert.match(src, /home_listing\?\.paused/);
    assert.match(src, /group\.is_private/);
    assert.match(src, /X-Robots-Tag.*noindex, nofollow/);
  }
});
