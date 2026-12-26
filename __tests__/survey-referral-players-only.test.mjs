import assert from 'node:assert/strict';
import test from 'node:test';
import { settleSurveyReferralChips } from '../src/lib/playerSurvey/referralChips.mjs';
import { KINGS_CLUB_UUID } from '../src/lib/playerSurvey/constants.mjs';

const REFERRER = '11111111-1111-4111-8111-111111111111';
const REFEREE = '22222222-2222-4222-8222-222222222222';

function memory(tables, { refuse = [], rpc = async () => ({ data: { success: true }, error: null }) } = {}) {
  return {
    rpc,
    from(name) {
      const tests = [];
      let span = null;
      const run = () => {
        if (refuse.includes(name)) return { data: null, error: { message: 'down' } };
        const hit = (tables[name] || []).filter((row) => tests.every((ok) => ok(row)));
        return { data: span ? hit.slice(span[0], span[1] + 1) : hit, error: null };
      };
      const q = {
        select: () => q,
        order: () => q,
        limit: () => q,
        not: (k) => { tests.push((row) => row[k] != null); return q; },
        eq: (k, v) => { tests.push((row) => row[k] === v); return q; },
        in: (k, v) => { tests.push((row) => v.includes(row[k])); return q; },
        range: (a, b) => { span = [a, b]; return q; },
        insert: async (row) => { (tables[name] ||= []).push(row); return { error: null }; },
        maybeSingle: async () => { const { data, error } = run(); return { data: data?.[0] || null, error }; },
        then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
      };
      return q;
    },
  };
}

function baseTables() {
  return {
    player_profile_survey: [{ user_id: REFERRER, rewarded_at: '2026-12-26T16:06:27Z' }],
    referrals: [{ referrer_id: REFERRER, referee_id: REFEREE, status: 'completed' }],
    profiles: [
      { id: REFERRER, phone: '111', email: 'ref@x.test' },
      { id: REFEREE, phone: '222', email: 'friend@x.test', phone_verified: true, email_verified: true },
    ],
    club_members: [
      { club_id: KINGS_CLUB_UUID, user_id: REFEREE, role: 'player', status: 'active', is_active: true },
    ],
    unions: [],
  };
}

test('agents, super agents, sub agents, owners, co-owners, and admins never receive referral promo chips', async () => {
  for (const role of ['agent', 'super_agent', 'sub_agent', 'owner', 'co_owner', 'admin']) {
    let calls = 0;
    const t = baseTables();
    t.club_members.push({ club_id: KINGS_CLUB_UUID, user_id: REFERRER, role, status: 'active', is_active: true });
    const res = await settleSurveyReferralChips(
      memory(t, { rpc: async () => { calls += 1; return { data: { success: true }, error: null }; } }),
      REFEREE
    );
    assert.deepEqual([res.ok, res.reason, calls], [true, 'players_only', 0], role);
  }

  for (const [label, mutate] of [
    ['platform is_admin', (t) => { t.profiles[0].is_admin = true; }],
    ['platform role admin', (t) => { t.profiles[0].role = 'admin'; }],
    ['platform role superadmin', (t) => { t.profiles[0].role = 'superadmin'; }],
    ['platform role god', (t) => { t.profiles[0].role = 'god'; }],
    ['union owner', (t) => { t.unions.push({ id: 'u1', owner_id: REFERRER }); }],
  ]) {
    let calls = 0;
    const t = baseTables();
    mutate(t);
    const res = await settleSurveyReferralChips(
      memory(t, { rpc: async () => { calls += 1; return { data: { success: true }, error: null }; } }),
      REFEREE
    );
    assert.deepEqual([res.ok, res.reason, calls], [true, 'players_only', 0], label);
  }

  let calls = 0;
  const tPlayer = baseTables();
  tPlayer.club_members.push({ club_id: KINGS_CLUB_UUID, user_id: REFERRER, role: 'player', status: 'active', is_active: true });
  const res = await settleSurveyReferralChips(
    memory(tPlayer, { rpc: async () => { calls += 1; return { data: { success: true }, error: null }; } }),
    REFEREE
  );
  assert.deepEqual([res.ok, res.reason, calls], [true, 'paid', 1]);
});
