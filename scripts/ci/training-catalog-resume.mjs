import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { TRAINING_LIBRARY } from '../../src/data/TRAINING_LIBRARY.js';
import { validateImmutableDeploymentUrl } from '../training-phase6-production-delivery-attestation.mjs';

import { completeCatalogMathProof, requiresCatalogMathProof } from './training-catalog-math-proof.mjs';

const REPOSITORY = 'https://github.com/Smarter-Poker/Smarter-Poker-World-Hub';
const VERIFICATIONS = ['results-mobile', 'results-desktop'];

function deploymentKey(sha, url) {
  assert.match(sha, /^[a-f0-9]{40}$/, 'expected a full Git SHA');
  return sha + ' ' + validateImmutableDeploymentUrl(url);
}

function scopedReviews(reviews, target, ids) {
  const allowed = new Map();
  for (const review of reviews) {
    assert.equal(deploymentKey(review.to.sha, review.to.url), target, 'review target deployment differs');
    const from = deploymentKey(review.from.sha, review.from.url);
    assert.notEqual(from, target, 'the review must identify an earlier deployment');
    const source = review.from.sha === review.to.sha ? '/commit/' + review.to.sha
      : '/compare/' + review.from.sha + '...' + review.to.sha;
    assert.equal(review.source_evidence, REPOSITORY + source, 'expected source comparison for this build pair');
    assert.equal(new URL(review.runtime_evidence).protocol, 'https:', 'link the runtime and database review');
    assert.notEqual(review.runtime_evidence, review.source_evidence, 'source alone cannot establish runtime equivalence');
    assert.ok(Array.isArray(review.game_ids) && review.game_ids.length > 0, 'review must list equivalent games');
    const games = allowed.get(from) || new Set();
    for (const id of review.game_ids) {
      assert.ok(ids.has(id), 'review names a game outside the target catalog');
      games.add(id);
    }
    allowed.set(from, games);
  }
  return allowed;
}

function completeResult(row, recovery) {
  // Older reports counted decisions only. Extra streets count when the collector
  // also verified all 20 opening hands against the saved campaign receipt.
  const completeHands = row.recordedHands === undefined
    ? row.recordedDecisions === 20
    : row.recordedHands === 20 && Number.isSafeInteger(row.recordedDecisions) && row.recordedDecisions >= row.recordedHands;
  return row.status === 'passed' && completeHands
    && (!requiresCatalogMathProof(row.gameId) || completeCatalogMathProof(row.mathCurriculum))
    && Number.isSafeInteger(row.diamondsEarned) && row.diamondsEarned >= 0
    && typeof row.diamondDailyCapRefused === 'boolean'
    && (!row.diamondDailyCapRefused || row.diamondsEarned === 0)
    && (!recovery || (row.recoveryVerified === true && row.catalogReturnVerified === true));
}

export function planCatalogResume({ expected_sha, deployment_url, verification, reports, reviews = [], catalog = TRAINING_LIBRARY }) {
  assert.ok(VERIFICATIONS.includes(verification), 'select results-mobile or results-desktop');
  const target = deploymentKey(expected_sha, deployment_url);
  const ids = new Set(catalog.map(game => game.id));
  const allowed = scopedReviews(reviews, target, ids);
  const observations = new Map();
  for (const report of reports) {
    if (report.viewport !== verification.slice('results-'.length)) continue;
    const source = deploymentKey(report.expectedSha, report.deployment?.deploymentUrl);
    assert.ok(report.expectedSha === report.deployment.commitSha && report.expectedSha === report.deployment.version,
      'receipt commit or version disagrees with its expected SHA');
    assert.ok(typeof report.deployment.deploymentId === 'string' && report.deployment.deploymentId.trim(), 'missing deployment ID');
    const direct = source === target;
    if (!direct && !allowed.has(source)) continue;
    assert.ok(Array.isArray(report.requestedGames) && Array.isArray(report.results), 'invalid public catalog receipt');
    const requested = new Set(report.requestedGames);
    assert.equal(requested.size, report.requestedGames.length, 'duplicate requested game');
    const seen = new Set();
    for (const row of report.results) {
      assert.ok(requested.has(row.gameId) && !seen.has(row.gameId), 'unrequested or duplicated game result');
      seen.add(row.gameId);
      if (!ids.has(row.gameId) || (!direct && !allowed.get(source).has(row.gameId))) continue;
      // Newer attempts at the target take precedence over any earlier-build observations.
      if (!direct && observations.get(row.gameId)?.direct) continue;
      observations.set(row.gameId, { direct, passed: completeResult(row, report.verifyRecovery === true) });
    }
  }
  const remaining = [...ids].filter(id => !observations.get(id)?.passed);
  const directCount = [...observations.values()].filter(value => value.direct && value.passed).length;
  return {
    games: ids.size, tested_on_target: directCount, reviewed_earlier: ids.size - remaining.length - directCount,
    remaining: remaining.length,
    workflow_inputs: remaining.length ? { verification, expected_sha, deployment_url, game_ids: remaining.join(',') } : null,
  };
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { expected_sha: { type: 'string' }, deployment_url: { type: 'string' },
      verification: { type: 'string' }, review: { type: 'string', multiple: true, default: [] } },
  });
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  assert.equal(git(['rev-parse', 'HEAD']).trim(), values.expected_sha, 'check out the target SHA to use its catalog');
  git(['diff', '--quiet', 'HEAD', '--', 'src/data/TRAINING_LIBRARY.js']);
  const read = path => JSON.parse(readFileSync(path, 'utf8'));
  const plan = planCatalogResume({ ...values, reports: positionals.map(read), reviews: values.review.map(read) });
  console.log(JSON.stringify(plan, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
