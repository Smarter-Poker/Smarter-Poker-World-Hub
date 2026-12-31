import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import Head from 'next/head';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../src/components/poker-near-me/PokerNearMeFamilyNav';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import { handleCommanderLinkClick } from '../../src/lib/commander/openClubCommander';

const PAGE_URL = 'https://smarter.poker/club-commander/home-game-partners';
const PAGE_TITLE = 'Home Game Partner Badges, Embeds & League Software';
const PAGE_DESC =
  'Free Verified Home Game HTML & Markdown Backlink Badges, Embeddable Blind Clock & Setup Widgets, And Club Commander Home Game Software Partnerships For Poker Hosts, Leagues, And Home Game Sites.';

const HOME_GAME_BADGES = [
  {
    id: 'powered-commander-hg',
    label: 'Powered By Club Commander Home Games',
    sublabel: 'Smart TV Blind Clocks, Seat Requests & Season Standings',
    targetUrl: 'https://smarter.poker/club-commander/home-game-and-league-software',
  },
  {
    id: 'verified-home-game',
    label: 'Listed On Smarter.Poker Home Games',
    sublabel: 'Weekly Schedules, Stakes & Host-Approved Seat Requests',
    targetUrl: 'https://smarter.poker/hub/home-games',
  },
  {
    id: 'official-blind-clock',
    label: 'Free Home Game Tournament Director & Clock',
    sublabel: 'Run Your Poker Night On Smarter.Poker',
    targetUrl: 'https://smarter.poker/tools/home-game-director',
  },
  {
    id: 'home-games-by-state',
    label: 'Find Local Poker Home Games By State',
    sublabel: 'US Home Game Directory On Smarter.Poker',
    targetUrl: 'https://smarter.poker/hub/home-games/in',
  },
];

const EMBED_TOOLS = [
  {
    title: 'Home Game Tournament Director & Blind Clock',
    href: '/tools/home-game-director',
    url: 'https://smarter.poker/tools/home-game-director',
    desc: 'Link Your League Site, Facebook Group, Or Discord To A Free Browser Blind Clock, Prize Pool Calculator, And Payout Splitter.',
  },
  {
    title: 'Home Game Chip Set & Starting Stack Calculator',
    href: '/tools/home-game-kit',
    url: 'https://smarter.poker/tools/home-game-kit',
    desc: 'Help New Hosts Calculate Exact Chip Denominations, Color-Ups, And Starting Stacks For 6 To 30+ Players.',
  },
  {
    title: 'Multi-Way Side Pot Calculator',
    href: '/tools/side-pot-calculator',
    url: 'https://smarter.poker/tools/side-pot-calculator',
    desc: 'Settle Complex All-In Side Pots In Seconds At Any Home Cash Game Or Tournament Table.',
  },
  {
    title: 'Club Commander Home Game & League Software',
    href: '/club-commander/home-game-and-league-software',
    url: 'https://smarter.poker/club-commander/home-game-and-league-software',
    desc: 'Upgrade Recurring Home Games And Bar Poker Leagues With Mobile Seat Waitlists, QR Check-In, Smart TV Displays, And Season Leaderboards ($29 A Month After 3 Months At $1 A Month).',
  },
];

