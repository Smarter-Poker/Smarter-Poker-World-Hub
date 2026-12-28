/**
 * Deterministic Internal Link Equity Mesh (Tier 8 SEO Architecture)
 * =================================================================
 * Pure zero-dependency resolvers that wire every /compare/[slug] page and every
 * /tools/odds/[matchup] page into verified on-disk Smarter.Poker calculators,
 * positional preflop matrices, leak diagnostics, and sibling equity matchups.
 *
 * House style: Title Case copy, zero em/en dashes, zero banned gold, zero
 * unsubstantiated venue wording. Every returned route corresponds to a real
 * Next.js page file on disk.
 */

const CORE_COMPARE_DESTINATIONS = Object.freeze({
  icm: Object.freeze({
    href: '/tools/icm-calculator',
    eyebrow: 'Matched Free Tool',
    label: 'Free Tournament ICM Calculator',
    description: 'Compute Exact Bubble Factors, Payout Jumps, And Final Table Stack Equity Free.',
  }),
  odds: Object.freeze({
    href: '/tools/poker-odds-calculator',
    eyebrow: 'Matched Free Tool',
    label: 'Multi-Variant Poker Odds Calculator',
    description: 'Run Instant Holdem, PLO4, And PLO5 Multiway Equity Simulations In Your Browser.',
  }),
  rangesBtn: Object.freeze({
    href: '/tools/preflop-ranges/btn',
    eyebrow: 'Matched Free Solver Matrix',
    label: 'BTN 13x13 GTO Preflop Range Matrix',
    description: 'Inspect Free 169-Hand Button Open, 3-Bet, And Defense Frequencies Across Stack Depths.',
  }),
  nearMe: Object.freeze({
    href: '/hub/poker-near-me/lobby',
    eyebrow: 'Matched Live Directory',
    label: 'Live Poker Near Me Room Finder',
    description: 'Browse Live Cash Games, Daily Tournaments, And Poker Rooms Nationwide Free.',
  }),
  bankroll: Object.freeze({
    href: '/tools/bankroll-calculator',
    eyebrow: 'Matched Free Tool',
    label: 'Poker Bankroll & Risk Of Ruin Calculator',
    description: 'Model Required Buy-Ins, Downswing Risk, And Session Variance Without Subscriptions.',
  }),
});

const UNIVERSAL_COMPARE_LINKS = Object.freeze([
  Object.freeze({
    href: '/tools/gto-leak-finder',
    eyebrow: '60-Second Diagnostic',
    label: 'Free GTO Poker Leak Finder',
    description: 'Pinpoint Your Biggest Preflop And Postflop EV Leaks Across Five Core Spots.',
  }),
  Object.freeze({
    href: '/hub/training',
    eyebrow: 'Interactive GTO Arena',
    label: '107 Free GTO Poker Training Games',
    description: 'Drill Preflop Ranges, C-Bet Textures, And Tournament Push-Fold Spots Daily.',
  }),
]);

const MATCHUP_PREFLOP_TARGETS = Object.freeze({
  btn: Object.freeze({
    href: '/tools/preflop-ranges/btn',
    eyebrow: 'Positional Solver Chart',
    label: 'BTN 13x13 GTO Preflop Ranges',
    description: 'Check Exact Button Opening, 3-Bet Defense, And 4-Bet Frequencies For This Spot.',
    kind: 'tool',
  }),
  co: Object.freeze({
    href: '/tools/preflop-ranges/co',
    eyebrow: 'Positional Solver Chart',
    label: 'CO 13x13 GTO Preflop Ranges',
    description: 'Check Exact Cutoff Opening, 3-Bet Calling, And 4-Bet Value Ranges For This Spot.',
    kind: 'tool',
  }),
});

const MATCHUP_LEAK_FINDER_LINK = Object.freeze({
  href: '/tools/gto-leak-finder',
  eyebrow: '60-Second Diagnostic',
  label: 'Free GTO Poker Leak Finder',
  description: 'Test Your Preflop And Postflop Decisions Across Five Solver-Backed Spots.',
  kind: 'tool',
});

