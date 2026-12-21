/**
 * TRIVIA MONEY WATCH (2026-12-17, ledger rows 183 and 184)
 * ═══════════════════════════════════════════════════════════════════════════
 * Before 20261217224048 a PvP match nobody came back to never settled, so both
 * stakes sat in escrow and nothing anywhere said so. That migration made the
 * hourly trivia-pool-guard sweep (trivia_expire_stale_sessions_v1) settle
 * overdue matches, but a sweep that throws, refuses a match (pvp_failed) or
 * falls behind would leave money held exactly as silently as before: its
 * counts were only numbers in a JSON body. A decided match whose rating write
 * failed left no trace either.
 *
 * This watch runs in the SAME guard invocation, right AFTER the sweep, and
 * raises Production Alerts (the operational inbox the production-alerts fleet
 * triages) plus a failing HTTP status for the run:
 *
 *   TriviaEscrowHeldPastDue  critical  an escrow account (escrow:pvp:*,
 *       escrow:tournament:*, or any other escrow family, due at once) still
 *       holds diamonds GRACE after its subject was due, or a pvp-v2 match is
 *       still pending/active/settling GRACE past its deadline.
 *   TriviaPvpSweepFailed     critical  the sweep errored or returned
 *       pvp_failed > 0.
 *   TriviaPvpRatingMissing   critical  a decided (win/tie) pvp-v2 match that
 *       completed on or after the first rating event has no rating row GRACE
 *       after it completed.
 *   TriviaPvpRatingFailed    warning   'rating_failed' match events in 24 h.
 *   TriviaTournamentRoundStalled critical  a Trivia tournament round is still
 *       open GRACE after its deadline (ledger 189: on 2026-12-18 a scheduler
 *       tick that overran its statement limit rolled back every minute and the
 *       Nightly's rounds sat open past their deadlines with nothing reporting
 *       it; a round normally closes within a minute of its deadline).
 *   TriviaMoneyWatchFailed   critical  the watch could not read the tables.
 *       "Could not tell" is never a pass.
 *
 * THRESHOLD. GRACE is 15 minutes past due. The sweep runs in this same request
 * immediately before the watch and advances every overdue match (25 per run),
 * so anything still holding money 15 minutes past due is something the sweep
 * could not settle, not something it has not reached yet. The guard runs
 * hourly at :30 (vercel.json), so a stuck stake is reported at most ~75
 * minutes after its deadline. Tournaments are due when they settled or were
 * cancelled, else when the final was resolved, else 4 hours after the start
 * (the longest event so far ran 90 minutes).
 *
 * SELF-CLEARING. A firing event's key is derived from what is stuck (the same
 * stuck set on the next hour bumps the same inbox row, it never opens a new
 * one). When a condition is gone, every still-open firing row of that alert is
 * answered with one resolved event naming those rows.
 *
 * Horses are players: nothing here filters is_horse.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { alertEventKey, openFiringAlertIds, recordOperationalAlerts } from '../operationalAlerts.mjs';

export const MONEY_WATCH_SOURCE = 'worldhub.trivia-money-watch';
export const MONEY_WATCH_GRACE_MINUTES = 15;
export const TOURNAMENT_DUE_AFTER_START_HOURS = 4;
/** First trivia_pvp_rating_events row; the three decided matches before it are pre-launch history. */
export const RATING_CUTOFF_ISO = '2026-11-24T20:14:34Z';
export const MONEY_WATCH_ALERTS = Object.freeze({
    escrow: 'TriviaEscrowHeldPastDue',
    sweep: 'TriviaPvpSweepFailed',
    unrated: 'TriviaPvpRatingMissing',
    ratingFailed: 'TriviaPvpRatingFailed',
    roundStalled: 'TriviaTournamentRoundStalled',
    watch: 'TriviaMoneyWatchFailed',
});
const PAGE = 1000;
const MAX_PAGES = 50;
const OPEN_PVP = new Set(['pending', 'active', 'settling']);

const ms = (iso) => {
    const t = Date.parse(iso || '');
    return Number.isFinite(t) ? t : NaN;
};

