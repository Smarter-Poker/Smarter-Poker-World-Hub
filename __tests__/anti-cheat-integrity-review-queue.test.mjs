// The operator integrity review queue on /api/club-arena/anti-cheat
// (Club Arena migration 20261211150730). Runs the real handler in a vm with
// a recording database: the queue and the escalation reach only the
// service-role _for functions, only after club staff authority, with the actor
// taken from the verified session and never from the request body.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { isClubStaffMembership } from '../src/lib/club-arena/clubDataAuthorization.mjs';
import { computeHandChipsInvested, evaluateRiverFoldStrongHand } from '../src/lib/club-arena/handHistoryAnalytics.mjs';

const CLUB = '00000000-0000-4000-8000-0000000000c1';
const ACTOR = '00000000-0000-4000-8000-0000000000e1';
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const SPOOF = '00000000-0000-4000-8000-0000000000ff';

const SOURCE = readFileSync(new URL('../pages/api/club-arena/anti-cheat.js', import.meta.url), 'utf8')
  .replace(/^import .* from .*;\s*$/gm, '')
  .replace(/^const \{ (\w+) \} = require\(.*\);\s*$/gm, '')
  .replace('export default async function handler', 'globalThis.handler = async function handler');

async function call(body, { membership = { role: 'owner', status: 'active' }, rpcData = {} } = {}) {
  const rpcs = [];
  const audits = [];
  const db = {
    from(name) {
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        async maybeSingle() {
          if (name === 'profiles') return { data: { role: null }, error: null };
          if (name === 'club_members') return { data: membership, error: null };
          return { data: null, error: null };
        },
      };
      return chain;
    },
    async rpc(name, args) {
      rpcs.push({ name, args });
      return { data: rpcData[name] ?? null, error: null };
    },
  };
  const context = {
    isClubStaffMembership,
    computeHandChipsInvested,
    evaluateRiverFoldStrongHand,
    createClient: () => db,
    getServerUserWithFallback: async () => ({ user: { id: ACTOR }, error: null }),
    applyRateLimit: () => true,
    LIMITS: { write: {} },
    applyCors: () => true,
    checkIdempotency: () => false,
    reportApiError() {},
    auditOperatorAction: async (_op, _req, spec) => { audits.push(spec); return { ok: true }; },
    requestIdOf: () => 'req-1',
    operatorHoldsPermission: async () => ({ ok: false }),
    PERMISSIONS: { MODERATION_WRITE: 'moderation.write' },
    console: { warn() {}, error() {}, log() {} },
    process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'fixture-only' } },
    require: () => ({}),
    Date,
    Math,
    String,
    parseInt,
    parseFloat,
    Number,
  };
  vm.createContext(context);
  new vm.Script(SOURCE, { filename: 'anti-cheat.js' }).runInContext(context);
  const res = {
    statusCode: 200,
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    setHeader() {},
  };
  await context.handler({ method: 'POST', headers: { authorization: 'Bearer fixture' }, query: {}, body }, res);
  return { res, rpcs, audits };
}

test('club staff read one kind of the queue through the service-role reader', async () => {
  const queue = { kind: 'chip_dump', findings: [] };
  const { res, rpcs } = await call(
    { clubId: CLUB, action: 'get_integrity_queue', kind: 'chip_dump', days: 30, maxHands: 999999 },
    { rpcData: { fn_ca_integrity_review_queue_for: queue } },
  );
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(res.body)), { success: true, queue });
  assert.equal(rpcs.length, 1);
  assert.equal(rpcs[0].name, 'fn_ca_integrity_review_queue_for');
  assert.equal(rpcs[0].args.p_club_id, CLUB);
  assert.equal(rpcs[0].args.p_kind, 'chip_dump');
  assert.equal(rpcs[0].args.p_max_hands, 10000, 'the hand cap is clamped to the database cap');
  const days = (Date.parse(rpcs[0].args.p_until) - Date.parse(rpcs[0].args.p_since)) / 86400000;
  assert.equal(Math.round(days), 14, 'the window is clamped to 14 days');
});

test('an agent rank is refused before any detector runs', async () => {
  for (const role of ['super_agent', 'agent', 'player']) {
    const { res, rpcs } = await call(
      { clubId: CLUB, action: 'get_integrity_queue', kind: 'soft_play' },
      { membership: { role, status: 'active' } },
    );
    assert.equal(res.statusCode, 403, role);
    assert.equal(rpcs.length, 0, role);
  }
});

test('an unknown kind is refused without a database call', async () => {
  const { res, rpcs } = await call({ clubId: CLUB, action: 'get_integrity_queue', kind: 'everything' });
  assert.equal(res.statusCode, 400);
  assert.equal(rpcs.length, 0);
});

test('escalation names the verified actor, never a body user id, and is audited', async () => {
  const { res, rpcs, audits } = await call(
    { clubId: CLUB, action: 'escalate_integrity_pair', kind: 'multi_account', playerA: A, playerB: B,
      severity: 'high', note: "player's second account", user_id: SPOOF },
    { rpcData: { fn_ca_integrity_escalate_pair_for: { ok: true, flags_opened: 2 } } },
  );
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.flags_opened, 2);
  assert.equal(rpcs[0].name, 'fn_ca_integrity_escalate_pair_for');
  assert.equal(rpcs[0].args.p_actor, ACTOR);
  assert.notEqual(rpcs[0].args.p_actor, SPOOF);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].action, 'anticheat.escalate_integrity_pair');
});

test('escalation of a player who never played in the club is a 409 and is not audited', async () => {
  const { res, audits } = await call(
    { clubId: CLUB, action: 'escalate_integrity_pair', kind: 'chip_dump', playerA: A, playerB: B },
    { rpcData: { fn_ca_integrity_escalate_pair_for: { ok: false, reason: 'player_did_not_play_here', player_id: B } } },
  );
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.reason, 'player_did_not_play_here');
  assert.equal(audits.length, 0);
});

test('escalation refuses a malformed pair before the database', async () => {
  for (const body of [
    { playerA: A, playerB: A, kind: 'chip_dump' },
    { playerA: A, playerB: 'not-a-uuid', kind: 'chip_dump' },
    { playerA: A, playerB: B, kind: 'chip_dump', severity: 'extreme' },
  ]) {
    const { res, rpcs } = await call({ clubId: CLUB, action: 'escalate_integrity_pair', ...body });
    assert.equal(res.statusCode, 400, JSON.stringify(body));
    assert.equal(rpcs.length, 0);
  }
});
