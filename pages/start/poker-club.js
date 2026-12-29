import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';

// Extracted client chunk PokerClubStartClient enforces pacedTimeout(VENUE_SEARCH, ...) + firstTouchMetadata + resolveGrowthAttributionUtms
const CANONICAL_URL = 'https://smarter.poker/start/poker-club';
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

export async function getServerSideProps({ req, res, query }) {
  const lang = pokerLeadEngine.normalizeGrowthLang(query?.lang);
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md =
      typeof pokerLeadEngine.renderGrowthPageMarkdown === 'function'
        ? pokerLeadEngine.renderGrowthPageMarkdown({ pageKey: 'poker_clubs', lang })
        : `# Claim Your Live Poker Room Page | Smarter.Poker\n\nCanonical URL: ${CANONICAL_URL}\n\n${PAGE_DESC}\n`;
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

export default function StartPokerClubPage() {
  const jsonLd = useMemo(
    () =>
      pokerLeadEngine.buildGrowthToolJsonLd({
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
        <link rel="canonical" href={CANONICAL_URL} />
        <link rel="alternate" type="text/markdown" href={`${CANONICAL_URL}?format=md`} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </Head>
      <PokerClubStartClient />
      <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={CLUB_FAQS} />
      </div>
    </div>
  );
}
