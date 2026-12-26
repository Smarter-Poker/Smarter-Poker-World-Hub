import assert from 'node:assert/strict';
import test from 'node:test';
import { FAKE_POKER_SITE_ID, MIN_TOTAL_SECONDS } from '../src/lib/playerSurvey/constants.mjs';
import {
  ATTENTION_QUESTIONS,
  CONTENT_QUESTION_COUNT,
  QUESTIONS,
  TOTAL_ITEM_COUNT,
  buildAttemptOrder,
} from '../src/lib/playerSurvey/questions.mjs';
import {
  answerIssue,
  consistencyFlags,
  firstAnswerToFix,
  minReadMs,
  openEndedIssue,
  scoreSurveyQuality,
  totalTimeFloorSeconds,
} from '../src/lib/playerSurvey/quality.mjs';
import { zipAgreesWithState } from '../src/lib/playerSurvey/zipState.mjs';
import { featuredSurveyOffer } from '../src/lib/playerSurvey/featured.mjs';
import smarterpoker from '../src/lib/offerwall/adapters/smarterpoker.mjs';
import { fakeReq, fakeRes, loadRoute } from './helpers/admin-second-factor-harness.mjs';
import { isOfferwallAdapter, normalizeOffer } from '../src/lib/offerwall/adapters/contract.mjs';

function passingAnswers() {
  const answers = {};
  for (const question of QUESTIONS) {
    if (question.type === 'single') answers[question.id] = question.options[0].id;
    else if (question.type === 'multi') answers[question.id] = [question.options[0].id];
    else if (question.type === 'slider') answers[question.id] = 6;
    else if (question.type === 'text') answers[question.id] = question.id === 'postal_code' ? '60601' : 'Rivers Casino';
    else if (question.type === 'open') {
      answers[question.id] = question.id === 'open_play_more'
        ? 'More live cash games and better training plans would keep me playing.'
        : 'Please improve club discovery and faster tournament registration.';
    } else if (question.type === 'grid') {
      const grid = {};
      question.rows.forEach((row, index) => {
        grid[row.id] = question.columns[index % question.columns.length].id;
      });
      answers[question.id] = grid;
    }
  }
  answers.age_range = '25_34';
  answers.birth_year = '1992_2001';
  answers.years_playing = '4_7';
  answers.stakes_range = 'low';
  answers.bankroll_range = '1000_5000';
  answers.country = 'US';
  answers.region = 'IL';
  answers.postal_code = '60601';
  answers.sites_apps = ['ggpoker'];
  for (const question of ATTENTION_QUESTIONS) answers[question.id] = question.correct;
  return answers;
}

function passingTimings(answers) {
  const timings = {};
  for (const id of Object.keys(answers)) timings[id] = 20000;
  return timings;
}

test('survey has a five-minute item count including quality items', () => {
  assert.ok(CONTENT_QUESTION_COUNT >= 35);
  assert.equal(ATTENTION_QUESTIONS.length, 3);
  assert.ok(TOTAL_ITEM_COUNT >= 40);
});

test('honest complete answers pass quality', () => {
  const answers = passingAnswers();
  const result = scoreSurveyQuality({
    answers,
    timingsMs: passingTimings(answers),
    totalSeconds: 280,
  });
  assert.equal(result.passed, true);
  assert.equal(result.attentionMisses, 0);
});

test('speed alone never rejects a complete and careful response, and is still recorded', () => {
  const answers = passingAnswers();
  const timings = Object.fromEntries(Object.keys(answers).map((id) => [id, 200]));
  const result = scoreSurveyQuality({ answers, timingsMs: timings, totalSeconds: 20 });
  assert.equal(result.passed, true);
  assert.deepEqual(result.flags, ['speeder_questions', 'speeder_total']);
  assert.ok(totalTimeFloorSeconds(null) >= MIN_TOTAL_SECONDS);
});

