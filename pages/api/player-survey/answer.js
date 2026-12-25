import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { SURVEY_ANSWER_LIMIT } from '../../../src/lib/playerSurvey/requestBudget.mjs';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { readSurveyRow } from '../../../src/lib/playerSurvey/server.mjs';
import { answerIssue } from '../../../src/lib/playerSurvey/quality.mjs';
import { QUESTION_BY_ID } from '../../../src/lib/playerSurvey/questions.mjs';

function getDb() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co',
    requireServiceRoleKey('player-survey/answer'),
  );
}

function sanitizeValue(question, value) {
  if (question.type === 'multi') {
    const allowed = new Set((question.options || []).map((item) => item.id));
    return (Array.isArray(value) ? value : []).map(String).filter((id) => allowed.has(id));
  }
  if (question.type === 'grid') {
    const rows = new Set((question.rows || []).map((item) => item.id));
    const cols = new Set((question.columns || []).map((item) => item.id));
    const out = {};
    if (value && typeof value === 'object') {
      for (const [row, col] of Object.entries(value)) {
        if (rows.has(row) && cols.has(String(col))) out[row] = String(col);
      }
    }
    return out;
  }
  if (question.type === 'slider') {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    return Math.max(question.min, Math.min(question.max, Math.round(n)));
  }
  if (question.type === 'text' || question.type === 'open') {
    return String(value || '').trim().slice(0, question.maxLength || 280);
  }
  const allowed = new Set((question.options || []).map((item) => item.id));
  const id = String(value || '');
  return allowed.has(id) ? id : null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, SURVEY_ANSWER_LIMIT)) return;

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
    if (!question) return res.status(400).json({ error: 'Unknown question.' });

    const row = await readSurveyRow(db, userId);
    if (!row || row.status !== 'in_progress') {
      return res.status(409).json({ error: 'No survey is in progress.' });
    }
    const { data: attempt, error } = await db
      .from('player_profile_survey_attempts')
      .select('*')
      .eq('user_id', userId)
      .eq('attempt_number', row.attempt_count)
      .maybeSingle();
    if (error) throw error;
    if (!attempt || attempt.completed_at) return res.status(409).json({ error: 'No survey is in progress.' });

    const value = sanitizeValue(question, req.body?.value);
    const issue = answerIssue(question, value, attempt.answers || {});
    if (issue) return res.status(400).json({ error: issue, questionId });

    const now = Date.now();
    const shownAt = attempt.shown_at && typeof attempt.shown_at === 'object' ? { ...attempt.shown_at } : {};
    const started = shownAt[questionId] ? new Date(shownAt[questionId]).getTime() : new Date(attempt.started_at).getTime();
    const elapsed = Math.max(0, now - started);
    const answers = { ...(attempt.answers || {}), [questionId]: value };
    const timings = { ...(attempt.timings_ms || {}), [questionId]: elapsed };

    const order = Array.isArray(attempt.question_order) ? attempt.question_order : [];
    const nextId = order.find((id) => answers[id] == null);
    if (nextId && !shownAt[nextId]) shownAt[nextId] = new Date(now).toISOString();

    const { error: updateAttempt } = await db.from('player_profile_survey_attempts').update({
      answers,
      timings_ms: timings,
      shown_at: shownAt,
    }).eq('id', attempt.id);
    if (updateAttempt) throw updateAttempt;

    await db.from('player_profile_survey').update({
      answers,
      updated_at: new Date(now).toISOString(),
    }).eq('user_id', userId);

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
