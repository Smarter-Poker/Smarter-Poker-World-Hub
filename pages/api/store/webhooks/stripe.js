import { settleVipGift, reverseVipGift, expireVipGift } from '../../../../src/lib/store/vipGiftStripe';
import { commanderEventMetadata, commanderReversalEvent, forwardCommanderBillingEvent } from '../../../../src/lib/commanderBilling.mjs';
import { mintRelayTicket, RELAY_PURPOSE_BILLING_EVENT } from '../../../../src/lib/relayTicket.js';
/**
 * Stripe Webhook Handler for Diamond Store
 * POST /api/store/webhooks/stripe
 * Handles Stripe webhook events for purchases and subscriptions
 */
import { createHash } from 'node:crypto';
import Stripe from 'stripe';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { alertEventKey, recordOperationalAlerts } from '../../../../src/lib/operationalAlerts.mjs';
import {
    STRIPE_VIP_AUTHORITY,
    classifyStripeCheckoutSessionForVip,
    classifyStripeSubscriptionForVip,
    resolveStripeSubscriptionVipTier,
} from '../../../../src/lib/store/vipPurchaseGuards.mjs';
import {
    inspectIncompleteVipSubscription,
} from '../../../../src/lib/store/vipIncompleteSubscriptionRecovery.mjs';
import {
    recordVipCancellation,
    buildVipFirstRenewalReminderNotice,
    buildVipIntroConfirmationNotice,
    buildVipPaymentFailedNotice,
    buildVipRenewalRewardNotice,
    deliverVipLifecycleNotice,
} from '../../../../src/lib/store/vipLifecycleNotices.mjs';
import { sendTransactionalEmail } from '../../../../src/lib/email/transactionalEmail.mjs';
import {
    isAbandonedVipIntroCheckoutSession,
    sendVipAbandonedCheckoutRecoveryNudge,
} from '../../../../src/lib/promoCampaigns/vipAbandonedCheckoutNudge.mjs';
import { compensatedIntro, releaseRefundedIntro } from '../../../../src/lib/store/vipIntroRefund.mjs';
import { VIP_INTRO_OFFER } from '../../../../src/lib/store/vipIntroOffer.mjs';
import { describeUnpaidCheckout, failedPurchasePatch } from '../../../../src/lib/store/purchaseFailure.mjs';
import { vipDiscountedAdmissionDecision, VIP_DISCOUNTED_ADMISSION_DENIALS } from '../../../../src/lib/store/vipDiscountedAdmission.mjs';
import { vipRenewalCollectionHold } from '../../../../src/lib/store/vipRenewalCollectionHold.mjs';
import {
    applyVipPromoAward,
    canCoalesceSettledVipWebhookBurst,
    extractPaidNonVipStripeCheckout,
    extractVipWebhookFailureDiagnostics,
    webhookFailureCode,
    isDisputeFavorableClosure,
    isPaidStripeCheckoutAlreadySettled,
    isPlatformFreezeVipDeferral,
    isVipInvoiceAlreadyCompensated,
    isVipInvoiceAlreadySettled,
    isVipReversalHoldOpen,
    paidCheckoutAlertKey,
    PAID_CHECKOUT_UNCONFIRMED_ALERT,
    reconcileWonVipPromoDispute,
    recordVipPromoReversal,
    resolvePaidStripeCheckoutAlerts,
    resolvePaidVipWebhookAlerts,
    resolveStripeDisputeAlerts,
    vipMembershipPaymentMatches,
    vipSwitchPaymentMatches,
    vipPaymentModeMatches,
    withVipInvoiceCharge,
} from '../../../../src/lib/store/vipPromoAwards.mjs';
import { sendMetaPurchase } from '../../../../src/lib/meta/conversionsApi.mjs';
import {
    claimMetaConversionReceipt,
    lookupAndMatchLeadId,
    markMetaConversionReceiptSent,
} from '../../../../src/lib/meta/capiServer.mjs';
const {
    buildPrintfulItems,
    cancelPrintfulOrder,
    createPrintfulOrder,
    isAutoConfirmEnabled,
    normalizePrintfulRecipient,
    publicShippingAddress,
    sanitizeExternalOrderId,
} = require('../../../../src/lib/store/printfulFulfillment');
const {
    inspectStripeRuntime,
    stripeEventModeAllowed,
} = require('../../../../src/lib/store/stripeRuntimeMode');

const MAX_STRIPE_WEBHOOK_BODY_BYTES = 1024 * 1024;
const VIP_SUBSCRIPTION_STATUSES = new Set([
    'active',
    'trialing',
    'past_due',
    'unpaid',
    'incomplete',
    'paused',
    'canceled',
    'incomplete_expired',
]);
const VIP_FIRST_SEEN_TERMINAL_STATUSES = new Set(['canceled', 'incomplete_expired']);
const VIP_BLOCKING_SUBSCRIPTION_STATUSES = new Set([
    'active',
    'trialing',
    'past_due',
    'unpaid',
    'incomplete',
    'paused',
]);
const VIP_COMPENSATED_ADMISSION_DENIALS = new Set([
    'vip_entitlement_active',
    'claim_conflict',
    'session_conflict',
    'profile_not_found',
]);
const VIP_PLAN_CONTRACT = Object.freeze({
    monthly: Object.freeze({ amount: 2000, legacyAmount: 1999, interval: 'month' }),
    yearly: Object.freeze({ amount: 20000, legacyAmount: 19999, interval: 'year' }),
});
const VIP_SUBSCRIPTION_RECONCILIATION_LIMIT = 2;
const VIP_SUBSCRIPTION_METADATA_KEYS = Object.freeze([
    'venue_id',
    'type',
    'vip_tier',
    'user_id',
    'checkout_request_id',
    'checkout_intent_hash',
    'checkout_session_id',
    'vip_intro_offer',
    'vip_terms_version',
    'plan_switched_from',
    'plan_switch_request_id',
]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STRIPE_EVENT_ID_PATTERN = /^evt_[A-Za-z0-9_]{6,255}$/;

// Read only the bounded raw bytes Stripe signs. Signature verification is the
// authentication boundary, but it must not require buffering an unbounded
// attacker-controlled stream first.
async function getRawBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let bytes = 0;
        let settled = false;
        const cleanup = () => {
            req.off('data', onData);
            req.off('end', onEnd);
            req.off('error', onError);
            req.off('close', onClose);
        };
        const fail = (error) => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(error);
        };
        const onData = (chunk) => {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            bytes += buffer.length;
            if (bytes > MAX_STRIPE_WEBHOOK_BODY_BYTES) {
                const error = new Error('Stripe webhook payload exceeds the byte limit');
                error.code = 'BODY_TOO_LARGE';
                // Reject immediately, but keep the request error listener until
                // the oversized stream ends or closes. A client can reset the
                // connection while Node is draining it; removing the only
                // listener first would turn that reset into an uncaught
                // EventEmitter error in the serverless invocation.
                settled = true;
                chunks.length = 0;
                req.off('data', onData);
                reject(error);
                req.resume?.();
                return;
            }
            chunks.push(buffer);
        };
        const onEnd = () => {
            if (settled) {
                cleanup();
                return;
            }
            settled = true;
            cleanup();
            resolve(Buffer.concat(chunks, bytes));
        };
        const onError = (error) => {
            if (settled) return;
            fail(error);
        };
        const onClose = () => {
            if (settled) {
                cleanup();
                return;
            }
            const error = new Error('Stripe webhook request closed before the body completed');
            error.code = 'BODY_STREAM_CLOSED';
            fail(error);
        };
        req.on('data', onData);
        req.on('end', onEnd);
        req.on('error', onError);
        req.on('close', onClose);
    });
}

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !key) throw new Error('Stripe webhook database is not configured');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Initialize Stripe at module level
const stripe = process.env.STRIPE_SECRET_KEY
    ? new Stripe(process.env.STRIPE_SECRET_KEY, {
        apiVersion: '2023-10-16',
        timeout: 15000,
        maxNetworkRetries: 2,
        telemetry: false
    })
    : null;

export default async function handler(req, res) {
  try {
      // NOTE: No rate limiting here. Stripe delivers webhooks in bursts from a
      // small fixed IP pool — a user-tier limiter would 429 legitimate signed
      // events and delay diamond credits/VIP grants. Signature verification
      // below is the gate for this endpoint.

      if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
      }

      const sig = req.headers['stripe-signature'];
      const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;
      const stripeRuntime = inspectStripeRuntime(process.env, {
          requirePublishable: false,
          requireWebhook: true,
      });

      let event;

      if (!endpointSecret || !stripe || !stripeRuntime.ready) {
          console.warn('[stripe-webhook] payment webhook configuration is unavailable');
          return res.status(503).json({ error: 'Webhook unavailable' });
      }
      if (!sig) {
          return res.status(400).json({ error: 'Invalid webhook signature' });
      }

      try {
          // Get raw body for signature verification (explicit 300s / 5-minute replay tolerance)
          const rawBody = await getRawBody(req);

          event = stripe.webhooks.constructEvent(rawBody, sig, endpointSecret, 300);
      } catch (err) {
          if (err?.code === 'BODY_TOO_LARGE') {
              return res.status(413).json({ error: 'Webhook payload too large' });
          }
          console.warn('Webhook signature verification failed:', err?.message || err);
          return res.status(400).json({ error: 'Invalid webhook signature' });
      }
      if (!stripeEventModeAllowed(event, process.env)) {
          console.warn(`[stripe-webhook] rejected non-live production event ${event?.id || 'without-id'}`);
          return res.status(400).json({ error: 'Webhook mode not accepted' });
      }
      if (!STRIPE_EVENT_ID_PATTERN.test(String(event?.id || ''))
          || typeof event?.type !== 'string'
          || !event.type
          || event.type.length > 200) {
          console.warn('[stripe-webhook] rejected signed event without a valid event identity');
          return res.status(400).json({ error: 'Invalid webhook event' });
      }

      // ═════════════════════════════════════════════════════════════════════
      // EVENT-LEVEL IDEMPOTENCY. Claim the event id before any handler runs.
      //
      // Stripe redelivers events — on 5xx, on timeout, and occasionally
      // at-least-once with no failure at all — so "handled twice" is normal
      // traffic rather than an edge case. Replay protection used to be
      // per-handler compare-and-set only: the diamond credit CASes on
      // status='pending', the refund on status='completed'. Those two are
      // genuinely safe, but every FUTURE handler has to remember to invent its
      // own guard, and one that forgets is a double-credit with nothing
      // external to catch it.
      //
      // INSERT ... ON CONFLICT DO NOTHING returning zero rows means the id was
      // already claimed. The primary key makes that atomic, so two concurrent
      // deliveries of the same event cannot both win the claim.
      //
      // A claim failure is NOT treated as a replay and must never fall through
      // to a paid-event handler. Returning a retryable response lets Stripe
      // deliver the event again after the claim service recovers without
      // allowing an unowned worker to mutate commerce state.
      // ═════════════════════════════════════════════════════════════════════
      let eventClaimAcquired = false;
      const claimStartedAt = Date.now();
      if (event.id) {
          let claim;
          let claimErr;
          try {
              ({ data: claim, error: claimErr } = await getSupabase().rpc(
                  'claim_stripe_webhook_event',
                  { p_event_id: event.id, p_event_type: event.type, p_lease_seconds: 300 }
              ));
          } catch (error) {
              claimErr = error;
          }
          if (claimErr) {
              console.warn(
                  `[stripe-webhook] could not claim event ${event.id}:`,
                  claimErr?.message || claimErr
              );
              await alertPaidVipFailure(event, 'claim', null, claimErr);
              if (typeof alertPaidNonVipCheckoutFailure === 'function') {
                  await alertPaidNonVipCheckoutFailure(event, 'claim');
              }
              return res.status(503).json({ error: 'Webhook claim unavailable' });
          }
          eventClaimAcquired = claim?.claimed === true;
          if (!eventClaimAcquired) {
              if (claim?.state === 'done') {
                  console.info(`[stripe-webhook] duplicate delivery of ${event.id} (${event.type}) - already processed`);
                  return res.status(200).json({ received: true, duplicate: true });
              }
              // Another worker owns a live lease. A retryable response ensures
              // a process crash cannot turn that temporary lease into lost
              // paid work; the next delivery may reclaim it after expiry.
              return res.status(409).json({ received: false, processing: true });
          }
      }

      // Handle the event
      let stage = 'handler';
      let verifiedPayment = null;
      try {

          // Club Commander subscriptions are sold on this Stripe account but
          // belong to Commander. They are handed over whole and never reach the
          // diamond store or VIP handlers below. A failed hand-over throws, so
          // the claim is released and Stripe delivers the event again.
          // A refund or dispute carries no subscription metadata of its own, so
          // it is asked of the charge's invoice before it counts as a store event.
          const commanderEvent = commanderEventMetadata(event)
              ? event
              : await commanderReversalEvent(stripe, await disputeEventNow(event));
          if (commanderEvent) {
              await forwardCommanderBillingEvent(commanderEvent, {
                  mint: (secret, payload) => mintRelayTicket(secret, RELAY_PURPOSE_BILLING_EVENT, payload),
              });
              if (event.type.startsWith('charge.dispute.')) {
                  await settleStripeDisputeAlerts(commanderEvent.data.object, commanderEvent.type, { correlation: 'club_commander' });
              }
              if (typeof extractPaidNonVipStripeCheckout === 'function'
                  && typeof resolvePaidStripeCheckoutAlerts === 'function') {
                  const commanderPaid = extractPaidNonVipStripeCheckout(event);
                  if (commanderPaid?.keys?.length) {
                      await resolvePaidStripeCheckoutAlerts({
                          checkoutKeys: commanderPaid.keys,
                          eventId: event.id,
                      });
                  }
              }
          } else switch (event.type) {
              case 'checkout.session.completed':
                  await handleCheckoutCompleted(event.data.object, event.id);
                  break;

              case 'checkout.session.async_payment_succeeded':
                  await handleCheckoutCompleted(event.data.object, event.id);
                  break;

              case 'checkout.session.async_payment_failed':
                  await handleCheckoutExpired(event.data.object, event.type);
                  break;

              case 'checkout.session.expired':
                  await handleCheckoutExpired(event.data.object, event.type);
                  break;

              case 'customer.subscription.created':
              case 'customer.subscription.updated': {
                  const coalescedSub = typeof canCoalesceSettledVipWebhookBurst === 'function'
                      ? await canCoalesceSettledVipWebhookBurst(getSupabase(), event)
                      : null;
                  if (coalescedSub?.coalesced === true) {
                      if (typeof resolvePaidVipWebhookAlerts === 'function') {
                          await resolvePaidVipWebhookAlerts({
                              invoiceId: coalescedSub.invoiceId,
                              eventId: event.id,
                          });
                      }
                      break;
                  }
                  const outcome = await handleStripeSubscriptionEvent(event.data.object);
                  if (event.type === 'customer.subscription.updated'
                      && event.data.previous_attributes?.cancel_at_period_end === false
                      && event.data.object.cancel_at_period_end === true
                      && outcome?.projected && !outcome.paymentReversed
                      && outcome.subscription?.cancel_at_period_end === true) {
                      await recordVipCancellation(getSupabase(), outcome.userId, outcome.subscription);
                  }
                  const current = outcome?.verifiedInvoice;
                  // The provider read can be newer than this signed update. A stale
                  // event must never initiate payment work for a different invoice.
                  if (current && event.data.object.status === 'active'
                      && stripeObjectId(event.data.object.latest_invoice) === current.id
                      && stripeObjectId(event.data.object.customer) === stripeObjectId(current.customer)
                      && vipPaymentModeMatches(event.data.object, current)) {
                      verifiedPayment = { invoice: current, metadata: outcome.subscription.metadata };
                      await settleProjectedVipRewards(outcome, current, event.id);
                  }
                  break;
              }

              case 'customer.subscription.deleted':
                  await handleStripeSubscriptionEvent(event.data.object, { deletedEvent: true, eventId: event.id });
                  break;

              case 'invoice.payment_succeeded': {
                  const coalescedInv = typeof canCoalesceSettledVipWebhookBurst === 'function'
                      ? await canCoalesceSettledVipWebhookBurst(getSupabase(), event)
                      : null;
                  if (coalescedInv?.coalesced === true) {
                      if (typeof resolvePaidVipWebhookAlerts === 'function') {
                          await resolvePaidVipWebhookAlerts({
                              invoiceId: coalescedInv.invoiceId,
                              eventId: event.id,
                          });
                      }
                      const rawInv = event.data?.object;
                      if (coalescedInv.userId && Number(rawInv?.amount_paid || 0) > 0) {
                          const dedupeId = coalescedInv.invoiceId || coalescedInv.subscriptionId;
                          await emitStripeMetaConversion({
                              eventName: 'Purchase',
                              dedupeKey: dedupeId,
                              eventId: `stripe_inv_${dedupeId}`,
                              userId: coalescedInv.userId,
                              email: rawInv?.customer_email,
                              value: Number(rawInv.amount_paid) / 100,
                              currency: rawInv?.currency || 'USD',
                              customData: {
                                  content_type: 'subscription_invoice',
                                  billing_reason: rawInv?.billing_reason || 'subscription',
                                  tier: coalescedInv.tier || 'vip',
                              },
                          });
                      }
                      break;
                  }
                  await handleInvoicePaymentSucceeded(event.data.object, event.id);
                  break;
              }

              case 'invoice.payment_failed':
                  await handleInvoicePaymentFailed(event.data.object);
                  break;

              // Read-only for membership: it never admits, projects or
              // cancels anything. The hourly renewal watch sends the same
              // reminder if this event never comes.
              case 'invoice.upcoming':
                  await handleInvoiceUpcoming(event.data.object);
                  break;

              case 'charge.refunded':
                  await handleRefund(event.data.object, event.id);
                  break;

              // D10. A dispute is not a refund and was handled by nothing: a
              // chargeback took the money back at Stripe and the diamonds it
              // bought stayed in the player's balance forever. These four are
              // the whole lifecycle Stripe sends.
              case 'charge.dispute.created':
              case 'charge.dispute.funds_withdrawn':
              case 'charge.dispute.closed':
              case 'charge.dispute.funds_reinstated':
                  await handleDispute(event.data.object, event.type);
                  break;

              default:
          }

          if (event?.id && eventClaimAcquired) {
              stage = 'completion';
              const { data: completion, error: completionError } = await getSupabase().rpc(
                  'complete_stripe_webhook_event',
                  { p_event_id: event.id }
              );
              if (completionError) throw completionError;
              // The deployed RPC has a void contract, which Supabase exposes
              // as null. If a future compatible RPC returns business data,
              // only an explicit success is accepted.
              if (completion !== null
                  && completion !== undefined
                  && completion !== true
                  && !(typeof completion === 'object' && completion?.completed === true)) {
                  throw new Error('Stripe webhook event completion was not confirmed');
              }
          }
          return res.status(200).json({ received: true });
      } catch (error) {
          console.warn('Webhook handler error:', error);
          try {
              reportApiError(error, req);
          } catch (telemetryError) {
              console.warn(
                  '[stripe-webhook] failed to report handler quarantine:',
                  telemetryError?.message || telemetryError
              );
          }
          const freezeDeferred = Boolean(error?.vipFreezeDeferred)
              || (typeof isPlatformFreezeVipDeferral === 'function' && isPlatformFreezeVipDeferral(error));
          // THE FAILURE IS KEPT, NEVER DELETED (2026-12-25). Deleting the row
          // left a refund or dispute that failed for three days with no trace,
          // and the payment_problem page had nothing to read. The database keeps
          // the claim retryable, counts the failure and refuses to touch a
          // completed receipt. A claim whose lease may be renewed is not ours.
          if (event?.id && eventClaimAcquired && Date.now() - claimStartedAt < 300_000) {
              try {
                  const { error: recordError } = await getSupabase().rpc('fail_stripe_webhook_event', {
                      p_event_id: event.id,
                      p_error_code: webhookFailureCode(error, stage),
                      p_deferred: freezeDeferred,
                      p_stripe_invoice_id: failedVipInvoiceId(event, verifiedPayment),
                  });
                  if (recordError) throw recordError;
              } catch (recordErr) {
                  // The claim then stays 'processing' and is reclaimed when its lease ends.
                  console.error(`[stripe-webhook] could not record the failure of ${event.id}:`, recordErr?.message || recordErr);
              }
          }
          if (freezeDeferred) {
              if (typeof res.setHeader === 'function') {
                  res.setHeader('Retry-After', '120');
              }
              return res.status(503).json({
                  received: false,
                  deferred: true,
                  status: 'frozen',
                  error: 'VIP reward issuance deferred during scheduled platform maintenance',
              });
          }
          await alertPaidVipFailure(event, stage, verifiedPayment, error);
          if (typeof alertPaidNonVipCheckoutFailure === 'function') {
              await alertPaidNonVipCheckoutFailure(event, stage);
          }
          return res.status(500).json({ error: 'Webhook handler failed' });
      }

  } catch (err) {
    try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}

