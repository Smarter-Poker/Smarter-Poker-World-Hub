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

export function getPloMatchupSpot(slug) {
  const normalized = String(slug || '').trim().toLowerCase();
  if (!normalized) return null;
  return PLO_MATCHUP_SPOTS.find((spot) => spot.slug === normalized) || null;
}
