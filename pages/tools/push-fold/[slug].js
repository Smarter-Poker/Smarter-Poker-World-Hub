/**
 * PROGRAMMATIC SHORT-STACK PUSH/FOLD GUIDE (/tools/push-fold/[slug])
 * ============================================================================
 * Every range and percentage comes from src/content/tools/pushFoldSpots.mjs,
 * which builds them from src/lib/poker/tools/push-fold-calculator.mjs. Small
 * blind against big blind is heads-up Nash; every other seat is an approximate
 * single-caller chart and is labelled with spot.modelLabel, never as Nash.
 * Server-rendered 5BB-20BB Push/Fold chart guide with Edge
 * CDN caching, Article + FAQPage + BreadcrumbList JSON-LD, dynamic
 * /api/og/tool-card OG image, ICM & PKO adjustments, and deep tool CTAs.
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
import {
  PUSH_FOLD_MATRIX_RANKS,
  PUSH_FOLD_SPOTS,
  getPushFoldSpot,
  parsePushFoldRangeSet,
} from '../../../src/content/tools/pushFoldSpots.mjs';

const PUBLISHED_DATE = '2026-12-12';

export async function getServerSideProps({ params, res }) {
  const spot = getPushFoldSpot(params?.slug);
  if (!spot) {
    return { notFound: true };
  }

  setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400 });

  const relatedSpots = (spot.relatedSlugs || [])
    .map((slug) => getPushFoldSpot(slug))
    .filter(Boolean)
    .map((item) => ({
      slug: item.slug,
      title: item.title,
      stackBb: item.stackBb,
      position: item.position,
      shovePct: item.shovePct,
      isNash: item.isNash,
    }));

  const allSiblingSpots = PUSH_FOLD_SPOTS.filter((item) => item.slug !== spot.slug).map((item) => ({
    slug: item.slug,
    title: item.title,
    stackBb: item.stackBb,
    position: item.position,
  }));

  return {
    props: {
      spot,
      relatedSpots,
      allSiblingSpots,
    },
  };
}

export default function PushFoldSpotPage({
  spot,
  relatedSpots = [],
  allSiblingSpots = [],
}) {
  const pagePath = `/tools/push-fold/${spot.slug}`;
  const pageUrl = `https://smarter.poker${pagePath}`;
  const srcParam = `push-fold-${spot.slug}`;
  // spot.seat is the calculator's seat key, so the link opens the same spot (a six-handed UTG is the MP seat).
  const posParam = String(spot.seat || spot.position || 'BTN').split(/\s+/)[0].toUpperCase();
  const defenseLabel = spot.defenseModel || 'Chip EV Defense';
  const shoveSet = parsePushFoldRangeSet(spot.shoveRange);
  const bbCallSet = parsePushFoldRangeSet(spot.bbCallRange);
  const ogSubtitle = `${spot.stackBb}BB ${spot.position} Shove ${spot.shovePct} | BB Call ${spot.bbCallPct}`;
  const ogImage = `/api/og/tool-card?tool=push-fold&title=${encodeURIComponent(spot.title)}&subtitle=${encodeURIComponent(ogSubtitle)}&badge=${encodeURIComponent(spot.isNash ? `${spot.stackBb}BB Nash` : `${spot.stackBb}BB Chart`)}`;

  // The help behind the header's "?": the page's own FAQs, in the shape BankrollHelp reads.
  const helpFaqs = (spot.faqs || []).map((f) => ({ question: f.q, answer: f.a }));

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
          { '@type': 'ListItem', position: 3, name: 'Push Fold Calculator', item: 'https://smarter.poker/tools/push-fold-calculator' },
          { '@type': 'ListItem', position: 4, name: spot.title, item: pageUrl },
        ],
      },
    ],
  };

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
        slug="push-fold-spot"
        crumb={spot.title}
        trail={[{ href: '/tools/push-fold-calculator', label: 'Push/Fold Charts' }]}
        crumbQuery={`src=${srcParam}`}
        title={`${spot.stackBb}BB ${spot.position}`}
        heading={spot.h1}
        helpAnswer={spot.description}
        faqs={helpFaqs}
        intro={(
          <>
            <p className={r2.eyebrow}>
              {spot.stackBb}BB Effective · {spot.position} · {spot.anteModel}
            </p>
            <p className="sd-tool-lead">
              {spot.description}
            </p>
          </>
        )}
      >
        <section aria-label={`${spot.title} Summary`} className="sd-panel sd-tool-panel">
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Effective Stack</span>
              <span className="sd-metric-value">{spot.stackBb}<span className="sd-metric-unit">BB</span></span>
              <span className="sd-metric-note">Position: {spot.position}</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">{spot.isNash ? 'Nash Push Frequency' : 'Approximate Push Frequency'}</span>
              <span className="sd-metric-value sd-emphasis">{spot.shovePct}</span>
              <span className="sd-metric-note">All-In First In</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">BB Call Threshold</span>
              <span className="sd-metric-value">{spot.bbCallPct}</span>
              <span className="sd-metric-note">{defenseLabel}</span>
            </div>
          </div>

          <div className="sd-tool-links">
            <Link href={`/tools/push-fold-calculator?stack=${spot.stackBb}&pos=${encodeURIComponent(posParam)}&src=${srcParam}`} className="sd-button sd-primary">
              Open Interactive Push/Fold Chart
            </Link>
            <Link href={`/hub/training/icm-calculator?src=${srcParam}`} className="sd-button">
              Solve Bubble ICM And PKO Math
            </Link>
            <Link href={`/hub/training/equity-calculator?src=${srcParam}`} className="sd-button">
              Run Hand Equity Calculator
            </Link>
            <Link href={`/compare/best-free-pko-bounty-calculators?src=${srcParam}`} className="sd-button">
              Compare Free PKO &amp; ICM Calculators
            </Link>
          </div>
        </section>

        <section aria-labelledby="push-fold-grid" className="sd-panel sd-tool-panel">
          <h2 id="push-fold-grid" className="sd-section-title">
            13x13 Hand Grid Heatmap ({spot.stackBb}BB {spot.position}, {spot.modelLabel})
          </h2>
          <p className="sd-tool-note">
            Suited Hands Sit Above The Diagonal; Offsuit Hands Sit Below. Every Cell Matches The Ranges Listed Below.
          </p>
          <div className={'sd-hand-legend ' + r2.legend}>
            <span><i className="is-active" aria-hidden="true" /> Shove &amp; BB Call ({spot.bbCallPct})</span>
            <span><i className={r2.swatchMid} aria-hidden="true" /> Shove Only - BB Folds (Total Shove {spot.shovePct})</span>
            <span><i aria-hidden="true" /> Fold</span>
          </div>
          <div className="sd-hand-grid-frame">
            <div
              data-push-fold-grid="true"
              role="grid"
              aria-label={`13x13 Push/Fold Heatmap For ${spot.stackBb}BB ${spot.position}`}
              className={'sd-hand-grid ' + r2.scale + ' ' + r2.handOnly}
            >
              {PUSH_FOLD_MATRIX_RANKS.map((r1, row) =>
                PUSH_FOLD_MATRIX_RANKS.map((r2c, col) => {
                  const hand = row === col ? `${r1}${r2c}` : row < col ? `${r1}${r2c}s` : `${r2c}${r1}o`;
                  const isShove = shoveSet.has(hand);
                  const isCall = bbCallSet.has(hand);
                  const action = isShove && isCall ? 'Shove And BB Call' : isShove ? 'Shove' : 'Fold';
                  const step = isShove && isCall ? ' is-active' : isShove ? ' ' + r2.mid : '';
                  return (
                    <div
                      key={hand}
                      role="gridcell"
                      title={`${hand}: ${action}`}
                      className={'sd-hand-cell' + step}
                    >
                      <span className="sd-hand-label">{hand}</span>
                      <span className={r2.srOnly}>{action}</span>
                    </div>
                  );
                }),
              )}
            </div>
          </div>
        </section>

        <section aria-labelledby="push-fold-table" className="sd-panel sd-tool-panel">
          <h2 id="push-fold-table" className="sd-section-title">
            Range Breakdown ({spot.modelLabel})
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack sd-stack-text">
              <thead>
                <tr>
                  <th scope="col">Parameter</th>
                  <th scope="col">{spot.modelLabel}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="sd-cell-head" data-label="Parameter">Stack Depth And Seat</td>
                  <td className="sd-cell-value" data-label={spot.modelLabel}>{spot.stackBb}BB · {spot.position} ({spot.anteModel})</td>
                </tr>
                <tr>
                  <td className="sd-cell-head" data-label="Parameter">{spot.isNash ? 'Nash Push Range' : 'Approximate Push Range'} ({spot.shovePct})</td>
                  <td className="sd-cell-emphasis" data-label={spot.modelLabel}>{spot.shoveRange}</td>
                </tr>
                <tr>
                  <td className="sd-cell-head" data-label="Parameter">{spot.isNash ? 'Big Blind Nash Call Range' : 'Approximate Big Blind Call Range'} ({spot.bbCallPct})</td>
                  <td className="sd-cell-value" data-label={spot.modelLabel}>{spot.bbCallRange}</td>
                </tr>
                <tr>
                  <td className="sd-cell-head" data-label="Parameter">ICM Pay-Jump Adjustment</td>
                  <td data-label={spot.modelLabel}>{spot.icmAdjustment}</td>
                </tr>
                <tr>
                  <td className="sd-cell-head" data-label="Parameter">PKO Bounty Adjustment</td>
                  <td data-label={spot.modelLabel}>{spot.pkoAdjustment}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p data-testid="push-fold-spot-method-line" className="sd-tool-note">
            {spot.methodLine} {spot.notModelledLine}
          </p>
        </section>

        <section aria-labelledby="push-fold-takeaways" className="sd-panel sd-tool-panel">
          <h2 id="push-fold-takeaways" className="sd-section-title">
            Key Tournament Takeaways
          </h2>
          <ul className={r2.list}>
            {spot.takeaways.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="push-fold-faq" className="sd-panel sd-tool-panel">
          <h2 id="push-fold-faq" className="sd-section-title">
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

        <section aria-labelledby="push-fold-related" className="sd-panel sd-tool-related">
          <h2 id="push-fold-related" className="sd-section-title">
            Related Short-Stack Push/Fold Charts
          </h2>
          <div className={r2.cards}>
            {relatedSpots.map((item) => (
              <Link
                key={item.slug}
                href={`/tools/push-fold/${item.slug}`}
                className={r2.card}
              >
                <span className={r2.cardEyebrow}>{item.stackBb}BB · {item.position}</span>
                <span className={r2.cardTitle}>{item.title}</span>
                <span className={r2.cardNote}>{item.isNash ? 'Nash Push' : 'Approximate Push'}: {item.shovePct}</span>
              </Link>
            ))}
          </div>
          <div className={r2.chips}>
            {allSiblingSpots.map((item) => (
              <Link
                key={item.slug}
                href={`/tools/push-fold/${item.slug}`}
                className="sd-button"
              >
                {item.title}
              </Link>
            ))}
          </div>
        </section>

        <SmarterScheduleAlertBar variant="icm" label="Push/Fold ICM Spot" redirectPath={pagePath} />
        <SmarterAccountUnlockGate variant="calculator-pro" context={srcParam} redirectPath={pagePath} />
        <AiPromptLauncher title={spot.h1} canonicalUrl={pageUrl} />
        <CitationBacklinkBox
          title={spot.h1}
          canonicalUrl={pageUrl}
          badgeType="gto"
          badgeLabel={spot.isNash ? "Heads-Up Push Or Fold Nash" : "Approximate Push/Fold Chart"}
          badgeValue={`${spot.stackBb}BB ${spot.position}`}
          summary={`${spot.stackBb}BB ${spot.position} ${spot.isNash ? 'Nash Push' : 'Approximate Push'} ${spot.shovePct} | BB Call ${spot.bbCallPct}`}
          slug={spot.slug}
        />
      </ToolPageShell>
    </>
  );
}
