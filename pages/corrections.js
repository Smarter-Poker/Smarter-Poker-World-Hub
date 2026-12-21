/**
 * /corrections: the public log of published numbers that were wrong and what
 * replaced them.
 *
 * The list is src/content/corrections.mjs. Each tool page links here from its
 * method note (CitationBacklinkBox), and a reader can report a wrong number
 * from any tool page. Law: __tests__/tool-pages-state-their-method.law.test.mjs
 *
 * House style: Title Case, zero em dashes.
 */

import React from 'react';
import Link from 'next/link';
import SEOHead from '../src/components/seo/SEOHead';
import UniversalHeader from '../src/components/ui/UniversalHeader';
import { CORRECTIONS, CORRECTIONS_AS_OF, ERROR_REPORT_EMAIL, errorReportHref } from '../src/content/corrections.mjs';
import { TOOL_METHODS } from '../src/content/tools/toolMethods.mjs';

const CANONICAL_PATH = '/corrections';
const CANONICAL_URL = `https://smarter.poker${CANONICAL_PATH}`;
const PAGE_TITLE = 'Smarter.Poker Corrections Log';
const PAGE_DESCRIPTION =
  'Every Published Smarter.Poker Calculator Number That Was Found Wrong, What Replaced It, And The Test That Now Pins It. Report A Wrong Number From Any Tool Page.';

