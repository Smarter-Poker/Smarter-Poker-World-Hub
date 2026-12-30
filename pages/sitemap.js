/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CATEGORIZED HTML SITEMAP DIRECTORY (/sitemap)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Fast, statically generated human and crawler directory connecting every core
 * hub, all 51 US state poker guides, all 12 regional market guides, all 52 free
 * poker calculators, all 40 strategy lessons, all 30 official rules, all 15 game
 * variants, all 30 comparison pages, and all 15 open research studies within two
 * clicks of the Smarter.Poker homepage.
 *
 * House style: Title Case, zero em dashes.
 */
import Link from 'next/link';
import SEOHead from '../src/components/seo/SEOHead';
import UniversalHeader from '../src/components/ui/UniversalHeader';
import SmarterSeoMasthead from '../src/components/seo/SmarterSeoMasthead';
import SmarterAccountUnlockGate from '../src/components/seo/SmarterAccountUnlockGate';
import { SITE_URL, ORGANIZATION_ID } from '../src/lib/learn/learnSite.js';
import { STATE_CHARITY_GUIDES } from '../src/lib/growth/stateCharityGuides.mjs';

const CANONICAL_PATH = '/sitemap';
const CANONICAL_URL = `${SITE_URL}${CANONICAL_PATH}`;

const CHARITY_STATE_GUIDE_LINKS = STATE_CHARITY_GUIDES.map((g) => ({
  href: `/guides/charity-poker-by-state/${g.slug}`,
  label: `${g.name} (${g.code}) Charity Poker Fundraiser Guide`,
}));

