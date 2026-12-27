/**
 * cheatSheetData.js
 * ===========================================================================
 * Static reference tables, presets, and etiquette rules extracted from
 * CheatSheetDrawer.jsx for clean modular separation and maintainability.
 * ===========================================================================
 */

export const HAND_RANKINGS = Object.freeze([
  { rank: 1, name: 'Royal Flush', example: 'A♠ K♠ Q♠ J♠ T♠', note: 'Highest possible hand; unbeatable.' },
  { rank: 2, name: 'Straight Flush', example: '9♥ 8♥ 7♥ 6♥ 5♥', note: 'Five in sequence, same suit.' },
  { rank: 3, name: 'Four Of A Kind', example: 'Q♠ Q♥ Q♦ Q♣ A♠', note: 'Quads + highest kicker.' },
  { rank: 4, name: 'Full House', example: 'K♠ K♥ K♦ 7♣ 7♠', note: 'Three of a kind + pair (trips break ties first).' },
  { rank: 5, name: 'Flush', example: 'A♦ J♦ 8♦ 5♦ 2♦', note: 'Any 5 same suit; beats a Straight.' },
  { rank: 6, name: 'Straight', example: '8♣ 7♦ 6♥ 5♠ 4♣', note: '5 in sequence, mixed suits (A-2-3-4-5 is lowest).' },
  { rank: 7, name: 'Three Of A Kind', example: '9♠ 9♥ 9♦ A♣ J♠', note: 'Set (pocket pair) or Trips (board pair).' },
  { rank: 8, name: 'Two Pair', example: 'A♠ A♣ T♥ T♦ K♠', note: 'Highest pair wins; then 2nd pair; then kicker.' },
  { rank: 9, name: 'One Pair', example: 'J♥ J♣ A♠ 9♦ 4♣', note: '3 kickers play; never forget your kicker.' },
  { rank: 10, name: 'High Card', example: 'A♠ K♦ 9♣ 6♥ 2♠', note: 'No pair, straight or flush. Compare ranks from highest to lowest.' },
]);

export const HAND_LADDER = HAND_RANKINGS;

export const POT_ODDS_ROWS = Object.freeze([
  { label: '1/4 Pot Bet', bet: 25, pot: 100 },
  { label: '1/3 Pot Bet', bet: 33.33, pot: 100 },
  { label: '1/2 Pot Bet', bet: 50, pot: 100 },
  { label: '2/3 Pot Bet', bet: 66.67, pot: 100 },
  { label: 'Full Pot Bet', bet: 100, pot: 100 },
  { label: '1.5x Overbet', bet: 150, pot: 100 },
]);

export const MAGIC_FOUR_NUMBERS = Object.freeze([
  { label: '1/3 Pot Bet', pctText: '20%', note: 'Need 1 In 5 Wins' },
  { label: '1/2 Pot Bet', pctText: '25%', note: 'Need 1 In 4 Wins' },
  { label: '2/3 Pot Bet', pctText: '29%', note: 'Need 2 In 7 Wins' },
  { label: 'Full Pot Bet', pctText: '33%', note: 'Need 1 In 3 Wins' },
]);

export const OUTS_ROWS = Object.freeze([
  { draw: 'Pocket Pair To Set', outs: 2 },
  { draw: 'Gutshot Straight Draw', outs: 4 },
  { draw: 'Two Overcards', outs: 6 },
  { draw: 'Open-Ended Straight Draw (OESD)', outs: 8 },
  { draw: 'Flush Draw', outs: 9 },
  { draw: 'Flush + Gutshot Combo', outs: 12 },
  { draw: 'Flush + OESD Monster Draw', outs: 15 },
]);

export const MATH_SHORTCUTS = Object.freeze({
  potOddsRows: POT_ODDS_ROWS,
  magicFourNumbers: MAGIC_FOUR_NUMBERS,
  outsRows: OUTS_ROWS,
});

