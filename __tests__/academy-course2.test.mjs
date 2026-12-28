/**
 * POKER ACADEMY COURSE 2 (Days 31-60): content, questions, gate, wiring, rewards
 * ═══════════════════════════════════════════════════════════════════════════
 * Course 2 is a separate track for Course 1 graduates. These tests pin:
 *   1. every number the lessons and questions quote, recomputed here;
 *   2. lesson shape parity with Course 1 lessons;
 *   3. question integrity (4 options, unique ids, keys, no leaks, balance);
 *   4. the graduation gate on the API;
 *   5. the reader checkpoint (in order, right answers, complete from the end);
 *   6. Diamonds once per target, pending (never a 500) without the receipt RPC;
 *   7. routing and UI wiring;
 *   8. Course 1 pins unchanged and Course 1 counts never include Course 2.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import * as course2Math from '../src/lib/learn/course2Math.mjs';
import * as pokerMath from '../src/lib/learn/pokerMath.js';
import * as curriculum2 from '../src/content/academy/course2/course2Curriculum.mjs';
import * as lessons2 from '../src/content/academy/course2/course2Lessons.mjs';
import * as bank2 from '../src/content/academy/course2QuestionBank.server.mjs';
import * as course2Server from '../src/lib/academy/course2.server.mjs';
import * as academyEngineMod from '../src/lib/academy/academyEngine.server.js';
import { course2EntryAction, course2RewardText } from '../src/lib/academy/course2Display.mjs';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { ACADEMY_LINGO } from '../src/content/academy/lingo.js';
import { ALL_LESSONS, academyDiamondRewardTotal } from '../src/content/academy/curriculum.js';
import { ACADEMY_QUESTION_BANK_VERSION, ALL_ACADEMY_QUESTIONS } from '../src/content/academy/questionBank.server.js';
import { LESSON_SLOTS, lessonSlotRemapSql } from '../src/content/academy/lessonRegistry.mjs';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';
import { REWARDS } from '../src/config/diamondRewards.js';
import { summarizeCourse2Rows } from '../src/lib/academy/readerCheckpoint.server.mjs';
import { issueAssessmentAttempt } from '../src/lib/academy/assessmentAttempt.server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const {
  COURSE2_UNITS, COURSE2_LESSONS, COURSE2_REWARDS, COURSE2_FINAL_EXAM_ID, course2Order, course2LessonHref,
  course2DiamondRewardTotal, isCourse2LessonId,
} = curriculum2;
const { COURSE2_LESSON_CONTENT } = lessons2;
const { COURSE2_UNIT_QUIZ_BANKS, COURSE2_FINAL_EXAM_QUESTIONS, ALL_COURSE2_QUESTIONS, COURSE2_QUESTION_BANK_VERSION } = bank2;
const lessonText = (id) => JSON.stringify(COURSE2_LESSON_CONTENT[id]);

// ─── 1. Math, recomputed by hand ────────────────────────────────────────────

test('course2Math matches values worked by hand', () => {
  // B = s^2 ln(1/r) / (2w): 6400 * ln(20) / 10 and 6400 * ln(100) / 10.
  assert.ok(Math.abs(course2Math.bankrollForRiskOfRuin(5, 80, 0.05) - 640 * Math.log(20)) < 1e-9);
  assert.ok(Math.abs(course2Math.bankrollForRiskOfRuin(5, 80, 0.01) - 640 * Math.log(100)) < 1e-9);
  assert.equal(course2Math.bankrollForRiskOfRuin(0, 80, 0.01), Infinity);
  // The inverse of pokerMath.riskOfRuin.
  const b = course2Math.bankrollForRiskOfRuin(3, 90, 0.02);
  assert.ok(Math.abs(pokerMath.riskOfRuin(3, 90, b) - 0.02) < 1e-12);
  assert.equal(course2Math.winRateInterval(5, 80, 10000).halfWidth, 1.96 * 80 / 10);
  assert.ok(Math.abs(course2Math.statMarginOfError(0.3, 50) - 1.96 * Math.sqrt(0.21 / 50)) < 1e-12);
  assert.deepEqual(course2Math.rakePer100Hands(3, 2, 9), { table: 150, perPlayer: 150 / 9 });
  assert.equal(course2Math.entryFeeShare(100, 12), 12 / 112);
  assert.equal(course2Math.chanceOfNoCash(0.15, 20), 0.85 ** 20);
  assert.equal(course2Math.bbPer100(600, 12000), 5);
  assert.equal(course2Math.hourlyRate(1050, 70), 15);
  // Pot limit: 1/2 open to 7; BB facing 7 (SB folded) to 22; 20 into 20 to 80; 30 into 30 to 120.
  assert.equal(course2Math.potLimitMaxRaiseTo(3, 2), 7);
  assert.equal(course2Math.potLimitMaxRaiseTo(10, 7, 2), 22);
  assert.equal(course2Math.potLimitMaxRaiseTo(40, 20), 80);
  assert.equal(course2Math.potLimitMaxRaiseTo(60, 30), 120);
  assert.equal(course2Math.startingHands(4), 270725);
  assert.equal(course2Math.startingHands(2), 1326);
  assert.equal(course2Math.omahaShowdownHands(), 60);
  assert.equal(course2Math.OMAHA_UNSEEN_ON_FLOP, 52 - 4 - 3);
  assert.equal(course2Math.hitByRiverFrom(13, 45), 1 - (32 / 45) * (31 / 44));
  assert.equal(course2Math.hitNextCard(13, 45), 13 / 45);
  assert.equal(course2Math.rangeCombos(['AA', 'AKs', 'AKo']), 6 + 4 + 12);
  assert.equal(course2Math.rangeCombos(['AA', 'KK', 'QQ', 'AK'], ['Ah', 'Kd']), 3 + 3 + 6 + 9);
});

test('the 13-out Omaha wrap in lesson C5 really has 13 straight cards', () => {
  const R = '23456789TJQKA';
  const rv = (c) => R.indexOf(c[0]) + 2;
  const pairs = (a, k) => k === 0 ? [[]] : a.flatMap((x, i) => pairs(a.slice(i + 1), k - 1).map((r) => [x, ...r]));
  const straight = (ranks) => {
    const s = [...new Set(ranks)].sort((a, b) => a - b);
    return s.length === 5 && (s[4] - s[0] === 4 || s.join() === '2,3,4,5,14');
  };
  const makes = (hole, board) => pairs(hole, 2).some((h) => pairs(board, 3).some((b) => straight([...h, ...b].map(rv))));
  const hole = ['Jh', 'Td', '8s', '7c'];
  const board = ['9d', '6h', '2c'];
  let outs = 0;
  for (const r of R) for (const s of 'shdc') {
    const card = r + s;
    if (![...hole, ...board].includes(card) && makes(hole, [...board, card])) outs += 1;
  }
  assert.equal(outs, 13);
  assert.match(lessonText('lesson-c2-c-5'), /J♥ 10♦ 8♠ 7♣ on 9♦ 6♥ 2♣/);
  assert.match(lessonText('lesson-c2-c-5'), new RegExp(pokerMath.pct(1 - (32 / 45) * (31 / 44)).replace('.', '\\.')));
});

test('every quoted figure in the lessons is the computed one', () => {
  const { pct, num, icmCallThreshold, bountyRequiredEquity, combosWithDead } = pokerMath;
  const expectIn = (id, value) => assert.ok(lessonText(id).includes(String(value)), `${id} should quote ${value}`);
  expectIn('lesson-c2-a-1', num(course2Math.bankrollForRiskOfRuin(5, 80, 0.05) / 100)); // 19.2 buy-ins
  expectIn('lesson-c2-a-1', num(course2Math.bankrollForRiskOfRuin(5, 80, 0.01) / 100)); // 29.5
  expectIn('lesson-c2-a-1', num(course2Math.bankrollForRiskOfRuin(2, 80, 0.01) / 100)); // 73.7
  expectIn('lesson-c2-a-1', pct(0.85 ** 20));
  expectIn('lesson-c2-a-2', '22.5');
  expectIn('lesson-c2-a-3', num(5 - 1.96 * 80 / Math.sqrt(120)));
  expectIn('lesson-c2-a-4', num(150 / 9));
  expectIn('lesson-c2-a-4', pct(12 / 112));
  expectIn('lesson-c2-b-1', 88);
  expectIn('lesson-c2-b-1', course2Math.rangeCombos(['AA', 'KK', 'QQ', 'JJ', 'TT', '99', '88', '77', 'AKs', 'AQs', 'AJs', 'KQs', 'AKo', 'AQo'], ['Ks', '8h', '3d']));
  expectIn('lesson-c2-b-1', 3 + 3 + 6 + 12 + 3);
  expectIn('lesson-c2-b-2', combosWithDead('AA', ['Ah']));
  expectIn('lesson-c2-b-4', num(1.96 * Math.sqrt(0.21 / 50) * 100));
  const ft = [40000, 25000, 20000, 10000, 5000];
  const pay = [35, 25, 18, 12, 10];
  expectIn('lesson-c2-c-2', pct(icmCallThreshold(ft, pay, 1, 0).icm));
  expectIn('lesson-c2-c-2', pct(icmCallThreshold(ft, pay, 1, 4).icm));
  const sat = icmCallThreshold([20000, 25000, 9000, 9000, 9000, 9000, 9000, 9000, 9000, 9000, 2000], new Array(10).fill(1), 0, 1);
  assert.ok(sat.icm > 0.99, 'the satellite example must ask for more than any hand can win');
  expectIn('lesson-c2-c-3', pct(sat.icm));
  expectIn('lesson-c2-c-3', pct(bountyRequiredEquity(10000, 11500, 5000)));
  expectIn('lesson-c2-c-4', '270,725');
  expectIn('lesson-c2-c-5', 22);
  expectIn('lesson-c2-d-3', 120);
  // The first-raise quick check: 30 into 30 is a raise to 120.
  assert.equal(COURSE2_LESSON_CONTENT['lesson-c2-c-5'].quickCheck.options[COURSE2_LESSON_CONTENT['lesson-c2-c-5'].quickCheck.answerIndex], '120');
  assert.equal(COURSE2_LESSON_CONTENT['lesson-c2-a-1'].quickCheck.options[0], '15 buy-ins');
});

test('lesson copy is clean: no broken values, dashes, emoji, bots or profit promises', () => {
  for (const [id, lesson] of Object.entries(COURSE2_LESSON_CONTENT)) {
    const text = JSON.stringify(lesson);
    assert.doesNotMatch(text, /NaN|undefined|Infinity|\[object/, id);
    assert.doesNotMatch(text, /[–—]/, `${id} uses an en or em dash`);
    assert.doesNotMatch(text.replace(/[♠♥♦♣]/g, ''), /\p{Extended_Pictographic}/u, `${id} contains an emoji`);
    assert.doesNotMatch(text, /\bbots?\b/i, id);
    assert.doesNotMatch(text, /\b(mock|stub|todo|fixme|placeholder|dummy)\b/i, id);
    for (const m of text.matchAll(/[^.]*\bguarantee[sd]?\b[^.]*/gi)) {
      assert.match(m[0], /\bno\b|\bnot\b|\bnever\b/i, `${id} must never promise profit: ${m[0]}`);
    }
  }
  const all = JSON.stringify(COURSE2_LESSON_CONTENT);
  assert.match(all, /1-800-MY-RESET/);
});

