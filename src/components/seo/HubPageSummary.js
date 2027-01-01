/* ═══════════════════════════════════════════════════════════════════════════
   HUB PAGE SUMMARY - the words a crawler reads on a hub product page
   ═══════════════════════════════════════════════════════════════════════════

   AEO PHASE 3 (2026-09-17). The World Hub publishes about thirty /hub routes
   in the sitemap at priority 0.7 to 0.9. Measured on production, with every
   script stripped, most of them were navigation chrome and nothing else:

       /hub                      31 words, NO heading at all
       /hub/bankroll-manager     51 words
       /hub/home-games           59 words
       /hub/poker-near-me/lobby  78 words

   Googlebot runs JavaScript and eventually sees the app. The crawlers that
   decide what ChatGPT, Claude, Perplexity and Meta AI may cite do not, and
   Bing does not at scale. To all of them these pages said nothing, which is
   the same hole scripts/prerender-public-routes.mjs closed for Club Arena.

   This is the same answer the landing page already uses
   (src/components/landing/LandingProductSummary.js): real page content,
   rendered on the server, that says what the page is and links the routes
   under it. It is NOT hidden text. Hidden text is a spam signal; this copy
   is meant to be read, sits at the end of the page in the normal flow, and
   uses the page's own type and colours.

   Copy follows the house rule: Title Case, no em dashes
   (scripts/ci/check-title-case.mjs, scripts/ci/check-ui-text.mjs). Keep the
   definitions in step with LandingProductSummary: an AI engine repeats the
   definition it sees most often, so the two must not drift.
   ═══════════════════════════════════════════════════════════════════════════ */

import Head from 'next/head';
import Link from 'next/link';
import { summarySchema } from '../../lib/seo/summarySchema';
import { SCHEMA_ROUTES } from '../../lib/seo/summarySchema';
import { HOME_GAME_BENEFITS, HOME_GAME_HOST, HOME_GAME_PRICE } from '../../lib/home-games/signupIntent.mjs';
import SmarterConversionCta from './SmarterConversionCta';
import SmarterScheduleAlertBar from './SmarterScheduleAlertBar';
import { currentRoomLabel } from '../../lib/venueClaims.mjs';
import { useWithVenueStats } from '../../lib/venueStatsContext.mjs';
import { WEEKLY_TOURNAMENT_LABEL } from '../../lib/research/tournamentDirectoryFacts.mjs';
import { POKER_TAX_ILLUSTRATIVE_FIGURES, POKER_TAX_LOSS_RULE_SHORT } from '../../lib/poker/tools/poker-tax-calculator.mjs';


/**
 * One entry per hub surface this component serves. `heading` is rendered as
 * an H2 unless the page has no heading of its own, in which case the page
 * asks for `as="h1"`.
 */
