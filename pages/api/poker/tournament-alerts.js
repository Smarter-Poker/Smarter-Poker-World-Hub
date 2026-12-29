import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * Tournament Alerts API
 * Manages user tournament alert preferences (localStorage primary, Supabase sync optional).
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { TOURNAMENT_ALERTS_SAVE } from '../../../src/lib/requestPace/pacedRouteBudget.mjs';
const { applyCors } = require('../../../src/lib/cors');
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { applyListedRoomFilter } from '../../../src/lib/poker-near-me/listedRooms.mjs';
import { venueTodayIso } from '../../../src/lib/poker-near-me/pnmToday.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/tournament-alerts');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Only explicit background actions may store a fixed search center. Do not
// interpret an older client's foreground permission as a subscription.
export function backgroundPreferences(body) {
    if (body.background_enabled === false) {
        return { enabled: false, notify_via_push: false, center_lat: null, center_lng: null };
    }
    const { center_lat: lat, center_lng: lng, distance_mi: radius, days, game_types: games,
        min_buyin: min, max_buyin: max } = body;
    const validPrice = v => v === null || (Number.isSafeInteger(v) && v >= 0 && v <= 10000000);
    const allowed = (list, options) => Array.isArray(list) && list.length <= options.length
        && list.every(item => options.includes(item));
    if (body.background_enabled !== true || body.push_enabled !== true || body.enabled !== true
        || !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180
        || (lat === 0 && lng === 0) || !Number.isInteger(radius) || radius < 1 || radius > 150
        || !allowed(days, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])
        || !allowed(games, ['NLH', 'PLO', 'Mixed', 'Omaha Hi-Lo', 'Stud'])
        || !validPrice(min) || !validPrice(max) || (min !== null && max !== null && max < min)) return null;
    return { enabled: true, notify_via_push: true, center_lat: lat, center_lng: lng,
        distance_mi: radius, days, preferred_formats: games, min_buyin: min, max_buyin: max };
}

/** Present a DB row using the field names the client already speaks. */
function toClientPrefs(row) {
    if (!row) return null;
    return {
        ...row,
        game_types: Array.isArray(row.preferred_formats) ? row.preferred_formats : [],
        push_enabled: row.notify_via_push === true,
    };
}

/**
 * True when the error means "table/column is not in the schema" rather than a
 * transient failure. The old code string-matched `.includes('does not exist')`,
 * which does not match PostgREST's "Could not find the 'x' column ... in the
 * schema cache" wording, so schema drift surfaced as an opaque 500.
 */
function isSchemaMissing(error) {
    if (!error) return false;
    // 42P01 undefined_table, 42703 undefined_column,
    // PGRST204 column not in schema cache, PGRST205 table not in schema cache.
    return ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(error.code)
        || /does not exist|schema cache/i.test(error.message || '');
}

