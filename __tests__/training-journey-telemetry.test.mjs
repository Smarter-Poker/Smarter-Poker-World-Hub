import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm';
import * as journeyContract from '../src/lib/training/trainingJourneyContract.mjs';
import { trainingAttemptResumeKey } from '../src/lib/training/browserAttemptResume.mjs';
import { getGameById } from '../src/data/TRAINING_LIBRARY.js';

const GAME = 'mtt-013';
const LAUNCH = '95f0364c-683d-4a3a-af91-8af29ab204bc';
const SESSION = `session-${LAUNCH}`;
const EVENT = { launchId: LAUNCH, gameId: GAME, stage: 'play', viewport: 'mobile' };
const CONTRACT = '../../../src/lib/training/trainingJourneyContract.mjs';

async function loadModule(filename, dependencies, globals = {}) {
  const context = createContext(globals);
  const source = readFileSync(new URL(`../${filename}`, import.meta.url), 'utf8');
  const module = new SourceTextModule(source, { context, identifier: filename });
  await module.link((specifier) => {
    const exports = dependencies[specifier];
    assert.ok(exports, `Unhandled dependency ${specifier}`);
    return new SyntheticModule(Object.keys(exports), function setExports() {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
    }, { context });
  });
  await module.evaluate();
  return module.namespace;
}

test('journey markers use the browser resume nonce and emit only bounded events, once per tab', async () => {
  const requests = [];
  let now = 10_000;
  const persisted = new Map();
  const dependencies = {
    '../authUtils': { getAccessToken: () => 'synthetic-token' },
    './trainingJourneyContract.mjs': journeyContract,
  };
  const globals = {
    Date: { now: () => now },
    window: {
      crypto: { randomUUID: () => LAUNCH },
      innerWidth: 390,
      sessionStorage: {
        getItem: key => persisted.get(key),
        setItem: (key, data) => persisted.set(key, data),
      },
    },
    fetch(url, options) {
      assert.equal(url, '/api/training/journey');
      assert.equal(options.keepalive, true);
      requests.push(JSON.parse(options.body));
      return Promise.reject(new Error('synthetic outage'));
    },
  };
  const lobby = await loadModule('src/lib/training/trainingJourney.js', dependencies, globals);
  assert.equal(lobby.startTrainingJourney(GAME), SESSION);
  assert.ok(trainingAttemptResumeKey({
    launchId: SESSION, gameId: GAME, userId: 'synthetic-user', configType: 'catalog-preset',
  }));
  const arena = await loadModule('src/lib/training/trainingJourney.js', dependencies, globals);
  now += 1250;
  arena.recordTrainingJourney(GAME, SESSION, 'decision-ready');
  arena.recordTrainingJourney(GAME, SESSION, 'decision-ready');
  arena.recordTrainingJourney('mtt-014', SESSION, 'answer-saved');
  arena.recordTrainingJourney(GAME, 'session-91f0364c-683d-4a3a-af91-8af29ab204bc', 'answer-saved');
  arena.recordTrainingJourney(GAME, SESSION, 'answer-saved');
  now += 250;
  arena.recordTrainingJourney(GAME, SESSION, 'results', now - 250);
  assert.deepEqual(requests, [
    EVENT,
    { ...EVENT, stage: 'decision-ready', elapsedMs: 1250 },
    { ...EVENT, stage: 'answer-saved' },
    { ...EVENT, stage: 'results', elapsedMs: 250 },
  ]);
});

test('journey storage and auth failures preserve a playable compatible route nonce', async () => {
  const client = await loadModule('src/lib/training/trainingJourney.js', {
    '../authUtils': { getAccessToken: () => null },
    './trainingJourneyContract.mjs': journeyContract,
  }, {
    window: {
      crypto: { randomUUID: () => LAUNCH },
      innerWidth: 1080,
      get sessionStorage() { throw new Error('Storage unavailable'); },
    },
    fetch: () => assert.fail('No token available for analytics'),
  });
  assert.equal(client.startTrainingJourney(GAME), SESSION);
  assert.doesNotThrow(() => client.recordTrainingJourney(GAME, SESSION, 'results'));
});

