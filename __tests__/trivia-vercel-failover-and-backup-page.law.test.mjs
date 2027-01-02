// VERCEL TRIVIA FAILOVER DRIVER & TWILIO-INDEPENDENT BACKUP PAGE CHANNELS (2026-12-19).
//
// Proves:
//   1. When Hetzner's 1-minute `/cron/trivia-nightly-tournament` runner is fresh
//      (<= 95s) and Hetzner is not silent, Vercel's critical-pager leaves it alone.
//   2. When Hetzner is silent OR `trivia_tournament_scheduler_runs` has no run
//      within 95 seconds, Vercel steps in through
//      fenced `trivia_tournament_scheduler_acquire` -> `tick` -> `release`,
//      idempotent reminder/invite dispatches, and due friend-challenge horse answers.
//   3. Postgres lease + fencing token prevent concurrent double-execution if
//      Hetzner is still alive (`owner: false`) or reclaims mid-run (`stale_fencing_token`).
//   4. Any Trivia RPC failure or timeout is bounded, releases its lease, and NEVER
//      prevents `critical-pager` from sending owner outage pages.
//   5. Backup page channels (Admin VAPID Web Push + 5s JSON Webhook) fan out
//      alongside Email, never leak secrets/URLs, and never consume one of the 5
//      `sp_critical_pages` delivery attempts when unconfigured or failing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

import {
  TRIVIA_FAILOVER_STALE_SECONDS,
  TRIVIA_HORSE_ANSWERS_DUE_RPC,
  TRIVIA_NIGHTLY_INVITES_RPC,
  TRIVIA_NIGHTLY_REMINDERS_RPC,
  TRIVIA_SCHEDULER_ACQUIRE_RPC,
  TRIVIA_SCHEDULER_RELEASE_RPC,
  TRIVIA_SCHEDULER_TICK_RPC,
  classifyTriviaSchedulerStaleness,
  reportTriviaFailover,
  runTriviaFailover,
} from '../src/lib/ops/triviaFailoverDriver.mjs';
import {
  ADMIN_PAGE_ROLES,
  WEBHOOK_TIMEOUT_MS,
  buildCriticalAlertWebhookBody,
  dispatchBackupPage,
  parseConfiguredAdminUserIds,
  sendAdminWebPushAlert,
  sendCriticalWebhookAlert,
} from '../src/lib/ops/backupPageChannel.mjs';

const T0 = Date.parse('2026-12-19T01:58:00.000Z');
const RUN_ID = '11111111-2222-4333-8444-555555555555';
const ADMIN_ID_1 = 'aaaaaaaa-1111-4222-8333-bbbbbbbbbbbb';
const ADMIN_ID_2 = 'cccccccc-1111-4222-8333-dddddddddddd';

function makeFailoverMockDb({
  latestStartedAt = null,
  runsReadError = null,
  leaseResponse = { owner: true, run_id: RUN_ID, fencing_token: 42 },
  tickResponses = [{ data: { healthy: true, actions: { 'round_open:t1': true }, next_poll_ms: 60_000 }, error: null }],
  releaseResponse = { data: { released: true }, error: null },
  horseBound = [{ challengeId: 'c1', challengerId: ADMIN_ID_1, challengeCode: 'CHAL01', matchId: RUN_ID }],
  announceItems = [{ challengeId: 'c1', challengeCode: 'CHAL01', challengerId: ADMIN_ID_1, stakeAmount: 50, matchId: RUN_ID }],
} = {}) {
  const rpcCalls = [];
  let tickIdx = 0;
  return {
    rpcCalls,
    from(table) {
      assert.equal(table, 'trivia_tournament_scheduler_runs');
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: () => query,
        abortSignal: () => query,
        async maybeSingle() {
          if (runsReadError) return { data: null, error: { message: runsReadError } };
          return {
            data: latestStartedAt ? { run_id: RUN_ID, started_at: latestStartedAt, outcome: 'owner' } : null,
            error: null,
          };
        },
      };
      return query;
    },
    rpc(fn, args = {}) {
      rpcCalls.push([fn, args]);
      let response;
      if (fn === 'trivia_tournament_scheduler_job') {
        // Production's answer: the function is private to the database.
        response = { data: null, error: { message: `permission denied for function ${fn}` } };
      } else if (fn === TRIVIA_SCHEDULER_ACQUIRE_RPC) {
        response = leaseResponse?.error
          ? leaseResponse
          : { data: leaseResponse, error: null };
      } else if (fn === TRIVIA_SCHEDULER_TICK_RPC) {
        response = tickResponses[Math.min(tickIdx, tickResponses.length - 1)];
        tickIdx += 1;
      } else if (fn === TRIVIA_SCHEDULER_RELEASE_RPC) {
        response = releaseResponse;
      } else if (fn === TRIVIA_NIGHTLY_REMINDERS_RPC) {
        response = { data: { dispatched_count: 2 }, error: null };
      } else if (fn === TRIVIA_NIGHTLY_INVITES_RPC) {
        response = { data: { enqueued: 0 }, error: null };
      } else if (fn === TRIVIA_HORSE_ANSWERS_DUE_RPC) {
        response = { data: { success: true, bound: horseBound }, error: null };
      } else if (fn === 'trivia_friend_challenge_horse_acceptances_announce_v1') {
        response = { data: { success: true, items: announceItems }, error: null };
      } else if (fn === 'trivia_friend_challenge_get_v1') {
        response = { data: { challenge: { challengedDisplayName: 'AlexM' } }, error: null };
      } else {
        response = { data: null, error: { message: `unexpected_rpc:${fn}` } };
      }
      const p = Promise.resolve(response);
      p.abortSignal = () => p;
      return p;
    },
  };
}

