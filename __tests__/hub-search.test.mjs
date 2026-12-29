import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import React from 'react';
import { act, create } from 'react-test-renderer';
import ts from 'typescript';
import { TRAINING_LIBRARY } from '../src/data/TRAINING_LIBRARY.js';
import { HUB_DESTINATIONS } from '../src/lib/hub/navigation.mjs';
import { hubFavorite, mergeHubMenuResults, searchHubOverlay } from '../src/lib/hub/search.mjs';

const file = path => new URL('../src/' + path, import.meta.url);
const read = path => readFileSync(file(path), 'utf8');

// Run the real handlers and hook state without a browser or live sign-in.
function load(path, dependencies = {}) {
  const require = createRequire(file(path));
  const { outputText } = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const exports = {};
  vm.runInThisContext('(function(exports, require) {' + outputText + '\n})', { filename: path })(
    exports, id => Object.hasOwn(dependencies, id) ? dependencies[id]
      : ['./FeatureIcon', './HubLookingFor', './SearchEverywhereRow'].includes(id) ? { __esModule: true, default: () => null } : require(id));
  return exports;
}

const registry = load('orbs/manifest/registry.ts');
const cards = [registry.TOKE_TRACKER_ORB, registry.COMMANDER_ORB, ...registry.POKER_IQ_ORBS];

test('every directory label resolves once in both surfaces, with no guessed paths', () => {
  for (const destination of HUB_DESTINATIONS) {
    const { id, label, href, action } = destination;
    const hits = searchHubOverlay(label, [], cards, TRAINING_LIBRARY);
    assert.equal(hits[0].id, 'hub-' + id);
    assert.equal(hits[0].route, href);
    assert.equal(hits[0].action, action);
    assert.equal(hits[0].hardNav, !!href?.startsWith('/hub/club-arena'));
    assert.equal(new Set(hits.map(hit => hit.id)).size, hits.length);
    const [{ item }] = mergeHubMenuResults(label, [], [], type => type);
    if (href) assert.equal(item.href, href);
    else assert.equal(item.onClick(), action);
  }
  for (const { id, description } of cards) {
    assert.ok(searchHubOverlay(description, [], cards).some(item => item.id === 'hub-' + id), id);
  }
  assert.deepEqual(searchHubOverlay('Trivia', ['trivia'], cards).filter(x => x.id === 'hub-trivia'), []);
  assert.deepEqual(searchHubOverlay('Unknown Card', [], [{ id: 'retired', label: 'Unknown Card' }]), []);
});

test('drills still resolve from the full catalog and retain the eight-result cap', () => {
  for (const game of TRAINING_LIBRARY) {
    const [hit] = searchHubOverlay(game.name, [], cards, TRAINING_LIBRARY);
    assert.equal(hit.route, '/hub/training?autoLaunch=' + encodeURIComponent(game.id), game.name);
  }
  const matches = searchHubOverlay('MTT', [], cards, [...TRAINING_LIBRARY, ...TRAINING_LIBRARY]);
  assert.equal(matches.filter(m => m.id.startsWith('train-')).length, 8);
  assert.equal(searchHubOverlay('Shove Math', [], [], TRAINING_LIBRARY)[0].id, 'train-mtt-001');
});

test('menu retains local commands, filters duplicate destinations and resolves only valid pins', () => {
  const local = [{ index: 0, item: { label: 'Training', href: '/hub/training', icon: 'original' } },
    { index: 1, item: { label: 'Other Training', href: '/hub/training' } },
    { index: 2, item: { label: 'Training Option', type: 'toggle' } }];
  const rows = mergeHubMenuResults('training', local, []);
  assert.equal(rows[0], local[0]);
  assert.ok(rows.includes(local[2]));
  assert.equal(rows.filter(row => row.item.href === '/hub/training').length, 1);
  assert.deepEqual(mergeHubMenuResults('training', local, ['training']).filter(row => row.item.href === '/hub/training'), []);
  assert.equal(hubFavorite('/hub/club-arena/cashier').hardNav, true);
  assert.equal(hubFavorite('/hub/settings?section=account'), undefined);
  assert.equal(hubFavorite('https://example.org'), undefined);
});

