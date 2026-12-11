/**
 * /api/training/academy/study-groups
 * ═══════════════════════════════════════════════════════════════════════════
 * The signed-in learner's Poker Academy study groups.
 *
 *   GET                                    my groups and each member's progress
 *   POST { action: 'create', name, goalLessons }   start a group (I am its first member)
 *   POST { action: 'join', code }                  join a friend's group by its code
 *   POST { action: 'leave', groupId }              leave a group
 *
 * Who is asking always comes from the verified session token, never from the
 * request body or the query string. Every read and write goes through the
 * service-role functions installed by
 * supabase/migrations/20261211145537_academy_study_group_functions.sql, which own the
 * rules: 8 members a group, 3 groups a learner, 3 new groups a day and 10
 * wrong codes an hour. A write answers with the fresh board, so the page
 * never has to guess what changed.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { getServerUserWithFallback } from '../../../../src/lib/serverAuth.js';
import { createClient } from '../../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit.js';
import { withTiming } from '../../../../src/utils/trainingApiUtils.js';
import { reportApiError } from '../../../../src/lib/apiErrorHandler.js';
import {
  STUDY_GROUP_STATUS,
  cleanGoal,
  cleanGroupName,
  isStudyGroupId,
  isValidGroupName,
  normalizeInviteCode,
  publicStudyGroups,
  studyGroupMessage,
} from '../../../../src/lib/academy/studyGroups.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }
  return _supabase;
}

function refuse(res, code) {
  return res.status(STUDY_GROUP_STATUS[code] || 503).json({ success: false, code, error: studyGroupMessage(code) });
}

async function loadBoard(supabase, userId) {
  const { data, error } = await supabase.rpc('fn_academy_study_group_board', { p_user: userId });
  if (error) throw new Error(`study group board: ${error.message || error.code || 'failed'}`);
  return publicStudyGroups(data);
}

/** One write, already validated. Returns the database's { ok, error, ... }. */
async function runWrite(supabase, userId, body) {
  if (body.action === 'create') {
    const name = cleanGroupName(body.name);
    if (!isValidGroupName(name)) return { ok: false, error: 'bad_name' };
    const goal = body.goalLessons === undefined || body.goalLessons === null ? cleanGoal(20) : cleanGoal(body.goalLessons);
    if (goal === null) return { ok: false, error: 'bad_goal' };
    return callWrite(supabase, 'fn_academy_study_group_create', { p_user: userId, p_name: name, p_goal_lessons: goal });
  }
  if (body.action === 'join') {
    const code = normalizeInviteCode(body.code);
    if (!code) return { ok: false, error: 'bad_code' };
    return callWrite(supabase, 'fn_academy_study_group_join', { p_user: userId, p_code: code });
  }
  if (!isStudyGroupId(body.groupId)) return { ok: false, error: 'not_member' };
  return callWrite(supabase, 'fn_academy_study_group_leave', { p_user: userId, p_group: body.groupId });
}

async function callWrite(supabase, fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message || error.code || 'failed'}`);
  if (!data || typeof data !== 'object') throw new Error(`${fn}: empty answer`);
  return data;
}

export function createAcademyStudyGroupsHandler(deps = {}) {
  return async function handler(req, res) {
    try {
      withTiming(res);
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Vary', 'Authorization');
      if (req.method !== 'GET' && req.method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ success: false, error: 'Method not allowed' });
      }
      const limit = req.method === 'GET' ? LIMITS.read : LIMITS.write;
      if (!(deps.rateLimitFn || applyRateLimit)(req, res, limit)) return;

      const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (!token) return res.status(401).json({ success: false, error: 'Authentication required' });
      const supabase = deps.supabase || getSupabase();
      const { user, error: authError } = await (deps.getUser || getServerUserWithFallback)(req, supabase);
      if (authError || !user?.id) return res.status(401).json({ success: false, error: 'Invalid token' });

      if (req.method === 'GET') {
        return res.status(200).json({ success: true, userId: user.id, groups: await loadBoard(supabase, user.id) });
      }

      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      if (!['create', 'join', 'leave'].includes(body.action)) {
        return res.status(400).json({ success: false, code: 'bad_action', error: 'Choose Create, Join Or Leave.' });
      }
      // A page left open under another account must not act for this one.
      if (body.expectedUserId && body.expectedUserId !== user.id) {
        return res.status(409).json({ success: false, code: 'ACADEMY_READER_ACCOUNT_CHANGED',
          error: 'Reopen Your Study Group Under The Current Account.' });
      }
      const result = await runWrite(supabase, user.id, body);
      if (result.ok !== true) return refuse(res, typeof result.error === 'string' ? result.error : 'try_again');
      return res.status(200).json({
        success: true,
        userId: user.id,
        action: body.action,
        groupId: isStudyGroupId(result.group_id) ? result.group_id : null,
        alreadyMember: result.already_member === true,
        groupRemoved: result.group_removed === true,
        groups: await loadBoard(supabase, user.id),
      });
    } catch (error) {
      try { reportApiError(error, req); } catch (_) {}
      console.warn('[AcademyStudyGroups] Error:', error?.message || error);
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  };
}

export default createAcademyStudyGroupsHandler();
