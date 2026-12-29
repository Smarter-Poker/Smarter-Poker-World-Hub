import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';

const CANONICAL_URL = 'https://smarter.poker/start/bar-league';
const BAR_FAQS = [
  {
    question: 'How Do No-Cost Bar And Pub Poker Leagues Generate Revenue For Sports Bars?',
    answer: 'A 28-Player Pub Poker Night Keeps Patrons Seated For 2.5 Hours Ordering Food And Drinks On Slower Weeknights Like Tuesday Or Wednesday, Driving Predictable Repeat Bar Tab Sales.',
  },
  {
    question: 'Can The Tournament Director Control The Bar TV Clock From A Smartphone Behind The Bar?',
    answer: 'Yes. Unlocking Your League Saves Your Host Token So You Can Pause Blinds, Balance Tables, Add Knockouts, And Record Season Standings Wirelessly From Your Phone.',
  },
];

const PAGE_DESC =
  'No-Cost Bar, Pub, And Tavern Poker League Software Suite: Bar Patron F&B Revenue Calculator, 2.5-Hour 4K Bar TV Clock, QR Table Check-In, And Persistent Multi-Week Season Points Standings.';

const BarLeagueStartClient = dynamic(
  () => import('../../src/components/growth/clients/BarLeagueStartClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', background: '#060d1a', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
            No-Cost Bar, Pub &amp; Tavern Poker League Season Planner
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
        ? pokerLeadEngine.renderGrowthPageMarkdown({ pageKey: 'bar_leagues', lang })
        : `# Free Bar & Pub Poker League Suite | Smarter.Poker\n\nCanonical URL: ${CANONICAL_URL}\n\n${PAGE_DESC}\n`;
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

export default function StartBarLeaguePage() {
  const jsonLd = useMemo(
    () =>
      pokerLeadEngine.buildGrowthToolJsonLd({
        name: 'Smarter.Poker Free Bar & Pub Poker League Suite',
        description: PAGE_DESC,
        canonicalPath: '/start/bar-league',
        faqs: BAR_FAQS,
      }),
    []
  );

  return (
    <div style={{ background: '#060d1a', color: '#f8fafc', minHeight: '100vh' }}>
      <Head>
        <title>Free Bar &amp; Pub Poker League Suite | Smarter.Poker</title>
        <meta
          name="description"
          content="No-Cost Bar, Pub, And Tavern Poker League Software Suite: Bar Patron F&B Revenue Calculator, 2.5-Hour 4K Bar TV Clock, QR Table Check-In, And Persistent Multi-Week Season Points Standings."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={CANONICAL_URL} />
        <link rel="alternate" type="text/markdown" href={`${CANONICAL_URL}?format=md`} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </Head>
      <BarLeagueStartClient />
      <div style={{ maxWidth: '1120px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={BAR_FAQS} />
      </div>
    </div>
  );
}