// Report only signed, paid VIP evidence. A retry must keep its original
// non-2xx response even if the operational inbox is also unavailable.
// The invoice a failed VIP payment event was about, or null. Settling that
// invoice later completes the event, whoever settles it.
function failedVipInvoiceId(event, verifiedPayment) {
    const object = event?.data?.object;
    const id = verifiedPayment?.invoice?.id
        ?? (event?.type === 'invoice.payment_succeeded' ? object?.id
            : String(event?.type || '').startsWith('checkout.session.') ? stripeObjectId(object?.invoice) : null);
    return /^in_[A-Za-z0-9]+$/.test(String(id || '')) ? id : null;
}

async function alertPaidVipFailure(event, stage, verifiedPayment = null, error = null) {
    const object = verifiedPayment?.invoice ?? event.data?.object;
    const invoice = Boolean(verifiedPayment) || event.type === 'invoice.payment_succeeded';
    const checkout = ['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)
        && object?.mode === 'subscription' && object.payment_status === 'paid';
    if (!invoice && !checkout) return;
    const meta = invoice
        ? verifiedPayment?.metadata ?? object?.parent?.subscription_details?.metadata ?? object?.subscription_details?.metadata
        : object.metadata;
    const cents = invoice ? object?.amount_paid : object?.amount_total;
    if (meta?.type !== 'subscription' || !['monthly', 'yearly'].includes(meta.vip_tier)
        || object.currency !== 'usd' || !Number.isSafeInteger(cents) || cents <= 0) return;
    const id = invoice ? object.id : object.invoice?.id ?? object.invoice;
    const invoiceId = typeof id === 'string' && /^in_[A-Za-z0-9]+$/.test(id) ? id : null;
    if (invoiceId && typeof isVipInvoiceAlreadySettled === 'function'
        && await isVipInvoiceAlreadySettled(getSupabase(), invoiceId)) {
        if (typeof resolvePaidVipWebhookAlerts === 'function') {
            await resolvePaidVipWebhookAlerts({ invoiceId, eventId: event.id });
        }
        return;
    }
    if (invoiceId && typeof isVipInvoiceAlreadyCompensated === 'function'
        && await isVipInvoiceAlreadyCompensated(stripe, invoiceId)) {
        if (typeof resolvePaidVipWebhookAlerts === 'function') {
            await resolvePaidVipWebhookAlerts({
                invoiceId,
                eventId: event.id,
                resolution: 'compensated',
            });
        }
        return;
    }
    const source = 'worldhub.stripe-webhook';
    const alertname = 'StripeVipPaymentUnconfirmed';
    const diagnostics = typeof extractVipWebhookFailureDiagnostics === 'function'
        ? extractVipWebhookFailureDiagnostics({ error, event, verifiedPayment })
        : {};
    try {
        await recordOperationalAlerts([{
            source, alertname, severity: 'critical', status: 'firing',
            event_key: alertEventKey({ source, alertname, payment: invoiceId || event.id }),
            payload: {
                summary: 'VIP payment webhook retry pending automatic membership and reward settlement.',
                event_id: event.id, invoice_id: invoiceId, amount_cents: cents, stage,
                ...diagnostics,
            },
        }]);
    } catch {
        console.error('[stripe-webhook] VIP payment alert unavailable', event.id);
    }
}

async function handleCheckoutCompleted(session, eventId = null) {
    const { id, customer, metadata, mode } = session;
    if (await settleVipGift(getSupabase(), session)) {
        if (mode === 'payment' && session.payment_status === 'paid' && typeof resolvePaidStripeCheckoutAlerts === 'function') {
            await resolvePaidStripeCheckoutAlerts({
                checkoutKeys: [
                    ...(metadata?.gift_id ? [paidCheckoutAlertKey('vip_gift', metadata.gift_id)] : []),
                    ...(id ? [`session:${id}`] : []),
                ],
                eventId,
            });
        }
        return;
    }


    if (mode === 'payment') {
        // A completed Checkout Session can still represent a delayed method
        // whose funds are pending. Fulfillment waits for the settled event.
        if (session.payment_status !== 'paid') return;
        // One-time payment (diamonds or merchandise)
        // metadata can be null for sessions created outside this app (e.g. payment links)
        if (metadata?.type === 'diamonds' && metadata.purchase_id) {
            const { data: purchaseState, error: purchaseStateError } = await getSupabase()
                .from('diamond_purchases')
                .select('status, stripe_checkout_session_id')
                .eq('id', metadata.purchase_id)
                .maybeSingle();
            if (purchaseStateError || !purchaseState) {
                throw purchaseStateError || new Error(`Diamond purchase ${metadata.purchase_id} was not found`);
            }
            if (purchaseState.status === 'refunded'
                && purchaseState.stripe_checkout_session_id === id) return;
            const paymentIntentId = typeof session.payment_intent === 'string'
                ? session.payment_intent
                : session.payment_intent?.id || null;
            const { data: settlement, error: settlementError } = await getSupabase().rpc(
                'settle_diamond_card_purchase_atomic',
                {
                    p_purchase_id: metadata.purchase_id,
                    p_session_id: id,
                    p_payment_intent_id: paymentIntentId,
                }
            );
            if (!settlementError && settlement?.error === 'settlement_refused') {
                /* A REFUSAL, not a failure (2026-09-08, Diamond Accounting Standard rulings
                   17 and 20). The database read the purchase row against its package, or
                   read a cs_test_ session, and a flipped rule in ca_diamond_rule_modes
                   said no. It recorded the refusal on the purchase row
                   (metadata.settlement_refused_by) and moved no diamonds. Retrying will
                   return the same answer, so this acknowledges the event: a 500 here
                   would make Stripe replay a decision for three days.

                   The player HAS paid, and the DR8 incident is a warning that pages
                   nobody, so the paid-checkout alert is raised here (2026-12-25). It
                   closes when the purchase settles or is refunded. If it cannot be
                   recorded the event fails, so a paid refusal is never silent. */
                console.error(
                    `[stripe webhook] diamond settlement refused for purchase ${metadata.purchase_id} `
                    + `(${settlement.refused_by}); no diamonds moved, row records it`
                );
                const alerted = await alertPaidNonVipCheckoutFailure({
                    id: eventId,
                    type: 'checkout.session.completed',
                    data: { object: session },
                }, 'settlement_refused');
                if (!alerted) throw new Error('A refused paid Diamond settlement could not be reported');
                return;
            }
            if (settlementError || !settlement?.success) {
                throw settlementError || new Error(
                    `Diamond card settlement refused: ${settlement?.error || 'unknown_error'}`
                );
            }
            if (typeof resolvePaidStripeCheckoutAlerts === 'function') {
                await resolvePaidStripeCheckoutAlerts({
                    checkoutKeys: [paidCheckoutAlertKey('diamonds', metadata.purchase_id), ...(id ? [`session:${id}`] : [])],
                });
            }
            if (!settlement.duplicate) {
                await emitStripeMetaConversion({
                    eventName: 'Purchase',
                    dedupeKey: id,
                    eventId: `stripe_cs_${id}`,
                    userId: metadata.user_id,
                    email: session.customer_details?.email || session.customer_email,
                    value: Number(session.amount_total || 0) / 100,
                    currency: session.currency || 'USD',
                    customData: { content_type: 'diamonds' },
                });
            }
        } else if (metadata?.type === 'vip_lifetime' && metadata.purchase_id) {
            /* ADDED 2026-09-05. Until this branch existed there was NO VIP case
               under `mode === 'payment'` at all: a paid one-time VIP session
               fell off the end of this chain, granted nothing, and returned 200
               - which tells Stripe never to retry. The money would have been
               taken and the membership silently never issued. That is why the
               storefront offered no card button for Lifetime until now.

               settle_vip_lifetime_card_purchase_atomic is idempotent on the
               session id: a replay of the same session returns duplicate:true,
               and a DIFFERENT session pointing at the same purchase row is
               refused as settlement_conflict rather than granting twice. */
            const { data: settlement, error: settlementError } = await getSupabase().rpc(
                'settle_vip_lifetime_card_purchase_atomic',
                {
                    p_purchase_id: metadata.purchase_id,
                    p_session_id: id,
                    p_payment_intent_id: typeof session.payment_intent === 'string'
                        ? session.payment_intent
                        : session.payment_intent?.id || null,
                }
            );
            if (settlementError || !settlement?.success) {
                /* Throw rather than swallow. A failure here means a paid
                   customer has no membership, and Stripe's retry is the only
                   thing that will fix it without a human. */
                throw settlementError || new Error(
                    `Lifetime VIP settlement refused: ${settlement?.error || 'unknown_error'}`
                );
            }
            if (typeof resolvePaidStripeCheckoutAlerts === 'function') {
                await resolvePaidStripeCheckoutAlerts({
                    checkoutKeys: [paidCheckoutAlertKey('vip_lifetime', metadata.purchase_id), ...(id ? [`session:${id}`] : [])],
                });
            }
            if (!settlement.duplicate) {
                await emitStripeMetaConversion({
                    eventName: 'Purchase',
                    dedupeKey: id,
                    eventId: `stripe_cs_${id}`,
                    userId: metadata.user_id,
                    email: session.customer_details?.email || session.customer_email,
                    value: Number(session.amount_total || 0) / 100,
                    currency: session.currency || 'USD',
                    customData: { content_type: 'vip_lifetime' },
                });
            }

        } else if (metadata?.type === 'merchandise' && metadata.order_id) {
            const { data: orderRow, error: orderReadError } = await getSupabase()
                .from('merchandise_orders')
                .select('items, metadata, status')
                .eq('id', metadata.order_id)
                .maybeSingle();
            if (orderReadError || !orderRow) {
                throw orderReadError || new Error(`Paid merchandise order ${metadata.order_id} was not found`);
            }
            if (orderRow.status === 'refunded') return;

            const orderItems = Array.isArray(orderRow.items) ? orderRow.items : [];
            const orderMetadata = orderRow.metadata && typeof orderRow.metadata === 'object'
                ? orderRow.metadata
                : {};
            const paymentIntentId = typeof session.payment_intent === 'string'
                ? session.payment_intent
                : session.payment_intent?.id || null;
            const isPrintfulOrder = orderItems.length > 0
                && orderItems.every(item => item?.fulfillmentProvider === 'printful');
            const fulfillmentMode = orderMetadata.fulfillment_mode === 'automatic'
                ? 'automatic'
                : 'manual';
            const requiresShipping = orderItems.some(
                item => item?.fulfillmentProvider !== 'digital'
            );

            let recipient = null;
            let addressBlocked = false;
            if (requiresShipping) {
                try {
                    recipient = normalizePrintfulRecipient(session);
                } catch (addressError) {
                    addressBlocked = true;
                }
            }
            const settledMode = addressBlocked ? 'manual' : fulfillmentMode;
            const settlementMetadata = {
                ...orderMetadata,
                fulfillment_provider: settledMode === 'automatic'
                    ? (orderMetadata.catalog_provider || 'printful')
                    : 'manual',
                catalog_provider: orderMetadata.catalog_provider
                    || (isPrintfulOrder ? 'printful' : 'manual'),
                fulfillment_mode: settledMode,
                fulfillment_status: addressBlocked
                    ? 'blocked'
                    : settledMode === 'automatic'
                        ? 'submitting'
                        : 'awaiting_manual_fulfillment',
                needs_review: settledMode !== 'automatic',
                ...(addressBlocked
                    ? { reason: 'shipping_address_incomplete', flagged_at: new Date().toISOString() }
                    : settledMode !== 'automatic'
                        ? { reason: 'automatic_fulfillment_deferred' }
                        : {}),
            };
            const { data: settlement, error: settlementError } = await getSupabase().rpc(
                'settle_paid_merch_order_atomic',
                {
                    p_order_id: metadata.order_id,
                    p_session_id: id,
                    p_payment_intent_id: paymentIntentId,
                    p_shipping_address: recipient ? publicShippingAddress(recipient) : null,
                    p_metadata: settlementMetadata,
                }
            );
            if (settlementError || !settlement?.success) {
                throw settlementError || new Error(
                    `Paid merchandise settlement refused: ${settlement?.error || 'unknown_error'}`
                );
            }
            if (typeof resolvePaidStripeCheckoutAlerts === 'function') {
                await resolvePaidStripeCheckoutAlerts({
                    checkoutKeys: [paidCheckoutAlertKey('merchandise', metadata.order_id), ...(id ? [`session:${id}`] : [])],
                });
            }
            const stockTaken = settlement.stock_taken === true;
            if (stockTaken) {
                await emitStripeMetaConversion({
                    eventName: 'Purchase',
                    dedupeKey: id,
                    eventId: `stripe_cs_${id}`,
                    userId: metadata.user_id,
                    email: session.customer_details?.email || session.customer_email,
                    value: Number(session.amount_total || 0) / 100,
                    currency: session.currency || 'USD',
                    customData: { content_type: 'merchandise' },
                });
            }
            const settledMetadata = settlement.metadata || settlementMetadata;

            if (isPrintfulOrder
                && stockTaken
                && settledMode === 'automatic'
                && settledMetadata.fulfillment_status === 'submitting') {
                try {
                    const providerOrder = await createPrintfulOrder({
                        orderId: metadata.order_id,
                        recipient,
                        items: buildPrintfulItems(orderItems),
                        confirm: isAutoConfirmEnabled(),
                    });
                    const providerStatus = String(providerOrder?.status || 'submitted').slice(0, 80);
                    const completedAt = new Date().toISOString();
                    const { data: fulfilledOrder, error: fulfillmentUpdateError } = await getSupabase()
                        .from('merchandise_orders')
                        .update({
                            status: 'processing',
                            metadata: {
                                ...settledMetadata,
                                fulfillment_provider: 'printful',
                                fulfillment_status: providerStatus,
                                printful_order_id: providerOrder?.id ? String(providerOrder.id).slice(0, 80) : null,
                                printful_external_id: sanitizeExternalOrderId(metadata.order_id),
                                needs_review: false,
                                submitted_at: completedAt,
                            },
                            updated_at: completedAt,
                        })
                        .eq('id', metadata.order_id)
                        .select('id');
                    if (fulfillmentUpdateError || !fulfilledOrder?.length) {
                        throw fulfillmentUpdateError || new Error('Printful submission was not recorded');
                    }
                } catch (fulfillmentError) {
                    const failedAt = new Date().toISOString();
                    const { data: failedOrder, error: failedUpdateError } = await getSupabase()
                        .from('merchandise_orders')
                        .update({
                            status: 'paid',
                            metadata: {
                                ...settledMetadata,
                                fulfillment_provider: 'printful',
                                fulfillment_mode: 'automatic',
                                fulfillment_status: 'provider_unknown',
                                needs_review: true,
                                reason: 'printful_submission_state_unknown',
                                failure_code: String(fulfillmentError?.code || 'PRINTFUL_REQUEST_FAILED').slice(0, 80),
                                flagged_at: failedAt,
                            },
                            updated_at: failedAt,
                        })
                        .eq('id', metadata.order_id)
                        .select('id');
                    if (failedUpdateError || !failedOrder?.length) {
                        throw failedUpdateError || new Error(
                            'Printful submission failed and its review quarantine could not be recorded'
                        );
                    }
                    // The immutable external id is retained for reconciliation.
                    // Do not retry submission blindly: a timeout may mean the
                    // provider accepted the order and only its response was lost.
                }
            }

        }
    } else if (mode === 'subscription') {
        // A Checkout completion can race customer.subscription.created and
        // customer.subscription.updated. All three enter the same admission
        // pipeline so event order cannot bypass the Card/Diamond mutex.
        try {
            const subscriptionId = stripeObjectId(session.subscription);
            if (!subscriptionId) {
                throw new Error('Stripe VIP Checkout Session has no subscription id');
            }
            const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
                expand: ['items.data.price'],
            });
            const subOutcome = await handleStripeSubscriptionEvent(subscription, {
                checkoutSession: session,
                authoritative: true,
                eventId,
            });
            const initial = subOutcome?.verifiedInvoice;
            if (initial?.billing_reason === 'subscription_create'
                && session.status === 'complete' && session.payment_status === 'paid'
                && stripeObjectId(session.invoice) === initial.id
                && stripeObjectId(session.customer) === stripeObjectId(initial.customer)
                && session.currency === initial.currency && session.amount_total === initial.amount_paid
                && vipPaymentModeMatches(session, initial)) {
                await settleProjectedVipRewards(subOutcome, initial, eventId);
            }
            if (subOutcome?.projected && (subOutcome.status === 'trialing' || subOutcome.status === 'active')) {
                await emitStripeMetaConversion({
                    eventName: 'StartTrial',
                    dedupeKey: id,
                    eventId: `stripe_cs_${id}`,
                    userId: subOutcome.userId || metadata?.user_id,
                    email: session.customer_details?.email || session.customer_email,
                    value: Number(session.amount_total || 0) / 100,
                    currency: session.currency || 'USD',
                    customData: { content_type: 'subscription', tier: subOutcome.tier || 'vip' },
                });
            }
        } catch (subErr) {
            // Note: this handler has no `req` — pass null so the report actually sends.
            try { reportApiError(subErr, null); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
            console.warn('Error processing VIP subscription checkout:', subErr);
            // Rethrow so the webhook returns 500 and Stripe retries the event —
            // a paid subscription that failed to activate must not be dropped.
            throw subErr;
        }
    }
}

