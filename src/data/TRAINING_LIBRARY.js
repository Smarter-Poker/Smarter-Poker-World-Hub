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
    { id: 'mtt-001', name: 'Push/Fold Mastery', focus: 'Choose when to shove or fold with a short stack', category: 'MTT', difficulty: 2, icon: '◆', tags: ['gto', 'math'] },
    { id: 'mtt-002', name: 'ICM Fundamentals', focus: 'Learn how tournament chips translate into prize equity', category: 'MTT', difficulty: 3, icon: '■', tags: ['math'] },
    { id: 'mtt-003', name: 'Bubble Pressure', focus: 'Use ICM to decide when to risk chips near the money bubble', category: 'MTT', difficulty: 3, icon: '○', tags: ['exploitative'] },
    { id: 'mtt-004', name: 'Final Table ICM', focus: 'Weigh payout jumps at the final table', category: 'MTT', difficulty: 4, icon: '★', tags: ['math', 'gto'] },
    { id: 'mtt-005', name: 'PKO Bounty Hunter', focus: 'Include knockout bounties in your decisions', category: 'MTT', difficulty: 3, icon: '●', tags: ['math'] },
    { id: 'mtt-006', name: 'Satellite Survival', focus: 'Protect your chance of winning a satellite seat', category: 'MTT', difficulty: 4, icon: '○', tags: ['gto'] },
    { id: 'mtt-007', name: 'Deep Stack MTT', focus: 'Decide how to play tournament hands when stacks are deep', category: 'MTT', difficulty: 2, icon: '□', tags: ['gto'] },
    { id: 'mtt-008', name: 'Short Stack Ninja', focus: 'Make decisions with 10 to 20 big blinds', category: 'MTT', difficulty: 3, icon: '⌁', tags: ['gto', 'math'] },
    { id: 'mtt-009', name: 'Resteal Wars', focus: 'Respond to all-in reraises', category: 'MTT', difficulty: 3, icon: '↻', tags: ['exploitative'] },
    { id: 'mtt-010', name: 'Squeeze Master', focus: 'Decide when to reraise after a raise and a call', category: 'MTT', difficulty: 4, icon: '▲', tags: ['exploitative'] },
    { id: 'mtt-011', name: 'Ante Theft', focus: 'Adjust your opens when there is a big-blind ante', category: 'MTT', difficulty: 2, icon: '●', tags: ['exploitative'] },
    { id: 'mtt-012', name: 'Big Stack Bully', focus: 'Apply pressure when you cover other stacks', category: 'MTT', difficulty: 3, icon: '▲', tags: ['exploitative'] },
    { id: 'mtt-013', name: 'Ladder Jump', focus: 'Decide when to wait for a payout jump', category: 'MTT', difficulty: 4, icon: '↑', tags: ['math', 'gto'] },
    { id: 'mtt-014', name: '3-Max Blitz', focus: 'Adjust your aggression with three players left', category: 'MTT', difficulty: 4, icon: '»', tags: ['gto'] },
    { id: 'mtt-015', name: 'Heads Up Duel', focus: 'Play the heads-up finish of a tournament', category: 'MTT', difficulty: 5, icon: '★', tags: ['gto', 'exploitative'] },
    { id: 'mtt-016', name: 'Chip & Chair', focus: 'Play when you have only a few big blinds', category: 'MTT', difficulty: 3, icon: '●', tags: ['math'] },
    { id: 'mtt-017', name: 'Blind Defense MTT', focus: 'Defend your big blind in tournaments', category: 'MTT', difficulty: 3, icon: '■', tags: ['gto'] },
    { id: 'mtt-018', name: 'Button Warfare', focus: 'Size pot-limit Omaha raises and count straight outs in tournament hands', category: 'MTT', difficulty: 3, icon: '●', tags: ['gto'] },
    { id: 'mtt-019', name: 'Stop & Go', focus: 'Choose when to call preflop and shove on the flop', category: 'MTT', difficulty: 3, icon: '▲', tags: ['exploitative'] },
    { id: 'mtt-020', name: 'Multi-way Bounty', focus: 'Combine pot odds and bounties in multiway hands', category: 'MTT', difficulty: 4, icon: '◆', tags: ['math'] },
    { id: 'mtt-021', name: 'Check-Shove Power', focus: 'Decide when to check and then raise all-in after the flop', category: 'MTT', difficulty: 4, icon: '▲', tags: ['gto'] },
    { id: 'mtt-022', name: 'Clock Management', focus: 'See how a blind increase changes your stack and orbits', category: 'MTT', difficulty: 2, icon: '○', tags: ['exploitative'] },
    { id: 'mtt-023', name: 'Registration Edge', focus: 'Compare prize equity with chip value when registering late', category: 'MTT', difficulty: 2, icon: '·', tags: ['math'] },
    { id: 'mtt-024', name: 'Triple Barrel', focus: 'Decide when to keep bluffing across three streets', category: 'MTT', difficulty: 4, icon: '◇', tags: ['exploitative'] },
    { id: 'tournament-prep', name: 'Tournament Prep', focus: 'See how payouts and stack sizes change decisions', category: 'MTT', difficulty: 3, icon: '□', tags: ['math', 'gto'] },
    { id: 'final-table-sim', name: 'Final Table Sim', focus: 'Compare prize equity at the final table', category: 'MTT', difficulty: 4, icon: '★', tags: ['math', 'gto'] },
    { id: 'mtt-025', name: 'Level 10: MTT Champion', focus: 'Make tournament decisions across different stacks and payouts', category: 'MTT', difficulty: 5, icon: '★', tags: ['gto', 'math', 'exploitative'], vipOnly: true },

    // ═══════════════════════════════════════════════════════════════════════
    // CASH GAMES (25)
    // ═══════════════════════════════════════════════════════════════════════
    { id: 'cash-001', name: 'Preflop Blueprint', focus: 'Choose which hands to open from each six-max position', category: 'CASH', difficulty: 2, icon: '♠', tags: ['gto'] },
    { id: 'cash-002', name: 'C-Bet Academy', focus: 'Choose a flop check or bet size at 80 BB effective after the blind checks', category: 'CASH', difficulty: 2, icon: '▲', tags: ['gto'] },
    { id: 'cash-003', name: 'Defense Matrix', focus: 'Choose your action when betting continues across streets', category: 'CASH', difficulty: 3, icon: '■', tags: ['gto'] },
    { id: 'cash-004', name: 'Value Extractor', focus: 'Decide which river hands can get called by worse hands', category: 'CASH', difficulty: 3, icon: '◆', tags: ['gto', 'exploitative'] },
    { id: 'cash-005', name: 'PLO Cash Decisions', focus: 'Size pot-limit Omaha raises and count straight outs in cash games', category: 'CASH', difficulty: 4, icon: '◇', tags: ['exploitative'] },
    { id: 'cash-006', name: 'Position Power', focus: 'Act last on the flop and compare checking back with betting at 80 BB effective', category: 'CASH', difficulty: 2, icon: '●', tags: ['gto'] },
    { id: 'cash-007', name: '3-Bet Pots', focus: 'Play hands in pots that were reraised preflop', category: 'CASH', difficulty: 3, icon: '▲', tags: ['gto'] },
    { id: 'cash-008', name: '4-Bet Wars', focus: 'Make decisions after a second preflop reraise', category: 'CASH', difficulty: 4, icon: '»', tags: ['gto', 'math'] },
    { id: 'cash-009', name: 'Deep Stack Cash', focus: 'Play cash hands with stacks over 200 big blinds', category: 'CASH', difficulty: 4, icon: '□', tags: ['gto'] },
    { id: 'cash-010', name: 'Short Stack Rat', focus: 'Make cash-game decisions with 40 big blinds', category: 'CASH', difficulty: 3, icon: '▼', tags: ['exploitative'] },
    { id: 'cash-011', name: 'Donk Defense', focus: 'Respond when an opponent leads into the raiser', category: 'CASH', difficulty: 3, icon: '◇', tags: ['exploitative'] },
    { id: 'cash-012', name: 'River Decisions', focus: 'Decide how to bet or respond on the river', category: 'CASH', difficulty: 4, icon: '·', tags: ['gto', 'math'] },
    { id: 'cash-013', name: 'Probe Betting', focus: 'Choose when to bet after the raiser checks back', category: 'CASH', difficulty: 3, icon: '○', tags: ['exploitative'] },
    { id: 'cash-014', name: 'Check-Raise Art', focus: 'Choose when to check and then raise', category: 'CASH', difficulty: 4, icon: '▲', tags: ['gto'] },
    { id: 'cash-015', name: 'Overbetting', focus: 'Choose when to bet more than the pot', category: 'CASH', difficulty: 4, icon: '▲', tags: ['gto'] },
    { id: 'cash-016', name: 'Multi-way Pots', focus: 'Adjust your decisions when three or more players see a flop', category: 'CASH', difficulty: 3, icon: '●', tags: ['gto'] },
    { id: 'cash-017', name: 'Rake Awareness', focus: 'Account for rake in cash-game decisions', category: 'CASH', difficulty: 3, icon: '■', tags: ['math'] },
    { id: 'cash-018', name: 'Blind vs Blind', focus: 'Play hands between the small and big blinds', category: 'CASH', difficulty: 3, icon: '»', tags: ['gto'] },
    { id: 'cash-019', name: 'Straddle Games', focus: 'Adjust to the extra blind in straddled pots', category: 'CASH', difficulty: 3, icon: '●', tags: ['exploitative'] },
    { id: 'cash-020', name: 'Table Selection', focus: 'Choose tables using lineup and game conditions', category: 'CASH', difficulty: 2, icon: '◆', tags: ['exploitative'] },
    { id: 'cash-021', name: 'Mixed Strategies', focus: 'Practice mixing flop checks and bet sizes at 80 BB effective after the blind checks', category: 'CASH', difficulty: 4, icon: '◆', tags: ['gto', 'math'] },
    { id: 'cash-022', name: 'Texture Reading', focus: 'Read flop suits and pairs before choosing how to play at 80 BB effective', category: 'CASH', difficulty: 3, icon: '○', tags: ['gto'] },
    { id: 'cash-023', name: 'Equity Denial', focus: 'Use bets to deny opponents a chance to improve', category: 'CASH', difficulty: 3, icon: '✕', tags: ['gto'] },
    { id: 'cash-024', name: 'Pot Control', focus: 'Manage pot size with medium-strength hands', category: 'CASH', difficulty: 3, icon: '◇', tags: ['gto'] },
    { id: 'cash-025', name: 'Level 10: Cash King', focus: 'Choose lines across the flop, turn and river in cash games', category: 'CASH', difficulty: 5, icon: '★', tags: ['gto', 'math', 'exploitative'], vipOnly: true },

    // ═══════════════════════════════════════════════════════════════════════
    // SPINS (10)
    // ═══════════════════════════════════════════════════════════════════════
    { id: 'spins-001', name: 'Hyper Opener', focus: 'Play the opening hands of a three-player Spin', category: 'SPINS', difficulty: 2, icon: '⌁', tags: ['gto'] },
    { id: 'spins-002', name: 'Jackpot Pressure', focus: 'Handle decisions in high-multiplier Spins', category: 'SPINS', difficulty: 4, icon: '◇', tags: ['exploitative'] },
    { id: 'spins-003', name: 'Button Limp', focus: 'Decide when to limp from the button', category: 'SPINS', difficulty: 3, icon: '◆', tags: ['exploitative'] },
    { id: 'spins-004', name: 'SNG Endgame', focus: 'Play when only two players remain', category: 'SPINS', difficulty: 3, icon: '★', tags: ['gto'] },
    { id: 'spins-005', name: 'Phase Shifting', focus: 'Adjust your decisions as stacks get shallower', category: 'SPINS', difficulty: 3, icon: '↻', tags: ['gto', 'math'] },
    { id: 'spins-006', name: 'Limp Trap', focus: 'Choose when to limp and call a raise', category: 'SPINS', difficulty: 3, icon: '○', tags: ['exploitative'] },
    { id: 'spins-007', name: '50/50 Survival', focus: 'Choose when to move all-in with 6 to 12 big blinds', category: 'SPINS', difficulty: 4, icon: '◇', tags: ['math', 'gto'] },
    { id: 'spins-008', name: 'Aggression Mode', focus: 'Choose where to apply pressure in Spins', category: 'SPINS', difficulty: 3, icon: '▲', tags: ['exploitative'] },
    { id: 'spins-009', name: 'Chip Lead Lock', focus: 'Protect a chip lead as the remaining payouts change', category: 'SPINS', difficulty: 3, icon: '■', tags: ['gto'] },
    { id: 'spins-010', name: 'Level 10: Spin Master', focus: 'Make decisions at different stack depths in a Spin', category: 'SPINS', difficulty: 5, icon: '↻', tags: ['gto', 'math', 'exploitative'], vipOnly: true },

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
    { id: 'adv-001', name: 'Solver Mimicry', focus: 'Practice decisions using solver-backed examples', category: 'ADVANCED', difficulty: 4, icon: '■', tags: ['gto'] },
    { id: 'adv-002', name: 'Suit & Blocker Lab', focus: 'Compare check-back frequencies with identical ranks and different suits', category: 'ADVANCED', difficulty: 4, icon: '✕', tags: ['gto', 'math'] },
    { id: 'adv-003', name: 'Node Locking', focus: 'Adjust your bets when an opponent favors one action too often', category: 'ADVANCED', difficulty: 5, icon: '■', tags: ['exploitative'], vipOnly: true },
    { id: 'adv-004', name: 'Range Construction', focus: 'Choose which hands fit each action in a range', category: 'ADVANCED', difficulty: 4, icon: '■', tags: ['gto'] },
    { id: 'adv-005', name: 'Frequency Math', focus: 'Work out how often to use each action', category: 'ADVANCED', difficulty: 4, icon: '■', tags: ['gto', 'math'] },
    { id: 'adv-006', name: 'EV Calculations', focus: 'Compare actions by their expected value', category: 'ADVANCED', difficulty: 4, icon: '■', tags: ['math'] },
    { id: 'adv-007', name: 'Indifference Theory', focus: 'Find when an opponent is indifferent between actions', category: 'ADVANCED', difficulty: 5, icon: '◇', tags: ['gto', 'math'], vipOnly: true },
    { id: 'adv-008', name: 'Range Advantage', focus: 'Compare which player has the stronger overall range', category: 'ADVANCED', difficulty: 4, icon: '▲', tags: ['gto'] },
    { id: 'adv-009', name: 'Nut Advantage', focus: 'Identify which player can hold more of the strongest hands', category: 'ADVANCED', difficulty: 4, icon: '◆', tags: ['gto'] },
    { id: 'adv-010', name: 'Board Coverage', focus: 'See which boards connect with each range', category: 'ADVANCED', difficulty: 4, icon: '◇', tags: ['gto'] },
    { id: 'adv-011', name: 'SPR Mastery', focus: 'Use the stack-to-pot ratio to plan the next bet', category: 'ADVANCED', difficulty: 3, icon: '▲', tags: ['math'] },
    { id: 'adv-012', name: 'MDF Defender', focus: 'Work out how often a range needs to defend', category: 'ADVANCED', difficulty: 4, icon: '■', tags: ['gto', 'math'] },
    { id: 'adv-013', name: 'Combo Counting', focus: 'Count possible combinations after accounting for known cards', category: 'ADVANCED', difficulty: 3, icon: '■', tags: ['math'] },
    { id: 'adv-014', name: 'Bet Sizing Theory', focus: 'Plan bet sizes across multiple streets', category: 'ADVANCED', difficulty: 4, icon: '■', tags: ['gto', 'math'] },
    { id: 'adv-015', name: 'Population Reads', focus: 'Adjust to patterns in how opponents play', category: 'ADVANCED', difficulty: 3, icon: '●', tags: ['exploitative'] },
    { id: 'adv-016', name: 'Exploit Ladder', focus: 'Choose a sizing or raise that punishes a repeated mistake', category: 'ADVANCED', difficulty: 4, icon: '↑', tags: ['exploitative'] },
    { id: 'quiz-gauntlet', name: 'Quiz Gauntlet', focus: 'Choose actions across cash, tournament and Spin hands', category: 'ADVANCED', difficulty: 5, icon: '⌁', tags: ['gto', 'math', 'exploitative'] },
    { id: 'adv-017', name: 'Capped Ranges', focus: 'Play when your range has few very strong hands', category: 'ADVANCED', difficulty: 4, icon: '□', tags: ['gto'] },
    { id: 'adv-018', name: 'Polarity Index', focus: 'Separate strong value hands from bluffs', category: 'ADVANCED', difficulty: 5, icon: '◇', tags: ['gto'], vipOnly: true },
    { id: 'adv-019', name: 'Solver Scripts', focus: 'Read the decisions shown in solver examples', category: 'ADVANCED', difficulty: 5, icon: '■', tags: ['gto'], vipOnly: true },
    { id: 'hand-lab', name: 'Hand Lab V2', focus: 'Use hand strength and board texture to choose a postflop action', category: 'ADVANCED', difficulty: 4, icon: '◇', tags: ['math', 'gto'] },
    { id: 'bluff-catcher', name: 'Bluff Catcher', focus: 'Use ranges and defense frequencies to evaluate river calls', category: 'ADVANCED', difficulty: 4, icon: '◇', tags: ['math', 'exploitative'] },
    { id: 'mixed-strategy-lab', name: 'Mixed Strategy Lab', focus: 'Compare how often to use two actions on the turn or river', category: 'ADVANCED', difficulty: 5, icon: '■', tags: ['math', 'gto'] },
    { id: 'study-group', name: 'Study Group', focus: 'Review decisions from cash games and tournaments', category: 'ADVANCED', difficulty: 3, icon: '●', tags: ['gto'] },
    { id: 'adv-020', name: 'Level 10: GTO Apex', focus: 'Apply strategy from cash games, tournaments and Spins', category: 'ADVANCED', difficulty: 5, icon: '★', tags: ['gto', 'math', 'exploitative'], vipOnly: true },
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
    TRAINING_LIBRARY.find(g => g.id === slug) || TRAINING_LIBRARY.find(g => toSlug(g.name) === slug);

export const getGamesByTag = (tag) =>
    TRAINING_LIBRARY.filter(g => g.tags?.includes(tag));

export const getBossGames = () =>
    TRAINING_LIBRARY.filter((g) => g.name.startsWith('Level 10:'));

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
