/**
 * PROGRAMMATIC GTO DRILL BRIEFING PAGE (/hub/training/drills/[gameId])
 * ============================================================================
 * Public SSR briefing page for reviewed fixed-flop TRAINING_LIBRARY
 * games. Emits LearningResource + SoftwareApplication ($0 Offer) +
 * BreadcrumbList + FAQPage JSON-LD, Edge CDN caching via setPublicSeoHtmlCache,
 * #SMARTERDESIGN layout, strict Title Case, zero em/en dashes.
 */

import { TRAINING_FREE_LEVELS, vipOrPassSentence } from '../../../../src/content/product/passes.mjs';
import { isFixedFlopGame } from '../../../../src/lib/training/pioV31GameIds.mjs';
import { reviewedGameId, trainingTruthClassificationForGame } from '../../../../src/lib/training/trainingReviewCoverage.mjs';
import React from 'react';
import Link from 'next/link';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../../../src/components/seo/AiPromptLauncher';
import SmarterAccountUnlockGate from '../../../../src/components/seo/SmarterAccountUnlockGate';
import {
  CATEGORIES,
  getGameById,
  getGamesByCategory,
} from '../../../../src/data/TRAINING_LIBRARY';
import { getGameConfig } from '../../../../src/config/gameConfigs';
import { setPublicSeoHtmlCache } from '../../../../src/lib/seo/edgeCacheHeaders.mjs';

const SITE_ORIGIN = 'https://smarter.poker';

const ACRONYMS = new Set([
  'gto', 'icm', 'mtt', 'pko', 'plo', 'plo4', 'plo5', 'plo6', 'plo8',
  'nlh', 'nlhe', 'bb', 'sb', 'btn', 'co', 'mp', 'hj', 'lj', 'utg',
  'ev', 'spr', 'mdf', 'sng', 'vip', 'pio', 'faq', 'hu', 'rfi', 'cbet',
]);

function toTitleCase(input) {
  const clean = String(input || '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  return clean.replace(/[A-Za-z][A-Za-z0-9'’]*/g, (word, offset, whole) => {
    const before = whole.slice(Math.max(0, offset - 1), offset);
    if (before === '&' || /\d/.test(before)) return word;
    const lower = word.toLowerCase();
    if (ACRONYMS.has(lower)) return lower.toUpperCase();
    if (word.length > 1 && word === word.toUpperCase()) return word;
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  });
}

function getCategoryLabel(categoryKey) {
  const map = {
    MTT: 'MTT Tournament',
    CASH: 'Cash Game',
    SPINS: 'Spins & SNG',
    PSYCHOLOGY: 'Mental Game Psychology',
    ADVANCED: 'Advanced GTO Theory',
  };
  return map[categoryKey] || toTitleCase(CATEGORIES[categoryKey]?.name || categoryKey || 'GTO Training');
}

function getDifficultyTierLabel(difficulty) {
  const level = Number(difficulty) || 3;
  if (level <= 2) return 'Foundational (Tier 2/5)';
  if (level === 3) return 'Intermediate (Tier 3/5)';
  if (level === 4) return 'Advanced (Tier 4/5)';
  return 'Mastery Boss (Tier 5/5)';
}

function getEngineLabel(engine, gameId = null) {
  if (gameId) {
    const truth = trainingTruthClassificationForGame(gameId);
    if (truth?.code === 'SOLVER_VERIFIED' || truth?.code === 'SOLVER_COMPARISON') {
      return 'PioSOLVER 3.8.0 V31 GTO Engine';
    }
    if (truth?.label && truth.code !== 'UNVERIFIED') {
      return `${truth.label} Verification Engine`;
    }
  }
  const key = String(engine || 'PIO').toUpperCase();
  if (key === 'CHART') return 'Nash Push/Fold Chart Engine';
  if (key === 'SCENARIO') return 'Live Scenario Decision Engine';
  return 'Exact Math Verification Engine';
}

function buildSeoTitle(gameName) {
  const base = toTitleCase(gameName)
    .replace(/&/g, 'And')
    .replace(/\s+/g, ' ')
    .trim();
  const preferred = `${base} Free GTO Drill`;
  if (preferred.length <= 44) return preferred;
  const fallback = `${base} GTO Drill`;
  if (fallback.length <= 44) return fallback;
  const maxBase = 44 - ' GTO Drill'.length;
  const trimmed = base.slice(0, maxBase).replace(/\s+\S*$/, '').trim() || base.slice(0, maxBase);
  return `${trimmed} GTO Drill`;
}