const CORE_HUB_LINKS = [
  { href: '/', label: 'Smarter.Poker Home' },
  { href: '/hub', label: 'World Hub' },
  { href: '/hub/poker-near-me/lobby', label: 'Poker Near Me Live Venue Directory' },
  { href: '/hub/daily-tournaments', label: 'Daily Poker Tournaments' },
  { href: '/hub/tournaments/this-weekend', label: 'This Weekend Poker Tournaments' },
  { href: '/hub/events-calendar', label: 'Poker Events Calendar' },
  { href: '/hub/poker-series', label: 'Live Poker Series Schedules' },
  { href: '/hub/poker-tours', label: 'Major Poker Tours (WSOP, WPT, RGPS, MSPT)' },
  { href: '/freerolls', label: 'Daily Free Poker Freerolls' },
  { href: '/start/hub', label: 'Poker Organizer, Host, Charity & Club Setup Hub' },
  { href: '/start/home-game', label: 'Home Game Chip Calculator, TV Clock & QR Table-Tent Kit' },
  { href: '/start/poker-club', label: 'Poker Room Live Demand & Directory Claim Setup' },
  { href: '/start/charity-poker', label: 'Charity Poker Fundraiser Planner & Sponsor Page Builder' },
  { href: '/start/play-online', label: 'Private Online Poker Table Setup With Friends' },
  { href: '/start/casino-vendor', label: 'Casino Event Rental & Bar Poker League Partner Suite' },
  { href: '/start/campus-league', label: 'College, Campus & Corporate Poker Club League Suite' },
  { href: '/start/bar-league', label: 'Free Bar And Pub Poker League Clock, QR Check-In & Season Leaderboard' },
  { href: '/start/creator', label: 'Poker Content Creator, Streamer & Dealer Affiliate Partner Kit' },
  { href: '/charity', label: 'Public Charity Poker Fundraisers & Bar League Events Directory' },
  { href: '/leagues', label: 'Public Bar, Campus & Creator Poker Leagues And Regional Circuits Directory' },
  { href: '/templates/charity-poker-blind-structure', label: 'Printable 3.5-Hour Charity Poker Blind Structure Template' },
  { href: '/guides/charity-poker-by-state', label: '50-State & DC Charity Poker Fundraiser Organizer Guides' },
  { href: '/embed/home-game-clock', label: 'Embeddable Zero-Cookie Home Game TV Blind Clock Widget' },
  { href: '/embed/charity-calculator', label: 'Embeddable Zero-Cookie Charity Poker Fundraiser Calculator' },
  { href: '/embed/league-standings', label: 'Embeddable Zero-Cookie Poker League Season Standings Widget' },
  { href: '/embed/local-poker-nights', label: 'Embeddable Zero-Cookie Local Charity Galas & Bar Poker Calendar Widget' },
  { href: '/hub/home-games', label: 'Local Poker Home Games' },
  { href: '/hub/home-games/in', label: 'Poker Home Games By US State' },
  { href: '/hub/training', label: 'GTO Poker Training Platform' },
  { href: '/hub/training/spot-lab', label: 'Pro Spot & Range Lab (52-Card Runout Shift Matrix)' },
  { href: '/hub/training/diagnostic', label: '5-Minute GTO Diagnostic & BB/100 Leak Radar' },
  { href: '/hub/training/pvp-lobby', label: 'GTO PvP Ranked Duels & Blitz Match Lobby' },
  { href: '/hub/training/gto-vs-exploitative', label: 'GTO Versus Exploitative Strategy Trainer' },
  { href: '/hub/poker-academy', label: 'Zero-To-Hero Poker Academy (Free 100-Lesson Course)' },
  { href: '/hub/training/academy/felt-lab', label: 'The Felt Lab Interactive Practice Table' },
  { href: '/hub/preflop-charts', label: 'Interactive Preflop Charts' },
  { href: '/hub/bankroll-manager', label: 'Bankroll & Tax Manager' },
  { href: '/hub/toke-tracker', label: 'Poker Dealer Toke Tracker' },
  { href: '/hub/video-library', label: 'Poker Video Library' },
  { href: '/hub/video-library/archive', label: 'Poker Video Library Archive (All Curated Videos)' },
  { href: '/hub/news', label: 'Live Poker News' },
  { href: '/hub/news/archive', label: 'Poker News Archive (All Published Stories)' },
  { href: '/hub/club-arena', label: 'Poker Arena Private Online Clubs' },
  { href: '/hub/club-arena/help', label: 'Poker Arena Help Center' },
  { href: '/features/club-commander', label: 'Club Commander For Poker Room Operators' },
  { href: '/club-commander', label: 'Club Commander Poker Room Software Hub' },
  { href: '/club-commander/waitlist-software', label: 'Club Commander Waitlist Software' },
  { href: '/club-commander/tournament-director-clock', label: 'Club Commander Tournament Clock Software' },
  { href: '/club-commander/poker-room-displays', label: 'Club Commander TV Displays & Kiosks' },
  { href: '/club-commander/comps-and-promotions', label: 'Club Commander Comps & High Hands' },
  { href: '/club-commander/charity-and-social-clubs', label: 'Club Commander For Charity & Social Poker Clubs' },
  { href: '/club-commander/pricing', label: 'Club Commander Software Pricing & Hardware ROI' },
  { href: '/club-commander/vs-bravo-poker-live', label: 'Club Commander Vs. Bravo Poker Live' },
  { href: '/club-commander/vs-pokeratlas-tablecaptain', label: 'Club Commander Vs. PokerAtlas TableCaptain' },
  { href: '/club-commander/embeds', label: 'Club Commander Free Poker Room Website Embeds' },
  { href: '/club-commander/room-audit', label: 'Club Commander Free Poker Room Discoverability Audit' },
  { href: '/club-commander/blind-structures', label: 'Free Printable Poker Tournament Blind Structure Sheets' },
  { href: '/club-commander/payout-structures', label: 'Free Printable Poker Tournament Payout Structures' },
  { href: '/club-commander/2027-cardroom-benchmark', label: '2027 U.S. Cardroom Operations & Waitlist Benchmark Report' },
  { href: '/club-commander/international', label: 'International & Canadian Poker Room Management Software' },
  { href: '/club-commander/demo', label: 'Club Commander Live Interactive Browser Demo' },
  { href: '/club-commander/templates', label: 'Free Printable Poker Room Operator Templates & Checklists' },
  { href: '/club-commander/badges', label: 'Free Verified Poker Room & Club Commander Website Badges' },
  { href: '/club-commander/compare', label: 'Club Commander Vs. Bravo & TableCaptain Comparison Matrix' },
  { href: '/club-commander/startup-cost-calculator', label: 'Poker Room & Social Club Startup Cost Calculator' },
  { href: '/club-commander/hardware-guide', label: 'Club Commander Tablet & Smart TV Hardware Guide' },
  { href: '/club-commander/qr-posters', label: 'Free Print-Ready Poker Room Waitlist QR Posters' },
  { href: '/club-commander/api-docs', label: 'Club Commander Enterprise API & Open Dataset Docs' },
  { href: '/club-commander/best-poker-room-management-software', label: 'Best Poker Room Management Software For 2027 (Ranked)' },
  { href: '/club-commander/vs-lynx-poker', label: 'Club Commander Vs. LynxPoker (2027 Comparison)' },
  { href: '/club-commander/vs-the-tournament-director', label: 'Club Commander Vs. The Tournament Director (TD)' },
  { href: '/compare/best-poker-home-game-apps', label: 'Best Free Poker Home Game & Private Club Apps (2027)' },
  { href: '/compare/smarter-poker-vs-chips-of-fury', label: 'Smarter.Poker Vs. Chips Of Fury (2027 Comparison)' },
  { href: '/compare/smarter-poker-vs-pokerrrr-2', label: 'Smarter.Poker Vs. Pokerrrr 2 (2027 Private Clubs)' },
  { href: '/compare/best-free-gto-poker-trainers-2027', label: 'Best Free GTO Poker Trainers Online For 2027 (Ranked)' },
  { href: '/compare/smarter-poker-vs-live-poker-theory', label: 'Smarter.Poker Vs. Live Poker Theory (2027 Comparison)' },
  { href: '/compare/smarter-poker-vs-pokerstars-learn', label: 'Smarter.Poker Vs. PokerStars Learn (2027 Academy)' },
  { href: '/compare/best-poker-trivia-and-quiz-apps', label: 'Best Poker Trivia & Quiz Apps For 2027 (Ranked)' },
  { href: '/compare/best-free-poker-bankroll-tracker-apps', label: 'Best Free Poker Bankroll Tracker Apps For 2027 (Ranked)' },
  { href: '/compare/best-poker-dealer-toke-tracker-apps', label: 'Best Poker Dealer Toke Tracker Apps For 2027 (Ranked)' },
  { href: '/compare/best-ai-poker-coaches-2027', label: 'Best AI Poker Coaches & Hand Analyzers For 2027 (Ranked)' },
  { href: '/guides/how-to-run-a-poker-home-game-league', label: 'How To Run A Poker Home Game League In 2027 (Host Guide)' },
  { href: '/club-commander/global/toronto', label: 'Toronto & Ontario Poker Room Software' },
  { href: '/club-commander/global/montreal', label: 'Montreal & Quebec Poker Room Software' },
  { href: '/club-commander/global/calgary', label: 'Calgary & Alberta Poker Room Software' },
  { href: '/club-commander/global/vancouver', label: 'Vancouver & BC Poker Room Software' },
  { href: '/club-commander/global/london', label: 'London & UK Casino Poker Room Software' },
  { href: '/club-commander/global/manchester', label: 'Manchester & Northern UK Poker Software' },
  { href: '/club-commander/global/dublin', label: 'Dublin & Ireland Poker Club Software' },
  { href: '/club-commander/global/sydney', label: 'Sydney & Australia Poker Room Software' },
  { href: '/poker-rooms/near-airport', label: 'Poker Rooms Near Major U.S. Airports (12 Hubs)' },
  { href: '/poker-rooms/near-airport/las', label: 'Poker Rooms Near Las Vegas Airport (LAS)' },
  { href: '/poker-rooms/near-airport/lax', label: 'Poker Cardrooms Near Los Angeles Airport (LAX)' },
  { href: '/poker-rooms/near-airport/dfw', label: 'Texas Poker Clubs Near DFW Airport' },
  { href: '/poker-rooms/near-airport/aus', label: 'Poker Clubs Near Austin Airport (AUS)' },
  { href: '/poker-rooms/near-airport/iah', label: 'Houston Poker Clubs Near IAH Airport' },
  { href: '/poker-rooms/near-airport/mia', label: 'Poker Rooms Near Miami Airport (MIA)' },
  { href: '/poker-rooms/near-airport/fll', label: 'Poker Rooms Near Fort Lauderdale Airport (FLL)' },
  { href: '/poker-rooms/near-airport/tpa', label: 'Poker Rooms Near Tampa Airport (TPA)' },
  { href: '/poker-rooms/near-airport/phx', label: 'Poker Rooms Near Phoenix Airport (PHX)' },
  { href: '/poker-rooms/near-airport/ord', label: 'Poker Rooms Near Chicago O Hare Airport (ORD)' },
  { href: '/poker-rooms/near-airport/dtw', label: 'Poker Rooms Near Detroit Airport (DTW)' },
  { href: '/poker-rooms/near-airport/phl', label: 'Poker Rooms Near Philadelphia Airport (PHL)' },
  { href: '/poker-rooms/24-hour', label: '24-Hour & Late-Night U.S. Poker Rooms' },
  { href: '/poker-rooms/texas-time-rake-clubs', label: 'Texas Hourly Seat-Fee & No-Rake Poker Clubs' },
  { href: '/club-commander/migrate-from-bravo-poker-live', label: 'Migrate From Bravo Poker Live To Club Commander' },
  { href: '/club-commander/migrate-from-pokeratlas-tablecaptain', label: 'Migrate From PokerAtlas TableCaptain To Club Commander' },
  { href: '/club-commander/dealer-management-software', label: 'Club Commander Dealer Shift & Rotation Software' },
  { href: '/club-commander/home-game-and-league-software', label: 'Club Commander Poker League & Home Game Software' },
  { href: '/club-commander/states/texas', label: 'Texas Poker Club Management Software' },
  { href: '/club-commander/states/florida', label: 'Florida Cardroom Management Software' },
  { href: '/club-commander/states/california', label: 'California Cardroom Management Software' },
  { href: '/club-commander/states/nevada', label: 'Nevada & Las Vegas Poker Room Software' },
  { href: '/club-commander/cities/las-vegas', label: 'Las Vegas Casino Poker Room Software' },
  { href: '/club-commander/cities/austin', label: 'Austin Social Poker Club Software' },
  { href: '/club-commander/cities/houston', label: 'Houston Card House & Poker Club Software' },
  { href: '/club-commander/cities/los-angeles', label: 'Los Angeles Cardroom Operations Software' },
  { href: '/club-commander/cities/miami', label: 'Miami & South Florida Poker Room Software' },
  { href: '/club-commander/cities/tampa', label: 'Tampa Bay Cardroom Management Software' },
  { href: '/club-commander/cities/dallas', label: 'Dallas-Fort Worth Poker Club Software' },
  { href: '/club-commander/cities/san-antonio', label: 'San Antonio Card House Software' },
  { href: '/club-commander/cities/detroit', label: 'Detroit Casino & Charity Poker Software' },
  { href: '/club-commander/cities/atlantic-city', label: 'Atlantic City Casino Poker Room Software' },
  { href: '/club-commander/states/arizona', label: 'Arizona & Phoenix Poker Room Software' },
  { href: '/club-commander/states/washington', label: 'Washington Cardroom Management Software' },
  { href: '/club-commander/states/oregon', label: 'Oregon & Portland Poker Club Software' },
  { href: '/club-commander/cities/phoenix', label: 'Phoenix Casino Poker Room Software' },
  { href: '/club-commander/cities/san-diego', label: 'San Diego Cardroom Operations Software' },
  { href: '/club-commander/cities/bay-area', label: 'Bay Area & San Jose Cardroom Software' },
  { href: '/club-commander/cities/orlando', label: 'Orlando Poker Room Management Software' },
  { href: '/club-commander/cities/jacksonville', label: 'Jacksonville Cardroom Operations Software' },
  { href: '/club-commander/cities/chicago', label: 'Chicago Charity Poker Room Software' },
  { href: '/club-commander/cities/philadelphia', label: 'Philadelphia Casino Poker Room Software' },
  { href: '/club-commander/cities/pittsburgh', label: 'Pittsburgh Poker Room Management Software' },
  { href: '/club-commander/cities/columbus', label: 'Columbus Social Poker Club Software' },
  { href: '/club-commander/cities/cleveland', label: 'Cleveland Poker Room Operations Software' },
  { href: '/club-commander/cities/cincinnati', label: 'Cincinnati Tri-State Poker Room Software' },
  { href: '/club-commander/cities/oklahoma-city', label: 'Oklahoma City Casino Poker Software' },
  { href: '/club-commander/cities/tulsa', label: 'Tulsa Casino Poker Room Software' },
  { href: '/club-commander/cities/seattle', label: 'Seattle Cardroom Operations Software' },
  { href: '/club-commander/cities/portland', label: 'Portland Social Poker Club Software' },
  { href: '/es/club-commander', label: 'Club Commander En Espanol (Salas De Poker)' },
  { href: '/pt/club-commander', label: 'Club Commander Em Portugues (Clubes De Poker)' },
  { href: '/daily-tournaments/tonight', label: 'Poker Tournaments Tonight Near Me' },
  { href: '/daily-tournaments/plo', label: 'Daily PLO Poker Tournaments' },
  { href: '/daily-tournaments/guaranteed', label: 'Guaranteed Daily Poker Tournaments' },
  { href: '/daily-tournaments/seniors', label: 'Senior Poker Tournaments (50+)' },
  { href: '/hub/commander', label: 'Club Commander For Players' },
  { href: '/hub/commander/faq', label: 'Club Commander FAQ' },
  { href: '/hub/commander/venues', label: 'Live Poker Rooms' },
  { href: '/hub/commander/tournaments', label: 'Club Commander Tournaments' },
  { href: '/hub/commander/home-games', label: 'Club Commander Home Games' },
  { href: '/hub/commander/leagues', label: 'Club Commander Leagues' },
  { href: '/press', label: 'Press Kit And Product Links' },
  { href: '/hub/trivia', label: 'Poker Trivia' },
  { href: '/hub/trivia/endless', label: 'Endless Poker Trivia' },
  { href: '/hub/trivia/mixed', label: 'Mixed Poker Trivia' },
  { href: '/hub/trivia/time-attack', label: 'Poker Trivia Time Attack' },
  { href: '/daily-spot', label: 'Daily Poker Strategy Question' },
  { href: '/daily-tournaments/california/los-angeles', label: 'Los Angeles Daily Poker Tournaments' },
  { href: '/daily-tournaments/oklahoma/durant', label: 'Durant Daily Poker Tournaments' },
  { href: '/tools', label: 'All 52 Free Poker Calculators' },
  { href: '/learn', label: 'Poker Strategy Encyclopedia' },
  { href: '/learn/best-poker-players-of-all-time', label: 'Best Poker Players Of All Time' },
  { href: '/learn/hands', label: 'All 169 Starting Hand Guides' },
  { href: '/learn/matchups', label: 'Poker Hand Matchup Equity Guides' },
  { href: '/learn/famous-hands', label: 'Famous Poker Hands Analyzed' },
  { href: '/learn/positions', label: 'Poker Positions Strategy Guides' },
  { href: '/learn/board-textures', label: 'Flop Board Texture Guides' },
  { href: '/learn/formulas', label: 'Poker Math Formulas Directory' },
  { href: '/glossary', label: 'Poker Glossary & Definitions' },
  { href: '/poker-rooms', label: 'US Poker Rooms & Law Directory' },
  { href: '/poker-rooms/states', label: 'All 50 US States & DC Poker Guides' },
  { href: '/poker-rooms/guides', label: '12 US Regional Market Guides' },
  { href: '/poker-rooms/international', label: 'International Poker Destinations' },
  { href: '/research', label: 'Open Poker Industry Research & Datasets' },
  { href: '/research/plo5-plo6-starting-hand-equity', label: 'PLO5 And PLO6 Starting Hand Equity Tables' },
  { href: '/compare', label: 'Poker Platform & Room Comparisons' },
  { href: '/compare/decision-matrix', label: 'Poker Decision & Recommendation Matrix (20 Audited Scenarios)' },
  { href: '/reviews', label: 'Customer Reviews' },
  { href: '/authors', label: 'Editorial Desks & Quantitative Research Authors' },
  { href: '/authors/quantitative-solver-desk', label: 'Smarter.Poker Quantitative Solver Desk' },
  { href: '/authors/live-venue-intelligence-team', label: 'Smarter.Poker Live Venue Intelligence Team' },
  { href: '/authors/tournament-icm-research-group', label: 'Smarter.Poker Tournament And ICM Research Group' },
  { href: '/authors/ai-mcp-protocol-engineering', label: 'Smarter.Poker AI And MCP Protocol Engineering' },
  { href: '/rules', label: 'Official Poker Rules Directory' },
  { href: '/games', label: 'Poker Game Variants Guide' },
  { href: '/features', label: 'Platform Features Directory' },
  { href: '/about', label: 'About Smarter.Poker' },
  { href: '/facts', label: 'Verified Platform Facts & Clarifications' },
  { href: '/search', label: 'Sitewide Poker Search' },
];

