#!/usr/bin/env node
/**
 * THE ISOLATED TRIVIA PVP QUALIFICATION PLAYER
 * ═══════════════════════════════════════════════════════════════════════════
 * The live 1v1 proof (scripts/qualification/triviaLive.mjs, run by the
 * trivia-live job of global-footer-e2e.yml and every morning by
 * trivia-pvp-nightly-live-check.yml) joins a real 10-diamond match, plays it
 * and reads the settled result. Until 2026-12-17 it signed in with the shared
 * CI password of the public brand account "Smarter.Poker Official"
 * (2d1cd6c3-...), which therefore carried a public 0-16 PvP record, -160
 * diamonds of stakes, and a place in every horse's win history. No isolated
 * PvP fixture existed, so the proof wore the brand's face.
 *
 * It now plays only as this fixture, modelled on the Poker Academy learner
 * (scripts/ci/academy-qa-learner.mjs):
 *   - an address under probe.smarter.poker (src/lib/probeIdentity.js) that is
 *     never the platform service identity;
 *   - an app_metadata marker that only the service credential can set, so an
 *     ordinary signup with the same address can never pass for it;
 *   - an ordinary, non-admin player that is not a horse;
 *   - never one of the forbidden owner, brand or admin accounts below.
 *
 * NO PASSWORD EXISTS FOR IT. The account is created without one and nobody
 * chooses, types or stores one. CI signs in through the service credential:
 * auth.admin.generateLink({ type: 'magiclink' }) (which sends no email) and
 * auth.verifyOtp({ type: 'magiclink', token_hash }), and hands the browser
 * only that one session. The proof step itself holds the publishable key and
 * that session, never the service credential.
 *
 * DIAMONDS. A profile is born with 0 diamonds. The explicit setup tops the
 * fixture up to FUNDING_TARGET through the platform's own idempotent credit
 * door, add_diamonds_to_balance, as an 'adjustment' with a per-month
 * reference, and only while the balance is below FUNDING_FLOOR. A repeat in
 * the same month is refused by the reference as a duplicate, so it can never
 * pay twice. Owner approval: Dan, 2026-12-17 09:59 Chicago ("Create a
 * dedicated Trivia PvP test account", "Build the nightly PvP live test").
 *
 * USAGE (both from a workflow that holds SUPABASE_SERVICE_ROLE_KEY):
 *   TRIVIA_PVP_QA_SETUP=1 node scripts/ci/trivia-pvp-qa-identity.mjs setup
 *   node scripts/ci/trivia-pvp-qa-identity.mjs mint-session <absolute file>
 * Pinned by __tests__/trivia-pvp-proof-uses-an-isolated-player.law.test.mjs.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROBE_ALLOWED_ACCOUNTS, isDedicatedProbeAccount } from '../../src/lib/probeIdentity.js';

export const TRIVIA_PVP_QA_EMAIL = 'trivia-pvp@probe.smarter.poker';
export const TRIVIA_PVP_QA_PURPOSE = 'trivia-pvp-qualification';
export const TRIVIA_PVP_QA_ALIAS = 'TriviaPvPQA';
export const AUTH_ORIGIN = 'https://kuklfnapbkmacvwxktbh.supabase.co';
export const PVP_ENTRY_DIAMONDS = 10;
export const FUNDING_FLOOR = 100;
export const FUNDING_TARGET = 500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * Accounts the PvP proof must never sign in as or stake from: the brand
 * account it used to wear (Smarter.Poker Official, the platform service
 * identity), and the owner's and admin accounts.
 */
export const TRIVIA_PVP_FORBIDDEN_ACCOUNT_IDS = Object.freeze([
  '2d1cd6c3-5700-4af9-a271-d4863fdab20d',
  '47965354-0e56-43ef-931c-ddaab82af765',
  '3bb71bfe-f723-427c-aac7-a853ba04a014',
]);
export const TRIVIA_PVP_FORBIDDEN_NAMES = Object.freeze(['kingfish', 'danimal', 'smarterpokerofficial', 'danielsmarter', 'smarterpoker']);
const ADMIN_ROLES = ['admin', 'god', 'owner', 'super_admin', 'superadmin'];
const plainName = (value) => String(value || '').toLowerCase().replace(/[^a-z]/g, '');

/** Throws unless `userId` is a canonical id that is not a forbidden account. */
export function assertIsolatedTriviaPvpPlayerId(userId) {
  assert.match(String(userId || ''), UUID_RE, 'the Trivia PvP fixture must be a canonical lowercase UUID');
  assert.ok(!TRIVIA_PVP_FORBIDDEN_ACCOUNT_IDS.includes(userId),
    'Trivia PvP proof refused: this is the brand, owner or an admin account, not the isolated fixture');
  return userId;
}

