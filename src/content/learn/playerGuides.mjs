/**
 * The four ranked player guides under /learn, once.
 *
 * Each page and its text version (/learn/<slug>.md) read the same rows. Until
 * 2026-12-22 the rows lived inside the pages, the pages linked to a text version,
 * and nothing served it: all four .md addresses answered 404.
 */

const BEST_POKER_PLAYERS_OF_ALL_TIME_ROWS = [
  {
    rank: 1,
    name: 'Phil Ivey',
    slug: 'phil-ivey',
    era: '2000s To Present',
    hallOfFame: 'Hall Of Fame 2017',
    specialty: 'All-Around Cash, Mixed Games & Tournaments',
    accolades: '11 WSOP Bracelets, Poker Hall Of Fame, Legendary High-Stakes Mixed & No-Limit Cash Record',
    whyGreat: 'Widely Regarded As The Most Complete Player In Poker History, Excelling Equally In High-Stakes Live Cash Games, Mixed Games, And Major Tournament Fields.',
  },
  {
    rank: 2,
    name: 'Phil Hellmuth',
    slug: 'phil-hellmuth',
    era: '1989 To Present',
    hallOfFame: 'Hall Of Fame 2007',
    specialty: 'No-Limit Hold’em Tournaments',
    accolades: '17 WSOP Bracelets (All-Time Record), 1989 WSOP Main Event Champion, Poker Hall Of Fame',
    whyGreat: 'Unmatched Longevity And Exploitative Reading Ability In Large-Field No-Limit Hold’em Tournaments Across Four Decades.',
  },
  {
    rank: 3,
    name: 'Daniel Negreanu',
    slug: 'daniel-negreanu',
    era: '1998 To Present',
    hallOfFame: 'Hall Of Fame 2014',
    specialty: 'Tournaments & Mixed Games',
    accolades: '7 WSOP Bracelets, 2 WPT Titles, 2x WSOP Player Of The Year, Poker Hall Of Fame',
    whyGreat: 'Combined Elite Live Hand-Reading With Modern GTO Study To Stay Competitive Against Every New Generation Of High-Roller Regulars.',
  },
  {
    rank: 4,
    name: 'Doyle Brunson',
    slug: null,
    era: '1950s To 2018',
    hallOfFame: 'Hall Of Fame 1988',
    specialty: 'High-Stakes Cash & Legacy Hold’em',
    accolades: '10 WSOP Bracelets, Back-To-Back WSOP Main Event Champion (1976-1977), Author Of Super/System',
    whyGreat: 'Godfather Of Modern Texas Hold’em Who Defined Aggressive Big-Bet Poker And Competed At The Highest Live Cash Stakes For Over 50 Years.',
  },
  {
    rank: 5,
    name: 'Erik Seidel',
    slug: null,
    era: '1988 To Present',
    hallOfFame: 'Hall Of Fame 2010',
    specialty: 'High Rollers & Mixed Tournaments',
    accolades: '10 WSOP Bracelets, WPT Champion, Poker Hall Of Fame, Over 35 Years At The Top',
    whyGreat: 'Model Of Quiet Adaptation Who Transitioned Smoothly From Old-School Limit Games To Modern Super High Roller GTO Fields.',
  },
  {
    rank: 6,
    name: 'Jason Koon',
    slug: 'jason-koon',
    specialty: 'Super High Roller MTTs & Short Deck',
    accolades: '10+ Triton Poker Titles, WSOP Bracelet Winner, Top-Tier Solver-Era Strategist',
    whyGreat: 'One Of The Defining Players Of The Modern Solver Era, Combining Deep Theoretical Precision With Fearless Pressure In High-Roller Fields.',
  },
  {
    rank: 7,
    name: 'Bryn Kenney',
    slug: null,
    specialty: 'Super High Roller Tournaments',
    accolades: 'All-Time Live Tournament Money Leader, WSOP Bracelet, Multiple Triton Titles',
    whyGreat: 'Consistent High-Roller Crusher Known For Creative Exploits And Deep Runs In The Largest Buy-In Events Worldwide.',
  },
  {
    rank: 8,
    name: 'Justin Bonomo',
    slug: null,
    specialty: 'Super High Rollers & Heads-Up',
    accolades: '3 WSOP Bracelets, Big One For One Drop Champion, Historic 2018 Tournament Run',
    whyGreat: 'Blended Online Multitabling Volume With Elite Live High-Roller Execution And Deep ICM Mastery.',
  },
  {
    rank: 9,
    name: 'Tom Dwan',
    slug: 'tom-dwan',
    specialty: 'Deep-Stack High-Stakes Cash Games',
    accolades: 'Icon Of High Stakes Poker, Full Tilt Nosebleeds, And Modern Ultra-Deep Live Cash',
    whyGreat: 'Revolutionized Deep-Stack No-Limit Hold’em Aggression And Multi-Street Bluffing In Televised And Private High-Stakes Games.',
  },
  {
    rank: 10,
    name: 'Doug Polk',
    slug: 'doug-polk',
    specialty: 'Heads-Up No-Limit Hold’em & Theory',
    accolades: '3 WSOP Bracelets Including High Roller For One Drop, Iconic Heads-Up Challenge Winner',
    whyGreat: 'Pioneered Balanced, Game-Theory-Driven Heads-Up No-Limit Hold’em And Helped Popularize Modern Solver Study Worldwide.',
  },
];

