import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { TRAINING_LIBRARY } from '../src/data/TRAINING_LIBRARY.js';
import { lessons } from '../src/lib/training/catalogLessons.mjs';
import { coachCheck } from '../src/lib/training/coachCheck.server.mjs';

const opts = { secret: randomBytes(32).toString('hex'), now: Date.now() };
const check = (args, user = 'learner', options = opts) => coachCheck(args, user, options);
const start = { action: 'start', gameId: 'cash-003', lang: 'en' };
const grade = (question, answer, gameId = start.gameId, lang = start.lang) => ({
  action: 'grade', ticket: question.ticket, answer, gameId, lang,
});

test('each game and available focus can issue a separate unscored practice check in three languages', () => {
  assert.equal(TRAINING_LIBRARY.length, 107);
  for (const game of TRAINING_LIBRARY) {
    for (const skill of lessons[game.id]?.slice(1) || [undefined]) {
      for (const lang of ['en', 'es', 'pt']) {
        const first = check({ ...start, gameId: game.id, skill, lang });
        assert.equal(first.status, 200, game.id);
        assert.deepEqual(Object.keys(first.data), ['success', 'practiceOnly', 'question']);
        assert.equal(first.data.practiceOnly, true);
        const { question } = first.data;
        assert.deepEqual(Object.keys(question), ['prompt', 'unit', 'step', 'ticket']);
        assert.doesNotMatch(question.prompt, /undefined|NaN/);
        assert.deepEqual(Object.keys(JSON.parse(Buffer.from(question.ticket.split('.')[0], 'base64url').toString())),
          ['nonce', 'at', 'topic', 'step', 'level']);
        const wrong = check(grade(question, 0, game.id, lang));
        assert.equal(wrong.data.correct, false);
        assert.equal(wrong.data.question.step, 2);
        assert.notEqual(question.prompt, wrong.data.question.prompt);
      }
    }
  }
});

test('independent arithmetic from the prompts verifies reverse problems and scaffolded remediation', () => {
  for (const [game, kind] of [['cash-003', 'call'], ['mtt-009', 'bluff'], ['adv-011', 'spr'], ['adv-005', 'rate'], ['mtt-002', 'share']]) {
    const nums = q => q.prompt.match(/\d+/g).map(Number);
    const ask = q => {
      const [a, b, pot] = nums(q);
      if (kind === 'spr') return Math.min(a, b) / pot;
      if (kind === 'call') return 100 * b / (a + 2 * b);
      if (kind === 'bluff') return 100 * b / (a + b);
      return 100 * a / (a + b);
    };
    const initial = check({ ...start, gameId: game }).data.question;
    const exact = check(grade(initial, ask(initial), game));
    assert.equal(exact.data.correct, true, initial.prompt);
    const reverse = exact.data.question;
    const [a, b, c] = nums(reverse);
    const next = check(grade(reverse, kind === 'spr' ? Math.min(b, c) / a : a * b / 100, game));
    assert.equal(next.data.correct, true, reverse.prompt);
    assert.equal(next.data.question.step, 3);
    assert.equal(check(grade(next.data.question, 0, game)).data.question, null);
    const wrong = check(grade(initial, 0, game));
    assert.match(wrong.data.explanation, new RegExp('= ' + ask(initial) + ' '));
    const easy = wrong.data.question;
    const [x, y] = nums(easy);
    const answer = kind === 'spr' ? x / y : ['call', 'bluff'].includes(kind) ? 100 * y / x : 100 * x / y;
    const repaired = check(grade(easy, answer, game));
    assert.equal(repaired.data.correct, true, easy.prompt);
    const last = repaired.data.question;
    assert.equal(check(grade(last, ask(last), game)).data.correct, true, last.prompt);
    assert.notEqual(last.prompt, initial.prompt);
  }
});

test('bind tickets to the user, game, language, and time without accepting posted grades or affecting rewards', () => {
  const request = grade(check(start).data.question, 10);
  assert.deepEqual(check(request), check(request));
  assert.equal(check(request, 'someone else').status, 409);
  assert.equal(check(request, null).status, 401);
  assert.equal(check(request, 'learner', { ...opts, now: opts.now + 1200000 }).status, 409);
  assert.equal(check(start, 'learner', { secret: 'x'.repeat(32) }).status, 503);
  for (const args of [
    { ...start, skill: 'ladder' }, { ...start, gameId: '__proto__' }, { ...start, lang: 'de' },
    { ...request, gameId: 'cash-004' }, { ...request, lang: 'es' }, { ...request, userId: 'learner' },
    { ...request, correct: true }, { ...request, answer: '10' }, { ...request, answer: NaN },
    { ...request, ticket: 'xxx' + request.ticket }, { ...request, ticket: null },
  ]) assert.equal(check(args).data.success, false);
});

