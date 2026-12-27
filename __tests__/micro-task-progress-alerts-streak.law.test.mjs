/**
 * LAW: started games show reachable progress, deadline reminders, opt-in
 * high-pay alerts, and a ledgered daily streak. Why each gap existed:
 * docs/changelog/2026-12-27-micro-task-progress-alerts-streak.md
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { publishedDeadlineDays, timeLeftWords, deadlineReminderDue, deadlineAtMs } from '../src/lib/offerwall/offerDeadline.mjs';
import { progressOf } from '../src/lib/offerwall/progressTracker.mjs';
import { isBigOffer, isWellRated, pickBigOffer, BIG_OFFER_MIN_DIAMONDS } from '../src/lib/offerwall/bigOfferAlerts.mjs';
import { computeStreak, payStreakBonuses, STREAK_DAILY } from '../src/lib/offerwall/streakBonus.mjs';
import { pickReminder } from '../src/lib/offerwall/taskReminders.mjs';
import { pushTypeAllowed } from '../src/lib/push/push-prefs.js';
import { gateDecision } from '../src/lib/push/push-gate.js';
import { readFileSync as readFixture } from 'node:fs';
import { join } from 'node:path';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

test('a deadline is only the window the partner published', () => {
  assert.equal(publishedDeadlineDays({ requirements: 'Complete all tasks within 30 days.' }), 30);
  assert.equal(publishedDeadlineDays({ requirements: 'Play and reach level 10.' }), 0);
  const started = '2026-12-01T18:00:00.000Z';
  const at = deadlineAtMs({ requirements: 'within 14 days' }, started);
  assert.equal(new Date(at).toISOString(), '2026-12-15T18:00:00.000Z');
  assert.equal(timeLeftWords(at, Date.parse('2026-12-14T18:00:00.000Z')), '1 Day Left');
  assert.equal(deadlineReminderDue(at, Date.parse('2026-12-14T18:00:00.000Z')), true);
  assert.equal(deadlineReminderDue(at, Date.parse('2026-12-10T18:00:00.000Z')), false);
});

test('progress counts only paid reachable milestones and never invents a deadline', () => {
  const progress = progressOf({
    startedAt: '2026-12-20T18:00:00.000Z',
    milestones: [
      { title: 'Collect 50 Coins.', payoutDiamonds: 40, paid: true },
      { title: 'Collect 500 Coins.', payoutDiamonds: 80, paid: false },
    ],
  }, { requirements: 'Relax and play.' }, Date.parse('2026-12-21T18:00:00.000Z'));
  assert.equal(progress.creditedDiamonds, 40);
  assert.equal(progress.paidMilestones, 1);
  assert.equal(progress.deadlineListed, false);
  assert.equal(progress.timeLeftWords, '');
});

test('a started task with a published deadline is reminded before that deadline', () => {
  const now = Date.parse('2026-12-26T23:30:00.000Z');
  const pick = pickReminder({
    userId: USER,
    now,
    env: { OFFERWALLGG_PUBLIC_KEY: 'k', OFFERWALLGG_SECRET_KEY: 's', OFFERWALLGG_PLACEMENT_ID: 'p' },
    ledgerRows: [],
    activityRows: [{
      provider: 'offerwallgg', offer_id: 'timed', event: 'start', title: 'Timed Game',
      category: 'games', created_at: '2026-12-12T23:30:00.000Z',
    }],
    catalogRows: [{
      id: 'offerwallgg:timed', provider: 'offerwallgg', offer_id: 'timed', title: 'Timed Game',
      description: 'Complete all tasks within 15 days.', requirements: 'Complete all tasks within 15 days.',
      category: 'games', devices: ['android'], geo: ['US'], payout_diamonds: 200, payout_usd: 2,
      milestones: [{ id: '1', title: 'Install and open.', payoutDiamonds: 200 }],
      tracking_url: 'https://offerwall.gg/click/timed?userId={USER_ID}', status: 'live', hidden_reason: '',
    }],
  });
  assert.ok(pick);
  assert.match(pick.title, /Left/);
  assert.match(pick.body, /Deadline/);
});

test('high-pay alerts stay off until the player opts in, and unrated cheap offers never qualify', () => {
  assert.equal(pushTypeAllowed(null, 'micro_task_big_offer'), false);
  assert.equal(pushTypeAllowed({}, 'micro_task_big_offer'), false);
  assert.equal(pushTypeAllowed({ micro_task_big_offer: true }, 'micro_task_big_offer'), true);
  assert.equal(gateDecision({ prefs: null }, 'micro_task_big_offer', { now: new Date('2026-12-26T23:30:00Z') }).allowed, false);

  const now = Date.parse('2026-12-27T06:00:00Z');
  const catalog = JSON.parse(readFixture(join(process.cwd(), '__tests__/fixtures/priority-micro-task-catalog.json'), 'utf8'));
  const reviewed = catalog.find((row) => row.id === 'offerwallgg:97');
  const base = {
    ...reviewed,
    first_seen_at: '2026-12-26T06:00:00Z',
    measured_success_rate: 0.6,
  };
  assert.equal(isWellRated(base, { playerRatingsCount: 0 }), true);
  assert.equal(isWellRated({ ...base, measured_success_rate: null }, { playerRatingsCount: 0 }), false);
  assert.equal(isWellRated(base, { rating: 4.2, playerRatingsCount: 3 }), true);
  assert.equal(isWellRated(base, { rating: 3.1, playerRatingsCount: 5 }), false);
  assert.ok(BIG_OFFER_MIN_DIAMONDS >= 1000);
  assert.equal(isBigOffer({ ...base, payout_diamonds: 90, measured_success_rate: 0.9 }, { now }), false);
});

test('a screen-out never extends a streak, and a fraud-flagged credit does not count', () => {
  const now = Date.parse('2026-12-24T18:00:00Z');
  const paid = { kind: 'credit', status: 'credited', created_at: '2026-12-24T18:00:00Z' };
  const screened = { kind: 'screenout', status: 'screened_out', created_at: '2026-12-23T18:00:00Z' };
  const fraud = { kind: 'credit', status: 'credited', created_at: '2026-12-23T18:00:00Z', fraud_flags: ['velocity'] };
  assert.equal(computeStreak([paid, screened], now).currentDays, 1);
  assert.equal(computeStreak([paid, fraud], now).currentDays, 1);
});

test('the daily streak is capped, ledgered, and paid only from verified credits', async () => {
  const now = Date.parse('2026-12-24T18:00:00Z');
  const rows = [18, 19, 20, 21, 22, 23, 24].map((day) => ({
    kind: 'credit', status: 'credited', created_at: `2026-12-${day}T18:00:00Z`,
  }));
  const inserts = [];
  const calls = [];
  const chain = {
    _kind: 'credit',
    select() { return chain; },
    eq(column, value) { if (column === 'kind') chain._kind = value; return chain; },
    in() { return chain; },
    gte() { return chain; },
    order() { return chain; },
    limit: async () => ({ data: chain._kind === 'streak_bonus' ? [] : rows, error: null }),
    insert: async (row) => { inserts.push(row); return { error: null }; },
  };
  const db = {
    from: () => chain,
    rpc: async (_name, args) => { calls.push(args); return { data: { success: true, awarded: args.p_action_key === STREAK_DAILY.actionKey ? 5 : 1 }, error: null }; },
  };
  await payStreakBonuses(db, { userId: USER, now });
  assert.equal(calls[0].p_action_key, 'micro_task_streak_day');
  assert.ok(inserts.every((row) => row.kind === 'streak_bonus'));
  assert.match(read('supabase/migrations/20261227120000_micro_task_progress_alerts_and_daily_streak.sql'), /streak_bonus/);
  assert.equal(
    read('supabase/migrations/20261227120000_micro_task_progress_alerts_and_daily_streak.sql'),
    read('__tests__/fixtures/20261227120000_micro_task_progress_alerts_and_daily_streak.sql'),
  );
  assert.match(read('src/config/diamondRewards.js'), /micro_task_streak_day:/);
  assert.doesNotMatch(read('src/lib/offerwall/bigOfferAlerts.mjs'), /\.from\('micro_task_offer_alerts'\)/);
  assert.match(read('src/lib/offerwall/bigOfferAlerts.mjs'), /\.from\('notifications'\)/);
  assert.match(read('src/lib/offerwall/engine/sync.mjs'), /runBigOfferAlerts/);
  assert.match(read('src/lib/offerwall/engine/refresh.mjs'), /runBigOfferAlerts/);
  assert.match(read('src/components/diamond-store/TaskProgress.jsx'), /timeLeftWords/);
  assert.match(read('pages/api/offerwall/feed.js'), /bigOfferOptIn/);
  assert.doesNotMatch(read('pages/api/cron/micro-task-sync.js'), /big-offer/);
  assert.doesNotMatch(read('vercel.json'), /big-offer|micro-task-progress/);
});

test('unreachable milestones stay off the progress card', () => {
  const feed = read('src/lib/offerwall/feed/aggregate.mjs');
  assert.match(feed, /withProgress/);
  assert.match(feed, /hiddenMilestonesOf/);
  assert.match(read('src/lib/offerwall/reviewedTasks.mjs'), /KEEP_MILESTONES/);
});