function buildSeoDescription(game, config) {
  const name = toTitleCase(game.name).replace(/&/g, 'And');
  const format = toTitleCase(config.format || '6-Max Cash').replace(/&/g, 'And');
  const stack = String(config.stackDepth || '100BB');
  const focus = toTitleCase(game.description || game.focus || 'Practice Solver-Backed Decisions')
    .replace(/&/g, 'And')
    .replace(/[.!?\s]+$/, '');

  const leadWithMeta = `Practice ${name} Free On Smarter.Poker (${format}, ${stack}).`;
  const leadCompact = `Practice ${name} Free On Smarter.Poker (${stack}).`;
  const leadMinimal = `Train ${name} Free On Smarter.Poker.`;

  const suffixes = [
    'Instant Solver Frequencies, EV Verdicts, And Levels 1 To 3 Free.',
    'Instant Solver Feedback, EV Verdicts, And Levels 1 To 3 Free.',
    'Instant Solver Feedback, EV Verdicts, Levels 1 To 3 Free.',
    'Instant Solver Feedback. Levels 1 To 3 Are Free.',
    'Instant Solver Grading And EV Verdicts Free Online.',
    'Instant Solver Feedback And EV Verdicts Free.',
    'Instant Solver Grading Free In Any Browser.',
    'Graded With Instant Solver EV Verdicts.',
    'Free Solver Grading In Any Browser.',
    'Instant Solver EV Feedback Free.',
    'Free Solver Feedback Online.',
    'Levels 1 To 3 Free.',
    'Free In Any Browser.',
    'Levels 1 To 3 Free.',
    'Play Free Online.',
    'Start Free.',
    '',
  ];

  const bases = [
    `${leadWithMeta} ${focus}.`,
    `${leadCompact} ${focus}.`,
    `${leadMinimal} ${focus}.`,
    leadWithMeta,
  ];

  for (const base of bases) {
    for (const suffix of suffixes) {
      const candidate = suffix ? `${base} ${suffix}` : base;
      if (candidate.length >= 125 && candidate.length <= 156) {
        return candidate;
      }
    }
  }

  return `${leadMinimal} Instant Solver Feedback, Frequency Breakdowns, And EV Verdicts Free Online.`.slice(0, 156);
}

function buildMasteryBullets(game, config) {
  const name = toTitleCase(game.name);
  const focus = toTitleCase(game.description || game.focus || 'Execute Solver-Backed Lines');
  const format = toTitleCase(config.format || '6-Max Cash');
  const stack = String(config.stackDepth || '100BB');
  const engineLabel = getEngineLabel(config.engine, game.id);
  const category = String(game.category || 'CASH').toUpperCase();

  const bullet1 = `Core Focus: ${focus} Inside ${format} Spots At ${stack} Effective Stacks.`;

  const categoryDetail = {
    MTT: 'Calibrate Chip-EV Versus ICM Payout Pressure, Stack Coverage, And Ante Thresholds Across Every Tournament Stage.',
    CASH: 'Balance Value Combos, Semi-Bluffs, And Bet Sizing On Six-Handed Cash Flops With No Rake.',
    SPINS: 'Adapt Aggression, Button Limps, And Short-Stack All-In Thresholds Across Fast Three-Handed And Heads-Up Endgames.',
    PSYCHOLOGY: 'Interrupt Tilt Triggers, Enforce Consistent Decision Timing, And Separate EV Process From Short-Term Variance.',
    ADVANCED: 'Apply Blocker Removal, Minimum Defense Frequency, And Mixed-Strategy Weighting Against Balanced Opponent Ranges.',
  };
  const bullet2 = categoryDetail[category] || 'Build Repeatable GTO Decision Trees Backed By Exact Equity And Range Construction.';

  const bullet3 = `Instant Grading: Measure EV Loss And Frequency Accuracy On Every ${name} Hand Powered By The ${engineLabel}`;
  return [bullet1, bullet2, bullet3];
}

