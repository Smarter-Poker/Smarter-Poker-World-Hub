/**
 * Flop board texture learn guides (src/content/learn/boardTextures.js)
 *
 * Source for /learn/board-textures and /learn/board-textures/[slug], and for
 * the Markdown mirrors, search, sitemap, dataset catalog and MCP tool that
 * read these entries. Twelve No-Limit Hold'em flop archetypes, each with
 * strategy advice and a one-click link to /tools/board-texture-analyzer.
 *
 * WHAT IS COMPUTED AND WHAT IS ADVICE (2026-12-17 audit, correction BT):
 *
 * - The c-bet mix for every archetype (cbetFrequency, cbetSize,
 *   cbetGuideline and the check / small / big percentages) is NOT typed in
 *   here. It is produced at module load by analyzeFlop(entry.analyzerQuery)
 *   in src/lib/poker/tools/board-texture-analyzer.mjs, the same function the
 *   analyzer page runs, and carries that module's label
 *   BOARD_TEXTURE_GUIDELINE_LABEL. It is a hand-written rule of thumb keyed
 *   on board class. This repository holds no per-board strategy output from
 *   any equilibrium program, so nothing here may claim to be one.
 * - Board facts quoted in prose (no straight possible, share of holdings
 *   that flop a flush, two-card hit rates) are computed below from the same
 *   module or by exact counting, never typed.
 * - Range and nut advantage, check-raise tendencies and every strategy
 *   bullet are qualitative teaching advice. They carry no frequencies or
 *   range-equity figures, because none of those are computed in this repo.
 *
 * Why it broke: the guides were written as an encyclopedia of typed-in
 * "solver" frequencies and equity splits, separately from the analyzer, so
 * they disagreed with it (A-5-4 two-tone: guide 38% To 52%, analyzer about
 * 90%) and claimed precision nothing here produces. Pinned by
 * __tests__/board-texture-guides-match-the-analyzer.law.test.mjs.
 *
 * House style: Title Case, no em or en dashes, no emoji.
 */
import {
  analyzeFlop,
  guidelineLine,
  BOARD_TEXTURE_GUIDELINE_LABEL,
  BOARD_TEXTURE_GUIDELINE_BASIS,
} from '../../lib/poker/tools/board-texture-analyzer.mjs';

export { BOARD_TEXTURE_GUIDELINE_LABEL, BOARD_TEXTURE_GUIDELINE_BASIS };

export const BOARD_TEXTURES_AS_OF = '2026-12-17';
export const BOARD_TEXTURES_BASE_PATH = '/learn/board-textures';
export const BOARD_TEXTURES_URL = 'https://smarter.poker/learn/board-textures';

export function boardTexturePath(slug) {
  return `/learn/board-textures/${slug}`;
}

export const BOARD_TEXTURE_CATEGORIES = [
  'Static Dry High',
  'Dynamic Connected',
  'Monotone & Flush-Heavy',
  'Paired & Trips Boards',
];

/** How the c-bet figures on these guides are produced, stated on every surface. */
export const BOARD_TEXTURE_GUIDES_METHOD_LINE =
  'C-Bet Figures Come From The Flop Board Texture Analyzer For Each Example Board (BTN Vs BB Single Raised Pot). They Are An Approximate Guideline By Board Class, Not Computed From Ranges. Range Advantage, Nut Advantage And Check-Raise Notes Are Qualitative Advice.';

/** Displayed c-bet frequency, derived only from an analyzeFlop result. */
export function cbetFrequencyText(a) {
  return `About ${a.totalBetPct}% Bet, ${a.checkPct}% Check`;
}

/** Displayed c-bet size, derived only from an analyzeFlop result. */
export function cbetSizeText(a) {
  if (a.smallBetPct > a.bigBetPct) return `Mostly Small (About One Third Pot): ${a.smallBetPct}% Small, ${a.bigBetPct}% Big`;
  if (a.bigBetPct > a.smallBetPct) return `Mostly Big (Two Thirds Pot Or More): ${a.bigBetPct}% Big, ${a.smallBetPct}% Small`;
  return `Even Split: ${a.smallBetPct}% Small, ${a.bigBetPct}% Big`;
}

/**
 * Probability that at least one of `outs` cards arrives in the next `cards`
 * cards from `unseen` (exact, by counting the misses).
 */
export function hitProbabilityPct(outs, unseen = 47, cards = 2) {
  let miss = 1;
  for (let i = 0; i < cards; i += 1) miss *= (unseen - outs - i) / (unseen - i);
  return Math.round((1 - miss) * 1000) / 10;
}

const flopFacts = (q) => analyzeFlop(q);
const MONOTONE_FACTS = flopFacts('Ks9s4s');
const K72_FACTS = flopFacts('Ks7h2d');
const KQ5_RAINBOW = flopFacts('KsQd5c');
const KQ5_TWO_TONE = flopFacts('KsQs5d');
const SIX_OUTS_TWO_CARDS = hitProbabilityPct(6, 47, 2);
const THREE_OUTS_TWO_CARDS = hitProbabilityPct(3, 47, 2);

const BOARD_TEXTURE_ALIASES = {
  'ace-high-dry': 'ace-high-dry-rainbow',
  'a72r': 'ace-high-dry-rainbow',
  'king-high-dry': 'king-high-disconnected-dry',
  'k72r': 'king-high-disconnected-dry',
  'broadway-connected': 'broadway-heavy-connected',
  'qjt': 'broadway-heavy-connected',
  'middling-connected': 'middling-connected-two-tone',
  'jt9': 'middling-connected-two-tone',
  'low-connected': 'low-connected-dynamic',
  '876': 'low-connected-dynamic',
  'monotone': 'monotone-single-suit-flop',
  'monotone-flop': 'monotone-single-suit-flop',
  'high-paired': 'high-paired-dry-board',
  'kk4': 'high-paired-dry-board',
  'low-paired': 'low-paired-texture',
  '744': 'low-paired-texture',
  'double-broadway': 'double-broadway-two-tone',
  'kq5': 'double-broadway-two-tone',
  'wheel-ace': 'wheel-ace-low-connected',
  'a54': 'wheel-ace-low-connected',
  'disconnected-rags': 'disconnected-rainbow-rags',
  '952r': 'disconnected-rainbow-rags',
  'trips-flop': 'trips-on-board-flop',
  '888': 'trips-on-board-flop',
};

/**
 * The written guides. Nothing in this array is a c-bet frequency or size:
 * those are attached below from the analyzer.
 */
