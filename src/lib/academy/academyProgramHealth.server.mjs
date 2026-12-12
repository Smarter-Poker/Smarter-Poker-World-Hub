/**
 * POKER ACADEMY: WAVE 1-3 PROGRAM HEALTH AND 1X DIAMOND CAP AUDIT (admin, 2026-12-12)
 * ===========================================================================
 * Server-only. Zero-PII aggregate health metrics for /admin/academy-analytics:
 *
 *   1. Play Limits (public.academy_play_limits):
 *      Saved session time limits, stop-loss buy-ins, and tilt-check pass rate.
 *   2. First Week At The Tables (public.academy_first_week_days):
 *      Active graduate learners, total days completed, Day 1..7 breakdown,
 *      reviewed-hand accuracy, and 7-day finishers.
 *   3. Study Groups (public.academy_study_groups, public.academy_study_group_members):
 *      Total private groups, total member seats, and average group size.
 *      Never reads group names, invite codes, or owner identities.
 *   4. Spaced Review Queue (public.academy_review_queue):
 *      Total Mistake Vault cards, active, due now, mastered, and mastery rate.
 *   5. Course 2 Progress (public.academy_lesson_progress, lesson-c2-*):
 *      Learners started, completed lessons, and learners who finished all 20
 *      Course 2 lessons.
 *   6. Live 1x Diamond Cap Audit (public.academy_milestones):
 *      Verifies every learner stays at or below the strict flat 1x lifetime
 *      ceiling (590 Diamonds across Course 1, Course 2, and First Week).
 *      Returns counts and max only; zero user IDs ever leave this module.
 *
 * Every read is bounded with an explicit .limit(PROGRAM_HEALTH_ROW_LIMIT).
 * A missing table (42P01 / PGRST205) yields empty rows plus a named warning
 * so one unmigrated relation never breaks the rest of the console.
 * ===========================================================================
 */

import { COURSE2_LESSONS } from '../../content/academy/course2/course2Curriculum.mjs';

/** Flat 1x lifetime ceiling: 485 (Course 1) + 70 (Course 2) + 35 (First Week). */
export const ACADEMY_LIFETIME_DIAMOND_CAP = 590;
export const PROGRAM_HEALTH_ROW_LIMIT = 5000;
export const COURSE2_TOTAL_LESSONS = COURSE2_LESSONS.length;

function pct(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function toMs(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim()) return Date.parse(value);
  return NaN;
}

function isMissingRelationError(err) {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /does not exist|relation .* not found|could not find the table/i.test(msg)
  );
}

/**
 * Pure zero-PII aggregator across Wave 1-3 Academy tables.
 * Never returns user IDs, emails, usernames, group names, or invite codes.
 */
