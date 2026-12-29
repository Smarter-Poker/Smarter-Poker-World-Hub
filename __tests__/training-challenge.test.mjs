import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { TRAINING_LIBRARY } from '../src/data/TRAINING_LIBRARY.js';
import * as challenge from '../src/lib/training/trainingChallenge.mjs';
import * as coverage from '../src/lib/training/trainingReviewCoverage.mjs';
import { shareOrCopy } from '../src/lib/academy/shareUtils.js';

const { challengeRequest, challengeLinks, studyRooms } = challenge;
const base = 'https://smarter.poker';
const seed = 'duel_seed_example';
const token = 'example-payload.example-signature';
const joined = { id: '3b6afd5a-ff5b-4f04-a527-905fd40e8823', name: 'Study One', joined: true };
const other = { ...joined, id: 'ea8ccdd5-0952-45b7-8304-aa10be412251', name: 'Study Two' };
function receipt(gameId, sessionId = seed) {
  return {
    success: true, gameId, sessionId, count: 10, targetHands: 10, sessionKind: 'custom',
    duel: {
      gameId, duelId: 'duel_1234', duelToken: token, role: 'challenger', level: 1, targetHands: 10,
      variant: gameId === 'cash-005' ? 'plo4' : 'nlh',
      questionIds: Array.from({ length: 10 }, (_, i) => 'q' + i),
    },
  };
}

test('every catalog game uses its own level-one preset, role-specific sessions and the server scoreboard', () => {
  assert.equal(TRAINING_LIBRARY.length, 107);
  for (const { id } of TRAINING_LIBRARY) {
    const request = new URL(challengeRequest(id, seed), base);
    assert.equal(request.pathname, '/api/training/batch-preload');
    const params = request.searchParams;
    assert.equal(params.get('gameId'), id);
    assert.equal(params.get('createDuel'), '1');
    assert.equal(params.get('count'), '10');
    assert.equal(params.get('sessionId'), seed);
    if (id === 'cash-005') {
      assert.equal(params.get('variant'), 'plo4');
      assert.equal(params.get('bettingStructure'), 'pot_limit');
    }
    if (id === 'final-table-sim' || id === 'tournament-prep') assert.equal(params.get('format'), 'mtt');
    if (id.startsWith('psy-')) assert.equal(params.has('variant'), false);
    const links = challengeLinks(id, seed, receipt(id));
    const player = new URL(links.play, base);
    const rival = new URL(links.invite);
    for (const url of [player, rival]) {
      assert.equal(url.origin, base);
      assert.equal(url.pathname, '/hub/training/arena/' + id);
      assert.equal(url.searchParams.get('duelToken'), token);
      assert.equal(url.searchParams.get('level'), '1');
      assert.notEqual(url.searchParams.get('session'), seed);
      assert.equal(url.searchParams.get('sessionId'), url.searchParams.get('session'));
    }
    assert.notEqual(player.searchParams.get('session'), rival.searchParams.get('session'));
    assert.equal(player.searchParams.get('duelRole'), 'challenger');
    assert.equal(rival.searchParams.get('duelRole'), 'opponent');
    assert.equal(links.scores, '/hub/training/pvp-lobby?duelToken=' + token);
    const [room] = studyRooms(id, { success: true, groups: [joined] });
    const query = new URL(room.href, base).searchParams;
    assert.equal(query.get('roomId'), joined.id);
    assert.equal(query.get('pinSpot'), '/hub/training/arena/' + id + '?start=1&hands=10&source=study-group-share');
  }
});

test('rejects unrecognized games, mismatched or incomplete duel data and unrelated rooms', () => {
  const id = 'cash-005';
  const valid = receipt(id);
  assert.equal(challengeRequest('../admin', seed), null);
  assert.equal(challengeRequest(id, 'a&b'), null);
  assert.equal(challengeLinks(id, 'stale', valid), null);
  assert.equal(challengeLinks(id, seed, receipt('cash-004')), null);
  for (const invalid of [{ variant: 'nlh' }, { role: 'opponent' }, { gameId: 'adv-012' }, { targetHands: 9 },
    { questionIds: Array(10).fill('repeat') }, { duelToken: 'https://example.com/' }, { duelId: '&bad' }]) {
    assert.equal(challengeLinks(id, seed, { ...valid, duel: { ...valid.duel, ...invalid } }), null);
  }
  assert.equal(studyRooms(id, { success: false }), null);
  assert.deepEqual(studyRooms(id, { success: true, groups: [
    { ...joined, joined: false }, { ...joined, id: '../bad' }, { ...joined, joined: 'yes' }, null,
  ] }), []);
});

