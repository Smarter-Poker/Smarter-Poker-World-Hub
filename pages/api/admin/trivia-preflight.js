/**
 * GET /api/admin/trivia-preflight
 *
 * In-browser "7:50 PM CT Go/No-Go Preflight" + Fair-Play Integrity Anomaly
 * endpoint for /admin/trivia-pool's Ops Watchdog tab.
 *
 * Protected by requireTriviaOperator (`Cache-Control: private, no-store`).
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey.js';
import { scoreIntegrityAnomalies } from '../../../src/lib/trivia/integrityAnomalyModel.mjs';
import { listPublicQuizTopics } from '../../../src/lib/trivia/publicQuizTopics.mjs';
import { areTriviaTournamentsReleased } from '../../../src/lib/trivia/tournamentReleaseControl.mjs';
import { isTriviaPvpReleased } from '../../../src/lib/trivia/pvpReleaseControl.mjs';
import { requireTriviaOperator } from './trivia-pool-curate';

let cachedClient = null;
function serviceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/admin/trivia-preflight');
    if (!url || !key) return null;
    if (!cachedClient) {
        cachedClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedClient;
}

function formatPreflightSlotLabel(row) {
    const rawTime = String(row?.scheduled_local_time || '').trim();
    if (rawTime.startsWith('13:')) return '1:00 PM CT Matinee';
    if (rawTime.startsWith('20:')) return '8:00 PM CT Nightly';
    const startMs = Date.parse(row?.start_time || '');
    if (Number.isFinite(startMs)) {
        try {
            const hourText = new Intl.DateTimeFormat('en-US', {
                timeZone: 'America/Chicago',
                hour: 'numeric',
                hour12: false,
            }).format(new Date(startMs));
            const hour = Number(hourText);
            if (Number.isFinite(hour) && hour < 17) return '1:00 PM CT Matinee';
        } catch {
            // Fall through to default Nightly label.
        }
    }
    return '8:00 PM CT Nightly';
}

async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Allow', 'GET');

    if (req.method !== 'GET') {
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return undefined;

    const client = serviceClient();
    if (!client) {
        return res.status(503).json({ success: false, error: 'server_configuration_unavailable' });
    }

    try {
        const operator = await requireTriviaOperator(req, res, client);
        if (!operator) return undefined;

        const startedAt = Date.now();
        const [
            eligibleRes,
            openReportsRes,
            integrityRes,
            upcomingTourneyRes,
        ] = await Promise.all([
            client.from('trivia_eligible_question_pool_v1').select('question_id', { count: 'exact', head: true }),
            client.from('trivia_question_reports').select('id', { count: 'exact', head: true }).in('state', ['open', 'triaged']),
            client.rpc('trivia_integrity_review_queue_v1', { p_limit: 50 }),
            client
                .from('trivia_tournaments')
                .select('id, lifecycle_state, scheduled_local_date, scheduled_local_time, start_time, bracket_capacity')
                .in('lifecycle_state', ['scheduled', 'registration', 'live'])
                .order('start_time', { ascending: true })
                .limit(4),
        ]);

        const eligibleCount = eligibleRes.error ? null : Number(eligibleRes.count ?? 0);
        const openReportsCount = openReportsRes.error ? null : Number(openReportsRes.count ?? 0);
        const integrityPayload = integrityRes.error ? null : integrityRes.data;
        const anomalies = scoreIntegrityAnomalies({
            flaggedSessions: integrityPayload?.flaggedSessions || integrityPayload?.flagged_sessions || [],
            userAggregates: integrityPayload?.userAggregates || integrityPayload?.user_aggregates || [],
        });

        const upcomingInstances = (!upcomingTourneyRes.error && Array.isArray(upcomingTourneyRes.data))
            ? upcomingTourneyRes.data.map((row) => ({
                id: row.id,
                lifecycleState: row.lifecycle_state,
                scheduledLocalDate: row.scheduled_local_date || null,
                scheduledLocalTime: row.scheduled_local_time || null,
                startTime: row.start_time || null,
                bracketCapacity: row.bracket_capacity ?? null,
                slotLabel: formatPreflightSlotLabel(row),
            }))
            : [];
        const upcomingSummary = upcomingInstances
            .map((item) => `${item.scheduledLocalDate || 'TBD'} ${item.slotLabel} (${item.lifecycleState})`)
            .join(', ');

        const checks = [
            {
                id: 'tournaments_flag',
                label: 'Nightly Release Flag',
                passed: areTriviaTournamentsReleased(process.env),
                detail: areTriviaTournamentsReleased(process.env) ? 'TRIVIA_TOURNAMENTS_ENABLED=true' : 'Disabled',
            },
            {
                id: 'pvp_flag',
                label: 'PvP Release Flag',
                passed: isTriviaPvpReleased(process.env),
                detail: isTriviaPvpReleased(process.env) ? 'TRIVIA_PVP_ENABLED=true' : 'Disabled',
            },
            {
                id: 'eligible_pool',
                label: 'Eligible Question Pool Depth',
                passed: eligibleCount !== null && eligibleCount >= 200,
                detail: eligibleCount === null ? 'Query failed' : `${eligibleCount} eligible questions`,
            },
            {
                id: 'open_reports',
                label: 'Open Player Reports Backlog',
                passed: openReportsCount !== null && openReportsCount < 25,
                detail: openReportsCount === null ? 'Query failed' : `${openReportsCount} open reports`,
            },
            {
                id: 'integrity_critical',
                label: 'Critical Fair-Play Anomalies',
                passed: !integrityRes.error && anomalies.criticalCount === 0,
                detail: integrityRes.error
                    ? 'Integrity RPC unavailable'
                    : `${anomalies.criticalCount} critical, ${anomalies.highCount} high, ${anomalies.velocityAlertCount} velocity alerts`,
            },
            {
                id: 'seo_quiz_catalog',
                label: 'Public SEO Quiz Catalog',
                passed: listPublicQuizTopics().length >= 30,
                detail: `${listPublicQuizTopics().length} topics active`,
            },
            {
                id: 'upcoming_nightly',
                label: 'Active/Scheduled Daily Instances',
                passed: !upcomingTourneyRes.error && upcomingInstances.length > 0,
                detail: upcomingTourneyRes.error
                    ? 'Schedule lookup failed'
                    : upcomingInstances.length > 0
                        ? `${upcomingInstances.length} open/scheduled instance(s): ${upcomingSummary}`
                        : '0 open/scheduled instance(s)',
            },
        ];

        const passedCount = checks.filter((c) => c.passed).length;
        return res.status(200).json({
            success: true,
            ok: passedCount === checks.length,
            passedCount,
            totalCount: checks.length,
            durationMs: Date.now() - startedAt,
            checkedAt: new Date().toISOString(),
            checks,
            upcomingInstances,
            integrityAnomalies: anomalies,
        });
    } catch (error) {
        try { reportApiError(error, { route: 'admin/trivia-preflight' }); } catch (_) {}
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'internal_error' });
        }
        return undefined;
    }
}

// adminSession 'handler': this route authorises its own callers. requireTriviaOperator: platform admin or trivia operator.
// Listed in __tests__/admin-wrapper-requires-the-admin-role.law.test.mjs.
export default withAdminSecondFactor(handler, { adminSession: 'handler' });
