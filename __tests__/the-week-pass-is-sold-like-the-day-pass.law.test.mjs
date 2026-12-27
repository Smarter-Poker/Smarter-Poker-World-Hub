/**
 * THE WEEK PASS IS SOLD LIKE THE DAY PASS (2026-12-24)
 *
 * All-Access is sold for 24 hours and for 7 days. The database holds both
 * (fn_premium_pass_catalog) and writes both under 'daily_unlock_all', so every
 * gate opens with no new rule. What could go wrong is on our side: a week shown
 * before the database sells it, a length or price typed into a screen, a week
 * called "24 Hours" after it was bought, a retry that buys twice, or a drift
 * check that calls a 7-day pass wrong because every pass used to be 24 hours.
 *
 * Run: node --test __tests__/the-week-pass-is-sold-like-the-day-pass.law.test.mjs
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { REWARDS } from '../src/config/diamondRewards.js';
import { PRINTED_PASSES, allAccessSentence, passLength, passLengthName } from '../src/content/product/passes.mjs';
import { vipWallAllAccess } from '../src/data/vipWall.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const USER = '22222222-2222-4222-8222-222222222222';

const DAY = { feature: { cost: 25, durationHours: 24 }, allAccess: { cost: 150, durationHours: 24 }, allAccessWeek: null };
// Not the real price or length on purpose: the screen may only repeat what it is sent.
const WITH_WEEK = { ...DAY, allAccessWeek: { cost: 613, durationHours: 144 } };

/** The real popup and the real client, bundled with only the app shell stubbed. */
const STUBS = {
  'hooks/useVIP': 'export default () => ({ isVip: false });',
  'hooks/useServerFeatureAccess': 'export const GATE_STATUS = {}; export default () => ({});',
  'stores/toastStore': 'export default { success: (m) => globalThis.__toasts.push(m) };',
  'vip/VipKit': `import React from 'react';
    const box = ({ children }) => React.createElement('div', null, children);
    export const VipDialog = box, VipCta = box, VipIntroPrice = () => null, VipWallRows = () => null;
    export const VipMonthlyCta = () => React.createElement('button', { 'data-main': '' }, 'VIP');
    export const VipGhost = ({ children, sub, onClick, disabled }) => React.createElement('button', { onClick, disabled }, children, React.createElement('small', null, sub));
    export const vipKitStyles = { dialogPair: 'pair' };`,
  'engine/EventBus': 'export const EventType = {}; export const eventBus = { on: () => () => {} }; export const busEmit = { diamondsSpent: (...a) => globalThis.__spent.push(a) };',
  './vipCache': 'export const writeVipProof = () => {};',
  '../supabase': 'export const supabase = {};',
};