/** Throws unless the Auth user is the marked, isolated PvP fixture. */
export function assertTriviaPvpQaUser(user) {
  const email = String(user?.email || '').trim().toLowerCase();
  assert.equal(email, TRIVIA_PVP_QA_EMAIL, 'the Trivia PvP proof signs in only as the isolated fixture');
  assert.ok(isDedicatedProbeAccount(email) && !PROBE_ALLOWED_ACCOUNTS.includes(email),
    'the Trivia PvP fixture must be a dedicated probe address, never the service identity');
  assert.equal(user?.app_metadata?.trivia_pvp_qualification_fixture, true, 'an unmarked account is never used or changed');
  assert.equal(user.app_metadata.purpose, TRIVIA_PVP_QA_PURPOSE);
  assert.ok(!ADMIN_ROLES.includes(String(user.app_metadata?.role || '').toLowerCase()),
    'the Trivia PvP fixture must be an ordinary player, never an admin');
  for (const field of [user.user_metadata?.username, user.user_metadata?.poker_alias, user.user_metadata?.full_name]) {
    assert.ok(!TRIVIA_PVP_FORBIDDEN_NAMES.includes(plainName(field)), 'the Trivia PvP fixture must not carry an owner, brand or admin name');
  }
  return assertIsolatedTriviaPvpPlayerId(user.id);
}

/** Throws unless the fixture's profile is an ordinary, non-horse, non-admin player. */
export function assertTriviaPvpQaProfile(profile, userId) {
  assert.ok(profile, 'the Trivia PvP fixture has no profile');
  assert.equal(profile.id, userId, 'profile does not belong to the fixture');
  assert.notEqual(profile.is_horse, true, 'the Trivia PvP fixture must be a player account, never a horse');
  assert.ok(!ADMIN_ROLES.includes(String(profile.role || '').toLowerCase()), 'the Trivia PvP fixture profile must not be an admin');
  assert.ok(!TRIVIA_PVP_FORBIDDEN_NAMES.includes(plainName(profile.username)), 'the Trivia PvP fixture profile carries a forbidden name');
  return profile;
}

/** Bounded lookup of the marked fixture by its exact address. Null when absent. */
export async function findTriviaPvpQaUser(admin, { maxPages = 50, perPage = 1000 } = {}) {
  for (let page = 1; page <= maxPages; page += 1) {
    const result = await admin.auth.admin.listUsers({ page, perPage });
    if (result.error) throw new Error('Trivia PvP fixture Auth inventory is unavailable');
    const users = result.data?.users;
    assert.ok(Array.isArray(users));
    const matches = users.filter((user) => user.email?.toLowerCase() === TRIVIA_PVP_QA_EMAIL);
    assert.ok(matches.length <= 1, 'Trivia PvP fixture identity is ambiguous');
    if (matches.length) {
      assertTriviaPvpQaUser(matches[0]);
      return matches[0];
    }
    if (users.length < perPage) return null;
  }
  throw new Error('Bounded Auth inventory did not reach its terminal page; fixture absence is unknown');
}

async function readProfile(admin, userId) {
  const { data, error } = await admin.from('profiles').select('id, username, role, is_horse, diamonds').eq('id', userId).maybeSingle();
  if (error) throw new Error('Trivia PvP fixture profile read failed');
  return assertTriviaPvpQaProfile(data, userId);
}

/** The idempotency key of one month's bounded top-up. */
export function fundingReference(now = new Date()) {
  return `trivia-pvp-qa-fixture:funding:${now.toISOString().slice(0, 7)}`;
}

/**
 * Tops the fixture up to FUNDING_TARGET through add_diamonds_to_balance, only
 * while its balance is below FUNDING_FLOOR. Returns what was decided and done.
 */
export async function fundTriviaPvpQaPlayer({ admin, userId, now = new Date() }) {
  assertIsolatedTriviaPvpPlayerId(userId);
  const profile = await readProfile(admin, userId);
  const balance = Number(profile.diamonds || 0);
  const reference = fundingReference(now);
  if (balance >= FUNDING_FLOOR) return { funded: false, reason: 'balance-at-or-above-floor', balance, reference };
  const amount = FUNDING_TARGET - balance;
  assert.ok(Number.isInteger(amount) && amount > 0 && amount <= FUNDING_TARGET, 'funding amount out of bounds');
  const { data, error } = await admin.rpc('add_diamonds_to_balance', {
    p_user_id: userId,
    p_amount: amount,
    p_type: 'adjustment',
    p_description: `Owner-authorized Trivia PvP qualification fixture top-up to ${FUNDING_TARGET} diamonds (Dan, 2026-12-17): stakes for the nightly 10-diamond 1v1 live proof`,
    p_reference_id: reference,
    p_counterparty_id: null,
  });
  if (error) throw new Error(`Trivia PvP fixture funding was refused: ${error.message}`);
  if (data?.duplicate) return { funded: false, reason: 'already-funded-this-month', balance, reference };
  if (data?.success !== true) throw new Error(`Trivia PvP fixture funding was refused: ${data?.error || 'unknown'}`);
  return { funded: true, amount, balance: data.new_balance, reference, transactionId: data.transaction_id };
}

