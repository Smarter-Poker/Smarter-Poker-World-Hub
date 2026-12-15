import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import myProgressDefaultHandler, {
  computeFreerollBadges,
  computePctComplete,
  createMyFreerollsProgressHandler,
  fetchMyFreerollsProgress,
} from '../pages/api/freerolls/my-progress.js';
import {
  createLiveFreerollsHandler,
  fetchLiveCommanderFreerolls,
  sanitizeWinnerSpotlight,
} from '../pages/api/freerolls/live.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    headersSent: false,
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
      this.headersSent = true;
      return this;
    },
    end() {
      this.headersSent = true;
      return this;
    },
  };
}

function createFakeSupabase({
  authUser = null,
  authError = null,
  freerolls = [],
  venues = [],
  qualifications = [],
  attendance = [],
  errorOnTable = null,
} = {}) {
  const calls = [];

  return {
    calls,
    auth: {
      async getUser(token) {
        calls.push({ table: 'auth.getUser', token });
        if (authError || !authUser) {
          return { data: { user: null }, error: authError || { message: 'invalid_token' } };
        }
        return { data: { user: authUser }, error: null };
      },
    },
    from(table) {
      const record = {
        table,
        selectCols: null,
        filters: [],
        orders: [],
        limitVal: null,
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
        then(resolve, reject) {
          if (errorOnTable === table) {
            return Promise.resolve({ data: null, error: { message: `simulated_${table}_error` } }).then(resolve, reject);
          }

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

          if (typeof record.limitVal === 'number') {
            rows = rows.slice(0, record.limitVal);
          }

          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        },
      };

      return builder;
    },
  };
}

test('/api/freerolls/my-progress rejects non-GET with 405 and requires valid Bearer JWT (401 + private, no-store)', async () => {
  const resMethod = createMockRes();
  await myProgressDefaultHandler({ method: 'POST', headers: {} }, resMethod);
  assert.equal(resMethod.statusCode, 405);
  assert.equal(resMethod.headers.Allow, 'GET');
  assert.equal(resMethod.headers['Cache-Control'], 'private, no-store');

  // Missing Authorization header -> 401
  const resNoAuth = createMockRes();
  await myProgressDefaultHandler({ method: 'GET', headers: {} }, resNoAuth);
  assert.equal(resNoAuth.statusCode, 401);
  assert.equal(resNoAuth.headers['Cache-Control'], 'private, no-store');
  assert.equal(resNoAuth.body.success, false);

  // Invalid Bearer token -> 401
  const fakeDb = createFakeSupabase({ authUser: null });
  const handler = createMyFreerollsProgressHandler({ getSupabase: () => fakeDb });
  const resInvalid = createMockRes();
  await handler({ method: 'GET', headers: { authorization: 'Bearer expired-token' } }, resInvalid);
  assert.equal(resInvalid.statusCode, 401);
  assert.equal(resInvalid.headers['Cache-Control'], 'private, no-store');
});

test('/api/freerolls/my-progress never falls back to NEXT_PUBLIC_SUPABASE_ANON_KEY when service role key is absent', async () => {
  const savedKeys = ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_URL'];
  const backup = Object.fromEntries(savedKeys.map((k) => [k, process.env[k]]));
  for (const k of savedKeys) delete process.env[k];
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-must-never-be-used';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://offline.invalid';

  try {
    const res = createMockRes();
    await myProgressDefaultHandler(
      { method: 'GET', headers: { authorization: 'Bearer some-valid-looking-jwt' } },
      res
    );
    assert.equal(res.statusCode, 503);
    assert.equal(res.headers['Cache-Control'], 'private, no-store');
    assert.equal(res.body.success, false);
  } finally {
    for (const k of savedKeys) {
      if (backup[k] === undefined) delete process.env[k];
      else process.env[k] = backup[k];
    }
  }
});