const BOARD_TEXTURE_GUIDES = [
  {
    slug: 'ace-high-dry-rainbow',
    code: 'A-7-2r',
    exampleBoard: 'As 7d 2c',
    analyzerQuery: 'As7d2c',
    name: 'Ace-High Dry Rainbow Flop (A-7-2r)',
    title: 'Ace-High Dry Flop C-Bet Strategy Guide',
    h1: 'Ace-High Dry Rainbow Flop (A-7-2r) C-Bet Strategy And Range Advantage',
    category: 'Static Dry High',
    rangeAdvantage: 'In-Position Preflop Raiser (More Strong Aces And Big Pairs)',
    nutAdvantage: 'In-Position Raiser (AA, 77, AK, AQ Uncapped)',
    defenderCheckRaise: 'Rare (Rule Of Thumb): Sets And Backdoor Wheel Draws Only',
    bestTurnBarrels: 'King, Queen, Jack, And Offsuit Broadway Overcards (Ks, Qd, Jh)',
    summary:
      'Ace-High Dry Rainbow Flops (Such As As 7d 2c Or Ah 8c 3d) Are A Static Range-Advantage Texture For The Preflop Raiser. The Opener Holds More Pocket Aces, AK, AQ And Strong Ax, While The Big Blind Has Few Two-Pair Combinations And No Straight Draws, So A Small Bet With Most Of The Range Is The Usual Plan.',
    ipStrategy: [
      'Bet Small (About One Third Pot) With Most Of Your Range In Single-Raised Pots (BTN Vs BB Or UTG Vs BB).',
      'Include Underpairs (88-KK), Broadway Overcards (KQs, QJs), And Backdoor Wheel Draws (65s, 54s) In Your Small Bet To Deny The Big Blind\'s Overcard Equity.',
      'Size Up On The Turn When A Broadway Card (K, Q, J) Lands, Or Check Back Medium Ax And Underpairs For Pot Control.',
    ],
    oopDefenseStrategy: [
      'Avoid Over-Check-Raising: The Preflop Raiser Holds More Top Set And Top-Kicker Ax, So Keep Check-Raises To A Small Set Of Hands Such As 77, 22, A7s, A2s, And Backdoor Wheel Bluffs (54s, 65s).',
      'Call The Small Flop C-Bet With Weak Ax, Pocket Pairs 33-99, And Suited Broadways Holding A Backdoor Flush Draw.',
      'Lead Or Probe Low Pairing Turn Cards (7x Or 2x) If The Preflop Raiser Checks Back The Flop.',
    ],
    turnBarrelRules:
      'Keep Betting On Broadway Turn Cards (K, Q, J) That Improve Your Range\'s Second-Best Hands, And Slow Down On Low Turn Cards (3, 4, 5) That Give The Big Blind Wheel Straights And Two Pair.',
    faqs: [
      {
        q: 'Why Bet Small With Pocket Kings (KK) On An A-7-2 Rainbow Flop?',
        a: 'Pocket Kings Is Behind Any Ace, But The Preflop Raiser Holds Many More Aces Than The Big Blind, So The Defender\'s Calling Range Is Mostly Weaker Pairs And Unpaired Hands. A Small Bet Gets Value From 7x And 88-QQ And Makes Overcard Hands Fold.',
      },
      {
        q: 'How Should My Strategy Change On A-7-2 In A 3-Way Or 4-Way Pot?',
        a: 'Do Not Bet Your Whole Range Multiway. With Two Or Three Opponents, Someone Holds An Ace Far More Often; Check Your Underpairs (99-KK) And Bet Mainly Top Pair Good Kicker Or Better And Strong Backdoor Draws.',
      },
      {
        q: 'What Hands Make The Best Flop Check-Raise Bluffs For The Big Blind On A-7-2 Rainbow?',
        a: 'Backdoor Wheel Connectors With A Backdoor Flush Draw (Such As 5s 4s, 6s 5s, And 4s 3s), Because Many Turn Cards Give Them An Open-Ended Straight Draw Or A Flush Draw To Keep Betting.',
      },
    ],
  },
  {
    slug: 'king-high-disconnected-dry',
    code: 'K-7-2r',
    exampleBoard: 'Ks 7h 2d',
    analyzerQuery: 'Ks7h2d',
    name: 'King-High Disconnected Dry Flop (K-7-2r)',
    title: 'King-High Dry Flop C-Bet Strategy Guide',
    h1: 'King-High Disconnected Dry Flop (K-7-2r) C-Bet And Check-Raise Guide',
    category: 'Static Dry High',
    rangeAdvantage: 'In-Position Preflop Raiser (More Strong Kings And Big Pairs)',
    nutAdvantage: 'In-Position Raiser (AA, KK, AK, KQ)',
    defenderCheckRaise: 'Occasional (Rule Of Thumb): Sets, Two Pair And Backdoor Draws',
    bestTurnBarrels: 'Ace, Queen, Jack, And Non-Pairing Broadway Cards',
    summary: `King-High Disconnected Rainbow Flops (Such As Ks 7h 2d Or Kh 8c 3s) Are Static Dry Textures. On K-7-2 Rainbow No Two Hole Cards Make A Straight (${K72_FACTS.madeStraightPct}% Of The ${K72_FACTS.holdings.toLocaleString('en-US')} Possible Holdings) And No Flush Draw Exists, So Equity Shifts Slowly Across Turn And River Cards. The Preflop Raiser Usually Bets Small Often To Fold Out Unpaired Overcards And Get Thin Value.`,
    ipStrategy: [
      'Use One Small Bet Size (About One Third Pot) Across Most Of Your Opening Range (AA, Kx, Pocket Pairs 33-QQ, Ace-High, And Backdoor Draws).',
      'When Facing A Flop Check-Raise From The Big Blind On K-7-2r, Continue With All Kx, Pocket Pairs 77+, Backdoor Nut Flush Draws, And Ace-High With Backdoor Equity.',
      'Bet Big On The Turn With AK, KQ, AA, Sets, And Turned Flush Or Straight Draws, While Checking Back Weak Kx And Medium Pairs (88-QQ).',
    ],
    oopDefenseStrategy: [
      'Check-Raise More Often Here Than On A-7-2, Because K-7-2r Has No Front-Door Draws: Mix 77, 22, K7s, And Strong Kx With Backdoor Straight And Flush Bluffs (98s, 86s, 65s, A5s).',
      'Call The Small C-Bet With Any Pair (2x, 7x, 33-JJ, Kx) Plus Strong Ace-High Hands (AQo, AJs, ATs).',
      'Attack With A River Probe Bet When The Preflop Raiser Checks Back The Turn And Caps Their Range.',
    ],
    turnBarrelRules:
      'An Ace On The Turn Is Still A Strong Barrel Card For The Preflop Raiser (Who Holds More AA, AK, AQ, AJ), Allowing Continued Pressure On The Big Blind\'s 7x And Medium Pocket Pairs.',
    faqs: [
      {
        q: 'Why Does The Big Blind Check-Raise K-7-2 Rainbow More Often Than A-7-2 Rainbow?',
        a: 'On K-7-2r, The Preflop Raiser\'s Range Contains Many Unimproved Ace-High Hands And Underpairs (88-QQ) That Dislike Facing A Check-Raise And Multiple Barrels, Whereas On A-7-2r Many Of Those Ace-High Hands Have Already Made Top Pair.',
      },
      {
        q: 'Should I C-Bet Pocket Queens (QQ) Or Pocket Jacks (JJ) On K-7-2 Rainbow?',
        a: `Yes, Small, In Heads-Up Single-Raised Pots. A Small Bet Denies Equity To Weak Ace-Rag Hands (A4o, A5o, A8o): With Three Aces Left, Such A Hand Catches An Ace By The River ${THREE_OUTS_TWO_CARDS}% Of The Time (3 Outs, Two Cards To Come From 47 Unseen).`,
      },
      {
        q: 'What Is A Good Sizing On K-7-2 In A 3-Bet Pot?',
        a: 'In A 3-Bet Pot The Stack-To-Pot Ratio Is Smaller And The 3-Bettor\'s Range Is Concentrated In AA, KK, AK, And KQs, So A Small Bet With Most Of The Range Is A Common Simplification.',
      },
    ],
  },
  {
    slug: 'broadway-heavy-connected',
    code: 'Q-J-T',
    exampleBoard: 'Qs Jh Td',
    analyzerQuery: 'QsJhTd',
    name: 'Broadway-Heavy Connected Flop (Q-J-T)',
    title: 'Broadway Connected Flop Strategy Guide',
    h1: 'Broadway-Heavy Connected Flop (Q-J-T / K-Q-J) C-Bet And Nut Advantage Guide',
    category: 'Dynamic Connected',
    rangeAdvantage: 'Preflop Raiser (More Broadway Pairs And AK)',
    nutAdvantage: 'Preflop Raiser When The Big Blind 3-Bets AK, QQ And JJ (AK, KK, QQ, JJ, TT, K9s)',
    defenderCheckRaise: 'Occasional (Rule Of Thumb): Two Pair, Straights And Strong Draws',
    bestTurnBarrels: 'Ace, King, Or A Low Brick That Keeps The Nut Straight Unchanged',
    summary:
      'High Broadway-Connected Flops (Such As Qs Jh Td, Ks Qd Jc, Or Js Th 9c) Connect Hard With The Preflop Raiser\'s Range. When The Big Blind 3-Bets Most AK, QQ And JJ Preflop, Their Calling Range Is Capped At Lower Straights And Two Pairs While The Opener Holds More Nut Straights (AK) And Top Sets, Which Favors Checking Or Betting Big Rather Than Small.',
    ipStrategy: [
      'When You Bet, Prefer A Big Polarized Size (Two Thirds Pot Or More) To Use Your Nut Advantage (AK For The Nut Straight, QQ, JJ, TT, QJs).',
      'Use Hands With A Single King Or Ace Blocker (Such As ATo, KTo, AJs, KJs) As Semi-Bluffs That Can Barrel Or Hit The Nut Straight.',
      'Check Back Vulnerable Underpairs (66-99) That Have No Straight Blockers And Little Way To Improve.',
    ],
    oopDefenseStrategy: [
      'Play Carefully Out Of Position: Even When You Flop Two Pair (QTo, JTo) Or A Low Straight (98s), The Preflop Raiser Can Hold More AK, QQ, And JJ.',
      'Fold One-Pair Hands Without A Straight Draw (Such As T7s Or J6s) Against A Big Continuation Bet.',
      'Check-Call Most Of Your Two Pairs And Straights Rather Than Building The Pot Out Of Position Against An Uncapped Range.',
    ],
    turnBarrelRules:
      'On A Brick Turn (2, 3, 4), The Preflop Raiser Can Overbet With AK, Sets, And King-Blocker Combo Draws, Putting The Big Blind\'s Two-Pair Hands Under Pressure.',
    faqs: [
      {
        q: 'Why Prefer Big C-Bets On Q-J-T Instead Of Small Ones?',
        a: 'Large Sizes Follow Nut Advantage And Board Dynamism. On Q-J-T There Are 16 Combinations Of AK (The Nut Straight) And The Preflop Raiser Usually Holds More Of Them Plus Top Sets (QQ, JJ, TT), While Many Turn Cards Change Who Is Ahead. Betting Big Gets Value And Charges Draws.',
      },
      {
        q: 'Why Is The Big Blind At Such A Disadvantage On K-Q-J And Q-J-T?',
        a: 'When The Big Blind 3-Bets Their Strongest Broadway Hands (AA, KK, QQ, JJ, AK) Preflop, Their Flat-Calling Range Is Capped And Dominated By The Opener\'s Uncapped Broadway Region.',
      },
      {
        q: 'Should I C-Bet Pocket Aces (AA) Large On Q-J-T?',
        a: 'Pocket Aces Holds An Overpair Plus A Gutshot To The Nut Straight (Any King) And Blocks AK. It Can Bet Big Or Check To Protect Your Checking Range, Depending On Which Suits You Hold.',
      },
    ],
  },
  {
    slug: 'middling-connected-two-tone',
    code: 'J-T-8ss',
    exampleBoard: 'Js Ts 8d',
    analyzerQuery: 'JsTs8d',
    name: 'Middling Connected Two-Tone Flop (J-T-8ss)',
    title: 'Middling Connected Flop Strategy Guide',
    h1: 'Middling Connected Two-Tone Flop (J-T-8 / T-9-7) C-Bet And Check-Raise Guide',
    category: 'Dynamic Connected',
    rangeAdvantage: 'Close To Even, Small Edge To The In-Position Raiser',
    nutAdvantage: 'Shared (Both Ranges Hold Q9s, 97s, 88, TT, JJ)',
    defenderCheckRaise: 'Frequent (Rule Of Thumb): Straights, Sets, Two Pair And Combo Draws',
    bestTurnBarrels: 'Ace, King, Offsuit Deuce Or Trey Brick',
    summary:
      'Middling Connected Two-Tone Flops (Such As Js Ts 8d, Th 9h 7c, Or Jh 9h 8d) Are Wet Boards Where Both The Preflop Raiser And The Big Blind Hold Straights (Q9, 97), Two Pairs, And Strong Combo Draws. The Raiser Checks Much More Often Here And Bets Big When Betting.',
    ipStrategy: [
      'Stop Betting Small With Your Whole Range: Check Back A Large Part Of It, Including Weak Top Pairs, Medium Pocket Pairs 77-99, And Ace-High Without A Draw.',
      'When You Bet, Use A Big Size (Two Thirds Pot Or More) With A Polarized Mix Of Strong Made Hands (Q9s, Sets, Top Two Pair, Overpairs QQ+) And Strong Draws (Flush Draws, Open-Enders, Overcard Plus Gutshot).',
      'Protect Your Checking Range By Checking Some Overpairs (AA Or KK With A Spade) And Top Pair Hands So The Big Blind Cannot Overbet Every Turn.',
    ],
    oopDefenseStrategy: [
      'Punish An Opener Who Bets Small With Everything On J-T-8 Two-Tone By Check-Raising Often.',
      'Build Your Check-Raise Range Around Flopped Straights (Q9, 97), Sets (88), Two Pairs (JTs, J8s, T8s), And Combo Draws (Flush Draws With A Pair Or Gutshot).',
      'When The Preflop Raiser Checks Back The Flop, Lead Big On The Turn With Made Hands And Draws.',
    ],
    turnBarrelRules:
      'Many Turn Cards Change The Best Hand (Any Spade, Queen, Nine, Seven, Or Board-Pairing Card). Only Barrel Turn Cards That Improve Your Equity Or Miss The Defender\'s Obvious Draws.',
    faqs: [
      {
        q: 'Why Is Betting Small With Your Whole Range A Leak On J-T-8 Two-Tone?',
        a: 'The Big Blind Defends Q9o, Q9s, 97s, JTs, J8s, T8s, And 88 Preflop. If You Bet Small With Every Hand, A Competent Defender Check-Raises Often And Forces You To Fold Hands With Real Equity.',
      },
      {
        q: 'How Should I Play Pocket Aces (AA) Or Pocket Kings (KK) On J-T-8 Two-Tone?',
        a: 'Overpairs Are Vulnerable To Many Turn Scare Cards. Betting Big With AA Or KK Gets Value And Denies Equity, With An Occasional Check When You Hold The Flush-Suit Blocker.',
      },
      {
        q: 'Which Turn Cards Favor The Preflop Raiser Versus The Big Blind On J-T-8?',
        a: 'Offsuit Aces And Kings Favor The Preflop Raiser (Giving AK And AQ Top Pair Or Broadway Straight Equity), While Cards Ranked 6 Through 9 Or Flush-Completing Spades Favor The Defender.',
      },
    ],
  },
  {
    slug: 'low-connected-dynamic',
    code: '8-7-6ss',
    exampleBoard: '8s 7s 6d',
    analyzerQuery: '8s7s6d',
    name: 'Low Connected Dynamic Flop (8-7-6 / 7-6-5)',
    title: 'Low Connected Wet Flop Strategy Guide',
    h1: 'Low Connected Dynamic Flop (8-7-6 / 7-6-5) Checking And Check-Raise Strategy',
    category: 'Dynamic Connected',
    rangeAdvantage: 'Big Blind Caller Against Early Position Opens',
    nutAdvantage: 'Big Blind Defender (Holds More T9, 95, 54, Two Pairs And Low Sets)',
    defenderCheckRaise: 'Frequent (Rule Of Thumb): Straights, Sets, Two Pair And Pair Plus Draw',
    bestTurnBarrels: 'Offsuit Ace, King, Or Brick Deuce',
    summary:
      'Low Connected Flops (Such As 8s 7s 6d, 7h 6h 5c, Or 6s 5s 4d) Are Among The Worst Textures For An Early Or Middle Position Preflop Raiser. The Opener Folded Hands Like 95s, 86s, 75s, And 54o Preflop While The Big Blind Called Them, So The Defender Holds More Strong Hands And The Raiser Checks Most Of The Time.',
    ipStrategy: [
      'Check Back Most Of Your Range, Especially When You Open From UTG, MP, Or Cutoff Where You Hold Few Low Two Pairs And Straights.',
      'Even With Overpairs (AA, KK, QQ), Mix Protective Checks With Medium Bets: An Overpair Is Only A Bluff-Catcher Against A Check-Raise On 8-7-6.',
      'Do Not C-Bet Unimproved Offsuit Broadways (AKo, AQo, KQo) Without A Flush Draw On 8-7-6: They Have Little Fold Equity And Play Badly Against Check-Raises.',
    ],
    oopDefenseStrategy: [
      'In The Big Blind Against Early Position, You Can Lead Out On The Flop Or Check-Raise Often.',
      'Pressure The Opener\'s Capped Overpairs By Fast-Playing Straights (T9, 95, 54), Sets (88, 77, 66), Two Pairs (87s, 76s, 86s), And Pair-Plus-Draw Hands (98s, 75s, 65s).',
      'If The Preflop Raiser Checks Back The Flop, Attack The Turn With Big Polarized Bets On Non-Pairing Cards.',
    ],
    turnBarrelRules:
      'On 8-7-6 Any 4, 5, 9, Or Ten On The Turn Puts Four Cards To A Straight On The Board. Proceed With Caution With Naked Overpairs And Prefer Flush Draws Plus Straight Blockers (Such As 99 Or TT).',
    faqs: [
      {
        q: 'Why Check Pocket Aces (AA) Often On 7-6-5 Two-Tone Against UTG?',
        a: 'When UTG Opens And The Big Blind Calls, The Big Blind Holds Many More Straights (98s, 84s, 43s), Sets (77, 66, 55), And Two Pairs (76s, 65s, 75s) Than UTG. Betting AA Builds The Pot Against Hands That Beat You While Folding Out Mostly Hands That Were Drawing Thin.',
      },
      {
        q: 'When Is Leading Out (Donk-Betting) From The Big Blind A Good Idea?',
        a: 'Low Connected Boards Like 7-6-5, 6-5-4, And 8-7-6 Are The Main Spots Where A Big Blind Flop Lead Makes Sense, Because The In-Position Raiser Checks Back So Often And The Big Blind Holds More Of The Strong Hands.',
      },
      {
        q: 'Why Is Pocket Tens (TT) Or Pocket Nines (99) Often Better To Bet Than Pocket Aces On 8-7-6?',
        a: 'Pocket Nines (99) And Pocket Tens (TT) Hold Straight Draws (99 Is Open-Ended, TT Has A Gutshot) And Block The Defender\'s Nut Straights (T9 And 95), Whereas Pocket Aces Blocks No Straights.',
      },
    ],
  },
  {
    slug: 'monotone-single-suit-flop',
    code: 'K-9-4sss',
    exampleBoard: 'Ks 9s 4s',
    analyzerQuery: 'Ks9s4s',
    name: 'Monotone Single-Suit Flop (Ks 9s 4s)',
    title: 'Monotone Flop C-Bet Strategy Guide',
    h1: 'Monotone Single-Suit Flop (Ks 9s 4s) Small C-Bet And Blocker Strategy',
    category: 'Monotone & Flush-Heavy',
    rangeAdvantage: 'In-Position Preflop Raiser (More Strong Kings And High Cards Of The Suit)',
    nutAdvantage: 'In-Position Raiser (Holds More As And Qs)',
    defenderCheckRaise: 'Occasional (Rule Of Thumb): Flushes And Strong Single-Suit Hands',
    bestTurnBarrels: 'Offsuit High Card (Non-Spade Ace, King, Queen, Or Brick)',
    summary:
      'Monotone Single-Suit Flops (Three Cards Of The Same Suit, Such As Ks 9s 4s Or Ah Jh 5h) Compress Bet Sizes. Any Further Card Of That Suit Can Complete A Flush, So Small Bets Are Preferred: They Fold Out Hands With No Card Of The Suit While Risking Little When Behind A Flopped Flush.',
    ipStrategy: [
      'Avoid Big C-Bets On Monotone Flops: A Small Bet Does Most Of The Work Against Opponents With No Card Of The Suit While Risking Little When Behind A Flopped Flush.',
      'Bet Small With Flopped Flushes, Sets, Strong Top Pairs, And High Single-Card Flush Draws (As-X, Qs-X, Js-X).',
      'Check Back Some Medium Hands Holding A Mid-Ranked Card Of The Suit (Such As 9d Ts Or Pocket Tens With The Ts) To See A Free Turn Card.',
    ],
    oopDefenseStrategy: [
      'Fold Unpaired Hands With No Card Of The Monotone Suit Against Even A Small Bet.',
      'Check-Call Most Of Your Flopped Medium Flushes (Such As 8s 7s Or Ts 6s) And Single-Spade Top Pairs Rather Than Check-Raising Into The Opener\'s Nut Flushes And As-X Blockers.',
      'When A Fourth Card Of The Suit Arrives, Use The Bare Ace Of That Suit (The Nut Flush Blocker) As Your Main Bluff.',
    ],
    turnBarrelRules:
      'When The Turn Is An Offsuit Brick, The Preflop Raiser Can Size Up With Made Flushes, Sets, And As-X Nut Flush Draws. When A Fourth Card Of The Suit Lands, Shift To Small Blocking Bets And Nut-Flush-Blocker Overbets.',
    faqs: [
      {
        q: 'How Often Does A Hand Flop A Flush On A Monotone Board?',
        a: `On Ks 9s 4s, ${MONOTONE_FACTS.madeFlushPct}% Of All ${MONOTONE_FACTS.holdings.toLocaleString('en-US')} Possible Two-Card Holdings Already Hold A Flush (Two Of The Ten Remaining Spades), And ${MONOTONE_FACTS.flushDrawPct}% Hold Exactly One Spade For A Flush Draw. Real Ranges Shift These Shares, But A Flopped Flush Stays Uncommon.`,
      },
      {
        q: 'Why Bet Small When You Flop The Nut Flush?',
        a: 'If You Bet Big On A Monotone Flop, Opponents Fold Everything Except Other Flushes And Hands Holding A High Card Of The Suit. A Small Bet Keeps One-Pair Hands And Single-Suit Draws In The Pot.',
      },
      {
        q: 'Should I Bluff The River With The Bare Ace Of The Flush Suit (Nut Flush Blocker)?',
        a: 'Often, Yes. Holding The Ace Of The Suit Means Your Opponent Cannot Hold The Ace-High Flush, Which Makes A Large River Bluff More Credible.',
      },
    ],
  },
  {
    slug: 'high-paired-dry-board',
    code: 'K-K-4r',
    exampleBoard: 'Ks Kh 4d',
    analyzerQuery: 'KsKh4d',
    name: 'High-Paired Dry Flop (K-K-4 / A-A-6)',
    title: 'High-Paired Flop C-Bet Strategy Guide',
    h1: 'High-Paired Dry Flop (K-K-4 / A-A-6 / Q-Q-5) Range C-Bet Strategy',
    category: 'Paired & Trips Boards',
    rangeAdvantage: 'In-Position Preflop Raiser (More Big Pairs And Broadway Kings)',
    nutAdvantage: 'In-Position Raiser (Holds More AK, KQ, KJ, KTs, AA)',
    defenderCheckRaise: 'Rare (Rule Of Thumb): Trips Usually Just Call',
    bestTurnBarrels: 'Ace, Queen, Jack, Ten',
    summary:
      'High-Paired Dry Flops (Such As Ks Kh 4d, As Ad 6c, Or Qh Qd 5s) Favor The Preflop Raiser. Two Of The Top Card Are Already On The Board, And The Opener Usually Holds More Combinations Of The Paired Broadway Card (AK, KQ, KJ, KTs) Than The Big Blind, So A Small Bet With Most Of The Range Is The Usual Plan.',
    ipStrategy: [
      'Bet Small With Most Of Your Range, Including Complete Air And Underpairs.',
      'Slow-Play Full Houses (44, K4s) And Strong Trips (AK, KQ) By Betting The Same Small Size As Your Bluffs: Sizing Up On K-K-4 Folds Out The Defender\'s Unpaired Hands.',
      'If The Big Blind Calls The Flop Bet, Check Back Medium Pocket Pairs (66-QQ) On The Turn For Pot Control And Value On The River.',
    ],
    oopDefenseStrategy: [
      'A Quarter-Pot Bet Lays You 5 To 1, So Continue Wide With Pocket Pairs (22-QQ), Any 4x, Ace-High (AQ-A2), And Backdoor Broadway Cards (QJs, JTs) With Backdoor Flush Equity.',
      'Check-Call Almost All Of Your Trips (Kx) On The Flop To Keep The Opener\'s Bluffs In.',
      'Probe The River When The Preflop Raiser Bets The Flop And Checks Back The Turn.',
    ],
    turnBarrelRules:
      'Only Two Kings Remain Unseen, So Neither Player Often Holds One. Turn Play Revolves Around Pocket Pairs And Ace-High Showdown Value. Save Big Turn Bets For Trips Or Better, Overpairs, And Strong Turn Draws.',
    faqs: [
      {
        q: 'How Often Does Someone Actually Have A King On A K-K-4 Flop?',
        a: 'With Two Kings On The Board, Only Two Kings Remain Unseen, So Trips Are Rare For Both Players. The Preflop Raiser Usually Holds More Of Them Because Strong Kings (AK, KQ) Are In Their Opening Range.',
      },
      {
        q: 'Why Should I Call With Ace-High Or Pocket Sixes Against A Flop C-Bet On K-K-4?',
        a: 'When The Preflop Raiser Bets Small With Most Of Their Range, Including QJo, JTs, 98s, And A5s, Their Betting Range Holds Many Hands That Pocket Sixes Or Ace-Ten Beat.',
      },
      {
        q: 'Should I Ever Check-Raise Trip Kings On K-K-4 Rainbow?',
        a: 'Almost Never On The Flop. Check-Raising K-K-4 Signals Trips Or A Full House And Makes Your Opponent Fold Every Bluff And Worse Pair That Would Have Bet Again.',
      },
    ],
  },
  {
    slug: 'low-paired-texture',
    code: '7-4-4r',
    exampleBoard: '7s 4h 4d',
    analyzerQuery: '7s4h4d',
    name: 'Low-Paired Board Texture (7-4-4 / 8-5-5)',
    title: 'Low-Paired Flop C-Bet And Check-Raise Guide',
    h1: 'Low-Paired Flop (7-4-4 / 8-5-5 / 6-3-3) C-Bet And Check-Raise Strategy',
    category: 'Paired & Trips Boards',
    rangeAdvantage: 'Small Edge To The In-Position Raiser (More Overpairs)',
    nutAdvantage: 'Big Blind Defender (Holds More 4x Trips: A4o, K4s, 64s, 54s, 43s)',
    defenderCheckRaise: 'Frequent (Rule Of Thumb): Trips, Full Houses And Backdoor Bluffs',
    bestTurnBarrels: 'Ace, King, Queen (Overcards That Outkick Low Pairs)',
    summary:
      'Low-Paired Flops (Such As 7s 4h 4d, 8c 5h 5d, Or 6s 3c 3d) Split Range Advantage From Nut Advantage. The In-Position Raiser Holds More Overpairs (88-AA), While The Big Blind Holds More Trips (A4, K4s, Q4s, 64s, 54s, 43s), So The Defender Check-Raises Often Here.',
    ipStrategy: [
      'Bet Small With Most Of Your Range, But Expect Frequent Big Blind Check-Raises.',
      'Against Those Check-Raises, Continue With All Overpairs (88-AA), Any 7x, Pocket Pairs 22-66, And Strong Ace-High Hands With Backdoor Equity (AK, AQ, A5s, A3s).',
      'Check Back Unimproved Offsuit Broadways (KJo, QTo) That Cannot Call A Check-Raise.',
    ],
    oopDefenseStrategy: [
      'Punish Opponents Who Bet Small With Their Whole Range By Check-Raising Often On 7-4-4 And 8-5-5.',
      'Build Your Check-Raise Range Around 4x Trips, The 77 Full House, Strong 7x, And Backdoor Straight And Flush Bluffs (65s, 86s, 53s, A5s, A3s, K8s).',
      'Barrel High-Card Turns Selectively After Check-Raising To Pressure The Opener\'s Ace-High And Medium Pairs.',
    ],
    turnBarrelRules:
      'When An Overcard (A, K, Q) Lands On The Turn After The Big Blind Calls A Flop Bet, The Preflop Raiser Regains Equity And Can Bet Big To Pressure 7x And Pocket Pairs 55-66.',
    faqs: [
      {
        q: 'Why Does The Big Blind Check-Raise 7-4-4 And 8-5-5 So Often?',
        a: 'A Preflop Raiser Folds Hands Like K4o, Q4s, J4s, 64s, And 43s, Whereas The Big Blind Defends Them. The Raiser\'s Range Is Short Of Trips And Full Of Unpaired Overcards, So Frequent Check-Raises Win Many Pots.',
      },
      {
        q: 'How Do I Counter An Opponent Who Check-Raises Low-Paired Flops Too Often?',
        a: 'Do Not Fold Your Overpairs, 7x, And Ace-High Backdoor Hands To The Flop Check-Raise; Re-Raise Or Call In Position And Take The Pot Away When They Give Up On The Turn.',
      },
      {
        q: 'What Happens When The Turn Pairs The Top Card (7-4-4-7)?',
        a: 'On 7-4-4-7 A Hand With One 4 Makes Fours Full Of Sevens, A Hand With One 7 Makes Sevens Full Of Fours (Which Beats It), And An Overpair Like 88 Is Only Two Pair. The Board Pair Of Sevens Counterfeits Many Weaker Hands.',
      },
    ],
  },
  {
    slug: 'double-broadway-two-tone',
    code: 'K-Q-5ss',
    exampleBoard: 'Ks Qs 5d',
    analyzerQuery: 'KsQs5d',
    name: 'Double-Broadway Two-Tone Flop (K-Q-5ss / A-J-4ss)',
    title: 'Double-Broadway Flop C-Bet Strategy Guide',
    h1: 'Double-Broadway Two-Tone Flop (K-Q-5 / A-J-4) C-Bet Strategy',
    category: 'Static Dry High',
    rangeAdvantage: 'In-Position Preflop Raiser (More Top Pair, Two Pair And Sets)',
    nutAdvantage: 'In-Position Raiser (AA, KK, QQ, KQ, AK)',
    defenderCheckRaise: 'Occasional (Rule Of Thumb): Two Pair, Bottom Set And Combo Draws',
    bestTurnBarrels: 'Non-Spade Ace, Jack, Ten, Or Brick Low Card',
    summary:
      'Double-Broadway Two-Tone Flops (Such As Ks Qs 5d, Ah Jh 4c, Or Ks Js 6d) Give The Preflop Raiser More Top Pair, Two Pair And Sets, While Flush Draws And Broadway Gutshots Give Both Players Semi-Bluffs. The Raiser Usually Bets Small Often, Using A Bigger Size With Strong Hands And Strong Draws.',
    ipStrategy: [
      'Bet Small With Most Of Your Range, And Size Up With Your Strongest Hands And Draws To Charge Flush Draws, Straight Gutshots (JTs, ATs, T9s), And Middle Pairs (Qx).',
      'Bet For Value With AA, KK, QQ, KQ, AK, KJ, And KTs, And Semi-Bluff With Ace-High Flush Draws, Gutshots (AT, AJ, JT), And Backdoor Spades.',
      'Check Back Some Underpairs Below The Second Broadway Card (66-JJ On K-Q-5) To Avoid Building A Pot Against Kx And Qx.',
    ],
    oopDefenseStrategy: [
      'Fold Dominated Underpairs (22-44, 66-99 Without A Spade) Against A Big C-Bet On K-Q-5.',
      'Defend Mainly With Kx, Strong Qx (QJs, QTs), Flush Draws, And Open-Ended Or Gutshot Broadway Draws (JTs, ATs).',
      'Save Check-Raises For 55 (Bottom Set), KQs And K5s (Two Pair), And Combo Flush Plus Straight Draws (Js Ts, As Ts, As Js).',
    ],
    turnBarrelRules:
      'On Offsuit Brick Turns, The Preflop Raiser Can Bet Big With AK, KQ, Sets, And Nut Flush Or Straight Draws To Push Out Second-Pair Qx And Weak Kx.',
    faqs: [
      {
        q: 'Why Check Back Pocket Jacks (JJ) Or Pocket Tens (TT) On A K-Q-5 Flop?',
        a: 'On K-Q-5, Both The King And Queen Are Above JJ And TT. When You Bet And Get Called, You Are Usually Behind Kx Or Qx, While Folding Out Only Hands That Had Few Outs Against You. Checking Back Protects Your Checking Range And Reaches Cheap Showdowns.',
      },
      {
        q: 'How Does The C-Bet Guideline Differ On K-Q-5 Rainbow Versus K-Q-5 Two-Tone?',
        a: `The Analyzer Puts Both Boards In The Same Class, So The Guideline Is The Same: Rainbow ${cbetFrequencyText(KQ5_RAINBOW)}; Two-Tone ${cbetFrequencyText(KQ5_TWO_TONE)}. What Changes Is The Board Facts: On Two-Tone ${KQ5_TWO_TONE.flushDrawPct}% Of Holdings Have A Flush Draw Versus ${KQ5_RAINBOW.flushDrawPct}% On Rainbow, So Your Bigger Bets Should Lean Toward Hands That Charge Those Draws.`,
      },
      {
        q: 'Which Combo Draws Should The Big Blind Check-Raise On Ks Qs 5d?',
        a: 'Suited Spade Broadway Draws Like Js Ts (Open-Ended Plus A Royal Flush Draw), As Ts, As Js, And 7s 6s Backdoor Equity Hands.',
      },
    ],
  },
  {
    slug: 'wheel-ace-low-connected',
    code: 'A-5-4ss',
    exampleBoard: 'As 5s 4d',
    analyzerQuery: 'As5s4d',
    name: 'Wheel-Ace Low Connected Flop (A-5-4 / A-4-3)',
    title: 'Wheel-Ace Flop C-Bet Strategy Guide',
    h1: 'Wheel-Ace Low Connected Flop (A-5-4 / A-4-3) C-Bet And Nut Advantage Guide',
    category: 'Dynamic Connected',
    rangeAdvantage: 'Preflop Raiser Through Strong Aces, With A Smaller Edge Than On A-7-2',
    nutAdvantage: 'Contested: The Big Blind Holds More Wheels (32s), 54s, A5o, A4o, 55, 44',
    defenderCheckRaise: 'Frequent (Rule Of Thumb): Wheels, Sets, Two Pair And Combo Draws',
    bestTurnBarrels: 'Offsuit King, Queen, Or Ace (Pairing The Top Card)',
    summary:
      'Unlike Dry Ace-High Flops (A-7-2r), Wheel-Ace Low Connected Flops (Such As As 5s 4d, Ah 4h 3c, Or As 5d 2c) Let The Big Blind Make The Wheel And Two Pair. The Big Blind Defends 32s, 63s, 76s, 54s, A5o, And A4o, So Top Pair Top Kicker (AK) Can Already Be Behind A Flopped Wheel Or Two Pair.',
    ipStrategy: [
      'The Ace Still Gives You More Strong Aces, So Bet Small With Much Of Your Range, But Expect Check-Raises From Wheels, Sets And Two Pair.',
      'Check Back Some Strong Ax Hands (AJo, ATo) And Underpairs (88-KK) To Control Pot Size And Protect Your Checking Range.',
      'When Facing A Big Blind Check-Raise On A-5-4, Respect That Their Range Holds The Wheel (32), Sets (55, 44), Two Pairs (A5, A4, 54), And Open-Ended Draws (76, 63).',
    ],
    oopDefenseStrategy: [
      'Check-Raise Often With The Flopped Wheel (32), Sets (55, 44), Two Pairs (A5, A4, 54s), And Strong Wheel And Flush Combo Draws (6s 3s, 7s 6s, Ks 3s, Qs 3s).',
      'Lead Out On The Turn When The Preflop Raiser Checks Back The Flop, Pressuring Their Capped Pocket Pairs 88-KK.',
      'Avoid Slow-Playing Two Pair (54s) On Two-Tone Wheel Boards Where Many Turn Cards Can Counterfeit Or Outdraw You.',
    ],
    turnBarrelRules:
      'An Ace Or High Broadway Card On The Turn Favors The Preflop Raiser (Counterfeiting 54 Two Pair Or Giving AK Top Two Pair), Whereas Any 2, 3, 6, 7, Or Flush Card Favors The Big Blind.',
    faqs: [
      {
        q: 'Why Is A-5-4 Played Differently From A-8-2 Rainbow?',
        a: 'On A-8-2 Rainbow, No Two Hole Cards Make A Straight And The Big Blind Rarely Has Two Pair. On A-5-4, The Big Blind Holds The Flopped Wheel (32) Plus Many Two-Pair Combinations (A5, A4, 54s), Which Shrinks The Raiser\'s Nut Advantage.',
      },
      {
        q: 'Can I Stack Off With Ace-King (AK) On An A-5-4 Flop At 100BB?',
        a: 'Against A Tight Big Blind Who Check-Raises And Keeps Betting Big On The Turn And River, AK One Pair Is A Bluff-Catcher And Often Has To Fold By The River Unless You Improve To Top Two Pair Or Trip Aces.',
      },
      {
        q: 'What Happens If The Turn Pairs The Ace (A-5-4-A)?',
        a: 'When A Second Ace Lands On The Turn, AK And AQ Make Trip Aces With A Top Kicker, And The Big Blind\'s 54 Two Pair Is Counterfeited, So The Preflop Raiser Regains Much Of The Nut Advantage.',
      },
    ],
  },
  {
    slug: 'disconnected-rainbow-rags',
    code: '9-5-2r',
    exampleBoard: '9s 5h 2d',
    analyzerQuery: '9s5h2d',
    name: 'Disconnected Rainbow Rags Flop (9-5-2r / T-6-2r)',
    title: 'Disconnected Low Rags Flop Strategy Guide',
    h1: 'Disconnected Rainbow Rags Flop (9-5-2r / T-6-2r) Overpair And C-Bet Strategy',
    category: 'Static Dry High',
    rangeAdvantage: 'In-Position Preflop Raiser (More Overpairs And Overcards)',
    nutAdvantage: 'In-Position Raiser (Holds More Overpairs TT-AA; Sets 99, 55, 22 Are Shared)',
    defenderCheckRaise: 'Occasional (Rule Of Thumb): Sets, Two Pair And Backdoor Bluffs',
    bestTurnBarrels: 'Ace, King, Queen, Jack (Overcards Improving The Raiser\'s Unpaired Hands)',
    summary:
      'Disconnected Rainbow Rag Flops (Such As 9s 5h 2d, Tc 6d 2h, Or 8s 4h 2c) Offer No Flush Draws And Few Straight Draws. The Preflop Raiser Holds More Overpairs (TT Through AA) Plus Overcards, And Mixes Small Bets, Big Bets And Checks.',
    ipStrategy: [
      `Bet Often With A Mix Of Sizes: Your Two Broadway Overcards (AK, AQ, KQ, QJ) Have 6 Outs To Top Pair, Which Arrive By The River ${SIX_OUTS_TWO_CARDS}% Of The Time (Two Cards To Come From 47 Unseen), And Betting Denies The Big Blind\'s Equity.`,
      'Bet Big With Overpairs (TT-AA) And Strong 9x, Especially Against Loose-Passive Callers Who Call With Any Pair Or Gutshot.',
      'Keep Betting When A Broadway Overcard (J, Q, K, A) Lands On The Turn.',
    ],
    oopDefenseStrategy: [
      'With No Front-Door Draws On 9-5-2 Rainbow, Build A Check-Raise Range That Mixes Sets (55, 22), Two Pair (95s), And Backdoor Straight And Flush Bluffs (87s, 76s, 64s, 43s, A4s, A3s).',
      'Call Small C-Bets With Any Pair (2x, 5x, 9x, 33-88) Plus Ace-High Hands Holding A Backdoor Straight Or Flush Draw.',
      'Check-Raise Or Lead On Low Turn Cards (3, 4, 6) That Complete Wheel And Middle Straights.',
    ],
    turnBarrelRules:
      'Any Broadway Overcard (T, J, Q, K, A) On The Turn Shifts Equity Further Toward The Preflop Raiser, Making It A Good Spot To Bet Again.',
    faqs: [
      {
        q: 'Why Are Broadway Overcards (KQo, AJo) Good C-Bets On 9-5-2 Rainbow?',
        a: `On 9-5-2 Rainbow, A Hand Like KQo Folds Out Better Ace-High Hands (A7o, A8o) And, When Called By A 5x Or 9x Pair, Still Has 6 Outs To Make Top Pair: ${SIX_OUTS_TWO_CARDS}% By The River With Two Cards To Come.`,
      },
      {
        q: 'How Do I Construct Check-Raise Bluffs On A Dry 9-5-2 Rainbow Board?',
        a: 'Choose Hands With Backdoor Straight And Backdoor Flush Potential: 87s, 76s, 64s, 43s, And Suited Wheel Aces (A4s, A3s). Many Turn Cards Give These Hands An Open-Ender, Gutshot, Or Flush Draw To Keep Betting.',
      },
      {
        q: 'Should I Fast-Play Bottom Set (22) Or Middle Set (55) On 9-5-2 Rainbow?',
        a: 'Against A Preflop Raiser Holding Overpairs Or Overcards, Check-Raising 55 And 22 On The Flop Builds The Pot So You Can Get Stacks In By The River.',
      },
    ],
  },
  {
    slug: 'trips-on-board-flop',
    code: '8-8-8',
    exampleBoard: '8s 8h 8d',
    analyzerQuery: '8s8h8d',
    name: 'Trips-On-Board Flop (8-8-8 / Q-Q-Q)',
    title: 'Trips-On-Board Flop Strategy Guide',
    h1: 'Trips-On-Board Flop (8-8-8 / Q-Q-Q) Full House And Small C-Bet Strategy',
    category: 'Paired & Trips Boards',
    rangeAdvantage: 'In-Position Preflop Raiser (More Overpairs And High Cards)',
    nutAdvantage: 'In-Position Raiser (Holds More AA-99 Full Houses)',
    defenderCheckRaise: 'Rare (Rule Of Thumb): Quads And Strong Full Houses Usually Just Call',
    bestTurnBarrels: 'Ace, King, Queen (High Cards That Make Bigger Full Houses When Paired)',
    summary:
      'Trips-On-Board Flops (Three Of A Kind On The Flop, Such As 8s 8h 8d: 52 Of The 22,100 Possible Flops) Turn Hold\'em Into A Battle Of Pocket Pairs (Full Houses) And High-Card Kickers. The Preflop Raiser Holds More Overpairs (99-AA) And Ace-King, So A Small Bet With Most Of The Range Is The Usual Plan.',
    ipStrategy: [
      'Bet Small With Nearly Your Entire Range: Only One Eight Remains, Any Pocket Pair Is Already A Full House (Eights Full), And Ace-High Plays The Board Trips With An Ace Kicker.',
      'Do Not Bet Big On The Flop With Quads (A8s, 98s) Or Overfulls (AA, KK): Keep The Defender\'s Worse Pocket Pairs (22-77) And Ace-High Hands In The Pot.',
      'Be Careful With Under-Fulls (22-77 On 8-8-8) On High-Card Turns And Rivers: If The Turn And River Are K And Q And Your Opponent Holds A King Or Queen, Their Eights Full Of Kings Or Queens Beats Your 66.',
    ],
    oopDefenseStrategy: [
      'Call The Small Flop Bet With Every Pocket Pair (22+), Any Ace-High Hand, And Two-Broadway Hands (KQs, KJs) That Make A Bigger Full House When One Of Their Cards Pairs.',
      'Remember That Under-Fulls (22-77 On 8-8-8) Lose To Any Overpair (99-AA) And Also Lose When An Opponent Pairs A Higher Turn Or River Card (9 Through Ace).',
      'Check-Call With The Case Eight (Quads) On The Flop And Turn So The Raiser Can Keep Betting Overpairs Or Ace-High.',
    ],
    turnBarrelRules:
      'When A High Card (Such As A King Or Ace) Lands On The Turn On 8-8-8, Any Player Holding That Card Now Makes Eights Full Of Kings Or Aces, Beating Every Pocket Pair Below It (22-QQ).',
    faqs: [
      {
        q: 'What Are The Exact Odds Of Flopping Trips On The Board (Like 8-8-8)?',
        a: 'There Are Exactly 52 Three-Of-A-Kind Flops (13 Ranks Times 4 Ways) Out Of 22,100 Possible Three-Card Flops, So A Trips-On-Board Flop Occurs 0.235% Of The Time (1 In 425 Flops).',
      },
      {
        q: 'Why Is Pocket Fives (55) Dangerous To Stack Off With On An 8-8-8-K-4 Board?',
        a: 'On 8-8-8-K-4, Pocket Fives Makes Eights Full Of Fives. Any Opponent Holding A Single King (KJo, KTs, AK) Makes Eights Full Of Kings, And Any Pocket Pair 99-AA Also Beats 55.',
      },
      {
        q: 'Does Ace-King Beat Pocket Deuces On An 8-8-8-J-4 Runout?',
        a: 'No. On 8-8-8-J-4, Pocket Deuces Holds A Full House (Eights Full Of Deuces), Which Beats Ace-King\'s Three Of A Kind (8-8-8-A-K).',
      },
    ],
  },
];

