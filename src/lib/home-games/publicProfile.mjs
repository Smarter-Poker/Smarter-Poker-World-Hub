// What a host wrote that the public Home Game page may show (2026-12-30).
//
// commander_home_groups.settings is host-editable JSON, not a public schema: it
// also holds the calendar anchors and whatever a later feature stores there. The
// page API stopped returning it whole on 2026-08-14 and nothing replaced it, so
// the house rules, tables and tournaments sections of the page have been empty
// since. This is the named projection: only the fields below leave the server,
// each with its type checked, and any text naming a street address, map link or
// coordinate is dropped. Never return `settings` itself.
import { locationProblem } from './memberPrivacy.mjs';
import { normalizeHouseRules } from './powerPack.mjs';

const MAX_ROWS = 20;
const text = (value, max = 120) => {
  const clean = typeof value === 'string' ? value.trim() : '';
  return clean && clean.length <= max && !locationProblem(clean) ? clean : null;
};
const amount = (value) => {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value;
  return Number.isFinite(number) && number > 0 && number <= 1000000 ? number : null;
};
const rows = (value) => (Array.isArray(value) ? value : []).filter((row) => row && typeof row === 'object').slice(0, MAX_ROWS);

export function publicProfileSettings(settings, now = Date.now()) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return {};
  const out = {};
  // normalizeHouseRules keeps known switches and presets only, never free text.
  if (settings.house_rules && typeof settings.house_rules === 'object' && !Array.isArray(settings.house_rules)) {
    out.house_rules = normalizeHouseRules(settings.house_rules);
  }
  const summary = text(settings.schedule_summary, 200);
  if (summary) out.schedule_summary = summary;
  const tables = rows(settings.tables)
    .map((row) => ({ game_type: text(row.game_type, 40), stakes: text(row.stakes, 40) }))
    .filter((row) => row.game_type || row.stakes);
  if (tables.length) out.tables = tables;
  // A dated one-off that is over is not part of the regular schedule.
  const yesterday = new Date(now - 86400000).toISOString().slice(0, 10);
  const tournaments = rows(settings.tournaments)
    .filter((row) => row.recurring === true || !row.scheduled_date || String(row.scheduled_date) >= yesterday)
    .map((row) => ({ name: text(row.name), day: text(row.day, 20),
      scheduled_time: text(row.scheduled_time || row.time, 20), buy_in: amount(row.buy_in) }))
    .filter((row) => row.name);
  if (tournaments.length) out.tournaments = tournaments;
  return out;
}

/** Fewer reviewers than this and the average says more about one person than the game. */
export const RATING_MINIMUM_REVIEWERS = 3;

/** { average, count } from visible reviews by enough different players, else null. */
export function publicRatingSummary(reviews) {
  const visible = (Array.isArray(reviews) ? reviews : [])
    .filter((row) => row && row.is_hidden !== true && Number.isFinite(Number(row.rating)) && Number(row.rating) >= 1 && Number(row.rating) <= 5);
  if (new Set(visible.map((row) => row.reviewer_id).filter(Boolean)).size < RATING_MINIMUM_REVIEWERS) return null;
  const total = visible.reduce((sum, row) => sum + Number(row.rating), 0);
  return { count: visible.length, average: Math.round((total / visible.length) * 10) / 10 };
}
