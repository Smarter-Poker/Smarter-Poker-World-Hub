/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  CRON: /api/cron/vip-stipend
 *  Schedule: daily  (e.g. "15 9 * * *")  — see "WHY DAILY" below.
 *
 *  Pays both monthly VIP Diamond benefits:
 *    • 500 Diamonds for a verified Yearly Card subscription, in each month
 *      between its payments. A monthly member is paid by their invoice.
 *    • 2,000 promotional Diamonds for Lifetime VIP members who held Lifetime
 *      before the current Chicago month began. Each Lifetime lot expires 90
 *      days after issue and is retired through The Mint when unused.
 *
 *  src/data/diamondStoreData.js has advertised "500 Bonus Diamonds Credited
 *  Every Month" in VIP_BENEFITS since the store shipped. Nothing ever paid it.
 *  This route is that promise, implemented.
 *
 *  ─── THE MONEY ────────────────────────────────────────────────────────────
 *  1 💎 = $0.01. 500 💎 = $5.00 per subscriber per month against a $19.99/mo
 *  ($16.67/mo annualised) subscription. That is ~25-30% of the subscription
 *  price going straight back out. Paying it to ONE ineligible account is a
 *  pure $5/month loss; paying it to a farm is unbounded.
 *
 *  ─── WHO GETS PAID (and why the profiles flag is NOT enough) ──────────────
 *  `profiles.is_vip` / `profiles.vip_tier` CANNOT be trusted as proof of
 *  payment:
 *    • the 30-day signup trial writes vip_tier = 'monthly' with no payment at
 *      all (supabase/migrations/20260330120000_vip_paywall_30day_trial.sql),
 *    • /api/sms/verify-otp granted a free VIP window for verifying a phone
 *      until 2026-12-17 (it now pays 500 Diamonds and no VIP), and those
 *      windows are still running for some accounts,
 *    • before the v2 migration, users could self-set is_vip / vip_tier
 *      directly through PostgREST.
 *  Every monthly charge settles through its signed invoice, the first full-price
 *  month of a returning member included (2026-12-25). This route used to pay
 *  that first month by calendar month, so a member who paid after the last run
 *  of a month was never paid at all. It pays only the months of a yearly plan.
 *  Never infer a paid monthly charge from a row age or a grace period.
 *
 *  ─── IDEMPOTENCY ─────────────────────────────────────────────────────────
 *  Two independent locks, both required:
 *    1. p_reference_id = `vip_stipend_<userId>_<YYYY-MM>` — user-scoped
 *       (diamond_transactions.reference_id is UNIQUE GLOBALLY, so an unscoped
 *       id would let the first payee block every other subscriber) and
 *       month-scoped. A second call in the same month returns 'duplicate'.
 *    2. award_diamonds_v2 serializes awards and enforces the catalog limits.
 *  The YYYY-MM key is computed in America/Chicago to match the calendar month
 *  window award_diamonds_v2 uses.
 *
 *  ─── WHY DAILY, NOT MONTHLY ──────────────────────────────────────────────
 *  A once-a-month run means anyone who subscribes on the 2nd waits 30 days,
 *  and one failed run silently skips a whole month for everyone. Running
 *  daily is safe precisely because it is idempotent: every already-paid
 *  subscriber comes back 'duplicate' and costs nothing. Monthly ("0 10 1 * *")
 *  also works if you prefer a single billing event.
 *
 *  Auth: the repo's standard cron guard (validateCronAuth) —
 *        `x-cron-secret: <CRON_SECRET>` or `Authorization: Bearer <CRON_SECRET>`
 *        (header only; a secret in the query string is refused).
 *
 *  Query params:
 *    ?dry=1    resolve the eligible set and report it, award nothing.
 *    ?limit=N  cap awards this run (default MAX_AWARDS_PER_RUN).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { createClient } from '@supabase/supabase-js';
import Stripe from 'stripe';
import { validateCronAuth } from '../../../src/utils/cron-auth';
import { withCronHealth } from '../../../src/lib/cronHealth';
import { redriveOwedVipRenewalChips } from '../../../src/lib/store/vipRenewalChipRedrive.mjs';
import { ensureStripeWebhookEvents } from '../store/webhooks/stripe-ensure';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !key) return null;
        _supabase = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return _supabase;
}

