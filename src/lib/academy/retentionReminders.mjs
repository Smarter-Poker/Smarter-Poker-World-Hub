/**
 * Poker Academy retention reminders: selection and copy.
 *
 * PURE. No IO, no clock of its own: every function takes rows and `now` and
 * returns plain data, so the rules below are unit tested directly
 * (__tests__/academy-retention-reminders.test.mjs). The reads and the sends
 * live in ./retentionReminderRunner.mjs, which rides the existing hourly
 * /api/cron/signup-welcome-back job (CLAUDE.md section 11 forbids a new
 * scheduled trigger).
 *
 * WHO IS REMINDED
 *   A player with an Academy enrollment who has not studied today, studied
 *   within the last REVIEW_RECENCY_DAYS days, and either
 *     (a) holds a streak that ends tonight, or
 *     (b) has Mistake Vault review cards due.
 *   A graduate is reminded only about (b): spaced review keeps running after
 *   graduation (a missed spot comes back a day, then a week later), so a
 *   graduate with due cards gets the review reminder, never a streak or
 *   return nudge.
 *
 * THE ACADEMY DAY IS AMERICA/CHICAGO. academyEngine.server.js stamps
 * academy_enrollments.last_activity_date and rolls the streak on that calendar
 * (chicagoDateString, computeUpdatedStreak), so "today" and "tonight" here must
 * be the same calendar or the reminder would describe a deadline the engine
 * does not use. The enrollment row stores no player timezone.
 *
 * WHEN A STREAK ENDS TONIGHT. The engine forgives exactly one missed day when
 * the player holds a Streak Shield:
 *   last studied yesterday, no shield        -> ends tonight
 *   last studied two days ago, shield held   -> ends tonight (shield covers
 *                                               yesterday only)
 *   last studied yesterday, shield held      -> safe tonight, so no streak
 *                                               claim is made; due cards can
 *                                               still earn a review reminder
 *
 * OPT-IN. A reminder is built only for a player who has an active push
 * subscription (they enabled push on a device) and whom the platform push gate
 * allows for the `academy_reminder` type right now: master switch, mute all,
 * the per-type toggle, legacy switches and quiet hours all apply. A player in
 * quiet hours is skipped this hour and looked at again on the next run.
 *
 * ONCE PER DAY. A player who already has an Academy reminder notification
 * stamped with today's Academy date is never selected again.
 *
 * FROM THE LESSONS YOU JUST FINISHED. When the caller passes each player's
 * recent study scope (the course and phase of their latest lesson row, see
 * ./recentStudyFocus.mjs), due cards whose review lesson sits in that course
 * or phase are counted and named first in the copy. Without a scope the copy
 * is exactly the plain due-card copy.
 *
 * HORSES ARE PLAYERS (CLAUDE.md 10.5). Nothing here reads or filters on the
 * horse flag: a horse with an enrollment is selected by the same rules.
 */

import { countLabel } from '../format/countLabel.mjs';
import { gateDecision } from '../push/push-gate.js';
import { recentRank } from './recentStudyFocus.mjs';

export const ACADEMY_REMINDER_TYPE = 'academy_reminder';
export const ACADEMY_REMINDER_SOURCE = 'academy_retention_reminder';
export const ACADEMY_REMINDER_URL = '/hub/poker-academy';
export const ACADEMY_MISTAKE_VAULT_URL = '/hub/poker-academy#mistake-vault';
export const ACADEMY_TIME_ZONE = 'America/Chicago';

const VALID_COURSE_HREF_RE = /^\/hub\/training\/academy\/phase-[a-z0-9-]+(?:\/[a-z0-9-]+)*(?:\?lesson=[a-z0-9-]+)?$/i;

/** Hard ceiling on reminders built in one run; the rest wait for the next run. */
export const DEFAULT_RUN_CAP = 500;

/**
 * A player who has not opened the Academy for longer than this is not chased
 * about due cards. Without it a player who walked away with cards in the vault
 * would be pushed every evening for ever.
 */
export const REVIEW_RECENCY_DAYS = 7;

