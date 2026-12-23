/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  CRON: /api/cron/vip-stipend
 *  Schedule: daily  (e.g. "15 9 * * *")  — see "WHY DAILY" below.
 *
 *  Pays both monthly VIP Diamond benefits:
 *    • 500 Diamonds for verified Monthly and Yearly Card subscriptions.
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
 *  Renewals settle through the signed invoice. This route pays the
 *  first full-price month and the intervening months of a yearly plan.
 *  Never infer a paid monthly renewal from a row age or a grace period.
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
import { validateCronAuth } from '../../../src/utils/cron-auth';
import { withCronHealth } from '../../../src/lib/cronHealth';
import Stripe from 'stripe';
import { hasCapturedVipPayment, fullVipPrice } from '../../../src/lib/store/vipPromoAwards.mjs';
import { isVipIntroSubscription } from '../../../src/lib/store/vipIntroOffer.mjs';
import { redriveOwedVipRenewalChips } from '../../../src/lib/store/vipRenewalChipRedrive.mjs';

let _stripe = null;
function getStripe() {
    if (!_stripe && process.env.STRIPE_SECRET_KEY) {
        _stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
            apiVersion: '2023-10-16',
            timeout: 15000,
            maxNetworkRetries: 2,
            telemetry: false,
        });
    }
    return _stripe;
}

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
const INTRO_PERIOD_DAYS   = 31;    // one monthly period: the $1 first month earns no stipend
const CHUNK_SIZE          = 200;   // user/reference ids per batched PostgREST .in(...) query
const INTRO_LOOKUP_CHUNK  = CHUNK_SIZE; // subscription ids per renewal lookup
const STRIPE_CONCURRENCY  = 10;    // concurrent Stripe subscription reads for first-period subs
const PAGE_SIZE           = 500;   // rows pulled from vip_subscriptions per query
const AWARD_CHUNK         = 25;    // concurrent award_diamonds_v2 / lifetime grant RPCs
const MAX_AWARDS_PER_RUN  = 5000;  // hard ceiling per benefit class
const MAX_PAGES           = 40;    // 40 x 500 = 20,000 subscription rows scanned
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
        introPeriodSkipped: 0, // first-ever monthly subscribers inside the $1 period
        introUnknownSkipped: 0, // first-period subscribers Stripe could not classify this run
        comebackPeriodSkipped: 0, // members inside a comeback-price ($10) first month
        truncated:      false,
        budgetExhausted: false,
        lifetimeScanned: 0,
        lifetimeEligible: 0,
        lifetimeAwarded: 0,
        lifetimeDiamonds: 0,
        lifetimeAlreadyGranted: 0,
        lifetimeNotEligible: 0,
        lifetimeFailed: 0,
        renewalChips: null, // owed 20-chip renewal awards retried this run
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
        // A recycled ledger row can predate this subscription. Check the
        // actual invoice for every monthly candidate, including returning players.
        const introPeriodFloorISO = new Date(
            Date.now() - INTRO_PERIOD_DAYS * 24 * 60 * 60 * 1000
        ).toISOString();
        const introCandidateUserIds = new Set();
        const introCandidateSubscriptionIds = new Map();
        const eligibleSubscriptionIds = new Map();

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

                if (row.status !== 'active' || !['yearly', 'monthly'].includes(row.tier)
                    || !row.current_period_end || row.current_period_end <= periodFloorISO) continue;

                eligibleUserIds.add(row.user_id);
                eligibleSubscriptionIds.set(row.user_id, row.stripe_subscription_id);
                if (row.tier === 'monthly') {
                    introCandidateUserIds.add(row.user_id);
                    introCandidateSubscriptionIds.set(row.user_id, row.stripe_subscription_id);
                }
            }

            if (rows.length < PAGE_SIZE) break;
            if (page === MAX_PAGES - 1) stats.truncated = true;
        }

        /* THE COMEBACK PRICE DOES NOT EARN THE STIPEND EITHER (2026-11-27).
           A lapsed member who returns at $10 for the first month is treated
           like a $1 member: the stipend starts with the first full-price
           renewal. vip_subscriptions recycles one row per user, so the row's
           age cannot show a comeback month; the webhook's record of it
           (vip_comeback_redemptions, written when the comeback subscription
           was admitted) can. Only the SAME subscription, inside one period of
           that record, is skipped. An unreadable record fails the run, as the
           intro lookup does: unknown is not eligible. */
        const comebackTargetIds = Array.from(eligibleUserIds);
        for (let i = 0; i < comebackTargetIds.length; i += CHUNK_SIZE) {
            const chunk = comebackTargetIds.slice(i, i + CHUNK_SIZE);
            const { data: comebackRows, error: comebackError } = await supabase
                .from('vip_comeback_redemptions')
                .select('user_id, stripe_subscription_id')
                .in('user_id', chunk)
                .gt('created_at', introPeriodFloorISO);
            if (comebackError) {
                console.error('[cron/vip-stipend] comeback lookup failed:', comebackError.message);
                return res.status(500).json({ success: false, error: comebackError.message, stats });
            }
            for (const row of comebackRows || []) {
                if (!row?.user_id || !eligibleUserIds.has(row.user_id)) continue;
                if (eligibleSubscriptionIds.get(row.user_id) !== row.stripe_subscription_id) continue;
                eligibleUserIds.delete(row.user_id);
                stats.comebackPeriodSkipped += 1;
            }
        }

        const introCandidates = Array.from(introCandidateUserIds);
        for (let i = 0; i < introCandidates.length; i += INTRO_LOOKUP_CHUNK) {
            const chunk = introCandidates.slice(i, i + INTRO_LOOKUP_CHUNK);
            // An established monthly subscription never needs another
            // Stripe read here. Keep it out even when this month's invoice
            // crosses the month boundary or the renewal is still retrying.
            const { data: renewals, error: renewalError } = await supabase
                .from('vip_renewal_promo_awards')
                .select('user_id, stripe_subscription_id')
                .in('stripe_subscription_id', chunk.map((uid) => introCandidateSubscriptionIds.get(uid)));
            if (renewalError) {
                return res.status(500).json({ success: false, error: renewalError.message, stats });
            }
            for (const claim of renewals || []) {
                if (claim.stripe_subscription_id === introCandidateSubscriptionIds.get(claim.user_id)) {
                    eligibleUserIds.delete(claim.user_id);
                }
            }
            const firstTimeCandidates = chunk.filter((uid) => eligibleUserIds.has(uid));

            // Bounded concurrent Stripe reads (STRIPE_CONCURRENCY = 10) instead of
            // sequential per-user HTTPS calls inside the loop.
            for (let s = 0; s < firstTimeCandidates.length; s += STRIPE_CONCURRENCY) {
                const stripeBatch = firstTimeCandidates.slice(s, s + STRIPE_CONCURRENCY);
                const stripeClient = getStripe();
                const decisions = await Promise.all(stripeBatch.map(async (userId) => {
                    let soldOnIntro = null;
                    if (!isPastDeadline()) {
                        try {
                            if (stripeClient) {
                                const subId = introCandidateSubscriptionIds.get(userId);
                                const subscription = await stripeClient.subscriptions.retrieve(subId, {
                                    expand: ['latest_invoice.charge'],
                                });
                                if (subscription?.id === subId) {
                                    const invoice = subscription.latest_invoice;
                                    const paidAt = invoice?.status_transitions?.paid_at;
                                    soldOnIntro = isVipIntroSubscription(subscription);
                                    // A renewal, including one crossing a Chicago
                                    // month boundary, is exclusively the RPC's.
                                    if (!soldOnIntro && !(subscription.status === 'active'
                                        && invoice?.billing_reason === 'subscription_create'
                                        && invoice.status === 'paid' && invoice.paid === true
                                        && Number.isSafeInteger(paidAt) && paidAt > 0
                                        && chicagoMonthKey(new Date(paidAt * 1000)) === monthKey
                                        && fullVipPrice('monthly', subscription, invoice.amount_paid)
                                        && hasCapturedVipPayment(subscription, invoice))) {
                                        soldOnIntro = null;
                                    }
                                }
                            }
                        } catch (stripeError) {
                            console.warn('[cron/vip-stipend] intro subscription read failed:', stripeError?.message || stripeError);
                            soldOnIntro = null;
                        }
                    } else {
                        stats.budgetExhausted = true;
                    }
                    return { userId, soldOnIntro };
                }));

                for (const { userId, soldOnIntro } of decisions) {
                    if (soldOnIntro === false) continue;
                    eligibleUserIds.delete(userId);
                    if (soldOnIntro === true) stats.introPeriodSkipped += 1;
                    else stats.introUnknownSkipped += 1;
                }
            }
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

        // Retire every overdue unused Lifetime lot before issuing the current
        // month. The RPC is Mint-journalled and bounded; any refusal fails the
        // run instead of silently leaving expired value spendable.
        const { data: expiryResult, error: expiryError } = await supabase.rpc(
            'expire_lifetime_vip_diamond_lots',
            { p_limit: MAX_AWARDS_PER_RUN, p_as_of: new Date().toISOString() }
        );
        if (expiryError || !expiryResult?.success) {
            return res.status(500).json({
                success: false,
                error: expiryError?.message || expiryResult?.error || 'Lifetime expiry failed',
                stats,
            });
        }
        stats.expiredUsers = Number(expiryResult.users) || 0;
        stats.expiredDiamonds = Number(expiryResult.expired) || 0;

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

        // A paid renewal whose 20 promo chips were held back (fund short,
        // platform break, no Midway Union club yet) is tried again every day
        // until it is paid. The database function is the authority and pays
        // each invoice once; a failure here never fails the stipend run.
        try {
            stats.renewalChips = await redriveOwedVipRenewalChips(supabase, { isPastDeadline });
            if (stats.renewalChips.truncated) stats.truncated = true;
            if (stats.renewalChips.stillOwed > 0 || stats.renewalChips.failed > 0) {
                console.warn(
                    `[cron/vip-stipend] ${stats.renewalChips.stillOwed + stats.renewalChips.failed} paid VIP renewal(s) ` +
                    'are still owed their 20 promo chips: ' + JSON.stringify(stats.renewalChips.reasons)
                );
            }
        } catch (redriveError) {
            stats.renewalChips = { error: redriveError?.message || String(redriveError) };
            console.error('[cron/vip-stipend] owed renewal chips were not retried:', stats.renewalChips.error);
        }

        if (stats.notEligible > 0) {
            console.warn(
                `[cron/vip-stipend] ${stats.notEligible} PAYING subscriber(s) were refused by award_diamonds_v2 ` +
                'as not_eligible - their profiles row is missing is_vip / vip_tier / vip_expires_at. ' +
                'Fix pages/api/store/webhooks/stripe.js (follow-up F2) and backfill from vip_subscriptions.'
            );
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
