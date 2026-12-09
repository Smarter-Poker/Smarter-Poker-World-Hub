import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as presentation from '../src/lib/rewards/integrityPresentation.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data });
const snapshot = (overrides = {}) => ({
  generatedAt: new Date().toISOString(), period: '2026-12', timezone: 'America/Chicago',
  outstanding: { diamonds: 120, usd: 1.2, users: 4, truncated: false },
  flow: { issued24h: 8, issued30d: 20, redeemed30d: 2, credits30d: 1024, debits30d: 1002, netFlow30d: 22,
    purchased30d: 12, rewardIssued30d: 8, refundCredits30d: 4, transferCredits30d: 1000 },
  recirculation: { transfers: 1000, recirculated: 0, clawbacks: 0, unclassified: 0, byType: [] },
  integrity: { status: 'attention', checkedAt: new Date().toISOString(), coverage: ['Isolated Receipt Fixture'],
    outstandingEarned: { cases: 3, diamonds: 12, reviewCases: 0, totalComplete: true },
    checks: [{ key: 'missing', label: 'Missing Mission Receipts', status: 'attention', count: 3, diamonds: 12, reason: 'Three Persisted Entitlements Have No Receipt.' }] },
  budgets: { mode: 'forecast', period: '2026-12', engines: [{ engine: 'Training', budgetDiamonds: 100, spentDiamonds: 120, remainingDiamonds: -20, planStatus: 'above_plan' }] },
  topEarners: [{ userId: 'isolated-account', username: 'Fixture Player', periodDiamonds: 8, cappedDiamonds: 4, monthlyCap: 100, capStatus: 'within' }],
  notes: [], ...overrides,
});

function compile(name, imports) {
  const output = ts.transpileModule(read(name), {
    fileName: name,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', output)((name) => {
    if (name === 'react' || name === 'react/jsx-runtime') return require(name);
    return imports(name);
  }, module, module.exports);
  return module.exports;
}

function hookHarness(fetcher) {
  const auth = { id: 'account-a', initializing: false };
  const calls = [];
  const { default: useRewardIntegrity } = compile('src/hooks/useRewardIntegrity.js', (name) => {
    if (name.endsWith('/AvatarContext')) return { useAvatar: () => ({ user: auth.id ? { id: auth.id } : null, initializing: auth.initializing }) };
    if (name.endsWith('/authUtils')) return {
      getAuthUser: () => auth.id ? { id: auth.id } : null,
      authedFetch: (...args) => { calls.push(args); return fetcher(...args); },
    };
    throw new Error(`Unexpected Hook Import: ${name}`);
  });
  let value;
  function Harness() { value = useRewardIntegrity(); return React.createElement('div', null, value.data?.outstanding?.diamonds ?? value.status); }
  return { auth, calls, Harness, value: () => value };
}

function pageHarness(initial) {
  let state = initial;
  const { default: Page } = compile('pages/hub/admin/diamond-liability.js', (name) => {
    if (name === 'next/head') return ({ children }) => React.createElement(React.Fragment, null, children);
    if (name === 'next/link') return ({ children, ...props }) => React.createElement('a', props, children);
    if (name.endsWith('/OperatorGlyph')) return () => React.createElement('svg', { 'aria-hidden': true });
    if (name.endsWith('/useRewardIntegrity')) return () => state;
    if (name.endsWith('/integrityPresentation.mjs')) return presentation;
    if (name.endsWith('.module.css')) return new Proxy({}, { get: (_, key) => key === '__esModule' ? false : String(key) });
    throw new Error(`Unexpected Page Import: ${name}`);
  });
  return { Page, set: (next) => { state = next; } };
}

test('financial display keeps unknown distinct from verified zero and formats Central time', () => {
  for (const input of [null, undefined, '', ' ', '0x10', false, NaN, Infinity, {}, []]) {
    assert.equal(presentation.financialNumber(input), 'Unknown');
    assert.equal(presentation.financialUsd(input), 'Unknown');
  }
  assert.equal(presentation.financialNumber(0), '0');
  assert.equal(presentation.financialNumber('12'), '12');
  assert.match(presentation.centralTime('2026-12-08T01:08:44Z'), /Dec 7, 2026.*7:08:44 PM CST/);
  assert.match(presentation.centralTime('2026-07-08T01:08:44Z'), /Jul 7, 2026.*8:08:44 PM CDT/);
  assert.equal(presentation.centralTime(null), 'Time Unavailable');
});

test('only complete current checks can produce a scoped verified verdict', () => {
  const complete = { status: 'verified', coverage: ['Mission Receipts'], checks: [{ status: 'pass', count: 0 }] };
  assert.equal(presentation.integrityVerdict(complete).state, 'verified');
  assert.equal(presentation.integrityVerdict(complete, true).state, 'unknown');
  assert.equal(presentation.integrityVerdict({ ...complete, coverage: [] }).state, 'unknown');
  assert.equal(presentation.integrityVerdict({ ...complete, checks: [] }).state, 'unknown');
  for (const count of [null, -1, 0.5]) assert.equal(presentation.integrityVerdict({ ...complete, checks: [{ status: 'pass', count }] }).state, 'unknown');
  assert.equal(presentation.integrityVerdict({ ...complete, checks: [{ status: 'attention', count: 1 }] }).state, 'attention');
});