/**
 * A learner partway through the course with nothing due and no streak at risk
 * used to hear nothing once they stopped. They get a "pick up where you left
 * off" reminder on exactly these days away and on no others: at most three
 * nudges per lapse, never a nightly push. Away longer than the last one, they
 * are left alone.
 */
export const RESUME_NUDGE_DAYS = Object.freeze([3, 7, 14]);

/**
 * DAY 2 (2026-12-11). A learner who started the Academy yesterday, studied
 * only on that first day and has not come back today gets one nudge this
 * evening: the day after the first lesson is where most new learners are
 * lost. It fires on exactly one day per learner (the day after started_at,
 * Academy calendar) and replaces the streak copy for that learner, because
 * "your streak ends tonight" means little on day 2. Due review cards still
 * win: they are the more specific reason to come back.
 */
export const DAY_TWO_NUDGE_DAY = 1;

/** The oldest last-activity date any reminder can still act on. */
export const REMINDER_LOOKBACK_DAYS = Math.max(REVIEW_RECENCY_DAYS, ...RESUME_NUDGE_DAYS);

/** Evening send window, Academy time: first hour and last hour, inclusive. */
export const REMINDER_WINDOW_START_HOUR = 17;
export const REMINDER_WINDOW_END_HOUR = 21;

/** YYYY-MM-DD on the Academy calendar. */
export function academyDateString(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ACADEMY_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Hour of day, 0 to 23, on the Academy calendar. */
export function academyHour(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-US', {
    timeZone: ACADEMY_TIME_ZONE,
    hour: 'numeric',
    hour12: false,
  }).format(now));
  if (!Number.isFinite(hour)) return -1;
  return hour === 24 ? 0 : hour;
}

/** True during the evening hours a "tonight" reminder is honest and useful. */
export function isReminderWindow(now = new Date()) {
  const hour = academyHour(now);
  return hour >= REMINDER_WINDOW_START_HOUR && hour <= REMINDER_WINDOW_END_HOUR;
}

