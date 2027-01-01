/* ═══════════════════════════════════════════════════════════════════════════
   /glossary/<slug> - ONE PAGE PER POKER TERM (AEO section 3.4, 2026-09-22)
   ═══════════════════════════════════════════════════════════════════════════

   A "what is X" prompt retrieves best from a page whose URL, <title>, <h1>
   and first paragraph all answer the same question. So each term gets its
   own statically generated page: the term is the h1, the definition is the
   first thing under it, the related terms are real links, and the page
   ships a DefinedTerm that points back at the DefinedTermSet on /glossary,
   plus a BreadcrumbList.

   Paths and content come from src/content/glossary/terms.js. fallback is
   false, so a slug that is not in the module is a real 404, never an empty
   shell. The title is fitted by src/lib/seo/titleFit.js, which counts the
   " | Smarter.Poker" suffix SEOHead appends.

   Copy follows the house rule: Title Case, no em dashes.
   ═══════════════════════════════════════════════════════════════════════════ */

import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import { openQuickSignup } from '../../src/components/seo/SmarterQuickSignupSheet';
import { trackSeoFunnelEvent } from '../../src/lib/seo/seoFunnelTelemetry';
import { resolveConceptToolBridge } from '../../src/lib/seo/conceptToolBridge.mjs';
import seoKitStyles from '../../src/components/seo/SmarterSeoKit.module.css';
import { firstThatFits } from '../../src/lib/seo/titleFit.js';
import {
  GLOSSARY_TERMS,
  GLOSSARY_PATH,
  GLOSSARY_URL,
  GLOSSARY_SET_ID,
  CATEGORY_PRODUCTS,
  getGlossaryTerm,
  relatedGlossaryTerms,
  glossaryTermPath,
} from '../../src/content/glossary/terms';
import { LESSONS, lessonPath } from '../../src/content/learn/lessons';
import { getGlossarySameAs } from '../../src/lib/seo/wikidataConcepts';

/** Whole sentences of the definition, up to about a search snippet. */
function metaDescription(definition, termName = '') {
  const sentences = String(definition).match(/[^.?!]+[.?!]+(\s|$)/g) || [String(definition)];
  let out = '';
  for (const sentence of sentences) {
    const next = (out + sentence).trim();
    if (out && next.length > 160) break;
    out = `${next} `;
  }
  const base = out.trim();
  if (base.length >= 110) return base;
  const suffix = termName
    ? ` Learn ${termName} poker strategy, worked examples, and free GTO drills on Smarter.Poker.`
    : ' Learn poker strategy, worked table examples, and free GTO drills on Smarter.Poker.';
  const combined = `${base}${suffix}`;
  return combined.length <= 160 ? combined : `${combined.slice(0, 157).replace(/\s+\S*$/, '')}...`;
}

export async function getStaticPaths() {
  return {
    paths: GLOSSARY_TERMS.map((t) => ({ params: { term: t.slug } })),
    fallback: false,
  };
}

export async function getStaticProps({ params }) {
  const term = getGlossaryTerm(params?.term);
  if (!term) return { notFound: true };
  const lessons = LESSONS.filter((l) => Array.isArray(l.glossary) && l.glossary.includes(term.slug)).map((l) => ({
    slug: l.slug,
    title: l.title,
    category: l.category,
  }));
  return {
    props: {
      term,
      related: relatedGlossaryTerms(term).map((r) => ({ slug: r.slug, term: r.term })),
      products: CATEGORY_PRODUCTS[term.category] || [],
      lessons,
    },
  };
}

