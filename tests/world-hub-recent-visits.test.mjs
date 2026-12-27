import { WORDS } from '../src/lib/hub/words.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_RECENT_WORLD_IDS,
  RECENT_WORLD_CARD_IDS,
  getRecentWorldStorageKey,
  normalizeRecentWorldVisits,
  readRecentWorldVisits,
  recordRecentWorldVisit,
  resolveRecentWorldCardId,
  recentWorldHeading,
  selectRecentWorldCards,
  subscribeRecentWorldVisits,
  subscribeWorldHubRouteVisits,
} from '../src/state/recentWorldVisits.mjs';

class MemoryStorage {
  values = new Map();
  writes = 0;
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.writes++; this.values.set(key, String(value)); }
  clear() { this.values.clear(); }
}

function browser(t) {
  const previousWindow = globalThis.window;
  const target = new EventTarget();
  target.localStorage = new MemoryStorage();
  globalThis.window = target;
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });
  return target;
}

function storageEvent(target, key) {
  target.dispatchEvent(Object.assign(new Event('storage'), { key }));
}

test('first-time visitors get the four requested defaults without inventing visits', (t) => {
  browser(t);
  assert.deepEqual(selectRecentWorldCards(readRecentWorldVisits(t.name)), [
    'personal-assistant', 'news', 'poker-near-me', 'video-library',
  ]);
  assert.deepEqual(readRecentWorldVisits(t.name), []);
  assert.equal(window.localStorage.writes, 0);
});

test('four unique recent pages survive reload, revisits move first, and the oldest drops out', async (t) => {
  browser(t);
  for (const id of ['news', 'training', 'marketplace', 'poker-tools', 'social-media']) {
    recordRecentWorldVisit(id, t.name);
  }
  assert.deepEqual(readRecentWorldVisits(t.name), [
    'social-media', 'poker-tools', 'marketplace', 'training',
  ]);
  recordRecentWorldVisit('marketplace', t.name);
  const expected = ['marketplace', 'social-media', 'poker-tools', 'training'];
  assert.deepEqual(readRecentWorldVisits(t.name), expected);
  const freshModule = await import(`../src/state/recentWorldVisits.mjs?reload=${encodeURIComponent(t.name)}`);
  assert.deepEqual(freshModule.readRecentWorldVisits(t.name), expected);
});

test('default fill follows real recency and never duplicates a recently visited default', () => {
  assert.deepEqual(selectRecentWorldCards(['news']), [
    'news', 'personal-assistant', 'poker-near-me', 'video-library',
  ]);
  assert.deepEqual(selectRecentWorldCards(['video-library', 'training']), [
    'video-library', 'training', 'personal-assistant', 'news',
  ]);
  assert.deepEqual(selectRecentWorldCards(['poker-tools', 'news', 'personal-assistant']), [
    'poker-tools', 'news', 'personal-assistant', 'poker-near-me',
  ]);
});

test('the row is only called Recently Visited when every card was visited', () => {
  const heading = (visits, available) => WORDS[recentWorldHeading(selectRecentWorldCards(visits, available), visits)];
  assert.equal(heading([]), 'Start Here');
  assert.equal(heading(['news']), 'Recent And Suggested');
  assert.equal(heading(['news', 'training', 'trivia', 'poker-tools']), 'Recently Visited');
  // Unknown or unavailable history is not a visit to any card shown.
  assert.equal(heading(['club-arena']), 'Start Here');
  assert.equal(heading(['trivia'], RECENT_WORLD_CARD_IDS.filter((id) => id !== 'trivia')), 'Start Here');
});

test('unavailable cards are filtered before default fill and Arena can never appear', () => {
  const available = RECENT_WORLD_CARD_IDS.filter((id) => !['club-commander', 'trivia'].includes(id));
  assert.deepEqual(selectRecentWorldCards(['club-commander', 'trivia', 'training', 'social-media'], available), [
    'training', 'social-media', 'personal-assistant', 'news',
  ]);
  assert.deepEqual(selectRecentWorldCards(['club-arena', 'my-clubs', 'news', 'news']), [
    'news', 'personal-assistant', 'poker-near-me', 'video-library',
  ]);
  const noDefaults = RECENT_WORLD_CARD_IDS.filter((id) => !DEFAULT_RECENT_WORLD_IDS.includes(id));
  const selected = selectRecentWorldCards([], noDefaults);
  assert.equal(selected.length, 4);
  assert.equal(new Set(selected).size, 4);
  assert.ok(selected.every((id) => noDefaults.includes(id)));
});

