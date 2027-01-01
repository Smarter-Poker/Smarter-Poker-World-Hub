#!/usr/bin/env node
/**
 * Are Favorite Tournament Reminders being sent? (owner order, 2026-12-31: a
 * player who starred a tournament is told before it starts, every day it runs.)
 *
 * Reads Club Arena's fn_tournament_favorite_reminder_report for the last two
 * days with the service credential and decides one of THREE outcomes, which are
 * never folded together:
 *
 *   pass            exit 0   nothing stuck, nothing failed, nothing queued late
 *   fail            exit 1   stuck_now > 0, or a day has pushes_failed > 0 or queued_late > 0
 *   could-not-tell  exit 3   the function is missing, the database did not answer,
 *                            or the answer is not a report. Never a pass.
 *
 *   node scripts/ci/favorite-reminders-live.mjs <absolute report file>
 *
 * Read only: one function call, no writes. It never retries, repairs or resends.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const RPC = 'https://kuklfnapbkmacvwxktbh.supabase.co/rest/v1/rpc/fn_tournament_favorite_reminder_report';
export const REPORT_DAYS = 2;
export const EXIT = Object.freeze({ pass: 0, fail: 1, 'could-not-tell': 3 });

const isCount = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/**
 * The whole decision, with no network in it.
 *   read: { ok: true, report } | { ok: false, why }
 * Returns { outcome: 'pass' | 'fail' | 'could-not-tell', reasons: [plain words] }.
 */
export function decide(read) {
    if (!read || read.ok !== true) {
        return { outcome: 'could-not-tell', reasons: [read?.why || 'The report could not be read.'] };
    }
    const report = read.report;
    if (!report || typeof report !== 'object' || Array.isArray(report) || !Array.isArray(report.days) || !isCount(report.stuck_now)) {
        return { outcome: 'could-not-tell', reasons: ['The database answered, but not with a reminder report.'] };
    }
    // A day whose numbers are missing is unknown, not zero.
    for (const day of report.days) {
        if (!day || typeof day.day !== 'string' || !isCount(day.pushes_failed) || !isCount(day.queued_late)) {
            return { outcome: 'could-not-tell', reasons: [`The report for ${day?.day || 'one day'} has no failed or late count.`] };
        }
    }
    const reasons = [];
    if (report.stuck_now > 0) {
        reasons.push(`${report.stuck_now} reminder${report.stuck_now === 1 ? ' is' : 's are'} stuck now: queued and never finished by the sender.`);
    }
    for (const day of report.days) {
        if (day.pushes_failed > 0) reasons.push(`${day.day}: ${day.pushes_failed} reminder${day.pushes_failed === 1 ? '' : 's'} failed to send.`);
        if (day.queued_late > 0) reasons.push(`${day.day}: ${day.queued_late} reminder${day.queued_late === 1 ? ' was' : 's were'} queued late (the reminder tick ran late).`);
    }
    return reasons.length ? { outcome: 'fail', reasons } : { outcome: 'pass', reasons: [] };
}

/** One call. Every way of not getting a report is named, and none is a report. */
export async function readReport({ key, fetchImpl = fetch, days = REPORT_DAYS } = {}) {
    if (!key?.trim()) return { ok: false, why: 'SUPABASE_SERVICE_ROLE_KEY is not set, so the database was not asked.' };
    let response;
    try {
        response = await fetchImpl(RPC, {
            method: 'POST',
            headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ p_days: days }),
            signal: AbortSignal.timeout(60_000),
        });
    } catch (error) {
        return { ok: false, why: `The database could not be reached (${error?.name || 'error'}).` };
    }
    let body = null;
    try { body = await response.json(); } catch { /* not JSON: handled below */ }
    if (!response.ok) {
        const code = String(body?.code || '');
        if (response.status === 404 || code === 'PGRST202' || code === '42883') {
            return { ok: false, why: 'fn_tournament_favorite_reminder_report is not installed in this database yet.' };
        }
        return { ok: false, why: `The database refused the report (HTTP ${response.status}${code ? `, ${code}` : ''}).` };
    }
    if (body === null) return { ok: false, why: 'The database answered with something that is not a report.' };
    return { ok: true, report: body };
}

const TITLES = Object.freeze({
    fail: 'Favorite Tournament Reminders Are Failing',
    'could-not-tell': 'Favorite Tournament Reminders Could Not Be Checked',
    pass: 'Favorite Tournament Reminders Are Being Sent',
});

/** What the workflow writes into the issue: the outcome is named first, always. */
export function issueText(decision) {
    const lines = decision.reasons.map((reason) => `- ${reason}`);
    const lead = decision.outcome === 'fail'
        ? 'Outcome: fail. Starred players are not all being told.'
        : decision.outcome === 'could-not-tell'
            ? 'Outcome: could not tell. This is not a pass and it is not proof of a failure.'
            : 'Outcome: pass.';
    return { title: TITLES[decision.outcome], body: [lead, '', ...lines].join('\n').trim() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const out = process.argv[2];
    if (!out || !path.isAbsolute(out)) {
        console.error('An absolute report file is needed.');
        process.exit(EXIT['could-not-tell']);
    }
    const read = await readReport({ key: process.env.SUPABASE_SERVICE_ROLE_KEY });
    const decision = decide(read);
    const text = issueText(decision);
    fs.writeFileSync(out, JSON.stringify({ ...decision, ...text, days: REPORT_DAYS }, null, 2));
    console.log(text.title);
    console.log(text.body);
    process.exitCode = EXIT[decision.outcome];
}
