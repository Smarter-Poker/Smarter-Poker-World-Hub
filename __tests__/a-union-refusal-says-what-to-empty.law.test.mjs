/**
 * LAW: A UNION REFUSAL SAYS WHAT TO EMPTY, AND COMES BEFORE ANYTHING CLOSES (2027-01-01).
 *
 * A club joins a union with no chips left in it. The database refuses one that holds any and says
 * what to do. Approving an application closed the club's tables first and then answered "could not
 * add", and adding a club answered "Union management failed".
 *
 * AND NO ROUTE MOVES A CLUB ITSELF (2027-01-02). Two routes approved a leave by deleting the
 * membership and asking nothing: a club let out in a raked week stopped the whole union's Monday
 * payout on a copy of production. Every move is one database door now, and its words reach the
 * screen. An owner's request to leave never carried who was asking, so none was ever saved, and an
 * application lost the union it was for on its way through the contract.
 *
 * The real handlers are run here; only the network is modeled.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const LEAD = '11111111-1111-4111-8111-111111111111';
const UNION = '22222222-2222-4222-8222-222222222222';
const CLUB = '33333333-3333-4333-8333-333333333333';
const APPLICATION = '44444444-4444-4444-8444-444444444444';
const REQUEST = '55555555-5555-4555-8555-555555555555';
const OTHER_OWNER = '66666666-6666-4666-8666-666666666666';
const STEPS = ['200.00 Chips Are In The Spins Wallet. Turn Spins Off When No Spin Is Running.', 'Empty The Club Bank Last.'];
const HOLDS = {
  success: false,
  error: 'still_holds_chips',
  steps: STEPS,
  message: `River Club Still Holds Chips And Cannot Join A Union Yet. 1. ${STEPS[0]} 2. ${STEPS[1]}`,
};
const WEEK_OPEN = {
  success: false,
  error: 'club_week_open',
  steps: ['Its Players Have Paid Rake In The Union This Week.'],
  message: 'This Club Cannot Leave The Union Yet. Its Players Have Paid Rake In The Union This Week.',
};

const run = (file, requireFrom) => {
  const code = ts.transpileModule(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code, {
    module, exports: module.exports, require: requireFrom,
    process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'x', NEXT_PUBLIC_SUPABASE_URL: 'http://x', NODE_ENV: 'production' } },
    console: { warn() {}, error() {}, log() {} },
  });
  return module.exports;
};
const doors = run('src/lib/club-arena/unionDoors.js', require);
const contract = run('src/contracts/orb4_syndicate.ts', require);

function route(file, { door = { success: true }, doorError = null, writeError = null, clubOwner = LEAD, clubUnion = null, openApplication = { id: APPLICATION }, changed = [{ id: 'row' }] } = {}) {
  const done = [];
  const rows = {
    union_applications: { id: APPLICATION, club_id: CLUB, union_id: UNION, club_name: 'River Club', status: 'pending' },
    union_leave_requests: { id: REQUEST, club_id: CLUB, union_id: UNION, club_name: 'River Club', status: 'pending' },
    union_admins: { role: 'union_lead', permissions: {} },
    unions: { id: UNION, owner_id: LEAD, name: 'River Union' },
    clubs: { id: CLUB, name: 'River Club', owner_id: clubOwner, union_id: clubUnion, club_id: 12345 },
    profiles: { id: LEAD, role: 'user' },
  };
  const db = {
    auth: { async getUser() { return { data: { user: { id: LEAD } }, error: null }; } },
    async rpc(name, args) {
      done.push({ rpc: name, args });
      return { data: door, error: doorError };
    },
    from(table) {
      const asked = {};
      let answer = { data: rows[table] ?? null, error: null };
      const write = (verb) => (values) => {
        done.push({ write: verb, table, values });
        answer = writeError ? { data: null, error: writeError } : { data: changed, error: null };
        return chain;
      };
      const chain = new Proxy({}, {
        get(_t, key) {
          if (key === 'then') return (ok, no) => Promise.resolve(answer).then(ok, no);
          if (['insert', 'update', 'upsert', 'delete'].includes(key)) return write(key);
          if (key === 'eq') return (column, value) => { asked[column] = value; return chain; };
          if (key === 'maybeSingle' || key === 'single') {
            return async () => {
              if (file === 'manage-union' && table === 'union_applications') {
                return { data: asked.status === 'pending' ? openApplication : { id: 'an old approval' }, error: null };
              }
              return answer;
            };
          }
          return () => chain;
        },
      });
      return chain;
    },
  };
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
    validateUnionApplication: contract.validateUnionApplication,
    validateManageUnion: contract.validateManageUnion,
  };
  const handler = run(`pages/api/club-arena/${file}.js`, (id) => (id.includes('unionDoors') ? doors : yes)).default;
  return {
    done,
    called: () => done.filter((d) => d.rpc).map((d) => d.rpc),
    wrote: () => done.filter((d) => d.write).map((d) => `${d.write} ${d.table}`),
    async ask(body) {
      const res = { headersSent: false, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = JSON.parse(JSON.stringify(b)); return this; } };
      await handler({ method: 'POST', headers: { authorization: 'Bearer x' }, body }, res);
      return res;
    },
  };
}

/** Every request that moves a club, the door it must use, and the route it comes in by. */
const MOVES = [
  ['union-application', { action: 'approve', applicationId: APPLICATION }, 'fn_union_admit_club'],
  ['manage-union', { action: 'add_club', unionId: UNION, clubId: CLUB }, 'fn_union_admit_club'],
  ['union-application', { action: 'approve_leave', leaveRequestId: REQUEST }, 'fn_union_decide_leave'],
  ['union-application', { action: 'reject_leave', leaveRequestId: REQUEST }, 'fn_union_decide_leave'],
  ['manage-union', { action: 'approve_leave', unionId: UNION, leaveRequestId: REQUEST }, 'fn_union_decide_leave'],
  ['manage-union', { action: 'deny_leave', unionId: UNION, leaveRequestId: REQUEST }, 'fn_union_decide_leave'],
  ['manage-union', { action: 'remove_club', unionId: UNION, clubId: CLUB }, 'fn_union_release_club'],
];

