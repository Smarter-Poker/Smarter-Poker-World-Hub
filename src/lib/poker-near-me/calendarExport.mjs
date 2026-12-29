import { calendarDay, calendarRevision, calendarStart, calendarStatus, privateCalendarEntry } from './calendarSchedule.mjs';
/**
 * CALENDAR EXPORT HELPERS (Phase 3: Calendar & Sharing)
 * Generates standards-compliant .ics (iCalendar) payloads and Google Calendar web intent URLs
 * for poker tournament series and festivals.
 */
import { parseStopDates } from '../../utils/tourGeoUtils.js';
import { freeBuyIcsEvents, retiredFreerollIcsEvents, FREE_BUY_SUMMARY } from '../freerolls/freeBuySchedule.mjs';

export function cleanIcsText(str) {
  if (!str) return '';
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|[\r\n]/g, '\\n')
    .trim();
}

function parseYmd(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match || !calendarDay(dateStr)) return null;
  return {
    year: parseInt(match[1], 10),
    month: parseInt(match[2], 10),
    day: parseInt(match[3], 10),
  };
}

function formatIcsDay(parsed) {
  const y = String(parsed.year).padStart(4, '0');
  const m = String(parsed.month).padStart(2, '0');
  const d = String(parsed.day).padStart(2, '0');
  return `${y}${m}${d}`;
}

function addDays(parsed, count) {
  // Use UTC Date for deterministic day incrementing
  const dt = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  dt.setUTCDate(dt.getUTCDate() + count);
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  };
}

/**
 * Builds standard RFC 5545 iCalendar content (.ics file)
 */
export function buildSeriesIcs(series, options = {}) {
  if (!series || !series.name || privateCalendarEntry(series)) return null;
  const startParsed = parseYmd(series.startDate || series.start_date);
  if (!startParsed) return null;

  const rawEnd = series.endDate || series.end_date;
  const endParsed = rawEnd ? parseYmd(rawEnd) : startParsed;
  if (!endParsed || formatIcsDay(endParsed) < formatIcsDay(startParsed)) return null;
  // RFC 5545 DATE value for DTEND is non-inclusive, so add 1 day to the end date
  const exclusiveEnd = addDays(endParsed, 1);

  const dtStart = formatIcsDay(startParsed);
  const dtEnd = formatIcsDay(exclusiveEnd);

  const uid = `series-${encodeURIComponent(series.id || 'poker')}@smarter.poker`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const title = cleanIcsText(series.name);
  const venueLabel = series.venue || series.venue_name || series.venueName || '';
  const rawLocation = [venueLabel, series.city, series.state].filter(Boolean).join(', ');
  const location = cleanIcsText(rawLocation);
  const url = series.canonicalId || series.id
    ? `https://smarter.poker/hub/series/${encodeURIComponent(series.canonicalId || series.id)}`
    : 'https://smarter.poker/hub/poker-series';

  const descriptionLines = [
    series.name,
    rawLocation ? `Location: ${rawLocation}` : '',
    series.total_events || series.events_count ? `Events: ${series.total_events || series.events_count}` : '',
    series.main_event_guaranteed ? `Guaranteed: $${Number(series.main_event_guaranteed).toLocaleString('en-US')}` : '',
    `Full Schedule & Live Updates: ${url}`,
  ].filter(Boolean);

  const description = cleanIcsText(descriptionLines.join('\n'));

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter Software//Smarter.Poker//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${dtStart}`,
    `DTEND;VALUE=DATE:${dtEnd}`,
    `SUMMARY:${title}`,
    description ? `DESCRIPTION:${description}` : '',
    location ? `LOCATION:${location}` : '',
    `URL:${url}`,
    ...calendarRevision(series),
    'STATUS:' + calendarStatus(series),
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean).join('\r\n');
}

/**
 * Builds Google Calendar web intent URL
 */
