/**
 * The magazine's missed-update alert (Dan, 2026-12-22: "you hear from me if a
 * daily refresh or the release on the 1st doesn't happen, so nobody finds a
 * stale page first").
 *
 * WHY THIS EXISTS. Both magazine jobs run on the Open Claw dispatcher on
 * Hetzner, which only writes a journal line when a job fails, and both used to
 * answer HTTP 200 even when their work failed (a missing writer key, a failed
 * rebuild, an issue held by the quality gate). No detector could see a missed
 * or failed run, so a stale Live Edition or an unreleased issue would have been
 * found by a reader first.
 *
 * HOW. Each run records itself in cron_health_log (recordMagazineRun). The
 * critical pager, which runs on Vercel every five minutes and so keeps working
 * when Hetzner is down, calls watchMagazine. It pages the owner
 * through sp_critical_pages, one row per step of a problem, and keeps one
 * operational alert open per problem until it clears (the owner's page is an
 * email and a Messenger message since 2026-12-24):
 *   - the daily refresh has not finished cleanly for 13.5 hours (it runs every
 *     12), or its last run failed;
 *   - the writer (Anthropic) is refusing work, so new write-ups wait. The issue
 *     still rebuilds, so this is its own alert and never a stale magazine;
 *   - after 10 AM Central on the 1st (16:00 UTC), the month just ended is not
 *     published, through the 7th.
 */
import { recordOperationalAlerts } from '../operationalAlerts.mjs';

export const MAGAZINE_WATCH_SOURCE = 'worldhub.magazine-watch';
export const DAILY_JOB = 'magazine-daily-refresh';
export const RELEASE_JOB = 'magazine-monthly-release';
// The first scheduled daily refresh after the autopilot shipped. Before it there
// is no run to miss, so the stale clock starts here, never earlier.
export const MAGAZINE_WATCH_FROM = '2026-12-22T23:20:00Z';
const MINUTE = 60 * 1000;
export const DAILY_STALE_MINUTES = 13 * 60 + 30;
const RELEASE_DUE_UTC_HOUR = 16; // the release runs at 15:00 UTC; one hour of grace
const RELEASE_WATCH_DAYS = 7;

function centralLabel(ms) {
    return new Date(ms).toLocaleString('en-US', {
        timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    });
}

function previousPeriod(nowMs) {
    const d = new Date(nowMs);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth(); // 0-based: the month just ended is m - 1
    const prev = new Date(Date.UTC(y, m - 1, 1));
    return `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, '0')}`;
}

function periodLabel(period) {
    const [y, m] = period.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, 15)).toLocaleString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });
}

/**
 * Why a daily refresh result counts as failed, or '' when it did its work. A
 * refresh that left a month alone because it is in review, published or
 * finished by hand did its work. So did one that rebuilt the issue while the
 * writer was turning work away: that is writerRefusal, reported on its own. Pure.
 */
