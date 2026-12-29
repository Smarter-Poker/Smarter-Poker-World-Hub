import { locationProblem } from './memberPrivacy.mjs';

// Convert the room's wall clock to an instant. Never infer the room zone from
// the viewer's browser or roll nonexistent spring-forward times into a new slot.
function instant(day, time, zone) {
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || !/^\d\d:\d\d(:\d\d)?$/.test(time) || !zone) return null;
  const target = Date.parse(day+'T'+time+'Z');
  if (!Number.isFinite(target)) return null;
  try {
    const fmt = new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    let t = target;
    for (let i=0;i<4;i++) {
      const p = Object.fromEntries(fmt.formatToParts(t).map(({type,value})=>[type,value]));
      const delta = target - Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
      if (!delta) return t;
      t += delta;
    }
  } catch { return null; }
  return null;
}

// The instant a game starts, in its own zone or else its group's. A game saved
// without a start time starts at 7:00 PM, as the database reads it.
export function gameStart(event, groupZone) {
  return instant(String(event?.scheduled_date || '').slice(0,10), event?.start_time || '19:00',
    event?.timezone || groupZone);
}

// A group's next game: the earliest one still ahead. Yesterday's game that nobody
// closed and tonight's game that already started are not next, whatever their
// status says; a calendar date alone cannot tell. A game whose start cannot be
// placed on the clock counts only once its date is ahead in every time zone.
const startOrDay = (event, groupZone) => gameStart(event, groupZone)
  ?? Date.parse(String(event?.scheduled_date || '').slice(0,10)+'T00:00Z')-14*3600000;
export function nextGame(events, groupZone, now=Date.now()) {
  let next=null, first=Infinity;
  for (const event of events || []) {
    const at = startOrDay(event, groupZone);
    if (at > now && at < first) { next=event; first=at; }
  }
  return next;
}
// Every game still ahead, by the same rule, in the order given.
export function gamesAhead(events, groupZone, now=Date.now()) {
  return (events || []).filter(event => startOrDay(event, groupZone) > now);
}

// The date and start time a host set, for showing them back as written: the
// room's own wall clock. scheduled_date alone must never go through new Date():
// a bare date is midnight UTC, which in America is the evening before, so a
// Friday game read Thursday and counted as over before its own day began.
export function gameClock(event) {
  const time=/^\d\d:\d\d/.test(event?.start_time || '') ? event.start_time : '19:00';
  return new Date(String(event?.scheduled_date || '').slice(0,10)+'T'+time);
}
const startOf=event=>instant(event?.scheduled_date,event?.start_time,event?.timezone || event?.commander_home_groups?.timezone)
  ?? gameClock(event).getTime();
// Over: finished, or its start has passed (in the room's zone) and it is not
// being played now.
export function gameIsPast(event, now=Date.now()) {
  if (event?.status==='completed') return true;
  if (event?.status==='in_progress') return false;
  return startOf(event) < now;
}

// One group's games as a page shows them, whatever order they arrive in: the
// next ones first, then the ones that are over, latest first. A game whose
// start passed stays with the upcoming ones for twelve hours (the database's
// own rule for a game that may still be running), because hosts often begin
// without pressing Start.
const STILL_ON=12*3600e3;
export function splitGames(events, now=Date.now()) {
  const over=e=>e.status==='completed' || (e.status!=='in_progress' && startOf(e)+STILL_ON<now);
  const live=e=>Number(e.status==='in_progress');
  const dated=(events || []).filter(e=>e?.id && e.scheduled_date && e.status!=='cancelled');
  return {
    upcoming:dated.filter(e=>!over(e)).sort((a,b)=>live(b)-live(a) || startOf(a)-startOf(b)),
    past:dated.filter(over).sort((a,b)=>startOf(b)-startOf(a)),
  };
}

// The caller's own reply to a game. The API sends {response, bringing_guests,
// guest_names, message, ...}; it sent only the response text before.
export function myReply(event) {
  const reply=event?.my_rsvp;
  if (!reply) return null;
  return typeof reply==='string' ? {response:reply} : reply.response ? reply : null;
}

