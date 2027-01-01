import React from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import SmarterScheduleEmbedBox from '../../src/components/seo/SmarterScheduleEmbedBox';
import CommanderRoiCalculator from '../../src/components/commander/CommanderRoiCalculator';
import CommanderEmbedBuilder from '../../src/components/commander/CommanderEmbedBuilder';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import CarriedComparison from '../../src/components/seo/CarriedComparison';
import { carriedComparisonFor, carriedComparisonMarkdown } from '../../src/lib/seo/carriedComparison.mjs';
import {
  COMMANDER_PAGES,
  COMMANDER_SITE_URL,
  findCommanderPage,
} from '../../src/content/commander/seoCatalog.mjs';
import CompetitorSources from '../../src/components/compare/CompetitorSources';
import { competitorSourcesMarkdown } from '../../src/content/compare/competitorSources.mjs';

export async function getServerSideProps({ params, req, res, query }) {
  const slug = String(params?.slug || '').trim().toLowerCase();
  const page = findCommanderPage(slug);
  if (!page) {
    return { notFound: true };
  }

  const pageUrl = `${COMMANDER_SITE_URL}/${page.slug}`;
  const carried = carriedComparisonFor(`/club-commander/${page.slug}`);
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const mdLines = [
      `# ${page.heading} | Smarter.Poker`,
      '',
      `URL: ${pageUrl}`,
      '',
      '## Quick Answer (2027)',
      page.lead,
      '',
      '## Key Capabilities',
      ...page.bullets.map((b) => `- ${b}`),
      '',
      ...(Array.isArray(page.comparisonRows)
        ? [
            '## Side-By-Side Comparison',
            '| Capability | Club Commander | Other System |',
            '| --- | --- | --- |',
            ...page.comparisonRows.map((r) => `| ${r.feature} | ${r.commander} | ${r.competitor} |`),
            '',
            ...competitorSourcesMarkdown(page.checked),
            '',
          ]
        : []),
      '## Frequently Asked Questions',
      ...page.faqs.flatMap((f) => [`### ${f.q}`, f.a, '']),
      ...carriedComparisonMarkdown(carried),
      '## Related Club Commander Links',
      `- [Club Commander Overview](${COMMANDER_SITE_URL})`,
      '- [Claim Your Poker Room Free](https://smarter.poker/hub/poker-near-me/claim-venue)',
      '- [Open Live Club Commander Console](https://smarter.poker/hub/commander)',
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

  return { props: { slug: page.slug, carried } };
}

export default function ClubCommanderDetailPage({ slug, carried = null }) {
  const page = findCommanderPage(slug) || COMMANDER_PAGES[0];
  const pageUrl = `${COMMANDER_SITE_URL}/${page.slug}`;
  const related = COMMANDER_PAGES.filter((p) => p.slug !== page.slug);

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      '@id': `${pageUrl}#software`,
      name: `Club Commander - ${page.title}`,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, iOS, Android, Smart TV',
      url: pageUrl,
      isPartOf: { '@id': 'https://smarter.poker/club-commander#software' },
      description: page.description,
      featureList: page.bullets,
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', '#commander-capabilities', '#commander-page-faq'],
      },
      provider: {
        '@type': 'Organization',
        '@id': 'https://smarter.poker/#organization',
        name: 'Smarter.Poker',
        url: 'https://smarter.poker',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [...page.faqs, ...(carried?.faqs || [])].map((f) => ({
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
        { '@type': 'ListItem', position: 3, name: page.title, item: pageUrl },
      ],
    },
    ...(page.slug === '2027-home-game-benchmark'
      ? [
          {
            '@context': 'https://schema.org',
            '@type': 'Dataset',
            name: '2027 State Of Home Poker Games Open-Data Benchmark',
            description: page.description,
            url: pageUrl,
            license: 'https://creativecommons.org/licenses/by/4.0/',
            creator: {
              '@type': 'Organization',
              '@id': 'https://smarter.poker/#organization',
              name: 'Smarter.Poker',
              url: 'https://smarter.poker',
            },
            distribution: [
              {
                '@type': 'DataDownload',
                encodingFormat: 'application/json',
                contentUrl: 'https://smarter.poker/api/ai/home-games?dataset=2027',
              },
              {
                '@type': 'DataDownload',
                encodingFormat: 'text/csv',
                contentUrl: 'https://smarter.poker/api/ai/home-games?dataset=2027&format=csv',
              },
            ],
          },
        ]
      : []),
    ...(Array.isArray(page.howToSteps) && page.howToSteps.length > 0
      ? [
          {
            '@context': 'https://schema.org',
            '@type': 'HowTo',
            name: page.heading,
            description: page.description,
            step: page.howToSteps.map((s, idx) => ({
              '@type': 'HowToStep',
              position: idx + 1,
              name: s.name,
              text: s.text,
            })),
          },
        ]
      : []),
  ];

  return (
    <div style={{ minHeight: '100dvh', background: '#06101f', color: '#e2e8f0' }}>
      <SEOHead
        title={page.title}
        description={page.description}
        canonical={`/club-commander/${page.slug}`}
        markdownUrl={`${pageUrl}.md`}
        ogImage={`/api/og/club-commander?title=${encodeURIComponent(page.title)}&category=${encodeURIComponent(`Club Commander ${page.category}`)}`}
        jsonLd={jsonLd}
      />
      <UniversalHeader />

      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>{page.title}</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', padding: 26, marginBottom: 24 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38bdf8', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
            Club Commander · {page.category}
          </div>
          <h1 style={{ fontSize: 'clamp(24px, 4vw, 34px)', fontWeight: 900, margin: '0 0 10px', color: '#f8fafc' }}>
            {page.heading}
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 18px', maxWidth: 840 }}>
            {page.lead}
          </p>
          <AiQuickAnswerBox
            label={`Quick Answer (2027) - ${page.title}`}
            summary={`${page.lead} Club Commander Runs In Any Modern Browser On Existing Floor Tablets And Smart TVs With $0 Proprietary Hardware CapEx.`}
            links={[
              { label: '2027 Poker Room Software Rankings', href: '/club-commander/best-poker-room-management-software' },
              { label: 'Try Live Interactive Demo', href: '/club-commander/demo' },
            ]}
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link
              href="/hub/poker-near-me/claim-venue"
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
              Launch Club Commander
            </Link>
          </div>
        </header>

        {Array.isArray(page.comparisonRows) && page.comparisonRows.length > 0 ? (
          <section aria-labelledby="commander-compare-table" style={{ marginBottom: 24, overflowX: 'auto' }}>
            <h2 id="commander-compare-table" style={{ fontSize: 20, color: '#f8fafc', marginBottom: 12 }}>
              Side-By-Side Poker Room Software Comparison
            </h2>
            <table style={{ width: '100%', borderCollapse: 'collapse', background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)' }}>
              <thead>
                <tr style={{ background: '#081828', textAlign: 'left' }}>
                  <th style={{ padding: '12px 14px', fontSize: 13, color: '#94a3b8', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Capability</th>
                  <th style={{ padding: '12px 14px', fontSize: 13, color: '#00d4ff', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Club Commander</th>
                  <th style={{ padding: '12px 14px', fontSize: 13, color: '#cbd5e1', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Other System</th>
                </tr>
              </thead>
              <tbody>
                {page.comparisonRows.map((row) => (
                  <tr key={row.feature} style={{ borderBottom: '1px solid rgba(148,184,224,0.14)' }}>
                    <td style={{ padding: '12px 14px', fontWeight: 700, color: '#f8fafc', fontSize: 14 }}>{row.feature}</td>
                    <td style={{ padding: '12px 14px', color: '#5cc8fb', fontWeight: 700, fontSize: 14 }}>{row.commander}</td>
                    <td style={{ padding: '12px 14px', color: '#cbd5e1', fontSize: 14 }}>{row.competitor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <CompetitorSources checked={page.checked} />
          </section>
        ) : null}

        <CarriedComparison comparison={carried} />

        <section aria-labelledby="commander-capabilities" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="commander-capabilities" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Key Operator Capabilities
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.75, color: '#cbd5e1', fontSize: 14.5 }}>
            {page.bullets.map((b) => (
              <li key={b} style={{ marginBottom: 6 }}>{b}</li>
            ))}
          </ul>
        </section>

        {Array.isArray(page.howToSteps) && page.howToSteps.length > 0 ? (
          <section aria-labelledby="commander-howto" style={{ background: '#0a1a2b', border: '1px solid rgba(92, 200, 251, 0.35)', padding: 22, marginBottom: 24 }}>
            <h2 id="commander-howto" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
              Step-By-Step Migration Playbook
            </h2>
            <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.75, color: '#cbd5e1', fontSize: 14.5 }}>
              {page.howToSteps.map((s) => (
                <li key={s.name} style={{ marginBottom: 10 }}>
                  <strong style={{ color: '#f8fafc' }}>{s.name}:</strong> {s.text}
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {page.slug === 'pricing' ? <CommanderRoiCalculator /> : null}
        {page.category === 'Compare' && page.slug !== 'pricing' ? (
          <div data-testid="commander-annual-savings-calculator">
            <CommanderRoiCalculator />
          </div>
        ) : null}
        {page.slug === 'embeds' ? <CommanderEmbedBuilder /> : null}

        <NextStepSessionChain
          heading="Recommended Next Steps For Poker Hosts & Cardrooms"
          steps={[
            { href: '/club-commander/demo', label: 'Launch Interactive Club Commander Demo' },
            { href: '/tools/home-game-director', label: 'Open Free Blind Clock & Cash Calculator' },
            { href: '/hub/home-games/in', label: 'Browse Verified Home Games By State' },
            { href: '/club-commander/home-game-partners', label: 'Get Free Embeds & Partner Badges' },
          ]}
        />

        <SmarterScheduleEmbedBox
          label="Embed Live Club Commander Floor & Tournament Schedules Free"
          description="Paste This Zero-Cookie Iframe On Your Casino, Cardroom, Or Poker Club Website To Display Live Verified Tables And Schedules Automatically."
          embedUrl="https://smarter.poker/embed/daily-tournaments?state=NV"
          iframeTitle={`${page.title} | Club Commander`}
        />

        <section aria-labelledby="commander-page-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="commander-page-faq" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Frequently Asked Questions
          </h2>
          {page.faqs.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section aria-labelledby="commander-more" style={{ marginBottom: 16 }}>
          <h2 id="commander-more" style={{ fontSize: 19, color: '#f8fafc', marginBottom: 12 }}>
            Explore More Club Commander Solutions
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {related.map((r) => (
              <Link
                key={r.slug}
                href={`/club-commander/${r.slug}`}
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
                {r.title}
              </Link>
            ))}
          </div>
        </section>

        <div style={{ margin: '24px 0' }}>
          <SmarterConversionCta
            eyebrow="Club Commander Poker Room Software"
            title={`Run ${page.title} In Any Browser With Zero Proprietary Hardware`}
            description="Claim Your Venue Listing Free, Test Digital Waitlists And Tournament Clocks, And Onboard Floor Staff In Minutes."
            primaryLabel="Claim Your Poker Room Free"
            primaryHref="/hub/poker-near-me/claim-venue"
            secondaryLabel="Try Interactive Demo"
            secondaryHref="/club-commander/demo"
            highlights={['Browser-Based OS', 'SMS Waitlist Alerts', 'TV Clock Sync']}
          />
          <SmarterAccountUnlockGate
            variant="live-venue-intel"
            context={`club-commander-${page.slug}`}
            title={`Save Club Commander Specs & Launch Your Free Room Account`}
            redirectPath={`/club-commander/${page.slug}`}
          />
          <div style={{ marginTop: 20 }}>
            <AiPromptLauncher
              title={page.title}
              canonicalUrl={`${COMMANDER_SITE_URL}/${page.slug}`}
              markdownUrl={`${COMMANDER_SITE_URL}/${page.slug}?format=md`}
            />
          </div>
          <div style={{ marginTop: 20 }}>
            <CitationBacklinkBox
              title={page.title}
              canonicalUrl={`${COMMANDER_SITE_URL}/${page.slug}`}
              badgeType="research"
              badgeLabel="Club Commander B2B"
              badgeValue="Smarter.Poker Cardroom Suite"
              summary={page.summary || page.description}
              publishedYear={new Intl.DateTimeFormat('en-US', {
                timeZone: 'America/Chicago',
                year: 'numeric',
              }).format(new Date())}
              slug={`club-commander-${page.slug}`}
            />
          </div>
          <SmarterExitIntentOffer
            context={`club-commander-${page.slug}`}
            redirectPath={`/club-commander/${page.slug}`}
            headline="Before You Go: Claim Your Poker Room Listing & Test Club Commander"
            subline="Create Your Free Smarter.Poker Account To Claim Your Venue, Preview Waitlists & Explore Club Commander."
          />
        </div>
      </main>
    </div>
  );
}
