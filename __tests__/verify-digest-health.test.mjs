/**
 * Unit tests for read-only pre-digest health check `scripts/ops/verify-digest-health.mjs` (2026-12-26).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  collectDigestHealthInputs,
  evaluateDigestHealth,
  findOpenAlertsWithLiveFix,
} from '../scripts/ops/verify-digest-health.mjs';

test('evaluateDigestHealth returns pass when all checks are clean', () => {
  const report = evaluateDigestHealth({
    unmappedMetaAds: [],
    autoInferredMappings: [],
    overdueTournaments: [],
    credentialAlerts: [],
    openAlertsWithLiveFix: [],
  });
  assert.equal(report.ok, true);
  assert.equal(report.status, 'pass');
  assert.deepEqual(report.failures, []);
  assert.deepEqual(report.warnings, []);
});

test('evaluateDigestHealth returns warn (ok=true) for auto_inferred review items and expiring_soon credentials', () => {
  const report = evaluateDigestHealth({
    unmappedMetaAds: [],
    autoInferredMappings: [{ adId: '123', offerType: 'chips25' }],
    overdueTournaments: [],
    credentialAlerts: [{ id: 1, severity: 'warning', payload: { variable: 'GH_PAT', state: 'expiring', expiry_status: 'expiring_soon', expires_at: '2027-01-02T00:00:00.000Z' } }],
    openAlertsWithLiveFix: [],
  });
  assert.equal(report.ok, true);
  assert.equal(report.status, 'warn');
  assert.equal(report.warnings.length, 2);
  assert.equal(report.checks.auto_inferred_mappings.count, 1);
  assert.equal(report.checks.credential_watch.expiring_soon_count, 1);
});

test('evaluateDigestHealth fails on unmapped Meta ads, overdue tournaments, rejected credentials, or open alerts with live fixes', () => {
  const report = evaluateDigestHealth({
    unmappedMetaAds: [{ adId: '999', leads: 4 }],
    autoInferredMappings: [],
    overdueTournaments: [{ id: 't1', name: 'Nightly', status: 'scheduled' }],
    credentialAlerts: [{ id: 2, severity: 'critical', payload: { variable: 'STRIPE_SECRET_KEY', state: 'rejected' } }],
    openAlertsWithLiveFix: [{ id: 50, alertname: 'Foo', fixing_pr: '#4900 abcdef1234', commit_sha: 'abcdef1234' }],
  });
  assert.equal(report.ok, false);
  assert.equal(report.status, 'fail');
  assert.equal(report.failures.length, 4);
  assert.equal(report.checks.unmapped_meta_ads.ok, false);
  assert.equal(report.checks.overdue_tournaments.ok, false);
  assert.equal(report.checks.credential_watch.ok, false);
  assert.equal(report.checks.open_alerts_with_live_fix.ok, false);
});

test('findOpenAlertsWithLiveFix detects open alerts whose fixing_pr SHA is an ancestor of liveSha', async () => {
  const matches = await findOpenAlertsWithLiveFix(
    [
      { id: 1, alertname: 'A', investigation_status: 'investigating', investigation: { fixing_pr: '#4900 aaaaaaa111' } },
      { id: 2, alertname: 'B', investigation_status: 'new', investigation: { fixing_pr: '#4901 bbbbbbb222' } },
      { id: 3, alertname: 'C', investigation_status: 'verified_fixed', investigation: { fixing_pr: '#4902 aaaaaaa111' } },
    ],
    { liveSha: 'deadbeef1234', isAncestor: (sha) => sha === 'aaaaaaa111' },
  );
  assert.deepEqual(matches, [{ id: 1, alertname: 'A', fixing_pr: '#4900 aaaaaaa111', commit_sha: 'aaaaaaa111' }]);
});

test('collectDigestHealthInputs is strictly read-only (forbids insert/update/upsert/delete)', async () => {
  const forbid = (op) => () => { assert.fail(`verify-digest-health must never call ${op}`); };
  const makeQuery = (data = []) => {
    const q = {
      select: () => q,
      eq: () => q,
      in: () => q,
      is: () => q,
      lt: () => q,
      gte: () => q,
      not: () => q,
      order: () => q,
      limit: () => Promise.resolve({ data, error: null }),
    };
    return q;
  };
  const supabase = {
    from() {
      return {
        ...makeQuery([]),
        insert: forbid('insert'),
        update: forbid('update'),
        upsert: forbid('upsert'),
        delete: forbid('delete'),
      };
    },
  };
  const inputs = await collectDigestHealthInputs(supabase, { liveSha: 'deadbeef1234', isAncestor: () => false });
  const report = evaluateDigestHealth(inputs);
  assert.equal(report.ok, true);
  assert.equal(report.status, 'pass');
});
