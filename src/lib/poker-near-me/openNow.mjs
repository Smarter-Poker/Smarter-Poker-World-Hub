/**
 * Venue Operating Hours & Real-Time "Open Now" Engine.
 * Uses each venue's IANA timezone + verified hours_weekday / hours_weekend / hours
 * fields. Never fabricates open/closed status when operating hours are unavailable.
 */

import { MIN_OPEN_HOURS, reliableVenueHours } from './venueHours.mjs';

const DAY_INDEX = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function parseClockMinutes(hourStr, minStr, ampm) {
  let h = parseInt(hourStr, 10);
  const m = minStr ? parseInt(minStr, 10) : 0;
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 24 || m < 0 || m > 59) {
    return null;
  }
  const mer = String(ampm || '').toLowerCase();
  if (mer && (h < 1 || h > 12)) return null;
  if (mer === 'pm' && h < 12) h += 12;
  if (mer === 'am' && h === 12) h = 0;
  return h * 60 + m;
}

export function formatMinutesClock(totalMinutes) {
  if (!Number.isFinite(totalMinutes)) return null;
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(norm / 60);
  const mins = norm % 60;
  const mer = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${mer}`;
}

export function parseVenueHoursRange(rawText) {
  const text = String(rawText || '').trim()
    .replace(/^daily\s+/i, '')
    .replace(/\s+\((?:holiday hours vary|last hands \d{1,2}:\d{2}[ap]m)\)$/i, '');
  if (!text || /\b(?:not|no|except|excluding)\b/i.test(text)) return null;
  if (/^(?:(?:open\s+)?24\s*(?:\/\s*7|hours?)|always\s*open)$/i.test(text)) {
    return { is24Hours: true, openMin: 0, closeMin: 1440, label: '24 Hours' };
  }
  if (/^closed$/i.test(text)) {
    return { is24Hours: false, closed: true, openMin: null, closeMin: null, label: 'Closed' };
  }
  const rangeMatch = text.match(
    /^(?:open\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*(?:-|–|—|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)$/i,
  );
  if (!rangeMatch) return null;
  const closeMer = rangeMatch[6].replace(/\./g, '').toLowerCase();
  const openMer = (rangeMatch[3] ? rangeMatch[3].replace(/\./g, '').toLowerCase() : null)
    || (parseInt(rangeMatch[1], 10) >= 7 && parseInt(rangeMatch[1], 10) <= 11 ? 'am' : 'pm');
  const openMin = parseClockMinutes(rangeMatch[1], rangeMatch[2], openMer);
  const closeMin = parseClockMinutes(rangeMatch[4], rangeMatch[5], closeMer);
  if (openMin === null || closeMin === null) return null;
  if ((closeMin - openMin + 1440) % 1440 < MIN_OPEN_HOURS * 60) return null;
  return {
    is24Hours: false,
    closed: false,
    openMin,
    closeMin,
    overnight: closeMin < openMin,
    label: `${formatMinutesClock(openMin)} - ${formatMinutesClock(closeMin)}`,
  };
}

const clocks = new Map();
function getLocalClock(timeZone, now) {
  if (!timeZone) return null;
  const tz = timeZone;
  try {
    if (!clocks.has(tz)) {
      clocks.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }));
    }
    const parts = clocks.get(tz).formatToParts(now);
    const map = {};
    for (const p of parts) map[p.type] = p.value;
    const h = parseInt(map.hour, 10) % 24;
    const m = parseInt(map.minute, 10);
    const dayIdx = DAY_INDEX[map.weekday] ?? now.getUTCDay();
    return { dayIdx, minutes: h * 60 + m, timeZone: tz };
  } catch {
    return null;
  }
}

const DAY_NAMES = Object.keys(DAY_INDEX).map(name => name.toLowerCase());

// Expand only explicit selectors. A slash lists individual days and a dash
// includes both endpoints, even when the range crosses Saturday midnight.
function weeklyRanges(text) {
  const single = parseVenueHoursRange(text);
  if (single) return Array(7).fill(single);
  const week = Array(7).fill(null);
  const assigned = new Set();
  for (const part of text.split(/[,;]/)) {
    // A continuous weekend is one session. Only the final morning has a
    // closing time, and that same day may have a separate reopening.
    const span = part.trim().match(/^([a-z]{3}) (\d{1,2}(?::\d{2})?[ap]m) through ([a-z]{3}) (\d{1,2}(?::\d{2})?[ap]m)$/i);
    if (span) {
      const first = DAY_NAMES.indexOf(span[1].toLowerCase());
      const last = DAY_NAMES.indexOf(span[3].toLowerCase());
      const length = (last - first + 7) % 7;
      const hours = parseVenueHoursRange(span[2] + '-' + span[4]);
      if (first < 0 || last < 0 || length < 2 || (!hours || (!hours.overnight && hours.openMin !== 0))) return null;
      for (let i = 0; i < length; i++) {
        const day = (first + i) % 7;
        if (assigned.has(day)) return null;
        assigned.add(day);
        week[day] = i === 0 ? {...hours, overnight:true, continues:true}
          : {...parseVenueHoursRange('24 hours'), overnight:i === length - 1, closeMin:hours.closeMin};
      }
      continue;
    }
    const match = part.trim().match(/^([a-z]{3}(?:\s*[-–—/]\s*[a-z]{3})*)\s+(.+)$/i);
    if (!match) return null;
    const range = parseVenueHoursRange(match[2]);
    const days = match[1].toLowerCase().split(/\s*[-–—/]\s*/).map(day => DAY_NAMES.indexOf(day));
    if (days.includes(-1) || (!range && !/^(?:by request|\d{1,2}[ap]m until last card)$/i.test(match[2]))) return null;
    if (/[-–—]/.test(match[1])) {
      if (days.length !== 2) return null;
      const [start, end] = days;
      days.length = 0;
      for (let i = 0; i <= (end - start + 7) % 7; i++) days.push((start + i) % 7);
    }
    for (const day of days) {
      if (assigned.has(day)) return null;
      assigned.add(day);
      week[day] = range;
    }
  }
  return week;
}

function venueWeek(venue) {
  const rows = reliableVenueHours(venue)?.rows;
  if (!rows) return null;
  const general = rows.find(row => row.label === 'Hours');
  const base = general ? weeklyRanges(general.value) : Array(7).fill(null);
  if (!base) return null;
  for (const row of rows) {
    if (row === general) continue;
    const ranges = weeklyRanges(row.value);
    for (let day = 0; day < 7; day++) {
      if ([0,6].includes(day) === (row.label === 'Weekends')) base[day] = ranges?.[day] ?? null;
    }
  }
  return base;
}

// A local filter can still evaluate a uniform daily range without a timezone.
// Day-specific ranges require the room's actual calendar day, never the viewer's.
function sessionAt(venue, clock, minute) {
  const week = venueWeek(venue);
  if (!week) return null;
  const uniform = week.every(range => range === week[0]);
  if (!clock && !uniform) return null;
  const day = clock?.dayIdx ?? 0;
  const today = week[day];
  if (today?.is24Hours) return {...today, always:week.every(range => range?.is24Hours)};
  if (minute == null) return null;
  const yesterday = week[(day+6)%7];
  if (yesterday?.overnight && minute < yesterday.closeMin &&
      (!today || today.closed || minute < today.openMin)) {
    return {...yesterday, is24Hours:false, carried:true, openMin:yesterday.is24Hours ? 1440 : yesterday.openMin};
  }
  return today;
}

/**
 * Open status for a page the server also draws. That HTML is cached and can be
 * an hour old, so "Closes In 38m" written into it is wrong when it arrives and
 * makes React throw the whole page away. Pass null until the browser has a clock:
 * only a room that never closes has a status then.
 */
export function getClockedOpenStatus(venue, now) {
  if (!venue) return null;
  const status = getVenueOpenStatus(venue, now || new Date(0));
  return now || status?.always ? status : null;
}

export function getVenueOpenStatus(venue, now = new Date()) {
  if (!venue || typeof venue !== 'object') {
    return { state: 'unknown', label: null, closesAt: null, opensAt: null, hoursLabel: null, is24Hours: false };
  }
  const clock = getLocalClock(venue.timezone, now);
  if (!clock && (venue.hours_weekday || venue.hours_weekend)) {
    return {state:'unknown', label:null, opensAt:null, closesAt:null, hoursLabel:null, is24Hours:false};
  }
  const parsed = sessionAt(venue, clock, clock?.minutes);
  if (!parsed) {
    return { state: 'unknown', label: null, closesAt: null, opensAt: null, hoursLabel: null, is24Hours: false };
  }
  if (parsed.is24Hours) {
    if (['charity','home_game'].includes(venue.venue_type)) {
      return {state:'unknown', label:null, opensAt:null, closesAt:null, hoursLabel:null, is24Hours:false};
    }
    return { state: 'open_24h', label: 'Open 24 Hours', closesAt: null, opensAt: null, hoursLabel: '24 Hours', is24Hours: true, always:parsed.always };
  }
  if (parsed.closed) {
    return { state: 'closed', label: 'Closed Today', closesAt: null, opensAt: null, hoursLabel: 'Closed', is24Hours: false };
  }

  const cur = clock.minutes;
  if (parsed.continues && cur >= parsed.openMin) {
    return {state:'open', label:'Open Now', opensAt:formatMinutesClock(parsed.openMin),
      closesAt:null, hoursLabel:venue.hours, is24Hours:false};
  }
  let isOpen = false;
  let minsUntilClose = null;
  if (parsed.overnight) {
    if (cur >= parsed.openMin) {
      isOpen = true;
      minsUntilClose = (1440 - cur) + parsed.closeMin;
    } else if (parsed.carried && cur < parsed.closeMin) {
      isOpen = true;
      minsUntilClose = parsed.closeMin - cur;
    }
  } else if (cur >= parsed.openMin && cur < parsed.closeMin) {
    isOpen = true;
    minsUntilClose = parsed.closeMin - cur;
  }

  if (isOpen) {
    const closingSoon = minsUntilClose !== null && minsUntilClose <= 60;
    return {
      state: closingSoon ? 'closing_soon' : 'open',
      label: closingSoon ? `Closes In ${minsUntilClose}m` : 'Open Now',
      closesAt: formatMinutesClock(parsed.closeMin),
      opensAt: formatMinutesClock(parsed.openMin),
      hoursLabel: parsed.label,
      is24Hours: false,
    };
  }

  return {
    state: 'closed',
    label: cur >= parsed.closeMin && !parsed.overnight ? 'Closed For Today' : `Opens At ${formatMinutesClock(parsed.openMin)}`,
    closesAt: formatMinutesClock(parsed.closeMin),
    opensAt: formatMinutesClock(parsed.openMin),
    hoursLabel: parsed.label,
    is24Hours: false,
  };
}

/**
 * Determine whether a venue is open at a specific local minute-of-day (0..1439),
 * e.g. for "open after 9pm" (1260) natural-language discovery filters.
 */
export function isVenueOpenAtMinutes(venue, targetMinutes, now = new Date()) {
  if (!venue || !Number.isInteger(targetMinutes) || targetMinutes < 0 || targetMinutes >= 1440) return false;
  const clock = getLocalClock(venue.timezone, now);
  if (!clock && (venue.hours_weekday || venue.hours_weekend)) return false;
  const parsed = sessionAt(venue, clock, targetMinutes);
  if (!parsed || parsed.closed || (parsed.is24Hours && ['charity','home_game'].includes(venue.venue_type))) return false;
  return !!(parsed.is24Hours || parsed.carried ||
    (targetMinutes >= parsed.openMin && (parsed.overnight || targetMinutes < parsed.closeMin)));
}

const EARLY_MORNING = 8 * 60;
const clockAt = (text) => {
  const at = String(text || '').match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
  return at ? parseClockMinutes(at[1], at[2], at[3]) : null;
};

/**
 * Surely shut, from hours that leave out a closing time: "Daily opens 7pm (call for closing)"
 * says nothing about 2 AM, but the room is not running at noon. True only when the listing
 * says so; an unknown closing time keeps the benefit of the doubt until 8 AM. It never says
 * a room is open, so the open or closed label stays as strict as it was.
 */
export function surelyShut(venue, now = new Date()) {
  const clock = getLocalClock(venue?.timezone, now);
  const text = String(venue?.hours || '').replace(/\([^)]*\)/g, '').replace(/,?\s*may stay open later/i, '').trim();
  if (!clock || !text || venue.hours_weekday || venue.hours_weekend) return false;
  const week = Array(7).fill(null);
  for (const part of text.split(/[,;]/)) {
    const match = part.trim().match(/^(daily|[a-z]{3}(?:\s*[-\u2013/]\s*[a-z]{3})*)\s+(.+)$/i);
    if (!match) return false;
    const days = /^daily$/i.test(match[1]) ? [0, 1, 2, 3, 4, 5, 6] : match[1].toLowerCase().split(/\s*[-\u2013/]\s*/).map((day) => DAY_NAMES.indexOf(day));
    if (days.includes(-1)) return false;
    if (/[-\u2013]/.test(match[1])) {
      const [start, end] = days;
      days.length = 0;
      for (let i = 0; i <= (end - start + 7) % 7; i++) days.push((start + i) % 7);
    }
    const hours = match[2].trim();
    const range = parseVenueHoursRange(hours);
    const opens = clockAt(hours.match(/^(?:opens?\s+)?(\d{1,2}(?::\d{2})?\s*[ap]m)(?:\s+to close|\s+until .*)?$/i)?.[1]);
    const said = range || (opens === null ? null : { openMin: opens, closeMin: null });
    if (!said) return false;
    for (const day of days) { if (week[day]) return false; week[day] = said; }
  }
  const today = week[clock.dayIdx];
  const yesterday = week[(clock.dayIdx + 6) % 7];
  if (!today || !yesterday || today.is24Hours) return false;
  const begun = !today.closed && clock.minutes >= today.openMin;
  if (begun) return today.closeMin !== null && !today.overnight && clock.minutes >= today.closeMin;
  if (yesterday.closed) return true;
  if (yesterday.is24Hours) return clock.minutes >= EARLY_MORNING;
  if (yesterday.closeMin === null) return clock.minutes >= EARLY_MORNING;
  return !yesterday.overnight || clock.minutes >= yesterday.closeMin;
}
