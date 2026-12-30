import { lessons, exerciseSelectionError } from '../src/lib/training/catalogLessons.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { TRAINING_LIBRARY } from '../src/data/TRAINING_LIBRARY.js';
import * as wizard from '../src/lib/training/trainingGameWizard.mjs';
import * as lobbyFilters from '../src/lib/training/trainingLobbyFilter.mjs';
import * as gameAnswerSource from '../src/lib/training/gameAnswerSource.mjs';
import * as trainingPresets from '../src/lib/training/trainingPresets.mjs';
import * as leaderboardQualification from '../src/lib/training/leaderboardQualification.mjs';
import * as headerHelp from '../src/components/smarterdesign/headerHelp.js';
import * as scrollLock from '../src/lib/scrollLock.js';
import { resolveTrainingFinderTab, TRAINING_FINDER_TABS } from '../src/lib/training/trainingFinderTabs.mjs';
import * as countLabelModule from '../src/lib/format/countLabel.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');
const LOBBY = fileURLToPath(new URL('../src/components/training/lobby/', import.meta.url));
const { DEFAULT_LOBBY_FILTERS, filterAndSortTrainingGames, buildLobbySections } = lobbyFilters;
const componentCache = new Map();

// Execute the real lobby components together, including real Cards and Shelves.
// Only non-behavioral CSS/art, Next's routing boundary and the native-dialog
// boundary are replaced. Browser focus, scrolling and modal dismissal are
// verified separately; this suite never calls authenticated services.
function loadComponent(name) {
  const filename = path.resolve(LOBBY, name.endsWith('.jsx') ? name : `${name}.jsx`);
  assert.ok(filename.startsWith(LOBBY), `Unexpected component outside the lobby: ${name}`);
  if (componentCache.has(filename)) return componentCache.get(filename);
  const module = { exports: {} };
  componentCache.set(filename, module.exports);
  const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, allowJs: true },
  }).outputText;
  const imports = (specifier) => {
    if (specifier === 'react' || specifier === 'react/jsx-runtime' || specifier === 'lucide-react') return require(specifier);
    if (specifier === 'next/link') return { default: ({ children, ...props }) => React.createElement('a', props, children) };
    if (specifier === './TrainingLobby.module.css') return { default: new Proxy({}, { get: (_, key) => String(key) }) };
    if (specifier === '../TrainingGameArt') return { default: ({ gameId }) => React.createElement('div', { 'data-art-game': gameId }) };
    if (specifier === './TrainingLobbyDialog') return { default: ({ open, children, labelledBy }) => open
      ? React.createElement('dialog', { open: true, 'aria-labelledby': labelledBy }, children) : null };
    // The lobby's header help is the shared #SMARTERDESIGN chrome "?" icon.
    if (specifier === '../../smarterdesign/headerHelp') return { SD_HEADER_HELP_ICON: '/images/smarterdesign/header-help.webp' };
    if (specifier.endsWith('/pioV31GameIds.mjs')) return require('../src/lib/training/pioV31GameIds.mjs');
    if (specifier.endsWith('/trainingGameWizard.mjs')) return wizard;
    if (specifier.endsWith('/trainingLobbyFilter.mjs')) return lobbyFilters;
    if (specifier.endsWith('/gameAnswerSource.mjs')) return gameAnswerSource;
    if (specifier.endsWith('/trainingPresets.mjs')) return trainingPresets;
    if (specifier.endsWith('/leaderboardQualification.mjs')) return leaderboardQualification;
    if (specifier === '../../../lib/authUtils') return { getAuthUser: () => null, authedFetch: async () => ({ ok: false }) };
    if (specifier.endsWith('/format/countLabel.mjs')) return countLabelModule;
    if (specifier.startsWith('./')) return loadComponent(specifier.slice(2));
    assert.fail(`Unexpected dependency in ${name}: ${specifier}`);
  };
  new Function('require', 'module', 'exports', compiled)(imports, module, module.exports);
  componentCache.set(filename, module.exports);
  return module.exports;
}

const Controls = loadComponent('TrainingLobbyControls').default;
const Results = loadComponent('TrainingLobbyResults').default;
const SortBar = loadComponent('TrainingSortBar').default;
const Header = loadComponent('TrainingLobbyHeader').default;
const Preview = loadComponent('TrainingGamePreviewSheet').default;
const LeaderboardProgress = loadComponent('TrainingLeaderboardProgress').default;

function render(t, Component, props) {
  let tree;
  act(() => { tree = create(React.createElement(Component, props)); });
  t.after(() => act(() => tree.unmount()));
  return tree;
}

function text(value) {
  if (Array.isArray(value)) return value.map(text).join('');
  if (value == null || typeof value === 'boolean') return '';
  if (typeof value === 'object') return text(value.props?.children);
  return String(value);
}

function button(tree, label) {
  const matches = tree.root.findAll((node) => node.type === 'button' && text(node.props.children).trim() === label);
  assert.equal(matches.length, 1, `Expected one ${label} button`);
  return matches[0];
}

function cards(tree) {
  return tree.root.findAll((node) => node.type === 'article' && node.props['data-training-game-card']);
}

function resultsProps(filters = DEFAULT_LOBBY_FILTERS, callbacks = {}, context = {}, games = TRAINING_LIBRARY) {
  const items = filterAndSortTrainingGames(games, filters, context);
  return {
    sections: buildLobbySections(items, filters),
    filters,
    onStart() {}, onOpenPreview() {}, onToggleFavorite() {},
    ...callbacks,
  };
}

