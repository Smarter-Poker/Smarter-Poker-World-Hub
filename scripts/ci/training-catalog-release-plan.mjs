import assert from 'node:assert/strict';
import { appendFile, readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { TRAINING_LIBRARY } from '../../src/data/TRAINING_LIBRARY.js';
import { readDeploymentIdentity, validateImmutableDeploymentUrl } from '../training-phase6-production-delivery-attestation.mjs';
import { CATALOG_ORIGIN, selectCatalogGames } from './training-catalog-live.mjs';

const VIEWPORTS = ['mobile', 'desktop'];
const RECOVERY_GAMES = ['cash-001', 'mtt-013'];
const MODES = ['authority', 'academy', 'academy-full', 'catalog', ...VIEWPORTS.flatMap(width => [`results-${width}`, `replay-${width}`])];
const GAME_BATCH_SIZE = 35;
const RELEASE_REQUEST = new URL('../../.github/training-release-verification.json', import.meta.url);
const RELEASE_WAIT_MS = 17 * 60_000;
const POLL_INTERVAL_MS = 30_000;

function singleLine(value, name) {
  assert.ok(typeof value === 'string' && !/[\u0000-\u001f\u007f]/u.test(value), `invalid ${name}`);
  return value;
}

function slug(value, name) {
  assert.match(singleLine(value, name), /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `invalid ${name}`);
  assert.ok(value.length <= 80, `invalid ${name}`);
}

export function validateTrainingReleaseRequest(request) {
  assert.ok(request && typeof request === 'object' && !Array.isArray(request), 'invalid release request');
  assert.deepEqual(Object.keys(request).sort(), ['request', 'suite'], 'unexpected release request fields');
  assert.equal(request.suite, 'full-catalog', 'unsupported release suite');
  slug(request.request, 'release request slug');
  return request;
}

export function buildTrainingReleaseJobs(catalogGameIds) {
  assert.ok(Array.isArray(catalogGameIds), 'expected a catalog of game IDs');
  for (const id of catalogGameIds) slug(id, 'Training game ID');
  const ids = new Set(catalogGameIds);
  assert.equal(ids.size, catalogGameIds.length, 'duplicate Training game ID');
  assert.ok(RECOVERY_GAMES.every(id => ids.has(id)), 'missing a required recovery game');
  const remaining = catalogGameIds.filter(id => !RECOVERY_GAMES.includes(id));
  const jobs = VIEWPORTS.map(width => ({
    verification: `results-${width}`, game_ids: RECOVERY_GAMES.join(','), verify_recovery: true, artifact_suffix: `-recovery-${width}`,
  }));
  for (const width of VIEWPORTS) {
    jobs.push({ verification: `replay-${width}`, game_ids: '', verify_recovery: false, artifact_suffix: `-replay-${width}` });
  }
  for (const width of VIEWPORTS) {
    for (let start = 0; start < remaining.length; start += GAME_BATCH_SIZE) {
      const chunk = 1 + start / GAME_BATCH_SIZE;
      jobs.push({
        verification: `results-${width}`, game_ids: remaining.slice(start, start + GAME_BATCH_SIZE).join(','),
        verify_recovery: false, artifact_suffix: `-results-${width}-${chunk}`,
      });
    }
  }
  return jobs;
}

async function readReleaseRequest() {
  return JSON.parse(await readFile(RELEASE_REQUEST, 'utf8'));
}

function manualJob(env, catalogGameIds) {
  const verification = env.REQUESTED_VERIFICATION || 'authority';
  const gameIds = singleLine(env.REQUESTED_GAME_IDS || '', 'requested game IDs');
  const recovery = env.REQUESTED_VERIFY_RECOVERY || 'false';
  assert.ok(MODES.includes(verification), 'unknown verification');
  assert.ok(['true', 'false'].includes(recovery), 'recovery verification must be a boolean');
  assert.ok(!gameIds.trim() || verification.startsWith('results-'), 'game filters only apply to results verification');
  assert.ok(recovery === 'false' || (verification.startsWith('results-') && gameIds.trim()), 'recovery requires explicit results games');
  if (gameIds.trim()) selectCatalogGames(catalogGameIds.map(id => ({ id })), gameIds);
  return { verification, game_ids: gameIds, verify_recovery: recovery === 'true', artifact_suffix: '' };
}

async function waitForServingRelease(sha, { fetchFn, sleep, now }) {
  const deadline = now() + RELEASE_WAIT_MS;
  const limit = 1 + Math.ceil(RELEASE_WAIT_MS / POLL_INTERVAL_MS);
  for (let attempt = 0; attempt < limit && now() < deadline; attempt++) {
    let health;
    try {
      const response = await fetchFn(`${CATALOG_ORIGIN}/api/health?trainingRelease=${now()}`, {
        headers: { 'cache-control': 'no-cache' }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15_000),
      });
      if (response.status === 200) health = await response.json();
    } catch {
      // A transient failure or the old deployment can occur during alias promotion.
    }
    if (health?.commitSha === sha && health?.version === sha && health?.status === 'ok'
      && health?.checks?.db?.status === 'ok' && health?.checks?.trainingGradingReceipt?.status === 'ok') {
      const reported = singleLine(health.deploymentUrl, 'serving deployment URL');
      const origin = validateImmutableDeploymentUrl(reported.includes('://') ? reported : `https://${reported}`);
      assert.match(singleLine(health.deploymentId, 'deployment ID'), /^dpl_[a-zA-Z0-9]{1,196}$/, 'invalid deployment ID');
      // Confirm the immutable origin and SHA through the same canonical reader the signed-in collectors use.
      let identity;
      try {
        identity = await readDeploymentIdentity(CATALOG_ORIGIN, sha, { fetchFn, now, expectedDeploymentOrigin: origin });
      } catch {
        // A rolling alias or a transient second read must earn a fresh pair of matching observations.
      }
      if (identity?.deploymentId === health.deploymentId) return identity;
    }
    const remaining = deadline - now();
    if (remaining > 0 && attempt + 1 < limit) await sleep(Math.min(POLL_INTERVAL_MS, remaining));
  }
  throw new Error('Canonical Training deployment did not become healthy at the requested SHA before the release deadline');
}