test('/api/freerolls/my-progress aggregates cross-club progress, seat draws, QR payload, attendance, and player badges', async () => {
  const userId = 'player-uuid-42';
  const venues = [
    {
      id: 101,
      name: 'Texas Card House Austin',
      city: 'Austin',
      state: 'TX',
      slug: 'texas-card-house-austin',
      logo_url: 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/101.png',
      address: '13376 Research Blvd',
      source: 'scraped',
      data_quality: 'scraped_verified',
      is_active: true,
      is_suppressed: false,
    },
    {
      id: 202,
      name: 'Lodge Card Club Round Rock',
      city: 'Round Rock',
      state: 'TX',
      slug: 'lodge-card-club-round-rock',
      logo_url: 'https://unmirrored-third-party.example/bad.png',
      address: '999 Private Home Ln',
      source: 'self_registration',
      data_quality: 'unverified',
      is_active: true,
      is_suppressed: false,
    },
  ];

  const freerolls = [
    {
      id: 'fr-active-1',
      venue_id: 101,
      name: 'Austin $15K Monthly',
      qualification_type: 'cash_hours',
      qualification_threshold: 25,
      qualification_period: 'monthly',
      scheduled_date: '2026-12-28T19:00:00Z',
      prize_pool: 15000,
      progressive_pool_accrued: 500,
      status: 'qualifying',
      is_public: true,
    },
    {
      id: 'fr-active-2',
      venue_id: 202,
      name: 'Round Rock Points Finale',
      qualification_type: 'tournament_points',
      qualification_threshold: 200,
      qualification_period: 'weekly',
      scheduled_date: '2026-12-26T20:00:00Z',
      prize_pool: 5000,
      progressive_pool_accrued: 250,
      status: 'upcoming',
      is_public: true,
    },
    // Completed historical qualifications count toward badges
    { id: 'fr-past-1', venue_id: 101, name: 'Past 1', status: 'completed', prize_pool: 1000, progressive_pool_accrued: 0 },
    { id: 'fr-past-2', venue_id: 101, name: 'Past 2', status: 'completed', prize_pool: 1000, progressive_pool_accrued: 0 },
    { id: 'fr-past-3', venue_id: 202, name: 'Past 3', status: 'completed', prize_pool: 1000, progressive_pool_accrued: 0 },
    { id: 'fr-past-4', venue_id: 202, name: 'Past 4', status: 'completed', prize_pool: 1000, progressive_pool_accrued: 0 },
  ];

  const qualifications = [
    {
      id: 'q-1',
      freeroll_id: 'fr-active-1',
      player_id: userId,
      hours_logged: 26,
      points_earned: 0,
      is_qualified: true,
      is_alternate: false,
      rsvp_status: 'confirmed',
      seat_draw_table: 7,
      seat_draw_seat: 4,
      streak_weeks: 4,
      ironman_bonus_chips: 2000,
      referral_bonus_chips: 500,
      updated_at: '2026-12-15T00:00:00Z',
    },
    {
      id: 'q-2',
      freeroll_id: 'fr-active-2',
      player_id: userId,
      hours_logged: 0,
      points_earned: 150,
      is_qualified: false,
      is_alternate: false,
      rsvp_status: 'pending',
      seat_draw_table: null,
      seat_draw_seat: null,
      streak_weeks: 1,
      ironman_bonus_chips: 0,
      referral_bonus_chips: 0,
      updated_at: '2026-12-14T00:00:00Z',
    },
    { id: 'q-p1', freeroll_id: 'fr-past-1', player_id: userId, is_qualified: true, streak_weeks: 2, updated_at: '2026-11-01T00:00:00Z' },
    { id: 'q-p2', freeroll_id: 'fr-past-2', player_id: userId, is_qualified: true, streak_weeks: 1, updated_at: '2026-10-01T00:00:00Z' },
    { id: 'q-p3', freeroll_id: 'fr-past-3', player_id: userId, is_qualified: true, streak_weeks: 1, updated_at: '2026-09-01T00:00:00Z' },
    { id: 'q-p4', freeroll_id: 'fr-past-4', player_id: userId, is_qualified: true, streak_weeks: 1, updated_at: '2026-08-01T00:00:00Z' },
  ];

  const attendance = [
    { id: 'att-1', qualification_id: 'q-1', freeroll_id: 'fr-active-1', checked_in_at: '2026-12-28T18:30:00Z', status: 'checked_in' },
  ];

  const fakeDb = createFakeSupabase({
    authUser: { id: userId },
    venues,
    freerolls,
    qualifications,
    attendance,
  });

  const handler = createMyFreerollsProgressHandler({ getSupabase: () => fakeDb });
  const res = createMockRes();
  await handler({ method: 'GET', headers: { authorization: 'Bearer valid-jwt-token' } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Cache-Control'], 'private, no-store');
  assert.equal(res.body.success, true);

  const { freerolls: cards, badges, summary } = res.body.data;
  assert.equal(cards.length, 2, 'only active freerolls returned in active cards list');

  // Ordered by scheduled_date ASC: fr-active-2 (Dec 26) before fr-active-1 (Dec 28)
  const [first, second] = cards;
  assert.equal(first.freeroll_id, 'fr-active-2');
  assert.equal(first.venue_name, 'Lodge Card Club Round Rock');
  assert.equal(first.venue_logo_url, null, 'unmirrored third-party logo stripped');
  assert.equal(first.effective_prize_pool, 5250);
  assert.equal(first.points_earned, 150);
  assert.equal(first.threshold, 200);
  assert.equal(first.pct_complete, 75);
  assert.equal(first.is_qualified, false);
  assert.equal(first.qr_payload, `FREEROLL:fr-active-2:${userId}`);
  assert.equal(first.public_standings_url, '/commander/freerolls/public/fr-active-2');

  assert.equal(second.freeroll_id, 'fr-active-1');
  assert.equal(second.venue_name, 'Texas Card House Austin');
  assert.equal(second.venue_city, 'Austin');
  assert.equal(second.venue_state, 'TX');
  assert.equal(second.effective_prize_pool, 15500);
  assert.equal(second.pct_complete, 100);
  assert.equal(second.is_qualified, true);
  assert.equal(second.seat_draw_table, 7);
  assert.equal(second.seat_draw_seat, 4);
  assert.equal(second.streak_weeks, 4);
  assert.equal(second.ironman_bonus_chips, 2000);
  assert.equal(second.referral_bonus_chips, 500);
  assert.equal(second.checked_in, true);
  assert.equal(second.qr_payload, `FREEROLL:fr-active-1:${userId}`);

  // All 3 player badges earned
  assert.deepEqual(
    badges.map((b) => b.label),
    ['Ironman Streak', 'Multi-Club Qualifier', 'Freeroll Regular']
  );
  assert.equal(summary.total_qualified, 5);
  assert.equal(summary.qualified_venue_count, 2);
  assert.equal(summary.max_streak_weeks, 4);

  // Helper unit checks
  assert.equal(computePctComplete({ is_qualified: true }, { qualification_threshold: 25 }), 100);
  assert.equal(computeFreerollBadges({ maxStreakWeeks: 2, qualifiedVenueCount: 1, totalQualified: 4 }).length, 0);
});

test('/api/freerolls/my-progress chunks .in(...) queries into batches of <= 100', async () => {
  const userId = 'player-batch-test';
  const qualifications = [];
  const freerolls = [];
  for (let i = 1; i <= 125; i += 1) {
    qualifications.push({
      id: `q-${i}`,
      freeroll_id: `fr-${i}`,
      player_id: userId,
      hours_logged: 10,
      is_qualified: true,
      updated_at: '2026-12-15T00:00:00Z',
    });
    freerolls.push({
      id: `fr-${i}`,
      venue_id: i,
      name: `Event ${i}`,
      status: 'qualifying',
      prize_pool: 1000,
      progressive_pool_accrued: 0,
      scheduled_date: '2026-12-28T19:00:00Z',
    });
  }

  const fakeDb = createFakeSupabase({
    authUser: { id: userId },
    qualifications,
    freerolls,
    venues: [],
    attendance: [],
  });

  const result = await fetchMyFreerollsProgress(userId, { getSupabase: () => fakeDb });
  assert.equal(result.freerolls.length, 125);

  const inCalls = fakeDb.calls.filter((c) => c.filters?.some((f) => f.op === 'in'));
  assert.ok(inCalls.length >= 6, '125 items across freerolls, venues, attendance must split into 2 batches each');
  for (const call of inCalls) {
    for (const f of call.filters.filter((x) => x.op === 'in')) {
      assert.ok(f.vals.length <= 100, `every .in() chunk must be <= 100 (got ${f.vals.length} on ${call.table})`);
    }
  }
});

test('/api/freerolls/live surfaces up to 6 recent completed winner_spotlights and sponsor metrics', async () => {
  const venues = [
    {
      id: 101,
      name: 'Texas Card House Austin',
      city: 'Austin',
      state: 'TX',
      slug: 'texas-card-house-austin',
      is_active: true,
      is_suppressed: false,
    },
    {
      id: 303,
      name: 'Suppressed Room',
      city: 'Dallas',
      state: 'TX',
      slug: 'suppressed-room',
      is_active: false,
      is_suppressed: true,
    },
  ];

  const completedSpotlights = Array.from({ length: 8 }, (_, idx) => ({
    id: `fr-champ-${idx + 1}`,
    venue_id: 101,
    name: `Monthly Championship #${idx + 1}`,
    scheduled_date: `2026-12-0${idx + 1}T19:00:00Z`,
    prize_pool: 10000,
    progressive_pool_accrued: 500,
    status: 'completed',
    is_public: true,
    winner_recap_payload: {
      champion_name: `Champ ${idx + 1}`,
      first_place_prize: 3500 + idx * 100,
      entrants_count: 84,
      headline: `Took Down Monthly Championship #${idx + 1}`,
    },
  }));

  const freerolls = [
    {
      id: 'fr-live-1',
      venue_id: 101,
      name: 'Active December Qualifier',
      qualification_type: 'cash_hours',
      qualification_threshold: 20,
      scheduled_date: '2026-12-29T19:00:00Z',
      prize_pool: 12000,
      progressive_pool_accrued: 800,
      status: 'qualifying',
      is_public: true,
      sponsor_impressions: 420,
      sponsor_clicks: 37,
      settings: {},
    },
    ...completedSpotlights,
    {
      id: 'fr-suppressed-champ',
      venue_id: 303,
      name: 'Suppressed Venue Champ',
      scheduled_date: '2026-12-14T19:00:00Z',
      prize_pool: 5000,
      status: 'completed',
      is_public: true,
      winner_recap_payload: { champion_name: 'Should Not Appear' },
    },
    {
      id: 'fr-null-recap',
      venue_id: 101,
      name: 'No Recap Event',
      scheduled_date: '2026-12-14T19:00:00Z',
      prize_pool: 5000,
      status: 'completed',
      is_public: true,
      winner_recap_payload: null,
    },
  ];

  const fakeDb = createFakeSupabase({ freerolls, venues, qualifications: [] });
  const handler = createLiveFreerollsHandler({ getSupabase: () => fakeDb });
  const res = createMockRes();
  await handler({ method: 'GET', query: {}, headers: {}, url: '/api/freerolls/live' }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.freerolls.length, 1);
  assert.equal(res.body.data.freerolls[0].sponsor_impressions, 420);
  assert.equal(res.body.data.freerolls[0].sponsor_clicks, 37);

  const spotlights = res.body.data.winner_spotlights;
  assert.equal(spotlights.length, 6, 'capped at 6 recent completed winner spotlights');
  assert.equal(spotlights[0].id, 'fr-champ-8', 'ordered most-recent scheduled_date DESC');
  assert.equal(spotlights[0].champion_name, 'Champ 8');
  assert.equal(spotlights[0].winning_payout, 4200);
  assert.equal(spotlights[0].entrants_count, 84);
  assert.equal(spotlights[0].public_standings_url, '/commander/freerolls/public/fr-champ-8');
  assert.equal(spotlights.some((s) => s.id === 'fr-suppressed-champ'), false);
  assert.equal(sanitizeWinnerSpotlight({ winner_recap_payload: null }), null);

  // Verify direct fetchLiveCommanderFreerolls also returns winner_spotlights
  const direct = await fetchLiveCommanderFreerolls({}, { getSupabase: () => fakeDb });
  assert.equal(direct.winner_spotlights.length, 6);
});

test('pages/freerolls.js wires My Free Rolls dashboard, Winner Spotlights, and #SMARTERDESIGN laws', () => {
  const pageSrc = read('pages/freerolls.js');
  assert.match(pageSrc, /\/api\/freerolls\/my-progress/);
  assert.match(pageSrc, /data-testid="wh-my-freerolls-section"/);
  assert.match(pageSrc, /My Free Rolls Across All Clubs/);
  assert.match(pageSrc, /data-testid="wh-winner-spotlights-section"/);
  assert.match(pageSrc, /Recent Club Freeroll Champions/);
  assert.match(pageSrc, /Show QR Pass/);
  assert.match(pageSrc, /Table \{card\.seat_draw_table/);
  assert.equal(pageSrc.includes('\u2014'), false, 'zero em-dashes allowed in pages/freerolls.js');
  assert.doesNotMatch(pageSrc, /href="\/hub\/poker-near-me"/, 'must link only to /hub/poker-near-me/lobby');
  assert.doesNotMatch(pageSrc, /Verified/i, 'never use "Verified" for club counts/listings');
});

test('scripts/ci/world-hub-schema-manifest.json declares all 10 Phase 5 freeroll columns', () => {
  const manifest = JSON.parse(read('scripts/ci/world-hub-schema-manifest.json'));
  const frCols = new Set(manifest.tables.commander_freerolls.columns);
  const qualCols = new Set(manifest.tables.commander_freeroll_qualifications.columns);

  for (const col of [
    'feeder_target_freeroll_id',
    'sponsor_impressions',
    'sponsor_clicks',
    'alternate_call_state',
    'winner_recap_payload',
  ]) {
    assert.ok(frCols.has(col), `commander_freerolls manifest missing ${col}`);
  }

  for (const col of [
    'referred_by_player_id',
    'referral_bonus_chips',
    'streak_weeks',
    'ironman_bonus_chips',
    'advanced_to_freeroll_id',
  ]) {
    assert.ok(qualCols.has(col), `commander_freeroll_qualifications manifest missing ${col}`);
  }
});