export default function GlossaryTermPage({ term, related, products, lessons = [] }) {
  const path = glossaryTermPath(term.slug);
  const canonicalPath = path;
  const url = `https://smarter.poker${path}`;
  const bridge = resolveConceptToolBridge({
    kind: 'glossary',
    slug: term.slug,
    title: term.term,
    category: term.category,
  });

  const handleBridgeSignup = () => {
    trackSeoFunnelEvent('seo_concept_bridge_click', {
      kind: 'glossary',
      slug: term.slug,
      target_tool: bridge.toolHref,
      action: 'signup',
    });
    openQuickSignup({
      unlockKey: bridge.unlockKey,
      redirectPath: canonicalPath,
      source: 'glossary-tool-bridge',
      eyebrow: bridge.eyebrow,
      title: `Practice ${term.term} Free In 107 GTO Games`,
      subtitle: `Apply ${term.term} With ${bridge.toolLabel}, 107 Interactive GTO Training Games, And Cloud Study Progress.`,
    });
  };
  // "What Is Poker Union In Poker?" says poker twice; a term that already
  // names the game is asked about as it is.
  const inPoker = /\bpoker\b/i.test(term.term) ? '' : ' In Poker';
  const title = firstThatFits([
    `What Is ${term.term}${inPoker}? Definition`,
    `What Is ${term.term}${inPoker}?`,
    `${term.term}${inPoker}`,
    term.term,
  ]);
  const schema = [
    {
      '@type': 'DefinedTerm',
      '@id': `${url}#term`,
      name: term.term,
      description: term.definition,
      url,
      termCode: term.slug,
      sameAs: getGlossarySameAs(term.slug),
      inDefinedTermSet: {
        '@type': 'DefinedTermSet',
        '@id': GLOSSARY_SET_ID,
        name: 'Smarter.Poker Poker Glossary',
        url: GLOSSARY_URL,
      },
    },
    {
      '@type': 'WebPage',
      '@id': `${url}#page`,
      url,
      name: title,
      description: metaDescription(term.definition),
      inLanguage: 'en-US',
      mainEntity: { '@id': `${url}#term` },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', 'article p:first-of-type'],
      },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Poker Glossary', item: GLOSSARY_URL },
        { '@type': 'ListItem', position: 3, name: term.term, item: url },
      ],
    },
    {
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: [
        {
          '@type': 'Question',
          name: `What Is ${term.term}${inPoker}?`,
          acceptedAnswer: {
            '@type': 'Answer',
            text: term.definition,
          },
        },
      ],
    },
  ];

  return (
    <>
      <SEOHead
        title={title}
        description={metaDescription(term.definition, term.term)}
        canonical={path}
        ogImage={`/api/og/tool-card?tool=glossary&title=${encodeURIComponent(term.term)}&subtitle=${encodeURIComponent(term.definition.slice(0, 110) + '...')}&statLabel=CATEGORY&statValue=${encodeURIComponent(term.category.toUpperCase())}`}
        jsonLd={schema}
      />

      <main style={styles.page}>
        <article style={styles.article}>
          <nav aria-label="Breadcrumb" style={styles.crumbs}>
            <Link href="/" style={styles.crumbLink}>
              Smarter.Poker
            </Link>
            <span style={styles.crumbSep} aria-hidden="true">
              /
            </span>
            <Link href={GLOSSARY_PATH} style={styles.crumbLink}>
              Poker Glossary
            </Link>
            <span style={styles.crumbSep} aria-hidden="true">
              /
            </span>
            <span>{term.term}</span>
          </nav>

          <h1 style={styles.h1}>{term.term}</h1>

          <p style={styles.lead}>{term.definition}</p>

          <SmarterScheduleAlertBar
            variant="learn"
            label={term.term}
            redirectPath={`/glossary/${term.slug}`}
          />

          <p style={styles.category}>
            Category:{' '}
            <Link href={`${GLOSSARY_PATH}#${term.category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`} style={styles.inlineLink}>
              {term.category}
            </Link>
          </p>

          <section
            data-testid="concept-tool-bridge"
            aria-label={bridge.eyebrow}
            className={seoKitStyles.kit}
            style={{
              margin: '20px 0 24px',
              padding: '16px 18px',
              background: 'linear-gradient(180deg, #111827 0%, #0b1120 100%)',
              border: '1px solid #2563eb',
              boxShadow: 'inset 0 1px 0 rgba(56, 189, 248, 0.35), 0 8px 20px rgba(0, 0, 0, 0.45)',
              borderRadius: 0,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '14px 16px',
              maxWidth: '100%',
              boxSizing: 'border-box',
            }}
          >
            <div style={{ flex: '1 1 240px', minWidth: 0 }}>
              <span className={seoKitStyles.eyebrowTag}>{bridge.eyebrow}</span>
              <h2
                style={{
                  margin: '8px 0 4px',
                  fontSize: '17px',
                  fontWeight: 800,
                  color: '#f8fafc',
                  lineHeight: 1.25,
                  overflowWrap: 'anywhere',
                }}
              >
                {bridge.headline}
              </h2>
              <p
                style={{
                  margin: 0,
                  fontSize: '13.5px',
                  lineHeight: 1.5,
                  color: '#cbd5e1',
                }}
              >
                {bridge.subcopy}
              </p>
            </div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '10px',
                flex: '1 1 260px',
                maxWidth: '100%',
                minWidth: 0,
              }}
            >
              <Link
                href={bridge.toolHref}
                data-testid="concept-bridge-tool-link"
                onClick={() =>
                  trackSeoFunnelEvent('seo_concept_bridge_click', {
                    kind: 'glossary',
                    slug: term.slug,
                    target_tool: bridge.toolHref,
                    action: 'tool',
                  })
                }
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '10px 16px',
                  background: '#0b1120',
                  border: '1px solid #38bdf8',
                  borderRadius: 0,
                  color: '#38bdf8',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  lineHeight: 1.25,
                  textAlign: 'center',
                  textDecoration: 'none',
                  whiteSpace: 'normal',
                  maxWidth: '100%',
                  boxSizing: 'border-box',
                }}
              >
                Open {bridge.toolLabel} Free
              </Link>
              <Link
                href={bridge.academyHref || '/hub/poker-academy'}
                data-testid="concept-bridge-academy-link"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '10px 16px',
                  background: 'rgba(56, 189, 248, 0.14)',
                  border: '1px solid rgba(125, 211, 252, 0.45)',
                  borderRadius: 0,
                  color: '#bae6fd',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  lineHeight: 1.25,
                  textAlign: 'center',
                  textDecoration: 'none',
                  whiteSpace: 'normal',
                  maxWidth: '100%',
                  boxSizing: 'border-box',
                }}
              >
                Free Course: {bridge.academyLabel || 'Zero-To-Hero Poker Academy'}
              </Link>
              <button
                type="button"
                data-testid="concept-bridge-signup-cta"
                onClick={handleBridgeSignup}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '10px 16px',
                  background: '#2563eb',
                  border: '1px solid #38bdf8',
                  borderRadius: 0,
                  color: '#ffffff',
                  fontSize: '13.5px',
                  fontWeight: 800,
                  lineHeight: 1.25,
                  textAlign: 'center',
                  whiteSpace: 'normal',
                  maxWidth: '100%',
                  boxSizing: 'border-box',
                  cursor: 'pointer',
                }}
              >
                Practice Free In 107 GTO Games
              </button>
            </div>
          </section>

          {related.length > 0 && (
            <>
              <h2 style={styles.h2}>Related Terms</h2>
              <ul style={styles.chips}>
                {related.map((r) => (
                  <li key={r.slug}>
                    <Link href={glossaryTermPath(r.slug)} style={styles.chip}>
                      {r.term}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}

          {lessons.length > 0 && (
            <>
              <h2 style={styles.h2}>Strategy Lessons</h2>
              <ul style={styles.list}>
                {lessons.map((l) => (
                  <li key={l.slug} style={styles.item}>
                    <Link href={lessonPath(l.slug)} style={styles.link}>
                      {l.title}
                    </Link>
                    <span style={styles.itemText}>Category: {l.category}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {products.length > 0 && (
            <>
              <h2 style={styles.h2}>On Smarter.Poker</h2>
              <ul style={styles.list}>
                {products.map((p) => (
                  <li key={p.href} style={styles.item}>
                    {p.href === '/hub/club-arena' || /^\/hub\/club-arena[/?#]/.test(p.href) ? (
                      <a href={p.href} style={styles.link}>
                        {p.name}
                      </a>
                    ) : (
                      <Link href={p.href} style={styles.link}>
                        {p.name}
                      </Link>
                    )}
                    <span style={styles.itemText}>{p.text}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <div style={{ marginTop: 32 }}>
            <SmarterConversionCta
              eyebrow="Free Poker Training & Tools"
              title={`Practice ${term.term} Concepts Free On Smarter.Poker`}
              description="Turn Poker Vocabulary Into Winning Table Decisions With 107 GTO Training Games, 13x13 Preflop Ranges, And Live Room Discovery."
              primaryLabel="Create Free Account"
              primaryHref={`/auth/signup?redirect=/hub/training&src=glossary-${encodeURIComponent(term.slug)}`}
              secondaryLabel="Explore Strategy Lessons"
              secondaryHref="/learn"
            />
          </div>

          <CitationBacklinkBox
            title={`${term.term} Poker Definition`}
            canonicalUrl={url}
            badgeType="gto"
            badgeLabel="Poker Glossary Term"
            badgeValue={term.term}
            summary={term.definition}
            slug={`glossary-${term.slug}`}
          />

          <AiPromptLauncher
            title={term.term}
            canonicalUrl={url}
            markdownUrl={`${url}.md`}
          />

          <div style={{ margin: '28px 0' }}>
            <AiQuickAnswerBox
              label={`Quick Answer (2027) - ${term.term}`}
              summary={`${term.shortDefinition || term.definition || ''} Explore Interactive Poker Calculators, Strategy Guides, And Live Room Schedules On Smarter.Poker.`}
              links={[
                { label: 'Best Free GTO Trainers (2027)', href: '/compare/best-free-gto-poker-trainers-2027' },
                { label: 'Free Poker Odds Calculator', href: '/tools/poker-odds-calculator' },
                { label: 'Daily Poker Freerolls', href: '/freerolls' },
              ]}
            />
            <SmarterExitIntentOffer
              context={`glossary-${term.slug}`}
              redirectPath={`${GLOSSARY_PATH}/${term.slug}`}
              headline="Before You Go: Save Your Poker Study Deck & 500 Free Diamonds"
              subline="Create Your Free Account To Save Glossary Notes, Track Poker Rooms & Join KINGS CLUB."
            />
            <SmarterAccountUnlockGate
              variant="study-deck"
              context="glossary-term"
              redirectPath={`${GLOSSARY_PATH}/${term.slug}`}
            />
          </div>

          <p style={styles.back}>
            <Link href={GLOSSARY_PATH} style={styles.inlineLink}>
              Back To The Poker Glossary
            </Link>
          </p>

          <p style={styles.compliance}>Free To Play. 18+. Diamonds And Chips Have No Cash Value.</p>
        </article>
      </main>
    </>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    background: 'linear-gradient(180deg, #0a0a12 0%, #050510 100%)',
    color: '#e6ecf5',
    fontFamily: 'var(--font-inter), -apple-system, BlinkMacSystemFont, sans-serif',
  },
  article: { maxWidth: 760, margin: '0 auto', padding: '40px 16px 64px' },
  crumbs: { fontSize: 13, color: '#7f8ca3', margin: '0 0 16px', display: 'flex', gap: 8, flexWrap: 'wrap' },
  crumbLink: { color: '#9fd8ff', textDecoration: 'none' },
  crumbSep: { color: '#4b5568' },
  h1: {
    fontFamily: 'var(--font-orbitron), sans-serif',
    fontSize: 'clamp(24px, 4vw, 36px)',
    fontWeight: 700,
    lineHeight: 1.25,
    color: '#ffffff',
    margin: '0 0 20px',
    letterSpacing: '0.5px',
    overflowWrap: 'anywhere',
  },
  h2: {
    fontFamily: 'var(--font-orbitron), sans-serif',
    fontSize: 'clamp(17px, 2.4vw, 21px)',
    fontWeight: 600,
    color: '#ffffff',
    margin: '32px 0 12px',
    letterSpacing: '0.5px',
  },
  lead: { fontSize: 18, lineHeight: 1.7, color: '#dbe4f0', margin: '0 0 12px' },
  category: { fontSize: 14, color: '#7f8ca3', margin: '0 0 8px' },
  chips: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexWrap: 'wrap', gap: 8 },
  chip: {
    display: 'inline-block',
    padding: '6px 12px',
    borderRadius: 0,
    border: '1px solid rgba(0, 198, 255, 0.25)',
    color: '#9fd8ff',
    fontSize: 14,
    textDecoration: 'none',
  },
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 },
  item: {
    background: 'rgba(255, 255, 255, 0.04)',
    border: '1px solid rgba(0, 198, 255, 0.18)',
    borderRadius: 0,
    padding: '14px 16px 12px',
  },
  link: {
    display: 'block',
    fontFamily: 'var(--font-orbitron), sans-serif',
    fontSize: 15,
    fontWeight: 600,
    color: '#00c6ff',
    textDecoration: 'none',
    marginBottom: 6,
    letterSpacing: '0.5px',
  },
  itemText: { fontSize: 14, lineHeight: 1.55, color: '#b8c4d6' },
  inlineLink: { color: '#9fd8ff', textDecoration: 'underline' },
  back: { fontSize: 15, margin: '32px 0 0' },
  compliance: { fontSize: 12, lineHeight: 1.6, color: '#7f8ca3', margin: '24px 0 0' },
};