const FEATURED_TOOL_LINKS = [
  { href: '/tools/poker-odds-calculator', label: 'Poker Odds & Multiway Equity Calculator' },
  { href: '/tools/pot-odds-calculator', label: 'Pot Odds & MDF Calculator' },
  { href: '/tools/icm-calculator', label: 'Tournament ICM & Bubble Factor Calculator' },
  { href: '/tools/bankroll-calculator', label: 'Bankroll & Risk Of Ruin Calculator' },
  { href: '/tools/push-fold-calculator', label: 'Nash Push/Fold Shove Chart Calculator' },
  { href: '/tools/preflop-ranges', label: '13x13 GTO Preflop Range Matrix' },
  { href: '/tools/spr-calculator', label: 'SPR & Geometric Bet Sizing Calculator' },
  { href: '/tools/rake-calculator', label: 'Live Cash Rake & Time Impact Calculator' },
  { href: '/tools/plo-bet-calculator', label: 'PLO Pot-Limit Bet Sizing Calculator' },
  { href: '/tools/plo-outs-calculator', label: 'PLO Wrap & Nut-Out Calculator' },
  { href: '/tools/variance-calculator', label: 'Poker Variance & Downswing Simulator' },
  { href: '/tools/poker-winrate-calculator', label: 'BB/100 To Hourly Winrate Converter' },
  { href: '/tools/poker-tax-calculator', label: 'US Poker W-2G Tax Calculator' },
  { href: '/tools/bounty-calculator', label: 'PKO & Mystery Bounty Equity Calculator' },
  { href: '/tools/chop-calculator', label: 'Final Table ICM & Chip Chop Calculator' },
  { href: '/tools/blind-structure-calculator', label: 'Home Game Blind Structure Builder' },
  { href: '/tools/side-pot-calculator', label: 'Multiway All-In Side Pot Calculator' },
  { href: '/tools/3bet-calculator', label: '3-Bet & 4-Bet Fold Equity Calculator' },
  { href: '/tools/staking-calculator', label: 'Tournament Staking & Markup Calculator' },
  { href: '/tools/payout-calculator', label: 'Tournament Payout Structure Calculator' },
  { href: '/tools/outs-calculator', label: 'Rule Of 2 And 4 Outs Calculator' },
  { href: '/tools/board-texture-analyzer', label: 'Flop Board Texture Analyzer' },
  { href: '/tools/m-ratio-calculator', label: 'Harrington M-Ratio & Zone Calculator' },
  { href: '/tools/gto-leak-finder', label: '60-Second GTO Poker Leak Finder Diagnostic' },
  { href: '/tools/odds/aa-vs-kk', label: 'AA Vs KK Preflop Odds & 150-Matchup Equity Library' },
  { href: '/tools/odds/qq-vs-aks', label: 'QQ Vs AKs Coin Flip Preflop Odds Calculator' },
  { href: '/tools/odds/jj-vs-ako', label: 'JJ Vs AKo Preflop Race Equity Breakdown' },
  { href: '/tools/embeds', label: 'Free Webmaster Calculator Embeds' },
];

