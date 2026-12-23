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
  consistencyFlags,
  minReadMs,
  openEndedIssue,
  scoreSurveyQuality,
  totalTimeFloorSeconds,
} from '../src/lib/playerSurvey/quality.mjs';
import { zipAgreesWithState } from '../src/lib/playerSurvey/zipState.mjs';
import { featuredSurveyOffer } from '../src/lib/playerSurvey/featured.mjs';
import smarterpoker from '../src/lib/offerwall/adapters/smarterpoker.mjs';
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

test('speeders fail on total time under the median floor', () => {
  const answers = passingAnswers();
  const result = scoreSurveyQuality({
    answers,
    timingsMs: passingTimings(answers),
    totalSeconds: 20,
  });
  assert.equal(result.passed, false);
  assert.ok(result.flags.includes('speeder_total'));
  assert.ok(totalTimeFloorSeconds(null) >= MIN_TOTAL_SECONDS);
});

test('too many too-fast question times fail the response', () => {
  const answers = passingAnswers();
  const timings = passingTimings(answers);
  for (const id of Object.keys(timings).slice(0, 12)) timings[id] = 200;
  const result = scoreSurveyQuality({ answers, timingsMs: timings, totalSeconds: 280 });
  assert.equal(result.passed, false);
  assert.ok(result.flags.includes('speeder_questions'));
  assert.ok(minReadMs(QUESTIONS[0]) >= 1500);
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
