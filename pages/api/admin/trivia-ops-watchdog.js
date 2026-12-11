/**
 * GET /api/admin/trivia-ops-watchdog
 *
 * Read-only operational watchdog, push outbox monitor, empirical answer outlier
 * detector, and Post-Nightly scorecard for /admin/trivia-pool.
 *
 * Auth: admin/superadmin/god session token OR trivia_operator_context_v1 OR
 * machine ADMIN_ROUTE_SECRET (fail-closed; 403 for non-admin authenticated user,
 * 401 when unauthenticated, 503 if service-role credentials are missing).
 */

import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { requireAdminSecret } from '../../../src/lib/trivia/adminAuth';
import {
    ACTIVE_TRIVIA_CRONS,
    TRIVIA_PUSH_EVENTS,
    buildCategoryBurnRateForecast,
    buildPostNightlyScorecard,
    detectEmpiricalOutliers,
    detectStaleAndDuplicateQuestions,
    evaluateCronWatchdog,
    evaluateNightlyPreflight,
    summarizeFairPlayQueue,
    summarizeHorseRealismAndFunnel,
    summarizePushOutboxHealth,
} from '../../../src/lib/trivia/opsWatchdogModel.mjs';

let _supabase = null;
function getSupabase() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !key) return null;
    if (!_supabase) _supabase = createClient(url, key, { auth: { persistSession: false } });
    return _supabase;
}

async function resolveAdminAccess(req, supabase) {
    const token = req.headers?.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.slice(7).trim()
        : null;
    if (!token) return 'unauthenticated';
    try {
        const { data: authData, error: authErr } = await supabase.auth.getUser(token);
        const authUser = authData?.user;
        if (authErr || !authUser) return 'unauthenticated';
        const { data: prof } = await supabase
            .from('profiles')
            .select('is_admin, role')
            .eq('id', authUser.id)
            .maybeSingle();
        if (prof && (prof.is_admin === true || ['admin', 'superadmin', 'god'].includes(prof.role))) {
            return 'allowed';
        }
        const { data: opCtx, error: opErr } = await supabase.rpc('trivia_operator_context_v1', {
            p_operator_id: authUser.id,
        });
        if (opErr) return 'unavailable';
        return opCtx?.allowed === true ? 'allowed' : 'forbidden';
    } catch (err) {
        console.warn('[Trivia Ops Watchdog] role lookup failed:', err?.message || err);
        return 'unauthenticated';
    }
}

