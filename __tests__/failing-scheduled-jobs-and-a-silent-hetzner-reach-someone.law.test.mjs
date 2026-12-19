// A FAILING JOB RAISES AN ALERT, AND A SILENT HETZNER PAGES THE OWNER (2026-12-18).
//
// The daily Trivia economy audit failed for seven mornings and told nobody, and
// a 5 hour 28 minute block of every Hetzner server sent no page, because every
// path that could have sent one ran on those servers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cronFailureEvent, nextFailureEpisode, settleFailureEpisode } from '../src/lib/ops/cronFailureAlerts.mjs';
import { jobWatchConditions, jobWatchEvents } from '../src/lib/ops/scheduledJobWatch.mjs';
import { HEARTBEAT_JOBS, silencePage, silenceStep, watchHetznerSilence } from '../src/lib/ops/hetznerSilence.mjs';
import { readTextAccount, watchTextChannel } from '../src/lib/ops/textChannel.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const MIN = 60_000;
const T0 = Date.parse('2026-12-18T10:50:00Z');

// Replays runs through the same two calls withCronHealth makes.
async function replay(runs) {
  const events = [];
  let row = null;
  for (const [minute, failed, inboxDown] of runs) {
    const nowMs = T0 + minute * MIN;
    const next = nextFailureEpisode({ previous: row, failed, errorMessage: failed ? 'http_500' : null, nowMs });
    let episode = next.episode || next.ended;
    try {
      episode = await settleFailureEpisode('job', next, {
        nowMs,
        record: async (e) => { if (inboxDown) throw new Error('down'); events.push(...e); },
        findOpen: async () => [7],
      });
    } catch { /* withCronHealth logs and keeps the episode */ }
    row = { last_run_at: new Date(nowMs).toISOString(), metadata: episode ? { failure_episode: episode } : {} };
  }
  return { statuses: events.map((e) => e.status), events, row };
}

test('a frequent job alerts at its second failure in a row, once, and closes it when it recovers', async () => {
  const r = await replay([[0, false], [15, true], [30, true], [45, true], [60, false], [75, false]]);
  assert.deepEqual(r.statuses, ['firing', 'resolved']);
  assert.deepEqual(r.events[1].payload.resolves_event_ids, [7]);
  assert.deepEqual(r.row.metadata, {});
});

test('one blip on a frequent job is not an alert', async () => {
  assert.deepEqual((await replay([[0, false], [15, true], [30, false]])).statuses, []);
});

test('a daily job alerts on its first failure', async () => {
  assert.deepEqual((await replay([[0, false], [1440, true]])).statuses, ['firing']);
});

test('an alert the inbox refused is written by the next failing run, under the same episode', async () => {
  const r = await replay([[0, true], [15, true, true], [30, true]]);
  assert.deepEqual(r.statuses, ['firing']);
  assert.equal(r.events[0].payload.failing_since, new Date(T0).toISOString());
  assert.equal(r.events[0].event_key, cronFailureEvent('job', { since: new Date(T0).toISOString() }).event_key);
});

