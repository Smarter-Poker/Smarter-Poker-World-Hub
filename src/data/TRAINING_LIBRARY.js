/**
 * TRAINING LIBRARY — 107-Game Training Catalog
 * ═══════════════════════════════════════════════════════════════════════════
 * Complete training game library organized into 5 categories:
 * - MTT (27 games): Tournament tactics
 * - Cash (25 games): Ring game fundamentals
 * - Spins (10 games): Hyper-turbo formats
 * - Psychology (20 games): Mental game mastery
 * - Advanced (25 games): Solver-level concepts
 * ═══════════════════════════════════════════════════════════════════════════
 */

// Game Icons by category/type
export const GAME_ICONS = {
    // MTT Icons
    push_fold: '◆',
    icm: '■',
    bubble: '○',
    final_table: '★',
    pko: '●',
    satellite: '○',
    deep_stack: '□',
    short_stack: '⌁',
    resteal: '↻',
    squeeze: '▲',
    // Cash Icons
    preflop: '♠',
    cbet: '▲',
    defense: '■',
    sizing: '■',
    position: '●',
    exploit: '◇',
    bluff: '◇',
    value: '◆',
    // Spins Icons
    hyper: '⌁',
    jackpot: '★',
    heads_up: '●',
    // Psychology Icons
    tilt: '▲',
    timing: '○',
    discipline: '◇',
    pressure: '▲',
    patience: '·',
    focus: '◆',
    // Advanced Icons
    solver: '■',
    blocker: '✕',
    node_lock: '■',
    gto: '▲',
    frequency: '▲',
    range: '◇',
};

// Category definitions with colors
export const CATEGORIES = {
    MTT: { id: 'mtt', name: 'MTT', color: '#FF6B35', icon: '★', count: 27 },
    CASH: { id: 'cash', name: 'Cash', color: '#4CAF50', icon: '●', count: 25 },
    SPINS: { id: 'spins', name: 'Spins', color: '#38BDF8', icon: '⌁', count: 10 },
    PSYCHOLOGY: { id: 'psychology', name: 'Psychology', color: '#86DAFF', icon: '◇', count: 20 },
    ADVANCED: { id: 'advanced', name: 'Advanced', color: '#2196F3', icon: '■', count: 25 },
};