function buildFaqs(game, config) {
  const name = toTitleCase(game.name);
  const categoryLabel = getCategoryLabel(game.category);
  const format = toTitleCase(config.format || '6-Max Cash');
  const stack = String(config.stackDepth || '100BB');
  const focus = toTitleCase(game.description || game.focus || 'Train Solver-Backed Decisions');
  const engineLabel = getEngineLabel(config.engine, game.id);

  return [
    {
      q: `What Does The ${name} GTO Drill Train On Smarter.Poker?`,
      a: `${name} Is A ${categoryLabel} Drill Built For ${format} At ${stack} Effective Stacks. Every Hand Targets A Specific Objective: ${focus}, Graded Against The ${engineLabel}.`,
    },
    {
      q: `Is The ${name} Poker Training Drill Free To Play Online?`,
      a: `Yes. You Can Launch ${name} Directly In Any Desktop Or Mobile Browser. Levels 1 To ${TRAINING_FREE_LEVELS} Are Free With An Account; Higher Levels Need ${vipOrPassSentence('gto_training')}.`,
    },
    {
      q: `How Should I Review Mistakes After Completing ${name}?`,
      a: `Inspect Each Hand's EV Verdict Inside The Training Arena, Compare Runout Shifts Inside Pro Spot Lab At /hub/training/spot-lab, And Track Recurring Patterns In Your Personal Assistant Leak Finder.`,
    },
  ];
}

export async function getServerSideProps({ params, res }) {
  const gameId = String(params?.gameId || '').trim();
  const game = getGameById(gameId);

  if (!game) {
    return { notFound: true };
  }

  if (!reviewedGameId(game.id)) {
    return { redirect: { destination: '/hub/training', permanent: false } };
  }

  // Concept and arithmetic exercises have no solver strategy or effective stack.
  if (!isFixedFlopGame(game.id)) {
    return { redirect: { destination: `/hub/training/play/${game.id}`, permanent: false } };
  }

  setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400 });

  const config = getGameConfig(game.id);
  const related = getGamesByCategory(game.category)
    .filter((item) => item.id !== game.id && reviewedGameId(item.id) && isFixedFlopGame(item.id))
    .slice(0, 6)
    .map((item) => ({
      id: item.id,
      name: item.name,
      focus: item.focus || '',
      difficulty: item.difficulty || 3,
      category: item.category,
    }));

  return {
    props: {
      game: {
        id: game.id,
        name: game.name,
        focus: game.focus || '',
        description: game.description || '',
        category: game.category,
        difficulty: game.difficulty || 3,
        tags: Array.isArray(game.tags) ? game.tags : [],
      },
      config: {
        players: config.players || 6,
        format: config.format || '6-Max Cash',
        stackDepth: '80BB',
        gameType: config.gameType || 'cash',
        engine: config.engine || 'PIO',
      },
      related,
    },
  };
}

