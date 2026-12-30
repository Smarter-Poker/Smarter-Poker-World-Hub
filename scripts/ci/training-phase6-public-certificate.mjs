import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runProductionDeliveryAttestation, validateDesignatedAuditAuthState, validateImmutableDeploymentUrl } from '../training-phase6-production-delivery-attestation.mjs';
import { assertAcademyQaLearner, readMintedAcademySession } from './academy-qa-learner.mjs';

export const AUDIT_UUID = '2d1cd6c3-5700-4af9-a271-d4863fdab20d';
// The Academy writes lesson progress, attempts and rewards: it runs only as the
// isolated qualification learner (academy-qa-learner.mjs), never AUDIT_UUID.
export const ACADEMY_VERIFICATIONS = Object.freeze(['academy', 'academy-full']);
export function validateConfig(env) {
  const verifyReplay = ['replay-mobile', 'replay-desktop'].includes(env.TRAINING_VERIFICATION);
  assert.ok(verifyReplay || ['authority', 'academy', 'academy-full', 'catalog', 'results-mobile', 'results-desktop'].includes(env.TRAINING_VERIFICATION || 'authority'), 'unknown verification');
  assert.ok(!env.TRAINING_GAME_IDS?.trim() || env.TRAINING_VERIFICATION?.startsWith('results-'),
    'game filters only apply to results verification');
  const recoveryInput = env.TRAINING_VERIFY_RECOVERY || 'false';
  assert.ok(['true', 'false'].includes(recoveryInput), 'recovery verification must be a boolean');
  const verifyRecovery = recoveryInput === 'true';
  assert.ok(!verifyRecovery || (env.TRAINING_VERIFICATION?.startsWith('results-') && env.TRAINING_GAME_IDS?.trim()),
    'recovery verification requires results mode and explicit game IDs');
  assert.equal(env.GITHUB_REF, 'refs/heads/main', 'protected main required');
  assert.match(env.EXPECTED_SHA || '', /^[a-f0-9]{40}$/);
  assert.equal(env.GITHUB_SHA, env.EXPECTED_SHA, 'source identity mismatch');
  const academy = ACADEMY_VERIFICATIONS.includes(env.TRAINING_VERIFICATION);
  const credentials = academy ? ['ACADEMY_QA_SESSION_FILE'] : ['TEST_USER_EMAIL', 'TEST_USER_PASSWORD'];
  for (const key of [...credentials, 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'RUNNER_TEMP', 'PUBLIC_EVIDENCE']) assert.ok(env[key], `${key} required`);
  assert.equal(env.NEXT_PUBLIC_SUPABASE_URL, 'https://kuklfnapbkmacvwxktbh.supabase.co');
  const productionId = env.TRAINING_PRODUCTION_ID || '';
  if (productionId) {
    assert.match(productionId, /^dpl_[a-zA-Z0-9]{1,196}$/);
    assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch');
    assert.equal(env.GITHUB_REF_PROTECTED, 'true');
    assert.ok(verifyReplay || env.TRAINING_VERIFICATION?.startsWith('results-'));
    assert.ok(env.VERCEL_AUTOMATION_BYPASS_SECRET, 'protected deployment access required');
  }
  return { origin: validateImmutableDeploymentUrl(env.DEPLOYMENT_URL), expectedSha: env.EXPECTED_SHA,
    verifyRecovery, verifyReplay, academy, ...(productionId ? { productionId } : {}) };
}

/**
 * Academy verification as the isolated learner. Its sign-in, identity check
 * and browser session never touch the designated audit account.
 */