/** When an escrow account's subject was due to have released its money. */
export function escrowDueAt(account, { match, tournament } = {}) {
    const family = String(account?.account_code || '').split(':')[1] || '';
    const created = ms(account?.created_at);
    if (family === 'pvp') {
        if (!match) return created;
        if (OPEN_PVP.has(match.status)) return ms(match.deadline_at);
        const done = ms(match.completed_at);
        return Number.isFinite(done) ? done : (Number.isFinite(ms(match.deadline_at)) ? ms(match.deadline_at) : created);
    }
    if (family === 'tournament') {
        if (!tournament) return created;
        if (['settled', 'cancelled'].includes(tournament.lifecycle_state)) {
            const at = ms(tournament.settled_at);
            if (Number.isFinite(at)) return at;
            const changed = ms(tournament.lifecycle_changed_at);
            return Number.isFinite(changed) ? changed : created;
        }
        const final = ms(tournament.final_resolved_at);
        if (Number.isFinite(final)) return final;
        const start = [tournament.start_time, tournament.starts_at].map(ms).find(Number.isFinite);
        return (Number.isFinite(start) ? start : created) + TOURNAMENT_DUE_AFTER_START_HOURS * 3600_000;
    }
    // An escrow family this watch does not know is due at once: unexplained held money is reported.
    return created;
}

/**
 * Pure: turns what was read into conditions. `sweep` is the stale-session
 * sweep's result from the same run ({ error } when it threw).
 */
export function assessMoneyWatch({
    escrows = [], matches = [], tournaments = [], overdueMatches = [], decided = [], decidedMatches = [],
    ratedMatchIds = [], ratingFailures = [], stalledRounds = [], sweep = null, nowMs = Date.now(),
    graceMinutes = MONEY_WATCH_GRACE_MINUTES,
} = {}) {
    const graceMs = graceMinutes * 60_000;
    const byMatch = new Map(matches.map((m) => [m.id, m]));
    const byTournament = new Map(tournaments.map((t) => [t.id, t]));
    const conditions = [];

    const stuck = [];
    for (const a of escrows) {
        if (!a || Number(a.balance) === 0) continue;
        const due = escrowDueAt(a, { match: byMatch.get(a.subject_id), tournament: byTournament.get(a.subject_id) });
        if (Number.isFinite(due) && nowMs - due <= graceMs) continue;
        stuck.push({
            subject: a.account_code, balance: Number(a.balance),
            minutes_past_due: Number.isFinite(due) ? Math.round((nowMs - due) / 60_000) : null,
        });
    }
    const overdue = overdueMatches
        .filter((m) => OPEN_PVP.has(m.status) && nowMs - ms(m.deadline_at) > graceMs)
        .map((m) => ({ subject: `pvp_match:${m.id}`, status: m.status,
            minutes_past_due: Math.round((nowMs - ms(m.deadline_at)) / 60_000) }));
    const held = [...stuck, ...overdue].sort((x, y) => x.subject.localeCompare(y.subject));
    if (held.length > 0) {
        const total = stuck.reduce((s, x) => s + x.balance, 0);
        const oldest = Math.max(...held.map((x) => x.minutes_past_due ?? 0));
        conditions.push({
            alertname: MONEY_WATCH_ALERTS.escrow, severity: 'critical', failing: true,
            identity: held.map((x) => x.subject),
            summary: `${stuck.length} Trivia escrow account(s) hold ${total} diamonds and ${overdue.length} PvP match(es) are still open, `
                + `more than ${graceMinutes} minutes past due (oldest ${oldest} min) after this run's sweep`,
            detail: { stuck_escrow: stuck.slice(0, 50), overdue_matches: overdue.slice(0, 50) },
        });
    }

    const pvpFailed = Number(sweep?.pvp_failed) || 0;
    if (!sweep || sweep.error || pvpFailed > 0) {
        conditions.push({
            alertname: MONEY_WATCH_ALERTS.sweep, severity: 'critical', failing: true,
            identity: [new Date(nowMs).toISOString().slice(0, 10)],
            summary: !sweep || sweep.error
                ? `The Trivia stale-session sweep did not run: ${String(sweep?.error || 'no result').slice(0, 200)}`
                : `The Trivia stale-session sweep could not settle ${pvpFailed} overdue PvP match(es) (settled ${Number(sweep.pvp_settled) || 0})`,
            detail: { sweep },
        });
    }

    const cutoff = ms(RATING_CUTOFF_ISO);
    const decidedKinds = new Map(decided.filter((d) => ['win', 'tie'].includes(d.decision_kind))
        .map((d) => [d.match_id, d.decision_kind]));
    const rated = new Set(ratedMatchIds);
    const unrated = decidedMatches
        .filter((m) => decidedKinds.has(m.id) && !rated.has(m.id))
        .filter((m) => { const t = ms(m.completed_at); return t >= cutoff && nowMs - t > graceMs; })
        .map((m) => m.id).sort();
    if (unrated.length > 0) {
        conditions.push({
            alertname: MONEY_WATCH_ALERTS.unrated, severity: 'critical', failing: true, identity: unrated,
            summary: `${unrated.length} decided PvP match(es) have no rating ${graceMinutes} minutes after they completed`,
            detail: { unrated: unrated.slice(0, 50) },
        });
    }

    if (ratingFailures.length > 0) {
        const ids = [...new Set(ratingFailures.map((e) => e.match_id).filter(Boolean))].sort();
        conditions.push({
            alertname: MONEY_WATCH_ALERTS.ratingFailed, severity: 'warning', failing: false,
            identity: ratingFailures.map((e) => String(e.id)).sort(),
            summary: `${ratingFailures.length} PvP rating update(s) failed in the last 24 hours (${ids.length} match(es))`,
            detail: { matches: ids.slice(0, 50) },
        });
    }

    const stalled = stalledRounds
        .filter((r) => r && r.status === 'open' && nowMs - ms(r.deadline_at) > graceMs)
        .map((r) => ({ subject: `tournament:${r.tournament_id}:round:${r.round_number}`,
            minutes_past_deadline: Math.round((nowMs - ms(r.deadline_at)) / 60_000) }))
        .sort((x, y) => x.subject.localeCompare(y.subject));
    if (stalled.length > 0) {
        conditions.push({
            alertname: MONEY_WATCH_ALERTS.roundStalled, severity: 'critical', failing: true,
            identity: stalled.map((x) => x.subject),
            summary: `${stalled.length} Trivia tournament round(s) still open more than ${graceMinutes} minutes past the deadline `
                + `(oldest ${Math.max(...stalled.map((x) => x.minutes_past_deadline))} min): the tournament scheduler is not advancing`,
            detail: { stalled_rounds: stalled.slice(0, 50) },
        });
    }

    return {
        healthy: conditions.length === 0,
        failing: conditions.some((c) => c.failing),
        conditions,
        metrics: {
            stuck_escrow: stuck.length, stuck_escrow_total: stuck.reduce((s, x) => s + x.balance, 0),
            overdue_matches: overdue.length, unrated: unrated.length, rating_failed_24h: ratingFailures.length,
            stalled_rounds: stalled.length,
            sweep_pvp_settled: Number(sweep?.pvp_settled) || 0, sweep_pvp_failed: pvpFailed,
        },
    };
}

