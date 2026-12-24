import { sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * BANKROLL PROJECTION API
 * ═══════════════════════════════════════════════════════════════════════
 * Monte Carlo simulation for bankroll growth projections (on-demand only)
 * ═══════════════════════════════════════════════════════════════════════
 */

import { getServiceSupabase as getSupabase } from '../../../src/lib/apiSupabase';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { checkServerFeatureAccess, sendGateUnavailable } from '../../../src/lib/gates/serverFeatureGate';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { guardBankrollRequest } from '../../../src/lib/bankroll/apiGuard.mjs';
import { MIN_SESSIONS, projectionInputs, runProjection, sessionResults } from '../../../src/lib/bankroll/projectionMath.mjs';



export default async function handler(req, res) {
  try {
      if (!applyRateLimit(req, res, LIMITS.write)) return;

      const _authUser = await guardBankrollRequest(req, res, {
          methods: ['POST'],
          verify: (request) => getServerUserWithFallback(request, getSupabase()),
      });
      if (!_authUser) return;

      const inputs = projectionInputs(req.body || {});
      if (inputs.error) return res.status(400).json({ success: false, message: inputs.error });
      // BUG #240 FIX: Use JWT identity, not client-submitted userId
      const userId = _authUser.id;

      // SERVER-SIDE GUARD: Verify user has Bankroll Pro access
      const access = await checkServerFeatureAccess(getSupabase(), userId, 'bankroll_pro');
      if (sendGateUnavailable(res, access)) return;
      if (!access.hasAccess) {
          return res.status(403).json({ success: false, error: 'Premium feature access required' });
      }

      try {
          // The last 100 gaming sessions: current rows only, no deposits,
          // withdrawals or expenses.
          const { data: entries, error } = await getSupabase()
              .from('bankroll_ledger')
              .select('gross_in, gross_out, entry_date, category, is_revision')
              .eq('user_id', userId)
              .eq('is_revision', false)
              .in('category', ['poker_cash', 'poker_mtt', 'casino_table', 'slots', 'sports'])
              .order('entry_date', { ascending: false })
              .order('created_at', { ascending: false })
              .limit(100);

          if (error) {
              console.warn('[Projection] Error:', error);
              return res.status(500).json({ success: false, message: 'Your sessions could not be read. Try again.' });
          }

          const results = sessionResults(entries || []);
          if (results.length < MIN_SESSIONS) {
              return res.status(200).json({
                  success: false,
                  message: `Log at least ${MIN_SESSIONS} gaming sessions to run a projection (you have ${results.length})`,
                  minRequired: MIN_SESSIONS,
                  currentCount: results.length
              });
          }

          return res.status(200).json({ success: true, ...runProjection(results, inputs) });

      } catch (error) {
          if (sendServiceKeyMissing(res, error)) return;
          console.warn('[Projection] Server error:', error);
          return res.status(500).json({ success: false, error: 'Projection failed' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
