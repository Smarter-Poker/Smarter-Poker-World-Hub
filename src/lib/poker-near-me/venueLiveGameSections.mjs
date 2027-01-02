/**
 * WHAT THE VENUE PAGE MAY SAY ABOUT A ROOM'S GAMES RIGHT NOW (2026-12-01).
 *
 * /api/poker/live-tables returns one entry per room (venue_live_tables keyed
 * by bravo_slug, 'pa-' + the PokerAtlas slug for catalog rows). Each game says
 * what kind of evidence it is:
 *
 *   observation_kind 'observed'  a live table count read from the room's feed
 *   observation_kind 'estimated' a modeled count, never a live reading
 *   observation_kind 'catalog'   PokerAtlas lists the game; no table count
 *
 * and live_count_known / is_stale say whether a count is current. The page
 * used to show only one kind at a time: a room with one observed game hid
 * every catalog game, and a catalog-only room was headed "Cash Games
 * Offered" beside a hero that could read "Live Tables Reported". The page now
 * shows each kind in its own block with its own words and its own clock:
 *
 *   Running Now      observed, current, at least one table
 *   Waiting List     observed, current, no table yet but players waiting
 *   Estimated        modeled, current, at least one table (labelled modeled)
 *   Games Spread     catalog rows (and any game with no current count) that
 *                    are not already in a block above; never a table count
 *
 * Pure: no imports.
 */

function current(game) {
  return game && game.live_count_known !== false && game.is_stale !== true;
}

function key(game) {
  return String(game?.game || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function newest(games, pick = (g) => g.scraped_at) {
  let best = null;
  for (const game of games) {
    const ms = Date.parse(String(pick(game) || ''));
    if (Number.isFinite(ms) && (best === null || ms > best)) best = ms;
  }
  return best === null ? null : new Date(best).toISOString();
}

export function venueLiveGameSections(entry) {
  const games = Array.isArray(entry?.games) ? entry.games.filter((g) => g && typeof g.game === 'string' && g.game.trim()) : [];
  const observed = games.filter((g) => g.observation_kind === 'observed' && !g.is_simulated && current(g));
  const estimated = games.filter((g) => (g.observation_kind === 'estimated' || g.is_simulated) && current(g));

  const running = observed
    .filter((g) => (Number(g.tables_running) || 0) > 0)
    .map((g) => ({ game: g.game.trim(), tables: Number(g.tables_running) || 0, waiting: Number(g.players_waiting) || 0 }));
  const waitlist = observed
    .filter((g) => !(Number(g.tables_running) > 0) && (Number(g.players_waiting) || 0) > 0)
    .map((g) => ({ game: g.game.trim(), waiting: Number(g.players_waiting) || 0 }));
  const modeled = estimated
    .filter((g) => (Number(g.tables_running) || 0) > 0)
    .map((g) => ({ game: g.game.trim(), tables: Number(g.tables_running) || 0 }));

  const shown = new Set([...running, ...waitlist, ...modeled].map(key));
  const spreadSeen = new Set();
  const spread = [];
  for (const g of games) {
    // A game estimated at no tables right now is still a game the room spreads.
    if (g.observation_kind !== 'catalog' && !estimated.includes(g)) continue;
    const k = key(g);
    if (!k || shown.has(k) || spreadSeen.has(k)) continue;
    spreadSeen.add(k);
    spread.push({ game: g.game.trim(), buyin: g.buyin || null, runs: g.runs || null });
  }

  const catalogGames = games.filter((g) => g.observation_kind === 'catalog');
  return {
    running,
    waitlist,
    tablesRunning: running.reduce((sum, g) => sum + g.tables, 0),
    observedCheckedAt: newest(observed),
    // Who counted. The page said Bravo for a room that reports on its own site (2027-01-02).
    observedSource: { operator: "The Room's Own Page", bravo: 'Bravo Poker Live' }[observed[0]?.source] || 'The Room',
    estimated: modeled,
    tablesEstimated: modeled.reduce((sum, g) => sum + g.tables, 0),
    estimatedCheckedAt: newest(estimated),
    // An estimate of none at this hour is an answer, and the rest of the day still shows.
    hasEstimate: estimated.length > 0,
    spread,
    spreadCheckedAt: entry?.last_catalog_updated || newest(catalogGames),
    isEmpty: running.length === 0 && waitlist.length === 0 && modeled.length === 0 && spread.length === 0,
  };
}

/**
 * The room's three steadiest stakes, as it lists them. Where it lists none, the games this same page
 * shows further down, so the two never disagree.
 */
export function stakesLine(stakes, entry = null) {
  const clean = (list) => list.map((stake) => String(stake || '').trim()).filter((stake) => /[a-z]{2}/i.test(stake));
  let listed = clean(Array.isArray(stakes) ? stakes : []);
  if (!listed.length && entry) {
    const live = venueLiveGameSections(entry);
    const short = new Map(entry.games.map((game) => [String(game?.game || '').trim(), game?.canonical?.canonicalLabel]));
    listed = clean([...live.running, ...live.estimated, ...live.spread].map((row) => short.get(row.game)))
      .filter((game) => /^\$\d+\/\$\d+ /.test(game));
  }
  const split = listed.map((stake) => stake.match(/^(\S+)\s+(.+)$/) || [stake, stake, '']);
  // "$1/$3, $2/$5 NLH" says it once. Long names give up a stake, not the first screen.
  const line = (shown) => shown.map(([, size, game], index) => (game && game !== shown[index + 1]?.[2] ? `${size} ${game}` : size)).join(', ');
  let count = Math.min(3, split.length);
  while (count > 1 && line(split.slice(0, count)).length > 42) count -= 1;
  const more = listed.length - count;
  return { value: line(split.slice(0, count)) || 'Ask The Room', note: more > 0 ? `And ${more} More Below` : listed.length ? 'Cash Games' : 'None Listed' };
}