test('speed with a missed reading check or a contradiction fails', () => {
  for (const broken of [{ attn_rarely: 'often' }, { birth_year: '1961_earlier' }]) {
    const answers = { ...passingAnswers(), ...broken };
    const slow = scoreSurveyQuality({ answers, timingsMs: passingTimings(answers), totalSeconds: 280 });
    assert.equal(slow.passed, true, 'one slip at an ordinary pace is forgiven');
    assert.equal(scoreSurveyQuality({ answers, timingsMs: {}, totalSeconds: 20 }).passed, false);
  }
});

test('the reading floor counts the question, not its list of answers, and fits in five minutes', () => {
  const region = QUESTIONS.find((q) => q.id === 'region');
  assert.ok(minReadMs(region) < 4000, 'picking a state is not reading fifty of them');
  const total = [...QUESTIONS, ...ATTENTION_QUESTIONS].reduce((sum, q) => sum + minReadMs(q), 0);
  assert.ok(total < 5 * 60 * 1000 / 2, `${total} ms`);
  assert.ok(minReadMs(QUESTIONS[0]) >= 1500);
});

test('an answer that would fail is refused while its question is on screen', () => {
  const byId = (id) => QUESTIONS.find((q) => q.id === id);
  const answers = passingAnswers();
  assert.equal(firstAnswerToFix(answers), null);
  assert.match(answerIssue(byId('open_play_more'), 'ok yes'), /At Least Three Words/);
  assert.match(answerIssue(byId('open_play_more'), 'something else'), /At Least Three Words/);
  assert.match(answerIssue(byId('open_improve'), answers.open_play_more, answers), /Matches Your Other/);
  assert.match(answerIssue(byId('habit_grid'), { play_online: 'often' }), /Every Row/);
  assert.match(answerIssue(byId('hobbies'), []), /At Least One/);
  assert.match(answerIssue(byId('postal_code'), ' '), /Please Answer/);
  assert.equal(answerIssue(byId('household_income'), null), null, 'optional stays optional');
  assert.deepEqual(firstAnswerToFix({ ...answers, open_improve: 'no' }).questionId, 'open_improve');
});

test('two attention misses fail, including the red herring site', () => {
  const answers = passingAnswers();
  answers.attn_rarely = 'often';
  answers.sites_apps = ['ggpoker', FAKE_POKER_SITE_ID];
  const result = scoreSurveyQuality({
    answers,
    timingsMs: passingTimings(answers),
    totalSeconds: 280,
  });
  assert.equal(result.passed, false);
  assert.ok(result.attentionMisses >= 2);
  assert.ok(result.flags.includes('red_herring_site'));
});

test('consistency traps catch age, years, stakes, and ZIP mismatches', () => {
  const answers = passingAnswers();
  answers.birth_year = '1961_earlier';
  answers.years_playing = '16_plus';
  answers.age_range = '18_24';
  answers.stakes_range = 'high';
  answers.bankroll_range = 'under_200';
  answers.region = 'CA';
  answers.postal_code = '60601';
  const flags = consistencyFlags(answers);
  assert.ok(flags.includes('age_birth_mismatch'));
  assert.ok(flags.includes('years_exceed_age'));
  assert.ok(flags.includes('stakes_bankroll_mismatch'));
  assert.ok(flags.includes('zip_state_mismatch'));
  const result = scoreSurveyQuality({
    answers,
    timingsMs: passingTimings(answers),
    totalSeconds: 280,
  });
  assert.equal(result.passed, false);
});

test('straight-lining both grids fails the response', () => {
  const answers = passingAnswers();
  answers.habit_grid = { play_online: 'often', play_live: 'often', study: 'often', home_game: 'often' };
  answers.interest_grid = { training: 'very', near_me: 'very', clubs: 'very', bankroll: 'very' };
  const result = scoreSurveyQuality({
    answers,
    timingsMs: passingTimings(answers),
    totalSeconds: 280,
  });
  assert.equal(result.passed, false);
  assert.ok(result.flags.includes('zero_variance_grids'));
});

