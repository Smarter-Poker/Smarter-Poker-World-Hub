/**
 * The owner's shared-device case: player A signs out, player B uses the same
 * browser profile or installed app. Executes the real account-state module,
 * the real request-cache provider, the real clearAuth helper and the real
 * service-worker cache policy, against in-memory storage. No network.
 * Run: node --experimental-vm-modules --test __tests__/shared-device-account-state.test.mjs
 *
 * WHY (security review F6.5, 2026-12-08).
 *   - The service worker stored API answers by URL, whatever account asked,
 *     and replayed them to the next account (a venue claim and manager
 *     permissions, a private leaderboard rank).
 *   - Sign-out left the assistant thread, recent Diamond recipients and the
 *     persisted request cache in storage, and only one of several sign-out
 *     paths cleared even the six keys it knew about.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import LZString from 'lz-string';
import * as accountState from '../src/lib/accountState.mjs';
import { loadRoute, ROOT } from './helpers/route-harness.mjs';

const require = createRequire(import.meta.url);
const policy = require('../src/lib/pwa/apiCachePolicy.js');

const ALICE = 'a0000000-0000-4000-8000-000000000001';
const BOB = 'b0000000-0000-4000-8000-000000000002';
const REF = process.env.ROUTE_SOURCE_REF;
const sourceOf = (file) => (REF
  ? execFileSync('git', ['show', `${REF}:${file}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  : readFileSync(path.join(ROOT, file), 'utf8'));

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); },
    key: (i) => [...data.keys()][i] ?? null,
    get length() { return data.size; },
    keys: () => [...data.keys()],
    dump: () => Object.fromEntries(data),
  };
}
const sessionFor = (id) => JSON.stringify({ access_token: 'x', user: { id } });

/** Storage as player A leaves it while signed in. */
function alicesBrowser() {
  return memoryStorage({
    'smarter-poker-auth': sessionFor(ALICE),
    'sp-account-owner': ALICE,
    jarvis_messenger_history: JSON.stringify([{ role: 'user', text: 'my private leak review' }]),
    'sp-wallet-recent-recipients': JSON.stringify([{ id: 'friend-1', name: 'Alice Best Friend' }]),
    sp_swr_cache_v1: JSON.stringify([['/api/user/profile', { data: { email: 'alice@example.test' }, _ts: Date.now() }]]),
    sp_swr_cache_owner: ALICE,
    'sp-profile-username': 'alice',
    'sp-profile-diamonds': '4200',
    diamond_balance: '4200',
    commander_staff: JSON.stringify({ venue_id: 7, role: 'manager' }),
    'sp-cached-header-user': JSON.stringify({ id: ALICE }),
    poker_player_notes: JSON.stringify({ villain: 'calls too wide' }),
    'sp-user-settings': JSON.stringify({ privacy: 'friends' }),
    // Device preferences that are nobody's private data:
    'smarter-poker-theme': 'dark',
    poker_sound_pack: 'classic',
    'smarter-poker-remembered-email': 'alice@example.test',
  });
}
const ACCOUNT_KEYS_GONE = [
  'jarvis_messenger_history', 'sp-wallet-recent-recipients', 'sp_swr_cache_v1', 'sp-profile-username',
  'sp-profile-diamonds', 'diamond_balance', 'commander_staff', 'sp-cached-header-user', 'poker_player_notes',
  'sp-user-settings',
];

// ── 1. The shared sign-out helper ───────────────────────────────────────────
async function loadAuthUtils(local, session) {
  return loadRoute('src/lib/authUtils.js', {
    imports: {
      react: { useState: () => [null, () => {}], useEffect: () => {}, useRef: (current) => ({ current }) },
      router: { useRouter: () => ({}) },
      supabaseKeys: { resolveAnonKey: () => 'anon', anonKeyWarning: () => null, SUPABASE_URL_FALLBACK: 'https://db.invalid' },
      boundedTrainingFetch: {
        boundedTrainingFetch: async () => ({}), isBoundedTrainingApiUrl: () => false,
        trainingDeadlineIsActive: () => false, TRAINING_REQUEST_TIMEOUT_MS: 1000,
      },
    },
    globals: {
      window: globalThis.window, localStorage: local, sessionStorage: session,
      // The app loads accountState.mjs on every page; it publishes itself here.
      __spAccountState: globalThis.__spAccountState,
      Object: { ...Object, keys: (o) => (o === local || o === session ? o.keys() : Object.keys(o)) },
      process: { env: {} }, fetch: async () => ({ ok: false }), navigator: {}, document: {},
    },
  });
}

