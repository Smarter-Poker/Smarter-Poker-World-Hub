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
  const slots = events.filter(e=>['scheduled','confirmed','in_progress'].includes(e.status)).map(e=>{
    const zone = e.timezone || e.commander_home_groups?.timezone;
    const start = instant(e.scheduled_date,e.start_time,zone);
    let end = instant(e.scheduled_date,e.end_time,zone);
    if (start != null && end != null && end < start) {
      const tomorrow = new Date(Date.parse(e.scheduled_date+'T00:00Z')+86400000).toISOString().slice(0,10);
      end = instant(tomorrow,e.end_time,zone);
    }
    return {...e,start,end,zone};
  });
  return slots.map(e=>({...e,conflict:e.start!=null && slots.some(other=>other.id!==e.id &&
    other.my_rsvp==='yes' && other.start!=null &&
    (other.start===e.start || (other.start<e.start ? other.end>e.start : e.end>other.start)))}))
    .sort((a,b)=>Number(b.status==='in_progress')-Number(a.status==='in_progress') || (a.start??Infinity)-(b.start??Infinity));
}

const stamp = ms=>new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
export function calendarFile(event, now=Date.now()) {
  if (event.start == null || !/^[a-z0-9-]+$/i.test(event.id)) return null;
  const escape = value=>String(value).replace(/[\\,;]/g,'\\$&').replace(/[\r\n]+/g,'\\n');
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Smarter.Poker//Home Games//EN',
    'BEGIN:VEVENT','UID:home-game-'+event.id+'@smarter.poker','DTSTAMP:'+stamp(now),'DTSTART:'+stamp(event.start)];
  if (event.end>event.start) lines.push('DTEND:'+stamp(event.end));
  lines.push('SUMMARY:'+escape(event.title || 'Home Game'),'END:VEVENT','END:VCALENDAR');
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
  const name = title || 'Home Game';
  const stop = end > start ? end : start;
  const google = new URLSearchParams({action:'TEMPLATE',text:name,dates:stamp(start)+'/'+stamp(stop)});
  const outlook = new URLSearchParams({subject:name,startdt:new Date(start).toISOString()});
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