export const config = { maxDuration: 120 };

/* ── Tunables ─────────────────────────────────────────────────────────────── */
const CHUNK_SIZE          = 200;   // user/reference ids per batched PostgREST .in(...) query
const PAGE_SIZE           = 500;   // rows pulled from vip_subscriptions per query
const AWARD_CHUNK         = 25;    // concurrent award_diamonds_v2 / lifetime grant RPCs
const MAX_AWARDS_PER_RUN  = 5000;  // hard ceiling per benefit class
const MAX_PAGES           = 40;    // 40 x 500 = 20,000 subscription rows scanned
const EXPIRY_CHUNK        = 10;    // members one expiry call retires; each costs ~0.2 s of the database's 8 s limit
const DEADLINE_MS         = 45_000; // explicit time budget guard; remaining users finish next run

/* Statuses Stripe considers a live, billable subscription. 'past_due' and
   'unpaid' are deliberately excluded — we do not pay a stipend to someone
   whose card is failing. */
const PAYING_STATUSES = ['active'];

/**
 * Calendar month key (YYYY-MM) in America/Chicago — the same timezone
 * award_diamonds_v2 anchors its month window to.
 */
function chicagoMonthKey(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Chicago',
        year: 'numeric',
        month: '2-digit',
    }).formatToParts(date);

    const year  = parts.find(p => p.type === 'year')?.value;
    const month = parts.find(p => p.type === 'month')?.value;
    return `${year}-${month}`;
}

/**
 * Retire overdue unused Lifetime lots, a few members a call. Each call commits
 * on its own, so one that is cancelled loses only itself. Answers what stopped
 * it, or null once nothing is due. A lot still waiting cannot be spent: the
 * wallet retires a member's overdue lots before it takes a spend from them.
 */
async function retireOverdueLifetimeLots(supabase, stats, isPastDeadline) {
    const asOf = new Date().toISOString();
    for (;;) {
        if (isPastDeadline()) {
            stats.truncated = true;
            return 'more lots are due than this run had time for';
        }
        const { data, error } = await supabase.rpc('expire_lifetime_vip_diamond_lots', {
            p_limit: EXPIRY_CHUNK, p_as_of: asOf,
        });
        if (error || !data?.success) return error?.message || data?.error || 'no answer';
        const users = Number(data.users) || 0;
        stats.expiredUsers += users;
        stats.expiredDiamonds += Number(data.expired) || 0;
        if (users < EXPIRY_CHUNK) return null;
    }
}