export async function resolveTrainingReleasePlan(env, {
  catalogGameIds = TRAINING_LIBRARY.map(game => game.id),
  readRequest = readReleaseRequest, fetchFn = globalThis.fetch, sleep = delay, now = Date.now,
} = {}) {
  assert.equal(env.GITHUB_REF, 'refs/heads/main', 'protected main required');
  assert.equal(env.GITHUB_REF_PROTECTED, 'true', 'protected main required');
  const sha = singleLine(env.GITHUB_SHA, 'Git SHA');
  assert.match(sha, /^[a-f0-9]{40}$/, 'expected a full Git SHA');
  let jobs;
  let deploymentUrl;
  if (env.GITHUB_EVENT_NAME === 'workflow_dispatch') {
    assert.equal(env.REQUESTED_EXPECTED_SHA, sha, 'source identity mismatch');
    deploymentUrl = validateImmutableDeploymentUrl(singleLine(env.REQUESTED_DEPLOYMENT_URL, 'requested deployment URL'));
    if (env.REQUESTED_VERIFICATION === 'production-catalog') {
      assert.ok(!env.REQUESTED_GAME_IDS && (!env.REQUESTED_VERIFY_RECOVERY || env.REQUESTED_VERIFY_RECOVERY === 'false'),
        'production catalog always verifies the entire release');
      // Only a deployment observed twice on the public host can receive the
      // audit session. The operator cannot supply or override the deployment ID.
      const serving = await waitForServingRelease(sha, { fetchFn, sleep, now });
      assert.equal(serving.deploymentUrl, deploymentUrl, 'public deployment URL differs');
      jobs = buildTrainingReleaseJobs(catalogGameIds).map(job => ({ ...job, production_id: serving.deploymentId }));
    } else {
      jobs = [manualJob(env, catalogGameIds)];
    }
  } else {
    assert.equal(env.GITHUB_EVENT_NAME, 'push', 'unsupported release event');
    validateTrainingReleaseRequest(await readRequest());
    jobs = buildTrainingReleaseJobs(catalogGameIds);
    deploymentUrl = (await waitForServingRelease(sha, { fetchFn, sleep, now })).deploymentUrl;
  }
  return { matrix: { include: jobs }, expected_sha: sha, deployment_url: deploymentUrl };
}

export async function writeTrainingReleaseOutputs(outputPath, plan) {
  const matrix = singleLine(JSON.stringify(plan.matrix), 'matrix output');
  const sha = singleLine(plan.expected_sha, 'Git SHA output');
  assert.match(sha, /^[a-f0-9]{40}$/);
  const url = validateImmutableDeploymentUrl(singleLine(plan.deployment_url, 'deployment URL output'));
  await appendFile(outputPath, `matrix=${matrix}\nexpected_sha=${sha}\ndeployment_url=${url}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await writeTrainingReleaseOutputs(process.env.GITHUB_OUTPUT, await resolveTrainingReleasePlan(process.env));
  } catch (error) {
    console.error('Training release planning failed:', error.message);
    process.exitCode = 1;
  }
}
