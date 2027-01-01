// LAW: NO VIP RENEWAL DEPENDS ON ONE STRIPE MESSAGE ARRIVING (2027-01-01).
//
// The reminder before the first $20 charge, the month with its 25 chips and 500
// Diamonds, and the declined-card notice each hung off one Stripe event. A lost
// event left no row for any retry to find, and findMissingVipPromoAwards, written
// for exactly that in December, was called by nothing. An hourly job now asks
// Stripe and replays what we missed through the webhook's own handlers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runVipRenewalWatch } from '../src/lib/store/vipRenewalWatch.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const NOW = Date.parse('2027-01-11T23:30:00Z');
const DAY = 86_400_000;
const at = (ms) => new Date(ms).toISOString();
const sec = (ms) => Math.floor(ms / 1000);

/** PostgREST in miniature: every filter the watch uses really filters. */
function database(tables) {
    return { from(name) {
        let data = tables[name] ?? [];
        const q = {
            select: () => q, order: () => q, limit: () => q,
            eq: (c, v) => { data = data.filter((r) => r[c] === v); return q; },
            in: (c, v) => { assert.ok(v.length <= 100); data = data.filter((r) => v.includes(r[c])); return q; },
            like: (c, v) => { data = data.filter((r) => r[c].startsWith(v.replace('%', ''))); return q; },
            gt: (c, v) => { data = data.filter((r) => r[c] > v); return q; },
            gte: (c, v) => { data = data.filter((r) => r[c] >= v); return q; },
            lte: (c, v) => { data = data.filter((r) => r[c] <= v); return q; },
            then: (ok, no) => Promise.resolve({ data, error: tables.fail === name ? { message: 'down' } : null }).then(ok, no),
        };
        return q;
    } };
}
const member = (id, over = {}) => ({
    user_id: `u_${id}`, stripe_subscription_id: `sub_${id}`, status: 'active', tier: 'monthly', cancel_at_period_end: false,
    created_at: at(NOW - 30 * DAY), current_period_start: at(NOW - 30 * DAY), current_period_end: at(NOW + 3 * DAY), ...over,
});
const invoice = (id, over = {}) => ({
    id: `in_${id}`, subscription: `sub_${id}`, status: 'paid', paid: true, amount_paid: 2000, attempt_count: 1,
    billing_reason: 'subscription_cycle', created: sec(NOW - 4 * 3_600_000), ...over,
});
function run({ tables = {}, invoices = [], settle, ...over } = {}) {
    const db = { vip_subscriptions: [], notifications: [], vip_signup_promo_awards: [], vip_renewal_promo_awards: [], ...tables };
    const calls = { reminded: [], paid: [], declined: [] };
    return runVipRenewalWatch({
        supabase: database(db), now: NOW,
        stripe: { invoices: { list: async ({ status, starting_after }) => {
            const all = invoices.filter((i) => i.status === status);
            const from = starting_after ? all.findIndex((i) => i.id === starting_after) + 1 : 0;
            return { data: all.slice(from, from + 2), has_more: all.length > from + 2 };
        } } },
        remindUpcoming: async (id) => { calls.reminded.push(id); return 'done'; },
        settlePaid: async (inv) => { calls.paid.push(inv.id); await (settle ?? ((i) => db.vip_renewal_promo_awards.push({ stripe_invoice_id: i.id })))(inv); },
        settleFailed: async (inv) => { calls.declined.push(inv.id); },
        ...over,
    }).then((stats) => ({ stats, calls }));
}

test('a member a week from the first $20 charge is told once, and only when it will happen', async () => {
    const { calls, stats } = await run({ tables: {
        vip_subscriptions: [member('due'), member('told'), member('cancelling', { cancel_at_period_end: true }),
            member('later', { current_period_end: at(NOW + 9 * DAY) }), member('yearly', { tier: 'yearly' }),
            member('old', { created_at: at(NOW - 90 * DAY) }), member('lapsed', { status: 'past_due' })],
        notifications: [{ user_id: 'u_told', type: 'vip_first_renewal_reminder', created_at: at(NOW - DAY) }],
    } });
    assert.deepEqual(calls.reminded, ['sub_due']);
    assert.equal(stats.reminded, 1);
});

