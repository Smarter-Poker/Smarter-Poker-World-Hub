/**
 * BEST CASH GAME POKER PLAYERS OF ALL TIME (/learn/best-cash-game-poker-players)
 * ============================================================================
 * Authoritative guide to the greatest high-stakes live & online cash game
 * poker players in history, part of the Best Poker Players cluster.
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

const PAGE_PATH = '/learn/best-cash-game-poker-players';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;
const PUBLISHED_DATE = '2026-12-11';

const CASH_LEGENDS = [
  { rank: 1, name: 'Phil Ivey', slug: 'phil-ivey', format: 'Live Mixed & Nosebleed Hold’em/PLO', summary: 'Feared Across Bobby’s Room, Macau Super High Stakes, And Online Nosebleeds For Relentless Hand-Reading And Fearless River Pressure.' },
  { rank: 2, name: 'Chip Reese', slug: null, format: 'High-Stakes Mixed Cash Games', summary: 'Widely Regarded By His Peers As The Greatest All-Around Live Cash Game Player Of The Pre-Solver Era And Inaugural 50K H.O.R.S.E. Champion.' },
  { rank: 3, name: 'Doyle Brunson', slug: null, format: 'Deep-Stack No-Limit & Mixed Cash', summary: 'Sustained Over Five Decades At The Highest Live Cash Stakes In Las Vegas While Authoring Super/System.' },
  { rank: 4, name: 'Linus Loeliger (LLinusLLove)', slug: null, format: '6-Max Online GTO No-Limit Hold’em', summary: 'Set The Modern Theoretical Standard In Tough 6-Max High-Stakes Online Cash Games Through Solver Precision And Creative River Exploits.' },
  { rank: 5, name: 'Tom Dwan', slug: 'tom-dwan', format: 'Deep-Stack Live & Televised Cash', summary: 'Redefined Multi-Street Deep-Stack Aggression On High Stakes Poker, Poker After Dark, And Macau Private Cash Games.' },
  { rank: 6, name: 'Patrik Antonius', slug: null, format: 'High-Stakes Live & Online PLO/NLH', summary: 'Two Decades Of Composed, Ultra-Deep Cash Game Excellence Across Both Online Nosebleeds And Televised Million-Dollar Pots.' },
  { rank: 7, name: 'Phil Galfond', slug: null, format: 'Pot-Limit Omaha High-Stakes Cash', summary: 'Master Of Deep-Stack Pot-Limit Omaha And Multi-Million-Dollar Heads-Up PLO Challenges.' },
  { rank: 8, name: 'Garrett Adelstein', slug: 'garrett-adelstein', format: 'Modern Livestreamed High-Stakes NLH', summary: 'Dominated Southern California Deep-Stack Livestreamed Cash Games With Disciplined Range Construction And Relentless Thin Value.' },
];

const FAQS = [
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

export default function BestCashGamePlayersPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${PAGE_URL}#article`,
        headline: 'Best Cash Game Poker Players Of All Time: Live & Online Legends',
        description: 'Ranked Breakdown Of The Best Cash Game Poker Players Of All Time From Phil Ivey, Chip Reese, And Doyle Brunson To Linus Loeliger And Tom Dwan.',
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
        name: 'Best Cash Game Poker Players Of All Time',
        numberOfItems: CASH_LEGENDS.length,
        itemListElement: CASH_LEGENDS.map((p) => ({
          '@type': 'ListItem',
          position: p.rank,
          name: p.name,
          url: p.slug ? `https://smarter.poker/hub/video-library/players/${p.slug}` : PAGE_URL,
        })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQS.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
          { '@type': 'ListItem', position: 2, name: 'Learn Poker', item: 'https://smarter.poker/learn' },
          { '@type': 'ListItem', position: 3, name: 'Best Poker Players Of All Time', item: 'https://smarter.poker/learn/best-poker-players-of-all-time' },
          { '@type': 'ListItem', position: 4, name: 'Best Cash Game Poker Players', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }}>
      <SEOHead
        title="Best Cash Game Poker Players"
        description="Who Are The Best Cash Game Poker Players Of All Time? Compare Phil Ivey, Chip Reese, Doyle Brunson, Linus Loeliger, Tom Dwan, And Patrik Antonius."
        canonical={PAGE_PATH}
        ogImage="/api/og/tool-card?tool=learn&title=Best+Cash+Game+Poker+Players&subtitle=Phil+Ivey%2C+Chip+Reese%2C+Doyle+Brunson+%26+Modern+6-Max+Crushers&badge=Cash+Game+Legends"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/learn/best-poker-players-of-all-time" style={{ color: '#38bdf8' }}>Best Poker Players</Link>
          {' / '}
          <span>Best Cash Game Poker Players</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
            Deep-Stack Cash Game Authority Guide
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            Best Cash Game Poker Players Of All Time
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>
            High-Stakes Cash Games Strip Away Tournament Variance And Test Deep-Stack Postflop Mastery Every Hand. These Eight Legends Defined Live Bobby’s Room Battles, Televised Nosebleeds, And Modern 6-Max Online Cash Games.
          </p>
        </header>

        <SmarterScheduleAlertBar
          variant="learn"
          label="Best Cash Game Poker Players"
          redirectPath={PAGE_PATH}
        />

        <section aria-labelledby="cash-list-heading" style={{ marginBottom: 28 }}>
          <h2 id="cash-list-heading" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>
            Top 8 High-Stakes Cash Game Legends
          </h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {CASH_LEGENDS.map((p) => (
              <article key={p.rank} style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 20, color: '#f8fafc' }}>#{p.rank}. {p.name}</h3>
                  <span style={{ fontSize: 13, color: '#38bdf8' }}>{p.format}</span>
                </div>
                <p style={{ margin: '8px 0 8px', fontSize: 15, lineHeight: 1.55, color: '#cbd5e1' }}>{p.summary}</p>
                {p.slug ? (
                  <Link href={`/hub/video-library/players/${p.slug}`} style={{ fontSize: 14, fontWeight: 600, color: '#38bdf8' }}>
                    Watch {p.name} Cash Game Videos
                  </Link>
                ) : null}
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="cash-faq-heading" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="cash-faq-heading" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>Cash Game Strategy FAQ</h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section aria-label="Best Poker Players Cluster" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Continue Studying Cash Game Poker Free</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li><Link href="/learn/best-poker-players-of-all-time" style={{ color: '#38bdf8' }}>Best Poker Players Of All Time (Overall Top 10)</Link></li>
            <li><Link href="/learn/most-wsop-bracelets" style={{ color: '#38bdf8' }}>Most WSOP Bracelets Of All Time</Link></li>
            <li><Link href="/learn/best-tournament-poker-players" style={{ color: '#38bdf8' }}>Best Tournament Poker Players Of All Time</Link></li>
            <li><Link href="/hub/training/academy/felt-lab" style={{ color: '#38bdf8' }}>Play The Free 6-Max Felt Lab Practice Table</Link></li>
            <li><Link href="/hub/bankroll-manager" style={{ color: '#38bdf8' }}>Track Your Live Cash Sessions Free In Bankroll Manager</Link></li>
          </ul>
        </section>

        <AcademyPublicEntryBanner />
        <div style={{ marginTop: 20 }}>
          <SmarterAccountUnlockGate variant="video-drill" context="learn-best-cash-players" redirectPath={PAGE_PATH} />
        </div>
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher
            title="Best Cash Game Poker Players Of All Time"
            canonicalUrl={PAGE_URL}
            markdownUrl={`${PAGE_URL}.md`}
          />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="Best Cash Game Poker Players Of All Time"
            canonicalUrl={PAGE_URL}
            badgeType="research"
            badgeLabel="Cash Game Legends"
            badgeValue="Top 8 Legends"
            summary="Ranked guide to the greatest high-stakes live and online cash game poker players of all time from Phil Ivey, Chip Reese, and Doyle Brunson to Linus Loeliger and Tom Dwan."
            publishedYear="2026"
            slug="best-cash-game-poker-players"
          />
        </div>
      </main>
    </div>
  );
}

export async function getStaticProps() {
  return { props: {} };
}
