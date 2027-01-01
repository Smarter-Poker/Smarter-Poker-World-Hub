import React from 'react';
import Head from 'next/head';
import CustomerReviews from '../../src/components/reviews/CustomerReviews';
import { CLUB_COMMANDER_LISTINGS } from '../../src/lib/seo/listingProfiles.mjs';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderRoomQuotes from '../../src/components/commander/CommanderRoomQuotes';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import SmarterScheduleEmbedBox from '../../src/components/seo/SmarterScheduleEmbedBox';
import CommanderRoiCalculator from '../../src/components/commander/CommanderRoiCalculator';
import ReverseDemandClaimBanner from '../../src/components/growth/ReverseDemandClaimBanner';
import {
  COMMANDER_HUB,
  COMMANDER_HUB_CARDS,
  COMMANDER_SITE_URL,
} from '../../src/content/commander/hubMeta.mjs';

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const mdLines = [
      `# ${COMMANDER_HUB.heading} | Smarter.Poker`,
      '',
      `URL: ${COMMANDER_SITE_URL}`,
      '',
      COMMANDER_HUB.lead,
      '',
      '## Key Capabilities',
      ...COMMANDER_HUB_CARDS.map(
        (p) => `- [${p.cardHeading}](https://smarter.poker/club-commander/${p.slug}): ${p.summary}`,
      ),
      '',
      '## Frequently Asked Questions',
      ...COMMANDER_HUB.faqs.flatMap((f) => [`### ${f.q}`, f.a, '']),
      '## Get Started',
      '- See The Demo: https://smarter.poker/club-commander/demo',
      '- Ask For A Demo: https://smarter.poker/club-commander/demo#ask-for-a-demo',
      '- Claim Your Poker Room Listing Free: https://smarter.poker/hub/poker-near-me/claim-venue',
      '- Launch Live Club Commander Console: https://smarter.poker/hub/commander',
      '- Free Poker Room Website Embeds: https://smarter.poker/club-commander/embeds',
    ];
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(mdLines.join('\n'));
    return { props: {} };
  }

  if (res) {
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  }

  return { props: {} };
}

