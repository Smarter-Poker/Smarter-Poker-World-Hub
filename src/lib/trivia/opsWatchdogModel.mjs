/**
 * Pure operational health, watchdog, outlier detection, and post-nightly
 * scorecard aggregators for /admin/trivia-pool and /api/admin/trivia-ops-watchdog.
 *
 * Zero I/O here: every helper is deterministic and unit-tested.
 */

export const ACTIVE_TRIVIA_CRONS = Object.freeze([
    { name: 'generate-trivia', label: 'Daily Trivia Pool Generator', maxAgeMinutes: 26 * 60 },
    { name: 'trivia-pool-guard', label: 'Trivia Pool Guard', maxAgeMinutes: 4 * 60 },
    { name: 'trivia-economy-audit', label: 'Trivia Economy Audit', maxAgeMinutes: 26 * 60 },
    { name: 'push-dispatch', label: 'Push Outbox Dispatch', maxAgeMinutes: 20 },
]);

export const RETIRED_TRIVIA_CRONS = Object.freeze(new Set(['trivia-tournament-tick']));

export const TRIVIA_PUSH_EVENTS = Object.freeze([
    'trivia_nightly_reminder',
    'trivia_round_open',
    'trivia_nightly_invite',
]);

function safeIsoMs(value) {
    if (!value || typeof value !== 'string') return NaN;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : NaN;
}

/**
 * Evaluates active Trivia cron jobs from cron_health_log rows.
 * Explicitly ignores retired jobs (e.g. trivia-tournament-tick).
 * If cron_health_log has zero live rows, reports `no_telemetry` instead of a false alert.
 */
export function evaluateCronWatchdog(cronRows, nowMs = Date.now()) {
    const safeRows = Array.isArray(cronRows) ? cronRows : [];
    const liveRows = safeRows.filter((row) => row?.cron_name && !RETIRED_TRIVIA_CRONS.has(row.cron_name));
    const latestByName = new Map();

    for (const row of liveRows) {
        const name = String(row.cron_name);
        const existing = latestByName.get(name);
        const rowMs = safeIsoMs(row.last_run_at);
        const prevMs = existing ? safeIsoMs(existing.last_run_at) : NaN;
        if (!existing || (Number.isFinite(rowMs) && (!Number.isFinite(prevMs) || rowMs > prevMs))) {
            latestByName.set(name, row);
        }
    }

    const hasTelemetry = latestByName.size > 0;
    let healthyCount = 0;
    let alertCount = 0;

    const jobs = ACTIVE_TRIVIA_CRONS.map((spec) => {
        const row = latestByName.get(spec.name) || null;
        if (!row) {
            const status = hasTelemetry ? 'missing' : 'no_telemetry';
            if (status === 'missing') alertCount += 1;
            return {
                name: spec.name,
                label: spec.label,
                maxAgeMinutes: spec.maxAgeMinutes,
                status,
                lastRunAt: null,
                ageMinutes: null,
                lastStatus: null,
                lastDurationMs: null,
                errorSummary: null,
            };
        }

        const runMs = safeIsoMs(row.last_run_at);
        const ageMinutes = Number.isFinite(runMs)
            ? Math.max(0, Math.round((nowMs - runMs) / 60000))
            : null;
        const normalizedLastStatus = String(row.last_status || '').trim().toLowerCase();
        const isError = normalizedLastStatus === 'error' || normalizedLastStatus === 'failed';
        const isOverdue = ageMinutes === null || ageMinutes > spec.maxAgeMinutes;

        let status = 'healthy';
        if (isError) status = 'error';
        else if (isOverdue) status = 'overdue';

        if (status === 'healthy') healthyCount += 1;
        else alertCount += 1;

        const rawError = typeof row.error_message === 'string' && row.error_message.trim()
            ? row.error_message.trim().slice(0, 140)
            : null;

        return {
            name: spec.name,
            label: spec.label,
            maxAgeMinutes: spec.maxAgeMinutes,
            status,
            lastRunAt: row.last_run_at || null,
            ageMinutes,
            lastStatus: row.last_status || null,
            lastDurationMs: Number.isFinite(Number(row.last_duration_ms)) ? Number(row.last_duration_ms) : null,
            errorSummary: rawError,
        };
    });

    const overallStatus = !hasTelemetry
        ? 'no_telemetry'
        : alertCount === 0
            ? 'healthy'
            : jobs.some((j) => j.status === 'error')
                ? 'alert'
                : 'degraded';

    return {
        status: overallStatus,
        hasTelemetry,
        healthyCount,
        alertCount,
        jobs,
    };
}