/** Players the ranking leaves out and the argument never does. */
const BEST_POKER_PLAYERS_OF_ALL_TIME_LEGENDS = [
  {
    name: 'Chip Reese',
    era: '1970s To 2007',
    hallOfFame: 'Hall Of Fame 1991',
    accolades: 'Winner Of The First $50,000 WSOP H.O.R.S.E. Event (2006), And The Name On The Poker Players Championship Trophy',
    whyGreat: 'Considered By High-Stakes Peers To Be The Greatest All-Around Cash Game Player Of The Modern Las Vegas Era.',
  },
  {
    name: 'Stu Ungar',
    era: '1980 To 1998',
    hallOfFame: 'Hall Of Fame 2001',
    accolades: '5 WSOP Bracelets, Three Of Them For Winning The WSOP Main Event (1980, 1981, 1997)',
    whyGreat: 'Known For Natural Hand-Reading And Intuitive Card Sense In No-Limit Hold’em Tournaments.',
  },
  {
    name: 'Johnny Chan',
    era: '1980s To Present',
    hallOfFame: 'Hall Of Fame 2002',
    accolades: '10 WSOP Bracelets, Back-To-Back Main Event Champion (1987, 1988) And 1989 Runner-Up',
    whyGreat: 'Reached Heads-Up Play In Three Straight WSOP Main Events, One Of The Most Dominant Stretches In Poker History.',
  },
  {
    name: 'Johnny Moss',
    era: '1949 To 1995',
    hallOfFame: 'Hall Of Fame 1979',
    accolades: '9 WSOP Bracelets Including Three Main Event Titles (1970, 1971, 1974)',
    whyGreat: 'Known As The Grand Old Man Of Poker, He Helped Establish The World Series Of Poker.',
  },
  {
    name: 'Stephen Chidwick',
    era: '2010s To Present',
    hallOfFame: 'Active Modern Era',
    accolades: 'A Decade Of Top Results In $25K To $250K Buy-In Fields',
    whyGreat: 'A Benchmark For The Solver Era, Alongside Bryn Kenney, Justin Bonomo, Jason Koon, And Isaac Haxton.',
  },
];

