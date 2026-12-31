/**
 * Executes the real GET /api/ai/venues, /api/ai/venues/[id] and /api/ai/series
 * handlers (helpers/route-harness.mjs) with the real publicVenuePrivacy and
 * postgrestInput modules. No network, no credentials.
 * Run: node --experimental-vm-modules --test __tests__/ai-venue-routes-withhold-unverified-listing-details.test.mjs
 *
 * WHY (route audit WH-D1, 2026-12-10).
 * 1. Both venue routes read with the service role and returned `address` and
 *    `phone` for every row. publicVenuePrivacy.mjs withholds those for an
 *    unverified self-registered listing (a person's home, not a confirmed
 *    business) on every other public venue surface; these two were missed.
 * 2. The search text went into `.or()` as typed. PostgREST parses that string,
 *    so `?query=x,email.ilike.%25a%25` added a condition on a column the route
 *    never selects: a yes/no oracle on private venue columns.
 *
 * The restricted cases fail on the routes before the fix:
 *   ROUTE_SOURCE_REF=<commit before the fix> node --experimental-vm-modules --test <this file>
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as privacy from '../src/lib/poker-near-me/publicVenuePrivacy.mjs';
import * as postgrestInput from '../src/lib/security/postgrestInput.mjs';
import { fakeRes, loadRoute } from './helpers/route-harness.mjs';

const HOME = {
  id: 9001, name: 'Kitchen Table Game', venue_type: 'home_game', city: 'Oak Lawn', state: 'IL',
  address: '12 Private Lane', phone: '(708) 555-0142', poker_tables: 1, about: null, website: null, logo_url: null,
  source: 'self_registration', data_quality: 'unverified',
};
const CASINO = {
  id: 12, name: 'Bellagio Poker Room', venue_type: 'casino', city: 'Las Vegas', state: 'NV',
  address: '3600 S Las Vegas Blvd', phone: '(702) 693-7111', poker_tables: 40, about: 'Open 24 hours', website: 'https://example.com', logo_url: null,
  source: 'directory', data_quality: 'canonical',
};

/** Records what the route asked PostgREST for, and answers with fixed rows. */
function recordingDb(rows) {
  const asked = { table: null, select: null, or: [], ilike: [], eq: [], is: [] };
  const q = {
    select(columns) { asked.select = columns; return q; },
    order: () => q,
    limit: () => q,
    ilike(column, pattern) { asked.ilike.push([column, pattern]); return q; },
    or(expression) { asked.or.push(expression); return q; },
    is(column, value) { asked.is.push([column, value]); return q; },
    eq(column, value) { asked.eq.push([column, value]); return q; },
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve, reject); },
  };
  return { asked, from(table) { asked.table = table; return q; } };
}

async function call(routePath, query, rows) {
  const db = recordingDb(rows);
  const route = await loadRoute(routePath, {
    imports: {
      supabaseServerClient: { createClient: () => db },
      publicVenuePrivacy: { ...privacy },
      postgrestInput: { ...postgrestInput },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
    },
    globals: { process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test-only' } } },
  });
  const res = fakeRes();
  await route.default({ method: 'GET', query, headers: {} }, res);
  return { res, asked: db.asked };
}

const INJECTION = 'x%,email.ilike.%a%,claimed_by.not.is.null),or(id.gt.0';
// What the route itself writes: `<column>.ilike.%<term>%` joined by commas.
const onlyNameSearches = (expression, columns) => {
  const parts = expression.split(',');
  assert.equal(parts.length, columns.length, `the filter holds only the route's own ${columns.length} conditions: ${expression}`);
  parts.forEach((part, i) => assert.match(part, new RegExp(`^${columns[i]}\\.ilike\\.%[\\p{L}\\p{N} '&-]*%$`, 'u'), part));
};

test('restricted: the venue list withholds the address and phone of an unverified self-registered listing', async () => {
  const { res } = await call('pages/api/ai/venues/index.js', {}, [HOME, CASINO]);
  assert.equal(res.statusCode, 200);
  const home = res.body.data.find((v) => v.id === '9001');
  assert.equal(home.address, null, 'a home address is not published');
  assert.equal(home.phone, null, 'a personal phone is not published');
  assert.equal(home.city, 'Oak Lawn', 'city and state stay, so the listing is still findable');
  assert.equal(JSON.stringify(res.body).includes('12 Private Lane'), false);
});

test('restricted: the venue detail withholds the same fields', async () => {
  const { res } = await call('pages/api/ai/venues/[id].js', { id: '9001' }, [HOME]);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.address, null);
  assert.equal(res.body.data.phone, null);
  assert.equal(JSON.stringify(res.body).includes('555-0142'), false);
});

