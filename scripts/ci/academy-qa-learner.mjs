#!/usr/bin/env node
/**
 * THE ISOLATED POKER ACADEMY QUALIFICATION LEARNER
 * ═══════════════════════════════════════════════════════════════════════════
 * The live Academy verification (scripts/ci/academy-browser-live.mjs, run by
 * training-phase6-public-certificate.yml with verification academy or
 * academy-full) reads lessons, completes them, takes quizzes and exams and
 * saves Felt Lab runs. That writes real lesson progress, assessment attempts,
 * badges and Diamond rewards. It must write them to an ordinary learner that
 * exists for this purpose only, never to a person, the owner's graduated
 * account, KingFish, Danimal, SmarterPokerOfficial or any admin account.
 *
 * The learner follows the repository's dedicated probe-account rule
 * (src/lib/probeIdentity.js): an address under probe.smarter.poker. Unlike a
 * probe it may not be the platform service identity (daniel@smarter.poker,
 * an admin account), and it carries an app_metadata marker set only by the
 * explicit setup below with the service credential, so an ordinary signup
 * with the same address could never pass for it.
 *
 * Its progress, attempts and rewards are its own. The verification evidence
 * names the fixture and records its reward ledger separately.
 *
 * SETUP (explicit, once, by an operator with the service credential; never
 * from a workflow):
 *   ACADEMY_QA_SETUP=1 NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *   ACADEMY_QA_PASSWORD=<at least 24 characters> node scripts/ci/academy-qa-learner.mjs
 * then store the same password as the ACADEMY_QA_PASSWORD Actions secret.
 * Pinned by __tests__/academy-verification-uses-an-isolated-learner.law.test.mjs.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { PROBE_ALLOWED_ACCOUNTS, isDedicatedProbeAccount } from '../../src/lib/probeIdentity.js';

export const ACADEMY_QA_LEARNER_EMAIL = 'academy-learner@probe.smarter.poker';
export const ACADEMY_QA_PURPOSE = 'academy-qualification';
export const ACADEMY_QA_USERNAME = 'academy-qa-learner';
export const AUTH_ORIGIN = 'https://kuklfnapbkmacvwxktbh.supabase.co';
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * Accounts the Academy verification must never sign in as or write to. They
 * belong to people (the owner's graduated account, KingFish, Danimal) or are
 * admin identities (SmarterPokerOfficial, the platform service account).
 */
export const ACADEMY_FORBIDDEN_ACCOUNT_IDS = Object.freeze([
  '2d1cd6c3-5700-4af9-a271-d4863fdab20d',
  '47965354-0e56-43ef-931c-ddaab82af765',
  '3bb71bfe-f723-427c-aac7-a853ba04a014',
]);
export const ACADEMY_FORBIDDEN_NAMES = Object.freeze(['kingfish', 'danimal', 'smarterpokerofficial', 'danielsmarter']);

/** Throws unless `userId` is a canonical id that is not a forbidden account. */
export function assertIsolatedAcademyLearnerId(userId) {
  assert.match(String(userId || ''), UUID_V4_RE, 'the Academy learner must be a canonical lowercase UUID v4');
  assert.ok(!ACADEMY_FORBIDDEN_ACCOUNT_IDS.includes(userId),
    'Academy verification refused: this is a real owner or admin account, not the isolated learner');
  return userId;
}

