/**
 * Poker Room Schedule Intelligence Helpers:
 * - Holiday schedule warnings (Thanksgiving, Christmas, New Year's, July 4th)
 * - Active tournament series conflict detection on venue detail pages
 * - Live late-registration countdown calculation
 */

function resolveCalendarParts(dateInput = new Date(), timeZone = null) {
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    const [y, m, day] = dateInput.trim().split('-').map(Number);
    const utcDate = new Date(Date.UTC(y, m - 1, day, 12, 0, 0));
    if (Number.isNaN(utcDate.getTime())) return null;
    return {
      year: y,
      month: m,
      day,
      dow: utcDate.getUTCDay(),
      isoDay: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    };
  }
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;

  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        weekday: 'short',
      }).formatToParts(d);
      const get = (type) => parts.find((p) => p.type === type)?.value || '';
      const year = Number(get('year'));
      const month = Number(get('month'));
      const day = Number(get('day'));
      const wkMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
      const dow = wkMap[get('weekday')] ?? d.getDay();
      if (year && month && day) {
        return {
          year,
          month,
          day,
          dow,
          isoDay: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        };
      }
    } catch {
      // Fall through to local calendar date
    }
  }

  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const day = d.getDate();
  return {
    year,
    month,
    day,
    dow: d.getDay(),
    isoDay: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

export function detectHolidayScheduleWarning(dateInput = new Date(), timeZone = null) {
  const parts = resolveCalendarParts(dateInput, timeZone);
  if (!parts) return null;
  const { month, day, dow } = parts;

  if (month === 1 && day === 1) return { holiday: "New Year's Day", message: "Holiday Schedule Possible: Verify Regular Daily Hours With Floor." };
  if (month === 7 && day === 4) return { holiday: 'Independence Day', message: 'Holiday Schedule Possible: Verify Regular Daily Hours With Floor.' };
  if (month === 12 && (day === 24 || day === 25)) return { holiday: 'Christmas', message: 'Holiday Schedule Possible: Verify Regular Daily Hours With Floor.' };
  if (month === 12 && day === 31) return { holiday: "New Year's Eve", message: "Holiday Schedule Possible: Verify Regular Daily Hours With Floor." };
  // US Thanksgiving: 4th Thursday of November (day 22..28, dow === 4)
  if (month === 11 && dow === 4 && day >= 22 && day <= 28) {
    return { holiday: 'Thanksgiving', message: 'Holiday Schedule Possible: Verify Regular Daily Hours With Floor.' };
  }
  return null;
}

export function detectActiveSeriesConflict(venueId, seriesList = [], dateInput = new Date(), timeZone = null) {
  if (venueId == null || !Array.isArray(seriesList) || seriesList.length === 0) return null;
  const parts = resolveCalendarParts(dateInput, timeZone);
  if (!parts) return null;
  const { isoDay } = parts;
  const targetId = String(venueId).trim();

  for (const s of seriesList) {
    if (!s || String(s.venue_id ?? '') !== targetId) continue;
    const start = String(s.start_date || '').slice(0, 10);
    const end = String(s.end_date || start).slice(0, 10);
    if (start && end && isoDay >= start && isoDay <= end) {
      return {
        seriesId: s.id ?? null,
        seriesName: s.series_name || s.name || 'Tournament Series',
        startDate: start,
        endDate: end,
        message: `Active Series Running (${s.series_name || s.name || 'Festival'}): Regular Daily Schedule May Be Modified.`,
      };
    }
  }
  return null;
}

/**
 * Compute remaining late-registration minutes for an event starting at `startIso`
 * with `lateRegMinutes` (or derived from `late_reg_levels * level_duration_minutes`).
 */
export function computeLateRegCountdown(tournament, nowInput = new Date()) {
  if (!tournament || typeof tournament !== 'object') return null;
  const now = nowInput instanceof Date ? nowInput : new Date(nowInput);
  const startRaw = tournament.start_iso || tournament.starts_at || null;
  if (!startRaw || Number.isNaN(now.getTime())) return null;
  const startDate = new Date(startRaw);
  if (Number.isNaN(startDate.getTime())) return null;

  let lateRegMins = Number(tournament.late_reg_minutes || 0);
  if (!Number.isFinite(lateRegMins) || lateRegMins <= 0) {
    const rawLevels = tournament.late_reg_levels;
    const levelMatch = typeof rawLevels === 'string' ? rawLevels.match(/(\d+)/) : null;
    const levels = levelMatch ? Number(levelMatch[1]) : Number(rawLevels || 0);
    const levelMins = Number(tournament.level_duration_minutes || 20);
    if (Number.isFinite(levels) && levels > 0 && Number.isFinite(levelMins) && levelMins > 0) {
      lateRegMins = levels * levelMins;
    }
  }
  if (!Number.isFinite(lateRegMins) || lateRegMins <= 0) return null;

  const regCloseMs = startDate.getTime() + lateRegMins * 60_000;
  const nowMs = now.getTime();
  if (nowMs < startDate.getTime() || nowMs >= regCloseMs) return null;

  const minsRemaining = Math.max(1, Math.ceil((regCloseMs - nowMs) / 60_000));
  const hrs = Math.floor(minsRemaining / 60);
  const rem = minsRemaining % 60;
  const label = hrs > 0 ? `Late Reg Open (${hrs}h ${rem}m Left)` : `Late Reg Open (${minsRemaining}m Left)`;
  return {
    open: true,
    minutesRemaining: minsRemaining,
    closesAt: new Date(regCloseMs).toISOString(),
    label,
  };
}
