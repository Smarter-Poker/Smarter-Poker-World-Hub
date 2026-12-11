/**
 * POKER ACADEMY READER: READ-ALONG, NEXT-PAGE PREFETCH AND TEXT SIZE
 * ===========================================================================
 *   1. readAlong.mjs: the sentences match renderNarration.py's split, the
 *      timeline is built from the known edges and pauses and the file's real
 *      duration, every recorded reader page gets a plan only for its own
 *      recording, and the page text the voice reads carries a target.
 *   2. readAlongDom: the target is found in the page text, sentence by
 *      sentence when the counts agree and as a whole element otherwise.
 *   3. readerPrefetch.mjs: one page ahead, never on Save-Data, 2G or offline,
 *      the right card art for the learner's deck, nothing twice.
 *   4. Text Size: Standard / Large / Extra Large in the header settings,
 *      saved as the reader's fontSize and applied through the reader's CSS
 *      variable.
 *   5. Activity cards name where they sit, so a card shown in the teaching
 *      figure and in the Quick Activity is never announced twice the same way.
 * ===========================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  READ_ALONG_EDGE_S, displaySentenceRanges, pauseAfter, readAlongPlan, renderedSentences, sentenceAtTime,
  sentenceTimeline, sentenceWeight, targetTextRange, voiceHashFromUrl,
} from '../src/lib/academy/readAlong.mjs';
import { VOICE, narrationHash, narrationPartsForPage, narrationTextForPage } from '../src/lib/academy/narrationScript.mjs';
import {
  cardArtUrl, nextPagePrefetchPlan, pageCardCodes, prefetchAllowed, prefetchReaderUrls, resetReaderPrefetch,
} from '../src/lib/academy/readerPrefetch.mjs';
import * as headerSettings from '../src/lib/academy/academyHeaderSettings.mjs';
import * as prefsModule from '../src/lib/academy/academyPrefs.js';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSON_CONTENT } from '../src/content/academy/course2/course2Lessons.mjs';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';
import { authoredKeyFor } from '../src/content/academy/activities/authoredKey.mjs';
import { voiceGroupForLesson } from '../src/lib/academy/lessonVoice.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const manifest = (group) => JSON.parse(read('public/academy/voice/' + group + '.json'));

// ───────────────────────────────────────────── 1. sentences and timeline

test('sentences split exactly as renderNarration.py splits them', () => {
  const py = read('scripts/academy-voice/renderNarration.py');
  // The renderer's own rule, so a change there fails here first.
  assert.match(py, /SENTENCE_END = re\.compile\(r'\(\?<=\[\.\?!:;\]\)\\s\+\(\?=\[\\"¿¡A-Za-zÁÉÍÓÚÑáéíóúñ\]\)'\)/);
  assert.match(py, /MAX_SENTENCE_CHARS = 380/);
  assert.match(py, /EDGE_SILENCE_S = 0\.25/);
  assert.equal(READ_ALONG_EDGE_S, 0.25);

  const text = 'Poker Basics. A pair beats high card: always. Is it two? ¿Sí? Ten, 10 or "ten". end';
  assert.deepEqual(renderedSentences(text).map((s) => s.text),
    ['Poker Basics.', 'A pair beats high card:', 'always.', 'Is it two?', '¿Sí?', 'Ten, 10 or "ten".', 'end']);
  // No split before a digit, a card symbol or a lowercase-free mark the renderer does not split on.
  assert.deepEqual(renderedSentences('Bet 1. 2 players call. A♠ wins.').map((s) => s.text), ['Bet 1. 2 players call.', 'A♠ wins.']);
  // Offsets point into the original text.
  for (const sentence of renderedSentences(text)) assert.equal(text.slice(sentence.start, sentence.end), sentence.text);
  // A sentence longer than 380 characters is cut at its last comma before 380.
  const long = 'Word '.repeat(60).trim() + ', ' + 'more '.repeat(30).trim() + ', tail words here.';
  const parts = renderedSentences(long).map((s) => s.text);
  assert.ok(parts.length >= 2);
  assert.ok(parts.every((part) => part.length <= 380));
  assert.equal(parts.join(' ').replace(/\s+/g, ' '), long);
});

test('the timeline uses the recorded pauses and the real duration', () => {
  assert.equal(pauseAfter('A sentence.'), VOICE.pauses['.']);
  assert.equal(pauseAfter('A question?'), VOICE.pauses['?']);
  assert.equal(pauseAfter('A lead-in:'), VOICE.pauses[':']);
  assert.equal(pauseAfter('An option;'), VOICE.pauses[';']);
  assert.ok(sentenceWeight('one, two, three.') > sentenceWeight('one two three.'), 'a comma is a breath');

  const sentences = ['First short one.', 'The second sentence is a good deal longer than the first one.', 'Last.'];
  const weights = sentences.map(sentenceWeight);
  const speech = weights.reduce((a, b) => a + b, 0) / 14; // fourteen letters a second
  const duration = speech + READ_ALONG_EDGE_S * 2 + pauseAfter(sentences[0]) + pauseAfter(sentences[1]);
  const timeline = sentenceTimeline(sentences, duration);
  assert.equal(timeline.length, 3);
  assert.equal(timeline[0].start, 0);
  // The second sentence starts after the lead silence, the first sentence and its pause.
  assert.ok(Math.abs(timeline[1].start - (READ_ALONG_EDGE_S + weights[0] / 14 + pauseAfter(sentences[0]))) < 1e-9);
  assert.equal(timeline[2].end, duration);
  for (let i = 1; i < timeline.length; i++) assert.equal(timeline[i].start, timeline[i - 1].end, 'no gaps');

  assert.equal(sentenceAtTime(timeline, 0), 0);
  assert.equal(sentenceAtTime(timeline, timeline[1].start + 0.01), 1);
  assert.equal(sentenceAtTime(timeline, timeline[1].start - 0.01), 0, 'held through the pause');
  assert.equal(sentenceAtTime(timeline, duration - 0.01), 2);
  assert.equal(sentenceAtTime(timeline, duration), -1);
  assert.equal(sentenceAtTime(timeline, -1), -1);
  assert.equal(sentenceAtTime(timeline, NaN), -1);

  // A file far too short or too long for the words is not this recording.
  assert.equal(sentenceTimeline(sentences, 0.9), null);
  assert.equal(sentenceTimeline(sentences, 600), null);
  assert.equal(sentenceTimeline([], 10), null);
  assert.equal(sentenceTimeline(sentences, Infinity), null);
});

test('the narration parts rebuild the recorded text exactly', () => {
  const pages = buildLessonReaderPages(ALL_LESSON_CONTENT['lesson-1-1-1']);
  for (const page of pages) {
    const { text, parts } = narrationPartsForPage(page, { lang: 'en' });
    assert.equal(text, narrationTextForPage(page, { lang: 'en' }));
    assert.ok(parts.length > 0);
    for (const part of parts) assert.ok(part.start >= 0 && part.end <= text.length && part.start <= part.end);
  }
});

test('every recorded reader page has a read-along plan for its own recording only', () => {
  let pages = 0;
  let targeted = 0;
  let spoken = 0;
  const lessons = [...Object.values(ALL_LESSON_CONTENT), ...Object.values(COURSE2_LESSON_CONTENT)];
  const manifests = {};
  for (const lesson of lessons) {
    const group = voiceGroupForLesson(lesson.id);
    manifests[group] ||= manifest(group);
    const entries = manifests[group].lessons[authoredKeyFor(lesson.id)] || {};
    buildLessonReaderPages(lesson).forEach((page, index) => {
      const hash = entries[String(index)]?.en;
      if (!hash) return;
      pages += 1;
      const plan = readAlongPlan(page, 'en', hash);
      assert.ok(plan, `${lesson.id} page ${index} has a plan`);
      assert.equal(plan.hash, hash);
      spoken += plan.sentences.length;
      targeted += plan.sentences.filter((sentence) => sentence.target).length;
      for (const { target } of plan.sentences) {
        if (!target) continue;
        assert.match(target.field, /^(?:title|copy|prompt|block-\d+|option-\d+)$/);
        assert.ok(target.index >= 0 && target.index < target.of);
      }
    });
  }
  assert.ok(pages > 1000, 'all recorded pages checked: ' + pages);
  assert.ok(targeted / spoken > 0.6, `most spoken sentences are page text (${targeted} of ${spoken})`);

  const lesson = ALL_LESSON_CONTENT['lesson-1-1-1'];
  const page = buildLessonReaderPages(lesson)[0];
  const hash = manifest('phase-1').lessons[authoredKeyFor(lesson.id)]['0'].en;
  assert.equal(readAlongPlan(page, 'en', '0'.repeat(64)), null, 'another recording: no plan');
  assert.equal(readAlongPlan(page, 'en', null), null);
  assert.equal(readAlongPlan({ ...page, copy: page.copy + ' Edited.' }, 'en', hash), null, 'edited text: no plan');
  assert.equal(readAlongPlan(null, 'en', hash), null);
});

test('a question page maps each spoken option to its own button', () => {
  const question = { prompt: 'Which hand wins?', options: ['A pair', 'High card', 'Two pair'], answerIndex: 2 };
  const page = { kind: 'check', title: 'Which hand wins?', question };
  const text = narrationTextForPage(page, { lang: 'en' });
  const plan = readAlongPlan(page, 'en', narrationHash(text, 'en'));
  assert.deepEqual(plan.sentences.map((s) => s.text), ['Which hand wins?', 'Choose one:', 'A pair;', 'High card;', 'or Two pair.']);
  assert.deepEqual(plan.sentences.map((s) => s.target?.field || null), ['prompt', null, 'option-0', 'option-1', 'option-2']);
});

test('the recording hash is read only from a voice file address', () => {
  const hash = 'a'.repeat(64);
  assert.equal(voiceHashFromUrl('https://example.test/storage/v1/object/public/academy-voice/en/' + hash + '.m4a'), hash);
  assert.equal(voiceHashFromUrl('https://example.test/academy-voice/es/' + hash + '.m4a'), hash);
  assert.equal(voiceHashFromUrl('https://example.test/academy-voice/fr/' + hash + '.m4a'), null);
  assert.equal(voiceHashFromUrl('/academy-voice/en/abc.m4a'), null);
  assert.equal(voiceHashFromUrl(null), null);
});

// ───────────────────────────────────────────── 2. finding the sentence on the page

test('the highlighted sentence is found in the page text, or the whole element', () => {
  const text = 'There are thirteen ranks. From lowest to highest: two through ace. The ace is high.';
  assert.deepEqual(displaySentenceRanges(text).map(([a, b]) => text.slice(a, b)),
    ['There are thirteen ranks.', 'From lowest to highest:', 'two through ace.', 'The ace is high.']);
  assert.deepEqual(targetTextRange(text, { field: 'copy', index: 2, of: 4 }), [text.indexOf('two'), text.indexOf('The ace') - 1]);
  // Counts that disagree highlight the whole element rather than the wrong words.
  assert.deepEqual(targetTextRange(text, { field: 'copy', index: 1, of: 3 }), [0, text.length]);
  assert.deepEqual(targetTextRange('  Title  ', { field: 'title', index: 0, of: 1 }), [2, 7]);
  assert.equal(targetTextRange('', { field: 'copy', index: 0, of: 1 }), null);
  // Quotes and brackets stay with their sentence.
  assert.deepEqual(displaySentenceRanges('He said "fold." Then left.').map(([a, b]) => b - a), [15, 10]);
});

test('the reader marks the page text the voice reads and paints it without re-rendering', () => {
  const canvas = (read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx'));
  assert.match(canvas, /data-narration=\{headingNarration\(page\)\}/);
  assert.match(canvas, /data-narration="copy"/);
  assert.match(canvas, /data-narration=\{'block-' \+ index\}/);
  assert.match(canvas, /data-narration=\{'option-' \+ index\}/);
  assert.match(canvas, /readAlongRoot=\{fitScreen\}/);
  const bar = read('src/components/training/academy/LessonVoiceBar.jsx');
  for (const event of ['onPlaying={readAlong.start}', 'onPause={readAlong.stop}', 'onEmptied={readAlong.stop}']) assert.ok(bar.includes(event), event);
  assert.match(bar, /function onAudioEnded\(\) \{\n {4}readAlong\.stop\(\);/);
  assert.match(bar, /function onAudioError\(\) \{\n {4}readAlong\.stop\(\);/);
  const dom = read('src/lib/academy/readAlongDom.mjs');
  assert.match(dom, /CSS\.highlights/);
  assert.doesNotMatch(dom, /innerHTML|insertAdjacent|splitText|surroundContents/, 'never rewrites the page text');
  const css = read('src/components/training/academy/LessonReader.module.css');
  const rule = css.slice(css.indexOf('::highlight(academy-read-along)'));
  assert.match(rule, /rgba\(134, 218, 255/, 'ice-blue #SmarterDesign palette');
  assert.doesNotMatch(rule.slice(0, rule.indexOf('}')), /yellow|#ff0|transition|animation/i);
});

// ───────────────────────────────────────────── 3. prefetch

test('prefetch is allowed only on a usable connection', () => {
  assert.equal(prefetchAllowed({ onLine: true }), true);
  assert.equal(prefetchAllowed({ onLine: true, connection: { effectiveType: '4g' } }), true);
  assert.equal(prefetchAllowed({ onLine: true, connection: { effectiveType: '3g' } }), true);
  assert.equal(prefetchAllowed({ connection: { saveData: true, effectiveType: '4g' } }), false);
  assert.equal(prefetchAllowed({ connection: { effectiveType: '2g' } }), false);
  assert.equal(prefetchAllowed({ connection: { effectiveType: 'slow-2g' } }), false);
  assert.equal(prefetchAllowed({ onLine: false }), false);
  assert.equal(prefetchAllowed(null), false);
});

test('the next page plan holds its voice and its card art in the learner deck', () => {
  assert.equal(cardArtUrl('Qs'), '/hub/club-arena/cards/4color/spades_q.webp');
  assert.equal(cardArtUrl('Th', '2color'), '/cards/hearts_10.png');
  assert.equal(cardArtUrl('10d'), '/hub/club-arena/cards/4color/diamonds_10.webp');
  assert.equal(cardArtUrl('Ac', 'colorblind'), null);
  assert.equal(cardArtUrl('Zz'), null);

  const page = { examples: [{ cards: ['As', 'Kd'] }], cards: { hero: ['As'], board: ['2c'] }, question: { cards: ['Qh'] } };
  const activity = { cards: ['Kd'], scenario: { heroCards: ['9s'] }, options: [{ card: 'Jc' }, { cards: ['8h'] }] };
  assert.deepEqual(pageCardCodes(page, activity), ['As', 'Kd', '2c', 'Qh', '9s', 'Jc', '8h']);
  const voiceUrl = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/academy-voice/en/' + 'b'.repeat(64) + '.m4a';
  const plan = nextPagePrefetchPlan({ voiceUrl, page, activity });
  assert.deepEqual(plan[0], { url: voiceUrl, kind: 'audio' });
  assert.equal(plan.length, 8);
  assert.ok(plan.slice(1).every((item) => item.kind === 'image'));
  assert.deepEqual(nextPagePrefetchPlan({ page: { cards: ['As'] }, deckStyle: 'colorblind' }), []);
  assert.deepEqual(nextPagePrefetchPlan(), []);
});

function fakeEnv({ navigator = { onLine: true }, supportsLink = true } = {}) {
  const head = [];
  const fetched = [];
  let idle = null;
  const doc = {
    head: { appendChild: (node) => head.push(node) },
    createElement: () => ({
      relList: { supports: (rel) => supportsLink && rel === 'prefetch' },
      setAttribute(name, value) { this[name] = value; },
      remove() {},
    }),
  };
  return {
    head, fetched,
    runIdle: () => idle?.(),
    env: {
      navigator, document: doc, location: { origin: 'https://smarter.poker' },
      requestIdleCallback: (fn) => { idle = fn; return 1; },
      cancelIdleCallback: () => { idle = null; },
      fetch: (url, init) => { fetched.push({ url, init }); return Promise.resolve({ arrayBuffer: () => Promise.resolve() }); },
    },
  };
}

test('prefetch runs at idle, once per address, with CORS for the voice and never plays', () => {
  resetReaderPrefetch();
  const voice = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/academy-voice/en/' + 'c'.repeat(64) + '.m4a';
  const items = [{ url: voice, kind: 'audio' }, { url: '/cards/spades_a.png', kind: 'image' }];
  const first = fakeEnv();
  prefetchReaderUrls(items, first.env);
  assert.equal(first.head.length, 0, 'nothing before idle');
  first.runIdle();
  assert.deepEqual(first.head.map((link) => [link.rel, link.href, link.as, link.crossOrigin]), [
    ['prefetch', voice, 'audio', 'anonymous'], ['prefetch', '/cards/spades_a.png', 'image', undefined],
  ]);
  const again = fakeEnv();
  prefetchReaderUrls(items, again.env);
  again.runIdle();
  assert.equal(again.head.length, 0, 'each address once');

  // A page turn before idle cancels: never more than one page ahead.
  resetReaderPrefetch();
  const turned = fakeEnv();
  const cancel = prefetchReaderUrls(items, turned.env);
  cancel();
  turned.runIdle();
  assert.equal(turned.head.length, 0);

  // Without link prefetch (Safari) a low-priority fetch fills the cache instead.
  resetReaderPrefetch();
  const safari = fakeEnv({ supportsLink: false });
  prefetchReaderUrls(items, safari.env);
  safari.runIdle();
  assert.deepEqual(safari.fetched.map(({ url, init }) => [url, init.priority, init.mode]), [
    [voice, 'low', 'cors'], ['/cards/spades_a.png', 'low', 'same-origin'],
  ]);

  // Save-Data: nothing at all.
  resetReaderPrefetch();
  const saver = fakeEnv({ navigator: { onLine: true, connection: { saveData: true } } });
  prefetchReaderUrls(items, saver.env);
  saver.runIdle();
  assert.equal(saver.head.length + saver.fetched.length, 0);

  const source = read('src/lib/academy/readerPrefetch.mjs');
  assert.doesNotMatch(source, /new (?:window\.)?Audio\(|createElement\('audio'\)|\.play\(/, 'prefetch never plays');
});

test('the voice bar prefetches only the next page and the offline worker keeps its rules', () => {
  const bar = read('src/components/training/academy/LessonVoiceBar.jsx');
  assert.match(bar, /pageVoiceUrl\(manifest, lessonId, pageIndex \+ 1, lang\)/);
  assert.match(bar, /return \(\) => \{ live = false; cancel\(\); \};/);
  const canvas = (read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx'));
  assert.match(canvas, /nextPage=\{pages\[pageNumber\] \|\| null\}/);
  // Voice files are answered from the network online; only a saved chapter answers them offline.
  const config = read('next.config.js');
  assert.match(config, /academy-voice\\\/\(\?:en\|es\)\\\/\[0-9a-f\]\+\\\.m4a\$\/\.test\(url\.pathname\)\),\n\s+handler: 'NetworkOnly'/);
  const worker = read('src/lib/academy/offlineWorker.js');
  assert.match(worker, /isVoiceFile \? undefined : await/);
});

// ───────────────────────────────────────────── 4. text size

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
}

test('Text Size is saved as the reader fontSize and read back', (t) => {
  const win = new EventTarget();
  win.localStorage = new MemoryStorage();
  const before = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, writable: true, value: win });
  t.after(() => { if (before) Object.defineProperty(globalThis, 'window', before); else delete globalThis.window; });

  assert.deepEqual(headerSettings.ACADEMY_TEXT_SIZE_CHOICES, ['md', 'lg', 'xl']);
  assert.deepEqual(headerSettings.ACADEMY_FONT_SIZES, ['sm', 'md', 'lg', 'xl']);
  assert.equal(headerSettings.normalizeFontSize(' XL '), 'xl');
  assert.equal(headerSettings.normalizeFontSize('huge'), null);
  assert.equal(prefsModule.loadAcademyPrefs().fontSize, 'md');
  for (const size of ['lg', 'xl', 'md', 'sm']) {
    assert.equal(prefsModule.saveAcademyPrefs({ fontSize: size }).fontSize, size);
    assert.equal(prefsModule.loadAcademyPrefs().fontSize, size);
    assert.equal(JSON.parse(win.localStorage.getItem(prefsModule.ACADEMY_PREFS_KEY)).fontSize, size);
  }
  prefsModule.saveAcademyPrefs({ fontSize: 'xl' });
  assert.equal(prefsModule.saveAcademyPrefs({ fontSize: 'giant' }).fontSize, 'xl', 'an unknown size keeps the saved one');
  win.localStorage.setItem(prefsModule.ACADEMY_PREFS_KEY, JSON.stringify({ fontSize: 'giant' }));
  assert.equal(prefsModule.loadAcademyPrefs().fontSize, 'md');

  const sizes = ['sm', 'md', 'lg', 'xl'].map((size) => prefsModule.getLessonFontScale(size).body);
  assert.deepEqual([...sizes].sort((a, b) => a - b), sizes, 'each size is larger than the last');

  const copy = headerSettings.academyHeaderSettingsCopy('en');
  assert.equal(copy.textSize, 'Text Size');
  assert.deepEqual(copy.textSizes, { md: 'Standard', lg: 'Large', xl: 'Extra Large' });
  assert.equal(headerSettings.academyHeaderSettingsCopy('es').textSizes.xl, 'Extra Large');
});

function compile(rel, deps) {
  const abs = path.join(ROOT, rel);
  const { outputText } = ts.transpileModule(read(rel), {
    fileName: abs,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (specifier in deps) return deps[specifier];
    if (specifier === 'react' || specifier === 'react/jsx-runtime') return require(specifier);
    throw new Error(`${rel}: unexpected import ${specifier}`);
  };
  new Function('require', 'module', 'exports', outputText)(localRequire, mod, mod.exports);
  return mod.exports;
}

test('the header settings show Text Size with Standard, Large and Extra Large', async () => {
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const { AcademyHeaderSettingsPanel } = compile('src/components/training/academy/AcademyHeaderSettings.jsx', {
    'next/router': { useRouter: () => null },
    '../../../lib/academy/academyPrefs': prefsModule,
    '../../../lib/academy/useCourseLanguage': { useCourseLanguage: () => ['en', () => {}] },
    '../../../lib/academy/studyNotesSync': { syncAcademyExtendedState: () => Promise.resolve() },
    '../../../lib/authUtils': { authedFetch: () => Promise.reject(new Error('offline')), getAccessToken: () => null },
    '../../../lib/academy/academyHeaderSettings.mjs': headerSettings,
  });
  const chosen = [];
  let renderer;
  await act(async () => {
    renderer = create(React.createElement(AcademyHeaderSettingsPanel, { textSize: 'lg', onTextSizeChange: (value) => chosen.push(value) }));
  });
  const group = renderer.root.find((node) => node.props?.['data-academy-setting'] === 'sp-academy-text-size');
  const buttons = group.findAll((node) => node.type === 'button');
  assert.deepEqual(buttons.map((node) => node.props.children), ['Standard', 'Large', 'Extra Large']);
  assert.deepEqual(buttons.map((node) => node.props['aria-pressed']), [false, true, false]);
  assert.ok(buttons.every((node) => node.props.style.minHeight >= 44), '44px touch targets');
  await act(async () => { buttons[2].props.onClick(); });
  await act(async () => { buttons[1].props.onClick(); });
  assert.deepEqual(chosen, ['xl'], 'choosing the current size does nothing');
});

test('the reader applies the saved size through its CSS variable', () => {
  const canvas = (read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx'));
  assert.match(canvas, /data-text-size=\{prefs\.fontSize\}/);
  assert.match(canvas, /'--lesson-body-size': \(fontScale\.body \+ 1 \+ fontBump\) \/ 16 \+ 'rem'/);
  assert.match(canvas, /\{ id: 'xl', label: 'A\+\+', ariaLabel: 'Extra Large Lesson Text Size' \}/);
  const settings = read('src/components/training/academy/AcademyHeaderSettings.jsx');
  assert.match(settings, /updatePrefs\(\{ fontSize: next \}\)/);
  assert.match(settings, /syncAcademyExtendedState\(\{ prefs: nextPrefs \}/);
});

// ───────────────────────────────────────────── 5. activity card names

test('activity cards say where they sit', () => {
  const card = read('src/components/training/academy/AcademyLessonCard.jsx');
  // 2026-12-11: the shared builder appends the context as a natural phrase.
  assert.match(card, /cardAccessibleLabel\(value, suit, \{ lang: cardLang, highlighted, context \}\)/);
  const names = read('src/components/training/academy/cardAccessibleName.mjs');
  assert.match(names, /if \(where\) parts\.push\(lang === 'es' \? where : where\.toLowerCase\(\)\);/);
  const activity = read('src/components/training/academy/AcademyPageActivity.jsx');
  assert.match(activity, /context=\{copy\.title\} \{\.\.\.deckPrefs\} \/>\)\}/);
  for (const where of ['words.hero', 'words.board', 'words.villain']) assert.ok(activity.includes('context={' + where + '}'), where);
  // Every AcademyLessonCard drawn by the activity carries a context, so none repeats the teaching figure's name.
  const cards = activity.match(/<AcademyLessonCard [^>]*\/>/g) || [];
  assert.ok(cards.length >= 2);
  for (const tag of cards) {
    assert.ok(/context=/.test(tag) || /aria-hidden="true" className=\{styles\.activityCardFace\}/.test(activity), tag);
  }
});
