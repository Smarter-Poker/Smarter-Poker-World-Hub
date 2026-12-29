import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import PublicListingCode from '../../src/components/home-games/PublicListingCode';
import { publicPosterUrl } from '../../src/lib/home-games/publicPoster.mjs';
import { campaignProfile, safeCampaignText, verifyCampaign } from '../../src/lib/home-games/promotion.mjs';
import { gameStart, gamesAhead } from '../../src/lib/home-games/playerSchedule.mjs';
import Link from 'next/link';
import Head from 'next/head';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../src/components/poker-near-me/PokerNearMeFamilyNav';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import { buildHomeGameInviteKit } from '../../src/lib/home-games/homeGameSolvers.mjs';
import { safeCopyToClipboard } from '../../src/lib/clipboard';

const PAGE_URL = 'https://smarter.poker/club-commander/home-game-qr-poster';
const PAGE_TITLE = 'Printable Home Game QR Table Tent & Bar League Poster';
const PAGE_DESC =
  'Generate A Free Printable 1-Page Home Poker Game Table Tent Or Bar League Wall Poster With Your Schedule, Stakes, And Smarter.Poker Seat Request Link.';

const POSTER_FAQS = [
  {
    q: 'How Do Hosts Use The Printable Home Game QR Table Tent?',
    a: 'Enter Your Home Game Or Bar League Name, City, Schedule, Stakes, And Smarter.Poker Page URL Above, Then Click Print Poster. Place It Near Your Poker Table Or Bar Registration Desk So New Players Can Join Your Roster And Waitlist On Their Phone.',
  },
  {
    q: 'Does The Poster Reveal My Private Street Address?',
    a: 'No. Print Only Your City Or Neighborhood On The Poster. Players Must Contact The Host Directly For The Address.',
  },
  {
    q: 'Is The Printable Table Tent Free For Home Game Hosts?',
    a: 'Yes. The Printable Poster Tool And Listing Your Home Game In The Directory Are Free For Hosts And Players. Recurring Leagues Can Upgrade To Club Commander Home Game Software ($49 A Month After A $1 First Month).',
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
      '## How It Works',
      '1. Enter Your Home Game Or Bar League Name, City, Stakes, Schedule, And Smarter.Poker URL.',
      '2. Click Print 1-Page Poster To Print Or Save As PDF For Your Poker Room Wall Or Bar Table.',
      '3. Players Visit Your Smarter.Poker Link To View Stakes, Request A Seat, And Join The Waitlist.',
      '',
      '## Related Home Game Host Tools',
      '- Home Game Partner Badges: https://smarter.poker/club-commander/home-game-partners',
      '- Printable Rules & Invite Templates: https://smarter.poker/club-commander/home-game-templates',
      '- Club Commander Home Game Software ($49 A Month After A $1 First Month): https://smarter.poker/club-commander/home-game-and-league-software',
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

export default function HomeGameQrPosterPage() {
  const router = useRouter();
  const slug = router.query?.group;
  const [gameName, setGameName] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [scheduleLabel, setScheduleLabel] = useState('');
  const [stakesLabel, setStakesLabel] = useState('');
  const [gameSlug, setGameSlug] = useState('hub/home-games');
  const [ready, setReady] = useState(null);
  const [verified, setVerified] = useState(null);
  const [checking, setChecking] = useState(false);
  const [attempt, retry] = useState(0);
  const printing = useRef(null);
  const [problem, setProblem] = useState('');
  const [copiedInvite, setCopiedInvite] = useState('');
  const shareUrl = publicPosterUrl(gameSlug);
  const inviteKit = buildHomeGameInviteKit({
    gameName: gameName || 'Friday Night Poker Home Game',
    cityState: locationLabel || 'Local Area',
    schedule: scheduleLabel || 'Weekly Game Night',
    stakes: stakesLabel || '$1/$2 NLH Or $50 Freezeout',
    listingUrl: shareUrl || 'https://smarter.poker/hub/home-games',
  });
  useEffect(() => {
    if (typeof slug === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(slug)) setGameSlug('hub/home-games/' + slug);
  }, [slug]);
  useEffect(() => {
    setVerified(null);
    setChecking(false);
    setProblem('');
    if (!shareUrl || shareUrl.endsWith('/home-games')) return;
    const controller = new AbortController();
    const profile = shareUrl.split('/').pop();
    const timeout = setTimeout(() => {
      controller.abort();
      setProblem('Listing Check Timed Out. Try Again.');
    }, 15000);
    const delay = setTimeout(async () => {
      try {
        const response = await fetch('/api/public/home-games/' + profile + '?preview=1', {credentials:'omit',signal:controller.signal,cache:'no-store'});
        const body = await response.json();
        if (controller.signal.aborted) return;
        const group = response.ok && campaignProfile(body,body?.data?.group?.id,shareUrl);
        if (!group) throw Error('Unavailable');
        const ahead = gamesAhead(Array.isArray(body?.data?.upcoming_games) ? body.data.upcoming_games : [], body?.data?.group?.timezone);
        const nextGame = ahead.find((g) => ['scheduled', 'confirmed'].includes(g?.status) && gameStart(g, g?.timezone || body?.data?.group?.timezone) > Date.now()) || null;
        const nextStartMs = nextGame ? gameStart(nextGame, nextGame?.timezone || body?.data?.group?.timezone) : null;
        setGameName(group.name);
        setLocationLabel(group.area);
        setStakesLabel(group.format);
        setScheduleLabel(group.when);
        setVerified({url:shareUrl,id:body.data.group.id,profile:group,nextStartMs});
      } catch {
        if (!controller.signal.aborted) setProblem('This Listing Could Not Be Verified. Check Its Public Visibility In Commander.');
      } finally {
        clearTimeout(timeout);
      }
    }, 300);
    return () => { controller.abort(); clearTimeout(delay); clearTimeout(timeout); };
  }, [shareUrl,attempt]);
  useEffect(() => () => {
    printing.current?.abort();
    printing.current = null;
  }, [shareUrl]);
  const valid = shareUrl && (shareUrl.endsWith('/home-games') || shareUrl === verified?.url);
  const safe = [gameName, locationLabel, scheduleLabel, stakesLabel].every(value => !value.trim() || !!safeCampaignText(value));
  const canPrint = valid && safe && ready === shareUrl && gameName.trim();
  async function printPoster() {
    if (!canPrint || printing.current) return;
    const request = new AbortController();
    const timer = window.setTimeout(() => request.abort(),15000);
    printing.current = request;
    setChecking(true);
    setProblem('');
    try {
      if (shareUrl === verified?.url) {
        const current = await verifyCampaign(verified.id,shareUrl,request.signal);
        if (printing.current !== request) return;
        if (!current || JSON.stringify(current)!==JSON.stringify(verified.profile)) {
          setVerified(null);
          setProblem('Listing Changed Or Unavailable. Refresh To Review Before Printing.');
          return;
        }
      }
      if (request.signal.aborted || typeof window.print !== 'function') throw Error('Unavailable');
      window.print();
    } catch {
      if (printing.current === request) setProblem('Could Not Verify Or Print. Check Your Connection And Try Again.');
    } finally {
      window.clearTimeout(timer);
      if (printing.current === request) {
        printing.current = null;
        setChecking(false);
      }
    }
  }
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      '@id': `${PAGE_URL}#software`,
      isPartOf: { '@id': 'https://smarter.poker/club-commander#software' },
      provider: { '@type': 'Organization', '@id': 'https://smarter.poker/#organization', name: 'Smarter.Poker', url: 'https://smarter.poker' },
      name: 'Smarter.Poker Home Game Printable Table Tent & Poster Builder',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: PAGE_URL,
      description: PAGE_DESC,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: POSTER_FAQS.map((item) => ({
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
        { '@type': 'ListItem', position: 3, name: 'Printable QR Poster', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#050b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={`${PAGE_TITLE} | Smarter.Poker`}
        description={PAGE_DESC}
        canonical={PAGE_URL}
        ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(PAGE_TITLE)}&statLabel=POSTER&statValue=PRINT+FREE`}
      />
      <Head>
        <link
          rel="alternate"
          type="application/rss+xml"
          title="Home Game QR Poster & Printables Updates - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
        <link
          rel="alternate"
          type="application/feed+json"
          title="Home Game QR Poster & Printables JSON Feed - Smarter.Poker"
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
          <span style={{ color: '#f8fafc' }}>Printable QR Poster</span>
        </nav>

        <header style={{ background: '#0a1628', border: '1px solid rgba(56,189,248,0.32)', padding: '24px 22px', marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>
            Free Host Print Tool
          </div>
          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(1.6rem, 3.2vw, 2.3rem)', fontWeight: 900, color: '#f8fafc', lineHeight: 1.15 }}>
            Printable Home Game QR Table Tent &amp; Bar League Poster
          </h1>
          <p style={{ margin: '0 0 16px', fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', maxWidth: 820 }}>
            Customize Your Home Game Or Bar League Details Below And Print A Clean 1-Page Table Tent Or Wall Flyer
            With Your Smarter.Poker Seat Request Link.
          </p>
        </header>

        <section
          aria-label="Poster Builder"
          data-testid="home-game-qr-poster-builder"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))', gap: 20, marginBottom: 24 }}
        >
          <div style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 20, display: 'grid', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#f8fafc' }}>Customize Poster Details</h2>
            <div>
              <label htmlFor="poster-name" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94a3b8', marginBottom: 4 }}>Game Or League Name</label>
              <input disabled={checking} id="poster-name" type="text" value={gameName} onChange={(e) => setGameName(e.target.value)} maxLength={64} style={{ width: '100%', minHeight: 44, padding: '8px 10px', background: '#050b14', border: '1px solid rgba(148,184,224,0.35)', color: '#f8fafc', fontSize: 14 }} />
            </div>
            <div>
              <label htmlFor="poster-city" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94a3b8', marginBottom: 4 }}>City &amp; State (No Street Address)</label>
              <input disabled={checking} id="poster-city" type="text" value={locationLabel} onChange={(e) => setLocationLabel(e.target.value)} maxLength={48} style={{ width: '100%', minHeight: 44, padding: '8px 10px', background: '#050b14', border: '1px solid rgba(148,184,224,0.35)', color: '#f8fafc', fontSize: 14 }} />
            </div>
            <div>
              <label htmlFor="poster-sched" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94a3b8', marginBottom: 4 }}>Schedule</label>
              <input disabled={checking} id="poster-sched" type="text" value={scheduleLabel} onChange={(e) => setScheduleLabel(e.target.value)} maxLength={48} style={{ width: '100%', minHeight: 44, padding: '8px 10px', background: '#050b14', border: '1px solid rgba(148,184,224,0.35)', color: '#f8fafc', fontSize: 14 }} />
            </div>
            <div>
              <label htmlFor="poster-stakes" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94a3b8', marginBottom: 4 }}>Stakes &amp; Format</label>
              <input disabled={checking} id="poster-stakes" type="text" value={stakesLabel} onChange={(e) => setStakesLabel(e.target.value)} maxLength={64} style={{ width: '100%', minHeight: 44, padding: '8px 10px', background: '#050b14', border: '1px solid rgba(148,184,224,0.35)', color: '#f8fafc', fontSize: 14 }} />
            </div>
            <div>
              <label htmlFor="poster-slug" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94a3b8', marginBottom: 4 }}>Smarter.Poker Game Path Or URL</label>
              <input disabled={checking} id="poster-slug" type="text" value={gameSlug} onChange={(e) => setGameSlug(e.target.value)} maxLength={150} style={{ width: '100%', minHeight: 44, padding: '8px 10px', background: '#050b14', border: '1px solid rgba(148,184,224,0.35)', color: '#f8fafc', fontSize: 14 }} />
            </div>
            <p role="status">{!safe ? 'Remove Street Addresses, Codes And Links From Poster Text.' : !shareUrl ? 'Use A Public Smarter.Poker Home Games Link Without Parameters.' : problem || (!valid ? 'Checking Public Listing…' : 'Review The Poster Before Printing. Leave Addresses And Entry Instructions Out.')}</p>
            {problem && !valid && shareUrl && <button className="cmd-btn cmd-btn-secondary" type="button"
              onClick={() => retry(value => value+1)}>Refresh Listing</button>}
            <button
              type="button"
              disabled={!canPrint || checking}
              onClick={printPoster}
              style={{ minHeight: 44, padding: '0 18px', background: '#0284c7', color: '#fff', border: 'none', fontWeight: 800, fontSize: 14, cursor: 'pointer', marginTop: 6 }}
            >
              {checking ? 'Checking Public Listing…' : 'Print 1-Page Table Poster / Save PDF'}
            </button>
            <button
              type="button"
              data-testid="home-game-ics-download"
              disabled={!canPrint || checking || !verified?.nextStartMs}
              onClick={() => {
                if (!safe || !valid || !shareUrl || !verified?.nextStartMs) return;
                const cleanIcs = (v) => String(v || '').replace(/[\r\n,;\\]/g, ' ').trim();
                const startDate = new Date(verified.nextStartMs);
                const endDate = new Date(verified.nextStartMs + 4 * 3600000);
                const fmtUtc = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}T${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}00Z`;
                const dtStamp = fmtUtc(new Date());
                const dtStart = fmtUtc(startDate);
                const dtEnd = fmtUtc(endDate);
                const ics = [
                  'BEGIN:VCALENDAR',
                  'VERSION:2.0',
                  'PRODID:-//Smarter.Poker//Home Games Calendar//EN',
                  'BEGIN:VEVENT',
                  `UID:sp-hg-${verified.id || 'room'}-${dtStart}@smarter.poker`,
                  `DTSTAMP:${dtStamp}`,
                  `DTSTART:${dtStart}`,
                  `DTEND:${dtEnd}`,
                  `SUMMARY:${cleanIcs(gameName || 'Poker Home Game')}`,
                  `LOCATION:${cleanIcs(locationLabel)}`,
                  `DESCRIPTION:${cleanIcs(`${scheduleLabel} | ${stakesLabel} | Request A Seat Free: ${shareUrl}`)}`,
                  `URL:${shareUrl}`,
                  'END:VEVENT',
                  'END:VCALENDAR',
                ].join('\r\n');
                const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'smarter-poker-home-game.ics';
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
              style={{ minHeight: 44, padding: '0 18px', background: '#0f2744', color: '#e2e8f0', border: '1px solid rgba(56,189,248,0.45)', fontWeight: 800, fontSize: 13.5, cursor: 'pointer' }}
            >
              {verified?.nextStartMs ? 'Download .ICS Calendar Invite' : 'Schedule An Upcoming Game For .ICS Invite'}
            </button>
            {canPrint && shareUrl && (() => {
              const slugMatch = /\/hub\/home-games\/([^/?#]+)/i.exec(shareUrl);
              if (!slugMatch) return null;
              const webcalHref = `webcal://smarter.poker/api/public/home-games/${encodeURIComponent(slugMatch[1])}/calendar.ics`;
              const shortHref = `https://smarter.poker/hg/${encodeURIComponent(slugMatch[1])}`;
              return (
                <>
                  <a
                    href={webcalHref}
                    style={{ minHeight: 44, padding: '10px 18px', background: '#071931', color: '#8fd3ff', border: '1px solid rgba(56,189,248,0.45)', fontWeight: 800, fontSize: 13.5, textAlign: 'center', textDecoration: 'none' }}
                  >
                    Subscribe To Live Group Calendar (Webcal)
                  </a>
                  <a
                    href={shortHref}
                    style={{ minHeight: 44, padding: '10px 14px', background: '#06101f', color: '#cbd5e1', border: '1px solid rgba(148,184,224,0.35)', fontWeight: 700, fontSize: 12.5, textAlign: 'center', textDecoration: 'none' }}
                  >
                    Short Table-Tent Link: Smarter.Poker/Hg/{slugMatch[1]}
                  </a>
                </>
              );
            })()}
            <div data-testid="home-game-invite-copy-bar" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                disabled={!safe}
                onClick={async () => {
                  if (!safe) return;
                  const ok = await safeCopyToClipboard(inviteKit.smsWhatsappText);
                  if (ok) {
                    setCopiedInvite('sms');
                    setTimeout(() => setCopiedInvite(''), 2500);
                  }
                }}
                style={{ flex: '1 1 140px', minHeight: 44, padding: '0 12px', background: '#06101f', color: '#7dd3fc', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
              >
                {copiedInvite === 'sms' ? 'Copied SMS/WhatsApp!' : 'Copy SMS / WhatsApp Invite'}
              </button>
              <button
                type="button"
                disabled={!safe}
                onClick={async () => {
                  if (!safe) return;
                  const ok = await safeCopyToClipboard(inviteKit.discordMarkdown);
                  if (ok) {
                    setCopiedInvite('discord');
                    setTimeout(() => setCopiedInvite(''), 2500);
                  }
                }}
                style={{ flex: '1 1 140px', minHeight: 44, padding: '0 12px', background: '#06101f', color: '#cbd5e1', border: '1px solid rgba(148,184,224,0.35)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
              >
                {copiedInvite === 'discord' ? 'Copied Discord Invite!' : 'Copy Discord Invite'}
              </button>
              <button
                type="button"
                disabled={!shareUrl}
                onClick={async () => {
                  if (!shareUrl) return;
                  const ok = await safeCopyToClipboard(shareUrl);
                  if (ok) {
                    setCopiedInvite('url');
                    setTimeout(() => setCopiedInvite(''), 2500);
                  }
                }}
                style={{ flex: '1 1 140px', minHeight: 44, padding: '0 12px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56,189,248,0.45)', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}
              >
                {copiedInvite === 'url' ? 'Copied Share URL!' : 'Copy Share URL'}
              </button>
            </div>
          </div>

          <style>{`@media print {body *:not(:has(#hg-printable)):not(#hg-printable):not(#hg-printable *) {display:none!important} body *:has(#hg-printable){display:block!important;margin:0!important;padding:0!important;height:auto!important;min-height:0!important;overflow:visible!important} #hg-printable{width:100%;break-inside:avoid}}`}</style>
          <div id="hg-printable" style={{ minWidth:0, overflowWrap:'anywhere', background: '#ffffff', color: '#0f172a', border: '3px solid #0284c7', padding: 28, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'center' }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 900, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.14em', marginBottom: 8 }}>
                Powered By Smarter.Poker &amp; Club Commander
              </div>
              <h2 style={{ margin: '0 0 8px', fontSize: 28, fontWeight: 900, color: '#0f172a', lineHeight: 1.15 }}>
                {safe && valid && gameName || 'Home Game'}
              </h2>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#334155', marginBottom: 14 }}>
                {safe && valid && locationLabel}
              </div>
              <div style={{ padding: '12px 16px', background: '#f1f5f9', border: '1px solid #cbd5e1', marginBottom: 16 }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a' }}>{safe && valid && scheduleLabel}</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#475569', marginTop: 4 }}>{safe && valid && stakesLabel}</div>
              </div>
            </div>
            <div style={{ borderTop: '2px dashed #94a3b8', paddingTop: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
                Scan For Public Game Details
              </div>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', wordBreak: 'break-all', fontFamily: 'monospace' }}>
                {valid && safe && <PublicListingCode url={shareUrl} onReady={setReady}/>}
                {valid && safe && shareUrl}
              </div>
              <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 8 }}>
                General Area Only. Contact The Host Directly For The Address.
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="poster-faq-heading" style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="poster-faq-heading" style={{ margin: '0 0 14px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            Printable Home Game Poster FAQ
          </h2>
          <div style={{ display: 'grid', gap: 14 }}>
            {POSTER_FAQS.map((item) => (
              <div key={item.q} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)', paddingBottom: 12 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>{item.q}</h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: '#cbd5e1' }}>{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        <HomeGameSeoFooterKit
          canonicalPath="/club-commander/home-game-qr-poster"
          title={PAGE_TITLE}
          slug="home-game-qr-poster"
          summary="Print A Free 1-Page Home Poker Game Table Tent Or Bar League Wall Poster With Your Smarter.Poker Seat Request Link. Upgrade Recurring Games To Club Commander Home Game Software ($49 A Month After A $1 First Month)."
        />
      </main>
    </div>
  );
}
