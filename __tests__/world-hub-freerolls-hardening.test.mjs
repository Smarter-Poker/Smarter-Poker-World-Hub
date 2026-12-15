import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  fetchLiveCommanderFreerolls,
  sanitizeWinnerSpotlight,
} from '../pages/api/freerolls/live.js';
import {
  fetchMyFreerollsProgress,
} from '../pages/api/freerolls/my-progress.js';
import {
  createFreerollsCalendarHandler,
} from '../pages/api/calendar/freerolls.ics.js';
import {
  buildFreerollsIcs,
} from '../src/lib/poker-near-me/calendarExport.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(name, value) {
      this.headers[name] = value;
      return this;
    },
    getHeader(name) {
      return this.headers[name];
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
    end() {
      return this;
    },
  };
}

function createPaginatingFakeSupabase({
  freerolls = [],
  venues = [],
  qualifications = [],
  attendance = [],
} = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      const record = {
        table,
        selectCols: null,
        filters: [],
        orders: [],
        limitVal: null,
        rangeVal: null,
      };
      calls.push(record);

      const builder = {
        select(cols) {
          record.selectCols = cols;
          return builder;
        },
        eq(col, val) {
          record.filters.push({ op: 'eq', col, val });
          return builder;
        },
        in(col, vals) {
          record.filters.push({ op: 'in', col, vals });
          return builder;
        },
        not(col, op, val) {
          record.filters.push({ op: 'not', col, subOp: op, val });
          return builder;
        },
        order(col, opts) {
          record.orders.push({ col, opts });
          return builder;
        },
        limit(n) {
          record.limitVal = n;
          return builder;
        },
        range(fromIdx, toIdx) {
          record.rangeVal = [fromIdx, toIdx];
          return builder;
        },
        then(resolve, reject) {
          let rows = [];
          if (table === 'commander_freerolls') rows = [...freerolls];
          else if (table === 'poker_venues') rows = [...venues];
          else if (table === 'commander_freeroll_qualifications') rows = [...qualifications];
          else if (table === 'commander_freeroll_attendance') rows = [...attendance];

          for (const f of record.filters) {
            if (f.op === 'eq') {
              rows = rows.filter((r) => r[f.col] === f.val);
            } else if (f.op === 'in') {
              const allowed = new Set(f.vals);
              rows = rows.filter((r) => allowed.has(r[f.col]));
            } else if (f.op === 'not' && f.subOp === 'is' && f.val === null) {
              rows = rows.filter((r) => r[f.col] != null);
            }
          }

          for (const ord of record.orders) {
            const asc = ord.opts?.ascending !== false;
            rows.sort((a, b) => {
              const av = a[ord.col] ?? '';
              const bv = b[ord.col] ?? '';
              if (av < bv) return asc ? -1 : 1;
              if (av > bv) return asc ? 1 : -1;
              return 0;
            });
          }

          if (record.rangeVal) {
            const [fromIdx, toIdx] = record.rangeVal;
            rows = rows.slice(fromIdx, toIdx + 1);
          } else if (typeof record.limitVal === 'number') {
            rows = rows.slice(0, record.limitVal);
          }

          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        },
      };

      return builder;
    },
  };
}

test('sanitizeWinnerSpotlight parses Commander buildWinnerSpotlightRecap schema and preserves legacy aliases', () => {
  const commanderRecapFr = {
    id: 'fr-cmd-recap',
    venue_id: 101,
    name: 'December $25K Finale',
    scheduled_date: '2026-12-10T19:00:00Z',
    prize_pool: 25000,
    progressive_pool_accrued: 1500,
    winner_recap_payload: {
      winners_summary: [
        { finish_position: 1, display_name: 'Jordan Rivera', payout_amount: 8500 },
        { finish_position: 2, player_name: 'Sam Patel', payout_amount: 5200 },
        { finish_position: 3, display_name: 'Alex Kim', payout_amount: 3400 },
      ],
      champion_payout: 8500,
      total_field: 142,
      generated_at: '2026-12-11T04:15:00Z',
      headline: 'Jordan Rivera Captures December Finale',
    },
  };

  const spotlight = sanitizeWinnerSpotlight(commanderRecapFr, { id: 101, slug: 'tch-austin', name: 'TCH Austin' });
  assert.ok(spotlight);
  assert.equal(spotlight.champion_name, 'Jordan Rivera');
  assert.equal(spotlight.winning_payout, 8500);
  assert.equal(spotlight.entrants_count, 142);
  assert.equal(spotlight.completed_at, '2026-12-11T04:15:00Z');
  assert.deepEqual(spotlight.top_finishers, [
    { place: 1, player_name: 'Jordan Rivera', payout: 8500 },
    { place: 2, player_name: 'Sam Patel', payout: 5200 },
    { place: 3, player_name: 'Alex Kim', payout: 3400 },
  ]);

  // Legacy alias compatibility
  const legacyFr = {
    id: 'fr-legacy-recap',
    venue_id: 101,
    name: 'Legacy Event',
    scheduled_date: '2026-11-01T19:00:00Z',
    prize_pool: 5000,
    winner_recap_payload: {
      champion_name: 'Legacy Champ',
      first_place_prize: 2000,
      entrants_count: 60,
      completed_at: '2026-11-02T01:00:00Z',
      winners: [{ place: 1, name: 'Legacy Champ', prize: 2000 }],
    },
  };
  const legacySpotlight = sanitizeWinnerSpotlight(legacyFr, null);
  assert.equal(legacySpotlight.champion_name, 'Legacy Champ');
  assert.equal(legacySpotlight.winning_payout, 2000);
  assert.equal(legacySpotlight.entrants_count, 60);
  assert.equal(legacySpotlight.completed_at, '2026-11-02T01:00:00Z');
});