export const HUB_PAGE_SUMMARIES = {
  hub: {
    heading: 'The Smarter Poker World Hub',
    lead:
      'The World Hub Is The Command Center For Smarter Poker, A Free Online Poker Platform From Smarter Software Inc. Every Product Below Opens From Here: GTO Training, Private Poker Clubs, A Live Poker Room Directory, Home Games, A Bankroll Manager And The Community Feed. Smarter.Poker Is Free To Play: Club Chips Are Play Credits With No Cash Value, And Diamonds Are Play-Money Virtual Currency With No Cash Value.',
    links: [
      { name: 'Zero-To-Hero Poker Academy', href: '/hub/poker-academy', text: 'Always-Free 5-Phase, 20-Course, 100-Lesson Interactive Beginner-To-Winner Poker Course With The Playable Felt Lab.' },
      { name: 'Poker Arena', href: '/hub/club-arena', text: 'Private Online Poker Clubs With Chips, Tournaments And Hand Histories.' },
      { name: 'Club Commander', href: '/hub/commander', text: 'Live Poker Room Waitlists, Tournament Clocks And Seat Alerts.' },
      { name: 'GTO Training', href: '/hub/training', text: 'Over 100 Scenario Games With Solver-Grade Hand Analysis.' },
      { name: 'Personal Poker Assistant', href: '/hub/personal-assistant', text: 'Leak Finder, Hand Review And The Virtual Sandbox.' },
      { name: 'Poker Near Me', href: '/hub/poker-near-me/lobby', text: 'Live Poker Rooms And Card Rooms By State And City.' },
      { name: 'Home Games', href: '/hub/home-games', text: 'Find And Host Home Poker Games Near You.' },
      { name: 'Bankroll Manager', href: '/hub/bankroll-manager', text: 'Track Sessions, Results And Your Bankroll Over Time.' },
      { name: 'Poker App Comparisons', href: '/compare', text: 'How These Products Compare With The Alternatives, With Sources.' },
      { name: 'Platform Features', href: '/features', text: 'All Fifteen Smarter.Poker Verticals And Plain-Text Markdown Specs.' },
      { name: 'Original Poker Research', href: '/research', text: 'Computed Poker Math, US Tax Rules, A Dated Tournament Buy-In Index And Guides To Rake.' },
      { name: 'Poker Trivia', href: '/hub/trivia', text: 'Poker Quiz Games With Leaderboards: Some Rooms Are Free, Challenges Cost Diamonds To Enter.' },
      { name: 'Install App Guide', href: '/hub/install', text: 'Add Smarter Poker To Your iPad, iPhone Or Android Home Screen.' },
    ],
  },
  'home-games': {
    heading: 'About Home Games On Smarter Poker',
    lead:
      'Home Games Is The Smarter Poker Directory Of Private Home Poker Games. Find Games Near You By State And City, See The Stakes, Format And Schedule A Host Has Published, Ask To Join, And Host Your Own Game With A Public Page Players Can Find. Browsing And Hosting Are Free. Contact The Host Directly For The Address.',
    links: [
      { name: 'Poker Near Me', href: '/hub/poker-near-me/lobby', text: 'Live Poker Rooms, Card Rooms And Casinos By State And City.' },
      { name: 'Poker Arena', href: '/hub/club-arena', text: 'Take The Game Online In A Private Club With Chips And Hand Histories.' },
      { name: 'Club Commander', href: '/hub/commander', text: 'Run A Venue Or A Recurring Game With Waitlists And Tournament Clocks.' },
      { name: 'Home Games By State', href: '/hub/home-games/in', text: 'Every State And City With A Published Home Game, One Page Each.' },
    ],
  },
  'poker-tours': {
    heading: 'About The Poker Tours Directory',
    lead:
      'Poker Tours Is The Smarter Poker Directory Of Travelling Tournament Circuits. Each Tour Has Its Own Page With The Stops It Is Playing, The Events At Each Stop, Buy Ins, Start Times And Results As They Land. Clear Your Filters To Browse House Series At A Single Venue. Everything Here Is Free To Read And Nothing On Smarter Poker Is Real-Money Gambling.',
    links: [
      { name: 'Poker Series', href: '/hub/poker-series', text: 'Every Individual Tournament Series Running Now Or Coming Up, With Schedules.' },
      { name: 'Events Calendar', href: '/hub/events-calendar', text: 'Single Tournaments And Dailies Across Every Venue In The Directory.' },
      { name: 'Poker Venues', href: '/hub/poker-near-me/venues', text: 'The Rooms And Casinos These Tours Stop At, By State And City.' },
    ],
  },
  'poker-series': {
    heading: 'About The Poker Series Directory',
    lead:
      'Poker Series Is The Smarter Poker Directory Of Individual Tournament Series. Each Series Has Its Own Page Carrying The Venue, The Dates It Runs, The Events On Its Schedule And The Buy Ins, Whether It Belongs To A Travelling Tour Or Is Run By One Room. Series Pages Are Free To Read And Nothing On Smarter Poker Is Real-Money Gambling.',
    links: [
      { name: 'Poker Tours', href: '/hub/poker-tours', text: 'The Travelling Circuits These Series Belong To, Stop By Stop.' },
      { name: 'Events Calendar', href: '/hub/events-calendar', text: 'Single Tournaments And Dailies Across Every Venue In The Directory.' },
      { name: 'Poker Venues', href: '/hub/poker-near-me/venues', text: 'The Rooms And Casinos Running These Series, By State And City.' },
    ],
  },
  training: {
    heading: 'About GTO Training On Smarter Poker',
    lead:
      'Practice With Solved Flop Decisions, Poker Math And Mental Game Scenarios. The Server Grades Each Answer. Solver Drills Use The Strategy For The Specified Hand And Ranges. Math Exercises Use The Given Numbers. Mental Game Questions Ask Which Response Fits The Situation. The First Three Levels Of Each Game Are Free. Higher Levels, Autopilot And Some Chart Sets Need VIP Or A Diamond Day Pass. Smarter Poker Is Free To Play Throughout.',
    links: [
      { name: 'Zero-To-Hero Poker Academy', href: '/hub/poker-academy', text: 'Always-Free 5-Phase, 20-Course, 100-Lesson Interactive Curriculum With 10 Skill Labs And The Playable Felt Lab.' },
      { name: 'Pro Spot & Range Lab', href: '/hub/training/spot-lab', text: 'Inspect 52-Card Runout Shift Matrices, Equity Realization, And Solver Lines.' },
      { name: 'GTO Diagnostic & Leak Index', href: '/hub/training/diagnostic', text: 'Measure Position-By-Street Accuracy Heatmaps And Priority Leak Drills.' },
      { name: 'PvP GTO Arena & Blitz Duels', href: '/hub/training/pvp-lobby', text: 'Compete In Ranked Heads-Up GTO Duels And Blitz Rooms With Elo Ratings.' },
      { name: 'Free ICM & PKO Bounty Calculator', href: '/hub/training/icm-calculator', text: 'Compute 9-Player Malmuth-Harville ICM Equity, PKO Bounties, And Bubble Factors.' },
      { name: 'Free NLH & PLO Equity Calculator', href: '/hub/training/equity-calculator', text: 'Compare Multiway 2 To 6 Player Holdem, PLO4, PLO5, PLO6, And PLO8 Equities With MDF.' },
      { name: 'Multi-Table GTO Simulator', href: '/hub/training/multi-table', text: 'Train Across 2 To 4 Simultaneous NLH And PLO Tables With Live EV Tracking.' },
      { name: 'GTO Vs Exploitative Strategy', href: '/hub/training/gto-vs-exploitative', text: 'Compare Solver Baselines Against Node-Locked Exploitative Adjustments.' },
      { name: 'Best Free GTO Wizard Alternatives', href: '/compare/best-free-gto-wizard-alternatives', text: 'Side-By-Side Feature And Pricing Comparison Of Free GTO Poker Trainers.' },
      { name: 'Jarvis Training Insights', href: '/hub/training/jarvis', text: 'A Priority Leak Curriculum Ranked By EV Loss From Your Recorded Sessions.' },
      { name: 'Hand History Upload', href: '/hub/training/hand-history-upload', text: 'Bring Real Sessions In And Have Them Read For Leaks.' },
      { name: 'Solutions Library', href: '/hub/training/solutions', text: 'Audited PioSOLVER Flop Solutions With Action Frequencies And Hand-Class EV.' },
      { name: 'Weak Spot Autopilot', href: '/hub/training/autopilot', text: 'Stream Continuous Drills Targeting Your Lowest-Accuracy Positions.' },
      { name: 'Guided Coach Mode', href: '/hub/training/coach-mode', text: 'Six Guided Strategy Lessons, Each With A Practice Quiz.' },
      { name: 'Solver Spot Study', href: '/hub/training/spot-trainer', text: 'Inspect Answer-Revealed Solver Policies At Your Own Pace.' },
      { name: 'Tournament ICM Simulator', href: '/hub/training/icm-simulator', text: 'Turn Stacks And Payouts Into Malmuth-Harville Prize Equity.' },
      { name: 'Final Table Simulator', href: '/hub/training/final-table-sim', text: 'Play Final Table Spots And Review Each Decision.' },
      { name: 'Hand Lab Analyzer', href: '/hub/training/hand-lab', text: 'Hand Versus Hand Equity For Holdem And PLO On Any Board.' },
      { name: 'Position Mastery Heatmap', href: '/hub/training/position-mastery', text: 'Track Solver Accuracy Across All Six Table Positions.' },
      { name: 'Weakness Scanner', href: '/hub/training/weakness-scanner', text: 'Pinpoint Expected Value Leaks By Street And Scenario Category.' },
      { name: 'Custom Drill Builder', href: '/hub/training/drill-builder', text: 'Assemble Filtered Practice Sessions By Position, Street And Stack.' },
      { name: 'Spaced-Repetition Flashcards', href: '/hub/training/flashcards', text: 'Memorize GTO Frequencies With SuperMemo SM-2 Scheduling.' },
      { name: '6-Max Preflop Browser', href: '/hub/training/preflop-charts', text: 'Compare 100BB Raise-First-In, Versus 3-Bet And Big Blind Defense Charts.' },
      { name: 'Multiway Preflop Ranges', href: '/hub/training/multiway-preflop', text: 'Authored 3-Way And 4-Way Cold-Call And Squeeze Teaching Examples.' },
      { name: 'Interactive Range Builder', href: '/hub/training/range-builder', text: 'Build A 100BB Raise-First-In Range And Compare It With A Reference.' },
      { name: 'Rake Cost Estimator', href: '/hub/training/custom-rake', text: 'Estimate Rake Paid Per Pot And Per Hour Across Stakes.' },
      { name: 'Rake Sensitivity Explorer', href: '/hub/training/rake-solutions', text: 'An Authored Illustration Of How Rake Moves Reference Preflop Values.' },
      { name: 'Risk Of Ruin Analyzer', href: '/hub/training/risk-analyzer', text: 'Simulate 1,000 Bankroll Careers To Estimate Risk Of Ruin.' },
      { name: 'Poker Skill Tree', href: '/hub/training/skill-tree', text: 'Four Branches From Preflop Foundations To GTO Mastery.' },
      { name: 'Training Tournaments', href: '/hub/training/tournaments', text: 'Training Events With Standings; Registration Is Currently Paused.' },
      { name: 'Preflop Charts', href: '/hub/preflop-charts', text: 'Opening And Defending Ranges By Position And Stack Depth.' },
      { name: 'Poker Glossary', href: '/glossary', text: 'Plain Definitions For The Terms Used Across The Site.' },
      { name: 'Poker Trivia', href: '/hub/trivia', text: 'Quiz Games On Rules, Odds And History, With Leaderboards.' },
      { name: 'Poker Strategy Lessons', href: '/learn', text: 'Forty Free Lessons That Answer The Question Before The Drill.' },
    ],
  },
  'poker-academy': {
    heading: 'About The Zero-To-Hero Poker Academy',
    lead:
      'Zero-To-Hero Poker Academy Is The Always-Free Interactive Poker Course On Smarter Poker, Taking Anyone From Complete Beginner To Confident Table Regular With Zero Paywalls And Zero Credit Card Required. Study 100 Plain-English Micro-Lessons Across 5 Phases And 20 Courses, Drill 10 Hands-On Skill Labs Plus The Playable 6-Max Felt Lab Table Using Play Credits Only, Search 120+ Bilingual English And Spanish Lingo Terms, And Earn A Publicly Verifiable Graduation Diploma.',
    links: [
      { name: 'The Felt Lab Practice Table', href: '/hub/training/academy/felt-lab', text: 'Playable 6-Max Texas Holdem Coaching Table Using Free Play Credits Only.' },
      { name: 'Course 1.1: Welcome To The Poker Table', href: '/hub/training/academy/phase-1/course-1-1', text: 'Seats, Blinds, Streets, And Your Very First Hand Of Texas Holdem.' },
      { name: 'Course 2.1: Table Talk And Poker Lingo', href: '/hub/training/academy/phase-2/course-2-1', text: 'Decode 120+ Bilingual English And Spanish Live Table Phrases.' },
      { name: 'Course 3.4: Pot Odds And Equity Made Easy', href: '/hub/training/academy/phase-3/course-3-4', text: 'Turn Rule Of 4 And 2 Into Fast Profitable Calling Decisions.' },
      { name: 'GTO Training', href: '/hub/training', text: 'Advance Into 107 Server-Graded GTO Scenario Games After Graduation.' },
      { name: 'Poker Strategy Lessons', href: '/learn', text: 'Forty Free Reference Lessons With Solver Charts Inline.' },
    ],
  },
  'bankroll-manager': {
    heading: 'About The Bankroll Manager',
    lead:
      'The Bankroll Manager Is The Smarter Poker Session Tracker. Log Cash Game And Tournament Sessions With Stakes, Venue, Duration And Result, And Follow Your Bankroll Balance, Net Results And Trend Chart For Free. Trip And Series Tracking, Win Rate, Hourly And Variance Analytics, Reports And CSV Exports Need VIP Or A Diamond Day Pass. Nothing Here Is Tied To Real-Money Play: It Is A Record Of Sessions You Enter Yourself.',
    links: [
      { name: 'GTO Training', href: '/hub/training', text: 'Work On The Leaks The Numbers Point At.' },
      { name: 'Poker Near Me', href: '/hub/poker-near-me/lobby', text: 'Find The Room Or Tournament For The Next Session.' },
      { name: 'Home Games', href: '/hub/home-games', text: 'Log A Home Game And Find The Next One.' },
    ],
  },
  // AEO phase 3 (2026-09-17). These three pages sat in the sitemap at
  // priority 0.9, 0.8 and 0.7 and served a crawler an empty body: everything
  // they render lives inside <PageTransition>, which is dynamic(ssr:false).
  news: {
    heading: 'About Poker News On Smarter Poker',
    lead:
      'Poker News Is The Smarter Poker Feed Of Headlines From The Poker World, Gathered Several Times A Day From Published Sources And Read In One Place. Tournament Results, Industry Updates, Player Interviews And Strategy Articles Are Sorted By Recency Or By Source, And Every Story Links Back To The Outlet That Published It. Reading Is Free And Needs No Account.',
    links: [
      { name: 'News Sources', href: '/hub/news/sources', text: 'Every Outlet The Feed Reads, With A Switch To Hide Any Of Them.' },
      { name: 'Video Library', href: '/hub/video-library', text: 'Strategy Videos And Tournament Coverage In One Place.' },
      { name: 'Events Calendar', href: '/hub/events-calendar', text: 'Tournaments And Series By Date.' },
      { name: 'GTO Training', href: '/hub/training', text: 'Turn What You Read Into Hands You Play Better.' },
    ],
  },
  'video-library': {
    heading: 'About The Video Library',
    lead:
      'The Video Library Is The Smarter Poker Collection Of Poker Video Content: Strategy Breakdowns, Tournament Coverage And Training Series, Gathered From Poker Channels And Filtered So The Default Feed Is Poker. Signed In, Watch Progress Is Remembered So A Long Session Picks Up Where It Stopped, And Some Videos Carry Pause Quizzes And Links To The Training Games That Cover The Same Spot. Watching Is Free.',
    links: [
      { name: 'GTO Training', href: '/hub/training', text: 'Drill The Spot A Video Just Explained.' },
      { name: 'Poker News', href: '/hub/news', text: 'Headlines And Results From The Poker World, Several Times A Day.' },
      { name: 'Poker Glossary', href: '/glossary', text: 'Every Term A Commentator Uses, Defined.' },
    ],
  },
  'preflop-charts': {
    heading: 'About The Preflop Range Lab',
    lead:
      'The Preflop Range Lab Is Free Local Practice Against Authored Preflop Reference Ranges. Drill Opening, Three-Betting And Defending From Every Position, See Which Combos You Misplace, And Repeat The Ones You Miss. Results Stay On The Page: This Is Practice, So It Does Not Change Account Progress, Rank Or Rewards, And There Is Nothing To Wager.',
    links: [
      { name: 'GTO Training', href: '/hub/training', text: 'Over 100 Scenario Games With Solver-Grade Analysis.' },
      { name: 'Poker Glossary', href: '/glossary', text: 'Three-Bet, Squeeze, Range Advantage And Every Other Term, Defined.' },
      { name: 'Bankroll Manager', href: '/hub/bankroll-manager', text: 'Track What The Practice Changes In Real Sessions.' },
    ],
  },
  'poker-tools': {
    heading: 'About The Smarter Poker Odds Calculator',
    lead:
      'The Smarter Poker Odds Calculator Computes Hand Equity For Texas Holdem, Omaha, PLO5, PLO6, Seven Card Stud And Razz. It Is One Of The Only PLO5 And PLO6 Calculators On The Planet. Set Your Hand Against Up To Six Opponents, Or Three In PLO5 And PLO6, Preflop Or On A Flop, Turn Or River, And Mark Dead Cards To Take Them Out Of The Deck. Once A Flop Is Set, Every Remaining Board Is Counted Exactly; Preflop Spots, And Stud Or Razz Hands With More Than One Card To Come, Are Estimated From 10,000 Random Deals. Split Pots Are Shared Equally. The Calculator Is Free And Needs No Account.',
    links: [
      { name: 'Preflop Charts', href: '/hub/preflop-charts', text: 'Drill Opening, Three-Bet And Defending Ranges By Position.' },
      { name: 'GTO Training', href: '/hub/training', text: 'Over 100 Scenario Games With Solver-Grade Hand Analysis.' },
      { name: 'Bankroll Manager', href: '/hub/bankroll-manager', text: 'Log Real Sessions And Track Results And Your Bankroll Over Time.' },
      { name: 'Poker Strategy Lessons', href: '/learn', text: 'Free Lessons On Pot Odds, Implied Odds And Expected Value.' },
    ],
  },
  'poker-near-me': {
    heading: 'About Poker Near Me',
    lead:
      'Poker Near Me Is The Smarter Poker Directory Of Live Poker In The United States. Search Casinos, Card Rooms And Poker Rooms By State And City, See Cash Game Stakes And Tournament Schedules, Follow Poker Series And Tour Stops, And Open A Map Of What Is Running Nearby. Where A Venue Has Been Checked Against The Room, Its Listing Shows The Date Of That Check.',
    links: [
      { name: 'Home Games', href: '/hub/home-games', text: 'Private Home Poker Games By State And City.' },
      { name: 'Club Commander', href: '/hub/commander', text: 'Join A Venue Waitlist Remotely And Register For Tournaments.' },
      { name: 'Poker Arena', href: '/hub/club-arena', text: 'Play Online In A Private Club Between Live Sessions.' },
    ],
  },

  /*
   * THE POKER NEAR ME TABS (AEO phase 3, 2026-09-19).
   *
   * Measured on production as OAI-SearchBot with scripts stripped, all
   * eleven tabs of /hub/poker-near-me/[pnmTab] served the same document.
   * /hub/poker-near-me/tours and /hub/poker-near-me/series came to 351 words
   * each and differed in three of them: the title, the h1, and one label in
   * the nav. Every other tab measured 350 to 355 words of the same venue
   * lobby chrome.
   *
   * ROUTE_META already gave each tab its own title and description. What no
   * tab had was a body, so to a crawler they were one page under eleven
   * URLs, and the tab that the family nav points at outranked the standalone
   * directory that actually holds the content.
   *
   * Each tab now says what it is and links where it leads. The copy is the
   * differentiator and the links are the road: this is also what puts
   * /hub/poker-tours, /hub/poker-series, /hub/daily-tournaments and
   * /hub/events-calendar within one hop of every discovery page.
   */
  'pnm-venues': {
    heading: 'About The Poker Venue Directory',
    lead:
      'This Is The Live Poker Venue Directory: Casinos, Card Rooms And Poker Rooms Across The United States, With The Games They Spread, The Stakes They Run, Their Hours And Their Location. Each Venue Has Its Own Page Carrying Its Schedule And A Freshness Note Saying When That Schedule Was Last Read. Filter By State And City, By Game, Or By Distance From Where You Are.',
    links: [
      { name: 'Browse By Location', href: '/hub/poker-near-me/in', text: 'Every State And City With A Poker Room, One Page Each.' },
      { name: 'Live Cash Games', href: '/hub/poker-near-me/live-games', text: 'The Cash Games Each Room Spreads, With Table Counts Only Where Observed.' },
      { name: 'Poker Room Map', href: '/hub/poker-near-me/map', text: 'The Same Directory As A Map You Can Pan.' },
      { name: 'Events Calendar Near You', href: '/hub/poker-near-me/events-calendar', text: 'What Is Scheduled At These Rooms, By Date.' },
    ],
  },
  'pnm-map': {
    heading: 'About The Poker Room Map',
    lead:
      'The Poker Room Map Plots Every Casino, Card Room And Poker Room In The Directory So You Can See What Is Near You Rather Than Reading A List. Pan Anywhere And The Map Searches That View. Each Pin Opens The Venue With Its Games, Stakes, Hours And Schedule. Tour Stops And Running Series Appear On The Same Map, So A Trip Can Be Planned Around Both.',
    links: [
      { name: 'Poker Venue Directory', href: '/hub/poker-near-me/venues', text: 'The Same Rooms As A Filterable List.' },
      { name: 'Road Trip Planner', href: '/hub/poker-near-me/roadtrip', text: 'Poker Rooms Along A Route You Are Driving.' },
      { name: 'Browse By Location', href: '/hub/poker-near-me/in', text: 'Every State And City With A Poker Room.' },
      { name: 'Discovery Tools', href: '/hub/poker-near-me/more', text: 'Best Time To Go, Road Trips, Alerts And Trip Costs.' },
    ],
  },
  'pnm-live-games': {
    heading: 'About Live Cash Games Near You',
    lead:
      'Live Cash Games Lists The Cash Games Each Room Spreads, With Their Stakes. A Running Table Count Appears Only When Observation Backs It: A Count Read From The Room Is Labelled Live, An Estimate Built From Repeated Past Observations Is Labelled As An Estimate, And Where Neither Exists The Count Is Shown As Unavailable, Because A Guess Presented As A Fact Is Worse Than No Number At All.',
    links: [
      { name: 'Poker Venue Directory', href: '/hub/poker-near-me/venues', text: 'Every Room In The Directory With Its Full Detail.' },
      { name: 'Daily Tournaments', href: '/hub/daily-tournaments', text: 'The Tournaments Running Today And Tomorrow.' },
      { name: 'Poker Room Map', href: '/hub/poker-near-me/map', text: 'See Which Of These Rooms Is Closest.' },
      { name: 'Daily Tournaments Near You', href: '/hub/poker-near-me/daily-tournaments', text: 'The Recurring Events These Rooms Run, Filtered By Day, Game, Buy In And Guarantee.' },
    ],
  },
  'pnm-tours': {
    heading: 'About Poker Tours Near You',
    lead:
      'This Tab Shows Travelling Poker Tours Through The Lens Of Where You Are: Which Circuits Are Stopping Nearby, When, And At Which Room. A Tour Is A Series Of Stops Rather Than A Single Event, So The Stop Matters As Much As The Tour. The Full Tour Directory, With A Page Per Circuit And Every Stop It Is Playing, Is Linked Below.',
    links: [
      { name: 'Poker Tours Directory', href: '/hub/poker-tours', text: 'Every Travelling Circuit, With A Page Per Tour.' },
      { name: 'Poker Series Directory', href: '/hub/poker-series', text: 'The Individual Series These Tours Are Built From.' },
      { name: 'Events Calendar', href: '/hub/events-calendar', text: 'Single Tournaments Across Every Venue.' },
    ],
  },
  'pnm-series': {
    heading: 'About Poker Series Near You',
    lead:
      'This Tab Shows Tournament Series Through The Lens Of Where You Are: What Is Running Now Or Starting Soon Within Reach, At Which Venue, And Over Which Dates. A Series Is A Run Of Events At One Property Rather Than A Single Tournament. The Full Series Directory, With A Page Per Series Carrying Its Schedule And Buy Ins, Is Linked Below.',
    links: [
      { name: 'Poker Series Directory', href: '/hub/poker-series', text: 'Every Series, With A Page Per Series And Its Schedule.' },
      { name: 'Poker Tours Directory', href: '/hub/poker-tours', text: 'The Travelling Circuits Many Of These Series Belong To.' },
      { name: 'Events Calendar', href: '/hub/events-calendar', text: 'Single Tournaments Across Every Venue.' },
    ],
  },
  'pnm-daily-tournaments': {
    heading: 'About Daily Poker Tournaments Near You',
    lead:
      'Daily Tournaments Are The Recurring Events A Room Runs On A Schedule Rather Than As Part Of A Series: The Nightly Bounty, The Weekend Deepstack, The Morning Turbo. This Tab Filters Them By Day, Game, Buy In Range And Minimum Guarantee, And Sorts Them By Start Time, Buy In Or Guarantee.',
    links: [
      { name: 'Daily Tournaments', href: '/hub/daily-tournaments', text: 'The Full Daily Tournament Listing Across Every Room.' },
      { name: 'Events Calendar', href: '/hub/events-calendar', text: 'Everything Scheduled, Laid Out By Date.' },
      { name: 'Poker Venue Directory', href: '/hub/poker-near-me/venues', text: 'The Rooms Running These Tournaments.' },
    ],
  },
  'pnm-events-calendar': {
    heading: 'About The Poker Events Calendar Near You',
    lead:
      'The Events Calendar Lays Out Poker Tournaments And Live Events By Date Rather Than By Venue, So A Week Or A Month Can Be Read At A Glance. Series Events, Tour Stops And A Room Own Dailies All Appear On The Same Calendar, With The Venue, Buy In And Start Time On Each Entry.',
    links: [
      { name: 'Events Calendar', href: '/hub/events-calendar', text: 'The Full Calendar Across Every Venue In The Directory.' },
      { name: 'Poker Series Directory', href: '/hub/poker-series', text: 'The Series These Events Belong To.' },
      { name: 'Daily Tournaments', href: '/hub/daily-tournaments', text: 'The Recurring Events A Room Runs On A Schedule.' },
    ],
  },
  'pnm-more': {
    heading: 'About The Poker Discovery Tools',
    lead:
      'Discovery Tools Are The Parts Of Poker Near Me That Answer A Question Rather Than List A Place: The Best Time To Go When Enough Observed History Exists, A Road Trip Planner, A Social Feed For Nearby Venues, Tournament Alerts, The Closest Rooms To You Right Now, And A Trip Cost Calculator. The Road Trip Planner And Trip Cost Calculator Need VIP Or A Diamond Day Pass. Every Tool Reads The Same Venue Directory.',
    links: [
      { name: 'Road Trip Planner', href: '/hub/poker-near-me/roadtrip', text: 'Poker Rooms Along A Route You Are Driving.' },
      { name: 'Poker Room Map', href: '/hub/poker-near-me/map', text: 'See The Whole Directory Geographically.' },
      { name: 'Poker Venue Directory', href: '/hub/poker-near-me/venues', text: 'The Rooms Behind Every Tool On This Page.' },
    ],
  },
  'pnm-roadtrip': {
    heading: 'About The Poker Road Trip Planner',
    lead:
      'The Road Trip Planner Takes A Start And An End Point And Finds The Poker Rooms Along The Way Rather Than The Ones Nearest Your Home. Stops Are Shown With Their Games, Stakes And Hours, And With Whatever Tournaments Or Series Are Running While You Would Be Passing Through, So A Drive Can Be Built Around The Poker Instead Of The Other Way Round. Planning A Route Needs VIP Or A Diamond Day Pass.',
    links: [
      { name: 'Poker Room Map', href: '/hub/poker-near-me/map', text: 'See The Route And The Rooms On One Map.' },
      { name: 'Poker Venue Directory', href: '/hub/poker-near-me/venues', text: 'Full Detail On Any Room On The Route.' },
      { name: 'Browse By Location', href: '/hub/poker-near-me/in', text: 'Every State And City The Route Passes Through.' },
    ],
  },
  'pnm-saved': {
    heading: 'About Saved Poker Places',
    lead:
      'Saved Places Is Your Own Shortlist Of Poker Rooms, Tours And Series, Kept In One Workspace So You Do Not Have To Search For The Same Venue Twice. Save A Room You Plan To Visit Or A Series Whose Schedule You Are Watching, And Find Them Together Here. Saved Places Is Private To Your Account, So This Page Is Not Published Or Indexed.',
    links: [
      { name: 'Poker Venue Directory', href: '/hub/poker-near-me/venues', text: 'Find More Rooms To Save.' },
      { name: 'Browse By Location', href: '/hub/poker-near-me/in', text: 'Every State And City With A Poker Room.' },
      { name: 'Poker Near Me Lobby', href: '/hub/poker-near-me/lobby', text: 'The Command Deck For Live Poker Discovery.' },
    ],
  },
  'pnm-alerts': {
    heading: 'About Poker Tournament Alerts',
    lead:
      'Alerts Tell You When A Published Tournament Matches What You Play: Set The Game Types, A Buy In Range, A Distance And The Days Of The Week Once, And The Alert Checks The Same Directory The Rest Of Poker Near Me Reads. Preferences Save On This Device, And To Your Account When You Are Signed In; Push Delivery Depends On Notification Permission. Alerts Are Private, So This Page Is Not Published Or Indexed.',
    links: [
      { name: 'Live Cash Games', href: '/hub/poker-near-me/live-games', text: 'The Cash Games Each Room Spreads, With Table Counts Only Where Observed.' },
      { name: 'Poker Venue Directory', href: '/hub/poker-near-me/venues', text: 'Pick The Rooms Worth Hearing About.' },
      { name: 'Poker Near Me Lobby', href: '/hub/poker-near-me/lobby', text: 'The Command Deck For Live Poker Discovery.' },
    ],
  },

  // AEO phase 3 (2026-09-17). Measured on production as OAI-SearchBot with
  // scripts and styles stripped, the five Club Commander player pages
  // returned between 59 and 76 words, and every one of those words was a
  // navigation label. /hub/commander read: "LIVE POKER Find Games And Join
  // Waitlists My Card Check In Leagues Compete Hands Review Limits Settings
  // ..." - chrome, not a sentence. Club Commander is the product a venue
  // buys and a player searches for, and its own page said nothing about it.
  commander: {
    heading: 'About Club Commander',
    lead:
      'Club Commander Is The Smarter Poker Room Management System For Live Poker Venues, And The Player Side Of It Is Free. Join A Cash Game Waitlist From Anywhere And Get Called When Your Seat Is Ready, Register For Tournaments And Follow The Clock, Check In At The Desk From Your Phone, Track A Season League, And Collect The Comps A Room Already Offers. Rooms Running Club Commander Publish Their Live Games, Stakes And Schedules Here, So The List Is What The Floor Says, Not What A Directory Guessed Last Year.',
    links: [
      { name: 'Live Poker Rooms', href: '/hub/commander/venues', text: 'Every Venue Running Club Commander, With The Games Running Now.' },
      { name: 'Tournaments', href: '/hub/commander/tournaments', text: 'Register Remotely And Follow The Clock, Blinds And Payouts.' },
      { name: 'Home Games', href: '/hub/commander/home-games', text: 'Recurring Private Games A Venue Or Host Runs On The Same Rails.' },
      { name: 'Leagues', href: '/hub/commander/leagues', text: 'Season Standings, Points And Each League Scoring Table.' },
      { name: 'Commander FAQ', href: '/hub/commander/faq', text: 'Waitlists, Check In, Rewards And Responsible Gaming, Answered.' },
      { name: 'Responsible Gaming', href: '/hub/commander/responsible-gaming', text: 'Spending Limits, Cooling Off Periods And Self Exclusion.' },
    ],
  },
  'commander-venues': {
    heading: 'About Live Poker Rooms On Club Commander',
    lead:
      'This Is The Directory Of Poker Rooms Running Club Commander, Which Means The Games, Stakes And Waitlists You See Are The Ones The Floor Is Actually Running. Open A Room To See Its Live Cash Games, Its Tournament Schedule And How Long The List Is Right Now, Then Join The Waitlist From Wherever You Are And Get A Notification When Your Seat Comes Up. Listings Are Free For Players, And Venues Update Them From The Desk Rather Than By Email.',
    links: [
      { name: 'Poker Near Me', href: '/hub/poker-near-me/lobby', text: 'Every Card Room And Casino By State And City, Not Only Ours.' },
      { name: 'Tournaments', href: '/hub/commander/tournaments', text: 'What Is Running Tonight, And What You Can Register For Now.' },
      { name: 'Home Games', href: '/hub/home-games', text: 'Private Games Near You When The Room Is Too Far.' },
    ],
  },
  'commander-tournaments': {
    heading: 'About Tournaments On Club Commander',
    lead:
      'Every Tournament A Club Commander Venue Is Running, With Its Buy In, Starting Stack, Blind Structure, Late Registration Window And Live Clock. Register From Your Phone Before You Leave, Watch The Level And The Field Size Change In Real Time, And See The Payout Table As It Updates. Nothing Here Is A Real-Money Wager Placed On Smarter.Poker: The Buy In Is Paid At The Venue, And This Is The Board That Tells You Where To Be And When.',
    links: [
      { name: 'Live Poker Rooms', href: '/hub/commander/venues', text: 'The Venues Running These Tournaments, And Their Cash Games.' },
      { name: 'Leagues', href: '/hub/commander/leagues', text: 'How A Season Of These Results Adds Up To Standings.' },
      { name: 'Events Calendar', href: '/hub/events-calendar', text: 'Series And Festivals By Date, Across Every Room We Track.' },
    ],
  },
  'commander-home-games': {
    heading: 'About Home Games On Club Commander',
    lead:
      'Recurring Private Games Run On The Same Rails As A Card Room: An Invite List, Reserved Seats Up To The Table Limit, A Waitlist When The Table Is Full, And A Schedule Of The Games Coming Up. A Host Publishes The Stakes, Format And Schedule Once, And Players Join From Their Phones Instead Of A Group Chat. A Player Account And Hosting Are Free. Players Contact The Host Directly For The Address.',
    links: [
      { name: 'Home Games Directory', href: '/hub/home-games', text: 'Find A Public Home Game Near You By State And City.' },
      { name: 'Live Poker Rooms', href: '/hub/commander/venues', text: 'Venues Running The Same Software For Their Public Games.' },
      { name: 'Leagues', href: '/hub/commander/leagues', text: 'Season Standings And Points From Venue Leagues.' },
    ],
  },
  'commander-leagues': {
    heading: 'About Leagues On Club Commander',
    lead:
      'A League Turns A Season Of Games Into Standings: Points Per Finishing Place Under The Scoring Table The Organizer Publishes, A Running Leaderboard, And Standings Every Player Can Check. The Scoring Is Shown On The League Page, So Nobody Keeps A Spreadsheet And Nobody Argues About Points In The Car Park.',
    links: [
      { name: 'Tournaments', href: '/hub/commander/tournaments', text: 'The Events A Season Is Made Of, With Clocks And Payouts.' },
      { name: 'Live Poker Rooms', href: '/hub/commander/venues', text: 'Venues Running Leagues, And What Is On Tonight.' },
      { name: 'Home Games', href: '/hub/commander/home-games', text: 'Run A Season On A Recurring Private Game.' },
    ],
  },

  // The community surfaces: nine routes returning between 0 and 127 words
  // on production, most of them chrome (AEO phase 3, 2026-09-17).
  'social-media': {
    heading: 'About The Poker Social Hub',
    lead:
      'The Social Hub Is Where Smarter Poker Players Post: Hands They Want An Opinion On, Results They Are Pleased With, Questions About A Rule Nobody At The Table Could Settle, And The Occasional Bad Beat. Follow The Players You Actually Play With, Join Discussions On Someone Else Post, And Build A Feed That Is Poker Rather Than Everything. Free To Read And Free To Post, And Nothing On It Is A Wager.',
    links: [
      { name: 'Reels', href: '/hub/reels', text: 'Short Poker Video From The Community And The Circuit.' },
      { name: 'Poker News', href: '/hub/news', text: 'Headlines And Results From Published Sources, Several Times A Day.' },
      { name: 'Community Pages', href: '/hub/social-pages', text: 'Pages For Venues, Groups, Communities And Brands.' },
      { name: 'Leaderboards', href: '/hub/leaderboards', text: 'Community Rankings For Venue Check Ins, Reviews And Posts.' },
    ],
  },
  reels: {
    heading: 'About Reels',
    lead:
      'Reels Is The Short-Video Feed For Poker Highlights And Strategy, Responsible Casino And Slots Entertainment, And Sports Clips From Approved Sources. Every Reel Must Pass The Same Public Playback, Attribution And Safety Checks Before It Reaches The Feed. Watching Is Free And Needs No Account, And Nothing In It Is A Wager.',
    links: [
      { name: 'Video Library', href: '/hub/video-library', text: 'Longer Strategy Content And Tournament Coverage.' },
      { name: 'Social Hub', href: '/hub/social-media', text: 'The Feed The Clips Get Discussed In.' },
      { name: 'Lives', href: '/hub/lives', text: 'What Is Streaming Right Now.' },
    ],
  },
  lives: {
    heading: 'About Lives',
    lead:
      'Lives Lists The Poker Streams Running Right Now, The Ones Scheduled Next And Recent Recordings, From Players Streaming Their Own Sessions To Tournament Coverage. Open One And It Plays Here. Watching, Liking And Sharing Are Free; Going Live And Live Chat Need VIP Or A Diamond Day Pass, And Nothing On The Page Is A Wager.',
    links: [
      { name: 'Reels', href: '/hub/reels', text: 'Short Clips When There Is Nothing Live.' },
      { name: 'Video Library', href: '/hub/video-library', text: 'Recorded Strategy Content And Coverage.' },
      { name: 'Events Calendar', href: '/hub/events-calendar', text: 'What Is Being Played, And Where, By Date.' },
    ],
  },
  'social-pages': {
    heading: 'About Community Pages',
    lead:
      'A Community Page Is A Public Home For A Venue, A Home Game, A Local Group Or A Poker Brand: Who You Are, What You Run, When It Runs And How To Join. Pages Are Free To Create And Free To Follow, And Followers See Posts In Their Feed. Nothing On A Page Is A Wager.',
    links: [
      { name: 'Home Games', href: '/hub/home-games', text: 'Find Or Host A Private Game Near You.' },
      { name: 'Club Commander', href: '/hub/commander', text: 'Run A Venue With Waitlists And Tournament Clocks.' },
      { name: 'Social Hub', href: '/hub/social-media', text: 'The Feed A Page Posts Into.' },
    ],
  },
  pages: {
    heading: 'About The Pages Directory',
    lead:
      'The Pages Directory Lists Every Public Community Page On Smarter Poker: Venues, Home Games, Local Groups And Brands, Searchable By Name And Browsable By Kind. It Is The Way To Find A Room Or A Group You Have Heard Of But Cannot Place, And The Way A New Page Gets Found At All. Free To Browse And Free To Appear In.',
    links: [
      { name: 'Community Pages', href: '/hub/social-pages', text: 'What A Page Is, And How To Create One.' },
      { name: 'Live Poker Rooms', href: '/hub/commander/venues', text: 'Venues Running Club Commander, With Live Games.' },
      { name: 'Home Games', href: '/hub/home-games', text: 'Private Games By State And City.' },
    ],
  },
  leaderboards: {
    heading: 'About The Leaderboards',
    lead:
      'The Leaderboards Rank Smarter Poker Players On Community Activity: Venue Check Ins, Venue Reviews, Posts, And An Overall Score That Weighs All Three, Over This Week, This Month Or All Time. GTO Training And Poker Trivia Keep Their Own Boards, Linked Below. Free To Appear On, And Nothing On Any Board Is A Payout.',
    links: [
      { name: 'GTO Training', href: '/hub/training', text: 'Scenario Games With Their Own Accuracy Leaderboard.' },
      { name: 'Poker Trivia', href: '/hub/trivia', text: 'Quiz Modes With A Leaderboard Per Mode.' },
      { name: 'Poker Arena', href: '/hub/club-arena', text: 'Private Club Games, Results And Club Leaderboards.' },
    ],
  },
  promotions: {
    heading: 'About Promotions',
    lead:
      'Promotions Lists The Active Offers Published By The Poker Venues, Tours And Series In The Smarter Poker Directory, Filtered By Venues, Tours Or Series, With When Each One Was Posted. Each Offer Is Run By The Venue Or Tour That Published It, Under Its Own Rules. Smarter Poker Only Lists It: Nothing Here Pays Cash, Any Diamonds Involved Are A Promotional Rewards Currency, And Nothing Here Is A Wager.',
    links: [
      { name: 'Smarter Rewards', href: '/hub/smarter-rewards', text: 'What Playing Regularly Earns You.' },
      { name: 'Official Rules', href: '/legal/official-rules', text: 'The Rules Every Promotion Runs Under.' },
      { name: 'Diamond Store', href: '/hub/diamond-store', text: 'What Diamonds Are For.' },
    ],
  },
  help: {
    heading: 'About The Help Center',
    lead:
      'The Help Center Answers Common Questions In Four Groups: Getting Started (Creating An Account, Your Profile And What Diamonds Are), Social Features (Friends, Messages And Going Live), Training And Gameplay (GTO Training, Joining A Tournament And Diamond Arena) And Account And Security (Passwords, Two-Factor Authentication And Deleting An Account). Limits And Self Exclusion Are On The Responsible Gaming Page Linked Below. Free To Read, And No Account Is Needed.',
    links: [
      { name: 'Commander FAQ', href: '/hub/commander/faq', text: 'Waitlists, Check In, Rewards And Venue Questions.' },
      { name: 'Responsible Gaming', href: '/hub/commander/responsible-gaming', text: 'Limits, Cooling Off Periods And Self Exclusion.' },
      { name: 'Terms Of Service', href: '/terms', text: 'The Agreement Every Account Is Held To.' },
      { name: 'Privacy Policy', href: '/privacy', text: 'What Is Collected, And What Is Done With It.' },
    ],
  },
  'news-sources': {
    heading: 'About The News Sources',
    lead:
      'This Page Lists Every Outlet The Smarter Poker News Feed Reads, With The Latest Headline The Feed Took From Each One. Turn A Source Off To Hide Its Stories And Back On At Any Time: Signed In, Your Choices Save To Your Account, Otherwise To This Device. Nothing Is Republished In Full: A Story In The Feed Is A Headline, A Summary And A Link Back To The Outlet That Wrote It. Free To Read.',
    links: [
      { name: 'Poker News', href: '/hub/news', text: 'The Feed These Sources Fill.' },
      { name: 'Video Library', href: '/hub/video-library', text: 'Curated Strategy Video And Tournament Coverage.' },
      { name: 'Events Calendar', href: '/hub/events-calendar', text: 'Series And Festivals By Date.' },
    ],
  },
  // AEO phase 3 (2026-09-17). The trivia family: eight routes in the
  // sitemap, and measured on production as OAI-SearchBot they returned
  // between 0 and 67 words. Everything they render lives behind a data load
  // or a client-only wrapper, so a crawler saw the chrome and left.
  trivia: {
    heading: 'About Poker Trivia',
    lead:
      'Poker Trivia Presents A Gallery Of Knowledge Rooms And Challenges With Server Scored Questions On Hand Rankings, Pot Odds, Tournament Strategy, History And Rules. Choose A Knowledge Room Or A Challenge, Sign In To Start Or Recover Your Run, And Review The Entry Cost, VIP Eligibility And Reward Limits Before Playing. Challenge Modes Include Three Miss, Progressive Survival And Time Attack. Results And Diamond Activity Are Confirmed By Server Receipts.',
    links: [
      // Head To Head and Trivia Tournaments ARE NOT LINKED from these
      // summaries while their release gates are closed
      // (TRIVIA_PVP_ENABLED, TRIVIA_TOURNAMENTS_ENABLED). Both pages
      // redirect to /hub/trivia until those are set, so the links sent a
      // reader, and a crawler, straight into a 307. Restore them in the
      // same change that opens the gate: the sitemap reads the gate
      // itself, and a-summary-only-links-to-a-page-that-exists fails
      // until the two agree (AEO phase 3, 2026-09-18).
      { name: 'Endless', href: '/hub/trivia/endless', text: 'One Hundred Questions, With A Three Miss Limit.' },
      { name: 'Survival', href: '/hub/trivia/survival-game', text: 'Ten Levels With Increasing Accuracy Requirements.' },
      { name: 'Time Attack', href: '/hub/trivia/time-attack', text: 'As Many As You Can Before The Clock Runs Out.' },
      { name: 'Leaderboard', href: '/hub/trivia/leaderboard', text: 'Who Is Ahead Today, This Week And All Time.' },
    ],
  },
  'trivia-endless': {
    heading: 'About Endless Mode',
    lead:
      'Endless Is The Three Miss Challenge: Work Through A Dealt Round Of One Hundred Questions Until You Finish Or Reach Three Misses. Sign In To Start Or Recover Your Run. Review Entry Cost, VIP Eligibility, Reward Limits And Paid Skip Terms Before Playing. Answers, Skips And Settlement Are Recorded By The Server, And A Pending Receipt Can Be Recovered Without Starting A Second Entry.',
    links: [
      { name: 'Poker Trivia', href: '/hub/trivia', text: 'Every Mode, And How The Question Bank Works.' },
      { name: 'Survival', href: '/hub/trivia/survival-game', text: 'Twenty Questions Per Level, With Increasing Accuracy Requirements.' },
      { name: 'Poker Glossary', href: '/glossary', text: 'Look Up Anything A Question Used And You Did Not Know.' },
    ],
  },
  'trivia-survival': {
    heading: 'About Survival Mode',
    lead:
      'Survival Advances Through Ten Levels Of Twenty Questions With Increasing Accuracy Requirements. Sign In To Start Or Recover Your Level, And Review Entry Cost, VIP Eligibility, Reward Limits And Paid Skip Terms Before Playing. The Server Records Each Answer And Settles Each Level; Advancement Depends On Meeting That Level\'s Required Score.',
    links: [
      { name: 'Poker Trivia', href: '/hub/trivia', text: 'Every Mode, And How The Question Bank Works.' },
      { name: 'Leaderboard', href: '/hub/trivia/leaderboard', text: 'The Deepest Runs Today, This Week And All Time.' },
      { name: 'Endless', href: '/hub/trivia/endless', text: 'One Hundred Questions, With A Three Miss Limit.' },
    ],
  },
  'trivia-time-attack': {
    heading: 'About Time Attack',
    lead:
      'Time Attack Gives You A Timed Round Of Poker Questions. Sign In To Start Or Recover Your Run, And Review Entry Cost, VIP Eligibility And Reward Limits Before Playing. The Server Records Your Answers And Confirms The Final Score And Diamond Result. Keep The Same Run When Recovering A Pending Answer Or Settlement.',
    links: [
      { name: 'Poker Trivia', href: '/hub/trivia', text: 'Every Mode, And How The Question Bank Works.' },
      { name: 'GTO Training', href: '/hub/training', text: 'Timed Decisions On Real Hands Rather Than Questions.' },
      { name: 'Leaderboard', href: '/hub/trivia/leaderboard', text: 'The Highest Counts Today, This Week And All Time.' },
    ],
  },
  'trivia-mixed': {
    heading: 'About Mixed Mode',
    lead:
      'Mixed Combines Poker Questions From Different Categories In One Dealt Round. Sign In To Start Or Recover Your Run, And Review Entry Cost, VIP Eligibility And Reward Limits Before Playing. The Server Records Each Answer And Confirms The Final Score And Diamond Result. Recovery Retains Your Original Run And Recorded Answers.',
    links: [
      { name: 'Poker Trivia', href: '/hub/trivia', text: 'Every Mode, And How The Question Bank Works.' },
      { name: 'Poker Glossary', href: '/glossary', text: 'Plain Definitions, For The Category You Keep Missing.' },
      { name: 'Endless', href: '/hub/trivia/endless', text: 'A Dealt Round With A Three Miss Limit.' },
    ],
  },
  'trivia-cash': {
    heading: 'About Cash Game Trivia',
    lead:
      'Cash Game Trivia Deals Twenty Questions About Real Cash Table Decisions, With The Stakes, Effective Stack, Position, Street And Pot In View. Sign In To Start Or Recover Your Run, And Review Entry Cost, VIP Eligibility And Reward Limits Before Playing. The Server Grades Each Answer, Then Explains The Line.',
    links: [
      { name: 'Poker Trivia', href: '/hub/trivia', text: 'Every Mode, And How The Question Bank Works.' },
      { name: 'Side Pot Calculator', href: '/tools/side-pot-calculator', text: 'Split A Main Pot And Side Pots The Way A Dealer Does.' },
      { name: 'Tournament Trivia', href: '/hub/trivia/mtt', text: 'The Same Twenty Questions, With Blinds And Payouts In Play.' },
    ],
  },
  'trivia-mtt': {
    heading: 'About Tournament Trivia',
    lead:
      'Tournament Trivia Deals Twenty Multi-Table Tournament Situations. Read The Blind Level, Stack Pressure, Position And Payout Stage Before You Commit. Sign In To Start Or Recover Your Run, And Review Entry Cost, VIP Eligibility And Reward Limits Before Playing. Every Answer Is Graded By The Server And Followed By An Explanation.',
    links: [
      { name: 'Poker Trivia', href: '/hub/trivia', text: 'Every Mode, And How The Question Bank Works.' },
      { name: 'Blind Structure Calculator', href: '/tools/blind-structure-calculator', text: 'Build The Levels For A Tournament Of Your Own.' },
      { name: 'ICM Trivia', href: '/hub/trivia/icm', text: 'Only The Spots Where The Payouts Change The Answer.' },
    ],
  },
  'trivia-icm': {
    heading: 'About ICM Trivia',
    lead:
      'ICM Trivia Asks Twenty Questions Where Chips And Prize Money Disagree. Separate The Chips You Gain From The Payout Equity You Gain, Then Choose The Line That Fits The Tournament Pressure. Sign In To Start Or Recover Your Run, And Review Entry Cost, VIP Eligibility And Reward Limits Before Playing. The Server Keeps The Score.',
    links: [
      { name: 'Poker Trivia', href: '/hub/trivia', text: 'Every Mode, And How The Question Bank Works.' },
      { name: 'Chop Calculator', href: '/tools/chop-calculator', text: 'See What Each Stack Is Worth When The Table Talks Deal.' },
      { name: 'Tournament Trivia', href: '/hub/trivia/mtt', text: 'Every Stage Of A Tournament, Not Only The Money.' },
    ],
  },
  'trivia-gto': {
    heading: 'About GTO Trivia',
    lead:
      'GTO Trivia Deals Twenty Game Theory Spots. Lock Your Decision First, Then Read The Frequency Mix, Range Distribution And EV On File For That Spot, With No Invented Solver Numbers. Sign In To Start Or Recover Your Run, And Review Entry Cost, VIP Eligibility And Reward Limits Before Playing. The Server Records Every Answer.',
    links: [
      { name: 'Poker Trivia', href: '/hub/trivia', text: 'Every Mode, And How The Question Bank Works.' },
      { name: 'GTO Training', href: '/hub/training', text: 'Play The Decisions Instead Of Answering Questions About Them.' },
      { name: 'Preflop Charts', href: '/hub/preflop-charts', text: 'Opening And Defending Ranges By Position.' },
    ],
  },
  'trivia-pvp': {
    heading: 'About Head To Head',
    lead:
      'Head To Head Puts Two Players On The Same Twenty Questions With A Diamond Stake Selected Before Search. The Server Shows The Exact Stake, Rake And Possible Return Before Entry, And Matches You With An Available Opponent At Your Chosen Stake. Ties And Cancelled Searches Return Diamonds Under The Published Rules.',
    links: [
      { name: 'Poker Trivia', href: '/hub/trivia', text: 'Every Mode, And How The Question Bank Works.' },
      { name: 'Leaderboard', href: '/hub/trivia/leaderboard', text: 'Who Is Winning Matches Today, This Week And All Time.' },
    ],
  },
  'trivia-tournaments': {
    heading: 'About Trivia Tournaments',
    lead:
      'Trivia Nightly Starts At Eight PM Central With Server Published Registration, Entry, Rake And Prize Pool Terms. Every Entrant Advances Through Server Timed Head To Head Bracket Rounds, With Correct Answers, Answer Time, Completion Time And Seed Resolving Ties In That Exact Order. Official Results, Refunds And Diamond References Remain Available After The Event.',
    links: [
      { name: 'Poker Trivia', href: '/hub/trivia', text: 'Every Mode, And How The Question Bank Works.' },
      { name: 'Events Calendar', href: '/hub/events-calendar', text: 'Live Poker Series And Festivals By Date.' },
    ],
  },
  'trivia-leaderboard': {
    heading: 'About The Trivia Leaderboard',
    lead:
      'The Trivia Leaderboard Ranks Players Mode By Mode, From The Daily Quiz And The Knowledge Rooms To Endless, Survival And Mixed, Over Today, The Last 7 Days, The Last 30 Days Or All Time. Rankings Update As Runs Finish, So The Board Is What Happened Today Rather Than A Weekly Snapshot. Free To Appear On, And Nothing On It Is A Wager Or A Payout.',
    links: [
      { name: 'Poker Trivia', href: '/hub/trivia', text: 'Every Mode, And How The Question Bank Works.' },
      { name: 'Survival', href: '/hub/trivia/survival-game', text: 'Progress Through Levels With Increasing Accuracy Requirements.' },
      { name: 'Smarter Rewards', href: '/hub/smarter-rewards', text: 'What Playing Regularly Earns You.' },
    ],
  },

  // The training sub-pages: seven routes in the sitemap returning between
  // 10 and 77 words each, for the same reason (AEO phase 3, 2026-09-17).
  'training-challenges': {
    heading: 'About Training Challenges',
    lead:
      'Training Challenges Lists The Weekly And Monthly Challenge Definitions And Links To The Daily Solver Assignment. Live Challenge Tracking And Rewards Are Paused Until Challenges Are Settled From Verified Training Attempts, So Any Progress Shown Is A Historical Snapshot Recorded Before The Pause. Free To Open, And Nothing In It Is A Wager.',
    links: [
      { name: 'GTO Training', href: '/hub/training', text: 'Over 100 Scenario Games And The Full Drill Library.' },
      { name: 'Training Leaderboard', href: '/hub/training/leaderboard', text: 'Accuracy Rankings From Verified Training Answers.' },
      { name: 'Poker Glossary', href: '/glossary', text: 'Every Term A Solution Uses, Defined.' },
    ],
  },
  'training-leaderboard': {
    heading: 'About The Training Leaderboard',
    lead:
      'The Training Leaderboard Ranks Players On Decision Accuracy From Verified Training Answers Rather Than On Volume, So Playing More Hands Does Not Move You Up On Its Own. Daily, Weekly And All Time Windows Are Kept Separately, Each Can Be Narrowed To A Game Category, And Every Row Shows The Questions Answered Behind Its Accuracy, Because An Accuracy Number With No Sample Behind It Is Not A Number. Free To Appear On.',
    links: [
      { name: 'GTO Training', href: '/hub/training', text: 'The Drills The Scores Come From.' },
      { name: 'Daily Challenges', href: '/hub/training/challenges', text: 'Weekly And Monthly Challenge Definitions; Live Tracking Is Paused.' },
      { name: 'Training Tournaments', href: '/hub/training/tournaments', text: 'Training Events With Standings; Registration Is Currently Paused.' },
    ],
  },
  'training-tournaments': {
    heading: 'About Training Tournaments',
    lead:
      'Training Tournaments Lists Scheduled, Live And Completed Training Events, With Live And Final Standings For Each One. Registration Is Paused Until Server-Authoritative Settlement Is Certified, So A Scheduled Event Cannot Be Entered Yet, But Its Listing Stays Visible. Free To View, And Nothing In It Is A Wager Or A Payout.',
    links: [
      { name: 'GTO Training', href: '/hub/training', text: 'The Drill Library These Events Are Drawn From.' },
      { name: 'Training Leaderboard', href: '/hub/training/leaderboard', text: 'Accuracy Rankings From Verified Training Answers.' },
      { name: 'Poker Arena', href: '/hub/club-arena', text: 'Play The Real Thing In A Private Club.' },
    ],
  },
  'training-jarvis': {
    heading: 'About Jarvis Training Insights',
    lead:
      'Jarvis Is The Training Insights Dashboard: It Reads Your Recorded Training Sessions And Ranks A Priority Leak Curriculum By Module, Showing The Sample Count, Total EV Loss And Average EV Loss Behind Each One, Beside Your Sessions, Accuracy, Current Streak And Achievements. Sign In To See Your Own Insights. Free To Use While Training.',
    links: [
      { name: 'GTO Training', href: '/hub/training', text: 'The Scenario Games Your Insights Come From.' },
      { name: 'Hand History Upload', href: '/hub/training/hand-history-upload', text: 'Upload A Hand From Another Site And Have It Graded Where The Server Can Match It.' },
      { name: 'Poker Glossary', href: '/glossary', text: 'Every Term Jarvis Uses, Defined.' },
    ],
  },
  'training-hand-history-upload': {
    heading: 'About Hand History Upload',
    lead:
      'Hand History Upload Takes A Hand You Already Played Somewhere Else And Scores It Here. Paste Or Drop A History From PokerStars, GGPoker, ACR Or 888, Replay It Street By Street, And See Where Your Line Left Value. A Grade And An EV Figure Appear Only When The Server Can Match The Exact Node, So A Hand It Cannot Match Is Shown Without A Score Rather Than With A Guess. Free To Use.',
    links: [
      { name: 'GTO Training', href: '/hub/training', text: 'Drill The Spots Your Uploads Keep Exposing.' },
      { name: 'Jarvis', href: '/hub/training/jarvis', text: 'Your Priority Leak Curriculum From Recorded Training Sessions.' },
      { name: 'Poker Glossary', href: '/glossary', text: 'Every Term A Hand Review Uses, Defined.' },
    ],
  },
  'training-solutions': {
    heading: 'About Solutions',
    lead:
      'Solutions Is The Browser For Audited PioSOLVER Flop Solutions: Pick A Flop And Read Its Action Frequencies, Hand-Class EV Values And Solver Provenance, And Bookmark The Spots You Return To. Only The Fields An Audited Solution Returns Are Shown, So Nothing Is Inferred Or Filled In. Free To Read.',
    links: [
      { name: 'GTO Training', href: '/hub/training', text: 'Scenario Games For Practising What You Read Here.' },
      { name: 'Preflop Range Lab', href: '/hub/preflop-charts', text: 'Practise The Preflop Ranges Directly.' },
      { name: 'Poker Glossary', href: '/glossary', text: 'Range Advantage, Squeeze, Polarized And The Rest Of The Glossary.' },
    ],
  },
  // Wave 3 (2026-10-31): Personal Assistant Suite, PWA Install & 36 Public Training Tools
  'personal-assistant': {
    heading: 'About Personal Poker Assistant And Jarvis AI',
    lead:
      'Personal Assistant Is The Home Of Jarvis Coaching, Deterministic Leak Detection, And Evidence-Backed Training Reviews On Smarter Poker. Review Recent Session History, Inspect Active Statistical Leaks Across Preflop And Postflop Streets, And Launch Signed Training Drills That Target Your Highest-Cost Expected Value Mistakes Without Leaving The Browser. Opening It Is Free; Live Spot Analysis And Leak Audits Need VIP Or A Personal Assistant Day Pass Paid In Diamonds.',
    links: [
      { name: 'Leak Finder', href: '/hub/personal-assistant/leaks', text: 'Run Deterministic Post-Session Audits To Find Repeated EV Leaks.' },
      { name: 'Virtual Sandbox', href: '/hub/personal-assistant/sandbox', text: 'Explore Poker Scenarios And Runout Equity Inside Your Assistant.' },
      { name: 'Review My Play', href: '/hub/personal-assistant/review', text: 'Inspect Saved Club Arena And Logged Hands With Private Notes.' },
      { name: 'AI Coach Feature Guide', href: '/features/poker-ai-coach', text: 'How Jarvis And Leak Finder Work Together Across Smarter Poker.' },
    ],
  },
  'personal-assistant-leaks': {
    heading: 'About Leak Finder Post-Session Audit',
    lead:
      'Leak Finder Audits Your Recorded Poker Hands And Training Decisions To Surface Repeated Expected Value Leaks By Position, Street, And Action Line. Instead Of Flagging Isolated Single-Hand Variance, The Engine Groups Recurring Situations, Ranks Each Leak By How Much It Costs, And Schedules Spaced-Repetition Review Drills. Running An Audit Needs VIP Or A Personal Assistant Day Pass Paid In Diamonds. Post-Session Review Only.',
    links: [
      { name: 'Personal Assistant', href: '/hub/personal-assistant', text: 'Return To The Jarvis Strategy Hub And Priority Queue.' },
      { name: 'Weakness Scanner', href: '/hub/training/weakness-scanner', text: 'Inspect Position And Street Accuracy Across Training Drills.' },
      { name: 'Hand History Upload', href: '/hub/training/hand-history-upload', text: 'Upload Hands From Major Sites For Street-By-Street Grading.' },
    ],
  },
  'personal-assistant-sandbox': {
    heading: 'About The Virtual Poker Sandbox',
    lead:
      'The Virtual Sandbox Is An Ungraded Poker Scenario Lab Inside Personal Assistant. Set Up A Table With Hero And Villain Seats, Stacks, Antes And Board Cards, Give Each Opponent A Range Or An Archetype Preset, Build The Action Street By Street, And Read Monte Carlo Equity Against Those Ranges. Saved Studies, Templates And Bookmarks Need An Account. Sandbox Scenarios Are Never Graded: Solver-Graded Practice Lives In GTO Training.',
    links: [
      { name: 'GTO Training', href: '/hub/training', text: 'Start A Signed Training Attempt With Verified Solver Grading.' },
      { name: 'Solver Spot Study', href: '/hub/training/spot-trainer', text: 'Inspect Answer-Revealed Solver Nodes In An Ungraded Study Mode.' },
      { name: 'Verification Methodology', href: '/verification-methodology', text: 'How Smarter Poker Audits Solver Baselines And Venue Records.' },
    ],
  },
  install: {
    heading: 'About Installing Smarter Poker On iPad, iPhone And Android',
    lead:
      'Install Smarter Poker Directly To Your iPad, iPhone, Or Android Home Screen As A Full-Screen Progressive Web Application Without Visiting An App Store Or Paying Any Download Fee. The Installed App Opens Without Browser Toolbars, Keeps Itself Up To Date, And Is Where Notifications Work: Notifications Only Arrive Through The Installed App.',
    links: [
      { name: 'World Hub', href: '/hub', text: 'Open The Main Smarter Poker World Hub Dashboard.' },
      { name: 'Poker Near Me', href: '/hub/poker-near-me/lobby', text: 'Find Live Poker Rooms, Series And Waitlists Near Your Location.' },
      { name: 'Offline GTO Preloader', href: '/hub/training/gto-preloader', text: 'Store Signed Training Question Packs To Ride Out A Short Loss Of Connection.' },
    ],
  },
  'training-autopilot': {
    heading: 'About Weak Spot Autopilot Trainer',
    lead:
      'Weak Spot Autopilot Selects Poker Training Hands From The Positions And Streets Where Your Recorded Accuracy Is Lowest, So You Do Not Have To Pick Drills Manually. Start Autopilot To Stream Hands From Those Spots, With A Per-Spot Breakdown Of Hands, Correct Answers And EV Loss Where It Was Measured. Starting Autopilot Needs VIP Or A GTO Training Day Pass Paid In Diamonds.',
    links: [
      { name: 'Weakness Scanner', href: '/hub/training/weakness-scanner', text: 'See Which Positions And Streets Autopilot Prioritizes.' },
      { name: 'GTO Training', href: '/hub/training', text: 'Browse All 100+ Scenario Games In The Training Hub.' },
      { name: 'Leak Finder', href: '/hub/personal-assistant/leaks', text: 'Audit Multi-Session Hand Histories For Recurring EV Leaks.' },
    ],
  },
  'training-coach-mode': {
    heading: 'About Guided GTO Coach Mode',
    lead:
      'Guided GTO Coach Mode Teaches Six Lessons: Preflop Basics, 3-Bet Strategy, C-Bet Fundamentals, Pot Odds And MDF, Turn Strategy And River Mastery. Each Lesson Explains The Concepts First And Then Runs A Short Practice Quiz With An Explanation After Every Answer. Quiz Results Are Local Practice: They Are Not Saved And Do Not Unlock Progress, Which Belongs To The Verified Training Arena. Free To Study.',
    links: [
      { name: 'Strategy Concept Tutorial', href: '/hub/training/scenario-demo', text: 'Learn How Solver Baselines, Frequencies And EV Loss Work.' },
      { name: 'Poker Strategy Library', href: '/learn', text: 'Read Full Long-Form Guides On GTO And Exploitative Play.' },
      { name: 'Jarvis Training Insights', href: '/hub/training/jarvis', text: 'Your Priority Leak Curriculum From Recorded Training Sessions.' },
    ],
  },
  'training-community-leaderboard': {
    heading: 'About The GTO Training Community Leaderboard',
    lead:
      'The GTO Training Community Leaderboard Ranks Smarter Poker Players This Week Or All Time On Training Accuracy, Sessions And Streaks, Overall Or Within One Category: Cash, MTT, Spins, Psychology Or Advanced. Rankings Come From Graded Training Sessions, Not From Chips Won. Free To Compete, Free To View, And Nothing On The Board Is A Payout.',
    links: [
      { name: 'Training Leaderboard', href: '/hub/training/leaderboard', text: 'Compare Pure Solver Decision Accuracy Across All Drills.' },
      { name: 'Community Training Feed', href: '/hub/training/training-feed', text: 'Recent Sessions, Streaks, Badges And Rank Ups From The Community.' },
      { name: 'Daily Challenge', href: '/hub/training/daily-challenge', text: 'One Graded Spot Per Day, With A Streak And A Thirty Day History.' },
    ],
  },
  'training-custom-rake': {
    heading: 'About The Poker Rake Cost Estimator',
    lead:
      'The Poker Rake Cost Estimator Turns A Rake Percentage, A Cap And A Big Blind Into An Estimate Of Rake Paid Per Pot, Per Hour And Per 40-Hour Month, In Big Blinds. Presets Cover Online And Live Rake Structures, Or Enter Your Own. The Estimate States Its Assumptions (An Average Pot Size, 28 Hands Per Hour And The Share Of Pots Raked) And Does Not Solve A Poker Tree Or Prescribe A Range. Free Calculator.',
    links: [
      { name: 'Rake Sensitivity Explorer', href: '/hub/training/rake-solutions', text: 'An Authored Illustration Of How Rake Moves Reference Preflop Values.' },
      { name: 'Bankroll Manager', href: '/hub/bankroll-manager', text: 'Log Real Sessions And Track Results And Your Bankroll Over Time.' },
      { name: 'Preflop Range Charts', href: '/hub/training/preflop-charts', text: 'Compare 6-Max 100BB Raise-First-In And Defense Charts By Position.' },
    ],
  },
  'training-custom-solve': {
    heading: 'About Custom GTO Spot And Preflop Query',
    lead:
      'Custom GTO Spot And Preflop Query Lets You Set Hero And Villain Positions, An Effective Stack From 20 To 200 Big Blinds And Optional Board Cards For 6-Max Cash. Before A Flop Is Chosen It Queries The Authored 100BB Raise-First-In Reference; With A Full Board It Shows An Audited Exact Root Decision Only When One Exists, And Otherwise Shows No Result Rather Than A Modelled One. Free Reference Tool.',
    links: [
      { name: 'Solutions Library', href: '/hub/training/solutions', text: 'Browse The Full Collection Of Audited Solver Baselines.' },
      { name: 'Hand Lab Analyzer', href: '/hub/training/hand-lab', text: 'Hand Versus Hand Equity For Holdem And PLO On Any Board.' },
      { name: 'Preflop Charts Matrix', href: '/tools/preflop-ranges', text: 'Interactive Public 13x13 Preflop Range Viewer.' },
    ],
  },
  'training-daily-challenge': {
    heading: 'About The Daily Poker Hand Of The Day Challenge',
    lead:
      'The Daily Poker Hand Challenge Deals One Spot Per Day, Changing At Midnight Central Time, For Everyone On Smarter Poker. Submit Your Decision And The Server Grades It, Records It Against Your Consecutive Daily Streak, And Keeps A Thirty Day History Of Your Results. Free Daily Entry.',
    links: [
      { name: 'Daily Challenges Hub', href: '/hub/training/challenges', text: 'Weekly And Monthly Challenge Definitions; Live Tracking Is Paused.' },
      { name: 'Community Leaderboard', href: '/hub/training/community-leaderboard', text: 'See How Your Daily Streak Ranks Against Other Players.' },
      { name: 'GTO Training', href: '/hub/training', text: 'Continue Practicing In Over 100 Full Scenario Games.' },
    ],
  },
  'training-drill-builder': {
    heading: 'About The Custom Poker Drill Builder',
    lead:
      'The Custom Poker Drill Builder Assembles A Practice Session From The Format, Game Variant, Hero Position, Street And Stack Depth You Choose, Then Opens It In The Training Arena. Sign In To Save Drills And Reload Them, Or Copy A Share Link For A Study Partner. Free To Build.',
    links: [
      { name: 'Quiz Builder', href: '/hub/training/quiz-builder', text: 'Create Shareable Multi-Question GTO Strategy Quizzes.' },
      { name: 'Range Builder', href: '/hub/training/range-builder', text: 'Build A 100BB Raise-First-In Range And Compare It With A Reference.' },
      { name: 'Weak Spot Autopilot', href: '/hub/training/autopilot', text: 'Let The Engine Automatically Queue Your Lowest-Accuracy Spots.' },
    ],
  },
  'training-famous-finals': {
    heading: 'About The Famous Finals Training Archive',
    lead:
      'The Famous Finals Archive Is An Ungraded Navigation Page. Its Earlier Final Table Reconstructions Had No Cited Hand Histories And No Sealed Solver Artifacts, So Their Stacks, Frequencies, EVs And Outcomes Are Not Shown As Historical Fact, And Nothing Here Is Scored. It Links Instead To The Final Table And ICM Training That Is Verified. Free To Open.',
    links: [
      { name: 'Final Table Simulator', href: '/hub/training/final-table-sim', text: 'Play Final Table Spots In The Training Arena.' },
      { name: 'ICM Simulator', href: '/hub/training/icm-simulator', text: 'Turn Stacks And Payouts Into Malmuth-Harville Prize Equity.' },
      { name: 'Poker Tours Directory', href: '/hub/poker-tours', text: 'Follow Current WSOP, WPT And Regional Championship Stops.' },
    ],
  },
  'training-final-table-sim': {
    heading: 'About The Final Table Sim',
    lead:
      'Final Table Payouts Covers Prize Jumps, ICM Prize Equity And Break-Even Win Rates. Use The Stacks And Payouts In Each Question And Review The Calculation After Answering. The First Three Levels Are Free. Higher Levels Need VIP Or A GTO Training Day Pass Paid In Diamonds. For Prize Equity Math From Stacks And Payouts, Use The ICM Calculator Linked Below.',
    links: [
      { name: 'ICM Calculator', href: '/tools/icm-calculator', text: 'Compute Instant Malmuth-Harville Tournament Equity Shares.' },
      { name: 'Tournament ICM Simulator', href: '/hub/training/icm-simulator', text: 'Turn Stacks And Payouts Into Malmuth-Harville Prize Equity.' },
      { name: 'Famous Finals Archive', href: '/hub/training/famous-finals', text: 'An Ungraded Archive Page Linking To Verified Final Table Training.' },
    ],
  },
  'training-flashcards': {
    heading: 'About Spaced-Repetition GTO Poker Flashcards',
    lead:
      'Spaced-Repetition GTO Poker Flashcards Apply The SuperMemo SM-2 Scheduling Algorithm To Decks Of Preflop, Postflop, Math, Theory And PLO8 Cards. Tap A Card To Reveal The Answer, Then Rate Your Recall So Hard Cards Come Back Sooner And Mastered Ones Are Scheduled Further Out, With A Mastery Progress Count Per Deck. Free Study Tool.',
    links: [
      { name: 'Quick Warmup', href: '/hub/training/quick-warmup', text: 'Run A Five-Minute Speed Drill Before Sitting Down To Play.' },
      { name: 'Preflop Reference Charts', href: '/hub/training/preflop-charts', text: 'Review The 6-Max 100BB Preflop Reference Charts.' },
      { name: 'Poker Glossary', href: '/glossary', text: 'Definitions For Every Mathematical And GTO Term On The Cards.' },
    ],
  },
  'training-focus-timer': {
    heading: 'About The Poker Session Pomodoro Focus Timer',
    lead:
      'The Poker Session Pomodoro Focus Timer Runs 25-Minute Focus Blocks With Break Timers Between Them And Logs Completed Sessions On Your Device, So Your Recent Sessions Are There When You Come Back. Use It To Break Study Or A Long Playing Session Into Timed Intervals With Scheduled Breaks Before Fatigue Sets In. Free Utility.',
    links: [
      { name: 'Session Warmup Protocol', href: '/hub/training/session-warmup', text: 'Complete A Six-Step Mental Readiness Check Before Playing.' },
      { name: 'Tilt Guard Coach', href: '/hub/training/tilt-guard', text: 'Spot Accuracy Drops In Recent Sessions And Run Cool Down Exercises.' },
      { name: 'Quick Warmup Drill', href: '/hub/training/quick-warmup', text: 'Calibrate Decision Speed In Five Minutes Before Your Timer Starts.' },
    ],
  },
  'training-gto-news': {
    heading: 'About GTO Strategy Tips And Training Articles',
    lead:
      'GTO Strategy Tips And Training Articles Collects Short Strategy Pieces On Topics Such As Range Advantage, Minimum Defense Frequency, Blockers And ICM, With Category Filters, Search, Bookmarks, Reading Progress And A Daily Tip. When Live Articles Cannot Load, The Page Says It Is Showing Sample Content. Free To Read.',
    links: [
      { name: 'Poker Strategy Library', href: '/learn', text: 'Deep-Dive Syllabus Lessons On Preflop, Postflop And ICM.' },
      { name: 'Original Poker Research', href: '/research', text: 'Computed Poker Math, US Tax Rules And Guides From Smarter Poker.' },
      { name: 'Poker News Feed', href: '/hub/news', text: 'Tournament Headlines And Industry Coverage, Several Times A Day.' },
    ],
  },
  'training-gto-preloader': {
    heading: 'About The Offline GTO Training Pack Preloader',
    lead:
      'The Offline GTO Training Pack Preloader Downloads Signed Training Question Packs For The Levels You Have Unlocked Into This Device, So A Training Session Can Ride Out A Short Loss Of Connection. Grading Still Waits For The Server, So The Cache Covers A Brief Drop In Signal Rather Than A Whole Offline Session. Free Offline Utility.',
    links: [
      { name: 'Install Smarter Poker App', href: '/hub/install', text: 'Add Smarter Poker To Your Home Screen As An App.' },
      { name: 'GTO Flashcards', href: '/hub/training/flashcards', text: 'Review Spaced-Repetition Strategy Decks.' },
      { name: 'GTO Training Hub', href: '/hub/training', text: 'Over 100 Scenario Games And Drills.' },
    ],
  },
  'training-hand-comparison': {
    heading: 'About The A/B Poker Hand Equity Comparison Tool',
    lead:
      'The A/B Poker Hand Equity Comparison Tool Puts Two Holdem Hands Side By Side, With Or Without Board Cards, And Runs 3,000 Monte Carlo Run-Outs To Show Each Hand Equity, How Often Each Wins And How Often They Chop. Re-Run For Fresh Run-Outs Or Change The Board To Study How The Result Moves. Free Analytical Tool.',
    links: [
      { name: 'Poker Odds Calculator', href: '/tools/poker-odds-calculator', text: 'Hand Equity For Holdem, Omaha, Stud And Razz, Counted Exactly Once A Flop Is Set.' },
      { name: 'Starting Hands Encyclopedia', href: '/learn/hands', text: 'Complete Strategic Profiles For All 169 Texas Holdem Starting Hands.' },
      { name: 'Hand Lab Analyzer', href: '/hub/training/hand-lab', text: 'Hand Versus Hand Equity For Holdem And PLO On Any Board.' },
    ],
  },
  'training-hand-lab': {
    heading: 'About The Interactive Poker Hand Lab',
    lead:
      'The Poker Hand Lab Compares Your Hand Against One Opponent Hand In Holdem, PLO4, PLO5, PLO6 Or PLO8, On Any Board From Preflop To The River, And Reports Each Hand Equity With The Number Of Iterations Run. It Is Hand Versus Hand Equity, Not A Range Estimate, And It Does Not Classify Textures Or Recommend Bet Plans. Free Strategy Lab.',
    links: [
      { name: 'Hand Comparison Tool', href: '/hub/training/hand-comparison', text: 'Compare Two Exact Starting Hands Across Different Boards.' },
      { name: 'Custom Solve Query', href: '/hub/training/custom-solve', text: 'Look Up Audited Solver Reference Ranges By Position And Stack.' },
      { name: 'Hand History Upload', href: '/hub/training/hand-history-upload', text: 'Upload Played Hands For Automated Street-By-Street Review.' },
    ],
  },
  'training-icm-simulator': {
    heading: 'About The Tournament ICM Equity Simulator',
    lead:
      'The Tournament ICM Equity Simulator Turns Chip Stacks And A Prize Pool Structure Into Each Player Malmuth-Harville Prize Equity, Shown Beside Their Chips, So You Can See What A Stack Is Worth In Prize Money Rather Than In Chips. It Also Links To An ICM Practice Spot In The Training Arena At The Hero Stack Depth. Free Tournament Tool.',
    links: [
      { name: 'Public ICM Calculator', href: '/tools/icm-calculator', text: 'Calculate Instant Multi-Stack Tournament Payout Equities.' },
      { name: 'Final Table Simulator', href: '/hub/training/final-table-sim', text: 'Play Final Table Spots And Review Each Decision.' },
      { name: 'Tournament Prep Planner', href: '/hub/training/tournament-prep', text: 'Starting Stack, M-Ratio And Blind Level Projections.' },
    ],
  },
  'training-multi-table': {
    heading: 'About The Multi-Table GTO Practice Simulator',
    lead:
      'The Multi-Table GTO Practice Simulator Trains Your Visual Scanning Speed And Decision Accuracy Across Two To Four Simultaneous Poker Tables Running On Independent Action Clocks. Build The Cognitive Stamina Required For Online Grinding Or Fast-Paced Live Events Without Sacrificing Solver Precision Under Time Bank Pressure. Free Multi-Table Trainer.',
    links: [
      { name: 'Quick Warmup', href: '/hub/training/quick-warmup', text: 'Start With Single-Table High-Speed Decision Calibration.' },
      { name: 'Focus Timer', href: '/hub/training/focus-timer', text: 'Structure Multi-Table Grinding Into Timed Pomodoro Blocks.' },
      { name: 'GTO Training Hub', href: '/hub/training', text: 'Return To Single-Table Scenario Games And Deep Study.' },
    ],
  },
  'training-multiway-preflop': {
    heading: 'About The Multiway Preflop Reference Viewer',
    lead:
      'The Multiway Preflop Reference Viewer Shows Authored Teaching Examples Of How Cold-Calling, Squeezing And Over-Calling Ranges Tighten When Three Or Four Players Enter The Pot Before The Flop. These Hand Sets Are Teaching References, Not Solver Exports, So They Are Ungraded And Carry No GTO Or EV Claim. Free Reference Viewer.',
    links: [
      { name: 'Preflop Reference Charts', href: '/hub/training/preflop-charts', text: 'Compare 6-Max 100BB Raise-First-In And Versus 3-Bet Charts.' },
      { name: 'Public Preflop Range Matrix', href: '/tools/preflop-ranges', text: 'Explore 13x13 Positional Charts Across Stack Depths.' },
      { name: 'Rake Sensitivity Explorer', href: '/hub/training/rake-solutions', text: 'An Authored Illustration Of How Rake Moves Reference Preflop Values.' },
    ],
  },
  'training-position-mastery': {
    heading: 'About The Poker Table Position Mastery Heatmap',
    lead:
      'The Poker Table Position Mastery Heatmap Shows Your Recorded Training Accuracy, Hands And Expected Value Loss Seat By Seat Across All Six 6-Max Positions, From Under The Gun To The Big Blind. It Names Your Weakest Position And Links Straight To Drills For It. Free Diagnostic Tool.',
    links: [
      { name: 'Weakness Scanner', href: '/hub/training/weakness-scanner', text: 'Scan Street-By-Street And Action-Line Accuracy Breakdowns.' },
      { name: 'Preflop Reference Charts', href: '/hub/training/preflop-charts', text: 'Review The 6-Max 100BB Preflop Reference Charts.' },
      { name: 'Weak Spot Autopilot', href: '/hub/training/autopilot', text: 'Automatically Drill Your Lowest-Scoring Table Positions.' },
    ],
  },
  'training-preflop-charts': {
    heading: 'About The 6-Max 100BB Preflop Range Browser',
    lead:
      'The 6-Max 100BB Preflop Range Browser Displays 13x13 Starting Hand Matrices For Raise-First-In, Versus 3-Bet And Big Blind Defense Spots Across The Table Positions, With Percentage Summaries And A Side-By-Side Compare Mode. The Raise-First-In Charts Are Free; The Other Spots And Compare Mode Need VIP Or A GTO Training Day Pass Paid In Diamonds.',
    links: [
      { name: 'Preflop Range Lab', href: '/hub/preflop-charts', text: 'Test Your Range Memory In Interactive Preflop Drills.' },
      { name: 'Multiway Preflop Viewer', href: '/hub/training/multiway-preflop', text: 'Authored Examples Of Ranges In Three-Way And Squeeze Pots.' },
      { name: 'Range Builder', href: '/hub/training/range-builder', text: 'Paint And Practice Your Own Custom 13x13 Hand Matrices.' },
    ],
  },
  'training-qre-explorer': {
    heading: 'About The Quantal Response Toy Model Explorer',
    lead:
      'The Quantal Response Explorer Is A Toy Model: It Shows How A Softmax With A Concentration Parameter, Lambda, Turns A Set Of Authored Utility Weights Into Action Probabilities, From Nearly Even At Low Lambda To Concentrated At High Lambda. It Contains No Solver Output, No Nash Frequencies, No Measured Player Data And No Strategy Advice. Free Game Theory Illustration.',
    links: [
      { name: 'Strategy Concept Tutorial', href: '/hub/training/scenario-demo', text: 'Foundational Guide To Nash Equilibrium And EV Loss.' },
      { name: 'Original Poker Research', href: '/research', text: 'Read First-Party Studies On Solver Benchmarks And Strategy.' },
      { name: 'Poker Glossary', href: '/glossary', text: 'Look Up Equilibrium, Indifference, Exploitability And More.' },
    ],
  },
  'training-quick-warmup': {
    heading: 'About The 5-Minute Pre-Session Poker Speed Warmup',
    lead:
      'The 5-Minute Pre-Session Poker Speed Warmup Is A Timed Five Minute Session: Answer GTO Questions As Fast As You Can While The Clock Tracks Your Pace, With The Game Picking From Your Weakest Area Unless You Choose A Focus. It Reports How Many Questions You Answered And How Accurately, So You Can Check Your Speed Before Sitting Down At A Real Table. Free Warmup Drill.',
    links: [
      { name: 'Session Warmup Protocol', href: '/hub/training/session-warmup', text: 'Pair Speed Drills With The Six-Step Mental Readiness Checklist.' },
      { name: 'GTO Flashcards', href: '/hub/training/flashcards', text: 'Review Key Frequencies With Spaced-Repetition Cards.' },
      { name: 'Daily Challenge', href: '/hub/training/daily-challenge', text: 'Solve Today Featured Community Hand After Warming Up.' },
    ],
  },
  'training-quiz-builder': {
    heading: 'About The Custom GTO Poker Quiz Builder',
    lead:
      'The Custom GTO Poker Quiz Builder Lets Coaches, Study Group Leaders And Players Write Multi-Question Strategy Quizzes With A Board Texture, Stack Size, Answer Options And An Optional Explanation For Each Question. Name A Quiz To Save It, Practise It Yourself, Or Copy A Share Link That Opens It As A Study Pack In The Training Arena. Free Authoring Tool.',
    links: [
      { name: 'Custom Drill Builder', href: '/hub/training/drill-builder', text: 'Assemble Filtered Practice Sets From Existing Solver Spots.' },
      { name: 'Study Group Finder', href: '/hub/training/study-group-finder', text: 'Connect With Poker Study Partners To Share Custom Quizzes.' },
      { name: 'Poker Trivia Hub', href: '/hub/trivia', text: 'Play Server-Scored Competitive Poker Knowledge Challenges.' },
    ],
  },
  'training-rake-solutions': {
    heading: 'About The Poker Rake Sensitivity Curve Explorer',
    lead:
      'The Poker Rake Sensitivity Curve Explorer Visualizes How Preflop Opening Frequencies, Cold-Calling Shares, And Three-Bet Ratios Shift Across Zero-Rake Tournament Environments, Low-Rake High Stakes, And High-Rake Micro Or Live Games. Inspect Why High Pot Drop Eliminates Marginal Flat Calls And Pushes Profitable Pre-Flop Strategy Toward Three-Bet-Or-Fold Constructions. Free Model Explorer.',
    links: [
      { name: 'Rake Cost Estimator', href: '/hub/training/custom-rake', text: 'Estimate Rake Paid Per Pot And Per Hour Across Stakes.' },
      { name: 'Preflop Reference Charts', href: '/hub/training/preflop-charts', text: 'Browse Baseline 6-Max 100BB Opening And Defense Charts.' },
      { name: 'Multiway Preflop Viewer', href: '/hub/training/multiway-preflop', text: 'See How Multiway Pots And Squeezes Interact With Rake.' },
    ],
  },
  'training-range-builder': {
    heading: 'About The Interactive 13x13 Preflop Range Builder',
    lead:
      'The Interactive 13x13 Preflop Range Builder Lets You Build A 6-Max Cash Raise-First-In Range At 100BB Position By Position, Then Compares It With An Authored Practice Reference: Hands In Both, Hands You Left Out And Hands You Added, With Combo Counts. The Reference Is A Teaching Range, Not A Verified Solver Artifact. Free Range Tool.',
    links: [
      { name: 'Preflop Reference Charts', href: '/hub/training/preflop-charts', text: 'Compare Your Grid Against The 6-Max 100BB Reference Charts.' },
      { name: 'Starting Hands Guide', href: '/learn/hands', text: 'Read Detailed Strategy Profiles For All 169 Starting Hands.' },
      { name: 'Custom Drill Builder', href: '/hub/training/drill-builder', text: 'Assemble A Practice Session By Position, Street And Stack.' },
    ],
  },
  'training-risk-analyzer': {
    heading: 'About The Poker Risk Of Ruin Simulator',
    lead:
      'The Poker Risk Of Ruin Simulator Runs 1,000 Simulated Careers Of 10,000 Hands Each From Your Win Rate In Big Blinds Per Hundred Hands, Your Standard Deviation And Your Dedicated Bankroll In Big Blinds, And Reports The Share Of Careers That Went Broke As Your Risk Of Ruin. Typical Standard Deviations For Live Full Ring, Online 6-Max And PLO Are Shown As A Guide. Free Quantitative Calculator.',
    links: [
      { name: 'Bankroll Manager', href: '/hub/bankroll-manager', text: 'Log Real Sessions And Track Results And Your Bankroll Over Time.' },
      { name: 'Rake Cost Estimator', href: '/hub/training/custom-rake', text: 'Estimate Rake Paid Per Pot And Per Hour Across Stakes.' },
      { name: 'Bankroll Tax Tracker Guide', href: '/features/bankroll-tax-tracker', text: 'Learn How Smarter Poker Tracks Bankroll Health And Sessions.' },
    ],
  },
  'training-scenario-demo': {
    heading: 'About The Interactive GTO Strategy And Solver Tutorial',
    lead:
      'The Interactive GTO Strategy Tutorial Teaches New And Intermediate Players How To Read Solver Output: Mixed Action Frequencies, Expected Value Loss In Big Blinds, Range Advantage And Minimum Defense. It Walks Through Guided Examples And Ends With A Concept Quiz. Every Chart On The Page Is An Illustrative Teaching Example, Not A Solve. Free Onboarding Guide.',
    links: [
      { name: 'Guided Coach Mode', href: '/hub/training/coach-mode', text: 'Continue With Structured Lessons And Check-For-Understanding Quizzes.' },
      { name: 'Solver Spot Study', href: '/hub/training/spot-trainer', text: 'Explore Answer-Revealed Solver Nodes At Your Own Pace.' },
      { name: 'Poker Glossary', href: '/glossary', text: 'Look Up Every Solver And Strategy Term Defined In Plain English.' },
    ],
  },
  'training-session-warmup': {
    heading: 'About The 6-Step Pre-Session Poker Mental Readiness Protocol',
    lead:
      'The 6-Step Pre-Session Poker Mental Readiness Protocol Walks Through A Mental Check, A Strategy Focus For The Session, A Bankroll Stop-Loss And A Warmup Timer Before You Sit Down At A Live Or Online Table, And Logs Each Completed Warmup On Your Device. Free Mental Game Tool.',
    links: [
      { name: 'Tilt Guard Coach', href: '/hub/training/tilt-guard', text: 'Spot Accuracy Drops In Recent Sessions And Run Cool Down Exercises.' },
      { name: '5-Minute Quick Warmup', href: '/hub/training/quick-warmup', text: 'A Timed Five Minute Speed Drill After Your Mental Check.' },
      { name: 'Focus Timer', href: '/hub/training/focus-timer', text: 'Lock In Timed High-Concentration Grinding Intervals.' },
    ],
  },
  'training-short-deck-trainer': {
    heading: 'About The Short Deck 6+ Holdem Rules And Equity Trainer',
    lead:
      'The Short Deck 6+ Holdem Rules And Equity Trainer Practises The 36-Card Format Where Twos Through Fives Are Removed, Using The Ruleset The Page States: A Flush Beats A Full House, And Ace-Six-Seven-Eight-Nine Is The Low Straight. It Combines Hand Versus Hand Monte Carlo Equity Estimates With Factual Rules Questions. Practice Only, And Free.',
    links: [
      { name: 'Poker Odds Calculator', href: '/tools/poker-odds-calculator', text: 'Compare Standard Holdem And Omaha Hand Equities.' },
      { name: 'Hand Comparison Tool', href: '/hub/training/hand-comparison', text: 'Evaluate Starting Hand Playability And Nut Potential.' },
      { name: 'GTO Training Hub', href: '/hub/training', text: 'Explore All Cash Game, Tournament And Variant Training Modes.' },
    ],
  },
  'training-skill-tree': {
    heading: 'About The Interactive Poker Skill Tree Progression Map',
    lead:
      'The Interactive Poker Skill Tree Organizes Training Into Four Branches, Preflop Foundations, Postflop Mastery, Advanced Theory And GTO Mastery, With Nodes Such As Open Raise, 3-Bet Ranges, C-Bet Basics, Turn Barrels, River Decisions, Pot Geometry And ICM Mastery. Nodes Unlock As Your Recorded Training Accuracy Passes Each Threshold; Sign In To Track Your Progress. Free Curriculum Map.',
    links: [
      { name: 'Guided Coach Mode', href: '/hub/training/coach-mode', text: 'Six Guided Strategy Lessons, Each With A Practice Quiz.' },
      { name: 'Poker Strategy Syllabus', href: '/learn', text: 'Forty Free Written Strategy Lessons.' },
      { name: 'Position Mastery Heatmap', href: '/hub/training/position-mastery', text: 'Check Your Seat-By-Seat Accuracy Across The Table.' },
    ],
  },
  'training-diagnostic': {
    heading: 'About The GTO Skill Diagnostic And 14-Day Study Plan',
    lead:
      'The GTO Skill Diagnostic Calibrates Your Poker Strategy Across Five Core Solver Pillars Using Audited PioSOLVER 3.8.0 Postflop Solutions And Converged Nash Equilibrium Spots, Computes A Real BB/100 EV-Loss Leak Index By Seat Position And Street Directly From Your Verified Training History, And Generates A Focused 14-Day Personalized Study Plan. Free Skill Assessment.',
    links: [
      { name: 'GTO Training Hub', href: '/hub/training', text: 'Launch Verified Solver And Nash Training Games.' },
      { name: 'Solutions Library', href: '/hub/training/solutions', text: 'Inspect Audited PioSOLVER Postflop Matrices And Hand-Class EV.' },
      { name: 'Weakness Scanner', href: '/hub/training/weakness-scanner', text: 'Review Measured Positional And Street Accuracy.' },
    ],
  },
  'training-spot-lab': {
    heading: 'About The GTO Spot Lab, Node-Lock Diff, And Texture Aggregate',
    lead:
      'The GTO Spot Lab Compares Audited PioSOLVER 3.8.0 Equilibrium Frequencies Against Five Exploitative Node-Locked Pool Archetypes Side By Side, Aggregates C-Bet And Check Strategies Across Dry, Wet, Monotone, And Paired Board Textures, And Includes An Interactive 13x13 Range Painting And Indifferent Combo Study Drill. Free Solver Study Lab.',
    links: [
      { name: 'Solutions Library', href: '/hub/training/solutions', text: 'Browse Validated PioSOLVER Postflop Matrices.' },
      { name: 'Custom Solve Studio', href: '/hub/training/custom-solve', text: 'Inspect Audited Matrices Or Queue On-Demand PioSOLVER 3.8.0 Solves.' },
      { name: 'GTO Training Hub', href: '/hub/training', text: 'Return To Server-Graded Training Drills.' },
    ],
  },
  'training-spot-trainer': {
    heading: 'About The Answer-Revealed Solver Spot Study Utility',
    lead:
      'The Answer-Revealed Solver Spot Study Utility Lets You Inspect Audited PioSOLVER Postflop Spots With The Solver Action Frequencies Visible Up Front. It Is Built For Open-Book Study Rather Than Timed Grading, So Nothing You Do Here Is Graded, Saved Or Counted Toward Your Ranked Training Accuracy. Free Study Mode.',
    links: [
      { name: 'Solutions Library', href: '/hub/training/solutions', text: 'Audited PioSOLVER Flop Solutions With Action Frequencies And Hand-Class EV.' },
      { name: 'Virtual Sandbox', href: '/hub/personal-assistant/sandbox', text: 'An Ungraded Scenario Lab, Kept Apart From Graded Training.' },
      { name: 'GTO Training Hub', href: '/hub/training', text: 'Switch To Signed, Server-Graded Training Scenarios.' },
    ],
  },
  'training-study-group-finder': {
    heading: 'About The Poker Study Group Finder And Directory',
    lead:
      'The Poker Study Group Finder Lists Public Study Groups With Their Format, Stakes, Time Zone, Focus, Schedule And Level, Filtered By Cash, Tournament, Live Cash, PLO Or Spins. Join A Group That Fits, Or Create Your Own And Set Its Member Limit. Free Community Directory.',
    links: [
      { name: 'Community Training Feed', href: '/hub/training/training-feed', text: 'Recent Sessions, Streaks, Badges And Rank Ups From The Community.' },
      { name: 'Custom Quiz Builder', href: '/hub/training/quiz-builder', text: 'Build Strategy Quizzes To Test Your Study Group.' },
      { name: 'Poker Social Hub', href: '/hub/social-media', text: 'Discuss Hands And Strategy With The Wider Community.' },
    ],
  },
  'training-tilt-guard': {
    heading: 'About The Poker Tilt Guard',
    lead:
      'The Poker Tilt Guard Reads The Accuracy Of Your Recent Verified Training Sessions And Flags A Sharp Drop As A Tilt Signal: Sessions At 75 Percent Or Better Read As Steady, 60 To 74 Percent As Watch, And Under 60 Percent As At Risk. A Guided Breathing Exercise, Cool Down Drills And Mental Game Tips, Including Deciding A Stop-Loss In Advance, Work At Any Time. Free Mental Game Coach.',
    links: [
      { name: 'Session Warmup Protocol', href: '/hub/training/session-warmup', text: 'Establish Stop-Loss Rules And Readiness Before You Play.' },
      { name: 'Focus Timer', href: '/hub/training/focus-timer', text: 'Timed Focus Blocks With Scheduled Breaks.' },
      { name: 'Responsible Gaming', href: '/hub/commander/responsible-gaming', text: 'Platform Tools For Limits, Cooling-Off Periods And Self-Exclusion.' },
    ],
  },
  'training-tournament-prep': {
    heading: 'About The Tournament Structure And M-Ratio Planner',
    lead:
      'The Tournament Structure And M-Ratio Planner Takes A Starting Stack And A Blind And Ante Schedule And Shows Your Starting Stack In Big Blinds, Its Harrington M-Ratio, And How Deep The Stack Would Be At Each Level If No Hands Were Played, With A Push Or Fold View For Short Stacks. Free Tournament Planner.',
    links: [
      { name: 'Tournament ICM Simulator', href: '/hub/training/icm-simulator', text: 'Turn Stacks And Payouts Into Malmuth-Harville Prize Equity.' },
      { name: 'Events Calendar', href: '/hub/events-calendar', text: 'Find Upcoming Live Poker Series And Daily Tournaments.' },
      { name: 'Final Table Simulator', href: '/hub/training/final-table-sim', text: 'Play Final Table Spots And Review Each Decision.' },
    ],
  },
  'training-training-feed': {
    heading: 'About The Community Training Activity Feed',
    lead:
      'The Community Training Activity Feed Shows Recent Training Activity From Players Across Smarter Poker: Completed Sessions, Streak Milestones, Badges, Mastery And Rank Ups, With A Filter For Each Kind So You Can Read Only The Activity You Care About. It Is A Way To See What Others Are Practising Before You Pick Your Own Next Drill. Free Live Feed.',
    links: [
      { name: 'Community Leaderboard', href: '/hub/training/community-leaderboard', text: 'Weekly And All Time Training Standings.' },
      { name: 'Daily Hand Challenge', href: '/hub/training/daily-challenge', text: 'One Graded Spot Per Day, With A Streak And A Thirty Day History.' },
      { name: 'Study Group Finder', href: '/hub/training/study-group-finder', text: 'Find Or Start A Study Group By Format And Stakes.' },
    ],
  },
  'training-weakness-scanner': {
    heading: 'About The Position And Street Leak Scanner',
    lead:
      'The Position And Street Leak Scanner Reads Your Verified Training Sessions Over The Last 7 Days, The Last 30 Days Or All Time, Ranks The Weaknesses It Can Measure By Severity Across Seats, Streets And Scenario Categories, And Links Each One To A Practice Spot. Free Diagnostic Scanner.',
    links: [
      { name: 'Weak Spot Autopilot', href: '/hub/training/autopilot', text: 'Stream Continuous Drills Targeting Your Lowest-Rated Spots.' },
      { name: 'Position Mastery Heatmap', href: '/hub/training/position-mastery', text: 'Compare Your Accuracy Across All Six Table Positions.' },
      { name: 'Personal Assistant Leak Finder', href: '/hub/personal-assistant/leaks', text: 'Run Full Post-Session Hand Audits With Jarvis.' },
    ],
  },
  'tools-plo-outs-calculator': {
    heading: 'About The PLO Straight Wrap And Flush Redraw Outs Calculator',
    lead:
      'The PLO Straight Wrap And Flush Redraw Outs Calculator Computes Exact Hypergeometric Turn And River Completion Equities For Four-Card And Five-Card Omaha Wraps (9, 13, 16, 17, And 20 Outs), Separating Nut Straight Outs From Dominated Dirty Outs And Accounting For Single Or Double Flush Redraws Across Multiway Pots, With Pot-Odds Break-Even Calling Thresholds. Free Omaha Tool.',
    links: [
      { name: 'PLO Max Bet Calculator', href: '/tools/plo-bet-calculator', text: 'Compute Exact Dealer 3x Plus Trail Plus Pot Raises.' },
      { name: 'Holdem And PLO Odds Calculator', href: '/tools/poker-odds-calculator', text: 'Card-Versus-Card Equity For Omaha Hands.' },
      { name: 'Poker Outs Calculator', href: '/tools/outs-calculator', text: 'Review Standard 1-To-21 Out Rule Of 4 And 2 Tables.' },
    ],
  },
  'tools-late-reg-calculator': {
    heading: 'About The Tournament Late-Registration ICM Equity Calculator',
    lead:
      'The Tournament Late-Registration ICM Equity Calculator Uses Malmuth-Harville Prize Pool Math To Measure How Much Tournament Chips Appreciate When Early Entrants Bust Out. Compare Entering At Level 1 Versus Late-Registering At 15BB To 30BB And See The Exact Dollar Value Gained And Break-Even Post-Entry ROI Threshold Required To Justify Skipping Early Levels. Free Tournament Tool.',
    links: [
      { name: 'Tournament ICM Calculator', href: '/tools/icm-calculator', text: 'Solve Final Table And Bubble Stack Dollar Equities.' },
      { name: 'Harrington M-Ratio Calculator', href: '/tools/m-ratio-calculator', text: 'Check Your Orbit Survival And Push-Fold Zone On Entry.' },
      { name: 'MTT Grind Session Planner', href: '/tools/mtt-grind-planner', text: 'Plan Full Tournament Schedules And ABI Exposure.' },
    ],
  },
  'tools-winrate-confidence-calculator': {
    heading: 'About The Poker Winrate Confidence Interval And Sample Size Calculator',
    lead:
      'The Poker Winrate Confidence Interval Calculator Computes Standard Error, 70%, 95%, And 99% Normal Confidence Bands In BB/100 Or Dollars Per Hour, Probability Of True Loss Over Any Sample Size, And The Exact Hand Or Hour Volume Required To Prove A Winning Edge At 95% Statistical Confidence In Live Or Online Cash Games. Free Quantitative Tool.',
    links: [
      { name: 'Poker Variance Simulator', href: '/tools/variance-calculator', text: 'Visualize Multi-Path Brownian Downswings And Confidence Cones.' },
      { name: 'Bankroll Risk Of Ruin Calculator', href: '/tools/bankroll-calculator', text: 'Convert Your Winrate And StdDev Into Buy-In Cushions.' },
      { name: 'Winrate And Hourly Calculator', href: '/tools/poker-winrate-calculator', text: 'Convert BB/100 Into Live And Online Hourly Income.' },
    ],
  },
  'tools-poker-trip-planner': {
    heading: 'About The Poker Festival And Vegas Trip Expense Overhead Calculator',
    lead:
      'The Poker Festival Trip Expense Planner Totals Airfare, Hotel Nights, Food And Ground Transport To Compute Your Effective Travel Expense Rake As A Percentage Of Planned Tournament Or Cash Buy-Ins, Along With Your Net Trip Expected Value, A Travel Bankroll Cushion, And The Winnings Needed To Break Even Before You Fly. Free Travel Tool.',
    links: [
      { name: 'Poker Series Schedule', href: '/hub/poker-series', text: 'Browse Upcoming WSOP, WPT, MSPT And Wynn Series.' },
      { name: 'Tournament Staking Calculator', href: '/tools/staking-calculator', text: 'Model Markup Packages To Offset Travel Overhead.' },
      { name: 'Cash Session Planner', href: '/tools/session-planner', text: 'Project Live Cash Game Hourly Income And Comps.' },
    ],
  },
  'tools-shot-clock': {
    heading: 'About The Live Poker Tournament Shot Clock And Time-Bank Timer',
    lead:
      'The Live Poker Tournament Shot Clock Is A WPT And Triton-Style Action Clock: A Primary Decision Timer Of 15, 20, 30 Or 45 Seconds, Time-Bank Extensions Of 30 Or 60 Seconds, A Time-Bank Card Counter For Seats One To Nine, And Audio Alerts As Time Runs Down. Built For High-Roller Events, Charity Tournaments And Home Games. Free Table Utility.',
    links: [
      { name: 'Blind Structure Generator', href: '/tools/blind-structure-calculator', text: 'Build TDA-Compliant Tournament Blind Schedules.' },
      { name: 'Home Game Setup Kit', href: '/tools/home-game-kit', text: 'Calculate Starting Chip Denominations And Printable Rules.' },
      { name: 'Mixed Game Placards', href: '/tools/mixed-game-placards', text: 'Track 8-Game And HORSE Dealer Rotations At The Table.' },
    ],
  },
  'tools-geometric-bet-calculator': {
    heading: 'About The Multi-Street 2e And 3e Geometric Bet Sizing Calculator',
    lead:
      'The Multi-Street Geometric Bet Sizing Calculator Solves The Exact Equal Pot-Fraction Bet Size Needed Across One, Two (2e), Or Three (3e) Streets To Put The Remaining Effective Stack All-In Smoothly On The River, Complete With Street-By-Street Pot Progression, Defender Minimum Defense Frequency, And Polarized Bluff-To-Value Ratios. Free Solver Tool.',
    links: [
      { name: 'SPR Calculator', href: '/tools/spr-calculator', text: 'Check Stack-To-Pot Ratio Commitment Zones On The Flop.' },
      { name: 'Pot Odds And MDF Calculator', href: '/tools/pot-odds-calculator', text: 'Verify Defender Minimum Defense Frequency And Bluff Alpha.' },
      { name: 'Flop Board Texture Analyzer', href: '/tools/board-texture-analyzer', text: 'Match Geometric Overbets To Nut-Advantage Boards.' },
    ],
  },
  'tools-table-selection-calculator': {
    heading: 'About The Live Cash Game Table Selection And Profitability Scorer',
    lead:
      'The Live Cash Game Table Selection Scorer Grades A Live Table From S-Tier To F-Tier Using The Number Of Recreational Players Above 40 Percent VPIP, Average Table Stack Depth In Big Blinds, The Rake And Its Cap, And Straddle Or Bomb-Pot Frequency Per Orbit, And Estimates How The Table Changes Your Hourly Win Rate. Free Live Cash Tool.',
    links: [
      { name: 'Live Rake Calculator', href: '/tools/rake-calculator', text: 'Compare Pot Rake Caps Against Timed Seat Rentals.' },
      { name: 'Straddle And Bomb Pot Calculator', href: '/tools/straddle-calculator', text: 'Measure Effective Stack Compression And Dead Money EV.' },
      { name: 'Player Archetype Exploit Hub', href: '/learn/player-types', text: 'Counter Calling Stations, Maniacs And OMCs At Your Table.' },
    ],
  },
  'tools-mtt-grind-planner': {
    heading: 'About The Multi-Table Tournament Session And ABI Bankroll Planner',
    lead:
      'The MTT Grind Session And ABI Bankroll Planner Computes Total Session Buy-In Exposure Including Re-Entries, Average Buy-In (ABI) Bankroll Multiples, Binomial Probability Of A Zero-Cash Brick Session, And Expected Net Session Profit Across Your Full Multi-Table Tournament Schedule For Online Or Live Series Grinders. Free MTT Planner.',
    links: [
      { name: 'Late-Reg ICM Calculator', href: '/tools/late-reg-calculator', text: 'Find +EV Late-Registration Entry Windows Across Your Schedule.' },
      { name: 'PKO And Mystery Bounty Calculator', href: '/tools/bounty-calculator', text: 'Convert Knockout Bounties Into Starting-Stack Chips.' },
      { name: 'Bankroll Risk Of Ruin Calculator', href: '/tools/bankroll-calculator', text: 'Audit Long-Term Tournament Downswing Survival.' },
    ],
  },
  'learn-player-types': {
    heading: 'About The Poker Player Archetypes And Exploitative Strategy Encyclopedia',
    lead:
      'The Poker Player Archetypes Encyclopedia Profiles The Eight Canonical Opponents In Live And Online Poker (OMC, Calling Station, Maniac, TAG, LAG, Short-Stack Capper, Passive Trapper, And GTO Grinder) With Exact VPIP, PFR, And Three-Bet Ranges, Core Postflop Leaks, And Solver-Backed Exploitative Counter-Strategies For Every Stake. Free Strategy Hub.',
    links: [
      { name: 'Live Table Selection Scorer', href: '/tools/table-selection-calculator', text: 'Grade Table Profitability From Recreational Player Counts.' },
      { name: 'Live Poker Tells Guide', href: '/learn/live-poker-tells', text: 'Combine HUD Archetypes With Physical Timing And Sizing Tells.' },
      { name: 'Position Strategy Hub', href: '/learn/positions', text: 'Compare Exploitative Deviations Against 9-Seat GTO Baselines.' },
    ],
  },
  'learn-board-textures': {
    heading: 'About The 12 Canonical Flop Board Textures And GTO C-Bet Encyclopedia',
    lead:
      'The Canonical Flop Board Textures Encyclopedia Deconstructs The Twelve Fundamental Flop Archetypes In Single-Raised And Three-Bet Pots, Detailing Pre-Flop Raiser Range Advantage, Nut Advantage, Continuation-Bet Frequencies, Optimal Bet Sizings, Big Blind Check-Raise Thresholds, And Turn Barrel Plans Across Wet And Dry Runouts. Free Postflop Hub.',
    links: [
      { name: 'Interactive Board Texture Analyzer', href: '/tools/board-texture-analyzer', text: 'Enter Any Custom 3-Card Flop For Instant C-Bet Sizing.' },
      { name: 'Geometric Bet Sizing Calculator', href: '/tools/geometric-bet-calculator', text: 'Plan 2e And 3e Multi-Street Overbet Jam Lines.' },
      { name: 'Starting Hands Encyclopedia', href: '/learn/hands', text: 'See How All 169 Starting Hands Connect With Flop Textures.' },
    ],
  },
  'learn-mental-game': {
    heading: 'About The Poker Mental Game, Tilt Control And Peak Performance Hub',
    lead:
      'The Poker Mental Game And Tilt Control Hub Covers The Seven Diagnostic Categories Of Poker Tilt, Pre-Session Warmup Protocols, Mid-Session Breathing And Logic-Injection Resets, A-Game To C-Game Inchworm Progression, Sleep And Nutrition Routines For Marathon Sessions, And Hard Stop-Loss Enforcement For Live And Online Grinders. Free Psychology Guide.',
    links: [
      { name: 'Tilt Guard Coach', href: '/hub/training/tilt-guard', text: 'Spot Accuracy Drops In Recent Sessions And Run Cool Down Exercises.' },
      { name: 'Pre-Session Warmup Protocol', href: '/hub/training/session-warmup', text: 'Complete The 6-Step Mental Readiness Protocol.' },
      { name: 'Winrate Confidence Calculator', href: '/tools/winrate-confidence-calculator', text: 'Separate Normal Statistical Variance From Tilt Leaks.' },
    ],
  },
  'learn-poker-as-a-business': {
    heading: 'About The Poker As A Business And Professional Operations Guide',
    lead:
      `The Poker As A Business Guide Provides A Complete Financial And Operational Blueprint For Serious And Professional Players: Segregating Risk Capital From Living Reserves, Qualifying For IRS Schedule C Filing Versus Schedule A Session Accounting, Navigating The ${POKER_TAX_ILLUSTRATIVE_FIGURES.taxYear} OBBBA Loss Rule (${POKER_TAX_LOSS_RULE_SHORT}), Managing Staking Contracts, And Controlling Festival Travel Overhead. Free Pro Guide.`,
    links: [
      { name: 'US Poker Tax Calculator', href: '/tools/poker-tax-calculator', text: `Compare Schedule A Session Caps Against Schedule C Pro Filing Under The ${Math.round(POKER_TAX_ILLUSTRATIVE_FIGURES.lossDeductibleShare * 100)}% Loss Rule.` },
      { name: 'Poker Trip Expense Planner', href: '/tools/poker-trip-planner', text: 'Calculate Travel Overhead Rake On Festival Buy-Ins.' },
      { name: 'Bankroll Manager', href: '/hub/bankroll-manager', text: 'Log Every Cash And Tournament Session With Receipt Exports.' },
    ],
  },
  'poker-rooms-international': {
    heading: 'About The International Live Poker Destinations And Global Tax Directory',
    lead:
      'The International Live Poker Destinations Directory Profiles The Ten Premier Global Poker Cities Outside The United States (London, Barcelona, Rozvadov, Monte Carlo, Prague, Manila, Macau, Melbourne, Montreal, And Nassau), Covering Flagship Cardrooms, Currencies, Typical Cash Game Stakes, Rake Caps, Major Festival Stops, And Local Visitor Tax Rules. Free Global Guide.',
    links: [
      { name: 'Live Poker Near Me Lobby', href: '/hub/poker-near-me/lobby', text: 'Browse Listed Cardrooms And Daily Tournament Schedules.' },
      { name: 'Poker Trip Expense Planner', href: '/tools/poker-trip-planner', text: 'Budget Flights, Hotels And Buy-Ins For International Stops.' },
      { name: 'Live Cash Rake Calculator', href: '/tools/rake-calculator', text: 'Compare International Rake Caps And Time Collections.' },
    ],
  },
  'learn-formulas': {
    heading: 'About The Poker Math Formulas And Equations Encyclopedia',
    lead:
      'The Poker Math Formulas Encyclopedia Documents The Fifteen Core Algebraic Invariants Behind Game Theory Optimal Poker: Pot Odds, Minimum Defense Frequency, Expected Value, Stack-To-Pot Ratio, Kelly Criterion, Risk Of Ruin, Malmuth-Harville ICM, Bubble Factor, Bounty Chip Equivalence, Fold Equity, Geometric Bet Sizing, Bluff-To-Value Ratio, Harrington M-Ratio, G-Bucks, And Bayes Range Updating. Free Reference.',
    links: [
      { name: 'Pot Odds And MDF Calculator', href: '/tools/pot-odds-calculator', text: 'Verify Breakeven Calling Equity And Minimum Defense Thresholds.' },
      { name: 'Tournament ICM Calculator', href: '/tools/icm-calculator', text: 'Solve Malmuth-Harville Prize Pool Equities And Bubble Factors.' },
      { name: 'Geometric Bet Sizing Solver', href: '/tools/geometric-bet-calculator', text: 'Compute 2e And 3e Multi-Street Overbet Fractions.' },
    ],
  },
  'learn-tournament-stages': {
    heading: 'About The MTT Tournament Stage Strategy Playbooks',
    lead:
      'The MTT Tournament Stage Strategy Playbooks Deconstruct Multi-Table Tournament Progression Across Eight Chronological Phases From Level 1 Deepstack Play Through Late Registration Entry, Pre-Bubble Stack Accumulation, Direct Money Bubble Pressure, In-The-Money Laddering, Final Two Tables Reshoving, 9-Handed Final Table ICM Combat, And Heads-Up For The Title. Free Tournament Blueprint.',
    links: [
      { name: 'Late-Reg ICM Calculator', href: '/tools/late-reg-calculator', text: 'Measure Instant Dollar Equity Gained By Entering At 15BB To 30BB.' },
      { name: 'Final Table ICM Simulator', href: '/hub/training/final-table-sim', text: 'Play Final Table Spots And Review Each Decision.' },
      { name: 'Push-Fold Calculator', href: '/tools/push-fold-calculator', text: 'Inspect Short-Stack All-In Jamming Ranges By Seat And Stack.' },
    ],
  },
  'learn-leaks': {
    heading: 'About The Poker Leak Diagnostic And Fix Encyclopedia',
    lead:
      'The Poker Leak Diagnostic And Fix Encyclopedia Profiles The Twelve Highest-Cost Expected Value Leaks In Cash Games And Tournaments, Detailing The Exact HUD Symptom Metric, Winrate Cost In Big Blinds Per Hundred Hands, Root Behavioral Cause, And Deterministic GTO Solver Cure Paired With Corrective Drills. Free Diagnostic Guide.',
    links: [
      { name: 'Automated Weakness Scanner', href: '/hub/training/weakness-scanner', text: 'Scan Your Graded Training History By Position And Street.' },
      { name: 'Jarvis Leak Finder', href: '/hub/personal-assistant/leaks', text: 'Run Post-Session Hand Audits For Recurring EV Bleeds.' },
      { name: 'Poker HUD Stats Hub', href: '/learn/hud-stats', text: 'Compare Your Database Metrics Against 15 GTO Solver Targets.' },
    ],
  },
  'learn-hud-stats': {
    heading: 'About The Poker HUD Stats And Population Tendencies Encyclopedia',
    lead:
      'The Poker HUD Stats Encyclopedia Covers All Fifteen Canonical Tracking Metrics (VPIP, PFR, 3-Bet, Fold-To-3-Bet, 4-Bet, Flop C-Bet, Fold-To-Flop-C-Bet, Turn C-Bet, WTSD, W$SD, WWSF, Aggression Factor, Steal, Fold-BB-To-Steal, And Flop Check-Raise) With Exact 6-Max And 9-Max GTO Targets, Population Averages, Sample Thresholds, And Exploits. Free Analytics Hub.',
    links: [
      { name: 'Player Archetype Exploits', href: '/learn/player-types', text: 'Map HUD Stat Profiles To The 8 Canonical Player Archetypes.' },
      { name: '100BB Preflop Range Matrix', href: '/tools/preflop-ranges', text: 'Inspect Exact 13x13 Opening And 3-Betting Matrices.' },
      { name: 'Poker Leak Encyclopedia', href: '/learn/leaks', text: 'Fix Your Own Out-Of-Bounds HUD Frequencies.' },
    ],
  },
  'learn-poker-myths-debunked': {
    heading: 'About Poker Myths Debunked By GTO Solvers',
    lead:
      'Poker Myths Debunked Fact-Checks Fifteen Widespread Table Folklore Claims With Combinatorics And Expected Value Math, Covering Full-Pot Dry-Flop Protection Bets, Early-Position Small-Pair Limping, Ace-King As A Drawing Hand, Always Continuation Betting, Quitting When Up Two Buy-Ins, And Risk-Averse Bubble Chip-Leader Play Across Live And Online Games. Free Fact-Check Hub.',
    links: [
      { name: 'Flop Board Texture Hub', href: '/learn/board-textures', text: 'See Why Dry High-Card Boards Favor Small 33% Range C-Bets.' },
      { name: '25 All-In Hand Matchups', href: '/learn/matchups', text: 'Verify Exact Combinatorial Equities For Classic Preflop Matchups.' },
      { name: 'Poker Math Formulas Hub', href: '/learn/formulas', text: 'Review The 15 Algebraic Equations Behind Solver Strategy.' },
    ],
  },
  'learn-format-migration-guide': {
    heading: 'About The Poker Format Transition And Migration Blueprint',
    lead:
      'The Poker Format Migration Blueprint Provides A Structured Mathematical Matrix For Players Transitioning Between Live Full-Ring Cash, Online 6-Max Cash, Multi-Table Tournaments, And Pot-Limit Omaha, Covering Adjustments For Rake Caps, Big Blind Antes, Stack-To-Pot Ratios, ICM Bubble Factors, And Two-Card Omaha Mandates. Free Transition Guide.',
    links: [
      { name: 'Best Poker Format Quiz', href: '/tools/format-quiz', text: 'Match Your Bankroll And Schedule To The Ideal Poker Format.' },
      { name: 'PLO Wrap Outs Calculator', href: '/tools/plo-outs-calculator', text: 'Count Nut Straight Wraps And Flush Redraws In 4-Card And 5-Card PLO.' },
      { name: 'Live Cash Rake Calculator', href: '/tools/rake-calculator', text: 'Measure How Casino Pot Drop And Time Charges Affect Ranges.' },
    ],
  },
  'authors-index': {
    heading: 'About The Smarter Poker Editorial And Solver Methodology Team',
    lead:
      'The Editorial And Solver Methodology Team Directory Profiles The Four Specialized Research And Verification Desks At Smarter Poker: The Quantitative Solver Desk, Live Venue Intelligence Team, Tournament And ICM Research Group, And AI And MCP Protocol Engineering Desk, Complete With Zenodo DOIs And Audit Protocols. Free Governance Hub.',
    links: [
      { name: 'Verification Methodology', href: '/verification-methodology', text: 'Read How Smarter Poker Audits Solver Baselines And Venue Records.' },
      { name: 'Original Poker Research', href: '/research', text: 'Explore First-Party Quantitative Studies And Open Datasets.' },
      { name: 'Decision Matrix', href: '/compare/decision-matrix', text: 'Review 20 Quantitative Best-X-For-Y Tool And Market Selections.' },
    ],
  },
  'compare-decision-matrix': {
    heading: 'About The Poker Decision And Recommendation Matrix',
    lead:
      'The Poker Decision And Recommendation Matrix Evaluates Twenty Specific Player Personas And Scenarios To Recommend The Optimal Calculator, GTO Trainer, Live Tax Jurisdiction, Bankroll Tracker, Venue Operating System, Or AI MCP Endpoint, Complete With Explicit Selection Criteria, Quantitative Justifications, And Runner-Up Comparisons. Free Decision Guide.',
    links: [
      { name: 'All Comparison Reports', href: '/compare', text: 'Every Side-By-Side Feature And Pricing Comparison Report.' },
      { name: '52 Free Poker Calculators', href: '/tools', text: 'Launch Every Browser-Native Solver And Table Utility Instantly.' },
      { name: 'Editorial Audit Desks', href: '/authors', text: 'Meet The 4 Quantitative And Venue Verification Teams.' },
    ],
  },
  'tools-multiway-all-in-calculator': {
    heading: 'About The 3-Way And 4-Way Multiway All-In Main And Side-Pot EV Calculator',
    lead:
      'The 3-Way And 4-Way Multiway All-In Pot And Side-Pot Expected Value Calculator Slices Unequal Player Chip Commitments Into A Main Pot And Sequential Side Pots With Dead-Money Allocation, Computing Exact Dollar And Chip Expected Value, Breakeven Equity Thresholds, And Uncalled Overbet Returns Across Complex Multiway Showdowns. Free Multiway Solver.',
    metrics: [
      { label: 'Supported All-In Way Count', value: '3-Way & 4-Way Showdowns' },
      { label: 'Pot Slicing Method', value: 'Main Pot + Sequential Side Pots' },
      { label: 'Core Equation', value: 'EV = P_main*Main + P_side*Side - Risk' },
    ],
    links: [
      { name: 'Multi-Way Side Pot Calculator', href: '/tools/side-pot-calculator', text: 'Split Main And Side Pots For Up To 9 All-In Players.' },
      { name: 'Multiway Poker Odds Calculator', href: '/tools/poker-odds-calculator', text: 'Simulate Exact 3-Way And 4-Way Holdem And PLO Equities.' },
      { name: 'Pot Odds And MDF Calculator', href: '/tools/pot-odds-calculator', text: 'Verify Heads-Up Calling Equity And Minimum Defense Thresholds.' },
    ],
  },
  'tools-mystery-bounty-tracker': {
    heading: 'About The Live Mystery Bounty Pool Tracker And Envelope EV Calculator',
    lead:
      'The Live Mystery Bounty Pool Tracker Recalculates The Expected Value Of The Remaining Unopened Envelopes As Prizes Are Pulled On Day 2, Converting The Average Envelope Value Into Starting-Stack Chip Equivalents, Tracking Whether The Top Bounty Is Still In The Drum, And Adjusting All-In Calling Equity For Covering Stacks. Free Tournament Bounty Tool.',
    metrics: [
      { label: 'Core Valuation Model', value: 'Remaining Pool / Live Envelopes' },
      { label: 'Chip Conversion Basis', value: 'Avg Envelope EV To Starting Stack' },
      { label: 'Top-Prize Tracking', value: 'Whether The Top Bounty Is Still In The Drum' },
    ],
    links: [
      { name: 'PKO And Bounty Calculator', href: '/tools/bounty-calculator', text: 'Compute Progressive Knockout Bounty Power Factors And Chip Discounts.' },
      { name: 'Tournament ICM Calculator', href: '/tools/icm-calculator', text: 'Balance Final Table Survival Pressure Against Bounty Hunting.' },
      { name: 'MTT Tournament Stages Hub', href: '/learn/tournament-stages', text: 'Master In-The-Money And Mystery Bounty Phase Adjustments.' },
    ],
  },
  'tools-bubble-factor-calculator': {
    heading: 'About The Tournament ICM Bubble Factor And Risk Premium Matrix Calculator',
    lead:
      'The Tournament ICM Bubble Factor And Risk Premium Matrix Calculator Uses Recursive Malmuth-Harville Prize Pool Equities To Compute Pairwise Bubble Factors (Dollar Equity Lost Divided By Dollar Equity Gained), ICM Risk Premium Percentages, And Exact All-In Calling Equity Thresholds Across Every Seat Collision At A Final Table. Free ICM Tool.',
    metrics: [
      { label: 'Bubble Factor Formula', value: 'BF = DollarEV_Lost / DollarEV_Gained' },
      { label: 'Required All-In Equity', value: 'Eq_Req = BF / (BF + 1)' },
      { label: 'Matrix Shape', value: 'One Bubble Factor For Every Pair Of Seats' },
    ],
    links: [
      { name: 'Tournament ICM Calculator', href: '/tools/icm-calculator', text: 'Convert Full Final Table Chip Counts Into Real Dollar Equities.' },
      { name: 'Satellite Seat-Bubble Calculator', href: '/tools/satellite-calculator', text: 'Solve Equal-Prize Satellite Survival And AA/KK Fold Thresholds.' },
      { name: 'Final Table Chop Calculator', href: '/tools/chop-calculator', text: 'Compare Malmuth-Harville ICM Chops Against Chip Chops.' },
    ],
  },
  'tools-bluff-catching-calculator': {
    heading: 'About The River Bluff-Catching, Minimum Defense Frequency And Blocker EV Calculator',
    lead:
      'The River Bluff-Catching And Blocker Expected Value Calculator Evaluates Polarized River Calling Decisions By Combining Pot-Odds Break-Even Bluff Frequency (Alpha), Defender Minimum Defense Frequency (MDF), And Card-Removal Blocker Multipliers That Discount Villain Nut Value Combinations Or Eliminate Missed Flush And Straight Draw Bluffs. Free Postflop Solver.',
    metrics: [
      { label: 'Break-Even Bluff Alpha', value: 'Alpha = Bet / (Pot + 2 * Bet)' },
      { label: 'Minimum Defense (MDF)', value: 'MDF = Pot / (Pot + Bet)' },
      { label: 'Blocker Card Removal', value: 'Value vs Bluff Combo Ratio Shift' },
    ],
    links: [
      { name: 'Pot Odds And MDF Calculator', href: '/tools/pot-odds-calculator', text: 'Review Standard Bet Sizing Pot Odds And MDF Reference Tables.' },
      { name: 'Multi-Street Barrel Calculator', href: '/tools/multi-street-ev-calculator', text: 'Analyze Flop-Turn-River Cumulative Fold Equity And Sizing.' },
      { name: 'Geometric Bet Sizing Solver', href: '/tools/geometric-bet-calculator', text: 'Compute 2e And 3e Polarized River Overbet Jam Lines.' },
    ],
  },
  'tools-multi-street-ev-calculator': {
    heading: 'About The Multi-Street Flop-Turn-River Barrel And Cumulative Fold Equity Calculator',
    lead:
      'The Multi-Street Barrel And Cumulative Fold Equity Calculator Models Street-By-Street Pot Growth, Sequential Villain Call-Through Probability, And Cumulative Double-Barrel And Triple-Barrel Bluff Breakeven Thresholds Across Flop, Turn, And River Betting Lines, With Presets For Single-Raised And 3-Bet Pots, So You Can See How Often A Planned Barrel Must Work To Break Even. Free Postflop Planner.',
    metrics: [
      { label: 'Call-Through Formula', value: 'P_SD = (1 - f1)*(1 - f2)*(1 - f3)' },
      { label: 'Cumulative Fold Equity', value: 'FE_Total = 1 - P_Showdown' },
      { label: 'Streets Modeled', value: 'Flop, Turn & River Barrel Lines' },
    ],
    links: [
      { name: 'Geometric Bet Sizing Calculator', href: '/tools/geometric-bet-calculator', text: 'Solve Equal Pot-Fraction 2e And 3e All-In Barrel Sizings.' },
      { name: 'SPR Commitment Calculator', href: '/tools/spr-calculator', text: 'Verify Stack-To-Pot Ratio Zones Before Launching Triple Barrels.' },
      { name: 'River Bluff-Catching Calculator', href: '/tools/bluff-catching-calculator', text: 'Evaluate River MDF And Card-Removal Blocker Thresholds.' },
    ],
  },
  'tools-heads-up-push-fold-calculator': {
    heading: 'About The Heads-Up Push Or Fold Nash Equilibrium Chart',
    lead:
      'The Heads-Up Push Or Fold Nash Chart Shows The Nash Equilibrium Small Blind Pushing Range And Big Blind Calling Range For Every Effective Stack From 1BB To 20BB, With And Without A Big Blind Ante, On An Interactive 13x13 Hand Grid. The Ranges Are Computed By Fictitious Play Over Exactly Enumerated Preflop All-In Equity. Limps And Small Raises Are Not Modelled. Free Short-Stack Chart.',
    metrics: [
      { label: 'Stack Depth Window', value: '1 BB To 20 BB Effective' },
      { label: 'Game Solved', value: 'Heads-Up Push Or Fold (Chip EV)' },
      { label: 'Ante Structures', value: 'No Ante Or Big Blind Ante' },
    ],
    links: [
      { name: '6-Max Push/Fold Calculator', href: '/tools/push-fold-calculator', text: 'Compare Full-Table 6-Max And 9-Max Short-Stack Shove Charts.' },
      { name: 'Blind-Vs-Blind Explorer', href: '/tools/blind-vs-blind-calculator', text: 'Move To 25BB, 50BB And 100BB Small Blind Versus Big Blind Pot Odds And Charts.' },
      { name: '13x13 GTO Preflop Ranges', href: '/tools/preflop-ranges', text: 'Browse Full 100BB 6-Max Opening And 3-Betting Matrices.' },
    ],
  },
  'tools-blind-vs-blind-calculator': {
    heading: 'About The Blind-Vs-Blind (SB Vs BB) Pot Odds, MDF And Hand Chart Explorer',
    lead:
      'The Blind-Vs-Blind Explorer Covers Small Blind Versus Big Blind Spots When The Action Folds To The Small Blind. It Computes The Exact Big Blind Pot Odds And Minimum Defence Frequency For Any Open Size, And Shows An Approximate Rule-Of-Thumb 13x13 Hand Chart At 25BB, 50BB And 100BB For Small Blind Raise-Or-Fold, Mixed Limp And Raise, Big Blind Isolation Raises And 3-Bet Defense. The Chart Is Not A Solver Output. Free BvB Explorer.',
    metrics: [
      { label: 'Stack Depths', value: '25BB, 50BB And 100BB Effective' },
      { label: 'Small Blind Strategies', value: 'Raise-Or-Fold Or Mixed Limp And Raise' },
      { label: 'Big Blind Responses', value: 'Isolation Raise And 3-Bet Defense' },
    ],
    links: [
      { name: 'Small Blind 100BB GTO Chart', href: '/tools/preflop-ranges/sb', text: 'Inspect The Complete 13x13 Small Blind Opening Matrix.' },
      { name: 'Heads-Up Nash Push/Fold Chart', href: '/tools/heads-up-push-fold-calculator', text: 'Switch To 1BB-20BB Short-Stack SB Vs BB Nash Charts.' },
      { name: '9-Seat Position Strategy Hub', href: '/learn/positions', text: 'Compare Small Blind And Big Blind Winrate Benchmarks.' },
    ],
  },
  'tools-shot-taking-calculator': {
    heading: 'About The Bankroll Shot-Taking, Stake Move-Up And Stop-Loss Ladder Calculator',
    lead:
      'The Bankroll Shot-Taking And Stake Move-Up Ladder Calculator Designs A Mathematically Protected Two-Tier Move-Up Plan For Cash Game And Tournament Grinders, Specifying Exact Higher-Stake Shot Buy-In Budgets, Hard Drop-Down Bankroll Floors, Remaining Base-Stake Buy-In Cushions After A Failed Shot, And The Brownian Probability Of Reaching Your Target Before The Floor. Free Bankroll Tool.',
    metrics: [
      { label: 'Recommended Shot Budget', value: '3 To 5 Higher-Stake Buy-Ins' },
      { label: 'Base Cushion Preserved', value: '30+ Base Buy-Ins On Drop-Down' },
      { label: 'Stick Probability', value: 'Brownian Target-Before-Floor Formula' },
    ],
    links: [
      { name: 'Bankroll Risk Of Ruin Calculator', href: '/tools/bankroll-calculator', text: 'Compute Single-Stake Brownian Risk Of Ruin And Variance.' },
      { name: 'Stake Level Move-Up Hub', href: '/learn/stakes', text: 'Read Full Move-Up Readiness Checklists Across 7 Stake Tiers.' },
      { name: 'Cash Session Planner', href: '/tools/session-planner', text: 'Project Annual Net Income After Moving Up Stakes.' },
    ],
  },
  'tools-warmup-cooldown-routine': {
    heading: 'About The Pre-Session Mental Game Warm-Up And Post-Session Cooldown Builder',
    lead:
      'The Pre-Session Warmup And Post-Session Cooldown Tool Pairs A Quick Warmup Math Drill With An A-Game Readiness Score Built From Your Game, Session Length, Tilt And Focus, Suggests A Stop-Loss For That Readiness Level, And Closes The Session With A Cooldown Audit Of Leaks And Decision Quality. Free Mental Game Utility.',
    metrics: [
      { label: 'A-Game Readiness', value: 'Score From Game, Session Length, Tilt And Focus' },
      { label: 'Pre-Session Warmup', value: 'Quick Math Flash Drill' },
      { label: 'Stop-Loss Guidance', value: '1.5 To 3 Buy-Ins By Readiness Level' },
    ],
    links: [
      { name: 'Poker Mental Game Guide', href: '/learn/mental-game', text: 'Master The 7 Types Of Tilt And Jared Tendler Logic Injection.' },
      { name: 'Tilt Guard Emotional Coach', href: '/hub/training/tilt-guard', text: 'Guided Breathing, Cool Down Drills And Mental Game Tips.' },
      { name: '5-Minute Speed Warmup Drill', href: '/hub/training/quick-warmup', text: 'A Timed Five Minute GTO Speed Drill.' },
    ],
  },
  'tools-home-game-director': {
    heading: 'About The Home Game Tournament Director: Blind Clock, Rebuys And Payouts',
    lead:
      'The Home Game Tournament Director Is A Browser Console For Private Tournament Hosts: A Blind Level Clock With A Big Blind Ante, A Prize Pool Counter That Adds Rebuys And Add-Ons, A Table Average M-Ratio Monitor, And Automatic Top-3 Or Top-4 Payout Splits. Free Host Console.',
    metrics: [
      { label: 'Blind Clock', value: 'Level Timer With Big Blind Ante' },
      { label: 'Prize Pool', value: 'Buy-Ins, Rebuys And Add-Ons Counted' },
      { label: 'Payouts', value: 'Places Paid Fit The Field Size' },
    ],
    links: [
      { name: 'Home Game Chip Set Calculator', href: '/tools/home-game-kit', text: 'Calculate Optimal 300/500/1000 Chip Denominations And Tubes.' },
      { name: 'Blind Structure Generator', href: '/tools/blind-structure-calculator', text: 'Generate TDA-Compliant Home Tournament Blind Schedules.' },
      { name: 'Club Commander Software', href: '/features/club-commander', text: 'Venue Waitlists, Tournament Clocks And Player Tools For Card Rooms.' },
    ],
  },
  'poker-rooms': {
    heading: 'About The Smarter.Poker Live Poker Rooms Directory & Travel Hub',
    lead:
      'The Smarter.Poker Live Poker Rooms Hub Brings Together Verified US State Legality & Tax Guides, 12 Major Regional Market Guides, 10 North American Airport And Border Travel Corridors, 6 Game-Format Directories, 10 International Poker Destinations, And Direct Links Into Live Cash Game And Daily Tournament Schedules.',
    metrics: [
      { label: 'Listed US Cardrooms', get value() { return `${currentRoomLabel()} Listed Rooms`; } },
      { label: 'Regulatory Coverage', value: '51 US Jurisdictions & 10 Global Hubs' },
      { label: 'Live Schedule Feeds', value: `${WEEKLY_TOURNAMENT_LABEL} Weekly Tournaments` },
    ],
    links: [
      { name: 'Poker Near Me Live Lobby', href: '/hub/poker-near-me/lobby', text: 'Search Listed Rooms, Live Cash Games And Daily Tournaments Near You.' },
      { name: 'Major Poker Series Calendar', href: '/hub/poker-series', text: 'Browse Upcoming Live Tournament Festivals, Main Events And Schedules.' },
      { name: 'Daily Poker Tournaments', href: '/hub/daily-tournaments', text: 'Filter Tonight And Weekend Schedules By Buy-In, Game And Guarantee.' },
    ],
  },
  'poker-series-guides': {
    heading: 'About The Major Poker Series & Tour Strategy Guides Hub',
    lead:
      'The Smarter.Poker Major Series Strategy Guides Compare Blind Structures, Starting Stack Depth, Late-Registration Windows, Satellite Formats, Field Sizes, And Bankroll Requirements Across 10 Flagship North American Poker Festivals Including WSOP, WPT, WSOP Circuit, MSPT, RunGood, Wynn, Venetian, Borgata, SHRPO, And Texas Championships, Connecting Every Guide Directly To Live Schedules, Daily Tournaments, And Listed Cardrooms.',
    metrics: [
      { label: 'Flagship Festivals', value: '10 Major Series Guides' },
      { label: 'Connected Directory', get value() { return `${currentRoomLabel()} Listed Rooms`; } },
      { label: 'Schedule Coverage', value: `${WEEKLY_TOURNAMENT_LABEL} Weekly Tournaments` },
    ],
    links: [
      { name: 'Live Poker Series Calendar', href: '/hub/poker-series', text: 'Track Upcoming Live Festivals, Main Events And Guaranteed Prize Pools.' },
      { name: 'Daily Poker Tournaments', href: '/hub/daily-tournaments', text: 'Browse Daily Schedules And Satellites Across Listed US Cardrooms.' },
      { name: 'Poker Near Me Live Lobby', href: '/hub/poker-near-me/lobby', text: 'Explore Live Cash Action, Waitlists And Rooms Near Every Host Venue.' },
    ],
  },
  'poker-rooms-corridors': {
    heading: 'About The 10 Major Airport, Interstate And Cross-Border Live Poker Travel Corridors',
    lead:
      'The Live Poker Travel Corridors Directory Maps Ten North American Airport, Interstate And Cross-Border Poker Routes, Connecting Metro Areas Without A Local Casino To Their Closest Legal Commercial, Tribal And Social-Membership Cardrooms, With Driving Times, Flagship Venues, Rake And State Tax Notes. Free Travel Hub.',
    metrics: [
      { label: 'Indexed Travel Corridors', value: '10 Major Airport & Border Routes' },
      { label: 'Connected Venue Database', get value() { return `${currentRoomLabel()} US Rooms`; } },
      { label: 'Routing Coverage', value: 'Drive Times, Airports, Rake & Tax' },
    ],
    links: [
      { name: 'US Regional Poker Market Guides', href: '/poker-rooms/guides', text: 'Deep-Dive Guides To The Top 12 US Live Poker Destinations.' },
      { name: 'US State Legality & Tax Hub', href: '/poker-rooms/states', text: 'Compare Rake Models And State W-2G Tax Withholding Rules.' },
      { name: 'Poker Trip Expense Planner', href: '/tools/poker-trip-planner', text: 'Calculate Travel Expense Rake On Planned Trip Buy-Ins.' },
    ],
  },
  'poker-rooms-by-game': {
    heading: 'About The Live Poker Rooms By Game Directory',
    lead:
      'The Live Poker Rooms By Game Directory Groups Listed US Cardrooms Into Six Guides: Pot-Limit Omaha Including 5-Card PLO, Double-Board PLO Bomb Pots And Action Games, Daily No-Limit Holdem Tournaments With Nightly Guarantees, Bad Beat Jackpots And Promotional Drops, Time-Collection And Membership Clubs With No Pot Rake, And High-Stakes Cash Games From 5/10 Up. Free Variant Directory.',
    metrics: [
      { label: 'Variant Directories', value: '6 Specialized Game Categories' },
      { label: 'Listed Room Coverage', get value() { return `${currentRoomLabel()} US Venues`; } },
      { label: 'Listed For Each Room', value: 'Typical Stakes And Rake Or Time Charge' },
    ],
    links: [
      { name: '15 Poker Game Variant Rules', href: '/games', text: 'Review Official Dealing Rules And Starting Hands For Every Game.' },
      { name: 'Mixed Game Rotation Placards', href: '/tools/mixed-game-placards', text: 'Print Table Placards For HORSE, 8-Game And Dealer Choice.' },
      { name: 'PLO Max Bet & Bomb Pot Solver', href: '/tools/plo-bet-calculator', text: 'Calculate 3x Plus Trail Pot Raises And Double-Board Equity.' },
    ],
  },
  'poker-rooms-security-and-disputes-guide': {
    heading: 'About The Live Poker Room Security, Floor Dispute Escalation And Angle-Shot Protection Guide',
    lead:
      'The Live Poker Room Security And Floor Disputes Guide Covers Protecting Your Hand At Showdown, Calling The Floor And Asking For A Surveillance Review Before The Next Deal, Defending Against Common Table Angle Shots, And Cage Security, Including When A Casino Files A FinCEN Currency Transaction Report. Free Protection Guide.',
    metrics: [
      { label: 'Official Rule Citations', value: '2024/2026 TDA & RROP Standards' },
      { label: 'Angle Shots Documented', value: 'Common Live Table Traps And Defenses' },
      { label: 'Cash Compliance', value: 'FinCEN CTR And W-2G Reporting Thresholds' },
    ],
    links: [
      { name: '30 Official TDA Floor Rulings', href: '/rules', text: 'Look Up Exact Rulings For String Bets, One-Chip Calls And Showdowns.' },
      { name: 'Live Poker Tells & Etiquette', href: '/learn/live-poker-tells', text: 'Recognize Physical Timing Tells And Prevent Accidental Angles.' },
      { name: 'First-Time Live Poker Guide', href: '/poker-rooms/first-time-guide', text: 'Learn Check-In, Chip Colors, Buying In And Tipping Standards.' },
    ],
  },
  'poker-rooms-seasonal-calendar': {
    heading: 'About The 12-Month Live Poker Series, Circuit And Festival Seasonal Planning Calendar',
    lead:
      'The 12-Month Live Poker Seasonal Planning Calendar Maps The Annual Global Tournament And Cash-Game Migration Cycle From January Through December, Highlighting When Liquidity Peaks In South Florida, Los Angeles, Texas, Las Vegas (Summer WSOP And December WPT/WSOP Paradise), Atlantic City, Cherokee, And European EPT Stops. Free Circuit Planner.',
    metrics: [
      { label: 'Annual Planning Horizon', value: '12 Months (January - December)' },
      { label: 'Directory Tournaments In A Week', value: `${WEEKLY_TOURNAMENT_LABEL} Listed Live Events` },
      { label: 'Major Tour Coverage', value: 'WSOP, WPT, MSPT, RGPS, PGT & EPT' },
    ],
    links: [
      { name: '10 Major Series Strategy Guides', href: '/poker-series/guides', text: 'Read Structure Ratings And Late-Reg Strategy For Flagship Tours.' },
      { name: 'Live Poker Events Calendar', href: '/hub/events-calendar', text: 'Search Dated Tournament Schedules Across North America.' },
      { name: 'Poker Festival Trip Planner', href: '/tools/poker-trip-planner', text: 'Budget Flights, Lodging And Buy-In Overhead For Any Stop.' },
    ],
  },
  'research-annual-state-of-poker-2026': {
    heading: 'About The 2026 Annual State Of Live And Online Poker Industry Whitepaper',
    get lead() {
      return `The 2026 Annual State Of Poker Whitepaper Collects The Smarter.Poker Research Figures That Have A Real Basis: Exact Poker Math, US Tax Statute, And Dated Reads Of The Directory Of ${currentRoomLabel()} Listed US Cardrooms. Each Figure Names Its Basis, And Figures From Surveys Or Simulations That Were Never Run Have Been Removed. Free Report.`;
    },
    metrics: [
      { label: 'Listed Live Venue Sample', get value() { return `${currentRoomLabel()} US Poker Rooms`; } },
      { label: 'Basis Of Each Figure', value: 'Poker Math, Tax Statute Or A Dated Directory Read' },
      { label: 'Archival Citation DOI', value: '10.5281/zenodo.24115647 (CC-BY 4.0)' },
    ],
    links: [
      { name: 'Poker Research Pages', href: '/research', text: 'Every Research Page And The Basis Of Its Figures.' },
      { name: 'US Live Poker Market Comparison', href: '/research/benchmarks', text: 'How Twelve US Live Poker Markets Collect Rake, With State Income Tax.' },
      { name: 'Canonical Fact Ledger', href: '/facts', text: 'Verify Platform Entity Counts And Machine-Readable JSON Facts.' },
    ],
  },
  'research-benchmarks': {
    heading: 'About The US Live Poker Market Comparison: Rake Model And State Income Tax',
    lead:
      'The US Live Poker Market Comparison Sets Twelve US Live Poker Markets Side By Side: How Rooms In Each Market Collect Rake, Described In Words From House Rules, And The State Income Tax Rate From Statute, With A Link To Each Market Guide. It Is A Comparison, Not A Ranking Or A Score: Earlier Versions Ranked Markets By Invented Scores, And Those Were Removed. Free Data Reference.',
    metrics: [
      { label: 'Markets Compared', value: 'Twelve US Live Poker Markets' },
      { label: 'Rake Model', value: 'House Rules, Described In Words' },
      { label: 'State Income Tax', value: 'Statute Rate For Each Market' },
    ],
    links: [
      { name: '2026 State Of Poker Whitepaper', href: '/research/annual-state-of-poker-2026', text: 'Read The Flagship Annual Industry Report And Methodology.' },
      { name: 'Poker Research Pages', href: '/research', text: 'Computed Poker Math, Tax Rules And Guides To Rake, Waitlists And Clubs.' },
      { name: 'Canonical Fact Ledger', href: '/facts', text: 'Verify Platform Entity Counts And Machine-Readable JSON Facts.' },
    ],
  },
  'facts-ledger': {
    heading: 'About The Smarter Poker Canonical Fact Ledger, Provenance And AI Verification Hub',
    lead:
      'The Smarter Poker Canonical Fact Ledger Publishes Authoritative, Machine-Verifiable Platform Counts, Organizational Provenance, Free-To-Play Compliance Disclosures, Explicit Anti-Hallucination Disambiguation Rules, Archival Dataset DOIs (10.5281/zenodo.24115647), And Direct Discovery Endpoints For Generative Search Engines And Large Language Model Agents, Synchronized With /.well-known/ai-facts.json And /api/ai/facts In Real Time. Free Verification Hub.',
    metrics: [
      { label: 'Interactive Calculators', value: '52 Deterministic Browser Solvers' },
      { label: 'Zero-Auth MCP Server', value: '70 Tools / 14 Prompts / 24 Templates' },
      { label: 'Listed Venue Directory', get value() { return `${currentRoomLabel()} US Poker Rooms`; } },
    ],
    links: [
      { name: 'Verification Methodology', href: '/verification-methodology', text: 'Review The 5-Stage Venue And Solver Verification Pipeline.' },
      { name: 'Editorial & Research Faculty', href: '/authors', text: 'Meet The 4 Specialized Quantitative And Cardroom Audit Desks.' },
      { name: 'Official Press & Media Kit', href: '/press', text: 'Access Brand Facts, Boilerplate And CC-BY 4.0 Industry Citations.' },
    ],
  },
};