// ─── 2. Shape parity with Course 1 ──────────────────────────────────────────

test('Course 2 lessons use exactly the Course 1 lesson shape and render in the same reader', () => {
  const course1 = Object.values(ALL_LESSON_CONTENT);
  const required = Object.keys(course1[0]).filter((key) => course1.every((lesson) => key in lesson)).sort();
  const optional = new Set(course1.flatMap(Object.keys));
  const sectionKeys = new Set(course1.flatMap((lesson) => lesson.sections.flatMap(Object.keys)));
  const lingo = new Set(ACADEMY_LINGO.map((entry) => entry.slug));
  assert.equal(Object.keys(COURSE2_LESSON_CONTENT).length, 20);
  for (const meta of COURSE2_LESSONS) {
    const lesson = COURSE2_LESSON_CONTENT[meta.id];
    assert.ok(lesson, meta.id);
    assert.equal(lesson.id, meta.id);
    assert.deepEqual(Object.keys(lesson).filter((k) => required.includes(k)).sort(), required, meta.id);
    for (const key of Object.keys(lesson)) assert.ok(optional.has(key), `${meta.id} has unknown key ${key}`);
    assert.equal(lesson.headline, meta.title);
    assert.ok(lesson.sections.length >= 3);
    for (const section of lesson.sections) {
      for (const key of Object.keys(section)) assert.ok(sectionKeys.has(key), `${meta.id} section key ${key}`);
      assert.ok(section.paragraphs.length >= 1, `${meta.id} ${section.heading} needs a paragraph`);
    }
    assert.equal(lesson.keyTakeaways.length, 3);
    assert.ok(lesson.mythBuster.myth && lesson.mythBuster.truth);
    for (const slug of lesson.lingoSlugs) assert.ok(lingo.has(slug), `${meta.id} unknown lingo ${slug}`);
    const { quickCheck: q, transferExample: t } = lesson;
    assert.equal(q.options.length, 3);
    assert.ok(Number.isInteger(q.answerIndex) && q.options[q.answerIndex]);
    assert.ok(q.feedback);
    assert.equal(t.options.length, 2);
    assert.ok(Number.isInteger(t.answerIndex) && t.options[t.answerIndex] && t.explanation && t.retryExample);
    for (const link of lesson.actionLinks || []) assert.match(link.href, /^\/(hub|tools)\//);
    const pages = buildLessonReaderPages(lesson);
    assert.equal(pages.at(-1).kind, 'check');
    assert.equal(pages.at(-2).kind, 'practice');
    assert.deepEqual(course2Server.course2ReaderPages(meta.id), pages);
  }
});

test('every action link in Course 2 points to a page that exists', () => {
  for (const lesson of Object.values(COURSE2_LESSON_CONTENT)) {
    for (const { href } of lesson.actionLinks || []) {
      const base = path.join(ROOT, 'pages', href);
      assert.ok(fs.existsSync(base + '.js') || fs.existsSync(path.join(base, 'index.js')), `${lesson.id}: ${href}`);
    }
  }
});

// ─── 3. Question integrity ──────────────────────────────────────────────────

test('Course 2 bank: 4 units x 10 plus a 20-question final, unique ids, valid keys, linked lessons', () => {
  assert.deepEqual(Object.keys(COURSE2_UNIT_QUIZ_BANKS), COURSE2_UNITS.map((unit) => unit.quizId));
  for (const questions of Object.values(COURSE2_UNIT_QUIZ_BANKS)) assert.equal(questions.length, 10);
  assert.equal(COURSE2_FINAL_EXAM_QUESTIONS.length, 20);
  assert.equal(ALL_COURSE2_QUESTIONS.length, 60);
  assert.equal(new Set(ALL_COURSE2_QUESTIONS.map((q) => q.id)).size, 60);
  assert.equal(new Set(ALL_COURSE2_QUESTIONS.map((q) => q.prompt)).size, 60, 'final exam prompts must differ from quiz prompts');
  const course1Ids = new Set(ALL_ACADEMY_QUESTIONS.map((q) => q.id));
  for (const q of ALL_COURSE2_QUESTIONS) {
    assert.ok(!course1Ids.has(q.id), q.id);
    assert.deepEqual(q.options.map((o) => o.id), ['a', 'b', 'c', 'd'], q.id);
    assert.equal(new Set(q.options.map((o) => o.label.trim().toLowerCase())).size, 4, `${q.id} repeats an option`);
    const key = q.options.find((o) => o.id === q.correctOptionId);
    assert.ok(key, `${q.id} key missing`);
    assert.ok(!q.prompt.toLowerCase().includes(key.label.toLowerCase()) || key.label.length <= 3, `${q.id} prompt leaks its answer`);
    assert.ok(q.explanation && q.conceptTag && q.category);
    assert.ok(isCourse2LessonId(q.reviewLessonId), q.id);
    assert.doesNotMatch(JSON.stringify(q), /NaN|undefined|Infinity|[–—]/, q.id);
  }
  // Unit quizzes review only their own unit, two questions per lesson; the final covers each unit five times.
  for (const unit of COURSE2_UNITS) {
    const reviewed = COURSE2_UNIT_QUIZ_BANKS[unit.quizId].map((q) => q.reviewLessonId);
    for (const lesson of unit.lessons) assert.equal(reviewed.filter((id) => id === lesson.id).length, 2, lesson.id);
    assert.equal(COURSE2_FINAL_EXAM_QUESTIONS.filter((q) => q.reviewLessonId.startsWith(`lesson-c2-${unit.letter.toLowerCase()}-`)).length, 5);
  }
});

test('Course 2 graded keys are recomputed, balanced and not guessable from option length', () => {
  const byId = Object.fromEntries(ALL_COURSE2_QUESTIONS.map((q) => [q.id, q]));
  const key = (id) => byId[id].options.find((o) => o.id === byId[id].correctOptionId).label;
  assert.equal(key('c2a-q1'), '20 buy-ins');
  assert.equal(key('c2a-q2'), `About ${pokerMath.num(course2Math.bankrollForRiskOfRuin(5, 80, 0.01) / 100)}`);
  assert.equal(key('c2a-q3'), '22.5');
  assert.equal(key('c2a-q5'), '5');
  assert.equal(key('c2a-q7'), '5');
  assert.equal(key('c2a-q8'), pokerMath.num(200 / 9));
  assert.equal(key('c2b-q1'), '77');
  assert.equal(key('c2b-q3'), '16');
  assert.equal(key('c2b-q4'), '21');
  assert.equal(key('c2c-q1'), '6');
  assert.equal(key('c2c-q6'), pokerMath.pct(10000 / 26500));
  assert.equal(key('c2c-q7'), '60');
  assert.equal(key('c2c-q9'), '7');
  assert.equal(key('c2c-q10'), pokerMath.pct(1 - (32 / 45) * (31 / 44)));
  assert.equal(key('c2d-q5'), '2 hours');
  assert.equal(key('c2f-q2'), pokerMath.pct(0.85 ** 20));
  assert.equal(key('c2f-q3'), pokerMath.pct(12 / 112));
  assert.equal(key('c2f-q4'), '15');
  assert.equal(key('c2f-q6'), '3');
  assert.equal(key('c2f-q8'), '27');
  assert.equal(key('c2f-q13'), '22');
  assert.equal(key('c2f-q14'), '270,725');
  assert.equal(key('c2f-q15'), '45');

  const counts = { a: 0, b: 0, c: 0, d: 0 };
  for (const q of ALL_COURSE2_QUESTIONS) counts[q.correctOptionId] += 1;
  assert.ok(Object.values(counts).every((n) => n / 60 < 0.28), JSON.stringify(counts));
  function lengthGuessRates(questions, measure) {
    const hits = [0, 0, 0, 0];
    for (const q of questions) {
      const lengths = q.options.map((o) => measure(o.label));
      const answer = lengths[q.options.findIndex((o) => o.id === q.correctOptionId)];
      const tied = lengths.filter((n) => n === answer).length;
      [...lengths].sort((x, y) => x - y).forEach((n, i) => { if (n === answer) hits[i] += 1 / tied; });
    }
    return hits.map((hit) => hit / questions.length);
  }
  const units = Object.values(COURSE2_UNIT_QUIZ_BANKS).flat();
  for (const [bank, cap] of [[ALL_COURSE2_QUESTIONS, 0.3], [units, 0.33], [COURSE2_FINAL_EXAM_QUESTIONS, 0.36]]) {
    for (const measure of [(s) => s.length, (s) => s.trim().split(/\s+/).length]) {
      const rates = lengthGuessRates(bank, measure);
      assert.ok(rates.every((rate) => rate <= cap), String(rates));
    }
  }
});

test('Course 2 questions reach the browser blind, and the release digest is pinned', () => {
  for (const q of ALL_COURSE2_QUESTIONS) {
    const safe = academyEngineMod.sanitizeQuestionForClient(q, 'learner-1');
    assert.equal(safe.correctOptionId, undefined);
    assert.equal(safe.explanation, undefined);
    assert.equal(safe.conceptTag, undefined);
    assert.equal(safe.visual?.caption, undefined);
    assert.equal(safe.versionId, q.versionId);
    assert.ok(q.versionId.startsWith(`${q.id}@`));
  }
  const manifest = ALL_COURSE2_QUESTIONS.map((q) => [q.id, q.versionId, q.correctOptionId, q.visual, q.explanation]);
  const releaseDigests = {
    'academy-course2-2026-12-27-v1': '95a23601f30755bbc2463eb7695e7cc45070ea9d19f05874703c84b211fc5907',
    'academy-course2-2026-12-09-v1': 'a3ae358c6f33558a405ded1dbacb5d34bc932bc535e29e3e5ecaf81e2cfafcd5',
    'academy-course2-2026-12-10-v1': '72973948e2757728ffdac86996e4cf0e15ddefcf155ebe5f6b25dda73e66543c',
  };
  assert.equal(createHash('sha256').update(JSON.stringify(manifest)).digest('hex'), releaseDigests[COURSE2_QUESTION_BANK_VERSION]);
});

// ─── Test harness: a small Supabase-shaped database and the API module ──────

function createDb(initial = {}, { rpcMissing = false } = {}) {
  let nextId = 1;
  const state = {
    academy_enrollments: [...(initial.academy_enrollments || [])],
    academy_lesson_progress: [...(initial.academy_lesson_progress || [])],
    academy_review_queue: [...(initial.academy_review_queue || [])],
    academy_assessment_attempts: [...(initial.academy_assessment_attempts || [])],
    academy_milestones: [...(initial.academy_milestones || [])],
  };
  const calls = { rpc: [], award: [] };
  function from(table) {
    const rows = state[table];
    const filters = [];
    let action = 'select';
    let payload = null;
    let options = {};
    let limit = null;
    let order = null;
    const run = (single) => {
      if (action === 'insert') {
        const item = { id: payload.id || `${table}-${nextId++}`, ...payload };
        if (rows.some((r) => r.id === item.id)) return { data: null, error: { code: '23505' } };
        rows.push(item);
        return { data: single ? { ...item } : [item], error: null };
      }
      if (action === 'upsert') {
        const cols = String(options.onConflict || '').split(',').filter(Boolean);
        const written = [];
        for (const item of Array.isArray(payload) ? payload : [payload]) {
          const existing = rows.find((r) => cols.every((c) => r[c] === item[c]));
          if (existing && options.ignoreDuplicates) continue;
          if (existing) Object.assign(existing, item);
          else rows.push({ id: `${table}-${nextId++}`, ...item });
          written.push(item);
        }
        return { data: written, error: null };
      }
      const matched = rows.filter((r) => filters.every((f) => f(r)));
      if (action === 'update') {
        for (const r of matched) Object.assign(r, payload);
        return { data: matched, error: null };
      }
      let out = matched.map((r) => ({ ...r }));
      if (order) out.sort((x, y) => (order.asc ? 1 : -1) * String(x[order.col]).localeCompare(String(y[order.col])));
      if (limit != null) out = out.slice(0, limit);
      return { data: single ? out[0] ?? null : out, error: null };
    };
    const builder = {
      select() { return builder; },
      insert(p) { action = 'insert'; payload = p; return builder; },
      upsert(p, o = {}) { action = 'upsert'; payload = p; options = o; return builder; },
      update(p) { action = 'update'; payload = p; return builder; },
      eq(col, v) { filters.push((r) => r[col] === v); return builder; },
      is(col, v) { filters.push((r) => r[col] === v); return builder; },
      lte(col, v) { filters.push((r) => r[col] <= v); return builder; },
      in(col, vs) { filters.push((r) => vs.includes(r[col])); return builder; },
      order(col, o = {}) { order = { col, asc: o.ascending !== false }; return builder; },
      limit(n) { limit = n; return builder; },
      maybeSingle() { return Promise.resolve(run(true)); },
      then(resolve, reject) { return Promise.resolve(run(false)).then(resolve, reject); },
    };
    return builder;
  }
  async function rpc(name, params) {
    calls.rpc.push({ name, params });
    if (name !== 'record_academy_course2_milestone') throw new Error(`unexpected rpc ${name}`);
    if (rpcMissing) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
    const attempt = state.academy_assessment_attempts.find((a) => a.id === params.p_attempt_id && a.user_id === params.p_user_id && a.passed);
    if (!attempt || params.p_milestone_key !== curriculum2.course2MilestoneKey(attempt.target_id)) {
      return { data: null, error: { code: '22023', message: 'Course 2 reward requires its recorded qualifying attempt' } };
    }
    if (state.academy_milestones.some((m) => m.user_id === params.p_user_id && m.milestone_key === params.p_milestone_key)) return { data: false, error: null };
    state.academy_milestones.push({ id: `m-${nextId++}`, user_id: params.p_user_id, milestone_key: params.p_milestone_key,
      badge_slug: params.p_badge_slug, diamonds_awarded: params.p_diamonds_awarded, award_reason: params.p_award_reason });
    return { data: true, error: null };
  }
  return { from, rpc, state, calls, setRpcMissing(v) { rpcMissing = v; } };
}

function loadAcademyApi(rel) {
  const absPath = path.join(ROOT, rel);
  const out = ts.transpileModule(read(rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }, fileName: absPath }).outputText;
  const mod = { exports: {} };
  const localRequire = (spec) => {
    if (spec === './progress.js') return { loadAcademyProgressSnapshot: async () => ({}) };
    // Tests pass deps.supabase; the caller-token client is never built here.
    if (spec.includes('server/callerSupabase')) return { callerSupabase: () => { throw new Error('unmocked caller client'); } };
    if (spec.includes('supabaseServerClient')) return { createClient: () => null };
    if (spec.includes('serverAuth')) return { getServerUserWithFallback: async () => ({ user: null }) };
    if (spec.includes('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } };
    if (spec.includes('trainingApiUtils')) return { withTiming: () => {}, withTrainingQueryTimeout: (p) => p };
    if (spec.includes('apiErrorHandler')) return { reportApiError: () => {} };
    if (spec.includes('awardGuard')) return { safeAward: async () => ({ ok: false, data: null }) };
    if (spec.includes('course2Curriculum')) return curriculum2;
    if (spec.includes('course2Lessons')) return lessons2;
    if (spec.includes('course2QuestionBank')) return bank2;
    if (spec.includes('academyEngine.server')) return academyEngineMod;
    if (spec.includes('course2.server')) return course2Server;
    return createRequire(absPath)(spec);
  };
  new vm.Script(`(function(exports, require, module, __filename, __dirname) {\n${out}\n})`, { filename: absPath })
    .runInThisContext()(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports;
}

const { createCourse2Handler } = loadAcademyApi('pages/api/training/academy/course2.js');
const { createAcademyAssessmentHandler } = loadAcademyApi('pages/api/training/academy/assessment.js');
const { createAcademyGradeHandler } = loadAcademyApi('pages/api/training/academy/grade.js');
const UID = '00000000-0000-4000-8000-0000000000c2';
const GRADUATE = { user_id: UID, graduated_at: '2026-12-01T00:00:00Z', certificate_code: 'SP-Z2H-2026-ABC123', streak_days: 3, best_streak_days: 3, streak_shields: 1, last_activity_date: '2026-12-01' };

function call(handler, { method = 'GET', query = {}, body = {} } = {}) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200, headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.statusCode = code; return this; },
      json(payload) { resolve({ status: this.statusCode, body: payload }); return this; },
    };
    handler({ method, query, body, headers: { authorization: 'Bearer t' } }, res);
  });
}

