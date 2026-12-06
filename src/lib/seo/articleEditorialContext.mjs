/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  SMARTER.POKER ARTICLE EDITORIAL & STRATEGY CONTEXT BUILDER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Adds original, data-grounded Smarter.Poker editorial framing, study pathways,
 * and topic-specific Q&A to every /hub/article?id=<uuid> page so syndicated
 * poker news stories provide substantive unique value beyond source excerpts.
 *
 * House style: Title Case, zero em dashes, zero fabricated statistics.
 */

const CATEGORY_BRIEFS = {
  tournament: {
    deskLabel: 'Tournament & Circuit Intelligence Desk',
    overview:
      'Live And Online Tournament Coverage Directly Connects To ICM Equity Decisions, Late-Registration Strategy, And Upcoming Series Schedules Across North America And Europe.',
    takeaways: [
      'Compare Final Table Payout Structures And Bubble Pressure Using Malmuth-Harville ICM Math Before Entering Multi-Day Events.',
      'Track Overlapping Major Tour Stops, Guarantees, And Satellite Schedules In The Live Smarter.Poker Series Directory.',
      'Review Short-Stack Push/Fold And Blind-Defense Baselines For 15 BB To 40 BB Tournament Depth.',
    ],
    links: [
      { href: '/hub/poker-series', label: 'Live Poker Tournament Series Schedules' },
      { href: '/tools/icm-calculator', label: 'Free Tournament ICM Calculator' },
      { href: '/hub/training/final-table-sim', label: 'Final Table Sim GTO Trainer' },
      { href: '/hub/news/archive', label: 'Browse Complete Poker News Archive' },
    ],
    faqs: [
      {
        q: 'How Do I Track Upcoming Stops Mentioned In Poker Tournament News?',
        a: 'Open The Smarter.Poker Series Directory Or Events Calendar To Filter Verified Tour Stops, Dates, Venues, And Guarantees Across Major Circuits.',
      },
      {
        q: 'Which Free Tools Help Prepare For Major Poker Tournaments?',
        a: 'Use The Free ICM Calculator, Push/Fold Preflop Charts, And Final Table Sim To Study Bubble Factors And Short-Stack Ranges Before Registering.',
      },
    ],
  },
  strategy: {
    deskLabel: 'Quantitative GTO Strategy Desk',
    overview:
      'Modern Poker Strategy Combines Solver-Derived Game Theory Optimal Baselines With Disciplined Exploitative Adjustments Based On Stack Depth, Position, And Pool Tendencies.',
    takeaways: [
      'Anchor Every Spot Around Exact Position-Versus-Position Preflop Ranges Before Adjusting Postflop Frequencies.',
      'Verify Pot Odds, Minimum Defense Frequency, And Stack-To-Pot Ratio On Wet Versus Dry Board Textures.',
      'Practice High-Frequency Decisions Under Timed Pressure To Convert Theoretical Study Into Table Accuracy.',
    ],
    links: [
      { href: '/learn', label: 'Poker Strategy Encyclopedia & Lessons' },
      { href: '/hub/preflop-charts', label: 'Interactive GTO Preflop Charts' },
      { href: '/tools/poker-odds-calculator', label: 'Free Holdem & PLO Odds Calculator' },
      { href: '/hub/news/archive', label: 'Browse Complete Poker News Archive' },
    ],
    faqs: [
      {
        q: 'Where Can I Study The Preflop And Postflop Concepts Referenced In Strategy Articles?',
        a: 'Visit The Smarter.Poker Strategy Library And Interactive Preflop Charts To Drill Position Ranges, Board Textures, And Core Poker Math Formulas.',
      },
      {
        q: 'How Should Players Balance GTO Theory With Live Table Exploits?',
        a: 'Start From A Balanced Baseline So Strong Opponents Cannot Exploit You, Then Deviate Deliberately When You Observe Clear Population Leaks.',
      },
    ],
  },
  industry: {
    deskLabel: 'Live Rooms & Poker Industry Desk',
    overview:
      'Poker Room Openings, Regulatory Changes, Operator Updates, And Live Series Partnerships Shape Where Players Find The Best Games, Rake Structures, And Guarantees.',
    takeaways: [
      'Check State-By-State Poker Legality, Casino Room Availability, And W-2G Tax Reporting Rules Before Traveling.',
      'Compare Platform Tools, Training Ecosystems, And Live Venue Features Side By Side In The Decision Matrix.',
      'Verify Active Room Schedules, Daily Tournaments, And Travel Corridors In Poker Near Me.',
    ],
    links: [
      { href: '/poker-rooms/states', label: 'All 50 US States Poker Laws & Rooms' },
      { href: '/compare/decision-matrix', label: 'Poker Platform Decision Matrix' },
      { href: '/hub/poker-near-me/lobby', label: 'Poker Near Me Live Venue Directory' },
      { href: '/hub/news/archive', label: 'Browse Complete Poker News Archive' },
    ],
    faqs: [
      {
        q: 'How Can I Check Live Poker Rooms And Regulations In My State?',
        a: 'Browse The Smarter.Poker US State Guides And Poker Near Me Directory For Active Card Rooms, Daily Tournament Schedules, And Local Regulatory Overviews.',
      },
      {
        q: 'Where Can I Read Earlier Poker Industry Coverage On Smarter.Poker?',
        a: 'Use The Paginated Poker News Archive To Browse Every Published Industry Dispatch, Tournament Report, And Strategy Update.',
      },
    ],
  },
  online: {
    deskLabel: 'Online Poker & Software Desk',
    overview:
      'Online Poker News Covers Regulated State Launches, Multi-Table Tournament Series, Software Updates, And Player-Pool Liquidity Trends Across Major Networks.',
    takeaways: [
      'Evaluate Effective Rake, Rebate Structures, And Field Sizes Before Choosing Where To Put In Volume.',
      'Track Sessions, Buy-Ins, And Variance Discipline With Dedicated Bankroll Management Tools.',
      'Compare Study Software, Solvers, And Training Platforms Using Objective Feature Criteria.',
    ],
    links: [
      { href: '/compare', label: 'Poker App & Software Comparisons' },
      { href: '/tools/rake-calculator', label: 'Free Poker Rake Impact Calculator' },
      { href: '/hub/bankroll-manager', label: 'Poker Bankroll & Tax Manager' },
      { href: '/hub/news/archive', label: 'Browse Complete Poker News Archive' },
    ],
    faqs: [
      {
        q: 'How Does Rake Affect Long-Term Online Poker Winrates?',
        a: 'Higher Rake Caps And Uncapped Structures Reduce Net BB/100 Significantly At Micro And Low Stakes; Use The Free Rake Calculator To Model Exact Impact.',
      },
      {
        q: 'Where Can I Compare Online Poker Training Tools And Apps?',
        a: 'Explore The Smarter.Poker Comparison Hub And Decision Matrix For Side-By-Side Breakdowns Of Training Platforms, Trackers, And Room Apps.',
      },
    ],
  },
};

