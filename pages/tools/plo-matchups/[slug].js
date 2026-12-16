/**
 * PROGRAMMATIC PLO MATCHUP & HAND-CLASS GUIDE (/tools/plo-matchups/[slug])
 * ============================================================================
 * Server-rendered PLO4, PLO5, PLO6, and PLO8 matchup and hand-taxonomy guide
 * powered by classifyPloHand() with Edge CDN caching, Article + FAQPage +
 * BreadcrumbList JSON-LD, dynamic /api/og/tool-card OG image, and deep CTAs.
 * House style: #SMARTERDESIGN, strict Title Case, zero em/en dashes.
 */

import React from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../../src/components/seo/AiPromptLauncher';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../../src/components/seo/SmarterScheduleAlertBar';
import { setPublicSeoHtmlCache } from '../../../src/lib/seo/edgeCacheHeaders.mjs';
import { classifyPloHand } from '../../../src/lib/training/ploHandTaxonomy.mjs';
import {
  PLO_MATCHUP_SPOTS,
  getPloMatchupSpot,
} from '../../../src/content/tools/ploMatchupSpots.mjs';

const PUBLISHED_DATE = '2026-12-12';

function formatTaxonomyWord(value) {
  return String(value || '')
    .split('-')
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
    .join('-');
}

export async function getServerSideProps({ params, res }) {
  const spot = getPloMatchupSpot(params?.slug);
  if (!spot) {
    return { notFound: true };
  }

  setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400 });

  const heroTaxonomy =
    Array.isArray(spot.heroCards) && spot.heroCards.length >= 4
      ? classifyPloHand({
          holeCards: spot.heroCards,
          boardCards: spot.boardCards || [],
          variant: spot.variant,
        })
      : null;

  const villainTaxonomy =
    Array.isArray(spot.villainCards) && spot.villainCards.length >= 4
      ? classifyPloHand({
          holeCards: spot.villainCards,
          boardCards: spot.boardCards || [],
          variant: spot.variant,
        })
      : null;

  const relatedSpots = (spot.relatedSlugs || [])
    .map((slug) => getPloMatchupSpot(slug))
    .filter(Boolean)
    .map((item) => ({
      slug: item.slug,
      title: item.title,
      variantLabel: item.variantLabel,
      equitySummary: item.equitySummary,
    }));

  const allSiblingSpots = PLO_MATCHUP_SPOTS.filter((item) => item.slug !== spot.slug).map((item) => ({
    slug: item.slug,
    title: item.title,
    variantLabel: item.variantLabel,
  }));

  return {
    props: {
      spot,
      heroTaxonomy: heroTaxonomy && heroTaxonomy.ok ? heroTaxonomy : null,
      villainTaxonomy: villainTaxonomy && villainTaxonomy.ok ? villainTaxonomy : null,
      relatedSpots,
      allSiblingSpots,
    },
  };
}