test('all categories stay selectable and cross-mode selections produce real matching games', (t) => {
  const counts = Object.fromEntries(['MTT', 'CASH', 'SPINS', 'ADVANCED', 'PSYCHOLOGY'].map((category) => [category, TRAINING_LIBRARY.filter((game) => game.category === category).length]));
  let nextPatch;
  let filters = { ...DEFAULT_LOBBY_FILTERS, group: 'DRILLS', category: 'CASH' };
  const props = () => ({
    filters, counts, totalCount: TRAINING_LIBRARY.length, filteredCount: 1, favoriteCount: 0,
    onUpdateFilters(patch) { nextPatch = patch; }, onResetFilters() {}, onOpenFiltersSheet() {},
  });
  const tree = render(t, Controls, props());
  const cases = [
    ['advanced', 'ADVANCED', 'LABS'], ['cash', 'CASH', 'DRILLS'],
    ['psychology', 'PSYCHOLOGY', 'LABS'], ['mtt', 'MTT', 'DRILLS'],
    ['spins', 'SPINS', 'DRILLS'], ['all', 'ALL', 'ALL'],
  ];
  for (const [buttonId, category, group] of cases) {
    const visibleCategories = tree.root.findAll((node) => node.type === 'button' && node.props['data-category-tab']);
    assert.equal(visibleCategories.length, 6);
    act(() => tree.root.findByProps({ 'data-category-tab': buttonId }).props.onClick());
    filters = { ...filters, ...nextPatch };
    assert.equal(filters.group, group);
    assert.equal(filters.category, category);
    const matches = filterAndSortTrainingGames(TRAINING_LIBRARY, filters);
    assert.ok(matches.length > 0, `${category} must not be accidentally excluded by the prior mode`);
    if (category !== 'ALL') assert.ok(matches.every((item) => item.game.category === category));
    else assert.equal(matches.length, TRAINING_LIBRARY.length);
    act(() => tree.update(React.createElement(Controls, props())));
    assert.equal(tree.root.findByProps({ 'data-category-tab': buttonId }).props['aria-pressed'], true);
  }
});

test('search, clear, favorites and mode controls preserve the real filter contract', (t) => {
  let patch;
  let opened = 0;
  let filters = { ...DEFAULT_LOBBY_FILTERS };
  const props = () => ({ filters, totalCount: TRAINING_LIBRARY.length, filteredCount: 107, counts: {}, favoriteCount: 1,
    onUpdateFilters(next) { patch = next; }, onResetFilters() {}, onOpenFiltersSheet() { opened += 1; } });
  const tree = render(t, Controls, props());
  const game = TRAINING_LIBRARY.find((entry) => entry.id === 'mtt-018');
  act(() => tree.root.findByType('input').props.onChange({ target: { value: game.name } }));
  filters = { ...filters, ...patch };
  assert.deepEqual(filterAndSortTrainingGames(TRAINING_LIBRARY, filters).map((item) => item.game.id), [game.id]);
  act(() => tree.update(React.createElement(Controls, props())));
  act(() => tree.root.findByProps({ 'aria-label': 'Clear Search' }).props.onClick());
  assert.equal(patch.query, '');
  act(() => tree.root.findByProps({ 'data-open-filters-sheet': 'true' }).props.onClick());
  assert.equal(opened, 1);
  act(() => tree.root.findByProps({ 'data-favorites-toggle': 'true' }).props.onClick());
  assert.equal(patch.favoritesOnly, true);
  assert.equal(patch.group, 'ALL');
  assert.equal(patch.category, 'ALL');
  act(() => tree.root.findByProps({ 'data-group-plate': 'LABS' }).props.onClick());
  assert.deepEqual(patch, { group: 'LABS', category: 'ALL', favoritesOnly: false });
});

test('the All Games tab exposes one complete paginated catalog without shelf navigation', (t) => {
  const tree = render(t, Results, resultsProps(DEFAULT_LOBBY_FILTERS, { allowShelves: false }));
  assert.equal(tree.root.findByProps({ 'data-lobby-layout': 'grid' }).type, 'div');
  const visible = [];
  while (true) {
    visible.push(...cards(tree).map(card => card.props['data-game-id']));
    const next = button(tree, 'Next');
    if (next.props.disabled) break;
    act(() => next.props.onClick());
  }
  const reviewed = TRAINING_LIBRARY.filter(lobbyFilters.canStartTrainingGame);
  assert.ok(reviewed.length > 0);
  assert.deepEqual(new Set(visible.slice(0, reviewed.length)), new Set(reviewed.map(game => game.id)));
  assert.equal(visible.length, TRAINING_LIBRARY.length);
  assert.deepEqual(new Set(visible), new Set(TRAINING_LIBRARY.map(game => game.id)));
});

test('default shelves expose all 107 canonical games exactly once and keep card actions distinct', (t) => {
  let started, configured, favorited;
  const tree = render(t, Results, resultsProps(DEFAULT_LOBBY_FILTERS, {
    onStart(game) { started = game; }, onOpenPreview(item) { configured = item; }, onToggleFavorite(id) { favorited = id; },
  }));
  const displayed = cards(tree);
  assert.equal(TRAINING_LIBRARY.length, 107);
  assert.equal(displayed.length, TRAINING_LIBRARY.length);
  assert.deepEqual(new Set(displayed.map((card) => card.props['data-game-id'])), new Set(TRAINING_LIBRARY.map((game) => game.id)));
  assert.equal(tree.root.findByProps({ 'data-lobby-layout': 'shelves' }).type, 'div');
  const card = displayed[0];
  const id = card.props['data-game-id'];
  act(() => card.findByProps({ 'data-play-game': id }).props.onClick());
  assert.equal(started, TRAINING_LIBRARY.find((game) => game.id === id));
  act(() => card.findByProps({ 'data-preview-game': id }).props.onClick());
  assert.equal(configured.game.id, id);
  assert.ok(configured.meta.preset);
  act(() => card.findByProps({ 'data-favorite-game': id }).props.onClick());
  assert.equal(favorited, id);
  assert.equal(card.findByProps({ 'data-favorite-game': id }).props['aria-pressed'], false);
});

