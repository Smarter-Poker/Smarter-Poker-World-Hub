/**
 * POKER ACADEMY: PLAY WITHIN YOUR LIMITS + FIRST WEEK AT THE TABLES (server)
 * ===========================================================================
 * GET/POST /api/training/academy/play-limits
 *   The responsible-play page at the end of Course 1. POST saves a time limit
 *   and a stop-loss once the tilt check is answered (public.academy_play_limits).
 *   The Academy home offers the First Seat card only after this.
 *
 * GET/POST /api/training/academy/first-week
 *   The 7-day plan for a Course 1 graduate with saved limits. GET returns the
 *   plan and today's hand (no key); GET ?part=coaching returns session
 *   coaching from the caller's own hands. POST completes the next
 *   day: the goal confirmed and the day's hand answered. The day row
 *   (public.academy_first_week_days) is the evidence; its keys make a day
 *   complete once and at most one day per Chicago date. The receipt
 *   (academy_milestones 'academy_first_week_day:day-<n>') and the payment
 *   (award_diamonds_v2, reference 'academy_first_week_day:day-<n>:<user>')
 *   follow the same receipt-then-ledger path as every Academy reward, so a
 *   refused or lost award stays collectible and nothing pays twice. Reward
 *   rules: src/content/academy/firstWeekPlan.mjs.
 *
 * Coaching reads the graduate's recent Club Arena Hold'em hands through the
 * read-only service-role function public.academy_recent_holdem_hands
 * (migration 20261211160200) and
 * src/lib/academy/sessionCoaching.mjs. If the hands cannot be read, the plan
 * still works and says so.
 * ===========================================================================
 */

import { chicagoDateString } from './academyEngine.server.js';
import { academyAwardVerdict, reconcileAcademyMilestoneFromLedger, verdictPaidElsewhere } from './academyRewardLedger.server.mjs';
import { COACHING_HAND_LIMIT, COACHING_WINDOW_DAYS, coachRecentHands } from './sessionCoaching.mjs';
import { validatePlayLimits } from '../../content/academy/playWithinLimits.mjs';
import { FIRST_WEEK_DAYS, FIRST_WEEK_PLAN, FIRST_WEEK_REWARD_ACTION_KEY, firstWeekDay } from '../../content/academy/firstWeekPlan.mjs';
import { firstWeekHandForDay, publicFirstWeekHand } from '../../content/academy/firstWeekHands.server.mjs';
import { lessonHrefForTopic } from '../../content/academy/lessonRegistry.mjs';

const MISSING = new Set(['42P01', '42883', 'PGRST202', 'PGRST205']);
export const isMissingObject = (error) => MISSING.has(String(error?.code || ''));

export function firstWeekMilestoneKey(day) {
  return `${FIRST_WEEK_REWARD_ACTION_KEY}:day-${day}`;
}

/** The saved limits of a learner, or null (also null before the table is installed). */
export async function loadPlayLimits(db, uid) {
  const { data, error } = await db.from('academy_play_limits')
    .select('session_minutes, stop_loss_buyins, updated_at').eq('user_id', uid).maybeSingle();
  if (error) {
    if (isMissingObject(error)) return null;
    throw error;
  }
  return data ? { sessionMinutes: data.session_minutes, stopLossBuyins: data.stop_loss_buyins, savedAt: data.updated_at } : null;
}

/** Pure: where the learner is in the week. */
export function firstWeekState({ rows = [], today }) {
  const done = new Map((rows || []).map((row) => [Number(row.day_number), row]));
  let completed = 0;
  while (done.has(completed + 1)) completed += 1;
  const nextDay = completed >= FIRST_WEEK_DAYS ? null : completed + 1;
  const doneToday = (rows || []).some((row) => String(row.completed_on) === today);
  return {
    completedDays: completed,
    nextDay,
    finished: nextDay === null,
    availableToday: nextDay !== null && !doneToday,
    doneToday,
    days: FIRST_WEEK_PLAN.map((entry) => ({
      day: entry.day, title: entry.title, goal: entry.goal, lessonHref: lessonHrefForTopic(entry.topic),
      completed: done.has(entry.day), handCorrect: done.has(entry.day) ? Boolean(done.get(entry.day).hand_correct) : null,
    })),
  };
}

async function authenticate(req, res, deps) {
  if (deps.rateLimit && !deps.rateLimit(req, res)) return null;
  const token = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) { res.status(401).json({ success: false, error: 'Authentication required' }); return null; }
  try {
    const supabase = typeof deps.supabase === 'function' ? deps.supabase() : deps.supabase;
    const resolved = await deps.getUser(req, supabase);
    if (resolved?.error || !resolved?.user?.id) { res.status(401).json({ success: false, error: 'Invalid token' }); return null; }
    return { supabase, user: resolved.user };
  } catch {
    res.status(401).json({ success: false, error: 'Invalid token' });
    return null;
  }
}

