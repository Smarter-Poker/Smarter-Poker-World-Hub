import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SourceTextModule, createContext } from 'node:vm';

function read(file) {
  return readFileSync(new URL('../' + file, import.meta.url), 'utf8');
}
async function fixture() {
  const cache = new Map();
  const calls = [];
  const controller = new AbortController();
  let id = 'first';
  const setup = {
    world: 'poker',
    accountId: id,
    currentUser: () => id,
    token: () => 'fixture',
    signal: controller.signal,
  };
  const host = {
    open: async ({ world, claim }) => {
      if (claim && !(await claim())) return false;
      calls.push(world);
      return true;
    },
  };
  const replies = [];
  const window = { setTimeout: () => 1, clearTimeout() {}, SmarterFirstTable: host, SmarterWorldTours: host };
  const context = createContext({
    window,
    localStorage: { getItem: (k) => cache.get(k), setItem: (k, v) => cache.set(k, v) },
    fetch: async (url, init) => {
      assert.equal(url, '/api/hub/claim-tutorial');
      assert.equal(init.method, 'POST');
      assert.equal(init.headers.Authorization, 'Bearer fixture');
      assert.deepEqual(Object.keys(JSON.parse(init.body)), ['world']);
      assert.equal(init.signal, controller.signal);
      const reply = replies.shift();
      return { status: reply.status || 200, json: () => reply };
    },
    document: {
      createElement: () => ({ remove() {}, addEventListener() {} }),
      head: { appendChild: (tag) => tag.onerror() },
    },
  });
  const mod = new SourceTextModule(read('src/tutorials/worldTour.js'), { context });
  await mod.link(() => {
    throw new Error('Unexpected Import');
  });
  await mod.evaluate();
  return {
    run: (options) => mod.namespace.startWorldTour({ ...setup, ...options }),
    cache,
    calls,
    window,
    replies,
    controller,
    switchUser: () => {
      id = 'second';
    },
  };
}

test('each world has its own admission and replay never claims a visit', async () => {
  const { run, cache, calls, replies } = await fixture();
  replies.push({ admitted: true }, { admitted: false }, { admitted: true });
  assert.equal(await run(), true);
  assert.equal(await run(), false);
  assert.equal(cache.get('sp:tour:v1:poker:first'), '1');
  assert.equal(await run({ world: 'training' }), false);
  assert.equal(await run({ world: 'media' }), true);
  assert.equal(await run({ world: 'training', manual: true }), true);
  assert.deepEqual(calls, ['poker', 'media', 'training']);
  assert.equal(await run({ world: 'unknown', manual: true }), false);
});

test('a failed load, missing session, stale identity or inconclusive claim never consumes local entry', async () => {
  const { run, cache, calls, replies, window, switchUser, controller } = await fixture();
  replies.push({ status: 401 }, { status: 503 }, { admitted: 'yes' }, { admitted: true });
  assert.equal(await run({ token: () => null }), false);
  for (let i = 0; i < 3; i++) assert.equal(await run(), false);
  delete window.SmarterWorldTours;
  await assert.rejects(run({ world: 'media' }), /Unavailable/);
  const waiting = run();
  switchUser();
  assert.equal(await waiting, false);
  controller.abort();
  assert.equal(await run({ manual: true }), false);
  assert.equal(replies.length, 1);
  assert.equal(cache.size, 0);
  assert.deepEqual(calls, []);
});

test('each Hub destination has an individually playable guide with complete full-phone media', async () => {
  const { guideForPage } = await import('../src/tutorials/pageGuideRoutes.mjs');
  const guides = JSON.parse(read('src/tutorials/pageGuides.json'));
  const keys = [
    'bankroll-manager',
    'club-commander',
    'marketplace',
    'news',
    'personal-assistant',
    'poker-academy',
    'poker-near-me',
    'poker-tools',
    'preflop-charts',
    'social-media',
    'toke-tracker',
    'training',
    'trivia',
    'video-library',
  ];
  assert.deepEqual(Object.keys(guides).sort(), keys);
  assert.equal(guideForPage('/hub/diamond-store').id, 'marketplace');
  assert.equal(guideForPage('/hub/training/academy').id, 'poker-academy');
  assert.equal(guideForPage('/hub/training/academy/lesson'), null);
  const used = new Set();
  for (const [id, guide] of Object.entries(guides)) {
    if (id !== 'club-commander') assert.deepEqual(guideForPage(guide.path), { id, title: guide.title });
    assert.ok(guide.steps.length >= 5);
    for (const {
      key,
      img,
      ms,
      rect: [x, y, w, h],
      label,
      words,
    } of guide.steps) {
      assert.ok(key.startsWith(id + '-') && !used.has(key));
      used.add(key);
      assert.ok(w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= 390 && y + h <= 844, key);
      assert.ok(label && words && ms > 1000);
      const image = readFileSync(new URL('../public/lessons/' + img + '.webp', import.meta.url));
      assert.equal(image.toString('ascii', 8, 12), 'WEBP');
      assert.ok(readFileSync(new URL('../public/lessons/' + key + '.mp3', import.meta.url)).length > 2048);
    }
  }
});

test('one tap cue per target, including both portal decks and all detailed lessons', () => {
  const lesson = read('public/first-table/host.js');
  const decks = read('public/first-worlds/host.js');
  assert.match(lesson, /animation:touch [^;}]+ 1 both}/);
  assert.match(read('src/styles/tutorial.css'), /animation: spTutorialPulse [^;]+ 1 both;/);
  assert.doesNotMatch(lesson, /animation:(?:touch|ping)[^;}]*infinite/);
  for (const key of ['point', 'press']) {
    const cues = [...decks.matchAll(new RegExp('animation:' + key + ' ([^;}]+)', 'g'))];
    assert.ok(cues.length > 0);
    for (const cue of cues) assert.match(cue[1], / 1 both$/);
  }
});
