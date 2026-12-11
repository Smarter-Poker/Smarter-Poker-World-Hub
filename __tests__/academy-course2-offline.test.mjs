// Course 2 units saved for offline study: what a unit pack holds, that the
// build manifest lists the unit reader, that the learner's lessons are served
// only to the same account and cleared on sign-out, that receipts verify and
// go stale like a Course 1 chapter's, and that the worker serves the saved
// unit from cache.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { course2UnitLessonMap } from '../src/content/academy/course2/course2Lessons.mjs';
import { COURSE2_UNITS } from '../src/content/academy/course2/course2Curriculum.mjs';
import { lessonMediaFiles } from '../src/lib/academy/lessonMediaManifest.mjs';
import { chapterCardAssets } from '../src/lib/academy/offlineReaderPack.mjs';
import {
  COURSE2_RECEIPT_PREFIX, clearOtherCourse2Accounts, course2UnitPackFiles, downloadCourse2UnitPack, hasCourse2UnitAssets,
  loadCourse2UnitReceipt, saveCourse2UnitOffline, validCourse2UnitAnswer, verifiedCourse2Unit, verifyCourse2UnitPack,
} from '../src/lib/academy/course2OfflinePack.mjs';
import { clearAccountCaches, clearAccountStorage } from '../src/lib/accountState.mjs';

const require = createRequire(import.meta.url);
const { academyReaderOfflineFallback } = require('../src/lib/academy/offlineWorker.js');
const policy = require('../src/lib/pwa/apiCachePolicy.js');

const origin = 'https://example.test';
const build = 'fixture';
const unitId = 'unit-b';
const learner = '11111111-aaaa-4bbb-8ccc-000000000001';
const other = '22222222-aaaa-4bbb-8ccc-000000000002';
const lessons = course2UnitLessonMap(unitId);
const unitAnswer = (userId = learner) => ({ success: true, userId, locked: false, completedLessonIds: [], readerPages: {},
  next: { kind: 'lesson', id: 'lesson-c2-b-1', unitId }, unit: { id: unitId, lessons } });
const manifest = (extra = {}) => ({ buildId: build, assets: ['/_next/static/app.js', '/_next/static/menu.js', '/_next/static/c2.js'],
  headerSettings: ['/_next/static/menu.js'], course2Unit: ['/_next/static/c2.js'], ...extra });

function mockGlobal(t, key, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  t.after(() => { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; });
}

