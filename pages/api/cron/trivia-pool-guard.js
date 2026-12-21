/**
 * TRIVIA POOL DEPTH WATCHDOG
 * ═══════════════════════════════════════════════════════════════════════════
 * Read-only. Spends no Grok tokens. Answers exactly one question:
 *
 *   "Is the question pool still deep enough that no player repeats a question
 *    within 60 days — and if not, by how many questions are we short, where?"
 *
 * The 60-day promise has been aspirational: nothing computed the requirement,
 * nothing compared it to reality, and nothing complained when the pool fell
 * below it. This route makes the shortfall a number that shows up in logs
 * every day, and returns HTTP 200 with `healthy:false` (not an error status, so
 * Vercel does not retry a job that has nothing to retry).
 *
 * MONEY IS DIFFERENT (2026-12-17). After the stale-session sweep, the Trivia
 * money watch (src/lib/trivia/moneyWatch.mjs) checks for escrow held more than
 * 15 minutes past due, a failed sweep (pvp_failed > 0) and unrated decided PvP
 * matches. Any of those raises a self-clearing Production Alert and answers
 * HTTP 503, so cron_health_log and the Trivia ops watchdog show the run as
 * failing too. This job is a Vercel cron, not an Open Claw job, so the
 * dispatcher's CRITICAL_JOBS paging does not see it; the inbox alert is the
 * page.
 *
 * DEPTH MATH
 *   required(category) = questionsServedPerDay(mode backed by that category)
 *                        x NO_REPEAT_WINDOW_DAYS
 *   Dedicated modes serve 20/day, while Daily, Arcade and Mixed add shared
 *   demand. The category map below therefore budgets 25/day for the four
 *   dedicated categories and explicit shares for multi-category modes.
 *   Survival draws 200/run from the WHOLE pool => 200 x 60 = 12,000 usable.
 *   Headroom multiplier covers audit attrition (rows demoted below qs 6).
 *   "usable" is the SERVABLE pool (trivia_eligible_question_pool_v1, the view
 *   the v3 engine selects from), not raw trivia_questions rows.
 *
 * DAILY ROSTER
 *   The v3 Daily is a roster snapshot trivia_start_solo_session_v3 builds on
 *   the first start of each Chicago day (trivia_build_roster_v1 scope 'daily',
 *   profile solo.daily/roster@1). Nothing reads trivia_questions.daily_date.
 *   The check is therefore: today's snapshot exists with its full count, or the
 *   servable pool for the daily mode can still build it.
 *
 * GET /api/cron/trivia-pool-guard        (admin/cron secret required)
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireAdminSecret } from '../../../src/lib/trivia/adminAuth';
import { getTodayCST } from '../../../src/lib/trivia/getTodayCST';
import {
    getPoolDepthReport,
    NO_REPEAT_WINDOW_DAYS,
    DEFAULT_QUALITY_FLOOR,
    SERVABLE_POOL_SOURCE,
} from '../../../src/lib/triviaQuestionLoader';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { withCronHealth } from '../../../src/lib/cronHealth';
import { recordOperationalAlerts } from '../../../src/lib/operationalAlerts.mjs';
import { phase3HealthFailureEvent } from '../../../src/lib/trivia/phase3Engine.mjs';
import { settleOverdueSoloRuns } from '../../../src/lib/trivia/soloRunSettlement';
import { runMoneyWatch } from '../../../src/lib/trivia/moneyWatch.mjs';
import { announceHorseAcceptances } from '../../../src/lib/trivia/friendChallengeAcceptance.mjs';
import { notifyTriviaChallengeAccepted } from '../../../src/lib/trivia/challengeNotifications.mjs';
import { emitTriviaRealtimeBroadcasts } from '../../../src/lib/trivia/realtimeBroadcast.mjs';

/** Operational inbox source for Trivia question/session domain alerts (Phase 3). */
export const TRIVIA_QUESTIONS_ALERT_SOURCE = 'worldhub.trivia-questions';