export function buildGoogleCalendarUrl(series) {
  if (!series || !series.name || privateCalendarEntry(series) || calendarStatus(series) !== 'CONFIRMED') return null;
  const startParsed = parseYmd(series.startDate || series.start_date);
  if (!startParsed) return null;

  const rawEnd = series.endDate || series.end_date;
  const endParsed = rawEnd ? parseYmd(rawEnd) : startParsed;
  if (!endParsed || formatIcsDay(endParsed) < formatIcsDay(startParsed)) return null;
  const exclusiveEnd = addDays(endParsed, 1);

  const dates = `${formatIcsDay(startParsed)}/${formatIcsDay(exclusiveEnd)}`;
  const title = series.name;
  const venueLabel = series.venue || series.venue_name || series.venueName || '';
  const location = [venueLabel, series.city, series.state].filter(Boolean).join(', ');
  const url = series.canonicalId || series.id
    ? `https://smarter.poker/hub/series/${encodeURIComponent(series.canonicalId || series.id)}`
    : 'https://smarter.poker/hub/poker-series';

  const details = [
    `Official tournament schedule on Smarter.Poker: ${url}`,
    location ? `Venue: ${location}` : '',
    series.total_events ? `Total Events: ${series.total_events}` : '',
  ].filter(Boolean).join('\n');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates,
    details,
  });

  if (location) {
    params.set('location', location);
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function formatIcsUtcTimestamp(dateObj) {
  return dateObj.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

function describeLiveQualificationRules(ev) {
  if (ev?.qualification_summary?.label) {
    const extra = ev?.qualification_rules_text
      ? ` - ${String(ev.qualification_rules_text).trim()}`
      : '';
    return `${ev.qualification_summary.label}${extra}`;
  }
  const type = String(ev?.qualification_type || 'open').toLowerCase();
  const threshold = Number(ev?.qualification_threshold) || 0;
  const period = String(ev?.qualification_period || '').trim();
  const periodLabel = period && period !== 'custom' ? ` (${period})` : '';
  let base = 'Club Qualifier';
  if (type === 'open') base = 'Open Entry';
  else if (type === 'cash_hours') base = threshold > 0 ? `${threshold} Cash Hours Required${periodLabel}` : `Cash Hours Qualifier${periodLabel}`;
  else if (type === 'tournament_points') base = threshold > 0 ? `${threshold} Tournament Points Required${periodLabel}` : `Tournament Points Qualifier${periodLabel}`;
  else if (type === 'hybrid') base = threshold > 0 ? `${threshold} Hours Or Points Required${periodLabel}` : `Hybrid Qualifier${periodLabel}`;
  else if (type === 'high_hand') base = `High-Hand Qualifier${periodLabel}`;
  else if (type === 'vip_tier') base = `VIP Tier Invitational${periodLabel}`;
  else if (type === 'new_player') base = 'New Member Welcome Event';
  else if (threshold > 0) base = `${threshold} Qualification Credits${periodLabel}`;

  if (ev?.qualification_rules_text) {
    return `${base} - ${String(ev.qualification_rules_text).trim()}`;
  }
  return base;
}

function buildLiveCommanderVevents(liveList, stamp) {
  if (!Array.isArray(liveList) || liveList.length === 0) return [];
  const lines = [];

  for (const item of liveList) {
    if (!item || !item.id || !item.scheduled_date) continue;
    const startDt = new Date(item.scheduled_date);
    if (Number.isNaN(startDt.getTime())) continue;

    let endDt = item.end_date ? new Date(item.end_date) : null;
    if (!endDt || Number.isNaN(endDt.getTime()) || endDt <= startDt) {
      const durHours = Number(
        item?.duration_hours ??
        item?.settings?.tournament_config?.duration_hours ??
        item?.settings?.duration_hours
      );
      const safeHours = Number.isFinite(durHours) && durHours > 0 && durHours <= 72 ? durHours : 4;
      endDt = new Date(startDt.getTime() + safeHours * 60 * 60 * 1000);
    }

    const idStr = String(item.id).trim();
    const uid = `commander-freeroll-${idStr}@smarter.poker`;
    const venueObj = item.venue && typeof item.venue === 'object' ? item.venue : null;
    const venueName = String(venueObj?.name || item.venue_name || '').trim();
    const venueCity = String(venueObj?.city || item.city || '').trim();
    const venueState = String(venueObj?.state || item.state || '').trim();
    const cityState = [venueCity, venueState].filter(Boolean).join(', ');
    const rawLocation = [venueName, cityState].filter(Boolean).join(', ') || 'https://smarter.poker/freerolls';

    const eventTitle = String(item.name || 'Live Club Event').trim();
    const rawSummary = venueName ? `${eventTitle} - ${venueName}` : eventTitle;

    const basePool = Math.max(0, Number(item.prize_pool) || 0);
    const progPool = Math.max(0, Number(item.progressive_pool_accrued) || 0);
    const effPoolCandidate = Number(item.effective_prize_pool);
    const effPool = Number.isFinite(effPoolCandidate) && effPoolCandidate > 0
      ? effPoolCandidate
      : Math.round((basePool + progPool) * 100) / 100;

    let prizeLine = '';
    if (effPool > 0) {
      prizeLine = `Prize Pool: $${effPool.toLocaleString('en-US')}${progPool > 0 ? ` (Includes $${progPool.toLocaleString('en-US')} Progressive Pool)` : ''}`;
    } else if (item.prize_description) {
      prizeLine = `Prize: ${String(item.prize_description).trim()}`;
    }

    const qualLine = `Qualification: ${describeLiveQualificationRules(item)}`;
    const cutoffDt = item.qualification_end ? new Date(item.qualification_end) : null;
    const cutoffLine = cutoffDt && !Number.isNaN(cutoffDt.getTime())
      ? `Qualification Cutoff: ${cutoffDt.toISOString()}`
      : '';

    const sponsorName = String(
      item?.sponsor?.name || (item?.settings?.sponsor?.enabled !== false ? item?.settings?.sponsor?.name || '' : '')
    ).trim();
    const sponsorLine = sponsorName ? `Presented By: ${sponsorName}` : '';

    const standingsPath = item.public_standings_url || `/commander/freerolls/public/${encodeURIComponent(idStr)}`;
    const standingsUrl = standingsPath.startsWith('http')
      ? standingsPath
      : `https://smarter.poker${standingsPath.startsWith('/') ? '' : '/'}${standingsPath}`;

    const descLines = [
      rawSummary,
      rawLocation && !rawLocation.startsWith('http') ? `Venue: ${rawLocation}` : '',
      prizeLine,
      qualLine,
      cutoffLine,
      sponsorLine,
      `Live Standings & Qualifiers: ${standingsUrl}`,
    ].filter(Boolean);

    const statusToken = String(item.status || '').toLowerCase() === 'cancelled'
      ? 'CANCELLED'
      : 'CONFIRMED';

    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${formatIcsUtcTimestamp(startDt)}`,
      `DTEND:${formatIcsUtcTimestamp(endDt)}`,
      `SUMMARY:${cleanIcsText(rawSummary)}`,
      `DESCRIPTION:${cleanIcsText(descLines.join('\n'))}`,
      `LOCATION:${cleanIcsText(rawLocation)}`,
      `URL:${standingsUrl}`,
      `STATUS:${statusToken}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'TRIGGER:-PT2H',
      'ACTION:DISPLAY',
      `DESCRIPTION:${cleanIcsText(`Reminder: ${rawSummary} starts in 2 hours`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  return lines;
}

/**
 * Builds standard RFC 5545 iCalendar feed for Smarter.Poker daily Free Buy freerolls
 * plus any active public Club Commander live cardroom freerolls.
 */
export function buildFreerollsIcs({
  liveFreerolls = [],
  includeDailyOnline = true,
  calendarName = null,
} = {}) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  const events = includeDailyOnline
    ? [...freeBuyIcsEvents(), ...retiredFreerollIcsEvents('calendar-export')]
    : [];

  const vevents = events.flatMap((ev) => [
    'BEGIN:VEVENT',
    `UID:${ev.uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=America/Chicago:${ev.dtstart}`,
    `DTEND;TZID=America/Chicago:${ev.dtend}`,
    `RRULE:${ev.rrule}`,
    `SUMMARY:${cleanIcsText(ev.summary)}`,
    `DESCRIPTION:${cleanIcsText(ev.description)}`,
    'LOCATION:https://smarter.poker/freerolls',
    'URL:https://smarter.poker/freerolls',
    `SEQUENCE:${ev.sequence || 1}`,
    `STATUS:${ev.status || 'CONFIRMED'}`,
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
  ]);

  const liveVevents = buildLiveCommanderVevents(liveFreerolls, stamp);
  const resolvedCalName = String(calendarName || '').trim() || 'Smarter.Poker Daily Freerolls';
  const resolvedCalDesc = includeDailyOnline
    ? FREE_BUY_SUMMARY
    : `${resolvedCalName} - Live Club Commander Schedule On Smarter.Poker.`;

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter Software//Smarter.Poker Freerolls//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${cleanIcsText(resolvedCalName)}`,
    'X-WR-TIMEZONE:America/Chicago',
    `X-WR-CALDESC:${cleanIcsText(resolvedCalDesc)}`,
    'BEGIN:VTIMEZONE',
    'TZID:America/Chicago',
    'BEGIN:STANDARD',
    'DTSTART:19701101T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
    'TZOFFSETFROM:-0500',
    'TZOFFSETTO:-0600',
    'TZNAME:CST',
    'END:STANDARD',
    'BEGIN:DAYLIGHT',
    'DTSTART:19700308T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
    'TZOFFSETFROM:-0600',
    'TZOFFSETTO:-0500',
    'TZNAME:CDT',
    'END:DAYLIGHT',
    'END:VTIMEZONE',
    ...vevents,
    ...liveVevents,
    'END:VCALENDAR',
  ].join('\r\n');
}

/**
 * Builds Google Calendar web intent URL for recurring Freerolls
 */
export function buildFreerollGoogleCalendarUrl(event = {}) {
  const title = event.title || 'Smarter.Poker Daily Freerolls';
  const details = event.description || 'Five free No-Limit Hold\'em tournaments every day, zero buy-in. Play live at https://smarter.poker/hub/club-arena?mode=tournament';
  const location = 'https://smarter.poker/freerolls';

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    details,
    location,
    recur: 'RRULE:FREQ=DAILY',
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Builds standard RFC 5545 iCalendar feed (.ics) for a Poker Tour and all of its scheduled stops.
 */
export function buildTourIcs({ seo = {}, stops = [], events = [] } = {}) {
  const code = String(seo?.code || 'TOUR').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'TOUR';
  const tourName = String(seo?.name || `${code} Poker Tour`).trim();
  const canonicalPath = typeof seo?.canonical === 'string' && /^(?:https:\/\/smarter\.poker)?\/(?!\/)[^\s\\]*$/.test(seo.canonical) ? seo.canonical : `/hub/tours/${encodeURIComponent(code)}`;
  const tourUrl = canonicalPath.startsWith('http')
    ? canonicalPath
    : `https://smarter.poker${canonicalPath}`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  const dateToYmdObj = (dt) => {
    if (!(dt instanceof Date) || Number.isNaN(dt.getTime())) return null;
    return {
      year: dt.getUTCFullYear(),
      month: dt.getUTCMonth() + 1,
      day: dt.getUTCDate(),
    };
  };

  const vevents = [];

  for (let i = 0; i < (stops || []).length; i += 1) {
    const stop = stops[i];
    if (!stop || !stop.name || privateCalendarEntry(stop)) continue;
    let range = null;
    try {
      range = parseStopDates(stop.dates);
    } catch {
      range = null;
    }
    const startObj = dateToYmdObj(range?.start);
    if (!startObj) continue;
    const endObj = dateToYmdObj(range?.end) || startObj;
    const exclusiveEnd = addDays(endObj, 1);

    const dtStart = formatIcsDay(startObj);
    const dtEnd = formatIcsDay(exclusiveEnd);
    const uid = `tour-${code.toLowerCase()}-stop-${i + 1}@smarter.poker`;
    const location = cleanIcsText([stop.venue, stop.location].filter(Boolean).join(', '));
    const descParts = [
      `${tourName} (${code}) - ${stop.name}`,
      location ? `Venue: ${[stop.venue, stop.location].filter(Boolean).join(', ')}` : '',
      stop.buyin_range ? `Buy-In Range: ${stop.buyin_range}` : stop.buyin ? `Buy-In: $${Number(stop.buyin).toLocaleString('en-US')}` : '',
      stop.flagship ? `Flagship Main Event: ${stop.flagship}` : '',
      `Full Tour Schedule & Live Updates: ${tourUrl}`,
    ].filter(Boolean);

    vevents.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${dtStart}`,
      `DTEND;VALUE=DATE:${dtEnd}`,
      `SUMMARY:${cleanIcsText(`${stop.name} (${code})`)}`,
      `DESCRIPTION:${cleanIcsText(descParts.join('\n'))}`,
      location ? `LOCATION:${location}` : '',
      `URL:${tourUrl}`,
      'STATUS:' + calendarStatus(stop),
      'TRANSP:TRANSPARENT',
      'END:VEVENT'
    );
  }

  if (vevents.length === 0 && Array.isArray(events)) {
    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i];
      if (!ev || !ev.name || privateCalendarEntry(ev)) continue;
      let range = null;
      try {
        range = parseStopDates(ev.dates);
      } catch {
        range = null;
      }
      const startObj = dateToYmdObj(range?.start);
      if (!startObj) continue;
      const endObj = dateToYmdObj(range?.end) || startObj;
      const exclusiveEnd = addDays(endObj, 1);
      vevents.push(
        'BEGIN:VEVENT',
        `UID:tour-${code.toLowerCase()}-event-${i + 1}@smarter.poker`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${formatIcsDay(startObj)}`,
        `DTEND;VALUE=DATE:${formatIcsDay(exclusiveEnd)}`,
        `SUMMARY:${cleanIcsText(`${ev.name} (${code})`)}`,
        `DESCRIPTION:${cleanIcsText(`${tourName} Event: ${ev.name}${ev.buyin ? ` ($${Number(ev.buyin).toLocaleString('en-US')} Buy-In)` : ''}. Schedule: ${tourUrl}`)}`,
        `URL:${tourUrl}`,
        'STATUS:' + calendarStatus(ev),
        'TRANSP:TRANSPARENT',
        'END:VEVENT'
      );
    }
  }

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter Software//Smarter.Poker Tours//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${cleanIcsText(`${tourName} (${code}) Schedule | Smarter.Poker`)}`,
    'X-WR-TIMEZONE:America/Chicago',
    `X-WR-CALDESC:${cleanIcsText(`Official ${tourName} (${code}) Stop Schedule And Series Dates Tracked On Smarter.Poker.`)}`,
    ...vevents.filter(Boolean),
    'END:VCALENDAR',
  ].join('\r\n');
}

/**
 * Builds an RFC 5545 .ics calendar payload for a single tournament event inside a series.
 */
export function buildSingleEventIcs(ev, series = {}) {
  if (!ev || privateCalendarEntry(ev) || privateCalendarEntry(series)) return null;
  const rawDate = ev.start_date || ev.event_date || ev.startDate;
  const startParsed = parseYmd(rawDate);
  if (!startParsed) return null;
  const last = ev.end_date ? parseYmd(ev.end_date) : startParsed;
  if (!last || formatIcsDay(last) < formatIcsDay(startParsed)) return null;
  const exclusiveEnd = addDays(last, 1);
  const start = calendarStart({...ev,event_date:rawDate},series);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const evName = ev.event_name || ev.name || 'Tournament Event';
  const buyinNum = Number(ev.buy_in || ev.buyin || 0);
  const gtdNum = Number(ev.guarantee || ev.guaranteed || 0);
  const summary = cleanIcsText(
    `${buyinNum > 0 ? `$${buyinNum.toLocaleString('en-US')} ` : ''}${evName}${series.name ? ` - ${series.name}` : ''}`
  );
  const venueLabel = series.venue || series.venue_name || series.venueName || ev.venue_name || '';
  const location = cleanIcsText([venueLabel, series.city || ev.city, series.state || ev.state].filter(Boolean).join(', '));
  const url = series.canonicalId || series.id
    ? `https://smarter.poker/hub/series/${encodeURIComponent(series.canonicalId || series.id)}`
    : 'https://smarter.poker/hub/poker-series';
  const desc = cleanIcsText([
    series.name ? `Series: ${series.name}` : '',
    ev.event_number ? `Event #${ev.event_number}` : '',
    ev.start_time ? `Start Time: ${ev.start_time}` : '',
    buyinNum > 0 ? `Buy-In: $${buyinNum.toLocaleString('en-US')}` : '',
    gtdNum > 0 ? `Guaranteed: $${gtdNum.toLocaleString('en-US')}` : '',
    ev.game_type ? `Game: ${ev.game_type}` : '',
    `Full Schedule: ${url}`,
  ].filter(Boolean).join('\n'));
  const uid = `series-ev-${encodeURIComponent(series.id || 's')}-${encodeURIComponent(ev.id || ev.event_number || formatIcsDay(startParsed))}@smarter.poker`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter Software//Smarter.Poker//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    ...(start ? [`DTSTART;TZID=${start.zone}:${start.local}`] : [
      `DTSTART;VALUE=DATE:${formatIcsDay(startParsed)}`,
      `DTEND;VALUE=DATE:${formatIcsDay(exclusiveEnd)}`,
    ]),
    `SUMMARY:${summary}`,
    desc ? `DESCRIPTION:${desc}` : '',
    location ? `LOCATION:${location}` : '',
    `URL:${url}`,
    ...calendarRevision(ev),
    'STATUS:' + (calendarStatus(series) === 'CANCELLED' ? 'CANCELLED' : calendarStatus(ev)),
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean).join('\r\n');
}