// Complete Training catalog
export const TRAINING_LIBRARY = [
    // ═══════════════════════════════════════════════════════════════════════
    // MTT GAMES (25)
    // ═══════════════════════════════════════════════════════════════════════
    { id: 'mtt-001', name: 'Push/Fold Mastery', exerciseTitle: 'Shove Math', isCatalogExercise: true, focus: 'Practice all-in pot odds, break-even steals and all-in call EV with the given numbers', category: 'MTT', difficulty: 2, icon: '◆', tags: ['math'] },
    { id: 'mtt-002', name: 'ICM Fundamentals', isCatalogExercise: true, focus: 'Practice first-place probability, second-place probability and ICM prize equity with the given numbers', category: 'MTT', difficulty: 3, icon: '■', tags: ['math'] },
    { id: 'mtt-003', name: 'Bubble Pressure', isCatalogExercise: true, focus: 'Practice payout thresholds, eliminations and risk premiums with the given numbers', category: 'MTT', difficulty: 3, icon: '○', tags: ['math'] },
    { id: 'mtt-004', name: 'Final Table ICM', isCatalogExercise: true, focus: 'Practice second place, ICM prize equity and payout jumps with the given numbers', category: 'MTT', difficulty: 4, icon: '★', tags: ['math'] },
    { id: 'mtt-005', name: 'PKO Bounty Math', legacyName: 'PKO Bounty Hunter', isCatalogExercise: true, focus: 'Practice bounty splits, stack coverage and knockout rewards with the given numbers', category: 'MTT', difficulty: 3, icon: '●', tags: ['math'] },
    { id: 'mtt-006', name: 'Satellite Survival', isCatalogExercise: true, focus: 'Practice eliminations, short stacks and orbit costs with the given numbers', category: 'MTT', difficulty: 4, icon: '○', tags: ['math'] },
    { id: 'mtt-007', name: 'Deep Stack MTT', isCatalogExercise: true, focus: 'Practice effective stacks, stack-to-pot ratios and deep stacks with the given numbers', category: 'MTT', difficulty: 2, icon: '□', tags: ['math'] },
    { id: 'mtt-008', name: 'Short Stack MTT', legacyName: 'Short Stack Ninja', isCatalogExercise: true, focus: 'Practice short stacks, all-in pot odds and orbit costs with the given numbers', category: 'MTT', difficulty: 3, icon: '⌁', tags: ['math'] },
    { id: 'mtt-009', name: 'Resteal Math', legacyName: 'Resteal Wars', isCatalogExercise: true, focus: 'Practice reraise pots, break-even steals and all-in call EV with the given numbers', category: 'MTT', difficulty: 3, icon: '↻', tags: ['math'] },
    { id: 'mtt-010', name: 'Squeeze Math', legacyName: 'Squeeze Master', isCatalogExercise: true, focus: 'Practice squeeze pots, break-even steals and three-bets with the given numbers', category: 'MTT', difficulty: 4, icon: '▲', tags: ['math'] },
    { id: 'mtt-011', name: 'Ante Theft', isCatalogExercise: true, focus: 'Practice orbit costs, break-even steals and antes with the given numbers', category: 'MTT', difficulty: 2, icon: '●', tags: ['math'] },
    { id: 'mtt-012', name: 'Big Stack Pressure', legacyName: 'Big Stack Bully', isCatalogExercise: true, focus: 'Practice stack coverage, payout thresholds and reraise pots with the given numbers', category: 'MTT', difficulty: 3, icon: '▲', tags: ['math'] },
    { id: 'mtt-013', name: 'Ladder Jumps', legacyName: 'Ladder Jump', isCatalogExercise: true, focus: 'Practice payout jumps, risk premiums and ICM prize equity with the given numbers', category: 'MTT', difficulty: 4, icon: '↑', tags: ['math'] },
    { id: 'mtt-014', name: 'Three-Handed Math', legacyName: '3-Max Blitz', isCatalogExercise: true, focus: 'Practice first-place probability, second-place probability and blind battles with the given numbers', category: 'MTT', difficulty: 4, icon: '»', tags: ['math'] },
    { id: 'mtt-015', name: 'Heads-Up Duel', legacyName: 'Heads Up Duel', isCatalogExercise: true, focus: 'Practice heads-up payouts, heads-up limps and call thresholds with the given numbers', category: 'MTT', difficulty: 5, icon: '★', tags: ['math'] },
    { id: 'mtt-016', name: 'Chip And Chair', legacyName: 'Chip & Chair', isCatalogExercise: true, focus: 'Practice short stacks, antes and side pots with the given numbers', category: 'MTT', difficulty: 3, icon: '●', tags: ['math'] },
    { id: 'mtt-017', name: 'Big Blind Defense', legacyName: 'Blind Defense MTT', isCatalogExercise: true, focus: 'Practice blind defense, antes and call thresholds with the given numbers', category: 'MTT', difficulty: 3, icon: '■', tags: ['math'] },
    { id: 'mtt-018', name: 'Button Opening Math', legacyName: 'Button Warfare', isCatalogExercise: true, focus: 'Practice break-even steals, reraise pots and orbit costs with the given numbers', category: 'MTT', difficulty: 3, icon: '●', tags: ['math'] },
    { id: 'mtt-019', name: 'Stop And Go', legacyName: 'Stop & Go', isCatalogExercise: true, focus: 'Practice all-in pot odds, all-in call EV and stack-to-pot ratios with the given numbers', category: 'MTT', difficulty: 3, icon: '▲', tags: ['math'] },
    { id: 'mtt-020', name: 'Multiway Bounties', legacyName: 'Multi-way Bounty', isCatalogExercise: true, focus: 'Practice side pots, knockout rewards and bounty splits with the given numbers', category: 'MTT', difficulty: 4, icon: '◆', tags: ['math'] },
    { id: 'mtt-021', name: 'Check-Shove Math', legacyName: 'Check-Shove Power', isCatalogExercise: true, focus: 'Practice raises, all-in call EV and all-in pot odds with the given numbers', category: 'MTT', difficulty: 4, icon: '▲', tags: ['math'] },
    { id: 'mtt-022', name: 'Tournament Clock', legacyName: 'Clock Management', isCatalogExercise: true, focus: 'Practice hands per level, blind increases and short stacks with the given numbers', category: 'MTT', difficulty: 2, icon: '○', tags: ['math'] },
    { id: 'mtt-023', name: 'Registration Math', legacyName: 'Registration Edge', isCatalogExercise: true, focus: 'Practice fees, entries and blind increases with the given numbers', category: 'MTT', difficulty: 2, icon: '·', tags: ['math'] },
    { id: 'mtt-024', name: 'Triple Barrel Math', legacyName: 'Triple Barrel', isCatalogExercise: true, focus: 'Practice barrels, bluff thresholds and bet sizes with the given numbers', category: 'MTT', difficulty: 4, icon: '◇', tags: ['math'] },
    { id: 'tournament-prep', name: 'Tournament Prep', isCatalogExercise: true, focus: 'Practice entries, hands per level and effective stacks with the given numbers', category: 'MTT', difficulty: 3, icon: '□', tags: ['math'] },
    { id: 'final-table-sim', name: 'Final Table Payouts', legacyName: 'Final Table Sim', isCatalogExercise: true, focus: 'Practice payout jumps, ICM prize equity and payout thresholds with the given numbers', category: 'MTT', difficulty: 4, icon: '★', tags: ['math'] },
    { id: 'mtt-025', name: 'Tournament Math Challenge', legacyName: 'Level 10: MTT Champion', isCatalogExercise: true, focus: 'Practice risk premiums, second place and all-in call EV with the given numbers', category: 'MTT', difficulty: 5, icon: '★', tags: ['math'], vipOnly: true },

    // ═══════════════════════════════════════════════════════════════════════
    // CASH GAMES (25)
    // ═══════════════════════════════════════════════════════════════════════
    { id: 'cash-001', name: 'Preflop Math', legacyName: 'Preflop Blueprint', isCatalogExercise: true, focus: 'Practice opening raises, hand combinations and blind defense with the given numbers', category: 'CASH', difficulty: 2, icon: '♠', tags: ['math'] },
    { id: 'cash-002', name: 'C-Bet Academy', focus: 'Choose a flop check or bet size at 80 BB effective after the blind checks', category: 'CASH', difficulty: 2, icon: '▲', tags: ['gto'] },
    { id: 'cash-003', name: 'Defense Matrix', exerciseTitle: 'Facing A Bet', isCatalogExercise: true, focus: 'Practice call thresholds, blind defense and call EV with the given numbers', category: 'CASH', difficulty: 3, icon: '■', tags: ['math'] },
    { id: 'cash-004', name: 'River Value', legacyName: 'Value Extractor', isCatalogExercise: true, focus: 'Practice called bets, value bets and call EV with the given numbers', category: 'CASH', difficulty: 3, icon: '◆', tags: ['math'] },
    { id: 'cash-005', name: 'Omaha Pot Limits', legacyName: 'PLO Cash Decisions', isCatalogExercise: true, focus: 'Practice pot-limit raises, call amounts and hole-card selections with the given numbers', category: 'CASH', difficulty: 4, icon: '◇', tags: ['math'] },
    { id: 'cash-006', name: 'Position Power', focus: 'Act last on the flop and compare checking back with betting at 80 BB effective', category: 'CASH', difficulty: 2, icon: '●', tags: ['gto'] },
    { id: 'cash-007', name: '3-Bet Pots', exerciseTitle: 'Three-Bet Pots', isCatalogExercise: true, focus: 'Practice three-bets, stack-to-pot ratios and reraise pots with the given numbers', category: 'CASH', difficulty: 3, icon: '▲', tags: ['math'] },
    { id: 'cash-008', name: 'Four-Bet Pots', legacyName: '4-Bet Wars', isCatalogExercise: true, focus: 'Practice four-bets, all-in pot odds and stack-to-pot ratios with the given numbers', category: 'CASH', difficulty: 4, icon: '»', tags: ['math'] },
    { id: 'cash-009', name: 'Deep Cash Stacks', legacyName: 'Deep Stack Cash', isCatalogExercise: true, focus: 'Practice deep stacks, effective stacks and barrels with the given numbers', category: 'CASH', difficulty: 4, icon: '□', tags: ['math'] },
    { id: 'cash-010', name: 'Short Cash Stacks', legacyName: 'Short Stack Rat', isCatalogExercise: true, focus: 'Practice short stacks, all-in call EV and call thresholds with the given numbers', category: 'CASH', difficulty: 3, icon: '▼', tags: ['math'] },
    { id: 'cash-011', name: 'Facing A Flop Lead', legacyName: 'Donk Defense', isCatalogExercise: true, focus: 'Practice lead bets, raises and outs with the given numbers', category: 'CASH', difficulty: 3, icon: '◇', tags: ['math'] },
    { id: 'cash-012', name: 'River Decisions', isCatalogExercise: true, focus: 'Practice call EV, value bets and bluff catching with the given numbers', category: 'CASH', difficulty: 4, icon: '·', tags: ['math'] },
    { id: 'cash-013', name: 'Turn Probe Bets', legacyName: 'Probe Betting', isCatalogExercise: true, focus: 'Practice probe bets, bluff thresholds and bet sizes with the given numbers', category: 'CASH', difficulty: 3, icon: '○', tags: ['math'] },
    { id: 'cash-014', name: 'Check-Raise Math', legacyName: 'Check-Raise Art', isCatalogExercise: true, focus: 'Practice raises, call prices and all-in pot odds with the given numbers', category: 'CASH', difficulty: 4, icon: '▲', tags: ['math'] },
    { id: 'cash-015', name: 'Overbets', legacyName: 'Overbetting', isCatalogExercise: true, focus: 'Practice overbet sizes, overbet calls and fold thresholds with the given numbers', category: 'CASH', difficulty: 4, icon: '▲', tags: ['math'] },
    { id: 'cash-016', name: 'Multiway Pots', legacyName: 'Multi-way Pots', isCatalogExercise: true, focus: 'Practice side pots, multiway pots and squeeze pots with the given numbers', category: 'CASH', difficulty: 3, icon: '●', tags: ['math'] },
    { id: 'cash-017', name: 'Rake Awareness', isCatalogExercise: true, focus: 'Practice rake, net pots and prices after rake with the given numbers', category: 'CASH', difficulty: 3, icon: '■', tags: ['math'] },
    { id: 'cash-018', name: 'Blind Versus Blind', legacyName: 'Blind vs Blind', isCatalogExercise: true, focus: 'Practice blind battles, limped pots and blind defense with the given numbers', category: 'CASH', difficulty: 3, icon: '»', tags: ['math'] },
    { id: 'cash-019', name: 'Live Straddles', legacyName: 'Straddle Games', isCatalogExercise: true, focus: 'Practice straddles, stack depth and straddle calls with the given numbers', category: 'CASH', difficulty: 3, icon: '●', tags: ['math'] },
    { id: 'cash-020', name: 'Table Selection Math', legacyName: 'Table Selection', isCatalogExercise: true, focus: 'Practice net pots, sample frequencies and fees with the given numbers', category: 'CASH', difficulty: 2, icon: '◆', tags: ['math'] },
    { id: 'cash-021', name: 'Mixed Strategies', focus: 'Practice mixing flop checks and bet sizes at 80 BB effective after the blind checks', category: 'CASH', difficulty: 4, icon: '◆', tags: ['gto', 'math'] },
    { id: 'cash-022', name: 'Texture Reading', focus: 'Read flop suits and pairs before choosing how to play at 80 BB effective', category: 'CASH', difficulty: 3, icon: '○', tags: ['gto'] },
    { id: 'cash-023', name: 'Equity Denial', isCatalogExercise: true, focus: 'Practice outs, equity denial and lead bets with the given numbers', category: 'CASH', difficulty: 3, icon: '✕', tags: ['math'] },
    { id: 'cash-024', name: 'Pot Control', isCatalogExercise: true, focus: 'Practice checked pots, barrels and stack-to-pot ratios with the given numbers', category: 'CASH', difficulty: 3, icon: '◇', tags: ['math'] },
    { id: 'cash-025', name: 'Cash Math Challenge', legacyName: 'Level 10: Cash King', isCatalogExercise: true, focus: 'Practice prices after rake, raises and value bets with the given numbers', category: 'CASH', difficulty: 5, icon: '★', tags: ['math'], vipOnly: true },

    // ═══════════════════════════════════════════════════════════════════════
    // SPINS (10)
    // ═══════════════════════════════════════════════════════════════════════
    { id: 'spins-001', name: 'Hyper Opens', legacyName: 'Hyper Opener', isCatalogExercise: true, focus: 'Practice opening raises, break-even steals and short stacks with the given numbers', category: 'SPINS', difficulty: 2, icon: '⌁', tags: ['math'] },
    { id: 'spins-002', name: 'Jackpot Payouts', legacyName: 'Jackpot Pressure', isCatalogExercise: true, focus: 'Practice prize multipliers, first place and ICM prize equity with the given numbers', category: 'SPINS', difficulty: 4, icon: '◇', tags: ['math'] },
    { id: 'spins-003', name: 'Button Limps', legacyName: 'Button Limp', isCatalogExercise: true, focus: 'Practice limped pots, blind battles and all-in pot odds with the given numbers', category: 'SPINS', difficulty: 3, icon: '◆', tags: ['math'] },
    { id: 'spins-004', name: 'Spin Endgame', legacyName: 'SNG Endgame', isCatalogExercise: true, focus: 'Practice heads-up payouts, short stacks and call thresholds with the given numbers', category: 'SPINS', difficulty: 3, icon: '★', tags: ['math'] },
    { id: 'spins-005', name: 'Blind Level Shifts', legacyName: 'Phase Shifting', isCatalogExercise: true, focus: 'Practice blind increases, hands per level and effective stacks with the given numbers', category: 'SPINS', difficulty: 3, icon: '↻', tags: ['math'] },
    { id: 'spins-006', name: 'Limp-Raise Math', legacyName: 'Limp Trap', isCatalogExercise: true, focus: 'Practice limped pots, raises and all-in call EV with the given numbers', category: 'SPINS', difficulty: 3, icon: '○', tags: ['math'] },
    { id: 'spins-007', name: 'Equal Payout Survival', legacyName: '50/50 Survival', isCatalogExercise: true, focus: 'Practice top-two finishes, second place and payout thresholds with the given numbers', category: 'SPINS', difficulty: 4, icon: '◇', tags: ['math'] },
    { id: 'spins-008', name: 'Aggression Math', legacyName: 'Aggression Mode', isCatalogExercise: true, focus: 'Practice break-even steals, bluff thresholds and all-in call EV with the given numbers', category: 'SPINS', difficulty: 3, icon: '▲', tags: ['math'] },
    { id: 'spins-009', name: 'Chip Lead Math', legacyName: 'Chip Lead Lock', isCatalogExercise: true, focus: 'Practice stack coverage, first place and heads-up payouts with the given numbers', category: 'SPINS', difficulty: 3, icon: '■', tags: ['math'] },
    { id: 'spins-010', name: 'Spin Math Challenge', legacyName: 'Level 10: Spin Master', isCatalogExercise: true, focus: 'Practice prize multipliers, ICM prize equity and all-in call EV with the given numbers', category: 'SPINS', difficulty: 5, icon: '↻', tags: ['math'], vipOnly: true },

    // ═══════════════════════════════════════════════════════════════════════
    // PSYCHOLOGY (20)
    // ═══════════════════════════════════════════════════════════════════════
    { id: 'psy-001', name: 'Tilt Control', focus: 'Recognize tilt and reset before your next hand', category: 'PSYCHOLOGY', difficulty: 3, icon: '▲', tags: [] },
    { id: 'psy-002', name: 'Timing Discipline', focus: 'Keep your decision timing consistent', category: 'PSYCHOLOGY', difficulty: 2, icon: '○', tags: [] },
    { id: 'psy-003', name: 'Cooler Cage', focus: 'Reset after a cooler or a bad beat', category: 'PSYCHOLOGY', difficulty: 4, icon: '▼', tags: [] },
    { id: 'psy-004', name: 'Pressure Chamber', focus: 'Make steady decisions under pressure', category: 'PSYCHOLOGY', difficulty: 4, icon: '▲', tags: [] },
    { id: 'psy-005', name: 'Patience Master', focus: 'Wait for a good spot without forcing action', category: 'PSYCHOLOGY', difficulty: 3, icon: '·', tags: [] },
    { id: 'psy-006', name: 'Focus Flow', focus: 'Bring your attention back to the current hand', category: 'PSYCHOLOGY', difficulty: 2, icon: '◆', tags: [] },
    { id: 'psy-007', name: 'Result Detachment', focus: 'Judge your decisions separately from the result', category: 'PSYCHOLOGY', difficulty: 4, icon: '◇', tags: [] },
    { id: 'psy-008', name: 'Confidence Builder', focus: 'Decide when repeated observations support acting on a read', category: 'PSYCHOLOGY', difficulty: 3, icon: '▲', tags: [] },
    { id: 'psy-009', name: 'Fear Eraser', focus: 'Recognize when fear is affecting your decision', category: 'PSYCHOLOGY', difficulty: 3, icon: '▲', tags: [] },
    { id: 'psy-010', name: 'Ego Killer', focus: 'Spot decisions driven by ego', category: 'PSYCHOLOGY', difficulty: 3, icon: '◇', tags: [] },
    { id: 'psy-011', name: 'Session Stamina', focus: 'Spot fatigue and decide when to take a break', category: 'PSYCHOLOGY', difficulty: 3, icon: '▲', tags: [] },
    { id: 'psy-012', name: 'Snap Decision', focus: 'Distinguish a practiced read from an impulsive call', category: 'PSYCHOLOGY', difficulty: 3, icon: '⌁', tags: [] },
    { id: 'psy-013', name: 'Tell Blindness', focus: 'Judge a tell against how that opponent usually behaves', category: 'PSYCHOLOGY', difficulty: 3, icon: '○', tags: [] },
    { id: 'psy-014', name: 'Bankroll Mind', focus: 'Recognize decisions affected by bankroll pressure', category: 'PSYCHOLOGY', difficulty: 2, icon: '●', tags: ['math'] },
    { id: 'psy-015', name: 'Winners Tilt', focus: 'Stay focused when you are winning', category: 'PSYCHOLOGY', difficulty: 3, icon: '↻', tags: [] },
    { id: 'psy-016', name: 'Variance Zen', focus: 'Recognize when short-term swings can explain your results', category: 'PSYCHOLOGY', difficulty: 4, icon: '◇', tags: ['math'] },
    { id: 'psy-017', name: 'Study Habits', focus: 'Build a habit of reviewing your decisions', category: 'PSYCHOLOGY', difficulty: 2, icon: '□', tags: [] },
    { id: 'psy-018', name: 'Table Image', focus: 'Think about how opponents see your play', category: 'PSYCHOLOGY', difficulty: 3, icon: '◇', tags: ['exploitative'] },
    { id: 'psy-019', name: 'Autopilot Escape', focus: 'Catch automatic decisions before you act', category: 'PSYCHOLOGY', difficulty: 3, icon: '→', tags: [] },
    { id: 'psy-020', name: 'Level 10: Mind Master', focus: 'Choose how to reset when several tilt triggers hit at once', category: 'PSYCHOLOGY', difficulty: 5, icon: '◇', tags: [] },

    // ═══════════════════════════════════════════════════════════════════════
    // ADVANCED (20)
    // ═══════════════════════════════════════════════════════════════════════
    { id: 'adv-001', name: 'Strategy Sampling', legacyName: 'Solver Mimicry', isCatalogExercise: true, focus: 'Practice sample frequencies, mixed frequencies and weighted equity with the given numbers', category: 'ADVANCED', difficulty: 4, icon: '■', tags: ['math'] },
    { id: 'adv-002', name: 'Suit & Blocker Lab', focus: 'Compare check-back frequencies with identical ranks and different suits', category: 'ADVANCED', difficulty: 4, icon: '✕', tags: ['gto', 'math'] },
    { id: 'adv-003', name: 'Node Locking', isCatalogExercise: true, focus: 'Practice locked frequencies, weighted equity and bluff EV with the given numbers', category: 'ADVANCED', difficulty: 5, icon: '■', tags: ['math'], vipOnly: true },
    { id: 'adv-004', name: 'Range Construction', isCatalogExercise: true, focus: 'Practice hand combinations, range shares and nut combinations with the given numbers', category: 'ADVANCED', difficulty: 4, icon: '■', tags: ['math'] },
    { id: 'adv-005', name: 'Frequency Math', isCatalogExercise: true, focus: 'Practice mixed frequencies, sample frequencies and bet frequencies with the given numbers', category: 'ADVANCED', difficulty: 4, icon: '■', tags: ['math'] },
    { id: 'adv-006', name: 'EV Calculations', focus: 'Compare actions by their expected value', category: 'ADVANCED', difficulty: 4, icon: '■', tags: ['math'] },
    { id: 'adv-007', name: 'Indifference Theory', isCatalogExercise: true, focus: 'Practice bluff thresholds, bluff catching and defense thresholds with the given numbers', category: 'ADVANCED', difficulty: 5, icon: '◇', tags: ['math'], vipOnly: true },
    { id: 'adv-008', name: 'Range Equity', legacyName: 'Range Advantage', isCatalogExercise: true, focus: 'Practice weighted equity, equity differences and range shares with the given numbers', category: 'ADVANCED', difficulty: 4, icon: '▲', tags: ['math'] },
    { id: 'adv-009', name: 'Nut Advantage', isCatalogExercise: true, focus: 'Practice nut combinations, equity differences and hand combinations with the given numbers', category: 'ADVANCED', difficulty: 4, icon: '◆', tags: ['math'] },
    { id: 'adv-010', name: 'Board Coverage', isCatalogExercise: true, focus: 'Practice range shares, bet frequencies and outs with the given numbers', category: 'ADVANCED', difficulty: 4, icon: '◇', tags: ['math'] },
    { id: 'adv-011', name: 'SPR Mastery', isCatalogExercise: true, focus: 'Practice stack-to-pot ratios, deep stacks and checked pots with the given numbers', category: 'ADVANCED', difficulty: 3, icon: '▲', tags: ['math'] },
    { id: 'adv-012', name: 'MDF Defender', exerciseTitle: 'Minimum Defense Math', isCatalogExercise: true, focus: 'Practice defense thresholds, fold thresholds and bluff thresholds with the given numbers', category: 'ADVANCED', difficulty: 4, icon: '■', tags: ['math'] },
    { id: 'adv-013', name: 'Combo Counting', focus: 'Count possible combinations after accounting for known cards', category: 'ADVANCED', difficulty: 3, icon: '■', tags: ['math'] },
    { id: 'adv-014', name: 'Bet Sizing Theory', isCatalogExercise: true, focus: 'Practice bet sizes, bluff thresholds and call prices with the given numbers', category: 'ADVANCED', difficulty: 4, icon: '■', tags: ['math'] },
    { id: 'adv-015', name: 'Population Reads', isCatalogExercise: true, focus: 'Practice bet frequencies, sample frequencies and equity differences with the given numbers', category: 'ADVANCED', difficulty: 3, icon: '●', tags: ['math'] },
    { id: 'adv-016', name: 'Exploit Math', legacyName: 'Exploit Ladder', isCatalogExercise: true, focus: 'Practice locked frequencies, bluff EV and value bets with the given numbers', category: 'ADVANCED', difficulty: 4, icon: '↑', tags: ['math'] },
    { id: 'quiz-gauntlet', name: 'Poker Math Gauntlet', legacyName: 'Quiz Gauntlet', isCatalogExercise: true, focus: 'Practice rake, first place and weighted equity with the given numbers', category: 'ADVANCED', difficulty: 5, icon: '⌁', tags: ['math'] },
    { id: 'adv-017', name: 'Range Caps', legacyName: 'Capped Ranges', isCatalogExercise: true, focus: 'Practice nut combinations, range shares and hand combinations with the given numbers', category: 'ADVANCED', difficulty: 4, icon: '□', tags: ['math'] },
    { id: 'adv-018', name: 'Polarized Betting', legacyName: 'Polarity Index', isCatalogExercise: true, focus: 'Practice bluff catching, value bets and defense thresholds with the given numbers', category: 'ADVANCED', difficulty: 5, icon: '◇', tags: ['math'], vipOnly: true },
    { id: 'adv-019', name: 'Solver Output Math', legacyName: 'Solver Scripts', isCatalogExercise: true, focus: 'Practice mixed frequencies, weighted equity and equity differences with the given numbers', category: 'ADVANCED', difficulty: 5, icon: '■', tags: ['math'], vipOnly: true },
    { id: 'hand-lab', name: 'Hand Math Lab', legacyName: 'Hand Lab V2', isCatalogExercise: true, focus: 'Practice outs, stack-to-pot ratios and call EV with the given numbers', category: 'ADVANCED', difficulty: 4, icon: '◇', tags: ['math'] },
    { id: 'bluff-catcher', name: 'Bluff Catcher', isCatalogExercise: true, focus: 'Practice bluff catching, overbet calls and call EV with the given numbers', category: 'ADVANCED', difficulty: 4, icon: '◇', tags: ['math'] },
    { id: 'mixed-strategy-lab', name: 'Mixed Strategy Lab', isCatalogExercise: true, focus: 'Practice mixed frequencies, locked frequencies and sample frequencies with the given numbers', category: 'ADVANCED', difficulty: 5, icon: '■', tags: ['math'] },
    { id: 'study-group', name: 'Study Group', isCatalogExercise: true, focus: 'Practice bet frequencies, equity differences and sample frequencies with the given numbers', category: 'ADVANCED', difficulty: 3, icon: '●', tags: ['math'] },
    { id: 'adv-020', name: 'Strategy Math Challenge', legacyName: 'Level 10: GTO Apex', isCatalogExercise: true, focus: 'Practice ICM prize equity, bluff EV and weighted equity with the given numbers', category: 'ADVANCED', difficulty: 5, icon: '★', tags: ['math'], vipOnly: true },
];

