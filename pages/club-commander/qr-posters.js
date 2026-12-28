import React, { useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import ClubCommanderSeoFooterKit from '../../src/components/commander/ClubCommanderSeoFooterKit';
import { ScannableQrSvg } from '../../src/components/commander/player/TournamentExpressAndMysteryBounty.jsx';

const PAGE_URL = 'https://smarter.poker/club-commander/qr-posters';
const POSTER_QR_TARGET_URL = 'https://smarter.poker/hub/commander';
const POSTER_QR_DISPLAY_URL = 'smarter.poker/hub/commander';
const PAGE_TITLE = 'Poker Room Waitlist QR Posters';
const PAGE_DESC =
  'Generate Print-Ready Poker Room Lobby Posters And Table Tents So Players Can Scan To Join Live Waitlists And View Daily Tournaments On Smarter.Poker.';

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Free Print-Ready Poker Room Waitlist & Tournament QR Posters',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Use Cases For Room Operators',
      '- Lobby Check-In Signage For Instant Mobile Waitlist Joins.',
      '- Table-Tent Flyers Promoting Tonight Guaranteed Tournaments.',
      '- Brush Desk Placards Linking Directly To Live High-Hand Leaderboards.',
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

export default function ClubCommanderQrPostersPage() {
  const [roomName, setRoomName] = useState('Your Poker Room');
  const [headline, setHeadline] = useState('Join Live Cash Waitlists & View Tonight Tournaments');

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Club Commander Poker Room QR Poster Generator',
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
        { '@type': 'ListItem', position: 3, name: 'QR Posters', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/club-commander/qr-posters"
        markdownUrl={`${PAGE_URL}.md`}
        ogImage="https://smarter.poker/api/og/club-commander?title=Lobby%20Waitlist%20QR%20Posters&category=Print-Ready%20Signage"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>QR Posters</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Free Lobby Signage &amp; Table-Tent Builder
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 900, color: '#f8fafc', margin: '0 0 10px' }}>
            Print-Ready Poker Room Waitlist &amp; Tournament Posters
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: 0, maxWidth: 820 }}>
            {PAGE_DESC}
          </p>
        </header>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 22, marginBottom: 24 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 16, marginBottom: 18 }}>
            <div>
              <label htmlFor="poster-room" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 6 }}>
                Poker Room Name
              </label>
              <input
                id="poster-room"
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                style={{ width: '100%', minHeight: 44, padding: '8px 12px', background: '#06101f', color: '#f8fafc', border: '1px solid rgba(148,184,224,0.35)', fontSize: 14 }}
              />
            </div>
            <div>
              <label htmlFor="poster-headline" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 6 }}>
                Poster Callout Headline
              </label>
              <input
                id="poster-headline"
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                style={{ width: '100%', minHeight: 44, padding: '8px 12px', background: '#06101f', color: '#f8fafc', border: '1px solid rgba(148,184,224,0.35)', fontSize: 14 }}
              />
            </div>
          </div>

          <div data-testid="qr-poster-preview-card" style={{ background: '#ffffff', color: '#04101d', padding: 28, textAlign: 'center', border: '4px solid #1054AE', marginBottom: 18 }}>
            <div style={{ fontSize: 13, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#1054AE', marginBottom: 6 }}>
              Powered By Club Commander On Smarter.Poker
            </div>
            <div style={{ fontSize: 32, fontWeight: 900, marginBottom: 8 }}>{roomName || 'Your Poker Room'}</div>
            <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 18 }}>{headline}</div>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
              <ScannableQrSvg
                value="https://smarter.poker/hub/commander"
                pixelSize={188}
                ariaLabel="Scan To Open Club Commander Player Hub"
              />
            </div>
            <div style={{ display: 'inline-block', maxWidth: '100%', wordBreak: 'break-all', padding: '14px 24px', background: '#04101d', color: '#F2F7FF', fontWeight: 900, fontSize: 16 }}>
              Scan Or Visit {POSTER_QR_DISPLAY_URL}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button type="button" onClick={() => typeof window !== 'undefined' && window.print()} style={{ minHeight: 44, padding: '10px 18px', background: '#00d4ff', color: '#04101d', border: 'none', fontWeight: 800, fontSize: 14, cursor: 'pointer' }}>
              Print Lobby Poster / Table Tent
            </button>
            <Link href="/club-commander/badges" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.45)', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>
              Get Website Trust Badges
            </Link>
          </div>
        </section>

        <ClubCommanderSeoFooterKit
          canonicalPath="/club-commander/qr-posters"
          title={PAGE_TITLE}
          summary={PAGE_DESC}
          slug="qr-posters"
        />
      </main>
    </div>
  );
}
