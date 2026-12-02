/**
 * Privacy-Safe First-Party Search & Discovery Telemetry Endpoint
 * POST /api/poker/search-telemetry
 *
 * Accepts anonymized search intent & zero-result counts so Poker Near Me
 * operators can spot missing nicknames, dead corridors, and popular filters.
 * Never logs PII, user IDs, emails, or IP addresses.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';

const ALLOWED_EVENTS = new Set([
  'search_executed',
  'zero_results',
  'filter_applied',
  'hub_preset_selected',
  'compare_opened',
  'embed_copied',
  'itinerary_shared',
]);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const eventType = String(body.event_type || '').trim();
  if (!ALLOWED_EVENTS.has(eventType)) {
    return res.status(400).json({ success: false, error: 'Unsupported event_type' });
  }

  // Strip anything resembling an email or phone number (including parenthesized area codes)
  const rawBucket = String(body.query_bucket || '').trim().slice(0, 64);
  const safeBucket = rawBucket
    .replace(/\S+@\S+\.\S+/g, '[redacted]')
    .replace(/(?:\+?1[-.\s]?)?(?:\(\d{3}\)|\b\d{3})[-.\s]?\d{3}[-.\s]?\d{4}\b/g, '[redacted]');

  const hasValidResultCount = body.result_count !== null
    && body.result_count !== undefined
    && body.result_count !== ''
    && typeof body.result_count !== 'boolean'
    && Number.isFinite(Number(body.result_count));
  const resultCount = hasValidResultCount
    ? Math.max(0, Math.min(10000, Math.round(Number(body.result_count))))
    : null;
  const surface = String(body.surface || 'lobby').trim().slice(0, 32);

  // Structured first-party log (picked up by Vercel runtime logs without external telemetry SDKs)
  console.info(JSON.stringify({
    tag: 'pnm_discovery_telemetry',
    event_type: eventType,
    surface,
    query_bucket: safeBucket || null,
    result_count: resultCount,
    game_family: typeof body.game_family === 'string' ? body.game_family.slice(0, 20) : null,
    state_code: typeof body.state_code === 'string' ? body.state_code.toUpperCase().slice(0, 2) : null,
    ts: new Date().toISOString(),
  }));

  return res.status(204).end();
}