async function handler(req, res) {
    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }

    if (!validateCronAuth(req)) {
        return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    const supabase = getSupabase();
    if (!supabase) {
        // award_diamonds_v2 is GRANTed to service_role ONLY. No anon fallback:
        // it would 42501 on every row and report a successful no-op run.
        console.error('[cron/vip-stipend] SUPABASE_SERVICE_ROLE_KEY is not configured - stipend NOT running.');
        return res.status(500).json({ success: false, error: 'Service role key not configured' });
    }

    const startedAt = Date.now();
    const deadlineAt = startedAt + DEADLINE_MS;
    const isPastDeadline = () => Date.now() >= deadlineAt;
    const dryRun   = req.query?.dry === '1';
    const monthKey = chicagoMonthKey();

    const parsedLimit = parseInt(req.query?.limit, 10);
    const maxAwards   = Number.isFinite(parsedLimit) && parsedLimit > 0
        ? Math.min(parsedLimit, MAX_AWARDS_PER_RUN)
        : MAX_AWARDS_PER_RUN;

    const periodFloorISO = new Date(startedAt).toISOString();

    const stats = {
        scanned:        0,   // vip_subscriptions rows examined
        eligible:       0,   // distinct users that passed the paid-subscription test
        awarded:        0,   // stipends actually paid this run
        diamonds:       0,   // total diamonds paid this run
        alreadyPaid:    0,   // duplicate / action_limit — already had it this month
        notEligible:    0,   // rejected by award_diamonds_v2's own VIP check
        capped:         0,   // budget_exhausted / monthly_cap
        failed:         0,   // RPC errors
        monthlyPaidByInvoice: 0, // monthly subscribers: each charge pays through its own invoice
        truncated:      false,
        budgetExhausted: false,
        lifetimeScanned: 0,
        lifetimeEligible: 0,
        lifetimeAwarded: 0,
        lifetimeDiamonds: 0,
        lifetimeAlreadyGranted: 0,
        lifetimeNotEligible: 0,
        lifetimeFailed: 0,
        renewalChips: null, // owed 25-chip renewal awards retried this run
        stripeEvents: null, // does Stripe send every event the webhook handles
        expiredUsers: 0,
        expiredDiamonds: 0,
    };

    /* Reasons worth a human's attention, keyed by reason string. */
    const rejectionSamples = {};

    try {
        // ═══════════════════════════════════════════════════════════════════
        // STEP 1 — resolve the PAYING subscriber set from vip_subscriptions.
        // This is the eligibility gate. profiles is never consulted here.
        // ═══════════════════════════════════════════════════════════════════
        const eligibleUserIds = new Set();
        for (let page = 0; page < MAX_PAGES; page++) {
            if (isPastDeadline()) {
                stats.truncated = true;
                stats.budgetExhausted = true;
                break;
            }
            const from = page * PAGE_SIZE;
            const to   = from + PAGE_SIZE - 1;

            const { data: rows, error: fetchError } = await supabase
                .from('vip_subscriptions')
                .select('user_id, stripe_subscription_id, status, tier, current_period_end, created_at')
                .in('status', PAYING_STATUSES)
                .not('stripe_subscription_id', 'is', null)
                /* Issue #771.2 — the non-null test exists to prove CASH was
                   paid, but purchaseVipWithDiamonds writes a placeholder id
                   ('diamond_<uid>_<ts>') into the same column, which is
                   non-null and sails through. A diamond-bought VIP minting a
                   500-diamond monthly stipend is the economy paying itself.
                   The placeholder rows are excluded by their own prefix; a
                   real Stripe subscription id is 'sub_…' and is unaffected. */
                .not('stripe_subscription_id', 'like', 'diamond_%')
                .order('created_at', { ascending: true })
                .range(from, to);

            if (fetchError) {
                console.error('[cron/vip-stipend] vip_subscriptions fetch failed:', fetchError.message);
                return res.status(500).json({ success: false, error: fetchError.message, stats });
            }

            if (!rows || rows.length === 0) break;

            stats.scanned += rows.length;

            for (const row of rows) {
                if (!row.user_id) continue;

                if (row.status !== 'active' || !row.current_period_end
                    || row.current_period_end <= periodFloorISO) continue;
                if (row.tier === 'monthly') {
                    stats.monthlyPaidByInvoice += 1;
                    continue;
                }
                if (row.tier === 'yearly') eligibleUserIds.add(row.user_id);
            }

            if (rows.length < PAGE_SIZE) break;
            if (page === MAX_PAGES - 1) stats.truncated = true;
        }

        const userIds = Array.from(eligibleUserIds).slice(0, maxAwards);
        stats.eligible = eligibleUserIds.size;

        if (eligibleUserIds.size > userIds.length) stats.truncated = true;

        if (dryRun) {
            const { count: lifetimeCount, error: lifetimeCountError } = await supabase
                .from('profiles')
                .select('id', { count: 'exact', head: true })
                .eq('is_vip', true)
                .eq('vip_tier', 'lifetime')
                .not('is_horse', 'is', true);
            if (lifetimeCountError) {
                return res.status(500).json({
                    success: false,
                    error: lifetimeCountError.message,
                    stats,
                });
            }
            stats.lifetimeEligible = lifetimeCount || 0;
            return res.status(200).json({
                success: true,
                dryRun: true,
                month: monthKey,
                stats,
                sampleUserIds: userIds.slice(0, 20),
                timestamp: new Date().toISOString(),
            });
        }

        // ═══════════════════════════════════════════════════════════════════
        // STEP 2 — batch pre-filter already-paid subscribers for this month,
        // then award remaining unpaid subscribers in bounded concurrent chunks.
        //
        // Why this cron previously took 10.3 s every morning: on days 2..31 of
        // every month, 99% of VIP subscribers already received
        // `vip_stipend_<userId>_<monthKey>`, yet the handler invoked
        // `award_diamonds_v2` (advisory lock + profiles FOR UPDATE) for every
        // subscriber individually just to receive `{ reason: 'duplicate' }`.
        // Pre-filtering `diamond_transactions` in CHUNK_SIZE=200 `.in(...)`
        // batches reduces steady-state daily runs from O(N) locking RPCs to
        // ceil(N/200) indexed SELECTs while `award_diamonds_v2` retains the
        // authoritative unique reference_id lock for every actual award.
        // ═══════════════════════════════════════════════════════════════════
        const unpaidUserIds = [];
        for (let i = 0; i < userIds.length; i += CHUNK_SIZE) {
            const chunk = userIds.slice(i, i + CHUNK_SIZE);
            const refByUser = new Map(chunk.map((uid) => [uid, `vip_stipend_${uid}_${monthKey}`]));
            const refChunk = Array.from(refByUser.values());
            let paidRefs = null;
            try {
                const { data: txRows, error: txErr } = await supabase
                    .from('diamond_transactions')
                    .select('reference_id')
                    // in-list: bounded by CHUNK_SIZE (200)
                    .in('reference_id', refChunk);
                if (!txErr && Array.isArray(txRows)) {
                    paidRefs = new Set(txRows.map((r) => r?.reference_id).filter(Boolean));
                }
            } catch {
                paidRefs = null; // fall through safely to award_diamonds_v2 idempotency
            }

            for (const uid of chunk) {
                if (paidRefs && paidRefs.has(refByUser.get(uid))) {
                    stats.alreadyPaid += 1;
                    rejectionSamples.duplicate = (rejectionSamples.duplicate || 0) + 1;
                } else {
                    unpaidUserIds.push(uid);
                }
            }
        }

        for (let i = 0; i < unpaidUserIds.length; i += AWARD_CHUNK) {
            if (isPastDeadline()) {
                stats.truncated = true;
                stats.budgetExhausted = true;
                break;
            }
            const chunk = unpaidUserIds.slice(i, i + AWARD_CHUNK);

            const results = await Promise.all(chunk.map(async (userId) => {
                try {
                    const { data, error } = await supabase.rpc('award_diamonds_v2', {
                        p_user_id:      userId,
                        p_action_key:   'vip_stipend',
                        p_reference_id: `vip_stipend_${userId}_${monthKey}`,
                        p_target_id:    null,
                        p_metadata:     { source: 'cron_vip_stipend', month: monthKey },
                    });
                    if (error) return { userId, error };
                    return { userId, data };
                } catch (err) {
                    return { userId, error: { message: err?.message || String(err) } };
                }
            }));

            for (const r of results) {
                if (r.error) {
                    stats.failed += 1;
                    if (stats.failed <= 5) {
                        console.warn('[cron/vip-stipend] award failed for', r.userId, '-', r.error.message);
                    }
                    continue;
                }

                const result = r.data || {};

                if (result.success === true && result.awarded === 500) {
                    stats.awarded  += 1;
                    stats.diamonds += result.awarded || 0;
                    continue;
                }

                const reason = result.reason || 'unknown';
                if (!rejectionSamples[reason]) rejectionSamples[reason] = 0;
                rejectionSamples[reason] += 1;

                if (reason === 'duplicate' || reason === 'action_limit') {
                    stats.alreadyPaid += 1;
                } else if (reason === 'not_eligible') {
                    // The user pays Stripe but profiles.is_vip / vip_tier /
                    // vip_expires_at do not reflect it — award_diamonds_v2
                    // refuses. F2 is FIXED (2026-08-27): the Stripe webhook
                    // writes all three fields on checkout AND pushes
                    // vip_expires_at forward on every renewal, and
                    // vip_subscriptions held ZERO rows when this was verified,
                    // so there is nobody to backfill. If this counter ever
                    // goes nonzero now, a webhook delivery was missed — check
                    // Stripe's event log before suspecting this cron.
                    stats.notEligible += 1;
                } else {
                    stats.capped += 1;
                }
            }
        }

        // Lifetime is a distinct contract, not a larger recurring stipend.
        // The database proves eligibility as of the first instant of the
        // Chicago month and owns both idempotency and the 90-day lot.
        const lifetimeUserIds = [];
        for (let page = 0; page < MAX_PAGES && lifetimeUserIds.length < maxAwards; page++) {
            if (isPastDeadline()) {
                stats.truncated = true;
                stats.budgetExhausted = true;
                break;
            }
            const from = page * PAGE_SIZE;
            const to = from + PAGE_SIZE - 1;
            const { data: rows, error: lifetimeReadError } = await supabase
                .from('profiles')
                .select('id')
                .eq('is_vip', true)
                .eq('vip_tier', 'lifetime')
                // Owner ruling 2026-12-22: this grant stopped for horses. The RPC refuses them;
                // reading them here would only make a thousand refused calls a day.
                .not('is_horse', 'is', true)
                .order('id', { ascending: true })
                .range(from, to);
            if (lifetimeReadError) {
                return res.status(500).json({
                    success: false,
                    error: lifetimeReadError.message,
                    stats,
                });
            }
            if (!rows?.length) break;
            stats.lifetimeScanned += rows.length;
            for (const row of rows) {
                if (row.id && lifetimeUserIds.length < maxAwards) lifetimeUserIds.push(row.id);
            }
            if (rows.length < PAGE_SIZE) break;
            if (page === MAX_PAGES - 1) stats.truncated = true;
        }
        stats.lifetimeEligible = lifetimeUserIds.length;

        // Batch pre-filter already-granted Lifetime lots for `${monthKey}-01` in
        // CHUNK_SIZE=200 `.in(...)` queries so steady-state daily runs skip O(L)
        // per-user advisory-locking `grant_lifetime_vip_monthly_diamonds` RPCs.
        const ungrantedLifetimeUserIds = [];
        const grantMonth = `${monthKey}-01`;
        for (let i = 0; i < lifetimeUserIds.length; i += CHUNK_SIZE) {
            const chunk = lifetimeUserIds.slice(i, i + CHUNK_SIZE);
            let grantedSet = null;
            try {
                const { data: lotRows, error: lotErr } = await supabase
                    .from('lifetime_vip_diamond_lots')
                    .select('user_id, status')
                    .eq('grant_month', grantMonth)
                    .in('user_id', chunk);
                if (!lotErr && Array.isArray(lotRows)) {
                    grantedSet = new Set(
                        lotRows
                            .filter((r) => r?.user_id && r.status && r.status !== 'issuing')
                            .map((r) => r.user_id)
                    );
                }
            } catch {
                grantedSet = null;
            }

            for (const uid of chunk) {
                if (grantedSet && grantedSet.has(uid)) {
                    stats.lifetimeAlreadyGranted += 1;
                } else {
                    ungrantedLifetimeUserIds.push(uid);
                }
            }
        }

        for (let i = 0; i < ungrantedLifetimeUserIds.length; i += AWARD_CHUNK) {
            if (isPastDeadline()) {
                stats.truncated = true;
                stats.budgetExhausted = true;
                break;
            }
            const chunk = ungrantedLifetimeUserIds.slice(i, i + AWARD_CHUNK);
            const results = await Promise.all(chunk.map(async (userId) => {
                try {
                    const { data, error } = await supabase.rpc(
                        'grant_lifetime_vip_monthly_diamonds',
                        { p_user_id: userId, p_grant_month: `${monthKey}-01` }
                    );
                    if (error) return { userId, error };
                    return { userId, data };
                } catch (error) {
                    return { userId, error };
                }
            }));

            for (const result of results) {
                if (result.error) {
                    stats.lifetimeFailed += 1;
                    if (stats.lifetimeFailed <= 5) {
                        console.warn(
                            '[cron/vip-stipend] Lifetime grant failed for',
                            result.userId,
                            '-',
                            result.error?.message || result.error
                        );
                    }
                    continue;
                }
                if (result.data?.success && result.data?.duplicate) {
                    stats.lifetimeAlreadyGranted += 1;
                } else if (result.data?.success) {
                    stats.lifetimeAwarded += 1;
                    stats.lifetimeDiamonds += Number(result.data.amount) || 0;
                } else if (result.data?.error === 'not_eligible') {
                    stats.lifetimeNotEligible += 1;
                } else {
                    stats.lifetimeFailed += 1;
                }
            }
        }

        // A paid renewal whose 25 promo chips were held back (fund short,
        // platform break, no Midway Union club yet) is tried again every day
        // until it is paid. The database function is the authority and pays
        // each invoice once; a failure here never fails the stipend run.
        try {
            stats.renewalChips = await redriveOwedVipRenewalChips(supabase, { isPastDeadline });
            if (stats.renewalChips.truncated) stats.truncated = true;
            if (stats.renewalChips.stillOwed > 0 || stats.renewalChips.failed > 0) {
                console.warn(
                    `[cron/vip-stipend] ${stats.renewalChips.stillOwed + stats.renewalChips.failed} paid VIP renewal(s) ` +
                    'are still owed their 25 promo chips: ' + JSON.stringify(stats.renewalChips.reasons)
                );
            }
        } catch (redriveError) {
            stats.renewalChips = { error: redriveError?.message || String(redriveError) };
            console.error('[cron/vip-stipend] owed renewal chips were not retried:', stats.renewalChips.error);
        }

        // Overdue lots are retired after every member is paid (2026-12-31). This
        // ran first, in one call for everybody, and ended the run when it
        // failed: the first 55 lots to come due took longer than the database
        // allows, so the whole call was undone and nobody after it was paid.
        let expiryError = null;
        try {
            expiryError = await retireOverdueLifetimeLots(supabase, stats, isPastDeadline);
        } catch (thrown) {
            expiryError = thrown?.message || String(thrown);
        }
        if (expiryError) {
            expiryError = `Overdue Lifetime Diamonds were not all retired: ${expiryError}`;
            console.error('[cron/vip-stipend]', expiryError);
        }

        if (stats.notEligible > 0) {
            console.warn(
                `[cron/vip-stipend] ${stats.notEligible} PAYING subscriber(s) were refused by award_diamonds_v2 ` +
                'as not_eligible - their profiles row is missing is_vip / vip_tier / vip_expires_at. ' +
                'Fix pages/api/store/webhooks/stripe.js (follow-up F2) and backfill from vip_subscriptions.'
            );
        }

        // Stripe sends only the events it is subscribed to. Checked last, so it
        // can never cost a member a reward; a failure fails the run, and a run
        // that keeps failing opens one alert (withCronHealth).
        let stripeEventsError = null;
        try {
            const key = process.env.STRIPE_SECRET_KEY;
            if (!key) throw new Error('STRIPE_SECRET_KEY is not configured');
            const checked = await ensureStripeWebhookEvents(
                new Stripe(key, { timeout: 8000, maxNetworkRetries: 1 })
            );
            if (!checked.ok) throw new Error(checked.error);
            if (checked.status !== 'enabled') throw new Error(`the webhook endpoint is ${checked.status}`);
            stats.stripeEvents = { changed: checked.changed, added: checked.added || [] };
        } catch (eventsError) {
            stripeEventsError = `Stripe webhook events were not confirmed: ${eventsError?.code || eventsError?.message || 'unknown'}`;
            stats.stripeEvents = { error: stripeEventsError };
            console.error('[cron/vip-stipend]', stripeEventsError);
        }
        if (expiryError) {
            res.cronFailureReason = [expiryError, stripeEventsError].filter(Boolean).join('; ');
            return res.status(500).json({ success: false, error: res.cronFailureReason, month: monthKey, stats });
        }
        if (stripeEventsError) {
            return res.status(500).json({ success: false, error: stripeEventsError, month: monthKey, stats });
        }

        return res.status(200).json({
            success: true,
            month: monthKey,
            stats,
            rejections: rejectionSamples,
            timestamp: new Date().toISOString(),
        });
    } catch (err) {
        console.error('[cron/vip-stipend] error:', err?.message || err);
        return res.status(500).json({ success: false, error: err?.message || 'Internal server error', stats });
    }
}

// cron telemetry (2026-08-14): cron_health_log had readers, a dashboard and a
// UNIQUE key — and no writer anywhere, ever. This wrapper is the supply side;
// it is fail-open and skips unauthorized (401/403) hits.
export default withCronHealth('vip-stipend', handler);
