import React from 'react';
import Link from 'next/link';
import SEOHead, { schemas } from '../../src/components/seo/SEOHead';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import SmarterSeoMasthead from '../../src/components/seo/SmarterSeoMasthead';
import { DAY_PASS_DIAMONDS, PASS_HOURS, TRAINING_FREE_LEVELS, allAccessSentence } from '../../src/content/product/passes.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { useRoomLabel, useWithVenueStats, withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';
import { currentRoomLabel } from '../../src/lib/venueClaims.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';

const FEATURES_FAQS = [
  {
    question: 'Are Smarter.Poker Calculators And Training Tools Free To Use?',
    answer:
      `The 52 Calculators, Preflop Opening Charts, Session Logging And Room Directory Are Free, And So Are Levels 1 To ${TRAINING_FREE_LEVELS} Of Every Training Game. Higher Training Levels And Bankroll Pro Tools Need VIP Or A ${PASS_HOURS}-Hour Pass For ${DAY_PASS_DIAMONDS.bankroll_pro} Diamonds. ${allAccessSentence()}.`,
  },
  {
    question: 'How Does Smarter.Poker Replace Paid Poker Apps?',
    answer:
      'One Account Opens Session Tracking, A Dealer Toke Tracker, Hand Review, Training Games, Private Clubs And The Room Directory. Each Guide On This Page Says What Is Free And What Is Not.',
  },
  {
    question: 'Can Poker Room Managers And Home Game Hosts Use Smarter.Poker?',
    answer:
      'Yes. Club Commander Is A Paid Monthly Plan With Waitlists, Clocks, Text Alerts And TV Displays For Card Rooms. A Home Game Plan Is $1 A Month For 3 Months, Then $29 A Month And Includes A Tournament Clock.',
  },
];

