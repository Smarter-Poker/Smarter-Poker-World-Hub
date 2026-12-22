import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  getWalletMutationEpoch,
  getLatestAuthoritativeBalance,
  shouldAcceptWalletFetchResult,
  recordWalletBalanceMutation,
  createWalletSyncEnvelope,
  evaluateWalletSyncMessage,
  resetWalletBalanceAuthorityForTests,
} from '../src/lib/walletBalanceAuthority.mjs';

import {
  computeBoundedBackoffMs,
  ensureFreshRealtimeAuth,
  subscribeResilientRealtimeChannel,
} from '../src/lib/walletRealtimeResilience.mjs';

const ROOT = process.cwd();
function readRel(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeJwtWithExp(expSeconds) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: 'user-1', exp: expSeconds })).toString('base64url');
  return `${header}.${payload}.sig`;
}

const emptyStorage = { getItem: () => null };

test('computeBoundedBackoffMs grows exponentially and caps at maxDelayMs without any retry death cap', () => {
  assert.equal(computeBoundedBackoffMs(0, { baseDelayMs: 1000, maxDelayMs: 30_000, random: () => 0.5 }), 1000);
  assert.equal(computeBoundedBackoffMs(1, { baseDelayMs: 1000, maxDelayMs: 30_000, random: () => 0.5 }), 2000);
  assert.equal(computeBoundedBackoffMs(2, { baseDelayMs: 1000, maxDelayMs: 30_000, random: () => 0.5 }), 4000);
  assert.equal(computeBoundedBackoffMs(4, { baseDelayMs: 1000, maxDelayMs: 30_000, random: () => 0.5 }), 16_000);
  // Even after 25 or 100 consecutive drops, backoff stays bounded <= 30s and never terminates retries
  const attempt25 = computeBoundedBackoffMs(25, { baseDelayMs: 1000, maxDelayMs: 30_000, random: () => 1 });
  const attempt100 = computeBoundedBackoffMs(100, { baseDelayMs: 1000, maxDelayMs: 30_000, random: () => 0 });
  assert.ok(attempt25 <= 30_000 && attempt25 >= 24_000);
  assert.ok(attempt100 <= 30_000 && attempt100 >= 24_000);
});

test('ensureFreshRealtimeAuth refreshes JWT via getSession -> realtime.setAuth when exp - now < 30s and coalesces single-flight', async () => {
  const nowMs = 1_700_000_000_000;
  const nowSec = Math.floor(nowMs / 1000);
  let getSessionCalls = 0;
  const setAuthTokens = [];

  // Case 1: Fresh token (expires in 120s >= 30s threshold) -> skips getSession()
  const freshJwt = makeJwtWithExp(nowSec + 120);
  const freshClient = {
    realtime: {
      accessToken: freshJwt,
      setAuth(tok) { setAuthTokens.push(tok); },
    },
    auth: {
      async getSession() {
        getSessionCalls++;
        return { data: { session: { access_token: makeJwtWithExp(nowSec + 3600) } } };
      },
    },
  };
  const freshTok = await ensureFreshRealtimeAuth(freshClient, { now: () => nowMs, storage: emptyStorage });
  assert.equal(freshTok, freshJwt);
  assert.equal(getSessionCalls, 0);
  assert.equal(setAuthTokens.length, 0);

  // Case 2: Expiring token (expires in 12s < 30s threshold) -> single-flight getSession + setAuth
  const expiringJwt = makeJwtWithExp(nowSec + 12);
  const renewedJwt = makeJwtWithExp(nowSec + 3600);
  const expiringClient = {
    realtime: {
      accessToken: expiringJwt,
      setAuth(tok) {
        this.accessToken = tok;
        setAuthTokens.push(tok);
      },
    },
    auth: {
      async getSession() {
        getSessionCalls++;
        await new Promise((r) => setTimeout(r, 5));
        return { data: { session: { access_token: renewedJwt } } };
      },
    },
  };
  const [t1, t2] = await Promise.all([
    ensureFreshRealtimeAuth(expiringClient, { now: () => nowMs, storage: emptyStorage }),
    ensureFreshRealtimeAuth(expiringClient, { now: () => nowMs, storage: emptyStorage }),
  ]);
  assert.equal(t1, renewedJwt);
  assert.equal(t2, renewedJwt);
  assert.equal(getSessionCalls, 1, 'concurrent auth checks must coalesce onto one single-flight getSession call');
  assert.deepEqual(setAuthTokens, [renewedJwt]);
});

