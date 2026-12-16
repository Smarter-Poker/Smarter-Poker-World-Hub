/**
 * POST /api/training/chart-study
 * Server-recorded GTO chart study sessions that pay the advertised
 * gto_chart_study reward. All rules live in src/lib/training/chartStudy.js
 * and public.fn_chart_study_event.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming } from '../../../src/utils/trainingApiUtils';
import { createChartStudyHandler } from '../../../src/lib/training/chartStudy';

// fn_chart_study_event is GRANTed to service_role only.
// Fail closed (null -> 503) if the service role key is missing; never fall back to the anon key.
let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !key) return null;
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const baseHandler = createChartStudyHandler({
    getSupabase,
    resolveUser: async (supabase, _token, req) => {
        const { user, error, status } = await getServerUserWithFallback(req, supabase);
        return {
            data: { user: user || null },
            error: error ? { message: error } : null,
            status,
        };
    },
    rateLimit: (req, res) => applyRateLimit(req, res, LIMITS.write),
});

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Vary', 'Authorization');
    withTiming(res);
    return baseHandler(req, res);
}
