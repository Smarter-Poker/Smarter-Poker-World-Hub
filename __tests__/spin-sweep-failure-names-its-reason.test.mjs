// The real spin-sweep route against a local stand-in for PostgREST. Its alert
// said only "http_500" on December 18 and 22, so nobody could see that the
// check for one table dealt twice had been canceled at its 8 second limit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TIMEOUT = { code: '57014', message: 'canceling statement due to statement timeout' };
const state = { row: null, events: [], doubles: [], sweep: null, heartbeats: [] };
const server = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  const path = new URL(req.url, 'http://x').pathname.replace('/rest/v1/', '');
  const send = (code, value) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
  const answer = (value) => (value?.code ? send(500, value) : send(200, value));
  if (path === 'rpc/fn_record_operational_alerts') {
    return send(200, JSON.parse(body).p_events.map((e) => state.events.push(e)));
  }
  if (path === 'rpc/fn_spin_expire_unfilled') return send(200, { expired: 0 });
  if (path === 'rpc/fn_spin_sweep_unbooked') return answer(state.sweep || { settled: 0, failed: 0 });
  if (path === 'rpc/fn_detect_double_dealing') return answer(state.doubles);
  if (path === 'v_spin_reserve_health') return send(200, []);
  if (path === 'operational_alert_events') return send(200, [{ id: 1 }]);
  if (path === 'probe_heartbeats') { state.heartbeats.push(JSON.parse(body)); res.writeHead(201); return res.end(); }
  if (path === 'cron_health_log' && req.method === 'GET') return send(200, state.row ? [state.row] : []);
  if (path === 'cron_health_log') {
    state.row = { ...(state.row || {}), ...[JSON.parse(body)].flat()[0] };
    res.writeHead(201); return res.end();
  }
  return send(404, {});
});
const ENV_KEYS = ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'CRON_SECRET'];

// One test owns the stand-in server, the environment and fetch, and puts them back:
// other test files can run in this process.
test('a failing spin-sweep names its reason', async (t) => {
  const env = { ...process.env };
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'isolated';
  process.env.CRON_SECRET = 'isolated-cron-secret';

  const realFetch = globalThis.fetch;
  globalThis.fetch = (url, init) => (String(url).startsWith('https://engine.smarter.poker/')
    ? Promise.resolve(Response.json({ lease: { enforced: true, conflictCount: 0 } }))
    : realFetch(url, init));

  const dir = mkdtempSync(join(tmpdir(), 'spin-sweep-'));
  t.after(() => {
    globalThis.fetch = realFetch;
    for (const key of ENV_KEYS) { if (env[key] === undefined) delete process.env[key]; else process.env[key] = env[key]; }
    server.close(); server.closeAllConnections(); rmSync(dir, { recursive: true, force: true });
  });
  await build({
    entryPoints: [join(ROOT, 'pages/api/cron/spin-sweep.js')], outfile: join(dir, 'route.mjs'),
    bundle: true, platform: 'node', format: 'esm', logLevel: 'silent',
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  });
  const { default: route } = await import(pathToFileURL(join(dir, 'route.mjs')).href);

  async function run() {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; }, setHeader() {}, send() {}, end() {} };
    await route({ method: 'GET', headers: { authorization: 'Bearer isolated-cron-secret' }, query: {} }, res);
    return res;
  }

  await t.test('a canceled double-deal check is named in the record and in the alert', async () => {
    state.doubles = TIMEOUT;
    assert.equal((await run()).statusCode, 500);
    assert.equal(state.row.error_message, 'http_500: double_deal_check_failed:57014');
    await run();
    assert.equal(state.events.length, 1);
    assert.match(state.events[0].payload.summary, /double_deal_check_failed:57014/);
    assert.equal(state.events[0].payload.target_task_id, '01a09b86-5ba8-7290-8657-1041f13dd3ca');
  });

  await t.test('a table dealt twice is named too', async () => {
    state.doubles = [{ table_id: 'table-1', hand_a: 1, hand_b: 2 }];
    await run();
    assert.equal(state.row.error_message, 'http_500: DOUBLE_DEALING:table-1');
  });

  await t.test('a failed sweep names its stage and cause', async () => {
    state.sweep = TIMEOUT;
    await run();
    state.sweep = null;
    assert.equal(state.row.error_message, 'http_500: sweep: canceling statement due to statement timeout');
  });

  await t.test('a clean run records no reason and closes the alert', async () => {
    state.doubles = [];
    assert.equal((await run()).statusCode, 200);
    assert.equal(state.row.error_message, null);
    assert.equal(state.events.at(-1).status, 'resolved');
  });
});