test('category and list results page through real games without duplicate or missing entries', (t) => {
  const filters = { ...DEFAULT_LOBBY_FILTERS, group: 'DRILLS', category: 'MTT' };
  const props = resultsProps(filters);
  const expectedIds = filterAndSortTrainingGames(TRAINING_LIBRARY, filters).map((item) => item.game.id);
  const tree = render(t, Results, props);
  const seen = [];
  assert.equal(cards(tree).length, 8);
  while (true) {
    seen.push(...cards(tree).map((card) => card.props['data-game-id']));
    const next = button(tree, 'Next');
    if (next.props.disabled) break;
    act(() => next.props.onClick());
  }
  assert.deepEqual(seen, expectedIds);
  assert.equal(new Set(seen).size, expectedIds.length);
  act(() => tree.update(React.createElement(Results, { ...props, viewMode: 'list' })));
  assert.equal(tree.root.findByProps({ 'data-lobby-layout': 'list' }).type, 'div');
  assert.ok(cards(tree).every((card) => card.props['data-category'] === 'mtt'));
});

test('View All selects the shelf category, while favorites stay in a direct result view', (t) => {
  let selected;
  const tree = render(t, Results, resultsProps(DEFAULT_LOBBY_FILTERS, { onUpdateFilters(patch) { selected = patch; } }));
  act(() => tree.root.findByProps({ 'aria-label': 'View All Tournaments Games' }).props.onClick());
  assert.deepEqual(selected, { category: 'MTT', group: 'DRILLS', favoritesOnly: false });
  const favoriteIds = new Set(['mtt-001', 'cash-001']);
  const filters = { ...DEFAULT_LOBBY_FILTERS, favoritesOnly: true };
  act(() => tree.update(React.createElement(Results, resultsProps(filters, {}, { favoriteIds }))));
  assert.equal(tree.root.findAll((node) => node.type === 'section' && node.props['data-training-shelf']).length, 0);
  assert.deepEqual(new Set(cards(tree).map((card) => card.props['data-game-id'])), favoriteIds);
  for (const id of favoriteIds) assert.equal(tree.root.findByProps({ 'data-favorite-game': id }).props['aria-pressed'], true);
});

test('under-review favorites remain visible without launch paths, including preview and warmup', t => {
  const available = TRAINING_LIBRARY.find(lobbyFilters.canStartTrainingGame);
  const pending = { ...available, id: 'cash-999', name: 'Unreviewed Sample' };
  const favoriteIds = new Set([pending.id, available.id]);
  const onStart = t.mock.fn();
  const onToggleFavorite = t.mock.fn();
  const tree = render(t, Results, resultsProps({ ...DEFAULT_LOBBY_FILTERS, favoritesOnly: true },
    { onStart, onToggleFavorite }, { favoriteIds }, [available, pending]));
  const [first, card] = cards(tree);
  assert.equal(first.props['data-training-play-game'], available.id);
  assert.equal(card.props['data-game-id'], pending.id);
  assert.equal(card.props['data-training-play-game'], undefined);
  assert.match(text(card), /Under Review/);
  assert.equal(card.findAllByProps({ 'data-play-game': pending.id }).length, 0);
  assert.equal(card.findByProps({ 'aria-label': `${pending.name} Under Review` }).props.disabled, true);
  act(() => card.props.onClick({ target: {} }));
  act(() => card.findByProps({ 'data-favorite-game': pending.id }).props.onClick());
  assert.equal(onToggleFavorite.mock.callCount(), 1);
  const item = filterAndSortTrainingGames([pending], DEFAULT_LOBBY_FILTERS)[0];
  const preview = render(t, Preview, { item, onClose() {}, onLaunch: onStart });
  const art = preview.root.findByProps({ 'data-preview-art-launch': pending.id });
  assert.equal(art.props.disabled, true);
  act(() => art.props.onClick());
  assert.doesNotMatch(text(preview.root), /Play Drill/);
  const sort = render(t, SortBar, { filters: DEFAULT_LOBBY_FILTERS, fiveMinuteLeakFix: { game: pending }, onPlayGame: onStart });
  const warmup = sort.root.findByProps({ 'data-training-warmup': 'true' });
  assert.equal(warmup.props.disabled, true);
  act(() => warmup.props.onClick());
  assert.equal(onStart.mock.callCount(), 0);
  const header = render(t, Header, { heroGame: available, continueTarget: { game: pending }, onPlayGame: onStart });
  act(() => button(header, 'Quick Play').props.onClick());
  assert.equal(onStart.mock.calls[0].arguments[0], available);
});

for (const [gameId, plaque] of [['adv-002', 'Suit Comparison'], ['adv-006', 'Pot Math'], ['adv-013', 'Card Removal']])
test(gameId + ' advertises the reviewed exercise and launches without stack or variant overrides', t => {
  const item = filterAndSortTrainingGames(TRAINING_LIBRARY, DEFAULT_LOBBY_FILTERS)
    .find(entry => entry.game.id === gameId);
  assert.equal(item.meta.stackBb, null);
  assert.equal(item.meta.plaqueLabel, plaque);
  const onLaunch = t.mock.fn();
  const preview = render(t, Preview, { item, defaultVariant: 'plo5', onLaunch, onClose() {} });
  assert.equal(preview.root.findAllByType('fieldset').length, 0);
  act(() => button(preview, 'Play Drill').props.onClick());
  assert.deepEqual(onLaunch.mock.calls[0].arguments, [item.game, {}]);
});

test('reviewed mental-game previews launch without hidden poker filters', t => {
  const item = filterAndSortTrainingGames(TRAINING_LIBRARY, DEFAULT_LOBBY_FILTERS)
    .find(entry => entry.game.category === 'PSYCHOLOGY' && lobbyFilters.canStartTrainingGame(entry.game));
  const onLaunch = t.mock.fn();
  const preview = render(t, Preview, { item, defaultVariant: 'plo5', onLaunch, onClose() {} });
  act(() => button(preview, 'Play Drill').props.onClick());
  assert.deepEqual(onLaunch.mock.calls[0].arguments, [item.game, {}]);
});