/** Great-circle distance in miles. */
function haversineMiles(lat1, lng1, lat2, lng2) {
    const R = 3959;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// The delivery ledger records in-app notices, even when quiet hours or a
// delivery guard suppress the push. Only the outbox can confirm a send.
// Query this bounded history on demand; area sync needs only preferences.
const HISTORY_LIMIT = 10;
async function readDigestHistory(db, userId) {
    const [ledger, devices] = await Promise.all([
        db.from('pnm_follow_alert_deliveries')
            .select('delivered_at,notification_id,alert_key')
            .eq('user_id',userId).like('alert_key','tournament-digest:%')
            .order('delivered_at',{ascending:false}).limit(HISTORY_LIMIT),
        db.from('push_subscriptions').select('id')
            .eq('user_id',userId).eq('is_active',true).limit(1),
    ]);
    if (ledger.error || !Array.isArray(ledger.data)) return null;
    const registered = devices.error ? null : Boolean(devices.data?.length);
    const ids = ledger.data.map(item => item.notification_id).filter(Boolean);
    if (!ids.length) return { registered, items:[] };
    const [notices, pushes] = await Promise.all([
        db.from('notifications')
            .select('id,message,digest:data->>pnm_digest_id,venue:data->>venue_id,total:data->>total')
            .eq('user_id',userId).eq('type','pnm_follow_update').in('id',ids.slice(0,HISTORY_LIMIT)),
        db.from('push_outbox')
            .select('related_entity_id,status,sent_at')
            .eq('recipient_user_id',userId).eq('event','pnm_follow_update').in('related_entity_id',ids.slice(0,HISTORY_LIMIT))
            .order('created_at',{ascending:false}).limit(50),
    ]);
    if (notices.error || !Array.isArray(notices.data)) return null;
    const items = [];
    for (const entry of ledger.data.slice(0,HISTORY_LIMIT)) {
        const notice = notices.data.find(row => row.id === entry.notification_id);
        if (!notice || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(notice.digest)
            || entry.alert_key !== 'tournament-digest:' + notice.digest) continue;
        const attempts = pushes.error ? [] : (pushes.data || []).filter(row => row.related_entity_id === entry.notification_id);
        const push = attempts.find(row => row.status === 'sent') || attempts[0];
        const status = ['sent','processing','pending','failed','skipped'].includes(push?.status) ? push.status : 'unknown';
        const total = Number(notice.total);
        items.push({
            message:typeof notice.message === 'string' ? notice.message.slice(0,500) : null,
            created:entry.delivered_at, sent:status === 'sent' ? push.sent_at : null, status,
            total:Number.isSafeInteger(total) && total > 0 ? total : null,
            digest:notice.digest, venue:/^[1-9]\d{0,15}$/.test(notice.venue) ? notice.venue : null,
        });
    }
    return { registered, items };
}

export default async function handler(req, res) {
    if (!applyCors(req, res, { methods: 'GET, POST, DELETE, OPTIONS', headers: 'Content-Type, Authorization' })) return;
    res.setHeader('Cache-Control', 'private, no-store');
try {
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
          if (!applyRateLimit(req, res, TOURNAMENT_ALERTS_SAVE.limit)) return;
      } else if (req.method === 'GET') {
          if (!applyRateLimit(req, res, LIMITS.read)) return;
      }

      // Auth: verify JWT identity
      const token = req.headers.authorization?.replace('Bearer ', '');
      if (!token) return res.status(401).json({ error: 'Auth required' });
      const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
      const user = authData?.user;
      if (authErr || !user) return res.status(401).json({ error: 'Invalid token' });
      const userId = user.id;

      try {
          // GET: Fetch user's alert preferences
          if (req.method === 'GET') {
              if (req.query.history === 'true') {
                  const history = await readDigestHistory(getSupabase(), userId);
                  if (!history) return res.status(503).json({success:false, error:'Could Not Load Alert History.'});
                  return res.status(200).json({success:true, account:userId, ...history});
              }
              const { match } = req.query;

              // If match=true, return matching tournaments
              if (match === 'true') {
                  // Fetch user prefs from Supabase (or return empty)
                  const { data: prefsRow, error: prefsErr } = await getSupabase()
                      .from('tournament_alert_preferences')
                      .select('*')
                      .eq('user_id', userId)
                      .limit(1)
                      .maybeSingle();

                  if (prefsErr && prefsErr.code !== 'PGRST116') {
                      // PGRST116 = "The result contains 0 rows" (table may not exist yet)
                      console.warn('Error fetching alert prefs:', prefsErr);
                  }

                  if (!prefsRow) {
                      return res.status(200).json({ success: true, matches: [], prefs: null });
                  }

                  const prefs = toClientPrefs(prefsRow);

                  // Query the tournaments table DIRECTLY.
                  //
                  // This used to `fetch()` this app's own public URL from inside
                  // the serverless handler — a full round trip out through the
                  // CDN and back into another function, with no timeout and no
                  // abort, and on preview deploys (NEXT_PUBLIC_SITE_URL unset)
                  // it read PRODUCTION data.
                  let tq = getSupabase()
                      .from('venue_daily_tournaments')
                      .select('id, venue_id, venue_name, day_of_week, event_date, start_time, buy_in, game_type, tournament_name, guaranteed, source_url')
                      .eq('is_active', true)
                      .in('data_quality', ['scraped_verified', 'scraped_inferred', 'manual_research'])
                      .or('is_suppressed.is.null,is_suppressed.eq.false');

                  if (prefs.min_buyin != null) tq = tq.gte('buy_in', prefs.min_buyin);
                  if (prefs.max_buyin != null) tq = tq.lte('buy_in', prefs.max_buyin);

                  const { data: tournaments, error: tErr } = await tq
                      .order('start_time', { ascending: true })
                      .limit(500);

                  if (tErr) {
                      console.warn('[tournament-alerts] tournament query failed:', tErr.message);
                      return res.status(200).json({ success: true, matches: [], prefs, degraded: true });
                  }

                  // Only LISTED rooms' tournaments match an alert, and never a date
                  // that is already over at the venue.
                  const alertVenueIds = [...new Set(
                      (tournaments || []).map(t => Number(t.venue_id)).filter(n => Number.isInteger(n) && n > 0)
                  )];
                  const listedById = new Map();
                  for (let i = 0; i < alertVenueIds.length; i += 300) {
                      const { data: listedRows, error: listedErr } = await applyListedRoomFilter(getSupabase()
                          .from('poker_venues')
                          .select('id, state, timezone'))
                          .in('id', alertVenueIds.slice(i, i + 300));
                      if (listedErr) {
                          console.warn('[tournament-alerts] listed venue lookup failed:', listedErr.message);
                          return res.status(200).json({ success: true, matches: [], prefs, degraded: true });
                      }
                      (listedRows || []).forEach(v => listedById.set(Number(v.id), v));
                  }
                  const servableTournaments = (tournaments || []).filter(t => {
                      const listedVenue = listedById.get(Number(t.venue_id));
                      if (!listedVenue) return false;
                      const eventDate = String(t.event_date || '').slice(0, 10);
                      if (!eventDate || eventDate === '1970-01-01') return true;
                      return eventDate >= venueTodayIso(listedVenue);
                  });

                  const safeDaysQ = req.query.days ?? prefs.days;
                  const rawDays = Array.isArray(safeDaysQ) ? safeDaysQ.join(',') : (safeDaysQ || '');
                  const wantedDays = String(rawDays)
                      .split(',')
                      .map(d => d.toLowerCase().trim())
                      .filter(Boolean);

                  const venueFilterTokens = Array.isArray(prefs.venues_filter)
                      ? prefs.venues_filter.map(v => String(v || '').trim().toLowerCase()).filter(Boolean)
                      : [];

                  let matches = servableTournaments.filter(t => {
                      // Optional venue filter (supports venue IDs or venue names)
                      if (venueFilterTokens.length > 0) {
                          const tVid = t.venue_id != null ? String(t.venue_id).trim().toLowerCase() : '';
                          const tVname = String(t.venue_name || '').trim().toLowerCase();
                          const matchedVenue = venueFilterTokens.some(tok =>
                              (tVid && tVid === tok) || (tVname && tVname.includes(tok))
                          );
                          if (!matchedVenue) return false;
                      }
                      // Game type (stored in preferred_formats)
                      const gameTypes = prefs.game_types || [];
                      if (gameTypes.length > 0) {
                          const tGame = (t.game_type || t.tournament_name || '').toLowerCase();
                          if (!gameTypes.some(g => tGame.includes(String(g).toLowerCase()))) return false;
                      }
                      // Day of week ('Daily' rows always qualify)
                      if (wantedDays.length > 0) {
                          const tDay = String(t.day_of_week || '').toLowerCase().trim();
                          if (tDay !== 'daily' && !wantedDays.some(day => day.slice(0, 3) === tDay.slice(0, 3))) return false;
                      }
                      return true;
                  });

                  const lat = req.query.lat ?? prefs.center_lat;
                  const lng = req.query.lng ?? prefs.center_lng;
                  const radius = req.query.radius ?? prefs.distance_mi;
                  const userLat = Number(lat);
                  const userLng = Number(lng);
                  const maxMiles = Number(radius);
                  if ((lat != null || lng != null || radius != null) && ([lat, lng, radius].some(v => v == null || Array.isArray(v) || !String(v).trim() || !Number.isFinite(Number(v)))
                      || (userLat === 0 && userLng === 0) || Math.abs(userLat) > 90 || Math.abs(userLng) > 180 || maxMiles <= 0 || maxMiles > 150)) {
                      return res.status(400).json({success:false, error:'Choose a location and radius.'});
                  }
                  let distanceApplied = false;

                  if (Number.isFinite(userLat) && Number.isFinite(userLng) && maxMiles) {
                      const venueIds = [...new Set(
                          matches.map(t => Number(t.venue_id)).filter(n => Number.isFinite(n) && n > 0)
                      )];
                      if (!venueIds.length) matches = [];
                      if (venueIds.length > 0) {
                          const coordsById = new Map();
                          for (let i = 0; i < venueIds.length; i += 300) {
                              const { data: venueRows } = await getSupabase()
                                  .from('poker_venues')
                                  .select('id, latitude, longitude')
                                  .in('id', venueIds.slice(i, i + 300));
                              (venueRows || []).forEach(v => coordsById.set(Number(v.id), v));
                          }
                          matches = matches.filter(t => {
                              const v = coordsById.get(Number(t.venue_id));
                              const vLat = v ? parseFloat(v.latitude) : NaN;
                              const vLng = v ? parseFloat(v.longitude) : NaN;
                              if (!Number.isFinite(vLat) || !Number.isFinite(vLng) || Math.abs(vLat) > 90 || Math.abs(vLng) > 180 || (!vLat && !vLng)) return false;
                              return haversineMiles(userLat, userLng, vLat, vLng) <= maxMiles;
                          });
                          distanceApplied = true;
                      }
                  }

                  return res.status(200).json({ success: true, matches, prefs, distance_applied: distanceApplied });
              }

              // Default: return just the prefs
              const { data: prefs, error } = await getSupabase()
                  .from('tournament_alert_preferences')
                  .select('*')
                  .eq('user_id', userId)
                  .limit(1)
                  .maybeSingle();

              // Table may not exist — handle gracefully
              if (error && error.code !== 'PGRST116' && !isSchemaMissing(error)) {
                  console.warn('Error fetching alert prefs:', error);
                  return res.status(500).json({ success: false, error: 'Internal server error' });
              }

              return res.status(200).json({ success: true, prefs: toClientPrefs(prefs) });
          }

          // POST: Save/update alert preferences
          if (req.method === 'POST') {
              if (!req.body || typeof req.body !== 'object') return res.status(400).json({success:false});
              const { game_types, min_buyin, max_buyin, push_enabled, notify_via_email, venues_filter } = req.body;
              if (req.body.account != null && String(req.body.account) !== String(userId)) {
                  return res.status(403).json({success:false, error:'Account changed. Reload alerts.'});
              }
              // Only the three search fields can move. Match account, prior
              // revision and active opt-in in the same database statement.
              if (req.body.search_area === true) {
                  const { account, version, center_lat:lat, center_lng:lng, distance_mi:radius } = req.body;
                  if (account !== userId || !version || typeof version !== 'string' || !Number.isFinite(Date.parse(version))
                      || !Number.isFinite(lat) || Math.abs(lat)>90 || !Number.isFinite(lng) || Math.abs(lng)>180
                      || (!lat && !lng) || !Number.isInteger(radius) || radius<1 || radius>150
                      || Object.hasOwn(req.body,'background_enabled')) {
                      return res.status(400).json({success:false,error:'Check Search Area And Alert Version.'});
                  }
                  const {data, error} = await getSupabase().from('tournament_alert_preferences')
                      .update({center_lat:lat,center_lng:lng,distance_mi:radius,updated_at:new Date().toISOString()})
                      .eq('user_id',userId).eq('enabled',true).eq('notify_via_push',true)
                      .eq('updated_at',version).select().maybeSingle();
                  if (error) return res.status(503).json({success:false,error:'Could Not Save Alert Area.'});
                  if (!data) return res.status(409).json({success:false,error:'Reload Alerts Before Saving.'});
                  return res.status(200).json({success:true,synced:true,prefs:toClientPrefs(data)});
              }
              const explicit = Object.hasOwn(req.body, 'background_enabled');
              const settings = explicit ? backgroundPreferences(req.body) : null;
              if (explicit && (!settings || req.body.account !== userId)) return res.status(400).json({success:false, error:'Check location, distance and alert filters.'});
              if (settings?.enabled) {
                  const {data: enrolled, error} = await getSupabase().from('push_subscriptions')
                      .select('id').eq('user_id', userId).eq('is_active', true).limit(1).maybeSingle();
                  if (error || !enrolled) return res.status(409).json({success:false, error:'Enable device notifications first.'});
              }

              const toNum = (v) => {
                  const n = typeof v === 'number' ? v : parseFloat(v);
                  return Number.isFinite(n) ? n : null;
              };
              const toTextArray = (v) => (Array.isArray(v)
                  ? v.map(x => String(x).slice(0, 100)).filter(Boolean).slice(0, 50)
                  : []);

              // Only columns that actually exist on the table are written.
              const prefsData = {
                  user_id: userId,
                  preferred_formats: toTextArray(game_types),
                  min_buyin: toNum(min_buyin),
                  max_buyin: toNum(max_buyin),
                  notify_via_push: push_enabled === undefined ? false : !!push_enabled,
                  updated_at: new Date().toISOString(),
              };
              if (notify_via_email !== undefined) prefsData.notify_via_email = !!notify_via_email;
              if (venues_filter !== undefined) prefsData.venues_filter = toTextArray(venues_filter);

              // Never allow a stale foreground save to change an active digest.
              const db = getSupabase();
              const {data: existing, error: readError} = await db.from('tournament_alert_preferences')
                  .select('id,enabled,updated_at').eq('user_id', userId).maybeSingle();
              if (readError) return res.status(503).json({success:false, error:'Alert storage unavailable.'});
              const conflict = () => res.status(409).json({success:false, error:'Alerts changed elsewhere. Reload before saving.'});
              if (existing?.enabled && !explicit) return conflict();
              if (explicit && settings.enabled && (req.body.version ?? null) !== (existing?.updated_at ?? null)) return conflict();
              const next = explicit ? {...settings, user_id:userId, updated_at:prefsData.updated_at} : prefsData;
              const table = db.from('tournament_alert_preferences');
              let query;
              if (existing) {
                  query = table.update(next).eq('user_id', userId);
                  if (existing.updated_at == null) query = query.is('updated_at', null);
                  else query = query.eq('updated_at', existing.updated_at);
              } else {
                  query = table.insert(next);
              }
              const {data, error} = await query.select().maybeSingle();
              if (error?.code === '23505' || (!error && !data)) return conflict();
              if (error) return res.status(503).json({success:false, error:'Alert preferences were not saved.'});
              return res.status(200).json({success:true, prefs:toClientPrefs(data), synced:true,
                  unsynced_fields: explicit ? [] : ['days','distance_mi','enabled']});
          }

          // DELETE: Remove alert preferences
          if (req.method === 'DELETE') {
              const { error } = await getSupabase()
                  .from('tournament_alert_preferences')
                  .delete()
                  .eq('user_id', userId);

              if (error && !isSchemaMissing(error)) {
                  console.warn('Error deleting alert prefs:', error);
                  return res.status(500).json({ success: false, error: 'Internal server error' });
              }

              return res.status(200).json({ success: true });
          }

          return res.status(405).json({ success: false, error: `Method ${req.method} not allowed` });
      } catch (err) {
          if (sendServiceKeyMissing(res, err)) return;
          console.warn('Tournament Alerts API error:', err);
          return res.status(500).json({ success: false, error: 'Internal server error' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
