/**
 * GET / POST /api/admin/trivia-reports-workbench
 *
 * Operator-authenticated workbench API for /admin/trivia-pool's Player Reports
 * tab. Uses requireTriviaOperator (and requireMfaEnrolled on POST mutations)
 * to list and triage player-submitted trivia_question_reports through the
 * authoritative RPCs `trivia_question_report_queue_v1` and
 * `trivia_triage_question_report_v1`.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { requireMfaEnrolled } from '../../../src/lib/mfaGate';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireTriviaOperator } from './trivia-pool-curate';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_STATES = new Set(['triaged', 'upheld', 'dismissed', 'duplicate']);

let cachedClient = null;
function serviceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !key) return null;
    if (!cachedClient) {
        cachedClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedClient;
}

async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Allow', 'GET, POST');

    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    if (!applyRateLimit(req, res, req.method === 'POST' ? LIMITS.write : LIMITS.read)) {
        return undefined;
    }

    const client = serviceClient();
    if (!client) {
        return res.status(503).json({ success: false, error: 'server_configuration_unavailable' });
    }

    try {
        const operator = await requireTriviaOperator(req, res, client);
        if (!operator) return undefined;

        if (req.method === 'GET') {
            const rawLimit = Number.parseInt(String(req.query?.limit || '100'), 10);
            const limit = Number.isInteger(rawLimit) ? Math.min(200, Math.max(1, rawLimit)) : 100;
            const { data, error } = await client
                .from('trivia_question_report_queue_v1')
                .select('report_id, question_id, state, valid, reason, note, created_at, age_hours, open_valid_for_question, reject_reasons, category, difficulty, triaged_at, triaged_by')
                .order('created_at', { ascending: true })
                .limit(limit);
            if (error) {
                try { reportApiError(error, { route: 'admin/trivia-reports-workbench', method: 'GET' }); } catch (_) {}
                return res.status(503).json({ success: false, error: 'report_queue_unavailable' });
            }
            const rawReports = Array.isArray(data) ? data : [];
            const questionIds = Array.from(
                new Set(rawReports.map((r) => String(r?.question_id || '').trim()).filter((id) => UUID_RE.test(id))),
            );
            const questionById = new Map();
            for (let start = 0; start < questionIds.length; start += 50) {
                const { data: qRows } = await client
                    .from('trivia_questions')
                    .select('id, question, options, correct_index, explanation, category, difficulty')
                    .in('id', questionIds.slice(start, start + 50));
                for (const row of Array.isArray(qRows) ? qRows : []) {
                    if (row?.id) questionById.set(row.id, row);
                }
            }
            const reports = rawReports.map((row) => {
                const q = questionById.get(row.question_id) || null;
                return {
                    ...row,
                    question: q?.question || null,
                    options: Array.isArray(q?.options) ? q.options : null,
                    correct_index: Number.isInteger(q?.correct_index) ? q.correct_index : null,
                    explanation: q?.explanation || null,
                };
            });
            return res.status(200).json({
                success: true,
                count: reports.length,
                reports,
            });
        }

        if (!operator.canCurate) {
            return res.status(403).json({
                success: false,
                error: 'operator_capability_required',
            });
        }

        // The gate takes the service client and answers { ok, status, reason };
        // it does not write the response. Until 2026-12-10 this passed `res`
        // as the client and tested `!mfa`, which an answer object never is, so
        // the gate could not refuse (the route's wrapper still required a
        // proof on writes).
        const mfaGate = await requireMfaEnrolled(req, client, operator.user);
        if (!mfaGate?.ok) {
            return res.status(mfaGate?.status || 403).json({
                success: false,
                error: mfaGate?.reason || 'MFA Challenge Required',
                requiresMfa: true,
                requiresEnrollment: mfaGate?.requiresEnrollment === true,
            });
        }

        const body = req.body && typeof req.body === 'object' ? req.body : {};
        const reportId = String(body.reportId || body.report_id || '').trim();
        const state = String(body.state || '').trim().toLowerCase();
        const note = String(body.note || '').trim().slice(0, 500);

        if (!UUID_RE.test(reportId)) {
            return res.status(400).json({ success: false, error: 'invalid_report_id' });
        }
        if (!ALLOWED_STATES.has(state)) {
            return res.status(400).json({ success: false, error: 'invalid_triage_state' });
        }

        const { data, error } = await client.rpc('trivia_triage_question_report_v1', {
            p_report_id: reportId,
            p_state: state,
            p_actor: `operator:${operator.user.id}`,
            p_note: note || `Triaged via /admin/trivia-pool as ${state}`,
        });

        if (error) {
            try { reportApiError(error, { route: 'admin/trivia-reports-workbench', method: 'POST', reportId, state }); } catch (_) {}
            return res.status(500).json({ success: false, error: 'report_triage_failed' });
        }
        if (!data || data.success !== true) {
            const status = data?.error === 'report_not_found' ? 404 : 409;
            return res.status(status).json({ success: false, error: data?.error || 'report_triage_rejected' });
        }

        return res.status(200).json({
            success: true,
            reportId,
            state,
            result: data,
        });
    } catch (error) {
        try { reportApiError(error, { route: 'admin/trivia-reports-workbench', method: req.method }); } catch (_) {}
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'internal_error' });
        }
        return undefined;
    }
}

// adminSession 'handler': this route authorises its own callers. requireTriviaOperator: platform admin or trivia operator.
// Listed in __tests__/admin-wrapper-requires-the-admin-role.law.test.mjs.
export default withAdminSecondFactor(handler, { adminSession: 'handler' });