test('/api/freerolls/live paginates qualified_count past 1000 rows via .range() and returns duration_hours', async () => {
  const qualifications = [];
  for (let i = 0; i < 1250; i += 1) {
    qualifications.push({
      id: `q-${i}`,
      freeroll_id: 'fr-big-field',
      is_qualified: true,
      is_alternate: false,
    });
  }

  const fakeDb = createPaginatingFakeSupabase({
    venues: [
      { id: 101, name: 'Big Room', city: 'Austin', state: 'TX', slug: 'big-room', is_active: true, is_suppressed: false },
    ],
    freerolls: [
      {
        id: 'fr-big-field',
        venue_id: 101,
        name: 'Mega Qualifier',
        scheduled_date: '2026-12-30T18:00:00Z',
        prize_pool: 50000,
        progressive_pool_accrued: 0,
        status: 'qualifying',
        is_public: true,
        settings: { tournament_config: { duration_hours: 6.5 } },
      },
      {
        id: 'fr-settings-dur',
        venue_id: 101,
        name: 'Fallback Duration Event',
        scheduled_date: '2026-12-31T18:00:00Z',
        prize_pool: 5000,
        progressive_pool_accrued: 0,
        status: 'upcoming',
        is_public: true,
        settings: { duration_hours: 3 },
      },
    ],
    qualifications,
  });

  const result = await fetchLiveCommanderFreerolls({}, { getSupabase: () => fakeDb });
  assert.equal(result.freerolls.length, 2);
  assert.equal(result.freerolls[0].qualified_count, 1250, 'must paginate past 1000-row PostgREST cap');
  assert.equal(result.freerolls[0].duration_hours, 6.5);
  assert.equal(result.freerolls[1].duration_hours, 3);

  const qualCalls = fakeDb.calls.filter((c) => c.table === 'commander_freeroll_qualifications');
  assert.equal(qualCalls.length, 2, 'must issue 2 ranged pages for 1250 rows');
  assert.deepEqual(qualCalls[0].rangeVal, [0, 999]);
  assert.deepEqual(qualCalls[1].rangeVal, [1000, 1999]);
});

