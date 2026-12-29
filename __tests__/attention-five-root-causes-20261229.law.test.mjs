/**
 * NEEDS-YOUR-ATTENTION (2026-12-29) WORLD HUB ROOT-CAUSE HARDENING LAWS
 *
 * Covers the World Hub root causes from the 2026-12-28 Daily Operations Digest:
 *   1. SignupFunnelHealth:chip_offers_zero_claims (#465069): offers created >7d ago
 *      and claimed within the last 7d (via the 72h follow-up email) must count as
 *      7d claims so active claim conversion never triggers a false zero-claims alert.
 *   2. chronic_alert_recurrence rollup (alertRecurrence.mjs):
 *      - Parents mutated in place to `status = 'resolved'` by `recordOperationalAlerts`
 *        and linked via `<Alert>:resolved:<parent_id>`, `payload.resolves_event_ids`,
 *        or `payload.resolved_by_twin` inherit their parent's closed status
 *        (`informational`, `verified_fixed`, `historical`, `test`) and never double-count.
 *      - `engine-alerts-backfill` (OpenClawJobStale) resolution rows (`labels.resolution`)
 *        link to their parent's `payload.resolved_at` timestamp and job_name.
 *      - `financial-alerts-updates` (`<uuid>:<md5>`) link to `financial-alerts-backfill`
 *        (`<uuid>`) without allowing automatic `update_new` informational mirrors to
 *        suppress unverified backfill rows.
 *      - Verified `ca_drift_incidents` (`status = 'resolved'`, non-aged-out, >=40-char
 *        root_cause, resolution, and PR/commit/migration correction_ref) and pre-window
 *        closed parents referenced by `:resolved:<id>` are loaded and excluded.
 *   3. limiter_refusals_high:
 *      - `/api/training/tool-records` scopes GET reads per `toolId` (`tool-records:read:<tool>`)
 *        so unrelated training tools do not collide in one shared read bucket.
 *      - `hydrateAcademyStudyNotes` coalesces concurrent in-flight hydrations per user.
 *      - `AvatarContext` stamps a synchronous cross-tab `localStorage` lease
 *        (`sp_ensure_profile_inflight:<uid>`) before network dispatch and backs off
 *        60s on failure/429 so 30+ simultaneous tabs cannot stampede `/api/auth/ensure-profile`.
 *      - `avatar-service.js` + `CustomAvatarBuilder.jsx` share a 3/60s client-side
 *        `avatar-image-model` sliding-window + in-flight mutex across text, photo, and edit.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateSilentFunnelHealth } from '../src/lib/acquisition/ticketQueueReconcile.mjs';
import {
  computeAlertRecurrenceRollup,
  loadAlertRecurrenceRollup,
  isVerifiedDriftIncidentRecord,
} from '../src/lib/dailyDigest/alertRecurrence.mjs';
import { hydrateAcademyStudyNotes, clearUserScopedStudyNotesOnSignOut } from '../src/lib/academy/studyNotesSync.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Law WH-1: chip_offers_zero_claims counts offers claimed within 7d even when created >7d ago (#465069)', async () => {
  const nowMs = Date.parse('2026-12-28T12:17:19.000Z');
  const gteCalls = [];

  const mockSupabase = {
    rpc: async (name) => (
      name === 'fn_real_human_signup_activity'
        ? { data: { counts: { new_users_7d: 5 }, users: [{ id: 'u1', provider: 'email', created_at: '2026-12-28T11:00:00Z' }] }, error: null }
        : { data: null, error: { message: 'unused' } }
    ),
    from(table) {
      let filterCol = null;
      const chain = {
        select: () => chain,
        eq: () => chain,
        is: () => chain,
        lte: () => chain,
        gte: (col, val) => {
          filterCol = col;
          if (table === 'club_invite_chip_offers') gteCalls.push([col, val]);
          return chain;
        },
        limit: async () => {
          if (table !== 'club_invite_chip_offers') return { data: [], error: null };
          if (filterCol === 'created_at') {
            // 20 offers created within 7d, all still pending (the Dec 21 offer aged past created_at >= cutoff7d).
            return {
              data: Array.from({ length: 20 }, (_, i) => ({ id: `pend-${i}`, status: 'pending' })),
              error: null,
            };
          }
          if (filterCol === 'claimed_at') {
            // Exact production case: offer 8af3e489 created Dec 21 12:17:01Z, claimed Dec 25 22:17:07Z.
            return {
              data: [{ id: '8af3e489-42da-49b3-ad47-1bd79839c646', status: 'claimed', claimed_at: '2026-12-25T22:17:07.285Z' }],
              error: null,
            };
          }
          return { data: [], error: null };
        },
      };
      return chain;
    },
  };

  const health = await evaluateSilentFunnelHealth(mockSupabase, {
    env: { META_CAPI_TOKEN: 'configured' },
    nowMs,
  });

  assert.deepEqual(gteCalls.map(([col]) => col).sort(), ['claimed_at', 'created_at']);
  assert.equal(health.metrics.chipOffers.pending7d, 20);
  assert.equal(health.metrics.chipOffers.claimed7d, 1);
  assert.equal(
    health.issues.some((i) => i.code === 'chip_offers_zero_claims'),
    false,
    'Offer claimed 2.5 days ago must prevent false chip_offers_zero_claims firing'
  );
});

test('Law WH-2: alertRecurrence links in-place resolved parents, :resolved:<id>, OpenClaw twins, financial-alerts pairs, and verified drift incidents', async () => {
  const nowMs = Date.parse('2026-12-28T23:59:59.000Z');
  const rows = [
    // 1. Exact ScheduledJobFailing pattern (#464863..#465145): parent mutated to status='resolved' & informational,
    //    twin has event_key='ScheduledJobFailing:resolved:<id>' & investigation_status='new'.
    ...[
      [464863, 465145, '2026-12-28T01:45:46Z', '2026-12-28T16:15:42Z'],
      [464941, 464943, '2026-12-28T05:40:45Z', '2026-12-28T05:45:47Z'],
      [464934, 464935, '2026-12-28T04:52:11Z', '2026-12-28T05:07:08Z'],
    ].flatMap(([pid, tid, pAt, tAt]) => ([
      {
        id: pid,
        source: 'worldhub.cron-health',
        alertname: 'ScheduledJobFailing',
        event_key: `hash-${pid}`,
        status: 'resolved',
        investigation_status: 'informational',
        received_at: pAt,
        payload: { resolved_by_twin: tid },
      },
      {
        id: tid,
        source: 'worldhub.cron-health',
        alertname: 'ScheduledJobFailing',
        event_key: `ScheduledJobFailing:resolved:${pid}`,
        status: 'resolved',
        investigation_status: 'new',
        received_at: tAt,
        payload: { resolves_event_ids: [pid] },
      },
    ])),
    // Twin referencing pre-window parent 458796 (8 days old, informational).
    {
      id: 464168,
      source: 'worldhub.cron-health',
      alertname: 'ScheduledJobFailing',
      event_key: 'ScheduledJobFailing:resolved:458796',
      status: 'resolved',
      investigation_status: 'new',
      received_at: '2026-12-26T16:45:42Z',
      payload: { resolves_event_ids: [458796] },
    },

    // 2. OpenClawJobStale pattern (#462626 -> #462676): verified parent 3619 + recovered twin 3620.
    {
      id: 462626,
      source: 'engine-alerts-backfill',
      alertname: 'OpenClawJobStale',
      event_key: '3619',
      status: 'resolved',
      investigation_status: 'verified_fixed',
      received_at: '2026-12-22T17:00:02.046Z',
      payload: {
        resolved_at: '2026-12-22T19:15:01.927975+00:00',
        original_event: { id: 3619, labels: { job_name: '/cron/anti-cheat-bot-timing' } },
      },
    },
    {
      id: 462676,
      source: 'engine-alerts-backfill',
      alertname: 'OpenClawJobStale',
      event_key: '3620',
      status: 'resolved',
      investigation_status: 'investigating',
      received_at: '2026-12-22T19:15:01.927975+00:00',
      payload: {
        original_event: { id: 3620, labels: { job_name: '/cron/anti-cheat-bot-timing', resolution: 'recovered' } },
      },
    },

    // 3. Unverified SignupFunnelHealth parent + twin must count ONCE (1 episode), never 2x.
    {
      id: 464928,
      source: 'worldhub.signup-funnel-health',
      alertname: 'SignupFunnelHealth',
      event_key: 'SignupFunnelHealth:low_chips_notice_failed:episode:1',
      status: 'resolved',
      investigation_status: 'new',
      received_at: '2026-12-28T04:17:22Z',
      payload: { resolved_by_twin: 464940 },
    },
    {
      id: 464940,
      source: 'worldhub.signup-funnel-health',
      alertname: 'SignupFunnelHealth',
      event_key: 'SignupFunnelHealth:resolved:464928',
      status: 'resolved',
      investigation_status: 'new',
      received_at: '2026-12-28T05:17:18Z',
      payload: { resolves_event_ids: [464928] },
    },

    // 4. financial-alerts-backfill (new) + financial-alerts-updates (automatic informational):
    //    automatic update_new informational mirror must NOT silence unverified backfill row!
    {
      id: 465178,
      source: 'financial-alerts-backfill',
      alertname: 'lightning_alerts',
      event_key: 'dfcf41c6-c5e2-4507-9268-d1fc0f6de4b6',
      status: 'resolved',
      investigation_status: 'new',
      received_at: '2026-12-28T18:35:16Z',
      payload: {},
    },
    {
      id: 465207,
      source: 'financial-alerts-updates',
      alertname: 'lightning_alerts',
      event_key: 'dfcf41c6-c5e2-4507-9268-d1fc0f6de4b6:c7955ced04069a70fc2f094bc476a92b',
      status: 'resolved',
      investigation_status: 'informational',
      received_at: '2026-12-28T20:02:21Z',
      payload: {},
    },

    // 5. Verified drift incident mirrored via drift-incidents-backfill (#465231) must be excluded.
    {
      id: 465231,
      source: 'drift-incidents-backfill',
      alertname: 'ledger_reconcile_log:bbj_over_spec',
      event_key: '99cd9df0-67bd-4517-bcb3-0cad85546e74',
      status: 'resolved',
      investigation_status: 'new',
      received_at: '2026-12-28T22:00:00Z',
      payload: {},
    },
  ];

  const mockSb = {
    from(table) {
      const state = { inCol: null, inVals: null };
      const chain = {
        select: () => chain,
        gte: () => chain,
        in: (col, vals) => { state.inCol = col; state.inVals = vals; return Promise.resolve(run()); },
        limit: () => Promise.resolve(run()),
      };
      function run() {
        if (table === 'operational_alert_events') {
          if (state.inCol === 'id') {
            return {
              data: [{
                id: 458796,
                source: 'worldhub.cron-health',
                alertname: 'ScheduledJobFailing',
                event_key: 'hash-458796',
                status: 'resolved',
                investigation_status: 'informational',
                received_at: '2026-12-19T10:00:00Z',
                payload: {},
              }],
              error: null,
            };
          }
          return { data: rows, error: null };
        }
        if (table === 'ca_drift_incidents') {
          return {
            data: [{
              id: '99cd9df0-67bd-4517-bcb3-0cad85546e74',
              status: 'resolved',
              closure_basis: 'verified_fix',
              root_cause: 'Reporting view double-counted bbj_over_spec allocation prior to migration 20261229013000.',
              resolution: 'Hard-coded reporting reconciliation view fix installed in production.',
              correction_ref: 'migration 20261229013000_bbj_reporting_reconcile_fix',
            }],
            error: null,
          };
        }
        return { data: [], error: null };
      }
      return chain;
    },
  };

  assert.equal(
    isVerifiedDriftIncidentRecord({
      status: 'resolved',
      closure_basis: 'aged_out_unverified',
      root_cause: 'A'.repeat(60),
      resolution: 'Aged out',
      correction_ref: 'PR #15000',
    }),
    false,
    'aged_out_unverified drift rows must never count as verified fixes'
  );

  const rollup = await loadAlertRecurrenceRollup(mockSb, '2026-12-28', { nowMs });
  assert.deepEqual(
    rollup.by_alert_type.map((e) => [e.alertname, e.recurrence_count_7d, e.escalated]),
    [
      ['lightning_alerts', 1, false],
      ['SignupFunnelHealth', 1, false],
    ]
  );
  assert.equal(rollup.escalated.length, 0);

  // Pure function check without DB loader also deduplicates parent+twin to 1.
  const pure = computeAlertRecurrenceRollup(rows.filter((r) => r.alertname === 'SignupFunnelHealth'), { nowMs });
  assert.equal(pure.by_alert_type[0].recurrence_count_7d, 1);
});

test('Law WH-3: tool-records scopes GET reads per toolId and hydrateAcademyStudyNotes coalesces concurrent calls', async (t) => {
  const toolRecordsSrc = read('pages/api/training/tool-records.js');
  assert.match(
    toolRecordsSrc,
    /scope:\s*`tool-records:read:\$\{readToolScope\.toLowerCase\(\)\}`/,
    'GET /api/training/tool-records must isolate rate-limit buckets per toolId'
  );
  assert.match(
    toolRecordsSrc,
    /scope:\s*`tool-records:\$\{writeToolScope\.toLowerCase\(\)\}`/,
    'POST/DELETE /api/training/tool-records must preserve per-toolId write scope'
  );

  const prevWindow = globalThis.window;
  const store = new Map();
  t.after(() => {
    clearUserScopedStudyNotesOnSignOut();
    globalThis.window = prevWindow;
  });
  globalThis.window = {
    localStorage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    addEventListener: () => {},
  };

  let networkGetCount = 0;
  let releaseFetch;
  const gate = new Promise((resolve) => { releaseFetch = resolve; });
  const authedFetchFn = async () => {
    networkGetCount += 1;
    await gate;
    return {
      ok: true,
      status: 200,
      json: async () => ({ records: [{ record_key: 'study_notes_snapshot', payload: { bookmarks: [], notes: [] } }] }),
    };
  };

  const p1 = hydrateAcademyStudyNotes({ userId: 'learner-concurrent', getAccessTokenFn: () => 'tok', authedFetchFn });
  const p2 = hydrateAcademyStudyNotes({ userId: 'learner-concurrent', getAccessTokenFn: () => 'tok', authedFetchFn });
  const p3 = hydrateAcademyStudyNotes({ userId: 'learner-concurrent', getAccessTokenFn: () => 'tok', authedFetchFn });
  releaseFetch();
  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
  assert.equal(networkGetCount, 1, '3 concurrent mount hydrations for the same user must share 1 GET request');
  assert.equal(r1.synced, true);
  assert.equal(r2.synced, true);
  assert.equal(r3.synced, true);
});

test('Law WH-4: AvatarContext synchronous cross-tab ensure-profile lease + 60s failure backoff and 3/60s avatar-image-model guard', async (t) => {
  const avatarCtxSrc = read('src/contexts/AvatarContext.jsx');
  assert.match(avatarCtxSrc, /sp_ensure_profile_inflight:\$\{user\.id\}/);
  assert.match(avatarCtxSrc, /ENSURE_PROFILE_RETRY_BACKOFF_MS\s*=\s*60\s*\*\s*1000/);
  assert.match(avatarCtxSrc, /localStorage\.removeItem\(`sp_ensure_profile_inflight:\$\{prevUserId\}`\)/);

  const builderSrc = read('src/components/avatars/CustomAvatarBuilder.jsx');
  assert.match(builderSrc, /claimAvatarImageModelSlot\(user\?\.id\)/);
  assert.match(builderSrc, /noteAvatarImageModelRateLimited\(user\?\.id/);

  const avatarSvcSrc = read('src/services/avatar-service.js');
  assert.match(
    avatarSvcSrc,
    /const loadImageModelBudget = \(\) => import\('\.\.\/lib\/avatars\/avatarImageModelSlotGuard\.mjs'\);/,
    'avatar-service.js must lazy-load avatarImageModelSlotGuard.mjs so pages/_app.js static shell module count does not grow'
  );

  // Exercise the exported 3/60s sliding-window + cross-tab in-flight mutex directly.
  const avatarBudgetMod = await import('../src/lib/avatars/avatarImageModelSlotGuard.mjs');
  const {
    AVATAR_IMAGE_MODEL_MAX_PER_MIN,
    AVATAR_IMAGE_MODEL_WINDOW_MS,
    claimAvatarImageModelSlot,
    noteAvatarImageModelRateLimited,
    resetAvatarImageModelBudgetForTests,
  } = avatarBudgetMod;

  const prevLS = globalThis.localStorage;
  const map = new Map();
  globalThis.localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
  t.after(() => {
    resetAvatarImageModelBudgetForTests();
    globalThis.localStorage = prevLS;
  });

  resetAvatarImageModelBudgetForTests();
  assert.equal(AVATAR_IMAGE_MODEL_MAX_PER_MIN, 3);
  assert.equal(AVATAR_IMAGE_MODEL_WINDOW_MS, 60_000);

  const t0 = 1_000_000;
  const s1 = claimAvatarImageModelSlot('u-avatar', t0);
  assert.equal(s1.allowed, true);
  // Double-click while s1 is still in flight must be refused before hitting the server.
  const doubleClick = claimAvatarImageModelSlot('u-avatar', t0 + 50);
  assert.equal(doubleClick.allowed, false);
  assert.equal(doubleClick.inFlight, true);
  s1.release();

  const s2 = claimAvatarImageModelSlot('u-avatar', t0 + 5_000);
  assert.equal(s2.allowed, true);
  s2.release();

  const s3 = claimAvatarImageModelSlot('u-avatar', t0 + 10_000);
  assert.equal(s3.allowed, true);
  s3.release();

  // 4th request inside 60s window is blocked client-side with an exact countdown.
  const s4 = claimAvatarImageModelSlot('u-avatar', t0 + 15_000);
  assert.equal(s4.allowed, false);
  assert.equal(s4.inFlight, false);
  assert.equal(s4.retryAfterSec, 45);
  assert.match(s4.message, /3 per minute/);

  // Once the 60s window passes the oldest slot, the next request is allowed.
  const s5 = claimAvatarImageModelSlot('u-avatar', t0 + 60_001);
  assert.equal(s5.allowed, true);
  s5.release();

  // Server 429 Retry-After locks out remaining slots across tabs for the Retry-After window.
  noteAvatarImageModelRateLimited('u-429', '25', t0);
  const blocked = claimAvatarImageModelSlot('u-429', t0 + 5_000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSec, 20);
});
