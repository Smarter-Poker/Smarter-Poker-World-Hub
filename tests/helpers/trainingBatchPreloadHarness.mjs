/**
 * Drive the REAL `pages/api/training/batch-preload.js` handler in-process.
 *
 * Solver geometry, source authority, cache persistence and receipt signing
 * use their real application modules. Editorial admission is explicitly
 * isolated because these historical geometry fixtures are not a reviewed
 * production corpus. The real empty-ledger API boundary has separate tests.
 * The four infrastructure boundaries that
 * cannot exist in a unit process are replaced, and every one sits outside the
 * logic under test:
 *   - the Supabase client (an in-memory fake implementing exactly the
 *     PostgREST/RPC calls the real code issues; the solver-catalog RPC applies
 *     the same filters, ordering and page limit as
 *     `training_solver_spot_candidates_v1`),
 *   - request authentication, the rate limiter and the error reporter.
 *
 * Shared by the attestation real-geometry suite and the campaign game matrix.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const nodeRequire = createRequire(import.meta.url);

// Application sources import siblings without a file extension because
// webpack resolves them in production. This hook performs that same extension
// resolution for Node. A single explicit test-only dependency binding isolates
// editorial admission from the historical engine/geometry fixtures. It never
// changes the runtime ledger or CommonJS resolution inside node_modules.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.startsWith('file:')
      && !context.parentURL.endsWith('/tests/helpers/trainingEditorialProtocolFixture.mjs')) {
      const candidate = specifier.startsWith('file:')
        ? fileURLToPath(specifier)
        : specifier.startsWith('.') ? path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier) : null;
      if (candidate === path.join(ROOT, 'src/lib/training/questionReviewGate.mjs')) {
        return nextResolve(pathToFileURL(path.join(ROOT, 'tests/helpers/trainingEditorialProtocolFixture.mjs')).href, context);
      }
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../'))
      && context.parentURL?.startsWith('file:')
      && !context.parentURL.includes('/node_modules/')) {
      const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
      if (!fs.existsSync(base) || fs.statSync(base).isDirectory()) {
        for (const extension of ['.js', '.mjs', '.ts']) {
          if (fs.existsSync(base + extension)) {
            return nextResolve(`${specifier}${extension}`, context);
          }
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

export function withSourceExtension(absolutePath) {
  if (fs.existsSync(absolutePath) && !fs.statSync(absolutePath).isDirectory()) return absolutePath;
  for (const extension of ['.js', '.mjs', '.ts']) {
    if (fs.existsSync(absolutePath + extension)) return absolutePath + extension;
  }
  return absolutePath;
}

/** Import a repository module by root-relative path (extension optional). */
export const load = (relativePath) => import(
  pathToFileURL(withSourceExtension(path.join(ROOT, relativePath))).href
);

const policyContract = await load('src/lib/training/solverPolicyContract.js');

export const SOLVER_CANDIDATE_RPC = 'training_solver_spot_candidates_v1';

/**
 * In-memory Supabase client. `catalogRows` are served through the bounded
 * solver-catalog RPC with its production filters; every other table starts
 * empty (production today: no admitted artifact, and this harness models an
 * empty `training_question_cache` unless `tables` seeds one).
 */
