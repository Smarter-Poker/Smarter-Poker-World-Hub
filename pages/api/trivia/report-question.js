/**
 * POST /api/trivia/report-question
 *
 * Phase 54 #6 — user "report this question" endpoint.
 *
 * Body: { question_id: uuid, reason: enum, note?: string }
 * Auth: requires Bearer token (authenticated user). Browsers no longer write
 *       trivia_question_reports directly (Phase 3 revoked it); intake is the
 *       database function trivia_submit_question_report_v2.
 *
 * Effect (Phase 3): a report is VALID only from an established account
 * that was actually served the question. One valid open report removes the
 * question from paid/competitive pools immediately; the policy threshold of
 * distinct valid reporters quarantines it everywhere. Quarantine changes
 * eligibility only - the question row is never rewritten. Operations triage
 * reports through /api/admin/trivia-question-reports (open -> triaged ->
 * upheld | dismissed | duplicate). Spam is bounded by per-player daily and
 * open-report budgets and by the served-to-reporter rule.
 */
// Repo Immutable Rule 4: API routes must use src/lib/supabaseServerClient, not
// raw '@supabase/supabase-js' (build-safety-gate CHECK 3 blocks the raw import,
// and the patched client carries the JWT-decode/GoTrue resilience fixes).
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull, SERVICE_ROLE_KEY_MISSING } from '../../../src/lib/server/serviceRoleKey.js';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

const REASONS = ['wrong_answer', 'unclear', 'duplicate', 'offensive', 'broken', 'other'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let cachedServiceClient = null;
function getServiceClient() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const srKey = serviceRoleKeyOrNull('api/trivia/report-question');
  if (!url || !srKey) return null;
  if (!cachedServiceClient) {
    cachedServiceClient = createClient(url, srKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return cachedServiceClient;
}

export default async function handler(req, res) {
  try {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, { ...LIMITS.write, scope: 'trivia-report-question' })) return;

    const adm = getServiceClient();
    if (!adm) {
      res.setHeader('Retry-After', '60');
      return res.status(503).json({ error: 'Server configuration unavailable', code: SERVICE_ROLE_KEY_MISSING });
    }
    const { user: authUser, error: uErr } = await getServerUserWithFallback(req, adm);
    if (uErr || !authUser?.id) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const userId = authUser.id;

    const { question_id, reason, note } = req.body || {};
    if (typeof question_id !== 'string' || !UUID_RE.test(question_id)) {
      // A non-UUID used to slip through to the insert and surface as a generic
      // 500 from a Postgres uuid-cast error.
      return res.status(400).json({ error: 'question_id must be a valid UUID' });
    }
    if (!reason || !REASONS.includes(reason)) {
      return res.status(400).json({ error: `reason must be one of: ${REASONS.join(', ')}` });
    }
    if (note != null && (typeof note !== 'string' || note.length > 500)) {
      return res.status(400).json({ error: 'note must be a string of 500 characters or fewer' });
    }

    // Phase 8: intake is one session-bound database function. A supplied
    // session must contain this canonical question; V3 reports retain the
    // immutable revision served to the player.
    // It dedups per player+question, enforces the daily and open-report budgets,
    // marks a report VALID only from an established account that was actually
    // served the question, removes a validly reported question from paid/competitive
    // pools at once and quarantines it (eligibility only) at the policy threshold.
    // Question rows are never rewritten here any more.
    const suppliedSessionId = req.body?.session_id;
    if (suppliedSessionId != null
      && (typeof suppliedSessionId !== 'string' || !UUID_RE.test(suppliedSessionId))) {
      return res.status(400).json({ error: 'session_id must be a valid UUID when supplied' });
    }
    const sessionId = typeof suppliedSessionId === 'string' ? suppliedSessionId : null;
    const { data: result, error: rpcErr } = await adm.rpc('trivia_submit_question_report_v2', {
      p_user_id: userId,
      p_question_id: question_id,
      p_reason: reason,
      p_note: typeof note === 'string' ? note.trim() || null : null,
      p_session_id: sessionId,
    });
    if (rpcErr) {
      console.warn('[report-question] intake failed:', rpcErr.message);
      return res.status(500).json({ error: 'Could not record report' });
    }
    if (!result || result.success !== true) {
      const code = result?.error || 'report_rejected';
      if (code === 'question_not_found') return res.status(404).json({ error: 'Question not found' });
      // trivia_submit_question_report_v2 refuses a supplied session that
      // belongs to someone else, or that does not exist. Those are an
      // authorization refusal and a missing resource, not a malformed body.
      if (code === 'not_your_session') return res.status(403).json({ error: code, code });
      if (code === 'session_not_found') return res.status(404).json({ error: code, code });
      if (code === 'daily_report_limit' || code === 'open_report_limit') {
        return res.status(429).json({ error: `Report limit reached (${code}). Try again tomorrow.`, code });
      }
      return res.status(400).json({ error: code });
    }
    if (result.duplicate) {
      return res.status(200).json({ ok: true, deduped: true, message: 'You already reported this question' });
    }
    return res.status(200).json({
      ok: true,
      report_id: result.report_id,
      counted: result.valid === true,
      excluded_from_paid_pools: result.excluded_from_paid_pools === true,
      quarantined: result.quarantined === true,
    });

  } catch (err) {
    try { reportApiError(err, { route: '/api/trivia/report-question', method: req?.method }); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
  }
}
