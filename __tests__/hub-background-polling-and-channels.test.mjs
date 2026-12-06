/**
 * PERMANENT REGRESSION GUARD: WORLD HUB BACKGROUND POLLING, REALTIME THROTTLING & CHANNEL HYGIENE
 * (2026-12-06 Supabase Cost & Hub Hardening Programme)
 *
 * 1. LiveClubsFeedStrip, social-pages/index.js, ClubPagesView, social-pages/[pageId].js,
 *    PublicGameBoard, ClubPageDashboard, pages/club/[id].js, BBJTicker, and GameGuard
 *    skip setInterval ticks & Realtime refetches while document.visibilityState === 'hidden'
 *    and catch up on visibilitychange -> visible; nationwide Commander listeners throttle
 *    Realtime refetches to a 15,000ms floor.
 * 2. ActivePokerSeatLink reads once on mount (SUBSCRIBED + 3,000ms fallback), clears actor
 *    only on SIGNED_OUT, and wakes only on actual hidden -> visible transitions via createRefreshGate.
 * 3. pages/hub/social-media/index.js owns & removes _typingSendChannel without leaking
 *    channels and never opens a duplicate unfiltered social_messages Postgres WAL subscription.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import * as seatsModule from '../src/components/ui/activePokerSeats.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const require = createRequire(import.meta.url);
const React = require('react');
const renderer = require('react-test-renderer');
const esbuild = require('esbuild');

test('all live-club, floor, BBJTicker, and GameGuard pollers enforce hidden-tab guards and visibilitychange catch-up', () => {
  const hiddenGuardedFiles = [
    'src/components/social/LiveClubsFeedStrip.jsx',
    'pages/hub/social-pages/index.js',
    'src/components/social/ClubPagesView.jsx',
    'pages/hub/social-pages/[pageId].js',
    'src/components/social/PublicGameBoard.jsx',
    'src/components/social/ClubPageDashboard.jsx',
    'pages/club/[id].js',
    'src/components/poker/BBJTicker.jsx',
    'src/lib/GameGuard.tsx',
  ];

  for (const rel of hiddenGuardedFiles) {
    const src = read(rel);
    assert.match(
      src,
      /document\.visibilityState === 'hidden'/,
      `${rel} must guard intervals/realtime callbacks on document.visibilityState === 'hidden'`
    );
    assert.match(
      src,
      /addEventListener\(['"]visibilitychange['"]/,
      `${rel} must attach a visibilitychange listener for catch-up when returning to the tab`
    );
  }

  for (const rel of [
    'src/components/social/LiveClubsFeedStrip.jsx',
    'pages/hub/social-pages/index.js',
    'src/components/social/ClubPagesView.jsx',
  ]) {
    const src = read(rel);
    assert.match(
      src,
      /15000/,
      `${rel} must enforce a 15000ms Realtime refetch throttle floor`
    );
  }
});

test('LiveClubsFeedStrip behaviorally skips hidden-tab polls/events, catches up once on visible, and throttles Realtime churn to 15s', async (t) => {
  const code = esbuild.transformSync(read('src/components/social/LiveClubsFeedStrip.jsx'), {
    loader: 'jsx',
    format: 'cjs',
  }).code;

  let fetches = 0;
  let now = 100_000;
  let pollFn = null;
  const timers = [];
  const channelCallbacks = [];
  const docListeners = new Map();
  const doc = {
    visibilityState: 'visible',
    addEventListener: (k, fn) => docListeners.set(k, fn),
    removeEventListener: (k) => docListeners.delete(k),
  };
  const supabase = {
    channel: () => {
      const ch = {
        on(_type, _filter, cb) { channelCallbacks.push(cb); return ch; },
        subscribe() { return ch; },
      };
      return ch;
    },
    removeChannel() {},
  };
  const mod = { exports: {} };
  const customRequire = (spec) => {
    if (spec === 'react') return React;
    if (spec === 'next/link') return { default: (props) => React.createElement('a', props, props.children) };
    if (spec === 'lucide-react') return new Proxy({}, { get: () => () => null });
    if (spec.endsWith('/supabase')) return { supabase };
    if (spec === './ClubWaitlistModal' || spec === './LivePromoTickerBar') return { default: () => null };
    return require(spec);
  };
  vm.runInNewContext(code, {
    require: customRequire, module: mod, exports: mod.exports,
    document: doc,
    Date: { now: () => now },
    fetch: async () => {
      fetches++;
      return { ok: true, json: async () => ({ success: true, clubs: [] }) };
    },
    setInterval: (fn) => { pollFn = fn; return 1; },
    clearInterval: () => {},
    setTimeout: (fn, delay) => { const item = { fn, delay, cleared: false }; timers.push(item); return item; },
    clearTimeout: (item) => { if (item) item.cleared = true; },
    Promise, Number, Math, Array, Object,
  });

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(mod.exports.default));
    await new Promise(r => setImmediate(r));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  assert.equal(fetches, 1, 'initial mount fetches once');

  // Burst of 10 Commander Realtime events 1s after mount schedules a single timer >= 14000ms
  now += 1000;
  for (let i = 0; i < 10; i++) channelCallbacks[0]();
  const activeTimers = timers.filter(x => !x.cleared);
  assert.equal(activeTimers.length, 1, '10 rapid events schedule only one throttled timer');
  assert.ok(activeTimers[0].delay >= 14000, `expected >= 14000ms throttle delay, got ${activeTimers[0].delay}`);
  assert.equal(fetches, 1, 'no immediate refetch during 15s throttle window');

  // Hide the tab: interval ticks and Realtime events spend 0 fetches
  doc.visibilityState = 'hidden';
  pollFn();
  pollFn();
  channelCallbacks[0]();
  assert.equal(fetches, 1, 'hidden tab makes 0 network fetches');

  // Return to visible: catches up with exactly 1 fetch
  doc.visibilityState = 'visible';
  now += 20000;
  await renderer.act(async () => {
    docListeners.get('visibilitychange')();
    await new Promise(r => setImmediate(r));
  });
  assert.equal(fetches, 2, 'returning to visible runs a single catch-up fetch');
});

test('ActivePokerSeatLink reads once on mount (with 3s fallback), clears actor only on SIGNED_OUT, and wakes only from hidden', async (t) => {
  const code = esbuild.transformSync(read('src/components/ui/ActivePokerSeatLink.jsx'), {
    loader: 'jsx',
    format: 'cjs',
  }).code;

  async function mountSeatLink({ autoSubscribe = true } = {}) {
    let reads = 0;
    let authCb = null;
    let subscribeCb = null;
    const timers = [];
    const winListeners = new Map();
    const docListeners = new Map();
    const doc = {
      visibilityState: 'visible',
      addEventListener: (k, fn) => docListeners.set(k, fn),
      removeEventListener: (k) => docListeners.delete(k),
    };
    const win = {
      location: { assign() {} },
      addEventListener: (k, fn) => winListeners.set(k, fn),
      removeEventListener: (k) => winListeners.delete(k),
    };
    const client = {
      from() {
        reads++;
        const q = {
          select: () => q,
          eq: () => q,
          is: () => Promise.resolve({
            data: [{ id: 'occ', table_id: 'tbl1', left_at: null, tables: { name: 'NLH 1/2', lifecycle: 'running' } }],
            error: null,
          }),
        };
        return q;
      },
      rpc: () => Promise.resolve({ data: [], error: null }),
      auth: {
        onAuthStateChange(cb) {
          authCb = cb;
          return { data: { subscription: { unsubscribe() {} } } };
        },
      },
      channel() {
        const ch = {
          on() { return ch; },
          subscribe(cb) {
            subscribeCb = cb;
            if (autoSubscribe && cb) cb('SUBSCRIBED');
            return ch;
          },
        };
        return ch;
      },
      async removeChannel() {},
    };
    const mod = { exports: {} };
    vm.runInNewContext(code, {
      require: (name) =>
        name === 'react' ? React
        : name.endsWith('/supabase') ? { supabase: client }
        : name.endsWith('/authUtils') ? { getAuthUser: () => Promise.resolve({ id: 'viewer-1' }) }
        : name.endsWith('activePokerSeats.mjs') ? seatsModule
        : name.endsWith('.css') ? { default: { dock: 'dock' } }
        : require(name),
      module: mod, exports: mod.exports,
      window: win, document: doc, console: { error() {} },
      setTimeout: (fn, delay) => { const item = { fn, delay, cleared: false }; timers.push(item); return item; },
      clearTimeout: (item) => { if (item) item.cleared = true; },
      Date, Promise, Boolean,
    });
    let tree;
    await renderer.act(async () => {
      tree = renderer.create(React.createElement(mod.exports.default));
      await new Promise(r => setImmediate(r));
    });
    t.after(() => renderer.act(() => tree.unmount()));
    return {
      get tree() { return tree; },
      get reads() { return reads; },
      timers, doc, winListeners, docListeners,
      emitAuth: (ev, session) => authCb(ev, session),
      emitStatus: (st) => subscribeCb?.(st),
    };
  }

  // 1. Subscribed mount reads ONCE (not twice!) and clears the 3s fallback timer
  const live = await mountSeatLink({ autoSubscribe: true });
  assert.equal(live.reads, 1, 'mount + SUBSCRIBED must read exactly once');
  assert.ok(live.timers.every(x => x.cleared), '3000ms fallback timer is cancelled when SUBSCRIBED fires');
  assert.match(JSON.stringify(live.tree.toJSON()), /Sit Down: NLH 1\/2/);

  // 2. INITIAL_SESSION / TOKEN_REFRESHED with null session must NOT clear actor
  await renderer.act(async () => {
    live.emitAuth('INITIAL_SESSION', null);
    live.emitAuth('TOKEN_REFRESHED', null);
  });
  assert.match(JSON.stringify(live.tree.toJSON()), /Sit Down: NLH 1\/2/, 'non-SIGNED_OUT null session must preserve active seat banner');

  // 3. Window focus while visible triggers 0 reads; hidden -> visible wakes once
  await renderer.act(async () => {
    live.winListeners.get('focus')();
    await new Promise(r => setImmediate(r));
  });
  assert.equal(live.reads, 1, 'Alt-Tab focus while visible must make 0 reads');

  live.doc.visibilityState = 'hidden';
  live.docListeners.get('visibilitychange')();
  live.doc.visibilityState = 'visible';
  await renderer.act(async () => {
    live.docListeners.get('visibilitychange')();
    await new Promise(r => setImmediate(r));
  });
  assert.equal(live.reads, 2, 'hidden -> visible wakes once via createRefreshGate');

  // 4. Explicit SIGNED_OUT clears actor
  await renderer.act(async () => {
    live.emitAuth('SIGNED_OUT', null);
  });
  assert.equal(live.tree.toJSON(), null, 'SIGNED_OUT clears actor and unmounts banner');

  // 5. Fallback timer fires if SUBSCRIBED never arrives
  const stalled = await mountSeatLink({ autoSubscribe: false });
  assert.equal(stalled.reads, 0, 'waits up to 3000ms for SUBSCRIBED before reading');
  assert.equal(stalled.timers.length, 1);
  assert.equal(stalled.timers[0].delay, 3000);
  await renderer.act(async () => {
    stalled.timers[0].fn();
    await new Promise(r => setImmediate(r));
  });
  assert.equal(stalled.reads, 1, '3000ms fallback reads once when socket never subscribes');
});

test('pages/hub/social-media/index.js has zero duplicate social_messages subscription and cleans up _typingSendChannel', () => {
  const src = read('pages/hub/social-media/index.js');
  assert.doesNotMatch(
    src,
    /table:\s*['"]social_messages['"]/,
    'social-media/index.js must not open a duplicate unfiltered social_messages Realtime subscription'
  );
  assert.match(
    src,
    /window\.addEventListener\(MESSENGER_ACTIVITY_EVENT,\s*onMessengerActivity\)/,
    'social-media/index.js bridges MESSENGER_ACTIVITY_EVENT onto EventType.MESSAGE_RECEIVED'
  );
  assert.match(
    src,
    /_typingSendChannel = typingChannel;/,
    'mounted typingChannel is bound to _typingSendChannel so getTypingChannel() reuses it'
  );
  assert.match(
    src,
    /if \(_typingSendChannel && _typingSendChannel !== typingChannel\) \{\s*supabase\.removeChannel\(_typingSendChannel\);\s*_typingSendChannel = null;\s*\}\s*if \(_typingSendChannel === typingChannel\) \{\s*_typingSendChannel = null;\s*\}\s*supabase\.removeChannel\(typingChannel\);/,
    'unmount removes both typingChannel and any separate _typingSendChannel instance'
  );
});
