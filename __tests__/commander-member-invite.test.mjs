/**
 * Club Commander Member Invite -> Signup / Auto-Connect -> Profile Picture Flow
 *
 * Tests:
 *   1. Client helper (storage persistence, token validation, strict open-redirect guard,
 *      non-throwing claim helper clearing on terminal statuses only).
 *   2. GET /api/commander-invite/resolve (SHA-256 hash lookup, Cache-Control: no-store,
 *      valid/claimed/expired/not_found states, zero PII leakage, email omitted when
 *      not valid, 503 when service role key is missing).
 *   3. POST /api/commander-invite/claim (Bearer JWT verification, 401/404/409/410,
 *      idempotent re-claim by same user, commander_members.user_id linking honoring
 *      venue uniqueness, auto-follow across commander_venue_followers + page_followers
 *      + social_page_followers, null-only profiles birth_year/birthday backfill).
 *   4. Auth & landing wiring pins (signup.js, callback.js, verify-phone.js,
 *      pages/club-invite/[token].js).
 *
 * Run: node --experimental-vm-modules --test __tests__/commander-member-invite.test.mjs
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { fakeDb, fakeRes, loadRoute, ROOT } from './helpers/route-harness.mjs';
import * as paidAcademyEntry from '../src/lib/academy/paidAcademyEntry.mjs';
import * as adminMfaProof from '../src/lib/adminMfaProof.js';
import * as decoyCredentials from '../src/lib/security/decoyCredentials.mjs';
import * as triviaContentPolicy from '../src/lib/trivia/contentOperationPolicy.mjs';
import {
  COMMANDER_MEMBER_INVITE_STORAGE_KEY,
  claimPendingCommanderInvite,
  clearPendingCommanderInvite,
  getPendingCommanderInvite,
  isCommanderInviteToken,
  readPendingCommanderInvite,
  safeCommanderClubPath,
  safePostAuthInvitePath,
  savePendingCommanderInvite,
} from '../src/lib/commanderMemberInvite.js';

const VALID_TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-ab';
const VALID_HASH = crypto.createHash('sha256').update(VALID_TOKEN, 'utf8').digest('hex');

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    has: (k) => map.has(k),
  };
}

// ── 1. Client Helper & Open-Redirect Guard ───────────────────────────────────

test('token validation and dual-storage persistence round-trip cleanly', () => {
  assert.equal(isCommanderInviteToken(VALID_TOKEN), true);
  for (const bad of ['', null, undefined, 'short', 'a'.repeat(129), 'bad token with spaces 1234567890', 'bad!char$12345678901234567890']) {
    assert.equal(isCommanderInviteToken(bad), false, `must reject ${JSON.stringify(bad)}`);
  }

  const ls = memoryStorage();
  const ss = memoryStorage();
  assert.equal(savePendingCommanderInvite(VALID_TOKEN, { localStorage: ls, sessionStorage: ss }), VALID_TOKEN);
  assert.equal(ls.getItem(COMMANDER_MEMBER_INVITE_STORAGE_KEY), VALID_TOKEN);
  assert.equal(ss.getItem(COMMANDER_MEMBER_INVITE_STORAGE_KEY), VALID_TOKEN);
  assert.equal(readPendingCommanderInvite({ localStorage: ls, sessionStorage: ss }), VALID_TOKEN);

  // Falls back to localStorage when sessionStorage is empty (e.g. email confirmation in new tab)
  ss.removeItem(COMMANDER_MEMBER_INVITE_STORAGE_KEY);
  assert.equal(readPendingCommanderInvite({ localStorage: ls, sessionStorage: ss }), VALID_TOKEN);

  clearPendingCommanderInvite({ localStorage: ls, sessionStorage: ss });
  assert.equal(readPendingCommanderInvite({ localStorage: ls, sessionStorage: ss }), null);
});

test('safePostAuthInvitePath allows only /club-invite/, /hub/profile-edit, and /hub/club-arena/ and blocks open redirects', () => {
  const allowed = [
    `/club-invite/${VALID_TOKEN}`,
    '/hub/profile-edit',
    '/hub/profile-edit?welcome=club',
    '/hub/profile-edit?tab=avatar',
    '/hub/profile-edit#photo',
    '/hub/club-arena/invite/kings?ref=1&i=ABC2345',
  ];
  for (const ok of allowed) {
    assert.equal(safePostAuthInvitePath(ok), ok, `must allow ${ok}`);
  }

  const blocked = [
    '',
    null,
    undefined,
    '/',
    '/hub',
    '/hub/settings',
    '/hub/profile-edit-evil',
    '/club-invite/../../hub/settings',
    '/club-invite/%2e%2e/evil',
    '/hub/club-arena/../other',
    '//evil.com/club-invite/abc',
    '/\\evil.com',
    '/\t/evil.com',
    'https://evil.com/club-invite/abc',
    'javascript:alert(1)',
    '/%2f/evil.com',
  ];
  for (const bad of blocked) {
    assert.equal(safePostAuthInvitePath(bad), null, `must block ${JSON.stringify(bad)}`);
  }
});

test('claimPendingCommanderInvite sends Bearer token, clears on terminal statuses, and preserves on retryable failures', async () => {
  const ls = memoryStorage({ [COMMANDER_MEMBER_INVITE_STORAGE_KEY]: VALID_TOKEN });
  const ss = memoryStorage({ [COMMANDER_MEMBER_INVITE_STORAGE_KEY]: VALID_TOKEN });
  const calls = [];

  // Retryable 503 preserves storage
  const r503 = await claimPendingCommanderInvite('jwt-abc', {
    localStorage: ls,
    sessionStorage: ss,
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return { ok: false, status: 503, json: async () => ({ ok: false }) };
    },
  });
  assert.equal(r503.ok, false);
  assert.equal(r503.httpStatus, 503);
  assert.equal(ls.has(COMMANDER_MEMBER_INVITE_STORAGE_KEY), true);
  assert.equal(calls[0].url, '/api/commander-invite/claim');
  assert.equal(calls[0].init.credentials, 'include');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer jwt-abc');
  assert.equal(calls[0].init.keepalive, true);
  assert.deepEqual(JSON.parse(calls[0].init.body), { token: VALID_TOKEN });

  // 403 with requiresMfa: true is NOT terminal: must preserve both storages for post-MFA retry
  const lsMfa = memoryStorage({ [COMMANDER_MEMBER_INVITE_STORAGE_KEY]: VALID_TOKEN });
  const ssMfa = memoryStorage({ [COMMANDER_MEMBER_INVITE_STORAGE_KEY]: VALID_TOKEN });
  const rMfa = await claimPendingCommanderInvite('jwt-abc', {
    localStorage: lsMfa,
    sessionStorage: ssMfa,
    fetchImpl: async () => ({
      ok: false,
      status: 403,
      json: async () => ({ ok: false, requiresMfa: true, error: 'Multi-factor authentication verification required' }),
    }),
  });
  assert.equal(rMfa.ok, false);
  assert.equal(rMfa.httpStatus, 403);
  assert.equal(rMfa.requiresMfa, true);
  assert.equal(lsMfa.has(COMMANDER_MEMBER_INVITE_STORAGE_KEY), true, '403 requiresMfa must preserve localStorage');
  assert.equal(ssMfa.has(COMMANDER_MEMBER_INVITE_STORAGE_KEY), true, '403 requiresMfa must preserve sessionStorage');
  assert.equal(getPendingCommanderInvite({ localStorage: lsMfa, sessionStorage: ssMfa }), VALID_TOKEN);

  // safeCommanderClubPath allows club/home-game/venue paths and rejects open redirects
  assert.equal(safeCommanderClubPath('/hub/home-games/friday-game'), '/hub/home-games/friday-game');
  assert.equal(safeCommanderClubPath('/hub/social-pages/lodge-club'), '/hub/social-pages/lodge-club');
  assert.equal(safeCommanderClubPath('/hub/social-pages?tab=following'), '/hub/social-pages?tab=following');
  assert.equal(safeCommanderClubPath('/hub/venues/99'), '/hub/venues/99');
  for (const badClub of ['//evil.com/hub/social-pages/x', '/hub/home-games/../../settings', 'https://evil.com', '/hub/settings']) {
    assert.equal(safeCommanderClubPath(badClub), null, `must block ${badClub}`);
  }

  // Network throw never throws and preserves storage
  const rNet = await claimPendingCommanderInvite('jwt-abc', {
    localStorage: ls,
    sessionStorage: ss,
    fetchImpl: async () => { throw new Error('offline'); },
  });
  assert.equal(rNet, null);
  assert.equal(ls.has(COMMANDER_MEMBER_INVITE_STORAGE_KEY), true);

  // Success clears both storages and returns body
  const r200 = await claimPendingCommanderInvite('jwt-abc', {
    localStorage: ls,
    sessionStorage: ss,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, venue_id: 42, club_name: 'River Club', profile_edit_url: '/hub/profile-edit' }),
    }),
  });
  assert.equal(r200.ok, true);
  assert.equal(r200.venue_id, 42);
  assert.equal(ls.has(COMMANDER_MEMBER_INVITE_STORAGE_KEY), false);
  assert.equal(ss.has(COMMANDER_MEMBER_INVITE_STORAGE_KEY), false);

  // Terminal 403 / 404 / 409 / 410 all clear storage (including banned/suspended 403)
  for (const status of [403, 404, 409, 410]) {
    const ls2 = memoryStorage({ [COMMANDER_MEMBER_INVITE_STORAGE_KEY]: VALID_TOKEN });
    const ss2 = memoryStorage({ [COMMANDER_MEMBER_INVITE_STORAGE_KEY]: VALID_TOKEN });
    const res = await claimPendingCommanderInvite('jwt-abc', {
      localStorage: ls2,
      sessionStorage: ss2,
      fetchImpl: async () => ({ ok: false, status, json: async () => ({ ok: false }) }),
    });
    assert.equal(res.httpStatus, status);
    assert.equal(ls2.has(COMMANDER_MEMBER_INVITE_STORAGE_KEY), false, `status ${status} must clear localStorage`);
    assert.equal(ss2.has(COMMANDER_MEMBER_INVITE_STORAGE_KEY), false, `status ${status} must clear sessionStorage`);
  }
});

// ── 2. GET /api/commander-invite/resolve ─────────────────────────────────────

async function loadResolveRoute(db, { serviceKeyMissing = false } = {}) {
  const apiImports = {
    'node:crypto': { default: crypto, ...crypto },
    supabaseServerClient: { createClient: () => db },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
    apiErrorHandler: { reportApiError: () => {} },
  };
  if (serviceKeyMissing) {
    const err = new Error('missing key');
    err.code = 'SERVICE_ROLE_KEY_MISSING';
    apiImports.serviceRoleKey = {
      requireServiceRoleKey: () => { throw err; },
      sendServiceKeyMissing: (res, e) => {
        if (e?.code !== 'SERVICE_ROLE_KEY_MISSING') return false;
        res.status(503).json({ success: false, code: 'SERVICE_ROLE_KEY_MISSING' });
        return true;
      },
    };
  }
  return loadRoute('pages/api/commander-invite/resolve.js', { imports: apiImports });
}

test('resolve API returns valid preview with Cache-Control: no-store and omits sensitive member PII', async () => {
  const futureIso = new Date(Date.now() + 86_400_000).toISOString();
  const db = fakeDb({
    commander_member_invites: [{
      id: 'inv-1',
      venue_id: 77,
      member_id: 'mem-1',
      email: 'Jordan.Player@Example.COM',
      token_hash: VALID_HASH,
      expires_at: futureIso,
      claimed_at: null,
      claimed_by_user_id: null,
    }],
    poker_venues: [{ id: 77, name: 'Austin Card House', city: 'Austin', state: 'TX' }],
    commander_members: [{
      id: 'mem-1',
      venue_id: 77,
      first_name: 'Jordan',
      email: 'jordan.player@example.com',
      user_id: null,
      id_number: 'DL-999999',
      date_of_birth: '1988-05-14',
      address: '123 Secret St',
      phone: '+15551234567',
    }],
  });

  const route = await loadResolveRoute(db);

  // Valid token
  const res = fakeRes();
  await route.default({ method: 'GET', query: { token: VALID_TOKEN }, headers: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.deepEqual(res.body, {
    ok: true,
    status: 'valid',
    club: { id: 77, name: 'Austin Card House', city: 'Austin', state: 'TX' },
    member: { firstName: 'Jordan', emailHint: 'j***@example.com', email: 'jordan.player@example.com' },
    alreadyLinked: false,
  });
  // Verify PII is never leaked
  const serialized = JSON.stringify(res.body);
  for (const secret of ['DL-999999', '1988-05-14', '123 Secret St', '+15551234567']) {
    assert.equal(serialized.includes(secret), false, `response must never leak ${secret}`);
  }

  // Bad format or unknown token -> 404
  const badRes = fakeRes();
  await route.default({ method: 'GET', query: { token: 'too-short' }, headers: {} }, badRes);
  assert.equal(badRes.statusCode, 404);
  assert.deepEqual(badRes.body, { ok: false, status: 'not_found' });

  // Non-GET -> 405
  const postRes = fakeRes();
  await route.default({ method: 'POST', query: { token: VALID_TOKEN }, headers: {} }, postRes);
  assert.equal(postRes.statusCode, 405);
});

test('resolve API masks and omits full email when invite is expired or claimed', async () => {
  const expiredToken = 'ExPiReD_ToKeN_12345678901234567890123456';
  const expiredHash = crypto.createHash('sha256').update(expiredToken, 'utf8').digest('hex');
  const claimedToken = 'ClAiMeD_ToKeN_12345678901234567890123456';
  const claimedHash = crypto.createHash('sha256').update(claimedToken, 'utf8').digest('hex');

  const db = fakeDb({
    commander_member_invites: [
      {
        id: 'inv-exp',
        venue_id: 77,
        member_id: 'mem-1',
        email: 'expired@example.com',
        token_hash: expiredHash,
        expires_at: new Date(Date.now() - 60_000).toISOString(),
        claimed_at: null,
        claimed_by_user_id: null,
      },
      {
        id: 'inv-clm',
        venue_id: 77,
        member_id: 'mem-2',
        email: 'claimed@example.com',
        token_hash: claimedHash,
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        claimed_at: new Date().toISOString(),
        claimed_by_user_id: 'user-1',
      },
    ],
    poker_venues: [{ id: 77, name: 'Austin Card House', city: 'Austin', state: 'TX' }],
    commander_members: [
      { id: 'mem-1', first_name: 'Alex', email: 'expired@example.com', user_id: null },
      { id: 'mem-2', first_name: 'Sam', email: 'claimed@example.com', user_id: 'user-1' },
    ],
  });

  const route = await loadResolveRoute(db);

  const expRes = fakeRes();
  await route.default({ method: 'GET', query: { token: expiredToken }, headers: {} }, expRes);
  assert.equal(expRes.statusCode, 200);
  assert.equal(expRes.body.status, 'expired');
  assert.equal('email' in expRes.body.member, false, 'expired invite must not leak full email');
  assert.equal(expRes.body.member.emailHint, 'e***@example.com');

  const clmRes = fakeRes();
  await route.default({ method: 'GET', query: { token: claimedToken }, headers: {} }, clmRes);
  assert.equal(clmRes.statusCode, 200);
  assert.equal(clmRes.body.status, 'claimed');
  assert.equal(clmRes.body.alreadyLinked, true);
  assert.equal('email' in clmRes.body.member, false, 'claimed invite must not leak full email');
  assert.equal(clmRes.body.member.emailHint, 'c***@example.com');
});

test('resolve API returns 503 SERVICE_ROLE_KEY_MISSING when server key is absent', async () => {
  const route = await loadResolveRoute(fakeDb(), { serviceKeyMissing: true });
  const res = fakeRes();
  await route.default({ method: 'GET', query: { token: VALID_TOKEN }, headers: {} }, res);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.code, 'SERVICE_ROLE_KEY_MISSING');
});

// ── 3. POST /api/commander-invite/claim ──────────────────────────────────────

async function loadClaimRoute(db, authUserByToken = {}, { requireMfaIfEnrolled } = {}) {
  const client = {
    ...db,
    auth: {
      getUser: async (jwt) => {
        const user = authUserByToken[jwt] || null;
        return user
          ? { data: { user }, error: null }
          : { data: { user: null }, error: { message: 'Invalid token' } };
      },
    },
  };
  return loadRoute('pages/api/commander-invite/claim.js', {
    imports: {
      'node:crypto': { default: crypto, ...crypto },
      supabaseServerClient: { createClient: () => client },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError: () => {} },
      mfaGate: {
        requireMfaIfEnrolled: requireMfaIfEnrolled || (async () => ({ ok: true, mfaUsed: false, trustedDevice: false })),
      },
    },
  });
}

test('claim API enforces auth, claims atomically, links member, follows all 3 tables, backfills null DOB, and is idempotent for same user', async () => {
  const futureIso = new Date(Date.now() + 86_400_000).toISOString();
  const db = fakeDb({
    commander_member_invites: [{
      id: 'inv-1',
      venue_id: 99,
      member_id: 'mem-1',
      email: 'player@example.com',
      token_hash: VALID_HASH,
      expires_at: futureIso,
      claimed_at: null,
      claimed_by_user_id: null,
    }],
    commander_members: [{
      id: 'mem-1',
      venue_id: 99,
      user_id: null,
      date_of_birth: '1991-07-22',
      first_name: 'Taylor',
      last_name: 'River',
    }],
    poker_venues: [{ id: 99, name: 'Lodge Poker Club' }],
    social_pages: [{ id: 'sp-99', slug: 'lodge-poker-club', linked_venue_id: '99', linked_entity_type: null, linked_entity_id: null }],
    commander_venue_followers: [],
    page_followers: [],
    poker_near_me_favorites: [],
    social_page_followers: [],
    profiles: [{ id: 'user-A', birth_year: null, birthday: null }],
  });

  const route = await loadClaimRoute(db, {
    'token-A': { id: 'user-A', email: 'player@example.com' },
    'token-B': { id: 'user-B', email: 'other@example.com' },
  });

  // Unauthenticated -> 401
  const r401 = fakeRes();
  await route.default({ method: 'POST', headers: {}, body: { token: VALID_TOKEN } }, r401);
  assert.equal(r401.statusCode, 401);

  // First claim by user-A -> 200
  const r200 = fakeRes();
  await route.default({
    method: 'POST',
    headers: { authorization: 'Bearer token-A' },
    body: { token: VALID_TOKEN },
  }, r200);
  assert.equal(r200.statusCode, 200);
  assert.equal(r200.headers['cache-control'], 'no-store');
  assert.deepEqual(r200.body, {
    ok: true,
    venue_id: 99,
    club_name: 'Lodge Poker Club',
    club_page_slug: 'lodge-poker-club',
    club_url: '/hub/social-pages/lodge-poker-club',
    profile_edit_url: '/hub/profile-edit?welcome=club',
    clubs_url: '/hub/social-pages?tab=following',
  });

  // Verify DB mutations
  assert.equal(db.tables.commander_member_invites[0].claimed_by_user_id, 'user-A');
  assert.ok(db.tables.commander_member_invites[0].claimed_at);
  assert.equal(db.tables.commander_members[0].user_id, 'user-A');
  assert.equal(db.tables.commander_venue_followers.length, 1);
  assert.deepEqual(db.tables.commander_venue_followers[0], { venue_id: 99, user_id: 'user-A' });
  assert.equal(db.tables.page_followers.length, 1);
  assert.deepEqual(db.tables.page_followers[0], { user_id: 'user-A', page_type: 'venue', page_id: '99' });
  assert.equal(db.tables.poker_near_me_favorites.length, 1);
  assert.deepEqual(db.tables.poker_near_me_favorites[0], {
    user_id: 'user-A',
    venue_id: '99',
    venue_name: 'Lodge Poker Club',
    venue_type: 'poker_club',
  });
  assert.equal(db.tables.social_page_followers.length, 1);
  assert.deepEqual(db.tables.social_page_followers[0], { page_id: 'sp-99', user_id: 'user-A', role: 'follower', status: 'approved' });
  assert.equal(db.tables.profiles[0].birth_year, 1991);
  assert.equal(db.tables.profiles[0].birthday, '1991-07-22');

  // Re-claim by SAME user -> idempotent 200
  const rIdem = fakeRes();
  await route.default({
    method: 'POST',
    headers: { authorization: 'Bearer token-A' },
    body: { token: VALID_TOKEN },
  }, rIdem);
  assert.equal(rIdem.statusCode, 200);
  assert.equal(rIdem.body.ok, true);

  // Claim by DIFFERENT user -> 409
  const r409 = fakeRes();
  await route.default({
    method: 'POST',
    headers: { authorization: 'Bearer token-B' },
    body: { token: VALID_TOKEN },
  }, r409);
  assert.equal(r409.statusCode, 409);
  assert.equal(r409.body.status, 'claimed');
});

test('claim API rejects expired unclaimed invites (410), rejects venue user_id collision (409) without burning invite, preserves existing birth_year, and supports linked_entity social page lookup', async () => {
  const expiredToken = 'ExPiReD_ClAiM_ToKeN_12345678901234567890';
  const expiredHash = crypto.createHash('sha256').update(expiredToken, 'utf8').digest('hex');
  const collisionToken = 'collision_token_fixture_1234567890123456';
  const collisionHash = crypto.createHash('sha256').update(collisionToken, 'utf8').digest('hex');
  const activeToken = 'AcTiVe_ClAiM_ToKeN_123456789012345678901';
  const activeHash = crypto.createHash('sha256').update(activeToken, 'utf8').digest('hex');

  const db = fakeDb({
    commander_member_invites: [
      {
        id: 'inv-exp',
        venue_id: 50,
        member_id: 'mem-new',
        email: 'a@example.com',
        token_hash: expiredHash,
        expires_at: new Date(Date.now() - 10_000).toISOString(),
        claimed_at: null,
        claimed_by_user_id: null,
      },
      {
        id: 'inv-collision',
        venue_id: 50,
        member_id: 'mem-new',
        email: 'a@example.com',
        token_hash: collisionHash,
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        claimed_at: null,
        claimed_by_user_id: null,
      },
      {
        id: 'inv-ok',
        venue_id: 51,
        member_id: 'mem-51',
        email: 'a@example.com',
        token_hash: activeHash,
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        claimed_at: null,
        claimed_by_user_id: null,
      },
    ],
    commander_members: [
      { id: 'mem-existing', venue_id: 50, user_id: 'user-A', date_of_birth: null, first_name: 'Existing', last_name: 'Row' },
      { id: 'mem-new', venue_id: 50, user_id: null, date_of_birth: '1985-03-10', first_name: 'New', last_name: 'Row' },
      { id: 'mem-51', venue_id: 51, user_id: null, date_of_birth: '1985-03-10', first_name: 'Clean', last_name: 'Row' },
    ],
    poker_venues: [
      { id: 50, name: 'Bayou Poker' },
      { id: 51, name: 'Delta Poker' },
    ],
    social_pages: [{ id: 'sp-51', slug: 'delta-poker', linked_venue_id: null, linked_entity_type: 'venue', linked_entity_id: '51' }],
    commander_venue_followers: [],
    page_followers: [],
    social_page_followers: [],
    profiles: [{ id: 'user-A', birth_year: 1990, birthday: null }],
  });

  const route = await loadClaimRoute(db, { 'token-A': { id: 'user-A' } });

  // Expired -> 410
  const r410 = fakeRes();
  await route.default({
    method: 'POST',
    headers: { authorization: 'Bearer token-A' },
    body: { token: expiredToken },
  }, r410);
  assert.equal(r410.statusCode, 410);
  assert.equal(r410.body.status, 'expired');

  // Existing user-A profile at venue 50 -> 409 ALREADY_LINKED_AT_VENUE WITHOUT burning inv-collision
  const writesBeforeCollision = db.writes.length;
  const rCollision = fakeRes();
  await route.default({
    method: 'POST',
    headers: { authorization: 'Bearer token-A' },
    body: { token: collisionToken },
  }, rCollision);
  assert.equal(rCollision.statusCode, 409);
  assert.equal(rCollision.body.code, 'ALREADY_LINKED_AT_VENUE');
  assert.equal(db.tables.commander_member_invites.find((i) => i.id === 'inv-collision').claimed_at, null, 'invite must NOT be burned on 409 ALREADY_LINKED_AT_VENUE');
  assert.equal(db.tables.commander_member_invites.find((i) => i.id === 'inv-collision').claimed_by_user_id, null);
  assert.equal(db.tables.commander_members.find((m) => m.id === 'mem-new').user_id, null);
  assert.equal(db.writes.length, writesBeforeCollision, 'zero writes must occur on 409 ALREADY_LINKED_AT_VENUE');

  // Active at venue 51 -> 200, preserves non-null birth_year, finds social_pages via linked_entity
  const rOk = fakeRes();
  await route.default({
    method: 'POST',
    headers: { authorization: 'Bearer token-A' },
    body: { token: activeToken },
  }, rOk);
  assert.equal(rOk.statusCode, 200);
  assert.equal(rOk.body.club_page_slug, 'delta-poker');
  assert.equal(db.tables.commander_members.find((m) => m.id === 'mem-51').user_id, 'user-A');
  // Existing birth_year (1990) must NEVER be overwritten
  assert.equal(db.tables.profiles[0].birth_year, 1990);
  assert.equal(db.tables.profiles[0].birthday, null);
  // Linked social page was followed
  assert.equal(db.tables.social_page_followers.length, 1);
  assert.equal(db.tables.social_page_followers[0].page_id, 'sp-51');
});

test('security hardening: rejects member linked to another account (409), banned/suspended (403), preserves rejected social follow, and skips writes on self-reclaim', async () => {
  const tokLinkedOther = 'LiNkEd_OtHeR_ToKeN_123456789012345678901';
  const tokBanned = 'BaNnEd_MeMbEr_ToKeN_12345678901234567890';
  const tokRejected = 'ReJeCtEd_SpF_ToKeN_123456789012345678901';
  const h = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

  const db = fakeDb({
    commander_member_invites: [
      { id: 'i1', venue_id: 60, member_id: 'm-other', email: 'other@example.com', token_hash: h(tokLinkedOther), expires_at: new Date(Date.now() + 86_400_000).toISOString(), claimed_at: null, claimed_by_user_id: null },
      { id: 'i2', venue_id: 60, member_id: 'm-banned', email: 'ban@example.com', token_hash: h(tokBanned), expires_at: new Date(Date.now() + 86_400_000).toISOString(), claimed_at: null, claimed_by_user_id: null },
      { id: 'i3', venue_id: 60, member_id: 'm-rej', email: 'rej@example.com', token_hash: h(tokRejected), expires_at: new Date(Date.now() + 86_400_000).toISOString(), claimed_at: null, claimed_by_user_id: null },
    ],
    commander_members: [
      { id: 'm-other', venue_id: 60, user_id: 'user-A', membership_status: 'active', date_of_birth: '1980-01-02', first_name: 'Alice', last_name: 'A' },
      { id: 'm-banned', venue_id: 60, user_id: null, membership_status: 'banned', date_of_birth: '1981-02-03', first_name: 'Bad', last_name: 'B' },
      { id: 'm-rej', venue_id: 60, user_id: null, membership_status: 'active', date_of_birth: '1982-03-04', first_name: 'Rej', last_name: 'C' },
    ],
    poker_venues: [{ id: 60, name: 'Hardened Club' }],
    social_pages: [{ id: 'sp-60', slug: 'hardened-club', linked_venue_id: '60', linked_entity_type: 'venue', linked_entity_id: '60' }],
    commander_venue_followers: [],
    page_followers: [],
    social_page_followers: [{ id: 'spf-1', page_id: 'sp-60', user_id: 'user-C', role: 'follower', status: 'rejected' }],
    profiles: [
      { id: 'user-B', birth_year: null, birthday: null },
      { id: 'user-C', birth_year: null, birthday: null },
    ],
  });

  // resolve.js must treat member already linked to user-A as claimed and omit full email
  const resolveRoute = await loadResolveRoute(db);
  const resResolve = fakeRes();
  await resolveRoute.default({ method: 'GET', query: { token: tokLinkedOther } }, resResolve);
  assert.equal(resResolve.statusCode, 200);
  assert.equal(resResolve.body.status, 'claimed');
  assert.equal(resResolve.body.member.email, undefined);

  const claimRoute = await loadClaimRoute(db, {
    'tok-B': { id: 'user-B' },
    'tok-C': { id: 'user-C' },
  });

  // Member already linked to user-A -> 409 for user-B, zero DOB copy, zero follows
  const r409 = fakeRes();
  await claimRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-B' }, body: { token: tokLinkedOther } }, r409);
  assert.equal(r409.statusCode, 409);
  assert.equal(db.tables.profiles.find((p) => p.id === 'user-B').birthday, null);
  assert.equal(db.tables.commander_venue_followers.length, 0);

  // Banned member -> 403, invite remains unclaimed
  const r403 = fakeRes();
  await claimRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-B' }, body: { token: tokBanned } }, r403);
  assert.equal(r403.statusCode, 403);
  assert.equal(db.tables.commander_member_invites.find((i) => i.id === 'i2').claimed_at, null);

  // Rejected social_page_followers row must NOT be overwritten to approved
  const rRej = fakeRes();
  await claimRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-C' }, body: { token: tokRejected } }, rRej);
  assert.equal(rRej.statusCode, 200);
  assert.equal(db.tables.social_page_followers[0].status, 'rejected');

  // Self-reclaim after removing follows must perform ZERO write mutations
  db.tables.commander_venue_followers.length = 0;
  const rReplay = fakeRes();
  await claimRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-C' }, body: { token: tokRejected } }, rReplay);
  assert.equal(rReplay.statusCode, 200);
  assert.equal(db.tables.commander_venue_followers.length, 0);
});

test('claim API falls back club_url/clubs_url to /hub/venues/<id> when no social_pages row exists and resolves social_hub_page_id, poker_venue, and metadata->>linked_venue_id deterministically', async () => {
  const h = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
  const tokNoSocial = 'NoSoCiAl_PaGe_ToKeN_12345678901234567890';
  const tokHubPage = 'SoCiAl_HuB_Id_ToKeN_12345678901234567890';
  const tokPokerVenue = 'PoKeR_VeNuE_TyPe_ToKeN_12345678901234567';
  const tokMetaLink = 'MeTaDaTa_LiNk_ToKeN_12345678901234567890';
  const futureIso = new Date(Date.now() + 86_400_000).toISOString();

  // Enhanced in-memory DB wrapper supporting PostgREST JSON path filters (metadata->>key) and order(created_at)
  const baseDb = fakeDb({
    commander_member_invites: [
      { id: 'inv-ns', venue_id: 404, member_id: 'm-ns', email: 'ns@example.com', token_hash: h(tokNoSocial), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
      { id: 'inv-hp', venue_id: 405, member_id: 'm-hp', email: 'hp@example.com', token_hash: h(tokHubPage), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
      { id: 'inv-pv', venue_id: 406, member_id: 'm-pv', email: 'pv@example.com', token_hash: h(tokPokerVenue), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
      { id: 'inv-ml', venue_id: 407, member_id: 'm-ml', email: 'ml@example.com', token_hash: h(tokMetaLink), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
    ],
    commander_members: [
      { id: 'm-ns', venue_id: 404, user_id: null, membership_status: 'active', date_of_birth: null, first_name: 'N', last_name: 'S' },
      { id: 'm-hp', venue_id: 405, user_id: null, membership_status: 'active', date_of_birth: null, first_name: 'H', last_name: 'P' },
      { id: 'm-pv', venue_id: 406, user_id: null, membership_status: 'active', date_of_birth: null, first_name: 'P', last_name: 'V' },
      { id: 'm-ml', venue_id: 407, user_id: null, membership_status: 'active', date_of_birth: null, first_name: 'M', last_name: 'L' },
    ],
    poker_venues: [
      { id: 404, name: 'No Social Club', social_hub_page_id: null },
      { id: 405, name: 'Hub Page Club', social_hub_page_id: '11111111-1111-4111-8111-111111111405' },
      { id: 406, name: 'Poker Venue Club', social_hub_page_id: 'not-a-valid-uuid' },
      { id: 407, name: 'Meta Linked Club', social_hub_page_id: null },
    ],
    social_pages: [
      { id: '11111111-1111-4111-8111-111111111405', slug: 'hub-page-club', linked_venue_id: null, linked_entity_type: null, linked_entity_id: null, metadata: null, created_at: '2026-01-01T00:00:00Z' },
      { id: 'sp-406-new', slug: 'newer-pv-club', linked_venue_id: null, linked_entity_type: 'poker_venue', linked_entity_id: '406', metadata: null, created_at: '2026-06-01T00:00:00Z' },
      { id: 'sp-406-old', slug: 'oldest-pv-club', linked_venue_id: null, linked_entity_type: 'poker_venue', linked_entity_id: '406', metadata: null, created_at: '2026-02-01T00:00:00Z' },
      { id: 'sp-407-new', slug: 'newer-meta-club', linked_venue_id: null, linked_entity_type: null, linked_entity_id: null, metadata: { linked_venue_id: '407' }, created_at: '2026-05-01T00:00:00Z' },
      { id: 'sp-407-old', slug: 'oldest-meta-club', linked_venue_id: null, linked_entity_type: null, linked_entity_id: null, metadata: { linked_venue_id: '407' }, created_at: '2026-03-01T00:00:00Z' },
    ],
    commander_venue_followers: [],
    page_followers: [],
    poker_near_me_favorites: [],
    social_page_followers: [],
    profiles: [{ id: 'u-1', birth_year: null, birthday: null }],
  });

  const enhancedDb = {
    ...baseDb,
    from(table) {
      if (table !== 'social_pages') return baseDb.from(table);
      const filters = [];
      let orderSpec = null;
      let limitN = null;
      let single = false;
      const api = {
        select() { return api; },
        eq(col, val) {
          if (col.includes('->>')) {
            const [jsonCol, key] = col.split('->>');
            filters.push((r) => String(r[jsonCol]?.[key] ?? '') === String(val));
          } else {
            filters.push((r) => r[col] === val);
          }
          return api;
        },
        in(col, vals) { filters.push((r) => vals.includes(r[col])); return api; },
        order(col, opts = {}) { orderSpec = { col, ascending: opts.ascending !== false }; return api; },
        limit(n) { limitN = n; return api; },
        maybeSingle() { single = true; return api; },
        then(resolve, reject) {
          let rows = baseDb.tables.social_pages.filter((r) => filters.every((f) => f(r)));
          if (orderSpec) {
            rows = [...rows].sort((a, b) => {
              const av = String(a[orderSpec.col] || '');
              const bv = String(b[orderSpec.col] || '');
              return orderSpec.ascending ? av.localeCompare(bv) : bv.localeCompare(av);
            });
          }
          if (limitN != null) rows = rows.slice(0, limitN);
          return Promise.resolve({ data: single ? (rows[0] ?? null) : rows, error: null }).then(resolve, reject);
        },
      };
      return api;
    },
  };

  const route = await loadClaimRoute(enhancedDb, { 'tok-1': { id: 'u-1' } });

  // 1. Venue without social_pages -> truthful /hub/venues/404 fallback + poker_near_me_favorites upserted
  const rNs = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-1' }, body: { token: tokNoSocial } }, rNs);
  assert.equal(rNs.statusCode, 200);
  assert.equal(rNs.body.club_page_slug, null);
  assert.equal(rNs.body.club_url, '/hub/venues/404');
  assert.equal(rNs.body.clubs_url, '/hub/venues/404');
  assert.equal(rNs.body.profile_edit_url, '/hub/profile-edit?welcome=club');
  assert.equal(baseDb.tables.poker_near_me_favorites.some((f) => f.venue_id === '404' && f.user_id === 'u-1' && f.venue_type === 'poker_club'), true);

  // 2. Venue linked via poker_venues.social_hub_page_id
  const rHp = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-1' }, body: { token: tokHubPage } }, rHp);
  assert.equal(rHp.statusCode, 200);
  assert.equal(rHp.body.club_page_slug, 'hub-page-club');
  assert.equal(rHp.body.club_url, '/hub/social-pages/hub-page-club');
  assert.equal(rHp.body.clubs_url, '/hub/social-pages?tab=following');
  assert.equal(baseDb.tables.social_page_followers.some((f) => f.page_id === '11111111-1111-4111-8111-111111111405' && f.user_id === 'u-1'), true);

  // 3. Venue linked via linked_entity_type='poker_venue' (deterministic oldest created_at)
  const rPv = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-1' }, body: { token: tokPokerVenue } }, rPv);
  assert.equal(rPv.statusCode, 200);
  assert.equal(rPv.body.club_page_slug, 'oldest-pv-club');
  assert.equal(rPv.body.club_url, '/hub/social-pages/oldest-pv-club');
  assert.equal(rPv.body.clubs_url, '/hub/social-pages?tab=following');

  // 4. Venue linked via metadata->>linked_venue_id (deterministic oldest created_at)
  const rMl = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-1' }, body: { token: tokMetaLink } }, rMl);
  assert.equal(rMl.statusCode, 200);
  assert.equal(rMl.body.club_page_slug, 'oldest-meta-club');
  assert.equal(rMl.body.club_url, '/hub/social-pages/oldest-meta-club');
  assert.equal(rMl.body.clubs_url, '/hub/social-pages?tab=following');
});

test('claim API handles expired staff-linked idempotent 200, partial self-reclaim repair, and same-user concurrent race', async () => {
  const h = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
  const tokExpiredStaff = 'ExPiReD_StAfF_LiNk_123456789012345678901';
  const tokRepair = 'PaRtIaL_RePaIr_ToKeN_1234567890123456789';
  const tokRace = 'SaMe_UsEr_RaCe_ToKeN_1234567890123456789';
  const pastIso = new Date(Date.now() - 60_000).toISOString();
  const futureIso = new Date(Date.now() + 86_400_000).toISOString();

  const db = fakeDb({
    commander_member_invites: [
      { id: 'i-exp-staff', venue_id: 80, member_id: 'm-staff', email: 's@example.com', token_hash: h(tokExpiredStaff), expires_at: pastIso, claimed_at: null, claimed_by_user_id: null },
      { id: 'i-repair', venue_id: 81, member_id: 'm-repair', email: 'r@example.com', token_hash: h(tokRepair), expires_at: futureIso, claimed_at: new Date().toISOString(), claimed_by_user_id: 'user-R' },
      { id: 'i-race', venue_id: 82, member_id: 'm-race', email: 'c@example.com', token_hash: h(tokRace), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
    ],
    commander_members: [
      { id: 'm-staff', venue_id: 80, user_id: 'user-S', membership_status: 'active', date_of_birth: null, first_name: 'Staff', last_name: 'Linked' },
      { id: 'm-repair', venue_id: 81, user_id: null, membership_status: 'active', date_of_birth: '1989-04-12', first_name: 'Repair', last_name: 'Me' },
      { id: 'm-race', venue_id: 82, user_id: null, membership_status: 'active', date_of_birth: null, first_name: 'Race', last_name: 'User' },
    ],
    poker_venues: [
      { id: 80, name: 'Expired Staff Club', social_hub_page_id: null },
      { id: 81, name: 'Repair Club', social_hub_page_id: null },
      { id: 82, name: 'Race Club', social_hub_page_id: null },
    ],
    social_pages: [],
    commander_venue_followers: [],
    page_followers: [],
    poker_near_me_favorites: [],
    social_page_followers: [],
    profiles: [
      { id: 'user-S', birth_year: null, birthday: null },
      { id: 'user-R', birth_year: null, birthday: null },
      { id: 'user-C', birth_year: null, birthday: null },
    ],
  });

  const route = await loadClaimRoute(db, {
    'tok-S': { id: 'user-S' },
    'tok-R': { id: 'user-R' },
    'tok-C': { id: 'user-C' },
  });

  // 1. Expired invite where member.user_id is ALREADY linked to user-S -> idempotent 200 with zero writes
  const writesBeforeStaff = db.writes.length;
  const rStaff = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-S' }, body: { token: tokExpiredStaff } }, rStaff);
  assert.equal(rStaff.statusCode, 200);
  assert.equal(rStaff.body.ok, true);
  assert.equal(rStaff.body.clubs_url, '/hub/venues/80');
  assert.equal(db.writes.length, writesBeforeStaff, 'expired staff-linked self-claim must perform zero writes');

  // 2. Self-reclaim recovery: claimed_by_user_id === user-R but member.user_id is still null -> repairs link + follows + favorites!
  const rRepair = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-R' }, body: { token: tokRepair } }, rRepair);
  assert.equal(rRepair.statusCode, 200);
  assert.equal(db.tables.commander_members.find((m) => m.id === 'm-repair').user_id, 'user-R');
  assert.equal(db.tables.commander_venue_followers.some((f) => f.venue_id === 81 && f.user_id === 'user-R'), true);
  assert.equal(db.tables.poker_near_me_favorites.some((f) => f.venue_id === '81' && f.user_id === 'user-R'), true);
  assert.equal(db.tables.profiles.find((p) => p.id === 'user-R').birth_year, 1989);

  // Subsequent self-reclaim after repair must now hit read-only fast path (zero writes)
  const writesAfterRepair = db.writes.length;
  const rRepairAgain = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-R' }, body: { token: tokRepair } }, rRepairAgain);
  assert.equal(rRepairAgain.statusCode, 200);
  assert.equal(db.writes.length, writesAfterRepair, 'post-repair self-reclaim must take read-only fast path');

  // 3. Same-user concurrent race: simulate atomic UPDATE losing to concurrent same-user request
  let interceptedUpdate = false;
  const raceDb = {
    ...db,
    from(table) {
      const b = db.from(table);
      if (table !== 'commander_member_invites') return b;
      const origUpdate = b.update.bind(b);
      b.update = (payload) => {
        if (!interceptedUpdate && payload?.claimed_by_user_id === 'user-C') {
          interceptedUpdate = true;
          // Simulate winning sibling request having just written claimed_by_user_id = 'user-C'
          const inv = db.tables.commander_member_invites.find((i) => i.id === 'i-race');
          inv.claimed_by_user_id = 'user-C';
          inv.claimed_at = new Date().toISOString();
        }
        return origUpdate(payload);
      };
      return b;
    },
  };
  const raceRoute = await loadClaimRoute(raceDb, { 'tok-C': { id: 'user-C' } });
  const writesBeforeRace = db.writes.length;
  const rRace = fakeRes();
  await raceRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-C' }, body: { token: tokRace } }, rRace);
  assert.equal(rRace.statusCode, 200);
  assert.equal(rRace.body.ok, true);
  // 4. Stale (>15m) or expired self-reclaim after staff unlink MUST be read-only (zero writes, never re-attaches user_id)
  const tokStaleUnlink = 'StAlE_UnLiNk_ToKeN_123456789012345678901';
  const tokExpiredUnlink = 'ExPiReD_UnLiNk_ToKeN_1234567890123456789';
  const tokDbErrRepair = 'DbErR_RePaIr_ToKeN_123456789012345678901';
  const staleClaimedIso = new Date(Date.now() - 20 * 60 * 1000).toISOString();
  db.tables.commander_member_invites.push(
    { id: 'i-stale-unlink', venue_id: 83, member_id: 'm-stale', email: 'u@example.com', token_hash: h(tokStaleUnlink), expires_at: futureIso, claimed_at: staleClaimedIso, claimed_by_user_id: 'user-R' },
    { id: 'i-exp-unlink', venue_id: 84, member_id: 'm-exp-unlink', email: 'e@example.com', token_hash: h(tokExpiredUnlink), expires_at: pastIso, claimed_at: new Date().toISOString(), claimed_by_user_id: 'user-R' },
    { id: 'i-dberr', venue_id: 85, member_id: 'm-dberr', email: 'd@example.com', token_hash: h(tokDbErrRepair), expires_at: futureIso, claimed_at: new Date().toISOString(), claimed_by_user_id: 'user-R' }
  );
  db.tables.commander_members.push(
    { id: 'm-stale', venue_id: 83, user_id: null, membership_status: 'active', date_of_birth: '1988-01-01', first_name: 'Stale', last_name: 'Unlink' },
    { id: 'm-exp-unlink', venue_id: 84, user_id: null, membership_status: 'active', date_of_birth: '1988-01-01', first_name: 'Expired', last_name: 'Unlink' },
    { id: 'm-dberr', venue_id: 85, user_id: null, membership_status: 'active', date_of_birth: '1988-01-01', first_name: 'DbErr', last_name: 'Repair' }
  );
  db.tables.poker_venues.push(
    { id: 83, name: 'Stale Unlink Club', social_hub_page_id: null },
    { id: 84, name: 'Expired Unlink Club', social_hub_page_id: null },
    { id: 85, name: 'DbErr Club', social_hub_page_id: null }
  );

  const writesBeforeStale = db.writes.length;
  const rStale = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-R' }, body: { token: tokStaleUnlink } }, rStale);
  assert.equal(rStale.statusCode, 200);
  assert.equal(db.tables.commander_members.find((m) => m.id === 'm-stale').user_id, null, 'stale (>15m) self-reclaim must NOT undo staff unlink');
  assert.equal(db.writes.length, writesBeforeStale, 'stale self-reclaim must perform zero writes');

  const writesBeforeExpUnlink = db.writes.length;
  const rExpUnlink = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: 'Bearer tok-R' }, body: { token: tokExpiredUnlink } }, rExpUnlink);
  assert.equal(rExpUnlink.statusCode, 200);
  assert.equal(db.tables.commander_members.find((m) => m.id === 'm-exp-unlink').user_id, null, 'expired self-reclaim must NOT undo staff unlink');
  assert.equal(db.writes.length, writesBeforeExpUnlink, 'expired self-reclaim must perform zero writes');

  // 5. DB error during existingAtVenue lookup in repair window MUST fail safe (500, zero writes)
  let memberQueries = 0;
  const errDb = {
    ...db,
    from(table) {
      const b = db.from(table);
      if (table !== 'commander_members') return b;
      memberQueries += 1;
      // 1st query is member lookup by id; 2nd query is existingAtVenue lookup by venue_id + user_id
      if (memberQueries === 2) {
        const origThen = b.then.bind(b);
        b.then = (resolve, reject) => Promise.resolve({ data: null, error: { message: 'simulated lookup timeout' } }).then(resolve, reject);
        void origThen;
      }
      return b;
    },
  };
  const errRoute = await loadClaimRoute(errDb, { 'tok-R': { id: 'user-R' } });
  const writesBeforeDbErr = db.writes.length;
  const rDbErr = fakeRes();
  await errRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-R' }, body: { token: tokDbErrRepair } }, rDbErr);
  assert.equal(rDbErr.statusCode, 500, 'existingAtVenue DB error in repair path must fail safe with 500');
  assert.equal(db.tables.commander_members.find((m) => m.id === 'm-dberr').user_id, null);
  assert.equal(db.writes.length, writesBeforeDbErr, 'failed repair lookup must perform zero writes');
});

// ── 3b. GET /api/social/player-club-rewards (user_id lookup + dedup) ─────────

test('player-club-rewards queries commander_members by user_id (finding mismatched-email members) and deduplicates by id', async () => {
  const db = fakeDb({
    commander_members: [
      {
        id: 'mem-diff-email',
        venue_id: 101,
        user_id: 'user-hub-1',
        email: 'club-desk@different.example',
        qr_code: 'QR-OTHER',
        membership_tier: 'VIP',
        membership_status: 'active',
        comp_balance: 45.5,
        comp_lifetime_earned: 120,
        total_hours_played: 12.5,
        total_visits: 7,
        time_balance_minutes: 90,
      },
      {
        id: 'mem-same-email',
        venue_id: 102,
        user_id: 'user-hub-1',
        email: 'player@hub.example',
        qr_code: 'user-hub-1',
        membership_tier: 'Gold',
        membership_status: 'active',
        comp_balance: 10,
        comp_lifetime_earned: 25,
        total_hours_played: 5,
        total_visits: 2,
        time_balance_minutes: 30,
      },
    ],
  });

  // Make ilike match email case-insensitively on fakeDb
  const rewardsDb = {
    ...db,
    from(table) {
      const b = db.from(table);
      const origIlike = b.ilike.bind(b);
      b.ilike = (col, val) => b.eq(col, val);
      void origIlike;
      return b;
    },
  };

  const rewardsRoute = await loadRoute('pages/api/social/player-club-rewards.js', {
    imports: {
      supabaseServerClient: { createClient: () => rewardsDb },
      'auth-middleware': {
        requireAuth: async () => ({ id: 'user-hub-1', email: 'player@hub.example' }),
      },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError: () => {} },
    },
  });

  const res = fakeRes();
  await rewardsRoute.default({ method: 'GET', query: {}, headers: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.rewards.clubs_linked, 2, 'must find mismatched-email row by user_id and deduplicate overlapping matches');
  assert.equal(res.body.rewards.comp_balance, 55.5);
  assert.equal(res.body.rewards.total_hours_played, 17.5);
  assert.equal(res.body.rewards.total_visits, 9);
  assert.equal(res.body.rewards.time_balance_minutes, 120);
});

// ── 4. Wiring & Safety Pins ──────────────────────────────────────────────────

const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

test('signup, callback, login, verify-phone, profile-edit, middleware, next.config, and /club-invite/[token] are wired end-to-end safely', () => {
  const signup = read('pages/auth/signup.js');
  assert.match(signup, /from '\.\.\/\.\.\/src\/lib\/commanderMemberInvite'/);
  assert.ok((signup.match(/claimPendingCommanderInvite\(/g) || []).length >= 3, 'signup must claim in auto-confirm, OTP verify, and social completion');
  assert.match(signup, /resolveCommanderClaimProfileDest/);
  assert.match(signup, /applyCommanderClaimSocialDest/);
  assert.match(signup, /\/hub\/profile-edit\?welcome=club/);

  const callback = read('pages/auth/callback.js');
  assert.match(callback, /claimPendingCommanderInvite/);
  assert.match(callback, /safePostAuthInvitePath/);
  // OAuth Step 2 deadlock guard: callback must NEVER call claimPendingCommanderInvite when bridgeSignup is true
  assert.match(
    callback,
    /if\s*\(\s*!bridgeSignup[\s\S]{0,240}claimPendingCommanderInvite\s*\(\s*session\.access_token\s*\)/,
    'callback.js must gate claimPendingCommanderInvite behind !bridgeSignup so profiles.birth_year stays null for Step 2 signup-details'
  );

  const login = read('pages/auth/login.js');
  assert.match(login, /from '\.\.\/\.\.\/src\/lib\/commanderMemberInvite'/);
  assert.match(login, /readPendingCommanderInvite/);
  assert.match(login, /claimPendingCommanderInvite/);
  assert.match(login, /\/hub\/profile-edit\?welcome=club/);

  const verifyPhone = read('pages/hub/verify-phone.js');
  assert.match(verifyPhone, /safePostAuthInvitePath/);
  assert.match(verifyPhone, /\/club-invite\//);
  assert.match(verifyPhone, /\/hub\/profile-edit/);

  const invitePage = read('pages/club-invite/[token].js');
  assert.match(invitePage, /\/api\/commander-invite\/resolve\?token=/);
  assert.match(invitePage, /savePendingCommanderInvite/);
  assert.match(invitePage, /claimPendingCommanderInvite/);
  assert.match(invitePage, /signup_email_prefill/);
  assert.doesNotMatch(invitePage, /&email=/, 'club-invite must pass email via sessionStorage only, never in URL query strings');
  assert.match(invitePage, /\/hub\/profile-edit\?welcome=club/);
  assert.match(invitePage, /\/hub\/social-pages\?tab=following/);
  assert.match(invitePage, /view === 'restricted'/);
  assert.match(invitePage, /httpStatus === 403/);
  assert.doesNotMatch(invitePage, /[\u2014\u2013]/, 'club-invite UI copy must contain zero em/en dashes');
  // Must use authUtils wrappers rather than direct supabase.auth.getSession()/getUser()
  assert.doesNotMatch(invitePage, /supabase\.auth\.getSession\(/);
  assert.doesNotMatch(invitePage, /supabase\.auth\.getUser\(/);

  // Geo-block allowlist in both middleware.ts and config/geo-blocks.json
  const mw = read('middleware.ts');
  const authAllowBlock = mw.match(/const AUTH_ALWAYS_ALLOW\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(authAllowBlock, 'middleware.ts must declare AUTH_ALWAYS_ALLOW');
  assert.match(authAllowBlock[1], /'\/club-invite'/);
  assert.match(authAllowBlock[1], /'\/club-invite\/'/);

  const geoBlocks = JSON.parse(read('config/geo-blocks.json'));
  assert.ok(geoBlocks.allow_paths.includes('/club-invite'), 'config/geo-blocks.json must allowlist /club-invite');
  assert.ok(geoBlocks.allow_paths.includes('/club-invite/'), 'config/geo-blocks.json must allowlist /club-invite/');

  // Profile edit auth hydration + login redirect + club welcome banner
  const profileHandlers = read('src/components/profile-edit/profileHandlers.js');
  assert.match(profileHandlers, /ensureAuthReady\s*\(\s*supabase\s*\)/);

  const profileEdit = read('pages/hub/profile-edit.js');
  assert.match(profileEdit, /\/auth\/login\?redirect=\/hub\/profile-edit/);
  assert.match(profileEdit, /rawWelcome === 'club'/);
  assert.match(profileEdit, /data-testid="club-welcome-photo-banner"/);
  const bannerSection = profileEdit.slice(
    profileEdit.indexOf('club-welcome-photo-banner'),
    profileEdit.indexOf('Got It', profileEdit.indexOf('club-welcome-photo-banner')) + 20
  );
  assert.doesNotMatch(bannerSection, /[\u2014\u2013]/, 'club welcome banner must contain zero em/en dashes');

  // X-Robots-Tag noindex, nofollow for /club-invite/:path*
  const nextConfig = read('next.config.js');
  assert.match(
    nextConfig,
    /source:\s*'\/club-invite\/:path\*'[\s\S]{0,200}key:\s*'X-Robots-Tag'[\s\S]{0,120}value:\s*'noindex, nofollow'/
  );
});

test('callback.js bridgeSignup guard skips commander invite claim during new OAuth signup and runs it on non-bridge sign-in', async () => {
  const callback = read('pages/auth/callback.js');
  const start = callback.indexOf('const bridgeSignup =');
  const end = callback.indexOf('// ── 6.6 Claim the club invite', start);
  assert.ok(start >= 0 && end > start, 'callback section 6.5 block not found');
  const snippet = callback.slice(start, end);

  const runSnippet = async ({ isNewSocial, pending }) => {
    const claimCalls = [];
    const ctx = {
      user: { id: 'u-oauth', app_metadata: { signup_profile_details_pending: pending } },
      router: { query: { signup_profile: isNewSocial ? '1' : undefined } },
      session: { access_token: 'jwt-oauth' },
      isNewSocialSignup: () => isNewSocial,
      redeemPendingSignupCodes: async () => null,
      redeemGrowthOffers: async () => null,
      claimPendingCommanderInvite: async (tok) => {
        claimCalls.push(tok);
        return { ok: true, profile_edit_url: '/hub/profile-edit?welcome=club' };
      },
      Promise,
    };
    await vm.runInNewContext(`(async () => { ${snippet}; await commanderInviteDone; })()`, ctx);
    return claimCalls;
  };

  assert.deepEqual(await runSnippet({ isNewSocial: true, pending: false }), [], 'new OAuth signup (bridgeSignup=true) must NOT claim prematurely');
  assert.deepEqual(await runSnippet({ isNewSocial: false, pending: true }), [], 'resumed Step 2 OAuth signup (bridgeSignup=true) must NOT claim prematurely');
  assert.deepEqual(await runSnippet({ isNewSocial: false, pending: false }), ['jwt-oauth'], 'non-bridge callback must claim pending commander invite');
});

test('signup.js claim destination helpers route claimed invites to /hub/profile-edit?welcome=club while preserving /hub/verify-phone', () => {
  const signup = read('pages/auth/signup.js');
  const start = signup.indexOf('const CLUB_WELCOME_PROFILE_EDIT_PATH');
  const end = signup.indexOf('// Password policy messages', start);
  assert.ok(start >= 0 && end > start, 'signup commander destination helpers not found');
  const helpers = vm.runInNewContext(
    `${signup.slice(start, end)}; ({ resolveCommanderClaimProfileDest, applyCommanderClaimSocialDest })`,
    { safePostAuthInvitePath, URL, encodeURIComponent }
  );

  const okClaim = { ok: true, profile_edit_url: '/hub/profile-edit?welcome=club' };
  assert.equal(helpers.resolveCommanderClaimProfileDest(okClaim), '/hub/profile-edit?welcome=club');
  assert.equal(helpers.resolveCommanderClaimProfileDest({ ok: true }), '/hub/profile-edit?welcome=club');
  assert.equal(helpers.resolveCommanderClaimProfileDest({ ok: false }), null);
  assert.equal(helpers.resolveCommanderClaimProfileDest(null), null);

  // Verify-phone flow rewrites ?next= from /club-invite/<token> or /hub/training/academy to /hub/profile-edit?welcome=club
  assert.equal(
    helpers.applyCommanderClaimSocialDest(`/hub/verify-phone?welcome=1&next=${encodeURIComponent(`/club-invite/${VALID_TOKEN}`)}`, okClaim),
    '/hub/verify-phone?welcome=1&next=%2Fhub%2Fprofile-edit%3Fwelcome%3Dclub'
  );
  assert.equal(
    helpers.applyCommanderClaimSocialDest('/hub/verify-phone?welcome=1&next=%2Fhub%2Ftraining%2Facademy', okClaim),
    '/hub/verify-phone?welcome=1&next=%2Fhub%2Fprofile-edit%3Fwelcome%3Dclub'
  );
  // Direct social destination routes straight to /hub/profile-edit?welcome=club
  assert.equal(helpers.applyCommanderClaimSocialDest(`/club-invite/${VALID_TOKEN}`, okClaim), '/hub/profile-edit?welcome=club');
  assert.equal(helpers.applyCommanderClaimSocialDest('/hub', null), '/hub');
});

test('login.js claims pending commander invite after sign-in and routes to /hub/profile-edit?welcome=club only when no explicit redirect was provided', async () => {
  const require = createRequire(import.meta.url);
  const ts = require('typescript');
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const compiled = ts.transpileModule(read('pages/auth/login.js'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: 'login.jsx',
  }).outputText;

  const runLogin = async ({ query = {}, hasPendingToken = true, mfaEnabled = false }) => {
    const destinations = [];
    const claimCalls = [];
    const storage = new Map();
    const storageApi = {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    };
    const module = { exports: {} };
    const deps = {
      'next/router': { useRouter: () => ({ query, isReady: true, push: (p) => destinations.push(p), replace: () => {} }) },
      'next/head': { default: () => null },
      CinematicIntro: { useSignInOpening: () => ({ beginOpening: async () => {}, cancelOpening() {}, OpeningComponent: null }) },
      BridgeAuthShell: { default: ({ children }) => React.createElement('main', null, children) },
      AuthEntryChoices: { default: () => null },
      clubInvite: { authSwitchHref: (p) => p, isSafeRelativePath: (p) => typeof p === 'string' && p.startsWith('/') && !p.startsWith('//'), safeClubArenaPath: () => null },
      'safeRedirect.mjs': { safeRedirectPath: (p, fb) => (typeof p === 'string' && p.startsWith('/') ? p : fb) },
      commanderMemberInvite: {
        readPendingCommanderInvite: () => (hasPendingToken ? VALID_TOKEN : null),
        claimPendingCommanderInvite: async (tok) => {
          claimCalls.push(tok);
          return { ok: true, profile_edit_url: '/hub/profile-edit?welcome=club' };
        },
        safePostAuthInvitePath,
      },
      frontDoorClient: { passFrontDoor: async () => ({ ok: true }), FrontDoorRefusal: class extends Error {} },
      authUtils: { getAuthUser: async () => null },
      analytics: { capture: () => {}, identify: () => {}, FunnelEvents: { FIRST_LOGIN: 'first_login' } },
      phoneWelcome: { shouldOfferPhoneWelcome: () => false },
      reportSignInDevice: { reportSignInDevice: () => {} },
      authErrors: { AUTH_ORIGIN_KEY: 'auth_origin', OAUTH_PROVIDERS: ['google', 'facebook'], authErrorMessage: (c) => c, reportAuthError: () => {}, takeAuthErrorDetail: () => null },
      supabase: {
        supabase: {
          auth: {
            signInWithPassword: async () => ({
              data: { user: { id: 'u-login', email: 'member@example.com' }, session: { access_token: 'jwt-login-1' } },
              error: null,
            }),
          },
        },
      },
    };
    vm.runInNewContext(compiled, {
      module,
      exports: module.exports,
      console: { log() {}, warn() {} },
      setTimeout,
      clearTimeout,
      fetch: async () => ({ ok: true, json: async () => ({ mfaEnabled }) }),
      sessionStorage: storageApi,
      localStorage: storageApi,
      window: { location: { assign: (p) => destinations.push(p) } },
      require: (name) => {
        if (name === 'react' || name === 'react/jsx-runtime') return require(name);
        return deps[name] || deps[name.split('/').pop()] || {};
      },
    });
    let tree;
    await act(async () => { tree = create(React.createElement(module.exports.default)); });
    await act(async () => {
      tree.root.findByProps({ id: 'login-email' }).props.onChange({ target: { value: 'member@example.com' } });
      tree.root.findByProps({ id: 'login-password' }).props.onChange({ target: { value: 'ValidPass123!' } });
    });
    await act(async () => {
      await tree.root.findByType('form').props.onSubmit({ preventDefault() {} });
    });
    await act(async () => { tree.unmount(); });
    return { destinations, claimCalls };
  };

  // No explicit redirect + pending invite -> claims invite and lands on /hub/profile-edit?welcome=club
  const noRedirect = await runLogin({ query: {}, hasPendingToken: true });
  assert.deepEqual(noRedirect.claimCalls, ['jwt-login-1']);
  assert.deepEqual(noRedirect.destinations, ['/hub/profile-edit?welcome=club']);

  // Explicit redirect + pending invite -> claims invite and still honors explicit redirect
  const withRedirect = await runLogin({ query: { redirect: '/hub/training' }, hasPendingToken: true });
  assert.deepEqual(withRedirect.claimCalls, ['jwt-login-1']);
  assert.deepEqual(withRedirect.destinations, ['/hub/training']);

  // No pending invite -> does not call claim and lands on /hub
  const noPending = await runLogin({ query: {}, hasPendingToken: false });
  assert.deepEqual(noPending.claimCalls, []);
  assert.deepEqual(noPending.destinations, ['/hub']);

  // MFA-enrolled account + pending invite -> MUST NOT claim before second factor completes
  const withMfa = await runLogin({
    query: { redirect: `/club-invite/${VALID_TOKEN}` },
    hasPendingToken: true,
    mfaEnabled: true,
  });
  assert.deepEqual(withMfa.claimCalls, [], 'login.js must NEVER claim a pending invite before MFA challenge passes');
  assert.equal(withMfa.destinations.length, 1);
  assert.match(withMfa.destinations[0], /^\/auth\/mfa\?next=%2Fclub-invite%2F/);
});

// ── 5. Forensic Hardening Regression Suite (2026-12-13) ──────────────────────

test('resolve API returns restricted status before signup for banned, suspended, self_excluded, and active [SELF_EXCLUSION:...] notes while allowing expired exclusions', async () => {
  const h = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
  const futureIso = new Date(Date.now() + 86_400_000).toISOString();
  const toks = {
    banned: 'ReSoLvE_BaNnEd_1234567890123456789012345',
    suspended: 'ReSoLvE_SuSpEnDeD_1234567890123456789012',
    selfExclStatus: 'ReSoLvE_SeLf_ExCl_1234567890123456789012',
    selfExclPerm: 'ReSoLvE_NoTe_PeRm_1234567890123456789012',
    selfExclFuture: 'ReSoLvE_NoTe_FuTuRe_12345678901234567890',
    selfExclExpired: 'ReSoLvE_NoTe_ExPiReD_1234567890123456789',
  };

  const db = fakeDb({
    commander_member_invites: Object.entries(toks).map(([k, tok]) => ({
      id: `inv-${k}`,
      venue_id: 91,
      member_id: `m-${k}`,
      email: `${k}@example.com`,
      token_hash: h(tok),
      expires_at: futureIso,
      claimed_at: null,
      claimed_by_user_id: null,
    })),
    poker_venues: [{ id: 91, name: 'Restricted Test Club', city: 'Austin', state: 'TX' }],
    commander_members: [
      { id: 'm-banned', venue_id: 91, first_name: 'Ban', email: 'banned@example.com', user_id: null, membership_status: 'BANNED', notes: null },
      { id: 'm-suspended', venue_id: 91, first_name: 'Sus', email: 'suspended@example.com', user_id: null, membership_status: 'Suspended', notes: null },
      { id: 'm-selfExclStatus', venue_id: 91, first_name: 'Se', email: 'selfExclStatus@example.com', user_id: null, membership_status: 'self_excluded', notes: null },
      { id: 'm-selfExclPerm', venue_id: 91, first_name: 'Perm', email: 'selfExclPerm@example.com', user_id: null, membership_status: 'active', notes: 'Flagged [SELF_EXCLUSION:PERMANENT]' },
      { id: 'm-selfExclFuture', venue_id: 91, first_name: 'Fut', email: 'selfExclFuture@example.com', user_id: null, membership_status: 'active', notes: '[SELF_EXCLUSION:2099-12-31]' },
      { id: 'm-selfExclExpired', venue_id: 91, first_name: 'Exp', email: 'selfExclExpired@example.com', user_id: null, membership_status: 'active', notes: '[SELF_EXCLUSION:2020-01-01]' },
    ],
  });

  const route = await loadResolveRoute(db);

  for (const key of ['banned', 'suspended', 'selfExclStatus', 'selfExclPerm', 'selfExclFuture']) {
    const res = fakeRes();
    await route.default({ method: 'GET', query: { token: toks[key] }, headers: {} }, res);
    assert.equal(res.statusCode, 200, `expected 200 for ${key}`);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.status, 'restricted', `expected restricted status for ${key}`);
    assert.equal('email' in res.body.member, false, `restricted preview for ${key} must omit raw email`);
  }

  const resExpired = fakeRes();
  await route.default({ method: 'GET', query: { token: toks.selfExclExpired }, headers: {} }, resExpired);
  assert.equal(resExpired.statusCode, 200);
  assert.equal(resExpired.body.status, 'valid', 'expired self-exclusion note must not block valid invite');
});

test('claim API enforces MFA before touching invite, rejects 23505/DB link failures truthfully, handles home_game canonical URLs & membership, and guards social_page_followers pending->approved TOCTOU', async () => {
  const h = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
  const futureIso = new Date(Date.now() + 86_400_000).toISOString();
  const homeGroupUuid = '22222222-2222-4222-8222-222222222222';
  const homePageUuid = '33333333-3333-4333-8333-333333333333';
  const privatePageUuid = '44444444-4444-4444-8444-444444444444';

  const tokMfa = 'mfa_enforced_token_fixture_1234567890123';
  const tokHomeNew = 'home_game_new_token_fixture_123456789012';
  const tokHomePending = 'HoMe_GaMe_PeNdInG_1234567890123456789012';
  const tokHomeBanned = 'HoMe_GaMe_BaNnEd_12345678901234567890123';
  const tokPrivate = 'private_page_token_fixture_1234567890123';
  const tokLink23505 = 'link_23505_token_fixture_123456789012345';
  const tokLinkErr = 'link_500_err_token_fixture_1234567890123';

  const db = fakeDb({
    commander_member_invites: [
      { id: 'i-mfa', venue_id: 201, member_id: 'm-mfa', email: 'm@e.com', token_hash: h(tokMfa), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
      { id: 'i-hg-new', venue_id: 202, member_id: 'm-hg-new', email: 'h1@e.com', token_hash: h(tokHomeNew), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
      { id: 'i-hg-pend', venue_id: 202, member_id: 'm-hg-pend', email: 'h2@e.com', token_hash: h(tokHomePending), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
      { id: 'i-hg-ban', venue_id: 202, member_id: 'm-hg-ban', email: 'h3@e.com', token_hash: h(tokHomeBanned), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
      { id: 'i-priv', venue_id: 203, member_id: 'm-priv', email: 'p@e.com', token_hash: h(tokPrivate), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
      { id: 'i-23505', venue_id: 204, member_id: 'm-23505', email: 'c@e.com', token_hash: h(tokLink23505), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
      { id: 'i-500', venue_id: 205, member_id: 'm-500', email: 'e@e.com', token_hash: h(tokLinkErr), expires_at: futureIso, claimed_at: null, claimed_by_user_id: null },
    ],
    commander_members: [
      { id: 'm-mfa', venue_id: 201, user_id: null, membership_status: 'active', notes: null, date_of_birth: null, first_name: 'M', last_name: 'F' },
      { id: 'm-hg-new', venue_id: 202, user_id: null, membership_status: 'active', notes: null, date_of_birth: null, first_name: 'H1', last_name: 'G' },
      { id: 'm-hg-pend', venue_id: 202, user_id: null, membership_status: 'active', notes: null, date_of_birth: null, first_name: 'H2', last_name: 'G' },
      { id: 'm-hg-ban', venue_id: 202, user_id: null, membership_status: 'active', notes: null, date_of_birth: null, first_name: 'H3', last_name: 'G' },
      { id: 'm-priv', venue_id: 203, user_id: null, membership_status: 'active', notes: null, date_of_birth: null, first_name: 'P', last_name: 'R' },
      { id: 'm-23505', venue_id: 204, user_id: null, membership_status: 'active', notes: null, date_of_birth: null, first_name: 'C', last_name: '2' },
      { id: 'm-500', venue_id: 205, user_id: null, membership_status: 'active', notes: null, date_of_birth: null, first_name: 'E', last_name: '5' },
    ],
    poker_venues: [
      { id: 201, name: 'MFA Club', social_hub_page_id: null },
      { id: 202, name: 'Friday Home Game', social_hub_page_id: homePageUuid },
      { id: 203, name: 'Private Room', social_hub_page_id: privatePageUuid },
      { id: 204, name: 'Race 23505 Club', social_hub_page_id: null },
      { id: 205, name: 'DB Err Club', social_hub_page_id: null },
    ],
    social_pages: [
      { id: homePageUuid, slug: 'friday-home-game', page_type: 'home_game', is_public: false, linked_venue_id: '202', linked_entity_type: 'home_group', linked_entity_id: homeGroupUuid },
      { id: privatePageUuid, slug: 'private-room', page_type: 'club', is_public: false, linked_venue_id: '203', linked_entity_type: null, linked_entity_id: null },
    ],
    commander_home_members: [
      { id: 'hm-pend', group_id: homeGroupUuid, user_id: 'user-hg-pend', role: 'member', status: 'pending', joined_at: null },
      { id: 'hm-ban', group_id: homeGroupUuid, user_id: 'user-hg-ban', role: 'member', status: 'banned', joined_at: null },
    ],
    commander_venue_followers: [],
    page_followers: [],
    poker_near_me_favorites: [],
    social_page_followers: [
      { id: 'spf-pend', page_id: privatePageUuid, user_id: 'user-priv', role: 'follower', status: 'pending' },
    ],
    profiles: [],
  });

  // 1. MFA required (403) BEFORE touching commander_member_invites
  const mfaRoute = await loadClaimRoute(
    db,
    { 'tok-mfa': { id: 'user-mfa' } },
    { requireMfaIfEnrolled: async () => ({ ok: false, status: 403, requiresMfa: true, reason: 'MFA challenge required' }) },
  );
  const writesBeforeMfa = db.writes.length;
  const rMfa = fakeRes();
  await mfaRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-mfa' }, body: { token: tokMfa } }, rMfa);
  assert.equal(rMfa.statusCode, 403);
  assert.equal(rMfa.body.requiresMfa, true);
  assert.equal(db.tables.commander_member_invites.find((i) => i.id === 'i-mfa').claimed_at, null);
  assert.equal(db.writes.length, writesBeforeMfa, 'MFA 403 must not touch database');

  // 2. Track eq() predicates on social_page_followers updates to prove .eq('status', 'pending') TOCTOU guard
  const spfUpdateEqs = [];
  const trackedDb = {
    ...db,
    from(table) {
      const b = db.from(table);
      if (table === 'social_page_followers') {
        const origUpdate = b.update.bind(b);
        const origEq = b.eq.bind(b);
        let isUpdate = false;
        const eqs = [];
        b.update = (payload) => { isUpdate = true; return origUpdate(payload); };
        b.eq = (col, val) => { if (isUpdate) eqs.push([col, val]); return origEq(col, val); };
        const origThen = b.then.bind(b);
        b.then = (resolve, reject) => {
          if (isUpdate) spfUpdateEqs.push(eqs);
          return origThen(resolve, reject);
        };
      }
      return b;
    },
  };

  const normalRoute = await loadClaimRoute(trackedDb, {
    'tok-hg-new': { id: 'user-hg-new' },
    'tok-hg-pend': { id: 'user-hg-pend' },
    'tok-hg-ban': { id: 'user-hg-ban' },
    'tok-priv': { id: 'user-priv' },
  });

  // 3. Home game claim -> /hub/home-games/<slug> for both club_url and clubs_url, inserts commander_home_members
  const rHgNew = fakeRes();
  await normalRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-hg-new' }, body: { token: tokHomeNew } }, rHgNew);
  assert.equal(rHgNew.statusCode, 200);
  assert.equal(rHgNew.body.club_url, '/hub/home-games/friday-home-game');
  assert.equal(rHgNew.body.clubs_url, '/hub/home-games/friday-home-game');
  const insertedHm = db.tables.commander_home_members.find((m) => m.group_id === homeGroupUuid && m.user_id === 'user-hg-new');
  assert.ok(insertedHm, 'must insert commander_home_members row for home_game claim');
  assert.equal(insertedHm.role, 'member');
  assert.equal(insertedHm.status, 'approved');

  // 4. Home game claim promotes pending commander_home_members -> approved, NEVER overwrites banned
  const rHgPend = fakeRes();
  await normalRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-hg-pend' }, body: { token: tokHomePending } }, rHgPend);
  assert.equal(rHgPend.statusCode, 200);
  assert.equal(db.tables.commander_home_members.find((m) => m.id === 'hm-pend').status, 'approved');

  const rHgBan = fakeRes();
  await normalRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-hg-ban' }, body: { token: tokHomeBanned } }, rHgBan);
  assert.equal(rHgBan.statusCode, 200);
  assert.equal(db.tables.commander_home_members.find((m) => m.id === 'hm-ban').status, 'banned', 'must NEVER overwrite banned home member');

  // 5. Private club page sets clubs_url = club_url AND promotes pending social_page_followers with .eq('status', 'pending') guard
  const rPriv = fakeRes();
  await normalRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok-priv' }, body: { token: tokPrivate } }, rPriv);
  assert.equal(rPriv.statusCode, 200);
  assert.equal(rPriv.body.club_url, '/hub/social-pages/private-room');
  assert.equal(rPriv.body.clubs_url, '/hub/social-pages/private-room');
  assert.equal(db.tables.social_page_followers.find((f) => f.id === 'spf-pend').status, 'approved');
  assert.ok(
    spfUpdateEqs.some((eqs) => eqs.some(([c, v]) => c === 'status' && v === 'pending')),
    'social_page_followers pending->approved promotion must include .eq("status", "pending") TOCTOU guard',
  );

  // 6. commander_members UPDATE hitting 23505 -> 409 (not 200); transient error -> 500 (not 200)
  const makeLinkErrorDb = (errObj) => ({
    ...db,
    from(table) {
      const b = db.from(table);
      if (table !== 'commander_members') return b;
      const origUpdate = b.update.bind(b);
      b.update = (payload) => {
        origUpdate(payload);
        b.then = (resolve, reject) => Promise.resolve({ data: null, error: errObj }).then(resolve, reject);
        return b;
      };
      return b;
    },
  });

  const route23505 = await loadClaimRoute(makeLinkErrorDb({ code: '23505', message: 'unique violation' }), { 'tok-c': { id: 'user-23505' } });
  const r23505 = fakeRes();
  await route23505.default({ method: 'POST', headers: { authorization: 'Bearer tok-c' }, body: { token: tokLink23505 } }, r23505);
  assert.equal(r23505.statusCode, 409);
  assert.equal(r23505.body.code, 'ALREADY_LINKED_AT_VENUE');

  const route500 = await loadClaimRoute(makeLinkErrorDb({ code: '57014', message: 'statement timeout' }), { 'tok-e': { id: 'user-500' } });
  const r500 = fakeRes();
  await route500.default({ method: 'POST', headers: { authorization: 'Bearer tok-e' }, body: { token: tokLinkErr } }, r500);
  assert.equal(r500.statusCode, 500);
});

test('check-slug and POST/PUT /api/social/pages reject club-jaqk/clubjaqk, and PUT Venue Auto-Sync syncs social_hub_page_url on slug change', async () => {
  const checkSlugRoute = await loadRoute('pages/api/social/pages/check-slug.js', {
    imports: {
      supabaseServerClient: { createClient: () => fakeDb() },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError: () => {} },
    },
    globals: {
      process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test-only' } },
    },
  });

  for (const reserved of ['club-jaqk', 'clubjaqk']) {
    const v = checkSlugRoute.validateSlug(reserved);
    assert.equal(v.valid, false, `${reserved} must be rejected by validateSlug`);
    assert.match(v.error, /reserved/i);

    const res = fakeRes();
    await checkSlugRoute.default({ method: 'GET', query: { slug: reserved.toUpperCase() }, headers: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.available, false);
  }

  const OWNER = 'a0000000-0000-4000-8000-000000000001';
  const PAGE_ID = 'f0000000-0000-4000-8000-000000000099';
  const db = fakeDb({
    social_pages: [{
      id: PAGE_ID,
      owner_id: OWNER,
      name: 'Sunset Card Room',
      slug: 'sunset-card-room',
      page_type: 'venue',
      is_public: true,
      linked_venue_id: '77',
      metadata: { referral_code: 'sunset-1234' },
    }],
    slug_history: [],
    poker_venues: [{ id: 77, name: 'Sunset Card Room', social_hub_page_url: '/hub/social-pages/sunset-card-room' }],
    venue_managers: [{ id: 1, venue_id: 77, user_id: OWNER, is_active: true }],
    commander_staff: [],
    social_page_followers: [],
  });

  const pagesRoute = await loadRoute('pages/api/social/pages/index.js', {
    imports: {
      supabaseServerClient: { createClient: () => db },
      'auth-middleware': { requireAuth: async () => ({ id: OWNER }), optionalAuth: async () => ({ id: OWNER }) },
      'check-slug': { formatSlug: checkSlugRoute.formatSlug, validateSlug: checkSlugRoute.validateSlug },
      apiErrorHandler: { reportApiError() {} },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
      clubLiveSnapshot: {
        fetchLiveSnapshotsForPages: async () => new Map(),
        isSyntheticTestClub: () => false,
        resolveCanonicalClubSlug: async () => null,
      },
    },
    globals: {
      process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test-only', NEXT_PUBLIC_BASE_URL: 'https://hub.invalid' } },
      fetch: async () => ({ ok: true, status: 200, json: async () => ({}) }),
    },
  });

  // POST and PUT reject club-jaqk and clubjaqk with HTTP 400
  for (const badSlug of ['club-jaqk', 'CLUB-JAQK', 'clubjaqk', 'ClubJAQK']) {
    const rPost = fakeRes();
    await pagesRoute.default({
      method: 'POST',
      headers: { authorization: 'Bearer test' },
      body: { name: 'Attempt', page_type: 'club', slug: badSlug },
      query: {},
    }, rPost);
    assert.equal(rPost.statusCode, 400, `POST must reject reserved slug ${badSlug}`);

    const rPut = fakeRes();
    await pagesRoute.default({
      method: 'PUT',
      headers: { authorization: 'Bearer test' },
      body: { id: PAGE_ID, slug: badSlug },
      query: {},
    }, rPut);
    assert.equal(rPut.statusCode, 400, `PUT must reject reserved slug ${badSlug}`);
  }

  // PUT slug rename on venue-linked page syncs poker_venues.social_hub_page_url
  const rRename = fakeRes();
  await pagesRoute.default({
    method: 'PUT',
    headers: { authorization: 'Bearer test' },
    body: { id: PAGE_ID, slug: 'sunset-poker-club' },
    query: {},
  }, rRename);
  assert.equal(rRename.statusCode, 200);
  assert.equal(db.tables.poker_venues[0].social_hub_page_url, '/hub/social-pages/sunset-poker-club');
});

test('club-invite page, callback, mfa, reset-password, social-pages index, and stripe webhook contain hardened wiring', () => {
  const invitePage = read('pages/club-invite/[token].js');
  assert.match(invitePage, /claimed\?\.requiresMfa === true/);
  assert.match(invitePage, /\/auth\/mfa\?redirect=/);
  assert.match(invitePage, /Open Club Page/);
  assert.match(invitePage, /Edit Profile Photo/);
  assert.match(invitePage, /View My Clubs/);
  assert.match(invitePage, /Sign Out & Switch Account/);
  assert.match(invitePage, /Go To Smarter\.Poker Hub/);
  assert.match(invitePage, /ALREADY_LINKED_AT_VENUE/);
  // Verify the 409 claimedByOther branch does NOT link to profileEditUrl
  const claimedSection = invitePage.slice(
    invitePage.indexOf("{view === 'claimed'"),
    invitePage.indexOf("{view === 'restricted'"),
  );
  assert.doesNotMatch(claimedSection, /profileEditUrl/, '409 conflict screen must NOT link to /hub/profile-edit?welcome=club');

  const callback = read('pages/auth/callback.js');
  assert.match(callback, /commanderInviteResult\?\.requiresMfa === true/);
  assert.match(callback, /\/auth\/mfa\?redirect=/);

  const mfa = read('pages/auth/mfa.js');
  assert.match(mfa, /getPendingCommanderInvite/);
  assert.match(mfa, /claimPendingCommanderInvite/);
  assert.match(mfa, /resolvePostMfaDestination/);

  const resetPw = read('pages/auth/reset-password.js');
  assert.match(resetPw, /getPendingCommanderInvite/);
  assert.match(resetPw, /claimPendingCommanderInvite/);
  assert.match(resetPw, /claimResult\?\.requiresMfa === true/);

  const socialPagesIndex = read('pages/hub/social-pages/index.js');
  assert.match(socialPagesIndex, /rawQueryTab === 'following'/);
  assert.match(socialPagesIndex, /setFilters\(\{\s*tab:\s*'following',\s*typeFilter:\s*'all'\s*\}\)/);
  assert.match(socialPagesIndex, /setCategoryFilter\('all'\)/);

  const stripeWebhook = read('pages/api/store/webhooks/stripe.js');
  assert.match(stripeWebhook, /ensureCommanderVenueSocialPage/);
  assert.match(stripeWebhook, /'club-jaqk',\s*'clubjaqk'/);
  assert.match(stripeWebhook, /social_hub_page_id/);
  assert.match(stripeWebhook, /social_hub_page_url/);
});

test('stripe webhook handleCommanderSubscriptionUpdate provisions social_pages avoiding reserved slugs, links poker_venues, and never throws on social_pages error', async () => {
  const stripeSrc = read('pages/api/store/webhooks/stripe.js');
  const start = stripeSrc.indexOf('const COMMANDER_SOCIAL_UUID_RE =');
  const end = stripeSrc.indexOf('async function handleCommanderSubscriptionCanceled(', start);
  assert.ok(start > -1 && end > start, 'Commander Stripe subscription handler snippet not found');
  const snippet = stripeSrc.slice(start, end);

  const OWNER_UUID = 'a0000000-0000-4000-8000-000000000111';
  const db = fakeDb({
    commander_subscriptions: [
      { id: 'cs-1', stripe_subscription_id: 'sub_cmd_1', owner_id: OWNER_UUID, status: 'trialing', tier: 'club' },
    ],
    poker_venues: [
      {
        id: 501,
        name: 'Club JAQK',
        city: 'Austin',
        state: 'TX',
        phone: '555-0199',
        website: 'https://example.invalid',
        email: 'club@example.invalid',
        logo_url: null,
        profile_photo_url: null,
        cover_photo_url: null,
        about: 'Test club',
        social_hub_page_id: null,
        social_hub_page_url: null,
        claimed_by: null,
        primary_contact_id: null,
        home_group_id: null,
        commander_enabled: false,
      },
    ],
    social_pages: [],
    social_page_followers: [],
  });

  // Assign deterministic UUIDs on social_pages insert like Postgres default gen_random_uuid()
  const provisionedId = '55555555-5555-4555-8555-555555555501';
  const wrappedDb = {
    ...db,
    from(table) {
      const b = db.from(table);
      if (table === 'social_pages') {
        const origInsert = b.insert.bind(b);
        b.insert = (payload) => origInsert({ id: provisionedId, ...payload });
        const origEq = b.eq.bind(b);
        b.eq = (col, val) => {
          if (col.includes('->>')) return b;
          return origEq(col, val);
        };
      }
      return b;
    },
  };

  const ctx = {
    getSupabase: () => wrappedDb,
    console: { log() {}, warn() {}, error() {} },
    Date,
    Number,
    String,
    Object,
    Set,
    Error,
    encodeURIComponent,
  };
  const { handleCommanderSubscriptionUpdate } = vm.runInNewContext(
    `${snippet}; ({ handleCommanderSubscriptionUpdate })`,
    ctx,
  );

  await handleCommanderSubscriptionUpdate({
    id: 'sub_cmd_1',
    status: 'active',
    current_period_end: Math.floor(Date.now() / 1000) + 86400,
    metadata: { venue_id: 501, tier: 'club' },
  });

  assert.equal(db.tables.poker_venues[0].commander_enabled, true);
  assert.equal(db.tables.social_pages.length, 1, 'must provision a linked social_pages row');
  const createdPage = db.tables.social_pages[0];
  assert.notEqual(createdPage.slug, 'club-jaqk', 'must avoid reserved slug club-jaqk');
  assert.notEqual(createdPage.slug, 'clubjaqk', 'must avoid reserved slug clubjaqk');
  assert.equal(createdPage.slug, 'club-501');
  assert.equal(createdPage.linked_venue_id, '501');
  assert.equal(createdPage.owner_id, OWNER_UUID);
  assert.equal(db.tables.poker_venues[0].social_hub_page_id, provisionedId);
  assert.equal(db.tables.poker_venues[0].social_hub_page_url, '/hub/social-pages/club-501');
  assert.equal(db.tables.social_page_followers.some((f) => f.page_id === provisionedId && f.user_id === OWNER_UUID), true);

  // Social page lookup throwing must NEVER reject handleCommanderSubscriptionUpdate (webhook ack must survive)
  const throwingSocialDb = {
    ...db,
    from(table) {
      if (table === 'social_pages') {
        throw new Error('simulated social_pages outage');
      }
      return db.from(table);
    },
  };
  const { handleCommanderSubscriptionUpdate: runWithOutage } = vm.runInNewContext(
    `${snippet}; ({ handleCommanderSubscriptionUpdate })`,
    { ...ctx, getSupabase: () => throwingSocialDb },
  );
  await assert.doesNotReject(async () => {
    await runWithOutage({
      id: 'sub_cmd_1',
      status: 'active',
      current_period_end: Math.floor(Date.now() / 1000) + 86400,
      metadata: { venue_id: 501, tier: 'club' },
    });
  });
});

// ── 5. Public Club Commander Proxy Routes (C1 Geo-Allowlist & L1 X-Robots-Tag) ─

const COMMANDER_PUBLIC_ALLOW_PATHS = [
  '/commander/prefill',
  '/commander/pass',
  '/commander/pass/',
  '/commander/desk-display',
  '/api/commander/public/member-prefill',
  '/api/commander/public/member-pass',
  '/api/commander/public/member-pass-wallet',
  '/api/commander/memberships/mobile-checkout',
];

const requireFromTest = createRequire(import.meta.url);

function extractMiddlewareStringArrayLiterals(source, constName) {
  const match = source.match(new RegExp(`const\\s+${constName}\\s*=\\s*\\[([\\s\\S]*?)\\];`));
  assert.ok(match, `middleware.ts must declare ${constName}`);
  const withoutComments = match[1]
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  const values = [];
  for (const m of withoutComments.matchAll(/['"]([^'"]+)['"]/g)) {
    values.push(m[1]);
  }
  return values;
}

function loadRealHubMiddleware({ geoBlocksOverride } = {}) {
  const ts = requireFromTest('typescript');
  const nextServer = requireFromTest('next/server');
  const realGeoBlocks = JSON.parse(read('config/geo-blocks.json'));
  const geoBlocksPayload = geoBlocksOverride ?? realGeoBlocks;

  const transpiled = ts.transpileModule(read('middleware.ts'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: 'middleware.ts',
  }).outputText;

  const mod = { exports: {} };
  const sandboxRequire = (specifier) => {
    if (specifier === 'next/server') return nextServer;
    if (specifier === './config/geo-blocks.json') return geoBlocksPayload;
    if (specifier === './src/lib/supabaseServer') {
      return {
        createMiddlewareClient: () => {
          throw new Error('createMiddlewareClient must not be called on public Commander routes');
        },
      };
    }
    if (specifier === './src/lib/redditStart/edge.mjs') {
      return { startResponse: () => null };
    }
    if (specifier === './src/lib/academy/paidAcademyEntry.mjs') return paidAcademyEntry;
    if (specifier === './src/lib/security/decoyCredentials.mjs') return decoyCredentials;
    if (specifier === './src/lib/adminMfaProof.js') return adminMfaProof;
    if (specifier === './src/lib/trivia/contentOperationPolicy.mjs') return triviaContentPolicy;
    throw new Error(`Unexpected import in middleware.ts: ${specifier}`);
  };

  vm.runInNewContext(transpiled, {
    exports: mod.exports,
    module: mod,
    require: sandboxRequire,
    process,
    console,
    URL,
    URLSearchParams,
    Headers,
    Request,
    Response,
    TextEncoder,
    TextDecoder,
    crypto: globalThis.crypto,
    atob: globalThis.atob,
    btoa: globalThis.btoa,
    fetch: globalThis.fetch,
    Set,
    Map,
    Uint8Array,
    Promise,
    Date,
    encodeURIComponent,
    decodeURIComponent,
  });

  const { middleware, config } = mod.exports;
  assert.equal(typeof middleware, 'function', 'middleware.ts must export middleware()');

  async function invoke({ urlPath, method = 'GET', geo, headers = {} }) {
    const req = new nextServer.NextRequest(`https://smarter.poker${urlPath}`, { method, headers });
    if (geo) {
      Object.defineProperty(req, 'geo', { value: geo, configurable: true });
    }
    const res = await middleware(req);
    const passed = res.headers.get('x-middleware-next') === '1';
    let body = null;
    if (!passed && (res.headers.get('content-type') || '').includes('application/json')) {
      try {
        body = await res.clone().json();
      } catch {
        body = null;
      }
    }
    return {
      status: res.status,
      passed,
      location: res.headers.get('location'),
      geoBlocked: res.headers.get('x-geo-blocked'),
      body,
      headers: res.headers,
    };
  }

  return { middleware, config, invoke };
}

async function loadRealNextConfig() {
  const mod = { exports: {} };
  const nextConfigRequire = createRequire(path.join(ROOT, 'next.config.js'));
  vm.runInNewContext(read('next.config.js'), {
    module: mod,
    exports: mod.exports,
    require: (name) =>
      name === '@ducanh2912/next-pwa'
        ? { default: () => (cfg) => cfg }
        : nextConfigRequire(name),
    __dirname: ROOT,
    process,
    console,
  });
  return mod.exports;
}

function resolveConfigHeadersFor(rules, pathname) {
  const { pathToRegexp } = requireFromTest('next/dist/compiled/path-to-regexp');
  const resolved = new Map();
  for (const rule of rules) {
    if (pathToRegexp(rule.source).test(pathname)) {
      for (const h of rule.headers || []) {
        resolved.set(String(h.key).toLowerCase(), String(h.value));
      }
    }
  }
  return resolved;
}

test('C1: all 7 public Club Commander paths are allowlisted in BOTH config/geo-blocks.json and middleware.ts AUTH_ALWAYS_ALLOW', () => {
  const geoBlocks = JSON.parse(read('config/geo-blocks.json'));
  const jsonAllow = new Set(geoBlocks.allow_paths || []);
  const mwAllow = new Set(extractMiddlewareStringArrayLiterals(read('middleware.ts'), 'AUTH_ALWAYS_ALLOW'));

  for (const requiredPath of COMMANDER_PUBLIC_ALLOW_PATHS) {
    assert.equal(
      jsonAllow.has(requiredPath),
      true,
      `config/geo-blocks.json allow_paths must include "${requiredPath}"`,
    );
    assert.equal(
      mwAllow.has(requiredPath),
      true,
      `middleware.ts AUTH_ALWAYS_ALLOW must include "${requiredPath}" as a belt-and-braces guard`,
    );
  }

  for (const state of ['WA', 'UT', 'LA', 'ID', 'MT', 'SD', 'IN', 'MI', 'MS', 'TN']) {
    assert.ok(
      (geoBlocks.restricted_us_states || []).includes(state),
      `config/geo-blocks.json restricted_us_states must still list ${state}`,
    );
  }
});

test('C1 runtime: real middleware() permits /commander/prefill, /commander/pass/*, /commander/desk-display, and public APIs for WA, MI, IN, all restricted US states, UK, and denied countries', async () => {
  const geoBlocks = JSON.parse(read('config/geo-blocks.json'));
  const { config, invoke } = loadRealHubMiddleware();

  const { pathToRegexp } = requireFromTest('next/dist/compiled/path-to-regexp');
  const nonApiMatcher = pathToRegexp(config.matcher[0]);
  assert.equal(nonApiMatcher.test('/commander/prefill'), true, 'middleware matcher must cover /commander/prefill');
  assert.equal(nonApiMatcher.test('/commander/pass/v1.abc.def'), true, 'middleware matcher must cover /commander/pass/v1.abc.def');
  assert.equal(nonApiMatcher.test('/commander/desk-display'), true, 'middleware matcher must cover /commander/desk-display');

  const sampleUrls = [
    '/commander/prefill?venue=1996',
    '/commander/pass',
    '/commander/pass/v1.abc.def',
    '/commander/desk-display?venue=1996&station=desk-1',
    '/api/commander/public/member-prefill?venue=1996',
    '/api/commander/public/member-pass?token=v1.abc.def',
    '/api/commander/public/member-pass-wallet?token=v1.abc.def&format=apple',
    '/api/commander/memberships/mobile-checkout',
  ];

  const geosToAllow = [
    { label: 'US-WA', geo: { country: 'US', region: 'WA' } },
    { label: 'US-MI', geo: { country: 'US', region: 'MI' } },
    { label: 'US-IN', geo: { country: 'US', region: 'IN' } },
    ...(geoBlocks.restricted_us_states || [])
      .filter((s) => !['WA', 'MI', 'IN'].includes(s))
      .map((s) => ({ label: `US-${s}`, geo: { country: 'US', region: s } })),
    { label: 'UK (GB)', geo: { country: 'GB', region: 'ENG' } },
    { label: 'US-TX', geo: { country: 'US', region: 'TX' } },
    { label: 'Denied-CN', geo: { country: 'CN' } },
    { label: 'Denied-RU', geo: { country: 'RU' } },
  ];

  for (const { label, geo } of geosToAllow) {
    for (const urlPath of sampleUrls) {
      const res = await invoke({ urlPath, geo });
      assert.equal(
        res.passed,
        true,
        `${label} request to ${urlPath} must pass middleware without geo-block (got status=${res.status}, location=${res.location}, geoBlocked=${res.geoBlocked})`,
      );
      assert.equal(res.status, 200, `${label} request to ${urlPath} must return 200 pass-through`);
      assert.equal(res.location, null, `${label} request to ${urlPath} must NOT redirect to /jurisdiction-blocked`);
      assert.equal(res.geoBlocked, null, `${label} request to ${urlPath} must NOT set x-geo-blocked`);
    }
  }

  // Belt-and-braces proof: even if config/geo-blocks.json allow_paths were emptied,
  // AUTH_ALWAYS_ALLOW in middleware.ts still keeps all 7 routes reachable.
  const hardened = loadRealHubMiddleware({
    geoBlocksOverride: { ...geoBlocks, allow_paths: [] },
  });
  for (const geo of [
    { country: 'US', region: 'WA' },
    { country: 'US', region: 'MI' },
    { country: 'US', region: 'IN' },
    { country: 'GB', region: 'ENG' },
  ]) {
    for (const urlPath of sampleUrls) {
      const res = await hardened.invoke({ urlPath, geo });
      assert.equal(
        res.passed,
        true,
        `AUTH_ALWAYS_ALLOW fallback must still permit ${urlPath} for ${geo.country}-${geo.region}`,
      );
    }
  }

  // Negative proof (no over-broadening): restricted states still hit /jurisdiction-blocked
  // on non-allowlisted /commander/* routes and lookalike prefix paths, and 451 on non-allowlisted APIs.
  for (const geo of [
    { country: 'US', region: 'WA' },
    { country: 'US', region: 'MI' },
    { country: 'US', region: 'IN' },
  ]) {
    for (const blockedPage of [
      '/commander/dashboard',
      '/commander/pass-evil',
      '/commander/prefill-evil',
      '/commander/prefill/extra',
      '/commander/desk-display-evil',
      '/commander/desk-display/extra',
    ]) {
      const res = await invoke({ urlPath: blockedPage, geo });
      assert.equal(res.passed, false, `${blockedPage} must remain geo-blocked for US-${geo.region}`);
      assert.equal(res.status, 307, `${blockedPage} must 307-redirect for US-${geo.region}`);
      assert.match(
        res.location || '',
        /\/jurisdiction-blocked\?reason=us-state%3A(WA|MI|IN)$/,
        `${blockedPage} must redirect to /jurisdiction-blocked`,
      );
      assert.equal(res.geoBlocked, `us-state:${geo.region}`);
    }

    for (const blockedApi of [
      '/api/commander/public/member-prefill-other',
      '/api/commander/public/member-pass-other',
      '/api/commander/public/member-pass-wallet-other',
    ]) {
      const res = await invoke({ urlPath: blockedApi, geo });
      assert.equal(res.passed, false, `${blockedApi} must remain geo-blocked for US-${geo.region}`);
      assert.equal(res.status, 451, `${blockedApi} must return 451 for US-${geo.region}`);
      assert.equal(res.body?.reason, `us-state:${geo.region}`);
    }
  }
});

test('vercel.json continues proxying /commander/:path* and /api/commander/:path* to commander.smarter.poker', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const rewrites = vercel.rewrites || [];
  const { pathToRegexp } = requireFromTest('next/dist/compiled/path-to-regexp');

  const pageProxyIdx = rewrites.findIndex(
    (r) =>
      r.source === '/commander/:path*'
      && r.destination === 'https://commander.smarter.poker/commander/:path*',
  );
  assert.ok(
    pageProxyIdx >= 0,
    'vercel.json must proxy /commander/:path* -> https://commander.smarter.poker/commander/:path*',
  );

  const apiProxyIdx = rewrites.findIndex(
    (r) =>
      r.source === '/api/commander/:path*'
      && r.destination === 'https://commander.smarter.poker/api/:path*',
  );
  assert.ok(
    apiProxyIdx >= 0,
    'vercel.json must proxy /api/commander/:path* -> https://commander.smarter.poker/api/:path*',
  );

  const firstMatchFor = (pathname) =>
    rewrites.find((r) => pathToRegexp(r.source).test(pathname));

  assert.equal(
    firstMatchFor('/commander/prefill')?.destination,
    'https://commander.smarter.poker/commander/:path*',
  );
  assert.equal(
    firstMatchFor('/commander/pass/v1.abc.def')?.destination,
    'https://commander.smarter.poker/commander/:path*',
  );
  assert.equal(
    firstMatchFor('/commander/desk-display')?.destination,
    'https://commander.smarter.poker/commander/:path*',
  );
  assert.equal(
    firstMatchFor('/api/commander/public/member-prefill')?.destination,
    'https://commander.smarter.poker/api/:path*',
  );
  assert.equal(
    firstMatchFor('/api/commander/public/member-pass')?.destination,
    'https://commander.smarter.poker/api/:path*',
  );
  assert.equal(
    firstMatchFor('/api/commander/public/member-pass-wallet')?.destination,
    'https://commander.smarter.poker/api/:path*',
  );
});

test('L1: next.config.js AND vercel.json emit X-Robots-Tag: noindex, nofollow on /commander/pass/:path*, /commander/prefill, /commander/desk-display, and /api/commander/public/member-pass-wallet', async () => {
  const nextConfig = await loadRealNextConfig();
  const nextRules = await nextConfig.headers();
  const vercel = JSON.parse(read('vercel.json'));
  const vercelRules = vercel.headers || [];

  for (const [label, rules] of [
    ['next.config.js', nextRules],
    ['vercel.json', vercelRules],
  ]) {
    for (const source of [
      '/commander/pass/:path*',
      '/commander/prefill',
      '/commander/desk-display',
      '/api/commander/public/member-pass-wallet',
    ]) {
      const rule = rules.find((r) => r.source === source);
      assert.ok(rule, `${label} must define a header rule for ${source}`);
      const xr = (rule.headers || []).find((h) => String(h.key).toLowerCase() === 'x-robots-tag');
      assert.ok(xr, `${label} rule for ${source} must set X-Robots-Tag`);
      assert.equal(xr.value, 'noindex, nofollow', `${label} rule for ${source} must emit "noindex, nofollow"`);
    }

    for (const concretePath of [
      '/commander/pass/v1.abc.def',
      '/commander/pass',
      '/commander/prefill',
      '/commander/desk-display',
    ]) {
      const resolved = resolveConfigHeadersFor(rules, concretePath);
      assert.equal(
        resolved.get('x-robots-tag'),
        'noindex, nofollow',
        `${label} must resolve X-Robots-Tag: noindex, nofollow for ${concretePath}`,
      );
      assert.match(
        resolved.get('permissions-policy') || '',
        /serial=\(self\)/,
        `${label} must preserve Commander serial=(self) Permissions-Policy on ${concretePath}`,
      );
    }

    const walletResolved = resolveConfigHeadersFor(rules, '/api/commander/public/member-pass-wallet');
    assert.equal(
      walletResolved.get('x-robots-tag'),
      'noindex, nofollow',
      `${label} must resolve X-Robots-Tag: noindex, nofollow for /api/commander/public/member-pass-wallet`,
    );
    if (label === 'vercel.json') {
      assert.match(
        walletResolved.get('cache-control') || '',
        /no-store/,
        'vercel.json must preserve no-store Cache-Control on /api/commander/public/member-pass-wallet',
      );
    }

    for (const otherPath of ['/commander', '/commander/login']) {
      const resolved = resolveConfigHeadersFor(rules, otherPath);
      assert.equal(
        resolved.get('x-robots-tag'),
        undefined,
        `${label} must not attach X-Robots-Tag: noindex, nofollow to ${otherPath}`,
      );
    }
  }
});


test('Commander venue offers and member rewards lookup are narrowly reachable; unrelated paths remain blocked', async () => {
  const geo = JSON.parse(read('config/geo-blocks.json'));
  const middleware = read('middleware.ts');
  for (const p of ['/commander/rewards', '/api/commander/public/venue-offerings', '/api/commander/memberships/public-rewards']) {
    assert.ok(geo.allow_paths.includes(p), p);
    assert.ok(middleware.includes(`'${p}'`), p);
  }
  assert.ok(!geo.allow_paths.includes('/commander/rewards/'), 'no arbitrary path prefix');
  const { invoke } = loadRealHubMiddleware();
  for (const region of [{ country: 'US', region: 'WA' }, { country: 'US', region: 'MI' }, { country: 'US', region: 'IN' }, { country: 'CN' }]) {
    for (const urlPath of ['/commander/rewards', '/commander/rewards/', '/commander/rewards/1996', '/api/commander/public/venue-offerings?venue_id=1996', '/api/commander/memberships/public-rewards?venue_id=1996']) {
      const r = await invoke({ urlPath, geo: region });
      assert.equal(r.passed, true, urlPath);
    }
    for (const urlPath of ['/commander/rewards-evil', '/commander/rewards/evil', '/commander/rewards/1996/evil', '/api/commander/public/venue-offerings-evil', '/api/commander/memberships/public-rewards-evil']) {
      const r = await invoke({ urlPath, geo: region });
      assert.equal(r.passed, false, urlPath);
    }
  }
});

test('Commander tournament clocks, QR phone view, displays, TD clock, and studio announcer audio are allowlisted across restricted US states and carry X-Robots-Tag noindex', async () => {
  const geo = JSON.parse(read('config/geo-blocks.json'));
  const middleware = read('middleware.ts');
  const requiredAllow = [
    '/commander/clock-setup',
    '/commander/displays/',
    '/commander/td/',
    '/commander/tournaments/',
    '/audio/announcements/',
    '/api/commander/displays/live-clock',
    '/api/commander/tournaments/',
  ];
  for (const p of requiredAllow) {
    assert.ok(geo.allow_paths.includes(p), `config/geo-blocks.json must include ${p}`);
    assert.ok(middleware.includes(`'${p}'`), `middleware.ts AUTH_ALWAYS_ALLOW must include ${p}`);
  }

  const { invoke } = loadRealHubMiddleware();
  for (const region of [
    { country: 'US', region: 'WA' },
    { country: 'US', region: 'MI' },
    { country: 'US', region: 'IN' },
    { country: 'US', region: 'TX' },
    { country: 'CN' },
  ]) {
    for (const urlPath of [
      '/commander/clock-setup',
      '/commander/displays/live-clock?venue_id=1996',
      '/commander/displays/combined?venue_id=1996',
      '/commander/displays/stream-overlay?mode=clock&tournamentId=t1',
      '/commander/td/t1/clock',
      '/commander/tournaments/t1/phone',
      '/commander/tournaments/t1/clock-display',
      '/commander/tournaments/t1/public',
      '/audio/announcements/gideon/level_up.mp3',
      '/api/commander/displays/live-clock?venue_id=1996',
      '/api/commander/tournaments/t1/clock',
    ]) {
      const r = await invoke({ urlPath, geo: region });
      assert.equal(r.passed, true, `${urlPath} must pass middleware for ${region.country}-${region.region || ''}`);
    }
    // Non-allowlisted admin/dashboard & lookalike routes stay geo-blocked
    for (const blocked of ['/commander/dashboard', '/commander/clock-setup-evil', '/commander/displays-evil', '/commander/tournaments-evil']) {
      if (region.region === 'TX') continue;
      const r = await invoke({ urlPath: blocked, geo: region });
      assert.equal(r.passed, false, `${blocked} must remain geo-blocked for ${region.country}-${region.region || ''}`);
    }
  }

  const nextConfig = await loadRealNextConfig();
  const nextRules = await nextConfig.headers();
  const vercelRules = JSON.parse(read('vercel.json')).headers || [];
  for (const [label, rules] of [['next.config.js', nextRules], ['vercel.json', vercelRules]]) {
    for (const concretePath of [
      '/commander/clock-setup',
      '/commander/displays/live-clock',
      '/commander/td/t1/clock',
      '/commander/tournaments/t1/phone',
      '/commander/tournaments/t1/clock-display',
    ]) {
      const resolved = resolveConfigHeadersFor(rules, concretePath);
      assert.equal(resolved.get('x-robots-tag'), 'noindex, nofollow', `${label} must set noindex on ${concretePath}`);
    }
  }
});