/**
 * Summarizes 24-hour Trivia push outbox delivery and latest push_dispatch_runs telemetry.
 */
export function summarizePushOutboxHealth(outboxRows, dispatchRuns, nowMs = Date.now()) {
    const safeOutbox = Array.isArray(outboxRows) ? outboxRows : [];
    const safeRuns = Array.isArray(dispatchRuns) ? dispatchRuns : [];
    const staleThresholdMs = 15 * 60 * 1000;

    let sent = 0;
    let pending = 0;
    let processing = 0;
    let failed = 0;
    let skipped = 0;
    let stalePending = 0;

    const byEvent = {};
    for (const ev of TRIVIA_PUSH_EVENTS) {
        byEvent[ev] = { sent: 0, pending: 0, failed: 0, skipped: 0, total: 0 };
    }

    const recentFailures = [];

    for (const row of safeOutbox) {
        if (!row || typeof row !== 'object') continue;
        const ev = String(row.event || 'unknown');
        if (!byEvent[ev]) {
            byEvent[ev] = { sent: 0, pending: 0, failed: 0, skipped: 0, total: 0 };
        }
        const status = String(row.status || '').trim().toLowerCase();
        byEvent[ev].total += 1;

        if (status === 'sent') {
            sent += 1;
            byEvent[ev].sent += 1;
        } else if (status === 'failed') {
            failed += 1;
            byEvent[ev].failed += 1;
            if (recentFailures.length < 5) {
                recentFailures.push({
                    event: ev,
                    attempts: Number(row.attempts) || 0,
                    reason: typeof row.failure_reason === 'string' && row.failure_reason.trim()
                        ? row.failure_reason.trim().slice(0, 120)
                        : 'Delivery Failed',
                    createdAt: row.created_at || null,
                });
            }
        } else if (status === 'skipped') {
            skipped += 1;
            byEvent[ev].skipped += 1;
        } else if (status === 'processing') {
            processing += 1;
            byEvent[ev].pending += 1;
        } else {
            pending += 1;
            byEvent[ev].pending += 1;
            const createdMs = safeIsoMs(row.created_at);
            if (Number.isFinite(createdMs) && nowMs - createdMs > staleThresholdMs) {
                stalePending += 1;
            }
        }
    }

    const latestRun = safeRuns.find((r) => r && r.job === 'push-dispatch') || safeRuns[0] || null;
    const lastDispatchRun = latestRun ? {
        job: latestRun.job || 'push-dispatch',
        startedAt: latestRun.started_at || null,
        finishedAt: latestRun.finished_at || null,
        claimed: Number(latestRun.claimed) || 0,
        sent: Number(latestRun.sent) || 0,
        failed: Number(latestRun.failed) || 0,
        skipped: Number(latestRun.skipped) || 0,
    } : null;

    const status = failed > 0 || stalePending > 0
        ? 'alert'
        : pending > 0 || processing > 0
            ? 'degraded'
            : 'healthy';

    return {
        status,
        total24h: safeOutbox.length,
        sent,
        pending: pending + processing,
        failed,
        skipped,
        stalePending,
        byEvent,
        recentFailures,
        lastDispatchRun,
    };
}

/**
 * Flags live questions with extreme empirical human accuracy rates so operators
 * can audit potentially broken/ambiguous (< 15%) or giveaway (> 96%) items.
 */