test('staleness classifier triggers strictly past 95 seconds, on missing runs, or when Hetzner is silent', () => {
  assert.equal(TRIVIA_FAILOVER_STALE_SECONDS, 95);

  const fresh = classifyTriviaSchedulerStaleness({
    latestStartedAt: new Date(T0 - 40_000).toISOString(),
    nowMs: T0,
    hetznerSilent: false,
  });
  assert.equal(fresh.triggered, false);
  assert.equal(fresh.staleSeconds, 40);

  const atBoundary = classifyTriviaSchedulerStaleness({
    latestStartedAt: new Date(T0 - 95_000).toISOString(),
    nowMs: T0,
    hetznerSilent: false,
  });
  assert.equal(atBoundary.triggered, false);
  assert.equal(atBoundary.staleSeconds, 95);

  const pastBoundary = classifyTriviaSchedulerStaleness({
    latestStartedAt: new Date(T0 - 96_000).toISOString(),
    nowMs: T0,
    hetznerSilent: false,
  });
  assert.equal(pastBoundary.triggered, true);
  assert.equal(pastBoundary.staleSeconds, 96);
  assert.equal(pastBoundary.reason, 'scheduler_stale');

  const silentOverride = classifyTriviaSchedulerStaleness({
    latestStartedAt: new Date(T0 - 20_000).toISOString(),
    nowMs: T0,
    hetznerSilent: true,
  });
  assert.equal(silentOverride.triggered, true);
  assert.equal(silentOverride.reason, 'hetzner_silent');

  const neverRan = classifyTriviaSchedulerStaleness({
    latestStartedAt: null,
    nowMs: T0,
    hetznerSilent: false,
  });
  assert.equal(neverRan.triggered, true);
  assert.equal(neverRan.staleSeconds, null);
});

test('fresh Hetzner Trivia driver makes zero lease or tick mutations', async () => {
  const db = makeFailoverMockDb({
    latestStartedAt: new Date(T0 - 30_000).toISOString(),
  });
  let drains = 0;
  const out = await runTriviaFailover(db, {
    hetznerSilent: false,
    now: () => T0,
    env: { TRIVIA_TOURNAMENTS_ENABLED: 'true', TRIVIA_TOURNAMENT_HORSES_ENABLED: 'true' },
    drain: async () => { drains += 1; },
  });

  assert.equal(out.ok, true);
  assert.equal(out.triggered, false);
  assert.equal(out.staleSeconds, 30);
  assert.equal(drains, 0);
  assert.deepEqual(db.rpcCalls.map((c) => c[0]), []);
});

test('a failing failover opens one alert row, and one recovery closes it', async () => {
  const rows = [];
  let open = [];
  const deps = { nowMs: T0, record: async (e) => { rows.push(...e); }, findOpen: async () => open };

  await reportTriviaFailover({ ok: true, errors: [] }, deps);
  assert.equal(rows.length, 0);

  const bad = { ok: false, triggered: true, reason: 'scheduler_stale', errors: ['scheduler_acquire: denied'] };
  await reportTriviaFailover(bad, deps);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'firing');
  assert.match(rows[0].payload.summary, /scheduler_acquire: denied/);

  open = [7];
  await reportTriviaFailover(bad, deps);
  assert.equal(rows.length, 1);
  await reportTriviaFailover({ ok: true, errors: [] }, deps);
  assert.equal(rows[1].status, 'resolved');
  assert.deepEqual(rows[1].payload.resolves_event_ids, [7]);

  const down = await reportTriviaFailover(bad, { ...deps, findOpen: async () => { throw new Error('store down'); } });
  assert.equal(down.error, 'store down');

  const pager = readFileSync(new URL('../pages/api/cron/critical-pager.js', import.meta.url), 'utf8');
  assert.match(pager, /runTriviaFailover\(sb, \{[^}]*report: true/);
});