export const ETIQUETTE_RULES = Object.freeze([
  'One-Chip Rule: Facing a bet with no chips already in this round, one silent oversized chip calls. Announce a raise first.',
  'No String Bets: Announce your raise amount verbally OR move all chips in ONE continuous motion.',
  'Verbal Is Binding: Saying "Call", "Raise", or "All-In" in turn locks your action immediately.',
  'Act In Turn: Never fold, check, or gesture before the action reaches your seat.',
  'Protect Your Cards: Keep your cards visible and protected. If swept away, they must be clearly identifiable to be recovered.',
  'One Player To A Hand: Never discuss folded cards, react to the board, or advise anyone mid-hand.',
  'Showdown Order: If nobody is all-in, the last river bettor or raiser shows first. If the river checks through, start with the first remaining player left of the button.',
  'No Slowrolling: Flip winning hands promptly at showdown - stalling to tease is bad form.',
  'Big Chips Visible: Keep large denominations clearly visible and identifiable, for example in front.',
  'When In Doubt, Call Floor: Stay calm and ask the dealer to call the Floor Director for any rule dispute.',
]);

export const ETIQUETTE_LAWS = ETIQUETTE_RULES;

export const TOP_FIVE_TDA = Object.freeze([
  { title: '1. Verbal Is Binding', detail: 'In-turn words ("Call", "Raise", "All-In") lock your action immediately.' },
  { title: '2. One-Chip Rule', detail: 'Facing a bet with no chips in this round, a silent oversized chip calls. Announce a raise first.' },
  { title: '3. No String Bets', detail: 'Declare your total verbally OR push all chips in one single forward motion.' },
  { title: '4. Protect Your Cards', detail: 'Protect your cards with a chip. Call the floor immediately if they are swept away.' },
  { title: '5. One Player To A Hand', detail: 'Never coach, react to the board, or discuss folded cards during live action.' },
]);

export const TRICKY_SHOWDOWNS = Object.freeze([
  {
    id: 'flush-vs-straight',
    label: 'Flush Vs Straight',
    verdict: 'Flush Wins (#5 Beats #6)',
    explanation: 'Any 5-card Flush always beats any Straight, even an Ace-high Broadway Straight.',
  },
  {
    id: 'two-pair-kicker',
    label: 'Two Pair Kicker',
    verdict: 'Best 5th Card Kicker Wins',
    explanation: 'In Hold’em, compare the higher pair first, then the lower pair. If both pairs match, compare kickers. Equal kicker ranks split the pot.',
  },
  {
    id: 'wheel-straight',
    label: 'Wheel Straight (A-5)',
    verdict: '6-High Straight Beats Wheel (A-2-3-4-5)',
    explanation: 'In A-2-3-4-5, the Ace plays low as a 1, making it a 5-high Straight - the lowest possible Straight.',
  },
  {
    id: 'full-house-trips',
    label: 'Full House Tiebreak',
    verdict: 'Higher Three-Of-A-Kind Wins First',
    explanation: 'K-K-K-2-2 beats Q-Q-Q-A-A every time. The pair only matters if both players hold the exact same trips.',
  },
]);

export const BOOKMARK_TYPE_LABELS = Object.freeze({
  takeaway: 'Key Takeaway',
  trap: 'Beginner Trap',
  proTip: 'Winning Habit',
});

export const SHOWDOWN_PRESETS = Object.freeze([
  {
    id: 'kicker-battle',
    label: 'Kicker Battle (A7 vs A6 on A-K-K)',
    note: 'Both players share Two Pair (Aces & Kings), so the 5th card kicker decides the winner.',
    playerA: ['As', '7h'],
    playerB: ['Ad', '6c'],
    board: ['Ac', 'Ks', 'Kd', '5h', '2s'],
  },
  {
    id: 'counterfeited-two-pair',
    label: 'Counterfeited Two Pair',
    note: 'Player A flopped Two Pair (6s & 4s), but running Kings paired the board and counterfeited the 4s.',
    playerA: ['6s', '4c'],
    playerB: ['As', '6d'],
    board: ['6h', '4d', '2c', 'Ks', 'Kd'],
  },
  {
    id: 'board-plays-chop',
    label: 'Board Plays Chopped Pot',
    note: 'All 5 community cards form an Ace-High Broadway Straight, so both players play the board and chop.',
    playerA: ['2h', '2d'],
    playerB: ['9c', '8h'],
    board: ['As', 'Ks', 'Qs', 'Jd', 'Tc'],
  },
  {
    id: 'flush-vs-straight',
    label: 'Flush vs Straight',
    note: 'A 5-card Flush (#5) beats every Straight (#6), including strong top-end connected boards.',
    playerA: ['Ah', '4h'],
    playerB: ['Js', 'Td'],
    board: ['9h', '8h', '7c', '6s', '2h'],
  },
]);

