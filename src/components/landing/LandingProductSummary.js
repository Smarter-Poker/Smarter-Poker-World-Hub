/* ═══════════════════════════════════════════════════════════════════════════
   LANDING PRODUCT SUMMARY - the words under the hero image
   ═══════════════════════════════════════════════════════════════════════════

   AEO PHASE 1 (2026-09-17). The landing page was one image with click
   hotspots. Its server-rendered text was "SMARTER.POKER", "Sign Up",
   "Sign In" and a copyright line: no H1, no sentence that says what the
   product is. A crawler that does not run JavaScript (OAI-SearchBot,
   Claude-SearchBot, PerplexityBot, meta-webindexer all do not) had nothing
   to read, and a crawler that does run it read the same nothing.

   This section is real page content, rendered on the server by Next.js,
   visible to every visitor below the hero: one H1 that names the product,
   one paragraph that defines it, and one H2 per product surface with a
   link to it. It is not hidden text: hidden text is a spam signal and this
   copy is meant to be read. Copy follows the house rule: Title Case, no em
   dashes (scripts/ci/check-title-case.mjs, scripts/ci/check-ui-text.mjs).

   Keep the definitions in step with public/llms.txt and the store listing;
   an AI engine repeats the definition it sees most often.
   ═══════════════════════════════════════════════════════════════════════════ */

import Link from 'next/link';

export const LANDING_PRODUCTS = [
  {
    id: 'poker-academy',
    name: 'Zero-To-Hero Poker Academy',
    href: '/hub/poker-academy',
    summary:
      'Always-Free 5-Phase, 20-Course, 100-Lesson Interactive Texas Holdem Course With 10 Skill Labs, The Playable 6-Max Felt Lab, Bilingual Lingo Vault And Graduate Certificate.',
  },
  {
    id: 'freerolls',
    name: 'Daily Freerolls',
    href: '/freerolls',
    summary:
      'Five Free Daily Poker Tournaments With Zero Buy-In, Countdown Tickers And Calendar Reminders. Funded Diamond Games Are Not Open For Play Yet.',
  },
  {
    id: 'poker-tools',
    name: 'Poker Tools & Calculators',
    href: '/tools/poker-odds-calculator',
    summary:
      'Free Poker Odds Calculator, Tournament ICM Equity Calculator, And Interactive 13x13 GTO Preflop Range Matrices With Zero Ads Or Login.',
  },
  {
    id: 'poker-arena',
    name: 'Poker Arena',
    href: '/hub/club-arena',
    summary:
      'Private Online Poker Clubs With Chips, Tournaments, Hand Histories, Player Stats, Leaderboards And Club Management. The Club Arena App Runs On Web, iOS And Android.',
  },
  {
    id: 'club-commander',
    name: 'Club Commander',
    href: '/hub/commander',
    summary:
      'Poker Room Software For Live Venues, On A Paid Plan After A $1 First Month: Digital Waitlists, Table Tracking, Tournament Clocks, SMS And Push Seat Alerts, Promotions And Analytics.',
  },
  {
    id: 'training',
    name: 'GTO Training',
    href: '/hub/training',
    summary:
      'Over 100 Scenario Games Across Tournaments, Cash Games, Spins And SNGs, Mental Game And Advanced Theory, With Jarvis Solver-Grade Hand Analysis.',
  },
  {
    id: 'poker-near-me',
    name: 'Poker Near Me',
    href: '/hub/poker-near-me/lobby',
    summary:
      'A Directory Of Live Poker Rooms Across The United States, By State And City, With Tournament Schedules, Series And Tour Stops.',
  },
  {
    id: 'home-games',
    name: 'Home Games',
    href: '/hub/home-games',
    summary: 'Find And Host Home Poker Games Near You, With Public Game Pages By State And City.',
  },
  {
    id: 'bankroll-manager',
    name: 'Bankroll Manager',
    href: '/hub/bankroll-manager',
    summary: 'Track Sessions, Results And Bankroll Across Cash Games And Tournaments, With Exports.',
  },
];