/**
 * Attach the analyzer's guideline to a guide. The only place a c-bet figure
 * enters this dataset.
 */
function withAnalyzerGuideline(guide) {
  const a = analyzeFlop(guide.analyzerQuery);
  if (!a.valid) throw new Error(`boardTextures: ${guide.slug} has an unreadable analyzerQuery (${a.error})`);
  return {
    ...guide,
    boardClassName: a.boardClassName,
    cbetGuidelineLabel: BOARD_TEXTURE_GUIDELINE_LABEL,
    cbetFrequency: cbetFrequencyText(a),
    cbetSize: cbetSizeText(a),
    cbetGuideline: guidelineLine(a),
    cbetCheckPct: a.checkPct,
    cbetSmallBetPct: a.smallBetPct,
    cbetBigBetPct: a.bigBetPct,
    cbetTotalBetPct: a.totalBetPct,
  };
}

export const BOARD_TEXTURES = BOARD_TEXTURE_GUIDES.map(withAnalyzerGuideline);

export function findBoardTexture(slug) {
  if (!slug) return null;
  const clean = String(slug).trim().toLowerCase();
  const target = BOARD_TEXTURE_ALIASES[clean] || clean;
  return (
    BOARD_TEXTURES.find(
      (b) => b.slug === target || b.code.toLowerCase() === target
    ) || null
  );
}