// Grading needs the attempt GET ?assessment= issues. These suites exercise the
// grader, so a grade body without one takes the attempt that learner would
// have been issued (one per draft submissionId, so a replay keeps it).
const C2_ATTEMPT_SECRET = 'academy-course2-attempt-secret';
function handlerFor(db, extra = {}) {
  const handler = createCourse2Handler({ supabase: db, getUser: async () => ({ user: { id: UID } }), rateLimitFn: () => true,
    attemptSecret: C2_ATTEMPT_SECRET, ...extra });
  const issued = new Map();
  return (req, res) => {
    const body = req.body;
    if (body?.action === 'grade' && !body.attempt && curriculum2.isCourse2AssessmentTarget(body.targetId)) {
      const key = body.submissionId ? `${body.targetId}:${body.submissionId}` : null;
      let token = key && issued.get(key);
      if (!token) {
        token = issueAssessmentAttempt({ secret: C2_ATTEMPT_SECRET, userId: UID, assessmentType: curriculum2.course2AssessmentType(body.targetId),
          targetId: body.targetId, bankVersion: bank2.COURSE2_QUESTION_BANK_VERSION, questions: bank2.getCourse2AssessmentQuestions(body.targetId) }).token;
        if (key) issued.set(key, token);
      }
      return handler({ ...req, body: { ...body, attempt: token } }, res);
    }
    return handler(req, res);
  };
}