export const ALL_FEATURES = [
  {
    slug: 'poker-academy',
    title: 'Zero-To-Hero Poker Academy & Playable Felt Lab',
    badge: '100% Free 100-Lesson Course',
    description: 'One-Of-A-Kind 30-Day Interactive Poker Academy Featuring 5 Phases, 20 Courses, 100 Micro-Lessons, 10 Skill Labs, The Felt Lab Playable 6-Max Coaching Table, 120+ Bilingual English/Spanish Terms, And A Verifiable Diploma.',
    href: '/hub/poker-academy',
    appHref: '/hub/poker-academy',
    mdHref: '/hub/poker-academy.md',
    competitors: 'Only Always-Free Interactive Poker Course With A Playable 6-Max Coaching Table Online',
  },
  {
    slug: 'bankroll-tax-tracker',
    title: 'Poker Bankroll & Form W-2G Tax Ledger',
    badge: 'Free Session Ledger',
    description: 'Session Logging, Results And A Profit Graph, Plus Receipt Scanning, A W-2G Vault, Tax Reports And CSV, JSON Or PDF Exports With Bankroll Pro. Free Logging; Pro Tools With VIP Or 25 Diamonds Per 24 Hours.',
    href: '/features/bankroll-tax-tracker',
    appHref: '/hub/bankroll-manager',
    mdHref: '/features/bankroll-tax-tracker.md',
    competitors: 'Alternative To Pokerbase, Poker Analytics 6 & Poker Bankroll Tracker',
  },
  {
    slug: 'poker-dealer-toke-tracker',
    title: 'Poker Dealer Toke Tracker & Shift Scheduling',
    badge: 'Casino Dealer Suite',
    description: 'Log Downs And Tokes, See Your Average Per Down And Per Hour, Keep A Shift Calendar, And Print An Annual Summary. Free With Diamonds Or VIP. Every Player Gets 500+ Free Diamonds When They Sign Up; Document Scanning With VIP Or 25 Diamonds Per 24 Hours.',
    href: '/features/poker-dealer-toke-tracker',
    appHref: '/hub/toke-tracker',
    mdHref: '/features/poker-dealer-toke-tracker.md',
    competitors: 'Alternative To DownCount & Poker Dealer Toolkit',
  },
  {
    slug: 'poker-ai-coach',
    title: 'Jarvis AI Poker Coach And Leak Finder',
    badge: 'Review And Drill',
    description: 'Review Finished Hands Street By Street, Find Repeated Mistakes, And Drill Them. Free To Open; Leak Audits Need VIP Or A Day Pass.',
    href: '/features/poker-ai-coach',
    appHref: '/hub/personal-assistant',
    mdHref: '/features/poker-ai-coach.md',
    competitors: 'Alternative To PokerInk, Sharp Poker & DTO',
  },
  {
    slug: 'virtual-poker-sandbox',
    title: 'Virtual Poker Study Lab, Leak Finder & Odds Calculator',
    badge: 'Free Sandbox',
    description: 'Set Up Seats, Stacks, Boards And Opponent Ranges And Read The Equity, Replay Finished Hands, And Use The Free Odds Calculator. Sandbox, Hand Replay And Odds Free; Leak Audits With VIP Or 100 Diamonds Per 24 Hours.',
    href: '/features/virtual-poker-sandbox',
    appHref: '/tools/poker-odds-calculator',
    mdHref: '/features/virtual-poker-sandbox.md',
    competitors: 'Alternative To PioSolver, Equilab & GTO Wizard Sandbox',
  },
  {
    slug: 'club-commander',
    title: 'Club Commander Live Poker Room Management',
    badge: 'First Month $1',
    description: 'Waitlists, Tournament Clocks, TV Displays, Text Alerts And Dealer Rotation For Poker Rooms, In A Browser. Players Use It Free. Home Game $29, Charity $199, Club $299 A Month; First Month $1 (Home Game $1 A Month For 3 Months).',
    href: '/features/club-commander',
    appHref: '/hub/commander',
    mdHref: '/features/club-commander.md',
    competitors: 'Alternative To Bravo Poker Live, TableCaptain & PokerAtlas',
  },
  {
    slug: 'poker-messenger-video-calls',
    title: 'Live Poker Messenger & Video Calls',
    badge: 'One-On-One Video Calls',
    description: 'Direct And Group Messages Plus One-On-One Voice And Video Calls In A Browser, Free With An Account.',
    href: '/features/poker-messenger-video-calls',
    appHref: '/hub/messenger',
    mdHref: '/features/poker-messenger-video-calls.md',
    competitors: 'Free Alternative To Pokerface, PokerUp & Poker Now',
  },
  {
    slug: 'poker-trivia',
    title: 'Multiplayer Poker Trivia & Brain Training',
    badge: '10,000+ Question Bank',
    description: '10,000+ Questions On Math, Strategy, History And Rules, With Survival, 30-Second Time Attack, Endless And 1v1 Games. Daily, History, Rules And Pro Rooms Free; Other Rooms 10 Diamonds An Entry Or Free With VIP.',
    href: '/features/poker-trivia',
    appHref: '/hub/trivia',
    mdHref: '/features/poker-trivia.md',
    competitors: 'Alternative To Poker Trainer & Generic Mobile Quizzes',
  },
  {
    slug: 'poker-training-games',
    title: 'GTO Poker Training Games & Decision Drills',
    badge: '107 Training Games',
    description: '107 Training Games Across Cash, Tournaments, Spins, Mental Game And Advanced Spots, Graded On The Server. Levels 1 To 3 Free; Higher Levels With VIP Or 25 Diamonds Per 24 Hours.',
    href: '/features/poker-training-games',
    appHref: '/hub/training',
    mdHref: '/features/poker-training-games.md',
    competitors: 'Alternative To DTO Poker & Fearless River (Formerly LearnWPT)',
  },
  {
    slug: 'home-poker-games',
    title: 'Home Poker Game Directory & Host Tools',
    badge: 'Free To Join',
    description: 'Find Home Games By City And State, Ask For A Seat, And Host Your Own With A Waitlist And A Tournament Clock. Free For Players; Hosts Pay $1 A Month For 3 Months, Then $29 A Month.',
    href: '/features/home-poker-games',
    appHref: '/hub/home-games',
    mdHref: '/features/home-poker-games.md',
    competitors: 'Free Alternative To Meetup & Unverified Social Groups',
  },
  {
    slug: 'interactive-video-coaching',
    title: 'Poker Video Library & Pause Quizzes',
    badge: 'Free To Watch',
    description: 'Strategy Videos And Tournament Coverage Gathered From Poker Channels, With Pause Points Where You Choose Your Own Play. Free To Watch.',
    href: '/features/interactive-video-coaching',
    appHref: '/hub/video-library',
    mdHref: '/features/interactive-video-coaching.md',
    competitors: 'Free Alternative To PokerCoaching.com & Pokercode',
  },
  {
    slug: 'poker-near-me',
    title: 'Live Poker Near Me & Cardroom Directory',
    // Read at render time: the page renders ALL_FEATURES inside its room-count read.
    get badge() { return `${currentRoomLabel()} Poker Rooms`; },
    get description() { return `Explore ${currentRoomLabel()} Live Poker Rooms, 800+ Weekly Tournaments, WSOP/WPT Series Schedules, Cash Game Listings, And Waitlists With Instant GPS Directions.`; },
    href: '/features/poker-near-me',
    appHref: '/hub/poker-near-me/lobby',
    mdHref: '/features/poker-near-me.md',
    competitors: 'Free Alternative To PokerAtlas & Bravo Poker Live',
  },
  {
    slug: 'private-poker-clubs',
    title: 'Private Poker Clubs & Union Hosting Arena',
    badge: 'Clubs And Unions',
    description: 'Private Clubs And Unions With Cash Games, Tournaments, Agents, Rakeback Records And Table Voice Chat, In A Browser. Chips Are Play Credits With No Cash Value. Free To Create And Join; Free To Run For 30 Days, Then Paid In Diamonds.',
    href: '/features/private-poker-clubs',
    appHref: '/hub/club-arena',
    mdHref: '/features/private-poker-clubs.md',
    competitors: 'Modern Alternative To PokerBros, PPPoker & ClubGG',
  },
  {
    slug: 'poker-reels-social-feed',
    title: 'Poker Reels & Social Video Feed',
    badge: 'Free To Watch',
    description: 'Short Poker Clips Plus Casino And Sports Clips From Approved Sources, With A Social Feed For Hands And Results. Free To Watch And Post.',
    href: '/features/poker-reels-social-feed',
    appHref: '/hub/reels',
    mdHref: '/features/poker-reels-social-feed.md',
    competitors: 'Free Alternative To Instagram Reels & TikTok For Poker',
  },
  {
    slug: 'preflop-charts-matrix',
    title: 'Preflop Charts & Range Matrix',
    badge: '169-Hand Grids',
    description: '6-Max Opening Ranges At 100 Big Blinds For All 169 Starting Hands, Push Or Fold Charts For Short Stacks, And Range Drills. Opening Charts Free; Vs 3-Bet And Big Blind Defense With VIP Or 25 Diamonds Per 24 Hours.',
    href: '/features/preflop-charts-matrix',
    appHref: '/hub/preflop-charts',
    mdHref: '/features/preflop-charts-matrix.md',
    competitors: 'Alternative To Upswing Poker & Jonathan Little PokerCoaching',
  },
  {
    slug: 'poker-equity-calculators',
    title: 'Poker Equity & Tournament ICM Calculator Suite',
    badge: 'Six-Game Odds Engine',
    description: 'One Of The Only PLO5 And PLO6 Calculators On The Planet. Six Games (Holdem, PLO4/5/6, Stud, Razz) Plus Malmuth-Harville ICM Payouts.',
    href: '/features/poker-equity-calculators',
    appHref: '/tools/poker-odds-calculator',
    mdHref: '/features/poker-equity-calculators.md',
    competitors: 'Free Alternative To Equilab, PokerStove & ICMIZER 3',
  },
];

