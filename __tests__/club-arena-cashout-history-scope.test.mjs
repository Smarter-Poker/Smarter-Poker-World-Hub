/**
 * Executes the real GET /api/club-arena/cashout-history handler against an
 * in-memory database (helpers/route-harness.mjs). No network, no credentials.
 * Run: node --experimental-vm-modules --test __tests__/club-arena-cashout-history-scope.test.mjs
 *
 * WHY (security review F4.4, 2026-12-08). The route narrowed its answer only
 * for four named roles ('player', 'agent', 'sub_agent', 'super_agent') and
 * gave every other value the whole club's cash-out requests: a role stored as
 * 'member', a missing role, and a kept row of someone who had left. It reads
 * as the service role, so the database's own policy (cashout_read_scoped)
 * never ran. The scope is now an allowlist: the whole club only for an ACTIVE
 * owner, co-owner or admin; an active agent rank sees the requests it handles
 * and its own; everyone else sees their own rows only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as clubDataAuthorization from '../src/lib/club-arena/clubDataAuthorization.mjs';
import { fakeDb, fakeRes, loadRoute } from './helpers/route-harness.mjs';

const ROUTE = 'pages/api/club-arena/cashout-history.js';
const CLUB = 'c0000000-0000-4000-8000-000000000001';
const CALLER = 'a0000000-0000-4000-8000-000000000001';
const OTHER = 'b0000000-0000-4000-8000-000000000002';
const THIRD = 'd0000000-0000-4000-8000-000000000003';

const REQUESTS = () => [
  { id: 'r1', club_id: CLUB, player_id: CALLER, agent_id: null, amount: 10 },
  { id: 'r2', club_id: CLUB, player_id: OTHER, agent_id: CALLER, amount: 20 },
  { id: 'r3', club_id: CLUB, player_id: OTHER, agent_id: THIRD, amount: 30 },
  { id: 'r4', club_id: CLUB, player_id: THIRD, agent_id: null, amount: 40 },
  { id: 'r5', club_id: 'c0000000-0000-4000-8000-0000000000ff', player_id: OTHER, agent_id: null, amount: 50 },
];

async function call(member, { source, memberError } = {}) {
  const db = fakeDb(
    {
      club_members: member ? [{ club_id: CLUB, user_id: CALLER, ...member }] : [],
      cashout_requests: REQUESTS(),
      profiles: [{ id: CALLER, username: 'caller' }, { id: OTHER, username: 'other' }, { id: THIRD, username: 'third' }],
    },
    { errors: memberError ? { club_members: memberError } : {} },
  );
  const route = await loadRoute(ROUTE, {
    source,
    imports: {
      serverAuth: { getServerUserWithFallback: async () => ({ user: { id: CALLER }, error: null }) },
      clubDataAuthorization,
      supabaseServerClient: { createClient: () => db },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
      apiErrorHandler: { reportApiError() {} },
    },
    globals: { process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'test-only' } } },
  });
  const res = fakeRes();
  await route.default({ method: 'GET', headers: { authorization: 'Bearer test' }, query: { clubId: CLUB } }, res);
  return res;
}
const ids = (res) => (res.body.cashouts || []).map((c) => c.id).sort();

const restrictedCases = [
  ['a role of member', { role: 'member', status: 'active' }],
  ['a missing role', { role: null, status: 'active' }],
  ['an unknown role', { role: 'vip_host', status: 'active' }],
  ['an owner whose membership has left', { role: 'owner', status: 'left' }],
  ['an admin who is banned', { role: 'admin', status: 'banned' }],
  ['an admin whose row is inactive', { role: 'admin', status: 'active', is_active: false }],
  ['a player', { role: 'player', status: 'active' }],
];

for (const [name, member] of restrictedCases) {
  test(`restricted: ${name} sees only their own cash-out requests`, async () => {
    const res = await call(member);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(ids(res), ['r1']);
  });
}

for (const role of ['owner', 'co_owner', 'admin']) {
  test(`legitimate: an active ${role} sees every request of the club and no other club's`, async () => {
    const res = await call({ role, status: 'active' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(ids(res), ['r1', 'r2', 'r3', 'r4']);
    assert.equal(res.body.cashouts.find((c) => c.id === 'r2').player_profile.username, 'other');
  });
}

for (const role of ['agent', 'sub_agent', 'super_agent']) {
  test(`legitimate: an active ${role} sees the requests they handle and their own`, async () => {
    const res = await call({ role, status: 'active' });
    assert.deepEqual(ids(res), ['r1', 'r2']);
  });
}

test('restricted: an agent whose membership is no longer active falls back to own rows', async () => {
  assert.deepEqual(ids(await call({ role: 'agent', status: 'left' })), ['r1']);
});

test('restricted: no membership row is refused', async () => {
  const res = await call(null);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.cashouts, undefined);
});

test('fail closed: a membership read that errors returns no rows', async () => {
  const res = await call({ role: 'owner', status: 'active' }, { memberError: { message: 'boom' } });
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.cashouts, undefined);
});