async function readLesson(handler, lessonId) {
  const pages = course2Server.course2ReaderPages(lessonId);
  for (let page = 1; page < pages.length; page += 1) {
    const answerIndex = pages[page - 1].question?.answerIndex;
    const r = await call(handler, { method: 'POST', body: { action: 'advance', lessonId, page, ...(answerIndex !== undefined ? { answerIndex } : {}) } });
    assert.equal(r.status, 200, `${lessonId} page ${page}: ${JSON.stringify(r.body)}`);
    assert.equal(r.body.readerPage, page + 1);
    assert.equal(r.body.userId, UID);
  }
  const last = pages.length;
  return call(handler, { method: 'POST', body: { action: 'complete', lessonId, page: last, answerIndex: pages[last - 1].question.answerIndex } });
}

function answersFor(targetId, wrong = 0) {
  return bank2.getCourse2AssessmentQuestions(targetId).map((q, i) => ({
    questionId: q.id, versionId: q.versionId,
    selectedOptionId: i < wrong ? q.options.find((o) => o.id !== q.correctOptionId).id : q.correctOptionId,
  }));
}

// ─── 4. Graduation gate ─────────────────────────────────────────────────────

test('Course 2 is locked until Course 1 graduation, on every route of the API', async () => {
  const db = createDb({ academy_enrollments: [{ user_id: UID, graduated_at: null, certificate_code: null }] });
  const handler = handlerFor(db);
  const snap = await call(handler);
  assert.equal(snap.status, 200);
  assert.equal(snap.body.locked, true);
  assert.equal(snap.body.graduated, false);
  assert.equal(snap.body.unit, undefined);
  for (const query of [{ unit: 'unit-a' }, { assessment: 'c2-unit-a' }]) {
    const r = await call(handler, { query });
    assert.equal(r.status, 403);
    assert.equal(r.body.code, 'ACADEMY_COURSE2_LOCKED');
  }
  for (const body of [{ action: 'advance', lessonId: 'lesson-c2-a-1', page: 1 }, { action: 'grade', targetId: 'c2-unit-a', answers: answersFor('c2-unit-a'), bankVersion: COURSE2_QUESTION_BANK_VERSION }]) {
    const r = await call(handler, { method: 'POST', body });
    assert.equal(r.status, 403);
  }
  assert.equal(db.state.academy_lesson_progress.length, 0);
  assert.equal(db.state.academy_assessment_attempts.length, 0);
  // A graduation date without a certificate is not a graduation.
  assert.equal(curriculum2.isAcademyGraduate({ graduated_at: '2026-12-01' }), false);
  assert.equal(curriculum2.isAcademyGraduate(GRADUATE), true);
  const unauth = await call(createCourse2Handler({ supabase: db, getUser: async () => ({ user: null }), rateLimitFn: () => true }));
  assert.equal(unauth.status, 401);
});

