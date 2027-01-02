/**
 * Privacy-Safe First-Party Search & Discovery Telemetry Endpoint
 * POST /api/poker/search-telemetry
 *
 * Accepts anonymized search intent & zero-result counts so Poker Near Me
 * operators can spot missing nicknames, dead corridors, and popular filters.
 * Never logs PII, user IDs, emails, or IP addresses.
 */
import { createClient } from '@supabase/supabase-js';
import { applyRateLimit, LIMITS, durableCallerKey, durableRateLimitAllows } from '../../../src/lib/apiRateLimit';
import { normalizeSearchGap } from '../../../src/lib/poker-near-me/discoverySearch.mjs';
import { isProductionRuntime } from '../../../src/lib/isProductionRuntime.mjs';

let serviceSb = null;
function getServiceClient() {
  if (serviceSb) return serviceSb;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  serviceSb = createClient(url, key, { auth: { persistSession: false } });
  return serviceSb;
}

const ALLOWED_EVENTS = new Set([
  'venue_view',
  'page_view',
  // Sent by the room page since they were built and refused here until 2026-12-31.
  'player_demand_optin',
  'jaqk_demo_click',
  'self_serve_trial_click',
  'search_executed',
  'zero_results',
  'filter_applied',
  'hub_preset_selected',
  'compare_opened',
  'embed_copied',
  'embed_copy',
  'itinerary_shared',
  'directions_click',
  'call_waitlist',
  'call_click',
  'website_click',
  'calendar_subscribe',
  'claim_click',
  'bankroll_prefill',
  'embed_referral_visit',
  'qr_scan_visit',
  'tournament_prereg_click',
  'waitlist_join_click',
  'commander_register_click',
  'reminder_set',
  'going_set',
  'checkin_done',
  'tables_reported',
  'review_sent',
  'room_saved',
  'alert_saved',
  'found_it',
  'not_found',
  'missing',
  // Was our pick right (ArrivalAsk.jsx), and who was asked along (PlanToPlay.jsx).
  'pick_right',
  'pick_wrong',
  'plan_made',
  'plan_joined',
]);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  let rawBody = req.body;
  if (typeof rawBody === 'string') {
    try {
      rawBody = JSON.parse(rawBody);
    } catch {
      rawBody = {};
    }
  }
  const body = rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody) ? rawBody : {};
  const eventType = String(body.event_type || '').trim();
  if (!ALLOWED_EVENTS.has(eventType)) {
    return res.status(400).json({ success: false, error: 'Unsupported event_type' });
  }

  // Redact emails, phone numbers, and raw GPS coordinates BEFORE truncating so PII straddling char 64 cannot escape
  const rawInput = String(body.query_bucket || '').trim().slice(0, 256);
  const redactedBucket = rawInput
    .replace(/\S+@\S+\.\S+/g, '[redacted]')
    .replace(/(?:\+?1[-.\s]?)?(?:\(\d{3}\)|\b\d{3})[-.\s]?\d{3}[-.\s]?\d{4}\b/g, '[redacted]')
    .replace(/-?\d{1,2}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/g, '[redacted]');
  const safeBucket = redactedBucket.slice(0, 64);

  const hasValidResultCount = body.result_count !== null
    && body.result_count !== undefined
    && body.result_count !== ''
    && typeof body.result_count !== 'boolean'
    && Number.isFinite(Number(body.result_count));
  const resultCount = hasValidResultCount
    ? Math.max(0, Math.min(10000, Math.round(Number(body.result_count))))
    : null;
  const rawSurface = String(body.surface || 'lobby').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'lobby';
  const surface = rawSurface === 'global_search' ? 'global-search' : rawSurface;

  const gameFamily = typeof body.game_family === 'string'
    ? body.game_family.trim().replace(/[^a-zA-Z0-9_\s-]/g, '').slice(0, 20) || null
    : null;
  const rawStateCode = typeof body.state_code === 'string' ? body.state_code.trim().toUpperCase() : '';
  const stateCode = /^[A-Z]{2}$/.test(rawStateCode) ? rawStateCode : null;
  const parsedVenueId = body.venue_id !== null && body.venue_id !== undefined && /^\d{1,12}$/.test(String(body.venue_id).trim())
    ? Number(String(body.venue_id).trim())
    : null;
  const safeTarget = typeof body.target === 'string'
    ? body.target.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || null
    : null;

  // A room page was opened. One count per venue per day is kept and nothing about the
  // reader (pnm_venue_views). Robots and test sites are answered and not counted.
  if (eventType === 'venue_view') {
    const robot = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit/i.test(String(req.headers?.['user-agent'] || 'bot'));
    const sb = parsedVenueId && !robot && isProductionRuntime(process.env) ? getServiceClient() : null;
    const callerKey = sb ? durableCallerKey(req) : null;
    if (!callerKey || !await durableRateLimitAllows(sb, { key: `pnm-venue-view:${callerKey}`, max: 60, windowSeconds: 3600 })) return res.status(200).json({ views: null });
    const { data, error } = await sb.rpc('pnm_count_venue_view', { p_venue: parsedVenueId });
    return res.status(200).json({ views: !error && Number.isInteger(data) ? data : null });
  }

  // One number per day, page or button, and kind of device (pnm_usage_daily). These were
  // written to a log that is gone within days, so nobody could say what players use.
  const robotVisitor = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit/i.test(String(req.headers?.['user-agent'] || 'bot'));
  const usageDb = !robotVisitor && isProductionRuntime(process.env) ? getServiceClient() : null;
  const usageCaller = usageDb ? durableCallerKey(req) : null;
  if (usageCaller && await durableRateLimitAllows(usageDb, { key: `pnm-usage:${usageCaller}`, max: 240, windowSeconds: 3600 })) {
    const { error } = await usageDb.rpc('pnm_count_usage', {
      p_event: eventType, p_surface: surface, p_device: body.device === 'phone' ? 'phone' : 'computer', p_empty: resultCount === 0,
    });
    if (error) console.warn('[search-telemetry] pnm_count_usage non-fatal:', error.message);
  }

  // Structured first-party log (picked up by Vercel runtime logs without external telemetry SDKs)
  console.info(JSON.stringify({
    tag: 'pnm_discovery_telemetry',
    event_type: eventType,
    surface,
    query_bucket: safeBucket || null,
    result_count: resultCount,
    game_family: gameFamily,
    state_code: stateCode,
    venue_id: parsedVenueId,
    target: safeTarget,
    ts: new Date().toISOString(),
  }));

  // Persist zero-result search demand into public.pnm_search_gaps (best-effort, non-blocking)
  if (eventType === 'zero_results' && safeBucket && !safeBucket.includes('[redacted]')) {
    const gapRecord = normalizeSearchGap({
      surface,
      query: safeBucket,
      filters: gameFamily ? { game: gameFamily } : {},
      city: typeof body.city === 'string' ? body.city.slice(0, 64) : '',
      state: stateCode || '',
    });
    // Only the production site keeps search demand. CI builds and preview
    // deployments hold the same database key; without this their browser
    // tests add rows and use up the durable counter. The answer stays 204.
    const sb = gapRecord && isProductionRuntime(process.env) ? getServiceClient() : null;
    // Shares the durable per-address cap of /api/poker/search-gaps (same
    // key), since both write the same table. Over the cap, or with the
    // counter unreachable, the row is not written; the answer stays 204.
    const callerKey = sb && gapRecord ? durableCallerKey(req) : null;
    const counted = callerKey
      && await durableRateLimitAllows(sb, { key: `pnm-search-gap:${callerKey}`, max: 20, windowSeconds: 600 });
    if (sb && gapRecord && counted) {
      try {
        await sb.rpc('pnm_record_search_gap', {
          p_surface: gapRecord.surface,
          p_query: gapRecord.query,
          p_filters: gapRecord.filters,
          p_city: gapRecord.city,
          p_state: gapRecord.state,
        });
      } catch (err) {
        console.warn('[search-telemetry] pnm_record_search_gap non-fatal:', err?.message || err);
      }
    }
  }

  return res.status(204).end();
}
