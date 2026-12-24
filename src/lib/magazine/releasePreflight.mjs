/**
 * The magazine's release early warning (Dan, 2026-12-23).
 *
 * WHY THIS EXISTS. The 1st-of-month release (action=monthly_release, 9 AM
 * Central) is the first moment anyone learned the month's issue would be held:
 * the quality gate ran there, held the issue, and only then did the admins and
 * the missed-update watch hear about it. On 2026-12-23 the December draft was
 * failing the gate on copied text in 12 stories because the writer (Anthropic)
 * refused every call for a low credit balance; nothing would have said so
 * before Jan 1.
 *
 * WHAT IT DOES. In the last six days of every month (the 26th to the 31st of a
 * 31-day month), once a day, it runs the release's own quality gate
 * (auditMagazineManifest, the check the publish step makes) on the month's
 * stored draft and, when the draft would be held, bells the administrators with
 * each blocking reason in plain words, how many, and what fixes it.
 *
 * WHAT IT NEVER DOES. It only reads the issue: it never compiles, publishes,
 * emails or changes an issue's status or manifest, and it never notifies a
 * member. Its only writes are the administrators' in-app bell rows (`_push:
 * 'none'`, the channel notifyAdminsDraftReady uses) and its own
 * cron_health_log row. Guarded by __tests__/magazine-release-preflight.law.test.mjs.
 *
 * DEDUPE. At most one bell a day (America/Chicago date): a failing draft is
 * re-announced each new day while it fails, never twice in a day. A passing
 * draft is quiet, except one "Back On Track" bell per month when an at-risk
 * bell went out earlier that month.
 */
import crypto from 'node:crypto';
import { auditMagazineManifest } from './magazineQualityGate.mjs';
import { currentIssuePeriod, normalizeIssueManifest, stripMagazineDashes } from './magazineSchema.mjs';
import { keepStillGrantedPlayerStories } from './playerStoryServer.mjs';
import { DAILY_JOB, recordMagazineRun } from './magazineWatchdog.mjs';

export const PREFLIGHT_JOB = 'magazine-release-preflight';
/** The last this-many days of a month are the warning window (26th to 31st in December). */
export const PREFLIGHT_WINDOW_DAYS = 6;
export const PREFLIGHT_NOTIFICATION_TYPE = 'monthly_magazine_preflight';
const STUDIO_URL = '/admin/newsletter';

function lastDayOfMonth(y, m0) {
    return new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
}

function periodLabel(period) {
    const [y, m] = String(period).split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, 15)).toLocaleString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });
}

/** The America/Chicago calendar date, YYYY-MM-DD. */
export function centralDay(now) {
    return new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
}

/**
 * Whether `now` is in the warning window, and for which issue. Uses the UTC
 * month, the same month the release on the 1st calls previousIssuePeriod(). Pure.
 */
export function preflightWindow(now = new Date()) {
    const d = new Date(now);
    const y = d.getUTCFullYear();
    const m0 = d.getUTCMonth();
    const day = d.getUTCDate();
    const lastDay = lastDayOfMonth(y, m0);
    const firstDay = lastDay - PREFLIGHT_WINDOW_DAYS + 1;
    const release = new Date(Date.UTC(y, m0 + 1, 1));
    return {
        inWindow: day >= firstDay && day <= lastDay,
        day,
        firstDay,
        lastDay,
        daysToRelease: lastDay - day + 1,
        period: currentIssuePeriod(d),
        releaseLabel: `${release.toLocaleString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })} at 9 AM Central`,
    };
}

/**
 * Why the writer is failing, in plain words, from the daily refresh's last
 * recorded error, or null when the text names no writer failure. Pure.
 */