test('a graduate gets the unit text and blind questions, in order only', async () => {
  const db = createDb({ academy_enrollments: [GRADUATE] });
  const handler = handlerFor(db);
  const unit = await call(handler, { query: { unit: 'unit-a' } });
  assert.equal(unit.status, 200);
  assert.equal(unit.body.locked, false);
  assert.deepEqual(Object.keys(unit.body.unit.lessons), COURSE2_UNITS[0].lessons.map((l) => l.id));
  assert.equal(unit.body.next.id, 'lesson-c2-a-1');
  const early = await call(handler, { query: { assessment: 'c2-unit-a' } });
  assert.equal(early.status, 409);
  const outOfOrder = await call(handler, { method: 'POST', body: { action: 'advance', lessonId: 'lesson-c2-a-2', page: 1 } });
  assert.equal(outOfOrder.status, 409);
});

// ─── 5. Reader checkpoint ───────────────────────────────────────────────────

test('the reader checkpoint saves Course 2 pages in order and completes only from the last page', async () => {
  const db = createDb({ academy_enrollments: [GRADUATE] });
  const handler = handlerFor(db);
  const pages = course2Server.course2ReaderPages('lesson-c2-a-1');
  const skip = await call(handler, { method: 'POST', body: { action: 'advance', lessonId: 'lesson-c2-a-1', page: 3 } });
  assert.equal(skip.status, 409);
  const early = await call(handler, { method: 'POST', body: { action: 'complete', lessonId: 'lesson-c2-a-1', page: 1 } });
  assert.equal(early.status, 409);
  const done = await readLesson(handler, 'lesson-c2-a-1');
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(done.body.completed, true);
  assert.deepEqual(done.body.completedLessonIds, ['lesson-c2-a-1']);
  const row = db.state.academy_lesson_progress[0];
  assert.deepEqual([row.lesson_id, row.phase_id, row.course_id, row.status, row.reader_page], ['lesson-c2-a-1', 'course-2', 'c2-unit-a', 'completed', pages.length]);
  // A wrong quick-check answer on the next lesson is refused.
  const next = course2Server.course2ReaderPages('lesson-c2-a-2');
  for (let page = 1; page < next.length - 1; page += 1) {
    const answerIndex = next[page - 1].question?.answerIndex;
    await call(handler, { method: 'POST', body: { action: 'advance', lessonId: 'lesson-c2-a-2', page, ...(answerIndex !== undefined ? { answerIndex } : {}) } });
  }
  const practice = next[next.length - 2].question;
  const wrong = await call(handler, { method: 'POST', body: { action: 'advance', lessonId: 'lesson-c2-a-2', page: next.length - 1, answerIndex: 1 - practice.answerIndex } });
  assert.equal(wrong.status, 422);
});

// ─── 6. Rewards: server-resolved, once per target, pending without the RPC ──

async function completeUnitA(handler) {
  for (const lesson of COURSE2_UNITS[0].lessons) {
    const r = await readLesson(handler, lesson.id);
    assert.equal(r.status, 200, lesson.id);
  }
}

