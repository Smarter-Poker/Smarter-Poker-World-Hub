import { trainingPortugueseTitle } from '../src/lib/training/trainingPortugueseTitles.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { lessons } from '../src/lib/training/catalogLessons.mjs';
import { TRAINING_LIBRARY } from '../src/data/TRAINING_LIBRARY.js';
import { placementGames, pokerDNA, skillReview, skillLabel, skillId } from '../src/lib/training/skillReview.mjs';

function attempt(id, game, answers) {
  return {
    id, game_id: game, hands_played: answers.length,
    correct_count: answers.filter(Boolean).length,
    hand_history: answers.map((isCorrect, i) => ({
      questionId: 'curated_' + game + '_L1_exercise_' + i + '_v1',
      isCorrect, policyChecksum: 'same-policy', decisionOrdinal: 1,
      answeredAt: new Date(Date.UTC(2026, 9, id, 0, i)).toISOString(),
    })),
  };
}

test('each reviewed exercise slot has a topic and attribution stays within its game', () => {
  const labels = new Set();
  for (const game of Object.keys(lessons)) {
    const [row] = skillReview([attempt(1, game, Array(30).fill(false))]);
    assert.equal(row.game.id, game);
    assert.equal(row.breakdown.distinct, 30);
    assert.deepEqual(row.breakdown.skills.map(s => s.total), [10, 10, 10], game);
    row.breakdown.skills.forEach(s => labels.add(s.name));
  }
  assert.equal(labels.size, 75);
  const other = attempt(1, 'cash-003', [true, true, true, true]);
  ['curated_cash-004_L1_exercise_0_v1', 'curated_cash-003_L1_exercise_1_v2',
    'curated_cash-003_L1_exercise_30_v1', 'no-topic'].forEach((id, i) => {
    other.hand_history[i].questionId = id;
  });
  assert.deepEqual(skillReview([other])[0].breakdown.skills, []);
});

test('scores pool exact attempts and compare only the first and latest result on the same questions', () => {
  const latest = attempt(3, 'cash-003', [true, true, false, true]);
  const rows = skillReview([latest, attempt(2, 'cash-003', [false, false]),
    attempt(1, 'cash-003', [false, true]), attempt(4, 'cash-004', [false]), latest]);
  assert.deepEqual(rows.map(r => [r.game.id, r.correct, r.total]), [['cash-004', 0, 1], ['cash-003', 4, 8]]);
  assert.deepEqual(rows[1].breakdown, {
    distinct: 4, repeated: { total: 2, first: 1, latest: 2 },
    skills: [
      { name: 'River Call EV', correct: 0, total: 1 },
      { name: 'Pot Odds', correct: 2, total: 4 },
      { name: 'Blind Defense', correct: 2, total: 3 },
    ],
  });
});

test('mixed scoring policies, missing dates and simultaneous answers cannot imply improvement', () => {
  const before = attempt(1, 'cash-003', [false, false, false, false]);
  const after = attempt(2, 'cash-003', [true, true, true, true]);
  after.hand_history[0].policyChecksum = 'changed';
  after.hand_history[1].answeredAt = null;
  after.hand_history[2].answeredAt = before.hand_history[2].answeredAt;
  after.hand_history[3].policyChecksum = '';
  assert.equal(skillReview([after, before])[0].breakdown.repeated, null);
});

test('partial or conflicting histories show only trustworthy session totals', () => {
  const row = attempt(1, 'cash-003', [false]);
  for (const hand_history of [null, [], [{ isCorrect: false }], [{ ...row.hand_history[0], decisionOrdinal: 2 }],
    [{ ...row.hand_history[0], isCorrect: true }], [{ ...row.hand_history[0], isCorrect: 0 }]]) {
    const [score] = skillReview([{ ...row, hand_history }]);
    assert.equal(score.breakdown, null);
    assert.equal(score.total, 1);
  }
});

test('only the ten newest results count, with no score invented for invalid or practice rows', () => {
  const attempts = Array.from({ length: 11 }, (_, i) => attempt(i + 1, 'cash-003', [i === 10]));
  const [score] = skillReview(attempts);
  assert.equal(score.correct, 0);
  assert.equal(score.total, 10);
  assert.deepEqual(skillReview(null), []);
  assert.deepEqual(skillReview([null, { ...attempts[0], id: null }, { ...attempts[1], practice_only: true },
    { ...attempts[2], trainer_config: { practiceOnly: true } }, { ...attempts[3], correct_count: 2 },
    { ...attempts[4], game_id: 'unknown' }, { ...attempts[5], correct_count: '1' }]), []);
});

