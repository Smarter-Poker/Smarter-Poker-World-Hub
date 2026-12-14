/**
 * GET /api/admin/trivia-telemetry
 *
 * Admin/operator telemetry, 1 PM Matinee vs 8 PM Nightly daily health digest,
 * empirical question difficulty calibration, and fair-play trust score drill-down
 * for /admin/trivia-pool.
 *
 * Query params:
 *   - view=all|telemetry|digest|fairplay (default: all)
 *   - limit=1..200 (default: 60)
 *   - days=1..30 (default: 7)
 *
 * Protected by withAdminSecondFactor (strict platform admin + machine secret)
 * AND requireTriviaAdminOperator inside the handler. Never falls back to anon key.
 */
import crypto from 'node:crypto';
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey.js';
import { isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';
import { requireTriviaOperator } from './trivia-pool-curate';

const VALID_VIEWS = new Set(['all', 'telemetry', 'digest', 'fairplay']);
const VALID_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
const BATCH_CHUNK_SIZE = 50;

let cachedServiceClient = null;
function getSupabaseServiceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/admin/trivia-telemetry');
    if (!url || !key) return null;
    if (!cachedServiceClient) {
        cachedServiceClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedServiceClient;
}

function isMissingRpcError(err) {
    if (!err) return false;
    const code = String(err.code || '').toUpperCase();
    const msg = String(err.message || err || '');
    return code === '42883'
        || code === 'PGRST202'
        || /Could not find the function|Unexpected rpc|does not exist/i.test(msg);
}

function normalizeCurateReason(rawReason, fallbackReason) {
    const clean = (typeof rawReason === 'string' ? rawReason.trim() : '').slice(0, 500);
    if (clean.length >= 8) return clean;
    if (clean.length > 0) {
        return `${fallbackReason}: ${clean}`.slice(0, 500);
    }
    return fallbackReason.slice(0, 500);
}

function hasValidAdminSecret(req) {
    const provided = typeof req.headers?.['x-admin-secret'] === 'string'
        ? req.headers['x-admin-secret'].trim()
        : '';
    const expected = typeof process.env.ADMIN_ROUTE_SECRET === 'string'
        ? process.env.ADMIN_ROUTE_SECRET.trim()
        : '';
    if (!provided || !expected) return false;
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function requireTriviaAdminOperator(req, res, client) {
    if (hasValidAdminSecret(req)) {
        return { user: { id: 'admin-secret' }, isMachine: true, canCurate: true };
    }
    return requireTriviaOperator(req, res, client);
}

function parseIntClamped(raw, fallback, min, max) {
    if (raw === undefined || raw === null || raw === '') return fallback;
    const parsed = Number.parseInt(String(raw), 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
}

async function fetchQuestionDetailsBatched(client, questionIds, warnings) {
    const map = new Map();
    const validIds = Array.from(
        new Set(
            (Array.isArray(questionIds) ? questionIds : [])
                .map((id) => String(id || '').trim().toLowerCase())
                .filter((id) => isValidTriviaUuid(id)),
        ),
    );
    if (validIds.length === 0) return map;

    const chunks = [];
    for (let start = 0; start < validIds.length; start += BATCH_CHUNK_SIZE) {
        chunks.push(validIds.slice(start, start + BATCH_CHUNK_SIZE));
    }

    const results = await Promise.all(
        chunks.map((chunk) => client
            .from('trivia_questions')
            .select('id, category, difficulty, question, options, correct_index, explanation')
            .in('id', chunk)),
    );

    let failedChunks = 0;
    for (const { data, error } of results) {
        if (error) {
            failedChunks += 1;
            try { reportApiError(error, { route: 'admin/trivia-telemetry', section: 'question_details_batch' }); } catch (_) {}
            continue;
        }
        if (Array.isArray(data)) {
            for (const row of data) {
                if (row?.id) map.set(String(row.id).toLowerCase(), row);
            }
        }
    }
    if (failedChunks > 0 && Array.isArray(warnings)) {
        warnings.push(`question_details_partial_failure:${failedChunks}`);
    }
    return map;
}

async function fetchProfileNamesBatched(client, userIds, warnings) {
    const map = new Map();
    const validIds = Array.from(
        new Set(
            (Array.isArray(userIds) ? userIds : [])
                .map((id) => String(id || '').trim().toLowerCase())
                .filter((id) => isValidTriviaUuid(id)),
        ),
    );
    if (validIds.length === 0) return map;

    const chunks = [];
    for (let start = 0; start < validIds.length; start += BATCH_CHUNK_SIZE) {
        chunks.push(validIds.slice(start, start + BATCH_CHUNK_SIZE));
    }

    const results = await Promise.all(
        chunks.map((chunk) => client
            .from('profiles')
            .select('id, username')
            .in('id', chunk)),
    );

    let failedChunks = 0;
    for (const { data, error } of results) {
        if (error) {
            failedChunks += 1;
            try { reportApiError(error, { route: 'admin/trivia-telemetry', section: 'profile_names_batch' }); } catch (_) {}
            continue;
        }
        if (Array.isArray(data)) {
            for (const row of data) {
                if (!row?.id) continue;
                const displayName = String(row.username || '').trim() || `Player ${String(row.id).slice(0, 6)}`;
                map.set(String(row.id).toLowerCase(), displayName);
            }
        }
    }
    if (failedChunks > 0 && Array.isArray(warnings)) {
        warnings.push(`fairplay_profiles_partial_failure:${failedChunks}`);
    }
    return map;
}

async function handleOperatorAction(req, res, client, operator) {
    if (!operator.canCurate) {
        return res.status(403).json({ ok: false, success: false, error: 'operator_capability_required' });
    }
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
    const rawQuestionId = typeof body.questionId === 'string' ? body.questionId.trim() : '';
    if (!isValidTriviaUuid(rawQuestionId)) {
        return res.status(400).json({ ok: false, success: false, error: 'invalid_question_id' });
    }
    const questionId = rawQuestionId.toLowerCase();
    const nowIso = new Date().toISOString();

    if (action === 'apply_empirical_difficulty') {
        const rawDiff = typeof body.empiricalDifficulty === 'string'
            ? body.empiricalDifficulty.trim().toLowerCase()
            : (typeof body.difficulty === 'string' ? body.difficulty.trim().toLowerCase() : '');
        if (!VALID_DIFFICULTIES.has(rawDiff)) {
            return res.status(400).json({ ok: false, success: false, error: 'invalid_difficulty' });
        }
        const normalizedReason = normalizeCurateReason(
            body.reason,
            `Apply empirical difficulty (${rawDiff}) from telemetry workbench`,
        );
        const operatorId = !operator.isMachine && isValidTriviaUuid(operator.user?.id)
            ? operator.user.id.trim().toLowerCase()
            : null;

        if (operatorId && typeof client.rpc === 'function') {
            try {
                const { data: rpcData, error: rpcErr } = await client.rpc('trivia_pool_batch_curate_v2', {
                    p_operator_id: operatorId,
                    p_question_ids: [questionId],
                    p_action: `set_difficulty_${rawDiff}`,
                    p_reason: normalizedReason,
                });
                if (!rpcErr && rpcData && typeof rpcData === 'object') {
                    if (rpcData.success !== true) {
                        const code = rpcData.error || 'difficulty_update_failed';
                        const status = code === 'questions_not_found'
                            ? 404
                            : code === 'operator_capability_required'
                                ? 403
                                : 400;
                        return res.status(status).json({ ok: false, success: false, error: code });
                    }
                    return res.status(200).json({
                        ok: true,
                        success: true,
                        questionId,
                        difficulty: rpcData.new_difficulty || rawDiff,
                        receiptId: rpcData.receipt_id || null,
                    });
                }
                if (rpcErr && !isMissingRpcError(rpcErr)) {
                    try { reportApiError(rpcErr, { route: 'admin/trivia-telemetry', action, questionId }); } catch (_) {}
                    return res.status(500).json({ ok: false, success: false, error: 'difficulty_update_failed' });
                }
            } catch (rpcThrown) {
                if (!isMissingRpcError(rpcThrown)) {
                    throw rpcThrown;
                }
            }
        }

        const { data, error } = await client
            .from('trivia_questions')
            .update({
                difficulty: rawDiff,
                retagged_difficulty: rawDiff,
                updated_at: nowIso,
            })
            .eq('id', questionId)
            .select('id, difficulty')
            .maybeSingle();

        if (error) {
            try { reportApiError(error, { route: 'admin/trivia-telemetry', action, questionId }); } catch (_) {}
            return res.status(500).json({ ok: false, success: false, error: 'difficulty_update_failed' });
        }
        if (!data) {
            return res.status(404).json({ ok: false, success: false, error: 'question_not_found' });
        }
        return res.status(200).json({
            ok: true,
            success: true,
            questionId: data.id,
            difficulty: data.difficulty,
        });
    }

    if (action === 'quarantine_question') {
        if (body.reason !== undefined && body.reason !== null && typeof body.reason !== 'string') {
            return res.status(400).json({ ok: false, success: false, error: 'invalid_reason' });
        }
        const normalizedReason = normalizeCurateReason(
            body.reason,
            'Operator quarantined question from telemetry workbench',
        );
        const operatorId = !operator.isMachine && isValidTriviaUuid(operator.user?.id)
            ? operator.user.id.trim().toLowerCase()
            : null;

        if (operatorId && typeof client.rpc === 'function') {
            try {
                const { data: rpcData, error: rpcErr } = await client.rpc('trivia_pool_batch_curate_v2', {
                    p_operator_id: operatorId,
                    p_question_ids: [questionId],
                    p_action: 'quarantine',
                    p_reason: normalizedReason,
                });
                if (!rpcErr && rpcData && typeof rpcData === 'object') {
                    if (rpcData.success !== true) {
                        const code = rpcData.error || 'quarantine_update_failed';
                        const status = code === 'questions_not_found'
                            ? 404
                            : code === 'operator_capability_required'
                                ? 403
                                : 400;
                        return res.status(status).json({ ok: false, success: false, error: code });
                    }
                    return res.status(200).json({
                        ok: true,
                        success: true,
                        questionId,
                        quarantined: true,
                        receiptId: rpcData.receipt_id || null,
                    });
                }
                if (rpcErr && !isMissingRpcError(rpcErr)) {
                    try { reportApiError(rpcErr, { route: 'admin/trivia-telemetry', action, questionId }); } catch (_) {}
                    return res.status(500).json({ ok: false, success: false, error: 'quarantine_update_failed' });
                }
            } catch (rpcThrown) {
                if (!isMissingRpcError(rpcThrown)) {
                    throw rpcThrown;
                }
            }
        } else if (typeof client.rpc === 'function') {
            try {
                const { data: quarData, error: quarErr } = await client.rpc('trivia_quarantine_question_v1', {
                    p_question_id: questionId,
                    p_reason_code: 'operator_telemetry_quarantine',
                    p_source: 'operations',
                    p_actor: 'admin:trivia-telemetry',
                    p_detail: { reason: normalizedReason },
                });
                if (!quarErr && quarData && typeof quarData === 'object') {
                    if (quarData.success !== true) {
                        const code = quarData.error || 'quarantine_update_failed';
                        return res.status(code === 'question_not_found' ? 404 : 400).json({
                            ok: false,
                            success: false,
                            error: code,
                        });
                    }
                    return res.status(200).json({
                        ok: true,
                        success: true,
                        questionId,
                        quarantined: true,
                    });
                }
                if (quarErr && !isMissingRpcError(quarErr)) {
                    try { reportApiError(quarErr, { route: 'admin/trivia-telemetry', action, questionId }); } catch (_) {}
                    return res.status(500).json({ ok: false, success: false, error: 'quarantine_update_failed' });
                }
            } catch (rpcThrown) {
                if (!isMissingRpcError(rpcThrown)) {
                    throw rpcThrown;
                }
            }
        }

        const { data: updatedQuestion, error: updateErr } = await client
            .from('trivia_questions')
            .update({
                audit_verified: false,
                updated_at: nowIso,
            })
            .eq('id', questionId)
            .select('id')
            .maybeSingle();

        if (updateErr) {
            try { reportApiError(updateErr, { route: 'admin/trivia-telemetry', action, questionId }); } catch (_) {}
            return res.status(500).json({ ok: false, success: false, error: 'quarantine_update_failed' });
        }
        if (!updatedQuestion) {
            return res.status(404).json({ ok: false, success: false, error: 'question_not_found' });
        }

        const actorLabel = operator.isMachine
            ? 'admin:trivia-telemetry'
            : `operator:${operator.user?.id || 'unknown'}`;
        const reportPayload = {
            question_id: questionId,
            user_id: isValidTriviaUuid(operator.user?.id) ? operator.user.id : null,
            reason: 'other',
            note: normalizedReason,
            state: 'upheld',
            valid: true,
            triaged_at: nowIso,
            triaged_by: actorLabel,
            triage_note: normalizedReason,
            resolved_at: nowIso,
            resolution: 'quarantined_from_telemetry',
        };
        const { error: reportErr } = await client
            .from('trivia_question_reports')
            .insert(reportPayload);
        if (reportErr) {
            try { reportApiError(reportErr, { route: 'admin/trivia-telemetry', action: 'quarantine_audit_report', questionId }); } catch (_) {}
        }

        return res.status(200).json({
            ok: true,
            success: true,
            questionId: updatedQuestion.id,
            quarantined: true,
        });
    }

    return res.status(400).json({ ok: false, success: false, error: 'unsupported_action' });
}

async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Allow', 'GET, POST');

    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    const limitConfig = req.method === 'POST' ? LIMITS.write : LIMITS.read;
    if (!applyRateLimit(req, res, { ...limitConfig, scope: 'admin-trivia-telemetry' })) {
        return undefined;
    }

    const client = getSupabaseServiceClient();
    if (!client) {
        return res.status(503).json({ success: false, error: 'server_configuration_unavailable' });
    }

    try {
        const operator = await requireTriviaAdminOperator(req, res, client);
        if (!operator) return undefined;

        if (req.method === 'POST') {
            return await handleOperatorAction(req, res, client, operator);
        }

        const rawView = typeof req.query?.view === 'string' ? req.query.view.trim().toLowerCase() : 'all';
        const view = VALID_VIEWS.has(rawView) ? rawView : 'all';
        const limit = parseIntClamped(req.query?.limit, 60, 1, 200);
        const days = parseIntClamped(req.query?.days, 7, 1, 30);

        const wantTelemetry = view === 'all' || view === 'telemetry';
        const wantDigest = view === 'all' || view === 'digest';
        const wantFairplay = view === 'all' || view === 'fairplay';

        const fetchTelemetryRpc = async () => {
            try {
                const v2 = await client.rpc('trivia_question_telemetry_v2', { p_limit: limit });
                if (v2?.error && isMissingRpcError(v2.error)) {
                    return await client.rpc('trivia_question_telemetry_v1', { p_limit: limit });
                }
                return v2;
            } catch (err) {
                if (isMissingRpcError(err)) {
                    return await client.rpc('trivia_question_telemetry_v1', { p_limit: limit });
                }
                throw err;
            }
        };

        const [telemetryRes, digestRes, fairplayRes] = await Promise.all([
            wantTelemetry
                ? fetchTelemetryRpc()
                : Promise.resolve({ data: null, error: null }),
            wantDigest
                ? client.rpc('trivia_daily_slot_health_digest_v1', { p_days: days })
                : Promise.resolve({ data: null, error: null }),
            wantFairplay
                ? client
                    .from('trivia_integrity_signals')
                    .select('id, session_id, user_id, mode, tab_blur_count, copy_attempt_count, paste_attempt_count, avg_answer_ms, min_answer_ms, fast_correct_count, accuracy_pct, risk_score, risk_flags, created_at, updated_at')
                    .order('risk_score', { ascending: false })
                    .order('created_at', { ascending: false })
                    .limit(30)
                : Promise.resolve({ data: null, error: null }),
        ]);

        const warnings = [];
        let telemetry = [];
        if (wantTelemetry) {
            if (telemetryRes.error) {
                warnings.push('question_telemetry_unavailable');
                try { reportApiError(telemetryRes.error, { route: 'admin/trivia-telemetry', section: 'telemetry' }); } catch (_) {}
            } else {
                const rawTelemetry = Array.isArray(telemetryRes.data) ? telemetryRes.data : [];
                const detailMap = await fetchQuestionDetailsBatched(
                    client,
                    rawTelemetry.map((r) => r?.question_id),
                    warnings,
                );
                telemetry = rawTelemetry.map((row) => {
                    const details = detailMap.get(String(row?.question_id || '').toLowerCase()) || null;
                    const options = Array.isArray(details?.options) ? details.options : [];
                    const rpcOptionCount = Number.isInteger(Number(row.option_count)) && Number(row.option_count) >= 2
                        ? Number(row.option_count)
                        : null;
                    const optCount = options.length > 0 ? options.length : (rpcOptionCount ?? 4);
                    const rawOptionPcts = Array.isArray(row.option_pcts) ? row.option_pcts.map((v) => Number(v) || 0) : [];
                    const optionPcts = rawOptionPcts.slice(0, optCount);
                    const totalAnswers = Number(row.total_answers) || 0;
                    const humanAnswers = row.human_answers !== undefined && row.human_answers !== null
                        ? Math.max(0, Math.trunc(Number(row.human_answers) || 0))
                        : null;
                    const humanAccuracyPct = row.human_accuracy_pct !== undefined && row.human_accuracy_pct !== null
                        ? Number(row.human_accuracy_pct)
                        : null;
                    const correctIndex = Number.isInteger(details?.correct_index) ? details.correct_index : null;
                    let deadDistractorCount = Number.isFinite(Number(row.dead_distractor_count))
                        ? Math.max(0, Math.trunc(Number(row.dead_distractor_count)))
                        : 0;
                    if (rpcOptionCount === null && totalAnswers >= 40 && optCount > 0) {
                        deadDistractorCount = 0;
                        for (let idx = 0; idx < optCount; idx += 1) {
                            if (correctIndex !== null && idx === correctIndex) continue;
                            if ((optionPcts[idx] ?? 0) < 2.0) {
                                deadDistractorCount += 1;
                            }
                        }
                    }
                    return {
                        questionId: row.question_id,
                        category: row.category || details?.category || 'general',
                        labeledDifficulty: row.labeled_difficulty || details?.difficulty || 'medium',
                        empiricalDifficulty: row.empirical_difficulty || 'medium',
                        difficultyMismatched: row.difficulty_mismatched === true,
                        question: row.question || details?.question || '',
                        optionCount: optCount,
                        totalAnswers,
                        accuracyPct: row.accuracy_pct !== null && row.accuracy_pct !== undefined ? Number(row.accuracy_pct) : null,
                        humanAnswers,
                        humanAccuracyPct,
                        medianResponseMs: Number(row.median_response_ms) || 0,
                        deadDistractorCount,
                        reports24h: Number(row.reports_24h) || 0,
                        reportSpike: row.report_spike === true,
                        optionPcts,
                        options,
                        correctIndex,
                        explanation: typeof details?.explanation === 'string' ? details.explanation : '',
                    };
                });
            }
        }

        let digest = [];
        if (wantDigest) {
            if (digestRes.error) {
                warnings.push('daily_slot_digest_unavailable');
                try { reportApiError(digestRes.error, { route: 'admin/trivia-telemetry', section: 'digest' }); } catch (_) {}
            } else {
                digest = (Array.isArray(digestRes.data) ? digestRes.data : []).map((row) => ({
                    tournamentId: row.tournament_id,
                    localDate: row.local_date || null,
                    slotKey: row.slot_key === 'matinee' ? 'matinee' : 'nightly',
                    slotLabel: row.slot_label || (row.slot_key === 'matinee' ? '1:00 PM CT Matinee' : '8:00 PM CT Nightly'),
                    lifecycleState: row.lifecycle_state || 'scheduled',
                    humanEntrants: Number(row.human_entrants) || 0,
                    totalEntrants: Number(row.total_entrants) || 0,
                    seatTicketRedemptions: Number(row.seat_ticket_redemptions) || 0,
                    prizePool: Number(row.prize_pool) || 0,
                    roundsCompleted: Number(row.rounds_completed) || 0,
                    avgTiebreakMs: Number(row.avg_tiebreak_ms) || 0,
                    settledAt: row.settled_at || null,
                }));
            }
        }

        let fairplay = [];
        if (wantFairplay) {
            if (fairplayRes.error) {
                warnings.push('fairplay_signals_unavailable');
                try { reportApiError(fairplayRes.error, { route: 'admin/trivia-telemetry', section: 'fairplay' }); } catch (_) {}
            } else {
                const rawSignals = Array.isArray(fairplayRes.data) ? fairplayRes.data : [];
                const profileMap = await fetchProfileNamesBatched(
                    client,
                    rawSignals.map((r) => r?.user_id),
                    warnings,
                );
                fairplay = rawSignals.map((row) => {
                    const uid = String(row.user_id || '').toLowerCase();
                    const riskScore = Math.min(100, Math.max(0, Number(row.risk_score) || 0));
                    return {
                        id: row.id,
                        sessionId: row.session_id,
                        userId: row.user_id,
                        displayName: profileMap.get(uid) || `Player ${uid.slice(0, 6)}`,
                        mode: row.mode || 'unknown',
                        riskScore,
                        trustScore: Math.max(0, 100 - riskScore),
                        tabBlurCount: Number(row.tab_blur_count) || 0,
                        copyAttemptCount: Number(row.copy_attempt_count) || 0,
                        pasteAttemptCount: Number(row.paste_attempt_count) || 0,
                        avgAnswerMs: row.avg_answer_ms !== null && row.avg_answer_ms !== undefined ? Number(row.avg_answer_ms) : null,
                        minAnswerMs: row.min_answer_ms !== null && row.min_answer_ms !== undefined ? Number(row.min_answer_ms) : null,
                        fastCorrectCount: Number(row.fast_correct_count) || 0,
                        accuracyPct: row.accuracy_pct !== null && row.accuracy_pct !== undefined ? Number(row.accuracy_pct) : null,
                        riskFlags: Array.isArray(row.risk_flags) ? row.risk_flags : [],
                        createdAt: row.created_at || null,
                    };
                });
            }
        }

        return res.status(200).json({
            success: true,
            generatedAt: new Date().toISOString(),
            view,
            days,
            limit,
            warnings,
            telemetry,
            digest,
            fairplay,
        });
    } catch (error) {
        try { reportApiError(error, { route: 'admin/trivia-telemetry' }); } catch (_) {}
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'internal_error' });
        }
        return undefined;
    }
}

// adminSession 'handler': this route authorises its own callers. requireTriviaAdminOperator: platform admin, trivia operator or the machine secret.
// Listed in __tests__/admin-wrapper-requires-the-admin-role.law.test.mjs.
export default withAdminSecondFactor(handler, { adminSession: 'handler' });
