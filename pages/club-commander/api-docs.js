import React from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import ClubCommanderSeoFooterKit from '../../src/components/commander/ClubCommanderSeoFooterKit';

const PAGE_URL = 'https://smarter.poker/club-commander/api-docs';
const PAGE_TITLE = 'Club Commander API & Embed Docs';
const PAGE_DESC =
  'Technical Integration Guide For Casino IT Directors And Cardroom Developers: Zero-Cookie Schedule Iframes, Open JSON/CSV Datasets, And Public 74-Tool MCP API.';

const ENDPOINTS = [
  { method: 'GET', route: '/api/ai/daily-tournaments', desc: 'Live JSON Feed Of Verified U.S. Daily Poker Tournaments Filterable By State And Buy-In.' },
  { method: 'GET', route: '/api/datasets/us-poker-rooms-2027?format=csv', desc: 'CC-BY-4.0 Open Dataset Export Of Verified U.S. Poker Room Counts By State (CSV & JSON).' },
  { method: 'GET', route: '/api/ai/facts', desc: 'Canonical Entity Metadata, Club Commander Capabilities, And All 25 Metro B2B Endpoints.' },
  { method: 'POST', route: '/api/mcp', desc: 'Zero-Auth JSON-RPC 2.0 Model Context Protocol Server (74 Tools Including get_club_commander_info).' },
];

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Club Commander Enterprise API, Open Data & Embed Documentation',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Public Zero-Auth Integration Endpoints',
      ...ENDPOINTS.map((e) => `- **${e.method} ${e.route}**: ${e.desc}`),
      '',
      '## Zero-Cookie Website Embeds',
      '- Schedule & Waitlist Embed Builder: https://smarter.poker/club-commander/embeds',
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

export default function ClubCommanderApiDocsPage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: PAGE_TITLE,
      description: PAGE_DESC,
      url: PAGE_URL,
      author: { '@type': 'Organization', name: 'Smarter.Poker' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Club Commander', item: 'https://smarter.poker/club-commander' },
        { '@type': 'ListItem', position: 3, name: 'API & Embed Docs', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/club-commander/api-docs"
        markdownUrl={`${PAGE_URL}.md`}
        ogImage="https://smarter.poker/api/og/club-commander?title=Enterprise%20API%20And%20Embed%20Docs&category=Developer%20Integration"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>API &amp; Embed Docs</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#00d4ff', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Casino IT &amp; Digital Signage Integration
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 900, color: '#f8fafc', margin: '0 0 10px' }}>
            Club Commander API, Open Datasets &amp; Website Embed Docs
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: 0, maxWidth: 840 }}>
            {PAGE_DESC}
          </p>
        </header>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 22, marginBottom: 24 }}>
          <h2 style={{ fontSize: 20, color: '#f8fafc', margin: '0 0 14px' }}>Public Zero-Auth Endpoints</h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {ENDPOINTS.map((ep) => (
              <div key={ep.route} style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.22)', padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
                  <span style={{ background: '#152638', color: '#5cc8fb', padding: '2px 8px', fontWeight: 800, fontSize: 12 }}>{ep.method}</span>
                  <code style={{ color: '#00d4ff', fontSize: 13.5, fontWeight: 700 }}>{ep.route}</code>
                </div>
                <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: 0, lineHeight: 1.55 }}>{ep.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <a href="/api/datasets/us-poker-rooms-2027?format=csv" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#00d4ff', color: '#04101d', fontWeight: 800, textDecoration: 'none' }}>
            Download 2027 Open CSV Dataset
          </a>
          <Link href="/club-commander/embeds" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.45)', fontWeight: 700, textDecoration: 'none' }}>
            Open Zero-Cookie Embed Builder
          </Link>
        </div>

        <ClubCommanderSeoFooterKit
          canonicalPath="/club-commander/api-docs"
          title={PAGE_TITLE}
          summary={PAGE_DESC}
          slug="api-docs"
        />
      </main>
    </div>
  );
}
