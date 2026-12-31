import { sameState } from './adFacts.mjs';
import { locationProblem } from './memberPrivacy.mjs';
import { gameStart } from './playerSchedule.mjs';

// Reads a public organizer calendar (iCalendar text) into one row per regular
// game. Pure: no link is followed, no alarm is run, and organizer names,
// contacts and street addresses never leave this file.

const DAY = 86400000;
const AHEAD = 190;
const DATES = 8;
const CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const plain = value => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const iso = day => new Date(day).toISOString().slice(0, 10);

const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', ndash: '-', mdash: '-', hellip: '...' };
/** Website text as a person reads it: tags gone and entities decoded. */
export function plainText(value) {
  const decode = text => text.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|([a-z]{2,6}));/gi, (match, hex, dec, name) => {
    if (name) return named[name.toLowerCase()] ?? match;
    const code = parseInt(hex || dec, hex ? 16 : 10);
    return code >= 32 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ' ';
  });
  // Some plugins escape twice, so "&amp;#8217;" is an apostrophe too.
  return typeof value !== 'string' ? '' : decode(decode(value)).replace(/<\/?[a-z][^<>]{0,2000}>/gi, ' ').replace(/\s+/g, ' ').trim();
}

const formats = new Map();
function wallClock(zone) {
  if (!formats.has(zone)) formats.set(zone, new Intl.DateTimeFormat('en-CA', { timeZone: zone, dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' }));
  return formats.get(zone);
}

/** The instant of an ISO date and time, or null when it is not one real moment. */
export function instant(raw, zone) {
  const parts = /^(\d{4}-\d{2}-\d{2})T([01]\d:[0-5]\d|2[0-3]:[0-5]\d)(:[0-5]\d)?(?:\.\d{1,3})?(Z|[+-]\d\d:\d\d)?$/.exec(typeof raw === 'string' ? raw.trim() : '');
  if (!parts) return null;
  const [, day, time, seconds, offset] = parts;
  const date = Date.parse(day);
  if (!Number.isFinite(date) || iso(date) !== day) return null;
  const at = offset ? Date.parse(raw) : gameStart({ scheduled_date: day, start_time: time + (seconds || '') }, zone);
  if (!Number.isFinite(at)) return null;
  // Fall-back overlaps admit two instants. Only an explicit offset can
  // resolve them. Spring-forward gaps fail the same wall-clock round trip.
  if (!offset) {
    const local = wallClock(zone).format(at);
    if ([-120, -90, -60, -30, 30, 60, 90, 120].some(minutes => wallClock(zone).format(at + minutes * 60000) === local)) return null;
  }
  return at;
}

const publicPlace = /\b(?:bar|pub|public house|tavern|grille?|saloon|brew(?:ery|ing|house|pub|works)|taproom|tap ?house|ale ?house|beer|cantina|canteen|pizza(?:ria)?|pizzeria|restaurant|cafe|diner|lounge|bowl(?:ing)?|lanes|legion|vfw|elks|moose|eagles|knights of columbus|lodge|(?:community|civic|senior|event|student|recreation) cent(?:er|re)|library|church|theat(?:er|re)|hotel|college|university)\b/i;
const residence = /\b(?:residence|basement|garage|apartment|apt|condo|private|my|(?<!public )house|home)\b/i;

/** A business or civic venue's own name. Anything that may be a home is null. */
export function publicVenue(value) {
  const name = plainText(value).normalize('NFKC').replace(/’/g, "'");
  return name.length >= 3 && name.length <= 60 && publicPlace.test(name) && !residence.test(name)
    && !/^\d|@|https?:|www\.|\d{3}\D?\d{4}/i.test(name) && !locationProblem(name) ? name : null;
}

// "Joe's Bar, 123 Main St, Peoria, IL 61602, USA". Null means that the text
// names no area. Only the city and state are read; the street is dropped.
function areaOf(text, state, country) {
  const parts = text.split(',').map(part => part.trim()).filter(Boolean);
  for (let i = parts.length - 1; i > 0; i--) {
    if (sameState(parts[i].replace(/\s+\d{5}(?:-\d{4})?$/, ''), state, country)) return parts[i - 1];
  }
  return parts.length > 1 ? '' : null;
}
/** False when a written address is outside the approved city. */
export function inArea(text, { city, state, country }) {
  const found = areaOf(plainText(text), state, country);
  return found === null || plain(found) === plain(city);
}

// A league titles its nights after the bar, so a bar called only "Keegans" is
// known by the league calendar, the title and the place all naming it.
const squash = value => plain(value).replaceAll(' ', '');
const leagueVenue = (spot, title, calendar) => (/\bpoker league\b/i.test(calendar) && squash(spot).length > 3
  && (squash(title).startsWith(squash(spot)) || squash(title).includes('at' + squash(spot))) && publicVenue(spot + ' bar') ? spot.replace(/’/g, "'") : null);

const unescape = value => value.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
const windows = { 'eastern standard time': 'America/New_York', 'central standard time': 'America/Chicago', 'mountain standard time': 'America/Denver', 'pacific standard time': 'America/Los_Angeles' };
function zoneOf(tzid, fallback) {
  if (!tzid) return fallback;
  const name = tzid.replace(/^"|"$/g, '');
  const zone = windows[name.toLowerCase()] || name;
  try { wallClock(zone); return zone; } catch { return null; }
}

function readEvents(body) {
  const lines = body.replace(/^\uFEFF/, '').replace(/\r?\n[ \t]/g, '').trim().split(/\r?\n/);
  if (!/^BEGIN:VCALENDAR\s*$/i.test(lines[0]) || !/^END:VCALENDAR\s*$/i.test(lines.at(-1))) throw Error('Incomplete Source Markup');
  const events = [];
  const header = {};
  const stack = [];
  let event;
  for (const line of lines) {
    // A quoted parameter may hold a colon, such as a time zone label.
    const match = /^([\w-]+)((?:;[\w-]+=(?:"[^"]*"|[^":;]*))*):(.*)$/.exec(line);
    if (!match) continue;
    const name = match[1].toUpperCase();
    const value = match[3].trim();
    if (name === 'BEGIN') {
      stack.push(value.toUpperCase());
      if (stack.length === 2 && stack[1] === 'VEVENT') events.push(event = { EXDATE: [] });
    } else if (name === 'END') {
      if (stack.pop() !== value.toUpperCase()) throw Error('Incomplete Source Markup');
      if (stack.length < 2) event = null;
    } else if (stack.length === 1) header[name] ??= value;
    else if (event && stack.length === 2) {
      const field = { value, zone: /;TZID=("[^"]*"|[^;]*)/i.exec(match[2])?.[1] };
      if (name === 'EXDATE') event.EXDATE.push(field);
      // Two rules or dates for one event have no single reading.
      else if (event[name] && ['DTSTART', 'RRULE'].includes(name)) event.broken = true;
      else event[name] ??= field;
    }
  }
  if (stack.length) throw Error('Incomplete Source Markup');
  return { events, header };
}

const stamp = (value, zone) => {
  const parts = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(Z)?$/i.exec(value);
  if (!parts) return null;
  const day = parts.slice(1, 4).join('-');
  const time = parts.slice(4, 7).join(':');
  return { day, time, zone: parts[7] ? 'UTC' : zone, at: () => instant(day + 'T' + time, parts[7] ? 'UTC' : zone) };
};

// Days on which a rule repeats, or null for a rule this reader does not fully
// understand. Such an event is skipped: a guessed date is worse than none.
function repeats(rule, start, zone, now) {
  const parts = Object.fromEntries(rule.toUpperCase().split(';').filter(Boolean).map(part => part.split('=')));
  const { FREQ, INTERVAL = '1', COUNT, UNTIL, BYDAY, BYMONTHDAY, WKST = 'MO' } = parts;
  if (Object.keys(parts).some(key => !['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'WKST'].includes(key))
      || !['DAILY', 'WEEKLY', 'MONTHLY'].includes(FREQ) || !/^[1-9]\d?$/.test(INTERVAL) || (COUNT && !/^\d{1,4}$/.test(COUNT)) || !CODES.includes(WKST)) return null;
  const byDay = BYDAY?.split(',').map(value => /^([+-]?[1-5])?(SU|MO|TU|WE|TH|FR|SA)$/.exec(value));
  const byDate = BYMONTHDAY?.split(',').map(Number);
  if ((byDay && byDay.some(day => !day || (day[1] && FREQ !== 'MONTHLY'))) || (byDate && (FREQ !== 'MONTHLY' || byDay || byDate.some(day => !(day >= 1 && day <= 31))))) return null;
  const until = UNTIL && (/^\d{8}$/.test(UNTIL) ? instant(UNTIL.replace(/(....)(..)(..)/, '$1-$2-$3') + 'T23:59:59', zone) : stamp(UNTIL, zone)?.at());
  if (UNTIL && until == null) return null;
  const first = Date.parse(start.day);
  const origin = new Date(first);
  const week = day => Math.floor((day / DAY + 4 - CODES.indexOf(WKST)) / 7);
  const days = [];
  let left = COUNT ? Number(COUNT) : Infinity;
  // Only a counted rule has to be walked from its beginning.
  const from = COUNT ? first : Math.max(first, Math.floor(now / DAY - 2) * DAY);
  for (let day = from; left > 0 && day <= now + AHEAD * DAY; day += DAY) {
    const date = new Date(day);
    const code = CODES[date.getUTCDay()];
    const dom = date.getUTCDate();
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    const gap = FREQ === 'DAILY' ? (day - first) / DAY : FREQ === 'WEEKLY' ? week(day) - week(first)
      : (date.getUTCFullYear() - origin.getUTCFullYear()) * 12 + date.getUTCMonth() - origin.getUTCMonth();
    if (gap % Number(INTERVAL)) continue;
    const fits = byDay ? byDay.some(([, nth, name]) => name === code && (!nth || (Number(nth) > 0 ? Math.ceil(dom / 7) === Number(nth) : Math.ceil((last - dom + 1) / 7) === -Number(nth))))
      : byDate ? byDate.includes(dom) : FREQ === 'DAILY' || (FREQ === 'WEEKLY' ? code === CODES[origin.getUTCDay()] : dom === origin.getUTCDate());
    if (!fits) continue;
    left--;
    if (day >= now - 2 * DAY) days.push(day);
  }
  return { days, until };
}

// What the calendar's own dates prove. Two dates a week apart count only when
// the feed ends before a third could appear; one skipped week is a holiday.
function rhythm(dates, horizon, now) {
  const gaps = dates.slice(1).map((date, i) => Math.round((date - dates[i]) / DAY));
  for (const [name, period] of [['weekly', 7], ['biweekly', 14]]) {
    const enough = dates.length > 2 || (dates.length === 2 && dates[1] + period * DAY > horizon + DAY / 2);
    if (enough && dates[0] <= now + 2 * period * DAY && gaps.every(gap => gap % period === 0) && gaps[0] <= 2 * period
        && gaps.filter(gap => gap === period).length > gaps.length / 2) return name;
  }
  const nth = dates.map(date => Math.ceil(new Date(date).getUTCDate() / 7));
  const last = dates.every(date => new Date(date).getUTCMonth() !== new Date(date + 7 * DAY).getUTCMonth());
  return dates.length > 2 && dates[0] <= now + 45 * DAY && gaps.every(gap => gap === 28 || gap === 35) && (last || new Set(nth).size === 1) ? 'monthly' : null;
}

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const dated = new RegExp('[\\s(\\[,:-]*\\b' + MONTH + '\\.? \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?[)\\]]?\\s*$', 'i');
const relevant = /p[oô]quer|p[oó]ker|hold[\s'’-]{0,2}em|omaha/i;

export const isCalendar = body => /^\uFEFF?\s*BEGIN:VCALENDAR/i.test(body);

/** One row per regular game, with the number of source events behind it. */
export function calendarRows(body, source, now) {
  const { events, header } = readEvents(body);
  const calendar = plainText(unescape(header['X-WR-CALNAME'] || ''));
  const moved = new Map();
  for (const event of events) {
    if (!event['RECURRENCE-ID'] || !event.UID) continue;
    const at = stamp(event['RECURRENCE-ID'].value, zoneOf(event['RECURRENCE-ID'].zone, source.timezone))?.at();
    if (at != null) moved.set(event.UID.value + '|' + at, true);
  }
  const groups = new Map();
  let horizon = 0;
  // Many events share one evening. Work each clock time out once.
  const known = new Map();
  const place = (raw, zone) => {
    const key = raw + zone;
    if (!known.has(key)) {
      const at = instant(raw, zone);
      known.set(key, at == null ? null : { at, local: wallClock(source.timezone).format(at).split(', ') });
    }
    return known.get(key);
  };
  for (const event of /^CANCEL$/i.test(header.METHOD || '') ? [] : events) {
    const text = name => plainText(unescape(event[name]?.value || ''));
    const zone = zoneOf(event.DTSTART?.zone, source.timezone);
    // An all-day event has no start time, and one is never invented.
    const start = zone && event.DTSTART && stamp(event.DTSTART.value, zone);
    if (!start || event.broken || event.RDATE) continue;
    if (Date.parse(start.day) > horizon) horizon = Date.parse(start.day);
    if ((event.CLASS && !/^PUBLIC$/i.test(event.CLASS.value)) || (event.STATUS && !/^CONFIRMED$/i.test(event.STATUS.value))) continue;
    const title = text('SUMMARY');
    const description = text('DESCRIPTION');
    const category = text('CATEGORIES');
    if (!title || !relevant.test([title, description, category, calendar].join(' '))) continue;
    const location = text('LOCATION');
    if (!inArea(location, source)) continue;

    const rule = event.RRULE ? repeats(event.RRULE.value, start, start.zone, now) : { days: [Date.parse(start.day)] };
    if (!rule) continue;
    const skipped = new Set(event.EXDATE.flatMap(field => field.value.split(',').map(value => stamp(value, zoneOf(field.zone, source.timezone))?.at() ?? value.slice(0, 8))));
    let kept = 0;
    for (const day of rule.days) {
      if (kept === DATES) break;
      if (day < now - 2 * DAY) continue;
      const found = place(iso(day) + 'T' + start.time, start.zone);
      if (!found) continue;
      const { at, local: [date, time] } = found;
      if (at <= now || (rule.until && at > rule.until) || skipped.has(at) || skipped.has(iso(day).replaceAll('-', ''))
          || (event.RRULE && moved.has(event.UID?.value + '|' + at))) continue;
      kept++;
      const local = Date.parse(date);
      horizon = Math.max(horizon, local);
      const weekday = WEEKDAYS[new Date(local).getUTCDay()];
      const clean = title.replace(dated, '') || title;
      const spot = location.split(',')[0].trim();
      const venue = publicVenue(spot) || leagueVenue(spot, title, calendar) || (!location && publicVenue(calendar)) || null;
      const slot = [plain(clean), plain(spot), weekday, time.slice(0, 5)].join('|');
      if (!groups.has(slot)) groups.set(slot, { name: clean, description, category, calendar, venue, weekday, time: time.slice(0, 5), slot, dates: new Map(), sources: new Set() });
      const group = groups.get(slot);
      group.dates.set(local, at);
      group.sources.add(event);
    }
  }
  const rows = [...groups.values()].map(({ dates, sources, ...row }) => {
    const days = [...dates.keys()].sort((a, b) => a - b).slice(0, DATES);
    return { ...row, events: sources.size, startDate: new Date(dates.get(days[0])).toISOString(), rate: rhythm(days, horizon, now) };
  });
  return { rows, total: events.length };
}