export function detectEmpiricalOutliers(
    answerStatRows,
    questionLookup = new Map(),
    { minAnswers = 30, tooHardMaxRate = 0.15, tooEasyMinRate = 0.96, limit = 25 } = {},
) {
    const safeRows = Array.isArray(answerStatRows) ? answerStatRows : [];
    const safeMin = Number.isFinite(Number(minAnswers)) && Number(minAnswers) >= 1
        ? Math.trunc(Number(minAnswers))
        : 30;
    const safeLimit = Number.isFinite(Number(limit)) && Number(limit) >= 1
        ? Math.min(100, Math.trunc(Number(limit)))
        : 25;

    let totalEvaluated = 0;
    let tooHardCount = 0;
    let tooEasyCount = 0;
    const flagged = [];

    for (const row of safeRows) {
        if (!row || !row.question_id) continue;
        const answers = Number(row.human_answers) || 0;
        const correct = Math.max(0, Math.min(answers, Number(row.human_correct) || 0));
        if (answers < safeMin) continue;
        totalEvaluated += 1;

        const rate = answers > 0 ? correct / answers : 0;
        let kind = null;
        let severity = 0;
        if (rate < tooHardMaxRate) {
            kind = 'too_hard';
            tooHardCount += 1;
            severity = tooHardMaxRate - rate;
        } else if (rate > tooEasyMinRate) {
            kind = 'too_easy';
            tooEasyCount += 1;
            severity = rate - tooEasyMinRate;
        }
        if (!kind) continue;

        const meta = questionLookup instanceof Map
            ? questionLookup.get(row.question_id)
            : (questionLookup && questionLookup[row.question_id]) || null;

        flagged.push({
            questionId: row.question_id,
            kind,
            humanAnswers: answers,
            humanCorrect: correct,
            accuracyPct: Math.round(rate * 1000) / 10,
            category: meta?.category || null,
            difficulty: meta?.difficulty || null,
            questionPreview: typeof meta?.question === 'string' ? meta.question.slice(0, 140) : null,
            updatedAt: row.updated_at || null,
            _severity: severity,
        });
    }

    flagged.sort((a, b) => {
        if (b._severity !== a._severity) return b._severity - a._severity;
        if (b.humanAnswers !== a.humanAnswers) return b.humanAnswers - a.humanAnswers;
        return String(a.questionId).localeCompare(String(b.questionId));
    });

    return {
        minAnswers: safeMin,
        totalEvaluated,
        outlierCount: flagged.length,
        tooHardCount,
        tooEasyCount,
        outliers: flagged.slice(0, safeLimit).map(({ _severity, ...item }) => item),
    };
}

/**
 * Builds the Post-Nightly Operational Scorecard from schedule RPC output + pool health RPC.
 */
export function buildPostNightlyScorecard(scheduleData, poolHealthData = null) {
    const rawEvents = Array.isArray(scheduleData?.instances)
        ? scheduleData.instances
        : Array.isArray(scheduleData?.events)
            ? scheduleData.events
            : Array.isArray(scheduleData?.tournaments)
                ? scheduleData.tournaments
                : Array.isArray(scheduleData)
                    ? scheduleData
                    : [];

    const normalized = rawEvents
        .filter((ev) => ev && typeof ev === 'object')
        .map((ev) => ({
            id: ev.id || ev.tournament_id || ev.tournamentId || null,
            localDate: ev.local_date || ev.localDate || null,
            state: String(ev.state || 'unknown').toLowerCase(),
            entryFee: Number(ev.entry_fee ?? ev.entryFee ?? 0) || 0,
            humansEntered: Number(ev.human_entrants ?? ev.humans_entered ?? ev.humansEntered ?? 0) || 0,
            horsesEntered: Number(ev.horse_entrants ?? ev.horses_entered ?? ev.horsesEntered ?? 0) || 0,
            prizePool: Number(ev.prize_pool ?? ev.prizePool ?? ev.estimatedPrizePool ?? ev.estimated_prize_pool ?? 0) || 0,
            prizePoolBasis: ev.prize_pool_basis || ev.prizePoolBasis || null,
            startsAt: ev.starts_at || ev.startsAt || null,
            settledAt: ev.settled_at || ev.settledAt || null,
        }));

    const settledEvents = normalized
        .filter((ev) => ev.state === 'settled')
        .sort((a, b) => String(b.localDate || '').localeCompare(String(a.localDate || '')));
    const upcomingEvents = normalized
        .filter((ev) => ev.state !== 'settled' && ev.state !== 'cancelled')
        .sort((a, b) => String(a.localDate || '').localeCompare(String(b.localDate || '')));

    const latestSettled = settledEvents[0] || null;
    const nextScheduled = upcomingEvents[0] || null;

    const ph = poolHealthData && typeof poolHealthData === 'object'
        ? (poolHealthData.metrics && typeof poolHealthData.metrics === 'object' ? poolHealthData.metrics : poolHealthData)
        : null;
    const rawT256 = ph?.tournament_256;
    const tournament256Ready = typeof rawT256 === 'object' && rawT256 !== null
        ? rawT256.supports === true
        : Boolean(rawT256);
    const rawRepeatRate = ph?.repeat_rate_7d;
    const poolHealth = ph ? {
        eligiblePool: Number(ph.eligible_pool) || 0,
        tournament256Ready,
        reviewQueue: Number(ph.review_queue) || 0,
        openReports: Number(ph.reports_open_valid) || 0,
        staleSessions: Number(ph.sessions_stale_open) || 0,
        repeatRate7d: rawRepeatRate !== null && rawRepeatRate !== undefined && rawRepeatRate !== '' && Number.isFinite(Number(rawRepeatRate))
            ? Number(rawRepeatRate)
            : null,
        invalidVoids24h: Number(ph.invalid_question_voids_24h) || 0,
    } : null;

    const alerts = [];
    if (poolHealth && !poolHealth.tournament256Ready) {
        alerts.push('Eligible Pool Below 256-Player Nightly Readiness Threshold.');
    }
    if (poolHealth && poolHealth.invalidVoids24h > 0) {
        alerts.push(`${poolHealth.invalidVoids24h} Invalid Question Voids Recorded In Last 24 Hours.`);
    }
    if (poolHealth && poolHealth.staleSessions > 0) {
        alerts.push(`${poolHealth.staleSessions} Stale Open Sessions Require Cleanup.`);
    }
    if (nextScheduled && nextScheduled.entryFee !== 100) {
        alerts.push(`Next Scheduled Nightly Entry Fee Is ${nextScheduled.entryFee} Diamonds (Expected 100).`);
    }

    return {
        latestSettled,
        nextScheduled,
        recentEvents: normalized.slice(0, 7),
        poolHealth,
        alerts,
    };
}


