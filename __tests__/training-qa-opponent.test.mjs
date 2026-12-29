import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { assertTrainingOpponent, setupTrainingOpponent, mintTrainingOpponent } from '../scripts/ci/training-qa-opponent.mjs';
const user = {
  id: randomUUID(), email: 'training-opponent@probe.smarter.poker', role: 'authenticated',
  app_metadata: { training_qualification_fixture: true, purpose: 'training-duel-qualification' },
};
test('only the exact ordinary marked opponent is eligible', () => {
  assert.equal(assertTrainingOpponent(user), user.id);
  for (const change of [
    { email: 'academy-learner@probe.smarter.poker' }, { role: 'admin' },
    { app_metadata: { ...user.app_metadata, role: 'super_admin' } }, { app_metadata: {} },
    { app_metadata: { ...user.app_metadata, purpose: 'other' } }, { user_metadata: { username: 'KingFish' } },
  ]) assert.throws(() => assertTrainingOpponent({ ...user, ...change }));
});
test('explicit setup is idempotent, unknown identities and elevated profiles block sign-in', async () => {
  let created = 0;
  let users = [];
  let issued = 0;
  const profile = { id: user.id, role: 'user', is_horse: false };
  const admin = {
    auth: { admin: {
      listUsers: () => ({ data: { users } }),
      createUser(input) {
        assert.equal(input.email, user.email);
        assert.deepEqual(input.app_metadata, user.app_metadata);
        assert.equal(input.password, undefined);
        created++;
        users = [user];
        return { data: { user } };
      },
      getUserById: () => ({ data: { user } }),
      generateLink(params) {
        assert.deepEqual(params, { type: 'magiclink', email: user.email });
        issued++;
        return { data: { properties: { hashed_token: 'fixture' } } };
      },
    } },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => ({ data: profile }) }) }) }),
  };
  const anon = { auth: { verifyOtp: () => ({ data: { session: { user, access_token: 'mock', refresh_token: 'mock' } } }) } };
  await assert.rejects(mintTrainingOpponent(admin, anon));
  assert.equal((await setupTrainingOpponent(admin)).created, true);
  assert.equal((await setupTrainingOpponent(admin)).created, false);
  assert.equal((await mintTrainingOpponent(admin, anon)).user.id, user.id);
  profile.role = 'admin';
  await assert.rejects(mintTrainingOpponent(admin, anon));
  users = [{ ...user, app_metadata: {} }];
  await assert.rejects(setupTrainingOpponent(admin));
  assert.equal(created, 1);
  assert.equal(issued, 1);
});
