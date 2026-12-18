#!/usr/bin/env node
/**
 * THE ISOLATED SIGN UP FOR VIP LIVE-CHECK PLAYER
 * ═══════════════════════════════════════════════════════════════════════════
 * The nightly menu check (scripts/qualification/vipMenuLive.mjs, run by
 * vip-menu-nightly-live-check.yml) opens both hamburger menus on
 * https://smarter.poker as a signed-in player who is NOT a VIP member, reads
 * the Sign Up For VIP row and taps it. Until 2026-12-17 the row had been
 * checked once, by hand, and only as code: nobody could see it as a non-member
 * because no non-member account was safe to sign in as (Dan's KingFish account
 * is VIP and the row is hidden for members). Dan, 2026-12-17: "BUILD ALL OF
 * THESE", including "a live check that keeps running".
 *
 * Modelled on the Trivia PvP fixture (scripts/ci/trivia-pvp-qa-identity.mjs):
 *   - an address under probe.smarter.poker, never the platform service identity;
 *   - an app_metadata marker only the service credential can set;
 *   - an ordinary, non-admin player that is not a horse;
 *   - never one of the brand, owner or admin accounts (the Trivia list, imported
 *     so the two fixtures can never disagree about who is forbidden).
 * And, because what it proves is the NON-member view:
 *   - never VIP: a profile with is_vip true is refused, never used;
 *   - never paid: the check aborts every checkout and billing-portal request in
 *     the browser before it leaves, so the fixture can never subscribe;
 *   - never funded: this script holds no credit call at all.
 *
 * NO PASSWORD EXISTS FOR IT. Created without one; CI signs in through
 * auth.admin.generateLink({ type: 'magiclink' }) (no email is sent) and
 * auth.verifyOtp, then hands the browser step only that session.
 *
 * USAGE (from a workflow that holds SUPABASE_SERVICE_ROLE_KEY):
 *   VIP_MENU_QA_SETUP=1 node scripts/ci/vip-menu-qa-identity.mjs setup
 *   node scripts/ci/vip-menu-qa-identity.mjs mint-session <absolute file>
 * VIP_MENU_REPORT=<absolute file> makes a failure write its named outcome
 * there, so the alert names it even though the browser step never ran.
 * Pinned by __tests__/vip-menu-check-uses-an-isolated-non-member.law.test.mjs.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROBE_ALLOWED_ACCOUNTS, isDedicatedProbeAccount } from '../../src/lib/probeIdentity.js';
import { TRIVIA_PVP_FORBIDDEN_ACCOUNT_IDS, TRIVIA_PVP_FORBIDDEN_NAMES } from './trivia-pvp-qa-identity.mjs';

export const VIP_MENU_QA_EMAIL = 'vip-menu@probe.smarter.poker';
export const VIP_MENU_QA_PURPOSE = 'vip-menu-live-check';
export const VIP_MENU_QA_ALIAS = 'VipMenuQA';
/** The one browser device id the fixture ever signs in with (Poker Arena allows one active device per account). */
export const VIP_MENU_QA_DEVICE_ID = '5f1c0e2a-7b3d-4c8e-9a61-2d4f8b3c9e17';
export const AUTH_ORIGIN = 'https://kuklfnapbkmacvwxktbh.supabase.co';
export const VIP_MENU_FORBIDDEN_ACCOUNT_IDS = TRIVIA_PVP_FORBIDDEN_ACCOUNT_IDS;
export const VIP_MENU_FORBIDDEN_NAMES = TRIVIA_PVP_FORBIDDEN_NAMES;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ADMIN_ROLES = ['admin', 'god', 'owner', 'super_admin', 'superadmin'];
const plainName = (value) => String(value || '').toLowerCase().replace(/[^a-z]/g, '');

/** Named failure: `outcome` is what the alert prints. */
export class VipMenuQaError extends Error {
  constructor(outcome, message) {
    super(`${outcome}: ${message}`);
    this.outcome = outcome;
  }
}

export function assertIsolatedVipMenuPlayerId(userId) {
  assert.match(String(userId || ''), UUID_RE, 'the VIP menu fixture must be a canonical lowercase UUID');
  assert.ok(!VIP_MENU_FORBIDDEN_ACCOUNT_IDS.includes(userId),
    'VIP menu check refused: this is the brand, owner or an admin account, not the isolated fixture');
  return userId;
}