export async function collectAcademy(env, config, runtime = {}) {
  const createClient = runtime.createClient || (await import('@supabase/supabase-js')).createClient;
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const session = readMintedAcademySession(env);
  assert.ok(session, 'isolated Academy learner session is missing; no other account is used');
  const checked = await client.auth.getUser(session.access_token);
  assert.ok(!checked.error, 'Academy learner identity verification failed');
  const learnerId = assertAcademyQaLearner(checked.data?.user);
  const state = { cookies: [], origins: [{ origin: 'https://smarter.poker', localStorage: [{ name: 'smarter-poker-auth', value: JSON.stringify(session) }] }] };
  const { CATALOG_ORIGIN } = runtime.catalogOrigin ? { CATALOG_ORIGIN: runtime.catalogOrigin } : await import('./training-catalog-live.mjs');
  const { storageState } = validateDesignatedAuditAuthState(state, CATALOG_ORIGIN, learnerId);
  storageState.origins[0].localStorage.push({ name: `sp_firstrun_notif_v2_${learnerId}`, value: String(Date.now()) });
  const verify = runtime.verifyAcademy || (await import('./academy-browser-live.mjs')).verifyLiveAcademy;
  return await verify({ ...config, state: storageState, output: env.PUBLIC_EVIDENCE, auditUserId: learnerId,
    learner: { fixture: 'academy-qualification', userId: learnerId }, full: env.TRAINING_VERIFICATION === 'academy-full' });
}
export async function collectPublic(env = process.env, runtime = {}) {
  const config = validateConfig(env);
  if (config.academy) return await collectAcademy(env, config, runtime);
  const createClient = runtime.createClient || (await import('@supabase/supabase-js')).createClient;
  const collect = runtime.collect || runProductionDeliveryAttestation;
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const privateDir = await mkdtemp(join(env.RUNNER_TEMP, 'training-phase6-session-'));
  try {
    const login = await client.auth.signInWithPassword({ email: env.TEST_USER_EMAIL, password: env.TEST_USER_PASSWORD });
    assert.ok(!login.error && login.data?.session, 'configured audit sign-in failed');
    const checked = await client.auth.getUser(login.data.session.access_token);
    assert.ok(!checked.error, 'audit identity verification failed');
    assert.equal(checked.data?.user?.id, AUDIT_UUID, 'designated audit identity mismatch');
    assert.equal(checked.data.user.email?.toLowerCase(), env.TEST_USER_EMAIL.toLowerCase(), 'configured email mismatch');
    const state = { cookies: [], origins: [{ origin: 'https://smarter.poker', localStorage: [{ name: 'smarter-poker-auth', value: JSON.stringify(login.data.session) }] }] };
    if (env.TRAINING_VERIFICATION && env.TRAINING_VERIFICATION !== 'authority') {
      const { CATALOG_ORIGIN, verifyLiveTrainingCatalog } = await import('./training-catalog-live.mjs');
      const { storageState } = validateDesignatedAuditAuthState(state, config.productionId ? config.origin : CATALOG_ORIGIN, AUDIT_UUID);
      storageState.origins[0].localStorage.push({
        name: `sp_firstrun_notif_v2_${AUDIT_UUID}`,
        value: String(Date.now()),
      });
      console.log('TRAINING_CATALOG_TEST_ACCOUNT_CONFIRMED');
      const verifyCatalog = runtime.verifyCatalog || verifyLiveTrainingCatalog;
      return await verifyCatalog({
        ...config,
        ...(config.productionId ? { protectionBypassSecret: env.VERCEL_AUTOMATION_BYPASS_SECRET } : {}),
        state: storageState,
        output: env.PUBLIC_EVIDENCE,
        gameIds: config.verifyReplay ? 'cash-001' : env.TRAINING_GAME_IDS,
        resultsViewport: config.verifyReplay || env.TRAINING_VERIFICATION.startsWith('results-')
          ? env.TRAINING_VERIFICATION.split('-')[1]
          : undefined,
      });
    }
    const authState = join(privateDir, 'state.json');
    await writeFile(authState, JSON.stringify(state), { mode: 0o600, flag: 'wx' });
    return await collect({ baseUrl: config.origin, expectedBuild: config.expectedSha, authState, output: env.PUBLIC_EVIDENCE, expectedAuditUserId: AUDIT_UUID, writeAcknowledgement: 'I_ACKNOWLEDGE_THIS_CREATES_REAL_TRAINING_ATTEMPTS_AND_ANSWERS', protectionBypassSecret: env.VERCEL_AUTOMATION_BYPASS_SECRET || '' });
  } finally {
    await rm(privateDir, { recursive: true, force: true });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  collectPublic().catch(() => { console.error('TRAINING_PHASE6_PUBLIC_CERTIFICATE_FAILED'); process.exitCode = 1; });
}
