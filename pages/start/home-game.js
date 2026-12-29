import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import { buildGrowthToolJsonLd } from '../../src/lib/growth/pokerLeadEngine.mjs';

const HOME_GAME_FAQS = [
  {
    question: 'Does The Home Game TV Blind Clock Keep Running If Basement Wi-Fi Drops?',
    answer: 'Yes. Active Blind Levels, Remaining Seconds, And Seat Rosters Persist Locally In Your Browser And Re-Sync Automatically Over Realtime When Connection Returns.',
  },
  {
    question: 'How Do Players Join The Table Waitlist Without Downloading An App?',
    answer: 'Players Scan Your Printed QR Table-Tent To Claim A Seat On Their Smartphone Browser Or Send A 1.5-Second Pre-Filled JOIN Text Message.',
  },
];

const PAGE_DESC =
  'Free Home Poker Chip Stack Calculator, Offline-Ready 4K TV Blind Clock, Cash-Game Bomb-Pot Timer, Multi-Table Seat Draw, And QR Table-Tent Generator.';

const HomeGameStartClient = dynamic(
  () => import('../../src/components/growth/clients/HomeGameStartClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', background: '#070b14', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
            Home Poker Chip Calculator &amp; Live TV Blind Clock
          </h1>
        </div>
      </main>
    ),
  }
);

export default function StartHomeGamePage() {
  const jsonLd = useMemo(
    () =>
      buildGrowthToolJsonLd({
        name: 'Smarter.Poker Home Game Chip Calculator & Live TV Blind Clock',
        description: PAGE_DESC,
        canonicalPath: '/start/home-game',
        faqs: HOME_GAME_FAQS,
      }),
    []
  );

  return (
    <div style={{ background: '#070b14', color: '#f8fafc', minHeight: '100vh' }}>
      <Head>
        <title>Home Poker Chip Calculator &amp; Live TV Blind Clock | Smarter.Poker</title>
        <meta name="description" content={PAGE_DESC} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href="https://smarter.poker/start/home-game" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </Head>
      <HomeGameStartClient />
      <div style={{ maxWidth: '1120px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={HOME_GAME_FAQS} />
      </div>
    </div>
  );
}
