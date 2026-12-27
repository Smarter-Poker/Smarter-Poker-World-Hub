/**
 * LAW: ONE PARTNER PAYMENT IS ONE PAYMENT, AND A PLAYER SAYS NOTHING ABOUT MONEY
 * (audit of 2026-12-26; why each broke is in
 * docs/changelog/2026-12-26-micro-tasks-money-audit.md).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { summarizeOfferActivity } from '../src/lib/offerwall/engine/learn.mjs';
import { diamondsFromListingProof, listedTermsFor, listingProof } from '../src/lib/offerwall/listedTerms.mjs';
import { quarantineUnpaidOffer } from '../src/lib/offerwall/missingClaim.mjs';
import { loadActivityRows, loadLedgerRows } from '../src/lib/offerwall/playerRows.mjs';
import { receivePartnerMessage } from '../src/lib/offerwall/postbackInbox.mjs';
import { settleWithDatabase } from '../src/lib/offerwall/settle.mjs';
import { payStreakBonuses } from '../src/lib/offerwall/streakBonus.mjs';
import { taskStanding } from '../src/lib/offerwall/taskStanding.mjs';
import { settlePendingSurveyReferrals, settleSurveyReferralChips } from '../src/lib/playerSurvey/referralChips.mjs';
import { KINGS_CLUB_UUID } from '../src/lib/playerSurvey/constants.mjs';
import { fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';
import { HOLD_MIGRATION, HOLD_SCHEMA_MIGRATION, POSTGRES_READY, readMigration, startOfferwallPostgres } from './helpers/offerwall-ledger-postgres.mjs';
import { connectAsService } from './helpers/pg-supabase.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const DAY = 86_400_000;

/** Tables of rows; `refuse` names tables whose reads fail. Filters are real, so a missing one shows. */
function memory(tables, { refuse = [], rpc = async () => ({ data: null, error: null }) } = {}) {
  return { rpc, from(name) {
    const tests = [];
    let span = null;
    const run = () => {
      if (refuse.includes(name)) return { data: null, error: { message: 'down' } };
      const hit = (tables[name] || []).filter((row) => tests.every((ok) => ok(row)));
      return { data: span ? hit.slice(span[0], span[1] + 1) : hit, error: null };
    };
    const q = {
      select: () => q, order: () => q, limit: () => q, gte: () => q,
      not: (k) => { tests.push((row) => row[k] != null); return q; },
      eq: (k, v) => { tests.push((row) => row[k] === v); return q; },
      in: (k, v) => { tests.push((row) => v.includes(row[k])); return q; },
      range: (a, b) => { span = [a, b]; return q; },
      insert: async (row) => { (tables[name] ||= []).push(row); return { error: null }; },
      maybeSingle: async () => { const { data, error } = run(); return { data: data?.[0] || null, error }; },
      then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
    };
    return q;
  } };
}

test('what proves a partner is never stored', async () => {
  const stored = [];
  const settled = [];
  const db = { from: () => ({ upsert: async (row) => { stored.push(row); return { error: null }; }, select: () => { throw new Error('not here'); } }) };
  await receivePartnerMessage(db, {
    provider: 'admantum', kind: 'credit', transactionId: 't1', userId: USER, offerId: '7', diamonds: 10, verified: true,
    raw: { ip: '1.2.3.4', query: { hash: 'PROOF', payout: '0.10', offer_id: '7' }, body: { Signature: 'PROOF', secretKey: 'PROOF', data: { sig: 'PROOF', api_token: 'PROOF', amount: 10 } } },
  }, {}, { deps: { settle: async (_db, event) => { settled.push(event); return { ok: true, status: 'pending', diamonds: 0 }; }, report: async () => {}, record: async () => {} } });
  assert.equal(stored.length, 1);
  assert.doesNotMatch(JSON.stringify([stored, settled]), /PROOF/, 'neither the inbox nor the ledger');
  assert.deepEqual(settled[0].raw.query, { payout: '0.10', offer_id: '7' }, 'everything else is kept');
});

