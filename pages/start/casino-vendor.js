import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import { buildGrowthToolJsonLd } from '../../src/lib/growth/pokerLeadEngine.mjs';

const VENDOR_FAQS = [
  {
    question: 'Can Casino Event Rental Companies Print Their Own Brand On Every Table QR Tent?',
    answer: 'Yes. Enter Your Company Name To Print Co-Branded Multi-Table QR Tent Packets Linking Guests To Your Live Projector Clock And Waitlist.',
  },
  {
    question: 'How Many Chip Cases And Dealers Should We Staff For Multi-Table Casino Nights?',
    answer: 'Our Fleet Calculator Sizes Tables, Dealers, Alternates, And 1,000-Chip Carrier Cases Automatically From 1 To 40 Active Tables.',
  },
];

const PAGE_DESC =
  'Multi-Table Fleet Calculator, Dealer And Chip Case Planner, Co-Branded QR Table-Tents, And Event Tournament Clock Suite For Casino Rentals And Bar Poker Leagues.';

const CasinoVendorStartClient = dynamic(
  () => import('../../src/components/growth/clients/CasinoVendorStartClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', background: '#070b14', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
            Casino Party Rental &amp; Event Fleet Tournament Suite
          </h1>
        </div>
      </main>
    ),
  }
);

export default function StartCasinoVendorPage() {
  const jsonLd = useMemo(
    () =>
      buildGrowthToolJsonLd({
        name: 'Casino Party & Bar League Fleet Clock Suite | Smarter.Poker',
        description: PAGE_DESC,
        canonicalPath: '/start/casino-vendor',
        faqs: VENDOR_FAQS,
      }),
    []
  );

  return (
    <div style={{ background: '#070b14', color: '#f8fafc', minHeight: '100vh' }}>
      <Head>
        <title>Casino Party &amp; Bar League Clock | Smarter.Poker</title>
        <meta name="description" content={PAGE_DESC} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href="https://smarter.poker/start/casino-vendor" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </Head>
      <CasinoVendorStartClient />
      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={VENDOR_FAQS} />
      </div>
    </div>
  );
}