export default function DrillBriefingPage({ game, config, related }) {
  const titleCaseName = toTitleCase(game.name);
  const categoryLabel = getCategoryLabel(game.category);
  const formatLabel = toTitleCase(config.format);
  const difficultyLabel = getDifficultyTierLabel(game.difficulty);
  const engineLabel = getEngineLabel(config.engine, game.id);
  const overviewFocus = toTitleCase(game.description || game.focus);
  const masteryBullets = buildMasteryBullets(game, config);
  const faqs = buildFaqs(game, config);

  const pagePath = `/hub/training/drills/${game.id}`;
  const pageUrl = `${SITE_ORIGIN}${pagePath}`;
  const launchHref = `/hub/training/arena/${game.id}?level=1&src=drills-${game.id}`;
  const seoTitle = buildSeoTitle(game.name);
  const seoDescription = buildSeoDescription(game, config);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'LearningResource',
        '@id': `${pageUrl}#learning-resource`,
        name: `${titleCaseName} GTO Poker Drill`,
        description: seoDescription,
        url: pageUrl,
        inLanguage: 'en-US',
        educationalLevel: difficultyLabel,
        learningResourceType: 'Interactive Poker GTO Drill',
        isAccessibleForFree: true,
        about: [categoryLabel, formatLabel, 'GTO Poker Strategy'],
        provider: { '@id': `${SITE_ORIGIN}/#organization` },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${pageUrl}#software`,
        name: `${titleCaseName} GTO Trainer`,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web, iOS, Android',
        url: `${SITE_ORIGIN}${launchHref}`,
        description: seoDescription,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
        },
        publisher: { '@id': `${SITE_ORIGIN}/#organization` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: SITE_ORIGIN },
          { '@type': 'ListItem', position: 2, name: 'GTO Training', item: `${SITE_ORIGIN}/hub/training` },
          { '@type': 'ListItem', position: 3, name: `${titleCaseName} Drill`, item: pageUrl },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: faqs.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
  };

  const ogQuery = new URLSearchParams({
    tool: 'gto',
    title: `${titleCaseName} GTO Drill`,
    subtitle: `${formatLabel} (${config.stackDepth}) - Free Interactive Trainer`,
    badge: `${categoryLabel} Drill`,
  }).toString();

  return (
    <div
      data-drill-lander-game={game.id}
      style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }}
    >
      <SEOHead
        title={seoTitle}
        description={seoDescription}
        canonical={pagePath}
        ogImage={`/api/og/tool-card?${ogQuery}`}
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={3} />

      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38BDF8' }}>Smarter.Poker</Link>{' / '}
          <Link href="/hub/training" style={{ color: '#38BDF8' }}>GTO Training</Link>{' / '}
          <span>{titleCaseName}</span>
        </nav>

        <header
          style={{
            background: '#0a1a2b',
            border: '1px solid #00D4FF',
            padding: 24,
            marginBottom: 24,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: '#00D4FF',
                border: '1px solid rgba(0,212,255,0.4)',
                padding: '3px 10px',
              }}
            >
              {categoryLabel}
            </span>
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: '#F4F8FF',
                border: '1px solid rgba(244,248,255,0.45)',
                padding: '3px 10px',
              }}
            >
              Levels 1 To 3 Free
            </span>
            <span
              data-drill-truth-code={trainingTruthClassificationForGame(game.id).code}
              style={{
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: '#86daff',
                border: '1px solid rgba(134,218,255,0.45)',
                padding: '3px 10px',
              }}
            >
              Content Basis: {trainingTruthClassificationForGame(game.id).label}
            </span>
          </div>

          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            {titleCaseName} GTO Drill Briefing
          </h1>

          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 20px' }}>
            {overviewFocus}. Built For {formatLabel} ({config.players}-Handed, {config.stackDepth} Effective Stacks) And Graded With Instant Solver Frequencies And EV Verdicts.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
            <Link
              href={launchHref}
              style={{
                display: 'inline-block',
                background: '#00D4FF',
                color: '#040d18',
                fontWeight: 800,
                fontSize: 15,
                padding: '12px 22px',
                textDecoration: 'none',
              }}
            >
              Launch {titleCaseName} Drill Now
            </Link>
            <Link
              href={`/hub/training/spot-lab?src=drills-${game.id}`}
              style={{
                display: 'inline-block',
                background: '#040d18',
                color: '#38BDF8',
                border: '1px solid rgba(56,189,248,0.5)',
                fontWeight: 700,
                fontSize: 14,
                padding: '11px 18px',
                textDecoration: 'none',
              }}
            >
              Open Pro Spot Lab Matrix
            </Link>
            <Link
              href="/hub/training/glossary?section=methodology"
              data-training-methodology-link="true"
              style={{
                display: 'inline-block',
                background: '#040d18',
                color: '#86daff',
                border: '1px solid rgba(134,218,255,0.45)',
                fontWeight: 700,
                fontSize: 14,
                padding: '11px 18px',
                textDecoration: 'none',
              }}
            >
              Proof Of Math
            </Link>
          </div>
        </header>

        <section aria-labelledby="drill-metadata" style={{ marginBottom: 24 }}>
          <h2 id="drill-metadata" style={{ fontSize: 22, color: '#f8fafc', margin: '0 0 12px' }}>
            Category And Format Metadata
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 12,
            }}
          >
            <div style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 16 }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 6 }}>
                Training Category
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#f8fafc' }}>{categoryLabel}</div>
            </div>
            <div style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 16 }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 6 }}>
                Table Format
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#f8fafc' }}>
                {formatLabel} ({config.players}-Handed)
              </div>
            </div>
            <div style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 16 }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 6 }}>
                Effective Stack Depth
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#00D4FF' }}>{config.stackDepth}</div>
            </div>
            <div style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 16 }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 6 }}>
                Difficulty And Engine
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#f8fafc' }}>{difficultyLabel}</div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>{engineLabel}</div>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="drill-mastery"
          style={{
            background: '#0a1a2b',
            border: '1px solid rgba(148,184,224,0.28)',
            padding: 20,
            marginBottom: 24,
          }}
        >
          <h2 id="drill-mastery" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>
            What You Will Master
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.75, color: '#cbd5e1', fontSize: 15 }}>
            {masteryBullets.map((item) => (
              <li key={item} style={{ marginBottom: 8 }}>
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="drill-faq"
          style={{
            background: '#0a1a2b',
            border: '1px solid rgba(148,184,224,0.28)',
            padding: 20,
            marginBottom: 24,
          }}
        >
          <h2 id="drill-faq" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>
            {titleCaseName} Drill FAQ
          </h2>
          {faqs.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        {related.length > 0 ? (
          <section aria-labelledby="related-drills" style={{ marginBottom: 24 }}>
            <h2 id="related-drills" style={{ fontSize: 22, color: '#f8fafc', margin: '0 0 12px' }}>
              {`Related ${categoryLabel} Drill Library`}
            </h2>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: 12,
              }}
            >
              {related.map((rel) => {
                const relName = toTitleCase(rel.name);
                const relFocus = toTitleCase(rel.focus);
                return (
                  <article
                    key={rel.id}
                    style={{
                      background: '#0a1a2b',
                      border: '1px solid rgba(148,184,224,0.24)',
                      padding: 16,
                    }}
                  >
                    <h3 style={{ fontSize: 17, margin: '0 0 6px', color: '#f8fafc' }}>
                      <Link href={`/hub/training/drills/${rel.id}`} style={{ color: '#38BDF8', textDecoration: 'none' }}>
                        {relName}
                      </Link>
                    </h3>
                    <p style={{ fontSize: 13, lineHeight: 1.5, color: '#94a3b8', margin: '0 0 10px' }}>
                      {relFocus}.
                    </p>
                    <Link
                      href={`/hub/training/drills/${rel.id}`}
                      style={{ fontSize: 13, fontWeight: 700, color: '#00D4FF' }}
                    >
                      View Drill Briefing
                    </Link>
                  </article>
                );
              })}
            </div>
          </section>
        ) : null}

        <section
          aria-label="More GTO Training Resources"
          style={{
            background: '#0a1a2b',
            border: '1px solid rgba(148,184,224,0.28)',
            padding: 20,
            marginBottom: 24,
          }}
        >
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>
            Continue Studying Free On Smarter.Poker
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li>
              <Link href={`/hub/training?src=drills-${game.id}`} style={{ color: '#38BDF8' }}>
                Browse Reviewed Training Games
              </Link>
            </li>
            <li>
              <Link href={`/hub/training/spot-lab?src=drills-${game.id}`} style={{ color: '#38BDF8' }}>
                Explore Pro Spot Lab 52-Card Runout Shift Matrix
              </Link>
            </li>
            <li>
              <Link href={`/compare/best-free-gto-wizard-alternatives?src=drills-${game.id}`} style={{ color: '#38BDF8' }}>
                Compare Best Free GTO Wizard Alternatives
              </Link>
            </li>
            <li>
              <Link href={`/compare/finder?src=drills-${game.id}`} style={{ color: '#38BDF8' }}>
                Use The 4-Question Free Poker Tool Finder
              </Link>
            </li>
          </ul>
        </section>

        <SmarterAccountUnlockGate
          variant="video-drill"
          context={`drill-lander-${game.id}`}
          redirectPath={pagePath}
        />

        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher title={`${titleCaseName} Free GTO Drill`} canonicalUrl={pageUrl} />
        </div>

        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title={`${titleCaseName} Free GTO Drill`}
            canonicalUrl={pageUrl}
            badgeType="research"
            badgeLabel="Free GTO Drill"
            badgeValue={`${formatLabel} (${config.stackDepth})`}
            summary={`Interactive ${titleCaseName} poker drill briefing for ${formatLabel} at ${config.stackDepth} effective stacks on Smarter.Poker.`}
            publishedYear="2026"
            slug={`drill-${game.id}`}
          />
        </div>
      </main>
    </div>
  );
}