const TREASURY_PREFLIGHT_MIN = 60000;
const STALE_FACT_AGE_DAYS = 365;
const MUTABLE_FACT_RE = /\b(all[- ]time money|most wsop bracelets|current(?:ly)? (?:leads|holds|world|champion)|reigning|record holder|as of 20\d{2}|newest|latest wsop)\b/i;

/**
 * Evaluates the 7:45 PM CT Nightly Pre-Flight Readiness checklist (4 hard gates):
 * 1. Next scheduled Nightly is priced at 100 Diamonds.
 * 2. Eligible question pool satisfies the 256-player bracket threshold.
 * 3. Mint Trivia treasury balance >= 60,000 Diamonds and ledger reports healthy.
 * 4. Push outbox has zero stale pending alerts and dispatch ran recently.
 */
export function evaluateNightlyPreflight({ scorecard, ledgerHealthData, pushOutbox }) {
    const nextFee = scorecard?.nextScheduled?.entryFee ?? null;
    const priceOk = nextFee === 100;

    const poolReady = scorecard?.poolHealth?.tournament256Ready === true;
    const eligiblePool = scorecard?.poolHealth?.eligiblePool ?? null;

    const metrics = ledgerHealthData?.metrics || ledgerHealthData || {};
    const rawBalance = metrics?.treasury_balance ?? metrics?.treasuryBalance;
    const treasuryBalance = rawBalance !== null && rawBalance !== undefined && rawBalance !== '' && Number.isFinite(Number(rawBalance))
        ? Number(rawBalance)
        : null;
    const rawFloor = metrics?.treasury_floor ?? metrics?.treasuryFloor;
    const treasuryFloor = rawFloor !== null && rawFloor !== undefined && rawFloor !== '' && Number.isFinite(Number(rawFloor))
        ? Number(rawFloor)
        : 25000;
    const ledgerHealthy = ledgerHealthData?.healthy !== false;
    const treasuryOk = treasuryBalance !== null && treasuryBalance >= TREASURY_PREFLIGHT_MIN && ledgerHealthy;

    const stalePending = Number(pushOutbox?.stalePending) || 0;
    const hasDispatchRun = Boolean(pushOutbox?.lastDispatchRun?.finishedAt || pushOutbox?.lastDispatchRun?.startedAt);
    const pushOk = stalePending === 0 && (hasDispatchRun || (Number(pushOutbox?.failed) || 0) === 0);

    const checks = [
        {
            id: 'nightly_price_100',
            label: 'Nightly Entry Priced At 100 Diamonds',
            passed: priceOk,
            detail: nextFee !== null ? `Next Event Fee: ${nextFee} Diamonds` : 'No Upcoming Nightly Found',
        },
        {
            id: 'pool_256_ready',
            label: '256-Player Eligible Question Pool',
            passed: poolReady,
            detail: eligiblePool !== null ? `${eligiblePool.toLocaleString()} Eligible Questions` : 'Pool Health Unavailable',
        },
        {
            id: 'treasury_healthy',
            label: 'Mint Trivia Treasury >= 60,000 Diamonds',
            passed: treasuryOk,
            detail: treasuryBalance !== null
                ? `Balance ${treasuryBalance.toLocaleString()} Diamonds (1v1 Floor ${treasuryFloor.toLocaleString()})`
                : 'Treasury Balance Unavailable',
        },
        {
            id: 'push_dispatch_live',
            label: 'Push Outbox Dispatch Healthy',
            passed: pushOk,
            detail: stalePending > 0
                ? `${stalePending} Stale Pending Push Alerts`
                : hasDispatchRun
                    ? `Last Dispatch Sent ${pushOutbox.lastDispatchRun.sent || 0}`
                    : 'Zero Failed Or Stale Trivia Pushes',
        },
    ];

    const passCount = checks.filter((c) => c.passed).length;
    return {
        ready: passCount === checks.length,
        passCount,
        totalChecks: checks.length,
        treasuryBalance,
        treasuryFloor,
        checks,
    };
}

