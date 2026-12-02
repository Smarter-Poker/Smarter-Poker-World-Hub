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
    const rawEvents = Array.isArray(scheduleData?.events)
        ? scheduleData.events
        : Array.isArray(scheduleData?.tournaments)
            ? scheduleData.tournaments
            : Array.isArray(scheduleData)
                ? scheduleData
                : [];

    const normalized = rawEvents
        .filter((ev) => ev && typeof ev === 'object')
        .map((ev) => ({
            id: ev.id || ev.tournament_id || null,
            localDate: ev.local_date || ev.localDate || null,
            state: String(ev.state || 'unknown').toLowerCase(),
            entryFee: Number(ev.entry_fee ?? ev.entryFee ?? 0) || 0,
            humansEntered: Number(ev.human_entrants ?? ev.humans_entered ?? ev.humansEntered ?? 0) || 0,
            horsesEntered: Number(ev.horse_entrants ?? ev.horses_entered ?? ev.horsesEntered ?? 0) || 0,
            prizePool: Number(ev.prize_pool ?? ev.prizePool ?? 0) || 0,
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

    const poolHealth = poolHealthData && typeof poolHealthData === 'object' ? {
        eligiblePool: Number(poolHealthData.eligible_pool) || 0,
        tournament256Ready: Boolean(poolHealthData.tournament_256),
        reviewQueue: Number(poolHealthData.review_queue) || 0,
        openReports: Number(poolHealthData.reports_open_valid) || 0,
        staleSessions: Number(poolHealthData.sessions_stale_open) || 0,
        repeatRate7d: Number.isFinite(Number(poolHealthData.repeat_rate_7d))
            ? Number(poolHealthData.repeat_rate_7d)
            : null,
        invalidVoids24h: Number(poolHealthData.invalid_question_voids_24h) || 0,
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