export function aggregateAcademyProgramHealth({
  playLimits = [],
  firstWeekDays = [],
  studyGroups = [],
  studyGroupMembers = [],
  reviewQueue = [],
  milestones = [],
  course2Progress = [],
  now = Date.now(),
  cutoffIso = '',
  sampled = false,
} = {}) {
  const nowMs = Number.isFinite(toMs(now)) ? toMs(now) : Date.now();
  const safeCutoff = typeof cutoffIso === 'string' ? cutoffIso : '';

  // 1. Play Limits
  const seenPlayLimitUsers = new Set();
  let playLimitLearners = 0;
  let tiltCheckPassedCount = 0;
  let sessionMinutesSum = 0;
  let sessionMinutesCount = 0;
  let stopLossSum = 0;
  let stopLossCount = 0;

  for (let i = 0; i < (Array.isArray(playLimits) ? playLimits.length : 0); i += 1) {
    const row = playLimits[i];
    if (!row || typeof row !== 'object') continue;
    const key = typeof row.user_id === 'string' && row.user_id.trim()
      ? row.user_id.trim()
      : `__row_${i}`;
    if (seenPlayLimitUsers.has(key)) continue;
    seenPlayLimitUsers.add(key);

    playLimitLearners += 1;
    if (row.tilt_check_passed === true) tiltCheckPassedCount += 1;

    const mins = Number(row.session_minutes);
    if (Number.isFinite(mins) && mins > 0) {
      sessionMinutesSum += mins;
      sessionMinutesCount += 1;
    }
    const buyins = Number(row.stop_loss_buyins);
    if (Number.isFinite(buyins) && buyins > 0) {
      stopLossSum += buyins;
      stopLossCount += 1;
    }
  }

  // 2. First Week At The Tables (Days 1..7)
  const dayCompletionsByDay = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
  const firstWeekDaysByUser = new Map();
  let totalDaysCompleted = 0;
  let firstWeekHandsGraded = 0;
  let firstWeekHandsCorrect = 0;

  for (const row of Array.isArray(firstWeekDays) ? firstWeekDays : []) {
    if (!row || typeof row !== 'object') continue;
    const uid = typeof row.user_id === 'string' ? row.user_id.trim() : '';
    const dayNum = Number(row.day_number);
    if (!uid || !Number.isInteger(dayNum) || dayNum < 1 || dayNum > 7) continue;

    let userDays = firstWeekDaysByUser.get(uid);
    if (!userDays) {
      userDays = new Set();
      firstWeekDaysByUser.set(uid, userDays);
    }
    if (userDays.has(dayNum)) continue;
    userDays.add(dayNum);

    dayCompletionsByDay[dayNum] += 1;
    totalDaysCompleted += 1;
    if (typeof row.hand_correct === 'boolean') {
      firstWeekHandsGraded += 1;
      if (row.hand_correct) firstWeekHandsCorrect += 1;
    }
  }

  let completedAllSevenCount = 0;
  for (const daysSet of firstWeekDaysByUser.values()) {
    if (daysSet.size === 7) completedAllSevenCount += 1;
  }

  // 3. Study Groups (aggregate counts only; no names or invite codes)
  const groupIds = new Set();
  for (let i = 0; i < (Array.isArray(studyGroups) ? studyGroups.length : 0); i += 1) {
    const row = studyGroups[i];
    if (!row || typeof row !== 'object') continue;
    const gid = typeof row.id === 'string' && row.id.trim() ? row.id.trim() : `__group_${i}`;
    groupIds.add(gid);
  }
  const totalGroups = groupIds.size;

  const seenMemberKeys = new Set();
  let totalMembers = 0;
  for (let i = 0; i < (Array.isArray(studyGroupMembers) ? studyGroupMembers.length : 0); i += 1) {
    const row = studyGroupMembers[i];
    if (!row || typeof row !== 'object') continue;
    const gid = typeof row.group_id === 'string' ? row.group_id.trim() : '';
    if (!gid) continue;
    const uid = typeof row.user_id === 'string' ? row.user_id.trim() : '';
    if (uid) {
      const mKey = `${gid}\u0000${uid}`;
      if (seenMemberKeys.has(mKey)) continue;
      seenMemberKeys.add(mKey);
    }
    totalMembers += 1;
  }
  const avgGroupSize = totalGroups > 0 ? round1(totalMembers / totalGroups) : 0;

  // 4. Spaced Review Queue (Mistake Vault)
  const seenReviewIds = new Set();
  let totalCards = 0;
  let activeCards = 0;
  let dueNowCards = 0;
  let masteredCards = 0;

  for (let i = 0; i < (Array.isArray(reviewQueue) ? reviewQueue.length : 0); i += 1) {
    const row = reviewQueue[i];
    if (!row || typeof row !== 'object') continue;
    if (typeof row.id === 'string' && row.id.trim()) {
      const rid = row.id.trim();
      if (seenReviewIds.has(rid)) continue;
      seenReviewIds.add(rid);
    }
    totalCards += 1;
    const isMastered = row.mastered_at != null && String(row.mastered_at).trim() !== '';
    if (isMastered) {
      masteredCards += 1;
    } else {
      activeCards += 1;
      const rawNext = row.next_review_at;
      if (rawNext == null || String(rawNext).trim() === '') {
        dueNowCards += 1;
      } else {
        const dueMs = toMs(rawNext);
        if (Number.isFinite(dueMs) && dueMs <= nowMs) {
          dueNowCards += 1;
        }
      }
    }
  }

  // 5. Course 2 Progress (lesson-c2-*)
  const c2StartedUsers = new Set();
  const c2CompletedByUser = new Map();

  for (const row of Array.isArray(course2Progress) ? course2Progress : []) {
    if (!row || typeof row !== 'object') continue;
    const uid = typeof row.user_id === 'string' ? row.user_id.trim() : '';
    const lessonId = typeof row.lesson_id === 'string' ? row.lesson_id.trim() : '';
    if (!uid || !lessonId.startsWith('lesson-c2-')) continue;

    c2StartedUsers.add(uid);
    const isCompleted =
      row.status === 'completed'
        ? row.completed_at !== null
        : row.status == null && row.completed_at != null && String(row.completed_at).trim() !== '';
    if (isCompleted) {
      let completedSet = c2CompletedByUser.get(uid);
      if (!completedSet) {
        completedSet = new Set();
        c2CompletedByUser.set(uid, completedSet);
      }
      completedSet.add(lessonId);
    }
  }

  let totalLessonsCompleted = 0;
  let learnersCompletedAll = 0;
  for (const completedSet of c2CompletedByUser.values()) {
    totalLessonsCompleted += completedSet.size;
    if (completedSet.size >= COURSE2_TOTAL_LESSONS) {
      learnersCompletedAll += 1;
    }
  }

  // 6. Live 1x Diamond Cap Audit (zero user IDs returned)
  const diamondsByUser = new Map();
  let totalMilestonesCount = 0;
  let totalDiamondsPaidAllTime = 0;
  let totalDiamondsPaidInRange = 0;

  for (const row of Array.isArray(milestones) ? milestones : []) {
    if (!row || typeof row !== 'object') continue;
    totalMilestonesCount += 1;
    const rawAwarded = Math.floor(Number(row.diamonds_awarded));
    const awarded = Number.isFinite(rawAwarded) && rawAwarded > 0 ? rawAwarded : 0;
    if (awarded <= 0) continue;

    totalDiamondsPaidAllTime += awarded;
    if (!safeCutoff || (typeof row.awarded_at === 'string' && row.awarded_at >= safeCutoff)) {
      totalDiamondsPaidInRange += awarded;
    }

    const uid = typeof row.user_id === 'string' ? row.user_id.trim() : '';
    if (uid) {
      diamondsByUser.set(uid, (diamondsByUser.get(uid) || 0) + awarded);
    }
  }

  let maxDiamondsSingleLearner = 0;
  let earnersAboveCapCount = 0;
  for (const total of diamondsByUser.values()) {
    if (total > maxDiamondsSingleLearner) maxDiamondsSingleLearner = total;
    if (total > ACADEMY_LIFETIME_DIAMOND_CAP) earnersAboveCapCount += 1;
  }

  return {
    playLimits: {
      totalLearners: playLimitLearners,
      tiltCheckPassedCount,
      tiltCheckPassRatePct: pct(tiltCheckPassedCount, playLimitLearners),
      avgSessionMinutes: sessionMinutesCount > 0 ? round1(sessionMinutesSum / sessionMinutesCount) : 0,
      avgStopLossBuyins: stopLossCount > 0 ? round1(stopLossSum / stopLossCount) : 0,
    },
    firstWeek: {
      activeLearners: firstWeekDaysByUser.size,
      totalDaysCompleted,
      dayCompletionsByDay,
      handAccuracyPct: pct(firstWeekHandsCorrect, firstWeekHandsGraded),
      completedAllSevenCount,
    },
    studyGroups: {
      totalGroups,
      totalMembers,
      avgGroupSize,
    },
    spacedReview: {
      totalCards,
      activeCards,
      dueNowCards,
      masteredCards,
      masteryRatePct: pct(masteredCards, totalCards),
    },
    course2: {
      learnersStarted: c2StartedUsers.size,
      totalLessonsCompleted,
      learnersCompletedAll,
    },
    diamondCapAudit: {
      capDiamonds: ACADEMY_LIFETIME_DIAMOND_CAP,
      totalMilestonesCount,
      totalDiamondsPaidAllTime,
      totalDiamondsPaidInRange,
      uniqueEarners: diamondsByUser.size,
      maxDiamondsSingleLearner,
      earnersAboveCapCount,
      withinCap: earnersAboveCapCount === 0,
    },
    sampled: Boolean(sampled),
  };
}