test('sort, layout, warmup and History retain their live action destinations', (t) => {
  let sort, layout, launched;
  const warmup = { game: TRAINING_LIBRARY.find(lobbyFilters.canStartTrainingGame), basis: 'daily-warmup', overrides: { questionsCount: 10, variant: 'nlh' } };
  const tree = render(t, SortBar, {
    filters: DEFAULT_LOBBY_FILTERS, filteredCount: 107, totalCount: 107, viewMode: 'grid',
    onSortChange(...args) { sort = args; }, onViewModeChange(value) { layout = value; },
    fiveMinuteLeakFix: warmup, onPlayGame(...args) { launched = args; },
  });
  act(() => tree.root.findByType('select').props.onChange({ target: { value: 'stack:desc' } }));
  assert.deepEqual(sort, ['stack', 'desc']);
  act(() => tree.root.findByProps({ 'data-training-view': 'list' }).props.onClick());
  assert.equal(layout, 'list');
  act(() => tree.root.findByProps({ 'data-training-warmup': 'true' }).props.onClick());
  assert.deepEqual(launched, [warmup.game, warmup.overrides]);
  assert.equal(tree.root.findByType('a').props.href, '/hub/session-history');
});

test('quick play and replay use the selected game while the Jarvis button opens Personal Assistant', (t) => {
  const [heroGame, otherGame] = TRAINING_LIBRARY.filter(lobbyFilters.canStartTrainingGame);
  const continueTarget = { game: otherGame, preset: { variant: 'nlh', questionsCount: 10 } };
  let launched;
  const onPlayGame = (...args) => { launched = args; };
  const tree = render(t, Header, { heroGame, onPlayGame });
  act(() => tree.root.findByProps({ 'data-start-training-cta': 'true' }).props.onClick());
  assert.equal(launched[0], heroGame);
  act(() => tree.update(React.createElement(Header, { heroGame, continueTarget, onPlayGame })));
  act(() => button(tree, 'Play Again').props.onClick());
  assert.deepEqual(launched, [continueTarget.game, continueTarget.preset]);
  const assistant = tree.root.findByProps({ 'data-personal-assistant-leaks': 'true' });
  assert.equal(assistant.props.href, '/hub/personal-assistant/leaks?source=training-home');
  assert.equal(assistant.findByType('img').props.src, '/images/jarvis-avatar.webp');
});

test('Configure changes variant and street before launching the same canonical game', (t) => {
  const item = filterAndSortTrainingGames(TRAINING_LIBRARY, DEFAULT_LOBBY_FILTERS).find((entry) => entry.game.id === 'cash-005');
  let closed = 0;
  let launched;
  // The reviewed Omaha bank is fixed. Simulate a configurable hand instead.
  item.game = { ...item.game, isCatalogExercise: false };
  const HandPreview = component('lobby/TrainingGamePreviewSheet.jsx', {
    '../../../lib/training/pioV31GameIds.mjs': require('../src/lib/training/pioV31GameIds.mjs'),
    '../../../lib/training/trainingLobbyFilter.mjs': { canStartTrainingGame: game => game?.id === item.game.id },
    '../../../lib/training/trainingPresets.mjs': trainingPresets,
    '../TrainingGameArt': { default: () => null },
    './TrainingLobbyDialog': { default: ({ children }) => children },
  });
  const tree = render(t, HandPreview, { item, defaultVariant: 'ALL', isFavorite: false,
    onClose() { closed += 1; }, onLaunch(...args) { launched = args; }, onToggleFavorite() {} });
  act(() => button(tree, 'PLO5').props.onClick());
  act(() => button(tree, 'Turn').props.onClick());
  assert.equal(button(tree, 'PLO5').props['aria-pressed'], true);
  assert.equal(button(tree, 'Turn').props['aria-pressed'], true);
  act(() => button(tree, 'Play Drill').props.onClick());
  assert.equal(closed, 1);
  assert.equal(launched[0], item.game);
  assert.deepEqual(launched[1], { variant: 'plo5', bettingStructure: 'pot_limit', targetStreet: 'turn' });
});

test('TrainingLeaderboardProgress shows qualification progress for provisional players and stays hidden otherwise', (t) => {
  const hiddenSignedOut = render(t, LeaderboardProgress, { initialEntry: null });
  assert.equal(hiddenSignedOut.toJSON(), null);

  const hiddenQualified = render(t, LeaderboardProgress, {
    initialEntry: { questionsAnswered: 120, minQuestions: 100, questionsToQualify: 0, qualified: true },
  });
  assert.equal(hiddenQualified.toJSON(), null);

  const provisional = render(t, LeaderboardProgress, {
    initialEntry: { questionsAnswered: 21, minQuestions: 100, questionsToQualify: 79, qualified: false },
  });
  const section = provisional.root.findByProps({ 'data-lobby-leaderboard-progress': 'true' });
  assert.match(text(section), /21 \/ 100 Verified · 79 More Answers To Rank/);
  const bar = provisional.root.findByProps({ role: 'progressbar' });
  assert.equal(bar.props['aria-valuenow'], 21);
  assert.equal(bar.props['aria-valuemax'], 100);
  const link = provisional.root.findByType('a');
  assert.equal(link.props.href, '/hub/training/leaderboard');
});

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
  '../../lib/format/countLabel.mjs': countLabelModule,
  '../../lib/training/trainingLobbyFilter.mjs': lobbyFilters,
});
const Nav = component('TrainingFinderNav.js');
const finderCategories = ['CASH', 'MTT', 'SPINS', 'PSYCHOLOGY', 'ADVANCED'];