test('open-ended quality rejects mash, copies, short answers, and duplicates', () => {
  assert.equal(openEndedIssue('asdfg qwertyui extra mash text', 'What Would Make You Play'), 'keyboard_mash');
  assert.equal(openEndedIssue('aaaaaaa more play please now', 'Prompt'), 'repeated_characters');
  assert.ok(openEndedIssue('What Would Make You Play On Smarter.poker More?', 'What Would Make You Play On Smarter.poker More?'));
  assert.equal(openEndedIssue('ok yes', 'Prompt'), 'too_short');
  const answers = passingAnswers();
  answers.open_improve = answers.open_play_more;
  const result = scoreSurveyQuality({
    answers,
    timingsMs: passingTimings(answers),
    totalSeconds: 280,
  });
  assert.equal(result.passed, false);
  assert.ok(result.flags.includes('open_answers_identical'));
});

test('question and option order change with the seed, scales stay ordered', () => {
  const a = buildAttemptOrder('seed-a').map((q) => q.id);
  const b = buildAttemptOrder('seed-b').map((q) => q.id);
  assert.notDeepEqual(a, b);
  const age = QUESTIONS.find((q) => q.id === 'age_range');
  assert.equal(age.ordered, true);
});

test('ZIP and state consistency helper', () => {
  assert.equal(zipAgreesWithState('60601', 'IL'), true);
  assert.equal(zipAgreesWithState('60601', 'CA'), false);
});

test('featured survey offer is a first-party adapter row the feed can adopt', async () => {
  assert.equal(isOfferwallAdapter(smarterpoker), true);
  const rows = await smarterpoker.fetchOffers({ userId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' });
  const offer = normalizeOffer(rows[0], {});
  assert.equal(offer.provider, 'smarterpoker');
  assert.equal(offer.payoutDiamonds, 1000);
  assert.equal(featuredSurveyOffer({ completed: true }), null);
});

test('an edited answer is saved whole or refused, never emptied', async () => {
  const by = (type) => QUESTIONS.find((question) => question.type === type);
  const [multi, grid, single, slider] = ['multi', 'grid', 'single', 'slider'].map(by);
  const chosen = multi.options.slice(0, 2).map((option) => option.id);
  const saved = { ...passingAnswers(), [multi.id]: chosen };
  let stored = null;
  const db = { from: () => ({ update: (row) => ({ eq: async () => { stored = row.answers; return { error: null }; } }) }) };
  const { default: handler } = await loadRoute('pages/api/player-survey/profile.js', {
    doubles: {
      '../../../src/lib/supabaseServerClient': { createClient: () => db },
      '../../../src/lib/server/serviceRoleKey': { requireServiceRoleKey: () => 'k', sendServiceKeyMissing: () => {} },
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: {} },
      '../../../src/lib/rewards/auth': { requireAuth: async () => 'player' },
      '../../../src/lib/playerSurvey/server.mjs': { readSurveyRow: async () => ({ answers: saved }) },
    },
    real: ['../../../src/lib/playerSurvey/questions.mjs', '../../../src/lib/playerSurvey/quality.mjs'],
  });
  const patch = async (answers) => {
    stored = null;
    const res = fakeRes();
    await handler(fakeReq({ method: 'PATCH', body: { answers } }), res);
    return res;
  };
  for (const [question, value] of [
    [multi, JSON.stringify(chosen)], [multi, [...chosen, 'nonsense']], [grid, JSON.stringify(saved[grid.id])],
    [grid, { [grid.rows[0].id]: 'nonsense' }], [single, single.options[1].label], [slider, ''],
  ]) {
    const res = await patch({ [question.id]: value });
    assert.deepEqual([res.statusCode, res.body.questionId, stored], [400, question.id, null], JSON.stringify(value));
  }
  const res = await patch({ [multi.id]: [chosen[0]], [single.id]: single.options[1].id, [slider.id]: '7' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual([stored[multi.id], stored[single.id], stored[slider.id], stored[grid.id]], [[chosen[0]], single.options[1].id, 7, saved[grid.id]]);
});