test('one transaction pays once, whatever the partner calls it the second time', { timeout: 180000, skip: !POSTGRES_READY && 'PostgreSQL binaries are not available here' }, async (t) => {
  const { sql, port } = await startOfferwallPostgres(t);
  sql(readMigration(HOLD_SCHEMA_MIGRATION));
  sql(readMigration(HOLD_MIGRATION));
  sql('GRANT USAGE ON SCHEMA public TO service_role; ALTER TABLE public.micro_task_offers ADD COLUMN title text;');
  const db = await connectAsService(t, port);
  const user = randomUUID();
  sql(`ALTER TABLE public.profiles DISABLE TRIGGER USER; INSERT INTO public.profiles VALUES ('${user}', 100, 100, now()); ALTER TABLE public.profiles ENABLE TRIGGER USER;`);
  const balance = () => Number(sql(`SELECT diamonds FROM public.profiles WHERE id = '${user}'`)) - 100;
  const send = (kind, transactionId, diamonds, provider = 'offerwallgg') => settleWithDatabase(db, { provider, kind, transactionId, userId: user, diamonds, payoutUsd: Math.abs(diamonds) / 100, offerId: '7', raw: {} }, {});

  assert.equal((await send('credit', 'big', 9000)).status, 'held');
  const again = await send('screenout', 'big', 9000);
  assert.deepEqual([again.status, again.diamonds, balance()], ['duplicate', 0, 0], 'a held reward sent again as a screen-out');
  assert.equal((await send('screenout', 'out', 40)).ok, true);
  const afterOut = balance();
  assert.deepEqual([(await send('credit', 'out', 900)).status, balance()], ['duplicate', afterOut], 'and the other way round');

  await send('reversal', 'late', -300);
  assert.deepEqual([(await send('credit', 'late', 300)).status, balance()], ['already_reversed', afterOut], 'a reversal that came first still counts');
  await send('reversal', 'ml', -300, 'mylead');
  assert.equal((await send('credit', 'ml', 300, 'mylead')).status, 'credited', 'MyLead can approve after it rejected');

  const blind = { from: () => { const q = { select: () => q, eq: () => q, limit: async () => ({ data: null, error: { message: 'down' } }) }; return q; }, rpc: () => assert.fail('paid without looking') };
  assert.equal((await settleWithDatabase(blind, { provider: 'offery', kind: 'credit', transactionId: 'x', userId: user, diamonds: 5 }, {})).status, 'db_error', 'the partner sends it again');
});

test('a payment taken back never pays the streak bonuses again', async () => {
  const now = Date.parse('2026-12-24T18:00:00Z');
  const paid = new Set();
  const rows = Array.from({ length: 7 }, (_, i) => ({ user_id: USER, kind: 'credit', status: 'credited', created_at: new Date(now - (7 - i) * DAY).toISOString() }));
  const db = memory({ offerwall_ledger: rows }, { rpc: async (_name, { p_reference_id: ref }) => {
    if (paid.has(ref)) return { data: { success: false, reason: 'duplicate' }, error: null };
    paid.add(ref);
    return { data: { success: true, awarded: 1 }, error: null };
  } });
  assert.equal((await payStreakBonuses(db, { userId: USER, now: now - DAY })).length, 3);
  for (const day of [0, 3]) {
    rows[day].status = 'reversed';
    rows.push({ user_id: USER, kind: 'credit', status: 'credited', created_at: new Date(now).toISOString() });
    const again = await payStreakBonuses(db, { userId: USER, now });
    assert.equal(again.some((row) => row.actionKey === 'micro_task_streak_3' || row.actionKey === 'micro_task_streak_7'), false, `day ${day + 1} taken back`);
  }
  assert.equal([...paid].filter((ref) => ref.includes('micro_task_streak_3') || ref.includes('micro_task_streak_7')).length, 2);
});

test('whether a task repeats is ours to say, never the request', async () => {
  const env = { SUPABASE_SERVICE_ROLE_KEY: 'k' };
  const offer = { userId: USER, provider: 'admantum', offerId: '9', diamonds: 40 };
  const terms = (proof, tables = {}) => listedTermsFor(memory(tables), { ...offer, proof }, env);
  const once = listingProof(offer, env);
  const repeats = listingProof({ ...offer, repeatable: true }, env);
  assert.deepEqual([(await terms(once)).repeatable, (await terms(repeats)).repeatable, (await terms(repeats)).listedDiamonds], [false, true, 40]);
  assert.equal(diamondsFromListingProof({ ...offer, proof: once.replace('.', 'r.') }, env), 0, 'the mark is signed');
  assert.equal((await terms(repeats, { micro_task_offers: [{ id: 'admantum:9', payout_diamonds: 40 }] })).repeatable, false);

  for (const file of ['start', 'activity']) {
    const source = readFileSync(new URL(`../pages/api/offerwall/${file}.js`, import.meta.url), 'utf8');
    assert.match(source, /repeatable: terms\.repeatable/, file);
    assert.doesNotMatch(source, /body\.repeatable/, file);
  }
});