export const VERIFIED_MESH_STATIC_ROUTES = Object.freeze([
  '/tools/icm-calculator',
  '/tools/poker-odds-calculator',
  '/tools/preflop-ranges/btn',
  '/tools/preflop-ranges/co',
  '/hub/poker-near-me/lobby',
  '/tools/bankroll-calculator',
  '/tools/gto-leak-finder',
  '/hub/training',
]);

const COMPARE_MATCHERS = Object.freeze([
  {
    pattern: /(?:icmizer|holdem-resources|icm|push-fold|bounty)/i,
    target: CORE_COMPARE_DESTINATIONS.icm,
  },
  {
    pattern: /(?:flopzilla|equilab|plo4-vs-plo5|poker-odds|club-apps|pokerbros|pppoker|clubgg|friends|private-online-poker-club)/i,
    target: CORE_COMPARE_DESTINATIONS.odds,
  },
  {
    pattern: /(?:pokeratlas|bravo|hendon-mob|tablecaptain|poker-room|poker-rooms|bellagio|aria|commerce-casino|bicycle|wynn|venetian|borgata|parx)/i,
    target: CORE_COMPARE_DESTINATIONS.nearMe,
  },
  {
    pattern: /(?:bankroll|pokertracker|holdem-manager)/i,
    target: CORE_COMPARE_DESTINATIONS.bankroll,
  },
  {
    pattern: /(?:gto-wizard|piosolver|monkersolver|pokercode|pokercoaching|run-it-once|upswing|cardschat|gto-poker-trainers)/i,
    target: CORE_COMPARE_DESTINATIONS.rangesBtn,
  },
]);

/**
 * Resolve 3 deterministic, verified on-disk internal links for any
 * /compare/[slug] comparison page:
 *   1. Exact matched Smarter.Poker calculator or live hub destination
 *   2. /tools/gto-leak-finder
 *   3. /hub/training
 */
export function resolveCompareLinkMesh(slug) {
  const normalized = String(slug || '').trim().toLowerCase();
  let primary = CORE_COMPARE_DESTINATIONS.rangesBtn;

  for (const rule of COMPARE_MATCHERS) {
    if (rule.pattern.test(normalized)) {
      primary = rule.target;
      break;
    }
  }

  return [
    { ...primary },
    { ...UNIVERSAL_COMPARE_LINKS[0] },
    { ...UNIVERSAL_COMPARE_LINKS[1] },
  ];
}

function selectMatchupPreflopTarget(matchup) {
  const category = String(matchup?.category || '').trim().toLowerCase();
  const slug = String(matchup?.slug || '').trim().toLowerCase();
  if (
    category.includes('overpair') ||
    category.includes('dominated') ||
    /^aa-vs-|^kk-vs-|^qq-vs-/.test(slug)
  ) {
    return MATCHUP_PREFLOP_TARGETS.co;
  }
  return MATCHUP_PREFLOP_TARGETS.btn;
}

/**
 * Resolve deterministic internal link mesh for any /tools/odds/[matchup] page:
 *   - Matched preflop range link (/tools/preflop-ranges/btn or /tools/preflop-ranges/co)
 *   - /tools/gto-leak-finder
 *   - Up to 4 related sibling /tools/odds/<slug> matchups (same game/category,
 *     excluding self, deterministic order)
 */