export function createInMemorySupabase({
  catalogRows = [],
  failCatalogRpc = false,
  tables: seededTables = {},
  // Per-table queue of PostgREST-shaped errors ({ code, message }) that the
  // next write attempts return, in order, before writes succeed again. Used to
  // replay a deadlock (40P01) or a hard constraint failure at the boundary.
  writeFaults = {},
  // The level the stand-in player has unlocked in every game when no
  // training_progress rows are seeded. Production holds a scored attempt to
  // training_progress.authority_level (fn_start_training_attempt_v2, and the
  // shared delivery's assertTrainingAttemptLevelUnlocked); this player has
  // passed every level unless a test says otherwise.
  unlockedLevel = 12,
} = {}) {
  const tables = new Map(Object.entries(seededTables).map(([name, rows]) => [name, structuredClone(rows)]));
  const progressSeeded = Object.hasOwn(seededTables, 'training_progress');
  const unlockedLevelFor = (userId, gameId) => {
    if (!progressSeeded) return unlockedLevel;
    const row = (tables.get('training_progress') || [])
      .find((candidate) => candidate.user_id === userId && candidate.game_id === gameId);
    return Math.max(1, Number(row?.authority_level) || 1);
  };
  const attemptsBySession = new Map();
  const pendingWriteFaults = new Map(Object.entries(writeFaults).map(([name, faults]) => [name, [...faults]]));
  const calls = { rpc: [], catalogRequests: [], catalogPages: 0, writes: [] };
  const tableRows = (name) => {
    if (!tables.has(name)) tables.set(name, []);
    return tables.get(name);
  };

  function solverCandidates(params) {
    calls.catalogPages += 1;
    calls.catalogRequests.push(structuredClone(params));
    if (failCatalogRpc) {
      return { data: null, error: { message: 'catalog authority unavailable', code: '57014' } };
    }
    const requested = new Set((params.p_family_stacks || [])
      .map((item) => `${item.game_type}|${Number(item.stack_depth)}`));
    const limit = Math.max(1, Math.min(128, Number(params.p_limit ?? 12)));
    const data = catalogRows
      .filter((row) => requested.has(`${row.game_type}|${row.stack_depth}`)
        && (!params.p_position || row.strategy_matrix_v2.position === params.p_position)
        && (!params.p_artifact_id || row.id === params.p_artifact_id)
        && (!params.p_scenario_hash || row.scenario_hash === params.p_scenario_hash)
        && (!params.p_street || row.street === params.p_street)
        && (!params.p_lower_inclusive || row.id >= params.p_lower_inclusive)
        && (!params.p_lower_exclusive || row.id > params.p_lower_exclusive)
        && (!params.p_upper_exclusive || row.id < params.p_upper_exclusive))
      .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
      .slice(0, limit)
      // PostgREST returns fresh JSON for every call; the engine mutates rows.
      .map((row) => structuredClone(row));
    return { data, error: null };
  }

  // PostgREST builders are thenables that also accept `abortSignal()`; the
  // real persistence wrapper refuses anything else.
  function builder(execute) {
    const query = {
      abortSignal() { return query; },
      then(resolve, reject) { return Promise.resolve().then(execute).then(resolve, reject); },
    };
    return query;
  }

  function rpc(name, params = {}) {
    calls.rpc.push(name);
    return builder(() => {
      if (name === SOLVER_CANDIDATE_RPC) return solverCandidates(params);
      if (name === 'fn_start_training_attempt_v2') {
        // As the database: campaign, custom and daily attempts without a
        // parent start no higher than the unlocked level.
        if (!params.p_parent_attempt_id
          && ['campaign', 'custom', 'daily'].includes(String(params.p_session_kind).toLowerCase())
          && Number(params.p_level) > unlockedLevelFor(params.p_user_id, String(params.p_game_id).trim())) {
          return { data: { success: false, status: 403, code: 'TRAINING_ATTEMPT_LEVEL_LOCKED', error: 'This Training level has not been unlocked.' }, error: null };
        }
        const key = JSON.stringify([params.p_user_id, params.p_client_nonce]);
        if (!attemptsBySession.has(key)) attemptsBySession.set(key, randomUUID());
        return { data: { success: true, attemptId: attemptsBySession.get(key) }, error: null };
      }
      if (name === 'fn_training_attempt_record_served_batch_v1') {
        return { data: { questionCount: (params.p_deliveries || []).length }, error: null };
      }
      throw new Error(`Unexpected RPC at the Supabase boundary: ${name}`);
    });
  }

  function from(tableName) {
    const state = {
      filters: [], write: null, order: null, limit: null, returning: false, single: false,
    };
    const matches = (row) => state.filters.every((filter) => filter(row));
    const execute = () => {
      const rows = tableRows(tableName);
      if (state.write) {
        const conflictColumns = String(state.write.options?.onConflict || '')
          .split(',').map((column) => column.trim()).filter(Boolean);
        calls.writes.push({
          table: tableName,
          onConflict: conflictColumns,
          keys: state.write.rows.map((row) => (conflictColumns.length === 1 ? row?.[conflictColumns[0]] : null)),
        });
        const fault = pendingWriteFaults.get(tableName)?.shift();
        if (fault) return { data: null, error: { ...fault } };
        const written = [];
        for (const candidate of state.write.rows) {
          const row = structuredClone(candidate);
          if (tableName === 'training_attempt_hands') row.status ??= 'allocated';
          if (tableName === 'training_question_cache') {
            // Stands in for the database trigger that seals the policy checksum.
            row.policy_checksum = createHash('sha256')
              .update(policyContract.stablePolicyJson(row.canonical_policy))
              .digest('hex');
          }
          const existingIndex = conflictColumns.length === 0 ? -1 : rows.findIndex((existing) => (
            conflictColumns.every((column) => existing[column] === row[column])
          ));
          if (existingIndex >= 0) {
            if (!state.write.options?.ignoreDuplicates) rows[existingIndex] = row;
            written.push(rows[existingIndex]);
          } else {
            rows.push(row);
            written.push(row);
          }
        }
        const returned = state.single ? written[0] ?? null : written;
        return { data: state.returning ? structuredClone(returned) : null, error: null };
      }
      if (tableName === 'training_progress' && !progressSeeded) {
        // An unseeded stand-in answers the unlocked level for any player/game.
        const row = { authority_level: unlockedLevel };
        return { data: state.single ? row : [row], error: null };
      }
      let selected = rows.filter(matches);
      if (state.order) {
        const { column, ascending } = state.order;
        selected = [...selected].sort((left, right) => (
          (left[column] < right[column] ? -1 : left[column] > right[column] ? 1 : 0)
            * (ascending ? 1 : -1)
        ));
      }
      if (state.limit !== null) selected = selected.slice(0, state.limit);
      if (state.single) {
        if (selected.length > 1) return { data: null, error: { code: 'PGRST116', message: 'multiple rows' } };
        return { data: structuredClone(selected[0] ?? null), error: null };
      }
      return { data: structuredClone(selected), error: null };
    };
    const query = {
      select() { if (state.write) state.returning = true; return query; },
      eq(column, value) { state.filters.push((row) => row[column] === value); return query; },
      in(column, values) { state.filters.push((row) => values.includes(row[column])); return query; },
      like(column, pattern) {
        const source = String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
        const regex = new RegExp(`^${source}$`, 's');
        state.filters.push((row) => regex.test(String(row[column] ?? '')));
        return query;
      },
      gte(column, value) { state.filters.push((row) => row[column] >= value); return query; },
      lte(column, value) { state.filters.push((row) => row[column] <= value); return query; },
      order(column, { ascending = true } = {}) { state.order = { column, ascending }; return query; },
      limit(count) { state.limit = count; return query; },
      upsert(rows, options) { state.write = { rows: Array.isArray(rows) ? rows : [rows], options }; return query; },
      maybeSingle() { state.single = true; return query; },
      abortSignal() { return query; },
      then(resolve, reject) { return Promise.resolve().then(execute).then(resolve, reject); },
    };
    return query;
  }

  return { rpc, from, calls, tables };
}