test('mobile picker switches examples and ten-question practice and clears stale selections on refresh', () => {
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const ts = require('typescript');
  const source = readFileSync(new URL('../src/components/training/lobby/TrainingSkillReview.jsx', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    fileName: 'TrainingSkillReview.jsx',
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, allowJs: true },
  }).outputText;
  const component = {};
  new Function('require', 'exports', compiled)(specifier => {
    if (specifier === 'react' || specifier === 'react/jsx-runtime') return require(specifier);
    if (specifier.endsWith('/trainingPortugueseTitles.mjs')) return { trainingPortugueseTitle };
    if (specifier.endsWith('/skillReview.mjs')) return { skillReview, placementGames, pokerDNA, skillLabel, skillId };
    if (specifier.endsWith('/academyPrefs')) return { useAcademyPrefs: () => [{}], resolveCourseLang: lang => lang || 'en' };
    if (specifier === './TrainingSkillReview.module.css') return { default: {} };
    throw Error(specifier);
  }, component);
  const calls = [];
  const render = sessions => React.createElement(component.default, {
    sessions, onLearn: game => calls.push(['learn', game.id]),
    onPlay: (game, options) => calls.push(['play', game.id, options]),
  });
  const games = [attempt(1, 'cash-003', [true]), attempt(2, 'cash-004', [false])];
  let tree;
  act(() => { tree = create(render(games)); });
  const picker = tree.root.findByType('select');
  assert.equal(picker.props.value, 'cash-004');
  act(() => picker.props.onChange({ target: { value: 'cash-003' } }));
  const progress = tree.root.findAllByType('progress');
  assert.deepEqual(progress.map(bar => bar.props['aria-label']), ['Cash', 'Pot Odds']);
  assert.equal(tree.root.findByType('summary').children.join(''), 'My Poker DNA');
  assert.equal(tree.root.findAllByType('button').filter(button => button.parent.type !== 'details').length, 1);
  act(() => tree.root.findAllByType('button').forEach(button => button.props.onClick()));
  assert.deepEqual(calls, [['play', 'cash-003', { questionsCount: 10 }], ['learn', 'cash-003']]);
  act(() => tree.update(render([games[1]])));
  assert.equal(tree.root.findAllByType('select').length, 0);
  assert.equal(tree.root.findByType('section').props['data-training-skill-review'], 'cash-004');
  act(() => tree.update(render([])));
  assert.equal(tree.root.findAllByType('progress').length, 0);
  assert.equal(tree.root.findByType('select').props.value, 'cash-002');
  assert.equal(tree.root.findAllByType('option').length, 5);
  act(() => tree.root.findByType('select').props.onChange({ target: { value: 'psy-001' } }));
  act(() => tree.root.findAllByType('button')[0].props.onClick());
  assert.deepEqual(calls.at(-1), ['play', 'psy-001', { questionsCount: 10 }]);
  act(() => tree.update(React.cloneElement(render(games), { lang: 'pt' })));
  assert.equal(tree.root.findByType('section').props.lang, 'pt');
  assert.equal(tree.root.findByType('summary').children.join(''), 'Meu perfil de pôquer');
  assert.match(JSON.stringify(tree.toJSON()), /Praticar 10/);
  for (const option of tree.root.findAllByType('option')) {
    assert.ok(option.children.join('').startsWith(trainingPortugueseTitle(option.props.value)));
  }
  act(() => tree.update(React.cloneElement(render([games[1]]), { lang: 'pt' })));
  assert.match(JSON.stringify(tree.toJSON()), /Valor no river/);
  act(() => tree.update(render(null)));
  assert.equal(tree.toJSON(), null);
  act(() => tree.unmount());
});

const now = Date.UTC(2026, 9, 21);
const dated = (day, game, answers) => ({
  ...attempt(day, game, answers),
  created_at: new Date(Date.UTC(2026, 9, day)).toISOString(),
});

