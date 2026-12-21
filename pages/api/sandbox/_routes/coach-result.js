/**
 * POST /api/sandbox/coach-result
 * Persists a Socratic Coach Mode result to sandbox_coach_results.
 * Called from sandbox.js after coach verdict is received.
 */
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { applyRateLimit } from '../../../../src/lib/apiRateLimit';
import { QUICK_DRILL_RESULT_LIMIT } from '../../../../src/lib/sandbox/quickDrillBudget.mjs';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { checkSandboxAccess, isFeatureAccessible } from '../../../../src/lib/personal-assistant/contextAuthority';
import { ephemeralResult, persistedResult, persistenceFailure } from '../../../../src/lib/personal-assistant/persistenceContract';
import { gradeAction } from '../../../../src/lib/sandbox/actionGrading';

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

const STREETS = ['preflop', 'flop', 'turn', 'river'];

/** Trim an optional free-text field to N chars; null when absent. */
function clampOptional(value, max) {
    if (value === undefined || value === null || value === '') return null;
    return String(value).slice(0, max);
}

// A sandbox_sessions row id echoed back by the client. It is only ever used as
// a join key, so the shape check stays deliberately permissive about the id
// format (uuid / bigint / nanoid all pass) and strict about everything else —
// objects, arrays and overlong junk are dropped before they reach Postgres,
// where a type error would otherwise fail the whole insert and cost the user
// their verdict.
const SESSION_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function cleanSessionId(value) {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value === 'number') {
        return Number.isSafeInteger(value) && value > 0 ? String(value) : null;
    }
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return SESSION_ID_RE.test(trimmed) ? trimmed : null;
}

/**
 * Confirm the claimed session actually belongs to this user before linking.
 * The id arrives from the client, so a stale, foreign or wrong-typed value must
 * degrade to an unlinked row (sessions.js then falls back to its spot+time
 * heuristic) rather than writing a bogus correlation or 500ing the insert.
 * Any error — missing table, malformed id, transient failure — returns null.
 */
