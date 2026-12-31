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
import { alertGameMatches, alertOccurrences } from '../../../src/lib/poker-near-me/alertWindow.mjs';
import { tournamentReminderPlan } from '../../../src/lib/poker-near-me/tournamentValue.mjs';
import { milesFrom } from '../../../src/lib/poker-near-me/localDiscovery.mjs';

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
    if (Object.hasOwn(body, 'digest_frequency') && !['earliest','daily','weekly'].includes(body.digest_frequency)) return null;
    if (body.background_enabled !== true || body.push_enabled !== true || body.enabled !== true
        || !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180
        || (lat === 0 && lng === 0) || !Number.isInteger(radius) || radius < 1 || radius > 150
        || !allowed(days, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])
        || !allowed(games, ['NLH', 'PLO', 'Mixed', 'Omaha Hi-Lo', 'Stud'])
        || !validPrice(min) || !validPrice(max) || (min !== null && max !== null && max < min)) return null;
    return { enabled: true, notify_via_push: true, center_lat: lat, center_lng: lng,
        ...(body.digest_frequency ? {digest_frequency:body.digest_frequency} : {}),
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

// The delivery ledger records in-app notices, even when quiet hours or a
// delivery guard suppress the push. Only the outbox can confirm a send.
// Query this bounded history on demand; area sync needs only preferences.
const HISTORY_LIMIT = 10;
async function readDigestHistory(db, userId) {
    const [ledger, devices] = await Promise.all([
        db.from('pnm_follow_alert_deliveries')
            .select('delivered_at,notification_id,alert_key,digest_horizon_hours')
            .eq('user_id',userId).like('alert_key','tournament-digest:%')
            .order('delivered_at',{ascending:false}).limit(HISTORY_LIMIT),
        db.from('push_subscriptions').select('id')
            .eq('user_id',userId).eq('is_active',true).limit(1),
    ]);
    if (ledger.error || !Array.isArray(ledger.data)) return null;
    const registered = devices.error ? null : Boolean(devices.data?.length);
    const weekly = ledger.data.find(entry => entry.digest_horizon_hours === 168);
    const cooldown = weekly && Number.isFinite(Date.parse(weekly.delivered_at))
        ? {weeklyUntil:new Date(Date.parse(weekly.delivered_at) + 168*3600000).toISOString()} : {};
    const ids = ledger.data.map(item => item.notification_id).filter(Boolean);
    if (!ids.length) return { registered, items:[], ...cooldown };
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
            ...(entry.digest_horizon_hours === 168 ? {frequency:'weekly'} : {}),
            message:typeof notice.message === 'string' ? notice.message.slice(0,500) : null,
            created:entry.delivered_at, sent:status === 'sent' ? push.sent_at : null, status,
            total:Number.isSafeInteger(total) && total > 0 ? total : null,
            digest:notice.digest, venue:/^[1-9]\d{0,15}$/.test(notice.venue) ? notice.venue : null,
        });
    }
    return { registered, items, ...cooldown };
}

// One reminder for one dated tournament. The database sends it (see
// smarter_private.pnm_queue_tournament_reminders); this only records the ask.
const REMINDER_LIMIT = 50;
const REMINDER_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const wantsReminder = req => Object.hasOwn(req.query || {}, 'reminder')
    || (req.method === 'POST' && Object.hasOwn(Object(req.body), 'reminder'));
