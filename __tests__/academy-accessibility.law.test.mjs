// LAW: Poker Academy learner surfaces are accessible (2026-12-09).
//
// What this pins, and why each one broke before:
// 1. Every playing card says its rank and suit in words ("queen of spades").
//    The exam board drew TableCard directly, so a screen reader heard "Qs";
//    inline card pills put aria-label on a plain span (ignored without a role)
//    and said "10 of Hearts"; the hand diagram announced nothing at all.
//    Every card surface now builds its name with cardAccessibleName.mjs.
// 2. Answer options are real buttons with aria-pressed, a shape marker that
//    fills when chosen (never colour alone), and a polite live verdict.
// 3. Dialog titles are headings, pager buttons say what they turn.
// 4. Text meets WCAG AA on the Academy surfaces it actually sits on. The
//    table below is computed from the real colour values, and every value is
//    checked to still appear in the file it came from.
// 5. Buttons are at least 44px tall and smooth scrolling honours reduced motion.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  cardAccessibleName,
  cardsAccessibleName,
  handDiagramAccessibleName,
} from '../src/components/training/academy/cardAccessibleName.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = rel => readFileSync(join(ROOT, rel), 'utf8');
const A = 'src/components/training/academy/';

// ---------------------------------------------------------------- 1. cards

test('the card name builder spells rank and suit in words for every card form', () => {
  assert.equal(cardAccessibleName('Qs'), 'queen of spades');
  assert.equal(cardAccessibleName('Ah'), 'ace of hearts');
  assert.equal(cardAccessibleName('Td'), 'ten of diamonds');
  assert.equal(cardAccessibleName('10c'), 'ten of clubs');
  assert.equal(cardAccessibleName('9s'), 'nine of spades');
  assert.equal(cardAccessibleName('2h'), 'two of hearts');
  assert.equal(cardAccessibleName('K♦'), 'king of diamonds');
  assert.equal(cardAccessibleName('J', 'c'), 'jack of clubs');
  assert.equal(cardAccessibleName({ rank: '7', suit: 'h' }), 'seven of hearts');
  assert.equal(cardsAccessibleName(['As', 'Kh']), 'ace of spades and king of hearts');
  assert.equal(cardsAccessibleName(['As', 'Kh', '2c']), 'ace of spades, king of hearts and two of clubs');
  for (const rank of 'AKQJT98765432') {
    for (const suit of 'shdc') {
      const name = cardAccessibleName(rank + suit);
      assert.match(name, /^[a-z]+ of (spades|hearts|diamonds|clubs)$/, `${rank}${suit} -> ${name}`);
    }
  }
});

test('a hand diagram is announced with every card in words, never as codes', () => {
  const name = handDiagramAccessibleName({
    hero: ['Ah', 'Kd'], board: ['Ac', '8d', '8s', '4c', '2h'], heroPosition: 'BTN',
    opponents: ['BB'], opponentCards: ['As', 'Js'], pot: 12,
  });
  assert.match(name, /You are on the button holding ace of hearts and king of diamonds/);
  assert.match(name, /River: ace of clubs, eight of diamonds, eight of spades, four of clubs and two of hearts/);
  assert.match(name, /Opponent shows ace of spades and jack of spades/);
  assert.match(name, /Pot 12 chips/);
  assert.doesNotMatch(name, /\b(?:[AKQJT2-9][shdc])\b/, 'no bare card codes');
});

test('card labels read as one natural phrase, in order, and the copy policy leaves them alone', async () => {
  const { cardAccessibleLabel } = await import('../src/components/training/academy/cardAccessibleName.mjs');
  assert.equal(cardAccessibleLabel('Qd', undefined, { context: 'Your Hand' }), 'queen of diamonds, your hand');
  assert.equal(cardAccessibleLabel('Q', 'd', { highlighted: true, context: 'Board' }), 'queen of diamonds, highlighted, board');
  assert.equal(cardAccessibleLabel('Ah'), 'ace of hearts');
  assert.equal(cardAccessibleLabel('Ah', undefined, { lang: 'es', context: 'Tu Mano' }), 'as de corazones, Tu Mano');
  const policy = read('src/components/ui/WorldCopyPolicy.jsx');
  assert.match(policy, /if \(naturalLabel && name === 'aria-label'\) continue;/);
  const activity = read(A + 'AcademyPageActivity.jsx');
  assert.match(activity, /data-natural-label=\{option\.card \? '' : undefined\}/);
});

