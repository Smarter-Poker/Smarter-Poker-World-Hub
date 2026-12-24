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
import ToolPageShell from '../../../src/components/tools/ToolPageShell';
import r2 from '../../../src/components/tools/ToolPagesR2.module.css';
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

  // The help behind the header's "?": the page's own FAQs, in the shape BankrollHelp reads.
  const helpFaqs = (spot.faqs || []).map((f) => ({ question: f.q, answer: f.a }));
  const heroHead = heroTaxonomy ? `Hero (${heroTaxonomy.holeCards.join(' ')})` : '';
  const villainHead = villainTaxonomy ? `Villain (${villainTaxonomy.holeCards.join(' ')})` : '';
  // One row per taxonomy metric: the same labels and values the table always
  // showed; a cell is emphasised where the old page drew it in colour.
  const taxonomyRows = [
    { label: 'Hand Class Bucket', value: (t) => t.bucketLabel, cls: () => 'sd-cell-value' },
    { label: 'Strength Tier', value: (t) => t.tier, cls: () => 'sd-cell-emphasis' },
    { label: 'Suit Structure', value: (t) => formatTaxonomyWord(t.structure), cls: () => undefined },
    { label: 'Connectivity', value: (t) => formatTaxonomyWord(t.connectivity), cls: () => undefined },
    { label: 'Exact Wrap Outs', value: (t) => t.wrapOuts, cls: (t) => (t.wrapOuts >= 8 ? 'sd-cell-emphasis' : 'sd-cell-value') },
    { label: 'Nut Flush Blocker', value: (t) => (t.hasNutFlushBlocker ? 'Yes' : 'No'), cls: (t) => (t.hasNutFlushBlocker ? 'sd-cell-emphasis' : undefined) },
    { label: 'PLO8 Low Eligibility', value: (t) => (t.lowEligible ? 'Eligible' : 'Not Eligible'), cls: (t) => (t.lowEligible ? 'sd-cell-emphasis' : undefined) },
  ];

  return (
    <>
      <SEOHead
        title={spot.title}
        description={spot.description}
        canonical={pagePath}
        ogImage={ogImage}
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={3} />
      <ToolPageShell
        slug="plo-matchup"
        crumb={spot.title}
        trail={[{ href: `/hub/training/equity-calculator?variant=${spot.variant}`, label: 'PLO Matchups' }]}
        crumbQuery={`src=${srcParam}`}
        heading={spot.h1}
        helpAnswer={spot.description}
        faqs={helpFaqs}
        intro={(
          <>
            <p className={r2.eyebrow}>
              {spot.variantLabel} · Live Structural Taxonomy
            </p>
            <p className="sd-tool-lead">
              {spot.description}
            </p>
          </>
        )}
      >
        <section aria-label={`${spot.title} Equity`} className="sd-panel sd-tool-panel">
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Hero Hand</span>
              <span className={r2.metricRange}>{spot.heroLabel}</span>
              <span className="sd-metric-value sd-emphasis">{spot.heroEquityPct.toFixed(1)}<span className="sd-metric-unit">%</span></span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Villain Hand</span>
              <span className={r2.metricRange}>{spot.villainLabel}</span>
              <span className="sd-metric-value">{spot.villainEquityPct.toFixed(1)}<span className="sd-metric-unit">%</span></span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Board Context</span>
              <span className={r2.metricText}>
                {spot.boardCards && spot.boardCards.length > 0 ? spot.boardCards.join(' ') : 'Preflop All-In'}
              </span>
              <span className="sd-metric-note">Tie Equity: {spot.tiePct.toFixed(1)}%</span>
            </div>
          </div>

          <div className="sd-tool-links">
            <Link href={equityUrl} className="sd-button sd-primary">
              Run In Free PLO Equity Calculator
            </Link>
            <Link href={`/compare/best-free-plo-trainers-and-calculators?src=${srcParam}`} className="sd-button">
              Best Free PLO Trainers Guide
            </Link>
            <Link href={`/tools/push-fold-calculator?src=${srcParam}`} className="sd-button">
              Push/Fold Nash Calculator
            </Link>
            <Link href={`/hub/training/icm-calculator?src=${srcParam}`} className="sd-button">
              ICM And PKO Calculator
            </Link>
          </div>
        </section>

        {(heroTaxonomy || villainTaxonomy) && (
          <section aria-labelledby="plo-taxonomy-table" className="sd-panel sd-tool-panel">
            <h2 id="plo-taxonomy-table" className="sd-section-title">
              Live Structural Hand Taxonomy Analysis
            </h2>
            <div className="sd-tool-table-frame">
              <table className="sd-tool-table sd-stack">
                <thead>
                  <tr>
                    <th scope="col">Metric</th>
                    {heroTaxonomy && <th scope="col">Hero ({heroTaxonomy.holeCards.join(' ')})</th>}
                    {villainTaxonomy && <th scope="col">Villain ({villainTaxonomy.holeCards.join(' ')})</th>}
                  </tr>
                </thead>
                <tbody>
                  {taxonomyRows.map((row) => (
                    <tr key={row.label}>
                      <td className="sd-cell-head" data-label="Metric">{row.label}</td>
                      {heroTaxonomy && <td className={row.cls(heroTaxonomy)} data-label={heroHead}>{row.value(heroTaxonomy)}</td>}
                      {villainTaxonomy && <td className={row.cls(villainTaxonomy)} data-label={villainHead}>{row.value(villainTaxonomy)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section aria-labelledby="plo-takeaways" className="sd-panel sd-tool-panel">
          <h2 id="plo-takeaways" className="sd-section-title">
            Key Strategic Takeaways
          </h2>
          <ul className={r2.list}>
            {spot.takeaways.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="plo-faq" className="sd-panel sd-tool-panel">
          <h2 id="plo-faq" className="sd-section-title">
            Frequently Asked Questions
          </h2>
          <div className={r2.faqs}>
            {spot.faqs.map((faq) => (
              <div key={faq.q}>
                <h3>{faq.q}</h3>
                <p>{faq.a}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="plo-related" className="sd-panel sd-tool-related">
          <h2 id="plo-related" className="sd-section-title">
            Related PLO Matchups And Hand Guides
          </h2>
          <div className={r2.cards}>
            {relatedSpots.map((item) => (
              <Link
                key={item.slug}
                href={`/tools/plo-matchups/${item.slug}`}
                className={r2.card}
              >
                <span className={r2.cardEyebrow}>{item.variantLabel}</span>
                <span className={r2.cardTitle}>{item.title}</span>
                <span className={r2.cardNote}>{item.equitySummary}</span>
              </Link>
            ))}
          </div>
          <div className="sd-tool-links">
            <Link href="/research/plo5-plo6-starting-hand-equity" className="sd-button sd-primary">PLO5 And PLO6 Starting Hand Equity Tables</Link>
          </div>
          <div className={r2.chips}>
            {allSiblingSpots.map((item) => (
              <Link
                key={item.slug}
                href={`/tools/plo-matchups/${item.slug}`}
                className="sd-button"
              >
                {item.title}
              </Link>
            ))}
          </div>
        </section>

        <SmarterScheduleAlertBar variant="tool" label="PLO Matchup Solver" redirectPath={pagePath} />
        <SmarterAccountUnlockGate variant="calculator-pro" context={srcParam} redirectPath={pagePath} />
        <AiPromptLauncher title={spot.h1} canonicalUrl={pageUrl} />
        <CitationBacklinkBox
          title={spot.h1}
          canonicalUrl={pageUrl}
          badgeType="gto"
          badgeLabel="PLO Equity Verified"
          badgeValue={spot.variantLabel}
          summary={spot.equitySummary}
          slug={spot.slug}
        />
      </ToolPageShell>
    </>
  );
}
