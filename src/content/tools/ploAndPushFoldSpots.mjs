/**
 * PLO MATCHUPS & SHORT-STACK PUSH/FOLD NASH SPOTS CONTENT BANK
 * ============================================================================
 * Pure isomorphic ESM data module powering:
 *   - /tools/plo-matchups/[slug] (12 canonical PLO4/PLO5/PLO6/PLO8 spots)
 *   - /tools/push-fold/[slug]    (12 canonical 5BB-20BB Nash Push/Fold spots)
 *
 * House style: Strict Title Case, zero em dashes, zero en dashes, SEO titles
 * <= 44 raw chars (no &), descriptions 125-156 chars.
 */

export const PLO_MATCHUP_SPOTS = Object.freeze([
  {
    slug: 'aakk-ds-vs-jt98-ds',
    title: 'PLO4 AAKKds Vs JT98ds Preflop Equity',
    description:
      'Compare PLO4 Double-Suited Aces And Kings (AAKKds) Versus A Live Double-Suited Rundown (JT98ds) With Preflop Equity, Suit Dominance, And SPR Strategy.',
    h1: 'PLO4 Matchup: AAKK Double-Suited Vs JT98 Double-Suited',
    variant: 'plo4',
    variantLabel: 'PLO4 (4-Card Omaha)',
    heroLabel: 'As Ah Ks Kh (AAKKds)',
    villainLabel: 'Jd Tc 9d 8c (JT98ds)',
    heroCards: ['As', 'Ah', 'Ks', 'Kh'],
    villainCards: ['Jd', 'Tc', '9d', '8c'],
    boardCards: [],
    heroEquityPct: 60.4,
    villainEquityPct: 39.2,
    tiePct: 0.4,
    equitySummary: 'AAKKds 60.4% Vs JT98ds 39.2% (0.4% Tie)',
    takeaways: [
      'AAKK Double-Suited Is The Highest-Equity Starting Hand In 4-Card PLO Because It Combines Top Set Potential, Double Nut Flush Draws, And Broadway Straight Coverage.',
      'Even Against The Number One Starting Hand In PLO4, A Clean Double-Suited Rundown Like JT98 Retains Nearly 40% Raw Equity When Suits Are Unblocked.',
      'At Low Stack-To-Pot Ratios (SPR Under 2.5), AAKKds Realizes Equity Easily By Getting All-In Preflop Or On Most Flops, Whereas JT98ds Prefers Deep Multiway Flops.',
    ],
    faqs: [
      {
        q: 'Why Does JT98 Double-Suited Still Have Nearly 40% Equity Against AAKK Double-Suited?',
        a: 'In Pot-Limit Omaha Every Player Must Use Exactly Two Hole Cards, So JT98ds Generates Thousands Of Two-Pair, Straight, And Flush Combinations That Crack Single-Pair Aces.',
      },
      {
        q: 'How Much Does Suit Domination Change AAKKds Versus JT98ds Equity?',
        a: 'When AAKKds Shares Both Suits With JT98ds, The Rundown Loses Both Flush Outs To Higher Nut Flushes And Its Preflop Equity Drops By Roughly Six To Eight Percentage Points.',
      },
      {
        q: 'Should You Always 4-Bet AAKK Double-Suited Preflop In PLO4?',
        a: 'Yes. 4-Betting AAKKds Builds A Low-SPR Pot Where Overpairs, Top Sets, And Nut Flush Redraws Realize Maximum Equity Against Connected Rundowns.',
      },
    ],
    relatedSlugs: ['aajj-ds-vs-kkqq-ds', 'kkqq-ds-vs-jt98-ds', 'top-plo4-starting-hands', 'plo4-double-suited-rundowns'],
  },
  {
    slug: 'aajj-ds-vs-kkqq-ds',
    title: 'PLO4 AAJJds Vs KKQQds Preflop Equity',
    description:
      'Analyze PLO4 AAJJ Double-Suited Against KKQQ Double-Suited With Exact Preflop Equity, Set-Over-Set Dynamics, Broadway Blocking, And 4-Bet Pot Strategy.',
    h1: 'PLO4 Matchup: AAJJ Double-Suited Vs KKQQ Double-Suited',
    variant: 'plo4',
    variantLabel: 'PLO4 (4-Card Omaha)',
    heroLabel: 'As Ah Js Jh (AAJJds)',
    villainLabel: 'Kd Kc Qd Qc (KKQQds)',
    heroCards: ['As', 'Ah', 'Js', 'Jh'],
    villainCards: ['Kd', 'Kc', 'Qd', 'Qc'],
    boardCards: [],
    heroEquityPct: 67.2,
    villainEquityPct: 32.1,
    tiePct: 0.7,
    equitySummary: 'AAJJds 67.2% Vs KKQQds 32.1% (0.7% Tie)',
    takeaways: [
      'AAJJds Dominates KKQQds Because Aces Beat Both Kings And Queens At Showdown While Jacks Block Crucial Broadway Straight Runouts For Villain.',
      'When Both Pairs Are Live And Unblocked On Suits, KKQQds Needs To Flop A King Or Queen Set Or Turn A Clean Flush To Overcome AAJJds.',
      'Avoid Cold-4-Betting Naked KKQQ Into Tight Early-Position 3-Bet Ranges Heavily Weighted Toward Double-Suited Aces.',
    ],
    faqs: [
      {
        q: 'Why Is AAJJds A Bigger Favorite Against KKQQds Than Against JT98ds?',
        a: 'Double-Paired Hands Like KKQQds Share Almost Zero Straight Connectivity Outside Broadway And Rely Heavily On Spiking A Set Against Pocket Aces.',
      },
      {
        q: 'Does Holding Double-Suited Suits Help KKQQds Against AAJJds?',
        a: 'Yes. Unblocked Double Suits Add Nearly Five Percent Equity To KKQQds, Though It Remains A Roughly Two-To-One Underdog Preflop.',
      },
      {
        q: 'Can KKQQds Profitably Call A 3-Bet In Position At 100BB Deep?',
        a: 'Yes. Calling In Position Lets KKQQds Realize Equity On King-High And Queen-High Flops While Avoiding Disastrous All-In 4-Bet Pots Against Aces.',
      },
    ],
    relatedSlugs: ['aakk-ds-vs-jt98-ds', 'aa98-ds-vs-kqj10-ds', 'kkqq-ds-vs-jt98-ds', 'top-plo4-starting-hands'],
  },
  {
    slug: 'aa98-ds-vs-kqj10-ds',
    title: 'PLO4 AA98ds Vs KQJTds Preflop Equity',
    description:
      'Break Down PLO4 AA98 Double-Suited Versus KQJT Double-Suited With Preflop Equity Split, Connected Side-Card Value, And Postflop Nut Straight Leverage.',
    h1: 'PLO4 Matchup: AA98 Double-Suited Vs KQJT Double-Suited',
    variant: 'plo4',
    variantLabel: 'PLO4 (4-Card Omaha)',
    heroLabel: 'As Ah 9s 8h (AA98ds)',
    villainLabel: 'Kd Qc Jd Tc (KQJTds)',
    heroCards: ['As', 'Ah', '9s', '8h'],
    villainCards: ['Kd', 'Qc', 'Jd', 'Tc'],
    boardCards: [],
    heroEquityPct: 58.6,
    villainEquityPct: 40.9,
    tiePct: 0.5,
    equitySummary: 'AA98ds 58.6% Vs KQJTds 40.9% (0.5% Tie)',
    takeaways: [
      'KQJT Double-Suited Is The Strongest Non-Paired Rundown In PLO4 Because Almost Every Straight It Flops Is The Nut Straight.',
      'AA98ds Gains Huge Synergy From Its Connected 9-8 Side Cards, Giving Hero Middle-Board Wraps And Blocking Villain Straight Cards On Ten-High And Jack-High Flops.',
      'In Deep-Stack 3-Bet Pots, KQJTds Over-Realizes Its 41% Raw Equity In Position Thanks To Nutted Two-Pair, Wrap, And Broadway Combo Draws.',
    ],
    faqs: [
      {
        q: 'Why Is KQJTds Stronger Than Low Double-Suited Rundowns Like 7654ds?',
        a: 'KQJTds Makes High Pairs, Top Two Pair, And Nut Broadway Straights Without Getting Dominated By Higher Straight Wraps On Coordinated Boards.',
      },
      {
        q: 'What Makes AA98ds Better Than Dry Aces Like AA72 Rainbow?',
        a: 'Double Suits Plus Connected Side Cards Give AA98ds Nut Flush Draws And Straight Redraws, Raising Equity Realization Dramatically On Wet Flops.',
      },
      {
        q: 'How Should Hero Play AA98ds On A Jack-Ten-Four Flop Out Of Position?',
        a: 'Check-Calling Or Controlling The Pot Preserves Equity Against KQJT Wraps Unless Hero Also Holds A Strong Nut Flush Draw Or Low SPR Commitment.',
      },
    ],
    relatedSlugs: ['aakk-ds-vs-jt98-ds', 'aajj-ds-vs-kkqq-ds', 'plo4-double-suited-rundowns', 'plo4-nut-wrap-outs-guide'],
  },
  {
    slug: 'kkqq-ds-vs-jt98-ds',
    title: 'PLO4 KKQQds Vs JT98ds Preflop Equity',
    description:
      'Study PLO4 KKQQ Double-Suited Versus JT98 Double-Suited With Exact Preflop Coin-Flip Equity, Top-Set Coverage, And Position-Driven Realization Tips.',
    h1: 'PLO4 Matchup: KKQQ Double-Suited Vs JT98 Double-Suited',
    variant: 'plo4',
    variantLabel: 'PLO4 (4-Card Omaha)',
    heroLabel: 'Ks Kh Qs Qh (KKQQds)',
    villainLabel: 'Jd Tc 9d 8c (JT98ds)',
    heroCards: ['Ks', 'Kh', 'Qs', 'Qh'],
    villainCards: ['Jd', 'Tc', '9d', '8c'],
    boardCards: [],
    heroEquityPct: 54.8,
    villainEquityPct: 44.8,
    tiePct: 0.4,
    equitySummary: 'KKQQds 54.8% Vs JT98ds 44.8% (0.4% Tie)',
    takeaways: [
      'Without Pocket Aces, Even Double-Suited KKQQ Is Only A Slight 55% To 45% Favorite Over A Clean Double-Suited Rundown Like JT98ds.',
      'JT98ds Frequently Flops 13-Out To 20-Out Straight Wraps That Become Favorites On The Flop Against Unimproved Overpairs.',
      'KKQQds Dominates King-High And Queen-High Flops While Holding Two Second-Nut Flush Draws That Crush Unpaired Lower Suits.',
    ],
    faqs: [
      {
        q: 'Why Is KKQQds So Close In Equity Against JT98ds?',
        a: 'Because KKQQds Has Only Two Distinct Ranks, It Rarely Flops Straight Draws And Relies On Overpairs, Sets, And Flushes Against JT98ds High Connectivity.',
      },
      {
        q: 'Which Hand Plays Better At 200BB Effective Stacks?',
        a: 'JT98ds Scales Better Deep-Stacked In Position Because It Can Flop Disguised Nut Straights And Monster Wraps That Win Huge Multi-Street Pots.',
      },
      {
        q: 'Should KKQQds 3-Bet Against A Button Open?',
        a: 'Yes. 3-Betting KKQQds Builds Value Against Dominated Broadways And Lowers The SPR So Overpairs And Sets Print EV Postflop.',
      },
    ],
    relatedSlugs: ['aakk-ds-vs-jt98-ds', 'aajj-ds-vs-kkqq-ds', 'plo4-double-suited-rundowns', 'top-plo4-starting-hands'],
  },
  {
    slug: 'top-plo4-starting-hands',
    title: 'Top PLO4 Starting Hands Ranking Guide',
    description:
      'Explore The Top PLO4 Starting Hand Tiers From AAKKds And AAJTds To Double-Suited Broadway Rundowns With Structural Synergy And Equity Rules.',
    h1: 'Top PLO4 Starting Hands: Structure, Tiers, And Synergy',
    variant: 'plo4',
    variantLabel: 'PLO4 (4-Card Omaha)',
    heroLabel: 'As Ah Ks Kh (Tier 1 Reference)',
    villainLabel: 'Qd Jc Td 9c (Tier 1 Rundown)',
    heroCards: ['As', 'Ah', 'Ks', 'Kh'],
    villainCards: ['Qd', 'Jc', 'Td', '9c'],
    boardCards: [],
    heroEquityPct: 62.1,
    villainEquityPct: 37.3,
    tiePct: 0.6,
    equitySummary: 'AAKKds 62.1% Vs QJT9ds 37.3% (0.6% Tie)',
    takeaways: [
      'All Top 10 PLO4 Starting Hands Combine Double-Suited Nut Flush Capability With Either Pocket Aces Or Four-Card High Connectivity.',
      'Four-Card Synergy Matters More Than Single High Cards: AAKKds, AAJTds, AAQQds, And KQJTds Crush Disconnected High-Card Holdings.',
      'Avoid Danglers And Tripled Ranks Such As AAAK Or Three-Of-A-Suit Monotone Hands That Block Your Own Set And Flush Outs.',
    ],
    faqs: [
      {
        q: 'What Is The Best Starting Hand In 4-Card Pot-Limit Omaha?',
        a: 'AAKK Double-Suited Is The Mathematical Number One Starting Hand In PLO4, Followed Closely By AAJTds, AAQQds, And AAT9ds.',
      },
      {
        q: 'Why Are Double-Suited Hands Worth So Much More Than Rainbow Hands?',
        a: 'Adding Two Live Flush Draws Increases Preflop Equity By Roughly Four To Eight Percent And Unlocks Profitable Semi-Bluffing And Turn Redraws.',
      },
      {
        q: 'Why Should Beginners Fold Three-Of-A-Kind Starting Hands Like KKK7?',
        a: 'Holding Trips In Hand Leaves Only One Remaining Out In The Deck To Make Quads And Destroys Connectivity Across Four-Card Combinations.',
      },
    ],
    relatedSlugs: ['aakk-ds-vs-jt98-ds', 'plo4-double-suited-rundowns', 'plo5-double-suited-aces', 'plo4-vs-plo5-equity-run-closer'],
  },
  {
    slug: 'plo4-double-suited-rundowns',
    title: 'PLO4 Double-Suited Rundowns Strategy',
    description:
      'Master PLO4 Double-Suited Rundowns Like JT98ds And T987ds With Exact Connectivity Rules, Top-Gap Versus Bottom-Gap Math, And Multiway Pot Play.',
    h1: 'PLO4 Double-Suited Rundowns: Connectivity And Playability',
    variant: 'plo4',
    variantLabel: 'PLO4 (4-Card Omaha)',
    heroLabel: 'Js Ts 9h 8h (JT98ds)',
    villainLabel: 'Ad Ac 7d 2c (Dry Aces)',
    heroCards: ['Js', 'Ts', '9h', '8h'],
    villainCards: ['Ad', 'Ac', '7d', '2c'],
    boardCards: [],
    heroEquityPct: 46.8,
    villainEquityPct: 52.8,
    tiePct: 0.4,
    equitySummary: 'JT98ds 46.8% Vs AA72r 52.8% (0.4% Tie)',
    takeaways: [
      'Clean Double-Suited Rundowns Like JT98ds Push Dry Rainbow Aces Nearly To A 50/50 Coin Flip Preflop And Dominate Postflop Playability.',
      'Bottom-Gap Rundowns (Such As JT97) Outperform Top-Gap Rundowns (Such As J987) Because They Make Far More Nut Straights Rather Than Second-Best Straights.',
      'Play Double-Suited Rundowns Aggressively In Position And In Multiway Pots Where Implied Odds On Nut Wraps Are Massive.',
    ],
    faqs: [
      {
        q: 'What Is A Rundown In Pot-Limit Omaha?',
        a: 'A Rundown Is Four Consecutive Unpaired Cards Such As KQJT, JT98, Or 8765 That Generate Maximum Straight And Wrap Equity Across Flop Textures.',
      },
      {
        q: 'Why Is A Bottom Gap Better Than A Top Gap In PLO Rundowns?',
        a: 'With A Bottom Gap Like JT97, Three High Connected Cards Sit Above The Gap So Your Straight Draws Frequently Complete The Nut End Of The Board.',
      },
      {
        q: 'Should You Call 3-Bets Out Of Position With Low Rainbow Rundowns?',
        a: 'No. Low Rainbow Rundowns Like 7654r Suffer Severe Reverse Implied Odds Out Of Position And Struggle To Realize Equity Without Flush Redraws.',
      },
    ],
    relatedSlugs: ['aakk-ds-vs-jt98-ds', 'plo4-nut-wrap-outs-guide', 'plo5-five-card-rundowns', 'top-plo4-starting-hands'],
  },
  {
    slug: 'plo4-nut-wrap-outs-guide',
    title: 'PLO4 Nut Wrap Outs Math And Equity',
    description:
      'Calculate Exact PLO4 Straight Wrap Outs (13, 16, 17, And 20 Outs) Using Omaha Two-Hole Rules Plus Live Flop Equity Against Top Set.',
    h1: 'PLO4 Nut Wrap Outs Guide: 13-Out, 16-Out, And 20-Out Draws',
    variant: 'plo4',
    variantLabel: 'PLO4 (4-Card Omaha)',
    heroLabel: 'Jd Tc 9h 6s On 8s 7d 2c (16-Out Wrap)',
    villainLabel: 'As Ah 8d 8c (Top Set)',
    heroCards: ['Jd', 'Tc', '9h', '6s'],
    villainCards: ['As', 'Ah', '8d', '8c'],
    boardCards: ['8s', '7d', '2c'],
    heroEquityPct: 48.2,
    villainEquityPct: 51.8,
    tiePct: 0.0,
    equitySummary: '16-Out Wrap 48.2% Vs Top Set 51.8% On 8s 7d 2c',
    takeaways: [
      'A 16-Out Omaha Wrap On A Rainbow Flop (Such As JT96 On 8-7-2) Hits A Straight On Turn Or River Over 55% Of The Time Against Unpaired Hands.',
      'Even Against Top Set (Which Holds Full-House Redraws On Paired Runouts), A Clean 16-Out Or 20-Out Nut Wrap Carries Nearly 50% Flop Equity.',
      'Always Separate Nut Wrap Outs From Non-Nut Outs: Wrapping Above The Two Connected Board Cards Produces Far Higher EV Than Wrapping Below Them.',
    ],
    faqs: [
      {
        q: 'How Many Outs Does A Full 20-Out Wrap Have In PLO4?',
        a: 'A 20-Out Wrap Uses Three Cards Above And One Below Two Connected Board Cards (Such As KQJT On 9-8-2 Rainbow) Giving Five Full Ranks Of Straight Outs.',
      },
      {
        q: 'Why Does A 16-Out Wrap Sometimes Trail Top Set On The Flop?',
        a: 'Top Set Already Has A Made Hand Plus Seven To Ten Full-House And Quads Outs On Turn And River, Keeping The Matchup Close To A Flip.',
      },
      {
        q: 'How Does Adding A Flush Draw Affect Nut Wrap Equity?',
        a: 'A Nut Wrap Combined With A Nut Flush Draw Jumps Above 65% Flop Equity Against Top Set And Becomes A Mandatory Stack-Off Hand.',
      },
    ],
    relatedSlugs: ['plo4-double-suited-rundowns', 'aa98-ds-vs-kqj10-ds', 'plo5-five-card-rundowns', 'plo6-nut-flush-blockers'],
  },
  {
    slug: 'plo5-double-suited-aces',
    title: 'PLO5 Double-Suited Aces Equity Guide',
    description:
      'Evaluate PLO5 Double-Suited Aces Against Five-Card Rundowns With Tighter Equity Gaps, Nut-Redraw Requirements, And 5-Card Omaha Preflop Strategy.',
    h1: 'PLO5 Matchup: Double-Suited Aces Vs Five-Card Rundown',
    variant: 'plo5',
    variantLabel: 'PLO5 (5-Card Omaha)',
    heroLabel: 'As Ah Ks Qh Jc (AAKQJds)',
    villainLabel: 'Td 9d 8c 7c 6s (T9876ds)',
    heroCards: ['As', 'Ah', 'Ks', 'Qh', 'Jc'],
    villainCards: ['Td', '9d', '8c', '7c', '6s'],
    boardCards: [],
    heroEquityPct: 57.1,
    villainEquityPct: 42.4,
    tiePct: 0.5,
    equitySummary: 'AAKQJds 57.1% Vs T9876ds 42.4% (0.5% Tie)',
    takeaways: [
      'In 5-Card PLO Every Player Holds Ten Distinct Two-Card Combinations Instead Of Six, Compressing Preflop Equities Closer To 50/50.',
      'Naked Aces Without Double Suits Or Connected Side Cards Collapse In Value In PLO5 And Must Not Blindly Stack Off Deep-Stacked.',
      'Premium PLO5 Aces Pair Pocket Aces With Double Nut Suits And Broadway Connectivity (Such As AAKQJds Or AAQJTds) To Keep Nut Redraws Live.',
    ],
    faqs: [
      {
        q: 'How Many Two-Card Combinations Does A 5-Card PLO5 Hand Make?',
        a: 'A 5-Card Omaha Hand Produces 10 Two-Card Combinations Compared To 6 In PLO4, Dramatically Increasing Flopped Sets, Wraps, And Nut Flushes.',
      },
      {
        q: 'Should You Play Dry Single-Suited Aces For Stacks At 150BB In PLO5?',
        a: 'No. At Deep Stacks In PLO5, Dry Aces Struggle Against 5-Card Rundowns And Double-Suited High Pairs That Frequently Flop Nut Draws.',
      },
      {
        q: 'Why Are Nut Flush Redraws Mandatory In PLO5?',
        a: 'With 20% More Hole Cards Dealt Around The Table, Non-Nut Flushes Run Into The Nut Flush Far More Often Than In 4-Card PLO.',
      },
    ],
    relatedSlugs: ['plo5-five-card-rundowns', 'plo4-vs-plo5-equity-run-closer', 'top-plo4-starting-hands', 'plo6-nut-flush-blockers'],
  },
  {
    slug: 'plo5-five-card-rundowns',
    title: 'PLO5 Five-Card Rundowns Equity Guide',
    description:
      'Analyze PLO5 Five-Card Double-Suited Rundowns Against Aces And Sets With Exact 10-Combo Synergy, Multiway Nut Equity, And Flop Dominance.',
    h1: 'PLO5 Strategy: Five-Card Double-Suited Rundowns',
    variant: 'plo5',
    variantLabel: 'PLO5 (5-Card Omaha)',
    heroLabel: 'Ks Qs Jh Th 9d (KQJT9ds)',
    villainLabel: 'Ad Ac 8c 5s 2h (Dry PLO5 Aces)',
    heroCards: ['Ks', 'Qs', 'Jh', 'Th', '9d'],
    villainCards: ['Ad', 'Ac', '8c', '5s', '2h'],
    boardCards: [],
    heroEquityPct: 51.4,
    villainEquityPct: 48.2,
    tiePct: 0.4,
    equitySummary: 'KQJT9ds 51.4% Vs Dry Aces 48.2% (0.4% Tie)',
    takeaways: [
      'A High Five-Card Double-Suited Rundown Like KQJT9ds Actually Becomes A Preflop Favorite Against Unconnected Single-Suited Aces In PLO5.',
      'Five Consecutive High Cards Create Massive 17-Out To 20-Out Nut Wraps On Virtually Every Ten-High, Jack-High, Or Queen-High Flop.',
      'Beware Low Five-Card Rundowns Without Ace-High Suits In Multiway PLO5 Pots Because Second-Best Flushes And Bottom Straights Lose Big Stacks.',
    ],
    faqs: [
      {
        q: 'Can A Five-Card Rundown Beat Pocket Aces Preflop In PLO5?',
        a: 'Yes. High Double-Suited Five-Card Rundowns Like KQJT9ds Frequently Hold Over 51% Preflop Equity Against Dry Or Disconnected Pocket Aces.',
      },
      {
        q: 'What Is The Biggest Leak With Five-Card Rundowns In PLO5?',
        a: 'Overplaying Low Flushes And Bottom-End Straights In Multiway Pots Where Opponents Almost Always Hold Nut Redraws.',
      },
      {
        q: 'Which Positions Maximize Profit With Five-Card Rundowns?',
        a: 'Cutoff And Button Maximize EV Because Acting Last Lets You Realize Massive Wrap Equity And Pressure Capped Single-Pair Ranges.',
      },
    ],
    relatedSlugs: ['plo5-double-suited-aces', 'plo4-vs-plo5-equity-run-closer', 'plo4-double-suited-rundowns', 'plo4-nut-wrap-outs-guide'],
  },
  {
    slug: 'plo6-nut-flush-blockers',
    title: 'PLO6 Nut Flush Blockers Strategy Guide',
    description:
      'Learn PLO6 Nut Flush Blocker Math With 15 Two-Card Combos Per Hand, Ace-Of-Suit River Leverage, And Multiway Nut-Only Discipline.',
    h1: 'PLO6 Strategy: Nut Flush Blockers And 15-Combo Discipline',
    variant: 'plo6',
    variantLabel: 'PLO6 (6-Card Omaha)',
    heroLabel: 'As Ks Qh Jh Td 9c On 8s 6s 2d',
    villainLabel: 'Kd Kh Qd Qc 7c 5h (Overpairs)',
    heroCards: ['As', 'Ks', 'Qh', 'Jh', 'Td', '9c'],
    villainCards: ['Kd', 'Kh', 'Qd', 'Qc', '7c', '5h'],
    boardCards: ['8s', '6s', '2d'],
    heroEquityPct: 54.6,
    villainEquityPct: 45.4,
    tiePct: 0.0,
    equitySummary: 'Nut Flush Draw + Blockers 54.6% Vs Overpairs 45.4%',
    takeaways: [
      'Each 6-Card PLO6 Hand Forms 15 Two-Card Combinations, Making The Nut Flush And Nut Full House The Baseline Winning Hand In Big Pots.',
      'Holding The Ace Of The Board Flush Suit Removes Every Opponent Nut Flush Combination And Turns Marginal Holdings Into Profitable River Bluff Candidates.',
      'Never Stack Off Deep-Stacked With A Non-Nut Flush Or Unpaired Top Two Pair In 6-Card Omaha.',
    ],
    faqs: [
      {
        q: 'How Many Two-Card Combinations Exist In A Single PLO6 Hand?',
        a: 'A 6-Card Omaha Hand Creates 15 Distinct Two-Card Combinations, Which Is 2.5 Times More Than Standard 4-Card PLO.',
      },
      {
        q: 'Why Is The Nut Flush Blocker So Valuable In PLO6?',
        a: 'Because Players Rarely Call Pot-Sized River Bets On Three-Flush Boards Without The Nut Flush, Holding The Ace Of That Suit Creates Extreme Fold Equity.',
      },
      {
        q: 'Should You Play Low Pairs Without Ace-High Suits In PLO6?',
        a: 'No. Low Pairs And Small Non-Nut Suits Suffer Catastrophic Reverse Implied Odds In 6-Card Omaha.',
      },
    ],
    relatedSlugs: ['plo5-double-suited-aces', 'plo5-five-card-rundowns', 'plo4-vs-plo5-equity-run-closer', 'plo4-nut-wrap-outs-guide'],
  },
  {
    slug: 'plo8-a234-scoop-hands',
    title: 'PLO8 A234 Scoop Hands Equity Guide',
    description:
      'Master PLO8 (Omaha Hi-Lo 8-Or-Better) A234 Double-Suited Scoop Hands With Quartering Protection, Low Eligibility, And Wheel-Straight Equity.',
    h1: 'PLO8 Hi-Lo Strategy: A234 Double-Suited Scoop Power',
    variant: 'plo8',
    variantLabel: 'PLO8 (Omaha Hi-Lo)',
    heroLabel: 'As 2s 3h 4h On 8d 5c 7s (Scoop Hand)',
    villainLabel: 'Kd Kh Qd Qc (High-Only Hand)',
    heroCards: ['As', '2s', '3h', '4h'],
    villainCards: ['Kd', 'Kh', 'Qd', 'Qc'],
    boardCards: ['8d', '5c', '7s'],
    heroEquityPct: 76.5,
    villainEquityPct: 23.5,
    tiePct: 0.0,
    equitySummary: 'A234ds Scoop Hand 76.5% Vs High-Only KKQQ 23.5%',
    takeaways: [
      'A234 Double-Suited Is A Monster In Omaha Hi-Lo Because It Combines Nut Low Protection (Counterfeit Backup With 3 And 4), Wheel Straights, And Two Nut-Or-High Flush Draws.',
      'Holding Backup Low Cards (3 And 4 Alongside A-2) Prevents Getting Counterfeited On Ace Or Deuce Turn Cards And Saves You From Being Quartered.',
      'High-Only Hands Like KKQQ Without Low Eligibility Face Severe Free-Roll Risk On Low Boards Where They Can Only Win Half The Pot At Best.',
    ],
    faqs: [
      {
        q: 'What Does Getting Quartered Mean In PLO8?',
        a: 'Getting Quartered Happens When You Tie For The Low Half Of The Pot With Another Player While Losing The High Half, Leaving You With Only 25% Of The Total Pot.',
      },
      {
        q: 'Why Is A234ds Stronger Than A2KK Rainbow In Omaha Hi-Lo?',
        a: 'A234ds Has Counterfeit Protection For The Nut Low, Live Wheel Straight Outs, And Double Flush Potential To Scoop Both Halves Of The Pot.',
      },
      {
        q: 'What Qualifies For A Low Hand In PLO8?',
        a: 'Five Unpaired Cards Ranked Eight Or Lower Using Exactly Two Hole Cards And Three Board Cards, With A-2-3-4-5 Being The Best Possible Nut Low.',
      },
    ],
    relatedSlugs: ['top-plo4-starting-hands', 'aakk-ds-vs-jt98-ds', 'plo4-double-suited-rundowns', 'plo4-vs-plo5-equity-run-closer'],
  },
  {
    slug: 'plo4-vs-plo5-equity-run-closer',
    title: 'PLO4 Vs PLO5 Why Equities Run Closer',
    description:
      'Understand Why Preflop Equities Run Closer In PLO5 Than PLO4 With Exact 6-Combo Versus 10-Combo Math, Variance Shifts, And Nut-Redraw Adjustments.',
    h1: 'PLO4 Vs PLO5: Why Preflop Equities Run Closer In 5-Card Omaha',
    variant: 'plo5',
    variantLabel: 'PLO5 Vs PLO4 Comparison',
    heroLabel: 'As Ah Kd Qd Jc (PLO5 Aces)',
    villainLabel: 'Ts 9s 8h 7h 6d (PLO5 Rundown)',
    heroCards: ['As', 'Ah', 'Kd', 'Qd', 'Jc'],
    villainCards: ['Ts', '9s', '8h', '7h', '6d'],
    boardCards: [],
    heroEquityPct: 55.3,
    villainEquityPct: 44.2,
    tiePct: 0.5,
    equitySummary: 'PLO5 Aces 55.3% Vs 5-Card Rundown 44.2% (0.5% Tie)',
    takeaways: [
      'Moving From 4 Cards To 5 Cards Expands Each Hand From 6 Two-Card Combos To 10 Two-Card Combos, A 67% Surge In Board-Connection Density.',
      'Because Both Players Connect Heavily With Most Flops, Raw Preflop Edges Shrink From 65/35 In PLO4 Down Toward 55/45 In PLO5.',
      'Winning PLO5 Players Shift Focus From Preflop High-Pair Dominance To Postflop Nut Advantage, Nut Flush Blockers, And Multi-Street Pot Control.',
    ],
    faqs: [
      {
        q: 'Why Do Pocket Aces Win Less Often In PLO5 Than In PLO4?',
        a: 'Every Opponent Holds 10 Two-Card Combinations Instead Of 6, Meaning Opponents Flop Sets, Two Pair, Wraps, And Flushes Far More Frequently.',
      },
      {
        q: 'Is Bankroll Variance Higher In PLO5 Than In PLO4?',
        a: 'Yes. Closer Equities And Larger Multiway Pots Increase Standard Deviation In PLO5, Requiring Deeper Bankroll Cushions Than PLO4 Or NLH.',
      },
      {
        q: 'What Skill Edge Matters Most When Transitioning From PLO4 To PLO5?',
        a: 'Disciplined Folding Of Non-Nut Flushes And Second-Best Sets On Wet Boards Separates Winning PLO5 Regulars From Break-Even Players.',
      },
    ],
    relatedSlugs: ['plo5-double-suited-aces', 'plo5-five-card-rundowns', 'top-plo4-starting-hands', 'plo6-nut-flush-blockers'],
  },
]);

