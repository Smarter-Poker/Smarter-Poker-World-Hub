import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createHmac } from 'node:crypto';
import { alertEventKey } from '../src/lib/operationalAlerts.mjs';

const source = (await readFile(new URL('../pages/api/deploy-monitor.js', import.meta.url), 'utf8'))
  .replace("'../../src/lib/operationalAlerts.mjs'", JSON.stringify(new URL('../src/lib/operationalAlerts.mjs', import.meta.url).href));
const {
  default: handler,
  createDeployMonitorHandler,
  probeDeploymentHealth,
} = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const secret = 'test-webhook-secret';
const project = 'prj_op66GkZyZcygXQKm76iyycfVFAQx';
process.env.DEPLOY_WEBHOOK_SECRET = secret;
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';

const event = (type = 'deployment.error', overrides = {}) => ({
  id: 'evt-1',
  type,
  payload: {
    project: { id: project },
    ...(overrides.target !== undefined ? { target: overrides.target } : {}),
    deployment: {
      id: overrides.deploymentId || 'dpl-1',
      ...(overrides.url !== undefined ? { url: overrides.url } : {}),
      meta: { githubCommitSha: overrides.commitSha !== undefined ? overrides.commitSha : 'a'.repeat(40) },
    },
  },
});

async function invoke(payload, { authorized = true, method = 'POST', querySecret, customHandler = handler } = {}) {
  const body = Buffer.from(JSON.stringify(payload));
  const req = Readable.from([body]);
  req.method = method;
  req.query = querySecret === undefined ? {} : { secret: querySecret };
  req.headers = { 'x-vercel-signature': authorized ? createHmac('sha1', secret).update(body).digest('hex') : 'invalid' };
  const res = {
    code: 200,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    json(bodyValue) { this.body = bodyValue; return this; },
  };
  await customHandler(req, res);
  return res;
}

function stubFetch(fn, t) {
  const original = globalThis.fetch;
  globalThis.fetch = fn;
  t.after(() => { globalThis.fetch = original; });
}

const isLookup = (url) => url.includes('/rest/v1/operational_alert_events?');
const isHealthProbe = (url) => url.includes('/api/health');

test('authenticated deployment failures are recorded in the first-party inbox only', async (t) => {
  const calls = [];
  stubFetch(async (url, init) => {
    assert.match(url, /test\.supabase\.co/);
    assert.match(url, /\/rpc\/fn_record_operational_alerts$/);
    calls.push(JSON.parse(init.body).p_events[0]);
    return { ok: true, json: async () => [41] };
  }, t);
  const result = await invoke(event());
  assert.equal(result.code, 200);
  assert.equal(result.body.action, 'recorded');
  assert.equal(result.body.status, 'firing');
  assert.deepEqual(result.body.receipts, [41]);
  assert.equal(calls[0].alertname, 'VercelDeploymentFailed');
  assert.equal(calls[0].source, 'worldhub.deploy-monitor');
  assert.equal(calls[0].payload.deploymentId, 'dpl-1');
});

test('recovery resolves only an existing failure for the exact deployment', async (t) => {
  const events = [];
  stubFetch(async (url, init) => {
    if (isLookup(url)) return { ok: true, json: async () => [{ id: 7 }] };
    events.push(JSON.parse(init.body).p_events[0]);
    return { ok: true, json: async () => [42] };
  }, t);
  const result = await invoke(event('deployment.ready'));
  assert.equal(result.code, 200);
  assert.equal(result.body.status, 'resolved');
  assert.equal(events[0].status, 'resolved');
  assert.equal(events[0].payload.resolutionScope, 'deployment_only');
});

test('healthy deploys with no open failure do not invent inbox rows', async (t) => {
  let writes = 0;
  stubFetch(async (url) => {
    if (isLookup(url)) return { ok: true, json: async () => [] };
    writes += 1;
    return { ok: true, json: async () => [43] };
  }, t);
  const result = await invoke(event('deployment.succeeded'));
  assert.equal(result.body.action, 'no_open_failure');
  assert.equal(writes, 0);
});

test('invalid auth, unrelated events, and unsupported methods cannot write alerts', async (t) => {
  stubFetch(async () => assert.fail('request must not call a provider'), t);
  assert.equal((await invoke(event(), { authorized: false })).code, 401);
  assert.equal((await invoke(event(), { authorized: false, querySecret: secret })).code, 401,
    'a correct secret in the URL must not authorize a webhook');
  assert.equal((await invoke(event(), { method: 'GET' })).code, 405);
  const unrelated = event();
  unrelated.payload.project.id = 'another-project';
  assert.equal((await invoke(unrelated)).body.action, 'ignored');
  assert.equal((await invoke(event('deployment.created'))).body.action, 'ignored');
});

test('webhook credentials are never accepted from the request URL', async () => {
  const fileSource = await readFile(new URL('../pages/api/deploy-monitor.js', import.meta.url), 'utf8');
  assert.doesNotMatch(fileSource, /req\.query\?\.secret|req\.query\.secret/);
  assert.match(fileSource, /req\.headers\?\.\['x-webhook-secret'\]/);
});

test('inbox delivery failures remain retryable and no repair path exists', async (t) => {
  stubFetch(async () => ({ ok: false, status: 503, json: async () => ({}) }), t);
  const result = await invoke(event());
  assert.equal(result.code, 503);
  assert.equal(result.body.action, 'alert_delivery_failed');
  assert.equal(result.body.retryable, true);
  const fileSource = await readFile(new URL('../pages/api/deploy-monitor.js', import.meta.url), 'utf8');
  for (const forbidden of ['/api/deploy-autofix', 'api.anthropic.com', 'api.x.ai', 'api.github.com', 'api.vercel.com', 'AUTOFIX_ROLLBACK_ENABLED', 'GH_PAT', 'VERCEL_TOKEN']) {
    assert.equal(fileSource.includes(forbidden), false, `report-only monitor must not contain ${forbidden}`);
  }
});

