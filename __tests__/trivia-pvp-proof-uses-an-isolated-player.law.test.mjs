/**
 * LAW: THE LIVE TRIVIA PVP PROOF PLAYS ONLY AS ITS OWN ISOLATED FIXTURE
 * ═══════════════════════════════════════════════════════════════════════════
 * Until 2026-12-17 the live 1v1 proof (scripts/qualification/triviaLive.mjs)
 * signed in with the shared CI password of the public brand account
 * "Smarter.Poker Official" (2d1cd6c3-...). Every proof staked its real 10
 * diamonds, so the brand showed a public 0-16 PvP record, -160 diamonds, and a
 * loss in every horse's history. No isolated PvP fixture existed.
 *
 * It now plays only as trivia-pvp@probe.smarter.poker
 * (scripts/ci/trivia-pvp-qa-identity.mjs): a marked, ordinary, non-horse,
 * non-admin player with no password, signed in password-less by a separate
 * mint step. It runs once a day from trivia-pvp-nightly-live-check.yml, which
 * is on both schedule allowlists (CLAUDE.md 11.4 and CHECK 6c).
 *
 * IF THIS FILE GOES RED, YOUR CHANGE IS THE BUG.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  FUNDING_FLOOR, FUNDING_TARGET, TRIVIA_PVP_FORBIDDEN_ACCOUNT_IDS, TRIVIA_PVP_FORBIDDEN_NAMES, TRIVIA_PVP_QA_EMAIL,
  TRIVIA_PVP_QA_PURPOSE, assertIsolatedTriviaPvpPlayerId, assertTriviaPvpQaProfile, assertTriviaPvpQaUser,
  fundTriviaPvpQaPlayer, fundingReference, mintTriviaPvpQaSession, setupTriviaPvpQaPlayer,
} from '../scripts/ci/trivia-pvp-qa-identity.mjs';
import { PROBE_ALLOWED_ACCOUNTS } from '../src/lib/probeIdentity.js';

const read = (rel) => fs.readFileSync(rel, 'utf8');
const BRAND = '2d1cd6c3-5700-4af9-a271-d4863fdab20d';
const ID = '6f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4e';
const fixture = (overrides = {}) => ({ id: ID, email: TRIVIA_PVP_QA_EMAIL,
  app_metadata: { trivia_pvp_qualification_fixture: true, purpose: TRIVIA_PVP_QA_PURPOSE },
  user_metadata: { poker_alias: 'TriviaPvPQA' }, ...overrides });
const profile = (overrides = {}) => ({ id: ID, username: 'TriviaPvPQA', role: null, is_horse: false, diamonds: 500, ...overrides });

test('the brand, owner and admin accounts are refused by id and by name', () => {
  for (const id of [BRAND, '47965354-0e56-43ef-931c-ddaab82af765', '3bb71bfe-f723-427c-aac7-a853ba04a014']) {
    assert.ok(TRIVIA_PVP_FORBIDDEN_ACCOUNT_IDS.includes(id));
    assert.throws(() => assertIsolatedTriviaPvpPlayerId(id), /brand, owner or an admin/);
    assert.throws(() => assertTriviaPvpQaUser(fixture({ id })));
  }
  for (const name of ['kingfish', 'danimal', 'smarterpokerofficial', 'danielsmarter', 'smarterpoker']) {
    assert.ok(TRIVIA_PVP_FORBIDDEN_NAMES.includes(name));
  }
  assert.equal(assertTriviaPvpQaUser(fixture()), ID);
});

test('only the marked probe fixture passes the identity check', () => {
  assert.ok(TRIVIA_PVP_QA_EMAIL.endsWith('@probe.smarter.poker'));
  const refused = [
    fixture({ email: 'daniel@smarter.poker' }),
    fixture({ email: PROBE_ALLOWED_ACCOUNTS[0] }),
    fixture({ email: 'trivia-pvp@smarter.poker' }),
    fixture({ app_metadata: {} }),
    fixture({ app_metadata: { trivia_pvp_qualification_fixture: 'true', purpose: TRIVIA_PVP_QA_PURPOSE } }),
    fixture({ app_metadata: { trivia_pvp_qualification_fixture: true, purpose: 'academy-qualification' } }),
    fixture({ app_metadata: { trivia_pvp_qualification_fixture: true, purpose: TRIVIA_PVP_QA_PURPOSE, role: 'god' } }),
    fixture({ user_metadata: { username: 'KingFish' } }),
    fixture({ user_metadata: { full_name: 'Smarter.Poker Official' } }),
  ];
  for (const user of refused) assert.throws(() => assertTriviaPvpQaUser(user), undefined, JSON.stringify(user));
  assert.ok(assertTriviaPvpQaProfile(profile(), ID));
  for (const bad of [profile({ is_horse: true }), profile({ role: 'admin' }), profile({ username: 'smarterpoker' }), profile({ id: BRAND })]) {
    assert.throws(() => assertTriviaPvpQaProfile(bad, ID), undefined, JSON.stringify(bad));
  }
});

function fakeAdmin({ users = [], balance = 0, rpcReply } = {}) {
  const calls = { created: [], rpc: [], links: [] };
  const admin = {
    auth: { admin: {
      listUsers: async () => ({ data: { users } }),
      createUser: async (args) => { calls.created.push(args); const user = { id: ID, email: args.email, app_metadata: args.app_metadata, user_metadata: args.user_metadata }; users.push(user); return { data: { user } }; },
      getUserById: async (id) => ({ data: { user: users.find((u) => u.id === id) } }),
      generateLink: async (args) => { calls.links.push(args); return { data: { properties: { hashed_token: 'h' } } }; },
    } },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profile({ diamonds: balance }) }) }) }) }),
    rpc: async (name, args) => { calls.rpc.push({ name, args }); return { data: rpcReply ?? { success: true, new_balance: balance + args.p_amount, transaction_id: 't' } }; },
  };
  return { admin, calls };
}

test('setup creates the marked fixture with no password, and refuses an unmarked one', async () => {
  const { admin, calls } = fakeAdmin();
  const result = await setupTriviaPvpQaPlayer({ admin, now: new Date('2026-12-17T16:00:00Z') });
  assert.equal(result.userId, ID);
  assert.equal(calls.created.length, 1);
  assert.ok(!('password' in calls.created[0]), 'the fixture never gets a password');
  assert.equal(calls.created[0].app_metadata.trivia_pvp_qualification_fixture, true);
  assert.equal(calls.created[0].email_confirm, true);
  // Idempotent: a second setup creates nothing.
  await setupTriviaPvpQaPlayer({ admin });
  assert.equal(calls.created.length, 1);
  const unmarked = fakeAdmin({ users: [{ id: ID, email: TRIVIA_PVP_QA_EMAIL, app_metadata: {} }] });
  await assert.rejects(() => setupTriviaPvpQaPlayer({ admin: unmarked.admin }));
  assert.equal(unmarked.calls.created.length, 0);
});

test('funding is bounded, idempotent per month and goes through the platform credit door', async () => {
  const now = new Date('2026-12-17T16:00:00Z');
  assert.equal(fundingReference(now), 'trivia-pvp-qa-fixture:funding:2026-12');
  const low = fakeAdmin({ users: [fixture()], balance: 30 });
  const funded = await fundTriviaPvpQaPlayer({ admin: low.admin, userId: ID, now });
  assert.equal(funded.funded, true);
  assert.equal(low.calls.rpc.length, 1);
  assert.equal(low.calls.rpc[0].name, 'add_diamonds_to_balance');
  assert.equal(low.calls.rpc[0].args.p_amount, FUNDING_TARGET - 30);
  assert.equal(low.calls.rpc[0].args.p_type, 'adjustment');
  assert.equal(low.calls.rpc[0].args.p_reference_id, 'trivia-pvp-qa-fixture:funding:2026-12');
  const high = fakeAdmin({ users: [fixture()], balance: FUNDING_FLOOR });
  assert.equal((await fundTriviaPvpQaPlayer({ admin: high.admin, userId: ID, now })).funded, false);
  assert.equal(high.calls.rpc.length, 0);
  const dup = fakeAdmin({ users: [fixture()], balance: 0, rpcReply: { success: false, duplicate: true } });
  assert.equal((await fundTriviaPvpQaPlayer({ admin: dup.admin, userId: ID, now })).reason, 'already-funded-this-month');
  await assert.rejects(() => fundTriviaPvpQaPlayer({ admin: low.admin, userId: BRAND, now }));
  const src = read('scripts/ci/trivia-pvp-qa-identity.mjs');
  assert.doesNotMatch(src, /\.from\(['"](profiles|diamond_transactions|user_diamonds)['"]\)\.(insert|update|upsert)/, 'never hand-write a wallet row');
});

test('the session is minted password-less and only for the marked, funded fixture', async () => {
  const anon = { auth: { verifyOtp: async ({ type, token_hash }) => {
    assert.equal(type, 'magiclink'); assert.equal(token_hash, 'h');
    return { data: { session: { access_token: 'a', refresh_token: 'r', user: fixture() } } };
  } } };
  const ok = fakeAdmin({ users: [fixture()], balance: 500 });
  const minted = await mintTriviaPvpQaSession({ admin: ok.admin, anon });
  assert.equal(minted.userId, ID);
  assert.deepEqual(ok.calls.links, [{ type: 'magiclink', email: TRIVIA_PVP_QA_EMAIL }]);
  await assert.rejects(() => mintTriviaPvpQaSession({ admin: fakeAdmin().admin, anon }), /fixture-missing/);
  await assert.rejects(() => mintTriviaPvpQaSession({ admin: fakeAdmin({ users: [fixture()], balance: 9 }).admin, anon }), /fixture-unfunded/);
  const wrong = { auth: { verifyOtp: async () => ({ data: { session: { user: fixture({ id: BRAND }) } } }) } };
  await assert.rejects(() => mintTriviaPvpQaSession({ admin: ok.admin, anon: wrong }));
});

test('no password and no brand credential reaches the PvP proof', () => {
  const proof = read('scripts/qualification/triviaLive.mjs');
  for (const token of ['signInWithPassword', 'TEST_USER_EMAIL', 'TEST_USER_PASSWORD', 'E2E_TRIVIA', 'SUPABASE_SERVICE_ROLE_KEY', 'daniel@smarter.poker', BRAND]) {
    assert.ok(!proof.includes(token), `triviaLive.mjs must not reference ${token}`);
  }
  assert.ok(proof.indexOf('assertTriviaPvpQaUser(who.data.user)') < proof.indexOf('chromium.launch()'), 'refuse before any page opens');
  const identity = read('scripts/ci/trivia-pvp-qa-identity.mjs');
  assert.doesNotMatch(identity, /password\s*:/, 'the fixture is created and signed in without a password');
  assert.doesNotMatch(identity, /auth\.users/, 'never written by SQL into auth tables');

  const footer = read('.github/workflows/global-footer-e2e.yml');
  const nightly = read('.github/workflows/trivia-pvp-nightly-live-check.yml');
  for (const [name, wf] of [['global-footer-e2e trivia-live', footer.slice(footer.indexOf('  trivia-live:'), footer.indexOf('  trivia-crowd:'))], ['trivia-pvp-nightly', nightly]]) {
    assert.doesNotMatch(wf, /TEST_USER_EMAIL|TEST_USER_PASSWORD|E2E_TRIVIA_EMAIL|E2E_TRIVIA_PASSWORD/, `${name} must not use the brand account credentials`);
    const proofStep = wf.slice(wf.indexOf('run: node scripts/ci/trivia-pvp-qa-identity.mjs mint-session'), wf.indexOf('run: node scripts/qualification/triviaLive.mjs'));
    assert.ok(proofStep.includes('TRIVIA_PVP_SESSION_FILE'), `${name} hands the proof the minted session`);
    assert.doesNotMatch(proofStep, /SUPABASE_SERVICE_ROLE_KEY/, `${name}: the proof step never holds the service credential`);
  }
});

test('the nightly proof is allowlisted, plain, outside every closed window and never releases', () => {
  const wf = read('.github/workflows/trivia-pvp-nightly-live-check.yml');
  const crons = [...wf.matchAll(/- cron: '([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(crons, ['17 13 * * *'], 'one schedule, 13:17 UTC');
  // 13:17 UTC is 07:17 CST / 08:17 CDT: outside 23:45-04:15 Central, 4-6 AM Central and :50-:03 UTC.
  for (const offset of [6, 5]) {
    const central = 13 - offset + 17 / 60;
    assert.ok(central > 6 && central < 23.75);
  }
  assert.match(wf, /TRIVIA_LIVE_MODE: pvp/);
  assert.match(wf, /TRIVIA_RUNBACK: none/);
  assert.match(wf, /if: github\.event_name == 'workflow_dispatch' && inputs\.identity_setup/, 'setup and funding are manual only');
  assert.match(wf, /label trivia-pvp-nightly/);
  assert.match(wf, /gh issue close/);
  assert.match(wf, /permissions:\n  contents: read\n  issues: write\n  actions: read\n/, 'actions: read only to find the last leave-early record');
  const releaseCommands = new RegExp([['vercel', 'deploy'], ['deploy', 'hook'], ['gh workflow', 'run'], ['gh pr', 'merge']].map((p) => p.join('[ -]')).join('|'), 'i');
  assert.doesNotMatch(wf, releaseCommands, 'it never deploys, retries or releases');
  assert.match(read('CLAUDE.md'), /`trivia-pvp-nightly-live-check\.yml`/, 'on the CLAUDE.md 11.4 schedule allowlist');
  assert.match(read('.github/workflows/build-safety-gate.yml'), /ALLOWLIST="[^"]*\btrivia-pvp-nightly-live-check\b/, 'on the CHECK 6c allowlist');
});

test('the same nightly run proves the leave-early path, and the next night proves its settlement', () => {
  const wf = read('.github/workflows/trivia-pvp-nightly-live-check.yml');
  const proof = read('scripts/qualification/triviaLive.mjs');
  // No second schedule: one cron, one proof step carrying both cases.
  assert.equal([...wf.matchAll(/- cron:/g)].length, 1);
  assert.equal([...wf.matchAll(/run: node scripts\/qualification\/triviaLive\.mjs/g)].length, 1);
  assert.match(wf, /TRIVIA_PVP_LEAVE_EARLY: '1'/);
  assert.match(wf, /TRIVIA_PVP_PRIOR_LEAVE_FILE: \$\{\{ runner\.temp \}\}\/trivia-pvp-prior-leave\.json/);
  // The prior record comes from the previous run's own artifact, found before the session is minted.
  const find = wf.indexOf('name: Find the last leave-early match to verify');
  assert.ok(find > 0 && find < wf.indexOf('mint-session'), 'found before the session exists');
  const findStep = wf.slice(find, wf.indexOf('- name:', find + 10));
  assert.match(findStep, /gh run download "\$id" --name "trivia-pvp-nightly-\$id"/);
  assert.doesNotMatch(findStep, /SUPABASE|secrets\./, 'the lookup holds no database credential');
  for (const name of ['leave-early-unsettled', 'leave-early-defect', 'leave-early-unknown']) {
    assert.ok(wf.includes(name), `the issue explains ${name}`);
    assert.ok(proof.includes(name), `the proof names ${name}`);
  }
  // Last night's leaver is checked BEFORE any page opens: the PvP page resumes, and would settle, an open match.
  assert.ok(proof.indexOf('if (leaveEarly) await verifyPriorLeave()') < proof.indexOf('chromium.launch()'));
  assert.ok(proof.includes('if (leaveEarly) await verifyPriorLeave()'));
  // A wrong old settlement never stops tonight's games, so tomorrow has a new match to read; it still fails the run.
  assert.match(proof, /verifyPriorLeave\(\)\.catch\(\(error\) => \{ if \(!report\.priorLeave\) throw error; priorFailure = error; \}\)/);
  assert.ok(proof.indexOf('if (priorFailure) throw priorFailure;') > proof.indexOf('if (leaveEarly) await playLeaveEarly(context, crashes);'));
  assert.match(proof, /if \(item\.forfeit\) assert\.equal\(item\.myCorrect, null/, 'a forfeit has no score');
  assert.ok(proof.indexOf('if (leaveEarly) await playLeaveEarly(context, crashes);') > proof.indexOf('else await playPvp(page, crashes);'),
    'the existing full match is played first and unchanged');
  // Server reads only, as the fixture's own bearer session.
  assert.match(proof, /Authorization: `Bearer \$\{session\.access_token\}`/);
  assert.match(proof, /serverRead\('\/api\/trivia\/pvp\/resume'\)/);
  assert.match(proof, /\/api\/trivia\/pvp\/history\?limit=20/);
  // Minimal stake, a few committed answers, and the outcomes that matter.
  assert.match(proof, /const LEAVE_EARLY_ANSWERS = 3;/);
  assert.match(proof, /assert\.match\(await entry\.first\(\)\.innerText\(\), \/\^Join For 10\$\/i\)/);
  assert.match(proof, /assert\.notEqual\(item\.outcome, 'win'/, 'never a win for the player who left');
  assert.match(proof, /assert\.equal\(item\.myAnswerCount, prior\.answered/, 'settled on the committed answers');
  assert.match(proof, /settled >= deadline - 1000/, 'never settled before its deadline');
  assert.match(proof, /const LEAVE_EARLY_SETTLE_WITHIN_MINUTES = 75;/, 'within one hourly sweep of its deadline');
  assert.match(proof, /assert\.equal\(dto\.match\.status, 'active'/, 'open with its stake held right after leaving');
  // The footer workflow's manual proof never runs the leave-early case.
  const footer = read('.github/workflows/global-footer-e2e.yml');
  assert.doesNotMatch(footer, /TRIVIA_PVP_LEAVE_EARLY/);
});
