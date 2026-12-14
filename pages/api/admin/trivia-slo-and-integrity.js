/**
 * GET/POST /api/admin/trivia-slo-and-integrity
 *
 * Operator workbench endpoint for:
 * - GET ?days=7:
 *     - First-party RUM SLO summary (`trivia_rum_slo_summary_v1`)
 *     - Recent high-risk fair-play integrity signals (`risk_score >= 30`,
 *       limit 50, joined with safe `profiles.username, display_name` only —
 *       NEVER `full_name`)
 * - POST:
 *     - action: 'triage_signal' -> calls `trivia_integrity_triage_v1`
 *     - action: 'prune_telemetry' -> calls `trivia_prune_operational_telemetry_v1`
 *     - action: 'batch_apply_human_difficulty' -> queries `trivia_question_telemetry_v2(200)`,
 *       filters `human_answers >= 30 && difficulty_mismatched === true`, groups by
 *       `empirical_difficulty` (`easy`/`medium`/`hard`), and either returns a
 *       `dryRun: true` preview or applies each group via `trivia_pool_batch_curate_v2`.
 *
 * Protected by withAdminSecondFactor(handler, { adminSession: 'handler' }) AND
 * requireTriviaAdminOperator inside the handler. Never falls back to anon key.
 */

import crypto from 'node:crypto';
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { requireMfaEnrolled } from '../../../src/lib/mfaGate';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull, SERVICE_ROLE_KEY_MISSING } from '../../../src/lib/server/serviceRoleKey.js';
import { isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';
import { requireTriviaOperator } from './trivia-pool-curate';

const VALID_TRIAGE_ACTIONS = new Set(['dismiss', 'warn', 'flag_review']);
const VALID_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
const BATCH_CHUNK_SIZE = 50;
const CURATE_MAX_IDS = 100;

let cachedServiceClient = null;
function getServiceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/admin/trivia-slo-and-integrity');
    if (!url || !key) return null;
    if (!cachedServiceClient) {
        cachedServiceClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedServiceClient;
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

async function fetchSafeProfileNamesBatched(client, userIds, warnings) {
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
            .select('id, username, display_name')
            .in('id', chunk)),
    );

    let failedChunks = 0;
    for (const { data, error } of results) {
        if (error) {
            failedChunks += 1;
            try { reportApiError(error, { route: 'admin/trivia-slo-and-integrity', section: 'profile_names_batch' }); } catch (_) {}
            continue;
        }
        if (Array.isArray(data)) {
            for (const row of data) {
                if (!row?.id) continue;
                const safeName = String(row.display_name || row.username || '').trim()
                    || `Player ${String(row.id).slice(0, 6)}`;
                map.set(String(row.id).toLowerCase(), safeName);
            }
        }
    }
    if (failedChunks > 0 && Array.isArray(warnings)) {
        warnings.push(`integrity_profiles_partial_failure:${failedChunks}`);
    }
    return map;
}

async function enforceOperatorMfaIfInteractive(req, res, client, operator) {
    if (operator.isMachine) return { ok: true, verifiedAt: null };
    const mfaGate = await requireMfaEnrolled(req, client, operator.user);
    if (!mfaGate.ok) {
        res.status(mfaGate.status || 403).json({
            ok: false,
            success: false,
            error: mfaGate.reason || 'MFA challenge required',
            requiresMfa: true,
            requiresEnrollment: mfaGate.requiresEnrollment === true,
        });
        return null;
    }
    return mfaGate;
}

