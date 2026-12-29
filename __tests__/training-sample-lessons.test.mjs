import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import games from '../src/data/TRAINING_LIBRARY.js';
import { trainingSampleLesson } from '../src/lib/training/trainingSampleLessons.mjs';
import { formatTrainingQuestionPrompt } from '../src/lib/training/formatQuestionPrompt.mjs';
import { questionCardTokens } from '../src/lib/training/questionPresentation.mjs';
import { academyMediaFilename } from '../src/content/academy/videoEdition.mjs';
import { safeAcademyMediaUrl } from '../src/lib/academy/lessonVideoPlayer.mjs';

const clips = JSON.parse(readFileSync(new URL('../src/content/academy/lessonVideos.json', import.meta.url)));
test('every game has a self-contained public example with a real Academy clip and transcript', () => {
  const seen = new Set();
  for (const { id } of games) {
    const sample = trainingSampleLesson(id);
    assert.ok(sample, id);
    assert.equal(sample.choices.length, 2);
    assert.equal(new Set(sample.choices).size, 2);
    assert.ok(sample.choices.includes(sample.answer), id);
    assert.ok(sample.facts.length >= 1);
    for (const text of [sample.principle, sample.question, sample.why, ...sample.facts, ...sample.choices]) {
      assert.ok(formatTrainingQuestionPrompt(text).length, id);
    }
    const clip = clips.find(item => item.slug === sample.clipSlug);
    assert.ok(clip && clip.seconds > 0 && clip.transcript.length > 0, id);
    for (const ext of ['vtt', 'mp4', 'webp']) {
      assert.ok(safeAcademyMediaUrl('/academy/clips/' + academyMediaFilename(clip.slug, ext)));
    }
    seen.add(sample.question);
  }
  assert.ok(seen.size >= 66);
  for (const unknown of ['constructor', '__proto__', '', null, 'cash-999']) {
    assert.equal(trainingSampleLesson(unknown), null);
  }
});

test('the first sample teaches the final pot denominator, including the call', () => {
  const sample = trainingSampleLesson('cash-003');
  const [pot, bet, call] = sample.facts.map(fact => Number(fact.match(/\d+/)[0]));
  assert.equal(sample.answer, (call * 100 / (pot + bet + call)) + '%');
  assert.ok(sample.choices.includes((call * 100 / (pot + bet)).toFixed(1) + '%'));
  assert.match(sample.why, /200.*own call/i);
});

test('the sample board uses real card assets, and the Omaha raise includes the call', () => {
  const board = trainingSampleLesson('cash-022').facts.flatMap(fact => questionCardTokens(fact).flatMap(token => token.cards || []));
  assert.deepEqual(board, ['Ks', '8h', '8c']);
  const sample = trainingSampleLesson('cash-005');
  const [pot, bet, call] = sample.facts.map(fact => Number(fact.match(/\d+/)[0]));
  assert.equal(Number(sample.answer), pot + bet + 2 * call);
});
