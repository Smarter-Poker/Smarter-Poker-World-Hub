import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { readSurveyRow } from '../../../src/lib/playerSurvey/server.mjs';
import { QUESTION_BY_ID, QUESTIONS } from '../../../src/lib/playerSurvey/questions.mjs';
import { isWholeAnswer, sanitizeValue, typedColumnsFromAnswers } from '../../../src/lib/playerSurvey/quality.mjs';

function getDb() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co',
    requireServiceRoleKey('player-survey/profile'),
  );
}

export default async function handler(req, res) {
  if (!['GET', 'PATCH'].includes(req.method)) {
    res.setHeader('Allow', 'GET, PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;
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
    const row = await readSurveyRow(db, userId);
    if (req.method === 'GET') {
      return res.status(200).json({
        answers: row?.answers || {},
        rewarded: Boolean(row?.rewarded_at),
        questions: QUESTIONS.map((q) => ({ id: q.id, prompt: q.prompt, type: q.type, options: q.options || null, rows: q.rows || null, columns: q.columns || null, min: q.min ?? null, max: q.max ?? null, maxLength: q.maxLength ?? null })),
      });
    }

    if (!row) return res.status(404).json({ error: 'No survey answers yet.' });
    const incoming = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const next = { ...(row.answers || {}) };
    for (const [id, value] of Object.entries(incoming)) {
      const question = QUESTION_BY_ID[id];
      if (!question || question.attention) continue;
      // Refused whole: a part that is dropped would erase the answer already saved.
      if (!isWholeAnswer(question, value)) {
        return res.status(400).json({ error: 'That Answer Could Not Be Saved. Please Choose It Again.', questionId: id });
      }
      next[id] = sanitizeValue(question, value);
    }
    const typed = typedColumnsFromAnswers(next);
    const { error } = await db.from('player_profile_survey').update({
      ...typed,
      answers: next,
      updated_at: new Date().toISOString(),
    }).eq('user_id', userId);
    if (error) throw error;
    return res.status(200).json({ saved: true, answers: next });
  } catch (error) {
    console.warn('[player-survey/profile]', error?.message || error);
    return res.status(500).json({ error: 'Survey Answers Could Not Be Loaded.' });
  }
}
