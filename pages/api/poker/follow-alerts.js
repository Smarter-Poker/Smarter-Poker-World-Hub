/**
 * /api/poker/follow-alerts: follow a room or series for alerts (discovery item 2).
 *
 * GET  ?venues=1,2&series=3   the named targets with their names and whether
 *                             the signed-in player follows each for alerts.
 *      (no ids)               every target the player follows.
 * POST { kind: 'venue'|'series', id, follow: true|false }
 *
 * Alerts are written by database triggers on the collectors' own inserts
 * (migration 20261201152725_pnm_follow_alerts.sql); this route only records
 * consent. Identity always comes from the JWT. A follow must name a listed
 * room or an unsuppressed series (pnm_follow_alert_target_guard).
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import {
  POKER_SERIES_ROUTE_ID_OFFSET,
  fromPokerSeriesRouteId,
  toPokerSeriesRouteId,
} from '../../../src/lib/poker-near-me/seriesRouteIdentity.mjs';

export const config = { api: { bodyParser: { sizeLimit: '2kb' } } };
const MAX_IDS = 60;

/**
 * Resolve a public series route ID into its underlying poker_series primary key.
 * Public /api/poker/series rows carry offset IDs (5_000_000 + poker_series.id),
 * while legacy callers/tests may pass raw poker_series.id directly.
 */
function toDbSeriesId(id) {
  const decoded = fromPokerSeriesRouteId(id);
  return decoded !== null ? decoded : id;
}

let client = null;
function serviceClient() {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  client = createClient(url, key, { auth: { persistSession: false } });
  return client;
}

function parseIdList(value) {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw == null || raw === '') return [];
  const ids = String(raw).split(',').map((part) => part.trim()).filter(Boolean);
  if (ids.length > MAX_IDS || ids.some((id) => !/^[1-9]\d{0,9}$/.test(id))) return null;
  return [...new Set(ids.map(Number))];
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization, Cookie');
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;
  const sb = serviceClient();
  if (!sb) return res.status(503).json({ success: false, error: 'Alerts unavailable' });
  try {
    const { user, error: authError } = await getServerUserWithFallback(req, sb);
    if (authError || !user?.id) return res.status(401).json({ success: false, error: 'Sign In To Get Alerts' });

    if (req.method === 'POST') {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const kind = body.kind;
      const id = Number(body.id);
      if (!['venue', 'series'].includes(kind) || !Number.isSafeInteger(id) || id < 1 || typeof body.follow !== 'boolean') {
        return res.status(400).json({ success: false, error: 'Invalid alert request' });
      }
      const targetId = kind === 'series' ? toDbSeriesId(id) : id;
      if (body.follow) {
        const { error } = await sb.from('pnm_follow_alerts')
          .upsert({ user_id: user.id, target_kind: kind, target_id: targetId }, { onConflict: 'user_id,target_kind,target_id', ignoreDuplicates: true });
        if (error) {
          if (error.code === '23503') return res.status(404).json({ success: false, error: kind === 'venue' ? 'That Room Is Not Listed' : 'That Series Is Not Listed' });
          throw error;
        }
      } else {
        const { error } = await sb.from('pnm_follow_alerts').delete()
          .eq('user_id', user.id).eq('target_kind', kind).eq('target_id', targetId);
        if (error) throw error;
      }
      const { data: row, error: readError } = await sb.from('pnm_follow_alerts').select('target_id')
        .eq('user_id', user.id).eq('target_kind', kind).eq('target_id', targetId).maybeSingle();
      if (readError) throw readError;
      return res.status(200).json({ success: true, kind, id, following: Boolean(row) });
    }

    let venueIds = parseIdList(req.query.venues);
    let seriesIds = parseIdList(req.query.series);
    if (venueIds === null || seriesIds === null) return res.status(400).json({ success: false, error: 'Invalid ids' });
    const { data: follows, error: followError } = await sb.from('pnm_follow_alerts')
      .select('target_kind, target_id').eq('user_id', user.id).limit(500);
    if (followError) throw followError;
    const followed = new Set((follows || []).map((f) => `${f.target_kind}:${f.target_id}`));
    const callerPassedOffsetSeriesIds = seriesIds.some((sid) => sid > POKER_SERIES_ROUTE_ID_OFFSET);
    if (!venueIds.length && !seriesIds.length) {
      venueIds = (follows || []).filter((f) => f.target_kind === 'venue').map((f) => Number(f.target_id)).slice(0, MAX_IDS);
      seriesIds = (follows || []).filter((f) => f.target_kind === 'series').map((f) => Number(f.target_id)).slice(0, MAX_IDS);
    }
    const dbSeriesIds = [...new Set(seriesIds.map(toDbSeriesId))].slice(0, MAX_IDS);
    const [venueRead, seriesRead] = await Promise.all([
      venueIds.length
        ? sb.from('poker_venues').select('id, name, city, state, is_active, is_suppressed, canonical_venue_id').in('id', venueIds.slice(0, MAX_IDS))
        : Promise.resolve({ data: [], error: null }),
      dbSeriesIds.length
        ? sb.from('poker_series').select('id, series_name, city, state, start_date, end_date, is_suppressed').in('id', dbSeriesIds.slice(0, MAX_IDS))
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (venueRead.error) throw venueRead.error;
    if (seriesRead.error) throw seriesRead.error;
    const place = (row) => [row.city, row.state].filter(Boolean).join(', ');
    const targets = [
      ...(venueRead.data || []).map((v) => ({
        kind: 'venue', id: Number(v.id), name: v.name, place: place(v),
        available: v.is_active === true && v.is_suppressed !== true && v.canonical_venue_id == null,
        following: followed.has(`venue:${v.id}`),
      })),
      ...(seriesRead.data || []).map((s) => {
        const routeId = toPokerSeriesRouteId(Number(s.id)) ?? Number(s.id);
        return {
          kind: 'series',
          id: callerPassedOffsetSeriesIds || !req.query.series ? routeId : Number(s.id),
          route_id: routeId,
          source_id: Number(s.id),
          name: s.series_name,
          place: place(s),
          start_date: s.start_date,
          end_date: s.end_date,
          available: s.is_suppressed !== true,
          following: followed.has(`series:${s.id}`),
        };
      }),
    ];
    return res.status(200).json({ success: true, targets });
  } catch (error) {
    try { reportApiError(error, req); } catch (_) { /* reporting is best effort */ }
    return res.status(500).json({ success: false, error: 'Alerts unavailable' });
  }
}
