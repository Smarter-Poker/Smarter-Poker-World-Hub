import React, { useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';

const PAGE_URL = 'https://smarter.poker/club-commander/startup-cost-calculator';
const PAGE_TITLE = 'Poker Room Startup Cost Calculator';
const PAGE_DESC =
  'Estimate Total Startup Costs To Open A Poker Room, Texas Social Club, Or Charity Cardroom: Tables, Chairs, Chips, Floor TVs, And Zero-Hardware Club Commander Software.';

const FAQS = [
  {
    q: 'How Much Does It Cost To Open A 10-Table Poker Club?',
    a: 'Core Floor Equipment (10 Commercial Tables, 100 Chairs, Clay Chips, Shuffler/Dealer Supplies, And 4 Smart TVs) Typically Ranges Between $38,000 And $65,000 Before Leasehold Improvements. Club Commander Eliminates $9,000+ In Legacy Server And TV Box CapEx.',
  },
  {
    q: 'Do New Poker Rooms Need A Dedicated On-Premise Server Rack?',
    a: 'No. Club Commander Runs 100% In The Cloud On Standard Floor Tablets And Off-The-Shelf Smart TVs With Zero Proprietary Server Hardware.',
  },
];

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Poker Room & Social Club Startup Cost Calculator (2027)',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Key Startup Budget Categories',
      '- Commercial Poker Tables & Felt ($2,400 Per Table Est.)',
      '- Commercial Poker Chairs ($165 Per Seat, 10 Seats Per Table)',
      '- Clay Casino Chips & Dealer Trays ($850 Per Table)',
      '- Lobby & Floor Smart TVs ($350 Per Screen, Zero Proprietary Boxes)',
      '- Club Commander Cloud Waitlist & Clock Software ($0 Hardware CapEx)',
      '',
      '## Next Steps',
      '- Test Live Browser Demo: https://smarter.poker/club-commander/demo',
      '- Hardware Compatibility Guide: https://smarter.poker/club-commander/hardware-guide',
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

export default function ClubCommanderStartupCostPage() {
  const [tables, setTables] = useState(10);
  const [tvs, setTvs] = useState(4);
  const [copied, setCopied] = useState(false);

  const tableCost = tables * 2400;
  const chairCost = tables * 10 * 165;
  const chipCost = tables * 850;
  const tvCost = tvs * 350;
  const legacySoftwareCapex = 6500 + tvs * 650;
  const commanderTotal = tableCost + chairCost + chipCost + tvCost;
  const legacyTotal = commanderTotal + legacySoftwareCapex;

  const handleCopyBudget = () => {
    const txt = [
      'POKER ROOM STARTUP EQUIPMENT BUDGET (SMARTER.POKER)',
      `Tables: ${tables} | Floor Smart TVs: ${tvs}`,
      `Poker Tables: $${tableCost.toLocaleString()}`,
      `Poker Chairs (${tables * 10}): $${chairCost.toLocaleString()}`,
      `Clay Chips & Trays: $${chipCost.toLocaleString()}`,
      `Smart TVs (Zero Proprietary Boxes): $${tvCost.toLocaleString()}`,
      `Total With Club Commander: $${commanderTotal.toLocaleString()}`,
      `Legacy Server & TV Box Overhead Avoided: $${legacySoftwareCapex.toLocaleString()}`,
    ].join('\n');
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(txt).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Poker Room Startup Cost Calculator',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: PAGE_URL,
      description: PAGE_DESC,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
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
        { '@type': 'ListItem', position: 3, name: 'Startup Cost Calculator', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/club-commander/startup-cost-calculator"
        markdownUrl={`${PAGE_URL}.md`}
        ogImage="https://smarter.poker/api/og/club-commander?title=Poker%20Room%20Startup%20Calculator&category=Opening%20Budget%20Estimator"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>Startup Cost Calculator</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            2027 Poker Club Opening Budget Estimator
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 900, color: '#f8fafc', margin: '0 0 10px' }}>
            Poker Room &amp; Social Club Startup Cost Calculator
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: 0, maxWidth: 840 }}>
            {PAGE_DESC}
          </p>
        </header>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', borderRadius: 0, padding: 22, marginBottom: 24 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, marginBottom: 20 }}>
            <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.22)', padding: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 8 }}>Planned Poker Tables</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button type="button" onClick={() => setTables((t) => Math.max(2, t - 2))} style={{ minWidth: 44, minHeight: 44, background: '#0d2238', color: '#f8fafc', border: '1px solid rgba(148,184,224,0.35)', fontSize: 18, fontWeight: 800, cursor: 'pointer' }}>-</button>
                <div style={{ flex: 1, textAlign: 'center', fontSize: 24, fontWeight: 900, color: '#00d4ff' }}>{tables} Tables</div>
                <button type="button" onClick={() => setTables((t) => Math.min(60, t + 2))} style={{ minWidth: 44, minHeight: 44, background: '#0d2238', color: '#f8fafc', border: '1px solid rgba(148,184,224,0.35)', fontSize: 18, fontWeight: 800, cursor: 'pointer' }}>+</button>
              </div>
            </div>
            <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.22)', padding: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 8 }}>Floor Smart TV Displays</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button type="button" onClick={() => setTvs((v) => Math.max(1, v - 1))} style={{ minWidth: 44, minHeight: 44, background: '#0d2238', color: '#f8fafc', border: '1px solid rgba(148,184,224,0.35)', fontSize: 18, fontWeight: 800, cursor: 'pointer' }}>-</button>
                <div style={{ flex: 1, textAlign: 'center', fontSize: 24, fontWeight: 900, color: '#00d4ff' }}>{tvs} TVs</div>
                <button type="button" onClick={() => setTvs((v) => Math.min(20, v + 1))} style={{ minWidth: 44, minHeight: 44, background: '#0d2238', color: '#f8fafc', border: '1px solid rgba(148,184,224,0.35)', fontSize: 18, fontWeight: 800, cursor: 'pointer' }}>+</button>
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 18 }}>
            <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.2)', padding: 14 }}>
              <div style={{ fontSize: 11.5, color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Tables, Chairs &amp; Chips</div>
              <div style={{ fontSize: 21, fontWeight: 900, color: '#f8fafc', marginTop: 4 }}>${(tableCost + chairCost + chipCost).toLocaleString()}</div>
            </div>
            <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.2)', padding: 14 }}>
              <div style={{ fontSize: 11.5, color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Off-The-Shelf Smart TVs</div>
              <div style={{ fontSize: 21, fontWeight: 900, color: '#38bdf8', marginTop: 4 }}>${tvCost.toLocaleString()}</div>
            </div>
            <div style={{ background: '#06101f', border: '1px solid rgba(52, 211, 153, 0.45)', padding: 14 }}>
              <div style={{ fontSize: 11.5, color: '#34d399', textTransform: 'uppercase', fontWeight: 700 }}>Total With Club Commander</div>
              <div style={{ fontSize: 21, fontWeight: 900, color: '#34d399', marginTop: 4 }}>${commanderTotal.toLocaleString()}</div>
            </div>
            <div style={{ background: '#06101f', border: '1px solid rgba(248, 113, 113, 0.35)', padding: 14 }}>
              <div style={{ fontSize: 11.5, color: '#f87171', textTransform: 'uppercase', fontWeight: 700 }}>Total With Legacy Hardware</div>
              <div style={{ fontSize: 21, fontWeight: 900, color: '#f87171', marginTop: 4 }}>${legacyTotal.toLocaleString()}</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button type="button" onClick={handleCopyBudget} style={{ minHeight: 44, padding: '10px 18px', background: '#00d4ff', color: '#04101d', border: 'none', fontWeight: 800, fontSize: 14, cursor: 'pointer' }}>
              {copied ? 'Copied Startup Budget' : 'Copy Startup Budget Summary'}
            </button>
            <Link href="/club-commander/hardware-guide" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.45)', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>
              View Hardware Compatibility Guide
            </Link>
          </div>
        </section>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 22 }}>
          <h2 style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>Poker Room Opening FAQ</h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, color: '#cbd5e1', margin: 0, lineHeight: 1.55 }}>{f.a}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
