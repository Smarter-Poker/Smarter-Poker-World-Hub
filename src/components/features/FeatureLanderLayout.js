import React from 'react';
import CompetitorSources from '../compare/CompetitorSources';
import Link from 'next/link';
import SEOHead, { schemas } from '../seo/SEOHead';
import AiPromptLauncher from '../seo/AiPromptLauncher';
import CitationBacklinkBox from '../seo/CitationBacklinkBox';
import SmarterConversionCta from '../seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../seo/SmarterScheduleAlertBar';
import { hreflangPair } from '../../lib/seo/spanishPairs.mjs';
import PageOneGaps from '../seo/PageOneGaps';
import CustomerReviews from '../reviews/CustomerReviews';
import { reviewProductForPath } from '../../lib/reviews/productReviews.mjs';
import { useRoomLabel } from '../../lib/venueStatsContext.mjs';

const FEATURE_SEMANTIC_MESH = {
  '/features/preflop-charts-matrix': {
    learnHref: '/learn/category/preflop',
    learnLabel: 'Preflop Strategy Lessons',
    lessons: [
      { href: '/learn/utg-opening-range', label: 'UTG Opening Range In 6-Max' },
      { href: '/learn/button-opening-range', label: 'Button Opening Range In 6-Max' },
      { href: '/learn/big-blind-defense', label: 'Big Blind Defense Versus A Raise' },
    ],
    glossary: [
      { href: '/glossary/rfi', label: 'RFI (Raise First In)' },
      { href: '/glossary/3-bet', label: '3-Bet' },
      { href: '/glossary/range', label: 'Range' },
    ],
    tools: [
      { href: '/hub/training/preflop-charts', label: '6-Max 100BB Preflop Range Browser' },
      { href: '/hub/training/range-builder', label: 'Interactive 13x13 Preflop Range Builder' },
      { href: '/learn/hands', label: 'Starting Hand Encyclopedia' },
    ],
  },
  '/features/poker-equity-calculators': {
    learnHref: '/learn/category/math',
    learnLabel: 'Poker Math And ICM Lessons',
    lessons: [
      { href: '/learn/pot-odds', label: 'How To Calculate Pot Odds' },
      { href: '/learn/icm-basics', label: 'How ICM Works In Poker Tournaments' },
      { href: '/learn/expected-value', label: 'Expected Value (EV) In Poker' },
    ],
    glossary: [
      { href: '/glossary/equity', label: 'Equity' },
      { href: '/glossary/icm', label: 'ICM' },
      { href: '/glossary/pot-odds', label: 'Pot Odds' },
    ],
    tools: [
      { href: '/hub/training/icm-simulator', label: 'Tournament ICM Equity Simulator' },
      { href: '/hub/training/hand-comparison', label: 'A/B Poker Hand Equity Comparison Tool' },
      { href: '/hub/training/final-table-sim', label: 'Final Table ICM And Deal Simulator' },
    ],
  },
  '/features/bankroll-tax-tracker': {
    learnHref: '/learn/category/bankroll',
    learnLabel: 'Bankroll Management Lessons',
    lessons: [
      { href: '/learn/cash-game-bankroll', label: 'Cash Game Bankroll Rules' },
      { href: '/learn/tournament-bankroll', label: 'Tournament Bankroll Requirements' },
      { href: '/learn/risk-of-ruin', label: 'Risk Of Ruin In Poker' },
    ],
    glossary: [
      { href: '/glossary/variance', label: 'Variance' },
      { href: '/glossary/effective-stack', label: 'Effective Stack' },
      { href: '/glossary/rake', label: 'Rake' },
    ],
    tools: [
      { href: '/hub/training/risk-analyzer', label: 'Poker Risk Of Ruin And Variance Simulator' },
      { href: '/hub/training/custom-rake', label: 'Poker Rake Cost Estimator' },
      { href: '/compare/best-free-poker-bankroll-tracker-apps', label: 'Best Poker Bankroll Trackers Compared' },
    ],
  },
  '/features/poker-training-games': {
    learnHref: '/learn/category/postflop',
    learnLabel: 'Postflop And GTO Strategy Lessons',
    lessons: [
      { href: '/learn/continuation-betting', label: 'Continuation Betting On The Flop' },
      { href: '/learn/minimum-defense-frequency', label: 'Minimum Defense Frequency (MDF)' },
      { href: '/learn/check-raising', label: 'How To Check-Raise In Poker' },
    ],
    glossary: [
      { href: '/glossary/gto', label: 'GTO (Game Theory Optimal)' },
      { href: '/glossary/c-bet', label: 'Continuation Bet' },
      { href: '/glossary/mdf', label: 'MDF (Minimum Defense Frequency)' },
    ],
    tools: [
      { href: '/hub/training/spot-trainer', label: 'Answer-Revealed Solver Spot Study' },
      { href: '/hub/training/drill-builder', label: 'Custom Poker Drill Builder' },
      { href: '/hub/training/skill-tree', label: 'Interactive Poker Skill Tree Map' },
    ],
  },
  '/features/poker-near-me': {
    learnHref: '/learn/category/cash',
    learnLabel: 'Live Cash Game Strategy Lessons',
    lessons: [
      { href: '/learn/rake-and-win-rate', label: 'How Rake Affects Your Win Rate' },
      { href: '/learn/straddle-games', label: 'How To Play In Straddle Games' },
    ],
    glossary: [
      { href: '/glossary/waitlist', label: 'Waitlist' },
      { href: '/glossary/straddle', label: 'Straddle' },
      { href: '/glossary/rake', label: 'Rake' },
    ],
    tools: [
      { href: '/hub/poker-near-me/venues', label: 'Live Poker Venue Directory' },
      { href: '/hub/daily-tournaments', label: 'Daily Poker Tournaments Schedule' },
      { href: '/research/us-live-poker-room-rake-and-jackpot-benchmark', label: 'US Live Poker Room Rake Benchmark' },
    ],
  },
  '/features/poker-dealer-toke-tracker': {
    learnHref: '/learn/category/bankroll',
    learnLabel: 'Bankroll And Live Room Lessons',
    lessons: [
      { href: '/learn/rake-and-win-rate', label: 'How Live Room Rake And Drops Work' },
      { href: '/learn/cash-game-bankroll', label: 'Managing Session Income And Variance' },
    ],
    glossary: [
      { href: '/glossary/dealer-button', label: 'Dealer Button' },
      { href: '/glossary/table-balancing', label: 'Table Balancing' },
      { href: '/glossary/must-move-table', label: 'Must-Move Table' },
    ],
    tools: [
      { href: '/hub/toke-tracker', label: 'Poker Dealer Toke Tracker App' },
      { href: '/hub/commander/venues', label: 'Club Commander Live Poker Rooms' },
      { href: '/research/poker-dealer-toke-and-hourly-rate-benchmark', label: 'Poker Dealer Toke And Hourly Rate Benchmark' },
    ],
  },
  '/features/poker-ai-coach': {
    learnHref: '/learn/category/theory',
    learnLabel: 'Game Theory And Solver Lessons',
    lessons: [
      { href: '/learn/expected-value', label: 'Expected Value (EV) In Poker' },
      { href: '/learn/minimum-defense-frequency', label: 'Minimum Defense Frequency (MDF)' },
      { href: '/learn/board-texture', label: 'How To Read Board Texture' },
    ],
    glossary: [
      { href: '/glossary/nash-equilibrium', label: 'Nash Equilibrium' },
      { href: '/glossary/exploitative-play', label: 'Exploitative Play' },
      { href: '/glossary/nodelocking', label: 'Nodelocking' },
    ],
    tools: [
      { href: '/hub/personal-assistant', label: 'Jarvis Personal Poker Assistant' },
      { href: '/hub/personal-assistant/leaks', label: 'Automated Leak Finder Audit' },
      { href: '/hub/training/weakness-scanner', label: 'Position And Street Weakness Scanner' },
    ],
  },
  '/features/virtual-poker-sandbox': {
    learnHref: '/learn/category/postflop',
    learnLabel: 'Postflop Combinatorics And SPR Lessons',
    lessons: [
      { href: '/learn/stack-to-pot-ratio', label: 'Stack To Pot Ratio (SPR) Explained' },
      { href: '/learn/counting-combos', label: 'Counting Poker Hand Combinations' },
      { href: '/learn/counting-outs', label: 'Counting Outs And The Rule Of 2 And 4' },
    ],
    glossary: [
      { href: '/glossary/spr', label: 'SPR (Stack To Pot Ratio)' },
      { href: '/glossary/combo', label: 'Combo' },
      { href: '/glossary/board-texture', label: 'Board Texture' },
    ],
    tools: [
      { href: '/hub/training/hand-lab', label: 'Interactive Poker Hand Lab And Board Analyzer' },
      { href: '/hub/training/custom-solve', label: 'Custom GTO Spot And Preflop Query' },
      { href: '/compare/smarter-poker-vs-piosolver', label: 'Smarter.Poker Vs PioSolver Comparison' },
    ],
  },
  '/features/club-commander': {
    learnHref: '/learn/category/cash',
    learnLabel: 'Live Poker Room Operations And Cash Lessons',
    lessons: [
      { href: '/learn/rake-and-win-rate', label: 'How Rake Affects Player Win Rates' },
      { href: '/learn/straddle-games', label: 'Straddle Games And Stack Depth' },
    ],
    glossary: [
      { href: '/glossary/waitlist', label: 'Waitlist' },
      { href: '/glossary/high-hand-promotion', label: 'High Hand Promotion' },
      { href: '/glossary/bad-beat-jackpot', label: 'Bad Beat Jackpot' },
    ],
    tools: [
      { href: '/hub/commander', label: 'Club Commander Player Hub' },
      { href: '/hub/commander/tournaments', label: 'Club Commander Live Tournament Clocks' },
      { href: '/club-commander/best-poker-room-management-software', label: 'Best Poker Room Software Compared' },
    ],
  },
  '/features/poker-messenger-video-calls': {
    learnHref: '/learn/category/theory',
    learnLabel: 'Online Table Dynamics And Theory',
    lessons: [
      { href: '/learn/preflop-ranges-by-position', label: 'Preflop Opening Ranges By Position' },
      { href: '/learn/tilt-control', label: 'How To Control Tilt At The Table' },
    ],
    glossary: [
      { href: '/glossary/time-bank', label: 'Time Bank' },
      { href: '/glossary/showdown', label: 'Showdown' },
    ],
    tools: [
      { href: '/hub/messenger', label: 'Smarter.Poker Encrypted Messenger' },
      { href: '/hub/training/study-group-finder', label: 'Poker Study Group Finder' },
    ],
  },
  '/features/poker-trivia': {
    learnHref: '/learn/category/math',
    learnLabel: 'Poker Odds, Rules And Math Lessons',
    lessons: [
      { href: '/learn/pot-odds', label: 'Pot Odds: How To Know If A Call Pays' },
      { href: '/learn/counting-outs', label: 'Counting Outs And The Rule Of 2 And 4' },
      { href: '/learn/bluff-break-even-percentage', label: 'How Often A Bluff Must Work' },
    ],
    glossary: [
      { href: '/glossary/outs', label: 'Outs' },
      { href: '/glossary/implied-odds', label: 'Implied Odds' },
      { href: '/glossary/fold-equity', label: 'Fold Equity' },
    ],
    tools: [
      { href: '/hub/trivia/survival-game', label: 'Poker Trivia Survival Mode' },
      { href: '/hub/training/flashcards', label: 'Spaced-Repetition GTO Flashcards' },
      { href: '/hub/training/quiz-builder', label: 'Custom GTO Poker Quiz Builder' },
    ],
  },
  '/features/home-poker-games': {
    learnHref: '/learn/category/tournaments',
    learnLabel: 'Home Game And Tournament Structure Lessons',
    lessons: [
      { href: '/learn/m-ratio-and-short-stacks', label: 'M Ratio And Blind Structure Pacing' },
      { href: '/learn/straddle-games', label: 'How To Play In Straddle And Bomb Pot Games' },
    ],
    glossary: [
      { href: '/glossary/bomb-pot', label: 'Bomb Pot' },
      { href: '/glossary/chip-up', label: 'Chip-Up' },
      { href: '/glossary/blinds', label: 'Blinds' },
    ],
    tools: [
      { href: '/hub/home-games/in', label: 'Verified Home Games By State And City' },
      { href: '/hub/commander/home-games', label: 'Club Commander Home Game Clocks And Waitlists' },
      { href: '/hub/training/tournament-prep', label: 'Tournament Structure And M-Ratio Planner' },
    ],
  },
  '/features/interactive-video-coaching': {
    learnHref: '/learn/category/postflop',
    learnLabel: 'Interactive Strategy Curriculum',
    lessons: [
      { href: '/learn/continuation-betting', label: 'Continuation Betting: When To C-Bet' },
      { href: '/learn/facing-a-3-bet', label: 'What To Do When You Face A 3-Bet' },
      { href: '/learn/final-table-icm', label: 'Final Table ICM Strategy' },
    ],
    glossary: [
      { href: '/glossary/range-advantage', label: 'Range Advantage' },
      { href: '/glossary/nut-advantage', label: 'Nut Advantage' },
      { href: '/glossary/polarized-range', label: 'Polarized Range' },
    ],
    tools: [
      { href: '/hub/training/coach-mode', label: 'Guided GTO Coach Mode' },
      { href: '/hub/training/scenario-demo', label: 'Interactive GTO Strategy And Solver Tutorial' },
      { href: '/compare/smarter-poker-vs-run-it-once', label: 'Smarter.Poker Vs Run It Once Comparison' },
    ],
  },
  '/features/private-poker-clubs': {
    learnHref: '/learn/category/cash',
    learnLabel: 'Private Club And Cash Game Guides',
    lessons: [
      { href: '/learn/rake-and-win-rate', label: 'How Club Rake Affects Win Rate' },
      { href: '/learn/cash-game-bankroll', label: 'Bankroll Rules For Club Cash Games' },
    ],
    glossary: [
      { href: '/glossary/poker-union', label: 'Poker Union' },
      { href: '/glossary/club-agent', label: 'Club Agent' },
      { href: '/glossary/rakeback', label: 'Rakeback' },
      { href: '/glossary/run-it-twice', label: 'Run It Twice' },
    ],
    tools: [
      { href: '/hub/club-arena', label: 'Poker Arena Private Club Hub' },
      { href: '/compare/best-poker-club-apps', label: 'Best Private Poker Club Apps Compared' },
      { href: '/research/private-poker-club-software-and-platform-economics', label: 'Private Poker Club Economics Study' },
    ],
  },
  '/features/poker-reels-social-feed': {
    learnHref: '/learn/category/mental-game',
    learnLabel: 'Mental Game And Community Strategy',
    lessons: [
      { href: '/learn/tilt-control', label: 'How To Control Tilt At The Poker Table' },
      { href: '/learn/expected-value', label: 'Focusing On Expected Value Over Short-Term Results' },
    ],
    glossary: [
      { href: '/glossary/tilt', label: 'Tilt' },
      { href: '/glossary/variance', label: 'Variance' },
      { href: '/glossary/villain', label: 'Villain' },
    ],
    tools: [
      { href: '/hub/reels', label: 'Smarter.Poker Short-Video Reels' },
      { href: '/hub/training/training-feed', label: 'Community Training Activity Feed' },
      { href: '/hub/social-pages', label: 'Public Poker Community Pages' },
    ],
  },
};

