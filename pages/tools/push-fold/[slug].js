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
          <Link href={`/tools/push-fold-calculator?src=${srcParam}`} style={{ color: '#38BDF8' }}>Push/Fold Charts</Link>
          {' / '}
          <span>{spot.title}</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56,189,248,0.3)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#00D4FF', margin: '0 0 8px', fontWeight: 700 }}>
            {spot.stackBb}BB Effective · {spot.position} · {spot.anteModel}
          </p>
          <h1 style={{ fontSize: 30, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            {spot.h1}
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#e2e8f0', margin: '0 0 18px' }}>
            {spot.description}
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 18 }}>
            <div style={{ background: '#040d18', border: '1px solid rgba(0,212,255,0.35)', padding: 14 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', color: '#94a3b8', marginBottom: 4 }}>Effective Stack</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#00D4FF' }}>{spot.stackBb}BB</div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>Position: {spot.position}</div>
            </div>
            <div style={{ background: '#040d18', border: '1px solid rgba(34,197,94,0.35)', padding: 14 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', color: '#94a3b8', marginBottom: 4 }}>{spot.isNash ? 'Nash Push Frequency' : 'Approximate Push Frequency'}</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#22C55E' }}>{spot.shovePct}</div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>All-In First In</div>
            </div>
            <div style={{ background: '#040d18', border: '1px solid rgba(56,189,248,0.3)', padding: 14 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', color: '#94a3b8', marginBottom: 4 }}>BB Call Threshold</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#38BDF8' }}>{spot.bbCallPct}</div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>{defenseLabel}</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href={`/tools/push-fold-calculator?stack=${spot.stackBb}&pos=${encodeURIComponent(posParam)}&src=${srcParam}`} style={{ background: '#1d4ed8', color: '#f8fafc', padding: '10px 16px', fontWeight: 700, textDecoration: 'none', fontSize: 14 }}>
              Open Interactive Push/Fold Chart
            </Link>
            <Link href={`/hub/training/icm-calculator?src=${srcParam}`} style={{ border: '1px solid rgba(0,212,255,0.45)', color: '#00D4FF', padding: '10px 16px', fontWeight: 700, textDecoration: 'none', fontSize: 14 }}>
              Solve Bubble ICM And PKO Math
            </Link>
            <Link href={`/hub/training/equity-calculator?src=${srcParam}`} style={{ border: '1px solid rgba(148,163,184,0.35)', color: '#38BDF8', padding: '10px 16px', fontWeight: 600, textDecoration: 'none', fontSize: 14 }}>
              Run Hand Equity Calculator
            </Link>
            <Link href={`/compare/best-free-pko-bounty-calculators?src=${srcParam}`} style={{ border: '1px solid rgba(34,197,94,0.45)', color: '#22C55E', padding: '10px 16px', fontWeight: 600, textDecoration: 'none', fontSize: 14 }}>
              Compare Free PKO &amp; ICM Calculators
            </Link>
          </div>
        </header>

        <section aria-labelledby="push-fold-grid" style={{ background: '#0a1a2b', border: '1px solid rgba(0,212,255,0.32)', padding: 20, marginBottom: 24 }}>
          <h2 id="push-fold-grid" style={{ fontSize: 21, color: '#f8fafc', margin: '0 0 8px' }}>
            13x13 Hand Grid Heatmap ({spot.stackBb}BB {spot.position}, {spot.modelLabel})
          </h2>
          <p style={{ fontSize: 13, color: '#94a3b8', margin: '0 0 12px' }}>
            Suited Hands Sit Above The Diagonal; Offsuit Hands Sit Below. Every Cell Matches The Ranges Listed Below.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12, color: '#e2e8f0', marginBottom: 12 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 12, height: 12, display: 'inline-block', background: '#00D4FF', border: '1px solid #86daff' }} />
              Shove &amp; BB Call ({spot.bbCallPct})
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 12, height: 12, display: 'inline-block', background: 'rgba(34,197,94,0.32)', border: '1px solid #22C55E' }} />
              Shove Only - BB Folds (Total Shove {spot.shovePct})
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 12, height: 12, display: 'inline-block', background: '#040d18', border: '1px solid rgba(148,163,184,0.22)' }} />
              Fold
            </span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <div
              data-push-fold-grid="true"
              role="grid"
              aria-label={`13x13 Push/Fold Heatmap For ${spot.stackBb}BB ${spot.position}`}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(13, minmax(24px, 1fr))',
                gap: 2,
                minWidth: 340,
                maxWidth: 540,
              }}
            >
              {PUSH_FOLD_MATRIX_RANKS.map((r1, row) =>
                PUSH_FOLD_MATRIX_RANKS.map((r2, col) => {
                  const hand = row === col ? `${r1}${r2}` : row < col ? `${r1}${r2}s` : `${r2}${r1}o`;
                  const isShove = shoveSet.has(hand);
                  const isCall = bbCallSet.has(hand);
                  const bg = isShove && isCall
                    ? 'rgba(0,212,255,0.28)'
                    : isShove
                      ? 'rgba(34,197,94,0.24)'
                      : isCall
                        ? 'rgba(56,189,248,0.2)'
                        : '#040d18';
                  const fg = isShove && isCall
                    ? '#86daff'
                    : isShove
                      ? '#86efac'
                      : isCall
                        ? '#38BDF8'
                        : '#64748b';
                  const borderColor = isShove && isCall
                    ? 'rgba(0,212,255,0.65)'
                    : isShove
                      ? 'rgba(34,197,94,0.55)'
                      : 'rgba(148,163,184,0.14)';
                  return (
                    <div
                      key={hand}
                      role="gridcell"
                      title={`${hand}: ${isShove && isCall ? 'Shove And BB Call' : isShove ? 'Shove' : 'Fold'}`}
                      style={{
                        fontSize: 10.5,
                        fontWeight: isShove ? 800 : 500,
                        textAlign: 'center',
                        padding: '5px 1px',
                        background: bg,
                        color: fg,
                        border: `1px solid ${borderColor}`,
                      }}
                    >
                      {hand}
                    </div>
                  );
                }),
              )}
            </div>
          </div>
        </section>

        <section aria-labelledby="push-fold-table" style={{ background: '#0a1a2b', border: '1px solid rgba(148,163,184,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="push-fold-table" style={{ fontSize: 21, color: '#f8fafc', margin: '0 0 12px' }}>
            Range Breakdown ({spot.modelLabel})
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ background: '#040d18', color: '#94a3b8', textAlign: 'left' }}>
                  <th style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.25)', width: '28%' }}>Parameter</th>
                  <th style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.25)', color: '#00D4FF' }}>{spot.modelLabel}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#94a3b8' }}>Stack Depth And Seat</td>
                  <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', fontWeight: 700, color: '#f8fafc' }}>{spot.stackBb}BB · {spot.position} ({spot.anteModel})</td>
                </tr>
                <tr>
                  <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#94a3b8' }}>{spot.isNash ? 'Nash Push Range' : 'Approximate Push Range'} ({spot.shovePct})</td>
                  <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#22C55E', fontWeight: 600, lineHeight: 1.5 }}>{spot.shoveRange}</td>
                </tr>
                <tr>
                  <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#94a3b8' }}>{spot.isNash ? 'Big Blind Nash Call Range' : 'Approximate Big Blind Call Range'} ({spot.bbCallPct})</td>
                  <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#38BDF8', fontWeight: 600, lineHeight: 1.5 }}>{spot.bbCallRange}</td>
                </tr>
                <tr>
                  <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#94a3b8' }}>ICM Pay-Jump Adjustment</td>
                  <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#e2e8f0', lineHeight: 1.5 }}>{spot.icmAdjustment}</td>
                </tr>
                <tr>
                  <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#94a3b8' }}>PKO Bounty Adjustment</td>
                  <td style={{ padding: '10px 12px', borderBottom: '1px solid rgba(148,163,184,0.16)', color: '#e2e8f0', lineHeight: 1.5 }}>{spot.pkoAdjustment}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p data-testid="push-fold-spot-method-line" style={{ fontSize: 12, lineHeight: 1.6, color: '#94a3b8', margin: '12px 0 0' }}>
            {spot.methodLine} {spot.notModelledLine}
          </p>
        </section>

        <section aria-labelledby="push-fold-takeaways" style={{ background: '#0a1a2b', border: '1px solid rgba(148,163,184,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="push-fold-takeaways" style={{ fontSize: 21, color: '#f8fafc', margin: '0 0 12px' }}>
            Key Tournament Takeaways
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7, color: '#e2e8f0' }}>
            {spot.takeaways.map((point) => (
              <li key={point} style={{ marginBottom: 8 }}>{point}</li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="push-fold-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,163,184,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="push-fold-faq" style={{ fontSize: 21, color: '#f8fafc', marginTop: 0 }}>
            Frequently Asked Questions
          </h2>
          {spot.faqs.map((faq) => (
            <div key={faq.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{faq.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{faq.a}</p>
            </div>
          ))}
        </section>

        <section aria-labelledby="push-fold-related" style={{ background: '#0a1a2b', border: '1px solid rgba(148,163,184,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="push-fold-related" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Related Short-Stack Push/Fold Charts
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, marginBottom: 16 }}>
            {relatedSpots.map((item) => (
              <Link
                key={item.slug}
                href={`/tools/push-fold/${item.slug}`}
                style={{
                  background: '#040d18',
                  border: '1px solid rgba(56,189,248,0.28)',
                  padding: 14,
                  textDecoration: 'none',
                  display: 'block',
                }}
              >
                <div style={{ fontSize: 11, color: '#00D4FF', textTransform: 'uppercase', fontWeight: 700 }}>{item.stackBb}BB · {item.position}</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#f8fafc', margin: '4px 0' }}>{item.title}</div>
                <div style={{ fontSize: 12, color: '#22C55E', fontWeight: 600 }}>{item.isNash ? 'Nash Push' : 'Approximate Push'}: {item.shovePct}</div>
              </Link>
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {allSiblingSpots.map((item) => (
              <Link
                key={item.slug}
                href={`/tools/push-fold/${item.slug}`}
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

        <SmarterScheduleAlertBar variant="icm" label="Push/Fold ICM Spot" redirectPath={pagePath} />
        <SmarterAccountUnlockGate variant="calculator-pro" context={srcParam} redirectPath={pagePath} />
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher title={spot.h1} canonicalUrl={pageUrl} />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title={spot.h1}
            canonicalUrl={pageUrl}
            badgeType="gto"
            badgeLabel={spot.isNash ? "Heads-Up Push Or Fold Nash" : "Approximate Push/Fold Chart"}
            badgeValue={`${spot.stackBb}BB ${spot.position}`}
            summary={`${spot.stackBb}BB ${spot.position} ${spot.isNash ? 'Nash Push' : 'Approximate Push'} ${spot.shovePct} | BB Call ${spot.bbCallPct}`}
            slug={spot.slug}
          />
        </div>
      </main>
    </div>
  );
}
