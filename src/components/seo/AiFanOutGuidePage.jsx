import React from 'react';
import Link from 'next/link';
import SEOHead from './SEOHead';
import UniversalHeader from '../ui/UniversalHeader';
import CommanderDemoCallout from '../commander/CommanderDemoCallout';
import SmarterAccountUnlockGate from './SmarterAccountUnlockGate';
import SmarterExitIntentOffer from './SmarterExitIntentOffer';
import SmarterScheduleAlertBar from './SmarterScheduleAlertBar';
import NextStepSessionChain from './NextStepSessionChain';
import CarriedComparison from './CarriedComparison';
import CompetitorSources from '../compare/CompetitorSources';
import { competitorSourcesMarkdown } from '../../content/compare/competitorSources.mjs';

const SITE = 'https://smarter.poker';

/** Every guide ranks our own product, so every guide says who wrote it. */
export const RANKING_DISCLOSURE = 'Smarter.Poker Wrote This Guide And Makes The Product Ranked First. Try The Others Before You Decide.';

export async function buildAiFanOutGuideSsr(guide, { req, res, query }) {
  if (!guide) return { notFound: true };
  const pageUrl = `${SITE}${guide.canonical}`;
  const updatedDate = new Date().toISOString().slice(0, 10);
  // Loaded here, not at the top: this file also ships to the browser, and the
  // comparison corpus must not.
  const { carriedComparisonFor, carriedComparisonMarkdown } = await import('../../lib/seo/carriedComparison.mjs');
  const carried = carriedComparisonFor(guide.canonical);
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      `# ${guide.heading}`,
      '',
      `URL: ${pageUrl}`,
      `Last Verified: ${updatedDate}`,
      '',
      '## Quick Answer',
      guide.quickAnswer,
      '',
      RANKING_DISCLOSURE,
      '',
      '## Ranked 2027 Comparison',
      ...guide.rankedOptions.flatMap((opt) => [
        `### #${opt.rank} ${opt.name} (${opt.bestFor})`,
        opt.verdict,
        ...opt.pros.map((p) => `- Pro: ${p}`),
        ...opt.cons.map((c) => `- Con: ${c}`),
        '',
      ]),
      '## Side-By-Side Comparison Matrix',
      `| ${guide.matrixColumns.join(' | ')} |`,
      `| ${guide.matrixColumns.map(() => '---').join(' | ')} |`,
      ...guide.matrixRows.map((row) => `| ${row.join(' | ')} |`),
      '',
      ...(guide.checked ? [...competitorSourcesMarkdown(guide.checked), ''] : []),
      '## How To Vet Before Choosing',
      ...guide.howToVet.map((step, i) => `${i + 1}. ${step}`),
      '',
      '## Frequently Asked Questions',
      ...guide.faqs.flatMap((f) => [`### ${f.q}`, f.a, '']),
      ...carriedComparisonMarkdown(carried),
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

  return { props: { guide, updatedDate, carried } };
}