export const WORLD_HUB_TOOLS_DIRECTORY = [
  { name: 'Jarvis Personal Poker Assistant', href: '/hub/personal-assistant', category: 'AI Coaching & Leak Audits' },
  { name: 'Leak Finder Post-Session Audit', href: '/hub/personal-assistant/leaks', category: 'AI Coaching & Leak Audits' },
  { name: 'Virtual Poker Sandbox', href: '/hub/personal-assistant/sandbox', category: 'AI Coaching & Leak Audits' },
  { name: 'Jarvis Training Insights', href: '/hub/training/jarvis', category: 'AI Coaching & Leak Audits' },
  { name: 'Hand History Upload & Solver Grader', href: '/hub/training/hand-history-upload', category: 'AI Coaching & Leak Audits' },
  { name: 'Weakness Scanner By Position & Street', href: '/hub/training/weakness-scanner', category: 'AI Coaching & Leak Audits' },
  { name: 'Weak Spot Autopilot Trainer', href: '/hub/training/autopilot', category: 'GTO Drills & Practice' },
  { name: 'Guided GTO Coach Mode Lessons', href: '/hub/training/coach-mode', category: 'GTO Drills & Practice' },
  { name: 'Answer-Revealed Solver Spot Study', href: '/hub/training/spot-trainer', category: 'GTO Drills & Practice' },
  { name: 'Audited Solver Solutions Library', href: '/hub/training/solutions', category: 'GTO Drills & Practice' },
  { name: 'Custom GTO Spot & Preflop Query', href: '/hub/training/custom-solve', category: 'GTO Drills & Practice' },
  { name: 'Custom Poker Drill Builder', href: '/hub/training/drill-builder', category: 'GTO Drills & Practice' },
  { name: 'Custom GTO Poker Quiz Builder', href: '/hub/training/quiz-builder', category: 'GTO Drills & Practice' },
  { name: 'Spaced-Repetition GTO Flashcards', href: '/hub/training/flashcards', category: 'GTO Drills & Practice' },
  { name: 'Multi-Table GTO Practice Simulator', href: '/hub/training/multi-table', category: 'GTO Drills & Practice' },
  { name: 'Short Deck 6+ Holdem Equity Trainer', href: '/hub/training/short-deck-trainer', category: 'GTO Drills & Practice' },
  { name: 'Interactive GTO Strategy Tutorial', href: '/hub/training/scenario-demo', category: 'GTO Drills & Practice' },
  { name: 'Interactive Poker Skill Tree Map', href: '/hub/training/skill-tree', category: 'GTO Drills & Practice' },
  { name: 'Poker Position Mastery Heatmap', href: '/hub/training/position-mastery', category: 'GTO Drills & Practice' },
  { name: '6-Max 100BB Preflop Range Browser', href: '/hub/training/preflop-charts', category: 'Preflop & Postflop Labs' },
  { name: 'Multiway 3+ Player Preflop Ranges', href: '/hub/training/multiway-preflop', category: 'Preflop & Postflop Labs' },
  { name: 'Interactive 13x13 Range Builder', href: '/hub/training/range-builder', category: 'Preflop & Postflop Labs' },
  { name: 'Poker Hand Lab & Board Analyzer', href: '/hub/training/hand-lab', category: 'Preflop & Postflop Labs' },
  { name: 'A/B Poker Hand Equity Comparison', href: '/hub/training/hand-comparison', category: 'Preflop & Postflop Labs' },
  { name: 'Starting Hands Strategy Encyclopedia', href: '/learn/hands', category: 'Preflop & Postflop Labs' },
  { name: 'Tournament ICM Equity Simulator', href: '/hub/training/icm-simulator', category: 'Tournaments, ICM & Math' },
  { name: 'Final Table ICM & Deal Simulator', href: '/hub/training/final-table-sim', category: 'Tournaments, ICM & Math' },
  { name: 'Famous Finals Training Archive', href: '/hub/training/famous-finals', category: 'Tournaments, ICM & Math' },
  { name: 'Tournament Structure & M-Ratio Planner', href: '/hub/training/tournament-prep', category: 'Tournaments, ICM & Math' },
  { name: 'Poker Rake Cost Estimator Calculator', href: '/hub/training/custom-rake', category: 'Tournaments, ICM & Math' },
  { name: 'Poker Rake Sensitivity Explorer', href: '/hub/training/rake-solutions', category: 'Tournaments, ICM & Math' },
  { name: 'Poker Risk Of Ruin & Variance Tool', href: '/hub/training/risk-analyzer', category: 'Tournaments, ICM & Math' },
  { name: 'Quantal Response Equilibrium Explorer', href: '/hub/training/qre-explorer', category: 'Tournaments, ICM & Math' },
  { name: 'Original Poker Research & Benchmarks', href: '/research', category: 'Tournaments, ICM & Math' },
  { name: '5-Minute Pre-Session Poker Warmup', href: '/hub/training/quick-warmup', category: 'Mental Game & Community' },
  { name: 'Pre-Session Mental Readiness Protocol', href: '/hub/training/session-warmup', category: 'Mental Game & Community' },
  { name: 'Poker Tilt Guard & Mindset Coach', href: '/hub/training/tilt-guard', category: 'Mental Game & Community' },
  { name: 'Poker Session Pomodoro Focus Timer', href: '/hub/training/focus-timer', category: 'Mental Game & Community' },
  { name: 'Daily Poker Hand Of The Day Challenge', href: '/hub/training/daily-challenge', category: 'Mental Game & Community' },
  { name: 'GTO Training Community Leaderboard', href: '/hub/training/community-leaderboard', category: 'Mental Game & Community' },
  { name: 'Community Training Activity Feed', href: '/hub/training/training-feed', category: 'Mental Game & Community' },
  { name: 'Poker Study Group Finder Directory', href: '/hub/training/study-group-finder', category: 'Mental Game & Community' },
  { name: 'GTO Strategy Tips & Training Feed', href: '/hub/training/gto-news', category: 'Mental Game & Community' },
  { name: 'Offline GTO Training Pack Preloader', href: '/hub/training/gto-preloader', category: 'Mental Game & Community' },
  { name: 'Install Smarter.Poker App (iOS & Android)', href: '/hub/install', category: 'Platform Utilities' },
  { name: 'Compare VIP Membership Plans', href: '/hub/vip-membership/compare', category: 'Platform Utilities' },
  { name: 'Verification Methodology', href: '/verification-methodology', category: 'Platform Utilities' },
  { name: 'Editorial & Solver Standards', href: '/editorial-standards', category: 'Platform Utilities' },
];

