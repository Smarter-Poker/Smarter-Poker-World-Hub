/**
 * NO VIP RENEWAL DEPENDS ON ONE STRIPE MESSAGE ARRIVING (2027-01-01).
 *
 * Everything a renewal does for a member hangs off a signed Stripe event: the
 * reminder before the first $20 charge (`invoice.upcoming`), the month, the 25
 * promo chips and 500 Diamonds (`invoice.payment_succeeded`), and the "your
 * card was declined" notice (`invoice.payment_failed`). An event Stripe was not
 * subscribed to, or gave up redelivering after three days, left no trace here:
 * the owed-chips retry reads award rows, and a lost event writes none.
 * `findMissingVipPromoAwards` was written for that gap in December and nothing
 * ever called it.
 *
 * Once an hour (/api/cron/vip-lapse) this asks Stripe what really happened and
 * replays anything we missed through the SAME webhook functions, which are
 * idempotent: one reminder per term, one award per invoice, one notice per
 * failed invoice. It decides no amount and writes nothing itself.
 *
 * Something still missing after its replay is returned in `problems`; the job
 * then fails and raises the normal alert instead of waiting for a member to
 * complain.
 */
import { findMissingVipPromoAwards } from './vipPromoReconciliation.mjs';
import { VIP_NOTICE_TYPES } from './vipLifecycleNotices.mjs';

const HOUR = 3_600_000;
/** Stripe's own notice goes out seven days ahead; this is the same promise. */
export const REMINDER_LEAD_MS = 7 * 24 * HOUR;
/** Longer than Stripe's three days of redelivery, so nothing falls between the two. */
export const LOOKBACK_MS = 5 * 24 * HOUR;
/** An event this fresh is still on its way. */
export const SETTLE_GRACE_MS = HOUR;
const PAGE = 100;
const MAX_PAGES = 10;
const IN_LIST = 100;
const MAX_REPLAYS = 25;

const idOf = (value) => (typeof value === 'string' ? value : value?.id) || null;

async function rows(request, what) {
    const { data, error } = await request;
    if (error || !Array.isArray(data)) throw new Error(`${what}: ${error?.message || 'no answer'}`);
    return data;
}

async function inChunks(values, read) {
    const out = [];
    for (let i = 0; i < values.length; i += IN_LIST) out.push(...await read(values.slice(i, i + IN_LIST)));
    return out;
}

async function recentInvoices(stripe, status, now, stats) {
    const found = [];
    let after;
    for (let page = 0; page < MAX_PAGES; page++) {
        const answer = await stripe.invoices.list({
            status, limit: PAGE, expand: ['data.charge'],
            created: { gte: Math.floor((now - LOOKBACK_MS) / 1000) },
            ...(after ? { starting_after: after } : {}),
        });
        found.push(...answer.data);
        if (!answer.has_more) return found;
        after = answer.data.at(-1)?.id;
    }
    stats.problems.push(`more than ${PAGE * MAX_PAGES} ${status} invoices: the oldest were not checked`);
    return found;
}

/** Members whose first full-price charge is within a week and who were not told. */
async function remindDue(supabase, { remindUpcoming, now, isPastDeadline }, stats) {
    const due = await rows(supabase.from('vip_subscriptions')
        .select('user_id, stripe_subscription_id, current_period_start')
        .eq('status', 'active').eq('tier', 'monthly').eq('cancel_at_period_end', false)
        .like('stripe_subscription_id', 'sub_%')
        // Only a first month can be followed by a FIRST renewal.
        .gte('created_at', new Date(now - 45 * 24 * HOUR).toISOString())
        .gt('current_period_end', new Date(now).toISOString())
        .lte('current_period_end', new Date(now + REMINDER_LEAD_MS).toISOString())
        .order('current_period_end', { ascending: true }).limit(500), 'renewals due');
    if (!due.length) return;
    const told = await inChunks(due.map((row) => row.user_id), (ids) => rows(supabase.from('notifications')
        .select('user_id, created_at').eq('type', VIP_NOTICE_TYPES.firstRenewalReminder)
        // in-list: bounded by IN_LIST (100)
        .in('user_id', ids), 'reminders sent'));
    for (const row of due) {
        if (told.some((n) => n.user_id === row.user_id && Date.parse(n.created_at) >= Date.parse(row.current_period_start))) continue;
        if (isPastDeadline()) { stats.truncated = true; return; }
        try {
            if (await remindUpcoming(row.stripe_subscription_id) === 'done') stats.reminded += 1;
        } catch (error) {
            stats.problems.push(`reminder for ${row.stripe_subscription_id}: ${error?.message || error}`);
        }
    }
}