export function playerSchedule(events) {
  const seen=new Set();
  const slots = events.filter(e=>{
    if (!e?.id || seen.has(e.id) || e.past || !['scheduled','confirmed','in_progress'].includes(e.status)) return false;
    seen.add(e.id);
    return true;
  }).map(e=>{
    const zone = e.timezone || e.zone || e.commander_home_groups?.timezone;
    const start = gameStart(e,zone);
    let end = instant(e.scheduled_date,e.end_time,zone);
    if (start != null && end != null && end < start) {
      const tomorrow = new Date(Date.parse(e.scheduled_date+'T00:00Z')+86400000).toISOString().slice(0,10);
      end = instant(tomorrow,e.end_time,zone);
    }
    const reply=myReply(e);
    return {...e,start,end,zone,my_rsvp:reply?.response??null,my_confirmed:reply?.is_confirmed??e.my_confirmed};
  });
  // Declared end times are exclusive. A held seat is a commitment even
  // when the RSVP row has not arrived yet. Never invent an end time.
  const commitments=slots.filter(e=>e.start!=null && (e.my_rsvp==='yes'||e.spot));
  return slots.map(e=>{
    const collision=e.start==null?null:commitments.find(other=>other.id!==e.id &&
      (other.start===e.start || (other.start<e.start ? other.end>e.start : e.end>other.start)));
    return {...e,conflict:Boolean(collision),conflictWith:collision?.id??null};
  })
    .sort((a,b)=>Number(b.status==='in_progress')-Number(a.status==='in_progress') || (a.start??Infinity)-(b.start??Infinity));
}

function calendarName(title) {
  return typeof title==='string' && title.trim() && !locationProblem(title) &&
    !/[\r\n]|https?:|www\.|\b(?:apt|unit|suite)\s*#?\d/i.test(title) ? title.trim() : 'Home Game';
}

const addressNotice = 'Contact The Host Directly For The Address.';
const stamp = ms=>new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
export function calendarFile(event, now=Date.now()) {
  if (!Number.isFinite(event.start) || !event.id || !/^[a-z0-9-]+$/i.test(event.id)) return null;
  const escape = value=>String(value).replace(/[\\,;]/g,'\\$&').replace(/[\r\n]+/g,'\\n');
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Smarter.Poker//Home Games//EN',
    'BEGIN:VEVENT','UID:home-game-'+event.id+'@smarter.poker','DTSTAMP:'+stamp(now),'DTSTART:'+stamp(event.start)];
  if (event.end>event.start) lines.push('DTEND:'+stamp(event.end));
  lines.push('SUMMARY:'+escape(calendarName(event.title)),'DESCRIPTION:'+addressNotice,'END:VEVENT','END:VCALENDAR');
  return lines.map(line=>{
    let folded='',length=0;
    for (const ch of line) {
      const bytes=new TextEncoder().encode(ch).length;
      if (length+bytes>75) { folded+='\r\n '; length=1; }
      folded+=ch; length+=bytes;
    }
    return folded;
  }).join('\r\n')+'\r\n';
}

export function gameCountdown(ms) {
  const minutes = Math.max(0, Math.ceil(ms / 60000));
  return [[Math.floor(minutes/1440),'Day'],[Math.floor(minutes/60)%24,'Hour'],[minutes%60,'Minute']]
    .filter(([n])=>n).slice(0,2).map(([n,label])=>n+' '+label+(n===1?'':'s')).join(' ') || 'Less Than A Minute';
}

// Keep addresses, guest lists and member links out of calendar providers.
export function calendarLinks({start,end,title}) {
  if (!Number.isFinite(start)) return null;
  const name = calendarName(title);
  const stop = end > start ? end : start;
  const google = new URLSearchParams({action:'TEMPLATE',text:name,details:addressNotice,dates:stamp(start)+'/'+stamp(stop)});
  const outlook = new URLSearchParams({subject:name,body:addressNotice,startdt:new Date(start).toISOString()});
  if (stop>start) outlook.set('enddt',new Date(stop).toISOString());
  return {google:'https://calendar.google.com/calendar/render?'+google,
    outlook:'https://outlook.live.com/calendar/0/deeplink/compose?'+outlook};
}

