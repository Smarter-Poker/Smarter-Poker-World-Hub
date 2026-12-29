import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import { buildGrowthToolJsonLd } from '../../src/lib/growth/pokerLeadEngine.mjs';

const PLAY_ONLINE_FAQS = [
  {
    question: 'How Does The 3-Hand NLH And PLO EV Spot Quiz Work?',
    answer: 'Each Hand Presents A Real Preflop Or Postflop Tournament And Cash Game Decision With Instant Solver-Backed EV Explanations.',
  },
  {
    question: 'How Do Daily Freeroll Passes Work On Smarter.Poker?',
    answer: 'Completing Step 1 Unlocks Free-Entry Daily Freeroll Schedules And Play-Credit Online Table Invites With Friends.',
  },
];

const PAGE_DESC =
  'Take The 3-Hand NLH And PLO EV Spot Quiz, Unlock Free Daily Freeroll Schedules, And Practice With Play-Credit Online Club Tables On Smarter.Poker.';

const PlayOnlineStartClient = dynamic(
  () => import('../../src/components/growth/clients/PlayOnlineStartClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', background: '#070b14', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
            3-Hand NLH &amp; PLO EV Spot Quiz &amp; Daily Freeroll Pass
          </h1>
        </div>
      </main>
    ),
  }
);

export default function StartPlayOnlinePage() {
  const jsonLd = useMemo(
    () =>
      buildGrowthToolJsonLd({
        name: 'Smarter.Poker 3-Hand NLH & PLO EV Spot Quiz',
        description: PAGE_DESC,
        canonicalPath: '/start/play-online',
        faqs: PLAY_ONLINE_FAQS,
      }),
    []
  );

  return (
    <div style={{ background: '#070b14', color: '#f8fafc', minHeight: '100vh' }}>
      <Head>
        <title>3-Hand EV Quiz &amp; Free Daily Freerolls | Smarter.Poker</title>
        <meta name="description" content={PAGE_DESC} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href="https://smarter.poker/start/play-online" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </Head>
      <PlayOnlineStartClient />
      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={PLAY_ONLINE_FAQS} />
      </div>
    </div>
  );
}
