/**
 * POKER ACADEMY: GRADUATE FIRST-SEAT FUNNEL AND COURSE 1 SUMMARY (admin, 2026-12-11)
 * ===========================================================================
 * Server-only. Two owner views for /admin/academy-analytics.
 *
 * 1. Graduate funnel, all Course 1 graduates to date:
 *      graduated                      academy_enrollments.graduated_at, or the
 *                                     first passed capstone attempt
 *      saw the First Seat card        anonymous first_seat_seen telemetry,
 *      pressed Take My Seat           first_seat_pressed; once per browser
 *                                     (firstSeatTracking.mjs)
 *      took a Club Arena seat         a table_seats row joined at or after
 *                                     graduation
 *      finished 20 hands              20 hand_history rows dealt to that
 *                                     graduate at or after graduation
 *    Club Arena keeps its first-twenty session only in the browser, so the
 *    seat and the hands come from the shared tables it already writes. The
 *    card steps are anonymous browser counts and the table steps are
 *    graduates, so the units are named on every row and the table steps are
 *    not limited to graduates who pressed the card.
 *
 * 2. Course 1 completion and drop-off summary, from the learning report's
 *    lesson funnel (every Course 1 lesson, all learners to date).
 * Horses are players: nothing here reads is_horse.
 * ===========================================================================
 */

import { CAPSTONE_EXAM } from '../../content/academy/curriculum.js';
import { FIRST_SEAT_PRESSED_EVENT, FIRST_SEAT_SEEN_EVENT } from './firstSeatTracking.mjs';

export const GRADUATE_TARGET_HANDS = 20;
/** Most graduates followed to the table in one report; the rest are named as sampled. */
export const GRADUATE_FOLLOW_LIMIT = 500;
export const GRADUATE_READ_SIZE = 1000;
const LOOKUP_CONCURRENCY = 8;

export const GRADUATE_FUNNEL_STEPS = Object.freeze([
  { key: 'graduated', label: 'Graduated Course 1', unit: 'Graduates' },
  { key: 'saw_card', label: 'Saw The First Seat Card', unit: 'Browsers' },
  { key: 'pressed', label: 'Pressed Take My Seat', unit: 'Browsers' },
  { key: 'seated', label: 'Took A Club Arena Seat', unit: 'Graduates' },
  { key: 'hands_20', label: `Finished ${GRADUATE_TARGET_HANDS} Hands`, unit: 'Graduates' },
]);

function whole(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function pct(part, whole_) {
  return whole_ > 0 ? Math.round((part / whole_) * 1000) / 10 : 0;
}

/** Funnel rows from counts. Rates are this row over the row above, and over graduates. */
export function buildGraduateFunnel(counts) {
  const source = counts && typeof counts === 'object' ? counts : {};
  const graduated = whole(source.graduated);
  let previous = graduated;
  return GRADUATE_FUNNEL_STEPS.map((step, index) => {
    const count = whole(source[step.key]);
    const row = {
      order: index + 1,
      key: step.key,
      label: step.label,
      unit: step.unit,
      count,
      stepConversionPct: index === 0 ? (graduated > 0 ? 100 : 0) : pct(count, previous),
      overallConversionPct: index === 0 ? (graduated > 0 ? 100 : 0) : pct(count, graduated),
    };
    previous = count;
    return row;
  });
}

/** user_id -> earliest graduation time from enrollment and capstone rows. */
export function graduationTimes(enrollments, capstones) {
  const times = new Map();
  const keep = (userId, at) => {
    const ms = Date.parse(at || '');
    if (typeof userId !== 'string' || !userId || !Number.isFinite(ms)) return;
    if (!times.has(userId) || ms < times.get(userId)) times.set(userId, ms);
  };
  for (const row of Array.isArray(enrollments) ? enrollments : []) keep(row?.user_id, row?.graduated_at);
  for (const row of Array.isArray(capstones) ? capstones : []) if (row?.passed !== false) keep(row?.user_id, row?.graded_at);
  return times;
}

async function readPaged(build, maxPages = 5) {
  const rows = [];
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * GRADUATE_READ_SIZE;
    const { data, error } = await build().range(from, from + GRADUATE_READ_SIZE - 1);
    if (error) throw error;
    const batch = Array.isArray(data) ? data : [];
    rows.push(...batch);
    if (batch.length < GRADUATE_READ_SIZE) return rows;
  }
  return rows;
}