function renderFinder(t, games = TRAINING_LIBRARY) {
  const handlers = Object.fromEntries(['onBrowse', 'onWarmup', 'onGame', 'onTab'].map(key => [key, t.mock.fn()]));
  // Give the real dialog its native open/close lifecycle at the DOM boundary.
  const dialog = Object.assign(new EventTarget(), {
    open: false, showModal() { this.open = true; }, close() { this.open = false; },
  });
  let tree;
  act(() => {
    tree = create(React.createElement(Home, { games, ...handlers },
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

function categoryTiles(root) {
  return root.findAll(node => node.type === 'a' && node.props['data-finder-category']);
}

test('Finder exposes every reviewed bank once, and launches its own preview', t => {
  const { root, handlers } = renderFinder(t);
  const ready = root.findAll(node => node.type === 'button' && node.props['data-reviewed-game']);
  const ids = ready.map(node => node.props['data-reviewed-game']);
  assert.deepEqual(ids, TRAINING_LIBRARY.filter(lobbyFilters.canStartTrainingGame).map(game => game.id));
  assert.equal(new Set(ids).size, ready.length);
  assert.equal(ids.length, 107);
  const group = root.findByType('details');
  assert.equal(group.props.open, false);
  assert.match(text(group.findByType('summary')), /107 Games Ready To Play/);
  for (const id of ids) {
    const button = ready.find(node => node.props['data-reviewed-game'] === id);
    assert.ok(button, id);
    act(() => button.props.onClick());
    assert.equal(handlers.onGame.mock.calls.at(-1).arguments[0].id, id);
  }
  assert.equal(TRAINING_LIBRARY.find(game => game.id === 'psy-020').vipOnly, undefined);
  assert.equal(TRAINING_LIBRARY.find(game => game.id === 'adv-020').vipOnly, true);
});

test('Finder opens only populated categories, preserving catalog, warmup and Leak Finder', t => {
  const { root, handlers } = renderFinder(t);
  assert.deepEqual(categoryTiles(root).map(tile => tile.props['data-finder-category']), finderCategories);
  assert.deepEqual(tiles(root), []);
  for (const tile of categoryTiles(root)) {
    const id = tile.props['data-finder-category'];
    const label = lobbyFilters.LOBBY_CATEGORY_META[id].label;
    const count = TRAINING_LIBRARY.filter(game => game.category === id && lobbyFilters.canStartTrainingGame(game)).length;
    const labelCount = countLabelModule.countLabel(count, 'Game');
    assert.equal(tile.props['aria-label'], `Browse ${label}: ${labelCount}`);
    assert.equal(tile.props.href, `/hub/training/category/${id.toLowerCase()}`);
    assert.equal(tile.findByType('strong').props.children, label);
    assert.match(text(tile), new RegExp(`View All ${labelCount}`));
    assert.equal(tile.findByType('img').props.src, `/images/smarterdesign/headers/training-category-${id.toLowerCase()}-scene.webp`);
    assert.equal(tile.props.onClick, undefined, 'the whole native category link navigates, without opening a game preview');
  }
  assert.equal(handlers.onGame.mock.callCount(), 0);
  const nav = root.findByType('nav');
  assert.equal(nav.props['aria-label'], 'Training Games Menu');
  const links = nav.findAllByType('a');
  assert.deepEqual(links.map(link => link.props.children), ['Train', 'Learn', 'Progress']);
  assert.equal(links[0].props['aria-current'], 'page');
  const browse = root.findAllByType('a').find(link => link.props.href === '/hub/training?tab=games' && !links.includes(link));
  assert.ok(browse);
  assert.equal(browse.props.href, '/hub/training?tab=games');
  const click = { button: 0, preventDefault: t.mock.fn() };
  act(() => { browse.props.onClick(click); links[1].props.onClick(click); });
  assert.equal(handlers.onBrowse.mock.callCount(), 1);
  assert.equal(links[1].props.href, '/hub/training?tab=learn');
  assert.deepEqual(handlers.onTab.mock.calls[0].arguments, ['learn']);
  const warmup = root.findByProps({ 'data-start-training-cta': 'true' });
  assert.match(text(warmup), /10-Question Warmup/);
  act(() => warmup.props.onClick());
  assert.equal(handlers.onWarmup.mock.callCount(), 1);
  const leaks = root.findAllByType('a').find(link => link.props['data-personal-assistant-leaks']);
  assert.equal(leaks.props.href, '/hub/personal-assistant/leaks?source=training-home');
  assert.equal(leaks.props.prefetch, false, 'Opening the Training lobby must not fetch the separate Leak Finder bundle');
  assert.ok(leaks.props.children.includes('Fix My Leaks'));
});

test('only playable games are searchable and open their own preview; clearing search restores categories', t => {
  const { root, handlers } = renderFinder(t);
  const input = root.findByType('input');
  assert.equal(input.props.type, 'search');
  assert.equal(input.props.placeholder, 'Search All ' + TRAINING_LIBRARY.filter(lobbyFilters.canStartTrainingGame).length + ' Games');
  function search(query) { act(() => input.props.onChange({ target: { value: query } })); }
  for (const game of TRAINING_LIBRARY) {
    search(game.name);
    assert.deepEqual(categoryTiles(root), []);
    const tile = tiles(root).find(tile => tile.props['data-finder-game'] === game.id);
    if (!lobbyFilters.canStartTrainingGame(game)) {
      assert.equal(tile, undefined, game.name);
      continue;
    }
    assert.ok(tile, game.name);
    act(() => tile.props.onClick());
    assert.equal(handlers.onGame.mock.calls.at(-1).arguments[0], game);
  }
  search('zzzz-nonexistent');
  assert.deepEqual(tiles(root), []);
  assert.equal(root.findByProps({ role: 'status' }).props.children, 'No Matching Games');
  search('');
  assert.deepEqual(categoryTiles(root).map(tile => tile.props['data-finder-category']), finderCategories);
  assert.deepEqual(tiles(root), []);
});

test('the accessible help trigger opens and dismisses the named native dialog', t => {
  const { root, dialog } = renderFinder(t);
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

test('the Finder labels a single available game and a single search match in the singular', t => {
  const game = TRAINING_LIBRARY.find(item => item.id === 'cash-002');
  const { root } = renderFinder(t, [game]);
  const input = root.findByType('input');
  assert.equal(input.props.placeholder, 'Search All 1 Game');
  const [category] = categoryTiles(root);
  assert.equal(categoryTiles(root).length, 1);
  assert.equal(category.props['aria-label'], 'Browse Cash Games: 1 Game');
  assert.match(text(category), /View All 1 Game/);
  act(() => input.props.onChange({ target: { value: game.name } }));
  assert.equal(root.findByProps({ role: 'status' }).props.children, '1 Matching Game');
});

test('the finder defaults to Home and each tab can be linked directly', () => {
  assert.equal(resolveTrainingFinderTab(), 'home');
  assert.equal(resolveTrainingFinderTab({ tab: 'missing' }), 'home');
  for (const tab of TRAINING_FINDER_TABS) assert.equal(resolveTrainingFinderTab({ tab }), tab);
});

test('catalog returns and historical recommendation links still reach their controls', () => {
  for (const query of [{ resumeCatalog: '1' }, { category: 'CASH' }, { focus: 'cash-001' },
    { game: 'mtt-003' }, { autoLaunch: 'cash-001' }]) {
    assert.equal(resolveTrainingFinderTab(query), 'games');
  }
  assert.equal(resolveTrainingFinderTab({ resumeCatalog: '1', tab: 'tools' }), 'tools');
  assert.equal(resolveTrainingFinderTab({}, '#training-results'), 'games');
  assert.equal(resolveTrainingFinderTab({}, '#autopilot-curriculum-h'), 'plan');
  assert.equal(resolveTrainingFinderTab({}, '#pro-labs-h'), 'tools');
  assert.equal(resolveTrainingFinderTab({}, '#stats-h'), 'progress');
});

function loadArenaPage({ router, getAuthUser, dynamic, hidden }) {
  const filename = fileURLToPath(new URL('../pages/hub/training/arena/[gameId].js', import.meta.url));
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, allowJs: true },
  });
  const module = { exports: {} };
  const imports = id => {
    if (id === 'react') return { ...React, default: React };
    if (id === 'react/jsx-runtime') return require(id);
    if (id === 'next/router') return { useRouter: () => router };
    if (id === 'next/dynamic') return { default: dynamic };
    if (id.endsWith('/useTrainingBus')) return { default: () => {} };
    if (id.endsWith('/authUtils') || id.endsWith('/authUtils.js')) return { getAuthUser };
    if (id.endsWith('/scrollLock')) return { clearBodyScrollLockIfUnheld() {} };
    if (id.endsWith('/TRAINING_LIBRARY')) return { getGameById: id => TRAINING_LIBRARY.find(game => game.id === id) };
    if (id.endsWith('/pioV31GameIds.mjs')) return require('../src/lib/training/pioV31GameIds.mjs');
    if (id.endsWith('/trainingLobbyFilter.mjs')) return { ...lobbyFilters, canStartTrainingGame: game => game.id !== hidden?.() && lobbyFilters.canStartTrainingGame(game) };
    if (id.endsWith('/lessonLanguage.mjs')) return require('../src/lib/training/lessonLanguage.mjs');
    if (id.endsWith('/trainingPortugueseTitles.mjs')) return require('../src/lib/training/trainingPortugueseTitles.mjs');
    if (id.endsWith('/trainingPresets.mjs')) return trainingPresets;
    if (id.endsWith('/customTrainingLaunchContract.mjs')) return require('../src/lib/training/customTrainingLaunchContract.mjs');
    if (id === 'next/head' || /\/(ConnectionToast|ErrorBanner)$/.test(id)) return { default: () => null };
    assert.fail('unexpected Arena dependency ' + id);
  };
  new Function('require', 'module', 'exports', outputText)(imports, module, module.exports);
  return module.exports.default;
}

test('arena deep links redirect hidden titles before login or session creation', t => {
  const navigate = t.mock.fn(async () => true);
  const getAuthUser = t.mock.fn(() => null);
  const router = { replace: navigate, isReady: true, pathname: '/hub/training/arena/[gameId]' };
  let withdrawn;
  const Page = loadArenaPage({ router, getAuthUser, hidden: () => withdrawn, dynamic: () => () => assert.fail('unsigned arena mounted') });
  for (const [index, game] of [...TRAINING_LIBRARY, TRAINING_LIBRARY[0]].entries()) {
    if (index === TRAINING_LIBRARY.length) withdrawn = game.id;
    const { id: gameId } = game;
    router.query = { gameId, start: '1' };
    router.asPath = '/hub/training/arena/' + gameId + '?start=1';
    getAuthUser.mock.resetCalls();
    navigate.mock.resetCalls();
    let tree;
    act(() => { tree = create(React.createElement(Page)); });
    try {
      if (game.id !== withdrawn && lobbyFilters.canStartTrainingGame(game)) {
        assert.equal(getAuthUser.mock.callCount(), 1);
        assert.ok(navigate.mock.calls.some(({ arguments: [url] }) => url === '/auth/login?redirect=' + encodeURIComponent(router.asPath)));
      } else {
        assert.equal(getAuthUser.mock.callCount(), 0, gameId);
        assert.equal(navigate.mock.callCount(), 1, gameId);
        assert.equal(tree.root.findByType('a').props.href, '/hub/training');
        assert.ok(!text(tree.root).includes(game.name), gameId);
        assert.deepEqual(navigate.mock.calls[0].arguments, ['/hub/training']);
      }
    } finally {
      act(() => tree.unmount());
    }
  }
});

test('arena language changes preserve signed links, session, and assignment targets through recovery', t => {
  const old = globalThis.window;
  globalThis.window = Object.assign(new EventTarget(), { localStorage: { getItem: () => 'pt' } });
  const { selectLanguage } = require('../src/lib/training/lessonLanguage.mjs');
  const router = { isReady: false, query: {}, replace: t.mock.fn() };
  const user = t.mock.fn(() => ({ id: 'practice' }));
  const Page = loadArenaPage({ router, getAuthUser: user, dynamic: (_, { loading }) => props =>
    React.createElement('arena', props, React.createElement(loading)) });
  let tree;
  t.after(() => {
    if (tree) act(() => tree.unmount());
    if (old === undefined) delete globalThis.window;
    else globalThis.window = old;
  });
  act(() => { tree = create(React.createElement(Page)); });
  const visible = (node = tree.root) => typeof node === 'string' ? node : node.children.map(visible).join('');
  assert.match(visible(), /Preparando o treino/);
  const launch = query => {
    router.isReady = true;
    router.query = { gameId: 'cash-002', session: 'same-attempt', ...query };
    router.asPath = '/hub/training/arena/cash-002?' + new URLSearchParams(router.query);
    act(() => tree.update(React.createElement(Page)));
  };
  launch({ custom: '1', position: 'BB', villainPosition: 'BB' });
  assert.match(visible(), /Escolha posições diferentes/);
  launch({ custom: '1', stackDepth: '3.5' });
  assert.match(visible(), /número inteiro.*tamanho do stack/);
  launch({ syncedHandId: ' ' });
  assert.match(visible(), /Referência de mão inválida/);
  assert.equal(tree.root.findAllByType('arena').length, 0);
  launch({ coopRoom: trainingPresets.encodeCoopStudyRoom({ coachName: 'Lia' }) });
  assert.match(visible(), /Sala de estudo ao vivo · Lia/);
  assert.doesNotMatch(visible(), /Co-Op Study Room|Standard Coaching|Clock/);
  launch({ pack: trainingPresets.encodeSharedDrillPack({ title: 'River 1' }) });
  assert.match(visible(), /Série compartilhada · River 1/);
  launch({ syncedHandId: 'hand', source: 'hand-history-upload' });
  assert.match(visible(), /Mão indisponível/);
  act(() => { window.dispatchEvent(new CustomEvent('sp-training-synced-hand', { detail: {
    participantVerified: true, gameId: 'cash-002', handId: 'hand', sessionId: 'same-attempt',
    heroCards: ['As', 'Js'], boardCards: ['Ts', 'Qs', 'Ks'],
  } })); });
  assert.match(visible(), /Mão sem pontuação · As Js · Mesa Ts Qs Ks/);
  assert.equal(tree.root.findByType('a').props.href, '/hub/training/hand-history-upload');
  const assignment = trainingPresets.encodeClubCoachAssignment({ clubName: 'Rios', coachName: 'Lia', targetAccuracyPct: 87 });
  launch({ assignment });
  assert.match(visible(), /Tarefa semanal · Rios .Lia. · Meta: 87% de acertos/);
  const arena = () => tree.root.findByType('arena').props;
  assert.equal(arena().initialConfig.clubTargetAccuracyPct, 87);
  launch({ duelToken: 'a+/b', duelRole: 'opponent' });
  assert.match(visible(), /Duelo assíncrono/);
  assert.match(visible(), /Carregando a mesa/);
  assert.equal(tree.root.findByType('a').props.href, '/hub/training/pvp-lobby?duelToken=a%2B%2Fb');
  const original = arena().initialConfig;
  assert.equal(original.duelToken, 'a+/b');
  act(() => { selectLanguage('en'); });
  assert.match(visible(), /Signed Asynchronous Duel Active/);
  assert.equal(arena().initialConfig, original);
  act(() => { selectLanguage('pt'); });
  const boundary = tree.root.find(node => node.type?.name === 'ArenaErrorBoundary');
  act(() => boundary.instance.setState({ hasError: true, error: new Error('fixture') }));
  assert.match(visible(), /Sessão interrompida/);
  act(() => button(tree, 'Recuperar mesa').props.onClick());
  assert.equal(arena().sessionId, 'same-attempt');
  assert.equal(arena().initialConfig, original);
  assert.equal(user.mock.callCount(), 1);
  assert.equal(router.replace.mock.callCount(), 0);
});

test('each math preview uses its reviewed preset and rejects incompatible variant filters', t => {
  const banks = TRAINING_LIBRARY.filter(game => game.isCatalogExercise);
  assert.equal(banks.length, 80);
  assert.deepEqual(new Set(banks.map(game => game.id)), new Set(Object.keys(lessons)));
  for (const game of banks) {
    const id = game.id;
    assert.equal(game.exerciseTitle || game.name, lessons[id][0]);
    const preset = trainingPresets.resolveArenaPresetForGame(id);
    assert.equal(exerciseSelectionError(id, preset), '', id);
    assert.equal(preset.variant, id === 'cash-005' ? 'plo4' : 'nlh');
    for (const field of ['heroPosition', 'villainPosition', 'stackDepthBb', 'targetStreet']) {
      assert.equal(preset[field], undefined, id);
    }
    for (const variant of ['nlh', 'plo4', 'plo5']) {
      assert.equal(filterAndSortTrainingGames([game], { ...DEFAULT_LOBBY_FILTERS, variant }).length,
        Number(variant === preset.variant), id);
    }
    const [item] = filterAndSortTrainingGames([game], DEFAULT_LOBBY_FILTERS);
    assert.equal(item.meta.stackBb, null);
    const onLaunch = t.mock.fn();
    const preview = render(t, Preview, { item, defaultVariant: 'plo5', onLaunch, onClose() {} });
    assert.equal(preview.root.findAllByType('fieldset').length, 0);
    act(() => button(preview, 'Play Drill').props.onClick());
    assert.deepEqual(onLaunch.mock.calls[0].arguments, [game, {}]);
  }
});

test('guest lesson is independent of scored play and recent reviews disclose the game', t => {
  const sampleGame = TRAINING_LIBRARY.find(game => game.id === 'cash-003');
  const onLearn = t.mock.fn();
  const onWarmup = t.mock.fn();
  const props = { games: TRAINING_LIBRARY, sampleGame, onLearn, onWarmup, firstLessonHref: '/first' };
  const tree = render(t, Home, props);
  act(() => tree.root.findByProps({ 'data-training-sample': 'true' }).props.onClick());
  assert.equal(onLearn.mock.calls[0].arguments[0], sampleGame);
  assert.equal(onWarmup.mock.callCount(), 0);
  assert.equal(tree.root.findByProps({ href: '/first' }).props.children, 'New To Poker? Start Here');
  act(() => tree.update(React.createElement(Home, { ...props, signedIn: true, warmup: { basis: 'recent-score', title: sampleGame.name } })));
  const start = tree.root.findByProps({ 'data-start-training-cta': 'true' });
  assert.match(text(start), /10-Question Review/);
  assert.ok(text(start).includes(sampleGame.name));
  act(() => start.props.onClick());
  assert.equal(onWarmup.mock.callCount(), 1);
});

test('device bookmarks round trip every available lesson without storing responses or grade data', async t => {
  const { parseShelf, readShelf, saveExample, clearShelf } = await import('../src/lib/training/lessonShelf.mjs');
  let raw;
  const localStorage = {
    setItem(_, value) { raw = value; },
    getItem() { return raw; },
    removeItem() { raw = null; },
  };
  const old = globalThis.window;
  t.after(() => { if (old === undefined) delete globalThis.window; else globalThis.window = old; });
  globalThis.window = { localStorage };
  for (const game of TRAINING_LIBRARY) {
    assert.equal(saveExample(game.id, 3), true, game.id);
    assert.equal(readShelf().last, game.id);
    assert.equal(readShelf().saved[game.id], 3);
  }
  assert.equal(Object.keys(readShelf().saved).length, 107);
  assert.equal(saveExample('cash-001', 4), false);
  assert.equal(saveExample('cash-001', null), true);
  assert.equal(readShelf().saved['cash-001'], undefined);
  assert.deepEqual(parseShelf('bad'), { saved: {}, last: null });
  assert.deepEqual(parseShelf('{"last":"x","saved":{"cash-001":4,"x":1,"adv-001":2},"token":"never"}'),
    { saved: { 'adv-001': 2 }, last: null });
  assert.equal(clearShelf(), true);
  assert.deepEqual(readShelf(), { saved: {}, last: null });
  Object.defineProperty(globalThis.window, 'localStorage', { get() { throw Error('unavailable'); } });
  assert.equal(saveExample('mtt-001', 2), false);
  assert.equal(clearShelf(), false);
  assert.equal(readShelf().last, null);
});

test('offline cards escape text and include only public question and answer fields', async () => {
  const { offlineLesson } = await import('../src/lib/training/lessonShelf.mjs');
  const card = { facts: ['A & B'], choices: ['A','B'], question: 'Choose', answer: 'B', why: '<img src=x>', attemptId: 'private' };
  const html = offlineLesson('<script>', [card], 'es');
  assert.match(html, /<summary>Ver respuesta<\/summary><strong>B<\/strong>/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.doesNotMatch(html, /private|<script|<img|https?:/);
});

test('Portuguese titles, search and sorting use the same 107 canonical game objects', () => {
  const filters = { sortKey: 'name', sortDir: 'asc' };
  const catalog = filterAndSortTrainingGames(TRAINING_LIBRARY, filters, { pt: true });
  assert.equal(catalog.length, 107);
  let previous;
  for (const { game } of catalog) {
    const name = lobbyFilters.lobbyName(game);
    const focus = lobbyFilters.lobbyFocus(game);
    assert.ok(name && focus && focus !== game.focus, game.id);
    assert.doesNotMatch(focus, /undefined/);
    if (previous) assert.ok(previous.localeCompare(name, 'pt-BR') <= 0);
    previous = name;
    const query = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    assert.ok(filterAndSortTrainingGames([game], { query }, { pt: true }).some(row => row.game === game), game.id);
  }
});

test('Portuguese finder, results, filters and preview retain the selected drill', (t) => {
  const game = TRAINING_LIBRARY.find(game => game.id === 'mtt-003');
  const title = lobbyFilters.lobbyName(game);
  let selected;
  const launch = value => { selected = value; };
  const home = render(t, Home, { pt: true, games: TRAINING_LIBRARY, onGame: launch });
  act(() => home.root.findByType('input').props.onChange({ target: { value: 'pressao na bolha' } }));
  const tile = home.root.findByProps({ 'data-finder-game': game.id });
  assert.equal(tile.props['aria-label'], 'Abrir ' + title);
  act(() => tile.props.onClick());
  assert.equal(selected, game);
  const props = resultsProps(DEFAULT_LOBBY_FILTERS, { pt: true, allowShelves: false, onStart: launch }, { pt: true }, [game]);
  const results = render(t, Results, props);
  assert.equal(text(results.root.findByType('h3').props.children), title);
  selected = null;
  act(() => button(results, 'Jogar').props.onClick());
  assert.equal(selected, game);
  const item = props.sections[0].items[0];
  const preview = render(t, Preview, { pt: true, item, onClose() {}, onLaunch: launch });
  assert.equal(text(preview.root.findByType('h2').props.children), title);
  selected = null;
  act(() => button(preview, 'Jogar').props.onClick());
  assert.equal(selected, game);
  let filter;
  const controls = render(t, Controls, { pt: true, filters: DEFAULT_LOBBY_FILTERS, onUpdateFilters: value => { filter = value; } });
  assert.equal(controls.root.findByProps({ 'aria-label': 'Categorias de jogos' }).props.role, 'group');
  act(() => button(controls, 'Torneios').props.onClick());
  assert.equal(filter.category, 'MTT');
  const sheet = render(t, loadComponent('TrainingFiltersSheet').default, {
    isOpen: true, pt: true, filters: DEFAULT_LOBBY_FILTERS, onUpdateFilters: value => { filter = value; },
  });
  act(() => button(sheet, 'Mais fáceis').props.onClick());
  assert.deepEqual(filter, { sortKey: 'difficulty', sortDir: 'asc' });
});

test('guided choices in Portuguese still rank and launch the original games', (t) => {
  let selected;
  const modal = render(t, loadComponent('TrainingGameWizardModal').default, {
    pt: true, isOpen: true, library: TRAINING_LIBRARY, onPlayGame: game => { selected = game; },
  });
  for (const key of ['format:cash', 'goal:preflop', 'stack:deep', 'level:foundation']) {
    const choice = modal.root.findByProps({ 'data-wizard-option': key });
    act(() => choice.props.onClick());
  }
  const play = modal.root.findAll(node => node.props['data-wizard-play-game'])[0];
  assert.equal(text(play.props.children), 'Jogar');
  act(() => play.props.onClick());
  assert.equal(selected, TRAINING_LIBRARY.find(game => game.id === play.props['data-wizard-play-game']));
});