test('route attribution agrees with every current card world and its owned subpages', () => {
  const registry = JSON.parse(readFileSync(new URL('../src/config/world-footer-navigation.json', import.meta.url), 'utf8'));
  for (const world of registry.worlds) {
    const expected = world.id === 'odds-calculator' ? 'poker-tools' : world.id;
    for (const prefix of world.routePrefixes) {
      if (!RECENT_WORLD_CARD_IDS.includes(expected)) {
        assert.equal(resolveRecentWorldCardId(prefix), null, `${world.id} has no current Hub card`);
        continue;
      }
      assert.equal(resolveRecentWorldCardId(prefix), expected, prefix);
      assert.equal(resolveRecentWorldCardId(`${prefix}/detail/example?tab=all#result`), expected, `${prefix} subpage`);
    }
  }
  assert.equal(resolveRecentWorldCardId('/hub/training/arena/heads-up'), 'training');
  assert.equal(resolveRecentWorldCardId('/hub/commander/home-games/example'), 'club-commander');
  assert.equal(resolveRecentWorldCardId('/commander/dashboard'), 'club-commander');
  assert.equal(resolveRecentWorldCardId('/tools/poker-odds-calculator?game=plo'), 'poker-tools');
});

test('route matching normalizes the URL without mistaking unrelated or Arena pages for a world', () => {
  assert.equal(resolveRecentWorldCardId('/hub/news/?tab=latest#top'), 'news');
  for (const route of [
    '/', '/hub', '/hub/', '/hub/settings', '/hub/club-arena',
    '/hub/club-arena/clubs/example?view=lobby', '/hub/my-venues',
    '/hub/newspaper', '/hub/newsroom/article', '/hub/social-media-tools',
    '/unknown', '/404', '/_error', 'https://example.com/hub/news',
    '//example.com/hub/news', '', null, undefined,
  ]) {
    assert.equal(resolveRecentWorldCardId(route), null, String(route));
  }
});

test('guest and both signed-in accounts have independent persistent histories', (t) => {
  browser(t);
  const first = `${t.name}:first`;
  const second = `${t.name}:second`;
  recordRecentWorldVisit('training', first);
  recordRecentWorldVisit('marketplace', second);
  recordRecentWorldVisit('news', null);
  recordRecentWorldVisit('social-media', undefined);
  assert.deepEqual(readRecentWorldVisits(first), ['training']);
  assert.deepEqual(readRecentWorldVisits(second), ['marketplace']);
  assert.deepEqual(readRecentWorldVisits(null), ['news']);
  assert.deepEqual(readRecentWorldVisits(undefined), []);
  assert.equal(getRecentWorldStorageKey(undefined), null);
  assert.notEqual(getRecentWorldStorageKey('guest'), getRecentWorldStorageKey(null));
  assert.equal(window.localStorage.writes, 3);
});

test('malformed, retired, duplicate and non-array storage values cannot break the rail', (t) => {
  browser(t);
  const key = getRecentWorldStorageKey(t.name);
  for (const raw of ['{broken', 'null', '{}', '17', '"news"']) {
    window.localStorage.setItem(key, raw);
    assert.deepEqual(readRecentWorldVisits(t.name), [], raw);
    assert.deepEqual(selectRecentWorldCards(readRecentWorldVisits(t.name)), [...DEFAULT_RECENT_WORLD_IDS]);
  }
  window.localStorage.setItem(key, JSON.stringify(['club-arena', null, 'my-clubs', 'news', 'news', 'training', {}, 'not-a-card']));
  assert.deepEqual(readRecentWorldVisits(t.name), ['news', 'training']);
  assert.deepEqual(normalizeRecentWorldVisits(null), []);
  assert.deepEqual(normalizeRecentWorldVisits({ recent: ['news'] }), []);
  recordRecentWorldVisit('club-arena', t.name);
  recordRecentWorldVisit('employee-portal', t.name);
  assert.deepEqual(readRecentWorldVisits(t.name), ['news', 'training']);
});

test('SSR and blocked browser storage stay usable without sharing account state', (t) => {
  const target = browser(t);
  delete globalThis.window;
  assert.deepEqual(readRecentWorldVisits(t.name), []);
  assert.deepEqual(recordRecentWorldVisit('news', t.name), []);
  const stopServerSubscription = subscribeRecentWorldVisits(t.name, () => assert.fail('SSR notified'));
  stopServerSubscription();
  globalThis.window = target;
  Object.defineProperty(target, 'localStorage', { get() { throw new Error('storage unavailable'); } });
  assert.deepEqual(readRecentWorldVisits(t.name), []);
  recordRecentWorldVisit('news', t.name);
  recordRecentWorldVisit('training', t.name);
  assert.deepEqual(readRecentWorldVisits(t.name), ['training', 'news']);
  assert.deepEqual(readRecentWorldVisits(`${t.name}:other`), []);
});

