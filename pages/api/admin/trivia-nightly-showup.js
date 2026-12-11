/**
 * GET /api/admin/trivia-nightly-showup
 *
 * Read-only show-up report for recent Nightly Trivia events: entrants, humans
 * who opened Round 1, humans who answered at least one question, no-shows and
 * where humans dropped by round. Trivia operators only. SELECTs only; nothing
 * is written and no engine function is called.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { normalizeOperatorContext } from '../../../src/lib/trivia/operationsSnapshot.mjs';
import { buildNightlyShowUpReport } from '../../../src/lib/trivia/nightlyShowUpReport.mjs';

const EVENT_LIMIT = 14;

let cachedClient = null;
function serviceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !key) return null;
    if (!cachedClient) cachedClient = createClient(url, key, { auth: { persistSession: false } });
    return cachedClient;
}

async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Allow', 'GET');
    if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'method_not_allowed' });
    if (!applyRateLimit(req, res, LIMITS.read)) return undefined;

    const client = serviceClient();
    if (!client) return res.status(503).json({ success: false, error: 'server_configuration_unavailable' });

    try {
        if (!req.headers?.authorization?.startsWith('Bearer ')) {
            return res.status(401).json({ success: false, error: 'authorization_required' });
        }
        const { user, error: authError } = await getServerUserWithFallback(req, client);
        if (authError || !user?.id) return res.status(401).json({ success: false, error: 'invalid_session' });
        const { data: contextData, error: contextError } = await client.rpc('trivia_operator_context_v1', { p_operator_id: user.id });
        if (contextError) return res.status(503).json({ success: false, error: 'operator_context_unavailable' });
        if (!normalizeOperatorContext(contextData).allowed) {
            return res.status(403).json({ success: false, error: 'trivia_operator_required' });
        }

        const { data: tournaments, error: eventsError } = await client
            .from('trivia_tournament_metrics_v1')
            .select('tournament_id,scheduled_local_date,start_time,lifecycle_state,humans_entered,horses_entered,no_shows')
            .eq('schedule_kind', 'public_nightly')
            .in('lifecycle_state', ['live', 'settling', 'settled'])
            .order('start_time', { ascending: false })
            .limit(EVENT_LIMIT);
        if (eventsError) return res.status(503).json({ success: false, error: 'events_unavailable' });

        const ids = (tournaments || []).map(row => row.tournament_id);
        // One bounded read per event so a single response never truncates at
        // the API row limit (a full bracket seats at most 256 humans a round).
        const seatReads = await Promise.all(ids.map(id => client
            .from('trivia_tournament_seats')
            .select('tournament_id,round_number,participant_id,status,session_opened_at,answered_count')
            .eq('tournament_id', id)
            .eq('participant_kind', 'human')
            .limit(1000)));
        const failed = seatReads.find(read => read.error);
        if (failed) return res.status(503).json({ success: false, error: 'seats_unavailable' });

        return res.status(200).json({
            success: true,
            generatedAt: new Date().toISOString(),
            officialTimezone: 'America/Chicago',
            events: buildNightlyShowUpReport({ tournaments: tournaments || [], seats: seatReads.flatMap(read => read.data || []) }),
        });
    } catch (error) {
        try { reportApiError(error, { route: '/api/admin/trivia-nightly-showup' }); } catch (_) {}
        return res.status(500).json({ success: false, error: 'showup_report_failed' });
    }
}

// adminSession 'handler': this route authorises its own callers. trivia_operator_context_v1: trivia operators are not platform admins.
// Listed in __tests__/admin-wrapper-requires-the-admin-role.law.test.mjs.
export default withAdminSecondFactor(handler, { adminSession: 'handler' });
