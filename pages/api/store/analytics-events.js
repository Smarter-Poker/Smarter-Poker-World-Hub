import { createHash } from 'node:crypto';
import { applyRateLimit, verifiedAccountId } from '../../../src/lib/apiRateLimit';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { setPrivateCommerceResponse } from '../../../src/lib/store/privateCommerceResponse';
import { isProductionRuntime } from '../../../src/lib/isProductionRuntime.mjs';
import { normalizeFailureFunnelProperties } from '../../../src/lib/store/vipCheckoutError.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENT_RE = /^store_[a-z0-9_]{1,64}$/;
const EVENTS = new Set([
  'store_add_to_cart',
  'store_catalog_fallback',
  'store_catalog_page_loaded',
  'store_catalog_viewed',
  'store_checkout_canceled',
  'store_checkout_complete',
  'store_checkout_failed',
  'store_checkout_pending',
  'store_checkout_server_refused',
  'store_checkout_session_created',
  'store_checkout_started',
  'store_checkout_verification_failed',
  'store_club_purchase_complete',
  'store_club_purchase_failed',
  'store_club_purchase_started',
  'store_diamond_purchase_complete',
  'store_diamond_purchase_failed',
  'store_diamond_purchase_reviewed',
  'store_diamond_purchase_started',
  'store_section_opened',
  'store_viewed',
  // One a day for a signed-in player who was shown the $1 first month
  // (2026-12-23). See offerSeenReceipt below.
  'store_vip_offer_seen',
  // The Sign Up For VIP row in both menus and on the home/lobby (2026-12-17).
  'store_vip_signup_row_tapped',
  'store_vip_signup_row_viewed',
]);
const ROUTES = new Set(['diamonds', 'vip', 'merch', 'rewards', 'club-shop', 'fulfillment', 'unknown']);
const PROPERTY_KEYS = new Set([
  'type', 'product', 'source', 'items', 'visible', 'matched', 'method', 'status', 'reason',
  'from', 'to', 'stage', 'http_status',
  // Which surface and offer a VIP signup came from (2026-12-17).
  'entry', 'state', 'variant', 'native',
]);

let client = null;
function getClient() {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Marketplace analytics database is not configured');
  client = createClient(url, key);
  return client;
}

function cleanProperties(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const cleaned = {};
  for (const [key, property] of Object.entries(value)) {
    if (!PROPERTY_KEYS.has(key)) continue;
    if (!['string', 'number', 'boolean'].includes(typeof property)) continue;
    cleaned[key] = typeof property === 'string' ? property.slice(0, 100) : property;
  }
  return cleaned;
}

const OFFER_SEEN = 'store_vip_offer_seen';

export function normalizeFunnelProperties(eventName, value) {
  return normalizeFailureFunnelProperties(eventName, cleanProperties(value));
}

/** The signed-in player, proven from their access token, or null. Never from the body. */
async function playerOf(req) {
  const known = verifiedAccountId(req);
  if (known) return known;
  const header = String(req.headers?.authorization || '');
  if (!header.startsWith('Bearer ')) return null;
  const { data, error } = await getClient().auth.getUser(header.slice(7).trim());
  return error ? null : data?.user?.id || null;
}

/**
 * The one funnel receipt that names a player: "was shown the $1 first month".
 * Its id is made from the player and the Chicago day, so event_id's own unique
 * index keeps one a day however many tabs, devices or retries send it. The
 * session is not kept: it would tie the player to their anonymous browsing.
 */
function offerSeenReceipt(player, now = new Date()) {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  const hex = createHash('sha256').update(`${OFFER_SEEN}:${player}:${day}`).digest('hex');
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  return { event_id: id, session_id: id, event_name: OFFER_SEEN, route: 'vip', properties: { player } };
}

function hasExplicitCrossSiteOrigin(req) {
  if (String(req.headers?.['sec-fetch-site'] || '').toLowerCase() === 'cross-site') return true;
  const origin = req.headers?.origin;
  const host = req.headers?.['x-forwarded-host'] || req.headers?.host;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host !== String(host).split(',')[0].trim();
  } catch (_) {
    return true;
  }
}

export default async function handler(req, res) {
  setPrivateCommerceResponse(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'POST only' });
  }
  if (!applyRateLimit(req, res, { max: 120, windowMs: 60_000, scope: 'store-events' })) return;
  if (hasExplicitCrossSiteOrigin(req)) {
    return res.status(403).json({ success: false, error: 'Cross-site event refused' });
  }
  if (Buffer.byteLength(JSON.stringify(req.body || {}), 'utf8') > 2048) {
    return res.status(413).json({ success: false, error: 'Event too large' });
  }

  const eventId = String(req.body?.eventId || '');
  const sessionId = String(req.body?.sessionId || '');
  const eventName = String(req.body?.eventName || '');
  const route = ROUTES.has(req.body?.route) ? req.body.route : 'unknown';
  if (
    !UUID_RE.test(eventId)
    || !UUID_RE.test(sessionId)
    || !EVENT_RE.test(eventName)
    || !EVENTS.has(eventName)
  ) {
    return res.status(400).json({ success: false, error: 'Invalid Marketplace event' });
  }

  // Only the production site keeps funnel events. CI builds and preview
  // deployments hold the same database key, so their browser tests were being
  // stored as shoppers. Everything above still runs; the answer is the same.
  if (!isProductionRuntime(process.env)) return res.status(202).json({ success: true });

  try {
    let receipt = {
      event_id: eventId,
      session_id: sessionId,
      event_name: eventName,
      route,
      properties: normalizeFunnelProperties(eventName, req.body?.properties),
    };
    if (eventName === OFFER_SEEN) {
      const player = await playerOf(req);
      if (!player) return res.status(401).json({ success: false, error: 'Sign In Required' });
      receipt = offerSeenReceipt(player);
    }
    const { error } = await getClient().from('marketplace_funnel_events').upsert(
      receipt,
      { onConflict: 'event_id', ignoreDuplicates: true }
    );
    if (error) throw error;
    return res.status(202).json({ success: true });
  } catch (error) {
    console.warn('[store-analytics-events]', error?.message || error);
    return res.status(503).json({ success: false, error: 'Event receipt unavailable' });
  }
}
