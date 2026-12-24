/**
 * A shared odds-calculator link, read the same way everywhere.
 *
 * The page, its preview picture and the copied text all start from the query of
 * a shared link (?game=plo5&h0=As,Ah,...&h1=...&board=...&dead=...). Only real
 * cards survive the parse, a card can be used once, and the equity is computed
 * here with the calculator's own engine and deal count, never read from the URL.
 */
import { GAME_CONFIGS, calculateEquity, sortHandHighToLow } from './pokerOddsEngine.js';
import { buildCardListParam, parseCardListFromParam } from './oddsPermalink.js';

export const ODDS_SHARE_ITERATIONS = 10000;

const first = (value) => String((Array.isArray(value) ? value[0] : value) ?? '').slice(0, 120);

export function maxPlayersFor(game) {
  return game === 'plo5' || game === 'plo6' ? 4 : 7;
}

/** The cards a link holds, or null when it holds none of ours. */
export function parseOddsShareQuery(query = {}) {
  const names = Object.keys(query);
  const seats = (prefix) => names
    .filter((k) => new RegExp(`^${prefix}\\d+$`).test(k))
    .sort((a, b) => Number(a.slice(prefix.length)) - Number(b.slice(prefix.length)));
  const handKeys = seats('h').length ? seats('h') : seats('hand');
  const asked = first(query.game);
  const known = Object.hasOwn(GAME_CONFIGS, asked);
  if (!known && !handKeys.length && !query.board && !query.dead) return null;

  const game = known ? asked : 'nlhe';
  const config = GAME_CONFIGS[game];
  const seen = new Set();
  const take = (raw, limit) => {
    const cards = [];
    for (const card of parseCardListFromParam(first(raw))) {
      if (seen.has(card.id)) continue;
      if (cards.length >= limit) break;
      seen.add(card.id);
      cards.push(card);
    }
    return cards;
  };
  const hands = handKeys.slice(0, maxPlayersFor(game)).map((k) => sortHandHighToLow(take(query[k], config.holeCards)));
  while (hands.length < 2) hands.push([]);
  return { game, hands, board: config.hasBoard ? take(query.board, 5) : [], dead: take(query.dead, 52) };
}

/** Every hand has the cards it needs, so there is a result to show. */
export function isCompleteOddsSpot(spot) {
  if (!spot) return false;
  const { hasBoard, holeCards } = GAME_CONFIGS[spot.game];
  return spot.hands.every((h) => (hasBoard ? h.length === holeCards : h.length >= 3));
}

/** The query of a share link. Commas stay readable, and a PLO6 link stays short. */
export function buildOddsShareQuery({ game, hands, board = [], dead = [] }) {
  const params = new URLSearchParams({ game });
  hands.forEach((hand, index) => params.set(`h${index}`, buildCardListParam(hand)));
  if (board.length) params.set('board', buildCardListParam(board));
  if (dead.length) params.set('dead', buildCardListParam(dead));
  return params.toString().replace(/%2C/g, ',');
}

const gameLabel = (game) => (game.startsWith('plo') ? game.toUpperCase() : GAME_CONFIGS[game].name.replace('No-Limit ', ''));
const compact = (cards) => cards.map((c) => `${c.rank === '10' ? 'T' : c.rank}${c.suit[0]}`).join('');

/** What the preview picture says about a complete link, or null. */
export function buildOddsShareCard(query) {
  const spot = parseOddsShareQuery(query);
  if (!isCompleteOddsSpot(spot)) return null;
  let results;
  try {
    results = calculateEquity({ ...spot, iterations: ODDS_SHARE_ITERATIONS });
  } catch {
    return null;
  }
  const equity = results.map((r) => `${r.equity.toFixed(1)}%`);
  const shown = spot.hands.slice(0, 4);
  const extra = spot.hands.length - shown.length;
  const label = gameLabel(spot.game);
  const run = results[0].exact
    ? `Exact, ${results[0].total.toLocaleString('en-US')} Runouts`
    : `Estimated From ${results[0].total.toLocaleString('en-US')} Deals`;
  return {
    mode: 'odds-result',
    badge: `${label} EQUITY RESULT`.toUpperCase(),
    pill: 'RUN IT FREE',
    title: `${label}: ${equity.slice(0, 2).join(' Vs ')}${spot.hands.length > 2 ? ` In A ${spot.hands.length}-Way Pot` : ''}`,
    subtitle: [
      spot.board.length ? `Board ${compact(spot.board)}` : GAME_CONFIGS[spot.game].hasBoard ? 'Before The Flop' : '',
      spot.dead.length ? `${spot.dead.length} Dead` : '',
      run,
      extra > 0 ? `${extra} More In The Link` : '',
    ].filter(Boolean).join(' | '),
    metrics: shown.map((hand, i) => ({
      label: `${i === 0 ? 'HERO' : `V${i}`} ${compact(hand)}`,
      value: equity[i],
      accent: results[i].equity === Math.max(...results.map((r) => r.equity)) ? '#34D399' : '#38BDF8',
    })),
    domain: 'Smarter.Poker/Tools',
    accentColor: '#38BDF8',
    pillColor: '#34D399',
  };
}
