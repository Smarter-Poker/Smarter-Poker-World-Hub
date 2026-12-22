/**
 * LAW: the owner's new-signup alert describes a finished account, read as saved.
 *
 * 2026-12-22: every Google and Facebook sign-up (18 of 18 in two weeks) reached
 * the owner as "New Independent User: Player<id> | Channel: direct | Landing: /
 * | No Club Joined", seconds after the account was created. The person had not
 * yet picked a name or been offered a club (most joined KINGS CLUB minutes
 * later), and the alert read the sign-in token, minted before the callback
 * saved where the person came from. The alert now waits for Profile Details
 * and reads the saved account.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  notifyOwnerOfIndependentSignup,
  isUnfinishedSocialSignup,
} from '../src/lib/acquisition/ownerNewUserAlert.mjs';

const UID = 'd2714d8e-c061-4012-a8b9-da8d81f9890f';

function fakeSupabase({ savedUser, memberships = [] } = {}) {
  const calls = { getUserById: 0, stamped: null };
  const rowsFor = (table) => (table === 'club_members' ? memberships : []);
  const chain = (table) => {
    const q = {
      select: () => q, eq: () => q, limit: () => q, in: () => q, order: () => q,
      then: (resolve) => resolve({ data: rowsFor(table), error: null }),
    };
    return q;
  };
  return {
    calls,
    from: chain,
    auth: {
      admin: {
        getUserById: async () => { calls.getUserById += 1; return { data: { user: savedUser }, error: null }; },
        updateUserById: async (_id, patch) => { calls.stamped = patch; return { error: null }; },
      },
    },
  };
}

const tokenUser = (provider, extra = {}) => ({
  id: UID,
  email: 'person@gmail.com',
  app_metadata: { provider, ...extra },
  user_metadata: { full_name: 'A Person' },
});

test('a social sign-up still on its placeholder handle is not announced', async () => {
  for (const provider of ['google', 'facebook', 'apple']) {
    const user = tokenUser(provider);
    const supabase = fakeSupabase({ savedUser: user });
    let delivered = 0;
    const res = await notifyOwnerOfIndependentSignup(supabase, user, {
      profile: { username: 'Playerd2714d8ec' },
      includeAllOrganicSignups: true,
      notifyFn: async () => { delivered += 1; return { ok: true }; },
      sendEmail: async () => ({ ok: true }),
    });
    assert.deepEqual(res, { alerted: false, reason: 'profile_pending' }, provider);
    assert.equal(delivered, 0, `${provider}: nothing may reach the owner before Profile Details`);
    assert.equal(supabase.calls.stamped, null, `${provider}: the sent marker must stay unset so the finished account still alerts`);
  }
});

test('once Profile Details are saved the alert goes out with the saved name, source and club', async () => {
  const stale = tokenUser('google');
  const saved = {
    ...stale,
    app_metadata: { provider: 'google', signup_profile_details_completed: true, signup_profile_details_pending: false },
    user_metadata: {
      full_name: 'A Person',
      acquisition_utm_source: 'facebook',
      acquisition_utm_medium: 'social',
      acquisition_landing_path: '/auth',
    },
  };
  const supabase = fakeSupabase({ savedUser: saved, memberships: [{ club_id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', invited_by: null }] });
  const sent = [];
  const res = await notifyOwnerOfIndependentSignup(supabase, stale, {
    profile: { username: 'parker0909' },
    includeAllOrganicSignups: true,
    notifyFn: async (_s, payload) => { sent.push(payload); return { ok: true }; },
    sendEmail: async () => ({ ok: true }),
  });
  assert.equal(res.alerted, true);
  assert.equal(supabase.calls.getUserById, 1, 'the saved account is read even when the token copy has metadata');
  assert.equal(sent.length, 1);
  assert.match(sent[0].title, /parker0909/);
  assert.doesNotMatch(sent[0].title, /Independent/, 'a club member is not an independent user');
  assert.match(sent[0].body, /Landing: \/auth/);
  assert.doesNotMatch(sent[0].body, /Channel: direct/, 'the saved source wins over the stale token');
  assert.match(sent[0].body, /Joined Club/);
});

test('only an unfinished social account is held', () => {
  assert.equal(isUnfinishedSocialSignup(tokenUser('facebook'), { username: 'Playere60e5ac10' }), true);
  assert.equal(isUnfinishedSocialSignup(tokenUser('facebook', { signup_profile_details_completed: true }), { username: 'Playere60e5ac10' }), false);
  assert.equal(isUnfinishedSocialSignup(tokenUser('google'), { username: 'parker0909' }), false);
  assert.equal(isUnfinishedSocialSignup(tokenUser('email'), { username: 'Playere60e5ac10' }), false, 'email sign-ups pick their name on the form');
  assert.equal(isUnfinishedSocialSignup(tokenUser('google'), null), false);
});

test('the guard sits before anything is stamped or sent', () => {
  const src = readFileSync(new URL('../src/lib/acquisition/ownerNewUserAlert.mjs', import.meta.url), 'utf8');
  const guard = src.indexOf('if (isUnfinishedSocialSignup(resolvedUser, profile))');
  const stamp = src.indexOf('owner_organic_alert_sent_at: sentAt');
  assert.ok(guard > 0 && stamp > guard, 'the unfinished-profile guard must run before the sent marker is written');
  assert.doesNotMatch(src, /if \(hasUserMeta && hasAppMeta\) return user;/, 'the token copy must never stand in for the saved account');
});