test('Ctrl/Cmd+K uses the latest query, resets on close, and activates each owner once', t => {
  const opened = [];
  const router = { pathname: '/hub', push: route => opened.push(route) };
  const browser = Object.assign(new EventTarget(), { location: { href: '/hub' } });
  globalThis.window = browser;
  let tree;
  t.after(() => {
    act(() => tree?.unmount());
    delete globalThis.window;
  });
  for (const type of ['hub-open-wallet', 'hub-open-customizer']) {
    browser.addEventListener(type, () => opened.push(type));
  }
  const { SearchOverlay } = load('world/components/GlobalSearch.tsx', {
    'next/router': { useRouter: () => router },
    '../../orbs/manifest/registry': registry,
    '../../lib/authUtils': { getAuthUser: () => null },
    '../../lib/commander/openClubCommander': { openClubCommander: () => opened.push('commander') },
    '../../stores/pageOverlayStore': { openPageOverlay: (name, { url }) => opened.push([name, url]) },
    '../../lib/supabase': { supabase: null },
    '../../hooks/useModalHistory': { useModalHistory() {} },
    '../../hooks/useHubDisplay': { useHubDisplay: () => ({ display: { language: 'en', text: 'normal' }, words: null, change() {} }) },
    './HubDisplayPanel': { __esModule: true, default: () => null },
    './HubTrouble': { __esModule: true, default: () => null },
    './HubDirectory.module.css': new Proxy({}, { get: (_, key) => key }),
  });
  let closed = 0;
  const overlay = isOpen => React.createElement(SearchOverlay, { isOpen, onClose: () => closed++ });
  act(() => { tree = create(overlay(true)); });
  const input = () => tree.root.findByType('input').props;
  const type = value => act(() => input().onChange({ target: { value } }));
  for (const [query, expected] of [
    ['wallet', 'hub-open-wallet'], ['customize', 'hub-open-customizer'],
    ['commander', 'commander'], ['alerts', ['notifications', '/hub/notifications']],
    ['messages', '/hub/messenger'], ['settings', '/hub/settings?section=account'],
    ['join a club', '/hub/club-arena/clubs-list?join=true'],
  ]) {
    assert.equal(input().value, '');
    type('Trivia');
    type(query);
    const enter = () => input().onKeyDown({ key: 'Enter', preventDefault() {} });
    act(() => { enter(); enter(); });
    if (query === 'join a club') assert.equal(browser.location.href, expected);
    else assert.deepEqual(opened.pop(), expected);
    assert.equal(closed, 1);
    assert.deepEqual(opened, []);
    closed = 0;
    act(() => tree.update(overlay(false)));
    act(() => tree.update(overlay(true)));
  }
  assert.match(read('components/ui/UniversalHeader.js'), /setIsWalletOpen\(true\);\s*window.addEventListener\('hub-open-wallet', openWallet\)/);
  assert.match(read('components/ui/UniversalHeader.js'), /removeEventListener\('hub-open-wallet', openWallet\)/);
});

