/**
 * Schedule Intelligence helpers for Poker Near Me:
 * 1) Major US holiday warnings on recurring daily tournaments.
 * 2) Active festival/series overlap detection for a venue.
 * 3) "Open For Late Reg Right Now" live countdown calculation.
 */

export function detectHolidayScheduleWarning(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const month = d.getUTCMonth() + 1; // 1-12
  const day = d.getUTCDate();
  const dow = d.getUTCDay(); // 0=Sun..6=Sat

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

export function detectActiveSeriesConflict(venueId, seriesList = [], dateInput = new Date()) {
  if (venueId == null || !Array.isArray(seriesList) || seriesList.length === 0) return null;
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const isoDay = d.toISOString().slice(0, 10);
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
    const levels = Number(tournament.late_reg_levels || 0);
    const levelMins = Number(tournament.level_duration_minutes || 20);
    if (levels > 0 && levelMins > 0) lateRegMins = levels * levelMins;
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