/**
 * Forecasts per-category "Days Until Exhaustion" against the 90-day supply target.
 */
export function buildCategoryBurnRateForecast(
    categoryDepthRows,
    { dailyBurnRate = 20, targetDays = 90 } = {},
) {
    const safeRows = Array.isArray(categoryDepthRows) ? categoryDepthRows : [];
    const burn = Math.max(1, Number(dailyBurnRate) || 20);
    const targetCount = burn * Math.max(1, Number(targetDays) || 90);

    const categories = safeRows
        .filter((row) => row && row.category)
        .map((row) => {
            const eligibleCount = Math.max(0, Number(row.eligible_count ?? row.usable ?? row.total_questions ?? 0) || 0);
            const daysUntilExhaustion = Math.floor(eligibleCount / burn);
            const shortfall = Math.max(0, targetCount - eligibleCount);
            const status = daysUntilExhaustion < 60
                ? 'critical'
                : daysUntilExhaustion < targetDays
                    ? 'warning'
                    : 'healthy';
            return {
                category: String(row.category),
                eligibleCount,
                daysUntilExhaustion,
                targetCount,
                shortfall,
                status,
            };
        })
        .sort((a, b) => a.daysUntilExhaustion - b.daysUntilExhaustion || a.category.localeCompare(b.category));

    return {
        dailyBurnRate: burn,
        targetDays,
        targetCount,
        criticalCount: categories.filter((c) => c.status === 'critical').length,
        warningCount: categories.filter((c) => c.status === 'warning').length,
        categories,
    };
}

/**
 * Normalizes trivia_integrity_review_queue_v1 output into a review-only
 * Fair Play summary (human-reviewed only, never auto-banning).
 */
export function summarizeFairPlayQueue(integrityQueueData) {
    const summary = integrityQueueData?.summary || {};
    const sessions = Array.isArray(integrityQueueData?.flagged_sessions)
        ? integrityQueueData.flagged_sessions
        : [];
    const users = Array.isArray(integrityQueueData?.user_aggregates)
        ? integrityQueueData.user_aggregates
        : [];

    return {
        totalSignals: Number(summary.total_signals) || 0,
        flaggedSignals: Number(summary.flagged_signals) || 0,
        highRiskSignals: Number(summary.high_risk_signals) || 0,
        flaggedSessions: sessions.slice(0, 10).map((row) => ({
            sessionId: row.session_id || row.id || null,
            displayName: row.display_name || 'Player',
            mode: row.mode || 'unknown',
            riskScore: Number(row.risk_score) || 0,
            riskFlags: Array.isArray(row.risk_flags) ? row.risk_flags : [],
            accuracyPct: Number.isFinite(Number(row.accuracy_pct)) ? Number(row.accuracy_pct) : null,
            avgAnswerMs: Number.isFinite(Number(row.avg_answer_ms)) ? Math.round(Number(row.avg_answer_ms)) : null,
            tabBlurCount: Number(row.tab_blur_count) || 0,
            createdAt: row.created_at || null,
        })),
        repeatAccounts: users.slice(0, 8).map((row) => ({
            displayName: row.display_name || 'Player',
            flaggedSessions: Number(row.flagged_sessions) || 0,
            highRiskSessions: Number(row.high_risk_sessions) || 0,
            maxRiskScore: Number(row.max_risk_score) || 0,
        })),
    };
}

