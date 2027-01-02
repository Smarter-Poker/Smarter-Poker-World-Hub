import React, { useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import ClubCommanderSeoFooterKit from '../../src/components/commander/ClubCommanderSeoFooterKit';

const PAGE_URL = 'https://smarter.poker/club-commander/hardware-guide';
const PAGE_TITLE = 'Club Commander Hardware Guide';
const PAGE_DESC =
  'Check Tablet, Smart TV, And Kiosk Compatibility For Club Commander. Run Live Poker Waitlists And Synced Tournament Clocks On Existing iPads, Android Tablets, And Smart TVs.';

const DEVICES = [
  { id: 'ipad', name: 'Apple iPad (iPadOS 15+)', role: 'Floor Brush & Waitlist Desk', status: '100% Supported (Safari / Chrome)', note: 'Zero App Store Approval Delays. Pin Direct To Home Screen.' },
  { id: 'android', name: 'Android Tablets & Fire HD', role: 'Table-Side Controls & Check-In', status: '100% Supported (Chrome / Silk)', note: 'Low-Cost $99 To $199 Tablets Run Full Floor Operations Smoothly.' },
  { id: 'smarttv', name: 'Samsung, LG, Fire TV & Google TV', role: 'Lobby Waitlist & Clock Displays', status: '100% Supported (Built-In Browser)', note: 'Open The Display Link In The TV Browser. No Extra Box Needed.' },
  { id: 'desktop', name: 'Windows, Mac & Chromebook Kiosks', role: 'Tournament Director & Cage Desk', status: '100% Supported (Modern Browser)', note: 'Full Keyboard Shortcuts, Thermal Receipt Printing, And Multi-Monitor Support.' },
];

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Club Commander Hardware Compatibility & Zero-CapEx Setup Guide',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Verified Supported Devices',
      ...DEVICES.map((d) => `- **${d.name}** (${d.role}): ${d.status} - ${d.note}`),
      '',
      '## Next Steps',
      '- Test Live Browser Demo: https://smarter.poker/club-commander/demo',
      '- Estimate Startup Budget: https://smarter.poker/club-commander/startup-cost-calculator',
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

export default function ClubCommanderHardwareGuidePage() {
  const [selectedId, setSelectedId] = useState('smarttv');
  const active = DEVICES.find((d) => d.id === selectedId) || DEVICES[0];

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'HowTo',
      name: 'Deploy Club Commander On Existing Floor Tablets And Smart TVs',
      description: PAGE_DESC,
      step: DEVICES.map((d, i) => ({
        '@type': 'HowToStep',
        position: i + 1,
        name: d.name,
        text: `${d.role}: ${d.status}. ${d.note}`,
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Club Commander', item: 'https://smarter.poker/club-commander' },
        { '@type': 'ListItem', position: 3, name: 'Hardware Guide', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/club-commander/hardware-guide"
        markdownUrl={`${PAGE_URL}.md`}
        ogImage="https://smarter.poker/api/og/club-commander?title=Hardware%20Compatibility%20Guide&category=Zero-CapEx%20Setup"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>Hardware Guide</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#00d4ff', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Bring Your Own Tablets &amp; Smart TVs
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 900, color: '#f8fafc', margin: '0 0 10px' }}>
            Club Commander Hardware Compatibility &amp; Floor Setup Guide
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: 0, maxWidth: 840 }}>
            {PAGE_DESC}
          </p>
        </header>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 22, marginBottom: 24 }}>
          <h2 style={{ fontSize: 20, color: '#f8fafc', margin: '0 0 12px' }}>Interactive Device Compatibility Checker</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
            {DEVICES.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedId(d.id)}
                style={{
                  minHeight: 44,
                  padding: '8px 16px',
                  background: selectedId === d.id ? '#00d4ff' : '#06101f',
                  color: selectedId === d.id ? '#04101d' : '#cbd5e1',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  borderRadius: 0,
                  fontWeight: 800,
                  fontSize: 13.5,
                  cursor: 'pointer',
                }}
              >
                {d.name}
              </button>
            ))}
          </div>

          <div style={{ background: '#06101f', border: '1px solid rgba(92, 200, 251, 0.45)', padding: 18 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase', marginBottom: 4 }}>{active.status}</div>
            <div style={{ fontSize: 20, fontWeight: 900, color: '#f8fafc', marginBottom: 6 }}>{active.name}</div>
            <div style={{ fontSize: 14, color: '#38bdf8', fontWeight: 700, marginBottom: 6 }}>Recommended Floor Role: {active.role}</div>
            <p style={{ fontSize: 14, color: '#cbd5e1', margin: 0, lineHeight: 1.6 }}>{active.note}</p>
          </div>
        </section>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <Link href="/club-commander/demo" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#00d4ff', color: '#04101d', fontWeight: 800, textDecoration: 'none' }}>
            Test On This Device Now
          </Link>
          <Link href="/club-commander/api-docs" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.45)', fontWeight: 700, textDecoration: 'none' }}>
            Read API &amp; Signage Integration Docs
          </Link>
        </div>

        <ClubCommanderSeoFooterKit
          canonicalPath="/club-commander/hardware-guide"
          title="Poker Room Hardware & Smart TV Setup Guide"
          summary="Complete Hardware Guide For Running Club Commander On Standard iPads, Android Tablets, And Browser Smart TVs Without Buying Proprietary Casino Servers Or Kiosks."
          slug="hardware-guide"
        />
      </main>
    </div>
  );
}