test('stale Hetzner driver triggers fenced tournament tick, reminders, due horse answers, and push drain', async () => {
  const db = makeFailoverMockDb({
    latestStartedAt: new Date(T0 - 130_000).toISOString(),
  });
  const broadcasts = [];
  const acceptedNotices = [];
  let drains = 0;

  const out = await runTriviaFailover(db, {
    hetznerSilent: false,
    now: () => T0,
    holderId: 'vercel:critical-pager:test-holder',
    env: { TRIVIA_TOURNAMENTS_ENABLED: 'true', TRIVIA_TOURNAMENT_HORSES_ENABLED: 'true' },
    drain: async () => { drains += 1; },
    emit: async (entries) => { broadcasts.push(...entries); return { ok: true, sent: entries.length }; },
    notifyAccepted: async (_sb, payload) => { acceptedNotices.push(payload); return { ok: true }; },
  });

  assert.equal(out.ok, true);
  assert.equal(out.triggered, true);
  assert.equal(out.staleSeconds, 130);
  assert.equal(out.tournament.owner, true);
  assert.equal(out.tournament.ticks, 1);
  assert.equal(out.reminders.dispatched, 2);
  assert.equal(out.horseChallenges.bound, 1);
  assert.equal(out.horseChallenges.announced, 1);
  assert.equal(out.pushDrained, true);
  assert.equal(drains, 1);
  assert.equal(acceptedNotices.length, 1);
  assert.equal(acceptedNotices[0].accepterName, 'AlexM');
  assert.ok(broadcasts.length >= 1);

  const calledNames = db.rpcCalls.map((c) => c[0]);
  assert.ok(calledNames.includes(TRIVIA_SCHEDULER_ACQUIRE_RPC));
  assert.ok(calledNames.includes(TRIVIA_SCHEDULER_TICK_RPC));
  assert.ok(calledNames.includes(TRIVIA_SCHEDULER_RELEASE_RPC));
  assert.ok(calledNames.indexOf(TRIVIA_SCHEDULER_TICK_RPC) < calledNames.indexOf(TRIVIA_SCHEDULER_RELEASE_RPC));
});

test('Postgres lease fencing prevents concurrent double-execution on standby or mid-run takeover', async () => {
  const standbyDb = makeFailoverMockDb({
    latestStartedAt: new Date(T0 - 120_000).toISOString(),
    leaseResponse: { owner: false, run_id: RUN_ID },
  });
  const standby = await runTriviaFailover(standbyDb, {
    hetznerSilent: true,
    now: () => T0,
    env: { TRIVIA_TOURNAMENTS_ENABLED: 'true' },
    drain: async () => {},
  });
  assert.equal(standby.triggered, true);
  assert.equal(standby.tournament.owner, false);
  assert.equal(standby.tournament.standby, true);
  assert.ok(!standbyDb.rpcCalls.some((c) => c[0] === TRIVIA_SCHEDULER_TICK_RPC));
  assert.ok(!standbyDb.rpcCalls.some((c) => c[0] === TRIVIA_SCHEDULER_RELEASE_RPC));

  const fencedDb = makeFailoverMockDb({
    latestStartedAt: new Date(T0 - 120_000).toISOString(),
    tickResponses: [{ data: null, error: { message: 'stale_fencing_token: another scheduler owns the lease' } }],
  });
  const fenced = await runTriviaFailover(fencedDb, {
    hetznerSilent: true,
    now: () => T0,
    env: { TRIVIA_TOURNAMENTS_ENABLED: 'true' },
    drain: async () => {},
  });
  assert.equal(fenced.ok, true);
  assert.equal(fenced.tournament.fenced, true);
  assert.ok(!fencedDb.rpcCalls.some((c) => c[0] === TRIVIA_SCHEDULER_RELEASE_RPC));
});

test('a failing or timed-out Trivia tick still releases the lease and never throws', async () => {
  const brokenDb = makeFailoverMockDb({
    latestStartedAt: new Date(T0 - 180_000).toISOString(),
    tickResponses: [{ data: null, error: { message: 'statement timeout' } }],
  });
  const out = await runTriviaFailover(brokenDb, {
    hetznerSilent: true,
    now: () => T0,
    env: { TRIVIA_TOURNAMENTS_ENABLED: 'true' },
    drain: async () => {},
  });
  assert.equal(out.triggered, true);
  assert.equal(out.ok, false);
  assert.ok(out.errors.some((e) => e.includes('statement timeout')));
  assert.ok(brokenDb.rpcCalls.some((c) => c[0] === TRIVIA_SCHEDULER_RELEASE_RPC), 'lease must still be released');
});