const ROUTE_INFRASTRUCTURE = Object.freeze([
  '../../../src/lib/serverAuth',
  '../../../src/lib/supabaseServerClient',
  '../../../src/lib/apiRateLimit',
  '../../../src/lib/apiErrorHandler',
]);
const compiledRoutes = new Map();

function compiledQuestionRoute(route) {
  if (!compiledRoutes.has(route)) {
    const filename = `pages/api/training/${route}.js`;
    const source = fs.readFileSync(path.join(ROOT, filename), 'utf8');
    const babel = nodeRequire('@babel/core');
    compiledRoutes.set(route, babel.transformSync(source, {
      babelrc: false,
      configFile: false,
      filename,
      comments: false,
      plugins: [nodeRequire('@babel/plugin-transform-modules-commonjs')],
      sourceType: 'module',
    }).code);
  }
  return compiledRoutes.get(route);
}

/** Compile the real route from source over the given Supabase boundary. */
export async function loadRealBatchPreloadRoute(db, { authUserId }) {
  return (await loadRealBatchPreloadModule(db, { authUserId })).default;
}

/**
 * The same compile, returning the whole module. `privateNames` lists
 * module-private functions (the route does not export them) to hand back
 * alongside the exports, so a test can call the exact function the handler
 * calls instead of a copy of it.
 */