export const PUSH_FOLD_SPOTS = Object.freeze([
  {
    slug: '5bb-btn-push-fold',
    title: '5BB BTN Push Fold Nash Chart Guide',
    description:
      '5BB Button (BTN) Nash Push/Fold Chart With Big Blind Ante: Shove Frequencies, Exact Hand Ranges, BB Call Thresholds, And ICM Or PKO Adjustments.',
    h1: '5BB Button (BTN) Push/Fold Nash Equilibrium Chart',
    stackBb: 5,
    position: 'BTN',
    anteModel: '12.5% Big Blind Ante (1BB BBA)',
    shovePct: '74.8%',
    shoveRange: '22+, A2s+, K2s+, Q2s+, J2s+, T4s+, 95s+, 85s+, 75s+, 64s+, 54s, A2o+, K2o+, Q5o+, J7o+, T7o+, 97o+, 87o',
    bbCallPct: '56.4%',
    bbCallRange: '22+, A2s+, K2s+, Q2s+, J4s+, T6s+, 97s+, 87s, A2o+, K2o+, Q5o+, J8o+, T8o+',
    icmAdjustment: 'On A Tight Bubble Or Steep Final Table Pay Jump, Trim The Weakest Offsuit Connectors (87o, 97o, Q5o) And Shove Closer To 62% To 66%.',
    pkoAdjustment: 'If Both Blinds Cover You In A PKO, Blinds Call Much Wider For Your Bounty, So Tighten Weak Fold-Equity Hands And Favor High-Card Equity (K7o, Q9o).',
    takeaways: [
      'At 5BB Effective With A 1BB Big Blind Ante, The Starting Pot Contains 2.5BB Dead Money, Allowing The Button To Shove Nearly Three-Quarters Of All Hands.',
      'Never Open-Raise To 2BB And Fold At 5BB Effective Because Committing 40% Of Your Stack Destroys Fold Equity And Traps You Against Shoves.',
      'Big Blind Gets Better Than 2.1-To-1 Pot Odds And Must Defend Over Half Of All Starting Hands In Chip EV.',
    ],
    faqs: [
      {
        q: 'Why Is The 5BB Button Shove Range So Wide With Big Blind Antes?',
        a: 'With 2.5BB Already In The Pot Before Action Reaches The Button, Stealing The Blinds And Ante Immediately Adds 50% To Your Remaining Stack.',
      },
      {
        q: 'Should You Ever Limp From The Button At 5BB Effective?',
        a: 'In Standard Multi-Table Tournaments, Pure Push/Fold Keeps Strategy Unexploitable And Maximizes Fold Equity Against Both Blinds.',
      },
      {
        q: 'How Does A High Bubble Factor Change 5BB BTN Shoving?',
        a: 'High Bubble Factors Penalize Bustouts, Shifting Bottom Offsuit Hands Into Folds While Keeping High-Card Blockers And Pocket Pairs Profitable.',
      },
    ],
    relatedSlugs: ['8bb-btn-push-fold', '10bb-btn-push-fold', '10bb-sb-vs-bb-push-fold', '10bb-bubble-icm-push-fold'],
  },
  {
    slug: '8bb-btn-push-fold',
    title: '8BB BTN Push Fold Nash Chart Guide',
    description:
      '8BB Button (BTN) Nash Push/Fold Chart With Big Blind Ante: Optimal Shove Percentage, BB Calling Range, And ICM Or PKO Bounty Strategy.',
    h1: '8BB Button (BTN) Push/Fold Nash Equilibrium Chart',
    stackBb: 8,
    position: 'BTN',
    anteModel: '12.5% Big Blind Ante (1BB BBA)',
    shovePct: '56.2%',
    shoveRange: '22+, A2s+, K2s+, Q2s+, J5s+, T6s+, 96s+, 86s+, 75s+, 65s, 54s, A2o+, K4o+, Q8o+, J8o+, T8o+, 98o',
    bbCallPct: '39.6%',
    bbCallRange: '22+, A2s+, K4s+, Q8s+, J8s+, T8s+, 98s, A2o+, K8o+, Q9o+, JTo',
    icmAdjustment: 'Near Money Bubbles Where Big Blind Covers You, Tighten To Roughly 44% By Cutting Bottom Offsuit Broadways And Weak Suited Connectors.',
    pkoAdjustment: 'When Covering Both Blinds In A PKO, Expand Shoves Above 62% Because You Realize Immediate Cash Bounty Equity On Knockouts.',
    takeaways: [
      '8BB Is The Classic Tournament Jamming Zone Where Pure All-In Shoving Outperforms Min-Raising Against Capable Blind Defenders.',
      'Suited Broadways And Suited Connectors Perform Strongly At 8BB Because They Retain Playable 35% To 40% Equity Even When Called By Ace-High.',
      'Against Tight Recreationals In The Blinds Who Under-Call By 10% Or More, Exploitative Button Shoves Can Profitably Approach 70%.',
    ],
    faqs: [
      {
        q: 'What Percentage Of Hands Should You Shove From BTN With 8BB?',
        a: 'In Chip EV With A 1BB Big Blind Ante, Optimal Nash Shoving From The Button At 8BB Is Approximately 56% Of Starting Hands.',
      },
      {
        q: 'What Is The Weakest Ace Big Blind Calls Against An 8BB BTN Shove?',
        a: 'In Chip EV, Big Blind Profitably Calls All Suited Aces And Virtually All Offsuit Aces (A2o+) Because BTN Jams A Very Wide Range.',
      },
      {
        q: 'Should You Min-Raise Aces Or Kings At 8BB From The Button?',
        a: 'Mixing Small Min-Raises With Premium Traps Can Work Against Aggressive 3-Bet Shovers, Though A Pure Jam Strategy Remains Very Close To Optimal.',
      },
    ],
    relatedSlugs: ['5bb-btn-push-fold', '10bb-btn-push-fold', '12bb-btn-push-fold', '8bb-utg-push-fold'],
  },
  {
    slug: '10bb-btn-push-fold',
    title: '10BB BTN Push Fold Nash Chart Guide',
    description:
      '10BB Button (BTN) Nash Push/Fold Chart With Big Blind Ante: 46.5% Shove Range, 31.8% BB Call Threshold, ICM Risk Premium, And PKO Adjustments.',
    h1: '10BB Button (BTN) Push/Fold Nash Equilibrium Chart',
    stackBb: 10,
    position: 'BTN',
    anteModel: '12.5% Big Blind Ante (1BB BBA)',
    shovePct: '46.5%',
    shoveRange: '22+, A2s+, K2s+, Q5s+, J7s+, T7s+, 97s+, 86s+, 76s, 65s, A2o+, K7o+, Q9o+, J9o+, T9o',
    bbCallPct: '31.8%',
    bbCallRange: '22+, A2s+, K7s+, Q9s+, J9s+, T9s, A3o+, K9o+, QTo+',
    icmAdjustment: 'With A 1.4x Bubble Factor On A Final Table Pay Jump, Cut Shoves Down To Roughly 35% Focusing On High-Card Blockers (Ax, Kx) And Pairs.',
    pkoAdjustment: 'When Both Blinds Cover You With A 1.5x Bounty On Your Head, Drop Marginal Suited Gappers And Shift Toward High-Equity Offsuit Aces And Kings.',
    takeaways: [
      '10BB From The Button Is The Most Frequently Studied MTT Push/Fold Benchmark, Balancing 2.5BB Dead Money Against Meaningful 10BB Stack Preservation.',
      'Notice How All Pocket Pairs (22+) And All Aces (A2o+) Remain Clear Profitable Shoves In Chip EV At 10BB.',
      'When Both Blinds Are Short (Under 12BB), Fold Equity Remains Strong; When A Deep-Stack Bully Sits In Big Blind, Tighten Weak Offsuit Holdings.',
    ],
    faqs: [
      {
        q: 'Is 10BB Too Deep To Open-Shove From The Button?',
        a: 'No. With Big Blind Antes Active, Open-Shoving 10BB From The Button Captures Maximum Fold Equity Without Giving Big Blind Cheap Realization.',
      },
      {
        q: 'Should You Call A 10BB BTN Shove With Pocket Twos In The Big Blind?',
        a: 'In Chip EV, Yes. Pocket Twos Have Strong Equity Against A 46% Shove Range And Profitably Call Getting Pot Odds With The Ante.',
      },
      {
        q: 'How Does ICM Change 10BB Button Shoving Ranges?',
        a: 'ICM Penalizes Busting Out More Than Doubling Up Helps, Trimming Bottom Offsuit Hands While Preserving Ax Blockers That Reduce Villain Calling Combos.',
      },
    ],
    relatedSlugs: ['8bb-btn-push-fold', '12bb-btn-push-fold', '10bb-co-push-fold', '10bb-bubble-icm-push-fold'],
  },
  {
    slug: '12bb-btn-push-fold',
    title: '12BB BTN Push Fold Nash Chart Guide',
    description:
      '12BB Button (BTN) Nash Push/Fold Chart With Big Blind Ante: Shove Percentage, Min-Raise Transition Hands, BB Call Range, And ICM Strategy.',
    h1: '12BB Button (BTN) Push/Fold Nash Equilibrium Chart',
    stackBb: 12,
    position: 'BTN',
    anteModel: '12.5% Big Blind Ante (1BB BBA)',
    shovePct: '39.4%',
    shoveRange: '22+, A2s+, K4s+, Q7s+, J8s+, T8s+, 97s+, 87s, 76s, A2o+, K9o+, QTo+, JTo',
    bbCallPct: '26.5%',
    bbCallRange: '33+, A2s+, K9s+, QTs+, JTs, A5o+, KTo+, QJo',
    icmAdjustment: 'Under Heavy ICM Pressure At 12BB, Introducing A 2BB Min-Raise Strategy With Fold-Able Trash And Premium Traps Outperforms Pure Jamming.',
    pkoAdjustment: 'When You Cover Both Blinds In A PKO, Pure Jamming Medium Pairs (22-77) And Weak Aces Maximizes Bounty Realization Without Facing Tricky Flops.',
    takeaways: [
      'At 12BB Effective, Button Sits Right On The Boundary Between Pure Push/Fold And Mixed Min-Raise/All-In Tournament Strategy.',
      'Medium Pocket Pairs (22-77) And Weak Offsuit Aces (A2o-A8o) Prefer Pure Open-Shoving To Deny Equity From Big Blind Overcards.',
      'Suited Broadways And Top Pairs Can Mix 2BB Min-Raises To Induce Light 3-Bet Jams From Aggressive Blinds.',
    ],
    faqs: [
      {
        q: 'Which Hands Prefer Shoving Over Min-Raising At 12BB BTN?',
        a: 'Small Pocket Pairs (22-66) And Weak Aces (A2o-A7o) Gain The Most From Open-Shoving Because They Hate Seeing Flops Or Folding To A 3-Bet.',
      },
      {
        q: 'What Hands Does Big Blind Call Against A 12BB BTN Shove?',
        a: 'Big Blind Defends Roughly The Top 26% Of Hands Including 33+, All Suited Aces, A5o+, K9s+, KTo+, And Suited Broadways.',
      },
      {
        q: 'How Should You Adjust If Small Blind Is A 6BB Short Stack?',
        a: 'Respect Small Blind Tighter ICM Awareness Or Wider Desperation Calls And Shift Toward High-Card Equity Over Pure Fold-Equity Bluff Jams.',
      },
    ],
    relatedSlugs: ['10bb-btn-push-fold', '15bb-btn-push-fold', '12bb-hj-push-fold', '10bb-bubble-icm-push-fold'],
  },
  {
    slug: '15bb-btn-push-fold',
    title: '15BB BTN Push Fold Nash Chart Guide',
    description:
      '15BB Button (BTN) Push/Fold And Min-Raise Nash Guide: Optimal Shove Thresholds, BB Defense Range, And Tournament Stack Preservation Math.',
    h1: '15BB Button (BTN) Push/Fold Nash Equilibrium Chart',
    stackBb: 15,
    position: 'BTN',
    anteModel: '12.5% Big Blind Ante (1BB BBA)',
    shovePct: '31.6%',
    shoveRange: '22+, A2s+, K6s+, Q8s+, J8s+, T8s+, 98s, 87s, A4o+, KTo+, QJo',
    bbCallPct: '21.4%',
    bbCallRange: '44+, A4s+, KTs+, QJs, A8o+, KJo+',
    icmAdjustment: 'At 15BB On A Final Table Or Bubble, Replace Most Open-Shoves With 2BB Min-Raises So You Retain Postflop Flexibility And Preserve ICM Life.',
    pkoAdjustment: 'If Both Blinds Are Short Stacks Covered By You, Jamming 15BB Remains High EV To Lock Up Immediate Bounty Knockouts.',
    takeaways: [
      'Risking 15BB To Win 2.5BB Demands Tighter Pure-Shove Ranges Around 31% Of Hands, Centered On Pocket Pairs, Aces, And Suited Broadways.',
      'Modern MTT GTO Strategy At 15BB Combines A 2BB Open-Raise Range (Roughly 45%) With Selective All-In Jams For Vulnerable Pairs Like 22-66.',
      'Big Blind Tightens Calling Thresholds Sharply To Roughly 21%, Folding Weak Offsuit Aces (A2o-A7o) And Low Suited Kings.',
    ],
    faqs: [
      {
        q: 'Should You Still Open-Shove 15BB From The Button?',
        a: 'Pure Shoving Still Has Positive EV With Medium Pairs And Vulnerable Aces, Though Mixing 2BB Min-Raises Increases Overall Expected Value At 15BB.',
      },
      {
        q: 'Why Does Big Blind Fold A7o Against A 15BB Button Jam?',
        a: 'Risking 14BB More To Call Into A 31% Range Leaves Weak Offsuit Aces Dominated Too Often By Stronger Aces And Pocket Pairs.',
      },
      {
        q: 'When Is Pure 15BB Shoving Better Than Min-Raising?',
        a: 'Against Over-Aggressive Blind Players Who 3-Bet Shove Relentlessly Over Button Min-Raises, Pure Jamming Protects Vulnerable Equity.',
      },
    ],
    relatedSlugs: ['12bb-btn-push-fold', '20bb-btn-push-fold', '15bb-sb-vs-bb-push-fold', '10bb-btn-push-fold'],
  },
  {
    slug: '20bb-btn-push-fold',
    title: '20BB BTN Push Fold Nash Chart Guide',
    description:
      '20BB Button (BTN) Push/Fold Baseline Versus Min-Raise Strategy: Exact Nash Shove Caps, BB Call Thresholds, And Re-Shove Stack Math.',
    h1: '20BB Button (BTN) Push/Fold Nash Baseline Chart',
    stackBb: 20,
    position: 'BTN',
    anteModel: '12.5% Big Blind Ante (1BB BBA)',
    shovePct: '22.8%',
    shoveRange: '22+, A2s+, K9s+, QTs+, JTs, A8o+, KJo+, QJo',
    bbCallPct: '15.2%',
    bbCallRange: '66+, A8s+, KQs, ATo+, KQo',
    icmAdjustment: 'Never Pure Open-Shove 20BB Under Heavy ICM; Use A 2BB Min-Raise Strategy With Defined Call-Off And Raise-Fold Ranges.',
    pkoAdjustment: 'Only Open-Jam 20BB In A PKO When Both Blinds Hold Massive Bounties And Effective Stacks Against Them Are Closer To 10BB To 14BB.',
    takeaways: [
      'At 20BB Effective, Pure Open-Shoving Risks Too Many Chips For 2.5BB Dead Money, Compressing The Pure Nash Shove Range Down To Roughly 23%.',
      'At This Stack Depth, A 2BB Min-Raise Opens Twice As Many Hands Profitably While Keeping Re-Steal Defense Manageable.',
      'Knowing The 20BB Nash Baseline Remains Vital For Calling 20BB Re-Shoves And Judging Effective Stack Commits Against Short Blinds.',
    ],
    faqs: [
      {
        q: 'Why Do Pro Tournament Players Min-Raise Instead Of Jamming 20BB?',
        a: 'Min-Raising Risks Only 2BB To Win 2.5BB, Letting You Play 45% To 55% Of Hands Profitably And Realize Positional Edge Postflop.',
      },
      {
        q: 'What Hands Can Call A 20BB Open-Shove From The Button?',
        a: 'Big Blind Defends Only The Top 15% Of Hands (66+, A8s+, ATo+, KQs, KQo) Because The Risk-To-Reward Ratio Is Steep.',
      },
      {
        q: 'When Is A 20BB Shove Ever Correct In Modern Tournaments?',
        a: 'Usually As A 3-Bet Re-Jam Over An Early Or Middle Position Open-Raise Rather Than As A First-In Open Shove.',
      },
    ],
    relatedSlugs: ['15bb-btn-push-fold', '12bb-btn-push-fold', '15bb-sb-vs-bb-push-fold', '10bb-bubble-icm-push-fold'],
  },
  {
    slug: '10bb-sb-vs-bb-push-fold',
    title: '10BB SB Vs BB Push Fold Nash Chart',
    description:
      '10BB Small Blind (SB) Vs Big Blind (BB) Nash Push/Fold Chart With Big Blind Ante: 63.2% SB Jam Range, 41.5% BB Call Range, And ICM Tips.',
    h1: '10BB Small Blind Vs Big Blind (SB Vs BB) Push/Fold Chart',
    stackBb: 10,
    position: 'SB Vs BB',
    anteModel: '12.5% Big Blind Ante (1BB BBA)',
    shovePct: '63.2%',
    shoveRange: '22+, A2s+, K2s+, Q2s+, J2s+, T4s+, 95s+, 85s+, 75s+, 64s+, 54s, A2o+, K2o+, Q4o+, J7o+, T7o+, 97o+, 87o',
    bbCallPct: '41.5%',
    bbCallRange: '22+, A2s+, K2s+, Q7s+, J8s+, T8s+, 98s, A2o+, K6o+, Q9o+, JTo',
    icmAdjustment: 'When SB Covers BB On A Final Table Bubble, SB Can Shove Even Wider (Above 75%) Because BB Faces Extreme Risk Premium To Call Off.',
    pkoAdjustment: 'When BB Covers SB In A PKO, BB Calls Off Much Wider (Over 55%) For The Bounty, Forcing SB To Tighten Weak Offsuit Steals.',
    takeaways: [
      'With Only One Player Left To Act And 0.5BB Already Invested, 10BB SB Versus BB Permits Shoving Over 63% Of All Starting Hands.',
      'Mixing A Small-Blind Limp Strategy Alongside Shoves Lets You Trap Premium Pairs While Playing Weak Suited Hands Cheaply.',
      'Big Blind Must Defend Every Pocket Pair, Every Ace, And Most Kings To Prevent Small Blind From Printing Automatic Profit With Any Two Cards.',
    ],
    faqs: [
      {
        q: 'Why Can Small Blind Shove Wider At 10BB Than The Button?',
        a: 'Small Blind Only Needs To Get Through One Player Instead Of Two And Already Has Half A Big Blind Committed In The Pot.',
      },
      {
        q: 'Should Small Blind Ever Limp At 10BB Effective?',
        a: 'Yes. Solver-Approved 10BB SB Strategies Mix Limps With Both Traps (AA, KK) And Playable Low Hands While Shoving Medium Equity Hands.',
      },
      {
        q: 'How Does Covering Big Blind Under ICM Change SB Shoving?',
        a: 'When SB Covers BB On A Pay Jump, BB Must Fold Many Medium Aces And Low Pairs, Allowing SB To Jam Profitably With Nearly Any Two Cards.',
      },
    ],
    relatedSlugs: ['15bb-sb-vs-bb-push-fold', '10bb-btn-push-fold', '5bb-btn-push-fold', '10bb-bubble-icm-push-fold'],
  },
  {
    slug: '15bb-sb-vs-bb-push-fold',
    title: '15BB SB Vs BB Push Fold Nash Chart',
    description:
      '15BB Small Blind Vs Big Blind Push/Fold Nash Chart With Big Blind Ante: Shove Range, BB Call Threshold, Limp-Jam Splits, And ICM Strategy.',
    h1: '15BB Small Blind Vs Big Blind (SB Vs BB) Push/Fold Chart',
    stackBb: 15,
    position: 'SB Vs BB',
    anteModel: '12.5% Big Blind Ante (1BB BBA)',
    shovePct: '44.2%',
    shoveRange: '22+, A2s+, K2s+, Q6s+, J7s+, T7s+, 97s+, 86s+, 76s, 65s, A2o+, K7o+, Q9o+, J9o+, T9o',
    bbCallPct: '28.9%',
    bbCallRange: '22+, A2s+, K8s+, Q9s+, JTs, A4o+, K9o+, QTo+',
    icmAdjustment: 'When Covered By BB On A Bubble, Shift 15BB SB Play Heavily Toward Limping Rather Than Risking Tournament Life With Marginal Jams.',
    pkoAdjustment: 'When Covering BB In A PKO, Expand SB Jams With Broadways And Mid Pairs To Realize Immediate Bounty Equity Against Short BB.',
    takeaways: [
      'Pure Nash Shoving At 15BB SB Versus BB Covers Roughly 44% Of Hands, Including Every Pair, Every Ace, And Connected Suited Cards.',
      'In Practice, Splitting 15BB SB Into Limps (About 55% Of Hands) And Targeted Shoves (Small Pairs, Weak Aces, K9o-KJo) Maximizes Total EV.',
      'Big Blind Defends Roughly 29% Against A Pure 15BB Jam, Requiring Discipline With Weak Offsuit Kings And Unpaired Queens.',
    ],
    faqs: [
      {
        q: 'Which Hands Should Open-Shove Rather Than Limp At 15BB SB?',
        a: 'Small Pocket Pairs (22-77) And Weak Offsuit Aces (A2o-A8o) Prefer Shoving To Deny Free Flops And Capture 2.5BB Uncontested.',
      },
      {
        q: 'What Is The Minimum Offsuit Ace BB Calls Against A 15BB SB Shove?',
        a: 'In Chip EV, A4o+ Is Generally A Profitable Call Against A Pure 44% Nash Jam, Tightening To A7o+ Against Tighter Live Opponents.',
      },
      {
        q: 'Why Do Strong Players Limp AA And KK At 15BB SB?',
        a: 'Limping Traps Aggressive Big Blinds Who Raise Or Shove Widely Over Small Blind Limps, While Protecting Your Weak Limp-Fold Range.',
      },
    ],
    relatedSlugs: ['10bb-sb-vs-bb-push-fold', '15bb-btn-push-fold', '12bb-btn-push-fold', '10bb-bubble-icm-push-fold'],
  },
  {
    slug: '10bb-co-push-fold',
    title: '10BB CO Push Fold Nash Chart Guide',
    description:
      '10BB Cutoff (CO) Nash Push/Fold Chart With Big Blind Ante: 32.4% Shove Range, Remaining-Player Calling Risk, And Final Table ICM Adjustments.',
    h1: '10BB Cutoff (CO) Push/Fold Nash Equilibrium Chart',
    stackBb: 10,
    position: 'CO',
    anteModel: '12.5% Big Blind Ante (1BB BBA)',
    shovePct: '32.4%',
    shoveRange: '22+, A2s+, K5s+, Q8s+, J8s+, T8s+, 98s, 87s, A4o+, KTo+, QTo+, JTo',
    bbCallPct: '24.6%',
    bbCallRange: '33+, A2s+, K9s+, QTs+, JTs, A7o+, KTo+, QJo',
    icmAdjustment: 'With Three Players Still Behind Including A Covering Button, Tighten Cutoff Shoves Down Toward 24% By Folding Offsuit Broadways Like QTo And JTo.',
    pkoAdjustment: 'If Button And Both Blinds Cover You In A PKO, Cut Weak Offsuit Aces (A4o-A6o) That Get Dominated By Wide Bounty Calls.',
    takeaways: [
      'Moving One Seat Earlier From BTN To CO Adds One Full Uncapped Calling Range Behind You, Trimming Optimal 10BB Jams From 46.5% Down To 32.4%.',
      'All Pocket Pairs And All Suited Aces Remain Profitable 10BB Cutoff Shoves In Standard Big Blind Ante Tournaments.',
      'Suited Broadways (K9s+, Q9s+, J9s+) Outperform Offsuit Broadways Like K9o Because Flush Equity Recovers Value When Called By Aces.',
    ],
    faqs: [
      {
        q: 'How Much Tighter Is A 10BB Cutoff Shove Than A 10BB Button Shove?',
        a: 'Cutoff Shoves Roughly 14 Percentage Points Tighter Than Button (32.4% Vs 46.5%) Because Three Opponents Remain Behind Instead Of Two.',
      },
      {
        q: 'Is Pocket Twos A Profitable 10BB Cutoff Shove?',
        a: 'Yes In Chip EV. Pocket Twos Generate Fold Equity Plus Coin-Flip Equity Against Overcards, Though Extreme Bubble ICM Can Make 22 Marginal.',
      },
      {
        q: 'What Does Button Call Against A 10BB Cutoff Shove?',
        a: 'Button Must Call Tighter Than Big Blind (Roughly Top 13% To 15%, 77+, A9s+, AJo+, KQs) Because Both Blinds Are Still Left To Act Behind.',
      },
    ],
    relatedSlugs: ['10bb-btn-push-fold', '12bb-hj-push-fold', '8bb-utg-push-fold', '10bb-bubble-icm-push-fold'],
  },
  {
    slug: '12bb-hj-push-fold',
    title: '12BB HJ Push Fold Nash Chart Guide',
    description:
      '12BB Hijack (HJ) Nash Push/Fold Chart With Big Blind Ante: 21.8% Shove Range, Four-Player Behind Risk, And Early-To-Middle Position Strategy.',
    h1: '12BB Hijack (HJ) Push/Fold Nash Equilibrium Chart',
    stackBb: 12,
    position: 'HJ',
    anteModel: '12.5% Big Blind Ante (1BB BBA)',
    shovePct: '21.8%',
    shoveRange: '33+, A2s+, K9s+, Q9s+, J9s+, T9s, A8o+, KJo+, QJo',
    bbCallPct: '18.4%',
    bbCallRange: '55+, A6s+, KTs+, QJs, A9o+, KQo',
    icmAdjustment: 'On A Final Table With Four Stacks Behind, Drop Weak Offsuit Aces (A8o, A9o) And Small Pairs (33-44) Unless Table Dynamics Are Ultra-Tight.',
    pkoAdjustment: 'In PKO Formats When Covered By Multiple Players Behind, Prioritize Clean High-Card Blockers (ATo+, KQs, 66+) Over Suited Connectors.',
    takeaways: [
      'With Four Players Left To Act Behind At 12BB, Shoving Drops To Roughly The Top 22% Of Starting Hands.',
      'Avoid Shoving Weak Offsuit Hands Like KTo Or A5o From Hijack At 12BB Because You Frequently Run Directly Into Dominated Calling Ranges.',
      'Hands With High Playability Like AQs, KQs, And JJ+ Can Mix 2BB Min-Raises At 12BB Hijack To Extract Value From Button And Blind Flats.',
    ],
    faqs: [
      {
        q: 'Why Are Suited Aces Like A2s-A5s Shoved Ahead Of A7o From Hijack?',
        a: 'Suited Wheel Aces Carry Straight And Flush Outs That Realize Much Higher Equity Against Pocket Pairs And Stronger Aces When Called.',
      },
      {
        q: 'How Tight Does Big Blind Call A 12BB Hijack Shove?',
        a: 'Big Blind Defends Roughly 18% Of Hands (55+, A6s+, A9o+, KTs+, KQo), Folding Weak Offsuit Aces And Low Pocket Pairs.',
      },
      {
        q: 'Should You Min-Raise Or Open-Shove 12BB From Hijack?',
        a: 'Both Approaches Work Well; Open-Shoving Medium Pairs (44-77) And ATo-AJo Prevents Tough Out-Of-Position Postflop Spots.',
      },
    ],
    relatedSlugs: ['10bb-co-push-fold', '12bb-btn-push-fold', '8bb-utg-push-fold', '10bb-bubble-icm-push-fold'],
  },
  {
    slug: '8bb-utg-push-fold',
    title: '8BB UTG Push Fold Nash Chart Guide',
    description:
      '8BB Under The Gun (UTG) 6-Max Nash Push/Fold Chart With Big Blind Ante: 24.5% Jam Range, Five-Player Behind Math, And Bubble Adjustments.',
    h1: '8BB Under The Gun (UTG 6-Max) Push/Fold Nash Chart',
    stackBb: 8,
    position: 'UTG (6-Max)',
    anteModel: '12.5% Big Blind Ante (1BB BBA)',
    shovePct: '24.5%',
    shoveRange: '33+, A2s+, K8s+, Q9s+, J9s+, T9s, A7o+, KTo+, QJo',
    bbCallPct: '21.0%',
    bbCallRange: '55+, A5s+, KTs+, QJs, A9o+, KJo+',
    icmAdjustment: 'At A 9-Max Full Ring Table Or Near The Money Bubble, Tighten UTG 8BB Shoves Down To Roughly 14% To 17% (55+, A9s+, AJo+, KQs).',
    pkoAdjustment: 'When Five Opponents Behind Can Win Your Bounty, Trim Weak Suited Connectors (T9s, J9s) And Stick To Robust High-Card Equity.',
    takeaways: [
      'Even At 8BB With A Big Blind Ante, Facing Five Uncapped Opponents From UTG Demands Discipline Around The Top 24% In 6-Max (And Tighter In 9-Max).',
      'Holding An Ace Blocker Removes Nearly Half Of All AA, AK, And AQ Combos From Opponents Behind You.',
      'Do Not Blind Down Below 5BB Waiting For Premiums; At 8BB Your Fold Equity Still Matters Enormously.',
    ],
    faqs: [
      {
        q: 'How Different Is 8BB UTG In 6-Max Compared To 9-Max Full Ring?',
        a: 'In 9-Max Three Extra Players Sit Behind You, Cutting Optimal 8BB UTG Shoves From Roughly 24.5% Down To About 15% To 17%.',
      },
      {
        q: 'Is Pocket Threes A Shove From 6-Max UTG At 8BB?',
        a: 'Yes In 6-Max Chip EV With Big Blind Antes, Though In 9-Max Or Heavy ICM Spots Pocket Threes Often Becomes A Fold From UTG.',
      },
      {
        q: 'Why Should You Jam Instead Of Min-Raising 8BB From UTG?',
        a: 'Min-Raising 2BB Leaves Only 6BB Behind And Invites Multiway Calls From Button And Blinds That Slash Your Equity Realization.',
      },
    ],
    relatedSlugs: ['8bb-btn-push-fold', '12bb-hj-push-fold', '10bb-co-push-fold', '10bb-bubble-icm-push-fold'],
  },
  {
    slug: '10bb-bubble-icm-push-fold',
    title: '10BB Bubble ICM Push Fold Nash Guide',
    description:
      '10BB Tournament Bubble ICM Push/Fold Chart: Compare Chip EV Versus High Bubble Factor Shove Ranges, Risk Premium, And Big-Stack Bullying.',
    h1: '10BB Tournament Bubble ICM Push/Fold Strategy Guide',
    stackBb: 10,
    position: 'BTN (Bubble ICM)',
    anteModel: '12.5% Big Blind Ante (1BB BBA)',
    shovePct: '33.8%',
    shoveRange: '44+, A2s+, K8s+, Q9s+, J9s+, T9s, A5o+, KTo+, QJo',
    bbCallPct: '16.5%',
    bbCallRange: '77+, A9s+, KQs, AJo+, KQo',
    icmAdjustment: 'With A Bubble Factor Above 1.8x Against Covering Blinds, Cut Medium-Weak Hands By 25% To 35% Compared To Chip EV And Avoid Coin Flips.',
    pkoAdjustment: 'In PKO Bubbles Where Half The Prize Pool Sits In Bounties, ICM Pressure Is Roughly Cut In Half When You Cover Villain, Letting You Keep Wide Shoves.',
    takeaways: [
      'On A Direct Money Bubble Or Steep Final Table Jump, Losing Your 10BB Stack Hurts Far More In Dollar Equity Than Doubling To 20BB Helps.',
      'Risk Premium Cuts Big Blind Calling Ranges Nearly In Half (From 32% Down To ~16%) When Both Players Face High Bubble Factors.',
      'Stack Configuration Rules Everything: If You Are A Covering Chip Leader Jamming Into Medium Stacks, Expand Beyond Chip EV; If Covered, Tighten Sharply.',
    ],
    faqs: [
      {
        q: 'What Is Bubble Factor In Tournament Poker?',
        a: 'Bubble Factor Measures How Much More Losing A Pot Costs In ICM Dollar Equity Compared To Winning The Same Pot; Values Above 1.5 Demand Tighter Calls.',
      },
      {
        q: 'Why Does A Short Stack Sometimes Fold Pocket Sixes On The Bubble?',
        a: 'If Even Shorter 2BB Stacks Are About To Blind Out And A Covering Stack Shoves Ahead Of You, Folding Medium Pairs Locks Up Guaranteed Min-Cash Equity.',
      },
      {
        q: 'How Do I Calculate My Exact Bubble Factor For A Specific Final Table?',
        a: 'Enter Every Remaining Stack And Payout Structure Into The Smarter.Poker Malmuth-Harville ICM And PKO Calculator To View Seat-By-Seat Bubble Factors.',
      },
    ],
    relatedSlugs: ['10bb-btn-push-fold', '10bb-sb-vs-bb-push-fold', '8bb-btn-push-fold', '12bb-btn-push-fold'],
  },
]);

export function getPloMatchupSpot(slug) {
  const normalized = String(slug || '').trim().toLowerCase();
  if (!normalized) return null;
  return PLO_MATCHUP_SPOTS.find((spot) => spot.slug === normalized) || null;
}

export function getPushFoldSpot(slug) {
  const normalized = String(slug || '').trim().toLowerCase();
  if (!normalized) return null;
  return PUSH_FOLD_SPOTS.find((spot) => spot.slug === normalized) || null;
}