const PARTNER_FAQS = [
  {
    q: 'How Do Home Game Sites, Poker Leagues, And Hosts Partner With Smarter.Poker?',
    a: 'Any Home Game Host, Bar Poker League, Meetup Group, Discord Server, Or Poker Community Website Can List Their Game In The Smarter.Poker Home Games Directory, Embed Our Free Backlink Badges And Calculators, Or Upgrade To Club Commander Home Game Software ($29 A Month After 3 Months At $1 A Month) For Full League Operations.',
  },
  {
    q: 'Are The Home Game Badges And Embeds Free To Use On External Websites?',
    a: 'Yes. All HTML And Markdown Badges On This Page Are Free, Zero-Cookie, And Lightweight. Paste Them Into WordPress, Squarespace, Wix, Meetup Descriptions, Reddit Sidebars, Discord Announcements, Or Poker Forum Signatures.',
  },
  {
    q: 'What Does The Club Commander Home Game Plan Include?',
    a: 'Browsing The Smarter.Poker Home Games Directory Is Free For Players. Smarter.Poker Takes No Rake. Club Commander Home Game Software ($29 A Month After 3 Months At $1 A Month) Adds Pro Cardroom Operations Including Smart TV Tournament Clocks, Automated Seat Waitlists, QR Player Check-In, Season Point Leaderboards, And Multi-Table League Management.',
  },
  {
    q: 'Do Hosts Reveal Their Street Address When Partnering Or Listing A Game?',
    a: 'Never. Public Directory Pages Only Display City And State. Players Must Contact The Host Directly For The Address.',
  },
];

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      `# ${PAGE_TITLE}`,
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Free Home Game & League Backlink Badges',
      ...HOME_GAME_BADGES.map((b) => `- **${b.label}**: ${b.sublabel} (${b.targetUrl})`),
      '',
      '## Free Embeddable & Linkable Home Game Tools',
      ...EMBED_TOOLS.map((t) => `- **${t.title}**: ${t.desc} (${t.url})`),
      '',
      '## Club Commander Home Game & League Software',
      '- Home Game Plan: $29 A Month After 3 Months At $1 A Month (Free For Players).',
      '- Directory Listing: Included With The Home Game Plan; Free To Browse For Players. Smarter.Poker Takes No Rake And Handles No Money.',
      '- Overview: https://smarter.poker/club-commander/home-game-and-league-software',
      '- Host A Game ($1 A Month For 3 Months, Then $29 A Month): https://smarter.poker/hub/commander/home-games/create',
      '- Home Games By State: https://smarter.poker/hub/home-games/in',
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

