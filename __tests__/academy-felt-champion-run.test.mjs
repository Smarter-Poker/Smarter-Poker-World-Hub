/**
 * Felt Lab Champion Run: server-issued, signed, server-graded.
 *
 * The felt-lab-champion badge paid 0 Diamonds because the browser scored the
 * run. These tests pin the graded path that now pays it: the token cannot be
 * altered, reused by another account or used late, the grade is recomputed
 * here from the raw hand data (not from the grader under test), a run has one
 * receipt, there are three runs a day, the 25 Diamonds are paid once, and a
 * pass before the migration is installed leaves the reward pending until the
 * next pass. Client-scored lab runs still pay nothing.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import * as championRunMod from '../src/components/training/academy/labs/feltLabChampionSpots.js';
import * as curriculumMod from '../src/content/academy/curriculum.js';
import * as storePracticeRunMod from '../src/lib/academy/storePracticeRun.mjs';
import * as academyEngineMod from '../src/lib/academy/academyEngine.server.js';
import * as readerCheckpointMod from '../src/lib/academy/readerCheckpoint.server.mjs';
import { CURATED_HANDS } from '../src/components/training/academy/labs/feltLabHands.js';
import { PRACTICE_PACK_IDS, getPracticePackHands } from '../src/components/training/academy/labs/feltLabPracticePacks.js';
import { ACADEMY_BONUS_REWARDS, academyDiamondRewardTotal } from '../src/content/academy/curriculum.js';
import { REWARDS } from '../src/config/diamondRewards.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { FELT_CHAMPION_RUN } = championRunMod;

// Pages API routes import server-only modules (Supabase client, auth, rate
// limits). Load the real route source with those supplied by the test.
function loadApiRoute(relPath) {
  const absPath = path.join(ROOT, relPath);
  const transpiled = ts.transpileModule(fs.readFileSync(absPath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: absPath,
  }).outputText;
  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (specifier === 'crypto' || specifier === 'node:crypto') return require('node:crypto');
    if (specifier.includes('feltLabChampionSpots')) return championRunMod;
    if (specifier.includes('curriculum')) return curriculumMod;
    if (specifier.includes('storePracticeRun')) return storePracticeRunMod;
    if (specifier.includes('academyEngine.server')) return academyEngineMod;
    if (specifier.includes('readerCheckpoint.server')) return readerCheckpointMod;
    if (specifier === './progress' || specifier === './progress.js') return { loadAcademyProgressSnapshot: async () => ({}) };
    if (specifier.includes('supabaseServerClient')) return { createClient: () => null };
    if (specifier.includes('serverAuth')) return { getServerUserWithFallback: async () => ({ user: null, error: new Error('unmocked') }) };
    if (specifier.includes('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } };
    if (specifier.includes('trainingApiUtils')) return { withTiming: () => {}, withTrainingQueryTimeout: (p) => p };
    if (specifier.includes('apiErrorHandler')) return { reportApiError: () => {} };
    if (specifier.includes('awardGuard')) return { safeAward: async () => { throw new Error('unmocked award'); } };
    throw new Error(`Unexpected import ${specifier}`);
  };
  new vm.Script(`(function(exports, require, module, __filename, __dirname) {\n${transpiled}\n})`, { filename: absPath })
    .runInThisContext()(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports;
}
const { createFeltChampionRunHandler, signChampionRun, championSetDigest } = loadApiRoute('pages/api/training/academy/felt-champion-run.js');
const { createAcademyLabRunHandler } = loadApiRoute('pages/api/training/academy/lab-run.js');

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const SECRET = 'test-secret-for-champion-runs-0123456789';
const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const T0 = Date.parse('2026-12-09T18:00:00.000Z'); // 12:00 Central

// ── In-memory Supabase ──────────────────────────────────────────────────────
function createDb({ rpcMissing = false } = {}) {
  const state = { academy_lab_runs: [], academy_milestones: [] };
  const db = { state, rpcMissing, rpcCalls: [] };
  let seq = 0;
  function builder(table) {
    const filters = [];
    let op = 'select';
    let payload = null;
    let opts = {};
    const rows = () => state[table].filter((row) => filters.every((f) => f(row)));
    const api = {
      select() { return api; },
      eq(col, val) { filters.push((row) => row[col] === val); return api; },
      gte(col, val) { filters.push((row) => String(row[col]) >= String(val)); return api; },
      insert(values) { op = 'insert'; payload = values; return api; },
      upsert(values, o) { op = 'upsert'; payload = values; opts = o || {}; return api; },
      update(patch) { op = 'update'; payload = patch; return api; },
      maybeSingle() { return Promise.resolve(run(true)); },
      then(resolve, reject) { return Promise.resolve(run(false)).then(resolve, reject); },
    };
    function run(single) {
      if (op === 'insert') {
        const row = { id: payload.id || `row-${++seq}`, ...payload };
        if (state[table].some((r) => r.id === row.id)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
        state[table].push(row);
        return { data: single ? { ...row } : [row], error: null };
      }
      if (op === 'upsert') {
        const clash = state[table].find((r) => r.user_id === payload.user_id && r.milestone_key === payload.milestone_key);
        if (!clash) state[table].push({ id: `row-${++seq}`, ...payload });
        return { data: null, error: null };
      }
      if (op === 'update') {
        for (const row of rows()) Object.assign(row, payload);
        return { data: null, error: null };
      }
      const found = rows().map((row) => ({ ...row }));
      return { data: single ? found[0] || null : found, error: null };
    }
    return api;
  }
  db.from = (table) => builder(table);
  db.rpc = async (name, args) => {
    db.rpcCalls.push(name);
    if (name !== 'record_academy_felt_lab_champion' || db.rpcMissing) {
      return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
    }
    // Mirrors the SQL in 20261209231000_academy_felt_lab_champion_reward.sql.
    const runRow = state.academy_lab_runs.find((r) => r.id === args.p_run_id && r.user_id === args.p_user_id
      && r.lab_id === 'felt-lab-champion' && r.mode === 'champion_graded' && r.tier === 5
      && r.total_count === 15 && r.correct_count >= 12
      && r.metadata?.graded === 'server' && r.metadata?.passed === true);
    if (!runRow) return { data: null, error: { code: '22023', message: 'requires a recorded, server-graded passing run' } };
    if (state.academy_milestones.some((m) => m.user_id === args.p_user_id && m.milestone_key === 'academy_felt_lab_champion')) {
      return { data: false, error: null };
    }
    state.academy_milestones.push({ id: `ms-${++seq}`, user_id: args.p_user_id, milestone_key: 'academy_felt_lab_champion',
      badge_slug: 'felt-lab-champion', diamonds_awarded: 0, award_reason: 'pending', awarded_at: runRow.created_at });
    return { data: true, error: null };
  };
  return db;
}

// award_diamonds_v2 as the ledger sees it: amount from the catalog, one
// credit per reference id.
function createLedger({ catalogInstalled = true } = {}) {
  const ledger = { calls: [], paid: new Set(), catalogInstalled };
  ledger.safeAwardFn = async (_db, args) => {
    ledger.calls.push(args);
    if (!ledger.catalogInstalled) return { ok: true, data: { awarded: 0, reason: 'unknown_action' } };
    if (ledger.paid.has(args.p_reference_id)) return { ok: true, data: { awarded: 0, reason: 'duplicate' } };
    ledger.paid.add(args.p_reference_id);
    return { ok: true, data: { awarded: 25, reason: 'ok' } };
  };
  return ledger;
}

function makeHandler(db, ledger, clock) {
  let n = 0;
  return createFeltChampionRunHandler({
    supabase: db,
    secret: SECRET,
    rateLimitFn: () => true,
    getUser: async (req) => ({ user: { id: req.headers.authorization.replace(/^Bearer\s+/i, '') } }),
    now: () => clock.t,
    safeAwardFn: ledger.safeAwardFn,
    serviceRoleConfigured: true,
    seedFn: () => (++n).toString(16).padStart(4, '0').repeat(5),
  });
}

async function call(handler, userId, body) {
  let status = 200;
  let json = null;
  const res = {
    setHeader() {},
    status(code) { status = code; return this; },
    json(payload) { json = payload; return this; },
  };
  await handler({ method: 'POST', headers: { authorization: `Bearer ${userId}` }, body }, res);
  return { status, body: json };
}

// Independent answer key: find the hand and street from what the learner was
// shown (cards, board and situation) and read goodActions from the raw data.
const ALL_HANDS = [...CURATED_HANDS, ...PRACTICE_PACK_IDS.flatMap((id) => getPracticePackHands(id))];
const code = (c) => `${c.rank}${c.suit}`;
function expectedActions(spot) {
  for (const hand of ALL_HANDS) {
    const cfg = hand.streets?.[spot.street];
    if (!cfg || cfg.villainActionText !== spot.situation) continue;
    if (hand.hero.map(code).join() !== spot.heroCards.join()) continue;
    const offered = spot.options.map((o) => o.action);
    return cfg.goodActions.filter((a) => offered.includes(a));
  }
  throw new Error(`spot ${spot.index} not found in the hand data`);
}
const rightAnswers = (spots) => spots.map((s) => expectedActions(s)[0]);
const wrongAnswer = (spot) => spot.options.map((o) => o.action).find((a) => !expectedActions(spot).includes(a));
function answersWithMisses(spots, misses) {
  return spots.map((s, i) => (i < misses ? wrongAnswer(s) : expectedActions(s)[0]));
}

// ── Tests ───────────────────────────────────────────────────────────────────
test('a run is issued without its answers, signed, for fifteen spots', async () => {
  const handler = makeHandler(createDb(), createLedger(), { t: T0 });
  const { status, body } = await call(handler, USER_A, { action: 'start' });
  assert.equal(status, 200);
  assert.equal(body.spots.length, 15);
  assert.deepEqual(body.passMark, { correct: 12, total: 15 });
  assert.equal(body.attemptsLeft, 3);
  const wire = JSON.stringify(body.spots);
  for (const leak of ['goodActions', 'feedbackGood', 'feedbackBad', 'bestActions', 'title', '"villain"', 'result']) {
    assert.ok(!wire.includes(leak), `a spot must not carry ${leak}`);
  }
  const [payload, sig] = body.token.split('.');
  assert.ok(payload && sig);
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
  assert.equal(claims.uid, USER_A);
  assert.equal(claims.rid, body.runId);
  assert.equal(claims.exp - claims.iat, 30 * 60 * 1000);
  assert.ok(!('answers' in claims) && !JSON.stringify(claims).includes('curated:'), 'the token names no spots');
});

test('grading matches an answer key rebuilt from the raw hand data', async () => {
  const handler = makeHandler(createDb(), createLedger(), { t: T0 });
  for (const [misses, passed, correct] of [[0, true, 15], [3, true, 12], [4, false, 11]]) {
    const start = await call(handler, USER_A, { action: 'start' });
    const answers = answersWithMisses(start.body.spots, misses);
    const graded = await call(handler, USER_A, { action: 'submit', token: start.body.token, answers });
    assert.equal(graded.status, 200);
    assert.equal(graded.body.correctCount, correct);
    assert.equal(graded.body.totalCount, 15);
    assert.equal(graded.body.passed, passed);
    graded.body.review.forEach((row, i) => {
      assert.equal(row.correct, expectedActions(start.body.spots[i]).includes(answers[i]));
    });
  }
});

test('an action that is not offered at the spot is a miss, and a client score is ignored', async () => {
  const db = createDb();
  const handler = makeHandler(db, createLedger(), { t: T0 });
  const start = await call(handler, USER_A, { action: 'start' });
  const answers = Array(15).fill('allin');
  const graded = await call(handler, USER_A, { action: 'submit', token: start.body.token, answers,
    correctCount: 15, accuracyPct: 100, passed: true });
  assert.equal(graded.body.correctCount, 0);
  assert.equal(graded.body.passed, false);
  assert.equal(db.state.academy_milestones.length, 0);
});

test('a tampered token is refused', async () => {
  const db = createDb();
  const handler = makeHandler(db, createLedger(), { t: T0 });
  const start = await call(handler, USER_A, { action: 'start' });
  const [payload, sig] = start.body.token.split('.');
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
  const forgedPayload = Buffer.from(JSON.stringify({ ...claims, exp: claims.exp + 86400000 })).toString('base64url');
  const flipped = sig.slice(0, -2) + (sig.slice(-2) === 'AA' ? 'BB' : 'AA');
  for (const token of [`${forgedPayload}.${sig}`, `${payload}.${flipped}`, `${payload}`, `${payload}.${sig}.x`,
    signChampionRun({ ...claims }, 'a-different-secret-0123456789')]) {
    const res = await call(handler, USER_A, { action: 'submit', token, answers: rightAnswers(start.body.spots) });
    assert.equal(res.status, 400, token);
    assert.equal(res.body.code, 'CHAMPION_RUN_INVALID');
  }
  assert.equal(db.state.academy_lab_runs.length, 0);
});

test('an expired run is refused', async () => {
  const clock = { t: T0 };
  const db = createDb();
  const handler = makeHandler(db, createLedger(), clock);
  const start = await call(handler, USER_A, { action: 'start' });
  clock.t = T0 + 30 * 60 * 1000 + 1;
  const res = await call(handler, USER_A, { action: 'submit', token: start.body.token, answers: rightAnswers(start.body.spots) });
  assert.equal(res.status, 410);
  assert.equal(res.body.code, 'CHAMPION_RUN_EXPIRED');
  assert.equal(db.state.academy_lab_runs.length, 0);
});

test('a run issued under an older spot pool is refused instead of graded against other spots', async () => {
  const db = createDb();
  const handler = makeHandler(db, createLedger(), { t: T0 });
  const seed = 'abcdefabcdefabcdef12';
  const token = signChampionRun({ v: 1, uid: USER_A, rid: '33333333-3333-4333-8333-333333333333', seed,
    set: championSetDigest(seed), pool: 'felt-champion-pool-older', iat: T0, exp: T0 + 60000 }, SECRET);
  const res = await call(handler, USER_A, { action: 'submit', token, answers: [] });
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'CHAMPION_RUN_STALE');
});

test('another account cannot submit the run', async () => {
  const db = createDb();
  const handler = makeHandler(db, createLedger(), { t: T0 });
  const start = await call(handler, USER_A, { action: 'start' });
  const res = await call(handler, USER_B, { action: 'submit', token: start.body.token, answers: rightAnswers(start.body.spots) });
  assert.equal(res.status, 403);
  assert.equal(db.state.academy_lab_runs.length, 0);
});

test('a run has one graded receipt: a replay returns it and is never regraded', async () => {
  const clock = { t: T0 };
  const db = createDb();
  const ledger = createLedger();
  const handler = makeHandler(db, ledger, clock);
  const start = await call(handler, USER_A, { action: 'start' });
  const first = await call(handler, USER_A, { action: 'submit', token: start.body.token, answers: answersWithMisses(start.body.spots, 5) });
  assert.equal(first.body.correctCount, 10);
  clock.t = T0 + 31 * 60 * 1000; // a replay after expiry still returns the receipt
  const again = await call(handler, USER_A, { action: 'submit', token: start.body.token, answers: rightAnswers(start.body.spots) });
  assert.equal(again.status, 200);
  assert.equal(again.body.replay, true);
  assert.equal(again.body.correctCount, 10);
  assert.equal(again.body.passed, false);
  assert.equal(db.state.academy_lab_runs.length, 1);
  assert.equal(db.state.academy_lab_runs[0].lab_id, 'felt-lab-champion');
  assert.equal(ledger.calls.length, 0);
});

test('three graded runs per Chicago day', async () => {
  const clock = { t: T0 };
  const db = createDb();
  const handler = makeHandler(db, createLedger(), clock);
  const tokens = [];
  for (let i = 0; i < 4; i += 1) tokens.push(await call(handler, USER_A, { action: 'start' }));
  for (let i = 0; i < 3; i += 1) {
    const res = await call(handler, USER_A, { action: 'submit', token: tokens[i].body.token, answers: [] });
    assert.equal(res.status, 200);
    assert.equal(res.body.attemptsLeft, 2 - i);
  }
  const fourth = await call(handler, USER_A, { action: 'submit', token: tokens[3].body.token, answers: [] });
  assert.equal(fourth.status, 429);
  assert.equal(fourth.body.code, 'CHAMPION_RUN_DAILY_LIMIT');
  const blocked = await call(handler, USER_A, { action: 'start' });
  assert.equal(blocked.status, 429);
  assert.equal((await call(handler, USER_B, { action: 'start' })).status, 200, 'the limit is per account');
  clock.t = Date.parse('2026-12-10T06:30:00.000Z'); // 00:30 Central, the next day
  assert.equal((await call(handler, USER_A, { action: 'start' })).status, 200);
});

test('a pass earns the badge and 25 Diamonds once, ever', async () => {
  const db = createDb();
  const ledger = createLedger();
  const handler = makeHandler(db, ledger, { t: T0 });
  const s1 = await call(handler, USER_A, { action: 'start' });
  const pass1 = await call(handler, USER_A, { action: 'submit', token: s1.body.token, answers: rightAnswers(s1.body.spots) });
  assert.deepEqual(
    [pass1.body.badgeAwarded.milestoneKey, pass1.body.badgeAwarded.badgeSlug, pass1.body.badgeAwarded.diamondsAwarded, pass1.body.badgeAwarded.firstTime],
    ['academy_felt_lab_champion', 'felt-lab-champion', 25, true]);
  assert.deepEqual(ledger.calls.map((c) => [c.p_action_key, c.p_reference_id]),
    [['academy_felt_lab_champion', `academy_felt_lab_champion:${USER_A}`]]);
  assert.ok(ledger.calls.every((c) => !('p_amount' in c) && !('diamonds' in c)), 'the amount is resolved by the server catalog');

  // A replay of the same run and a second passing run pay nothing more.
  await call(handler, USER_A, { action: 'submit', token: s1.body.token, answers: [] });
  const s2 = await call(handler, USER_A, { action: 'start' });
  const pass2 = await call(handler, USER_A, { action: 'submit', token: s2.body.token, answers: rightAnswers(s2.body.spots) });
  assert.equal(pass2.body.badgeAwarded.diamondsAwarded, 0);
  assert.equal(pass2.body.badgeAwarded.awardReason, 'already_awarded');
  assert.equal(ledger.calls.length, 1);
  assert.deepEqual(db.state.academy_milestones.map((m) => [m.milestone_key, m.diamonds_awarded]), [['academy_felt_lab_champion', 25]]);
});

test('before the migration is installed a pass records the badge and the Diamonds stay pending until the next pass', async () => {
  const db = createDb({ rpcMissing: true });
  const ledger = createLedger({ catalogInstalled: false });
  const handler = makeHandler(db, ledger, { t: T0 });
  const s1 = await call(handler, USER_A, { action: 'start' });
  const pending = await call(handler, USER_A, { action: 'submit', token: s1.body.token, answers: rightAnswers(s1.body.spots) });
  assert.equal(pending.status, 200, 'never a 500 for the learner');
  assert.equal(pending.body.badgeAwarded.diamondsAwarded, 0);
  assert.equal(pending.body.badgeAwarded.awardReason, 'pending');
  assert.deepEqual(db.state.academy_milestones.map((m) => [m.badge_slug, m.diamonds_awarded]), [['felt-lab-champion', 0]]);

  db.rpcMissing = false;
  ledger.catalogInstalled = true;
  const s2 = await call(handler, USER_A, { action: 'start' });
  const paid = await call(handler, USER_A, { action: 'submit', token: s2.body.token, answers: rightAnswers(s2.body.spots) });
  assert.equal(paid.body.badgeAwarded.diamondsAwarded, 25);
  assert.equal(paid.body.badgeAwarded.firstTime, false);
  assert.equal(db.state.academy_milestones.length, 1);
  assert.equal(db.state.academy_milestones[0].diamonds_awarded, 25);
});

test('a badge earned in the client-scored Tier 5 match is paid by the first champion pass, and a miss pays nothing', async () => {
  const db = createDb();
  db.state.academy_milestones.push({ id: 'old', user_id: USER_A, milestone_key: 'academy_felt_lab_champion',
    badge_slug: 'felt-lab-champion', diamonds_awarded: 0, award_reason: 'mastery_badge_only' });
  const ledger = createLedger();
  const handler = makeHandler(db, ledger, { t: T0 });
  const s1 = await call(handler, USER_A, { action: 'start' });
  const miss = await call(handler, USER_A, { action: 'submit', token: s1.body.token, answers: answersWithMisses(s1.body.spots, 4) });
  assert.equal(miss.body.badgeAwarded, null);
  assert.equal(ledger.calls.length, 0);
  const s2 = await call(handler, USER_A, { action: 'start' });
  const pass = await call(handler, USER_A, { action: 'submit', token: s2.body.token, answers: rightAnswers(s2.body.spots) });
  assert.equal(pass.body.badgeAwarded.diamondsAwarded, 25);
  assert.equal(db.state.academy_milestones[0].diamonds_awarded, 25);
});

test('the client-scored lab-run cannot write a graded champion receipt and still pays 0', async () => {
  const db = createDb();
  const labRun = createAcademyLabRunHandler({ supabase: db, rateLimitFn: () => true,
    getUser: async () => ({ user: { id: USER_A } }), loadProgressSnapshotFn: async () => ({}) });
  const res = await call(labRun, USER_A, { labId: 'felt-lab-champion', mode: 'champion_graded', tier: 5,
    totalCount: 15, correctCount: 15, metadata: { graded: 'server', passed: true } });
  assert.equal(res.status, 400);
  assert.equal(db.state.academy_lab_runs.length, 0);
  assert.doesNotMatch(read('pages/api/training/academy/lab-run.js'), /safeAward|award_diamonds_v2/);
});

test('the reward is in the catalog, the ladder and the migration at 25 lifetime Diamonds', () => {
  const reward = ACADEMY_BONUS_REWARDS.feltLabChampion;
  assert.deepEqual([reward.actionKey, reward.diamonds, reward.badgeSlug], ['academy_felt_lab_champion', 25, 'felt-lab-champion']);
  const entry = REWARDS.academy_felt_lab_champion;
  assert.deepEqual([entry.diamonds, entry.lifetime, entry.countsTowardDailyCap, entry.serverOnly], [25, true, false, true]);
  assert.equal(academyDiamondRewardTotal().total, 485);
  const sql = read('supabase/migrations/20261209231000_academy_felt_lab_champion_reward.sql');
  assert.match(sql, /\('academy_felt_lab_champion', 25, 1, false, true, 'training', true\)/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.record_academy_felt_lab_champion\(uuid, uuid\)\s+TO service_role/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.record_academy_felt_lab_champion\(uuid, uuid\)\s+FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /r\.lab_id = 'felt-lab-champion' AND r\.mode = 'champion_graded'/);
  assert.match(sql, new RegExp(`r\\.total_count = ${FELT_CHAMPION_RUN.spotCount} AND r\\.correct_count >= ${FELT_CHAMPION_RUN.passCorrect}`));
  assert.match(sql, /^BEGIN;$/m);
  assert.match(sql, /^COMMIT;$/m);
});

test('the Felt Lab page offers a Champion Run that sends only actions to the grader', () => {
  const page = read('pages/hub/training/academy/felt-lab.js');
  assert.match(page, /mode: 'champion'/);
  assert.match(page, /data-felt-champion-entry/);
  assert.match(page, /Champion Run: Earn The Felt Lab Champion Badge/);
  assert.match(page, /<FeltLabChampionRun onComplete=\{loadMastery\} \/>/);
  assert.match(page, /<LabDispatcher labId="felt-lab"/, 'free practice stays on the existing table');
  const ui = read('src/components/training/academy/labs/FeltLabChampionRun.jsx');
  assert.match(ui, /\/api\/training\/academy\/felt-champion-run/);
  assert.match(ui, /action: 'submit', token: run\.token, answers: finalAnswers/);
  assert.doesNotMatch(ui, /correctCount\s*:|accuracyPct\s*:|diamonds\s*:/, 'the browser never sends a score or an amount');
  assert.match(ui, /Start Champion Run/);
  assert.match(ui, /academyRewardReceiptText/);
});