async function closeExpiredPendingRow({ table, id, sessionId, patch, label }) {
    let { data, error } = await getSupabase()
        .from(table)
        .update({ ...patch, stripe_checkout_session_id: sessionId })
        .eq('id', id)
        .eq('status', 'pending')
        .eq('stripe_checkout_session_id', sessionId)
        .select('id');
    if (!error && !data?.length) {
        ({ data, error } = await getSupabase()
            .from(table)
            .update({ ...patch, stripe_checkout_session_id: sessionId })
            .eq('id', id)
            .eq('status', 'pending')
            .is('stripe_checkout_session_id', null)
            .select('id'));
    }
    if (error) {
        console.warn(`[stripe-webhook] expired ${label} checkout cleanup failed:`, error.message);
        throw error;
    }
    if (!data?.length) {
        console.info(`[stripe-webhook] expired ${label} checkout was already terminal, missing, or linked to another session`);
    }
}

/* A Diamond purchase is never closed as "failed" without the reason. The
   reason is read from Stripe: a session that expired with no PaymentIntent was
   abandoned, one whose PaymentIntent carries an error was declined. A database
   error or a transient Stripe error here throws, so the event is delivered
   again rather than closing the row blind. See
   src/lib/store/purchaseFailure.mjs. */
async function failedDiamondPurchasePatch(session, purchaseId, eventType) {
    const { data: purchase, error } = await getSupabase()
        .from('diamond_purchases')
        .select('id, status, metadata')
        .eq('id', purchaseId)
        .maybeSingle();
    if (error) throw error;
    if (!purchase || purchase.status !== 'pending') return null;
    const failure = await describeUnpaidCheckout(stripe, session, {
        eventType,
        source: 'stripe_webhook',
        strict: true,
    });
    console.info(`[stripe-webhook] Diamond checkout ${session.id} closed: ${failure.category}/${failure.code}`);
    return failedPurchasePatch(purchase.metadata, failure);
}

async function handleCheckoutExpired(session, eventType = 'checkout.session.expired') {
    if (await expireVipGift(getSupabase(), session)) return;
    const metadata = session?.metadata || {};

    if (metadata.type === 'diamonds' && metadata.purchase_id) {
        const patch = await failedDiamondPurchasePatch(session, metadata.purchase_id, eventType);
        if (patch) {
            await closeExpiredPendingRow({
                table: 'diamond_purchases',
                id: metadata.purchase_id,
                sessionId: session.id,
                patch,
                label: 'Diamond',
            });
        } else {
            console.info('[stripe-webhook] expired Diamond checkout was already terminal or missing');
        }
    }

    if (metadata.type === 'merchandise' && metadata.order_id) {
        await closeExpiredPendingRow({
            table: 'merchandise_orders',
            id: metadata.order_id,
            sessionId: session.id,
            patch: {
                status: 'canceled',
                updated_at: new Date().toISOString(),
            },
            label: 'Merchandise',
        });
    }

    if (metadata.type === 'vip_lifetime' && metadata.purchase_id) {
        await closeExpiredPendingRow({
            table: 'vip_lifetime_purchases',
            id: metadata.purchase_id,
            sessionId: session.id,
            patch: { status: 'failed' },
            label: 'Lifetime VIP',
        });
    }

    if (
        !String(metadata.venue_id || '').trim() &&
        (metadata.type === 'subscription' || session?.mode === 'subscription')
    ) {
        if (session?.id && session?.payment_status !== 'paid') {
            const { error: claimReleaseError } = await getSupabase()
                .from('vip_subscription_checkout_claims')
                .delete()
                .eq('session_id', session.id)
                .in('state', ['open', 'initializing']);
            if (claimReleaseError) {
                console.warn(
                    '[stripe-webhook] expired VIP subscription claim cleanup failed:',
                    claimReleaseError.message
                );
                throw claimReleaseError;
            }
        }

        const expiredSubscriptionId =
            session?.payment_status !== 'paid' ? stripeObjectId(session?.subscription) : null;
        if (expiredSubscriptionId) {
            let expiredSub = null;
            try {
                expiredSub = await stripe.subscriptions.retrieve(expiredSubscriptionId, {
                    expand: ['items.data.price'],
                });
            } catch (subErr) {
                if (
                    subErr?.code !== 'resource_missing' &&
                    subErr?.raw?.code !== 'resource_missing' &&
                    !(subErr?.type === 'StripeInvalidRequestError' && Number(subErr?.statusCode) === 404)
                ) {
                    throw subErr;
                }
            }

            if (expiredSub?.status === 'incomplete') {
                const authority = classifyStripeSubscriptionForVip(expiredSub, {
                    knownVipPriceIds: Object.keys(configuredVipPrices()),
                });
                if (
                    authority === STRIPE_VIP_AUTHORITY.VIP ||
                    (authority !== STRIPE_VIP_AUTHORITY.COMMANDER && metadata.type === 'subscription')
                ) {
                    const inspection = await inspectIncompleteVipSubscription({
                        stripe,
                        subscription: expiredSub,
                        openSessionSubscriptionIds: new Set(),
                        autoCancel: true,
                    });
                    if (inspection.action === 'unknown') {
                        throw (
                            inspection.error ||
                            new Error(
                                `Could not verify incomplete VIP subscription ${expiredSubscriptionId} for expired session ${session?.id || 'unknown'}`
                            )
                        );
                    }
                }
            }
        }

        if (isAbandonedVipIntroCheckoutSession(session)) {
            try {
                await sendVipAbandonedCheckoutRecoveryNudge(getSupabase(), {
                    userId: metadata.user_id,
                    sessionId: session?.id || null,
                });
            } catch (recoveryErr) {
                console.warn(
                    '[stripe-webhook] abandoned $1 VIP recovery nudge failed (non-blocking):',
                    recoveryErr?.message || recoveryErr
                );
            }
        }
    }
}

function stripeObjectId(value) {
    if (typeof value === 'string') return value.trim() || null;
    if (value && typeof value.id === 'string') return value.id.trim() || null;
    return null;
}

