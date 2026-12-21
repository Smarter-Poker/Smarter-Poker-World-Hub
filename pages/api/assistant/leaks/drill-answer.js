/**
 * POST /api/assistant/leaks/drill-answer
 * Irrevocably records one answer before returning its solver result. The
 * private database ledger makes retries idempotent and prevents answer-key
 * peeking followed by a changed selection.
 */
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { applyRateLimit } from '../../../../src/lib/apiRateLimit';
import { QUICK_DRILL_ANSWER_LIMIT } from '../../../../src/lib/sandbox/quickDrillBudget.mjs';
import { checkSandboxAccess, isFeatureAccessible } from '../../../../src/lib/personal-assistant/contextAuthority';
import { openDrillBatch, gradeDrillAnswer } from '../../../../src/lib/personal-assistant/drillTelemetry';

let _supabase = null;
export function _setSupabaseForTesting(client) {
  _supabase = client;
}

function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      throw new Error('SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_SUPABASE_URL are required');
    }
    _supabase = createClient(url, key);
  }
  return _supabase;
}

const LEAK_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_:.-]{0,63}$/;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Authorization');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  // The cap is the most the drill is built to send (quickDrillBudget.mjs).
  if (!applyRateLimit(req, res, QUICK_DRILL_ANSWER_LIMIT)) return;
  if (Number(req.headers['content-length'] || 0) > 12_000) {
    return res.status(413).json({ success: false, error: 'Request too large' });
  }

  try {
    const supabase = getSupabase();
    const { user, error: authError, status: authStatus } = await getServerUserWithFallback(req, supabase);
    if (authStatus === 503) {
      return res.status(503).json({ success: false, error: 'Session verification unavailable' });
    }
    if (authError || !user) return res.status(401).json({ success: false, error: 'Authentication required' });

    const contextAccess = await checkSandboxAccess(supabase, user.id);
    if (!contextAccess?.allowed || !isFeatureAccessible(contextAccess.accessLevel, 'leak_finder_detect')) {
      return res.status(403).json({
        success: false,
        blocked: true,
        contextState: contextAccess?.contextState || 'session_active_unknown',
        accessLevel: contextAccess?.accessLevel || 'hard_block',
        error: contextAccess?.message || 'Solver drill grading is unavailable during live play or post-session cooldown.',
      });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const leakId = typeof body.leakId === 'string' ? body.leakId.trim() : '';
    const questionId = typeof body.questionId === 'string' || typeof body.questionId === 'number'
      ? String(body.questionId).trim().slice(0, 180) : '';
    const selectedAnswer = typeof body.selectedAnswer === 'string' ? body.selectedAnswer.trim().slice(0, 100) : null;
    const timedOut = body.timedOut === true;
    if (!LEAK_ID_RE.test(leakId) || !questionId || (!timedOut && !selectedAnswer)) {
      return res.status(400).json({ success: false, error: 'Invalid answer payload' });
    }

    let batch;
    try { batch = openDrillBatch(body.drillToken, user.id, leakId); }
    catch (_) { return res.status(400).json({ success: false, error: 'Invalid or expired drill session' }); }
    if (!batch.questionIds.includes(questionId)) {
      return res.status(400).json({ success: false, error: 'Question is not part of this drill session' });
    }

    const { data: question, error: questionError } = await supabase
      .from('training_question_cache')
      .select('id, question_id, question_data, canonical_policy, source_classification, quality_status, policy_version, policy_checksum')
      .eq('id', questionId)
      .in('quality_status', ['active', 'active_fallback'])
      .maybeSingle();
    if (questionError || !question?.question_data) {
      return res.status(503).json({ success: false, error: 'Solver question is temporarily unavailable' });
    }
    if (
      String(batch.policyChecksums?.[questionId] || '').toLowerCase()
      !== String(question.policy_checksum || '').toLowerCase()
    ) {
      return res.status(409).json({ success: false, error: 'This drill policy changed. Start a new drill.' });
    }
    const graded = gradeDrillAnswer(question, selectedAnswer, timedOut);
    if (!graded.ok) return res.status(422).json({ success: false, error: 'Question is not solver verified' });

    // Session creation is deliberately deferred until the first locked answer.
    // Loading, retrying, or abandoning a GET cannot consume quota or an attempt.
    const { data: startData, error: startError } = await supabase.rpc('start_verified_leak_drill', {
      p_user_id: user.id,
      p_leak_id: leakId,
      p_batch_id: batch.batchId,
      p_question_ids: batch.questionIds,
    });
    if (startError || startData?.success !== true) {
      console.warn('[leaks/drill-answer] session start failed:', startError?.message || startData?.error);
      return res.status(503).json({ success: false, error: 'Could not start this verified attempt. Please retry.' });
    }

    const { data, error } = await supabase.rpc('record_verified_leak_drill_answer', {
      p_user_id: user.id,
      p_leak_id: leakId,
      p_batch_id: batch.batchId,
      p_question_id: questionId,
      p_selected_answer: graded.selectedAnswer,
      p_correct_answer: graded.correctAnswer,
      p_correct: graded.correct,
      p_timed_out: graded.timedOut,
      p_explanation: graded.explanation,
      p_solver_source: graded.solverSource,
      p_classification: graded.classification,
    });
    if (error || data?.success !== true) {
      console.warn('[leaks/drill-answer] ledger write failed:', error?.message || data?.error);
      return res.status(503).json({ success: false, error: 'Could not lock this answer. Please retry.' });
    }

    const answer = data.answer || {};
    const lockedCorrect = answer.correct === true;
    const lockedTimedOut = answer.timed_out === true;
    const lockedSelected = lockedTimedOut ? '__timeout__' : (answer.selected_answer || graded.selectedAnswer);

    const { error: eventError } = await supabase.rpc('fn_training_cache_record_event', {
      p_event_type: 'answered',
      p_event_key: `leak-drill:${batch.batchId}:${questionId}`,
      p_question_id: question.question_id,
      p_user_id: user.id,
      p_is_correct: lockedCorrect,
      p_metadata: {
        consumer: 'verified-leak-drill',
        batchId: batch.batchId,
        selectedAnswer: lockedSelected,
        policyChecksum: question.policy_checksum,
      },
      p_occurred_at: new Date().toISOString(),
      p_expected_policy_checksum: question.policy_checksum,
    });
    if (eventError) {
      console.warn('[leaks/drill-answer] cache event write failed:', eventError.message);
      return res.status(503).json({ success: false, error: 'Could not finalize this answer. Please retry.' });
    }

    return res.status(200).json({
      success: true,
      idempotent: data.idempotent === true,
      result: {
        correct: lockedCorrect,
        selectedAnswer: answer.selected_answer || null,
        correctAnswer: answer.correct_answer || graded.correctAnswer,
        explanation: answer.explanation || null,
        classification: answer.classification || null,
        timedOut: lockedTimedOut,
      },
    });
  } catch (error) {
    console.warn('[leaks/drill-answer] failed:', error?.message || error);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
