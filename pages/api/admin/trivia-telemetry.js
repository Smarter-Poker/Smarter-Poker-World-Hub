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
import { isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';
import { requireTriviaOperator } from './trivia-pool-curate';

const VALID_VIEWS = new Set(['all', 'telemetry', 'digest', 'fairplay']);
const BATCH_CHUNK_SIZE = 50;

let cachedServiceClient = null;
function getSupabaseServiceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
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

async function fetchQuestionDetailsBatched(client, questionIds) {
    const map = new Map();
    const validIds = Array.from(
        new Set(
            (Array.isArray(questionIds) ? questionIds : [])
                .map((id) => String(id || '').trim().toLowerCase())
                .filter((id) => isValidTriviaUuid(id)),
        ),
    );
    for (let start = 0; start < validIds.length; start += BATCH_CHUNK_SIZE) {
        const chunk = validIds.slice(start, start + BATCH_CHUNK_SIZE);
        const { data, error } = await client
            .from('trivia_questions')
            .select('id, options, correct_index, explanation')
            .in('id', chunk);
        if (!error && Array.isArray(data)) {
            for (const row of data) {
                if (row?.id) map.set(String(row.id).toLowerCase(), row);
            }
        }
    }
    return map;
}

async function fetchProfileNamesBatched(client, userIds) {
    const map = new Map();
    const validIds = Array.from(
        new Set(
            (Array.isArray(userIds) ? userIds : [])
                .map((id) => String(id || '').trim().toLowerCase())
                .filter((id) => isValidTriviaUuid(id)),
        ),
    );
    for (let start = 0; start < validIds.length; start += BATCH_CHUNK_SIZE) {
        const chunk = validIds.slice(start, start + BATCH_CHUNK_SIZE);
        const { data, error } = await client
            .from('profiles')
            .select('id, username, full_name')
            .in('id', chunk);
        if (!error && Array.isArray(data)) {
            for (const row of data) {
                if (!row?.id) continue;
                const displayName = String(row.username || row.full_name || '').trim() || `Player ${String(row.id).slice(0, 6)}`;
                map.set(String(row.id).toLowerCase(), displayName);
            }
        }
    }
    return map;
}

async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Allow', 'GET');

    if (req.method !== 'GET') {
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'admin-trivia-telemetry' })) {
        return undefined;
    }

    const client = getSupabaseServiceClient();
    if (!client) {
        return res.status(503).json({ success: false, error: 'server_configuration_unavailable' });
    }

    try {
        const operator = await requireTriviaAdminOperator(req, res, client);
        if (!operator) return undefined;

        const rawView = typeof req.query?.view === 'string' ? req.query.view.trim().toLowerCase() : 'all';
        const view = VALID_VIEWS.has(rawView) ? rawView : 'all';
        const limit = parseIntClamped(req.query?.limit, 60, 1, 200);
        const days = parseIntClamped(req.query?.days, 7, 1, 30);

        const wantTelemetry = view === 'all' || view === 'telemetry';
        const wantDigest = view === 'all' || view === 'digest';
        const wantFairplay = view === 'all' || view === 'fairplay';

        const [telemetryRes, digestRes, fairplayRes] = await Promise.all([
            wantTelemetry
                ? client.rpc('trivia_question_telemetry_v1', { p_limit: limit })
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
                );
                telemetry = rawTelemetry.map((row) => {
                    const details = detailMap.get(String(row?.question_id || '').toLowerCase()) || null;
                    return {
                        questionId: row.question_id,
                        category: row.category || 'general',
                        labeledDifficulty: row.labeled_difficulty || 'medium',
                        empiricalDifficulty: row.empirical_difficulty || 'medium',
                        difficultyMismatched: row.difficulty_mismatched === true,
                        question: row.question || '',
                        totalAnswers: Number(row.total_answers) || 0,
                        accuracyPct: row.accuracy_pct !== null && row.accuracy_pct !== undefined ? Number(row.accuracy_pct) : null,
                        medianResponseMs: Number(row.median_response_ms) || 0,
                        deadDistractorCount: Number(row.dead_distractor_count) || 0,
                        reports24h: Number(row.reports_24h) || 0,
                        reportSpike: row.report_spike === true,
                        optionPcts: Array.isArray(row.option_pcts) ? row.option_pcts.map((v) => Number(v) || 0) : [],
                        options: Array.isArray(details?.options) ? details.options : [],
                        correctIndex: Number.isInteger(details?.correct_index) ? details.correct_index : null,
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

export default withAdminSecondFactor(handler);
