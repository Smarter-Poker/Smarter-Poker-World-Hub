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