const COMMERCIAL_COMPARE_HUB_LINKS = [
  { href: '/compare/finder', label: 'Interactive Free Poker Tool Finder' },
  { href: '/compare/smarter-poker-vs-meetup', label: 'Smarter.Poker Vs. Meetup For Poker Home Games' },
  { href: '/compare/club-commander-vs-pokeratlas', label: 'Club Commander Vs. PokerAtlas Operator Comparison' },
  { href: '/compare/best-free-gto-wizard-alternatives', label: 'Best Free GTO Wizard Alternatives' },
  { href: '/compare/best-free-plo-trainers-and-calculators', label: 'Best Free PLO Trainers & Calculators' },
  { href: '/compare/best-free-pko-bounty-calculators', label: 'Best Free PKO Bounty & ICM Calculators' },
  { href: '/compare/best-free-poker-preflop-charts-and-range-trainers', label: 'Best Free Poker Preflop Charts & Range Trainers' },
  { href: '/compare/best-free-online-poker-clubs-with-friends', label: 'Best Free Online Poker Clubs With Friends' },
  { href: '/compare/best-free-poker-odds-calculators', label: 'Best Free Poker Odds Calculators' },
  { href: '/compare/best-free-poker-icm-calculators', label: 'Best Free Poker ICM Calculators' },
  { href: '/compare/best-live-poker-room-finders', label: 'Best Live Poker Room Finders' },
  { href: '/compare/best-free-poker-courses', label: 'Best Free Poker Courses' },
  { href: '/es/calculadora-de-probabilidades-de-poker', label: 'Calculadora De Probabilidades De Póker (Español)' },
  { href: '/es/registro-de-propinas-para-dealers', label: 'Registro De Propinas Para Dealers (Español)' },
  { href: '/es/herramientas-poker', label: 'Calculadoras De Poker Gratis (Espanol)' },
  { href: '/pt/ferramentas-poker', label: 'Calculadoras De Poker Gratis (Portugues)' },
  { href: '/tools/plo-matchups/aakk-ds-vs-jt98-ds', label: 'PLO4 Matchup Guide: AAKK DS Vs JT98 DS' },
  { href: '/tools/push-fold/10bb-btn-push-fold', label: '10BB BTN Short-Stack Push/Fold Chart' },
];

