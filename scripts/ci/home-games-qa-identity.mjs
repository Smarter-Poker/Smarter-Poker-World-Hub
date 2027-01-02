#!/usr/bin/env node
/**
 * THE ISOLATED HOME GAMES QUALIFICATION HOST AND PLAYER
 * ═══════════════════════════════════════════════════════════════════════════
 * Nothing tested production as a real host and a real player: every Home
 * Games proof ran on scratch PostgreSQL or with mocks. The live check
 * (scripts/qualification/homeGamesLive.mjs) now plays one game night on
 * https://smarter.poker as these two fixtures after every Home Games release
 * and once a day. Owner approval: Dan, 2026-12-17 21:08 Chicago ("YES
 * APPROVED", answering "Want me to create the two test accounts for the
 * signed-in check on the live site?").
 *
 * Modelled on the Trivia PvP fixture (scripts/ci/trivia-pvp-qa-identity.mjs):
 *   - addresses under probe.smarter.poker (src/lib/probeIdentity.js), never
 *     the platform service identity, which the alert email destination
 *     refuses (smarter_private.weekly_rakeback_email_destination);
 *   - an app_metadata marker only the service credential can set, so an
 *     ordinary signup with the same address can never pass for a fixture;
 *   - ordinary, non-admin players that are not horses, carrying no owner,
 *     brand or admin name;
 *   - NO PASSWORD: created without one; CI signs in through the service
 *     credential (auth.admin.generateLink magiclink, which sends no email,
 *     then auth.verifyOtp) and hands the live step only the two sessions.
 *
 * WHAT SETUP BUILDS (idempotent, explicit HOME_GAMES_QA_SETUP=1 only):
 *   - both fixtures; email alerts off in their own notification preferences;
 *   - the host's Home Game Terms and the player's age confirmation, through
 *     the same hg_accept_terms the screens use;
 *   - one private group, "Home Games QA Table", owned by the host and created
 *     through the production groups API, never listed in Poker Near Me, its
 *     social page kept private;
 *   - the player as an approved member, by joining with the group code and
 *     the host approving, through the production APIs.
 * It never moves a chip or a diamond.
 *
 * USAGE (from a workflow holding SUPABASE_SERVICE_ROLE_KEY):
 *   HOME_GAMES_QA_SETUP=1 node scripts/ci/home-games-qa-identity.mjs setup
 *   node scripts/ci/home-games-qa-identity.mjs mint-sessions <absolute file>
 *   node scripts/ci/home-games-qa-identity.mjs host-loop-canary
 * host-loop-canary asks the database to play the review request, the demand
 * alert and the host invite for this pair and undo every row, so nothing is
 * kept or sent (public.hg_host_loop_canary).
 * Pinned by __tests__/home-games-live-check-uses-isolated-fixtures.law.test.mjs.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { acceptHomeGameTerms, termsVersion } from '../../src/lib/home-games/terms.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROBE_ALLOWED_ACCOUNTS, isDedicatedProbeAccount } from '../../src/lib/probeIdentity.js';

export const AUTH_ORIGIN = 'https://kuklfnapbkmacvwxktbh.supabase.co';
export const SITE_ORIGIN = 'https://smarter.poker';
// No address, id, alias or group comes from dispatch input. A retry resumes
// the same pair and reports which records were actually created on that run.
export function isWalkthrough(env) {
  if (env.HOME_GAMES_QA_JOURNEY === undefined || env.HOME_GAMES_QA_JOURNEY === '0') return false;
  assert.equal(env.HOME_GAMES_QA_JOURNEY, '1');
  assert.equal(env.GITHUB_ACTIONS, 'true');
  assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch');
  assert.equal(env.GITHUB_REF, 'refs/heads/main');
  return true;
}
const walkthrough = isWalkthrough(process.env);
export const HOME_GAMES_QA_PURPOSE = walkthrough ? 'home-games-journey' : 'home-games-qualification';
export const HOME_GAMES_QA_GROUP_NAME = walkthrough ? 'Home Games QA Walkthrough' : 'Home Games QA Table';
export const HOME_GAMES_QA_FIXTURES = walkthrough ? Object.freeze({
  host: Object.freeze({ email: 'home-games-journey-host@probe.smarter.poker', alias: 'HgJourneyHost', role: 'host' }),
  player: Object.freeze({ email: 'home-games-journey-player@probe.smarter.poker', alias: 'HgJourneyPlayer', role: 'player' }),
}) : Object.freeze({
  host: Object.freeze({ email: 'home-games-host@probe.smarter.poker', alias: 'HomeGamesQAHost', role: 'host' }),
  player: Object.freeze({ email: 'home-games-player@probe.smarter.poker', alias: 'HomeGamesQAPlayer', role: 'player' }),
});

/** Accounts the Home Games check must never sign in as: brand, owner and admin. */
export const HOME_GAMES_QA_FORBIDDEN_ACCOUNT_IDS = Object.freeze([
  '2d1cd6c3-5700-4af9-a271-d4863fdab20d',
  '47965354-0e56-43ef-931c-ddaab82af765',
  '3bb71bfe-f723-427c-aac7-a853ba04a014',
]);
export const HOME_GAMES_QA_FORBIDDEN_NAMES = Object.freeze(['kingfish', 'danimal', 'smarterpokerofficial', 'danielsmarter', 'smarterpoker']);
const ADMIN_ROLES = ['admin', 'god', 'owner', 'super_admin', 'superadmin'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const plainName = (value) => String(value || '').toLowerCase().replace(/[^a-z]/g, '');

function fixture(role) {
  assert.ok(role === 'host' || role === 'player', 'unknown Home Games fixture role');
  return HOME_GAMES_QA_FIXTURES[role];
}

/** Throws unless the Auth user is the marked fixture for `role`. */
export function assertHomeGamesQaUser(user, role) {
  const f = fixture(role);
  const email = String(user?.email || '').trim().toLowerCase();
  assert.equal(email, f.email, `the Home Games check signs in as the ${role} only as its isolated fixture`);
  assert.ok(isDedicatedProbeAccount(email) && !PROBE_ALLOWED_ACCOUNTS.includes(email),
    'a Home Games fixture must be a dedicated probe address, never the service identity');
  assert.equal(user?.app_metadata?.home_games_qualification_fixture, true, 'an unmarked account is never used or changed');
  assert.equal(user.app_metadata.purpose, HOME_GAMES_QA_PURPOSE);
  assert.equal(user.app_metadata.fixture_role, role);
  assert.ok(!ADMIN_ROLES.includes(String(user.app_metadata?.role || '').toLowerCase()), 'a Home Games fixture is never an admin');
  for (const field of [user.user_metadata?.username, user.user_metadata?.poker_alias, user.user_metadata?.full_name]) {
    assert.ok(!HOME_GAMES_QA_FORBIDDEN_NAMES.includes(plainName(field)), 'a Home Games fixture must not carry an owner, brand or admin name');
  }
  assert.match(String(user.id || ''), UUID_RE);
  assert.ok(!HOME_GAMES_QA_FORBIDDEN_ACCOUNT_IDS.includes(user.id), 'refused: the brand, owner or an admin account');
  return user.id;
}

// Incoming requests are deliberately absent from Messenger's normal
// inbox until accepted. Only consent for our exact private fixture pair.
export function pendingWalkthroughRequest(thread, conversationId, playerId) {
  assert.ok(thread && thread.id === conversationId && thread.is_group === false);
  assert.ok(typeof thread.is_request === 'boolean');
  if (!thread.is_request) return false;
  assert.ok(playerId && thread.request_sender_id === playerId);
  return true;
}

/** Throws unless the profile is an ordinary, non-horse, non-admin player. */
export function assertHomeGamesQaProfile(profile, userId) {
  assert.ok(profile, 'the Home Games fixture has no profile');
  assert.equal(profile.id, userId);
  assert.notEqual(profile.is_horse, true, 'a Home Games fixture is never a horse');
  assert.ok(!ADMIN_ROLES.includes(String(profile.role || '').toLowerCase()), 'a Home Games fixture profile is never an admin');
  assert.ok(!HOME_GAMES_QA_FORBIDDEN_NAMES.includes(plainName(profile.username)), 'the fixture profile carries a forbidden name');
  return profile;
}

/** Bounded lookup of a marked fixture by its exact address. Null when absent. */
export async function findHomeGamesQaUser(admin, role, { maxPages = 50, perPage = 1000 } = {}) {
  const { email } = fixture(role);
  for (let page = 1; page <= maxPages; page += 1) {
    const result = await admin.auth.admin.listUsers({ page, perPage });
    if (result.error) throw new Error('Home Games fixture Auth inventory is unavailable');
    const users = result.data?.users;
    assert.ok(Array.isArray(users));
    const matches = users.filter((user) => user.email?.toLowerCase() === email);
    assert.ok(matches.length <= 1, 'Home Games fixture identity is ambiguous');
    if (matches.length) {
      assertHomeGamesQaUser(matches[0], role);
      return matches[0];
    }
    if (users.length < perPage) return null;
  }
  throw new Error('Bounded Auth inventory did not reach its terminal page; fixture absence is unknown');
}

async function readProfile(admin, userId) {
  const { data, error } = await admin.from('profiles').select('id, username, role, is_horse').eq('id', userId).maybeSingle();
  if (error) throw new Error('Home Games fixture profile read failed');
  return assertHomeGamesQaProfile(data, userId);
}

async function ensureFixture(admin, role) {
  const f = fixture(role);
  let user = await findHomeGamesQaUser(admin, role);
  let created = false;
  if (!user) {
    const result = await admin.auth.admin.createUser({
      email: f.email,
      email_confirm: true,
      app_metadata: { home_games_qualification_fixture: true, purpose: HOME_GAMES_QA_PURPOSE, fixture_role: role },
      user_metadata: { poker_alias: f.alias, username: f.alias, full_name: `Home Games QA ${role === 'host' ? 'Host' : 'Player'}` },
    });
    if (result.error) throw new Error(`Home Games ${role} fixture creation was not acknowledged; read back before retrying`);
    user = result.data?.user;
    created = true;
  }
  assertHomeGamesQaUser(user, role);
  const confirmed = await admin.auth.admin.getUserById(user.id);
  if (confirmed.error) throw new Error(`Home Games ${role} fixture readback failed`);
  const userId = assertHomeGamesQaUser(confirmed.data?.user, role);
  assert.equal(userId, user.id);
  await readProfile(admin, userId);
  // Alerts stay in the app: a probe mailbox never receives email.
  const prefs = await admin.from('notification_preferences').upsert({ user_id: userId, email_enabled: false }, { onConflict: 'user_id' });
  if (prefs.error) throw new Error(`Home Games ${role} fixture email preference was not saved: ${prefs.error.message}`);
  return { userId, created };
}

/** Password-less sign-in for one fixture; refuses any other account. */
export async function mintHomeGamesQaSession({ admin, anon, role }) {
  const user = await findHomeGamesQaUser(admin, role);
  if (!user) throw new Error(`fixture-missing: run the Home Games live check once with identity_setup (${role})`);
  const userId = assertHomeGamesQaUser(user, role);
  await readProfile(admin, userId);
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email: fixture(role).email });
  const tokenHash = link.data?.properties?.hashed_token;
  if (link.error || !tokenHash) throw new Error(`Home Games ${role} sign-in token was not issued`);
  const verified = await anon.auth.verifyOtp({ type: 'magiclink', token_hash: tokenHash });
  const session = verified.data?.session;
  if (verified.error || !session) throw new Error(`Home Games ${role} sign-in was refused`);
  assert.equal(assertHomeGamesQaUser(session.user, role), userId, 'the minted session belongs to another account');
  return { session, userId };
}

