/**
 * Chicago week bounds for owner operations. A week starts Monday 00:00
 * America/Chicago and ends the next Monday 00:00.
 */
import { chicagoClock } from './engine/chicagoSchedule.mjs';

function chicagoWeekdayShort(ms) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', weekday: 'short',
  }).format(new Date(ms));
}

function chicagoHour(ms) {
  return Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', hour: 'numeric', hourCycle: 'h23',
  }).format(new Date(ms)));
}

function chicagoYmd(ms) {
  const clock = chicagoClock(new Date(ms));
  return `${clock.year}-${String(clock.month).padStart(2, '0')}-${String(clock.day).padStart(2, '0')}`;
}

function chicagoMidnightUtc(ymd) {
  for (const offset of ['-06:00', '-05:00']) {
    const ms = Date.parse(`${ymd}T00:00:00${offset}`);
    if (chicagoYmd(ms) === ymd && chicagoHour(ms) === 0) return ms;
  }
  return Date.parse(`${ymd}T06:00:00.000Z`);
}

function addChicagoDays(ymd, days) {
  const noon = Date.parse(`${ymd}T12:00:00.000Z`) + days * 86_400_000;
  return chicagoYmd(noon);
}

export function chicagoWeekStartYmd(value = Date.now()) {
  const ms = typeof value === 'number' ? value : Date.parse(value || '');
  if (!Number.isFinite(ms)) return '';
  let ymd = chicagoYmd(ms);
  for (let i = 0; i < 7; i += 1) {
    const noon = chicagoMidnightUtc(ymd) + 12 * 3_600_000;
    if (chicagoWeekdayShort(noon) === 'Mon') return ymd;
    ymd = addChicagoDays(ymd, -1);
  }
  return '';
}

export function weekBounds(weekStart) {
  const ymd = String(weekStart || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  if (chicagoWeekStartYmd(chicagoMidnightUtc(ymd) + 12 * 3_600_000) !== ymd) return null;
  const start = chicagoMidnightUtc(ymd);
  const end = chicagoMidnightUtc(addChicagoDays(ymd, 7));
  return { start, end, weekStart: ymd };
}

export function previousChicagoWeekStart(now = Date.now()) {
  const thisMonday = chicagoWeekStartYmd(now);
  if (!thisMonday) return '';
  return addChicagoDays(thisMonday, -7);
}

export function rowsInWeek(rows, weekStart, field = 'created_at') {
  const bounds = weekBounds(weekStart);
  if (!bounds) return [];
  return (Array.isArray(rows) ? rows : []).filter((row) => {
    const ms = Date.parse(row?.[field] || '');
    return Number.isFinite(ms) && ms >= bounds.start && ms < bounds.end;
  });
}

export function isChicagoMonday(now = new Date()) {
  return chicagoWeekdayShort(now instanceof Date ? now.getTime() : Date.parse(now)) === 'Mon';
}

export function yearBounds(year) {
  const y = Number(year);
  if (!Number.isInteger(y) || y < 2020 || y > 2100) return null;
  return {
    start: chicagoMidnightUtc(`${y}-01-01`),
    end: chicagoMidnightUtc(`${y + 1}-01-01`),
    year: y,
  };
}

export function rowsInYear(rows, year, field = 'created_at') {
  const bounds = yearBounds(year);
  if (!bounds) return [];
  return (Array.isArray(rows) ? rows : []).filter((row) => {
    const ms = Date.parse(row?.[field] || '');
    return Number.isFinite(ms) && ms >= bounds.start && ms < bounds.end;
  });
}
