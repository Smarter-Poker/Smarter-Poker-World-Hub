/**
 * Poker Academy retention reminders: the reads and the sends.
 *
 * Rides the existing hourly /api/cron/signup-welcome-back job (Open Claw,
 * minute 17). CLAUDE.md section 11 forbids a new scheduled trigger, so this is
 * a step inside that run, not a job of its own. It acts only in the evening
 * window of the Academy calendar (17:00 to 21:59 America/Chicago), which gives
 * five runs a night: whatever one run could not reach (the cap, the time
 * budget, a player in quiet hours) the next run picks up.
 *
 * Who is reminded and what they are told is decided by the pure module
 * ./retentionReminders.mjs. This file only fetches the rows it needs, bounded
 * and in chunks, and sends through the caller's notify() gateway, the same
 * one the job's other notifications use: an in-app notification plus a push
 * that the platform gate checks again at send time.
 *
 * ONCE PER DAY is read back from public.notifications: a player holding an
 * `academy_reminder` row stamped with today's Academy date is skipped. No new
 * table. A read that fails skips its chunk instead of guessing, so a database
 * hiccup can delay a reminder but cannot double it.
 *
 * Every player with an enrollment is treated the same; nothing here looks at
 * what kind of account it is (CLAUDE.md 10.5).
 */

import { loadGateContext } from '../push/push-gate.js';
import {
  ACADEMY_REMINDER_TYPE,
  ACADEMY_REMINDER_SOURCE,
  DEFAULT_RUN_CAP,
  REVIEW_RECENCY_DAYS,
  REMINDER_LOOKBACK_DAYS,
  academyDateString,
  isReminderWindow,
  remindedUserIds,
  selectAcademyReminders,
  shiftIsoDate,
} from './retentionReminders.mjs';
import { recentStudyScopes } from './recentStudyFocus.mjs';
import { pruneOldPageQuestions } from './pageQuestionLog.server.mjs';

/** Enrollment rows read per page (keyset on user_id). */
export const ENROLLMENT_PAGE_SIZE = 500;
/** Most enrollment pages one run will walk. */
export const MAX_ENROLLMENT_PAGES = 20;
/** Ids per `.in()` filter. Larger lists overflow the request URL. */
export const ID_CHUNK = 100;
/** Rows per page and pages per chunk for the per-chunk lookups. */
const LOOKUP_PAGE_SIZE = 1000;
const MAX_LOOKUP_PAGES = 5;
/** Sends in flight at once. */
const SEND_CONCURRENCY = 5;

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Read every row a filtered query matches, a page at a time, up to a fixed
 * ceiling. `build()` must return a fresh ordered query each call.
 */
async function readBounded(build) {
  const rows = [];
  for (let page = 0; page < MAX_LOOKUP_PAGES; page += 1) {
    const from = page * LOOKUP_PAGE_SIZE;
    const { data, error } = await build().range(from, from + LOOKUP_PAGE_SIZE - 1);
    if (error) throw new Error(error.message || 'lookup failed');
    const batch = Array.isArray(data) ? data : [];
    rows.push(...batch);
    if (batch.length < LOOKUP_PAGE_SIZE) break;
  }
  return rows;
}

/**
 * @param {object} supabase service-role client
 * @param {object} opts
 *   notify    the notify() gateway from src/lib/notify (required unless dryRun)
 *   now       Date, defaults to the current time
 *   cap       most reminders this run may send (default 500)
 *   deadline  epoch ms after which no further work starts
 *   dryRun    select and count, send nothing, ignore the evening window
 *   log       optional line logger
 * @returns summary object for the job's response
 */
