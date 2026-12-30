import assert from 'node:assert/strict';
import test from 'node:test';
import { MIN_TOTAL_SECONDS } from '../src/lib/playerSurvey/constants.mjs';
import {
  ATTENTION_QUESTIONS,
  CONTENT_QUESTION_COUNT,
  QUESTIONS,
  TOTAL_ITEM_COUNT,
  buildAttemptOrder, currentQuestionOrder, publicQuestion, QUESTION_BY_ID,
} from '../src/lib/playerSurvey/questions.mjs';
import {
  answerIssue, typedColumnsFromAnswers,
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

test('survey has 57 questions including quality items', () => {
  assert.ok(CONTENT_QUESTION_COUNT >= 35);
  assert.equal(ATTENTION_QUESTIONS.length, 3);
  assert.equal(TOTAL_ITEM_COUNT, 57);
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

test('rushing prevents payment, but careful responses faster than the median pass', () => {
  const answers = passingAnswers();
  const timings = Object.fromEntries(Object.keys(answers).map((id) => [id, 200]));
  const result = scoreSurveyQuality({ answers, timingsMs: timings, totalSeconds: 20 });
  assert.equal(result.passed, false);
  assert.equal(scoreSurveyQuality({ answers, timingsMs: timings, totalSeconds: 500 }).passed, false);
  assert.equal(scoreSurveyQuality({ answers, timingsMs: passingTimings(answers), totalSeconds: MIN_TOTAL_SECONDS - 1 }).passed, false);
  assert.equal(scoreSurveyQuality({ answers, timingsMs: passingTimings(answers), totalSeconds: 280, medianSeconds: 800 }).passed, true);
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

test('two missed reading checks fail', () => {
  const answers = passingAnswers();
  answers.attn_rarely = 'often';
  answers.attn_sometimes = 'never';
  const result = scoreSurveyQuality({
    answers,
    timingsMs: passingTimings(answers),
    totalSeconds: 280,
  });
  assert.equal(result.passed, false);
  assert.ok(result.attentionMisses >= 2);
  assert.ok(result.flags.includes('attention_miss:attn_sometimes'));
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

test('uniform answers in both grids keep the penalties but pass at 70', () => {
  const answers = passingAnswers();
  answers.habit_grid = { play_online: 'rarely', play_live: 'rarely', study: 'rarely', home_game: 'rarely' };
  answers.interest_grid = { training: 'slight', near_me: 'slight', clubs: 'slight', bankroll: 'slight' };
  const input = { answers, timingsMs: passingTimings(answers), totalSeconds: 280 };
  const result = scoreSurveyQuality(input);
  assert.equal(result.score, 70);
  assert.equal(result.passed, true);
  assert.ok(result.flags.includes('zero_variance_grids'));

  const below = scoreSurveyQuality({ ...input, answers: { ...answers, attn_rarely: 'often' } });
  assert.equal(below.score, 55);
  assert.equal(below.passed, false);
  assert.equal(scoreSurveyQuality({ ...input, totalSeconds: MIN_TOTAL_SECONDS - 1 }).passed, false);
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
  const db = { from: () => ({
    eq() { return this; }, is() { return this; }, select() { return this; },
    maybeSingle: async () => ({ data: { answers: saved, started_at: new Date().toISOString() } }),
    update(row) { stored = row.answers; this.data = [{ id: 1 }]; return this; },
  }) };
  const { default: handler } = await loadRoute('pages/api/player-survey/answer.js', {
    doubles: {
      '../../../src/lib/supabaseServerClient': { createClient: () => db },
      '../../../src/lib/server/serviceRoleKey': { requireServiceRoleKey: () => 'k', sendServiceKeyMissing: () => {} },
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: {} },
      '../../../src/lib/rewards/auth': { requireAuth: async () => 'player' },
      '../../../src/lib/playerSurvey/device.mjs': { checkSurveyDevice: async () => true },
      '../../../src/lib/playerSurvey/server.mjs': { readSurveyRow: async () => ({ answers: saved, status: 'in_progress' }),
        currentDraft: () => ({ order: Object.keys(saved), answers: { ...saved } }) },
    },
    real: ['../../../src/lib/playerSurvey/constants.mjs', '../../../src/lib/playerSurvey/requestBudget.mjs', '../../../src/lib/playerSurvey/questions.mjs', '../../../src/lib/playerSurvey/quality.mjs'],
  });
  const patch = async (answers) => {
    stored = null;
    const res = fakeRes();
    for (const [questionId, value] of Object.entries(answers)) {
      await handler(fakeReq({ method: 'POST', body: { questionId, value } }), res);
      if (res.statusCode !== 200) break;
      Object.assign(saved, stored);
    }
    return res;
  };
  for (const [question, value] of [
    [multi, JSON.stringify(chosen)], [multi, [...chosen, 'nonsense']], [grid, JSON.stringify(saved[grid.id])],
    [grid, { [grid.rows[0].id]: 'nonsense' }], [single, single.options[1].label], [slider, ''],
  ]) {
    const res = await patch({ [question.id]: value });
    assert.deepEqual([res.statusCode, res.body.questionId, stored], [400, question.id, null], JSON.stringify(value));
  }
  const declined = { birth_year: 'prefer_not', postal_code: 'prefer_not', purchase_intent: ['prefer_not'] };
  assert.equal((await patch(declined)).statusCode, 200);
  for (const [id, value] of Object.entries(declined)) assert.deepEqual(stored[id], value);
  const res = await patch({ [multi.id]: [chosen[0]], [single.id]: single.options[1].id, [slider.id]: '7' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual([stored[multi.id], stored[single.id], stored[slider.id], stored[grid.id]], [[chosen[0]], single.options[1].id, 7, saved[grid.id]]);
});

test('public choices stay correct under shuffling', () => {
  for (const seed of ['a', 'b', 'c']) {
    const labels = (id) => publicQuestion(QUESTION_BY_ID[id], seed).options.map(o => o.label);
    assert.deepEqual(labels('region').slice(-2), ['Outside The United States', "I'd Prefer Not To Answer"]);
    const states = labels('region').slice(0, -2);
    assert.equal(states.length, 51);
    assert.deepEqual(states, [...states].sort());
    assert.equal(labels('sites_apps')[0], 'Smarter Poker');
    assert.ok(!labels('sites_apps').includes('Riverbank Poker'));
    assert.ok(labels('employment').includes('Disabled'));
    for (const option of ['Creator Content', 'Random Facebook Videos', 'YouTube Videos']) {
      assert.ok(labels('poker_creators').includes(option));
    }
  }
});

test('resume keeps positions, requires fresh feedback and never writes messaging choices', () => {
  const old = ['email_opt_in', 'sms_opt_in', 'push_opt_in'];
  const order = currentQuestionOrder(['region', ...old]);
  assert.deepEqual(order, ['region', 'site_ease', 'site_first_stop', 'site_shortcuts']);
  assert.deepEqual(currentQuestionOrder(order), order);
  const answers = passingAnswers();
  for (const id of old) {
    assert.equal(QUESTION_BY_ID[id], undefined);
    assert.equal(id in typedColumnsFromAnswers({ ...answers, [id]: 'yes' }), false);
  }
  for (const q of QUESTIONS.filter(q => q.section === 'site')) {
    assert.equal(firstAnswerToFix({ ...answers, [q.id]: null }).questionId, q.id);
  }
});

test('survey device checks require a signed cookie round trip and send only scoped hashes', async (t) => {
  const { checkSurveyDevice } = await import('../src/lib/playerSurvey/device.mjs');
  const old = process.env.EMAIL_VERIFY_SECRET;
  process.env.EMAIL_VERIFY_SECRET = 'device-test-only';
  t.after(() => {
    if (old === undefined) delete process.env.EMAIL_VERIFY_SECRET;
    else process.env.EMAIL_VERIFY_SECRET = old;
  });
  const calls = [];
  const db = { rpc: async (name, args) => {
    assert.equal(name, 'fn_player_survey_device');
    calls.push(args);
    return { data: true };
  } };
  const read = fakeRes();
  assert.equal(await checkSurveyDevice(fakeReq(), read, db, 'first', false), true);
  const [issued, loginCookie] = read.getHeader('Set-Cookie');
  assert.match(issued, /HttpOnly; SameSite=Lax; Secure/);
  const cookie = issued.split(';')[0];
  for (const invalid of ['', 'sp_did=%', cookie + 'a; ' + loginCookie.split(';')[0], cookie.split('.')[0], cookie, loginCookie.split(';')[0]]) {
    const res = fakeRes();
    assert.equal(await checkSurveyDevice(fakeReq({ headers: { cookie: invalid },
      body: { deviceId: cookie } }), res, db, 'second', true), false);
    assert.equal(res.statusCode, 409);
    assert.equal(res.getHeader('Set-Cookie'), undefined);
  }
  assert.equal(calls.length, 1);
  assert.match(loginCookie, /^sp_device=.*HttpOnly; Secure; SameSite=Lax/);
  const login = loginCookie.split(';')[0].split('=')[1];
  const req = fakeReq({ headers: { cookie: cookie + '; sp_device=' + login }, body: { userId: 'forged' } });
  for (const id of ['first', 'second']) await checkSurveyDevice(req, fakeRes(), db, id, true);
  assert.deepEqual(calls[1], { ...calls[2], p_user_id: 'first' });
  assert.equal(calls[0].p_signed_hash, calls[1].p_signed_hash);
  assert.equal(calls[0].p_login_hash, calls[1].p_login_hash);
  assert.equal(calls[0].p_claim, false);
  assert.equal(calls[1].p_claim, true);
  assert.match(calls[1].p_signed_hash, /^[a-f0-9]{64}$/);
  assert.match(calls[1].p_login_hash, /^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(calls).includes(login));
  assert.ok(!JSON.stringify(calls).includes(cookie.split('=')[1].split('.')[0]));
  for (const [code, reason] of [['PS002', 'verify_phone'], ['PS003', 'phone_changed']]) {
    const res = fakeRes();
    const dbError = { rpc: async () => ({ error: { code, message: 'private' } }) };
    assert.equal(await checkSurveyDevice(req, res, dbError, 'second', true), false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.reason, reason);
    assert.doesNotMatch(JSON.stringify(res.body), /private/);
  }
  for (const reply of [{ data: false }, { data: null }, { data: 'true' }, { data: true, error: { message: 'private' } }]) {
    const res = fakeRes();
    assert.equal(await checkSurveyDevice(req, res, { rpc: async () => reply }, 'second', true), false);
    assert.equal(res.statusCode, reply.data === false ? 409 : 503);
    assert.doesNotMatch(JSON.stringify(res.body), /first|private/);
  }
});

test('another account cannot read a draft, start, save, score, collect or settle a referral on a claimed device', async () => {
  for (const [path, method] of [['session','GET'], ['session','POST'], ['answer','POST'], ['complete','POST'], ['status','GET']]) {
    let checks = 0;
    const attempt = { id: 1, answers: { private: true }, quality_passed: true };
    const db = { from(table) {
      assert.equal(table, 'player_profile_survey_attempts');
      return { select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: attempt }) };
    } };
    const route = await loadRoute('pages/api/player-survey/' + path + '.js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': { createClient: () => db },
        '../../../src/lib/server/serviceRoleKey': { requireServiceRoleKey: () => 'test', sendServiceKeyMissing() {} },
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: {} },
        '../../../src/lib/rewards/auth': { requireAuth: async () => 'second' },
        '../../../src/lib/playerSurvey/device.mjs': { checkSurveyDevice: async (_req, res, client, id, claim) => {
          checks++;
          assert.equal(id, 'second');
          assert.equal(client, db);
          assert.equal(claim, method === 'POST');
          res.status(409).json({ error: 'Device unavailable' });
          return false;
        } },
        '../../../src/lib/playerSurvey/server.mjs': {
          readSurveyRow: async () => ({ status: path === 'complete' ? 'passed' : 'in_progress', attempt_count: 1 }),
          attemptGate: () => ({ ok: true }), sessionPayload() {}, newSeed() {}, currentDraft() {},
          medianCompletionSeconds() {}, surveyReceipt() {}, awardSurveyDiamonds() { assert.fail('payment reached'); },
        },
        '../../../src/lib/playerSurvey/referralChips.mjs': { settleSurveyReferralChips() { assert.fail('referral reached'); } },
        '../../../src/lib/offerwall/settlementAlert.mjs': { reportSurveyReward() {} },
      },
      real: ['constants','questions','quality','requestBudget','featured'].map(name => '../../../src/lib/playerSurvey/' + name + '.mjs'),
    });
    const res = fakeRes();
    await route.default(fakeReq({ method, body: { consent: true, questionId: 'site_ease', value: 8, userId: 'first' } }), res);
    assert.deepEqual([checks, res.statusCode, res.body?.error], [1, 409, 'Device unavailable'], path);
    assert.equal(res.body?.answers, undefined);
  }
});

test('declining personal details counts as a whole answer without false contradictions or matching data', async () => {
  const { isWholeAnswer } = await import('../src/lib/playerSurvey/quality.mjs');
  const { partnerMatchProfile, firstPartySurveyHints } = await import('../src/lib/offerwall/surveyPartnerMatch.mjs');
  const answers = passingAnswers();
  for (const q of Object.values(QUESTION_BY_ID)) {
    const personal = ['basics', 'spending'].includes(q.section) || ['stakes_range', 'bankroll_range', 'nearest_room'].includes(q.id);
    const value = q.type === 'multi' ? ['prefer_not'] : 'prefer_not';
    assert.equal(publicQuestion(q, 'seed').options?.some(o => o.id === 'prefer_not') ?? false, personal, q.id);
    if (!personal) continue;
    assert.ok(isWholeAnswer(q, value), q.id);
    assert.deepEqual(consistencyFlags({ ...passingAnswers(), [q.id]: value }), [], q.id);
    answers[q.id] = value;
  }
  assert.equal(isWholeAnswer(QUESTION_BY_ID.purchase_intent, ['none', 'prefer_not']), false);
  assert.equal(scoreSurveyQuality({ answers, timingsMs: passingTimings(answers), totalSeconds: 280 }).score, 100);
  const row = { answers, ...typedColumnsFromAnswers(answers) };
  assert.equal(partnerMatchProfile(row, { optedIn: true, country: 'US' }), null);
  assert.equal(firstPartySurveyHints(row).age_range, undefined);
});
