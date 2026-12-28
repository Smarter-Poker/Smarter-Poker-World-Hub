import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { buildBeginnerAnswer, buildPageAnswer, buildDays31To60Roadmap } from '../src/lib/academy/academyEngine.server.js';
import { ACADEMY_LINGO } from '../src/content/academy/lingo.js';
import { ALL_LESSONS } from '../src/content/academy/curriculum.js';
import { getLessonContent } from '../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSONS } from '../src/content/academy/course2/course2Curriculum.mjs';
import { getCourse2LessonContent } from '../src/content/academy/course2/course2Lessons.mjs';
import { TRAINING_LIBRARY } from '../src/data/TRAINING_LIBRARY.js';
import { reviewedGameId } from '../src/lib/training/trainingReviewCoverage.mjs';

const ask = (question, options) => buildBeginnerAnswer({ question, ...options });
const example = topic => ask('Show me an example hand for: ' + topic).reply;

test('all lesson examples, summaries, traps and practice questions retain the correct course context', () => {
  for (const { id } of [...ALL_LESSONS, ...COURSE2_LESSONS]) {
    const lesson = getLessonContent(id) || getCourse2LessonContent(id);
    const context = { lessonId: id, pageIndex: 0 };
    const worked = ask('Give me an example hand for this page', context);
    assert.ok(worked.reply.includes(lesson.workedExample), id);
    if (getCourse2LessonContent(id)) assert.match(worked.phaseGuard, /Course 2/);
    const quiz = ask('Quiz me on this concept: my lesson', context).reply;
    const check = lesson.quickCheck;
    assert.ok(quiz.includes(check.prompt) && quiz.includes(check.feedback), id);
    assert.ok(quiz.includes('**Answer Key:** **' + String.fromCharCode(65 + check.answerIndex) + '**'), id);
    assert.ok(ask('What is the #1 beginner mistake here?', context).reply.includes(lesson.beginnerTrap), id);
    const summary = ask('Summarize this lesson in 3 simple bullets', context).reply;
    assert.ok(summary.includes(lesson.summary), id);
    assert.equal(summary.split('\n').filter(line => line.startsWith('• ')).length, 3, id);
    const short = ask('Explain in 1 sentence: this lesson', context).reply;
    assert.doesNotMatch(short, /undefined|NaN|\[object Object\]/);
    assert.ok(short.length > 10, id);
  }
});

test('complete glossary names beat partial aliases and generic street filters', () => {
  for (const entry of ACADEMY_LINGO) {
    const { reply } = ask('What is ' + entry.term + '?');
    assert.ok(reply.includes(entry.shortDef) && reply.includes(entry.example), entry.term);
  }
  assert.match(ask('What is a semi-bluff?').reply, /^\*\*Semi-Bluff/);
  assert.match(ask('What beats a flush?').reply, /full house/);
  assert.match(ask('What is a bad beat?').reply, /Bad Beat/);
  assert.match(ask('Why does a bad beat happen?').reply, /Variance/);
  assert.match(ask('How do bluffs and equity denial work?').reply, /deny equity/);
  assert.match(ask('Can I make a flush with one spade in Omaha?').reply, /exactly two/);
  assert.match(ask('Can I play the board with two hole cards in Hold’em?').reply, /zero, one or two/);
});

test('worked examples count folded chips, size bets relative to the pot and avoid guarantees', () => {
  const iso = example('isolation raises');
  assert.ok(iso.includes((10 + 10 + 2 + 1 + 2) + ' chips'));
  assert.match(iso, /folded limper/);
  for (const topic of ['button position', 'c-bet', 'fundamentals']) {
    assert.ok(example(topic).includes(Math.round(2 / 5.5 * 100) + '%'), topic);
  }
  assert.match(example('SPR'), /pot is now 90.*130.*1\.44/);
  assert.match(example('bankroll'), /Three kings/);
  assert.match(example('pot odds'), /9 chances in 46.*19\.6%.*25/);
  for (const topic of ['pot odds', 'SPR', 'bankroll', 'calling station', 'multiway', 'position', 'tournament', 'PLO', 'etiquette', 'kickers', 'fundamentals']) {
    for (const prefix of ['', 'Show me an example hand for: ', 'Quiz me on this concept: ', 'Explain in 1 sentence: ']) {
      const { reply } = ask(prefix + topic);
      assert.doesNotMatch(reply, /undefined|NaN|commits strong|never threatens|print chips|100% safe|never affect|zero pure bluffs/i, topic);
      if (prefix.startsWith('Quiz')) assert.match(reply, /\*\*Answer Key:/);
    }
  }
});

test('reader summaries preserve decimals and optional trailing sentences', () => {
  const answer = buildPageAnswer({ title: 'Sizing', text: 'Sizing. Raise to 2.5 BB. The pot is 5.5 BB. Reassess', pageIndex: 0 });
  assert.equal(answer.reply.split('\n')[1], 'Raise to 2.5 BB. The pot is 5.5 BB. Reassess');
});

test('days 31 through 60 use reviewed drills with matching names and real tools on both paths', () => {
  const active = readFileSync('src/components/training/academy/PostGraduationRoadmapCard.jsx', 'utf8');
  assert.match(active, /buildDays31To60Roadmap\(goalTrack\)/);
  assert.doesNotMatch(active, /DEFAULT_ROADMAPS/);
  for (const goal of ['live_cash', 'home_game', 'online_cash', 'mtt']) {
    const { weeks } = buildDays31To60Roadmap(goal);
    let next = 31;
    for (const week of weeks) {
      const [first,last] = week.days.match(/\d+/g).map(Number);
      assert.equal(first, next);
      next = last + 1;
      assert.ok(reviewedGameId(week.gameId), week.gameId);
      assert.equal(TRAINING_LIBRARY.find(game => game.id === week.gameId)?.name, week.gameLabel);
      assert.ok(['.js', '/index.js'].some(ext => existsSync('pages' + week.toolHref + ext)), week.toolHref);
    }
    assert.equal(next, 61);
  }
  assert.deepEqual(buildDays31To60Roadmap('constructor'), buildDays31To60Roadmap('live_cash'));
});
