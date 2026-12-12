/**
 * POKER ACADEMY PAGE VOICE
 * ===========================================================================
 *   1. lessonVoice.mjs: the strict voice URL safeguard, the language rule
 *      (Course 1 English or Spanish, Course 2 English only), the group lookup
 *      and the six manifest files.
 *   2. LessonVoiceBar: Listen / Pause, auto-read after the first gesture and
 *      on every following page, the speech fallback when a file fails or a
 *      page has no recording, the speed cycle and the media coordinator.
 *   3. Offline chapters save the voice manifest and every voice file, older
 *      receipts read as not saved, and the worker serves the saved voice with
 *      byte ranges.
 * ===========================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import * as voice from '../src/lib/academy/lessonVoice.mjs';
import * as coordinatorModule from '../src/lib/academy/academyMediaCoordinator.mjs';
import * as commuteModeModule from '../src/lib/academy/commuteMode.mjs';
import * as readAlongModule from '../src/lib/academy/readAlong.mjs';
import * as readAlongDomModule from '../src/lib/academy/readAlongDom.mjs';
import * as readerPrefetchModule from '../src/lib/academy/readerPrefetch.mjs';
import { AUTHORED_ACTIVITY_INDEX } from '../src/content/academy/activities/authoredActivityCards.mjs';
import { authoredKeyFor } from '../src/content/academy/activities/authoredKey.mjs';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSONS } from '../src/content/academy/course2/course2Curriculum.mjs';
import { chapterVoiceManifests, downloadReaderPack, verifyReaderFiles } from '../src/lib/academy/offlineReaderPack.mjs';
import { academyReaderOfflineFallback } from '../src/lib/academy/offlineWorker.js';

const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');
const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const { VOICE_BASE } = voice;
const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const HASH_C = 'c'.repeat(64);
const HASH_ES = 'e'.repeat(64);

function mockGlobal(t, key, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  t.after(() => { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; });
}

// ─── 1. lessonVoice.mjs ──────────────────────────────────────────────────

test('only an exact contract voice file URL is ever returned', () => {
  const good = VOICE_BASE + '/en/' + HASH_A + '.m4a';
  assert.equal(voice.safeVoiceUrl(good), good);
  assert.equal(voice.safeVoiceUrl(VOICE_BASE + '/es/0123abcd.m4a'), VOICE_BASE + '/es/0123abcd.m4a');
  for (const bad of [
    VOICE_BASE + '/pt/' + HASH_A + '.m4a', VOICE_BASE + '/en/' + HASH_A.toUpperCase() + '.m4a',
    VOICE_BASE + '/en/' + HASH_A + '.mp3', VOICE_BASE + '/en/xyz.m4a', VOICE_BASE + '/en/abc.m4a',
    VOICE_BASE + '/en/' + HASH_A + '.m4a?download=1', VOICE_BASE + '/en/' + HASH_A + '.m4a#t=2',
    VOICE_BASE + '/en/../en/' + HASH_A + '.m4a', VOICE_BASE + '/en/%2e%2e/' + HASH_A + '.m4a',
    VOICE_BASE.replace('https:', 'http:') + '/en/' + HASH_A + '.m4a',
    'https://evil.supabase.co/storage/v1/object/public/academy-voice/en/' + HASH_A + '.m4a',
    'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/other/en/' + HASH_A + '.m4a',
    'https://user:pw@kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/academy-voice/en/' + HASH_A + '.m4a',
    'javascript:alert(1)', 'data:audio/mp4;base64,AAAA', '/academy/voice/en/' + HASH_A + '.m4a', '', null, 42,
  ]) assert.equal(voice.safeVoiceUrl(bad), null, String(bad));
});

test('Course 1 is voiced in the lesson language and Course 2 in English only', () => {
  assert.equal(voice.voiceLangFor('lesson-1-1-1', 'es'), 'es');
  assert.equal(voice.voiceLangFor('lesson-1-1-1', 'en'), 'en');
  assert.equal(voice.voiceLangFor('lesson-1-1-1', undefined), 'en');
  assert.equal(voice.voiceLangFor('lesson-c2-a-1', 'es'), 'en');
  const manifest = { group: 'course-2', base: VOICE_BASE, lessons: { 'lesson-c2-a-1': { 0: { en: HASH_A, es: HASH_ES } } } };
  assert.equal(voice.pageVoiceUrl(manifest, 'lesson-c2-a-1', 0, 'en'), VOICE_BASE + '/en/' + HASH_A + '.m4a');
  assert.equal(voice.pageVoiceUrl(manifest, 'lesson-c2-a-1', 0, 'es'), null, 'Course 2 never plays a Spanish file');
  assert.deepEqual(voice.voiceFilesFromManifest(manifest, ['lesson-c2-a-1']), [VOICE_BASE + '/en/' + HASH_A + '.m4a']);
});

test('the group comes from the activity index, then from the lesson id', () => {
  for (const [key, entry] of Object.entries(AUTHORED_ACTIVITY_INDEX)) {
    const lessonId = key.startsWith('lesson-c2-') ? key : Object.keys(ALL_LESSON_CONTENT).find((id) => authoredKeyFor(id) === key);
    if (!lessonId) continue;
    assert.equal(voice.voiceGroupForLesson(lessonId), entry.group, key);
    assert.equal(voice.voiceManifestUrl(lessonId), '/academy/voice/' + entry.group + '.json');
  }
  for (const lesson of COURSE2_LESSONS) assert.equal(voice.voiceGroupForLesson(lesson.id), 'course-2', lesson.id);
  assert.equal(voice.voiceGroupForLesson('lesson-3-9-9', {}), 'phase-3');
  assert.equal(voice.voiceGroupForLesson('lesson-c2-z-9', {}), 'course-2');
  assert.equal(voice.voiceGroupForLesson('lesson-1-1-1', { 'meet-the-cards': { group: 'evil' } }), 'phase-1');
  assert.equal(voice.voiceGroupForLesson('../etc'), null);
  assert.equal(voice.voiceManifestUrl(''), null);
});

test('a page voice URL needs the contract base, a hex hash and a page that exists', () => {
  const key = authoredKeyFor('lesson-1-1-1');
  const manifest = { group: 'phase-1', base: VOICE_BASE, lessons: { [key]: { 0: { en: HASH_A, es: HASH_ES }, 1: { en: 'NOT-HEX' } } } };
  assert.equal(voice.pageVoiceUrl(manifest, 'lesson-1-1-1', 0, 'en'), VOICE_BASE + '/en/' + HASH_A + '.m4a');
  assert.equal(voice.pageVoiceUrl(manifest, 'lesson-1-1-1', 0, 'es'), VOICE_BASE + '/es/' + HASH_ES + '.m4a');
  assert.equal(voice.pageVoiceUrl(manifest, 'lesson-1-1-1', 1, 'en'), null);
  assert.equal(voice.pageVoiceUrl(manifest, 'lesson-1-1-1', 2, 'en'), null);
  assert.equal(voice.pageVoiceUrl(manifest, 'lesson-1-1-1', -1, 'en'), null);
  assert.equal(voice.pageVoiceUrl(manifest, 'lesson-1-1-1', 0, 'pt'), null);
  assert.equal(voice.pageVoiceUrl({ ...manifest, base: 'https://evil.example/academy-voice' }, 'lesson-1-1-1', 0, 'en'), null);
  assert.equal(voice.validVoiceManifest(manifest, 'phase-2'), null, 'a manifest for another group is refused');
  assert.equal(voice.validVoiceManifest([], 'phase-1'), null);
});

test('the whole lesson plays every teaching page recording in order and speaks only a page without one', () => {
  const key = authoredKeyFor('lesson-1-1-1');
  const manifest = { group: 'phase-1', base: VOICE_BASE, lessons: { [key]: { 0: { en: HASH_A, es: HASH_ES }, 2: { en: HASH_B }, 3: { en: HASH_C } } } };
  const pages = [
    { kind: 'teaching', title: 'One' }, { kind: 'teaching', title: 'Two' },
    { kind: 'teaching', title: 'Three' }, { kind: 'practice', title: 'Quiz' }, null,
  ];
  const text = (page) => 'Text ' + page.title;
  assert.deepEqual(voice.lessonVoiceQueue(manifest, 'lesson-1-1-1', 'en', pages, text), [
    { pageIndex: 0, url: VOICE_BASE + '/en/' + HASH_A + '.m4a', text: 'Text One' },
    { pageIndex: 1, url: null, text: 'Text Two' },
    { pageIndex: 2, url: VOICE_BASE + '/en/' + HASH_B + '.m4a', text: 'Text Three' },
  ], 'teaching pages only, in reading order, each at its own manifest index');
  assert.deepEqual(voice.lessonVoiceQueue(manifest, 'lesson-1-1-1', 'es', pages, text).map((item) => item.url),
    [VOICE_BASE + '/es/' + HASH_ES + '.m4a', null, null], 'Spanish plays Spanish files only');
  assert.deepEqual(voice.lessonVoiceQueue(null, 'lesson-1-1-1', 'en', pages, text).map((item) => item.url), [null, null, null],
    'with no manifest every page falls back to speech');
});

test('the six group manifests exist and keep the contract shape', () => {
  for (const group of voice.VOICE_GROUPS) {
    const path = 'public/academy/voice/' + group + '.json';
    assert.ok(existsSync(join(ROOT, path)), path);
    const data = JSON.parse(read(path));
    assert.ok(voice.validVoiceManifest(data, group), path);
    for (const [key, pages] of Object.entries(data.lessons)) {
      for (const [index, entry] of Object.entries(pages)) {
        assert.match(index, /^\d+$/);
        for (const [lang, hash] of Object.entries(entry)) {
          assert.ok(voice.VOICE_LANGS.includes(lang), `${group} ${key} ${index} ${lang}`);
          if (group === 'course-2') assert.equal(lang, 'en');
          assert.match(hash, /^[0-9a-f]{8,128}$/);
        }
      }
    }
  }
});

test('speed and auto-read preferences are clamped and saved', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.deepEqual(voice.readVoicePrefs(storage), { autoRead: true, rate: 1 }, 'auto-read starts on');
  assert.deepEqual(voice.writeVoicePrefs({ rate: 1.5 }, storage), { autoRead: true, rate: 1.5 });
  assert.deepEqual(voice.writeVoicePrefs({ autoRead: false, rate: 9 }, storage), { autoRead: false, rate: 1 });
  assert.deepEqual(voice.readVoicePrefs(storage), { autoRead: false, rate: 1 });
  store.set(voice.VOICE_PREFS_KEY, '{broken');
  assert.deepEqual(voice.readVoicePrefs(storage), { autoRead: true, rate: 1 });
  assert.deepEqual([0.75, 1, 1.25, 1.5].map(voice.nextVoiceRate), [1, 1.25, 1.5, 0.75]);
});

test('a group manifest loads once, and a failed load is tried again', async () => {
  voice.resetVoiceManifestCache();
  let calls = 0;
  let ok = false;
  const fetchFn = async (url, options) => {
    calls += 1;
    assert.equal(options.credentials, 'same-origin');
    return ok ? Response.json({ group: 'phase-1', base: VOICE_BASE, lessons: {} }) : new Response('nope', { status: 404 });
  };
  assert.equal(await voice.loadVoiceManifest('/academy/voice/phase-1.json', fetchFn), null);
  assert.equal(voice.cachedVoiceManifest('/academy/voice/phase-1.json'), undefined);
  ok = true;
  const manifest = await voice.loadVoiceManifest('/academy/voice/phase-1.json', fetchFn);
  assert.equal(manifest.group, 'phase-1');
  await voice.loadVoiceManifest('/academy/voice/phase-1.json', fetchFn);
  assert.equal(calls, 2);
  assert.equal(voice.cachedVoiceManifest('/academy/voice/phase-1.json'), manifest);
  voice.resetVoiceManifestCache();
});

// ─── 2. LessonVoiceBar ───────────────────────────────────────────────────

function compile(rel, imports) {
  const output = ts.transpileModule(read(rel), {
    fileName: rel,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', output)((name) => {
    if (name === 'react' || name === 'react/jsx-runtime') return require(name);
    return imports(name);
  }, module, module.exports);
  return module.exports;
}

function voiceEnvironment(t) {
  const win = new EventTarget();
  const spoken = [];
  let cancels = 0;
  class Utterance { constructor(text) { this.text = text; } }
  Object.assign(win, {
    SpeechSynthesisUtterance: Utterance,
    speechSynthesis: { speaking: false, cancel: () => { cancels += 1; }, speak: (u) => spoken.push(u) },
    CustomEvent, localStorage: (() => { const s = new Map(); return { getItem: (k) => s.get(k) ?? null, setItem: (k, v) => s.set(k, v) }; })(),
  });
  const doc = new EventTarget();
  doc.hidden = false;
  mockGlobal(t, 'window', win);
  mockGlobal(t, 'document', doc);
  mockGlobal(t, 'navigator', { userActivation: { hasBeenActive: true } });
  mockGlobal(t, 'IS_REACT_ACT_ENVIRONMENT', true);
  const key = authoredKeyFor('lesson-1-1-1');
  const manifest = { group: 'phase-1', base: VOICE_BASE, lessons: { [key]: { 0: { en: HASH_A, es: HASH_ES }, 1: { en: HASH_B }, 2: { en: HASH_C } } } };
  const fetched = [];
  mockGlobal(t, 'fetch', async (url) => { fetched.push(url); return Response.json(manifest); });
  voice.resetVoiceManifestCache();
  return { win, doc, spoken, cancels: () => cancels, fetched };
}

function fakeAudio() {
  const audio = {
    paused: true, src: null, plays: [], pauses: 0, playbackRate: 1, currentTime: 0, reject: null,
    getAttribute: (name) => (name === 'src' ? audio.src : null),
    setAttribute: (name, value) => { if (name === 'src') audio.src = value; },
    load() {},
    play() {
      audio.plays.push(audio.src);
      if (audio.reject) return Promise.reject(audio.reject);
      audio.paused = false;
      return Promise.resolve();
    },
    pause() { audio.paused = true; audio.pauses += 1; },
  };
  return audio;
}

const flush = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });

function loadBar() {
  return compile('src/components/training/academy/LessonVoiceBar.jsx', (name) => {
    if (name === 'lucide-react') return { Headphones: () => null, Pause: () => null, Volume2: () => null };
    if (name.endsWith('.module.css')) return new Proxy({}, { get: (_, k) => (k === '__esModule' ? false : String(k)) });
    if (name.endsWith('/lessonVoice.mjs')) return voice;
    if (name.endsWith('/academyMediaCoordinator.mjs')) return coordinatorModule;
    if (name.endsWith('/commuteMode.mjs')) return commuteModeModule;
    // The read-along and the next-page prefetch (academy-reader-read-along.test.mjs).
    if (name.endsWith('/readAlong.mjs')) return readAlongModule;
    if (name.endsWith('/readAlongDom.mjs')) return readAlongDomModule;
    if (name.endsWith('/readerPrefetch.mjs')) return readerPrefetchModule;
    throw new Error('Unexpected import ' + name);
  });
}

test('the voice bar plays the page, pauses, continues on the next page and falls back to speech', async (t) => {
  const env = voiceEnvironment(t);
  const { default: LessonVoiceBar, VOICE_SOURCE_ID, VOICE_UI } = loadBar();
  const audio = fakeAudio();
  const ui = VOICE_UI.en;
  const rates = [];
  let rate = 1;
  const props = (pageIndex) => ({ lessonId: 'lesson-1-1-1', lessonLang: 'en', pageIndex, fallbackText: 'Page ' + pageIndex + ' text',
    speechLang: 'en-US', courseLang: 'en', title: 'Meet The Cards', album: 'Course 1', rate, onRateChange: (r) => rates.push(r) });
  let root;
  await act(async () => {
    root = create(React.createElement(LessonVoiceBar, props(0)), { createNodeMock: (el) => (el.type === 'audio' ? audio : null) });
  });
  await flush();
  const coordinator = coordinatorModule.academyMediaCoordinator();
  const source = () => coordinator.snapshot().sources.find((s) => s.id === VOICE_SOURCE_ID);
  assert.equal(source().kind, 'narration', 'registered with the media coordinator as narration');
  assert.deepEqual(env.fetched, ['/academy/voice/phase-1.json']);

  const listen = () => root.root.findAll((n) => n.type === 'button')[0];
  const bar = () => root.root.find((n) => n.props['data-academy-voice'] !== undefined);
  // Auto-read is on, but nothing plays with sound before the first gesture.
  assert.equal(audio.plays.length, 0);
  assert.equal(listen().props['aria-pressed'], false);
  assert.equal(root.root.find((n) => n.type === 'p').children.join(''), ui.tapToStart);

  // The first tap anywhere on the page starts the voice.
  await act(async () => { env.win.dispatchEvent(new Event('pointerdown')); });
  await flush();
  assert.deepEqual(audio.plays, [VOICE_BASE + '/en/' + HASH_A + '.m4a']);
  assert.equal(listen().props['aria-pressed'], true);
  assert.equal(bar().props['data-voice-status'], 'playing');
  assert.equal(source().playing, true);
  assert.ok(listen().findAll((n) => typeof n === 'string' || n.children?.includes(ui.pause)).length > 0);

  // Pause keeps the position; Listen resumes the same file.
  await act(async () => { listen().props.onClick(); });
  assert.equal(audio.paused, true);
  assert.equal(bar().props['data-voice-status'], 'paused');
  assert.equal(listen().props['aria-pressed'], false);
  assert.equal(source().playing, false);
  await act(async () => { listen().props.onClick(); });
  await flush();
  assert.equal(audio.plays.at(-1), VOICE_BASE + '/en/' + HASH_A + '.m4a');
  assert.equal(bar().props['data-voice-status'], 'playing');

  // Turning the page stops this page and, with auto-read on, reads the next.
  await act(async () => { root.update(React.createElement(LessonVoiceBar, props(1))); });
  await flush();
  assert.equal(audio.plays.at(-1), VOICE_BASE + '/en/' + HASH_B + '.m4a');
  assert.equal(bar().props['data-voice-status'], 'playing');

  // A file that fails falls back to the browser's speech for that page.
  await act(async () => { root.update(React.createElement(LessonVoiceBar, props(2))); });
  await flush();
  assert.equal(audio.plays.at(-1), VOICE_BASE + '/en/' + HASH_C + '.m4a');
  await act(async () => { root.root.find((n) => n.type === 'audio').props.onError(); });
  assert.equal(env.spoken.at(-1).text, 'Page 2 text');
  assert.equal(env.spoken.at(-1).lang, 'en-US');
  assert.equal(bar().props['data-voice-status'], 'playing');
  await act(async () => { env.spoken.at(-1).onend(); });
  assert.equal(bar().props['data-voice-status'], 'ended');

  // A page with no recording is read by speech straight away.
  await act(async () => { root.update(React.createElement(LessonVoiceBar, props(3))); });
  await flush();
  assert.equal(env.spoken.at(-1).text, 'Page 3 text');
  assert.equal(audio.plays.length, 4, 'no file was requested for a page without one');

  // Another narration (the whole-lesson reading) or a video silences the voice.
  const stopped = [];
  const off = coordinator.register('other-narration', { kind: 'narration', silence: () => stopped.push('other') });
  const cancelsBefore = env.cancels();
  await act(async () => { coordinator.setPlaying('other-narration', true); });
  assert.equal(bar().props['data-voice-status'], 'idle');
  assert.equal(env.cancels(), cancelsBefore + 1, 'its own speech is cancelled');
  off();

  // The speed control cycles 1x to 1.25x and saves it.
  const speed = root.root.findAll((n) => n.type === 'button')[2];
  assert.equal(speed.props['aria-label'], 'Voice Speed 1x');
  await act(async () => { speed.props.onClick(); });
  assert.deepEqual(rates, [1.25]);
  rate = 1.25;
  await act(async () => { root.update(React.createElement(LessonVoiceBar, props(3))); });
  assert.equal(voice.readVoicePrefs().rate, 1.25, 'the new speed is saved');
  assert.equal(audio.playbackRate, 1.25);
  assert.equal(root.root.findAll((n) => n.type === 'button')[2].props['aria-label'], 'Voice Speed 1.25x');

  // Auto-read off: the next page waits for Listen.
  const auto = root.root.findAll((n) => n.type === 'button')[1];
  await act(async () => { auto.props.onClick(); });
  assert.equal(voice.readVoicePrefs().autoRead, false);
  const plays = audio.plays.length;
  const spokenCount = env.spoken.length;
  await act(async () => { root.update(React.createElement(LessonVoiceBar, props(0))); });
  await flush();
  assert.equal(audio.plays.length, plays);
  assert.equal(env.spoken.length, spokenCount);

  await act(async () => { root.unmount(); });
  assert.equal(coordinator.snapshot().sources.some((s) => s.id === VOICE_SOURCE_ID), false, 'unregistered on unmount');
});

test('a blocked autoplay waits for the next tap, and hiding the tab pauses the voice', async (t) => {
  const env = voiceEnvironment(t);
  env.win.localStorage.setItem(voice.VOICE_PREFS_KEY, JSON.stringify({ autoRead: true, rate: 1.5 }));
  const { default: LessonVoiceBar } = loadBar();
  const audio = fakeAudio();
  const blocked = new Error('blocked');
  blocked.name = 'NotAllowedError';
  // Preload the manifest so the first start can play inside the gesture.
  await voice.loadVoiceManifest('/academy/voice/phase-1.json');
  audio.reject = blocked;
  const loaded = [];
  const props = { lessonId: 'lesson-1-1-1', lessonLang: 'es', pageIndex: 0, fallbackText: 'Texto', speechLang: 'es-US', courseLang: 'es', rate: 1,
    onRateChange: (r) => loaded.push(r) };
  let root;
  await act(async () => {
    root = create(React.createElement(LessonVoiceBar, props), { createNodeMock: (el) => (el.type === 'audio' ? audio : null) });
  });
  await flush();
  assert.deepEqual(audio.plays, [], 'the browser reporting activation is not a gesture on this page');
  await act(async () => { env.win.dispatchEvent(new Event('pointerdown')); });
  await flush();
  assert.deepEqual(audio.plays, [VOICE_BASE + '/es/' + HASH_ES + '.m4a'], 'a Spanish lesson plays its Spanish file');
  assert.deepEqual(loaded, [1.5], 'the saved speed is handed to the reader on load');
  assert.equal(root.root.findAll((n) => n.type === 'button')[0].children.at(-1).children[0], 'Escuchar', 'Spanish interface words');
  assert.equal(env.spoken.length, 0, 'a blocked autoplay is not replaced by speech');
  const bar = () => root.root.find((n) => n.props['data-academy-voice'] !== undefined);
  assert.equal(bar().props['data-voice-status'], 'idle');
  audio.reject = null;
  await act(async () => { env.win.dispatchEvent(new Event('keydown')); });
  await flush();
  assert.equal(audio.plays.length, 2);
  assert.equal(bar().props['data-voice-status'], 'playing');
  env.doc.hidden = true;
  await act(async () => { env.doc.dispatchEvent(new Event('visibilitychange')); });
  assert.equal(audio.paused, true);
  assert.equal(bar().props['data-voice-status'], 'paused');
  await act(async () => { root.unmount(); });
});

test('the reader renders the voice bar on every page and keeps the speech narration path', () => {
  const canvas = read('src/components/training/academy/LessonCanvas.jsx');
  assert.match(canvas, /const LessonVoiceBar = dynamic\(\(\) => import\('\.\/LessonVoiceBar'\)/);
  assert.match(canvas, /<LessonVoiceBar lessonId=\{lessonId\} lessonLang=\{lesson\.lang\} pageIndex=\{pageNumber - 1\}/);
  assert.match(canvas, /fallbackText=\{readerPageNarration\(page, courseLang\)\}/);
  // The finished lesson plays the recorded page files in order; the browser's
  // speech only reads a page that has no recording.
  assert.match(canvas, /lessonVoiceQueue\(manifest, lessonId, lesson\?\.lang, topics, \(topic\) => buildLessonSpeechText\(topic\)\)/);
  assert.match(canvas, /audio\.onended = next;\s*audio\.onerror = speakInstead;\s*audio\.src = item\.url;/);
  assert.match(canvas, /new SpeechSynthesisUtterance\(text\)/);
  // lessonVoice.mjs pulls in the activity index; a static import pushes the
  // course page past its bundle budget, so the reader loads it lazily.
  assert.doesNotMatch(canvas, /^import [^;]*lessonVoice\.mjs/m);
  assert.match(canvas, /import\('\.\.\/\.\.\/\.\.\/lib\/academy\/lessonVoice\.mjs'\)/);
  assert.doesNotMatch(canvas, /mythSpeech|trapSpeech|habitSpeech/, 'no robotic voice after the recorded one');
  assert.match(canvas, /\{ rate: 0\.75, label: '0\.75x' \}[\s\S]*\{ rate: 1\.5, label: '1\.5x' \}/);
  const bar = read('src/components/training/academy/LessonVoiceBar.jsx');
  assert.match(bar, /aria-pressed=\{playing\}/);
  assert.match(bar, /aria-live="polite"/);
  assert.match(bar, /kind: 'narration'/);
  const css = read('src/components/training/academy/LessonVoice.module.css');
  assert.match(css, /min-height: 44px/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  // Course 2 reads through the same reader, in English.
  assert.match(read('pages/hub/training/academy/course-2/[unitId].js'), /<LessonCanvas/);
});

// ─── 3. Offline chapters ─────────────────────────────────────────────────

function absoluteCache() {
  const store = new Map();
  const key = (request) => new URL(typeof request === 'string' ? request : request.url, 'https://example.test').href;
  return {
    store,
    match: async (request) => store.get(key(request))?.clone(),
    put: async (request, response) => { store.set(key(request), response.clone()); },
    keys: async () => [...store.keys()].map((href) => new Request(href)),
  };
}

const phase1 = Object.fromEntries(Object.entries(ALL_LESSON_CONTENT).filter(([id]) => id.startsWith('lesson-1-')));

test('a saved chapter carries its voice manifest and every voice file, fetched with CORS', async (t) => {
  const key = authoredKeyFor('lesson-1-1-1');
  const other = authoredKeyFor('lesson-1-2-1');
  const manifest = { group: 'phase-1', base: VOICE_BASE, lessons: {
    [key]: { 0: { en: HASH_A, es: HASH_ES }, 1: { en: HASH_B } },
    [other]: { 0: { en: HASH_C } },
    'not-in-this-chapter': { 0: { en: 'd'.repeat(64) } },
  } };
  const cache = absoluteCache();
  mockGlobal(t, 'navigator', { serviceWorker: {
    ready: Promise.resolve({ active: { postMessage: (_, ports) => ports[0].postMessage({ version: 2 }) } }),
  } });
  mockGlobal(t, 'location', new URL('https://example.test/hub/training/academy'));
  mockGlobal(t, 'window', { __NEXT_DATA__: { buildId: 'fixture' } });
  mockGlobal(t, 'caches', { open: async () => cache, has: async () => true });
  mockGlobal(t, 'DOMParser', class {
    parseFromString(html) {
      const json = /<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s.exec(html)?.[1];
      return { getElementById: () => (json ? { textContent: json } : null), querySelectorAll: () => [] };
    }
  });
  const requests = [];
  mockGlobal(t, 'fetch', async (url, options) => {
    requests.push({ url, mode: options?.mode, credentials: options?.credentials });
    if (url.endsWith('academy-reader-manifest.json')) return Response.json({ buildId: 'fixture', assets: ['/_next/static/app.js', '/_next/static/menu.js'], headerSettings: ['/_next/static/menu.js'] });
    if (url === '/academy/voice/phase-1.json') return Response.json(manifest);
    if (/^\/hub\/(?:poker-academy|training\/)/.test(url)) {
      const courseId = url.split('/').at(-1);
      const pageProps = /^course-/.test(courseId) ? { initialCourseId: courseId, ssrLessons: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, {}])) } : {};
      return new Response(`<script id="__NEXT_DATA__">${JSON.stringify({ buildId: 'fixture', props: { pageProps } })}</script>`, { headers: { 'content-type': 'text/html' } });
    }
    const types = [[/\.m4a$/, 'audio/mp4'], [/\.mp4(\?|$)/, 'video/mp4'], [/\.vtt(\?|$)/, 'text/vtt'], [/\.json(\?|$)/, 'application/json'], [/\.js$/, 'text/javascript']];
    return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': types.find(([p]) => p.test(url))?.[1] || 'image/webp' } });
  });
  assert.deepEqual(chapterVoiceManifests(phase1), ['/academy/voice/phase-1.json']);
  const receipt = await downloadReaderPack('phase-1', phase1);
  const audio = [HASH_A, HASH_B, HASH_C].map((h) => VOICE_BASE + '/en/' + h + '.m4a').concat(VOICE_BASE + '/es/' + HASH_ES + '.m4a').sort();
  assert.deepEqual(receipt.voiceFiles, ['/academy/voice/phase-1.json', ...audio]);
  assert.ok(receipt.files.includes('/academy/voice/phase-1.json'));
  for (const url of audio) {
    assert.ok(cache.store.has(url), url + ' is saved');
    const request = requests.find((r) => r.url === url);
    assert.equal(request.mode, 'cors');
    assert.equal(request.credentials, 'omit');
  }
  assert.ok(!requests.some((r) => r.url.includes('d'.repeat(64))), 'only this chapter\'s lessons are saved');

  // The saved receipt verifies; an older receipt without the voice does not.
  const ready = '/__academy_offline_ready__';
  assert.ok(cache.store.has('https://example.test' + ready));
  assert.equal(await verifyReaderFiles(receipt), true);
  const { voiceFiles, ...older } = receipt;
  assert.ok(voiceFiles.length);
  assert.equal(await verifyReaderFiles(older), false, 'a chapter saved before the voice reads as not saved');
  cache.store.delete(audio[0]);
  assert.equal(await verifyReaderFiles(receipt), false, 'an evicted voice file reads as not saved');

  // A learner's own course language is all a chapter saves: about half the download.
  for (const [lang, expected] of [['en', [HASH_A, HASH_B, HASH_C].map((h) => VOICE_BASE + '/en/' + h + '.m4a')], ['es', [VOICE_BASE + '/es/' + HASH_ES + '.m4a']]]) {
    cache.store.clear();
    const own = await downloadReaderPack('phase-1', phase1, { lang });
    assert.deepEqual(own.voiceFiles, ['/academy/voice/phase-1.json', ...expected.sort()], lang + ' saves only its own voice');
    assert.equal(await verifyReaderFiles(own), true, lang + ' chapter verifies');
  }
  const { chapterVoiceLangs } = await import('../src/lib/academy/offlineReaderPack.mjs');
  assert.deepEqual(chapterVoiceLangs('en'), ['en']);
  assert.deepEqual(chapterVoiceLangs(undefined), ['en', 'es'], 'an unknown language keeps every voice');
  assert.deepEqual(chapterVoiceLangs('fr'), ['en', 'es']);
});

test('a voice manifest that is not the contract cannot be saved into a chapter', async (t) => {
  const cache = absoluteCache();
  mockGlobal(t, 'fetch', async () => Response.json({ group: 'phase-1', base: 'https://evil.example/voice', lessons: {} }));
  mockGlobal(t, 'location', new URL('https://example.test/'));
  const { saveChapterVoice } = await import('../src/lib/academy/offlineReaderPack.mjs');
  await assert.rejects(saveChapterVoice(cache, { a: { id: 'lesson-1-1-1' } }), /Could Not Save \/academy\/voice\/phase-1\.json/);
});

function workerCaches(t, packs) {
  const open = async (name) => {
    const store = packs[name] || new Map();
    return { match: async (key) => store.get(new URL(key, 'https://example.test').href)?.clone() };
  };
  mockGlobal(t, 'caches', { open, keys: async () => ['sp-academy-videos-v1', ...Object.keys(packs)] });
  mockGlobal(t, 'self', { location: new URL('https://example.test') });
}

test('the worker serves saved voice files with byte ranges and the manifest offline', async (t) => {
  const file = VOICE_BASE + '/en/' + HASH_A + '.m4a';
  const bytes = new Uint8Array(Array.from({ length: 50 }, (_, i) => i));
  const done = new Map([
    ['https://example.test/__academy_offline_ready__', Response.json({ savedAt: 1 })],
    [file, new Response(new Blob([bytes], { type: 'audio/mp4' }), { headers: { 'content-type': 'audio/mp4' } })],
    ['https://example.test/academy/voice/phase-1.json', Response.json({ group: 'phase-1', base: VOICE_BASE, lessons: {} })],
  ]);
  const unfinished = new Map([[VOICE_BASE + '/en/' + HASH_B + '.m4a', new Response(bytes)]]);
  workerCaches(t, { 'sp-academy-reader-v2:phase-1:fixture': done, 'sp-academy-reader-v2:phase-2:fixture': unfinished });
  const ask = (url, range) => academyReaderOfflineFallback({ request: new Request(url, range ? { headers: { Range: range } } : {}) });
  const full = await ask(file);
  assert.equal(full.status, 200);
  assert.equal((await full.arrayBuffer()).byteLength, 50);
  const part = await ask(file, 'bytes=10-19');
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('Content-Range'), 'bytes 10-19/50');
  assert.equal(part.headers.get('Content-Type'), 'audio/mp4');
  assert.deepEqual([...new Uint8Array(await part.arrayBuffer())].slice(0, 2), [10, 11]);
  assert.equal((await ask(file, 'bytes=45-')).headers.get('Content-Range'), 'bytes 45-49/50');
  assert.equal((await ask('https://example.test/academy/voice/phase-1.json')).status, 200);
  assert.equal(await ask(VOICE_BASE + '/en/' + HASH_B + '.m4a'), undefined, 'an unfinished save serves nothing');
  assert.equal(await ask(file + '?x=1'), undefined);
  assert.equal(await ask('https://evil.supabase.co/storage/v1/object/public/academy-voice/en/' + HASH_A + '.m4a'), undefined);
  assert.equal(await ask('https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/avatars/x.png'), undefined);
});

test('the root worker routes the voice to the offline fallback and the policy already allows the CDN', () => {
  const config = read('next.config.js');
  assert.match(config, /\\\/academy\\\/voice\\\/\(\?:phase-\[1-5\]\|course-2\)\\\.json\$/);
  assert.match(config, /url\.origin === 'https:\/\/kuklfnapbkmacvwxktbh\.supabase\.co' && \/\^\\\/storage\\\/v1\\\/object\\\/public\\\/academy-voice\\\//);
  assert.match(config, /media-src 'self' blob: data: https:\/\/\*\.supabase\.co/);
  assert.match(config, /"connect-src 'self' https:\/\/\*\.supabase\.co /);
});