test('same-tab and other-tab changes notify the correct account and unsubscribe cleanly', (t) => {
  const target = browser(t);
  const key = getRecentWorldStorageKey(t.name);
  let notifications = 0;
  const stop = subscribeRecentWorldVisits(t.name, () => { notifications++; });
  recordRecentWorldVisit('news', t.name);
  const firstSnapshot = readRecentWorldVisits(t.name);
  recordRecentWorldVisit('news', t.name);
  assert.equal(notifications, 1);
  assert.equal(target.localStorage.writes, 1);
  assert.equal(readRecentWorldVisits(t.name), firstSnapshot, 'stable snapshots avoid React render loops');
  storageEvent(target, getRecentWorldStorageKey(`${t.name}:other`));
  assert.equal(notifications, 1);
  target.localStorage.setItem(key, JSON.stringify(['training', 'news']));
  storageEvent(target, key);
  assert.equal(notifications, 2);
  assert.deepEqual(readRecentWorldVisits(t.name), ['training', 'news']);
  target.localStorage.clear();
  storageEvent(target, null);
  assert.equal(notifications, 3);
  assert.deepEqual(readRecentWorldVisits(t.name), []);
  stop();
  recordRecentWorldVisit('marketplace', t.name);
  storageEvent(target, key);
  assert.equal(notifications, 3);
});

test('tracking records direct entry and completed pages, never started/cancelled/failed/hash-only routes', (t) => {
  browser(t);
  const events = new EventEmitter();
  const current = {
    userId: t.name,
    router: { isReady: true, isFallback: false, pathname: '/hub/poker-near-me/[venue]', asPath: '/hub/poker-near-me/example' },
  };
  const stop = subscribeWorldHubRouteVisits(events, () => current);
  assert.deepEqual(readRecentWorldVisits(t.name), ['poker-near-me']);
  events.emit('routeChangeStart', '/hub/news');
  events.emit('routeChangeError', { cancelled: true }, '/hub/news');
  events.emit('hashChangeComplete', '/hub/news#article');
  assert.deepEqual(readRecentWorldVisits(t.name), ['poker-near-me']);
  current.router = { ...current.router, pathname: '/hub/news', asPath: '/hub/news' };
  events.emit('routeChangeComplete', '/hub/news');
  assert.deepEqual(readRecentWorldVisits(t.name), ['news', 'poker-near-me']);
  events.emit('routeChangeComplete', '/hub/club-arena');
  events.emit('routeChangeComplete', '/hub');
  current.router.pathname = '/_error';
  events.emit('routeChangeComplete', '/hub/training/missing');
  assert.deepEqual(readRecentWorldVisits(t.name), ['news', 'poker-near-me']);
  stop();
  current.router.pathname = '/hub/training';
  events.emit('routeChangeComplete', '/hub/training');
  assert.deepEqual(readRecentWorldVisits(t.name), ['news', 'poker-near-me']);
});

test('tracking waits for readiness and auth, then reads the live identity even before effect cleanup', (t) => {
  browser(t);
  const events = new EventEmitter();
  const first = `${t.name}:first`;
  const second = `${t.name}:second`;
  const current = {
    userId: undefined,
    router: { isReady: false, pathname: '/hub/news', asPath: '/hub/news' },
  };
  let stop = subscribeWorldHubRouteVisits(events, () => current);
  assert.deepEqual(readRecentWorldVisits(null), []);
  current.router.isReady = true;
  events.emit('routeChangeComplete', '/hub/news');
  assert.deepEqual(readRecentWorldVisits(null), []);
  stop();
  current.userId = first;
  stop = subscribeWorldHubRouteVisits(events, () => current);
  assert.deepEqual(readRecentWorldVisits(first), ['news']);
  current.userId = second;
  events.emit('routeChangeComplete', '/hub/training');
  assert.deepEqual(readRecentWorldVisits(first), ['news']);
  assert.deepEqual(readRecentWorldVisits(second), ['training']);
  current.userId = undefined;
  events.emit('routeChangeComplete', '/hub/social-media');
  assert.deepEqual(readRecentWorldVisits(null), []);
  stop();
});

test('the headless tracker lives inside the existing identity provider without a new header or background', () => {
  const app = readFileSync(new URL('../pages/_app.js', import.meta.url), 'utf8');
  assert.match(app, /<AvatarProvider\b[^>]*>\s*<WorldHubVisitTracker\s*\/>/);
  const tracker = readFileSync(new URL('../src/world/WorldHubVisitTracker.jsx', import.meta.url), 'utf8');
  assert.match(tracker, /return null;/);
  assert.doesNotMatch(tracker, /orbs\/manifest|world-footer-navigation|imageUrl|<header|background:/);
});