/**
 * THE FREE GUIDES, ONE HOP FROM THE FRONT DOOR (AEO phase 3, 2026-09-22).
 *
 * /learn, /glossary and /compare shipped with 128 pages between them. Crawled
 * from / as a non-JavaScript crawler the day they went live, the glossary was
 * reachable through the training summaries, and the 41 lessons and 12
 * comparisons were reachable from nowhere: listed in the sitemap, linked by no
 * page. That is the defect this programme fixed for the tour and series
 * directories a week earlier, arriving again with the next thing built.
 *
 * Linking each index here puts it one hop from the front page and every page
 * under it two. __tests__/a-directory-lists-what-it-contains.law.test.mjs
 * holds this list to the content indexes the sitemap offers.
 */
export const LANDING_GUIDES = [
  {
    id: 'help',
    name: 'Help & Getting Started',
    href: '/hub/help',
    summary: 'Find The Right Poker Tool, Learn What Is Available And Reach Official Support In English Or Spanish.',
  },
  {
    id: 'learn',
    name: 'Poker Strategy Lessons',
    href: '/learn',
    summary: 'Forty Free Lessons On Ranges, Pot Odds, ICM, Bankrolls And Tilt, With The Charts Inline.',
  },
  {
    id: 'glossary',
    name: 'Poker Glossary',
    href: '/glossary',
    summary: 'Plain Definitions For Club, Live Room And GTO Terms, One Page Per Term.',
  },
  {
    id: 'compare',
    name: 'Poker App Comparisons',
    href: '/compare',
    summary: 'Club Apps, Room Software, GTO Trainers And Bankroll Trackers Compared, With Sources.',
  },
  {
    id: 'features',
    name: 'Platform Features Directory',
    href: '/features',
    summary: 'Every Smarter.Poker Product, With What Is Free: Bankroll Ledger, Dealer Toke Tracker, Jarvis AI Coach, Club Commander And Solvers.',
  },
  {
    id: 'hands',
    name: 'Starting Hand Encyclopedia',
    href: '/learn/hands',
    summary: 'Combinatorics, 100BB 6-Max GTO Opening Ranges, 3-Bet Frequencies And Equities For Canonical Texas Holdem Starting Hands.',
  },
  {
    id: 'research',
    name: 'Original Poker Research',
    href: '/research',
    summary: 'Exact Poker Math, US Poker Tax Rules, A Dated Tournament Buy-In Index, And Guides To Rake, Leaks And Club Economics.',
  },
  {
    id: 'tools-hub',
    name: '52 Free Poker Calculators & Solvers',
    href: '/tools',
    summary: 'Browser-Native ICM Deal Chop, Board Texture C-Bet, M-Ratio, Tax W-2G, PKO Bounty, Side Pot And Equity Calculators.',
  },
  {
    id: 'poker-series',
    name: 'Live Poker Tournament Series',
    href: '/hub/poker-series',
    summary: 'Complete Schedules, Buy-Ins, And Guarantees For WSOP, WPT, MSPT, RGPS, And Regional Casino Poker Series Across North America.',
  },
  {
    id: 'poker-tours',
    name: 'Traveling Poker Tours & Circuits',
    href: '/hub/poker-tours',
    summary: 'Track Every Major Traveling Poker Tour Stop, Circuit Schedule, And Championship Main Event Across US Card Rooms.',
  },
  {
    id: 'events-calendar',
    name: 'Live Poker Events Calendar',
    href: '/hub/events-calendar',
    summary: 'Daily And Monthly National Poker Tournament Calendar Featuring Upcoming Series Starts, Guarantees, And Host Venue Profiles.',
  },
  {
    id: 'home-games-near-me',
    name: 'Home Poker Games Near Me',
    href: '/hub/home-games/near-me',
    summary: 'Browse Public Home Poker Games By State And City With Host Reputation Badges, Blind Structures, And Free Seating Tools.',
  },
  {
    id: 'matchups',
    name: 'Preflop Hand Matchups',
    href: '/learn/matchups',
    summary: 'Exact Combinatoric Win, Tie And Runout Probabilities For 25 Canonical Texas Holdem All-In Confrontations.',
  },
  {
    id: 'positions',
    name: 'Poker Position Strategy Hub',
    href: '/learn/positions',
    summary: 'Seat-By-Seat GTO RFI Opening Frequencies, 3-Bet Defense And Expected BB/100 Winrates From UTG To The Button.',
  },
  {
    id: 'stakes',
    name: 'Poker Stake Level & Move-Up Guides',
    href: '/learn/stakes',
    summary: 'Bankroll Thresholds, Population Tendencies And Readiness Checklists From $1/$2 Live Cash To $5/$10 And Circuit MTTs.',
  },
  {
    id: 'famous-hands',
    name: 'Famous Poker Hands Solver Archive',
    href: '/learn/famous-hands',
    summary: 'Twelve Iconic Broadcast And Championship Poker Hands Deconstructed Street By Street Through A Modern GTO Solver Lens.',
  },
  {
    id: 'roadmaps',
    name: '90-Day Player Progression Roadmaps',
    href: '/learn/roadmaps',
    summary: 'Structured Step-By-Step Study Curriculums For Live Cash Grinders, Tournament Circuit Players, PLO Specialists And Club Hosts.',
  },
  {
    id: 'rules',
    name: 'Official TDA Poker Floor Rulings',
    href: '/rules',
    summary: 'Thirty Official Tournament Directors Association And Robert\'s Rules Of Poker Floor Rulings For Common Live Table Disputes.',
  },
  {
    id: 'games',
    name: 'Poker Game Variants Encyclopedia',
    href: '/games',
    summary: 'Complete Rules, Street Structures And Strategy For Fifteen Live And Mixed-Game Variants Including PLO, Short Deck And Badugi.',
  },
  {
    id: 'market-guides',
    name: 'US Regional Poker Destination Guides',
    href: '/poker-rooms/guides',
    summary: 'Rake Benchmarks, Room Counts And Local Regulations Across Twelve Major US Poker Destinations From Las Vegas To Texas.',
  },
  {
    id: 'state-guides',
    name: 'US State Poker Legality & Tax Directory',
    href: '/poker-rooms/states',
    summary: 'State-By-State Minimum Gambling Age, Live Cardroom Legal Status, Rake Models And Tax Withholding Across All 50 US States And DC.',
  },
  {
    id: 'series-guides',
    name: 'Major Tournament Series Strategy Guides',
    href: '/poker-series/guides',
    summary: 'Field Sizes, Rake Comparisons And Registration Logistics For WSOP, WPT, Wynn Millions, Borgata, MSPT And Seminole Hard Rock.',
  },
  {
    id: 'poker-math',
    name: 'Poker Math Formulas & Cheat Sheets',
    href: '/learn/poker-math',
    summary: 'Complete Equations Reference For Pot Odds, MDF, Geometric Sizing, SPR, ICM And Printable One-Page Table Cheat Sheets.',
  },
  {
    id: 'universal-search',
    name: 'Universal Poker Search Directory',
    href: '/search',
    summary: 'Instant Command Search Across Over 400 Calculators, Starting Hands, Matchups, Floor Rules, Game Variants And Lessons.',
  },
  {
    id: 'us-daily-tournaments-by-state',
    name: 'U.S. Daily & Nightly Poker Tournaments',
    href: '/daily-tournaments',
    summary: 'Live State-By-State Nightly Poker Tournament Schedules Across America With Buy-Ins, Start Times, Guarantees And Venue Links.',
  },
  {
    id: 'series-2027-schedules',
    name: '2027 Poker Tournament Series Schedules',
    href: '/poker-series/2027',
    summary: 'Complete 2027 Planning Hubs For WSOP, WPT, RunGood, MSPT, WSOP Circuit, Venetian, Wynn, Seminole Hard Rock, Borgata, Lodge, PGT And NAPT.',
  },
  {
    id: 'best-free-poker-courses',
    name: 'Best Free Poker Courses Online',
    href: '/compare/best-free-poker-courses',
    summary: 'Side-By-Side Comparison Of Free Interactive Poker Education Versus Paid Subscriptions Featuring Our 100-Lesson Poker Academy.',
  },
  {
    id: 'best-free-poker-odds-calculators',
    name: 'Best Free Poker Odds Calculators',
    href: '/compare/best-free-poker-odds-calculators',
    summary: 'Compare Zero-Paywall Browser Equity Calculators, 150 Preflop Hand Matchups And Instant Odds Tools Against Paid Desktop Apps.',
  },
  {
    id: 'best-live-poker-room-finders',
    name: 'Best Live Poker Room Finders',
    href: '/compare/best-live-poker-room-finders',
    summary: 'Compare Live U.S. Poker Room Directories, Nightly Schedules, Waitlists And Tournament Series Trackers Side By Side.',
  },
  {
    id: 'us-live-poker-index-2027',
    name: '2027 U.S. Live Poker Data Study',
    href: '/research/2027-us-live-poker-room-and-tournament-index',
    summary: 'Open Primary-Source Research Index Covering U.S. Poker Rooms, Nightly Schedules, Major Series And Buy-In Benchmarks.',
  },
];