// Helper functions

// Convert a name to a slug (e.g., "Blind vs Blind" -> "blind-vs-blind")
const toSlug = (name) => name?.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const getGamesByCategory = (category) =>
    TRAINING_LIBRARY.filter(g => g.category === category);

export const getGameById = (id) =>
    TRAINING_LIBRARY.find(g => g.id === id);

// Find game by slug (e.g., "blind-vs-blind")
export const getGameBySlug = (slug) =>
    TRAINING_LIBRARY.find(g => g.id === slug) || TRAINING_LIBRARY.find(g => toSlug(g.name) === slug) || TRAINING_LIBRARY.find(g => g.legacyName && toSlug(g.legacyName) === slug);

export const getGamesByTag = (tag) =>
    TRAINING_LIBRARY.filter(g => g.tags?.includes(tag));

export const getBossGames = () =>
    TRAINING_LIBRARY.filter((g) => (g.legacyName || g.name).startsWith('Level 10:'));

export const getGamesByDifficulty = (min, max) =>
    TRAINING_LIBRARY.filter(g => g.difficulty >= min && g.difficulty <= max);

// VIP-only games
export const getVIPGames = () =>
    TRAINING_LIBRARY.filter(g => g.vipOnly === true);

// Check if a game requires VIP
export const isVIPGame = (gameId) =>
    TRAINING_LIBRARY.find(g => g.id === gameId)?.vipOnly === true;