test('journey API requires verified auth and writes only allowlisted first-party fields', async () => {
  const rows = [];
  const route = await loadModule('pages/api/training/journey.js', {
    '../../../src/lib/serverAuth': {
      getServerUserWithFallback: async req => req.headers.authorization === 'Bearer fixture'
        ? { user: { id: 'verified-user' } } : { user: null },
    },
    '../../../src/lib/supabaseServerClient': {
      createClient: () => ({
        from(table) {
          assert.equal(table, 'training_events');
          return { insert: row => rows.push(JSON.parse(JSON.stringify(row))) };
        },
      }),
    },
    '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} } },
    '../../../src/data/TRAINING_LIBRARY': { getGameById },
    [CONTRACT]: journeyContract,
    '../../../src/lib/training/trainingPersistence.mjs': { runTrainingPersistenceQuery: async (query) => query() },
  }, { process: { env: {} } });
  const post = async (body, authorization = 'Bearer fixture', method = 'POST') => {
    const response = {
      headers: {},
      setHeader(name, value) { this.headers[name] = value; },
      status(code) { this.code = code; return this; },
      json(value) { this.body = value; },
    };
    await route.default({ method, headers: { authorization }, body }, response);
    return response;
  };

  assert.equal((await post(EVENT, 'Bearer stale')).code, 401);
  assert.equal((await post(EVENT, 'Bearer fixture', 'GET')).code, 405);
  for (const payload of [
    { ...EVENT, gameId: 'mtt-999' },
    { ...EVENT, viewport: '390x844' },
    { ...EVENT, stage: 'arbitrary-text' },
    { ...EVENT, answerId: 'fold' },
    { ...EVENT, source: 'https://example.test/private' },
    { ...EVENT, userId: 'forged-user' },
    { ...EVENT, elapsedMs: 10 },
    { ...EVENT, stage: 'results', elapsedMs: 600001 },
  ]) assert.equal((await post(payload)).code, 400);
  assert.equal(rows.length, 0);
  const accepted = await post(EVENT);
  assert.equal(accepted.code, 200);
  assert.equal(accepted.headers['Cache-Control'], 'private, no-store');
  assert.equal((await post({ ...EVENT, stage: 'results', elapsedMs: 250 })).code, 200);
  assert.deepEqual(rows, [{
    event_type: 'training_journey',
    session_id: LAUNCH,
    event_data: { game_id: GAME, stage: 'play', viewport: 'mobile' },
  }, {
    event_type: 'training_journey',
    session_id: LAUNCH,
    event_data: { game_id: GAME, stage: 'results', viewport: 'mobile', elapsed_ms: 250 },
  }]);
});

