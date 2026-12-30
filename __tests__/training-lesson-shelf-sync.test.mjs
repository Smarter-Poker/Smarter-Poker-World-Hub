import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { saveExample, readShelf, clearShelf, watchShelf, syncShelf, offlineLesson } from '../src/lib/training/lessonShelf.mjs';
import { resetPaceForTests } from '../src/lib/requestPace/pacedRouteBudget.mjs';
import * as shelfData from '../src/lib/training/lessonShelfData.mjs';

const require = createRequire(import.meta.url);
function browser(t) {
  const original = globalThis.window;
  const entries = new Map();
  const events = new EventTarget();
  globalThis.window = Object.assign(events, {
    navigator: { onLine: true },
    localStorage: {
      getItem: key => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, value),
      removeItem: key => entries.delete(key),
    },
  });
  resetPaceForTests();
  t.after(() => {
    resetPaceForTests();
    if (original === undefined) delete globalThis.window;
    else globalThis.window = original;
  });
  return events;
}

function response(data, status = 200) {
  return { ok: status === 200, status, json: async () => structuredClone(data) };
}

test('offline edits survive reconnect and a late acknowledgement cannot revive a deletion', async t => {
  const events = browser(t);
  const owner = 'learner-1';
  events.navigator.onLine = false;
  const reports = [];
  const writes = [];
  let remote = { success: true, owner, revision: 1, shelf: { saved: { 'mtt-001': 1 }, last: 'mtt-001' } };
  const fetch = async (url, options) => {
    assert.equal(url, '/api/training/preferences?scope=lessons');
    if (!options.body) return response(remote);
    // Simulate the next write window without sleeping through a real pacing interval.
    resetPaceForTests();
    const body = JSON.parse(options.body);
    writes.push(body);
    if (writes.length === 1) {
      saveExample('cash-001', null, owner);
      saveExample('spins-003', 3, owner);
    }
    remote = { ...body, revision: body.revision + 1, success: true };
    return response(remote);
  };
  const stop = watchShelf(owner, fetch, (_, status) => reports.push(status));
  t.after(stop);
  assert.ok(saveExample('cash-001', 2, owner));
  assert.equal(await syncShelf(owner, fetch), 'offline');
  events.navigator.onLine = true;
  events.dispatchEvent(new Event('online'));
  assert.equal(await syncShelf(owner, fetch), 'synced');
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[0].shelf.saved, { 'mtt-001': 1, 'cash-001': 2 });
  assert.deepEqual(remote.shelf, { saved: { 'mtt-001': 1, 'spins-003': 3 }, last: 'spins-003' });
  assert.ok(!JSON.stringify(writes).includes('token'));
  assert.deepEqual(readShelf(owner), remote.shelf);
  assert.equal(reports.at(-1), 'synced');
  stop();
  const before = reports.length;
  events.dispatchEvent(new Event('online'));
  assert.equal(reports.length, before);
});

test('guest and account shelves stay isolated, clears propagate and conflicts merge once', async t => {
  browser(t);
  const owner = 'learner-2';
  saveExample('cash-001', 2);
  saveExample('cash-002', 0, owner);
  saveExample('cash-003', 1, 'different');
  assert.deepEqual(readShelf(owner).saved, { 'cash-002': 0 });
  assert.deepEqual(readShelf().saved, { 'cash-001': 2 });
  assert.equal(await syncShelf(owner, async () => response({
    success: true, revision: 1, owner: 'different', shelf: readShelf('different'),
  })), 'error');
  let remote = { success: true, owner, revision: 0, shelf: { saved: {}, last: null } };
  let puts = 0;
  async function fetch(url, options) {
    if (!options.body) return response(remote);
    puts++;
    // Simulate the next write window without sleeping through a real pacing interval.
    resetPaceForTests();
    const body = JSON.parse(options.body);
    if (puts === 1) {
      remote = { ...remote, revision: 1, shelf: { saved: { 'adv-001': 1 }, last: 'adv-001' } };
      return response({}, 409);
    }
    assert.equal(body.owner, owner);
    assert.equal(body.revision, remote.revision);
    remote = { success: true, owner, revision: remote.revision + 1, shelf: body.shelf };
    return response(remote);
  }
  assert.equal(await syncShelf(owner, fetch), 'synced');
  assert.equal(puts, 2);
  assert.deepEqual(remote.shelf, { saved: { 'adv-001': 1, 'cash-002': 0 }, last: 'cash-002' });
  assert.ok(clearShelf(owner));
  remote = { ...remote, revision: 3, shelf: { saved: { ...remote.shelf.saved, 'cash-004': 2 }, last: 'cash-004' } };
  assert.equal(await syncShelf(owner, fetch), 'synced');
  assert.deepEqual(remote.shelf, { saved: { 'cash-004': 2 }, last: 'cash-004' });
  assert.deepEqual(readShelf('different').saved, { 'cash-003': 1 });
  assert.deepEqual(readShelf().saved, { 'cash-001': 2 });
});