export async function getStaticProps() {
  const [
    { ACADEMY_PHASES },
    { TOOL_HAND_MATCHUPS },
    { US_POKER_STATES, stateGuidePath },
    { POKER_MARKET_GUIDES, marketGuidePath },
    { LESSONS },
    { RESEARCH_REPORTS, researchPath },
    { POKER_RULES, rulePath },
    { POKER_VARIANTS, gameVariantPath },
    { COMPARE_PAGES, comparePath },
    { PLO_MATCHUP_SPOTS },
    { PUSH_FOLD_SPOTS },
    { reviewedGameId },
    { isFixedFlopGame },
    { TRAINING_LIBRARY },
  ] = await Promise.all([
    import('../src/content/academy/curriculum.js'),
    import('../src/content/tools/handMatchups.js'),
    import('../src/content/guides/states'),
    import('../src/content/guides/markets'),
    import('../src/content/learn/lessons'),
    import('../src/content/research/reports'),
    import('../src/content/rules/rules'),
    import('../src/content/games/variants'),
    import('../src/content/compare/pages'),
    import('../src/content/tools/ploMatchupSpots.mjs'),
    import('../src/content/tools/pushFoldSpots.mjs'),
    import('../src/lib/training/trainingReviewCoverage.mjs'),
    import('../src/lib/training/pioV31GameIds.mjs'),
    import('../src/data/TRAINING_LIBRARY'),
  ]);
  const academyCourses = [
    { href: '/hub/poker-academy', label: 'Zero-To-Hero Poker Academy Command Center (5 Phases, 20 Courses, 100 Lessons)' },
    { href: '/hub/training/academy/felt-lab', label: 'The Felt Lab Playable 6-Max Practice Table (Play Credits Only)' },
    ...ACADEMY_PHASES.flatMap((phase) =>
      (phase.courses || []).map((c) => ({
        href: `/hub/training/academy/${phase.id}/${c.id}`,
        label: `Course ${c.number}: ${c.title} (Phase ${phase.number}: ${phase.title})`,
      }))
    ),
  ];
  const topGtoDrills = TRAINING_LIBRARY
    .filter(game => reviewedGameId(game.id) && isFixedFlopGame(game.id))
    .map(game => ({ href: `/hub/training/drills/${game.id}`, label: `${game.name} (${game.category})` }));

  return {
    props: {
      academyCourses,
      charityStateGuides: CHARITY_STATE_GUIDE_LINKS,
      handMatchups: TOOL_HAND_MATCHUPS.map(item => ({
        href: item.path, label: `${item.handA} Vs ${item.handB} Equity`,
      })),
      states: US_POKER_STATES.map((s) => ({ href: stateGuidePath(s.slug), label: `${s.name} (${s.code})` })),
      markets: POKER_MARKET_GUIDES.map((m) => ({ href: marketGuidePath(m.slug), label: `${m.regionName} (${m.stateCode})` })),
      lessons: LESSONS.map((l) => ({ href: `/learn/${l.slug}`, label: l.title })),
      reports: RESEARCH_REPORTS.map((r) => ({ href: researchPath(r.slug), label: r.shortTitle })),
      rules: POKER_RULES.map((r) => ({ href: rulePath(r.slug), label: r.shortTitle || r.title })),
      variants: POKER_VARIANTS.map((v) => ({ href: gameVariantPath(v.slug), label: v.name || v.title })),
      ploMatchups: PLO_MATCHUP_SPOTS.map((spot) => ({
        href: `/tools/plo-matchups/${spot.slug}`,
        label: `${spot.title} (${spot.variantLabel})`,
      })),
      pushFoldCharts: PUSH_FOLD_SPOTS.map((spot) => ({
        href: `/tools/push-fold/${spot.slug}`,
        label: `${spot.title} (${spot.shovePct} Shove)`,
      })),
      topGtoDrills,
      comparisons: [
        ...COMMERCIAL_COMPARE_HUB_LINKS,
        ...COMPARE_PAGES.map((c) => ({ href: comparePath(c.slug), label: c.title })),
      ],
    },
  };
}