test('actual read hook is GET-only, private and bounded without automatic polling', async () => {
  const h = hookHarness(async () => response(snapshot()));
  let tree;
  try {
    await act(async () => { tree = create(React.createElement(h.Harness)); });
    assert.equal(h.value().status, 'ready');
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0][0], '/api/admin/diamond-liability');
    assert.equal(h.calls[0][1].method, 'GET');
    assert.equal(h.calls[0][1].cache, 'no-store');
    assert.ok(h.calls[0][1].signal instanceof AbortSignal);
    await act(async () => { tree.update(React.createElement(h.Harness)); });
    assert.equal(h.calls.length, 1, 'rerender never creates a polling request');
  } finally { await act(async () => tree?.unmount()); }
});

test('deferred response and decoded body cannot cross an account switch', async () => {
  const bodyA = deferred();
  const responseB = deferred();
  let request = 0;
  const h = hookHarness(() => ++request === 1 ? Promise.resolve({ status: 200, ok: true, json: () => bodyA.promise }) : responseB.promise);
  let tree;
  try {
    await act(async () => { tree = create(React.createElement(h.Harness)); });
    h.auth.id = 'account-b';
    await act(async () => { tree.update(React.createElement(h.Harness)); });
    assert.equal(h.value().data, null);
    assert.equal(h.calls[0][1].signal.aborted, true);
    await act(async () => { bodyA.resolve(snapshot({ outstanding: { diamonds: 777 } })); });
    assert.equal(h.value().data, null);
    await act(async () => { responseB.resolve(response(snapshot({ outstanding: { diamonds: 25 } }))); });
    assert.equal(h.value().data.outstanding.diamonds, 25);
    h.auth.id = null;
    await act(async () => { tree.update(React.createElement(h.Harness)); });
    assert.equal(h.value().data, null);
    assert.equal(h.value().status, 'signed-out');
  } finally { bodyA.resolve(snapshot()); responseB.resolve(response(snapshot())); await act(async () => tree?.unmount()); }
});

test('newest explicit read wins even when an older transport ignores abort', async () => {
  const first = deferred();
  const second = deferred();
  let request = 0;
  const h = hookHarness(() => ++request === 1 ? first.promise : second.promise);
  let tree;
  try {
    await act(async () => { tree = create(React.createElement(h.Harness)); });
    let refresh;
    await act(async () => { refresh = h.value().load(); });
    await act(async () => { second.resolve(response(snapshot({ outstanding: { diamonds: 44 } }))); await refresh; });
    await act(async () => { first.resolve(response(snapshot({ outstanding: { diamonds: 99 } }))); });
    assert.equal(h.value().data.outstanding.diamonds, 44);
  } finally { first.resolve(response(snapshot())); second.resolve(response(snapshot())); await act(async () => tree?.unmount()); }
});

test('failed refresh preserves dated evidence as stale but authorization loss clears it', async () => {
  let code = 200;
  const h = hookHarness(async () => response(snapshot(), code));
  let tree;
  try {
    await act(async () => { tree = create(React.createElement(h.Harness)); });
    code = 503;
    await act(async () => { await h.value().load(); });
    assert.equal(h.value().status, 'error');
    assert.equal(h.value().stale, true);
    assert.equal(h.value().data.outstanding.diamonds, 120);
    code = 403;
    await act(async () => { await h.value().load(); });
    assert.equal(h.value().status, 'denied');
    assert.equal(h.value().data, null);
  } finally { await act(async () => tree?.unmount()); }
});

test('undated server response is unavailable instead of successful empty data', async () => {
  const h = hookHarness(async () => response({}));
  let tree;
  try {
    await act(async () => { tree = create(React.createElement(h.Harness)); });
    assert.equal(h.value().status, 'error');
    assert.equal(h.value().data, null);
    assert.match(h.value().error, /Dated Snapshot/);
  } finally { await act(async () => tree?.unmount()); }
});

test('the real read deadline stops a stalled auth or transport from loading forever', async (t) => {
  const original = globalThis.setTimeout;
  let timeout;
  t.mock.method(globalThis, 'setTimeout', (callback, milliseconds, ...args) => {
    if (milliseconds === 20000) { timeout = callback; return undefined; }
    return original(callback, milliseconds, ...args);
  });
  const pending = deferred();
  const h = hookHarness(() => pending.promise);
  let tree;
  try {
    await act(async () => { tree = create(React.createElement(h.Harness)); });
    assert.equal(h.value().status, 'loading');
    await act(async () => { timeout(); });
    assert.equal(h.value().status, 'error');
    assert.match(h.value().error, /Timed Out/);
    assert.equal(h.calls[0][1].signal.aborted, true);
    await act(async () => { pending.resolve(response(snapshot())); });
    assert.equal(h.value().data, null, 'a late response after the deadline cannot replace the refusal');
  } finally { pending.resolve(response(snapshot())); await act(async () => tree?.unmount()); }
});

