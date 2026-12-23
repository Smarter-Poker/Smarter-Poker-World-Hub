/**
 * Law: Kings Club invite conversion & identity hardening (Dan, 2026-12-19).
 *
 * Permanently guards every root cause fixed across:
 *   1. Poker Alias + Avatar requirement before joining Kings Club (no placeholder
 *      `Player95c2123d1` joins or host alerts prior to Step 2 completion).
 *   2. Step 2 Avatar Picker + Geo-Prefilled City/State chip + 6-digit OTP auto-submit.
 *   3. Meta IAB escape copy URL preserving invite code + UTMs while stripping PII.
 *   4. Existing-account email/password /auth/login?invite=... auto-join (gated behind !step2Pending).
 *   5. /hub/verify-phone Route A prefilled phone one-tap cue (never auto-sends).
 *   6. Hub Step-2 Resume Nudge + bounded idempotent Step-2 abandonment recovery email.
 *   7. Deduplicated server-side Meta CAPI `KingsClubJoined` event + canary clubNumber=25450 check.
 *   8. Safe idempotent attribution self-heal in ensure-profile (only after Step 2 birth_year + real alias).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SIGNUP_AVATAR_OPTIONS,
  isPlaceholderPlayerUsername,
  isValidSignupAvatarUrl,
  sanitizeSignupAvatarUrl,
} from '../src/lib/signupAvatars.mjs';
import { socialProfileValues } from '../src/lib/signupProfileDetails.mjs';
import { buildEscapeSignupUrl } from '../src/lib/signupEscapeUrl.mjs';
import {
  buildStep2RecoveryEmail,
  isEligibleForStep2Recovery,
  runStep2AbandonmentRecovery,
} from '../src/lib/acquisition/step2Recovery.mjs';
import { META_ACTIVATION_EVENTS } from '../src/lib/meta/conversionsApi.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Law A: Step 2 avatar options all exist on disk in public/avatars/free and strictly reject unsafe schemes', () => {
  assert.ok(SIGNUP_AVATAR_OPTIONS.length >= 12);
  for (const opt of SIGNUP_AVATAR_OPTIONS) {
    assert.equal(isValidSignupAvatarUrl(opt.url), true, `avatar option must pass validator: ${opt.url}`);
    const abs = path.join(ROOT, 'public', opt.url.replace(/^\//, ''));
    assert.equal(fs.existsSync(abs), true, `avatar asset must exist on disk: ${opt.url}`);
  }
  // A signup Poker Avatar is library art only (2026-12-22): no https URL of any host.
  for (const bad of ['https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/avatars/a.jpg', 'https://lh3.googleusercontent.com/a/ACg8ocX=s96-c', 'javascript:alert(1)', 'data:image/svg+xml,<svg/>', 'http://evil.test/a.png', '//evil.test/a.png', '/avatars/free/../../etc/passwd', '/avatars/free/bad name.webp']) {
    assert.equal(isValidSignupAvatarUrl(bad), false, `must reject unsafe avatar URL: ${bad}`);
    assert.equal(sanitizeSignupAvatarUrl(bad), null);
  }
  assert.equal(isPlaceholderPlayerUsername('Player95c2123d1'), true);
  assert.equal(isPlaceholderPlayerUsername('Player6d12dbd25'), true);
  assert.equal(isPlaceholderPlayerUsername('KingFish'), false);
  assert.equal(isPlaceholderPlayerUsername('RiverShark99'), false);
});

test('Law B: socialProfileValues persists the chosen avatarUrl as the Poker Avatar, leaves the social photo alone, and rejects invalid schemes', () => {
  const base = {
    birthMonth: '04',
    birthYear: '1990',
    city: 'Austin',
    state: 'TX',
    outsideUs: false,
    pokerAlias: 'RiverShark99',
    ageConfirmed: true,
  };
  const withAvatar = socialProfileValues({ ...base, avatarUrl: '/avatars/free/shark.webp' });
  assert.equal(withAvatar.error, undefined);
  assert.equal('avatar_url' in withAvatar.profile, false, 'the social profile photo is not overwritten');
  assert.equal(withAvatar.profile.arena_avatar_url, '/avatars/free/shark.webp');
  assert.equal('avatar_url' in withAvatar.metadata, false);
  assert.equal(withAvatar.metadata.arena_avatar_url, '/avatars/free/shark.webp');

  const badAvatar = socialProfileValues({ ...base, avatarUrl: 'javascript:alert(1)' });
  assert.match(badAvatar.error, /Valid Poker Avatar/);

  // Backwards compatibility when legacy callers omit avatarUrl
  const omitted = socialProfileValues(base);
  assert.equal(omitted.error, undefined);
  assert.equal(omitted.profile.avatar_url, undefined);
  assert.equal(omitted.profile.arena_avatar_url, undefined);
});

test('Law C: buildEscapeSignupUrl preserves invite code and non-PII UTM params while stripping PII', () => {
  const out = buildEscapeSignupUrl(
    'https://smarter.poker/auth/signup?invite=ZG9YGMZ&utm_source=fb&utm_medium=paid&utm_campaign=kings_q4&fn=Jane&email=jane@example.com&phone=5125550100',
    { inviteCode: 'ZG9YGMZ' }
  );
  assert.equal(out, 'https://smarter.poker/i/ZG9YGMZ?utm_source=fb&utm_medium=paid&utm_campaign=kings_q4');
  assert.doesNotMatch(out, /jane|example\.com|5125550100|fn=|email=|phone=/i);
});

test('Law D: Step-2 abandonment recovery targets only 20m-48h pending club-invited humans and stamps idempotently before sending', async () => {
  const now = Date.parse('2026-12-20T06:00:00Z');
  const eligibleUser = {
    id: 'u-step2-stuck',
    email: 'lead@gmail.com',
    created_at: new Date(now - 30 * 60 * 1000).toISOString(),
    app_metadata: {
      provider: 'facebook',
      signup_profile_details_pending: true,
      signup_referral: { code: 'ZG9YGMZ', kind: 'club', clubName: 'KINGS CLUB', clubNumber: '25450', inviterName: 'Dan Bekavac' },
    },
    user_metadata: { first_name: 'Glenn', club_invite_code: 'ZG9YGMZ' },
  };
  const tooYoung = { ...eligibleUser, id: 'u-young', created_at: new Date(now - 5 * 60 * 1000).toISOString() };
  const completed = { ...eligibleUser, id: 'u-done', app_metadata: { ...eligibleUser.app_metadata, signup_profile_details_completed: true } };
  const probe = { ...eligibleUser, id: 'u-probe', email: 'qa@probe.smarter.poker' };

  assert.equal(isEligibleForStep2Recovery(eligibleUser, now), true);
  assert.equal(isEligibleForStep2Recovery(tooYoung, now), false);
  assert.equal(isEligibleForStep2Recovery(completed, now), false);
  assert.equal(isEligibleForStep2Recovery(probe, now), false);

  const emailDoc = buildStep2RecoveryEmail(eligibleUser);
  assert.match(emailDoc.subject, /KINGS CLUB/);
  assert.match(emailDoc.resumeUrl, /\/auth\/signup\?profile=social&signup_referral=ZG9YGMZ/);

  const sent = [];
  const stamped = [];
  const fakeSb = {
    auth: {
      admin: {
        listUsers: async ({ page }) => ({ data: { users: page === 1 ? [eligibleUser, tooYoung, completed, probe] : [] }, error: null }),
        updateUserById: async (id, patch) => {
          stamped.push({ id, at: patch.user_metadata.step2_recovery_email_sent_at });
          eligibleUser.user_metadata.step2_recovery_email_sent_at = patch.user_metadata.step2_recovery_email_sent_at;
          return { error: null };
        },
      },
    },
  };
  const first = await runStep2AbandonmentRecovery(fakeSb, {
    sendEmail: async (msg) => { sent.push(msg); },
    nowMs: now,
  });
  assert.equal(first.sent, 1);
  assert.equal(stamped.length, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'lead@gmail.com');

  // Second run is a complete no-op because step2_recovery_email_sent_at was stamped first
  const second = await runStep2AbandonmentRecovery(fakeSb, {
    sendEmail: async (msg) => { sent.push(msg); },
    nowMs: now,
  });
  assert.equal(second.sent, 0);
  assert.equal(sent.length, 1);
});

test('Law E: all UI/API/cron wiring for avatar picker, geo chip, OTP auto-submit, login auto-join, verify-phone cue, hub nudge, CAPI KingsClubJoined, self-heal, and canary is intact', () => {
  const signup = read('pages/auth/signup.js');
  assert.match(signup, /data-testid="signup-avatar-picker"/);
  assert.match(signup, /data-testid="step2-geo-chip"/);
  assert.match(signup, /lastAutoSubmittedCodeRef/);
  assert.match(signup, /buildEscapeSignupUrl\(/);
  assert.match(signup, /avatarUrl: formData\.avatarUrl/);
  assert.match(signup, /avatar_url: formData\.avatarUrl/);

  const login = read('pages/auth/login.js');
  assert.match(login, /signup_profile_details_pending !== true/);
  assert.match(login, /autoJoinInvitedClub\(accessToken,/);
  assert.match(login, /clubInviteDestRef\.current/);

  const verifyPhone = read('pages/hub/verify-phone.js');
  assert.match(verifyPhone, /data-testid="verify-phone-prefilled-note"/);

  const nudge = read('src/components/hub/WelcomePackageNudge.jsx');
  assert.match(nudge, /step2Pending/);
  assert.match(nudge, /\/auth\/signup\?profile=social/);
  const hub = read('pages/hub/index.js');
  assert.match(hub, /step2Pending=/);

  assert.equal(META_ACTIVATION_EVENTS.has('KingsClubJoined'), true);
  assert.match(read('pages/api/profile/signup-details.js'), /eventName: 'KingsClubJoined'/);
  assert.match(read('pages/api/club-arena/join-club.js'), /eventName: 'KingsClubJoined'/);

  const ensureProfile = read('pages/api/auth/ensure-profile.js');
  assert.match(ensureProfile, /existingProfile\.birth_year != null/);
  assert.match(ensureProfile, /!isPlaceholderPlayerUsername\(existingProfile\.username\)/);

  const cron = read('pages/api/cron/signup-welcome-back.js');
  assert.match(cron, /runStep2AbandonmentRecovery\(/);

  const canary = read('src/lib/meta/oauthCanary.mjs');
  assert.match(canary, /invite_resolve_wrong_club_number/);
});
