import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { loadJsx, createElement } from './helpers/render-jsx.mjs';
import { QUESTION_BY_ID, publicQuestion } from '../src/lib/playerSurvey/questions.mjs';

const { act, create } = createRequire(import.meta.url)('react-test-renderer');
const question = (id) => publicQuestion(QUESTION_BY_ID[id], 'ui');
const path = (name) => resolve('src/components/player-survey', name + '.jsx');

test('survey controls keep leading zeros, support postal letters and map scales to the actual answer IDs', async () => {
  const { default: Answer } = await loadJsx(path('SurveyAnswer'));
  let choice;
  const draw = (id, value = '', country) => create(createElement(Answer, {
    question: question(id), value, country, onChange: (v) => { choice = v; },
  })).root;
  const zip = draw('postal_code').findByType('input');
  assert.equal(zip.props.inputMode, 'numeric');
  assert.equal(zip.props.autoComplete, 'postal-code');
  zip.props.onChange({ target: { value: '02108' } });
  assert.equal(choice, '02108');
  assert.equal(draw('postal_code', '', 'CA').findByType('input').props.inputMode, 'text');
  for (const id of ['nearest_room', 'open_improve', 'open_play_more']) {
    const field = draw(id).findByType(id === 'nearest_room' ? 'input' : 'textarea');
    assert.equal(field.props.className, zip.props.className);
    assert.equal(field.props['aria-label'], question(id).prompt);
  }
  assert.equal(draw('region').findAllByType('option')[1].children[0], 'Alabama');
  const set = (range, value) => range.props.onChange({ target: { value } });
  set(draw('years_playing').findByType('input'), '3');
  assert.equal(choice, '4_7');
  set(draw('site_ease').findByType('input'), '9');
  assert.equal(choice, 9);
  const grid = question('habit_grid');
  set(draw('habit_grid', { [grid.rows[0].id]: 'rarely' }).findAllByType('input')[1], '5');
  assert.deepEqual(choice, { [grid.rows[0].id]: 'rarely', [grid.rows[1].id]: 'very_often' });
});

async function mount(t, handle) {
  const effects = [];
  const { default: Survey } = await loadJsx(path('PlayerSurveyApp'), {
    authUtils: { getFreshAccessToken: async () => 'fixture' },
    SynthAudioEngine: { synthAudio: { play: (cue) => effects.push(cue) } },
    NextEasyTask: { default: () => null },
    SurveyCelebration: { default: (props) => createElement('output', props) },
  });
  const savedFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const payload = await handle(url.split('/').pop(), init.body && JSON.parse(init.body));
    return { ok: !payload.error, status: payload.error ? 500 : 200, json: async () => payload };
  };
  let app;
  t.after(() => {
    globalThis.fetch = savedFetch;
    app?.unmount();
  });
  await act(async () => { app = create(createElement(Survey)); });
  const click = async (label) => act(async () => {
    const button = app.root.findAllByType('button').find((item) => item.children.includes(label));
    assert.ok(button, label);
    await button.props.onClick();
  });
  return { click, app, effects, text: () => JSON.stringify(app.toJSON()) };
}

test('warning precedes consent, failed saves keep the choice and each save sends one answer for this attempt', async (t) => {
  const calls = [];
  const questions = ['employment', 'sites_apps'].map(question);
  const { click, app, text, effects } = await mount(t, (name, body) => {
    if (name === 'status') return { canStart: true };
    if (name === 'session') return body ? { started: true, questions, answers: {}, attemptNumber: 2 } : { started: false };
    if (name === 'answer') {
      calls.push(body);
      return calls.length === 1 ? { error: 'Could Not Save' } : { saved: true };
    }
    assert.equal(name, 'complete');
    assert.deepEqual(body, { attemptNumber: 2 });
    return { passed: true, paid: true, diamondsAwarded: 1000, totalSeconds: 421 };
  });
  assert.match(text(), /Rush Through.*Won’t Receive The Diamond Reward/);
  assert.doesNotMatch(text(), /Current Employment Status/);
  await click('Sound On');
  await click('Agree And Start');
  await click('Disabled');
  await click('Save And Continue');
  assert.match(text(), /Take A Moment/);
  assert.equal(calls.length, 0);
  await click('Save And Continue');
  assert.match(text(), /Could Not Save/);
  await click('Save And Continue');
  await click('None Right Now');
  await click('Smarter Poker');
  await click('PokerStars');
  await click('Finish Survey');
  await click('Finish Survey');
  const single = { questionId: 'employment', attemptNumber: 2, value: 'disabled' };
  assert.deepEqual(calls, [single, single, {
    questionId: 'sites_apps', attemptNumber: 2, value: ['smarter_poker', 'pokerstars'],
  }]);
  const output = app.root.findByType('output').props;
  assert.equal(output.result.totalSeconds, 421);
  assert.equal(output.questionCount, 2);
  assert.equal(output.soundEnabled, false);
  assert.deepEqual(effects, []);
  assert.doesNotMatch(text(), /Survey Answers In Settings/);
});