test('a refusal leaves a pending edit without immediately retrying on focus or remount', async t => {
  browser(t);
  const owner = 'refused';
  let calls = 0;
  const fetch = () => {
    calls++;
    return response({}, 429);
  };
  assert.ok(saveExample('cash-005', 2, owner));
  assert.equal(await syncShelf(owner, fetch), 'error');
  assert.equal(await syncShelf(owner, fetch), 'error');
  assert.equal(calls, 1);
  assert.equal(readShelf(owner).saved['cash-005'], 2);
});

test('Portuguese offline exports are self-contained and escape public examples', () => {
  const html = offlineLesson('Aula', [{ question: '<unsafe>', facts: [], choices: [], answer: 'Sim', why: 'Teste' }], 'pt');
  assert.match(html, /lang="pt"/);
  assert.match(html, /Ver resposta/);
  assert.match(html, /Prática offline. Sem pontuação./);
  assert.doesNotMatch(html, /<unsafe>|<script|https?:/);
});

// Run the real HTTP handler against an in-memory PostgREST query double.
// Exercise auth checks before the shelf path and the actual CAS predicate.
function api() {
  const ts = require('typescript');
  const url = new URL('../pages/api/training/preferences.js', import.meta.url);
  const code = ts.transpileModule(readFileSync(url, 'utf8'), {
    fileName: url.pathname, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, allowJs: true },
  }).outputText;
  const rows = [];
  const supabase = {
    from(name) {
      assert.equal(name, 'training_tool_records');
      const filters = [];
      let insert, update;
      return {
        select() { return this; },
        eq(key, value) { filters.push([key, value]); return this; },
        update(data) { update = data; return this; },
        insert(data) { insert = data; return this; },
        maybeSingle() {
          if (insert) {
            if (rows.some(row => row.user_id === insert.user_id && row.tool_id === insert.tool_id && row.record_key === insert.record_key)) {
              return { error: { code: '23505' } };
            }
            rows.push(insert);
            return { data: insert };
          }
          const row = rows.find(item => filters.every(([key, value]) =>
            (key === 'data->>revision' ? String(item.data.revision) : item[key]) === value));
          if (row && update) Object.assign(row, update);
          return { data: row || null };
        },
      };
    },
  };
  const imports = name => {
    if (name.endsWith('lessonShelfData.mjs')) return shelfData;
    if (name.endsWith('serverAuth')) return { getServerUserWithFallback: req => ({ user: { id: req.account } }) };
    if (name.endsWith('trainingApiUtils')) return { withTiming: () => {}, withTrainingQueryTimeout: value => value };
    if (name.endsWith('supabaseServerClient')) return { createClient: () => supabase };
    if (name.endsWith('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {} } };
    if (name.endsWith('pacedRouteBudget.mjs')) return { TRAINING_PREFERENCES_SAVE: { limit: {} } };
    return {};
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', 'process', code)(imports, module, module.exports, {
    env: { NEXT_PUBLIC_SUPABASE_URL: 'fixture', SUPABASE_SERVICE_ROLE_KEY: 'fixture' },
  });
  return async (account, body) => {
    const req = { method: body ? 'PUT' : 'GET', headers: { authorization: 'Bearer fixture' }, account, body, query: { scope: 'lessons' } };
    const res = {
      headers: {}, setHeader(name, value) { this.headers[name] = value; },
      status(status) { this.code = status; return this; }, json(value) { this.body = value; },
    };
    await module.exports.default(req, res);
    assert.equal(res.headers['Cache-Control'], 'private, no-store');
    return res;
  };
}

