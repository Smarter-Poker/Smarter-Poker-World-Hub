/**
 * Law: Club-invited signups attach to the invited club IMMEDIATELY on signup,
 * and never fire a false "New Independent User ... No Club Joined" alert.
 *
 * Root cause (2026-12-19, Player6d12dbd25 / Glenn Divine):
 *  1. Facebook OAuth via https://smarter.poker/i/ZG9YGMZ returned to /auth/callback,
 *     which called /api/auth/ensure-profile at Step 6.0 BEFORE Step 6.4 UTM
 *     attribution and BEFORE Step 6.7 signup-details attached the club invite.
 *     ensure-profile did not inspect the sp_signup_referral / sp_club_invite
 *     cookies and fired a false "New Independent User ... No Club Joined" push.
 *  2. /api/auth/callback ran redeemGrowthOffers (reddit-welcome -> ensurePromotionalClub
 *     with NO p_referral_code) ahead of signup-details action:'begin', joining Kings Club
 *     with invited_by=null and zero club_invite_joined notification.
 *  3. Neither signup-details action:'begin', Step 2 completion, nor email
 *     resolveSignupClubPath called fn_join_club_atomic with the invited club +
 *     inviter's referral code, leaving leads unattached if they paused before the
 *     final join screen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  autoJoinInvitedClub,
  deterministicClubJoinRequestId,
  resolveSignupClubPath,
} from '../src/lib/clubInvite.js';
import {
  OWNER_CLUB_INVITE_CODE,
  OWNER_USER_ID,
  isOwnerSignupAlertEligible,
  notifyOwnerOfIndependentSignup,
} from '../src/lib/acquisition/ownerNewUserAlert.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test('Law 1: deterministicClubJoinRequestId produces stable RFC-4122 UUIDs and autoJoinInvitedClub calls fn_join_club_atomic with referral code', async () => {
  const id1 = deterministicClubJoinRequestId('6d12dbd2-5958-4728-abc3-be3d7fbe9221', '25450');
  const id2 = deterministicClubJoinRequestId('6d12dbd2-5958-4728-abc3-be3d7fbe9221', '25450');
  const idOther = deterministicClubJoinRequestId('6d12dbd2-5958-4728-abc3-be3d7fbe9221', '99999');
  assert.match(id1, UUID_RE);
  assert.equal(id1, id2, 'request_id must be idempotent for same user+club');
  assert.notEqual(id1, idOther, 'request_id must vary per club');

  const calls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body), auth: init.headers.Authorization });
    return { ok: true, status: 200, json: async () => ({ success: true, status: 'active', invitation_redeemed: true }) };
  };
  try {
    const out = await autoJoinInvitedClub('player-jwt', {
      clubNumber: '25450',
      referralCode: '1',
      userId: '6d12dbd2-5958-4728-abc3-be3d7fbe9221',
    });
    assert.equal(out.success, true);
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/rest\/v1\/rpc\/fn_join_club_atomic$/);
    assert.equal(calls[0].auth, 'Bearer player-jwt');
    assert.deepEqual(calls[0].body, {
      p_identifier: '25450',
      p_request_id: id1,
      p_referral_code: '1',
    });
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Law 2: resolveSignupClubPath claims the club invite AND immediately joins the player into the club on email signup', async () => {
  const rpcs = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const name = String(url).split('/rpc/')[1];
    const body = JSON.parse(init.body);
    rpcs.push({ name, body });
    if (name === 'fn_club_invite_claim') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          status: 'signed_up',
          club: { id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', club_id: 25450, slug: 'kings-club', name: 'KINGS CLUB' },
          join_path: '/hub/club-arena/invite/a41434bb-8d0c-400a-8f0d-e8b3d65afed4?ref=1&i=ZG9YGMZ',
        }),
      };
    }
    return { ok: true, status: 200, json: async () => ({ success: true, status: 'active' }) };
  };
  try {
    const next = await resolveSignupClubPath({
      access_token: 'email-jwt',
      user: {
        id: '6d12dbd2-5958-4728-abc3-be3d7fbe9221',
        user_metadata: {
          club_invite_code: 'ZG9YGMZ',
          club_invite_first_seen: '2026-12-19T22:00:27.405Z',
        },
      },
    }, '/hub');
    assert.equal(next, '/hub/club-arena/invite/a41434bb-8d0c-400a-8f0d-e8b3d65afed4?ref=1&i=ZG9YGMZ');
    assert.deepEqual(rpcs.map((r) => r.name), ['fn_club_invite_claim', 'fn_join_club_atomic']);
    assert.equal(rpcs[1].body.p_identifier, '25450');
    assert.match(rpcs[1].body.p_request_id, UUID_RE);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Law 3: social OAuth signup-details NEVER joins a placeholder Player handle on action:begin, attaches ONLY after Step 2 saves Poker Alias + Avatar, and callback defers owner alert + gates reddit-welcome race', () => {
  const details = read('pages/api/profile/signup-details.js');
  assert.match(details, /autoJoinInvitedClub/);
  const beginStart = details.indexOf("if (req.body.action === 'begin')");
  const beginEnd = details.indexOf("return res.status(200).json({ success: true, referral, next, ...(chosen", beginStart);
  assert.ok(beginStart > 0 && beginEnd > beginStart);
  const beginBlock = details.slice(beginStart, beginEnd);
  assert.doesNotMatch(beginBlock, /autoJoinInvitedClub\(/, 'action:begin must NOT auto-join before Step 2 Poker Alias + Avatar are chosen');

  const applyStart = details.indexOf('async function applySocialReferral');
  const applyEnd = details.indexOf('export default async function handler', applyStart);
  assert.ok(applyStart > 0 && applyEnd > applyStart);
  const applyBlock = details.slice(applyStart, applyEnd);
  assert.match(applyBlock, /autoJoinInvitedClub\(token,/, 'Step 2 applySocialReferral must auto-join after Poker Alias + Avatar are saved');
  assert.match(applyBlock, /referralCode: referral\.playerNumber \|\| null/);

  const callback = read('pages/auth/callback.js');
  assert.match(callback, /defer_owner_alert: true/, 'callback Step 6.0 must defer owner alert until attribution & club join finish');
  assert.match(callback, /session\?\.access_token && !bridgeSignup/, 'callback must gate redeemGrowthOffers behind !bridgeSignup so no placeholder joins Kings Club early');
  assert.match(callback, /autoJoinInvitedClub\(session\.access_token,/);

  const ensureProfile = read('pages/api/auth/ensure-profile.js');
  assert.match(ensureProfile, /const deferOwnerAlert = req\.body\?\.defer_owner_alert === true;/);
  assert.match(ensureProfile, /readSignupReferralBinding\(req\)/);
  assert.match(ensureProfile, /ownerInvited: hasInviteCookie/);
});

test('Law 4: ownerNewUserAlert suppresses false Independent User alerts when app_metadata.signup_referral, caller ownerInvited, or club_invite_attributions identify a club invite', async () => {
  const fbInvited = {
    id: '6d12dbd2-5958-4728-abc3-be3d7fbe9221',
    email: '',
    app_metadata: {
      provider: 'facebook',
      signup_referral: { code: OWNER_CLUB_INVITE_CODE, kind: 'club', playerNumber: '1', clubNumber: '25450' },
    },
    user_metadata: { username: 'Player6d12dbd25' },
  };
  assert.equal(isOwnerSignupAlertEligible(fbInvited), false, 'app_metadata.signup_referral must suppress Independent User alert');

  const pushed = [];
  const fakeSb = {
    from: (table) => ({
      select: () => ({
        eq: () => ({
          limit: async () => {
            if (table === 'club_invite_attributions') {
              return { data: [{ code: OWNER_CLUB_INVITE_CODE, inviter_id: OWNER_USER_ID }], error: null };
            }
            return { data: [], error: null };
          },
        }),
      }),
    }),
    auth: { admin: { updateUserById: async () => ({ data: {}, error: null }) } },
  };

  // Even before user_metadata/app_metadata are written, caller ownerInvited (from cookie) blocks false alert
  const strippedFb = { id: 'u-early-fb', email: '', app_metadata: { provider: 'facebook' }, user_metadata: {} };
  const byCookie = await notifyOwnerOfIndependentSignup(fakeSb, strippedFb, {
    includeAllOrganicSignups: true,
    ownerInvited: true,
    notifyFn: async (_sb, args) => { pushed.push(args); return { ok: true }; },
    sendEmail: async () => ({ ok: true }),
  });
  assert.equal(byCookie.alerted, false);
  assert.equal(byCookie.reason, 'not_eligible_signup');

  // Even without cookie or metadata, a recorded club_invite_attributions row blocks false alert
  const byAttribution = await notifyOwnerOfIndependentSignup(fakeSb, strippedFb, {
    includeAllOrganicSignups: true,
    notifyFn: async (_sb, args) => { pushed.push(args); return { ok: true }; },
    sendEmail: async () => ({ ok: true }),
  });
  assert.equal(byAttribution.alerted, false);
  assert.equal(byAttribution.reason, 'not_eligible_signup');
  assert.equal(pushed.length, 0);
});