function normalizePromptTokens(text) {
    return String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((word) => word.length > 2);
}

/**
 * Audits sampled live questions for:
 * 1. Annual staleness (time-sensitive mutable poker facts > 365 days old)
 * 2. Near-duplicate wording collisions (normalized prompt match or Jaccard >= 0.85)
 */
export function detectStaleAndDuplicateQuestions(questionRows, nowMs = Date.now()) {
    const safeRows = Array.isArray(questionRows) ? questionRows : [];
    const staleThresholdMs = STALE_FACT_AGE_DAYS * 24 * 60 * 60 * 1000;
    const staleItems = [];
    const prepared = [];

    for (const row of safeRows) {
        if (!row?.id || typeof row.question !== 'string') continue;
        const createdMs = safeIsoMs(row.created_at);
        const ageDays = Number.isFinite(createdMs) ? Math.max(0, Math.floor((nowMs - createdMs) / 86400000)) : 0;
        if (Number.isFinite(createdMs) && nowMs - createdMs > staleThresholdMs && MUTABLE_FACT_RE.test(row.question)) {
            staleItems.push({
                questionId: row.id,
                category: row.category || null,
                ageDays,
                questionPreview: row.question.slice(0, 140),
            });
        }
        const tokens = normalizePromptTokens(row.question);
        if (tokens.length >= 4) {
            prepared.push({
                id: row.id,
                category: row.category || null,
                preview: row.question.slice(0, 120),
                normalized: tokens.join(' '),
                tokenSet: new Set(tokens),
            });
        }
    }

    const nearDuplicates = [];
    const seenPairs = new Set();
    const scanCap = Math.min(prepared.length, 250);
    for (let i = 0; i < scanCap && nearDuplicates.length < 15; i += 1) {
        const a = prepared[i];
        for (let j = i + 1; j < scanCap && nearDuplicates.length < 15; j += 1) {
            const b = prepared[j];
            if (Math.abs(a.tokenSet.size - b.tokenSet.size) > 4) continue;
            let intersection = 0;
            for (const tok of a.tokenSet) {
                if (b.tokenSet.has(tok)) intersection += 1;
            }
            const union = a.tokenSet.size + b.tokenSet.size - intersection;
            const similarity = union > 0 ? intersection / union : 0;
            if (similarity >= 0.85) {
                const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
                if (seenPairs.has(key)) continue;
                seenPairs.add(key);
                nearDuplicates.push({
                    questionIdA: a.id,
                    questionIdB: b.id,
                    similarityPct: Math.round(similarity * 100),
                    previewA: a.preview,
                    previewB: b.preview,
                });
            }
        }
    }

    return {
        scannedCount: safeRows.length,
        staleCount: staleItems.length,
        nearDuplicateCount: nearDuplicates.length,
        staleItems: staleItems.slice(0, 15),
        nearDuplicates,
    };
}

/**
 * Computes Smarter Horse Realism metrics (human vs horse average PvP Elo and
 * 7-day human win rate vs Smarter Horses) alongside the 7-day Trivia funnel
 * (Daily -> PvP / Nightly human overlap). Pure and deterministic.
 */