async function pageAll(build, label) {
    const rows = [];
    for (let page = 0; page < MAX_PAGES; page += 1) {
        const { data, error } = await build().range(page * PAGE, page * PAGE + PAGE - 1);
        if (error) throw new Error(`${label}: ${error.message || error}`);
        const got = Array.isArray(data) ? data : [];
        rows.push(...got);
        if (got.length < PAGE) return rows;
    }
    throw new Error(`${label}: more than ${PAGE * MAX_PAGES} rows, the watch cannot tell`);
}

async function one(query, label) {
    const { data, error } = await query;
    if (error) throw new Error(`${label}: ${error.message || error}`);
    return Array.isArray(data) ? data : [];
}

/** Reads everything assessMoneyWatch needs, with flat service-role queries only. */
export async function readMoneyWatch(supabase, { nowMs = Date.now(), graceMinutes = MONEY_WATCH_GRACE_MINUTES } = {}) {
    const dueBefore = new Date(nowMs - graceMinutes * 60_000).toISOString();
    const escrows = await pageAll(() => supabase.from('trivia_ledger_accounts')
        .select('account_code,balance,subject_id,created_at').like('account_code', 'escrow:%').neq('balance', 0)
        .order('account_code'), 'escrow accounts');
    const idsOf = (family) => [...new Set(escrows.filter((a) => a.account_code.startsWith(`escrow:${family}:`))
        .map((a) => a.subject_id).filter(Boolean))];
    const pvpIds = idsOf('pvp');
    const tournamentIds = idsOf('tournament');
    const matches = pvpIds.length ? await one(supabase.from('trivia_pvp_matches')
        .select('id,status,deadline_at,completed_at').in('id', pvpIds.slice(0, 500)), 'escrow matches') : [];
    const tournaments = tournamentIds.length ? await one(supabase.from('trivia_tournaments')
        .select('id,lifecycle_state,lifecycle_changed_at,settled_at,final_resolved_at,start_time,starts_at')
        .in('id', tournamentIds.slice(0, 500)), 'escrow tournaments') : [];
    const overdueMatches = await one(supabase.from('trivia_pvp_matches')
        .select('id,status,deadline_at').eq('engine_version', 'pvp-v2')
        .in('status', ['pending', 'active', 'settling']).lt('deadline_at', dueBefore)
        .order('deadline_at').limit(200), 'overdue matches');
    const decidedMatches = await pageAll(() => supabase.from('trivia_pvp_matches')
        .select('id,completed_at').eq('engine_version', 'pvp-v2')
        .gte('completed_at', RATING_CUTOFF_ISO).lt('completed_at', dueBefore).order('id'), 'decided matches');
    const decided = await pageAll(() => supabase.from('trivia_pvp_settlement_decisions')
        .select('match_id,decision_kind').in('decision_kind', ['win', 'tie']).order('match_id'), 'settlement decisions');
    const ratedMatchIds = (await pageAll(() => supabase.from('trivia_pvp_rating_events')
        .select('match_id').order('match_id'), 'rating events')).map((r) => r.match_id);
    const ratingFailures = await one(supabase.from('trivia_pvp_match_events')
        .select('id,match_id,occurred_at').eq('event_type', 'rating_failed')
        .gt('occurred_at', new Date(nowMs - 24 * 3600_000).toISOString()).limit(200), 'rating failures');
    const stalledRounds = await one(supabase.from('trivia_tournament_bracket_rounds')
        .select('tournament_id,round_number,status,deadline_at').eq('status', 'open')
        .lt('deadline_at', dueBefore).order('deadline_at').limit(200), 'stalled tournament rounds');
    return { escrows, matches, tournaments, overdueMatches, decidedMatches, decided, ratedMatchIds, ratingFailures, stalledRounds };
}

