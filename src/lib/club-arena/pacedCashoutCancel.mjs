// The operator's bulk cashout cancel: one request at a time, inside the
// route's cap, with a true account of every request.
//
// CASHOUT-BULK-CANCEL-IS-PACED-1 (2026-12-21). See cashoutDecisionBudget.mjs
// for what went wrong. What this sender guarantees:
//   - Pace: at most BULK_CANCEL_BUDGET sends in any window of this tab. A
//     short list goes out at once; only the part over the budget waits.
//   - It stops at the first request that is not confirmed. Nothing is sent
//     into a refused minute and nothing after an unknown outcome.
//   - A request is reported cancelled ONLY when `send` resolved, which the
//     caller does only after checking the server's receipt.
//   - A request whose outcome is unknown (no answer in time, a dropped
//     connection, a server error, a receipt that does not match) is reported
//     as could not confirm and is NEVER sent again here. It may have executed.
//   - Every request that was not reached is reported as not sent.
//
// Pure: `prepare`, `send`, the clock and the sleep are injected.

import { CASHOUT_DECISION_LIMIT, BULK_CANCEL_BUDGET, BULK_CANCEL_MARGIN_MS } from './cashoutDecisionBudget.mjs';

// When this tab's bulk cancel requests left. Shared by every run in the tab.
const tabLedger = [];

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const CANCEL_OUTCOME = Object.freeze({
    cancelled: 'cancelled',
    refused: 'refused',
    unknown: 'unknown',
    notSent: 'notSent',
});

/**
 * What a failed send means.
 * 'refused': the server answered and did not do it (a 4xx; a 429 is counted
 * before the route reads the cashout). 'unknown': anything else.
 */
export function classifyCancelFailure(error) {
    const status = Number(error?.status);
    if (error?.timeout === true || error?.name === 'AbortError' || error?.name === 'TimeoutError') return CANCEL_OUTCOME.unknown;
    if (Number.isInteger(status) && status >= 400 && status < 500 && status !== 408) return CANCEL_OUTCOME.refused;
    return CANCEL_OUTCOME.unknown;
}

function refusedText(error) {
    if (Number(error?.status) === 429) {
        const seconds = Math.ceil(Number(error?.retryAfter));
        const wait = Number.isFinite(seconds) && seconds > 0 ? `${seconds} ${seconds === 1 ? 'Second' : 'Seconds'}` : 'One Minute';
        return `Not Cancelled. The Server Asked For A Pause. Wait ${wait} Before Sending The Rest.`;
    }
    return `Not Cancelled. ${error?.message || 'The Server Refused This Request.'}`;
}

/**
 * Cancel `rows` one at a time.
 *
 * `prepare(row)` does whatever must happen before anything is sent (it may
 * throw: the row is then not sent). `send(row, prepared)` sends one request
 * and resolves only when the server's receipt confirms the cancellation; it
 * throws an Error carrying `status` when the server refused.
 *
 * Resolves { outcomes, cancelled, total, stopped }. `outcomes` has one entry
 * per row, in order: { id, outcome, ok, message }.
 */
export async function cancelCashoutsPaced(rows, {
    prepare = async () => null,
    send,
    sleep = defaultSleep,
    now = Date.now,
    onProgress = null,
    ledger = tabLedger,
    budget = BULK_CANCEL_BUDGET,
} = {}) {
    const list = Array.isArray(rows) ? rows : [];
    const outcomes = [];
    let cancelled = 0;
    let stopped = false;
    const span = CASHOUT_DECISION_LIMIT.windowMs + BULK_CANCEL_MARGIN_MS;
    const report = (waitingMs = 0) => {
        try { onProgress?.({ done: outcomes.length, cancelled, total: list.length, waitingMs }); } catch { /* a presenter never breaks the run */ }
    };

    async function takeSlot() {
        for (;;) {
            const t = now();
            while (ledger.length && t - ledger[0] >= span) ledger.shift();
            if (ledger.length < budget) { ledger.push(t); return; }
            const wait = ledger[0] + span - t;
            report(wait);
            await sleep(wait);
        }
    }

    report();
    for (const row of list) {
        if (stopped) {
            outcomes.push({ id: row.id, outcome: CANCEL_OUTCOME.notSent, ok: false, message: 'Not Sent. Still Pending.' });
            continue;
        }
        let prepared;
        try {
            prepared = await prepare(row);
        } catch (error) {
            stopped = true;
            outcomes.push({ id: row.id, outcome: CANCEL_OUTCOME.notSent, ok: false, message: `Not Sent. ${error?.message || 'This Request Could Not Be Prepared.'}` });
            report();
            continue;
        }
        await takeSlot();
        try {
            await send(row, prepared);
            cancelled += 1;
            outcomes.push({ id: row.id, outcome: CANCEL_OUTCOME.cancelled, ok: true, message: 'Cancelled And Chips Returned' });
        } catch (error) {
            stopped = true;
            const outcome = classifyCancelFailure(error);
            outcomes.push(outcome === CANCEL_OUTCOME.refused
                ? { id: row.id, outcome, ok: false, message: refusedText(error) }
                : { id: row.id, outcome, ok: false, message: 'Could Not Confirm. This Request May Or May Not Be Cancelled. Check It Before Trying Again.' });
        }
        report();
    }
    return { outcomes, cancelled, total: list.length, stopped };
}

/** The progress line, from the real counts: "Cancelled 12 Of 30". */
export function cancelProgressText({ cancelled, total, waitingMs = 0 }) {
    const base = `Cancelled ${Math.max(0, Number(cancelled) || 0)} Of ${Math.max(0, Number(total) || 0)}`;
    if (!(waitingMs > 0)) return base;
    const seconds = Math.ceil(waitingMs / 1000);
    return `${base}. Next Request In ${seconds} ${seconds === 1 ? 'Second' : 'Seconds'}, To Stay Inside The Cashier Limit.`;
}

/** The line shown when a run ends. Never claims more than was confirmed. */
export function cancelSummaryText({ outcomes = [], cancelled = 0, total = 0 }) {
    const count = (kind) => outcomes.filter((entry) => entry.outcome === kind).length;
    const parts = [`Cancelled ${cancelled} Of ${total}.`];
    const refused = count(CANCEL_OUTCOME.refused), unknown = count(CANCEL_OUTCOME.unknown), notSent = count(CANCEL_OUTCOME.notSent);
    if (refused) parts.push(`${refused} Not Cancelled.`);
    if (unknown) parts.push(`${unknown} Could Not Confirm.`);
    if (notSent) parts.push(`${notSent} Not Sent.`);
    if (refused || unknown || notSent) parts.push('Stopped At The First Request That Was Not Confirmed.');
    return parts.join(' ');
}