export default function HomeGamesPartnersPage() {
  const [selectedId, setSelectedId] = useState('powered-commander-hg');
  const [gameName, setGameName] = useState('Friday Night Poker League');
  const [theme, setTheme] = useState('dark');
  const [customPlayers, setCustomPlayers] = useState(18);
  const [customBuyin, setCustomBuyin] = useState(40);
  const [customLevelMins, setCustomLevelMins] = useState(15);
  const [copiedMode, setCopiedMode] = useState('');
  const copyTimerRef = useRef(null);

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  const badge = HOME_GAME_BADGES.find((b) => b.id === selectedId) || HOME_GAME_BADGES[0];
  const bg = theme === 'dark' ? '#0a1a2b' : '#f8fafc';
  const fg = theme === 'dark' ? '#f8fafc' : '#0f172a';
  const accent = theme === 'dark' ? '#00d4ff' : '#0284c7';
  const safeName = (gameName || 'Friday Night Poker League').replace(/[<>"]/g, '');
  const safeCustomPlayers = Math.max(2, Math.min(200, Number(customPlayers) || 18));
  const safeCustomBuyin = Math.max(1, Math.min(10000, Number(customBuyin) || 40));
  const safeCustomMins = Math.max(5, Math.min(90, Number(customLevelMins) || 15));
  const customClockUrl = `https://smarter.poker/tools/home-game-director?players=${safeCustomPlayers}&buyin=${safeCustomBuyin}&levelMins=${safeCustomMins}`;
  const customClockIframe = `<iframe src="https://smarter.poker/tools/home-game-director?embed=1&players=${safeCustomPlayers}&buyin=${safeCustomBuyin}&levelMins=${safeCustomMins}" title="${safeName} Blind Clock - Smarter.Poker" width="100%" height="680" style="border:1px solid #1e3a5f;border-radius:8px;" loading="lazy"></iframe>\n<p style="font-size:12px;">Live Blind Clock Powered By <a href="${customClockUrl}" rel="noopener">Smarter.Poker Home Game Director</a></p>`;

  const htmlSnippet = `<a href="${badge.targetUrl}" target="_blank" rel="noopener" style="display:inline-block;padding:10px 16px;background:${bg};color:${fg};border:1px solid ${accent};font-family:system-ui,sans-serif;text-decoration:none;font-size:13px;font-weight:700;"><span style="color:${accent};display:block;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;">${safeName}</span>${badge.label}</a>`;
  const markdownSnippet = `[${safeName} - ${badge.label}](${badge.targetUrl})`;

  const copyText = (text, mode) => {
    const finish = () => {
      setCopiedMode(mode);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedMode(''), 2500);
    };
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(finish).catch(() => {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        } catch (_err) {
          // ignore
        }
        finish();
      });
    } else {
      finish();
    }
  };

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      '@id': `${PAGE_URL}#software`,
      isPartOf: { '@id': 'https://smarter.poker/club-commander#software' },
      provider: { '@type': 'Organization', '@id': 'https://smarter.poker/#organization', name: 'Smarter.Poker', url: 'https://smarter.poker' },
      name: 'Smarter.Poker Home Game Partner Badges & Embed Generator',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: PAGE_URL,
      description: PAGE_DESC,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: PARTNER_FAQS.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Home Games', item: 'https://smarter.poker/hub/home-games' },
        { '@type': 'ListItem', position: 3, name: 'Partners & Badges', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#050b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={`${PAGE_TITLE} | Smarter.Poker`}
        description={PAGE_DESC}
        canonical={PAGE_URL}
        ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(PAGE_TITLE)}&statLabel=PARTNERS&statValue=HOME+GAMES`}
      />
      <Head>
        <link
          rel="alternate"
          type="application/rss+xml"
          title="Home Game Partner & Backlink Updates - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
        <link
          rel="alternate"
          type="application/feed+json"
          title="Home Game Partner & Backlink JSON Feed - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.json"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
        />
      </Head>

      <UniversalHeader pageDepth={2} />
      <PokerNearMeFamilyNav />

      <main style={{ maxWidth: 1020, margin: '0 auto', padding: '28px 18px 72px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 12, color: '#94a3b8', marginBottom: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link href="/" style={{ color: '#94a3b8', textDecoration: 'none' }}>Home</Link>
          <span>/</span>
          <Link href="/hub/home-games" style={{ color: '#94a3b8', textDecoration: 'none' }}>Home Games</Link>
          <span>/</span>
          <span style={{ color: '#f8fafc' }}>Partners, Badges &amp; Embeds</span>
        </nav>

        <header style={{ background: '#0a1628', border: '1px solid rgba(56,189,248,0.32)', padding: '24px 22px', marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>
            Home Games Partner &amp; Backlink Program
          </div>
          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(1.6rem, 3.2vw, 2.3rem)', fontWeight: 900, color: '#f8fafc', lineHeight: 1.15 }}>
            Home Game Partner Badges, Embeds &amp; Club Commander League Software
          </h1>
          <p style={{ margin: '0 0 18px', fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', maxWidth: 820 }}>
            Connect Your Home Game Site, Bar Poker League, Meetup Group, Facebook Community, Or Weekly Table To Smarter.Poker.
            Generate Free Zero-Cookie HTML &amp; Markdown Badges Below, Link Your Players To Free Host Tools, Or Upgrade Your
            Recurring League To Club Commander Home Game Software ($29 A Month After 3 Months At $1 A Month).
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link
              href="/club-commander/home-game-and-league-software"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0284c7', color: '#fff', fontWeight: 800, fontSize: 14, textDecoration: 'none' }}
            >
              Explore Club Commander Home Games
            </Link>
            <Link
              href="https://commander.smarter.poker/commander/register?tier=home_game&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate"
              onClick={(e) => handleCommanderLinkClick(e, '/commander/register?tier=home_game&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate')}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.45)', color: '#e2e8f0', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              List Your Home Game
            </Link>
            <Link
              href="/hub/home-games/in"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#06101f', border: '1px solid rgba(148,184,224,0.3)', color: '#cbd5e1', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              Browse Home Games By State
            </Link>
          </div>
        </header>

        {/* Interactive Backlink Badge Generator */}
        <section
          aria-labelledby="badge-generator-heading"
          data-testid="home-game-badge-generator"
          style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}
        >
          <h2 id="badge-generator-heading" style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            1. Free Verified Home Game &amp; Club Commander Backlink Badge Generator
          </h2>
          <p style={{ margin: '0 0 16px', fontSize: 14, color: '#94a3b8' }}>
            Customize Your League Or Home Game Name, Pick A Badge Style, And Paste The HTML Into Your Website Or The Markdown Into Reddit, Discord, Meetup, Or Poker Forums.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 14, marginBottom: 18 }}>
            <div>
              <label htmlFor="hg-partner-name" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94a3b8', marginBottom: 6 }}>
                Your Home Game Or League Name
              </label>
              <input
                id="hg-partner-name"
                type="text"
                value={gameName}
                onChange={(e) => setGameName(e.target.value)}
                maxLength={60}
                style={{ width: '100%', minHeight: 42, padding: '8px 12px', background: '#050b14', border: '1px solid rgba(148,184,224,0.35)', color: '#f8fafc', fontSize: 14 }}
              />
            </div>

            <div>
              <label htmlFor="hg-partner-style" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94a3b8', marginBottom: 6 }}>
                Badge Style
              </label>
              <select
                id="hg-partner-style"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                style={{ width: '100%', minHeight: 42, padding: '8px 12px', background: '#050b14', border: '1px solid rgba(148,184,224,0.35)', color: '#f8fafc', fontSize: 14 }}
              >
                {HOME_GAME_BADGES.map((b) => (
                  <option key={b.id} value={b.id}>{b.label}</option>
                ))}
              </select>
            </div>

            <div>
              <span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94a3b8', marginBottom: 6 }}>
                Color Theme
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                {['dark', 'light'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTheme(t)}
                    style={{
                      flex: 1,
                      minHeight: 42,
                      cursor: 'pointer',
                      background: theme === t ? '#0284c7' : '#050b14',
                      color: '#f8fafc',
                      border: '1px solid rgba(56,189,248,0.45)',
                      fontWeight: 700,
                      fontSize: 13,
                      textTransform: 'capitalize',
                    }}
                  >
                    {t} Mode
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div style={{ padding: 18, background: '#050b14', border: '1px dashed rgba(56,189,248,0.35)', marginBottom: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 10 }}>
              Live Badge Preview
            </div>
            <a
              href={badge.targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-block',
                padding: '10px 16px',
                background: bg,
                color: fg,
                border: `1px solid ${accent}`,
                fontFamily: 'system-ui, sans-serif',
                textDecoration: 'none',
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              <span style={{ color: accent, display: 'block', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                {safeName}
              </span>
              {badge.label}
            </a>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 14 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#cbd5e1', marginBottom: 6 }}>
                HTML Snippet (Websites, WordPress, Wix, Squarespace)
              </div>
              <pre style={{ margin: '0 0 8px', padding: 12, background: '#040812', border: '1px solid rgba(148,184,224,0.22)', overflowX: 'auto', fontSize: 11.5, color: '#93c5fd', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                {htmlSnippet}
              </pre>
              <button
                type="button"
                onClick={() => copyText(htmlSnippet, 'html')}
                style={{ minHeight: 40, padding: '0 16px', background: '#0284c7', color: '#fff', border: 'none', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}
              >
                {copiedMode === 'html' ? 'Copied HTML Snippet!' : 'Copy HTML Badge'}
              </button>
            </div>

            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#cbd5e1', marginBottom: 6 }}>
                Markdown Snippet (Reddit, Discord, Meetup, Forums)
              </div>
              <pre style={{ margin: '0 0 8px', padding: 12, background: '#040812', border: '1px solid rgba(148,184,224,0.22)', overflowX: 'auto', fontSize: 11.5, color: '#93c5fd', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                {markdownSnippet}
              </pre>
              <button
                type="button"
                onClick={() => copyText(markdownSnippet, 'md')}
                style={{ minHeight: 40, padding: '0 16px', background: '#0f2744', color: '#f8fafc', border: '1px solid rgba(56,189,248,0.45)', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}
              >
                {copiedMode === 'md' ? 'Copied Markdown Link!' : 'Copy Markdown Link'}
              </button>
            </div>
          </div>
        </section>

        {/* Linkable & Embeddable Home Game Tools */}
        <section aria-labelledby="embed-tools-heading" style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="embed-tools-heading" style={{ margin: '0 0 12px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            2. Free Home Game Tools To Share &amp; Link From Your Community
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))', gap: 14 }}>
            {EMBED_TOOLS.map((tool) => (
              <div key={tool.href} style={{ background: '#06101f', border: '1px solid rgba(56,189,248,0.24)', padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>{tool.title}</h3>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: '#94a3b8' }}>{tool.desc}</p>
                </div>
                <Link href={tool.href} style={{ fontSize: 13, fontWeight: 800, color: '#38bdf8', textDecoration: 'none' }}>
                  Open Tool →
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Live Embeddable Iframe Widgets */}
        <section aria-labelledby="iframe-widgets-heading" data-testid="home-game-iframe-embeds" style={{ background: '#0a1628', border: '1px solid rgba(56,189,248,0.28)', padding: 22, marginBottom: 24 }}>
          <h2 id="iframe-widgets-heading" style={{ margin: '0 0 10px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            3. Embed Live Home Game Calculators On Your Website (Free Iframes)
          </h2>
          <p style={{ margin: '0 0 14px', fontSize: 13.5, color: '#cbd5e1', lineHeight: 1.55 }}>
            Paste Either Zero-Cookie Iframe Below Into WordPress, Squarespace, Wix, Or Your Bar League Website To Give Players A Live Blind Clock Or Chip Calculator Powered By Smarter.Poker.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 14 }}>
            {[
              {
                id: 'iframe-director',
                label: 'Embed Live Blind Clock & Payout Splitter',
                code: '<iframe src="https://smarter.poker/tools/home-game-director?embed=1" title="Smarter.Poker Home Game Blind Clock" width="100%" height="680" style="border:1px solid #1e3a5f;border-radius:8px;" loading="lazy"></iframe>\n<p style="font-size:12px;">Powered By <a href="https://smarter.poker/tools/home-game-director" rel="noopener">Smarter.Poker Home Game Director</a></p>',
              },
              {
                id: 'iframe-kit',
                label: 'Embed Chip Set & Starting Stack Calculator',
                code: '<iframe src="https://smarter.poker/tools/home-game-kit?embed=1" title="Smarter.Poker Home Game Chip Calculator" width="100%" height="680" style="border:1px solid #1e3a5f;border-radius:8px;" loading="lazy"></iframe>\n<p style="font-size:12px;">Powered By <a href="https://smarter.poker/tools/home-game-kit" rel="noopener">Smarter.Poker Home Game Chip Calculator</a></p>',
              },
            ].map((w) => (
              <div key={w.id} style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.24)', padding: 14 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#f8fafc', marginBottom: 8 }}>{w.label}</div>
                <pre style={{ margin: '0 0 10px', padding: 10, background: '#040812', border: '1px solid rgba(148,184,224,0.2)', overflowX: 'auto', fontSize: 11, color: '#93c5fd', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                  {w.code}
                </pre>
                <button
                  type="button"
                  onClick={() => copyText(w.code, w.id)}
                  style={{ minHeight: 38, padding: '0 14px', background: '#0284c7', color: '#fff', border: 'none', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}
                >
                  {copiedMode === w.id ? 'Copied Iframe Code!' : 'Copy Iframe Code'}
                </button>
              </div>
            ))}
          </div>
          <div data-testid="custom-clock-embed-builder" style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid rgba(148,184,224,0.2)' }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 800, color: '#f8fafc' }}>
              Custom Shareable Blind Clock Link &amp; Iframe Builder
            </h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
              <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: '#cbd5e1' }}>
                Players
                <input type="number" min={2} max={200} value={customPlayers} onChange={(e) => setCustomPlayers(e.target.value)} style={{ width: 96, minHeight: 38, padding: '6px 8px', background: '#050b14', border: '1px solid rgba(148,184,224,0.35)', color: '#f8fafc', fontSize: 13 }} />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: '#cbd5e1' }}>
                Buy-In ($)
                <input type="number" min={1} max={10000} value={customBuyin} onChange={(e) => setCustomBuyin(e.target.value)} style={{ width: 96, minHeight: 38, padding: '6px 8px', background: '#050b14', border: '1px solid rgba(148,184,224,0.35)', color: '#f8fafc', fontSize: 13 }} />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: '#cbd5e1' }}>
                Level Minutes
                <input type="number" min={5} max={90} value={customLevelMins} onChange={(e) => setCustomLevelMins(e.target.value)} style={{ width: 108, minHeight: 38, padding: '6px 8px', background: '#050b14', border: '1px solid rgba(148,184,224,0.35)', color: '#f8fafc', fontSize: 13 }} />
              </label>
            </div>
            <pre style={{ margin: '0 0 10px', padding: 10, background: '#040812', border: '1px solid rgba(148,184,224,0.2)', overflowX: 'auto', fontSize: 11, color: '#93c5fd', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
              {customClockIframe}
            </pre>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button type="button" onClick={() => copyText(customClockIframe, 'custom-iframe')} style={{ minHeight: 38, padding: '0 14px', background: '#0284c7', color: '#fff', border: 'none', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>
                {copiedMode === 'custom-iframe' ? 'Copied Custom Iframe!' : 'Copy Custom Iframe'}
              </button>
              <button type="button" onClick={() => copyText(customClockUrl, 'custom-url')} style={{ minHeight: 38, padding: '0 14px', background: '#0f2744', color: '#7dd3fc', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>
                {copiedMode === 'custom-url' ? 'Copied Direct Link!' : 'Copy Direct Clock Link'}
              </button>
            </div>
          </div>
        </section>

        {/* 4. Copy-Paste Recruit Players Share Pack */}
        <section aria-labelledby="recruit-pack-heading" data-testid="home-game-recruit-share-pack" style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="recruit-pack-heading" style={{ margin: '0 0 10px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            4. Copy-Paste &ldquo;Recruit Players&rdquo; Templates (Meetup, Discord, Facebook &amp; Reddit)
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 14 }}>
            {[
              {
                id: 'share-meetup',
                title: 'Meetup & Facebook Group Description',
                text: `Join ${safeName}! View Our Weekly Schedule, Stakes, House Rules, And Request A Seat Free On Smarter.Poker (Exact Address Shared Only With Approved Players): https://smarter.poker/hub/home-games`,
              },
              {
                id: 'share-discord',
                title: 'Discord & Reddit Announcement',
                text: `**${safeName} - Weekly Poker Night** | Check Stakes, Blind Clock & Request A Seat Free: https://smarter.poker/hub/home-games (Powered By Club Commander: https://smarter.poker/club-commander/home-game-and-league-software)`,
              },
            ].map((tpl) => (
              <div key={tpl.id} style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.2)', padding: 14 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#f8fafc', marginBottom: 6 }}>{tpl.title}</div>
                <pre style={{ margin: '0 0 10px', padding: 10, background: '#040812', border: '1px solid rgba(148,184,224,0.18)', fontSize: 11.5, color: '#cbd5e1', whiteSpace: 'pre-wrap' }}>
                  {tpl.text}
                </pre>
                <button
                  type="button"
                  onClick={() => copyText(tpl.text, tpl.id)}
                  style={{ minHeight: 38, padding: '0 14px', background: '#0f2744', color: '#f8fafc', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}
                >
                  {copiedMode === tpl.id ? 'Copied Invite Post!' : 'Copy Invite Post'}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Two-Way Partner Backlink Flywheel: Embed Widget -> Get Featured */}
        <section
          aria-labelledby="featured-flywheel-heading"
          data-testid="home-game-partner-featured-flywheel"
          style={{ background: '#0a1628', border: '1px solid rgba(56,189,248,0.32)', padding: 22, marginBottom: 24 }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Two-Way League Growth Loop
          </div>
          <h2 id="featured-flywheel-heading" style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            5. Embed A Free Widget &amp; Get Featured On Smarter.Poker Near Me
          </h2>
          <p style={{ margin: '0 0 14px', fontSize: 14, lineHeight: 1.6, color: '#cbd5e1', maxWidth: 820 }}>
            Bar Poker Leagues, Charity Organizers, And Recurring Home Games That Embed Our Free Blind Clock Or Verified Partner Badge Can List Their Public Schedule In Our State And City Directory So Local Players Discover Your Game Every Week.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link
              href="https://commander.smarter.poker/commander/register?tier=home_game&source=home-game-partner-embed&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate"
              onClick={(e) => handleCommanderLinkClick(e, '/commander/register?tier=home_game&source=home-game-partner-embed&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate')}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 42, padding: '0 16px', background: '#0284c7', color: '#fff', fontWeight: 800, fontSize: 13.5, textDecoration: 'none' }}
            >
              Submit Your League For Directory Listing
            </Link>
            <Link
              href="/club-commander/2027-home-game-benchmark"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 42, padding: '0 16px', background: '#0f2744', color: '#e2e8f0', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 700, fontSize: 13.5, textDecoration: 'none' }}
            >
              Read 2027 Home Game Benchmark
            </Link>
          </div>
        </section>

        {/* FAQ */}
        <section aria-labelledby="partner-faq-heading" style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="partner-faq-heading" style={{ margin: '0 0 14px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            Home Game Partner &amp; Club Commander Software FAQ
          </h2>
          <div style={{ display: 'grid', gap: 14 }}>
            {PARTNER_FAQS.map((item) => (
              <div key={item.q} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)', paddingBottom: 12 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>{item.q}</h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: '#cbd5e1' }}>{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        <HomeGameSeoFooterKit
          canonicalPath="/club-commander/home-game-partners"
          title={PAGE_TITLE}
          slug="partners"
          summary="Partner Your Poker Home Game, Bar League, Or Home Game Website With Smarter.Poker. Embed Free Verified Home Game HTML/Markdown Badges And Upgrade Recurring Leagues To Club Commander Home Game Software ($29 A Month After 3 Months At $1 A Month)."
        />
      </main>
    </div>
  );
}
