import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { SURVEY_ANSWER_LIMIT } from '../../../src/lib/playerSurvey/requestBudget.mjs';
import { checkSurveyDevice } from '../../../src/lib/playerSurvey/device.mjs';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { SURVEY_VERSION } from '../../../src/lib/playerSurvey/constants.mjs';
import { currentDraft, readSurveyRow } from '../../../src/lib/playerSurvey/server.mjs';
import { answerIssue, isWholeAnswer, sanitizeValue } from '../../../src/lib/playerSurvey/quality.mjs';
import { QUESTION_BY_ID } from '../../../src/lib/playerSurvey/questions.mjs';

function getDb() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co',
    requireServiceRoleKey('player-survey/answer'),
  );
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, SURVEY_ANSWER_LIMIT)) return;
  res.setHeader('Cache-Control', 'private, no-store');

  let db;
  try {
    db = getDb();
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, db);
  if (!userId) return;

  try {
    const questionId = String(req.body?.questionId || '');
    const question = QUESTION_BY_ID[questionId];
    if (!Object.hasOwn(QUESTION_BY_ID, questionId)) return res.status(400).json({ error: 'Unknown question.' });

    const row = await readSurveyRow(db, userId);
    if (!row || row.status !== 'in_progress' || row.rewarded_at || row.quality_passed
        || (req.body?.attemptNumber != null && req.body.attemptNumber !== row.attempt_count)) {
      return res.status(409).json({ error: 'No survey is in progress.' });
    }
    if (!await checkSurveyDevice(req, res, db, userId, true)) return;
    const { data: attempt, error } = await db
      .from('player_profile_survey_attempts')
      .select('*')
      .eq('user_id', userId)
      .eq('attempt_number', row.attempt_count)
      .maybeSingle();
    if (error) throw error;
    if (!attempt || attempt.completed_at) return res.status(409).json({ error: 'No survey is in progress.' });

    const { order, answers } = currentDraft(attempt);
    // Only previously saved answers and the next open question are on screen.
    // Jumping ahead would count the entire attempt as time spent reading it.
    if (answers[questionId] == null && order.find((id) => answers[id] == null) !== questionId) {
      return res.status(409).json({ error: 'Survey Changed. Reload To Resume.' });
    }
    const input = question.optional && req.body?.value === '' ? 'prefer_not' : req.body?.value;
    if (!order.includes(questionId) || !isWholeAnswer(question, input)) {
      return res.status(400).json({ error: 'Please Choose A Valid Answer.', questionId });
    }
    const value = sanitizeValue(question, input);
    const issue = answerIssue(question, value, attempt.answers || {});
    if (issue) return res.status(400).json({ error: issue, questionId });

    const now = Date.now();
    const shownAt = attempt.shown_at && typeof attempt.shown_at === 'object' ? { ...attempt.shown_at } : {};
    const started = shownAt[questionId] ? new Date(shownAt[questionId]).getTime() : new Date(attempt.started_at).getTime();
    const elapsed = Math.max(0, now - started);
    answers[questionId] = value;
    const timings = { ...(attempt.timings_ms || {}), [questionId]: elapsed };

    const nextId = order.find((id) => answers[id] == null);
    if (nextId && !shownAt[nextId]) shownAt[nextId] = new Date(now).toISOString();

    const { data: saved, error: updateAttempt } = await db.from('player_profile_survey_attempts').update({
      survey_version: SURVEY_VERSION,
      question_order: order,
      answers,
      timings_ms: timings,
      shown_at: shownAt,
    }).eq('id', attempt.id).eq('user_id', userId).is('completed_at', null)
      .eq('timings_ms', JSON.stringify(attempt.timings_ms || {})).select('id');
    if (updateAttempt) throw updateAttempt;
    if (!saved?.length) return res.status(409).json({ error: 'Survey Changed. Reload To Resume.' });

    const { error: updateSurvey } = await db.from('player_profile_survey').update({
      survey_version: SURVEY_VERSION,
      answers,
      updated_at: new Date(now).toISOString(),
    }).eq('user_id', userId).eq('status', 'in_progress').eq('attempt_count', attempt.attempt_number);
    if (updateSurvey) throw updateSurvey;

    return res.status(200).json({
      saved: true,
      nextQuestionId: nextId || null,
      answered: Object.keys(answers).length,
      total: order.length,
    });
  } catch (error) {
    console.warn('[player-survey/answer]', error?.message || error);
    return res.status(500).json({ error: 'Answer Could Not Be Saved.' });
  }
}
