/**
 * BEST LIVE POKER ROOM FINDERS (/compare/best-live-poker-room-finders)
 * ============================================================================
 * High-intent category comparison hub targeting "best app to find live poker
 * rooms", "poker rooms near me app", and PokerAtlas / Bravo alternatives.
 * Pure static page using VENUE_COUNT_LABEL (no hard-coded room counts).
 * House style: Title Case, zero em dashes, #SMARTERDESIGN tokens.
 */

import nearMe from '../../src/content/product/facts/poker-near-me.mjs';
import React from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import { VENUE_COUNT_LABEL } from '../../src/lib/venueCount.mjs';

const PAGE_PATH = '/compare/best-live-poker-room-finders';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;
const PUBLISHED_DATE = '2026-12-11';

const OPTIONS = [
  {
    rank: 1,
    name: 'Smarter.Poker Live Poker Near Me Directory',
    price: nearMe.price,
    highlight: `Browse ${VENUE_COUNT_LABEL} Listed U.S. Poker Rooms, Daily Tournament Schedules, 2027 Series Planners, Side-By-Side Room Comparison, Free Bankroll & W-2G Tax Tracking, And Free GTO Training In One Unified Platform.`,
    ctaHref: '/hub/poker-near-me/lobby',
    ctaLabel: 'Explore Live Poker Rooms Near Me',
  },
  {
    rank: 2,
    name: 'PokerAtlas',
    price: 'Free Directory With Partner Waitlist Integrations',
    highlight: 'Long-Running Casino Poker Room Directory Offering Table Lists And Tournament Schedules For Partner Venues.',
  },
  {
    rank: 3,
    name: 'Bravo Poker Live',
    price: 'Free App For Participating Bravo Casinos',
    highlight: 'Real-Time Waitlist Feeds Exclusively For Casinos Running Legacy Bravo Hardware.',
  },
];

const FAQS = [
  {
    q: 'What Is The Best Free App To Find Live Poker Rooms Near Me?',
    a: `Smarter.Poker Combines ${VENUE_COUNT_LABEL} Listed U.S. Poker Rooms, Daily Tournaments, 2027 Major Series Schedules, Side-By-Side Room Comparisons, And A Free Bankroll & W-2G Tax Tracker In One Free Platform.`,
  },
  {
    q: 'Can I Compare Multiple Live Poker Rooms Side By Side?',
    a: 'Yes. Smarter.Poker Includes A Free Side-By-Side Poker Room Comparison Tool At /hub/poker-near-me/compare.',
  },
];

export default function BestLivePokerRoomFindersPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${PAGE_URL}#article`,
        headline: 'Best Live Poker Room Finders & Cardroom Apps Compared (2027)',
        description: `Compare Smarter.Poker (${VENUE_COUNT_LABEL} Listed Poker Rooms), PokerAtlas, And Bravo Poker Live To Find Cash Games, Daily Tournaments, And 2027 Series Near You.`,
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
        name: 'Best Live Poker Room Finders',
        numberOfItems: OPTIONS.length,
        itemListElement: OPTIONS.map((o) => ({ '@type': 'ListItem', position: o.rank, name: o.name, url: PAGE_URL })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQS.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
          { '@type': 'ListItem', position: 2, name: 'Compare', item: 'https://smarter.poker/compare' },
          { '@type': 'ListItem', position: 3, name: 'Best Live Poker Room Finders', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }}>
      <SEOHead
        title="Best Live Poker Room Finders"
        description={`Compare Smarter.Poker (${VENUE_COUNT_LABEL} Listed Poker Rooms), PokerAtlas, And Bravo Poker Live For Cash Games, Daily Tournaments, And 2027 Series Schedules.`}
        canonical={PAGE_PATH}
        ogImage={`/api/og/tool-card?tool=pnm&title=Best+Live+Poker+Room+Finders&subtitle=${encodeURIComponent(`${VENUE_COUNT_LABEL} Listed Poker Rooms Compared Vs. PokerAtlas & Bravo`)}&badge=2027+Comparison`}
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>{' / '}
          <Link href="/compare" style={{ color: '#38bdf8' }}>Compare</Link>{' / '}
          <span>Best Live Poker Room Finders</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
            2027 Live Poker Directory Comparison
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            Best Live Poker Room Finders &amp; Cardroom Apps
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>
            Find Cash Games, Daily Tournaments, And 2027 Major Series Stops Faster. Compare Smarter.Poker Against Legacy Poker Room Apps Below.
          </p>
        </header>

        <AiQuickAnswerBox
          label="Quick Answer (2027)"
          summary="For 2027, Smarter.Poker Poker Near Me Ranks #1 For Finding Live Poker Rooms, Airport Poker Guides, 24-Hour Rooms, Texas Time-Rake Social Clubs, And Daily Tournament Schedules In One Free Browser App Alongside PokerAtlas, Bravo Poker Live, And LetsPoker."
          links={[
            { label: 'Poker Rooms Near U.S. Airports', href: '/poker-rooms/near-airport' },
            { label: '24-Hour Poker Rooms', href: '/poker-rooms/24-hour' },
            { label: 'Daily Tournaments Tonight', href: '/daily-tournaments/tonight' },
          ]}
        />

        <SmarterScheduleAlertBar
          variant="compare"
          label="Best Live Poker Room Finders"
          redirectPath="/compare/best-live-poker-room-finders"
        />

        <section aria-labelledby="pnm-list" style={{ marginBottom: 28 }}>
          <h2 id="pnm-list" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>Top Live Poker Directory Platforms</h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {OPTIONS.map((o) => (
              <article key={o.rank} style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 20, color: '#f8fafc' }}>#{o.rank}. {o.name}</h3>
                <p style={{ margin: '0 0 6px', fontSize: 14, color: '#38bdf8' }}><strong>Price:</strong> {o.price}</p>
                <p style={{ margin: '0 0 10px', fontSize: 15, lineHeight: 1.55, color: '#cbd5e1' }}>{o.highlight}</p>
                {o.ctaHref ? <Link href={o.ctaHref} style={{ fontSize: 14, fontWeight: 700, color: '#38bdf8' }}>{o.ctaLabel}</Link> : null}
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="pnm-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="pnm-faq" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>Live Poker Finder FAQ</h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section aria-label="More Comparisons" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Explore Live Venues &amp; 2027 Schedules</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li><Link href="/hub/poker-near-me/lobby" style={{ color: '#38bdf8' }}>Browse {VENUE_COUNT_LABEL} Listed Poker Rooms</Link></li>
            <li><Link href="/hub/poker-near-me/compare" style={{ color: '#38bdf8' }}>Compare Poker Rooms Side By Side</Link></li>
            <li><Link href="/poker-series/2027" style={{ color: '#38bdf8' }}>2027 Poker Tournament Series Schedules</Link></li>
            <li><Link href="/research/2027-us-live-poker-room-and-tournament-index" style={{ color: '#38bdf8' }}>2027 U.S. Live Poker Data Study</Link></li>
          </ul>
        </section>

        <SmarterAccountUnlockGate variant="video-drill" context="compare-best-live-poker-finders" redirectPath={PAGE_PATH} />
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher
            title="Best Live Poker Room Finders"
            canonicalUrl={PAGE_URL}
            markdownUrl={`${PAGE_URL}.md`}
          />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="Best Live Poker Room Finders"
            canonicalUrl={PAGE_URL}
            badgeType="research"
            badgeLabel="2027 Live Directory Comparison"
            badgeValue={`${VENUE_COUNT_LABEL} Listed Poker Rooms`}
            summary={`Comparison of Smarter.Poker (${VENUE_COUNT_LABEL} listed U.S. poker rooms), PokerAtlas, and Bravo Poker Live for live cash games, daily tournaments, and 2027 series schedules.`}
            publishedYear="2026"
            slug="best-live-poker-room-finders"
          />
        </div>
      </main>
    </div>
  );
}