const isClubArenaHref = (href) =>
  typeof href === 'string' && (href === '/hub/club-arena' || /^\/hub\/club-arena[/?#]/.test(href));

export default function LandingProductSummary() {
  return (
    <section style={styles.section} aria-labelledby="landing-summary-heading">
      <h2 id="landing-summary-heading" style={styles.h1}>
        Smarter Poker: The Free Online Poker Platform For Training, Private Clubs And Live Games
      </h2>
      <p style={styles.lead}>
        Smarter Poker Is A Free Online Poker Platform From Smarter Software Inc. That Combines GTO Training,
        Private Poker Clubs, A Live Poker Room Directory, Bankroll Tracking And Community Features In One
        World Hub. There Is No Real-Money Gambling: Club Chips Are Play Credits With No Cash Value, And
        Diamonds Are Play-Money Virtual Currency With No Cash Value.
      </p>
      <div style={styles.grid}>
        {LANDING_PRODUCTS.map((product) => (
          <article key={product.id} style={styles.card}>
            <h2 style={styles.h2}>
              {isClubArenaHref(product.href) ? (
                <a href={product.href} style={styles.cardLink}>
                  {product.name}
                </a>
              ) : (
                <Link href={product.href} style={styles.cardLink}>
                  {product.name}
                </Link>
              )}
            </h2>
            <p style={styles.summary}>{product.summary}</p>
          </article>
        ))}
      </div>
      <h2 style={styles.guidesHeading}>Free Poker Guides</h2>
      <div style={styles.grid}>
        {LANDING_GUIDES.map((guide) => (
          <article key={guide.id} style={styles.card}>
            <h3 style={styles.h2}>
              <Link href={guide.href} style={styles.cardLink}>
                {guide.name}
              </Link>
            </h3>
            <p style={styles.summary}>{guide.summary}</p>
          </article>
        ))}
      </div>
      <p style={styles.compliance}>
        Free To Play. 18+. Diamonds And Chips Have No Cash Value.{' '}
        <Link href="/about" style={styles.inlineLink}>
          About
        </Link>
        {' '}
        <Link href="/legal/official-rules" style={styles.inlineLink}>
          Official Rules
        </Link>
        {' '}
        <Link href="/terms" style={styles.inlineLink}>
          Terms
        </Link>
        {' '}
        <Link href="/privacy" style={styles.inlineLink}>
          Privacy
        </Link>
        {' '}
        <Link href="/press" style={styles.inlineLink}>
          Press Kit
        </Link>
        {' '}
        <Link href="/learn/cheat-sheets" style={styles.inlineLink}>
          Cheat Sheets
        </Link>
        {' '}
        <Link href="/learn/online-vs-live-poker" style={styles.inlineLink}>
          Online Vs Live Guide
        </Link>
        {' '}
        <Link href="/learn/live-poker-tells" style={styles.inlineLink}>
          Live Poker Tells
        </Link>
        {' '}
        <Link href="/poker-rooms/first-time-guide" style={styles.inlineLink}>
          First-Time Casino Guide
        </Link>
        {' '}
        <Link href="/learn/best-poker-players-of-all-time" style={styles.inlineLink}>
          Best Poker Players Of All Time
        </Link>
        {' '}
        <Link href="/compare/best-free-poker-icm-calculators" style={styles.inlineLink}>
          Best Free ICM Calculators
        </Link>
        {' '}
        <Link href="/es/poker-academy" style={styles.inlineLink}>
          Academia De Poker Gratis (ES)
        </Link>
        {' '}
        <Link href="/pt/poker-academy" style={styles.inlineLink}>
          Academia De Poker Gratis (PT)
        </Link>
        {' '}
        <Link href="/sitemap" style={styles.inlineLink}>
          HTML Sitemap
        </Link>
        {' '}
        <Link href="/poker-rooms/comps-and-tipping-guide" style={styles.inlineLink}>
          Casino Comps &amp; Tipping
        </Link>
        {' '}
        <Link href="/start/hub?utm_source=world_hub_nav&utm_medium=global_footer" style={styles.inlineLink}>
          Host A Poker Night (Free Clock &amp; Gala Kit)
        </Link>
        {' '}
        <Link href="/charity" style={styles.inlineLink}>
          Charity Poker
        </Link>
        {' '}
        <Link href="/leagues" style={styles.inlineLink}>
          Poker Leagues
        </Link>
      </p>
    </section>
  );
}

const styles = {
  section: {
    maxWidth: 1100,
    margin: '0 auto',
    padding: '48px 20px 32px',
    color: '#e6ecf5',
    fontFamily: "var(--font-inter), -apple-system, BlinkMacSystemFont, sans-serif",
  },
  h1: {
    fontFamily: "var(--font-orbitron), sans-serif",
    fontSize: 'clamp(20px, 3vw, 30px)',
    fontWeight: 700,
    lineHeight: 1.25,
    color: '#ffffff',
    margin: '0 0 16px',
    letterSpacing: '0.5px',
  },
  lead: {
    fontSize: 16,
    lineHeight: 1.6,
    color: '#b8c4d6',
    margin: '0 0 32px',
    maxWidth: 860,
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))',
    gap: 16,
  },
  card: {
    background: '#0d1f33',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '18px 18px 16px',
  },
  h2: {
    fontFamily: "var(--font-orbitron), sans-serif",
    fontSize: 16,
    fontWeight: 600,
    margin: '0 0 8px',
    letterSpacing: '0.5px',
  },
  cardLink: {
    color: '#00c6ff',
    textDecoration: 'none',
  },
  summary: {
    fontSize: 14,
    lineHeight: 1.55,
    color: '#b8c4d6',
    margin: 0,
  },
  guidesHeading: {
    fontFamily: "var(--font-orbitron), sans-serif",
    fontSize: 18,
    fontWeight: 700,
    color: '#ffffff',
    margin: '36px 0 14px',
    letterSpacing: '0.5px',
  },
  compliance: {
    fontSize: 12,
    lineHeight: 1.6,
    color: '#7f8ca3',
    margin: '28px 0 0',
  },
  inlineLink: {
    color: '#9fd8ff',
    textDecoration: 'underline',
    marginRight: 10,
  },
};
