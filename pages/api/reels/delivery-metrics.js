import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, verifiedAccountId } from '../../../src/lib/apiRateLimit';
import { isProductionRuntime } from '../../../src/lib/isProductionRuntime.mjs';
import { REELS_TELEMETRY_CAPS } from '../../../src/lib/reelsDeliveryContract.mjs';
import { countedCaller } from '../../../src/lib/requestPace/pacedRouteBudget.mjs';

const SURFACES = new Set(['standalone', 'social', 'library']);
const MODES = new Set(['for-you', 'following', 'latest', 'learning', 'shorts']);
const EVENT_KINDS = new Set(['startup', 'swipe', 'summary']);
const PLAYBACK = new Set(['youtube_embed', 'native', 'unknown']);
let client;

function bounded(value, min, max) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : null;
}

function serviceClient() {
  if (client) return client;
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Reels metrics service is unavailable');
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  // The cap is the most one page is built to send (reelsDeliveryContract.mjs),
  // not the generic write cap, which is below normal swiping.
  // Signed-out viewers in one room share an address: they are counted at the
  // room cap, a proven account at the one-page cap (sharedAddressRoom.mjs).
  const caller = countedCaller(req, REELS_TELEMETRY_CAPS, verifiedAccountId(req));
  if (!applyRateLimit(caller.request, res, caller.limit)) return;
  if (Number(req.headers['content-length'] || 0) > 4_000) {
    return res.status(413).json({ success: false, error: 'Request body too large' });
  }
  const surface = String(req.body?.surface || '');
  const feedMode = String(req.body?.feed_mode || '');
  const playbackType = String(req.body?.playback_type || 'unknown');
  const eventKind = String(req.body?.event_kind || 'startup');
  const viewportWidth = bounded(req.body?.viewport_width, 240, 10000);
  if (!EVENT_KINDS.has(eventKind) || !SURFACES.has(surface) || !MODES.has(feedMode) || !PLAYBACK.has(playbackType) || viewportWidth === null) {
    return res.status(400).json({ success: false, error: 'Invalid delivery metric' });
  }
  const row = {
    surface,
    event_kind: eventKind,
    swipe_ms: bounded(req.body?.swipe_ms, 0, 120000),
    stall_ms: bounded(req.body?.stall_ms, 0, 3600000),
    stall_count: bounded(req.body?.stall_count, 0, 10000),
    transfer_observable: req.body?.transfer_observable === true,
    data_budget_exceeded: typeof req.body?.data_budget_exceeded === 'boolean' ? req.body.data_budget_exceeded : null,
    feed_mode: feedMode,
    playback_type: playbackType,
    viewport_width: Math.round(viewportWidth),
    startup_ms: bounded(req.body?.startup_ms, 0, 120000),
    dropped_frames: bounded(req.body?.dropped_frames, 0, 1000000),
    decoded_frames: bounded(req.body?.decoded_frames, 0, 100000000),
    memory_mb: bounded(req.body?.memory_mb, 0, 100000),
    transferred_kb: bounded(req.body?.transferred_kb, 0, 10000000),
    battery_level: bounded(req.body?.battery_level, 0, 1),
    data_saver: req.body?.data_saver === true,
  };
  // Only the production site keeps delivery measurements; a CI build or a
  // preview holds the same database key and its browser is not a viewer.
  if (!isProductionRuntime(process.env)) return res.status(202).json({ success: true });
  try {
    const { error } = await serviceClient().from('reels_delivery_metrics').insert(row);
    if (error) throw error;
  } catch (error) {
    console.warn('[reels/delivery-metrics] insert failed:', error?.message || 'unknown error');
    return res.status(503).json({ success: false, error: 'Metrics service is unavailable' });
  }
  return res.status(202).json({ success: true });
}