// Get count of VIP games
export const getVIPGameCount = () =>
    TRAINING_LIBRARY.filter(g => g.vipOnly === true).length;

// Lane definitions for the training hub
export const TRAINING_LANES = [
    {
        id: 'featured',
        title: 'FEATURED TODAY',
        icon: '◆',
        games: () => TRAINING_LIBRARY.slice(0, 4), // Dynamic selection
        special: true,
    },
    {
        id: 'mtt',
        title: 'MTT MASTERY',
        icon: '★',
        color: '#FF6B35',
        games: () => getGamesByCategory('MTT'),
    },
    {
        id: 'cash',
        title: 'CASH GAME GRIND',
        icon: '●',
        color: '#4CAF50',
        games: () => getGamesByCategory('CASH'),
    },
    {
        id: 'spins',
        title: 'SPINS & SNGS',
        icon: '⌁',
        color: '#FFD700',
        games: () => getGamesByCategory('SPINS'),
    },
    {
        id: 'psychology',
        title: 'MENTAL GAME',
        icon: '◇',
        color: '#9C27B0',
        games: () => getGamesByCategory('PSYCHOLOGY'),
    },
    {
        id: 'advanced',
        title: 'ADVANCED THEORY',
        icon: '■',
        color: '#2196F3',
        games: () => getGamesByCategory('ADVANCED'),
    },
];

export default TRAINING_LIBRARY;
