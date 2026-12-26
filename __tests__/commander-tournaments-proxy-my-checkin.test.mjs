/**
 * GUARD: __tests__/commander-tournaments-proxy-my-checkin.test.mjs
 * The player tournament proxy (pages/api/commander/tournaments/[[...path]].js)
 * carries Club Commander Phase 6's check-in route (2026-12-14):
 *   GET /:id/my-checkin and PUT /:id/my-checkin { alerts }.
 * Pins that PUT reaches ONLY /:id/my-checkin, that only Authorization and
 * Content-Type cross to Commander (never cookies or x-staff-session), that the
 * body passes through unchanged, that GET uses the read rate limit and PUT the
 * write limit, and that 404 / 401 come back unchanged.
 *
 * Run: node --experimental-vm-modules --test __tests__/commander-tournaments-proxy-my-checkin.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { fakeRes, loadRoute } from './helpers/route-harness.mjs';

const ROUTE = 'pages/api/commander/tournaments/[[...path]].js';
const CHECKIN_ROUTE = 'pages/api/commander-player-checkin/[id].js';
const TID = '11111111-2222-3333-4444-555555555555';

async function load({ upstreamStatus = 200, upstreamBody = { success: true, data: { code: 'x' } }, rateAllowed = true } = {}) {
  const calls = [];
  const limits = [];
  const route = await loadRoute(ROUTE, {
    imports: {
      apiRateLimit: {
        applyRateLimit: (_req, res, limit) => {
          limits.push(limit);
          if (!rateAllowed) res.status(429).json({ error: 'Too Many Requests' });
          return rateAllowed;
        },
        LIMITS: { read: 'READ', write: 'WRITE' },
      },
    },
    globals: {
      fetch: async (url, init) => {
        calls.push({ url, init });
        return {
          status: upstreamStatus,
          headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? 'application/json' : null) },
          text: async () => JSON.stringify(upstreamBody),
        };
      },
    },
  });
  return { handler: route.default, calls, limits };
}

async function loadCheckIn(options) {
  const actual = await load(options);
  const alias = await loadRoute(CHECKIN_ROUTE, {
    imports: { '[[...path]]': { default: actual.handler } },
  });
  return { ...actual, handler: alias.default };
}

function deployedRewrite(pathname) {
  const { convertRewrites } = require('next/dist/compiled/@vercel/routing-utils');
  const rules = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).rewrites;
  for (const rule of convertRewrites(rules)) {
    const pattern = new RegExp(rule.src);
    if (pattern.test(pathname)) return pathname.replace(pattern, rule.dest);
  }
  return null;
}

test('deployed check-in rewrite selects the local player guard before the Commander catch-all', () => {
  const { convertRewrites } = require('next/dist/compiled/@vercel/routing-utils');
  const rules = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).rewrites;
  const selected = convertRewrites(rules).find(rule => new RegExp(rule.src).test(`/api/commander/tournaments/${TID}/my-checkin`));
  assert.equal(selected?.check, true, 'Vercel must resolve the destination against the deployed filesystem');
  assert.ok(fs.existsSync(new URL(`../${CHECKIN_ROUTE}`, import.meta.url)), 'the local destination must be deployed as a real API page');
  assert.equal(
    deployedRewrite(`/api/commander/tournaments/${TID}/my-checkin`),
    `/api/commander-player-checkin/${TID}`,
  );
  assert.equal(deployedRewrite(`/api/commander-player-checkin/${TID}`), null, 'local destination must not be rewritten upstream again');
  for (const [path, expectedDest] of [
    ['/api/commander/tournaments', '/api/commander-tournaments'],
    ['/api/commander/tournaments/my', '/api/commander-tournaments/my'],
    [`/api/commander/tournaments/${TID}`, `/api/commander-tournaments/${TID}`],
    [`/api/commander/tournaments/${TID}/clock`, `/api/commander-tournaments/${TID}/clock`],
    [`/api/commander/tournaments/${TID}/entries`, `/api/commander-tournaments/${TID}/entries`],
    [`/api/commander/tournaments/${TID}/register`, `/api/commander-tournaments/${TID}/register`],
    [`/api/commander/tournaments/${TID}/my-checkin/extra`, `/api/commander-tournaments/${TID}/my-checkin/extra`],
  ]) {
    assert.equal(deployedRewrite(path), expectedDest, 'player tournament routes reach the unshadowed cookie-stripping local proxy');
    assert.equal(deployedRewrite(expectedDest), null, 'local tournament proxy destination must not be rewritten upstream again');
  }
  assert.equal(deployedRewrite('/api/commander/staff'), 'https://commander.smarter.poker/api/staff', 'canonical staff and unrelated routes retain their external owner');
});

test('deployed check-in entry delegates GET and PUT to the real filtered and rate-limited proxy', async () => {
  for (const method of ['GET', 'PUT']) {
    const { handler, calls, limits } = await loadCheckIn();
    const res = fakeRes();
    await handler({
      method,
      query: { id: TID, path: ['another-tournament', 'entries'] },
      url: `/api/commander-player-checkin/${TID}?path=entries`,
      headers: { authorization: 'Bearer player-token', cookie: 'staff-cookie', 'x-staff-session': 'staff-token', 'content-type': 'application/json' },
      body: method === 'PUT' ? { alerts: false } : undefined,
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.deepEqual(limits, [method === 'GET' ? 'READ' : 'WRITE']);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, `https://commander.smarter.poker/api/tournaments/${TID}/my-checkin?path=entries`);
    assert.deepEqual(Object.keys(calls[0].init.headers).sort(), ['Authorization', 'Content-Type']);
    assert.equal(calls[0].init.headers.Authorization, 'Bearer player-token');
    assert.equal(calls[0].init.method, method);
    assert.equal(calls[0].init.body, method === 'PUT' ? JSON.stringify({ alerts: false }) : undefined);
  }
});

test('check-in entry rejects other methods before any upstream call', async () => {
  const { handler, calls } = await loadCheckIn();
  for (const method of ['POST', 'DELETE', 'PATCH', 'OPTIONS']) {
    const res = fakeRes();
    await handler({ method, query: { id: TID }, headers: {}, body: {} }, res);
    assert.equal(res.statusCode, 405);
    assert.equal(res.headers.allow, 'GET, PUT');
    assert.equal(res.body.error.code, 'METHOD_NOT_ALLOWED');
    assert.equal(res.headers['cache-control'], 'no-store');
  }
  assert.equal(calls.length, 0);
});

test('check-in entry preserves invalid-path, rate-limit and upstream refusal results', async () => {
  const invalid = await loadCheckIn();
  for (const id of [undefined, 'bad/path', ['first', 'second']]) {
    const res = fakeRes();
    await invalid.handler({ method: 'GET', query: { id }, headers: {} }, res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error.code, 'INVALID_PATH');
  }
  assert.equal(invalid.calls.length, 0);
  for (const method of ['GET', 'PUT']) {
    const limited = await loadCheckIn({ rateAllowed: false });
    const res = fakeRes();
    await limited.handler({ method, query: { id: TID }, headers: {}, body: {} }, res);
    assert.equal(res.statusCode, 429);
    assert.equal(limited.calls.length, 0);
    assert.deepEqual(limited.limits, [method === 'GET' ? 'READ' : 'WRITE']);
  }
  for (const status of [401, 404]) {
    const refused = await loadCheckIn({ upstreamStatus: status, upstreamBody: { success: false, error: { code: String(status) } } });
    const res = fakeRes();
    await refused.handler({ method: 'GET', query: { id: TID }, headers: {} }, res);
    assert.equal(res.statusCode, status);
    assert.equal(JSON.parse(res.body).error.code, String(status));
    assert.equal(res.headers['cache-control'], 'no-store');
  }
});

const req = (method, path, { headers = {}, body, url } = {}) => ({
  method,
  query: { path },
  url: url || `/api/commander/tournaments/${path.join('/')}`,
  headers,
  body,
});

test('GET /:id/my-checkin forwards the bearer only, on the read limit', async () => {
  const { handler, calls, limits } = await load();
  const res = fakeRes();
  await handler(req('GET', [TID, 'my-checkin'], {
    headers: { authorization: 'Bearer player-token', cookie: 'sb=secret', 'x-staff-session': 'staff' },
  }), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(limits, ['READ']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://commander.smarter.poker/api/tournaments/${TID}/my-checkin`);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.body, undefined);
  assert.deepEqual(Object.keys(calls[0].init.headers).sort(), ['Authorization', 'Content-Type']);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer player-token');
});

test('PUT /:id/my-checkin passes { alerts } through unchanged, on the write limit', async () => {
  const { handler, calls, limits } = await load();
  const res = fakeRes();
  await handler(req('PUT', [TID, 'my-checkin'], {
    headers: { authorization: 'Bearer player-token', 'content-type': 'application/json', cookie: 'sb=secret' },
    body: { alerts: false },
  }), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(limits, ['WRITE']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.method, 'PUT');
  assert.equal(calls[0].init.body, JSON.stringify({ alerts: false }));
  assert.deepEqual(Object.keys(calls[0].init.headers).sort(), ['Authorization', 'Content-Type']);
});

test('PUT anywhere else answers 405 and never reaches Commander', async () => {
  const { handler, calls } = await load();
  for (const path of [[TID, 'entries'], [TID, 'my-chips'], [TID], ['my'], [], [TID, 'my-checkin', 'extra'], ['my-checkin']]) {
    const res = fakeRes();
    await handler(req('PUT', path, { headers: { authorization: 'Bearer t' }, body: { alerts: true } }), res);
    assert.equal(res.statusCode, 405, `PUT /${path.join('/')}`);
    assert.equal(res.body.error.code, 'METHOD_NOT_ALLOWED');
  }
  assert.equal(calls.length, 0);
});

test('PATCH is still refused everywhere', async () => {
  const { handler, calls } = await load();
  const res = fakeRes();
  await handler(req('PATCH', [TID, 'my-checkin'], { body: { alerts: true } }), res);
  assert.equal(res.statusCode, 405);
  assert.equal(calls.length, 0);
});

test('404 NOT_REGISTERED and 401 come back to the player unchanged', async () => {
  for (const [status, body] of [[404, { success: false, error: { code: 'NOT_REGISTERED' } }], [401, { success: false }]]) {
    const { handler } = await load({ upstreamStatus: status, upstreamBody: body });
    const res = fakeRes();
    await handler(req('GET', [TID, 'my-checkin']), res);
    assert.equal(res.statusCode, status);
    assert.deepEqual(JSON.parse(res.body), body);
  }
});

// Exercise the actual card, including asynchronous React updates. Keep these
// cases in the existing required Phase 6 gate alongside the proxy contract.
const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');
const cardSource = fs.readFileSync(new URL('../src/components/commander/tournaments/TournamentCheckInCard.jsx', import.meta.url), 'utf8');
const compiledCard = ts.transpileModule(cardSource, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  fileName: 'TournamentCheckInCard.jsx',
}).outputText;

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function checkinResponse(code, on = true, status = 200) {
  return {
    ok: status === 200,
    status,
    json: async () => ({ success: status === 200, data: { entry_id: `entry-${code}`, code, paid: false, alerts: { on, channels: { push: true } } } }),
  };
}

function cardHarness(fetch, { getToken = async () => 'player-token', qr = async (code) => `data:image/png,${code}` } = {}) {
  const module = { exports: {} };
  vm.runInNewContext(compiledCard, {
    module, exports: module.exports, fetch, AbortController,
    console: { warn() {} },
    require(name) {
      if (name === 'react' || name === 'react/jsx-runtime') return require(name);
      if (name === 'lucide-react') return { QrCode: () => null, Bell: () => null, Loader2: () => null };
      if (name === '../../../lib/authUtils') return { getFreshAccessToken: getToken };
      if (name === 'qrcode') return { toDataURL: qr };
      throw new Error(`Unexpected card dependency: ${name}`);
    },
  });
  const element = (tournamentId, refreshKey = 'entry') => React.createElement(module.exports.default, { tournamentId, refreshKey });
  return { element };
}

test('check-in card ignores a late load from the tournament the player left', async () => {
  const first = deferred();
  const { element } = cardHarness((url) => url.includes('/first/') ? first.promise : Promise.resolve(checkinResponse('second')));
  let tree;
  try {
    await act(async () => { tree = create(element('first')); });
    await act(async () => { tree.update(element('second')); });
    assert.equal(tree.root.findByType('img').props.src, 'data:image/png,second');
    await act(async () => { first.resolve(checkinResponse('first')); });
    assert.equal(tree.root.findByType('img').props.src, 'data:image/png,second');
  } finally { await act(async () => { tree?.unmount(); }); }
});

test('a pending reminder save cannot overwrite the next tournament card', async () => {
  const save = deferred();
  const { element } = cardHarness((url, init) => init.method === 'PUT'
    ? save.promise
    : Promise.resolve(checkinResponse(url.includes('/first/') ? 'first' : 'second')));
  let tree;
  let pending;
  try {
    await act(async () => { tree = create(element('first')); });
    await act(async () => { pending = tree.root.findByProps({ role: 'switch' }).props.onClick(); });
    await act(async () => { tree.update(element('second')); });
    await act(async () => { save.resolve(checkinResponse('first', false)); await pending; });
    assert.equal(tree.root.findByType('img').props.src, 'data:image/png,second');
    assert.equal(tree.root.findByProps({ role: 'switch' }).props['aria-checked'], true);
  } finally { await act(async () => { tree?.unmount(); }); }
});

test('a replaced entry immediately removes the old QR and exposes a reload failure', async () => {
  const replacement = deferred();
  let calls = 0;
  const { element } = cardHarness(() => ++calls === 1 ? Promise.resolve(checkinResponse('old-entry')) : replacement.promise);
  let tree;
  try {
    await act(async () => { tree = create(element('first', 'old-entry')); });
    assert.equal(tree.root.findAllByType('img').length, 1);
    await act(async () => { tree.update(element('first', 'new-entry')); });
    assert.equal(tree.root.findAllByType('img').length, 0, 'a cancelled entry must not remain scannable while its replacement loads');
    await act(async () => { replacement.resolve(checkinResponse('unused', true, 500)); });
    assert.match(JSON.stringify(tree.toJSON()), /Your Check-In Code Could Not Load Right Now/);
    assert.equal(tree.root.findAllByProps({ role: 'switch' }).length, 0);
  } finally { await act(async () => { tree?.unmount(); }); }
});

test('QR rendering failure offers a working retry instead of an endless spinner', async () => {
  let attempts = 0;
  const { element } = cardHarness(async () => checkinResponse('current'), {
    qr: async (code) => { if (++attempts === 1) throw new Error('renderer unavailable'); return `data:image/png,${code}`; },
  });
  let tree;
  try {
    await act(async () => { tree = create(element('first')); });
    assert.match(JSON.stringify(tree.toJSON()), /Your Check-In QR Code Could Not Load/);
    const retry = tree.root.findAllByType('button').find((button) => button.children.includes('Try Again'));
    assert.ok(retry, 'QR failure needs a usable retry control');
    await act(async () => { retry.props.onClick(); });
    assert.equal(attempts, 2);
    assert.equal(tree.root.findByType('img').props.src, 'data:image/png,current');
  } finally { await act(async () => { tree?.unmount(); }); }
});

test('rapid repeated reminder taps issue one save and preserve the confirmed value on failure', async () => {
  const save = deferred();
  let saves = 0;
  const { element } = cardHarness((_url, init) => {
    if (init.method === 'PUT') { saves += 1; return save.promise; }
    return Promise.resolve(checkinResponse('current'));
  });
  let tree;
  try {
    await act(async () => { tree = create(element('first')); });
    await act(async () => {
      const click = tree.root.findByProps({ role: 'switch' }).props.onClick;
      click();
      click();
    });
    assert.equal(saves, 1);
    await act(async () => { save.resolve(checkinResponse('current', false, 500)); });
    assert.equal(tree.root.findByProps({ role: 'switch' }).props['aria-checked'], true);
    assert.equal(tree.root.findByProps({ role: 'switch' }).props.disabled, false);
    assert.match(JSON.stringify(tree.toJSON()), /Could Not Save Your Reminder Setting/);
  } finally { await act(async () => { tree?.unmount(); }); }
});

test('a card unmounted during token refresh does not start its request afterward', async () => {
  const token = deferred();
  let requests = 0;
  const { element } = cardHarness(async () => { requests += 1; return checkinResponse('old'); }, { getToken: () => token.promise });
  let tree;
  await act(async () => { tree = create(element('first')); });
  await act(async () => { tree.unmount(); });
  await act(async () => { token.resolve('player-token'); });
  assert.equal(requests, 0);
});