export function writerProblem(errorText) {
    const t = String(errorText || '');
    if (!/writer/i.test(t)) return null;
    if (/credit balance is too low|purchase credits|billing/i.test(t)) {
        return {
            kind: 'writer_credit',
            why: 'the writer is refused because the Anthropic credit balance is too low',
            fix: 'add credit to the Anthropic API account; the next daily refresh (5:20 AM or 5:20 PM Central) retells the stories by itself',
        };
    }
    if (/writer key missing/i.test(t)) {
        return {
            kind: 'writer_key_missing',
            why: "the writer's API key is not set on Vercel",
            fix: "set the writer's Anthropic API key on the hub-vanguard Vercel project; the next daily refresh retells the stories",
        };
    }
    if (/answered 40[13]\b|invalid x-api-key|authentication_error|permission_error/i.test(t)) {
        return {
            kind: 'writer_key_refused',
            why: "the writer's API key is refused",
            fix: "replace the writer's Anthropic API key on the hub-vanguard Vercel project; the next daily refresh retells the stories",
        };
    }
    if (/answered 429\b|rate_limit/i.test(t)) {
        return {
            kind: 'writer_rate_limited',
            why: 'the writer is rate limited',
            fix: 'nothing to change if it clears; the next daily refresh tries again. If it repeats, raise the Anthropic rate limit',
        };
    }
    if (/answered 5\d\d\b|overloaded|timed? ?out|abort/i.test(t)) {
        return {
            kind: 'writer_down',
            why: 'the writer service is down or overloaded',
            fix: 'nothing to change if it clears; the next daily refresh tries again',
        };
    }
    return {
        kind: 'writer_failed',
        why: 'the writer is failing',
        fix: "read the magazine daily refresh's last error in cron_health_log (magazine-daily-refresh) and fix what it names",
    };
}

