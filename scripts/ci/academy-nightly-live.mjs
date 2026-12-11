/**
 * The nightly live Poker Academy check (.github/workflows/academy-nightly-live-check.yml).
 *
 * The release verification (training-phase6-public-certificate.mjs) proves one
 * named revision, so it insists that the checked-out source IS that revision.
 * The nightly check asks a different question: does the Academy that is live
 * right now still work? It therefore takes the revision production reports
 * (/api/health) as the expected one, and the verifier confirms the deployment
 * it walks really serves that revision before anything else. It walks the
 * Academy only as the isolated qualification learner (academy-qa-learner.mjs).
 */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { validateImmutableDeploymentUrl } from '../training-phase6-production-delivery-attestation.mjs';
import { collectAcademy } from './training-phase6-public-certificate.mjs';

export function nightlyConfig(env) {
  assert.equal(env.GITHUB_REF, 'refs/heads/main', 'the nightly check runs from main');
  assert.match(env.SERVING_SHA || '', /^[a-f0-9]{40}$/, 'the serving revision is required');
  for (const key of ['ACADEMY_QA_PASSWORD', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'PUBLIC_EVIDENCE']) assert.ok(env[key], `${key} required`);
  assert.equal(env.NEXT_PUBLIC_SUPABASE_URL, 'https://kuklfnapbkmacvwxktbh.supabase.co');
  return { origin: validateImmutableDeploymentUrl(env.DEPLOYMENT_URL), expectedSha: env.SERVING_SHA, verifyRecovery: false, verifyReplay: false, academy: true };
}

export async function runNightly(env = process.env, runtime = {}) {
  const config = nightlyConfig(env);
  return await collectAcademy({ ...env, TRAINING_VERIFICATION: 'academy' }, config, runtime);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runNightly().catch((error) => { console.error('ACADEMY_NIGHTLY_LIVE_CHECK_FAILED: ' + (error?.message || error)); process.exitCode = 1; });
}
