import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { projectSkillTrends } from '../src/lib/training/sessionEvidence.mjs';
import { skillTrends, skillLabel } from '../src/lib/training/skillReview.mjs';
import { skillReplay } from '../src/lib/training/skillReplay.mjs';
import { reviewedHandPresentation } from '../src/lib/training/reviewedHandPresentation.mjs';
import { lessonHrefForTopic } from '../src/content/academy/lessonRegistry.mjs';

const gameId = 'cash-003';
const id = 'curated_cash-003_L1_exercise_0_v1';
const now = Date.now();
const row = (n, days, ok) => ({
  question_id: id, attempt_id: 'attempt-' + n, hand_ordinal: 1, training_attempts: { level: 1 },
  answered_at: new Date(now - days * 86400000).toISOString(), is_correct: ok, user_id: 'hidden',
});
const payload = (rows, limited = false) => ({ success: true, gameId, ...projectSkillTrends(rows, now, limited) });
const miss = skillTrends(payload([row(1, 1, false)]), gameId).misses[0];

test('adjacent windows count decisions exactly at boundaries and never expose private history', () => {
  const data = payload([0, 7, 14, 30, 60, 90, 180].map((age, i) => row(i, age, i % 2 === 0)));
  assert.equal(JSON.stringify(data).includes('hidden'), false);
  const history = skillTrends(data, gameId);
  assert.deepEqual(history.periods.map(p => [p.days, p.recent.correct, p.recent.total, p.prior.correct, p.prior.total]),
    [[7, 1, 1, 0, 1], [30, 2, 3, 0, 1], [90, 3, 5, 0, 1]]);
  assert.equal(history.periods[0].skills[0].name, 'Pot Odds');
  assert.deepEqual(history.misses, []);
  assert.equal(miss.parentAttemptId, 'attempt-1');
  assert.equal(skillTrends(data, 'other'), null);
  assert.equal(skillTrends(payload([row(1, 91, false)]), gameId).misses.length, 0);
  assert.throws(() => payload([row(1, 1, true), row(1, 1, true)]));
  assert.equal(skillTrends(payload([row(1, 10, false)], true), gameId).periods[0].prior, null);
  assert.equal(skillTrends(payload([row(1, 10, false)], true), gameId).periods[1].recent, null);
  data.questions[0].counts = 'bad';
  assert.equal(skillTrends(data, gameId), null);
});

const require = createRequire(import.meta.url);
function load(fileName, imports) {
  const ts = require('typescript');
  const source = readFileSync(new URL('../' + fileName, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    fileName, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, allowJs: true },
  }).outputText;
  const module = {};
  new Function('require', 'exports', compiled)(specifier => {
    if (specifier.startsWith('react')) return require(specifier);
    const key = specifier.split('/').at(-1);
    if (imports[key]) return imports[key];
    throw Error(specifier);
  }, module);
  return module.default;
}

test('history route filters both sides of the join by authenticated owner, excludes practice and paginates', async () => {
  const calls = [];
  const db = {};
  for (const method of ['from', 'select', 'eq', 'gte', 'lte', 'order', 'range']) {
    db[method] = (...args) => { calls.push([method, ...args]); return db; };
  }
  const rows = Array.from({ length: 501 }, (_, n) => row(n, 1, true));
  let count = rows.length;
  const handler = load('pages/api/training/get-sessions.js', {
    serverAuth: { getServerUserWithFallback: () => ({ user: { id: 'mine' } }) },
    supabaseServerClient: { createClient: () => ({}) },
    callerSupabase: { callerSupabase: () => db },
    apiRateLimit: { LIMITS: {}, applyRateLimit: () => true },
    trainingApiUtils: { sanitizeParam: s => s, withTiming() {}, clampPagination: () => ({}) },
    apiErrorHandler: { reportApiError() {} },
    'sessionEvidence.mjs': { projectSkillTrends },
    'trainingPersistence.mjs': { runTrainingPersistenceQuery: query => {
      query();
      const [, start, end] = calls.at(-1);
      return { data: rows.slice(start, end + 1), count };
    } },
  });
  const res = { setHeader() {}, status(n) { this.code = n; return this; }, json(data) { this.data = data; } };
  const req = { method: 'GET', headers: {}, query: { gameId, scope: 'skill-trends', userId: 'other' } };
  await handler(req, res);
  assert.equal(res.code, 401);
  assert.equal(calls.length, 0);
  req.headers.authorization = 'Bearer fixture';
  await handler(req, res);
  assert.equal(res.code, 200);
  assert.equal(res.data.questions[0].counts[0][1], 501);
  assert.deepEqual(calls.filter(([m]) => m === 'range'), [['range', 0, 499], ['range', 500, 999]]);
  assert.deepEqual(calls.filter(([m]) => m === 'eq').slice(0, 7).map(c => c.slice(1)), [
    ['user_id', 'mine'], ['training_attempts.user_id', 'mine'], ['training_attempts.status', 'completed'],
    ['training_attempts.practice_only', false], ['training_attempts.game_id', gameId], ['game_id', gameId], ['decision_ordinal', 1],
  ]);
  count = null;
  await handler(req, res);
  assert.equal(res.code, 503);
  req.query.gameId = 'bad id';
  await handler(req, res);
  assert.equal(res.code, 400);
});