async function handleReminder(req, res, db, userId) {
    const table = () => db.from('pnm_tournament_reminders');
    const failed = () => res.status(503).json({success:false,error:'Reminder Not Saved. Please Try Again.'});
    if (req.method === 'GET') {
        const {data,error} = await table().select('tournament_id').eq('user_id',userId).limit(REMINDER_LIMIT);
        if (error || !data) return res.status(503).json({success:false,error:'Could Not Load Reminders.'});
        return res.status(200).json({success:true,account:userId,reminders:data.map(row => row.tournament_id)});
    }
    const id = req.method === 'DELETE' ? req.query.reminder : req.body?.reminder;
    if (typeof id !== 'string' || !REMINDER_ID.test(id)) return res.status(400).json({success:false,error:'Choose A Tournament.'});
    if (req.method === 'DELETE') {
        const {error} = await table().delete().eq('user_id',userId).eq('tournament_id',id);
        return error ? failed() : res.status(200).json({success:true,reminding:false});
    }
    if (req.method !== 'POST') return res.status(405).json({success:false,error:'Method Not Allowed'});
    const [event, held, muted, rooms, device] = await Promise.all([
        db.from('venue_daily_tournaments')
            .select('id,venue_id,event_date,start_time,late_registration,timezone')
            .eq('id',id).eq('is_active',true).or('is_suppressed.is.null,is_suppressed.eq.false').maybeSingle(),
        table().select('tournament_id').eq('user_id',userId).limit(REMINDER_LIMIT),
        db.from('notification_preferences').select('mute_all').eq('user_id',userId).limit(1).maybeSingle(),
        db.from('user_notification_preferences').select('venue_alerts').eq('user_id',userId).limit(1).maybeSingle(),
        db.from('push_subscriptions').select('id').eq('user_id',userId).eq('is_active',true).limit(1).maybeSingle(),
    ]);
    if (event.error || held.error || !held.data || muted.error || rooms.error) return failed();
    const room = event.data?.venue_id == null ? null : await applyListedRoomFilter(
        db.from('poker_venues').select('id,timezone')).eq('id',event.data.venue_id).maybeSingle();
    if (room?.error) return failed();
    const plan = room?.data && tournamentReminderPlan({...event.data, timezone:room.data.timezone || event.data.timezone}, null);
    if (!plan) return res.status(409).json({success:false,error:'It Is Too Late To Set This Reminder.'});
    // The sender drops a reminder for a player who turned these off, so say so now.
    if (muted.data?.mute_all === true || rooms.data?.venue_alerts === false) {
        return res.status(409).json({success:false,error:'Room Alerts Are Off In Your Notification Settings.'});
    }
    if (!held.data.some(row => row.tournament_id === id)) {
        if (held.data.length >= REMINDER_LIMIT) return res.status(409).json({success:false,error:'You Already Have ' + REMINDER_LIMIT + ' Reminders.'});
        const {error} = await table().insert({user_id:userId,tournament_id:id});
        if (error && error.code !== '23505') return failed();
    }
    return res.status(200).json({success:true,reminding:true,sends_at:new Date(plan.due).toISOString(),
        push:device.error ? null : Boolean(device.data)});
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
          // First, and always answered here: a reminder request must never
          // reach the preference branches below (DELETE there clears them all).
          if (wantsReminder(req)) return await handleReminder(req, res, getSupabase(), userId);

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

                  // Select listed rooms inside the exact circle BEFORE limiting
                  // schedules. A national first page could hide every local game.
                  const override = ['lat','lng'].some(key => req.query[key] != null);
                  const inputs = [override ? req.query.lat : prefs.center_lat,
                      override ? req.query.lng : prefs.center_lng, req.query.radius ?? prefs.distance_mi];
                  const [lat,lng,radius] = inputs.map(Number);
                  if (inputs.some(value => value == null || Array.isArray(value) || !String(value).trim() || !Number.isFinite(Number(value))) ||
                      Math.abs(lat)>90 || Math.abs(lng)>180 || (!lat && !lng) || radius<=0 || radius>150) {
                      return res.status(400).json({success:false,error:'Choose a location and radius.'});
                  }
                  const days = [req.query.days].flat().filter(Boolean).join(',').split(',').map(d=>d.trim().toLowerCase().slice(0,3)).filter(Boolean);
                  const savedDays = (prefs.days || []).map(day=>day.toLowerCase().slice(0,3));
                  const venueTokens = (prefs.venues_filter || []).map(v=>String(v).trim().toLowerCase()).filter(Boolean);
                  const unavailable = () => res.status(503).json({success:false,error:'Could Not Load Nearby Matches.'});
                  const rooms = new Map();
                  // Latitude band is deliberately wider than the circle. Longitude
                  // stays in the distance calculation across the antimeridian.
                  for (let offset=0; offset<5000; offset+=500) {
                      const {data,error} = await applyListedRoomFilter(getSupabase().from('poker_venues')
                          .select('id,name,latitude,longitude,state,timezone,venue_type'))
                          .gte('latitude',lat-radius/68).lte('latitude',lat+radius/68)
                          .order('id').range(offset,offset+499);
                      if (error || !data) return unavailable();
                      for (const room of data) {
                          if (!(milesFrom({lat,lng},room)<=radius)) continue;
                          if (venueTokens.length && !venueTokens.includes(String(room.id)) &&
                              !venueTokens.includes(String(room.name).trim().toLowerCase())) continue;
                          rooms.set(Number(room.id),room);
                      }
                      if (data.length<500) break;
                      if (offset===4500) return unavailable();
                  }
                  const ids = [...rooms.keys()];
                  const now = Date.now();
                  const starts = [];
                  const seen = new Set();
                  for (let i=0; i<ids.length; i+=100) {
                      for (let offset=0; offset<5000; offset+=500) {
                          let tq = getSupabase().from('venue_daily_tournaments')
                              .select('id,venue_id,venue_name,day_of_week,event_date,start_time,buy_in,game_type,tournament_name,guaranteed,source_url,timezone,is_recurring,flags,last_scraped,scrape_timestamp')
                              .in('venue_id',ids.slice(i,i+100)).eq('is_active',true)
                              .eq('pnm_reader_static_servable',true)
                              .in('data_quality',['scraped_verified','scraped_inferred','manual_research'])
                              .or('is_suppressed.is.null,is_suppressed.eq.false');
                          if (prefs.min_buyin!=null) tq=tq.gte('buy_in',prefs.min_buyin);
                          if (prefs.max_buyin!=null) tq=tq.lte('buy_in',prefs.max_buyin);
                          const {data,error}=await tq.order('id').range(offset,offset+499);
                          if (error || !data) return unavailable();
                          for (const row of data) {
                              const room = rooms.get(Number(row.venue_id));
                              if (!room) continue;
                              if (!alertGameMatches(prefs.game_types,row.game_type)) continue;
                              for (const {event,at} of alertOccurrences(row,room,now,true)) {
                                  const day=event.day_of_week.slice(0,3).toLowerCase();
                                  if ((days.length && !days.includes(day)) || (savedDays.length && !savedDays.includes(day))) continue;
                                  const key=JSON.stringify([event.venue_id,at,event.tournament_name,event.buy_in]);
                                  if (seen.has(key)) continue;
                                  seen.add(key);
                                  const {flags,last_scraped,scrape_timestamp,...match}=event;
                                  starts.push({at,match});
                              }
                          }
                          if (data.length<500) break;
                          if (offset===4500) return unavailable();
                      }
                  }
                  const matches=starts.sort((a,b)=>a.at-b.at).slice(0,500).map(entry=>entry.match);
                  return res.status(200).json({success:true,matches,prefs,distance_applied:true,truncated:starts.length>500});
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
              // Pausing is always available, including after device revocation.
              // Resuming never opts a disabled account back in or changes its area.
              if (Object.hasOwn(req.body, 'delivery_action')) {
                  const { account, version, delivery_action:action } = req.body;
                  if (account !== userId || typeof version !== 'string' || !Number.isFinite(Date.parse(version)) || Date.parse(version) > Date.now() + 60000
                      || !['pause','resume','snooze_24h','snooze_7d'].includes(action)
                      || Object.keys(req.body).some(k => !['account','version','delivery_action'].includes(k))) {
                      return res.status(400).json({success:false,error:'Check Alert Timing And Reload.'});
                  }
                  const db = getSupabase();
                  if (action === 'resume') {
                      const {data: enrolled, error} = await db.from('push_subscriptions')
                          .select('id').eq('user_id',userId).eq('is_active',true).limit(1).maybeSingle();
                      if (error || !enrolled) return res.status(409).json({success:false,error:'Enable Device Notifications First.'});
                  }
                  const hours = action === 'snooze_24h' ? 24 : action === 'snooze_7d' ? 168 : 0;
                  const now = Date.now();
                  const next = {
                      digest_paused:action === 'pause',
                      snoozed_until:hours ? new Date(now + hours * 3600000).toISOString() : null,
                      updated_at:new Date(Math.max(now, Date.parse(version) + 1)).toISOString(),
                  };
                  let query = db.from('tournament_alert_preferences').update(next)
                      .eq('user_id',userId).eq('enabled',true).eq('notify_via_push',true).eq('updated_at',version);
                  if (hours) query = query.eq('digest_paused',false).or('snoozed_until.is.null,snoozed_until.lte.' + new Date(now).toISOString());
                  const {data,error} = await query.select().maybeSingle();
                  if (error) return res.status(503).json({success:false,error:'Alert Timing Not Saved.'});
                  if (!data) return res.status(409).json({success:false,error:'Reload Alerts Before Saving.'});
                  return res.status(200).json({success:true,synced:true,prefs:toClientPrefs(data)});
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
      try { reportApiError(err, req); }
      catch {
          if (!res.headersSent) return res.status(500).json({ success:false, error:'Internal server error' });
          return;
      }
      if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