export function resolveMatchupLinkMesh(matchup, allMatchups = []) {
  const currentSlug = String(matchup?.slug || '').trim().toLowerCase();
  const currentGame = String(matchup?.game || '').trim().toLowerCase();
  const currentCategory = String(matchup?.category || '').trim().toLowerCase();

  const preflopLink = { ...selectMatchupPreflopTarget(matchup) };
  const leakFinderLink = { ...MATCHUP_LEAK_FINDER_LINK };
  const toolLinks = [preflopLink, leakFinderLink];

  const pool = Array.isArray(allMatchups) ? allMatchups : [];
  const sameGamePool = pool.filter((item) => {
    if (!item || typeof item.slug !== 'string') return false;
    const itemSlug = item.slug.trim().toLowerCase();
    if (!itemSlug || itemSlug === currentSlug) return false;
    if (currentGame && String(item.game || '').trim().toLowerCase() !== currentGame) {
      return false;
    }
    return true;
  });

  const bySlugAsc = (a, b) => String(a.slug).localeCompare(String(b.slug));
  const sameCategory = sameGamePool
    .filter((item) => currentCategory && String(item.category || '').trim().toLowerCase() === currentCategory)
    .sort(bySlugAsc);
  const otherCategorySameGame = sameGamePool
    .filter((item) => !currentCategory || String(item.category || '').trim().toLowerCase() !== currentCategory)
    .sort(bySlugAsc);

  const orderedCandidates = [...sameCategory, ...otherCategorySameGame];
  const seenSlugs = new Set();
  const siblingLinks = [];

  for (const item of orderedCandidates) {
    const cleanSlug = String(item.slug).trim();
    if (!cleanSlug || seenSlugs.has(cleanSlug)) continue;
    seenSlugs.add(cleanSlug);
    const eqA = Number.isFinite(Number(item.equityA)) ? `${Number(item.equityA).toFixed(2)}%` : '';
    const eqB = Number.isFinite(Number(item.equityB)) ? `${Number(item.equityB).toFixed(2)}%` : '';
    const handA = String(item.handA || '').trim();
    const handB = String(item.handB || '').trim();
    const gameLabel = String(item.gameLabel || '').trim() || 'Poker';
    siblingLinks.push({
      href: `/tools/odds/${cleanSlug}`,
      slug: cleanSlug,
      eyebrow: gameLabel,
      label: `${handA} Vs ${handB} Odds`,
      description: eqA && eqB ? `${eqA} Vs ${eqB} Preflop Equity Breakdown.` : `${gameLabel} Preflop Equity Breakdown.`,
      kind: 'sibling',
    });
    if (siblingLinks.length >= 4) break;
  }

  return {
    toolLinks,
    siblingLinks,
    links: [...toolLinks, ...siblingLinks],
  };
}