export function shiftIsoDate(isoDate, deltaDays) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function wholeNumber(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function dateOnly(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
}

/**
 * Does this enrollment's streak end if the player does not study today?
 * Mirrors computeUpdatedStreak in academyEngine.server.js.
 */
export function streakEndsTonight(enrollment, today) {
  const streakDays = wholeNumber(enrollment?.streak_days);
  const last = dateOnly(enrollment?.last_activity_date);
  if (streakDays < 1 || !last) return false;
  const shields = wholeNumber(enrollment?.streak_shields);
  if (last === shiftIsoDate(today, -1)) return shields === 0;
  if (last === shiftIsoDate(today, -2)) return shields > 0;
  return false;
}

/** user_id -> number of due, unmastered Mistake Vault cards as of `now`. */
export function countDueCards(dueRows, now = new Date()) {
  const nowMs = now.getTime();
  const counts = new Map();
  for (const row of Array.isArray(dueRows) ? dueRows : []) {
    const userId = typeof row?.user_id === 'string' ? row.user_id : '';
    if (!userId || row.mastered_at) continue;
    const dueMs = Date.parse(row.next_review_at);
    if (!Number.isFinite(dueMs) || dueMs > nowMs) continue;
    counts.set(userId, (counts.get(userId) || 0) + 1);
  }
  return counts;
}

/**
 * user_id -> number of due, unmastered cards whose review lesson is in that
 * player's recent course or phase. `scopes` is a Map user_id -> scope.
 */
export function countRecentDueCards(dueRows, scopes, now = new Date()) {
  const nowMs = now.getTime();
  const counts = new Map();
  if (!(scopes instanceof Map) || scopes.size === 0) return counts;
  for (const row of Array.isArray(dueRows) ? dueRows : []) {
    const userId = typeof row?.user_id === 'string' ? row.user_id : '';
    if (!userId || row.mastered_at) continue;
    const dueMs = Date.parse(row.next_review_at);
    if (!Number.isFinite(dueMs) || dueMs > nowMs) continue;
    if (recentRank(row.review_lesson_id, scopes.get(userId)) >= 2) continue;
    counts.set(userId, (counts.get(userId) || 0) + 1);
  }
  return counts;
}

/**
 * Players already reminded on `today`, read from their notification rows.
 * A row counts when it is an Academy reminder stamped with today's Academy
 * date, whatever hour it was written.
 */
export function remindedUserIds(notificationRows, today) {
  const done = new Set();
  for (const row of Array.isArray(notificationRows) ? notificationRows : []) {
    if (!row?.user_id || row.type !== ACADEMY_REMINDER_TYPE) continue;
    if (row.data?.reminder_date === today) done.add(row.user_id);
  }
  return done;
}

function dueSentence(dueCount) {
  const label = countLabel(dueCount, 'review card');
  return `${label} ${dueCount === 1 ? 'is' : 'are'} due.`;
}

function isValidCourseHref(href) {
  if (typeof href !== 'string') return false;
  const trimmed = href.trim();
  if (!trimmed || trimmed.includes('..') || trimmed.includes('//')) return false;
  return VALID_COURSE_HREF_RE.test(trimmed);
}

function deriveCourseHrefForRow(row, userId, nextCourseHrefs) {
  let explicit = null;
  if (nextCourseHrefs instanceof Map) {
    explicit = nextCourseHrefs.get(userId) ?? null;
  } else if (nextCourseHrefs && typeof nextCourseHrefs === 'object') {
    explicit = nextCourseHrefs[userId] ?? null;
  }
  if (explicit == null) {
    explicit = row?.next_course_href ?? row?.nextCourseHref ?? null;
  }
  if (explicit != null) return explicit;
  const phase = Number(row?.current_phase);
  if (Number.isInteger(phase) && phase >= 1 && phase <= 5) {
    return `/hub/training/academy/phase-${phase}/course-${phase}-1`;
  }
  return null;
}

/**
 * Pick the deep-link target for an Academy reminder:
 *   1. Due Mistake Vault items (or review-kind reminders) go to #mistake-vault.
 *   2. Streak/next-lesson reminders with a validated /hub/training/academy/phase-...
 *      href deep-link directly to that course.
 *   3. Everything else falls back to /hub/poker-academy.
 */
export function resolveReminderUrl({ kind, dueCount, dueReviewCount, nextCourseHref } = {}) {
  const due = wholeNumber(dueCount ?? dueReviewCount);
  if (kind === 'review' || due > 0) {
    return ACADEMY_MISTAKE_VAULT_URL;
  }
  if (isValidCourseHref(nextCourseHref)) {
    return nextCourseHref.trim();
  }
  return ACADEMY_REMINDER_URL;
}

function recentDueSentence(recent, due) {
  const label = countLabel(recent, 'review card');
  const more = due > recent ? `, plus ${due - recent} more` : '';
  return `${label} from the lessons you just finished ${recent === 1 ? 'is' : 'are'} due${more}.`;
}

/** Whole days between two YYYY-MM-DD dates on the Academy calendar. */
export function daysBetween(fromIso, toIso) {
  const from = Date.parse(fromIso + 'T00:00:00Z');
  const to = Date.parse(toIso + 'T00:00:00Z');
  if (!Number.isFinite(from) || !Number.isFinite(to)) return NaN;
  return Math.round((to - from) / 86400000);
}

/**
 * True when this enrollment started yesterday on the Academy calendar and
 * its only study day so far was that first day.
 */
export function isDayTwoLearner(enrollment, today) {
  const started = Date.parse(enrollment?.started_at || '');
  const last = dateOnly(enrollment?.last_activity_date);
  if (!Number.isFinite(started) || !last) return false;
  const startDay = academyDateString(new Date(started));
  return startDay === last && daysBetween(startDay, today) === DAY_TWO_NUDGE_DAY;
}

/** Title and body for the day-2 reminder. No emoji, no dashes. */
export function buildDayTwoMessage({ streakAtRisk = false, streakDays = 0 } = {}) {
  const streak = wholeNumber(streakDays);
  const keep = streakAtRisk && streak > 0 ? ` Finish it today to extend your streak of ${countLabel(streak, 'day')}.` : '';
  return {
    title: 'Day 2 Of Your Poker Academy',
    body: `You started yesterday. Your next lesson takes about five minutes.${keep}`,
  };
}

/** Title and body for the pick-up-where-you-left-off reminder. No emoji, no dashes. */
export function buildResumeMessage({ chapter } = {}) {
  const n = Number(chapter);
  const where = Number.isInteger(n) && n >= 1 && n <= 5 ? `You are partway through Chapter ${n}.` : 'You are partway through the course.';
  return {
    title: 'Pick Up Where You Left Off',
    body: `${where} Your next lesson takes about five minutes.`,
  };
}

/** Title and body for one reminder. No emoji, no dashes. */
export function buildReminderMessage({ streakAtRisk, streakDays, dueCount, recentDueCount = 0 }) {
  const due = wholeNumber(dueCount);
  const streak = wholeNumber(streakDays);
  const recent = Math.min(wholeNumber(recentDueCount), due);
  if (streakAtRisk) {
    const keep = `Finish a new lesson or complete a lab today to extend your streak of ${countLabel(streak, 'day')}.`;
    let lead = 'Your streak is at risk.';
    if (recent > 0) lead = recentDueSentence(recent, due);
    else if (due > 0) lead = dueSentence(due);
    return {
      title: 'Your Poker Academy Streak Ends Tonight',
      body: `${lead} ${keep}`,
    };
  }
  if (recent > 0) {
    return {
      title: recent === 1 ? 'A Review Card From The Lessons You Just Finished' : 'Review Cards From The Lessons You Just Finished',
      body: `${recentDueSentence(recent, due)} A short review now keeps ${due === 1 ? 'it' : 'them'} fresh.`,
    };
  }
  return {
    title: due === 1 ? 'A Poker Academy Review Card Is Due' : 'Poker Academy Review Cards Are Due',
    body: `${dueSentence(due)} A short review now keeps ${due === 1 ? 'it' : 'them'} fresh.`,
  };
}

/**
 * Choose who is reminded and build each reminder.
 *
 * @param {object} input
 *   enrollments        academy_enrollments rows (user_id, streak_days,
 *                      streak_shields, last_activity_date, graduated_at,
 *                      started_at for the day-2 nudge)
 *   dueRows            academy_review_queue rows (user_id, next_review_at,
 *                      mastered_at)
 *   gateContext        Map user_id -> { prefs, legacy } from loadGateContext
 *   subscribedUserIds  Set/array of user ids with an active push subscription
 *   alreadyReminded    Set/array of user ids reminded today (remindedUserIds)
 *   recentScopes       optional Map user_id -> { courseId, phaseId } from
 *                      recentStudyScopes(); due rows then need review_lesson_id
 *   now                Date
 *   cap                most reminders to return
 * @returns {{ reminders: object[], today: string, eligible: number,
 *             deferred: number, skipped: Record<string, number> }}
 *   `eligible` counts everyone who qualified; `deferred` is how many of them
 *   the cap pushed to a later run.
 */
export function selectAcademyReminders({
  enrollments,
  dueRows,
  gateContext,
  subscribedUserIds,
  alreadyReminded,
  nextCourseHrefs,
  recentScopes,
  now = new Date(),
  cap = DEFAULT_RUN_CAP,
} = {}) {
  const today = academyDateString(now);
  const oldestActivity = shiftIsoDate(today, -REVIEW_RECENCY_DAYS);
  const dueCounts = countDueCards(dueRows, now);
  const scopes = recentScopes instanceof Map ? recentScopes : new Map();
  const recentCounts = countRecentDueCards(dueRows, scopes, now);
  const subscribed = subscribedUserIds instanceof Set ? subscribedUserIds : new Set(subscribedUserIds || []);
  const reminded = alreadyReminded instanceof Set ? alreadyReminded : new Set(alreadyReminded || []);
  const gates = gateContext instanceof Map ? gateContext : new Map();
  const skipped = {
    graduated: 0,
    studied_today: 0,
    inactive: 0,
    nothing_due: 0,
    already_reminded: 0,
    no_push_subscription: 0,
    push_not_allowed: 0,
  };
  const seen = new Set();
  const eligible = [];

  // Driven by enrollment rows, so a player with no enrollment is never reached
  // even if review rows exist for them.
  for (const row of Array.isArray(enrollments) ? enrollments : []) {
    const userId = typeof row?.user_id === 'string' ? row.user_id : '';
    if (!userId || seen.has(userId)) continue;
    seen.add(userId);

    const graduate = Boolean(row.graduated_at);
    const last = dateOnly(row.last_activity_date);
    if (last && last >= today) { skipped.studied_today += 1; continue; }
    const daysAway = last ? daysBetween(last, today) : NaN;
    const nextCourseHref = deriveCourseHrefForRow(row, userId, nextCourseHrefs);
    // Partway through (a course to return to) and away exactly 3, 7 or 14 days.
    const resumeDay = !graduate && RESUME_NUDGE_DAYS.includes(daysAway) && isValidCourseHref(nextCourseHref);
    const recent = Boolean(last) && last >= oldestActivity;
    if (!recent && !resumeDay) { (graduate ? (skipped.graduated += 1) : (skipped.inactive += 1)); continue; }

    const streakAtRisk = !graduate && recent && streakEndsTonight(row, today);
    const dueCount = recent ? (dueCounts.get(userId) || 0) : 0;
    const dayTwo = !graduate && dueCount === 0 && isDayTwoLearner(row, today);
    const resume = !streakAtRisk && !dayTwo && dueCount === 0 && resumeDay;
    if (graduate && dueCount === 0) { skipped.graduated += 1; continue; }
    if (!streakAtRisk && dueCount === 0 && !resume && !dayTwo) { skipped.nothing_due += 1; continue; }

    if (reminded.has(userId)) { skipped.already_reminded += 1; continue; }
    if (!subscribed.has(userId)) { skipped.no_push_subscription += 1; continue; }
    const gate = gateDecision(gates.get(userId) || { prefs: null, legacy: null }, ACADEMY_REMINDER_TYPE, { now });
    if (!gate.allowed) { skipped.push_not_allowed += 1; continue; }

    const streakDays = wholeNumber(row.streak_days);
    const kind = dayTwo ? 'day2' : streakAtRisk ? 'streak' : resume ? 'resume' : 'review';
    const url = resolveReminderUrl({ kind, dueCount, nextCourseHref });
    const recentDueCount = Math.min(recentCounts.get(userId) || 0, dueCount);
    const scope = recentDueCount > 0 ? scopes.get(userId) : null;
    eligible.push({
      userId,
      kind,
      streakAtRisk,
      streakDays,
      dueCount,
      reminderDate: today,
      url,
      tag: `academy-reminder:${today}`,
      recentDueCount,
      recentCourseId: scope?.courseId || null,
      ...(dayTwo
        ? buildDayTwoMessage({ streakAtRisk, streakDays })
        : resume ? buildResumeMessage({ chapter: row.current_phase }) : buildReminderMessage({ streakAtRisk, streakDays, dueCount, recentDueCount })),
    });
  }

  // A streak that ends tonight outranks a review that can wait a day, so the
  // cap never spends its room on the less urgent reminder first.
  // A due review outranks a return nudge, which can wait for tomorrow's run.
  // A day-2 nudge has only today, so it ranks with a streak that ends tonight.
  const rank = (r) => (r.streakAtRisk || r.kind === 'day2' ? 0 : r.kind === 'review' ? 1 : 2);
  eligible.sort((a, b) => {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    return a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0;
  });

  const room = Math.max(0, Math.floor(Number(cap) || 0));
  const reminders = eligible.slice(0, room);
  return {
    reminders,
    today,
    eligible: eligible.length,
    deferred: eligible.length - reminders.length,
    skipped,
  };
}