test('every game offers a real teaching cue and placement covers all five subjects without grading an unseen game', () => {
  assert.equal(TRAINING_LIBRARY.length, 107);
  assert.equal(new Set(placementGames.map(game => game.category)).size, 5);
  assert.equal(placementGames.some(game => game.vipOnly), false);
  assert.deepEqual(pokerDNA([], { now }), { reviews: [], domains: [], suggested: null });
  for (const game of TRAINING_LIBRARY) {
    const row = dated(21, game.id, [false]);
    const { suggested, domains } = pokerDNA([row], { now });
    assert.equal(suggested.game.id, game.id);
    assert.ok(suggested.tip?.length, game.id);
    assert.equal(domains.length, 1);
    assert.ok(domains[0].name);
    assert.equal(domains[0].total, 1);
    if (!Object.hasOwn(lessons, game.id)) {
      assert.equal(suggested.focus, null);
      assert.equal(suggested.tip, game.focus);
      continue;
    }
    for (let slot = 0; slot < 3; slot++) {
      row.hand_history[0].questionId = 'curated_' + game.id + '_L1_exercise_' + slot + '_v1';
      const review = pokerDNA([row], { now }).suggested;
      assert.ok(review.focus.name);
      assert.notEqual(review.tip, game.focus);
    }
  }
});

test('Jarvis prioritizes repeated mistakes over a low single score, preserves exact subject totals and honors availability', () => {
  const rows = [dated(20, 'cash-003', [false, true]), dated(19, 'cash-003', [false, true]),
    dated(18, 'cash-004', [false]), dated(17, 'psy-001', [true, true])];
  const { suggested, domains } = pokerDNA([...rows, rows[0]], { now });
  assert.equal(suggested.game.id, 'cash-003');
  assert.equal(suggested.reason, 'repeat');
  assert.equal(suggested.recall.repeatedMisses, 1);
  assert.equal(suggested.focus.name, 'Pot Odds');
  assert.match(suggested.tip, /final pot/i);
  assert.deepEqual(domains, [{ name: 'Cash', total: 5, correct: 2 }, { name: 'Mental Game', total: 2, correct: 2 }]);
  assert.equal(pokerDNA(rows, { now, games: [{ id: 'cash-004' }] }).suggested.game.id, 'cash-004');
  assert.equal(pokerDNA(rows, { now, games: [] }).suggested, null);
});

test('retention requires different attempts, an unchanged question policy and at least 24 hours since a correct answer', () => {
  const latest = dated(20, 'cash-003', [true, false, true, false, false, false]);
  const prior = dated(19, 'cash-003', [true, true, false, true, true, true]);
  prior.hand_history[3].answeredAt = new Date(Date.parse(latest.hand_history[3].answeredAt) - 86_399_999).toISOString();
  prior.hand_history[4].policyChecksum = 'another-policy';
  prior.hand_history[5].answeredAt = 'missing';
  const { suggested } = pokerDNA([latest, prior], { now });
  assert.equal(suggested.reason, 'recall');
  assert.deepEqual(suggested.recall, { repeatedMisses: 0, corrected: 1, retained: 1, retested: 2, lost: 1 });
  latest.hand_history[0].questionId = latest.hand_history[1].questionId;
  assert.equal(pokerDNA([latest, prior], { now }).suggested.recall, null);
});

test('suggested review intervals adapt to scores and elapsed time without inventing dates or treating partial attempts as results', () => {
  const score = (day, count) => dated(day, 'cash-003', Array.from({ length: 10 }, (_, index) => index < count));
  for (const [correct, days] of [[5, 1], [6, 3], [8, 7], [10, 7]]) {
    const row = score(21 - days, correct);
    const before = pokerDNA([row], { now: now - 1 }).reviews[0].review;
    assert.equal(before.due, false);
    assert.equal(before.interval, days);
    assert.equal(pokerDNA([row], { now }).suggested.reason, 'due');
  }
  const recent = score(14, 10);
  assert.equal(pokerDNA([recent, score(13, 9)], { now }).reviews[0].review.interval, 14);
  assert.equal(pokerDNA([score(20, 10)], { now }).suggested, null);
  for (const created_at of [null, 'not a date', new Date(now + 1).toISOString()]) {
    assert.equal(pokerDNA([{ ...recent, created_at }], { now }).reviews[0].review, null);
  }
  for (const metadata of [{ status: 'open' }, { training_attempts: { status: 'open' } }, { training_attempts: { practice_only: true } }]) {
    assert.equal(pokerDNA([{ ...recent, ...metadata }], { now }).reviews.length, 0);
  }
});