async function handler(req, res) {
    try {
        if (req.method !== 'GET') {
            res.setHeader('Allow', 'GET');
            return res.status(405).json({ success: false, error: 'method_not_allowed' });
        }
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'trivia-ops-watchdog' })) return undefined;

        const supabase = getSupabase();
        if (!supabase) {
            return res.status(503).json({ success: false, error: 'server_misconfigured' });
        }

        const access = await resolveAdminAccess(req, supabase);
        if (access === 'unavailable') {
            return res.status(503).json({ success: false, error: 'operator_context_unavailable' });
        }
        if (access === 'forbidden') {
            return res.status(403).json({ success: false, error: 'trivia_operator_required' });
        }
        if (access !== 'allowed' && !requireAdminSecret(req, res, { label: 'trivia-ops-watchdog' })) {
            return undefined;
        }

        const nowMs = Date.now();
        const dayAgoIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
        const sevenDaysAgoIso = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
        const sevenDaysAgoDate = sevenDaysAgoIso.slice(0, 10);
        const minAnswersRaw = Number.parseInt(String(req.query?.minAnswers ?? '30'), 10);
        const minAnswers = Number.isFinite(minAnswersRaw) && minAnswersRaw >= 5
            ? Math.min(500, minAnswersRaw)
            : 30;

        const cronNames = ACTIVE_TRIVIA_CRONS.map((spec) => spec.name);

        const [
            cronRes,
            outboxRes,
            dispatchRunsRes,
            answerStatsRes,
            scheduleRes,
            poolHealthRes,
            ledgerHealthRes,
            integrityQueueRes,
            calibrationRes,
            mutableQuestionsRes,
            pvpRatingsRes,
            pvpMatches7dRes,
            dailyScores7dRes,
            nightlyEntrants7dRes,
        ] = await Promise.all([
            // in-list: bounded 4 active Trivia cron names
            supabase
                .from('cron_health_log')
                .select('cron_name, last_run_at, last_status, last_duration_ms, error_message')
                .in('cron_name', cronNames.slice(0, 10))
                .order('last_run_at', { ascending: false })
                .limit(40),
            // in-list: bounded 3 Trivia push event names
            supabase
                .from('push_outbox')
                .select('id, event, status, attempts, failure_reason, created_at, sent_at')
                .in('event', TRIVIA_PUSH_EVENTS.slice(0, 10))
                .gte('created_at', dayAgoIso)
                .order('created_at', { ascending: false })
                .limit(500),
            supabase
                .from('push_dispatch_runs')
                .select('id, job, started_at, finished_at, claimed, sent, failed, skipped')
                .order('started_at', { ascending: false })
                .limit(10),
            supabase
                .from('trivia_question_answer_stats')
                .select('question_id, human_answers, human_correct, updated_at')
                .gte('human_answers', minAnswers)
                .order('human_answers', { ascending: false })
                .limit(400),
            supabase.rpc('trivia_tournament_schedule_v1', { p_user_id: null, p_days: 7 }),
            supabase.rpc('trivia_question_health_v1', { p_record: false }),
            supabase.rpc('trivia_ledger_health_v1'),
            supabase.rpc('trivia_integrity_review_queue_v1', { p_limit: 25 }),
            supabase.rpc('trivia_question_calibration_report_v1', { p_min_shown: 15, p_limit: 50 }),
            supabase
                .from('trivia_questions')
                .select('id, category, question, created_at')
                .in('category', ['poker_history', 'player_profiles', 'tournament_facts'])
                .gte('quality_score', 6)
                .order('created_at', { ascending: true })
                .limit(250),
            supabase
                .from('trivia_pvp_ratings')
                .select('user_id, elo, games_played, wins, losses, ties')
                .order('elo', { ascending: false })
                .limit(50),
            supabase
                .from('trivia_pvp_matches')
                .select('id, player1_id, player2_id, winner_id, status, created_at')
                .gte('created_at', sevenDaysAgoIso)
                .order('created_at', { ascending: false })
                .limit(400),
            supabase
                .from('trivia_scores')
                .select('user_id, play_date')
                .eq('mode', 'daily')
                .eq('server_verified', true)
                .gte('play_date', sevenDaysAgoDate)
                .limit(1000),
            supabase
                .from('trivia_tournament_entrants')
                .select('participant_id, participant_kind, entry_state, entered_at')
                .gte('entered_at', sevenDaysAgoIso)
                .limit(1000),
        ]);

        const answerRows = Array.isArray(answerStatsRes?.data) ? answerStatsRes.data : [];
        const prelimOutliers = detectEmpiricalOutliers(answerRows, new Map(), { minAnswers, limit: 25 });
        const outlierIds = prelimOutliers.outliers.map((o) => o.questionId).filter(Boolean);
        const questionLookup = new Map();

        if (outlierIds.length > 0) {
            // in-list: bounded top 25 empirical outlier question IDs
            const { data: qRows } = await supabase
                .from('trivia_questions')
                .select('id, category, difficulty, question')
                .in('id', outlierIds.slice(0, 25));
            for (const q of Array.isArray(qRows) ? qRows : []) {
                questionLookup.set(q.id, q);
            }
        }

        const pvpRatingsRows = Array.isArray(pvpRatingsRes?.data) ? pvpRatingsRes.data : [];
        const pvpMatchRows = Array.isArray(pvpMatches7dRes?.data) ? pvpMatches7dRes.data : [];
        const dailyScoresRows = Array.isArray(dailyScores7dRes?.data) ? dailyScores7dRes.data : [];
        const profileIdsSet = new Set();
        for (const r of pvpRatingsRows) {
            if (r?.user_id) profileIdsSet.add(r.user_id);
        }
        for (const m of pvpMatchRows) {
            if (m?.player1_id) profileIdsSet.add(m.player1_id);
            if (m?.player2_id) profileIdsSet.add(m.player2_id);
        }
        for (const d of dailyScoresRows) {
            if (d?.user_id) profileIdsSet.add(d.user_id);
        }
        const profileIds = Array.from(profileIdsSet);
        const profileMap = new Map();
        for (let offset = 0; offset < profileIds.length; offset += 50) {
            const batch = profileIds.slice(offset, offset + 50);
            // in-list: bounded 50 user ids per batch from PvP ratings, 7d matches, and 7d daily scores
            const { data: profRows } = await supabase
                .from('profiles')
                .select('id, is_horse')
                .in('id', batch);
            for (const p of Array.isArray(profRows) ? profRows : []) {
                profileMap.set(p.id, p);
            }
        }

        const sourceErrors = [
            ['crons', cronRes?.error],
            ['pushOutbox', outboxRes?.error],
            ['dispatchRuns', dispatchRunsRes?.error],
            ['answerStats', answerStatsRes?.error],
            ['schedule', scheduleRes?.error],
            ['poolHealth', poolHealthRes?.error],
            ['ledgerHealth', ledgerHealthRes?.error],
            ['integrityQueue', integrityQueueRes?.error],
            ['calibration', calibrationRes?.error],
            ['mutableQuestions', mutableQuestionsRes?.error],
            ['pvpRatings', pvpRatingsRes?.error],
            ['pvpMatches7d', pvpMatches7dRes?.error],
            ['dailyScores7d', dailyScores7dRes?.error],
            ['nightlyEntrants7d', nightlyEntrants7dRes?.error],
        ]
            .filter(([, err]) => Boolean(err))
            .map(([source, err]) => ({ source, message: err?.message || String(err) }));

        const crons = evaluateCronWatchdog(cronRes?.data || [], nowMs);
        const pushOutbox = summarizePushOutboxHealth(outboxRes?.data || [], dispatchRunsRes?.data || [], nowMs);
        const empiricalOutliers = detectEmpiricalOutliers(answerRows, questionLookup, { minAnswers, limit: 25 });
        const nightlyScorecard = buildPostNightlyScorecard(scheduleRes?.data || null, poolHealthRes?.data || null);
        const preflight = evaluateNightlyPreflight({
            scorecard: nightlyScorecard,
            ledgerHealthData: ledgerHealthRes?.data || null,
            pushOutbox,
        });
        const burnRateForecast = buildCategoryBurnRateForecast(
            calibrationRes?.data?.category_depth || [],
        );
        const fairPlayQueue = summarizeFairPlayQueue(integrityQueueRes?.data || null);
        const freshnessAudit = detectStaleAndDuplicateQuestions(
            mutableQuestionsRes?.data || [],
            nowMs,
        );
        const horseAndFunnel = summarizeHorseRealismAndFunnel({
            pvpRatings: pvpRatingsRows,
            profileMap,
            pvpMatches7d: pvpMatchRows,
            dailyScores7d: dailyScores7dRes?.data || [],
            nightlyEntrants7d: nightlyEntrants7dRes?.data || [],
        });

        return res.status(200).json({
            success: true,
            generatedAt: new Date(nowMs).toISOString(),
            degraded: sourceErrors.length > 0,
            sourceErrors,
            preflight,
            crons,
            pushOutbox,
            empiricalOutliers,
            nightlyScorecard,
            burnRateForecast,
            fairPlayQueue,
            freshnessAudit,
            horseAndFunnel,
        });
    } catch (error) {
        try { reportApiError(error, req); } catch (_reportErr) { /* best effort */ }
        console.warn('[Trivia Ops Watchdog] error:', error?.message || error);
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'watchdog_unavailable' });
        }
        return undefined;
    }
}

// adminSession 'handler': this route authorises its own callers. resolveAdminAccess: platform admin, trivia operator or the machine secret.
// Listed in __tests__/admin-wrapper-requires-the-admin-role.law.test.mjs.
export default withAdminSecondFactor(handler, { adminSession: 'handler' });
