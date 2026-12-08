/* ═══════════════════════════════════════════════════════════════════════════
   /learn/category/<category> - POKER STRATEGY TOPIC CLUSTER PILLAR PAGES
   ═══════════════════════════════════════════════════════════════════════════

   One statically generated CollectionPage per strategy category in
   src/content/learn/lessons.js (Preflop, Postflop, Math, Tournaments, Cash,
   Bankroll, Mental Game, Theory). Every lesson in the category is rendered as
   a server-side <a href> with its one-sentence answer beside it, plus links
   to the matching interactive Smarter.Poker vertical and training tools.

   Copy follows the house rule: Title Case, no em dashes.
   ═══════════════════════════════════════════════════════════════════════════ */

import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import CitationBacklinkBox from '../../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../../src/components/seo/AiPromptLauncher';
import FaqSection from '../../../src/components/seo/FaqSection';
import SmarterConversionCta from '../../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import AcademyContextualBridge from '../../../src/components/seo/AcademyContextualBridge';
import SmarterSeoMasthead from '../../../src/components/seo/SmarterSeoMasthead';
import SmarterMiniGtoDrill from '../../../src/components/seo/SmarterMiniGtoDrill';
import { fitMetaDescription } from '../../../src/lib/seo/titleFit.js';
import {
  LEARN_PATH,
  LEARN_URL,
  LEARN_COLLECTION_ID,
  ORGANIZATION_ID,
  WEBSITE_ID,
  SITE_URL,
  LEARN_MODIFIED,
  lessonPath,
  categoryAnchor,
  learnCategoryPath,
} from '../../../src/lib/learn/learnSite.js';
import { LEARN_CATEGORIES, CATEGORY_INTROS, LESSONS } from '../../../src/content/learn/lessons.js';

const CATEGORY_FEATURES = {
  Preflop: { href: '/features/preflop-charts-matrix', name: 'GTO Preflop Charts And Range Matrix', toolHref: '/hub/preflop-charts', toolName: 'Preflop Range Lab' },
  Postflop: { href: '/features/poker-training-games', name: 'GTO Poker Training Games', toolHref: '/hub/training', toolName: 'GTO Training Hub' },
  Math: { href: '/features/poker-equity-calculators', name: 'Poker Equity And ICM Calculators', toolHref: '/tools/poker-odds-calculator', toolName: 'Multiway Equity Calculator' },
  Tournaments: { href: '/features/poker-equity-calculators', name: 'Tournament ICM And Payout Calculators', toolHref: '/tools/icm-calculator', toolName: 'Tournament ICM Calculator' },
  Cash: { href: '/features/poker-near-me', name: 'Live Poker Near Me And Cardroom Finder', toolHref: '/hub/poker-near-me/lobby', toolName: 'Poker Near Me Directory' },
  Bankroll: { href: '/features/bankroll-tax-tracker', name: 'Poker Bankroll And Tax Ledger', toolHref: '/hub/bankroll-manager', toolName: 'Bankroll Manager' },
  'Mental Game': { href: '/features/poker-ai-coach', name: 'Jarvis And PokerBrain AI Coaching', toolHref: '/hub/training/tilt-guard', toolName: 'Tilt Guard' },
  Theory: { href: '/features/virtual-poker-sandbox', name: 'Virtual Poker Table Sandbox', toolHref: '/hub/training/solutions', toolName: 'GTO Solutions Browser' },
};

export async function getStaticPaths() {
  return {
    paths: LEARN_CATEGORIES.map((c) => ({ params: { category: categoryAnchor(c) } })),
    fallback: false,
  };
}

export async function getStaticProps({ params }) {
  const slug = String(params?.category || '').toLowerCase();
  const category = LEARN_CATEGORIES.find((c) => categoryAnchor(c) === slug);
  if (!category) return { notFound: true };

  const lessons = LESSONS.filter((l) => l.category === category).map((l) => ({
    slug: l.slug,
    title: l.title,
    summary: l.summary,
  }));

  const otherCategories = LEARN_CATEGORIES.filter((c) => c !== category).map((c) => ({
    name: c,
    href: learnCategoryPath(c),
  }));

  return {
    props: {
      category,
      slug,
      intro: CATEGORY_INTROS[category] || '',
      lessons,
      otherCategories,
      feature: CATEGORY_FEATURES[category] || CATEGORY_FEATURES.Preflop,
    },
  };
}

function categoryFaqs({ category, intro, lessons, feature }) {
  const topLessons = lessons.slice(0, 3).map((l) => l.title).join(', ');
  return [
    {
      question: `What Does ${category} Poker Strategy Cover?`,
      answer: `${intro} This cluster includes ${lessons.length} free worked lessons${topLessons ? `, starting with ${topLessons}` : ''}.`,
    },
    {
      question: `How Can I Practice ${category} Poker Strategy For Free?`,
      answer: `Pair these ${lessons.length} ${category} lessons with the free ${feature.toolName} and ${feature.name} on Smarter.Poker to drill solver-backed frequencies with no real-money risk.`,
    },
  ];
}

