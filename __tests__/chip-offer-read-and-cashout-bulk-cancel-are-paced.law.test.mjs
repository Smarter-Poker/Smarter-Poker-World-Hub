/**
 * LAW: THE CHIP OFFER BANNER ASKS AT ITS OWN PACE, AND THE OPERATOR'S BULK
 * CASHOUT CANCEL STAYS INSIDE THE CASHIER CAP AND TELLS THE TRUTH
 * (CHIP-OFFER-READ-IS-PACED-1, CASHOUT-BULK-CANCEL-IS-PACED-1, 2026-12-21)
 *
 * 1. Production, 2026-12-21 04:23 UTC: 119 refusals in one minute on
 *    /api/club-arena/my-pending-chip-offer (120 reads a minute). The banner on
 *    every page asked again on every `storage` event, which a browser sends
 *    for every key any other page of the site saves.
 * 2. Stable Admin Cashier: one POST per selected cashout with no pace against
 *    a cap of 20 a minute, so everything past the 20th was refused while the
 *    loop kept sending.
 *
 * Both are driven here against the REAL limiter at the REAL caps, on a clock
 * this file passes in (no global timers, no wall clock).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { rateLimit, LIMITS } from '../src/lib/apiRateLimit.js';
import {
    CHIP_OFFER_PATH, CHIP_OFFER_MIN_GAP_MS, CHIP_OFFER_CEILING_PER_MINUTE,
    createPendingChipOfferReader, isSignInStorageEvent,
} from '../src/lib/seo/pendingChipOfferRead.mjs';
import { CASHOUT_DECISION_LIMIT, BULK_CANCEL_BUDGET, BULK_CANCEL_HEADROOM } from '../src/lib/club-arena/cashoutDecisionBudget.mjs';
import {
    CANCEL_OUTCOME, cancelCashoutsPaced, cancelProgressText, cancelSummaryText, classifyCancelFailure,
} from '../src/lib/club-arena/pacedCashoutCancel.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(ROOT + rel, 'utf8');
const require = createRequire(import.meta.url);

// A server that runs the real limiter. Each test gets its own caller address
// so counters never leak between tests; `clock.t` is the only time there is.
let callers = 0;
function limitedServer(limit, scope, clock) {
    const address = `203.0.113.${(callers += 1)}`;
    const realNow = Date.now;
    return (path) => {
        Date.now = () => clock.t;
        try {
            const result = rateLimit({ headers: {}, url: path, socket: { remoteAddress: address } }, { ...limit, scope });
            return { ok: result.ok, retryAfter: Math.max(1, Math.ceil((result.reset - clock.t) / 1000)) };
        } finally {
            Date.now = realNow;
        }
    };
}

const token = (sub) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;
const response = (status, body, retryAfter) => ({
    status, ok: status >= 200 && status < 300,
    headers: { get: (name) => (String(name).toLowerCase() === 'retry-after' && retryAfter ? String(retryAfter) : null) },
    json: async () => body,
});

test('a storage event for any key but the sign-in keys is not a reason to ask', () => {
    for (const key of ['sp-table-layout', 'messenger-draft', 'cashout-terminal:v1:abc', 'sp_kings_club_offer_banner_dismissed_v1']) {
        assert.equal(isSignInStorageEvent({ type: 'storage', key }), false, key);
    }
    assert.equal(isSignInStorageEvent({ type: 'storage', key: 'smarter-poker-auth' }), true);
    assert.equal(isSignInStorageEvent({ type: 'storage', key: 'sb-kuklfnapbkmacvwxktbh-auth-token' }), true);
    assert.equal(isSignInStorageEvent({ type: 'storage', key: null }), true, 'a cleared store is a sign-out');
    assert.equal(isSignInStorageEvent({ type: 'smarter-auth-changed' }), true);
    assert.equal(isSignInStorageEvent(undefined), true, 'the first check on mount has no event');
});

test('five sign-in events a second for a minute never reach the route cap', async () => {
    const clock = { t: 1_800_000_000_000 };
    const server = limitedServer(LIMITS.read, '', clock);
    let asked = 0, refused = 0;
    const reader = createPendingChipOfferReader({
        now: () => clock.t,
        fetch: async (path) => {
            asked += 1;
            const verdict = server(path);
            if (!verdict.ok) { refused += 1; return response(429, { error: 'Too many requests', retryAfter: verdict.retryAfter }, verdict.retryAfter); }
            return response(200, { success: true, hasOffer: true, chips: 25 });
        },
    });
    const who = token('11111111-1111-4111-8111-111111111111');
    for (let i = 0; i < 300; i += 1) {
        const offer = await reader.read(who);
        assert.equal(offer?.chips, 25, 'every caller gets the answer');
        clock.t += 200;
    }
    assert.equal(refused, 0);
    assert.ok(asked <= CHIP_OFFER_CEILING_PER_MINUTE, `asked ${asked} times in a minute`);
    assert.ok(CHIP_OFFER_CEILING_PER_MINUTE * 10 <= LIMITS.read.max, 'ten open pages of one account still fit the cap');
    assert.ok(CHIP_OFFER_MIN_GAP_MS >= 10_000);
});

test('callers that arrive while a request is in flight share it', async () => {
    let asked = 0, release;
    const gate = new Promise((resolve) => { release = resolve; });
    const reader = createPendingChipOfferReader({
        now: () => 5_000,
        fetch: async () => { asked += 1; await gate; return response(200, { success: true, hasOffer: false }); },
    });
    const who = token('22222222-2222-4222-8222-222222222222');
    const all = [reader.read(who), reader.read(who), reader.read(who)];
    release();
    assert.deepEqual(await Promise.all(all), [null, null, null]);
    assert.equal(asked, 1);
});

test('after a refusal nothing is asked until the time the server named', async () => {
    const clock = { t: 10_000 };
    let asked = 0;
    const reader = createPendingChipOfferReader({
        now: () => clock.t,
        fetch: async (path) => { asked += 1; assert.equal(path, CHIP_OFFER_PATH); return response(429, { error: 'Too many requests', retryAfter: 45 }, 45); },
    });
    const who = token('33333333-3333-4333-8333-333333333333');
    assert.equal(await reader.read(who), null);
    assert.equal(asked, 1);
    // The gap has passed but the refused window has not.
    clock.t += CHIP_OFFER_MIN_GAP_MS + 1_000;
    await reader.read(who);
    // A different account in the same page is held by the same refusal.
    await reader.read(token('44444444-4444-4444-8444-444444444444'));
    assert.equal(asked, 1, 'nothing left the page inside the refused window');
    assert.ok(reader.refusedForMs() > 0);
    clock.t += 45_000;
    await reader.read(who);
    assert.equal(asked, 2);
});

test('a new account is asked at once, and a claimed offer is not shown again from memory', async () => {
    const clock = { t: 0 };
    const seen = [];
    const reader = createPendingChipOfferReader({
        now: () => clock.t,
        fetch: async (_path, init) => { seen.push(init.headers.Authorization); return response(200, { success: true, hasOffer: true, chips: 25 }); },
    });
    const first = token('55555555-5555-4555-8555-555555555555'), second = token('66666666-6666-4666-8666-666666666666');
    await reader.read(first);
    clock.t += 1_000;
    await reader.read(second);
    assert.equal(seen.length, 2);
    reader.forget();
    clock.t += 1_000;
    assert.equal(await reader.read(second), null, 'inside the gap the claimed offer is gone');
    assert.equal(seen.length, 2);
});

test('the banner uses the shared reader and filters storage events', () => {
    const banner = read('src/components/seo/KingsClubOfferBanner.jsx');
    assert.match(banner, /if \(!isSignInStorageEvent\(event\)\) return;/);
    assert.match(banner, /pendingChipOfferReader\.read\(token\)/);
    assert.match(banner, /pendingChipOfferReader\.forget\(\)/);
    assert.doesNotMatch(banner, /fetch\(\s*['"`]\/api\/club-arena\/my-pending-chip-offer/, 'the banner never asks the route directly');
});

// ── bulk cashout cancel ─────────────────────────────────────────────────────

function cashier(clock, { failAt = null } = {}) {
    const server = limitedServer(CASHOUT_DECISION_LIMIT, ':club-arena/approve-cashout', clock);
    const sentIds = [];
    return {
        sentIds,
        options: {
            now: () => clock.t,
            sleep: async (ms) => { clock.t += ms; },
            ledger: [],
            prepare: async (row) => `op-${row.id}`,
            send: async (row, operationId) => {
                assert.equal(operationId, `op-${row.id}`);
                sentIds.push(row.id);
                clock.t += 400;
                const verdict = server('/api/club-arena/approve-cashout');
                if (!verdict.ok) throw Object.assign(new Error('Too many requests'), { status: 429, retryAfter: verdict.retryAfter });
                if (failAt && failAt.id === row.id) throw failAt.error;
            },
        },
    };
}
const rowsOf = (n) => Array.from({ length: n }, (_, i) => ({ id: `c${i + 1}` }));

test('fifty selected cashouts are all cancelled and the real limiter never refuses one', async () => {
    const clock = { t: 1_900_000_000_000 };
    const desk = cashier(clock);
    const started = clock.t;
    const lines = [];
    const run = await cancelCashoutsPaced(rowsOf(50), { ...desk.options, onProgress: (p) => lines.push(cancelProgressText(p)) });
    assert.equal(run.cancelled, 50);
    assert.equal(run.stopped, false);
    assert.equal(desk.sentIds.length, 50, 'each request sent exactly once');
    assert.ok(run.outcomes.every((entry) => entry.ok && entry.outcome === CANCEL_OUTCOME.cancelled));
    assert.ok(lines.includes('Cancelled 12 Of 50'), 'true progress is shown');
    assert.ok(lines.some((line) => /^Cancelled 12 Of 50\. Next Request In \d+ Seconds, To Stay Inside The Cashier Limit\.$/.test(line)));
    assert.equal(cancelSummaryText(run), 'Cancelled 50 Of 50.');
    assert.ok(clock.t - started > 4 * 60_000, 'the part over the budget waited');
});

test('the budget leaves room for single decisions and the route reads the same cap', () => {
    assert.ok(BULK_CANCEL_BUDGET < CASHOUT_DECISION_LIMIT.max);
    assert.ok(BULK_CANCEL_HEADROOM >= 5);
    const { ENDPOINT_LIMITS } = require('../src/lib/poker-engine/RateLimiter.js');
    assert.equal(ENDPOINT_LIMITS['club-arena/approve-cashout'], CASHOUT_DECISION_LIMIT.max);
    assert.equal(CASHOUT_DECISION_LIMIT.max, 20, 'the cap did not go up');
});

test('a short list is not delayed', async () => {
    const clock = { t: 0 };
    const desk = cashier(clock);
    await cancelCashoutsPaced(rowsOf(BULK_CANCEL_BUDGET), desk.options);
    assert.equal(clock.t, BULK_CANCEL_BUDGET * 400);
});

test('an unknown outcome stops the run, is never sent again, and the rest is reported as not sent', async () => {
    for (const error of [
        Object.assign(new Error('No Answer Within 30 Seconds'), { timeout: true, code: 'CLIENT_TIMEOUT', name: 'TimeoutError' }),
        Object.assign(new Error('Request Failed (502)'), { status: 502 }),
        new TypeError('Failed to fetch'),
        new Error('Cancellation Receipt Could Not Be Confirmed. Retain This Request And Check Its Status.'),
    ]) {
        const clock = { t: 0 };
        const desk = cashier(clock, { failAt: { id: 'c4', error } });
        const run = await cancelCashoutsPaced(rowsOf(8), desk.options);
        assert.deepEqual(desk.sentIds, ['c1', 'c2', 'c3', 'c4'], 'nothing is sent after it, and it is sent once');
        assert.equal(run.cancelled, 3);
        assert.equal(run.outcomes[3].outcome, CANCEL_OUTCOME.unknown);
        assert.match(run.outcomes[3].message, /^Could Not Confirm\./);
        assert.ok(run.outcomes.slice(4).every((entry) => entry.outcome === CANCEL_OUTCOME.notSent && entry.ok === false));
        assert.equal(cancelSummaryText(run), 'Cancelled 3 Of 8. 1 Could Not Confirm. 4 Not Sent. Stopped At The First Request That Was Not Confirmed.');
    }
});

test('a refusal stops the run and says plainly what was and was not done', async () => {
    const clock = { t: 0 };
    const desk = cashier(clock, { failAt: { id: 'c2', error: Object.assign(new Error('Cashout club changed.'), { status: 409 }) } });
    const run = await cancelCashoutsPaced(rowsOf(4), desk.options);
    assert.deepEqual(desk.sentIds, ['c1', 'c2']);
    assert.equal(run.outcomes[1].outcome, CANCEL_OUTCOME.refused);
    assert.equal(run.outcomes[1].message, 'Not Cancelled. Cashout club changed.');
    assert.equal(cancelSummaryText(run), 'Cancelled 1 Of 4. 1 Not Cancelled. 2 Not Sent. Stopped At The First Request That Was Not Confirmed.');

    // Another tab used the allowance: the 429 is a refusal, and nothing follows it.
    const busy = { t: 0 };
    const server = limitedServer(CASHOUT_DECISION_LIMIT, ':club-arena/approve-cashout', busy);
    for (let i = 0; i < CASHOUT_DECISION_LIMIT.max; i += 1) server('/api/club-arena/approve-cashout');
    const sent = [];
    const second = await cancelCashoutsPaced(rowsOf(3), {
        now: () => busy.t, sleep: async (ms) => { busy.t += ms; }, ledger: [],
        send: async (row) => {
            sent.push(row.id);
            const verdict = server('/api/club-arena/approve-cashout');
            if (!verdict.ok) throw Object.assign(new Error('Too many requests'), { status: 429, retryAfter: verdict.retryAfter });
        },
    });
    assert.deepEqual(sent, ['c1'], 'nothing is sent into the refused minute');
    assert.match(second.outcomes[0].message, /^Not Cancelled\. The Server Asked For A Pause\. Wait \d+ Seconds Before Sending The Rest\.$/);
    assert.equal(second.cancelled, 0);
});

test('a request that could not be prepared was not sent', async () => {
    const sent = [];
    const run = await cancelCashoutsPaced(rowsOf(2), {
        now: () => 0, sleep: async () => {}, ledger: [],
        prepare: async () => { throw new Error('Durable cashout retry storage is unavailable.'); },
        send: async (row) => { sent.push(row.id); },
    });
    assert.deepEqual(sent, []);
    assert.ok(run.outcomes.every((entry) => entry.outcome === CANCEL_OUTCOME.notSent));
});

test('failures are classified by what the server said, never by hope', () => {
    assert.equal(classifyCancelFailure({ status: 429 }), CANCEL_OUTCOME.refused);
    assert.equal(classifyCancelFailure({ status: 403 }), CANCEL_OUTCOME.refused);
    assert.equal(classifyCancelFailure({ status: 408 }), CANCEL_OUTCOME.unknown);
    assert.equal(classifyCancelFailure({ status: 500 }), CANCEL_OUTCOME.unknown);
    assert.equal(classifyCancelFailure({ name: 'AbortError' }), CANCEL_OUTCOME.unknown);
    assert.equal(classifyCancelFailure(new Error('anything')), CANCEL_OUTCOME.unknown);
});

test('operator text is Title Case with no em dash and no currency sign', () => {
    const texts = [
        cancelProgressText({ cancelled: 12, total: 30 }), cancelProgressText({ cancelled: 12, total: 30, waitingMs: 41_000 }),
        cancelSummaryText({ cancelled: 1, total: 4, outcomes: [{ outcome: 'refused' }, { outcome: 'unknown' }, { outcome: 'notSent' }] }),
    ];
    for (const text of texts) {
        assert.doesNotMatch(text, /[\u2014$]/);
        for (const word of text.split(/\s+/)) assert.match(word, /^[A-Z0-9]/, `"${word}" in "${text}"`);
    }
});

test('the cashier panel sends through the paced sender and keeps unknown outcomes out of the retry selection', () => {
    const panel = read('src/components/horses/CashierPanel.jsx');
    assert.match(panel, /await cancelCashoutsPaced\(rows, \{/);
    assert.doesNotMatch(panel, /for \(const row of rows\)/, 'no unpaced loop over the selected cashouts');
    assert.match(panel, /outcome\.outcome === CANCEL_OUTCOME\.refused \|\| outcome\.outcome === CANCEL_OUTCOME\.notSent/);
    assert.match(panel, /'X-Idempotency-Key': operationId/);
    assert.match(read('src/components/horses/useOperatorFetch.js'), /err\.retryAfter = Number\(body\.retryAfter\)/);
});