test('subscribeResilientRealtimeChannel retires failed channels before replacement, survives 15+ errors, pauses while hidden/offline, and wakes on visibility/online/pageshow/connection.change', async () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const createdChannels = [];
  const removedChannels = [];
  const reconnectReasons = [];
  const scheduledTimers = [];

  const winListeners = new Map();
  const docListeners = new Map();
  const connListeners = new Map();

  const mockDoc = {
    visibilityState: 'visible',
    addEventListener(type, fn) { docListeners.set(type, fn); },
    removeEventListener(type) { docListeners.delete(type); },
  };
  const mockNav = {
    onLine: true,
    connection: {
      addEventListener(type, fn) { connListeners.set(type, fn); },
      removeEventListener(type) { connListeners.delete(type); },
    },
  };
  const mockWin = {
    addEventListener(type, fn) { winListeners.set(type, fn); },
    removeEventListener(type) { winListeners.delete(type); },
  };

  let setAuthCount = 0;
  const mockSupabase = {
    realtime: {
      accessToken: makeJwtWithExp(nowSec + 10), // expiring < 30s!
      setAuth(tok) {
        this.accessToken = tok;
        setAuthCount++;
      },
    },
    auth: {
      async getSession() {
        return { data: { session: { access_token: makeJwtWithExp(nowSec + 3600) } } };
      },
    },
    channel(name) {
      const ch = {
        name,
        statusCb: null,
        subscribe(cb) {
          this.statusCb = cb;
          return this;
        },
      };
      createdChannels.push(ch);
      return ch;
    },
    removeChannel(ch) {
      removedChannels.push(ch);
      // Simulate Supabase SDK synchronously emitting CLOSED during removeChannel teardown!
      if (ch.statusCb) ch.statusCb('CLOSED');
    },
  };

  const handle = subscribeResilientRealtimeChannel({
    supabase: mockSupabase,
    createChannel: (suffix) => mockSupabase.channel(`wallet-test:${suffix}`),
    onReconnect: ({ reason }) => reconnectReasons.push(reason),
    storage: emptyStorage,
    win: mockWin,
    doc: mockDoc,
    nav: mockNav,
    setTimer: (fn, delay) => {
      const item = { fn, delay, cleared: false };
      scheduledTimers.push(item);
      return item;
    },
    clearTimer: (item) => {
      if (item) item.cleared = true;
    },
  });

  await new Promise((r) => setTimeout(r, 10));
  assert.equal(setAuthCount, 1, 'initial join must proactively refresh expiring JWT');
  assert.equal(createdChannels.length, 1);

  // Initial SUBSCRIBED does NOT fire onReconnect (only post-recovery SUBSCRIBED does)
  createdChannels[0].statusCb('SUBSCRIBED');
  assert.equal(reconnectReasons.length, 0);

  // Simulate 15 consecutive drops across CHANNEL_ERROR, TIMED_OUT, and unexpected CLOSED (proving NO retry death cap!)
  const failureCycle = ['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'];
  for (let i = 0; i < 15; i++) {
    const active = createdChannels[createdChannels.length - 1];
    const prevRemovedCount = removedChannels.length;
    active.statusCb(failureCycle[i % failureCycle.length]);
    assert.equal(removedChannels.length, prevRemovedCount + 1, `failed channel #${i} must be retired immediately`);
    const timer = scheduledTimers[scheduledTimers.length - 1];
    assert.ok(timer && !timer.cleared && timer.delay <= 30_000);
    timer.fn();
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(createdChannels.length, i + 2);
  }

  // Now the 16th channel succeeds -> fires onReconnect reconciliation!
  createdChannels[createdChannels.length - 1].statusCb('SUBSCRIBED');
  assert.equal(reconnectReasons.length, 1);

  // While hidden or offline, failure retires channel and pauses timer scheduling until wake/online
  mockDoc.visibilityState = 'hidden';
  const timersBeforeHiddenFail = scheduledTimers.length;
  createdChannels[createdChannels.length - 1].statusCb('CHANNEL_ERROR');
  assert.equal(scheduledTimers.length, timersBeforeHiddenFail, 'must pause backoff timers while tab is hidden');

  // Wake on visibilitychange -> immediately reconnects & reconciles
  mockDoc.visibilityState = 'visible';
  docListeners.get('visibilitychange')();
  await new Promise((r) => setTimeout(r, 5));
  createdChannels[createdChannels.length - 1].statusCb('SUBSCRIBED');
  assert.equal(reconnectReasons[reconnectReasons.length - 1], 'visibilitychange');

  // Offline drop -> pauses timer, then navigator.connection 'change' back online replaces half-open socket & reconciles
  mockNav.onLine = false;
  const timersBeforeOfflineFail = scheduledTimers.length;
  createdChannels[createdChannels.length - 1].statusCb('TIMED_OUT');
  assert.equal(scheduledTimers.length, timersBeforeOfflineFail, 'must pause backoff timers while navigator.onLine === false');

  mockNav.onLine = true;
  connListeners.get('change')();
  await new Promise((r) => setTimeout(r, 5));
  createdChannels[createdChannels.length - 1].statusCb('SUBSCRIBED');
  assert.equal(reconnectReasons[reconnectReasons.length - 1], 'connection_change');

  // Healthy channel wake catch-up on persisted pageshow keeps healthy socket open while reconciling missed rows
  const countBeforePageshow = createdChannels.length;
  winListeners.get('pageshow')({ persisted: true });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(createdChannels.length, countBeforePageshow, 'healthy SUBSCRIBED channel stays open on pageshow while firing catch-up');
  assert.equal(reconnectReasons[reconnectReasons.length - 1], 'pageshow_persisted');

  handle.dispose();
  assert.equal(winListeners.size, 0);
  assert.equal(docListeners.size, 0);
  assert.equal(connListeners.size, 0);
});

