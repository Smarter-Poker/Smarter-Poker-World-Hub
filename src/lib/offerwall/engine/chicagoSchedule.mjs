/**
 * Daily Micro Task catalog refresh runs at 4:00 AM America/Chicago.
 * Open Claw fires at 09:07 and 10:07 UTC so one of those instants is 4 AM
 * in Chicago under both CST and CDT. The other fire is a no-op.
 */

export const MICRO_TASK_SYNC_CHICAGO_HOUR = 4;
export const MICRO_TASK_SYNC_UTC_HOURS = Object.freeze([9, 10]);
export const MICRO_TASK_SYNC_UTC_MINUTE = 7;

export function chicagoClock(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const read = (type) => Number(parts.find((part) => part.type === type)?.value);
  return {
    hour: read('hour'),
    minute: read('minute'),
    year: read('year'),
    month: read('month'),
    day: read('day'),
  };
}

export function isChicagoDailySyncWindow(now = new Date()) {
  return chicagoClock(now).hour === MICRO_TASK_SYNC_CHICAGO_HOUR;
}
