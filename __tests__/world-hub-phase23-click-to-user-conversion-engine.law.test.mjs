import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  recordFirstTouch,
  firstTouchMetadata,
} from '../src/lib/acquisition/firstTouch.mjs';
import {
  isRealHumanSignup,
  isIndependentNonClubUser,
  isOwnerSignupAlertEligible,
  buildOwnerAlertSummary,
  notifyOwnerOfIndependentSignup,
  OWNER_USER_ID,
} from '../src/lib/acquisition/ownerNewUserAlert.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function fakeWindow(pathname, referrer = '') {
  const store = new Map();
  return {
    location: { search: '', pathname },
    document: { referrer },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
}

test('Phase 23: firstTouch captures dark-social landing paths for /hub/poker-academy, /daily-tournaments/*, /es/*, and /pt/*', () => {
  const t0 = Date.parse('2026-12-14T18:00:00Z');
  for (const p of [
    '/hub/poker-academy',
    '/daily-tournaments/nevada/las-vegas',
    '/es/poker-academy',
    '/pt/poker-academy',
  ]) {
    const w = fakeWindow(p, '');
    recordFirstTouch(w, t0);
    const meta = firstTouchMetadata(w, t0 + 1000);
    assert.equal(meta.acquisition_landing_path, p, `firstTouch must capture ${p} without referrer`);
  }
});

test('Phase 23: ownerNewUserAlert filters probes/horses/owner-link/club-members and alerts on independent non-club humans idempotently', async () => {
  // Synthetic probe -> excluded
  assert.equal(
    isRealHumanSignup({ id: 'p1', email: 'test@example.invalid', user_metadata: { username: 'PostDeploy123' } }),
    false
  );
  // Owner referral link -> excluded
  assert.equal(
    isIndependentNonClubUser({
      id: 'u-ref',
      email: 'player@gmail.com',
      user_metadata: { referral_player_number: '1' },
    }),
    false
  );
  // Club invite -> excluded
  assert.equal(
    isIndependentNonClubUser({
      id: 'u-club',
      email: 'player2@gmail.com',
      user_metadata: { club_invite_code: 'ABC1234' },
    }),
    false
  );
  // Already in a club -> excluded
  assert.equal(
    isIndependentNonClubUser(
      { id: 'u-member', email: 'player3@gmail.com', user_metadata: {} },
      { inClub: true }
    ),
    false
  );

  // Independent real human organic user -> INCLUDED & ALERTED
  const organicUser = {
    id: 'u-organic-1',
    email: 'realplayer@gmail.com',
    app_metadata: { provider: 'google' },
    user_metadata: {
      username: 'VegasGrinder99',
      acquisition_utm_source: 'google',
      acquisition_utm_medium: 'organic',
      acquisition_landing_path: '/daily-tournaments/nevada/las-vegas',
      unlock_key: 'daily-tournament-alert',
    },
  };
  assert.equal(isIndependentNonClubUser(organicUser, { inClub: false }), true);
  const summary = buildOwnerAlertSummary(organicUser);
  assert.ok(summary.title.includes('VegasGrinder99'));
  assert.ok(summary.body.includes('/daily-tournaments/nevada/las-vegas'));

  let pushedTo = null;
  let emailedTo = null;
  let stampedMeta = null;
  const fakeSb = {
    auth: {
      admin: {
        updateUserById: async (_id, payload) => {
          stampedMeta = payload.user_metadata;
          return { data: {}, error: null };
        },
      },
    },
  };
  const res = await notifyOwnerOfIndependentSignup(fakeSb, organicUser, {
    inClub: false,
    notifyFn: async (_sb, args) => {
      pushedTo = args.userId;
      return { ok: true };
    },
    sendEmail: async (args) => {
      emailedTo = args.to;
      return { ok: true };
    },
  });
  assert.equal(res.alerted, true);
  assert.equal(pushedTo, OWNER_USER_ID);
  assert.ok(emailedTo);
  assert.ok(stampedMeta?.owner_organic_alert_sent_at);

  // Second call with stamped metadata -> idempotent no-op
  const res2 = await notifyOwnerOfIndependentSignup(
    fakeSb,
    { ...organicUser, user_metadata: stampedMeta },
    { inClub: false }
  );
  assert.equal(res2.alerted, false);
  assert.equal(res2.reason, 'already_alerted');
});

