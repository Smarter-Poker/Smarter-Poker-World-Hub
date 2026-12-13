import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALERT_TASK_ID, alertEventKey, alertmanagerEpisodeKey, alertmanagerEvents, recordOperationalAlerts, withDestination } from '../src/lib/operationalAlerts.mjs';
import pager from '../pages/api/internal/alertmanager-page.js';
import intake from '../pages/api/internal/operational-alert.js';
import engine from '../pages/api/alerts/engine.js';

process.env.CRON_SECRET = 'test-secret';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';
process.env.ALERT_WEBHOOK_SECRET = 'test-engine-secret';
const response = () => ({ code: 200, body: null, setHeader() {}, status(n) { this.code=n; return this; }, json(b) { this.body=b; return this; } });
const alert = (name='HorseFleetHeartbeatStale') => ({ status:'firing', fingerprint:'fp', labels:{alertname:name,severity:'critical',page:'sms'},annotations:{summary:'stale',description:'full evidence'.repeat(100)},startsAt:'2026-09-13T00:00:00Z' });
const request = (body) => ({method:'POST',headers:{authorization:'Bearer test-secret'},body});

test('a batch stores each distinct alert and preserves the full evidence, including non-SMS alerts', () => {
  const a=alert();const b=alert('OtherIncident');delete b.labels.page;
  const events=alertmanagerEvents({alerts:[a,b]});
  assert.equal(events.length,2);assert.deepEqual(events[0].payload.alert,a);
  assert.notEqual(events[0].event_key,events[1].event_key);
  assert.equal(alertmanagerEvents({alerts:[a]})[0].event_key,events[0].event_key);
  assert.notEqual(alertmanagerEvents({alerts:[{...a,status:'resolved'}]})[0].event_key,events[0].event_key);
});
test('event identity ignores JSON key order but distinguishes a recurrence', () => {
  assert.equal(alertEventKey({b:2,a:1}),alertEventKey({a:1,b:2}));
  const a=alert();assert.notEqual(alertmanagerEvents({alerts:[a]})[0].event_key,alertmanagerEvents({alerts:[{...a,startsAt:'2026-09-14T00:00:00Z'}]})[0].event_key);
});
test('invalid or truncated batches are refused, never partly acknowledged', () => {
  for(const payload of [null,{alerts:[null]},{alerts:[{...alert(),status:'bad'}]},{alerts:[alert()],truncatedAlerts:1}]) assert.throws(()=>alertmanagerEvents(payload));
});
test('pager acknowledges only committed receipts and performs no Twilio request', async () => {
  const original=globalThis.fetch;const calls=[];
  globalThis.fetch=async(url,init)=>{calls.push({url,body:JSON.parse(init.body)});return {ok:true,json:async()=>[42,43]};};
  try {const r=response();await pager(request({alerts:[alert(),alert('TournamentOverdue')]}),r);
    assert.equal(r.code,200);assert.equal(r.body.sent,false);assert.equal(r.body.recorded,2);
    assert.equal(calls.length,1);assert.match(calls[0].url,/supabase\.co\/rest\/v1\/rpc\/fn_record_operational_alerts$/);
    assert.equal(calls[0].body.p_events.length,2);
  } finally {globalThis.fetch=original;}
});
test('DB error, timeout and malformed acknowledgement stay retryable with no SMS fallback', async () => {
  const original=globalThis.fetch;
  try {for (const fn of [async()=>({ok:false,status:503}),async()=>{throw new Error('timeout');},async()=>({ok:true,json:async()=>[]})]) {
    globalThis.fetch=fn;const r=response();await pager(request({alerts:[alert()]}),r);assert.equal(r.code,503);assert.equal(r.body.recorded,0);
  }} finally {globalThis.fetch=original;}
});
test('unauthorized callers and malformed input cannot write', async () => {
  const original=globalThis.fetch;globalThis.fetch=async()=>{throw new Error('must not call');};
  try {for(const handler of [pager,intake]){const r=response();await handler({...request({}),headers:{authorization:'Bearer wrong'}},r);assert.equal(r.code,401);}
    const r=response();await intake(request({source:'worker',alertname:'fault',status:'firing',payload:[]}),r);assert.equal(r.code,400);
  } finally {globalThis.fetch=original;}
});
test('missing inbox configuration never claims success', async () => {
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {await assert.rejects(recordOperationalAlerts(alertmanagerEvents({alerts:[alert()]})),/not configured/);} finally {process.env.SUPABASE_SERVICE_ROLE_KEY=key;}
});
test('engine receiver preserves legacy history and refuses to acknowledge failed persistence', async () => {
  const original=globalThis.fetch;
  const req={...request({alerts:[alert()]}),headers:{'x-alert-secret':'test-engine-secret'}};
  try {
    for(const result of [{ok:false,status:503},{ok:true,json:async()=>[]}]) {
      globalThis.fetch=async()=>result;const r=response();await engine(req,r);assert.equal(r.code,503);assert.equal(r.body.recorded,0);
    }
    globalThis.fetch=async(url,init)=>{assert.match(url,/\/rest\/v1\/rpc\/fn_record_engine_alerts$/);assert.equal(JSON.parse(init.body).p_alerts[0].labels.alertname,'HorseFleetHeartbeatStale');return {ok:true,json:async()=>[{id:17,event_id:null}]};};
    const r=response();await engine(req,r);assert.equal(r.code,200);assert.equal(r.body.recorded,1);
  } finally {globalThis.fetch=original;}
});

