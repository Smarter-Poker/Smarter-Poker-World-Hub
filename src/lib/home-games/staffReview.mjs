// Staff review of game-night safety reports and possible underage flags
// (2026-12-18). hg_flag_underage holds an account out of every new Home Game
// until hg_review_age_flag answers, and hg_safety_alert stays open until
// hg_resolve_safety_alert. Both answers are service-role only, so staff reach
// them here, through the Home Game Operations page, or not at all.
// Pinned by __tests__/home-game-staff-review.test.mjs.
import { gameStart } from './playerSchedule.mjs';
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const isUuid = (v) => typeof v === 'string' && UUID.test(v);
export const AGE_OUTCOMES = Object.freeze(['cleared', 'confirmed']);
const SHOWN = 100;

const rowsOf = (result) => { if (result.error) throw result.error; return result.data || []; };
const byId = (rows, name) => new Map(rows.map((r) => [r.id, r[name]]));

// Open items, emergencies first and then oldest first: the longest wait is
// the person still held out of games.
export async function readStaffReview(db) {
  const inventory = launchInventory(db).catch(()=>null);
  const [safety, flags] = await Promise.all([
    db.from('hg_safety_alerts').select('id, game_id, user_id, kind, note, created_at').is('resolved_at', null).order('created_at', { ascending: true }).limit(SHOWN),
    db.from('hg_age_flags').select('id, user_id, group_id, note, created_at').is('reviewed_at', null).order('created_at', { ascending: true }).limit(SHOWN),
  ]).then((all) => all.map(rowsOf));
  const ids = (list) => [...new Set(list.filter(Boolean))];
  const read = async (table, columns, wanted) => {
    const rows = [];
    for (let i = 0; i < wanted.length; i += SHOWN) rows.push(...rowsOf(await db.from(table).select(columns).in('id', wanted.slice(i, i + SHOWN))));
    return rows;
  };
  const games = await read('commander_home_games', 'id, title, group_id', ids(safety.map((r) => r.game_id)));
  const [groups, people] = await Promise.all([
    read('commander_home_groups', 'id, name', ids([...games.map((g) => g.group_id), ...flags.map((r) => r.group_id)])),
    read('profiles', 'id, display_name, username', ids([...safety, ...flags].map((r) => r.user_id))),
  ]);
  const game = new Map(games.map((g) => [g.id, g]));
  const group = byId(groups, 'name');
  const person = new Map(people.map((p) => [p.id, p]));
  const player = (id) => ({ name: person.get(id)?.display_name || person.get(id)?.username || 'Account Removed', username: person.get(id)?.username || null });
  return {
    inventory: await inventory,
    safety: safety.map((r) => ({ id: r.id, kind: r.kind, note: r.note, created_at: r.created_at, game: game.get(r.game_id)?.title || 'Home Game', group: group.get(game.get(r.game_id)?.group_id) || null, player: player(r.user_id) }))
      .sort((a, b) => (b.kind === 'emergency') - (a.kind === 'emergency')),
    ageFlags: flags.map((r) => ({ id: r.id, note: r.note, created_at: r.created_at, group: group.get(r.group_id) || null, player: player(r.user_id) })),
  };
}

// One staff answer: { safety: id } or { ageFlag: id, outcome }. Returns the
// HTTP status to send; an unexpected database error is thrown.
export async function answerStaffReview(db, body, staff) {
  let result;
  if (!isUuid(staff)) return 400;
  if (isUuid(body?.safety)) result = await db.rpc('hg_resolve_safety_alert', { p_alert: body.safety, p_staff: staff });
  else if (isUuid(body?.ageFlag) && AGE_OUTCOMES.includes(body.outcome)) result = await db.rpc('hg_review_age_flag', { p_flag: body.ageFlag, p_outcome: body.outcome, p_staff: staff });
  else return 400;
  if (!result.error) return 200;
  // Another admin answered first.
  if (/^(ALERT|FLAG)_UNAVAILABLE$/.test(result.error.message || '')) return 409;
  throw result.error;
}

// Staff-only inventory review. Keep identifiers inside this request and
// distinguish a bounded sample from an exhaustive result.
export async function launchInventory(db, now=Date.now()) {
  const rooms = await db.from('commander_home_groups')
    .select('id,owner_id,timezone,typical_day,typical_time,auto_generate_games')
    .eq('is_active',true).eq('is_private',false).order('id').limit(51);
  if (rooms.error || !Array.isArray(rooms.data)) throw Error('Inventory Unavailable');
  const groups=rooms.data.slice(0,50);
  if(!groups.length) return inventoryFigures([],[],[],now);
  const ids=groups.map(g=>g.id);
  const games=[], staff=[];
  let partial=rooms.data.length>50;
  // Keep encoded UUID filters below a kilobyte. One extra row detects
  // truncation without treating an incomplete roster as missing staff.
  for (let start=0;start<ids.length;start+=25) {
    const batch=ids.slice(start,start+25);
    const [events,members]=await Promise.all([
      db.from('commander_home_games').select('id,group_id,host_id,scheduled_date,start_time,timezone,rsvp_yes,max_players')
        .in('group_id',batch).in('status',['scheduled','confirmed']).gte('scheduled_date',new Date(now-86400000).toISOString().slice(0,10))
        .order('scheduled_date').order('id').limit(501-games.length),
      db.from('commander_home_members').select('group_id,user_id,role,status,banned_at')
        .in('group_id',batch).in('role',['owner','admin','co_host']).order('id').limit(501-staff.length),
    ]);
    if(events.error || members.error || !Array.isArray(events.data) || !Array.isArray(members.data)) throw Error('Review Unavailable');
    games.push(...events.data);
    staff.push(...members.data);
    if (games.length>500 || staff.length>500) { partial=true; break; }
  }
  return inventoryFigures(groups,games.slice(0,500),staff.slice(0,500),now,partial);
}

export function inventoryFigures(groups,events,members,now,partial=false) {
  const rooms=new Map(groups.map(g=>[g.id,g]));
  const hosts=new Set(members.filter(m=>m.status==='approved' && !m.banned_at && m.user_id &&
    ['owner','admin','co_host'].includes(m.role)).map(m=>m.group_id+'/'+m.user_id));
  const dates=new Set(), scheduled=new Set();
  let upcoming=0, coverage=0, capacity=0, duplicate=0, invalid=0;
  for(const event of events) {
    const group=rooms.get(event.group_id);
    if (!group) continue;
    const start=event.start_time && gameStart(event,group.timezone);
    if (!Number.isFinite(start)) { invalid++; continue; }
    if (start<=now) continue;
    upcoming++;
    scheduled.add(group.id);
    const key=group.id+'/'+event.scheduled_date;
    if (dates.has(key)) duplicate++;
    dates.add(key);
    if (!event.host_id || !hosts.has(group.id+'/'+event.host_id)) coverage++;
    if (!Number.isInteger(event.max_players) || event.max_players<1 || !Number.isInteger(event.rsvp_yes) ||
        event.rsvp_yes<0 || event.rsvp_yes>event.max_players) capacity++;
  }
  const empty=groups.length-scheduled.size;
  const missing=groups.filter(g=>!g.typical_day || !g.typical_time || !g.timezone).length;
  const owners=groups.filter(g=>!g.owner_id || !hosts.has(g.id+'/'+g.owner_id)).length;
  return {groups:groups.length,upcoming,missing,invalid,duplicate,capacity,partial,
    empty:partial?null:empty,owners:partial?null:owners,coverage:partial?null:coverage};
}
