/**
 * SHORT-STACK PUSH/FOLD NASH SPOTS CONTENT BANK
 * ============================================================================
 * Pure isomorphic ESM data module powering /tools/push-fold/[slug] (12 spots).
 * House style: Strict Title Case, zero em/en dashes, SEO titles <= 44 chars.
 */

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

export function getPushFoldSpot(slug) {
  const normalized = String(slug || '').trim().toLowerCase();
  if (!normalized) return null;
  return PUSH_FOLD_SPOTS.find((spot) => spot.slug === normalized) || null;
}
