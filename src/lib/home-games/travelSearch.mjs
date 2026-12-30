import { US_STATES_BY_CODE, stateSlugToCode } from './locationUtils.js';
import {
  addDaysToIsoDate, isIsoCalendarDate, isoDateInTimeZone, nextIsoDateForWeekday,
  US_STATE_TIME_ZONES, viewerTodayIso, weekdayOfIsoDate,
} from '../poker-near-me/pnmToday.mjs';

const cityName = /^[\p{L}][\p{L} .'’-]{0,59}$/u;
const stakes = /(?:^|\s)\$?(\d{1,5}(?:\.\d{1,2})?)\s*\/\s*\$?(\d{1,5}(?:\.\d{1,2})?)(?=$|[\s,?!])/;
export const tripStakeKey = text => {
  const pair = typeof text === 'string' && text.match(stakes);
  return pair && +pair[1] > 0 && +pair[2] >= +pair[1] ? Number(pair[1]) + '/' + Number(pair[2]) : '';
};

// Keep the raw sentence on the device. The player reviews the fields before
// searching. There is no guess about a missing location or bookable seat.
export function readTravelPrompt(input, now = new Date()) {
  const text = String(input || '').slice(0, 200).trim().replace(/\s+/g, ' ');
  const result = {};
  const location = text.match(/(?:^|\b(?:in|near|visiting|to) )([\p{L} .'’-]{1,60}?),\s*([a-z]{2})\b/iu)
    || text.match(/\b(?:in|near|visiting|to) ([\p{L} .'’-]{1,60}?)(?= (?:on|from|for|this|next|today|tonight|tomorrow|with|at|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d|\$)|[?!,]|$)/iu);
  if (location) {
    const city = location[1].replace(/^.*\b(?:in|near|visiting|to) /i, '').trim();
    const suffix = city.match(/^(.+) ([A-Z]{2})$/);
    const code = stateSlugToCode(location[2] || suffix?.[2]);
    const place = code && !location[2] ? suffix[1] : city;
    if (cityName.test(place) && !/^me$/i.test(place)) result.tripCity = place;
    if (code) result.selectedState = code;
  }
  const day = result.selectedState ? isoDateInTimeZone(now, US_STATE_TIME_ZONES[result.selectedState]) : viewerTodayIso(now);
  const dates = text.match(/\b\d{4}-\d\d-\d\d\b/g);
  const weekdays = text.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi);
  const weekday = weekdays?.[0];
  if (dates) {
    result.tripFrom = dates[0];
    result.tripTo = dates[1] || dates[0];
  } else if (/\bweekend\b/i.test(text)) {
    const today = weekdayOfIsoDate(day);
    let start = nextIsoDateForWeekday('Friday', day);
    if (today === 'Saturday' || today === 'Sunday') {
      start = addDaysToIsoDate(day, today === 'Saturday' ? -1 : -2);
    }
    if (/\bnext weekend\b/i.test(text)) start = addDaysToIsoDate(start, 7);
    result.tripFrom = start < day ? day : start;
    result.tripTo = addDaysToIsoDate(start, 2);
  } else if (weekday || /\b(today|tonight|tomorrow)\b/i.test(text)) {
    const date = weekday ? nextIsoDateForWeekday(weekday, day) : addDaysToIsoDate(day, /\btomorrow\b/i.test(text) ? 1 : 0);
    result.tripFrom = date;
    result.tripTo = weekdays?.[1] ? nextIsoDateForWeekday(weekdays[1], date) : date;
  }
  const gameText = result.tripCity ? text.replace(result.tripCity, '') : text;
  if (/\b(?:plo|omaha)\b/i.test(gameText)) result.gameType = 'plo';
  else if (/\b(?:nlhe?|hold[ ’']?em)\b/i.test(text)) result.gameType = 'nlh';
  else if (/\b(?:mixed|horse)\b/i.test(text)) result.gameType = 'mixed';
  if (/\b(?:tournaments?|tourneys?)\b/i.test(text)) result.format = 'tournament';
  else if (/\bcash\b/i.test(text)) result.format = 'cash';
  const pair = tripStakeKey(text);
  if (pair) result.tripStakes = pair;
  if (/\bopen seats?\b/i.test(text)) result.open = true;
  if (/\bbeginners?\b/i.test(text)) result.beginners = true;
  return result;
}

export function validTrip(filters) {
  return typeof filters?.tripCity === 'string' && (filters.tripCity === '' || cityName.test(filters.tripCity))
    && (filters.selectedState === 'all' || typeof filters.selectedState === 'string' && Object.hasOwn(US_STATES_BY_CODE, filters.selectedState))
    && typeof filters.tripFrom === 'string' && typeof filters.tripTo === 'string'
    && ((filters.tripFrom === '' && filters.tripTo === '') ||
      (isIsoCalendarDate(filters.tripFrom) && isIsoCalendarDate(filters.tripTo) && filters.tripFrom <= filters.tripTo))
    && ['all', 'nlh', 'plo', 'mixed'].includes(filters.gameType)
    && ['all', 'cash', 'tournament'].includes(filters.format)
    && (filters.tripStakes === '' || (typeof filters.tripStakes === 'string' && tripStakeKey(filters.tripStakes) === filters.tripStakes));
}

export function tripOccurrence(event, group, filters) {
  if (filters.tripFrom && (event.scheduled_date < filters.tripFrom || event.scheduled_date > filters.tripTo)) return false;
  if (filters.format !== 'all' && event.format !== filters.format) return false;
  if (filters.tripStakes && tripStakeKey(event.stakes || group.default_stakes) !== filters.tripStakes) return false;
  const variant = String(event.game_type || group.default_game_type || '').toLowerCase();
  if (filters.gameType === 'nlh') return /^(nlhe?|(?:no.limit )?(?:texas )?hold[ ’']?em)$/.test(variant);
  if (filters.gameType === 'plo') return /^(plo|pot.limit omaha|omaha)/.test(variant);
  if (filters.gameType === 'mixed') return /^(mixed|horse|dealer)/.test(variant);
  return true;
}