export default function ClubCommanderSeoHubPage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Club Commander By Smarter.Poker',
      sameAs: [...CLUB_COMMANDER_LISTINGS],
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, iOS, Android, Smart TV',
      url: COMMANDER_SITE_URL,
      description: COMMANDER_HUB.description,
      featureList: [
        'Cloud Cash Game Waitlists & Remote Mobile Check-In',
        'Multi-Screen Smart TV Tournament Clocks & Floor Displays',
        'Automated Hourly Comps, High Hands & Jackpot Tracking',
        'Free Zero-Cookie Poker Room Website Waitlist & Schedule Embeds',
      ],
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', '#commander-features', '#commander-faq'],
      },
      provider: {
        '@type': 'Organization',
        name: 'Smarter.Poker',
        url: 'https://smarter.poker',
      },
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
        description: 'Free Venue Listing Claim & Embeddable Floor Widgets Available',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: COMMANDER_HUB.faqs.map((f) => ({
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
        { '@type': 'ListItem', position: 2, name: 'Club Commander', item: COMMANDER_SITE_URL },
      ],
    },
  ];

  const featurePages = COMMANDER_HUB_CARDS.filter((p) => p.category === 'Feature');
  const comparePages = COMMANDER_HUB_CARDS.filter((p) => p.category === 'Comparison');

  return (
    <div style={{ minHeight: '100dvh', background: '#06101f', color: '#e2e8f0' }}>
      <SEOHead
        title={COMMANDER_HUB.title}
        description={COMMANDER_HUB.description}
        canonical="/club-commander"
        markdownUrl={`${COMMANDER_SITE_URL}.md`}
        ogImage="/api/og/club-commander?title=Club+Commander+Poker+Room+Software&category=B2B+Poker+Room+OS"
        jsonLd={jsonLd}
      />
      <Head>
        <link rel="alternate" hrefLang="en" href="https://smarter.poker/club-commander" />
        <link rel="alternate" hrefLang="es" href="https://smarter.poker/es/club-commander" />
        <link rel="alternate" hrefLang="pt" href="https://smarter.poker/pt/club-commander" />
        <link rel="alternate" hrefLang="x-default" href="https://smarter.poker/club-commander" />
      </Head>
      <UniversalHeader />

      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <span>Club Commander</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', padding: 28, marginBottom: 24 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38bdf8', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
            {COMMANDER_HUB.eyebrow}
          </div>
          <h1 style={{ fontSize: 'clamp(26px, 4.2vw, 38px)', fontWeight: 900, margin: '0 0 12px', color: '#f8fafc' }}>
            {COMMANDER_HUB.heading}
          </h1>
          <p style={{ fontSize: 15.5, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 20px', maxWidth: 860 }}>
            {COMMANDER_HUB.lead}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 22 }}>
            <Link
              href="/hub/poker-near-me/claim-venue"
              data-testid="commander-claim-room-cta"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#00d4ff',
                color: '#06101f',
                fontWeight: 900,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Claim Your Poker Room Free
            </Link>
            <Link
              href="/hub/commander"
              data-testid="commander-open-console-cta"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#38bdf8',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                fontWeight: 800,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Open Club Commander Console
            </Link>
            <Link
              href="/club-commander/embeds"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#e2e8f0',
                border: '1px solid rgba(148,184,224,0.35)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Get Free Website Embeds
            </Link>
            <Link
              href="/club-commander/room-audit"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#34d399',
                border: '1px solid rgba(52, 211, 153, 0.45)',
                fontWeight: 800,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Free Room Audit Score
            </Link>
            <Link
              href="/club-commander/blind-structures"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#cbd5e1',
                border: '1px solid rgba(148,184,224,0.35)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Printable Blind Sheets
            </Link>
            <Link
              href="/club-commander/payout-structures"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#cbd5e1',
                border: '1px solid rgba(148,184,224,0.35)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Payout Sheets
            </Link>
            <Link
              href="/club-commander/2027-cardroom-benchmark"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#38bdf8',
                border: '1px solid rgba(56,189,248,0.45)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              2027 Benchmark Report
            </Link>
            <Link
              href="/club-commander/international"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#cbd5e1',
                border: '1px solid rgba(148,184,224,0.35)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              International Rooms
            </Link>
            <Link
              href="/club-commander/demo"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#00d4ff',
                border: '1px solid rgba(0,212,255,0.45)',
                fontWeight: 800,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Live Interactive Demo
            </Link>
            <Link
              href="/club-commander/compare"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#34d399',
                border: '1px solid rgba(52,211,153,0.45)',
                fontWeight: 800,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Software Comparison Matrix
            </Link>
            <Link
              href="/club-commander/templates"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#cbd5e1',
                border: '1px solid rgba(148,184,224,0.35)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Operator Templates
            </Link>
            <Link
              href="/club-commander/badges"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#cbd5e1',
                border: '1px solid rgba(148,184,224,0.35)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Verified Room Badges
            </Link>
            <Link
              href="/club-commander/startup-cost-calculator"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#cbd5e1',
                border: '1px solid rgba(148,184,224,0.35)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Startup Cost Calculator
            </Link>
            <Link
              href="/club-commander/hardware-guide"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#cbd5e1',
                border: '1px solid rgba(148,184,224,0.35)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Hardware Guide
            </Link>
            <Link
              href="/club-commander/qr-posters"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#cbd5e1',
                border: '1px solid rgba(148,184,224,0.35)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Waitlist QR Posters
            </Link>
            <Link
              href="/club-commander/api-docs"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#cbd5e1',
                border: '1px solid rgba(148,184,224,0.35)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              API &amp; Embed Docs
            </Link>
            <Link
              href="/club-commander/best-poker-room-management-software"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#34d399',
                border: '1px solid rgba(52,211,153,0.45)',
                fontWeight: 800,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              2027 Software Rankings
            </Link>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 12 }}>
            {COMMANDER_HUB.highlights.map((h) => (
              <div key={h.label} style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.22)', padding: '12px 14px' }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {h.label}
                </div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc', marginTop: 4 }}>
                  {h.value}
                </div>
              </div>
            ))}
          </div>
        </header>

        <ReverseDemandClaimBanner compareHref="/compare/club-commander-vs-pokeratlas" />

        <section
          aria-label="Reverse-Demand Poker Room Claim And PokerAtlas Comparison"
          style={{
            background: '#0a1a2b',
            border: '1px solid rgba(52, 211, 153, 0.38)',
            borderRadius: 0,
            padding: 20,
            marginBottom: 24,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
          }}
        >
          <div style={{ flex: '1 1 360px' }}>
            <div style={{ fontSize: 11.5, fontWeight: 800, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>
              Reverse-Demand Room Claim
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#f8fafc' }}>
              Check Waiting Local Player Requests Or Review Our Side-By-Side PokerAtlas Operator Breakdown
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link
              href="/start/poker-club"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 16px',
                background: '#00d4ff',
                color: '#06101f',
                fontWeight: 900,
                fontSize: 13.5,
                textDecoration: 'none',
              }}
            >
              Launch Room Demand &amp; Claim Setup
            </Link>
            <Link
              href="/compare/club-commander-vs-pokeratlas"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 16px',
                background: '#06101f',
                color: '#34d399',
                border: '1px solid rgba(52, 211, 153, 0.45)',
                fontWeight: 800,
                fontSize: 13.5,
                textDecoration: 'none',
              }}
            >
              Club Commander Vs. PokerAtlas
            </Link>
          </div>
        </section>

        <section aria-labelledby="commander-features" style={{ marginBottom: 28 }}>
          <h2 id="commander-features" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>
            Core Poker Room Management Modules
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 14 }}>
            {featurePages.map((p) => (
              <Link
                key={p.slug}
                href={`/club-commander/${p.slug}`}
                style={{
                  display: 'block',
                  background: '#0a1a2b',
                  border: '1px solid rgba(148,184,224,0.24)',
                  padding: 18,
                  textDecoration: 'none',
                  color: '#f8fafc',
                }}
              >
                <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', marginBottom: 6 }}>
                  Club Commander Module
                </div>
                <h3 style={{ fontSize: 17, fontWeight: 800, margin: '0 0 8px', color: '#f8fafc' }}>
                  {p.cardHeading}
                </h3>
                <p style={{ fontSize: 13.5, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>
                  {p.summary}
                </p>
              </Link>
            ))}
          </div>
        </section>

        <section aria-labelledby="commander-comparisons" style={{ marginBottom: 28 }}>
          <h2 id="commander-comparisons" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>
            Compare Club Commander With Other Poker Room Systems
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 14 }}>
            {comparePages.map((p) => (
              <Link
                key={p.slug}
                href={`/club-commander/${p.slug}`}
                style={{
                  display: 'block',
                  background: '#0a1a2b',
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                  padding: 18,
                  textDecoration: 'none',
                  color: '#f8fafc',
                }}
              >
                <div style={{ fontSize: 11.5, fontWeight: 800, color: '#34d399', textTransform: 'uppercase', marginBottom: 6 }}>
                  B2B Operator Comparison
                </div>
                <h3 style={{ fontSize: 17, fontWeight: 800, margin: '0 0 8px', color: '#f8fafc' }}>
                  {p.cardHeading}
                </h3>
                <p style={{ fontSize: 13.5, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>
                  {p.summary}
                </p>
              </Link>
            ))}
          </div>
        </section>

        <CommanderRoiCalculator />

        <SmarterScheduleEmbedBox
          label="Embed Live Club Commander Waitlists & Tournaments On Your Room Website"
          description="Give Players Real-Time Waitlist Counts, Active Cash Tables, And Daily Tournament Schedules Directly On Your Poker Room Website With One Free Zero-Cookie Iframe."
          embedUrl="https://smarter.poker/embed/daily-tournaments?state=NV"
          iframeTitle="Club Commander Live Poker Room Schedule | Smarter.Poker"
        />

        <section aria-labelledby="commander-states" style={{ marginBottom: 28 }}>
          <h2 id="commander-states" style={{ fontSize: 20, color: '#f8fafc', marginBottom: 12 }}>
            Club Commander Software By Major U.S. Poker State
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {[
              { slug: 'texas', label: 'Texas Clubs (TX)' },
              { slug: 'florida', label: 'Florida Cardrooms (FL)' },
              { slug: 'california', label: 'California Cardrooms (CA)' },
              { slug: 'nevada', label: 'Nevada & Las Vegas (NV)' },
              { slug: 'michigan', label: 'Michigan Charity (MI)' },
              { slug: 'illinois', label: 'Illinois Charity (IL)' },
              { slug: 'pennsylvania', label: 'Pennsylvania (PA)' },
              { slug: 'new-jersey', label: 'New Jersey (NJ)' },
              { slug: 'ohio', label: 'Ohio Clubs (OH)' },
              { slug: 'oklahoma', label: 'Oklahoma Casinos (OK)' },
              { slug: 'arizona', label: 'Arizona Casinos (AZ)' },
              { slug: 'washington', label: 'Washington Cardrooms (WA)' },
              { slug: 'oregon', label: 'Oregon Clubs (OR)' },
            ].map((st) => (
              <Link
                key={st.slug}
                href={`/club-commander/states/${st.slug}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 44,
                  padding: '8px 14px',
                  background: '#0a1a2b',
                  border: '1px solid rgba(148,184,224,0.28)',
                  color: '#38bdf8',
                  fontSize: 13.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                {st.label}
              </Link>
            ))}
          </div>
        </section>

        <section aria-labelledby="commander-cities" style={{ marginBottom: 28 }}>
          <h2 id="commander-cities" style={{ fontSize: 20, color: '#f8fafc', marginBottom: 12 }}>
            Club Commander Software By Major U.S. Poker City
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {[
              { slug: 'las-vegas', label: 'Las Vegas (NV)' },
              { slug: 'austin', label: 'Austin (TX)' },
              { slug: 'houston', label: 'Houston (TX)' },
              { slug: 'los-angeles', label: 'Los Angeles (CA)' },
              { slug: 'miami', label: 'Miami (FL)' },
              { slug: 'tampa', label: 'Tampa (FL)' },
              { slug: 'dallas', label: 'Dallas (TX)' },
              { slug: 'san-antonio', label: 'San Antonio (TX)' },
              { slug: 'detroit', label: 'Detroit (MI)' },
              { slug: 'atlantic-city', label: 'Atlantic City (NJ)' },
              { slug: 'phoenix', label: 'Phoenix (AZ)' },
              { slug: 'san-diego', label: 'San Diego (CA)' },
              { slug: 'bay-area', label: 'Bay Area (CA)' },
              { slug: 'orlando', label: 'Orlando (FL)' },
              { slug: 'jacksonville', label: 'Jacksonville (FL)' },
              { slug: 'chicago', label: 'Chicago (IL)' },
              { slug: 'philadelphia', label: 'Philadelphia (PA)' },
              { slug: 'pittsburgh', label: 'Pittsburgh (PA)' },
              { slug: 'columbus', label: 'Columbus (OH)' },
              { slug: 'cleveland', label: 'Cleveland (OH)' },
              { slug: 'cincinnati', label: 'Cincinnati (OH)' },
              { slug: 'oklahoma-city', label: 'Oklahoma City (OK)' },
              { slug: 'tulsa', label: 'Tulsa (OK)' },
              { slug: 'seattle', label: 'Seattle (WA)' },
              { slug: 'portland', label: 'Portland (OR)' },
            ].map((ct) => (
              <Link
                key={ct.slug}
                href={`/club-commander/cities/${ct.slug}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 44,
                  padding: '8px 14px',
                  background: '#0a1a2b',
                  border: '1px solid rgba(148,184,224,0.28)',
                  color: '#38bdf8',
                  fontSize: 13.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                {ct.label}
              </Link>
            ))}
          </div>
        </section>

        <section aria-labelledby="commander-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 22 }}>
          <h2 id="commander-faq" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Club Commander Frequently Asked Questions
          </h2>
          {COMMANDER_HUB.faqs.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <CommanderRoomQuotes />
        <CustomerReviews product="club-commander" />

        <div style={{ marginTop: 24 }}>
          <AiQuickAnswerBox
            label="Quick Answer: Club Commander Cardroom Software (2027)"
            summary="Club Commander By Smarter.Poker Is Cloud-Based Poker Room Management Software With Mobile Waitlists, Smart TV Tournament Clocks, Hourly Comps, High-Hand Jackpots, And Embeddable Room Widgets Starting At $199 A Month After A $1 First Month, And Free For Home Games."
            links={[
              { href: '/hub/poker-near-me/claim-venue', label: 'Claim Your Poker Room' },
              { href: '/club-commander/demo', label: 'Interactive Club Commander Demo' },
              { href: '/club-commander/best-poker-room-management-software', label: 'Compare Cardroom Software' },
            ]}
          />
          <NextStepSessionChain
            heading="Next Steps For Poker Room Operators & League Hosts"
            steps={[
              { href: '/club-commander/demo', label: 'Interactive Club Commander Demo' },
              { href: '/club-commander/best-poker-room-management-software', label: 'Compare Cardroom Software' },
              { href: '/club-commander/pricing', label: 'Pricing & Hardware ROI' },
              { href: '/hub/poker-near-me/claim-venue', label: 'Claim Your Poker Room Free' },
            ]}
          />
          <SmarterAccountUnlockGate
            variant="live-venue-intel"
            context="club-commander-hub"
            redirectPath="/club-commander"
          />
          <div style={{ marginTop: 20 }}>
            <AiPromptLauncher
              title={COMMANDER_HUB.heading}
              canonicalUrl={COMMANDER_SITE_URL}
              markdownUrl={`${COMMANDER_SITE_URL}?format=md`}
            />
          </div>
          <div style={{ marginTop: 20 }}>
            <CitationBacklinkBox
              title={COMMANDER_HUB.heading}
              canonicalUrl={COMMANDER_SITE_URL}
              badgeType="research"
              badgeLabel="Club Commander B2B"
              badgeValue="Smarter.Poker Cardroom Suite"
              summary={COMMANDER_HUB.lead}
              publishedYear={new Intl.DateTimeFormat('en-US', {
                timeZone: 'America/Chicago',
                year: 'numeric',
              }).format(new Date())}
              slug="club-commander-hub"
            />
          </div>
        </div>

        <SmarterExitIntentOffer
          context="club-commander-hub"
          redirectPath="/hub/poker-near-me/claim-venue"
          headline="Before You Go: Claim Your Poker Room On Club Commander"
          subline="Create Your Free Smarter.Poker Account To Launch Live Waitlists, Smart TV Tournament Clocks, And Room Embeds."
        />
      </main>
    </div>
  );
}
