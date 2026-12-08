import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { downloadReaderPack, verifyReaderFiles } from '../src/lib/academy/offlineReaderPack.mjs';
import { academyReaderOfflineFallback } from '../src/lib/academy/offlineWorker.js';

const phase = 'phase-1';
const build = 'fixture';
const origin = 'https://example.test';
const ready = '/__academy_offline_ready__';
const cacheName = 'sp-academy-reader-v2:' + phase + ':' + build;
const lessons = Object.fromEntries(Object.entries(ALL_LESSON_CONTENT).filter(([id]) => id.startsWith('lesson-1-')));

function mockGlobal(t, key, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, value });
  t.after(() => { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; });
}

test('a missing lesson, stale build, or login HTML cannot yield an offline receipt', async t => {
  await assert.rejects(downloadReaderPack(phase, {}), /Content Is Incomplete/);
  mockGlobal(t, 'navigator', { serviceWorker: {
    ready: Promise.resolve({ active: { postMessage: (_, ports) => ports[0].postMessage({ version: 2 }) } }),
  } });
  mockGlobal(t, 'window', { __NEXT_DATA__: { buildId: build } });
  mockGlobal(t, 'caches', { open: async () => ({ match: async () => null }) });
  let manifestBuild = 'stale';
  mockGlobal(t, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'omit');
    if (url.endsWith('.json')) return Response.json({ buildId: manifestBuild, assets: ['/_next/static/app.js'] });
    return new Response('Sign in to continue', { headers: { 'content-type': 'text/plain' } });
  });
  await assert.rejects(downloadReaderPack(phase, lessons), /Build Changed/);
  manifestBuild = build;
  await assert.rejects(downloadReaderPack(phase, lessons), /Could Not Save \/hub\/poker-academy/);
});

test('eviction invalidates a chapter receipt and unfinished downloads cannot serve public or private requests', async t => {
  const route = '/hub/training/academy/phase-1/course-1-1';
  const paths = new Map([[route, new Response('<html/>')], ['/cards/hearts_a.png', new Response('image')] ]);
  const cache = { keys: async () => [...paths.keys()].map(path => new Request(origin + path)),
    match: async key => paths.get(new URL(key, origin).pathname)?.clone() };
  mockGlobal(t, 'caches', { has: async key => key === cacheName, keys: async () => [cacheName], open: async () => cache });
  mockGlobal(t, 'self', { location: new URL(origin) });
  const receipt = { version: 2, cacheName, files: [...paths.keys()] };
  const get = path => academyReaderOfflineFallback({ request: new Request(new URL(path, origin)) });
  assert.equal(await verifyReaderFiles(receipt), false);
  assert.equal(await get(route), undefined);
  paths.set(ready, Response.json({ savedAt: 1000 }));
  assert.equal(await verifyReaderFiles(receipt), true);
  assert.equal(await (await get(route)).text(), '<html/>');
  assert.equal(await get('/api/training/academy/rewards'), undefined);
  assert.equal(await get('/api/training/academy/assessment?type=course_quiz'), undefined);
  assert.equal(await get('/hub/training/academy/exam/phase-1'), undefined);
  assert.equal(await get('https://other.test' + route), undefined);
  paths.delete('/cards/hearts_a.png');
  assert.equal(await verifyReaderFiles(receipt), false);
});