/** Firing event for a condition. Same stuck set, same key: an hourly repeat bumps one inbox row. */
export function moneyWatchFiringEvent(condition, nowMs = Date.now()) {
    return {
        source: MONEY_WATCH_SOURCE,
        event_key: alertEventKey({ watch: 'trivia-money', alertname: condition.alertname, identity: condition.identity }),
        alertname: condition.alertname,
        status: 'firing',
        severity: condition.severity,
        payload: { watch: 'trivia-money', summary: condition.summary, observed_at: new Date(nowMs).toISOString(),
            ...condition.detail },
    };
}

export function moneyWatchResolvedEvent(alertname, openIds, nowMs = Date.now()) {
    const ids = [...openIds].sort((a, b) => a - b);
    return {
        source: MONEY_WATCH_SOURCE,
        event_key: `${alertname}:resolved:${ids.join(',')}`,
        alertname,
        status: 'resolved',
        severity: 'info',
        payload: { watch: 'trivia-money', summary: `recovered: ${alertname} no longer holds`,
            resolves_event_ids: ids, resolved_at: new Date(nowMs).toISOString() },
    };
}

/**
 * Read, assess and deliver. Never throws. A read failure is itself a failing
 * condition (TriviaMoneyWatchFailed), never a quiet pass.
 */
export async function runMoneyWatch(supabase, sweep, {
    nowMs = Date.now(), read = readMoneyWatch, record = recordOperationalAlerts, findOpen = openFiringAlertIds,
} = {}) {
    let result;
    try {
        result = assessMoneyWatch({ ...(await read(supabase, { nowMs })), sweep, nowMs });
    } catch (e) {
        const error = String(e?.message || e).slice(0, 200);
        result = assessMoneyWatch({ sweep, nowMs });
        result.conditions.push({
            alertname: MONEY_WATCH_ALERTS.watch, severity: 'critical', failing: true,
            identity: [new Date(nowMs).toISOString().slice(0, 10)],
            summary: `The Trivia money watch could not read the escrow and rating tables: ${error}`, detail: { error },
        });
        result.healthy = false;
        result.failing = true;
        result.read_error = error;
    }
    const out = { ...result, conditions: result.conditions.map((c) => c.alertname), delivered: 0, resolved: 0, alert_error: null };
    try {
        const firing = result.conditions.map((c) => moneyWatchFiringEvent(c, nowMs));
        const active = new Set(result.conditions.map((c) => c.alertname));
        const resolved = [];
        for (const alertname of Object.values(MONEY_WATCH_ALERTS)) {
            if (active.has(alertname)) continue;
            const ids = await findOpen({ source: MONEY_WATCH_SOURCE, alertname, field: 'watch', value: 'trivia-money' });
            if (ids.length > 0) resolved.push(moneyWatchResolvedEvent(alertname, ids, nowMs));
        }
        const events = [...firing, ...resolved];
        if (events.length > 0) await record(events);
        out.delivered = firing.length;
        out.resolved = resolved.length;
    } catch (e) {
        out.alert_error = String(e?.message || e).slice(0, 200);
        console.warn('[TriviaMoneyWatch] alert delivery failed:', out.alert_error);
    }
    if (!result.healthy) console.warn('[TriviaMoneyWatch] UNHEALTHY', JSON.stringify({ conditions: out.conditions, metrics: result.metrics }));
    return out;
}
