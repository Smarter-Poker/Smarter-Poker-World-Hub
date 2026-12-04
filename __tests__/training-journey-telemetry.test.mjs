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