// Each test that opens this browser closes it again (t.after): the file runs in
// one process with hundreds of others, and a window left behind makes the next
// server-render test believe it is in a browser.
function useBrowser(t, local, session = memoryStorage()) {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => { if (had) Object.defineProperty(globalThis, 'window', had); else delete globalThis.window; });
  globalThis.window = { localStorage: local, sessionStorage: session, addEventListener() {}, location: { href: '/' } };
  return { local, session };
}

test('restricted: after sign-out through the shared helper nothing of the account is left for the next person', async (t) => {
  const { local, session } = useBrowser(t, alicesBrowser());
  const authUtils = await loadAuthUtils(local, session);
  authUtils.clearAuth(true);
  for (const key of ACCOUNT_KEYS_GONE) assert.equal(local.getItem(key), null, `${key} must not be readable after sign-out`);
  assert.equal(local.getItem('smarter-poker-auth'), null);
});

test('legitimate: device preferences survive sign-out, and the same player gets their own notes back', async (t) => {
  const { local, session } = useBrowser(t, alicesBrowser());
  const authUtils = await loadAuthUtils(local, session);
  authUtils.clearAuth(true);
  assert.equal(local.getItem('smarter-poker-theme'), 'dark');
  assert.equal(local.getItem('poker_sound_pack'), 'classic');
  assert.equal(local.getItem('smarter-poker-remembered-email'), 'alice@example.test');
  // Alice signs back in.
  local.setItem('smarter-poker-auth', sessionFor(ALICE));
  accountState.reconcileAccountOwner(ALICE, { local, session });
  assert.match(local.getItem('jarvis_messenger_history'), /my private leak review/);
  assert.match(local.getItem('poker_player_notes'), /calls too wide/);
  assert.equal(local.getItem('sp-profile-diamonds'), null, 'a copy of server data is fetched again, not restored');
});

// ── 2. Account switch and sign-out seen through the auth listener ───────────
function fakeAuthClient() {
  const listeners = [];
  const calls = { removeAllChannels: 0 };
  return {
    calls,
    emit: async (event, session) => { listeners.forEach((fn) => fn(event, session)); await new Promise((r) => setTimeout(r, 5)); },
    auth: { onAuthStateChange: (fn) => { listeners.push(fn); return { data: { subscription: { unsubscribe() {} } } }; } },
    removeAllChannels: async () => { calls.removeAllChannels += 1; },
  };
}
function fakeCacheStorage(names) {
  const held = new Set(names);
  return { held, delete: async (name) => held.delete(name), keys: async () => [...held] };
}
function fakeIndexedDb() {
  const deleted = [];
  return { deleted, deleteDatabase(name) { deleted.push(name); const req = {}; setTimeout(() => req.onsuccess?.(), 0); return req; } };
}

test('restricted: a sign-out from any path (the auth event) clears storage, API caches, IndexedDB and realtime channels', async (t) => {
  const { local } = useBrowser(t, alicesBrowser());
  globalThis.caches = fakeCacheStorage(['public-api', 'venues-api', 'pnm-offline-catalog', 'public-api-v2', 'static-assets']);
  globalThis.indexedDB = fakeIndexedDb();
  const client = fakeAuthClient();
  const uninstall = accountState.installAccountStateGuard(client);
  try {
    local.removeItem('smarter-poker-auth'); // what the auth client does on signOut()
    await client.emit('SIGNED_OUT', null);
    for (const key of ACCOUNT_KEYS_GONE) assert.equal(local.getItem(key), null, `${key} must be gone`);
    assert.deepEqual([...globalThis.caches.held], ['static-assets'], 'API caches are deleted; static assets stay');
    assert.deepEqual(globalThis.indexedDB.deleted, ['sp_cache']);
    assert.equal(client.calls.removeAllChannels, 1);
    // B signs in on the same browser.
    local.setItem('smarter-poker-auth', sessionFor(BOB));
    await client.emit('SIGNED_IN', { user: { id: BOB } });
    for (const key of ACCOUNT_KEYS_GONE) assert.equal(local.getItem(key), null, `B must not be handed A's ${key}`);
    assert.equal(local.getItem('sp-account-owner'), BOB);
  } finally {
    uninstall(); delete globalThis.caches; delete globalThis.indexedDB;
  }
});