test('/api/freerolls/my-progress returns self-scoped alternate_call_active without leaking other players, plus feeder & chip fields', async () => {
  const selfUserId = 'user-self-1';
  const otherUserId = 'user-other-99';

  const fakeDb = createPaginatingFakeSupabase({
    venues: [
      { id: 101, name: 'Austin Room', city: 'Austin', state: 'TX', slug: 'austin-room', is_active: true, is_suppressed: false },
    ],
    freerolls: [
      {
        id: 'fr-self-called',
        venue_id: 101,
        name: 'Self Called Alternate Event',
        status: 'running',
        scheduled_date: '2026-12-20T18:00:00Z',
        prize_pool: 5000,
        feeder_target_freeroll_id: 'fr-championship-final',
        alternate_call_state: {
          active: true,
          player_id: selfUserId,
          player_name: 'Self Player',
          expires_at: '2026-12-20T18:15:00Z',
        },
      },
      {
        id: 'fr-other-called',
        venue_id: 101,
        name: 'Other Player Called Event',
        status: 'running',
        scheduled_date: '2026-12-21T18:00:00Z',
        prize_pool: 8000,
        feeder_target_freeroll_id: null,
        alternate_call_state: {
          active: true,
          player_id: otherUserId,
          player_name: 'Secret Other Player',
          expires_at: '2026-12-21T18:15:00Z',
        },
      },
    ],
    qualifications: [
      {
        id: 'q-self-1',
        freeroll_id: 'fr-self-called',
        player_id: selfUserId,
        is_qualified: true,
        is_alternate: true,
        starting_chips: 10000,
        bonus_chips: 1500,
        advanced_to_freeroll_id: 'fr-championship-final',
        updated_at: '2026-12-20T17:00:00Z',
      },
      {
        id: 'q-self-2',
        freeroll_id: 'fr-other-called',
        player_id: selfUserId,
        is_qualified: true,
        is_alternate: true,
        starting_chips: 5000,
        bonus_chips: 0,
        advanced_to_freeroll_id: null,
        updated_at: '2026-12-20T16:00:00Z',
      },
    ],
    attendance: [],
  });

  const result = await fetchMyFreerollsProgress(selfUserId, { getSupabase: () => fakeDb });
  assert.equal(result.freerolls.length, 2);

  const [selfCalled, otherCalled] = result.freerolls;
  assert.equal(selfCalled.freeroll_id, 'fr-self-called');
  assert.equal(selfCalled.alternate_call_active, true);
  assert.equal(selfCalled.alternate_call_expires_at, '2026-12-20T18:15:00Z');
  assert.equal(selfCalled.feeder_target_freeroll_id, 'fr-championship-final');
  assert.equal(selfCalled.advanced_to_freeroll_id, 'fr-championship-final');
  assert.equal(selfCalled.starting_chips, 10000);
  assert.equal(selfCalled.bonus_chips, 1500);

  assert.equal(otherCalled.freeroll_id, 'fr-other-called');
  assert.equal(otherCalled.alternate_call_active, false, 'must never report active for another player');
  assert.equal(otherCalled.alternate_call_expires_at, null, 'must never leak another player expiry');

  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes('Secret Other Player'), false, 'must never leak another player name');
  assert.equal(serialized.includes(otherUserId), false, 'must never leak another player_id');
});

test('calendarExport.mjs & /api/calendar/freerolls.ics honor duration_hours, venue-scoped includeDailyOnline=false, and lowered Cache-Control', async () => {
  const venueIcs = buildFreerollsIcs({
    includeDailyOnline: false,
    calendarName: 'Austin Poker Room Freerolls | Smarter.Poker',
    liveFreerolls: [
      {
        id: 'fr-dur-1',
        name: 'Six Hour Deepstack',
        scheduled_date: '2026-12-28T18:00:00.000Z',
        duration_hours: 6,
        venue: { id: 101, name: 'Austin Poker Room', city: 'Austin', state: 'TX' },
      },
    ],
  });
  assert.match(venueIcs, /X-WR-CALNAME:Austin Poker Room Freerolls \| Smarter\.Poker/);
  assert.equal((venueIcs.match(/BEGIN:VEVENT/g) || []).length, 1, 'includeDailyOnline:false omits daily online VEVENTs');
  assert.match(venueIcs, /DTSTART:20261228T180000Z\r\nDTEND:20261229T000000Z\r\n/);

  // Venue-scoped request via handler
  const handler = createFreerollsCalendarHandler({
    fetchLive: async () => ({
      freerolls: [
        {
          id: 'fr-v-99',
          venue_id: 99,
          name: 'Club 99 Monthly',
          scheduled_date: '2026-12-29T20:00:00.000Z',
          duration_hours: 5,
          venue: { id: 99, name: 'Club 99', city: 'Dallas', state: 'TX' },
        },
      ],
    }),
  });
  const venueRes = createMockRes();
  await handler({ method: 'GET', query: { venue_id: '99' } }, venueRes);
  assert.equal(venueRes.statusCode, 200);
  assert.equal(venueRes.headers['Cache-Control'], 'public, s-maxage=300, stale-while-revalidate=900');
  assert.match(venueRes.body, /X-WR-CALNAME:Club 99 Freerolls \| Smarter\.Poker/);
  assert.equal((venueRes.body.match(/BEGIN:VEVENT/g) || []).length, 1);
  assert.doesNotMatch(venueRes.body, /Morning Free Buy \(NLH\)/);

  // Default (global) request uses 300s/900s Cache-Control and includes daily online events
  const globalRes = createMockRes();
  await handler({ method: 'GET', query: {} }, globalRes);
  assert.equal(globalRes.statusCode, 200);
  assert.equal(globalRes.headers['Cache-Control'], 'public, s-maxage=300, stale-while-revalidate=900');
  assert.match(globalRes.body, /Morning Free Buy \(NLH\)/);

  // Failed live fetch lowers Cache-Control to public, s-maxage=60
  const failingHandler = createFreerollsCalendarHandler({
    fetchLive: async () => {
      throw new Error('simulated_db_down');
    },
  });
  const failRes = createMockRes();
  await failingHandler({ method: 'GET', query: {} }, failRes);
  assert.equal(failRes.statusCode, 200);
  assert.equal(failRes.headers['Cache-Control'], 'public, s-maxage=60');
});