const isClubArenaHref = (href) =>
  typeof href === 'string' && (href === '/hub/club-arena' || /^\/hub\/club-arena[/?#]/.test(href));

export default function FeatureLanderLayout({
  title,
  metaTitle,
  description,
  canonical,
  ogImage,
  badgeText = 'Smarter.Poker Feature',
  primaryCtaText = 'Launch In World Hub',
  primaryCtaHref = '/hub',
  secondaryCtaText = 'View Plain-Text Spec',
  secondaryCtaHref,
  markdownUrl,
  features = [],
  comparison = null,
  howItWorks = [],
  faqs = [],
  jsonLd = [],
  gaps = null,
  video = null,
  intro = null,
  relatedLinks = [],
  locationCoverage = null,
  afterContent = null,
  afterHeader = null,
}) {
  // This page's room-count read (venueStatsContext), live when its data function passed one.
  const roomLabel = useRoomLabel();
  const schemaList = [
    schemas.organization,
    {
      '@type': 'WebPage',
      '@id': `https://smarter.poker${canonical}#page`,
      url: `https://smarter.poker${canonical}`,
      name: metaTitle || title,
      description,
      isPartOf: { '@id': 'https://smarter.poker/#website' },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', 'p'],
      },
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `https://smarter.poker${canonical}#app`,
      name: title,
      applicationCategory: 'GameApplication',
      operatingSystem: 'Any (Web, iOS, Android)',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
      description,
      url: `https://smarter.poker${canonical}`,
      ...(Array.isArray(features) && features.length > 0
        ? { featureList: features.map((f) => `${f.title}: ${f.description}`) }
        : {}),
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `https://smarter.poker${canonical}#breadcrumb`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: 'https://smarter.poker/',
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Features',
          item: 'https://smarter.poker/features',
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: title,
          item: `https://smarter.poker${canonical}`,
        },
      ],
    },
    ...jsonLd,
  ];

  if (locationCoverage && Array.isArray(locationCoverage.states) && locationCoverage.states.length > 0) {
    schemaList.push({
      '@type': 'ItemList',
      '@id': `https://smarter.poker${canonical}#locations`,
      name: 'Poker Rooms By State',
      numberOfItems: locationCoverage.states.length,
      itemListElement: locationCoverage.states.map((state, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: `${state.name} Poker Rooms`,
        url: `https://smarter.poker${state.href}`,
      })),
    });
  }

  if (Array.isArray(howItWorks) && howItWorks.length > 0) {
    schemaList.push({
      '@type': 'HowTo',
      '@id': `https://smarter.poker${canonical}#howto`,
      name: `How To Use ${title}`,
      description,
      totalTime: 'PT2M',
      step: howItWorks.map((step, idx) => ({
        '@type': 'HowToStep',
        position: idx + 1,
        name: step.title,
        text: step.description,
        url: `https://smarter.poker${canonical}#step-${idx + 1}`,
      })),
    });
  }

  // One FAQPage per page: the page's own questions, then the researched ones.
  // Both lists are rendered below, so the markup and the page agree.
  const allFaqs = [...(Array.isArray(faqs) ? faqs : []), ...(gaps ? gaps.items : [])];
  if (allFaqs.length > 0) {
    schemaList.push({
      '@type': 'FAQPage',
      '@id': `https://smarter.poker${canonical}#faq`,
      mainEntity: allFaqs.map((f) => ({
        '@type': 'Question',
        name: f.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: f.answer,
        },
      })),
    });
  }

  const signupHref = `/auth/signup?redirect=${encodeURIComponent(primaryCtaHref || '/hub')}&src=feature-lander`;
  const loginHref = `/auth/login?redirect=${encodeURIComponent(primaryCtaHref || '/hub')}`;

  return (
    <>
      <SEOHead
        title={metaTitle || title}
        description={description}
        canonical={canonical}
        hreflangAlternates={hreflangPair(canonical)}
        ogImage={ogImage || `/api/og/tool-card?tool=features&title=${encodeURIComponent(title)}`}
        jsonLd={schemaList}
        markdownUrl={markdownUrl}
      />

      <main style={styles.page}>
        <article style={styles.article}>
          <nav style={styles.breadcrumb} aria-label="Breadcrumb">
            <Link href="/" style={styles.breadcrumbLink}>
              Home
            </Link>
            <span style={styles.breadcrumbSeparator}>/</span>
            <Link href="/features" style={styles.breadcrumbLink}>
              Features
            </Link>
            <span style={styles.breadcrumbSeparator}>/</span>
            <span style={styles.breadcrumbCurrent}>{title}</span>
          </nav>

          <header style={styles.header}>
            <div style={styles.badge}>{badgeText}</div>
            <h1 style={styles.h1}>{title}</h1>
            <p style={styles.lead}>{description}</p>
            {intro ? <p style={styles.lead}>{intro}</p> : null}
            <div style={styles.ctaGroup}>
              {isClubArenaHref(primaryCtaHref) ? (
                <a href={primaryCtaHref} style={styles.primaryBtn}>
                  {primaryCtaText}
                </a>
              ) : (
                <Link href={primaryCtaHref} style={styles.primaryBtn}>
                  {primaryCtaText}
                </Link>
              )}
              <Link href={signupHref} style={styles.signupBtn}>
                Create Free Account
              </Link>
              {secondaryCtaHref && (
                <a href={secondaryCtaHref} style={styles.secondaryBtn}>
                  {secondaryCtaText}
                </a>
              )}
            </div>
          </header>

          {afterHeader}
          {video}

          {locationCoverage && (locationCoverage.states?.length > 0 || locationCoverage.cities?.length > 0) && (
            <section style={styles.section}>
              <h2 style={styles.h2}>Poker Rooms By State And City</h2>
              <p style={styles.lead}>
                These Links Come From The Live Smarter.Poker Directory. A State Or City Appears Only When That Directory Holds At Least One Real Venue.
              </p>
              {locationCoverage.states?.length > 0 && (
                <div style={styles.footerLinks}>
                  {locationCoverage.states.map((state) => (
                    <Link key={state.href} href={state.href} style={styles.footerLink}>
                      {state.name}: {state.venueCount} Venues
                    </Link>
                  ))}
                </div>
              )}
              {locationCoverage.cities?.length > 0 && (
                <div style={{ ...styles.footerLinks, marginTop: 16 }}>
                  {locationCoverage.cities.map((city) => (
                    <Link key={city.href} href={city.href} style={styles.footerLink}>
                      {city.name}: {city.venueCount} Venues
                    </Link>
                  ))}
                </div>
              )}
              <p style={{ marginTop: 16 }}>
                <Link href="/hub/poker-near-me/in" style={styles.footerLink}>
                  Browse Every State And City With A Listed Poker Room
                </Link>
              </p>
            </section>
          )}

          <SmarterScheduleAlertBar
            variant="learn"
            label={title || 'Smarter.Poker Features'}
            redirectPath={canonical || '/features'}
          />

          {features.length > 0 && (
            <section style={styles.section}>
              <h2 style={styles.h2}>Core Capabilities & Architecture</h2>
              <div style={styles.grid}>
                {features.map((f, idx) => (
                  <div key={idx} style={styles.card}>
                    <h3 style={styles.cardTitle}>{f.title}</h3>
                    <p style={styles.cardText}>{f.description}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {comparison && (
            <section style={styles.section}>
              <h2 style={styles.h2}>{comparison.title}</h2>
              <div style={styles.tableWrapper}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      {comparison.headers.map((h, idx) => (
                        <th key={idx} style={styles.th}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.rows.map((row, rIdx) => (
                      <tr key={rIdx} style={rIdx % 2 === 1 ? styles.trAlt : styles.tr}>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} style={cIdx === 0 ? styles.tdBold : styles.td}>
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <CompetitorSources checked={comparison.checked} />
            </section>
          )}

          {howItWorks.length > 0 && (
            <section style={styles.section}>
              <h2 style={styles.h2}>How It Works</h2>
              <ol style={styles.stepList}>
                {howItWorks.map((step, idx) => (
                  <li key={idx} id={`step-${idx + 1}`} style={styles.stepItem}>
                    <span style={styles.stepNumber}>{idx + 1}</span>
                    <div>
                      <h3 style={styles.stepTitle}>{step.title}</h3>
                      <p style={styles.stepDescription}>{step.description}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <div style={{ marginTop: 32 }}>
            <SmarterAccountUnlockGate
              variant={
                String(canonical || '').includes('poker-near-me') || String(canonical || '').includes('commander')
                  ? 'live-venue-intel'
                  : String(canonical || '').includes('preflop') || String(canonical || '').includes('training') || String(canonical || '').includes('sandbox')
                    ? 'solver-matrix'
                    : String(canonical || '').includes('calculator') || String(canonical || '').includes('bankroll')
                      ? 'calculator-pro'
                      : 'study-deck'
              }
              context={`feature-${String(canonical || 'hub').replace(/^\/features\//, '')}`}
              title={`See Full ${title} Workspace With A Free Account`}
              redirectPath={canonical || '/hub'}
            />
          </div>

          {faqs.length > 0 && (
            <section style={styles.section}>
              <h2 style={styles.h2}>Frequently Asked Questions</h2>
              <div style={styles.faqList}>
                {faqs.map((faq, idx) => (
                  <div key={idx} style={styles.faqItem}>
                    <h3 style={styles.faqQuestion}>{faq.question}</h3>
                    <p style={styles.faqAnswer}>{faq.answer}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {afterContent}

          {relatedLinks.length > 0 && (
            <section style={styles.section}>
              <h2 style={styles.h2}>Guides And Directories</h2>
              <div style={styles.footerLinks}>
                {relatedLinks.map((link) => (
                  <Link key={link.href} href={link.href} style={styles.footerLink}>
                    {link.label}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {gaps && <PageOneGaps entry={gaps} />}

          <CustomerReviews product={reviewProductForPath(canonical)?.id} />

          {FEATURE_SEMANTIC_MESH[canonical] && (
            <section style={styles.section}>
              <h2 style={styles.h2}>Related Strategy Lessons, Tools & Glossary Definitions</h2>
              <div style={styles.footerLinks}>
                <Link href={FEATURE_SEMANTIC_MESH[canonical].learnHref} style={styles.footerLink}>
                  {FEATURE_SEMANTIC_MESH[canonical].learnLabel}
                </Link>
                {FEATURE_SEMANTIC_MESH[canonical].lessons.map((l) => (
                  <Link key={l.href} href={l.href} style={styles.footerLink}>
                    {l.label}
                  </Link>
                ))}
                {(FEATURE_SEMANTIC_MESH[canonical].tools || []).map((t) =>
                  isClubArenaHref(t.href) ? (
                    <a key={t.href} href={t.href} style={styles.footerLink}>
                      {t.label}
                    </a>
                  ) : (
                    <Link key={t.href} href={t.href} style={styles.footerLink}>
                      {t.label}
                    </Link>
                  )
                )}
                {FEATURE_SEMANTIC_MESH[canonical].glossary.map((g) => (
                  <Link key={g.href} href={g.href} style={styles.footerLink}>
                    {g.label} Definition
                  </Link>
                ))}
              </div>
            </section>
          )}

          <CitationBacklinkBox
            title={metaTitle || title}
            canonicalUrl={`https://smarter.poker${canonical}`}
            badgeType={canonical === '/features/club-commander' ? 'commander' : canonical === '/features/private-poker-clubs' ? 'club' : 'gto'}
            badgeLabel="Smarter.Poker Platform"
            badgeValue={title}
            summary={description}
            slug={String(canonical || 'feature').replace(/^\/features\//, 'feature-')}
          />

          <AiPromptLauncher
            title={metaTitle || title}
            canonicalUrl={`https://smarter.poker${canonical}`}
            markdownUrl={markdownUrl || `https://smarter.poker${canonical}.md`}
          />

          <div style={styles.conversionWrap}>
            <SmarterConversionCta
              eyebrow="Free Smarter.Poker Account"
              title={`Unlock ${title} With A Free Account`}
              description={`Save Your Drills, Sync Bankroll Sessions, And Track ${roomLabel} Live Poker Rooms.`}
              primaryLabel="Create Free Account"
              primaryHref={signupHref}
              secondaryLabel="Sign In"
              secondaryHref={loginHref}
              highlights={['Free Account', '107 GTO Drills', `${roomLabel} Poker Rooms`]}
            />
          </div>

          <footer style={styles.footer}>
            <p style={styles.footerNote}>
              Free To Play Platform Operated By Smarter Software Inc. Zero Financial Deposit Required.
            </p>
            <div style={styles.footerLinks}>
              <Link href="/start/hub?utm_source=world_hub_nav&utm_medium=global_footer" style={styles.footerLink}>
                Host A Poker Night (Free Clock &amp; Gala Kit)
              </Link>
              <Link href="/charity" style={styles.footerLink}>
                Charity Poker
              </Link>
              <Link href="/leagues" style={styles.footerLink}>
                Poker Leagues
              </Link>
              <Link href="/terms" style={styles.footerLink}>
                Terms Of Service
              </Link>
              <Link href="/privacy" style={styles.footerLink}>
                Privacy Policy
              </Link>
              <Link href="/about" style={styles.footerLink}>
                About Smarter.Poker
              </Link>
              <Link href="/sitemap" style={styles.footerLink}>
                HTML Sitemap
              </Link>
            </div>
          </footer>
        </article>
      </main>
    </>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    background: 'linear-gradient(180deg, #060d1a 0%, #081121 100%)',
    color: '#ffffff',
    fontFamily: "var(--font-inter), -apple-system, BlinkMacSystemFont, sans-serif",
  },
  article: { maxWidth: 920, margin: '0 auto', padding: '40px 20px 64px' },
  breadcrumb: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    fontSize: 13,
    color: '#94a3b8',
    marginBottom: 24,
  },
  breadcrumbLink: {
    color: '#38bdf8',
    textDecoration: 'none',
    display: 'inline-flex',
    alignItems: 'center',
    minHeight: 44,
  },
  breadcrumbSeparator: { color: '#64748b' },
  breadcrumbCurrent: { color: '#cbd5e1', fontWeight: 500 },
  header: { marginBottom: 44 },
  badge: {
    display: 'inline-block',
    background: 'linear-gradient(180deg, #12406f 0%, #082341 100%)',
    border: '1px solid #3a7fbd',
    boxShadow: 'inset 0 1px 0 rgba(134, 218, 255, 0.45)',
    color: '#86daff',
    padding: '5px 12px',
    borderRadius: 0,
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: '0.09em',
    textTransform: 'uppercase',
    marginBottom: 14,
  },
  h1: {
    fontFamily: "var(--font-roboto-condensed), 'Arial Narrow', Arial, sans-serif",
    fontSize: 'clamp(28px, 4.8vw, 42px)',
    fontWeight: 800,
    lineHeight: 1.12,
    color: '#f2f7ff',
    margin: '0 0 16px',
    letterSpacing: '0.01em',
  },
  lead: {
    fontSize: 16.5,
    lineHeight: 1.68,
    color: '#bdd0e2',
    margin: '0 0 24px',
  },
  ctaGroup: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 20,
  },
  primaryBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    background: 'linear-gradient(180deg, #1f6feb 0%, #11449e 100%)',
    border: '1px solid #5bc0ff',
    boxShadow: 'inset 0 1px 0 rgba(186, 234, 255, 0.55), 0 4px 12px rgba(17, 68, 158, 0.4)',
    color: '#ffffff',
    fontWeight: 800,
    fontSize: 15,
    padding: '10px 22px',
    borderRadius: 0,
    textDecoration: 'none',
    letterSpacing: '0.03em',
  },
  signupBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    background: 'linear-gradient(180deg, #172b42 0%, #0b1827 100%)',
    border: '1px solid #4895d9',
    boxShadow: 'inset 0 1px 0 rgba(134, 218, 255, 0.35)',
    color: '#ffffff',
    fontWeight: 800,
    fontSize: 15,
    padding: '10px 22px',
    borderRadius: 0,
    textDecoration: 'none',
    letterSpacing: '0.03em',
  },
  secondaryBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    background: '#071321',
    border: '1px solid #2b4663',
    color: '#bdd0e2',
    fontWeight: 700,
    fontSize: 14,
    padding: '10px 18px',
    borderRadius: 0,
    textDecoration: 'none',
  },
  section: {
    marginTop: 44,
    paddingTop: 32,
    borderTop: '1px solid #243c56',
  },
  h2: {
    fontFamily: "var(--font-roboto-condensed), 'Arial Narrow', Arial, sans-serif",
    fontSize: 'clamp(21px, 3vw, 26px)',
    fontWeight: 800,
    color: '#f2f7ff',
    margin: '0 0 22px',
    letterSpacing: '0.02em',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
    gap: 14,
  },
  card: {
    background: 'linear-gradient(180deg, #0d1f33 0%, #071321 100%)',
    border: '1px solid #2b4663',
    boxShadow: 'inset 0 1px 0 rgba(134, 218, 255, 0.16)',
    borderRadius: 0,
    padding: '20px 18px',
  },
  cardTitle: {
    fontFamily: "var(--font-roboto-condensed), 'Arial Narrow', Arial, sans-serif",
    fontSize: 17,
    fontWeight: 800,
    color: '#86daff',
    margin: '0 0 8px',
    letterSpacing: '0.02em',
  },
  cardText: {
    fontSize: 14,
    lineHeight: 1.6,
    color: '#bdd0e2',
    margin: 0,
  },
  tableWrapper: {
    overflowX: 'auto',
    borderRadius: 0,
    border: '6px solid transparent',
    borderImage: "url('/images/smarterdesign/chrome-readout.webp') 21 / 8px stretch",
    background: '#06111e',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: 14,
    textAlign: 'left',
  },
  th: {
    background: 'rgba(29, 78, 216, 0.22)',
    color: '#ffffff',
    fontWeight: 600,
    padding: '14px 16px',
    borderBottom: '1px solid rgba(148, 184, 224, 0.28)',
  },
  tr: {
    background: '#060d1a',
  },
  trAlt: {
    background: '#081121',
  },
  td: {
    padding: '14px 16px',
    color: '#cbd5e1',
    borderBottom: '1px solid rgba(148, 184, 224, 0.14)',
  },
  tdBold: {
    padding: '14px 16px',
    color: '#ffffff',
    fontWeight: 600,
    borderBottom: '1px solid rgba(148, 184, 224, 0.14)',
  },
  stepList: {
    listStyle: 'none',
    padding: 0,
    margin: 0,
    display: 'grid',
    gap: 16,
  },
  stepItem: {
    display: 'flex',
    gap: 16,
    background: 'linear-gradient(180deg, #0d1f33 0%, #071321 100%)',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '18px 20px',
  },
  stepNumber: {
    fontFamily: "var(--font-roboto-condensed), 'Arial Narrow', Arial, sans-serif",
    fontSize: 18,
    fontWeight: 800,
    color: '#86daff',
    background: 'linear-gradient(180deg, #12406f 0%, #082341 100%)',
    border: '1px solid #3a7fbd',
    width: 36,
    height: 36,
    borderRadius: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepTitle: {
    fontSize: 16,
    fontWeight: 700,
    color: '#f2f7ff',
    margin: '0 0 6px',
  },
  stepDescription: {
    fontSize: 14,
    lineHeight: 1.6,
    color: '#bdd0e2',
    margin: 0,
  },
  faqList: {
    display: 'grid',
    gap: 12,
  },
  faqItem: {
    background: 'linear-gradient(180deg, #0d1f33 0%, #071321 100%)',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '18px 20px',
  },
  faqQuestion: {
    fontSize: 16,
    fontWeight: 700,
    color: '#86daff',
    margin: '0 0 8px',
  },
  faqAnswer: {
    fontSize: 14,
    lineHeight: 1.6,
    color: '#bdd0e2',
    margin: 0,
  },
  conversionWrap: {
    marginTop: 40,
  },
  footer: {
    marginTop: 48,
    paddingTop: 28,
    borderTop: '1px solid rgba(148, 184, 224, 0.2)',
    textAlign: 'center',
  },
  footerNote: {
    fontSize: 13,
    color: '#94a3b8',
    margin: '0 0 14px',
  },
  footerLinks: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 16,
  },
  footerLink: {
    fontSize: 13,
    color: '#38bdf8',
    textDecoration: 'underline',
    display: 'inline-flex',
    alignItems: 'center',
    minHeight: 44,
    padding: '0 4px',
  },
};
