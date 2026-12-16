/**
 * BEST POKER PLAYERS OF ALL TIME (/learn/best-poker-players-of-all-time)
 * ============================================================================
 * Authoritative editorial guide answering "Who Is The Best Poker Player Of All
 * Time?" and "Great Poker Players" with tournament resumes, cash-game mastery,
 * mixed-game versatility, and direct links to verified video breakdowns and
 * free Smarter.Poker Academy study modules.
 *
 * House style: Title Case, zero em dashes, #SMARTERDESIGN tokens.
 */

import React from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import AcademyPublicEntryBanner from '../../src/components/training/academy/AcademyPublicEntryBanner';

const PAGE_PATH = '/learn/best-poker-players-of-all-time';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;
const PUBLISHED_DATE = '2026-12-11';

const GREATEST_PLAYERS = [
  {
    rank: 1,
    name: 'Phil Ivey',
    slug: 'phil-ivey',
    specialty: 'All-Around Cash, Mixed Games & Tournaments',
    accolades: '11 WSOP Bracelets, Poker Hall Of Fame, Legendary High-Stakes Mixed & No-Limit Cash Record',
    whyGreat: 'Widely Regarded As The Most Complete Player In Poker History, Excelling Equally In High-Stakes Live Cash Games, Mixed Games, And Major Tournament Fields.',
  },
  {
    rank: 2,
    name: 'Phil Hellmuth',
    slug: 'phil-hellmuth',
    specialty: 'No-Limit Hold’em Tournaments',
    accolades: '17 WSOP Bracelets (All-Time Record), 1989 WSOP Main Event Champion, Poker Hall Of Fame',
    whyGreat: 'Unmatched Longevity And Exploitative Reading Ability In Large-Field No-Limit Hold’em Tournaments Across Four Decades.',
  },
  {
    rank: 3,
    name: 'Daniel Negreanu',
    slug: 'daniel-negreanu',
    specialty: 'Tournaments & Mixed Games',
    accolades: '7 WSOP Bracelets, 2 WPT Titles, 2x WSOP Player Of The Year, Poker Hall Of Fame',
    whyGreat: 'Combined Elite Live Hand-Reading With Modern GTO Study To Stay Competitive Against Every New Generation Of High-Roller Regulars.',
  },
  {
    rank: 4,
    name: 'Doyle Brunson',
    slug: null,
    specialty: 'High-Stakes Cash & Legacy Hold’em',
    accolades: '10 WSOP Bracelets, Back-To-Back WSOP Main Event Champion (1976-1977), Author Of Super/System',
    whyGreat: 'Godfather Of Modern Texas Hold’em Who Defined Aggressive Big-Bet Poker And Competed At The Highest Live Cash Stakes For Over 50 Years.',
  },
  {
    rank: 5,
    name: 'Erik Seidel',
    slug: null,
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

const FAQ_ENTRIES = [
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
    q: 'How Can Beginners Study The Same Concepts Top Poker Pros Use?',
    a: 'Start Free In The Smarter.Poker Zero-To-Hero Poker Academy For Rules, Hand Rankings, Position, And Pot Odds, Then Watch Verified Pro Hand Breakdowns In The Video Library.',
  },
];

export default function BestPokerPlayersPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${PAGE_URL}#article`,
        headline: 'Who Is The Best Poker Player Of All Time? Top 10 Great Poker Players',
        description: 'Compare The 10 Greatest Poker Players Of All Time Across WSOP Bracelets, High-Stakes Cash Games, Mixed-Game Mastery, And Modern GTO Era Performance.',
        url: PAGE_URL,
        mainEntityOfPage: { '@type': 'WebPage', '@id': PAGE_URL },
        inLanguage: 'en-US',
        datePublished: PUBLISHED_DATE,
        dateModified: PUBLISHED_DATE,
        author: { '@id': 'https://smarter.poker/#organization' },
        publisher: { '@id': 'https://smarter.poker/#organization' },
      },
      {
        '@type': 'ItemList',
        name: 'Top 10 Greatest Poker Players Of All Time',
        numberOfItems: GREATEST_PLAYERS.length,
        itemListElement: GREATEST_PLAYERS.map((p) => ({
          '@type': 'ListItem',
          position: p.rank,
          name: p.name,
          url: p.slug ? `https://smarter.poker/hub/video-library/players/${p.slug}` : PAGE_URL,
        })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQ_ENTRIES.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
          { '@type': 'ListItem', position: 2, name: 'Learn Poker', item: 'https://smarter.poker/learn' },
          { '@type': 'ListItem', position: 3, name: 'Best Poker Players Of All Time', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }}>
      <SEOHead
        title="Best Poker Players Of All Time"
        description="Who Is The Best Poker Player Of All Time? Compare Phil Ivey, Phil Hellmuth, Daniel Negreanu, Doyle Brunson, And Modern GTO Legends Free On Smarter.Poker."
        canonical={PAGE_PATH}
        ogImage="/api/og/tool-card?tool=learn&title=Best+Poker+Players+Of+All+Time&subtitle=Phil+Ivey%2C+Phil+Hellmuth%2C+Daniel+Negreanu+%26+Modern+Legends&badge=Hall+Of+Fame+Guide"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/learn" style={{ color: '#38bdf8' }}>Learn Poker</Link>
          {' / '}
          <span>Best Poker Players Of All Time</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
            Poker History &amp; Strategy Authority Guide
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            Who Is The Best Poker Player Of All Time?
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>
            Debating The Greatest Poker Players Of All Time Means Comparing Four Distinct Disciplines: All-Around Cash Game Dominance, WSOP Tournament Longevity, Mixed-Game Mastery, And Modern Solver-Era High Rollers. Below Is Our Ranked Breakdown Of The 10 Legends Who Defined The Game, With Direct Links To Watch Their Verified Hand Breakdowns.
          </p>
        </header>

        <SmarterScheduleAlertBar
          variant="learn"
          label="Best Poker Players Of All Time"
          redirectPath="/learn/best-poker-players-of-all-time"
        />

        <section aria-labelledby="top-10-heading" style={{ marginBottom: 28 }}>
          <h2 id="top-10-heading" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>
            Top 10 Great Poker Players Ranked By Career Impact
          </h2>
          <div style={{ display: 'grid', gap: 14 }}>
            {GREATEST_PLAYERS.map((player) => (
              <article
                key={player.rank}
                style={{
                  background: '#0a1a2b',
                  border: '1px solid rgba(148,184,224,0.24)',
                  padding: 18,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 20, color: '#f8fafc' }}>
                    #{player.rank}. {player.name}
                  </h3>
                  <span style={{ fontSize: 13, color: '#38bdf8' }}>{player.specialty}</span>
                </div>
                <p style={{ margin: '8px 0 6px', fontSize: 14, color: '#94a3b8' }}>
                  <strong>Key Resume:</strong> {player.accolades}
                </p>
                <p style={{ margin: '0 0 10px', fontSize: 15, lineHeight: 1.55, color: '#cbd5e1' }}>
                  {player.whyGreat}
                </p>
                {player.slug ? (
                  <Link
                    href={`/hub/video-library/players/${player.slug}`}
                    style={{ fontSize: 14, fontWeight: 600, color: '#38bdf8' }}
                  >
                    Watch Verified {player.name} Poker Videos &amp; Hand Breakdowns
                  </Link>
                ) : null}
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="faq-heading" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="faq-heading" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>
            Frequently Asked Questions About Great Poker Players
          </h2>
          {FAQ_ENTRIES.map((item) => (
            <div key={item.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{item.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{item.a}</p>
            </div>
          ))}
        </section>

        <section aria-label="Next Study Steps" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Study Like The Pros Free On Smarter.Poker</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li><Link href="/learn/most-wsop-bracelets" style={{ color: '#38bdf8' }}>Most WSOP Bracelets Of All Time (Complete Leaderboard)</Link></li>
            <li><Link href="/learn/best-cash-game-poker-players" style={{ color: '#38bdf8' }}>Best Cash Game Poker Players Of All Time</Link></li>
            <li><Link href="/learn/best-tournament-poker-players" style={{ color: '#38bdf8' }}>Best Tournament Poker Players Of All Time</Link></li>
            <li><Link href="/hub/video-library/players" style={{ color: '#38bdf8' }}>Browse All Pro Poker Player Video Profiles</Link></li>
            <li><Link href="/hub/poker-academy" style={{ color: '#38bdf8' }}>Zero-To-Hero Poker Academy (100% Free Interactive Course)</Link></li>
            <li><Link href="/hub/poker-academy/lessons" style={{ color: '#38bdf8' }}>How To Play Poker: 20 Free Beginner Lessons</Link></li>
            <li><Link href="/tools/poker-odds-calculator" style={{ color: '#38bdf8' }}>Free Multiway Poker Odds &amp; Equity Calculator</Link></li>
            <li><Link href="/poker-series/2027" style={{ color: '#38bdf8' }}>2027 Poker Tournament Series Schedules (RunGood, WSOP, WPT)</Link></li>
          </ul>
        </section>

        <AcademyPublicEntryBanner />
        <div style={{ marginTop: 20 }}>
          <SmarterAccountUnlockGate
            variant="video-drill"
            context="learn-best-poker-players"
            redirectPath={PAGE_PATH}
          />
        </div>
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher
            title="Best Poker Players Of All Time"
            canonicalUrl={PAGE_URL}
            markdownUrl={`${PAGE_URL}.md`}
          />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="Best Poker Players Of All Time"
            canonicalUrl={PAGE_URL}
            badgeType="research"
            badgeLabel="Poker History Guide"
            badgeValue="Top 10 Legends"
            summary="Ranked breakdown of the 10 greatest poker players of all time across cash games, WSOP bracelets, mixed games, and modern solver-era high rollers."
            publishedYear="2026"
            slug="best-poker-players-of-all-time"
          />
        </div>
      </main>
    </div>
  );
}

export async function getStaticProps() {
  return { props: {} };
}