/**
 * Creates the marked fixture without a password if it is absent, reads it
 * back, and funds it. An existing unmarked account with the address is
 * refused (findTriviaPvpQaUser throws), never changed. Idempotent.
 */
export async function setupTriviaPvpQaPlayer({ admin, now = new Date() }) {
  let user = await findTriviaPvpQaUser(admin);
  let created = false;
  if (!user) {
    const result = await admin.auth.admin.createUser({
      email: TRIVIA_PVP_QA_EMAIL,
      email_confirm: true,
      app_metadata: { trivia_pvp_qualification_fixture: true, purpose: TRIVIA_PVP_QA_PURPOSE },
      user_metadata: { poker_alias: TRIVIA_PVP_QA_ALIAS, username: TRIVIA_PVP_QA_ALIAS, full_name: 'Trivia PvP Qualification' },
    });
    if (result.error) throw new Error('Trivia PvP fixture creation was not acknowledged; read back the marked identity before retrying');
    user = result.data?.user;
    created = true;
  }
  const confirmed = await admin.auth.admin.getUserById(user.id);
  if (confirmed.error) throw new Error('Trivia PvP fixture readback failed');
  const userId = assertTriviaPvpQaUser(confirmed.data?.user);
  const funding = await fundTriviaPvpQaPlayer({ admin, userId, now });
  return { userId, email: TRIVIA_PVP_QA_EMAIL, created, funding };
}

/**
 * Password-less sign-in: a magic-link token minted by the service credential
 * (no email is sent) and verified with the publishable key. Refuses unless
 * the session belongs to the marked fixture and its profile can stake.
 */
export async function mintTriviaPvpQaSession({ admin, anon }) {
  const user = await findTriviaPvpQaUser(admin);
  if (!user) throw new Error('fixture-missing: run the Trivia PvP nightly workflow once with identity_setup');
  const userId = assertTriviaPvpQaUser(user);
  const profile = await readProfile(admin, userId);
  if (Number(profile.diamonds || 0) < PVP_ENTRY_DIAMONDS) {
    throw new Error('fixture-unfunded: the fixture cannot afford a 10-diamond entry; run the workflow with identity_setup');
  }
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email: TRIVIA_PVP_QA_EMAIL });
  const tokenHash = link.data?.properties?.hashed_token;
  if (link.error || !tokenHash) throw new Error('Trivia PvP fixture sign-in token was not issued');
  const verified = await anon.auth.verifyOtp({ type: 'magiclink', token_hash: tokenHash });
  const session = verified.data?.session;
  if (verified.error || !session) throw new Error('Trivia PvP fixture sign-in was refused');
  assert.equal(assertTriviaPvpQaUser(session.user), userId, 'the minted session belongs to another account');
  return { session, userId, diamonds: Number(profile.diamonds) };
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
      assert.equal(env.TRIVIA_PVP_QA_SETUP, '1', 'Explicit fixture setup required (TRIVIA_PVP_QA_SETUP=1)');
      const result = await setupTriviaPvpQaPlayer({ admin });
      console.log(JSON.stringify({ status: 'ready', ...result }));
    } else {
      const out = process.argv[3];
      assert.ok(out && path.isAbsolute(out), 'mint-session needs an absolute output file');
      const anon = createClient(AUTH_ORIGIN, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, options);
      const { session, userId, diamonds } = await mintTriviaPvpQaSession({ admin, anon });
      // Hide the tokens from every later log line of this job.
      if (env.GITHUB_ACTIONS === 'true') {
        console.log(`::add-mask::${session.access_token}`);
        console.log(`::add-mask::${session.refresh_token}`);
      }
      fs.writeFileSync(out, JSON.stringify(session), { mode: 0o600 });
      console.log(JSON.stringify({ status: 'session-ready', userId, diamonds }));
    }
  } catch (error) {
    console.error('TRIVIA_PVP_QA_IDENTITY_FAILED:', error.message);
    process.exitCode = 1;
  }
}
