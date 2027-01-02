/**
 * Yesterday's game listings, kept for the day the one place they come from goes quiet.
 *
 * Every table estimate starts from a room's listed games, and those rows live for 24 hours. On
 * 2026-12-26 a program stopped and every room read "Live Count Unknown" for six days. With this,
 * a listing that stops being read keeps working from its last good copy, for a month at most.
 */
const KEY = 'pnm_listings_backup';
const DAY_MS = 24 * 60 * 60 * 1000;
export const KEEP_DAYS = 30;
/** About a third of a normal day (408 rooms, 3,168 games on 2027-01-02). Fewer is a broken read. */
export const ENOUGH = { rooms: 200, games: 1200 };

const roomsIn = (rows) => new Set(rows.map((row) => row.bravo_slug)).size;
export const isEnough = (rows) => rows.length >= ENOUGH.games && roomsIn(rows) >= ENOUGH.rooms;

const COLUMNS = 'bravo_slug, venue_name, game_name, buyin_range, runs_schedule, source';

/**
 * Once a day, from a job that runs every few minutes. It asks once an hour whether today's copy is
 * there, so a missed run or a thin read is made good within the hour. A thin read never replaces a good copy.
 */
export async function keepListings(sb, { nowMs = Date.now() } = {}) {
  const clock = new Date(nowMs);
  if (clock.getUTCMinutes() < 10 || clock.getUTCMinutes() >= 15) return { skipped: true };
  const { data: copy, error: copyError } = await sb.from('scraper_watchdog_state').select('updated_at').eq('key', KEY).maybeSingle();
  if (copyError) throw new Error(`listings copy: ${copyError.message}`);
  if (copy && nowMs - Date.parse(copy.updated_at) < 23 * 60 * 60 * 1000) return { skipped: true };
  const rows = [];
  for (let page = 0; page < 12; page += 1) {
    const { data, error } = await sb.from('venue_live_tables').select(COLUMNS)
      .eq('observation_kind', 'catalog').gte('scrape_timestamp', new Date(nowMs - 6 * 60 * 60 * 1000).toISOString())
      .order('id', { ascending: true }).range(page * 1000, page * 1000 + 999);
    if (error) throw new Error(`listings copy: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  if (!isEnough(rows)) return { kept: 0, read: rows.length };
  const value = JSON.stringify({ saved_at: clock.toISOString(), rows: rows.map((row) => [row.bravo_slug, row.venue_name, row.game_name, row.buyin_range, row.runs_schedule, row.source]) });
  const { error } = await sb.from('scraper_watchdog_state').upsert({ key: KEY, value, updated_at: clock.toISOString() }, { onConflict: 'key' });
  if (error) throw new Error(`listings copy: ${error.message}`);
  return { kept: rows.length };
}

/** The saved copy as listing rows, each dated when it was really read; [] when there is none worth using. */
export function listingRows(value, nowMs = Date.now()) {
  try {
    const { saved_at: savedAt, rows } = JSON.parse(value);
    const age = nowMs - Date.parse(savedAt);
    if (!(age >= 0 && age <= KEEP_DAYS * DAY_MS) || !Array.isArray(rows)) return [];
    return rows.map(([slug, name, game, buyin, runs, source], index) => ({
      id: `saved-${index}`, bravo_slug: slug, venue_name: name, game_name: game, buyin_range: buyin, runs_schedule: runs, source,
      tables_running: null, players_waiting: null, scrape_timestamp: savedAt, scrape_batch_id: `saved-${savedAt}`,
      data_quality: 'catalog_verified', observation_kind: 'catalog',
    }));
  } catch { return []; }
}

let held = { at: 0, rows: [] };
/**
 * Fresh rows while the source is alive; once it is not, the copy stands in for every room the
 * fresh ones miss. `only` is the one room or search a request asked for: an empty answer there
 * says nothing about the source, so the whole list is counted first.
 */
export async function withSavedListings(sb, fresh, { nowMs = Date.now(), since, only = null } = {}) {
  if (only) {
    if (fresh.length) return { rows: fresh, saved: false };
    const { count, error } = await sb.from('venue_live_tables').select('id', { count: 'exact', head: true }).eq('observation_kind', 'catalog').gte('scrape_timestamp', since);
    if (error || count >= ENOUGH.games) return { rows: fresh, saved: false };
  } else if (isEnough(fresh.filter((row) => row.observation_kind === 'catalog'))) return { rows: fresh, saved: false };
  if (nowMs - held.at > 5 * 60 * 1000) {
    const { data, error } = await sb.from('scraper_watchdog_state').select('value').eq('key', KEY).maybeSingle();
    held = { at: nowMs, rows: error ? held.rows : listingRows(data?.value, nowMs) };
  }
  const have = new Set(fresh.map((row) => row.bravo_slug));
  const added = held.rows.filter((row) => !have.has(row.bravo_slug) && (!only || only(row)));
  return { rows: [...fresh, ...added], saved: added.length > 0 };
}
