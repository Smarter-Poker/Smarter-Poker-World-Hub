/**
 * TRAINING SEO & STRUCTURED JSON-LD METADATA BUILDER
 * -----------------------------------------------------------------------------
 * Pure isomorphic ESM helper generating canonical OpenGraph metadata and
 * Schema.org JSON-LD blocks for Smarter.Poker GTO Training pages:
 *  - Training Hub & Spot Lab: `SoftwareApplication` / `LearningResource`
 *  - Daily GTO Spot Of The Day (`daily-challenge`): `Quiz`
 *  - GTO Academy (`academy/index`): `ItemList` of `Course`
 *  - GTO Glossary (`glossary`): `DefinedTermSet`
 */

const CANONICAL_ORIGIN = 'https://smarter.poker';
const DEFAULT_OG_IMAGE = 'https://smarter.poker/images/og/training-hub-og.png';

const PUBLISHER_ORG = Object.freeze({
  '@type': 'Organization',
  name: 'Smarter.Poker',
  url: CANONICAL_ORIGIN,
  logo: {
    '@type': 'ImageObject',
    url: 'https://smarter.poker/smarter-poker-logo.png',
    license: 'https://smarter.poker/terms',
    acquireLicensePage: 'https://smarter.poker/terms',
    creditText: 'Smarter.Poker',
    copyrightNotice: 'Copyright Smarter Software Inc.',
    creator: {
      '@type': 'Organization',
      '@id': 'https://smarter.poker/#organization',
      name: 'Smarter.Poker',
    },
  },
});

const PAGE_DEFAULTS = Object.freeze({
  'training-hub': {
    title: 'GTO Poker Training Hub | Smarter.Poker',
    description: 'Master Game Theory Optimal Poker With Solver-Backed Drills, Interactive Range Matrices, And Real-Time EV Diagnostics.',
    path: '/hub/training',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE,
  },
  'spot-lab': {
    title: 'PioSOLVER Spot Lab & Equity Explorer | Smarter.Poker',
    description: 'Inspect Verified PioSOLVER Solutions, OOP Vs IP Equity Curves, Suit Blockers, And Population Exploits In Real Time.',
    path: '/hub/training/spot-lab',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE,
  },
  'daily-challenge': {
    title: 'Daily GTO Spot Of The Day Quiz | Smarter.Poker',
    description: 'Solve Today\'s Featured Solver Spot, Compare Action Frequencies And EV Loss, And Build Your Daily Training Streak.',
    path: '/hub/training/daily-challenge',
    ogType: 'article',
    ogImage: DEFAULT_OG_IMAGE,
  },
  'academy/index': {
    title: 'Zero-To-Hero Poker Academy: Free 100-Lesson Beginner Course | Smarter.Poker',
    description: 'Always Free 5-Phase, 20-Course, 100-Lesson Interactive Poker Academy With 10 Skill Labs, Playable Felt Lab Table, Bilingual Lingo, And Verified Graduation Diploma.',
    path: '/hub/poker-academy',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE,
  },
  glossary: {
    title: 'GTO Poker Glossary & Solver Terminology | Smarter.Poker',
    description: 'Comprehensive Reference Of Game Theory Optimal Poker Terms Including Minimum Defense Frequency, Blockers, Polarization, And ICM.',
    path: '/hub/training/glossary',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE,
  },
});

