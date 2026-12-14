// Fixed examples. Each lesson uses its own selection of poker calculations.
// Inputs are specified, never estimated from player or solver data.
export const lessons = Object.freeze({
  'mtt-001': ['Shove Math', 'jam', 'steal', 'jamEV'],
  'mtt-002': ['ICM Fundamentals', 'first', 'second', 'prize'],
  'mtt-003': ['Bubble Pressure', 'risk', 'satellite', 'premium'],
  'mtt-004': ['Final Table ICM', 'second', 'prize', 'ladder'],
  'mtt-005': ['PKO Bounty Math', 'bounty', 'cover', 'knockout'],
  'mtt-006': ['Satellite Survival', 'satellite', 'short', 'orbit'],
  'mtt-007': ['Deep Stack MTT', 'depth', 'spr', 'deep'],
  'mtt-008': ['Short Stack MTT', 'short', 'jam', 'orbit'],
  'mtt-009': ['Resteal Math', 'resteal', 'steal', 'jamEV'],
  'mtt-010': ['Squeeze Math', 'squeeze', 'steal', 'threeBet'],
  'mtt-011': ['Ante Theft', 'orbit', 'steal', 'ante'],
  'mtt-012': ['Big Stack Pressure', 'cover', 'risk', 'resteal'],
  'mtt-013': ['Ladder Jumps', 'ladder', 'premium', 'prize'],
  'mtt-014': ['Three-Handed Math', 'first', 'second', 'blind'],
  'mtt-015': ['Heads-Up Duel', 'headsUp', 'huLimp', 'call'],
  'mtt-016': ['Chip And Chair', 'short', 'ante', 'side'],
  'mtt-017': ['Big Blind Defense', 'defend', 'ante', 'call'],
  'mtt-018': ['Button Opening Math', 'steal', 'resteal', 'orbit'],
  'mtt-019': ['Stop And Go', 'jam', 'jamEV', 'spr'],
  'mtt-020': ['Multiway Bounties', 'side', 'knockout', 'bounty'],
  'mtt-021': ['Check-Shove Math', 'raise', 'jamEV', 'jam'],
  'mtt-022': ['Tournament Clock', 'clock', 'levels', 'short'],
  'mtt-023': ['Registration Math', 'fees', 'entry', 'levels'],
  'mtt-024': ['Triple Barrel Math', 'barrel', 'bluff', 'size'],
  'tournament-prep': ['Tournament Prep', 'entry', 'clock', 'depth'],
  'final-table-sim': ['Final Table Payouts', 'ladder', 'prize', 'risk'],
  'mtt-025': ['Tournament Math Challenge', 'premium', 'second', 'jamEV'],
  'cash-001': ['Preflop Math', 'open', 'combos', 'defend'],
  'cash-003': ['Facing A Bet', 'call', 'defend', 'ev'],
  'cash-004': ['River Value', 'called', 'value', 'ev'],
  'cash-005': ['Omaha Pot Limits', 'plo', 'ploRaise', 'ploHands'],
  'cash-007': ['Three-Bet Pots', 'threeBet', 'spr', 'resteal'],
  'cash-008': ['Four-Bet Pots', 'fourBet', 'jam', 'spr'],
  'cash-009': ['Deep Cash Stacks', 'deep', 'depth', 'barrel'],
  'cash-010': ['Short Cash Stacks', 'short', 'jamEV', 'call'],
  'cash-011': ['Facing A Flop Lead', 'lead', 'raise', 'outs'],
  'cash-012': ['River Decisions', 'ev', 'value', 'catch'],
  'cash-013': ['Turn Probe Bets', 'probe', 'bluff', 'size'],
  'cash-014': ['Check-Raise Math', 'raise', 'price', 'jam'],
  'cash-015': ['Overbets', 'over', 'overCall', 'overFold'],
  'cash-016': ['Multiway Pots', 'side', 'multi', 'squeeze'],
  'cash-017': ['Rake Awareness', 'rake', 'net', 'rakedCall'],
  'cash-018': ['Blind Versus Blind', 'blind', 'limp', 'defend'],
  'cash-019': ['Live Straddles', 'straddle', 'straddleDepth', 'straddleCall'],
  'cash-020': ['Table Selection Math', 'net', 'sample', 'fees'],
  'cash-023': ['Equity Denial', 'outs', 'denial', 'lead'],
  'cash-024': ['Pot Control', 'check', 'barrel', 'spr'],
  'cash-025': ['Cash Math Challenge', 'rakedCall', 'raise', 'value'],
  'spins-001': ['Hyper Opens', 'open', 'steal', 'short'],
  'spins-002': ['Jackpot Payouts', 'jackpot', 'first', 'prize'],
  'spins-003': ['Button Limps', 'limp', 'blind', 'jam'],
  'spins-004': ['Spin Endgame', 'headsUp', 'short', 'call'],
  'spins-005': ['Blind Level Shifts', 'levels', 'clock', 'depth'],
  'spins-006': ['Limp-Raise Math', 'limp', 'raise', 'jamEV'],
  'spins-007': ['Equal Payout Survival', 'topTwo', 'second', 'risk'],
  'spins-008': ['Aggression Math', 'steal', 'bluff', 'jamEV'],
  'spins-009': ['Chip Lead Math', 'cover', 'first', 'headsUp'],
  'spins-010': ['Spin Math Challenge', 'jackpot', 'prize', 'jamEV'],
  'adv-001': ['Strategy Sampling', 'sample', 'mix', 'weighted'],
  'adv-003': ['Node Locking', 'lock', 'weighted', 'bluffEV'],
  'adv-004': ['Range Construction', 'combos', 'range', 'nut'],
  'adv-005': ['Frequency Math', 'mix', 'sample', 'rate'],
  'adv-007': ['Indifference Theory', 'bluff', 'catch', 'mdf'],
  'adv-008': ['Range Equity', 'weighted', 'gap', 'range'],
  'adv-009': ['Nut Advantage', 'nut', 'gap', 'combos'],
  'adv-010': ['Board Coverage', 'range', 'rate', 'outs'],
  'adv-011': ['SPR Mastery', 'spr', 'deep', 'check'],
  'adv-012': ['Minimum Defense Math', 'mdf', 'overFold', 'bluff'],
  'adv-014': ['Bet Sizing Theory', 'size', 'bluff', 'price'],
  'adv-015': ['Population Reads', 'rate', 'sample', 'gap'],
  'adv-016': ['Exploit Math', 'lock', 'bluffEV', 'value'],
  'quiz-gauntlet': ['Poker Math Gauntlet', 'rake', 'first', 'weighted'],
  'adv-017': ['Range Caps', 'nut', 'range', 'combos'],
  'adv-018': ['Polarized Betting', 'catch', 'value', 'mdf'],
  'adv-019': ['Solver Output Math', 'mix', 'weighted', 'gap'],
  'hand-lab': ['Hand Math Lab', 'outs', 'spr', 'ev'],
  'bluff-catcher': ['Bluff Catcher', 'catch', 'overCall', 'ev'],
  'mixed-strategy-lab': ['Mixed Strategy Lab', 'mix', 'lock', 'sample'],
  'study-group': ['Study Group', 'rate', 'gap', 'sample'],
  'adv-020': ['Strategy Math Challenge', 'prize', 'bluffEV', 'weighted'],
});


export function isCatalogLesson(gameId) {
  return Object.hasOwn(lessons, gameId);
}

export function exerciseGameType(gameId) {
  if (gameId.startsWith('mtt-') || ['tournament-prep','final-table-sim'].includes(gameId)) return 'tournament';
  return gameId.startsWith('spins-') ? 'sng' : 'cash';
}

export function exerciseSelectionError(gameId, selection, positions) {
  const omaha = gameId === 'cash-005';
  const format = { tournament: 'mtt', sng: 'spins', cash: 'cash' }[exerciseGameType(gameId)];
  return positions?.length || selection.targetStreet || selection.gameMode !== 'full' ||
    selection.handSelection !== 'all' || (selection.format && selection.format !== format) ||
    (selection.variant && selection.variant !== (omaha ? 'plo4' : 'nlh')) ||
    (selection.bettingStructure && selection.bettingStructure !== (omaha ? 'pot_limit' : 'no_limit'))
    ? 'This exercise uses the stated inputs. Clear table filters to start.' : '';
}