function isRetryableVipSubscriptionRpcError(error) {
    if (!error) return false;
    const code = String(error?.code || '').trim().toUpperCase();
    if (['40P01', '40001', '55P03', '53300'].includes(code)) return true;
    const text = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`;
    return /\b(deadlock detected|could not serialize access|canceling statement due to lock timeout|lock timeout|lock_not_available|too many connections)\b/i.test(text);
}

async function vipSubscriptionRpc(call) {
    const delays = [40, 100];
    const waitFn = typeof setTimeout === 'function' ? setTimeout : null;
    for (let attempt = 0; ; attempt++) {
        let result;
        try {
            result = await call();
        } catch (thrown) {
            if (attempt < delays.length && isRetryableVipSubscriptionRpcError(thrown)) {
                await (waitFn ? new Promise((resolve) => waitFn(resolve, delays[attempt])) : Promise.resolve());
                continue;
            }
            throw thrown;
        }
        if (result?.error && attempt < delays.length && isRetryableVipSubscriptionRpcError(result.error)) {
            await (waitFn ? new Promise((resolve) => waitFn(resolve, delays[attempt])) : Promise.resolve());
            continue;
        }
        return result || { data: null, error: null };
    }
}

function metadataText(metadata, key) {
    const value = metadata?.[key];
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function consistentText(label, values) {
    const candidates = [...new Set(values.filter(Boolean))];
    if (candidates.length > 1) {
        throw new Error(`Stripe VIP subscription has conflicting ${label}`);
    }
    return candidates[0] || null;
}

function stripeTimestamp(value, label) {
    if (value === null || value === undefined) return null;
    const seconds = Number(value);
    if (!Number.isSafeInteger(seconds) || seconds <= 0) {
        throw new Error(`Stripe VIP subscription has invalid ${label}`);
    }
    const iso = new Date(seconds * 1000).toISOString();
    if (!iso) throw new Error(`Stripe VIP subscription has invalid ${label}`);
    return iso;
}

function configuredVipPrices() {
    return Object.fromEntries([
        [process.env.STRIPE_VIP_MONTHLY_PRICE_ID, 'monthly'],
        [process.env.STRIPE_VIP_YEARLY_PRICE_ID, 'yearly'],
    ]
        .filter(([priceId]) => typeof priceId === 'string' && priceId.trim())
        .map(([priceId, tier]) => [priceId.trim(), tier]));
}

function fingerprintMetadata(metadata) {
    return Object.fromEntries(VIP_SUBSCRIPTION_METADATA_KEYS.map((key) => [
        key,
        metadataText(metadata, key),
    ]));
}

function fingerprintTransformQuantity(transformQuantity) {
    if (!transformQuantity) return null;
    return {
        divide_by: transformQuantity.divide_by ?? null,
        round: transformQuantity.round ?? null,
    };
}

function vipSubscriptionFingerprint(subscription) {
    const items = (Array.isArray(subscription?.items?.data) ? subscription.items.data : [])
        .map((item) => ({
            id: stripeObjectId(item),
            quantity: item?.quantity ?? null,
            price: {
                id: stripeObjectId(item?.price),
                type: item?.price?.type ?? null,
                active: item?.price?.active ?? null,
                currency: item?.price?.currency ?? null,
                billing_scheme: item?.price?.billing_scheme ?? null,
                unit_amount: item?.price?.unit_amount ?? null,
                transform_quantity: fingerprintTransformQuantity(item?.price?.transform_quantity),
                recurring: item?.price?.recurring ? {
                    interval: item.price.recurring.interval ?? null,
                    interval_count: item.price.recurring.interval_count ?? null,
                    usage_type: item.price.recurring.usage_type ?? null,
                } : null,
                sp_vip_tier: metadataText(item?.price?.metadata, 'sp_vip_tier'),
            },
        }))
        .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
    const snapshot = {
        id: stripeObjectId(subscription),
        customer: stripeObjectId(subscription?.customer),
        latest_invoice: stripeObjectId(subscription?.latest_invoice),
        status: String(subscription?.status || '').trim().toLowerCase() || null,
        metadata: fingerprintMetadata(subscription?.metadata),
        items,
        current_period_start: subscription?.current_period_start ?? null,
        current_period_end: subscription?.current_period_end ?? null,
        cancel_at_period_end: subscription?.cancel_at_period_end ?? null,
        canceled_at: subscription?.canceled_at ?? null,
    };
    return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
}

function hasExplicitSubscriptionTierEvidence(subscription, knownVipPrices) {
    if (metadataText(subscription?.metadata, 'vip_tier')) return true;
    return (subscription?.items?.data || []).some((item) => (
        metadataText(item?.price?.metadata, 'sp_vip_tier')
        || knownVipPrices[stripeObjectId(item?.price)]
    ));
}

function resolveExactVipTier(
    subscription,
    checkoutSession,
    existingSubscription,
    knownVipPrices,
    { hasPendingAdmission = false } = {}
) {
    const subscriptionTier = resolveStripeSubscriptionVipTier(subscription, { knownVipPrices });
    const checkoutTierText = metadataText(checkoutSession?.metadata, 'vip_tier')?.toLowerCase() || null;
    if (checkoutTierText && !VIP_PLAN_CONTRACT[checkoutTierText]) {
        throw new Error('Stripe VIP Checkout Session has an invalid recurring tier');
    }
    if (!subscriptionTier && hasExplicitSubscriptionTierEvidence(subscription, knownVipPrices)) {
        throw new Error('Stripe VIP subscription tier evidence is conflicting or invalid');
    }
    if (existingSubscription && subscriptionTier) {
        // Checkout Session metadata is an acquisition-time snapshot. Once the
        // exact ledger row exists, a delayed checkout.session.completed can
        // arrive after a legitimate plan switch; the freshly retrieved current
        // Subscription/Price is the authoritative tier in that case.
        return { tier: subscriptionTier, source: 'stripe' };
    }
    if (existingSubscription && hasPendingAdmission && checkoutTierText) {
        // Admission can recycle a terminal one-row-per-user record and crash
        // before projection. The exact admitting fence plus exact Checkout
        // Session makes its tier authoritative over the recycled stale row.
        return { tier: checkoutTierText, source: 'stripe' };
    }
    if (existingSubscription) {
        const ledgerTier = String(existingSubscription.tier || '').trim().toLowerCase();
        if (!VIP_PLAN_CONTRACT[ledgerTier]) {
            throw new Error('Existing VIP subscription has an invalid recurring tier');
        }
        return { tier: ledgerTier, source: 'ledger' };
    }
    const authoritativeTier = consistentText(
        'recurring tier metadata',
        [subscriptionTier, checkoutTierText]
    );
    if (authoritativeTier) return { tier: authoritativeTier, source: 'stripe' };
    throw new Error('Stripe VIP subscription has no exact monthly/yearly tier authority');
}

function validateVipOffer(subscription, tier) {
    const items = Array.isArray(subscription?.items?.data) ? subscription.items.data : [];
    if (items.length !== 1) {
        throw new Error('Stripe VIP subscription must contain exactly one recurring item');
    }
    const item = items[0];
    const price = item?.price;
    const contract = VIP_PLAN_CONTRACT[tier];
    if (!price || !contract
        || price.type !== 'recurring'
        || price.currency !== 'usd'
        || price.billing_scheme !== 'per_unit'
        || price.transform_quantity
        || price.recurring?.interval !== contract.interval
        || Number(price.recurring?.interval_count) !== 1
        || price.recurring?.usage_type !== 'licensed'
        || ![contract.amount, contract.legacyAmount].includes(Number(price.unit_amount))
        || Number(item.quantity) !== 1) {
        throw new Error('Stripe VIP subscription does not match the exact recurring offer');
    }
    return Number(price.unit_amount) / 100;
}

function syntheticLegacySubscriptionIdentity(subscriptionId, userId) {
    const requestId = `legacy-vip-subscription:${subscriptionId}`;
    return {
        requestId,
        intentHash: createHash('sha256')
            .update(`marketplace-vip-subscription:${subscriptionId}:${userId}`)
            .digest('hex'),
    };
}

function checkoutMatchesSubscription(checkoutSession, subscriptionId) {
    return checkoutSession?.mode === 'subscription'
        && stripeObjectId(checkoutSession.subscription) === subscriptionId;
}

async function discoverInitialSubscriptionPayment(subscription, preferredSession = null) {
    const subscriptionId = subscription.id;
    let checkoutSession = preferredSession;
    let invoice = null;
    let error = null;

    if (checkoutSession && !checkoutMatchesSubscription(checkoutSession, subscriptionId)) {
        throw new Error('Stripe Checkout Session does not match the VIP subscription');
    }

    try {
        if (!checkoutSession) {
            const sessions = await stripe.checkout.sessions.list({
                subscription: subscriptionId,
                limit: 100,
            });
            if (sessions?.has_more) {
                throw new Error('Stripe returned an incomplete initial Checkout Session set');
            }
            const exactSessions = (sessions?.data || []).filter(
                (entry) => checkoutMatchesSubscription(entry, subscriptionId)
            );
            if (exactSessions.length !== 1) {
                throw new Error('Stripe VIP subscription has no unique initial Checkout Session');
            }
            [checkoutSession] = exactSessions;
        }

        const invoiceId = stripeObjectId(checkoutSession.invoice);
        if (!invoiceId) throw new Error('Stripe VIP Checkout Session has no initial invoice');
        invoice = await stripe.invoices.retrieve(invoiceId, { expand: ['charge'] });
        if (invoice?.id !== invoiceId
            || stripeObjectId(invoice.subscription) !== subscriptionId
            || invoice.billing_reason !== 'subscription_create') {
            throw new Error('Stripe VIP initial invoice does not match its subscription');
        }
    } catch (paymentError) {
        error = paymentError;
    }

    return { checkoutSession, invoice, error, kind: 'initial' };
}

function triggerInvoicePaymentContext(invoice, subscription) {
    const subscriptionId = stripeObjectId(subscription);
    const invoiceId = stripeObjectId(invoice);
    const latestInvoiceId = stripeObjectId(subscription?.latest_invoice);
    const subscriptionCustomerId = stripeObjectId(subscription?.customer);
    const invoiceCustomerId = stripeObjectId(invoice?.customer);
    const amountPaid = Number(invoice?.amount_paid);
    const invoicePeriodStart = Number(invoice?.period_start);
    const invoicePeriodEnd = Number(invoice?.period_end);
    const subscriptionPeriodStart = Number(subscription?.current_period_start);
    const subscriptionPeriodEnd = Number(subscription?.current_period_end);
    const billingReason = String(invoice?.billing_reason || '').trim().toLowerCase();
    const subscriptionStatus = String(subscription?.status || '').trim().toLowerCase();
    if (!invoiceId
        || !latestInvoiceId
        || invoiceId !== latestInvoiceId
        || stripeObjectId(invoice?.subscription) !== subscriptionId
        || !subscriptionCustomerId
        || invoiceCustomerId !== subscriptionCustomerId
        || invoice?.status !== 'paid'
        || invoice?.paid !== true
        || !VIP_BLOCKING_SUBSCRIPTION_STATUSES.has(subscriptionStatus)
        || !Number.isSafeInteger(amountPaid)
        || amountPaid < 0
        || !['subscription_create', 'subscription_cycle', 'subscription_update',
            'subscription_threshold'].includes(billingReason)
        || !Number.isSafeInteger(invoicePeriodStart)
        || !Number.isSafeInteger(invoicePeriodEnd)
        || !Number.isSafeInteger(subscriptionPeriodStart)
        || !Number.isSafeInteger(subscriptionPeriodEnd)
        || invoicePeriodStart > invoicePeriodEnd
        || invoicePeriodEnd < subscriptionPeriodStart
        || invoicePeriodStart > subscriptionPeriodEnd) {
        throw new Error('VIP reactivation has no exact paid trigger invoice');
    }
    if (amountPaid > 0
        && !stripeObjectId(invoice?.payment_intent)
        && !stripeObjectId(invoice?.charge)) {
        throw new Error('VIP reactivation trigger invoice has no refundable payment');
    }
    return {
        checkoutSession: null,
        invoice,
        error: null,
        kind: 'trigger',
        triggerSubscription: subscription,
    };
}

function vipOverlapRefundAttemptKey(subscriptionId, invoiceId, terminalRefunds) {
    const evidence = terminalRefunds.map((refund) => {
        const refundId = stripeObjectId(refund);
        const status = String(refund?.status || '').trim().toLowerCase();
        if (!refundId || !['failed', 'canceled'].includes(status)) {
            throw new Error('Denied VIP subscription has invalid terminal refund evidence');
        }
        return `${refundId}:${status}`;
    }).sort();
    const attempt = createHash('sha256')
        .update(JSON.stringify(evidence))
        .digest('hex')
        .slice(0, 32);
    return `commerce:vip-overlap-refund:${subscriptionId}:${invoiceId}:${attempt}`;
}

async function refundDeniedVipSubscription(subscriptionId, paymentContext, {
    refreshTriggerPaymentContext = null,
    denialReason = null,
} = {}) {
    if (paymentContext?.error) throw paymentContext.error;
    const checkoutSession = paymentContext?.checkoutSession;
    const invoice = paymentContext?.invoice;
    const invoiceId = stripeObjectId(invoice);
    if (paymentContext?.kind === 'trigger') {
        triggerInvoicePaymentContext(invoice, paymentContext.triggerSubscription);
    } else if (!checkoutMatchesSubscription(checkoutSession, subscriptionId)
        || stripeObjectId(checkoutSession.invoice) !== invoiceId
        || stripeObjectId(invoice?.subscription) !== subscriptionId
        || invoice?.billing_reason !== 'subscription_create') {
        throw new Error('Denied VIP subscription has no exact refundable initial invoice');
    }

    const amountPaid = Number(invoice.amount_paid);
    if (!Number.isSafeInteger(amountPaid) || amountPaid < 0) {
        throw new Error('Denied VIP subscription invoice has an invalid paid amount');
    }
    if (amountPaid === 0) return;

    const paymentIntentId = stripeObjectId(invoice.payment_intent);
    const chargeId = stripeObjectId(invoice.charge);
    if (!paymentIntentId && !chargeId) {
        throw new Error('Denied VIP subscription invoice has no refundable payment');
    }

    const listParams = paymentIntentId
        ? { payment_intent: paymentIntentId, limit: 100 }
        : { charge: chargeId, limit: 100 };
    const refunds = await stripe.refunds.list(listParams);
    if (refunds?.has_more) {
        throw new Error('Stripe returned an incomplete VIP overlap refund set');
    }
    const matchingRefunds = (refunds?.data || []).filter((refund) => (
        refund?.metadata?.stripe_subscription_id === subscriptionId
        && refund?.metadata?.stripe_invoice_id === invoiceId
    ));
    for (const existingRefund of matchingRefunds) {
        if (Number(existingRefund?.amount) !== amountPaid) {
            throw new Error('VIP overlap refund does not cover the exact initial payment');
        }
    }
    const succeededRefunds = matchingRefunds.filter(
        (refund) => refund?.status === 'succeeded'
    );
    if (succeededRefunds.length > 1) {
        throw new Error('Denied VIP subscription has duplicate successful overlap refunds');
    }
    if (succeededRefunds.length === 1) return;

    const inFlightRefunds = matchingRefunds.filter(
        (refund) => ['pending', 'requires_action'].includes(refund?.status)
    );
    if (inFlightRefunds.length) {
        throw new Error('VIP overlap refund is still pending; Stripe will retry');
    }
    const terminalRefunds = matchingRefunds.filter(
        (refund) => ['failed', 'canceled'].includes(refund?.status)
    );
    if (terminalRefunds.length !== matchingRefunds.length) {
        throw new Error('Denied VIP subscription has an unsupported overlap refund state');
    }

    if (paymentContext?.kind === 'trigger') {
        if (typeof refreshTriggerPaymentContext !== 'function') {
            throw new Error('VIP reactivation refund is missing fresh subscription authority');
        }
        // Refund listing is a network boundary. Re-read after it so an invoice
        // that became historical during this invocation cannot authorize new
        // money movement.
        await refreshTriggerPaymentContext();
    }

    const refund = await stripe.refunds.create({
        ...(paymentIntentId ? { payment_intent: paymentIntentId } : { charge: chargeId }),
        amount: amountPaid,
        metadata: {
            smarter_poker_reason: denialReason
                || (paymentContext?.kind === 'trigger'
                    ? 'vip_reactivation_overlap'
                    : 'vip_acquisition_overlap'),
            stripe_subscription_id: subscriptionId,
            stripe_invoice_id: invoiceId,
        },
    }, {
        idempotencyKey: vipOverlapRefundAttemptKey(
            subscriptionId,
            invoiceId,
            terminalRefunds
        ),
    });
    if (Number(refund?.amount) !== amountPaid) {
        throw new Error('VIP overlap refund does not cover the exact initial payment');
    }
    if (refund?.status !== 'succeeded') {
        throw new Error(
            `VIP overlap refund is ${refund?.status || 'unknown'}; Stripe will retry`
        );
    }
}

async function cancelDeniedVipSubscription(subscriptionId) {
    let canceled;
    try {
        canceled = await stripe.subscriptions.cancel(subscriptionId, {
            invoice_now: false,
            prorate: false,
        }, {
            idempotencyKey: `commerce:vip-overlap-cancel:${subscriptionId}`,
        });
    } catch (error) {
        // Stripe delivers several events for one purchase at once, so several
        // handlers refund and cancel together. Stripe answers all but the first
        // "No such subscription". Only a fresh read that shows this exact
        // subscription canceled turns that refusal into success.
        if (error?.code !== 'resource_missing' && error?.raw?.code !== 'resource_missing') throw error;
        canceled = await stripe.subscriptions.retrieve(subscriptionId);
        if (canceled?.id !== subscriptionId || canceled?.status !== 'canceled') throw error;
    }
    if (canceled?.id !== subscriptionId || canceled?.status !== 'canceled') {
        throw new Error('Stripe did not confirm exact VIP subscription cancellation');
    }
}

async function compensateDeniedVipSubscription(subscription, paymentContext, {
    denialReason = null,
    eventId = null,
} = {}) {
    // Refund first. If the process dies after a successful refund, the next
    // authoritative retrieval still sees a blocking subscription and retries
    // cancellation. Canceling first would make that retry look like a benign
    // first-seen terminal event and could strand the captured payment.
    const exactPaymentContext = paymentContext?.checkoutSession
        ? paymentContext
        : await discoverInitialSubscriptionPayment(subscription);
    await refundDeniedVipSubscription(subscription.id, exactPaymentContext, { denialReason });
    await cancelDeniedVipSubscription(subscription.id);
    if (denialReason === 'vip_intro_card_reused' && exactPaymentContext.checkoutSession?.metadata?.checkout_intent_hash) {
        await releaseRefundedIntro(getSupabase(), exactPaymentContext.checkoutSession);
    }
    if (typeof resolvePaidVipWebhookAlerts === 'function') {
        await resolvePaidVipWebhookAlerts({
            invoiceId: stripeObjectId(exactPaymentContext?.invoice) || stripeObjectId(subscription?.latest_invoice),
            eventId,
            resolution: 'compensated',
        });
    }
}

async function compensateVipReactivationConflict(subscription, triggerInvoice, eventId = null) {
    if (!triggerInvoice) {
        throw new Error(
            'VIP subscription reactivation conflicts with another entitlement; awaiting exact paid invoice'
        );
    }
    const retrieveCurrentPaymentContext = async () => {
        const currentSubscription = await stripe.subscriptions.retrieve(subscription.id, {
            expand: ['items.data.price'],
        });
        if (!currentSubscription || currentSubscription.id !== subscription.id) {
            throw new Error('Stripe did not return the exact reactivation subscription');
        }
        return triggerInvoicePaymentContext(triggerInvoice, currentSubscription);
    };

    const paymentContext = await retrieveCurrentPaymentContext();
    await refundDeniedVipSubscription(subscription.id, paymentContext, {
        refreshTriggerPaymentContext: retrieveCurrentPaymentContext,
    });

    // A new invoice can become current after the refund. In that case leave
    // the subscription uncanceled and retry from the new invoice event instead
    // of hiding an additional unrefunded charge behind a terminal status.
    await retrieveCurrentPaymentContext();
    await cancelDeniedVipSubscription(subscription.id);
    if (typeof resolvePaidVipWebhookAlerts === 'function') {
        await resolvePaidVipWebhookAlerts({
            invoiceId: stripeObjectId(triggerInvoice),
            eventId,
            resolution: 'compensated',
        });
    }
}

// Never throws: the hold is a courtesy to a member whose charge has not been
// tried yet, and it must not be able to fail the event that carries it. With
// no hold the member is exactly where they were before 2026-12-22.
async function holdVipRenewalCollectionWindow({
    subscription, candidate, existingSubscription, existingClaim,
    tier, priceUsd, userId, customerId, requestId, intentHash, profile,
}) {
    try {
        if (!existingSubscription || existingSubscription.user_id !== userId
            || existingSubscription.stripe_customer_id !== customerId
            || profile?.id !== userId || existingClaim?.state === 'admitting') return 'skipped';
        const decision = vipRenewalCollectionHold({
            subscription, invoice: candidate, ledger: existingSubscription, tier,
        });
        if (!decision.hold) return decision.reason;
        const { data, error } = await vipSubscriptionRpc(() =>
            getSupabase().rpc('apply_vip_subscription_projection', {
                p_user_id: userId,
                p_stripe_subscription_id: subscription.id,
                p_stripe_customer_id: customerId,
                p_request_id: requestId,
                p_intent_hash: intentHash,
                p_tier: tier,
                p_status: 'active',
                p_price_usd: priceUsd,
                p_current_period_start: decision.paidPeriodStart,
                p_current_period_end: decision.holdUntil,
                p_cancel_at_period_end: false,
                p_canceled_at: null,
            })
        );
        if (error || data?.success !== true) {
            console.warn(`[stripe-webhook] VIP renewal hold for ${subscription.id} not written: `
                + `${error?.message || data?.state || 'unknown'}`);
            return 'not_written';
        }
        console.info(`[stripe-webhook] VIP renewal hold for ${subscription.id} until ${decision.holdUntil}`);
        return 'held';
    } catch (error) {
        console.warn('[stripe-webhook] VIP renewal hold failed:', error?.message || error);
        return 'failed';
    }
}

async function handleStripeSubscriptionEvent(subscriptionReference, {
    checkoutSession: suppliedCheckoutSession = null,
    triggerInvoice = null,
    authoritative = false,
    reconciliationDepth = 0,
    eventId = null,
} = {}) {
    const subscriptionId = stripeObjectId(subscriptionReference);
    if (!subscriptionId) throw new Error('Stripe subscription event has no subscription id');

    const subscription = authoritative
        ? subscriptionReference
        : await stripe.subscriptions.retrieve(subscriptionId, {
            expand: ['items.data.price'],
        });
    if (!subscription || subscription.id !== subscriptionId) {
        throw new Error('Stripe did not return the exact current subscription');
    }
    if (triggerInvoice
        && stripeObjectId(triggerInvoice.subscription) !== subscriptionId) {
        throw new Error('Stripe invoice event does not match its current subscription');
    }
    const projectedFingerprint = vipSubscriptionFingerprint(subscription);

    const status = String(subscription.status || '').trim().toLowerCase();
    if (!VIP_SUBSCRIPTION_STATUSES.has(status)) {
        throw new Error(`Stripe VIP subscription has unsupported status ${status || 'missing'}`);
    }

    const knownVipPrices = configuredVipPrices();
    const knownVipPriceIds = Object.keys(knownVipPrices);
    const subscriptionAuthority = classifyStripeSubscriptionForVip(subscription, {
        knownVipPriceIds,
    });

    const { data: existingSubscription, error: existingSubscriptionError } = await getSupabase()
        .from('vip_subscriptions')
        .select('id, user_id, stripe_subscription_id, stripe_customer_id, tier, status, current_period_start, current_period_end')
        .eq('stripe_subscription_id', subscriptionId)
        .maybeSingle();
    if (existingSubscriptionError) throw existingSubscriptionError;
    const { data: existingCommander, error: existingCommanderError } = await getSupabase()
        .from('commander_subscriptions')
        .select('id, stripe_subscription_id')
        .eq('stripe_subscription_id', subscriptionId)
        .maybeSingle();
    if (existingCommanderError) throw existingCommanderError;

    let existingClaim = null;
    let existingClaimUserId = null;
    if (existingSubscription?.user_id) {
        const { data, error } = await getSupabase()
            .from('vip_subscription_checkout_claims')
            .select('request_id, intent_hash, state, session_id')
            .eq('user_id', existingSubscription.user_id)
            .maybeSingle();
        if (error) throw error;
        existingClaim = data;
        existingClaimUserId = existingSubscription.user_id;
    }

    let paymentContext = {
        checkoutSession: suppliedCheckoutSession,
        invoice: null,
        error: null,
    };
    if (suppliedCheckoutSession) {
        paymentContext = await discoverInitialSubscriptionPayment(
            subscription,
            suppliedCheckoutSession
        );
    } else if (subscriptionAuthority !== STRIPE_VIP_AUTHORITY.COMMANDER
        && (
            !existingSubscription
            || !hasExplicitSubscriptionTierEvidence(subscription, knownVipPrices)
            || !metadataText(subscription.metadata, 'checkout_request_id')
            || !metadataText(subscription.metadata, 'checkout_intent_hash')
            || Boolean(existingClaim?.session_id)
        )) {
        paymentContext = await discoverInitialSubscriptionPayment(subscription);
    }
    const checkoutSession = paymentContext.checkoutSession;
    const checkoutAuthority = checkoutSession
        ? classifyStripeCheckoutSessionForVip(checkoutSession)
        : null;
    const hasCommanderIdentity = Boolean(
        metadataText(subscription.metadata, 'venue_id')
        || metadataText(checkoutSession?.metadata, 'venue_id')
    );
    const hasVipAuthority = subscriptionAuthority === STRIPE_VIP_AUTHORITY.VIP
        || checkoutAuthority === STRIPE_VIP_AUTHORITY.VIP
        || Boolean(existingSubscription);
    const hasCommanderAuthority = subscriptionAuthority === STRIPE_VIP_AUTHORITY.COMMANDER
        || checkoutAuthority === STRIPE_VIP_AUTHORITY.COMMANDER
        || hasCommanderIdentity
        || Boolean(existingCommander);

    if (hasVipAuthority && hasCommanderAuthority) {
        throw new Error('Stripe subscription conflicts between VIP and Commander authority');
    }
    if (hasCommanderAuthority) {
        return status === 'canceled' || status === 'incomplete_expired'
            ? handleCommanderSubscriptionCanceled(subscription)
            : handleCommanderSubscriptionUpdate(subscription);
    }
    if (!hasVipAuthority) {
        console.info(`[stripe-webhook] subscription ${subscriptionId} has no exact VIP authority; ignored`);
        return;
    }
    const { tier, source: tierSource } = resolveExactVipTier(
        subscription,
        checkoutSession,
        existingSubscription,
        knownVipPrices,
        { hasPendingAdmission: existingClaim?.state === 'admitting' }
    );
    const priceUsd = validateVipOffer(subscription, tier);
    const currentPeriodStart = stripeTimestamp(
        subscription.current_period_start,
        'current_period_start'
    );
    const currentPeriodEnd = stripeTimestamp(
        subscription.current_period_end,
        'current_period_end'
    );
    if (!currentPeriodStart || !currentPeriodEnd || currentPeriodStart >= currentPeriodEnd) {
        throw new Error('Stripe VIP subscription has an incomplete current period');
    }
    if (typeof subscription.cancel_at_period_end !== 'boolean') {
        throw new Error('Stripe VIP subscription has invalid cancel_at_period_end');
    }
    const canceledAt = status === 'canceled'
        ? stripeTimestamp(subscription.canceled_at, 'canceled_at')
        : null;

    const customerId = consistentText('customer identity', [
        stripeObjectId(subscription.customer),
        stripeObjectId(checkoutSession?.customer),
    ]);
    if (!customerId) throw new Error('Stripe VIP subscription has no customer identity');
    const stripeCustomer = await stripe.customers.retrieve(customerId);
    // A deleted customer has only an id. A signed terminal event for
    // the recorded owner must still be able to end that subscription.
    const deletedTerminal = stripeCustomer?.deleted === true && VIP_FIRST_SEEN_TERMINAL_STATUSES.has(status)
        && existingSubscription?.stripe_customer_id === customerId;
    if (stripeCustomer?.id !== customerId || (stripeCustomer.deleted && !deletedTerminal)
        || !vipPaymentModeMatches(subscription, ...(deletedTerminal ? [] : [stripeCustomer]),
            ...(checkoutSession ? [checkoutSession] : []))) {
        throw new Error('Stripe VIP customer identity or mode mismatch');
    }

    const { data: customerProfile, error: customerProfileError } = await getSupabase()
        .from('profiles')
        .select('id, stripe_customer_id')
        .eq('stripe_customer_id', customerId)
        .maybeSingle();
    if (customerProfileError) throw customerProfileError;
    const userId = consistentText('user identity', [
        metadataText(subscription.metadata, 'user_id'),
        metadataText(checkoutSession?.metadata, 'user_id'),
        metadataText(stripeCustomer?.metadata, 'smarter_poker_id'),
        metadataText(stripeCustomer?.metadata, 'user_id'),
        existingSubscription?.user_id || null,
        customerProfile?.id || null,
    ]);
    if (!userId || !UUID_PATTERN.test(userId)) {
        throw new Error('Stripe VIP subscription has no valid profile identity');
    }

    const { data: profile, error: profileError } = customerProfile?.id === userId
        ? { data: customerProfile, error: null }
        : await getSupabase()
            .from('profiles')
            .select('id, stripe_customer_id')
            .eq('id', userId)
            .maybeSingle();
    if (profileError) throw profileError;

    if (existingClaimUserId !== userId) {
        const { data, error } = await getSupabase()
            .from('vip_subscription_checkout_claims')
            .select('request_id, intent_hash, state, session_id')
            .eq('user_id', userId)
            .maybeSingle();
        if (error) throw error;
        existingClaim = data;
        existingClaimUserId = userId;
    }

    let requestId = consistentText('checkout request identity', [
        metadataText(subscription.metadata, 'checkout_request_id'),
        metadataText(checkoutSession?.metadata, 'checkout_request_id'),
    ]);
    let intentHash = consistentText('checkout intent hash', [
        metadataText(subscription.metadata, 'checkout_intent_hash'),
        metadataText(checkoutSession?.metadata, 'checkout_intent_hash'),
    ]);
    if (!requestId && !intentHash) {
        ({ requestId, intentHash } = syntheticLegacySubscriptionIdentity(subscriptionId, userId));
    } else if (!requestId || !intentHash) {
        throw new Error('Stripe VIP subscription has an incomplete checkout identity');
    }
    if (requestId.length > 200 || !/^[a-f0-9]{64}$/.test(intentHash)) {
        throw new Error('Stripe VIP subscription has an invalid checkout identity');
    }
    const sessionId = consistentText('Checkout Session identity', [
        checkoutSession?.id || null,
        metadataText(subscription.metadata, 'checkout_session_id'),
    ]);
    const hasAdmittingClaim = existingClaim?.state === 'admitting';
    const storedClaimSessionMatches = !existingClaim?.session_id
        || existingClaim.session_id === checkoutSession?.id;
    const claimMatchesExactAdmission = hasAdmittingClaim
        && existingClaim.request_id === requestId
        && existingClaim.intent_hash === intentHash
        && storedClaimSessionMatches;

    if (!storedClaimSessionMatches) {
        // The player was refunded, then opened another checkout, which took the
        // claim over. The refunded one is finished: nothing is owed and the new
        // claim is not ours to touch. Anything not proved refunded still throws.
        const refundedInvoiceId = stripeObjectId(triggerInvoice)
            || stripeObjectId(checkoutSession?.invoice)
            || stripeObjectId(subscription.latest_invoice);
        if (!existingSubscription
            && status === 'canceled'
            && refundedInvoiceId
            && typeof isVipInvoiceAlreadyCompensated === 'function'
            && await isVipInvoiceAlreadyCompensated(stripe, refundedInvoiceId)) {
            if (typeof resolvePaidVipWebhookAlerts === 'function') {
                await resolvePaidVipWebhookAlerts({
                    invoiceId: refundedInvoiceId,
                    eventId,
                    resolution: 'compensated',
                });
            }
            console.info(`[stripe-webhook] refunded VIP subscription ${subscriptionId} ignored beside a newer checkout`);
            return;
        }
        throw new Error(
            `Stripe VIP subscription ${subscriptionId} conflicts with its claimed Checkout Session`
        );
    }

    if (hasAdmittingClaim && !claimMatchesExactAdmission) {
        throw new Error(
            `Stripe VIP subscription ${subscriptionId} conflicts with an admitting claim`
        );
    }

    if (!existingSubscription && VIP_FIRST_SEEN_TERMINAL_STATUSES.has(status)) {
        if (!hasAdmittingClaim) {
            const terminalInvoiceId = stripeObjectId(triggerInvoice)
                || stripeObjectId(checkoutSession?.invoice)
                || stripeObjectId(subscription.latest_invoice);
            if (status === 'canceled'
                && terminalInvoiceId
                && typeof isVipInvoiceAlreadyCompensated === 'function'
                && await isVipInvoiceAlreadyCompensated(stripe, terminalInvoiceId)) {
                if (typeof resolvePaidVipWebhookAlerts === 'function') {
                    await resolvePaidVipWebhookAlerts({
                        invoiceId: terminalInvoiceId,
                        eventId,
                        resolution: 'compensated',
                    });
                }
            }
            console.info(`[stripe-webhook] first-seen terminal VIP subscription ${subscriptionId} ignored`);
            return;
        }
        // A matching admitting claim means a prior attempt installed the fence
        // and may have crashed before creating a ledger row. Project terminal
        // state atomically and finalize that exact fence instead of stranding it.
    }

    // A signed invoice event is compensation authority only for the freshly
    // retrieved subscription's current invoice and period. Validate this before
    // admission so a delayed historical event cannot alter a claim or provider.
    if (triggerInvoice) {
        const line = triggerInvoice.lines?.data?.[0];
        if (existingSubscription?.user_id === userId && existingSubscription.stripe_customer_id === customerId
            && stripeObjectId(triggerInvoice.customer) === customerId && vipPaymentModeMatches(subscription, triggerInvoice)
            && triggerInvoice.id !== stripeObjectId(subscription.latest_invoice)
            && triggerInvoice.lines?.has_more === false && triggerInvoice.lines.data.length === 1
            && stripeObjectId(line.subscription) === subscriptionId && Number.isSafeInteger(line.period?.end)
            && line.period.end <= subscription.current_period_start) return;
        triggerInvoicePaymentContext(triggerInvoice, subscription);
    }

    // The current checkout never creates free trials. A historical trial
    // may change its cancellation flag but cannot acquire extra time.
    if (status === 'trialing' && (existingSubscription?.status !== 'trialing'
        || Date.parse(existingSubscription.current_period_start) !== Date.parse(currentPeriodStart)
        || Date.parse(existingSubscription.current_period_end) !== Date.parse(currentPeriodEnd))) {
        throw new Error('Trial status cannot start or extend paid access');
    }
    // The subscription can advance before Stripe collects a renewal. For an
    // acquired or extended term, require the exact paid line before writing
    // a claim, profile, membership, card fingerprint or refund.
    let verifiedInvoice = null;
    let paymentReversed = false;
    if (status === 'active') {
        const latest = stripeObjectId(subscription.latest_invoice);
        if (!latest) throw new Error('Active VIP subscription has no invoice');
        const candidate = triggerInvoice || (paymentContext.invoice?.id === latest
            ? paymentContext.invoice
            : await stripe.invoices.retrieve(latest, { expand: ['charge'] }));
        if (candidate?.id !== latest || stripeObjectId(candidate.subscription) !== subscriptionId
            || stripeObjectId(candidate.customer) !== customerId || !vipPaymentModeMatches(subscription, candidate)) {
            throw new Error('Stripe VIP invoice ownership or mode mismatch');
        }
        // A pending provider update must not promote the next month early.
        // The signed success event will project it once the charge settles.
        // Until Stripe has TRIED the card (about an hour after the boundary)
        // the paid term is held open, at most two hours, so a member in good
        // standing does not lose VIP on every renewal. A failed attempt
        // revokes it; see src/lib/store/vipRenewalCollectionHold.mjs.
        if (!triggerInvoice && ['open', 'draft'].includes(candidate.status)) {
            await holdVipRenewalCollectionWindow({
                subscription, candidate, existingSubscription, existingClaim,
                tier, priceUsd, userId, customerId, requestId, intentHash, profile,
            });
            return;
        }
        const sameTerm = existingSubscription?.status === 'active'
            && Date.parse(existingSubscription.current_period_start) === Date.parse(currentPeriodStart)
            && Date.parse(existingSubscription.current_period_end) === Date.parse(currentPeriodEnd);
        const admittedTerm = sameTerm && existingSubscription.tier === tier;
        if (!(admittedTerm && candidate.billing_reason === 'subscription_update')) {
            const paid = await withVipInvoiceCharge(stripe, candidate);
            if (vipMembershipPaymentMatches(subscription, paid, userId, tier)) {
                verifiedInvoice = paid;
            } else if (!(existingSubscription?.status === 'active'
                    && vipSwitchPaymentMatches(subscription, paid, userId, tier))) {
                // A worker may die after refund but before cancellation.
                // Resume only a proven platform denial, never issue another
                // refund or cancel an unrelated, later paid subscription.
                if (paid.charge?.refunded === true && paid.charge.amount_refunded === paid.amount_paid
                    && paid.amount_paid > 0 && paid.currency === 'usd' && paid.charge.currency === 'usd'
                    && stripeObjectId(paid.charge.invoice) === paid.id && stripeObjectId(paid.charge.customer) === customerId
                    && vipPaymentModeMatches(paid, paid.charge)) {
                    const refunds = await stripe.refunds.list({ charge: paid.charge.id, limit: 100 });
                    const exact = refunds.has_more === false && refunds.data?.find((refund) =>
                        refund.status === 'succeeded' && refund.amount === paid.amount_paid
                        && refund.currency === 'usd' && stripeObjectId(refund.charge) === paid.charge.id
                        && refund.metadata?.stripe_invoice_id === paid.id
                        && refund.metadata?.stripe_subscription_id === subscriptionId
                        && (existingSubscription
                            ? refund.metadata.smarter_poker_reason === 'vip_reactivation_overlap'
                            : paid.billing_reason === 'subscription_create' && paymentContext.invoice?.id === paid.id
                              && ['vip_acquisition_overlap', ...Object.values(VIP_DISCOUNTED_ADMISSION_DENIALS)]
                                  .includes(refund.metadata.smarter_poker_reason)));
                    if (exact) {
                        const fresh = await stripe.subscriptions.retrieve(subscriptionId);
                        if (fresh?.id !== subscriptionId || stripeObjectId(fresh.latest_invoice) !== paid.id
                            || stripeObjectId(fresh.customer) !== customerId || !vipPaymentModeMatches(paid, fresh)) {
                            throw new Error('VIP compensation changed before cancellation');
                        }
                        if (fresh.status !== 'canceled') await cancelDeniedVipSubscription(subscriptionId);
                        if (exact.metadata.smarter_poker_reason === VIP_DISCOUNTED_ADMISSION_DENIALS.cardReused
                            && checkoutSession?.metadata?.checkout_intent_hash) {
                            await releaseRefundedIntro(getSupabase(), checkoutSession);
                        }
                        if (typeof resolvePaidVipWebhookAlerts === 'function') {
                            await resolvePaidVipWebhookAlerts({
                                invoiceId: paid.id,
                                eventId,
                                resolution: 'compensated',
                            });
                        }
                        return;
                    }
                    if (!admittedTerm) return;
                }
                // The payment was proved when this exact term was admitted. A
                // later refund or dispute does not unprove it: the member's
                // cancellation or status change is still recorded, and nothing
                // is granted or paid on it. A new or longer term never gets here.
                paymentReversed = admittedTerm
                    && (paid.charge?.amount_refunded > 0 || paid.charge?.disputed === true);
                if (!paymentReversed) throw new Error('Stripe VIP membership lacks verified current payment');
            }
        }
    }

    if (!profile || profile.id !== userId) {
        await compensateDeniedVipSubscription(subscription, paymentContext);
        return;
    }
    if (profile.stripe_customer_id
        && profile.stripe_customer_id !== customerId
        && !claimMatchesExactAdmission) {
        throw new Error('Stripe VIP subscription conflicts with the profile customer');
    }

    // ONE $1 MONTH PER CARD. A subscription sold on the $1 first month is
    // checked once, before it is first admitted
    // (src/lib/store/vipDiscountedAdmission.mjs): a card that already paid a
    // $1 month for another account is refunded and ended through the same
    // compensation as any other denied acquisition, with the reason on the Stripe refund. A
    // charge that cannot be fetched throws and Stripe retries; a paid charge
    // with no card fingerprint (Link, Cash App, Amazon Pay...) is keyed by its
    // own instrument or admitted on the account limit, never retried forever.
    // Already-admitted
    // subscriptions and every other subscription are untouched.
    if (!existingSubscription && VIP_BLOCKING_SUBSCRIPTION_STATUSES.has(status)) {
        const discounted = await vipDiscountedAdmissionDecision({
            supabase: getSupabase(),
            stripe,
            subscription,
            userId,
            paymentContext,
        });
        // The first charge has not gone through. Nothing was bought yet, and
        // Stripe sends its own events when it is paid or expires.
        if (discounted.awaitingPayment) {
            console.info(`[stripe-webhook] VIP subscription ${subscriptionId} awaits its first payment`);
            return;
        }
        if (!discounted.admit) {
            console.warn(
                `[stripe-webhook] VIP subscription ${subscriptionId} denied: ${discounted.reason}`
            );
            await compensateDeniedVipSubscription(subscription, paymentContext, {
                denialReason: discounted.reason,
                eventId,
            });
            return;
        }
    }

    // All provider and database reads above finish before this first VIP write.
    // The admission RPC locks the profile and installs/retains the Diamond fence.
    const { data: admission, error: admissionError } = await vipSubscriptionRpc(() =>
        getSupabase().rpc(
            'admit_vip_subscription_checkout',
            {
                p_user_id: userId,
                p_stripe_subscription_id: subscriptionId,
                p_request_id: requestId,
                p_intent_hash: intentHash,
                p_session_id: sessionId,
            }
        )
    );
    if (admissionError) throw admissionError;

    if (!admission?.success) {
        const denialState = String(admission?.state || 'unknown');
        // Compensation belongs only to a newly paid acquisition that never
        // entered our ledger. A delivery for an already-recorded subscription
        // can encounter an unrelated claim; refunding its historical initial
        // invoice would be destructive, so that case is quarantined instead.
        if (!existingSubscription && VIP_COMPENSATED_ADMISSION_DENIALS.has(denialState)) {
            await compensateDeniedVipSubscription(subscription, paymentContext, { eventId });
            return;
        }
        throw new Error(`Stripe VIP subscription admission failed: ${denialState}`);
    }
    if (!['admitted', 'replay'].includes(admission.state)) {
        throw new Error(`Stripe VIP subscription admission returned ${admission.state || 'unknown'}`);
    }
    if (tierSource === 'ledger'
        && (admission.state === 'admitted' || admission.finalize_required === true)) {
        throw new Error('A recycled VIP subscription requires authoritative Stripe tier metadata');
    }

    // One database transaction now owns both the exact ledger mutation and the
    // profile projection. Passing every current Stripe field clears stale values
    // left if admission recycled a terminal one-row-per-user record then crashed.
    const { data: projection, error: projectionError } = await vipSubscriptionRpc(() =>
        getSupabase().rpc(
            'apply_vip_subscription_projection',
            {
                p_user_id: userId,
                p_stripe_subscription_id: subscriptionId,
                p_stripe_customer_id: customerId,
                p_request_id: requestId,
                p_intent_hash: intentHash,
                p_tier: tier,
                p_status: status,
                p_price_usd: priceUsd,
                p_current_period_start: currentPeriodStart,
                p_current_period_end: currentPeriodEnd,
                p_cancel_at_period_end: subscription.cancel_at_period_end,
                p_canceled_at: canceledAt,
            }
        )
    );
    if (projectionError) throw projectionError;
    if (projection?.success !== true) {
        if (projection?.state === 'reactivation_entitlement_conflict') {
            await compensateVipReactivationConflict(subscription, triggerInvoice);
            return;
        }
        throw new Error(
            `Stripe VIP subscription projection failed: ${projection?.state || 'unknown'}`
        );
    }
    if (projection?.projected !== true
        || projection?.state !== 'projected'
        || projection?.stripe_subscription_id !== subscriptionId
        || projection?.status !== status) {
        throw new Error('Stripe VIP subscription projection was not confirmed');
    }

    // Stripe may update the same subscription while this invocation is between
    // its first provider read and the atomic database projection. Re-read after
    // projecting every authoritative field and only finalize a stable snapshot.
    // A changed snapshot re-enters admission with the exact Checkout context;
    // the existing `admitting` fence remains held throughout reconciliation.
    const reconciledSubscription = await stripe.subscriptions.retrieve(subscriptionId, {
        expand: ['items.data.price'],
    });
    if (!reconciledSubscription || reconciledSubscription.id !== subscriptionId) {
        throw new Error('Stripe did not return the exact reconciled subscription');
    }
    const reconciledFingerprint = vipSubscriptionFingerprint(reconciledSubscription);
    if (reconciledFingerprint !== projectedFingerprint) {
        if (reconciliationDepth >= VIP_SUBSCRIPTION_RECONCILIATION_LIMIT) {
            throw new Error('Stripe VIP subscription changed repeatedly during reconciliation');
        }
        return handleStripeSubscriptionEvent(reconciledSubscription, {
            checkoutSession,
            triggerInvoice,
            authoritative: true,
            reconciliationDepth: reconciliationDepth + 1,
            eventId,
        });
    }

    const finalizeRequired = admission.state === 'admitted'
        || (admission.state === 'replay' && admission.finalize_required === true);
    if (finalizeRequired) {
        const { data: finalized, error: finalizeError } = await vipSubscriptionRpc(() =>
            getSupabase().rpc(
                'finalize_vip_subscription_admission',
                {
                    p_user_id: userId,
                    p_stripe_subscription_id: subscriptionId,
                    p_request_id: requestId,
                    p_intent_hash: intentHash,
                }
            )
        );
        if (finalizeError
            || finalized?.success !== true
            || !['finalized', 'replay'].includes(finalized?.state)) {
            throw finalizeError || new Error('Stripe VIP subscription admission was not finalized');
        }
    }

    // Only this exit means "the VIP ledger now holds exactly this Stripe
    // state". Every other exit (ignored, Commander, compensated) returns
    // nothing, so a caller can never notify a member about a subscription
    // that was not projected.
    return { projected: true, userId, tier, status, subscription, verifiedInvoice, paymentReversed };
}

async function handleInvoicePaymentSucceeded(eventInvoice) {
    const eventId = arguments.length > 1 ? arguments[1] : null;
    const subscriptionId = eventInvoiceSubscriptionId(eventInvoice);
    if (subscriptionId) {
        const invoice = await pinnedEventInvoice(eventInvoice);
        const outcome = await handleStripeSubscriptionEvent(subscriptionId, { triggerInvoice: invoice });
        await settleProjectedVipRewards(outcome, invoice, eventId);
        if (outcome?.projected && !outcome.paymentReversed && outcome.userId && Number(invoice?.amount_paid || 0) > 0) {
            await emitStripeMetaConversion({
                eventName: 'Purchase',
                dedupeKey: invoice.id || subscriptionId,
                eventId: `stripe_inv_${invoice.id || subscriptionId}`,
                userId: outcome.userId,
                email: invoice.customer_email,
                value: Number(invoice.amount_paid || 0) / 100,
                currency: invoice.currency || 'USD',
                customData: {
                    content_type: 'subscription_invoice',
                    billing_reason: invoice.billing_reason || 'subscription',
                    tier: outcome.tier || 'vip',
                },
            });
        }
    }
}

// A paid Checkout, current subscription update or invoice can arrive first.
// All use the same locked, invoice-bound payment writer and notice identities.
// Never acknowledge a failed settlement as a successfully handled event.
async function settleProjectedVipRewards(outcome, invoice, eventId = null) {
    if (outcome?.paymentReversed) return;
    const promo = await applyVipPromoAward(getSupabase(), outcome, invoice);
    if (promo.kind) {
        console.info(`[stripe-webhook] VIP ${promo.kind} promo for ${outcome.userId}: ${promo.status}`);
    }
    if (outcome?.projected === true
        && outcome.status === 'active'
        && promo?.status !== 'payment_reversed'
        && typeof resolvePaidVipWebhookAlerts === 'function') {
        await resolvePaidVipWebhookAlerts({
            invoiceId: stripeObjectId(invoice),
            eventId,
        });
    }
    await sendVipLifecycleNotice(outcome, () => buildVipIntroConfirmationNotice({
        subscription: outcome.subscription,
        invoice,
        award: promo.result,
        tier: outcome.tier,
        status: outcome.status,
    }));
    await sendVipLifecycleNotice(outcome, () => buildVipRenewalRewardNotice({
        subscription: outcome.subscription,
        invoice,
        award: promo.result,
        tier: outcome.tier,
        status: outcome.status,
    }));
}

async function emitStripeMetaConversion({
    eventName,
    dedupeKey,
    eventId,
    userId,
    email,
    value,
    currency,
    customData,
}) {
    if (!userId || !eventId) return;
    try {
        const sb = getSupabase();
        let resolvedEmail = typeof email === 'string' ? email : '';
        if (!resolvedEmail && sb?.auth?.admin?.getUserById) {
            const { data } = await sb.auth.admin.getUserById(userId);
            resolvedEmail = data?.user?.email || '';
        }
        const leadId = resolvedEmail ? await lookupAndMatchLeadId(sb, { email: resolvedEmail, userId }) : '';
        const claim = await claimMetaConversionReceipt(sb, {
            userId,
            eventName,
            dedupeKey: dedupeKey || eventId,
            eventId,
            leadId: leadId || null,
        });
        if (claim.duplicate) return;
        const result = await sendMetaPurchase({
            eventName,
            eventId,
            userId,
            email: resolvedEmail || undefined,
            leadId: leadId || undefined,
            value,
            currency,
            eventSourceUrl: 'https://smarter.poker/hub/vip-membership',
            customData,
        });
        if (result.sent === true) {
            await markMetaConversionReceiptSent(sb, {
                userId,
                eventName,
                dedupeKey: dedupeKey || eventId,
            });
        }
    } catch (metaErr) {
        console.warn('[stripe-webhook] Meta CAPI conversion telemetry failed (non-fatal):', metaErr?.message || metaErr);
    }
}

async function handleInvoicePaymentFailed(eventInvoice) {
    const subscriptionId = eventInvoiceSubscriptionId(eventInvoice);
    if (subscriptionId) {
        const invoice = await pinnedEventInvoice(eventInvoice);
        const outcome = await handleStripeSubscriptionEvent(subscriptionId);
        await sendVipLifecycleNotice(outcome, () => buildVipPaymentFailedNotice({
            subscription: outcome.subscription,
            invoice,
            status: outcome.status,
        }));
    }
}

// -------------------------------------------------------------------------
// INVOICE EVENTS ARRIVE IN THE ACCOUNT'S API VERSION (2026-11-27)
//
// The webhook endpoint has no pinned version, so Stripe signs invoice events
// in the account default (2026-01-28.clover). From 2025-03-31 that shape has
// no `invoice.subscription` (it moved to parent.subscription_details) and no
// `invoice.paid`. The handlers above were written for the 2023-10-16 shape the
// API client is pinned to, so reading `invoice.subscription` off the event
// found nothing and all three invoice handlers silently did nothing.
//
// The subscription id is read from either shape, and a settled invoice is
// re-read through the pinned client so every field downstream is the one the
// code was written for. The subscription itself was already re-read.
// -------------------------------------------------------------------------
function eventInvoiceSubscriptionId(invoice) {
    return stripeObjectId(invoice?.subscription)
        || stripeObjectId(invoice?.parent?.subscription_details?.subscription)
        || null;
}

async function pinnedEventInvoice(invoice) {
    const invoiceId = stripeObjectId(invoice);
    if (!invoiceId) throw new Error('Stripe invoice event has no invoice id');
    const pinned = await stripe.invoices.retrieve(invoiceId, { expand: ['charge'] });
    if (!pinned || pinned.id !== invoiceId) {
        throw new Error('Stripe did not return the exact event invoice');
    }
    return withVipInvoiceCharge(stripe, pinned);
}

// -------------------------------------------------------------------------
// VIP LIFECYCLE NOTICES (2026-11-27)
//
// The member is told three things, each once: the $1 signup terms, the first
// full-price renewal before it happens, and a renewal that failed. A notice
// is sent only AFTER the membership work for the event has fully succeeded,
// and it can never fail the event: the settlement above is what Stripe's
// retry protects, not the email.
// -------------------------------------------------------------------------
async function sendVipLifecycleNotice(outcome, buildNotice) {
    try {
        if (outcome?.projected !== true || !outcome.userId) return 'skipped';
        const notice = buildNotice();
        if (!notice) return 'skipped';
        const result = await deliverVipLifecycleNotice({
            supabase: getSupabase(),
            userId: outcome.userId,
            notice,
            sendEmail: sendTransactionalEmail,
            log: (line) => console.warn(line),
        });
        console.info(`[stripe-webhook] ${notice.type} for ${outcome.userId}: ${result}`);
    } catch (error) {
        console.warn('[stripe-webhook] VIP lifecycle notice failed:', error?.message || error);
        return 'failed';
    }
    return 'done';
}

async function handleInvoiceUpcoming(eventInvoice) {
    // An upcoming invoice has no id to re-read, so its one moved field is
    // normalized in place. The builder reads only amount_due, customer and
    // subscription, which mean the same in both shapes.
    const subscriptionId = eventInvoiceSubscriptionId(eventInvoice);
    if (!subscriptionId) return;
    const invoice = { ...eventInvoice, subscription: subscriptionId };
    // The ledger row is the authority that this is a VIP subscription and who
    // owns it. No row, or a row that is not active, means there is nobody to
    // remind and Stripe is not called.
    const { data: ledgerRow, error: ledgerError } = await getSupabase()
        .from('vip_subscriptions')
        .select('user_id, tier, status')
        .eq('stripe_subscription_id', subscriptionId)
        .maybeSingle();
    if (ledgerError) throw ledgerError;
    if (!ledgerRow?.user_id || ledgerRow.status !== 'active') return;

    const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
        expand: ['items.data.price', 'latest_invoice'],
    });
    if (!subscription || subscription.id !== subscriptionId) {
        throw new Error('Stripe did not return the exact upcoming-invoice subscription');
    }
    return sendVipLifecycleNotice(
        { projected: true, userId: ledgerRow.user_id },
        () => buildVipFirstRenewalReminderNotice({
            subscription,
            upcomingInvoice: invoice,
            tier: ledgerRow.tier,
            userId: ledgerRow.user_id,
        })
    );
}

// -------------------------------------------------------------------------
// DISPUTES (Diamond Accounting Standard D10 / Lane D)
//
// `charge.dispute.*` was neither subscribed at Stripe nor handled here, so a
// chargeback took the money back and the diamonds it bought stayed in the
// player's balance forever. Nothing froze, nothing reversed, and nothing even
// recorded that a dispute existed. A dispute lost by silence is a money defect.
//
// The database side is `fn_diamond_purchase_dispute`, which is idempotent on
// (dispute id, event) by primary key and does the work:
//   created          freezes the purchase lot and files a critical incident
//                    carrying the evidence deadline
//   funds_withdrawn  runs the SAME pro-rata reversal a refund runs
//   closed           won unfreezes, lost leaves the reversal standing
//
// Correlation is byte-for-byte the shape `handleRefund` uses: the payment
// intent first, then the Checkout Sessions listing as a fallback, because both
// completed diamond purchases in production carry a NULL payment intent and the
// primary lookup cannot find them.
// -------------------------------------------------------------------------

/**
 * Find the diamond purchase behind a Stripe payment intent, or null.
 * Payment intent first, Checkout Sessions listing second.
 */
async function correlateDiamondPurchase(paymentIntent) {
    if (!paymentIntent) return null;

    const { data: purchase, error: purchaseReadError } = await getSupabase()
        .from('diamond_purchases')
        .select('id')
        .eq('stripe_payment_intent_id', paymentIntent)
        .maybeSingle();
    if (purchaseReadError) throw purchaseReadError;
    if (purchase) return purchase.id;

    const sessions = await stripe.checkout.sessions.list({ payment_intent: paymentIntent, limit: 10 });
    // Review R2-08 (2026-09-07): the type test belongs in the predicate. Picking the first
    // session that merely carries a purchase_id and then testing its type returned null when
    // a merchandise or VIP session sat first, and both completed diamond purchases in
    // production have a NULL payment intent, so this fallback is the only path to them.
    const checkoutSession = sessions.data.find((entry) => (
        entry.metadata?.type === 'diamonds' && entry.metadata?.purchase_id
    ));
    if (checkoutSession?.metadata?.purchase_id) {
        const { data: recovered, error: recoveredError } = await getSupabase()
            .from('diamond_purchases')
            .select('id')
            .eq('id', checkoutSession.metadata.purchase_id)
            .maybeSingle();
        if (recoveredError) throw recoveredError;
        if (recovered) return recovered.id;
    }
    return null;
}

/**
 * Find the one-time Lifetime VIP purchase behind a Stripe payment intent.
 * Old completed rows may predate payment-intent persistence, so the typed
 * Checkout Session is the same fail-closed fallback used by Diamond orders.
 */
async function correlateLifetimePurchase(paymentIntent) {
    if (!paymentIntent) return null;

    const { data: purchase, error: purchaseReadError } = await getSupabase()
        .from('vip_lifetime_purchases')
        .select('id')
        .eq('stripe_payment_intent_id', paymentIntent)
        .maybeSingle();
    if (purchaseReadError) throw purchaseReadError;
    if (purchase) return purchase.id;

    const sessions = await stripe.checkout.sessions.list({ payment_intent: paymentIntent, limit: 10 });
    const checkoutSession = sessions.data.find((entry) => (
        entry.metadata?.type === 'vip_lifetime' && entry.metadata?.purchase_id
    ));
    if (!checkoutSession?.metadata?.purchase_id) return null;

    const { data: recovered, error: recoveredError } = await getSupabase()
        .from('vip_lifetime_purchases')
        .select('id')
        .eq('id', checkoutSession.metadata.purchase_id)
        .maybeSingle();
    if (recoveredError) throw recoveredError;
    return recovered?.id || null;
}

async function applyLifetimeReversal(purchaseId, {
    chargeAmount,
    cumulativeRefund = 0,
    event = 'refund',
    disputeId = null,
    disputeAmount = null,
} = {}) {
    const { data: result, error } = await getSupabase().rpc(
        'reconcile_vip_lifetime_card_reversal_atomic',
        {
            p_purchase_id: purchaseId,
            p_charge_amount_cents: chargeAmount,
            p_refunded_amount_cents: cumulativeRefund,
            p_event: event,
            p_dispute_id: disputeId,
            p_dispute_amount_cents: disputeAmount,
        }
    );
    if (error) throw error;
    if (!result?.success) {
        throw new Error(`Lifetime VIP reversal failed: ${result?.error || 'unknown_error'}`);
    }
    return result;
}

async function lifetimePurchaseChargeAmount(purchaseId) {
    const { data, error } = await getSupabase().from('vip_lifetime_purchases')
        .select('price_usd').eq('id', purchaseId).maybeSingle();
    const cents = Math.round(Number(data?.price_usd) * 100);
    if (error || ![49900, 50000].includes(cents)) {
        throw new Error('Lifetime dispute price could not be verified');
    }
    return cents;
}

async function emitStripeDisputeAlert({
    dispute,
    eventType,
    correlation,
    purchaseId = null,
    evidenceDueBy = null,
}) {
    try {
        const disputeId = String(dispute?.id || '').trim();
        if (!disputeId) return;
        const rawAmount = Number(dispute?.amount);
        const amountCents = Number.isSafeInteger(rawAmount) && rawAmount >= 0 ? rawAmount : null;
        const currency = String(dispute?.currency || 'usd').toLowerCase().slice(0, 10);
        const reason = String(dispute?.reason || 'unknown').slice(0, 80);
        const status = String(dispute?.status || 'unknown').slice(0, 40);
        const favorable = typeof isDisputeFavorableClosure === 'function'
            ? isDisputeFavorableClosure(status)
            : ['won', 'warning_closed', 'prevented'].includes(status);
        const review = correlation === 'vip_subscription' && favorable;
        const severity = 'critical';
        const alertname = review ? 'StripeVipDisputeReview' : eventType === 'charge.dispute.created'
            ? 'StripeChargeDisputeCreated'
            : 'StripeChargeDisputeUpdated';
        await recordOperationalAlerts([{
            source: 'worldhub.stripe-webhook',
            event_key: alertEventKey({
                source: 'worldhub.stripe-webhook',
                alertname,
                dispute_id: disputeId,
                event_type: review ? 'review' : eventType,
                status,
            }),
            alertname,
            status: 'firing',
            severity,
            payload: {
                summary: review
                    ? 'VIP dispute resolved without loss. Review any earlier reward hold against the original payment.'
                    : `Stripe ${eventType} (${disputeId}, ${correlation}, reason=${reason}, amount_cents=${amountCents ?? 'unknown'} ${currency})`,
                dispute_id: disputeId,
                event_type: eventType,
                dispute_status: status,
                correlation,
                purchase_id: purchaseId,
                amount_cents: amountCents,
                currency,
                reason,
                evidence_due_by: evidenceDueBy,
            },
        }]);
    } catch (alertErr) {
        if (correlation === 'vip_subscription') throw alertErr;
        console.warn('[stripe-webhook] dispute alert could not be recorded:', alertErr?.message || alertErr);
    }
}

// A dispute that is open asks for a person and stays open until it ends. Its
// end (won, lost or closed) closes every alert the dispute opened. The one
// exception is a won VIP dispute whose reward hold still stands, because the
// withdrawn money has not come back: that is a review, and the
// funds_reinstated event closes it.
async function settleStripeDisputeAlerts(dispute, eventType, details) {
    const favorable = isDisputeFavorableClosure(dispute?.status);
    const ended = eventType === 'charge.dispute.closed'
        || eventType === 'charge.dispute.funds_reinstated'
        || favorable || dispute?.status === 'lost';
    if (!ended) {
        await emitStripeDisputeAlert({ dispute, eventType, ...details });
        return;
    }
    const holdOpen = details.correlation === 'vip_subscription' && favorable && details.holdOpen === true;
    await resolveStripeDisputeAlerts({
        disputeId: dispute?.id,
        status: dispute?.status,
        correlation: details.correlation,
        keepReview: holdOpen,
    });
    if (holdOpen) await emitStripeDisputeAlert({ dispute, eventType, ...details });
}

// Stripe sends dispute events in no fixed order, and a failed one again for
// three days. An event acts on the dispute as it is now, never as it was when
// the event was written: a late "created" after a win took back a Lifetime
// term or froze a Diamond pack that was already ours again.
async function currentStripeDispute(dispute) {
    const disputeId = String(dispute?.id || '');
    if (!disputeId) throw new Error('Stripe dispute arrived without an id');
    const current = await stripe.disputes.retrieve(disputeId);
    if (current?.id !== disputeId || !current.status
        || stripeObjectId(current.charge) !== stripeObjectId(dispute.charge)) {
        throw new Error('Stripe returned a different dispute');
    }
    return current;
}

// Any event of a dispute that has ended in our favor does what its closing does.
function disputeActsAs(dispute, eventType) {
    return isDisputeFavorableClosure(dispute.status) && eventType !== 'charge.dispute.funds_reinstated'
        ? 'charge.dispute.closed' : eventType;
}

async function disputeEventNow(event) {
    if (!event.type.startsWith('charge.dispute.')) return event;
    const object = await currentStripeDispute(event.data.object);
    return { ...event, type: disputeActsAs(object, event.type), data: { ...event.data, object } };
}

async function syncChargebackPromoDenial(supabase, dispute, eventType) {
    if (eventType !== 'charge.dispute.created' && eventType !== 'charge.dispute.funds_withdrawn') return;
    try {
        let userId = dispute?.metadata?.user_id || null;
        if (!userId) {
            const chargeId = stripeObjectId(dispute?.charge);
            if (chargeId) {
                const chargeObj = await stripe.charges.retrieve(chargeId);
                userId = chargeObj?.metadata?.user_id || null;
                const customerId = stripeObjectId(chargeObj?.customer);
                if (!userId && customerId) {
                    const { data: prof } = await supabase
                        .from('profiles')
                        .select('id')
                        .eq('stripe_customer_id', customerId)
                        .maybeSingle();
                    userId = prof?.id || null;
                }
            }
        }
        if (!userId) return;
        await supabase
            .from('ca_signup_bonus_reviews')
            .upsert({
                user_id: userId,
                decision: 'denied',
                reason_at_review: 'stripe_chargeback_dispute',
                decided_by: null,
                decided_at: new Date().toISOString(),
                note: `auto_denied: stripe_chargeback_dispute (${String(dispute?.id || 'unknown')})`,
            }, { onConflict: 'user_id' });
    } catch (syncErr) {
        console.warn('[stripe-webhook] chargeback promo denial sync failed (non-blocking):', syncErr?.message || syncErr);
    }
}

async function handleDispute(eventDispute, eventType) {
    const dispute = await currentStripeDispute(eventDispute);
    const acts = disputeActsAs(dispute, eventType);
    // Two-way World Hub <-> Club Arena abuse sync: a Stripe chargeback dispute
    // immediately locks the account out of all Club Arena & Hub promos.
    await syncChargebackPromoDenial(getSupabase(), dispute, acts);
    const rawDueByTop = Number(dispute?.evidence_details?.due_by);
    const evidenceDueByTop = Number.isFinite(rawDueByTop) && rawDueByTop > 0
        ? new Date(rawDueByTop * 1000).toISOString()
        : null;

    const reinstated = eventType === 'charge.dispute.funds_reinstated';

    // The closing event already gives back a gift, a Lifetime term or a Diamond
    // lot. Returned funds change only a VIP invoice's reward hold.
    if (!reinstated && await reverseVipGift(getSupabase(), stripe, dispute, acts)) {
        await settleStripeDisputeAlerts(dispute, eventType, { correlation: 'vip_gift', evidenceDueBy: evidenceDueByTop });
        return;
    }
    const paymentIntent = typeof dispute?.payment_intent === 'string'
        ? dispute.payment_intent
        : dispute?.payment_intent?.id;
    const disputeId = String(dispute?.id || '');
    if (!disputeId) {
        throw new Error('Stripe dispute arrived without an id');
    }

    const purchaseId = reinstated ? null : await correlateDiamondPurchase(paymentIntent);
    if (!purchaseId) {
        const lifetimePurchaseId = reinstated ? null : await correlateLifetimePurchase(paymentIntent);
        if (lifetimePurchaseId) {
            const favorableLifetime = typeof isDisputeFavorableClosure === 'function'
                ? isDisputeFavorableClosure(dispute?.status)
                : ['won', 'warning_closed', 'prevented'].includes(String(dispute?.status || ''));
            const eventName = acts === 'charge.dispute.closed'
                ? (favorableLifetime && dispute?.status !== 'won'
                    ? 'dispute_closed_won'
                    : `dispute_closed_${dispute?.status === 'won' ? 'won' : 'lost'}`)
                : eventType === 'charge.dispute.created'
                    ? 'dispute_created'
                    : 'dispute_funds_withdrawn';
            const rawAmount = Number(dispute?.amount);
            const disputeAmount = Number.isSafeInteger(rawAmount) && rawAmount >= 0
                ? rawAmount
                : null;
            await applyLifetimeReversal(lifetimePurchaseId, {
                chargeAmount: await lifetimePurchaseChargeAmount(lifetimePurchaseId),
                event: eventName,
                disputeId,
                disputeAmount,
            });
            await settleStripeDisputeAlerts(dispute, eventType, {
                correlation: 'vip_lifetime',
                purchaseId: lifetimePurchaseId,
                evidenceDueBy: evidenceDueByTop,
            });
            return;
        }
        const reversal = await recordVipPromoReversal(getSupabase(), stripe, dispute.charge, eventType, disputeId);
        if (reversal) {
            if (typeof reconcileWonVipPromoDispute === 'function') {
                await reconcileWonVipPromoDispute(getSupabase(), reversal, eventType);
            }
            await settleStripeDisputeAlerts(
                reversal.reviewStatus ? { ...dispute, status: reversal.reviewStatus } : dispute,
                eventType,
                {
                    correlation: 'vip_subscription',
                    evidenceDueBy: reversal.reviewStatus ? null : evidenceDueByTop,
                    holdOpen: reversal.reviewStatus
                        ? await isVipReversalHoldOpen(getSupabase(), reversal.invoiceId)
                        : false,
                }
            );
            return;
        }
        if (reinstated) {
            await settleStripeDisputeAlerts(dispute, eventType, { correlation: 'funds_reinstated' });
            return;
        }
        // Disputes are raised against merchandise, VIP and subscription charges
        // as well. Alert Production Alerts so no chargeback goes unseen, while
        // returning cleanly so Stripe does not retry forever.
        console.warn(`[stripe-webhook] ${eventType} ${disputeId} did not correlate to a diamond purchase; alerting Production Alerts`);
        await settleStripeDisputeAlerts(dispute, eventType, {
            correlation: 'uncorrelated_non_diamond',
            evidenceDueBy: evidenceDueByTop,
        });
        return;
    }

    // `closed` carries its outcome in `status`. The RPC takes it as part of the
    // event name so won and lost are separate rows under the idempotency key.
    // Anything that is not explicitly 'won' is treated as lost, which leaves the
    // reversal standing: the safe direction.
    const favorableDiamond = typeof isDisputeFavorableClosure === 'function'
        ? isDisputeFavorableClosure(dispute?.status)
        : ['won', 'warning_closed', 'prevented'].includes(String(dispute?.status || ''));
    const eventName = acts === 'charge.dispute.closed'
        ? (favorableDiamond && dispute?.status !== 'won'
            ? 'charge.dispute.closed:won'
            : `charge.dispute.closed:${dispute?.status === 'won' ? 'won' : 'lost'}`)
        : acts;

    const rawAmount = Number(dispute?.amount);
    const amountCents = Number.isSafeInteger(rawAmount) && rawAmount >= 0 ? rawAmount : null;

    // Review R2-09 (2026-09-07): Stripe sends the evidence deadline as evidence_details.due_by
    // (unix seconds). It is the one field that decides whether the dispute is lost by silence,
    // so it travels with the event instead of being recorded as unknown.
    const evidenceDueBy = evidenceDueByTop;

    const { data: result, error: disputeError } = await getSupabase()
        .rpc('fn_diamond_purchase_dispute', {
            p_purchase_id: purchaseId,
            p_dispute_id: disputeId,
            p_event: eventName,
            p_amount_cents: amountCents,
            p_evidence_due_by: evidenceDueBy,
        });
    if (disputeError) throw disputeError;
    if (!result?.success) {
        throw new Error(`Diamond dispute handling failed: ${result?.error || 'unknown_error'}`);
    }
    await settleStripeDisputeAlerts(dispute, eventType, {
        correlation: 'diamond_purchase',
        purchaseId,
        evidenceDueBy,
    });
}

// One door. The function's old name was dropped, so a second try under it could only replace the
// real refusal with "no such function". A refusal is thrown and Stripe sends the event again.
async function applyDiamondRefund(purchaseId, chargeAmount, cumulativeRefund) {
    const args = {
        p_purchase_id: purchaseId,
        p_charge_amount_cents: chargeAmount,
        p_refunded_amount_cents: cumulativeRefund,
    };
    const { data: result, error: refundError } = await getSupabase().rpc('fn_diamond_purchase_refund', args);
    if (refundError) throw refundError;
    if (!result?.success) {
        throw new Error(`Diamond refund failed: ${result?.error || 'unknown_error'}`);
    }
    return result;
}

async function handleRefund(charge, eventId = null) {
    if (await reverseVipGift(getSupabase(), stripe, charge, 'charge.refunded', { eventId })) return;
    const { payment_intent, amount_refunded } = charge;
    const chargeAmount = Number(charge.amount);
    const cumulativeRefund = Number(amount_refunded);
    if (!Number.isSafeInteger(chargeAmount) || chargeAmount <= 0
        || !Number.isSafeInteger(cumulativeRefund) || cumulativeRefund < 0) {
        throw new Error('Stripe refund carried invalid cumulative amounts');
    }

    const { data: purchase, error: purchaseReadError } = await getSupabase()
        .from('diamond_purchases')
        .select('id')
        .eq('stripe_payment_intent_id', payment_intent)
        .maybeSingle();
    if (purchaseReadError) throw purchaseReadError;

    if (purchase) {
        await applyDiamondRefund(purchase.id, chargeAmount, cumulativeRefund);
        if (cumulativeRefund >= chargeAmount && typeof resolvePaidStripeCheckoutAlerts === 'function') {
            await resolvePaidStripeCheckoutAlerts({
                checkoutKeys: [paidCheckoutAlertKey('diamonds', purchase.id)],
                eventId,
                resolution: 'refunded',
            });
        }
        return;
    }

    const lifetimePurchaseId = await correlateLifetimePurchase(payment_intent);
    if (lifetimePurchaseId) {
        await applyLifetimeReversal(lifetimePurchaseId, {
            chargeAmount,
            cumulativeRefund,
            event: 'refund',
        });
        if (cumulativeRefund >= chargeAmount && typeof resolvePaidStripeCheckoutAlerts === 'function') {
            await resolvePaidStripeCheckoutAlerts({
                checkoutKeys: [paidCheckoutAlertKey('vip_lifetime', lifetimePurchaseId)],
                eventId,
                resolution: 'refunded',
            });
        }
        return;
    }

    // ═══════════════════════════════════════════════════════════════════════
    if (cumulativeRefund > 0 && await recordVipPromoReversal(getSupabase(), stripe, charge, 'charge.refunded')) return;

    // MERCHANDISE refunds. handleRefund only ever looked at diamond_purchases,
    // so a refunded merch order kept its 'processing' status forever and would
    // still have been picked, packed and shipped — the customer got their money
    // back AND the goods. The stock taken at payment was never returned either.
    // ═══════════════════════════════════════════════════════════════════════
    let { data: order, error: orderReadError } = await getSupabase()
        .from('merchandise_orders')
        .select('id, items, status, metadata, refunded_amount_cents')
        .eq('stripe_payment_intent_id', payment_intent)
        .maybeSingle();
    if (orderReadError) throw orderReadError;

    if (!order) {
        const sessions = await stripe.checkout.sessions.list({ payment_intent, limit: 10 });
        // Prefer the typed match (review R2-08): a diamond session with a purchase_id, else a
        // merchandise session with an order_id. The first session that carries any id is not
        // necessarily the one this refund belongs to.
        const checkoutSession = sessions.data.find((entry) => (
            entry.metadata?.type === 'diamonds' && entry.metadata?.purchase_id
        )) || sessions.data.find((entry) => (
            entry.metadata?.type === 'vip_lifetime' && entry.metadata?.purchase_id
        )) || sessions.data.find((entry) => (
            entry.metadata?.type === 'merchandise' && entry.metadata?.order_id
        ));
        if (checkoutSession?.metadata?.type === 'diamonds' && checkoutSession.metadata.purchase_id) {
            const { data: pendingPurchase, error: pendingReadError } = await getSupabase()
                .from('diamond_purchases')
                .select('id')
                .eq('id', checkoutSession.metadata.purchase_id)
                .maybeSingle();
            if (pendingReadError || !pendingPurchase) {
                throw pendingReadError || new Error('Refunded Diamond checkout could not be correlated');
            }
            await applyDiamondRefund(pendingPurchase.id, chargeAmount, cumulativeRefund);
            if (cumulativeRefund >= chargeAmount && typeof resolvePaidStripeCheckoutAlerts === 'function') {
                await resolvePaidStripeCheckoutAlerts({
                    checkoutKeys: [
                        paidCheckoutAlertKey('diamonds', pendingPurchase.id),
                        ...(checkoutSession.id ? [`session:${checkoutSession.id}`] : []),
                    ],
                    eventId,
                    resolution: 'refunded',
                });
            }
            return;
        }
        if (checkoutSession?.metadata?.type === 'vip_lifetime'
            && checkoutSession.metadata.purchase_id) {
            const { data: pendingLifetime, error: lifetimeReadError } = await getSupabase()
                .from('vip_lifetime_purchases')
                .select('id')
                .eq('id', checkoutSession.metadata.purchase_id)
                .maybeSingle();
            if (lifetimeReadError || !pendingLifetime) {
                throw lifetimeReadError || new Error(
                    'Refunded Lifetime VIP checkout could not be correlated'
                );
            }
            await applyLifetimeReversal(pendingLifetime.id, {
                chargeAmount,
                cumulativeRefund,
                event: 'refund',
            });
            if (cumulativeRefund >= chargeAmount && typeof resolvePaidStripeCheckoutAlerts === 'function') {
                await resolvePaidStripeCheckoutAlerts({
                    checkoutKeys: [
                        paidCheckoutAlertKey('vip_lifetime', pendingLifetime.id),
                        ...(checkoutSession.id ? [`session:${checkoutSession.id}`] : []),
                    ],
                    eventId,
                    resolution: 'refunded',
                });
            }
            return;
        }
        if (checkoutSession?.metadata?.type === 'merchandise' && checkoutSession.metadata.order_id) {
            const recovered = await getSupabase()
                .from('merchandise_orders')
                .select('id, items, status, metadata, refunded_amount_cents')
                .eq('id', checkoutSession.metadata.order_id)
                .maybeSingle();
            if (recovered.error || !recovered.data) {
                throw recovered.error || new Error('Refunded merchandise checkout could not be correlated');
            }
            order = recovered.data;
        } else {
            // A refused signup has no purchase or VIP ledger row by design.
            // Re-read the exact compensation. An early refund event can arrive
            // before cancellation, in which case Stripe must retry.
            if (charge.id && chargeAmount === VIP_INTRO_OFFER.firstPeriodCents
                && cumulativeRefund === chargeAmount && charge.currency === 'usd') {
                const refunds = await stripe.refunds.list({ charge: charge.id, limit: 100 });
                const compensation = refunds.data.find((refund) => refund.status === 'succeeded'
                    && [VIP_DISCOUNTED_ADMISSION_DENIALS.cardReused, 'vip_acquisition_overlap']
                        .includes(refund.metadata?.smarter_poker_reason));
                if (compensation) {
                    const verified = await compensatedIntro(stripe, compensation.metadata.stripe_subscription_id, charge.id);
                    if (verified) {
                        if (verified.reason === 'card_reused') await releaseRefundedIntro(getSupabase(), verified.session);
                        if (typeof resolvePaidVipWebhookAlerts === 'function') {
                            await resolvePaidVipWebhookAlerts({
                                invoiceId: compensation.metadata?.stripe_invoice_id || stripeObjectId(charge.invoice),
                                eventId,
                                resolution: 'compensated',
                            });
                        }
                        return;
                    }
                }
            }
            if (charge.id && cumulativeRefund === chargeAmount && charge.currency === 'usd'
                && typeof isVipInvoiceAlreadyCompensated === 'function') {
                const refunds = await stripe.refunds.list({ charge: charge.id, limit: 100 });
                const compensation = refunds?.has_more === false
                    ? refunds.data?.find((refund) =>
                        refund?.status === 'succeeded'
                        && Number(refund.amount) === chargeAmount
                        && typeof refund.metadata?.stripe_invoice_id === 'string'
                        && ['vip_acquisition_overlap', 'vip_reactivation_overlap', ...Object.values(VIP_DISCOUNTED_ADMISSION_DENIALS)]
                            .includes(refund.metadata?.smarter_poker_reason))
                    : null;
                if (compensation && await isVipInvoiceAlreadyCompensated(stripe, compensation.metadata.stripe_invoice_id)) {
                    if (typeof resolvePaidVipWebhookAlerts === 'function') {
                        await resolvePaidVipWebhookAlerts({
                            invoiceId: compensation.metadata.stripe_invoice_id,
                            eventId,
                            resolution: 'compensated',
                        });
                    }
                    return;
                }
            }
            throw new Error('Stripe refund could not be correlated to a commerce record');
        }
    }
    const previousRefund = Number(order.refunded_amount_cents) || 0;
    const effectiveRefund = Math.max(previousRefund, Math.min(chargeAmount, cumulativeRefund));
    const fullyRefunded = effectiveRefund >= chargeAmount;
    const existingMetadata = order.metadata && typeof order.metadata === 'object' ? order.metadata : {};
    const isPrintfulOrder = existingMetadata.fulfillment_provider === 'printful'
        || (Array.isArray(order.items) && order.items.length > 0
            && order.items.every((item) => item?.fulfillmentProvider === 'printful'));

    let cancellation = null;
    let cancellationError = null;
    if (fullyRefunded && isPrintfulOrder && !existingMetadata.refund_provider_canceled) {
        try {
            cancellation = await cancelPrintfulOrder({
                orderId: order.id,
                providerOrderId: existingMetadata.printful_order_id,
            });
        } catch (error) {
            cancellationError = error;
            try { reportApiError(error, null); } catch (_) { /* best effort */ }
        }
    }

    const now = new Date().toISOString();
    const metadataPatch = {
            ...existingMetadata,
            refund_status: fullyRefunded ? 'full' : 'partial',
            refunded_amount_cents: effectiveRefund,
            ...(cancellation ? {
                refund_provider_canceled: true,
                refund_provider_canceled_at: now,
                refund_provider_result: cancellation,
                needs_review: false,
            } : {}),
            ...(cancellationError ? {
                refund_provider_canceled: false,
                needs_review: true,
                reason: 'printful_cancellation_failed_after_refund',
                flagged_at: now,
            } : {}),
    };
    const { data: refundResult, error: orderErr } = await getSupabase()
        .rpc('reconcile_card_merch_refund_atomic', {
            p_order_id: order.id,
            p_charge_amount_cents: chargeAmount,
            p_refunded_amount_cents: cumulativeRefund,
            p_metadata_patch: metadataPatch,
        });
    if (orderErr || !refundResult?.success) {
        throw orderErr || new Error(
            `Merchandise refund reconciliation failed: ${refundResult?.error || 'unknown_error'}`
        );
    }

    if (fullyRefunded && typeof resolvePaidStripeCheckoutAlerts === 'function') {
        await resolvePaidStripeCheckoutAlerts({
            checkoutKeys: [paidCheckoutAlertKey('merchandise', order.id)],
            eventId,
            resolution: 'refunded',
        });
    }

    // Retry transient provider failures after recording the refunded state and
    // review flag. Permanent 4xx responses need human recovery, not webhook churn.
    if (cancellationError && (!cancellationError.status || cancellationError.status >= 500)) {
        throw cancellationError;
    }
}

const COMMANDER_SOCIAL_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMMANDER_RESERVED_SOCIAL_SLUGS = new Set([
    'create', 'index', 'manage', 'admin', 'settings', 'api',
    'new', 'edit', 'delete', 'search', 'explore', 'discover',
    'help', 'support', 'about', 'terms', 'privacy', 'login',
    'signup', 'register', 'logout', 'profile', 'null', 'undefined',
    'club-jaqk', 'clubjaqk',
]);

function formatCommanderSocialSlug(raw) {
    if (typeof raw !== 'string') return '';
    return raw
        .toLowerCase()
        .trim()
        .replace(/[\s_]+/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .replace(/-{2,}/g, '-')
        .replace(/^-|-$/g, '')
        .substring(0, 60);
}

function isUsableCommanderSocialSlug(slug) {
    if (!slug || slug.length < 3 || slug.length > 60) return false;
    if (COMMANDER_RESERVED_SOCIAL_SLUGS.has(slug)) return false;
    if (COMMANDER_SOCIAL_UUID_RE.test(slug)) return false;
    return /^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(slug) || /^[a-z0-9]{3,}$/.test(slug);
}

function canonicalSocialPageUrlFor(page) {
    const slug = typeof page?.slug === 'string' ? page.slug.trim() : '';
    if (!slug) return null;
    return String(page?.page_type || '').trim().toLowerCase() === 'home_game'
        ? `/hub/home-games/${encodeURIComponent(slug)}`
        : `/hub/social-pages/${encodeURIComponent(slug)}`;
}

async function ensureCommanderVenueSocialPage(sb, venueRow, subscription) {
    if (!sb || !venueRow?.id) return;
    const venueIdStr = String(venueRow.id);
    const selectCols = 'id, slug, page_type';
    let linkedPage = null;

    const rawHubPageId = typeof venueRow.social_hub_page_id === 'string'
        ? venueRow.social_hub_page_id.trim()
        : '';
    if (rawHubPageId && COMMANDER_SOCIAL_UUID_RE.test(rawHubPageId)) {
        const { data } = await sb
            .from('social_pages')
            .select(selectCols)
            .eq('id', rawHubPageId)
            .limit(1)
            .maybeSingle();
        if (data?.id) linkedPage = data;
    }

    if (!linkedPage) {
        const { data } = await sb
            .from('social_pages')
            .select(selectCols)
            .eq('linked_venue_id', venueIdStr)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();
        if (data?.id) linkedPage = data;
    }

    if (!linkedPage) {
        const { data } = await sb
            .from('social_pages')
            .select(selectCols)
            .in('linked_entity_type', ['venue', 'poker_venue'])
            .eq('linked_entity_id', venueIdStr)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();
        if (data?.id) linkedPage = data;
    }

    if (!linkedPage && typeof venueRow.home_group_id === 'string' && COMMANDER_SOCIAL_UUID_RE.test(venueRow.home_group_id.trim())) {
        const { data } = await sb
            .from('social_pages')
            .select(selectCols)
            .eq('linked_entity_type', 'home_group')
            .eq('linked_entity_id', venueRow.home_group_id.trim())
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();
        if (data?.id) linkedPage = data;
    }

    if (!linkedPage) {
        const { data } = await sb
            .from('social_pages')
            .select(selectCols)
            .eq('metadata->>linked_venue_id', venueIdStr)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();
        if (data?.id) linkedPage = data;
    }

    if (linkedPage?.id) {
        const canonicalUrl = canonicalSocialPageUrlFor(linkedPage);
        const venuePatch = {};
        if (venueRow.social_hub_page_id !== linkedPage.id) {
            venuePatch.social_hub_page_id = linkedPage.id;
        }
        if (canonicalUrl && venueRow.social_hub_page_url !== canonicalUrl) {
            venuePatch.social_hub_page_url = canonicalUrl;
        }
        if (Object.keys(venuePatch).length > 0) {
            const { error: linkBackErr } = await sb
                .from('poker_venues')
                .update(venuePatch)
                .eq('id', venueRow.id);
            if (linkBackErr) {
                console.warn('[stripe-webhook] Commander venue social link backfill warning:', linkBackErr.message);
            }
        }
        return;
    }

    // No social page exists yet for this Commander-enabled venue: best-effort provision one.
    let ownerId = null;
    for (const candidate of [
        subscription?.metadata?.owner_id,
        subscription?.metadata?.user_id,
        venueRow.claimed_by,
        venueRow.primary_contact_id,
    ]) {
        if (typeof candidate === 'string' && COMMANDER_SOCIAL_UUID_RE.test(candidate.trim())) {
            ownerId = candidate.trim();
            break;
        }
    }
    if (!ownerId && subscription?.id) {
        const { data: subRow } = await sb
            .from('commander_subscriptions')
            .select('owner_id')
            .eq('stripe_subscription_id', subscription.id)
            .limit(1)
            .maybeSingle();
        if (typeof subRow?.owner_id === 'string' && COMMANDER_SOCIAL_UUID_RE.test(subRow.owner_id.trim())) {
            ownerId = subRow.owner_id.trim();
        }
    }

    const baseFromName = formatCommanderSocialSlug(venueRow.name || '');
    const initialCandidate = isUsableCommanderSocialSlug(baseFromName)
        ? baseFromName
        : formatCommanderSocialSlug(`club-${venueIdStr}`);
    let finalSlug = isUsableCommanderSocialSlug(initialCandidate)
        ? initialCandidate
        : `club-${venueIdStr}-${Date.now().toString(36)}`;

    const { data: existingSlugRow } = await sb
        .from('social_pages')
        .select('id')
        .eq('slug', finalSlug)
        .limit(1)
        .maybeSingle();
    if (existingSlugRow?.id) {
        const withVenueId = formatCommanderSocialSlug(`${finalSlug.slice(0, 48)}-${venueIdStr}`);
        const { data: secondSlugRow } = await sb
            .from('social_pages')
            .select('id')
            .eq('slug', withVenueId)
            .limit(1)
            .maybeSingle();
        finalSlug = (!secondSlugRow?.id && isUsableCommanderSocialSlug(withVenueId))
            ? withVenueId
            : formatCommanderSocialSlug(`${finalSlug.slice(0, 42)}-${venueIdStr}-${Date.now().toString(36)}`);
    }

    const { data: createdPage, error: createErr } = await sb
        .from('social_pages')
        .insert({
            owner_id: ownerId,
            page_type: 'venue',
            name: venueRow.name || `Poker Club ${venueIdStr}`,
            slug: finalSlug,
            description: venueRow.about || '',
            avatar_url: venueRow.profile_photo_url || venueRow.logo_url || null,
            cover_url: venueRow.cover_photo_url || null,
            category: 'poker room',
            website: venueRow.website || null,
            contact_email: venueRow.email || null,
            phone: venueRow.phone || null,
            location_city: venueRow.city || null,
            location_state: venueRow.state || null,
            linked_venue_id: venueIdStr,
            linked_entity_type: 'venue',
            linked_entity_id: venueIdStr,
            is_public: true,
            allow_member_posts: true,
            require_post_approval: false,
            metadata: {
                linked_venue_id: venueIdStr,
                auto_provisioned: true,
                auto_provisioned_source: 'stripe_commander_webhook',
            },
        })
        .select(selectCols)
        .maybeSingle();

    if (createErr || !createdPage?.id) {
        console.warn('[stripe-webhook] Commander social page auto-provision warning:', createErr?.message || 'insert returned empty');
        return;
    }

    const canonicalUrl = canonicalSocialPageUrlFor(createdPage);
    const { error: linkVenueErr } = await sb
        .from('poker_venues')
        .update({
            social_hub_page_id: createdPage.id,
            ...(canonicalUrl ? { social_hub_page_url: canonicalUrl } : {}),
        })
        .eq('id', venueRow.id);
    if (linkVenueErr) {
        console.warn('[stripe-webhook] Commander venue social link update warning:', linkVenueErr.message);
    }

    if (ownerId) {
        const { error: ownerFollowErr } = await sb
            .from('social_page_followers')
            .upsert(
                {
                    page_id: createdPage.id,
                    user_id: ownerId,
                    role: 'owner',
                    status: 'approved',
                },
                { onConflict: 'page_id,user_id', ignoreDuplicates: true }
            );
        if (ownerFollowErr && ownerFollowErr.code !== '23505') {
            console.warn('[stripe-webhook] Commander social page owner follow warning:', ownerFollowErr.message);
        }
    }
}

async function handleCommanderSubscriptionUpdate(subscription) {
    const { id, status, metadata, current_period_end } = subscription;
    const venueId = metadata?.venue_id;

    if (!venueId) return;

    // 2026-08-15 CHECK 13 fix: this UPDATE wrote current_period_start,
    // current_period_end and cancel_at_period_end — none of which exist on
    // commander_subscriptions — so the WHOLE update 42703'd and was swallowed
    // by the warn below. Net effect: no Stripe subscription change (renewal,
    // cancellation, tier change, past_due) EVER propagated to
    // commander_subscriptions; venues kept whatever status/tier they started
    // with. The real schema stores the period end as next_billing_date.
    // current_period_start had no reader anywhere and is not persisted;
    // cancel_at_period_end likewise has no DB reader (the settings UI reads it
    // from the live Stripe object) — if a future UI needs it from the DB,
    // that is an additive migration then, not a phantom write now.
    const periodEnd = Number(current_period_end);
    const updatePayload = {
        status: status,
        tier: metadata.tier || 'home_game',
        updated_at: new Date().toISOString()
    };
    if (Number.isFinite(periodEnd) && periodEnd > 0) {
        updatePayload.next_billing_date = new Date(periodEnd * 1000).toISOString();
    }

    const { error: err_commander_subscriptions_0z48c } = await getSupabase()

      .from('commander_subscriptions')

      .update(updatePayload)
        .eq('stripe_subscription_id', id);

    // silent-write-ok: bookkeeping record, not the entitlement. The gate
    // that actually grants or revokes access is handled separately above;
    // a miss here leaves the subscription ledger stale, which is worth
    // seeing but must not 500 a webhook and trigger three days of retries.
    if (err_commander_subscriptions_0z48c) console.error('[stripe-webhook] commander_subscriptions update write failed:', err_commander_subscriptions_0z48c.message);

    if (status === 'active' || status === 'trialing') {
        // This is the paid feature gate itself. A zero-row match means the
        // venue is being billed and Commander was never switched on.
        const { data: enabledVenue, error: err_poker_venues_egixx } = await getSupabase()
          .from('poker_venues')
          .update({
                commander_enabled: true,
                commander_tier: metadata.tier || 'home_game'
            })
            .eq('id', venueId)
            .select('id, name, city, state, phone, website, email, logo_url, profile_photo_url, cover_photo_url, about, social_hub_page_id, social_hub_page_url, claimed_by, primary_contact_id, home_group_id');
        if (err_poker_venues_egixx) {
            console.error('[stripe-webhook] Commander enable FAILED for venue', venueId, '- venue is billed but the feature is off:', err_poker_venues_egixx.message);
            throw err_poker_venues_egixx;
        }
        if (!enabledVenue || enabledVenue.length === 0) {
            const msg = `[stripe-webhook] Commander enable MATCHED ZERO ROWS for venue ${venueId} - the venue is being billed and the feature was never switched on. Throwing so Stripe retries.`;
            console.error(msg);
            throw new Error(msg);
        }

        // Best-effort ensure the Commander-enabled venue has a linked social_pages row
        // (and poker_venues.social_hub_page_id / social_hub_page_url) so member invites
        // and club discovery never orphan onto missing pages. Never throws or breaks ack.
        try {
            await ensureCommanderVenueSocialPage(getSupabase(), enabledVenue[0], subscription);
        } catch (socialErr) {
            console.warn('[stripe-webhook] Commander social page provisioning failed (non-blocking):', socialErr?.message || socialErr);
        }
    }
}

async function handleCommanderSubscriptionCanceled(subscription) {
    const { id, canceled_at, metadata } = subscription;
    const venueId = metadata?.venue_id;

    const { error: err_commander_subscriptions_d4cvb } = await getSupabase()

      .from('commander_subscriptions')

      .update({
            status: 'canceled',
            canceled_at: canceled_at ? new Date(canceled_at * 1000).toISOString() : new Date().toISOString(),
            updated_at: new Date().toISOString()
        })
        .eq('stripe_subscription_id', id);

    // silent-write-ok: bookkeeping record, not the entitlement. The gate
    // that actually grants or revokes access is handled separately above;
    // a miss here leaves the subscription ledger stale, which is worth
    // seeing but must not 500 a webhook and trigger three days of retries.
    if (err_commander_subscriptions_d4cvb) console.error('[stripe-webhook] commander_subscriptions cancellation write failed:', err_commander_subscriptions_d4cvb.message);

    if (venueId) {
        // Mirror of the enable above. A miss here leaves a cancelled venue
        // holding a paid feature indefinitely, which no log would have shown.
        const { data: disabledVenue, error: err_poker_venues_27pnr } = await getSupabase()
          .from('poker_venues')
          .update({ commander_enabled: false })
            .eq('id', venueId)
            .select('id');
        if (err_poker_venues_27pnr) {
            console.error('[stripe-webhook] Commander disable FAILED for venue', venueId, '- cancelled venue may retain the paid feature:', err_poker_venues_27pnr.message);
            throw err_poker_venues_27pnr;
        }
        if (!disabledVenue || disabledVenue.length === 0) {
            console.error('[stripe-webhook] Commander disable MATCHED ZERO ROWS for venue', venueId, '- a cancelled venue may still hold the paid feature.');
        }
    }
}

// True when the payment is reported, already settled, or not a paid checkout.
async function alertPaidNonVipCheckoutFailure(event, stage) {
    if (typeof extractPaidNonVipStripeCheckout !== 'function') return true;
    const descriptor = extractPaidNonVipStripeCheckout(event);
    if (!descriptor?.primaryKey) return true;
    if (typeof isPaidStripeCheckoutAlreadySettled === 'function'
        && await isPaidStripeCheckoutAlreadySettled(getSupabase(), descriptor)) {
        if (typeof resolvePaidStripeCheckoutAlerts === 'function') {
            await resolvePaidStripeCheckoutAlerts({
                checkoutKeys: descriptor.keys,
                eventId: event?.id,
            });
        }
        return true;
    }
    const source = 'worldhub.stripe-webhook';
    const alertname = typeof PAID_CHECKOUT_UNCONFIRMED_ALERT === 'string'
        ? PAID_CHECKOUT_UNCONFIRMED_ALERT
        : 'StripePaidCheckoutUnconfirmed';
    try {
        await recordOperationalAlerts([{
            source,
            alertname,
            severity: 'critical',
            status: 'firing',
            event_key: alertEventKey({ source, alertname, checkout: descriptor.primaryKey }),
            payload: {
                summary: `Paid Stripe ${descriptor.product} checkout (${descriptor.primaryKey}) failed during ${stage}. Verify settlement before manual recovery.`,
                event_id: event?.id || null,
                checkout_key: descriptor.primaryKey,
                product: descriptor.product,
                session_id: descriptor.sessionId || null,
                invoice_id: descriptor.invoiceId || null,
                subscription_id: descriptor.subscriptionId || null,
                amount_cents: descriptor.amountCents,
                stage,
            },
        }]);
        return true;
    } catch {
        console.error('[stripe-webhook] paid checkout alert unavailable', event?.id);
        return false;
    }
}

export async function confirmVerifiedVipCheckoutSession({
    sessionId,
    userId,
    prefetchedSession = null,
} = {}) {
    if (!sessionId || !userId || !UUID_PATTERN.test(userId)) {
        return { found: false };
    }
    const stripeRuntime = inspectStripeRuntime(process.env, { requirePublishable: false });
    if (!stripe || !stripeRuntime.ready) {
        throw new Error('Stripe runtime is not ready');
    }
    const session = prefetchedSession?.id === sessionId
        ? prefetchedSession
        : await stripe.checkout.sessions.retrieve(sessionId);
    if (!session || session.id !== sessionId || session.mode !== 'subscription'
        || session.metadata?.user_id !== userId || !stripeEventModeAllowed(session)) {
        return { found: false };
    }

    const subscriptionId = stripeObjectId(session.subscription);
    const invoiceId = stripeObjectId(session.invoice);
    if (session.status !== 'complete' || session.payment_status !== 'paid' || !subscriptionId) {
        return {
            found: true,
            confirmed: false,
            vipActive: false,
            status: 'pending',
            paymentStatus: session.payment_status || 'unpaid',
            subscriptionId: subscriptionId || null,
            invoiceId: invoiceId || null,
        };
    }

    // Fast-path: if the webhook burst already projected this exact subscription
    // and settled its paid invoice, return the durable DB state immediately.
    const [existingSubRes, existingClaimRes] = await Promise.all([
        getSupabase()
            .from('vip_subscriptions')
            .select('user_id, stripe_subscription_id, tier, status, current_period_end')
            .eq('user_id', userId)
            .eq('stripe_subscription_id', subscriptionId)
            .maybeSingle(),
        getSupabase()
            .from('vip_subscription_checkout_claims')
            .select('state')
            .eq('user_id', userId)
            .maybeSingle(),
    ]);
    if (existingSubRes.error) throw existingSubRes.error;
    if (existingClaimRes.error) throw existingClaimRes.error;

    if (existingSubRes.data?.status === 'active'
        && existingClaimRes.data?.state !== 'admitting'
        && (!invoiceId || await isVipInvoiceAlreadySettled(getSupabase(), invoiceId))) {
        if (invoiceId && typeof resolvePaidVipWebhookAlerts === 'function') {
            await resolvePaidVipWebhookAlerts({ invoiceId });
        }
        const awardRes = invoiceId
            ? await getSupabase()
                .from('vip_signup_promo_awards')
                .select('diamonds_status, chips_status')
                .eq('user_id', userId)
                .eq('stripe_invoice_id', invoiceId)
                .maybeSingle()
            : { data: null, error: null };
        if (awardRes.error) throw awardRes.error;
        return {
            found: true,
            confirmed: true,
            coalesced: true,
            vipActive: true,
            tier: existingSubRes.data.tier || null,
            subscriptionId,
            invoiceId: invoiceId || null,
            diamondsStatus: awardRes.data?.diamonds_status || null,
            chipsStatus: awardRes.data?.chips_status || null,
        };
    }

    const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
        expand: ['items.data.price'],
    });
    const subOutcome = await handleStripeSubscriptionEvent(subscription, {
        checkoutSession: session,
        authoritative: true,
    });
    const initial = subOutcome?.verifiedInvoice;
    if (initial?.billing_reason === 'subscription_create'
        && session.status === 'complete' && session.payment_status === 'paid'
        && invoiceId === initial.id
        && stripeObjectId(session.customer) === stripeObjectId(initial.customer)
        && session.currency === initial.currency && session.amount_total === initial.amount_paid
        && vipPaymentModeMatches(session, initial)) {
        await settleProjectedVipRewards(subOutcome, initial);
    }

    const awardRes = invoiceId
        ? await getSupabase()
            .from('vip_signup_promo_awards')
            .select('diamonds_status, chips_status')
            .eq('user_id', userId)
            .eq('stripe_invoice_id', invoiceId)
            .maybeSingle()
        : { data: null, error: null };
    if (awardRes.error) throw awardRes.error;

    return {
        found: true,
        confirmed: Boolean(subOutcome?.projected),
        coalesced: false,
        vipActive: subOutcome?.status === 'active',
        tier: subOutcome?.tier || null,
        subscriptionId,
        invoiceId: invoiceId || null,
        diamondsStatus: awardRes.data?.diamonds_status || null,
        chipsStatus: awardRes.data?.chips_status || null,
    };
}

/**
 * The hourly renewal watch (src/lib/store/vipRenewalWatch.mjs) replays an event
 * that never arrived through the handlers the event itself would have run.
 */
export const vipRenewalReplay = Object.freeze({
    async remindUpcoming(subscriptionId) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const preview = await stripe.invoices.createPreview({
            customer: stripeObjectId(subscription.customer), subscription: subscriptionId,
        });
        return handleInvoiceUpcoming({ ...preview, subscription: subscriptionId });
    },
    settlePaid: (invoice) => handleInvoicePaymentSucceeded(invoice),
    settleFailed: (invoice) => handleInvoicePaymentFailed(invoice),
});

// Disable default body parser - we need raw body for signature verification
export const config = {
    api: {
        bodyParser: false
    }
};
