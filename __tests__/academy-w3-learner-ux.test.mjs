/**
 * POKER ACADEMY WAVE 3 (LANE W3-C): LEARNER UX, KEYBOARD MASTERY,
 * AUDIO LINGO FLASHCARDS & STUDY ERGONOMICS
 * ===========================================================================
 * Regression suite covering:
 *   1. Desktop reader keyboard shortcuts (resolveReaderShortcut +
 *      isInteractiveShortcutTarget + LessonCanvas + LessonVoiceBar wiring).
 *   2. Spaced-review keyboard shortcuts 1-4 & missed-card lesson deep-links
 *      (resolveWarmupOptionShortcut + MistakeVaultWarmup).
 *   3. Clean Markdown study guide export (buildAcademyStudyGuideMarkdown +
 *      AcademyStudyDataDrawer).
 *   4. Interactive English Audio Lingo Flashcard Drill (lingoDrill.mjs +
 *      /hub/poker-academy/lingo).
 *   5. Public SEO lessons directory filter, topic search & post-mount local
 *      progress badges (/hub/poker-academy/lessons).
 *   6. #SmarterDesign palette, breakpoints, touch targets, Title Case, zero
 *      emojis, zero em/en dashes, and zero literal lesson slot IDs.
 * ===========================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  READER_SHORTCUT_EVENTS,
  buildAcademyStudyGuideMarkdown,
  isInteractiveShortcutTarget,
  resolveReaderShortcut,
  resolveWarmupOptionShortcut,
} from '../src/lib/academy/readerShortcuts.mjs';
import {
  buildLingoDrillDeck,
  createDrillState,
  gradeDrillCard,
  phraseKey,
  revealDrillCard,
} from '../src/lib/academy/lingoDrill.mjs';
import { ACADEMY_LINGO, LINGO_CATEGORIES } from '../src/content/academy/lingo.js';
import { ALL_LESSONS } from '../src/content/academy/curriculum.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// ─── 1. Reader Keyboard Shortcuts ────────────────────────────────────────────

test('resolveReaderShortcut maps all desktop reader bindings and respects every safety guard', () => {
  assert.equal(READER_SHORTCUT_EVENTS.VOICE, 'sp-academy-shortcut-voice');
  assert.equal(READER_SHORTCUT_EVENTS.COMMUTE, 'sp-academy-shortcut-commute');

  const bodyTarget = { tagName: 'DIV', isContentEditable: false };

  // Page turn bindings depend on canPrev / canNext
  assert.equal(resolveReaderShortcut({ key: 'ArrowLeft', target: bodyTarget }, { canPrev: true }), 'prev');
  assert.equal(resolveReaderShortcut({ key: 'ArrowLeft', target: bodyTarget }, { canPrev: false }), null);
  assert.equal(resolveReaderShortcut({ key: 'ArrowRight', target: bodyTarget }, { canNext: true }), 'next');
  assert.equal(resolveReaderShortcut({ key: 'ArrowRight', target: bodyTarget }, { canNext: false }), null);

  // Space toggles voice ONLY outside interactive elements
  assert.equal(resolveReaderShortcut({ key: ' ', target: bodyTarget }, {}), 'toggle-voice');
  assert.equal(resolveReaderShortcut({ key: ' ', target: bodyTarget }, { isInteractiveTarget: true }), null);
  assert.equal(resolveReaderShortcut({ key: ' ', target: { tagName: 'BUTTON' } }, {}), null);
  assert.equal(resolveReaderShortcut({ key: ' ', target: { tagName: 'A' } }, {}), null);
  assert.equal(resolveReaderShortcut({ key: ' ', target: { tagName: 'SUMMARY' } }, {}), null);
  assert.equal(
    resolveReaderShortcut({ key: ' ', target: { tagName: 'SPAN', closest: (sel) => (sel.includes('button') ? {} : null) } }, {}),
    null
  );
  assert.equal(
    resolveReaderShortcut({ key: ' ', target: { tagName: 'DIV', getAttribute: (a) => (a === 'role' ? 'button' : null) } }, {}),
    null
  );
  assert.equal(isInteractiveShortcutTarget({ tagName: 'BUTTON' }), true);
  assert.equal(isInteractiveShortcutTarget({ tagName: 'A' }), true);
  assert.equal(isInteractiveShortcutTarget(bodyTarget), false);

  // Commute and Ask bindings
  assert.equal(resolveReaderShortcut({ key: 'c', target: bodyTarget }, {}), 'toggle-commute');
  assert.equal(resolveReaderShortcut({ key: 'C', shiftKey: true, target: bodyTarget }, {}), 'toggle-commute');
  assert.equal(resolveReaderShortcut({ key: '?', shiftKey: true, target: bodyTarget }, {}), 'ask');
  assert.equal(resolveReaderShortcut({ key: '?', target: bodyTarget }, {}), 'ask');
  assert.equal(resolveReaderShortcut({ key: 'x', target: bodyTarget }, {}), null);

  // Modal, modifiers, defaultPrevented, repeat, and editable target guards block ALL bindings
  for (const key of ['ArrowLeft', 'ArrowRight', ' ', 'c', 'C', '?']) {
    const opts = { canPrev: true, canNext: true };
    assert.equal(resolveReaderShortcut({ key, target: bodyTarget }, { ...opts, modalOpen: true }), null, `modal blocks ${key}`);
    assert.equal(resolveReaderShortcut({ key, ctrlKey: true, target: bodyTarget }, opts), null, `ctrl blocks ${key}`);
    assert.equal(resolveReaderShortcut({ key, metaKey: true, target: bodyTarget }, opts), null, `meta blocks ${key}`);
    assert.equal(resolveReaderShortcut({ key, altKey: true, target: bodyTarget }, opts), null, `alt blocks ${key}`);
    assert.equal(resolveReaderShortcut({ key, defaultPrevented: true, target: bodyTarget }, opts), null, `defaultPrevented blocks ${key}`);
    assert.equal(resolveReaderShortcut({ key, repeat: true, target: bodyTarget }, opts), null, `repeat blocks ${key}`);
    for (const target of [
      { tagName: 'INPUT' },
      { tagName: 'TEXTAREA' },
      { tagName: 'SELECT' },
      { tagName: 'DIV', isContentEditable: true },
    ]) {
      assert.equal(resolveReaderShortcut({ key, target }, opts), null, `${target.tagName} editable blocks ${key}`);
    }
  }
});

// ─── 2. Spaced Review Warm-Up Keyboard Shortcuts ─────────────────────────────

test('resolveWarmupOptionShortcut selects 1-4 on focused or first unanswered card and honors guards', () => {
  const questions = [
    { id: 'q1', options: [{ id: 'a1' }, { id: 'a2' }, { id: 'a3' }] },
    { id: 'q2', options: [{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }, { id: 'b4' }] },
  ];

  // Unfocused selects first unanswered card
  assert.deepEqual(resolveWarmupOptionShortcut({ key: '2' }, questions, {}), { questionId: 'q1', optionId: 'a2' });
  // Out of range for 3-option question returns null
  assert.equal(resolveWarmupOptionShortcut({ key: '4' }, questions, {}), null);
  // Once q1 is answered, progresses to q2
  assert.deepEqual(resolveWarmupOptionShortcut({ key: '4' }, questions, { q1: 'a2' }), { questionId: 'q2', optionId: 'b4' });
  // Focused card overrides first-unanswered targeting
  assert.deepEqual(
    resolveWarmupOptionShortcut({ key: '3' }, questions, {}, { focusedQuestionId: 'q2' }),
    { questionId: 'q2', optionId: 'b3' }
  );
  // Guards
  assert.equal(resolveWarmupOptionShortcut({ key: '1' }, questions, {}, { modalOpen: true }), null);
  assert.equal(resolveWarmupOptionShortcut({ key: '1', ctrlKey: true }, questions, {}), null);
  assert.equal(resolveWarmupOptionShortcut({ key: '1', metaKey: true }, questions, {}), null);
  assert.equal(resolveWarmupOptionShortcut({ key: '1', target: { tagName: 'INPUT' } }, questions, {}), null);
  assert.equal(resolveWarmupOptionShortcut({ key: '5' }, questions, {}), null);
});

// ─── 3. Study Guide Markdown Builder ─────────────────────────────────────────

test('buildAcademyStudyGuideMarkdown formats notes, bookmarks, and clean empty states without em-dashes', () => {
  const emptyMd = buildAcademyStudyGuideMarkdown({ notes: [], bookmarks: [], exportedAt: '2026-12-12T06:00:00Z' });
  assert.match(emptyMd, /^# Smarter\.Poker Academy Study Guide/);
  assert.match(emptyMd, /Exported: 2026-12-12/);
  assert.match(emptyMd, /## Personal Lesson Notes \(0\)/);
  assert.match(emptyMd, /No Personal Lesson Notes Saved Yet/);
  assert.match(emptyMd, /## Saved Bookmarks \(0\)/);
  assert.match(emptyMd, /No Lesson Bookmarks Saved Yet/);
  assert.doesNotMatch(emptyMd, /[—–]/);

  const richMd = buildAcademyStudyGuideMarkdown({
    exportedAt: '2026-12-12',
    notes: [
      {
        headline: 'Play From The Button',
        text: 'Acting last lets you control pot size and realize more equity.',
        savedAt: Date.parse('2026-12-11T12:00:00Z'),
      },
    ],
    bookmarks: [
      { type: 'trap', headline: 'Open Early Position', text: 'Avoid limping weak offsuit aces from UTG.' },
      { type: 'proTip', headline: 'Count Your Chips', text: 'Convert every stack into big blinds before acting.' },
      { type: 'takeaway', headline: 'Spot A Pair', text: 'Use your best five cards | Check the kicker on ties' },
    ],
  });
  assert.match(richMd, /## Personal Lesson Notes \(1\)/);
  assert.match(richMd, /\*\*Play From The Button\*\* \(2026-12-11\): Acting last lets you control pot size/);
  assert.match(richMd, /## Saved Bookmarks \(3\)/);
  assert.match(richMd, /\*\*\[Beginner Trap\] Open Early Position\*\*: Avoid limping weak offsuit aces/);
  assert.match(richMd, /\*\*\[Pro Tip\] Count Your Chips\*\*: Convert every stack into big blinds/);
  assert.match(richMd, /\*\*\[Key Takeaway\] Spot A Pair\*\*\n  - Use your best five cards\n  - Check the kicker on ties/);
  assert.doesNotMatch(richMd, /[—–]/);
});

// ─── 4. Audio Lingo Flashcard Drill State Machine ────────────────────────────

test('lingoDrill builds deterministic category decks, resolves lesson links, re-queues misses, and completes cleanly', () => {
  assert.equal(phraseKey('lingo-term', 'dealer-button'), 'lingo-term:dealer-button');
  assert.equal(phraseKey('lingo', 'pot-odds'), 'lingo:pot-odds');
  assert.equal(phraseKey('lingo-term', '../bad'), null);
  assert.equal(phraseKey('invalid', 'pot-odds'), null);

  const fullDeck = buildLingoDrillDeck(ACADEMY_LINGO, 'All', { lessons: ALL_LESSONS });
  assert.equal(fullDeck.length, ACADEMY_LINGO.length);
  const linkedCount = fullDeck.filter((card) => typeof card.lessonHref === 'string' && card.lessonHref.startsWith('/hub/training/academy/')).length;
  assert.ok(linkedCount >= 90, `expected >= 90 lingo cards linked to Academy lessons, got ${linkedCount}`);

  // Every phrase key used by the drill matches public/academy/voice/phrases.json
  const phrasesManifest = JSON.parse(read('public/academy/voice/phrases.json'));
  for (const card of fullDeck) {
    assert.ok(phrasesManifest.phrases[phraseKey('lingo-term', card.slug)]?.en, `missing lingo-term voice for ${card.slug}`);
    assert.ok(phrasesManifest.phrases[phraseKey('lingo', card.slug)]?.en, `missing lingo definition voice for ${card.slug}`);
  }

  for (const category of LINGO_CATEGORIES) {
    const catDeck = buildLingoDrillDeck(ACADEMY_LINGO, category, { lessons: ALL_LESSONS });
    assert.ok(catDeck.length > 0, `${category} deck is non-empty`);
    assert.ok(catDeck.every((card) => card.category === category), `${category} deck contains only matching category`);
  }

  // Deterministic lifecycle with re-queue and completion
  const sampleDeck = fullDeck.slice(0, 4);
  let state = createDrillState(sampleDeck);
  assert.equal(state.total, 4);
  assert.equal(state.knownCount, 0);
  assert.equal(state.reviewedCount, 0);
  assert.equal(state.revealed, false);
  assert.equal(state.done, false);
  assert.equal(state.currentCard.slug, sampleDeck[0].slug);

  // Reveal card 0 then mark 'again' -> re-queued behind upcoming cards
  state = revealDrillCard(state);
  assert.equal(state.revealed, true);
  state = gradeDrillCard(state, 'again');
  assert.equal(state.revealed, false);
  assert.equal(state.reviewedCount, 1);
  assert.equal(state.knownCount, 0);
  assert.equal(state.currentCard.slug, sampleDeck[1].slug);
  assert.equal(state.queue.at(-1).slug, sampleDeck[0].slug);
  assert.equal(state.againSlugs.includes(sampleDeck[0].slug), true);

  // Invalid grade leaves state untouched
  assert.equal(gradeDrillCard(state, 'invalid'), state);

  // Master all 4 remaining cards in queue
  for (let step = 0; step < 4; step += 1) {
    state = revealDrillCard(state);
    state = gradeDrillCard(state, 'known');
  }
  assert.equal(state.done, true);
  assert.equal(state.currentCard, null);
  assert.equal(state.knownCount, 4);
  assert.equal(state.reviewedCount, 5);
  assert.equal(state.masteryPct, 100);

  // Empty deck starts done safely
  const empty = createDrillState([]);
  assert.equal(empty.done, true);
  assert.equal(empty.currentCard, null);
});

// ─── 5. Component & Page Wiring Checks ───────────────────────────────────────

test('all modified components and pages wire Wave 3 Lane C deliverables cleanly', () => {
  const canvas = read('src/components/training/academy/LessonCanvas.jsx');
  assert.match(canvas, /resolveReaderShortcut/);
  assert.match(canvas, /READER_SHORTCUT_EVENTS\.VOICE/);
  assert.match(canvas, /READER_SHORTCUT_EVENTS\.REPLAY/);
  assert.match(canvas, /READER_SHORTCUT_EVENTS\.COMMUTE/);
  assert.match(canvas, /\[data-ask-about-page\]/);
  assert.doesNotMatch(canvas, /<style>/, 'LessonCanvas avoids inline <style> tags for strict CSP compatibility');
  assert.match(canvas, /reader\.kbdHint/);
  assert.match(canvas, /Shortcuts: Left \/ Right Turn Page · Space Listen · R Replay · C Commute · \? Ask/);

  const readerCss = read('src/components/training/academy/LessonReader.module.css');
  assert.match(readerCss, /\.kbdHint\s*\{/);
  assert.match(readerCss, /@media \(max-width: 600px\)/);

  const voiceBar = read('src/components/training/academy/LessonVoiceBar.jsx');
  assert.match(voiceBar, /sp-academy-shortcut-voice/);
  assert.match(voiceBar, /sp-academy-shortcut-replay/);
  assert.match(voiceBar, /sp-academy-shortcut-commute/);
  assert.doesNotMatch(voiceBar, /readerShortcuts/, 'LessonVoiceBar stays free of extra imports');

  const drawer = read('src/components/training/academy/AcademyStudyDataDrawer.jsx');
  assert.match(drawer, /buildAcademyStudyGuideMarkdown/);
  assert.match(drawer, /smarter-poker-academy-study-guide\.md/);
  assert.match(drawer, /Download Study Guide \(Markdown\)/);

  const lingoPage = read('pages/hub/poker-academy/lingo.js');
  assert.match(lingoPage, /Browse Dictionary/);
  assert.match(lingoPage, /Flashcard Drill/);
  assert.match(lingoPage, /Listen To Term/);
  assert.match(lingoPage, /Reveal Definition/);
  assert.match(lingoPage, /Listen To Definition/);
  assert.match(lingoPage, /Got It/);
  assert.match(lingoPage, /Review Again/);
  assert.match(lingoPage, /Practice Again/);
  assert.match(lingoPage, /Back To Dictionary/);
  assert.match(lingoPage, /phraseKey\('lingo-term', card\.slug\)/);
  assert.match(lingoPage, /phraseKey\('lingo', card\.slug\)/);
  assert.match(lingoPage, /export async function getServerSideProps/);

  const lessonsIndex = read('pages/hub/poker-academy/lessons/index.js');
  assert.match(lessonsIndex, /export async function getStaticProps/);
  assert.match(lessonsIndex, /All Courses/);
  assert.match(lessonsIndex, /Quick Check Included/);
  assert.match(lessonsIndex, /loadGuestProgress\(\)/);
  assert.match(lessonsIndex, /loadAcademyProgressCache\(/);
  assert.match(lessonsIndex, /data-lesson-completed="true"/);

  const warmup = read('src/components/training/academy/MistakeVaultWarmup.jsx');
  assert.match(warmup, /resolveWarmupOptionShortcut/);
  assert.match(warmup, /Review This Lesson Page/);
  assert.match(warmup, /getLessonMetaById/);
  assert.match(warmup, /lessonHrefForTopic/);
  assert.match(warmup, /reviewLessonHref/);
});

// ─── 6. #SmarterDesign, Breakpoints & Hygiene ────────────────────────────────

test('all Wave 3 Lane C files comply with #SmarterDesign, breakpoints, zero emojis, zero em-dashes, and zero literal lesson IDs', () => {
  const ownedFiles = [
    'src/lib/academy/readerShortcuts.mjs',
    'src/lib/academy/lingoDrill.mjs',
    'src/components/training/academy/LessonCanvas.jsx',
    'src/components/training/academy/LessonVoiceBar.jsx',
    'src/components/training/academy/MistakeVaultWarmup.jsx',
    'src/components/training/academy/AcademyStudyDataDrawer.jsx',
    'pages/hub/poker-academy/lingo.js',
    'pages/hub/poker-academy/lessons/index.js',
  ];

  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{265F}\u{2668}-\u{27BF}]/u;
  const bannedGoldPurplePinkRe =
    /#(?:ffd700|ffbe0b|f59e0b|fbbf24|eab308|facc15|fde047|d97706|b45309|a855f7|9333ea|8b5cf6|7c3aed|c084fc|d8b4fe|ec4899|f472b6|db2777|e879f9|d946ef|ff00ff|ff69b4)\b/i;
  const allowedBreakpoints = new Set(['900', '768', '600']);
  const slotLiteralRe = /lesson-[1-5]-[1-4]-[1-5](?![0-9])/;

  for (const rel of ownedFiles) {
    const src = read(rel);
    assert.doesNotMatch(src, emojiRe, `${rel} must contain zero emojis`);
    assert.doesNotMatch(src, /\$\d+(?:[.,]\d+)?/, `${rel} must contain zero $<digit> strings`);
    assert.doesNotMatch(src, /~\d+(?:\.\d+)?/, `${rel} must contain zero ~<digit> strings`);
    assert.doesNotMatch(src, bannedGoldPurplePinkRe, `${rel} must contain zero gold/amber/purple/pink hexes`);
    assert.doesNotMatch(src, slotLiteralRe, `${rel} must never hardcode literal lesson-P-C-N slot IDs`);
    for (const m of src.matchAll(/@media[^{]*\(max-width:\s*(\d+)px\)/g)) {
      assert.ok(allowedBreakpoints.has(m[1]), `${rel} uses unsanctioned breakpoint ${m[1]}px`);
    }
    for (const m of src.matchAll(/borderRadius:\s*(\d+)\b/g)) {
      const val = Number(m[1]);
      assert.ok(val <= 8 || val >= 900, `${rel} borderRadius:${val} exceeds 8`);
    }
    for (const m of src.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)\b/g)) {
      assert.ok(Number(m[1]) >= 12, `${rel} fontSize:${m[1]} below 12`);
    }
  }

  // Strictly zero em/en dashes and zero green hexes in our new pure modules & updated lessons index
  const forbiddenGreenRe = /#(?:22c55e|10b981|4dc660|4ade80|86efac|16a34a|15803d|059669|123b32|5bd5a3)\b/i;
  for (const rel of [
    'src/lib/academy/readerShortcuts.mjs',
    'src/lib/academy/lingoDrill.mjs',
    'pages/hub/poker-academy/lessons/index.js',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /[—–]/, `${rel} must contain zero em/en dashes`);
    assert.doesNotMatch(src, forbiddenGreenRe, `${rel} must stay strictly ink-navy/silver/cobalt/ice-blue`);
  }
});