const toolName = (path) =>
  path
    .replace('/tools/', '')
    .split('-')
    .map((w) => (w.length <= 3 && w !== 'bet' && w !== 'pot' && w !== 'iso' ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');

export default function CorrectionsPage() {
  const jsonLd = [
    {
      '@type': 'WebPage',
      '@id': `${CANONICAL_URL}#webpage`,
      name: PAGE_TITLE,
      description: PAGE_DESCRIPTION,
      url: CANONICAL_URL,
      inLanguage: 'en-US',
      dateModified: CORRECTIONS_AS_OF,
      isAccessibleForFree: true,
      publisher: { '@id': 'https://smarter.poker/#organization' },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${CANONICAL_URL}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Corrections Log', item: CANONICAL_URL },
      ],
    },
  ];

  const methodCount = Object.keys(TOOL_METHODS).length;

  return (
    <div style={styles.page}>
      <SEOHead title={PAGE_TITLE} description={PAGE_DESCRIPTION} canonical={CANONICAL_PATH} jsonLd={jsonLd} />
      <UniversalHeader pageDepth={1} />

      <main style={styles.container}>
        <nav aria-label="Breadcrumb" style={styles.breadcrumbs}>
          <Link href="/" style={styles.crumbLink}>Smarter.Poker</Link>
          <span style={styles.crumbSep}>/</span>
          <Link href="/tools" style={styles.crumbLink}>Poker Tools</Link>
          <span style={styles.crumbSep}>/</span>
          <span style={styles.crumbCurrent}>Corrections Log</span>
        </nav>

        <header style={styles.heroPlate}>
          <div style={styles.badgeRow}>
            <span style={styles.cyanBadge}>LAST CORRECTION: {CORRECTIONS_AS_OF}</span>
            <span style={styles.emeraldBadge}>{CORRECTIONS.length} {CORRECTIONS.length === 1 ? 'CORRECTION' : 'CORRECTIONS'} ON RECORD</span>
          </div>
          <h1 style={styles.h1}>Smarter.Poker Corrections Log</h1>
          <p style={styles.lead}>
            When A Number On One Of Our Calculators Is Found To Be Wrong, We Fix It At The Source, Pin The Fix With A Test That Checks It Against An Independent Calculation, And Record It Here. Entries Are Never Removed.
          </p>
          <p style={styles.lead}>
            Every Tool Page States How Its Numbers Are Calculated And What The Model Leaves Out{methodCount > 0 ? ` (${methodCount} Tools So Far)` : ''}. If A Result Does Not Match Your Own Calculation, Use The Report A Wrong Number Link On That Tool, Or Write To{' '}
            <a href={errorReportHref('Smarter.Poker Tools', CANONICAL_URL)} style={styles.inlineLink}>{ERROR_REPORT_EMAIL}</a>.
          </p>
        </header>

        {CORRECTIONS.map((c) => (
          <article key={c.id} id={c.id} style={styles.entryPlate}>
            <div style={styles.badgeRow}>
              <span style={styles.cyanBadge}>{c.date}</span>
              {c.affected.map((path) => (
                <Link key={path} href={path} style={styles.toolChip}>{toolName(path)}</Link>
              ))}
            </div>
            <h2 style={styles.h2}>{c.title}</h2>
            <dl style={styles.dl}>
              <dt style={styles.dt}>What Was Wrong</dt>
              <dd style={styles.dd}>{c.whatWasWrong}</dd>
              <dt style={styles.dt}>What It Says Now</dt>
              <dd style={styles.dd}>{c.whatItSaysNow}</dd>
              {c.reportedBy && (
                <>
                  <dt style={styles.dt}>How It Was Found</dt>
                  <dd style={styles.dd}>{c.reportedBy}</dd>
                </>
              )}
              <dt style={styles.dt}>How The Fix Is Pinned</dt>
              <dd style={styles.ddMono}>{c.guard}</dd>
            </dl>
          </article>
        ))}
      </main>
    </div>
  );
}

const chromeFrame = {
  border: '6px solid transparent',
  borderImage: "url('/images/smarterdesign/chrome-readout.webp') 21 / 8px stretch",
  borderRadius: 0,
  boxShadow: '0 14px 28px rgba(0, 0, 0, 0.65), 0 0 0 1px #02070d',
};

const styles = {
  page: { minHeight: '100vh', background: '#050811', color: '#e2e8f0', fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif' },
  container: { maxWidth: 1040, margin: '0 auto', padding: '32px 20px 96px' },
  breadcrumbs: { display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 13, color: '#94a3b8', marginBottom: 18 },
  crumbLink: { color: '#38bdf8', textDecoration: 'none' },
  crumbSep: { color: '#475569' },
  crumbCurrent: { color: '#cbd5e1', fontWeight: 600 },
  heroPlate: {
    ...chromeFrame,
    background: 'radial-gradient(120% 70% at 50% -10%, #1b426e 0%, transparent 62%), linear-gradient(160deg, #15293e 0%, #0a1a2b 44%, #040d18 100%)',
    padding: '28px 26px',
    marginBottom: 28,
  },
  entryPlate: {
    ...chromeFrame,
    background: 'linear-gradient(160deg, #10202f 0%, #0a1622 50%, #050d16 100%)',
    padding: '24px 24px 20px',
    marginBottom: 24,
    scrollMarginTop: 90,
  },
  badgeRow: { display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14, alignItems: 'center' },
  cyanBadge: { fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', padding: '4px 10px', background: 'rgba(56, 189, 248, 0.14)', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.35)' },
  emeraldBadge: { fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', padding: '4px 10px', background: 'rgba(16, 185, 129, 0.14)', color: '#34d399', border: '1px solid rgba(16, 185, 129, 0.35)' },
  toolChip: { fontSize: 12, fontWeight: 700, padding: '4px 10px', color: '#04131d', background: 'linear-gradient(180deg, #7dd3fc 0%, #38bdf8 100%)', textDecoration: 'none', boxShadow: '0 0 10px rgba(56, 189, 248, 0.35)' },
  h1: { fontSize: 'clamp(25px, 3.5vw, 35px)', fontWeight: 800, color: '#f8fafc', lineHeight: 1.2, margin: '0 0 14px 0' },
  h2: { fontSize: 20, fontWeight: 800, color: '#f8fafc', lineHeight: 1.3, margin: '0 0 14px 0' },
  lead: { fontSize: 16, lineHeight: 1.66, color: '#cbd5e1', margin: '0 0 14px 0' },
  inlineLink: { color: '#38bdf8', fontWeight: 700 },
  dl: { margin: 0 },
  dt: { fontSize: 12, fontWeight: 800, letterSpacing: '0.07em', textTransform: 'uppercase', color: '#94a3b8', margin: '12px 0 4px' },
  dd: { margin: 0, fontSize: 15, lineHeight: 1.62, color: '#dce7f3' },
  ddMono: { margin: 0, fontSize: 13, lineHeight: 1.5, color: '#9fb3c8', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', wordBreak: 'break-all' },
};
