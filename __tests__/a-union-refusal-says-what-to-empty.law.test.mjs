/**
 * LAW: A UNION REFUSAL SAYS WHAT TO EMPTY, AND COMES BEFORE ANYTHING CLOSES (2027-01-01).
 *
 * A club joins a union with no chips left in it. The database refuses one that holds any and says
 * what to do. Approving an application closed the club's tables first and then answered "could not
 * add", and adding a club answered "Union management failed". The real handlers are run here; only
 * the network is modeled.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const LEAD = '11111111-1111-4111-8111-111111111111';
const UNION = '22222222-2222-4222-8222-222222222222';
const CLUB = '33333333-3333-4333-8333-333333333333';
const APPLICATION = '44444444-4444-4444-8444-444444444444';
const STEPS = ['200.00 Chips Are In The Spins Wallet. Turn Spins Off When No Spin Is Running.', 'Empty The Club Bank Last.'];
const REFUSAL = {
  code: '23514',
  message: 'This Club Still Holds Chips And Cannot Join A Union Yet.',
  hint: `1. ${STEPS[0]} 2. ${STEPS[1]}`,
};

function route(file, { blockers, link = null, blockersError = null, member = null }) {
  const done = [];
  const rows = {
    union_applications: { id: APPLICATION, club_id: CLUB, union_id: UNION, club_name: 'River Club', status: 'pending' },
    union_admins: { role: 'union_lead', permissions: {} },
    unions: { id: UNION, owner_id: LEAD },
    clubs: { id: CLUB, name: 'River Club', owner_id: LEAD, union_id: null, club_id: 12345 },
    profiles: { id: LEAD, role: 'user' },
    union_clubs: member,
  };
  const db = {
    auth: { async getUser() { return { data: { user: { id: LEAD } }, error: null }; } },
    async rpc(name) {
      done.push(`rpc ${name}`);
      if (name === 'fn_club_union_join_blockers') return { data: blockers, error: blockersError };
      return { data: { success: true, tables_closed: 2, seats_refunded: 0 }, error: null };
    },
    from(table) {
      let answer = { data: rows[table] ?? null, error: null };
      const write = (verb) => () => {
        done.push(`${verb} ${table}`);
        answer = { data: null, error: table === 'union_clubs' ? link : null };
        return chain;
      };
      const chain = new Proxy({}, {
        get(_t, key) {
          if (key === 'then') return (ok, no) => Promise.resolve(answer).then(ok, no);
          if (['insert', 'update', 'upsert', 'delete'].includes(key)) return write(key);
          if (key === 'maybeSingle' || key === 'single') return async () => answer;
          return () => chain;
        },
      });
      return chain;
    },
  };
  const source = readFileSync(new URL(`../pages/api/club-arena/${file}.js`, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  /** Every guard says yes: this law is about what comes after them. */
  const yes = {
    createClient: () => db,
    getServerUserWithFallback: async () => ({ user: { id: LEAD }, error: null }),
    applyRateLimit: () => true,
    LIMITS: {},
    checkIdempotency: () => false,
    cacheResponse() {},
    refuseWhileFrozen: async () => false,
    requirePlatformAuthoritySecondFactor: async () => true,
    auditOperatorAction: async () => {},
    operatorHoldsPermission: async () => false,
    requestIdOf: () => 'request',
    reportApiError() {},
    PERMISSIONS: {},
    validateUnionApplication: (body) => ({ success: true, data: body }),
    validateManageUnion: (body) => ({ success: true, data: body }),
  };
  vm.runInNewContext(code, {
    module, exports: module.exports, require: () => yes,
    process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'x', NEXT_PUBLIC_SUPABASE_URL: 'http://x', NODE_ENV: 'production' } },
    console: { warn() {}, error() {}, log() {} },
  });
  return {
    done,
    async ask(body) {
      const res = { headersSent: false, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = JSON.parse(JSON.stringify(b)); return this; } };
      await module.exports.default({ method: 'POST', headers: { authorization: 'Bearer x' }, body }, res);
      return res;
    },
  };
}
const APPROVE = { action: 'approve', applicationId: APPLICATION };
const ADD = { action: 'add_club', unionId: UNION, clubId: CLUB, clubCode: 12345 };

test('approving a club that holds chips says what to empty, and closes nothing', async () => {
  const r = route('union-application', { blockers: { is_empty: false, steps: STEPS }, link: REFUSAL });
  const res = await r.ask(APPROVE);
  assert.equal(res.code, 409);
  assert.equal(res.body.error, `River Club Still Holds Chips And Cannot Join A Union Yet. 1. ${STEPS[0]} 2. ${STEPS[1]}`);
  assert.ok(!r.done.includes('rpc fn_union_close_club_tables_for_join'), r.done.join(', '));
  assert.ok(!r.done.includes('upsert union_clubs'));
});

test('an empty club is approved: tables, membership, then the club record', async () => {
  const r = route('union-application', { blockers: { is_empty: true, steps: [] } });
  const res = await r.ask(APPROVE);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.deepEqual(
    r.done.filter((d) => /close_club|union_clubs|update clubs/.test(d)),
    ['rpc fn_union_close_club_tables_for_join', 'upsert union_clubs', 'update clubs']
  );
});

test('when the check itself fails, nothing is closed', async () => {
  const r = route('union-application', { blockers: null, blockersError: new Error('down') });
  assert.equal((await r.ask(APPROVE)).code, 500);
  assert.ok(!r.done.some((d) => /close_club|upsert/.test(d)));
});

test('a refusal that comes later still says why', async () => {
  const r = route('union-application', { blockers: { is_empty: true }, link: REFUSAL });
  const res = await r.ask(APPROVE);
  assert.equal(res.code, 409);
  assert.equal(res.body.error, `${REFUSAL.message} ${REFUSAL.hint}`);
});

test('adding a club that holds chips says what to empty', async () => {
  const r = route('manage-union', { link: REFUSAL });
  const res = await r.ask(ADD);
  assert.equal(res.code, 409, JSON.stringify(res.body));
  assert.equal(res.body.error, `${REFUSAL.message} ${REFUSAL.hint}`);
  assert.ok(!r.done.includes('update clubs'));
});

test('a club that took rake this week is told before a table closes', async () => {
  const r = route('union-application', { blockers: { is_empty: true, rake_this_week: true } });
  const res = await r.ask(APPROVE);
  assert.equal(res.code, 409);
  assert.match(res.body.error, /Taken Rake Of Its Own This Week.*Nothing Was Changed/);
  assert.equal(res.body.tablesAlreadyClosed, undefined);
  assert.ok(!r.done.some((d) => /close_club|upsert/.test(d)), r.done.join(', '));
});

test('a membership that is already there is finished, whatever the club holds now', async () => {
  const r = route('union-application', {
    blockers: { is_empty: false, steps: STEPS, rake_this_week: true },
    member: { id: 'm' },
  });
  const res = await r.ask(APPROVE);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.ok(!r.done.includes('rpc fn_club_union_join_blockers'));
  assert.ok(r.done.includes('update clubs'));
});
