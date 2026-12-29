import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';

const CANONICAL_URL = 'https://smarter.poker/start/charity-poker';
const CHARITY_FAQS = [
  {
    question: 'Can Our Nonprofit Switch Between Cash Prize Split Mode And Donated Prize-In-Kind Mode?',
    answer: 'Yes. Toggle Non-Cash Donated Prize And Raffle Mode To Allocate 100% Of Buy-Ins, Rebuys, And Table Sponsorships Directly To Your Organization Net Raise.',
  },
  {
    question: 'How Do Sponsors Claim Branded Poker Tables Before Event Night?',
    answer: 'Publishing Step 2 Creates Your Public Event Page With Live Sponsor Table Slots, Calendar Feeds, And Printable Sponsor QR Table-Tents.',
  },
];

const PAGE_DESC =
  'No-Cost Charity Poker Fundraiser Revenue Calculator, Non-Cash Raffle Mode Planner, 3.5-Hour Projector Clock, Table Sponsor RSVP Page, And 50-State Organizer Guide.';

const CharityPokerStartClient = dynamic(
  () => import('../../src/components/growth/clients/CharityPokerStartClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', background: '#060d1a', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
            Charity Poker Fundraiser Revenue &amp; Sponsor Planner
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
        ? pokerLeadEngine.renderGrowthPageMarkdown({ pageKey: 'charities', lang })
        : `# Charity Poker Fundraiser Planner | Smarter.Poker\n\nCanonical URL: ${CANONICAL_URL}\n\n${PAGE_DESC}\n`;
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

export default function StartCharityPokerPage() {
  const jsonLd = useMemo(
    () =>
      pokerLeadEngine.buildGrowthToolJsonLd({
        name: 'Smarter.Poker Charity Poker Fundraiser Planner',
        description: PAGE_DESC,
        canonicalPath: '/start/charity-poker',
        faqs: CHARITY_FAQS,
      }),
    []
  );

  return (
    <div style={{ background: '#060d1a', color: '#f8fafc', minHeight: '100vh' }}>
      <Head>
        <title>Charity Poker Fundraiser Planner | Smarter.Poker</title>
        <meta
          name="description"
          content="No-Cost Charity Poker Fundraiser Revenue Calculator, Non-Cash Raffle Mode Planner, 3.5-Hour Projector Clock, Table Sponsor RSVP Page, And 50-State Organizer Guide."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={CANONICAL_URL} />
        <link rel="alternate" type="text/markdown" href={`${CANONICAL_URL}?format=md`} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </Head>
      <CharityPokerStartClient />
      <div style={{ maxWidth: '1120px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={CHARITY_FAQS} />
      </div>
    </div>
  );
}
