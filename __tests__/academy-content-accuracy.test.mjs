import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lessonIdForTopic } from '../src/content/academy/lessonRegistry.mjs';
import { getLessonContent } from '../src/content/academy/lessonsIndex.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('the pause lesson tells a learner where to get help with problem gambling', () => {
  // The lesson is found by topic (lessonRegistry.mjs), wherever it is taught.
  const id = lessonIdForTopic('know-when-to-pause');
  assert.ok(id);
  const { transferExample: _practice, ...authored } = getLessonContent(id);
  const lesson = JSON.stringify(authored);
  assert.match(lesson, /1-800-MY-RESET/);
  assert.match(lesson, /afford to lose/);
  assert.match(lesson, /self-exclusion/);
});

test('corrected question facts stay corrected', () => {
  const bank = read('src/content/academy/questionBank.server.js');
  // Blinds move left, so the Big Blind arrives soon only for a seat to its left.
  assert.match(bank, /two seats to the left of the Big Blind/);
  assert.doesNotMatch(bank, /two seats to the right of the Big Blind/);
  // 9h 6h 2c 4h Jd holds three hearts, not four.
  assert.doesNotMatch(bank, /4-heart board/);
  // Jh Th on 9h 4h 2c Kd also has a gutshot; the nine-out example uses the Ad turn.
  assert.doesNotMatch(bank, /Jh Th on 9h 4h 2c Kd/);
  // A-J on 9-6-3 rainbow with no heart has no backdoor draw.
  assert.doesNotMatch(bank, /Ah Jh \(backdoor equity\)/);
});

test('the Phase 1 wrap-up lists only topics Phase 1 teaches', () => {
  const phase1 = read('src/content/academy/phases/phase1.js');
  assert.doesNotMatch(phase1, /counterfeited two-pair, Odd-Chip Rule/);
});
