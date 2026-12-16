/**
 * GET / POST / PATCH /api/training/coach-assignments
 * -----------------------------------------------------------------------------
 * Structured coach homework assignments backed by `public.training_tool_records`
 * (`tool_id = 'coach-assignments'`, `record_type = 'homework'`) with real
 * server-verified completion progress computed from `public.training_answers`.
 */

import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sanitizeParam, withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getGameById } from '../../../src/data/TRAINING_LIBRARY';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '16kb',
    },
  },
};

const TOOL_ID = 'coach-assignments';
const RECORD_TYPE = 'homework';
const SAFE_KEY = /^[a-z0-9][a-z0-9_.:-]{0,127}$/i;
const VALID_STATUSES = new Set(['active', 'completed', 'archived']);

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Supabase server credentials are not configured');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

function cleanText(raw, maxLen = 140) {
  return String(raw ?? '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function normalizeIsoDate(raw) {
  if (!raw) return null;
  const parsed = new Date(String(raw));
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function computeProgressForAssignment(assignmentRow, answers) {
  const data = assignmentRow?.data && typeof assignmentRow.data === 'object' ? assignmentRow.data : {};
  const gameId = String(data.gameId || '');
  const targetHands = Math.max(1, Number(data.targetHands) || 20);
  const targetAccuracyPct = Math.min(100, Math.max(1, Number(data.targetAccuracyPct) || 75));
  const createdMs = new Date(assignmentRow.created_at || data.createdAt || 0).getTime();

  const matching = (Array.isArray(answers) ? answers : []).filter((ans) => {
    if (String(ans.game_id) !== gameId) return false;
    const answeredMs = new Date(ans.answered_at || 0).getTime();
    return Number.isFinite(answeredMs) && answeredMs >= createdMs;
  });

  const handsCompleted = matching.length;
  const correctHands = matching.filter((ans) => ans.is_correct === true).length;
  const accuracyPct = handsCompleted > 0 ? Math.round((correctHands / handsCompleted) * 100) : 0;

  const measuredEvs = matching
    .filter((ans) => (
      ans.solver_verified === true
      && ans.ev_loss_measured === true
      && ans.ev_loss !== null
      && ans.ev_loss !== undefined
      && Number.isFinite(Number(ans.ev_loss))
    ))
    .map((ans) => Math.max(0, Number(ans.ev_loss)));

  const avgEvLossBb = measuredEvs.length > 0
    ? Math.round((measuredEvs.reduce((s, v) => s + v, 0) / measuredEvs.length) * 100) / 100
    : null;

  const progressPct = Math.min(100, Math.round((handsCompleted / targetHands) * 100));
  const verifiedComplete = handsCompleted >= targetHands && accuracyPct >= targetAccuracyPct;

  return {
    handsCompleted,
    correctHands,
    accuracyPct,
    avgEvLossBb,
    progressPct,
    verifiedComplete,
  };
}

function formatAssignment(row, progress = null) {
  const data = row?.data && typeof row.data === 'object' ? row.data : {};
  return {
    id: row.id,
    recordKey: row.record_key,
    title: cleanText(data.title || 'Coach Drill Assignment', 140),
    gameId: String(data.gameId || ''),
    targetHands: Number(data.targetHands) || 20,
    targetAccuracyPct: Number(data.targetAccuracyPct) || 75,
    dueDate: data.dueDate || null,
    groupId: data.groupId || null,
    notes: cleanText(data.notes || '', 500),
    status: VALID_STATUSES.has(data.status) ? data.status : 'active',
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
    ...(progress ? { progress } : {}),
  };
}

export default async function handler(req, res) {
  withTiming(res);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');

  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PATCH');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const limitGroup = req.method === 'GET' ? LIMITS.read : LIMITS.write;
  if (!applyRateLimit(req, res, limitGroup)) return;

  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) {
    return res.status(401).json({ success: false, error: 'Auth required' });
  }

  try {
    const supabase = getSupabase();
    const { user, error: authError, status: authStatus } = await getServerUserWithFallback(req, supabase);
    if (authStatus === 503) {
      return res.status(503).json({ success: false, error: 'Authentication service is temporarily unavailable' });
    }
    if (authError || !user?.id) {
      return res.status(401).json({ success: false, error: 'Invalid token' });
    }

    if (req.method === 'GET') {
      const limit = Math.min(50, Math.max(1, Number.parseInt(req.query?.limit, 10) || 25));
      const requestedGroupId = req.query?.groupId ? sanitizeParam(String(req.query.groupId), 80) : '';
      let query = supabase
        .from('training_tool_records')
        .select('id, record_key, data, created_at, updated_at')
        .eq('user_id', user.id)
        .eq('tool_id', TOOL_ID)
        .eq('record_type', RECORD_TYPE);
      if (requestedGroupId) {
        query = query.eq('data->>groupId', requestedGroupId);
      }
      const { data: rows, error } = await withTrainingQueryTimeout(
        query
          .order('created_at', { ascending: false })
          .limit(limit),
        6_500,
        'TRAINING_COACH_ASSIGNMENTS_TIMEOUT',
      );

      if (error) {
        console.warn('[CoachAssignments] Read failed:', error.message);
        return res.status(503).json({ success: false, error: 'Unable to load coach assignments' });
      }

      const records = (Array.isArray(rows) ? rows : []).filter(
        (r) => !requestedGroupId || String(r?.data?.groupId || '') === requestedGroupId,
      );
      const gameIds = Array.from(new Set(records.map((r) => String(r?.data?.gameId || '')).filter(Boolean)));
      const earliestMs = records.reduce((min, r) => {
        const ms = new Date(r.created_at || 0).getTime();
        return Number.isFinite(ms) && ms > 0 ? Math.min(min, ms) : min;
      }, Date.now());

      let answers = [];
      if (gameIds.length > 0) {
        const { data: ansRows, error: ansErr } = await withTrainingQueryTimeout(
          supabase
            .from('training_answers')
            .select('game_id, is_correct, ev_loss, ev_loss_measured, solver_verified, answered_at')
            .eq('user_id', user.id)
            .in('game_id', gameIds.slice(0, 50))
            .gte('answered_at', new Date(earliestMs).toISOString())
            .order('answered_at', { ascending: false })
            .limit(2000),
          6_500,
          'TRAINING_COACH_ASSIGNMENTS_TIMEOUT',
        );

        if (ansErr) {
          console.warn('[CoachAssignments] Progress lookup failed:', ansErr.message);
          return res.status(503).json({ success: false, error: 'Unable to verify assignment completion progress' });
        }
        answers = Array.isArray(ansRows) ? ansRows : [];
      }

      const assignments = records.map((row) => formatAssignment(row, computeProgressForAssignment(row, answers)));
      return res.status(200).json({ success: true, assignments });
    }

    if (req.method === 'POST') {
      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
      if (!body) {
        return res.status(400).json({ success: false, error: 'Request body must be a JSON object' });
      }

      const title = cleanText(body.title, 140);
      if (!title) {
        return res.status(400).json({ success: false, error: 'Assignment title is required' });
      }

      const gameId = sanitizeParam(String(body.gameId || ''), 80);
      if (!gameId || !getGameById(gameId)) {
        return res.status(400).json({ success: false, error: 'Valid canonical training gameId is required' });
      }

      const targetHands = Number(body.targetHands);
      if (!Number.isInteger(targetHands) || targetHands < 5 || targetHands > 500) {
        return res.status(400).json({ success: false, error: 'targetHands must be an integer between 5 and 500' });
      }

      const targetAccuracyPct = Number(body.targetAccuracyPct);
      if (!Number.isInteger(targetAccuracyPct) || targetAccuracyPct < 40 || targetAccuracyPct > 100) {
        return res.status(400).json({ success: false, error: 'targetAccuracyPct must be an integer between 40 and 100' });
      }

      const dueDate = body.dueDate ? normalizeIsoDate(body.dueDate) : null;
      if (body.dueDate && !dueDate) {
        return res.status(400).json({ success: false, error: 'dueDate must be a valid ISO date string' });
      }

      const groupId = body.groupId ? sanitizeParam(String(body.groupId), 80) : null;
      const notes = cleanText(body.notes || '', 500);
      const recordKey = `hw_${gameId}_${Date.now()}`;
      const now = new Date().toISOString();

      const payload = {
        title,
        gameId,
        targetHands,
        targetAccuracyPct,
        dueDate,
        groupId,
        notes,
        status: 'active',
        createdAt: now,
      };

      const { data: saved, error: insertError } = await supabase
        .from('training_tool_records')
        .upsert(
          {
            user_id: user.id,
            tool_id: TOOL_ID,
            record_type: RECORD_TYPE,
            record_key: recordKey,
            data: payload,
            updated_at: now,
          },
          { onConflict: 'user_id,tool_id,record_key' },
        )
        .select('id, record_key, data, created_at, updated_at')
        .maybeSingle();

      if (insertError || !saved) {
        console.warn('[CoachAssignments] Create failed:', insertError?.message || 'no row');
        return res.status(503).json({ success: false, error: 'Unable to create coach assignment' });
      }

      return res.status(201).json({
        success: true,
        assignment: formatAssignment(saved, computeProgressForAssignment(saved, [])),
      });
    }

    // PATCH
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
    if (!body) {
      return res.status(400).json({ success: false, error: 'Request body must be a JSON object' });
    }

    const recordKey = String(body.recordKey || body.key || '').trim();
    if (!SAFE_KEY.test(recordKey)) {
      return res.status(400).json({ success: false, error: 'Valid assignment recordKey is required' });
    }

    if (Object.prototype.hasOwnProperty.call(body, 'status') && !VALID_STATUSES.has(body.status)) {
      return res.status(400).json({ success: false, error: 'Invalid assignment status' });
    }

    const { data: existing, error: fetchError } = await supabase
      .from('training_tool_records')
      .select('id, record_key, data, created_at, updated_at')
      .eq('user_id', user.id)
      .eq('tool_id', TOOL_ID)
      .eq('record_type', RECORD_TYPE)
      .eq('record_key', recordKey)
      .maybeSingle();

    if (fetchError) {
      console.warn('[CoachAssignments] Lookup failed:', fetchError.message);
      return res.status(503).json({ success: false, error: 'Unable to load assignment for update' });
    }
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Assignment not found' });
    }

    const mergedData = {
      ...(existing.data && typeof existing.data === 'object' ? existing.data : {}),
      ...(Object.prototype.hasOwnProperty.call(body, 'status') ? { status: body.status } : {}),
      ...(Object.prototype.hasOwnProperty.call(body, 'notes') ? { notes: cleanText(body.notes, 500) } : {}),
    };
    const now = new Date().toISOString();

    const { data: updated, error: updateError } = await supabase
      .from('training_tool_records')
      .update({ data: mergedData, updated_at: now })
      .eq('user_id', user.id)
      .eq('tool_id', TOOL_ID)
      .eq('record_type', RECORD_TYPE)
      .eq('record_key', recordKey)
      .select('id, record_key, data, created_at, updated_at')
      .maybeSingle();

    if (updateError || !updated) {
      console.warn('[CoachAssignments] Update failed:', updateError?.message || 'no row');
      return res.status(503).json({ success: false, error: 'Unable to update assignment' });
    }

    let patchAnswers = [];
    const updatedGameId = String(updated?.data?.gameId || '');
    if (updatedGameId) {
      const createdMs = new Date(updated.created_at || updated?.data?.createdAt || 0).getTime();
      const sinceIso = Number.isFinite(createdMs) && createdMs > 0
        ? new Date(createdMs).toISOString()
        : new Date(0).toISOString();
      const { data: ansRows, error: ansErr } = await supabase
        .from('training_answers')
        .select('game_id, is_correct, ev_loss, ev_loss_measured, solver_verified, answered_at')
        .eq('user_id', user.id)
        .eq('game_id', updatedGameId)
        .gte('answered_at', sinceIso)
        .order('answered_at', { ascending: false })
        .limit(2000);
      if (ansErr) {
        console.warn('[CoachAssignments] PATCH progress lookup failed:', ansErr.message);
      } else if (Array.isArray(ansRows)) {
        patchAnswers = ansRows;
      }
    }

    return res.status(200).json({
      success: true,
      assignment: formatAssignment(updated, computeProgressForAssignment(updated, patchAnswers)),
    });
  } catch (err) {
    if (err?.code === 'TRAINING_COACH_ASSIGNMENTS_TIMEOUT') {
      return res.status(503).json({ success: false, code: 'TRAINING_COACH_ASSIGNMENTS_TIMEOUT', error: 'Coach assignments timed out. Please retry.' });
    }
    try { reportApiError(err, req); } catch (_reportErr) {
      console.warn('[CoachAssignments] Error reporting failed:', _reportErr?.message || _reportErr);
    }
    console.warn('[CoachAssignments] Unhandled error:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Coach assignments request failed' });
    }
    return undefined;
  }
}
