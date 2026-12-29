import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import { buildGrowthToolJsonLd } from '../../src/lib/growth/pokerLeadEngine.mjs';

const CAMPUS_FAQS = [
  {
    question: 'How Does The Semester League Points Formula Balance Small And Large Turnouts?',
    answer: 'Points Follow 100 * Sqrt(Field / Finish), Rewarding Deep Runs In Large Student Or Corporate Turnouts Without Allowing One Huge Night To Lock Out Consistency.',
  },
  {
    question: 'Why Does The Weeknight Turbo Schedule Target 2.5 Hours?',
    answer: 'A 2.5-Hour Structure With 15-Minute Levels Wraps Up Cleanly Before 10:30 PM For Weeknight Campus Meetings And After-Work Team Events.',
  },
];

const PAGE_DESC =
  'University Poker Club, Alumni Chapter, And Corporate Team Night Suite: Semester Points Leaderboard Formula Calculator, 2.5-Hour Weeknight Turbo Clock, And Online Tables.';

const CampusLeagueStartClient = dynamic(
  () => import('../../src/components/growth/clients/CampusLeagueStartClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', background: '#070b14', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
            Campus Poker Clubs &amp; Corporate Team Night Suite
          </h1>
        </div>
      </main>
    ),
  }
);

export default function StartCampusLeaguePage() {
  const jsonLd = useMemo(
    () =>
      buildGrowthToolJsonLd({
        name: 'Campus & Corporate Poker League Planner | Smarter.Poker',
        description: PAGE_DESC,
        canonicalPath: '/start/campus-league',
        faqs: CAMPUS_FAQS,
      }),
    []
  );

  return (
    <div style={{ background: '#070b14', color: '#f8fafc', minHeight: '100vh' }}>
      <Head>
        <title>Campus &amp; Corporate Poker Nights | Smarter.Poker</title>
        <meta name="description" content={PAGE_DESC} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href="https://smarter.poker/start/campus-league" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </Head>
      <CampusLeagueStartClient />
      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={CAMPUS_FAQS} />
      </div>
    </div>
  );
}
