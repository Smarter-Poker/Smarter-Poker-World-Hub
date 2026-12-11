/**
 * Poker Academy spaced review of missed questions and practice hands.
 *
 * A miss comes back a day later, then a week later, then further out after
 * each correct review (src/lib/academy/reviewSchedule.mjs, read by
 * nextLeitnerState in academyEngine.server.js). The schedule is stored
 * server-side in academy_review_queue, summarised by the progress API and
 * shown as the Review queue on the Academy home and inside the reader.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { LEITNER_INTERVAL_DAYS, nextLeitnerState } from '../src/lib/academy/academyEngine.server.js';
import {
  REVIEW_INTERVAL_DAYS,
  reviewDueLabel,
  reviewIntervalLabel,
  summarizeReviewSchedule,
} from '../src/lib/academy/reviewSchedule.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const DAY = 86_400_000;
const NOW = new Date('2026-12-11T15:00:00Z');
const daysAfter = (row) => (Date.parse(row.next_review_at) - NOW.getTime()) / DAY;

test('a miss comes back a day later, then a week later, then further out after each correct review', () => {
  assert.deepEqual({ ...REVIEW_INTERVAL_DAYS }, { 1: 1, 2: 7, 3: 21, 4: 60 });
  assert.equal(LEITNER_INTERVAL_DAYS, REVIEW_INTERVAL_DAYS, 'the grader reads the same schedule the UI shows');

  const missed = nextLeitnerState(null, false, NOW);
  assert.equal(missed.leitner_box, 1);
  assert.equal(daysAfter(missed), 1, 'a day later');

  const first = nextLeitnerState(missed, true, NOW);
  assert.equal(first.leitner_box, 2);
  assert.equal(daysAfter(first), 7, 'a week later');

  const second = nextLeitnerState(first, true, NOW);
  assert.equal(second.leitner_box, 3);
  assert.equal(daysAfter(second), 21);

  const third = nextLeitnerState(second, true, NOW);
  assert.equal(third.leitner_box, 4);
  assert.equal(daysAfter(third), 60);

  const mastered = nextLeitnerState(third, true, NOW);
  assert.ok(mastered.mastered_at, 'a correct answer from the last box retires the card');

  const slipped = nextLeitnerState({ ...third, miss_count: 1 }, false, NOW);
  assert.equal(slipped.leitner_box, 1, 'a miss at any box starts again');
  assert.equal(daysAfter(slipped), 1);
  assert.equal(slipped.miss_count, 2);
});

test('the schedule summary buckets cards by when they are due and lists lessons, due first', () => {
  const at = (days) => new Date(NOW.getTime() + days * DAY).toISOString();
  const rows = [
    { question_id: 'q1', review_lesson_id: 'lesson-a', leitner_box: 1, miss_count: 2, next_review_at: at(-1) },
    { question_id: 'q2', review_lesson_id: 'lesson-a', leitner_box: 2, miss_count: 1, next_review_at: at(0.5) },
    { question_id: 'q3', review_lesson_id: 'lesson-b', leitner_box: 2, miss_count: 1, next_review_at: at(3) },
    { question_id: 'q4', review_lesson_id: 'lesson-c', leitner_box: 3, miss_count: 1, next_review_at: at(20) },
    { question_id: 'q5', review_lesson_id: 'lesson-c', leitner_box: 4, miss_count: 1, next_review_at: at(1), mastered_at: at(-2) },
    { question_id: 'q1', review_lesson_id: 'lesson-a', leitner_box: 1, miss_count: 2, next_review_at: at(-1) },
    { question_id: 'q6', review_lesson_id: null, leitner_box: 1, miss_count: 1, next_review_at: null },
  ];
  const titles = { 'lesson-a': 'Spot a Pair', 'lesson-b': 'Find Your Seat', 'lesson-c': 'Read the Flop' };
  const summary = summarizeReviewSchedule(rows, {
    now: NOW, lessonInfo: (id) => (titles[id] ? { title: titles[id], href: `/l/${id}` } : null),
  });
  assert.equal(summary.dueNow, 2, 'an overdue card and a card with no date are due');
  assert.equal(summary.dueTomorrow, 1);
  assert.equal(summary.dueThisWeek, 1);
  assert.equal(summary.later, 1);
  assert.equal(summary.mastered, 1);
  assert.equal(summary.active, 5, 'a duplicated row is counted once');
  assert.equal(summary.nextDueAt, at(0.5));
  assert.deepEqual(summary.intervalsDays, [1, 7, 21, 60]);
  assert.equal(summary.lessons[0].lessonId, 'lesson-a', 'the lesson with a due card is listed first');
  assert.equal(summary.lessons[0].dueNow, 1);
  assert.equal(summary.lessons[0].upcoming, 1);
  assert.equal(summary.lessons[0].href, '/l/lesson-a');
  assert.equal(summary.lessons.find((l) => l.lessonId === null).title, 'Review Core Concept');
  assert.equal(summarizeReviewSchedule([], { now: NOW }).active, 0);
});

test('the queue labels say when a card comes back', () => {
  assert.equal(reviewIntervalLabel(1), '1 Day');
  assert.equal(reviewIntervalLabel(2), '1 Week');
  assert.equal(reviewIntervalLabel(3), '3 Weeks');
  assert.equal(reviewIntervalLabel(4), '2 Months');
  assert.equal(reviewDueLabel(new Date(NOW.getTime() - 1000).toISOString(), NOW), 'Due Now');
  assert.equal(reviewDueLabel(new Date(NOW.getTime() + DAY / 2).toISOString(), NOW), 'Tomorrow');
  assert.equal(reviewDueLabel(new Date(NOW.getTime() + 5 * DAY).toISOString(), NOW), 'In 5 Days');
});

test('the schedule is served by the progress API and shown on the home and in the reader', () => {
  const progress = read('pages/api/training/academy/progress.js');
  assert.match(progress, /summarizeReviewSchedule\(allVaultRows/);
  assert.match(progress, /reviewSchedule,/);
  assert.match(progress, /select\('question_id, concept_tag, review_lesson_id, leitner_box, miss_count, mastered_at, next_review_at'\)/);

  const home = read('pages/hub/training/academy/index.js');
  assert.match(home, /<AcademyReviewQueue schedule=\{progress\.reviewSchedule\}/);
  assert.match(home, /autoStart=\{router\.query\.review === 'start'\}/);

  const reader = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.match(reader, /const AcademyReaderReviewNudge = dynamic\(/, 'the reader loads the review line after paint');
  assert.match(reader, /<AcademyReaderReviewNudge schedule=\{progress\.reviewSchedule\}/);

  const queue = read('src/components/training/academy/AcademyReviewQueue.jsx');
  assert.match(queue, /\?review=start#mistake-vault/);
  const warmup = read('src/components/training/academy/MistakeVaultWarmup.jsx');
  assert.match(warmup, /REVIEW_INTERVAL_DAYS/, 'the warm-up box labels read the same schedule');
  assert.doesNotMatch(warmup, /3d|14d/);
});

test('practice-table mistakes enter the same queue, and the reminder points at it for graduates too', () => {
  const vault = read('src/lib/academy/phasePracticeVault.server.mjs');
  assert.match(vault, /nextLeitnerState/);
  const reminders = read('src/lib/academy/retentionReminders.mjs');
  assert.match(reminders, /A graduate is reminded only about \(b\)/);
  const runner = read('src/lib/academy/retentionReminderRunner.mjs');
  assert.doesNotMatch(runner, /\.is\('graduated_at', null\)/);
});