test('verified production recovery probes /api/health and marks health_verified: true only on HTTP 200 ok + matching commitSha', async (t) => {
  const sha = 'b'.repeat(40);
  const events = [];
  let healthCalls = 0;
  stubFetch(async (url, init) => {
    if (isLookup(url)) return { ok: true, json: async () => [{ id: 19 }] };
    if (isHealthProbe(url)) {
      healthCalls += 1;
      assert.equal(url, 'https://smarter.poker/api/health');
      assert.equal(init.method, 'GET');
      return { ok: true, status: 200, json: async () => ({ status: 'ok', commitSha: sha, version: sha }) };
    }
    events.push(JSON.parse(init.body).p_events[0]);
    return { ok: true, json: async () => [88] };
  }, t);

  const result = await invoke(event('deployment.ready', {
    deploymentId: 'dpl-prod-1',
    commitSha: sha,
    target: 'production',
    url: 'hub-vanguard-prod-1.vercel.app',
  }));
  assert.equal(result.code, 200);
  assert.equal(result.body.action, 'recorded');
  assert.equal(result.body.status, 'resolved');
  assert.equal(healthCalls, 1);

  const firingKey = alertEventKey({
    deploymentId: 'dpl-prod-1',
    alertname: 'VercelDeploymentFailed',
    status: 'firing',
    stage: 'deployment-state',
  });
  assert.equal(events[0].event_key, `${firingKey}:resolved`);
  assert.equal(events[0].payload.resolves, firingKey);
  assert.deepEqual(events[0].payload.resolves_event_ids, [19]);
  assert.equal(events[0].payload.resolutionScope, 'deployment_only');

  const vr = events[0].payload.verified_recovery;
  assert.equal(vr.health_verified, true);
  assert.equal(vr.commit_sha, sha);
  assert.equal(vr.deployment_id, 'dpl-prod-1');
  assert.equal(vr.deployment_url, 'https://hub-vanguard-prod-1.vercel.app');
  assert.equal(vr.health_status, 'ok');
  assert.equal(vr.health_http_status, 200);
  assert.equal(vr.health_commit_match, true);
  assert.ok(Number.isFinite(Date.parse(vr.verified_at)));
  assert.deepEqual(result.body.verified_recovery, vr);
});

test('mismatched SHA, degraded status, HTTP 503, and unreachable health never fake health_verified: true', async (t) => {
  const expectedSha = 'c'.repeat(40);
  const wrongSha = 'd'.repeat(40);
  const cases = [
    {
      name: 'sha mismatch',
      probe: async () => ({ ok: true, status: 200, json: async () => ({ status: 'ok', commitSha: wrongSha }) }),
      expectedStatus: 'ok',
      expectedMatch: false,
    },
    {
      name: 'degraded 503 even with matching sha',
      probe: async () => ({ ok: false, status: 503, json: async () => ({ status: 'degraded', commitSha: expectedSha }) }),
      expectedStatus: 'degraded',
      expectedMatch: true,
    },
    {
      name: 'degraded 200 even with matching sha',
      probe: async () => ({ ok: true, status: 200, json: async () => ({ status: 'degraded', commitSha: expectedSha }) }),
      expectedStatus: 'degraded',
      expectedMatch: true,
    },
    {
      name: 'unreachable health endpoint',
      probe: async () => { throw new Error('ECONNREFUSED'); },
      expectedStatus: 'unreachable',
      expectedMatch: false,
    },
    {
      name: 'timed out health endpoint',
      probe: async () => {
        const err = new Error('The operation was aborted due to timeout');
        err.name = 'TimeoutError';
        throw err;
      },
      expectedStatus: 'timeout',
      expectedMatch: false,
    },
  ];

  for (const tc of cases) {
    const recorded = [];
    const customHandler = createDeployMonitorHandler({
      openFiringAlertIds: async () => [31],
      recordOperationalAlerts: async (batch) => { recorded.push(...batch); return [91]; },
      fetchImpl: tc.probe,
      now: () => new Date('2026-12-16T22:50:00.000Z'),
    });
    const res = await invoke(
      event('deployment.succeeded', { deploymentId: 'dpl-fail-probe', commitSha: expectedSha, target: 'production' }),
      { customHandler },
    );
    assert.equal(res.code, 200, tc.name);
    assert.equal(recorded.length, 1, tc.name);
    const vr = recorded[0].payload.verified_recovery;
    assert.equal(vr.health_verified, false, `${tc.name} must never mark health_verified true`);
    assert.equal(vr.health_status, tc.expectedStatus, tc.name);
    assert.equal(vr.health_commit_match, tc.expectedMatch, tc.name);
    assert.equal(vr.verified_at, '2026-12-16T22:50:00.000Z', tc.name);
  }
});

test('non-production preview deployments skip live production health probe and record health_verified: false', async () => {
  let probeCalled = false;
  const vr = await probeDeploymentHealth(
    {
      deploymentId: 'dpl-prev-1',
      commitSha: 'e'.repeat(40),
      deploymentUrl: 'hub-preview.vercel.app',
      target: 'preview',
    },
    {
      fetchImpl: async () => { probeCalled = true; throw new Error('must not probe production for preview'); },
      now: new Date('2026-12-16T22:55:00.000Z'),
    },
  );
  assert.equal(probeCalled, false);
  assert.equal(vr.health_verified, false);
  assert.equal(vr.health_status, 'skipped_non_production');
  assert.equal(vr.health_commit_match, false);
  assert.equal(vr.deployment_url, 'https://hub-preview.vercel.app');
});
