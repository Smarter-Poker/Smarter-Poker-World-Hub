/**
 * The postflop cash games whose questions are validated V31 PioSOLVER spots.
 * Dependency-free so the game registry (and the browser bundle that loads it)
 * can know which games read the solver catalog without loading the builder.
 * pioV31Catalog.mjs defines what each of these games deals and its test
 * asserts the two lists are the same.
 */
export const PIO_V31_CATALOG_GAME_IDS = Object.freeze([
  'cash-002', 'cash-003', 'cash-006', 'cash-010', 'cash-011', 'cash-012', 'cash-013',
  'cash-014', 'cash-017', 'cash-018', 'cash-021', 'cash-022', 'cash-025',
  'cash-004', 'cash-023', 'cash-024', 'bluff-catcher', 'adv-012', 'adv-001', 'hand-lab',
  'mixed-strategy-lab', 'adv-007', 'spins-005', 'spins-010', 'mtt-025',
]);

export function isPioV31CatalogGame(gameId) {
  return PIO_V31_CATALOG_GAME_IDS.includes(String(gameId || ''));
}

/**
 * The catalog game a "Train This Hand" drill opens for a cash hand decided on
 * this street: flop hands drill the flop catalog, turn hands the full r8
 * catalog, river hands River Decisions. null when no catalog covers it.
 */
export function pioV31DrillGameForStreet(street) {
  return { flop: 'cash-022', turn: 'cash-025', river: 'cash-012' }[String(street || '').toLowerCase()] || null;
}

/** The street a hand was decided on, from its stated street or its board. */
export function streetOfHand(hand) {
  const stated = String(hand?.street || '').toLowerCase();
  if (['preflop', 'flop', 'turn', 'river'].includes(stated)) return stated;
  const board = Array.isArray(hand?.boardCards) && hand.boardCards.length ? hand.boardCards
    : Array.isArray(hand?.board) ? hand.board : [];
  return board.length >= 5 ? 'river' : board.length === 4 ? 'turn' : board.length === 3 ? 'flop' : 'preflop';
}

/** Where "Train This Hand" sends one imported hand. */
export function trainThisHandHref(hand, { source = null } = {}) {
  const tournament = /mtt|tournament/i.test(String(hand?.gameType || ''));
  const gameId = tournament ? 'mtt-002' : (pioV31DrillGameForStreet(streetOfHand(hand)) || 'cash-002');
  const query = [`level=1`, ...(source ? [`source=${encodeURIComponent(source)}`] : []), `syncedHandId=${encodeURIComponent(String(hand?.id ?? ''))}`];
  return `/hub/training/arena/${gameId}?${query.join('&')}`;
}
