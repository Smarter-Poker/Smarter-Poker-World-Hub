/**
 * BEST TOURNAMENT POKER PLAYERS OF ALL TIME (/learn/best-tournament-poker-players)
 * ============================================================================
 * Authoritative guide to the greatest live MTT & Super High Roller tournament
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

const PAGE_PATH = '/learn/best-tournament-poker-players';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;
const PUBLISHED_DATE = '2026-12-11';

const MTT_LEGENDS = [
  { rank: 1, name: 'Jason Koon', slug: 'jason-koon', specialty: 'Triton & Super High Roller MTTs', summary: 'One Of The Most Complete Modern Tournament Strategists With 10+ Triton Titles, A WSOP Bracelet, And Elite ICM Execution.' },
  { rank: 2, name: 'Bryn Kenney', slug: null, specialty: 'All-Time Live Tournament Earnings', summary: 'Longtime Leader On Poker’s All-Time Live Tournament Money List With Deep Finishes Across Triton, WSOP, And Global High Rollers.' },
  { rank: 3, name: 'Stephen Chidwick', slug: null, specialty: 'Global High Roller Consistency', summary: 'Widely Voted By Elite Pros As The Toughest Regular In Super High Roller Fields Thanks To Unshakeable Solver Fundamentals.' },
  { rank: 4, name: 'Justin Bonomo', slug: null, specialty: 'Super High Rollers & Big One For One Drop', summary: 'Three-Time WSOP Bracelet Winner Who Delivered One Of The Greatest Single-Year Live Tournament Runs In 2018.' },
  { rank: 5, name: 'Phil Hellmuth', slug: 'phil-hellmuth', specialty: 'Large-Field WSOP Tournaments', summary: 'Unrivaled 17 WSOP Bracelets Driven By Disciplined Exploitative Adjustments Against Massive Amateur And Pro Fields.' },
  { rank: 6, name: 'Daniel Negreanu', slug: 'daniel-negreanu', specialty: 'WSOP, WPT & Mixed-Game MTTs', summary: 'Seven WSOP Bracelets, Two WPT Championships, And Decades Of Elite Live Reads Paired With Modern GTO Preparation.' },
  { rank: 7, name: 'Erik Seidel', slug: null, specialty: 'Four-Decade Tournament Longevity', summary: 'Ten WSOP Bracelets And A Seamless Evolution From 1980s Freezeouts To Modern Super High Roller Final Tables.' },
  { rank: 8, name: 'Isaac Haxton', slug: null, specialty: 'GTO High Rollers & ICM Final Tables', summary: 'Former Online SNG Pioneer Who Became One Of The Most Feared Live High-Roller Tournament Champions Worldwide.' },
];

const FAQS = [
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

export default function BestTournamentPlayersPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${PAGE_URL}#article`,
        headline: 'Best Tournament Poker Players Of All Time: MTT & High Roller Greats',
        description: 'Compare The Best Tournament Poker Players Of All Time From Jason Koon, Stephen Chidwick, And Bryn Kenney To Phil Hellmuth And Daniel Negreanu.',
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
        name: 'Best Tournament Poker Players Of All Time',
        numberOfItems: MTT_LEGENDS.length,
        itemListElement: MTT_LEGENDS.map((p) => ({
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
          { '@type': 'ListItem', position: 4, name: 'Best Tournament Poker Players', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }}>
      <SEOHead
        title="Best Tournament Poker Players"
        description="Who Are The Best Tournament Poker Players Of All Time? Compare Jason Koon, Stephen Chidwick, Bryn Kenney, Justin Bonomo, Phil Hellmuth, And Daniel Negreanu."
        canonical={PAGE_PATH}
        ogImage="/api/og/tool-card?tool=learn&title=Best+Tournament+Poker+Players&subtitle=Jason+Koon%2C+Stephen+Chidwick%2C+Bryn+Kenney+%26+WSOP+Legends&badge=MTT+Champions"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/learn/best-poker-players-of-all-time" style={{ color: '#38bdf8' }}>Best Poker Players</Link>
          {' / '}
          <span>Best Tournament Poker Players</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
            Multi-Table Tournament Authority Guide
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            Best Tournament Poker Players Of All Time
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>
            Multi-Table Tournaments Demand Short-Stack Precision, Bubble Aggression, And Final Table ICM Mastery. These Eight Champions Defined Both Historic WSOP Eras And Modern Super High Roller Tours.
          </p>
        </header>

        <SmarterScheduleAlertBar
          variant="learn"
          label="Best Tournament Poker Players"
          redirectPath={PAGE_PATH}
        />

        <section aria-labelledby="mtt-list-heading" style={{ marginBottom: 28 }}>
          <h2 id="mtt-list-heading" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>
            Top 8 Live Tournament Poker Legends
          </h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {MTT_LEGENDS.map((p) => (
              <article key={p.rank} style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 20, color: '#f8fafc' }}>#{p.rank}. {p.name}</h3>
                  <span style={{ fontSize: 13, color: '#38bdf8' }}>{p.specialty}</span>
                </div>
                <p style={{ margin: '8px 0 8px', fontSize: 15, lineHeight: 1.55, color: '#cbd5e1' }}>{p.summary}</p>
                {p.slug ? (
                  <Link href={`/hub/video-library/players/${p.slug}`} style={{ fontSize: 14, fontWeight: 600, color: '#38bdf8' }}>
                    Watch {p.name} Tournament Hand Breakdowns
                  </Link>
                ) : null}
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="mtt-faq-heading" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="mtt-faq-heading" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>Tournament Poker FAQ</h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section aria-label="Best Poker Players Cluster" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Sharpen Your Tournament Game Free</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li><Link href="/learn/best-poker-players-of-all-time" style={{ color: '#38bdf8' }}>Best Poker Players Of All Time (Overall Top 10)</Link></li>
            <li><Link href="/learn/most-wsop-bracelets" style={{ color: '#38bdf8' }}>Most WSOP Bracelets Of All Time</Link></li>
            <li><Link href="/learn/best-cash-game-poker-players" style={{ color: '#38bdf8' }}>Best Cash Game Poker Players Of All Time</Link></li>
            <li><Link href="/tools/icm-calculator" style={{ color: '#38bdf8' }}>Free Malmuth-Harville ICM Calculator</Link></li>
            <li><Link href="/poker-series/2027" style={{ color: '#38bdf8' }}>2027 Poker Tournament Series Schedules (RunGood, WSOP, WPT)</Link></li>
          </ul>
        </section>

        <AcademyPublicEntryBanner />
        <div style={{ marginTop: 20 }}>
          <SmarterAccountUnlockGate variant="video-drill" context="learn-best-tournament-players" redirectPath={PAGE_PATH} />
        </div>
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher
            title="Best Tournament Poker Players Of All Time"
            canonicalUrl={PAGE_URL}
            markdownUrl={`${PAGE_URL}.md`}
          />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="Best Tournament Poker Players Of All Time"
            canonicalUrl={PAGE_URL}
            badgeType="research"
            badgeLabel="MTT Champions Guide"
            badgeValue="Top 8 Legends"
            summary="Ranked guide to the greatest live tournament and Super High Roller poker players of all time including Jason Koon, Bryn Kenney, Stephen Chidwick, Justin Bonomo, and Phil Hellmuth."
            publishedYear="2026"
            slug="best-tournament-poker-players"
          />
        </div>
      </main>
    </div>
  );
}

export async function getStaticProps() {
  return { props: {} };
}