// Regression, 2026-09-20 (A2 board: alertmanager rows stored without a destination).
// Fails on the pre-fix writer: payload.target_task_id was undefined and the direct
// route stored whatever payload it was given.
test('every alertmanager event names its destination task without changing its event key', () => {
  const a = alert();
  const [event] = alertmanagerEvents({ alerts: [a], receiver: 'codex', externalURL: 'https://am.example' });
  assert.equal(event.payload.target_task_id, ALERT_TASK_ID);
  assert.deepEqual(event.payload.alert, a);
  // The destination is stored beside the evidence and never enters the key.
  const { target_task_id, ...evidence } = event.payload;
  assert.equal(event.event_key, alertmanagerEpisodeKey(evidence));
  assert.equal(alertmanagerEvents({ alerts: [a], receiver: 'codex', externalURL: 'https://am.example' })[0].event_key, event.event_key);
  assert.equal(target_task_id, ALERT_TASK_ID);
});

// Regression, 2026-09-27: OpenClawFleetLongSilence's summary prints its live
// value, so hashing the whole evidence opened a new inbox row on every
// four-hourly repeat (57 rows for the one episode that started 2026-09-17
// 19:01 UTC). Fails on the evidence-hash key: the two deliveries differed.
test('a repeat delivery of one alert episode keeps one identity when its annotations carry a live value', () => {
  const first = { status: 'firing', fingerprint: '75619586bd3b2224', startsAt: '2026-09-17T19:01:00.848Z',
    endsAt: '0001-01-01T00:00:00Z', labels: { alertname: 'OpenClawFleetLongSilence', severity: 'critical' },
    annotations: { summary: 'An Open Claw job has been silent for 19.25k minutes' } };
  const repeat = { ...first, annotations: { summary: 'An Open Claw job has been silent for 20.47k minutes' } };
  const [a] = alertmanagerEvents({ alerts: [first], receiver: 'inbox' });
  const [b] = alertmanagerEvents({ alerts: [repeat], receiver: 'inbox' });
  assert.equal(b.event_key, a.event_key);
  assert.deepEqual(b.payload.alert, repeat, 'each delivery still carries its full evidence');
  // A new episode, a different label set or a resolution is a different row.
  for (const other of [{ ...first, startsAt: '2026-09-18T00:00:00Z' },
    { ...first, labels: { ...first.labels, severity: 'warning' } }, { ...first, status: 'resolved' }]) {
    assert.notEqual(alertmanagerEvents({ alerts: [other], receiver: 'inbox' })[0].event_key, a.event_key);
  }
});