async function api(session, method, route, body) {
  const res = await fetch(`${SITE_ORIGIN}${route}`, {
    method,
    redirect: 'error',
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { throw new Error(`Home Games API returned non-JSON (${res.status})`); }
  return { status: res.status, json };
}

function userClient(createClient, session) {
  return createClient(AUTH_ORIGIN, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${session.access_token}` } },
  });
}

/** Finds the fixture group by owner and exact name. Null when absent. */
export async function findQaGroup(admin, hostId) {
  const { data, error } = await admin.from('commander_home_groups')
    .select('id, name, owner_id, is_private, is_active, requires_approval, settings, club_code, invite_code')
    .eq('owner_id', hostId).eq('name', HOME_GAMES_QA_GROUP_NAME).eq('is_active', true);
  if (error) throw new Error(`Home Games QA group lookup failed: ${error.message}`);
  assert.ok((data || []).length <= 1, 'the Home Games QA group is ambiguous');
  const group = data?.[0] || null;
  if (group && walkthrough) {
    assert.equal(group.owner_id, hostId);
    assert.equal(group.is_private, true);
    assert.equal(group.requires_approval, true);
    assert.equal(group.settings?.qualification_fixture, true);
  }
  return group;
}

/** Idempotent setup of both fixtures, the private group and the membership. */
export async function setupHomeGamesQa({ admin, anon, createClient }) {
  const host = await ensureFixture(admin, 'host');
  const player = await ensureFixture(admin, 'player');
  const hostSession = (await mintHomeGamesQaSession({ admin, anon, role: 'host' })).session;
  const playerSession = (await mintHomeGamesQaSession({ admin, anon, role: 'player' })).session;
  assert.equal(hostSession.user.id, host.userId);
  assert.equal(playerSession.user.id, player.userId);
  assert.notEqual(host.userId, player.userId);
  const hostDb = userClient(createClient, hostSession);
  const playerDb = userClient(createClient, playerSession);
  for (const [db, kind] of [[hostDb, 'host'], [playerDb, 'player_age']]) {
    const acceptance = await acceptHomeGameTerms(db, kind);
    if (walkthrough) {
      assert.equal(acceptance.kind, kind);
      assert.equal(acceptance.version, termsVersion(kind));
      assert.ok(Number.isFinite(Date.parse(acceptance.acceptedAt)), 'missing terms acceptance timestamp');
    }
  }
  let group = await findQaGroup(admin, host.userId);
  const groupCreated = !group;
  if (!group) {
    const made = await api(hostSession, 'POST', '/api/commander/home-games/groups', {
      name: HOME_GAMES_QA_GROUP_NAME,
      description: 'Automated Home Games release check. Private and unlisted.',
      is_private: true,
      requires_approval: true,
      city: 'Chicago',
      state: 'IL',
      default_game_type: 'nlhe',
      default_stakes: '1/2',
      max_players: 10,
      profile_photo_url: `${SITE_ORIGIN}/images/smarter-poker-logo.png`,
      settings: { qualification_fixture: true },
    });
    if (made.status !== 201) throw new Error(`group creation returned ${made.status}`);
    group = await findQaGroup(admin, host.userId);
    assert.ok(group, 'the created group did not read back');
    if (walkthrough) assert.equal(made.json?.group?.id, group.id);
  }
  assert.equal(group.is_private, true, 'the QA group must stay private');
  // Never discoverable: its auto-created social page stays private.
  const page = await admin.from('social_pages').select('id, is_public, owner_id')
    .eq('linked_entity_type', 'home_group').eq('linked_entity_id', String(group.id)).maybeSingle();
  if (page.error) throw new Error(`QA social page lookup failed: ${page.error.message}`);
  if (walkthrough) {
    assert.equal(page.data?.owner_id, host.userId, 'expected a linked social page owned by the fixture');
    assert.equal(page.data.is_public, false, 'walkthrough social page must be private at creation');
  }
  if (page.data && page.data.is_public !== false) {
    const hidden = await admin.from('social_pages').update({ is_public: false }).eq('id', page.data.id);
    if (hidden.error) throw new Error(`QA social page could not be made private: ${hidden.error.message}`);
  }
  // Membership through the production join and approval routes.
  const member = async () => {
    const { data, error } = await admin.from('commander_home_members').select('id, status, role')
      .eq('group_id', group.id).eq('user_id', player.userId).maybeSingle();
    if (error) throw new Error('QA membership read failed');
    if (walkthrough && data) assert.equal(data.role, 'member', 'the player must not be staff');
    return data;
  };
  let m = await member();
  const joinedNow = !m;
  if (!m) {
    const code = group.club_code || group.invite_code;
    assert.ok(code, 'the QA group has no join code');
    const joined = await api(playerSession, 'POST', `/api/commander/home-games/join/${encodeURIComponent(code)}`, {});
    if (joined.status >= 300) throw new Error(`join returned ${joined.status}`);
    m = await member();
    if (walkthrough) {
      assert.equal(joined.json?.group?.id, group.id);
      assert.equal(joined.json?.status, m?.status, 'join result differs from stored membership');
    }
  }
  assert.ok(m, 'the player membership did not read back');
  const initialMembership = m.status;
  if (m.status !== 'approved') {
    assert.equal(m.status, 'pending', 'only pending requests may be approved');
    assert.ok(m.id);
    const approved = await api(hostSession, 'PUT', `/api/commander/home-games/groups/${group.id}/members`, { member_id: m.id, action: 'approve' });
    if (approved.status >= 300) throw new Error(`approval returned ${approved.status}`);
    m = await member();
  }
  assert.equal(m?.status, 'approved', 'the player is not an approved member');
  return {
    hostId: host.userId, playerId: player.userId, groupId: group.id,
    created: { host: host.created, player: player.created, group: groupCreated, membership: joinedNow },
    ...(walkthrough && {
      walkthrough: true, termsAccepted: true, privateGroup: true, privateSocialPage: true,
      initialMembership, approved: true,
    }),
  };
}

/**
 * The owner's test clubs stay out of sight. One was hidden as a room on 2026-12-31 while
 * its home game, a second record, stayed public and was offered as a Chicago cash game.
 */
export async function findPublicTestClubs(admin) {
  const { data: rooms, error } = await admin.from('poker_venues').select('home_group_id').eq('source', 'commander_owner_test').not('home_group_id', 'is', null).limit(100);
  if (error) throw new Error(`the test clubs could not be read: ${error.message}`);
  if (!rooms.length) return [];
  // in-list: bounded to the 100 rooms read above
  const { data: groups, error: unread } = await admin.from('commander_home_groups').select('name').in('id', rooms.map((room) => room.home_group_id)).eq('is_private', false).eq('is_active', true);
  if (unread) throw new Error(`the test clubs could not be read: ${unread.message}`);
  return groups.map((group) => group.name);
}

const DAY = 86400000;
/**
 * Why the public poker nights players browse are in trouble, or null. Every listing ends on
 * its own date unless a daily job confirms it, so a job that quietly stops empties the
 * directory a month later with no error anywhere (found 2027-01-01).
 */
export async function findPublicGameTrouble(admin, now = Date.now()) {
  const count = async (rule) => {
    const { count: n, error } = await rule(admin.from('pnm_game_imports').select('id', { count: 'exact', head: true }).eq('status', 'published'));
    if (error || !Number.isInteger(n)) throw new Error(`the public poker nights could not be counted: ${error?.message || 'no answer'}`);
    return n;
  };
  const at = (days) => new Date(now + days * DAY).toISOString();
  const [listed, lost, ending, confirmed] = await Promise.all([
    count((q) => q.gt('expires_at', at(0))),
    count((q) => q.lte('expires_at', at(0)).gt('expires_at', at(-14))),
    count((q) => q.gt('expires_at', at(0)).lte('expires_at', at(7))),
    count((q) => q.gt('last_seen_at', at(-4))),
  ]);
  if (listed < 100) return `only ${listed} public poker nights are listed`;
  if (lost > listed / 4) return `${lost} public poker nights left the directory in 14 days and ${listed} are left`;
  if (ending > listed / 3) return `${ending} of ${listed} public poker nights end within 7 days unless they are confirmed`;
  if (!confirmed) return 'no public poker night was confirmed in 4 days: the daily schedule check is not working';
  // One league of twenty that stops answering moves none of the totals above, and its games end a month later.
  const { data: silent, error } = await admin.from('pnm_league_reads').select('organizer,failing_since').lt('failing_since', at(-3)).order('failing_since').limit(50);
  if (error) throw new Error(`the league readings could not be read: ${error.message}`);
  if (silent.length) return `the schedule page of ${silent.map((row) => `${row.organizer} (since ${row.failing_since.slice(0, 10)})`).join(', ')} has not been readable for 3 days`;
  return null;
}

/** Opens what a player opens: the public list, one bar's page and its calendar file. Read only, signed out. */
export async function findPublicPageTrouble(read = fetch, site = 'https://smarter.poker') {
  const open = async (path) => {
    const answer = await read(site + path, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'SmarterPoker-LiveCheck/1.0' } });
    return { ok: answer.ok, status: answer.status, text: await answer.text() };
  };
  const list = await open('/api/public/home-games/imported?bars=1&limit=20');
  if (!list.ok) return `the public poker nights answer ${list.status} to a signed out player`;
  const bar = JSON.parse(list.text).listings.find((row) => row.starts && row.contact?.kind !== 'home_group');
  if (!bar) return 'no public poker night near the top of the list has a next date';
  const file = await open('/api/public/home-games/imported?calendar=' + bar.id);
  if (!file.ok || !/^BEGIN:VCALENDAR\r\n[\s\S]*\r\nDTSTART;TZID=[\s\S]*END:VCALENDAR\r\n$/.test(file.text)) return `the calendar file of ${bar.title} is broken (${file.status})`;
  const page = await open('/hub/home-games/imported/' + bar.id);
  const word = /[A-Za-z0-9]+/.exec(bar.title)[0];
  if (!page.ok || !new RegExp('<title[^>]*>[^<]*' + word).test(page.text)) return `a shared link to ${bar.title} does not show its name (${page.status})`;
  return null;
}

/** Plays the notices the database sends on a schedule, for this pair only. Every row is undone. */
export async function runHostLoopCanary(admin) {
  const ids = {};
  for (const role of ['host', 'player']) {
    const user = await findHomeGamesQaUser(admin, role);
    if (!user) throw new Error(`fixture-missing: run the Home Games live check once with identity_setup (${role})`);
    ids[role] = assertHomeGamesQaUser(user, role);
  }
  const group = await findQaGroup(admin, ids.host);
  if (!group) throw new Error('fixture-missing: the QA group is absent; run with identity_setup');
  const { data, error } = await admin.rpc('hg_host_loop_canary', { p_host: ids.host, p_player: ids.player, p_group: group.id });
  if (error) throw new Error(`the host loop check was refused: ${error.message}`);
  const steps = { review: 'the review request', demand: 'the local demand alert', invite: 'the host invite' };
  return data?.ok === true ? { ok: true } : { ok: false, failure: `${steps[data?.step] || data?.step || 'the host loop check'}: ${data?.error || 'no answer'}` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  const command = process.argv[2];
  try {
    assert.ok(['setup', 'mint-sessions', 'host-loop-canary'].includes(command), 'usage: setup | mint-sessions <absolute file> | host-loop-canary');
    for (const key of ['SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY']) assert.ok(env[key]?.trim(), `${key} is required`);
    const { createClient } = await import('@supabase/supabase-js');
    const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
    const admin = createClient(AUTH_ORIGIN, env.SUPABASE_SERVICE_ROLE_KEY, options);
    const anon = createClient(AUTH_ORIGIN, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, options);
    if (command === 'setup') {
      assert.equal(env.HOME_GAMES_QA_SETUP, '1', 'Explicit fixture setup required (HOME_GAMES_QA_SETUP=1)');
      const receipt = { status: 'ready', ...(await setupHomeGamesQa({ admin, anon, createClient })) };
      if (walkthrough) {
        const dir = path.join(env.RUNNER_TEMP, 'home-games-live');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'setup.json'), JSON.stringify(receipt), { mode: 0o600 });
      }
      console.log(JSON.stringify(receipt));
    } else if (command === 'host-loop-canary') {
      const check = async () => {
        const shown = await findPublicTestClubs(admin);
        const trouble = await findPublicGameTrouble(admin) || await findPublicPageTrouble();
        if (trouble) return { ok: false, failure: trouble };
        return shown.length ? { ok: false, failure: `a test club is public: ${shown.join(', ')}` } : runHostLoopCanary(admin);
      };
      const report = await check().catch((error) => ({ ok: false, failure: error.message }));
      // The alert step reads this file; the passing game night is kept as it is.
      if (!report.ok && env.HOME_GAMES_LIVE_REPORT) fs.writeFileSync(env.HOME_GAMES_LIVE_REPORT, JSON.stringify(report, null, 2));
      assert.ok(report.ok, report.failure);
      console.log(JSON.stringify(report));
    } else {
      const out = process.argv[3];
      assert.ok(out && path.isAbsolute(out), 'mint-sessions needs an absolute output file');
      const host = await mintHomeGamesQaSession({ admin, anon, role: 'host' });
      const player = await mintHomeGamesQaSession({ admin, anon, role: 'player' });
      const group = await findQaGroup(admin, host.userId);
      if (!group) throw new Error('fixture-missing: the QA group is absent; run with identity_setup');
      if (env.GITHUB_ACTIONS === 'true') {
        for (const s of [host.session, player.session]) {
          console.log(`::add-mask::${s.access_token}`);
          console.log(`::add-mask::${s.refresh_token}`);
        }
      }
      fs.writeFileSync(out, JSON.stringify({ host: host.session, player: player.session, groupId: group.id }), { mode: 0o600 });
      console.log(JSON.stringify({ status: 'sessions-ready', hostId: host.userId, playerId: player.userId, groupId: group.id }));
    }
  } catch (error) {
    console.error('HOME_GAMES_QA_IDENTITY_FAILED:', error.message);
    process.exitCode = 1;
  }
}