test('Channel A (Admin Web Push) delivers to active admin/owner push_subscriptions and retires 410 endpoints', async () => {
  assert.deepEqual(ADMIN_PAGE_ROLES, ['admin', 'owner', 'super_admin']);
  assert.deepEqual(
    parseConfiguredAdminUserIds(` ${ADMIN_ID_1}, invalid-id , ${ADMIN_ID_2} `),
    [ADMIN_ID_1, ADMIN_ID_2],
  );

  const deactivatedIds = [];
  const pushed = [];
  const sb = {
    from(table) {
      if (table === 'profiles') {
        const q = {
          select: () => q,
          in: (col, vals) => {
            assert.equal(col, 'role');
            assert.deepEqual(vals, ['admin', 'owner', 'super_admin']);
            return { limit: async () => ({ data: [{ id: ADMIN_ID_1, role: 'owner' }], error: null }) };
          },
          eq: () => ({ limit: async () => ({ data: [], error: null }) }),
        };
        return q;
      }
      if (table === 'push_subscriptions') {
        return {
          select: () => ({
            in: (_c, ids) => {
              assert.deepEqual(ids, [ADMIN_ID_2, ADMIN_ID_1]);
              return {
                eq: () => ({
                  limit: async () => ({
                    data: [
                      {
                        id: 'sub-live',
                        user_id: ADMIN_ID_1,
                        endpoint: 'https://fcm.googleapis.com/fcm/send/live-token',
                        p256dh: 'p256dh-key-1',
                        auth: 'auth-key-1',
                        transport: 'webpush',
                      },
                      {
                        id: 'sub-gone',
                        user_id: ADMIN_ID_2,
                        endpoint: 'https://web.push.apple.com/dead-token',
                        p256dh: 'p256dh-key-2',
                        auth: 'auth-key-2',
                        transport: 'webpush',
                      },
                    ],
                    error: null,
                  }),
                }),
              };
            },
          }),
          update: (patch) => ({
            eq: async (_c, id) => {
              if (patch.is_active === false) deactivatedIds.push(id);
              return { error: null };
            },
          }),
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };

  const env = {
    VAPID_PUBLIC_KEY: 'BPubKey123',
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: 'BPubKey123',
    VAPID_PRIVATE_KEY: 'SuperSecretPrivateKeyNeverLogMe',
    CRITICAL_PAGER_ADMIN_USER_IDS: ADMIN_ID_2,
  };

  const res = await sendAdminWebPushAlert(
    sb,
    { id: 91, rule: 'hetzner_silent', title: 'Every Hetzner job has been silent', detected_at: '2026-12-19T01:55:00Z' },
    {
      env,
      nowMs: T0,
      sendNotificationImpl: async (sub, body, opts) => {
        if (sub.endpoint.includes('dead-token')) {
          const err = new Error('Gone');
          err.statusCode = 410;
          throw err;
        }
        pushed.push({ sub, body: JSON.parse(body), opts });
        return { statusCode: 201 };
      },
    },
  );

  assert.equal(res.configured, true);
  assert.equal(res.ok, true);
  assert.equal(res.attempted, 2);
  assert.equal(res.sent, 1);
  assert.equal(res.failed, 1);
  assert.equal(res.deactivated, 1);
  assert.deepEqual(deactivatedIds, ['sub-gone']);
  assert.equal(pushed.length, 1);
  assert.match(pushed[0].body.title, /^\[Critical\] Every Hetzner job has been silent/);
  assert.doesNotMatch(JSON.stringify(res), /SuperSecretPrivateKeyNeverLogMe|dead-token|live-token/);
});

test('Channel B (Webhook Backup) posts exact JSON schema with 5s timeout and never leaks secret webhook URLs', async () => {
  assert.equal(WEBHOOK_TIMEOUT_MS, 5_000);
  const secretUrl = 'https://hooks.slack.com/services/T000/B000/SUPER_SECRET_WEBHOOK_TOKEN';
  const page = {
    id: 77,
    rule: 'hetzner_silent',
    title: 'Every Hetzner job has been silent since Dec 18, 4:50 AM Central',
    detected_at: '2026-12-18T10:50:00.000Z',
  };

  const expectedBody = buildCriticalAlertWebhookBody(page, { nowMs: T0 });
  assert.deepEqual(Object.keys(expectedBody), ['text', 'title', 'severity', 'subject', 'occurredAt']);
  assert.equal(expectedBody.severity, 'critical');
  assert.equal(expectedBody.occurredAt, '2026-12-18T10:50:00.000Z');

  let captured = null;
  const okRes = await sendCriticalWebhookAlert(page, {
    env: { CRITICAL_ALERT_WEBHOOK_URL: secretUrl },
    nowMs: T0,
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return { ok: true, status: 200 };
    },
  });
  assert.deepEqual(okRes, { configured: true, ok: true, status: 200 });
  assert.equal(captured.url, secretUrl);
  assert.equal(captured.init.method, 'POST');
  assert.ok(captured.init.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(captured.init.body), expectedBody);

  const failRes = await sendCriticalWebhookAlert(page, {
    env: { CRITICAL_ALERT_WEBHOOK_URL: secretUrl },
    nowMs: T0,
    fetchImpl: async () => {
      throw new Error(`request to ${secretUrl} failed: ECONNREFUSED`);
    },
  });
  assert.equal(failRes.ok, false);
  assert.doesNotMatch(JSON.stringify(failRes), /SUPER_SECRET_WEBHOOK_TOKEN|hooks\.slack\.com/);

  const unconfigured = await dispatchBackupPage(null, page, { env: {} });
  assert.equal(unconfigured.delivered, false);
  assert.equal(unconfigured.webPush.configured, false);
  assert.equal(unconfigured.webhook.configured, false);
});

test('critical-pager isolates Trivia failover errors and backup channel failures from Email delivery and page attempts', async () => {
  const source = readFileSync(new URL('../pages/api/cron/critical-pager.js', import.meta.url), 'utf8')
    .replace(/^import .*;\n/gm, '')
    .replace('export const config', 'const config')
    .replace('export default withCronHealth', 'globalThis.handler = withCronHealth');

  const marks = [];
  const emails = [];
  const sb = {
    async rpc(name, args) {
      if (name === 'fn_sp_critical_scan') {
        return {
          data: {
            new: 1,
            pending: [{
              id: 501,
              rule: 'hetzner_silent',
              title: 'Hetzner silent',
              detected_at: '2026-12-19T01:50:00Z',
              need_email: true,
              need_sms: true,
            }],
          },
          error: null,
        };
      }
      if (name === 'fn_sp_critical_mark') {
        marks.push(args);
        return { data: {}, error: null };
      }
      return { data: {}, error: null };
    },
  };

  const context = {
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'svc' } },
    createClient: () => sb,
    validateCronAuth: () => true,
    withCronHealth: (_name, handler) => handler,
    adminRecipients: async () => [{ email: 'owner@example.invalid' }],
    watchHetznerSilence: async () => ({ silent: true, silent_minutes: 15 }),
    watchTextChannel: async () => ({ working: false, reason: 'Twilio closed' }),
    watchScheduledJobs: async () => ({ conditions: 0, recorded: 0 }),
    correctRoomFacts: async () => ({ skipped: true }), watchRoomFacts: async () => ({ skipped: true }), watchPokerNearMe: async () => ({ skipped: true }),
    watchCommanderSaves: async () => ({ conditions: 0, recorded: 0 }),
    watchMagazine: async () => ({ conditions: [], recorded: 0 }),
    sendEmail: async (msg) => { emails.push(msg); return { ok: true }; },
    messageOwner: async () => ({ ok: true }),
    dispatchBackupPage: async () => { throw new Error('webhook down and webpush failed'); },
    runTriviaFailover: async () => ({
      triggered: true,
      staleSeconds: 910,
      ok: false,
      errors: ['scheduler_tick: timeout'],
    }),
    notifyTriviaChallengeAccepted: async () => ({ ok: true }),
    esc: String,
    Date,
    JSON,
    String,
  };

  vm.runInNewContext(source, context);
  const res = {
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await context.handler({}, res);

  assert.equal(res.code, 200, 'Trivia failover or backup channel errors must not fail owner outage paging');
  assert.equal(emails.length, 1, 'Owner outage email must still be delivered');
  assert.equal(marks.length, 1);
  assert.equal(marks[0].p_emailed, true);
  assert.equal(marks[0].p_error, null, 'Backup channel failure must NEVER consume one of the 5 sp_critical_pages attempts');
  assert.deepEqual(res.body.triviaFailover, {
    triggered: true,
    staleSeconds: 910,
    ok: false,
    errors: ['scheduler_tick: timeout'],
  });
});