test('the writer fills a missing destination, keeps the fleet and refuses any other destination', async () => {
  assert.equal(withDestination({ note: 'x' }).target_task_id, ALERT_TASK_ID);
  assert.equal(withDestination({ target_task_id: '  ' }).target_task_id, ALERT_TASK_ID);
  assert.equal(withDestination({ target_task_id: null }).target_task_id, ALERT_TASK_ID);
  assert.equal(withDestination({ target_task_id: ALERT_TASK_ID }).target_task_id, ALERT_TASK_ID);
  assert.equal(withDestination(null), null);
  // Regression: a supplied destination other than the fleet used to be kept, so
  // the writer recorded a row the fleet never triages and the hourly addressing
  // check calls unaddressed. Fails on the pre-fix writer, which returned it.
  for (const foreign of ['other-task', ALERT_TASK_ID.toUpperCase(), ` ${ALERT_TASK_ID}`, 42, {}]) {
    assert.throws(() => withDestination({ target_task_id: foreign }), { name: 'AlertDestinationError' });
  }
  const env = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
  const realFetch = globalThis.fetch;
  let body = null;
  let calls = 0;
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://inbox.example';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
  globalThis.fetch = async (_url, init) => { calls += 1; body = JSON.parse(init.body); return { ok: true, json: async () => [101, 102] }; };
  try {
    const ids = await recordOperationalAlerts([
      { source: 'worker', event_key: 'k1', alertname: 'fault', status: 'firing', severity: 'critical', payload: { detail: 1 } },
      { source: 'worker', event_key: 'k2', alertname: 'fault', status: 'firing', severity: 'critical', payload: { detail: 2, target_task_id: ALERT_TASK_ID } },
    ]);
    assert.deepEqual(ids, [101, 102]);
    assert.equal(body.p_events[0].payload.target_task_id, ALERT_TASK_ID);
    assert.equal(body.p_events[0].payload.detail, 1);
    assert.equal(body.p_events[1].payload.target_task_id, ALERT_TASK_ID);
    // One foreign destination refuses the whole batch before anything is sent.
    await assert.rejects(recordOperationalAlerts([
      { source: 'worker', event_key: 'k3', alertname: 'fault', status: 'firing', severity: 'critical', payload: { detail: 3 } },
      { source: 'worker', event_key: 'k4', alertname: 'fault', status: 'firing', severity: 'critical', payload: { detail: 4, target_task_id: 'other-task' } },
    ]), { name: 'AlertDestinationError' });
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = realFetch;
    process.env.NEXT_PUBLIC_SUPABASE_URL = env.url; process.env.SUPABASE_SERVICE_ROLE_KEY = env.key;
    if (env.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (env.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  }
});

// Fails on the pre-fix intake, which stored the foreign destination (or, with
// the store down, answered 503 and so invited a retry that can never succeed).
test('the intake answers a foreign destination with a permanent 400 and records nothing', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('must not call'); };
  try {
    const r = response();
    await intake(request({ source: 'worker', alertname: 'fault', status: 'firing', payload: { detail: 1, target_task_id: 'other-task' } }), r);
    assert.equal(r.code, 400);
    assert.equal(r.body.recorded, false);
  } finally {
    globalThis.fetch = original;
  }
});

// Regression, 2026-12-13 (incident 0f8762c7): transient PostgREST/Postgres
// 502/503/504 or connection reset on the idempotent inbox RPC is retried
// within a bounded budget, while 4xx refusals and invalid receipts fail closed
// immediately without retrying.
test('recordOperationalAlerts absorbs transient 503/502/network blips with identical idempotent payloads', async () => {
  const original = globalThis.fetch;
  try {
    const bodies = [];
    let calls = 0;
    globalThis.fetch = async (_url, init) => {
      calls += 1;
      bodies.push(init.body);
      if (calls === 1) return { ok: false, status: 503 };
      if (calls === 2) throw new Error('ECONNRESET');
      return { ok: true, json: async () => [701] };
    };
    const r = response();
    await pager(request({ alerts: [alert('DatabaseRepliesLost')] }), r);
    assert.equal(r.code, 200);
    assert.equal(r.body.recorded, 1);
    assert.deepEqual(r.body.ids, [701]);
    assert.equal(calls, 3);
    assert.equal(bodies[0], bodies[1]);
    assert.equal(bodies[1], bodies[2]);
  } finally {
    globalThis.fetch = original;
  }
});

test('recordOperationalAlerts fails closed immediately without retrying 4xx refusals or invalid receipts', async () => {
  const original = globalThis.fetch;
  try {
    for (const outcome of [
      { ok: false, status: 400 },
      { ok: false, status: 401 },
      { ok: false, status: 403 },
      { ok: true, json: async () => [] },
    ]) {
      let calls = 0;
      globalThis.fetch = async () => {
        calls += 1;
        return outcome;
      };
      await assert.rejects(
        recordOperationalAlerts(alertmanagerEvents({ alerts: [alert()] }), { retryDelaysMs: [1, 1] })
      );
      assert.equal(calls, 1, `must not retry non-retryable outcome ${outcome.status ?? 'invalid-receipt'}`);
    }
  } finally {
    globalThis.fetch = original;
  }
});

test('recordOperationalAlerts still fails closed after exhausting bounded retries on persistent 503', async () => {
  const original = globalThis.fetch;
  try {
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return { ok: false, status: 503 };
    };
    await assert.rejects(
      recordOperationalAlerts(alertmanagerEvents({ alerts: [alert()] }), { retryDelaysMs: [1, 1] }),
      /refused delivery \(503\)/
    );
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = original;
  }
});
