/**
 * ZERO-TO-HERO POKER ACADEMY - PHASE 5 LESSON CONTENT
 * ═══════════════════════════════════════════════════════════════════════════
 * Phase 5: Becoming A Winning Player (Days 24–30)
 * Courses 5.1 – 5.4 | Lessons lesson-5-1-1 through lesson-5-4-5 (20 lessons)
 *
 * Plain JS, no JSX. All ICM bubble thresholds, M-ratios, risk-of-ruin curves,
 * sample-size variance bands, and capstone pot-odds numbers are computed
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
  hitByRiver,
  hitOnRiver,
  icmCallThreshold,
  icmEquities,
  mRatio,
  num,
  pct,
  priceOfCall,
  requiredEquity,
  riskOfRuin,
  sampleOutcome,
} from '../../../lib/learn/pokerMath.js';

// ─── Pre-Computed Exact Figures From pokerMath.js ───────────────────────────

// 4-handed SNG/MTT bubble example (top 3 paid: 50 / 30 / 20 of 100 prize units)
// Stacks: Hero (idx 0) = 3000, Big Stack (idx 1) = 4500, Mid (idx 2) = 2000, Short (idx 3) = 500
const BUBBLE_STACKS = [3000, 4500, 2000, 500];
const BUBBLE_PAYOUTS = [50, 30, 20];
const BUBBLE_EQ = icmEquities(BUBBLE_STACKS, BUBBLE_PAYOUTS);
const BUBBLE_CALL = icmCallThreshold(BUBBLE_STACKS, BUBBLE_PAYOUTS, 0, 1);
const BUBBLE_ICM_REQ = pct(BUBBLE_CALL.icm); // about 66.6% vs 50% chipEV!
const BUBBLE_HERO_NOW = num(BUBBLE_EQ[0], 1);
const BUBBLE_HERO_WIN = num(BUBBLE_CALL.win, 1);
const BUBBLE_SHORT_NOW = num(BUBBLE_EQ[3], 1);

// Equal-stack 4-handed bubble (all 2500 chips, top 3 paid 50/30/20)
const EQUAL_BUBBLE_CALL = icmCallThreshold([2500, 2500, 2500, 2500], [50, 30, 20], 0, 1);
const EQUAL_BUBBLE_ICM_REQ = pct(EQUAL_BUBBLE_CALL.icm);

// M-Ratio examples (9-handed, SB=500, BB=1000, BB Ante=1000 -> orbit = 2500)
const M_15BB = num(mRatio(15000, 500, 1000, 1000), 1); // 6
const M_10BB = num(mRatio(10000, 500, 1000, 1000), 1); // 4

// Short-stack shove call price: BTN shoves 12BB into 0.5BB SB + 1BB BB + 1BB Ante = 14.5BB in middle; BB calls 11BB more
const SHOVE_12BB_POT_CALL_PRICE = pct(priceOfCall(11, 14.5)); // 11 / 25.5 = 43.1%

// Variance & Bankroll educational math (5 BB/100 winner, 80 BB/100 standard deviation)
const SAMPLE_10K = sampleOutcome(5, 80, 10000);
const SAMPLE_100K = sampleOutcome(5, 80, 100000);
const BEHIND_10K_PCT = pct(SAMPLE_10K.chanceBehind); // about 26.6%
const BEHIND_100K_PCT = pct(SAMPLE_100K.chanceBehind); // about 2.4%
const ROR_20BI = pct(riskOfRuin(5, 80, 2000)); // 20 buy-ins (2000 BB)
const ROR_30BI = pct(riskOfRuin(5, 80, 3000)); // 30 buy-ins (3000 BB)

// Capstone hand exact numbers
const CAP_HALF_POT_REQ = pct(requiredEquity(1, 2)); // 25%
const CAP_THIRD_POT_REQ = pct(requiredEquity(1, 3)); // 20%
const CAP_TWO_THIRDS_REQ = pct(requiredEquity(2, 3)); // 28.6%
const CAP_FULL_POT_REQ = pct(requiredEquity(1, 1)); // 33.3%
const CAP_THIRD_BLUFF_BE = pct(bluffBreakEven(1, 3)); // 25%
const CAP_FLUSH_TURN_TO_RIVER = pct(hitOnRiver(9)); // 19.6%
const CAP_FLUSH_FLOP_TO_RIVER = pct(hitByRiver(9)); // 35%

export const PHASE_5_LESSONS = Object.freeze({
  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 5.1: EXPLOITING LOW-STAKES POOLS & PLAYER PROFILING
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-5-1-1': {
    id: 'lesson-5-1-1',
    phaseNumber: 5,
    headline: 'Notice Playing Patterns',
    summary:
      'Watch how often a player enters pots and whether they usually call or raise. Treat early observations as clues that can change.',
    workedExample:
      'Over several hands, someone joins many pots but rarely raises. Record those two observations separately. Neither tells you their exact cards this hand.',
    durationMin: 5,
    sections: [
      {
        heading: 'The 2x2 Quadrant That Decodes Any Table',
        paragraphs: [
          'Game Theory Optimal (GTO) poker teaches you an unexploitable baseline. Exploitative poker takes that baseline and bends it aggressively to punish the massive leaks of real human opponents.',
          'You do not need expensive HUD software to profile players live or in Club Arena. Watch just two traits - Preflop Frequency (Tight vs. Loose) and Postflop Aggression (Passive vs. Aggressive) - to drop every opponent into one of four quadrants:',
        ],
        bullets: [
          'Loose-Passive (The Calling Station): Plays way too many hands (45%+ VPIP), limps often, calls flop/turn/river bets with weak pairs and draws, rarely raises without the nuts.',
          'Tight-Passive (The Nit / Rock): Folds 85%+ of hands preflop, waits exclusively for monsters, folds easily to C-bets and steals, and ONLY raises when holding Two Pair or better.',
          'Loose-Aggressive (The Maniac / LAG): Plays 40%+ of hands aggressively, 3-bets light, fires relentless barrels, and loves putting opponents in uncomfortable spots with bluffs and thin value.',
          'Tight-Aggressive (The TAG / Winning Regular): Plays a disciplined about 22%-26% range aggressively in position, uses balanced sizing, and folds cleanly when beat. (This is YOUR core identity!)',
        ],
      },
      {
        heading: 'Spotting Archetypes In Just Two Orbits',
        paragraphs: [
          'Use the hands you fold preflop to tag everyone at your table. Look for instant telltale clues:',
        ],
        bullets: [
          'Open-limps 3 hands in a row and calls down with 3rd pair? → Tag: Calling Station.',
          'Folds 15 hands straight, sighs, then min-raises UTG? → Tag: Nit.',
          '3-bets three different seats in one orbit and overbets missed draws? → Tag: Maniac.',
          'Raises a consistent 2.5BB-3BB from late seats, folds trash cleanly, and never open-limps? → Tag: Solid TAG.',
        ],
      },
    ],
    keyTakeaways: [
      'Sort every opponent on a 2x2 grid: Tight vs. Loose × Passive vs. Aggressive.',
      'The four archetypes are Calling Station (Loose-Passive), Nit (Tight-Passive), Maniac (Loose-Aggressive), and TAG (Tight-Aggressive).',
      'Tagging players during your folded hands lets you customize every value bet, bluff, and fold to maximize profit.',
    ],
    mythBuster: {
      myth: 'You should play the exact same GTO strategy against every opponent regardless of how they play.',
      truth: 'Playing rigid GTO leaves mountains of chips on the table against extreme leaks! Adjusting to value-bet Stations relentlessly and steal endlessly from Nits prints far higher win-rates.',
    },
    beginnerTrap:
      'Labeling an opponent after ONE single hand (e.g., assuming a TAG is a maniac just because they happened to pick up AA and KK back-to-back). Wait for 2-3 repeating patterns.',
    proTip:
      'Color-tag opponents immediately in Smarter.Poker Club Arena (Green = Calling Station, Blue = Nit, Red = Maniac, Yellow = TAG) so your exploits become automatic.',
    lingoSlugs: ['exploitative-play', 'vpip', 'gto', 'villain'],
    quickCheck: {
      prompt: 'An opponent open-limps half their hands, calls flop and turn bets with bottom pair, and almost never raises unless they make two pair or a flush. Which archetype are they?',
      options: [
        'Tight-Passive (Nit)',
        'Tight-Aggressive (TAG)',
        'Loose-Passive (Calling Station)',
        'Loose-Aggressive (Maniac)',
      ],
      answerIndex: 2,
      feedback: 'Playing too many hands (Loose) while preferring to limp and call instead of bet and raise (Passive) is the textbook definition of a Calling Station.',
    },
  },

  'lesson-5-1-2': {
    id: 'lesson-5-1-2',
    phaseNumber: 5,
    headline: 'Play Against Frequent Callers',
    summary:
      'When an opponent often calls with weak hands, look for value bets with stronger hands. Bluffs need enough folds to pay for themselves.',
    workedExample:
      'An opponent often calls with bottom pair. With top pair on a safe board, consider a value bet they can call. Reconsider if their action suddenly changes.',
    durationMin: 5,
    sections: [
      {
        heading: 'The 3-Step Calling Station Print Machine',
        paragraphs: [
          'A Calling Station hates one button above all others: the Fold button. Trying to run clever 3-street bluffs against someone who refuses to fold bottom pair is like trying to push a brick wall over with your forehead.',
          'Flip your entire strategy to exploit their exact leak:',
        ],
        bullets: [
          '1. Cut Pure Bluffs To Nearly ZERO: Stop firing missed flop/turn/river bluffs! Even C-betting pure air on dry boards loses value against stations who float with King-high. Just check back your misses and wait for a pair.',
          '2. Expand Value Betting Dramatically & Size UP: Bet 75%-100% pot with Top Pair Good Kicker, Overpairs, Two Pair, and Sets - Stations call big bets almost as often as small bets! Even value-bet Top Pair Weak Kicker and strong Second Pair thinly across two or three streets.',
          '3. Snap-Fold One Pair To Their Rare Raises: Remember Lesson 4.3.5 (Baluga Theorem). Because Stations are passive, when a Calling Station suddenly wakes up and raises your turn or river bet, they almost ALWAYS have Two Pair, a Set, a Straight, or a Flush!',
        ],
        cards: ['Ah', 'Td', 'Ts', '7c', '3d'],
      },
      {
        heading: 'Isolating Stations Preflop In Position',
        paragraphs: [
          'When a Calling Station open-limps in front of you, do NOT limp behind with decent high-card hands like AJo, KQo, or QJs. Fire a strong Isolation Raise (standard open + 1BB per limper) to drive out the rest of the table and play a heads-up pot IN POSITION against the Station’s weak limping range!',
          'You will dominate their kickers (your A-J vs. their J-6 or A-4) and collect three clean streets of fat value.',
        ],
        bullets: [
          'Never slow-play against a Calling Station - fast-play every strong hand from flop to river.',
          'Do not get frustrated when a Station sucks out on the river with a bad gutshot call; their bad calls are mathematically what pay you over 1,000 hands!',
        ],
      },
    ],
    keyTakeaways: [
      'Against Calling Stations: ZERO pure bluffs, BIGGER and THINNER value bets, and instant folds to their rare turn/river raises.',
      'Isolate limping Calling Stations in position with strong high-card hands (AT+, KJ+, QJ+, 88+) to dominate their weak kickers.',
      'Welcome their bad calls calmly - every time they call without odds, they transfer long-term EV straight into your stack.',
    ],
    mythBuster: {
      myth: 'You cannot beat Calling Stations because they never fold to good bluffs and always hit lucky rivers.',
      truth: 'Calling Stations are mathematically the EASIEST players in poker to beat! Stop bluffing them, start betting bigger with every good top pair, and watch your win-rate soar.',
    },
    beginnerTrap:
      'Tilting after a Station calls down with bottom pair and stubbornly firing even bigger bluffs "to prove a point."',
    proTip:
      'Against a heavy Calling Station, widen your river value threshold from Top Pair Good Kicker all the way down to Top Pair Weak Kicker or good Second Pair on safe runouts.',
    lingoSlugs: ['exploitative-play', 'value-bet', 'thin-value-bet', 'isolation-raise'],
    quickCheck: {
      prompt: 'You are heads-up against a proven Calling Station who hates folding any pair. You hold A♦ J♣ on a J♠ 8♣ 3♦ 5♥ 2♣ board. What is the highest-EV river strategy?',
      options: [
        'Bet tiny (10% pot) so they do not fold',
        'Check-raise as a bluff',
        'Bet large (about 75%-90% pot) for fat value - Stations call big with worse Jacks, Eights, and pocket pairs',
        'Check back because AJ is only one pair',
      ],
      answerIndex: 2,
      feedback: 'Top Pair Top Kicker against a Calling Station on a safe J-8-3-5-2 runout is a goldmine. Sizing up to 75%-90% pot extracts maximum chips from every sticky worse Jack, 8x, and 99/TT.',
    },
  },

  'lesson-5-1-3': {
    id: 'lesson-5-1-3',
    phaseNumber: 5,
    headline: 'Play Against Selective Opponents',
    summary:
      'Someone who enters few pots may fold often, but a raise deserves attention. Check the current action before relying on a label.',
    workedExample:
      'An opponent has entered few pots and now re-raises. Compare your hand with their plausible strong hands before paying the new price.',
    durationMin: 5,
    sections: [
      {
        heading: 'The 3-Step Nit Exploit Blueprint',
        paragraphs: [
          'Nits look scary to beginners because whenever a Nit finally shows their cards at showdown, they flip over Pocket Kings or a Full House! Yet Nits bleed chips quietly on every single orbit they fold.',
          'Beat Nits with surgical precision:',
        ],
        bullets: [
          '1. Steal Their Blinds Relentlessly: Whenever a Nit sits in the Big Blind or Small Blind, widen your Cutoff/Button/SB open-raises dramatically (up to 55%-65%+ from BTN!). They fold so frequently that even a small 2.2BB-2.5BB open prints immediate uncontested profit.',
          '2. Fire Small Flop C-Bets & Scare-Card Turn Barrels: Nits play "fit-or-fold" postflop - if they miss the flop, they fold instantly to a cheap 33% C-bet! And if an Ace, King, or flush card peels on the turn, a clean second barrel folds out their scared medium pairs.',
          '3. Respect Every 3-Bet & Postflop Raise Instantly: When a Nit 3-bets preflop, their range is overwhelmingly QQ+, AK (and sometimes literally just AA-KK!). Fold dominated hands like AQo, AJs, and even JJ preflop when appropriate, and snap-fold one pair to their postflop raises - NEVER pay off a Nit’s monster!',
        ],
        mathBox: {
          formula: 'Button Steal Profit vs Nit Folding 75% of Blinds',
          inputs: `2.5BB Button open into 1.5BB blinds (breaks even at ${pct(bluffBreakEven(2.5, 1.5))} folds)`,
          result: 'When Nit folds 75%+ of the time, opening ANY two cards prints automatic preflop profit!',
        },
      },
      {
        heading: 'Do Not Hero-Call Nits - Starve Their Monsters',
        paragraphs: [
          'A Nit’s entire business model depends on ONE thing: waiting two hours for Pocket Aces or a flopped set, then hoping an impatient opponent pays them off for 100BB.',
          'Deny them that payout! Steal their blinds 15 times in a row, win small C-bet pots against them, and the moment they finally check-raise the turn, politely fold your hand and smile. You just destroyed their entire win-rate.',
        ],
        bullets: [
          'Never 4-bet bluff a Nit - their 3-bet range is almost pure AA/KK/QQ.',
          'Set-mine Nits profitably when stacks are deep (15:1+): because Nits NEVER fold Pocket Aces or Kings postflop, flopping a sneaky set against a Nit wins their whole stack!',
        ],
      },
    ],
    keyTakeaways: [
      'Attack Nits relentlessly with wide blind steals and small dry-board C-bets - they over-fold massively.',
      'Starve their monsters: fold immediately to a Nit’s rare 3-bets (outside premiums/deep set-mining) and postflop raises.',
      'Deep-stack set-mining (15:1+) against a Nit’s predictable overpair range is huge implied-odds gold.',
    ],
    mythBuster: {
      myth: 'Nits are tough players to beat because they only play good hands.',
      truth: 'Because Nits are painfully predictable, they are easy to exploit: steal dozens of small pots uncontested and fold calmly the once-an-hour moment they actually have a monster.',
    },
    beginnerTrap:
      'Getting stubborn with A-Q or J-J against a 10% VPIP Nit who 3-bets from early position - paying off AA and KK out of ego.',
    proTip:
      'Watch who sits directly to your LEFT: having a tight Nit in the Big Blind while you sit on the Button is one of the most profitable seat arrangements in poker.',
    lingoSlugs: ['exploitative-play', 'fold-equity', '3-bet', 'implied-odds'],
    quickCheck: {
      prompt: 'An ultra-tight Nit (who has folded 22 of the last 25 hands) suddenly 3-bets your Cutoff open from the Small Blind. You hold A♠ J♦ (100BB deep). What is the best exploit?',
      options: [
        '4-Bet bluff all-in to scare them off Pocket Kings',
        'Call planning to bluff any Ace-high flop',
        'Call out of curiosity to see if you hit a Jack',
        'Fold cleanly - a Nit’s 3-bet range is overwhelmingly QQ+ and AK, which crush AJo',
      ],
      answerIndex: 3,
      feedback: 'A tight Nit’s 3-bet range crushes AJo. Folding immediately denies them any value from their rare premium hand while you keep stealing their blinds every other orbit.',
    },
  },

  'lesson-5-1-4': {
    id: 'lesson-5-1-4',
    phaseNumber: 5,
    headline: 'Play Against Frequent Raisers',
    summary:
      'A player who raises often can still have strong cards. Choose hands that can handle pressure and compare the price with the hands you can beat.',
    workedExample:
      'A frequent raiser bets again. You can give their range more bluffs while still allowing for made hands. Compare the price before deciding to call.',
    durationMin: 6,
    sections: [
      {
        heading: 'The 3-Step Anti-Maniac Blueprint',
        paragraphs: [
          'Beginners make two opposite errors against Maniacs: either they get intimidated and fold every decent pair, OR they get angry and try to out-bluff the Maniac with weak cards. Both approaches feed the Maniac.',
          'Instead, let the Maniac do the betting FOR you:',
        ],
        bullets: [
          '1. Tighten Your Preflop Range & Favor High-Card Value: Drop speculative garbage and enter pots with strong top-pair hands (A-J+, K-Q, 99+) that dominate the Maniac’s wide junk range (like K-6o, Q-8o, 9-5s).',
          '2. Trap & Check-Call Strong Hands (Let Them Blast Off!): Normally we fast-play monsters; against a proven Maniac who bets 80% of the time when checked to, checking strong Top Pair, Overpairs, and Sets lets them fire three streets of pure air straight into your stack!',
          '3. Widen Your Bluff-Catching Threshold: Against a Maniac whose river range overflows with missed draws and random air, Top Pair Weak Kicker and even strong Second Pair become clear +EV call-downs!',
        ],
        cards: ['Kd', 'Jh', 'Kc', '8s', '4d'],
      },
      {
        heading: 'Keeping Your Cool Through High-Variance Swings',
        paragraphs: [
          'Playing against a Maniac naturally increases short-term variance - pots grow bigger and sometimes their wild 8-4o spikes two pair on the river. Accept that calmly as the cost of printing massive long-term EV.',
          'Never get into a preflop 4-bet/5-bet bluffing war with weak cards against a Maniac - simply wait for top-20% hands, let them pile chips in behind, and stack them cleanly.',
        ],
        bullets: [
          'Seat Preference: You want the Maniac on your RIGHT (acting BEFORE you) so you see their crazy raise first and act last on every postflop street!',
          'Against a Maniac, cut back your own bluffs - they hate folding AND love re-raising bluffs!',
        ],
      },
    ],
    keyTakeaways: [
      'Beat Maniacs by tightening preflop for high-card domination, trapping/check-calling strong hands, and calling down lighter on the river.',
      'Never try to out-bluff a Maniac - let them build the pot with air while you hold real pairs and monsters.',
      'Sit to the Maniac’s LEFT whenever possible so you hold position over their aggression.',
    ],
    mythBuster: {
      myth: 'You have to fight fire with fire and re-bluff a Maniac so they respect you.',
      truth: 'Trying to out-bluff a loose maniac with weak cards drags you straight into their comfort zone. Patient value trapping and lighter bluff-catching completely dismantles their style.',
    },
    beginnerTrap:
      'Folding strong Top Pair (like K-J on K-8-4-2-7) on the river against a Maniac who has bluffed four straight pots in a row.',
    proTip:
      'When a Maniac sits at your table, mentally shift your strategy dial: "More Check-Calling, Fewer Bluffs, Bigger Value Traps."',
    lingoSlugs: ['exploitative-play', 'trap', 'variance', 'in-position'],
    quickCheck: {
      prompt: 'A wild Maniac (65% VPIP, fires big barrels on almost every street) opens from Hijack and you call on the Button with A♣ Q♦. Flop comes Q♠ 8♦ 3♣ and the Maniac bets 75% pot. What is the sharpest play?',
      options: [
        'Call smoothly to keep all their bluffs and worse Queens in the pot - planning to call down most safe turn and river barrels',
        'Fold immediately because a 75% pot bet always means a set',
        'Raise big on the flop so they fold all their bluffs immediately',
        'Shove all-in to stop them from bluffing',
      ],
      answerIndex: 0,
      feedback: 'Raising folds out the Maniac’s huge pile of air bluffs. Calling smoothly in position with Top Pair Top Kicker lets them keep firing chips into the middle with worse hands and air.',
    },
  },

  'lesson-5-1-5': {
    id: 'lesson-5-1-5',
    phaseNumber: 5,
    headline: 'Choose a Comfortable Table',
    summary:
      'Check the game, pace, blinds and stack sizes before sitting down. Pick a setting where you can follow the action and stay within your budget.',
    workedExample:
      'Two practice tables have the same blinds. One is moving too quickly for you to follow. At the slower table, you have time to read each action.',
    durationMin: 5,
    sections: [
      {
        heading: 'Table Selection: The Most Underrated Skill In Poker',
        paragraphs: [
          'Poker is not player versus house - it is player versus the SPECIFIC five or eight people sitting at your felt. Your hourly win-rate depends just as much on who you choose to play against as on your postflop skill.',
          'Before sitting down (or when deciding whether to request a table change in a live room or pick a table in play-credit Club Arena), look for three green flags:',
        ],
        bullets: [
          'Green Flag 1 - High Average Pot Size & Loose Action: Lots of multiway limped flops and big stacks in play signal recreational Calling Stations and loose action.',
          'Green Flag 2 - Fewer Tight Regulars: A table full of silent hoodie-wearing TAGs with short buy-ins and tiny pots is a rake trap - switch tables with zero ego!',
          'Green Flag 3 - Deep Effective Stacks: Deeper stacks amplify your postflop skill edge over weaker opponents.',
        ],
      },
      {
        heading: 'Seat Selection: Positioning Around Aggressive & Passive Players',
        paragraphs: [
          'Once you find a great table, WHERE you sit relative to key players matters enormously because action always moves clockwise:',
        ],
        bullets: [
          'Put Loose / Aggressive Players (Maniacs & Stations) On Your RIGHT: That way they act BEFORE you on every single street! You see their limps and wild raises first, isolate them in position, and act last postflop.',
          'Put Tight Nits On Your LEFT: That way when you open-raise, the tight player behind you folds most of the time and rarely 3-bets your steals!',
          'Worst Seat In Poker: Sitting directly to the RIGHT of a skilled aggressive 3-bettor or Maniac who attacks every single open you make in position. Request a seat change politely whenever that seat opens!',
        ],
        tableHighlight: {
          seats: ['CO', 'BTN', 'SB'],
          label: 'Golden Seat Geometry (Clockwise)',
          note: 'Loose/Aggressive action player on your RIGHT → YOU → Tight Nit on your LEFT.',
        },
      },
    ],
    keyTakeaways: [
      'Table selection is a core winning skill: seek active, loose tables with recreational players and leave tight, low-pot reg-fests.',
      'Golden Seat Rule: Keep Loose-Passive Stations and Wild Maniacs on your RIGHT (acting before you) and Tight Nits on your LEFT (folding to your raises).',
      'Never stay at a miserable table out of pride - requesting a table or seat change is standard pro discipline.',
    ],
    mythBuster: {
      myth: 'Real winners prove their skill by beating the toughest table in the room.',
      truth: 'Ego loses chips; discipline wins chips. Top professionals ruthlessly avoid reg-heavy rake traps and spend their time in high-edge games.',
    },
    beginnerTrap:
      'Staying pinned directly to the right of an aggressive 3-bettor for three hours because you feel awkward asking the brush/dealer for a seat change.',
    proTip:
      'Check Smarter.Poker Poker Near Me and live waitlist lobbies before choosing a room, and ask for a seat button the moment you spot a better seat geometry.',
    lingoSlugs: ['in-position', 'exploitative-play', 'rake', 'waitlist'],
    quickCheck: {
      prompt: 'A wild Maniac and a tight Nit are both at your table, and you get to choose your seat. What is the single most profitable clockwise seating arrangement?',
      options: [
        'Sit directly across from both so you never play pots with either',
        'Maniac on your RIGHT (acts before you) and Tight Nit on your LEFT (acts after you)',
        'Tight Nit on your RIGHT and Maniac on your LEFT',
        'Seat position relative to player types has zero mathematical effect',
      ],
      answerIndex: 1,
      feedback: 'Having the Maniac on your right gives you permanent postflop position over their wild bets, while having the Tight Nit on your left means fewer 3-bets against your opens and endless blind steals.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 5.2: CASH GAMES VS. TOURNAMENT (MTT) STRATEGY
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-5-2-1': {
    id: 'lesson-5-2-1',
    phaseNumber: 5,
    headline: 'Cash Games and Tournaments',
    summary:
      'Cash-game blinds usually stay fixed. Tournament blinds rise on a schedule, so the same pile of chips can buy fewer rounds later.',
    workedExample:
      'A tournament level changes from 50/100 to 100/200. Your untouched 2,000-chip stack drops from 20 big blinds to 10 big blinds.',
    durationMin: 5,
    sections: [
      {
        heading: 'The 5 Structural Differences Between Cash & MTTs',
        paragraphs: [
          'In a cash game, every chip has a fixed value and you can reload back to 100BB anytime. In a tournament (MTT), blinds climb relentlessly, antes bloat every pot, you CANNOT walk away mid-event, and busting out ends your run forever.',
          'Those five structural shifts reshape how you value every chip:',
        ],
        bullets: [
          '1. Stack Depth Dynamics: Cash stays deep (100BB+); MTTs constantly compress you from 100BB early down to 35BB, 20BB, and 10BB late.',
          '2. Antes & Dead Money: Most MTTs add a Big Blind Ante (1BB extra in EVERY pot from level 1 or mid-stages). That extra dead money makes blind-stealing and Big Blind defense MUCH wider than cash!',
          '3. Zero Rake Per Pot vs. Entry Fee: Cash games rake every flopped pot, punishing loose passive calls. MTTs charge one flat fee upfront, so small pots have zero rake drag - encouraging wider Big Blind defense.',
          '4. Survival & ICM Pressure: In cash, 100 chips always equals 100 chips. In MTTs near the money bubble or final table, losing your last chips hurts far more than doubling up helps!',
          '5. Open Sizing: Cash uses about 2.5BB-3BB opens; mid/late MTTs shrink opens to 2.0BB-2.2BB ("min-raising") to risk less when facing 3-bet shoves.',
        ],
      },
      {
        heading: 'Switching Your Mental Mode Before Clicking Seat',
        paragraphs: [
          'In Cash Games, maximize pure Chip EV (+cEV) on every single hand, top off back to 100BB whenever you dip, and leave whenever you get tired or the game dries up.',
          'In Tournaments, play tight-solid early when stacks are deep and blinds are tiny, shift aggressively into steal-and-resteal mode once antes kick in, and respect survival equity near the bubble and final table.',
        ],
        bullets: [
          'Cash Motto: "Deep stacks, 100BB reload, pure Chip EV, zero survival fear."',
          'MTT Motto: "Adapt every 15 minutes to your current BB stack gear, attack antes, respect ICM."',
        ],
      },
    ],
    keyTakeaways: [
      'Cash games have stable 100BB+ stacks, per-pot rake, and linear chip value (pure Chip EV).',
      'MTTs feature escalating blinds, Big Blind Antes (wider steals & BB defense), smaller 2BB opens, shrinking stacks, and nonlinear survival value (ICM).',
      'Never bring 4BB live cash open sizes or casual 100BB set-mining habits into a 20BB tournament stage.',
    ],
    mythBuster: {
      myth: 'Good poker is good poker - you should play the exact same ranges and bet sizes in cash games and tournaments.',
      truth: 'Opening 3.5BB with 22BB in an MTT or folding suited connectors in the BB facing a min-raise with a Big Blind Ante are massive strategic leaks specific to MTTs.',
    },
    beginnerTrap:
      'Playing super-loose on Level 1 of a tournament (when blinds are tiny and stealing wins almost nothing) and then freezing up in Level 10 when antes make stealing mandatory.',
    proTip:
      'Always glance at the tournament blind clock and your exact Big Blind count BEFORE every single orbit - your strategy gear changes automatically with stack depth.',
    lingoSlugs: ['blinds', 'effective-stack', 'icm', 'rake'],
    quickCheck: {
      prompt: 'Why does the Big Blind defend MUCH wider facing a 2BB Button open in an MTT with a Big Blind Ante than facing a 3BB open in a raked cash game?',
      options: [
        'Smaller open size + extra Big Blind Ante dead money + zero per-pot rake create drastically better pot odds to call',
        'Because flush draws hit twice as often in tournaments',
        'Because MTT Big Blinds are dealt three hole cards instead of two',
        'Because players are not allowed to C-bet in tournaments',
      ],
      answerIndex: 0,
      feedback: 'With a 2BB open, 0.5BB SB, 1BB BB, and 1BB ante, calling 1BB into a 4.5BB pot needs only about 18.2% equity with zero rake - making wide BB defense hugely profitable.',
    },
  },

  'lesson-5-2-2': {
    id: 'lesson-5-2-2',
    phaseNumber: 5,
    headline: 'Measure a Tournament Stack',
    summary:
      'Divide your chips by the current big blind. This tells you how much room you have to raise, call or wait as the blinds rise.',
    workedExample:
      'With 3,000 chips and a 100-chip big blind, you have 30 big blinds. If the next level doubles the big blind, you will have 15 without playing a hand.',
    durationMin: 6,
    sections: [
      {
        heading: 'The 4 MTT Stack Gears By Big Blind Depth',
        paragraphs: [
          'In tournaments, never look at raw chip counts like "45,000 chips." Divide your stack by the Big Blind every orbit and shift smoothly into the matching strategic gear:',
        ],
        bullets: [
          'Gear 1 - Deep Stack (60BB+): Plays closely to cash poker! Implied-odds hands (small pairs 22-66, suited connectors 87s/76s) thrive; postflop play across 3 streets dominates; standard 2.2BB-2.5BB opens.',
          'Gear 2 - Mid Stack (25BB-50BB): The classic MTT workhorse zone! Shrink opens to 2.0BB-2.2BB. High-card strength (A-J, K-Q, Q-J) gains huge value while small suited connectors lose implied odds. Look for 25BB-30BB 3-bet-shove ("re-steal") spots over loose openers!',
          `Gear 3 - Short Stack (10BB-20BB | M-Ratio about ${M_10BB}-${M_15BB}): Speculative suited connectors die - high cards and pocket pairs rule! At 15BB-20BB use small 2BB opens (ready to call or fold vs shoves) and look for 3-bet all-in re-steals. Below 14BB-15BB, transition into pure Push/Fold (open-shoving all-in).`,
          'Gear 4 - Danger / Push-Or-Fold Zone (<10BB): Zero room to raise-fold! You MUST shove all-in first in aggressively from late positions to capture blinds and antes before you blind down to 3BB with zero fold equity left.',
        ],
        mathBox: {
          formula: 'Harrington M-Ratio = Stack / (SB + BB + Total Orbit Antes)',
          inputs: '9-handed table (500/1000 + 1000 BB Ante = 2500/orbit): 15BB (15,000) vs 10BB (10,000)',
          result: `15BB stack = M of ${M_15BB} (Yellow/Orange Push-Fold edge) | 10BB stack = M of ${M_10BB} (Red Danger Zone - shove wide!)`,
        },
      },
      {
        heading: 'Why Suited Connectors Lose Value Below 30BB',
        paragraphs: [
          'Holding 7♠ 6♠ at 100BB deep is exciting because when you hit two pair or a straight, you can win 100BB. Holding 7♠ 6♠ at 18BB deep is a trap: you miss two-thirds of flops, and even when you hit, there are barely enough chips left to repay your preflop investment.',
          'Below 25BB, swap suited connectors for high-card powerhouses (A-9o, K-Jo, Q-To, K-9s) that make strong top pairs and carry huge all-in equity and Ace/King blockers!',
        ],
        bullets: [
          'Always check EFFECTIVE stacks (the shorter of your stack and the blinds/callers behind you) - a 50BB stack opening into two 12BB blinds is playing a 12BB gear spot!',
          'Never limp-fold or raise-fold half your stack at 11BB - once you put 3BB-4BB in off an 11BB stack, you have already crippled your fold equity.',
        ],
      },
    ],
    keyTakeaways: [
      'Shift gears seamlessly by Effective Stack: Deep (60BB+), Mid (25-50BB), Short (10-20BB), Danger (<10BB).',
      'High-card hands (A-x, K-x, pocket pairs) skyrocket in value below 30BB while speculative suited connectors plummet.',
      'Use compact 2.0BB-2.2BB opens in mid-stack MTT gears so you lose minimal chips when forced to fold to a re-shove.',
    ],
    mythBuster: {
      myth: 'When you drop to 12BB in a tournament, you should play super-tight and wait patiently for Pocket Aces or Kings to double up.',
      truth: 'Waiting for AA/KK at 12BB lets the blinds and antes chew you down to 4BB - where nobody folds to your shove anymore! Shoving aggressively at 10BB-14BB preserves precious fold equity.',
    },
    beginnerTrap:
      'Opening 3.5BB off a 14BB stack with K-Jo, getting 3-bet shoved on, and awkwardly folding away a quarter of your entire tournament life.',
    proTip:
      'Think of 12BB as your "last great weapon" - you still have enough chips to scare 25BB stacks into folding, turning every uncontested steal into a massive +20% boost to your stack!',
    lingoSlugs: ['effective-stack', 'fold-equity', 'blinds', 'icm'],
    quickCheck: {
      prompt: 'You have 18BB in the middle stage of an MTT (with a Big Blind Ante). Compared to a 100BB deep cash game, which hand type GAINS the most relative value at 18BB?',
      options: [
        'Weak disconnected offsuit cards like 94o',
        'Low suited connectors (e.g., 65s, 54s) hunting deep implied-odds straights',
        'High-card hands and medium pairs (e.g., AJo, KQo, 77) that make strong top pairs and hold strong all-in equity',
        'Small pocket pairs (22-33) strictly for deep 15:1 set-mining',
      ],
      answerIndex: 2,
      feedback: 'At 18BB effective stacks, implied odds evaporate so suited connectors and set-mining lose value, whereas high-card strength and blockers (AJ, KQ, 77) dominate short-stack all-ins and low-SPR pots.',
    },
  },

  'lesson-5-2-3': {
    id: 'lesson-5-2-3',
    phaseNumber: 5,
    headline: 'When a Stack Gets Short',
    summary:
      'With few big blinds left, a small raise may commit much of your stack. Compare an all-in, a smaller action and a fold in the actual situation.',
    workedExample:
      'With eight big blinds, a raise to three uses a large fraction of your stack. Decide in advance how you would respond if someone moved all-in.',
    durationMin: 6,
    sections: [
      {
        heading: 'Why Shoving <12BB Beats Raising 2.5BB Every Time',
        paragraphs: [
          'Imagine sitting on the Button with 11BB (plus a 1BB Big Blind Ante in the pot = 2.5BB dead money already sitting in the middle!). If you raise to 2.5BB with A♣ 7♦ and the Big Blind calls, you face awkward postflop decisions with tiny stacks - or worse, BB shoves and forces you to guess.',
          'When you OPEN-SHOVE all-in for 11BB instead, two huge mathematical advantages click into place:',
        ],
        bullets: [
          '1. Maximum Fold Equity: Both blinds must risk a massive chunk of their stacks to call you - folding 65%-75% of hands and handing you 2.5BB immediately (+23% instant stack growth with zero showdown risk!).',
          '2. 100% Equity Realization: Even when called by a better hand (say your K♠ 9♠ gets called by A♦ Q♣), being all-in guarantees you see ALL FIVE board cards - never getting bluffed off your about 35% live equity on the flop!',
          `Math Check: Facing a 12BB Button shove (14.5BB in the middle including SB 0.5BB, BB 1BB, and 1BB Ante), the Big Blind must call 11BB more into 14.5BB - needing ${SHOVE_12BB_POT_CALL_PRICE} equity just on raw Chip EV (and even MORE under ICM)!`,
        ],
        cards: ['Ac', '7d', 'Ks', '9s'],
        mathBox: {
          formula: 'BB Call Price vs 12BB Button Shove (with 1BB Big Blind Ante)',
          inputs: 'BB calls 11BB more into 14.5BB pot (12BB shove + 0.5BB SB + 1BB BB + 1BB Ante; final pot 25.5BB)',
          result: `BB needs ${SHOVE_12BB_POT_CALL_PRICE} raw equity to call - forcing folds from huge chunks of BB’s range!`,
        },
      },
      {
        heading: 'Seat-By-Seat Push/Fold Intuition (<12BB)',
        paragraphs: [
          'You do not need to memorize every single Nash chart cell on Day 27 - master these four seat anchors for a about 10BB stack with antes:',
        ],
        bullets: [
          'Early Position (UTG, 8 players behind): Tight (about 12%-16%) - 55+, A9s+, ATo+, KTs+, KQo, QJs.',
          'Hijack / Cutoff (3-4 players behind): Medium-Wide (about 24%-34%) - 22+, A2s+, A7o+, K8s+, KTo+, Q9s+, J9s+, T9s.',
          'Button (Only 2 blinds left): Very Wide (about 42%-52%) - 22+, A2+, K2s+, K7o+, Q5s+, Q9o+, J7s+, T8s+, 98s, 87s.',
          'Small Blind (Only 1 blind left!): Ultra-Wide (about 60%-75%!) - almost any Ace, King, Queen, pair, suited card, or connected offsuit hand!',
        ],
        tableHighlight: {
          seats: ['UTG', 'CO', 'BTN', 'SB'],
          label: '10BB Push/Fold Expansion With Antes',
          note: 'UTG about 14% → CO about 30% → BTN about 48% → SB about 65%+. Never limp-fold at 8BB-10BB!',
        },
      },
    ],
    keyTakeaways: [
      'Below about 12BB (up to about 14BB with antes), open-shoving maximizes fold equity and guarantees 100% equity realization.',
      'Winning the blinds + BB ante uncontested boosts a 10BB stack by +25% in a single hand!',
      'Push ranges start tight UTG (about 14%) and explode wide on the Button (about 48%) and Small Blind (about 65%+).',
    ],
    mythBuster: {
      myth: 'Shoving all-in preflop with K-8o or A-3o on the Button at 10BB is reckless bingo.',
      truth: 'Nash equilibrium push/fold math proves shoving K-8o and A-3o at 10BB on the Button is massively +EV - folding them and bleeding out to blinds is the real mistake.',
    },
    beginnerTrap:
      'Calling a 10BB shove with the same wide range you would SHOVE yourself! Remember: shoving gets FOLD EQUITY; calling gets ZERO fold equity, so calling ranges are much tighter than shoving ranges.',
    proTip:
      'Drill short-stack spots in the Smarter.Poker MTT Training Games (`mtt-001`, `mtt-002`) - mastering <15BB Push/Fold turns average tournament players into consistent final-tablers.',
    lingoSlugs: ['fold-equity', 'nash-equilibrium', 'equity', 'effective-stack'],
    quickCheck: {
      prompt: 'Action folds to you on the Button with 9.5BB in an MTT (with a 1BB Big Blind Ante). You hold A♦ 4♣. What is the mathematically strongest play?',
      options: [
        'Open-shove all-in for 9.5BB to maximize fold equity and win the 2.5BB dead pot or realize full equity when called',
        'Limp 1BB to see a cheap flop',
        'Fold and wait for Pocket Jacks or better',
        'Raise to 3BB and fold if the Big Blind shoves',
      ],
      answerIndex: 0,
      feedback: 'At 9.5BB on the Button with only two blinds left and a 1BB ante in the middle, A4o is a massive +EV all-in shove: you block Aces, fold out most hands for a +26% stack boost, and hold live equity when called.',
    },
  },

  'lesson-5-2-4': {
    id: 'lesson-5-2-4',
    phaseNumber: 5,
    headline: 'Understand the Money Bubble',
    summary:
      'Near the paid places, surviving can have value beyond your chip count. Stack sizes and the payout schedule can change the cost of a close call.',
    workedExample:
      'Six players remain and five places pay. Losing your whole stack has a different consequence from losing a small pot. Look at the other stacks first.',
    durationMin: 6,
    sections: [
      {
        heading: 'Diminishing Chip Value: The Heart Of ICM',
        paragraphs: [
          'ICM stands for Independent Chip Model - the mathematical formula that converts tournament chip stacks into actual share of the remaining prize pool.',
          'In a cash game, doubling from 3,000 chips to 6,000 chips literally doubles your money (+100%). In a 4-player tournament paying the top 3 places (50 / 30 / 20 of 100 prize units), doubling from 3,000 chips to 6,000 chips does NOT double your prize equity - because even with 100% of the chips, you can NEVER win more than 1st place (50 units)! Meanwhile, losing your 3,000 chips drops you straight to $0!',
        ],
        bullets: [
          `Exact Malmuth-Harville ICM Proof (Stacks: Hero 3000, Big Stack 4500, Mid 2000, Tiny Short Stack 500; Payouts 50/30/20):`,
          `• Right now, Hero’s 3,000 chips are worth ${BUBBLE_HERO_NOW} prize units - and even the tiny 500-chip short stack is still worth ${BUBBLE_SHORT_NOW} units just by staying alive!`,
          `• If Hero calls the Big Stack’s all-in and WINS (growing to 6,000 chips), Hero’s equity rises from ${BUBBLE_HERO_NOW} to ${BUBBLE_HERO_WIN} (a gain of +${num(BUBBLE_CALL.win - BUBBLE_CALL.now, 1)} units).`,
          `• If Hero calls and LOSES, Hero busts in 4th place for 0 units (a catastrophic loss of −${BUBBLE_HERO_NOW} units!).`,
          `• Therefore, instead of needing 50% equity like in a cash game, Hero needs a whopping ${BUBBLE_ICM_REQ} equity just to break even on calling the Big Stack’s shove!`,
        ],
        mathBox: {
          formula: 'ICM Call Threshold = (Equity Now − Equity If Bust) / (Equity If Win − Equity If Bust)',
          inputs: '4-handed bubble (payouts 50/30/20): Hero (3,000) vs Big Stack (4,500) with 500 short stack alive',
          result: `Cash Chip EV needs 50% | ICM Bubble Call needs ${BUBBLE_ICM_REQ} (+${num((BUBBLE_CALL.icm - 0.5) * 100, 1)}% Risk Premium!)`,
        },
      },
      {
        heading: 'How Each Stack Size Plays The Money Bubble',
        paragraphs: [
          `Understanding that +${num((BUBBLE_CALL.icm - 0.5) * 100, 1)}% "Bubble Factor / Risk Premium" tells every stack exactly how to print money on the bubble:`,
        ],
        bullets: [
          'Big Stack (The Table Captain): ABUSE the medium stacks! They cannot call your shoves without monsters like QQ+/AK because busting before the tiny short stack is financial suicide. Open and shove relentlessly!',
          'Medium Stack (Caught In The Middle): Tighten up dramatically against the Big Stack (avoid coin flips like AK vs JJ or calling off with AQo/TT!). Wait for the tiny short stack to bust and lock up the cash!',
          'Short Stack (<8BB): Do not blind out completely - look for one clean fold-equity shove spot when folded to you, while still respecting any ultra-micro 1BB stack about to bust on the very next hand.',
        ],
      },
    ],
    keyTakeaways: [
      'Under ICM, chips lost hurt MORE than equal chips won because 1st place is capped while busting pays zero.',
      `In our exact bubble example, calling a big stack’s shove requires ${BUBBLE_ICM_REQ} equity (even on equal stacks, ${EQUAL_BUBBLE_ICM_REQ}) instead of 50% Chip EV.`,
      'Big stacks apply relentless pressure on the bubble; medium stacks dodge big-stack collisions until short stacks bust.',
    ],
    mythBuster: {
      myth: 'If you have 55% equity against a Big Stack’s shove on the money bubble, you should snap-call because it is +EV.',
      truth: `55% is +Chip EV, yet MASSIVELY NEGATIVE Prize-Pool EV when ICM demands ${BUBBLE_ICM_REQ}! Folding 55% spots on the bubble against the Big Stack is what elite tournament pros do.`,
    },
    beginnerTrap:
      'Calling off a comfortable 25BB medium stack with A-Jo or 9-9 against the chip leader’s bubble shove while two 3BB short stacks are seconds away from busting.',
    proTip:
      'Always scan the lobby or table for the shortest stacks before making a big bubble call: the shorter the smallest stacks are, the HIGHER your risk premium against anyone who covers you!',
    lingoSlugs: ['icm', 'effective-stack', 'equity', 'fold-equity'],
    quickCheck: {
      prompt: 'Four players remain in a tournament paying the top 3 (50/30/20). You hold a comfortable 2nd-place stack (3,000 chips), a tiny 500-chip short stack is barely hanging on, and the Chip Leader (4,500) shoves all-in. Why must you fold hands that would be easy calls in a cash game?',
      options: [
        'Because ICM only applies during the first level of a tournament',
        'Because the Chip Leader is mathematically guaranteed to hold Pocket Aces',
        `Because ICM creates a huge risk premium (requiring ${BUBBLE_ICM_REQ} equity instead of 50%) - busting 4th loses massive guaranteed prize equity while doubling up adds far less`,
        'Because tournament rules forbid calling all-ins on the money bubble',
      ],
      answerIndex: 2,
      feedback: `Under Malmuth-Harville ICM, busting before the 500-chip stack destroys ${BUBBLE_HERO_NOW} prize units whereas doubling up only adds ${num(BUBBLE_CALL.win - BUBBLE_CALL.now, 1)} units - raising your required call equity to ${BUBBLE_ICM_REQ}!`,
    },
  },

  'lesson-5-2-5': {
    id: 'lesson-5-2-5',
    phaseNumber: 5,
    headline: 'Adjust at a Final Table',
    summary:
      'With fewer players, the blinds reach you more often. Check who has the shorter stacks and how the next finishing place changes the prize.',
    workedExample:
      'At a four-person table, you post blinds more often than at a nine-person table. Recheck both the blind pressure and the next payout before acting.',
    durationMin: 5,
    sections: [
      {
        heading: 'Navigating Final Table Pay Jumps',
        paragraphs: [
          'The money bubble is only the FIRST major ICM spike - the Final Table is a staircase of escalating ICM pay jumps! Moving from 9th to 6th might double your payout, and jumping from 4th to 1st often represents over half the entire tournament prize pool.',
          'Every time a super-short stack (3BB-6BB) sits at the Final Table, medium stacks (15BB-30BB) must avoid colliding with the Chip Leader until that short stack busts and everyone locks up the pay jump.',
        ],
        bullets: [
          'As Chip Leader At The Final Table: Press the gas! Target 2nd and 3rd place medium stacks relentlessly - they face the heaviest ICM handcuffs.',
          'As Medium Stack With Shorties Alive: Avoid marginal flips against bigger stacks; patiently collect the pay jumps, then widen back up once the short stacks bust.',
          'Once Down To Heads-Up (2 Players Left): ICM DISAPPEARS COMPLETELY! With only 1st and 2nd remaining, chip value becomes 100% linear again - switch straight back to pure Chip EV aggression!',
        ],
      },
      {
        heading: 'Short-Handed (3-Max To 6-Max) Range Expansion',
        paragraphs: [
          'A classic Final Table mistake is keeping 9-handed UTG tightness when only 4 or 5 players remain! Remember: in a 4-handed game, "UTG" IS THE CUTOFF! Every seat shifts clockwise toward the Button.',
          'Furthermore, the blinds race around the table twice as fast when 3-handed or 4-handed - playing passive lets blinds eat your stack rapidly.',
        ],
        bullets: [
          '5-Handed Seat Map: First to act = Hijack (about 22% open), then Cutoff (about 28%), Button (about 42%+), SB, BB.',
          '4-Handed Seat Map: First to act = Cutoff (about 28% open), then Button (about 45%), SB, BB.',
          '3-Handed Seat Map: First to act = Button (about 45%-55% open!), then SB, BB.',
          'Heads-Up (2-Handed): Button IS the Small Blind! Open 75%-85%+ of hands from the Button/SB and defend wide in the Big Blind.',
        ],
        tableHighlight: {
          seats: ['CO', 'BTN', 'SB', 'BB'],
          label: '4-Handed Final Table = Every Seat Is Late Position',
          note: 'Delete early-position UTG seats as players bust - first to act 4-handed opens Cutoff width!',
        },
      },
    ],
    keyTakeaways: [
      'Respect Final Table pay jumps when tiny short stacks are alive, then apply ruthless Chip-Leader pressure whenever you cover the table.',
      'Mental shortcut for short-handed tables: remove seats from the FRONT (UTG first), so first to act 4-handed plays a Cutoff range and 3-handed plays a Button range.',
      'Once you reach Heads-Up (2 players left), ICM vanishes completely - play pure Chip EV with very wide ranges.',
    ],
    mythBuster: {
      myth: 'At a 4-handed final table, the first player to act should still play a tight about 12% UTG range.',
      truth: 'First to act 4-handed only has THREE players behind them - mathematically identical to the Cutoff at a full table! Staying UTG-tight short-handed guarantees blinding out.',
    },
    beginnerTrap:
      'Freezing up 3-handed because of pay-jump nerves, folding 80% of Buttons, and letting aggressive opponents steal your stack away uncontested.',
    proTip:
      'Whenever a player busts at a Final Table, literally announce the new seat map in your head: "Five left - UTG is now Hijack!"',
    lingoSlugs: ['icm', 'rfi', 'dealer-button', 'fold-equity'],
    quickCheck: {
      prompt: 'You reach the Final 4 of a tournament and sit first to act (left of the Big Blind). What standard seat range does your position correspond to?',
      options: [
        'The Cutoff (only 3 players remain behind you - BTN, SB, BB)',
        'A seat where you must always open-limp',
        'The Small Blind',
        '9-Max Under the Gun (about 12% ultra-tight range)',
      ],
      answerIndex: 0,
      feedback: 'Always remove seats from the early end as tables shrink. With 4 players left, first to act has only Button, Small Blind, and Big Blind behind them - identical to the Cutoff.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 5.3: BANKROLL DISCIPLINE, VARIANCE & TILT-PROOF MINDSET
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-5-3-1': {
    id: 'lesson-5-3-1',
    phaseNumber: 5,
    headline: 'Set a Play Budget',
    summary:
      'Decide in advance what you can afford to spend and where you will stop. A buy-in guideline cannot guarantee that funds will last.',
    workedExample:
      'Set aside a fixed number of play credits before a practice session. Keeping that total separate makes it easier to recognize when the session should end.',
    durationMin: 5,
    sections: [
      {
        heading: 'Educational Bankroll Conventions (Play-Credit & Live Context)',
        paragraphs: [
          'IMPORTANT PLATFORM NOTICE: Smarter.Poker is 100% play-credit only with NO real-money gambling - you practice risk-free with virtual play chips and earn Diamonds, Badges, and Certificates through skill mastery. Even so, learning real-world bankroll management habits now prepares you properly if you ever choose to play recreational live casino poker later in life.',
          'Why do winning players keep a large cushion of buy-ins? Because poker carries huge short-term swings (variance). Risking 50% of your bankroll in a single session means one normal unlucky night wipes you out completely.',
        ],
        bullets: [
          `Cash Game Educational Convention: 20 to 30 full 100BB buy-ins for recreational play (40-50+ buy-ins for serious full-time grinders). For a solid 5 BB/100 winner with typical 80 BB/100 standard deviation, theoretical Risk of Ruin drops from ${ROR_20BI} at 20 buy-ins down to ${ROR_30BI} at 30 buy-ins!`,
          'Multi-Table Tournament (MTT) Educational Convention: 50 to 100 buy-ins (even 150+ for huge-field MTTs!), because tournaments pay only the top about 15% and long stretches without a big final-table score are mathematically normal.',
          'Shot-Taking & Moving Down Rule: Take a disciplined "shot" at the next stake only when above your cushion, and ALWAYS move back down cleanly if a downswing trims your cushion below threshold - zero ego!',
        ],
        mathBox: {
          formula: 'Risk of Ruin ≈ exp(−2 × WinRate × Bankroll / SD²)',
          inputs: 'Solid 5 BB/100 winner, 80 BB/100 SD: 20 Buy-Ins (2,000BB) vs 30 Buy-Ins (3,000BB)',
          result: `20 Buy-Ins: ${ROR_20BI} Risk of Ruin | 30 Buy-Ins: ${ROR_30BI} Risk of Ruin!`,
        },
      },
      {
        heading: 'Avoiding "Scared Money" At The Table',
        paragraphs: [
          'The hidden psychological gift of proper bankroll sizing is emotional freedom. When a single buy-in represents only 3% of your dedicated poker bankroll (or is risk-free play-credit in Smarter.Poker Club Arena), you never feel scared to pull the trigger on a +EV value bet, semi-bluff, or call-down.',
          'Never mix everyday life expenses (rent, bills, groceries) with poker chips. Treat any future live poker bankroll strictly as entertainment funds you are 100% comfortable setting aside - and do your learning and drills risk-free here in Smarter.Poker play-credit environments first!',
        ],
        bullets: [
          'Cash convention: 20-30 buy-ins minimum (recreational) / 40-50+ (conservative).',
          'MTT convention: 50-100+ buy-ins because field sizes create deeper swings.',
          'Smarter.Poker reminder: Practice every stake, leak, and drill in 100% play-credit mode with zero financial risk.',
        ],
      },
    ],
    keyTakeaways: [
      'Smarter.Poker is play-credit only with no real-money gambling - use it to build habits safely before ever considering live games.',
      'Standard educational bankroll conventions: 20-30 buy-ins for cash games and 50-100 buy-ins for MTTs.',
      'Proper buy-in cushions protect against normal downswings and eliminate fearful "scared money" play.',
    ],
    mythBuster: {
      myth: 'If you are a winning player, 3 to 5 buy-ins is plenty because you will win most sessions.',
      truth: 'Even a strong 5 BB/100 winner routinely experiences 5-to-10 buy-in downswings purely from card variance. Under-rolled players go broke during normal cold streaks before their edge plays out.',
    },
    beginnerTrap:
      'Moving up to higher stakes after losing two buy-ins ("chasing losses") instead of moving down or taking a break.',
    proTip:
      'Even with play-credit stacks inside Smarter.Poker Club Arena, practice treating your play-credit bankroll with real 25-buy-in discipline - habits built in practice stick for life.',
    lingoSlugs: ['variance', 'expected-value', 'effective-stack', 'tilt'],
    quickCheck: {
      prompt: 'Why do standard educational bankroll conventions recommend MORE buy-ins for Multi-Table Tournaments (50-100 buy-ins) than for Cash Games (20-30 buy-ins)?',
      options: [
        'Because MTT hands use fewer cards than cash games',
        'Because cash games have zero variance',
        'Because MTTs forbid folding preflop',
        'MTTs carry much higher variance because about 85% of entries finish out of the money and big profits cluster in rare deep runs',
      ],
      answerIndex: 3,
      feedback: 'In large-field MTTs, even elite players bust out of the money 75%-85% of the time and rely on occasional final tables, creating far wider swings that require a deeper 50-100 buy-in cushion.',
    },
  },

  'lesson-5-3-2': {
    id: 'lesson-5-3-2',
    phaseNumber: 5,
    headline: 'Expect Ups and Downs',
    summary:
      'Even a hand that is ahead can lose when the next card arrives. A handful of results tells you little about the quality of your decisions.',
    workedExample:
      'You get two aces in before the flop and lose to a smaller pair. The smaller pair can win sometimes even when the aces started ahead.',
    durationMin: 6,
    sections: [
      {
        heading: 'The Surprising Math Of Short-Term Swings',
        paragraphs: [
          'Imagine flipping a rigged coin that lands Heads 55% of the time - a massive edge! If you flip it 10 times, would you be shocked to see 4 Heads and 6 Tails? Of course not. Yet poker beginners play 300 hands, lose two flips, and immediately shout "Poker is rigged!" or abandon their entire strategy!',
          'Look at the exact normal-distribution numbers from `pokerMath.js` for a SOLID winning player averaging +5 BB/100 hands (standard deviation 80 BB/100):',
        ],
        bullets: [
          `Over 10,000 Hands (about 330 Hours Of Live Poker!): Your expected win is +${num(SAMPLE_10K.mean, 0)}BB (+5 buy-ins), YET your 95% confidence band stretches all the way from ${num(SAMPLE_10K.low, 0)}BB to +${num(SAMPLE_10K.high, 0)}BB - and a TRUE WINNING PLAYER still finishes BEHIND ${BEHIND_10K_PCT} of the time!`,
          `Over 100,000 Hands: Your expected win grows to +${num(SAMPLE_100K.mean, 0)}BB (+50 buy-ins), and your chance of finishing behind shrinks all the way down to just ${BEHIND_100K_PCT}!`,
          'Individual All-Ins Lose Often Too: Pocket Aces vs. Pocket Kings loses about 18% of the time. Top Pair vs. Flush Draw loses about 35% of the time. AK vs. QQ loses about 57% of the time. Losing a hand says NOTHING about whether your play was right!',
        ],
        mathBox: {
          formula: 'Sample Outcome For A +5 BB/100 Winner (SD = 80 BB/100)',
          inputs: '10,000 hands vs 100,000 hands (exact normal CDF)',
          result: `10k hands: ${BEHIND_10K_PCT} chance of being down! | 100k hands: only ${BEHIND_100K_PCT} chance of being down!`,
        },
      },
      {
        heading: 'Why Variance Is Actually The Reason Poker Stays Profitable',
        paragraphs: [
          'Think about chess: in chess there is zero luck, so a beginner loses 100% of games against a master - and quits chess forever. In poker, short-term variance lets recreational Calling Stations and Maniacs win tonight’s session and feel like champions!',
          'That exact short-term luck is what keeps poker fun, social, and beatable over the long run. Never curse variance - embrace it, play +EV decisions relentlessly, and let large sample sizes deliver your true win-rate.',
        ],
        bullets: [
          'Never overhaul a sound TAG strategy because of one bad night or one losing 500-hand stretch.',
          'Review individual HANDS for decision errors, not short-term session scorecards.',
        ],
      },
    ],
    keyTakeaways: [
      `Even a strong +5 BB/100 winner finishes behind ${BEHIND_10K_PCT} of the time over 10,000 hands, dropping to ${BEHIND_100K_PCT} over 100,000 hands.`,
      'Heavy favorites lose 20%-45% of individual hands routinely - short-term results are noisy.',
      'Variance is not your enemy; short-term luck is what keeps poker games active and long-term skill edges profitable.',
    ],
    mythBuster: {
      myth: 'If I lose three sessions in a row, my strategy must be broken and I need to change how I play.',
      truth: 'Three losing sessions in a row happens routinely to every single world-class player. Audit your actual decisions in Hand History - never rewrite sound fundamentals purely because of a cold stretch.',
    },
    beginnerTrap:
      'Making drastic "revenge adjustments" after two bad beats (like suddenly slow-playing Aces or folding flush draws with great odds).',
    proTip:
      'Zoom out mentally: you are not playing a 2-hour session tonight - you are playing one lifelong 1,000,000-hand poker session interrupted by sleep.',
    lingoSlugs: ['variance', 'expected-value', 'equity', 'gto'],
    quickCheck: {
      prompt: 'For a proven winning player averaging +5 BB/100 (80 BB/100 standard deviation), roughly how often will they STILL finish behind over a 10,000-hand sample purely from normal variance?',
      options: [
        `Roughly ${BEHIND_10K_PCT} (more than 1 in 4 stretches!)`,
        'Less than 1%',
        'Exactly 50% - poker is pure luck',
        '0% - winning players never lose over 10,000 hands',
      ],
      answerIndex: 0,
      feedback: `Exact diffusion math shows a +5 BB/100 winner finishes behind ${BEHIND_10K_PCT} of the time over 10,000 hands (shrinking to ${BEHIND_100K_PCT} over 100,000 hands). Respecting sample size keeps you calm and disciplined.`,
    },
  },

  'lesson-5-3-3': {
    id: 'lesson-5-3-3',
    phaseNumber: 5,
    headline: 'Review the Decision',
    summary:
      'Write down what you knew when you acted. Only then look at the outcome, so one lucky or unlucky card does not decide your verdict.',
    workedExample:
      'You called on the turn with good odds but missed on the river. Review the price and the cards left to come at the moment you called.',
    durationMin: 5,
    sections: [
      {
        heading: 'The 2x2 Decision-vs-Outcome Grid',
        paragraphs: [
          'Every single poker hand lands in one of four boxes depending on whether your DECISION was sound (+EV) and whether the OUTCOME won the pot:',
        ],
        bullets: [
          'Box 1 - Good Decision + Good Outcome: You get all-in with AA vs KK and hold. Celebrate briefly, stay sharp.',
          'Box 2 - Good Decision + Bad Outcome: You get all-in with AA vs KK and a King hits the river. Zero regret! You made an A+ decision that prints massive chips over 1,000 reps.',
          'Box 3 - Bad Decision + Bad Outcome: You call a 3-bet out of position with K6o and get stacked by KQ. Great learning moment - fix the preflop leak!',
          'Box 4 - THE MOST DANGEROUS BOX: Bad Decision + Good Outcome! You call a huge turn pot bet with a 4-out gutshot against terrible odds, spike a miracle river, and win a giant pot! Amateurs feel like geniuses here and repeat the leak until it drains their stack!',
        ],
      },
      {
        heading: 'How To Grade Yourself Like A Pro After Every Hand',
        paragraphs: [
          'When reviewing any hand, mentally COVER UP the river card and the pot result first! Ask only about the information you actually had at the moment you clicked the button:',
        ],
        bullets: [
          'Did my preflop action match my seat and hand tier?',
          'Did I accurately read the board texture, SPR, and opponent range funnel?',
          'Did my bet or call pass the Value / Bluff / Pot-Odds math test?',
          'If all three answers are YES, give yourself an A+ regardless of whether the river brought a miracle two-outer for your opponent!',
        ],
      },
    ],
    keyTakeaways: [
      'Judge every hand strictly by the quality of your decision at the time you made it - NEVER by the random river card.',
      'Beware "Bad Decision + Good Outcome" (getting rewarded for bad calls reinforces losing habits!).',
      'Cover up the final result when reviewing hands so hindsight bias never corrupts your analysis.',
    ],
    mythBuster: {
      myth: 'If I folded Pocket Jacks preflop to a tight 4-bet and a Jack flopped, I made a terrible fold.',
      truth: 'Seeing the flop after folding is meaningless hindsight! You never knew a Jack was coming, and folding correctly against a tight AA/KK range saved massive chips long-term.',
    },
    beginnerTrap:
      'Rabbit-hunting (asking to see what card WOULD have come after folding) and torturing yourself over phantom rivers that never mattered.',
    proTip:
      'Score your sessions out of 100 on Process ("How closely did I follow my A-game checklist?") rather than chips won or lost.',
    lingoSlugs: ['expected-value', 'variance', 'tilt', 'pot-odds'],
    quickCheck: {
      prompt: 'Which outcome in the Decision-vs-Outcome matrix is the MOST dangerous for a beginner’s long-term poker development?',
      options: [
        'Good Decision + Good Outcome',
        'Folding 72o preflop and missing a 7-7-2 flop',
        'Good Decision + Bad Outcome (taking a bad beat after getting chips in ahead)',
        'Bad Decision + Good Outcome (winning a pot after making a negative-EV play, which reinforces a losing habit)',
      ],
      answerIndex: 3,
      feedback: 'Getting lucky after making a bad call or terrible bluff tricks your brain into repeating a negative-EV leak - which bleeds stacks steadily over thousands of hands.',
    },
  },

  'lesson-5-3-4': {
    id: 'lesson-5-3-4',
    phaseNumber: 5,
    headline: 'Know When to Pause',
    summary:
      'If frustration, fatigue or excitement starts changing your choices, sit out a hand. Set a time and spending limit before you start.',
    workedExample:
      'You notice you want to raise the next hand just to win back the last pot. Use the sit-out button and take a break before another decision.',
    durationMin: 6,
    sections: [
      {
        heading: 'Recognizing All 4 Types Of Poker Tilt',
        paragraphs: [
          'Most players think tilt only means slamming the desk after Pocket Aces get cracked. In reality, Jared Tendler’s mindset framework shows tilt sneaks in wearing four distinct disguises:',
        ],
        bullets: [
          '1. Bad-Beat / Injustice Tilt: Getting sucked out on by a 2-outer on the river and feeling "the universe owes me those chips back!" Leads to angry revenge bluffs and loose calls.',
          '2. Mistake Tilt: Beating yourself up after realizing YOU made a dumb play - replaying that error in your head for 20 minutes while making three MORE errors on the next hands.',
          '3. Entitlement Tilt: Believing "I studied harder than these recreational players, so I DESERVE to win every session!" Causes furious frustration whenever a Calling Station runs hot against you.',
          '4. Winner’s Tilt (Euphoria / Invincibility Tilt): The sneaky one! You win 4 buy-ins in an hour, feel invincible, start playing 50% of hands with junk like Q-5o ("it is house money!"), and hand back all 4 buy-ins before midnight!',
        ],
      },
      {
        heading: 'Your 3-Part Tilt Emergency Kit & Stop-Loss Rule',
        paragraphs: [
          'You cannot eliminate human emotions - you CAN design guardrails that stop emotions from clicking your buttons:',
        ],
        bullets: [
          'The 3-Buy-In Cash Stop-Loss Rule: Decide BEFORE sitting down: "If I lose 3 buy-ins (or feel my heart racing and my A-game slipping), I immediately stand up and end the session." Zero exceptions, zero negotiation!',
          'The 60-Second Reset Breath: After any brutal bad beat or blunder, sit out one orbit (or step away from the table for 2 minutes). Take four slow box-breaths (4s in, 4s hold, 4s out, 4s hold) and remind yourself: "Getting chips in ahead is how I print long-term EV."',
          'Watch Physical Warning Signs: Faster clicking, muttering at opponents, feeling hot in the chest, or suddenly looking at Q7o thinking "maybe I will call." Those are red sirens to step away immediately!',
        ],
      },
    ],
    keyTakeaways: [
      'Learn all 4 tilt triggers: Bad-Beat Tilt, Mistake Tilt, Entitlement Tilt, and Winner’s Tilt ("house money" looseness).',
      'Remember there is NO such thing as "house money" - chips you won an hour ago belong to your stack just as much as your starting buy-in.',
      'Enforce a hard pre-set Stop-Loss (e.g., 3 buy-ins or any drop below your B-game) before every session.',
    ],
    mythBuster: {
      myth: 'You should stay at the table until you win your lost chips back so you finish the night even.',
      truth: 'Playing tired and tilted just to "get unstuck" is the #1 cause of catastrophic 8-buy-in meltdowns. Leaving down 2-3 buy-ins with your discipline intact is a huge professional win.',
    },
    beginnerTrap:
      'Falling prey to Winner’s Tilt - loosening up after a hot first hour because "I am playing with profit" and torching your entire win.',
    proTip:
      'Practice tilt control in Smarter.Poker Mental Game Training Drills (`psy-001`, `psy-014`, `psy-016`) so spotting tilt triggers becomes automatic.',
    lingoSlugs: ['tilt', 'variance', 'expected-value'],
    quickCheck: {
      prompt: 'You double your stack quickly in the first 45 minutes of a session, start feeling unstoppable, and decide to cold-call 3-bets with 9-6o because "it is all profit anyway." Which type of tilt just hijacked your game?',
      options: [
        'Winner’s Tilt (believing won chips are "house money" and abandoning disciplined ranges)',
        'Mistake Tilt',
        'Nit Tilt',
        'Bad-Beat Tilt',
      ],
      answerIndex: 0,
      feedback: 'Winner’s Tilt tricks players into treating newly won chips as disposable "house money," causing sloppy loose calls that quickly erase a great session.',
    },
  },

  'lesson-5-3-5': {
    id: 'lesson-5-3-5',
    phaseNumber: 5,
    headline: 'Prepare and Reflect',
    summary:
      'Before playing, pick one skill to practice. After the session, write down one hand you would like to understand better.',
    workedExample:
      'Before sitting down, choose one goal, such as checking the amount to call. Afterwards, find one hand where that habit made a difference.',
    durationMin: 5,
    sections: [
      {
        heading: 'The 5-Minute Pre-Session Warm-Up',
        paragraphs: [
          'Athletes stretch before stepping onto the field; poker players prime their decision brain before seeing Hand #1. Spend just five quiet minutes before every session:',
        ],
        bullets: [
          'Minute 1 - Honest Readiness Check: Am I rested, fed, hydrated, and calm? If you are exhausted, angry from work, or distracted, skip the session (or run light play-credit drills instead!).',
          'Minute 2 - Pick ONE Focus Goal: Choose one concrete habit for today (e.g., "Zero Small Blind cold-calls today" or "Always check SPR on the flop"). Focused single-goal reps upgrade skills 5x faster than vague promises.',
          'Minute 3-4 - Quick Recall Drill: Run 5 rapid spots in Smarter.Poker Training Games (preflop matrix or pot odds) to wake up your range-and-math muscles.',
          'Minute 5 - Lock In Your Guardrails: Set your session timer (e.g., 60-90 min blocks) and your hard Stop-Loss trigger before dealing card one.',
        ],
      },
      {
        heading: 'Mid-Session Focus Checks & 10-Minute Post-Session Cool-Down',
        paragraphs: [
          'Once every 30 minutes at the table, run a 10-second mental check: "Am I still thinking in ranges, checking SPR, and tagging opponents - or am I clicking on autopilot?"',
          'Right after closing your session, spend 10 minutes cooling down BEFORE looking at your chip result:',
        ],
        bullets: [
          'Review 2 to 3 marked hands (not 50!) using the 15-Second Hand Logging method in Course 5.4.',
          'Write one win ("What did I execute well today?") and one leak ("What single spot will I fix next session?") in Smarter.Poker Session Notes.',
          'Close the books cleanly - leave poker at the table so you return fresh tomorrow.',
        ],
      },
    ],
    keyTakeaways: [
      'A 5-minute warm-up (readiness check + 1 focus goal + quick drill + stop-loss lock) puts you in your A-game from Hand #1.',
      'Check in every 30 minutes to catch autopilot or subtle tilt before it drains chips.',
      'Review just 2-3 key hands after each session in Session Notes - consistent tiny improvements compound enormously over 30 days.',
    ],
    mythBuster: {
      myth: 'Studying poker requires reading 500-page solver charts for three hours every night.',
      truth: 'A focused 5-minute warm-up and reviewing just 2-3 real hands after each session beats unfocused marathon study every time.',
    },
    beginnerTrap:
      'Playing 5-hour marathon sessions on tired autopilot while staring at your phone - undoing four hours of disciplined play in the final 40 exhausted minutes.',
    proTip:
      'Pair your warm-up with one daily 5-minute Smarter.Poker Training Game streak - consistent daily reps build unstoppable poker intuition.',
    lingoSlugs: ['tilt', 'gto', 'exploitative-play'],
    quickCheck: {
      prompt: 'What is the most effective way to structure your post-session poker review after a 90-minute session?',
      options: [
        'Try to memorize all 150 hands you played from scratch without notes',
        'Stare only at your net chip total and skip reviewing individual hands',
        'Only review hands where you got unlucky on the river',
        'Deeply review 2 to 3 key marked hands for decision quality and log one takeaway + one leak to fix next time',
      ],
      answerIndex: 3,
      feedback: 'Reviewing 2-3 pivotal decision spots thoroughly (regardless of whether you won or lost the pot) builds real strategic growth without causing study burnout.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 5.4: THE 30-DAY WINNING PLAYBOOK & 15-SECOND HAND LOGGING
  // ═════════════════════════════════════════════════════════════════════════

  'lesson-5-4-1': {
    id: 'lesson-5-4-1',
    phaseNumber: 5,
    headline: 'Use a Hand Checklist',
    summary:
      'Before acting, check your seat, the price, the pot and the hands that could beat you. Repeat the check whenever a new shared card arrives.',
    workedExample:
      'On the flop, say your position, your hand and the price aloud. On the turn, repeat the check with the new card before acting.',
    durationMin: 6,
    sections: [
      {
        heading: 'Preflop & Flop: The First Half Of Winning ABC Poker',
        paragraphs: [
          'You do not need fancy solver heroics to crush home games, play-credit Club Arena lobbies, or entry-level live rooms. Running rock-solid ABC fundamentals without major leaks puts you immediately ahead of 85%+ of recreational pools:',
        ],
        bullets: [
          '1. Preflop Discipline: Fold about 75% overall. NEVER open-limp (RFI or Fold). Open about 15% UTG → about 22% HJ → about 28% CO → about 42%+ BTN with one uniform size (2.5BB online / 3BB+1BB per limper live).',
          '2. Facing Raises: Respect the Gap Concept. 3-Bet or Fold from the Small Blind. Defend Big Blind wider with the 1BB discount; Squeeze over opener + flat-callers.',
          '3. Instant Flop Scan (3 Seconds): Effective SPR (Low <4 / Med 4-8 / High >10) → Board Texture (Dry vs. Wet) → Your Hand Bucket (1 Monster / 2 Strong Pair / 3 Medium Value / 4 Draw or Air).',
          '4. Flop Action Rule: Dry High Boards IP = Small High-Frequency C-Bet (25%-33%). Wet Connected Boards = Selective Large C-Bet (66%-75%) with strong value + 8+ out semi-bluffs. Multiway (3+ players) = Honest Value Only!',
        ],
      },
      {
        heading: 'Turn, River & Exploits: Closing Out Winning Pots',
        paragraphs: [
          'Once the turn and river hit, let math, hand buckets, and player tags guide every chip:',
        ],
        bullets: [
          `5. Quick Math Guardrail: Rule of 4 & 2 for draws; Pot Odds Cheat Numbers (${CAP_THIRD_POT_REQ} for 1/3 pot, ${CAP_HALF_POT_REQ} for 1/2 pot, ${CAP_TWO_THIRDS_REQ} for 2/3 pot, ${CAP_FULL_POT_REQ} for full pot); 15:1 Set-Mining Rule.`,
          '6. Value vs. Pot Control: Fast-play Bucket 1 monsters across 3 streets; Pot-control Bucket 3 medium pairs via Bet-Check-Bet or Check-Call; Thin-value bet safe rivers (about 40%-50% pot) and calmly bet-fold to raises.',
          '7. Baluga Theorem & Exploits: Fold one pair to passive turn/river raises! Never bluff Calling Stations (value-bet huge); steal relentlessly from Nits; trap/call-down lighter against Maniacs.',
          '8. Mindset Guardrail: Process over results, zero revenge bluffs, hard 3-buy-in stop-loss, and honest play-credit practice in Smarter.Poker Club Arena.',
        ],
      },
    ],
    keyTakeaways: [
      'Preflop: Tight about 24% TAG core, zero open-limping, consistent sizing, SB 3-bet-or-fold.',
      'Flop: Check SPR + Texture + Bucket; Dry = 33% often, Wet = 66%-75% selective, Multiway = honest value.',
      'Turn/River: Fast-play monsters, pot-control medium pairs, respect low-stakes raises (Baluga), and adapt ruthlessly to player archetypes.',
    ],
    mythBuster: {
      myth: 'ABC poker is too basic and predictable to win anymore.',
      truth: 'At home games, low-stakes live rooms, and Club Arena tables, disciplined ABC poker combined with basic player-type exploits crushes the field because opponents constantly make huge fundamental errors.',
    },
    beginnerTrap:
      'Abandoning clean ABC fundamentals to copy wild high-stakes TV bluffs you saw on a livestream.',
    proTip:
      'Bookmark this 8-point checklist and scan it during Minute 2 of your 5-minute pre-session warm-up until every point becomes second nature.',
    lingoSlugs: ['rfi', 'c-bet', 'spr', 'value-bet', 'exploitative-play'],
    quickCheck: {
      prompt: 'According to the One-Page ABC Winning Checklist, what three things should you scan in the first 3 seconds of EVERY flop?',
      options: [
        'How many chips you lost on the previous hand',
        'Effective SPR, Board Texture (Dry vs. Wet), and your Hand Bucket (1-4)',
        'Whether the dealer burned a face card',
        'Only whether you flopped a flush',
      ],
      answerIndex: 1,
      feedback: 'Scanning Effective SPR, Board Texture, and Hand Bucket in the first 3 seconds immediately tells you your pot-size goal, C-bet sizing, and commitment threshold.',
    },
  },

  'lesson-5-4-2': {
    id: 'lesson-5-4-2',
    phaseNumber: 5,
    headline: 'Record a Hand',
    summary:
      'Write down the positions, stack sizes, cards and actions in order. Include the amount of each bet so you can reconstruct your decision later.',
    workedExample:
      'Record “button raises to 6, big blind calls.” This preserves both who acted and the amount. “I had a big pot” leaves too little to review.',
    durationMin: 5,
    sections: [
      {
        heading: 'The 5-Line 15-Second Hand Shorthand Format',
        paragraphs: [
          'Between hands at a live table (while folded!) or right after a tough Club Arena pot, you do not need to write a novel. Capture the entire decision tree in under 15 seconds using five compact lines:',
        ],
        bullets: [
          'Line 1 - Stakes, Eff Stack & Villain Tag: `1/3 (300 eff) vs Loose Station BB` (or `Club Arena 6-Max 100BB eff`).',
          'Line 2 - Hero Seat, Hand & Preflop Action: `CO AhQd open 12, BB calls (pot 25)`.',
          'Line 3 - Flop & Action: `Flop: Qs 9s 4d | BB x, H b18, BB c (pot 61)`.',
          'Line 4 - Turn & Action: `Turn: 2c | BB x, H b45, BB x/r 135!`.',
          'Line 5 - River / Decision Question: `Q: Fold TPTK to passive x/r (Baluga) or call?` (Notice: keep the outcome separate so you analyze the decision without hindsight bias!)',
        ],
        cards: ['Ah', 'Qd', 'Qs', '9s', '4d', '2c'],
      },
      {
        heading: 'Bridging Into Smarter.Poker Review Tools',
        paragraphs: [
          'Logging hands only creates mastery when you actually review them! Smarter.Poker gives you two built-in study destinations right inside your Training Hub:',
        ],
        bullets: [
          'Hand History Upload (`/hub/training/hand-history-upload`): Import your Club Arena hand histories or paste logged hands directly for structured street-by-street GTO & exploit review.',
          'Session Notes (`/hub/training/session-notes`): Record your daily focus goal, live 15-second shorthand hands, opponent archetype notes, and tilt-check reflections so you can track measurable growth over 30, 60, and 90 days.',
          'Pro Shorthand Glossary: `x` = check, `b` = bet, `c` = call, `r` = raise, `x/r` = check-raise, `f` = fold, `eff` = effective stack, `H` = Hero, `V` = Villain.',
        ],
      },
    ],
    keyTakeaways: [
      'Log every tough spot in 15 seconds using the 5-line shorthand: Stakes/Eff/Tag → Preflop → Flop → Turn → River & Decision Question.',
      'Always record EFFECTIVE stack depth and VILLAIN archetype - without those two details, no coach can accurately grade the hand.',
      'Upload and track your logged hands inside `/hub/training/hand-history-upload` and `/hub/training/session-notes` right after each session.',
    ],
    mythBuster: {
      myth: 'I will remember the important hands from tonight and look them up tomorrow morning.',
      truth: 'Within 20 minutes, humans misremember exact bet sizes, effective stacks, and suit textures. Logging in 15 seconds immediately preserves 100% accurate data.',
    },
    beginnerTrap:
      'Logging ONLY your bad beats ("My AA lost to 99!") instead of logging genuine tough spots where you were unsure whether to bet, check, call, or fold.',
    proTip:
      'Keep your phone notes template ready (or open `/hub/training/session-notes` right after Club Arena sessions) and aim to log exactly 2 genuine decision-point hands per session.',
    lingoSlugs: ['effective-stack', 'villain', 'range', 'gto'],
    quickCheck: {
      prompt: 'When logging a tough hand in 15 seconds for review in `/hub/training/hand-history-upload` or `/hub/training/session-notes`, which two pieces of context are MOST essential alongside the cards and bet sizes?',
      options: [
        'What you ate for dinner and the dealer’s name',
        'Only who won the final showdown pot',
        'Effective stack depth (in BBs) and opponent archetype/seat positions',
        'Which cards you folded on the previous orbit',
      ],
      answerIndex: 2,
      feedback: 'Effective stack depth (which determines SPR and stack gear) plus seat positions and opponent archetype completely dictate the mathematically optimal strategy.',
    },
  },

  'lesson-5-4-3': {
    id: 'lesson-5-4-3',
    phaseNumber: 5,
    headline: 'Practice Five Common Decisions',
    summary:
      'Work through five hands and choose an action before reading the explanation. In each one, name the price or the weaker hand that could call you.',
    workedExample:
      'First identify the strongest hand you can make from the displayed cards. Then compare the price to continue before choosing a practice action.',
    durationMin: 7,
    sections: [
      {
        heading: 'Capstone Hands 1-3: Dry C-Bet, Wet Fast-Play & Exact Pot Odds',
        paragraphs: [
          'Walk through each real-world scenario slowly and check how every single rule you learned locks together seamlessly:',
        ],
        bullets: [
          `Hand 1 (Dry-Board Range Advantage - 100BB 6-Max): You open A♠ J♦ from Hijack to 2.5BB; Big Blind calls (pot 5.5BB, SPR 17.7). Flop: K♦ 7♣ 2♠ (Dry Static!). You missed completely, yet you hold massive Range Advantage. Best Play: Fire a small 33% pot C-bet (1.8BB). It needs only ${CAP_THIRD_BLUFF_BE} folds to auto-profit, folds out BB’s huge missed range cleanly, and uses the exact same size as your AA/KK/AK!`,
          `Hand 2 (Fast-Playing A Monster On A Wet Board - 100BB Cash): You call a Cutoff 2.5BB open on the Button with 8♥ 8♣ (15:1+ set-mining depth satisfied!). Flop: J♠ 9♠ 8♦ (Wet Dynamic!). You flopped Bottom Set (Bucket 1 Monster!). Cutoff C-bets 4BB into 6.5BB. Best Play: RAISE immediately to about 13BB! Never slow-play sets on J-9-8 two-tone - charge every overpair, Jx, straight draw, and spade flush draw to build a 100BB pot!`,
          `Hand 3 (Direct Pot Odds On The Turn - 100BB Cash): You hold A♥ 5♥ on a K♥ 9♦ 4♥ 2♣ turn with a clean 9-out Nut Flush Draw (${CAP_FLUSH_TURN_TO_RIVER} exact river hit rate). Pot is 30BB and villain bets 10BB (1/3 pot → requires ${CAP_THIRD_POT_REQ} equity). Best Play: Easy CALL! Your ${CAP_FLUSH_TURN_TO_RIVER} direct equity is virtually break-even on the spot AND hitting the Ace-high flush carries great implied odds if villain holds KQ/AK. (Conversely, if villain had bet full pot 30BB requiring ${CAP_FULL_POT_REQ}, fold unless huge stack implied odds exist!)`,
        ],
        cards: ['Ah', '5h', 'Kh', '9d', '4h', '2c'],
        mathBox: {
          formula: 'Hand 3 Exact Turn Comparison: 9-Out Flush Draw vs 1/3 Pot Bet',
          inputs: `Turn→River flush hit rate = ${CAP_FLUSH_TURN_TO_RIVER} | 1/3 pot required equity = ${CAP_THIRD_POT_REQ}`,
          result: 'Direct odds virtually break-even + strong Nut Flush implied odds = Clear +EV Call!',
        },
      },
      {
        heading: 'Capstone Hands 4-5: Pot Control & Thin River Value',
        paragraphs: [
          'Now apply Bucket 3 discipline and thin value extraction to close out the first five capstone hands:',
        ],
        bullets: [
          'Hand 4 (Pot Control With Medium Showdown Value): You open Q♠ T♠ on the Button, BB calls. Flop: Q♦ 8♣ 3♠. You C-bet 33% pot (Bucket 2/3), BB calls. Turn: 4♥ (brick), BB checks. With Top Pair Medium-Weak Kicker in a high-SPR single-raised pot, Best Play: CHECK BACK the turn! You keep the pot medium, dodge check-raises, induce river bluffs from 97/J9/JT, and set up an easy river decision.',
          'Hand 5 (Thin River Value + Bet-Fold): Continuing Hand 4 after your turn check-back, the river lands the 2♦ (total brick - all straight draws missed!) and BB checks again. Best Play: Make a THIN VALUE BET of about 45%-50% pot! Worse Queens (Q9, Q7), Eights (A8, K8, 98), and 55-77 call happily - and if a passive BB suddenly check-raises the river, snap-fold calmly (Bet-Fold!).',
        ],
        cards: ['Qs', 'Ts', 'Qd', '8c', '3s', '4h', '2d'],
      },
    ],
    keyTakeaways: [
      'Hand 1: Dry K-7-2 rainbow favors the preflop raiser → small 33% C-bet at high frequency.',
      'Hand 2: Flopped sets on wet J-9-8 two-tone fast-play immediately - raise to build the pot and charge draws.',
      `Hand 3-5: Match draw equity (${CAP_FLUSH_TURN_TO_RIVER}) directly to pot odds (${CAP_THIRD_POT_REQ}), pot-control vulnerable top pairs on the turn, and harvest thin 45%-50% river value on safe bricks.`,
    ],
    mythBuster: {
      myth: 'Every single hand in poker requires a totally unique, memorized solution.',
      truth: 'Notice how all five capstone hands were solved effortlessly using the exact same five principles: Range Advantage, Board Texture, Pot Odds, Pot Control, and Thin Value.',
    },
    beginnerTrap:
      'Slow-playing Hand 2 (88 on J♠ 9♠ 8♦) by just calling the flop, letting a spade or Ten peel off for cheap and killing your 100BB payday.',
    proTip:
      'Replay all five of these spots mentally while picturing your opponent’s Range Funnel narrowing from preflop to river.',
    lingoSlugs: ['c-bet', 'pot-odds', 'thin-value-bet', 'spr'],
    quickCheck: {
      prompt: 'In Capstone Hand 2 (holding 8♥ 8♣ for bottom set on a J♠ 9♠ 8♦ flop against a Cutoff C-bet), why is raising the flop dramatically better than slow-playing with a flat-call?',
      options: [
        'Because bottom set is too weak to call and must bluff',
        'J♠ 9♠ 8♦ is soaking wet - raising charges spade flush draws, straight draws, and top pairs immediately while building a 100BB pot before scary turn cards freeze action',
        'Because sets lose automatically if you call on the flop',
        'Because raising guarantees no spade can fall on the turn',
      ],
      answerIndex: 1,
      feedback: 'Nearly half the deck (any spade, Q, T, 7) can kill action or outdraw your set on J♠ 9♠ 8♦. Fast-playing extracts maximum value while villain’s overpairs, Jacks, and draws gladly continue.',
    },
  },

  'lesson-5-4-4': {
    id: 'lesson-5-4-4',
    phaseNumber: 5,
    headline: 'Practice Five New Situations',
    summary:
      'Compare how your choice changes against different opponents and stack sizes. A fold is a decision you can explain, too.',
    workedExample:
      'In one practice hand a frequent caller bets, and in another a selective player raises. Explain what new information each action gives you.',
    durationMin: 7,
    sections: [
      {
        heading: 'Capstone Hands 6-8: Multiway Discipline, Station Value & Baluga Fold',
        paragraphs: [
          'Now apply Phase 4 and Phase 5 exploits to five high-impact situations every winning player faces weekly:',
        ],
        bullets: [
          'Hand 6 (Multiway C-Bet Discipline): You open A♣ K♠ from UTG (live 1/2) and get THREE callers (HJ, BTN, BB). Flop: T♦ 8♥ 6♦ (4-way wet!). BB checks to you. Best Play: CHECK and give up cleanly! Against three opponents on T-8-6 two-tone, someone almost certainly holds a pair, two pair, or big draw - save your C-bet chips!',
          'Hand 7 (Crushing A Calling Station): Heads-up against a proven loose Calling Station on A♠ 9♣ 4♦ 6♥ 2♠ holding A♦ J♣. You bet 70% flop and 75% turn, getting snap-called both times. River checks to you. Best Play: Fire a FAT 80%-90% pot river value bet! Never fear monsters under the bed against a Station - worse Aces (AT-A2) and 9x pay off big bets relentlessly!',
          'Hand 8 (The Pro Baluga Fold): 100BB deep against a tight-passive player. You hold K♠ K♥ on Q♦ 8♣ 5♠ 3♥. You bet flop (called) and fire 66% pot on the turn - and the tight-passive player suddenly check-raises 3.5x! Best Play: FOLD Pocket Kings calmly! Tight-passive turn check-raises at deep SPR are almost pure sets (88, 55, 33) and Q8 two pair. Saving 70BB here is pure gold.',
        ],
        cards: ['Ks', 'Kh', 'Qd', '8c', '5s', '3h'],
      },
      {
        heading: 'Capstone Hands 9-10: Short-Stack Push/Fold & Bubble ICM Survival',
        paragraphs: [
          'Finally, lock in your Tournament (MTT) graduation instincts across both short-stack aggression and ICM survival:',
        ],
        bullets: [
          'Hand 9 (MTT 10BB Button Shove): Mid-late tournament with 1BB Big Blind Ante. Action folds to you on the Button with 10BB holding K♥ 8♥. Best Play: OPEN-SHOVE all-in for 10BB! Winning 2.5BB uncontested grows your stack by +25% immediately, and when called you hold live flush/King equity realizing 100% of all five board cards.',
          `Hand 10 (MTT Money Bubble ICM Fold): 4 players left, top 3 paid (50/30/20). You sit comfortably in 2nd place (3,000 chips), a micro short stack sits on 500 chips, and the Chip Leader (4,500) shoves all-in from the Button. You look down at A♦ J♠ in the Big Blind. Best Play: DISCIPLINED ICM FOLD! Even though AJo would be a snap-call in a cash game or pure Chip EV spot, our exact ICM formula demands ${BUBBLE_ICM_REQ} equity here - let the 500-chip stack bust first and lock up the money!`,
        ],
        cards: ['Kh', '8h', 'Ad', 'Js'],
      },
    ],
    keyTakeaways: [
      'Hand 6-7: Check pure air multiway; hammer fat 3-street value against Calling Stations.',
      'Hand 8: Trust the Baluga Theorem and make disciplined one-pair folds against tight-passive turn/river check-raises.',
      `Hand 9-10: Shove wide at 10BB on the Button with antes; fold marginal Chip-EV calls on the money bubble when ICM demands ${BUBBLE_ICM_REQ}!`,
    ],
    mythBuster: {
      myth: 'Winning poker is mostly about making heroic river bluffs and insane soul-read calls.',
      truth: 'Look at Hands 1-10: almost all long-term profit comes from mundane, repeatable discipline - folding multiway misses, value-betting stations big, folding to passive turn raises, shoving 10BB Buttons, and respecting ICM.',
    },
    beginnerTrap:
      'Calling off AJo in Hand 10 on the bubble because "Ace-Jack is too strong to fold against a Button shove," bubbling out in 4th while a 500-chip stack laughs into the money.',
    proTip:
      'You are now ready for the Training Wheels OFF 10-Hand Felt Lab Graduation Match and the Day 30 Capstone Exam - apply these exact 10 decision habits!',
    lingoSlugs: ['exploitative-play', 'icm', 'fold-equity', 'value-bet'],
    quickCheck: {
      prompt: 'In Capstone Hand 6 (you hold A♣ K♠ 4-way on a T♦ 8♥ 6♦ flop), why is checking clearly superior to firing a 66% pot C-bet?',
      options: [
        'Because 66% pot is too small to fold out a flush draw',
        'Because A-K is not allowed to C-bet when raised from UTG',
        'Against 3 opponents on a wet mid-connected flop, someone almost certainly connected with a pair, two pair, or big draw - making a pure-air multiway C-bet heavily -EV',
        'Because checking guarantees an Ace or King will fall on the turn',
      ],
      answerIndex: 2,
      feedback: 'Multiway on T♦ 8♥ 6♦, fold equity plummets dramatically. Checking cleanly with zero pair and zero draw saves chips for profitable value and heads-up spots.',
    },
  },

  'lesson-5-4-5': {
    id: 'lesson-5-4-5',
    phaseNumber: 5,
    headline: 'Try Omaha’s Two-Card Rule',
    summary:
      'In four-card Omaha, you receive four private cards. You must use exactly two of them and exactly three shared cards to make your five-card hand.',
    workedExample:
      'You have only one spade among four private Omaha cards, and the board has four spades. You cannot make a flush because your hand must use two private cards.',
    durationMin: 5,
    sections: [
      {
        heading: 'The #1 Ironclad Rule Of PLO: MUST Use EXACTLY 2 Hole Cards + 3 Board Cards',
        paragraphs: [
          'In Texas Hold’em, you are dealt 2 hole cards and may use 2, 1, or even 0 of them to make your best 5-card hand. In Pot-Limit Omaha (PLO), every player is dealt FOUR hole cards - and there is ONE mandatory law that trips up 99% of Hold’em converts:',
          'YOU MUST USE EXACTLY TWO OF YOUR FOUR HOLE CARDS AND EXACTLY THREE OF THE FIVE COMMUNITY BOARD CARDS. Never 1 hole card, never 3 hole cards, never 4 hole cards, never 0 hole cards - ALWAYS EXACTLY 2 FROM YOUR HAND + 3 FROM THE BOARD!',
        ],
        bullets: [
          'Classic Rookie Misread #1 (The Fake Flush): Board shows A♠ K♠ 9♠ 4♠ 2♦ (FOUR spades on board!). You hold Q♠ J♥ T♦ 7♣ (only ONE spade in your hand). Do you have a flush? NO!! Because you MUST use TWO cards from your hand, you can only use at most three spades from the board + your one spade = 4 spades (not a flush!). You need TWO spades in your hand to make a flush in PLO!',
          'Classic Rookie Misread #2 (Cannot Play Four Board Cards): Board shows 8♣ 8♦ 8♥ 8♠ K♣ (quad Eights on the board!). You hold A♠ Q♦ J♥ T♣. In Hold’em you would play Quad Eights with an Ace kicker. In PLO you MUST use 2 hole cards + 3 board cards, so you can use at most THREE of the board’s Eights (8♣ 8♦ 8♥) plus two cards from your hand (A♠ Q♦) - giving you ONLY Three of a Kind (Trip Eights), NOT Quads!',
          'Exact Rule Check: Always pick TWO cards from your 4-card hand + THREE cards from the 5-card board = 5-card hand. Zero exceptions!',
        ],
        cards: ['Qs', 'Jh', 'Td', '7c', 'As', 'Ks', '9s', '4s', '2d'],
      },
      {
        heading: '3 Fast Ways PLO Plays Differently From Hold’em',
        paragraphs: [
          'Besides the "Exactly 2 + 3" rule, remember three instant strategic shifts if you ever sit in a PLO play-credit table inside Smarter.Poker Club Arena:',
        ],
        bullets: [
          '1. Pot-Limit Betting Cap: You cannot shove 100BB over a 1BB blind preflop - your maximum raise is capped at the current size of the pot (computed as: 3 × Last Bet + Everything Else In The Pot).',
          '2. Equities Run Much Closer Preflop: Even A♠ A♥ K♠ K♥ (the best starting hand in PLO) is only around a 65%-70% favorite against a strong connected double-suited hand like J♦ T♦ 9♣ 8♣ - not 82% like AA vs KK in Hold’em!',
          '3. Play For THE NUTS, Not One Pair: With four hole cards each (6 two-card combos per player!), one pair rarely wins big pots in PLO. Hunt Nut Flushes, Nut Straights, Top Sets, and giant 16-to-20-out wrap straight draws!',
        ],
      },
    ],
    keyTakeaways: [
      'PLO Ironclad Law: You MUST ALWAYS use EXACTLY 2 of your 4 hole cards + EXACTLY 3 of the 5 board cards.',
      'Holding only one spade on a 4-spade board is NEVER a flush in PLO - you must hold TWO spades in your hand.',
      'PLO is a Pot-Limit drawing game where equities run closer and winning big pots requires hunting the NUTS (nut flushes, top sets, nut wraps), not bare one-pair hands.',
    ],
    mythBuster: {
      myth: 'If the PLO board puts four hearts on the felt and I hold the Ace of hearts, I have the Nut Flush.',
      truth: 'False! In PLO you MUST use EXACTLY 2 hole cards + 3 board cards. Holding only one heart means you have NO flush at all - you need TWO hearts in your hand to make a flush!',
    },
    beginnerTrap:
      'Stacking off 100BB in PLO with bare Pocket Aces (one pair) on a wet connected flop like J♥ T♣ 8♥ where opponents routinely hold two pair, sets, or 20-out straight-plus-flush wraps.',
    proTip:
      'Congratulations on reaching Lesson 5.4.5 - Day 30 of the Zero-To-Hero Poker Academy! Whenever you are ready to try PLO after earning your Hold’em Graduate Certificate, rehearse risk-free at Smarter.Poker play-credit Club Arena tables first.',
    lingoSlugs: ['showdown', 'equity', 'outs', 'wet-board'],
    quickCheck: {
      prompt: 'In Pot-Limit Omaha (PLO), the final board is A♠ K♠ 9♠ 5♠ 2♦ (four spades on board). You hold Q♠ Q♥ J♣ T♦. What is your actual best legal 5-card hand?',
      options: [
        'A Straight using Q-J-T-9-K',
        'A Queen-high Spade Flush using Q♠ and the four spades on the board',
        'One Pair of Queens (Q♠ Q♥ from your hand + A♠ K♠ 9♠ from the board) - you do NOT have a flush because you must use EXACTLY 2 hole cards',
        'An Ace-high Flush playing four board spades',
      ],
      answerIndex: 2,
      feedback: 'In PLO you MUST use EXACTLY 2 of your 4 hole cards + 3 board cards. Since you only hold ONE spade (Q♠), you cannot make a 5-spade flush - your legal hand is simply One Pair of Queens (Q♠ Q♥ + A♠ K♠ 9♠)!',
    },
  },
});