function fixture(sessionId) {
  const identity = {
    sessionId, submissionId: 'signed', attemptId: 'new', snapshotKey: 'key',
    handOrdinal: 1, decisionOrdinal: 1, countsTowardCompletion: true, practiceOnly: true,
  };
  const question = {
    id, question: 'Call price?', policyChecksum: 'a'.repeat(64),
    options: [{ id: 'a', text: '20%' }, { id: 'b', text: '40%' }],
    _gradingContext: { ...identity, receipt: 'receipt', sessionKind: 'replay', sessionTargetHands: 1 },
  };
  return {
    'reissue-questions': { sessionId, gameId, level: 1, attemptId: 'new', sessionKind: 'replay', targetHands: 1, questions: [question] },
    'record-question': { ...identity, evidence: { isCorrect: true }, feedback: { explanation: 'One fifth.' } },
    'save-progress': { attemptId: 'new', practiceOnly: true, diamondsEarned: 0 },
    'save-session': { attemptId: 'new', diamondsEarned: 0 },
  };
}
const ok = data => ({ ok: true, json: async () => ({ success: true, ...data }) });

test('signed replay keeps original choice and identity across interruption and refuses unsafe receipts', async () => {
  const responses = fixture('nonce');
  const calls = [];
  const op = skillReplay(miss, async (url, options) => {
    calls.push(JSON.parse(options.body));
    if (calls.length === 2) throw Error('network');
    return ok(responses[url.split('/').at(-1)]);
  }, 'nonce');
  await op.start();
  await assert.rejects(op.answer('a'));
  await assert.rejects(op.answer('b'));
  assert.equal((await op.answer('a')).correct, true);
  assert.deepEqual(calls[1], calls[2]);
  assert.deepEqual(calls.slice(3), [{ attemptId: 'new' }, { attemptId: 'new' }]);
  assert.equal(calls[0].parentAttemptId, 'attempt-1');
  assert.equal(calls[1].gradingReceipt, 'receipt');
  assert.equal(calls[1].isCorrect, undefined);
  responses['reissue-questions'].questions[0]._gradingContext.practiceOnly = false;
  await assert.rejects(skillReplay(miss, () => ok(responses['reissue-questions']), 'nonce').start());
});

test('Spanish and Portuguese mobile history loads the real comparison and the selected practice flow', async () => {
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  let replies;
  let portuguese = false;
  const component = load('src/components/training/lobby/TrainingSkillHistory.jsx', {
    'lessonRegistry.mjs': { lessonHrefForTopic },
    'skillReview.mjs': { skillLabel, skillTrends },
    'skillReplay.mjs': { skillReplay },
    'catalogPortuguese.mjs': await import('../src/lib/training/catalogPortuguese.mjs'),
    'flopPortuguese.mjs': await import('../src/lib/training/flopPortuguese.mjs'),
    'reviewedHandPresentation.mjs': { reviewedHandPresentation },
    'TrainingSkillReview.module.css': { default: {} },
    authUtils: { authedFetch: async (url, options) => {
      if (url.includes('get-sessions')) return ok(payload([row(1, 1, false)]));
      if (!replies) {
        replies = fixture(JSON.parse(options.body).sessionId);
        if (portuguese) {
          const q = replies['reissue-questions'].questions[0];
          Object.assign(q, { gameId, scenario: { isPsychology: true, description: 'Context' },
            options: ['a', 'b', 'c', 'd'].map(id => ({ id, text: 'Choice ' + id })),
            ptText: { prompt: 'O que fazer?', context: 'Contexto', labels: ['Pausar', 'Sair', 'Jogar', 'Esperar'] } });
          replies['record-question'].feedback.ptReview = 'Faça uma pausa.';
        }
      }
      if (portuguese && url.endsWith('record-question')) assert.equal(JSON.parse(options.body).selectedAnswer, 'b');
      return ok(replies[url.split('/').at(-1)]);
    } },
  });
  let tree;
  await act(async () => { tree = create(React.createElement(component, { game: { id: gameId }, es: true, focus: 'Pot Odds' })); });
  assert.equal(tree.root.findAllByType('td').length, 6);
  assert.equal(tree.root.findByType('a').props.href, lessonHrefForTopic('price-of-a-call') + '&lang=es');
  await act(async () => { tree.root.findByType('button').props.onClick(); });
  assert.equal(tree.root.findAllByType('button').length, 2);
  await act(async () => { tree.root.findAllByType('button')[0].props.onClick(); });
  assert.match(JSON.stringify(tree.toJSON()), /Correcto/);
  act(() => tree.unmount());
  replies = null;
  portuguese = true;
  await act(async () => { tree = create(React.createElement(component, { game: { id: gameId }, pt: true, focus: 'Pot Odds' })); });
  await act(async () => { tree.root.findByType('button').props.onClick(); });
  assert.match(JSON.stringify(tree.toJSON()), /O que fazer/);
  assert.deepEqual(tree.root.findAllByType('button').map(button => button.children[0]), ['Pausar', 'Sair', 'Jogar', 'Esperar']);
  assert.doesNotMatch(JSON.stringify(tree.toJSON()), /Faça uma pausa/);
  await act(async () => { tree.root.findAllByType('button')[1].props.onClick(); });
  assert.match(JSON.stringify(tree.toJSON()), /Faça uma pausa/);
  act(() => tree.unmount());
});