test('restricted: an account switch with no sign-out in between puts the previous account away', async (t) => {
  const { local } = useBrowser(t, alicesBrowser());
  globalThis.caches = fakeCacheStorage(['public-api-v2']);
  const client = fakeAuthClient();
  const uninstall = accountState.installAccountStateGuard(client);
  try {
    local.setItem('smarter-poker-auth', sessionFor(BOB));
    await client.emit('SIGNED_IN', { user: { id: BOB } });
    for (const key of ACCOUNT_KEYS_GONE) assert.equal(local.getItem(key), null);
    assert.deepEqual([...globalThis.caches.held], []);
  } finally { uninstall(); delete globalThis.caches; }
});

test('restricted: a sign-out that happened while this tab was closed is settled at the next load', async (t) => {
  const local = alicesBrowser();
  local.removeItem('smarter-poker-auth'); // signed out in Club Arena or another tab
  useBrowser(t, local);
  const uninstall = accountState.installAccountStateGuard(fakeAuthClient());
  try {
    for (const key of ACCOUNT_KEYS_GONE) assert.equal(local.getItem(key), null);
  } finally { uninstall(); }
});

test('legitimate: a visitor who never signed in keeps their own assistant thread through a sign-out event', async (t) => {
  const local = memoryStorage({ jarvis_messenger_history: '[{"text":"guest question"}]' });
  useBrowser(t, local);
  const client = fakeAuthClient();
  const uninstall = accountState.installAccountStateGuard(client);
  try {
    await client.emit('SIGNED_OUT', null);
    assert.match(local.getItem('jarvis_messenger_history'), /guest question/);
  } finally { uninstall(); }
});

test('legitimate: clearAccountState returns the owner and runs both halves', async () => {
  const local = alicesBrowser();
  const cacheStorage = fakeCacheStorage(['venues-api']);
  const owner = await accountState.clearAccountState({ local, session: memoryStorage(), cacheStorage, idb: fakeIndexedDb() });
  assert.equal(owner, ALICE);
  assert.deepEqual([...cacheStorage.held], []);
});

// ── 3. The persisted request cache ──────────────────────────────────────────
async function mountRequestCache(t, local) {
  const handlers = {};
  const session = memoryStorage();
  useBrowser(t, local, session);
  globalThis.window.addEventListener = (name, fn) => { handlers[name] = fn; };
  const mod = await loadRoute('src/lib/swrCacheProvider.js', {
    imports: { 'lz-string': { default: LZString } },
    globals: {
      window: globalThis.window, localStorage: local, sessionStorage: session,
      __spAccountResetters: (globalThis.__spAccountResetters ||= new Set()),
      document: { addEventListener() {}, visibilityState: 'visible' },
      setInterval: () => 0, clearInterval() {}, process: { env: {} },
    },
  });
  const map = mod.swrLocalStorageProvider();
  await new Promise((r) => setTimeout(r, 5));
  return { map, persist: () => handlers.beforeunload?.() };
}

test("restricted: the next account is not handed the previous account's cached requests", async (t) => {
  const local = alicesBrowser();
  local.setItem('smarter-poker-auth', sessionFor(BOB)); // B is signed in now; A's cache is still in storage
  local.setItem('sp-account-owner', BOB);
  const { map } = await mountRequestCache(t, local);
  assert.equal(map.get('/api/user/profile'), undefined);
  assert.equal(local.getItem('sp_swr_cache_v1'), null, "A's stored cache is removed, not kept for later");
});

