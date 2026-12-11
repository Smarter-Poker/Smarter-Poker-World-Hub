import assert from 'node:assert/strict';
import test from 'node:test';
import { diamondUsd, normalizeFinancialIntegritySnapshot as normalize, rewardIntegrityCohorts } from '../src/lib/rewards/financialIntegrity.mjs';
import { snapshotFixture, syntheticCohorts } from './helpers/reward-integrity-fixture.mjs';

test('receipt normalization preserves actual quantities and separate supply flows', () => {
  const raw = snapshotFixture();
  raw.flow.issued30d = 120; raw.flow.credits30d = 420; raw.flow.refundCredits30d = 100;
  raw.flow.transferCredits30d = 200; raw.flow.netFlow30d = -20;
  raw.budgets.engines = [{ engine: 'training', budgetDiamonds: 100, spentDiamonds: 120,
    remainingDiamonds: -20, percentUsed: 120, planStatus: 'above_plan' }];
  const result = normalize(raw);
  assert.equal(result.integrity.status, 'verified');
  assert.equal(result.flow.issued30dUsd, 1.2);
  assert.equal(result.flow.credits30dUsd, 4.2);
  assert.equal(result.flow.netFlow30dUsd, -0.2);
  assert.equal(result.budgets.engines[0].spentUsd, 1.2);
  assert.equal(result.budget, null);
  assert.equal(result.platformMonthlyBudgetConfig, null);
  assert.equal(raw.flow.issued30dUsd, undefined, 'normalization does not mutate source');
});

test('missing, incompatible or partial snapshots cannot produce a healthy verdict', () => {
  for (const mutate of [
    s => { s.schemaVersion = 'future'; }, s => { s.timezone = 'UTC'; },
    s => { s.generatedAt = 'never'; }, s => { s.integrity.checks.pop(); },
    s => { s.integrity.checks.push(s.integrity.checks[0]); },
    s => { s.integrity.coverage = []; }, s => { delete s.flow.credits24h; },
    s => { s.budgets.mode = 'circuit_breaker'; }, s => { s.budgets.period = '2026-11'; },
  ]) {
    const s = snapshotFixture(); mutate(s); assert.throws(() => normalize(s));
  }
  assert.throws(() => normalize(null));
});

test('unknown coverage stays unknown and a known discrepancy stays visible', () => {
  const s = snapshotFixture();
  s.integrity.checks[0].status = 'unknown';
  assert.equal(normalize(s).integrity.status, 'unknown');
  s.integrity.checks[1].status = 'attention'; s.integrity.checks[1].count = 1;
  assert.equal(normalize(s).integrity.status, 'attention');
  for (const field of ['flow', 'outstanding', 'budgets']) {
    const bounded = snapshotFixture(); bounded[field].truncated = true;
    assert.equal(normalize(bounded).integrity.status, 'unknown');
  }
});

test('null counts cannot silently pass and unknown earned totals cannot verify', () => {
  const s = snapshotFixture(); s.integrity.checks[1].count = null;
  assert.throws(() => normalize(s), /integrity check/);
  s.integrity.checks[1].status = 'unknown';
  assert.equal(normalize(s).integrity.checks[1].count, null);
  const missing = snapshotFixture();
  missing.integrity.outstandingEarned = { cases: null, diamonds: null, reviewCases: null, totalComplete: false };
  assert.equal(normalize(missing).integrity.status, 'unknown');
  missing.integrity.outstandingEarned.totalComplete = true;
  assert.throws(() => normalize(missing), /coverage/);
});

test('unresolved monetary evidence remains explicit beside a confirmed unpaid subtotal', () => {
  const s = snapshotFixture();
  s.integrity.outstandingEarned = { cases: 2, diamonds: 8, reviewCases: 1, totalComplete: false };
  const result = normalize(s);
  assert.equal(result.integrity.status, 'attention');
  assert.deepEqual(result.integrity.outstandingEarned, s.integrity.outstandingEarned);
});

test('financial numbers reject unsafe precision, strings, fractions and negative unsigned quantities', () => {
  for (const value of [Number.MAX_SAFE_INTEGER + 1, '4', 4.2, NaN, Infinity, -1]) {
    const s = snapshotFixture(); s.flow.issued24h = value;
    assert.throws(() => normalize(s));
  }
  assert.equal(diamondUsd(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER / 100);
  assert.equal(diamondUsd(null), null);
});

test('non-text render fields and unrecognized categories are rejected before reaching React', () => {
  for (const mutate of [
    s => { s.notes = [{}]; }, s => { s.integrity.checks[0].label = {}; },
    s => { s.recirculation.unclassifiedTypes = [{}]; },
    s => { s.recirculation.byType = [{ type: {}, bucket: 'leaked', diamonds: 1 }]; },
    s => { s.budgets.engines = [{ engine: {}, budgetDiamonds: null, spentDiamonds: 0, remainingDiamonds: null, percentUsed: null, planStatus: 'unset' }]; },
  ]) {
    const s = snapshotFixture(); mutate(s); assert.throws(() => normalize(s));
  }
});

test('private cohorts are optional, strict and never embedded in the response', () => {
  assert.deepEqual(rewardIntegrityCohorts({}), { p_streak_hashes: null, p_mission_hashes: null });
  assert.deepEqual(rewardIntegrityCohorts({
    REWARD_INTEGRITY_STREAK_HASHES: syntheticCohorts.p_streak_hashes.join(', '),
    REWARD_INTEGRITY_MISSION_HASHES: syntheticCohorts.p_mission_hashes.join(','),
  }), syntheticCohorts);
  for (const value of ['bad', syntheticCohorts.p_streak_hashes.slice(0, 3).join(','),
    Array(4).fill(syntheticCohorts.p_streak_hashes[0]).join(','), `"${syntheticCohorts.p_streak_hashes.join(',')}"`]) {
    assert.throws(() => rewardIntegrityCohorts({ REWARD_INTEGRITY_STREAK_HASHES: value }),
      error => error.message === 'Invalid private reward integrity cohort configuration');
  }
});