export const EQUITY_PRESETS = Object.freeze([
  {
    id: 'aa-vs-kk-preflop',
    label: 'AA vs KK Preflop',
    note: 'Classic preflop cooler: Pocket Aces dominate Pocket Kings by roughly 82% to 18%.',
    hero: ['As', 'Ah'],
    villain: ['Ks', 'Kh'],
    boardCount: 0,
    board: ['7c', '4d', '2s', '9h', 'Jc'],
  },
  {
    id: 'aks-vs-qq-flop',
    label: 'AKs vs QQ Flop',
    note: 'Exact 990-runout flop math: Ace-King suited with a Nut Flush Draw and two overcards is actually a favorite over Pocket Queens.',
    hero: ['As', 'Ks'],
    villain: ['Qh', 'Qd'],
    boardCount: 3,
    board: ['9s', '6s', '2c', '4d', 'Jh'],
  },
  {
    id: 'flush-draw-vs-top-pair',
    label: 'Flush Draw vs Top Pair',
    note: 'Exact 990-runout flop math: Nut Flush Draw with an Ace overcard holds strong live equity against Top Pair.',
    hero: ['Ah', '8h'],
    villain: ['Kd', 'Qd'],
    boardCount: 3,
    board: ['Kh', '5h', '2c', '9s', '3d'],
  },
  {
    id: 'turn-combo-vs-set',
    label: 'Combo Draw vs Set (Turn)',
    note: 'Exact 44-runout turn math: Open-Ended Straight + Flush Draw with one card to come against a flopped Set of Sixes.',
    hero: ['Th', '9h'],
    villain: ['6s', '6d'],
    boardCount: 4,
    board: ['Jh', '8h', '6c', '2d', '3s'],
  },
]);

export const STARTING_HAND_TIERS = Object.freeze([
  { tier: 'Tier 1: Premiums', hands: 'AA, KK, QQ, JJ, AKs, AKo', play: 'Open / 3-Bet From Any Seat' },
  { tier: 'Tier 2: Strong', hands: 'TT, 99, AQs, AJs, KQs, AQo', play: 'Open From All Seats; Value-Driven' },
  { tier: 'Tier 3: Playable', hands: '88-66, ATs, KJs, QJs, JTs, T9s, 98s', play: 'Open From Middle / Late Position' },
  { tier: 'Tier 4: Late Speculative', hands: '55-22, A9s-A2s, 87s, 76s, 65s', play: 'Best On Cutoff / Button Deep-Stacked' },
]);

export const POSITION_CHEAT_ROWS = Object.freeze([
  { seat: 'UTG (Under The Gun)', open: 'About 15%', note: 'First to act preflop. Play tightest - premiums, strong pairs & top broadways.' },
  { seat: 'HJ / MP (Hijack / Middle)', open: 'About 20-24%', note: 'Add suited broadways, medium pairs & top suited connectors.' },
  { seat: 'CO (Cutoff)', open: 'About 28%', note: 'Second-best seat. Only the Button has position on you.' },
  { seat: 'BTN (Dealer Button)', open: 'About 42%+', note: 'Acts last on the first pass of each postflop street when still in the hand.' },
  { seat: 'SB (Small Blind)', open: 'Raise Or Fold', note: 'At a full table the small blind acts first after the flop if still in.' },
  { seat: 'BB (Big Blind)', open: 'Defend Wide', note: 'Your posted blind counts toward a call. If everyone folds, you win a walk.' },
]);
