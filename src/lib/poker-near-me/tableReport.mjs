/**
 * "1/3 No Limit Holdem" as the report route wants it: the stakes, and the game. Null for a
 * listing with no stakes in its name, which a player reports with the full form.
 */
export function reportableGame(name) {
  const found = String(name || '').trim().match(/^\$?(\d+(?:\.\d+)?(?:\s*[/-]\s*\$?\d+(?:\.\d+)?)+)\s+(\S.*)$/);
  if (!found) return null;
  const game = found[2].replace(/[^A-Za-z0-9 .,'&+()/-]/g, '').trim().slice(0, 40).trim();
  return game ? { stakes: found[1].replace(/\s+/g, ''), game_type: game } : null;
}

/** The room's own games, each once, most useful first: the ones estimated to be going now. */
export function reportableGames(games, limit = 6) {
  const seen = new Set();
  return (Array.isArray(games) ? games : [])
    .map((game) => ({ name: String(game?.game || '').trim(), tables: Number(game?.tables_running) || 0, report: reportableGame(game?.game) }))
    .filter(({ name, report }) => report && !seen.has(name.toLowerCase()) && seen.add(name.toLowerCase()))
    .sort((a, b) => b.tables - a.tables)
    .slice(0, limit);
}
