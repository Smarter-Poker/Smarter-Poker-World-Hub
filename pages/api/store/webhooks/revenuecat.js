/**
 * RevenueCat Webhook Handler (Club Arena native app: StoreKit + Play Billing)
 * POST /api/store/webhooks/revenuecat
 *
 * The logic lives in src/lib/store/revenuecatWebhook.js; the money lives in
 * public.fn_iap_settle_event (service role only). See both headers.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { openFiringAlertIds, recordOperationalAlerts } from '../../../../src/lib/operationalAlerts.mjs';

const {
  handleRevenueCatWebhook,
  shapeEvent,
  isBillableProductionIapEvent,
} = require('../../../../src/lib/store/revenuecatWebhook');

const REVENUECAT_ALERT_SOURCE = 'worldhub.revenuecat-webhook';
const REVENUECAT_ALERT_NAME = 'RevenueCatIapSettlementUnconfirmed';
const TRANSIENT_PG_CODES = new Set(['40P01', '40001', '55P03', '53300']);

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = requireServiceRoleKey('store/webhooks/revenuecat');
    if (!url) throw new Error('RevenueCat webhook database is not configured');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

function isTransientDbError(err) {
  const code = String(err?.code || '').trim();
  if (TRANSIENT_PG_CODES.has(code)) return true;
  const msg = String(err?.message || '').toLowerCase();
  return msg.includes('deadlock detected') || msg.includes('could not obtain lock');
}

function sleepMs(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

async function settle(event) {
  const delays = [100, 250];
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    const { data, error } = await getSupabase().rpc('fn_iap_settle_event', { p_event: event });
    if (!error) return data;
    if (attempt < delays.length && isTransientDbError(error)) {
      await sleepMs(delays[attempt]);
      continue;
    }
    throw error;
  }
  return null;
}

function iapAlertKey(event) {
  const tx = String(event?.transaction_id || event?.id || 'unknown').trim().replace(/[^A-Za-z0-9:_-]/g, '_').slice(0, 180);
  return `revenuecat_iap:${tx}`;
}

async function alertIapSettlementFailure(event, reason) {
  if (!event || !isBillableProductionIapEvent(event)) return;
  const key = iapAlertKey(event);
  await recordOperationalAlerts([
    {
      source: REVENUECAT_ALERT_SOURCE,
      event_key: key,
      alertname: REVENUECAT_ALERT_NAME,
      status: 'firing',
      severity: 'critical',
      payload: {
        iap_key: key,
        event_id: event.id || null,
        transaction_id: event.transaction_id || null,
        original_transaction_id: event.original_transaction_id || null,
        app_user_id: event.app_user_id || null,
        product_id: event.product_id || null,
        event_type: event.type || null,
        store: event.store || null,
        reason: String(reason || 'settlement_failed').slice(0, 240),
        summary: `RevenueCat paid IAP (${event.product_id || 'unknown_product'}, tx=${event.transaction_id || event.id}) unconfirmed: ${String(reason || 'settlement_failed').slice(0, 160)}`,
      },
    },
  ]);
}

async function resolveIapSettlementAlerts(event) {
  if (!event) return;
  const key = iapAlertKey(event);
  const lookups = [
    openFiringAlertIds({
      source: REVENUECAT_ALERT_SOURCE,
      alertname: REVENUECAT_ALERT_NAME,
      field: 'iap_key',
      value: key,
    }),
  ];
  if (event.id) {
    lookups.push(
      openFiringAlertIds({
        source: REVENUECAT_ALERT_SOURCE,
        alertname: REVENUECAT_ALERT_NAME,
        field: 'event_id',
        value: String(event.id),
      })
    );
  }
  const batches = await Promise.all(lookups);
  const openIds = [...new Set(batches.flat().filter((id) => Number.isSafeInteger(id) && id > 0))];
  if (!openIds.length) return;
  await recordOperationalAlerts([
    {
      source: REVENUECAT_ALERT_SOURCE,
      event_key: `${key}:resolved`,
      alertname: REVENUECAT_ALERT_NAME,
      status: 'resolved',
      severity: 'info',
      payload: {
        iap_key: key,
        resolves: key,
        resolves_event_ids: openIds,
        resolved_at: new Date().toISOString(),
        event_id: event.id || null,
        transaction_id: event.transaction_id || null,
        summary: `RevenueCat paid IAP (${key}) confirmed settled.`,
      },
    },
  ]);
}

export default async function handler(req, res) {
  try {
    const out = await handleRevenueCatWebhook({
      method: req.method,
      authorization: req.headers.authorization,
      timestamp: req.headers['x-webhook-timestamp'],
      body: req.body,
      configuredAuth: process.env.REVENUECAT_WEBHOOK_AUTH,
      settle,
      onSettlementAlert: alertIapSettlementFailure,
      onSettlementResolved: resolveIapSettlementAlerts,
    });
    if (out.retryAfter) {
      res.setHeader('Retry-After', String(out.retryAfter));
    }
    return res.status(out.status).json(out.body);
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try {
      const shaped = shapeEvent(req.body);
      if (shaped && isBillableProductionIapEvent(shaped)) {
        await alertIapSettlementFailure(shaped, err?.code || err?.message || 'rpc_exception');
      }
    } catch { /* alerting must never mask 500 retry */ }
    try { reportApiError(err, req); } catch (_e) { /* reporting must not mask the retry */ }
    console.error('[revenuecat-webhook] failed:', err?.message || err);
    // 500 so RevenueCat retries; the database is idempotent on the event id.
    return res.status(500).json({ received: false, error: 'internal_error' });
  }
}