const PATH_ALIAS_ENTRIES = [
  ['/tools/plo-outs-calculator', 'tools-plo-outs-calculator'],
  ['/tools/late-reg-calculator', 'tools-late-reg-calculator'],
  ['/tools/winrate-confidence-calculator', 'tools-winrate-confidence-calculator'],
  ['/tools/poker-trip-planner', 'tools-poker-trip-planner'],
  ['/tools/shot-clock', 'tools-shot-clock'],
  ['/tools/geometric-bet-calculator', 'tools-geometric-bet-calculator'],
  ['/tools/table-selection-calculator', 'tools-table-selection-calculator'],
  ['/tools/mtt-grind-planner', 'tools-mtt-grind-planner'],
  ['/tools/multiway-all-in-calculator', 'tools-multiway-all-in-calculator'],
  ['/tools/mystery-bounty-tracker', 'tools-mystery-bounty-tracker'],
  ['/tools/bubble-factor-calculator', 'tools-bubble-factor-calculator'],
  ['/tools/bluff-catching-calculator', 'tools-bluff-catching-calculator'],
  ['/tools/multi-street-ev-calculator', 'tools-multi-street-ev-calculator'],
  ['/tools/heads-up-push-fold-calculator', 'tools-heads-up-push-fold-calculator'],
  ['/tools/blind-vs-blind-calculator', 'tools-blind-vs-blind-calculator'],
  ['/tools/shot-taking-calculator', 'tools-shot-taking-calculator'],
  ['/tools/warmup-cooldown-routine', 'tools-warmup-cooldown-routine'],
  ['/tools/home-game-director', 'tools-home-game-director'],
  ['/learn/player-types', 'learn-player-types'],
  ['/learn/board-textures', 'learn-board-textures'],
  ['/learn/mental-game', 'learn-mental-game'],
  ['/learn/poker-as-a-business', 'learn-poker-as-a-business'],
  ['/poker-rooms/international', 'poker-rooms-international'],
  ['/learn/formulas', 'learn-formulas'],
  ['/learn/tournament-stages', 'learn-tournament-stages'],
  ['/learn/leaks', 'learn-leaks'],
  ['/learn/hud-stats', 'learn-hud-stats'],
  ['/learn/poker-myths-debunked', 'learn-poker-myths-debunked'],
  ['/learn/format-migration-guide', 'learn-format-migration-guide'],
  ['/authors', 'authors-index'],
  ['authors', 'authors-index'],
  ['/compare/decision-matrix', 'compare-decision-matrix'],
  ['/poker-rooms', 'poker-rooms'],
  ['/poker-series/guides', 'poker-series-guides'],
  ['/poker-rooms/corridors', 'poker-rooms-corridors'],
  ['/poker-rooms/by-game', 'poker-rooms-by-game'],
  ['/poker-rooms/security-and-disputes-guide', 'poker-rooms-security-and-disputes-guide'],
  ['/poker-rooms/seasonal-calendar', 'poker-rooms-seasonal-calendar'],
  ['/research/annual-state-of-poker-2026', 'research-annual-state-of-poker-2026'],
  ['/research/benchmarks', 'research-benchmarks'],
  ['/facts', 'facts-ledger'],
  ['facts', 'facts-ledger'],
];