let React; let create; let act; let popup; let mounted;
describe('the popup a player buys the week in', () => {
  before(async () => {
    const require = createRequire(import.meta.url);
    Object.assign(globalThis, { window: { dispatchEvent() {} }, IS_REACT_ACT_ENVIRONMENT: true, __toasts: [], __spent: [] });
    const out = await build({
      stdin: { resolveDir: root, loader: 'js', contents: "export { default as Popup, ActivePassCountdown } from './src/components/gates/FeatureGatePopup.jsx';" },
      bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'],
      plugins: [{ name: 'stubs', setup(b) {
        b.onResolve({ filter: /.*/ }, (args) => {
          const key = Object.keys(STUBS).find((k) => args.path.endsWith(k));
          if (key && args.kind !== 'entry-point') return { path: key, namespace: 'stub' };
          if (args.path.startsWith('@smarter-poker/commander-shared/')) {
            return { path: join(root, 'vendor/commander-shared/src', `${args.path.slice('@smarter-poker/commander-shared/'.length)}.js`) };
          }
          return undefined;
        });
        b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ contents: STUBS[args.path], loader: 'js', resolveDir: root }));
      } }],
    });
    const module = { exports: {} };
    new Function('module', 'exports', 'require', out.outputFiles[0].text)(module, module.exports, require);
    popup = module.exports;
    React = require('react');
    ({ act, create } = require('react-test-renderer'));
  });
  after(async () => {
    await act(async () => mounted?.unmount());
    delete globalThis.window;
  });

  async function show(element) {
    if (mounted) await act(async () => mounted.unmount());
    await act(async () => { mounted = create(element); });
  }
  const textOf = (node) => (typeof node === 'string' ? node : (node?.children || []).map(textOf).join(''));
  const page = () => [mounted.toJSON()].flat().map(textOf).join('');
  const found = () => mounted.root.findAll((node) => node.type === 'button');
  const buttons = () => found().map(textOf);
  const press = (text) => act(async () => { await found().find((node) => textOf(node).includes(text)).props.onClick(); });

  /** The gate says no with these passes; a purchase gets the next answer in the list. */
  function serve(passes, answers = []) {
    const bought = [];
    globalThis.fetch = async (url, init) => {
      if (init?.method === 'POST') { bought.push(JSON.parse(init.body)); return answers.shift()(); }
      return { ok: true, status: 200, json: async () => ({ status: 'denied', hasAccess: false, diamonds: 900, passes }) };
    };
    return bought;
  }
  const open = (passes) => show(React.createElement(popup.Popup, { userId: USER, featureKey: 'bankroll_pro', passes, onClose() {}, onAccessGranted() {} }));
  const answer = (status, body) => () => ({ status, ok: status < 300, json: async () => body });

  test('without a week in the server\'s catalog the popup is what it was', async () => {
    serve(DAY);
    await open(DAY);
    assert.deepEqual(buttons(), ['VIP', '25 DiamondsThis Feature, 24 Hours', '150 DiamondsEvery Hub Feature, 24 Hours']);
  });

  test('with one, the week is offered last, at the server\'s price and length', async () => {
    serve(WITH_WEEK);
    await open(WITH_WEEK);
    assert.deepEqual(buttons(), [
      'VIP', '25 DiamondsThis Feature, 24 Hours', '150 DiamondsEvery Hub Feature, 24 Hours', '613 DiamondsAll Access, 6 Days',
    ]);
  });

  test('a lost reply is retried as the same purchase, and the success text states the real length', async () => {
    const bought = serve(WITH_WEEK, [
      () => { throw new Error('reply lost'); },
      answer(200, { success: true, featureKey: 'weekly_unlock_all', cost: 613, durationHours: 168, expiresAt: '2027-01-01T00:00:00Z', balance: 287 }),
    ]);
    await open(WITH_WEEK);
    await press('All Access');
    assert.match(page(), /You Will Not Be Charged Twice/);
    await press('All Access');
    assert.equal(bought.length, 2);
    assert.deepEqual(Object.keys(bought[0]).sort(), ['featureKey', 'requestId']);
    assert.deepEqual(bought[0], bought[1], 'the retry names the same request');
    assert.equal(bought[0].featureKey, 'weekly_unlock_all');
    assert.match(page(), /Your 7-Day Pass Is Active\./);
    assert.deepEqual(globalThis.__spent, [[613, 'weekly_unlock_all 7-Day Pass']]);
    await act(async () => new Promise((done) => setTimeout(done, 1300)));
    assert.match(globalThis.__toasts.at(-1), /Unlocked For 7 Days/);
  });

  test('the day pass still says 24 hours', async () => {
    const bought = serve(WITH_WEEK, [answer(200, { success: true, cost: 150, durationHours: 24, balance: 0 })]);
    await open(WITH_WEEK);
    await press('Every Hub Feature');
    assert.equal(bought[0].featureKey, 'daily_unlock_all');
    assert.match(page(), /Your 24-Hour Pass Is Active\./);
  });

  test('the countdown of a week reads in days and hours, and the last day to the second', async () => {
    const at = (hours) => new Date(Date.now() + hours * 3_600_000 + 30_000).toISOString();
    await show(React.createElement(popup.ActivePassCountdown, { expiresAt: at(167) }));
    assert.match(page(), /ACTIVE: 6d 23h 00m$/);
    await show(React.createElement(popup.ActivePassCountdown, { expiresAt: at(23) }));
    assert.match(page(), /ACTIVE: 23h 00m \d\ds$/);
  });
});

test('no screen types the week\'s price or length', () => {
  for (const path of ['src/components/gates/FeatureGatePopup.jsx', 'src/components/vip/VipWall.jsx', 'pages/features/index.js']) {
    const code = read(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\b(?:600 Diamonds|168)\b|\b7[- ]Days?\b/i, path);
  }
});

