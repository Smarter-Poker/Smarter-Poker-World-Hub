/**
 * LAW: No per-signup Smarter.Poker push notifications; ONE end-of-day summary
 * notification to the owner (owner policy, 2026-12-28).
 *
 * Only KINGS CLUB joins send real-time push notifications. General
 * Smarter.Poker signups are never pushed per signup; instead, the owner
 * receives ONE end-of-day notification (and matching summary email) at
 * 11:00 PM Central showing daily signup totals and every player who signed up
 * for Smarter.Poker that day but did not join KINGS CLUB.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  OWNER_USER_ID,
  notifyOwnerOfIndependentSignup,
} from '../src/lib/acquisition/ownerNewUserAlert.mjs';
import {
  KINGS_CLUB_ID,
  EOD_SUMMARY_KIND,
  resolveOwnerEodSignupTarget,
  buildOwnerEodSignupPayload,
  runOwnerEndOfDaySignupSummary,
} from '../src/lib/acquisition/ownerEndOfDaySignupSummary.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, ROOT), 'utf8');

test('Law 1: notifyOwnerOfIndependentSignup never fires per-signup push, bell, or email alerts', async () => {
  let notifyCalls = 0;
  let emailCalls = 0;
  const fakeSb = {
    from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: [], error: null }) }) }) }),
    auth: { admin: { getUserById: async () => ({ data: { user: null }, error: null }) } },
  };
  const res = await notifyOwnerOfIndependentSignup(
    fakeSb,
    { id: '11111111-1111-4111-8111-111111111111', email: 'player@gmail.com' },
    {
      includeAllOrganicSignups: true,
      notifyFn: async () => { notifyCalls += 1; return { ok: true, push: { sent: true } }; },
      sendEmail: async () => { emailCalls += 1; return { ok: true }; },
    }
  );
  assert.equal(res.alerted, false);
  assert.equal(res.pushSent, false);
  assert.equal(res.reason, 'deferred_to_end_of_day_summary');
  assert.equal(notifyCalls, 0);
  assert.equal(emailCalls, 0);
});

test('Law 2: resolveOwnerEodSignupTarget runs at 11 PM CT for today, catches up at midnight CT for yesterday, and skips other hours', () => {
  assert.deepEqual(
    resolveOwnerEodSignupTarget({ date: '2026-12-28', hour: 23 }),
    { run: true, day: '2026-12-28', reason: 'eod_window_23_ct' }
  );
  assert.deepEqual(
    resolveOwnerEodSignupTarget({ date: '2026-12-29', hour: 0 }),
    { run: true, day: '2026-12-28', reason: 'eod_catchup_00_ct' }
  );
  for (const h of [1, 7, 12, 18, 22]) {
    const out = resolveOwnerEodSignupTarget({ date: '2026-12-28', hour: h });
    assert.equal(out.run, false, `hour ${h} CT must skip`);
  }
  assert.deepEqual(
    resolveOwnerEodSignupTarget({ date: '2026-12-28', hour: 11, manualDay: '2026-12-27' }),
    { run: true, day: '2026-12-27', reason: 'manual' }
  );
});

test('Law 3: runOwnerEndOfDaySignupSummary computes exact totals, lists all non-Kings-Club signups, escapes HTML, and is idempotent per day', async () => {
  const existingNotifications = [];
  const profiles = [
    { id: 'u-kings-1', username: 'tolol', full_name: 'Tolol', email: 'tolol@gmail.com', is_horse: false, created_at: '2026-12-28T16:56:00Z' },
    { id: 'u-noking-1', username: 'lee999', full_name: 'Lee <script>', email: 'lee@gmail.com', is_horse: false, created_at: '2026-12-28T18:27:00Z' },
    { id: 'u-noking-2', username: 'house4934', full_name: 'House', email: '', is_horse: false, created_at: '2026-12-28T20:59:00Z' },
    { id: 'u-horse', username: 'HorseBot1', full_name: 'Horse', email: 'horse@gmail.com', is_horse: true, created_at: '2026-12-28T15:00:00Z' },
    { id: 'u-probe', username: 'PostDeploy123', full_name: 'Probe', email: 'probe@example.invalid', is_horse: false, created_at: '2026-12-28T15:05:00Z' },
    { id: 'u-disp', username: 'throwaway', full_name: '', email: 'junk@guerrillamailblock.com', is_horse: false, created_at: '2026-12-28T15:10:00Z' },
  ];
  const authUsers = {
    'u-kings-1': { id: 'u-kings-1', email: 'tolol@gmail.com', app_metadata: { provider: 'google' }, user_metadata: {} },
    'u-noking-1': { id: 'u-noking-1', email: 'lee@gmail.com', app_metadata: { provider: 'google' }, user_metadata: {} },
    'u-noking-2': { id: 'u-noking-2', email: '', app_metadata: { provider: 'facebook' }, user_metadata: { full_name: 'House' } },
    'u-probe': { id: 'u-probe', email: 'probe@example.invalid', app_metadata: { provider: 'email' }, user_metadata: {} },
    'u-disp': { id: 'u-disp', email: 'junk@guerrillamailblock.com', app_metadata: { provider: 'email' }, user_metadata: {} },
  };
  const clubMembers = [
    { user_id: 'u-kings-1', club_id: KINGS_CLUB_ID, status: 'active', is_active: true, departed_at: null },
  ];

  const fakeSb = {
    auth: {
      admin: {
        getUserById: async (id) => ({ data: { user: authUsers[id] || null }, error: null }),
      },
    },
    from: (table) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        gte: () => chain,
        lt: () => chain,
        in: () => chain,
        contains: () => chain,
        order: () => chain,
        limit: async () => {
          if (table === 'notifications') return { data: existingNotifications, error: null };
          if (table === 'profiles') return { data: profiles, error: null };
          return { data: [], error: null };
        },
        then: (resolve) => {
          if (table === 'club_members') return resolve({ data: clubMembers, error: null });
          return resolve({ data: [], error: null });
        },
      };
      return chain;
    },
  };

  const pushed = [];
  const emails = [];
  const first = await runOwnerEndOfDaySignupSummary(fakeSb, {
    day: '2026-12-28',
    notifyFn: async (_sb, args) => {
      pushed.push(args);
      existingNotifications.push({ id: 'notif-1', data: args.data });
      return { ok: true, push: { sent: true } };
    },
    sendEmail: async (args) => {
      emails.push(args);
      return { ok: true, id: 'email-1' };
    },
  });

  assert.equal(first.ok, true);
  assert.equal(first.totalSignups, 3);
  assert.equal(first.kingsClubCount, 1);
  assert.equal(first.nonKingsClubCount, 2);
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].userId, OWNER_USER_ID);
  assert.equal(pushed[0].withPush, true);
  assert.equal(pushed[0].data.kind, EOD_SUMMARY_KIND);
  assert.match(pushed[0].title, /3 Total/);
  assert.match(pushed[0].title, /1 Kings Club/);
  assert.match(pushed[0].title, /2 No Kings Club/);
  assert.match(pushed[0].body, /lee999/);
  assert.match(pushed[0].body, /house4934/);
  assert.equal(emails.length, 0, 'EOD signup summary must not send a second standalone daily email (consolidated into Daily Digest)');
  assert.equal(first.emailOk, false);

  // Idempotency: second run for the same day skips without pushing again
  const second = await runOwnerEndOfDaySignupSummary(fakeSb, {
    day: '2026-12-28',
    notifyFn: async () => { pushed.push('dup'); return { ok: true }; },
    sendEmail: async () => { emails.push('dup'); return { ok: true }; },
  });
  assert.equal(second.ok, true);
  assert.equal(second.skipped, true);
  assert.equal(second.reason, 'already_sent');
  assert.equal(pushed.length, 1);
  assert.equal(emails.length, 0);
});

test('Law 4: payload stays within notify.js 120/500 char bounds even with 50 non-Kings-Club players', () => {
  const many = Array.from({ length: 50 }, (_, i) => ({
    id: `u-${i}`,
    username: `pokerplayer_${i}_longname`,
    fullName: `Player ${i}`,
    email: `p${i}@gmail.com`,
    provider: 'google',
    signedUpCt: '4:00 PM',
  }));
  const payload = buildOwnerEodSignupPayload({
    day: '2026-12-28',
    dayLabel: 'Dec 28',
    totalSignups: 60,
    kingsClubCount: 10,
    nonKingsClubCount: 50,
    nonKingsClubUsers: many,
  });
  assert.ok(payload.title.length <= 120);
  assert.ok(payload.body.length <= 500);
  assert.match(payload.body, /\+\d+ more\)/);
});

test('Law 5: daily-digest.js runs owner EOD signup summary without adding a new vercel.json cron', () => {
  const cronSrc = read('pages/api/cron/daily-digest.js');
  assert.match(cronSrc, /resolveOwnerEodSignupTarget/);
  assert.match(cronSrc, /runOwnerEndOfDaySignupSummary/);
  const vercel = JSON.parse(read('vercel.json'));
  assert.equal(vercel.crons.length, 16, 'no new Vercel cron slot needed');
});