export default function PloMatchupSpotPage({
  spot,
  heroTaxonomy = null,
  villainTaxonomy = null,
  relatedSpots = [],
  allSiblingSpots = [],
}) {
  const pagePath = `/tools/plo-matchups/${spot.slug}`;
  const pageUrl = `https://smarter.poker${pagePath}`;
  const srcParam = `plo-matchup-${spot.slug}`;
  const ogImage = `/api/og/tool-card?tool=odds&title=${encodeURIComponent(spot.title)}&subtitle=${encodeURIComponent(spot.equitySummary)}&badge=${encodeURIComponent(spot.variantLabel)}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${pageUrl}#article`,
        headline: spot.h1,
        description: spot.description,
        url: pageUrl,
        datePublished: PUBLISHED_DATE,
        dateModified: PUBLISHED_DATE,
        author: { '@id': 'https://smarter.poker/#organization' },
        publisher: { '@id': 'https://smarter.poker/#organization' },
        mainEntityOfPage: pageUrl,
      },
      {
        '@type': 'FAQPage',
        mainEntity: (spot.faqs || []).map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
          { '@type': 'ListItem', position: 2, name: 'Poker Tools', item: 'https://smarter.poker/tools' },
          { '@type': 'ListItem', position: 3, name: 'PLO Equity Calculator', item: 'https://smarter.poker/hub/training/equity-calculator' },
          { '@type': 'ListItem', position: 4, name: spot.title, item: pageUrl },
        ],
      },
    ],
  };

  const handsParam = [spot.heroCards.join(''), spot.villainCards.join('')].join(',');
  const equityUrl = `/hub/training/equity-calculator?variant=${encodeURIComponent(spot.variant)}&players=2&hands=${encodeURIComponent(handsParam)}${spot.boardCards && spot.boardCards.length ? `&board=${encodeURIComponent(spot.boardCards.join(','))}` : ''}&src=${encodeURIComponent(srcParam)}`;

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#E4E6EB' }}>
      <SEOHead
        title={spot.title}
        description={spot.description}
        canonical={pagePath}
        ogImage={ogImage}
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={3} />
      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href={`/?src=${srcParam}`} style={{ color: '#38BDF8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href={`/tools?src=${srcParam}`} style={{ color: '#38BDF8' }}>Poker Tools</Link>
          {' / '}
          <Link href={`/hub/training/equity-calculator?variant=${spot.variant}&src=${srcParam}`} style={{ color: '#38BDF8' }}>PLO Matchups</Link>
          {' / '}
          <span>{spot.title}</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56,189,248,0.3)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#00D4FF', margin: '0 0 8px', fontWeight: 700 }}>
            {spot.variantLabel} · Live Structural Taxonomy
          </p>
          <h1 style={{ fontSize: 30, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            {spot.h1}
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#e2e8f0', margin: '0 0 18px' }}>
            {spot.description}
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 18 }}>
            <div style={{ background: '#040d18', border: '1px solid rgba(0,212,255,0.35)', padding: 14 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', color: '#94a3b8', marginBottom: 4 }}>Hero Hand</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#00D4FF' }}>{spot.heroLabel}</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#22C55E', marginTop: 4 }}>{spot.heroEquityPct.toFixed(1)}%</div>
            </div>
            <div style={{ background: '#040d18', border: '1px solid rgba(148,163,184,0.28)', padding: 14 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', color: '#94a3b8', marginBottom: 4 }}>Villain Hand</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#e2e8f0' }}>{spot.villainLabel}</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#38BDF8', marginTop: 4 }}>{spot.villainEquityPct.toFixed(1)}%</div>
            </div>
            <div style={{ background: '#040d18', border: '1px solid rgba(148,163,184,0.28)', padding: 14 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', color: '#94a3b8', marginBottom: 4 }}>Board Context</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#f8fafc' }}>
                {spot.boardCards && spot.boardCards.length > 0 ? spot.boardCards.join(' ') : 'Preflop All-In'}
              </div>
              <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 6 }}>Tie Equity: {spot.tiePct.toFixed(1)}%</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href={equityUrl} style={{ background: '#1d4ed8', color: '#f8fafc', padding: '10px 16px', fontWeight: 700, textDecoration: 'none', fontSize: 14 }}>
              Run In Free PLO Equity Calculator
            </Link>
            <Link href={`/compare/best-free-plo-trainers-and-calculators?src=${srcParam}`} style={{ border: '1px solid rgba(0,212,255,0.45)', color: '#00D4FF', padding: '10px 16px', fontWeight: 700, textDecoration: 'none', fontSize: 14 }}>
              Best Free PLO Trainers Guide
            </Link>
            <Link href={`/tools/push-fold-calculator?src=${srcParam}`} style={{ border: '1px solid rgba(148,163,184,0.35)', color: '#38BDF8', padding: '10px 16px', fontWeight: 600, textDecoration: 'none', fontSize: 14 }}>
              Push/Fold Nash Calculator
            </Link>
            <Link href={`/hub/training/icm-calculator?src=${srcParam}`} style={{ border: '1px solid rgba(34,197,94,0.45)', color: '#22C55E', padding: '10px 16px', fontWeight: 600, textDecoration: 'none', fontSize: 14 }}>
              ICM And PKO Calculator
            </Link>
          </div>
        </header>

        {(heroTaxonomy || villainTaxonomy) && (
          <section aria-labelledby="plo-taxonomy-table" style={{ background: '#0a1a2b', border: '1px solid rgba(148,163,184,0.24)', padding: 20, marginBottom: 24 }}>
            <h2 id="plo-taxonomy-table" style={{ fontSize: 21, color: '#f8fafc', margin: '0 0 12px' }}>
              Live Structural Hand Taxonomy Analysis
            </h2>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead>
                  <tr style={{ background: '#040d18', color: '#94a3b8', textAlign: 'left' }}>
                    <th style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.25)' }}>Metric</th>
                    {heroTaxonomy && <th style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.25)', color: '#00D4FF' }}>Hero ({heroTaxonomy.holeCards.join(' ')})</th>}
                    {villainTaxonomy && <th style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.25)', color: '#38BDF8' }}>Villain ({villainTaxonomy.holeCards.join(' ')})</th>}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#94a3b8' }}>Hand Class Bucket</td>
                    {heroTaxonomy && <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', fontWeight: 700, color: '#f8fafc' }}>{heroTaxonomy.bucketLabel}</td>}
                    {villainTaxonomy && <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', fontWeight: 700, color: '#f8fafc' }}>{villainTaxonomy.bucketLabel}</td>}
                  </tr>
                  <tr>
                    <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#94a3b8' }}>Strength Tier</td>
                    {heroTaxonomy && <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#22C55E', fontWeight: 700 }}>{heroTaxonomy.tier}</td>}
                    {villainTaxonomy && <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#38BDF8', fontWeight: 700 }}>{villainTaxonomy.tier}</td>}
                  </tr>
                  <tr>
                    <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#94a3b8' }}>Suit Structure</td>
                    {heroTaxonomy && <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)' }}>{formatTaxonomyWord(heroTaxonomy.structure)}</td>}
                    {villainTaxonomy && <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)' }}>{formatTaxonomyWord(villainTaxonomy.structure)}</td>}
                  </tr>
                  <tr>
                    <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#94a3b8' }}>Connectivity</td>
                    {heroTaxonomy && <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)' }}>{formatTaxonomyWord(heroTaxonomy.connectivity)}</td>}
                    {villainTaxonomy && <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)' }}>{formatTaxonomyWord(villainTaxonomy.connectivity)}</td>}
                  </tr>
                  <tr>
                    <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#94a3b8' }}>Exact Wrap Outs</td>
                    {heroTaxonomy && <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: heroTaxonomy.wrapOuts >= 8 ? '#22C55E' : '#e2e8f0', fontWeight: 700 }}>{heroTaxonomy.wrapOuts}</td>}
                    {villainTaxonomy && <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: villainTaxonomy.wrapOuts >= 8 ? '#22C55E' : '#e2e8f0', fontWeight: 700 }}>{villainTaxonomy.wrapOuts}</td>}
                  </tr>
                  <tr>
                    <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#94a3b8' }}>Nut Flush Blocker</td>
                    {heroTaxonomy && <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: heroTaxonomy.hasNutFlushBlocker ? '#22C55E' : '#94a3b8' }}>{heroTaxonomy.hasNutFlushBlocker ? 'Yes' : 'No'}</td>}
                    {villainTaxonomy && <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: villainTaxonomy.hasNutFlushBlocker ? '#22C55E' : '#94a3b8' }}>{villainTaxonomy.hasNutFlushBlocker ? 'Yes' : 'No'}</td>}
                  </tr>
                  <tr>
                    <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#94a3b8' }}>PLO8 Low Eligibility</td>
                    {heroTaxonomy && <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: heroTaxonomy.lowEligible ? '#22C55E' : '#94a3b8' }}>{heroTaxonomy.lowEligible ? 'Eligible' : 'Not Eligible'}</td>}
                    {villainTaxonomy && <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: villainTaxonomy.lowEligible ? '#22C55E' : '#94a3b8' }}>{villainTaxonomy.lowEligible ? 'Eligible' : 'Not Eligible'}</td>}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section aria-labelledby="plo-takeaways" style={{ background: '#0a1a2b', border: '1px solid rgba(148,163,184,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="plo-takeaways" style={{ fontSize: 21, color: '#f8fafc', margin: '0 0 12px' }}>
            Key Strategic Takeaways
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7, color: '#e2e8f0' }}>
            {spot.takeaways.map((point) => (
              <li key={point} style={{ marginBottom: 8 }}>{point}</li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="plo-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,163,184,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="plo-faq" style={{ fontSize: 21, color: '#f8fafc', marginTop: 0 }}>
            Frequently Asked Questions
          </h2>
          {spot.faqs.map((faq) => (
            <div key={faq.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{faq.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{faq.a}</p>
            </div>
          ))}
        </section>

        <section aria-labelledby="plo-related" style={{ background: '#0a1a2b', border: '1px solid rgba(148,163,184,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="plo-related" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Related PLO Matchups And Hand Guides
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 16 }}>
            {relatedSpots.map((item) => (
              <Link
                key={item.slug}
                href={`/tools/plo-matchups/${item.slug}`}
                style={{
                  background: '#040d18',
                  border: '1px solid rgba(56,189,248,0.28)',
                  padding: 14,
                  textDecoration: 'none',
                  display: 'block',
                }}
              >
                <div style={{ fontSize: 11, color: '#00D4FF', textTransform: 'uppercase', fontWeight: 700 }}>{item.variantLabel}</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#f8fafc', margin: '4px 0' }}>{item.title}</div>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>{item.equitySummary}</div>
              </Link>
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {allSiblingSpots.map((item) => (
              <Link
                key={item.slug}
                href={`/tools/plo-matchups/${item.slug}`}
                style={{
                  fontSize: 12,
                  color: '#38BDF8',
                  border: '1px solid rgba(148,163,184,0.25)',
                  padding: '5px 10px',
                  textDecoration: 'none',
                }}
              >
                {item.title}
              </Link>
            ))}
          </div>
        </section>

        <SmarterScheduleAlertBar variant="tool" label="PLO Matchup Solver" redirectPath={pagePath} />
        <SmarterAccountUnlockGate variant="calculator-pro" context={srcParam} redirectPath={pagePath} />
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher title={spot.h1} canonicalUrl={pageUrl} />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title={spot.h1}
            canonicalUrl={pageUrl}
            badgeType="gto"
            badgeLabel="PLO Equity Verified"
            badgeValue={spot.variantLabel}
            summary={spot.equitySummary}
            slug={spot.slug}
          />
        </div>
      </main>
    </div>
  );
}