for (const [file, body, door] of MOVES) {
  test(`${file} ${body.action}: one door, and its words`, async () => {
    const moved = route(file);
    const ok = await moved.ask(body);
    assert.equal(ok.code, 200, JSON.stringify(ok.body));
    assert.deepEqual(moved.called(), [door]);
    assert.deepEqual(moved.wrote(), [], 'the route wrote something of its own');
    assert.equal(moved.done[0].args.p_actor_id, LEAD);

    const refusal = door === 'fn_union_admit_club' ? HOLDS : WEEK_OPEN;
    const no = await route(file, { door: refusal }).ask(body);
    assert.equal(no.code, 409);
    assert.equal(no.body.error, refusal.message);
    assert.deepEqual(no.body.steps, refusal.steps);

    for (const broken of [{ door: null }, { doorError: new Error('down') }, { door: { odd: true } }]) {
      const down = await route(file, broken).ask(body);
      assert.equal(down.code, 500);
      assert.match(down.body.error, /Nothing Was Changed/);
    }
  });
}

test('only an approval approves: the door is told yes or no', async () => {
  for (const [action, yes] of [['approve_leave', true], ['reject_leave', false]]) {
    const r = route('union-application');
    await r.ask({ action, leaveRequestId: REQUEST, reason: 'After The Series' });
    assert.equal(r.done[0].args.p_approve, yes);
    assert.equal(r.done[0].args.p_note, yes ? null : 'After The Series');
  }
});

test('a club that is not the union lead\'s own is added only while its owner is asking', async () => {
  const body = { action: 'add_club', unionId: UNION, clubId: CLUB };
  const asked = route('manage-union', { clubOwner: OTHER_OWNER });
  assert.equal((await asked.ask(body)).code, 200);
  assert.equal(asked.done[0].args.p_application_id, APPLICATION);
  const silent = route('manage-union', { clubOwner: OTHER_OWNER, openApplication: null });
  assert.equal((await silent.ask(body)).code, 403);
  assert.deepEqual(silent.called(), []);
});