/** Throws unless the Auth user is the marked, isolated VIP menu fixture. */
export function assertVipMenuQaUser(user) {
  const email = String(user?.email || '').trim().toLowerCase();
  assert.equal(email, VIP_MENU_QA_EMAIL, 'the VIP menu check signs in only as the isolated fixture');
  assert.ok(isDedicatedProbeAccount(email) && !PROBE_ALLOWED_ACCOUNTS.includes(email),
    'the VIP menu fixture must be a dedicated probe address, never the service identity');
  assert.equal(user?.app_metadata?.vip_menu_live_check_fixture, true, 'an unmarked account is never used or changed');
  assert.equal(user.app_metadata.purpose, VIP_MENU_QA_PURPOSE);
  assert.ok(!ADMIN_ROLES.includes(String(user.app_metadata?.role || '').toLowerCase()),
    'the VIP menu fixture must be an ordinary player, never an admin');
  for (const field of [user.user_metadata?.username, user.user_metadata?.poker_alias, user.user_metadata?.full_name]) {
    assert.ok(!VIP_MENU_FORBIDDEN_NAMES.includes(plainName(field)), 'the VIP menu fixture must not carry an owner, brand or admin name');
  }
  return assertIsolatedVipMenuPlayerId(user.id);
}

/** Throws unless the fixture's profile is an ordinary, non-horse, non-admin NON-member. */
export function assertVipMenuQaProfile(profile, userId) {
  assert.ok(profile, 'the VIP menu fixture has no profile');
  assert.equal(profile.id, userId, 'profile does not belong to the fixture');
  assert.notEqual(profile.is_horse, true, 'the VIP menu fixture must be a player account, never a horse');
  assert.ok(!ADMIN_ROLES.includes(String(profile.role || '').toLowerCase()), 'the VIP menu fixture profile must not be an admin');
  assert.ok(!VIP_MENU_FORBIDDEN_NAMES.includes(plainName(profile.username)), 'the VIP menu fixture profile carries a forbidden name');
  if (profile.is_vip === true) {
    throw new VipMenuQaError('could-not-tell', 'the fixture is a VIP member, so it cannot show the non-member row; nothing was changed');
  }
  return profile;
}

/** Bounded lookup of the marked fixture by its exact address. Null when absent. */
export async function findVipMenuQaUser(admin, { maxPages = 50, perPage = 1000 } = {}) {
  for (let page = 1; page <= maxPages; page += 1) {
    const result = await admin.auth.admin.listUsers({ page, perPage });
    if (result.error) throw new Error('VIP menu fixture Auth inventory is unavailable');
    const users = result.data?.users;
    assert.ok(Array.isArray(users));
    const matches = users.filter((user) => user.email?.toLowerCase() === VIP_MENU_QA_EMAIL);
    assert.ok(matches.length <= 1, 'VIP menu fixture identity is ambiguous');
    if (matches.length) {
      assertVipMenuQaUser(matches[0]);
      return matches[0];
    }
    if (users.length < perPage) return null;
  }
  throw new Error('Bounded Auth inventory did not reach its terminal page; fixture absence is unknown');
}

async function readProfile(admin, userId) {
  const { data, error } = await admin.from('profiles').select('id, username, role, is_horse, is_vip').eq('id', userId).maybeSingle();
  if (error) throw new Error('VIP menu fixture profile read failed');
  return assertVipMenuQaProfile(data, userId);
}

/**
 * Creates the marked fixture without a password if it is absent and reads it
 * back. An existing unmarked account with the address is refused, never
 * changed. Idempotent. It never credits, funds, subscribes or joins anything.
 */
export async function setupVipMenuQaPlayer({ admin }) {
  let user = await findVipMenuQaUser(admin);
  let created = false;
  if (!user) {
    const result = await admin.auth.admin.createUser({
      email: VIP_MENU_QA_EMAIL,
      email_confirm: true,
      app_metadata: { vip_menu_live_check_fixture: true, purpose: VIP_MENU_QA_PURPOSE },
      user_metadata: { poker_alias: VIP_MENU_QA_ALIAS, username: VIP_MENU_QA_ALIAS, full_name: 'VIP Menu Live Check' },
    });
    if (result.error) throw new Error('VIP menu fixture creation was not acknowledged; read back the marked identity before retrying');
    user = result.data?.user;
    created = true;
  }
  const confirmed = await admin.auth.admin.getUserById(user.id);
  if (confirmed.error) throw new Error('VIP menu fixture readback failed');
  const userId = assertVipMenuQaUser(confirmed.data?.user);
  await readProfile(admin, userId);
  return { userId, email: VIP_MENU_QA_EMAIL, created };
}