async function countEvents(supabase, eventType) {
  const { count, error } = await supabase
    .from('academy_funnel_events')
    .select('id', { count: 'exact', head: true })
    .eq('event_type', eventType);
  if (error) throw error;
  return whole(count);
}

async function mapLimited(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return out;
}

/** Did this graduate sit at a table, and play 20 hands, at or after graduating? */
export async function followGraduateToTable(supabase, userId, graduatedAtMs) {
  const since = new Date(graduatedAtMs).toISOString();
  const { data: seats, error: seatError } = await supabase
    .from('table_seats')
    .select('id')
    .eq('user_id', userId)
    .gte('joined_at', since)
    .limit(1);
  if (seatError) throw seatError;
  if (!Array.isArray(seats) || seats.length === 0) return { seated: false, hands: 0 };
  // idx_hand_history_players_gin answers the containment; LIMIT stops at 20.
  const { data: hands, error: handError } = await supabase
    .from('hand_history')
    .select('id')
    .contains('players', [{ userId }])
    .gte('created_at', since)
    .limit(GRADUATE_TARGET_HANDS);
  if (handError) throw handError;
  return { seated: true, hands: Array.isArray(hands) ? hands.length : 0 };
}

/** { steps, sampled, followed } for the admin route; throws on a database error. */
export async function loadGraduateFunnel(supabase) {
  const [enrollments, capstones, saw, pressed] = await Promise.all([
    readPaged(() => supabase.from('academy_enrollments').select('user_id, graduated_at')
      .not('graduated_at', 'is', null).order('user_id', { ascending: true })),
    readPaged(() => supabase.from('academy_assessment_attempts').select('user_id, graded_at, passed')
      .eq('target_id', CAPSTONE_EXAM.id).eq('passed', true).order('graded_at', { ascending: true })),
    countEvents(supabase, FIRST_SEAT_SEEN_EVENT),
    countEvents(supabase, FIRST_SEAT_PRESSED_EVENT),
  ]);
  const times = graduationTimes(enrollments, capstones);
  // Most recent graduates first: they are the ones the card is working on now.
  const graduates = [...times.entries()].sort((a, b) => b[1] - a[1]);
  const followed = graduates.slice(0, GRADUATE_FOLLOW_LIMIT);
  const results = await mapLimited(followed, LOOKUP_CONCURRENCY, ([userId, at]) => followGraduateToTable(supabase, userId, at));
  const seated = results.filter((r) => r.seated).length;
  const hands20 = results.filter((r) => r.seated && r.hands >= GRADUATE_TARGET_HANDS).length;
  return {
    sampled: graduates.length > followed.length,
    followed: followed.length,
    steps: buildGraduateFunnel({ graduated: graduates.length, saw_card: saw, pressed, seated, hands_20: hands20 }),
  };
}

/**
 * Course 1 completion and drop-off from learningReport.lessonFunnel rows
 * (buildLessonFunnel in pages/api/admin/academy-analytics.js).
 */
export function buildCourse1Summary(lessonFunnel, { topN = 3 } = {}) {
  const rows = Array.isArray(lessonFunnel) ? lessonFunnel.filter((r) => r && typeof r.lessonId === 'string') : [];
  if (rows.length === 0) return null;
  const first = rows[0];
  const last = rows[rows.length - 1];
  const startedFirst = whole(first.reached);
  const completedLast = whole(last.completed);
  const byLoss = rows
    .map((r) => ({
      order: r.order,
      lessonId: r.lessonId,
      title: r.title,
      // A learner is lost at a lesson by stalling inside it or by finishing
      // it and never opening the next one.
      lost: whole(r.stalledInLesson) + (r.dropOffPct == null ? 0 : whole(r.stoppedAfter)),
      reached: whole(r.reached),
    }))
    .filter((r) => r.lost > 0)
    .map((r) => ({ ...r, lostPct: pct(r.lost, r.reached) }))
    .sort((a, b) => b.lost - a.lost || b.lostPct - a.lostPct || a.order - b.order);
  const completions = rows.reduce((sum, r) => sum + whole(r.completed), 0);
  const reaches = rows.reduce((sum, r) => sum + whole(r.reached), 0);
  return {
    lessons: rows.length,
    startedFirst,
    completedLast,
    throughPct: pct(completedLast, startedFirst),
    lessonCompletionPct: pct(completions, reaches),
    biggestLosses: byLoss.slice(0, Math.max(0, topN)),
  };
}
