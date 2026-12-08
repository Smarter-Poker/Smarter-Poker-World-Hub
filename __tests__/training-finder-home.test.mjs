import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { TRAINING_LIBRARY } from '../src/data/TRAINING_LIBRARY.js';
import * as filters from '../src/lib/training/trainingLobbyFilter.mjs';
import * as headerHelp from '../src/components/smarterdesign/headerHelp.js';
import * as scrollLock from '../src/lib/scrollLock.js';

const require = createRequire(import.meta.url);
const React = require('react');
const { create, act } = require('react-test-renderer');
const ts = require('typescript');
const folder = new URL('../src/components/training/', import.meta.url);

function component(file, imports = {}) {
  const code = ts.transpileModule(readFileSync(new URL(file, folder), 'utf8'), {
    fileName: file,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, allowJs: true },
  }).outputText;
  const module = { exports: {} };
  const resolve = name => {
    if (name.endsWith('.module.css')) return { default: {} };
    return imports[name] ?? require(name);
  };
  new Function('require', 'module', 'exports', code)(resolve, module, module.exports);
  return module.exports.default;
}

const Dialog = component('lobby/TrainingLobbyDialog.jsx', { '../../../lib/scrollLock': scrollLock });
const Home = component('TrainingFinderHome.js', {
  'next/link': { default: props => React.createElement('a', props) },
  './TrainingGameArt': { default: ({ gameId }) => React.createElement('img', { 'data-art': gameId, alt: '' }) },
  './lobby/TrainingLobbyDialog': { default: Dialog },
  '../smarterdesign/headerHelp': headerHelp,
  '../../lib/training/trainingLobbyFilter.mjs': filters,
});
const Nav = component('TrainingFinderNav.js');
const featured = ['cash-001', 'mtt-003', 'spins-001', 'psy-003'];

function render(t) {
  const handlers = Object.fromEntries(['onBrowse', 'onWarmup', 'onGame', 'onTab'].map(key => [key, t.mock.fn()]));
  // Give the real dialog its native open/close lifecycle at the DOM boundary.
  const dialog = Object.assign(new EventTarget(), {
    open: false, showModal() { this.open = true; }, close() { this.open = false; },
  });
  let tree;
  act(() => {
    tree = create(React.createElement(Home, { games: TRAINING_LIBRARY, ...handlers },
      React.createElement(Nav, { tab: 'home', onTab: handlers.onTab })), {
      createNodeMock: node => node.type === 'dialog' ? dialog : null,
    });
  });
  t.after(() => act(() => tree.unmount()));
  return { root: tree.root, handlers, dialog };
}

function tiles(root) {
  return root.findAll(node => node.type === 'button' && node.props['data-finder-game']);
}

test('Finder starts with the approved four games and opens the canonical game, catalog, warmup and Leak Finder', t => {
  const { root, handlers } = render(t);
  assert.deepEqual(tiles(root).map(tile => tile.props['data-finder-game']), featured);
  for (const tile of tiles(root)) {
    const id = tile.props['data-finder-game'];
    const game = TRAINING_LIBRARY.find(item => item.id === id);
    assert.equal(tile.props['aria-label'], 'Open ' + game.name);
    assert.equal(tile.findByType('img').props['data-art'], id);
    act(() => tile.props.onClick());
    assert.equal(handlers.onGame.mock.calls.at(-1).arguments[0], game);
  }
  const nav = root.findByType('nav');
  assert.equal(nav.props['aria-label'], 'Training Games Menu');
  const links = nav.findAllByType('a');
  assert.deepEqual(links.map(link => link.props.children), ['Home', 'All Games', 'Tools', 'Study Plan', 'Progress']);
  assert.equal(links[0].props['aria-current'], 'page');
  const browse = root.findAllByType('a').find(link => link.props.href === links[1].props.href && !links.includes(link));
  assert.ok(browse);
  assert.equal(browse.props.href, '/hub/training?tab=games');
  const click = { button: 0, preventDefault: t.mock.fn() };
  act(() => { browse.props.onClick(click); links[1].props.onClick(click); });
  assert.equal(handlers.onBrowse.mock.callCount(), 1);
  assert.deepEqual(handlers.onTab.mock.calls[0].arguments, ['games']);
  const warmup = root.findByProps({ 'data-start-training-cta': 'true' });
  assert.ok(warmup.props.children.some(child => typeof child === 'string' && child.includes('10-Hand Warmup')));
  act(() => warmup.props.onClick());
  assert.equal(handlers.onWarmup.mock.callCount(), 1);
  const leaks = root.findAllByType('a').find(link => link.props['data-personal-assistant-leaks']);
  assert.equal(leaks.props.href, '/hub/personal-assistant/leaks?source=training-home');
  assert.ok(leaks.props.children.includes('Fix My Leaks'));
});

test('every catalog game is searchable by title and clearing an empty result restores the featured grid', t => {
  const { root } = render(t);
  const input = root.findByType('input');
  assert.equal(input.props.type, 'search');
  assert.equal(input.props.placeholder, 'Search All ' + TRAINING_LIBRARY.length + ' Games');
  function search(query) { act(() => input.props.onChange({ target: { value: query } })); }
  for (const game of TRAINING_LIBRARY) {
    search(game.name);
    assert.ok(tiles(root).some(tile => tile.props['data-finder-game'] === game.id), game.name);
  }
  search('zzzz-nonexistent');
  assert.deepEqual(tiles(root), []);
  assert.equal(root.findByProps({ role: 'status' }).props.children, 'No Matching Games');
  search('');
  assert.deepEqual(tiles(root).map(tile => tile.props['data-finder-game']), featured);
});

test('the accessible help trigger opens and dismisses the named native dialog', t => {
  const { root, dialog } = render(t);
  const help = root.findByProps({ 'aria-label': 'Training Games Help' });
  assert.equal(help.type, 'button');
  assert.equal(help.props['aria-haspopup'], 'dialog');
  const labelId = root.findByType('dialog').props['aria-labelledby'];
  assert.equal(root.findByProps({ id: labelId }).props.children, 'Training Games Help');
  assert.equal(dialog.open, false);
  act(() => help.props.onClick());
  assert.equal(dialog.open, true);
  act(() => root.findByProps({ 'aria-label': 'Close Training Help' }).props.onClick());
  assert.equal(dialog.open, false);
});