// Render the actual controls, replacing the authenticated request and
// browser share boundaries. No production invitation or post is created.
function mount(t, request, share = shareOrCopy) {
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const ts = require('typescript');
  const source = readFileSync(new URL('../src/components/training/lobby/TrainingChallenge.jsx', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    fileName: 'TrainingChallenge.jsx',
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, allowJs: true },
  }).outputText;
  const deps = {
    react: { default: React, ...React }, 'react/jsx-runtime': require('react/jsx-runtime'),
    '../../../lib/authUtils': { authedFetch: request },
    '../../../lib/academy/shareUtils': { shareOrCopy: share },
    '../../../lib/training/trainingChallenge.mjs': challenge,
    '../../../lib/training/trainingReviewCoverage.mjs': coverage,
    './TrainingChallenge.module.css': { default: {} },
  };
  const component = {};
  Function('require', 'exports', compiled)(specifier => deps[specifier], component);
  const render = (gameId, lang) => React.createElement(component.default, { gameId, lang });
  let view;
  act(() => { view = create(render('cash-005')); });
  t.after(() => act(() => view.unmount()));
  return {
    view, act, button: n => view.root.findAllByType('button')[n].props.onClick,
    status: () => view.root.findByProps({ role: 'status' }).children.join(''),
    update: (gameId, lang) => act(() => view.update(render(gameId, lang))),
  };
}

test('duel creation requires a tap, deduplicates attempts, preserves identity on retry and shares only the rival link', async t => {
  const requests = [];
  const shares = [];
  const { view, act, button, status, update } = mount(t, async path => {
    requests.push(path);
    if (requests.length === 1) throw Error('network');
    return { ok: true, json: async () => receipt('cash-005', new URL(path, base).searchParams.get('sessionId')) };
  }, async payload => {
    shares.push(payload);
    return shares.length === 1 ? { cancelled: true } : { ok: true, method: 'clipboard' };
  });
  assert.equal(requests.length, 0);
  const create = button(0);
  await act(async () => { await Promise.all([create(), create()]); });
  assert.equal(requests.length, 1);
  assert.match(status(), /try again/);
  await act(button(0));
  assert.equal(requests[0], requests[1]);
  assert.equal(shares.length, 0);
  update('cash-005', 'es');
  assert.equal(view.root.findByType('details').props.lang, 'es');
  await act(button(0));
  assert.equal(status(), '');
  await act(button(0));
  assert.equal(status(), 'Invitación copiada.');
  assert.equal(shares[0].url, challengeLinks('cash-005', seed, receipt('cash-005')).invite);
  update('cash-003', 'es');
  assert.equal(view.root.findAllByType('a').length, 0);
  update('bad');
  assert.equal(view.toJSON(), null);
});

test('signed-out users can sign in and members preview the selected room without automatic posting', async t => {
  const requests = [];
  const { view, act, button } = mount(t, async (path, options) => {
    requests.push([path, options.method || 'GET']);
    if (requests.length === 1) return { status: 401, ok: false };
    return { ok: true, json: async () => ({ success: true, groups: [joined, other] }) };
  });
  await act(button(0));
  assert.match(view.root.findByType('a').props.href, /^\/auth\/login\?redirect=/);
  await act(button(1));
  act(() => view.root.findByType('select').props.onChange({ target: { value: other.id } }));
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1], ['/api/training/study-groups', 'GET']);
  assert.equal(new URL(view.root.findByType('a').props.href, base).searchParams.get('roomId'), other.id);
});

test('manual invitation copy and public group finder remain usable without browser sharing or memberships', async t => {
  const { view, act, button } = mount(t, async path => ({
    ok: true, json: async () => path.includes('batch-preload')
      ? receipt('cash-005', new URL(path, base).searchParams.get('sessionId'))
      : { success: true, groups: [] },
  }), async () => ({ ok: false, method: 'failed' }));
  await act(button(0));
  await act(button(0));
  assert.match(view.root.findByType('input').props.value, /duelRole=opponent/);
  await act(button(1));
  assert.ok(view.root.findAllByType('a').some(a => a.props.href === '/hub/training/study-group-finder'));
});
