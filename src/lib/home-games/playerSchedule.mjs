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
