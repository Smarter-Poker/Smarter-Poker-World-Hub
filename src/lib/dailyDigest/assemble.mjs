/** Builds everything the daily digest email needs for one Central day. */
import { loadHubStuck } from './hubStuck.mjs';
import { publicGameFigures } from '../home-games/foundGames.mjs';
import { loadSearchGrowth } from './searchGrowth.mjs';
import {
    applyAlertRecurrenceEscalation,
    computeAlertRecurrenceRollup,
    loadAlertRecurrenceRollup,
    RECURRENCE_ESCALATION_THRESHOLD,
    RECURRENCE_WINDOW_DAYS,
} from './alertRecurrence.mjs';
import { ATTENTION_STATUS_LABELS, buildHtml, buildSubject, buildText, fmtChips, promoViolationTitle } from './render.mjs';
import { chicagoDayUnixRange, providerSpend, resendInternalEmailAudit, stripeDailySummary, viewUrlFor } from './delivery.mjs';
import { SMS_ERROR_LABELS } from '../sms/smsErrorLabels.mjs';
import { FIRST_LESSON_ID } from '../../content/academy/lessonRegistry.mjs';
import { summarizeFailedVipPromoAwards } from '../store/vipPromoReconciliation.mjs';

export {
    SMS_ERROR_LABELS,
    applyAlertRecurrenceEscalation,
    computeAlertRecurrenceRollup,
    loadAlertRecurrenceRollup,
    RECURRENCE_ESCALATION_THRESHOLD,
    RECURRENCE_WINDOW_DAYS,
};

/**
 * A database statement that was cancelled for running past its limit. The
 * reports below are read-only and idempotent, so a cancelled one is retried
 * once the contention that cancelled it (the top-of-the-hour crons, the
 * digest's own sibling reports) has passed. Any other error is final.
 */
export const STATEMENT_TIMEOUT = /canceling statement due to statement timeout|statement timeout|\b57014\b/i;
const RETRY_DELAYS_MS = [4000, 12000];
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Calls a read-only report RPC. Statement timeouts are retried (after a
 * pause) while the shared budget lasts; the final error is returned as is.
 * `budget.deadline` is a Date.now() timestamp: no retry starts past it, so
 * the serverless function (maxDuration 300 s) still has time to send.
 */
export async function rpcWithRetry(sb, name, args, { sleep = defaultSleep, delays = RETRY_DELAYS_MS, budget = null } = {}) {
    let result = await sb.rpc(name, args);
    for (const delay of delays) {
        const message = result?.error?.message || '';
        if (!message || !STATEMENT_TIMEOUT.test(message)) break;
        if (budget?.deadline && Date.now() + delay > budget.deadline) break;
        await sleep(delay);
        if (budget?.deadline && Date.now() >= budget.deadline) break;
        result = await sb.rpc(name, args);
    }
    return result;
}

/**
 * Real Player Totals (fn_sp_digest_player_report): every real player's result,
 * games, rake, end-of-day balances and time played. Includes BBJ attribution and period totals. A failure never stops the
 * digest; the card then says the totals could not be built.
 */
export async function loadPlayerTotals(sb, day, retry = {}) {
    try {
        const { data, error } = await rpcWithRetry(sb, 'fn_sp_digest_player_report', { p_day: day }, retry);
        if (error) return { day, error: error.message };
        return data || null;
    } catch (err) {
        return { day, error: String(err?.message || err) };
    }
}

export async function loadSpinsSpend(sb, day, retry = {}) {
    try {
        const { data, error } = await rpcWithRetry(sb, 'fn_sp_digest_spins_spend', { p_day: day }, retry);
        return error ? { day, error: error.message } : (data || { day, error: 'Report unavailable' });
    } catch (err) { return { day, error: String(err?.message || err) }; }
}

/**
 * Trivia (fn_sp_digest_trivia, Dan 2026-12-06): the evening's Nightly with every
 * real player's run, no-show outcomes, how reminders reached players, 1v1
 * matches and the Trivia treasury. A failure never stops the digest.
 */
export async function loadTrivia(sb, day, retry = {}) {
    try {
        const { data, error } = await rpcWithRetry(sb, 'fn_sp_digest_trivia', { p_day: day }, retry);
        return error ? { day, error: error.message } : (data || { day, error: 'Report unavailable' });
    } catch (err) { return { day, error: String(err?.message || err) }; }
}

/**
 * Free Buy And Guarantee Funding (fn_sp_digest_free_buy_funding, Dan
 * 2026-11-06): required against posted for every guaranteed event and Midway
 * Free Buy of the day. A failure never stops the digest.
 */
export async function loadFreeBuyFunding(sb, day, retry = {}) {
    try {
        const { data, error } = await rpcWithRetry(sb, 'fn_sp_digest_free_buy_funding', { p_day: day }, retry);
        return error ? { day, error: error.message } : (data || { day, error: 'Report unavailable' });
    } catch (err) { return { day, error: String(err?.message || err) }; }
}

/**
 * BBJ rake and the horse fleet's cash result in chips (fn_sp_digest_house_figures,
 * Dan 2026-11-11). BBJ rake for the Central day, the trailing seven Central days
 * and the Central month to date; the horses' cash result split into the rake and
 * BBJ they paid the house and what they won or lost against the other players.
 * A failure never stops the digest; the rows then say what could not be read.
 */
export async function loadHouseFigures(sb, day, retry = {}) {
    try {
        const { data, error } = await rpcWithRetry(sb, 'fn_sp_digest_house_figures', { p_day: day }, retry);
        return error ? { day, error: error.message } : (data || { day, error: 'Report unavailable' });
    } catch (err) { return { day, error: String(err?.message || err) }; }
}

/**
 * Promo Chips (fn_sp_digest_promo_chips, Dan 2026-11-14): every promo-funded
 * chip credit to a player wallet that Chicago day. Agent sends are broken down
 * agent to player with the amount; automated systems (welcome-back, weekly
 * distribution, Diamond games, leaderboards) by system and recipient. Read
 * from chip_ledger, so the totals are every promo chip that landed. A failure
 * never stops the digest; the Daily Update then says it could not be read.
 */
export async function loadPromoChips(sb, day, retry = {}) {
    try {
        const { data, error } = await rpcWithRetry(sb, 'fn_sp_digest_promo_chips', { p_day: day }, retry);
        return error ? { day, error: error.message } : (data || { day, error: 'Report unavailable' });
    } catch (err) { return { day, error: String(err?.message || err) }; }
}

/**
 * Home Games (hg_daily_summary, 2026-12-17): new groups, games run, seats
 * filled, alerts sent and failed, open support reports and open Home Games
 * operational alerts for the Central day, and hosts signed up, listings
 * published and first games played (`hosts`). A card only (see homeGames.mjs). A
 * failure never stops the digest; the card then says it could not be read.
 */
export async function loadHomeGames(sb, day, retry = {}) {
    try {
        const { data, error } = await rpcWithRetry(sb, 'hg_daily_summary', { p_day: day }, retry);
        return error ? { day, error: error.message } : (data || { day, error: 'Report unavailable' });
    } catch (err) { return { day, error: String(err?.message || err) }; }
}

/** Poker Near Me and Home Games for seven days beside the seven before (poker_near_me_week). */
export async function loadPokerNearMeWeek(sb, retry = {}) {
    try {
        const { data, error } = await rpcWithRetry(sb, 'poker_near_me_week', {}, retry);
        return error || !data ? { error: error?.message || 'Report unavailable' } : { ...data, publicGames: await loadPublicGames(sb) };
    } catch (err) { return { error: String(err?.message || err) }; }
}

/** Public poker nights listed, reachable and about to end. null when they cannot be read. */
async function loadPublicGames(sb) {
    try { return await publicGameFigures(sb); } catch { return null; }
}

/** Organizer invitations (organizer_invite_funnel): invited, claimed, set up, first game scheduled and played. */
export async function loadInvitations(sb, day, retry = {}) {
    try {
        const { data, error } = await rpcWithRetry(sb, 'organizer_invite_funnel', { p_day: day }, retry);
        if (error || !data) return { error: error?.message || 'Report unavailable' };
        return { ...data, sending: await loadOutreachSending(sb) };
    } catch (err) { return { error: String(err?.message || err) }; }
}

/** Whether organizer email is going out, from the last hourly run. null when it cannot be read. */
async function loadOutreachSending(sb) {
    try {
        const { data, error } = await sb.from('cron_health_log').select('last_run_at, metadata')
            .eq('cron_name', 'growth-lead-harvester').maybeSingle();
        const cap = data?.metadata?.outreachDailyCap;
        return error || !Number.isFinite(cap) ? null
            : { cap, sent: Number(data.metadata.outreachSentLast24h) || 0, held: data.metadata.claimInvitationsHeld || null,
                waiting: Number(data.metadata.outreachAwaitingApproval) || 0, replies: data.metadata.replyPath || null };
    } catch { return null; }
}

export async function loadDailyResults(sb, day, retry = {}) {
    try {
        const { data, error } = await rpcWithRetry(sb, 'fn_sp_digest_daily_results', { p_day: day }, retry);
        return error ? { day, error: error.message } : (data || { day, error: 'Report unavailable' });
    } catch (err) { return { day, error: String(err?.message || err) }; }
}

/**
 * Rakeback And Invoices (fn_sp_digest_rakeback_invoices, Dan 2026-12-02): the
 * weekly union rakeback run (rounds, amounts, start against the 4:00 AM Chicago
 * due time, union books close) and every open and paid union square-up and
 * agent credit bill by who owes whom, read through the Messenger invoice
 * reader. A failure never stops the digest; the card then says it could not be
 * read and Needs Your Attention says so too.
 */
export async function loadRakebackInvoices(sb, day, retry = {}) {
    try {
        const { data, error } = await rpcWithRetry(sb, 'fn_sp_digest_rakeback_invoices', { p_day: day }, retry);
        return error ? { day, error: error.message } : (data || { day, error: 'Report unavailable' });
    } catch (err) { return { day, error: String(err?.message || err) }; }
}

/** Minutes a rakeback run may run past its 4:00 AM due time before it is raised as not finished. */
export const RAKEBACK_GRACE_MIN = 30;
/**
 * Minutes after the 4:00 AM Central due time before a start counts as late.
 * The daily engine maintenance break freezes the platform from 4:00 to 4:05 AM
 * Central (fn_platform_frozen()), the 4:05 AM tick books the run
 * (weekly_accounting_payout_pauses), and Round 1 pays at 4:06 AM Central
 * (start_minutes_late = 6). A 10-minute threshold covers the 5-minute
 * maintenance freeze plus booking and one scheduler tick while still catching
 * genuine delays (>= 11 minutes).
 */
export const RAKEBACK_LATE_START_MIN = 10;
/** Hours after the due time the union books should be closed. */
export const UNION_BOOKS_HOURS = 24;

/**
 * Needs Your Attention lines from the rakeback and invoice report: a run not
 * finished past its grace, a late start, a shortfall, union books still open a
 * day after the due time, invoices overdue, or the report unreadable.
 */
