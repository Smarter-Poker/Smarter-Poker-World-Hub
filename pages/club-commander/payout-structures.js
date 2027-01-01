import React, { useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import ClubCommanderSeoFooterKit from '../../src/components/commander/ClubCommanderSeoFooterKit';

const PAGE_URL = 'https://smarter.poker/club-commander/payout-structures';
const PAGE_TITLE = 'Printable Poker Payout Structures';
const PAGE_DESC =
  'Free Printable Poker Tournament Payout Structure Calculator & Charts For Cardrooms, Charity Events, And Home Games. Compute Top 10%, 12.5%, And 15% Payouts Instantly.';

const PAYOUT_CURVES = {
  3: [50, 30, 20],
  4: [45, 27, 17, 11],
  5: [40, 25, 16, 11, 8],
  6: [38, 23, 15, 10, 8, 6],
  7: [35, 22, 14, 10, 8, 6, 5],
  8: [33, 21, 13.5, 9.5, 7.5, 6, 5, 4.5],
  9: [31, 20, 13, 9.5, 7.5, 6, 5, 4.25, 3.75],
  12: [28, 18, 12, 8.5, 6.5, 5.5, 4.5, 3.75, 3.25, 3.5, 3.25, 3.25],
  15: [26, 16.5, 11, 8, 6.25, 5, 4.25, 3.5, 3, 2.75, 2.75, 2.75, 2.75, 2.75, 2.75],
};

function selectPaidPlaces(entrants, pct) {
  const raw = Math.max(3, Math.round((entrants * pct) / 100));
  const keys = Object.keys(PAYOUT_CURVES).map(Number).sort((a, b) => a - b);
  return keys.reduce((best, k) => (Math.abs(k - raw) < Math.abs(best - raw) ? k : best), keys[0]);
}

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Free Printable Poker Tournament Payout Structures | Club Commander',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Standard Payout Curves',
      '- 3 Places Paid: 50% / 30% / 20%',
      '- 5 Places Paid: 40% / 25% / 16% / 11% / 8%',
      '- 9 Places Paid (Final Table): 31% / 20% / 13% / 9.5% / 7.5% / 6% / 5% / 4.25% / 3.75%',
      '- 12 Places Paid: 28% / 18% / 12% / 8.5% / 6.5% / 5.5% / 4.5% / 3.75% / 3.25% / 3.5% / 3.25% / 3.25%',
      '',
      '## Related Tools',
      '- Printable Blind Structure Sheets: https://smarter.poker/club-commander/blind-structures',
      '- Final Table Chop Calculator: https://smarter.poker/tools/chop-calculator',
      '- Tournament ICM Calculator: https://smarter.poker/tools/icm-calculator',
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

export default function ClubCommanderPayoutStructuresPage() {
  const [entrants, setEntrants] = useState(40);
  const [buyIn, setBuyIn] = useState(100);
  const [paidPct, setPaidPct] = useState(12.5);

  const prizePool = entrants * buyIn;
  const placesPaid = selectPaidPlaces(entrants, paidPct);
  const curve = PAYOUT_CURVES[placesPaid] || PAYOUT_CURVES[5];

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'Club Commander Printable Poker Tournament Payout Structure Calculator',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: PAGE_URL,
      description: PAGE_DESC,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Club Commander', item: 'https://smarter.poker/club-commander' },
        { '@type': 'ListItem', position: 3, name: 'Printable Payout Structures', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/club-commander/payout-structures"
        markdownUrl={`${PAGE_URL}.md`}
        ogImage="https://smarter.poker/api/og/club-commander?title=Printable+Poker+Payout+Structures&category=Free+Tournament+Sheets"
        jsonLd={jsonLd}
      />
      <style>{`@media print { header, nav, .no-print { display: none !important; } body, main { background: #ffffff !important; color: #111827 !important; } table, th, td { border-color: #cbd5e1 !important; color: #111827 !important; background: #ffffff !important; } }`}</style>
      <div className="no-print">
        <UniversalHeader pageDepth={2} />
      </div>
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" className="no-print" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>Printable Payout Structures</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 22 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Free Tournament Director Payout Sheet
          </div>
          <h1 style={{ fontSize: 'clamp(26px, 4vw, 36px)', color: '#f8fafc', margin: '0 0 10px' }}>
            Free Printable Poker Tournament Payout Structures
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 18px' }}>
            {PAGE_DESC}
          </p>

          <div className="no-print" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 14, marginBottom: 16 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#94a3b8' }}>
              <span>Total Entrants ({entrants})</span>
              <input
                type="number"
                min={6}
                max={300}
                value={entrants}
                onChange={(e) => setEntrants(Math.max(6, Math.min(300, Number(e.target.value) || 10)))}
                style={{ minHeight: 44, padding: '8px 12px', background: '#06101f', color: '#f8fafc', border: '1px solid rgba(148,184,224,0.35)', borderRadius: 0, fontSize: 15 }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#94a3b8' }}>
              <span>Prize Pool Contribution Per Entry ($)</span>
              <input
                type="number"
                min={10}
                max={10000}
                value={buyIn}
                onChange={(e) => setBuyIn(Math.max(10, Math.min(10000, Number(e.target.value) || 50)))}
                style={{ minHeight: 44, padding: '8px 12px', background: '#06101f', color: '#f8fafc', border: '1px solid rgba(148,184,224,0.35)', borderRadius: 0, fontSize: 15 }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#94a3b8' }}>
              <span>Field Paid Percentage</span>
              <select
                value={paidPct}
                onChange={(e) => setPaidPct(Number(e.target.value))}
                style={{ minHeight: 44, padding: '8px 12px', background: '#06101f', color: '#f8fafc', border: '1px solid rgba(148,184,224,0.35)', borderRadius: 0, fontSize: 15 }}
              >
                <option value={10}>Top 10% (Top-Heavy)</option>
                <option value={12.5}>Top 12.5% (Standard Casino)</option>
                <option value={15}>Top 15% (Flatter Home/Daily)</option>
              </select>
            </label>
          </div>

          <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button
              type="button"
              onClick={() => typeof window !== 'undefined' && window.print()}
              style={{ minHeight: 44, padding: '10px 18px', background: '#5cc8fb', color: '#04101d', border: 'none', borderRadius: 0, fontWeight: 900, fontSize: 14, cursor: 'pointer' }}
            >
              Print / Save PDF Payout Sheet
            </button>
            <Link href="/club-commander/blind-structures" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.5)', borderRadius: 0, fontWeight: 800, fontSize: 14, textDecoration: 'none' }}>
              Printable Blind Structures
            </Link>
            <Link href="/tools/chop-calculator" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#cbd5e1', border: '1px solid rgba(148,184,224,0.35)', borderRadius: 0, fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>
              Final Table ICM Chop Calculator
            </Link>
          </div>
        </header>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', borderRadius: 0, padding: 20 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, marginBottom: 14 }}>
            <h2 style={{ fontSize: 20, color: '#f8fafc', margin: 0 }}>
              {placesPaid} Places Paid | ${prizePool.toLocaleString()} Total Prize Pool
            </h2>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: '#38bdf8' }}>
              {entrants} Entries At ${buyIn.toLocaleString()}
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid rgba(148,184,224,0.24)' }}>
              <thead>
                <tr style={{ background: '#06101f', textAlign: 'left' }}>
                  <th style={{ padding: '10px 12px', fontSize: 13, color: '#94a3b8', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Finish Place</th>
                  <th style={{ padding: '10px 12px', fontSize: 13, color: '#94a3b8', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Pool Share</th>
                  <th style={{ padding: '10px 12px', fontSize: 13, color: '#94a3b8', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Estimated Payout</th>
                </tr>
              </thead>
              <tbody>
                {curve.map((pct, idx) => {
                  const amount = Math.round((prizePool * pct) / 100);
                  return (
                    <tr key={idx} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 800, color: idx === 0 ? '#5cc8fb' : '#f8fafc', fontSize: 14 }}>Place #{idx + 1}</td>
                      <td style={{ padding: '10px 12px', color: '#cbd5e1', fontSize: 14 }}>{pct}%</td>
                      <td style={{ padding: '10px 12px', color: '#38bdf8', fontWeight: 800, fontSize: 14 }}>${amount.toLocaleString()}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p style={{ marginTop: 14, marginBottom: 0, fontSize: 12.5, color: '#94a3b8' }}>
            Powered By Club Commander By Smarter.Poker
          </p>
        </section>

        <ClubCommanderSeoFooterKit
          canonicalPath="/club-commander/payout-structures"
          title="Poker Tournament Payout Structures & Calculator"
          summary="Standard Casino And Cardroom Poker Tournament Payout Structures For 10 To 1,000+ Entrants With Printable Payout Sheets And Automatic Prize Pool Calculations Powered By Club Commander."
          slug="payout-structures"
        />
      </main>
    </div>
  );
}