test('ops funnel reports use the same trusted global or owner scope as telemetry', async () => {
  const reports = [
    { id: 'r1', user_id: 'player-a', game_id: GAME, question_id: 'q1', reason: 'inaccurate_answer', created_at: '2026-12-14T10:00:00Z', resolved_at: null },
    { id: 'r2', user_id: 'player-b', game_id: GAME, question_id: 'q1', reason: 'inaccurate_answer', created_at: '2026-12-14T09:00:00Z', resolved_at: '2026-12-14T09:30:00Z' },
  ];
  async function request(user, reportFailure = null) {
    const operations = [];
    const tables = {
      training_events: [
        { id: 'e1', user_id: 'player-a', event_type: 'training_journey', event_data: { game_id: GAME, stage: 'play' } },
        { id: 'e2', user_id: 'player-b', event_type: 'training_journey', event_data: { game_id: GAME, stage: 'play' } },
      ],
      training_question_reports: reports,
    };
    const db = {
      from(table) {
        let rows = [...tables[table]];
        const query = {
          select(columns) { operations.push({ table, type: 'select', columns }); return this; },
          eq(column, value) { operations.push({ table, type: 'eq', column, value }); rows = rows.filter(row => row[column] === value); return this; },
          order() { return this; },
          limit(limit) { operations.push({ table, type: 'limit', limit }); rows = rows.slice(0, limit); return this; },
          then(resolve, reject) {
            if (table === 'training_question_reports' && reportFailure === 'rejected') return Promise.reject(new Error('synthetic report outage')).then(resolve, reject);
            const result = table === 'training_question_reports' && reportFailure === 'returned'
              ? { data: null, error: { message: 'synthetic report outage' } }
              : { data: rows, error: null };
            return Promise.resolve(result).then(resolve, reject);
          },
        };
        return query;
      },
    };
    const route = await loadModule('pages/api/training/ops-funnel.js', {
      '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user }) },
      '../../../src/lib/supabaseServerClient': { createClient: () => db },
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
      '../../../src/utils/trainingApiUtils': { withTiming: () => {} },
      '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
      [CONTRACT]: journeyContract,
    }, { process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.test', SUPABASE_SERVICE_ROLE_KEY: 'fixture-only' } }, console: { warn() {} } });
    const response = {
      headers: {},
      setHeader(name, value) { this.headers[name] = value; },
      status(code) { this.code = code; return this; },
      json(value) { this.body = JSON.parse(JSON.stringify(value)); },
    };
    await route.default({ method: 'GET', headers: { authorization: 'Bearer fixture' } }, response);
    return { response, operations };
  }

  const admin = await request({ id: 'admin', app_metadata: { role: 'admin' } });
  assert.equal(admin.response.code, 200);
  assert.equal(admin.response.body.scope, 'global');
  assert.equal(admin.response.body.stages.play, 2);
  assert.deepEqual(admin.response.body.reportCoverage, { scope: 'global', available: true, sampleCount: 2, limit: 250 });
  assert.deepEqual(admin.response.body.topReportedSpots, [{ gameId: GAME, questionId: 'q1', reportCount: 2, openCount: 1, topReason: 'inaccurate_answer' }]);
  assert.ok(!admin.operations.some(op => op.type === 'eq' && op.column === 'user_id'));

  for (const user of [
    { id: 'player-a' },
    { id: 'player-a', user_metadata: { role: 'admin', is_admin: true } },
  ]) {
    const result = await request(user);
    assert.equal(result.response.code, 200);
    assert.equal(result.response.body.scope, 'user');
    assert.equal(result.response.body.stages.play, 1);
    assert.deepEqual(result.response.body.reportCoverage, { scope: 'user', available: true, sampleCount: 1, limit: 250 });
    assert.deepEqual(result.response.body.topReportedSpots, [{ gameId: GAME, questionId: 'q1', reportCount: 1, openCount: 1, topReason: 'inaccurate_answer' }]);
    assert.deepEqual(result.operations.filter(op => op.type === 'eq' && op.column === 'user_id').map(op => [op.table, op.value]), [['training_events', 'player-a'], ['training_question_reports', 'player-a']]);
    assert.ok(!JSON.stringify(result.response.body).includes('player-b'));
  }

  const empty = await request({ id: 'player-c' });
  assert.deepEqual(empty.response.body.reportCoverage, { scope: 'user', available: true, sampleCount: 0, limit: 250 });
  assert.deepEqual(empty.response.body.topReportedSpots, []);

  for (const failure of ['returned', 'rejected']) {
    const result = await request({ id: 'player-a' }, failure);
    assert.equal(result.response.code, 200);
    assert.deepEqual(result.response.body.reportCoverage, { scope: 'user', available: false, sampleCount: null, limit: 250 });
    assert.deepEqual(result.response.body.topReportedSpots, []);
    assert.equal(result.response.body.stages.play, 1);
  }
});

test('dashboard binds ops telemetry to the active account and distinguishes unavailable reports', () => {
  const source = readFileSync(new URL('../pages/hub/training/session-dashboard.js', import.meta.url), 'utf8');
  for (const marker of [
    'useAuthUser()',
    'opsResult?.ownerId === opsOwnerId',
    'sequence === opsSequence.current && getAuthUser()?.id === opsOwnerId',
    'if (isCurrent() && res.ok && json?.success)',
    'reportCoverage?.available === false',
    'Question Reports Are Temporarily Unavailable',
    'No Question Reports In The Recent Sample',
    "'Global Question Reports' : 'Your Question Reports'",
  ]) assert.ok(source.includes(marker), marker);
});