async function handlePost(req, res, client, operator) {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';

    if (action === 'triage_signal') {
        const mfaGate = await enforceOperatorMfaIfInteractive(req, res, client, operator);
        if (!mfaGate) return undefined;

        const operatorId = !operator.isMachine && isValidTriviaUuid(operator.user?.id)
            ? operator.user.id.trim().toLowerCase()
            : (isValidTriviaUuid(body.operatorId) ? body.operatorId.trim().toLowerCase() : null);
        if (!operatorId) {
            return res.status(400).json({ ok: false, success: false, error: 'operator_required' });
        }

        const rawSignalId = typeof body.signalId === 'string'
            ? body.signalId.trim()
            : (typeof body.signal_id === 'string' ? body.signal_id.trim() : '');
        if (!isValidTriviaUuid(rawSignalId)) {
            return res.status(400).json({ ok: false, success: false, error: 'invalid_signal_id' });
        }
        const signalId = rawSignalId.toLowerCase();

        const rawTriageAction = typeof body.triageAction === 'string'
            ? body.triageAction.trim().toLowerCase()
            : (typeof body.triage_action === 'string' ? body.triage_action.trim().toLowerCase() : '');
        if (!VALID_TRIAGE_ACTIONS.has(rawTriageAction)) {
            return res.status(400).json({ ok: false, success: false, error: 'unsupported_triage_action' });
        }

        const note = typeof body.note === 'string'
            ? body.note.trim()
            : (typeof body.reason === 'string' ? body.reason.trim() : '');
        if (note.length < 8 || note.length > 500) {
            return res.status(400).json({ ok: false, success: false, error: 'reason_required' });
        }

        const { data, error } = await client.rpc('trivia_integrity_triage_v1', {
            p_operator_id: operatorId,
            p_signal_id: signalId,
            p_action: rawTriageAction,
            p_note: note,
        });

        if (error) {
            try { reportApiError(error, { route: 'admin/trivia-slo-and-integrity', action, signalId }); } catch (_) {}
            return res.status(503).json({ ok: false, success: false, error: 'integrity_triage_unavailable' });
        }
        if (!data || data.success !== true) {
            const code = data?.error || 'integrity_triage_rejected';
            const status = code === 'signal_not_found'
                ? 404
                : code === 'operator_capability_required'
                    ? 403
                    : 400;
            return res.status(status).json({ ok: false, success: false, error: code });
        }

        return res.status(200).json({
            ok: true,
            success: true,
            receiptId: data.receipt_id || null,
            signalId: data.signal_id || signalId,
            action: data.action || rawTriageAction,
        });
    }

    if (action === 'prune_telemetry') {
        if (!operator.canCurate) {
            return res.status(403).json({ ok: false, success: false, error: 'operator_capability_required' });
        }
        const mfaGate = await enforceOperatorMfaIfInteractive(req, res, client, operator);
        if (!mfaGate) return undefined;

        const retentionDays = parseIntClamped(
            body.retentionDays ?? body.retention_days,
            30,
            7,
            365,
        );

        const { data, error } = await client.rpc('trivia_prune_operational_telemetry_v1', {
            p_retention_days: retentionDays,
        });
        if (error) {
            try { reportApiError(error, { route: 'admin/trivia-slo-and-integrity', action, retentionDays }); } catch (_) {}
            return res.status(503).json({ ok: false, success: false, error: 'prune_telemetry_unavailable' });
        }

        const rumSamplesDeleted = Number.isFinite(Number(data?.rumSamplesDeleted))
            ? Math.max(0, Math.trunc(Number(data.rumSamplesDeleted)))
            : 0;
        return res.status(200).json({
            ok: true,
            success: true,
            ...(data && typeof data === 'object' ? data : { retentionDays }),
            totalDeleted: rumSamplesDeleted,
        });
    }

    if (action === 'batch_apply_human_difficulty') {
        if (!operator.canCurate) {
            return res.status(403).json({ ok: false, success: false, error: 'operator_capability_required' });
        }
        const dryRun = body.dryRun === true;
        if (!dryRun) {
            const mfaGate = await enforceOperatorMfaIfInteractive(req, res, client, operator);
            if (!mfaGate) return undefined;
        }

        const minHumanAnswers = parseIntClamped(body.minHumanAnswers, 30, 30, 500);
        const telemetryLimit = parseIntClamped(body.limit, 200, 1, 200);
        const rawReason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
        const reason = rawReason.length >= 8
            ? rawReason
            : `Batch recalibrate empirical difficulty from human telemetry (>=${minHumanAnswers} human answers)`;

        const { data: telemetryRows, error: telErr } = await client.rpc('trivia_question_telemetry_v2', {
            p_limit: telemetryLimit,
        });
        if (telErr) {
            try { reportApiError(telErr, { route: 'admin/trivia-slo-and-integrity', action }); } catch (_) {}
            return res.status(503).json({ ok: false, success: false, error: 'question_telemetry_unavailable' });
        }

        const grouped = { easy: [], medium: [], hard: [] };
        const seen = new Set();
        const candidates = [];

        for (const row of (Array.isArray(telemetryRows) ? telemetryRows : [])) {
            const qid = typeof row?.question_id === 'string' ? row.question_id.trim().toLowerCase() : '';
            if (!isValidTriviaUuid(qid) || seen.has(qid)) continue;
            const humanAnswers = Math.max(0, Math.trunc(Number(row.human_answers) || 0));
            const empiricalDiff = typeof row.empirical_difficulty === 'string'
                ? row.empirical_difficulty.trim().toLowerCase()
                : '';
            if (humanAnswers < minHumanAnswers || row.difficulty_mismatched !== true) continue;
            if (!VALID_DIFFICULTIES.has(empiricalDiff)) continue;

            seen.add(qid);
            grouped[empiricalDiff].push(qid);
            candidates.push({
                questionId: qid,
                category: row.category || 'general',
                labeledDifficulty: row.labeled_difficulty || 'medium',
                empiricalDifficulty: empiricalDiff,
                humanAnswers,
                humanAccuracyPct: row.human_accuracy_pct !== null && row.human_accuracy_pct !== undefined
                    ? Number(row.human_accuracy_pct)
                    : null,
            });
        }

        if (dryRun) {
            return res.status(200).json({
                ok: true,
                success: true,
                dryRun: true,
                minHumanAnswers,
                totalMatched: candidates.length,
                groups: {
                    easy: grouped.easy.length,
                    medium: grouped.medium.length,
                    hard: grouped.hard.length,
                },
                candidates,
            });
        }

        const operatorId = !operator.isMachine && isValidTriviaUuid(operator.user?.id)
            ? operator.user.id.trim().toLowerCase()
            : (isValidTriviaUuid(body.operatorId) ? body.operatorId.trim().toLowerCase() : null);
        if (!operatorId) {
            return res.status(400).json({ ok: false, success: false, error: 'operator_required' });
        }

        const receipts = [];
        let totalUpdated = 0;

        for (const diff of ['easy', 'medium', 'hard']) {
            const ids = grouped[diff];
            for (let start = 0; start < ids.length; start += CURATE_MAX_IDS) {
                const chunk = ids.slice(start, start + CURATE_MAX_IDS);
                const { data: curateData, error: curateErr } = await client.rpc('trivia_pool_batch_curate_v2', {
                    p_operator_id: operatorId,
                    p_question_ids: chunk,
                    p_action: `set_difficulty_${diff}`,
                    p_reason: reason,
                });
                if (curateErr) {
                    try { reportApiError(curateErr, { route: 'admin/trivia-slo-and-integrity', action, difficulty: diff }); } catch (_) {}
                    return res.status(503).json({
                        ok: false,
                        success: false,
                        error: 'batch_difficulty_update_failed',
                        partialReceipts: receipts,
                    });
                }
                if (!curateData || curateData.success !== true) {
                    const code = curateData?.error || 'batch_difficulty_update_failed';
                    return res.status(code === 'operator_capability_required' ? 403 : 400).json({
                        ok: false,
                        success: false,
                        error: code,
                        partialReceipts: receipts,
                    });
                }
                const updatedCount = Number.isFinite(Number(curateData.updated_count))
                    ? Math.trunc(Number(curateData.updated_count))
                    : chunk.length;
                totalUpdated += updatedCount;
                receipts.push({
                    difficulty: diff,
                    count: updatedCount,
                    receiptId: curateData.receipt_id || null,
                });
            }
        }

        return res.status(200).json({
            ok: true,
            success: true,
            dryRun: false,
            minHumanAnswers,
            totalMatched: candidates.length,
            totalUpdated,
            groups: {
                easy: grouped.easy.length,
                medium: grouped.medium.length,
                hard: grouped.hard.length,
            },
            receipts,
        });
    }

    return res.status(400).json({ ok: false, success: false, error: 'unsupported_action' });
}