export async function runAcademyRetentionReminders(supabase, opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date();
  const dryRun = opts.dryRun === true;
  const cap = Math.max(0, Math.min(Math.floor(Number(opts.cap ?? DEFAULT_RUN_CAP)) || 0, DEFAULT_RUN_CAP));
  const deadline = Number.isFinite(opts.deadline) ? opts.deadline : Infinity;
  const log = typeof opts.log === 'function' ? opts.log : () => {};
  const today = academyDateString(now);

  if (!dryRun && !isReminderWindow(now)) {
    return { skipped: true, reason: 'outside_evening_window', date: today };
  }
  if (!dryRun && typeof opts.notify !== 'function') {
    throw new Error('runAcademyRetentionReminders needs the notify gateway');
  }

  const summary = {
    date: today,
    dryRun,
    cap,
    scanned: 0,
    eligible: 0,
    sent: 0,
    errors: 0,
    deferred: 0,
    chunksSkipped: 0,
    scanTruncated: false,
    outOfTime: false,
    skippedBy: {},
  };
  const oldestActivity = shiftIsoDate(today, -REVIEW_RECENCY_DAYS);
  // Enrollments reach back as far as the last return nudge (retentionReminders.mjs).
  const oldestEnrollment = shiftIsoDate(today, -REMINDER_LOOKBACK_DAYS);
  const nowIso = now.toISOString();
  const dedupeSince = new Date(now.getTime() - 26 * 3600_000).toISOString();
  const outOfTime = () => Date.now() >= deadline;

  let cursor = null;
  for (let page = 0; page < MAX_ENROLLMENT_PAGES; page += 1) {
    if (outOfTime()) { summary.outOfTime = true; break; }
    if (summary.sent >= cap && !dryRun) break;

    // Only players the rules could select: studied within the lookback
    // window, not yet today. Graduates are read too, because a graduate with
    // due review cards is reminded about them (retentionReminders.mjs). The
    // pure module checks all of it again.
    let query = supabase
      .from('academy_enrollments')
      .select('user_id, current_phase, highest_unlocked_phase, streak_days, streak_shields, last_activity_date, graduated_at, started_at')
      .gte('last_activity_date', oldestEnrollment)
      .lt('last_activity_date', today)
      .order('user_id', { ascending: true })
      .limit(ENROLLMENT_PAGE_SIZE);
    if (cursor) query = query.gt('user_id', cursor);
    const { data: enrollments, error } = await query;
    if (error) throw new Error(`academy_enrollments read failed: ${error.message}`);
    const pageRows = Array.isArray(enrollments) ? enrollments : [];
    if (pageRows.length === 0) break;
    cursor = pageRows[pageRows.length - 1].user_id;
    summary.scanned += pageRows.length;

    for (const rows of chunk(pageRows, ID_CHUNK)) {
      if (outOfTime()) { summary.outOfTime = true; break; }
      const room = dryRun ? cap : cap - summary.sent;
      if (room <= 0) break;
      const idChunk = rows.map((r) => r.user_id);

      let dueRows; let noticeRows; let subRows; let gateContext;
      try {
        [dueRows, noticeRows, subRows, gateContext] = await Promise.all([
          readBounded(() => supabase
            .from('academy_review_queue')
            .select('id, user_id, next_review_at, mastered_at, review_lesson_id')
            // in-list: bounded by ID_CHUNK (100)
            .in('user_id', idChunk)
            .is('mastered_at', null)
            .lte('next_review_at', nowIso)
            .order('id', { ascending: true })),
          readBounded(() => supabase
            .from('notifications')
            .select('id, user_id, type, data')
            // in-list: bounded by ID_CHUNK (100)
            .in('user_id', idChunk)
            .eq('type', ACADEMY_REMINDER_TYPE)
            .gte('created_at', dedupeSince)
            .order('id', { ascending: true })),
          readBounded(() => supabase
            .from('push_subscriptions')
            .select('id, user_id')
            // in-list: bounded by ID_CHUNK (100)
            .in('user_id', idChunk)
            .eq('is_active', true)
            .order('id', { ascending: true })),
          loadGateContext(supabase, idChunk, { strict: true }),
        ]);
      } catch (e) {
        // Without the once-per-day read or the preference read this chunk
        // cannot be sent safely. Leave it for the next run.
        summary.chunksSkipped += 1;
        log(`[academy-reminders] chunk skipped: ${e?.message || e}`);
        continue;
      }

      // What each player studied last, for "From The Lessons You Just
      // Finished". Only the copy depends on it, so a failed read sends the
      // plain reminder instead of skipping anyone.
      let recentScopes = new Map();
      try {
        const progressRows = await readBounded(() => supabase
          .from('academy_lesson_progress')
          .select('id, user_id, lesson_id, course_id, phase_id, updated_at, completed_at')
          // in-list: bounded by ID_CHUNK (100)
          .in('user_id', idChunk)
          .gte('updated_at', oldestActivity)
          .order('id', { ascending: true }));
        recentScopes = recentStudyScopes(progressRows);
      } catch (e) {
        log(`[academy-reminders] recent lesson read failed: ${e?.message || e}`);
      }

      const picked = selectAcademyReminders({
        enrollments: rows,
        dueRows,
        gateContext,
        subscribedUserIds: new Set(subRows.map((r) => r.user_id)),
        alreadyReminded: remindedUserIds(noticeRows, today),
        nextCourseHrefs: opts.nextCourseHrefs,
        recentScopes,
        now,
        cap: room,
      });
      summary.eligible += picked.eligible;
      summary.deferred += picked.deferred;
      for (const [reason, n] of Object.entries(picked.skipped)) {
        summary.skippedBy[reason] = (summary.skippedBy[reason] || 0) + n;
      }
      if (dryRun) continue;

      for (const group of chunk(picked.reminders, SEND_CONCURRENCY)) {
        if (outOfTime()) {
          summary.outOfTime = true;
          break;
        }
        const results = await Promise.all(group.map(async (reminder) => {
          try {
            const result = await opts.notify(supabase, {
              userId: reminder.userId,
              type: ACADEMY_REMINDER_TYPE,
              title: reminder.title,
              body: reminder.body,
              url: reminder.url,
              tag: reminder.tag,
              data: {
                source: ACADEMY_REMINDER_SOURCE,
                reminder_date: reminder.reminderDate,
                kind: reminder.kind,
                streak_days: reminder.streakDays,
                due_cards: reminder.dueCount,
                ...(reminder.recentDueCount > 0 ? {
                  recent_due_cards: reminder.recentDueCount,
                  recent_course_id: reminder.recentCourseId,
                } : {}),
              },
            });
            return Boolean(result?.ok);
          } catch {
            return false;
          }
        }));
        for (const ok of results) {
          if (ok) summary.sent += 1; else summary.errors += 1;
        }
      }
    }

    if (pageRows.length < ENROLLMENT_PAGE_SIZE) break;
    if (page === MAX_ENROLLMENT_PAGES - 1) summary.scanTruncated = true;
  }

  if (!dryRun && !outOfTime()) {
    try {
      const prune = await pruneOldPageQuestions(supabase, { now });
      summary.prunedPageQuestions = prune.deleted;
    } catch (e) {
      log(`[academy-reminders] page question prune skipped: ${e?.message || e}`);
    }
  }

  log(`[academy-reminders] ${today} scanned=${summary.scanned} eligible=${summary.eligible} sent=${summary.sent} errors=${summary.errors}`);
  return summary;
}