test('closing a claim without paying is not proof that a task pays', async () => {
  const rows = [
    ...Array.from({ length: 6 }, (_, i) => ({ provider: 'offery', offer_id: '1', user_id: `u${i}`, event: 'missing_claim', diamonds: 50 })),
    { provider: 'offery', offer_id: '1', user_id: 'u0', event: 'payout', diamonds: 0 },
  ];
  assert.equal(summarizeOfferActivity(rows)[0].credits, 0);
  assert.equal(summarizeOfferActivity([...rows, { provider: 'offery', offer_id: '1', event: 'payout', diamonds: 5 }])[0].credits, 1);
  const hidden = [];
  const db = memory({ offerwall_user_activity: rows });
  const from = db.from;
  db.from = (name) => (name === 'micro_task_offers'
    ? { update: (patch) => { hidden.push(patch); const q = { eq: () => q, is: () => q, select: () => q, then: (ok) => Promise.resolve({ data: [{}], error: null }).then(ok) }; return q; } }
    : from(name));
  await quarantineUnpaidOffer(db, { provider: 'offery', offerId: '1' });
  assert.equal(hidden.length, 1, 'six unpaid players still hide it');
});

test('a history that could not be read is said to be unknown, never empty', async () => {
  const down = memory({}, { refuse: ['offerwall_ledger', 'offerwall_user_activity'] });
  assert.deepEqual([await loadLedgerRows(down, USER), await loadActivityRows(down, USER)], [null, null]);
  assert.deepEqual([await loadLedgerRows(memory({}), USER), await loadActivityRows(memory({}), USER)], [[], []]);
  assert.match(readFileSync(new URL('../pages/api/offerwall/feed.js', import.meta.url), 'utf8'), /historyKnown: ledgerRows !== null && activityRows !== null/);
});

test('a list read from the United States says nothing about another country', async () => {
  const db = memory({ micro_task_offers: [{ id: 'admantum:1', status: 'expired', hidden_reason: 'partner_ended', geo: [] }, { id: 'admantum:2', status: 'live', geo: ['US'] }] });
  const standing = (offerId, country) => taskStanding(db, { provider: 'admantum', offerId, country }, { env: {}, fetchImpl: async () => { throw new Error('offline'); } });
  assert.deepEqual([await standing('1', 'US'), await standing('1', ''), await standing('1', 'GB'), await standing('2', 'GB')], ['ended', 'ended', 'open', 'closed_here']);
});

