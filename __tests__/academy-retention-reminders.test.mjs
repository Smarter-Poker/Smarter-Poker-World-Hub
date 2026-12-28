/**
 * Poker Academy retention reminders.
 *
 * Covers the pure selection and copy (src/lib/academy/retentionReminders.mjs),
 * the bounded runner against an in-memory database
 * (src/lib/academy/retentionReminderRunner.mjs), and the wiring into the
 * existing hourly job, which must stay the only scheduled trigger.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  ACADEMY_MISTAKE_VAULT_URL,
  ACADEMY_REMINDER_TYPE,
  ACADEMY_REMINDER_URL,
  DEFAULT_RUN_CAP,
  academyDateString,
  buildReminderMessage,
  isReminderWindow,
  remindedUserIds,
  resolveReminderUrl,
  selectAcademyReminders,
  streakEndsTonight,
} from '../src/lib/academy/retentionReminders.mjs';
import {
  ID_CHUNK,
  runAcademyRetentionReminders,
} from '../src/lib/academy/retentionReminderRunner.mjs';
import { PUSH_TYPES, eventToTypeKey } from '../src/lib/push/push-prefs.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// 19:17 America/Chicago on Friday 2026-12-04 (CST, UTC-6).
const NOW = new Date('2026-12-05T01:17:00Z');
const TODAY = '2026-12-04';
const YESTERDAY = '2026-12-03';
const TWO_DAYS_AGO = '2026-12-02';

const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const enrollment = (n, over = {}) => ({
  user_id: uid(n),
  streak_days: 4,
  streak_shields: 0,
  last_activity_date: YESTERDAY,
  graduated_at: null,
  ...over,
});
const dueCard = (n, over = {}) => ({
  user_id: uid(n),
  next_review_at: '2026-12-04T12:00:00Z',
  mastered_at: null,
  ...over,
});
const select = (input) => selectAcademyReminders({ now: NOW, ...input });
const subscribed = (...ns) => new Set(ns.map(uid));

test('the Academy day is the America/Chicago calendar the streak engine uses', () => {
  assert.equal(academyDateString(NOW), TODAY);
  assert.equal(academyDateString(new Date('2026-12-05T06:00:00Z')), '2026-12-05');
});

test('a streak that ends tonight is selected', () => {
  const out = select({ enrollments: [enrollment(1)], dueRows: [], subscribedUserIds: subscribed(1) });
  assert.equal(out.reminders.length, 1);
  const [r] = out.reminders;
  assert.equal(r.userId, uid(1));
  assert.equal(r.kind, 'streak');
  assert.equal(r.title, 'Your Poker Academy Streak Ends Tonight');
  assert.equal(r.body, 'Your streak is at risk. Finish a new lesson or complete a lab today to extend your streak of 4 days.');
  assert.equal(r.url, '/hub/poker-academy');
  assert.equal(ACADEMY_REMINDER_URL, '/hub/poker-academy');
  assert.equal(r.reminderDate, TODAY);
});

test('streak risk follows the engine shield rule', () => {
  assert.equal(streakEndsTonight(enrollment(1), TODAY), true);
  assert.equal(streakEndsTonight(enrollment(1, { streak_shields: 1 }), TODAY), false, 'a shield covers tonight');
  assert.equal(streakEndsTonight(enrollment(1, { last_activity_date: TWO_DAYS_AGO, streak_shields: 1 }), TODAY), true);
  assert.equal(streakEndsTonight(enrollment(1, { last_activity_date: TWO_DAYS_AGO }), TODAY), false, 'already lapsed');
  assert.equal(streakEndsTonight(enrollment(1, { streak_days: 0 }), TODAY), false);
  // A shielded player with nothing due is told nothing.
  const out = select({ enrollments: [enrollment(1, { streak_shields: 1 })], dueRows: [], subscribedUserIds: subscribed(1) });
  assert.equal(out.reminders.length, 0);
  assert.equal(out.skipped.nothing_due, 1);
});

test('a player who studied today is not selected', () => {
  const out = select({
    enrollments: [enrollment(1, { last_activity_date: TODAY })],
    dueRows: [dueCard(1)],
    subscribedUserIds: subscribed(1),
  });
  assert.equal(out.reminders.length, 0);
  assert.equal(out.skipped.studied_today, 1);
});

test('a graduate is reminded only about due review cards, never a streak or a return nudge', () => {
  // Spaced review keeps running after graduation: a missed spot comes back a
  // day, then a week later (src/lib/academy/reviewSchedule.mjs).
  const withCards = select({
    enrollments: [enrollment(1, { graduated_at: '2026-12-02T00:00:00Z' })],
    dueRows: [dueCard(1)],
    subscribedUserIds: subscribed(1),
  });
  assert.equal(withCards.reminders.length, 1);
  assert.equal(withCards.reminders[0].kind, 'review');
  assert.equal(withCards.reminders[0].streakAtRisk, false);
  const noCards = select({
    enrollments: [enrollment(1, { graduated_at: '2026-12-02T00:00:00Z' })],
    dueRows: [],
    subscribedUserIds: subscribed(1),
  });
  assert.equal(noCards.reminders.length, 0, 'a graduate whose streak ends tonight is not chased about it');
  assert.equal(noCards.skipped.graduated, 1);
});

test('a player with no enrollment is never selected, even with due cards', () => {
  const out = select({ enrollments: [], dueRows: [dueCard(9)], subscribedUserIds: subscribed(9) });
  assert.equal(out.reminders.length, 0);
});

test('a player who has been away longer than a week is not chased', () => {
  const out = select({
    enrollments: [enrollment(1, { last_activity_date: '2026-11-18', streak_days: 0 }), enrollment(2, { last_activity_date: null })],
    dueRows: [dueCard(1), dueCard(2)],
    subscribedUserIds: subscribed(1, 2),
  });
  assert.equal(out.reminders.length, 0);
  assert.equal(out.skipped.inactive, 2);
});

test('opted-out players are not selected', () => {
  const prefs = (over) => ({ prefs: { push_enabled: true, mute_all: false, push_type_prefs: {}, ...over }, legacy: null });
  const gateContext = new Map([
    [uid(1), prefs({ push_type_prefs: { academy_reminder: false } })],
    [uid(2), prefs({ push_enabled: false })],
    [uid(3), prefs({ mute_all: true })],
    // Quiet hours 18:00 to 07:00 Chicago: 19:17 is inside.
    [uid(4), prefs({ quiet_hours_start: 18, quiet_hours_end: 7, quiet_hours_tz: 'America/Chicago' })],
    [uid(5), prefs({})],
  ]);
  const out = select({
    enrollments: [1, 2, 3, 4, 5, 6, 7].map((n) => enrollment(n)),
    dueRows: [],
    gateContext,
    // 7 has never enabled push on a device.
    subscribedUserIds: subscribed(1, 2, 3, 4, 5, 6),
  });
  assert.deepEqual(out.reminders.map((r) => r.userId), [uid(5), uid(6)]);
  assert.equal(out.skipped.push_not_allowed, 4);
  assert.equal(out.skipped.no_push_subscription, 1);
});

test('the Academy reminder is a registered push type with its own toggle', () => {
  assert.equal(eventToTypeKey(ACADEMY_REMINDER_TYPE), 'academy_reminder');
  const entry = PUSH_TYPES.find((t) => t.key === 'academy_reminder');
  assert.ok(entry, 'without a PUSH_TYPES entry the settings toggle never renders');
  assert.equal(entry.label, 'Poker Academy Reminders');
});

test('due review cards are counted and pluralised', () => {
  const out = select({
    enrollments: [
      enrollment(1),
      enrollment(2),
      enrollment(3, { streak_shields: 1 }),
      enrollment(4, { streak_days: 0, last_activity_date: '2026-12-01' }),
    ],
    dueRows: [
      dueCard(1), dueCard(1),
      dueCard(1, { next_review_at: '2026-12-06T00:00:00Z' }), // not due yet
      dueCard(1, { mastered_at: '2026-12-01T00:00:00Z' }),    // mastered
      dueCard(2),
      dueCard(3), dueCard(3), dueCard(3),
      dueCard(4),
    ],
    subscribedUserIds: subscribed(1, 2, 3, 4),
  });
  const by = Object.fromEntries(out.reminders.map((r) => [r.userId, r]));
  assert.equal(by[uid(1)].dueCount, 2);
  assert.equal(by[uid(1)].body, '2 review cards are due. Finish a new lesson or complete a lab today to extend your streak of 4 days.');
  assert.equal(by[uid(2)].body, '1 review card is due. Finish a new lesson or complete a lab today to extend your streak of 4 days.');
  assert.equal(by[uid(3)].kind, 'review');
  assert.equal(by[uid(3)].title, 'Poker Academy Review Cards Are Due');
  assert.equal(by[uid(3)].body, '3 review cards are due. A short review now keeps them fresh.');
  assert.equal(by[uid(4)].title, 'A Poker Academy Review Card Is Due');
  assert.equal(by[uid(4)].body, '1 review card is due. A short review now keeps it fresh.');
  assert.equal(buildReminderMessage({ streakAtRisk: true, streakDays: 1, dueCount: 0 }).body,
    'Your streak is at risk. Finish a new lesson or complete a lab today to extend your streak of 1 day.');
});

test('copy carries no emoji, dashes or tildes', () => {
  const samples = [
    buildReminderMessage({ streakAtRisk: true, streakDays: 12, dueCount: 3 }),
    buildReminderMessage({ streakAtRisk: true, streakDays: 1, dueCount: 0 }),
    buildReminderMessage({ streakAtRisk: false, streakDays: 0, dueCount: 1 }),
    buildReminderMessage({ streakAtRisk: false, streakDays: 0, dueCount: 1250 }),
  ];
  for (const { title, body } of samples) {
    for (const text of [title, body]) {
      assert.match(text, /^[A-Za-z0-9 .,]+$/, text);
    }
  }
});

test('one reminder per player per Academy day', () => {
  const rows = [
    { user_id: uid(1), type: ACADEMY_REMINDER_TYPE, data: { reminder_date: TODAY } },
    { user_id: uid(2), type: ACADEMY_REMINDER_TYPE, data: { reminder_date: YESTERDAY } },
    { user_id: uid(3), type: 'bonus', data: { reminder_date: TODAY } },
  ];
  const done = remindedUserIds(rows, TODAY);
  assert.deepEqual([...done], [uid(1)]);
  const out = select({
    enrollments: [enrollment(1), enrollment(2), enrollment(2)],
    dueRows: [],
    subscribedUserIds: subscribed(1, 2),
    alreadyReminded: done,
  });
  assert.deepEqual(out.reminders.map((r) => r.userId), [uid(2)], 'reminded yesterday is fair game, and a repeated row is one player');
  assert.equal(out.skipped.already_reminded, 1);
});

test('the run cap holds, streaks go first and the rest are deferred', () => {
  const enrollments = [];
  for (let n = 1; n <= 30; n += 1) enrollments.push(enrollment(n, n <= 20 ? { streak_shields: 1 } : {}));
  const out = select({
    enrollments,
    dueRows: enrollments.map((e, i) => dueCard(i + 1)),
    subscribedUserIds: new Set(enrollments.map((e) => e.user_id)),
    cap: 12,
  });
  assert.equal(out.reminders.length, 12);
  assert.equal(out.eligible, 30);
  assert.equal(out.deferred, 18);
  assert.equal(out.reminders.filter((r) => r.kind === 'streak').length, 10, 'all ten ending streaks fit before any review');
  assert.equal(DEFAULT_RUN_CAP, 500);
  assert.equal(select({ enrollments, dueRows: [], subscribedUserIds: new Set(enrollments.map((e) => e.user_id)), cap: 0 }).reminders.length, 0);
});

test('reminders go out only in the evening window', () => {
  assert.equal(isReminderWindow(new Date('2026-12-04T22:59:00Z')), false, '16:59 Chicago');
  assert.equal(isReminderWindow(new Date('2026-12-04T23:17:00Z')), true, '17:17 Chicago');
  assert.equal(isReminderWindow(new Date('2026-12-05T03:17:00Z')), true, '21:17 Chicago');
  assert.equal(isReminderWindow(new Date('2026-12-05T04:17:00Z')), false, '22:17 Chicago');
  assert.equal(isReminderWindow(new Date('2026-07-04T22:17:00Z')), true, '17:17 Chicago in summer time');
});

// ---------------------------------------------------------------------------
// Runner, against an in-memory database that records every query it is given.
// ---------------------------------------------------------------------------
function fakeDb(tables) {
  const calls = [];
  const from = (table) => {
    const q = { table, filters: [], limitN: null, rangeArgs: null, orderBy: null };
    calls.push(q);
    const run = () => {
      let rows = (tables[table] || []).filter((row) => q.filters.every((f) => f(row)));
      if (q.orderBy) rows = [...rows].sort((a, b) => (a[q.orderBy] < b[q.orderBy] ? -1 : a[q.orderBy] > b[q.orderBy] ? 1 : 0));
      if (q.rangeArgs) rows = rows.slice(q.rangeArgs[0], q.rangeArgs[1] + 1);
      if (q.limitN != null) rows = rows.slice(0, q.limitN);
      return Promise.resolve({ data: rows, error: tables.__fail?.includes(table) ? { message: `${table} down` } : null });
    };
    const api = {
      select: () => api,
      is: (col, v) => { q.filters.push((r) => (r[col] ?? null) === v); return api; },
      eq: (col, v) => { q.filters.push((r) => r[col] === v); return api; },
      gt: (col, v) => { q.filters.push((r) => r[col] > v); return api; },
      gte: (col, v) => { q.filters.push((r) => r[col] != null && r[col] >= v); return api; },
      lt: (col, v) => { q.filters.push((r) => r[col] != null && r[col] < v); return api; },
      lte: (col, v) => { q.filters.push((r) => r[col] != null && r[col] <= v); return api; },
      in: (col, list) => { q.inSize = list.length; q.filters.push((r) => list.includes(r[col])); return api; },
      order: (col) => { q.orderBy = col; return api; },
      limit: (n) => { q.limitN = n; return api; },
      range: (a, b) => { q.rangeArgs = [a, b]; return api; },
      then: (resolve, reject) => run().then(resolve, reject),
    };
    return api;
  };
  return { from, calls };
}

function seed(count) {
  const tables = {
    academy_enrollments: [],
    academy_review_queue: [],
    notifications: [],
    push_subscriptions: [],
    notification_preferences: [],
    user_notification_preferences: [],
  };
  for (let n = 1; n <= count; n += 1) {
    tables.academy_enrollments.push(enrollment(n));
    tables.push_subscriptions.push({ id: `s${n}`, user_id: uid(n), is_active: true });
  }
  return tables;
}

// notify() writes the in-app row; the fake does the same so a second run sees it.
function recordingNotify(tables, sent) {
  return async (_sb, args) => {
    sent.push(args);
    tables.notifications.push({
      id: `n${tables.notifications.length + 1}`,
      user_id: args.userId,
      type: args.type,
      data: args.data,
      created_at: NOW.toISOString(),
    });
    return { ok: true };
  };
}

test('runner: sends once, and a second run the same evening sends nothing', async () => {
  const tables = seed(3);
  tables.academy_review_queue.push({ id: 'q1', ...dueCard(2) }, { id: 'q2', ...dueCard(2) });
  tables.notification_preferences.push({ user_id: uid(3), push_enabled: true, mute_all: false, push_type_prefs: { academy_reminder: false } });
  const sent = [];
  const db = fakeDb(tables);
  const first = await runAcademyRetentionReminders(db, { notify: recordingNotify(tables, sent), now: NOW });
  assert.equal(first.sent, 2);
  assert.equal(first.errors, 0);
  assert.equal(first.skippedBy.push_not_allowed, 1);
  const two = sent.find((s) => s.userId === uid(2));
  assert.equal(two.type, 'academy_reminder');
  assert.equal(two.url, '/hub/poker-academy#mistake-vault');
  assert.equal(two.body, '2 review cards are due. Finish a new lesson or complete a lab today to extend your streak of 4 days.');
  assert.equal(two.tag, `academy-reminder:${TODAY}`);
  assert.deepEqual(two.data, { source: 'academy_retention_reminder', reminder_date: TODAY, kind: 'streak', streak_days: 4, due_cards: 2 });

  const second = await runAcademyRetentionReminders(db, { notify: recordingNotify(tables, sent), now: new Date(NOW.getTime() + 3600_000) });
  assert.equal(second.sent, 0);
  assert.equal(second.skippedBy.already_reminded, 2);
  assert.equal(sent.length, 2);
});

test('runner: the cap bounds a run and the next run picks up the remainder', async () => {
  const tables = seed(12);
  const sent = [];
  const db = fakeDb(tables);
  const first = await runAcademyRetentionReminders(db, { notify: recordingNotify(tables, sent), now: NOW, cap: 5 });
  assert.equal(first.sent, 5);
  const second = await runAcademyRetentionReminders(db, { notify: recordingNotify(tables, sent), now: NOW, cap: 5 });
  assert.equal(second.sent, 5);
  const third = await runAcademyRetentionReminders(db, { notify: recordingNotify(tables, sent), now: NOW, cap: 5 });
  assert.equal(third.sent, 2);
  assert.equal(new Set(sent.map((s) => s.userId)).size, 12, 'every player exactly once');
  const over = await runAcademyRetentionReminders(fakeDb(seed(3)), { notify: async () => ({ ok: true }), now: NOW, cap: 99999 });
  assert.equal(over.cap, 500, 'a caller cannot raise the ceiling');
});

test('runner: every read is bounded and id lists are chunked', async () => {
  const tables = seed(450);
  const db = fakeDb(tables);
  const out = await runAcademyRetentionReminders(db, { notify: recordingNotify(tables, []), now: NOW });
  assert.equal(out.scanned, 450);
  assert.equal(out.sent, 450);
  assert.ok(db.calls.length > 0);
  for (const call of db.calls) {
    assert.ok(call.limitN != null || call.rangeArgs || call.inSize != null, `${call.table} read has no bound`);
    if (call.inSize != null) assert.ok(call.inSize <= ID_CHUNK, `${call.table} .in() carried ${call.inSize} ids`);
  }
  assert.equal(ID_CHUNK, 100);
  const reviewChunks = db.calls.filter((c) => c.table === 'academy_review_queue');
  assert.equal(reviewChunks.length, 5, '450 players is five chunks of at most 100');
  assert.deepEqual(reviewChunks.map((c) => c.inSize), [100, 100, 100, 100, 50]);
});

test('runner: multi-chunk batching spans enrollment pages and keeps every .in() at or below 100', async () => {
  const tables = seed(620);
  const sent = [];
  const db = fakeDb(tables);
  const out = await runAcademyRetentionReminders(db, { notify: recordingNotify(tables, sent), now: NOW, cap: 500 });
  assert.equal(ID_CHUNK, 100);
  assert.equal(out.sent, 500);
  assert.equal(sent.length, 500);
  const inCalls = db.calls.filter((c) => c.inSize != null);
  assert.ok(inCalls.length >= 20, 'five 100-id chunks across four per-chunk lookups');
  for (const call of inCalls) {
    assert.ok(call.inSize <= 100, `${call.table} .in() carried ${call.inSize} ids`);
  }
});

test('runner: outside the evening window nothing is read or sent; a dry run sends nothing', async () => {
  const tables = seed(2);
  const db = fakeDb(tables);
  const sent = [];
  const noon = await runAcademyRetentionReminders(db, { notify: recordingNotify(tables, sent), now: new Date('2026-12-04T18:17:00Z') });
  assert.deepEqual(noon, { skipped: true, reason: 'outside_evening_window', date: TODAY });
  assert.equal(db.calls.length, 0);
  const dry = await runAcademyRetentionReminders(db, { now: NOW, dryRun: true });
  assert.equal(dry.eligible, 2);
  assert.equal(dry.sent, 0);
  assert.equal(sent.length, 0);
  assert.equal(tables.notifications.length, 0);
});

test('runner: a failed once-per-day read skips the chunk instead of risking a second push', async () => {
  const tables = seed(2);
  tables.__fail = ['notifications'];
  const sent = [];
  const out = await runAcademyRetentionReminders(fakeDb(tables), { notify: recordingNotify(tables, sent), now: NOW });
  assert.equal(out.sent, 0);
  assert.equal(out.chunksSkipped, 1);
  assert.equal(sent.length, 0);
});

test('smart deep-link routing targets mistake vault for due reviews, validated phase course for streaks, and falls back safely', async () => {
  assert.equal(ACADEMY_MISTAKE_VAULT_URL, '/hub/poker-academy#mistake-vault');
  assert.equal(resolveReminderUrl({ kind: 'review', dueCount: 0 }), '/hub/poker-academy#mistake-vault');
  assert.equal(resolveReminderUrl({ kind: 'streak', dueReviewCount: 2, nextCourseHref: '/hub/training/academy/phase-2/course-2-1' }), '/hub/poker-academy#mistake-vault');
  assert.equal(resolveReminderUrl({ kind: 'streak', dueCount: 0, nextCourseHref: '/hub/training/academy/phase-3/course-3-2?lesson=lesson-3-2-1' }), '/hub/training/academy/phase-3/course-3-2?lesson=lesson-3-2-1');
  for (const badHref of [
    'https://evil.example/hub/training/academy/phase-1/course-1-1',
    '/hub/training/academy/phase-1/../../admin',
    '/hub/training/academy/exam/capstone',
    '//hub/training/academy/phase-1/course-1-1',
    '',
    null,
  ]) {
    assert.equal(resolveReminderUrl({ kind: 'streak', dueCount: 0, nextCourseHref: badHref }), '/hub/poker-academy');
  }

  const out = select({
    enrollments: [
      enrollment(1, { current_phase: 2 }),
      enrollment(2, { next_course_href: '/hub/training/academy/phase-4/course-4-1?lesson=lesson-4-1-2' }),
      enrollment(3, { streak_shields: 1, current_phase: 3 }),
      enrollment(4, { next_course_href: 'https://evil.example/phish' }),
      enrollment(5),
    ],
    dueRows: [dueCard(3)],
    nextCourseHrefs: new Map([[uid(5), '/hub/training/academy/phase-5/course-5-2']]),
    subscribedUserIds: subscribed(1, 2, 3, 4, 5),
  });
  const by = Object.fromEntries(out.reminders.map((r) => [r.userId, r]));
  assert.equal(by[uid(1)].url, '/hub/training/academy/phase-2/course-2-1');
  assert.equal(by[uid(2)].url, '/hub/training/academy/phase-4/course-4-1?lesson=lesson-4-1-2');
  assert.equal(by[uid(3)].url, '/hub/poker-academy#mistake-vault');
  assert.equal(by[uid(4)].url, '/hub/poker-academy');
  assert.equal(by[uid(5)].url, '/hub/training/academy/phase-5/course-5-2');

  const tables = seed(2);
  tables.academy_enrollments[0].current_phase = 3;
  tables.academy_review_queue.push({ id: 'q1', ...dueCard(2) });
  const sent = [];
  await runAcademyRetentionReminders(fakeDb(tables), { notify: recordingNotify(tables, sent), now: NOW });
  assert.equal(sent.find((s) => s.userId === uid(1)).url, '/hub/training/academy/phase-3/course-3-1');
  assert.equal(sent.find((s) => s.userId === uid(2)).url, '/hub/poker-academy#mistake-vault');
});

test('runner: a past deadline stops before any send', async () => {
  const tables = seed(2);
  const sent = [];
  const out = await runAcademyRetentionReminders(fakeDb(tables), { notify: recordingNotify(tables, sent), now: NOW, deadline: Date.now() - 1 });
  assert.equal(out.outOfTime, true);
  assert.equal(sent.length, 0);
});

// ---------------------------------------------------------------------------
// Wiring and repository law.
// ---------------------------------------------------------------------------
const JOB = 'pages/api/cron/signup-welcome-back.js';
const OWNED = [
  'src/lib/academy/retentionReminders.mjs',
  'src/lib/academy/retentionReminderRunner.mjs',
];

test('horses are players: no is_horse filter in the module, the runner or the job', () => {
  for (const rel of [...OWNED, JOB]) {
    assert.doesNotMatch(read(rel), /is_horse|isHorse/i, `${rel} must not read the horse flag`);
  }
});

test('the hourly job still exports its handler, enforces CRON_SECRET and runs the reminders', () => {
  const src = read(JOB);
  assert.match(src, /export default withCronHealth\('signup-welcome-back', handler\);/);
  // 2026-12-08 (review F6.9): the secret is compared in constant time, header only,
  // by authorizedAlert, which refuses everyone when CRON_SECRET is unset.
  assert.match(src, /import \{ authorizedAlert \} from '\.\.\/\.\.\/\.\.\/src\/lib\/operationalAlerts\.mjs';/);
  assert.match(src, /if \(!authorizedAlert\(req, process\.env\.CRON_SECRET\)\) return res\.status\(401\)/);
  assert.ok(src.indexOf('return res.status(401)') < src.indexOf('runAcademyRetentionReminders(sb'), 'auth runs before the reminders');
  assert.match(src, /import \{ runAcademyRetentionReminders \} from '\.\.\/\.\.\/\.\.\/src\/lib\/academy\/retentionReminderRunner\.mjs';/);
  assert.match(src, /runAcademyRetentionReminders\(sb, \{\s*notify,\s*cap: 500,/);
  assert.match(src, /import \{ createClient \} from '\.\.\/\.\.\/\.\.\/src\/lib\/supabaseServerClient';/);
  assert.doesNotMatch(src, /@supabase\/supabase-js/);
  assert.doesNotMatch(src, /[–—]/, 'no em or en dashes in the job file');
});

test('owned source keeps the repository code rules', () => {
  for (const rel of OWNED) {
    const src = read(rel);
    assert.doesNotMatch(src, /\.single\(\)/, `${rel} must use maybeSingle`);
    assert.doesNotMatch(src, /@supabase\/supabase-js/, rel);
    assert.doesNotMatch(src, /[–—]/, `${rel} has a dash`);
    assert.doesNotMatch(src, /\p{Extended_Pictographic}/u, `${rel} has an emoji`);
  }
});

test('no new scheduled trigger: no Academy cron route, vercel.json and the dispatcher are untouched', () => {
  const onDisk = fs.readdirSync(path.join(ROOT, 'pages/api/cron')).filter((f) => fs.statSync(path.join(ROOT, 'pages/api/cron', f)).isFile());
  assert.ok(onDisk.length >= 37, 'pages/api/cron keeps its existing routes');
  assert.ok(!onDisk.some((f) => /academy/i.test(f)), 'the reminder rides signup-welcome-back, it has no route of its own');
  let tracked = null;
  try {
    tracked = execFileSync('git', ['ls-files', 'pages/api/cron'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  } catch { /* not a git checkout: the on-disk count above is the assertion */ }
  if (tracked) {
    assert.equal(onDisk.length, tracked.length, 'no untracked cron routes on disk');
    assert.ok(!tracked.some((f) => /academy/i.test(f)), 'git ls-files pages/api/cron contains no Academy route');
  }
  const vercel = JSON.parse(read('vercel.json'));
  assert.ok(!(vercel.crons || []).some((c) => /academy/i.test(String(c.path || ''))));
  const dispatcher = read('scripts/openclaw-cron-dispatcher.py');
  assert.doesNotMatch(dispatcher, /academy/i, 'no Academy entry in the dispatcher');
  assert.match(dispatcher, /\('\/api\/cron\/signup-welcome-back',\s+dict\(minute=17\)\)/, 'the host job still fires hourly at minute 17');
});

