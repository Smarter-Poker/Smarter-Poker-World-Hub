/**
 * Intent-Based Weekend Schedule Utilities
 *
 * The Friday, Saturday and Sunday dates of the current or upcoming weekend,
 * read in one time zone. A browser passes the VIEWER's zone; the server
 * renders with the platform zone (PNM_DEFAULT_TIME_ZONE, pnmToday.mjs) and
 * the page corrects to the viewer's clock after hydration. All arithmetic is
 * on calendar-date strings, so neither the server's zone nor DST can move a
 * date.
 */
import {
  PNM_DEFAULT_TIME_ZONE,
  WEEKDAY_NAMES,
  addDaysToIsoDate,
  isoDateInTimeZone,
  weekdayOfIsoDate,
} from './pnmToday.mjs';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parts(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return { year: y, month: MONTH_NAMES[m - 1], day: d };
}

/**
 * Get the Friday, Saturday, and Sunday dates for the upcoming/active weekend.
 * If today is Friday, Saturday, or Sunday, it returns the active weekend.
 * If today is Monday through Thursday, it returns the upcoming weekend starting this Friday.
 *
 * @param {Date|string|number} [referenceTime]
 * @param {string} [timeZone=PNM_DEFAULT_TIME_ZONE]
 * @returns {{
 *   friday: string,
 *   saturday: string,
 *   sunday: string,
 *   dates: string[],
 *   referenceDay: string,
 *   isCurrentlyWeekend: boolean,
 *   weekendRangeLabel: string
 * }}
 */
export function getWeekendDates(referenceTime = new Date(), timeZone = PNM_DEFAULT_TIME_ZONE) {
  const dateObj = referenceTime instanceof Date ? referenceTime : new Date(referenceTime);
  const today = isoDateInTimeZone(dateObj, timeZone) || isoDateInTimeZone(dateObj, PNM_DEFAULT_TIME_ZONE);
  const dayName = weekdayOfIsoDate(today);
  const dayOfWeek = WEEKDAY_NAMES.indexOf(dayName); // 0 = Sun ... 5 = Fri, 6 = Sat

  // Sun -> back 2, Sat -> back 1, Fri -> 0, Mon-Thu -> forward to Friday.
  const diffToFriday = dayOfWeek === 0 ? -2 : dayOfWeek === 6 ? -1 : 5 - dayOfWeek;

  const friYMD = addDaysToIsoDate(today, diffToFriday);
  const satYMD = addDaysToIsoDate(friYMD, 1);
  const sunYMD = addDaysToIsoDate(friYMD, 2);

  const fri = parts(friYMD);
  const sun = parts(sunYMD);
  const weekendRangeLabel = fri.month === sun.month
    ? `${fri.month} ${fri.day} – ${sun.day}, ${sun.year}`
    : `${fri.month} ${fri.day} – ${sun.month} ${sun.day}, ${sun.year}`;

  return {
    friday: friYMD,
    saturday: satYMD,
    sunday: sunYMD,
    dates: [friYMD, satYMD, sunYMD],
    referenceDay: dayName,
    isCurrentlyWeekend: dayOfWeek === 5 || dayOfWeek === 6 || dayOfWeek === 0,
    weekendRangeLabel,
  };
}