export async function loadRealBatchPreloadModule(db, { authUserId, privateNames = [] } = {}) {
  return loadQuestionRouteModule('batch-preload', db, { authUserId, privateNames });
}

async function loadQuestionRouteModule(route, db, { authUserId, privateNames = [], editorialServices = null }) {
  const compiled = compiledQuestionRoute(route);
  const dependencies = {
    '../../../src/lib/serverAuth': {
      getServerUserWithFallback: async () => ({ user: { id: authUserId }, error: null }),
    },
    '../../../src/lib/supabaseServerClient': { createClient: () => db },
    '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
    '../../../src/lib/apiErrorHandler': { reportApiError() {} },
  };
  const specifiers = new Set(Array.from(
    compiled.matchAll(/\b(?:require|import)\(["']([^"']+)["']\)/g),
    (match) => match[1],
  ));
  for (const specifier of specifiers) {
    if (ROUTE_INFRASTRUCTURE.includes(specifier)) continue;
    // Everything else is the real application module.
    dependencies[specifier] = { __esModule: true, ...await load(path.join('pages/api/training', specifier)) };
  }
  // Admission regressions can bind a complete test-only ledger to the real
  // review evaluator, delivery service and receipt signer. Legacy geometry
  // fixtures retain their existing explicitly isolated editorial dependency.
  if (editorialServices) {
    for (const [specifier, service] of [
      ['../../../src/lib/training/questionReviewGate.mjs', editorialServices.gate],
      ['../../../src/lib/training/trainingAttemptDelivery.mjs', editorialServices.attempt],
      ['../../../src/lib/training/gradingReceipt.mjs', editorialServices.receipt],
    ]) dependencies[specifier] = { ...dependencies[specifier], ...service };
  }
  const routeModule = { exports: {} };
  for (const name of privateNames) assert.match(name, /^[A-Za-z_$][\w$]*$/);
  const exposePrivate = privateNames
    .map((name) => `\nmodule.exports.__private_${name} = ${name};`)
    .join('');
  new Function('require', 'module', 'exports', compiled + exposePrivate)((specifier) => {
    assert.ok(dependencies[specifier], `Unexpected ${route} dependency: ${specifier}`);
    return dependencies[specifier];
  }, routeModule, routeModule.exports);
  return routeModule.exports;
}

/**
 * Source/transport fixtures do not certify editorial admission. Bind that
 * boundary explicitly instead of depending on a process-global resolve hook:
 * CHECK 8 statically imports many suites in one graph and may already have
 * loaded the real reviewer before this harness evaluates.
 *
 * The attempt module is compiled unchanged with explicit dependency bindings
 * because its round review is a direct import, outside its receipt factory.
 * Every source, policy, geometry, difficulty and persistence check stays real.
 */
export async function createEditorialProtocolTestServices() {
  const gate = await import('./trainingEditorialProtocolFixture.mjs');
  const receipts = await load('src/lib/training/gradingReceipt.mjs');
  const receipt = receipts.createTrainingGradingReceiptService({
    assertQuestionReviewed: gate.assertTrainingQuestionReviewed,
  });
  const filename = 'src/lib/training/trainingAttemptDelivery.mjs';
  const compiled = nodeRequire('@babel/core').transformSync(
    fs.readFileSync(path.join(ROOT, filename), 'utf8'),
    {
      babelrc: false,
      configFile: false,
      filename,
      plugins: [nodeRequire('@babel/plugin-transform-modules-commonjs')],
      sourceType: 'module',
    },
  ).code;
  const dependencies = {
    './questionReviewGate.mjs': { __esModule: true, ...gate },
    './gradingReceipt.mjs': { __esModule: true, ...receipts, ...receipt },
  };
  for (const [, specifier] of compiled.matchAll(/\brequire\(["']([^"']+)["']\)/g)) {
    if (dependencies[specifier]) continue;
    const module = specifier.startsWith('.')
      ? await load(path.join(path.dirname(filename), specifier))
      : await import(specifier);
    dependencies[specifier] = { __esModule: true, ...module };
  }
  const attemptModule = { exports: {} };
  new Function('require', 'module', 'exports', compiled)((specifier) => {
    assert.ok(dependencies[specifier], `Unexpected attempt dependency: ${specifier}`);
    return dependencies[specifier];
  }, attemptModule, attemptModule.exports);
  return { gate, receipt, attempt: attemptModule.exports };
}