export function getLocalDateKey(zone, now = new Date()) {
  if (zone) {
    try {
      return new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
    } catch { /* Legacy group without a valid zone. */ }
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Use the venue's calendar label. Local noon keeps day arithmetic away from DST gaps.
export function nextGameDate(today,weekday) {
  const date=new Date(today+'T12:00:00');
  date.setDate(date.getDate()+((weekday-date.getDay()+7)%7||7));
  return getLocalDateKey(null,date);
}

// Read the same dates and opt-ins as hg_smart_fill. This is an on-screen
// preview in room time. It never creates alerts or infers hidden details.
export function availabilityCalendar(groupId,profile,nights,now=Date.now()) {
  const p=profile?.preferences;
  if (!groupId || !p || !Array.isArray(profile.days) || !Array.isArray(profile.dates) ||
      !profile.zone || profile.dates[0]!==getLocalDateKey(profile.zone,new Date(now))) return [];
  const tokens=(value,compact=false)=>String(value||'').split(',').map(s=>{
    const entry=s.trim().toLowerCase();
    return compact ? entry.replace(/ /g,'') : entry;
  }).filter(Boolean);
  const games=tokens(p.games),stakes=tokens(p.stakes,true);
  const travel=p.max_miles!=='' && p.max_miles!=null && (p.miles==null||p.miles===''||!(Number(p.miles)<=Number(p.max_miles)));
  const inTime=t=>p.earliest && p.latest && p.earliest>p.latest
    ? t>=p.earliest || t<=p.latest : (!p.earliest || t>=p.earliest) && (!p.latest || t<=p.latest);
  const byDate=new Map();
  for (const game of nights || []) {
    if (!game?.id || game.group_id!==groupId || !['scheduled','confirmed'].includes(game.status) ||
      game.start==null || game.start<=now || game.zone!==profile.zone) continue;
    if (!byDate.has(game.scheduled_date)) byDate.set(game.scheduled_date,[]);
    byDate.get(game.scheduled_date).push(game);
  }
  return profile.dates.slice(0,14).map(date=>{
    const weekday=new Date(date+'T12:00:00Z').getUTCDay();
    const paused=Boolean(p.vacation && date<=p.vacation);
    const available=!paused && (profile.days.includes(weekday) || Boolean(profile.today && date===profile.dates[0]) ||
      Boolean(p.invites && date===p.vote));
    const choices=(byDate.get(date)||[]).map(game=>{
      const time=game.start_time?.slice(0,5)||'19:00';
      let reason;
      if (game.spot || game.my_rsvp==='yes') reason='Already On Your Schedule';
      else if (game.conflict) reason='Schedule Conflict';
      else if (game.queue || game.my_rsvp==='waitlist') reason='On Waiting List';
      else if (game.my_rsvp==='no') reason='Declined';
      else if (game.my_rsvp==='pending') reason='Awaiting Approval';
      else if (paused) reason='Matches Paused';
      else if (!available) reason='Outside Availability';
      else if (travel) reason='Outside Travel Limit';
      else if (!inTime(time) || (p.short_notice===false && game.start<=now+7200000)) reason='Outside Start Window';
      else if (games.length && !games.includes(String(game.game_type||'').trim().toLowerCase())) reason='Check Game Type';
      else if (stakes.length && !stakes.includes(String(game.stakes||'').replace(/ /g,'').toLowerCase())) reason='Check Stakes';
      else if (p.format && p.format!==game.format) reason='Check Format';
      else if (!(game.open>0)) reason='Check Seat Availability';
      else reason='Matches Your Preferences';
      return {id:game.id,time,reason};
    });
    return {date,weekday,paused,available,choices};
  });
}

// Group access, RSVP confirmation and a numbered seat are separate records.
// Never use an event's list rank ("pos") as a waitlist position.
export function seatGuidance(game, now=Date.now()) {
  if (game.spot) return game.spot.status==='seated' ? 'Seated' : 'Seat Reserved';
  if (game.queue==='offered') return Date.parse(game.deadline)>now
    ? 'Seat Offer · Check Hold By '+new Date(game.deadline).toLocaleString()
    : 'Seat Offer Needs A Refresh · Check The Waiting List';
  if (game.queue==='waiting' || game.my_rsvp==='waitlist') return 'Waitlisted · Check The Lineup For Your Place And Watch For A Seat Offer';
  if (game.my_rsvp==='yes') return game.my_confirmed===true
    ? 'RSVP Confirmed · Check The Lineup For A Seat'
    : 'RSVP Sent · Awaiting Confirmation';
  if (game.my_rsvp==='pending') return 'Pending Approval · Check Back After The Host Responds';
  if (game.my_rsvp==='no') return 'Declined';
  if (game.my_rsvp==='maybe') return 'Maybe · No Seat Reserved';
  return 'No Reply Yet · Open The Lineup To Check Availability';
}

// Keep a minimal in-memory baseline only while the same account can see the
// same active registration. Counts, other players and private location are
// deliberately excluded. Acknowledging terms never writes attendance.
export function registrationTerms(game) {
  if (!game?.group_id || !game.id || game.past || game.status==='cancelled' ||
      !(game.spot || game.queue || ['yes','waitlist','pending','maybe'].includes(game.my_rsvp))) return null;
  return {
    Date:game.scheduled_date, Start:game.start_time?.slice(0,5), End:game.end_time?.slice(0,5),
    'Time Zone':game.zone || game.timezone, Host:game.host_id, Game:game.game_type, Stakes:game.stakes,
    Format:game.format, 'Minimum Buy-In':game.buyin_min, 'Maximum Buy-In':game.buyin_max,
  };
}

export function reviewRegistration(known, game) {
  const current=registrationTerms(game);
  const prior=known.get(game.id);
  if (!current || prior?.group!==game.group_id) return [];
  return Object.keys(current).filter(field=>(prior.terms[field]??null)!==(current[field]??null));
}

export function keepRegistrations(known, games) {
  const next=new Map();
  for (const game of games) {
    const terms=registrationTerms(game);
    if (!terms) continue;
    const prior=known.get(game.id);
    next.set(game.id,prior?.group===game.group_id ? prior : {group:game.group_id,terms});
  }
  return next;
}