test('withCronHealth wires the alert, and its write stays fail-open', () => {
  const src = read('src/lib/cronHealth.js');
  assert.match(src, /Promise\.race\(\[settleFailureEpisode\(cronName, next, \{ nowMs \}\), outOfTime\]\)/);
  assert.match(src, /await failureMetadata\(client, cronName,/);
  assert.match(src, /\.\.\.metadata,/);
});

test('the silence ladder pages at 10 minutes, about 1 hour, about 4 hours, then daily', () => {
  assert.deepEqual([0, 6, 9, 10, 69, 70, 249, 250, 1439, 1440, 2879, 2880].map(silenceStep),
    [null, null, null, 0, 0, 1, 1, 2, 2, 3, 3, 4]);
});

function database({ last, error = null }) {
  const pages = new Map();
  const query = { select: () => query, eq: () => query, order: () => query, limit: () => query,
    maybeSingle: async () => ({ data: last === null ? null : { started_at: new Date(last).toISOString() }, error }) };
  return { pages, from: (table) => (table === 'cron_execution_log' ? query : {
    upsert: async (row, options) => {
      assert.equal(table, 'sp_critical_pages');
      assert.deepEqual(options, { onConflict: 'dedupe_key', ignoreDuplicates: true });
      if (!pages.has(row.dedupe_key)) pages.set(row.dedupe_key, row);
      return { error: null };
    } }) };
}

test('replaying the December 18 outage every 5 minutes pages three times and closes itself', async () => {
  const db = database({ last: T0 });
  const keys = new Set();
  let drains = 0;
  for (let m = 0; m <= 328; m += 5) {
    await watchHetznerSilence(db, { nowMs: T0 + m * MIN, record: async (e) => e.forEach((x) => keys.add(x.event_key)), findOpen: async () => [], drain: async () => { drains += 1; } });
  }
  assert.equal(db.pages.size, 3);
  assert.equal(keys.size, 1, 'one alert for the episode');
  assert.equal(drains, 64, 'push is drained from Vercel on every silent run');
  assert.match([...db.pages.values()][0].title, /silent since Dec 18, 4:50 AM Central/);

  const closed = [];
  const back = await watchHetznerSilence(database({ last: T0 + 329 * MIN }),
    { nowMs: T0 + 330 * MIN, record: async (e) => closed.push(...e), findOpen: async () => [9] });
  assert.equal(back.silent, false);
  assert.deepEqual(closed.map((e) => [e.status, e.payload.resolves_event_ids]), [['resolved', [9]]]);
});

test('the page is stored even when the alert inbox is down, and an unreadable heartbeat is an error, never healthy', async () => {
  const db = database({ last: T0 });
  await assert.rejects(watchHetznerSilence(db, { nowMs: T0 + 15 * MIN, record: async () => { throw new Error('down'); } }));
  assert.equal(db.pages.size, 1);
  await assert.rejects(watchHetznerSilence(database({ last: T0, error: { message: 'x' } }), { nowMs: T0 }), /heartbeat read/);
  await assert.rejects(watchHetznerSilence(database({ last: null }), { nowMs: T0 }), /heartbeat read/);
  assert.equal(silencePage(T0, T0 + 5 * MIN), null);
});

test('the watch runs on Vercel, not Hetzner, and its heartbeats are every-minute dispatcher jobs', () => {
  const pager = read('pages/api/cron/critical-pager.js');
  assert.ok(pager.indexOf('watchHetznerSilence(sb)') < pager.indexOf("rpc('fn_sp_critical_scan')"), 'the page row exists before the scan returns what to deliver');
  const cron = JSON.parse(read('vercel.json')).crons.find((c) => c.path === '/api/cron/critical-pager');
  assert.equal(cron?.schedule, '*/5 * * * *');
  const dispatcher = read('scripts/openclaw-cron-dispatcher.py');
  for (const job of HEARTBEAT_JOBS) assert.ok(dispatcher.includes(job.split('/').pop()), `${job} is still dispatched`);
});

test('the Hetzner job watch opens one alert per subject, keeps it while it lasts and closes it after', () => {
  const answer = { success: true, failing: [{ job: '/cron/a', failed: 7, runs: 10, last_error: 'HTTP 500' }],
    near_limit: [{ fn: 'slow_fn', mean_ms: 6100, limit_ms: 8000, percent: 76 }] };
  const conditions = jobWatchConditions(answer);
  const first = jobWatchEvents(conditions, [], T0);
  assert.deepEqual(first.map((e) => [e.alertname, e.status, e.payload.subject]),
    [['HetznerJobFailing', 'firing', '/cron/a'], ['DatabaseCallNearItsTimeLimit', 'firing', 'slow_fn']]);
  const open = first.map((e, i) => ({ id: i + 1, alertname: e.alertname, payload: e.payload }));
  assert.deepEqual(jobWatchEvents(conditions, open, T0 + 5 * MIN), []);
  const after = jobWatchEvents(jobWatchConditions({ success: true, failing: [], near_limit: answer.near_limit }), open, T0 + 10 * MIN);
  assert.deepEqual(after.map((e) => [e.status, e.payload.resolves_event_ids]), [['resolved', [1]]]);
});

test('the pager runs the job watch', () => {
  assert.match(read('pages/api/cron/critical-pager.js'), /jobs = await watchScheduledJobs\(sb\)/);
});

const TWILIO = { TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 't', TWILIO_PHONE_NUMBER: '+15005550006' };
const twilio = (status, body = {}) => readTextAccount({ env: TWILIO, fetchImpl: async () => ({ ok: status < 400, status, json: async () => body }) });

test('the text account is working, not working, or unknown, and unknown is an error', async () => {
  assert.deepEqual(await twilio(200, { status: 'active' }), { working: true });
  assert.equal((await twilio(200, { status: 'suspended' })).working, false);
  assert.match((await twilio(401)).reason, /HTTP 401/, 'what a closed account answered on December 18');
  assert.equal((await readTextAccount({ env: {} })).working, false);
  await assert.rejects(twilio(503), /http 503/);
  await assert.rejects(twilio(429), /http 429/);
  await assert.rejects(twilio(200, {}), /text account read/);
});

test('a closed text account is one alert and one email page a week, and closes itself', async () => {
  const db = database({ last: T0 });
  const open = [];
  const run = (minute, working) => watchTextChannel(db, { nowMs: T0 + minute * MIN, findOpen: async () => [...open],
    readAccount: async () => (working ? { working } : { working, reason: 'closed' }),
    record: async ([e]) => { if (e.status === 'firing') open.push(open.length + 1); else { assert.deepEqual(e.payload.resolves_event_ids, [1]); open.length = 0; } } });
  for (let day = 0; day < 13; day += 1) await run(day * 1440, false);
  assert.equal(open.length, 1);
  assert.ok(db.pages.size >= 2 && db.pages.size <= 3, `${db.pages.size} pages in 13 days`);
  assert.equal((await run(13 * 1440, true)).resolved, 1);
  assert.equal(open.length, 0);
});

test('the pager asks about texts before it decides how to deliver', () => {
  const pager = read('pages/api/cron/critical-pager.js');
  assert.ok(pager.indexOf('await watchTextChannel(sb)') > 0 && pager.indexOf('await watchTextChannel(sb)') < pager.indexOf("rpc('fn_sp_critical_scan')"));
});
