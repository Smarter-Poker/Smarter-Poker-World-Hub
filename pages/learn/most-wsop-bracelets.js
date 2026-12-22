/**
 * MOST WSOP BRACELETS OF ALL TIME (/learn/most-wsop-bracelets)
 * ============================================================================
 * Authoritative World Series Of Poker bracelet leaderboard & historical guide
 * part of the Smarter.Poker Best Poker Players cluster.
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
import { PLAYER_GUIDES } from '../../src/content/learn/playerGuides.mjs';

const PAGE_PATH = '/learn/most-wsop-bracelets';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;
const PUBLISHED_DATE = '2026-12-11';

const BRACELET_LEADERS = PLAYER_GUIDES['most-wsop-bracelets'].rows;
const FAQS = PLAYER_GUIDES['most-wsop-bracelets'].faqs;

export default function MostWsopBraceletsPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${PAGE_URL}#article`,
        headline: 'Most WSOP Bracelets Of All Time: Complete World Series Of Poker Leaders',
        description: 'See Who Has The Most WSOP Bracelets Of All Time From Phil Hellmuth (17) And Phil Ivey (11) To Daniel Negreanu And Erik Seidel On Smarter.Poker.',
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
        name: 'All-Time WSOP Bracelet Leaders',
        numberOfItems: BRACELET_LEADERS.length,
        itemListElement: BRACELET_LEADERS.map((p) => ({
          '@type': 'ListItem',
          position: p.rank,
          name: `${p.name} (${p.bracelets} Bracelets)`,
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
          { '@type': 'ListItem', position: 4, name: 'Most WSOP Bracelets', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }}>
      <SEOHead
        title="Most WSOP Bracelets Of All Time"
        description="Who Has The Most WSOP Bracelets Of All Time? Full Leaderboard From Phil Hellmuth (17) And Phil Ivey (11) To Erik Seidel, Doyle Brunson, And Daniel Negreanu."
        canonical={PAGE_PATH}
        ogImage="/api/og/tool-card?tool=learn&title=Most+WSOP+Bracelets+Of+All+Time&subtitle=Phil+Hellmuth+17+%7C+Phil+Ivey+11+%7C+Brunson%2C+Chan+%26+Seidel+10&badge=WSOP+Records"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/learn/best-poker-players-of-all-time" style={{ color: '#38bdf8' }}>Best Poker Players</Link>
          {' / '}
          <span>Most WSOP Bracelets</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
            World Series Of Poker Records
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            Most WSOP Bracelets Of All Time
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>
            Winning A Single World Series Of Poker Gold Bracelet Defines A Career. Only Ten Legends In Poker History Have Captured Seven Or More Bracelets Across Decades Of Live And Mixed-Game Competition.
          </p>
        </header>

        <SmarterScheduleAlertBar
          variant="learn"
          label="Most WSOP Bracelets"
          redirectPath={PAGE_PATH}
        />

        <section aria-labelledby="wsop-list-heading" style={{ marginBottom: 28 }}>
          <h2 id="wsop-list-heading" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>
            Top 10 WSOP Bracelet Winners In History
          </h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {BRACELET_LEADERS.map((p) => (
              <article key={p.rank} style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 20, color: '#f8fafc' }}>
                    #{p.rank}. {p.name} ({p.bracelets} Bracelets)
                  </h3>
                  <span style={{ fontSize: 13, color: '#38bdf8' }}>Span: {p.era}</span>
                </div>
                <p style={{ margin: '8px 0 8px', fontSize: 15, lineHeight: 1.55, color: '#cbd5e1' }}>{p.note}</p>
                {p.slug ? (
                  <Link href={`/hub/video-library/players/${p.slug}`} style={{ fontSize: 14, fontWeight: 600, color: '#38bdf8' }}>
                    Watch {p.name} Verified Poker Videos
                  </Link>
                ) : null}
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="wsop-faq-heading" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="wsop-faq-heading" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>WSOP Bracelet FAQ</h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section aria-label="Best Poker Players Cluster" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Explore The Complete Poker Legends Series</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li><Link href="/learn/best-poker-players-of-all-time" style={{ color: '#38bdf8' }}>Best Poker Players Of All Time (Overall Top 10)</Link></li>
            <li><Link href="/learn/best-cash-game-poker-players" style={{ color: '#38bdf8' }}>Best Cash Game Poker Players Of All Time</Link></li>
            <li><Link href="/learn/best-tournament-poker-players" style={{ color: '#38bdf8' }}>Best Tournament Poker Players Of All Time</Link></li>
            <li><Link href="/poker-series/2027/wsop-2027-schedule" style={{ color: '#38bdf8' }}>2027 WSOP Schedule &amp; Event Planner</Link></li>
            <li><Link href="/hub/poker-academy" style={{ color: '#38bdf8' }}>Train Free In The Zero-To-Hero Poker Academy</Link></li>
          </ul>
        </section>

        <AcademyPublicEntryBanner />
        <div style={{ marginTop: 20 }}>
          <SmarterAccountUnlockGate variant="video-drill" context="learn-most-wsop-bracelets" redirectPath={PAGE_PATH} />
        </div>
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher
            title="Most WSOP Bracelets Of All Time"
            canonicalUrl={PAGE_URL}
            markdownUrl={`${PAGE_URL}.md`}
          />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="Most WSOP Bracelets Of All Time"
            canonicalUrl={PAGE_URL}
            badgeType="research"
            badgeLabel="WSOP Bracelet Leaders"
            badgeValue="All-Time Top 10"
            summary="Complete World Series of Poker bracelet leaderboard from Phil Hellmuth (17) and Phil Ivey (11) to Doyle Brunson, Johnny Chan, Erik Seidel, and Daniel Negreanu."
            publishedYear="2026"
            slug="most-wsop-bracelets"
          />
        </div>
      </main>
    </div>
  );
}

export async function getStaticProps() {
  return { props: {} };
}