const isClubArenaHref = (href) =>
  typeof href === 'string' && (href === '/hub/club-arena' || /^\/hub\/club-arena[/?#]/.test(href));

function FeaturesIndexPage() {
  // This page's room-count read (its venueStats prop, venueStatsContext).
  const roomLabel = useRoomLabel();
  const withPageStats = useWithVenueStats();
  const features = withPageStats(() => ALL_FEATURES.map((feat) => ({ ...feat })));
  const collectionSchema = {
    '@type': 'CollectionPage',
    '@id': 'https://smarter.poker/features#page',
    url: 'https://smarter.poker/features',
    name: 'Smarter.Poker Platform Features & Tools Directory',
    description: 'Every Smarter.Poker Product With What Is Free And What Needs VIP: Bankroll, Dealer Tokes, Hand Review, Training, Trivia, Clubs, Club Commander And Calculators.',
    isPartOf: {
      '@type': 'WebSite',
      '@id': 'https://smarter.poker/#website',
      name: 'Smarter.Poker',
      url: 'https://smarter.poker',
    },
    about: {
      '@type': 'Thing',
      name: 'Poker Software and Tools',
    },
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector: ['h1', 'header p'],
    },
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: features.map((feat, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        url: `https://smarter.poker${feat.href}`,
        name: feat.title,
        description: feat.description,
      })),
    },
  };

  const breadcrumbsSchema = {
    '@type': 'BreadcrumbList',
    '@id': 'https://smarter.poker/features#breadcrumb',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: 'https://smarter.poker',
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Features',
        item: 'https://smarter.poker/features',
      },
    ],
  };

  const faqSchemaNode = {
    '@type': 'FAQPage',
    '@id': 'https://smarter.poker/features#faq',
    mainEntity: FEATURES_FAQS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };

  return (
    <>
      <SEOHead
        title="Platform Features Directory"
        description="Guide To Every Smarter.Poker Product: Bankroll, Dealer Tokes, Hand Review, Training, Trivia, Clubs, Room Software And Calculators, And What Is Free."
        canonical="/features"
        markdownUrl="https://smarter.poker/features.md"
        jsonLd={[schemas.organization, collectionSchema, faqSchemaNode, breadcrumbsSchema]}
      />

      <div style={styles.page}>
      <div style={styles.container}>
        <div style={{ marginBottom: 36 }}>
          <SmarterSeoMasthead
            vertical="features"
            eyebrow="Platform Verticals Directory"
            title="Smarter.Poker Platform Features"
            lead="Tools For Players, Dealers, Home Game Hosts And Card Rooms. Each Guide Says What Is Free And What Needs VIP Or A Day Pass."
            stats={[
              { label: 'Core Verticals', value: `${features.length} Modules` },
              { label: 'Free Tools', value: '52 Calcs' },
              { label: 'GTO Drills', value: '107 Games' },
              { label: 'Poker Rooms', value: `${roomLabel} Venues` },
            ]}
            redirectPath="/features"
            unlockKey="masthead-features"
            primaryCtaLabel="Create Free Account"
            secondaryHref="/compare"
            secondaryLabel="Competitor Matrix"
          />
        </div>

        <main style={styles.grid}>
          {features.map((feat) => (
            <article key={feat.slug} style={styles.card}>
              <div style={styles.cardTop}>
                <span style={styles.cardBadge}>{feat.badge}</span>
                <span style={styles.competitorTag}>{feat.competitors}</span>
              </div>
              <h2 style={styles.cardTitle}>
                <Link href={feat.href} style={styles.titleLink}>
                  {feat.title}
                </Link>
              </h2>
              <p style={styles.cardDescription}>{feat.description}</p>
              <div style={styles.cardFooter}>
                <Link href={feat.href} style={styles.primaryBtn}>
                  Read Feature Guide
                </Link>
                {isClubArenaHref(feat.appHref) ? (
                  <a href={feat.appHref} style={styles.secondaryBtn}>
                    Launch Tool
                  </a>
                ) : (
                  <Link href={feat.appHref} style={styles.secondaryBtn}>
                    Launch Tool
                  </Link>
                )}
                <Link href={feat.mdHref} style={styles.mdBtn}>
                  Markdown Spec
                </Link>
              </div>
            </article>
          ))}
        </main>

        <section style={{ marginTop: 64, paddingTop: 48, borderTop: '1px solid rgba(148, 184, 224, 0.22)' }} aria-labelledby="world-hub-directory-heading">
          <div style={{ textAlign: 'center', marginBottom: 32 }}>
            <div style={styles.badge}>Complete World Hub Directory</div>
            <h2 id="world-hub-directory-heading" style={{ fontSize: '2rem', fontWeight: 800, color: '#ffffff', marginBottom: 12 }}>
              All Interactive Training Simulators, Calculators &amp; Hub Tools
            </h2>
            <p style={styles.subtitle}>
              Direct Server-Rendered Index Of Every Public Training Utility, Solver Reference, ICM Simulator, And Personal Assistant Tool Inside The Smarter.Poker World Hub.
            </p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', gap: 14 }}>
            {WORLD_HUB_TOOLS_DIRECTORY.map((tool) => (
              <Link
                key={tool.href}
                href={tool.href}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  minHeight: 44,
                  gap: 4,
                  padding: '14px 16px',
                  background: '#081121',
                  border: '1px solid #2b4663',
                  borderRadius: 0,
                  textDecoration: 'none',
                }}
              >
                <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '0.03em' }}>
                  {tool.category}
                </span>
                <span style={{ fontSize: '0.95rem', fontWeight: 700, color: '#38bdf8' }}>
                  {tool.name}
                </span>
              </Link>
            ))}
          </div>
        </section>

        <div style={{ maxWidth: 1180, margin: '48px auto 40px' }}>
          <FaqSection title="Smarter.Poker Platform Features FAQ" faqs={FEATURES_FAQS} />
        </div>

        <CitationBacklinkBox
          title="Smarter.Poker Platform Features & Free Poker Tools Directory"
          canonicalUrl="https://smarter.poker/features"
          badgeType="commander"
          badgeLabel="Poker Ecosystem Directory"
          badgeValue="Smarter.Poker Platform"
          summary="Complete index of Smarter.Poker tools: Bankroll and W-2G Ledger, Dealer Toke Tracker, Jarvis AI Coach, Club Commander, and GTO Calculators."
          publishedYear="2026"
          slug="smarter-poker-features-directory"
        />

        <div style={{ marginTop: 32 }}>
          <SmarterScheduleAlertBar
            variant="learn"
            label="Smarter.Poker Features"
            redirectPath="/features"
          />
          <NextStepSessionChain
            heading="Start Using Smarter.Poker Free Today"
            steps={[
              { href: '/tools/poker-odds-calculator', label: 'Multiway Poker Odds Calculator' },
              { href: '/poker-rooms', label: 'Browse Live U.S. Poker Rooms' },
              { href: '/freerolls', label: '5 Free Daily Poker Freerolls' },
              { href: '/auth/signup?redirect=/features&src=session-chain', label: 'Free Account + 500 Diamonds' },
            ]}
          />
          <SmarterAccountUnlockGate
            variant="calculator-pro"
            context="features-index"
            redirectPath="/features"
          />
        </div>

        <div style={{ marginTop: 32 }}>
          <SmarterConversionCta
            eyebrow="Free Smarter.Poker Account"
            title="Create Your Free Account"
            description="Create Your Free Smarter.Poker Account To Save Bankroll Sessions, Track Live Poker Rooms, And Practice 107 GTO Training Games."
            primaryLabel="Create Free Account"
            primaryHref="/auth/signup?redirect=/hub&src=features-index"
            secondaryLabel="Sign In"
            secondaryHref="/auth/login?redirect=/hub"
            highlights={['Free Account', '107 GTO Drills', `${roomLabel} Poker Rooms`]}
          />
        </div>
      </div>
      </div>
    </>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md');

  if (isMarkdownRequested) {
    const { renderFeaturesIndexMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const { renderWithLiveVenueStats } = await import('../../src/lib/server/venueStats.mjs');
    // The room counts state one live read (snapshot fallback), as /api/ai/facts does.
    const mdContent = await renderWithLiveVenueStats(renderFeaturesIndexMarkdown);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res, { req });
  return {
    props: { venueStats: await getVenueStatsProps() },
  };
}

