/**
 * GET /api/training/health
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Health check endpoint — pings Supabase and returns system status.
 * No auth required. Rate-limited.
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

// ●● Lazy Supabase getter (SSG-safe) ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        _supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.SUPABASE_SERVICE_ROLE_KEY
        );
    }
    return _supabase;
}
export default async function handler(req, res) {
    // Health responses, including failures and method errors, must stay live.
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

    try {
      withTiming(res);
        if (!applyRateLimit(req, res, LIMITS.read)) return;

        if (req.method !== 'GET') {
            return res.status(405).json({ status: 'error', error: 'Method not allowed' });
        }

        const start = Date.now();
        const checks = {};
        const slo = {
            catalogGames: 107,
            solvedSpotsValidated: null,
            activeSolverExactQuestions: null,
            chartFamiliesAvailable: null,
        };

        // 1. Supabase connectivity & lightweight Training SLO telemetry
        try {
            const supabase = getSupabase();
            const [probeRes, spotsRes, qCacheRes, chartsRes] = await Promise.all([
                supabase.from('training_progress').select('id').limit(1),
                supabase.from('solved_spots_gold').select('id', { count: 'exact', head: true }).eq('quality_status', 'validated'),
                supabase.from('training_question_cache').select('id', { count: 'exact', head: true }).eq('quality_status', 'active').eq('engine_type', 'PIO'),
                supabase.from('memory_charts_gold').select('chart_id', { count: 'exact', head: true }),
            ]);

            checks.supabase = probeRes.error ? 'degraded' : 'ok';
            if (!spotsRes.error && Number.isFinite(spotsRes.count)) slo.solvedSpotsValidated = spotsRes.count;
            if (!qCacheRes.error && Number.isFinite(qCacheRes.count)) slo.activeSolverExactQuestions = qCacheRes.count;
            if (!chartsRes.error && Number.isFinite(chartsRes.count)) slo.chartFamiliesAvailable = chartsRes.count;
            checks.solverStore = !spotsRes.error && (slo.solvedSpotsValidated || 0) > 0 ? 'ok' : 'degraded';
            if (probeRes.error) {
                checks.errorCode = 'TRAINING_DATABASE_UNAVAILABLE';
                console.warn('[TrainingHealth] Database probe failed:', probeRes.error.code || probeRes.error.message || probeRes.error);
            }
        } catch (err) {
            checks.supabase = 'down';
            checks.solverStore = 'down';
            checks.errorCode = 'TRAINING_DATABASE_UNAVAILABLE';
            console.warn('[TrainingHealth] Database probe threw:', err?.message || err);
        }

        const latencyMs = Date.now() - start;
        const overallStatus = checks.supabase === 'ok' ? 'ok' : 'degraded';

        return res.status(overallStatus === 'ok' ? 200 : 503).json({
            status: overallStatus,
            latencyMs,
            checks,
            slo,
            timestamp: new Date().toISOString(),
            version: '2.0.0',
        });

    } catch (err) {
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[Health] Error:', err);
        if (!res.headersSent) return res.status(500).json({
            status: 'error',
            latencyMs: 0,
            timestamp: new Date().toISOString(),
        });
    }
}