function memoryStorage() {
  const map = new Map();
  return { map, get length() { return map.size; }, key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

// Cache Storage with named caches, the subset the pack, the worker and sign-out use.
function cacheStorage() {
  const named = new Map();
  // Same-origin keys by path, cross-origin keys (the voice CDN) by full URL, like real Cache Storage.
  const pathOf = (key) => { const url = new URL(typeof key === 'string' ? key : key.url, origin); return url.origin === origin ? url.pathname + url.search : url.href; };
  const cacheOf = (store) => ({
    store,
    match: async (key) => store.get(pathOf(key))?.clone(),
    put: async (key, response) => { store.set(pathOf(key), response.clone()); },
    keys: async () => [...store.keys()].map((p) => new Request(/^https?:\/\//.test(p) ? p : origin + p)),
  });
  return {
    named,
    open: async (name) => { if (!named.has(name)) named.set(name, new Map()); return cacheOf(named.get(name)); },
    has: async (name) => named.has(name),
    keys: async () => [...named.keys()],
    delete: async (name) => named.delete(name),
  };
}

function token(sub) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return part({ alg: 'HS256' }) + '.' + part({ sub, role: 'authenticated' }) + '.sig';
}
const ask = (pathname, init) => academyReaderOfflineFallback({ request: new Request(origin + pathname, init) });
const askApi = (sub, query = '?unit=' + unitId) => ask('/api/training/academy/course2' + query,
  sub ? { headers: { Authorization: 'Bearer ' + token(sub) } } : {});

function browser(t, { manifestBody = manifest(), page } = {}) {
  const storage = cacheStorage();
  const local = memoryStorage();
  mockGlobal(t, 'navigator', { serviceWorker: {
    ready: Promise.resolve({ active: { postMessage: (_, ports) => ports[0].postMessage({ version: 2 }) } }),
  } });
  mockGlobal(t, 'location', new URL(origin + '/hub/training/academy/course-2/' + unitId));
  mockGlobal(t, 'window', { __NEXT_DATA__: { buildId: build }, localStorage: local });
  mockGlobal(t, 'caches', storage);
  mockGlobal(t, 'self', { location: new URL(origin) });
  mockGlobal(t, 'DOMParser', class {
    parseFromString(html) {
      const json = /<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s.exec(html)?.[1];
      return { getElementById: () => (json ? { textContent: json } : null), querySelectorAll: () => [] };
    }
  });
  const fetched = [];
  mockGlobal(t, 'fetch', async (url, options) => {
    fetched.push(url);
    assert.equal(options?.credentials, 'omit', url + ' is fetched without credentials');
    if (url.endsWith('academy-reader-manifest.json')) return Response.json(manifestBody);
    if (url === '/academy/voice/course-2.json') {
      // The unit also saves its recorded page voice: the committed manifest.
      const { readFileSync } = await import('node:fs');
      return new Response(readFileSync('public/academy/voice/course-2.json'), { headers: { 'content-type': 'application/json' } });
    }
    if (url.startsWith('/hub/training/')) {
      const data = JSON.stringify(page || { buildId: build, props: { pageProps: { unitId } } });
      return new Response(`<html><script id="__NEXT_DATA__" type="application/json">${data}</script></html>`, { headers: { 'content-type': 'text/html' } });
    }
    const types = [[/\.mp4(\?|$)/, 'video/mp4'], [/\.vtt(\?|$)/, 'text/vtt'], [/\.json(\?|$)/, 'application/json'],
      [/\.(png|webp)(\?|$)/, 'image/webp'], [/\.js$/, 'text/javascript']];
    const type = types.find(([pattern]) => pattern.test(url))?.[1] || 'application/octet-stream';
    return new Response(new Uint8Array([1, 2, 3, 4]), { headers: { 'content-type': type } });
  });
  return { storage, local, fetched };
}

test('a Course 2 unit pack holds the unit page, its reader chunks, header menu, demos, activities, cards and the learner\'s lessons', async (t) => {
  const { storage, fetched } = browser(t);
  // Another account's saved lessons on this device are deleted when this learner saves.
  await (await caches.open('sp-academy-c2-account-v1:' + other)).put('/api/training/academy/course2?unit=unit-a', Response.json(unitAnswer(other)));
  const receipt = await downloadCourse2UnitPack({ unitId, userId: learner, body: unitAnswer() });
  const route = '/hub/training/academy/course-2/' + unitId;
  const { mediaFiles, activityFiles } = course2UnitPackFiles(unitId, lessons);
  assert.ok(mediaFiles.length >= 15, 'the unit\'s demonstrations are listed');
  for (const ext of ['.mp4', '.webp', '.vtt', '.es.vtt', '.transcript.json']) assert.ok(mediaFiles.some((f) => f.split('?')[0].endsWith(ext)), ext);
  assert.deepEqual(activityFiles, ['/academy/activities/course-2.json']);
  assert.deepEqual(receipt.mediaFiles, lessonMediaFiles(lessons));
  const expected = [route, '/_next/data/' + build + route + '.json', '/_next/static/c2.js', '/_next/static/menu.js',
    '/_next/static/app.js', '/academy/activities/course-2.json', '/images/smarterdesign/chrome-readout.webp',
    ...mediaFiles, ...chapterCardAssets(lessons)];
  for (const file of expected) {
    assert.ok(receipt.files.includes(file), file + ' is in the receipt');
    assert.ok(storage.named.get(receipt.cacheName).has(file), file + ' is saved');
  }
  assert.ok(mediaFiles.every((file) => fetched.includes(file)));
  assert.equal(receipt.cacheName, 'sp-academy-reader-v2:course-2-unit-b:fixture');
  assert.deepEqual(receipt.course2UnitFiles, ['/_next/static/c2.js']);
  assert.deepEqual(receipt.headerSettingsFiles, ['/_next/static/menu.js']);
  assert.equal(receipt.lessonCount, 5);
  // The learner's lessons are filed under their account only, never in the public pack.
  assert.equal(receipt.accountCacheName, 'sp-academy-c2-account-v1:' + learner);
  assert.deepEqual(await (await (await caches.open(receipt.accountCacheName)).match(receipt.apiPath)).json(), unitAnswer());
  assert.equal([...storage.named.get(receipt.cacheName).keys()].some((p) => p.startsWith('/api/')), false);
  assert.equal(storage.named.has('sp-academy-c2-account-v1:' + other), false);
  // The unit's recorded English page voice is saved with it.
  assert.ok(receipt.voiceFiles.includes('/academy/voice/course-2.json'));
  assert.ok(receipt.voiceFiles.filter((file) => /academy-voice\/en\/[0-9a-f]+\.m4a$/.test(file)).length >= 5);
  assert.equal(await verifyCourse2UnitPack(receipt, learner), true);
});

test('a locked, incomplete or another account\'s answer and a build without the unit reader cannot be saved', async (t) => {
  browser(t, { manifestBody: manifest({ course2Unit: undefined }) });
  assert.equal(validCourse2UnitAnswer(unitId, learner, unitAnswer()), true);
  await assert.rejects(downloadCourse2UnitPack({ unitId, userId: learner, body: unitAnswer(other) }), /Unit Content Is Incomplete/);
  await assert.rejects(downloadCourse2UnitPack({ unitId, userId: learner, body: { ...unitAnswer(), locked: true } }), /Unit Content Is Incomplete/);
  const short = { ...unitAnswer(), unit: { id: unitId, lessons: { 'lesson-c2-b-1': lessons['lesson-c2-b-1'] } } };
  await assert.rejects(downloadCourse2UnitPack({ unitId, userId: learner, body: short }), /Unit Content Is Incomplete/);
  await assert.rejects(downloadCourse2UnitPack({ unitId: 'unit-a', userId: learner, body: unitAnswer() }), /Unit Content Is Incomplete/);
  await assert.rejects(downloadCourse2UnitPack({ unitId, userId: learner, body: unitAnswer() }), /Course 2 Reader Is Missing/);
  assert.equal(hasCourse2UnitAssets(manifest({ course2Unit: ['/_next/static/gone.js'] })), false);
  assert.equal(hasCourse2UnitAssets(manifest({ course2Unit: [] })), false);
  assert.equal(hasCourse2UnitAssets(manifest()), true);
});

test('a stale receipt reads as not saved and one tap saves the unit again', async (t) => {
  const { storage, local } = browser(t);
  const fetchUnit = async (url) => { assert.equal(url, '/api/training/academy/course2?unit=' + unitId); return Response.json(unitAnswer()); };
  const first = await saveCourse2UnitOffline({ unitId, userId: learner, fetchUnit });
  assert.deepEqual(loadCourse2UnitReceipt(unitId, learner), first);
  assert.equal(loadCourse2UnitReceipt(unitId, other), null, 'another account never reads the receipt');
  assert.ok(await verifiedCourse2Unit(unitId, learner));
  assert.equal(await verifiedCourse2Unit(unitId, other), null);
  // An evicted demonstration makes the receipt stale.
  storage.named.get(first.cacheName).delete(first.mediaFiles[0]);
  assert.equal(await verifiedCourse2Unit(unitId, learner), null);
  // A receipt from before the unit page was listed is stale too.
  assert.equal(await verifyCourse2UnitPack({ ...first, course2UnitFiles: undefined }, learner), false);
  // A receipt claiming another account is refused.
  assert.equal(await verifyCourse2UnitPack({ ...first, userId: other }, other), false);
  // One tap: saving again restores the evicted file and the receipt verifies.
  const again = await saveCourse2UnitOffline({ unitId, userId: learner, fetchUnit });
  assert.ok(storage.named.get(again.cacheName).has(first.mediaFiles[0]));
  assert.ok(await verifiedCourse2Unit(unitId, learner));
  assert.ok(local.map.has(COURSE2_RECEIPT_PREFIX + unitId));
  // Lost saved lessons (sign-out elsewhere, storage cleared) make it stale as well.
  storage.named.delete(again.accountCacheName);
  assert.equal(await verifiedCourse2Unit(unitId, learner), null);
  // A failed answer from the server saves nothing.
  await assert.rejects(saveCourse2UnitOffline({ unitId, userId: learner, fetchUnit: async () => Response.json({ success: false }, { status: 403 }) }),
    /Unit Content Is Incomplete/);
});

test('the worker serves the saved lessons only to the same signed-in account, and sign-out clears them', async (t) => {
  const { storage, local } = browser(t);
  await saveCourse2UnitOffline({ unitId, userId: learner, fetchUnit: async () => Response.json(unitAnswer()) });
  const served = await askApi(learner);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await served.json(), unitAnswer());
  assert.equal(await askApi(other), undefined, 'another account never gets it');
  assert.equal(await askApi(null), undefined, 'no sign-in gets nothing');
  assert.equal(await ask('/api/training/academy/course2?unit=' + unitId, { headers: { Authorization: 'Bearer not-a-token' } }), undefined);
  assert.equal(await askApi(learner, '?unit=unit-a'), undefined, 'an unsaved unit gets nothing');
  assert.equal(await askApi(learner, ''), undefined, 'the snapshot is not served');
  assert.equal(await askApi(learner, '?unit=' + unitId + '&assessment=c2-unit-b'), undefined, 'an assessment is never served');
  assert.equal(await ask('/api/training/academy/course2?unit=' + unitId, { method: 'POST', headers: { Authorization: 'Bearer ' + token(learner) } }), undefined);
  // A copy filed under one account but made for another is refused.
  await (await caches.open('sp-academy-c2-account-v1:' + other)).put('/__academy_offline_ready__', Response.json({ savedAt: 1 }));
  await (await caches.open('sp-academy-c2-account-v1:' + other)).put('/api/training/academy/course2?unit=' + unitId, Response.json(unitAnswer()));
  assert.equal(await askApi(other), undefined);
  // The page deletes every other account's copy.
  await clearOtherCourse2Accounts(learner);
  assert.equal(storage.named.has('sp-academy-c2-account-v1:' + other), false);
  assert.ok(storage.named.has('sp-academy-c2-account-v1:' + learner));
  // Sign-out (or an account change) deletes the saved lessons and their receipts.
  await clearAccountCaches({ cacheStorage: storage, idb: null });
  clearAccountStorage({ ownerId: learner, local, session: memoryStorage() });
  assert.equal([...storage.named.keys()].some((name) => name.startsWith('sp-academy-c2-account-v1:')), false);
  assert.equal([...local.map.keys()].some((key) => key.startsWith(COURSE2_RECEIPT_PREFIX)), false);
  assert.equal(await askApi(learner), undefined);
  // The public unit files stay; they hold no account data.
  assert.ok([...storage.named.keys()].some((name) => name.startsWith('sp-academy-reader-v2:course-2-unit-b:')));
});

test('the worker reopens the saved unit page cold, keeps its lesson bookmark and seeks its demonstrations', async (t) => {
  browser(t);
  const receipt = await downloadCourse2UnitPack({ unitId, userId: learner, body: unitAnswer() });
  const route = '/hub/training/academy/course-2/' + unitId;
  const props = async (url) => JSON.parse((await (await ask(url)).text()).match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s)[1]);
  const cold = await props(route);
  assert.equal(cold.props.pageProps.offlineReaderDocument, true);
  assert.equal(cold.props.pageProps.unitId, unitId);
  assert.equal((await props(route + '?lesson=lesson-c2-b-3')).query.lesson, 'lesson-c2-b-3');
  assert.equal((await props(route + '?lesson=lesson-c2-a-3')).query?.lesson, undefined, 'another unit\'s lesson is not carried');
  assert.ok(await ask('/_next/data/' + build + route + '.json'));
  assert.ok(await ask('/_next/static/c2.js'));
  const video = receipt.mediaFiles.find((file) => file.split('?')[0].endsWith('.mp4'));
  const part = await ask(video, { headers: { Range: 'bytes=1-2' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 1-2/4');
  assert.equal(await ask('/hub/training/academy/course-2/unit-c'), undefined, 'an unsaved unit page is not served');
  assert.equal(await ask('/hub/training/academy/course-2/exam/c2-unit-b'), undefined);
});

test('the worker routes the Course 2 unit answer to the network, never a Workbox cache, with the offline fallback', () => {
  const at = (pathname, method = 'GET') => policy.isAcademyCourse2UnitRequest({ url: new URL(origin + pathname), sameOrigin: true, request: { method } });
  assert.equal(at('/api/training/academy/course2?unit=unit-a'), true);
  assert.equal(at('/api/training/academy/course2'), false);
  assert.equal(at('/api/training/academy/course2?assessment=c2-final'), false);
  assert.equal(at('/api/training/academy/course2?unit=unit-a', 'POST'), false);
  const config = readFileSync(new URL('../next.config.js', import.meta.url), 'utf8');
  const rule = config.indexOf('urlPattern: isAcademyCourse2UnitRequest,');
  assert.ok(rule > 0 && rule < config.indexOf('urlPattern: isAnyApiRequest,'), 'the rule sits before the catch-all API rule');
  assert.match(config.slice(rule, rule + 200), /handler: 'NetworkOnly',\s*options: \{ plugins: \[\{ handlerDidError: academyReaderOfflineFallback \}\] \}/);
});

test('the build manifest lists the Course 2 unit page chunks and the build fails loudly without them', async (t) => {
  const AcademyReaderManifest = require('../src/lib/build/academyReaderManifest.js');
  const { webpack } = require('next/dist/compiled/webpack/webpack.js');
  webpack.init?.();
  const wp = require('next/dist/compiled/webpack/webpack.js').webpack;
  const dir = mkdtempSync(path.join(tmpdir(), 'academy-c2-manifest-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const files = {
    'src/app.js': "import('./components/ui/UniversalHeader.js').then(m => m.default());",
    'src/components/ui/UniversalHeader.js': "export default function Header() { return [import('./ApprovedHeaderSurface'), import('./HamburgerMenu')]; }",
    'src/components/ui/ApprovedHeaderSurface.jsx': 'export default 1;',
    'src/components/ui/HamburgerMenu.jsx': "export default () => import('../training/academy/AcademyHeaderSettings');",
    'src/components/training/academy/AcademyHeaderSettings.jsx': "export default () => 'settings';",
    'pages/hub/training/academy/index.js': 'export default 2;',
    'pages/hub/training/academy/course-2/unit.js': "export default () => import('../../../../../src/components/training/academy/Course2OfflineSave.jsx');",
    'src/components/training/academy/Course2OfflineSave.jsx': 'export default 3;',
  };
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), body);
  }
  const compile = (entry) => new Promise((resolve, reject) => wp({
    mode: 'production', context: dir, devtool: false, optimization: { minimize: false }, resolve: { extensions: ['.js', '.jsx'] },
    entry, output: { path: path.join(dir, 'out'), filename: 'static/chunks/[name].js', chunkFilename: 'static/chunks/[name]-[id].js' },
    plugins: [new AcademyReaderManifest('fixture')],
  }).run((error, result) => (error ? reject(error) : resolve(result))));
  const base = { 'pages/_app': './src/app.js', 'pages/hub/training/academy': './pages/hub/training/academy/index.js',
    'pages/hub/training/academy/[phaseId]/[courseId]': './pages/hub/training/academy/index.js' };
  const stats = await compile({ ...base, [AcademyReaderManifest.COURSE2_UNIT_ENTRY]: './pages/hub/training/academy/course-2/unit.js' });
  assert.equal(stats.hasErrors(), false, stats.toString());
  const listed = JSON.parse(readFileSync(path.join(dir, 'out/static/fixture/academy-reader-manifest.json'), 'utf8'));
  assert.deepEqual(listed.course2Unit, ['/_next/static/chunks/pages/hub/training/academy/course-2/[unitId].js']);
  assert.equal(hasCourse2UnitAssets(listed), true);
  assert.ok(listed.assets.some((file) => /Course2OfflineSave|-\d+\.js$/.test(file)), 'the deferred unit chunk is a reader asset');
  const failure = await compile(base).then((result) => result.toString(), (error) => String(error?.message || error));
  assert.match(failure, /Missing Academy offline entrypoint: pages\/hub\/training\/academy\/course-2\/\[unitId\]/);
});

test('every Course 2 unit is a valid pack source', () => {
  for (const unit of COURSE2_UNITS) {
    const map = course2UnitLessonMap(unit.id);
    assert.equal(validCourse2UnitAnswer(unit.id, learner, { success: true, userId: learner, locked: false, unit: { id: unit.id, lessons: map } }), true);
    assert.equal(course2UnitPackFiles(unit.id, map).mediaFiles.filter((f) => f.split('?')[0].endsWith('.mp4')).length, 5, unit.id);
  }
});