/**
 * Phase 3 domain pass: settle every solo run whose deadline passed with recorded
 * answers (ledger row 182: settled on those answers exactly as if the player had
 * submitted at the deadline, through the same formula module as the submit
 * route), then reconcile stale open sessions, measure the eligible pool and
 * session integrity (trivia_question_health_v1 keeps one alert episode per condition)
 * and deliver firing/recovered episodes to the Production Alerts inbox. Never throws:
 * the depth report above must still be returned.
 */
export async function runPhase3Health(supabase, record = recordOperationalAlerts, settleOverdue = settleOverdueSoloRuns) {
    const out = { soloDeadlineSettlement: null, sweep: null, healthy: null, conditions: [], metrics: null, delivered: 0, error: null, alert_error: null };
    try {
        // Settlement runs BEFORE the sweep. The sweep also holds back any solo run
        // with recorded answers for seven days, so a failed settlement here is
        // retried next hour (and counted as sessions_stale_open) instead of
        // being expired unpaid. settleOverdueSoloRuns never throws.
        out.soloDeadlineSettlement = await settleOverdue(supabase);
        const { data: sweep, error: sweepErr } = await supabase.rpc('trivia_expire_stale_sessions_v1', { p_limit: 500 });
        out.sweep = sweepErr ? { error: sweepErr.message } : sweep;
        // The sweep may have performed a challenged horse's acceptance; announce
        // each one once, exactly as a person's acceptance is announced (ledger 188).
        out.horse_acceptances_announced = await announceHorseAcceptances(supabase, {}, {
            emit: emitTriviaRealtimeBroadcasts,
            notifyAccepted: notifyTriviaChallengeAccepted,
            report: (error) => reportApiError(error, { route: 'trivia-pool-guard', operation: 'announce_horse_acceptances' }),
        });
        const { data: health, error: healthErr } = await supabase.rpc('trivia_question_health_v1', { p_record: true });
        if (healthErr || !health || health.success !== true) {
            const reason = String(healthErr?.message || 'health_failed').slice(0, 200);
            // A health run that cannot finish is an alert in its own right: without it the
            // question and session checks go quiet exactly when the database struggles.
            try {
                await record([phase3HealthFailureEvent({ source: TRIVIA_QUESTIONS_ALERT_SOURCE, error: reason })]);
                out.delivered += 1;
            } catch (alertErr) {
                // Kept in the pool guard's response (phase3.alert_error) as well as the log.
                out.alert_error = String(alertErr?.message || alertErr).slice(0, 200);
                console.warn('[TriviaPoolGuard] could not deliver the health failure alert:', out.alert_error);
            }
            throw new Error(reason);
        }
        out.healthy = health.healthy === true;
        out.conditions = (health.conditions || []).map(c => c.alertname);
        out.metrics = health.metrics;
        const events = Array.isArray(health.events) ? health.events : [];
        if (events.length > 0) {
            await record(events.map(e => ({
                source: TRIVIA_QUESTIONS_ALERT_SOURCE,
                event_key: e.event_key,
                alertname: e.alertname,
                status: e.status,
                severity: e.severity,
                payload: {
                    summary: e.summary,
                    firing_since: e.firing_since,
                    ...(e.resolves ? { resolves: e.resolves } : {}),
                    health_run_id: health.run_id,
                    metrics: {
                        eligible_pool: health.metrics?.eligible_pool,
                        tournament_256: health.metrics?.tournament_256?.supports,
                        review_queue: health.metrics?.review_queue,
                        reports_open_valid: health.metrics?.reports_open_valid,
                        sessions_stale_open: health.metrics?.sessions_stale_open,
                        submitted_without_stats: health.metrics?.submitted_without_stats,
                        repeat_rate_7d: health.metrics?.repeat_rate_7d,
                        invalid_question_voids_24h: health.metrics?.invalid_question_voids_24h,
                    },
                },
            })));
            out.delivered = events.length;
            const resolved = events.filter(e => e.status === 'resolved').map(e => e.event_key);
            if (resolved.length > 0) await supabase.rpc('trivia_ops_alert_ack_v1', { p_event_keys: resolved });
        }
    } catch (e) {
        out.error = String(e?.message || e).slice(0, 200);
        console.warn('[TriviaPoolGuard] phase 3 health failed:', out.error);
    }
    // A run that could not be settled at its deadline makes the pass unhealthy:
    // it stays open (the sweep holds it) and is retried next hour.
    const settle = out.soloDeadlineSettlement;
    if (settle && (settle.error || Number(settle.failed) > 0)) {
        out.healthy = false;
        out.conditions = [...out.conditions, 'trivia_solo_deadline_settlement_failed'];
    }
    return out;
}

