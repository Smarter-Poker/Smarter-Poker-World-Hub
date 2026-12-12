/**
 * GET /api/trivia/daily-ghost?sessionId=<uuid>
 *
 * Public read-only endpoint returning non-PII ghost pacing metadata for a
 * settled Daily Trivia session so a friend can race against the challenger's
 * real per-question run at `/hub/trivia/daily?beat=<sessionId>`.
 *
 * Security invariants:
 * - Strictly validates UUID format; rejects array params with 400.
 * - Only serves settled Daily sessions (`status in ('submitted','completed','expired')`).
 * - Never returns question prompts, answer keys, selected option indexes, or user PII.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';
import { resolveOgPlayerLabel } from './og-result-card';

let cachedServiceClient = null;
function serviceClient() {
    if (!cachedServiceClient) {
        const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
        const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
        if (!url || !key) throw new Error('daily ghost server configuration unavailable');
        cachedServiceClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    }
    return cachedServiceClient;
}

export function extractGhostPerQuestionOutcomes(settlementResult, correctCount, totalQuestions, sessionResultRow = null) {
    const perQ = Array.isArray(sessionResultRow?.per_question) && sessionResultRow.per_question.length > 0
        ? sessionResultRow.per_question
        : Array.isArray(settlementResult?.perQuestion) && settlementResult.perQuestion.length > 0
            ? settlementResult.perQuestion
            : Array.isArray(settlementResult?.per_question) && settlementResult.per_question.length > 0
                ? settlementResult.per_question
                : Array.isArray(settlementResult?.api_response_v1?.perQuestion) && settlementResult.api_response_v1.perQuestion.length > 0
                    ? settlementResult.api_response_v1.perQuestion
                    : null;
    if (perQ && perQ.length > 0) {
        return perQ.slice(0, 20).map((entry) => {
            const rawCorrect = entry?.wasCorrect ?? entry?.correct ?? entry?.isCorrect ?? entry?.is_correct;
            const correct = typeof rawCorrect === 'boolean'
                ? rawCorrect
                : String(entry?.outcome || '').trim().toLowerCase() === 'correct';
            const rawElapsed = entry?.elapsedMs ?? entry?.elapsed_ms ?? entry?.answer_time_ms ?? entry?.responseMs;
            return {
                correct,
                elapsedMs: Number.isFinite(Number(rawElapsed)) && Number(rawElapsed) > 0
                    ? Math.max(400, Math.min(25_000, Math.round(Number(rawElapsed))))
                    : null,
            };
        });
    }
    const safeTotal = Math.max(0, Math.min(20, Math.trunc(Number(totalQuestions) || 0)));
    const safeCorrect = Math.max(0, Math.min(safeTotal, Math.trunc(Number(correctCount) || 0)));
    const outcomes = [];
    for (let i = 0; i < safeTotal; i += 1) {
        outcomes.push({ correct: i < safeCorrect, elapsedMs: null });
    }
    return outcomes;
}

export default async function handler(req, res) {
    res.setHeader('Allow', 'GET');
    if (req.method !== 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return undefined;

    if (Array.isArray(req.query?.sessionId)) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(400).json({ success: false, error: 'invalid_session_id' });
    }
    const sessionId = typeof req.query?.sessionId === 'string' ? req.query.sessionId.trim() : '';
    if (!isValidTriviaUuid(sessionId)) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(400).json({ success: false, error: 'invalid_session_id' });
    }

    let client;
    try {
        client = serviceClient();
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/daily-ghost', operation: 'service_client' }); } catch (_) {}
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({ success: false, error: 'server_configuration_unavailable' });
    }

    try {
        const { data: session, error: sessionErr } = await client
            .from('trivia_sessions')
            .select('id, user_id, mode, status, correct_count, question_ids, created_at, submitted_at, settlement_result')
            .eq('id', sessionId)
            .eq('mode', 'daily')
            .in('status', ['submitted', 'completed', 'expired'])
            .maybeSingle();

        if (sessionErr) {
            try { reportApiError(sessionErr, { route: 'trivia/daily-ghost', sessionId }); } catch (_) {}
            res.setHeader('Cache-Control', 'no-store');
            return res.status(500).json({ success: false, error: 'ghost_lookup_failed' });
        }
        if (!session) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(404).json({ success: false, error: 'ghost_session_not_found' });
        }

        const [profileRes, sessionResultRes] = await Promise.all([
            session.user_id
                ? client
                    .from('profiles')
                    .select('display_name, username, is_horse')
                    .eq('id', session.user_id)
                    .maybeSingle()
                : Promise.resolve({ data: null }),
            client
                .from('trivia_session_results')
                .select('graded_total, correct, answer_time_ms_total, per_question')
                .eq('session_id', session.id)
                .maybeSingle(),
        ]);

        const sessionResultRow = sessionResultRes?.data || null;
        const sr = session.settlement_result && typeof session.settlement_result === 'object'
            ? session.settlement_result
            : null;
        const gradedTotal = Number(
            sessionResultRow?.graded_total
            ?? sr?.gradedTotal
            ?? sr?.graded_total
            ?? sr?.totalQuestions
            ?? sr?.total_questions,
        );
        const totalQuestions = Number.isFinite(gradedTotal) && gradedTotal > 0
            ? Math.trunc(gradedTotal)
            : (Array.isArray(session.question_ids) ? session.question_ids.length : 10);
        const rawCorrectCount = Number(sessionResultRow?.correct ?? session.correct_count) || 0;
        const correctCount = Math.max(0, Math.min(totalQuestions, rawCorrectCount));
        const rawResultMs = Number(sessionResultRow?.answer_time_ms_total ?? NaN);
        const rawSrElapsed = Number(sr?.elapsedSec ?? sr?.elapsed_sec ?? sr?.timeSpent ?? NaN);
        const computedElapsed = session.created_at && session.submitted_at
            ? Math.round((new Date(session.submitted_at).getTime() - new Date(session.created_at).getTime()) / 1000)
            : NaN;
        const elapsedSeconds = Number.isFinite(rawResultMs) && rawResultMs > 0
            ? Math.max(1, Math.round(rawResultMs / 1000))
            : Number.isFinite(rawSrElapsed) && rawSrElapsed > 0
                ? Math.round(rawSrElapsed)
                : (Number.isFinite(computedElapsed) && computedElapsed > 0 && computedElapsed <= 3600 ? computedElapsed : null);
        const perQuestionOutcomes = extractGhostPerQuestionOutcomes(sr, correctCount, totalQuestions, sessionResultRow);
        const avgMsPerQuestion = Number.isFinite(rawResultMs) && rawResultMs > 0 && totalQuestions > 0
            ? Math.max(900, Math.min(8_000, Math.round(rawResultMs / totalQuestions)))
            : elapsedSeconds && totalQuestions > 0
                ? Math.max(900, Math.min(8_000, Math.round((elapsedSeconds * 1000) / totalQuestions)))
                : 2_400;
        const playerLabel = resolveOgPlayerLabel(profileRes?.data);

        res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
        return res.status(200).json({
            success: true,
            ghost: {
                sessionId: session.id,
                displayName: playerLabel,
                playerName: playerLabel,
                correctCount,
                totalQuestions,
                elapsedSeconds,
                avgMsPerQuestion,
                perQuestionOutcomes,
            },
        });
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/daily-ghost', sessionId }); } catch (_) {}
        res.setHeader('Cache-Control', 'no-store');
        return res.status(500).json({ success: false, error: 'ghost_lookup_failed' });
    }
}