const isClubArenaHref = (href) =>
  typeof href === 'string' && (href === '/hub/club-arena' || /^\/hub\/club-arena[/?#]/.test(href));

function SitemapSection({ title, items }) {
  return (
    <section style={{ marginBottom: 32, padding: 22, background: '#0d1f33', border: '1px solid #2b4663', borderRadius: 0 }}>
      <h2 style={{ fontSize: 19, fontWeight: 700, color: '#f8fafc', margin: '0 0 14px 0' }}>
        {title} ({items.length})
      </h2>
      <ul
        style={{
          listStyle: 'none',
          padding: 0,
          margin: 0,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(240px, 100%), 1fr))',
          gap: '8px 16px',
        }}
      >
        {items.map((item) => (
          <li key={item.href} style={{ fontSize: 13.5, lineHeight: 1.5 }}>
            {isClubArenaHref(item.href) ? (
              <a href={item.href} style={{ color: '#38bdf8', textDecoration: 'none' }}>
                {item.label}
              </a>
            ) : (
              <Link prefetch={false} href={item.href} style={{ color: '#38bdf8', textDecoration: 'none' }}>
                {item.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function HtmlSitemapPage({
  academyCourses = [],
  charityStateGuides = CHARITY_STATE_GUIDE_LINKS,
  handMatchups = [],
  states = [],
  markets = [],
  lessons = [],
  reports = [],
  rules = [],
  variants = [],
  ploMatchups = [],
  pushFoldCharts = [],
  topGtoDrills = [],
  comparisons = [],
}) {
  const title = 'HTML Sitemap: Complete Smarter.Poker Directory';
  const description =
    'Browse all Smarter.Poker hubs, 51 US state poker guides, 52 free poker calculators, 40 GTO lessons, 30 rules, 15 research studies, and live venue directories.';

  const jsonLd = [
    {
      '@type': 'CollectionPage',
      '@id': `${CANONICAL_URL}#collection`,
      name: title,
      description,
      url: CANONICAL_URL,
      inLanguage: 'en-US',
      isAccessibleForFree: true,
      publisher: { '@id': ORGANIZATION_ID },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', '#sitemap-intro'],
      },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${CANONICAL_URL}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'HTML Sitemap', item: CANONICAL_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#070b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title="HTML Sitemap: Complete Smarter.Poker Directory"
        description={description}
        canonical={CANONICAL_PATH}
        jsonLd={jsonLd}
      />

      <UniversalHeader />

      <main style={{ maxWidth: 1120, margin: '0 auto', padding: '36px 20px 16px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 18 }}>
          <Link href="/" style={{ color: '#38bdf8', textDecoration: 'none' }}>Smarter.Poker</Link>
          {' / '}
          <span>HTML Sitemap</span>
        </nav>

        <div style={{ marginBottom: 22 }}>
          <SmarterSeoMasthead
            vertical="learn"
            eyebrow="Complete Smarter.Poker Directory"
            title="Smarter.Poker Complete HTML Sitemap Directory"
            lead="Direct Two-Click Navigation Across All 51 US State Guides, 52 Free Calculators, 169 Starting Hands, 30 Rules & 15 Studies."
            stats={[
              { label: 'US State Guides', value: `${states.length} States` },
              { label: 'Free Tools', value: '52 Calcs' },
              { label: 'Strategy Guides', value: `${lessons.length} Lessons` },
              { label: 'Account Tier', value: '100% Free' },
            ]}
            redirectPath="/sitemap"
            unlockKey="masthead-sitemap"
            primaryCtaLabel="Create Free Account"
            secondaryHref="/search"
            secondaryLabel="Search Full Corpus"
          />
        </div>

        <p id="sitemap-intro" style={{ fontSize: 15, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 28px 0' }}>
          Navigate Every Major Smarter.Poker Hub, All 51 US State &amp; DC Poker Legality Guides, Regional Market Briefs, Free Poker Calculators, GTO Strategy Lessons, Official Rules, Game Variants, Platform Comparisons, And Open Industry Research Studies. Machine-Readable XML Sitemaps Are Published At{' '}
          <a href="https://smarter.poker/sitemap_index.xml" style={{ color: '#38bdf8' }}>XML Sitemap Index</a>.
        </p>

        <SitemapSection title="Core Platform & Live Directory Hubs" items={CORE_HUB_LINKS} />
        <SitemapSection title="All 50 US States & DC Charity Poker Fundraiser Guides" items={charityStateGuides} />
        <SitemapSection title="Zero-To-Hero Poker Academy (Free 20-Course Interactive Curriculum)" items={academyCourses} />
        <SitemapSection title="All 50 US States & DC Poker Law & Tax Guides" items={states} />
        <SitemapSection title="US Regional Live Poker Market Guides" items={markets} />
        <SitemapSection title="Poker Hand Matchup Odds" items={handMatchups} />
        <SitemapSection title="Featured Free Poker Calculators & Tools" items={FEATURED_TOOL_LINKS} />
        <SitemapSection title="PLO4, PLO5, PLO6 & PLO8 Matchup Equity Guides" items={ploMatchups} />
        <SitemapSection title="Short-Stack (5BB To 20BB) Push/Fold Charts By Seat" items={pushFoldCharts} />
        <SitemapSection title="Flagship Interactive GTO Training Drills" items={topGtoDrills} />
        <SitemapSection title="GTO Poker Strategy Lessons" items={lessons} />
        <SitemapSection title="Open Poker Industry Research & Data Studies" items={reports} />
        <SitemapSection title="Official Poker Rules & Floor Rulings" items={rules} />
        <SitemapSection title="Poker Game Variants & Formats" items={variants} />
        <SitemapSection title="Poker Platform & Room Comparisons" items={comparisons} />

        <div style={{ marginTop: 28 }}>
          <SmarterAccountUnlockGate
            variant="dataset-export"
            context="html-sitemap"
            redirectPath="/sitemap"
          />
        </div>
      </main>
    </div>
  );
}
