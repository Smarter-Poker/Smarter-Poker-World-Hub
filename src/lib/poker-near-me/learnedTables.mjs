/**
 * A room's estimate corrected by the people in it. Each report is compared with what the
 * estimate said for that game at that hour; when enough different players agree the room runs
 * busier or quieter than its listing suggests, its estimate moves with them.
 *
 * No one player can move a room: five matching reports from three players are needed, at most
 * three from one player count, and the estimate is never more than doubled or halved. When
 * they say it is out by more than three times, the listing is wrong and no number is shown.
 */
import { usualTablesByGame } from './usualTables.mjs';

export const LEARN_DAYS = 90;
const NEED_REPORTS = 5;
const NEED_PLAYERS = 3;
const MOST_PER_PLAYER = 3;
const HOPELESS = 3;
const named = (name) => String(name || '').toLowerCase().replace(/\$/g, '').replace(/\s+/g, ' ').trim();

/** What one room's reports say: { scale, reports, players }, or null when there are too few. Scale 0 means do not estimate. */
export function learnedScale(reports, games, room) {
  const byPlayer = new Map();
  let said = 0;
  let guessed = 0;
  let used = 0;
  for (const report of reports) {
    const mine = byPlayer.get(report.user_id) || 0;
    const at = Date.parse(report.created_at);
    const index = games.findIndex((game) => named(game.game_name ?? game.game) === named(`${report.stakes} ${report.game_type}`));
    if (!report.user_id || mine >= MOST_PER_PLAYER || index < 0 || !(at > 0) || !(report.table_count > 0)) continue;
    const guess = usualTablesByGame(games, { ...room, usual_scale: undefined }, at)[index];
    if (guess === null) continue;
    byPlayer.set(report.user_id, mine + 1);
    said += report.table_count;
    guessed += Math.max(guess, 0.5);
    used += 1;
  }
  if (used < NEED_REPORTS || byPlayer.size < NEED_PLAYERS) return null;
  const ratio = said / guessed;
  const scale = ratio > HOPELESS || ratio < 1 / HOPELESS ? 0 : Math.round(Math.min(2, Math.max(0.5, ratio)) * 100) / 100;
  return { scale, reports: used, players: byPlayer.size };
}

/** { [venue id]: scale } for every room with enough reports. */
export function learnedScales(reports, rows, roomOf) {
  const wanted = new Set(reports.map((report) => String(report.venue_id)));
  const games = new Map();
  for (const row of wanted.size ? rows : []) {
    const room = roomOf(row);
    if (!room || !wanted.has(String(room.id))) continue;
    if (!games.has(String(room.id))) games.set(String(room.id), { room, list: [] });
    games.get(String(room.id)).list.push(row);
  }
  const scales = {};
  for (const [id, { room, list }] of games) {
    const learned = learnedScale(reports.filter((report) => String(report.venue_id) === id), list, room);
    if (learned) scales[id] = learned.scale;
  }
  return scales;
}