function resolveCategoryKey(article) {
  const cat = String(article?.category || '').toLowerCase();
  const title = String(article?.title || '').toLowerCase();
  if (cat.includes('tourney') || cat.includes('tournament') || /\b(wsop|wpt|ept|mspt|rgps|pgt|main event|bracelet|circuit|final table|guaranteed|series)\b/.test(title)) {
    return 'tournament';
  }
  if (cat.includes('strat') || /\b(gto|strategy|range|3-bet|c-bet|icm|bluff|solver|preflop|postflop|plo)\b/.test(title)) {
    return 'strategy';
  }
  if (cat.includes('online') || /\b(online|pokerstars|ggpoker|betrivers|wsop online|clubwpt|wpt global|acr)\b/.test(title)) {
    return 'online';
  }
  if (cat.includes('industry') || /\b(casino|room|card room|law|legislation|award|deal|partnership|launch)\b/.test(title)) {
    return 'industry';
  }
  return 'tournament';
}

/**
 * Build structured Smarter.Poker editorial context for a single poker_news row.
 */
export function buildArticleEditorialContext(article) {
  if (!article || !article.title) return null;
  const key = resolveCategoryKey(article);
  const template = CATEGORY_BRIEFS[key] || CATEGORY_BRIEFS.tournament;
  const sourceName = String(article.source_name || 'Poker News Wire').trim();
  return {
    categoryKey: key,
    deskLabel: template.deskLabel,
    heading: 'Smarter.Poker Editorial Briefing & Study Context',
    attributionNote: `Curated And Indexed By The Smarter.Poker ${template.deskLabel}. Original Reporting Attributed To ${sourceName}.`,
    overview: template.overview,
    takeaways: template.takeaways,
    links: template.links,
    faqs: template.faqs,
  };
}
