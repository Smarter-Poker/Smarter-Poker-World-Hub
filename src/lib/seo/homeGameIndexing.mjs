/**
 * AN EMPTY HOME GAMES STATE PAGE IS NOT INDEXED (2026-11-30).
 *
 * /hub/home-games/in/<state> answers 200 for every US state, so Texas,
 * California and Florida each published an `index, follow` page whose whole
 * body was "No Public Home Games Have Been Listed In Texas Yet" - fifty thin
 * pages competing with the two states that have games. The page stays
 * reachable (it is where a host in that state lists the first game), but it
 * asks to be indexed only when it lists at least one public game, and never
 * while the directory could not be read.
 *
 * League nights, lodge games and senior tables count (2027-01-01).
 *
 * Pure: no imports.
 */
export function isHomeGameStatePageIndexable({ games = [], publicCount = 0, directoryUnavailable = false } = {}) {
  if (directoryUnavailable) return false;
  return (Array.isArray(games) && games.length > 0) || publicCount > 0;
}