const BEST_POKER_PLAYERS_OF_ALL_TIME_FAQS = [
  {
    q: 'Who Is Widely Considered The Best Poker Player Of All Time?',
    a: 'Most Poker Historians And Pros Name Phil Ivey For All-Around Mastery Across Cash Games, Mixed Games, And Tournaments, While Phil Hellmuth Holds The All-Time Record With 17 WSOP Bracelets.',
  },
  {
    q: 'How Do Experts Compare Cash Game Legends Against Tournament Champions?',
    a: 'Evaluators Weigh Four Pillars: Longevity Across Eras, Multi-Variant Versatility (Hold’em, PLO, And Mixed Games), Performance In High-Stakes Cash Games, And Consistency In Elite Tournament Fields.',
  },
  {
    q: 'Who Are The Best Modern Solver-Era Poker Players?',
    a: 'Jason Koon, Justin Bonomo, Bryn Kenney, Stephen Chidwick, And Doug Polk Lead The Modern Solver Era By Pairing GTO Foundations With High-Stakes Live Exploits.',
  },
  {
    q: 'How Do Modern GTO Poker Pros Compare To Classic Poker Legends?',
    a: 'Modern Super High Roller Specialists Train With Solvers, ICM Simulators, And Exact Preflop Ranges, So Today’s Baseline Skill Is Higher Than In Previous Eras. Legends Like Doyle Brunson, Chip Reese, And Stu Ungar Pioneered The Concepts And Beat Their Contemporaries Without Software.',
  },
  {
    q: 'How Can Beginners Study The Same Concepts Top Poker Pros Use?',
    a: 'Start Free In The Smarter.Poker Zero-To-Hero Poker Academy For Rules, Hand Rankings, Position, And Pot Odds, Then Watch Verified Pro Hand Breakdowns In The Video Library.',
  },
];

const BEST_TOURNAMENT_POKER_PLAYERS_ROWS = [
  { rank: 1, name: 'Jason Koon', slug: 'jason-koon', specialty: 'Triton & Super High Roller MTTs', summary: 'One Of The Most Complete Modern Tournament Strategists With 10+ Triton Titles, A WSOP Bracelet, And Elite ICM Execution.' },
  { rank: 2, name: 'Bryn Kenney', slug: null, specialty: 'All-Time Live Tournament Earnings', summary: 'Longtime Leader On Poker’s All-Time Live Tournament Money List With Deep Finishes Across Triton, WSOP, And Global High Rollers.' },
  { rank: 3, name: 'Stephen Chidwick', slug: null, specialty: 'Global High Roller Consistency', summary: 'Widely Voted By Elite Pros As The Toughest Regular In Super High Roller Fields Thanks To Unshakeable Solver Fundamentals.' },
  { rank: 4, name: 'Justin Bonomo', slug: null, specialty: 'Super High Rollers & Big One For One Drop', summary: 'Three-Time WSOP Bracelet Winner Who Delivered One Of The Greatest Single-Year Live Tournament Runs In 2018.' },
  { rank: 5, name: 'Phil Hellmuth', slug: 'phil-hellmuth', specialty: 'Large-Field WSOP Tournaments', summary: 'Unrivaled 17 WSOP Bracelets Driven By Disciplined Exploitative Adjustments Against Massive Amateur And Pro Fields.' },
  { rank: 6, name: 'Daniel Negreanu', slug: 'daniel-negreanu', specialty: 'WSOP, WPT & Mixed-Game MTTs', summary: 'Seven WSOP Bracelets, Two WPT Championships, And Decades Of Elite Live Reads Paired With Modern GTO Preparation.' },
  { rank: 7, name: 'Erik Seidel', slug: null, specialty: 'Four-Decade Tournament Longevity', summary: 'Ten WSOP Bracelets And A Seamless Evolution From 1980s Freezeouts To Modern Super High Roller Final Tables.' },
  { rank: 8, name: 'Isaac Haxton', slug: null, specialty: 'GTO High Rollers & ICM Final Tables', summary: 'Former Online SNG Pioneer Who Became One Of The Most Feared Live High-Roller Tournament Champions Worldwide.' },
];