test('a learner who stopped partway is nudged back on days 3, 7 and 14 away, and on no other day', async () => {
  const { RESUME_NUDGE_DAYS, buildResumeMessage } = await import('../src/lib/academy/retentionReminders.mjs');
  assert.deepEqual([...RESUME_NUDGE_DAYS], [3, 7, 14]);
  // NOW is 2026-12-04 on the Academy calendar.
  const away = { 2: '2026-12-02', 3: '2026-12-01', 5: '2026-11-29', 7: '2026-11-27', 14: '2026-11-20', 20: '2026-11-14' };
  const ids = Object.keys(away).map(Number);
  const out = select({
    enrollments: ids.map((d) => enrollment(d, { last_activity_date: away[d], streak_days: 0, current_phase: 2 })),
    dueRows: [],
    subscribedUserIds: subscribed(...ids),
  });
  const nudged = out.reminders.map((r) => r.userId).sort();
  assert.deepEqual(nudged, [3, 7, 14].map((d) => enrollment(d).user_id).sort());
  for (const r of out.reminders) {
    assert.equal(r.kind, 'resume');
    assert.equal(r.title, 'Pick Up Where You Left Off');
    assert.equal(r.body, 'You are partway through Chapter 2. Your next lesson takes about five minutes.');
    assert.match(r.url, /^\/hub\/training\/academy\/phase-2\//, 'it opens the learner\'s own chapter');
  }
  assert.doesNotMatch(buildResumeMessage({ chapter: 9 }).body, /Chapter 9/);
});

test('a resume nudge never outranks a due review or a streak, and graduates are never nudged', () => {
  const out = select({
    enrollments: [
      enrollment(1, { last_activity_date: '2026-12-01', streak_days: 0, current_phase: 1 }),
      enrollment(2, { last_activity_date: '2026-12-02', streak_days: 0, current_phase: 1 }),
      enrollment(3, { last_activity_date: '2026-11-27', streak_days: 0, current_phase: 3, graduated_at: '2026-11-28T00:00:00Z' }),
    ],
    dueRows: [dueCard(2)],
    subscribedUserIds: subscribed(1, 2, 3),
    cap: 1,
  });
  assert.equal(out.reminders.length, 1);
  assert.equal(out.reminders[0].kind, 'review');
  assert.equal(out.deferred, 1);
  assert.equal(out.skipped.graduated, 1);
});

test('a learner who started yesterday and has not come back gets one day-2 nudge, on that day only', async () => {
  const { DAY_TWO_NUDGE_DAY, isDayTwoLearner, buildDayTwoMessage } = await import('../src/lib/academy/retentionReminders.mjs');
  assert.equal(DAY_TWO_NUDGE_DAY, 1);
  // NOW is 2026-12-04 on the Academy calendar; 2026-12-03 18:00 Chicago is 2026-12-04T00:00Z.
  const startedYesterday = '2026-12-04T00:00:00Z';
  const out = select({
    enrollments: [
      enrollment(1, { started_at: startedYesterday, last_activity_date: YESTERDAY, streak_days: 1, current_phase: 1 }),
      enrollment(2, { started_at: startedYesterday, last_activity_date: YESTERDAY, streak_days: 0, current_phase: 1 }),
      // Started two days ago and studied yesterday too: a returning learner, the streak copy stays.
      enrollment(3, { started_at: '2026-12-02T15:00:00Z', last_activity_date: YESTERDAY, streak_days: 2 }),
      // Started two days ago, studied only that day: day 3, not day 2.
      enrollment(4, { started_at: '2026-12-02T15:00:00Z', last_activity_date: TWO_DAYS_AGO, streak_days: 0, current_phase: 1 }),
      // Started yesterday and already studied today.
      enrollment(5, { started_at: startedYesterday, last_activity_date: TODAY, streak_days: 2 }),
    ],
    dueRows: [],
    subscribedUserIds: subscribed(1, 2, 3, 4, 5),
  });
  const byUser = new Map(out.reminders.map((r) => [r.userId, r]));
  assert.equal(byUser.get(uid(1)).kind, 'day2');
  assert.equal(byUser.get(uid(1)).title, 'Day 2 Of Your Poker Academy');
  assert.equal(byUser.get(uid(1)).body, 'You started yesterday. Your next lesson takes about five minutes. Finish it today to extend your streak of 1 day.');
  assert.match(byUser.get(uid(1)).url, /^\/hub\/training\/academy\/phase-1\//, 'it opens the learner\'s own chapter');
  assert.equal(byUser.get(uid(2)).kind, 'day2');
  assert.equal(byUser.get(uid(2)).body, 'You started yesterday. Your next lesson takes about five minutes.', 'no streak claim without a streak at risk');
  assert.equal(byUser.get(uid(3)).kind, 'streak');
  assert.ok(!byUser.has(uid(4)), 'day 3 with nothing due is not nudged (the resume nudges start on day 3 away)');
  assert.ok(!byUser.has(uid(5)));
  assert.equal(out.skipped.studied_today, 1);
  assert.equal(isDayTwoLearner({ started_at: 'nope', last_activity_date: YESTERDAY }, TODAY), false);
  assert.equal(isDayTwoLearner({ started_at: startedYesterday, last_activity_date: null }, TODAY), false);
  assert.doesNotMatch(JSON.stringify(buildDayTwoMessage({ streakAtRisk: true, streakDays: 1 })), /[–—]/, 'no dashes');
});

test('a due review still wins over the day-2 nudge, a graduate is never nudged, and day 2 ranks with tonight\'s streaks', () => {
  const startedYesterday = '2026-12-04T00:00:00Z';
  const out = select({
    enrollments: [
      enrollment(1, { started_at: startedYesterday, last_activity_date: YESTERDAY, streak_days: 0, current_phase: 1 }),
      enrollment(2, { started_at: startedYesterday, last_activity_date: YESTERDAY, streak_days: 0, current_phase: 1, graduated_at: '2026-12-04T01:00:00Z' }),
      enrollment(3, { last_activity_date: YESTERDAY, streak_days: 0 }),
    ],
    dueRows: [dueCard(3)],
    subscribedUserIds: subscribed(1, 2, 3),
    cap: 1,
  });
  assert.equal(out.reminders[0].kind, 'day2', 'the day-2 nudge outranks a review that can wait');
  assert.equal(out.deferred, 1);
  assert.equal(out.skipped.graduated, 1);
  const withDue = select({
    enrollments: [enrollment(1, { started_at: startedYesterday, last_activity_date: YESTERDAY, streak_days: 0, current_phase: 1 })],
    dueRows: [dueCard(1)],
    subscribedUserIds: subscribed(1),
  });
  assert.equal(withDue.reminders[0].kind, 'review');
});

test('the runner reads started_at so the day-2 rule can see it, and rides the existing hourly job', () => {
  const runner = read('src/lib/academy/retentionReminderRunner.mjs');
  assert.match(runner, /\.select\('user_id, current_phase, highest_unlocked_phase, streak_days, streak_shields, last_activity_date, graduated_at, started_at'\)/);
});
