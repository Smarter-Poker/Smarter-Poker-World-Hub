/**
 * ZERO-TO-HERO POKER ACADEMY - PHASE 3 LESSON CONTENT
 * ═══════════════════════════════════════════════════════════════════════════
 * Phase 3: Preflop Strategy & Core Math (Days 11–16)
 * Courses 3.1 – 3.4 | Lessons lesson-3-1-1 through lesson-3-4-5 (20 lessons)
 *
 * Plain JS, no JSX. Every pot-odds, outs, combo, EV, implied-odds, and SPR
 * figure is computed dynamically via `pokerMath.js` so prose never drifts
 * from the underlying arithmetic.
 *
 * PROVENANCE:
 *   Authored Poker Foundations Curriculum. Smarter.Poker is play-credit only
 *   with no real-money gambling. Progress is tracked with Mastery %, Badges,
 *   Streaks, Certificates, and Server-Awarded Diamonds.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import {
  UNSEEN_ON_FLOP,
  UNSEEN_ON_TURN,
  bluffBreakEven,
  callEV,
  calledThreeBetPot,
  choose,
  combosWithDead,
  hitByRiver,
  hitOnRiver,
  hitOnTurn,
  impliedOddsNeeded,
  minimumDefenseFrequency,
  num,
  pct,
  priceOfCall,
  requiredEquity,
  ruleOfFour,
  ruleOfTwo,
  stackToPot,
} from '../../../lib/learn/pokerMath.js';

// ─── Pre-Computed Exact Figures From pokerMath.js ───────────────────────────

const TOTAL_COMBOS = choose(52, 2); // 1326
const PAIR_COMBOS = combosWithDead('AA'); // 6
const SUITED_COMBOS = combosWithDead('AKs'); // 4
const OFFSUIT_COMBOS = combosWithDead('AKo'); // 12
const AK_WITH_ACE_BLOCKER = combosWithDead('AK', ['As']); // 12
const AA_WITH_ACE_BLOCKER = combosWithDead('AA', ['As']); // 3
const KK_FULL = combosWithDead('KK'); // 6

const POT_ODDS_THIRD = pct(requiredEquity(1, 3)); // 20%
const POT_ODDS_HALF = pct(requiredEquity(1, 2)); // 25%
const POT_ODDS_TWO_THIRDS = pct(requiredEquity(2, 3)); // 28.6%
const POT_ODDS_FULL = pct(requiredEquity(1, 1)); // 33.3%

const BB_DEFENSE_VS_25 = pct(priceOfCall(1.5, 4)); // 27.3%
const COLD_CALL_VS_25 = pct(priceOfCall(2.5, 4)); // 38.5%
const BB_DEFENSE_VS_30 = pct(priceOfCall(2, 4.5)); // 30.8%

const SQUEEZE_BLUFF_BE = pct(bluffBreakEven(12, 6.5)); // 64.9%
const THREE_BET_MDF_SMALL = pct(minimumDefenseFrequency(6.5, 4)); // 38.1%

const FLUSH_TURN = pct(hitOnTurn(9));
const FLUSH_RIVER = pct(hitOnRiver(9));
const FLUSH_BY_RIVER = pct(hitByRiver(9));
const FLUSH_R4 = pct(ruleOfFour(9));
const FLUSH_R2 = pct(ruleOfTwo(9));

const OESD_TURN = pct(hitOnTurn(8));
const OESD_RIVER = pct(hitOnRiver(8));
const OESD_BY_RIVER = pct(hitByRiver(8));
const OESD_R4 = pct(ruleOfFour(8));
const OESD_R2 = pct(ruleOfTwo(8));

const GUTSHOT_TURN = pct(hitOnTurn(4));
const GUTSHOT_RIVER = pct(hitOnRiver(4));
const GUTSHOT_BY_RIVER = pct(hitByRiver(4));
const GUTSHOT_R4 = pct(ruleOfFour(4));
const GUTSHOT_R2 = pct(ruleOfTwo(4));

const SET_TURN = pct(hitOnTurn(2));
const SET_RIVER = pct(hitOnRiver(2));
const SET_BY_RIVER = pct(hitByRiver(2));
const SET_R4 = pct(ruleOfFour(2));
const SET_R2 = pct(ruleOfTwo(2));

const COMBO_DRAW_BY_RIVER = pct(hitByRiver(15));
const COMBO_DRAW_R4 = pct(ruleOfFour(15));

const FLOP_SET_PROB = 1 - choose(48, 3) / choose(50, 3); // about 11.8%
const FLOP_SET_PCT = pct(FLOP_SET_PROB);
const SET_MINE_IMPLIED_EXTRA = num(impliedOddsNeeded(3, 4.5, FLOP_SET_PROB), 1);

const EV_FLUSH_ALLIN_CALL = num(callEV(hitByRiver(9), 150, 50), 1);
const EV_FLUSH_TURN_CALL_HALF = num(callEV(hitOnRiver(9), 150, 50), 1);
const IMPLIED_FLUSH_TURN_HALF = num(impliedOddsNeeded(50, 150, hitOnRiver(9)), 1);

const THREE_BET_POT_9 = calledThreeBetPot(9, 1.5); // 19.5
const SPR_3BET_100 = num(stackToPot(91, THREE_BET_POT_9), 1); // 4.7
const SPR_4BET_100 = num(stackToPot(76, calledThreeBetPot(24, 1.5)), 1); // 1.5
const SPR_SRP_100 = num(stackToPot(97.5, 5.5), 1); // 17.7
const SPR_LIVE_MED = num(stackToPot(188, 27), 1); // 7

export const PHASE_3_LESSONS = Object.freeze({
  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 3.1: STARTING HAND STRENGTH & THE 169 MATRIX
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-3-1-1': {
    id: 'lesson-3-1-1',
    phaseNumber: 3,
    headline: 'Read a Starting-Hand Chart',
    summary:
      'Each square represents two starting ranks. Pairs run down the diagonal. Suited and offsuit versions of a hand sit on opposite sides.',
    workedExample:
      'Find AA on a starting-hand chart, then AKs and AKo. The last two share their ranks but occupy separate cells because only one has matching suits.',
    durationMin: 5,
    sections: [
      {
        heading: 'Turning 1,326 Card Combinations Into One Visual Map',
        paragraphs: [
          `A standard 52-card deck deals ${TOTAL_COMBOS} distinct two-card starting combinations. Memorizing ${TOTAL_COMBOS} separate hands would be impossible, so poker players compress them into 169 strategically distinct hand classes arranged in a 13x13 grid from Aces (top-left) down to Deuces (bottom-right).`,
          'Because all four suits are equal in Texas Hold’em, A♠ K♠ plays identically to A♥ K♥ before the flop. Grouping equivalent suit combinations turns chaos into a clean color-coded map.',
        ],
        bullets: [
          `The Diagonal (Top-Left To Bottom-Right): All 13 pocket pairs (AA through 22). Every pocket pair has ${PAIR_COMBOS} exact combinations.`,
          `Upper-Right Triangle (Above The Diagonal): All 78 suited non-pair hands (AKs, QJs, 76s). Each suited hand has only ${SUITED_COMBOS} combinations (one per suit).`,
          `Lower-Left Triangle (Below The Diagonal): All 78 offsuit non-pair hands (AKo, KQo, 72o). Each offsuit hand has ${OFFSUIT_COMBOS} combinations - 3x more frequent than its suited cousin.`,
        ],
        cards: ['As', 'Ks', 'Ah', 'Kd'],
        mathBox: {
          formula: '13 pairs × 6 + 78 suited × 4 + 78 offsuit × 12',
          inputs: `Pair = ${PAIR_COMBOS} combos | Suited = ${SUITED_COMBOS} combos | Offsuit = ${OFFSUIT_COMBOS} combos`,
          result: `${13 * PAIR_COMBOS} + ${78 * SUITED_COMBOS} + ${78 * OFFSUIT_COMBOS} = ${TOTAL_COMBOS} total starting hands`,
        },
      },
      {
        heading: 'How To Spot Strong Regions At A Glance',
        paragraphs: [
          'The upper-left corner holds the raw high-card powerhouses (AA, KK, QQ, AKs, AKo). Moving right along the top row keeps an Ace while dropping the kicker (AQs down to A2s). Moving down the diagonal tracks pocket pairs from Aces to Deuces.',
          'Notice why the upper-right triangle gets shaded much further out than the lower-left triangle on winning charts: suited hands stay playable far longer than offsuit hands, and because offsuit cells contain 12 combos each, adding junky offsuit hands bloats your range rapidly.',
        ],
        bullets: [
          'Read row-then-column: row A, column K above the diagonal is AKs; row K, column A below the diagonal is AKo.',
          'Check the combo weight: playing just one offsuit cell (12 combos) adds as many hands as three entire suited cells (4 combos each).',
          'Use the Smarter.Poker 169-Hand Matrix Lab in this course to practice clicking zones until reading a chart feels automatic.',
        ],
      },
    ],
    keyTakeaways: [
      `All ${TOTAL_COMBOS} starting hands compress cleanly into 169 cells on a 13x13 grid.`,
      `Diagonal = Pocket Pairs (${PAIR_COMBOS} combos each); Upper-Right = Suited (${SUITED_COMBOS} combos); Lower-Left = Offsuit (${OFFSUIT_COMBOS} combos).`,
      'Offsuit hands occur 3 times more often than suited hands, so leaks in the lower-left triangle cost far more chips over time.',
    ],
    mythBuster: {
      myth: 'Every square in a poker hand chart happens equally often at the table.',
      truth: `Not even close. You are dealt AKo (${OFFSUIT_COMBOS} combos) three times as often as AKs (${SUITED_COMBOS} combos) and twice as often as Pocket Aces (${PAIR_COMBOS} combos).`,
    },
    beginnerTrap:
      'Confusing the upper-right suited triangle with the lower-left offsuit triangle and accidentally opening hands like J8o or Q7o from early position because they looked near the middle of a chart.',
    proTip:
      'When glancing at any preflop range chart, look at the bottom-most pocket pair, the lowest suited Ace, and the cutoff offsuit Broadway first - those three anchor points let you reconstruct the entire range from memory.',
    lingoSlugs: ['combo', 'range', 'vpip'],
    quickCheck: {
      prompt: 'Where do suited hands live on a standard 13x13 poker hand matrix, and how many exact combinations does each suited cell represent?',
      options: [
        'Lower-left triangle below the diagonal; 12 combinations each',
        'Along the main diagonal; 6 combinations each',
        'Upper-right triangle above the diagonal; 6 combinations each',
        'Upper-right triangle above the diagonal; 4 combinations each',
      ],
      answerIndex: 3,
      feedback: `Suited hands always occupy the upper-right triangle above the pocket-pair diagonal, and each suited class (such as AQs) has exactly ${SUITED_COMBOS} combinations - one for spades, hearts, diamonds, and clubs.`,
    },
  },

  'lesson-3-1-2': {
    id: 'lesson-3-1-2',
    phaseNumber: 3,
    headline: 'Compare Starting Hands',
    summary:
      'A pair is already made. High cards can make strong pairs, while close ranks and matching suits can help make straights and flushes.',
    workedExample:
      'Compare a pair of aces with seven-two in different suits. The aces start with a made pair. Seven-two usually needs more help from the board.',
    durationMin: 6,
    sections: [
      {
        heading: 'Grouping The 169 Matrix Into 5 Playable Tiers',
        paragraphs: [
          'Winning beginners do not guess hand strength from scratch every deal. They mentally stamp their two hole cards into one of five tiers before checking their seat at the table.',
          'Each tier has a distinct job: some hands build massive pots immediately, some thrive in position with multiway playability, and the bottom tier belongs straight in the muck.',
        ],
        bullets: [
          'Tier 1 - Premium Monsters (about 3% of hands): AA, KK, QQ, JJ, AKs, AKo. Raise from every seat and happily play big pots.',
          'Tier 2 - Strong Broadways & High Pairs (about 7%): TT, 99, AQs, AQo, AJs, KQs. Profitable opens everywhere; strong enough to call or 3-bet depending on seat.',
          'Tier 3 - Solid Playables (about 12%): 88-66, ATs, AJo, KJs, KQo, QJs, JTs. Great middle-to-late position opens and button value hands.',
          'Tier 4 - Speculative & Late-Position Hands (about 15%): 55-22, A9s-A2s, KTs, QTs, T9s, 98s, 87s, 76s. Shine on the Cutoff and Button or in deep-stack spots with strong implied odds.',
          'Tier 5 - Trash & Auto-Folds (about 63%): Offsuit rag Aces (A7o-A2o), disconnected junk (K5o, Q4o, J3o, 94o, 72o). Fold immediately unless you get a free Big Blind check.',
        ],
        cards: ['Ah', 'Ad', 'Ks', 'Qs'],
      },
      {
        heading: 'Why Tier Boundaries Shift With Your Seat',
        paragraphs: [
          'Your hand tier never changes in isolation, but how many tiers you unlock expands as you move closer to the Dealer Button. Under the Gun (UTG) unlocks mostly Tiers 1 and 2 plus the top of Tier 3. On the Button, you unlock Tiers 1 through 4.',
          'Crucially, Tier 5 stays folded in almost every seat. Eliminating Tier 5 voluntary calls is the fastest way to stop leaking play-credit chips at low-stakes tables.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN'],
          label: 'Tier Unlocks Expand Clockwise',
          note: 'UTG plays Tiers 1-2 + top Tier 3; BTN unlocks Tiers 1-4; Tier 5 folds everywhere.',
        },
      },
    ],
    keyTakeaways: [
      'Sort every starting hand into one of 5 tiers before looking at the chips.',
      'Tier 1 (AA-JJ, AK) plays aggressively from every seat; Tier 5 (about 63% of all hands) is an automatic fold.',
      'Speculative hands (small pairs, suited connectors, suited wheel Aces) belong mostly in late position where you see how opponents act first.',
    ],
    mythBuster: {
      myth: 'Any Ace or any two face cards is automatically a strong hand worth playing from any seat.',
      truth: 'Offsuit weak Aces like A6o and offsuit ragged Kings like K7o sit firmly in Tier 5 from early and middle seats because they get dominated whenever they make top pair.',
    },
    beginnerTrap:
      'Over-valuing offsuit broadway traps like KJo, QJo, or ATo from Under the Gun, where facing a 3-bet forces you to fold or bleed chips out of position.',
    proTip:
      'When you look down at two cards, name the tier silently in one second ("Tier 2" or "Tier 5"). Fast categorization prevents emotional calls when you are bored.',
    lingoSlugs: ['range', 'rfi', 'in-position'],
    quickCheck: {
      prompt: 'Which starting hand belongs in Tier 5 (Auto-Fold from early/middle seats) rather than Tier 3 or Tier 4?',
      options: [
        'AQs',
        'JTs',
        'K6o',
        '88',
      ],
      answerIndex: 2,
      feedback: 'K6o is an offsuit disconnected hand with severe kicker domination issues and poor playability. JTs, 88, and AQs all belong in playable tiers with strong equity or postflop flexibility.',
    },
  },

  'lesson-3-1-3': {
    id: 'lesson-3-1-3',
    phaseNumber: 3,
    headline: 'Look for Connected Cards',
    summary:
      'Matching suits create flush possibilities. Nearby ranks create straight possibilities. Check the ranks and your position before deciding to enter.',
    workedExample:
      'Eight-seven of hearts can make a flush with three more hearts. It can also make a straight on a board containing six, nine and ten.',
    durationMin: 5,
    sections: [
      {
        heading: 'The Real Math Behind "They Were Suited!"',
        paragraphs: [
          'Every poker room hears the same justification after a bad call: "I had to call, they were suited!" In reality, turning an offsuit hand into a suited hand adds only about 2.5% to 3.5% raw hot-and-cold preflop equity - roughly the difference between winning 45% and 48% at showdown.',
          'Why is the raw boost so modest? Because you flop a completed flush less than 1% of the time (about 0.84%), and even when you flop a four-card flush draw (about 10.9% of flops), you still need to hit one of 9 unseen cards.',
        ],
        bullets: [
          `Once you DO flop a flush draw (9 outs), your chance to complete it by the river is ${FLUSH_BY_RIVER} (${FLUSH_TURN} on the turn alone).`,
          'The real gift of suitedness is playability and equity realization: backdoor flush draws let you continue profitably on flops where offsuit hands must fold.',
          'Nut flush potential matters hugely: A5s can win a giant pot with the Ace-high flush, whereas 74s risks losing a stack flush-over-flush.',
        ],
        cards: ['As', '5s', '9h', '8h'],
        mathBox: {
          formula: 'Flop flush draw (9 outs) equity by river = 1 − (38/47 × 37/46)',
          inputs: `9 clean flush outs with ${UNSEEN_ON_FLOP} unseen flop cards and ${UNSEEN_ON_TURN} unseen turn cards`,
          result: `${FLUSH_BY_RIVER} by the river (${FLUSH_TURN} on turn)`,
          ruleOf4And2: `Rule of 4 estimate: ${FLUSH_R4}`,
        },
      },
      {
        heading: 'Connectivity & Gap Penalties',
        paragraphs: [
          'Connected cards like 9♠ 8♠ can flop open-ended straight draws on four different board textures (Q-J-T down to 7-6-5), whereas a two-gapper like 9♠ 6♠ makes far fewer open-ended straights and far more fragile gutshots.',
          'Middle suited connectors (T9s, 98s, 87s, 76s) work best in position with deep stacks (80BB+) so you get paid big when you disguise a hidden straight or two pair.',
        ],
        bullets: [
          'Zero-gap connectors (JTs, T9s, 98s, 87s) maximize 8-out open-ended straight draws.',
          'High cards still outrank connectivity: KQo has dramatically more raw equity than 76s.',
          'Low suited trash like 93s or K2s rarely makes a straight AND makes vulnerable flushes or dominated pairs - keep folding them.',
        ],
      },
    ],
    keyTakeaways: [
      'Suitedness adds only about 2.5%-3.5% raw preflop equity - never enough to rescue a garbage offsuit hand like Q3s or J4s.',
      'Suitedness shines through postflop playability: flush draws, backdoor draws, and semi-bluffing opportunities.',
      'Suited Aces (A5s-A2s) and zero-gap suited connectors (JTs-76s) beat ragged suited hands because they make nut flushes and clean straights.',
    ],
    mythBuster: {
      myth: 'Any two suited cards (like K3s or 83s) are worth calling a raise because you can hit a flush.',
      truth: 'You flop a flush under 1% of the time and a flush draw only about 11% of the time. Calling raises with disconnected suited rags bleeds chips whenever you flop a weak pair or miss.',
    },
    beginnerTrap:
      'Calling 3-bets out of position with hands like 65s or Q8s purely because they are suited, then check-folding 70%+ of flops.',
    proTip:
      'Think of suitedness as a tie-breaker that upgrades a borderline playable hand (like A5o → A5s or KTo → KTs), never as a magic wand that turns junk into gold.',
    lingoSlugs: ['equity', 'backdoor-draw', 'implied-odds'],
    quickCheck: {
      prompt: 'Roughly how much raw preflop equity does being suited add to a starting hand compared to its offsuit version?',
      options: [
        'Zero - suits have no effect on equity',
        'About 2.5% to 3.5%',
        'About 10% to 12%',
        'About 15% to 20%',
      ],
      answerIndex: 1,
      feedback: 'Being suited adds only about 2.5% to 3.5% raw preflop equity. Its bigger strategic benefit is postflop playability through flush draws and backdoor draws when paired with decent ranks or connectivity.',
    },
  },

  'lesson-3-1-4': {
    id: 'lesson-3-1-4',
    phaseNumber: 3,
    headline: 'When a Pair Is Second Best',
    summary:
      'Two players can pair the same high card. If one holds ace-king and the other ace-five, the king often decides who wins.',
    workedExample:
      'You hold ace-five and your opponent holds ace-king. On ace-nine-three-two-eight with no flush, both have a pair of aces. The king beats your kicker.',
    durationMin: 6,
    sections: [
      {
        heading: 'What Domination Means At The Table',
        paragraphs: [
          'A hand is dominated when your opponent shares your high card but holds a bigger kicker - for example, your A♦ 5♣ versus their A♠ Q♠, or your K♥ 8♦ versus their K♠ J♠.',
          'Before the flop, A5o is roughly a 3-to-1 underdog against AQ. Worse, the flop disguises your danger: when the flop comes A♣ 9♦ 3♠, you feel thrilled to see top pair, while your opponent quietly holds the exact same pair with a crushing kicker.',
        ],
        bullets: [
          'When you are dominated and miss the flop, you fold and lose a small pot.',
          'When you are dominated and hit your Ace or King, you often lose a massive pot because you cannot easily fold top pair.',
          `On an A-9-3 flop with A5o vs AQo, you have only 3 remaining Fives (roughly ${pct(hitByRiver(3))} to improve by the river) to outdraw them!`,
        ],
        cards: ['Ad', '5c', 'As', 'Qs'],
        mathBox: {
          formula: '3 kicker outs (remaining 5s) from flop to river',
          inputs: `3 clean outs out of ${UNSEEN_ON_FLOP} unseen flop cards`,
          result: `${pct(hitByRiver(3))} chance to spike a 5 by the river (${pct(hitOnTurn(3))} on turn)`,
          ruleOf4And2: `Rule of 4 estimate: ${pct(ruleOfFour(3))}`,
        },
      },
      {
        heading: 'Reverse Implied Odds: Winning Small Pots, Losing Giant Ones',
        paragraphs: [
          'Implied odds measure the extra chips you expect to win when you hit your hand. Reverse implied odds are the dangerous mirror image: the extra chips you expect to LOSE when you make a good-looking second-best hand.',
          'Offsuit Broadway traps (KTo, QTo, JTo against early raises) and weak offsuit Aces (A8o-A2o) carry brutal reverse implied odds. By contrast, a small pocket pair like 55 has clean implied odds: either you flop a monster set and stack someone, or you miss and fold cheaply.',
        ],
        bullets: [
          'Ask before calling a raise: "If I hit top pair, will I be happy playing a big pot?" If the answer is no, fold preflop.',
          'Against an Under the Gun raise, hands like A9o, KJo, and QJo are classic domination traps.',
          'Notice how A5s differs from A5o: suited A5s can make the nut flush and wheel straight, giving it real ways to beat AK and AQ.',
        ],
      },
    ],
    keyTakeaways: [
      'Domination happens when an opponent shares your high card with a stronger kicker (A5o vs AQ, K8o vs KJ).',
      'Hands with high reverse implied odds win small pots when ahead and lose huge pots when behind.',
      'Folding dominated offsuit Aces (A8o-A2o) and weak Kings (K9o-K2o) against raises saves more chips than almost any postflop trick.',
    ],
    mythBuster: {
      myth: 'Calling a raise with A7o is fine because if an Ace flops, you have top pair.',
      truth: 'When an Ace flops against a tight raiser, top pair with a 7 kicker is frequently crushed by AK, AQ, AJ, and AT - forcing you to either pay off or fold the exact card you called to hit.',
    },
    beginnerTrap:
      'Calling raises in early or middle position with A9o, KTo, or QJo and then getting stacked whenever top pair hits the board.',
    proTip:
      'Compare how clean your postflop decisions will be: 77 and 87s know immediately where they stand on an A-K-4 flop, whereas A6o gets lured into paying off three streets.',
    lingoSlugs: ['reverse-implied-odds', 'implied-odds', 'cold-call'],
    quickCheck: {
      prompt: 'You hold K♦ 8♣ and call an Under the Gun raise. The flop comes K♠ 6♥ 2♣. Why is this a classic reverse implied odds spot?',
      options: [
        'You have 9 outs to improve to a straight by the river.',
        'Reverse implied odds only apply when the board has three cards of the same suit.',
        'Your opponent’s UTG range contains many stronger Kings (AK, KQ, KJ) that dominate you and win a big pot while worse hands fold.',
        'Your King-high pair automatically beats every pocket pair in the deck.',
      ],
      answerIndex: 2,
      feedback: 'An UTG raiser’s range is packed with AK, KQ, and KJ. When a King falls, worse hands rarely pay you off while stronger Kings extract huge value from your dominated top pair.',
    },
  },

  'lesson-3-1-5': {
    id: 'lesson-3-1-5',
    phaseNumber: 3,
    headline: 'Fold and Wait for a Better Spot',
    summary:
      'Folding before the flop is a normal part of poker. The decision depends on your cards, seat, stack and the action ahead of you.',
    workedExample:
      'A player raises before your turn and you hold seven-two in different suits. Folding keeps your remaining chips for another deal.',
    durationMin: 5,
    sections: [
      {
        heading: 'The VPIP Sweet Spot That Separates Winners From Donors',
        paragraphs: [
          'VPIP stands for Voluntarily Put Money In Pot - the percentage of hands where you choose to call or raise before the flop (excluding forced blinds you check for free).',
          'At a standard 6-max table, strong Tight-Aggressive (TAG) players run a VPIP around 22% to 26%. At a 9-max full-ring table, they sit around 17% to 21%. That means roughly three out of every four hands go straight into the muck before you spend a single voluntary chip.',
        ],
        bullets: [
          'Playing 50% of hands means half your range is Tier 5 junk that starts behind on equity before the flop even arrives.',
          'Every fold of a -EV hand (like J5o or Q7o) is literally a winning decision - you just saved yourself from bleeding chips over 100 orbits.',
          'Tight preflop discipline also builds table image: when you finally enter a pot, opponents respect your raises.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          label: 'Healthy 6-Max TAG Baseline',
          note: 'Fold about 74%-78% of hands preflop overall; enter about 22%-26% aggressively with clear seat discipline.',
        },
      },
      {
        heading: 'Using Folding Time Like A Pro',
        paragraphs: [
          'Beginners feel bored when they fold four hands in a row, so they invent excuses to play T7o. Winning players never feel bored while folded because folding is when you gather free information.',
          'Watch who open-limps, who calls three streets with middle pair, and who folds every time someone 3-bets. That free scouting pays off tenfold the next time you pick up a Tier 1 or Tier 2 hand.',
        ],
        bullets: [
          'Track who plays too many hands (calling stations) so you value-bet relentlessly against them later.',
          'Spot who never bluffs raises (nits) so you steal their blinds and fold easily when they wake up.',
          'Practice tight preflop discipline risk-free at Smarter.Poker play-credit Club Arena tables before ever playing live.',
        ],
      },
    ],
    keyTakeaways: [
      'Winning 6-max TAG players voluntarily enter roughly 22%-26% of hands (folding about 75% preflop); 9-max players enter about 17%-21%.',
      'Folding a losing starting hand is a profitable, skill-based play - not passive weakness.',
      'Spend your folded hands profiling opponents so every pot you DO enter starts with both card advantage and read advantage.',
    ],
    mythBuster: {
      myth: 'You cannot win at poker if you fold 75% of your hands because the blinds will eat your stack.',
      truth: 'In cash games, the blinds move slowly enough that one solid value pot pays for dozens of orbits. Bleeding chips with dominated Tier 5 hands drains stacks 10x faster than posting blinds.',
    },
    beginnerTrap:
      'Playing "boredom hands" after being card-dead for 20 minutes - the deck has no memory and does not owe you a lucky flop with Q6o.',
    proTip:
      'Measure your session by decision quality, not hands played. Folding 12 trash hands in a row is a 12-for-12 A+ streak.',
    lingoSlugs: ['vpip', 'expected-value', 'range'],
    quickCheck: {
      prompt: 'What is a healthy overall VPIP (voluntary preflop play percentage) for a disciplined 6-max Tight-Aggressive player?',
      options: [
        'Roughly 55% to 65% to see lots of flops',
        'Over 80% so opponents cannot read you',
        'Roughly 5% - only pocket Aces and Kings',
        'Roughly 22% to 26% (folding about 75% of hands preflop)',
      ],
      answerIndex: 3,
      feedback: 'A disciplined 6-max TAG player enters roughly 22%-26% of pots voluntarily (and about 17%-21% at 9-max), folding around three-quarters of starting hands preflop to enter pots with an equity and positional edge.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 3.2: WINNING PREFLOP OPENING (RFI BY SEAT)
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-3-2-1': {
    id: 'lesson-3-2-1',
    phaseNumber: 3,
    headline: 'Be First to Raise',
    summary:
      'When everyone folds to you, raising can win the blinds immediately or build a pot with a strong hand. Think about what a call would achieve before putting chips in.',
    workedExample:
      'Everyone folds to you and you hold two queens. A raise asks anyone who wants to continue to put more chips into a pot you often lead.',
    durationMin: 5,
    sections: [
      {
        heading: 'The 3 Mathematical Reasons Open-Limping Loses Chips',
        paragraphs: [
          'Open-limping means being the first player to voluntarily enter the pot by merely calling 1BB instead of raising. It feels cheap and safe, which is why recreational players love it - and why winning coaches ban it.',
          'Every time you open-limp, you surrender all three core edges of poker before the flop is even dealt:',
        ],
        bullets: [
          '1. Zero Fold Equity: Raising first in (RFI) lets you win the blinds right now with zero rake and zero showdown risk. Limping gives you 0% chance to win the pot preflop.',
          '2. Multiway Equity Collapse: Limping invites 3 to 5 players behind you to see a cheap flop. Even a strong hand like AJo drops from a heavy favorite heads-up to a coin flip or worse five-way, and the Big Blind sees a completely free flop with any two cards.',
          '3. Surrendered Initiative & Capped Range: By limping, you hand the betting lead away and broadcast a weak, capped range. Alert players behind you will hammer your limp with an isolation raise and play in position against you.',
        ],
        cards: ['Ac', 'Jd'],
        mathBox: {
          formula: 'Bluff/steal break-even fold frequency for 2.5BB open into 1.5BB blinds',
          inputs: 'Risk 2.5BB to win 1.5BB (blinds)',
          result: `Only needs ${pct(bluffBreakEven(2.5, 1.5))} folds to profit with ANY two cards - plus you still keep postflop equity when called!`,
        },
      },
      {
        heading: 'What About Limping Behind Or Completing The Small Blind?',
        paragraphs: [
          'There is a small exception for advanced play: "over-limping" (calling behind 2+ existing limpers with a tiny pocket pair like 33 when nobody behind squeezes) or occasionally completing in the Small Blind in specific formats.',
          'Even in those spots, beginners win more by sticking to a clean Raise-or-Fold rule whenever action folds to them. If your hand is good enough to play, it is good enough to raise.',
        ],
        bullets: [
          'First to enter the pot? Always Raise First In (RFI) or Fold - never open-limp.',
          'Limping Pocket Aces to "be sneaky" backfires badly: you turn a monster into a 5-way minefield and fail to build a pot.',
          'Raising with every playable hand disguises your monsters because your KQs, 88, and AA all start with the exact same open size.',
        ],
      },
    ],
    keyTakeaways: [
      'Never open-limp: when folded to you, either Raise First In (RFI) or Fold.',
      'Raising creates fold equity, thins the field so your equity holds up, and gives you postflop betting initiative.',
      'Using one consistent raise size hides whether you hold AA or T9s.',
    ],
    mythBuster: {
      myth: 'Limping lets me "see a cheap flop" and fold if I miss without risking much.',
      truth: 'Limping lets the Big Blind see a FREE flop, invites isolation raises from position, and keeps pots tiny when you actually hit a strong hand. Cheap flops with weak equity bleed stacks steadily.',
    },
    beginnerTrap:
      'Open-limping AA or KK from early position hoping someone raises behind you - only for four players to limp along and crack your Aces with 96o on a 9-6-2 flop.',
    proTip:
      'Tape a mental sticky note over the Call button whenever nobody has entered the pot before you: Raise or Fold only.',
    lingoSlugs: ['rfi', 'fold-equity', 'isolation-raise', 'capped-range'],
    quickCheck: {
      prompt: 'Which of the following is NOT one of the 3 core mathematical reasons to Raise First In instead of open-limping?',
      options: [
        'Raising preserves postflop betting initiative and disguises your hand strength',
        'Raising thins the field so your equity holds up heads-up instead of 5-way',
        'Raising guarantees you will flop top pair more often than limping',
        'Raising creates immediate fold equity to win the blinds uncontested',
      ],
      answerIndex: 2,
      feedback: 'The deck does not care whether you raised or limped - raising never changes what cards fall. It wins more because of fold equity, field thinning, and postflop initiative.',
    },
  },

  'lesson-3-2-2': {
    id: 'lesson-3-2-2',
    phaseNumber: 3,
    headline: 'Starting From Early Position',
    summary:
      'With several players still to act, someone may wake up with a strong hand. Begin with hands that can stand up to a raise.',
    workedExample:
      'From the earliest seat you have king-eight of different suits. Five people behind you could hold a stronger king or a pair. You can pass on this hand.',
    durationMin: 5,
    sections: [
      {
        heading: 'Why Under The Gun Demands Strict Discipline',
        paragraphs: [
          'When you sit Under the Gun (UTG) at a 6-max table, five players still wait behind you with unseen cards (eight players at a 9-max table). Every extra player behind you multiplies the odds that someone woke up with QQ+, AK, or a strong hand ready to 3-bet you.',
          'Even when someone just calls from the Cutoff or Button, you will play the flop, turn, and river Out of Position (OOP) - acting first with less information on every street.',
        ],
        bullets: [
          '6-Max UTG RFI Core (about 15%-17% of hands): Pairs 66+, Suited Broadways (AKs, AQs, AJs, ATs, KQs, KJs, KTs, QJs, QTs, JTs), Offsuit High Broadways (AKo, AQo, AJo, KQo), and top suited Aces/connectors (A5s, T9s).',
          '9-Max UTG RFI Core (about 11%-13%): Tighten further - drop 66, AJo, KTs, QTs, and T9s so your early opens stay bulletproof against eight players.',
          'Notice what is MISSING from UTG: A9o-A2o, KJo, KTo, QJo, JTo, and low offsuit trash. Every one of those folds cleanly from UTG.',
        ],
        cards: ['Ah', 'Js', 'Kd', 'Qd'],
        tableHighlight: {
          seats: ['UTG', 'UTG+1'],
          label: 'Early Position RFI (about 15% 6-Max / about 12% 9-Max)',
          note: 'High cards, strong pairs, and clean suited broadways only. Avoid dominated offsuit traps.',
        },
      },
      {
        heading: 'How A Tight UTG Range Makes Postflop Easy',
        paragraphs: [
          'When you open a tight about 15% core from UTG, your range crushes high-card flops (A-high, K-high, Q-high). Opponents know you have AA, KK, QQ, AK, and AQ heavily weighted in your range, so they respect your continuation bets.',
          'You also dodge the dreaded reverse-implied-odds spots because your Aces and Kings come with big kickers.',
        ],
        bullets: [
          'At 6-max, opening about 15% means roughly 200 of the 1,326 total starting combinations.',
          'If you face a 3-bet after opening UTG, a strong core means you have plenty of hands that can comfortably call or 4-bet without guessing.',
        ],
      },
    ],
    keyTakeaways: [
      'Open roughly about 15% of hands from 6-max UTG (about 12% at 9-max) because maximum players act behind you.',
      'Anchor your UTG core on 66+, suited broadways, AKo-AJo, and KQo.',
      'Folding KJo, QJo, and ATo from UTG prevents the most expensive out-of-position domination traps.',
    ],
    mythBuster: {
      myth: 'Opening ATo or KJo from Under the Gun is standard tight poker.',
      truth: 'At a tough 6-max or 9-max table, KJo and ATo from UTG sit right on the dominated edge. Folding them UTG and waiting for Middle Position or Cutoff saves massive chips.',
    },
    beginnerTrap:
      'Opening small pairs (22-55) and weak suited Aces (A7s-A6s) from 9-max UTG at aggressive tables where frequent 3-bets force you to fold your equity before seeing a flop.',
    proTip:
      'Visualize the UTG block on the 13x13 grid as a compact "upper-left fortress" - everything stays clustered near the Aces, Kings, and Queens.',
    lingoSlugs: ['rfi', 'out-of-position', 'range-advantage'],
    quickCheck: {
      prompt: 'At a standard 6-max table, action starts on you Under the Gun (UTG). Which hand is a clear FOLD from this seat?',
      options: [
        '88',
        'KQs',
        'A8o',
        'AJs',
      ],
      answerIndex: 2,
      feedback: 'A8o is a weak offsuit Ace with severe domination problems against 5 unseen hands behind you. KQs, 88, and AJs all sit comfortably inside a disciplined about 15% 6-max UTG opening range.',
    },
  },

  'lesson-3-2-3': {
    id: 'lesson-3-2-3',
    phaseNumber: 3,
    headline: 'Add Hands in Middle Position',
    summary:
      'Fewer players remain behind you in middle position. Some pairs and high suited cards become easier to play when the action folds to you.',
    workedExample:
      'You have two nines with only three players left to act. Compare this spot with holding nines before eight other people have acted.',
    durationMin: 5,
    sections: [
      {
        heading: 'Expanding Smoothly From about 15% To about 20%-24%',
        paragraphs: [
          'At a 6-max table, the Hijack (HJ) is two seats to the right of the Button - only four players remain behind you. At a 9-max table, Middle Position (MP/LJ/HJ) means the early seats have already folded weak cards, lowering the odds of colliding with a monster.',
          'Now you expand your opening core outward by one clean layer on the 13x13 matrix, moving from about 15% to about 20%-24% of starting hands.',
        ],
        bullets: [
          'Pairs Unlocked: Add 55 and 44 (and 33-22 at passive tables where 3-betting is rare).',
          'Suited Aces Unlocked: Add the suited wheel Aces (A5s, A4s, A3s, A2s) plus A9s and A8s - great blockers and nut-flush potential.',
          'Suited Connectors & Broadways Unlocked: Add K9s, Q9s, J9s, T9s, 98s, and 87s.',
          'Offsuit Additions: Add ATo and KJo cautiously - still keeping weaker offsuit Aces (A9o-A2o) and weak Kings (K9o-K2o) firmly in the fold pile.',
        ],
        cards: ['Ts', '9s', '5d', '5c'],
        tableHighlight: {
          seats: ['MP', 'HJ'],
          label: 'Middle / Hijack RFI (about 20%-24%)',
          note: 'Fewer players left to wake up with a monster - expand down the pair diagonal and suited right edge.',
        },
      },
      {
        heading: 'Why Suited Hands Expand Faster Than Offsuit Hands',
        paragraphs: [
          'Notice the pattern as your range widens from UTG to Hijack: you add many suited hands (A9s-A2s, K9s, 98s, 87s) but barely any offsuit hands.',
          'Because suited hands hold only 4 combos per cell and retain strong turn/river equity via flush draws, they perform far better than offsuit filler when called by the Cutoff, Button, or Big Blind.',
        ],
        bullets: [
          'Watch the players on your left (CO and BTN): if they 3-bet aggressively, stay closer to about 19% from HJ.',
          'If CO and BTN are passive folders, comfortably open the full about 24% Hijack range.',
        ],
      },
    ],
    keyTakeaways: [
      'Hijack / Middle Position expands your RFI range to roughly about 20%-24% because fewer players act behind you.',
      'Expand primarily along the pocket-pair diagonal (down to 44-55) and suited upper-right cells (A9s-A2s, K9s, 98s, 87s).',
      'Keep folding dominated offsuit traps like A8o, K9o, and Q9o from Middle Position.',
    ],
    mythBuster: {
      myth: 'Once UTG folds, you can open any two picture cards or any Ace from Middle Position.',
      truth: 'Four players still sit behind the Hijack (including the Button and both blinds). Opening junky offsuit Aces like A6o from HJ still gets crushed by Cutoff/Button 3-bets and Big Blind defenses.',
    },
    beginnerTrap:
      'Forgetting to notice who sits on the Button and Cutoff - opening wide speculative hands like 76s from HJ when a hyper-aggressive 3-bettor sits directly on your left.',
    proTip:
      'Think of seat expansion like peeling an onion from the upper-left corner of the 13x13 grid: each seat closer to the Button peels back one thin, predictable ring.',
    lingoSlugs: ['rfi', 'range', 'combo'],
    quickCheck: {
      prompt: 'Moving from UTG (about 15%) to the Hijack (about 20%-24%) at 6-max, which group of hands makes the cleanest expansion?',
      options: [
        'Any two offsuit cards ten or lower (97o, 86o, 75o)',
        'Weak offsuit Aces (A7o-A2o) and offsuit Kings (K8o-K5o)',
        'No change - UTG and Hijack should play identical ranges',
        'Medium-small pairs (55-44), suited wheel Aces (A5s-A2s), and suited connectors (98s-87s)',
      ],
      answerIndex: 3,
      feedback: 'Expanding from UTG to HJ prioritizes high-playability suited hands (A5s-A2s, 98s, 87s) and medium/small pairs rather than dominated offsuit trash.',
    },
  },

  'lesson-3-2-4': {
    id: 'lesson-3-2-4',
    phaseNumber: 3,
    headline: 'Open From Late Position',
    summary:
      'Near the button, you often get to act last after the flop. This makes some hands playable that you would fold from an earlier seat.',
    workedExample:
      'You are on the button with ace-seven suited and everyone folds to you. Consider a raise, then plan what to do if a blind re-raises.',
    durationMin: 6,
    sections: [
      {
        heading: 'Why Cutoff And Button Unlock Massive Profit',
        paragraphs: [
          'When action folds to you in the Cutoff (CO), only three players remain behind you. When action folds to you on the Button (BTN), ONLY the two blinds remain - and if either blind calls, you are guaranteed to act LAST on the flop, turn, and river.',
          'Acting last on every postflop street lets you realize dramatically more equity, bluff when opponents show weakness, control pot size with medium pairs, and extract thin value cleanly.',
        ],
        bullets: [
          'Cutoff (CO) RFI (about 27%-30%): All pocket pairs (22+), all suited Aces (A2s+), suited Kings down to K6s, suited Queens down to Q8s, suited connectors/one-gappers (J8s, T8s, 97s, 87s, 76s, 65s, 54s), and offsuit broadways plus A9o/KTo/QTo/JTo.',
          'Button (BTN) RFI (about 40%-45%+): Nearly half the deck! All pairs (22+), all suited Aces (A2s+), all suited Kings (K2s+), suited Queens down to Q4s, suited Jacks down to J6s, suited connectors/gappers down to 54s/75s, and offsuit Aces down to A7o plus K9o, Q9o, J9o, T9o.',
        ],
        cards: ['Kh', '5h', '7d', '6d'],
        tableHighlight: {
          seats: ['CO', 'BTN'],
          label: 'The Late-Position Profit Engine (CO about 28% | BTN about 42%+)',
          note: 'Fewer defenders behind you + guaranteed postflop position on the Button = huge blind-stealing profit.',
        },
        mathBox: {
          formula: 'Steal break-even = Risk / (Risk + Dead Blinds)',
          inputs: '2.5BB Button open trying to win 1.5BB (SB + BB)',
          result: `Breaks even immediately if SB + BB fold ${pct(bluffBreakEven(2.5, 1.5))} of the time - and when called, you STILL play in position!`,
        },
      },
      {
        heading: 'Adapting Your Button Width To The Blinds',
        paragraphs: [
          'Your Button range is not carved in stone - it flexes based on the two players sitting in the Small Blind and Big Blind.',
          'If both blinds are tight nits who fold 70%+ of hands, you can profitably open 50%+ from the Button and harvest free blinds all session. If both blinds love 3-betting relentlessly, trim off the weakest offsuit hands (like Q9o or A7o) and keep your strong suited playables.',
        ],
        bullets: [
          'Check your own stats after sessions: your Button should always be your single highest-profit seat by a wide margin.',
          'Never skip a Button steal with hands like K5s, 86s, or A8o just because "it is not a premium hand." Leaving steals on the table gives away your biggest structural edge.',
        ],
      },
    ],
    keyTakeaways: [
      'Cutoff opens roughly about 28% of hands; Button opens roughly about 42%+ of hands when folded to.',
      'Button opens combine high immediate fold equity against only two blinds with guaranteed postflop position.',
      'Widen even further against tight blinds; tighten the bottom offsuit fringe against aggressive 3-betting blinds.',
    ],
    mythBuster: {
      myth: 'Playing 42% of hands on the Button means you are a loose gambler.',
      truth: 'Opening about 42% on the Button is textbook tight-aggressive (TAG) discipline. Because you still fold about 85% UTG and about 78% HJ, your overall VPIP stays tightly around 24% while your profit skyrockets on the Button.',
    },
    beginnerTrap:
      'Playing the exact same tight 15% range on the Button that you play Under the Gun, throwing away thousands of easy chips in uncontested blinds.',
    proTip:
      'Before folding on the Button, pause and ask: "Would BOTH blinds really defend often enough to stop a 2.5BB steal?" Usually the answer is no - raise!',
    lingoSlugs: ['dealer-button', 'in-position', 'rfi', 'fold-equity'],
    quickCheck: {
      prompt: 'Action folds around to you on the Button (BTN) at a 6-max table with 100BB stacks. Which action is best with K♥ 6♥?',
      options: [
        'Raise First In (open-raise about 2.5BB)',
        'Fold - K6s is only playable in the Big Blind',
        'Shove all-in for 100BB to protect your King',
        'Open-limp for 1BB to see a cheap flop',
      ],
      answerIndex: 0,
      feedback: 'K6s is a clear, profitable Button open-raise (about 42% range). Only the two blinds remain behind you, you hold a King blocker and flush potential, and you will play every postflop street in position.',
    },
  },

  'lesson-3-2-5': {
    id: 'lesson-3-2-5',
    phaseNumber: 3,
    headline: 'Choose an Opening Size',
    summary:
      'An opening raise sets the price to play. Measure it in big blinds and consider how many players have already entered.',
    workedExample:
      'At blinds of 1 and 2, a raise to 6 is three big blinds. Announce the total as “raise to six” so the table hears the price.',
    durationMin: 6,
    sections: [
      {
        heading: 'Standard Open-Raise Sizing: Online vs. Live Rooms',
        paragraphs: [
          'Beginners love changing their raise size based on their cards: raising 2BB with 88 and 6BB with Pocket Aces. Alert opponents spot that sizing tell in two orbits - they fold when you go big and attack when you go small.',
          'Instead, use one standardized open size for your entire range in each environment, and add 1BB for every limper already in the pot:',
        ],
        bullets: [
          'Online / Club Arena 6-Max Standard: 2.5BB from every seat (2.2BB-2.5BB works great; 3BB from the Small Blind to discourage a cheap BB call).',
          'Live 1/2 or 1/3 Casino Cash Standard: 3BB to 4BB (e.g., $10-$12 at 1/3) when folded to you, because live players call much wider than online players.',
          'Facing Limpers (Isolation Sizing): Standard Open + 1BB per limper (plus +1BB extra if you are out of position). Example: at 1/2 with two limpers ($2 each), raise to $12-$14 ($6-$8 base + $4 for two limpers + $2 OOP if needed).',
        ],
        mathBox: {
          formula: 'Isolation Raise = Base Open + (1BB × Number of Limpers)',
          inputs: 'Live 3BB base open facing 2 limpers (in position)',
          result: '3BB + 2BB = 5BB raise (e.g., $15 in a 1/3 game, or 5BB in play-credit Club Arena)',
        },
      },
      {
        heading: 'Small Blind Strategy: Raise-Or-Fold Discipline',
        paragraphs: [
          'When everyone folds to you in the Small Blind (SB), only the Big Blind remains. You have already posted 0.5BB, so calling another 0.5BB ("completing") looks tempting - yet you will play the entire rest of the hand Out of Position.',
          'For beginners, a clean Raise-or-Fold strategy from the Small Blind (about 35%-40% RFI using a 3BB open size) outperforms limping because it wins the Big Blind outright often, builds pots with strong hands, and simplifies your postflop tree.',
        ],
        bullets: [
          'Open 3BB from SB (slightly larger than 2.5BB) to reduce the Big Blind’s calling odds and charge them to play in position.',
          'Fold weak disconnected trash like 93o, J4o, and K2o even though it only costs 0.5BB to complete - cheap calls out of position bleed money postflop.',
          'Remember: never vary your open size because you hold AA vs. 76s. Same seat, same size, every hand.',
        ],
        tableHighlight: {
          seats: ['SB', 'BB'],
          label: 'Small Blind Battle (SB vs BB)',
          note: 'Use Raise-or-Fold (about 3BB open, about 35%-40% range) to capture fold equity and avoid bloated OOP check-fold pots.',
        },
      },
    ],
    keyTakeaways: [
      'Use a consistent open size regardless of hand strength: about 2.5BB online/Club Arena, about 3BB-4BB in live cash rooms.',
      'Against limpers, add +1BB per limper (and +1BB extra out of position) to isolate and thin the field.',
      'In the Small Blind when folded to, prefer a crisp 3BB Raise-or-Fold strategy (about 35%-40%) over passive limping.',
    ],
    mythBuster: {
      myth: 'Raising bigger with Pocket Aces or Kings protects them so nobody cracks them.',
      truth: 'Raising 6BB with AA and 2.5BB with KQs hands opponents a neon billboard telling them to fold everything except sets when you raise big. Standard sizing keeps their dominated hands calling you.',
    },
    beginnerTrap:
      'Making a tiny 2BB raise over three live limpers, giving every limper sensational pot odds to call and creating a 5-way disaster flop.',
    proTip:
      'Practice your exact preflop raise sizing in Smarter.Poker play-credit Club Arena so clicking 2.5BB (or 3BB from SB) becomes pure muscle memory.',
    lingoSlugs: ['rfi', 'isolation-raise', 'sizing-tell', 'blinds'],
    quickCheck: {
      prompt: 'You are on the Button in a 1/2 live cash game (3BB = $6 standard open). Two players limp in front of you for $2 each, and you look down at A♠ Q♠. What is the best isolation raise size?',
      options: [
        '$4 (minimum raise to keep everyone in)',
        '$2 (limp behind to disguise your hand)',
        '$10 to $12 (standard open + 1BB per limper, slightly larger live)',
        '$40 (20BB shove to end the hand now)',
      ],
      answerIndex: 2,
      feedback: 'Adding at least 1BB per limper on top of your standard open ($6 base + $4 for two limpers = $10-$12 live) thins the field, punishes weak limps, and builds a pot in position with AQs.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 3.3: FACING RAISES: CALL, 3-BET, FOLD & BB DEFENSE
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-3-3-1': {
    id: 'lesson-3-3-1',
    phaseNumber: 3,
    headline: 'Face an Opening Raise',
    summary:
      'A player has already shown strength by raising. Ask how your cards compare with the hands they might have and who can act after you.',
    workedExample:
      'Someone raises and you hold king-jack. Compare your hand with ace-king and king-queen, two stronger hands the raiser might have.',
    durationMin: 5,
    sections: [
      {
        heading: 'The Two Hidden Edges You Lose When Facing A Raise',
        paragraphs: [
          'Suppose you gladly open-raise A♦ T♣ from the Cutoff when folded to you. On the very next hand, Under the Gun opens to 2.5BB and action reaches you in the Cutoff with that exact same A♦ T♣. Should you call? Usually NO - it is a fold!',
          'That difference is the Gap Concept: you need a stronger hand to CALL a raise than you need to MAKE a raise first in. Why? Because two huge advantages just flipped against you:',
        ],
        bullets: [
          '1. Zero Preflop Fold Equity: When you open-raise, everyone can fold and hand you the blinds right now. When you call a raise, you can NEVER win the pot preflop - you must beat their cards after the flop.',
          '2. Stronger Opponent Range: Random unseen blinds hold an average 50th-percentile hand. An UTG raiser already told you they hold a top about 15% hand (AA-66, AK-AJ, KQ). Your ATo is frequently crushed by AK, AQ, AJ, and big pairs.',
        ],
        cards: ['Ad', 'Tc'],
        mathBox: {
          formula: 'Price of cold-calling a 2.5BB open outside the blinds',
          inputs: 'Call 2.5BB into a pot of 4BB (0.5 SB + 1 BB + 2.5 opener)',
          result: `Requires ${COLD_CALL_VS_25} equity just to break even on raw pot odds - against a tight top-15% range!`,
        },
      },
      {
        heading: 'How Seat Position Widens Or Shrinks The Gap',
        paragraphs: [
          'The tighter the opener’s seat, the wider the gap. Against an UTG about 15% open, you must fold hands like KJo, QJo, ATo, and A9o even from the Cutoff or Button.',
          'Against a wide about 42% Button open when you sit in the Big Blind, the opener’s range is much weaker AND you get a discount - so the gap shrinks dramatically.',
        ],
        bullets: [
          'Always ask "WHO raised?" before looking at your cards. An UTG raise means respect; a Button raise means wide pressure.',
          'Hands that rely on high-card strength (ATo, KJo) suffer most from the Gap Concept because of domination.',
          'Pocket pairs and suited connectors suffer less from domination when stacks are deep and you hold position.',
        ],
      },
    ],
    keyTakeaways: [
      'The Gap Concept: calling an opponent’s raise requires a significantly stronger hand than opening first in yourself.',
      'Calling gives you zero preflop fold equity while forcing you to battle a narrowed, stronger raising range.',
      'Always evaluate the opener’s seat before responding - an UTG raise demands far tighter defense than a Button steal.',
    ],
    mythBuster: {
      myth: 'If a hand like KJo is good enough for me to raise with, it must be good enough to call a raise with.',
      truth: 'Opening KJo attacks random hands with fold equity. Calling an UTG raise with KJo runs straight into AK, AQ, KQ, and JJ+ with zero fold equity and severe reverse implied odds.',
    },
    beginnerTrap:
      'Cold-calling early-position raises with dominated offsuit broadways (ATo, KJo, QJo) because they "look too pretty to fold."',
    proTip:
      'Before calling any preflop raise, picture the top 15% UTG range on the 13x13 grid. Ask honestly: how does my exact hand perform against THAT grid, not against two random cards?',
    lingoSlugs: ['cold-call', 'rfi', 'range', 'reverse-implied-odds'],
    quickCheck: {
      prompt: 'Why does the Gap Concept dictate that you need a stronger hand to CALL an UTG raise than to open-raise first in yourself?',
      options: [
        'Because calling costs twice as many chips as raising first in',
        'Because calling gives you zero fold equity and forces you to face a tight, already-filtered raising range',
        'Because the rules require callers to show their cards first at showdown',
        'Because pocket pairs cannot hit sets when you call a raise',
      ],
      answerIndex: 1,
      feedback: 'When you call a raise, you surrender all chance of winning the pot immediately AND you are now battling an opponent who voluntarily represented a strong top-15% range instead of random cards.',
    },
  },

  'lesson-3-3-2': {
    id: 'lesson-3-3-2',
    phaseNumber: 3,
    headline: 'Understand a Re-Raise',
    summary:
      'Raising an opening raise is called a three-bet. Strong hands can welcome calls. A bluff instead needs opponents to fold often enough.',
    workedExample:
      'The big blind is 2. An opponent raises to 6 and you re-raise to 18 with two aces. Your re-raise is the three-bet.',
    durationMin: 6,
    sections: [
      {
        heading: 'Value 3-Betting: Building Pots With Your Best Hands',
        paragraphs: [
          'The blinds are the 1-bet, the first open-raise is the 2-bet, and a re-raise over an open is called a 3-bet. Your primary reason to 3-bet is pure value: getting more chips into the pot while holding a dominant equity lead.',
          'Against an early/middle open, your core value 3-bets are QQ+, AKs, and AKo (plus JJ and AQs against Cutoff and Button opens).',
        ],
        bullets: [
          'Standard 3-Bet Sizing In Position (IP): 3x the open size (e.g., facing a 2.5BB open, 3-bet to 7.5BB-8BB).',
          'Standard 3-Bet Sizing Out Of Position (OOP): 4x the open size (e.g., facing a 2.5BB open from SB or BB, 3-bet to 10BB) to deny cheap positional calls.',
          'When you 3-bet QQ+, you also punish multiway callers behind you so you do not drag four players to a flop with Pocket Queens.',
        ],
        cards: ['As', '5s', 'Qd', 'Qh'],
        mathBox: {
          formula: 'Blocker Combo Reduction: holding A♠ removes Aces from villain’s monsters',
          inputs: `Full AA = ${PAIR_COMBOS} combos, Full AK = ${combosWithDead('AK')} combos`,
          result: `Holding A♠ cuts villain’s AA to ${AA_WITH_ACE_BLOCKER} combos (−50%) and AK to ${AK_WITH_ACE_BLOCKER} combos (−25%)!`,
        },
      },
      {
        heading: '3-Betting Light With Blockers (A5s, A4s, KTs)',
        paragraphs: [
          'If you ONLY ever 3-bet AA, KK, QQ, and AK, observant opponents simply fold every medium hand when you 3-bet and never pay you off. Adding a handful of "light" 3-bets (bluffs/semi-bluffs) balances your range and steals dead money.',
          'The single best beginner light 3-bet hands are suited wheel Aces like A♠ 5♠ and A♥ 4♥. They hold a powerful Ace blocker (cutting opponent AA combos in half!) AND still have great postflop playability (nut flush draws and wheel straights) when called.',
        ],
        bullets: [
          'Choose light 3-bets just below your calling threshold - hands too weak to call comfortably, yet carrying an Ace/King blocker and suitedness.',
          'Target wide late-position openers (Cutoff and Button) who must fold a large chunk of their about 28%-42% range to a 3-bet.',
          'Avoid light 3-betting against super-tight UTG nits or loose calling stations who never fold preflop.',
        ],
      },
    ],
    keyTakeaways: [
      'Value 3-bet QQ+, AKs, and AKo against every seat (expanding to JJ, AQs against late-position opens).',
      'Use about 3x the open size when 3-betting In Position and about 4x when 3-betting Out of Position.',
      'Suited wheel Aces (A5s, A4s) are ideal light 3-bets because an Ace blocker slashes villain’s AA/AK combos while keeping nut-flush equity.',
    ],
    mythBuster: {
      myth: 'A good bluff 3-bet can be any random trash hand like 83o as long as you act confident.',
      truth: 'Bluffing with 83o holds zero blockers to AA/KK/AK and flops horribly when called. Blockers (A5s, A4s, K5s) win more folds preflop AND win far more pots postflop.',
    },
    beginnerTrap:
      'Mini-3-betting (e.g., raising 2.5BB to 5BB) which gives the opener amazing pot odds to call with their entire range and strips away all your fold equity.',
    proTip:
      'At low-stakes live tables where players call 3-bets too loosely, lean heavier toward value (linear 3-betting JJ+, AQ+, KQs) and use fewer light bluffs.',
    lingoSlugs: ['3-bet', 'blocker', 'polarized-range', 'linear-range'],
    quickCheck: {
      prompt: 'Why is A♠ 5♠ a much stronger light 3-bet candidate against a Cutoff open than 9♣ 4♦?',
      options: [
        'A♠ cuts villain’s AA combos in half and AK combos by 25%, while suitedness gives strong nut-flush and straight playability if called',
        'A5s is guaranteed to make a flush by the river over 50% of the time',
        '94o is illegal to 3-bet under standard poker rules',
        'A5s always dominates Pocket Aces preflop',
      ],
      answerIndex: 0,
      feedback: `Holding A♠ reduces an opponent’s Pocket Aces from ${PAIR_COMBOS} combos down to ${AA_WITH_ACE_BLOCKER} and AK from 16 down to ${AK_WITH_ACE_BLOCKER}, generating more preflop folds while retaining strong postflop equity when called.`,
    },
  },

  'lesson-3-3-3': {
    id: 'lesson-3-3-3',
    phaseNumber: 3,
    headline: 'Defend the Big Blind',
    summary:
      'Your posted big blind already counts toward the call. Check how much more you need, the size of the pot and whether another player can raise.',
    workedExample:
      'You posted 2 and face a raise to 5. You need 3 more to call. A player who has posted nothing would need all 5.',
    durationMin: 6,
    sections: [
      {
        heading: 'The Two Mathematical Perks Of The Big Blind',
        paragraphs: [
          'In Lesson 3.3.1 you learned why cold-calling raises outside the blinds is dangerous. The Big Blind (BB) breaks that pattern for two exact mathematical reasons:',
          'First, you already paid 1BB into the pot, so facing a 2.5BB open costs you only 1.5BB more to contest a 4BB pot. Second, you CLOSE the action preflop - once you call, the flop is guaranteed with zero risk of getting squeezed by someone behind you.',
        ],
        bullets: [
          `Facing a 2.5BB open in the BB, you risk 1.5BB to win 4BB - needing only ${BB_DEFENSE_VS_25} equity on raw pot odds!`,
          `By contrast, a player outside the blinds facing the exact same 2.5BB open risks 2.5BB into 4BB - needing ${COLD_CALL_VS_25} equity AND risking a 3-bet behind them.`,
          `Facing a larger 3BB open in the BB (2BB to win 4.5BB), your required equity rises to ${BB_DEFENSE_VS_30}, so you tighten up accordingly.`,
        ],
        cards: ['Kd', '7d', '9c', '7c'],
        mathBox: {
          formula: 'BB Call Price = (Open Size − 1BB) / (Total Pot After Call)',
          inputs: 'Facing 2.5BB open (pot before call = 0.5 SB + 1 BB + 2.5 open = 4BB; call = 1.5BB)',
          result: `${BB_DEFENSE_VS_25} required equity in BB vs ${COLD_CALL_VS_25} outside the blinds`,
        },
      },
      {
        heading: 'Defending Smart - Not Defending Trash',
        paragraphs: [
          'Getting a discount does NOT mean calling with every two cards. Remember you will play the entire postflop hand Out of Position, which means you will realize less than 100% of your raw equity.',
          'Defend hands that flop clean pairs, straights, and flushes - suited connectors (87s, 76s, 65s), suited gappers (97s, 86s), suited Kings/Queens (K7s, Q8s), and pocket pairs - while still folding disconnected offsuit garbage like J4o, T3o, and 83o.',
        ],
        bullets: [
          'Against a wide Button 2.5BB open: defend broadly (about 45%-55% total via calls + 3-bets), including most suited cards and connected offsuit hands (T9o, 98o).',
          'Against a tight UTG 3BB open: tighten drastically - fold weak offsuit broadways (KTo, QTo, A9o) and defend mostly suited cards, pairs, and strong value 3-bets.',
          'Never confuse "I already put 1BB in" with sunk-cost tilt. That 1BB now belongs to the pot; evaluate only the 1.5BB call in front of you.',
        ],
        tableHighlight: {
          seats: ['BB'],
          label: 'Big Blind Discount + Action Closer',
          note: `Only ${BB_DEFENSE_VS_25} pot-odds price vs a 2.5BB open - defend suited/connected hands wide vs BTN, stay tight vs UTG.`,
        },
      },
    ],
    keyTakeaways: [
      `In the BB facing a 2.5BB open, you need only ${BB_DEFENSE_VS_25} raw equity (compared to ${COLD_CALL_VS_25} outside the blinds) AND you close the action with zero squeeze risk.`,
      'Defend widest against small late-position opens (BTN/CO) and tightest against large early-position opens (UTG).',
      'Prioritize suited and connected hands that retain postflop playability out of position; keep folding offsuit junk like Q4o or 93o.',
    ],
    mythBuster: {
      myth: 'If you fold your Big Blind to steals, you are letting opponents run you over, so you should defend almost any two cards.',
      truth: 'Defending terrible offsuit hands like 83o or J3o out of position loses MORE money than folding! Losing 1BB by folding is better than losing 3BB check-folding or getting dominated postflop.',
    },
    beginnerTrap:
      'Using the same wide Button-defense calling range against an UTG 4BB live open, bleeding chips out of position with weak offsuit hands.',
    proTip:
      'Scale your BB defense directly to TWO variables: the opener’s raise size (smaller open = defend wider) and the opener’s seat (later seat = defend wider).',
    lingoSlugs: ['blinds', 'pot-odds', 'out-of-position', 'under-defense'],
    quickCheck: {
      prompt: 'Facing a 2.5BB Button open, you sit in the Big Blind (1BB already posted, 0.5BB in SB). How much raw equity does your 1.5BB call need on pot odds?',
      options: [
        `${COLD_CALL_VS_25} (same as calling from the Cutoff)`,
        '10% - because you close the action',
        '50% - you always need to be a favorite to call',
        `${BB_DEFENSE_VS_25} (1.5BB divided by the 5.5BB final pot)`,
      ],
      answerIndex: 3,
      feedback: `Calling 1.5BB into a 4BB pot creates a 5.5BB total pot: 1.5 / 5.5 = ${BB_DEFENSE_VS_25}. That discount plus closing the action is why the Big Blind defends much wider than other seats.`,
    },
  },

  'lesson-3-3-4': {
    id: 'lesson-3-3-4',
    phaseNumber: 3,
    headline: 'Raise After a Raise and a Call',
    summary:
      'A re-raise after one player opens and another calls is called a squeeze. Consider both opponents before committing chips.',
    workedExample:
      'A player raises to 6, another calls 6 and you raise to 24. Both the opener and the caller must now decide whether to continue.',
    durationMin: 5,
    sections: [
      {
        heading: 'Why A Squeeze Spot Is Pure Gold',
        paragraphs: [
          'Picture this common scenario: the Hijack opens to 2.5BB, the Cutoff flat-calls 2.5BB, and action reaches you on the Button or in the Blinds. Now there is 6.5BB of dead money sitting in the middle!',
          'Even better, the Cutoff’s flat-call is usually "capped" - if they held AA, KK, QQ, or AK, they would have 3-bet themselves. And the original Hijack opener faces a nightmare: if they call your big re-raise, the Cutoff behind them might still wake up or trap.',
        ],
        bullets: [
          'Because the caller is capped and the opener is squeezed in the middle, BOTH players fold far more often than in a normal heads-up 3-bet pot.',
          'Squeeze Sizing Formula: Standard 3-bet size + 1BB to 1.5BB for EACH caller in between. Facing a 2.5BB open + 1 caller, squeeze to about 10BB-11BB IP or about 12BB-13BB OOP.',
          'Value Squeeze Core: QQ+, AKs, AKo, JJ, AQs (even wider like TT/AJs/KQs from Button against loose openers and callers).',
          'Bluff/Semi-Bluff Squeeze Candidates: Suited Aces (A5s-A2s, AJs/ATs) and suited broadways (KQs, KJs, QJs) that block strong hands and play smoothly if called.',
        ],
        cards: ['Ac', 'Jc', 'Ks', 'Qs'],
        mathBox: {
          formula: 'Pure bluff break-even = Squeeze Size / (Squeeze Size + Pot Before Squeeze)',
          inputs: '12BB OOP squeeze into 6.5BB pot (2.5 open + 2.5 call + 1.5 blinds)',
          result: `Breaks even at ${SQUEEZE_BLUFF_BE} combined folds even if you NEVER won postflop - and with A5s/KQs you still win plenty of flops when called!`,
        },
      },
      {
        heading: 'When NOT To Squeeze Light',
        paragraphs: [
          'A squeeze bluff relies on fold equity. If the opener is a tight UTG nit AND the caller is a live calling station who never folds any suited card preflop, keep your squeeze range strictly value-heavy (JJ+, AK, AQs).',
          'Never size your squeeze too small. Squeezing to 7BB over a 2.5BB open and two callers just invites a massive 4-way bloated pot.',
        ],
        bullets: [
          'Big dead money + capped flat-caller = prime squeeze opportunity.',
          'Size up cleanly (+1BB-1.5BB per caller) so opponents do not get profitable odds to flat-call your squeeze.',
        ],
      },
    ],
    keyTakeaways: [
      'A Squeeze is a 3-bet over an open-raise PLUS one or more flat-callers in between.',
      'Callers usually hold capped ranges (no AA/KK/QQ/AK), creating rich dead money and high fold equity.',
      'Size your squeeze larger than a normal 3-bet (+1BB to +1.5BB per caller) so nobody gets cheap pot odds to call.',
    ],
    mythBuster: {
      myth: 'When someone raises and another player calls, you should just call along with JJ or AQs to see a safe flop.',
      truth: 'Flat-calling with JJ or AQs invites even MORE callers behind you and lets weak hands outdraw you multiway. Squeezing isolates one opponent or wins the juicy dead pot immediately.',
    },
    beginnerTrap:
      'Using a normal 3x 3-bet size (7.5BB) when there is an open plus two callers - once one player calls, everyone else gets irresistible pot odds to jump in.',
    proTip:
      'Whenever you see an opener plus a loose flat-caller, look for a reason to SQUEEZE (with value or strong suited blockers) rather than passively over-calling.',
    lingoSlugs: ['squeeze', 'capped-range', '3-bet', 'fold-equity'],
    quickCheck: {
      prompt: 'Cutoff opens to 2.5BB, Button calls 2.5BB, and you hold Q♠ Q♥ in the Big Blind. What is the strongest play and sizing?',
      options: [
        'Mini-raise to 5.5BB so both players definitely call',
        'Fold because two opponents already like their hands',
        'Squeeze (3-bet) large to about 12BB-13BB to punish the capped caller and isolate or win dead money',
        'Flat-call 1.5BB to trap both players out of position',
      ],
      answerIndex: 2,
      feedback: 'Pocket Queens is a prime value squeeze. Going to about 12BB-13BB OOP accounts for both the extra caller and positional disadvantage, preventing a multiway trap while charging worse hands heavily.',
    },
  },

  'lesson-3-3-5': {
    id: 'lesson-3-3-5',
    phaseNumber: 3,
    headline: 'Think Before Calling',
    summary:
      'Calling a raise with players still behind you leaves the betting open. A later player may raise again and change the price.',
    workedExample:
      'You call a raise from the small blind. The big blind can still raise, so your call did not guarantee seeing the flop at that price.',
    durationMin: 5,
    sections: [
      {
        heading: 'Why Cold-Calling From The Small Blind Bleeds Chips',
        paragraphs: [
          'When Cutoff raises to 2.5BB and action reaches you in the Small Blind with hands like ATo, KJo, or 66, calling 2BB feels tempting because of the half-blind already posted. In truth, the Small Blind is the WORST cold-calling seat at the entire table.',
          'Three forces crush Small Blind cold-callers simultaneously:',
        ],
        bullets: [
          '1. Terrible Discount vs. Big Blind: You only saved 0.5BB (not 1BB), yet you STILL do not close the action - the Big Blind sits directly behind you ready to squeeze OR over-call cheaply.',
          '2. Worst Postflop Position: You act FIRST on the flop, turn, and river against EVERY opponent who stays in the pot.',
          '3. Rake Drag (In Cash Games): Entering marginal multiway pots out of position pays heavy rake on tiny edges, turning borderline calls into consistent losers.',
        ],
        cards: ['Ah', 'Td', 'Kd', 'Jc'],
        tableHighlight: {
          seats: ['SB'],
          label: 'Small Blind Facing A Raise: 3-Bet Or Fold',
          note: 'Eliminating SB cold-calls avoids getting squeezed by BB and prevents playing capped ranges OOP.',
        },
      },
      {
        heading: 'The Clean "3-Bet Or Fold" Blueprint',
        paragraphs: [
          'Most winning online and modern live players adopt a near-pure "3-Bet or Fold" strategy from the Small Blind (and mostly from HJ/CO against earlier opens too).',
          'If your hand is strong enough to continue against the opener (e.g., TT+, AQs+, AKo, KQs, plus select suited wheel-Ace bluffs vs. late opens), 3-bet to about 4x the open size. If not, fold cleanly and protect your stack.',
        ],
        bullets: [
          'Only rare exception: cold-calling a tiny pocket pair (22-77) in a passive, low-3-bet live game when stacks are very deep (150BB+) and the Big Blind rarely squeezes.',
          'In middle seats (HJ facing an UTG open), also keep cold-calls super tight - favor 3-betting premiums and folding dominated offsuit hands like AJo and KQo.',
          'Remember: the Button and Big Blind are your primary calling seats; the Small Blind is your 3-bet-or-fold seat.',
        ],
      },
    ],
    keyTakeaways: [
      'The Small Blind is the worst seat to cold-call raises because you play OOP against everyone AND face Big Blind squeezes.',
      'Adopt a crisp 3-Bet-or-Fold strategy from the Small Blind facing an open-raise.',
      'Save most of your preflop flat-calling for the Button (guaranteed position) and the Big Blind (1BB discount + closes action).',
    ],
    mythBuster: {
      myth: 'Since I already posted half a blind in the Small Blind, I am getting good pot odds to call raises with hands like KTo and QJo.',
      truth: 'That 0.5BB discount is nowhere near enough to offset acting first on all three postflop streets AND risking a squeeze from the Big Blind behind you.',
    },
    beginnerTrap:
      'Cold-calling 3BB raises from the Small Blind with A9o, KJo, or QTo, getting squeezed by the Big Blind, and folding away 3BB over and over.',
    proTip:
      'Review your last 20 hands in Smarter.Poker Hand History - if you spot Small Blind cold-calls facing opens, converting them to 3-Bet-or-Fold is one of the fastest win-rate jumps in poker.',
    lingoSlugs: ['cold-call', '3-bet', 'squeeze', 'out-of-position'],
    quickCheck: {
      prompt: 'Action opens from Hijack to 2.5BB, folds to you in the Small Blind with K♦ T♣ (100BB deep). What is the most profitable long-term play?',
      options: [
        'Call 2BB because you already have 0.5BB in the pot',
        'Call 2BB and hope the Big Blind checks so you see a cheap flop',
        '3-Bet all-in for 100BB to force a fold',
        'Fold cleanly - follow the Small Blind 3-Bet-or-Fold rule and avoid a dominated OOP trap',
      ],
      answerIndex: 3,
      feedback: 'KTo is easily dominated by a Hijack open and plays terribly out of position with the Big Blind still left to act. Following the SB 3-Bet-or-Fold rule saves huge chips.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 3.4: EFFORTLESS POKER MATH: OUTS, RULE OF 4 & 2 & POT ODDS
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-3-4-1': {
    id: 'lesson-3-4-1',
    phaseNumber: 3,
    headline: 'Count Helpful Cards',
    summary:
      'An out is an unseen card that can improve your hand to a winner. Count each candidate once, and consider whether it also improves your opponent.',
    workedExample:
      'You hold two hearts and the flop has two more hearts. Thirteen hearts exist and four are visible to you, leaving nine unseen hearts.',
    durationMin: 6,
    sections: [
      {
        heading: 'The 5 Must-Memorize Clean Out Counts',
        paragraphs: [
          `On the flop, you see 5 cards (your 2 hole cards + 3 board cards), leaving ${UNSEEN_ON_FLOP} unseen cards in the deck. On the turn, ${UNSEEN_ON_TURN} unseen cards remain. Counting how many of those unseen cards win you the pot is the foundation of all poker math.`,
          'Memorize these five everyday counts so you never have to count on your fingers at the table:',
        ],
        bullets: [
          'Flush Draw (4 cards of one suit): 9 outs (13 cards of the suit minus the 4 you see).',
          'Open-Ended Straight Draw / OESD (e.g., 8-7 on 9-6-2): 8 outs (any of four 5s or four Ts).',
          'Gutshot (Inside) Straight Draw (e.g., J-T on K-9-4): 4 outs (only the four Queens).',
          'Pocket Pair Hunting A Set (e.g., 7-7 on K-J-4): 2 outs (the two remaining Sevens).',
          'Combo Draw (Flush Draw + OESD, e.g., 8♠ 7♠ on 9♠ 6♠ 2♦): 15 outs (9 spades + 6 non-spade straight cards - NEVER double-count the 5♠ and T♠!).',
        ],
        cards: ['8s', '7s', '9s', '6s', '2d'],
        mathBox: {
          formula: 'Combo Draw Outs = 9 Flush + 8 OESD − 2 Overlapping Cards',
          inputs: 'Holding 8♠ 7♠ on 9♠ 6♠ 2♦ (5♠ and T♠ complete BOTH flush and straight)',
          result: `15 clean outs = ${COMBO_DRAW_BY_RIVER} exact equity by the river (favorite over Top Pair!)`,
        },
      },
      {
        heading: 'Spotting Dirty (Tainted) Outs Before They Trap You',
        paragraphs: [
          'Not every card that makes your hand is a clean out. A "dirty out" completes your draw while simultaneously giving your opponent an even stronger hand.',
          'Suppose you hold J♦ T♦ on a Q♠ 9♠ 3♣ flop for an open-ended straight draw (8 raw outs). If your opponent holds A♠ 5♠ for the nut flush draw, two of your outs - the K♠ and 8♠ - give YOU a straight while giving THEM a flush! You really only have 6 clean outs, not 8.',
        ],
        bullets: [
          'Flush-completing straight outs: discount 2 outs from an OESD when a two-tone board puts a flush draw in villain’s range.',
          'Board-pairing flush outs: if the board already has a pair or threatens a full house (e.g., two pair/sets), cards that pair the board can be dirty for your flush draw.',
          'Overcard outs (e.g., A-K missing a J-9-4 flop): count 6 raw outs as about 3-4 discounted outs if an Ace or King could also make villain two pair or a straight.',
        ],
      },
    ],
    keyTakeaways: [
      'Memorize the core five: Flush Draw = 9, OESD = 8, Gutshot = 4, Pocket Pair to Set = 2, Flush+OESD Combo = 15.',
      'Never double-count overlapping cards that complete both a straight and a flush.',
      'Always subtract dirty outs - cards that complete your draw while making your opponent a higher flush, higher straight, or full house.',
    ],
    mythBuster: {
      myth: 'If you hold a flush draw AND an open-ended straight draw, you have 9 + 8 = 17 outs.',
      truth: 'Two cards (one at each end of the straight) belong to your flush suit and were already counted in the 9 flush outs. Adding them twice is a classic error - a flush + OESD combo has 15 outs, not 17.',
    },
    beginnerTrap:
      'Counting all 8 outs of an open-ended straight draw on a two-tone flop or counting weak kicker outs when dominated, leading to bad calls with far less real equity than assumed.',
    proTip:
      'When in doubt against a strong value bet, shave 1 to 2 outs off your raw count as a safety buffer for dirty outs and reverse implied odds.',
    lingoSlugs: ['outs', 'equity', 'wet-board'],
    quickCheck: {
      prompt: 'You hold J♣ T♣ on a K♥ 9♥ 4♦ flop (a gutshot to a Queen). If your opponent could easily hold a flush draw in hearts, how many CLEAN outs do you have to an unbeatable straight?',
      options: [
        '3 clean outs (Q♠, Q♦, Q♣ - discounting the Q♥ because it completes a heart flush)',
        '12 clean outs (Queens, Jacks, and Tens)',
        '4 clean outs (every Queen is always clean)',
        '8 clean outs (all Queens and Tens)',
      ],
      answerIndex: 0,
      feedback: 'A gutshot has 4 raw outs (four Queens), but the Q♥ is a dirty out on a two-heart board because it can complete an opponent’s heart flush - leaving 3 clean non-heart Queens.',
    },
  },

  'lesson-3-4-2': {
    id: 'lesson-3-4-2',
    phaseNumber: 3,
    headline: 'Estimate a Draw',
    summary:
      'With one card to come, twice your number of outs gives a rough percentage chance to hit. With two cards to come, four times your outs is a rough guide for common draws.',
    workedExample:
      'With nine outs and one card left, estimate about 18% using the rule of two. This is a quick approximation when making a decision.',
    durationMin: 6,
    sections: [
      {
        heading: 'One-Second Mental Equity At The Felt',
        paragraphs: [
          'Exact deck math uses 47 unseen cards on the flop and 46 unseen cards on the turn. Dividing by 47 or 46 in your head under a 20-second shot clock is slow - so poker players use the famous Rule of 4 and 2:',
        ],
        bullets: [
          'On The Flop (2 cards to come, e.g. facing an all-in): Outs × 4 ≈ % chance to hit by the river.',
          'On The Turn (1 card to come): Outs × 2 ≈ % chance to hit on the river.',
          `IMPORTANT: If you face a flop bet and expect ANOTHER big bet on the turn if you miss, use Outs × 2 for just the next card! Only use Outs × 4 when you are guaranteed to see both cards (all-in or expecting a free turn card).`,
        ],
        mathBox: {
          formula: 'Rule of 4 (Flop→River) vs Exact 1 − ((47−O)/47 × (46−O)/46)',
          inputs: 'Compare exact pokerMath.js deck odds against Rule of 4 & 2 across the 4 core draws',
          result: `Flush (9): ${FLUSH_BY_RIVER} exact vs ${FLUSH_R4} R4 | OESD (8): ${OESD_BY_RIVER} exact vs ${OESD_R4} R4 | Gutshot (4): ${GUTSHOT_BY_RIVER} exact vs ${GUTSHOT_R4} R4 | Set (2): ${SET_BY_RIVER} exact vs ${SET_R4} R4`,
          ruleOf4And2: `Turn→River (1 card): Flush ${FLUSH_RIVER} vs ${FLUSH_R2} | OESD ${OESD_RIVER} vs ${OESD_R2} | Gutshot ${GUTSHOT_RIVER} vs ${GUTSHOT_R2} | Set ${SET_RIVER} vs ${SET_R2}`,
        },
      },
      {
        heading: 'Where The Shortcut Bends (12+ Outs Correction)',
        paragraphs: [
          'Look closely at the exact numbers above: up to 9 outs, the Rule of 4 is accurate within about 1 percentage point (9 outs = 35% exact vs 36% Rule of 4). That is astonishingly close for mental math.',
          `Above 10-12 outs, the Rule of 4 starts over-estimating because it ignores the chance of hitting on BOTH the turn and river. With a 15-out combo draw, Rule of 4 says ${COMBO_DRAW_R4}, while the true exact equity is ${COMBO_DRAW_BY_RIVER}. Quick pro tweak for 9+ outs on the flop: (Outs × 4) − (Outs − 8). For 15 outs: 60 − 7 = 53% (within 1.1% of ${COMBO_DRAW_BY_RIVER}!).`,
        ],
        bullets: [
          `On the Turn (1 card left), Rule of 2 slightly UNDER-estimates because 1/46 is 2.17%, not 2% (9 outs = ${FLUSH_RIVER} exact vs ${FLUSH_R2} R2).`,
          'Never use Rule of 4 to call a flop bet if you plan to fold to a turn bet when you miss - you are only buying ONE card, so compare against Outs × 2 plus implied odds.',
        ],
      },
    ],
    keyTakeaways: [
      `Rule of 4 (Flop, seeing both cards): Outs × 4. Flush (9) ≈ ${FLUSH_R4} (${FLUSH_BY_RIVER} exact); OESD (8) ≈ ${OESD_R4} (${OESD_BY_RIVER} exact).`,
      `Rule of 2 (Turn, 1 card left): Outs × 2. Flush (9) ≈ ${FLUSH_R2} (${FLUSH_RIVER} exact); Gutshot (4) ≈ ${GUTSHOT_R2} (${GUTSHOT_RIVER} exact).`,
      'Only use Rule of 4 when all-in or guaranteed a free river; otherwise you are paying street-by-street for one card at a time.',
    ],
    mythBuster: {
      myth: 'On the flop with a flush draw, you always have 36% equity against a flop bet even when both players still have big stacks behind.',
      truth: `You only realize the full ${FLUSH_BY_RIVER} flop-to-river equity if you get to see BOTH the turn and river without paying extra. If your opponent will fire a huge turn barrel when you miss, your single-street turn hit rate is only ${FLUSH_TURN}!`,
    },
    beginnerTrap:
      'Using Outs × 4 to justify calling a huge pot-sized flop bet with a 4-out gutshot (thinking 16% is "close enough"), then folding on the turn after only seeing one card.',
    proTip:
      'Drilling the 4 core draws (9→35%/20%, 8→31.5%/17%, 4→16.5%/9%, 2→8.4%/4%) in the Smarter.Poker Pot Odds Speed Lab makes every draw decision effortless.',
    lingoSlugs: ['outs', 'equity', 'pot-odds'],
    quickCheck: {
      prompt: 'You hold a clean 8-out open-ended straight draw on the TURN (one card left to come). Using the Rule of 2 and exact deck odds, roughly how often do you hit on the river?',
      options: [
        `Rule of 2 gives ${GUTSHOT_R2} (exact deck odds: ${GUTSHOT_RIVER})`,
        `Rule of 2 gives ${OESD_R4} (exact deck odds: ${OESD_BY_RIVER})`,
        `Rule of 2 gives ${OESD_R2} (exact deck odds: ${OESD_RIVER})`,
        'Exactly 25% because there are 4 suits',
      ],
      answerIndex: 2,
      feedback: `With 1 card left to come on the turn, multiply 8 outs by 2 to get ${OESD_R2}. The exact deck probability is 8 / ${UNSEEN_ON_TURN} = ${OESD_RIVER}.`,
    },
  },

  'lesson-3-4-3': {
    id: 'lesson-3-4-3',
    phaseNumber: 3,
    headline: 'Work Out the Price of a Call',
    summary:
      'Divide the chips you must call by the pot after your call. That fraction tells you how often you need to win to break even when there is no further betting.',
    workedExample:
      'The pot already contains 30 chips after your opponent’s bet. Calling costs 10. You would invest 10 of a final 40, so your break-even chance is 25%.',
    durationMin: 6,
    sections: [
      {
        heading: 'The Only 4 Pot-Odds Numbers You Need For 90% Of Hands',
        paragraphs: [
          'Pot odds answer one simple question: "What percentage of the time must I win to break even on this call?" The universal formula is Call ÷ (Current Pot + Bet + Your Call) - equivalently Bet ÷ (Pot Before Bet + 2 × Bet).',
          'Because almost every poker bet falls near four standard fractions of the pot, memorizing these four exact numbers lets you skip division completely:',
        ],
        bullets: [
          `Facing a 1/3 Pot Bet → You need ${POT_ODDS_THIRD} equity (Call 1 to win 4 total = 1/5).`,
          `Facing a 1/2 Pot Bet → You need ${POT_ODDS_HALF} equity (Call 1 to win 3 total = 1/4).`,
          `Facing a 2/3 Pot Bet → You need ${POT_ODDS_TWO_THIRDS} equity (Call 2 to win 5 total = 2/7).`,
          `Facing a Full Pot Bet → You need ${POT_ODDS_FULL} equity (Call 1 to win 2 total = 1/3).`,
        ],
        mathBox: {
          formula: 'Required Equity = Bet / (Pot Before Bet + 2 × Bet)',
          inputs: 'Standard bet sizes: 1/3 pot, 1/2 pot, 2/3 pot, and 1x full pot',
          result: `1/3 Pot = ${POT_ODDS_THIRD} | 1/2 Pot = ${POT_ODDS_HALF} | 2/3 Pot = ${POT_ODDS_TWO_THIRDS} | Full Pot = ${POT_ODDS_FULL}`,
        },
      },
      {
        heading: 'Comparing Your Equity Against The Price In Two Seconds',
        paragraphs: [
          'Step 1: Estimate your equity (Rule of 4 & 2 for draws, or estimated win-rate against villain’s range on the river). Step 2: Match villain’s bet size to the 4 cheat numbers. If Your Equity > Required Equity, the call prints chips!',
          `Example: On the turn, the pot is 100 chips and villain bets 33 chips (1/3 pot). You hold a 9-out flush draw (${FLUSH_RIVER} exact equity on the river). Facing 1/3 pot requires ${POT_ODDS_THIRD} equity - you are virtually break-even on direct odds alone and easily profitable with even tiny implied odds!`,
          `Now change villain’s turn bet to 100 chips (Full Pot). Now calling requires ${POT_ODDS_FULL} equity, while your turn flush draw only hits ${FLUSH_RIVER} of the time - a clear mathematical FOLD unless huge implied odds exist.`,
        ],
        bullets: [
          'Notice the fatal beginner bug: forgetting to include YOUR OWN call in the denominator! Calling 50 into 100 (pot) + 50 (bet) is 50 / 200 = 25%, NOT 50 / 150 = 33.3%.',
          'On the river facing a full-pot bet, you only need to catch a bluff more than 1 in 3 times (33.3%) for a bluff-catch to be profitable.',
        ],
      },
    ],
    keyTakeaways: [
      `Memorize the 4 cheat numbers: 1/3 Pot = ${POT_ODDS_THIRD}, 1/2 Pot = ${POT_ODDS_HALF}, 2/3 Pot = ${POT_ODDS_TWO_THIRDS}, Full Pot = ${POT_ODDS_FULL}.`,
      'Always include your own call in the total final pot: Call ÷ (Pot + Bet + Your Call).',
      'Compare your hand’s equity directly to the required equity - when Equity > Price, calling is mathematically +EV.',
    ],
    mythBuster: {
      myth: 'You need to win more than 50% of the time for a call to be profitable.',
      truth: `Because existing pot chips are already in the middle, you almost NEVER need 50% equity to call! Facing a half-pot bet, winning just over ${POT_ODDS_HALF} (1 in 4 times) turns a long-term profit.`,
    },
    beginnerTrap:
      'Forgetting to add your own call to the denominator when computing pot odds - which makes every call look worse than it truly is.',
    proTip:
      'Chant the four numbers out loud once a day: "Third is 20, Half is 25, Two-Thirds is 29, Pot is 33." Within a week you will know the exact price of every bet before the chips hit the felt.',
    lingoSlugs: ['pot-odds', 'equity', 'expected-value'],
    quickCheck: {
      prompt: 'The pot on the turn is 120 chips and your opponent bets 60 chips (a 1/2 pot bet). What exact equity do you need to break even on a call?',
      options: [
        `${POT_ODDS_FULL} (60 divided by 180)`,
        '50% (you must win at least half the time)',
        `${POT_ODDS_HALF} (60 to win a final pot of 240)`,
        `${POT_ODDS_THIRD} (60 divided by 300)`,
      ],
      answerIndex: 2,
      feedback: `A 1/2 pot bet (60 into 120) puts 180 in the middle before you act. Calling 60 makes the final pot 240: 60 / 240 = ${POT_ODDS_HALF}.`,
    },
  },

  'lesson-3-4-4': {
    id: 'lesson-3-4-4',
    phaseNumber: 3,
    headline: 'Look Beyond This One Result',
    summary:
      'Expected value describes the average result of repeating a decision. Chips you might win later can matter, but those future calls are uncertain.',
    workedExample:
      'A call could be profitable on average even if it loses this particular hand. Write down both the possible wins and losses before judging it.',
    durationMin: 6,
    sections: [
      {
        heading: 'Expected Value (+EV): How Winning Players Keep Score',
        paragraphs: [
          'Expected Value (EV) is the average chip profit or loss a decision generates if you repeated that exact spot 10,000 times. A +EV decision makes money in the long run even when you lose the individual hand today.',
          `Formula: EV(Call) = (% Win × Chips You Win) − (% Lose × Chips You Risk). Suppose you face a 50-chip all-in bet into a 100-chip pot on the flop (150 chips in the middle to win) holding a clean 9-out flush draw (${FLUSH_BY_RIVER} equity):`,
        ],
        bullets: [
          `Win ${FLUSH_BY_RIVER} × 150 = +${num(hitByRiver(9) * 150, 1)} chips; Lose ${pct(1 - hitByRiver(9))} × 50 = −${num((1 - hitByRiver(9)) * 50, 1)} chips.`,
          `Net EV = +${EV_FLUSH_ALLIN_CALL} chips every single time you make this call! Even though you miss almost two-thirds of the time, calling prints +${EV_FLUSH_ALLIN_CALL} chips on average.`,
          'Notice the turn contrast: if that same 50-chip bet into 100 happens on the TURN (1 card left, equity = ' + FLUSH_RIVER + '), direct Call EV is ' + EV_FLUSH_TURN_CALL_HALF + ' chips - slightly negative unless you win extra chips on the river.',
        ],
        mathBox: {
          formula: 'EV = (Equity × Pot To Win) − ((1 − Equity) × Call)',
          inputs: `Flop all-in call of 50 to win 150 with 9-out flush draw (${FLUSH_BY_RIVER})`,
          result: `+${EV_FLUSH_ALLIN_CALL} chips EV (+EV call!) | On turn (${FLUSH_RIVER}): ${EV_FLUSH_TURN_CALL_HALF} chips direct EV (needs ${IMPLIED_FLUSH_TURN_HALF} extra river chips)`,
        },
      },
      {
        heading: 'Implied Odds & The 15:1 Set-Mining Rule',
        paragraphs: [
          'Implied odds account for the FUTURE chips you expect to win on later streets when your draw lands. They are the reason calling a 3BB preflop raise with 5♠ 5♦ can be wildly profitable even though you only flop a set about 1 in 8.5 times.',
          `Exact math: you flop a set (or better) with a pocket pair ${FLOP_SET_PCT} of the time. Calling a 3BB raise into a 4.5BB pot requires winning roughly ${SET_MINE_IMPLIED_EXTRA}BB in EXTRA postflop chips when you hit just to break even - and because you do not always get stacked even when you hit, pros apply the 15:1 Set-Mining Rule.`,
        ],
        bullets: [
          'The 15:1 Set-Mining Rule: Both you AND the raiser should have effective stacks at least 15x the call size (e.g., 45BB+ deep to call a 3BB raise; 150BB+ deep to call a 10BB 3-bet).',
          'Disguised draws have HIGH implied odds (hidden sets, wheel straights, off-radar backdoors).',
          'Obvious draws have LOW implied odds (when the 4th spade hits the board, opponents stop paying you off!).',
        ],
        cards: ['5s', '5d'],
      },
    ],
    keyTakeaways: [
      'Expected Value (+EV) measures long-run average profit; a +EV call can still lose 65% of the time and print money over a large sample.',
      `A pocket pair flops a set only ${FLOP_SET_PCT} of the time (about 1 in 8.5), so always verify the 15:1 effective-stack rule before set-mining.`,
      'Hidden draws (sets, sneaky straights) carry huge implied odds; obvious 4-flush rivers carry very low implied odds.',
    ],
    mythBuster: {
      myth: 'If I called with a flush draw and missed the river, I made a bad call.',
      truth: 'Never grade a decision by the river card! If your call was +EV given pot odds and implied odds, it was a winning decision even when you miss.',
    },
    beginnerTrap:
      'Set-mining a short-stacked opponent (only 25BB effective) against a 3BB raise - even when you flop a miracle set, they do not have enough chips left to pay off the 7.5 times you miss.',
    proTip:
      'Before stretching direct pot odds with "implied odds," ask two sharp questions: (1) Does my opponent have enough chips left? (2) Is my opponent actually the type who pays off big bets when my card hits?',
    lingoSlugs: ['expected-value', 'implied-odds', 'effective-stack', 'pot-odds'],
    quickCheck: {
      prompt: 'An opponent opens to 4BB and you consider calling with 4♥ 4♣ purely to flop a set. Using the 15:1 Set-Mining Rule, what minimum effective stack depth should both players have?',
      options: [
        'At least 60BB (15 × 4BB)',
        'Stack depth does not matter when set-mining',
        'At least 16BB (4 × 4BB)',
        'At least 30BB (7.5 × 4BB)',
      ],
      answerIndex: 0,
      feedback: `With a pocket pair flopping a set only ${FLOP_SET_PCT} of the time (about 1 in 8.5), the 15:1 rule requires at least 15 × 4BB = 60BB effective stacks so your postflop payouts cover the times you miss or do not get full action.`,
    },
  },

  'lesson-3-4-5': {
    id: 'lesson-3-4-5',
    phaseNumber: 3,
    headline: 'Compare Stacks With the Pot',
    summary:
      'Divide the smaller remaining stack by the pot. A low ratio means there are fewer chips left to bet relative to what is already in the middle.',
    workedExample:
      'The pot is 20 chips and the shorter remaining stack is 60. The stack-to-pot ratio is three. A pot-sized bet would use one third of that stack.',
    durationMin: 6,
    sections: [
      {
        heading: 'Computing SPR In One Second On The Flop',
        paragraphs: [
          'SPR is simply the smaller remaining stack (effective stack) divided by the current pot size on the flop: SPR = Effective Stack ÷ Flop Pot.',
          'Why does this tiny number reshape every postflop street? Because the lower the SPR, the easier it is to get all the chips in cleanly by the river - which lowers the hand strength required to stack off.',
        ],
        bullets: [
          `Low SPR (Under 4 - e.g., 4-bet pots or short-stack 3-bet pots; 76BB into 49.5BB = SPR ${SPR_4BET_100}): Top Pair Good Kicker and Overpairs (QQ/KK/AA) happily play for stacks! Speculative draws lose implied odds.`,
          `Medium SPR (4 to 8 - e.g., 100BB 3-bet pots like 91BB into 19.5BB = SPR ${SPR_3BET_100}, or live raised pots like $188 into $27 = SPR ${SPR_LIVE_MED}): Strong Top Pair/Overpairs can still go broke on dry boards, but proceed cautiously against heavy turn/river raises.`,
          `High SPR (Over 10 - e.g., 100BB single-raised pot like 97.5BB into 5.5BB = SPR ${SPR_SRP_100}): One pair is almost NEVER strong enough to play for 100BB+! Deep stacks reward Two Pair+, Sets, Straights, and Nut Flushes.`,
        ],
        cards: ['Ah', 'Kd', 'Kc', '8s', '3d'],
        mathBox: {
          formula: 'SPR = Effective Remaining Stack ÷ Flop Pot Size',
          inputs: '100BB stacks: Single-Raised (97.5 / 5.5) | 3-Bet Pot (91 / 19.5) | 4-Bet Pot (76 / 49.5)',
          result: `SRP = ${SPR_SRP_100} (High) | 3-Bet = ${SPR_3BET_100} (Low-Med) | 4-Bet = ${SPR_4BET_100} (Low)`,
        },
      },
      {
        heading: 'Using SPR To Prevent Costly One-Pair Stack-Offs',
        paragraphs: [
          'Look at how SPR instantly clarifies confusing spots: you hold A♥ K♦ on a K♣ 8♠ 3♦ flop. In a 4-bet pot (SPR ' + SPR_4BET_100 + '), getting all-in with Top Pair Top Kicker is mandatory - you cannot fold.',
          `In a deep single-raised pot (SPR ${SPR_SRP_100}), if your opponent check-raises the turn and shoves 80BB on the river, your single pair of Kings is almost always crushed by a set or two pair. High SPR demands two-pair-plus strength to commit your entire stack.`,
        ],
        bullets: [
          'Plan your SPR preflop: 3-betting QQ+/AK shrinks the SPR into the sweet spot where one big pair dominates.',
          'Flat-calling with suited connectors and small pairs prefers HIGH SPR (10+) so your hidden monsters win massive stacks.',
          'Always calculate SPR with the EFFECTIVE (smaller) stack - extra chips above your opponent’s stack cannot be won or lost.',
        ],
      },
    ],
    keyTakeaways: [
      'SPR = Effective Remaining Stack ÷ Flop Pot Size.',
      'Low SPR (<4): Top Pair / Overpairs happily commit for stacks. Medium SPR (4-8): Strong pairs bet for value but respect big raises. High SPR (>10): One pair rarely stacks off - hunt Sets, Two Pair+, and Nut Draws.',
      'Hands like AA/KK love low SPR (via 3-betting); hands like 66 and 87s love high SPR (via deep stacks).',
    ],
    mythBuster: {
      myth: 'Pocket Aces or Top Pair Top Kicker should always go all-in on the flop or turn regardless of stack depth.',
      truth: `At SPR ${SPR_4BET_100}, yes - you are committed. At SPR ${SPR_SRP_100}+ (100BB-200BB deep in a single-raised pot), blindly stacking off one pair against heavy turn/river aggression is one of the fastest ways to lose a buy-in.`,
    },
    beginnerTrap:
      'Ignoring SPR in deep-stack cash games and putting 150BB into a 6BB single-raised pot with Top Pair Weak Kicker.',
    proTip:
      'Make checking SPR your very first 2-second habit the moment the three flop cards hit the felt: "Effective stack divided by pot = Low, Medium, or High?"',
    lingoSlugs: ['spr', 'effective-stack', '3-bet', 'implied-odds'],
    quickCheck: {
      prompt: 'Both players start 100BB deep. You open to 2.5BB, the Big Blind calls, and the flop pot is 5.5BB with 97.5BB remaining behind. What is the SPR zone, and what does it mean for one-pair hands?',
      options: [
        'Medium SPR (5.0) - draws have zero implied odds',
        'Low SPR (1.5) - any top pair is an automatic all-in',
        `High SPR (${SPR_SRP_100}) - one-pair hands should control the pot and avoid stacking off against heavy multi-street raises`,
        'SPR only applies in multi-table tournaments',
      ],
      answerIndex: 2,
      feedback: `97.5BB / 5.5BB = SPR ${SPR_SRP_100} (High SPR). At high SPR, one pair is far too vulnerable to play for 100BB stacks - save big stack-offs for two pair, sets, straights, and flushes.`,
    },
  },
});
