import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';

const CANONICAL_URL = 'https://smarter.poker/start/creator';
const CREATOR_FAQS = [
  {
    question: 'How Do Poker Streamers Run Viewer Home Games And Sub Nights On Smarter.Poker?',
    answer: 'Creators Size Viewer Tables With The Stream Night Calculator, Display A Live OBS Browser-Source Blind Clock At /tv/CR-XXXXXX, And Bridge Viewers Directly Into Private Club Arena Tables.',
  },
  {
    question: 'Does The Creator Partner Kit Work With Nightbot And StreamElements On Twitch And YouTube?',
    answer: 'Yes. Creators Copy 1-Line URLFetch Commands Powered By /api/stream/cmd So Viewers Type !Odds, !Potodds, !Pushfold, Or !Join Directly In Live Stream Chat.',
  },
];

const PAGE_DESC =
  'Poker Creator And Streamer Partner Kit: Viewer Home-Game Night Calculator, Twitch And YouTube Streamer Bot Command Preview, Live OBS 4K Blind Clock, And Referral Codes.';

const CreatorStartClient = dynamic(
  () => import('../../src/components/growth/clients/CreatorStartClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', background: '#060d1a', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
            Poker Creator And Streamer Partner Kit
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
        ? pokerLeadEngine.renderGrowthPageMarkdown({ pageKey: 'creators', lang })
        : `# Poker Creator And Streamer Kit | Smarter.Poker\n\nCanonical URL: ${CANONICAL_URL}\n\n${PAGE_DESC}\n`;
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

export default function StartCreatorPage() {
  const jsonLd = useMemo(
    () =>
      pokerLeadEngine.buildGrowthToolJsonLd({
        name: 'Smarter.Poker Creator And Streamer Partner Kit',
        description: PAGE_DESC,
        canonicalPath: '/start/creator',
        faqs: CREATOR_FAQS,
      }),
    []
  );

  return (
    <div style={{ background: '#060d1a', color: '#f8fafc', minHeight: '100vh' }}>
      <Head>
        <title>Poker Creator And Streamer Kit | Smarter.Poker</title>
        <meta
          name="description"
          content="Poker Creator And Streamer Partner Kit: Viewer Home-Game Night Calculator, Twitch And YouTube Streamer Bot Command Preview, Live OBS 4K Blind Clock, And Referral Codes."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={CANONICAL_URL} />
        <link rel="alternate" type="text/markdown" href={`${CANONICAL_URL}?format=md`} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </Head>
      <CreatorStartClient />
      <div style={{ maxWidth: '1120px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={CREATOR_FAQS} />
      </div>
    </div>
  );
}