/**
 * Password-less sign-in: a magic-link token minted by the service credential
 * (no email is sent) and verified with the publishable key. Refuses unless
 * the session belongs to the marked fixture and its profile is a non-member.
 */
export async function mintVipMenuQaSession({ admin, anon }) {
  const user = await findVipMenuQaUser(admin);
  if (!user) throw new VipMenuQaError('could-not-tell', 'fixture-missing: run the VIP menu nightly workflow once with identity_setup');
  const userId = assertVipMenuQaUser(user);
  await readProfile(admin, userId);
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email: VIP_MENU_QA_EMAIL });
  const tokenHash = link.data?.properties?.hashed_token;
  if (link.error || !tokenHash) throw new VipMenuQaError('sign-in-refused', 'the fixture sign-in token was not issued');
  const verified = await anon.auth.verifyOtp({ type: 'magiclink', token_hash: tokenHash });
  const session = verified.data?.session;
  if (verified.error || !session) throw new VipMenuQaError('sign-in-refused', 'the fixture sign-in was refused');
  assert.equal(assertVipMenuQaUser(session.user), userId, 'the minted session belongs to another account');
  await ensureVipMenuQaAgeStated(anon);
  return { session, userId };
}

/** The adult date of birth the fixture states, as any adult player does once. */
export const VIP_MENU_QA_BIRTHDAY = '1990-01-01';

/**
 * Poker Arena opens an age gate (an alertdialog over the whole page) for any
 * account that has not stated a date of birth, so a brand-new fixture never
 * reached its menu (first live run, 2026-12-18: "<div role=alertdialog>
 * intercepts pointer events"). The fixture answers it the way a player does:
 * through its own session, with the player's own RPCs, once. It never writes
 * the profile with the service credential.
 */
export async function ensureVipMenuQaAgeStated(client) {
  const read = async () => {
    const { data, error } = await client.rpc('fn_my_age_gate_status');
    if (error || !data || data.ok !== true) {
      throw new VipMenuQaError('could-not-tell', `the fixture age gate status could not be read (${error?.message || data?.reason || 'no answer'})`);
    }
    return data.verified === true;
  };
  if (await read()) return { stated: false };
  const { error } = await client.rpc('fn_set_my_birthday', { p_birthday: VIP_MENU_QA_BIRTHDAY });
  if (error) throw new VipMenuQaError('could-not-tell', `the fixture could not state its date of birth (${error.message})`);
  if (!(await read())) throw new VipMenuQaError('could-not-tell', 'the fixture stated its date of birth but the age gate still asks');
  return { stated: true };
}

function writeFailureReport(error) {
  const out = process.env.VIP_MENU_REPORT;
  if (!out || !path.isAbsolute(out)) return;
  const outcome = error?.outcome || (/is required/.test(error?.message || '') ? 'secret-missing' : 'could-not-tell');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ outcome, error: error.message, stage: 'fixture', surfaces: [] }, null, 2));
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
      assert.equal(env.VIP_MENU_QA_SETUP, '1', 'Explicit fixture setup required (VIP_MENU_QA_SETUP=1)');
      const result = await setupVipMenuQaPlayer({ admin });
      console.log(JSON.stringify({ status: 'ready', ...result }));
    } else {
      const out = process.argv[3];
      assert.ok(out && path.isAbsolute(out), 'mint-session needs an absolute output file');
      const anon = createClient(AUTH_ORIGIN, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, options);
      const { session, userId } = await mintVipMenuQaSession({ admin, anon });
      if (env.GITHUB_ACTIONS === 'true') {
        console.log(`::add-mask::${session.access_token}`);
        console.log(`::add-mask::${session.refresh_token}`);
      }
      fs.writeFileSync(out, JSON.stringify(session), { mode: 0o600 });
      console.log(JSON.stringify({ status: 'session-ready', userId }));
    }
  } catch (error) {
    writeFailureReport(error);
    console.error('VIP_MENU_QA_IDENTITY_FAILED:', error.message);
    process.exitCode = 1;
  }
}