async function loadOwnedSessionResult(supabase, sessionId, userId) {
    if (!sessionId || !userId) return null;
    try {
        const { data, error } = await supabase
            .from('sandbox_sessions')
            .select('id')
            .eq('id', sessionId)
            .eq('user_id', userId)
            .maybeSingle();
        if (error) {
            if (error.code !== '42P01') console.warn('[coach-result] Session verify failed:', error.code || error.message);
            return null;
        }
        if (!data?.id) return null;
        const { data: result, error: resultError } = await supabase
            .from('sandbox_results')
            .select('primary_action, full_analysis, truth_seal')
            .eq('session_id', data.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
        if (resultError || !result?.primary_action) return null;
        return { id: data.id, result };
    } catch (e) {
        console.warn('[coach-result] Session verify threw:', e?.message || e);
        return null;
    }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Authorization');
  try {
      if (req.method !== 'POST') {
          res.setHeader('Allow', 'POST');
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      // Unbounded writes feed the leaderboard/session-stats aggregations —
      // limit before doing any work. The cap is the most the drill is built
      // to send (quickDrillBudget.mjs), not the generic write cap, which a
      // spot every two seconds passes.
      if (!applyRateLimit(req, res, QUICK_DRILL_RESULT_LIMIT)) return;

      try {
          const supabase = getSupabase();

          // Authenticate
          let userId = null;
          const hasExplicitAuth = Boolean(req.headers.authorization && String(req.headers.authorization).trim());
          const { user: authUser, status: authStatus } = await getServerUserWithFallback(req, supabase);
          if (authStatus === 503) {
              return res.status(503).json({ success: false, error: 'Session verification unavailable' });
          }
          if (authUser) userId = authUser.id;

          // If caller sent an explicit Authorization header that failed verification, return 401
          // rather than silently downgrading to an ephemeral guest response.
          if (!userId) {
              if (hasExplicitAuth) {
                  return res.status(401).json({ success: false, error: 'Invalid or expired authorization token' });
              }
              return res.status(200).json(ephemeralResult('guest', null, { stored: false }));
          }

          const contextAccess = await checkSandboxAccess(supabase, userId);
          if (!contextAccess?.allowed || !isFeatureAccessible(contextAccess.accessLevel, 'sandbox_analyze')) {
              return res.status(403).json({
                  success: false,
                  blocked: true,
                  stored: false,
                  contextState: contextAccess?.contextState || 'session_active_unknown',
                  accessLevel: contextAccess?.accessLevel || 'hard_block',
                  error: contextAccess?.message || 'Sandbox coach grading is unavailable during live play or post-session cooldown.',
              });
          }

          // Identity comes from the verified Bearer token above and nowhere
          // else. A userId / user_id in the body is deliberately NOT read here
          // — accepting one would let any caller write rows against another
          // account (the IDOR this surface has already been bitten by).
          const {
              hand, position, street, board,
              userPick, sessionId,
          } = req.body || {};

          if (!hand || !userPick) {
              return res.status(400).json({ success: false, error: 'Missing required fields: hand, userPick' });
          }
          if (typeof hand !== 'string' || typeof userPick !== 'string') {
              return res.status(400).json({ success: false, error: 'hand and userPick must be strings' });
          }
          for (const [key, val] of Object.entries({ position, street, board })) {
              if (val !== undefined && val !== null && typeof val !== 'string') {
                  return res.status(400).json({ success: false, error: `${key} must be a string` });
              }
          }

          // Street is stored lowercase — every reader (macro-analysis,
          // session-stats) buckets on the lowercase form.
          const rawStreet = String(street || 'preflop').toLowerCase().trim();
          // Drill rows carry values like 'flop_cbet' — keep the street prefix.
          const normalizedStreet = STREETS.find(s => rawStreet.startsWith(s)) || 'preflop';

          // Exact verdict↔hand correlation for /api/sandbox/sessions. Unlinked
          // (null) is a fully supported state — never a hard failure.
          const ownedSession = await loadOwnedSessionResult(
              supabase, cleanSessionId(sessionId), userId
          );
          if (!ownedSession) {
              return res.status(422).json(ephemeralResult('unverified_session', null, {
                  stored: false,
                  error: 'Coach score was not saved because its analysis session could not be verified.',
              }));
          }
          const authoritativeAction = String(ownedSession.result.primary_action).slice(0, 40);
          const authoritativeCorrect = gradeAction(userPick, authoritativeAction);

          // Deduplicate per (user_id, session_id) so replaying one owned session cannot
          // inflate sandbox_coach_results / sandbox_coach_accuracy / leaderboard scores.
          const { data: existingResult, error: existingErr } = await supabase
              .from('sandbox_coach_results')
              .select('id, is_correct')
              .eq('user_id', userId)
              .eq('session_id', ownedSession.id)
              .limit(1)
              .maybeSingle();
          if (existingErr && existingErr.code !== '42P01') {
              console.warn('[coach-result] Dedup lookup error:', existingErr.message);
              return res.status(503).json(persistenceFailure(
                  'Coach progress could not be verified. Try again shortly.',
                  'read_failed',
                  { stored: false },
              ));
          }
          if (existingResult) {
              return res.status(200).json(persistedResult(existingResult, {
                  id: existingResult.id,
                  stored: true,
                  alreadyRecorded: true,
              }));
          }

          const { data, error } = await supabase
              .from('sandbox_coach_results')
              .insert({
                  user_id: userId,
                  session_id: ownedSession.id,
                  hero_hand: hand.slice(0, 40),
                  hero_position: clampOptional(position, 40),
                  street: normalizedStreet,
                  board: clampOptional(board, 60),
                  user_pick: userPick.slice(0, 40),
                  gto_action: authoritativeAction,
                  is_correct: authoritativeCorrect,
                  // Per-action EV is not currently stored as an authoritative
                  // choice delta. Never persist the browser's estimate.
                  ev_delta: null,
              })
              .select('id')
              .maybeSingle();

          if (error) {
              console.warn('[coach-result] Insert error:', error.message);
              if (error.code === '42P01') {
                  return res.status(503).json(persistenceFailure(
                      'Coach progress could not be saved. Try again shortly.',
                      'storage_unavailable',
                      { stored: false },
                  ));
              }
              return res.status(500).json({ success: false, error: 'Internal server error' });
          }

          return res.status(200).json(persistedResult(data || null, { id: data?.id, stored: true }));
      } catch (err) {
          console.warn('[coach-result] Handler error:', err);
          return res.status(500).json({ success: false, error: 'Internal server error' });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