function categorySchema({ category, path, description, lessons, faqs }) {
  const url = `${SITE_URL}${path}`;
  return [
    {
      '@type': 'CollectionPage',
      '@id': `${url}#collection`,
      name: `${category} Poker Strategy Lessons`,
      description,
      url,
      inLanguage: 'en-US',
      dateModified: LEARN_MODIFIED,
      isAccessibleForFree: true,
      isPartOf: { '@id': LEARN_COLLECTION_ID },
      publisher: { '@id': ORGANIZATION_ID },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', 'main p:first-of-type'],
      },
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: lessons.length,
        itemListElement: lessons.map((l, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          url: `${SITE_URL}${lessonPath(l.slug)}`,
          name: l.title,
        })),
      },
    },
    {
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: faqs.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: item.answer },
      })),
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Poker Strategy Lessons', item: LEARN_URL },
        { '@type': 'ListItem', position: 3, name: `${category} Strategy`, item: url },
      ],
    },
  ];
}

export default function LearnCategoryPillarPage({ category, intro, lessons, otherCategories, feature }) {
  const path = learnCategoryPath(category);
  const faqs = categoryFaqs({ category, intro, lessons, feature });
  const description = fitMetaDescription(
    `Free ${category} Poker Strategy: ${lessons.length} GTO Lessons, Charts & Interactive Drills On Smarter.Poker. ${intro}`,
    158,
  );

  return (
    <>
      <SEOHead
        title={`${category} Poker Strategy: ${lessons.length} Free GTO Guides`}
        description={description}
        canonical={path}
        ogImage={`/api/og/tool-card?tool=learn&title=${encodeURIComponent(`${category} Poker Strategy`)}&subtitle=${encodeURIComponent(`${lessons.length} Free GTO Guides`)}`}
        markdownUrl={`${SITE_URL}${path}.md`}
        jsonLd={categorySchema({ category, path, description, lessons, faqs })}
      />

      <main style={styles.page}>
        <div style={styles.wrap}>
          <nav aria-label="Breadcrumb" style={styles.crumbs}>
            <Link href="/" style={styles.crumbLink}>
              Smarter.Poker
            </Link>
            <span style={styles.crumbSep} aria-hidden="true">
              /
            </span>
            <Link href={LEARN_PATH} style={styles.crumbLink}>
              Poker Strategy Lessons
            </Link>
            <span style={styles.crumbSep} aria-hidden="true">
              /
            </span>
            <span>{category} Strategy</span>
          </nav>

          <SmarterSeoMasthead
            vertical="learn"
            eyebrow={`${category} Strategy Cluster`}
            title={`${category} Poker Strategy Lessons`}
            lead={`${intro} Browse ${lessons.length} Free ${category} Lessons Below, Each Backed By Solver Ranges & Interactive Smarter.Poker Training Tools.`}
            stats={[
              { label: 'Free Lessons', value: `${lessons.length} Guides` },
              { label: 'Cost To Study', value: '$0 Free' },
              { label: 'Primary Tool', value: feature.toolName },
              { label: 'GTO Drills', value: '107 Games' },
            ]}
            redirectPath={path}
            unlockKey={`masthead-learn-category-${categoryAnchor(category)}`}
            primaryCtaLabel={`Start Free ${category} Training`}
            secondaryHref={feature.toolHref}
            secondaryLabel={`Open ${feature.toolName}`}
          />

          <SmarterMiniGtoDrill category={category} redirectPath={path} />

          <section style={styles.section}>
            <h2 style={styles.h2}>All {category} Lessons</h2>
            <ul style={styles.list}>
              {lessons.map((l) => (
                <li key={l.slug} style={styles.item}>
                  <Link href={lessonPath(l.slug)} style={styles.link}>
                    {l.title}
                  </Link>
                  <span style={styles.summary}>{l.summary}</span>
                </li>
              ))}
            </ul>
          </section>

          <section style={styles.cta}>
            <h2 style={styles.h2}>Practice {category} Strategy On Smarter.Poker</h2>
            <p style={styles.intro}>
              Drill What You Read Using Our Free {category} Tools And Feature Guides:
            </p>
            <ul style={styles.chips}>
              <li>
                <Link href={feature.toolHref} style={styles.chip}>
                  Open {feature.toolName}
                </Link>
              </li>
              <li>
                <Link href={feature.href} style={styles.chip}>
                  Explore {feature.name}
                </Link>
              </li>
              <li>
                <Link href="/tools/preflop-ranges/btn" style={styles.chip}>
                  BTN Preflop Ranges
                </Link>
              </li>
              <li>
                <Link href="/tools/board-texture-analyzer" style={styles.chip}>
                  Board Texture Analyzer
                </Link>
              </li>
              <li>
                <Link href="/compare/smarter-poker-vs-piosolver" style={styles.chip}>
                  Smarter.Poker Vs PioSOLVER
                </Link>
              </li>
              <li>
                <Link href="/compare/smarter-poker-vs-flopzilla" style={styles.chip}>
                  Smarter.Poker Vs Flopzilla
                </Link>
              </li>
              <li>
                <Link href="/glossary" style={styles.chip}>
                  Poker Glossary
                </Link>
              </li>
            </ul>
          </section>

          <SmarterConversionCta
            eyebrow={`Free ${category} Training Account`}
            title={`Practice ${category} Poker Strategy With 107 Free GTO Games`}
            description={`Put These ${lessons.length} ${category} Lessons Into Action With Interactive Solver Drills, Personal Leak Tracking, And Free Bankroll Tools.`}
            primaryLabel="Start Free GTO Training"
            primaryHref={`/auth/signup?redirect=/hub/training&src=learn-category-${categoryAnchor(category)}`}
            secondaryLabel={`Open ${feature.toolName}`}
            secondaryHref={feature.toolHref}
          />

          <AcademyContextualBridge topic="category" />
          <SmarterAccountUnlockGate
            variant={category === 'Preflop' ? 'solver-matrix' : 'study-deck'}
            context={`learn-category-${categoryAnchor(category)}`}
            title={`Unlock Full ${category} Study Deck, Solver Drills & Cheat Sheets Free`}
            redirectPath={path}
          />

          <FaqSection title={`${category} Poker Strategy Questions`} faqs={faqs} />

          <section style={styles.section}>
            <h2 style={styles.h2}>Other Poker Strategy Topic Clusters</h2>
            <ul style={styles.chips}>
              {otherCategories.map((c) => (
                <li key={c.href}>
                  <Link href={c.href} style={styles.chip}>
                    {c.name} Strategy
                  </Link>
                </li>
              ))}
              <li>
                <Link href={LEARN_PATH} style={styles.chip}>
                  All Strategy Lessons
                </Link>
              </li>
            </ul>
          </section>

          <CitationBacklinkBox
            title={`${category} Poker Strategy Lessons`}
            canonicalUrl={`${SITE_URL}${path}`}
            badgeType="gto"
            badgeLabel={`${category} Strategy Cluster`}
            badgeValue="Smarter.Poker Strategy Encyclopedia"
            summary={description}
            slug={`learn-category-${categoryAnchor(category)}`}
          />

          <AiPromptLauncher
            title={`${category} Poker Strategy Lessons`}
            canonicalUrl={`${SITE_URL}${path}`}
            markdownUrl={`${SITE_URL}${path}.md`}
          />

          <p style={styles.compliance}>
            Free To Play. 18+. No Real Money Gambling. Chips And Diamonds Have No Cash Value.
          </p>
        </div>
      </main>
    </>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    background: 'linear-gradient(180deg, #0a1a2b 0%, #071321 100%)',
    color: '#f2f7ff',
    fontFamily: 'var(--font-inter), -apple-system, BlinkMacSystemFont, sans-serif',
  },
  wrap: { maxWidth: 900, margin: '0 auto', padding: '40px 16px 64px' },
  crumbs: { fontSize: 13, color: '#bdd0e2', margin: '0 0 16px', display: 'flex', gap: 8, flexWrap: 'wrap' },
  crumbLink: { color: '#86daff', textDecoration: 'none' },
  crumbSep: { color: '#2b4663' },
  h1: {
    fontFamily: 'var(--font-orbitron), sans-serif',
    fontSize: 'clamp(26px, 4.5vw, 40px)',
    fontWeight: 700,
    lineHeight: 1.2,
    color: '#f2f7ff',
    margin: '0 0 18px',
    letterSpacing: '0.5px',
  },
  lead: { fontSize: 18, lineHeight: 1.7, color: '#f2f7ff', margin: '0 0 18px' },
  section: { marginTop: 32 },
  h2: {
    fontFamily: 'var(--font-orbitron), sans-serif',
    fontSize: 'clamp(18px, 2.6vw, 22px)',
    fontWeight: 600,
    color: '#f2f7ff',
    margin: '0 0 10px',
    letterSpacing: '0.5px',
  },
  intro: { fontSize: 14, lineHeight: 1.6, color: '#bdd0e2', margin: '0 0 12px' },
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 },
  item: {
    background: '#0a1a2b',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '14px 16px 12px',
  },
  link: {
    display: 'block',
    fontFamily: 'var(--font-orbitron), sans-serif',
    fontSize: 15,
    fontWeight: 600,
    color: '#38bdf8',
    textDecoration: 'none',
    marginBottom: 6,
    letterSpacing: '0.5px',
  },
  summary: { fontSize: 14, lineHeight: 1.55, color: '#bdd0e2' },
  cta: {
    marginTop: 32,
    background: '#0d1f33',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '18px 18px 14px',
  },
  chips: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexWrap: 'wrap', gap: 8 },
  chip: {
    display: 'inline-block',
    padding: '6px 12px',
    borderRadius: 0,
    background: '#0d1f33',
    border: '1px solid #2b4663',
    color: '#86daff',
    fontSize: 14,
    textDecoration: 'none',
  },
  compliance: { fontSize: 12, lineHeight: 1.6, color: '#bdd0e2', margin: '32px 0 0' },
};
