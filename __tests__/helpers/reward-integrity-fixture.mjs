import { createHash } from 'node:crypto';

export const fixtureId = n => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
export const fixtureHash = value => createHash('md5').update(value).digest('hex');
export const syntheticCohorts = {
  p_streak_hashes: [1, 2, 3, 4].map(n => fixtureHash(`Dec7-streak-30-recovery:${fixtureId(n)}`)),
  p_mission_hashes: [101, 102, 103, 104].map(n => fixtureHash(`Dec7-mission-recovery:${fixtureId(n)}:2026-12-${n === 104 ? '07' : '06'}`)),
};
export const checkKeys = ['coverage', 'balance_mirrors', 'negative_balances', 'references',
  'classification', 'receipt_amount', 'budget_receipts', 'monthly_caps', 'historical_streak',
  'historical_missions', 'historical_duplicates', 'historical_mismatch', 'mission_receipts',
  'mission_pending', 'recovery_installation'];

export function snapshotFixture() {
  return {
    schemaVersion: 'reward-integrity-v1', generatedAt: '2026-12-09T18:00:00+00:00',
    timezone: 'America/Chicago', period: '2026-12',
    outstanding: { diamonds: 400, users: 8, truncated: false },
    flow: Object.fromEntries([
      ...['issued24h', 'issued30d', 'redeemed24h', 'redeemed30d', 'credits24h', 'credits30d',
        'debits24h', 'debits30d', 'netFlow24h', 'netFlow30d', 'purchased24h', 'purchased30d',
        'rewardIssued24h', 'rewardIssued30d', 'refundCredits24h', 'refundCredits30d',
        'transferCredits24h', 'transferCredits30d', 'ledgerRows'].map(key => [key, 0]),
      ['truncated', false],
    ]),
    recirculation: { windowDays: 30, recirculated: 0, leaked: 0, transfers: 0, clawbacks: 0,
      unclassified: 0, unclassifiedTypes: [], byType: [] },
    topEarners: [], monthlyCap: { free: 3300, vip: 4500 },
    budgets: { period: '2026-12', mode: 'forecast', truncated: false, engines: [] },
    integrity: { status: 'verified', coverage: ['Synthetic receipt coverage'],
      checks: checkKeys.map(key => ({ key, label: key, status: 'pass', count: 0, diamonds: null, reason: 'Fixture' })),
      outstandingEarned: { cases: 0, diamonds: 0, reviewCases: 0, totalComplete: true },
      historical: { missionCases: 4, missionPaid: 4, missionUnpaid: 0, missionUnresolved: 0,
        missionDuplicate: 0, missionMismatch: 0, streakCases: 4, streakPaid: 4, streakInconsistent: 0,
        recoveryInstalled: false, recoveryTableExists: false, recoveryMigrationRegistered: false },
      missionPolicyRefusals: 0,
    }, notes: [],
  };
}