async function readBoundedTable(tableName, queryPromise) {
  const res = await queryPromise;
  if (res?.error) {
    if (isMissingRelationError(res.error)) {
      return { rows: [], sampled: false, warning: `${tableName} table not yet migrated` };
    }
    throw res.error;
  }
  const rows = Array.isArray(res?.data) ? res.data : [];
  return { rows, sampled: rows.length >= PROGRAM_HEALTH_ROW_LIMIT, warning: null };
}

/**
 * Bounded parallel loader for Wave 1-3 program health & 1x Diamond cap audit.
 * Selects minimal non-PII columns with explicit .limit(5000) on every query.
 * Missing tables degrade to empty rows + named warnings; unexpected errors throw.
 */
export async function loadAcademyProgramHealth(supabase, { cutoffIso = '', now = Date.now() } = {}) {
  const results = await Promise.all([
    readBoundedTable(
      'academy_play_limits',
      supabase
        .from('academy_play_limits')
        .select('user_id, session_minutes, stop_loss_buyins, tilt_check_passed')
        .order('updated_at', { ascending: false })
        .limit(PROGRAM_HEALTH_ROW_LIMIT)
    ),
    readBoundedTable(
      'academy_first_week_days',
      supabase
        .from('academy_first_week_days')
        .select('user_id, day_number, hand_correct')
        .order('created_at', { ascending: false })
        .limit(PROGRAM_HEALTH_ROW_LIMIT)
    ),
    readBoundedTable(
      'academy_study_groups',
      supabase
        .from('academy_study_groups')
        .select('id')
        .order('created_at', { ascending: false })
        .limit(PROGRAM_HEALTH_ROW_LIMIT)
    ),
    readBoundedTable(
      'academy_study_group_members',
      supabase
        .from('academy_study_group_members')
        .select('group_id')
        .order('joined_at', { ascending: false })
        .limit(PROGRAM_HEALTH_ROW_LIMIT)
    ),
    readBoundedTable(
      'academy_review_queue',
      supabase
        .from('academy_review_queue')
        .select('id, next_review_at, mastered_at')
        .order('updated_at', { ascending: false })
        .limit(PROGRAM_HEALTH_ROW_LIMIT)
    ),
    readBoundedTable(
      'academy_milestones',
      supabase
        .from('academy_milestones')
        .select('user_id, diamonds_awarded, awarded_at')
        .order('awarded_at', { ascending: false })
        .limit(PROGRAM_HEALTH_ROW_LIMIT)
    ),
    readBoundedTable(
      'academy_lesson_progress',
      supabase
        .from('academy_lesson_progress')
        .select('user_id, lesson_id, status, completed_at')
        .eq('phase_id', 'course-2')
        .order('updated_at', { ascending: false })
        .limit(PROGRAM_HEALTH_ROW_LIMIT)
    ),
  ]);

  const [
    playLimitsRes,
    firstWeekRes,
    studyGroupsRes,
    studyGroupMembersRes,
    reviewQueueRes,
    milestonesRes,
    course2Res,
  ] = results;

  const warnings = results.map((r) => r.warning).filter(Boolean);
  const sampled = results.some((r) => r.sampled);

  if (sampled) {
    warnings.push('program health read a capped sample');
  }

  return {
    programHealth: aggregateAcademyProgramHealth({
      playLimits: playLimitsRes.rows,
      firstWeekDays: firstWeekRes.rows,
      studyGroups: studyGroupsRes.rows,
      studyGroupMembers: studyGroupMembersRes.rows,
      reviewQueue: reviewQueueRes.rows,
      milestones: milestonesRes.rows,
      course2Progress: course2Res.rows,
      now,
      cutoffIso,
      sampled,
    }),
    warnings,
  };
}