test('a paid renewal we never heard about is settled, and one already rewarded is left alone', async () => {
    const { calls, stats } = await run({
        tables: { vip_subscriptions: [member('lost'), member('fine'), member('late', { status: 'past_due' }), member('gone', { status: 'canceled' })],
            vip_renewal_promo_awards: [{ stripe_invoice_id: 'in_fine' }] },
        invoices: [invoice('fine'), invoice('lost'), invoice('late'), invoice('gone'), invoice('commander'),
            invoice('fresh', { subscription: 'sub_fine', created: sec(NOW - 60_000) }),
            invoice('refunded', { subscription: 'sub_fine', charge: { refunded: true } })],
    });
    assert.deepEqual(calls.paid, ['in_lost', 'in_late']);
    assert.deepEqual([stats.missed, stats.recovered, stats.problems], [2, 2, []]);
});

test('a paid $1 or full-price first month is found the same way', async () => {
    const first = (id) => invoice(id, { billing_reason: 'subscription_create' });
    const { calls } = await run({
        tables: { vip_subscriptions: [member('a'), member('b'), member('c')],
            vip_signup_promo_awards: [{ stripe_invoice_id: 'in_a' }], vip_renewal_promo_awards: [{ stripe_invoice_id: 'in_b' }] },
        invoices: [first('a'), first('b'), first('c')],
    });
    assert.deepEqual(calls.paid, ['in_c']);
});

test('a reward still missing after its replay fails the job; a platform break only waits', async () => {
    const tables = { vip_subscriptions: [member('lost')] };
    const stuck = await run({ tables, invoices: [invoice('lost')], settle: async () => {} });
    assert.match(stuck.stats.problems.join(), /in_lost has no reward recorded/);
    const held = await run({ tables, invoices: [invoice('lost')], settle: async () => { throw Object.assign(new Error('frozen'), { vipFreezeDeferred: true }); } });
    assert.deepEqual([held.stats.deferred, held.stats.problems], [1, []]);
});

test('a declined card whose event was lost is replayed until the ledger knows', async () => {
    const open = (id) => invoice(id, { status: 'open', paid: false, amount_paid: 0 });
    const { calls } = await run({
        tables: { vip_subscriptions: [member('lost'), member('known', { status: 'past_due' })] },
        invoices: [open('lost'), open('known'), { ...open('untried'), subscription: 'sub_lost', attempt_count: 0 }],
    });
    assert.deepEqual(calls.declined, ['in_lost']);
});

test('one half failing never stops the other, and it is reported', async () => {
    const { calls, stats } = await run({ tables: { vip_subscriptions: [member('due')] },
        stripe: { invoices: { list: async () => { throw new Error('stripe is down'); } } } });
    assert.deepEqual(calls.reminded, ['sub_due']);
    assert.match(stats.problems.join(), /missed renewals: stripe is down/);
});

test('the hourly job runs the watch through the webhook\'s own handlers and fails out loud', () => {
    const job = read('pages/api/cron/vip-lapse.js');
    const hook = read('pages/api/store/webhooks/stripe.js');
    assert.match(job, /await runVipRenewalWatch\(\{[\s\S]*?\.\.\.vipRenewalReplay/);
    assert.match(job, /if \(renewalWatch\.problems\.length\) \{\s+res\.cronFailureReason/);
    assert.match(hook, /settlePaid: \(invoice\) => handleInvoicePaymentSucceeded\(invoice\)/);
    assert.match(hook, /settleFailed: \(invoice\) => handleInvoicePaymentFailed\(invoice\)/);
    assert.match(hook, /return handleInvoiceUpcoming\(\{ \.\.\.preview, subscription: subscriptionId \}\)/);
    const { crons } = JSON.parse(read('vercel.json'));
    assert.equal(crons.find((c) => c.path === '/api/cron/vip-lapse').schedule, '0 * * * *');
    assert.match(read('src/lib/store/vipRenewalWatch.mjs'), /findMissingVipPromoAwards\(/);
});