export function addRakebackInvoiceAttention(digest, ri) {
    if (!digest) return;
    digest.rakeback_invoices = ri;
    const push = (rule, severity, title, detail) => pushAttention(digest, { rule, severity, status: 'not_picked_up', title, detail, dispatch: false });
    if (!ri || ri.error) {
        push('rakeback_invoices_unreadable', 'warning', 'The rakeback and invoice report could not be read (fn_sp_digest_rakeback_invoices)', { error: ri?.error || 'Report unavailable' });
        return;
    }
    const rb = ri.rakeback || {};
    const nowMs = Date.parse(ri.generated_at) || Date.now();
    const dueMs = Date.parse(rb.due_at);
    for (const u of Array.isArray(rb.unions) ? rb.unions : []) {
        if (rb.run_due_yet && !u.complete && Number.isFinite(dueMs) && nowMs >= dueMs + RAKEBACK_GRACE_MIN * 60000) {
            push('rakeback_not_finished', 'critical',
                `${u.union} rakeback for ${rb.week_label} is not finished: ${Number(u.rounds_done) || 0} of 3 rounds paid (due ${rb.due_ct} Central)`,
                { union: u.union, rounds: u.rounds });
        } else if (rb.run_in_window && Number(u.start_minutes_late) > RAKEBACK_LATE_START_MIN) {
            push('rakeback_started_late', 'warning',
                `${u.union} rakeback first paid at ${u.first_payout_ct || u.started_ct} Central, ${Number(u.start_minutes_late)} minutes after the 4:00 AM due time`,
                { union: u.union, started_ct: u.started_ct });
        }
        if (Number(u.shortfalls) > 0) {
            push('rakeback_shortfalls', 'warning',
                `${u.union} rakeback for ${rb.week_label} had ${Number(u.shortfalls)} shortfall${Number(u.shortfalls) === 1 ? '' : 's'}`,
                { union: u.union, rounds: u.rounds });
        }
        if (u.books_status !== 'complete' && Number.isFinite(dueMs) && nowMs >= dueMs + UNION_BOOKS_HOURS * 3600000) {
            push('union_books_not_closed', 'warning',
                `${u.union} books for ${rb.week_label} are not closed (${String(u.books_status || 'not started').replace(/_/g, ' ')}) more than ${UNION_BOOKS_HOURS} hours after the due time`,
                { union: u.union, books_status: u.books_status, attempts: u.books_attempts });
        }
    }
    const inv = ri.invoices || {};
    if (Number(inv.overdue_count) > 0) {
        const top = (Array.isArray(inv.groups) ? inv.groups : []).filter((g) => Number(g.overdue) > 0).slice(0, 3)
            .map((g) => `${g.payer} owes ${g.own_club ? 'its own club' : g.payee} ${fmtChips(g.overdue_remaining)}`);
        push('invoices_overdue', 'warning',
            `${Number(inv.overdue_count)} invoice${Number(inv.overdue_count) === 1 ? ' is' : 's are'} overdue for ${fmtChips(inv.overdue_remaining)} chips, oldest due ${inv.oldest_overdue_ct} (${top.join('; ')})`,
            { overdue_count: inv.overdue_count, overdue_remaining: inv.overdue_remaining });
    }
}

/** One Needs Your Attention line naming every event funded over or under. */
export function fundingOffTitle(f) {
    const off = Array.isArray(f.off) ? f.off : [];
    const names = off.slice(0, 4).map((e) => `${e.name} ${e.verdict} by ${Math.abs(Number(e.variance) || 0).toLocaleString('en-US')}`);
    const n = (Number(f.over) || 0) + (Number(f.under) || 0);
    return `${n} event${n === 1 ? ' was' : 's were'} not funded exactly (${names.join('; ')}${off.length > 4 ? '; more in the card' : ''})`;
}

/**
 * New Sign-Ups (fn_sp_digest_signups, Dan 2026-11-04): every real player who
 * signed up that day with who referred them, their agent, the clubs they
 * joined (KINGS CLUB flagged) and whether they have played a hand, plus the
 * welcome-back chips awarded that day. A failure never stops the digest.
 */
export async function loadSignups(sb, day, retry = {}) {
    try {
        const { data, error } = await rpcWithRetry(sb, 'fn_sp_digest_signups', { p_day: day }, retry);
        return error ? { day, error: error.message } : (data || { day, error: 'Report unavailable' });
    } catch (err) { return { day, error: String(err?.message || err) }; }
}

/**
 * Club Commander saves the database rejected that day (2026-12-06). Commander
 * records every best-effort write that fails in commander_system_log with
 * action 'write_failed' (its noteWrite guard). Before that guard a rejected
 * save only reached a server log nobody read, which is how twelve broken
 * actions went unnoticed. Grouped by the write that failed.
 */
function chicagoDayIsoBounds(day) {
    const unix = chicagoDayUnixRange(day);
    if (unix) {
        return {
            fromIso: new Date(unix.start * 1000).toISOString(),
            toIso: new Date(unix.end * 1000).toISOString(),
        };
    }
    const fallbackStartMs = Date.parse(`${day}T00:00:00.000Z`);
    if (!Number.isFinite(fallbackStartMs)) return null;
    return {
        fromIso: new Date(fallbackStartMs).toISOString(),
        toIso: new Date(fallbackStartMs + 86400000).toISOString(),
    };
}

export async function loadCommanderFailedSaves(sb, day) {
    try {
        const bounds = chicagoDayIsoBounds(day);
        if (!bounds) return { day, error: 'Invalid digest day' };
        const { fromIso: from, toIso: to } = bounds;
        const { data, error } = await sb.from('commander_system_log').select('venue_id, details, created_at')
            .eq('action', 'write_failed').gte('created_at', from).lt('created_at', to).limit(5000);
        if (error) return { day, error: error.message };
        const byLabel = {};
        const venues = new Set();
        for (const r of data || []) {
            const label = String(r?.details?.label || 'unknown');
            byLabel[label] = (byLabel[label] || 0) + 1;
            if (r.venue_id != null) venues.add(r.venue_id);
        }
        const top = Object.entries(byLabel).sort((a, b) => b[1] - a[1]).map(([label, count]) => ({ label, count }));
        return { day, total: (data || []).length, venue_count: venues.size, top };
    } catch (err) { return { day, error: String(err?.message || err) }; }
}

export function commanderFailedSavesTitle(f) {
    const n = Number(f?.total) || 0;
    const names = (f?.top || []).slice(0, 3).map((t) => `${t.label} x${t.count}`);
    return `Club Commander: ${n} save${n === 1 ? '' : 's'} failed${names.length ? ` (${names.join('; ')}${(f.top || []).length > 3 ? '; more' : ''})` : ''}`;
}

/**
 * Read-only lifecycle review. An inactive clock cannot establish an event's
 * outcome, and a settings edit is not an opening timestamp. Report:
 *   - a tournament still marked live with no clock activity for twelve hours
 *     (nothing ever finishes an event by itself);
 *   - a room open twenty hours after its recorded opening, or an open room
 *     without a valid opening record; retain its business date for review;
 *   - seats still held in a room with no game running and no session open
 *     (they are refused as "taken" when the table reopens).
 */
export async function loadCommanderRoomHealth(sb, nowMs = Date.now()) {
    try {
        const [eventsRes, daysRes, seatsRes, gamesRes, sessionsRes] = await Promise.all([
            sb.from('commander_tournaments').select('id, venue_id, name, status, settings, actual_start, scheduled_start')
                .in('status', ['running', 'paused', 'final_table']).limit(2000),
            // The explicit boolean owns room state. A legacy alias can only
            // fill a null flag; stale aliases must not reopen a closed room.
            sb.from('commander_venue_settings').select('venue_id, room_open, desk_customization')
                .or('room_open.eq.true,and(room_open.is.null,desk_customization->tc_config->>room_status.ilike.open)').limit(2000),
            sb.from('commander_table_seats').select('venue_id').neq('status', 'empty').limit(5000),
            sb.from('commander_games').select('venue_id').in('status', ['running', 'breaking']).limit(5000),
            sb.from('commander_table_sessions').select('venue_id').in('status', ['active', 'paused', 'meal_break']).limit(5000),
        ]);
        const failed = [eventsRes, daysRes, seatsRes, gamesRes, sessionsRes].find((r) => r.error);
        if (failed) return { error: failed.error.message };

        // Exclude retired, suppressed, inactive, or Commander-disabled poker_venues
        // (e.g. retired test account venue 1996, Club JAQK) so closed/retired rooms
        // do not fire active room-health alarms. Unknown venue IDs not present in
        // poker_venues stay included fail-safe.
        const candidateVenueIds = [...new Set([
            ...(eventsRes.data || []),
            ...(daysRes.data || []),
            ...(seatsRes.data || []),
            ...(gamesRes.data || []),
            ...(sessionsRes.data || []),
        ].map((r) => r?.venue_id).filter((id) => id != null))];
        const retiredOrDisabledVenues = new Set();
        for (let i = 0; i < candidateVenueIds.length; i += 200) {
            const venuesRes = await sb.from('poker_venues')
                .select('id, is_active, is_suppressed, retired_at, commander_enabled')
                .in('id', candidateVenueIds.slice(i, i + 200))
                .limit(200);
            if (venuesRes?.error) return { error: venuesRes.error.message };
            for (const v of venuesRes?.data || []) {
                if (
                    v?.is_active === false ||
                    v?.is_suppressed === true ||
                    v?.retired_at != null ||
                    v?.commander_enabled === false
                ) {
                    retiredOrDisabledVenues.add(v.id);
                }
            }
        }
        const activeRow = (r) => !retiredOrDisabledVenues.has(r?.venue_id);

        const idleSince = (t) => {
            const c = t?.settings?.clock_state || {};
            const stamps = [c.levelStartedAt, c.pausedAt, t.actual_start, t.scheduled_start].map((v) => Date.parse(v || '')).filter(Number.isFinite);
            return stamps.length ? Math.max(...stamps) : 0;
        };
        const unfinished = (eventsRes.data || []).filter(activeRow).filter((t) => nowMs - idleSince(t) >= 12 * 3600000)
            .map((t) => ({ venue_id: t.venue_id, name: t.name || 'Tournament' }));
        const validDate = (value) => {
            if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
            const at = Date.parse(`${value}T00:00:00Z`);
            return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === value;
        };
        const openDaysOverdue = [];
        const openDaysUnknown = [];
        for (const d of (daysRes.data || []).filter(activeRow)) {
            const record = d.desk_customization?.tc_config?.last_open_day;
            const openedAt = typeof record?.opened_at === 'string' ? record.opened_at : null;
            const businessDate = typeof record?.business_date === 'string' ? record.business_date : null;
            const at = openedAt && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(openedAt)
                && validDate(openedAt.slice(0, 10)) ? Date.parse(openedAt) : NaN;
            const detail = { venue_id: d.venue_id, opened_at: openedAt, business_date: businessDate };
            let reason = null;
            if (!record || typeof record !== 'object' || Array.isArray(record)) reason = 'missing_opening_record';
            else if (!Number.isFinite(at)) reason = 'invalid_opened_at';
            else if (at > nowMs) reason = 'future_opened_at';
            else if (!validDate(businessDate)) reason = 'invalid_business_date';
            if (reason) openDaysUnknown.push({ ...detail, reason });
            else if (nowMs - at >= 20 * 3600000) openDaysOverdue.push(detail);
        }
        const liveVenues = new Set([
            ...(gamesRes.data || []).filter(activeRow),
            ...(sessionsRes.data || []).filter(activeRow),
        ].map((r) => r.venue_id));
        const strandedByVenue = {};
        for (const r of (seatsRes.data || []).filter(activeRow)) {
            if (liveVenues.has(r.venue_id)) continue;
            strandedByVenue[r.venue_id] = (strandedByVenue[r.venue_id] || 0) + 1;
        }
        const strandedSeats = Object.values(strandedByVenue).reduce((a, b) => a + b, 0);
        return {
            unfinished_events: unfinished,
            days_left_open: openDaysOverdue.map((d) => d.venue_id),
            open_days_overdue: openDaysOverdue,
            open_days_unknown: openDaysUnknown,
            stranded_seats: strandedSeats,
            stranded_seat_venues: Object.keys(strandedByVenue).map(Number),
            total: unfinished.length + openDaysOverdue.length + openDaysUnknown.length + (strandedSeats > 0 ? 1 : 0),
        };
    } catch (err) { return { error: String(err?.message || err) }; }
}