/** Throws unless the Auth user is the marked, isolated qualification learner. */
export function assertAcademyQaLearner(user) {
  const email = String(user?.email || '').trim().toLowerCase();
  assert.equal(email, ACADEMY_QA_LEARNER_EMAIL, 'the Academy verification signs in only as the isolated learner');
  assert.ok(isDedicatedProbeAccount(email) && !PROBE_ALLOWED_ACCOUNTS.includes(email),
    'the Academy learner must be a dedicated probe address, never the service identity');
  assert.equal(user?.app_metadata?.academy_qualification_fixture, true, 'an unmarked account is never used or changed');
  assert.equal(user.app_metadata.purpose, ACADEMY_QA_PURPOSE);
  for (const field of [user.user_metadata?.username, user.user_metadata?.poker_alias, user.user_metadata?.full_name]) {
    const name = String(field || '').toLowerCase().replace(/[^a-z]/g, '');
    assert.ok(!ACADEMY_FORBIDDEN_NAMES.includes(name), 'the Academy learner must not carry an owner or admin name');
  }
  assert.ok(!['admin', 'god', 'owner'].includes(String(user.app_metadata?.role || '').toLowerCase()),
    'the Academy learner must be an ordinary learner, never an admin');
  return assertIsolatedAcademyLearnerId(user.id);
}

/** Bounded lookup of the marked learner by its exact address. */
export async function findAcademyQaLearner(admin, { maxPages = 50, perPage = 1000 } = {}) {
  for (let page = 1; page <= maxPages; page += 1) {
    const result = await admin.auth.admin.listUsers({ page, perPage });
    if (result.error) throw new Error('Academy learner Auth inventory is unavailable');
    const users = result.data?.users;
    assert.ok(Array.isArray(users));
    const matches = users.filter((user) => user.email?.toLowerCase() === ACADEMY_QA_LEARNER_EMAIL);
    assert.ok(matches.length <= 1, 'Academy learner identity is ambiguous');
    if (matches.length) {
      assertAcademyQaLearner(matches[0]);
      return matches[0];
    }
    if (users.length < perPage) return null;
  }
  throw new Error('Bounded Auth inventory did not reach its terminal page; learner absence is unknown');
}

/**
 * Creates the marked learner if it is absent and installs its credential.
 * An existing account with the address that is not marked is refused, never
 * changed.
 */
export async function setupAcademyQaLearner({ admin, password }) {
  assert.ok(typeof password === 'string' && password.length >= 24, 'ACADEMY_QA_PASSWORD must come from its dedicated secret');
  let user = await findAcademyQaLearner(admin);
  if (!user) {
    const created = await admin.auth.admin.createUser({
      email: ACADEMY_QA_LEARNER_EMAIL, password, email_confirm: true,
      app_metadata: { academy_qualification_fixture: true, purpose: ACADEMY_QA_PURPOSE },
      user_metadata: { username: ACADEMY_QA_USERNAME, poker_alias: ACADEMY_QA_USERNAME, full_name: 'Academy Qualification Learner' },
    });
    if (created.error) throw new Error('Academy learner creation was not acknowledged; read back the marked identity before retrying');
    user = created.data?.user;
  } else {
    const updated = await admin.auth.admin.updateUserById(user.id, { password });
    if (updated.error) throw new Error('Academy learner credential installation failed');
  }
  const confirmed = await admin.auth.admin.getUserById(user.id);
  if (confirmed.error) throw new Error('Academy learner readback failed');
  return { userId: assertAcademyQaLearner(confirmed.data?.user), email: ACADEMY_QA_LEARNER_EMAIL };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  try {
    assert.equal(env.ACADEMY_QA_SETUP, '1', 'Explicit one-time learner setup required (ACADEMY_QA_SETUP=1)');
    for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'ACADEMY_QA_PASSWORD']) assert.ok(env[key]?.trim(), `${key} is required`);
    assert.equal(env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, ''), AUTH_ORIGIN);
    const { createClient } = await import('@supabase/supabase-js');
    const admin = createClient(AUTH_ORIGIN, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const result = await setupAcademyQaLearner({ admin, password: env.ACADEMY_QA_PASSWORD });
    console.log(JSON.stringify({ status: 'ready', userId: result.userId, email: result.email }));
  } catch (error) {
    console.error('ACADEMY_QA_LEARNER_SETUP_FAILED:', error.message);
    process.exitCode = 1;
  }
}