async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Allow', 'GET, POST');

    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ ok: false, success: false, error: 'method_not_allowed' });
    }

    const limitConfig = req.method === 'POST' ? LIMITS.write : LIMITS.read;
    if (!applyRateLimit(req, res, { ...limitConfig, scope: 'admin-trivia-slo-integrity' })) {
        return undefined;
    }

    const client = getServiceClient();
    if (!client) {
        res.setHeader('Retry-After', '60');
        return res.status(503).json({
            ok: false,
            success: false,
            error: 'server_configuration_unavailable',
            code: SERVICE_ROLE_KEY_MISSING,
        });
    }

    try {
        const operator = await requireTriviaAdminOperator(req, res, client);
        if (!operator) return undefined;

        if (req.method === 'POST') {
            return await handlePost(req, res, client, operator);
        }

        const days = parseIntClamped(req.query?.days, 7, 1, 30);
        const warnings = [];

        const [sloRes, signalsRes] = await Promise.all([
            client.rpc('trivia_rum_slo_summary_v1', { p_days: days }),
            client
                .from('trivia_integrity_signals')
                .select('id, session_id, user_id, mode, tab_blur_count, copy_attempt_count, paste_attempt_count, avg_answer_ms, min_answer_ms, fast_correct_count, accuracy_pct, risk_score, risk_flags, created_at, updated_at')
                .gte('risk_score', 30)
                .order('risk_score', { ascending: false })
                .order('created_at', { ascending: false })
                .limit(50),
        ]);

        let slo = { days, totalSamples: 0, surfaces: [] };
        if (sloRes.error) {
            warnings.push('rum_slo_unavailable');
            try { reportApiError(sloRes.error, { route: 'admin/trivia-slo-and-integrity', section: 'slo' }); } catch (_) {}
        } else if (sloRes.data && typeof sloRes.data === 'object') {
            slo = sloRes.data;
        }

        let integritySignals = [];
        if (signalsRes.error) {
            warnings.push('integrity_signals_unavailable');
            try { reportApiError(signalsRes.error, { route: 'admin/trivia-slo-and-integrity', section: 'integrity' }); } catch (_) {}
        } else {
            const rawSignals = Array.isArray(signalsRes.data) ? signalsRes.data : [];
            const profileMap = await fetchSafeProfileNamesBatched(
                client,
                rawSignals.map((r) => r?.user_id),
                warnings,
            );
            integritySignals = rawSignals.map((row) => {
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
                    updatedAt: row.updated_at || null,
                };
            });
        }

        return res.status(200).json({
            ok: true,
            success: true,
            generatedAt: new Date().toISOString(),
            days,
            warnings,
            slo,
            integritySignals,
        });
    } catch (error) {
        try { reportApiError(error, { route: 'admin/trivia-slo-and-integrity' }); } catch (_) {}
        if (!res.headersSent) {
            return res.status(500).json({ ok: false, success: false, error: 'internal_error' });
        }
        return undefined;
    }
}

// adminSession 'handler': this route authorises its own callers. requireTriviaAdminOperator: platform admin, trivia operator or the machine secret.
// Listed in __tests__/admin-wrapper-requires-the-admin-role.law.test.mjs.
export default withAdminSecondFactor(handler, { adminSession: 'handler' });