test('legitimate: the same account gets its own cached requests back after a page load', async (t) => {
  const { map } = await mountRequestCache(t, alicesBrowser());
  assert.deepEqual(map.get('/api/user/profile'), { email: 'alice@example.test' });
});

test('restricted: after sign-out the page forgets what it fetched and cannot write it back on unload', async (t) => {
  const local = alicesBrowser();
  const { map, persist } = await mountRequestCache(t, local);
  map.set('/api/commander/notifications/my', { secret: 'for alice' });
  accountState.clearAccountStorage({ local, session: memoryStorage() });
  assert.equal(map.size, 0);
  map.set('/api/user/profile', { email: 'late answer for alice' }); // an in-flight answer lands after sign-out
  persist();
  assert.equal(local.getItem('sp_swr_cache_v1'), null);
});

// ── 4. The service worker's API cache rules ─────────────────────────────────
// Rebuilds the worker's routing from next.config.js as written (or as it was
// at ROUTE_SOURCE_REF) and answers "would this request be cached?" the way
// Workbox does: first matching rule wins.
function workerApiRules() {
  const src = sourceOf('next.config.js');
  const block = src.slice(src.indexOf('runtimeCaching: ['), src.indexOf('buildExcludes:'));
  const rules = [];
  const re = /urlPattern:\s*(?:\n\s*)?(\/(?:\\.|[^/\n])+\/[a-z]*|[A-Za-z]+)\s*,\s*\n\s*handler:\s*'(\w+)'/g;
  for (const m of block.matchAll(re)) {
    const [, pattern, handler] = m;
    if (pattern.startsWith('/')) {
      const regex = vm.runInNewContext(pattern);
      if (!/api/.test(regex.source)) continue;
      rules.push({ handler, match: ({ url }) => regex.test(url.href) });
    } else if (typeof policy[pattern] === 'function') {
      // The function as Workbox will serialize it: text only, no closure.
      const serialized = vm.runInNewContext(`(${policy[pattern].toString()})`);
      rules.push({ handler, match: serialized });
    }
  }
  return rules;
}
function request(pathname, { authorization, method = 'GET', origin = 'https://smarter.poker' } = {}) {
  const url = new URL(pathname, origin);
  const headers = new Map(authorization ? [['authorization', authorization]] : []);
  return { url, sameOrigin: origin === 'https://smarter.poker', request: { method, url: url.href, headers: { get: (n) => headers.get(String(n).toLowerCase()) ?? null } } };
}
function cachedBy(rules, req) {
  const rule = rules.find((r) => r.match(req));
  return rule && rule.handler !== 'NetworkOnly' ? rule.handler : null;
}

const SIGNED_IN_ANSWERS = [
  '/api/public/venue/claim', '/api/public/venue/claim?venue_id=7', '/api/public/venue/7/manage', '/api/public/venue/verify',
  '/api/public/live-games/abc', '/api/public/live-games', '/api/public/home-games/friday/follow',
  '/api/public/home-games/friday/vouch', '/api/training/leaderboard', '/api/user/profile',
  '/api/commander/notifications/my', '/api/messenger/get-messages', '/api/store/order-ledger',
];
test('restricted: the service worker never stores an API answer fetched with a sign-in', () => {
  const rules = workerApiRules();
  assert.ok(rules.length >= 2, 'the worker API rules were found in next.config.js');
  for (const pathname of SIGNED_IN_ANSWERS) {
    assert.equal(cachedBy(rules, request(pathname, { authorization: 'Bearer a.b.c' })), null, `${pathname} with a sign-in must be NetworkOnly`);
  }
});

test('restricted: caller-specific endpoints are never stored, signed in or not', () => {
  const rules = workerApiRules();
  for (const pathname of ['/api/public/venue/claim', '/api/public/venue/7/manage', '/api/public/venue/verify',
    '/api/public/live-games/abc', '/api/public/home-games/friday/follow', '/api/user/profile', '/api/auth/session',
    '/api/geeves/conversations', '/api/poker/venues-private', '/api/public']) {
    assert.equal(cachedBy(rules, request(pathname)), null, `${pathname} must be NetworkOnly`);
  }
  assert.equal(cachedBy(rules, request('/api/public/venue/7', { origin: 'https://elsewhere.example' })), null, 'another origin is never matched');
  assert.equal(cachedBy(rules, request('/api/poker/venues', { method: 'POST' })), null);
});