export function summarizeHorseRealismAndFunnel({
    pvpRatings = [],
    profileMap = new Map(),
    pvpMatches7d = [],
    dailyScores7d = [],
    nightlyEntrants7d = [],
} = {}) {
    const isHorseUser = (uid) => {
        if (!uid) return false;
        const prof = profileMap instanceof Map
            ? profileMap.get(uid)
            : (profileMap && profileMap[uid]) || null;
        return prof?.is_horse === true;
    };

    let humanEloSum = 0;
    let humanRatedCount = 0;
    let horseEloSum = 0;
    let horseRatedCount = 0;

    for (const row of Array.isArray(pvpRatings) ? pvpRatings : []) {
        if (!row?.user_id || !Number.isFinite(Number(row.elo))) continue;
        const elo = Number(row.elo);
        if (isHorseUser(row.user_id)) {
            horseEloSum += elo;
            horseRatedCount += 1;
        } else {
            humanEloSum += elo;
            humanRatedCount += 1;
        }
    }

    const humanAvgElo = humanRatedCount > 0 ? Math.round(humanEloSum / humanRatedCount) : null;
    const horseAvgElo = horseRatedCount > 0 ? Math.round(horseEloSum / horseRatedCount) : null;
    const eloGap = humanAvgElo !== null && horseAvgElo !== null ? humanAvgElo - horseAvgElo : null;

    let humanVsHorseSettled7d = 0;
    let humanWinsVsHorse7d = 0;
    let humanVsHumanSettled7d = 0;
    const pvpHumanUsers = new Set();

    for (const m of Array.isArray(pvpMatches7d) ? pvpMatches7d : []) {
        if (!m || typeof m !== 'object') continue;
        const p1 = m.player1_id || null;
        const p2 = m.player2_id || null;
        const p1Horse = isHorseUser(p1);
        const p2Horse = isHorseUser(p2);
        if (p1 && !p1Horse) pvpHumanUsers.add(p1);
        if (p2 && !p2Horse) pvpHumanUsers.add(p2);

        const status = String(m.status || '').toLowerCase();
        const isSettled = status === 'complete' || status === 'completed' || status === 'settled' || Boolean(m.winner_id);
        if (!isSettled || !p1 || !p2) continue;

        if (p1Horse !== p2Horse) {
            humanVsHorseSettled7d += 1;
            const humanId = p1Horse ? p2 : p1;
            if (m.winner_id && m.winner_id === humanId) {
                humanWinsVsHorse7d += 1;
            }
        } else if (!p1Horse && !p2Horse) {
            humanVsHumanSettled7d += 1;
        }
    }

    const humanWinRateVsHorsesPct = humanVsHorseSettled7d > 0
        ? Math.round((humanWinsVsHorse7d / humanVsHorseSettled7d) * 1000) / 10
        : null;

    const realismStatus = humanWinRateVsHorsesPct === null
        ? 'no_sample'
        : (humanWinRateVsHorsesPct >= 35 && humanWinRateVsHorsesPct <= 70 ? 'healthy' : 'review');

    const dailyUsers = new Set();
    for (const row of Array.isArray(dailyScores7d) ? dailyScores7d : []) {
        if (row?.user_id && !isHorseUser(row.user_id)) {
            dailyUsers.add(row.user_id);
        }
    }

    const nightlyHumanUsers = new Set();
    let nightlyHorseEntries7d = 0;
    for (const row of Array.isArray(nightlyEntrants7d) ? nightlyEntrants7d : []) {
        if (!row || row.entry_state === 'refunded') continue;
        if (row.participant_kind === 'human' && row.participant_id) {
            nightlyHumanUsers.add(row.participant_id);
        } else if (row.participant_kind === 'horse') {
            nightlyHorseEntries7d += 1;
        }
    }

    let dailyToNightlyOverlap = 0;
    let dailyToPvpOverlap = 0;
    for (const uid of dailyUsers) {
        if (nightlyHumanUsers.has(uid)) dailyToNightlyOverlap += 1;
        if (pvpHumanUsers.has(uid)) dailyToPvpOverlap += 1;
    }

    const dailyCount = dailyUsers.size;
    return {
        horseRealism: {
            status: realismStatus,
            humanRatedCount,
            horseRatedCount,
            humanAvgElo,
            horseAvgElo,
            eloGap,
            humanVsHorseSettled7d,
            humanWinsVsHorse7d,
            humanVsHumanSettled7d,
            humanWinRateVsHorsesPct,
        },
        funnel7d: {
            dailyHumanPlayers: dailyCount,
            pvpHumanPlayers: pvpHumanUsers.size,
            nightlyHumanPlayers: nightlyHumanUsers.size,
            nightlyHorseEntries: nightlyHorseEntries7d,
            dailyToPvpOverlap,
            dailyToPvpPct: dailyCount > 0 ? Math.round((dailyToPvpOverlap / dailyCount) * 1000) / 10 : null,
            dailyToNightlyOverlap,
            dailyToNightlyPct: dailyCount > 0 ? Math.round((dailyToNightlyOverlap / dailyCount) * 1000) / 10 : null,
        },
    };
}
