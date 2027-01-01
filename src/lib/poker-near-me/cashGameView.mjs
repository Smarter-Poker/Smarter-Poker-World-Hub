import { matchesCanonicalGameFilter, parseCanonicalCashGame } from './gameTaxonomy.mjs';
import { matchesBlinds } from './localDiscovery.mjs';

export const cashVariants = [
  ['all', 'All Variants'], ['NLH', 'No Limit Hold’em'], ['LHE', 'Limit Hold’em'],
  ['PLO', 'PLO High'], ['PLO8', 'PLO Hi-Lo'], ['BIG_O', 'Big O'], ['LIMIT_OMAHA', 'Limit Omaha'],
  ['MIXED', 'Mixed Games'], ['HORSE', 'HORSE'], ['STUD', 'Stud'], ['STUD8', 'Stud Hi-Lo'],
  ['RAZZ', 'Razz'], ['DRAW', 'Draw'], ['SHORT_DECK', 'Short Deck'], ['bomb', 'Bomb Pots'],
  ['straddle', 'Straddle Listed'], ['OTHER', 'Other Games'],
];

export const cashStatuses = [
  ['all', 'All Listings'], ['running', 'Running Now'], ['seats', 'Open Seats'],
  ['waiting', 'With Waitlist'], ['interest', 'Interest Only'], ['estimated', 'Estimated'],
  ['listed', 'Listings Only'],
];

const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const clean = value => typeof value === 'string' ? value.trim() : '';

// Every status, including a reported zero, belongs to this exact game.
// A fresh catalog refresh is never a replacement for an activity timestamp.
export function cashGameFacts(game, venue, now = Date.now()) {
  const name = clean(game.game);
  const canonical = game.canonical?.family ? game.canonical : parseCanonicalCashGame(name, game.buyin);
  // Bare blind listings carry no evidence for a specific game family.
  const parsed = canonical.stakesLabel && !/[a-z]/i.test(name)
    ? {...canonical, family:'OTHER'} : canonical;
  const estimate = game.is_simulated || ['modeled','modelled','simulated','estimated'].includes(game.observation_kind)
    || game.data_quality === 'modeled_estimate' || venue.data_mode === 'estimated';
  // A listing source never observed a table. It can carry an estimate, which says it is one.
  const catalog = game.observation_kind === 'catalog' || (['pokeratlas','catalog'].includes(game.source) && !(game.is_simulated
    || game.observation_kind === 'estimated'));
  const observed = game.observation_kind === 'observed' ||
    (!game.observation_kind && ['bravo','commander'].includes(game.source));
  const updated = Date.parse(game.scraped_at || venue.last_activity_updated || venue.last_updated || '');
  const fresh = Number.isFinite(updated) && updated <= now && now - updated <= 3 * 3600000;
  const known = fresh && !catalog && !game.is_stale && !venue.is_stale &&
    venue.live_count_known !== false && game.live_count_known !== false &&
    !['none','catalog'].includes(venue.data_mode) && (observed || estimate);
  const tables = known ? count(game.tables_running) : null;
  const waiting = tables !== null && !estimate ? count(game.players_waiting) : null;
  const running = tables > 0 && !estimate;
  const seats = running ? count(game.open_seats) : null;
  const seated = running ? count(game.players_seated) : null;
  const status = tables === null ? 'listed' : estimate ? 'estimated' :
    running ? 'running' : waiting > 0 ? 'interest' : 'inactive';
  const buyin = clean(game.buyin);
  const label = parsed.family === 'OTHER' || parsed.isStraddle || /\b(?:rock|[456]\s*card)\b/i.test(name)
    ? name : parsed.canonicalLabel || name;
  return { parsed, label, status, tables, waiting, seats, seated, updated,
    buyin: /^\$?\d+(?:\.\d+)?\s*\/\s*\$?\d+(?:\.\d+)?$/.test(buyin) ? '' : buyin,
    schedule: clean(game.runs) };
}

function matchesCashRow(row, filters) {
  const { gameType, stakes, variant, status } = filters;
  const { parsed, seats, waiting } = row.facts;
  if (gameType && !matchesCanonicalGameFilter(parsed, gameType)) return false;
  if (variant && variant !== 'all' && !(variant === 'bomb' ? parsed.isBombPot :
    variant === 'straddle' ? /\b(straddle|rock)\b/i.test(row.game) : parsed.family === variant)) return false;
  if (status && status !== 'all' && !(status === 'seats' ? seats > 0 :
    status === 'waiting' ? waiting > 0 && row.facts.status === 'running' : row.facts.status === status)) return false;
  if (!stakes || stakes === 'any' || stakes === 'all') return true;
  // A buy-in range such as $100-$500 is never a blind level.
  const pair = parsed.stakesLabel || row.stakes || (!row.facts.buyin && row.buyin);
  if (!String(stakes).includes('/')) return parsed.smallBlind != null && parsed.smallBlind >= Number(stakes);
  return matchesBlinds(pair, stakes);
}

const rank = { running:0, interest:1, estimated:2, listed:3, inactive:4 };
export function cashRoomView(venue, filters = {}, now = Date.now()) {
  const scope = {gameType:'all', stakes:'any', variant:'all', status:'all', ...filters};
  const games = [];
  let lastActivity = null;
  let observed = 0, estimated = 0, live = false, modeled = false, wait = 0, hasUnknownWait = false;
  for (const game of venue.games || []) {
    if (!clean(game?.game)) continue;
    const facts = cashGameFacts(game,venue,now);
    const row = {...game, facts, tables_running:facts.tables, players_waiting:facts.waiting,
      players_seated:facts.seated, open_seats:facts.seats, live_count_known:facts.tables !== null};
    if (!matchesCashRow(row,scope)) continue;
    games.push(row);
    if (facts.tables === null) continue;
    lastActivity = Math.max(lastActivity ?? 0, facts.updated);
    if (facts.status === 'estimated') {
      modeled = true;
      estimated += facts.tables;
    } else {
      live = true;
      observed += facts.tables;
      if (facts.waiting == null) hasUnknownWait = true;
      else wait += facts.waiting;
    }
  }
  if (!games.length && (scope.gameType !== 'all' || scope.stakes !== 'any' ||
    scope.variant !== 'all' || scope.status !== 'all')) return null;
  games.sort((a,b) => rank[a.facts.status] - rank[b.facts.status] ||
    b.facts.tables - a.facts.tables || b.facts.waiting - a.facts.waiting);
  const total = live || modeled ? observed + estimated : null;
  const mode = live ? (modeled ? 'mixed' : 'live') : modeled ? 'estimated' :
    games.some(g => g.observation_kind === 'catalog' || ['pokeratlas','catalog'].includes(g.source)) ? 'catalog' : 'none';
  const totalWait = live && !hasUnknownWait ? wait : null;
  return {...venue, games, totalTables:total, totalWait,
    last_updated:lastActivity ? new Date(lastActivity).toISOString() : venue.last_updated,
    tables_running_total:total, tables_running_observed:observed, tables_running_simulated:estimated,
    players_waiting:totalWait,
    data_mode:mode, live_count_known:total !== null, is_simulated:modeled && !live, has_simulated_data:modeled,
    _hasPublishedActivity:total > 0, _isLive:observed > 0, observedTables:observed,
    walkIn:games.some(({facts}) => facts.seats > 0 && facts.waiting === 0) };
}
