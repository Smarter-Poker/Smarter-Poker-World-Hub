import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import { buildGrowthToolJsonLd } from '../../src/lib/growth/pokerLeadEngine.mjs';

// Extracted client chunk PokerClubStartClient enforces pacedTimeout(VENUE_SEARCH, ...) + firstTouchMetadata + resolveGrowthAttributionUtms
const CLUB_FAQS = [
  {
    question: 'How Are Local Poker Room Player Demand Signals Counted?',
    answer: 'Smarter.Poker Aggregates Opted-In Local Player Searches, Waitlist Requests, And Nearby Tournament Schedule Checks In Your Metro Area.',
  },
  {
    question: 'What Does Claiming My Poker Room Listing Unlock?',
    answer: 'Claiming Connects Your Floor Manager Contact To Your Listed Directory Profile, Printable Floor QR Table-Tents, A Personalized Club Commander Floor Sandbox, And A 15-Minute Founder Demo.',
  },
];

const PAGE_DESC =
  'View Live Local Player Demand Signals In Your Area, Claim Your Listed Poker Room Directory Page, Preview Your Personalized Club Commander Floor Sandbox, And Book A 15-Minute Demo.';

const PokerClubStartClient = dynamic(
  () => import('../../src/components/growth/clients/PokerClubStartClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', background: '#060d1a', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1080px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
            Claim Your Listed Poker Room And See Local Player Demand
          </h1>
        </div>
      </main>
    ),
  }
);

export default function StartPokerClubPage() {
  const jsonLd = useMemo(
    () =>
      buildGrowthToolJsonLd({
        name: 'Smarter.Poker Room Directory Claim & Club Commander Floor Sandbox',
        description: PAGE_DESC,
        canonicalPath: '/start/poker-club',
        faqs: CLUB_FAQS,
      }),
    []
  );

  return (
    <div style={{ background: '#060d1a', color: '#f8fafc', minHeight: '100vh' }}>
      <Head>
        <title>Claim Your Live Poker Room Page | Smarter.Poker</title>
        <meta
          name="description"
          content="View Live Local Player Demand Signals In Your Area, Claim Your Listed Poker Room Directory Page, Preview Your Personalized Club Commander Floor Sandbox, And Book A 15-Minute Demo."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href="https://smarter.poker/start/poker-club" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </Head>
      <PokerClubStartClient />
      <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={CLUB_FAQS} />
      </div>
    </div>
  );
}