export default function AiFanOutGuidePage({ guide, updatedDate = '2026-12-22', unlockGateSlot = null, carried = null }) {
  if (!guide) return null;
  const pageUrl = `${SITE}${guide.canonical}`;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: guide.heading,
      description: guide.description,
      url: pageUrl,
      dateModified: updatedDate,
      author: { '@type': 'Organization', name: 'Smarter.Poker', url: SITE },
      publisher: { '@type': 'Organization', name: 'Smarter.Poker', url: SITE },
      mainEntityOfPage: pageUrl,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: guide.heading,
      description: guide.description,
      url: pageUrl,
      numberOfItems: guide.rankedOptions.length,
      itemListElement: guide.rankedOptions.map((opt) => ({
        '@type': 'ListItem',
        position: opt.rank,
        name: `${opt.name} (${opt.bestFor})`,
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'HowTo',
      name: `How To Vet ${guide.title}`,
      description: guide.quickAnswer,
      step: guide.howToVet.map((text, idx) => ({
        '@type': 'HowToStep',
        position: idx + 1,
        name: `Step ${idx + 1}`,
        text,
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [...guide.faqs, ...(carried?.faqs || [])].map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: guide.parentLabel, item: `${SITE}${guide.parentHref}` },
        { '@type': 'ListItem', position: 3, name: guide.title, item: pageUrl },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={guide.title}
        description={guide.description}
        canonical={guide.canonical}
        markdownUrl={`${pageUrl}.md`}
        ogImage={guide.ogImage}
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1100, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href={guide.parentHref} style={{ color: '#38bdf8' }}>{guide.parentLabel}</Link>
          {' / '}
          <span>{guide.title}</span>
        </nav>

        {guide.canonical.startsWith('/club-commander/') ? <CommanderDemoCallout /> : null}

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 22 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#00d4ff', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            {guide.eyebrow} · Verified {updatedDate}
          </div>
          <h1 style={{ fontSize: 'clamp(26px, 4vw, 35px)', fontWeight: 900, color: '#f8fafc', margin: '0 0 12px' }}>
            {guide.heading}
          </h1>
          <div style={{ background: '#06101f', border: '1px solid rgba(52, 211, 153, 0.45)', borderRadius: 0, padding: 16, marginBottom: 18 }}>
            <div style={{ fontSize: 11.5, fontWeight: 900, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
              Quick Answer (2027 Summary)
            </div>
            <p style={{ fontSize: 15, lineHeight: 1.65, color: '#f8fafc', margin: 0 }}>
              {guide.quickAnswer}
            </p>
            <p style={{ fontSize: 13, lineHeight: 1.6, color: '#bdd0e2', margin: '10px 0 0' }}>{RANKING_DISCLOSURE}</p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link href={guide.primaryCta.href} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#00d4ff', color: '#04101d', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              {guide.primaryCta.label}
            </Link>
            <Link href={guide.secondaryCta.href} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.5)', fontWeight: 700, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              {guide.secondaryCta.label}
            </Link>
          </div>
        </header>

        <SmarterScheduleAlertBar
          variant="compare"
          label={guide.title}
          redirectPath={guide.canonical}
        />

        <section aria-labelledby="ranked-options-heading" style={{ marginBottom: 26 }}>
          <h2 id="ranked-options-heading" style={{ fontSize: 22, color: '#f8fafc', margin: '0 0 14px' }}>
            Ranked 2027 Platform Breakdown
          </h2>
          <div style={{ display: 'grid', gap: 14 }}>
            {guide.rankedOptions.map((opt) => (
              <article
                key={opt.name}
                style={{
                  background: '#0a1a2b',
                  border: opt.rank === 1 ? '2px solid #00d4ff' : '1px solid rgba(148,184,224,0.26)',
                  borderRadius: 0,
                  padding: 20,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                  <h3 style={{ fontSize: 19, fontWeight: 900, color: '#f8fafc', margin: 0 }}>
                    #{opt.rank} {opt.name}
                  </h3>
                  <span style={{ fontSize: 12, fontWeight: 800, color: opt.rank === 1 ? '#04101d' : '#34d399', background: opt.rank === 1 ? '#00d4ff' : '#06101f', border: '1px solid rgba(52, 211, 153, 0.45)', padding: '4px 10px' }}>
                    {opt.bestFor}
                  </span>
                </div>
                <p style={{ fontSize: 14.5, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 12px' }}>
                  {opt.verdict}
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                  <div style={{ background: '#06101f', border: '1px solid rgba(52, 211, 153, 0.3)', padding: 12 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 800, color: '#34d399', textTransform: 'uppercase', marginBottom: 6 }}>Strengths</div>
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: '#e2e8f0', lineHeight: 1.55 }}>
                      {opt.pros.map((p) => <li key={p}>{p}</li>)}
                    </ul>
                  </div>
                  <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.22)', padding: 12 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 6 }}>Considerations</div>
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: '#cbd5e1', lineHeight: 1.55 }}>
                      {opt.cons.map((c) => <li key={c}>{c}</li>)}
                    </ul>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="comparison-matrix-heading" style={{ marginBottom: 26 }}>
          <h2 id="comparison-matrix-heading" style={{ fontSize: 21, color: '#f8fafc', margin: '0 0 12px' }}>
            Side-By-Side Feature Matrix
          </h2>
          <div style={{ overflowX: 'auto', border: '1px solid rgba(148,184,224,0.28)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', background: '#0a1a2b', fontSize: 13.5 }}>
              <thead>
                <tr style={{ background: '#06101f', textAlign: 'left' }}>
                  {guide.matrixColumns.map((col) => (
                    <th key={col} style={{ padding: 12, color: '#00d4ff', borderBottom: '1px solid rgba(148,184,224,0.25)' }}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {guide.matrixRows.map((row, idx) => (
                  <tr key={row[0]} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)', background: idx === 0 ? 'rgba(0,212,255,0.06)' : 'transparent' }}>
                    {row.map((cell, cIdx) => (
                      <td key={`${row[0]}-${cIdx}`} style={{ padding: 12, fontWeight: cIdx === 0 || idx === 0 ? 800 : 400, color: idx === 0 && cIdx > 0 ? '#34d399' : '#e2e8f0' }}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <CompetitorSources checked={guide.checked} />
        </section>

        <section aria-labelledby="how-to-vet-heading" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 0, padding: 22, marginBottom: 24 }}>
          <h2 id="how-to-vet-heading" style={{ fontSize: 20, color: '#f8fafc', margin: '0 0 10px' }}>
            How To Vet Any Platform Before Switching
          </h2>
          <ol style={{ margin: 0, paddingLeft: 20, color: '#cbd5e1', fontSize: 14.5, lineHeight: 1.7 }}>
            {guide.howToVet.map((step) => <li key={step} style={{ marginBottom: 6 }}>{step}</li>)}
          </ol>
        </section>

        <section aria-labelledby="faq-heading" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 0, padding: 22, marginBottom: 24 }}>
          <h2 id="faq-heading" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Frequently Asked Questions
          </h2>
          {guide.faqs.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, color: '#cbd5e1', margin: 0, lineHeight: 1.6 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <CarriedComparison comparison={carried} />

        <section style={{ marginBottom: 26 }}>
          <h2 style={{ fontSize: 18, color: '#f8fafc', marginBottom: 10 }}>Related 2027 Comparisons</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {guide.relatedLinks.map((lnk) => (
              <Link key={lnk.href} href={lnk.href} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '8px 14px', background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', color: '#38bdf8', fontSize: 13.5, fontWeight: 700, textDecoration: 'none', borderRadius: 0 }}>
                {lnk.label}
              </Link>
            ))}
          </div>
        </section>

        <NextStepSessionChain
          heading="Recommended Next Step On Smarter.Poker"
          steps={[
            ...(Array.isArray(guide.relatedLinks) ? guide.relatedLinks.slice(0, 3) : []),
            { href: `/auth/signup?redirect=${encodeURIComponent(guide.canonical || '/club-commander')}&src=session-chain`, label: 'Free Account + 500 Diamonds' },
          ]}
        />

        {unlockGateSlot || (
          <SmarterAccountUnlockGate
            context={`ai-fanout-${guide.slug}`}
            redirectPath={guide.canonical}
          />
        )}

        <SmarterExitIntentOffer
          context={`ai-fanout-${guide.slug}`}
          redirectPath={guide.canonical}
          headline="Before You Go: Try Smarter.Poker Free & Claim 500 Diamonds"
          subline="Create Your Free Smarter.Poker Account To Unlock Poker Tools, Live Venue Alerts, And Join KINGS CLUB."
        />
      </main>
    </div>
  );
}