function pageList(pages) {
    const nums = [...new Set(pages.filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
    if (!nums.length) return '';
    const shown = nums.slice(0, 8).join(', ');
    return nums.length > 8 ? `pages ${shown} and ${nums.length - 8} more` : `page${nums.length === 1 ? '' : 's'} ${shown}`;
}

const PLAIN = {
    copied_text: (n) => `copied text on ${n} page${n === 1 ? '' : 's'}`,
    cover_art: () => 'the cover has no real picture',
    cover_hotlink: () => 'the cover picture loads from another site',
    plate_art: (n) => `${n} placeholder plate${n === 1 ? '' : 's'} where a real photo belongs`,
    art_missing: (n) => `${n} page${n === 1 ? '' : 's'} without a real picture`,
    hotlink: (n) => `${n} picture${n === 1 ? '' : 's'} loaded from another site`,
    picture_repeat: (n) => `${n} repeated picture${n === 1 ? '' : 's'}`,
    event_past: (n) => `${n} event${n === 1 ? '' : 's'} that already ended`,
    radar_empty: () => 'the Live Series Radar has no upcoming events',
    kings_empty: () => 'Kings Club has no completed events this month',
    kings_unsourced: (n) => `${n} Kings Club prize pool${n === 1 ? '' : 's'} that match no completed event`,
};

const FIX = {
    cover_art: 'pick a real cover photo in the newsletter studio',
    cover_hotlink: 'pick a vaulted cover photo in the newsletter studio',
    plate_art: 'swap in real photos in the newsletter studio, or let the vault harvester find them',
    art_missing: 'add real photos in the newsletter studio, or let the vault harvester find them',
    hotlink: 'let the vault harvester copy the pictures to our storage, or swap them in the newsletter studio',
    picture_repeat: 'swap the repeated pictures in the newsletter studio',
    event_past: 'the next daily refresh drops ended events; if it does not, remove them in the newsletter studio',
    radar_empty: 'check the live series collectors; the next daily refresh rebuilds the Radar',
    kings_empty: 'check that this month\'s Kings Club events completed and recorded their results',
    kings_unsourced: 'the next daily refresh rebuilds the standings from completed events',
};

/**
 * The gate's blocking list as plain-word reasons, one per kind, with how many,
 * which pages and what fixes it. `writerError` is the daily refresh's last
 * error text (it explains copied text). Pure.
 */
export function explainBlocking(blocking = [], { writerError = '' } = {}) {
    const byCode = new Map();
    for (const b of Array.isArray(blocking) ? blocking : []) {
        const code = String(b?.code || 'unknown');
        if (!byCode.has(code)) byCode.set(code, { code, count: 0, pages: [], first: String(b?.message || '') });
        const g = byCode.get(code);
        g.count += 1;
        g.pages.push(Number(b?.pageNumber));
    }
    const writer = writerProblem(writerError);
    const out = [];
    for (const g of byCode.values()) {
        const where = pageList(g.pages);
        let what;
        let detail = '';
        let why = '';
        let fix;
        if (g.code === 'no_draft') {
            what = 'there is no draft for this month yet';
            fix = 'check the magazine daily refresh (magazine-daily-refresh in cron_health_log); it builds the draft';
        } else if (g.code === 'editorial_lock') {
            what = 'the issue is locked for hand finishing, so the scheduler will not release it';
            fix = 'an editor publishes it by hand from the newsletter studio, or removes the lock';
        } else if (g.code === 'copied_text') {
            what = PLAIN.copied_text(g.count);
            detail = `${g.count === 1 ? 'it still prints' : 'they still print'} an outlet's own words, not our retelling`;
            if (writer) {
                why = writer.why;
                fix = writer.fix;
            } else {
                why = 'those stories have not been retold yet';
                fix = 'the next daily refresh retells them; if this repeats, check the own words desk';
            }
        } else if (PLAIN[g.code]) {
            what = PLAIN[g.code](g.count);
            fix = FIX[g.code];
        } else {
            what = `${g.count} x ${g.code.replace(/_/g, ' ')} (${g.first.slice(0, 120)})`;
            fix = 'correct it in the newsletter studio';
        }
        out.push({ code: g.code, count: g.count, where, what, detail, why, fix, writer: g.code === 'copied_text' && writer ? writer.kind : null });
    }
    // Biggest problem first, then by code so the order (and the signature) is stable.
    return out.sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

/** A stable fingerprint of what is failing: kinds, counts and the writer cause. Pure. */
export function preflightSignature(reasons = []) {
    const key = reasons.map((r) => `${r.code}:${r.count}:${r.writer || ''}`).sort().join('|');
    return crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);
}

/**
 * Whether to bell the administrators now, from this run's outcome and the
 * job's stored metadata. 'alert' at most once per Central day while the draft
 * fails; 'on_track' once per month after an alert; otherwise null. Pure.
 */
export function preflightDecision({ passed, period, today, meta = {} }) {
    if (!passed) {
        return meta.last_alert_day === today ? null : 'alert';
    }
    // Fixed: one on-track note per month, only after an at-risk bell, and
    // never a second bell on the day of the at-risk one (tomorrow sends it).
    if (meta.alerted_period === period && meta.on_track_period !== period && meta.last_alert_day !== today) return 'on_track';
    return null;
}

function sentence(r) {
    const head = `${r.what.charAt(0).toUpperCase()}${r.what.slice(1)}${r.where ? ` (${r.where})` : ''}${r.detail ? `: ${r.detail}` : ''}`;
    return `${head}.${r.why ? ` Cause: ${r.why}.` : ''} Fix: ${r.fix}.`;
}

/** The bell's title and message. Title Case title, plain words, no dashes. Pure. */
export function preflightNotice({ kind, period, reasons = [], window }) {
    const label = periodLabel(period);
    if (kind === 'on_track') {
        return {
            title: stripMagazineDashes(`Magazine Back On Track: ${label}`),
            message: stripMagazineDashes(`The ${label} draft now passes the release check, so it will go online ${window?.releaseLabel || 'on the 1st'}.`),
        };
    }
    const total = reasons.reduce((s, r) => s + r.count, 0);
    const days = window?.daysToRelease;
    const lead = `The ${label} issue releases ${window?.releaseLabel || 'on the 1st'}${Number.isInteger(days) ? ` (${days} day${days === 1 ? '' : 's'} away)` : ''} and would be held if it ran today: ${total} blocking problem${total === 1 ? '' : 's'}.`;
    const body = reasons.slice(0, 4).map(sentence).join(' ');
    const more = reasons.length > 4 ? ` And ${reasons.length - 4} more kind${reasons.length - 4 === 1 ? '' : 's'} in the studio.` : '';
    return {
        title: stripMagazineDashes(`Magazine Release At Risk: ${label}`),
        message: stripMagazineDashes(`${lead} ${body}${more}`).slice(0, 1800),
    };
}

/** Every administrator's id: the same people notifyAdminsDraftReady bells. */
async function adminIds(sb, adminRoles) {
    const { data: admins } = await sb
        .from('profiles')
        .select('id, role, is_admin')
        // in-list: bounded 3 admin role constants
        .in('role', adminRoles.slice(0, 3))
        .limit(50);
    const { data: flagged } = await sb.from('profiles').select('id').eq('is_admin', true).limit(50);
    return [...new Set([...(admins || []), ...(flagged || [])].map((p) => p?.id).filter(Boolean).map(String))];
}

/**
 * Bells every administrator. In-app only (`_push: 'none'`), never members,
 * never email. Returns how many were belled; 0 when it could not.
 */
export async function bellAdmins(sb, { adminRoles, kind, notice, period, reasons }) {
    try {
        const ids = await adminIds(sb, adminRoles);
        if (!ids.length) return 0;
        const { error } = await sb.from('notifications').insert(
            ids.map((uid) => ({
                user_id: uid,
                type: PREFLIGHT_NOTIFICATION_TYPE,
                title: notice.title,
                message: notice.message,
                action_url: STUDIO_URL,
                link: STUDIO_URL,
                data: {
                    kind: 'monthly_magazine_preflight',
                    status: kind,
                    issuePeriod: period,
                    blocking: reasons.reduce((s, r) => s + r.count, 0),
                    reasons: reasons.map((r) => ({ code: r.code, count: r.count, where: r.where, fix: r.fix })),
                    url: STUDIO_URL,
                    link: STUDIO_URL,
                    action_url: STUDIO_URL,
                    _push: 'none',
                },
                read: false,
                is_read: false,
            }))
        );
        if (error) throw new Error(error.message);
        return ids.length;
    } catch (err) {
        console.warn('[magazinePreflight] admins not belled:', err?.message || err);
        return 0;
    }
}

async function readJobRow(sb, job) {
    try {
        const { data } = await sb.from('cron_health_log').select('last_status,error_message,metadata').eq('cron_name', job).maybeSingle();
        return data || null;
    } catch {
        return null;
    }
}

/**
 * Checks the month's draft against the release's quality gate. Read-only on
 * the issue. Returns { inWindow, period, passed, reasons, ... } without
 * belling anyone. Throws only when the issue cannot be read.
 */
export async function checkReleaseReadiness(sb, { now = new Date() } = {}, deps = {}) {
    const audit = deps.auditMagazineManifest || auditMagazineManifest;
    const window = preflightWindow(now);
    const period = window.period;
    const { data: rows, error } = await sb
        .from('magazine_issues')
        .select('id, issue_period, issue_number, slug, status, manifest_json')
        .eq('issue_period', period)
        .limit(1);
    if (error) throw new Error(`magazine issue: ${error.message}`);
    const row = Array.isArray(rows) ? rows[0] : null;
    if (row?.status === 'published') {
        return { window, period, status: row.status, passed: true, alreadyPublished: true, reasons: [], blocking: [] };
    }
    const daily = await readJobRow(sb, DAILY_JOB);
    const writerError = daily?.last_status === 'error' ? String(daily?.error_message || '') : '';
    if (!row || !row.manifest_json || typeof row.manifest_json !== 'object') {
        const blocking = [{ pageNumber: 0, code: 'no_draft', message: 'No draft exists for this month.' }];
        return { window, period, status: row?.status || null, passed: false, reasons: explainBlocking(blocking, { writerError }), blocking };
    }
    const manifest = await keepStillGrantedPlayerStories(sb, normalizeIssueManifest(row.manifest_json, row));
    let vaultItems = [];
    try {
        const { data } = await sb.from('magazine_vault_items').select('*').eq('issue_period', period).limit(1000);
        vaultItems = Array.isArray(data) ? data : [];
    } catch {
        vaultItems = [];
    }
    // The same check the publish step makes before an issue goes public.
    const report = audit(manifest, { vaultItems, now: new Date(now) });
    const blocking = [...(report.blocking || [])];
    if (row.manifest_json?.meta?.editorialLock === true) {
        blocking.unshift({ pageNumber: 0, code: 'editorial_lock', message: 'The issue is locked for hand finishing.' });
    }
    return {
        window,
        period,
        status: row.status,
        passed: blocking.length === 0,
        reasons: explainBlocking(blocking, { writerError }),
        blocking,
        warnings: report.warnings || [],
    };
}

/**
 * The scheduled early warning. Outside the window it records the run and does
 * nothing else. Inside it checks the draft, bells the admins as
 * preflightDecision says, and records the outcome in cron_health_log.
 */
export async function runReleasePreflight(sb, { now = new Date(), adminRoles = ['admin', 'superadmin', 'god'] } = {}, deps = {}) {
    const startedMs = Date.now();
    const record = deps.recordMagazineRun || recordMagazineRun;
    const bell = deps.bellAdmins || bellAdmins;
    const window = preflightWindow(now);
    const today = centralDay(now);
    if (!window.inWindow) {
        await record(sb, PREFLIGHT_JOB, { startedMs, meta: { last_skip: `outside the window (day ${window.day}; window is ${window.firstDay} to ${window.lastDay})` } });
        return { ran: false, inWindow: false, period: window.period, reason: 'outside the window', belled: 0, notice: null };
    }
    const check = await checkReleaseReadiness(sb, { now }, deps);
    if (check.alreadyPublished) {
        await record(sb, PREFLIGHT_JOB, { startedMs, meta: { last_period: check.period, last_passed: true, last_blocking: 0, last_skip: 'already published' } });
        return { ran: true, inWindow: true, period: check.period, passed: true, alreadyPublished: true, reasons: [], belled: 0, notice: null };
    }
    const job = await readJobRow(sb, PREFLIGHT_JOB);
    const meta = job?.metadata && typeof job.metadata === 'object' ? job.metadata : {};
    const kind = preflightDecision({ passed: check.passed, period: check.period, today, meta });
    const notice = kind ? preflightNotice({ kind, period: check.period, reasons: check.reasons, window }) : null;
    const belled = kind ? await bell(sb, { adminRoles, kind, notice, period: check.period, reasons: check.reasons }) : 0;
    const blockingCount = check.reasons.reduce((s, r) => s + r.count, 0);
    const nextMeta = {
        last_period: check.period,
        last_passed: check.passed,
        last_blocking: blockingCount,
        last_signature: preflightSignature(check.reasons),
        last_summary: check.reasons.map((r) => `${r.code} x${r.count}`).join(', ').slice(0, 300),
        last_skip: null,
        ...(kind && belled > 0 ? { last_alert_day: today, last_alert_kind: kind } : {}),
        ...(kind === 'alert' && belled > 0 ? { alerted_period: check.period } : {}),
        ...(kind === 'on_track' && belled > 0 ? { on_track_period: check.period } : {}),
    };
    await record(sb, PREFLIGHT_JOB, { startedMs, meta: nextMeta });
    return { ran: true, inWindow: true, period: check.period, status: check.status, passed: check.passed, blocking: blockingCount, reasons: check.reasons, kind, belled, notice };
}