test('API rejects switched accounts, invalid coordinates, duplicate insertion and stale revisions', async () => {
  const send = api();
  const owner = 'owner';
  const first = { owner, revision: 0, shelf: { saved: { 'cash-001': 3 }, last: 'cash-001' } };
  assert.equal((await send(owner)).body.revision, 0);
  assert.equal((await send('other', first)).code, 403);
  assert.equal((await send(owner, { ...first, shelf: { saved: { 'cash-001': 4 }, last: 'cash-001' } })).code, 400);
  assert.equal((await send(owner, { ...first, shelf: { ...first.shelf, answers: {} } })).code, 400);
  assert.equal((await send(owner, first)).body.revision, 1);
  assert.equal((await send(owner, first)).code, 409);
  assert.deepEqual((await send('other')).body.shelf.saved, {});
  assert.equal((await send(owner, { ...first, revision: 1 })).body.revision, 2);
  assert.equal((await send(owner, { ...first, revision: 1 })).code, 409);
  assert.deepEqual((await send(owner)).body.shelf, first.shelf);
});

test('open lesson observes Learn without extra traffic and releases its listener', async t => {
  const events = browser(t);
  const owner = 'qa';
  let reads = 0;
  const fetch = async () => {
    reads++;
    return response({ success: true, owner, revision: 0, shelf: { saved: {}, last: null } });
  };
  const closePage = watchShelf(owner, fetch, () => {});
  await syncShelf(owner, fetch);
  const states = [];
  const closeDialog = watchShelf(owner, fetch, (shelf, status) => states.push(status), { observeOnly: true });
  assert.deepEqual(states, ['synced']);
  assert.equal(reads, 1);
  events.dispatchEvent(new Event('offline'));
  assert.equal(states.at(-1), 'offline');
  closeDialog();
  events.dispatchEvent(new Event('offline'));
  assert.equal(states.length, 2);
  closePage();
});

test('lesson selection persists, ignores unknown values, and works with blocked storage', async t => {
  const events = browser(t);
  const { selectLanguage, watchLanguage, savedLanguage } = await import('../src/lib/training/lessonLanguage.mjs');
  const seen = [];
  const close = watchLanguage(value => seen.push(value));
  assert.equal(selectLanguage('pt'), true);
  assert.equal(savedLanguage(), 'pt');
  assert.equal(selectLanguage('bogus'), false);
  assert.equal(seen.at(-1), 'pt');
  events.localStorage.setItem = () => { throw new Error('disabled'); };
  assert.equal(selectLanguage('es'), true);
  assert.equal(seen.at(-1), 'es');
  close();
  selectLanguage('en');
  assert.equal(seen.at(-1), 'es');
});

test('only the exact bookmark contents acknowledge a write, independent of object key order', async t => {
  browser(t);
  const owner = 'ack-test';
  const desired = { saved: { 'cash-003': 2, 'cash-004': 0 }, last: 'cash-004' };
  const current = { success: true, owner, revision: 3, shelf: { saved: {}, last: null } };
  saveExample('cash-003', 2, owner);
  saveExample('cash-004', 0, owner);
  for (const shelf of [
    current.shelf, { ...desired, last: 'cash-003' }, { ...desired, saved: { 'cash-003': 1, 'cash-004': 0 } },
    { ...desired, saved: { ...desired.saved, 'cash-005': 1 } },
  ]) {
    resetPaceForTests();
    const status = await syncShelf(owner, async (_, options) => response(options.body
      ? { ...current, shelf, revision: 4 } : current));
    assert.equal(status, 'error');
    assert.deepEqual(readShelf(owner), desired);
  }
  resetPaceForTests();
  let writes = 0;
  const status = await syncShelf(owner, async (_, options) => {
    if (!options.body) return response(current);
    writes++;
    assert.deepEqual(JSON.parse(options.body).shelf, desired);
    return response({ ...current, revision: 4, shelf: { ...desired, saved: { 'cash-004': 0, 'cash-003': 2 } } });
  });
  assert.equal(writes, 1);
  assert.equal(status, 'synced');
  assert.deepEqual(readShelf(owner), desired);
});