export function dailyRefreshFailure(result) {
    const reason = String(result?.liveDraft?.reason || '');
    const parts = [];
    for (const [desk, errors, shown] of deskErrorLists(result)) {
        const ours = errors.filter((e) => !WRITER_REFUSED.test(e));
        if (ours.length) parts.push(`${desk}: ${ours.slice(0, shown).join('; ')}`);
    }
    if (/^rebuild failed/i.test(reason)) parts.push(reason);
    return parts.join(' | ').slice(0, 480);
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

/**
 * The writer turning work away (no credit, a refused key, an overload), as
 * opposed to a fault of our own. Pure.
 */
const WRITER_REFUSED = /writer answered \d|writer key missing/i;

/** The desks' errors, each with the desk it came from. */
function deskErrorLists(result) {
    const list = (v) => (Array.isArray(v?.errors) ? v.errors.filter(Boolean).map(String) : []);
    return [
        ['feature wire', list(result?.featureWire), 3],
        ['own words', list(result?.ownWords), 2],
        ['strategy desk', list(result?.strategy), 2],
    ];
}

/**
 * The writer's own refusal text when it turned any desk away, or ''. The issue
 * is still rebuilt without the waiting write-ups (2026-12-24: two rebuilds had
 * gone through while the alert said the Live Edition was going stale). Pure.
 */
export function writerRefusal(result) {
    for (const [, errors] of deskErrorLists(result)) {
        const hit = errors.find((e) => WRITER_REFUSED.test(e));
        if (hit) return hit.slice(0, 300);
    }
    return '';
}

/** Why a monthly release did not put the issue online, or '' when it is online. Pure. */
export function monthlyReleaseFailure(result) {
    if (result?.published) return '';
    if (result?.editorialLocked) return 'the issue is locked for hand finishing and was not released';
    const blocking = Array.isArray(result?.qualityGate?.blocking) ? result.qualityGate.blocking : [];
    if (result?.blockedByQualityGate || blocking.length || result?.qualityGate?.passed === false) {
        const first = blocking.slice(0, 2).map((b) => b?.message || b?.code || '').filter(Boolean).join('; ');
        return `held by the quality gate (${blocking.length} blocking${first ? `: ${first}` : ''})`.slice(0, 480);
    }
    return 'the issue was not published';
}

/**
 * Records one run in cron_health_log, keeping the time of the last clean run in
 * metadata.last_success_at so the watch can tell a stale job from a busy one.
 * `writerError` (daily refresh only) keeps the moment the writer first turned
 * work away in metadata.writer_down_since until a run it did not refuse.
 * Fail-open: telemetry never breaks the job.
 */
export async function recordMagazineRun(sb, job, { failure = '', startedMs = Date.now(), nowMs = Date.now(), meta: extra = {}, writerError } = {}) {
    try {
        const { data: previous } = await sb.from('cron_health_log').select('metadata').eq('cron_name', job).maybeSingle();
        const meta = previous?.metadata && typeof previous.metadata === 'object' ? { ...previous.metadata } : {};
        const at = new Date(nowMs).toISOString();
        if (writerError !== undefined) {
            // A job that has never had a clean run was refused from its first one.
            const began = meta.writer_down_since || (meta.last_success_at ? at : MAGAZINE_WATCH_FROM);
            meta.writer_down_since = writerError ? began : null;
            meta.writer_error = writerError || null;
        }
        const { error } = await sb.from('cron_health_log').upsert(
            {
                cron_name: job,
                last_run_at: at,
                last_status: failure ? 'error' : 'success',
                last_duration_ms: Math.max(0, nowMs - startedMs),
                error_message: failure || null,
                metadata: { ...meta, ...(extra && typeof extra === 'object' ? extra : {}), ...(failure ? {} : { last_success_at: at }) },
            },
            { onConflict: 'cron_name' },
        );
        if (error) throw new Error(error.message);
        return true;
    } catch (err) {
        console.warn('[magazineWatchdog]', job, 'run not recorded:', err?.message || err);
        return false;
    }
}

/**
 * What is wrong now, as pages to send. `daily` and `release` are the jobs'
 * cron_health_log rows (or null); `releasedIssue` is the month just ended's
 * magazine_issues row (or null). Pure.
 */
export function magazineWatchConditions({ daily, release, releasedIssue, nowMs }) {
    const out = [];
    const watchFromMs = Date.parse(MAGAZINE_WATCH_FROM);
    if (nowMs >= watchFromMs) {
        const lastSuccessMs = Math.max(Date.parse(daily?.metadata?.last_success_at || '') || 0, watchFromMs);
        const staleMinutes = Math.floor((nowMs - lastSuccessMs) / MINUTE);
        if (staleMinutes >= DAILY_STALE_MINUTES) {
            // One page when it goes stale, then one a day while it stays stale.
            const step = Math.floor((staleMinutes - DAILY_STALE_MINUTES) / (24 * 60));
            const since = new Date(lastSuccessMs).toISOString();
            const lastError = daily?.last_status === 'error' ? String(daily?.error_message || '') : '';
            out.push({
                subject: 'daily-refresh-stale',
                dedupe_key: `magazine_daily_stale:${since}:${step}`,
                rule: 'magazine_daily_stale',
                title: `The magazine's daily refresh has not finished since ${centralLabel(lastSuccessMs)} Central, so the Live Edition is going stale${lastError ? `. Last error: ${lastError.slice(0, 160)}` : ''}`,
                detail: { last_success_at: since, stale_minutes: staleMinutes, last_run_at: daily?.last_run_at || null, last_error: lastError || null },
            });
        } else if (daily?.last_status === 'error' && daily?.last_run_at) {
            out.push({
                subject: 'daily-refresh-failed',
                // One page for the whole failing streak, never one per run: on 2026-12-24
                // four retries of one fault messaged the owner four times in an hour.
                dedupe_key: `magazine_daily_failed:${new Date(lastSuccessMs).toISOString()}`,
                rule: 'magazine_daily_failed',
                title: `The magazine's daily refresh at ${centralLabel(Date.parse(daily.last_run_at))} Central did not finish its work: ${String(daily.error_message || 'no error text').slice(0, 200)}`,
                detail: { last_run_at: daily.last_run_at, error: daily.error_message || null },
            });
        }
    }

    const downMs = Date.parse(daily?.metadata?.writer_down_since || '');
    if (nowMs >= watchFromMs && Number.isFinite(downMs)) {
        const problem = writerProblem(daily?.metadata?.writer_error) || writerProblem('writer');
        const downMinutes = Math.floor((nowMs - downMs) / MINUTE);
        // Credit and keys never fix themselves. Anything else gets one more run first.
        const needsPerson = /^writer_(credit|key_)/.test(problem.kind);
        if (needsPerson || downMinutes >= DAILY_STALE_MINUTES) {
            const since = new Date(downMs).toISOString();
            out.push({
                subject: 'writer-refused',
                severity: 'warning',
                dedupe_key: `magazine_writer_refused:${since}:${Math.floor(downMinutes / (7 * 24 * 60))}`, // once, then weekly
                rule: 'magazine_writer_refused',
                title: `New magazine write-ups have been waiting since ${centralLabel(downMs)} Central: ${problem.why}. The magazine itself still updates. To fix it, ${problem.fix}`,
                detail: { writer_down_since: since, kind: problem.kind, last_error: daily?.metadata?.writer_error || null },
            });
        }
    }

    const now = new Date(nowMs);
    const day = now.getUTCDate();
    const due = day > 1 || now.getUTCHours() >= RELEASE_DUE_UTC_HOUR;
    if (day <= RELEASE_WATCH_DAYS && due) {
        const period = previousPeriod(nowMs);
        if (releasedIssue?.status !== 'published') {
            const releaseRanThisMonth = release?.last_run_at && new Date(release.last_run_at).getUTCMonth() === now.getUTCMonth();
            const why = releaseRanThisMonth
                ? String(release.error_message || 'the release ran but the issue is not published')
                : 'the release did not run';
            out.push({
                subject: `release-${period}`,
                dedupe_key: `magazine_release_missing:${period}:${day}`,
                rule: 'magazine_release_missing',
                title: `The ${periodLabel(period)} magazine is not released yet: ${why.slice(0, 200)}`,
                detail: { issue_period: period, status: releasedIssue?.status || null, release_last_run_at: release?.last_run_at || null, reason: why },
            });
        }
    }
    return out;
}

/**
 * The problem an alert is about. "Failed" and "stale" are two steps of one
 * problem: the daily refresh is not finishing. Only a clean refresh ends it.
 */
function problemOf(subject) {
    return String(subject || '').startsWith('daily-refresh-') ? 'daily-refresh' : subject;
}

/**
 * One firing event per new condition, one resolved event per open alert whose
 * problem has cleared. A refresh that goes from failed to stale has not
 * recovered, so its first alert stays open (alert 462783, 2026-12-23: it was
 * closed as "back on schedule" in the same second the stale alert opened). Pure.
 */
export function magazineWatchEvents(conditions, openRows, nowMs) {
    const open = new Set(openRows.map((r) => r.payload?.subject));
    const now = new Set(conditions.map((c) => problemOf(c.subject)));
    const day = new Date(nowMs).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
    const firing = conditions
        .filter((c) => !open.has(c.subject))
        .map((c) => ({
            source: MAGAZINE_WATCH_SOURCE,
            event_key: `MagazineUpdateMissed:${c.subject}:${day}`,
            alertname: 'MagazineUpdateMissed',
            status: 'firing',
            severity: c.severity || 'critical',
            payload: { problem_key: `MagazineUpdateMissed:${c.subject}`, subject: c.subject, summary: c.title, detail: c.detail },
        }));
    const ended = openRows
        .filter((r) => !now.has(problemOf(r.payload?.subject)))
        .map((r) => ({
            source: MAGAZINE_WATCH_SOURCE,
            event_key: `MagazineUpdateMissed:resolved:${r.id}`,
            alertname: 'MagazineUpdateMissed',
            status: 'resolved',
            severity: 'info',
            payload: {
                subject: r.payload?.subject,
                resolves_event_ids: [r.id],
                resolved_at: new Date(nowMs).toISOString(),
                summary: `${r.payload?.subject} is back on schedule`,
            },
        }));
    return [...firing, ...ended];
}

/** Called by the critical pager every five minutes. Throws only when it cannot read. */
export async function watchMagazine(sb, { nowMs = Date.now(), record = recordOperationalAlerts } = {}) {
    const { data: rows, error } = await sb
        .from('cron_health_log')
        .select('cron_name,last_run_at,last_status,error_message,metadata')
        .in('cron_name', [DAILY_JOB, RELEASE_JOB]);
    if (error) throw new Error(`magazine runs: ${error.message}`);
    const byName = new Map((rows || []).map((r) => [r.cron_name, r]));
    const period = previousPeriod(nowMs);
    const { data: issueRows, error: issueError } = await sb
        .from('magazine_issues')
        .select('issue_period,status')
        .eq('issue_period', period)
        .limit(1);
    if (issueError) throw new Error(`magazine issue: ${issueError.message}`);
    const conditions = magazineWatchConditions({
        daily: byName.get(DAILY_JOB) || null,
        release: byName.get(RELEASE_JOB) || null,
        releasedIssue: (issueRows || [])[0] || null,
        nowMs,
    });
    // The page rows go in first: the owner's email and message must not wait on the alert inbox.
    for (const c of conditions) {
        const { error: pageError } = await sb
            .from('sp_critical_pages')
            .upsert({ dedupe_key: c.dedupe_key, rule: c.rule, title: c.title, detail: c.detail }, { onConflict: 'dedupe_key', ignoreDuplicates: true });
        if (pageError) throw new Error(`page write: ${pageError.message}`);
    }
    const { data: openRows, error: openError } = await sb
        .from('operational_alert_events')
        .select('id,payload')
        .eq('source', MAGAZINE_WATCH_SOURCE)
        .eq('status', 'firing')
        .limit(50);
    if (openError) throw new Error(`open alerts: ${openError.message}`);
    const events = magazineWatchEvents(conditions, openRows || [], nowMs);
    if (events.length) await record(events);
    return { conditions: conditions.map((c) => c.rule), recorded: events.length };
}
