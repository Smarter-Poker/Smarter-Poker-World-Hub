#!/usr/bin/env node
/**
 * Read-Only Training Ledger & Catalog Integrity Audit
 * -----------------------------------------------------------------------------
 * Verifies:
 *  1. All 107 catalog games meet minimum approved question floors.
 *  2. Zero duplicate active approvals exist for any (gameId, questionId).
 *  3. Every approved review entry carries valid SHA-256 fingerprint strings.
 *  4. Zero projection mismatches between TRAINING_LIBRARY and the review ledger.
 *  5. Zero revoked IDs appear in active candidate selections.
 */

import TRAINING_LIBRARY from '../../src/data/TRAINING_LIBRARY.js';
import { APPROVED_TRAINING_QUESTION_REVIEWS } from '../../src/lib/training/approvedQuestionReviews.mjs';
import { buildTrainingAdminCoverageSummary } from '../../src/lib/training/adminReviewInventory.mjs';
import { reviewedTrainingQuestionCandidateIds } from '../../src/lib/training/questionReviewGate.mjs';

const SHA256_RE = /^[a-f0-9]{64}$/i;

export function runTrainingLedgerIntegrityAudit() {
  const summary = buildTrainingAdminCoverageSummary({
    library: TRAINING_LIBRARY,
    ledger: APPROVED_TRAINING_QUESTION_REVIEWS,
    reportRows: [],
  });

  const seenActive = new Set();
  const revokedKeys = new Set();
  let duplicateActiveApprovals = 0;
  let invalidFingerprints = 0;

  const ledgerEntries = Array.isArray(APPROVED_TRAINING_QUESTION_REVIEWS)
    ? APPROVED_TRAINING_QUESTION_REVIEWS
    : (Array.isArray(APPROVED_TRAINING_QUESTION_REVIEWS?.reviews) ? APPROVED_TRAINING_QUESTION_REVIEWS.reviews : []);

  for (const entry of ledgerEntries) {
    if (!entry || typeof entry !== 'object') continue;
    const key = `${entry.gameId || ''}::${entry.questionId || ''}`;
    if (entry.status === 'revoked') {
      revokedKeys.add(key);
      continue;
    }
    if (entry.status !== 'approved') continue;
    if (seenActive.has(key)) duplicateActiveApprovals += 1;
    seenActive.add(key);

    if (
      typeof entry.questionFingerprint !== 'string'
      || !SHA256_RE.test(entry.questionFingerprint)
      || typeof entry.solutionFingerprint !== 'string'
      || !SHA256_RE.test(entry.solutionFingerprint)
      || typeof entry.sourceFingerprint !== 'string'
      || !SHA256_RE.test(entry.sourceFingerprint)
    ) {
      invalidFingerprints += 1;
    }
  }

  let leakedRevokedSelections = 0;
  for (const game of TRAINING_LIBRARY) {
    const activeIds = reviewedTrainingQuestionCandidateIds(APPROVED_TRAINING_QUESTION_REVIEWS, game.id);
    for (const qid of activeIds) {
      if (revokedKeys.has(`${game.id}::${qid}`)) {
        leakedRevokedSelections += 1;
      }
    }
  }

  const failures = [];
  if (summary.totals.playableGames !== summary.totals.totalGames) {
    failures.push(`Playable games ${summary.totals.playableGames}/${summary.totals.totalGames}`);
  }
  if (summary.totals.gamesBelowMinimum > 0) {
    failures.push(`Games below minimum floor: ${summary.totals.gamesBelowMinimum}`);
  }
  if (summary.totals.projectionMismatchCount > 0) {
    failures.push(`Projection mismatches: ${summary.totals.projectionMismatchCount}`);
  }
  if (duplicateActiveApprovals > 0) {
    failures.push(`Duplicate active approvals: ${duplicateActiveApprovals}`);
  }
  if (invalidFingerprints > 0) {
    failures.push(`Invalid SHA-256 fingerprints: ${invalidFingerprints}`);
  }
  if (leakedRevokedSelections > 0) {
    failures.push(`Leaked revoked selections: ${leakedRevokedSelections}`);
  }

  return {
    ok: failures.length === 0,
    totalGames: summary.totals.totalGames,
    playableGames: summary.totals.playableGames,
    totalApproved: summary.totals.totalApproved,
    totalRevoked: summary.totals.totalRevoked,
    duplicateActiveApprovals,
    invalidFingerprints,
    leakedRevokedSelections,
    failures,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = runTrainingLedgerIntegrityAudit();
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exit(1);
}
