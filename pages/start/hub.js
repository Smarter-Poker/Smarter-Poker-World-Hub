import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';

const CANONICAL_URL = 'https://smarter.poker/start/hub';
const PAGE_DESC =
  'No-Cost Poker Organizer Hub Across 8 Suites: Home Games, Poker Room Claims, Charity Galas, Free Bar Leagues, Online EV Quizzes, Casino Vendors, Campus Clubs, And Creators.';

const START_HUB_FAQS = [
  {
    question: 'Are Smarter.Poker Tournament Clocks And QR Table-Tents Free For Hosts, Streamers, And Nonprofits?',
    answer: 'Yes. Home Game Hosts, Charity Fundraiser Chairs, Bar Leagues, Creators, And Campus Organizers Run Live TV Blind Clocks And Print QR Table-Tents At No Cost.',
  },
  {
    question: 'Do Players Need To Download An App To Scan A Table QR Code?',
    answer: 'No App Download Is Needed. Scanning Opens The Synchronized Mobile Pocket Blind Clock And Seat Check-In Directly In Any Smartphone Browser Or SMS App.',
  },
];

const StartHubClient = dynamic(
  () => import('../../src/components/growth/clients/StartHubClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', padding: '32px 0' }}>
        <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
          Run Better Poker Nights, Charity Events, And Private Tables
        </h1>
      </main>
    ),
  }
);

export async function getServerSideProps({ req, res, query }) {
  const initialLang = pokerLeadEngine.normalizeGrowthLang(query?.lang);
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md =
      typeof pokerLeadEngine.renderGrowthPageMarkdown === 'function'
        ? pokerLeadEngine.renderGrowthPageMarkdown({ pageKey: 'hub', lang: initialLang })
        : `# Poker Organizer And Host Hub | Smarter.Poker\n\nCanonical URL: ${CANONICAL_URL}\n\n${PAGE_DESC}\n`;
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
  return { props: { initialLang } };
}

export default function StartHubPage({ initialLang = 'en' }) {
  const jsonLd = useMemo(
    () =>
      pokerLeadEngine.buildGrowthToolJsonLd({
        name: 'Smarter.Poker 8-Vertical Organizer, Club, Charity & Creator Hub',
        description: PAGE_DESC,
        canonicalPath: '/start/hub',
        faqs: START_HUB_FAQS,
      }),
    []
  );

  return (
    <div style={{ minHeight: '100vh', background: '#060d1a', color: '#f8fafc', fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", padding: '20px 16px 64px' }}>
      <Head>
        <title>Poker Organizer And Host Hub | Smarter.Poker</title>
        <meta
          name="description"
          content="No-Cost Poker Organizer Hub Across 8 Suites: Home Games, Poker Room Claims, Charity Galas, Free Bar Leagues, Online EV Quizzes, Casino Vendors, Campus Clubs, And Creators."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={CANONICAL_URL} />
        <link rel="alternate" type="text/markdown" href={`${CANONICAL_URL}?format=md`} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </Head>

      <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
        <StartHubClient initialLang={initialLang} />
        <div style={{ marginTop: '28px' }}>
          <FaqSection faqs={START_HUB_FAQS} />
        </div>
      </div>
    </div>
  );
}
