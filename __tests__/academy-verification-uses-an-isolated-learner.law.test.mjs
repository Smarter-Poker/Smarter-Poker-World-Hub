/**
 * LAW: THE LIVE ACADEMY VERIFICATION WRITES ONLY TO ITS OWN LEARNER
 * ═══════════════════════════════════════════════════════════════════════════
 * The production Academy verification (training-phase6-public-certificate.yml,
 * verification academy and academy-full) reads and completes lessons, takes
 * quizzes and exams and saves Felt Lab runs. Until 2026-12-10 it signed in as
 * the designated audit account, which is the owner's real, graduated account,
 * and wrote synthetic lesson activity, attempts and rewards into it.
 *
 * It now runs only as the isolated qualification learner
 * (scripts/ci/academy-qa-learner.mjs): a dedicated probe address carrying a
 * server-set marker, never a person, KingFish, Danimal, SmarterPokerOfficial
 * or any admin account. Its progress and reward evidence are its own.
 *
 * IF THIS FILE GOES RED, YOUR CHANGE IS THE BUG.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ACADEMY_FORBIDDEN_ACCOUNT_IDS, ACADEMY_QA_LEARNER_EMAIL, ACADEMY_QA_PURPOSE, assertAcademyQaLearner,
  assertIsolatedAcademyLearnerId, mintAcademyQaSession, setupAcademyQaLearner,
} from '../scripts/ci/academy-qa-learner.mjs';
import { AUDIT_UUID, collectAcademy, collectPublic, validateConfig } from '../scripts/ci/training-phase6-public-certificate.mjs';
import { HUB_CARD_OWNER_USER_IDS } from '../src/config/ownerOnlyHubCards.js';
import { OWNER_OPERATIONAL_ID } from '../src/lib/notifications/ownerOperationalClassifier.mjs';
import { PROBE_ALLOWED_ACCOUNTS } from '../src/lib/probeIdentity.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const LEARNER_ID = '6f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const learnerUser = (overrides = {}) => ({ id: LEARNER_ID, email: ACADEMY_QA_LEARNER_EMAIL,
  app_metadata: { academy_qualification_fixture: true, purpose: ACADEMY_QA_PURPOSE },
  user_metadata: { username: 'academy-qa-learner' }, ...overrides });

// Every script the Academy verification runs.
const ACADEMY_VERIFICATION_SCRIPTS = [
  'scripts/ci/academy-browser-live.mjs', 'scripts/ci/academy-first-table-live.mjs', 'scripts/ci/academy-mobile-lessons.mjs',
  'scripts/qa/academy-mobile-assessments.mjs', 'scripts/qa/academy-mobile-labs.mjs', 'scripts/qa/academy-mobile-home-practice.mjs',
  'scripts/verify-academy-felt-mobile.mjs',
];

test('every owner and admin account is on the refusal list', () => {
  for (const id of [AUDIT_UUID, OWNER_OPERATIONAL_ID, ...HUB_CARD_OWNER_USER_IDS]) {
    assert.ok(ACADEMY_FORBIDDEN_ACCOUNT_IDS.includes(id), `${id} must be refused`);
    assert.throws(() => assertIsolatedAcademyLearnerId(id), /real owner or admin account/);
  }
  assert.equal(assertIsolatedAcademyLearnerId(LEARNER_ID), LEARNER_ID);
});

test('only the marked probe learner passes the identity check', () => {
  assert.equal(assertAcademyQaLearner(learnerUser()), LEARNER_ID);
  assert.ok(ACADEMY_QA_LEARNER_EMAIL.endsWith('@probe.smarter.poker'));
  const refused = [
    learnerUser({ id: AUDIT_UUID }),
    learnerUser({ email: 'daniel@smarter.poker' }),
    learnerUser({ email: PROBE_ALLOWED_ACCOUNTS[0] }),
    learnerUser({ email: 'academy-learner@smarter.poker' }),
    learnerUser({ app_metadata: {} }),
    learnerUser({ app_metadata: { academy_qualification_fixture: true, purpose: 'other' } }),
    learnerUser({ app_metadata: { academy_qualification_fixture: true, purpose: ACADEMY_QA_PURPOSE, role: 'admin' } }),
    learnerUser({ user_metadata: { username: 'KingFish' } }),
    learnerUser({ user_metadata: { username: 'Danimal' } }),
    learnerUser({ user_metadata: { full_name: 'Smarter Poker Official' } }),
  ];
  for (const user of refused) assert.throws(() => assertAcademyQaLearner(user), undefined, JSON.stringify(user));
});

test('the Academy verification scripts name no person or admin account', () => {
  const forbidden = [...ACADEMY_FORBIDDEN_ACCOUNT_IDS, 'bekavactrading', 'danbek4545', 'daniel@smarter.poker', 'kingfish', 'danimal',
    'smarterpokerofficial', 'AUDIT_UUID', 'TEST_USER_EMAIL', 'TEST_USER_PASSWORD'];
  for (const rel of ACADEMY_VERIFICATION_SCRIPTS) {
    const src = read(rel).toLowerCase();
    for (const token of forbidden) assert.ok(!src.includes(token.toLowerCase()), `${rel} must not reference ${token}`);
  }
  const live = read('scripts/ci/academy-browser-live.mjs');
  assert.match(live, /assertIsolatedAcademyLearnerId\(auditUserId\)/);
  assert.match(live, /learner\.fixture !== 'academy-qualification'/);
  assert.match(live, /report\.learner\.rewards = /, 'the learner keeps its own reward evidence');
  assert.match(read('scripts/qa/academy-mobile-assessments.mjs'), /assertIsolatedAcademyLearnerId\(auditUserId\)/);
  // The academy branch of the certificate runs only collectAcademy.
  const cert = read('scripts/ci/training-phase6-public-certificate.mjs');
  assert.match(cert, /if \(config\.academy\) return await collectAcademy\(env, config, runtime\);/);
  const academyFn = cert.slice(cert.indexOf('export async function collectAcademy'), cert.indexOf('export async function collectPublic'));
  assert.doesNotMatch(academyFn, /AUDIT_UUID|TEST_USER_/);
  assert.doesNotMatch(cert.slice(cert.indexOf('export async function collectPublic')), /verifyLiveAcademy/);
  const workflow = read('.github/workflows/training-phase6-public-certificate.yml');
  const holders = workflow.split(/\n      - /).filter((step) => step.includes('SERVICE_ROLE'));
  assert.equal(holders.length, 1, 'only the mint step holds the service credential');
  assert.match(holders[0], /academy-qa-learner\.mjs mint-session/);
  assert.match(holders[0], /startsWith\(matrix\.verification, 'academy'\)/);
  for (const file of ['.github/workflows/training-phase6-public-certificate.yml', '.github/workflows/academy-nightly-live-check.yml', 'scripts/ci/academy-qa-learner.mjs', 'scripts/ci/academy-nightly-live.mjs'])
    assert.doesNotMatch(read(file), /ACADEMY_QA_PASSWORD/, `${file}: the learner has no password`);
});

test('academy verification signs in as the isolated learner and refuses any other identity', async () => {
  const sessionFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'academy-learner-')), 'session.json');
  const env = { GITHUB_REF: 'refs/heads/main', GITHUB_SHA: 'a'.repeat(40), EXPECTED_SHA: 'a'.repeat(40), ACADEMY_QA_SESSION_FILE: sessionFile,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture', NEXT_PUBLIC_SUPABASE_URL: 'https://kuklfnapbkmacvwxktbh.supabase.co',
    RUNNER_TEMP: '/fixture', PUBLIC_EVIDENCE: '/fixture/public.json', DEPLOYMENT_URL: 'https://hub-vanguard-abc-smarter-poker.vercel.app',
    TRAINING_VERIFICATION: 'academy-full', TEST_USER_EMAIL: 'owner-should-not-be-used', TEST_USER_PASSWORD: 'x' };
  const session = (id) => ({ access_token: `h.${Buffer.from(JSON.stringify({ sub: id })).toString('base64url')}.s`, refresh_token: 'r', user: { id } });
  const runtimeFor = (user, signIns, verified) => (fs.writeFileSync(sessionFile, JSON.stringify(session(user.id))), {
    catalogOrigin: 'https://smarter.poker',
    createClient: () => ({ auth: {
      signInWithPassword: async (creds) => { signIns.push(creds.email); return { error: { status: 400 } }; },
      getUser: async () => ({ data: { user } }),
    } }),
    verifyAcademy: async (args) => { verified.push(args); return 'ok'; },
  });
  const signIns = [], verified = [];
  assert.equal(await collectPublic(env, runtimeFor(learnerUser(), signIns, verified)), 'ok');
  assert.deepEqual(signIns, [], 'no password sign-in, and never the configured TEST_USER account');
  assert.equal(verified[0].auditUserId, LEARNER_ID);
  assert.deepEqual(verified[0].learner, { fixture: 'academy-qualification', userId: LEARNER_ID });
  assert.equal(verified[0].full, true);
  assert.ok(JSON.stringify(verified[0].state).includes(`sp_firstrun_notif_v2_${LEARNER_ID}`));

  for (const impostor of [learnerUser({ id: AUDIT_UUID }), learnerUser({ app_metadata: {} })]) {
    const calls = [];
    await assert.rejects(collectAcademy(env, validateConfig(env), runtimeFor(impostor, [], calls)));
    assert.equal(calls.length, 0, 'nothing runs for a refused identity');
  }
});

test('setup creates only the marked learner, without a password, and never changes an account', async () => {
  const created = [];
  const admin = (existing) => ({ auth: { admin: {
    listUsers: async () => ({ data: { users: existing ? [existing] : [] } }),
    createUser: async (input) => { created.push(input); return { data: { user: { id: LEARNER_ID, ...input } } }; },
    updateUserById: async () => assert.fail('setup never changes an account'),
    getUserById: async () => ({ data: { user: existing || learnerUser() } }),
  } } });
  const fresh = await setupAcademyQaLearner({ admin: admin(null) });
  assert.equal(fresh.userId, LEARNER_ID);
  assert.equal(fresh.created, true);
  assert.equal(created[0].email, ACADEMY_QA_LEARNER_EMAIL);
  assert.equal('password' in created[0], false);
  assert.deepEqual(created[0].app_metadata, { academy_qualification_fixture: true, purpose: ACADEMY_QA_PURPOSE });
  assert.equal((await setupAcademyQaLearner({ admin: admin(learnerUser()) })).created, false);
  assert.equal(created.length, 1);
  await assert.rejects(setupAcademyQaLearner({ admin: admin({ ...learnerUser(), app_metadata: {} }) }),
    /unmarked account is never used or changed/);
});

test('a session is minted only for the marked learner, and only its own is accepted', async () => {
  const minted = [];
  const admin = (existing) => ({ auth: { admin: {
    listUsers: async () => ({ data: { users: existing ? [existing] : [] } }),
    generateLink: async (input) => { minted.push(input); return { data: { properties: { hashed_token: 'hash' } } }; },
  } } });
  const anon = (user) => ({ auth: { verifyOtp: async ({ token_hash }) => ({ data: { session: { access_token: 'a', refresh_token: token_hash, user } } }) } });
  assert.equal((await mintAcademyQaSession({ admin: admin(learnerUser()), anon: anon(learnerUser()) })).userId, LEARNER_ID);
  assert.deepEqual(minted, [{ type: 'magiclink', email: ACADEMY_QA_LEARNER_EMAIL }]);
  await assert.rejects(mintAcademyQaSession({ admin: admin(null), anon: anon(learnerUser()) }), /learner-missing/);
  await assert.rejects(mintAcademyQaSession({ admin: admin(learnerUser({ app_metadata: {} })), anon: anon(learnerUser()) }), /unmarked/);
  await assert.rejects(mintAcademyQaSession({ admin: admin(learnerUser()), anon: anon(learnerUser({ id: AUDIT_UUID })) }), /real owner or admin/);
  assert.equal(minted.length, 2, 'no token is minted for a missing or unmarked account');
});
