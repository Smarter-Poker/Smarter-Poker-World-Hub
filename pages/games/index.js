/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POKER VARIANTS & MIXED GAMES ENCYCLOPEDIA INDEX (/games)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Server-rendered directory at /games (and raw Markdown at /games.md) covering
 * 15 poker variants across Community Card, Stud, Draw & Lowball, and Mixed
 * Rotations.
 *
 * Design: #SMARTERDESIGN (#060d1a ink-navy, #081121 panel, #38bdf8 ice-blue,
 * #1d4ed8 cobalt primary CTA, 1px steel rim rgba(148, 184, 224, 0.28)).
 * House style: Title Case, zero em dashes.
 */

import React, { useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import GeoCitationCapsule from '../../src/components/seo/GeoCitationCapsule';
import GeoFollowUpChain from '../../src/components/seo/GeoFollowUpChain';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterSeoMasthead from '../../src/components/seo/SmarterSeoMasthead';
import {
  GAME_CATEGORIES,
  GAMES_AS_OF,
  GAMES_BASE_PATH,
  GAMES_URL,
  POKER_VARIANTS,
  gameVariantPath,
} from '../../src/content/games/variants';
import { VENUE_COUNT_LABEL } from '../../src/lib/venueCount.mjs';

const GAMES_INDEX_FAQS = [
  {
    q: 'What Are The Four Main Families Of Poker Variants?',
    a: 'All Poker Variants Fall Into Four Structural Families: (1) Community Card Games (Texas Hold\'em, PLO4/5/6, Short Deck, Pineapple) Where Players Combine Private Hole Cards With Shared Center Cards; (2) Stud Games (7-Card Stud, Stud Hi-Lo, Razz) Where Players Receive A Mix Of Face-Down And Face-Up Individual Cards With No Community Board; (3) Draw & Lowball Games (2-7 Triple Draw, NL 2-7 Single Draw, Badugi) Where Players Exchange Private Cards To Improve Hidden Hands; And (4) Mixed Rotations (H.O.R.S.E. And 8-Game) That Cycle Through All Three Families.',
  },
  {
    q: 'What Is The Most Important Rule Difference Between Texas Hold\'em And Omaha?',
    a: 'In Texas Hold\'em, You May Use Zero, One, Or Both Of Your Hole Cards To Make Your Best 5-Card Hand. In Every Variant Of Omaha (PLO4, PLO5, PLO6, And Omaha Hi-Lo), You Are Strictly Required To Use Exactly Two Of Your Hole Cards Combined With Exactly Three Community Cards.',
  },
  {
    q: 'What Is The Difference Between Ace-To-Five Lowball And Deuce-To-Seven Lowball?',
    a: 'In Ace-To-Five (California) Lowball Used In Razz, Omaha Hi-Lo, And Stud Hi-Lo, Aces Are Always Low (1) And Straights And Flushes Do Not Hurt Your Low (Making A-2-3-4-5 The Nut Wheel). In Deuce-To-Seven (Kansas City) Lowball Used In 2-7 Triple Draw And NL 2-7 Single Draw, Aces Are Always High And Straights And Flushes Count Against You (Making 7-5-4-3-2 Unsuited The Best Hand).',
  },
  {
    q: 'Why Does A Flush Beat A Full House In Short Deck (6+ Hold\'em)?',
    a: 'Removing All 2s, 3s, 4s, And 5s Leaves Only 9 Cards Of Each Suit In The 36-Card Deck. Out Of 376,992 Possible 5-Card Hands, Only 4,104 Are Non-Straight Flushes Whereas 12,960 Are Full Houses, Making A Flush More Than Three Times Rarer Than A Full House.',
  },
];

export default function PokerGamesIndexPage() {
  const [selectedCategory, setSelectedCategory] = useState('All');

  const visibleVariants =
    selectedCategory === 'All'
      ? POKER_VARIANTS
      : POKER_VARIANTS.filter((v) => v.category === selectedCategory);

  const jsonLd = [
    {
      '@type': 'Article',
      '@id': `${GAMES_URL}#article`,
      headline: 'Poker Variants & Mixed Games Encyclopedia: 15 Complete Rulebooks & Strategy Guides',
      description:
        'Comprehensive Guide To 15 Official Poker Variants Including Texas Hold\'em, PLO4, PLO5, PLO6, Omaha Hi-Lo, Short Deck 6+, Double-Board Bomb Pots, 7-Card Stud, Razz, 2-7 Lowball, Badugi, And H.O.R.S.E.',
      datePublished: GAMES_AS_OF,
      dateModified: GAMES_AS_OF,
      inLanguage: 'en-US',
      mainEntityOfPage: GAMES_URL,
      author: { '@id': 'https://smarter.poker/#organization' },
      publisher: { '@id': 'https://smarter.poker/#organization' },
    },
    {
      '@type': 'CollectionPage',
      '@id': `${GAMES_URL}#collection`,
      name: 'Poker Variants & Mixed Games Encyclopedia',
      url: GAMES_URL,
      inLanguage: 'en-US',
      dateModified: GAMES_AS_OF,
      isPartOf: { '@id': 'https://smarter.poker/#website' },
      publisher: { '@id': 'https://smarter.poker/#organization' },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', 'main p:first-of-type'],
      },
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: POKER_VARIANTS.length,
        itemListElement: POKER_VARIANTS.map((v, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: v.title,
          url: `https://smarter.poker${gameVariantPath(v.slug)}`,
        })),
      },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${GAMES_URL}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Poker Variants & Mixed Games', item: GAMES_URL },
      ],
    },
    {
      '@type': 'FAQPage',
      '@id': `${GAMES_URL}#faq`,
      mainEntity: GAMES_INDEX_FAQS.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: f.a,
        },
      })),
    },
  ];

  return (
    <div style={styles.page}>
      <SEOHead
        title="Poker Variants And Mixed Games Guide"
        description="Rules, Hand Rankings, And Strategy For 15 Poker Variants: Texas Hold'em, PLO4/5/6, Omaha Hi-Lo, Short Deck, Stud, Razz, 2-7 Triple Draw, And Badugi."
        canonical={GAMES_BASE_PATH}
        markdownUrl="https://smarter.poker/games.md"
        jsonLd={jsonLd}
      />

      <UniversalHeader pageDepth={1} />

      <main style={styles.container}>
        <nav aria-label="Breadcrumb" style={styles.breadcrumbs}>
          <Link href="/" style={styles.crumbLink}>
            Smarter.Poker
          </Link>
          <span style={styles.crumbSep}>/</span>
          <span style={styles.crumbCurrent}>Poker Variants &amp; Mixed Games Encyclopedia</span>
        </nav>

        <div style={{ marginBottom: 20 }}>
          <SmarterSeoMasthead
            vertical="games"
            eyebrow="Smarter.Poker Mixed Games Encyclopedia"
            title="Poker Variants & Mixed Games Encyclopedia: Official Rules, Hand Rankings & Starting Hand Strategy"
            lead="Master All 15 Major Live, Tournament & Private Club Poker Formats From Texas Hold Em To PLO5, Short Deck & H.O.R.S.E."
            stats={[
              { label: 'Poker Formats', value: `${POKER_VARIANTS.length} Variants` },
              { label: 'Game Families', value: `${GAME_CATEGORIES.length} Families` },
              { label: 'GTO Drills', value: '107 Games' },
              { label: 'Account Tier', value: '100% Free' },
            ]}
            redirectPath="/games"
            unlockKey="masthead-games"
            primaryCtaLabel="Create Free Account"
            secondaryHref="/tools/poker-odds-calculator"
            secondaryLabel="6-Game Odds Calc"
          />
        </div>

        <section aria-label="Poker Variants Quick Reference" style={styles.heroPlate}>
          <div style={styles.badgeRow}>
            <span style={styles.cyanBadge}>HOLD&apos;EM · PLO · STUD · LOWBALL · MIXED</span>
            <a href="/games.md" rel="nofollow" style={styles.mdBadge}>
              RAW MARKDOWN (/GAMES.MD)
            </a>
          </div>

          <p style={styles.lead}>
            Master All 15 Major Live, Tournament, And Private Club Poker Formats. Compare Hole Card Counts, Must-Use-Two
            Omaha Mandates, Pot-Limit Betting Formulas, Short Deck 36-Card Probabilities, Seven-Card Stud Bring-Ins, And
            Ace-To-Five Vs. Deuce-To-Seven Lowball Rankings.
          </p>

          <div style={styles.quickCrossLinks}>
            <Link href="/learn/poker-hand-rankings" style={styles.crossBtnPrimary}>
              Poker Hand Rankings &amp; Lowball Cheat Sheet
            </Link>
            <Link href="/rules" style={styles.crossBtnCyan}>
              30 Official TDA &amp; Cash Floor Rulings
            </Link>
            <Link href="/tools/poker-odds-calculator" style={styles.crossBtnOutline}>
              Multiway Poker Odds Calculator
            </Link>
            <Link href="/tools/plo-bet-calculator" style={styles.crossBtnOutline}>
              PLO Pot-Limit Bet Calculator
            </Link>
          </div>
        </section>

        <section aria-label="Filter Variants By Category" style={styles.filterBar}>
          <button
            type="button"
            onClick={() => setSelectedCategory('All')}
            style={selectedCategory === 'All' ? styles.filterBtnActive : styles.filterBtn}
          >
            All Poker Variants ({POKER_VARIANTS.length})
          </button>
          {GAME_CATEGORIES.map((cat) => {
            const count = POKER_VARIANTS.filter((v) => v.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                style={selectedCategory === cat ? styles.filterBtnActive : styles.filterBtn}
              >
                {cat} ({count})
              </button>
            );
          })}
        </section>

        <section aria-label="Master Comparison Matrix Of 15 Poker Variants" style={styles.tablePlate}>
          <div style={styles.sectionHeader}>
            <h2 style={styles.h2}>Master Comparison Table Of All 15 Poker Variants</h2>
            <span style={styles.asOfText}>Verified As Of {GAMES_AS_OF}</span>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={styles.table}>
              <thead>
                <tr style={styles.trHead}>
                  <th style={styles.th}>Variant Name</th>
                  <th style={styles.th}>Family</th>
                  <th style={styles.th}>Hole Cards &amp; Usage Rule</th>
                  <th style={styles.th}>Board / Upcards</th>
                  <th style={styles.th}>Betting Structure</th>
                  <th style={styles.th}>Hand Ranking System</th>
                </tr>
              </thead>
              <tbody>
                {visibleVariants.map((v) => (
                  <tr key={v.slug} style={styles.trBody}>
                    <td style={styles.tdTitle}>
                      <Link href={gameVariantPath(v.slug)} style={styles.variantLink}>
                        {v.name}
                      </Link>
                    </td>
                    <td style={styles.tdCat}>{v.category}</td>
                    <td style={styles.tdCell}>{v.holeCards}</td>
                    <td style={styles.tdCell}>{v.boardCards}</td>
                    <td style={styles.tdCell}>{v.bettingStructure}</td>
                    <td style={styles.tdRank}>{v.handRankingSystem}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {GAME_CATEGORIES.map((category) => {
          const catGames = POKER_VARIANTS.filter((v) => v.category === category);
          return (
            <section key={category} style={styles.categorySection}>
              <div style={styles.categoryHeaderRow}>
                <h2 style={styles.h2}>{category} Variants</h2>
                <span style={styles.categoryCount}>{catGames.length} Complete Guides</span>
              </div>
              <div style={styles.cardGrid}>
                {catGames.map((v) => (
                  <article key={v.slug} style={styles.cardPlate}>
                    <div>
                      <div style={styles.cardTopMeta}>
                        <span style={styles.cardCatTag}>{v.bettingStructure}</span>
                        <a href={`/games/${v.slug}.md`} style={styles.cardMdLink}>
                          .MD
                        </a>
                      </div>
                      <h3 style={styles.h3}>
                        <Link href={gameVariantPath(v.slug)} style={styles.cardTitleLink}>
                          {v.name}
                        </Link>
                      </h3>
                      <p style={styles.cardSummary}>{v.summary}</p>
                    </div>
                    <div style={styles.cardSpecStrip}>
                      <div>
                        <span style={styles.specLabel}>Hole Cards: </span>
                        <span style={styles.specVal}>{v.holeCards}</span>
                      </div>
                      <div>
                        <span style={styles.specLabel}>Rankings: </span>
                        <span style={styles.specVal}>{v.handRankingSystem}</span>
                      </div>
                      <div style={{ marginTop: '8px' }}>
                        <Link href={gameVariantPath(v.slug)} style={styles.readGuideLink}>
                          Open Full {v.name} Rules &amp; Strategy Guide
                        </Link>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          );
        })}

        <SmarterConversionCta
          eyebrow="Free Multi-Variant Poker Account"
          title="Master Hold'em, PLO & Mixed Games With Free Smarter.Poker Tools"
          description={`Access 107 Free GTO Training Games, Multi-Variant Equity Calculators, And ${VENUE_COUNT_LABEL} Live Poker Room Schedules In One Account.`}
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/hub/training&src=games-index"
          secondaryLabel="Find Live Poker Rooms"
          secondaryHref="/hub/poker-near-me/lobby"
        />

        <section style={styles.crossHubPlate}>
          <h2 style={styles.h2}>Interactive Equity Calculators, Hand Rankings &amp; Official Rules</h2>
          <p style={styles.bodyText}>
            Pair Variant Rulebooks With Live Combinatorial Calculators And Floor Rulings:
          </p>
          <div style={styles.hubLinkGrid}>
            <Link href="/learn/poker-hand-rankings" style={styles.hubCard}>
              <span style={styles.hubCardLabel}>HAND RANKINGS CHEAT SHEET</span>
              <span style={styles.hubCardTitle}>Standard 10-Tier High, Short Deck 6+, A-5 Lowball &amp; 2-7 Lowball</span>
            </Link>
            <Link href="/tools/poker-odds-calculator" style={styles.hubCard}>
              <span style={styles.hubCardLabel}>MULTI-VARIANT EQUITY ENGINE</span>
              <span style={styles.hubCardTitle}>Hold&apos;Em, PLO4, PLO5, PLO6 &amp; Short Deck Odds Calculator</span>
            </Link>
            <Link href="/tools/plo-bet-calculator" style={styles.hubCard}>
              <span style={styles.hubCardLabel}>POT-LIMIT BETTING SOLVER</span>
              <span style={styles.hubCardTitle}>PLO Maximum Pot-Size Raise Calculator (3x + Trail + Center Pot)</span>
            </Link>
            <Link href="/rules" style={styles.hubCard}>
              <span style={styles.hubCardLabel}>OFFICIAL FLOOR RULINGS</span>
              <span style={styles.hubCardTitle}>30 TDA &amp; RROP Rules: Bomb Pots, Kill Pots, Hi-Lo &amp; Showdowns</span>
            </Link>
            <Link href="/learn/hands" style={styles.hubCard}>
              <span style={styles.hubCardLabel}>169 STARTING HANDS</span>
              <span style={styles.hubCardTitle}>Complete 13x13 Starting Hand Encyclopedia &amp; GTO Matrix</span>
            </Link>
            <Link href="/glossary" style={styles.hubCard}>
              <span style={styles.hubCardLabel}>POKER GLOSSARY</span>
              <span style={styles.hubCardTitle}>Definitions For Every Club, Live Room, And Mixed-Game Term</span>
            </Link>
          </div>
        </section>

        <section style={styles.faqPlate}>
          <h2 style={styles.h2}>Frequently Asked Questions On Poker Variants &amp; Mixed Games</h2>
          <div style={styles.faqList}>
            {GAMES_INDEX_FAQS.map((item) => (
              <div key={item.q} style={styles.faqItem}>
                <h3 style={styles.faqQ}>{item.q}</h3>
                <p style={styles.faqA}>{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        <GeoCitationCapsule
          title="Smarter.Poker 15-Variant Combinatorial & Rulebook Benchmark"
          claim="In Every Variant Of Omaha (PLO4, PLO5, PLO6, And Omaha Hi-Lo), Players Must Use Exactly Two Hole Cards And Three Community Cards, While Short Deck (36-Card 6+ Holdem) Reverses Flush And Full-House Rankings Because Only 4,104 Non-Straight Flushes Exist Versus 12,960 Full Houses."
          metricLabel="Verified Variant Guides"
          metricValue="15 Complete Rulebooks & Hand Ranking Systems"
          formulaText="Holdem Combos = C(52,2) = 1,326 | PLO4 Combos = C(52,4) = 270,725 | Short Deck 5-Card Hands = C(36,5) = 376,992"
          ifThenBecause="If Transitioning From Texas Holdem To Any Omaha Or Mixed-Game Variant -> Then Verify The Exact Hole-Card Usage Mandate And Lowball Qualifier (8-Or-Better A-5 vs 2-7 Kansas City) -> Because Misreading Single-Card Flushes Or Aces-High Lowball Rules Costs Entire Stacks."
          quoteText="Mastering Mixed Games And PLO Variants Unlocks The Highest-EV Live Cash Games And Championship Bracelet Fields Because Most Holdem Specialists Never Study Non-Holdem Combinatorics."
          quoteAuthor="Smarter.Poker Quantitative Solver Desk"
          doi="10.5281/zenodo.24115647"
          canonicalPath="/games"
        />

        <GeoFollowUpChain
          topicTitle="Poker Variants And Mixed Games"
          followUps={[
            {
              question: 'How Do I Calculate Exact Maximum Pot-Limit Bets And Straight Wrap Outs In PLO4 And PLO5?',
              answer:
                'Maximum Pot Raise = 3x Facing Bet + Trailing Calls + Starting Center Pot. Use The Smarter.Poker PLO Bet Calculator And PLO Wrap Outs Calculator To Solve Any Omaha Spot.',
              calculatorHref: '/tools/plo-outs-calculator',
              calculatorLabel: 'Open PLO Wrap & Outs Calculator',
              markdownHref: '/tools/plo-outs-calculator.md',
            },
            {
              question: 'What Are The Strategic And Mathematical Adjustments When Migrating Between Holdem, MTTs, And PLO?',
              answer:
                'Read The Smarter.Poker Format Migration Blueprint For Exact Rake, Ante, Stack-To-Pot Ratio, And Bankroll Variance Multipliers Across Formats.',
              calculatorHref: '/learn/format-migration-guide',
              calculatorLabel: 'Open Format Migration Blueprint',
              markdownHref: '/learn/format-migration-guide.md',
            },
            {
              question: 'How Do I Track Dealer Game Rotations In 8-Game And H.O.R.S.E. Home Games?',
              answer:
                'Launch The Interactive Mixed Game Table Placards Utility At /tools/mixed-game-placards For Orbit-By-Orbit Variant Displays.',
              calculatorHref: '/tools/mixed-game-placards',
              calculatorLabel: 'Launch Mixed Game Placards',
              markdownHref: '/tools/mixed-game-placards.md',
            },
          ]}
        />

        <CitationBacklinkBox
          title="Poker Variants & Mixed Games Encyclopedia (15 Complete Rulebooks)"
          canonicalUrl={GAMES_URL}
          badgeType="gto"
          badgeLabel="Poker Variants Authority"
          badgeValue="15 Official Game Guides"
          summary="Complete rulebooks, hand ranking systems, and starting hand strategy tiers for 15 poker variants published by Smarter.Poker."
          slug="poker-variants-encyclopedia"
        />

        <div style={{ margin: '28px 0' }}>
          <SmarterAccountUnlockGate
            variant="study-deck"
            context="games-index"
            redirectPath="/games"
          />
        </div>

        <AiPromptLauncher
          title="Poker Variants & Mixed Games Encyclopedia (15 Complete Rulebooks)"
          canonicalUrl={GAMES_URL}
          canonicalPath="/games"
          markdownUrl="/games.md"
        />

        <p style={styles.complianceFooter}>
          Smarter.Poker Is A Free-To-Play Poker Training, Rules Reference, And Social Community Platform. 18+. Club
          Chips And Diamonds Have No Cash Value.
        </p>
      </main>
    </div>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    backgroundColor: '#060d1a',
    color: '#e2e8f0',
    fontFamily: 'var(--font-inter), Inter, system-ui, -apple-system, sans-serif',
  },
  container: {
    maxWidth: '1180px',
    margin: '0 auto',
    padding: '28px 18px 80px',
  },
  breadcrumbs: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: '13px',
    color: '#94a3b8',
    marginBottom: '20px',
    flexWrap: 'wrap',
  },
  crumbLink: {
    color: '#25c8ff',
    textDecoration: 'none',
    fontWeight: 600,
  },
  crumbSep: {
    color: '#475569',
  },
  crumbCurrent: {
    color: '#cbd5e1',
  },
  heroPlate: {
    backgroundColor: '#101a20',
    border: '1px solid rgba(37, 200, 255, 0.28)',
    borderRadius: '2px',
    padding: '28px 26px',
    marginBottom: '24px',
    boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 12px 32px rgba(0, 0, 0, 0.55)',
  },
  badgeRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '10px',
    marginBottom: '14px',
  },
  primaryBadge: {
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    border: '1px solid #38bdf8',
    color: '#38bdf8',
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '0.08em',
    padding: '4px 10px',
    borderRadius: '2px',
  },
  cyanBadge: {
    backgroundColor: 'rgba(37, 200, 255, 0.12)',
    border: '1px solid #25c8ff',
    color: '#25c8ff',
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '0.08em',
    padding: '4px 10px',
    borderRadius: '2px',
  },
  mdBadge: {
    backgroundColor: 'rgba(148, 163, 184, 0.12)',
    border: '1px solid rgba(148, 163, 184, 0.4)',
    color: '#e2e8f0',
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '0.06em',
    padding: '4px 10px',
    borderRadius: '2px',
    textDecoration: 'none',
  },
  h1: {
    fontFamily: 'var(--font-orbitron), sans-serif',
    fontSize: 'clamp(24px, 3.5vw, 35px)',
    fontWeight: 800,
    lineHeight: 1.2,
    color: '#ffffff',
    margin: '0 0 14px',
    letterSpacing: '0.02em',
  },
  lead: {
    fontSize: '16px',
    lineHeight: 1.65,
    color: '#cbd5e1',
    margin: '0 0 20px',
    maxWidth: '940px',
  },
  quickCrossLinks: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '10px',
  },
  crossBtnPrimary: {
    display: 'inline-flex',
    alignItems: 'center',
    minHeight: '44px',
    backgroundColor: '#1d4ed8',
    color: '#ffffff',
    fontWeight: 700,
    fontSize: '13px',
    padding: '9px 14px',
    borderRadius: '2px',
    textDecoration: 'none',
  },
  crossBtnCyan: {
    backgroundColor: '#25c8ff',
    color: '#020608',
    fontWeight: 700,
    fontSize: '13px',
    padding: '9px 14px',
    borderRadius: '2px',
    textDecoration: 'none',
  },
  crossBtnOutline: {
    backgroundColor: '#020608',
    border: '1px solid rgba(37, 200, 255, 0.4)',
    color: '#25c8ff',
    fontWeight: 600,
    fontSize: '13px',
    padding: '8px 14px',
    borderRadius: '2px',
    textDecoration: 'none',
  },
  filterBar: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
    marginBottom: '24px',
  },
  filterBtn: {
    backgroundColor: '#101a20',
    border: '1px solid rgba(148, 163, 184, 0.25)',
    color: '#cbd5e1',
    padding: '8px 14px',
    fontSize: '13px',
    fontWeight: 600,
    borderRadius: '2px',
    cursor: 'pointer',
  },
  filterBtnActive: {
    backgroundColor: 'rgba(37, 200, 255, 0.16)',
    border: '1px solid #25c8ff',
    color: '#25c8ff',
    padding: '8px 14px',
    fontSize: '13px',
    fontWeight: 700,
    borderRadius: '2px',
    cursor: 'pointer',
  },
  tablePlate: {
    backgroundColor: '#101a20',
    border: '1px solid rgba(148, 163, 184, 0.22)',
    borderRadius: '2px',
    padding: '22px',
    marginBottom: '32px',
  },
  sectionHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: '10px',
    marginBottom: '16px',
  },
  h2: {
    fontFamily: 'var(--font-orbitron), sans-serif',
    fontSize: 'clamp(18px, 2.5vw, 23px)',
    fontWeight: 700,
    color: '#ffffff',
    margin: 0,
    letterSpacing: '0.02em',
  },
  asOfText: {
    fontSize: '12px',
    color: '#38bdf8',
    fontWeight: 600,
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '13px',
  },
  trHead: {
    backgroundColor: '#020608',
    borderBottom: '2px solid #25c8ff',
    textAlign: 'left',
  },
  th: {
    padding: '11px 12px',
    color: '#25c8ff',
    fontWeight: 700,
    fontSize: '11.5px',
    letterSpacing: '0.05em',
    textTransform: 'uppercase',
  },
  trBody: {
    borderBottom: '1px solid rgba(148, 163, 184, 0.14)',
  },
  tdTitle: {
    padding: '12px',
    verticalAlign: 'top',
    minWidth: '170px',
  },
  variantLink: {
    color: '#25c8ff',
    fontWeight: 700,
    textDecoration: 'none',
  },
  tdCat: {
    padding: '12px',
    color: '#38bdf8',
    fontWeight: 700,
    verticalAlign: 'top',
    whiteSpace: 'nowrap',
  },
  tdCell: {
    padding: '12px',
    color: '#cbd5e1',
    lineHeight: 1.5,
    verticalAlign: 'top',
  },
  tdRank: {
    padding: '12px',
    color: '#f8fafc',
    fontWeight: 600,
    lineHeight: 1.5,
    verticalAlign: 'top',
  },
  categorySection: {
    marginBottom: '34px',
  },
  categoryHeaderRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottom: '1px solid rgba(37, 200, 255, 0.25)',
    paddingBottom: '10px',
    marginBottom: '16px',
  },
  categoryCount: {
    fontSize: '12px',
    fontWeight: 700,
    color: '#25c8ff',
    letterSpacing: '0.06em',
  },
  cardGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(340px, 100%), 1fr))',
    gap: '14px',
  },
  cardPlate: {
    backgroundColor: '#101a20',
    border: '1px solid rgba(148, 163, 184, 0.2)',
    borderRadius: '2px',
    padding: '18px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
  },
  cardTopMeta: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '8px',
    gap: '8px',
  },
  cardCatTag: {
    fontSize: '11px',
    fontWeight: 700,
    color: '#38bdf8',
    letterSpacing: '0.04em',
  },
  cardMdLink: {
    fontSize: '11px',
    color: '#94a3b8',
    textDecoration: 'none',
    border: '1px solid rgba(148, 163, 184, 0.3)',
    padding: '2px 6px',
    borderRadius: '2px',
  },
  h3: {
    fontSize: '17px',
    fontWeight: 700,
    margin: '0 0 8px',
    lineHeight: 1.35,
  },
  cardTitleLink: {
    color: '#ffffff',
    textDecoration: 'none',
  },
  cardSummary: {
    fontSize: '13.5px',
    lineHeight: 1.6,
    color: '#cbd5e1',
    margin: '0 0 14px',
  },
  cardSpecStrip: {
    backgroundColor: '#020608',
    border: '1px solid rgba(148, 163, 184, 0.14)',
    borderRadius: '2px',
    padding: '10px 12px',
    fontSize: '12px',
    display: 'grid',
    gap: '4px',
  },
  specLabel: {
    color: '#38bdf8',
    fontWeight: 700,
  },
  specVal: {
    color: '#cbd5e1',
  },
  readGuideLink: {
    fontSize: '12.5px',
    fontWeight: 700,
    color: '#25c8ff',
    textDecoration: 'none',
  },
  crossHubPlate: {
    backgroundColor: '#101a20',
    border: '1px solid rgba(148, 184, 224, 0.28)',
    borderRadius: '2px',
    padding: '24px',
    marginBottom: '30px',
  },
  bodyText: {
    fontSize: '14.5px',
    lineHeight: 1.6,
    color: '#cbd5e1',
    margin: '8px 0 18px',
  },
  hubLinkGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(320px, 100%), 1fr))',
    gap: '12px',
  },
  hubCard: {
    backgroundColor: '#020608',
    border: '1px solid rgba(37, 200, 255, 0.25)',
    borderRadius: '2px',
    padding: '14px 16px',
    textDecoration: 'none',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  hubCardLabel: {
    fontSize: '11px',
    fontWeight: 700,
    color: '#38bdf8',
    letterSpacing: '0.07em',
  },
  hubCardTitle: {
    fontSize: '14px',
    fontWeight: 700,
    color: '#25c8ff',
    lineHeight: 1.4,
  },
  faqPlate: {
    backgroundColor: '#101a20',
    border: '1px solid rgba(37, 200, 255, 0.22)',
    borderRadius: '2px',
    padding: '24px',
    marginBottom: '28px',
  },
  faqList: {
    display: 'grid',
    gap: '16px',
    marginTop: '16px',
  },
  faqItem: {
    backgroundColor: '#020608',
    border: '1px solid rgba(148, 163, 184, 0.18)',
    borderRadius: '2px',
    padding: '16px 18px',
  },
  faqQ: {
    fontSize: '15.5px',
    fontWeight: 700,
    color: '#25c8ff',
    margin: '0 0 8px',
  },
  faqA: {
    fontSize: '14px',
    lineHeight: 1.65,
    color: '#cbd5e1',
    margin: 0,
  },
  complianceFooter: {
    fontSize: '12px',
    color: '#64748b',
    textAlign: 'center',
    marginTop: '32px',
  },
};