test('restricted: search text cannot add its own conditions to the venue filter', async () => {
  const { res, asked } = await call('pages/api/ai/venues/index.js', { query: INJECTION, city: 'Vegas),or(email.ilike.%', state: 'NV,email.ilike.%' }, [CASINO]);
  assert.equal(res.statusCode, 200);
  assert.equal(asked.or.length, 1);
  onlyNameSearches(asked.or[0], ['name', 'city']);
  for (const [, pattern] of asked.ilike) assert.doesNotMatch(pattern, /[,()]/, pattern);
});

test('restricted: search text cannot add its own conditions to the series filter', async () => {
  const { res, asked } = await call('pages/api/ai/series/index.js', { query: INJECTION }, []);
  assert.equal(res.statusCode, 200);
  onlyNameSearches(asked.or[0], ['name', 'venue_name', 'city']);
});

test('legitimate: a verified room keeps its business address and phone, and no decision column leaks', async () => {
  const { res } = await call('pages/api/ai/venues/index.js', { query: "Bellagio", state: 'NV' }, [CASINO]);
  const [room] = res.body.data;
  assert.equal(room.address, '3600 S Las Vegas Blvd');
  assert.equal(room.phone, '(702) 693-7111');
  assert.equal('source' in room || 'data_quality' in room || 'email' in room, false);
  const detail = await call('pages/api/ai/venues/[id].js', { id: '12' }, [CASINO]);
  assert.equal(detail.res.body.data.address, '3600 S Las Vegas Blvd');
  assert.equal(detail.res.body.data.description, 'Open 24 hours');
});

test('legitimate: an ordinary search still filters by name and city', async () => {
  const { asked } = await call('pages/api/ai/venues/index.js', { query: "Binion's Hold-Em & More", city: 'Las Vegas' }, [CASINO]);
  assert.equal(asked.or[0], "name.ilike.%Binion's Hold-Em & More%,city.ilike.%Binion's Hold-Em & More%");
  assert.deepEqual(asked.ilike, [['city', '%Las Vegas%']]);
  const series = await call('pages/api/ai/series/index.js', { query: 'WSOP', state: 'NV' }, []);
  assert.equal(series.asked.or[0], 'name.ilike.%WSOP%,venue_name.ilike.%WSOP%,city.ilike.%WSOP%');
  assert.deepEqual(series.asked.ilike, [['state', 'NV']]);
});

test('the search-term rule itself', () => {
  assert.equal(postgrestInput.searchTerm('a,b.c(d)e%f*g:h"i\\j'), 'a b c d e f g h i j');
  assert.equal(postgrestInput.searchTerm(['x']), '');
  assert.equal(postgrestInput.searchTerm('x'.repeat(200)).length, 80);
  assert.equal(postgrestInput.isUuid('11111111-1111-4111-8111-111111111111'), true);
  assert.equal(postgrestInput.isUuid('11111111-1111-4111-8111-111111111111),status.eq.accepted'), false);
});

// 2026-12-30: both routes answered every poker_venues row, so a suppressed room and the
// Club Commander row of a Home Game group (still there after the group goes private) were public.
test('neither venue route asks for a retired, suppressed or Home Game group row', async () => {
  for (const [route, query] of [['pages/api/ai/venues/index.js', {}], ['pages/api/ai/venues/[id].js', { id: '12' }]]) {
    const { asked } = await call(route, query, [CASINO]);
    for (const [column, value] of [['is_active', true], ['is_suppressed', false]]) assert.ok(asked.eq.some(([c, v]) => c === column && v === value), `${route} ${column}`);
    assert.deepEqual(asked.is, [['home_group_id', null]], route);
  }
});
