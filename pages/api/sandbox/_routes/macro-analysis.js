/**
 * GET /api/sandbox/macro-analysis
 * W6-4: Analyzes up to 1000 recent sandbox_coach_results for systemic leaks.
 *
 * Column contract (see coach-result.js insert): user_id, session_id, hero_hand,
 * hero_position, street (lowercase), board, user_pick, gto_action, is_correct,
 * ev_delta. There is no `position` / `board_texture` column.
 */
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { availabilityFailure } from '../../../../src/lib/personal-assistant/persistenceContract';
import { callerSupabase } from '../../../../src/lib/server/callerSupabase';

let _supabase = null;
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

const STREET_LABELS = { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River' };

export default async function handler(req, res) {
  try {
      if (req.method !== 'GET') {
          res.setHeader('Allow', 'GET');
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      if (!applyRateLimit(req, res, LIMITS.read || { max: 120, windowMs: 60_000 })) return;

      try {
          const supabase = getSupabase();

          let userId = null;
          const { user: authUser, status: authStatus } = await getServerUserWithFallback(req, supabase);
          if (authStatus === 503) {
              return res.status(503).json({ success: false, error: 'Session verification unavailable' });
          }
          if (authUser) userId = authUser.id;

          if (!userId) return res.status(401).json({ success: false, error: 'Authentication required' });

          const { data: rows, error } = await callerSupabase(req)
              .from('sandbox_coach_results')
              .select('is_correct, ev_delta, hero_position, street')
              .eq('user_id', userId)
              .order('created_at', { ascending: false })
              .limit(1000);

          if (error) {
              if (error.code === '42P01') {
                  return res.status(503).json(availabilityFailure(
                      'Macro analysis history is temporarily unavailable.',
                  ));
              }
              throw error;
          }
          if (!rows || rows.length < 50) {
              return res.status(200).json({ success: true, insufficientData: true, total: rows?.length || 0 });
          }

          // Deterministic analysis. Streets are stored lowercase — bucket on the
          // normalized value and capitalize only for display.
          let totalEvLost = 0;
          let measuredEvCount = 0;
          const streetErrors = { preflop: 0, flop: 0, turn: 0, river: 0 };
          const positionErrors = {};

          rows.forEach(r => {
              if (r.is_correct !== false) return;
              const evNum = Number(r.ev_delta);
              if (r.ev_delta !== null && r.ev_delta !== undefined && Number.isFinite(evNum)) {
                  totalEvLost += Math.abs(evNum);
                  measuredEvCount += 1;
              }

              const s = String(r.street || 'preflop').toLowerCase();
              if (s in streetErrors) streetErrors[s] += 1;

              const pos = r.hero_position ? String(r.hero_position).toUpperCase() : null;
              if (pos) positionErrors[pos] = (positionErrors[pos] || 0) + 1;
          });

          const totalStreetErrors = Object.values(streetErrors).reduce((a, b) => a + b, 0);
          const biggestStreetKey = totalStreetErrors > 0
              ? Object.keys(streetErrors).reduce((a, b) => (streetErrors[a] >= streetErrors[b] ? a : b))
              : null;
          const biggestStreet = biggestStreetKey ? STREET_LABELS[biggestStreetKey] : 'None';
          const biggestPos = Object.keys(positionErrors).length > 0
              ? Object.keys(positionErrors).reduce((a, b) => (positionErrors[a] >= positionErrors[b] ? a : b))
              : 'Unknown';

          const insights = measuredEvCount > 0
              ? [`Over the last ${rows.length} archived spots, ${measuredEvCount} measured errors totaled ${totalEvLost.toFixed(2)} BB EV.`]
              : [`Reviewed ${rows.length} archived spots (${totalStreetErrors} marked suboptimal; EV loss unmeasured).`];

          if (biggestStreetKey) {
              insights.push(`Your most problematic street is the **${biggestStreet}**, accounting for ${streetErrors[biggestStreetKey]} errors.`);
          } else {
              insights.push('No street stands out as a systemic leak across these archived spots.');
          }

          if (biggestPos !== 'Unknown') {
              insights.push(`Positionally, you struggle the most when playing from **${biggestPos}**.`);
          }

          // Basic heuristic
          if (totalStreetErrors === 0) {
              insights.push('No suboptimal spots were recorded in this sample.');
          } else if (streetErrors.river > streetErrors.flop * 1.5 && streetErrors.river > 0) {
              insights.push('You are bleeding EV on the River. Focus on polarized range calling logic.');
          } else if (streetErrors.preflop > rows.length * 0.1) {
              insights.push('Your Preflop fundamentals need work. Review opening and 3-betting charts before tackling postflop.');
          } else {
              insights.push('Your preflop baseline is solid, but you have postflop spots worth reviewing in verified training.');
          }

          return res.status(200).json({
              success: true,
              totalHands: rows.length,
              totalEvLost,
              biggestStreet,
              biggestPos,
              streetErrors,
              insights,
          });
      } catch (err) {
          console.warn('[macro-analysis] Error:', err);
          return res.status(500).json({ success: false, error: 'Internal server error' });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