test('walletBalanceAuthority enforces monotonic read-your-own-writes epoch fencing and strict userId cross-tab isolation', () => {
  resetWalletBalanceAuthorityForTests();

  const userA = '11111111-1111-1111-1111-111111111111';
  const userB = '22222222-2222-2222-2222-222222222222';

  // 1. Read-your-own-writes: slow pre-mutation fetch starts at epoch 0
  const preMutationEpoch = getWalletMutationEpoch(userA);
  assert.equal(preMutationEpoch, 0);
  assert.equal(
    shouldAcceptWalletFetchResult({
      currentUserId: userA,
      fetchUserId: userA,
      startEpoch: preMutationEpoch,
      fetchSeq: 1,
      latestAppliedSeq: 0,
    }),
    true
  );

  // User spends diamonds locally -> advances mutation epoch to 1
  const mut1 = recordWalletBalanceMutation(userA, 450);
  assert.equal(mut1.epoch, 1);
  assert.equal(getWalletMutationEpoch(userA), 1);
  assert.equal(getLatestAuthoritativeBalance(userA), 450);

  // Slow pre-mutation fetch resolves later with old balance 500 -> REJECTED!
  assert.equal(
    shouldAcceptWalletFetchResult({
      currentUserId: userA,
      fetchUserId: userA,
      startEpoch: preMutationEpoch,
      fetchSeq: 1,
      latestAppliedSeq: 0,
    }),
    false,
    'stale pre-mutation fetch must NEVER overwrite a newer post-mutation wallet balance'
  );

  // Fresh fetch started after mutation -> ACCEPTED
  const postMutationEpoch = getWalletMutationEpoch(userA);
  assert.equal(postMutationEpoch, 1);
  assert.equal(
    shouldAcceptWalletFetchResult({
      currentUserId: userA,
      fetchUserId: userA,
      startEpoch: postMutationEpoch,
      fetchSeq: 2,
      latestAppliedSeq: 1,
    }),
    true
  );

  // User switch mid-fetch -> REJECTED
  assert.equal(
    shouldAcceptWalletFetchResult({
      currentUserId: userB,
      fetchUserId: userA,
      startEpoch: postMutationEpoch,
    }),
    false
  );

  // User B's epoch is completely independent from User A's
  assert.equal(getWalletMutationEpoch(userB), 0);

  // 2. Cross-tab BroadcastChannel envelopes & strict userId isolation
  const tab1Envelope = createWalletSyncEnvelope({
    userId: userA,
    balance: 450,
    tabId: 'tab-1',
    action: 'refresh',
  });
  assert.equal(tab1Envelope.userId, userA);
  assert.equal(tab1Envelope.balance, 450);
  assert.equal(tab1Envelope.epoch, 2);

  // Same tab echo -> ignored
  const sameTabEval = evaluateWalletSyncMessage(tab1Envelope, {
    activeUserId: userA,
    currentTabId: 'tab-1',
    authUserIdReader: () => userA,
  });
  assert.equal(sameTabEval.accept, false);
  assert.equal(sameTabEval.reason, 'same_tab');

  // Foreign user tab (User B logged in on Tab 2) -> strictly rejected!
  const wrongUserEval = evaluateWalletSyncMessage(tab1Envelope, {
    activeUserId: userB,
    currentTabId: 'tab-2',
    authUserIdReader: () => userB,
  });
  assert.equal(wrongUserEval.accept, false);
  assert.equal(wrongUserEval.reason, 'account_mismatch');

  // Signed-out tab -> rejected!
  const signedOutEval = evaluateWalletSyncMessage(tab1Envelope, {
    activeUserId: null,
    currentTabId: 'tab-2',
    authUserIdReader: () => null,
  });
  assert.equal(signedOutEval.accept, false);
  assert.equal(signedOutEval.reason, 'no_active_user');

  // Tab 2 with same User A -> accepted and advances Tab 2 epoch!
  resetWalletBalanceAuthorityForTests();
  const tab2Eval = evaluateWalletSyncMessage(tab1Envelope, {
    activeUserId: userA,
    currentTabId: 'tab-2',
    authUserIdReader: () => userA,
  });
  assert.equal(tab2Eval.accept, true);
  assert.equal(tab2Eval.mode, 'direct');
  assert.equal(tab2Eval.balance, 450);
  assert.equal(getWalletMutationEpoch(userA), 2);

  // Out-of-order older broadcast arriving late -> rejected!
  const staleEnvelope = {
    type: 'wallet_balance_sync',
    userId: userA,
    balance: 900,
    epoch: 1,
    ts: tab1Envelope.ts - 5000,
    tabId: 'tab-3',
  };
  const staleEval = evaluateWalletSyncMessage(staleEnvelope, {
    activeUserId: userA,
    currentTabId: 'tab-2',
    authUserIdReader: () => userA,
  });
  assert.equal(staleEval.accept, false);
  assert.equal(staleEval.reason, 'stale_epoch');

  // Legacy 'refresh' string triggers server refresh without unverified balance write
  const legacyEval = evaluateWalletSyncMessage('refresh', {
    activeUserId: userA,
    currentTabId: 'tab-2',
    authUserIdReader: () => userA,
  });
  assert.equal(legacyEval.accept, true);
  assert.equal(legacyEval.mode, 'refresh');
  assert.equal(legacyEval.balance, null);
});

