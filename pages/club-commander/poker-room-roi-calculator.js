import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import ClubCommanderSeoFooterKit from '../../src/components/commander/ClubCommanderSeoFooterKit';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';

const CANONICAL_URL = 'https://smarter.poker/club-commander/poker-room-roi-calculator';
const PAGE_DESC =
  'Compare Legacy Per-Table Poker Room Software Fees Against Club Commander Flat-Rate Cloud Waitlists, Smart TV Tournament Clocks, And Floor Operations.';

const ROI_FAQS = [
  {
    question: 'How Do Legacy Per-Table Poker Room Software Fees Compare To Club Commander?',
    answer:
      'Legacy On-Premise Systems Commonly Charge Per Active Table Plus Server Maintenance And Display Licensing, Whereas Club Commander Provides A Flat Monthly Club Tier Covering Unlimited Tables, Unlimited Smart TV Clocks, And Live Mobile Waitlists.',
  },
  {
    question: 'Do Poker Rooms Need Dedicated Server Racks Or Proprietary TV Boxes To Switch?',
    answer:
      'No. Club Commander Runs In Any Modern Browser Across Standard iPads, Android Tablets, Cashier Laptops, And Off-The-Shelf Smart TVs With Zero Server Hardware CapEx.',
  },
  {
    question: 'Can We Test A Live Multi-Table Floor Before Starting Our 14-Day Self-Serve Trial?',
    answer:
      'Yes. Room Owners And Floor Managers Can Explore Our 24/7 Live Sample Floor Immediately Without Logging In Or Launch A Free 14-Day Self-Serve Trial Pre-Configured With Their Table Count.',
  },
];

const PokerRoomRoiCalculatorClient = dynamic(
  () => import('../../src/components/growth/clients/PokerRoomRoiCalculatorClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', background: '#060d1a', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1080px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
            Poker Room Software ROI &amp; Per-Table Savings Calculator
          </h1>
        </div>
      </main>
    ),
  }
);

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Poker Room Software ROI Calculator | Smarter.Poker',
      '',
      `Canonical URL: ${CANONICAL_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Included Calculators & Benchmarks',
      '- Active Poker Tables (1 To 120 Tables) Legacy Per-Table Fee Comparison',
      '- Daily Tournament Schedule Volume (0 To 12 Daily Events) Admin Time & Clock Benchmark',
      '- Zero Server CapEx Cloud Floor Waitlists, Smart TV Displays & Website Schedule Embeds',
      '',
      '## Next Steps',
      '- Test 24/7 Live Sample Floor: https://smarter.poker/commander/demo',
      '- Claim Your Listed Poker Room: https://smarter.poker/start/poker-club',
      '- Explore Club Commander: https://smarter.poker/club-commander',
    ].join('\n');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<${CANONICAL_URL}>; rel="canonical"`);
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }

  if (res) {
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  }
  return { props: {} };
}

export default function PokerRoomRoiCalculatorPage() {
  const jsonLd = useMemo(
    () =>
      pokerLeadEngine.buildGrowthToolJsonLd({
        name: 'Poker Room Software ROI Calculator',
        description: PAGE_DESC,
        canonicalPath: '/club-commander/poker-room-roi-calculator',
        faqs: ROI_FAQS,
      }),
    []
  );

  return (
    <div style={{ background: '#060d1a', color: '#f8fafc', minHeight: '100vh' }}>
      <Head>
        <title>Poker Room Software ROI Calculator | Smarter.Poker</title>
        <meta name="description" content={PAGE_DESC} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={CANONICAL_URL} />
        <link rel="alternate" type="text/markdown" href={`${CANONICAL_URL}?format=md`} />
        <meta
          property="og:image"
          content="https://smarter.poker/api/og/commander-room-preview?org=Club+Commander+ROI+Benchmark&tables=20"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </Head>
      <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '16px 16px 0' }}>
        <CommanderDemoCallout />
      </div>
      <PokerRoomRoiCalculatorClient />
      <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={ROI_FAQS} />
        <ClubCommanderSeoFooterKit
          canonicalPath="/club-commander/poker-room-roi-calculator"
          title="Poker Room Software ROI Calculator"
          summary={PAGE_DESC}
          slug="poker-room-roi-calculator"
        />
      </div>
    </div>
  );
}
