/**
 * POKER ARENA IS ALWAYS THE FIRST CARD IN THE WORLD HUB.
 *
 * Dan, 2026-10-11, verbatim: "Poker Arena needs to ALWAYS be first card
 * DISPLAYED INSIDE THE WORLD HUB."
 *
 * The hub's card lists are assembled from the registry, then reshaped by the
 * Toke Tracker and Club Commander injections, the reader's hidden cards
 * (localStorage + profiles.hub_preferences), and a remembered carousel
 * position. The home carousel opens on Arena with two category portals.
 * The categories contain original registry cards. The recent row excludes Arena.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';
import { getOwnerOnlyHiddenCardIds, HUB_CARD_OWNER_USER_IDS } from '../src/config/ownerOnlyHubCards.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { pinPokerArenaFirst, orderWorldHubCards, POKER_ARENA_ORB_ID } = await import('../src/orbs/manifest/hubCardOrder.js');
const { getHubSection, getHubSectionBackFallback, getHubViewCards } = await import('../src/orbs/manifest/hubCardSections.js');

const registryModule = { exports: {} };
vm.runInNewContext(ts.transpileModule(read('src/orbs/manifest/registry.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, { module: registryModule, exports: registryModule.exports });
const { POKER_IQ_ORBS, TOKE_TRACKER_ORB, COMMANDER_ORB, PINNED_ORB_IDS, POKER_ARENA_ORB } = registryModule.exports;

const card = (id) => ({ id });
const ids = (list) => list.map((c) => c.id);
const ARENA = { id: 'club-arena', label: 'Poker Arena' };

test('Poker Arena is the registry id the hub opens at /hub/club-arena', () => {
  assert.equal(POKER_ARENA_ORB_ID, 'club-arena');
  const registry = read('src/orbs/manifest/registry.ts');
  const first = registry.slice(registry.indexOf('export const POKER_IQ_ORBS'));
  assert.match(first, /^export const POKER_IQ_ORBS: OrbConfig\[\] = \[\s*\{\s*id: 'club-arena',\s*color: [^\n]+\n\s*label: 'Poker Arena'/, 'the registry still lists Poker Arena first');
  assert.match(registry, /export const PINNED_ORB_IDS: string\[\] = \[[^\]]*'club-arena'/, 'Poker Arena can never be hidden');
});

test('a list that starts with another card is reordered, nothing lost or duplicated', () => {
  const out = pinPokerArenaFirst([card('toke-tracker'), card('club-commander'), card('club-arena'), card('news')]);
  assert.deepEqual(ids(out), ['club-arena', 'toke-tracker', 'club-commander', 'news']);
});

test('the input array is not mutated', () => {
  const input = [card('news'), card('club-arena')];
  pinPokerArenaFirst(input);
  assert.deepEqual(ids(input), ['news', 'club-arena']);
});

test('a list without Poker Arena (visit history, an old hidden preference) gets it inserted first', () => {
  const out = pinPokerArenaFirst([card('trivia'), card('news')], { arena: ARENA });
  assert.deepEqual(ids(out), ['club-arena', 'trivia', 'news']);
  assert.equal(out[0], ARENA);
});

test('bounded card lists keep Toke Tracker and lead with Poker Arena', () => {
  // Generic bounded-list behavior, not the recent-pages rail (which excludes Arena).
  const cards = ['toke-tracker', 'trivia', 'news', 'training', 'marketplace', 'video-library'].map(card);
  const out = pinPokerArenaFirst(cards, { arena: ARENA, limit: 6, keepIds: ['toke-tracker'] });
  assert.equal(out.length, 6);
  assert.equal(out[0].id, 'club-arena');
  assert.ok(ids(out).includes('toke-tracker'));
  assert.deepEqual(ids(out), ['club-arena', 'toke-tracker', 'trivia', 'news', 'training', 'marketplace']);
  // A five-card subset still keeps Poker Arena first.
  assert.equal(out.slice(0, 5)[0].id, 'club-arena');
});

test('an arena argument that is not Poker Arena is never inserted, and empty input is safe', () => {
  assert.deepEqual(ids(pinPokerArenaFirst([card('news')], { arena: card('news') })), ['news']);
  assert.deepEqual(pinPokerArenaFirst(undefined), []);
  assert.deepEqual(ids(pinPokerArenaFirst([null, card('club-arena')])), ['club-arena']);
});

test('the World Hub enforces its opening arrangement after injection and filtering', () => {
  const hub = read('src/world/WorldHub.tsx');
  assert.match(hub, /import \{ orderWorldHubCards \} from '\.\.\/orbs\/manifest\/hubCardOrder';/);
  const carousel = hub.slice(hub.indexOf('const carouselOrbs = useMemo'), hub.indexOf('}, [effectiveHiddenIds]);'));
  assert.match(carousel, /return orderWorldHubCards\(visible, \{ arena: POKER_ARENA_ORB \}\);\s*$/);
  // Every entry opens on Arena, regardless of the old remembered index.
  assert.match(hub, /getHubViewCards\(carouselOrbs,\s*section\)/);
  assert.match(hub, /orbs=\{viewOrbs\}/);
  assert.match(hub, /initialIndex=\{0\}/);
  assert.doesNotMatch(hub, /initialIndex=\{getLastCarouselIndex\(\)\}/);
});

test('every account gets the three home cards and can reach every visible destination despite legacy preferences', () => {
  const anchors = ['club-arena', 'social-media', 'bankroll-manager', 'poker-tools', 'training'];
  for (const id of anchors) assert.ok(PINNED_ORB_IDS.includes(id), `${id} must survive an old hidden preference`);
  for (const { userId, commander } of [
    { userId: null, commander: false },
    { userId: 'ordinary-member', commander: false },
    { userId: HUB_CARD_OWNER_USER_IDS[0], commander: false },
    { userId: HUB_CARD_OWNER_USER_IDS[0], commander: true },
  ]) {
    const injected = [...POKER_IQ_ORBS];
    injected.splice(2, 0, TOKE_TRACKER_ORB);
    injected.splice(1, 0, COMMANDER_ORB); // every account since 2026-12-02
    const hidden = [...anchors, 'marketplace', ...getOwnerOnlyHiddenCardIds(userId)];
    const visible = injected.filter(orb => !hidden.includes(orb.id) || PINNED_ORB_IDS.includes(orb.id));
    const ordered = orderWorldHubCards(visible, { arena: POKER_ARENA_ORB });
    const home = getHubViewCards(ordered, null);
    assert.deepEqual(ids(home), ['club-arena', 'hub-training-portal', 'hub-media-portal']);
    assert.equal(home[0], POKER_ARENA_ORB);
    const leaves = [...getHubViewCards(ordered, 'media'), ...getHubViewCards(ordered, 'training')];
    assert.deepEqual(new Set([home[0], ...leaves]), new Set(visible), 'grouping preserves original card objects and preferences');
    assert.equal(leaves.length, visible.length - 1, 'a leaf appears in exactly one section');
    assert.deepEqual(new Set(ids(ordered)), new Set(ids(visible)), 'no other available card is lost or injected');
    assert.equal(ordered.length, visible.length, 'special-card injection creates no duplicates');
  }
});

test('the two swipe decks expose the approved destination order and retain their original art', () => {
  const originals = [...POKER_IQ_ORBS, TOKE_TRACKER_ORB, COMMANDER_ORB];
  const media = getHubViewCards(originals, 'media');
  const training = getHubViewCards(originals, 'training');
  assert.deepEqual(ids(media), ['social-media', 'news', 'video-library', 'trivia', 'marketplace']);
  assert.deepEqual(ids(training), [
    'training', 'personal-assistant', 'poker-tools', 'bankroll-manager', 'poker-academy',
    'preflop-charts', 'toke-tracker', 'club-commander', 'poker-near-me',
  ]);
  const extraTool = card('additional-tool');
  const expandedTraining = getHubViewCards([...originals, extraTool], 'training');
  assert.deepEqual(expandedTraining, [...training.slice(0, -2), extraTool, ...training.slice(-2)]);
  for (const leaf of [...media, ...training]) {
    assert.equal(leaf, originals.find(orb => orb.id === leaf.id));
  }
  assert.deepEqual(getHubViewCards([POKER_ARENA_ORB], 'training'), []);
  assert.deepEqual(getHubViewCards([POKER_ARENA_ORB], 'media'), []);
  for (const section of ['training', 'media']) assert.equal(getHubSection(section), section);
  for (const other of [undefined, '', 'news', 'constructor', ['media', 'training']]) {
    assert.equal(getHubSection(other), null);
  }
});

test('the global Back control gives fresh section links a route home and preserves ordinary history', () => {
  for (const section of ['media', 'training']) {
    const calls = [];
    const router = { query: { section }, replace: (...args) => calls.push(args) };
    assert.equal(getHubSectionBackFallback(router, null), undefined);
    assert.equal(getHubSectionBackFallback(router, { navigation: { canGoBack: true } }), undefined);
    assert.equal(getHubSectionBackFallback(router, { history: { state: { options: { shallow: true } } } }), undefined);
    for (const browser of [{ navigation: { canGoBack: false } }, { history: { state: null } }]) {
      getHubSectionBackFallback(router, browser)();
      assert.deepEqual(calls.pop(), ['/hub', undefined, { shallow: true, scroll: false }]);
    }
  }
  assert.equal(getHubSectionBackFallback({ query: {} }, { navigation: { canGoBack: false } }), undefined);
});

test('entry ordering preserves card objects and other cards while ignoring duplicate or invalid inputs', () => {
  const input = ['news', 'training', 'club-arena', 'social-media', 'preflop-charts', 'poker-tools', 'bankroll-manager'].map(card);
  const before = [...input];
  const ordered = orderWorldHubCards([...input, input[0], null]);
  assert.deepEqual(ids(ordered), ['club-arena', 'social-media', 'bankroll-manager', 'news', 'preflop-charts', 'poker-tools', 'training']);
  assert.deepEqual(input, before);
  for (const item of ordered) assert.ok(input.includes(item), 'the original artwork/config object is retained');
  assert.deepEqual(orderWorldHubCards(undefined), []);
  assert.deepEqual(ids(orderWorldHubCards([card('news')], { arena: ARENA })), ['club-arena', 'news']);
});

test('the Customize My Hub list and the hub menu grid also lead with Poker Arena', () => {
  const panel = read('src/world/components/CardCustomizerPanel.tsx');
  assert.match(panel, /const ALL_CUSTOMIZABLE = pinPokerArenaFirst\(\[/);
  assert.match(panel, /const isHidden = !isPinned && hidden\.includes\(orb\.id\)/, 'new pins display as visible even with old hidden preferences');
  const menus = read('src/config/hamburgerMenus.js');
  const hubHome = menus.slice(menus.indexOf("'hub-home': (user, state, handlers) => ({"));
  const grid = hubHome.slice(hubHome.indexOf('createMenuItem.grid(['));
  assert.match(grid.slice(0, 400), /label: 'Poker Arena',\s*href: '\/hub\/club-arena'/, 'Poker Arena is the first Quick Navigation tile');
});