const BEST_TOURNAMENT_POKER_PLAYERS_FAQS = [
  {
    q: 'Who Is The Best Tournament Poker Player In The World?',
    a: 'In Modern Super High Roller Fields, Jason Koon, Stephen Chidwick, Bryn Kenney, And Isaac Haxton Lead The Debate, While Phil Hellmuth And Erik Seidel Hold Historic Multi-Decade Resumes.',
  },
  {
    q: 'What Skill Separates Elite Tournament Players From Cash Players?',
    a: 'Independent Chip Model (ICM) Mastery, Bubble Pressure, Short-Stack Push/Fold Precision, And Final Table Pay-Jump Adjustments Separate Top MTT Champions.',
  },
  {
    q: 'How Can Players Train Tournament ICM Spots Free?',
    a: 'Use Smarter.Poker’s Free ICM Calculator, Final Table Simulator, And 2027 Tournament Series Schedules (RunGood, WSOP, WPT, MSPT) With Zero Subscription.',
  },
];

const BEST_CASH_GAME_POKER_PLAYERS_ROWS = [
  { rank: 1, name: 'Phil Ivey', slug: 'phil-ivey', format: 'Live Mixed & Nosebleed Hold’em/PLO', summary: 'Feared Across Bobby’s Room, Macau Super High Stakes, And Online Nosebleeds For Relentless Hand-Reading And Fearless River Pressure.' },
  { rank: 2, name: 'Chip Reese', slug: null, format: 'High-Stakes Mixed Cash Games', summary: 'Widely Regarded By His Peers As The Greatest All-Around Live Cash Game Player Of The Pre-Solver Era And Inaugural 50K H.O.R.S.E. Champion.' },
  { rank: 3, name: 'Doyle Brunson', slug: null, format: 'Deep-Stack No-Limit & Mixed Cash', summary: 'Sustained Over Five Decades At The Highest Live Cash Stakes In Las Vegas While Authoring Super/System.' },
  { rank: 4, name: 'Linus Loeliger (LLinusLLove)', slug: null, format: '6-Max Online GTO No-Limit Hold’em', summary: 'Set The Modern Theoretical Standard In Tough 6-Max High-Stakes Online Cash Games Through Solver Precision And Creative River Exploits.' },
  { rank: 5, name: 'Tom Dwan', slug: 'tom-dwan', format: 'Deep-Stack Live & Televised Cash', summary: 'Redefined Multi-Street Deep-Stack Aggression On High Stakes Poker, Poker After Dark, And Macau Private Cash Games.' },
  { rank: 6, name: 'Patrik Antonius', slug: null, format: 'High-Stakes Live & Online PLO/NLH', summary: 'Two Decades Of Composed, Ultra-Deep Cash Game Excellence Across Both Online Nosebleeds And Televised Million-Dollar Pots.' },
  { rank: 7, name: 'Phil Galfond', slug: null, format: 'Pot-Limit Omaha High-Stakes Cash', summary: 'Master Of Deep-Stack Pot-Limit Omaha And Multi-Million-Dollar Heads-Up PLO Challenges.' },
  { rank: 8, name: 'Garrett Adelstein', slug: 'garrett-adelstein', format: 'Modern Livestreamed High-Stakes NLH', summary: 'Dominated Southern California Deep-Stack Livestreamed Cash Games With Disciplined Range Construction And Relentless Thin Value.' },
];

const BEST_CASH_GAME_POKER_PLAYERS_FAQS = [
  {
    q: 'Who Is The Best Cash Game Poker Player Of All Time?',
    a: 'Phil Ivey And Chip Reese Share Top Consensus Honors For Live Mixed And High-Stakes Cash Games, While Linus Loeliger Leads The Modern Online 6-Max GTO Cash Era.',
  },
  {
    q: 'How Does Cash Game Strategy Differ From Tournament Strategy?',
    a: 'Cash Games Play Deep-Stacked (100BB To 500BB+) With Zero ICM Bubble Pressure, Rewarding Postflop Range Construction, Nut Advantage, And Multi-Street Bet Sizing.',
  },
  {
    q: 'Where Can Players Practice 6-Max Cash Game Spots Free?',
    a: 'Practice 6-Max Cash Decisions Free In The Smarter.Poker Felt Lab And 100-Lesson Poker Academy With Zero Paywalls Or Real-Money Risk.',
  },
];