test('a request to leave says who is asking, and a second one is told so', async () => {
  const body = { action: 'request_leave', unionId: UNION, clubId: CLUB };
  const r = route('manage-union', { clubUnion: UNION });
  assert.equal((await r.ask(body)).code, 200);
  assert.equal(r.done[0].table, 'union_leave_requests');
  assert.equal(r.done[0].values.requester_user_id, LEAD);
  const again = await route('manage-union', { clubUnion: UNION, writeError: { code: '23505' } }).ask(body);
  assert.equal(again.code, 409);
  assert.match(again.body.error, /Already Open/);
});

test('a club that was declined or has left may apply again, to the union it is looking at', async () => {
  const body = { action: 'apply', unionId: UNION, clubId: CLUB };
  const r = route('union-application');
  assert.equal((await r.ask(body)).code, 200);
  assert.equal(r.done[0].values.union_id, UNION);
  assert.equal(contract.validateUnionApplication(body).data.unionId, UNION);
  const open = await route('union-application', { writeError: { code: '23505' } }).ask(body);
  assert.equal(open.code, 409);
  assert.match(open.body.error, /Already Have An Open Application/);
});

test('an owner reads where his club stands, and what is left to do; nobody else does', async () => {
  const ask = { action: 'status', clubId: CLUB };
  const alone = await route('union-application', { door: { is_empty: false, steps: STEPS, rake_this_week: true } }).ask(ask);
  assert.equal(alone.code, 200, JSON.stringify(alone.body));
  assert.deepEqual(alone.body.union, { id: UNION, name: 'River Union' });
  assert.equal(alone.body.inUnion, false);
  assert.deepEqual(alone.body.toDo, { ready: false, steps: STEPS, rakeThisWeek: true });
  const inside = route('union-application', { clubUnion: UNION });
  const answer = await inside.ask(ask);
  assert.equal(answer.body.inUnion, true);
  assert.equal(answer.body.toDo, null);
  assert.equal(answer.body.leaveRequest.status, 'pending');
  assert.deepEqual(inside.called(), []);
  assert.equal((await route('union-application', { clubOwner: OTHER_OWNER }).ask(ask)).code, 403);
  // A check that did not answer is never shown as nothing left to do.
  assert.equal((await route('union-application', { door: null }).ask(ask)).code, 500);
});

test('an owner withdraws only his own open request', async () => {
  for (const [what, table] of [['application', 'union_applications'], ['leave', 'union_leave_requests']]) {
    const body = { action: 'withdraw', what, unionId: UNION, clubId: CLUB };
    const r = route('union-application');
    assert.equal((await r.ask(body)).code, 200);
    assert.deepEqual(r.wrote(), [`update ${table}`]);
    assert.equal(r.done[0].values.status, 'withdrawn');
    assert.equal((await route('union-application', { changed: [] }).ask(body)).code, 409);
    const stranger = route('union-application', { clubOwner: OTHER_OWNER });
    assert.equal((await stranger.ask(body)).code, 403);
    assert.deepEqual(stranger.wrote(), []);
  }
});

test('an application answered meanwhile is not declined over its answer', async () => {
  const body = { action: 'reject', applicationId: APPLICATION };
  assert.equal((await route('union-application').ask(body)).code, 200);
  assert.equal((await route('union-application', { changed: [] }).ask(body)).code, 409);
});

test('no file in this repository adds or removes a membership itself', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const entry of readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (/\.(js|jsx|mjs|ts|tsx)$/.test(entry.name)) {
        const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
        if (/from\(\s*['"]union_clubs['"]\s*\)\s*\.(insert|upsert|delete)\b/.test(source)) offenders.push(path);
      }
    }
  };
  for (const dir of ['pages', 'src']) walk(dir);
  assert.deepEqual(offenders, []);
});