function sanitizeText(value) {
  return String(value ?? '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCanonicalUrl(rawPath, fallbackPath) {
  const candidate = String(rawPath || fallbackPath || '/hub/training').trim();
  let cleanPath = candidate;
  if (/^https?:\/\//i.test(candidate)) {
    try {
      const parsed = new URL(candidate);
      cleanPath = `${parsed.pathname}${parsed.search || ''}`;
    } catch {
      cleanPath = fallbackPath || '/hub/training';
    }
  }
  if (!cleanPath.startsWith('/')) {
    cleanPath = `/${cleanPath}`;
  }
  // Remove trailing slash except root
  if (cleanPath.length > 1 && cleanPath.endsWith('/')) {
    cleanPath = cleanPath.slice(0, -1);
  }
  return `${CANONICAL_ORIGIN}${cleanPath}`;
}

function resolvePageKey(pageKey) {
  const key = String(pageKey || 'training-hub').trim().toLowerCase();
  if (key === 'hub' || key === 'index' || key === 'training' || key === 'training-hub') return 'training-hub';
  if (key === 'spot-lab' || key === 'spot_lab' || key === 'spotlab' || key === 'solver-lab') return 'spot-lab';
  if (key === 'daily-challenge' || key === 'daily_challenge' || key === 'daily' || key === 'spot-of-the-day') return 'daily-challenge';
  if (key === 'academy' || key === 'academy/index' || key === 'courses') return 'academy/index';
  if (key === 'glossary' || key === 'terms') return 'glossary';
  return 'training-hub';
}

function buildSpotSummaryText(spotSummary) {
  if (!spotSummary) return '';
  if (typeof spotSummary === 'string') return sanitizeText(spotSummary);
  if (typeof spotSummary === 'object') {
    const parts = [
      spotSummary.title ? sanitizeText(spotSummary.title) : '',
      spotSummary.heroPosition ? `Hero ${sanitizeText(spotSummary.heroPosition)}` : '',
      spotSummary.villainPosition ? `Vs ${sanitizeText(spotSummary.villainPosition)}` : '',
      spotSummary.heroHand ? `With ${sanitizeText(spotSummary.heroHand)}` : '',
      spotSummary.board ? `On ${sanitizeText(Array.isArray(spotSummary.board) ? spotSummary.board.join(' ') : spotSummary.board)}` : '',
      spotSummary.street ? `(${sanitizeText(spotSummary.street)})` : '',
      spotSummary.prompt ? sanitizeText(spotSummary.prompt) : '',
    ].filter(Boolean);
    return sanitizeText(parts.join(' '));
  }
  return '';
}

function buildJsonLd({
  resolvedKey,
  title,
  description,
  canonicalUrl,
  ogImage,
  spotSummary,
  courseList,
  terms,
}) {
  if (resolvedKey === 'daily-challenge') {
    const summaryText = buildSpotSummaryText(spotSummary) || description;
    const options = Array.isArray(spotSummary?.options) ? spotSummary.options : [];
    const bestAction = spotSummary?.bestAction ? sanitizeText(spotSummary.bestAction) : null;

    const questionNode = {
      '@type': 'Question',
      name: sanitizeText(spotSummary?.headline || 'Daily GTO Poker Decision Spot'),
      text: summaryText,
      eduQuestionType: 'Multiple Choice',
      ...(options.length > 0
        ? {
          suggestedAnswer: options.map((opt) => ({
            '@type': 'Answer',
            text: sanitizeText(typeof opt === 'string' ? opt : (opt?.label || opt?.text || opt?.id || '')),
          })),
        }
        : {}),
      ...(bestAction
        ? {
          acceptedAnswer: {
            '@type': 'Answer',
            text: bestAction,
          },
        }
        : {}),
    };

    return {
      '@context': 'https://schema.org',
      '@type': 'Quiz',
      name: title,
      description,
      url: canonicalUrl,
      image: ogImage,
      inLanguage: 'en-US',
      about: 'Game Theory Optimal Poker Strategy',
      educationalUse: 'Practice And Self-Assessment',
      publisher: PUBLISHER_ORG,
      hasPart: [questionNode],
    };
  }

  if (resolvedKey === 'academy/index') {
    const safeCourses = Array.isArray(courseList) ? courseList.filter((c) => c && typeof c === 'object') : [];
    const itemListElement = safeCourses.map((course, idx) => {
      const courseUrl = course.path || course.url
        ? normalizeCanonicalUrl(course.path || course.url, '/hub/training/academy')
        : `${canonicalUrl}#course-${encodeURIComponent(String(course.id || idx + 1))}`;
      return {
        '@type': 'ListItem',
        position: idx + 1,
        item: {
          '@type': 'Course',
          name: sanitizeText(course.title || course.name || `GTO Poker Course ${idx + 1}`),
          description: sanitizeText(course.description || course.summary || 'Solver-Backed Poker Strategy Curriculum'),
          url: courseUrl,
          provider: PUBLISHER_ORG,
          ...(course.level || course.difficulty
            ? { educationalLevel: sanitizeText(course.level || course.difficulty) }
            : {}),
        },
      };
    });

    return {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: title,
      description,
      url: canonicalUrl,
      image: ogImage,
      inLanguage: 'en-US',
      numberOfItems: itemListElement.length,
      itemListElement,
      publisher: PUBLISHER_ORG,
    };
  }

  if (resolvedKey === 'glossary') {
    const safeTerms = Array.isArray(terms) ? terms.filter((t) => t && typeof t === 'object') : [];
    const hasDefinedTerm = safeTerms.map((term) => ({
      '@type': 'DefinedTerm',
      name: sanitizeText(term.term || term.name || term.title || ''),
      description: sanitizeText(term.definition || term.description || term.summary || ''),
      inDefinedTermSet: canonicalUrl,
      ...(term.code || term.slug ? { termCode: sanitizeText(term.code || term.slug) } : {}),
    })).filter((t) => t.name);

    return {
      '@context': 'https://schema.org',
      '@type': 'DefinedTermSet',
      name: title,
      description,
      url: canonicalUrl,
      image: ogImage,
      inLanguage: 'en-US',
      publisher: PUBLISHER_ORG,
      hasDefinedTerm,
    };
  }

  if (resolvedKey === 'spot-lab') {
    const summaryText = buildSpotSummaryText(spotSummary);
    return {
      '@context': 'https://schema.org',
      '@type': 'LearningResource',
      name: title,
      description,
      url: canonicalUrl,
      image: ogImage,
      inLanguage: 'en-US',
      learningResourceType: 'Interactive Poker Solver Lab',
      educationalLevel: 'Intermediate To Advanced',
      teaches: 'Game Theory Optimal Range Construction, Equity Distributions, And Blocker Analysis',
      ...(summaryText ? { abstract: summaryText } : {}),
      provider: PUBLISHER_ORG,
      publisher: PUBLISHER_ORG,
    };
  }

  // Training Hub default: SoftwareApplication + LearningResource
  return {
    '@context': 'https://schema.org',
    '@type': ['SoftwareApplication', 'LearningResource'],
    name: title,
    description,
    url: canonicalUrl,
    image: ogImage,
    inLanguage: 'en-US',
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Web',
    learningResourceType: 'Interactive GTO Poker Trainer',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    provider: PUBLISHER_ORG,
    publisher: PUBLISHER_ORG,
  };
}

/**
 * Builds canonical OpenGraph metadata and structured Schema.org JSON-LD for
 * Smarter.Poker Training pages.
 *
 * @param {object} params
 * @param {string} [params.pageKey='training-hub']
 * @param {string} [params.title]
 * @param {string} [params.description]
 * @param {string} [params.path]
 * @param {object|string} [params.spotSummary]
 * @param {Array<object>} [params.courseList]
 * @param {Array<object>} [params.terms]
 * @returns {{
 *   title: string,
 *   description: string,
 *   canonicalUrl: string,
 *   ogImage: string,
 *   ogType: string,
 *   jsonLd: object
 * }}
 */
export function buildTrainingSeoMeta({
  pageKey = 'training-hub',
  title,
  description,
  path,
  spotSummary = null,
  courseList = [],
  terms = [],
} = {}) {
  const resolvedKey = resolvePageKey(pageKey);
  const defaults = PAGE_DEFAULTS[resolvedKey] || PAGE_DEFAULTS['training-hub'];

  const cleanTitle = sanitizeText(title || defaults.title);
  const cleanDescription = sanitizeText(description || defaults.description);
  const canonicalUrl = normalizeCanonicalUrl(path, defaults.path);
  const ogImage = defaults.ogImage;
  const ogType = defaults.ogType;

  const jsonLd = buildJsonLd({
    resolvedKey,
    title: cleanTitle,
    description: cleanDescription,
    canonicalUrl,
    ogImage,
    spotSummary,
    courseList,
    terms,
  });

  return {
    title: cleanTitle,
    description: cleanDescription,
    canonicalUrl,
    ogImage,
    ogType,
    jsonLd,
  };
}