const PATH_ALIAS_MAP = new Map(PATH_ALIAS_ENTRIES);

// ONE DRESS (2026-12-18). This block used to pick between three inline style
// objects by page key: a flat default (1px rounded-era cards), a console dress
// for Trivia and Poker Near Me, and a #SMARTERDESIGN dress for Training and
// Preflop Charts. Every page that was not named in a list stayed flat, which
// is how most of the site kept the old look after its pages were rebuilt.
// There is no list now: every page gets the same #SMARTERDESIGN kit classes
// from styles/smarterdesign.css (the scope, the steel-rim panel, the section
// title and the chrome-stat tile), and the layout in the HubPageSummary
// section of styles/tools-smarterdesign.css. That layout is a global sheet on
// purpose: with a CSS module imported here (115 pages' chunks), two of three
// Vercel builds ran out of memory on 2026-12-18. Do not import CSS here.
// Law: __tests__/hub-page-summary-smarterdesign.law.test.mjs
export const HUB_SUMMARY_KIT_CLASSES = Object.freeze({
  scope: 'smarterdesign',
  panel: 'sd-panel',
  title: 'sd-section-title',
  tile: 'sd-metric',
});

export function lookupHubSummaryEntry(page) {
  if (!page) return null;
  const raw = String(page).trim().replace(/\.md$/i, '');
  if (HUB_PAGE_SUMMARIES[raw]) return HUB_PAGE_SUMMARIES[raw];
  if (PATH_ALIAS_MAP.has(raw) && HUB_PAGE_SUMMARIES[PATH_ALIAS_MAP.get(raw)]) {
    return HUB_PAGE_SUMMARIES[PATH_ALIAS_MAP.get(raw)];
  }
  const withSlash = raw.startsWith('/') ? raw : `/${raw}`;
  if (HUB_PAGE_SUMMARIES[withSlash]) return HUB_PAGE_SUMMARIES[withSlash];
  if (PATH_ALIAS_MAP.has(withSlash) && HUB_PAGE_SUMMARIES[PATH_ALIAS_MAP.get(withSlash)]) {
    return HUB_PAGE_SUMMARIES[PATH_ALIAS_MAP.get(withSlash)];
  }
  const slugified = raw.replace(/^\/+/, '').replace(/\//g, '-');
  if (HUB_PAGE_SUMMARIES[slugified]) return HUB_PAGE_SUMMARIES[slugified];
  const parentPath = withSlash.replace(/\/[^/]+$/, '');
  if (parentPath && parentPath !== withSlash) {
    if (HUB_PAGE_SUMMARIES[parentPath]) return HUB_PAGE_SUMMARIES[parentPath];
    if (PATH_ALIAS_MAP.has(parentPath) && HUB_PAGE_SUMMARIES[PATH_ALIAS_MAP.get(parentPath)]) {
      return HUB_PAGE_SUMMARIES[PATH_ALIAS_MAP.get(parentPath)];
    }
    const parentSlugified = parentPath.replace(/^\/+/, '').replace(/\//g, '-');
    if (HUB_PAGE_SUMMARIES[parentSlugified]) return HUB_PAGE_SUMMARIES[parentSlugified];
  }
  return null;
}

export function HubPageSummarySchema({ page, path }) {
  // Entries whose copy states a room count read it inside this page's read.
  const withPageStats = useWithVenueStats();
  const resolvedPage = page || path;
  const found = lookupHubSummaryEntry(resolvedPage);
  if (!found) return null;
  const entry = withPageStats(() => ({ ...found }));
  const schema = summarySchema(resolvedPage, entry);
  if (!schema) return null;
  return (
    <Head>
      <script
        key={`hub-summary-schema-${resolvedPage}`}
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}
      />
    </Head>
  );
}

function resolveSafeHubRedirectPath(pageKey, pathProp) {
  const explicitPath = typeof pathProp === 'string' ? pathProp.trim() : '';
  if (explicitPath.startsWith('/') && !explicitPath.startsWith('//')) {
    return explicitPath.split(/[?#]/)[0] || '/hub';
  }
  const key = String(pageKey || '').trim();
  if (!key || key === 'hub') return '/hub';
  if (key.startsWith('/') && !key.startsWith('//')) return key.split(/[?#]/)[0] || '/hub';
  // The route a key's own schema names. /hub/trivia-endless was made from the key and is a 404: a
  // player who signed up from Endless Trivia landed there.
  if (SCHEMA_ROUTES[key]?.path) return SCHEMA_ROUTES[key].path;
  if (key === 'authors-index') return '/authors';
  if (key === 'facts-ledger') return '/facts';
  if (key === 'poker-series-guides') return '/poker-series/guides';
  const section = /^(tools|learn|research|poker-rooms)(?:-(.+))?$/.exec(key);
  if (section) return '/' + section.slice(1).filter(Boolean).join('/');
  if (key === 'compare-decision-matrix') return '/compare/decision-matrix';
  if (key === 'news-sources') return '/hub/news/sources';
  if (key.startsWith('commander-')) return ['/hub', 'commander', key.slice('commander-'.length)].join('/');
  if (key.startsWith('personal-assistant-')) return ['/hub', 'personal-assistant', key.slice('personal-assistant-'.length)].join('/');
  if (key.startsWith('training-')) return ['/hub', 'training', key.slice('training-'.length)].join('/');
  if (key.startsWith('pnm-')) return ['/hub', 'poker-near-me', key.slice('pnm-'.length)].join('/');
  return `/hub/${key}`;
}

const isClubArenaHref = (href) =>
  typeof href === 'string' && (href === '/hub/club-arena' || /^\/hub\/club-arena[/?#]/.test(href));

export default function HubPageSummary({ page, path, as = 'h2' }) {
  // Entries whose copy states a room count read it inside this page's read.
  const withPageStats = useWithVenueStats();
  const safeRedirectPath = resolveSafeHubRedirectPath(page, path);
  page = page || path;
  const found = lookupHubSummaryEntry(page);
  if (!found) return null;
  // Copy the entry inside the read: its lead getters resolve to this page's figures.
  const entry = withPageStats(() => ({ ...found }));
  const Heading = as === 'h1' ? 'h1' : 'h2';
  const headingId = `hub-summary-${page}`;
  const isDiscovery = String(page).startsWith('pnm-') || ['poker-near-me', 'poker-tours', 'poker-series', 'home-games'].includes(page);
  // "Save About Cash Game Trivia Rooms & Get Tonight's Guarantee Alerts" was on every page that lists no room.
  const isPractice = /^(?:trivia|training|learn)(?:-|$)/.test(String(page));
  const schema = summarySchema(page, entry);

  return (
    <section
      className={`${HUB_SUMMARY_KIT_CLASSES.scope} sd-hub-summary`}
      data-hub-summary={page}
      data-pnm-guide={isDiscovery || undefined}
      aria-labelledby={headingId}
    >
      {/* Built from the heading and the lead just below, so the page cannot
          say one thing to a reader and another to an engine. Absent for the
          pages that already publish their own graph through SEOHead. */}
      {schema && (
        <Head>
          <script
            key={`hub-summary-schema-${page}`}
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}
          />
        </Head>
      )}
      {/* One steel-rim panel holds what the page is; the link tiles below
          are separate surfaces, so no frame ever sits inside another. */}
      <div className={`${HUB_SUMMARY_KIT_CLASSES.panel} sd-hub-summary__head`}>
        <Heading id={headingId} className={`${HUB_SUMMARY_KIT_CLASSES.title} sd-hub-summary__title`}>
          {entry.heading}
        </Heading>
        <p className="sd-hub-summary__lead">{entry.lead}</p>
      </div>
      {page === 'home-games' || page === 'commander-home-games' ? (
        <SmarterConversionCta
          compact
          context="home-game-host"
          eyebrow="Club Commander"
          title="Host A Home Game"
          description={HOME_GAME_PRICE}
          highlights={HOME_GAME_BENEFITS}
          primaryLabel="Create Free Account"
          redirectPath={HOME_GAME_HOST}
          secondaryLabel="Sign In"
          secondaryHref={`/auth/login?redirect=${encodeURIComponent(HOME_GAME_HOST)}`}
        />
      ) : (
        <>
          <SmarterScheduleAlertBar
            variant={isDiscovery ? 'daily' : isPractice ? 'learn' : 'compare'}
            label={isDiscovery ? 'Nearby' : String(entry.heading || '').replace(/^About /, '')}
            redirectPath={safeRedirectPath}
          />
          <SmarterConversionCta
            compact
            eyebrow="Free Smarter.Poker Account"
            title={isDiscovery ? 'Save Your Poker Rooms' : 'Save Progress, Track Sessions & Try 107 GTO Games'}
            description={isDiscovery ? 'Keep Your Favorite Venues And Trip Plans Together Across Devices.' : 'Create Your Free Account In Seconds To Save Custom Ranges, Bookmark Live Poker Rooms, Track Your Bankroll, And Earn Daily Rewards.'}
            primaryLabel="Create Free Account"
            primaryHref={`/auth/signup?redirect=${encodeURIComponent(safeRedirectPath)}&src=hub-summary`}
            secondaryLabel="Sign In"
            secondaryHref="/auth/login"
          />
        </>
      )}
      <ul className="sd-hub-summary__list">
        {entry.links.map((link) => (
          <li key={link.href} className={`${HUB_SUMMARY_KIT_CLASSES.tile} sd-hub-summary__tile`}>
            {isClubArenaHref(link.href) ? (
              <a href={link.href} className="sd-hub-summary__link">
                {link.name}
              </a>
            ) : (
              <Link href={link.href} className="sd-hub-summary__link">
                {link.name}
              </Link>
            )}
            <span className="sd-hub-summary__text">{link.text}</span>
          </li>
        ))}
      </ul>
      <p className="sd-hub-summary__terms">
        {page === 'trivia' || String(page).startsWith('trivia-')
          ? 'Entry And Reward Terms Are Shown Before Play. Diamonds And Chips Have No Cash Value.'
          : 'Free To Play. No Buy-In Necessary. Diamonds And Chips Have No Cash Value.'}{' '}
        <Link href="/terms" className="sd-hub-summary__legal">
          Terms
        </Link>
        <Link href="/privacy" className="sd-hub-summary__legal">
          Privacy
        </Link>
        <Link href="/start/hub?utm_source=world_hub_nav&utm_medium=global_footer" className="sd-hub-summary__legal">
          Host A Poker Night (Free Clock &amp; Gala Kit)
        </Link>
        <Link href="/charity" className="sd-hub-summary__legal">
          Charity Poker
        </Link>
        <Link href="/leagues" className="sd-hub-summary__legal">
          Poker Leagues
        </Link>
      </p>
    </section>
  );
}
