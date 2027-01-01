import React, { useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import ClubCommanderSeoFooterKit from '../../src/components/commander/ClubCommanderSeoFooterKit';

const PAGE_URL = 'https://smarter.poker/club-commander/badges';
const PAGE_TITLE = 'Verified Poker Room Badges & Widgets';
const PAGE_DESC =
  'Generate Free Verified By Smarter.Poker And Powered By Club Commander HTML Badges For Your Cardroom, Casino, Charity Poker Room, Or League Website.';

const BADGE_STYLES = [
  {
    id: 'powered-commander',
    label: 'Live Waitlists Powered By Club Commander',
    sublabel: 'Real-Time Tables & Clocks On Smarter.Poker',
    targetUrl: 'https://smarter.poker/club-commander',
  },
  {
    id: 'verified-2027',
    label: '2027 Verified Poker Room On Smarter.Poker',
    sublabel: 'Official Daily Schedules & Cash Action',
    targetUrl: 'https://smarter.poker/poker-rooms',
  },
  {
    id: 'official-tournaments',
    label: 'Official Daily Tournament Schedule',
    sublabel: 'Listed Live On Smarter.Poker',
    targetUrl: 'https://smarter.poker/daily-tournaments',
  },
];

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Free Verified Poker Room Badges & Website Trust Widgets',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Available Zero-Cookie HTML Badges',
      ...BADGE_STYLES.map((b) => `- **${b.label}**: ${b.sublabel} (Links To ${b.targetUrl})`),
      '',
      '## Live Waitlist & Schedule Iframes',
      '- Full Embed Builder: https://smarter.poker/club-commander/embeds',
      '- Claim Your Room Free: https://smarter.poker/hub/poker-near-me/claim-venue',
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

export default function ClubCommanderBadgesPage() {
  const [selectedId, setSelectedId] = useState('powered-commander');
  const [roomName, setRoomName] = useState('Your Poker Room');
  const [theme, setTheme] = useState('dark');
  const [copied, setCopied] = useState(false);

  const badge = BADGE_STYLES.find((b) => b.id === selectedId) || BADGE_STYLES[0];
  const bg = theme === 'dark' ? '#0a1a2b' : '#f8fafc';
  const fg = theme === 'dark' ? '#f8fafc' : '#0f172a';
  const accent = theme === 'dark' ? '#00d4ff' : '#0284c7';
  const safeRoom = (roomName || 'Your Poker Room').replace(/[<>"]/g, '');

  const htmlSnippet = `<a href="${badge.targetUrl}" target="_blank" rel="noopener" style="display:inline-block;padding:10px 16px;background:${bg};color:${fg};border:1px solid ${accent};font-family:system-ui,sans-serif;text-decoration:none;font-size:13px;font-weight:700;"><span style="color:${accent};display:block;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;">${safeRoom}</span>${badge.label}</a>`;

  const handleCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(htmlSnippet).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Smarter.Poker Verified Poker Room Badge Generator',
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
        { '@type': 'ListItem', position: 3, name: 'Verified Room Badges', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0', fontFamily: "var(--font-inter), -apple-system, BlinkMacSystemFont, sans-serif", overflowX: 'hidden' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/club-commander/badges"
        markdownUrl={`${PAGE_URL}.md`}
        ogImage="https://smarter.poker/api/og/club-commander?title=Verified%20Poker%20Room%20Badges&category=Free%20Website%20Widgets"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px', overflowX: 'hidden', boxSizing: 'border-box' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>Verified Room Badges</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#00d4ff', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Zero-Cookie Cardroom Website Trust Badges
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 900, color: '#f8fafc', margin: '0 0 10px' }}>
            Free Verified Poker Room &amp; Club Commander Badges
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: 0, maxWidth: 820 }}>
            {PAGE_DESC}
          </p>
        </header>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', borderRadius: 0, padding: 22, marginBottom: 24 }}>
          <h2 style={{ fontSize: 20, color: '#f8fafc', margin: '0 0 14px' }}>
            Customize Your Poker Room Footer Badge
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 14, marginBottom: 18 }}>
            <div>
              <label htmlFor="badge-room-name" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 6 }}>
                Poker Room Or Club Name
              </label>
              <input
                id="badge-room-name"
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                style={{
                  width: '100%',
                  minHeight: 44,
                  padding: '8px 12px',
                  background: '#06101f',
                  color: '#f8fafc',
                  border: '1px solid rgba(148,184,224,0.35)',
                  borderRadius: 0,
                  fontSize: 14,
                }}
              />
            </div>

            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 6 }}>
                Badge Theme
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {['dark', 'light'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTheme(t)}
                    style={{
                      flex: 1,
                      minHeight: 44,
                      background: theme === t ? '#00d4ff' : '#06101f',
                      color: theme === t ? '#04101d' : '#cbd5e1',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      borderRadius: 0,
                      fontWeight: 800,
                      fontSize: 13.5,
                      cursor: 'pointer',
                    }}
                  >
                    {t === 'dark' ? 'Dark Navy Theme' : 'Light Card Theme'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
            {BADGE_STYLES.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedId(b.id)}
                style={{
                  minHeight: 44,
                  padding: '8px 14px',
                  background: selectedId === b.id ? '#0d2e4d' : '#06101f',
                  color: selectedId === b.id ? '#00d4ff' : '#cbd5e1',
                  border: '1px solid rgba(148,184,224,0.3)',
                  borderRadius: 0,
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                {b.label}
              </button>
            ))}
          </div>

          <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.22)', padding: 20, marginBottom: 16 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 10 }}>
              Live Badge Preview
            </div>
            <div
              style={{
                display: 'inline-block',
                padding: '10px 16px',
                background: bg,
                color: fg,
                border: `1px solid ${accent}`,
                fontSize: 13.5,
                fontWeight: 800,
              }}
            >
              <span style={{ color: accent, display: 'block', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                {safeRoom}
              </span>
              {badge.label}
            </div>
          </div>

          <textarea
            readOnly
            aria-label="HTML Badge Snippet"
            value={htmlSnippet}
            rows={4}
            style={{
              width: '100%',
              background: '#040b16',
              color: '#5cc8fb',
              border: '1px solid rgba(92, 200, 251, 0.35)',
              padding: 12,
              fontFamily: 'monospace',
              fontSize: 12.5,
              marginBottom: 12,
              borderRadius: 0,
            }}
          />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              onClick={handleCopy}
              style={{
                minHeight: 44,
                padding: '10px 18px',
                background: '#00d4ff',
                color: '#04101d',
                border: 'none',
                borderRadius: 0,
                fontWeight: 800,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              {copied ? 'Copied Badge HTML' : 'Copy Badge HTML Snippet'}
            </button>
            <Link
              href="/club-commander/embeds"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#38bdf8',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
                borderRadius: 0,
              }}
            >
              Get Live Waitlist Iframe Embeds
            </Link>
          </div>
        </section>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>Find Us On Smarter.Poker Widgets</h2>
          <p style={{ color: '#cbd5e1', lineHeight: 1.55 }}>Copy These Snippets Onto A Room, Club Or Host Site. Each One Includes A Follow Link Back To Smarter.Poker.</p>
          <h3>Find Us On Smarter.Poker Badge</h3>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: '100%', boxSizing: 'border-box', overflowX: 'auto', background: '#040b16', padding: 12 }}>{'<a href="https://smarter.poker/hub/poker-near-me/lobby">Find Us On Smarter.Poker</a>'}</pre>
          <h3>Poker Room Embed</h3>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: '100%', boxSizing: 'border-box', overflowX: 'auto', background: '#040b16', padding: 12 }}>{'<iframe src="https://smarter.poker/embed/poker-venue/2499" width="100%" height="460" style="border:0" loading="lazy" title="Poker Room Schedule On Smarter.Poker"></iframe>\n<p><a href="https://smarter.poker/hub/venues/2499">Find Us On Smarter.Poker</a></p>'}</pre>
          <h3>Home Game Invite Embed</h3>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: '100%', boxSizing: 'border-box', overflowX: 'auto', background: '#040b16', padding: 12 }}>{'<p><a href="https://smarter.poker/hub/home-games/saturday-night-poker-club">Find Us On Smarter.Poker</a></p>'}</pre>
        </section>

        <ClubCommanderSeoFooterKit
          canonicalPath="/club-commander/badges"
          title={PAGE_TITLE}
          summary={PAGE_DESC}
          slug="badges"
        />
      </main>
    </div>
  );
}