const require = createRequire(import.meta.url);
function load(fileName, imports) {
  const ts = require('typescript');
  const source = readFileSync(new URL('../' + fileName, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    fileName, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, allowJs: true },
  }).outputText;
  const module = {};
  new Function('require', 'exports', 'process', compiled)(specifier => {
    if (specifier.startsWith('react')) return require(specifier);
    const key = specifier.split('/').at(-1);
    if (imports[key]) return imports[key];
    throw Error(specifier);
  }, module, { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'fixture' } });
  return module.default;
}

test('diagnostic POST authenticates and rate limits before issuing an uncached ticket', async () => {
  let admit = true;
  let identity = { user: null, error: 'bad token' };
  const calls = [];
  const handler = load('pages/api/training/diagnostic.js', {
    serverAuth: { getServerUserWithFallback: async () => identity },
    supabaseServerClient: { createClient: () => ({}) },
    callerSupabase: {}, 'wave8Logic.mjs': {},
    apiRateLimit: { LIMITS: { write: 'write' }, applyRateLimit: (req, res, policy) => { calls.push(policy); return admit; } },
    trainingApiUtils: { withTiming() {} }, apiErrorHandler: { reportApiError(e) { throw e; } },
    'coachCheck.server.mjs': { coachCheck: check },
  });
  const req = { method: 'POST', body: start, headers: {} };
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, json(data) { this.data = data; } };
  await handler(req, res);
  assert.equal(res.code, 401);
  req.headers.authorization = 'Bearer fixture';
  await handler(req, res);
  assert.equal(res.code, 401);
  identity = { user: { id: 'learner' } };
  admit = false;
  await handler(req, res);
  assert.equal(res.code, 401);
  admit = true;
  await handler(req, res);
  assert.equal(res.code, 200);
  assert.ok(res.data.question.ticket);
  assert.deepEqual(calls, Array(4).fill('write'));
  assert.match(res.headers['Cache-Control'], /private, no-store/);
  assert.equal(res.headers.Vary, 'Authorization');
});

test('mobile check keeps one submission during rapid taps, honors retry and renders Portuguese remediation', async () => {
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const bodies = [];
  const component = load('src/components/training/lobby/TrainingCoachCheck.jsx', {
    'TrainingSkillReview.module.css': { default: {} },
    authUtils: { authedFetch: async (url, { body }) => {
      assert.equal(url, '/api/training/diagnostic');
      bodies.push(body);
      if (bodies.length === 2) throw new Error('offline');
      const { data, status } = check(JSON.parse(body));
      return { ok: status === 200, status, json: async () => data };
    } },
  });
  let tree;
  const submit = () => tree.root.findByType('form').props.onSubmit({ preventDefault() {} });
  await act(async () => { tree = create(React.createElement(component, { gameId: start.gameId, skill: 'call', lang: 'pt' })); });
  await act(async () => { await Promise.all([submit(), submit()]); });
  assert.equal(bodies.length, 1);
  assert.match(JSON.stringify(tree.toJSON()), /Equidade/);
  act(() => tree.root.findByType('input').props.onChange({ target: { value: '0' } }));
  await act(submit);
  assert.equal(tree.root.findByType('input').props.readOnly, true);
  await act(submit);
  assert.equal(bodies[1], bodies[2]);
  assert.match(JSON.stringify(tree.toJSON()), /Revise o cálculo/);
  assert.equal(tree.root.findByType('input').props.value, '');
  act(() => tree.unmount());
});

test('discipline, overlapping outs, AK combinations and rake teach their actual topic at every level', () => {
  const mental = TRAINING_LIBRARY.filter(game => game.id.startsWith('psy-'));
  assert.equal(mental.length, 20);
  for (const lang of ['en', 'es', 'pt']) {
    for (const { id } of mental) {
      const { prompt } = check({ ...start, gameId: id, lang }).data.question;
      assert.match(prompt, /plan/i);
      assert.doesNotMatch(prompt, /bet frequency|frecuencia de apuesta|frequência de aposta/i);
    }
    for (const [id, cue, solve, reverse, easy] of [
      ['psy-001', /plan/i, (a,b) => a * 100 / (a+b), (a,b) => a*b/100, (a,b) => a*100/b],
      ['cash-023', /flush/i, (a,b,c) => a+b-c, (a,b,c) => a+b-c, (a,b) => a-b],
      ['adv-004', /AK/, (a,b) => a*b, (a,b) => b/a, (a,b) => a*b],
      ['cash-017', /rake|comisión/i, (a,b) => a*b/100, (a,b) => b*100/a, (a,b) => a*b/100],
    ]) {
      const initial = check({ ...start, gameId: id, lang }).data.question;
      assert.match(initial.prompt, cue);
      const answer = (q, fn) => {
        const result = check(grade(q, Math.round(fn(...q.prompt.match(/\d+/g).map(Number))), id, lang));
        assert.equal(result.data.correct, true, q.prompt);
        return result.data.question;
      };
      answer(answer(initial, solve), reverse);
      const miss = check(grade(initial, 0, id, lang)).data;
      assert.equal(miss.correct, false);
      answer(miss.question, easy);
    }
  }
});