/**
 * Nightly no-show safety net (2026-12-06). Reviews settled public Nightlies:
 * a no-show whose page asked to open or view the round inside its window was
 * caused by the platform, so trivia_nightly_noshow_review_v1 returns the entry
 * through the ledger's idempotent repair path and hands back one alert event
 * per case, delivered here to the Production Alerts inbox the same night. An
 * absent player's paid entry is returned once per 30 days. Never throws.
 */
export async function runNightlyNoShowReview(supabase, record = recordOperationalAlerts) {
    const out = { reviewed: 0, refunded: 0, pending: 0, delivered: 0, error: null };
    try {
        const { data, error } = await supabase.rpc('trivia_nightly_noshow_review_v1', { p_days: 3 });
        if (error || !data || data.success !== true) {
            throw new Error(String(error?.message || 'noshow_review_failed').slice(0, 200));
        }
        out.reviewed = Number(data.reviewed) || 0;
        out.refunded = Number(data.refunded) || 0;
    } catch (e) {
        out.error = String(e?.message || e).slice(0, 200);
        console.warn('[TriviaPoolGuard] nightly no-show review failed:', out.error);
    }
    // Alerts are delivered from the durable pending list, never from the
    // review's one-time return: an outcome stays pending until a good receipt
    // stamps it, so an alerts outage delays an alert instead of losing it
    // (2026-12-06 audit). Runs even when the review itself failed.
    try {
        const { data, error } = await supabase.rpc('trivia_nightly_noshow_pending_alerts_v1');
        if (error || !data || data.success !== true) {
            throw new Error(String(error?.message || 'noshow_pending_alerts_failed').slice(0, 200));
        }
        const events = Array.isArray(data.events) ? data.events : [];
        out.pending = events.length;
        if (events.length > 0) {
            await record(events.map(e => ({
                source: TRIVIA_QUESTIONS_ALERT_SOURCE,
                event_key: e.event_key,
                alertname: e.alertname,
                status: e.status,
                severity: e.severity,
                payload: { summary: e.summary, tournament_id: e.tournament_id, participant_id: e.participant_id },
            })));
            const stamped = await supabase.rpc('trivia_nightly_noshow_alerts_delivered_v1', {
                p_event_keys: events.map(e => e.event_key),
            });
            if (stamped.error) throw new Error(String(stamped.error.message || 'noshow_alert_stamp_failed').slice(0, 200));
            out.delivered = events.length;
        }
    } catch (e) {
        const message = String(e?.message || e).slice(0, 200);
        out.error = out.error ? `${out.error}; ${message}` : message;
        console.warn('[TriviaPoolGuard] nightly no-show alert delivery failed (stays pending):', message);
    }
    return out;
}

/**
 * Daily Trivia earns a Nightly seat (2026-12-06): a Daily score of 8 or more
 * out of 10 issues one free Nightly Seat Ticket (valid 7 days, one unused per
 * account). Issued for today and yesterday (Central) every hour; the database
 * function is idempotent. Never throws.
 */