function headers(res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');
}

export function createPlayLimitsHandler(deps = {}) {
  return async function handler(req, res) {
    headers(res);
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    const auth = await authenticate(req, res, deps);
    if (!auth) return undefined;
    const { supabase, user } = auth;
    try {
      if (req.method === 'POST') {
        const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
        const checked = validatePlayLimits(body);
        if (!checked.ok) return res.status(422).json({ success: false, code: 'ACADEMY_LIMITS_INVALID', error: checked.error });
        const nowIso = new Date(deps.now ? deps.now() : Date.now()).toISOString();
        const { error } = await supabase.from('academy_play_limits').upsert({
          user_id: user.id, ...checked.value, tilt_check_passed: true, updated_at: nowIso,
        }, { onConflict: 'user_id' });
        if (error) {
          if (isMissingObject(error)) return res.status(503).json({ success: false, code: 'ACADEMY_MIGRATION_PENDING', error: 'Saving Limits Is Not Available Yet. Please Try Again Shortly.' });
          throw error;
        }
      }
      return res.status(200).json({ success: true, limits: await loadPlayLimits(supabase, user.id) });
    } catch (error) {
      try { deps.reportError?.(error, req); } catch {}
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  };
}

async function loadCoaching(db, uid, now) {
  const since = new Date(now - COACHING_WINDOW_DAYS * 86_400_000).toISOString();
  const { data, error } = await db.rpc('academy_recent_holdem_hands', { p_user_id: uid, p_since: since, p_limit: COACHING_HAND_LIMIT });
  if (error) return { status: 'unavailable', handsAnalyzed: 0 };
  try {
    return { ...coachRecentHands(data || [], uid), windowDays: COACHING_WINDOW_DAYS };
  } catch {
    return { status: 'unavailable', handsAnalyzed: 0 };
  }
}

export function createFirstWeekHandler(deps = {}) {
  return async function handler(req, res) {
    headers(res);
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    const auth = await authenticate(req, res, deps);
    if (!auth) return undefined;
    const { supabase, user } = auth;
    const now = deps.now ? deps.now() : Date.now();
    const today = chicagoDateString(new Date(now));
    try {
      const { data: enrollment, error: enrollErr } = await supabase.from('academy_enrollments')
        .select('graduated_at').eq('user_id', user.id).maybeSingle();
      if (enrollErr) throw enrollErr;
      if (!enrollment?.graduated_at) {
        return res.status(403).json({ success: false, code: 'ACADEMY_NOT_GRADUATED', error: 'The First Week Plan Opens When You Graduate From Course 1.' });
      }
      const limits = await loadPlayLimits(supabase, user.id);
      if (!limits) {
        return res.status(403).json({ success: false, code: 'ACADEMY_LIMITS_REQUIRED', error: 'Save Your Limits First: Play Within Your Limits.' });
      }
      // Coaching is its own read (GET ?part=coaching): the plan never waits
      // for a long hand history, and a failed read leaves the plan working.
      if (req.method === 'GET' && req.query?.part === 'coaching') {
        return res.status(200).json({ success: true, coaching: await loadCoaching(supabase, user.id, now) });
      }
      const readRows = async () => {
        const { data, error } = await supabase.from('academy_first_week_days')
          .select('day_number, completed_on, hand_correct').eq('user_id', user.id);
        if (error) throw error;
        return data || [];
      };
      let rows;
      try { rows = await readRows(); } catch (error) {
        if (isMissingObject(error)) return res.status(503).json({ success: false, code: 'ACADEMY_MIGRATION_PENDING', error: 'The First Week Plan Is Not Available Yet. Please Try Again Shortly.' });
        throw error;
      }

      let completion = null;
      if (req.method === 'POST') {
        const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
        const day = Number(body.day);
        const state = firstWeekState({ rows, today });
        const already = rows.find((row) => Number(row.day_number) === day);
        const hand = firstWeekHandForDay(day);
        if (!hand) return res.status(400).json({ success: false, error: 'Unknown Day.' });
        if (!already) {
          if (state.nextDay !== day) {
            return res.status(409).json({ success: false, code: 'ACADEMY_FIRST_WEEK_ORDER', error: 'Finish The Days In Order.' });
          }
          if (state.doneToday) {
            return res.status(409).json({ success: false, code: 'ACADEMY_FIRST_WEEK_TOMORROW', error: 'One Day At A Time. Come Back Tomorrow For The Next Day.' });
          }
          if (body.goalDone !== true) {
            return res.status(422).json({ success: false, code: 'ACADEMY_FIRST_WEEK_GOAL', error: 'Tick The Goal When You Have Done It.' });
          }
          const selected = typeof body.selectedOptionId === 'string' ? body.selectedOptionId : '';
          if (!hand.options.some((option) => option.id === selected)) {
            return res.status(422).json({ success: false, code: 'ACADEMY_ANSWER_REQUIRED', error: 'Choose An Answer For The Hand.' });
          }
          const { error: insertErr } = await supabase.from('academy_first_week_days').insert({
            user_id: user.id, day_number: day, completed_on: today, hand_id: hand.id,
            selected_option_id: selected, hand_correct: selected === hand.correctOptionId,
          });
          // 23505: a concurrent request finished this day, or another day today.
          if (insertErr && insertErr.code !== '23505') throw insertErr;
          rows = await readRows();
          if (!rows.some((row) => Number(row.day_number) === day)) {
            return res.status(409).json({ success: false, code: 'ACADEMY_FIRST_WEEK_TOMORROW', error: 'One Day At A Time. Come Back Tomorrow For The Next Day.' });
          }
        }
        const stored = rows.find((row) => Number(row.day_number) === day);
        const reward = await payFirstWeekDay(supabase, user.id, day, deps);
        completion = {
          day, title: firstWeekDay(day)?.title || '', handCorrect: Boolean(stored?.hand_correct),
          correctOptionId: hand.correctOptionId, explanation: hand.explanation, reward,
        };
      }

      const state = firstWeekState({ rows, today });
      const todayHand = state.nextDay ? publicFirstWeekHand(firstWeekHandForDay(state.nextDay)) : null;
      return res.status(200).json({ success: true, today, limits, ...state, todayHand, completion });
    } catch (error) {
      try { deps.reportError?.(error, req); } catch {}
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  };
}

/**
 * Receipt first, then the idempotent award, then the receipt amount. A
 * refusal (cap, outage, catalog not installed) leaves the receipt at zero
 * with its reason, and POST /api/training/academy/rewards collects it later.
 */
export async function payFirstWeekDay(db, uid, day, deps = {}) {
  const milestoneKey = firstWeekMilestoneKey(day);
  const { data: held, error: heldErr } = await db.from('academy_milestones')
    .select('id, diamonds_awarded').eq('user_id', uid).eq('milestone_key', milestoneKey).maybeSingle();
  if (heldErr) throw heldErr;
  if (held && Number(held.diamonds_awarded) > 0) return { diamondsAwarded: 0, awardReason: 'already_awarded', milestoneKey };
  if (!held) {
    const { error } = await db.from('academy_milestones').upsert({
      user_id: uid, milestone_key: milestoneKey, badge_slug: 'first-week-day', diamonds_awarded: 0, award_reason: 'pending',
    }, { onConflict: 'user_id,milestone_key', ignoreDuplicates: true });
    if (error) throw error;
  }
  const canAward = deps.serviceRoleConfigured !== undefined ? Boolean(deps.serviceRoleConfigured) : Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!canAward || typeof deps.awardFn !== 'function') return { diamondsAwarded: 0, awardReason: 'pending', milestoneKey };
  const verdict = academyAwardVerdict(await deps.awardFn(db, {
    p_user_id: uid,
    p_action_key: FIRST_WEEK_REWARD_ACTION_KEY,
    p_reference_id: `${milestoneKey}:${uid}`,
    p_target_id: `day-${day}`,
    p_metadata: { source: 'zero_to_hero_academy', first_week_day: day },
  }));
  if (verdict.awarded > 0) {
    const { error } = await db.from('academy_milestones').update({ diamonds_awarded: verdict.awarded, award_reason: verdict.reason })
      .eq('user_id', uid).eq('milestone_key', milestoneKey).eq('diamonds_awarded', 0);
    if (error) throw error;
  } else if (verdictPaidElsewhere(verdict)) {
    await reconcileAcademyMilestoneFromLedger(db, { uid, milestoneKey });
  } else {
    const { error } = await db.from('academy_milestones').update({ award_reason: verdict.reason })
      .eq('user_id', uid).eq('milestone_key', milestoneKey).eq('diamonds_awarded', 0);
    if (error) throw error;
  }
  return { diamondsAwarded: verdict.awarded, awardReason: verdict.reason, milestoneKey };
}