test('Course 2 misses flow from grading through the due warm-up and back to the right lesson', async () => {
  const db = createDb({ academy_enrollments: [GRADUATE] });
  const handler = handlerFor(db);
  await completeUnitA(handler);
  const body = { action: 'grade', targetId: 'c2-unit-a', answers: answersFor('c2-unit-a', 1),
    bankVersion: COURSE2_QUESTION_BANK_VERSION, submissionId: 'miss-one' };
  assert.equal((await call(handler, { method: 'POST', body })).status, 200);
  const [card] = db.state.academy_review_queue;
  assert.equal(db.state.academy_review_queue.length, 1);
  const expected = ALL_COURSE2_QUESTIONS.find((item) => item.id === card.question_id);
  assert.equal(card.review_lesson_id, expected.reviewLessonId);
  assert.equal(card.user_id, UID);
  assert.equal(card.target_id, 'c2-unit-a');
  assert.equal(card.miss_count, 1);
  assert.equal(Date.parse(card.next_review_at) - Date.parse(card.updated_at), 86400_000);
  assert.equal((await call(handler, { method: 'POST', body })).status, 200);
  assert.equal(card.miss_count, 1, 'a replay does not add a second miss');

  const deps = { supabase: db, getUser: async () => ({ user: { id: UID } }), rateLimitFn: () => true };
  const assessment = createAcademyAssessmentHandler(deps);
  const warmup = createAcademyGradeHandler(deps);
  const query = { type: 'warmup', targetId: 'mistake-vault' };
  assert.equal((await call(assessment, { query })).body.totalQuestions, 0);
  card.next_review_at = '2020-01-01T00:00:00.000Z';
  const offered = await call(assessment, { query });
  assert.equal(offered.status, 200);
  assert.deepEqual(offered.body.questions.map((q) => q.id), [expected.id]);
  assert.equal(offered.body.questions[0].correctOptionId, undefined);
  const answer = { questionId: expected.id, selectedOptionId: expected.correctOptionId };
  const older = Array.from({ length: 401 }, (_, i) => ({
    user_id: UID, question_id: `older-${i}`, updated_at: card.updated_at, mastered_at: card.updated_at,
  }));
  db.state.academy_review_queue.unshift(...older);
  const submit = (a) => call(warmup, { method: 'POST', body: { assessmentType: 'warmup', answers: [a] } });
  assert.equal((await submit({ ...answer, questionId: ALL_COURSE2_QUESTIONS[1].id })).status, 403);
  const result = await submit(answer);
  assert.equal(result.status, 200);
  assert.equal(result.body.graded.scorePct, 100);
  assert.equal(result.body.graded.conceptBreakdown[0].courseHref, course2LessonHref(expected.reviewLessonId));
  assert.equal(card.leitner_box, 2);
  assert.equal(card.target_id, 'c2-unit-a');
  assert.equal(db.state.academy_review_queue.length, older.length + 1);
  assert.equal((await call(handler, { method: 'POST', body })).status, 200);
  assert.equal(card.leitner_box, 2, 'an older quiz replay preserves completed review');

  card.mastered_at = card.updated_at;
  card.leitner_box = 4;
  card.updated_at = '2020-01-01T00:00:00.000Z';
  const second = await call(handler, { method: 'POST', body: { ...body, submissionId: 'new-miss' } });
  assert.equal(second.status, 200);
  assert.equal(card.miss_count, 2);
  assert.equal(card.leitner_box, 1);
  assert.equal(card.mastered_at, null, 'a new missed question can re-enter practice');
});

test('a unit quiz pass pays its catalog reward once, through award_diamonds_v2, by target', async () => {
  const db = createDb({ academy_enrollments: [GRADUATE] });
  const awards = [];
  const safeAwardFn = async (_db, params) => { awards.push(params); return { ok: true, data: { awarded: 5, reason: 'ok' } }; };
  const handler = handlerFor(db, { safeAwardFn, serviceRoleConfigured: true });
  await completeUnitA(handler);
  const fail = await call(handler, { method: 'POST', body: { action: 'grade', targetId: 'c2-unit-a', answers: answersFor('c2-unit-a', 3), bankVersion: COURSE2_QUESTION_BANK_VERSION } });
  assert.equal(fail.status, 200);
  assert.equal(fail.body.graded.passed, false);
  assert.deepEqual(fail.body.rewardsAwarded, []);
  assert.equal(awards.length, 0);
  const pass = await call(handler, { method: 'POST', body: { action: 'grade', targetId: 'c2-unit-a', answers: answersFor('c2-unit-a'), bankVersion: COURSE2_QUESTION_BANK_VERSION, submissionId: 'first-pass' } });
  assert.equal(pass.status, 200, JSON.stringify(pass.body));
  assert.equal(pass.body.graded.passed, true);
  assert.equal(pass.body.rewardsAwarded[0].diamondsAwarded, 5);
  assert.deepEqual(awards.map((a) => [a.p_action_key, a.p_reference_id, a.p_target_id]),
    [['academy_course2_unit_complete', `academy_course2_unit_complete:c2-unit-a:${UID}`, 'c2-unit-a']]);
  assert.equal(Object.hasOwn(awards[0], 'p_amount'), false, 'the amount is resolved by the catalog, never sent');
  assert.equal(pass.body.next.id, 'lesson-c2-b-1');
  assert.equal(pass.body.diamondsEarned, 5);
  const attempt = db.state.academy_assessment_attempts.find((a) => a.passed);
  assert.deepEqual([attempt.assessment_type, attempt.target_id], ['course_quiz', 'c2-unit-a']);
  // A retake passes again but pays nothing more.
  const again = await call(handler, { method: 'POST', body: { action: 'grade', targetId: 'c2-unit-a', answers: answersFor('c2-unit-a'), bankVersion: COURSE2_QUESTION_BANK_VERSION } });
  assert.equal(again.body.rewardsAwarded[0].awardReason, 'already_awarded');
  assert.equal(awards.length, 1);
  assert.equal(db.state.academy_milestones.length, 1);
  assert.equal(course2RewardText(pass.body.rewardsAwarded[0]), '+5 Diamonds: Course 2 Unit Quiz Passed');
  // A replayed submission is idempotent.
  const replay = await call(handler, { method: 'POST', body: { action: 'grade', targetId: 'c2-unit-a', answers: answersFor('c2-unit-a'), bankVersion: COURSE2_QUESTION_BANK_VERSION, submissionId: 'first-pass' } });
  assert.equal(replay.status, 200);
  assert.equal(db.state.academy_assessment_attempts.filter((a) => a.passed).length, 2);
});