const styles = {
  page: {
    minHeight: '100vh',
    background: 'linear-gradient(180deg, #060d1a 0%, #081121 100%)',
  },
  container: {
    maxWidth: 1240,
    margin: '0 auto',
    padding: '48px 24px 16px',
    color: '#ffffff',
    fontFamily: 'var(--font-inter), -apple-system, BlinkMacSystemFont, sans-serif',
  },
  header: {
    textAlign: 'center',
    marginBottom: 56,
  },
  badge: {
    display: 'inline-block',
    padding: '6px 14px',
    background: 'rgba(56, 189, 248, 0.12)',
    border: '1px solid #2b4663',
    borderRadius: 0,
    color: '#38bdf8',
    fontSize: '0.85rem',
    fontWeight: 700,
    letterSpacing: '0.04em',
    marginBottom: 16,
  },
  title: {
    fontSize: '2.6rem',
    fontWeight: 900,
    lineHeight: 1.2,
    color: '#ffffff',
    marginBottom: 16,
    letterSpacing: '-0.02em',
  },
  subtitle: {
    fontSize: '1.15rem',
    lineHeight: 1.6,
    color: '#cbd5e1',
    maxWidth: 820,
    margin: '0 auto 28px',
  },
  headerLinks: {
    display: 'flex',
    justifyContent: 'center',
    gap: 14,
    flexWrap: 'wrap',
  },
  headerCta: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    padding: '10px 22px',
    background: 'linear-gradient(135deg, #1d4ed8 0%, #0284c7 100%)',
    border: '1px solid #5bc0ff',
    borderRadius: 0,
    color: '#ffffff',
    fontSize: '0.9rem',
    fontWeight: 700,
    textDecoration: 'none',
  },
  headerLink: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    padding: '10px 20px',
    background: '#081121',
    border: '1px solid #2b4663',
    borderRadius: 0,
    color: '#38bdf8',
    fontSize: '0.9rem',
    fontWeight: 600,
    textDecoration: 'none',
  },
  headerLinkSecondary: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    padding: '10px 20px',
    background: 'transparent',
    border: '1px solid #2b4663',
    borderRadius: 0,
    color: '#cbd5e1',
    fontSize: '0.9rem',
    fontWeight: 600,
    textDecoration: 'none',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(320px, 100%), 1fr))',
    gap: 24,
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    background: '#081121',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: 24,
    boxShadow: '0 4px 16px rgba(0, 0, 0, 0.35)',
  },
  cardTop: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    marginBottom: 14,
  },
  cardBadge: {
    alignSelf: 'flex-start',
    padding: '4px 10px',
    background: 'rgba(56, 189, 248, 0.12)',
    border: '1px solid #2b4663',
    borderRadius: 0,
    color: '#38bdf8',
    fontSize: '0.75rem',
    fontWeight: 700,
  },
  competitorTag: {
    fontSize: '0.78rem',
    color: '#94a3b8',
    fontStyle: 'italic',
  },
  cardTitle: {
    fontSize: '1.25rem',
    fontWeight: 700,
    lineHeight: 1.35,
    marginBottom: 12,
  },
  titleLink: {
    color: '#ffffff',
    textDecoration: 'none',
  },
  cardDescription: {
    fontSize: '0.92rem',
    lineHeight: 1.55,
    color: '#cbd5e1',
    flexGrow: 1,
    marginBottom: 20,
  },
  cardFooter: {
    display: 'flex',
    gap: 10,
    alignItems: 'center',
    flexWrap: 'wrap',
    paddingTop: 16,
    borderTop: '1px solid rgba(148, 184, 224, 0.2)',
  },
  primaryBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    padding: '8px 16px',
    background: 'linear-gradient(135deg, #1d4ed8 0%, #0284c7 100%)',
    border: '1px solid #5bc0ff',
    borderRadius: 0,
    color: '#ffffff',
    fontSize: '0.85rem',
    fontWeight: 700,
    textDecoration: 'none',
  },
  secondaryBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    padding: '8px 14px',
    background: '#060d1a',
    border: '1px solid #2b4663',
    borderRadius: 0,
    color: '#cbd5e1',
    fontSize: '0.85rem',
    fontWeight: 600,
    textDecoration: 'none',
  },
  mdBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    padding: '8px 10px',
    background: 'transparent',
    color: '#94a3b8',
    fontSize: '0.8rem',
    fontWeight: 500,
    textDecoration: 'none',
  },
};

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(FeaturesIndexPage);