test('Phase 23: GOAT Spot Quiz, Schedule Alert Bars, Google One Tap on / and Academy, and Owner Alert wiring exist', () => {
  assert.ok(read('pages/learn/best-poker-players.js').includes('SmarterGoatBraceletSpotQuiz'));
  assert.ok(read('pages/poker-series/2027/[slug].js').includes('SmarterScheduleAlertBar'));
  assert.ok(read('pages/daily-tournaments/[state].js').includes('SmarterScheduleAlertBar'));
  assert.ok(read('pages/daily-tournaments/[state]/[city].js').includes('SmarterScheduleAlertBar'));
  assert.ok(read('src/components/seo/GuestConversionBar.jsx').includes("currentPath === '/hub/poker-academy'"));
  assert.ok(read('src/components/seo/SmarterEngagedConversionPrompt.jsx').includes('scroll-reversal'));
  assert.ok(read('pages/api/auth/ensure-profile.js').includes('notifyOwnerOfIndependentSignup'));
});

test('Owner signup alert fires on existingProfile branch, covers organic club auto-joiners and Facebook OAuth without email, and keeps PushContext on /push/ scope', async () => {
  // Real Facebook OAuth user with empty email and organic club membership (no owner invite)
  const fbUser = {
    id: 'u-fb-organic',
    email: '',
    app_metadata: { provider: 'facebook' },
    user_metadata: { username: 'Legend' },
  };
  assert.equal(isRealHumanSignup(fbUser), true);
  assert.equal(isOwnerSignupAlertEligible(fbUser, { ownerInvited: false }), true);
  // Email provider with empty email still rejected; .smarter.poker probes rejected
  assert.equal(isRealHumanSignup({ id: 'u-no-email', email: '', app_metadata: { provider: 'email' } }), false);
  assert.equal(isRealHumanSignup({ id: 'u-probe-sub', email: 'vip-menu@probe.smarter.poker', user_metadata: { username: 'VipMenuQA' } }), false);
  assert.equal(isRealHumanSignup({ id: 'u-cert', email: 'real@gmail.com', user_metadata: { username: 'Certmiss2d3' } }), false);
  // Owner-invited club member is skipped so club_invite_joined does not double-alert
  assert.equal(isOwnerSignupAlertEligible(fbUser, { ownerInvited: true }), false);

  const pushed = [];
  const fakeSb = {
    from: () => ({
      select: () => ({
        eq: () => ({
          limit: async () => ({ data: [{ club_id: 'kings-club', invited_by: null }], error: null }),
        }),
      }),
    }),
    auth: {
      admin: {
        updateUserById: async () => ({ data: {}, error: null }),
      },
    },
  };
  const res = await notifyOwnerOfIndependentSignup(fakeSb, fbUser, {
    includeAllOrganicSignups: true,
    notifyFn: async (_sb, args) => {
      pushed.push(args);
      return { ok: true };
    },
    sendEmail: async () => ({ ok: true }),
  });
  assert.equal(res.alerted, true);
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].userId, OWNER_USER_ID);
  assert.equal(pushed[0].withPush, true);
  assert.match(pushed[0].title, /^New Signup: Legend/);

  // ensure-profile must run the alert in the existingProfile branch (DB trigger handle_new_user
  // already inserts public.profiles synchronously before ensure-profile is called).
  const ensureSrc = read('pages/api/auth/ensure-profile.js');
  const existingBranchStart = ensureSrc.indexOf('if (existingProfile)');
  const existingBranchEnd = ensureSrc.indexOf("status: 'EXISTS'");
  assert.ok(existingBranchStart > 0 && existingBranchEnd > existingBranchStart);
  const existingBranch = ensureSrc.slice(existingBranchStart, existingBranchEnd);
  assert.ok(existingBranch.includes('notifyOwnerOfIndependentSignup'));
  assert.ok(existingBranch.includes('includeAllOrganicSignups: true'));

  // PushContext must read the dedicated /push/ worker via push-client, not root navigator.serviceWorker.ready
  const ctxSrc = read('src/contexts/PushContext.jsx');
  assert.ok(ctxSrc.includes('getLocalSubscriptionEndpoint'));
  assert.ok(!ctxSrc.includes('navigator.serviceWorker.ready'));
});
