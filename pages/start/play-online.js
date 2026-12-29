import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';

const CANONICAL_URL = 'https://smarter.poker/start/play-online';
const PLAY_ONLINE_FAQS = [
  {
    question: 'How Does The 3-Hand NLH And PLO EV Spot Quiz Work?',
    answer: 'Each Hand Presents A Real Preflop Or Postflop Tournament And Cash Game Decision With Instant Solver-Backed EV Explanations.',
  },
  {
    question: 'How Do Daily Freeroll Passes Work On Smarter.Poker?',
    answer: 'Completing Step 1 Unlocks No-Cost Daily Freeroll Schedules And Play-Credit Online Table Invites With Friends.',
  },
];

const PAGE_DESC =
  'Take The 3-Hand NLH And PLO EV Spot Quiz, Unlock No-Cost Daily Freeroll Schedules, And Practice With Play-Credit Online Club Tables On Smarter.Poker.';

const PlayOnlineStartClient = dynamic(
  () => import('../../src/components/growth/clients/PlayOnlineStartClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', background: '#060d1a', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
            3-Hand NLH &amp; PLO EV Spot Quiz &amp; Daily Freeroll Pass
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
        ? pokerLeadEngine.renderGrowthPageMarkdown({ pageKey: 'online_players', lang })
        : `# 3-Hand EV Quiz & Daily Freerolls | Smarter.Poker\n\nCanonical URL: ${CANONICAL_URL}\n\n${PAGE_DESC}\n`;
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

export default function StartPlayOnlinePage() {
  const jsonLd = useMemo(
    () =>
      pokerLeadEngine.buildGrowthToolJsonLd({
        name: 'Smarter.Poker 3-Hand NLH & PLO EV Spot Quiz',
        description: PAGE_DESC,
        canonicalPath: '/start/play-online',
        faqs: PLAY_ONLINE_FAQS,
      }),
    []
  );

  return (
    <div style={{ background: '#060d1a', color: '#f8fafc', minHeight: '100vh' }}>
      <Head>
        <title>3-Hand EV Quiz &amp; Daily Freerolls | Smarter.Poker</title>
        <meta
          name="description"
          content="Take The 3-Hand NLH And PLO EV Spot Quiz, Unlock No-Cost Daily Freeroll Schedules, And Practice With Play-Credit Online Club Tables On Smarter.Poker."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={CANONICAL_URL} />
        <link rel="alternate" type="text/markdown" href={`${CANONICAL_URL}?format=md`} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </Head>
      <PlayOnlineStartClient />
      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={PLAY_ONLINE_FAQS} />
      </div>
    </div>
  );
}