const LEARN_CLUSTER_PRESETS = Object.freeze({
  leaks: Object.freeze({
    primaryTool: Object.freeze({
      href: '/tools/gto-leak-finder',
      label: 'Run 60-Second GTO Leak Finder',
      eyebrow: 'Matched Leak Diagnostic',
      description: 'Measure Your Real EV Leaks Across Five 100BB Solver Spots Free.',
    }),
    mesh: Object.freeze([
      Object.freeze({
        href: '/tools/gto-leak-finder',
        eyebrow: '60-Second Diagnostic',
        label: 'Free GTO Poker Leak Finder',
        description: 'Score Your Preflop And Postflop Leaks Against Live Solver Benchmarks.',
      }),
      Object.freeze({
        href: '/tools/preflop-ranges/btn',
        eyebrow: 'Interactive Solver Grid',
        label: 'BTN 13x13 GTO Preflop Ranges',
        description: 'Quiz Yourself On 100BB 6-Max Opening And Defense Frequencies Free.',
      }),
      Object.freeze({
        href: '/hub/training',
        eyebrow: 'Interactive GTO Arena',
        label: '107 GTO Training Games',
        description: 'Drill Corrective Lines Until Leak Habits Disappear At The Table.',
      }),
      Object.freeze({
        href: '/compare/smarter-poker-vs-gto-wizard',
        eyebrow: 'Platform Comparison',
        label: 'Smarter.Poker Vs GTO Wizard',
        description: 'Compare Free Solver Tools, Leak Drills, And Live Room Intelligence.',
      }),
    ]),
  }),
  'board-textures': Object.freeze({
    primaryTool: Object.freeze({
      href: '/tools/board-texture-analyzer',
      label: 'Open Interactive Board Texture & C-Bet Analyzer',
      eyebrow: 'Matched Flop Solver Tool',
      description: 'Analyze Flop Connectivity, Range Advantage, And Continuation Bet Sizing Free.',
    }),
    mesh: Object.freeze([
      Object.freeze({
        href: '/tools/board-texture-analyzer',
        eyebrow: 'Postflop Analyzer',
        label: 'Free Board Texture Analyzer',
        description: 'Read Flop Texture And A Rule-Of-Thumb C-Bet Guideline Across Dry And Wet Boards.',
      }),
      Object.freeze({
        href: '/tools/spr-calculator',
        eyebrow: 'Stack Depth Tool',
        label: 'Stack-To-Pot Ratio (SPR) Calculator',
        description: 'Map Commitment Thresholds Across Every Flop Texture Free.',
      }),
      Object.freeze({
        href: '/tools/gto-leak-finder',
        eyebrow: '60-Second Diagnostic',
        label: 'Free GTO Poker Leak Finder',
        description: 'Spot Your Biggest Flop And Turn Continuation Betting Leaks.',
      }),
      Object.freeze({
        href: '/hub/training',
        eyebrow: 'Interactive GTO Arena',
        label: '107 GTO Training Games',
        description: 'Practice Live Flop C-Bet And Check-Raise Frequencies Free.',
      }),
    ]),
  }),
  positions: Object.freeze({
    primaryTool: Object.freeze({
      href: '/tools/preflop-ranges/btn',
      label: 'Launch Interactive 13x13 Preflop Range Matrix',
      eyebrow: 'Matched Positional Solver',
      description: 'Drill 169-Hand Opening, 3-Betting, And Blind Defense Charts Free.',
    }),
    mesh: Object.freeze([
      Object.freeze({
        href: '/tools/preflop-ranges/btn',
        eyebrow: 'Positional Matrix',
        label: 'BTN 13x13 Preflop Range Chart',
        description: 'Interactive Button Opening And Quiz Mode At 100BB Depth.',
      }),
      Object.freeze({
        href: '/tools/preflop-ranges/co',
        eyebrow: 'Positional Matrix',
        label: 'CO 13x13 Preflop Range Chart',
        description: 'Cutoff Opening And 3-Bet Defense Frequencies Free.',
      }),
      Object.freeze({
        href: '/tools/3bet-calculator',
        eyebrow: 'Preflop Calculator',
        label: 'Free 3-Bet Sizing & Frequency Calculator',
        description: 'Compute Polarized And Linear 3-Bet Ranges By Position.',
      }),
      Object.freeze({
        href: '/hub/training',
        eyebrow: 'Interactive GTO Arena',
        label: '107 GTO Training Games',
        description: 'Test Positional Preflop Decisions Against Solver Baselines.',
      }),
    ]),
  }),
  stakes: Object.freeze({
    primaryTool: Object.freeze({
      href: '/tools/bankroll-calculator',
      label: 'Open Poker Bankroll & Risk Of Ruin Calculator',
      eyebrow: 'Matched Stakes & Bankroll Tool',
      description: 'Model Required Buy-Ins, Downswing Variance, And Shot-Taking Thresholds Free.',
    }),
    mesh: Object.freeze([
      Object.freeze({
        href: '/tools/bankroll-calculator',
        eyebrow: 'Bankroll Tool',
        label: 'Free Bankroll & Risk Of Ruin Calculator',
        description: 'Compute Exact Buy-In Cushions For Live And Online Cash Stakes.',
      }),
      Object.freeze({
        href: '/tools/rake-calculator',
        eyebrow: 'Winrate Impact',
        label: 'Free Poker Rake Impact Calculator',
        description: 'Measure True BB/100 Rake Drag Across Low And Mid Stakes.',
      }),
      Object.freeze({
        href: '/hub/poker-near-me/lobby',
        eyebrow: 'Live Room Directory',
        label: 'Find Live Cash Games Near You',
        description: 'Browse Live Poker Rooms, Daily Stakes, And Schedules Nationwide.',
      }),
      Object.freeze({
        href: '/hub/bankroll-manager',
        eyebrow: 'Cloud Tracker',
        label: 'Free Cloud Bankroll Session Manager',
        description: 'Log Live And Online Sessions With Hourly Winrate Analytics.',
      }),
    ]),
  }),
  'hud-stats': Object.freeze({
    primaryTool: Object.freeze({
      href: '/tools/gto-leak-finder',
      label: 'Benchmark Your Stats In The GTO Leak Finder',
      eyebrow: 'Matched Population Diagnostic',
      description: 'Compare VPIP, PFR, 3-Bet, And Aggression Habits Against GTO Baselines Free.',
    }),
    mesh: Object.freeze([
      Object.freeze({
        href: '/tools/gto-leak-finder',
        eyebrow: '60-Second Diagnostic',
        label: 'Free GTO Poker Leak Finder',
        description: 'Diagnose Preflop And Postflop Frequency Leaks In Under One Minute.',
      }),
      Object.freeze({
        href: '/tools/3bet-calculator',
        eyebrow: 'Frequency Tool',
        label: 'Free 3-Bet & 4-Bet Calculator',
        description: 'Check Balanced 3-Bet Percentages And Folding Thresholds.',
      }),
      Object.freeze({
        href: '/tools/preflop-ranges/co',
        eyebrow: 'Baseline Matrix',
        label: 'CO 13x13 GTO Preflop Ranges',
        description: 'Verify Ideal RFI And Defense Frequencies By Seat.',
      }),
      Object.freeze({
        href: '/hub/training',
        eyebrow: 'Interactive GTO Arena',
        label: '107 GTO Training Games',
        description: 'Practice Exploiting Over-Folding And Over-Calling Opponents.',
      }),
    ]),
  }),
  formulas: Object.freeze({
    primaryTool: Object.freeze({
      href: '/tools/pot-odds-calculator',
      label: 'Run This Formula In The Pot Odds & EV Calculator',
      eyebrow: 'Matched Interactive Calculator',
      description: 'Plug In Pot Size, Bet Size, And Equity For Instant Break-Even Math Free.',
    }),
    mesh: Object.freeze([
      Object.freeze({
        href: '/tools/pot-odds-calculator',
        eyebrow: 'Core Math Tool',
        label: 'Free Pot Odds & Implied Odds Calculator',
        description: 'Compute Instant Break-Even Equity And Minimum Defense Frequency.',
      }),
      Object.freeze({
        href: '/tools/outs-calculator',
        eyebrow: 'Draw Probability',
        label: 'Exact Hypergeometric Outs Calculator',
        description: 'Compare Exact Flop-To-River Hit Rates Against The Rule Of 4 And 2.',
      }),
      Object.freeze({
        href: '/tools/variance-calculator',
        eyebrow: 'Statistical Tool',
        label: 'Free Poker Variance Simulator',
        description: 'Model Confidence Intervals And Downswing Probabilities Free.',
      }),
      Object.freeze({
        href: '/tools/poker-odds-calculator',
        eyebrow: 'Equity Engine',
        label: 'Multi-Variant Poker Odds Calculator',
        description: 'Simulate Exact Holdem And Omaha Hand Equities In Seconds.',
      }),
    ]),
  }),
  'famous-hands': Object.freeze({
    primaryTool: Object.freeze({
      href: '/tools/poker-odds-calculator',
      label: 'Replay This Equity Spot In The Poker Odds Calculator',
      eyebrow: 'Matched Hand Equity Tool',
      description: 'Test Exact Street-By-Street Equities And Alternate Runouts Free.',
    }),
    mesh: Object.freeze([
      Object.freeze({
        href: '/tools/poker-odds-calculator',
        eyebrow: 'Equity Engine',
        label: 'Multi-Variant Poker Odds Calculator',
        description: 'Simulate Exact Flop, Turn, And River Equities On Any Board.',
      }),
      Object.freeze({
        href: '/tools/odds/aa-vs-kk',
        eyebrow: 'Flagship Matchup',
        label: 'AA Vs KK Exact Equity Breakdown',
        description: 'Inspect Set Hit Rates, Overpair Dominance, And All-In Odds.',
      }),
      Object.freeze({
        href: '/tools/gto-leak-finder',
        eyebrow: '60-Second Diagnostic',
        label: 'Free GTO Poker Leak Finder',
        description: 'See How Your Own Decision Making Compares To Solver Baselines.',
      }),
      Object.freeze({
        href: '/hub/training',
        eyebrow: 'Interactive GTO Arena',
        label: '107 GTO Training Games',
        description: 'Play High-Stakes River Bluff-Catching And Value Spots Free.',
      }),
    ]),
  }),
  matchups: Object.freeze({
    primaryTool: Object.freeze({
      href: '/tools/poker-odds-calculator',
      label: 'Simulate Custom Boards In The Odds Calculator',
      eyebrow: 'Matched Equity Simulator',
      description: 'Run Multiway Equity, Dead-Card Adjustments, And Flop Textures Free.',
    }),
    mesh: Object.freeze([
      Object.freeze({
        href: '/tools/poker-odds-calculator',
        eyebrow: 'Equity Engine',
        label: 'Multi-Variant Poker Odds Calculator',
        description: 'Test NLHE, PLO4, And PLO5 Matchups Across Any Board.',
      }),
      Object.freeze({
        href: '/tools/preflop-ranges/btn',
        eyebrow: 'Positional Matrix',
        label: 'BTN 13x13 Preflop Range Chart',
        description: 'Verify Exact Button Opening And 3-Betting Ranges Free.',
      }),
      Object.freeze({
        href: '/tools/spr-calculator',
        eyebrow: 'Postflop Depth',
        label: 'Stack-To-Pot Ratio (SPR) Calculator',
        description: 'Plan Stack-Off Thresholds For Overpairs And Top Pair Hands.',
      }),
      Object.freeze({
        href: '/tools/gto-leak-finder',
        eyebrow: '60-Second Diagnostic',
        label: 'Free GTO Poker Leak Finder',
        description: 'Identify Preflop And Postflop Equity Realization Leaks Free.',
      }),
    ]),
  }),
  'player-types': Object.freeze({
    primaryTool: Object.freeze({
      href: '/tools/gto-leak-finder',
      label: 'Find Your Exploitative Edge With The Leak Finder',
      eyebrow: 'Matched Exploitative Tool',
      description: 'Identify Population Deviations And Optimal Counter-Strategies Free.',
    }),
    mesh: Object.freeze([
      Object.freeze({
        href: '/tools/gto-leak-finder',
        eyebrow: '60-Second Diagnostic',
        label: 'Free GTO Poker Leak Finder',
        description: 'Benchmark Your Core Strategy Before Deviating To Exploit Pools.',
      }),
      Object.freeze({
        href: '/tools/3bet-calculator',
        eyebrow: 'Exploit Sizing',
        label: 'Free 3-Bet Frequency Calculator',
        description: 'Punish Loose Openers And Tight Folders With Exact Sizing.',
      }),
      Object.freeze({
        href: '/tools/pot-odds-calculator',
        eyebrow: 'Bluff-Catching Math',
        label: 'Pot Odds & MDF Calculator',
        description: 'Calculate Exact Call Frequencies Against Over-Bluffing Opponents.',
      }),
      Object.freeze({
        href: '/hub/training',
        eyebrow: 'Interactive GTO Arena',
        label: '107 GTO Training Games',
        description: 'Drill Exploitative Adjustments Against Every Table Archetype.',
      }),
    ]),
  }),
  roadmaps: Object.freeze({
    primaryTool: Object.freeze({
      href: '/hub/training',
      label: 'Start Your Study Track In 107 GTO Games',
      eyebrow: 'Matched Training Path',
      description: 'Turn This Study Roadmap Into Daily Graded Solver Reps Free.',
    }),
    mesh: Object.freeze([
      Object.freeze({
        href: '/hub/training',
        eyebrow: 'Interactive GTO Arena',
        label: '107 GTO Training Games',
        description: 'Build Daily Study Streaks Across Cash, MTT, And ICM Tracks.',
      }),
      Object.freeze({
        href: '/tools/gto-leak-finder',
        eyebrow: '60-Second Diagnostic',
        label: 'Free GTO Poker Leak Finder',
        description: 'Take A 60-Second Baseline Assessment Before Starting Your Track.',
      }),
      Object.freeze({
        href: '/tools/preflop-ranges/btn',
        eyebrow: 'Interactive Matrix',
        label: 'BTN 13x13 GTO Preflop Ranges',
        description: 'Master Core Preflop Charts With Interactive Tap-To-Quiz Mode.',
      }),
      Object.freeze({
        href: '/tools/bankroll-calculator',
        eyebrow: 'Bankroll Planning',
        label: 'Free Bankroll & Risk Of Ruin Calculator',
        description: 'Align Stake Climbs With Mathematically Sound Buy-In Rules.',
      }),
    ]),
  }),
  'tournament-stages': Object.freeze({
    primaryTool: Object.freeze({
      href: '/tools/icm-calculator',
      label: 'Open Interactive Tournament ICM & Bubble Calculator',
      eyebrow: 'Matched MTT Solver Tool',
      description: 'Calculate Exact Chip-EV Vs Dollar-EV Bubble Factors And Final Table Jumps Free.',
    }),
    mesh: Object.freeze([
      Object.freeze({
        href: '/tools/icm-calculator',
        eyebrow: 'MTT Equity Engine',
        label: 'Free Tournament ICM Calculator',
        description: 'Solve Exact Final Table And Bubble Payout Equity In Seconds.',
      }),
      Object.freeze({
        href: '/tools/push-fold-calculator',
        eyebrow: 'Short-Stack Tool',
        label: 'Free Push-Fold Shoving Calculator',
        description: 'Check Push/Fold Ranges By Seat Under 20BB: Heads-Up Nash, Approximate Elsewhere.',
      }),
      Object.freeze({
        href: '/hub/tournaments/this-weekend',
        eyebrow: 'Live MTT Schedule',
        label: 'Poker Tournaments This Weekend',
        description: 'Browse Live Guaranteed Events And Set Start Reminders Free.',
      }),
      Object.freeze({
        href: '/freerolls',
        eyebrow: 'Zero Buy-In MTTs',
        label: '5 Free Daily Poker Freerolls',
        description: 'Practice Live Tournament Stages Risk-Free Every Day.',
      }),
    ]),
  }),
  games: Object.freeze({
    primaryTool: Object.freeze({
      href: '/tools/poker-odds-calculator',
      label: 'Run Live Hand Equities In The Multi-Variant Calculator',
      eyebrow: 'Matched Variant Tool',
      description: 'Compare Exact Holdem, PLO4, And PLO5 Equities And Practice In Club Arena Free.',
    }),
    mesh: Object.freeze([
      Object.freeze({
        href: '/tools/poker-odds-calculator',
        eyebrow: 'Equity Engine',
        label: 'Multi-Variant Poker Odds Calculator',
        description: 'Simulate Exact Hand Equities Across Holdem And Omaha Variants.',
      }),
      Object.freeze({
        href: '/tools/preflop-ranges/btn',
        eyebrow: 'Interactive Solver Grid',
        label: 'BTN 13x13 GTO Preflop Ranges',
        description: 'Study Core Opening Ranges And Test Yourself With Quiz Mode.',
      }),
      Object.freeze({
        href: '/freerolls',
        eyebrow: 'Play Free Daily',
        label: '5 Free Daily Poker Freerolls',
        description: 'Jump Into Free Multi-Table Tournaments Directly In Your Browser.',
      }),
      Object.freeze({
        href: '/hub/poker-near-me/lobby',
        eyebrow: 'Live Room Directory',
        label: 'Find Live Poker Games Near You',
        description: 'Locate Listed Poker Rooms Running Your Preferred Variant Nationwide.',
      }),
    ]),
  }),
});