const MOST_WSOP_BRACELETS_ROWS = [
  { rank: 1, name: 'Phil Hellmuth', bracelets: 17, slug: 'phil-hellmuth', era: '1989-2023', note: 'All-Time WSOP Bracelet Record Holder Including The 1989 Main Event And 2012 WSOPE Main Event.' },
  { rank: 2, name: 'Phil Ivey', bracelets: 11, slug: 'phil-ivey', era: '2000-2024', note: 'Sole Second Place On The All-Time List With Bracelets Across Mixed Games, Omaha, Stud, And Lowball.' },
  { rank: 3, name: 'Doyle Brunson', bracelets: 10, slug: null, era: '1976-2005', note: 'Two-Time WSOP Main Event Champion And Godfather Of Modern No-Limit Texas Hold’em.' },
  { rank: 4, name: 'Johnny Chan', bracelets: 10, slug: null, era: '1985-2005', note: 'Back-To-Back WSOP Main Event Champion (1987-1988) And One Of Poker’s Most Feared Tournament Finishers.' },
  { rank: 5, name: 'Erik Seidel', bracelets: 10, slug: null, era: '1992-2023', note: 'Four Decades Of Elite WSOP Consistency Spanning Classic Limit Games To Modern Super High Rollers.' },
  { rank: 6, name: 'Johnny Moss', bracelets: 9, slug: null, era: '1970-1988', note: 'Three-Time WSOP Main Event Champion And Original Pioneer Of The World Series Of Poker.' },
  { rank: 7, name: 'Daniel Negreanu', bracelets: 7, slug: 'daniel-negreanu', era: '1998-2024', note: 'Winner Of The 2024 Poker Players Championship And Two-Time WSOP Player Of The Year.' },
  { rank: 8, name: 'Scott Seiver', bracelets: 7, slug: null, era: '2008-2024', note: '2024 WSOP Player Of The Year Who Captured Three Bracelets In A Single Summer.' },
  { rank: 9, name: 'John Hennigan', bracelets: 7, slug: null, era: '2002-2024', note: 'Poker Hall Of Famer Known For Elite Mixed-Game And Seven-Card Stud Mastery.' },
  { rank: 10, name: 'Billy Baxter', bracelets: 7, slug: null, era: '1975-2002', note: 'Dominant Lowball Specialist With Seven Bracelets All Won In Deuce-To-Seven And Ace-To-Five Variants.' },
];

const MOST_WSOP_BRACELETS_FAQS = [
  {
    q: 'Who Has The Most WSOP Bracelets Of All Time?',
    a: 'Phil Hellmuth Leads All Players With 17 World Series Of Poker Bracelets, Six Ahead Of Second-Place Phil Ivey With 11.',
  },
  {
    q: 'How Many Players Have Won 10 Or More WSOP Bracelets?',
    a: 'Five Players Have Reached Double-Digit WSOP Bracelets: Phil Hellmuth (17), Phil Ivey (11), Doyle Brunson (10), Johnny Chan (10), And Erik Seidel (10).',
  },
  {
    q: 'Can Beginners Prepare For Live WSOP Tournaments Free Online?',
    a: 'Yes. Smarter.Poker Offers A 100% Free 100-Lesson Poker Academy, Free ICM And Push/Fold Calculators, And Full 2027 WSOP And WSOP Circuit Schedule Hubs.',
  },
];