export function commanderRoomHealthTitle(h) {
    const parts = [];
    const ev = (h?.unfinished_events || []).length;
    const days = (h?.days_left_open || []).length;
    const unknownDays = (h?.open_days_unknown || []).length;
    const seats = Number(h?.stranded_seats) || 0;
    if (ev) parts.push(`${ev} event${ev === 1 ? ' needs' : 's need'} result review`);
    if (days) parts.push(`${days} room${days === 1 ? '' : 's'} open over 20 hours`);
    if (unknownDays) parts.push(`${unknownDays} open room${unknownDays === 1 ? ' has' : 's have'} no valid opening record`);
    if (seats) parts.push(`${seats} seat${seats === 1 ? '' : 's'} held in closed rooms`);
    return `Club Commander rooms: ${parts.join('; ')}`;
}

/**
 * Texts the carrier did not deliver that day (Dan, 2026-11-05). "Sent" only
 * ever meant Twilio accepted a text; the carrier's final result lands in
 * sms_delivery_receipts through /api/webhooks/twilio-status. Grouped by
 * Twilio error code so a blocked number or a bad list shows at a glance.
 *
 * Synthetic `inbound-stop-*` rows written by `/api/webhooks/twilio-inbound`
 * and `/api/webhooks/growth-sms-inbound` exist solely to trigger database
 * phone suppression when a player texts STOP; they are inbound opt-outs,
 * never outbound texts the carrier failed to deliver.
 */
export async function loadUndeliveredTexts(sb, day) {
    try {
        const bounds = chicagoDayIsoBounds(day);
        if (!bounds) return { day, error: 'Invalid digest day' };
        const { fromIso: from, toIso: to } = bounds;
        const { data, error } = await sb.from('sms_delivery_receipts').select('sid, status, error_code')
            .in('status', ['undelivered', 'failed']).gte('updated_at', from).lt('updated_at', to).limit(5000);
        if (error) return { day, error: error.message };
        const outboundFailures = (data || []).filter(
            (r) => !String(r?.sid || '').startsWith('inbound-stop-')
        );
        const byCode = {};
        for (const r of outboundFailures) {
            const k = r.error_code == null ? 'none' : String(r.error_code);
            byCode[k] = (byCode[k] || 0) + 1;
        }
        return { day, total: outboundFailures.length, by_code: byCode };
    } catch (err) { return { day, error: String(err?.message || err) }; }
}

// Requests the rate limiter refused that day (2026-12-20). One row per route
// and cap, written in batches by src/lib/rateLimitRefusals.mjs. The counts are
// a floor: a server instance that shuts down before its next batch loses what
// it had not sent. Shown so a limit that is turning real people away is seen
// the next morning instead of being reported by a player.
export const LIMITER_REFUSALS_ATTENTION_AT = 50;

export async function loadLimiterRefusals(sb, day) {
    try {
        const { data, error } = await sb.from('api_rate_limit_refusals').select('route, cap, refusals')
            .eq('day', day).order('refusals', { ascending: false }).limit(500);
        if (error) return { day, error: error.message };
        const byRoute = new Map();
        for (const r of data || []) {
            const n = Number(r.refusals) || 0;
            if (n <= 0 || typeof r.route !== 'string') continue;
            const entry = byRoute.get(r.route) || { route: r.route, refusals: 0, caps: [] };
            entry.refusals += n;
            if (typeof r.cap === 'string' && !entry.caps.includes(r.cap)) entry.caps.push(r.cap);
            byRoute.set(r.route, entry);
        }
        const routes = [...byRoute.values()].sort((a, b) => b.refusals - a.refusals || a.route.localeCompare(b.route));
        const top = routes.slice(0, 5);
        await attachRefusalSources(sb, day, top);
        const near_misses = await loadDailyNearMisses(sb, day);
        const review = isCapReviewDay(day) ? await loadCapReview(sb, day) : null;
        return {
            day,
            total: routes.reduce((sum, r) => sum + r.refusals, 0),
            route_count: routes.length,
            routes: top,
            ...(near_misses.length ? { near_misses } : {}),
            ...(review ? { review } : {}),
        };
    } catch (err) { return { day, error: String(err?.message || err) }; }
}

// Routes that crossed 80% of their rate-limit cap without refusing (or before refusing).
// Surfaces approaching bottlenecks in the Daily Digest before players hit 429.
export const DIGEST_NEAR_MISS_MIN = 10;

async function loadDailyNearMisses(sb, day) {
    try {
        const { data, error } = await sb.from('api_rate_limit_near_misses').select('route, cap, near_misses')
            .eq('day', day).order('near_misses', { ascending: false }).limit(200);
        if (error || !Array.isArray(data)) return [];
        const byRoute = new Map();
        for (const r of data) {
            const n = Number(r.near_misses) || 0;
            if (n <= 0 || typeof r.route !== 'string') continue;
            const entry = byRoute.get(r.route) || { route: r.route, near_misses: 0, caps: [] };
            entry.near_misses += n;
            if (typeof r.cap === 'string' && !entry.caps.includes(r.cap)) entry.caps.push(r.cap);
            byRoute.set(r.route, entry);
        }
        return [...byRoute.values()]
            .filter((r) => r.near_misses >= DIGEST_NEAR_MISS_MIN)
            .sort((a, b) => b.near_misses - a.near_misses || a.route.localeCompare(b.route))
            .slice(0, 5);
    } catch {
        return [];
    }
}

// Which page sent most of a route's refusals, and how many came from signed-in
// callers (api_rate_limit_refusal_sources, 2026-12-21). Best effort: a route
// with no detail simply shows none.
async function attachRefusalSources(sb, day, routes) {
    try {
        if (!routes.length) return;
        const names = routes.slice(0, 5).map(r => r.route);
        // in-list: bounded to the five routes the digest shows
        const { data, error } = await sb.from('api_rate_limit_refusal_sources').select('route, page, caller, refusals')
            .eq('day', day).in('route', names.slice(0, 5)).order('refusals', { ascending: false }).limit(500);
        if (error) return;
        for (const route of routes) {
            const rows = (data || []).filter(r => r.route === route.route);
            if (!rows.length) continue;
            const byPage = new Map();
            let signedIn = 0; let all = 0;
            for (const r of rows) {
                const n = Number(r.refusals) || 0;
                all += n; if (r.caller === 'in') signedIn += n;
                byPage.set(r.page, (byPage.get(r.page) || 0) + n);
            }
            const [page, n] = [...byPage.entries()].sort((a, b) => b[1] - a[1])[0];
            route.from = { page, refusals: n, signed_in_share: all > 0 ? Math.round((signedIn / all) * 100) : 0 };
        }
    } catch { /* detail is optional */ }
}

// Cap review, four times a year, inside the digest that already runs: on the
// first day of January, April, July and October the digest lists every route
// refused in the last 90 days. It is the standing prompt to look at caps with
// real numbers; no scheduler of its own (owner rule: agents add no schedulers).
export function isCapReviewDay(day) {
    return /^\d{4}-(01|04|07|10)-01$/.test(String(day));
}

export async function loadCapReview(sb, day) {
    try {
        const since = new Date(Date.parse(`${day}T00:00:00Z`) - 90 * 86_400_000).toISOString().slice(0, 10);
        const { data, error } = await sb.from('api_rate_limit_refusals').select('day, route, cap, refusals')
            .gte('day', since).lte('day', day).order('refusals', { ascending: false }).limit(5000);
        if (error) return { since, error: error.message };
        const byRoute = new Map();
        for (const r of data || []) {
            const n = Number(r.refusals) || 0;
            if (n <= 0 || typeof r.route !== 'string') continue;
            const entry = byRoute.get(r.route) || { route: r.route, refusals: 0, days: new Set(), caps: [] };
            entry.refusals += n; entry.days.add(r.day);
            if (typeof r.cap === 'string' && !entry.caps.includes(r.cap)) entry.caps.push(r.cap);
            byRoute.set(r.route, entry);
        }
        const routes = [...byRoute.values()].map(r => ({ route: r.route, refusals: r.refusals, days: r.days.size, caps: r.caps.slice(0, 3) }))
            .sort((a, b) => b.days - a.days || b.refusals - a.refusals).slice(0, 15);
        return { since, route_count: byRoute.size, routes };
    } catch (err) { return { since: null, error: String(err?.message || err) }; }
}

export function limiterRefusalsTitle(l) {
    const top = (l.routes || [])[0];
    return `${Number(l.total).toLocaleString('en-US')} request${l.total === 1 ? ' was' : 's were'} refused for volume`
        + (top ? ` (most: ${top.route}, ${Number(top.refusals).toLocaleString('en-US')})` : '');
}

/** Attaches the day's refusals and raises one attention item when a single route is refusing a lot. */
export function addLimiterRefusalAttention(digest, refusals) {
    if (!digest) return;
    digest.limiter_refusals = refusals;
    const top = refusals && !refusals.error ? (refusals.routes || [])[0] : null;
    // A guess counter that could not be read ("unavailable:...") needs attention at one.
    const unreadable = refusals && !refusals.error && (refusals.routes || []).some(r => String(r.route).startsWith('unavailable:'));
    if (!top || (top.refusals < LIMITER_REFUSALS_ATTENTION_AT && !unreadable)) return;
    pushAttention(digest, {
        rule: 'limiter_refusals_high',
        severity: 'warning',
        status: 'not_picked_up',
        title: limiterRefusalsTitle(refusals),
        detail: refusals,
        dispatch: false,
    });
}

export function undeliveredTextsTitle(u) {
    const parts = Object.entries(u.by_code || {}).sort((a, b) => b[1] - a[1])
        .map(([code, n]) => `${n} ${SMS_ERROR_LABELS[code] || (code === 'none' ? 'no reason given' : `error ${code}`)}`);
    return `${u.total} text${u.total === 1 ? '' : 's'} did not reach the phone (${parts.join(', ')})`;
}

const VERIFIED_RECOVERY_SHA_RE = /^[0-9a-f]{7,40}$/i;