test('legitimate: public directory answers asked for without a sign-in keep their offline cache', () => {
  const rules = workerApiRules();
  assert.equal(cachedBy(rules, request('/api/public/venue/7')), 'StaleWhileRevalidate');
  assert.equal(cachedBy(rules, request('/api/public/venue/7/reviews')), 'StaleWhileRevalidate');
  assert.equal(cachedBy(rules, request('/api/poker/daily-tournaments?state=NV')), 'StaleWhileRevalidate');
  assert.equal(cachedBy(rules, request('/api/training/leaderboard?game=push-fold')), 'StaleWhileRevalidate');
  assert.equal(cachedBy(rules, request('/api/poker/venues?lat=36.1&lng=-115.1')), 'NetworkFirst');
  assert.equal(cachedBy(rules, request('/api/poker/series?id=12')), 'NetworkFirst');
  assert.equal(cachedBy(rules, request('/api/poker/live-tables')), 'NetworkFirst');
});

test('the serialized matchers are self-contained and agree with the exported lists', () => {
  for (const [fn, list] of [['isPublicApiRequest', policy.PUBLIC_API_PATTERNS], ['isVenuesApiRequest', policy.VENUES_API_PATTERNS], ['isPnmCatalogRequest', policy.PNM_CATALOG_PATTERNS]]) {
    const text = policy[fn].toString();
    for (const pattern of list) assert.ok(text.includes(JSON.stringify(pattern).slice(1, -1).replace(/\\\\/g, '\\\\')) || text.includes(pattern), `${fn} carries ${pattern}`);
    assert.doesNotThrow(() => vm.runInNewContext(`(${text})`)(request('/api/poker/venues')));
  }
});

test('restricted: a private, no-store, failed or signed-in response is refused at the moment of storing', async () => {
  const store = vm.runInNewContext(`(${policy.storeOnlyPublicAnswers.toString()})`);
  const response = (status, cacheControl) => ({ status, headers: { get: (n) => (String(n).toLowerCase() === 'cache-control' ? cacheControl : null) } });
  const anon = request('/api/training/leaderboard').request;
  assert.ok(await store({ request: anon, response: response(200, 'public, s-maxage=30') }));
  assert.equal(await store({ request: anon, response: response(200, 'private, no-store') }), null);
  assert.equal(await store({ request: anon, response: response(500, 'public') }), null);
  assert.equal(await store({ request: request('/api/training/leaderboard', { authorization: 'Bearer x' }).request, response: response(200, 'public') }), null);
});

test('the worker deletes the caches that held signed-in answers, and sign-out names them too', () => {
  if (REF) return; // the before-fix run exercises behaviour above
  const worker = readFileSync(path.join(ROOT, 'worker/index.js'), 'utf8');
  for (const name of policy.LEGACY_API_CACHES) {
    assert.ok(worker.includes(`'${name}'`), `worker/index.js retires ${name}`);
    assert.ok(accountState.API_CACHE_NAMES.includes(name));
  }
  for (const name of [policy.PUBLIC_API_CACHE, policy.VENUES_API_CACHE, policy.PNM_CATALOG_CACHE]) {
    assert.ok(accountState.API_CACHE_NAMES.includes(name), `sign-out deletes ${name}`);
  }
  assert.match(worker, /await retireLegacyApiCaches\(\)/);
  const menu = readFileSync(path.join(ROOT, 'src/components/ui/HamburgerMenu.jsx'), 'utf8');
  const logout = menu.slice(menu.indexOf('const handleLogout'), menu.indexOf('// ── Modal keyboard boundary'));
  const at = (text) => logout.indexOf(text);
  assert.ok(at('clearAccountStorage(') > 0 && at('clearAccountStorage(') < at('auth.signOut()') && at('auth.signOut()') < at('clearAccountCaches(')
    && at('clearAccountCaches(') < at("location.href = '/'"),
    'the menu sign-out puts storage away first, signs out, clears caches, then leaves the page');
});
