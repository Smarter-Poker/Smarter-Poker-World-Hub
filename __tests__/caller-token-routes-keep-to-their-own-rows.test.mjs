/**
 * THREE MORE ROUTES ACT AS THE CALLER, AND THE ROW RULES HOLD (2026-12-11,
 * security wave 2).
 *
 * The last caller-owned routes of the W3-A backlog
 * (.agent/audits/2026-12-10-storage-buckets-and-service-role-overuse.md) used
 * the service-role client, which bypasses every row rule:
 *   - /api/hendonmob/sync      reads and updates the caller's own profiles row
 *   - /api/training/drill-pack names the pack after the caller's own profile
 *   - /api/training/academy/assessment reads the learner's own Academy rows
 * They now read and write through src/lib/server/callerSupabase.js. The live
 * rules were read on 2026-12-11 (pg_policies, column_privileges):
 *   profiles:  profiles_select (authenticated, true), profiles_update
 *              (auth.uid() = id); authenticated may SELECT and UPDATE
 *              hendon_url, hendon_total_cashes, hendon_total_earnings,
 *              hendon_biggest_cash, display_name, username; NOT full_name.
 *   academy_enrollments / _review_queue / _lesson_progress /
 *   _assessment_attempts / _milestones: SELECT user_id = auth.uid().
 *
 * The doubles below are an in-memory database. The service-role double sees
 * every row (as the real one does). The caller double applies the rules
 * above, exactly as PostgREST would for this token: rows of another account
 * are invisible to SELECT and untouchable by UPDATE, and a column the role
 * may not read is refused with 42501. Each case runs the REAL route file.
 *
 * Every case FAILS before the change (the route used the service role, so the
 * "through the caller" assertions fail, and hendonmob POST selected
 * full_name, which the caller may not read) and passes after it.
 *   node --experimental-vm-modules --test __tests__/caller-token-routes-keep-to-their-own-rows.test.mjs
 * Pre-fix run: CALLER_TOKEN_SOURCE_ROOT=<checkout of the base> node ... (same file)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_ROOT = process.env.CALLER_TOKEN_SOURCE_ROOT ? resolve(process.env.CALLER_TOKEN_SOURCE_ROOT) : ROOT;
const ME = '0f8fad5b-d9cb-469f-a165-70867728950e';
const OTHER = '9a1c2e44-5b7d-4f0e-8c3a-1d2e3f4a5b6c';
const TOKEN = 'unit-test-caller-access-token-not-a-jwt-0123456789';

// ── an in-memory database with the live row rules ────────────────────────────
const OWNER_COLUMN = {
  profiles: 'id',
  academy_enrollments: 'user_id',
  academy_review_queue: 'user_id',
  academy_lesson_progress: 'user_id',
  academy_assessment_attempts: 'user_id',
  academy_milestones: 'user_id',
};
// Columns `authenticated` may not read (column grants, 2026-12-11).
const UNREADABLE = { profiles: new Set(['full_name', 'email', 'phone']) };
// Tables whose rows `authenticated` may update, and only its own (profiles_update).
const CALLER_UPDATABLE = new Set(['profiles']);

function seed() {
  const past = new Date(Date.now() - 86400000).toISOString();
  return {
    profiles: [
      { id: ME, display_name: 'Me Myself', username: 'me', full_name: 'Private Me', hendon_url: 'https://pokerdb.thehendonmob.com/player.php?n=1', hendon_total_cashes: 3, hendon_total_earnings: 1000, hendon_biggest_cash: 600 },
      { id: OTHER, display_name: 'Someone Else', username: 'other', full_name: 'Private Other', hendon_url: 'https://pokerdb.thehendonmob.com/player.php?n=2', hendon_total_cashes: 99, hendon_total_earnings: 50000, hendon_biggest_cash: 20000 },
    ],
    academy_enrollments: [
      { user_id: ME, highest_unlocked_phase: 1 },
      { user_id: OTHER, highest_unlocked_phase: 5 },
    ],
    academy_review_queue: [
      { user_id: OTHER, question_id: 'other-q', review_lesson_id: 'x', mastered_at: null, next_review_at: past },
    ],
    academy_lesson_progress: [],
    academy_assessment_attempts: [],
    academy_milestones: [],
  };
}

function makeDb(label, store, log, asUser) {
  const visible = (table, row) => !asUser || !(table in OWNER_COLUMN) || row[OWNER_COLUMN[table]] === asUser;
  const from = (table) => {
    const filters = [];
    let op = 'select';
    let columns = '*';
    let patch = null;
    let limit = Infinity;
    const exec = () => {
      log.push({ via: label, table, op, columns, patch });
      const rows = (store[table] || []).filter((r) => filters.every((f) => f(r)));
      if (op === 'update') {
        if (asUser && !CALLER_UPDATABLE.has(table)) return { data: null, error: { code: '42501', message: `permission denied for table ${table}` } };
        for (const r of rows) if (visible(table, r)) Object.assign(r, patch);
        return { data: null, error: null };
      }
      if (asUser && UNREADABLE[table]) {
        const asked = String(columns).split(',').map((c) => c.trim().split(':').pop());
        const denied = asked.find((c) => UNREADABLE[table].has(c));
        if (denied) return { data: null, error: { code: '42501', message: `permission denied for column ${denied}` } };
      }
      return { data: rows.filter((r) => visible(table, r)).slice(0, limit).map((r) => ({ ...r })), error: null };
    };
    const builder = {
      select(cols = '*') { if (op !== 'update') { op = 'select'; columns = cols; } return builder; },
      update(values) { op = 'update'; patch = values; return builder; },
      eq(c, v) { filters.push((r) => r[c] === v); return builder; },
      neq(c, v) { filters.push((r) => r[c] !== v); return builder; },
      is(c, v) { filters.push((r) => (r[c] ?? null) === v); return builder; },
      lte(c, v) { filters.push((r) => r[c] <= v); return builder; },
      gte(c, v) { filters.push((r) => r[c] >= v); return builder; },
      gt(c, v) { filters.push((r) => r[c] > v); return builder; },
      in(c, vs) { filters.push((r) => vs.includes(r[c])); return builder; },
      order() { return builder; },
      limit(n) { limit = n; return builder; },
      maybeSingle() { const out = exec(); return Promise.resolve(out.error ? out : { data: out.data?.[0] ?? null, error: null }); },
      single() { return builder.maybeSingle(); },
      then(ok, ko) { return Promise.resolve(exec()).then(ok, ko); },
    };
    return builder;
  };
  return {
    from,
    rpc: async (name) => { log.push({ via: label, table: `rpc:${name}` }); return { data: null, error: null }; },
    auth: { getUser: async () => ({ data: { user: { id: ME } }, error: null }), getClaims: async () => ({ data: { claims: { sub: ME } }, error: null }) },
    storage: { from: () => ({}) },
  };
}

// ── load the real route with the doubles (same loader as caller-owned-routes) ─
function synthetic(exported) {
  const keys = Object.keys(exported);
  return new vm.SyntheticModule(keys, function () { for (const k of keys) this.setExport(k, exported[k]); });
}
function resolveFile(base) {
  for (const c of [base, `${base}.js`, `${base}.mjs`, join(base, 'index.js')]) if (existsSync(c) && !c.endsWith('/')) return c;
  return null;
}
async function loadWith(relativePath, doubles) {
  const absolute = join(SOURCE_ROOT, relativePath);
  const seen = new Map();
  const dyn = (file) => async (s) => { const m = await link(s, { identifier: file }); if (m.status === 'unlinked') await m.link(link); if (m.status === 'linked') await m.evaluate(); return m; };
  async function link(specifier, referencing) {
    const fromFile = referencing?.identifier || absolute;
    for (const [suffix, value] of Object.entries(doubles)) {
      if (specifier === suffix || specifier.endsWith(suffix)) return synthetic(value);
    }
    if (!specifier.startsWith('.')) {
      const ns = await import(specifier);
      return synthetic({ ...ns, ...(('default' in ns) ? {} : { default: ns }) });
    }
    const file = resolveFile(resolve(dirname(fromFile), specifier));
    if (!file) throw new Error(`Cannot resolve ${specifier} from ${fromFile}`);
    if (seen.has(file)) return seen.get(file);
    const text = readFileSync(file, 'utf8');
    if (!/supabase|serverAuth|callerSupabase/i.test(text) || /module\.exports|require\(/.test(text) && !/^import /m.test(text)) {
      const ns = await import(pathToFileURL(file).href);
      const mod = synthetic({ ...ns, ...(('default' in ns) ? {} : { default: ns }) });
      seen.set(file, mod);
      return mod;
    }
    const mod = new vm.SourceTextModule(text, { identifier: file, importModuleDynamically: dyn(file) });
    seen.set(file, mod);
    return mod;
  }
  const root = new vm.SourceTextModule(readFileSync(absolute, 'utf8'), { identifier: absolute, importModuleDynamically: dyn(absolute) });
  await root.link(link);
  await root.evaluate();
  return root.namespace;
}

function fakeRes() {
  return {
    statusCode: 200, headers: {}, body: undefined, headersSent: false,
    setHeader(n, v) { this.headers[String(n).toLowerCase()] = v; return this; },
    getHeader(n) { return this.headers[String(n).toLowerCase()]; },
    removeHeader(n) { delete this.headers[String(n).toLowerCase()]; },
    status(c) { this.statusCode = c; return this; },
    json(v) { this.body = v; this.headersSent = true; return this; },
    send(v) { this.body = v; this.headersSent = true; return this; },
    end() { this.headersSent = true; return this; },
  };
}

async function run(route, { method = 'GET', body, query = {} } = {}) {
  const env = { NEXT_PUBLIC_SUPABASE_URL: 'https://unit-test.invalid', SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789', TRAINING_DRILL_PACK_SECRET: 'unit-test-drill-pack-secret-0123456789abcdef', ACADEMY_ASSESSMENT_ATTEMPT_SECRET: 'unit-test-academy-attempt-secret-0123456789abcdef' };
  const before = {};
  for (const [k, v] of Object.entries(env)) { before[k] = process.env[k]; process.env[k] = v; }
  try {
    const store = seed();
    const log = [];
    const tokens = [];
    const service = makeDb('service', store, log, null);
    const caller = makeDb('caller', store, log, ME);
    const user = { id: ME, email: 'unit@test.invalid' };
    const ns = await loadWith(route, {
      'src/lib/supabaseServerClient': { createClient: () => service },
      'src/lib/serverAuth': {
        getServerUserWithFallback: async () => ({ user, error: null, status: 200 }),
        getServerUser: async () => user,
        verifySupabaseJwt: async () => null,
      },
      'src/lib/server/callerSupabase': {
        callerSupabase: (req) => { tokens.push(req?.headers?.authorization); return caller; },
        bearerTokenFrom: () => TOKEN,
      },
      'src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: new Proxy({}, { get: () => ({ max: 1000, windowMs: 1000 }) }) },
      'src/lib/apiErrorHandler': { reportApiError: () => {}, withErrorHandler: (h) => h },
      '@supabase/supabase-js': { createClient: () => service },
    });
    const req = {
      method, body, query, url: `/${route}`,
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      socket: { remoteAddress: '127.0.0.1' },
    };
    const res = fakeRes();
    await ns.default(req, res);
    return { log, tokens, res, store };
  } finally {
    for (const [k, v] of Object.entries(before)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}

const through = (log, via, table, op) => log.filter((q) => q.via === via && q.table === table && (!op || q.op === op));

test('hendonmob GET: the caller reads their own Hendon stats, through their own token', async () => {
  const { log, res, tokens } = await run('pages/api/hendonmob/sync.js');
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.total_cashes, 3);
  assert.equal(res.body.total_earnings, 1000);
  assert.equal(through(log, 'service', 'profiles').length, 0, 'profiles was read with the service role');
  assert.ok(through(log, 'caller', 'profiles', 'select').length > 0);
  assert.deepEqual(tokens, [`Bearer ${TOKEN}`]);
});

test('hendonmob POST: the caller updates only their own row, through the row rules, and another account is untouched', async () => {
  const { log, res, store } = await run('pages/api/hendonmob/sync.js', {
    method: 'POST',
    body: { hendonUrl: 'https://pokerdb.thehendonmob.com/player.php?n=1', stats: { totalCashes: 7, totalEarnings: 2500, biggestCash: 900 } },
  });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  const me = store.profiles.find((r) => r.id === ME);
  const other = store.profiles.find((r) => r.id === OTHER);
  assert.deepEqual([me.hendon_total_cashes, me.hendon_total_earnings, me.hendon_biggest_cash], [7, 2500, 900]);
  assert.deepEqual([other.hendon_total_cashes, other.hendon_total_earnings, other.hendon_biggest_cash], [99, 50000, 20000]);
  assert.equal(through(log, 'service', 'profiles').length, 0, 'profiles was read or written with the service role');
  assert.equal(through(log, 'caller', 'profiles', 'update').length, 1);
});

test('the caller double really applies the rules: another account\'s row cannot be read or updated with this token', async () => {
  const store = seed();
  const log = [];
  const caller = makeDb('caller', store, log, ME);
  const read = await caller.from('profiles').select('id, hendon_total_cashes').eq('id', OTHER).maybeSingle();
  assert.equal(read.data, null);
  await caller.from('profiles').update({ hendon_total_cashes: 0 }).eq('id', OTHER);
  assert.equal(store.profiles.find((r) => r.id === OTHER).hendon_total_cashes, 99);
  const queue = await caller.from('academy_review_queue').select('question_id');
  assert.deepEqual(queue.data, []);
  const hidden = await caller.from('profiles').select('full_name').eq('id', ME).maybeSingle();
  assert.equal(hidden.error?.code, '42501', 'full_name is not readable by authenticated');
});

test('drill-pack POST: the pack is named after the caller\'s own profile, read through the caller\'s token', async () => {
  const { log, res } = await run('pages/api/training/drill-pack.js', { method: 'POST', body: { gameId: 'cash-002' } });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.pack.creatorName, 'Me Myself');
  assert.equal(through(log, 'service', 'profiles').length, 0, 'the creator profile was read with the service role');
  assert.ok(through(log, 'caller', 'profiles').length > 0);
});

test('academy assessment warmup: the learner\'s own rows only; another learner\'s due questions never arrive', async () => {
  const { log, res } = await run('pages/api/training/academy/assessment.js', { query: { type: 'warmup', targetId: 'mistake-vault' } });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.questions || [], [], 'another learner\'s review queue leaked into this warm-up');
  for (const table of ['academy_enrollments', 'academy_review_queue', 'academy_lesson_progress']) {
    assert.equal(through(log, 'service', table).length, 0, `${table} was read with the service role`);
    assert.ok(through(log, 'caller', table).length > 0, `${table} was not read through the caller`);
  }
});