function twinMatchesOriginal(twin, original) {
    if (!twin || typeof twin !== 'object' || twin.status !== 'resolved') return false;
    const payload = twin.payload;
    if (!payload || typeof payload !== 'object') return false;
    if (original) {
        if (typeof original.event_key !== 'string' || !original.event_key.trim()) return false;
        if (twin.source !== original.source || twin.alertname !== original.alertname) return false;
        if (twin.event_key !== `${original.event_key}:resolved`) return false;
        if (payload.resolves !== original.event_key) return false;
        const lastFiringRaw = original.last_received_at || original.received_at;
        const resolvedRaw = payload.verified_recovery?.verified_at || payload.resolved_at || twin.received_at;
        const lastFiringMs = lastFiringRaw ? Date.parse(lastFiringRaw) : NaN;
        const resolvedMs = resolvedRaw ? Date.parse(resolvedRaw) : NaN;
        if (Number.isFinite(lastFiringMs) && Number.isFinite(resolvedMs) && resolvedMs < lastFiringMs) {
            return false;
        }
    }
    return true;
}

/**
 * Validate structured live-health recovery proof from a linked `:resolved`
 * operational alert twin. Fail-closed: only accepts health_verified === true
 * with a valid commit_sha (and matching source/alertname/event_key/resolves
 * linkage + chronological order when paired with the original firing row).
 */
export function extractVerifiedRecovery(twin, original = null) {
    if (!twinMatchesOriginal(twin, original)) return null;
    const vr = twin.payload?.verified_recovery;
    if (!vr || typeof vr !== 'object') return null;
    if (vr.health_verified !== true) return null;
    if (vr.health_commit_match !== undefined && vr.health_commit_match !== true) return null;
    if (vr.health_status !== undefined && vr.health_status !== 'ok') return null;
    const commitSha = typeof vr.commit_sha === 'string' ? vr.commit_sha.trim() : '';
    if (!VERIFIED_RECOVERY_SHA_RE.test(commitSha)) return null;
    return {
        commit_sha: commitSha,
        deployment_id: typeof vr.deployment_id === 'string' && vr.deployment_id.trim() ? vr.deployment_id.trim() : null,
        verified_at: typeof vr.verified_at === 'string' && vr.verified_at.trim() ? vr.verified_at.trim() : null,
        reference: `verified deploy ${commitSha}`,
    };
}

function indexResolvedTwins(resolvedTwins) {
    const byKey = new Map();
    for (const twin of resolvedTwins || []) {
        if (!twin || typeof twin !== 'object' || twin.status !== 'resolved') continue;
        if (typeof twin.source !== 'string' || typeof twin.event_key !== 'string') continue;
        const composite = `${twin.source}\0${twin.event_key}`;
        if (!byKey.has(composite)) byKey.set(composite, []);
        byKey.get(composite).push(twin);
    }
    return byKey;
}

function candidateTwinsFor(row, twinsByKey) {
    const list = [];
    if (row?.resolved_twin) list.push(row.resolved_twin);
    if (typeof row?.source === 'string' && typeof row?.event_key === 'string' && row.event_key.trim()) {
        const matched = twinsByKey.get(`${row.source}\0${row.event_key}:resolved`);
        if (matched) list.push(...matched);
    }
    return list;
}

/**
 * WHICH FIX CLOSED IT (Dan, 2026-11-07): each critical alert type in the
 * grouped "new this week or doubled" item lists how many of its own original
 * alert records are verified fixed and the fix that closed them, read from
 * the records themselves (investigation_status, investigation.fixing_pr) or
 * from a linked `:resolved` twin carrying `payload.verified_recovery` with
 * `health_verified === true` and a recorded `commit_sha`.
 * An unverified self-recovery is never shown as fixed: it stays in `recovered`
 * so the digest continues to say "cause not yet verified fixed".
 */
export function summarizeAlertFixes(sourceEvents, rows, resolvedTwins = []) {
    const byId = new Map((rows || []).map((r) => [String(r.id), r]));
    const twinsByKey = indexResolvedTwins(resolvedTwins);
    return (sourceEvents || []).map((g) => {
        const ids = Array.isArray(g.event_ids) ? g.event_ids.map(String) : [];
        const found = ids.map((id) => byId.get(id)).filter(Boolean);
        let verified = 0;
        let recovered = 0;
        const fixes = new Set();
        for (const r of found) {
            if (r.investigation_status === 'verified_fixed') {
                verified++;
                const pr = r.fixing_pr || r.investigation?.fixing_pr || null;
                if (pr) fixes.add(pr);
                continue;
            }
            const candidates = candidateTwinsFor(r, twinsByKey);
            let verifiedProof = null;
            let unverifiedTwin = false;
            for (const twin of candidates) {
                const proof = extractVerifiedRecovery(twin, r);
                if (proof) {
                    verifiedProof = proof;
                    break;
                }
                if (twinMatchesOriginal(twin, r)) unverifiedTwin = true;
            }
            if (verifiedProof) {
                verified++;
                fixes.add(verifiedProof.reference);
            } else if (unverifiedTwin) {
                recovered++;
            }
        }
        const summary = { alertname: g.alertname, total: ids.length, verified, fixes: [...fixes] };
        if (recovered) summary.recovered = recovered;
        return summary;
    });
}

async function loadResolvedTwins(sb, originalRows) {
    if (typeof sb?.from !== 'function' || !originalRows.length) return [];
    const twinKeys = [...new Set(originalRows
        .filter((r) => typeof r?.event_key === 'string' && r.event_key.trim())
        .map((r) => `${r.event_key}:resolved`))];
    if (!twinKeys.length) return [];
    const twins = [];
    for (let i = 0; i < twinKeys.length; i += 200) {
        try {
            const baseQuery = sb.from('operational_alert_events')
                .select('id, source, alertname, event_key, status, payload, received_at')
                .in('event_key', twinKeys.slice(i, i + 200));
            const filtered = typeof baseQuery?.eq === 'function' ? baseQuery.eq('status', 'resolved') : baseQuery;
            const { data, error } = await filtered;
            if (error) return [];
            for (const row of data || []) {
                if (row?.status === 'resolved') twins.push(row);
            }
        } catch {
            return [];
        }
    }
    return twins;
}

function reconcileRecoveredItemStatus(digest, item, { totalMembers, reviewedOrVerified, remainingRecovered, verifiedRefs }) {
    if (item.status !== 'recovered' || !verifiedRefs.length) return;
    const refsText = verifiedRefs.join('; ');
    if (remainingRecovered === 0 && totalMembers > 0 && reviewedOrVerified === totalMembers) {
        item.status = 'fixed';
        if (digest?.attention_status && typeof digest.attention_status === 'object') {
            digest.attention_status.recovered = Math.max(0, Number(digest.attention_status.recovered || 0) - 1);
            digest.attention_status.fixed = Number(digest.attention_status.fixed || 0) + 1;
        }
        item.resolution = `${reviewedOrVerified} of ${totalMembers} linked original alert records verified fixed (${refsText}); historical daily counts are retained.`;
    } else if (remainingRecovered > 0) {
        item.resolution = `${reviewedOrVerified} of ${totalMembers} linked original alert records are resolved or reviewed (${refsText}); ${remainingRecovered} recovered on their own, cause not yet verified fixed; historical daily counts are retained.`;
    }
}

function originalEventIds(values) {
    if (!Array.isArray(values) || values.some((id) => !/^[1-9]\d*$/.test(String(id)) || !Number.isSafeInteger(Number(id)))) return null;
    const ids = values.map((id) => String(Number(id)));
    return new Set(ids).size === ids.length ? ids.sort() : null;
}

/** Accept proof only for every exact original record in the displayed cohort. */
export function canonicalAlertFixes(sourceEvents, proof) {
    if (proof?.version !== 1 || proof.linkage_complete !== true || !Array.isArray(proof.groups)
        || proof.groups.length !== sourceEvents.length) return null;
    const byName = new Map(proof.groups.map((group) => [group?.alertname, group]));
    if (byName.size !== proof.groups.length || new Set(sourceEvents.map((g) => g.alertname)).size !== sourceEvents.length) return null;
    const result = [];
    const seenIds = new Set();
    for (const source of sourceEvents) {
        const group = byName.get(source.alertname);
        const ids = originalEventIds(source.event_ids);
        const groupIds = originalEventIds(group?.event_ids);
        if (!ids || !groupIds || JSON.stringify(ids) !== JSON.stringify(groupIds)
            || (source.expected_count != null && source.expected_count !== ids.length)
            || group.total !== ids.length || !Array.isArray(group.proofs)) return null;
        if (ids.some((id) => seenIds.has(id))) return null;
        ids.forEach((id) => seenIds.add(id));
        const proofIds = originalEventIds(group.proofs.map((row) => row?.event_id));
        if (!proofIds || JSON.stringify(ids) !== JSON.stringify(proofIds)) return null;
        let reviewed = 0;
        let verified = 0;
        let recovered = 0;
        let synthetic = 0;
        let reviewedSynthetic = 0;
        const syntheticReviews = new Set();
        const fixes = new Set();
        for (const row of group.proofs) {
            if (typeof row.reviewed !== 'boolean' || typeof row.verified !== 'boolean') return null;
            if (row.reviewed) reviewed++;
            if (row.kind === 'synthetic_drill') {
                // The canonical proof owns this classification. Alert names
                // alone never establish that an outage was an intentional test.
                if (row.verified || row.recovered === true) return null;
                synthetic++;
                if (row.reviewed) {
                    if (typeof row.reference !== 'string' || !row.reference.trim()) return null;
                    reviewedSynthetic++;
                    syntheticReviews.add(row.reference);
                }
                continue;
            }
            if (row.recovered === true && !row.reviewed && !row.verified
                && typeof row.recovery === 'string' && row.recovery.trim()) recovered++;
            if (row.verified) {
                if (!row.reviewed || typeof row.kind !== 'string' || !row.kind.trim()
                    || typeof row.reference !== 'string' || !row.reference.trim()) return null;
                verified++;
                fixes.add(row.reference);
            }
        }
        if (group.reviewed !== reviewed || group.verified !== verified || !Array.isArray(group.fixes)
            || group.fixes.some((fix) => typeof fix !== 'string')
            || JSON.stringify([...fixes].sort()) !== JSON.stringify([...new Set(group.fixes)].sort())) return null;
        const counts = { alertname: source.alertname, total: ids.length, verified, fixes: [...fixes] };
        if (recovered) counts.recovered = recovered;
        if (synthetic) {
            counts.synthetic = synthetic;
            counts.reviewed_synthetic = reviewedSynthetic;
            counts.synthetic_reviews = [...syntheticReviews];
        }
        result.push(counts);
    }
    return result;
}