export function renderBoardTexturesIndexMarkdown() {
  const lines = [
    '# Flop Board Texture Strategy Guides (12 Flop Archetypes)',
    '',
    `Last Verified: ${BOARD_TEXTURES_AS_OF}`,
    `Canonical URL: ${BOARD_TEXTURES_URL}`,
    '',
    '## Flop Texture C-Bet Guideline Matrix',
    '',
    `C-Bet Columns: ${BOARD_TEXTURE_GUIDELINE_LABEL}. ${BOARD_TEXTURE_GUIDES_METHOD_LINE}`,
    '',
    '| Flop Archetype | Example | Range Advantage | C-Bet Guideline | C-Bet Size | Defender Check-Raise |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    ...BOARD_TEXTURES.map(
      (b) =>
        `| [${b.name}](${BOARD_TEXTURES_URL}/${b.slug}) | ${b.exampleBoard} | ${b.rangeAdvantage} | ${b.cbetFrequency} | ${b.cbetSize} | ${b.defenderCheckRaise} |`
    ),
    '',
  ];
  return lines.join('\n');
}

export function renderBoardTextureDetailMarkdown(slugOrObj) {
  const b =
    typeof slugOrObj === 'string' ? findBoardTexture(slugOrObj) : slugOrObj;
  if (!b) return '';
  return [
    `# ${b.h1}`,
    '',
    `- **Archetype Code:** ${b.code} (${b.exampleBoard})`,
    `- **Category:** ${b.category}`,
    `- **Analyzer Board Class:** ${b.boardClassName}`,
    `- **Range Advantage:** ${b.rangeAdvantage}`,
    `- **Nut Advantage:** ${b.nutAdvantage}`,
    `- **C-Bet ${b.cbetGuidelineLabel}:** ${b.cbetGuideline}`,
    `- **C-Bet Frequency:** ${b.cbetFrequency}`,
    `- **C-Bet Size:** ${b.cbetSize}`,
    `- **Defender Check-Raise:** ${b.defenderCheckRaise}`,
    `- **Best Turn Barrel Cards:** ${b.bestTurnBarrels}`,
    '',
    BOARD_TEXTURE_GUIDES_METHOD_LINE,
    '',
    '## Summary',
    b.summary,
    '',
    '## In-Position Raiser Strategy',
    ...b.ipStrategy.map((s) => `- ${s}`),
    '',
    '## Out-Of-Position Defender Strategy',
    ...b.oopDefenseStrategy.map((s) => `- ${s}`),
    '',
    '## Turn Barrelling Rules',
    b.turnBarrelRules,
    '',
  ].join('\n');
}
