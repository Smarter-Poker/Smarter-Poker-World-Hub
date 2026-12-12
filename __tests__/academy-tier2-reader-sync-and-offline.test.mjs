/**
 * POKER ACADEMY TIER 2: EXACT READ-ALONG TIMESTAMPS, COMMUTE MODE,
 * COURSE 2 READER PARITY, OFFLINE COMPLETION SYNC & BUNDLE LIGHTENING
 * ===========================================================================
 * Proves:
 *   1. renderNarration.py records exact integer [start_ms, end_ms] sentence
 *      spans into per-hash sidecars and combined timings.json;
 *      exportNarrationManifest.mjs embeds optional compact timings cleanly
 *      while staying 100% backward-compatible with manifests without timings;
 *      lessonVoice.pageVoiceTimings + readAlong.sentenceTimeline use exact
 *      spans with zero drift and fall back smoothly when absent/invalid.
 *   2. commuteMode.mjs manages Screen Wake Lock (acquire, release, unsupported
 *      and rejection guards, visibilitychange re-acquire, dispose) and Media
 *      Session metadata/artwork/track handlers through academyMediaCoordinator
 *      without colliding with video playback.
 *   3. offlineCompletionQueue.mjs enforces strict userId scoping, 100-entry
 *      cap, lessonId deduplication, storage-error safety, idempotent flush
 *      (2xx & permanent 4xx removed; network/5xx/401/429 stops without
 *      dropping remaining items), and Course 2 + Course 1 wiring.
 *   4. LessonCanvas.jsx and [courseId].js keep heavy non-initial modules lazy
 *      without loosening the First-Load JS bundle budget or breaking offline
 *      chapter manifests.
 * ===========================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as voice from '../src/lib/academy/lessonVoice.mjs';
import * as readAlong from '../src/lib/academy/readAlong.mjs';
import * as readAlongDom from '../src/lib/academy/readAlongDom.mjs';
import * as readerPrefetch from '../src/lib/academy/readerPrefetch.mjs';
import * as coordinatorModule from '../src/lib/academy/academyMediaCoordinator.mjs';
import * as commuteMode from '../src/lib/academy/commuteMode.mjs';
import * as offlineQueue from '../src/lib/academy/offlineCompletionQueue.mjs';
import {
  loadTimingsMetadata,
  manifestFiles,
  normalizeSentenceTimings,
} from '../scripts/academy-voice/exportNarrationManifest.mjs';
import { authoredKeyFor } from '../src/content/academy/activities/authoredKey.mjs';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSON_CONTENT } from '../src/content/academy/course2/course2Lessons.mjs';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';
import { VOICE, narrationHash, narrationTextForPage } from '../src/lib/academy/narrationScript.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

const HASH_1 = '1'.repeat(64);
const HASH_2 = '2'.repeat(64);
const HASH_ES = 'e'.repeat(64);

function mockGlobal(t, key, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  });
}

class MemoryStorage {
  constructor() { this.map = new Map(); }
  get length() { return this.map.size; }
  key(index) { return [...this.map.keys()][index] ?? null; }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
}

function compile(rel, imports) {
  const output = ts.transpileModule(read(rel), {
    fileName: rel,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', output)((name) => {
    if (name === 'react' || name === 'react/jsx-runtime') return require(name);
    return imports(name);
  }, mod, mod.exports);
  return mod.exports;
}

// ─── 1. Exact sentence timestamps (Python renderer -> manifest -> readAlong) ─

test('renderNarration.py computes exact integer ms sentence timings and writes sidecar + combined JSON', (t) => {
  execFileSync('python3', ['-m', 'py_compile', path.join(ROOT, 'scripts/academy-voice/renderNarration.py')], { stdio: 'pipe' });
  const dir = mkdtempSync(path.join(tmpdir(), 'academy-voice-timings-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const pyScript = `
import importlib.util, json, os, sys
spec = importlib.util.spec_from_file_location('renderNarration', sys.argv[1])
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
out_dir = sys.argv[2]
pauses = {'.': 0.48, '?': 0.52, '!': 0.48, ':': 0.34, ';': 0.30, ',': 0.22}
sentences = ['Meet the cards.', 'Is ace high?', 'Yes.']
# 24000 Hz: 1.0s, 0.75s, 0.5s
timings, total_ms = mod.compute_sentence_timings([24000, 18000, 12000], sentences, pauses=pauses)
assert timings == [[250, 1250], [1730, 2480], [3000, 3500]], timings
assert total_ms == 3750, total_ms
h1 = 'a' * 64
h2 = 'b' * 64
# Existing cache timings.json is preserved when merging new sidecars
with open(os.path.join(out_dir, 'timings.json'), 'w', encoding='utf-8') as f:
    json.dump({h2: [[250, 900]]}, f)
sidecar = mod.write_timings_sidecar(out_dir, 'en', h1, timings, total_ms)
assert os.path.exists(sidecar)
combined_path = mod.write_combined_timings(out_dir)
with open(combined_path, encoding='utf-8') as f:
    combined = json.load(f)
assert combined[h1] == timings
assert combined[h2] == [[250, 900]]
print(json.dumps({'timings': timings, 'total_ms': total_ms}))
`;
  const stdout = execFileSync('python3', ['-c', pyScript, path.join(ROOT, 'scripts/academy-voice/renderNarration.py'), dir], { encoding: 'utf8' });
  const parsed = JSON.parse(stdout);
  assert.deepEqual(parsed.timings, [[250, 1250], [1730, 2480], [3000, 3500]]);
  assert.equal(parsed.total_ms, 3750);

  // exportNarrationManifest.mjs reads both combined timings.json and per-hash sidecars
  const loadedFromDir = loadTimingsMetadata(dir);
  assert.deepEqual(loadedFromDir['a'.repeat(64)], [[250, 1250], [1730, 2480], [3000, 3500]]);
  assert.deepEqual(loadedFromDir['b'.repeat(64)], [[250, 900]]);
  const loadedFromFile = loadTimingsMetadata(path.join(dir, 'timings.json'));
  assert.deepEqual(loadedFromFile, loadedFromDir);
});

test('exportNarrationManifest embeds compact optional timings while preserving manifest compatibility', () => {
  const entries = [
    { group: 'phase-1', lessonId: 'lesson-1-1-1', key: authoredKeyFor('lesson-1-1-1'), pageIndex: 0, lang: 'en', hash: HASH_1 },
    { group: 'phase-1', lessonId: 'lesson-1-1-1', key: authoredKeyFor('lesson-1-1-1'), pageIndex: 0, lang: 'es', hash: HASH_ES },
    { group: 'course-2', lessonId: 'lesson-c2-a-1', key: 'lesson-c2-a-1', pageIndex: 0, lang: 'en', hash: HASH_2 },
  ];

  // Without timings: exact legacy shape with no timings key
  const withoutTimings = JSON.parse(manifestFiles(entries)['phase-1.json']);
  assert.equal(Object.hasOwn(withoutTimings, 'timings'), false);
  assert.ok(voice.validVoiceManifest(withoutTimings, 'phase-1'));

  // With timings: compact top-level timings map scoped per group; lessons[key][pageIndex] stays pure lang->hash
  const withTimings = manifestFiles(entries, {
    timings: {
      [HASH_1]: [[250, 1200], [1680, 2900]],
      [HASH_2]: [[250, 1800]],
      ['f'.repeat(64)]: [[250, 900]], // unrelated hash must not bloat phase-1 or course-2
    },
  });
  const p1 = JSON.parse(withTimings['phase-1.json']);
  const c2 = JSON.parse(withTimings['course-2.json']);
  assert.ok(voice.validVoiceManifest(p1, 'phase-1'));
  assert.ok(voice.validVoiceManifest(c2, 'course-2'));
  assert.deepEqual(p1.timings, { [HASH_1]: [[250, 1200], [1680, 2900]] });
  assert.deepEqual(c2.timings, { [HASH_2]: [[250, 1800]] });
  assert.deepEqual(Object.keys(c2.lessons['lesson-c2-a-1']['0']), ['en']);

  assert.equal(normalizeSentenceTimings([[500, 400]]), null);
  assert.equal(normalizeSentenceTimings([[250, 900], [800, 1200]]), null);
  assert.equal(normalizeSentenceTimings([]), null);
});

test('pageVoiceTimings and sentenceTimeline use exact spans with zero drift and fall back safely', () => {
  const key = authoredKeyFor('lesson-1-1-1');
  const manifest = {
    group: 'phase-1',
    base: voice.VOICE_BASE,
    lessons: { [key]: { 0: { en: HASH_1, es: HASH_ES }, 1: { en: HASH_2 } } },
    timings: {
      [HASH_1]: [[250, 1100], [1580, 3900], [4380, 5200]],
      [HASH_2]: [[250, 1000], [900, 1500]], // non-monotonic -> rejected
    },
  };
  assert.ok(voice.validVoiceManifest(manifest, 'phase-1'));
  assert.equal(voice.validVoiceManifest({ ...manifest, timings: [] }, 'phase-1'), null);
  assert.deepEqual(voice.pageVoiceTimings(manifest, 'lesson-1-1-1', 0, 'en'), [[250, 1100], [1580, 3900], [4380, 5200]]);
  assert.equal(voice.pageVoiceTimings(manifest, 'lesson-1-1-1', 0, 'es'), null);
  assert.equal(voice.pageVoiceTimings(manifest, 'lesson-1-1-1', 1, 'en'), null, 'non-monotonic timings rejected');
  assert.equal(voice.pageVoiceTimings(manifest, 'lesson-1-1-1', 99, 'en'), null);

  // Course 2 rejects Spanish timings even if present
  const c2Manifest = {
    group: 'course-2',
    base: voice.VOICE_BASE,
    lessons: { 'lesson-c2-a-1': { 0: { en: HASH_1, es: HASH_ES } } },
    timings: { [HASH_1]: [[250, 1200]], [HASH_ES]: [[250, 1200]] },
  };
  assert.deepEqual(voice.pageVoiceTimings(c2Manifest, 'lesson-c2-a-1', 0, 'en'), [[250, 1200]]);
  assert.equal(voice.pageVoiceTimings(c2Manifest, 'lesson-c2-a-1', 0, 'es'), null);

  // Zero-drift exact timeline
  const sentences = ['First.', 'Second sentence here.', 'Third.'];
  const exact = [[250, 1100], [1580, 3900], [4380, 5200]];
  const timeline = readAlong.sentenceTimeline(sentences, 5.45, VOICE.pauses, exact);
  assert.deepEqual(timeline, [
    { start: 0.25, end: 1.1 },
    { start: 1.58, end: 3.9 },
    { start: 4.38, end: 5.2 },
  ]);
  assert.equal(readAlong.sentenceAtTime(timeline, 0.25), 0);
  assert.equal(readAlong.sentenceAtTime(timeline, 1.579), 0, 'holds through pause until exact start of sentence 2');
  assert.equal(readAlong.sentenceAtTime(timeline, 1.58), 1, 'zero drift at exact ms boundary');
  assert.equal(readAlong.sentenceAtTime(timeline, 4.38), 2);
  assert.equal(readAlong.sentenceAtTime(timeline, 5.2), -1);

  // Invalid exact timings fall back smoothly to weighted-pause estimate
  const fallback = readAlong.sentenceTimeline(sentences, 5.45);
  assert.deepEqual(readAlong.sentenceTimeline(sentences, 5.45, VOICE.pauses, [[250, 1100]]), fallback, 'length mismatch falls back');
  assert.deepEqual(readAlong.sentenceTimeline(sentences, 5.45, VOICE.pauses, [[250, 1100], [1000, 2000], [2500, 3000]]), fallback, 'overlapping spans fall back');
  assert.deepEqual(readAlong.sentenceTimeline(sentences, 5.45, VOICE.pauses, [[250, 1100], [1580, 3900], [4380, 9999]]), fallback, 'out-of-duration span falls back');
  assert.deepEqual(readAlong.sentenceTimeline(sentences, 5.45, VOICE.pauses, [[NaN, 1100], [1580, 3900], [4380, 5200]]), fallback, 'non-finite span falls back');
});

// ─── 2. Commute Mode: Screen Wake Lock + Media Session lock-screen controls ─

test('createScreenWakeLock acquires, releases, survives denial/unsupported, and re-acquires on visibilitychange', async () => {
  // Unsupported browser: never throws
  const unsupported = commuteMode.createScreenWakeLock({ nav: {}, doc: new EventTarget() });
  assert.equal(await unsupported.acquire(), false);
  assert.equal(unsupported.isActive(), false);
  await unsupported.dispose();

  // Denied wake lock: never throws
  const denied = commuteMode.createScreenWakeLock({
    nav: { wakeLock: { request: async () => { throw new Error('NotAllowedError'); } } },
    doc: new EventTarget(),
  });
  assert.equal(await denied.acquire(), false);
  await denied.dispose();

  // Full lifecycle with visibilitychange re-acquire
  const doc = new EventTarget();
  doc.hidden = false;
  doc.visibilityState = 'visible';
  let requests = 0;
  let releases = 0;
  const sentinels = [];
  const nav = {
    wakeLock: {
      request: async (kind) => {
        assert.equal(kind, 'screen');
        requests += 1;
        const s = new EventTarget();
        s.release = async () => {
          releases += 1;
          s.dispatchEvent(new Event('release'));
        };
        sentinels.push(s);
        return s;
      },
    },
  };
  const lock = commuteMode.createScreenWakeLock({ nav, doc });
  assert.equal(await lock.acquire(), true);
  assert.equal(requests, 1);
  assert.equal(lock.isActive(), true);

  // Browser drops wake lock when tab hides; returning to visible re-acquires automatically
  doc.hidden = true;
  doc.visibilityState = 'hidden';
  sentinels[0].dispatchEvent(new Event('release'));
  assert.equal(lock.isActive(), false);
  assert.equal(lock.isWanted(), true);

  doc.hidden = false;
  doc.visibilityState = 'visible';
  doc.dispatchEvent(new Event('visibilitychange'));
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(requests, 2, 're-acquired when tab returned visible while active');
  assert.equal(lock.isActive(), true);

  // Release clears wanted, so visibilitychange no longer re-acquires
  await lock.release();
  assert.equal(releases, 1);
  assert.equal(lock.isActive(), false);
  assert.equal(lock.isWanted(), false);
  doc.dispatchEvent(new Event('visibilitychange'));
  await Promise.resolve();
  assert.equal(requests, 2);

  await lock.dispose();
});

test('Commute Mode Media Session metadata includes verified Smarter.Poker artwork and track handlers', () => {
  for (const item of commuteMode.COMMUTE_ARTWORK) {
    assert.ok(existsSync(path.join(ROOT, 'public', item.src)), item.src + ' exists in public/');
  }
  const meta = commuteMode.buildCommuteMediaMetadata({ title: 'Meet The Cards', album: 'Course 1', pageIndex: 1, totalPages: 6 });
  assert.equal(meta.title, 'Meet The Cards (Page 2 Of 6)');
  assert.equal(meta.artist, 'Smarter.Poker Poker Academy');
  assert.equal(meta.album, 'Course 1');
  assert.equal(meta.artwork.length, 2);
  assert.doesNotMatch(JSON.stringify(meta), /[—–]/);

  const calls = [];
  const handlers = commuteMode.buildCommuteMediaHandlers({
    onPlay: () => calls.push('play'),
    onPause: () => calls.push('pause'),
    onStop: () => calls.push('stop'),
    onPrevPage: () => calls.push('prev'),
    onNextPage: () => calls.push('next'),
  });
  handlers.previoustrack();
  handlers.nexttrack();
  assert.deepEqual(calls, ['prev', 'next']);
  const noNav = commuteMode.buildCommuteMediaHandlers({ onPlay: () => {} });
  assert.equal(noNav.previoustrack, null);
  assert.equal(noNav.nexttrack, null);
});

test('LessonVoiceBar wires exact timings, Wake Lock, Commute Mode, and Media Session prev/next without video collision', async (t) => {
  const win = new EventTarget();
  const storage = new MemoryStorage();
  const actionHandlers = {};
  class FakeMediaMetadata { constructor(init) { Object.assign(this, init); } }
  Object.assign(win, {
    MediaMetadata: FakeMediaMetadata,
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    speechSynthesis: { speaking: false, cancel() {}, speak() {} },
    CustomEvent,
    localStorage: storage,
  });
  const doc = new EventTarget();
  doc.hidden = false;
  doc.visibilityState = 'visible';

  let wakeRequests = 0;
  let wakeReleases = 0;
  const nav = {
    mediaSession: {
      metadata: null,
      playbackState: 'none',
      setActionHandler: (action, fn) => { actionHandlers[action] = fn; },
    },
    wakeLock: {
      request: async () => {
        wakeRequests += 1;
        const sentinel = new EventTarget();
        sentinel.release = async () => { wakeReleases += 1; sentinel.dispatchEvent(new Event('release')); };
        return sentinel;
      },
    },
  };
  mockGlobal(t, 'window', win);
  mockGlobal(t, 'document', doc);
  mockGlobal(t, 'navigator', nav);
  mockGlobal(t, 'IS_REACT_ACT_ENVIRONMENT', true);

  const lesson = ALL_LESSON_CONTENT['lesson-1-1-1'];
  const pages = buildLessonReaderPages(lesson);
  const key = authoredKeyFor(lesson.id);
  const page0Hash = narrationHash(narrationTextForPage(pages[0], { lang: 'en' }), 'en');
  const page1Hash = narrationHash(narrationTextForPage(pages[1], { lang: 'en' }), 'en');
  const page0Sentences = readAlong.renderedSentences(narrationTextForPage(pages[0], { lang: 'en' }));
  const exactSpans = page0Sentences.map((_, i) => [250 + i * 1000, 900 + i * 1000]);

  const manifest = {
    group: 'phase-1',
    base: voice.VOICE_BASE,
    lessons: { [key]: { 0: { en: page0Hash }, 1: { en: page1Hash } } },
    timings: { [page0Hash]: exactSpans },
  };
  mockGlobal(t, 'fetch', async () => Response.json(manifest));
  voice.resetVoiceManifestCache();

  const localCoordinator = coordinatorModule.createMediaCoordinator({ win, nav });
  const { default: LessonVoiceBar } = compile('src/components/training/academy/LessonVoiceBar.jsx', (name) => {
    if (name === 'lucide-react') return { Headphones: () => null, Pause: () => null, Volume2: () => null };
    if (name.endsWith('.module.css')) return new Proxy({}, { get: (_, k) => (k === '__esModule' ? false : String(k)) });
    if (name.endsWith('/lessonVoice.mjs')) return voice;
    if (name.endsWith('/academyMediaCoordinator.mjs')) return { ...coordinatorModule, academyMediaCoordinator: () => localCoordinator };
    if (name.endsWith('/commuteMode.mjs')) return commuteMode;
    if (name.endsWith('/readAlong.mjs')) return readAlong;
    if (name.endsWith('/readAlongDom.mjs')) return readAlongDom;
    if (name.endsWith('/readerPrefetch.mjs')) return readerPrefetch;
    throw new Error('Unexpected import ' + name);
  });

  const audio = {
    paused: true, ended: false, src: null, duration: exactSpans.at(-1)[1] / 1000 + 0.25, currentTime: 0, playbackRate: 1,
    getAttribute: (n) => (n === 'src' ? audio.src : null),
    setAttribute: (n, v) => { if (n === 'src') audio.src = v; },
    load() {},
    play() { audio.paused = false; audio.ended = false; return Promise.resolve(); },
    pause() { audio.paused = true; },
  };

  const navEvents = [];
  const flush = () => act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); });

  let root;
  const renderProps = (idx) => ({
    lessonId: lesson.id,
    lessonLang: 'en',
    pageIndex: idx,
    fallbackText: 'Fallback text',
    speechLang: 'en-US',
    courseLang: 'en',
    title: lesson.headline,
    album: 'Course 1',
    rate: 1,
    page: pages[idx],
    nextPage: pages[idx + 1] || null,
    totalPages: pages.length,
    onPrevPage: () => navEvents.push('prev'),
    onNextPage: () => navEvents.push('next'),
  });

  await act(async () => {
    root = create(React.createElement(LessonVoiceBar, renderProps(0)), {
      createNodeMock: (el) => (el.type === 'audio' ? audio : null),
    });
  });
  await flush();

  // Media Session metadata carries Smarter.Poker artwork and track handlers
  assert.equal(nav.mediaSession.metadata.artist, 'Smarter.Poker Poker Academy');
  assert.equal(nav.mediaSession.metadata.artwork.length, 2);
  actionHandlers.previoustrack();
  actionHandlers.nexttrack();
  assert.deepEqual(navEvents, ['prev', 'next']);

  // Clicking Listen starts playback and acquires Screen Wake Lock
  const buttons = () => root.root.findAll((n) => n.type === 'button');
  await act(async () => { buttons()[0].props.onClick(); });
  await flush();
  assert.equal(wakeRequests, 1, 'wake lock requested on play');

  // Pausing releases Screen Wake Lock
  await act(async () => { buttons()[0].props.onClick(); });
  await flush();
  assert.equal(wakeReleases, 1, 'wake lock released on pause');

  // Enabling Commute Mode (button index 3) starts playback, keeps playing when tab hides, and auto-advances on teaching page end
  await act(async () => { buttons()[3].props.onClick(); });
  await flush();
  assert.equal(buttons()[3].props['aria-pressed'], true);
  assert.equal(wakeRequests, 2);

  doc.hidden = true;
  doc.visibilityState = 'hidden';
  await act(async () => { doc.dispatchEvent(new Event('visibilitychange')); });
  assert.equal(audio.paused, false, 'Commute Mode keeps audio playing when screen locks');

  doc.hidden = false;
  doc.visibilityState = 'visible';
  await act(async () => { doc.dispatchEvent(new Event('visibilitychange')); });

  const nextBefore = navEvents.length;
  await act(async () => { root.root.find((n) => n.type === 'audio').props.onEnded(); });
  await flush();
  assert.equal(navEvents.length, nextBefore + 1, 'Commute Mode auto-advances at end of teaching page');
  assert.equal(navEvents.at(-1), 'next');

  // Advance to page 1 (auto-read starts it immediately), then start an audible video
  await act(async () => { root.update(React.createElement(LessonVoiceBar, renderProps(1))); });
  await flush();
  assert.equal(audio.paused, false, 'voice auto-reads page 1 and is actively playing before video starts');
  const releasesBeforeVideo = wakeReleases;
  const offVideo = localCoordinator.register('video:demo', { kind: 'video', silence() {}, metadata: { title: 'Demo' }, handlers: {} });
  await act(async () => { localCoordinator.setPlaying('video:demo', true, { audible: true }); });
  await flush();
  assert.equal(audio.paused, true, 'audible video silences voice bar');
  assert.equal(wakeReleases, releasesBeforeVideo + 1, 'wake lock released when video silences voice');
  offVideo();

  await act(async () => { root.unmount(); });
  assert.equal(actionHandlers.previoustrack, null, 'Media Session handlers cleaned up on unmount');
  assert.equal(actionHandlers.nexttrack, null, 'Media Session nexttrack cleaned up on unmount');
});

// ─── 3. Offline completion sync queue & Course 2 parity ─────────────────────

test('offlineCompletionQueue isolates by userId, dedupes by lessonId, caps at 100 and survives storage errors', () => {
  const storage = new MemoryStorage();
  const userA = 'user-aaa-111';
  const userB = 'user-bbb-222';

  // Enqueue and deduplicate by lessonId
  offlineQueue.enqueueOfflineCompletion({ userId: userA, lessonId: 'lesson-1-1-1', courseType: 'course-1', payload: { page: 5, answerIndex: 1 } }, storage);
  offlineQueue.enqueueOfflineCompletion({ userId: userA, lessonId: 'lesson-1-1-1', courseType: 'course-1', payload: { page: 6, answerIndex: 2 } }, storage);
  offlineQueue.enqueueOfflineCompletion({ userId: userB, lessonId: 'lesson-c2-a-1', courseType: 'course-2', payload: { page: 4, answerIndex: 0 } }, storage);

  assert.ok(storage.getItem('sp_academy_offline_completions_v1:' + userA));
  assert.ok(storage.getItem('sp_academy_offline_completions_v1:' + userB));

  const aItems = offlineQueue.readOfflineCompletions(userA, storage);
  const bItems = offlineQueue.readOfflineCompletions(userB, storage);
  assert.equal(aItems.length, 1);
  assert.equal(aItems[0].payload.page, 6, 'duplicate lessonId keeps latest payload');
  assert.equal(bItems.length, 1);
  assert.equal(bItems[0].lessonId, 'lesson-c2-a-1');

  // Cross-account contamination injected into userA's key is strictly ignored
  const poisoned = [...aItems, { userId: userB, lessonId: 'lesson-1-9-9', courseType: 'course-1', payload: {} }];
  storage.setItem('sp_academy_offline_completions_v1:' + userA, JSON.stringify(poisoned));
  assert.deepEqual(offlineQueue.readOfflineCompletions(userA, storage).map((i) => i.lessonId), ['lesson-1-1-1']);

  // Cap at 100 entries (oldest dropped)
  for (let i = 1; i <= 115; i++) {
    offlineQueue.enqueueOfflineCompletion({ userId: userA, lessonId: 'lesson-cap-' + i, courseType: 'course-1', payload: { i } }, storage);
  }
  const capped = offlineQueue.readOfflineCompletions(userA, storage);
  assert.equal(capped.length, 100);
  assert.equal(capped[0].lessonId, 'lesson-cap-16');
  assert.equal(capped.at(-1).lessonId, 'lesson-cap-115');

  // Remove one entry
  offlineQueue.removeOfflineCompletion(userA, 'lesson-cap-115', storage);
  assert.equal(offlineQueue.readOfflineCompletions(userA, storage).length, 99);

  // Storage throwing errors never crashes
  const brokenStorage = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceededError'); },
    removeItem() { throw new Error('SecurityError'); },
  };
  assert.deepEqual(offlineQueue.readOfflineCompletions(userA, brokenStorage), []);
  assert.deepEqual(offlineQueue.enqueueOfflineCompletion({ userId: userA, lessonId: 'lesson-1-1-1', courseType: 'course-1', payload: {} }, brokenStorage), []);
  assert.deepEqual(offlineQueue.removeOfflineCompletion(userA, 'lesson-1-1-1', brokenStorage), []);
});

test('flushOfflineCompletions removes on 2xx and permanent 4xx, stops on network/5xx without dropping, and respects userId', async () => {
  const storage = new MemoryStorage();
  const userA = 'user-flush-a';
  const userB = 'user-flush-b';

  offlineQueue.enqueueOfflineCompletion({ userId: userA, lessonId: 'lesson-c2-a-1', courseType: 'course-2', payload: { page: 6, answerIndex: 1 } }, storage);
  offlineQueue.enqueueOfflineCompletion({ userId: userA, lessonId: 'lesson-c2-a-2', courseType: 'course-2', payload: { page: 5, answerIndex: 0 } }, storage);
  offlineQueue.enqueueOfflineCompletion({ userId: userA, lessonId: 'lesson-c2-a-3', courseType: 'course-2', payload: { page: 5, answerIndex: 2 } }, storage);
  offlineQueue.enqueueOfflineCompletion({ userId: userA, lessonId: 'lesson-1-1-1', courseType: 'course-1', payload: { page: 7, answerIndex: 0 } }, storage);
  offlineQueue.enqueueOfflineCompletion({ userId: userB, lessonId: 'lesson-c2-b-1', courseType: 'course-2', payload: { page: 4, answerIndex: 1 } }, storage);

  // First flush: item 1 succeeds (200), item 2 permanent conflict (409 -> removed), item 3 network throw -> stops without dropping item 3
  const sent = [];
  const first = await offlineQueue.flushOfflineCompletions({
    userId: userA,
    courseType: 'course-2',
    currentUserId: () => userA,
    storage,
    sendFn: async (item) => {
      sent.push(item.lessonId);
      if (item.lessonId === 'lesson-c2-a-1') return { ok: true, status: 200 };
      if (item.lessonId === 'lesson-c2-a-2') return { ok: false, status: 409 };
      throw new Error('NetworkError');
    },
  });
  assert.deepEqual(sent, ['lesson-c2-a-1', 'lesson-c2-a-2', 'lesson-c2-a-3']);
  assert.equal(first.flushedCount, 1);
  assert.equal(first.droppedCount, 1);
  assert.equal(first.remainingCount, 1);
  assert.deepEqual(first.syncedLessonIds, ['lesson-c2-a-1']);

  // Course 1 item and userB's item are completely untouched (FIFO order preserved)
  assert.deepEqual(offlineQueue.readOfflineCompletions(userA, storage).map((i) => i.lessonId), ['lesson-c2-a-3', 'lesson-1-1-1']);
  assert.deepEqual(offlineQueue.readOfflineCompletions(userB, storage).map((i) => i.lessonId), ['lesson-c2-b-1']);

  // 503 stops without dropping item 3
  const retry503 = await offlineQueue.flushOfflineCompletions({
    userId: userA,
    courseType: 'course-2',
    currentUserId: () => userA,
    storage,
    sendFn: async () => ({ ok: false, status: 503 }),
  });
  assert.equal(retry503.flushedCount, 0);
  assert.equal(retry503.remainingCount, 1);

  // Account mismatch stops immediately without touching userA's queue
  const wrongAccount = await offlineQueue.flushOfflineCompletions({
    userId: userA,
    courseType: 'course-2',
    currentUserId: () => userB,
    storage,
    sendFn: async () => { throw new Error('must not be called for another user'); },
  });
  assert.equal(wrongAccount.flushedCount, 0);
  assert.equal(wrongAccount.remainingCount, 1);

  // Subsequent online flush succeeds and drains Course 2 queue cleanly
  const second = await offlineQueue.flushOfflineCompletions({
    userId: userA,
    courseType: 'course-2',
    currentUserId: () => userA,
    storage,
    sendFn: async () => ({ ok: true, status: 200 }),
  });
  assert.equal(second.flushedCount, 1);
  assert.equal(second.remainingCount, 0);
  assert.deepEqual(offlineQueue.readOfflineCompletions(userA, storage).map((i) => i.lessonId), ['lesson-1-1-1']);
});

test('Course 2 unit reader achieves full parity with Course 1 and wires offline completion sync', () => {
  // Every Course 2 lesson resolves to course-2 voice group and has teaching pages with Read-Along support
  for (const lesson of Object.values(COURSE2_LESSON_CONTENT)) {
    assert.equal(voice.voiceGroupForLesson(lesson.id), 'course-2');
    assert.equal(voice.voiceManifestUrl(lesson.id), '/academy/voice/course-2.json');
    const pages = buildLessonReaderPages(lesson);
    assert.ok(pages.some((p) => p.kind === 'teaching'), lesson.id + ' has teaching pages');
  }

  const c2Unit = read('pages/hub/training/academy/course-2/[unitId].js');
  assert.match(c2Unit, /<LessonCanvas[\s\S]*course=\{\{ id: unit\.id, title: `Unit \$\{unit\.letter\}: \$\{unit\.title\}` \}\}/);
  assert.match(c2Unit, /onReaderPageEarned=\{rememberEarnedPage\}/);
  assert.match(c2Unit, /onRequestPrevLesson=\{\(step = 1\) => \{ if \(prevMeta\) selectLesson\(prevMeta\.id, step\); \}\}/);
  assert.match(c2Unit, /playlistMode=\{playlistMode\}/);
  assert.match(c2Unit, /OFFLINE_SAVED_STATUS/);
  assert.match(c2Unit, /queueOfflineCompletion/);
  assert.doesNotMatch(c2Unit, /[—–]/);

  const c2Hook = read('src/components/training/academy/useCourse2State.js');
  assert.match(c2Hook, /flushOfflineCompletions/);
  assert.match(c2Hook, /enqueueOfflineCompletion/);
  assert.match(c2Hook, /addEventListener\('online'/);
  assert.doesNotMatch(c2Hook, /[—–]/);

  const progressHook = read('src/components/training/academy/useLessonReaderProgress.js');
  assert.match(progressHook, /flushOfflineCompletions/);
  assert.match(progressHook, /enqueueOfflineCompletion/);
  assert.match(progressHook, /addEventListener\('online'/);
  assert.doesNotMatch(progressHook, /[—–]/);
});

// ─── 4. Lesson page bundle lightening & budget preservation ───────────────────

test('LessonCanvas and [courseId].js defer non-initial modules without loosening the bundle budget', () => {
  const canvas = read('src/components/training/academy/LessonCanvas.jsx');
  // Non-initial interactive/sync modules are deferred, not statically imported
  assert.doesNotMatch(canvas, /^import [^;]*studyNotesSync/m);
  assert.match(canvas, /const AcademyLessonVideoPlayer = dynamic\(\(\) => import\('\.\/AcademyLessonVideoPlayer'\), \{ ssr: false \}\)/);
  assert.match(canvas, /import\('\.\.\/\.\.\/\.\.\/lib\/academy\/studyNotesSync'\)/);
  // LessonVoiceBar stays compact single-row on phones (<=600px sanctioned breakpoint) so it never pushes visuals below the fold
  const voiceCss = read('src/components/training/academy/LessonVoice.module.css');
  assert.match(voiceCss, /@media \(max-width: 600px\)/);
  assert.match(voiceCss, /\.commuteLabel\s*\{/);
  // LessonVoiceBar receives exact prev/next page navigation props from LessonCanvas
  assert.match(canvas, /onPrevPage=\{prevDisabled \? null : goPrev\}/);
  assert.match(canvas, /onNextPage=\{nextDisabled \? null : goNext\}/);
  assert.match(canvas, /totalPages=\{pages\.length\}/);

  const coursePage = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.doesNotMatch(coursePage, /^import [^;]*studyNotesSync/m);
  assert.match(coursePage, /const AcademyShellHeader = dynamic\(/);
  assert.match(coursePage, /const AcademyCourseQuizReward = dynamic\(/);
  assert.doesNotMatch(coursePage, /[—–]/);

  // Bundle budget ceiling is preserved (never loosened)
  const budget = read('scripts/ci/check-academy-bundle-budget.mjs');
  assert.match(budget, /route: '\/hub\/training\/academy\/\[phaseId\]\/\[courseId\]', maxPageOnlyKb: 314/);
});
