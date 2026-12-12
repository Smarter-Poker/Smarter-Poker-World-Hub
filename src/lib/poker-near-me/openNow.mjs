/**
 * Venue Operating Hours & Real-Time "Open Now" Engine.
 * Uses each venue's IANA timezone + verified hours_weekday / hours_weekend / hours
 * fields. Never fabricates open/closed status when operating hours are unavailable.
 */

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
  const text = String(rawText || '').trim();
  if (!text) return null;
  if (/\b(24\s*\/?\s*7|24\s*hours?|open\s*24|always\s*open)\b/i.test(text)) {
    return { is24Hours: true, openMin: 0, closeMin: 1440, label: '24 Hours' };
  }
  if (/^closed\b/i.test(text)) {
    return { is24Hours: false, closed: true, openMin: null, closeMin: null, label: 'Closed' };
  }
  const rangeMatch = text.match(
    /(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*(?:-|–|—|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)/i,
  );
  if (!rangeMatch) return null;
  const closeMer = rangeMatch[6].replace(/\./g, '').toLowerCase();
  const openMer = (rangeMatch[3] ? rangeMatch[3].replace(/\./g, '').toLowerCase() : null)
    || (parseInt(rangeMatch[1], 10) >= 7 && parseInt(rangeMatch[1], 10) <= 11 ? 'am' : 'pm');
  const openMin = parseClockMinutes(rangeMatch[1], rangeMatch[2], openMer);
  const closeMin = parseClockMinutes(rangeMatch[4], rangeMatch[5], closeMer);
  if (openMin === null || closeMin === null) return null;
  if (openMin === closeMin) {
    return { is24Hours: true, openMin: 0, closeMin: 1440, label: '24 Hours' };
  }
  return {
    is24Hours: false,
    closed: false,
    openMin,
    closeMin,
    overnight: closeMin < openMin,
    label: `${formatMinutesClock(openMin)} - ${formatMinutesClock(closeMin)}`,
  };
}

function getLocalClock(timeZone, now) {
  const tz = timeZone || 'America/New_York';
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const map = {};
    for (const p of parts) map[p.type] = p.value;
    const h = parseInt(map.hour, 10) % 24;
    const m = parseInt(map.minute, 10);
    const dayIdx = DAY_INDEX[map.weekday] ?? now.getUTCDay();
    return { dayIdx, minutes: h * 60 + m, timeZone: tz };
  } catch {
    return { dayIdx: now.getUTCDay(), minutes: now.getUTCHours() * 60 + now.getUTCMinutes(), timeZone: 'UTC' };
  }
}

export function getVenueOpenStatus(venue, now = new Date()) {
  if (!venue || typeof venue !== 'object') {
    return { state: 'unknown', label: null, closesAt: null, opensAt: null, hoursLabel: null, is24Hours: false };
  }
  const clock = getLocalClock(venue.timezone, now);
  const isWeekend = clock.dayIdx === 0 || clock.dayIdx === 5 || clock.dayIdx === 6;
  const rawHours = (isWeekend ? (venue.hours_weekend || venue.hours_weekday || venue.hours) : (venue.hours_weekday || venue.hours || venue.hours_weekend)) || '';
  const parsed = parseVenueHoursRange(rawHours);
  if (!parsed) {
    return { state: 'unknown', label: null, closesAt: null, opensAt: null, hoursLabel: rawHours ? String(rawHours).trim() : null, is24Hours: false };
  }
  if (parsed.is24Hours) {
    return { state: 'open_24h', label: 'Open 24 Hours', closesAt: null, opensAt: null, hoursLabel: '24 Hours', is24Hours: true };
  }
  if (parsed.closed) {
    return { state: 'closed', label: 'Closed Today', closesAt: null, opensAt: null, hoursLabel: 'Closed', is24Hours: false };
  }

  const cur = clock.minutes;
  let isOpen = false;
  let minsUntilClose = null;
  if (parsed.overnight) {
    if (cur >= parsed.openMin) {
      isOpen = true;
      minsUntilClose = (1440 - cur) + parsed.closeMin;
    } else if (cur < parsed.closeMin) {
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
    label: `Opens At ${formatMinutesClock(parsed.openMin)}`,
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
export function isVenueOpenAtMinutes(venue, targetMinutes) {
  if (!venue || !Number.isFinite(targetMinutes)) return false;
  const mins = ((Math.round(targetMinutes) % 1440) + 1440) % 1440;
  const rawHours = venue.hours || venue.hours_weekday || venue.hours_weekend || '';
  const parsed = parseVenueHoursRange(rawHours);
  if (!parsed) return false;
  if (parsed.is24Hours) return true;
  if (parsed.closed) return false;
  if (parsed.overnight) {
    return mins >= parsed.openMin || mins < parsed.closeMin;
  }
  return mins >= parsed.openMin && mins < parsed.closeMin;
}