async function enrichCanonicalRecoveredProofs(sb, digest, item, fixes) {
    const proofGroups = item?.canonical_alert_proof?.groups;
    if (!Array.isArray(proofGroups) || typeof sb?.from !== 'function') return fixes;
    const recoveredIds = [];
    for (const group of proofGroups) {
        for (const row of group?.proofs || []) {
            if (row?.kind !== 'synthetic_drill' && row?.recovered === true && !row?.reviewed && !row?.verified
                && typeof row?.recovery === 'string' && row.recovery.trim()) {
                recoveredIds.push(row.event_id);
            }
        }
    }
    if (!recoveredIds.length) return fixes;

    const origRows = [];
    for (let i = 0; i < recoveredIds.length; i += 200) {
        const { data, error } = await sb.from('operational_alert_events')
            .select('id, source, alertname, event_key, status, received_at, last_received_at')
            .in('id', recoveredIds.slice(i, i + 200));
        if (error) return fixes;
        for (const r of data || []) origRows.push(r);
    }
    if (!origRows.length) return fixes;

    const twins = await loadResolvedTwins(sb, origRows);
    if (!twins.length) return fixes;
    const twinsByKey = indexResolvedTwins(twins);

    const verifiedByEventId = new Map();
    for (const orig of origRows) {
        for (const twin of candidateTwinsFor(orig, twinsByKey)) {
            const proof = extractVerifiedRecovery(twin, orig);
            if (proof) {
                verifiedByEventId.set(String(orig.id), proof);
                break;
            }
        }
    }
    if (!verifiedByEventId.size) return fixes;

    const byAlertName = new Map(proofGroups.map((g) => [g.alertname, g]));
    let totalMembers = 0;
    let reviewedOrVerified = 0;
    let remainingRecovered = 0;
    const allVerifiedRefs = new Set();

    const updated = fixes.map((summary) => {
        const proofGroup = byAlertName.get(summary.alertname);
        if (!proofGroup) return summary;
        let verified = summary.verified;
        let recovered = summary.recovered || 0;
        const fixSet = new Set(summary.fixes || []);
        for (const row of proofGroup.proofs || []) {
            totalMembers++;
            const proof = verifiedByEventId.get(String(row.event_id));
            if (proof && row.recovered === true && !row.reviewed && !row.verified && row.kind !== 'synthetic_drill') {
                verified++;
                recovered = Math.max(0, recovered - 1);
                fixSet.add(proof.reference);
                allVerifiedRefs.add(proof.reference);
                reviewedOrVerified++;
            } else if (row.reviewed) {
                reviewedOrVerified++;
            } else if (row.recovered === true && !row.verified && row.kind !== 'synthetic_drill'
                && typeof row.recovery === 'string' && row.recovery.trim()) {
                remainingRecovered++;
            }
        }
        const next = { ...summary, verified, fixes: [...fixSet] };
        if (recovered > 0) next.recovered = recovered;
        else delete next.recovered;
        return next;
    });

    reconcileRecoveredItemStatus(digest, item, {
        totalMembers,
        reviewedOrVerified,
        remainingRecovered,
        verifiedRefs: [...allVerifiedRefs],
    });
    return updated;
}

export async function loadAlertFixes(sb, digest) {
    try {
        const item = (digest?.attention || []).find((it) => it.rule === 'critical_alert_rising');
        const groups = item?.detail?.source_events;
        if (!item || !Array.isArray(groups) || !groups.length) return;
        if (Object.hasOwn(item, 'canonical_alert_proof')) {
            const fixes = canonicalAlertFixes(groups, item.canonical_alert_proof);
            if (!fixes) {
                item.fixes = summarizeAlertFixes(groups, []);
                item.canonical_alert_proof_error = 'Original alert proof is incomplete or inconsistent.';
                return;
            }
            item.fixes = await enrichCanonicalRecoveredProofs(sb, digest, item, fixes);
            return;
        }
        const ids = [...new Set(groups.flatMap((g) => (Array.isArray(g.event_ids) ? g.event_ids : [])))];
        const rows = [];
        for (let i = 0; i < ids.length; i += 200) {
            const { data, error } = await sb.from('operational_alert_events')
                .select('id, source, alertname, event_key, status, investigation_status, investigation, received_at, last_received_at')
                .in('id', ids.slice(i, i + 200));
            if (error) return;
            for (const r of data || []) {
                rows.push({
                    id: r.id,
                    source: r.source || null,
                    alertname: r.alertname || null,
                    event_key: r.event_key || null,
                    status: r.status || null,
                    investigation_status: r.investigation_status,
                    fixing_pr: r.investigation?.fixing_pr || null,
                    received_at: r.received_at || null,
                    last_received_at: r.last_received_at || null,
                });
            }
        }
        const lookupCandidates = rows.filter((r) => r.investigation_status !== 'verified_fixed'
            && typeof r.source === 'string' && r.source.trim()
            && typeof r.event_key === 'string' && r.event_key.trim());
        const twins = lookupCandidates.length ? await loadResolvedTwins(sb, lookupCandidates) : [];
        item.fixes = summarizeAlertFixes(groups, rows, twins);
        if (item.status === 'recovered' && twins.length) {
            const totalMembers = item.fixes.reduce((sum, g) => sum + (g.total || 0), 0);
            const reviewedOrVerified = item.fixes.reduce((sum, g) => sum + (g.verified || 0), 0);
            const remainingRecovered = item.fixes.reduce((sum, g) => sum + (g.recovered || 0), 0);
            const verifiedRefs = [...new Set(item.fixes.flatMap((g) => g.fixes || []))];
            reconcileRecoveredItemStatus(digest, item, {
                totalMembers,
                reviewedOrVerified,
                remainingRecovered,
                verifiedRefs,
            });
        }
    } catch { /* the digest never fails on this annotation */ }
}

export async function loadWeeklySummary(sb, day) {
    try {
        if (!sb?.from || !day) return null;
        const toTs = Date.parse(`${day}T00:00:00.000Z`);
        if (Number.isNaN(toTs)) return null;
        const from = new Date(toTs - 6 * 86400000).toISOString().slice(0, 10);
        const { data, error } = await sb.from('sp_daily_metrics')
            .select('day, metrics').gte('day', from).lte('day', day).limit(7);
        if (error || !Array.isArray(data) || !data.length) return null;
        const sum = (fn) => data.reduce((acc, r) => acc + (Number(fn(r.metrics || {})) || 0), 0);
        return {
            from,
            to: day,
            revenue_usd: sum((m) => m?.sales?.revenue_usd),
            cash_rake: sum((m) => m?.money?.cash_rake),
            tournament_rake: sum((m) => m?.money?.tournament_rake),
            rakeback_paid: sum((m) => m?.money?.rakeback_paid),
            signups: sum((m) => m?.growth?.signups),
            hands: sum((m) => m?.play?.hands),
            diamonds_given: sum((m) => m?.diamonds?.given_out),
            diamonds_taken: sum((m) => m?.diamonds?.taken_in),
            minted: sum((m) => m?.money?.minted),
            burned: sum((m) => m?.money?.burned),
        };
    } catch {
        return null;
    }
}

/**
 * Tour schedule sources (2026-11-20). Since World Hub #2900 one failing tour
 * site no longer fails the collector run (scripts/tour_stealth_scraper.py);
 * the failure is recorded only on its public.tour_source_registry row:
 * scrape_status 'error', last_successful_scrape left at the last good run.
 * This is the reader for that record, so a site broken for weeks is a Needs
 * Your Attention item instead of a silent row.
 *
 * Selection rule (pinned by __tests__/daily-digest-tour-sources.test.mjs):
 *   - only active rows (is_active true);
 *   - manual sources are skipped exactly as load_tours skips them
 *     (scrape_method 'manual', case and spaces ignored); they are never scraped;
 *   - a row is stale when last_successful_scrape is null or more than
 *     TOUR_STALE_DAYS old;
 *   - a 'pending' row (between seasons, dates not yet published) is not a
 *     failure: the collector reached and verified the page but deliberately
 *     does not stamp success. It is listed only if the collector itself has
 *     not checked it in TOUR_STALE_DAYS (last_checked_at null or older),
 *     because then "pending" is an old answer, not a current one.
 */
export const TOUR_STALE_DAYS = 7;
const DAY_MS = 86400000;

function daysSince(iso, nowMs) {
    if (!iso) return null;
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return null;
    return Math.max(0, Math.floor((nowMs - t) / DAY_MS));
}

export function isManualTourSource(row) {
    return String(row?.scrape_method || '').trim().toLowerCase() === 'manual';
}

export function selectStaleTourSources(rows, nowMs = Date.now(), staleDays = TOUR_STALE_DAYS) {
    const out = [];
    for (const r of rows || []) {
        if (!r || r.is_active !== true || isManualTourSource(r)) continue;
        const status = String(r.scrape_status || '').trim().toLowerCase() || 'unknown';
        const sinceSuccess = daysSince(r.last_successful_scrape, nowMs);
        const sinceCheck = daysSince(r.last_checked_at, nowMs);
        let reason = null;
        if (status === 'pending') {
            if (sinceCheck === null || sinceCheck > staleDays) reason = 'not_checked';
        } else if (sinceSuccess === null || sinceSuccess > staleDays) {
            reason = 'stale_success';
        }
        if (!reason) continue;
        out.push({
            tour_code: String(r.tour_code || '').trim().toUpperCase(),
            tour_name: r.tour_name || r.tour_code || '',
            scrape_status: status,
            days_since_success: sinceSuccess,
            days_since_check: sinceCheck,
            reason,
        });
    }
    // Longest broken first; never-succeeded (null) leads.
    return out.sort((a, b) => (b.days_since_success ?? Infinity) - (a.days_since_success ?? Infinity)
        || a.tour_code.localeCompare(b.tour_code));
}

export async function loadTourSourceHealth(sb, nowMs = Date.now()) {
    try {
        const { data, error } = await sb.from('tour_source_registry')
            .select('tour_code, tour_name, scrape_method, scrape_status, is_active, last_successful_scrape, last_checked_at')
            .eq('is_active', true)
            .limit(1000);
        if (error) return { error: error.message };
        if (!Array.isArray(data)) return { error: 'Registry returned no rows array' };
        const scraped = data.filter((r) => r?.is_active === true && !isManualTourSource(r));
        return {
            stale_days: TOUR_STALE_DAYS,
            active: scraped.length,
            manual: data.length - scraped.length,
            stale: selectStaleTourSources(data, nowMs),
        };
    } catch (err) {
        return { error: String(err?.message || err) };
    }
}

function tourDaysText(s) {
    if (s.reason === 'not_checked') return s.days_since_check === null ? 'never checked' : `not checked in ${s.days_since_check} days`;
    return s.days_since_success === null ? 'never succeeded' : `${s.days_since_success} days`;
}

/** One Needs Your Attention line naming every stale tour source. */
export function tourSourcesStaleTitle(h) {
    const stale = Array.isArray(h?.stale) ? h.stale : [];
    const n = stale.length;
    const names = stale.slice(0, 6).map((s) => `${s.tour_code} ${tourDaysText(s)}, ${s.scrape_status}`);
    return `${n} tour schedule source${n === 1 ? ' has' : 's have'} not scraped successfully in over ${h.stale_days || TOUR_STALE_DAYS} days (${names.join('; ')}${n > 6 ? '; more in the card' : ''})`;
}

/** Append a Needs Your Attention item and keep attention_status counts synchronized. */
export function pushAttention(digest, item) {
    if (!digest || !item) return;
    digest.attention = Array.isArray(digest.attention) ? digest.attention : [];
    digest.attention.push(item);
    if (!digest.attention_status || typeof digest.attention_status !== 'object') {
        digest.attention_status = Object.fromEntries(Object.keys(ATTENTION_STATUS_LABELS).map((status) => [status, 0]));
    }
    const bucket = Object.hasOwn(ATTENTION_STATUS_LABELS, item.status)
        ? item.status
        : 'not_picked_up';
    digest.attention_status[bucket] = Number(digest.attention_status[bucket] || 0) + 1;
}