test('the real Hub drawer links to Arena, opens the wallet and retains non-Hub menu search', t => {
  const router = { pathname: '/hub', asPath: '/hub?section=media' };
  const browser = Object.assign(new EventTarget(), { scrollTo() {} });
  globalThis.window = browser;
  let wallet = 0;
  browser.addEventListener('hub-open-wallet', () => wallet++);
  let tree;
  t.after(() => {
    act(() => tree?.unmount());
    delete globalThis.window;
  });
  const worlds = load('config/worldMenuNavigation.js');
  const menus = load('config/hamburgerMenus.js', { './worldMenuNavigation': worlds });
  const Menu = load('components/ui/HamburgerMenu.jsx', {
    'next/router': { useRouter: () => router },
    'next/link': 'link',
    'next/dynamic': () => () => null,
    '../../config/worldMenuNavigation': worlds,
    '../../config/hamburgerMenus': menus,
    '../../lib/authUtils': { getAuthUser: () => null },
    '../../contexts/AvatarContext': { useAvatar: () => null },
    '../../contexts/ActiveIdentityContext': { useActiveIdentity: () => null },
    '../../contexts/PushContext': { usePush: () => ({}) },
    '../../lib/commander/openClubCommander': {}, '../../stores/pageOverlayStore': {},
    '../../stores/toastStore': {}, '../../lib/push-client': {}, '../../lib/home-games/urls': {},
    '../../lib/mediaStreamSingleton': {}, '../sandbox/paTokens': {},
    '../../tutorials': { getTutorialForPath: () => null },
    './WorldCommandMenuBoundary': ({ children }) => children,
    './VipSignupMenuRow': () => null,
    '../../tutorials/useWorldTour': load('tutorials/useWorldTour.js', {
      '../lib/authUtils': {}, '../stores/toastStore': {}, './worldTour': {},
    }),
    './InstallTutorialRow': load('components/ui/InstallTutorialRow.jsx', {
      './InstallTutorialRow.module.css': {},
    }),
  }).default;
  const props = { ...menus.getMenuConfig('hub-home', null), isOpen: true, onClose() {} };
  const view = () => React.createElement(Menu, props);
  act(() => { tree = create(view()); });
  const search = value => {
    act(() => tree.root.findByType('input').props.onChange({ target: { value } }));
    return tree.root.findAll(node => typeof node.type === 'string' && node.props.className === 'sp-menu-row');
  };
  const played = [];
  browser.addEventListener('sp:watch-page-guide', e => played.push(e.detail));
  browser.addEventListener('sp:watch-world-tutorial', () => played.push('world'));
  const trigger = label => {
    const buttons = tree.root.findAll(node => node.type === 'button' && node.props['aria-label']?.startsWith(label));
    assert.equal(buttons.length, 1);
    if (label.includes('iPhone')) {
      assert.equal(buttons[0].props['data-pa-verbatim'], 'true', 'world copy rules keep the exact iPhone name and accessible label');
    }
    act(() => buttons[0].props.onClick());
  };
  assert.equal(tree.root.findAll(node => typeof node.type === 'string' && node.props.href === '/hub/install').length, 1);
  const section = () => tree.root.findAll(node => node.type === 'button' && node.props['aria-controls']?.startsWith('sp-sec-'))[0];
  assert.equal(section().props['aria-expanded'], true);
  act(() => section().props.onClick());
  assert.equal(section().props['aria-expanded'], false);
  act(() => section().props.onClick());
  assert.equal(section().props['aria-expanded'], true);
  trigger('Watch Tutorial');
  search('iphone');
  trigger('Watch iPhone Web App Tutorial');
  search('android');
  trigger('Watch Android Web App Tutorial');
  assert.deepEqual(played, ['world', 'hub-iphone', 'hub-android']);
  assert.equal(search('cashier')[0].type, 'a');
  assert.equal(search('join a club')[0].props.href, '/hub/club-arena/clubs-list?join=true');
  assert.deepEqual(search('settings').map(r => r.props.href), ['/hub/settings?section=account']);
  assert.equal(search('messages')[0].props.href, '/hub/messenger');
  assert.equal(search('messenger').length, 1);
  assert.deepEqual(search('reels').map(row => row.props.href), ['/hub/reels?category=for-you']);
  const [walletButton] = search('wallet');
  act(() => walletButton.props.onClick());
  assert.equal(wallet, 1);
  router.query = { section: 'training' };
  act(() => tree.update(view()));
  assert.equal(
    tree.root.findAll(node => node.type === 'button' && node.props['aria-label']?.startsWith('Watch Tutorial')).length,
    0,
    'Training overview tutorial is removed from the Hub lobby drawer'
  );
  router.query = { section: 'media' };
  act(() => tree.update(view()));
  assert.equal(
    tree.root.findAll(node => node.type === 'button' && node.props['aria-label']?.startsWith('Watch Tutorial')).length,
    0,
    'Social Media overview tutorial is removed from the Hub lobby drawer'
  );
  delete router.query;
  router.pathname = router.asPath = '/hub/help';
  act(() => tree.update(view()));
  assert.equal(search('cashier').length, 0);
  assert.equal(search('messenger')[0].props.href, '/hub/messenger');
  router.pathname = router.asPath = '/hub/social-media';
  Object.assign(props, menus.getMenuConfig('social', null));
  act(() => tree.update(view()));
  search('');
  const links = tree.root.findAll(node => typeof node.type === 'string' && node.props.href);
  assert.deepEqual(links.filter(node => node.props.href.startsWith('/hub/reels')).map(node => node.props.href), ['/hub/reels']);
  assert.equal(tree.root.findAll(node => node.props.className === 'sp-grid-description' && node.children[0] === 'Friends').length, 0);
});

test('the Hub capitalizing stylesheet never rewrites text marked verbatim, so iPhone stays iPhone', () => {
  const app = readFileSync(new URL('../pages/_app.js', import.meta.url), 'utf8');
  const exempt = app.match(/Protect user inputs[\s\S]*?\{\s*text-transform: none !important;/)[0];
  assert.match(exempt, /\.capitalize-world \[data-pa-verbatim\],/);
  assert.match(exempt, /\.capitalize-world \[data-pa-verbatim\] \*/);
  assert.match(read('components/ui/InstallTutorialRow.jsx'), /data-pa-verbatim=\{phone === 'iPhone'/);
});

test('the directory lists every destination once with art, and search keeps the same rows', async () => {
  const { browseHubDirectory } = await import('../src/lib/hub/search.mjs');
  const groups = browseHubDirectory();
  const rows = groups.flatMap(group => group.items);
  assert.equal(rows.length, HUB_DESTINATIONS.length);
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
  const art = new Set(cards.map(card => card.id));
  for (const row of rows) {
    assert.ok(art.has(row.card), row.label + ' has no artwork');
    assert.ok(row.subtitle, row.label + ' has no description');
    assert.ok(row.route || row.action, row.label + ' goes nowhere');
  }
  assert.deepEqual(searchHubOverlay('Trivia')[0], rows.find(row => row.id === 'hub-trivia'));
  assert.ok(!browseHubDirectory(['trivia']).flatMap(group => group.items).some(row => row.id === 'hub-trivia'));
});
