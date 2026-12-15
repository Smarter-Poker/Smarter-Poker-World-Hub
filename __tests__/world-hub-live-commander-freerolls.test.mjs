import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import liveFreerollsDefaultHandler, {
  LIVE_FREEROLL_STATUSES,
  createLiveFreerollsHandler,
  fetchLiveCommanderFreerolls,
  formatQualificationLabel,
  sanitizeSponsor,
} from '../pages/api/freerolls/live.js';
import freerollsIcsDefaultHandler, {
  createFreerollsCalendarHandler,
} from '../pages/api/calendar/freerolls.ics.js';
import { buildFreerollsIcs } from '../src/lib/poker-near-me/calendarExport.mjs';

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
    send(payload) {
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
  freerolls = [],
  venues = [],
  qualifications = [],
  errorOnTable = null,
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

          for (const f of record.filters) {
            if (f.op === 'eq') {
              rows = rows.filter((r) => r[f.col] === f.val);
            } else if (f.op === 'in') {
              const allowed = new Set(f.vals);
              rows = rows.filter((r) => allowed.has(r[f.col]));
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

const SAMPLE_VENUES = [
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
    email: 'private-owner@tchaustin.example',
    claimed_by: '00000000-0000-0000-0000-000000000999',
    is_active: true,
    is_suppressed: false,
  },
  {
    id: 202,
    name: 'Unverified Self-Reg Social Club',
    city: 'Miami',
    state: 'FL',
    slug: 'miami-social-club',
    logo_url: 'https://unmirrored-third-party-casino.example/logo.png',
    address: '999 Private Home Ln',
    source: 'self_registration',
    data_quality: 'unverified',
    email: 'secret@miami.example',
    is_active: true,
    is_suppressed: false,
  },
  {
    id: 303,
    name: 'Suppressed Retired Room',
    city: 'Dallas',
    state: 'TX',
    slug: 'retired-dallas',
    logo_url: null,
    address: '100 Closed Rd',
    source: 'scraped',
    data_quality: 'canonical',
    is_active: false,
    is_suppressed: true,
  },
];

const SAMPLE_FREEROLLS = [
  {
    id: 'fr-tx-1',
    venue_id: 101,
    name: 'Monthly $10K Cash Hours Championship',
    description: 'Top qualifiers compete for the monthly championship pool.',
    qualification_type: 'cash_hours',
    qualification_threshold: 25,
    qualification_period: 'monthly',
    qualification_game_types: ['nlhe', 'plo'],
    qualification_min_stakes: '1/2',
    qualification_rules_text: 'Log 25 live cash hours before cutoff.',
    qualification_start: '2026-12-01T06:00:00Z',
    qualification_end: '2026-12-27T05:59:00Z',
    scheduled_date: '2026-12-28T19:00:00Z',
    prize_pool: 10000,
    progressive_pool_accrued: 1250.5,
    prize_description: null,
    max_qualifiers: 90,
    status: 'qualifying',
    is_public: true,
    settings: {
      sponsor: {
        enabled: true,
        name: 'Lone Star Gear',
        tagline: 'Official Felt Partner',
        logo_url: 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/commander-assets/sponsor.webp',
        url: 'https://smarter.poker/partners',
      },
    },
  },
  {
    id: 'fr-fl-2',
    venue_id: 202,
    name: 'Miami Points Invitational',
    description: 'League points invitational.',
    qualification_type: 'tournament_points',
    qualification_threshold: 150,
    qualification_period: 'weekly',
    qualification_game_types: ['nlhe'],
    qualification_min_stakes: null,
    qualification_rules_text: null,
    qualification_start: null,
    qualification_end: '2026-12-20T22:00:00Z',
    scheduled_date: '2026-12-21T23:00:00Z',
    prize_pool: 2500,
    progressive_pool_accrued: 0,
    prize_description: null,
    max_qualifiers: 45,
    status: 'upcoming',
    is_public: true,
    settings: {
      sponsor: {
        enabled: true,
        name: 'Unsafe Link Sponsor',
        logo_url: 'https://evil-cdn.example/tracker.png',
        url: 'javascript:alert(1)',
      },
    },
  },
  {
    id: 'fr-private-hidden',
    venue_id: 101,
    name: 'Staff Only Private Event',
    qualification_type: 'open',
    qualification_threshold: 0,
    scheduled_date: '2026-12-19T18:00:00Z',
    prize_pool: 500,
    progressive_pool_accrued: 0,
    status: 'upcoming',
    is_public: false,
    settings: {},
  },
  {
    id: 'fr-completed-hidden',
    venue_id: 101,
    name: 'Completed Last Month Event',
    qualification_type: 'cash_hours',
    qualification_threshold: 10,
    scheduled_date: '2026-11-15T18:00:00Z',
    prize_pool: 5000,
    progressive_pool_accrued: 0,
    status: 'completed',
    is_public: true,
    settings: {},
  },
  {
    id: 'fr-suppressed-venue',
    venue_id: 303,
    name: 'Suppressed Room Freeroll',
    qualification_type: 'open',
    qualification_threshold: 0,
    scheduled_date: '2026-12-22T18:00:00Z',
    prize_pool: 1000,
    progressive_pool_accrued: 0,
    status: 'upcoming',
    is_public: true,
    settings: {},
  },
];

const SAMPLE_QUALIFICATIONS = [
  { id: 'q1', freeroll_id: 'fr-tx-1', player_id: 'p1', player_name: 'Alice Secret', is_qualified: true, is_alternate: false },
  { id: 'q2', freeroll_id: 'fr-tx-1', player_id: 'p2', player_name: 'Bob Secret', is_qualified: true, is_alternate: false },
  { id: 'q3', freeroll_id: 'fr-tx-1', player_id: 'p3', player_name: 'Charlie Alternate', is_qualified: true, is_alternate: true },
  { id: 'q4', freeroll_id: 'fr-tx-1', player_id: 'p4', player_name: 'Dana Tracking', is_qualified: false, is_alternate: false },
  { id: 'q5', freeroll_id: 'fr-fl-2', player_id: 'p5', player_name: 'Eve Miami', is_qualified: true, is_alternate: false },
];

test('/api/freerolls/live rejects non-GET requests with 405 and Allow: GET', async () => {
  const res = createMockRes();
  await liveFreerollsDefaultHandler({ method: 'POST', query: {} }, res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.Allow, 'GET');
  assert.equal(res.body.success, false);
});

test('/api/freerolls/live degrades gracefully offline when server Supabase env vars are absent without anon-key fallback', async () => {
  const savedKeys = ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_URL'];
  const backup = Object.fromEntries(savedKeys.map((k) => [k, process.env[k]]));
  for (const k of savedKeys) delete process.env[k];
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-must-never-be-used';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://offline.invalid';

  try {
    const res = createMockRes();
    await liveFreerollsDefaultHandler({ method: 'GET', query: {}, headers: {}, url: '/api/freerolls/live' }, res);
    assert.equal(res.statusCode, 200);
    assert.match(res.headers['Cache-Control'], /public,\s*s-maxage=60,\s*stale-while-revalidate=300/);
    assert.deepEqual(res.body, {
      success: true,
      data: {
        freerolls: [],
        count: 0,
      },
    });
  } finally {
    for (const k of savedKeys) {
      if (backup[k] === undefined) delete process.env[k];
      else process.env[k] = backup[k];
    }
  }
});

test('/api/freerolls/live enriches public live freerolls, redacts venue/player PII, computes progressive pools, and orders by scheduled_date ASC', async () => {
  const fakeDb = createFakeSupabase({
    freerolls: SAMPLE_FREEROLLS,
    venues: SAMPLE_VENUES,
    qualifications: SAMPLE_QUALIFICATIONS,
  });
  const handler = createLiveFreerollsHandler({ getSupabase: () => fakeDb });
  const res = createMockRes();

  await handler({ method: 'GET', query: {}, headers: {}, url: '/api/freerolls/live' }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Cache-Control'], 'public, s-maxage=60, stale-while-revalidate=300');
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.count, 2);

  // Ordered by scheduled_date ASC: fr-fl-2 (Dec 21) before fr-tx-1 (Dec 28)
  const [first, second] = res.body.data.freerolls;
  assert.equal(first.id, 'fr-fl-2');
  assert.equal(second.id, 'fr-tx-1');

  // Verify qualification PII isolation: query selects ONLY freeroll_id, and serialized output contains zero player names/IDs
  const qualCall = fakeDb.calls.find((c) => c.table === 'commander_freeroll_qualifications');
  assert.ok(qualCall, 'must query commander_freeroll_qualifications');
  assert.equal(qualCall.selectCols, 'freeroll_id', 'must select ONLY freeroll_id so player PII never leaves Postgres');
  const serialized = JSON.stringify(res.body);
  assert.equal(serialized.includes('Alice Secret'), false);
  assert.equal(serialized.includes('Bob Secret'), false);
  assert.equal(serialized.includes('private-owner@tchaustin.example'), false);
  assert.equal(serialized.includes('00000000-0000-0000-0000-000000000999'), false);
  assert.equal(serialized.includes('999 Private Home Ln'), false, 'unverified self_registration address must be redacted');

  // Verify unverified venue redaction + third-party image blocking on fr-fl-2
  assert.equal(first.venue.address, null);
  assert.equal(first.venue.logo_url, null);
  assert.equal(first.qualified_count, 1);
  assert.equal(first.sponsor.name, 'Unsafe Link Sponsor');
  assert.equal(first.sponsor.logo_url, null, 'unmirrored sponsor logo blocked');
  assert.equal(first.sponsor.url, null, 'javascript: sponsor URL blocked');

  // Verify verified venue metadata + progressive pool + qualified non-alternate count on fr-tx-1
  assert.equal(second.venue.name, 'Texas Card House Austin');
  assert.equal(second.venue.city, 'Austin');
  assert.equal(second.venue.state, 'TX');
  assert.equal(second.venue.address, '13376 Research Blvd');
  assert.ok(second.venue.logo_url.includes('supabase.co'));
  assert.equal(second.prize_pool, 10000);
  assert.equal(second.progressive_pool_accrued, 1250.5);
  assert.equal(second.effective_prize_pool, 11250.5);
  assert.equal(second.qualified_count, 2, 'counts only is_qualified=true & is_alternate=false');
  assert.equal(second.public_standings_url, '/commander/freerolls/public/fr-tx-1');
  assert.equal(second.calendar_ics_url, '/api/calendar/freerolls.ics?venue_id=101');
  assert.equal(second.pnm_venue_url, '/hub/venues/texas-card-house-austin');
  assert.equal(second.sponsor.name, 'Lone Star Gear');
  assert.equal(second.sponsor.url, 'https://smarter.poker/partners');
});

test('/api/freerolls/live supports state, city, venue_id, q search, limit<=100 clamping, and private no-store on DB errors', async () => {
  const fakeDb = createFakeSupabase({
    freerolls: SAMPLE_FREEROLLS,
    venues: SAMPLE_VENUES,
    qualifications: SAMPLE_QUALIFICATIONS,
  });

  // State filter (full state name + 2-letter code)
  const txByFullName = await fetchLiveCommanderFreerolls({ state: 'Texas' }, { getSupabase: () => fakeDb });
  assert.deepEqual(txByFullName.freerolls.map((f) => f.id), ['fr-tx-1']);

  // City filter
  const miamiOnly = await fetchLiveCommanderFreerolls({ city: 'miami' }, { getSupabase: () => fakeDb });
  assert.deepEqual(miamiOnly.freerolls.map((f) => f.id), ['fr-fl-2']);

  // venue_id filter + invalid venue_id rejection
  const byVenue = await fetchLiveCommanderFreerolls({ venue_id: '101' }, { getSupabase: () => fakeDb });
  assert.deepEqual(byVenue.freerolls.map((f) => f.id), ['fr-tx-1']);
  const invalidVenue = await fetchLiveCommanderFreerolls({ venue_id: 'not-an-int' }, { getSupabase: () => fakeDb });
  assert.deepEqual(invalidVenue.freerolls, []);

  // Search query q matching venue name or event name
  const byQuery = await fetchLiveCommanderFreerolls({ q: 'card house' }, { getSupabase: () => fakeDb });
  assert.deepEqual(byQuery.freerolls.map((f) => f.id), ['fr-tx-1']);

  // Limit clamping <= 100
  fakeDb.calls.length = 0;
  await fetchLiveCommanderFreerolls({ limit: '999' }, { getSupabase: () => fakeDb });
  const frCall = fakeDb.calls.find((c) => c.table === 'commander_freerolls');
  assert.equal(frCall.limitVal, 100);
  assert.deepEqual(LIVE_FREEROLL_STATUSES, ['upcoming', 'qualifying', 'running', 'closed']);

  // Error path never publicly caches a 500 failure
  const failingDb = createFakeSupabase({ errorOnTable: 'commander_freerolls' });
  const errHandler = createLiveFreerollsHandler({ getSupabase: () => failingDb });
  const errRes = createMockRes();
  const origError = console.error;
  console.error = () => {};
  try {
    await errHandler({ method: 'GET', query: {}, headers: {}, url: '/api/freerolls/live' }, errRes);
  } finally {
    console.error = origError;
  }
  assert.equal(errRes.statusCode, 500);
  assert.equal(errRes.headers['Cache-Control'], 'private, no-store');

  // Helper unit checks
  assert.equal(sanitizeSponsor({ sponsor: { enabled: false, name: 'Disabled' } }), null);
  assert.equal(formatQualificationLabel({ qualification_type: 'open' }), 'Open Entry');
  assert.equal(
    formatQualificationLabel({ qualification_type: 'cash_hours', qualification_threshold: 20, qualification_period: 'weekly' }),
    '20 Cash Hours Required (Weekly)'
  );
});

test('buildFreerollsIcs preserves 100% zero-arg backward compatibility and appends RFC 5545 live Commander VEVENT + VALARM blocks', () => {
  const baseline = buildFreerollsIcs();
  assert.equal((baseline.match(/BEGIN:VEVENT/g) || []).length, 10);
  assert.equal((baseline.match(/BEGIN:VALARM/g) || []).length, 0);

  const enriched = buildFreerollsIcs({
    liveFreerolls: [
      {
        id: 'abc-123',
        name: 'Holiday Championship; Main, Flight A\\1',
        scheduled_date: '2026-12-28T19:30:00.000Z',
        prize_pool: 10000,
        progressive_pool_accrued: 750,
        effective_prize_pool: 10750,
        qualification_type: 'cash_hours',
        qualification_threshold: 30,
        qualification_period: 'monthly',
        qualification_rules_text: 'Log 30 hours; stakes 1/2, 2/5\nNo transfers',
        qualification_end: '2026-12-27T23:59:00Z',
        status: 'qualifying',
        venue: {
          id: 101,
          name: 'Lodge Card Club, Round Rock',
          city: 'Round Rock',
          state: 'TX',
        },
        sponsor: { name: 'Smarter Gear' },
      },
      // Invalid scheduled_date must be ignored safely
      { id: 'bad-date', name: 'Ignored', scheduled_date: 'not-a-date' },
    ],
  });

  assert.ok(enriched.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(enriched.endsWith('\r\nEND:VCALENDAR'));
  assert.equal((enriched.match(/BEGIN:VEVENT/g) || []).length, 11, '10 baseline + 1 valid live Commander freeroll');
  assert.match(enriched, /UID:commander-freeroll-abc-123@smarter\.poker\r\n/);
  assert.match(enriched, /DTSTART:20261228T193000Z\r\n/);
  assert.match(enriched, /DTEND:20261228T233000Z\r\n/);

  // RFC 5545 single escaping for \, ;, ,, and \n
  assert.match(
    enriched,
    /SUMMARY:Holiday Championship\\; Main\\, Flight A\\\\1 - Lodge Card Club\\, Round Rock\r\n/
  );
  assert.match(
    enriched,
    /LOCATION:Lodge Card Club\\, Round Rock\\, Round Rock\\, TX\r\n/
  );
  assert.doesNotMatch(enriched, /\\\\\\,/, 'must never double-escape commas');

  // Description includes prize pool, progressive pool, qualification rules, sponsor, and public standings URL
  assert.match(enriched, /Prize Pool: \$10\\,750 \(Includes \$750 Progressive Pool\)/);
  assert.match(enriched, /30 Cash Hours Required/);
  assert.match(enriched, /No transfers/);
  assert.match(enriched, /Presented By: Smarter Gear/);
  assert.match(enriched, /https:\/\/smarter\.poker\/commander\/freerolls\/public\/abc-123/);

  // 2-hour VALARM reminder
  assert.match(enriched, /BEGIN:VALARM\r\nTRIGGER:-PT2H\r\nACTION:DISPLAY\r\nDESCRIPTION:Reminder:/);
  assert.match(enriched, /END:VALARM\r\nEND:VEVENT/);
});

test('/api/calendar/freerolls.ics supports ?venue_id= filtering and falls back gracefully on timeout or DB error', async () => {
  const capturedParams = [];
  const customHandler = createFreerollsCalendarHandler({
    timeoutMs: 500,
    fetchLive: async (params) => {
      capturedParams.push(params);
      return {
        freerolls: [
          {
            id: 'venue-fr-77',
            venue_id: 77,
            name: 'Austin Weekly Qualifier',
            scheduled_date: '2026-12-30T01:00:00Z',
            prize_pool: 3000,
            progressive_pool_accrued: 0,
            effective_prize_pool: 3000,
            qualification_type: 'cash_hours',
            qualification_threshold: 15,
            status: 'upcoming',
            venue: { id: 77, name: 'Austin Poker Room', city: 'Austin', state: 'TX' },
          },
        ],
      };
    },
  });

  const res = createMockRes();
  await customHandler({ method: 'GET', query: { venue_id: '77' } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Content-Type'], 'text/calendar; charset=utf-8');
  assert.equal(res.headers['Content-Disposition'], 'attachment; filename="smarter-poker-freerolls.ics"');
  assert.match(res.headers['Cache-Control'], /s-maxage=300/);
  assert.equal(capturedParams.length, 1);
  assert.equal(capturedParams[0].venue_id, '77');
  assert.match(res.body, /UID:commander-freeroll-venue-fr-77@smarter\.poker/);
  assert.doesNotMatch(res.body, /Morning Free Buy \(NLH\)/, 'venue-scoped feed omits daily online Free Buy schedule');
  assert.match(res.body, /X-WR-CALNAME:Austin Poker Room Freerolls \| Smarter\.Poker/);

  // Timeout / error resilience test: never fails .ics export
  const timeoutHandler = createFreerollsCalendarHandler({
    timeoutMs: 25,
    fetchLive: () => new Promise((resolve) => {
      const t = setTimeout(() => resolve({ freerolls: [] }), 500);
      if (t.unref) t.unref();
    }),
  });
  const fallbackRes = createMockRes();
  await timeoutHandler({ method: 'GET', query: {} }, fallbackRes);
  assert.equal(fallbackRes.statusCode, 200);
  assert.match(fallbackRes.headers['Cache-Control'], /s-maxage=60/);
  assert.ok(fallbackRes.body.includes('BEGIN:VCALENDAR'));
  assert.equal((fallbackRes.body.match(/BEGIN:VEVENT/g) || []).length, 10);

  // Default handler smoke check offline
  const defaultRes = createMockRes();
  await freerollsIcsDefaultHandler({ method: 'GET' }, defaultRes);
  assert.equal(defaultRes.statusCode, 200);
  assert.ok(defaultRes.body.includes('BEGIN:VCALENDAR'));
});

test('World Hub /freerolls and PokerNearMe LiveClubFreerollsBanner wire discovery links cleanly', () => {
  const freerollsPage = read('pages/freerolls.js');
  assert.match(freerollsPage, /\/api\/freerolls\/live\?limit=50/);
  assert.match(freerollsPage, /Live Cardroom &amp; Club Freerolls/);
  assert.match(freerollsPage, /Subscribe \(\.Ics\)/i);
  assert.match(freerollsPage, /Find Venue In Poker Near Me/);
  assert.match(freerollsPage, /Live Standings &amp; Qualifiers/);
  assert.match(freerollsPage, /\/commander\/freerolls\/public\//);

  const pnmBanner = read('src/components/poker-near-me/LiveClubFreerollsBanner.jsx');
  assert.match(pnmBanner, /data-testid="pnm-live-club-freerolls-banner"/);
  assert.match(pnmBanner, /\/api\/freerolls\/live\?/);
  assert.match(pnmBanner, /\/commander\/freerolls\/public\//);

  const venueDetail = read('pages/hub/venues/[id].js');
  assert.match(venueDetail, /import\('\.\.\/\.\.\/\.\.\/src\/components\/poker-near-me\/LiveClubFreerollsBanner'\)/);
  assert.match(venueDetail, /<LiveClubFreerollsBanner/);

  const dailyPanel = read('src/components/poker-near-me/DailyTournamentsPanel.jsx');
  assert.match(dailyPanel, /<LiveClubFreerollsBanner/);
});