test('every Academy surface that draws a card names it with the shared builder', () => {
  const lessonCard = read(A + 'AcademyLessonCard.jsx');
  assert.match(lessonCard, /role="img"/);
  // 2026-12-11: the label is one natural phrase built by the shared builder
  // ("queen of diamonds, your hand"), kept out of the World copy policy's
  // title case by data-natural-label.
  assert.match(lessonCard, /aria-label=\{cardAccessibleLabel\(value, suit, \{ lang: cardLang, highlighted, context \}\)\} data-natural-label=""/);
  assert.match(lessonCard, /<span aria-hidden="true" style=\{\{ display: 'contents' \}\}>\s*<TableCard/);

  const exam = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(exam, /role="img" aria-label=\{cardAccessibleName\(card\)\}[\s\S]{0,160}<span aria-hidden="true"[\s\S]{0,80}<TableCard card=\{card\}/);

  const diagram = read(A + 'AcademyHandDiagram.jsx');
  assert.match(diagram, /handDiagramAccessibleName\(/);
  assert.match(diagram, /<div role="img" aria-label=\{label\}[\s\S]{0,120}<div aria-hidden="true">/);

  const canvas = read(A + 'LessonCanvas.jsx');
  assert.match(canvas, /role="img"\s+aria-label=\{cardAccessibleName\(rank, suit\)\}\s+data-natural-label=""/);

  for (const file of ['CheatSheetDrawer.jsx', 'CheatSheetEquityTab.jsx']) {
    assert.match(read(A + file), /role="img"\s+aria-label=\{cardAccessibleName\(tok\)\}/, file);
  }
  assert.match(read(A + 'AcademyFirstHand.jsx'), /alt=\{cardAccessibleName\(rank, suit, lang\)\}/);
  const home = read('pages/hub/training/academy/index.js');
  for (const match of home.matchAll(/<img src="\/cards\/[^"]+"([^>]*)>/g)) {
    assert.match(match[1], /alt=\{cardAccessibleName\(/, 'home sample cards are named');
  }
});

function academySourceFiles() {
  const out = [];
  const walk = dir => {
    for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) { if (entry.name !== 'labs') walk(rel); continue; }
      if (/\.(jsx?|mjs)$/.test(entry.name)) out.push(rel);
    }
  };
  walk('src/components/training/academy');
  walk('pages/hub/training/academy');
  return out.filter(rel => !rel.endsWith('/felt-lab.js'));
}

test('no Academy file draws TableCard or a card image without the shared name builder', () => {
  for (const rel of academySourceFiles()) {
    const src = read(rel);
    if (/<TableCard\b/.test(src) || /<img[^>]+(?:resolveArenaCardUrl|\/cards\/(?:hearts|spades|diamonds|clubs)_)/.test(src)) {
      assert.match(src, /cardAccessibleName/, `${rel} renders a card without cardAccessibleName`);
    }
    if (rel.endsWith('cardAccessibleName.mjs')) continue;
    // A private rank-to-word map is how the "10 of Hearts" drift started.
    assert.doesNotMatch(src, /\{\s*A:\s*'ace',\s*K:\s*'king'/i, `${rel} keeps its own rank word map`);
  }
});

// -------------------------------------------------------------- 2. options

test('answer options are buttons with aria-pressed and a shape marker, and verdicts are announced', () => {
  const canvas = read(A + 'LessonCanvas.jsx');
  assert.match(canvas, /<div className=\{reader\.answers\} role="group"[\s\S]{0,200}<button[^>]*?type="button"[\s\S]{0,120}aria-pressed=\{index === choice\}/);
  // Interface words come from es/readerUi.mjs (English values pinned in
  // academy-spanish-course.test.mjs): 'Correct' / 'Not This One'.
  assert.match(canvas, /\{index === answer \? ui\.correct : ui\.notThisOne\}/, 'the chosen option names its outcome in words');
  assert.match(canvas, /choice !== null && <p role="status" aria-live="polite"/);
  const readerCss = read(A + 'LessonReader.module.css');
  assert.match(readerCss, /\.answers button::before \{[^}]*border-radius: 50%/, 'radio-style marker on every option');
  assert.match(readerCss, /\.answers button\[aria-pressed="true"\]::before \{[^}]*radial-gradient/, 'the marker fills when chosen');
  assert.match(readerCss, /\.answers button:focus-visible, \.turns button:focus-visible \{ outline: 3px solid/);

  const exam = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(exam, /className=\{styles\.examAnswer\} aria-pressed=\{answers\[activeQuestion\.id\] === opt\.id\}/);
  assert.match(exam, /className="sd-panel" aria-live="polite" data-graded-summary=""/);
  assert.match(exam, /\{r\.isCorrect \? '\(Correct\)' : '\(Missed\)'\}/, 'review verdict is words, not only an icon colour');

  const practice = read(A + 'AcademyBeginnerPractice.jsx');
  assert.match(practice, /aria-pressed=\{isSelected\}[\s\S]{0,700}<AcademyChoiceMark selected=\{isSelected\} \/>/);
  assert.match(practice, /role="status" aria-live="polite"[\s\S]{0,300}\{correct \? ui\.correctLead : ui\.notQuite\}/);

  const vault = read(A + 'MistakeVaultWarmup.jsx');
  assert.match(vault, /aria-pressed=\{selected\}[\s\S]{0,1400}<AcademyChoiceMark selected=\{selected\} \/>/);
  assert.match(vault, /role="status" aria-live="polite"[^>]*>\s*\{t\('Warm-Up Complete:'\)\}/);
  assert.match(vault, /\{r\.isCorrect \? t\('Correct: '\) : t\('Missed: '\)\}/);

  const placement = read(A + 'PlacementQuizModal.jsx');
  assert.match(placement, /aria-pressed=\{selected\}[\s\S]{0,1400}<AcademyChoiceMark selected=\{selected\} \/>/);
  assert.match(placement, /role="group" aria-label=\{t\('Choose One Answer'\)\}/);

  const mark = read(A + 'AcademyChoiceMark.jsx');
  assert.match(mark, /aria-hidden="true"/);
  assert.match(mark, /selected \? 'radial-gradient/);
});

// ---------------------------------------------- 3. headings, pagers, dialogs

test('pager buttons say what they turn and dialogs keep their title, Escape and focus return', () => {
  const canvas = read(A + 'LessonCanvas.jsx');
  // Pager names come from es/readerUi.mjs; their English values ('Lesson pages',
  // 'Previous Page', 'Previous Lesson', 'Next, Finish This Lesson', 'Next Page',
  // 'Previous Question', 'Next Question') are pinned in academy-spanish-course.test.mjs.
  assert.match(canvas, /<nav aria-label=\{ui\.lessonPages\}/);
  assert.match(canvas, /aria-label=\{pageNumber > 1 \? ui\.previousPage : ui\.previousLesson\}/);
  // On the last page the button names what the press does, after "Next", so
  // its accessible name still contains the visible label.
  assert.match(canvas, /aria-label=\{isLast \? \(completionAction\?\.label \? `\$\{ui\.next\}, \$\{completionAction\.label\}` : ui\.nextFinish\) : ui\.nextPage\}/);
  assert.match(canvas, /\{isLast && completionAction\?\.label \? completionAction\.label : ui\.next\}/);
  const exam = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(exam, /aria-label=\{focusIdx === 0 \? ui\.previousPage : ui\.previousQuestion\}/);
  assert.match(exam, /aria-label=\{focusIdx \+ 1 < questions\.length \? ui\.nextQuestion/);

  const cheat = read(A + 'CheatSheetDrawer.jsx');
  assert.match(cheat, /<h2 id="cheat-sheet-drawer-title"/, 'the drawer title is a heading');
  for (const [file, title] of [['CheatSheetDrawer.jsx', 'cheat-sheet-drawer-title'], ['PlacementQuizModal.jsx', 'placement-quiz-modal-title']]) {
    const src = read(A + file);
    assert.match(src, /role="dialog"\s+aria-modal="true"/, file);
    assert.match(src, new RegExp(`aria-labelledby="${title}"`), file);
    assert.match(src, /e\.key === 'Escape'/, `${file} closes on Escape`);
    assert.match(src, /e\.key === 'Tab' && dialogRef\.current/, `${file} traps Tab`);
    assert.match(src, /document\.activeElement/, `${file} remembers the opener`);
    assert.match(src, /prev\.focus\(\)/, `${file} restores focus`);
  }
  // The course menu is a native modal dialog: showModal traps focus and
  // Escape closes it; onClose hands focus back to the menu button.
  const menu = read(A + 'AcademyReaderHeader.jsx');
  assert.match(menu, /dialog\.current\.showModal\(\)/);
  assert.match(menu, /onClose=\{\(\) => \{ setOpen\(false\); trigger\.current\?\.focus/);
  assert.match(menu, /aria-labelledby="academy-reader-menu-title"/);
});

// ------------------------------------------------------------ 4. contrast

function rgba(value) {
  const v = value.trim().toLowerCase();
  let m = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (m) {
    const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(1);
  }
  m = v.match(/^rgba?\(([^)]+)\)$/);
  if (m) { const p = m[1].split(',').map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; }
  if (v === 'white') return [255, 255, 255, 1];
  throw new Error(`unparsed colour ${value}`);
}
const over = (top, base) => [0, 1, 2].map(i => top[i] * top[3] + base[i] * (1 - top[3])).concat(1);
const channel = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
function contrast(fg, ...layers) {
  // layers: background from the top layer down to an opaque base.
  let bg = rgba(layers[layers.length - 1]);
  for (let i = layers.length - 2; i >= 0; i--) bg = over(rgba(layers[i]), bg);
  const ink = over(rgba(fg), bg);
  const [hi, lo] = [luminance(ink), luminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

// Every pair is text actually drawn on that surface. Panels use the
// SmarterDesign navy gradient (styles/smarterdesign.css --sd-navy), whose
// lightest stop #182d43 is the worst case for light text, so it is the base. `layers` lists the
// background from top layer to opaque base; the last entry is the surface the
// element sits on. Body text needs 4.5:1. Values in `inFile` must still exist
// in that file, so the table cannot drift from the code it describes.
const CONTRAST_PAIRS = [
  // Lesson reader (LessonReader.module.css)
  { what: 'reader page counter', fg: '#b8d8ea', layers: ['#102536'], inFile: A + 'LessonReader.module.css' },
  { what: 'reader topic heading', fg: '#f5f9ff', layers: ['#102536'], inFile: A + 'LessonReader.module.css' },
  { what: 'reader body copy', fg: '#e0ebf4', layers: ['#102536'], inFile: A + 'LessonReader.module.css' },
  { what: 'reader detail copy', fg: '#bed5e4', layers: ['#102536'], inFile: A + 'LessonReader.module.css' },
  { what: 'figure labels', fg: '#b8d9ec', layers: ['#123d58'], inFile: A + 'LessonReader.module.css' },
  { what: 'anatomy rank hint', fg: '#87aec5', layers: ['#123d58'], inFile: A + 'LessonReader.module.css' },
  { what: 'anatomy suit word', fg: '#ff7d87', layers: ['#123d58'], inFile: A + 'LessonReader.module.css' },
  { what: 'card captions', fg: '#cedeeb', layers: ['#123d58'], inFile: A + 'LessonReader.module.css' },
  { what: 'calculation steps', fg: '#b9cfdc', layers: ['#123d58'], inFile: A + 'LessonReader.module.css' },
  { what: 'table seat', fg: '#d4e2e9', layers: ['#152c3b'], inFile: A + 'LessonReader.module.css' },
  { what: 'active table seat', fg: '#ffffff', layers: ['#125079'], inFile: A + 'LessonReader.module.css' },
  { what: 'answer option', fg: '#edf7ff', layers: ['#193145'], inFile: A + 'LessonReader.module.css' },
  { what: 'answer option, correct', fg: '#edf7ff', layers: ['#123b32'], inFile: A + 'LessonReader.module.css' },
  { what: 'answer option, retry', fg: '#edf7ff', layers: ['#3c2b27'], inFile: A + 'LessonReader.module.css' },
  { what: 'answer outcome label', fg: '#f4f8ff', layers: ['#3c2b27'], inFile: A + 'LessonReader.module.css' },
  { what: 'feedback line', fg: '#eff7ff', layers: ['#102736'], inFile: A + 'LessonReader.module.css' },
  { what: 'Next button, lightest stop', fg: '#edf7ff', layers: ['#2464a5'], inFile: A + 'LessonReader.module.css' },
  { what: 'demonstration video button', fg: '#e9f5ff', layers: ['#14344a'], inFile: A + 'LessonReader.module.css' },
  // Lesson card loading face (AcademyLessonCard.module.css), on the white card
  { what: 'card face spades', fg: '#121820', layers: ['#ffffff'], inFile: A + 'AcademyLessonCard.module.css' },
  { what: 'card face hearts', fg: '#bb111e', layers: ['#ffffff'], inFile: A + 'AcademyLessonCard.module.css' },
  { what: 'card face diamonds, four colour', fg: '#1f56ad', layers: ['#ffffff'], inFile: A + 'AcademyLessonCard.module.css' },
  { what: 'card face clubs, four colour', fg: '#197248', layers: ['#ffffff'], inFile: A + 'AcademyLessonCard.module.css' },
  // Course syllabus: the current lesson sits on cobalt (gradient stops
  // #1981ec, #0c55c0, #07377e). Its number was ice (#86daff): 2.50:1 at the
  // top stop and 4.38:1 mid-button. It is white now.
  { what: 'current lesson title on cobalt, mid stop', fg: 'white', layers: ['#0c55c0'], inFile: A + 'AcademyLesson.module.css', alsoIn: ['styles/smarterdesign.css'] },
  { what: 'current lesson number on cobalt, mid stop', fg: 'white', layers: ['#0c55c0'], inFile: A + 'AcademyLesson.module.css', alsoIn: ['styles/smarterdesign.css'] },
  { what: 'lesson number on the course page', fg: '#86daff', layers: ['#182d43'], inFile: A + 'AcademyLesson.module.css', alsoIn: ['styles/smarterdesign.css'] },
  // Muted text and accents on Academy panels (inline styles)
  // Certificate stat labels were #94A3B8: 3.71:1 where the card's sky tint
  // sits on a light panel stop. They are #CBD5E1 now.
  { what: 'certificate stat label', fg: '#CBD5E1', layers: ['rgba(255,255,255,0.04)', 'rgba(56, 189, 248, 0.14)', '#182d43'], inFile: A + 'GraduationCertificateCard.jsx', alsoIn: ['styles/smarterdesign.css'] },
  { what: 'muted label on panel', fg: '#94A3B8', layers: ['#0B1220'], inFile: A + 'CheatSheetDrawer.jsx' },
  { what: 'exam visual label', fg: '#94A3B8', layers: ['rgba(6, 12, 24, 0.85)', '#182d43'], inFile: 'pages/hub/training/academy/exam/[examId].js', alsoIn: ['styles/smarterdesign.css'] },
  { what: 'review verdict, correct', fg: '#86EFAC', layers: ['#182d43'], inFile: 'pages/hub/training/academy/exam/[examId].js', alsoIn: ['styles/smarterdesign.css'] },
  { what: 'review verdict, missed', fg: '#FCA5A5', layers: ['#182d43'], inFile: 'pages/hub/training/academy/exam/[examId].js', alsoIn: ['styles/smarterdesign.css'] },
  { what: 'myth-buster label', fg: '#60A5FA', layers: ['rgba(96, 165, 250, 0.1)', '#182d43'], inFile: A + 'LessonReaderTools.jsx', alsoIn: ['styles/smarterdesign.css'] },
  { what: 'winning-habit label', fg: '#4ADE80', layers: ['rgba(74, 222, 128, 0.1)', '#182d43'], inFile: A + 'LessonReaderTools.jsx', alsoIn: ['styles/smarterdesign.css'] },
  { what: 'practice option', fg: '#f2f7ff', layers: ['rgba(24,116,235,.22)', '#10263a'], inFile: A + 'AcademyBeginnerPractice.jsx' },
  { what: 'practice verdict panel', fg: '#f2f7ff', layers: ['#071523'], inFile: A + 'AcademyBeginnerPractice.jsx' },
  { what: 'warm-up option, selected', fg: '#F1F5F9', layers: ['rgba(56, 189, 248, 0.14)', '#0B1220'], inFile: A + 'MistakeVaultWarmup.jsx' },
  { what: 'diagnostic option, selected', fg: '#F1F5F9', layers: ['rgba(0, 212, 255, 0.16)', '#0B1220'], inFile: A + 'PlacementQuizModal.jsx' },
  { what: 'diagnostic error', fg: '#FCA5A5', layers: ['rgba(248, 113, 113, 0.12)', '#0B1220'], inFile: A + 'PlacementQuizModal.jsx' },
  { what: 'share button', fg: '#06101F', layers: ['#38BDF8'], inFile: A + 'GraduationCertificateCard.jsx' },
  { what: 'diamond reward amount', fg: '#38BDF8', layers: ['rgba(15, 23, 42, 0.85)', '#182d43'], inFile: A + 'AcademyDiamondRewardsCard.jsx', alsoIn: ['styles/smarterdesign.css'] },
  { what: 'quiz reward note', fg: '#bdd0e2', layers: ['#182d43'], inFile: A + 'AcademyCourseQuizReward.jsx', alsoIn: ['styles/smarterdesign.css'] },
  // Equity bar: the opponent share was white on #3B82F6 -> #F87171 (2.77:1 at
  // the red end). Its ink is #06101F now.
  { what: 'equity bar, player A', fg: '#040D18', layers: ['#38BDF8'], inFile: A + 'AcademyInlineWidgets.jsx' },
  { what: 'equity bar, player B, blue end', fg: '#06101F', layers: ['#3B82F6'], inFile: A + 'AcademyInlineWidgets.jsx' },
  { what: 'equity bar, player B, red end', fg: '#06101F', layers: ['#F87171'], inFile: A + 'AcademyInlineWidgets.jsx' },
  // Tutor timestamps were #64748B (3.75:1 on the page). They are #94A3B8.
  { what: 'tutor timestamp', fg: '#94A3B8', layers: ['#182d43'], inFile: A + 'JarvisBeginnerTutor.jsx', alsoIn: ['styles/smarterdesign.css'] },
];

test('Academy text meets WCAG AA on the surfaces it is drawn on', () => {
  const failures = [];
  const missing = [];
  for (const pair of CONTRAST_PAIRS) {
    for (const colour of [pair.fg, ...pair.layers]) {
      if (colour === 'white' || colour === '#ffffff') continue;
      const files = [pair.inFile, ...(pair.alsoIn || [])].map(rel => read(rel).toLowerCase());
      const c = colour.toLowerCase();
      if (!files.some(text => text.includes(c) || text.includes(c.replace(/,\s*/g, ',')) || text.includes(c.replace(/,\s*/g, ', ')))) {
        missing.push(`${pair.what}: ${colour} is not in ${pair.inFile}`);
      }
    }
    const ratio = contrast(pair.fg, ...pair.layers);
    if (ratio < 4.5) failures.push(`${pair.what}: ${pair.fg} on ${pair.layers.join(' over ')} = ${ratio.toFixed(2)}:1`);
  }
  assert.deepEqual(missing, [], 'the table must use the real colour values from the code');
  assert.deepEqual(failures, []);
});

test('the fixed contrast failures stay fixed', () => {
  assert.ok(contrast('#86daff', '#0c55c0') < 4.5, 'ice on cobalt really fails, so white is required');
  assert.match(read(A + 'AcademyLesson.module.css'), /\.syllabus button\[aria-current='step'\] \.lessonIndex \{ color: white; \}/);
  assert.ok(contrast('#FFFFFF', '#F87171') < 4.5);
  assert.doesNotMatch(read(A + 'AcademyInlineWidgets.jsx'), /#3B82F6 0%, #F87171 100%\)',\s*color: '#FFFFFF'/);
  assert.doesNotMatch(read(A + 'JarvisBeginnerTutor.jsx'), /color: '#64748B'/);
  assert.ok(contrast('#94A3B8', 'rgba(255,255,255,0.04)', 'rgba(56, 189, 248, 0.14)', '#182d43') < 4.5);
  assert.doesNotMatch(read(A + 'GraduationCertificateCard.jsx'), /fontSize: 12, color: '#94A3B8'/);
});

test('inline card pills keep AA on every reader surface because they carry their own dark base', async () => {
  const { getSuitPalette } = await import('../src/lib/academy/academyPrefs.js');
  const canvas = read(A + 'LessonCanvas.jsx');
  assert.match(canvas, /const INLINE_CARD_BASE = '#071520';/);
  assert.match(canvas, /background: `linear-gradient\(\$\{palette\.bg\}, \$\{palette\.bg\}\), \$\{INLINE_CARD_BASE\}`/);
  for (const suit of '♠♥♦♣') {
    for (const four of [true, false]) {
      for (const colorBlind of [true, false]) {
        const palette = getSuitPalette(suit, four, false, colorBlind);
        const ratio = contrast(palette.fg, palette.bg, '#071520');
        assert.ok(ratio >= 4.5, `${suit} four=${four} colorBlind=${colorBlind}: ${ratio.toFixed(2)}`);
      }
    }
  }
});

test('Academy text colours stay inside the SmarterDesign palette (no yellow, purple or pink)', () => {
  const banned = /#(?:ffd700|ffbe0b|f59e0b|fbbf24|eab308|facc15|fde047|a855f7|9333ea|8b5cf6|7c3aed|c084fc|ec4899|f472b6|db2777|e879f9|d946ef|ff00ff|ff69b4)\b/i;
  for (const pair of CONTRAST_PAIRS) assert.doesNotMatch(pair.fg, banned, pair.what);
});

// ------------------------------------------------ 5. targets and motion

const TOUCHED = [
  'pages/hub/training/academy/index.js',
  'pages/hub/training/academy/[phaseId]/[courseId].js',
  'pages/hub/training/academy/exam/[examId].js',
  'pages/hub/training/academy/first-session-card.js',
  'pages/hub/training/academy/verify/[code].js',
  A + 'LessonCanvas.jsx', A + 'AcademyLessonCard.jsx', A + 'AcademyHandDiagram.jsx',
  A + 'AcademyBeginnerPractice.jsx', A + 'AcademyDiamondRewardsCard.jsx', A + 'AcademyCourseQuizReward.jsx',
  A + 'CheatSheetDrawer.jsx', A + 'CheatSheetEquityTab.jsx', A + 'MistakeVaultWarmup.jsx',
  A + 'GraduationCertificateCard.jsx', A + 'PlacementQuizModal.jsx', A + 'AcademyFirstHand.jsx',
  A + 'FirstTablePath.jsx',
];

function openingTags(src, tag) {
  const out = [];
  const re = new RegExp(`<${tag}(?=[\\s>])`, 'g');
  let m;
  while ((m = re.exec(src))) {
    let i = m.index + tag.length + 1;
    let depth = 0;
    let quote = null;
    for (; i < src.length; i++) {
      const c = src[i];
      if (quote) { if (c === quote && src[i - 1] !== '\\') quote = null; continue; }
      if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
      if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0) break;
    }
    out.push({ line: src.slice(0, m.index).split('\n').length, text: src.slice(m.index, i + 1) });
  }
  return out;
}

test('every button in the touched Academy files is at least 44px tall', () => {
  const small = [];
  for (const rel of TOUCHED) {
    for (const tag of openingTags(read(rel), 'button')) {
      const heights = [...tag.text.matchAll(/(?:minHeight|height):\s*['"]?(\d+)(?:px)?['"]?/g)].map(m => Number(m[1]));
      if (heights.some(h => h < 44)) small.push(`${rel}:${tag.line} ${heights.join('/')}`);
      // A button with no height of its own must get one from a 44px class.
      if (!heights.length && !/sd-button|data-training-raw-control|className=/.test(tag.text)) {
        small.push(`${rel}:${tag.line} has no 44px minimum`);
      }
    }
  }
  assert.deepEqual(small, []);
  assert.match(read(A + 'LessonReader.module.css'), /\.answers button, \.turns button \{[^}]*min-height: 44px/);
});

test('grids in the touched files collapse instead of scrolling sideways at 320px', () => {
  for (const rel of TOUCHED) {
    assert.doesNotMatch(read(rel), /minmax\(\d{3}px,/, `${rel}: a fixed minmax column overflows a 320px screen; use minmax(min(100%, Npx), 1fr)`);
  }
});

test('motion respects prefers-reduced-motion', () => {
  for (const rel of TOUCHED) {
    assert.doesNotMatch(read(rel), /behavior: 'smooth'/, `${rel} scrolls smoothly without asking reducedMotion.mjs`);
  }
  assert.match(read(A + 'reducedMotion.mjs'), /prefers-reduced-motion: reduce/);
  const readerCss = read(A + 'LessonReader.module.css');
  assert.match(readerCss, /@media \(prefers-reduced-motion: reduce\) \{\s*\.reader \*/);
  for (const css of ['AcademyLesson.module.css', 'AcademyCourse.module.css']) {
    const src = read(A + css);
    const animated = src.indexOf('animation:');
    if (animated >= 0) {
      assert.ok(src.lastIndexOf('prefers-reduced-motion:no-preference', animated) >= 0, `${css} animates outside a no-preference block`);
    }
  }
});

// 2026-12-09: the colour-blind and four-colour decks drew hearts at 3.34:1
// (#DC2626 on #FECACA), clubs at 3.32:1 (#0D9488 on #CCFBF1) and four-colour
// diamonds at 4.10:1 (#0284C7 on white). Every suit ink now clears AA on the
// face it is printed on, in all three places that draw a card.
test('every suit colour on a light card face meets WCAG AA in every deck style', async () => {
  const { getSuitPalette } = await import('../src/lib/academy/academyPrefs.js');
  const failures = [];
  for (const suit of ['s', 'h', 'd', 'c']) {
    for (const [fourColor, colorBlind] of [[false, false], [true, false], [true, true]]) {
      const p = getSuitPalette(suit, fourColor, true, colorBlind);
      const face = /^#/.test(p.bg) ? p.bg : '#FFFFFF';
      const ratio = contrast(p.fg, face);
      if (ratio < 4.5) failures.push(`${suit} fourColor=${fourColor} colorBlind=${colorBlind}: ${p.fg} on ${face} = ${ratio.toFixed(2)}:1`);
    }
  }
  for (const [file, re] of [
    ['src/components/sandbox/TableCard.jsx', /color: '(#[0-9A-F]{6})', bg: '(#[0-9A-F]{6})'/gi],
    ['src/components/training/Card.tsx', /fg: '(#[0-9A-F]{6})', bg: '(#[0-9A-F]{6})'/gi],
  ]) {
    const text = read(file);
    const pairs = [...text.matchAll(re)];
    assert.ok(pairs.length >= 4, `${file} still declares its colour-blind suit faces`);
    for (const [, fg, bg] of pairs) {
      const ratio = contrast(fg, bg);
      if (ratio < 4.5) failures.push(`${file}: ${fg} on ${bg} = ${ratio.toFixed(2)}:1`);
    }
  }
  assert.deepEqual(failures, []);
});
