/**
 * LAW: CHRONIC SELF-RECOVERING ALERTS (>= 3 IN 7 DAYS) ESCALATE TO CRITICAL (2026-12-26).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyAlertRecurrenceEscalation,
  computeAlertRecurrenceRollup,
  pushAttention,
  RECURRENCE_ESCALATION_THRESHOLD,
} from '../src/lib/dailyDigest/assemble.mjs';
import { alertFixLines, attentionHtml, buildText } from '../src/lib/dailyDigest/render.mjs';

const NOW = Date.parse('2026-12-26T18:00:00.000Z');
const DAY = 86_400_000;
const isoAgo = (days) => new Date(NOW - days * DAY).toISOString();

test('recurrence_count_7d counts only unverified self-recoveries in the last 7 days and escalates at >= 3', () => {
  assert.equal(RECURRENCE_ESCALATION_THRESHOLD, 3);
  const rows = [
    // FlappingAlert: 3 distinct unverified self-recoveries within 7 days -> ESCALATED
    { id: 1, source: 's', alertname: 'FlappingAlert', event_key: 'k1:resolved', status: 'resolved', investigation_status: 'new', received_at: isoAgo(1), payload: { resolves: 'k1' } },
    { id: 2, source: 's', alertname: 'FlappingAlert', event_key: 'k2:resolved', status: 'resolved', investigation_status: 'new', received_at: isoAgo(3), payload: { resolves: 'k2' } },
    { id: 3, source: 's', alertname: 'FlappingAlert', event_key: 'k3:resolved', status: 'resolved', investigation_status: 'new', received_at: isoAgo(6), payload: { resolves: 'k3' } },
    // Duplicate delivery for k3 must not double-count.
    { id: 4, source: 's', alertname: 'FlappingAlert', event_key: 'k3:resolved', status: 'resolved', investigation_status: 'new', received_at: isoAgo(6), payload: { resolves: 'k3' } },
    // Older than 7 days must not count.
    { id: 5, source: 's', alertname: 'FlappingAlert', event_key: 'k0:resolved', status: 'resolved', investigation_status: 'new', received_at: isoAgo(9), payload: { resolves: 'k0' } },

    // QuietAlert: only 2 unverified self-recoveries -> NOT escalated
    { id: 10, source: 's', alertname: 'QuietAlert', event_key: 'q1:resolved', status: 'resolved', investigation_status: 'new', received_at: isoAgo(1), payload: { resolves: 'q1' } },
    { id: 11, source: 's', alertname: 'QuietAlert', event_key: 'q2:resolved', status: 'resolved', investigation_status: 'new', received_at: isoAgo(2), payload: { resolves: 'q2' } },

    // VerifiedAlert: 3 recoveries, but parents are verified_fixed or live-verified -> 0 unverified
    { id: 20, source: 's', alertname: 'VerifiedAlert', event_key: 'v1', status: 'firing', investigation_status: 'verified_fixed', received_at: isoAgo(1) },
    { id: 21, source: 's', alertname: 'VerifiedAlert', event_key: 'v1:resolved', status: 'resolved', investigation_status: 'new', received_at: isoAgo(1), payload: { resolves: 'v1' } },
    { id: 22, source: 's', alertname: 'VerifiedAlert', event_key: 'v2:resolved', status: 'resolved', investigation_status: 'verified_fixed', received_at: isoAgo(2), payload: { resolves: 'v2' } },
    {
      id: 23, source: 's', alertname: 'VerifiedAlert', event_key: 'v3:resolved', status: 'resolved', investigation_status: 'new', received_at: isoAgo(3),
      payload: { resolves: 'v3', verified_recovery: { health_verified: true, health_commit_match: true, health_status: 'ok', commit_sha: 'abcdef1234567' } },
    },
  ];

  const rollup = computeAlertRecurrenceRollup(rows, { nowMs: NOW });
  assert.deepEqual(rollup.by_alert_type.map((r) => [r.alertname, r.recurrence_count_7d, r.escalated]), [
    ['FlappingAlert', 3, true],
    ['QuietAlert', 2, false],
  ]);
  assert.equal(rollup.escalated.length, 1);
  assert.equal(rollup.escalated[0].alertname, 'FlappingAlert');
});

test('applyAlertRecurrenceEscalation raises a critical Needs Your Attention item and annotates fixes', () => {
  const digest = {
    day: '2026-12-26',
    metrics: {},
    attention: [{
      rule: 'critical_alert_rising',
      severity: 'critical',
      status: 'recovered',
      title: 'FlappingAlert recovered',
      fixes: [{ alertname: 'FlappingAlert', total: 1, verified: 0, fixes: [], recovered: 1 }],
    }],
    attention_status: { fixed: 0, in_progress: 0, recovered: 1, not_picked_up: 0, tracked: 0 },
  };

  const rollup = {
    window_days: 7,
    threshold: 3,
    by_alert_type: [{ alertname: 'FlappingAlert', alert_type: 'FlappingAlert', recurrence_count_7d: 4, escalated: true }],
    escalated: [{ alertname: 'FlappingAlert', alert_type: 'FlappingAlert', recurrence_count_7d: 4, escalated: true }],
  };

  applyAlertRecurrenceEscalation(digest, rollup, pushAttention);
  assert.equal(digest.attention[0].fixes[0].recurrence_count_7d, 4);
  const escalatedItem = digest.attention.find((it) => it.rule === 'chronic_alert_recurrence');
  assert.ok(escalatedItem);
  assert.equal(escalatedItem.severity, 'critical');
  assert.match(escalatedItem.title, /FlappingAlert \(4x in 7d\)/);

  const [fixLine] = alertFixLines(digest.attention[0]);
  assert.match(fixLine, /Escalated: 4 unverified self-recoveries in 7d/);

  for (const rendered of [attentionHtml(digest), buildText(digest)]) {
    assert.match(rendered, /FlappingAlert \(4x in 7d\)/);
    assert.match(rendered, /Escalated: 4 unverified self-recoveries in 7d/);
  }
});

test('mirror alerts (financial_alerts:* and drift_incident:*) are deduplicated when canonical base exists, and drills/tests are excluded', () => {
  const rows = [
    // Canonical lightning_alerts (3x) plus its financial_alerts: and drift_incident: mirrors
    ...[1, 2, 3].flatMap((n) => ([
      { id: n * 10 + 1, source: 's', alertname: 'lightning_alerts', event_key: `l${n}:resolved`, status: 'resolved', investigation_status: 'new', received_at: isoAgo(n), payload: { resolves: `l${n}` } },
      { id: n * 10 + 2, source: 's', alertname: 'financial_alerts:lightning_alerts', event_key: `fl${n}:resolved`, status: 'resolved', investigation_status: 'new', received_at: isoAgo(n), payload: { resolves: `fl${n}` } },
      { id: n * 10 + 3, source: 's', alertname: 'drift_incident:financial_alerts:lightning_alerts', event_key: `dl${n}:resolved`, status: 'resolved', investigation_status: 'new', received_at: isoAgo(n), payload: { resolves: `dl${n}` } },
    ])),
    // Standalone mirror with no base row must NOT be dropped
    ...[1, 2, 3].map((n) => ({
      id: 100 + n, source: 's', alertname: 'financial_alerts:OrphanMirrorAlert', event_key: `om${n}:resolved`, status: 'resolved', investigation_status: 'new', received_at: isoAgo(n), payload: { resolves: `om${n}` },
    })),
    // Drill, test, and informational rows must NEVER count
    ...[1, 2, 3].map((n) => ({
      id: 200 + n, source: 's', alertname: 'DrillOnlyAlert', event_key: `dr${n}:resolved`, status: 'resolved', investigation_status: 'new', received_at: isoAgo(n), payload: { resolves: `dr${n}`, drill: true },
    })),
    ...[1, 2, 3].map((n) => ({
      id: 300 + n, source: 's', alertname: 'InformationalOnlyAlert', event_key: `in${n}:resolved`, status: 'resolved', investigation_status: 'informational', received_at: isoAgo(n), payload: { resolves: `in${n}` },
    })),
    ...[1, 2, 3].map((n) => ({
      id: 400 + n, source: 's', alertname: 'TestOnlyAlert', event_key: `ts${n}:resolved`, status: 'resolved', investigation_status: 'test', received_at: isoAgo(n), payload: { resolves: `ts${n}` },
    })),
  ];

  const rollup = computeAlertRecurrenceRollup(rows, { nowMs: NOW });
  assert.deepEqual(rollup.by_alert_type.map((r) => [r.alertname, r.recurrence_count_7d, r.escalated]), [
    ['financial_alerts:OrphanMirrorAlert', 3, true],
    ['lightning_alerts', 3, true],
  ]);
  assert.equal(rollup.escalated.length, 2);
});