/** Adds the tour source item to Needs Your Attention, counted like the others. */
export function addTourSourceAttention(digest, health) {
    if (!digest) return;
    digest.tour_sources = health;
    let item = null;
    if (!health || health.error) {
        item = { rule: 'tour_sources_unreadable', severity: 'warning', status: 'not_picked_up',
            title: 'Tour schedule source health could not be read (tour_source_registry)',
            detail: { error: health?.error || 'Report unavailable' }, dispatch: false };
    } else if (health.stale.length) {
        item = { rule: 'tour_sources_stale', severity: 'warning', status: 'not_picked_up',
            title: tourSourcesStaleTitle(health), detail: { stale: health.stale }, dispatch: false };
    }
    if (!item) return;
    pushAttention(digest, item);
}

/**
 * Non-blocking, fail-safe Growth Lead Engine & 60-Day Pre-Season Anniversary
 * queue summary for the Daily Operations Digest. Never throws; returns empty
 * defaults on mock or partial Supabase clients so existing digest unit tests
 * stay 100% deterministic.
 */
export async function loadGrowthPreSeasonAndDemand(sb, day) {
    const empty = {
        upcomingCharityReminders: [],
        readyVenueClaims: [],
        capturedToday: 0,
        convertedToday: 0,
        creatorPartners: [],
        roiConversions: {
            capturedToday: 0,
            step2Today: 0,
            convertedToday: 0,
            creatorPartnersTotal: 0,
            creatorReferredPlayers: 0,
        },
    };
    try {
        if (!sb || typeof sb.from !== 'function' || typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
            return empty;
        }
        const bounds = chicagoDayIsoBounds(day);
        if (!bounds) return empty;
        const { fromIso, toIso } = bounds;
        const horizonDate = new Date(Date.parse(fromIso) + 14 * DAY_MS).toISOString().slice(0, 10);

        let upcomingCharityReminders = [];
        try {
            const q1 = sb
                .from('growth_social_leads')
                .select('id, ref_code, vertical, platform, author_handle, city, state, event_month, next_anniversary_remind_at, whale_score')
                .gte('next_anniversary_remind_at', day)
                .lte('next_anniversary_remind_at', horizonDate)
                // in-list: bounded 3 actionable outreach statuses
                .in('status', ['found', 'messaged', 'clicked'])
                .order('whale_score', { ascending: false })
                .limit(15);
            const res1 = await q1;
            if (!res1?.error && Array.isArray(res1?.data)) {
                upcomingCharityReminders = res1.data;
            }
        } catch {
            upcomingCharityReminders = [];
        }

        let readyVenueClaims = [];
        try {
            const q2 = sb
                .from('growth_venue_demand')
                .select('venue_key, venue_slug, venue_name, city, state, player_request_count, last_requested_at')
                .eq('claim_alert_ready', true)
                .order('player_request_count', { ascending: false })
                .limit(15);
            const res2 = await q2;
            if (!res2?.error && Array.isArray(res2?.data)) {
                readyVenueClaims = res2.data;
            }
        } catch {
            readyVenueClaims = [];
        }

        let capturedToday = 0;
        try {
            const q3 = sb
                .from('growth_captured_leads')
                .select('id', { count: 'exact', head: true })
                .gte('created_at', fromIso)
                .lt('created_at', toIso);
            const res3 = await q3;
            if (!res3?.error) {
                if (Number.isFinite(Number(res3?.count))) {
                    capturedToday = Math.max(0, Math.floor(Number(res3.count)));
                } else if (Array.isArray(res3?.data)) {
                    capturedToday = res3.data.length;
                }
            }
        } catch {
            capturedToday = 0;
        }

        let step2Today = 0;
        let convertedToday = 0;
        try {
            const [s2Res, convRes] = await Promise.all([
                Promise.resolve()
                    .then(() =>
                        sb
                            .from('growth_captured_leads')
                            .select('id', { count: 'exact', head: true })
                            .eq('step_completed', 2)
                            .gte('created_at', fromIso)
                            .lt('created_at', toIso)
                    )
                    .catch(() => ({ count: 0, error: null })),
                Promise.resolve()
                    .then(() =>
                        sb
                            .from('growth_captured_leads')
                            .select('id', { count: 'exact', head: true })
                            .gte('converted_at', fromIso)
                            .lt('converted_at', toIso)
                    )
                    .catch(() => ({ count: 0, error: null })),
            ]);
            if (!s2Res?.error && Number.isFinite(Number(s2Res?.count))) {
                step2Today = Math.max(0, Math.floor(Number(s2Res.count)));
            }
            if (!convRes?.error && Number.isFinite(Number(convRes?.count))) {
                convertedToday = Math.max(0, Math.floor(Number(convRes.count)));
            }
        } catch {
            step2Today = 0;
            convertedToday = 0;
        }

        let creatorPartners = [];
        try {
            const qCreators = sb
                .from('growth_dealer_ambassadors')
                .select('id, dealer_code, display_name, referred_hosts_count, referred_players_count, referred_clubs_count')
                .like('dealer_code', 'CREATOR-%')
                .order('referred_players_count', { ascending: false })
                .limit(10);
            const resCreators = await qCreators;
            if (!resCreators?.error && Array.isArray(resCreators?.data)) {
                creatorPartners = resCreators.data.map((r) => ({
                    id: r.id,
                    creator_code: r.dealer_code,
                    display_name: r.display_name,
                    referred_hosts_count: Number(r.referred_hosts_count || 0),
                    referred_players_count: Number(r.referred_players_count || 0),
                    referred_clubs_count: Number(r.referred_clubs_count || 0),
                }));
            }
        } catch {
            creatorPartners = [];
        }

        const creatorReferredPlayers = creatorPartners.reduce(
            (sum, c) => sum + Number(c.referred_players_count || 0),
            0
        );

        return {
            upcomingCharityReminders,
            readyVenueClaims,
            capturedToday,
            convertedToday,
            creatorPartners,
            roiConversions: {
                capturedToday,
                step2Today,
                convertedToday,
                creatorPartnersTotal: creatorPartners.length,
                creatorReferredPlayers,
            },
        };
    } catch {
        return empty;
    }
}

export async function loadAcademyReminder(sb, nowMs = Date.now()) {
    try {
        if (!sb?.from) return null;
        const now = new Date(nowMs);
        const nowIso = now.toISOString();
        const parts = Object.fromEntries(
            new Intl.DateTimeFormat('en-US', {
                timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
            }).formatToParts(now).map((p) => [p.type, p.value]),
        );
        const todayIso = `${parts.year}-${parts.month}-${parts.day}`;
        const yDate = new Date(`${todayIso}T12:00:00Z`);
        yDate.setUTCDate(yDate.getUTCDate() - 1);
        const yesterdayIso = yDate.toISOString().slice(0, 10);

        const [streakRes, dueRes] = await Promise.all([
            sb.from('academy_enrollments')
                .select('user_id, streak_days')
                .gte('streak_days', 1)
                .eq('last_activity_date', yesterdayIso)
                .limit(500),
            sb.from('academy_review_queue')
                .select('user_id')
                .is('mastered_at', null)
                .lte('next_review_at', nowIso)
                .limit(500),
        ]);

        const streakRows = !streakRes?.error && Array.isArray(streakRes?.data) ? streakRes.data : [];
        const dueRows = !dueRes?.error && Array.isArray(dueRes?.data) ? dueRes.data : [];
        const streakAtRiskCount = new Set(streakRows.map((r) => r?.user_id).filter(Boolean)).size;
        const dueReviewCount = dueRows.length;
        const dueLearnerCount = new Set(dueRows.map((r) => r?.user_id).filter(Boolean)).size;

        if (streakAtRiskCount === 0 && dueReviewCount === 0) return null;
        return {
            streakAtRiskCount,
            dueReviewCount,
            dueLearnerCount,
            href: '/hub/training/academy',
        };
    } catch {
        return null;
    }
}

export const ACADEMY_SCORECARD_WINDOW_DAYS = 7;
export const ACADEMY_SCORECARD_TIMEOUT_MS = 5000;
export const ACADEMY_SCORECARD_FIRST_LESSON_ID = FIRST_LESSON_ID;
export const ACADEMY_SCORECARD_FIRST_SEAT_EVENT = 'first_seat_pressed';

function wholeCount(value) {
    const n = Math.floor(Number(value));
    return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Rolling 7-day Poker Academy funnel scorecard for the existing Morning Digest.
 * Strictly read-only, head-only exact counts (zero PII, zero row payloads) from
 * academy_enrollments and academy_funnel_events, bounded by a short timeout and
 * fail-soft error handling so a slow or missing Academy table never fails the
 * digest.
 */
export async function loadAcademyScorecard(sb, day, { timeoutMs = ACADEMY_SCORECARD_TIMEOUT_MS } = {}) {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
        return { day: day || null, window_days: ACADEMY_SCORECARD_WINDOW_DAYS, error: 'Invalid digest day' };
    }
    const toTs = Date.parse(`${day}T00:00:00.000Z`);
    if (Number.isNaN(toTs) || new Date(toTs).toISOString().slice(0, 10) !== day) {
        return { day, window_days: ACADEMY_SCORECARD_WINDOW_DAYS, error: 'Invalid digest day' };
    }
    const from = new Date(toTs - (ACADEMY_SCORECARD_WINDOW_DAYS - 1) * DAY_MS).toISOString().slice(0, 10);
    const fromIso = `${from}T00:00:00.000Z`;
    const toIso = new Date(toTs + DAY_MS).toISOString();

    if (!sb || typeof sb.from !== 'function') {
        return { day, from, to: day, window_days: ACADEMY_SCORECARD_WINDOW_DAYS, error: 'Database client unavailable' };
    }

    const boundedTimeout = Math.max(50, Math.floor(Number(timeoutMs) || ACADEMY_SCORECARD_TIMEOUT_MS));
    let timer = null;
    try {
        const queries = Promise.all([
            sb.from('academy_enrollments')
                .select('user_id', { count: 'exact', head: true })
                .gte('started_at', fromIso)
                .lt('started_at', toIso),
            sb.from('academy_funnel_events')
                .select('id', { count: 'exact', head: true })
                .eq('event_type', 'lesson_view')
                .eq('lesson_id', ACADEMY_SCORECARD_FIRST_LESSON_ID)
                .gte('created_at', fromIso)
                .lt('created_at', toIso),
            sb.from('academy_enrollments')
                .select('user_id', { count: 'exact', head: true })
                .gte('graduated_at', fromIso)
                .lt('graduated_at', toIso),
            sb.from('academy_funnel_events')
                .select('id', { count: 'exact', head: true })
                .eq('event_type', ACADEMY_SCORECARD_FIRST_SEAT_EVENT)
                .gte('created_at', fromIso)
                .lt('created_at', toIso),
        ]);
        // Prevent unhandled rejection if the timeout fires before a late query rejects.
        queries.catch(() => null);

        const timeout = new Promise((resolve) => {
            timer = setTimeout(() => resolve({ __timedOut: true }), boundedTimeout);
            if (typeof timer?.unref === 'function') timer.unref();
        });

        const settled = await Promise.race([queries, timeout]);
        if (settled && settled.__timedOut) {
            return {
                day,
                from,
                to: day,
                window_days: ACADEMY_SCORECARD_WINDOW_DAYS,
                error: `Timed out after ${boundedTimeout}ms`,
            };
        }

        const [enrolledRes, startedRes, graduatedRes, firstTableRes] = Array.isArray(settled) ? settled : [];
        const results = [enrolledRes, startedRes, graduatedRes, firstTableRes];
        if (results.some((r) => !r || typeof r !== 'object')) {
            return {
                day,
                from,
                to: day,
                window_days: ACADEMY_SCORECARD_WINDOW_DAYS,
                error: 'Incomplete scorecard response',
            };
        }
        const failed = results.find((r) => r.error);
        if (failed) {
            return {
                day,
                from,
                to: day,
                window_days: ACADEMY_SCORECARD_WINDOW_DAYS,
                error: String(failed.error?.message || failed.error).slice(0, 200),
            };
        }

        return {
            day,
            from,
            to: day,
            window_days: ACADEMY_SCORECARD_WINDOW_DAYS,
            enrolled: wholeCount(enrolledRes.count),
            started_lesson_1: wholeCount(startedRes.count),
            graduated: wholeCount(graduatedRes.count),
            first_table: wholeCount(firstTableRes.count),
        };
    } catch (err) {
        return {
            day,
            from,
            to: day,
            window_days: ACADEMY_SCORECARD_WINDOW_DAYS,
            error: String(err?.message || err).slice(0, 200),
        };
    } finally {
        if (timer !== null) clearTimeout(timer);
    }
}

