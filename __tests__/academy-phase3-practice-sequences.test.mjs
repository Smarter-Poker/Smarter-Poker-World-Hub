/**
 * PHASE 3 STEP-BY-STEP PRACTICE SEQUENCES (2026-12-09)
 *
 * AcademyBeginnerPractice.jsx holds focused multi-round drills keyed by lesson
 * id. Phase 3 adds drills for the chart, opening, facing-raise and math
 * lessons. Every answer here is recomputed independently (plain arithmetic and
 * a full deck enumeration for outs, never the strings in the component), then
 * cross-checked against src/lib/learn/pokerMath.js and the lesson text the
 * drill relies on, so a drill can never teach a number the lesson does not.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parse } from '@babel/parser';
import { ALL_LESSONS } from '../src/content/academy/curriculum.js';
import { bySlotId } from '../src/content/academy/lessonRegistry.mjs';
import { PHASE_3_LESSONS } from '../src/content/academy/phases/phase3.js';
import * as pokerMath from '../src/lib/learn/pokerMath.js';
import {
  PHASE3_PRACTICE_LESSON_IDS,
  lessonHasBeginnerPractice,
} from '../src/components/training/academy/beginnerPracticeLessons.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const PRACTICE_FILE = 'src/components/training/academy/AcademyBeginnerPractice.jsx';

function toValue(node) {
  switch (node.type) {
    case 'StringLiteral':
    case 'NumericLiteral':
    case 'BooleanLiteral':
      return node.value;
    case 'ArrayExpression':
      return node.elements.map(toValue);
    case 'ObjectExpression':
      return Object.fromEntries(node.properties.map((p) => [p.key.name ?? p.key.value, toValue(p.value)]));
    case 'CallExpression':
      // Object.freeze({...})
      return toValue(node.arguments[0]);
    default:
      throw new Error(`Practice data must be literal, found ${node.type}`);
  }
}

function loadPractice() {
  const ast = parse(read(PRACTICE_FILE), { sourceType: 'module', plugins: ['jsx'] });
  const decl = ast.program.body
    .filter((n) => n.type === 'VariableDeclaration')
    .flatMap((n) => n.declarations)
    .find((d) => d.id.name === 'PRACTICE');
  assert.ok(decl, 'PRACTICE constant must exist');
  return toValue(decl.init);
}

// The component keys sequences by lesson topic; resolve them to the slots
// the registry teaches them in (an unknown topic throws).
const PRACTICE = bySlotId(loadPractice());
const answerOf = (round) => round.options[round.answer];

// Independent percentage formatting: one decimal, trailing .0 dropped unless
// the drill prints it on purpose (handled by comparing numerically).
const asNumber = (label) => Number(String(label).replace(/[^0-9.]/g, ''));
const roundTo1 = (x) => Math.round(x * 1000) / 10;

// ─── Outs by enumeration ────────────────────────────────────────────────────
const RANKS = '23456789TJQKA';
const SUITS = 'shdc';
const rankValue = (r) => RANKS.indexOf(r) + 2;

function hasStraight(cards) {
  const values = new Set(cards.map((c) => rankValue(c.rank)));
  if (values.has(14)) values.add(1);
  for (let low = 1; low <= 10; low += 1) {
    if ([0, 1, 2, 3, 4].every((k) => values.has(low + k))) return true;
  }
  return false;
}
function hasFlush(cards) {
  const counts = {};
  for (const c of cards) counts[c.suit] = (counts[c.suit] || 0) + 1;
  return Object.values(counts).some((n) => n >= 5);
}
function hasTrips(cards) {
  const counts = {};
  for (const c of cards) counts[c.rank] = (counts[c.rank] || 0) + 1;
  return Object.values(counts).some((n) => n >= 3);
}
function countOuts(seen, made) {
  const key = (c) => c.rank + c.suit;
  const seenKeys = new Set(seen.map(key));
  let outs = 0;
  let unseen = 0;
  for (const rank of RANKS) {
    for (const suit of SUITS) {
      const card = { rank, suit };
      if (seenKeys.has(key(card))) continue;
      unseen += 1;
      if (made([...seen, card])) outs += 1;
    }
  }
  return { outs, unseen };
}

// ─── Independent expected answers, round by round ───────────────────────────
const pctOf = (n, d) => roundTo1(n / d);

const EXPECTED = {
  'lesson-3-1-1': [
    'On the diagonal from AA down to 22',
    'AKs',
    String(4), // one suit each
    String(4 * 4 - 4), // 16 ace-king pairings minus suited
    String((4 * 3) / 2), // choose two of four aces
    String((3 * 2) / 2), // choose two of three remaining aces
  ],
  'lesson-3-1-2': [
    'Seven of hearts and seven of clubs',
    'Tier 1',
    'Tier 3',
    'K5o',
    (12 / 4 === 3) ? 'Three times as often' : 'unreachable',
  ],
  'lesson-3-2-2': ['Five', 'Fold', 'Raise', 'A5s', '66'],
  'lesson-3-2-4': [
    'Raise',
    'Fold',
    'K3s',
    { pct: pctOf(2.5, 2.5 + 1.5) },
    'About 44%',
  ],
  'lesson-3-2-5': [
    `${2.5 * 2} chips`,
    `${3 * 3} chips`,
    `${(3 + 2) * 3} chips`,
    10 / 2 === 5 ? 'Five' : 'unreachable',
    'The same size you use with every hand',
    '3 big blinds',
  ],
  'lesson-3-3-1': [
    { pct: pctOf(2.5, 0.5 + 1 + 2.5 + 2.5) },
    'Fold',
    'A call cannot win the pot before the flop, and the raiser already showed strength',
    'Ace-king',
    'A raise from under the gun',
  ],
  'lesson-3-3-3': [
    `${6 - 2} chips`,
    { pct: pctOf(1.5, 0.5 + 1 + 2.5 + 1.5) },
    { pct: pctOf(2, 0.5 + 1 + 3 + 2) },
    'Call',
    'Fold',
  ],
  'lesson-3-4-1': [
    { outs: 'flush' },
    { outs: 'straight' },
    { outs: 'straight' },
    { outs: 'trips' },
    { outs: 'flush-or-straight' },
  ],
  'lesson-3-4-2': [
    { pct: 9 * 4 },
    { pct: 8 * 2 },
    { pct: 4 * 2 },
    { pct: pctOf(9, 52 - 2 - 4) },
    'The rule of 2, for just the next card',
    { pct: roundTo1(1 - ((47 - 15) / 47) * ((46 - 15) / 46)) },
  ],
  'lesson-3-4-3': [
    { pct: pctOf(50, 100 + 50 + 50) },
    { pct: pctOf(20, 60 + 20 + 20) },
    { pct: pctOf(60, 90 + 60 + 60) },
    { pct: pctOf(40, 40 + 40 + 40) },
    { pct: pctOf(15, 45 + 15) },
    pctOf(100, 100 + 100 + 100) > pctOf(9, 46) ? 'Fold' : 'Call',
  ],
};

const MADE = {
  flush: hasFlush,
  straight: hasStraight,
  trips: hasTrips,
  'flush-or-straight': (cards) => hasFlush(cards) || hasStraight(cards),
};

test('every practice sequence is keyed by a lesson that exists and is well formed', () => {
  const lessonIds = new Set(ALL_LESSONS.map((l) => l.id));
  for (const [id, sequence] of Object.entries(PRACTICE)) {
    assert.ok(lessonIds.has(id), `${id} is not a lesson in the curriculum`);
    assert.ok(typeof sequence.title === 'string' && sequence.title.length > 0, `${id} needs a title`);
    assert.ok(Array.isArray(sequence.rounds) && sequence.rounds.length >= 2, `${id} needs rounds`);
    for (const [index, round] of sequence.rounds.entries()) {
      const where = `${id} round ${index + 1}`;
      assert.ok(round.prompt && round.hint && round.feedback, `${where} needs prompt, hint and feedback`);
      assert.ok(round.options.length >= 2 && round.options.length <= 4, `${where} needs 2 to 4 options`);
      assert.equal(new Set(round.options).size, round.options.length, `${where} repeats an option`);
      assert.ok(Number.isInteger(round.answer) && round.answer >= 0 && round.answer < round.options.length,
        `${where} answer index is out of range`);
      for (const text of [round.prompt, round.hint, round.feedback, ...round.options]) {
        assert.doesNotMatch(text, /[–—]/, `${where} uses a dash as punctuation`);
      }
    }
  }
});

test('the ten Phase 3 lessons have sequences of at least four rounds with varied answer positions', () => {
  const phase3 = Object.keys(PRACTICE).filter((id) => id.startsWith('lesson-3-'));
  assert.deepEqual([...phase3].sort(), [...PHASE3_PRACTICE_LESSON_IDS].sort());
  assert.deepEqual([...PHASE3_PRACTICE_LESSON_IDS].sort(), Object.keys(EXPECTED).sort());
  for (const id of PHASE3_PRACTICE_LESSON_IDS) {
    const rounds = PRACTICE[id].rounds;
    assert.ok(rounds.length >= 4, `${id} needs at least 4 rounds`);
    assert.ok(new Set(rounds.map((r) => r.answer)).size >= 2, `${id} always puts the answer in the same place`);
  }
});

test('every Phase 3 practice answer matches an independent recomputation', () => {
  for (const id of PHASE3_PRACTICE_LESSON_IDS) {
    const rounds = PRACTICE[id].rounds;
    assert.equal(rounds.length, EXPECTED[id].length, `${id} has a round without an expected answer`);
    rounds.forEach((round, index) => {
      const where = `${id} round ${index + 1}`;
      const expected = EXPECTED[id][index];
      const chosen = answerOf(round);
      if (typeof expected === 'string') {
        assert.equal(chosen, expected, where);
      } else if (expected.pct !== undefined) {
        assert.equal(asNumber(chosen), expected.pct, `${where}: ${chosen}`);
        // No other option may carry the same number.
        const same = round.options.filter((o) => asNumber(o) === expected.pct);
        assert.equal(same.length, 1, `${where} has two options with the right number`);
      } else if (expected.outs) {
        assert.ok(round.cards && round.cards.length === 5, `${where} shows hole cards and a flop`);
        const before = round.cards;
        assert.ok(!MADE[expected.outs](before), `${where} is already made on the flop`);
        const { outs, unseen } = countOuts(before, MADE[expected.outs]);
        assert.equal(unseen, 47);
        assert.equal(Number(chosen), outs, `${where}: enumeration found ${outs} outs`);
      }
    });
  }
});

test('Phase 3 practice numbers agree with pokerMath, the source the lessons print from', () => {
  const p = pokerMath;
  const label = (id, i) => answerOf(PRACTICE[id].rounds[i]);
  assert.equal(label('lesson-3-1-1', 2), String(p.combosWithDead('AKs')));
  assert.equal(label('lesson-3-1-1', 3), String(p.combosWithDead('AKo')));
  assert.equal(label('lesson-3-1-1', 4), String(p.combosWithDead('AA')));
  assert.equal(label('lesson-3-1-1', 5), String(p.combosWithDead('AA', ['As'])));
  assert.equal(label('lesson-3-2-4', 3), p.pct(p.bluffBreakEven(2.5, 1.5)));
  assert.equal(label('lesson-3-3-1', 0), p.pct(p.priceOfCall(2.5, 4)));
  assert.equal(label('lesson-3-3-3', 1), p.pct(p.priceOfCall(1.5, 4)));
  assert.equal(label('lesson-3-3-3', 2), p.pct(p.priceOfCall(2, 4.5)));
  assert.equal(label('lesson-3-4-2', 0), p.pct(p.ruleOfFour(9)));
  assert.equal(label('lesson-3-4-2', 1), p.pct(p.ruleOfTwo(8)));
  assert.equal(label('lesson-3-4-2', 2), p.pct(p.ruleOfTwo(4)));
  assert.equal(label('lesson-3-4-2', 3), p.pct(p.hitOnRiver(9)));
  assert.equal(label('lesson-3-4-2', 5), p.pct(p.hitByRiver(15)));
  assert.equal(label('lesson-3-4-3', 0), p.pct(p.requiredEquity(50, 100)));
  assert.equal(label('lesson-3-4-3', 1), p.pct(p.requiredEquity(20, 60)));
  assert.equal(label('lesson-3-4-3', 2), p.pct(p.requiredEquity(60, 90)));
  assert.equal(label('lesson-3-4-3', 3), p.pct(p.requiredEquity(40, 40)));
  assert.equal(label('lesson-3-4-3', 4), p.pct(p.priceOfCall(15, 45)));
  // Prompts and feedback that quote a number quote the computed one.
  const text = (id, i) => JSON.stringify(PRACTICE[id].rounds[i]);
  assert.ok(text('lesson-3-4-2', 1).includes(p.pct(p.hitOnRiver(8))));
  assert.ok(text('lesson-3-4-2', 2).includes(p.pct(p.hitOnRiver(4))));
  assert.ok(text('lesson-3-4-2', 0).includes(p.pct(p.hitByRiver(9))));
  assert.ok(text('lesson-3-4-3', 5).includes(p.pct(p.hitOnRiver(9))));
  assert.ok(text('lesson-3-4-3', 5).includes(p.pct(p.requiredEquity(1, 1))));
});

test('the drills rely only on what the Phase 3 lessons teach', () => {
  const body = (id) => JSON.stringify(PHASE_3_LESSONS[id]);
  // Tiers (3-1-2)
  assert.match(body('lesson-3-1-2'), /Tier 1[^"]*AA, KK, QQ, JJ, AKs, AKo/);
  assert.match(body('lesson-3-1-2'), /Tier 3[^"]*KJo/);
  assert.match(body('lesson-3-1-2'), /Tier 3[^"]*T9s/);
  assert.match(body('lesson-3-1-2'), /Tier 4[^"]*55-22/);
  assert.match(body('lesson-3-1-2'), /K5o/);
  // Under the gun list (3-2-2)
  assert.match(body('lesson-3-2-2'), /Pairs 55\+/);
  assert.match(body('lesson-3-2-2'), /Suited Aces \(A9s-A2s\)/);
  assert.match(body('lesson-3-2-2'), /missing from UTG: ATo-A2o, KJo, KTo/);
  assert.match(body('lesson-3-2-2'), /drop 66, 55/);
  // Cutoff and button lists (3-2-4)
  assert.match(body('lesson-3-2-4'), /suited Kings down to K5s/);
  assert.match(body('lesson-3-2-4'), /AKo-A9o/);
  assert.match(body('lesson-3-2-4'), /all suited Kings \(K2s\+\)/);
  assert.match(body('lesson-3-2-4'), /all offsuit Aces \(A2o\+\)/);
  assert.match(body('lesson-3-2-4'), /Button about 44%/);
  // Opening sizes (3-2-5)
  assert.match(body('lesson-3-2-5'), /2\.5BB from every seat/);
  assert.match(body('lesson-3-2-5'), /3BB from SB|Open 3BB from SB/);
  assert.match(body('lesson-3-2-5'), /\+ 1BB per limper|1BB per limper/);
  // Facing a raise and big blind defence
  assert.match(body('lesson-3-3-1'), /A♦ T♣/);
  assert.match(body('lesson-3-3-3'), /suited connectors \(87s/);
  assert.match(body('lesson-3-3-3'), /J4o/);
});

test('LessonCanvas renders the sequences on their lessons and nowhere they do not belong', () => {
  const canvas = (read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx'));
  assert.match(canvas, /import \{ lessonHasBeginnerPractice \} from '\.\/beginnerPracticeLessons\.mjs'/);
  assert.match(canvas, /\{lessonHasBeginnerPractice\(lessonId\) \? \(\s*<>\s*<AcademyWidgetErrorBoundary label="Beginner Practice">\s*<AcademyBeginnerPractice lessonId=\{lessonId\} lang=\{courseLang\} \/>/);
  for (const id of PHASE3_PRACTICE_LESSON_IDS) assert.equal(lessonHasBeginnerPractice(id), true, id);
  for (const lesson of ALL_LESSONS) {
    if (lesson.id.startsWith('lesson-3-') && !PHASE3_PRACTICE_LESSON_IDS.includes(lesson.id)) {
      assert.equal(lessonHasBeginnerPractice(lesson.id), false, `${lesson.id} has no sequence`);
    }
    if (/^lesson-[245]-/.test(lesson.id)) assert.equal(lessonHasBeginnerPractice(lesson.id), false, lesson.id);
    if (PRACTICE[lesson.id]) assert.equal(lessonHasBeginnerPractice(lesson.id), true, `${lesson.id} sequence never renders`);
  }
});
