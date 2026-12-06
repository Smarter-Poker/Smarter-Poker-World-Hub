/**
 * POST /api/training/chart-study
 * Server-recorded GTO chart study sessions that pay the advertised
 * gto_chart_study reward. All rules live in src/lib/training/chartStudy.js
 * and public.fn_chart_study_event.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming } from '../../../src/utils/trainingApiUtils';
import { createChartStudyHandler } from '../../../src/lib/training/chartStudy';

function attachServerTiming(res) {
    const start = Date.now();
    const apply = () => {
        if (!res.headersSent && typeof res.setHeader === 'function') {
            res.setHeader('Server-Timing', `app;dur=${Date.now() - start}`);
        }
    };
    if (typeof res.json === 'function') {
        const origJson = res.json.bind(res);
        res.json = (...args) => {
            apply();
            return origJson(...args);
        };
    }
    if (typeof res.end === 'function') {
        const origEnd = res.end.bind(res);
        res.end = (...args) => {
            apply();
            return origEnd(...args);
        };
    }
}

// fn_chart_study_event is GRANTed to service_role only.
let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const baseHandler = createChartStudyHandler({
    getSupabase,
    resolveUser: (supabase, token) => supabase.auth.getUser(token),
    rateLimit: (req, res) => applyRateLimit(req, res, LIMITS.write),
});

export default async function handler(req, res) {
    if (typeof res?.end === 'function') withTiming(res);
    attachServerTiming(res);
    return baseHandler(req, res);
}