// The seats /tools/preflop-ranges/[position] serves a chart for. The big blind has none: nobody
// opens from it, so its lesson links the whole chart lab instead.
const POS_ROUTE_SLUGS = new Set(['utg', 'mp', 'hj', 'co', 'btn', 'sb']);

const ACADEMY_TOPIC_COURSES = Object.freeze([
  {
    pattern: /(?:icm|push-fold|bounty|chop|satellite|m-ratio|payout|tournament-stages|series|mtt)/i,
    href: '/hub/training/academy/phase-5/course-5-2',
    label: 'Free Course 5.2: Tournament Push/Fold & Bubble ICM',
  },
  {
    pattern: /(?:pot-odds|outs|plo|formulas|math|odds|matchups)/i,
    href: '/hub/training/academy/phase-3/course-3-2',
    label: 'Free Course 3.2: Pot Odds, Outs & Equity Math',
  },
  {
    pattern: /(?:preflop|hands|3bet|iso|positions)/i,
    href: '/hub/training/academy/phase-3/course-3-1',
    label: 'Free Course 3.1: Starting Hands & The 169 Matrix',
  },
  {
    pattern: /(?:board-texture|cbet|spr|barrel)/i,
    href: '/hub/training/academy/phase-4/course-4-1',
    label: 'Free Course 4.1: Flop Board Textures & C-Betting',
  },
  {
    pattern: /(?:bankroll|variance|winrate|tax|staking|stakes|session-planner|rake)/i,
    href: '/hub/training/academy/phase-5/course-5-3',
    label: 'Free Course 5.3: Bankroll Discipline & Variance',
  },
  {
    pattern: /(?:player-types|hud-stats|leaks|myths)/i,
    href: '/hub/training/academy/phase-5/course-5-1',
    label: 'Free Course 5.1: Exploiting Low-Stakes Player Pools',
  },
  {
    pattern: /(?:who-wins|showdown|hand-rankings|side-pot)/i,
    href: '/hub/training/academy/phase-1/course-1-2',
    label: 'Free Course 1.2: Hand Rankings, Kickers & Split Pots',
  },
  {
    pattern: /(?:home-game|straddle|live|rules|tells|first-time)/i,
    href: '/hub/training/academy/phase-2/course-2-2',
    label: 'Free Course 2.2: Live Cardroom Etiquette & TDA Rules',
  },
]);