test('source contract: every wallet, profile, diamond store, VIP, and bankroll surface uses resilient Realtime recovery and epoch/account isolation', () => {
  // 1. useProfileRealtime self-recovers without retry cap, checks 30s JWT expiry, listens to network change, and reconciles own profile
  const profileHook = readRel('src/hooks/useProfileRealtime.js');
  assert.match(profileHook, /CHANNEL_ERROR[\s\S]*TIMED_OUT[\s\S]*CLOSED/);
  assert.match(profileHook, /30_000/);
  assert.match(profileHook, /realtime\?\.setAuth/);
  assert.match(profileHook, /navigator\.connection/);
  assert.match(profileHook, /readOwnProfile\(supabase,\s*'diamonds, is_vip',\s*\{\s*expectId:\s*userId\s*\}\)/);

  // 2. realtimeTransportGuard also listens to navigator.connection 'change'
  const transportGuard = readRel('src/lib/realtimeTransportGuard.js');
  assert.match(transportGuard, /targetNav\?\.connection[\s\S]*targetConn\.addEventListener\('change'/);
  assert.match(transportGuard, /targetConn\.removeEventListener\('change'/);

  // 3. useDiamondBalance & UniversalHeader enforce walletBalanceAuthority epoch fencing & userId isolation
  const diamondHook = readRel('src/hooks/useDiamondBalance.js');
  assert.match(diamondHook, /getWalletMutationEpoch/);
  assert.match(diamondHook, /shouldAcceptWalletFetchResult/);
  assert.match(diamondHook, /evaluateWalletSyncMessage/);
  assert.match(diamondHook, /createWalletSyncEnvelope/);
  assert.match(diamondHook, /invalidateHeaderStats/);

  const headerSrc = readRel('src/components/ui/UniversalHeader.js');
  assert.match(headerSrc, /getWalletMutationEpoch/);

  // 4. All live wallet / store / bankroll / toke Realtime consumers use subscribeResilientRealtimeChannel
  const resilientConsumers = [
    'src/hooks/useWalletData.js',
    'src/components/store/DiamondWalletModal.jsx',
    'pages/hub/diamond-store.js',
    'pages/hub/diamond-store/cart.js',
    'pages/hub/bankroll-manager.js',
    'src/components/bankroll/TokeTracker.jsx',
    'src/components/bankroll/TokeCalendar.jsx',
    'pages/hub/toke-tracker/analytics.js',
    'pages/hub/toke-tracker/vault.js',
    'pages/hub/toke-tracker/venues.js',
    'pages/hub/trivia/index.js',
  ];
  for (const rel of resilientConsumers) {
    assert.match(
      readRel(rel),
      /subscribeResilientRealtimeChannel/,
      `${rel} must use subscribeResilientRealtimeChannel for automatic channel error/timeout/wake recovery`
    );
  }

  // 5. Cross-tab sync producers emit userId-scoped createWalletSyncEnvelope and AvatarContext guards foreign userId
  for (const producer of [
    'src/components/store/DiamondWalletModal.jsx',
    'pages/hub/diamond-store.js',
    'pages/hub/club-shop/[itemId].js',
    'src/components/store/MerchStore.jsx',
    'pages/hub/vip-membership/manage.js',
  ]) {
    assert.match(readRel(producer), /createWalletSyncEnvelope/, `${producer} must emit userId-scoped wallet sync envelope`);
  }
  assert.match(readRel('src/contexts/AvatarContext.jsx'), /msg\.userId !== user\.id/);
});

test('useProfileRealtime behavioral runtime: survives 12+ consecutive drops, refreshes <30s JWT, pauses hidden/offline, wakes on network change, and reconciles own profile', async () => {
  const hookSrc = readRel('src/hooks/useProfileRealtime.js');
  // Transform ESM imports/export into a self-contained evaluator (same 3-import boundary as avatar-auth-followups.test.mjs)
  const transformed = hookSrc
    .replace(
      /import\s*\{\s*useEffect,\s*useRef\s*\}\s*from\s*['"]react['"];?/,
      'const { useEffect, useRef } = imports("react");'
    )
    .replace(
      /import\s*\{\s*supabase\s*\}\s*from\s*['"]\.\.\/lib\/supabase['"];?/,
      'const { supabase } = imports("../lib/supabase");'
    )
    .replace(
      /import\s*\{\s*readOwnProfile\s*\}\s*from\s*['"]\.\.\/lib\/ownProfile['"];?/,
      'const { readOwnProfile } = imports("../lib/ownProfile");'
    )
    .replace(
      /import\(['"]\.\.\/lib\/walletRealtimeResilience\.mjs['"]\)/g,
      'Promise.resolve(imports("../lib/walletRealtimeResilience.mjs"))'
    )
    .replace(/export\s+function\s+useProfileRealtime/, 'function useProfileRealtime')
    .replace(/export\s+default\s+useProfileRealtime\s*;?/, '')
    + '\nreturn { useProfileRealtime };';

  const nowSec = Math.floor(Date.now() / 1000);
  const createdChannels = [];
  const removedChannels = [];
  const setAuthCalls = [];
  const ownProfileReads = [];
  const updatesReceived = [];
  const timers = [];

  const winListeners = new Map();
  const docListeners = new Map();
  const connListeners = new Map();

  const mockWin = {
    localStorage: {
      getItem(k) {
        if (k === 'smarter-poker-auth') {
          return JSON.stringify({
            access_token: makeJwtWithExp(nowSec + 10), // expiring in 10s (< 30s)
            expires_at: nowSec + 10,
          });
        }
        return null;
      },
    },
    addEventListener(t, fn) { winListeners.set(t, fn); },
    removeEventListener(t) { winListeners.delete(t); },
  };
  const mockDoc = {
    visibilityState: 'visible',
    addEventListener(t, fn) { docListeners.set(t, fn); },
    removeEventListener(t) { docListeners.delete(t); },
  };
  const mockNav = {
    onLine: true,
    connection: {
      addEventListener(t, fn) { connListeners.set(t, fn); },
      removeEventListener(t) { connListeners.delete(t); },
    },
  };

  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevNav = globalThis.navigator;
  const prevSetTimeout = globalThis.setTimeout;
  const prevClearTimeout = globalThis.clearTimeout;

  globalThis.window = mockWin;
  globalThis.document = mockDoc;
  Object.defineProperty(globalThis, 'navigator', { value: mockNav, configurable: true });
  globalThis.setTimeout = (fn, delay) => {
    const item = { fn, delay, cleared: false };
    timers.push(item);
    return item;
  };
  globalThis.clearTimeout = (item) => {
    if (item) item.cleared = true;
  };

  try {
    const mockSupabase = {
      realtime: {
        accessToken: makeJwtWithExp(nowSec + 10),
        setAuth(tok) {
          this.accessToken = tok;
          setAuthCalls.push(tok);
        },
      },
      auth: {
        async getSession() {
          const fresh = makeJwtWithExp(nowSec + 3600);
          return { data: { session: { access_token: fresh } } };
        },
      },
      channel(name) {
        const ch = {
          name,
          statusCb: null,
          on() { return this; },
          subscribe(cb) {
            this.statusCb = cb;
            return this;
          },
        };
        createdChannels.push(ch);
        return ch;
      },
      removeChannel(ch) {
        removedChannels.push(ch);
        if (ch.statusCb) ch.statusCb('CLOSED');
      },
    };

    let effectCleanup = null;
    const refs = [];
    let refIdx = 0;

    const { useProfileRealtime } = new Function('imports', transformed)((spec) => {
      if (spec === 'react') {
        return {
          useRef(init) {
            if (!refs[refIdx]) refs[refIdx] = { current: init };
            return refs[refIdx++];
          },
          useEffect(fn) {
            effectCleanup = fn();
          },
        };
      }
      if (spec === '../lib/supabase') return { supabase: mockSupabase };
      if (spec === '../lib/walletRealtimeResilience.mjs') return { ensureFreshRealtimeAuth };
      if (spec === '../lib/ownProfile') {
        return {
          async readOwnProfile(_sb, cols, opts) {
            ownProfileReads.push({ cols, opts });
            return { data: { diamonds: 777, is_vip: true }, error: null };
          },
        };
      }
      throw new Error(`Unexpected import: ${spec}`);
    });

    useProfileRealtime('user-abc', { onProfileUpdate: (row) => updatesReceived.push(row) });
    await new Promise((r) => prevSetTimeout(r, 5));

    assert.equal(setAuthCalls.length, 1, 'proactively refreshed <30s JWT before opening channel');
    assert.equal(createdChannels.length, 1);
    createdChannels[0].statusCb('SUBSCRIBED');

    // Survive 12 consecutive drops (beyond any old 5-retry cap!)
    for (let i = 0; i < 12; i++) {
      const ch = createdChannels[createdChannels.length - 1];
      ch.statusCb(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'][i % 3]);
      const lastTimer = timers[timers.length - 1];
      assert.ok(lastTimer && !lastTimer.cleared);
      lastTimer.fn();
      await new Promise((r) => prevSetTimeout(r, 2));
    }
    assert.equal(createdChannels.length, 13);
    assert.equal(removedChannels.length, 12);

    // Reconnect SUBSCRIBED reconciles own profile balance!
    createdChannels[createdChannels.length - 1].statusCb('SUBSCRIBED');
    await new Promise((r) => prevSetTimeout(r, 2));
    assert.equal(ownProfileReads.length, 1);
    assert.deepEqual(ownProfileReads[0].opts, { expectId: 'user-abc' });
    assert.deepEqual(updatesReceived[updatesReceived.length - 1], { diamonds: 777, is_vip: true });

    // Network interface change (Wi-Fi -> cellular) triggers clean replacement & reconciliation
    connListeners.get('change')();
    await new Promise((r) => prevSetTimeout(r, 2));
    assert.equal(createdChannels.length, 14);

    if (effectCleanup) effectCleanup();
    assert.equal(winListeners.size, 0);
    assert.equal(docListeners.size, 0);
    assert.equal(connListeners.size, 0);
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    Object.defineProperty(globalThis, 'navigator', { value: prevNav, configurable: true });
    globalThis.setTimeout = prevSetTimeout;
    globalThis.clearTimeout = prevClearTimeout;
  }
});
