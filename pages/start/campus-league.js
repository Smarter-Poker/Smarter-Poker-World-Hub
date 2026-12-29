import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';

const CANONICAL_URL = 'https://smarter.poker/start/campus-league';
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
      <main style={{ minHeight: '60vh', background: '#060d1a', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
            Campus Poker Clubs &amp; Corporate Team Night Suite
          </h1>
        </div>
      </main>
    ),
  }
);

export async function getServerSideProps({ req, res, query }) {
  const lang = pokerLeadEngine.normalizeGrowthLang(query?.lang);
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md =
      typeof pokerLeadEngine.renderGrowthPageMarkdown === 'function'
        ? pokerLeadEngine.renderGrowthPageMarkdown({ pageKey: 'college_corporate', lang })
        : `# Campus & Corporate Poker Nights | Smarter.Poker\n\nCanonical URL: ${CANONICAL_URL}\n\n${PAGE_DESC}\n`;
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<${CANONICAL_URL}>; rel="canonical"`);
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }

  if (res) res.setHeader('Vary', 'Accept');
  return { props: {} };
}

export default function StartCampusLeaguePage() {
  const jsonLd = useMemo(
    () =>
      pokerLeadEngine.buildGrowthToolJsonLd({
        name: 'Campus & Corporate Poker League Planner | Smarter.Poker',
        description: PAGE_DESC,
        canonicalPath: '/start/campus-league',
        faqs: CAMPUS_FAQS,
      }),
    []
  );

  return (
    <div style={{ background: '#060d1a', color: '#f8fafc', minHeight: '100vh' }}>
      <Head>
        <title>Campus &amp; Corporate Poker Nights | Smarter.Poker</title>
        <meta
          name="description"
          content="University Poker Club, Alumni Chapter, And Corporate Team Night Suite: Semester Points Leaderboard Formula Calculator, 2.5-Hour Weeknight Turbo Clock, And Online Tables."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={CANONICAL_URL} />
        <link rel="alternate" type="text/markdown" href={`${CANONICAL_URL}?format=md`} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </Head>
      <CampusLeagueStartClient />
      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={CAMPUS_FAQS} />
      </div>
    </div>
  );
}
