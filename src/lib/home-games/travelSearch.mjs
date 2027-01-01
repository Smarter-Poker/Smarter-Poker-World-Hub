import { US_STATES_BY_CODE, STATE_NAME_PATTERN, parsePlace } from './locationUtils.js';
import {
  addDaysToIsoDate, isIsoCalendarDate, isoDateInTimeZone, nextIsoDateForWeekday,
  PNM_DEFAULT_TIME_ZONE, US_STATE_TIME_ZONES, viewerTodayIso, weekdayOfIsoDate,
} from '../poker-near-me/pnmToday.mjs';

const cityName = /^[\p{L}][\p{L} .'’-]{0,59}$/u;
const stakes = /(?:^|\s)\$?(\d{1,5}(?:\.\d{1,2})?)\s*\/\s*\$?(\d{1,5}(?:\.\d{1,2})?)(?=$|[\s,?!])/;
export const tripStakeKey = text => {
  const pair = typeof text === 'string' && text.match(stakes);
  return pair && +pair[1] > 0 && +pair[2] >= +pair[1] ? Number(pair[1]) + '/' + Number(pair[2]) : '';
};

const CITY_STATE = new RegExp(`(?:^|\\d |\\b(?:in|near|visiting|to) )([\\p{L} .'\u2019-]{1,60}?),\\s*([a-z]{2}|${STATE_NAME_PATTERN})\\b`, 'iu');
const CITY_ONLY = /\b(?:in|near|visiting|to) ([\p{L} .'\u2019-]{1,60}?)(?= (?:on|from|for|this|next|today|tonight|tomorrow|with|at|under|below|up to|max|less than|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d|\$)|[?!,]|$)/iu;
// "Texas Hold'em" is a game, not a place.
const NAMED_STATE = new RegExp(`\\b(${STATE_NAME_PATTERN})\\b(?!\\s+hold)`, 'i');
const LEADING_GAME_WORDS = /^(?:(?:plo|nlhe?|cash|mixed|poker|games?|tournaments?|tourneys?|beginners?|tonight|today|tomorrow|(?:texas )?hold[ '\u2019]?em|this weekend) )+/i;
const NOT_A_PLACE = /^(?:me|my|the|a|an|this|next|town|person|today|tonight|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i;
// "$1/$2" after the word is blinds, never a buy-in.
const BUYIN = /\b(?:under|below|up to|less than|max(?:imum)?(?: buy.?in)?(?: of)?)\s+\$?\s?(\d{1,3}(?:,\d{3})+|\d{1,6})(?!\s*\/|[\d,.]\d)|\$?(\d{1,3}(?:,\d{3})+|\d{1,6})\s*(?:max(?:imum)?|or less)\b/i;

/** One-tap nights. Kept by name, so a saved "Tonight" is always tonight. */
export const TRIP_NIGHTS = Object.freeze({ tonight: 'Tonight', tomorrow: 'Tomorrow', weekend: 'This Weekend' });

function nightsFrom(when, day) {
  if (when === 'tonight') return { from: day, to: day };
  if (when === 'tomorrow') { const next = addDaysToIsoDate(day, 1); return { from: next, to: next }; }
  // Friday through Sunday, less the days already gone.
  const today = weekdayOfIsoDate(day);
  const friday = today === 'Saturday' || today === 'Sunday'
    ? addDaysToIsoDate(day, today === 'Saturday' ? -1 : -2) : nextIsoDateForWeekday('Friday', day);
  return { from: friday < day ? day : friday, to: addDaysToIsoDate(friday, 2) };
}

/**
 * The dates a search asks for. A named night is read on the clock of the state
 * searched, or else of the zone it was chosen in, each time it is asked, so
 * the page and the saved search alerts resolve the same dates.
 */
export function tripNights(filters, now = Date.now()) {
  if (!Object.hasOwn(TRIP_NIGHTS, filters?.tripWhen || '')) return { from: filters?.tripFrom || '', to: filters?.tripTo || '' };
  const day = isoDateInTimeZone(now, US_STATE_TIME_ZONES[filters.selectedState] || filters.tripZone)
    || isoDateInTimeZone(now, PNM_DEFAULT_TIME_ZONE);
  return nightsFrom(filters.tripWhen, day);
}

/** The named night a sentence asks for, or '' when it names a date or weekday. */
export function promptNight(input) {
  const text = String(input || '').slice(0, 200);
  if (/\b\d{4}-\d\d-\d\d\b|\bnext weekend\b/i.test(text)) return '';
  if (/\bweekend\b/i.test(text)) return 'weekend';
  if (/\b(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i.test(text)) return '';
  if (/\btomorrow\b/i.test(text)) return 'tomorrow';
  return /\b(?:today|tonight)\b/i.test(text) ? 'tonight' : '';
}

// Keep the raw sentence on the device. The player reviews the fields before
// searching. There is no guess about a missing location or bookable seat.
export function readTravelPrompt(input, now = new Date()) {
  const text = String(input || '').slice(0, 200).trim().replace(/\s+/g, ' ');
  const result = {};
  const location = text.match(CITY_STATE) || text.match(CITY_ONLY);
  if (location) {
    const typed = location[1].replace(/^.*\b(?:in|near|visiting|to) /i, '').replace(LEADING_GAME_WORDS, '').trim();
    const place = parsePlace(location[2] ? typed + ', ' + location[2] : typed);
    if (place) {
      if (place.city) result.tripCity = place.city;
      result.selectedState = place.state;
    } else if (cityName.test(typed) && !NOT_A_PLACE.test(typed)) result.tripCity = typed;
  }
  if (!result.tripCity && !result.selectedState) {
    const named = text.match(NAMED_STATE);
    if (named) result.selectedState = parsePlace(named[1]).state;
  }
  const day = result.selectedState ? isoDateInTimeZone(now, US_STATE_TIME_ZONES[result.selectedState]) : viewerTodayIso(now);
  const dates = text.match(/\b\d{4}-\d\d-\d\d\b/g);
  const weekdays = text.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi);
  const weekday = weekdays?.[0];
  if (dates) {
    result.tripFrom = dates[0];
    result.tripTo = dates[1] || dates[0];
  } else if (/\bweekend\b/i.test(text)) {
    const { from, to } = nightsFrom('weekend', day);
    // Next weekend is the whole Friday to Sunday after this one.
    const later = /\bnext weekend\b/i.test(text);
    result.tripFrom = later ? addDaysToIsoDate(to, 5) : from;
    result.tripTo = later ? addDaysToIsoDate(to, 7) : to;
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
  const budget = text.match(BUYIN);
  if (budget) result.maxBuyin = String(Number((budget[1] || budget[2]).replaceAll(',', '')));
  if (/\bverified hosts?\b/i.test(text)) result.hostVerified = true;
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