test('without the receipt RPC a pass is pending (never a 500), and the next pass pays it', async () => {
  const db = createDb({ academy_enrollments: [GRADUATE] }, { rpcMissing: true });
  const awards = [];
  const safeAwardFn = async (_db, params) => { awards.push(params); return { ok: true, data: { awarded: 5, reason: 'ok' } }; };
  const handler = handlerFor(db, { safeAwardFn, serviceRoleConfigured: true });
  await completeUnitA(handler);
  const pending = await call(handler, { method: 'POST', body: { action: 'grade', targetId: 'c2-unit-a', answers: answersFor('c2-unit-a'), bankVersion: COURSE2_QUESTION_BANK_VERSION } });
  assert.equal(pending.status, 200);
  assert.equal(pending.body.graded.passed, true);
  assert.deepEqual(pending.body.rewardsAwarded.map((r) => [r.awardReason, r.diamondsAwarded]), [['pending', 0]]);
  assert.equal(awards.length, 0, 'no Diamond moves without a receipt');
  assert.match(course2RewardText(pending.body.rewardsAwarded[0]), /Pending/);
  // The catalog row missing: the receipt is recorded at zero and the next pass pays.
  db.setRpcMissing(false);
  const catalogMissing = handlerFor(db, { safeAwardFn: async () => ({ ok: false, data: null, migrationMissing: true }), serviceRoleConfigured: true });
  const noCatalog = await call(catalogMissing, { method: 'POST', body: { action: 'grade', targetId: 'c2-unit-a', answers: answersFor('c2-unit-a'), bankVersion: COURSE2_QUESTION_BANK_VERSION } });
  assert.deepEqual(noCatalog.body.rewardsAwarded.map((r) => [r.awardReason, r.diamondsAwarded]), [['catalog_pending', 0]]);
  assert.equal(db.state.academy_milestones[0].diamonds_awarded, 0);
  const paid = await call(handler, { method: 'POST', body: { action: 'grade', targetId: 'c2-unit-a', answers: answersFor('c2-unit-a'), bankVersion: COURSE2_QUESTION_BANK_VERSION } });
  assert.equal(paid.body.rewardsAwarded[0].diamondsAwarded, 5);
  assert.equal(db.state.academy_milestones[0].diamonds_awarded, 5);
  assert.equal(awards.length, 1);
});

test('grading refuses stale banks, partial answers and the final exam before the units', async () => {
  const db = createDb({ academy_enrollments: [GRADUATE] });
  const handler = handlerFor(db);
  await completeUnitA(handler);
  const stale = await call(handler, { method: 'POST', body: { action: 'grade', targetId: 'c2-unit-a', answers: answersFor('c2-unit-a'), bankVersion: 'old' } });
  assert.equal(stale.status, 409);
  const partial = await call(handler, { method: 'POST', body: { action: 'grade', targetId: 'c2-unit-a', answers: answersFor('c2-unit-a').slice(0, 9), bankVersion: COURSE2_QUESTION_BANK_VERSION } });
  assert.equal(partial.status, 422);
  const final = await call(handler, { method: 'POST', body: { action: 'grade', targetId: COURSE2_FINAL_EXAM_ID, answers: answersFor(COURSE2_FINAL_EXAM_ID), bankVersion: COURSE2_QUESTION_BANK_VERSION } });
  assert.equal(final.status, 409);
  const blind = await call(handler, { query: { assessment: 'c2-unit-a' } });
  assert.equal(blind.status, 200);
  assert.equal(blind.body.assessment.questions.length, 10);
  assert.ok(blind.body.assessment.questions.every((q) => q.correctOptionId === undefined && q.explanation === undefined));
});

test('the final exam is a phase_exam attempt at 85% and pays the final reward', async () => {
  const passed = (target, type) => ({ id: `att-${target}`, user_id: UID, assessment_type: type, target_id: target, passed: true,
    score_pct: 100, correct_count: 10, total_count: 10, graded_at: '2026-12-09T00:00:00Z' });
  const db = createDb({
    academy_enrollments: [GRADUATE],
    academy_lesson_progress: COURSE2_LESSONS.map((l) => ({ id: `p-${l.id}`, user_id: UID, lesson_id: l.id, phase_id: 'course-2', course_id: l.quizId, status: 'completed', reader_page: 9 })),
    academy_assessment_attempts: COURSE2_UNITS.map((u) => passed(u.quizId, 'course_quiz')),
  });
  const awards = [];
  const handler = handlerFor(db, { safeAwardFn: async (_db, p) => { awards.push(p); return { ok: true, data: { awarded: 50, reason: 'ok' } }; }, serviceRoleConfigured: true });
  const nearMiss = await call(handler, { method: 'POST', body: { action: 'grade', targetId: COURSE2_FINAL_EXAM_ID, answers: answersFor(COURSE2_FINAL_EXAM_ID, 4), bankVersion: COURSE2_QUESTION_BANK_VERSION } });
  assert.equal(nearMiss.body.graded.scorePct, 80);
  assert.equal(nearMiss.body.graded.passed, false);
  assert.equal(db.state.academy_review_queue.filter((r) => r.target_id === COURSE2_FINAL_EXAM_ID).length, 4);
  const pass = await call(handler, { method: 'POST', body: { action: 'grade', targetId: COURSE2_FINAL_EXAM_ID, answers: answersFor(COURSE2_FINAL_EXAM_ID, 3), bankVersion: COURSE2_QUESTION_BANK_VERSION } });
  assert.equal(pass.body.graded.passed, true);
  assert.equal(pass.body.finalPassed, true);
  assert.deepEqual(awards.map((a) => a.p_reference_id), [`academy_course2_final_complete:c2-final:${UID}`]);
  assert.equal(db.state.academy_assessment_attempts.at(-1).assessment_type, 'phase_exam');
});

// ─── 7. Rewards ladder, catalog and migration agree ─────────────────────────

test('Course 2 rewards: curriculum, diamondRewards.js and the migration rows agree, 70 in total', () => {
  const sql = read('supabase/migrations/20261209234217_academy_course2_rewards.sql');
  for (const reward of Object.values(COURSE2_REWARDS)) {
    const entry = REWARDS[reward.actionKey];
    assert.equal(entry?.diamonds, reward.diamonds);
    assert.equal(entry.serverOnly, true);
    assert.equal(entry.countsTowardDailyCap, false);
    assert.match(sql, new RegExp(`\\('${reward.actionKey}',\\s*${reward.diamonds},`));
    assert.match(sql, new RegExp(`p_badge_slug = '${reward.badgeSlug}'`));
  }
  assert.deepEqual(course2DiamondRewardTotal(), { units: 20, final: 50, total: 70 });
  assert.match(sql, /^-- TIER:/m);
  assert.match(sql, /^BEGIN;$/m);
  assert.match(sql, /^COMMIT;$/m);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.record_academy_course2_milestone\([^)]*\)\s+FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.record_academy_course2_milestone\([^)]*\)\s+TO service_role;/);
  assert.match(sql, /e\.graduated_at IS NOT NULL AND e\.certificate_code IS NOT NULL/);
  assert.match(sql, /RAISE EXCEPTION 'post-apply failed/);
});

// ─── 8. Routing and UI wiring ───────────────────────────────────────────────