test('a survey retake that was stored but not counted is carried on with', async () => {
  const tables = {
    player_profile_survey: [{ user_id: USER, status: 'failed', attempt_count: 1, consent_at: '2026-12-20T00:00:00Z', answers: {} }],
    player_profile_survey_attempts: [{ user_id: USER, attempt_number: 1, completed_at: '2026-12-20T01:00:00Z' }],
  };
  let refuseCount = 1;
  const db = memory(tables);
  const from = db.from;
  db.from = (name) => ({ ...from(name),
    insert: (row) => {
      const taken = tables[name].some((item) => item.user_id === row.user_id && item.attempt_number === row.attempt_number);
      if (!taken) tables[name].push(row);
      return { select: () => ({ maybeSingle: async () => (taken ? { data: null, error: { code: '23505', message: 'duplicate key' } } : { data: row, error: null }) }) };
    },
    update: (patch) => {
      const query = from(name);
      return Object.assign(query, { select: async () => {
        if (refuseCount > 0) { refuseCount -= 1; return { error: { message: 'down' } }; }
        const { data } = await query;
        for (const row of data) Object.assign(row, patch);
        return { data, error: null };
      } });
    } });
  const route = await loadRoute('pages/api/player-survey/session.js', {
    doubles: {
      '../../../src/lib/supabaseServerClient': { createClient: () => db },
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      '../../../src/lib/rewards/auth': { requireAuth: async () => USER },
      '../../../src/lib/playerSurvey/device.mjs': { checkSurveyDevice: async () => true },
      '../../../src/lib/playerSurvey/server.mjs': {
        attemptGate: () => ({ ok: true }), newSeed: () => 'seed',
        readSurveyRow: async () => tables.player_profile_survey[0], sessionPayload: (row, attempt) => ({ attempt: attempt.attempt_number, count: row.attempt_count }),
      },
    },
    real: ['questions', 'constants'].map((name) => `../../../src/lib/playerSurvey/${name}.mjs`),
  });
  const start = async () => {
    const res = fakeRes();
    await withEnv({ SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789' }, () => route.default(fakeReq({ method: 'POST', body: { consent: true } }), res));
    return res;
  };
  assert.equal((await start()).statusCode, 500);
  const second = await start();
  assert.deepEqual([second.statusCode, second.body.attempt, second.body.count], [200, 2, 2]);
  assert.equal(tables.player_profile_survey_attempts.length, 2, 'the same attempt, not a third');
});

test('referral chips: every unpaid friend is reached, and an unread check pays nobody', async () => {
  const friends = Array.from({ length: 250 }, (_, i) => `friend-${String(i).padStart(3, '0')}`);
  const tables = {
    player_profile_survey: [{ user_id: USER, rewarded_at: '2026-12-24T00:00:00Z' }],
    referrals: friends.map((id) => ({ referrer_id: USER, referee_id: id })),
    player_survey_referral_chip_awards: friends.slice(0, 200).map((id) => ({ referee_id: id })),
    profiles: [{ id: USER, phone: '1', email: 'a@x.test' }, ...friends.map((id) => ({ id, phone: id, email: `${id}@x.test`, phone_verified: true, email_verified: true }))],
    club_members: friends.map((id) => ({ club_id: KINGS_CLUB_UUID, user_id: id, status: 'active', is_active: true })),
  };
  let calls = 0;
  const rpc = async () => { calls += 1; return { data: { success: true }, error: null }; };
  for (const refuse of ['club_invite_attributions', 'player_survey_referral_chip_awards', 'profiles', 'club_members', 'unions']) {
    const answer = await settleSurveyReferralChips(memory(tables, { refuse: [refuse], rpc }), friends[249]);
    assert.deepEqual([answer.ok, calls], [false, 0], refuse);
  }
  const swept = await settlePendingSurveyReferrals(memory(tables, { rpc }));
  assert.deepEqual([swept.ok, swept.checked, swept.paid, calls], [true, 50, 50, 50]);
  assert.equal((await settlePendingSurveyReferrals(memory(tables, { refuse: ['referrals'], rpc }))).ok, false);
});

test('referral chips: agents, super agents, sub agents, owners, co-owners, and admins never receive referral promo chips', async () => {
  const refereeId = '22222222-2222-4222-8222-222222222222';
  const baseTables = () => ({
    player_profile_survey: [{ user_id: USER, rewarded_at: '2026-12-26T16:06:27Z' }],
    referrals: [{ referrer_id: USER, referee_id: refereeId, status: 'completed' }],
    profiles: [
      { id: USER, phone: '111', email: 'ref@x.test' },
      { id: refereeId, phone: '222', email: 'friend@x.test', phone_verified: true, email_verified: true },
    ],
    club_members: [
      { club_id: KINGS_CLUB_UUID, user_id: refereeId, role: 'player', status: 'active', is_active: true },
    ],
    unions: [],
  });

  for (const role of ['agent', 'super_agent', 'sub_agent', 'owner', 'co_owner', 'admin']) {
    let calls = 0;
    const rpc = async () => { calls += 1; return { data: { success: true }, error: null }; };
    const t = baseTables();
    t.club_members.push({ club_id: KINGS_CLUB_UUID, user_id: USER, role, status: 'active', is_active: true });
    const res = await settleSurveyReferralChips(memory(t, { rpc }), refereeId);
    assert.deepEqual([res.ok, res.reason, calls], [true, 'players_only', 0], role);
  }

  for (const [label, mutate] of [
    ['platform is_admin', (t) => { t.profiles[0].is_admin = true; }],
    ['platform role admin', (t) => { t.profiles[0].role = 'admin'; }],
    ['union owner', (t) => { t.unions.push({ id: 'u1', owner_id: USER }); }],
  ]) {
    let calls = 0;
    const rpc = async () => { calls += 1; return { data: { success: true }, error: null }; };
    const t = baseTables();
    mutate(t);
    const res = await settleSurveyReferralChips(memory(t, { rpc }), refereeId);
    assert.deepEqual([res.ok, res.reason, calls], [true, 'players_only', 0], label);
  }

  // Regular player still receives the 10 promo chips.
  let playerCalls = 0;
  const tPlayer = baseTables();
  tPlayer.club_members.push({ club_id: KINGS_CLUB_UUID, user_id: USER, role: 'player', status: 'active', is_active: true });
  const playerRes = await settleSurveyReferralChips(
    memory(tPlayer, { rpc: async () => { playerCalls += 1; return { data: { success: true }, error: null }; } }),
    refereeId
  );
  assert.deepEqual([playerRes.ok, playerRes.reason, playerCalls], [true, 'paid', 1]);
});