test('a failed read offers a fresh status check, with no new attempt or credit', async (t) => {
  const calls = [];
  const { text, click } = await mount(t, (name) => {
    calls.push(name);
    return { error: 'Status Unavailable' };
  });
  assert.match(text(), /Status Unavailable/);
  assert.doesNotMatch(text(), /Agree And Start|Credited/);
  const previous = globalThis.window;
  let reloads = 0;
  try {
    globalThis.window = { location: { reload: () => reloads++ } };
    await click('Check Survey Status');
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
  assert.equal(reloads, 1);
  assert.deepEqual(calls, ['status']);
});

test('an interrupted completion recovers its pending receipt and only celebrates a confirmed award', async (t) => {
  let collects = 0;
  const { click, text, app } = await mount(t, (name) => {
    if (name === 'status') return { status: 'in_progress' };
    if (name === 'session') return { started: false, completionPending: true };
    assert.equal(name, 'complete');
    return ++collects === 1 ? { passed: true, paid: false, rewardPending: true }
      : { passed: true, paid: true, diamondsAwarded: 1000, totalSeconds: 422 };
  });
  assert.match(text(), /Reward Pending/);
  assert.equal(app.root.findAllByType('output').length, 0);
  await click('Collect 1,000 Diamonds');
  assert.equal(app.root.findByType('output').props.result.diamondsAwarded, 1000);
  assert.deepEqual(collects, 2);
});

test('an unverified player is offered verification before answering, with a safe path back', async (t) => {
  const { click, text, app } = await mount(t, (name, body) => {
    if (name === 'status') return { canStart: true, phoneVerified: false };
    assert.equal(name, 'session');
    return body ? { reason: 'verify_phone', error: 'Verify Your Phone' } : { started: false };
  });
  assert.match(text(), /A Verified Phone Is Required/);
  await click('Agree And Start');
  assert.equal(app.root.findByType('a').props.href, '/hub/verify-phone?choice=phone&from=survey-check&next=%2Fhub%2Fplayer-survey');
  assert.equal(app.root.findAllByType('button').some(button => button.children.includes('Save And Continue')), false);
});

test('a saved draft must pass the server identity gate again before resume', async (t) => {
  let resumed = false;
  const { click, app } = await mount(t, (name, body) => {
    if (name === 'status') return { canStart: true };
    assert.equal(name, 'session');
    if (!body) return { started: true, questions: [question('employment')], answers: {} };
    resumed = true;
    return { reason: 'phone_changed', error: 'Contact Support' };
  });
  await click('Resume Survey');
  assert.equal(resumed, true);
  assert.equal(app.root.findByType('a').props.href, '/hub/help');
});

test('personal questions have a separate choice that replaces the answer and survives revisiting', async () => {
  const { default: Answer } = await loadJsx(path('SurveyAnswer'));
  for (const [id, initial] of [
    ['gender', 'woman'], ['household_income', 'under_25'], ['postal_code', '02108'],
    ['region', 'MA'], ['bankroll_range', 'under_200'], ['purchase_intent', ['none']],
  ]) {
    let value = initial;
    const render = () => createElement(Answer, { question: question(id), value, onChange: (v) => { value = v; } });
    const tree = create(render());
    const decline = () => tree.root.findByProps({ 'aria-label': "I'd Prefer Not To Answer" });
    assert.equal(decline().props['aria-pressed'], false);
    decline().props.onClick();
    assert.deepEqual(value, Array.isArray(initial) ? ['prefer_not'] : 'prefer_not');
    tree.update(render());
    assert.equal(decline().props['aria-pressed'], true);
    if (id === 'postal_code') {
      const field = tree.root.findByType('input');
      assert.equal(field.props.value, '');
      field.props.onChange({ target: { value: '90210' } });
      assert.equal(value, '90210');
    } else if (id === 'purchase_intent') {
      tree.root.findAllByType('button')[0].props.onClick();
      assert.equal(value.length, 1);
      assert.ok(!value.includes('prefer_not'));
    }
    tree.unmount();
  }
});
