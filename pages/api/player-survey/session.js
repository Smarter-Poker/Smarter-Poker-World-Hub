import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { checkSurveyDevice } from '../../../src/lib/playerSurvey/device.mjs';
import { requireAuth } from '../../../src/lib/rewards/auth';
import {
  attemptGate,
  newSeed,
  readSurveyRow,
  sessionPayload,
} from '../../../src/lib/playerSurvey/server.mjs';
import { buildAttemptOrder } from '../../../src/lib/playerSurvey/questions.mjs';
import { SURVEY_VERSION } from '../../../src/lib/playerSurvey/constants.mjs';

function getDb() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co',
    requireServiceRoleKey('player-survey/session'),
  );
}

export default async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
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
    let row = await readSurveyRow(db, userId);
    if (req.method === 'GET') {
      if (!row?.rewarded_at && !await checkSurveyDevice(req, res, db, userId, false)) return;
      if (!row) return res.status(200).json({ started: false, rewarded: false, status: 'none' });
      const { data: attempt, error } = await db
        .from('player_profile_survey_attempts')
        .select('*')
        .eq('user_id', userId)
        .eq('attempt_number', row.attempt_count)
        .maybeSingle();
      if (error) throw error;
      if (!attempt) return res.status(200).json({ started: false, rewarded: Boolean(row.rewarded_at), status: row.status });
      return res.status(200).json({ started: true, ...sessionPayload(row, attempt), phoneVerified: null });
    }

    const consent = req.body?.consent === true;
    if (!consent && !row?.consent_at) {
      return res.status(400).json({ error: 'Consent is required before the survey starts.' });
    }

    const gate = attemptGate(row);
    if (!gate.ok) {
      return res.status(409).json({ error: gate.message || 'Survey is not available.', reason: gate.reason, retryAt: gate.retryAt || null });
    }

    if (!await checkSurveyDevice(req, res, db, userId, true)) return;
    const now = new Date().toISOString();
    if (!row) {
      const seed = newSeed();
      const order = buildAttemptOrder(seed).map((q) => q.id);
      const { error: insertErr } = await db.from('player_profile_survey').insert({
        user_id: userId,
        survey_version: SURVEY_VERSION,
        status: 'in_progress',
        consent_at: now,
        started_at: now,
        attempt_count: 1,
      });
      if (insertErr) throw insertErr;
      const { data: attempt, error: attemptErr } = await db.from('player_profile_survey_attempts').insert({
        user_id: userId,
        attempt_number: 1,
        survey_version: SURVEY_VERSION,
        shuffle_seed: seed,
        question_order: order,
        started_at: now,
        shown_at: { [order[0]]: now },
      }).select('*').maybeSingle();
      if (attemptErr) throw attemptErr;
      row = await readSurveyRow(db, userId);
      return res.status(200).json({ started: true, ...sessionPayload(row, attempt) });
    }

    if (row.status === 'in_progress' && row.attempt_count > 0) {
      const { data: attempt, error } = await db
        .from('player_profile_survey_attempts')
        .select('*')
        .eq('user_id', userId)
        .eq('attempt_number', row.attempt_count)
        .maybeSingle();
      if (error) throw error;
      if (attempt?.completed_at) {
        return res.status(409).json({ error: 'This Attempt Is Finished. Reload To See Your Result.' });
      }
      if (attempt) {
        return res.status(200).json({ started: true, ...sessionPayload(row, attempt) });
      }
    }

    // An interrupted first insert must not consume the player's retake.
    const nextAttempt = row.status === 'in_progress' ? Math.max(1, row.attempt_count) : Number(row.attempt_count || 0) + 1;
    const seed = newSeed();
    const order = buildAttemptOrder(seed).map((q) => q.id);
    let { data: attempt, error: attemptErr } = await db.from('player_profile_survey_attempts').insert({
      user_id: userId,
      attempt_number: nextAttempt,
      survey_version: SURVEY_VERSION,
      shuffle_seed: seed,
      question_order: order,
      started_at: now,
      shown_at: { [order[0]]: now },
    }).select('*').maybeSingle();
    if (attemptErr?.code === '23505') {
      // An earlier try stored this attempt and then failed to count it. It is the same attempt.
      ({ data: attempt, error: attemptErr } = await db
        .from('player_profile_survey_attempts')
        .select('*')
        .eq('user_id', userId)
        .eq('attempt_number', nextAttempt)
        .maybeSingle());
      if (!attemptErr && !attempt) throw new Error('stored attempt not found');
    }
    if (attemptErr) throw attemptErr;
    if (attempt.completed_at) return res.status(409).json({ error: 'This Attempt Is Finished.' });
    const { data: updated, error: updateErr } = await db.from('player_profile_survey').update({
      status: 'in_progress',
      attempt_count: nextAttempt,
      survey_version: SURVEY_VERSION,
      started_at: attempt.started_at,
      completed_at: null,
      consent_at: row.consent_at || now,
      answers: {},
      updated_at: now,
    }).eq('user_id', userId).eq('status', row.status).eq('attempt_count', row.attempt_count).select('user_id');
    if (updateErr) throw updateErr;
    if (!updated?.length) return res.status(409).json({ error: 'Survey Changed. Reload To Resume.' });
    row = await readSurveyRow(db, userId);
    return res.status(200).json({ started: true, ...sessionPayload(row, attempt) });
  } catch (error) {
    console.warn('[player-survey/session]', error?.message || error);
    return res.status(500).json({ error: 'Survey Could Not Be Started.' });
  }
}