export const PLAYER_GUIDES = Object.freeze({
  'best-poker-players-of-all-time': Object.freeze({
    title: "Who Is The Best Poker Player Of All Time?",
    intro: "Debating The Greatest Poker Players Of All Time Means Comparing Four Distinct Disciplines: All-Around Cash Game Dominance, WSOP Tournament Longevity, Mixed-Game Mastery, And Modern Solver-Era High Rollers. Below Is Our Ranked Breakdown Of The 10 Legends Who Defined The Game, With Direct Links To Watch Their Verified Hand Breakdowns.",
    rows: BEST_POKER_PLAYERS_OF_ALL_TIME_ROWS,
    legends: BEST_POKER_PLAYERS_OF_ALL_TIME_LEGENDS,
    faqs: BEST_POKER_PLAYERS_OF_ALL_TIME_FAQS,
  }),
  'best-tournament-poker-players': Object.freeze({
    title: "Best Tournament Poker Players Of All Time",
    intro: "Multi-Table Tournaments Demand Short-Stack Precision, Bubble Aggression, And Final Table ICM Mastery. These Eight Champions Defined Both Historic WSOP Eras And Modern Super High Roller Tours.",
    rows: BEST_TOURNAMENT_POKER_PLAYERS_ROWS,
    faqs: BEST_TOURNAMENT_POKER_PLAYERS_FAQS,
  }),
  'best-cash-game-poker-players': Object.freeze({
    title: "Best Cash Game Poker Players Of All Time",
    intro: "High-Stakes Cash Games Strip Away Tournament Variance And Test Deep-Stack Postflop Mastery Every Hand. These Eight Legends Defined Live Bobby’s Room Battles, Televised Nosebleeds, And Modern 6-Max Online Cash Games.",
    rows: BEST_CASH_GAME_POKER_PLAYERS_ROWS,
    faqs: BEST_CASH_GAME_POKER_PLAYERS_FAQS,
  }),
  'most-wsop-bracelets': Object.freeze({
    title: "Most WSOP Bracelets Of All Time",
    intro: "Winning A Single World Series Of Poker Gold Bracelet Defines A Career. Only Ten Legends In Poker History Have Captured Seven Or More Bracelets Across Decades Of Live And Mixed-Game Competition.",
    rows: MOST_WSOP_BRACELETS_ROWS,
    faqs: MOST_WSOP_BRACELETS_FAQS,
  }),
});

/** The text version of one guide, or null for a slug that is not one. */
export function renderPlayerGuideMarkdown(slug) {
  const guide = Object.hasOwn(PLAYER_GUIDES, slug) ? PLAYER_GUIDES[slug] : null;
  if (!guide) return null;
  const site = 'https://smarter.poker';
  const lines = [
    `# ${guide.title}`,
    '',
    `> Source: [${guide.title} on Smarter.Poker](${site}/learn/${slug})`,
    '',
    guide.intro,
    '',
    '## The Ranking',
    '',
  ];
  for (const row of guide.rows) {
    const about = [
      row.bracelets && `${row.bracelets} WSOP Bracelets`,
      row.era,
      row.hallOfFame,
      row.specialty,
      row.format,
      row.accolades,
    ].filter(Boolean);
    lines.push(`${row.rank}. **${row.name}** (${about.join('; ')}): ${row.summary || row.whyGreat || row.note}`);
    if (row.slug) lines.push(`   - Hand Breakdowns: ${site}/hub/video-library/players/${row.slug}`);
  }
  if (guide.legends) {
    lines.push('', '## Other Legends In The Argument', '');
    for (const row of guide.legends) lines.push(`- **${row.name}** (${[row.era, row.hallOfFame, row.accolades].join('; ')}): ${row.whyGreat}`);
  }
  lines.push('', '## Questions And Answers', '');
  for (const faq of guide.faqs) lines.push(`### ${faq.q}`, '', faq.a, '');
  lines.push('## Related Guides', '');
  for (const other of Object.keys(PLAYER_GUIDES))
    if (other !== slug) lines.push(`- [${PLAYER_GUIDES[other].title}](${site}/learn/${other}) ([Markdown](${site}/learn/${other}.md))`);
  lines.push('');
  return lines.join('\n');
}