/** Time the report loads may keep retrying, out of the route's 300 s. */
const REPORT_BUDGET_MS = 150000;

/**
 * VIP Promo Award Reconciliation (2026-12-15): checks vip_signup_promo_awards
 * and vip_renewal_promo_awards over the trailing 48 hours for any failed award
 * rows so a failed grant surfaces in Needs Your Attention. Never throws.
 */
export async function loadVipPromoReconciliation(sb, day) {
    const until = Date.now();
    const since = new Date(until - 48 * 60 * 60 * 1000).toISOString();
    const signal = AbortSignal.timeout(8000);
    // The provider can return fewer rows than requested. Page by the unique
    // invoice ID and verify coverage against the count for each remaining page.
    // Preserve readable evidence if one journal fails or exceeds the budget.
    async function journal(table, fields) {
        const rows = [];
        try {
            let cursor;
            for (let page = 0; page < 20; page++) {
                let request = sb.from(table).select('stripe_invoice_id,reversed_at,' + fields, { count: 'exact' })
                    .gte('created_at', since).lt('created_at', new Date(until).toISOString())
                    .order('stripe_invoice_id', { ascending: true }).limit(200);
                if (cursor) request = request.gt('stripe_invoice_id', cursor);
                const { data, error, count } = await request.abortSignal(signal);
                if (error || !Array.isArray(data) || !Number.isSafeInteger(count) || count < data.length) break;
                rows.push(...data);
                if (data.length === count) return { rows, complete: true };
                const next = data.at(-1)?.stripe_invoice_id;
                if (!next || next === cursor) break;
                cursor = next;
            }
        } catch { /* Never forward raw database errors into an operator email. */ }
        return { rows, complete: false };
    }
    const signup = await journal('vip_signup_promo_awards', 'diamonds_status,chips_status,diamonds,chips_detail');
    const renewal = await journal('vip_renewal_promo_awards', 'status,diamonds,chips');
    const summary = summarizeFailedVipPromoAwards({ signupAwards: signup.rows, renewalAwards: renewal.rows });
    const partial = !signup.complete || !renewal.complete;
    return { day, ...summary, partial, ok: !partial && summary.ok };
}

/**
 * Loads the day's data once. The three reads are heavy, so the two reports
 * run after the main digest instead of racing it (and each other) for the
 * same database, and the caller loads once however many admins get the email.
 */
