/**
 * Root-Cause Regression Laws for the 2026-12-20 Kings Club Live-Data Audit (7 Bugs).
 *
 * Every test below locks down a live production bug uncovered in the 7 hours after
 * PR #4373 deployed (2026-12-20 05:30–13:44 UTC) so none of the 7 can ever regress:
 *
 *  LAW 1 (Email Arena Avatar Sync):
 *    Email signups write BOTH `avatar_url` and `arena_avatar_url` into auth metadata
 *    so `handle_new_user()` persists the chosen poker avatar instead of the default
 *    ninja (`/avatars/table/free_ninja@2x.webp`), and `ensure-profile.js` heals any
 *    profile whose `arena_avatar_url` is still null or default ninja.
 *
 *  LAW 2 (Every OAuth & Magic-Link Entry Point Enforces Step 2 for New Users):
 *    `pages/auth/login.js` (OAuth + Magic Link) and `SmarterQuickSignupSheet.jsx`
 *    (OAuth + Magic Link) ALWAYS pass `signup_profile=1` (plus `signup_referral`
 *    when an invite is active) so brand-new accounts can never bypass Poker Alias,
 *    Poker Avatar, and 18+ confirmation.
 *
 *  LAW 3 (Zero Dropped Email/OTP Host Ticket Alerts & CAPI KingsClubJoined):
 *    Auto-confirmed email signups defer `reportSignupConversion` until AFTER
 *    `resolveSignupClubPath` claims the invite and joins the club; and
 *    `/api/meta/complete-registration` falls back to `club_invite_code` /
 *    `club_invite_links` when `club_invite_attributions` is absent and fires
 *    deduplicated CAPI `KingsClubJoined` (`kc_join_<userId>_25450`).
 *
 *  LAW 4 (Accurate `club_joined` Flag in `club_invite_ticket_queue`):
 *    `recordAndNotifyHostClubInviteSignup` checks `club_members` when `clubJoined`
 *    is not explicitly supplied and persists `club_joined: true` when the player is
 *    already an active member of the invited club.
 *
 *  LAW 5 (Zero False "Independent User | No Club Joined" Alerts for Club Invites):
 *    `notifyOwnerOfIndependentSignup` suppresses independent-user alerts for ANY
 *    non-empty `club_invite_code` (not just `ZG9YGMZ`, e.g. `U6ZRLTH`) and ANY
 *    `club_invite_attributions` row.
 *
 *  LAW 6 (Verified Adult `birth_year` Backfill):
 *    `pages/api/auth/ensure-profile.js` backfills `profiles.birth_year` from
 *    verified `age_18_confirmed === true` adult metadata (`1900..currentYear-18`)
 *    and updates `existingProfile` in memory before downstream checks run.
 *
 *  LAW 7 (Step-2 Recovery Redirect Preserves Club Invite Context):
 *    When a logged-out user clicks a Step-2 recovery email link, `pages/auth/signup.js`
 *    forwards `invite` to `/auth/login` so the Kings Club branding stays intact.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  recordAndNotifyHostClubInviteSignup,
  KINGS_CLUB_UUID,
} from '../src/lib/acquisition/hostInviteTicketAlert.mjs';
import { notifyOwnerOfIndependentSignup } from '../src/lib/acquisition/ownerNewUserAlert.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('LAW 1: email signup sends both avatar_url and arena_avatar_url, and ensure-profile heals default ninja', () => {
  const signupSrc = readRepo('pages/auth/signup.js');
  assert.match(
    signupSrc,
    /avatar_url:\s*formData\.avatarUrl,\s*arena_avatar_url:\s*formData\.avatarUrl/,
    'Email signup options.data must write both avatar_url and arena_avatar_url so handle_new_user() does not fall back to free_ninja',
  );

  const ensureSrc = readRepo('pages/api/auth/ensure-profile.js');
  assert.match(
    ensureSrc,
    /\.select\([^)]*arena_avatar_url[^)]*\)/,
    'ensure-profile must select arena_avatar_url when loading existingProfile',
  );
  assert.match(
    ensureSrc,
    /needsArenaAvatarSync[\s\S]*DEFAULT_POKER_AVATAR_PERSISTED/,
    'ensure-profile must detect when arena_avatar_url is still null or DEFAULT_POKER_AVATAR_PERSISTED',
  );
  assert.match(
    ensureSrc,
    /\.\.\.\(needsArenaAvatarSync\s*\?\s*\{\s*arena_avatar_url:\s*chosenFreeAvatar\s*\}\s*:\s*\{\}\)/,
    'ensure-profile must persist healed arena_avatar_url to profiles',
  );
});

test('LAW 2: every OAuth and Magic-Link entry point passes signup_profile=1 so new users cannot bypass Step 2', () => {
  const loginSrc = readRepo('pages/auth/login.js');
  const cbIdx = loginSrc.indexOf('const callbackUrl = useCallback(');
  assert.ok(cbIdx > 0, 'login.js must define callbackUrl');
  const cbSlice = loginSrc.slice(cbIdx, cbIdx + 950);
  assert.match(
    cbSlice,
    /signup_profile=1/,
    'login.js callbackUrl must append signup_profile=1 for both OAuth and Magic Link callbacks',
  );
  assert.match(
    cbSlice,
    /signup_referral=\$\{encodeURIComponent\(inviteCode\)\}/,
    'login.js callbackUrl must forward active invite code as signup_referral',
  );
  assert.match(loginSrc, /emailRedirectTo:\s*callbackUrl\(\)/, 'login.js Magic Link must use callbackUrl()');
  assert.match(loginSrc, /redirectTo:\s*withAttributionNonce\(callbackUrl\(\),\s*attributionNonce\)/, 'login.js OAuth must use callbackUrl()');

  const quickSrc = readRepo('src/components/seo/SmarterQuickSignupSheet.jsx');
  const quickOAuthIdx = quickSrc.indexOf('supabase.auth.signInWithOAuth(');
  assert.ok(quickOAuthIdx > 0, 'SmarterQuickSignupSheet must call signInWithOAuth');
  const quickOAuthSlice = quickSrc.slice(Math.max(0, quickOAuthIdx - 500), quickOAuthIdx);
  assert.match(
    quickOAuthSlice,
    /cbParams\.set\(['"]signup_profile['"],\s*['"]1['"]\)/,
    'SmarterQuickSignupSheet OAuth must set signup_profile=1 so brand-new users complete Step 2',
  );
  assert.match(
    quickSrc,
    /signInWithOtp\(\{[\s\S]{0,200}shouldCreateUser:\s*false/,
    'SmarterQuickSignupSheet Magic Link must enforce shouldCreateUser: false (returning players only)',
  );
});

test('LAW 3: auto-confirm email signup defers reportSignupConversion until after club join, and complete-registration has metadata fallback + CAPI KingsClubJoined', async () => {
  const signupSrc = readRepo('pages/auth/signup.js');
  const deferIdx = signupSrc.indexOf('if (!authData.session)');
  const resolveIdx = signupSrc.indexOf('resolveSignupClubPath(session, rawRedirect)');
  const postJoinIdx = signupSrc.indexOf('accessToken: session?.access_token', resolveIdx);
  assert.ok(deferIdx > 0, 'signup.js must gate early reportSignupConversion behind if (!authData.session)');
  assert.ok(resolveIdx > deferIdx, 'resolveSignupClubPath must run after the early conversion gate');
  assert.ok(postJoinIdx > resolveIdx, 'signup.js must call reportSignupConversion AFTER resolveSignupClubPath completes for auto-confirmed sessions');

  // Source contract check on resolveAuthenticatedCapiCaller extracting clubInviteCode
  const capiSrc = readRepo('src/lib/meta/capiServer.mjs');
  assert.match(
    capiSrc,
    /const clubInviteCode = String\(meta\.club_invite_code \|\| appMeta\.signup_referral\?\.code \|\| ''\)\.trim\(\)\.toUpperCase\(\);/,
    'resolveAuthenticatedCapiCaller must extract normalized clubInviteCode from user_metadata or app_metadata.signup_referral',
  );
  assert.match(
    capiSrc,
    /\.\.\.\(clubInviteCode \? \{ clubInviteCode \} : \{\}\)/,
    'resolveAuthenticatedCapiCaller must return clubInviteCode on caller object when present',
  );

  const crSrc = readRepo('pages/api/meta/complete-registration.js');
  assert.match(
    crSrc,
    /attrRow\?\.code\s*\|\|\s*caller\.clubInviteCode/,
    'complete-registration must fall back to caller.clubInviteCode when club_invite_attributions is missing',
  );
  assert.match(
    crSrc,
    /\.from\(['"]club_invite_links['"]\)/,
    'complete-registration must resolve club_id and inviter_id from club_invite_links when fallback inviteCode is used',
  );
  assert.match(
    crSrc,
    /eventName:\s*['"]KingsClubJoined['"][\s\S]*eventId:\s*`kc_join_\$\{caller\.userId\}_25450`/,
    'complete-registration must fire deduplicated CAPI KingsClubJoined event for Kings Club signups',
  );
});

test('LAW 4: recordAndNotifyHostClubInviteSignup sets club_joined=true when player is in club_members', async () => {
  function buildMockDb({ memberExists }) {
    const upserts = [];
    const db = {
      from(table) {
        return {
          select() { return this; },
          eq() { return this; },
          maybeSingle: async () => {
            if (table === 'club_members') {
              return { data: memberExists ? { user_id: 'u-joined-1' } : null, error: null };
            }
            if (table === 'club_invite_ticket_queue') {
              return { data: null, error: null };
            }
            if (table === 'clubs') {
              return { data: { id: KINGS_CLUB_UUID, name: 'KINGS CLUB', club_id: 25450 }, error: null };
            }
            if (table === 'profiles') {
              return { data: { id: 'host-1', username: 'KingFish', full_name: 'Dan', email: 'host@example.com', phone: null }, error: null };
            }
            return { data: null, error: null };
          },
          upsert(payload) {
            upserts.push({ table, payload });
            return {
              select() { return this; },
              maybeSingle: async () => ({ data: { id: 'q-1', ...payload }, error: null }),
            };
          },
          update() {
            return { eq: async () => ({ error: null }) };
          },
          insert: async () => ({ error: null }),
        };
      },
    };
    return { db, upserts };
  }

  const joined = buildMockDb({ memberExists: true });
  await recordAndNotifyHostClubInviteSignup(joined.db, {
    userId: 'u-joined-1',
    email: 'joined@example.com',
    username: 'Rhonda508',
    inviteCode: 'ZG9YGMZ',
    clubId: KINGS_CLUB_UUID,
    inviterId: 'host-1',
    authMethod: 'email',
    sendEmail: async () => ({ ok: true }),
    sendSmsFn: async () => ({ ok: false }),
    notifyFn: async () => ({ ok: true }),
  });
  const joinedUpsert = joined.upserts.find((u) => u.table === 'club_invite_ticket_queue');
  assert.ok(joinedUpsert, 'must upsert into club_invite_ticket_queue');
  assert.equal(joinedUpsert.payload.club_joined, true, 'must record club_joined=true when club_members row exists');

  const notJoined = buildMockDb({ memberExists: false });
  await recordAndNotifyHostClubInviteSignup(notJoined.db, {
    userId: 'u-not-joined-2',
    email: 'pending@example.com',
    username: 'PendingPlayer',
    inviteCode: 'ZG9YGMZ',
    clubId: KINGS_CLUB_UUID,
    inviterId: 'host-1',
    authMethod: 'email',
    sendEmail: async () => ({ ok: true }),
    sendSmsFn: async () => ({ ok: false }),
    notifyFn: async () => ({ ok: true }),
  });
  const notJoinedUpsert = notJoined.upserts.find((u) => u.table === 'club_invite_ticket_queue');
  assert.ok(notJoinedUpsert, 'must still upsert into club_invite_ticket_queue');
  assert.equal(notJoinedUpsert.payload.club_joined, undefined, 'must not force club_joined=true when club_members row is absent');
});

test('LAW 5: notifyOwnerOfIndependentSignup suppresses false alerts for ANY club invite code (e.g. U6ZRLTH) and any attribution row', async () => {
  let alertSent = false;
  const mockDb = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        limit() { return Promise.resolve({ data: [], error: null }); },
        maybeSingle: async () => ({ data: null, error: null }),
        insert: async () => ({ error: null }),
      };
    },
  };

  // Case A: non-owner club invite code U6ZRLTH in user_metadata (exact ChubbyOne production bug)
  const resMeta = await notifyOwnerOfIndependentSignup(mockDb, {
    user: {
      id: 'u-chubby-1',
      email: 'chubby@example.com',
      user_metadata: { username: 'ChubbyOne', club_invite_code: 'U6ZRLTH' },
      app_metadata: {},
    },
    profile: { id: 'u-chubby-1', username: 'ChubbyOne', is_horse: false },
    includeAllOrganicSignups: true,
    sendEmail: async () => { alertSent = true; return { ok: true }; },
    notifyFn: async () => { alertSent = true; return { ok: true }; },
  });
  assert.equal(resMeta.alerted, false, 'non-owner club invite code U6ZRLTH must suppress independent user alert');
  assert.equal(alertSent, false, 'must not send email or push notification for club-invited signup');

  // Case B: club_invite_attributions row with another club's invite code
  const attrDb = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        limit() {
          if (table === 'club_invite_attributions') {
            return Promise.resolve({ data: [{ inviter_id: 'other-host-99', code: 'U6ZRLTH' }], error: null });
          }
          return Promise.resolve({ data: [], error: null });
        },
        maybeSingle: async () => ({ data: null, error: null }),
        insert: async () => ({ error: null }),
      };
    },
  };
  const resAttr = await notifyOwnerOfIndependentSignup(attrDb, {
    user: {
      id: 'u-attr-2',
      email: 'attr@example.com',
      user_metadata: { username: 'ClubPlayer2' },
      app_metadata: {},
    },
    profile: { id: 'u-attr-2', username: 'ClubPlayer2', is_horse: false },
    includeAllOrganicSignups: true,
    sendEmail: async () => { alertSent = true; return { ok: true }; },
    notifyFn: async () => { alertSent = true; return { ok: true }; },
  });
  assert.equal(resAttr.alerted, false, 'any club_invite_attributions row must suppress independent user alert');
  assert.equal(alertSent, false, 'must not send alert when club_invite_attributions has a code');
});

test('LAW 6: ensure-profile backfills null profiles.birth_year from verified adult auth metadata', () => {
  const ensureSrc = readRepo('pages/api/auth/ensure-profile.js');
  assert.match(
    ensureSrc,
    /backfillBirthYear[\s\S]*existingProfile\.birth_year\s*==\s*null[\s\S]*age_18_confirmed\s*===\s*true/,
    'ensure-profile must require null existing birth_year and explicit age_18_confirmed === true',
  );
  assert.match(
    ensureSrc,
    /\.\.\.\(backfillBirthYear\s*!=\s*null\s*\?\s*\{\s*birth_year:\s*backfillBirthYear\s*\}\s*:\s*\{\}\)/,
    'ensure-profile must write backfilled birth_year to profiles',
  );
  assert.match(
    ensureSrc,
    /existingProfile\.birth_year\s*=\s*backfillBirthYear/,
    'ensure-profile must update existingProfile.birth_year in memory so downstream attribution self-heal sees it',
  );
});

test('LAW 7: logged-out Step-2 recovery redirect preserves club invite query param', () => {
  const signupSrc = readRepo('pages/auth/signup.js');
  assert.match(
    signupSrc,
    /authSwitchHref\(['"]\/auth\/login['"],\s*\{\s*next:\s*socialNext,\s*\.\.\.\(rawRef\s*\?\s*\{\s*invite:\s*rawRef\s*\}\s*:\s*\{\}\)\s*\}\)/,
    'signup.js must forward signup_referral as invite when redirecting logged-out Step-2 visitors to /auth/login',
  );
});