test('the wall lists the passes the server priced and no other', () => {
  assert.deepEqual(vipWallAllAccess({ daily_unlock_all: 150, weekly_unlock_all: 613 }).map((p) => [p.label, p.price]),
    [['All Access, 24 Hours', '150 Diamonds'], ['All Access, 7 Days', '613 Diamonds']]);
  assert.deepEqual(vipWallAllAccess({ daily_unlock_all: 150, weekly_unlock_all: null }).map((p) => p.id), ['daily_unlock_all']);
  assert.deepEqual(vipWallAllAccess(null), []);
  assert.match(read('src/components/vip/VipWall.jsx'), /WITHOUT_THE_CARD\.has\(view\.state\) && <VipWallPasses prices=\{answers\.wall\?\.prices\} \/>/);
});

test('lengths are worded in one place', () => {
  assert.deepEqual([24, 36, 168].map(passLength), ['24 Hours', '36 Hours', '7 Days']);
  assert.deepEqual([24, 168].map(passLengthName), ['24-Hour', '7-Day']);
  const week = PRINTED_PASSES.weekly_unlock_all;
  assert.ok(allAccessSentence().endsWith(`7 Days For ${week.diamonds} Diamonds`));
  assert.match(read('pages/features/index.js'), /\$\{allAccessSentence\(\)\}/);
});

/** The required check itself, run against a catalog. */
async function drift(change, reprice = (rows) => rows) {
  const rewards = Object.entries(REWARDS).map(([action_key, cfg]) => ({
    action_key, active: true, category: cfg.category, diamonds: cfg.diamonds ?? 0, max_per_day: cfg.maxPerDay ?? null,
    counts_toward_daily_cap: cfg.countsTowardDailyCap === true, lifetime: cfg.lifetime === true,
  }));
  const passes = Object.entries(PRINTED_PASSES).map(([feature_key, p]) => ({ feature_key, diamond_cost: p.diamonds, duration_hours: p.hours }));
  // What production's four rows hold: the member's price beside the one without VIP.
  const uses = [
    { feature: 'rabbit_hunt', diamond_cost: 5, diamond_cost_without_vip: 10, monthly_free_without_vip: null },
    { feature: 'time_bank_seconds', diamond_cost: 5, diamond_cost_without_vip: 15, monthly_free_without_vip: null },
    { feature: 'throwable', diamond_cost: 1, diamond_cost_without_vip: 2, monthly_free_without_vip: 10 },
    { feature: 'all_in_squeeze', diamond_cost: 0, diamond_cost_without_vip: 10, monthly_free_without_vip: null },
  ];
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(req.url.includes('fn_premium_pass_catalog') ? change(passes) : req.url.includes('/feature_pricing') ? reprice(uses) : rewards));
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  try {
    return await new Promise((done) => {
      const child = spawn(process.execPath, [join(root, 'scripts/check-reward-catalog-drift.mjs')], {
        env: { PATH: process.env.PATH, NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${server.address().port}`, SUPABASE_SERVICE_ROLE_KEY: 'unit-test' },
      });
      let output = '';
      for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { output += chunk; });
      child.on('close', (code) => done({ code, output }));
    });
  } finally { server.close(); }
}

test('the drift check compares each pass with its own length', async () => {
  const ok = await drift((passes) => passes);
  assert.equal(ok.code, 0, ok.output);
  const short = await drift((passes) => passes.map((p) => (p.feature_key === 'weekly_unlock_all' ? { ...p, duration_hours: 24 } : p)));
  assert.equal(short.code, 1);
  assert.match(short.output, /pass weekly_unlock_all: .* for 168 hours/);
  // Printed before it is sold: this pull request cannot merge before the migration is installed.
  const missing = await drift((passes) => passes.filter((p) => p.feature_key !== 'weekly_unlock_all'));
  assert.equal(missing.code, 1);
  assert.match(missing.output, /pass weekly_unlock_all: sold=null/);
});

test('the drift check compares the wall with what a player without VIP is charged', async () => {
  const moved = await drift((passes) => passes, (rows) => rows.map((row) => (row.feature === 'rabbit_hunt' ? { ...row, diamond_cost_without_vip: 12 } : row)));
  assert.equal(moved.code, 1);
  assert.match(moved.output, /one use of rabbit_hunt without VIP: charged=12 printed=10/);
  const free = await drift((passes) => passes, (rows) => rows.map((row) => ({ ...row, monthly_free_without_vip: 30 })));
  assert.match(free.output, /throwable_free without VIP: charged=30 printed=10/);
});