test('rendered owner page distinguishes missing receipts, forecast overspend and settled issuance', async () => {
  let refreshes = 0;
  const h = pageHarness({ data: snapshot(), status: 'ready', error: '', stale: false, load: () => { refreshes++; } });
  let tree;
  try {
    await act(async () => { tree = create(React.createElement(h.Page)); });
    const text = JSON.stringify(tree.toJSON());
    assert.match(text, /Confirmed Unpaid Historical Cases/);
    assert.match(text, /Confirmed Unpaid Subtotal/);
    assert.match(text, /Historical Cases Requiring Receipt Review/);
    assert.match(text, /Above Forecast/);
    assert.match(text, /A Forecast Does Not Withhold Earned Rewards/);
    assert.match(text, /Only Matched Wallet Credits Count As Paid/);
    assert.match(text, /Purchased Diamonds/);
    assert.match(text, /Reward Issuance/);
    assert.match(text, /Refund Credits/);
    assert.match(text, /Incoming Transfers/);
    assert.match(text, /Outgoing Transfers And Wallet Moves/);
    for (const [label, amount] of [['Purchased Diamonds', '12'], ['Reward Issuance', '8'], ['Refund Credits', '4'], ['Incoming Transfers', '1,000']]) {
      const row = tree.root.findAllByType('li').find((item) => item.findAllByType('span').some((span) => span.children.join('').startsWith(label)));
      assert.equal(row.findByType('strong').children.join(''), `${amount} Diamonds`);
    }
    assert.match(text, /Counted Toward Cap/);
    assert.doesNotMatch(text, /Circuit Breaker|100%|Financial Integrity Score/);
    await act(async () => tree.root.findByType('button').props.onClick());
    assert.equal(refreshes, 1);
  } finally { await act(async () => tree?.unmount()); }
});

test('actual page renders failed refresh beside previous data and never hides unknown amounts as zero', async () => {
  const h = pageHarness({ data: snapshot({ integrity: null }), status: 'error', stale: true, error: 'Read Failed', load() {} });
  let tree;
  try {
    await act(async () => { tree = create(React.createElement(h.Page)); });
    assert.equal(tree.root.findAllByProps({ role: 'alert' }).length, 1);
    const text = JSON.stringify(tree.toJSON());
    assert.match(text, /Previous Snapshot/);
    assert.match(text, /Snapshot Needs Refresh/);
    assert.match(text, /Unknown/);
    assert.doesNotMatch(text, /Covered Checks Verified/);
  } finally { await act(async () => tree?.unmount()); }
});

test('contradictory receipt evidence stays open outside the confirmed unpaid subtotal', async () => {
  const data = snapshot();
  data.integrity.outstandingEarned = { cases: 2, diamonds: 8, reviewCases: 1, totalComplete: false };
  const h = pageHarness({ data, status: 'ready', error: '', stale: false, load() {} });
  let tree;
  try {
    await act(async () => { tree = create(React.createElement(h.Page)); });
    const text = JSON.stringify(tree.toJSON());
    assert.match(text, /Full Historical Unpaid Total Is Unverified/);
    assert.match(text, /Those Cases Remain Open For Review/);
    for (const [label, value] of [['Confirmed Unpaid Subtotal', '8Diamonds'], ['Historical Cases Requiring Receipt Review', '1Cases']]) {
      const metric = tree.root.findAllByType('div').find((item) => item.children.some((child) => child.type === 'span' && child.children.join('') === label));
      const amount = metric.findByType('strong');
      assert.equal(amount.children.map((child) => typeof child === 'string' ? child : child.children.join('')).join(''), value);
    }
    data.integrity.outstandingEarned.totalComplete = true;
    data.integrity.outstandingEarned.reviewCases = 0;
    h.set({ data, status: 'ready', error: '', stale: false, load() {} });
    await act(async () => tree.update(React.createElement(h.Page)));
    assert.doesNotMatch(JSON.stringify(tree.toJSON()), /Full Historical Unpaid Total Is Unverified/);
  } finally { await act(async () => tree?.unmount()); }
});

test('real owner navigation opens the maintained route and private data is not persisted by the new hook', () => {
  assert.match(read('src/components/horses/EconomyPanel.jsx'), /href="\/hub\/admin\/diamond-liability"/);
  const hook = read('src/hooks/useRewardIntegrity.js');
  assert.doesNotMatch(hook, /localStorage|sessionStorage|setInterval|method:\s*['"]POST/);
});
