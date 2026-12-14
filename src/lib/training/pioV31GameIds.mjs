/**
 * The postflop cash games whose questions are validated V31 PioSOLVER spots.
 * Dependency-free so the game registry (and the browser bundle that loads it)
 * can know which games read the solver catalog without loading the builder.
 * pioV31Catalog.mjs defines what each of these games deals and its test
 * asserts the two lists are the same.
 */
export const PIO_V31_CATALOG_GAME_IDS = Object.freeze([
  // Cash postflop (21)
  'cash-002', 'cash-003', 'cash-004', 'cash-006', 'cash-007', 'cash-008', 'cash-009', 'cash-010', 'cash-011',
  'cash-012', 'cash-013', 'cash-014', 'cash-015', 'cash-017', 'cash-018', 'cash-019', 'cash-021',
  'cash-022', 'cash-023', 'cash-024', 'cash-025',
  // Spins chip-EV, limped, HU & ICM (8 — all 10 Spins solved/charted!)
  'spins-001', 'spins-002', 'spins-003', 'spins-005', 'spins-006', 'spins-008', 'spins-009', 'spins-010',
  // MTT chip-EV, Squeeze Pots, Stop & Go & ICM (17)
  'mtt-002', 'mtt-003', 'mtt-004', 'mtt-006', 'mtt-007', 'mtt-010', 'mtt-012', 'mtt-013', 'mtt-014',
  'mtt-015', 'mtt-017', 'mtt-019', 'mtt-021', 'mtt-024', 'mtt-025', 'tournament-prep', 'final-table-sim',
  // Advanced strategy, node-locked exploits, solver scripts & labs (23)
  'adv-001', 'adv-003', 'adv-004', 'adv-005', 'adv-007', 'adv-008', 'adv-009',
  'adv-010', 'adv-011', 'adv-012', 'adv-014', 'adv-015', 'adv-016', 'adv-017', 'adv-018', 'adv-019', 'adv-020',
  'hand-lab', 'bluff-catcher', 'mixed-strategy-lab', 'quiz-gauntlet', 'study-group',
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

// Fixed, level-independent postflop banks. This selects presentation and
// query scope only. Individual review and exact source checks remain mandatory.
export function isFixedFlopGame(gameId) {
  return ['cash-002', 'cash-006', 'cash-021', 'cash-022'].includes(gameId);
}
