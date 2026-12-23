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
 * NO PASSWORD EXISTS FOR IT (2026-12-22). It used to need one that a person had
 * to choose, install and store as an Actions secret. Nobody did, so the nightly
 * check never walked the Academy. Like the Trivia, Home Games and VIP menu
 * fixtures, it is created without a password, and CI signs in with a one-use
 * token minted by the service credential (no email is sent). The browser step
 * holds only that session, never the service credential.
 *
 * USAGE (from a workflow step that holds SUPABASE_SERVICE_ROLE_KEY):
 *   ACADEMY_QA_SETUP=1 node scripts/ci/academy-qa-learner.mjs setup
 *   node scripts/ci/academy-qa-learner.mjs mint-session <absolute file>
 * Pinned by __tests__/academy-verification-uses-an-isolated-learner.law.test.mjs.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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
 * Creates the marked learner, without a password, if it is absent. An existing
 * account with the address that is not marked is refused, never changed.
 */
export async function setupAcademyQaLearner({ admin }) {
  let user = await findAcademyQaLearner(admin);
  const created = !user;
  if (!user) {
    const result = await admin.auth.admin.createUser({
      email: ACADEMY_QA_LEARNER_EMAIL, email_confirm: true,
      app_metadata: { academy_qualification_fixture: true, purpose: ACADEMY_QA_PURPOSE },
      user_metadata: { username: ACADEMY_QA_USERNAME, poker_alias: ACADEMY_QA_USERNAME, full_name: 'Academy Qualification Learner' },
    });
    if (result.error) throw new Error('Academy learner creation was not acknowledged; read back the marked identity before retrying');
    user = result.data?.user;
  }
  const confirmed = await admin.auth.admin.getUserById(user.id);
  if (confirmed.error) throw new Error('Academy learner readback failed');
  return { userId: assertAcademyQaLearner(confirmed.data?.user), email: ACADEMY_QA_LEARNER_EMAIL, created };
}

/** One session for the marked learner. Refuses any other account. */
export async function mintAcademyQaSession({ admin, anon }) {
  const user = await findAcademyQaLearner(admin);
  if (!user) throw new Error('learner-missing: run the Academy nightly workflow once with identity_setup');
  const userId = assertAcademyQaLearner(user);
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email: ACADEMY_QA_LEARNER_EMAIL });
  const tokenHash = link.data?.properties?.hashed_token;
  if (link.error || !tokenHash) throw new Error('Academy learner sign-in token was not issued');
  const verified = await anon.auth.verifyOtp({ type: 'magiclink', token_hash: tokenHash });
  const session = verified.data?.session;
  if (verified.error || !session) throw new Error('Academy learner sign-in was refused');
  assert.equal(assertAcademyQaLearner(session.user), userId, 'the minted session belongs to another account');
  return { session, userId };
}

/** The session the mint step left for the browser step, or null. */
export function readMintedAcademySession(env) {
  const file = env.ACADEMY_QA_SESSION_FILE;
  if (!file || !fs.existsSync(file)) return null;
  try {
    const session = JSON.parse(fs.readFileSync(file, 'utf8'));
    return session?.access_token && session?.refresh_token && session?.user ? session : null;
  } catch { return null; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  const command = process.argv[2];
  try {
    assert.ok(['setup', 'mint-session'].includes(command), 'usage: setup | mint-session <absolute file>');
    for (const key of ['SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY']) assert.ok(env[key]?.trim(), `${key} is required`);
    const { createClient } = await import('@supabase/supabase-js');
    const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
    const admin = createClient(AUTH_ORIGIN, env.SUPABASE_SERVICE_ROLE_KEY, options);
    if (command === 'setup') {
      assert.equal(env.ACADEMY_QA_SETUP, '1', 'Explicit learner setup required (ACADEMY_QA_SETUP=1)');
      console.log(JSON.stringify({ status: 'ready', ...await setupAcademyQaLearner({ admin }) }));
    } else {
      const out = process.argv[3];
      assert.ok(out && path.isAbsolute(out), 'mint-session needs an absolute output file');
      const anon = createClient(AUTH_ORIGIN, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, options);
      const { session, userId } = await mintAcademyQaSession({ admin, anon });
      // Hide the tokens from every later log line of this job.
      if (env.GITHUB_ACTIONS === 'true') {
        console.log(`::add-mask::${session.access_token}`);
        console.log(`::add-mask::${session.refresh_token}`);
      }
      fs.writeFileSync(out, JSON.stringify(session), { mode: 0o600 });
      console.log(JSON.stringify({ status: 'session-ready', userId }));
    }
  } catch (error) {
    console.error('ACADEMY_QA_LEARNER_FAILED:', error.message);
    process.exitCode = 1;
  }
}