export async function loadDigestData(sb, day, { withCosts = true, dispatch = true, retry = {} } = {}) {
    const budget = retry.budget || { deadline: Date.now() + REPORT_BUDGET_MS };
    const withBudget = { ...retry, budget };
    const { data: digest, error } = await rpcWithRetry(sb, 'fn_sp_daily_digest', { p_day: day, p_dispatch: dispatch }, withBudget);
    if (error) throw new Error(`fn_sp_daily_digest: ${error.message}`);
    const playerTotals = await loadPlayerTotals(sb, day, withBudget);
    const spinsSpend = await loadSpinsSpend(sb, day, withBudget);
    const signups = await loadSignups(sb, day, withBudget);
    const freeBuyFunding = await loadFreeBuyFunding(sb, day, withBudget);
    const houseFigures = await loadHouseFigures(sb, day, withBudget);
    const dailyResults = await loadDailyResults(sb, day, withBudget);
    const promoChips = await loadPromoChips(sb, day, withBudget);
    const rakebackInvoices = await loadRakebackInvoices(sb, day, withBudget);
    const trivia = await loadTrivia(sb, day, withBudget);
    const homeGames = await loadHomeGames(sb, day, withBudget);
    const invitations = await loadInvitations(sb, day, withBudget);
    const pokerNearMeWeek = await loadPokerNearMeWeek(sb, withBudget);
    const hubStuck = await loadHubStuck(sb, day);
    const searchGrowth = await loadSearchGrowth(sb, day);
    if (digest && playerTotals) digest.player_totals = playerTotals;
    if (digest) digest.promo_chips = promoChips;
    if (digest) digest.spins_spend = spinsSpend;
    if (digest) digest.signups = signups;
    if (digest) digest.free_buy_funding = freeBuyFunding;
    if (digest) digest.house_figures = houseFigures;
    if (digest) digest.daily_results = dailyResults;
    if (digest) digest.trivia = trivia;
    if (digest) digest.home_games = homeGames;
    if (digest) digest.organizer_invitations = invitations;
    if (digest) digest.poker_near_me_week = pokerNearMeWeek;
    if (digest) digest.hub_stuck = hubStuck;
    if (digest && searchGrowth) digest.search_growth = searchGrowth;
    // Promo rule violations (Dan 2026-11-14): the database refuses them, so one
    // here means a guard was bypassed; it leads the email, not the card.
    if (digest && promoChips && !promoChips.error && Number(promoChips.violation_count) > 0) {
        pushAttention(digest, { rule: 'promo_rule_violation', severity: 'critical', status: 'not_picked_up',
            title: promoViolationTitle(promoChips), detail: promoChips.violations, dispatch: false });
    }
    if (digest && (dailyResults?.error || dailyResults?.reconciliation?.status !== 'balanced')) {
        pushAttention(digest, { rule: 'daily_chip_reconciliation', severity: 'critical', status: 'not_picked_up',
            title: !dailyResults?.error && dailyResults?.reconciliation?.status === 'discrepancy'
                ? 'Daily chip reconciliation has discrepancies; see Daily Update'
                : 'Daily chip reconciliation could not be verified', dispatch: false });
    }
    // The Free Buy funding watch already raised a Production Alert for each
    // event; this is the same fact in the morning email, so it is not sent again.
    if (digest && freeBuyFunding && !freeBuyFunding.error
        && (Number(freeBuyFunding.over) || 0) + (Number(freeBuyFunding.under) || 0) > 0) {
        pushAttention(digest, {
            rule: 'free_buy_funding_off',
            severity: 'critical',
            status: 'tracked',
            title: fundingOffTitle(freeBuyFunding),
            detail: { over: freeBuyFunding.over, under: freeBuyFunding.under, off: freeBuyFunding.off },
            dispatch: false,
        });
    }
    // The Midway Union promo wallet funds the welcome-back chips. At or under
    // the owner's line (sp_digest_settings promo_wallet_low_chips) it is a
    // Needs Your Attention item, not a number buried in a card.
    const pw = signups && !signups.error && signups.promo_wallet;
    if (digest && pw && pw.low) {
        pushAttention(digest, {
            rule: 'promo_wallet_low',
            severity: 'warning',
            status: 'not_picked_up',
            title: `Midway Union promo wallet is down to ${Number(pw.balance).toLocaleString('en-US')} chips (${Number(pw.awards_left_at_amount || 0).toLocaleString('en-US')} welcome-back awards left; the line is ${Number(pw.low_threshold).toLocaleString('en-US')})`,
            detail: pw,
            dispatch: false,
        });
    }
    await loadAlertFixes(sb, digest);
    if (digest && !digest.alert_recurrence_7d) {
        const recurrenceRollup = await loadAlertRecurrenceRollup(sb, day);
        if (recurrenceRollup) applyAlertRecurrenceEscalation(digest, recurrenceRollup, pushAttention);
    }
    if (digest && !digest.week) {
        digest.week = await loadWeeklySummary(sb, day);
    }
    addLimiterRefusalAttention(digest, await loadLimiterRefusals(sb, day));
    const undelivered = await loadUndeliveredTexts(sb, day);
    if (digest) digest.undelivered_texts = undelivered;
    if (digest && undelivered && !undelivered.error && undelivered.total > 0) {
        pushAttention(digest, {
            rule: 'texts_not_delivered',
            severity: 'warning',
            status: 'not_picked_up',
            title: undeliveredTextsTitle(undelivered),
            detail: undelivered,
            dispatch: false,
        });
    }
    const commanderFailedSaves = await loadCommanderFailedSaves(sb, day);
    if (digest) digest.commander_failed_saves = commanderFailedSaves;
    if (digest && commanderFailedSaves && !commanderFailedSaves.error && commanderFailedSaves.total > 0) {
        pushAttention(digest, {
            rule: 'commander_saves_failed',
            severity: 'warning',
            status: 'not_picked_up',
            title: commanderFailedSavesTitle(commanderFailedSaves),
            detail: commanderFailedSaves,
            dispatch: false,
        });
    }
    const commanderRoomHealth = await loadCommanderRoomHealth(sb);
    if (digest) digest.commander_room_health = commanderRoomHealth;
    if (digest && commanderRoomHealth && !commanderRoomHealth.error && commanderRoomHealth.total > 0) {
        pushAttention(digest, {
            rule: 'commander_room_health',
            severity: 'warning',
            status: 'not_picked_up',
            title: commanderRoomHealthTitle(commanderRoomHealth),
            detail: commanderRoomHealth,
            dispatch: false,
        });
    }
    if (digest) addRakebackInvoiceAttention(digest, rakebackInvoices);
    if (digest) addTourSourceAttention(digest, await loadTourSourceHealth(sb));
    const vipPromoRecon = await loadVipPromoReconciliation(sb, day);
    if (digest) digest.vip_promo_reconciliation = vipPromoRecon;
    if (digest && vipPromoRecon.partial) {
        pushAttention(digest, {
            rule: 'vip_promo_reconciliation_incomplete',
            severity: 'warning',
            status: 'not_picked_up',
            title: 'VIP reward checks were incomplete for the last 48 hours. Review payments in VIP Operations.',
            dispatch: false,
        });
    }
    if (digest && vipPromoRecon.failedTotal > 0) {
        pushAttention(digest, {
            rule: 'vip_promo_award_failed',
            severity: 'warning',
            status: 'not_picked_up',
            title: `${vipPromoRecon.partial ? 'At least ' : ''}${vipPromoRecon.failedTotal} VIP promo award(s) failed in the last 48 hours (${vipPromoRecon.failedSignup.length} signup, ${vipPromoRecon.failedRenewal.length} renewal)`,
            detail: { failedTotal: vipPromoRecon.failedTotal, partial: vipPromoRecon.partial },
            dispatch: false,
        });
    }
    if (digest && !digest.academyReminder) {
        const academyReminder = await loadAcademyReminder(sb);
        if (academyReminder) digest.academyReminder = academyReminder;
    }
    if (digest && !digest.academy_scorecard) {
        digest.academy_scorecard = await loadAcademyScorecard(sb, day);
    }
    if (digest && !digest.growth_lead_engine) {
        const growthLeadSummary = await loadGrowthPreSeasonAndDemand(sb, day);
        if (
            growthLeadSummary.capturedToday > 0 ||
            growthLeadSummary.convertedToday > 0 ||
            growthLeadSummary.creatorPartners.length > 0 ||
            growthLeadSummary.upcomingCharityReminders.length > 0 ||
            growthLeadSummary.readyVenueClaims.length > 0
        ) {
            digest.growth_lead_engine = growthLeadSummary;
        }
    }
    if (digest && !digest.kings_club_ad_offers) {
        try {
            const bounds = chicagoDayIsoBounds(day);
            const dayStart = bounds ? bounds.fromIso : `${day}T00:00:00.000Z`;
            const dayEnd = bounds ? bounds.toIso : `${day}T23:59:59.999Z`;
            const [{ data: offerRows }, { data: unionWallet }] = await Promise.all([
                sb
                    .from('club_invite_promo_offers')
                    .select('offer_type, status, claimed_at, created_at')
                    .gte('created_at', new Date(Date.parse(dayStart) - 7 * 24 * 60 * 60 * 1000).toISOString())
                    .limit(500),
                sb
                    .from('union_wallets')
                    .select('promo_wallet')
                    .eq('union_id', 'fade0000-0000-0000-0000-000000000001')
                    .maybeSingle(),
            ]);
            const rows = Array.isArray(offerRows) ? offerRows : [];
            const paidToday = rows.filter((r) => r.status === 'auto_issued' && r.claimed_at && r.claimed_at >= dayStart && r.claimed_at < dayEnd);
            const paidChips25 = paidToday.filter((r) => r.offer_type === 'chips25').length;
            const paidTicket35 = paidToday.filter((r) => r.offer_type === 'ticket35').length;
            const pendingTotal = rows.filter((r) => r.status === 'pending').length;
            const manualReview = rows.filter((r) => r.status === 'manual_review').length;
            if (paidToday.length > 0 || manualReview > 0) {
                digest.kings_club_ad_offers = {
                    day,
                    paid_total: paidToday.length,
                    paid_chips25: paidChips25,
                    paid_ticket35: paidTicket35,
                    pending_total: pendingTotal,
                    manual_review: manualReview,
                    promo_wallet: unionWallet?.promo_wallet != null ? Math.floor(Number(unionWallet.promo_wallet)) : null,
                };
            }
        } catch { /* non-blocking digest summary */ }
    }
    if (digest && !digest.meta_ad_creative_roi) {
        try {
            const { buildAdIdRoiLeaderboard, detectUnmappedMetaAdIds, loadAutoInferredMetaAdMappings } = await import('../meta/adCreativeRoi.mjs');
            const [leaderboard, unmapped, autoInferred] = await Promise.all([
                buildAdIdRoiLeaderboard(sb, { windowDays: 14 }),
                detectUnmappedMetaAdIds(sb, { windowDays: 14 }),
                loadAutoInferredMetaAdMappings(sb, { windowDays: 7, hydrate: Boolean(dispatch) }),
            ]);
            if (Array.isArray(leaderboard) && leaderboard.length > 0) {
                digest.meta_ad_creative_roi = {
                    window_days: 14,
                    top: leaderboard.slice(0, 5),
                    unmapped_ad_ids: Array.isArray(unmapped) ? unmapped.slice(0, 5) : [],
                };
            }
            if (Array.isArray(autoInferred) && autoInferred.length > 0) {
                // Quiet informational review queue (NOT a Needs Your Attention alert):
                // operators can confirm or override auto_inferred mappings to source='operator'.
                digest.meta_auto_inferred_mappings = {
                    window_days: 7,
                    items: autoInferred.slice(0, 20),
                };
            }
            if (Array.isArray(unmapped) && unmapped.length > 0) {
                const sample = unmapped.slice(0, 3).map((u) => u.adName || u.adId).join(', ');
                pushAttention(digest, {
                    rule: 'meta_unmapped_ad_ids',
                    severity: 'warning',
                    status: 'not_picked_up',
                    title: `${unmapped.length} Meta ad creative${unmapped.length === 1 ? ' is' : 's are'} not explicitly mapped in club_invite_ad_offer_map (${sample})`,
                    detail: { unmapped },
                    dispatch: false,
                });
            }
        } catch { /* non-blocking ad creative ROI digest summary */ }
    }
    if (digest && !digest.independent_signups) {
        try {
            const { loadOwnerEodSignupSummary } = await import('../acquisition/ownerEndOfDaySignupSummary.mjs');
            const summary = await loadOwnerEodSignupSummary(sb, day);
            if (summary && typeof summary.totalSignups === 'number') {
                digest.independent_signups = {
                    day,
                    total_signups: summary.totalSignups,
                    kings_club_count: summary.kingsClubCount,
                    non_kings_club_count: summary.nonKingsClubCount,
                    non_kings_club_usernames: (summary.nonKingsClubUsers || [])
                        .slice(0, 25)
                        .map((u) => u.username || u.fullName || 'New Player'),
                };
            }
        } catch { /* non-blocking independent signup digest summary */ }
    }
    if (digest && !digest.offerwall_weekly) {
        try {
            const { data: owRow } = await sb
                .from('offerwall_weekly_owner_summaries')
                .select('week_start, payload')
                .order('week_start', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (owRow?.payload && typeof owRow.payload === 'object') {
                digest.offerwall_weekly = {
                    week_start: owRow.week_start,
                    ...owRow.payload,
                };
            }
        } catch { /* non-blocking weekly offerwall digest summary */ }
    }
    const [costs, stripeSummary, emailAudit] = withCosts
        ? await Promise.all([
            providerSpend(day).catch(() => null),
            stripeDailySummary(day).catch(() => null),
            resendInternalEmailAudit(day).catch(() => null),
        ])
        : [null, null, null];
    if (digest && stripeSummary) addStripeReconciliationAttention(digest, stripeSummary);
    if (digest && emailAudit) {
        digest.internal_email_audit = emailAudit;
        if (emailAudit.ok && Number(emailAudit.unexpected) > 3) {
            const sample = (emailAudit.sample_unexpected || []).slice(0, 3).join('; ');
            pushAttention(digest, {
                rule: 'internal_email_leak',
                severity: 'warning',
                status: 'not_picked_up',
                title: `${emailAudit.unexpected} unexpected internal emails sent to admin@/support@ via Resend (${sample || 'check Resend logs'})`,
                detail: emailAudit,
                dispatch: false,
            });
        }
    }
    if (digest && Array.isArray(digest.attention) && typeof sb?.from === 'function') {
        const lagFixEntries = [];
        for (const it of digest.attention) {
            if (!Array.isArray(it?.fixes)) continue;
            for (const f of it.fixes) {
                if (f?.alertname === 'fn_ca_post_commit_lag_watch' && !Array.isArray(f.db_activity_snapshot)) {
                    lagFixEntries.push(f);
                }
            }
        }
        if (lagFixEntries.length > 0) {
            try {
                const lagBounds = chicagoDayIsoBounds(day);
                let lagQuery = sb
                    .from('financial_alerts')
                    .select('context')
                    .eq('source', 'fn_ca_post_commit_lag_watch');
                if (lagBounds && typeof lagQuery.lte === 'function') {
                    lagQuery = lagQuery.lte('created_at', lagBounds.toIso);
                }
                const { data: lagRows } = await lagQuery
                    .order('created_at', { ascending: false })
                    .limit(1);
                const snap = lagRows?.[0]?.context?.db_activity_snapshot;
                if (Array.isArray(snap) && snap.length > 0) {
                    for (const f of lagFixEntries) {
                        f.db_activity_snapshot = snap;
                    }
                }
            } catch { /* non-blocking lag blocker enrichment */ }
        }
    }
    return { digest, costs };
}

/**
 * Cross-checks Stripe settled gross charges against database sales.revenue_usd.
 * Flags any material discrepancy (>= $1.00) in Needs Your Attention so missed
 * webhooks or out-of-band charges never go unnoticed.
 */
export function addStripeReconciliationAttention(digest, stripeSummary) {
    if (!digest || !stripeSummary || typeof stripeSummary !== 'object') return;
    digest.stripe_summary = stripeSummary;
    if (stripeSummary.error || stripeSummary.truncated) return;
    const stripeGross = Number(stripeSummary.gross_usd);
    const dbRevenue = Number(digest?.metrics?.sales?.revenue_usd);
    if (!Number.isFinite(stripeGross) || !Number.isFinite(dbRevenue)) return;
    // A VIP payment the webhook refused and gave back in full is gross to Stripe
    // and no sale to the database, by design. stripeDailySummary proves each one
    // by its own refund; exactly those are left out of the comparison and named
    // in the title, so the owner still sees them. Anything unproven stays in.
    const compensated = Number(stripeSummary.compensated_usd);
    const refusedUsd = Number.isFinite(compensated) && compensated > 0 && compensated <= stripeGross ? compensated : 0;
    const refusedCount = refusedUsd > 0 ? Math.max(1, Number(stripeSummary.compensated_count) || 0) : 0;
    const saleGross = Math.round((stripeGross - refusedUsd) * 100) / 100;
    const diff = Math.round((saleGross - dbRevenue) * 100) / 100;
    if (Math.abs(diff) >= 1.0) {
        const refused = refusedUsd > 0
            ? ` after leaving out ${refusedCount} refused and refunded VIP payment${refusedCount === 1 ? '' : 's'} ($${refusedUsd.toFixed(2)})`
            : '';
        pushAttention(digest, {
            rule: 'stripe_revenue_mismatch',
            severity: 'warning',
            status: 'not_picked_up',
            title: `Stripe gross charges ($${saleGross.toFixed(2)}${refused}) differ from database revenue ($${dbRevenue.toFixed(2)}) by $${Math.abs(diff).toFixed(2)}`,
            detail: { stripe_gross_usd: stripeGross, stripe_refused_and_refunded_usd: refusedUsd, db_revenue_usd: dbRevenue, diff_usd: diff },
            dispatch: false,
        });
    }
}

/** Renders loaded data for one recipient. */
export function renderDigest(day, { digest, costs }, { recipientName } = {}) {
    const viewUrl = viewUrlFor(day);
    const opts = { costs, viewUrl, dashboardUrl: 'https://smarter.poker/admin', recipientName, email: true };
    return { digest, costs, opts, subject: buildSubject(digest), html: buildHtml(digest, opts), text: buildText(digest, opts) };
}

/**
 * Straight data, no AI: the same shape as the Pep Nation Lab daily digest.
 * Every number in the email comes from the nightly snapshot or a provider's
 * own billing API; nothing is written by a model.
 */
export async function assembleDigest(sb, day, { withCosts = true, dispatch = true, recipientName, retry } = {}) {
    const data = await loadDigestData(sb, day, { withCosts, dispatch, retry });
    return renderDigest(day, data, { recipientName });
}