async function replayMissed(supabase, stripe, { settlePaid, settleFailed, now, isPastDeadline }, stats) {
    const settledBefore = (now - SETTLE_GRACE_MS) / 1000;
    const paid = (await recentInvoices(stripe, 'paid', now, stats))
        .filter((inv) => idOf(inv.subscription) && Number(inv.amount_paid) > 0
            && (inv.status_transitions?.paid_at || inv.created) <= settledBefore);
    const declined = (await recentInvoices(stripe, 'open', now, stats))
        .filter((inv) => idOf(inv.subscription) && inv.billing_reason === 'subscription_cycle'
            && inv.attempt_count > 0 && inv.created <= settledBefore - 3600);
    const subscriptions = [...new Set([...paid, ...declined].map((inv) => idOf(inv.subscription)))];
    if (!subscriptions.length) return;
    // Only VIP: Club Commander bills through the same Stripe account.
    const ledger = new Map((await inChunks(subscriptions, (ids) => rows(supabase.from('vip_subscriptions')
        .select('stripe_subscription_id, status')
        // in-list: bounded by IN_LIST (100)
        .in('stripe_subscription_id', ids), 'VIP ledger'))).map((row) => [row.stripe_subscription_id, row.status]));
    const active = (inv) => ledger.get(idOf(inv.subscription)) === 'active';

    const missingFrom = async (invoices) => {
        const awards = (table) => inChunks(invoices.map((inv) => inv.id), (ids) => rows(supabase.from(table)
            // in-list: bounded by IN_LIST (100)
            .select('stripe_invoice_id').in('stripe_invoice_id', ids), table));
        const signupAwards = await awards('vip_signup_promo_awards');
        const renewalAwards = await awards('vip_renewal_promo_awards');
        const first = (inv) => inv.billing_reason === 'subscription_create';
        const found = findMissingVipPromoAwards({
            paidIntroInvoices: invoices.filter(first), paidRenewalInvoices: invoices.filter((inv) => !first(inv)),
            // A full-price first month is recorded with the renewals.
            signupAwards: [...signupAwards, ...renewalAwards], renewalAwards,
        });
        return [...found.missingIntro, ...found.missingRenewal];
    };

    // A subscription that ended or went past due is the ledger's business, except
    // a renewal paid late: that one reads past_due here until it is replayed.
    const owed = await missingFrom(paid.filter((inv) => active(inv) || ledger.get(idOf(inv.subscription)) === 'past_due'));
    stats.checked = paid.length;
    stats.missed = owed.length;
    const replayed = [];
    for (const invoice of owed.slice(0, MAX_REPLAYS)) {
        if (isPastDeadline()) { stats.truncated = true; break; }
        try {
            await settlePaid(invoice);
            replayed.push(invoice);
        } catch (error) {
            // The platform break holds rewards for minutes; the next hour pays them.
            if (error?.vipFreezeDeferred) { stats.deferred += 1; continue; }
            stats.problems.push(`paid invoice ${invoice.id} was missed and its replay failed: ${error?.message || error}`);
        }
    }
    if (owed.length > MAX_REPLAYS) stats.truncated = true;
    const still = replayed.length ? await missingFrom(replayed) : [];
    stats.recovered = replayed.length - still.length;
    for (const invoice of still) stats.problems.push(`paid invoice ${invoice.id} has no reward recorded after its replay`);

    for (const invoice of declined.filter(active)) {
        if (isPastDeadline()) { stats.truncated = true; break; }
        try {
            await settleFailed(invoice);
            stats.declined += 1;
        } catch (error) {
            stats.problems.push(`declined invoice ${invoice.id} could not be replayed: ${error?.message || error}`);
        }
    }
}

export async function runVipRenewalWatch({
    supabase, stripe, remindUpcoming, settlePaid, settleFailed,
    now = Date.now(), isPastDeadline = () => false,
}) {
    const stats = { reminded: 0, checked: 0, missed: 0, recovered: 0, deferred: 0, declined: 0, truncated: false, problems: [] };
    const deps = { remindUpcoming, settlePaid, settleFailed, now, isPastDeadline };
    // Each half runs whatever happens to the other.
    for (const [name, half] of [
        ['missed renewals', () => replayMissed(supabase, stripe, deps, stats)],
        ['renewal reminders', () => remindDue(supabase, deps, stats)],
    ]) {
        try { await half(); } catch (error) { stats.problems.push(`${name}: ${error?.message || error}`); }
    }
    return stats;
}