test('pages/freerolls.js & LiveClubFreerollsBanner.jsx enforce QR SVG, sponsor ROI beacons, auth/error recovery, and #SMARTERDESIGN laws', () => {
  const pageSrc = read('pages/freerolls.js');
  const bannerSrc = read('src/components/poker-near-me/LiveClubFreerollsBanner.jsx');

  // Inline deterministic QR SVG (zero external QR image URLs) + fallback <code>
  assert.match(pageSrc, /qrcode\/lib\/core\/qrcode\.js/);
  assert.match(pageSrc, /data-testid="wh-qr-pass-svg"/);
  assert.match(pageSrc, /\{card\.qr_payload\}/);
  assert.doesNotMatch(pageSrc, /api\.qrserver\.com|chart\.googleapis\.com\/chart/i);

  // Sponsor ROI beacons on both pages/freerolls.js and LiveClubFreerollsBanner.jsx
  for (const [label, src] of [['pages/freerolls.js', pageSrc], ['LiveClubFreerollsBanner.jsx', bannerSrc]]) {
    assert.match(src, /\/api\/commander\/freerolls\/\$\{encodeURIComponent\([^)]+\)\}\/sponsor-metric/, `${label} must POST sponsor-metric`);
    assert.match(src, /metric:\s*'impression'|'impression'/, `${label} must fire impression beacon`);
    assert.match(src, /'click'/, `${label} must fire click beacon`);
    assert.match(src, /keepalive:\s*true/, `${label} must pass keepalive:true on click beacon`);
    assert.match(src, /rel="noopener noreferrer"/, `${label} must secure sponsor outbound link`);
  }

  // Auth session refresh + explicit error/retry states (no false empty states)
  assert.match(pageSrc, /getFreshAccessToken/);
  assert.match(pageSrc, /supabase\.auth\.onAuthStateChange/);
  assert.match(pageSrc, /supabase\.auth\.refreshSession/);
  assert.match(pageSrc, /data-testid="wh-my-freerolls-session-expired"/);
  assert.match(pageSrc, /data-testid="wh-my-freerolls-error"/);
  assert.match(pageSrc, /data-testid="live-freerolls-error-banner"/);
  assert.match(pageSrc, /data-testid="live-freerolls-retry-btn"/);

  // Alternate call alert, feeder/advanced pill, attendance & RSVP badges
  assert.match(pageSrc, /On The Clock: Report To Podium/);
  assert.match(pageSrc, /card\.alternate_call_active/);
  assert.match(pageSrc, /card\.advanced_to_freeroll_id/);
  assert.match(pageSrc, /card\.feeder_target_freeroll_id/);
  assert.match(pageSrc, /card\.checked_in/);
  assert.match(pageSrc, /card\.rsvp_status/);

  // Hero calendar links, buildFreerollGoogleCalendarUrl, no literal \', no backgroundColor gradient
  assert.doesNotMatch(pageSrc, /\/api\/seo\/series-calendar\?slug=freerolls/);
  assert.match(pageSrc, /href="\/api\/calendar\/freerolls\.ics"/);
  assert.match(pageSrc, /href="webcal:\/\/smarter\.poker\/api\/calendar\/freerolls\.ics"/);
  assert.match(pageSrc, /buildFreerollGoogleCalendarUrl\(\)/);
  assert.doesNotMatch(pageSrc, /%242%2C000|\$2,000/);
  assert.doesNotMatch(pageSrc, /No-Limit Hold\\'Em|Today\\'S/);
  assert.doesNotMatch(pageSrc, /backgroundColor:\s*'linear-gradient/);

  // #SMARTERDESIGN strict checks: zero em-dashes, zero banned gold hex colors
  assert.equal(pageSrc.includes('\u2014'), false, 'zero em-dashes in pages/freerolls.js');
  assert.equal(bannerSrc.includes('\u2014'), false, 'zero em-dashes in LiveClubFreerollsBanner.jsx');
  assert.doesNotMatch(pageSrc, /#F59E0B|#FBBF24|#D97706|#EAB308|#FFD700|rgba\(\s*245\s*,\s*158\s*,\s*11/i);
  assert.doesNotMatch(bannerSrc, /#F59E0B|#FBBF24|#D97706|#EAB308|#FFD700|rgba\(\s*245\s*,\s*158\s*,\s*11/i);
});
