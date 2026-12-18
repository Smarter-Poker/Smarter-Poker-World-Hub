/**
 * LAW: THE SIGN UP FOR VIP LIVE CHECK RUNS ONLY AS ITS ISOLATED NON-MEMBER,
 * NEVER PAYS, AND NEVER CALLS "COULD NOT TELL" A PASS
 * ═══════════════════════════════════════════════════════════════════════════
 * Dan, 2026-12-17: "BUILD ALL OF THESE", including a live check that keeps
 * running. The Sign Up For VIP row (both hamburger menus) shipped after one
 * hand check of the code: nobody could view it as a non-member, because Dan's
 * own account is VIP (the row hides for members) and no non-member account was
 * safe to sign in as. vip-menu-nightly-live-check.yml now opens both menus
 * every morning as vip-menu@probe.smarter.poker and checks the row's place,
 * words and destination against the server's menuOffer.
 *
 * IF THIS FILE GOES RED, YOUR CHANGE IS THE BUG.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  VIP_MENU_FORBIDDEN_ACCOUNT_IDS, VIP_MENU_QA_EMAIL, VIP_MENU_QA_PURPOSE, assertIsolatedVipMenuPlayerId,
  assertVipMenuQaProfile, assertVipMenuQaUser, mintVipMenuQaSession, setupVipMenuQaPlayer,
} from '../scripts/ci/vip-menu-qa-identity.mjs';
import { TRIVIA_PVP_FORBIDDEN_ACCOUNT_IDS } from '../scripts/ci/trivia-pvp-qa-identity.mjs';
import {
  VIP_MENU_OUTCOMES, VIP_MENU_STATES, copyMismatch, expectedVipRowCopy, expectedVipRowDestination, fnv1a32,
  overallOutcome, vipSignupCopyVariant,
} from '../scripts/qualification/vipMenuLiveExpectations.mjs';
import { PROBE_ALLOWED_ACCOUNTS } from '../src/lib/probeIdentity.js';

const read = (rel) => fs.readFileSync(rel, 'utf8');
const BRAND = '2d1cd6c3-5700-4af9-a271-d4863fdab20d';
const ID = '7a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const fixture = (overrides = {}) => ({ id: ID, email: VIP_MENU_QA_EMAIL,
  app_metadata: { vip_menu_live_check_fixture: true, purpose: VIP_MENU_QA_PURPOSE },
  user_metadata: { poker_alias: 'VipMenuQA' }, ...overrides });
const profile = (overrides = {}) => ({ id: ID, username: 'VipMenuQA', role: null, is_horse: false, is_vip: false, ...overrides });

test('the forbidden accounts are the Trivia fixture list, so the two can never disagree', () => {
  assert.equal(VIP_MENU_FORBIDDEN_ACCOUNT_IDS, TRIVIA_PVP_FORBIDDEN_ACCOUNT_IDS);
  for (const id of VIP_MENU_FORBIDDEN_ACCOUNT_IDS) {
    assert.throws(() => assertIsolatedVipMenuPlayerId(id), /brand, owner or an admin/);
    assert.throws(() => assertVipMenuQaUser(fixture({ id })));
  }
  assert.equal(assertVipMenuQaUser(fixture()), ID);
});

test('only the marked probe fixture passes, and only while it is an ordinary non-member', () => {
  assert.ok(VIP_MENU_QA_EMAIL.endsWith('@probe.smarter.poker'));
  for (const user of [
    fixture({ email: 'daniel@smarter.poker' }),
    fixture({ email: PROBE_ALLOWED_ACCOUNTS[0] }),
    fixture({ email: 'trivia-pvp@probe.smarter.poker' }),
    fixture({ app_metadata: {} }),
    fixture({ app_metadata: { vip_menu_live_check_fixture: 'true', purpose: VIP_MENU_QA_PURPOSE } }),
    fixture({ app_metadata: { vip_menu_live_check_fixture: true, purpose: 'trivia-pvp-qualification' } }),
    fixture({ app_metadata: { vip_menu_live_check_fixture: true, purpose: VIP_MENU_QA_PURPOSE, role: 'god' } }),
    fixture({ user_metadata: { username: 'KingFish' } }),
  ]) assert.throws(() => assertVipMenuQaUser(user), undefined, JSON.stringify(user));
  assert.ok(assertVipMenuQaProfile(profile(), ID));
  for (const bad of [profile({ is_horse: true }), profile({ role: 'admin' }), profile({ username: 'smarterpoker' }), profile({ id: BRAND })]) {
    assert.throws(() => assertVipMenuQaProfile(bad, ID), undefined, JSON.stringify(bad));
  }
  assert.throws(() => assertVipMenuQaProfile(profile({ is_vip: true }), ID), /could-not-tell/, 'a VIP fixture is never used');
});

function fakeAdmin({ users = [], vip = false } = {}) {
  const calls = { created: [], rpc: [], links: [], writes: [] };
  const admin = {
    auth: { admin: {
      listUsers: async () => ({ data: { users } }),
      createUser: async (args) => { calls.created.push(args); const user = { id: ID, email: args.email, app_metadata: args.app_metadata, user_metadata: args.user_metadata }; users.push(user); return { data: { user } }; },
      getUserById: async (id) => ({ data: { user: users.find((u) => u.id === id) } }),
      generateLink: async (args) => { calls.links.push(args); return { data: { properties: { hashed_token: 'h' } } }; },
    } },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profile({ is_vip: vip }) }) }) }),
      insert: (...args) => { calls.writes.push(args); }, update: (...args) => { calls.writes.push(args); }, upsert: (...args) => { calls.writes.push(args); },
    }),
    rpc: async (name, args) => { calls.rpc.push({ name, args }); return { data: null }; },
  };
  return { admin, calls };
}

test('setup creates the marked fixture without a password, never funds it, and refuses an unmarked one', async () => {
  const { admin, calls } = fakeAdmin();
  const result = await setupVipMenuQaPlayer({ admin });
  assert.equal(result.userId, ID);
  assert.equal(calls.created.length, 1);
  assert.ok(!('password' in calls.created[0]), 'the fixture never gets a password');
  assert.equal(calls.created[0].app_metadata.vip_menu_live_check_fixture, true);
  await setupVipMenuQaPlayer({ admin });
  assert.equal(calls.created.length, 1, 'idempotent');
  assert.deepEqual(calls.rpc, [], 'no credit, no RPC of any kind');
  assert.deepEqual(calls.writes, [], 'no table write');
  const unmarked = fakeAdmin({ users: [{ id: ID, email: VIP_MENU_QA_EMAIL, app_metadata: {} }] });
  await assert.rejects(() => setupVipMenuQaPlayer({ admin: unmarked.admin }));
  assert.equal(unmarked.calls.created.length, 0);
  const src = read('scripts/ci/vip-menu-qa-identity.mjs');
  assert.doesNotMatch(src, /add_diamonds|fn_credit|fn_ca_mint|admin\.rpc\(|\.(insert|update|upsert)\(/, 'the identity script never moves money or writes rows');
  // The only RPCs are the player's own age-gate pair, called through the
  // fixture's own session (2026-12-18).
  const rpcs = [...src.matchAll(/\.rpc\('([a-z_]+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual([...new Set(rpcs)], ['fn_my_age_gate_status', 'fn_set_my_birthday']);
  assert.doesNotMatch(src, /password\s*:/);
});

test('the session is minted password-less, only for the marked non-member', async () => {
  const gate = { verified: false, rpc: [] };
  const anon = {
    auth: { verifyOtp: async ({ type, token_hash }) => {
      assert.equal(type, 'magiclink'); assert.equal(token_hash, 'h');
      return { data: { session: { access_token: 'a', refresh_token: 'r', user: fixture() } } };
    } },
    rpc: async (name, args) => {
      gate.rpc.push({ name, args });
      if (name === 'fn_my_age_gate_status') return { data: { ok: true, verified: gate.verified } };
      if (name === 'fn_set_my_birthday') { gate.verified = true; return { data: { ok: true } }; }
      throw new Error(`unexpected rpc ${name}`);
    },
  };
  const ok = fakeAdmin({ users: [fixture()] });
  assert.equal((await mintVipMenuQaSession({ admin: ok.admin, anon })).userId, ID);
  assert.deepEqual(ok.calls.links, [{ type: 'magiclink', email: VIP_MENU_QA_EMAIL }]);
  // The age gate is answered once, through the fixture's own session, with an adult date of birth.
  assert.deepEqual(gate.rpc.map((c) => c.name), ['fn_my_age_gate_status', 'fn_set_my_birthday', 'fn_my_age_gate_status']);
  assert.deepEqual(gate.rpc[1].args, { p_birthday: '1990-01-01' });
  gate.rpc.length = 0;
  await mintVipMenuQaSession({ admin: ok.admin, anon });
  assert.deepEqual(gate.rpc.map((c) => c.name), ['fn_my_age_gate_status'], 'a stated birthday is never stated again');
  await assert.rejects(() => mintVipMenuQaSession({ admin: fakeAdmin().admin, anon }), /fixture-missing/);
  await assert.rejects(() => mintVipMenuQaSession({ admin: fakeAdmin({ users: [fixture()], vip: true }).admin, anon }), /could-not-tell/);
  const wrong = { auth: { verifyOtp: async () => ({ data: { session: { user: fixture({ id: BRAND }) } } }) } };
  await assert.rejects(() => mintVipMenuQaSession({ admin: ok.admin, anon: wrong }));
});

test('the browser step holds no password or service credential and blocks every paying request first', () => {
  const proof = read('scripts/qualification/vipMenuLive.mjs');
  for (const token of ['signInWithPassword', 'TEST_USER_EMAIL', 'TEST_USER_PASSWORD', 'SUPABASE_SERVICE_ROLE_KEY', 'daniel@smarter.poker', BRAND]) {
    assert.ok(!proof.includes(token), `vipMenuLive.mjs must not reference ${token}`);
  }
  assert.ok(proof.indexOf('assertVipMenuQaUser(who.data.user)') < proof.indexOf('chromium.launch()'), 'refuse before any page opens');
  const route = proof.indexOf("context.route('**/api/store/**'");
  assert.ok(route > 0 && route < proof.indexOf('await checkSurface(context'), 'store requests are intercepted before any menu is opened');
  assert.match(proof, /request\.method\(\) !== 'GET' \|\| \/\\\/api\\\/store\\\/\(create-checkout-session\|billing-portal\)\//);
  assert.match(proof, /route\.abort\('blockedbyclient'\)/);
  assert.match(proof, /entry: 'wh_menu'/);
  assert.match(proof, /entry: 'ca_menu'/);
  assert.match(proof, /viewport: \{ width: 375, height: 812 \}/);
  const wf = read('.github/workflows/vip-menu-nightly-live-check.yml');
  const proofStep = wf.slice(wf.indexOf('run: node scripts/ci/vip-menu-qa-identity.mjs mint-session'), wf.indexOf('run: node scripts/qualification/vipMenuLive.mjs'));
  assert.ok(proofStep.includes('VIP_MENU_SESSION_FILE'));
  assert.doesNotMatch(proofStep, /SUPABASE_SERVICE_ROLE_KEY/, 'the proof step never holds the service credential');
  assert.doesNotMatch(wf, /TEST_USER_EMAIL|TEST_USER_PASSWORD/);
});

test('the expected copy and destinations cover every server state, and the wording split matches the contract vectors', () => {
  assert.equal(fnv1a32('vip-signup-copy-v1:00000000-0000-4000-8000-000000000001'), 1862036236);
  assert.equal(vipSignupCopyVariant('00000000-0000-4000-8000-000000000001'), 'a');
  assert.equal(vipSignupCopyVariant('11111111-2222-4333-8444-555555555555'), 'a');
  assert.equal(vipSignupCopyVariant('b'), 'b');
  assert.equal(vipSignupCopyVariant('c'), 'a');
  assert.equal(expectedVipRowCopy({ state: 'member' }), null);
  assert.deepEqual(expectedVipRowCopy({ state: 'intro' }, { userId: 'c' }),
    { label: 'Sign Up For VIP', line: 'Includes 25 Chips And 500 Diamonds', pill: '$1 First Month' });
  assert.deepEqual(expectedVipRowCopy({ state: 'intro' }, { userId: 'b' }),
    { label: 'Sign Up For VIP', line: 'Get 25 Chips And 500 Diamonds With VIP', pill: 'Just $1' });
  assert.equal(expectedVipRowCopy({ state: 'update_card' }).label, 'Update Your Card');
  assert.equal(expectedVipRowCopy({ state: 'unknown' }).pill, null);
  assert.deepEqual(expectedVipRowCopy({ state: 'term_ending', termEndsAt: '2026-12-24T18:00:00Z', afterTermState: 'regular' }),
    { label: 'Keep Your VIP', line: 'Your VIP Ends Dec 24. Keep It Going', pill: '$20/Month' });
  // The expectations are the app's own words, never a hand-kept copy.
  const expectations = fs.readFileSync(new URL('../scripts/qualification/vipMenuLiveExpectations.mjs', import.meta.url), 'utf8');
  assert.match(expectations, /from '\.\.\/\.\.\/src\/lib\/store\/vipMenuOffer\.mjs'/);
  assert.doesNotMatch(expectations, /'Includes 25 Chips And 500 Diamonds'/);
  assert.throws(() => expectedVipRowCopy({ state: 'gold' }));
  for (const state of VIP_MENU_STATES.filter((s) => s !== 'member')) {
    assert.ok(expectedVipRowDestination(state, { entry: 'wh_menu', fromPath: '/hub' }), state);
  }
  // The row never starts a checkout: the $20 renewal terms are read first.
  const intro = expectedVipRowDestination('intro', { entry: 'ca_menu', fromPath: '/hub/club-arena/' });
  assert.equal(intro.checkoutExpected, false);
  assert.ok(intro.matches('https://smarter.poker/hub/vip-membership/monthly?entry=ca_menu'));
  assert.ok(!intro.matches('https://smarter.poker/hub/vip-membership/monthly?entry=wh_menu'));
  // No phone free month (Dan, 2026-12-17): an unverified email is still sold the $1 plan page.
  const verify = expectedVipRowDestination('verify', { entry: 'ca_menu', fromPath: '/hub/club-arena/clubs/x' });
  assert.ok(verify.matches('https://smarter.poker/hub/vip-membership/monthly?entry=ca_menu'));
  assert.ok(!verify.matches('https://smarter.poker/hub/verify-phone?next=%2Fhub'));
  assert.ok(expectedVipRowDestination('update_card', { entry: 'wh_menu' }).matches('https://smarter.poker/hub/vip-membership/manage?entry=wh_menu'));
  assert.equal(copyMismatch('Sign Up For VIP Includes 25 Chips And 500 Diamonds $1 First Month', expectedVipRowCopy({ state: 'intro' }, { userId: 'c' })), null);
  assert.match(copyMismatch('Sign Up For VIP Unlimited Play And Every VIP Perk $1', expectedVipRowCopy({ state: 'unknown' })), /prints a price/);
});

test('one named outcome per run, and "could not tell" is never a pass', () => {
  assert.deepEqual([...VIP_MENU_OUTCOMES].sort(), ['could-not-tell', 'pass', 'row-missing', 'secret-missing', 'sign-in-refused', 'site-down', 'wrong-copy', 'wrong-destination']);
  assert.equal(overallOutcome([]), 'could-not-tell');
  assert.equal(overallOutcome(null), 'could-not-tell');
  assert.equal(overallOutcome([{ outcome: 'pass' }, { outcome: 'pass' }]), 'pass');
  assert.equal(overallOutcome([{ outcome: 'pass' }, { outcome: 'wrong-copy' }]), 'wrong-copy');
  assert.equal(overallOutcome([{ outcome: 'pass' }, { outcome: 'maybe' }]), 'could-not-tell');
  assert.equal(overallOutcome([{ outcome: 'pass' }, {}]), 'could-not-tell');
  const proof = read('scripts/qualification/vipMenuLive.mjs');
  assert.match(proof, /outcome: 'could-not-tell'/, 'the report starts as could-not-tell');
  assert.match(proof, /if \(report\.outcome !== 'pass'\) process\.exitCode = 1;/);
});

test('the nightly run is allowlisted, outside every closed window, and never releases or sets up on a schedule', () => {
  const wf = read('.github/workflows/vip-menu-nightly-live-check.yml');
  const crons = [...wf.matchAll(/- cron: '([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(crons, ['23 14 * * *']);
  const [minute, hour] = crons[0].split(' ').map(Number);
  assert.ok(minute > 3 && minute < 50, 'outside the :50-:03 UTC break');
  for (const offset of [6, 5]) {
    const central = hour - offset + minute / 60;
    assert.ok(central > 6 && central < 23.75, 'outside the 23:45-04:15 freeze and 4-6 AM games-closed window');
    assert.ok(Math.abs(central - 7) > 0.25 && Math.abs(central - 10) > 0.25, 'away from the engine cutovers');
  }
  for (const other of ['academy-nightly-live-check.yml', 'trivia-pvp-nightly-live-check.yml']) {
    const theirs = read(`.github/workflows/${other}`).match(/- cron: '([^']+)'/)[1];
    assert.notEqual(theirs, crons[0], `its own time, not ${other}'s`);
  }
  assert.match(wf, /if: github\.event_name == 'workflow_dispatch' && inputs\.identity_setup/, 'setup is manual only');
  assert.match(wf, /workflow_dispatch:/);
  assert.match(wf, /label vip-menu-nightly/);
  assert.match(wf, /gh issue close/);
  assert.match(wf, /permissions:\n  contents: read\n  issues: write/);
  const releaseCommands = new RegExp([['vercel', 'deploy'], ['deploy', 'hook'], ['gh workflow', 'run'], ['gh pr', 'merge']].map((p) => p.join('[ -]')).join('|'), 'i');
  assert.doesNotMatch(wf, releaseCommands);
  assert.match(read('CLAUDE.md'), /`vip-menu-nightly-live-check\.yml`/, 'on the CLAUDE.md 11.4 schedule allowlist');
  assert.match(read('.github/workflows/build-safety-gate.yml'), /ALLOWLIST="[^"]*\bvip-menu-nightly-live-check\b/, 'on the CHECK 6c allowlist');
});

test('the Club Arena surface is a page that always carries the menu', () => {
  // First live run (2026-12-18): the lobby route showed a brand-new account no
  // global header, so the check could not tell. The Help Center always has it.
  const live = fs.readFileSync(new URL('../scripts/qualification/vipMenuLive.mjs', import.meta.url), 'utf8');
  assert.match(live, /entry: 'ca_menu', url: `\$\{base\}\/hub\/club-arena\/help`/);
  assert.match(live, /no-menu-trigger/);
});

test('the fixture answers the Poker Arena age gate as a player does, never with the service credential', () => {
  // Second live run (2026-12-18): the age gate's alertdialog covered the
  // Poker Arena menu of the brand-new fixture.
  const id = fs.readFileSync(new URL('../scripts/ci/vip-menu-qa-identity.mjs', import.meta.url), 'utf8');
  assert.match(id, /await ensureVipMenuQaAgeStated\(anon\);/);
  assert.match(id, /client\.rpc\('fn_set_my_birthday'/);
  assert.match(id, /client\.rpc\('fn_my_age_gate_status'\)/);
  assert.doesNotMatch(id, /admin\.from\('profiles'\)\.update/);
  assert.doesNotMatch(id, /admin\.rpc\('fn_set_my_birthday'/);
});

test('the fixture always signs in on one fixed device, and the check names whatever covers a menu', () => {
  // Third live run (2026-12-18): Poker Arena's "Is This The Same Device?"
  // alertdialog covered the menu, because every run was a new random device.
  const live = fs.readFileSync(new URL('../scripts/qualification/vipMenuLive.mjs', import.meta.url), 'utf8');
  const id = fs.readFileSync(new URL('../scripts/ci/vip-menu-qa-identity.mjs', import.meta.url), 'utf8');
  assert.match(id, /export const VIP_MENU_QA_DEVICE_ID = '[0-9a-f-]{36}'/);
  assert.match(live, /localStorage\.setItem\('ca_device_id', deviceId\)/);
  assert.match(live, /deviceId: VIP_MENU_QA_DEVICE_ID/);
  assert.match(live, /'This Is A New Device'/);
  assert.match(live, /the menu trigger is covered by/);
});

test('a first-time browser agrees to the Poker Arena welcome notice the way a player does', () => {
  // Fourth live run (2026-12-18): "Welcome To Poker Arena" covered the menu.
  const live = fs.readFileSync(new URL('../scripts/qualification/vipMenuLive.mjs', import.meta.url), 'utf8');
  assert.match(live, /filter\(\{ hasText: 'Welcome To Poker Arena' \}\)/);
  assert.match(live, /'I Understand And Agree To These Terms'/);
  assert.match(live, /'Enter Poker Arena'/);
  // Never by writing the acceptance into storage behind the notice's back.
  assert.doesNotMatch(live, /club_arena_welcome_accepted/);
});