export function resolveAcademyCourseBridge(topicOrToolSlug = '') {
  const key = String(topicOrToolSlug || '').trim().toLowerCase();
  for (const rule of ACADEMY_TOPIC_COURSES) {
    if (rule.pattern.test(key)) {
      return {
        href: rule.href,
        homeHref: '/hub/poker-academy',
        feltLabHref: '/hub/training/academy/felt-lab',
        label: rule.label,
      };
    }
  }
  return {
    href: '/hub/poker-academy',
    homeHref: '/hub/poker-academy',
    feltLabHref: '/hub/training/academy/felt-lab',
    label: 'Free Zero-To-Hero Poker Academy (20 Courses)',
  };
}

/**
 * Resolve deterministic interactive tool bridge + 4-link Internal Link Equity Mesh
 * for all 11 programmatic /learn/* clusters and /games/[variant].
 */
export function resolveLearnClusterConversionBridge(clusterType, slug = '', label = '') {
  const key = String(clusterType || '').trim().toLowerCase();
  const cleanSlug = String(slug || '').trim().toLowerCase();
  const preset = LEARN_CLUSTER_PRESETS[key] || LEARN_CLUSTER_PRESETS.leaks;
  let primaryTool = { ...preset.primaryTool };

  // Match exact positional range matrix when viewing /learn/positions/[pos]
  if (key === 'positions' && POS_ROUTE_SLUGS.has(cleanSlug)) {
    const posCode = cleanSlug.toUpperCase();
    primaryTool = {
      href: `/tools/preflop-ranges/${cleanSlug}`,
      label: `Open ${posCode} 13x13 Interactive Preflop Matrix`,
      eyebrow: `Matched ${posCode} Solver Chart`,
      description: `Drill Exact ${posCode} Opening, 3-Bet Defense, And Quiz Mode Frequencies Free.`,
    };
  }

  return {
    clusterType: key || 'leaks',
    slug: cleanSlug,
    label: String(label || '').trim() || 'Poker Strategy Guide',
    primaryTool,
    academyCourse: resolveAcademyCourseBridge(`${key} ${cleanSlug}`),
    mesh: preset.mesh.map((item) => ({ ...item })),
  };
}
