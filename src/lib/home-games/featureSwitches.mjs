// Home Games feature switches (2026-12-18).
//
// One row per feature in public.hg_feature_switches. Staff pause a feature from
// the Home Game Operations page without a release; the database refuses Fill My
// Game sends itself (hg_smart_fill), and the routes and screens below read the
// same rows. Every key here must be in the table's CHECK list, and every key
// must have a reader: __tests__/home-game-feature-switches.law.test.mjs.
//
// A switch can only ever PAUSE what it names. A missing row, or a read that
// fails, counts as on, so an outage of this table never takes a feature down.
export const FEATURE_SWITCHES = Object.freeze({
  fill_my_game: 'Fill My Game',
  open_seats_nearby: 'Open Seats Nearby',
  stream_the_room: 'Stream The Room',
  alert_email_fallback: 'Urgent Alert Email Fallback',
  // 2026-12-18: an emergency brake on growth. Games already scheduled keep running.
  new_groups: 'New Groups',
  joins: 'Join Requests',
  // 2026-12-22: saving and opening searches keeps working; only the alerts stop.
  saved_search_alerts: 'Saved Search Alerts',
});
export const FEATURE_PAUSED = 'FEATURE_PAUSED';

export function switchesFromRows(rows) {
  const out = Object.fromEntries(Object.keys(FEATURE_SWITCHES).map((k) => [k, true]));
  if (!Array.isArray(rows)) return out;
  for (const row of rows) if (row && Object.hasOwn(out, row.key) && row.enabled === false) out[row.key] = false;
  return out;
}

export async function readFeatureSwitches(db) {
  try {
    const { data, error } = await db.from('hg_feature_switches').select('key, enabled');
    if (error) return { switches: switchesFromRows(null), read: false };
    return { switches: switchesFromRows(data), read: true };
  } catch {
    return { switches: switchesFromRows(null), read: false };
  }
}

export async function featureOn(db, key) {
  if (!Object.hasOwn(FEATURE_SWITCHES, key)) throw new Error(`Unknown Home Games Switch: ${key}`);
  return (await readFeatureSwitches(db)).switches[key];
}

export function pausedMessage(key) {
  return `${FEATURE_SWITCHES[key] || 'This Feature'} Is Paused Right Now. Try Again Later.`;
}