test('routes, reader, exam runner and the Academy entries are wired', () => {
  assert.equal(course2LessonHref('lesson-c2-b-3'), '/hub/training/academy/course-2/unit-b?lesson=lesson-c2-b-3');
  assert.equal(COURSE2_UNITS[2].quizHref, '/hub/training/academy/course-2/exam/c2-unit-c');
  for (const rel of ['pages/hub/training/academy/course-2/index.js', 'pages/hub/training/academy/course-2/[unitId].js',
    'pages/hub/training/academy/course-2/exam/[examId].js', 'pages/api/training/academy/course2.js']) assert.ok(fs.existsSync(path.join(ROOT, rel)), rel);
  const reader = read('pages/hub/training/academy/course-2/[unitId].js');
  assert.match(reader, /<LessonCanvas[\s\S]*progressEndpoint=\{COURSE2_ENDPOINT\}/);
  const canvas = read('src/components/training/academy/LessonCanvas.jsx');
  assert.match(canvas, /\.\.\.\(progressEndpoint \? \{ endpoint: progressEndpoint \} : \{\}\)/);
  const hook = read('src/components/training/academy/useLessonReaderProgress.js');
  assert.match(hook, /const DEFAULT_ENDPOINT = '\/api\/training\/academy\/lesson-complete';/);
  assert.match(hook, /endpoint = DEFAULT_ENDPOINT/);
  const exam = read('pages/hub/training/academy/course-2/exam/[examId].js');
  assert.match(exam, /action: 'grade'/);
  assert.match(exam, /aria-pressed=\{answers\[question\.id\] === opt\.id\}/);
  assert.doesNotMatch(exam, /correctOptionId[^)]*answers\[/);
  const home = read('pages/hub/training/academy/index.js');
  assert.match(home, /<Course2EntryCard[\s\S]*graduated=\{Boolean\(progress\?\.course2\?\.graduated\)\}/);
  const roadmap = read('src/components/training/academy/PostGraduationRoadmapCard.jsx');
  assert.match(roadmap, /<Course2EntryCard /);
  // The static course-2 folder owns its URLs, so Course 1's [phaseId] route never sees them.
  assert.ok(!fs.existsSync(path.join(ROOT, 'pages/hub/training/academy/course-2.js')));
});

test('the entry card sends graduates to their next step and everyone else to the capstone', () => {
  assert.match(read('src/components/training/academy/Course2EntryCard.jsx'), /const action = course2EntryAction\(\{ graduated, summary \}\);/);
  assert.deepEqual(course2EntryAction({ graduated: false }), { href: '/hub/training/academy/exam/capstone', label: 'Graduate From Course 1 To Unlock' });
  assert.deepEqual(course2EntryAction({ graduated: true, summary: { next: { href: '/x' }, completedLessonsCount: 2 } }), { href: '/x', label: 'Continue Course 2' });
  assert.equal(course2EntryAction({ graduated: true, summary: null }).label, 'Start Course 2');
  assert.equal(course2EntryAction({ graduated: true, summary: { finalPassed: true } }).label, 'Review Course 2');
  const order = course2Order([], []);
  assert.equal(order.next.href, course2LessonHref('lesson-c2-a-1'));
  const afterUnitA = course2Order(COURSE2_UNITS[0].lessons.map((l) => l.id), []);
  assert.equal(afterUnitA.next.id, 'c2-unit-a');
  assert.equal(afterUnitA.canTakeAssessment('c2-unit-b'), false);
});

// ─── 9. Course 1 is unchanged and never counts Course 2 ─────────────────────

test('Course 1 pins are unchanged by Course 2', () => {
  assert.equal(ALL_LESSONS.length, 100);
  assert.equal(LESSON_SLOTS.length, 100);
  assert.ok(LESSON_SLOTS.every((slot) => !isCourse2LessonId(slot.id)));
  assert.equal(ALL_ACADEMY_QUESTIONS.length, 316);
  assert.equal(ACADEMY_QUESTION_BANK_VERSION, 'academy-official-2026-12-28-v1');
  assert.equal(academyDiamondRewardTotal().total, 485);
  assert.equal(Object.keys(ALL_LESSON_CONTENT).length, 100);
  assert.ok(Object.keys(ALL_LESSON_CONTENT).every((id) => !isCourse2LessonId(id)));
  // Course 1 filters never match Course 2 ids.
  for (const target of ['c2-unit-a', 'c2-final']) {
    assert.doesNotMatch(target, /^course-[1-5]-[1-4]$|^phase-[1-5]$|^capstone$|^(course-|phase-)/);
  }
  assert.doesNotMatch('lesson-c2-a-1', /lesson-[1-5]-[1-4]-[1-5]/);
  // A future Course 1 remap migration checks only Course 1 rows.
  const sql = lessonSlotRemapSql([{ oldId: 'lesson-1-1-1', newId: 'lesson-1-1-2', topic: 'x' }]);
  assert.match(sql, /lesson_id ~ '\^lesson-\[1-5\]-\[1-4\]-\[1-5\]\$'/);
});

test('Course 1 progress leaves Course 2 rows out of its counts, scores and Diamond ladder', () => {
  const progress = read('pages/api/training/academy/progress.js');
  assert.match(progress, /const lessonRows = allLessonRows\.filter\(\(r\) => !isCourse2LessonId\(r\.lesson_id\)\);/);
  assert.match(progress, /const milestoneRows = \(milestonesRes\.data \|\| \[\]\)\.filter\(\(r\) => !isCourse2MilestoneKey\(r\.milestone_key\)\);/);
  assert.match(progress, /const coreAttempts = \(coreAttemptsRes\.data \|\| \[\]\)\.filter\(\(row\) => !isCourse2Attempt\(row\)\);/);
  assert.match(progress, /milestones: milestoneRows,/);
  assert.match(progress, /course2,\n/);
  assert.doesNotMatch(progress, /milestonesRes\.data \|\| \[\],\n\s+snapshotNow/);
  const summary = summarizeCourse2Rows({
    lessonRows: [
      { lesson_id: 'lesson-1-1-1', status: 'completed' },
      { lesson_id: 'lesson-c2-a-1', status: 'completed' },
      { lesson_id: 'lesson-c2-a-2', status: 'in_progress', reader_page: 4 },
    ],
    attempts: [
      { assessment_type: 'course_quiz', target_id: 'course-1-1', passed: true, score_pct: 100 },
      { assessment_type: 'course_quiz', target_id: 'c2-unit-a', passed: true, score_pct: 90, correct_count: 9, total_count: 10, graded_at: 'x' },
      { assessment_type: 'phase_exam', target_id: 'c2-unit-b', passed: true, score_pct: 90 },
    ],
    milestones: [{ milestone_key: 'academy_course_complete:course-1-1', diamonds_awarded: 5 }, { milestone_key: 'academy_course2_unit_complete:c2-unit-a', diamonds_awarded: 5 }],
    enrollment: GRADUATE,
  });
  assert.deepEqual(summary.completedLessonIds, ['lesson-c2-a-1']);
  assert.deepEqual(summary.readerPages, { 'lesson-c2-a-2': 4 });
  assert.deepEqual(summary.passedTargets, ['c2-unit-a'], 'a Course 2 target under the wrong type is not a Course 2 attempt');
  assert.equal(summary.diamondsEarned, 5);
  assert.equal(summary.graduated, true);
  assert.equal(curriculum2.isCourse2MilestoneKey('academy_course_complete:course-1-1'), false);
  assert.equal(curriculum2.isCourse2MilestoneKey('academy_course2_final_complete:c2-final'), true);
});