/** An isolated ledger never changes the runtime approval file or database. */
export async function createEditorialReviewTestServices(ledger) {
  const review = await load('src/lib/training/questionReviewContract.mjs');
  const gate = await load('src/lib/training/questionReviewGate.mjs');
  const receipts = await load('src/lib/training/gradingReceipt.mjs');
  const attempts = await load('src/lib/training/trainingAttemptDelivery.mjs');
  const assertQuestionReviewed = (canonical, served = canonical, gameId = canonical?.gameId) => {
    const verdict = review.evaluateTrainingQuestionReview(canonical, ledger, gameId);
    if (!verdict.eligible) throw new gate.TrainingQuestionReviewError(verdict.reason);
    if (!review.reviewedPresentationMatches(canonical, served)) {
      throw new gate.TrainingQuestionReviewError('final_choices_differ_from_reviewed_choices');
    }
  };
  const receipt = receipts.createTrainingGradingReceiptService({ assertQuestionReviewed });
  return {
    gate: {
      assertTrainingQuestionReviewed: assertQuestionReviewed,
      readReviewedTrainingQuestionCandidates: gate.createTrainingReviewedCandidateReader(ledger),
      hasReviewedExerciseBank: gameId => (gate.ledgerHasReviewedExerciseBank ?? gate.hasReviewedExerciseBank)(gameId, ledger),
      trainingGameHasReviewedQuestions: (gameId) => gate.reviewedTrainingQuestionCandidateIds(ledger, gameId).length > 0,
      trainingRoundReviewEligibility: review.validateReviewedRoundVariety,
    },
    receipt,
    attempt: attempts.createTrainingAttemptDeliveryService({
      assertQuestionReviewed,
      prepareQuestion: receipt.prepareTrainingQuestionForDelivery,
    }),
  };
}

export function createApiResponse() {
  return {
    statusCode: 200,
    headersSent: false,
    body: null,
    setHeader() { return this; },
    end() { this.headersSent = true; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; this.headersSent = true; return this; },
  };
}

/**
 * Issue one GET to the real handler. `console.warn` output is captured as the
 * server log (the route's only diagnostic channel) and restored afterwards; a
 * throwaway per-call grading secret is installed, never a deployed credential.
 */
export const invokeBatchPreload = (options) => invokeQuestionRoute('batch-preload', options);
export const invokeGetQuestion = (options) => invokeQuestionRoute('get-question', options);

async function invokeQuestionRoute(route, {
  db,
  query,
  authUserId,
  env = {},
  diagnosticsPrefix = null,
  editorialServices = null,
}) {
  const handler = (await loadQuestionRouteModule(route, db, { authUserId, editorialServices })).default;
  const response = createApiResponse();
  const previousEnv = {};
  const nextEnv = {
    TRAINING_GRADING_RECEIPT_SECRET: randomBytes(32).toString('hex'),
    ...env,
  };
  for (const [name, value] of Object.entries(nextEnv)) {
    previousEnv[name] = process.env[name];
    if (value === undefined || value === null) delete process.env[name];
    else process.env[name] = value;
  }
  const serverLog = [];
  const originalWarn = console.warn;
  const originalDebug = console.debug;
  console.warn = (...args) => { serverLog.push(args); };
  console.debug = () => {};
  try {
    await handler({
      method: 'GET',
      headers: { authorization: 'Bearer test-token' },
      query,
    }, response);
  } finally {
    console.warn = originalWarn;
    console.debug = originalDebug;
    for (const [name, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
  const diagnostics = diagnosticsPrefix
    ? serverLog.filter((args) => args[0] === diagnosticsPrefix).map((args) => JSON.parse(args[1]))
    : [];
  if (response.statusCode >= 500) {
    // Surface the route's own diagnosis; a bare 500 is useless in CI output.
    console.error(`[${route} harness] route failed`, JSON.stringify(serverLog.map((args) => (
      args.map((arg) => (arg instanceof Error ? `${arg.message}\n${arg.stack}` : arg))
    )), null, 2));
  }
  return { response, serverLog, diagnostics };
}