export async function runDailySeatTicketIssue(supabase, nowMs = Date.now()) {
    const out = { issued: 0, days: [], error: null };
    try {
        const today = new Date(nowMs).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
        const yesterday = new Date(Date.parse(`${today}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
        for (const day of [yesterday, today]) {
            const { data, error } = await supabase.rpc('trivia_nightly_seat_ticket_issue_v1', { p_day: day });
            if (error || !data || data.success !== true) {
                throw new Error(String(error?.message || 'seat_ticket_issue_failed').slice(0, 200));
            }
            out.issued += Number(data.issued) || 0;
            out.days.push(day);
        }
    } catch (e) {
        out.error = String(e?.message || e).slice(0, 200);
        console.warn('[TriviaPoolGuard] daily seat ticket issue failed:', out.error);
    }
    return out;
}

export const config = { maxDuration: 60 };

/** category -> questions that category must supply per player per day. */
export const CATEGORY_DAILY_DEMAND = {
    // Dedicated single-category modes (20 questions/day each)
    // + daily (1), arcade (2), mixed (2)
    rule_knowledge: 25,          // rules
    mtt_situations: 25,          // mtt
    cash_game_situations: 25,    // cash
    icm_chip_ev: 25,             // icm
    // Multi-category modes split 20/day across their categories.
    // + daily (1), arcade (2), mixed (2)
    poker_history: 12,           // history (3 categories)
    famous_hands: 12,            // history
    player_profiles: 12,         // history
    tournament_facts: 15,        // pro (2 categories)
    gto_theory: 15,              // pro + gto
    gto_scenarios: 15,           // gto
};

const CATEGORY_NAMES = {
    poker_history: 'Poker History',
    famous_hands: 'Famous Hands',
    player_profiles: 'Player Profiles',
    tournament_facts: 'Tournament Facts',
    rule_knowledge: 'Rules & Etiquette',
    gto_theory: 'GTO Theory',
    mtt_situations: 'MTT Situations',
    cash_game_situations: 'Cash Game Situations',
    icm_chip_ev: 'ICM & Chip EV',
    gto_scenarios: 'GTO Scenarios',
};

/** Survival burns 10 levels x 20 questions from the shared pool. */
const SURVIVAL_QUESTIONS_PER_RUN = 200;

/** Audit attrition headroom — the audit demotes a slice of every category. */
const DEPTH_HEADROOM = 1.25;

/** The v3 Daily roster profile (trivia_start_solo_session_v3: 'solo.' || mode || '/roster@1'). */
export const DAILY_ROSTER_PROFILE_ID = 'solo.daily/roster@1';

/**
 * Can today's v3 Daily be served? Reads today's roster snapshot; if the first
 * player has not started it yet, checks that the servable pool for the daily
 * mode holds at least one full roster (the Daily snapshot has no player
 * history, so the 60-day exclusion does not shrink it).
 */
export async function checkV3DailyRoster(supabase, today) {
    const out = { profileId: DAILY_ROSTER_PROFILE_ID, questionCount: null, snapshotToday: false,
        snapshotQuestionCount: null, servableForDaily: null, servable: false, error: null };
    try {
        const [{ data: profile, error: profileErr }, { data: snap, error: snapErr }, { count, error: countErr }] = await Promise.all([
            supabase.from('trivia_roster_profiles').select('question_count')
                .eq('profile_id', DAILY_ROSTER_PROFILE_ID).maybeSingle(),
            supabase.from('trivia_roster_snapshots').select('question_count')
                .eq('scope_kind', 'daily').eq('scope_id', today).eq('profile_id', DAILY_ROSTER_PROFILE_ID)
                .order('created_at', { ascending: false }).limit(1).maybeSingle(),
            supabase.from(SERVABLE_POOL_SOURCE).select('question_id', { count: 'exact', head: true })
                .contains('modes', ['daily']),
        ]);
        const err = profileErr || snapErr || countErr;
        if (err) throw new Error(err.message || 'daily roster check failed');
        if (!profile) throw new Error(`roster profile ${DAILY_ROSTER_PROFILE_ID} missing`);
        out.questionCount = Number(profile.question_count) || 0;
        out.snapshotToday = Boolean(snap);
        out.snapshotQuestionCount = snap ? Number(snap.question_count) || 0 : null;
        out.servableForDaily = count || 0;
        out.servable = out.questionCount > 0 && (out.snapshotToday
            ? out.snapshotQuestionCount >= out.questionCount
            : out.servableForDaily >= out.questionCount);
    } catch (e) {
        out.error = String(e?.message || e).slice(0, 200);
    }
    return out;
}

function getSupabase() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
        throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
    }
    return createClient(url, key);
}

async function handler(req, res) {
    try {
        if (typeof res?.setHeader === 'function') res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        if (!requireAdminSecret(req, res, { label: 'trivia-pool-guard' })) return;

        const supabase = getSupabase();
        const today = getTodayCST();
        const ids = Object.keys(CATEGORY_DAILY_DEMAND);

        // Player money and owner alerts run first and never throw, so a failure
        // in the pool-depth checks below can never skip a refund, a seat ticket
        // or a no-show alert (2026-12-06 audit).
        const seatTickets = await runDailySeatTicketIssue(supabase);
        const noShowReview = await runNightlyNoShowReview(supabase);

        const rows = await Promise.all(ids.map(async (id) => {
            const perDay = CATEGORY_DAILY_DEMAND[id];
            const report = await getPoolDepthReport(supabase, {
                category: id,
                minQuality: DEFAULT_QUALITY_FLOOR,
                questionsPerDay: perDay,
                windowDays: NO_REPEAT_WINDOW_DAYS,
            });
            const recommended = Math.ceil(report.required * DEPTH_HEADROOM);
            return [id, {
                name: CATEGORY_NAMES[id] || id,
                questionsPerDay: perDay,
                total: report.total,
                usable: report.usable,
                // Raw rows that are not servable (unverified, quarantined, below floor).
                belowFloor: Math.max(0, report.total - report.usable),
                required: report.required,
                recommendedWithHeadroom: recommended,
                shortfall: report.shortfall,
                shortfallWithHeadroom: Math.max(0, recommended - report.usable),
                daysOfCoverage: report.daysOfCoverage,
                meetsGuarantee: report.meetsGuarantee,
                ...(report.error ? { error: report.error } : {}),
            }];
        }));

        const categories = Object.fromEntries(rows);

        const survivalReport = await getPoolDepthReport(supabase, {
            minQuality: DEFAULT_QUALITY_FLOOR,
            questionsPerDay: SURVIVAL_QUESTIONS_PER_RUN,
            windowDays: NO_REPEAT_WINDOW_DAYS,
        });

        const daily = await checkV3DailyRoster(supabase, today);

        const below = Object.entries(categories).filter(([, c]) => !c.meetsGuarantee);
        const totalShortfall = Object.values(categories).reduce((s, c) => s + c.shortfall, 0);
        const totalShortfallWithHeadroom = Object.values(categories)
            .reduce((s, c) => s + c.shortfallWithHeadroom, 0);

        const actions = [];
        // Only verified, curated questions become servable, so the only fix is
        // the verified generator. Unverified seed scripts cannot close a gap.
        for (const [id, c] of below) {
            actions.push(
                `${id}: short ${c.shortfall} servable of ${c.required} (target ${c.recommendedWithHeadroom} with headroom) - ` +
                'the verified generator (/api/cron/generate-trivia) must add servable questions'
            );
        }
        if (!survivalReport.meetsGuarantee) {
            actions.push(
                `Survival needs ${survivalReport.required} usable pool-wide; have ${survivalReport.usable} ` +
                `(short ${survivalReport.shortfall}).`
            );
        }
        if (!daily.servable) {
            actions.push(daily.error
                ? `Daily roster check failed for ${today}: ${daily.error}`
                : `The v3 Daily for ${today} cannot be built: ${daily.servableForDaily} servable daily questions ` +
                  `for a ${daily.questionCount}-question roster.`);
        }

        if (seatTickets.error) actions.push(`Daily seat ticket issue failed: ${seatTickets.error}`);
        const phase3 = await runPhase3Health(supabase);
        const moneyWatch = await runMoneyWatch(supabase, phase3?.sweep); // ledger 183, 184
        if (noShowReview.error) actions.push(`Nightly no-show review failed: ${noShowReview.error}`);
        const phase3Healthy = !phase3?.error && phase3?.healthy !== false && moneyWatch.healthy;
        if (!phase3Healthy) {
            actions.push(phase3?.error
                ? `Phase 3 engine health check failed: ${phase3.error}`
                : 'Phase 3 engine health check reported unhealthy status.');
        }

        const poolHealthy = below.length === 0 && survivalReport.meetsGuarantee && daily.servable;
        // A failed seat-ticket or no-show step is unhealthy, never silently 'healthy'.
        const stepsHealthy = !seatTickets.error && !noShowReview.error;
        const healthy = poolHealthy && phase3Healthy && stepsHealthy;
        // Money held past due raised its own Production Alert above and fails this run (503 below).
        for (const name of moneyWatch.conditions) actions.push(`Money watch: ${name}`);


        const soloSettle = phase3?.soloDeadlineSettlement;
        if (soloSettle && (soloSettle.error || Number(soloSettle.failed) > 0)) {
            actions.push(soloSettle.error
                ? `Solo deadline settlement failed: ${soloSettle.error}`
                : `Solo deadline settlement could not settle ${soloSettle.failed} run(s); they stay open and are retried next hour: ${(soloSettle.errors || []).join(', ')}`);
        }

        if (!healthy) {
            console.warn(
                `[TriviaPoolGuard] UNHEALTHY - ${below.length} categories below the ` +
                `${NO_REPEAT_WINDOW_DAYS}-day floor, total shortfall ${totalShortfall} usable questions` +
                `${phase3Healthy ? '' : ', phase3 unhealthy'}${stepsHealthy ? '' : ', a seat-ticket or no-show step failed'}.`
            );
        }

        return res.status(moneyWatch.failing ? 503 : 200).json({
            moneyWatch,
            phase3,
            noShowReview,
            seatTickets,
            healthy,
            checkedAt: new Date().toISOString(),
            todayCST: today,
            windowDays: NO_REPEAT_WINDOW_DAYS,
            qualityFloor: DEFAULT_QUALITY_FLOOR,
            headroomMultiplier: DEPTH_HEADROOM,
            categories,
            daily,
            survival: {
                questionsPerRun: SURVIVAL_QUESTIONS_PER_RUN,
                required: survivalReport.required,
                usable: survivalReport.usable,
                shortfall: survivalReport.shortfall,
                daysOfCoverage: survivalReport.daysOfCoverage,
                meetsGuarantee: survivalReport.meetsGuarantee,
            },
            totals: {
                usable: survivalReport.usable,
                total: survivalReport.total,
                shortfall: totalShortfall,
                shortfallWithHeadroom: totalShortfallWithHeadroom,
                categoriesBelowFloor: below.map(([id]) => id),
            },
            actions,
        });
    } catch (err) {
        try { reportApiError(err, req); } catch (_e) { console.warn('[App] Handled exception:', _e?.message || _e); }
        console.warn('[TriviaPoolGuard] fatal:', err?.message || err);
        if (!res.headersSent) {
            return res.status(500).json({ healthy: false, error: 'trivia_pool_guard_failed' });
        }
    }
}

// cron telemetry (2026-08-14): cron_health_log had readers, a dashboard and a
// UNIQUE key — and no writer anywhere, ever. This wrapper is the supply side;
// it is fail-open and skips unauthorized (401/403) hits.
export default withCronHealth('trivia-pool-guard', handler);
