/**
 * ZERO-TO-HERO POKER ACADEMY - PHASE 4 LESSON CONTENT
 * ═══════════════════════════════════════════════════════════════════════════
 * Phase 4: Postflop Mastery (Days 17–23)
 * Courses 4.1 – 4.4 | Lessons lesson-4-1-1 through lesson-4-4-5 (20 lessons)
 *
 * Plain JS, no JSX. All pot-odds, bluff break-even, minimum defense frequency
 * (MDF), polarized bluff-share, draw equity, and combo figures are computed
 * dynamically from `pokerMath.js`.
 *
 * PROVENANCE:
 *   Authored Poker Foundations Curriculum. Smarter.Poker is play-credit only
 *   with no real-money gambling. Progress is tracked with Mastery %, Badges,
 *   Streaks, Certificates, and Server-Awarded Diamonds.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import {
  bluffBreakEven,
  combosWithDead,
  hitByRiver,
  hitOnRiver,
  indifferentBluffShare,
  minimumDefenseFrequency,
  num,
  pct,
  requiredEquity,
} from '../../../lib/learn/pokerMath.js';

// ─── Pre-Computed Exact Figures From pokerMath.js ───────────────────────────

const BE_THIRD = pct(bluffBreakEven(1, 3)); // 25%
const BE_TWO_THIRDS = pct(bluffBreakEven(2, 3)); // 40%
const BE_THREE_QUARTERS = pct(bluffBreakEven(3, 4)); // 42.9%
const BE_FULL_POT = pct(bluffBreakEven(1, 1)); // 50%
const BE_OVERBET_150 = pct(bluffBreakEven(1.5, 1)); // 60%

const MDF_THIRD = pct(minimumDefenseFrequency(1, 3)); // 75%
const MDF_HALF = pct(minimumDefenseFrequency(1, 2)); // 66.7%
const MDF_TWO_THIRDS = pct(minimumDefenseFrequency(2, 3)); // 60%
const MDF_FULL_POT = pct(minimumDefenseFrequency(1, 1)); // 50%

const REQ_EQ_THIRD = pct(requiredEquity(1, 3)); // 20%
const REQ_EQ_HALF = pct(requiredEquity(1, 2)); // 25%
const REQ_EQ_TWO_THIRDS = pct(requiredEquity(2, 3)); // 28.6%
const REQ_EQ_THREE_QUARTERS = pct(requiredEquity(3, 4)); // 30%
const REQ_EQ_FULL_POT = pct(requiredEquity(1, 1)); // 33.3%
const REQ_EQ_OVERBET_150 = pct(requiredEquity(1.5, 1)); // 37.5%

const BLUFF_SHARE_HALF = pct(indifferentBluffShare(1, 2)); // 25%
const BLUFF_SHARE_POT = pct(indifferentBluffShare(1, 1)); // 33.3%
const BLUFF_SHARE_OVERBET = pct(indifferentBluffShare(1.5, 1)); // 37.5%

const FLUSH_RIVER_EQ = pct(hitOnRiver(9)); // 19.6%
const FLUSH_FLOP_EQ = pct(hitByRiver(9)); // 35%
const OESD_FLOP_EQ = pct(hitByRiver(8)); // 31.5%
const COMBO_FLOP_EQ = pct(hitByRiver(15)); // 54.1%

const AA_COMBOS = combosWithDead('AA'); // 6
const SET_COMBOS_ON_BOARD = combosWithDead('KK', ['Ks']); // 3

export const PHASE_4_LESSONS = Object.freeze({
  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 4.1: HAND BUCKETS & BOARD TEXTURE READING
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-4-1-1': {
    id: 'lesson-4-1-1',
    phaseNumber: 4,
    headline: 'What Did the Flop Give You?',
    summary:
      'Compare your two cards with the flop. Identify what you have now, which cards could improve it and which stronger hands are possible.',
    workedExample:
      'You hold ace-queen. On queen-seven-two, you have a pair of queens. On jack-ten-four, you have no pair and a king would make a straight.',
    durationMin: 5,
    sections: [
      {
        heading: 'Categorizing Your Hand The Moment Three Cards Hit The Felt',
        paragraphs: [
          'Beginners panic on the flop because there are thousands of possible board-and-hand combinations. Strong players simplify the entire game by sorting their hand into one of four functional buckets before touching a single chip.',
          'Crucially, these buckets describe RELATIVE hand strength on THAT specific board - Top Pair Top Kicker on K-7-2 rainbow plays very differently from Top Pair on J-T-9 three-spades.',
        ],
        bullets: [
          'Bucket 1 - Monsters (Two Pair, Sets, Straights, Flushes, Full Houses): Goal is to build a big pot fast and play for stacks across three streets.',
          'Bucket 2 - Strong One-Pair Value (Overpairs, Top Pair Good Kicker like A-K on K-8-3): Goal is to extract 2 to 3 streets of value while staying alert for heavy raises.',
          'Bucket 3 - Medium Showdown Value (Middle Pair, Weak Top Pair, Underpairs like 9-9 on K-7-2): Goal is POT CONTROL - reach a cheap showdown, check back the flop or turn, and catch occasional bluffs.',
          'Bucket 4 - Draws & Pure Air (Flush draws, OESDs, Gutshots, Overcards, Complete Misses): Play strong draws aggressively as semi-bluffs; check-fold zero-equity air unless the spot prints automatic folds.',
        ],
        cards: ['Kh', '7d', '2c'],
      },
      {
        heading: 'Why Mixing Up Buckets Costs Stacks',
        paragraphs: [
          'The two biggest postflop leaks come from playing Bucket 3 like Bucket 1 (bloating a giant pot with weak middle pair until only better hands call) and playing Bucket 1 like Bucket 3 (checking monsters repeatedly on wet boards and losing two streets of value).',
          'Re-bucket your hand on EVERY new street: a Bucket 2 overpair on Q-8-3 rainbow can drop to Bucket 3 when the turn brings a third spade or completes four-to-a-straight.',
        ],
        bullets: [
          'Bucket 1 wants 3 big streets of betting.',
          'Bucket 2 wants 2-3 streets depending on board runout and SPR.',
          'Bucket 3 wants 1-2 small streets total (bet-check-bet or check-call-check).',
          'Bucket 4 splits into Aggressive Semi-Bluffs (8+ outs or strong blockers) vs. Quick Give-Ups (zero equity, bad board).',
        ],
      },
    ],
    keyTakeaways: [
      'Sort every postflop hand into 1 of 4 buckets: Monsters, Strong One-Pair, Medium Showdown Value, or Draws/Air.',
      'Each bucket has a clear chip-flow job: Monsters build pots, Medium Value controls pots, Strong Draws semi-bluff, Trash gives up.',
      'Re-evaluate your bucket whenever the turn or river shifts the board texture.',
    ],
    mythBuster: {
      myth: 'If you have a pair, you should always bet so you can "see where you are at."',
      truth: 'Betting a Bucket 3 medium pair for "information" folds out worse hands and gets called or raised by better hands - the exact opposite of profitable poker.',
    },
    beginnerTrap:
      'Treating Top Pair Weak Kicker (like Q5 on Q-J-8) as a Bucket 1 monster and piling 100BB into the middle.',
    proTip:
      'Say your bucket silently right after checking SPR on the flop: "SPR 12, Bucket 3 - keep this pot medium." One sentence prevents 80% of postflop spew.',
    lingoSlugs: ['board-texture', 'value-bet', 'semi-bluff', 'spr'],
    quickCheck: {
      prompt: 'You hold T♠ T♥ on a K♦ 7♣ 2♠ flop in a single-raised pot. Which postflop hand bucket fits best, and what is your main goal?',
      options: [
        'Bucket 4 (Pure Air) - give up immediately or turn it into a 3-street bluff',
        'Bucket 1 (Monster) - build a 3-street all-in pot immediately',
        'Bucket 2 (Strong Top Pair) - raise every bet until all-in',
        'Bucket 3 (Medium Showdown Value) - control pot size and aim for a comfortable showdown',
      ],
      answerIndex: 3,
      feedback: 'Pocket Tens on a K-7-2 rainbow flop is textbook Bucket 3 Medium Showdown Value: too strong to fold lightly, too weak to play for stacks against Kings, so pot control wins the most chips.',
    },
  },

  'lesson-4-1-2': {
    id: 'lesson-4-1-2',
    phaseNumber: 4,
    headline: 'Read the Flop',
    summary:
      'Three separated ranks in different suits leave few immediate draws. When ranks connect or suits match, more turn cards can change who leads.',
    workedExample:
      'Compare king-seven-two in three suits with jack-ten-nine including two hearts. More different turn cards can complete draws on the second flop.',
    durationMin: 6,
    sections: [
      {
        heading: 'Dry / Static Boards: Calm Waters Where Top Pair Rules',
        paragraphs: [
          'Look at a flop like K♠ 7♦ 2♣ (rainbow - three different suits). Ask two questions: How many straight draws exist? Zero. How many flush draws exist? Zero. How likely is the best hand right now to STILL be the best hand on the river? Extremely likely!',
          'That makes K-7-2 rainbow a Dry, Static board. Because opponents rarely have draws to outrun you, you do not need huge bets to charge draws - small bets work wonders and your equity stays rock-solid.',
        ],
        bullets: [
          'Dry/Static hallmarks: Rainbow (3 different suits), disconnected ranks with big gaps (K-7-2, A-8-3, Q-6-2), or paired dry flops (Q-Q-4).',
          'Because misses happen often for both players, small 25%-33% pot bets put immense pressure on marginal hands.',
          'Hands rarely change equity dramatically on dry boards - top pair stays strong through the turn and river.',
        ],
        cards: ['Ks', '7d', '2c'],
      },
      {
        heading: 'Wet / Dynamic Boards: Stormy Waters Full Of Draws',
        paragraphs: [
          'Now compare J♥ T♥ 8♠ (two-tone - two hearts, tightly connected middle cards). Here, dozens of hands already have two pair, sets, or straights (Q9, 97), AND dozens more have 8-out open-ended straight draws, 9-out flush draws, or 15-out combo draws!',
          'That makes J♥ T♥ 8♠ a Wet, Dynamic board. Almost half the deck (any heart, A, K, Q, 9, 7, 6) dramatically shifts who holds the best hand on the turn.',
        ],
        bullets: [
          'Wet/Dynamic hallmarks: Two-tone (2 of same suit) or monotone (3 of same suit), connected middle cards (J-T-8, T-9-7, 9-8-6), where callers smash straight/flush/two-pair combos.',
          'Never slow-play strong hands on wet boards - charge draws with larger bets (66%-75% pot) so they pay an expensive price.',
          `A 66% pot bet forces draws to need ${REQ_EQ_TWO_THIRDS} equity on the spot, denying cheap free cards.`,
        ],
        cards: ['Jh', 'Th', '8s'],
        mathBox: {
          formula: 'Draw price comparison: Small Dry C-Bet (33%) vs Large Wet C-Bet (75%)',
          inputs: '33% pot bet vs 75% pot bet against a draw hunting one card',
          result: `33% pot charges only ${REQ_EQ_THIRD} equity | 75% pot charges ${REQ_EQ_THREE_QUARTERS} equity - pricing out single-street flush (${FLUSH_RIVER_EQ}) and straight draws!`,
        },
      },
    ],
    keyTakeaways: [
      'Dry/Static boards (K-7-2 rainbow, A-8-2) have few draws; equities stay stable and small bets shine.',
      'Wet/Dynamic boards (J-T-8 two-tone, 9-8-6 two-tone) overflow with straights, flushes, and two pairs; size up bets to charge draws and protect strong hands.',
      'Check two factors on every flop: Suit Texture (rainbow vs. two-tone vs. monotone) and Rank Connectivity (gapped vs. connected).',
    ],
    mythBuster: {
      myth: 'You should always use the exact same half-pot bet size on every flop so opponents cannot read you.',
      truth: 'Sizing to the BOARD TEXTURE (not your secret hole cards!) is 100% balanced and dramatically more profitable. Small bets dominate dry boards; large bets dominate wet boards.',
    },
    beginnerTrap:
      'Betting tiny (25% pot) with Top Pair or an Overpair on a soaking-wet J♥ T♥ 8♠ flop, handing every flush draw and straight draw a profitable call.',
    proTip:
      'Practice calling out "Dry-Static" or "Wet-Dynamic" within one second of every flop in the Smarter.Poker Board Texture Classifier Lab.',
    lingoSlugs: ['board-texture', 'wet-board', 'c-bet', 'pot-odds'],
    quickCheck: {
      prompt: 'Which flop below is the WETTEST, most dynamic board texture where strong made hands must charge draws with larger bet sizes?',
      options: [
        'Q♠ 7♣ 2♥',
        'T♣ 9♣ 7♦',
        'K♥ K♦ 3♠',
        'A♠ 8♦ 2♣',
      ],
      answerIndex: 1,
      feedback: 'T♣ 9♣ 7♦ combines tightly connected middle ranks (creating instant straights with J8/86 and endless OESDs/gutshots) with a two-tone club flush draw - making it maximally wet and dynamic.',
    },
  },

  'lesson-4-1-3': {
    id: 'lesson-4-1-3',
    phaseNumber: 4,
    headline: 'Spot Paired and Single-Suit Boards',
    summary:
      'A pair on the board makes full houses possible. Three shared cards of one suit mean someone can already hold a flush.',
    workedExample:
      'The board shows three clubs. An opponent with two clubs already has five clubs. A fourth club would let someone with only one club make a flush.',
    durationMin: 6,
    sections: [
      {
        heading: '1. Paired Boards (e.g., Q♠ Q♦ 5♣ or 7♥ 7♣ 3♦)',
        paragraphs: [
          'When two of the same rank appear on the flop, it becomes MUCH harder for either player to have hit the board - there are only two remaining cards of that rank left in the entire deck!',
          'Because both players miss paired flops most of the time, the preflop raiser holds a massive advantage with overpairs and high cards, and small 25%-33% C-bets win the pot frequently.',
        ],
        bullets: [
          'High Paired Boards (Q-Q-5, K-K-4): Strongly favor the preflop raiser. Small high-frequency C-bets shine.',
          'Low Paired Boards (6-6-2, 4-4-2): Still dry, though the Big Blind holds slightly more 6x/4x trips combos - be respectful if they check-raise!',
          'Warning: Any time a player raises heavily on a paired board, trips or a full house is strongly represented.',
        ],
        cards: ['Qs', 'Qd', '5c'],
      },
      {
        heading: '2. Monotone Boards (e.g., J♠ 8♠ 4♠) & 3. Ace-High Boards (A♦ 9♣ 4♥)',
        paragraphs: [
          'A Monotone flop drops three cards of the exact same suit on the felt. Suddenly, flushes are ALREADY possible on the flop! Slow down dramatically: keep bet sizes small (25%-33% pot), check back more often with one-pair hands lacking a high spade, and never blindly stack off an overpair without a strong flush redraw.',
          'An Ace-High board (like A♦ 9♣ 4♥) massively favors the preflop raiser because openers hold far more AK, AQ, AJ, and AA combos than a preflop caller. However, if YOU hold pocket Kings or Queens on an Ace-high flop, your hand instantly shrinks from Bucket 2 to Bucket 3 (pot control)!',
        ],
        bullets: [
          'Monotone Rule: Check more often; bet smaller (about 25%-33%) when you do bet; hold the Ace or King of the flush suit as a high-value blocker/redraw.',
          'Ace-High Rule (As Aggressor): Great board to fire a small 33% C-bet frequently because you hold the strongest Ace combos.',
          'Ace-High Rule (With KK/QQ/JJ): Shift immediately into pot-control mode - check back the flop or call one modest bet rather than bloating a pot where only Aces call.',
        ],
        cards: ['Js', '8s', '4s', 'Ad', '9c', '4h'],
      },
    ],
    keyTakeaways: [
      'Paired boards make it hard for anyone to hit trips - small C-bets print folds, but respect heavy check-raises.',
      'Monotone boards (3 of one suit) demand smaller sizes and caution with bare one-pair hands lacking a flush card.',
      'Ace-high boards heavily favor the preflop raiser, while downgrading underpairs like KK/QQ into pot-control hands.',
    ],
    mythBuster: {
      myth: 'On a monotone flop (J♠ 8♠ 4♠), you must bet huge with Pocket Aces to scare away a lone spade.',
      truth: 'Betting huge on monotone flops folds out every worse pair and isolates you against made flushes and nut-spade combo draws. Small bets (25%-33%) or checking back protects your range far better.',
    },
    beginnerTrap:
      'Betting big three streets with Pocket Kings on an A-9-4 board because "Kings are a premium hand," turning a solid medium bluff-catcher into a value-own against any Ace.',
    proTip:
      'On monotone flops, glance at your own hole cards FIRST: holding the A♠ or K♠ transforms your bluffing and calling options because you block the nut flush.',
    lingoSlugs: ['board-texture', 'c-bet', 'blocker', 'range-advantage'],
    quickCheck: {
      prompt: 'You open K♠ K♥ from the Cutoff, the Big Blind calls, and the flop lands A♦ 8♣ 3♠. How should you adjust your plan with Pocket Kings?',
      options: [
        'Downgrade KK to Bucket 3 medium showdown value - play small/check back for pot control rather than piling in 3 big streets',
        'Shove all-in to scare away any Ace',
        'Bet 100% pot on flop, turn, and river because KK is an overpair',
        'Open-fold immediately if the Big Blind checks to you',
      ],
      answerIndex: 0,
      feedback: 'When an Ace falls, KK is no longer an overpair - it is second pair with strong showdown value. Controlling the pot lets you beat 8x, 3x, and bluffs without paying off three streets to an Ace.',
    },
  },

  'lesson-4-1-4': {
    id: 'lesson-4-1-4',
    phaseNumber: 4,
    headline: 'Who Can Have the Strongest Hand?',
    summary:
      'Consider the hands each player might have. One player can have stronger hands on average while another can hold more of the very strongest combinations.',
    workedExample:
      'On a low connected flop, the player who called before the flop might hold suited cards that connect strongly. The preflop raiser can still have many high pairs.',
    durationMin: 6,
    sections: [
      {
        heading: 'Range Advantage: Whose Whole Grid Likes This Board Better?',
        paragraphs: [
          'Imagine laying your entire preflop range on the left side of the table and your opponent’s entire preflop range on the right side. Range Advantage simply asks: on average across EVERY combo, whose range has higher overall equity on this flop?',
          'Suppose you open UTG (about 15% tight core: AA-66, AK-AJ, KQ) and the Big Blind calls (about 35% wide defense). Flop: A♠ K♦ 5♣. Your UTG range is stuffed with AA, KK, AK, AQ, AJ, and KQ, while the Big Blind has tons of 87s, Q9s, and 65s that totally missed. You own a MASSIVE Range Advantage - so you can C-bet small with almost your entire range!',
        ],
        bullets: [
          'High Range Advantage → Bet FREQUENTLY (often 70%-100% of hands) using a SMALL size (25%-33% pot).',
          'Why small works: Because your entire range is ahead, even a tiny bet puts your opponent’s huge pile of weak hands in an immediate blender.',
        ],
        cards: ['As', 'Kd', '5c'],
      },
      {
        heading: 'Nut Advantage: Who Holds More Unbeatable Monsters?',
        paragraphs: [
          'Nut Advantage asks a different question: who holds a higher share of the ABSOLUTE STRONGEST hands (sets, two pairs, straights, flushes) at the very top of their range?',
          'Now flip the flop to 7♥ 6♣ 5♦ after UTG opens and BB calls! UTG still holds overpairs (AA, KK, QQ), so overall equity is close - YET the Big Blind holds ALL the 98s, 84s, 76s, 65s, 75s, and 55/66/77 combos! The Big Blind owns a huge NUT ADVANTAGE on 7-6-5.',
        ],
        bullets: [
          'High Nut Advantage → Unlock BIGGER bets (75%-150% overbets) because your top-end monsters cannot be beaten by villain’s capped range.',
          'When Villain holds the Nut Advantage (like BB on 7-6-5 or 6-5-4): UTG must CHECK far more often and use defensive sizing instead of mindlessly firing a C-bet.',
          'Simple rule of thumb: High disconnected boards (A-K-5, K-Q-4) favor the Preflop Raiser; Low connected boards (8-7-5, 6-5-4) favor the Big Blind Caller.',
        ],
        cards: ['7h', '6c', '5d'],
        mathBox: {
          formula: 'Combo reality on K♠ 7♦ 2♣ after UTG open vs BB call',
          inputs: `UTG holds AA (${AA_COMBOS} combos) + KK (${SET_COMBOS_ON_BOARD} set combos) + AK (12 combos) | BB 3-bets AA/KK/AK preflop`,
          result: 'UTG dominates BOTH Range Advantage AND Nut Advantage on A/K-high boards!',
        },
      },
    ],
    keyTakeaways: [
      'Range Advantage = higher average equity across all combos → unlocks high-frequency SMALL bets.',
      'Nut Advantage = higher share of monsters (two pair, sets, straights) → unlocks LARGE bets and overbets.',
      'High boards (A-K-4, K-Q-2) strongly favor the preflop raiser; low connected boards (7-6-5, 8-6-4) strongly favor the Big Blind caller.',
    ],
    mythBuster: {
      myth: 'Because I was the preflop raiser, I always have the advantage on every flop.',
      truth: 'On low connected boards like 8-7-5 or 6-5-4, the Big Blind defending range smashes straights and two pairs that an UTG raiser never even opens preflop - giving the BB a massive nut advantage.',
    },
    beginnerTrap:
      'Blindly firing big continuation bets on 7-6-5 or 8-7-4 flops as the UTG opener with A-K or Q-Q right into the Big Blind’s nutted two-pair and straight zone.',
    proTip:
      'Ask one 2-second question on every flop: "Who has more monsters here - the raiser or the caller?" If it is the caller, check much more often.',
    lingoSlugs: ['range-advantage', 'nut-advantage', 'capped-range', 'board-texture'],
    quickCheck: {
      prompt: 'You open Under the Gun (about 15% core) and the Big Blind calls. The flop comes 7♠ 6♥ 4♠. Who holds the Nut Advantage (more straights, two pairs, and sets), and how should UTG respond?',
      options: [
        'The Big Blind holds the Nut Advantage (holding 85s, 76s, 64s, 53s, 44); UTG should check much more frequently',
        'UTG holds a massive Nut Advantage because UTG has Ace-King',
        'UTG should bet 150% pot with 100% of their hands',
        'Neither player can have a straight on 7-6-4',
      ],
      answerIndex: 0,
      feedback: 'Low connected flops like 7-6-4 smash the Big Blind’s wide calling range (two pairs, sets, and straights) while missing most of UTG’s high-card range, so UTG must play cautiously and check frequently.',
    },
  },

  'lesson-4-1-5': {
    id: 'lesson-4-1-5',
    phaseNumber: 4,
    headline: 'Think in Groups of Hands',
    summary:
      'You rarely know an opponent’s exact cards. Start with several plausible hands and narrow the group as they check, bet, call or raise.',
    workedExample:
      'A player raises before the flop and bets on king-seven-two. Consider strong kings, pairs and bluffs before deciding that they must hold ace-king.',
    durationMin: 6,
    sections: [
      {
        heading: 'The Range Funnel: Narrowing Possibilities Street By Street',
        paragraphs: [
          'Nobody has X-ray vision. Trying to guess your opponent’s exact two cards ("he definitely has Pocket Jacks!") locks you into confirmation bias and blind mistakes.',
          'Instead, think of your opponent’s range as a funnel that starts wide preflop and squeezes narrower after every single action they take:',
        ],
        bullets: [
          'Preflop Funnel: Opponent calls your Button open from the Big Blind (no AA/KK/QQ/AK because they usually 3-bet those; lots of medium pairs, suited Aces, broadways, suited connectors).',
          'Flop Funnel (Board: K♠ 9♥ 4♦): You C-bet 1/3 pot and BB calls. Pure misses like 76s and Q3s fold out. Remaining funnel = Kx pairs, 9x pairs, 4x pairs, pocket pairs 55-88/TT, straight draws (Q-J, Q-T, J-T), and slow-played sets (99/44).',
          'Turn Funnel (Turn: 2♣): You fire a 2/3 pot barrel and BB calls again. Most weak 4x, 55-88, and weak gutshots fold! Now their range concentrates on Kx, strong 9x, QJ/JT draws, and sneaky sets.',
          'River Funnel (River: 3♠ - bricks all draws): Now you can accurately weigh how many Kx/9x hands call a thin value bet vs. how many missed QJ/JT bluffs exist if they lead out!',
        ],
        cards: ['Ks', '9h', '4d', '2c', '3s'],
      },
      {
        heading: 'How Range Thinking Instantly Improves Every Decision',
        paragraphs: [
          'Once you picture a funnel instead of one magic hand, you stop making "monster under the bed" folds. Yes, the BB COULD have 44 (only 3 combos!) - yet they also have 25+ combos of K-Q, K-J, K-T, K-8s, and 9x that you beat with A-K!',
          'You also stop bluffing into brick walls: if the funnel by the river contains mostly sticky top pairs and very few missed draws, you calmly check back and save your bluff chips.',
        ],
        bullets: [
          'Remove impossible hands first: "Did they 3-bet preflop? No → remove AA/KK/QQ/AK."',
          'Count rough groups (Value hands I beat vs. Value hands that beat me vs. Missed draws), not exact single hands.',
          'Every action - check, call, small bet, large raise - cuts slices off the funnel.',
        ],
      },
    ],
    keyTakeaways: [
      'Never put an opponent on ONE exact hand - put them on a Range Funnel that narrows after every street’s action.',
      'Ask what hands their previous actions REMOVED (e.g., flat-calling preflop removes most AA/KK/QQ/AK).',
      'Compare your hand against the ENTIRE remaining funnel, not just the scariest 3-combo monster inside it.',
    ],
    mythBuster: {
      myth: 'Great poker pros can look into an opponent’s eyes and name their exact two cards.',
      truth: 'Even world champions think in weighted ranges. What looks like a "soul read" on TV is really disciplined range-funnel elimination combined with combo counting.',
    },
    beginnerTrap:
      'Convincing yourself "he MUST have pocket Fours" and folding Top Pair Top Kicker against a range that contains 10x more weaker Kings and missed draws.',
    proTip:
      'After every hand you review in Smarter.Poker Hand History, write down the opponent’s 3-part river funnel: "Beats me / I beat / Missed draws." That single drill rewires your poker brain.',
    lingoSlugs: ['range', 'combo', 'capped-range', 'villain'],
    quickCheck: {
      prompt: 'A tight opponent flat-calls your Button raise from the Big Blind, then calls your flop and turn bets on K♦ 8♣ 3♠ 2♥. Why is "putting them on a range" better than saying "they have 88"?',
      options: [
        'Because pocket 88 is mathematically impossible to hold in the Big Blind',
        'Because their calling funnel still holds dozens of Kx and 8x combos (and draws) alongside only 3 combos of 88, so your decision should beat the whole range',
        'Because range thinking tells you what card will hit the river next',
        'Because opponents never slow-play sets on dry boards',
      ],
      answerIndex: 1,
      feedback: 'Pocket 88 is only 3 combinations out of a wide defending range filled with KQ, KJ, KT, K9s, A8s, and draws. Evaluating the full funnel prevents fear-based folds and sharpens value bets.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 4.2: CONTINUATION BETTING (C-BETTING) & POSITION
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-4-2-1': {
    id: 'lesson-4-2-1',
    phaseNumber: 4,
    headline: 'Decide Whether to Bet Again',
    summary:
      'After raising before the flop, look at the shared cards and your opponent before betting again. Checking is a legal option when no one has bet.',
    workedExample:
      'You raised with ace-queen and missed a low connected flop. Before betting again, ask which hands your opponent called with before the flop.',
    durationMin: 5,
    sections: [
      {
        heading: 'Initiative, Unpaired Flops & Why C-Betting Prints Chips',
        paragraphs: [
          'Remember a fundamental mathematical fact of Texas Hold’em: any two unpaired hole cards miss the flop completely roughly two-thirds of the time (about 67%!). That means most flops leave your opponent sitting on unimproved high cards.',
          'Because you were the preflop aggressor, your range contains all the big overpairs (AA, KK, QQ) and top Ace/King combinations. When your opponent checks to you on the flop, firing a Continuation Bet tells a credible story AND forces them to fold their huge pile of missed hands.',
        ],
        bullets: [
          'In Position (IP) C-Betting: You hold the ultimate edge - villain checked to you, so you control whether to fire a C-bet or take a completely free turn card.',
          'Out Of Position (OOP) C-Betting: Be significantly MORE selective! When you miss OOP and C-bet blindly, an in-position opponent can float (call) with position and steal the pot on the turn.',
          'Never auto-C-bet 100% of flops! Good players C-bet frequently on favorable dry high boards (about 70%-85%) and rarely on nasty wet low boards (about 20%-35%).',
        ],
        mathBox: {
          formula: 'Pure Bluff Break-Even Frequency = Bet / (Pot + Bet)',
          inputs: 'Small 1/3 pot C-bet vs Large 2/3 pot C-bet',
          result: `1/3 pot only needs ${BE_THIRD} folds to profit with ZERO equity | 2/3 pot needs ${BE_TWO_THIRDS} folds!`,
        },
      },
      {
        heading: 'Two Questions Before Every Continuation Bet',
        paragraphs: [
          'Before clicking Bet on the flop, pause for two seconds and run a quick two-question check:',
        ],
        bullets: [
          '1. Does this board favor MY raising range or VILLAIN’S calling range? (A-K-4 favors you; 8-7-5 favors BB.)',
          '2. Am I betting for clear VALUE, as a high-equity SEMI-BLUFF, or to deny equity on a dry board where villain folds often? If none apply, check!',
        ],
      },
    ],
    keyTakeaways: [
      'Opponents miss the flop roughly two-thirds of the time, giving the preflop aggressor strong fold equity on favorable boards.',
      'C-bet more freely In Position (where you control pot size and free cards) and much more selectively Out of Position.',
      'Never auto-C-bet 100% of flops - tie your C-bet frequency directly to Range Advantage and Board Texture.',
    ],
    mythBuster: {
      myth: 'If you raised preflop, you should ALWAYS continuation-bet the flop so you do not look weak.',
      truth: 'Auto-C-betting bad boards like 8-7-5 or multiway flops burns chips rapidly. Checking back strong medium hands and weak misses on bad flops is a hallmark of winning play.',
    },
    beginnerTrap:
      'C-betting 75% pot out of position with missed overcards on 9-8-6 two-tone into a Big Blind or Button caller, then facing a miserable check-raise or turn float.',
    proTip:
      'Think of your C-bet as Chapter 2 of a story you started preflop. If the flop contradicts your story (low and connected), skip the bluff and check.',
    lingoSlugs: ['c-bet', 'in-position', 'out-of-position', 'fold-equity'],
    quickCheck: {
      prompt: 'How often does a pure 1/3-pot flop continuation bet need to fold out an opponent to show an immediate profit even with zero equity?',
      options: [
        `More than ${BE_THIRD} of the time (1 / (3 + 1))`,
        'More than 75% of the time',
        `More than ${BE_FULL_POT} of the time`,
        `More than ${REQ_EQ_THIRD} of the time`,
      ],
      answerIndex: 0,
      feedback: `Risking 1 unit to win 3 units breaks even when it succeeds 1 / (3 + 1) = ${BE_THIRD} of the time. Because opponents miss dry flops far more than 25% of the time, small dry-board C-bets are brutally effective.`,
    },
  },

  'lesson-4-2-2': {
    id: 'lesson-4-2-2',
    phaseNumber: 4,
    headline: 'Try a Small Flop Bet',
    summary:
      'On some flops with few draws, a small bet can get called by weaker hands or make missed hands fold while risking fewer chips.',
    workedExample:
      'With 30 chips in the pot, a one-third-pot bet is 10. Ask which weaker hands might call and which missed hands might fold.',
    durationMin: 5,
    sections: [
      {
        heading: 'Why Small Sizing Dominates Dry High Boards',
        paragraphs: [
          'Consider raising Button with a wide range, getting called by the Big Blind, and seeing a flop of A♠ 7♦ 2♣ or K♥ 8♣ 3♦. Notice two facts: you hold far more strong Aces/Kings and overpairs than BB, AND there are almost no straight or flush draws to charge.',
          'Now compare a 33% pot C-bet against a 75% pot C-bet on K♥ 8♣ 3♦:',
        ],
        bullets: [
          `Cheap Bluff Risk: A 33% pot bet only needs ${BE_THIRD} folds to profit immediately - yet it STILL folds out all of BB’s pure air (Q6s, J5s, T7s, 96s) just as cleanly as a huge bet!`,
          `Keeps Worse Hands Calling Your Value: When you DO hold KQ or AA on K-8-3, a 75% pot bet scares away 8x, 3x, and 66. A 33% pot bet charges only ${REQ_EQ_THIRD} equity, coaxing stubborn calls from weaker pairs and backdoor floats.`,
          `Forces Villain To Defend ${MDF_THIRD} Of Their Range: Against a 1/3 pot bet, Minimum Defense Frequency is ${MDF_THIRD} - most low-stakes players over-fold on dry high boards, making small C-bets auto-profit.`,
        ],
        cards: ['Ah', '7d', '2c', 'Ks', '8c', '3d'],
        mathBox: {
          formula: '1/3 Pot C-Bet Economics: Bluff Break-Even vs Defender MDF',
          inputs: 'Bet 1/3 pot on dry high board (e.g., 2BB into 6BB pot)',
          result: `Bluff only needs ${BE_THIRD} folds | Defender must continue ${MDF_THIRD} of range (requiring ${REQ_EQ_THIRD} equity)`,
        },
      },
      {
        heading: 'Ideal Boards For The 25%-33% High-Frequency C-Bet',
        paragraphs: [
          'Use the small high-frequency C-bet whenever you are heads-up as the preflop raiser (especially In Position) on:',
        ],
        bullets: [
          'Dry Ace-high flops: A-8-3 rainbow, A-7-2 rainbow, A-9-4 rainbow.',
          'Dry King-high and Queen-high flops: K-7-2 rainbow, K-8-3 rainbow, Q-6-2 rainbow.',
          'High Paired flops: K-K-4, Q-Q-5, J-J-2.',
          '3-Bet Pots on dry boards: Because SPR is already low, small 25%-33% flop C-bets easily get stacks in by the river without over-betting early.',
        ],
      },
    ],
    keyTakeaways: [
      'On dry, static high boards (A-7-2, K-8-3, Q-Q-5) where you own Range Advantage, fire a small 25%-33% pot C-bet at high frequency.',
      `Small bets risk very little (needing only ${BE_THIRD} folds to auto-profit) while enticing weaker pairs to call your value hands.`,
      'Using one uniform small size for BOTH your bluffs and your value on dry boards makes you impossible to exploit.',
    ],
    mythBuster: {
      myth: 'Betting only 1/3 of the pot looks weak and invites opponents to raise you off your hand.',
      truth: 'Because you ALSO bet 1/3 pot with Pocket Aces, Top Set, and Top Pair Top Kicker on K-7-2, opponents who bluff-raise your small C-bet run head-first into your strongest value hands.',
    },
    beginnerTrap:
      'Betting 1/3 pot when you miss and 3/4 pot when you hit top pair on dry boards - handing observant opponents a crystal-clear sizing tell.',
    proTip:
      'In 3-bet pots on dry boards, default to a crisp 33% pot C-bet - with low SPR you still have plenty of room to get all-in cleanly across turn and river.',
    lingoSlugs: ['c-bet', 'mdf', 'range-advantage', 'sizing-tell'],
    quickCheck: {
      prompt: 'You open Cutoff, Big Blind calls, and the flop lands K♠ 7♦ 2♣ (rainbow). Why is a 33% pot C-bet superior to a 75% pot C-bet across your range?',
      options: [
        'Because small bets guarantee the Big Blind will always fold top pair',
        `It risks less (needing only ${BE_THIRD} folds for bluffs), still folds out BB’s pure air, and keeps weak 7x/2x/pocket pairs calling your value Kings`,
        'Because there are too many flush draws on K-7-2 rainbow to bet big',
        'Because 75% pot bets are illegal on rainbow flops',
      ],
      answerIndex: 1,
      feedback: `On a dry K-7-2 rainbow board with zero draws, a 33% pot C-bet risks minimal chips (only ${BE_THIRD} break-even folds) while extracting thin calls from worse pairs when you hold strong value.`,
    },
  },

  'lesson-4-2-3': {
    id: 'lesson-4-2-3',
    phaseNumber: 4,
    headline: 'When a Larger Bet Makes Sense',
    summary:
      'On connected boards, strong hands may want a bigger bet. Think about which weaker hands and draws can still call at that price.',
    workedExample:
      'You hold a set on a board with two hearts. A larger bet can still get called by a pair or a draw. Pick a size those hands can continue against.',
    durationMin: 6,
    sections: [
      {
        heading: 'Why Wet Boards Demand Polarized, Larger Sizing',
        paragraphs: [
          'Imagine opening Cutoff, Big Blind calls, and the flop lands J♥ T♥ 8♠ or Q♦ 9♦ 7♣. Unlike K-7-2, this board hits BOTH ranges hard with pairs, two pairs, open-ended straight draws, and flush draws.',
          'If you fire a tiny 25% pot C-bet here, you commit two blunders at once: (1) every draw gets sensational pot odds to call profitably, and (2) you bloat the pot with weak air that almost never folds villain out.',
        ],
        bullets: [
          'Lower Your Frequency: Check back weak misses and fragile medium pairs (like 99 or A-high) instead of spewing chips into a connected flop.',
          'Raise Your Size To 66%-75% Pot: When you DO bet - with Bucket 1 monsters (sets, two pair, straights), Bucket 2 strong overpairs/TPTK, and high-equity semi-bluffs (flush draws, OESDs, combo draws) - charge draws heavily!',
          `Math Check: A 75% pot bet forces opponents to need ${REQ_EQ_THREE_QUARTERS} equity immediately, pricing out single-street flush draws (${FLUSH_RIVER_EQ}) and gutshots on direct odds.`,
        ],
        cards: ['Qd', '9d', '7c'],
        mathBox: {
          formula: 'Large 75% Pot C-Bet Pressure on Wet Boards',
          inputs: 'Bet 75% pot on Q♦ 9♦ 7♣ (e.g., 4.5BB into 6BB pot)',
          result: `Charges caller ${REQ_EQ_THREE_QUARTERS} direct equity | Bluff needs ${BE_THREE_QUARTERS} folds - paired with ${FLUSH_FLOP_EQ}-${COMBO_FLOP_EQ} draw equity when semi-bluffing!`,
        },
      },
      {
        heading: 'Building A Polarized Wet-Board Betting Range',
        paragraphs: [
          'Notice what your 66%-75% wet-board betting range looks like: strong value hands at the TOP plus high-equity semi-bluff draws at the BOTTOM, while medium pairs check behind. Poker pros call this a "Polarized" betting strategy.',
          'If your opponent calls your large flop bet, you already know they have a serious pair or strong draw - which makes planning your turn barrel much cleaner.',
        ],
        bullets: [
          'Value hands to bet 66%-75%: Overpairs (AA/KK), Top Pair Good Kicker (AQ/KQ), Two Pair+, Sets, Straights.',
          'Semi-bluffs to bet 66%-75%: Nut flush draws, Open-Ended Straight Draws, Combo draws, and strong overcards with backdoor flush + gutshot.',
          'Hands to CHECK on wet boards: Weak middle pairs (9x, 7x), underpairs (88, 66), and pure zero-equity air (K4o, A3o without a draw).',
        ],
      },
    ],
    keyTakeaways: [
      'On wet, dynamic flops (J-T-8 two-tone, Q-9-7 two-tone), check more frequently and size up to 66%-75% pot when you bet.',
      `Large sizing denies cheap equity (charging ${REQ_EQ_TWO_THIRDS}-${REQ_EQ_THREE_QUARTERS}) while building big pots with your monsters and strong pairs.`,
      'Polarize your wet-board bets: strong value + high-equity semi-bluffs bet large; medium pairs and zero-equity air check.',
    ],
    mythBuster: {
      myth: 'Betting big on wet boards is scary because you risk more chips if you get raised.',
      truth: 'Betting small on wet boards is FAR more dangerous - it invites cheap raises AND gives every flush and straight draw profitable odds to crack your hand on the turn.',
    },
    beginnerTrap:
      'C-betting 75% pot with complete air (like A♠ 3♣ on J♥ T♥ 8♠) where your opponent’s range smashes the board and rarely folds.',
    proTip:
      'Pair the two rules into one mantra: "Dry = Small & Often (33%); Wet = Big & Selective (66%-75%)." That single heuristic upgrades your flop game overnight.',
    lingoSlugs: ['wet-board', 'c-bet', 'polarized-range', 'semi-bluff'],
    quickCheck: {
      prompt: 'You open A♠ Q♣ on the Button, Big Blind calls, and the flop lands Q♥ T♥ 8♠. What is the best C-bet strategy?',
      options: [
        'Bet large (about 66%-75% pot) to extract value from Qx/Tx and charge all straight and flush draws an expensive price',
        'Bet tiny (20% pot) to keep every gutshot and flush draw calling cheaply',
        'Fold immediately because a straight is possible',
        'Check back to slow-play Top Pair Top Kicker on a soaking-wet board',
      ],
      answerIndex: 0,
      feedback: `Q♥ T♥ 8♠ is a soaking-wet dynamic flop packed with heart draws, Jx/9x straight draws, and weaker pairs. Betting about 66%-75% pot builds value with TPTK while charging draws ${REQ_EQ_TWO_THIRDS}-${REQ_EQ_THREE_QUARTERS} equity.`,
    },
  },

  'lesson-4-2-4': {
    id: 'lesson-4-2-4',
    phaseNumber: 4,
    headline: 'Check Behind',
    summary:
      'When everyone checks to you and you act last, you can check to end the round. This can be useful when your hand might win without a bigger pot.',
    workedExample:
      'You have a middle pair and the other player checks to you. Checking behind lets you see the turn without making a bigger pot.',
    durationMin: 5,
    sections: [
      {
        heading: 'Three Big Wins From A Disciplined Flop Check-Back',
        paragraphs: [
          'Beginners often think the Check button means "I surrender." In truth, checking back In Position on the flop with Bucket 3 medium showdown value (such as 9♠ 9♦ on Q♣ 8♦ 3♠, or A♥ T♦ on K♠ T♣ 5♦) achieves three wins at once:',
        ],
        bullets: [
          '1. Pot Control: Medium pairs rarely want to play three big streets. Checking back the flop cleanly turns the hand into a comfortable two-street game (turn and river).',
          '2. Bluff Induction: When you check back the flop, aggressive opponents assume you missed and fire turn/river bluffs with total air - letting your second pair collect free chips!',
          '3. Turn Equity Realization: Checking back vulnerable hands or marginal draws guarantees a FREE turn card without risking a painful flop check-raise.',
        ],
        cards: ['Ah', 'Td', 'Ks', 'Tc', '5d'],
      },
      {
        heading: 'Protecting Your Check-Back Range',
        paragraphs: [
          'Think about what happens if you ONLY ever check back complete garbage (like 65s that missed A-K-9). Sharp opponents notice immediately: whenever you check back the flop, they fire a huge turn bet ("probe bet") and win 100% of the time!',
          'By checking back solid medium pairs (second pair, weak top pair, underpairs like JJ on Q-7-2) and occasional slow-played monsters on super-dry boards (like top set K-K on K-7-2 rainbow), your check-back range stays strong and protected against turn aggression.',
        ],
        bullets: [
          'Prime Check-Back Candidates: Second pair (A-T on K-T-5), weak top pair (J-7 on J-9-4), strong underpairs (JJ/TT on Q-8-3), and strong Ace-high with showdown value (A-Q on J-8-4).',
          'After checking back the flop, you will often call a modest turn probe bet OR make a delayed C-bet if villain checks the turn again!',
        ],
      },
    ],
    keyTakeaways: [
      'Checking back In Position with Bucket 3 medium showdown value controls pot size, induces turn bluffs, and avoids check-raises.',
      'Checking back medium pairs protects your check range so opponents cannot profitably blast every turn after you check.',
      'When villain checks the turn again after your flop check-back, fire a "delayed C-bet" to collect thin value or win dead chips.',
    ],
    mythBuster: {
      myth: 'Checking back the flop means you gave up the pot.',
      truth: 'Checking back medium pairs like TT on Q-7-3 is an active trap and pot-control move - you still win a huge share of those pots on the turn and river.',
    },
    beginnerTrap:
      'Betting second pair on the flop, getting check-raised, and immediately folding the best hand - a disaster a simple flop check-back prevents completely.',
    proTip:
      'Ask before betting second pair IP: "Can I get 3 streets of value with this hand?" If the answer is "no, only 1-2 streets," checking back the flop is usually cleaner than betting flop and getting blown off your equity.',
    lingoSlugs: ['c-bet', 'probe-bet', 'in-position', 'capped-range'],
    quickCheck: {
      prompt: 'You open A♣ J♠ on the Button, BB calls, and the flop lands K♦ J♥ 5♣. Why is checking back the flop often an excellent play?',
      options: [
        'Because checking back guarantees an Ace will hit the turn',
        'Because A-J has zero showdown value on K-J-5',
        'Second pair top kicker wants 1-2 streets of value, protects your check-back range from turn probes, and avoids getting check-raised off good equity',
        'Because you should never bet on King-high flops',
      ],
      answerIndex: 2,
      feedback: 'A-J on K-J-5 is classic strong Bucket 3 medium value: checking back keeps the pot manageable, induces bluffs from BB’s missed draws, and lets you comfortably call a turn probe or value-bet if checked to again.',
    },
  },

  'lesson-4-2-5': {
    id: 'lesson-4-2-5',
    phaseNumber: 4,
    headline: 'Play Against Several Opponents',
    summary:
      'More players means more chances someone connected with the board. A bluff must get past every remaining player to win immediately.',
    workedExample:
      'You missed the flop against three opponents. Even if one would fold to a bet, two others might call. Checking deserves a look.',
    durationMin: 5,
    sections: [
      {
        heading: 'The Multiway Math Trap That Destroys Beginners',
        paragraphs: [
          'Remember how one opponent misses an unpaired flop roughly 67% of the time? Now add two more opponents (a 4-way flop). The probability that ALL THREE opponents missed simultaneously collapses to roughly 0.67 × 0.67 × 0.67 ≈ 30%!',
          'That single piece of math explains why multiway C-betting plunges from about 65% heads-up down to about 25%-35% in 3-way and 4-way pots: somebody almost always connected with the board.',
        ],
        bullets: [
          'Bluff C-Bets Plunge: Pure air bluffs (like A-Q completely missing T-8-5 against 3 opponents) become chip-burners - just check and give up cleanly.',
          'Value Threshold Tightens: Heads-up, Top Pair Weak Kicker bets comfortably for value. Four-way on J-9-6, you need strong Top Pair Good Kicker, Overpairs, Two Pair+, or Sets to bet boldly.',
          'Shared Defense Burden: Multiway, no single opponent has to defend alone - the table collectively defends much tighter ranges, meaning when someone DOES call or raise your multiway C-bet, they usually have a strong hand!',
        ],
        cards: ['Ts', '8d', '5c'],
        mathBox: {
          formula: 'Rough chance ALL opponents miss an unpaired flop ≈ (2/3)^N',
          inputs: '1 opponent (Heads-Up) vs 2 opponents (3-Way) vs 3 opponents (4-Way)',
          result: `1 opp: about 67% miss | 2 opps: about 44% both miss | 3 opps: about 30% all three miss!`,
        },
      },
      {
        heading: 'How Winning Players Crush Multiway Flops',
        paragraphs: [
          'Multiway pots do NOT mean playing scared - they mean playing STRAIGHTFORWARD, value-heavy poker. Stop trying to bluff three people off pairs; instead, check your misses cleanly and bet solidly when you hit real value or strong nut draws (like nut flush draws or top-end OESDs).',
          'Also trim your flop bet size slightly on dry multiway boards (33%-50% pot) while keeping 66%+ on wet boards when you hold monsters like sets and two pairs.',
        ],
        bullets: [
          'Multiway Check-List: (1) Cut pure air bluffs by 80%. (2) Semi-bluff mostly NUT draws (Ace-high flush draws, high OESDs). (3) Value-bet sets, two pairs, and strong top pairs directly without slow-playing.',
          'Respect multiway raises intensely - someone raising into 3 opponents almost always holds two pair or better.',
        ],
      },
    ],
    keyTakeaways: [
      'Each extra opponent drastically raises the odds someone hit the flop - multiway C-bet frequency should drop sharply.',
      'Eliminate pure air bluffs in 3-way and 4-way pots; check misses and move on to the next hand.',
      'Bet straightforwardly for value with strong top pairs, two pairs, sets, and nut draws - and respect multiway raises.',
    ],
    mythBuster: {
      myth: 'If you raised preflop with A-K and three players called, you must fire a big flop C-bet on 9-7-4 to "represent an overpair."',
      truth: 'Bluffing A-K into three opponents on 9-7-4 loses chips hand over fist because at least one caller almost always flopped a pair, two pair, or strong draw and will not fold.',
    },
    beginnerTrap:
      'Using heads-up online C-bet habits (betting 70%+ of flops) at a loose live 1/2 table where every single pot goes 4-way to the flop.',
    proTip:
      'Whenever 2+ opponents call your preflop raise, mentally flip a switch labeled "MULTIWAY = HONEST VALUE." Checking your air saves buy-ins every week.',
    lingoSlugs: ['c-bet', 'value-bet', 'fold-equity', 'semi-bluff'],
    quickCheck: {
      prompt: 'You open A♠ K♦ from the Hijack and get THREE callers (CO, BTN, BB). The flop comes 9♣ 7♦ 4♠ and the BB checks to you. What is the strongest play?',
      options: [
        'Shove all-in to protect Ace-high',
        'Bet 75% pot to force all three opponents to fold',
        'Check cleanly - in a 4-way pot on a low connected board, at least one opponent likely hit and pure air C-bets bleed chips',
        'Bet 25% pot to see if anyone raises',
      ],
      answerIndex: 2,
      feedback: 'Four-way on 9-7-4, the probability that all three opponents missed is roughly 30%. With zero pair and zero draw, checking and taking a free card (or folding to heavy action) is overwhelmingly best.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 4.3: VALUE BETTING, POT CONTROL & WINNING FOLDS
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-4-3-1': {
    id: 'lesson-4-3-1',
    phaseNumber: 4,
    headline: 'Give Your Bet a Purpose',
    summary:
      'Before betting, name a weaker hand that might call or a stronger hand that might fold. This helps you distinguish a value bet from a bluff.',
    workedExample:
      'You hold a strong pair and expect someone with a weaker pair to call. That is a value bet. A bluff instead needs a better hand to fold.',
    durationMin: 5,
    sections: [
      {
        heading: 'The Golden Filter For Every Chip You Put In The Middle',
        paragraphs: [
          'Ask a beginner why they bet half-pot on the turn with Middle Pair, and they often answer: "I wanted to see where I was at." That phrase - betting for information - is a chip-leaking illusion.',
          'Every legitimate poker bet falls into one of just two buckets (plus a helpful bonus called Equity Denial):',
        ],
        bullets: [
          '1. Betting For Value: You expect to win MORE than 50% of the time when your opponent CALLS. (Goal: get worse hands to put chips in!)',
          '2. Betting As A Bluff (or Semi-Bluff): You expect to fold out BETTER hands (or hands with real equity against you) often enough to profit.',
          'Bonus Benefit - Equity Denial / Protection: When you bet a vulnerable hand (like 88 on 7-5-2), folding out random overcards like Q-J (which have 6 outs = about 24% equity!) protects your pot share as a secondary bonus - NEVER as an excuse to isolate yourself against only better hands.',
        ],
        cards: ['Js', '9s', 'Kd', '9c', '4h'],
      },
      {
        heading: 'Testing Your Bet Before Clicking The Button',
        paragraphs: [
          'Run this instant 3-second test before every bet: "If my opponent calls this bet, what worse hands are calling me? And if they fold, did any better hands fold?"',
          'If worse hands fold and ONLY better hands call (like betting J-9 on K-9-4-2-A against a tight player), you are neither getting value NOR making a better hand fold. That means CHECKING beats betting by a mile!',
        ],
        bullets: [
          'Value Test Passed? "Worse hands call me more than 50% of the time" → BET!',
          'Bluff Test Passed? "Better hands fold often enough (and/or I hold strong draw equity)" → BET!',
          'Neither Passed? → CHECK! Never pay chips for "information" when a free check preserves your showdown equity.',
        ],
      },
    ],
    keyTakeaways: [
      'There are only TWO fundamental reasons to bet in poker: Value (get worse hands to call) or Bluff (get better hands to fold).',
      '"Betting for information" is a costly leak because worse hands fold and better hands call or raise.',
      'Before every bet, name the specific worse hands that call (for value) or better hands that fold (for a bluff).',
    ],
    mythBuster: {
      myth: 'Betting with a medium pair to "find out where you stand" is disciplined poker.',
      truth: 'Paying chips just to discover you are beat when a check would have kept the pot small and kept opponent bluffs in their range is negative EV.',
    },
    beginnerTrap:
      'Betting the river with a medium hand that CANNOT be called by worse and CANNOT fold out better - literally turning a check-call showdown winner into a chip donation.',
    proTip:
      'Train yourself to whisper "Value" or "Bluff" before clicking Bet on every street in Smarter.Poker Club Arena. If neither word fits cleanly, click Check.',
    lingoSlugs: ['value-bet', 'semi-bluff', 'thin-value-bet', 'expected-value'],
    quickCheck: {
      prompt: 'On the river of K♠ T♦ 6♣ 2♥ 3♠, you hold Q♦ T♣ (second pair) against a tight opponent who checks to you. Worse hands will fold if you bet, and only Kx or better will call. What should you do?',
      options: [
        'Bet full pot to protect your pair of Tens on the river',
        'Fold your hand face-up',
        'Check back - betting fails both the Value test (worse folds) and the Bluff test (better calls)',
        'Bet half-pot for information so you know if they have a King',
      ],
      answerIndex: 2,
      feedback: 'On the river there are no cards left to come (so zero protection is needed). Because worse hands fold and better hands call, checking back captures maximum showdown value.',
    },
  },

  'lesson-4-3-2': {
    id: 'lesson-4-3-2',
    phaseNumber: 4,
    headline: 'Build a Pot With a Strong Hand',
    summary:
      'When weaker hands can call, betting gives them a price to continue. Recheck the board before you bet the next round.',
    workedExample:
      'You flop three of a kind against a player who often calls with a pair. Betting now can collect chips while their pair still looks good to them.',
    durationMin: 6,
    sections: [
      {
        heading: 'Fast-Play Your Monsters: Build The Pot While They Still Have Hope',
        paragraphs: [
          'When beginners flop a set (like 7♠ 7♥ on K♦ 7♣ 4♠), their first instinct is to check and "slow-play" so they do not scare anyone away. At low-stakes cash games and play-credit Club Arena tables, slow-playing is one of the costliest mistakes you can make.',
          'Why? Because of exponential pot growth! To win a 100BB stack by the river starting from a 6BB flop pot, you MUST grow the pot early on the flop and turn. If you check the flop, the pot stays tiny (6BB) and you can mathematically NEVER get stacks in cleanly by the river!',
        ],
        bullets: [
          '3-Street Geometric Growth Example (Starting 6BB pot, 97BB stacks): Bet about 66% flop (4BB → 14BB pot), bet about 75% turn (10.5BB → 35BB pot), bet about 100% river (35BB → 105BB pot!). Miss the flop bet and you lose 50BB+ of potential value.',
          'Opponents call flop bets with top pair, middle pair, overcards, and draws. If you give a free card, a scare card (Ace, fourth straight card, flush card) can kill all action - or worse, let them outdraw you for free!',
          'Even worse: if they had nothing on K-7-4, checking lets them see a free card, whereas if they had K-Q or K-J, they were going to call your flop bet anyway!',
        ],
        cards: ['7s', '7h', 'Kd', '7c', '4s'],
        mathBox: {
          formula: '3-Street Pot Escalation (Fast-Play vs Slow-Play)',
          inputs: '6BB flop pot: Betting about 70% on Flop + Turn + River vs Checking Flop then betting Turn + River',
          result: 'Fast-play builds a about 100BB river pot | Checking flop caps the final pot around about 30BB-40BB (60%+ value lost!)',
        },
      },
      {
        heading: 'The ONLY Rare Spot To Slow-Play',
        paragraphs: [
          'Slow-playing is reserved almost exclusively for ultra-dry boards where YOU heavily block every hand your opponent could call with - for example, holding K♠ K♥ (Top Set) on a K♦ 7♣ 2♠ rainbow board against an aggressive opponent who loves bluffing when checked to.',
          'On ANY board with straight draws, flush draws, or against calling stations who love calling flop bets, fast-play 100% of the time!',
        ],
        bullets: [
          'Fast-play on wet boards: ALWAYS.',
          'Fast-play against calling stations: ALWAYS (they hate folding!).',
          'Fast-play in multiway pots: ALWAYS (bigger pots + higher draw danger).',
        ],
      },
    ],
    keyTakeaways: [
      'Fast-play your Bucket 1 monsters (sets, two pair, straights, flushes) across flop, turn, and river to maximize exponential pot growth.',
      'Checking the flop shrinks the final river pot by more than half AND gives draws free cards to outrun you.',
      'Reserve rare slow-plays only for ultra-dry boards where you block villain’s calling range (e.g., top set KK on K-7-2 rainbow) against aggressive bluffers.',
    ],
    mythBuster: {
      myth: 'Trapping with sets and flushes is how advanced players win big pots.',
      truth: 'Advanced players know you cannot win a big pot without building a medium pot first. Fast-playing monsters extracts maximum value from top pairs, overpairs, and sticky draws.',
    },
    beginnerTrap:
      'Checking back a flopped set on J♥ 9♥ 6♣ to "be sneaky," watching the 8♥ hit the turn, and losing all value or getting stacked by a free flush/straight.',
    proTip:
      'Think backwards from the river: "How big does the turn pot need to be so a normal river bet puts their stack at risk?" That geometric habit turns sets into 100BB winners.',
    lingoSlugs: ['slow-play', 'value-bet', 'geometric-sizing', 'trap'],
    quickCheck: {
      prompt: 'You flop bottom set with 6♠ 6♦ on a Q♥ 9♥ 6♣ flop against a loose caller (100BB deep). What is the most profitable line?',
      options: [
        'Fast-play immediately with a large (about 66%-75% pot) bet to build a 3-street pot and charge Qx and heart/straight draws',
        'Check-call flop and turn, then bet small on the river',
        'Check to disguise your hand and hope they bluff the turn',
        'Bet 15% pot so you do not scare away Queens',
      ],
      answerIndex: 0,
      feedback: 'Q♥ 9♥ 6♣ is packed with Queens, Nines, heart flush draws, and J-T/T-8 straight draws that will gladly pay big bets. Fast-playing builds the pot exponentially while denying free cards.',
    },
  },

  'lesson-4-3-3': {
    id: 'lesson-4-3-3',
    phaseNumber: 4,
    headline: 'Find a Small River Value Bet',
    summary:
      'With no cards left to come, think about the weaker hands that could call. A close value bet depends on what your opponent will pay with.',
    workedExample:
      'You hold top pair on the river. Picture the weaker pairs that would call a small bet, then compare them with the better hands that would call too.',
    durationMin: 6,
    sections: [
      {
        heading: 'What Is A Thin Value Bet?',
        paragraphs: [
          'A thin value bet is betting the river with a medium-strong hand (like Top Pair Medium Kicker, or Top Pair on a slightly scary board) where you STILL expect to beat MORE than 50% of the hands that call you - even though you could occasionally run into a stronger hand.',
          'Beginners check back these rivers out of fear ("What if he has two pair?"). Every time you check back a river where villain would have called a 40%-50% pot bet with second pair or worse Top Pair, you leave pure profit sitting on the felt.',
        ],
        bullets: [
          'The 50%+ Rule: You do NOT need to be 95% sure you have the best hand to value-bet the river! As long as your hand beats >50% of villain’s CALLING range, betting is mathematically +EV (assuming you fold cleanly to a rare river raise).',
          'Sizing For Thin Value: Use SMALLER sizes (33%-55% pot) rather than massive full-pot bets! A 40% pot bet looks super inviting to second pair, weak top pair, and pocket pairs (like 88/99) that would fold to a 100% pot bomb.',
          'Example: You hold A♠ J♦ on J♣ 8♠ 4♦ 2♥ 6♣. Villain checked the turn and checked the river. Bet about 45%-50% pot! Worse Jacks (KJ/QJ/JT), 8x, and 99-TT pay you off constantly.',
        ],
        cards: ['As', 'Jd', 'Jc', '8s', '4d', '2h', '6c'],
        mathBox: {
          formula: 'Thin Value River Threshold (Value Bet + Fold To Raise)',
          inputs: 'Bet 50% pot on river: if villain calls and you win 60% of called showdowns',
          result: 'Win 60% × (+0.5 pot) − Lose 40% × (−0.5 pot) = +0.10 pot pure extra EV vs checking!',
        },
      },
      {
        heading: 'The Secret Safety Net: Bet-Folding The River',
        paragraphs: [
          'Why are beginners terrified of thin value betting? Because they think "If I bet and get check-raised, I am trapped!" No! Bet-folding (betting small for thin value and happily folding if a passive opponent suddenly raises) is one of the highest-EV plays in all of poker.',
          'Low-stakes players rarely bluff-raise the river. So when you bet 45% pot for thin value, you collect money from all their worse calling hands AND safely escape whenever they wake up with a sneaky monster.',
        ],
        bullets: [
          'Best Thin-Value Targets: Calling stations and passive players who check-call down with any pair.',
          'Skip Thin Value Against: Tricky hyper-aggressive players who love check-raising rivers as bluffs, or on terrifying 4-flush / 4-straight rivers where worse pairs cannot call.',
        ],
      },
    ],
    keyTakeaways: [
      'Thin value betting means betting the river whenever your hand beats >50% of the opponent’s CALLING range.',
      'Use modest river sizing (33%-55% pot) to coax calls from second pairs, underpairs, and weaker kickers.',
      'Master the "Bet-Fold": bet cleanly for thin value and comfortably fold if a typical low-stakes opponent springs a river raise.',
    ],
    mythBuster: {
      myth: 'If you bet the river for value and get shown a better hand, your thin value bet was a mistake.',
      truth: 'If your river value bet gets called and wins 65% of the time, it will lose 35% of the time - and still be wildly profitable! Losing occasionally to a better hand proves you are betting thin enough.',
    },
    beginnerTrap:
      'Checking back Top Pair Good Kicker on a safe brick river because "I just want to see a showdown," throwing away 10BB-20BB of easy value per session.',
    proTip:
      'On brick rivers when villain checks to you, always ask: "Would a worse pair call a 40% pot bet here?" If yes, bet it - and prepare to fold calmly if raised.',
    lingoSlugs: ['thin-value-bet', 'value-bet', 'expected-value', 'block-bet'],
    quickCheck: {
      prompt: 'You hold K♦ Q♠ on a K♣ 9♦ 4♠ 2♥ 7♣ board after betting the flop and checking back the turn. Your passive opponent checks the river to you. What is the highest-EV play?',
      options: [
        'Check back because KQ is only one pair',
        'Make a thin value bet (about 45%-55% pot) to get paid by worse Kings, 9x, and pocket pairs - and fold if raised',
        'Check back to avoid ever running into a slow-played set',
        'Overbet 200% pot so only better hands call',
      ],
      answerIndex: 1,
      feedback: 'After checking back the turn, your opponent’s range is full of weaker Kings (KT, KJ, K8s), 9x, and pocket pairs that will gladly call a about 45%-55% river value bet on a safe brick runout.',
    },
  },

  'lesson-4-3-4': {
    id: 'lesson-4-3-4',
    phaseNumber: 4,
    headline: 'Keep a Medium Hand Manageable',
    summary:
      'With a hand that can win at showdown, checking can keep the pot small. Reassess if your opponent bets or the board changes.',
    workedExample:
      'You have second pair and act last on the turn. A check lets you see the river for the current pot, provided no one else remains to act.',
    durationMin: 5,
    sections: [
      {
        heading: 'Matching Pot Size To Hand Strength',
        paragraphs: [
          'Every time chips go into the pot on an early street, the pot doubles or triples - making the turn and river bets exponentially larger. With a Bucket 3 medium hand (like Q-J on Q-9-4, or 9-9 on J-7-2), letting the pot explode guarantees that by the river only better hands stay in.',
          'Pot Control means deliberately skipping ONE betting street (usually checking back either the flop OR the turn when In Position) so the hand plays as a comfortable two-street pot instead of a massive three-street stack-off.',
        ],
        bullets: [
          'Pattern A (Bet Flop → Check Back Turn → Value-Bet or Call River): Ideal on boards where you want to charge flop draws with Top Pair Weak Kicker, slow down on the turn, and then pick off river bluffs or collect thin river value.',
          'Pattern B (Check Back Flop → Call Turn → Call/Bet River): Ideal on dry boards with strong second pair or underpairs (like TT on K-7-2).',
          'Pattern C (Out Of Position Pot Control): Check-call a small bet rather than leading out or check-raising, keeping villain’s bluffs in the pot and avoiding a bloated OOP disaster.',
        ],
        cards: ['Qh', 'Jd', 'Qs', '9c', '4d'],
      },
      {
        heading: 'Why Position Makes Pot Control Easy',
        paragraphs: [
          'Notice why In Position players dominate pot control: whenever your opponent checks to you on the flop or turn, you hold the steering wheel - one click of the Check button freezes the pot size immediately and gives you a free card.',
          'Out of Position, you cannot force a free card - which is one more reason we play tighter OOP preflop!',
        ],
        bullets: [
          'Never confuse Pot Control with passive folding: you are keeping the pot medium so you can COMFORTABLY call a river bluff or bet for thin value.',
          'If a super-safe brick hits the river after you check back the turn, remember Lesson 4.3.3: collect that thin value bet!',
        ],
      },
    ],
    keyTakeaways: [
      'Pot control limits medium-strength hands (Bucket 3) to 1-2 streets of betting instead of 3 massive streets.',
      'In Position, use Bet-Check-Bet (or Check-Call-Bet) to keep pots comfortable and induce opponent bluffs.',
      'Checking back the turn with vulnerable top pair weak kicker prevents getting check-raised off your equity while keeping worse pairs calling on the river.',
    ],
    mythBuster: {
      myth: 'If you bet the flop with Top Pair Weak Kicker, you must keep betting the turn so you do not give a free card.',
      truth: 'Betting all three streets with Top Pair Weak Kicker isolates you against stronger Top Pairs and Two Pairs. Checking back the turn controls the pot, induces river bluffs, and saves huge stacks.',
    },
    beginnerTrap:
      'Firing three 75% pot barrels with Q-T on Q-8-4-2-7 against a tight player who calls down with K-Q, A-Q, and sets.',
    proTip:
      'Before betting the turn with a one-pair hand, ask: "Will I happily call if they check-raise me right now?" If your stomach drops at the thought, check back the turn for pot control!',
    lingoSlugs: ['in-position', 'value-bet', 'thin-value-bet', 'spr'],
    quickCheck: {
      prompt: 'You open A♦ 9♦ on the Button, BB calls, and the flop lands A♠ 8♣ 4♥. You bet 33% pot on the flop and BB calls. The turn is the 2♠ and BB checks. What is the cleanest pot-control line?',
      options: [
        'Check back the turn to keep the pot medium - planning to call a river bet or make a thin value bet if BB checks again',
        'Check back the turn and fold to any river bet automatically',
        'Bet 100% pot on the turn and shove the river',
        'Open-fold on the turn because BB might have A-K',
      ],
      answerIndex: 0,
      feedback: 'A-9 on A-8-4-2 is a textbook 2-street hand (not a 3-street stack-off). Checking back the turn controls the pot, keeps worse Aces/8x calling on the river, and lets BB bluff missed draws.',
    },
  },

  'lesson-4-3-5': {
    id: 'lesson-4-3-5',
    phaseNumber: 4,
    headline: 'Reconsider After a Big Raise',
    summary:
      'A raise changes the price and what your opponent might hold. A strong-looking pair can still be a reasonable fold.',
    workedExample:
      'You have one pair. A player who has only called suddenly raises a large turn bet. Reassess the hand before matching the raise.',
    durationMin: 6,
    sections: [
      {
        heading: 'The Baluga Theorem Explained',
        paragraphs: [
          'In 2006, poker coach Andrew "BalugaWhale" Seidman coined a timeless low-stakes maxim known ever since as the Baluga Theorem: "You should strongly re-evaluate the strength of a one-pair hand in the face of a TURN raise."',
          'Why does this rule remain devastatingly true at low-stakes live cash games, home games, and recreational tables today? Because most recreational players love bluffing the FLOP - yet they almost NEVER bluff-raise the TURN or RIVER!',
        ],
        bullets: [
          'When a typical low-stakes player calls your flop bet and then suddenly check-raises your turn bet (or river bet), their range is overwhelmingly Two Pair, Sets, Straights, or Flushes.',
          'Even Pocket Aces or Top Pair Top Kicker (A-K on K-9-6-4) is usually drawing to just 2 to 5 outs against a turn check-raise from a passive regular.',
          'Exception Check: Only call down one pair against a turn/river raise if (1) SPR is very low (<3), (2) the opponent is a proven hyper-maniac who raises air constantly, OR (3) you also hold a strong redraw (like TPTK + Nut Flush Draw).',
        ],
        cards: ['Ah', 'Ks', 'Kd', '9c', '6s', '4d'],
      },
      {
        heading: 'Why Folding Correctly Prints Massive Win-Rate',
        paragraphs: [
          'A chip saved is literally identical to a chip won. Folding Pocket Aces on a scary turn against a nit’s 3x check-raise feels uncomfortable in the moment - yet saving 65BB in one spot equals winning ten entire small pots!',
          'Remember: you are NOT folding because you are scared. You are folding because population tendencies show turn and river raises are wildly under-bluffed at low stakes.',
        ],
        bullets: [
          'Ask 3 rapid questions facing a turn/river raise: (1) Is this player capable of bluff-raising big here? (2) What natural bluffs even exist on this board? (3) Do I beat ANY of their value raises?',
          'If they are a standard passive/recreational player and you beat ZERO value raises, lay your one pair down cleanly and smile - you just made a pro-level fold!',
        ],
      },
    ],
    keyTakeaways: [
      'Baluga Theorem: Strongly re-evaluate (and usually fold!) one-pair hands when facing a turn or river raise at low stakes.',
      'Low-stakes pools drastically under-bluff turn and river raises - those raises almost always represent Two Pair or better.',
      'Exceptions: very low SPR, proven maniac opponents, or holding a monster redraw alongside your pair.',
    ],
    mythBuster: {
      myth: 'You can never fold Pocket Aces or Top Pair Top Kicker after hitting a safe-looking flop.',
      truth: 'Refusing to fold one pair when a passive opponent screams "Two Pair or Set!" with a giant turn check-raise is the #1 reason strong beginners give back an entire session’s winnings in a single hand.',
    },
    beginnerTrap:
      'Saying "I know he probably has a set, I just have to pay him off to see it" - paying 60BB out of curiosity costs fortunes over a year.',
    proTip:
      'Think of every disciplined Baluga fold as immediately depositing +50BB back into your bankroll. Track your best folds in Smarter.Poker Session Notes - they are badges of skill!',
    lingoSlugs: ['exploitative-play', 'value-bet', 'spr', 'villain'],
    quickCheck: {
      prompt: 'You hold A♠ A♥ (100BB deep) on a J♣ 8♦ 5♠ 4♥ board. A tight-passive player who called your flop bet suddenly check-raises your 2/3-pot turn barrel 3.5x. What does the Baluga Theorem advise?',
      options: [
        'Min-re-raise to find out if they have a set',
        'Strongly consider folding your overpair - tight-passive turn check-raises at deep SPR are overwhelmingly Two Pair, Sets, or Straights',
        'Shove all-in immediately because Pocket Aces can never be folded',
        'Call turn and river blindly because the board has no flush',
      ],
      answerIndex: 1,
      feedback: 'At 100BB deep against a tight-passive opponent, a 3.5x turn check-raise on J-8-5-4 almost never contains bluffs - it screams 88, 55, 44, J8, or 76. Making the disciplined Baluga fold saves your stack.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 4.4: SMART BLUFFING, SEMI-BLUFFING & TURN/RIVER PLANS
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-4-4-1': {
    id: 'lesson-4-4-1',
    phaseNumber: 4,
    headline: 'Bluff With a Draw',
    summary:
      'A bet with a draw can win when opponents fold. If called, an unseen card may still complete your hand. This is called a semi-bluff.',
    workedExample:
      'You have four hearts with one shared card still to come. A bet might win now. If called, a fifth heart could still improve you to a flush.',
    durationMin: 6,
    sections: [
      {
        heading: 'How Fold Equity + Draw Equity Combine Into A Superweapon',
        paragraphs: [
          'A Semi-Bluff is a bet or raise made with a hand that is currently behind (usually a draw) yet holds solid equity to improve into the best hand if called.',
          'Unlike a pure bluff (where getting called means you are dead), a semi-bluff wins in TWO completely separate ways:',
        ],
        bullets: [
          'Way 1 - Fold Equity RIGHT NOW: Your opponent folds better one-pair hands or Ace-high immediately, handing you the entire pot uncontested.',
          `Way 2 - Draw Equity WHEN CALLED: Even when villain calls with Top Pair, your 9-out flush draw STILL wins ${FLUSH_FLOP_EQ} of the time by the river (an 8-out OESD wins ${OESD_FLOP_EQ}; a 15-out combo draw is a ${COMBO_FLOP_EQ} FAVORITE!).`,
          'Bonus Benefit - Disguise & Balance: Betting your draws makes your value bets get paid off more often, AND builds a giant pot in advance for the times your flush or straight actually hits!',
        ],
        cards: ['As', 'Qs', 'Ks', '7s', '4d'],
        mathBox: {
          formula: 'Semi-Bluff Synergy = Immediate Fold Equity + Backup Draw Equity',
          inputs: `66% pot flop semi-bluff with 9-out Nut Flush Draw (bluff needs ${BE_TWO_THIRDS} folds alone)`,
          result: `Even if villain folds only 25% of the time, your ${FLUSH_FLOP_EQ} backup equity makes the semi-bluff hugely +EV!`,
        },
      },
      {
        heading: 'Which Draws To Semi-Bluff vs. Just Call',
        paragraphs: [
          'Prioritize semi-bluffing draws that have LOW showdown value (you cannot win by checking) and HIGH upside (nut flush draws, OESDs, combo draws, and gutshots with two overcards).',
          'Wait before check-raising weak draws like low gutshots (4 outs) against calling stations - semi-bluffs work best when your opponent is actually capable of folding!',
        ],
        bullets: [
          'Prime Flop Semi-Bluffs: Flush draws (especially Nut Flush Draws like A♠ 5♠), Open-Ended Straight Draws (J-T on Q-9-3), and Combo Draws (8♠ 7♠ on 9♠ 6♠ 2♦).',
          'Prefer Calling Over Raising: Medium pair + weak draw (e.g., 8♠ 7♠ on 8♥ 6♠ 2♣) - you already have showdown value, so avoid getting blown off your equity by a 3-bet.',
        ],
      },
    ],
    keyTakeaways: [
      'A semi-bluff bets or raises with a drawing hand, giving you TWO ways to win: opponent folds now OR you hit your draw later.',
      `Strong draws carry ${OESD_FLOP_EQ} (OESD), ${FLUSH_FLOP_EQ} (Flush Draw), up to ${COMBO_FLOP_EQ} (Combo Draw) backup equity even when called.`,
      'Semi-bluffing disguises your monsters and builds bigger pots in advance for when your draw completes.',
    ],
    mythBuster: {
      myth: 'You should always check-call with draws to see the next card as cheaply as possible.',
      truth: 'Passively check-calling every draw throws away all fold equity, tells opponents "I am on a draw!", and leaves the pot tiny when you finally hit.',
    },
    beginnerTrap:
      'Blasting huge all-in semi-bluffs with a 4-out gutshot against a calling station who never folds top pair.',
    proTip:
      'Whenever you flop an 8+ out draw with no made pair, default to betting or check-raising as a semi-bluff - it is the cleanest, lowest-stress form of aggression in poker.',
    lingoSlugs: ['semi-bluff', 'fold-equity', 'outs', 'equity'],
    quickCheck: {
      prompt: 'Why is betting a 9-out Nut Flush Draw on the flop (semi-bluffing) usually superior to bluffing with 7♣ 2♦ (pure air)?',
      options: [
        'Because opponents are legally required to fold more often to flush draws',
        'Because a Nut Flush Draw is already ahead of Top Pair on the flop',
        'Because semi-bluffs cost fewer chips to bet than pure bluffs',
        `Both win when the opponent folds, but the Nut Flush Draw STILL retains ${FLUSH_FLOP_EQ} equity to win the pot even when called`,
      ],
      answerIndex: 3,
      feedback: `Semi-bluffing stacks Fold Equity on top of ${FLUSH_FLOP_EQ} backup draw equity, turning borderline spots into huge winners while pure air wins 0% when called.`,
    },
  },

  'lesson-4-4-2': {
    id: 'lesson-4-4-2',
    phaseNumber: 4,
    headline: 'Choose a Bluff Candidate',
    summary:
      'Consider whether your cards can improve and whether they remove strong hands your opponent might hold. Also ask which better hands could actually fold.',
    workedExample:
      'You missed an open-ended straight draw. Before bluffing, name a better hand that might fold and check whether your prior bets fit the hand you represent.',
    durationMin: 6,
    sections: [
      {
        heading: 'The 3-Part Smart Bluff Checklist',
        paragraphs: [
          'Every time you consider running a bluff - especially on the turn or river - grade your hand against three objective filters. If your hand fails two of the three, click Check and wait for a better spot:',
        ],
        bullets: [
          '1. Zero Showdown Value (You Cannot Win By Checking): Bluff hands like missed 8-7 or Q-J high - NEVER turn a solid second pair (like 99) into a bluff when it can already win at showdown!',
          '2. Relevant Blockers (Blocking Villain’s Calling Hands): The single best river bluff card on a 3-spade river (K♠ 9♦ 6♠ 3♣ 2♠) is holding the A♠! Holding the A♠ makes it mathematically IMPOSSIBLE for villain to hold the Nut Flush, dramatically increasing folds.',
          '3. Credible Story (Your Range Actually Has The Monsters): Never try to represent a flush or straight that your preflop/flop actions already ruled out! If you checked back flop AND turn on a dry board, randomly overbetting a blank river rarely tells a believable story.',
        ],
        cards: ['As', 'Jd', 'Ks', '9d', '6s', '3c', '2s'],
      },
      {
        heading: 'Unblocking Folds: The Pro Blocker Nuance',
        paragraphs: [
          'Great bluffers look at BOTH sides of blockers: you want to BLOCK hands that CALL you (like holding the A♠ on a spade river, or holding a Queen on a Q-high board) and UNBLOCK hands that FOLD to you!',
          'Example: On a J♦ 9♦ 4♣ 2♠ 7♣ brick river, holding missed K♦ T♦ is actually a WORSE bluff than holding Q♠ T♠ - why? Because K♦ T♦ blocks villain’s missed diamond flush draws that would have FOLDED to your bet anyway! Holding non-diamond missed straight draws means villain holds MORE busted diamonds that snap-fold.',
        ],
        bullets: [
          'Good River Bluff: Holding A♠ (blocks nut flush calls) when the flush completes.',
          'Good River Bluff: Holding missed straight draws on brick rivers that do NOT block villain’s busted flush draws.',
          'Bad River Bluff: Turning Ace-high or a medium pair with real showdown value into a panic bluff.',
        ],
      },
    ],
    keyTakeaways: [
      'Great bluffs check 3 boxes: (1) Zero showdown value, (2) Blockers to villain’s calling/nut hands, and (3) A credible street-by-street story.',
      'Holding the Ace of a completed flush suit (like A♠ on a 3-spade river) is the classic high-value blocker bluff.',
      'Never turn medium showdown value into a bluff when checking already beats villain’s missed draws.',
    ],
    mythBuster: {
      myth: 'The best time to bluff is whenever you have the absolute worst hand possible.',
      truth: 'Not all zero-equity hands are equal! A missed hand with key blockers (like A♠ on a spade river) gets dramatically more folds than a random unblocking trash hand.',
    },
    beginnerTrap:
      'Bluffing missed diamond flush draws on a brick river while forgetting that holding two diamonds removes missed diamonds from villain’s folding range.',
    proTip:
      'Before pulling the trigger on a river bluff, ask: "What EXACT monster am I representing, and would I have played that monster the exact same way on flop and turn?" If no, check and save your chips.',
    lingoSlugs: ['blocker', 'fold-equity', 'polarized-range', 'range'],
    quickCheck: {
      prompt: 'The river board completes a three-spade flush: K♠ 8♦ 5♠ 2♣ 4♠. You missed your hand and want to represent the flush with a river bluff. Which holding is the strongest blocker bluff candidate?',
      options: [
        'K♣ J♣ (already has Top Pair showdown value - should never turn into a bluff)',
        '7♣ 6♥ (blocks zero spades and zero Kings)',
        '9♥ 9♦ (medium pocket pair that beats missed draws)',
        'A♠ T♦ (holds the A♠ nut-flush blocker and has little showdown value vs pairs)',
      ],
      answerIndex: 3,
      feedback: 'A♠ T♦ blocks the Nut Flush (making it impossible for villain to hold the Ace-high spade flush) while having no made pair - making it a textbook blocker bluff when representing spades.',
    },
  },

  'lesson-4-4-3': {
    id: 'lesson-4-4-3',
    phaseNumber: 4,
    headline: 'Choose Who to Bluff',
    summary:
      'A bluff gains value when opponents fold enough hands. If a player frequently calls with weak pairs, strong hands make better betting candidates.',
    workedExample:
      'A player has called several river bets with weak pairs. Before trying to bluff them, consider whether you have seen them fold similar hands.',
    durationMin: 5,
    sections: [
      {
        heading: 'Rule #1 Of Exploitative Poker: Never Bluff A Calling Station',
        paragraphs: [
          'A bluff ONLY profits when your opponent folds often enough. If you fire a 66% pot bluff, villain must fold more than ' + BE_TWO_THIRDS + ' of the time just for you to break even.',
          'Against a recreational Calling Station who loves calling down with any pair ("I thought you had Ace-King!"), their folding frequency drops near 15%-20%. No matter how pretty your blockers or story are, bluffing a calling station burns chips!',
        ],
        bullets: [
          'Against Calling Stations: Drop bluffs nearly to ZERO and relentlessly value-bet even Top Pair Weak Kicker and Second Pair.',
          'Against Tight Nits & Over-Folders: Increase your bluffing and blind-stealing dramatically - they fold any time a scary turn/river arrives.',
        ],
        mathBox: {
          formula: 'Bluff Profit Requires: Villain Fold % > Bet / (Pot + Bet)',
          inputs: '66% pot river bluff vs Calling Station (folds 20%) vs Tight Nit (folds 60%)',
          result: `Need ${BE_TWO_THIRDS} folds to break even → Massive LOSS vs Calling Station (20%) | Massive PROFIT vs Nit (60%)!`,
        },
      },
      {
        heading: 'Attacking Capped Ranges: Spotting When Villain Cannot Have The Nuts',
        paragraphs: [
          'Even against solid players, your #1 bluff target is a "Capped Range" - a situation where your opponent’s previous passive actions (checking and calling) mathematically eliminate most monsters from their hand.',
          'Classic Capped Range spot: You bet the flop on J♦ 8♣ 4♠, villain calls. Turn is 2♥, both players check (or villain checks twice after you checked back flop). River is the A♠! Because villain would have raised sets/two pair earlier and rarely checked an Ace twice, their range is heavily capped at weak Jx, 8x, and pocket pairs - a crisp 75%-100% pot bet prints folds!',
        ],
        bullets: [
          'Signs Of A Capped Range: Villain flat-called preflop (no AA/KK/QQ/AK), checked twice on a wet board (no sets/two pair), or checked back a scare card.',
          'When YOUR range is uncapped (you still hold AA, Sets, Flushes, Top Two) and VILLAIN’S range is capped at one pair, large bets put maximum pressure on them.',
        ],
      },
    ],
    keyTakeaways: [
      'Never bluff Calling Stations - if an opponent hates folding pairs, switch 100% to relentless value betting.',
      'Target Tight Nits and Capped Ranges (opponents whose passive actions rule out monsters like sets, two pairs, and top overpairs).',
      `Always compare villain’s realistic fold frequency against your bluff break-even price (${BE_THIRD} for 1/3 pot, ${BE_TWO_THIRDS} for 2/3 pot, ${BE_FULL_POT} for full pot).`,
    ],
    mythBuster: {
      myth: 'If someone calls my flop and turn bets, I have to fire a huge river bluff to finally push them off their hand.',
      truth: 'Against a calling station who already called two streets, firing a third barrel bluff ("triple-barrel spew") is the fastest way to donate an entire stack. Give up and value-bet them next hand!',
    },
    beginnerTrap:
      'Running a fancy multi-street bluff against a player who literally just called down 3 streets with bottom pair two orbits earlier.',
    proTip:
      'Before bluffing any river, glance at your mental player tag first: "Station → Check and give up. Nit or Capped Reg → Pull the trigger!"',
    lingoSlugs: ['capped-range', 'exploitative-play', 'fold-equity', 'barrel'],
    quickCheck: {
      prompt: 'You hold missed 9♠ 8♠ on the river against an opponent who has called down three streets with weak second pair twice in the last 20 minutes. The river is a brick. What is the best play?',
      options: [
        'Bet 33% pot as a small river bluff',
        'Overbet 150% pot to finally force them to fold',
        'Min-bet to represent a set',
        'Check and give up - never bluff a proven calling station whose fold frequency is far below break-even',
      ],
      answerIndex: 3,
      feedback: 'Calling stations fold far too rarely to make pure river bluffs profitable. Save your bluff chips against stations and punish them mercilessly with thin value bets when you hold a pair.',
    },
  },

  'lesson-4-4-4': {
    id: 'lesson-4-4-4',
    phaseNumber: 4,
    headline: 'Read the Turn Card',
    summary:
      'Compare the fourth shared card with the flop. It might complete a draw, make a higher pair possible or change very little.',
    workedExample:
      'The flop has two clubs and the turn brings a third. Recheck which flushes are now possible and whether either player could realistically have one.',
    durationMin: 6,
    sections: [
      {
        heading: 'The 4 Types Of Turn Cards & How They Shift Action',
        paragraphs: [
          'The flop only tells half the story. When the 4th community card peels off, equities can freeze in place or flip completely upside down. Sort every turn into one of four categories:',
        ],
        bullets: [
          '1. Bricks (Total Blanks - e.g., 2♣ on K♠ 9♦ 5♥): Nothing changed! Hands that were ahead on the flop stay ahead; keep firing your value barrels and strong semi-bluffs cleanly.',
          '2. High Overcards (A, K, Q hitting a lower flop - e.g., A♦ on J♣ 8♠ 4♦): Great SECOND-BARREL cards for the preflop raiser! The Ace/King smashes YOUR raising range far more than the Big Blind’s calling range, putting enormous pressure on villain’s flopped Jacks and Eights.',
          '3. Draw-Completing Scare Cards (3rd flush card or 4-straight card - e.g., 9♥ on Q♥ 8♥ 6♣): Danger alert! Slow down with bare one-pair hands (pot control / check back), because villain’s calling range is heavily loaded with flush and straight draws that just arrived.',
          '4. Board-Pairing Cards (e.g., 8♦ on Q♠ 8♣ 3♥): Top card pairing favors the preflop raiser slightly; middle/bottom card pairing favors the Big Blind caller (more trips combos!) - tighten up bluffs and respect check-raises.',
        ],
        cards: ['Jc', '8s', '4d', 'Ad'],
      },
      {
        heading: 'Planning Your Turn Double-Barrel Before Betting The Flop',
        paragraphs: [
          'Winning players do not wait until the turn hits to improvise. When you C-bet a semi-bluff on the flop (like Q♠ T♠ on J♣ 8♦ 4♠), immediately note your favorite turn cards: "Any Ace, King, Queen, 9, or spade is a green light to fire a 2/3-pot turn barrel; a brick 2♥ slows me down."',
          'Also note turn sizing: turn bets are typically LARGER than dry-board flop bets (66%-80% pot, or even overbets when you hold a massive nut advantage on an Ace overcard) because only 1 card remains and you want to charge draws heavily.',
        ],
        bullets: [
          'Green-Light Turn Barrels (As Aggressor): High overcards (A/K/Q) that hit your range, or cards that give your hand fresh equity (turned flush/straight draw).',
          'Yellow/Red-Light Turn Cards: Flush-completing or straight-completing cards when you only hold bare one pair - check back for pot control!',
        ],
      },
    ],
    keyTakeaways: [
      'Classify every turn instantly: Brick, High Overcard, Draw-Completer, or Board-Pair.',
      'High overcards (A, K, Q) on low/mid flops heavily favor the preflop raiser and make prime double-barrel bluff and value cards.',
      'When a flush-completing or straight-completing scare card lands, check back bare one-pair hands to control the pot.',
    ],
    mythBuster: {
      myth: 'Whenever a flush card hits the turn, you should bet big to scare away the opponent.',
      truth: 'If your opponent called your flop bet on a two-tone board, their calling range holds far more flushes than a random hand. Firing big into a completed flush with bare top pair pays off their monsters and folds out only worse hands.',
    },
    beginnerTrap:
      'Auto-checking every turn after a flop C-bet when an Ace or King peels off - wasting the single best range-advantage barrel card in Texas Hold’em.',
    proTip:
      'On low flops like 9-7-3, an A, K, or Q turn is your best friend as the preflop raiser; a 6, 8, T, or third flush card is your opponent’s best friend.',
    lingoSlugs: ['barrel', 'board-texture', 'range-advantage', 'wet-board'],
    quickCheck: {
      prompt: 'You open K♠ Q♦ on the Button, Big Blind calls, and you C-bet a J♣ 8♦ 4♣ flop (getting called). The turn brings the A♠ (giving you a gutshot + huge range advantage). Which statement is most accurate?',
      options: [
        'You should open-fold because the Big Blind always holds Pocket Aces',
        'The A♠ is a total brick that changes nothing about either range',
        'The A♠ is a prime scare-card double-barrel turn for the Button - it smashes your preflop raising range and pressures BB’s Jx and 8x pairs heavily',
        'You should check back because high overcards hurt the preflop raiser',
      ],
      answerIndex: 2,
      feedback: 'The A♠ hits the Button’s raising range much harder than the Big Blind’s calling range, downgrades BB’s Jacks and Eights, AND gives your KQ a gutshot to the nut straight - making a 66%-75% turn barrel powerful.',
    },
  },

  'lesson-4-4-5': {
    id: 'lesson-4-4-5',
    phaseNumber: 4,
    headline: 'Decide on the River',
    summary:
      'There are no more shared cards to come. Facing a bet, compare the price of a call with how often your hand could beat the hands your opponent would bet.',
    workedExample:
      'There are 60 chips in the middle after your opponent’s river bet. A call costs you 20. You need to win at least one time in four to break even.',
    durationMin: 6,
    sections: [
      {
        heading: 'Why River Betting Ranges Become Polarized',
        paragraphs: [
          'On the flop and turn, draws still have equity and medium pairs need protection. On the RIVER, every hand is finished forever: either you have the best hand (100% equity) or you lose (0% equity).',
          'Because medium hands want to check and reach showdown cheaply, strong river betting ranges naturally split into two opposite poles - a Polarized Range: strong VALUE hands at the top + carefully chosen BLUFFS at the bottom.',
        ],
        bullets: [
          `Sizing Sets The Bluff Ratio: On a half-pot river bet, a balanced polarized range contains ${BLUFF_SHARE_HALF} bluffs (3 value : 1 bluff). On a full-pot bet, it contains ${BLUFF_SHARE_POT} bluffs (2 value : 1 bluff). On a 150% overbet, up to ${BLUFF_SHARE_OVERBET} bluffs!`,
          'When To Overbet The River (125%-150% Pot): When YOUR range is uncapped (you hold nut flushes, straights, sets) and VILLAIN’S range is capped at one pair - big sizing extracts massive value from stubborn callers AND forces tough folds when bluffing.',
          'When To Bet Small On The River (33%-50% Pot): Thin value bets (Lesson 4.3.3) or block-bets out of position when you want weak pairs to call.',
        ],
        mathBox: {
          formula: 'Bluff-Catcher Required Win Rate = Bet / (Pot + 2 × Bet)',
          inputs: 'Facing 1/2 pot, Full Pot, or 150% Overbet on the river',
          result: `1/2 Pot: need ${REQ_EQ_HALF} wins | Full Pot: need ${REQ_EQ_FULL_POT} wins | 150% Overbet: need ${REQ_EQ_OVERBET_150} wins!`,
        },
      },
      {
        heading: 'Disciplined River Bluff-Catching: Beat The Bluffs, Respect The Pool',
        paragraphs: [
          'A "bluff-catcher" is a medium hand (like Top Pair Weak Kicker or Second Pair) that loses to every value bet yet beats every pure bluff. Facing a river bet with a bluff-catcher, run three crisp checks:',
        ],
        bullets: [
          `1. Check The Price: Facing a half-pot bet, you only need villain to be bluffing >${REQ_EQ_HALF} of the time to call profitably. Facing a full-pot bet, >${REQ_EQ_FULL_POT}.`,
          '2. Count Natural Missed Draws: Did the flush draw and straight draw BOTH brick out on the river? More missed draws = MORE natural bluffs = call lighter! Did EVERY draw get there? Fewer bluffs = fold easily!',
          '3. Check Your Blockers & Player Type: Avoid bluff-catching against tight passive nits who rarely bluff rivers, and avoid calling when your own cards block villain’s missed draws.',
        ],
      },
    ],
    keyTakeaways: [
      'On the river, betting ranges polarize into strong value + selective bluffs while medium hands check to realize showdown value.',
      `Match your bluff-catching threshold to the bet price: ${REQ_EQ_HALF} vs 1/2 pot, ${REQ_EQ_FULL_POT} vs full pot, ${REQ_EQ_OVERBET_150} vs 150% overbet.`,
      'Bluff-catch wider when obvious flop/turn draws bricked out against aggressive players; fold disciplinedly when draws completed or against passive nits.',
    ],
    mythBuster: {
      myth: 'If an opponent bets huge (full pot or overbet) on the river, they must be bluffing because value hands would bet smaller to get called.',
      truth: 'At low stakes, huge river bets and overbets are heavily weighted toward MONSTERS (flushes, full houses, sets) far more often than bluffs. Verify missed draws and player aggression before hero-calling big river bombs.',
    },
    beginnerTrap:
      'Hero-calling full-pot river bets on completed flush boards against passive opponents "just to keep them honest."',
    proTip:
      'Whenever you face a tough river bet with a bluff-catcher, literally name 3 realistic bluff hands villain could hold. If you struggle to name even 2 credible bluffs, click Fold!',
    lingoSlugs: ['polarized-range', 'overbet', 'pot-odds', 'blocker'],
    quickCheck: {
      prompt: 'You face a Full-Pot (100%) river bet holding a pure bluff-catcher (beats all bluffs, loses to all value). How often must your opponent be bluffing for a call to break even?',
      options: [
        `At least ${REQ_EQ_THIRD} of the time (1 in 5)`,
        'At least 50% of the time (1 in 2)',
        `At least ${REQ_EQ_FULL_POT} of the time (1 in 3)`,
        `At least ${REQ_EQ_HALF} of the time (1 in 4)`,
      ],
      answerIndex: 2,
      feedback: `Facing a full-pot bet (risking 1 pot to win 2 pots in the middle, total final pot = 3), you need 1 / 3 = ${REQ_EQ_FULL_POT} wins - meaning your opponent must be bluffing more than one-third of the time.`,
    },
  },
});
