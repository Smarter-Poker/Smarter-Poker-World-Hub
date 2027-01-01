import React from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import CommanderRoiCalculator from '../../src/components/commander/CommanderRoiCalculator';
import ClubCommanderSeoFooterKit from '../../src/components/commander/ClubCommanderSeoFooterKit';

const PAGE_URL = 'https://smarter.poker/club-commander/2027-cardroom-benchmark';
const PAGE_TITLE = '2027 Cardroom Operations Benchmark';
const PAGE_DESC =
  '2027 U.S. Live Poker Room Operations Benchmark Covering Browser Waitlists, Smart TV Tournament Clocks, And Zero-Cookie Website Embeds.';

const BENCHMARKS = [
  {
    metric: 'Special Hardware To Buy',
    cloud: '$0 Hardware Lock-In (Existing Tablets & Smart TVs)',
  },
  {
    metric: 'New Room Onboarding Lead Time',
    cloud: 'Under 30 Minutes Self-Service Browser Launch',
  },
  {
    metric: 'Public Web & AI Discovery Surface',
    cloud: 'Live SEO Pages, Zero-Cookie Website Embeds & MCP Feeds',
  },
  {
    metric: 'Floor TV Displays',
    cloud: '$0 Extra Box (Any Smart TV Browser Or $35 Stick)',
  },
  {
    metric: 'Daily Tournament Schedule Freshness',
    cloud: 'Single Cloud Update Syncs Floor TVs, Web & Embeds',
  },
];

const FAQS = [
  {
    q: 'What Does A Browser-Based System Change For A Card Room?',
    a: 'It Runs On Standard Tablets And Smart TVs, So A Broken Screen Is Replaced With Any Other. Ask Any Vendor What Servers, Screens And Support Cost Before You Compare.',
  },
  {
    q: 'How Do Live Website Waitlist Embeds Increase Cardroom Traffic?',
    a: 'Players Searching Local Poker Rooms Check Active Tables And Daily Guarantees Before Driving. Auto-Updating Zero-Cookie Embeds Eliminate Stale PDFs And Convert Organic Search Visitors Into Seated Players.',
  },
  {
    q: 'Can Small Charity Rooms And Social Clubs Use The Same Cloud Architecture As Large Casinos?',
    a: 'Yes. Because Club Commander Requires Zero Proprietary Server Racks, Both 4-Table Charity Rooms And 60-Table Casino Floors Deploy The Exact Same Real-Time Cloud Stack.',
  },
];

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# 2027 U.S. Cardroom Operations & Waitlist Benchmark Report | Club Commander',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Key Operational Benchmarks (Club Commander)',
      ...BENCHMARKS.map((b) => `- **${b.metric}**: ${b.cloud}`),
      '',
      '## Frequently Asked Questions',
      ...FAQS.flatMap((f) => [`### ${f.q}`, f.a, '']),
      '## Related Operator Tools',
      '- Free Poker Room Discoverability Audit: https://smarter.poker/club-commander/room-audit',
      '- Poker Room Software Pricing & ROI: https://smarter.poker/club-commander/pricing',
      '- Club Commander Overview: https://smarter.poker/club-commander',
    ].join('\n');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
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

export default function CardroomBenchmark2027Page() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Report',
      name: '2027 U.S. Cardroom Operations & Waitlist Benchmark Report',
      url: PAGE_URL,
      description: PAGE_DESC,
      datePublished: '2026-12-21',
      dateModified: '2026-12-21',
      author: { '@type': 'Organization', name: 'Smarter.Poker Live Venue Intelligence Team', url: 'https://smarter.poker' },
      publisher: { '@type': 'Organization', name: 'Smarter.Poker', url: 'https://smarter.poker' },
      speakable: { '@type': 'SpeakableSpecification', cssSelector: ['h1', '#benchmark-table', '#benchmark-faq'] },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQS.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Club Commander', item: 'https://smarter.poker/club-commander' },
        { '@type': 'ListItem', position: 3, name: '2027 Benchmark Report', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/club-commander/2027-cardroom-benchmark"
        markdownUrl={`${PAGE_URL}.md`}
        ogImage="https://smarter.poker/api/og/club-commander?title=2027%20Cardroom%20Operations%20Benchmark&category=Industry%20Research%20Report"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>2027 Cardroom Benchmark</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 26, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Smarter.Poker Live Venue Intelligence Study
          </div>
          <h1 style={{ fontSize: 'clamp(26px, 4vw, 36px)', color: '#f8fafc', margin: '0 0 10px' }}>
            2027 U.S. Cardroom Operations &amp; Waitlist Benchmark Report
          </h1>
          <p style={{ fontSize: 15.5, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 18px' }}>
            {PAGE_DESC}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link href="/club-commander/room-audit" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#00d4ff', color: '#04101d', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              Score Your Poker Room Free
            </Link>
            <Link href="/club-commander/pricing" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.5)', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              View Software Pricing
            </Link>
          </div>
        </header>

        <section aria-labelledby="benchmark-table" style={{ marginBottom: 26, overflowX: 'auto' }}>
          <h2 id="benchmark-table" style={{ fontSize: 21, color: '#f8fafc', marginBottom: 12 }}>
            What A Browser-Based Card Room Needs
          </h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)' }}>
            <thead>
              <tr style={{ background: '#06101f', textAlign: 'left' }}>
                <th style={{ padding: '12px 14px', fontSize: 13, color: '#94a3b8', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Operational Benchmark</th>
                <th style={{ padding: '12px 14px', fontSize: 13, color: '#5cc8fb', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Cloud Browser (Club Commander)</th>
              </tr>
            </thead>
            <tbody>
              {BENCHMARKS.map((row) => (
                <tr key={row.metric} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)' }}>
                  <td style={{ padding: '12px 14px', fontWeight: 800, color: '#f8fafc', fontSize: 14 }}>{row.metric}</td>
                  <td style={{ padding: '12px 14px', color: '#5cc8fb', fontWeight: 700, fontSize: 14 }}>{row.cloud}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <CommanderRoiCalculator />

        <section aria-labelledby="benchmark-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 0, padding: 22 }}>
          <h2 id="benchmark-faq" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            2027 Benchmark Frequently Asked Questions
          </h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <ClubCommanderSeoFooterKit
          canonicalPath="/club-commander/2027-cardroom-benchmark"
          title={PAGE_TITLE}
          summary="2027 US Cardroom Operations Benchmark Comparing Cloud Poker Room Software Costs, Mobile Waitlist Conversion, Smart TV Tournament Clocks, And Hardware Savings Across Live Venues."
          slug="2027-cardroom-benchmark"
        />
      </main>
    </div>
  );
}
