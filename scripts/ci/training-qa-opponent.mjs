#!/usr/bin/env node
// Second isolated player for a direct signed Training challenge. No password,
// invitations, emails, funding or access to a real player's account.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROBE_ALLOWED_ACCOUNTS, isDedicatedProbeAccount } from '../../src/lib/probeIdentity.js';
import { AUTH_ORIGIN, ACADEMY_FORBIDDEN_NAMES, assertIsolatedAcademyLearnerId } from './academy-qa-learner.mjs';

const email = 'training-opponent@probe.smarter.poker';
const purpose = 'training-duel-qualification';
const alias = 'TrainingQADuel';
function checkRole(role, name) {
  assert.ok(!['admin', 'superadmin', 'owner', 'god', 'servicerole'].includes(String(role || '').trim().toLowerCase().replace(/[ _-]/g, '')),
    'refused privileged identity');
  assert.ok(!ACADEMY_FORBIDDEN_NAMES.includes(String(name || '').toLowerCase().replace(/[^a-z]/g, '')), 'refused protected identity');
}
export function assertTrainingOpponent(user) {
  assert.ok(isDedicatedProbeAccount(email) && !PROBE_ALLOWED_ACCOUNTS.includes(email));
  assert.ok(user?.email === email && user.app_metadata?.training_qualification_fixture === true &&
    user.app_metadata.purpose === purpose, 'unmarked or incorrect Training opponent');
  assert.ok(user.role === 'authenticated' && !user.app_metadata.is_admin, 'ordinary account required');
  for (const key of ['username', 'poker_alias', 'full_name']) checkRole(user.app_metadata.role, user.user_metadata?.[key]);
  return assertIsolatedAcademyLearnerId(user.id);
}

async function find(admin) {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    assert.ok(!error && Array.isArray(data?.users), 'cannot verify fixture inventory');
    const matches = data.users.filter(user => user.email?.toLowerCase() === email);
    assert.ok(matches.length <= 1, 'ambiguous Training opponent');
    if (matches.length) return assertTrainingOpponent(matches[0]);
    if (data.users.length < 1000) return null;
  }
  throw new Error('fixture inventory incomplete');
}

async function verify(admin, id) {
  const result = await admin.auth.admin.getUserById(id);
  assert.ok(!result.error && assertTrainingOpponent(result.data?.user) === id);
  const { data, error } = await admin.from('profiles').select('id, username, role, is_horse').eq('id', id).maybeSingle();
  assert.ok(!error && data?.id === id && data.is_horse !== true, 'isolated player profile required');
  checkRole(data.role, data.username);
}

export async function setupTrainingOpponent(admin) {
  let id = await find(admin);
  const created = !id;
  if (!id) {
    const result = await admin.auth.admin.createUser({
      email, email_confirm: true,
      app_metadata: { training_qualification_fixture: true, purpose },
      user_metadata: { username: alias, poker_alias: alias, full_name: 'Training Duel Qualification' },
    });
    assert.ok(!result.error, 'creation not confirmed; check the marked identity before retrying');
    id = assertTrainingOpponent(result.data?.user);
  }
  await verify(admin, id);
  return { created };
}

export async function mintTrainingOpponent(admin, anon) {
  const id = await find(admin);
  assert.ok(id, 'fixture not set up');
  await verify(admin, id);
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  const token = link.data?.properties?.hashed_token;
  assert.ok(!link.error && token, 'one-time sign-in unavailable');
  const login = await anon.auth.verifyOtp({ type: 'magiclink', token_hash: token });
  const session = login.data?.session;
  assert.ok(!login.error && session?.access_token && session.refresh_token && assertTrainingOpponent(session.user) === id, 'sign-in refused');
  return session;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [, , command, file] = process.argv;
    const { createClient } = await import('@supabase/supabase-js');
    const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
    const admin = createClient(AUTH_ORIGIN, process.env.SUPABASE_SERVICE_ROLE_KEY, options);
    if (command === 'setup' && process.env.TRAINING_OPPONENT_SETUP === '1') {
      console.log(JSON.stringify(await setupTrainingOpponent(admin)));
    } else {
      assert.ok(command === 'mint-session' && file && isAbsolute(file), 'expected mint-session and an absolute file');
      const anon = createClient(AUTH_ORIGIN, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, options);
      const session = await mintTrainingOpponent(admin, anon);
      writeFileSync(file, JSON.stringify(session), { mode: 0o600, flag: 'wx' });
      console.log('Training opponent session ready');
    }
  } catch (error) {
    console.error('Training opponent unavailable', error.code === 'ERR_ASSERTION' ? error.message.split('\n')[0] : '');
    process.exitCode = 1;
  }
}
