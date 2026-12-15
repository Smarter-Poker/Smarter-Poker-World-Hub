/**
 * GET /api/training/admin-inventory
 * -----------------------------------------------------------------------------
 * Admin-only read-only endpoint exposing the 107-game reviewed question
 * coverage report and searchable review ledger audit metadata (including
 * shared solver artifact checksum lookup). Never exposes answer choices or
 * solution payloads and fails closed (401/403) for unauthenticated or
 * non-admin callers.
 */

import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import TRAINING_LIBRARY from '../../../src/data/TRAINING_LIBRARY';
import { APPROVED_TRAINING_QUESTION_REVIEWS } from '../../../src/lib/training/approvedQuestionReviews.mjs';
import {
  buildTrainingAdminCoverageSummary,
  searchTrainingReviewInventory,
} from '../../../src/lib/training/adminReviewInventory.mjs';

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

export default async function handler(req, res) {
  withTiming(res);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  if (!applyRateLimit(req, res, LIMITS.read)) return;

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

    const isAdmin = Boolean(
      user?.app_metadata?.role === 'admin'
      || user?.app_metadata?.is_admin === true
      || user?.role === 'service_role',
    );
    if (!isAdmin) {
      return res.status(403).json({ success: false, error: 'Admin access required' });
    }

    const view = String(req.query?.view || 'coverage').trim().toLowerCase();
    if (view === 'search') {
      const result = searchTrainingReviewInventory({
        ledger: APPROVED_TRAINING_QUESTION_REVIEWS,
        gameId: req.query?.gameId,
        status: req.query?.status,
        sourceKind: req.query?.sourceKind,
        artifactChecksum: req.query?.artifactChecksum,
        query: req.query?.q,
        limit: req.query?.limit,
        offset: req.query?.offset,
      });
      return res.status(200).json({
        success: true,
        view: 'search',
        ...result,
      });
    }

    const reportLimit = 500;
    const reportsOutcome = await supabase
      .from('training_question_reports')
      .select('game_id, resolved_at')
      .order('created_at', { ascending: false })
      .limit(reportLimit)
      .then((result) => result)
      .catch(() => ({ data: null, error: { message: 'reports_unavailable' } }));

    const reportsAvailable = !reportsOutcome?.error && Array.isArray(reportsOutcome?.data);
    const reportRows = reportsAvailable ? reportsOutcome.data : [];

    const summary = buildTrainingAdminCoverageSummary({
      library: TRAINING_LIBRARY,
      ledger: APPROVED_TRAINING_QUESTION_REVIEWS,
      reportRows,
    });

    return res.status(200).json({
      success: true,
      view: 'coverage',
      ...summary,
      reportCoverage: {
        available: reportsAvailable,
        sampleCount: reportsAvailable ? reportRows.length : null,
        limit: reportLimit,
      },
    });
  } catch (err) {
    try { reportApiError(err, req); } catch (_reportErr) {
      console.warn('[AdminInventory] Error reporting failed:', _reportErr?.message || _reportErr);
    }
    console.warn('[AdminInventory] Unhandled error:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Admin inventory request failed' });
    }
    return undefined;
  }
}
