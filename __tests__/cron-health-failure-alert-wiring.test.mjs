// The real withCronHealth, against a local stand-in for PostgREST: a job that
// keeps failing opens one alert, its recovery closes it, and neither a refused
// alert nor a refused telemetry read changes the job's own answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const state = { row: null, events: [], alertStatus: 200, readStatus: 200 };
const server = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  const url = new URL(req.url, 'http://x');
  const send = (code, value) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
  if (url.pathname.endsWith('/rpc/fn_record_operational_alerts')) {
    if (state.alertStatus === 'hang') return undefined;
    if (state.alertStatus !== 200) return send(state.alertStatus, { message: 'refused' });
    const { p_events: events } = JSON.parse(body);
    return send(200, events.map((e) => { state.events.push(e); return state.events.length; }));
  }
  if (url.pathname.endsWith('/operational_alert_events')) return send(200, [{ id: 1 }]);
  if (url.pathname.endsWith('/cron_health_log') && req.method === 'GET') {
    if (state.readStatus !== 200) return send(state.readStatus, { message: 'refused' });
    return send(200, state.row ? [state.row] : []);
  }
  if (url.pathname.endsWith('/cron_health_log')) {
    state.row = { ...(state.row || {}), ...[JSON.parse(body)].flat()[0] };
    res.writeHead(201); return res.end();
  }
  return send(404, {});
});
await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
test.after(() => { server.close(); server.closeAllConnections(); });
process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
process.env.SUPABASE_SERVICE_ROLE_KEY = 'isolated';
const { withCronHealth } = await import('../src/lib/cronHealth.js');
const { default: { describeReadinessFailure } } = await import('../src/lib/store/marketplaceReadiness.js');

async function run(code, reason) {
  const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; }, setHeader() {}, send() {}, end() {} };
  await withCronHealth('wired-job', async (_req, r) => {
    if (reason) r.cronFailureReason = reason;
    return r.status(code).json({ code });
  })({ headers: {}, query: {} }, res);
  return res;
}
const statuses = () => state.events.map((e) => e.status);

test('two failures open one alert, more failures open none, recovery closes it', async () => {
  for (const code of [200, 500, 500, 500]) assert.equal((await run(code)).body.code, code);
  assert.deepEqual(statuses(), ['firing']);
  assert.equal(state.row.metadata.failure_episode.count, 3);
  assert.equal(state.row.last_status, 'error');
  await run(200);
  assert.deepEqual(statuses(), ['firing', 'resolved']);
  assert.deepEqual(state.row.metadata, {});
});

test('the alert and the record name the reason a job gives; without one they keep the status', async () => {
  const before = state.events.length;
  await run(503, 'printful provider_rejected_probe 401');
  assert.equal(state.row.error_message, 'http_503: printful provider_rejected_probe 401');
  await run(503, 'printful provider_rejected_probe 401');
  assert.match(state.events[before].payload.summary, /printful provider_rejected_probe 401/);
  await run(500);
  assert.equal(state.row.error_message, 'http_500');
  await run(200, 'ignored on success');
  assert.equal(state.row.error_message, null);
  state.events.length = before;
});

test('marketplace health says which dependency failed and why', () => {
  const checks = { supabase: true, stripe: true, printful: false };
  const say = (printful, extra = {}) => describeReadinessFailure({ checks: { ...checks, ...extra }, dependencies: { printful } });
  assert.equal(say({ reachable: false, reason: 'provider_rejected_probe', httpStatus: 401 }), 'printful provider_rejected_probe 401');
  assert.equal(say({ reachable: false, reason: 'missing_configuration', httpStatus: null }), 'printful missing_configuration');
  assert.equal(say({ reachable: true, reason: null, httpStatus: 200 }), 'printful catalog_not_mapped 200');
  assert.equal(say({ reachable: false, reason: 'provider_timeout' }, { stripe: false }), 'stripe not_ready, printful provider_timeout');
  assert.equal(describeReadinessFailure({ checks: { supabase: true } }), 'capability');
  const route = readFileSync(new URL('../pages/api/cron/marketplace-health.js', import.meta.url), 'utf8');
  assert.match(route, /res\.cronFailureReason = failed;/);
});

test('a refused alert changes nothing for the job and is written by the next failing run', async () => {
  state.alertStatus = 400;
  await run(500);
  assert.equal((await run(500)).body.code, 500);
  assert.equal(state.row.metadata.failure_episode.alerted, false);
  state.alertStatus = 200;
  await run(500);
  assert.deepEqual(statuses(), ['firing', 'resolved', 'firing']);
});

test('a refused telemetry read still records the run and keeps the open episode', async () => {
  const before = state.row.metadata;
  state.readStatus = 400;
  assert.equal((await run(200)).body.code, 200);
  assert.equal(state.row.last_status, 'success');
  assert.deepEqual(state.row.metadata, before);
});

test('an inbox that never answers costs the job at most the alert budget', async () => {
  state.readStatus = 200;
  state.row = { cron_name: 'wired-job', last_run_at: new Date().toISOString(), metadata: { failure_episode: { since: '2026-12-18T00:00:00.000Z', count: 1, alerted: false } } };
  state.alertStatus = 'hang';
  const started = Date.now();
  assert.equal((await run(500)).body.code, 500);
  assert.ok(Date.now() - started < 5500);
  assert.equal(state.row.metadata.failure_episode.count, 2);
  assert.equal(state.row.metadata.failure_episode.alerted, false);
});