test('direct lesson resumes once on first account read and leaves an answer in progress alone', async t => {
  browser(t);
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const ts = require('typescript');
  const fileName = 'src/components/training/lobby/TrainingLesson.jsx';
  const code = ts.transpileModule(readFileSync(new URL('../' + fileName, import.meta.url), 'utf8'), {
    fileName, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, allowJs: true },
  }).outputText;
  const game = { id: 'cash-003' };
  const sample = index => ({ question: 'Prompt ' + index, facts: [], choices: ['yes', 'no'], answer: 'yes', principle: 'test' });
  let release;
  const imports = {
    'lessonLanguage.mjs': { savedLanguage: () => 'en' },
    academyPrefs: { useAcademyPrefs: () => [{}] },
    'lessonShelf.mjs': { watchShelf, readShelf, saveExample },
    authUtils: { authedFetch: () => new Promise(resolve => { release = resolve; }) },
    'trainingSampleLessons.mjs': { trainingSampleLesson: () => sample(0) },
    'trainingExtraExample.mjs': { extraCount: () => 3, trainingExtraExample: (_, __, i) => sample(i + 1) },
    'formatQuestionPrompt.mjs': { formatTrainingQuestionPrompt: value => value },
    'lessonVideos.json': { default: [] }, 'lucide-react': { X: () => null },
    QuestionCardText: { default: ({ text }) => text },
  };
  const module = {};
  new Function('require', 'exports', code)(name => name.startsWith('react') ? require(name)
    : imports[name.split('/').at(-1)] || { default: () => null }, module);
  for (const answered of [false, true]) {
    const owner = 'direct-' + answered;
    let tree;
    act(() => { tree = create(React.createElement(module.default, { ownerId: owner, game })); });
    const prompt = () => tree.root.findByProps({ id: 'training-sample-prompt' }).children[0].props.text;
    const checked = () => tree.root.findAllByType('input')[0].props.checked;
    assert.equal(prompt(), 'Prompt 0');
    if (answered) act(() => tree.root.findAllByProps({ 'aria-pressed': false })[0].props.onClick());
    await act(async () => {
      release(response({ success: true, owner, revision: 3, shelf: { saved: { [game.id]: 2 }, last: game.id } }));
      assert.equal(await syncShelf(owner, () => assert.fail('unexpected additional fetch')), 'synced');
    });
    assert.equal(prompt(), answered ? 'Prompt 0' : 'Prompt 2');
    assert.equal(checked(), !answered);
    if (answered) {
      act(() => tree.root.findAllByType('button').find(button => button.children[0] === 'Next Example').props.onClick());
      assert.equal(prompt(), 'Prompt 1');
      assert.equal(readShelf(owner).saved[game.id], 2);
    }
    act(() => tree.unmount());
  }
});

test('readback of a committed edit after a lost response does not write a second revision', async t => {
  browser(t);
  const owner = 'recovery';
  let remote = { success: true, owner, revision: 0, shelf: { saved: {}, last: null } };
  let writes = 0;
  const fetch = async (_, options) => {
    if (!options.body) return response(remote);
    writes++;
    remote = { success: true, ...JSON.parse(options.body), revision: remote.revision + 1 };
    throw new Error('response lost');
  };
  saveExample('cash-003', 2, owner);
  assert.equal(await syncShelf(owner, fetch), 'error');
  resetPaceForTests();
  assert.equal(await syncShelf(owner, fetch), 'synced');
  assert.equal(writes, 1);
  assert.deepEqual(readShelf(owner), remote.shelf);
  remote = { ...remote, revision: 2, shelf: { saved: {}, last: null } };
  assert.equal(await syncShelf(owner, fetch), 'synced');
  assert.deepEqual(readShelf(owner), remote.shelf);
});

test('lesson fallback respects the saved language and retries the failed import once per tap', async t => {
  browser(t);
  window.localStorage.setItem('sp_training_language_v1', 'pt');
  const ts = require('typescript');
  const fileName = 'src/components/training/lobby/TrainingLessonDialog.jsx';
  const code = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, allowJs: true },
  }).outputText;
  const language = await import('../src/lib/training/lessonLanguage.mjs');
  let loading;
  const module = {};
  new Function('require', 'exports', code)(name => name.startsWith('react') ? require(name)
    : name === 'next/dynamic' ? { default: (_, options) => { loading = options.loading; } }
    : name.endsWith('lessonLanguage.mjs') ? language : { default: {} }, module);
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  let view;
  act(() => { view = create(React.createElement(loading)); });
  t.after(() => act(() => view.unmount()));
  assert.equal(view.root.findByType('h2').children[0], 'Carregando aula…');
  const retry = t.mock.fn();
  act(() => view.update(React.createElement(loading, { error: Error('offline'), retry })));
  assert.equal(view.root.findByType('h2').children[0], 'Aula indisponível');
  const buttons = view.root.findAllByType('button');
  assert.deepEqual(buttons.map(b => b.children[0]), ['Tentar de novo', 'Fechar']);
  buttons[0].props.onClick();
  assert.equal(retry.mock.callCount(), 1);
});
