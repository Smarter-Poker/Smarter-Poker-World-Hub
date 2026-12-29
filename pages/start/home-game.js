import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';

const CANONICAL_URL = 'https://smarter.poker/start/home-game';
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
  'No-Cost Home Poker Chip Stack Calculator, Offline-Ready 4K TV Blind Clock, Cash-Game Bomb-Pot Timer, Multi-Table Seat Draw, And QR Table-Tent Generator.';

const HomeGameStartClient = dynamic(
  () => import('../../src/components/growth/clients/HomeGameStartClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', background: '#060d1a', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
            Home Poker Chip Calculator &amp; Live TV Blind Clock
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
        ? pokerLeadEngine.renderGrowthPageMarkdown({ pageKey: 'home_games', lang })
        : `# Home Game Chip & TV Blind Clock | Smarter.Poker\n\nCanonical URL: ${CANONICAL_URL}\n\n${PAGE_DESC}\n`;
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

export default function StartHomeGamePage() {
  const jsonLd = useMemo(
    () =>
      pokerLeadEngine.buildGrowthToolJsonLd({
        name: 'Smarter.Poker Home Game Chip Calculator & Live TV Blind Clock',
        description: PAGE_DESC,
        canonicalPath: '/start/home-game',
        faqs: HOME_GAME_FAQS,
      }),
    []
  );

  return (
    <div style={{ background: '#060d1a', color: '#f8fafc', minHeight: '100vh' }}>
      <Head>
        <title>Home Game Chip &amp; TV Blind Clock | Smarter.Poker</title>
        <meta
          name="description"
          content="No-Cost Home Poker Chip Stack Calculator, Offline-Ready 4K TV Blind Clock, Cash-Game Bomb-Pot Timer, Multi-Table Seat Draw, And QR Table-Tent Generator."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={CANONICAL_URL} />
        <link rel="alternate" type="text/markdown" href={`${CANONICAL_URL}?format=md`} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </Head>
      <HomeGameStartClient />
      <div style={{ maxWidth: '1120px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={HOME_GAME_FAQS} />
      </div>
    </div>
  );
}
