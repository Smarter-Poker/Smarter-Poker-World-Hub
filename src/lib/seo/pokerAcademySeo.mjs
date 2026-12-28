import { academyCounts } from '../../content/academy/publicCounts.mjs';
/**
 * ZERO-TO-HERO POKER ACADEMY - AUTHORITATIVE SEO, GEO & AEO ENGINE
 * ============================================================================
 * Canonical URL: https://smarter.poker/hub/poker-academy
 * Bilingual Lingo Hub: https://smarter.poker/hub/poker-academy/lingo
 *
 * Powers:
 *   1. Rich Schema.org JSON-LD (Course with Free Offer & W3C
 *      EducationalOccupationalCredential, Syllabus sections, Wikidata entity
 *      bindings, WebPage + SpeakableSpecification, ItemList, BreadcrumbList,
 *      FAQPage, Google SERP Practice Problems Quiz schema, Per-Course AEO
 *      bundles, Bilingual Lingo DefinedTermSet, and Felt Lab LearningResource).
 *   2. Raw Markdown AI/LLM ingestion mirrors:
 *      - /hub/poker-academy.md (+ Accept: text/markdown)
 *      - /hub/poker-academy/lingo.md (+ Accept: text/markdown)
 *      - /hub/training/academy/felt-lab.md (+ Accept: text/markdown)
 *      - /hub/training/academy/[phaseId]/[courseId].md (+ Accept: text/markdown)
 *   3. Direct-Answer AEO summary capsules, comparison matrix rows, sample
 *      server-graded practice problems, and regional live-cardroom GEO links.
 *
 * House style: Title Case headings/metadata, zero em/en dashes, zero $<digit>
 * currency literals or ~<digit> tildes (play-credit educational compliance).
 * ============================================================================
 */

import {
  ACADEMY_PHASES,
  ACADEMY_PROVENANCE,
  ALL_COURSES,
  ALL_LESSONS,
  GOAL_TRACKS,
  getCourseById,
  getPhaseById,
} from '../../content/academy/curriculum.js';
import { getLessonContent } from '../../content/academy/lessonsIndex.js';
import { isPublicLessonTopic, publicLessonPath } from '../../content/academy/lessonSeo.mjs';
import { topicForLessonId } from '../../content/academy/lessonRegistry.mjs';
import { ACADEMY_LINGO, LINGO_CATEGORIES } from '../../content/academy/lingo.js';
import {
  BILINGUAL_HAND_RANKINGS,
  BILINGUAL_LINGO_MAP,
} from '../../content/academy/lingoBilingual.js';

export const SITE_URL = 'https://smarter.poker';
export const POKER_ACADEMY_PATH = '/hub/poker-academy';
export const POKER_ACADEMY_URL = `${SITE_URL}${POKER_ACADEMY_PATH}`;
export const POKER_ACADEMY_MARKDOWN_URL = `${POKER_ACADEMY_URL}.md`;
export const POKER_ACADEMY_LINGO_PATH = '/hub/poker-academy/lingo';
export const POKER_ACADEMY_LINGO_URL = `${SITE_URL}${POKER_ACADEMY_LINGO_PATH}`;
export const POKER_ACADEMY_LINGO_MARKDOWN_URL = `${POKER_ACADEMY_LINGO_URL}.md`;
export const POKER_ACADEMY_FELT_LAB_PATH = '/hub/training/academy/felt-lab';
export const POKER_ACADEMY_FELT_LAB_URL = `${SITE_URL}${POKER_ACADEMY_FELT_LAB_PATH}`;
export const POKER_ACADEMY_LASTMOD = '2026-12-07';

export const POKER_ACADEMY_SEO_TITLE =
  'Free Poker Academy: 100-Lesson Course & Lab';
export const POKER_ACADEMY_SEO_DESCRIPTION =
  "Learn Texas Hold'em Free At Smarter.Poker Academy: 5 Phases, 20 Courses, 100 Interactive Lessons, 10 Labs, Playable 6-Max Coaching Table & Certificate.";

export const POKER_ACADEMY_LINGO_SEO_TITLE =
  'Bilingual Poker Lingo Dictionary (EN & ES)';
export const POKER_ACADEMY_LINGO_SEO_DESCRIPTION =
  'Free English And Spanish Poker Dictionary With Hand Rankings, Live Rules And Practice Lessons. Selected Terms Include Portuguese.';

export const POKER_ACADEMY_OG_IMAGE =
  '/api/og/tool-card?title=Zero-To-Hero%20Poker%20Academy&subtitle=Always%20Free%20%C2%B7%205%20Phases%20%C2%B7%2020%20Courses%20%C2%B7%20100%20Lessons%20%C2%B7%20Playable%206-Max%20Felt%20Lab&badge=Free%20Course';

export const POKER_ACADEMY_LINGO_OG_IMAGE =
  `/api/og/tool-card?title=Bilingual%20Poker%20Lingo%20Vault&subtitle=${academyCounts.glossary}%20Poker%20Terms%20In%20English%20%26%20Spanish%20%C2%B7%20100%25%20Free&badge=Smarter.Poker%20Academy`;

export const POKER_ACADEMY_FELT_LAB_OG_IMAGE =
  '/api/og/tool-card?title=The%20Felt%20Lab%20Practice%20Table&subtitle=Playable%206-Max%20Coaching%20Table%20With%20Step-By-Step%20Training%20Wheels&badge=Smarter.Poker%20Academy';

export const POKER_ACADEMY_AEO_DIRECT_ANSWER =
  `The free Smarter.Poker Academy teaches Texas Hold’em over 30 days. Its five phases include 20 courses, 100 lessons and 10 practice labs. Use play credits at the six-player Felt Lab table, look up ${academyCounts.glossary} poker terms in English and Spanish, and earn a verifiable graduation certificate. The question bank includes ${academyCounts.official} Official Questions And ${academyCounts.diagnostic} Optional Diagnostic Questions.`;

export const POKER_ACADEMY_SAMPLE_QUIZ_PROBLEMS = Object.freeze([
  {
    id: 'sample-phase-1-hand-ranks',
    phaseLabel: 'Phase 1 · Rules & Hand Rankings',
    question: 'In Texas Hold’em, which hand wins at showdown, a flush or a full house?',
    acceptedAnswer: 'A full house beats a flush. A full house contains three cards of one rank and two of another.',
    distractors: [
      'A flush beats a full house because matching suits is harder.',
      'The Pot Always Splits Equally Unless One Player Holds An Ace-High Flush.',
    ],
  },
  {
    id: 'sample-phase-2-one-chip-rule',
    phaseLabel: 'Phase 2 · Live Casino TDA Rules',
    question: 'In a no-limit tournament, your opponent bets 25 on the flop. You have put in nothing on this street. Under Poker TDA rules, what happens if you silently put in one chip worth 100?',
    acceptedAnswer: 'Under TDA Rule 46, you call 25 and receive 75 in change. To raise with one oversized chip, announce the raise before the chip hits the table.',
    distractors: [
      'An Oversized Chip Automatically Counts As A Maximum Raise Up To The Chip Value.',
      'The Dealer Returns The Chip And Forces You To Check Or Fold.',
    ],
  },
  {
    id: 'sample-phase-3-pot-odds',
    phaseLabel: 'Phase 3 · Preflop & Pot Odds Math',
    question: 'You hold two hearts and the flop brings two more. Using the rule of four, what is your approximate chance of completing a flush by the river?',
    acceptedAnswer: 'Nine unseen hearts times four gives an estimate of 36%. The actual chance is about 35%. Hitting a flush does not guarantee winning.',
    distractors: [
      'Multiplying nine outs by two gives an 18% chance across both cards.',
      'Nine outs guarantee a better than 50% chance of completing the flush.',
    ],
  },
  {
    id: 'sample-phase-4-cbet-texture',
    phaseLabel: 'Phase 4 · Postflop Board Textures',
    question: 'You raised preflop and only the big blind called. Why might you continuation-bet more often on ace-seven-two rainbow than on eight-seven-six two-tone?',
    acceptedAnswer: 'You may have more strong aces. On eight-seven-six, the big blind can have many two-pair hands, straights and strong draws.',
    distractors: [
      'Players Must Continuation-Bet Every Flop At Identical Frequency Regardless Of Community Cards.',
      'Rainbow Boards Contain More Immediate Straight And Flush Draws Than Two-Tone Boards.',
    ],
  },
  {
    id: 'sample-phase-5-bubble-icm',
    phaseLabel: 'Phase 5 · Tournament Bubble & ICM',
    question: 'On the money bubble, why might a medium stack call an all-in by the chip leader more tightly than chip expected value alone suggests?',
    acceptedAnswer: 'Folding preserves a chance to cash. Under the independent chip model, the prize equity lost by busting can outweigh the gain from doubling your stack.',
    distractors: [
      'Tournament Chips Always Equal Linear Prize Pool Share Just Like A Standard Cash Game.',
      'Medium Stacks Should Call Wider On The Bubble Because Shorter Stacks Cannot Bust.',
    ],
  },
]);

export const POKER_ACADEMY_COMPARISON_ROWS = Object.freeze([
  {
    capability: 'Access & Cost',
    academy: 'Free With Play Credits',
    paidVideoSites: 'Membership Or Course Fee',
    staticBlogs: 'Free Static Articles Only',
  },
  {
    capability: 'Structured Curriculum Depth',
    academy: '5 Phases, 20 Courses, 100 Interactive Micro-Lessons (30-Day Roadmap)',
    paidVideoSites: 'Video Catalog Or Courses',
    staticBlogs: 'Articles By Topic',
  },
  {
    capability: 'Playable 6-Max Coaching Table',
    academy: 'Included: The Felt Lab With Progressive Training Wheels & 5 Practice Packs',
    paidVideoSites: 'Depends On Provider',
    staticBlogs: 'Not Included',
  },
  {
    capability: 'Live Cardroom TDA Rules & Etiquette Labs',
    academy: 'Included: TDA Floor Ruling Lab, Chip Stack Speed Lab & First-Night Walkthrough',
    paidVideoSites: 'Depends On Provider',
    staticBlogs: 'Text Rule Summaries Only',
  },
  {
    capability: 'Bilingual Poker Lingo & Accessibility',
    academy: `${academyCounts.glossary}-Term English/Spanish Lingo Vault, Spanish Captions On Selected Videos & Color-Blind Deck`,
    paidVideoSites: 'Languages Vary By Provider',
    staticBlogs: 'Static Glossary Lists',
  },
  {
    capability: 'Server-Graded Mastery & Verifiable Diploma',
    academy: `${academyCounts.official} Official Questions And ${academyCounts.diagnostic} Optional Diagnostic Questions, Mistake Vault Spaced Repetition & Public Diploma URL`,
    paidVideoSites: 'Varies By Course',
    staticBlogs: 'None',
  },
]);

export const POKER_ACADEMY_REGIONAL_GEO_BRIDGES = Object.freeze([
  {
    region: 'First-Time Live Cardroom Walkthrough',
    href: '/poker-rooms/first-time-guide',
    focus: 'Cage Check-In, Waitlists, Chip Buy-In Etiquette & Verbal Action Rules',
  },
  {
    region: 'Las Vegas Strip & Downtown Poker Rooms',
    href: '/poker-rooms/guides/las-vegas',
    focus: 'Low-Stakes 1/2 And 1/3 NLH Room Selection, Comps & Daily MTT Schedules',
  },
  {
    region: 'Texas Social Poker Clubs (Austin, Dallas, Houston)',
    href: '/poker-rooms/states/texas',
    focus: 'Membership Seat-Rental Structure, Time-Charge Strategy & Deep-Stack Multiway Play',
  },
  {
    region: 'California Cardrooms (Los Angeles, Bay Area, San Diego)',
    href: '/poker-rooms/states/california',
    focus: 'Drop-Collection Pot Geometry, Short-Buy Stack Adjustments & Pre-Flop Sizing',
  },
  {
    region: 'Florida & East Coast Casino Poker Rooms',
    href: '/poker-rooms/states/florida',
    focus: 'High-Hand Promotion Adjustments, Loose-Passive Value Betting & Tournament Series',
  },
  {
    region: 'Bilingual English & Spanish Poker Lingo Vault',
    href: POKER_ACADEMY_LINGO_PATH,
    focus: `${academyCounts.glossary} Terms In English And Spanish, With Portuguese For Selected Entries`,
  },
  {
    region: 'Official Poker TDA Rules & Floor Rulings',
    href: '/rules',
    focus: 'One-Chip Call Rule, String Bets, Showdown Order & Split-Pot Odd-Chip Rules',
  },
  {
    region: '5 Free Daily Practice Tournaments',
    href: '/freerolls',
    focus: 'Apply Academy Skills In Five Daily Zero-Entry Play-Credit Tournaments',
  },
]);

export const POKER_ACADEMY_FAQS = Object.freeze([
  {
    question: 'What Does Poker Academy Include?',
    answer:
      `Start with 100 lessons in five phases, practice in 10 labs and play hands at the Felt Lab. Look up ${academyCounts.glossary} terms in English and Spanish. Review mistakes and pass the final exam to earn a verifiable certificate.`,
  },
  {
    question: 'Is Poker Academy Free?',
    answer:
      'Yes. The lessons and labs are free. Sign in to save progress and take graded quizzes. Practice tables use play credits with no cash value.',
  },
  {
    question: 'Do I Need Any Prior Poker Experience To Start Day 1?',
    answer:
      'No Prior Experience Is Required. Phase 1 Begins With The 52-Card Deck, Equal Suit Value, Complete Hand Rankings, Kicker Tie-Breakers, Betting Actions, Clockwise Street Flow, And Table Seat Positions Before Advancing To Live Etiquette, Pot Odds Math, Preflop Ranges, And Postflop Strategy.',
  },
  {
    question: 'How Does The Felt Lab Playable 6-Max Coaching Table Work?',
    answer:
      'The Felt Lab (/hub/training/academy/felt-lab) Is A Playable 6-Max No-Limit Hold’em Practice Table Where You Play Full Hands Against Named AI Player Archetypes With Step-By-Step Coaching Overlays And Specialized Practice Packs Covering 9-Max Tables, Multiway Pots, Pot-Limit Omaha Rules, Tournament Bubble Pressure, And Live Floor Rules.',
  },
  {
    question: 'How Does Poker Academy Prepare Players For Live Casino Poker Rooms And Home Games?',
    answer:
      'Phase 2 And The Live Rules Practice Pack Train Real Cardroom Skills Before You Sit Down Live: Buying Chips At The Cage, Verbal Action Binding, The One-Chip Call Rule, String-Bet Prevention, Protecting Your Hole Cards, Counting Chip Stacks Fast, And Adjusting To Regional Live Cash Games In Las Vegas, Texas, California, Florida, And Friendly Home Games.',
  },
  {
    question: 'Does Poker Academy Include Spanish Captions And A Bilingual English-Spanish Poker Dictionary?',
    answer:
      'Yes. Course 1 has English and Spanish lesson narration. Look for the Spanish option on coaching clips with a Spanish caption track. The dictionary covers English and Spanish, with Portuguese translations for selected entries.',
  },
  {
    question: 'How Does Course Progress Work For Experienced Players?',
    answer:
      'Before starting, eligible learners can take a one-time placement test. Scoring at least eight out of ten credits the Chapter 1 lessons demonstrated. Course quizzes remain. Use the optional study diagnostic in My Study to identify topics to review.',
  },
  {
    question: 'How Do Phase Boss Exams And The Verifiable Graduate Certificate Work?',
    answer:
      'After each set of course quizzes, pass the chapter exam with at least 85%. After Chapter 5, pass the 25-question Day 30 capstone with at least 85% to earn a verifiable certificate you can share.',
  },
]);

export const POKER_ACADEMY_TEACHES = Object.freeze([
  "52-Card Deck Structure & Texas Hold'em Hand Rankings",
  'Kicker Tie-Breakers, Board Plays & Split-Pot Resolution',
  'Preflop, Flop, Turn & River Betting Rounds And Action Rules',
  '6-Max & 9-Max Positional Advantage (Early, Middle, Cutoff, Button, Blinds)',
  `${academyCounts.glossary} Bilingual English & Spanish Poker Lingo Terms`,
  'Poker TDA Live Casino Etiquette, One-Chip Call Rule & Floor Rulings',
  '169-Hand Preflop Starting Hand Selection & Raise-First-In Discipline',
  'Pot Odds, Outs Counting & Rule Of 4 And 2 Hypergeometric Math',
  'Flop Board Texture Classification & Continuation-Bet Sizing',
  'Three-Street Villain Range Narrowing & Thin Value Extraction',
  'Tournament Short-Stack Push/Fold & Money-Bubble ICM Survival',
  'Bankroll Discipline, Session Stop-Loss Rules & Recognizing Tilt',
]);

export function buildPokerAcademyCredentialEntity() {
  return {
    '@type': 'EducationalOccupationalCredential',
    '@id': `${POKER_ACADEMY_URL}#graduate-certificate`,
    name: 'Smarter.Poker Zero-To-Hero Poker Academy Graduate Certificate',
    credentialCategory: 'certificate',
    description:
      'Publicly Verifiable Poker Strategy & Live Cardroom Readiness Diploma Earned By Passing All Five Server-Graded Phase Boss Exams (85%+) And The 25-Question Day 30 Capstone Exam.',
    url: POKER_ACADEMY_URL,
    competencyRequired: [...POKER_ACADEMY_TEACHES],
    recognizedBy: {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: 'Smarter.Poker',
      url: SITE_URL,
    },
  };
}

export function buildPokerAcademyPracticeQuizEntity() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Quiz',
    '@id': `${POKER_ACADEMY_URL}#practice-problems`,
    name: 'Smarter.Poker Academy Free Texas Hold’em Practice Problems',
    description:
      'Five Sample Multiple-Choice Poker Practice Problems Spanning Hand Rankings, Live TDA Rules, Pot Odds Math, Board Textures, And Tournament Bubble ICM.',
    educationalLevel: 'Beginner to Intermediate',
    isAccessibleForFree: true,
    inLanguage: 'en-US',
    about: {
      '@type': 'Thing',
      name: "Texas Hold'em Poker Strategy",
    },
    isPartOf: { '@id': `${POKER_ACADEMY_URL}#course` },
    hasPart: POKER_ACADEMY_SAMPLE_QUIZ_PROBLEMS.map((p, idx) => ({
      '@type': 'Question',
      position: idx + 1,
      eduQuestionType: 'Multiple choice',
      learningResourceType: 'Practice problem',
      name: p.question,
      text: p.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: p.acceptedAnswer,
      },
      suggestedAnswer: [
        { '@type': 'Answer', text: p.acceptedAnswer },
        ...p.distractors.map((d) => ({ '@type': 'Answer', text: d })),
      ],
    })),
  };
}

export function buildPokerAcademyCourseEntity() {
  const credentialEntity = buildPokerAcademyCredentialEntity();
  return {
    '@context': 'https://schema.org',
    '@type': 'Course',
    '@id': `${POKER_ACADEMY_URL}#course`,
    name: 'Smarter.Poker Zero-To-Hero Poker Academy',
    alternateName: [
      'Smarter.Poker Beginner Poker Academy',
      "Free 30-Day Interactive Texas Hold'em Poker Course",
      'Academia De Poker Gratis Smarter.Poker',
    ],
    description: POKER_ACADEMY_AEO_DIRECT_ANSWER,
    url: POKER_ACADEMY_URL,
    image: `${SITE_URL}${POKER_ACADEMY_OG_IMAGE}`,
    inLanguage: ['en-US', 'es'],
    educationalLevel: 'Beginner to Intermediate',
    educationalCredentialAwarded: credentialEntity,
    hasCredential: credentialEntity,
    isAccessibleForFree: true,
    numberOfCredits: 0,
    dateModified: POKER_ACADEMY_LASTMOD,
    provider: {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: 'Smarter.Poker',
      url: SITE_URL,
    },
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
      category: 'Free',
      availability: 'https://schema.org/InStock',
      url: POKER_ACADEMY_URL,
    },
    audience: {
      '@type': 'EducationalAudience',
      educationalRole: 'student',
      audienceType:
        'First-Time Poker Learners, Live Cardroom Beginners, Home Game Players & Aspiring Tournament Grinders',
    },
    about: [
      {
        '@type': 'Thing',
        name: "Texas Hold'em",
        sameAs: 'https://www.wikidata.org/wiki/Q80131',
      },
      {
        '@type': 'Thing',
        name: 'Poker Strategy',
        sameAs: 'https://www.wikidata.org/wiki/Q7208627',
      },
      {
        '@type': 'Thing',
        name: 'Game Theory',
        sameAs: 'https://www.wikidata.org/wiki/Q177596',
      },
    ],
    teaches: [...POKER_ACADEMY_TEACHES],
    syllabusSections: ACADEMY_PHASES.map((phase) => ({
      '@type': 'Syllabus',
      name: `Phase ${phase.number}: ${phase.title} (${phase.daysLabel})`,
      description: `${phase.subtitle} Includes ${phase.courses.length} Courses And ${phase.courses.reduce((sum, c) => sum + c.lessons.length, 0)} Interactive Micro-Lessons.`,
      timeRequired: 'PT3H',
    })),
    hasCourseInstance: {
      '@type': 'CourseInstance',
      courseMode: 'online',
      courseWorkload: 'PT15H',
      inLanguage: ['en-US', 'es'],
      instructor: {
        '@type': 'Organization',
        name: 'Smarter.Poker Training Desk',
        url: `${SITE_URL}/authors`,
      },
    },
    hasPart: [
      ...ACADEMY_PHASES.flatMap((phase) =>
        phase.courses.map((course) => ({
          '@type': 'Course',
          name: `Course ${course.number}: ${course.title}`,
          description: `${phase.title} (${phase.daysLabel}): ${course.lessons.length} Interactive Micro-Lessons + ${course.labTitle}`,
          url: `${SITE_URL}/hub/training/academy/${phase.id}/${course.id}`,
          isAccessibleForFree: true,
        }))
      ),
      {
        '@type': 'LearningResource',
        name: 'The Felt Lab Playable 6-Max Poker Practice Table',
        description:
          'Interactive 6-Max Play-Credit Coaching Table With Step-By-Step Training Wheels Overlays And 5 Practice Packs.',
        url: POKER_ACADEMY_FELT_LAB_URL,
        isAccessibleForFree: true,
      },
      {
        '@type': 'DefinedTermSet',
        name: 'Smarter.Poker Bilingual English & Spanish Poker Lingo Vault',
        description:
          `${academyCounts.glossary} Essential Poker Table Terms, Hand Rankings & Live Cardroom Rules In English, Spanish, And Portuguese.`,
        url: POKER_ACADEMY_LINGO_URL,
        isAccessibleForFree: true,
      },
    ],
  };
}

export function buildPokerAcademyJsonLd({ videoListSchema = null } = {}) {
  const courseEntity = buildPokerAcademyCourseEntity();
  const credentialEntity = {
    '@context': 'https://schema.org',
    ...buildPokerAcademyCredentialEntity(),
  };
  const practiceQuizEntity = buildPokerAcademyPracticeQuizEntity();

  const webPageEntity = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${POKER_ACADEMY_URL}#webpage`,
    url: POKER_ACADEMY_URL,
    name: POKER_ACADEMY_SEO_TITLE,
    description: POKER_ACADEMY_SEO_DESCRIPTION,
    inLanguage: 'en-US',
    isPartOf: { '@id': `${SITE_URL}/#website` },
    mainEntity: { '@id': `${POKER_ACADEMY_URL}#course` },
    dateModified: POKER_ACADEMY_LASTMOD,
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector: ['#academy-aeo-summary', '#academy-faq-section'],
    },
  };

  const breadcrumbEntity = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'GTO Training', item: `${SITE_URL}/hub/training` },
      { '@type': 'ListItem', position: 3, name: 'Poker Academy', item: POKER_ACADEMY_URL },
    ],
  };

  const itemListEntity = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Zero-To-Hero Poker Academy 20 Courses, Felt Lab & Bilingual Lingo Vault',
    numberOfItems: ALL_COURSES.length + 2,
    itemListElement: [
      ...ALL_COURSES.map((course, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: `Course ${course.number}: ${course.title}`,
        url: `${SITE_URL}/hub/training/academy/${course.phaseId}/${course.id}`,
      })),
      {
        '@type': 'ListItem',
        position: ALL_COURSES.length + 1,
        name: 'The Felt Lab Playable 6-Max Practice Table',
        url: POKER_ACADEMY_FELT_LAB_URL,
      },
      {
        '@type': 'ListItem',
        position: ALL_COURSES.length + 2,
        name: 'Bilingual English & Spanish Poker Lingo Dictionary',
        url: POKER_ACADEMY_LINGO_URL,
      },
    ],
  };

  const faqEntity = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: POKER_ACADEMY_FAQS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };

  return [
    courseEntity,
    credentialEntity,
    webPageEntity,
    breadcrumbEntity,
    itemListEntity,
    faqEntity,
    practiceQuizEntity,
    videoListSchema,
  ].filter(Boolean);
}

const PHASE_CALCULATOR_BRIDGES = Object.freeze({
  1: Object.freeze({
    toolHref: '/tools/who-wins-calculator',
    toolLabel: 'Free Showdown Who-Wins Calculator',
    ecosystemHref: '/learn/poker-hand-rankings',
    ecosystemLabel: 'Complete Poker Hand Rankings Guide',
  }),
  2: Object.freeze({
    toolHref: '/tools/side-pot-calculator',
    toolLabel: 'Free Multiway Side-Pot Calculator',
    ecosystemHref: '/hub/poker-near-me/lobby',
    ecosystemLabel: 'Find Beginner-Friendly Live Poker Rooms Near Me',
  }),
  3: Object.freeze({
    toolHref: '/tools/pot-odds-calculator',
    toolLabel: 'Free Pot Odds & Equity Calculator',
    ecosystemHref: '/tools/preflop-ranges',
    ecosystemLabel: 'Interactive 6-Max Preflop Range Charts',
  }),
  4: Object.freeze({
    toolHref: '/tools/board-texture-analyzer',
    toolLabel: 'Free Flop Board Texture Analyzer',
    ecosystemHref: '/tools/spr-calculator',
    ecosystemLabel: 'Stack-To-Pot Ratio (SPR) Planner',
  }),
  5: Object.freeze({
    toolHref: '/tools/icm-calculator',
    toolLabel: 'Free Tournament ICM Pay-Jump Calculator',
    ecosystemHref: '/hub/poker-series',
    ecosystemLabel: 'Live Poker Tournament Series Schedules',
  }),
});

export function buildAcademyCourseSeoTitle(course) {
  const prefix = `Course ${course?.number || ''}: `.trim();
  const rawTitle = String(course?.title || 'Poker Academy').trim();
  const full = `${prefix} ${rawTitle}`.trim();
  if (full.length <= 44) return full;
  const maxRem = Math.max(10, 44 - prefix.length - 1);
  const words = rawTitle.split(/\s+/);
  let acc = '';
  for (const w of words) {
    const next = acc ? `${acc} ${w}` : w;
    if (next.length > maxRem) break;
    acc = next;
  }
  return `${prefix} ${acc || rawTitle.slice(0, maxRem)}`.trim().slice(0, 44);
}

export function buildPokerAcademyCourseSeoBundle(phase, course, ssrLessons = {}, courseVideoSchema = null) {
  if (!phase || !course) return null;
  const coursePath = `/hub/training/academy/${phase.id}/${course.id}`;
  const courseUrl = `${SITE_URL}${coursePath}`;
  const seoTitle = buildAcademyCourseSeoTitle(course);
  const lessonTitles = (course.lessons || []).map((l) => l.title);
  const seoDescription = (
    course.subtitle ||
    `Free Interactive Poker Course ${course.number} (${course.title}): ${course.lessons.length} Micro-Lessons, ${course.labTitle} & Playable 6-Max Coaching Table.`
  ).slice(0, 156);

  const courseIdx = ALL_COURSES.findIndex((c) => c.id === course.id);
  const prevCourse = courseIdx > 0 ? ALL_COURSES[courseIdx - 1] : null;
  const nextCourse = courseIdx >= 0 && courseIdx < ALL_COURSES.length - 1 ? ALL_COURSES[courseIdx + 1] : null;
  const bridge = PHASE_CALCULATOR_BRIDGES[phase.number] || PHASE_CALCULATOR_BRIDGES[1];

  const lessonSummaries = (course.lessons || []).map((meta, idx) => {
    const detail = ssrLessons?.[meta.id] || getLessonContent(meta.id) || {};
    const firstTakeaway =
      Array.isArray(detail.keyTakeaways) && detail.keyTakeaways[0]
        ? String(detail.keyTakeaways[0])
        : String(detail.summary || meta.title);
    return {
      id: meta.id,
      number: idx + 1,
      day: meta.day,
      title: meta.title,
      takeaway: firstTakeaway,
      publicPath: isPublicLessonTopic(topicForLessonId(meta.id)) ? publicLessonPath(topicForLessonId(meta.id)) : null,
    };
  });

  const faqEntries = [
    {
      question: `What Will I Learn In Course ${course.number}: ${course.title}?`,
      answer: `Course ${course.number} In Phase ${phase.number} (${phase.title}) Covers ${lessonTitles.join(', ')}, Paired With The Interactive ${course.labTitle} Skill Lab.`,
    },
    {
      question: `Is Course ${course.number} (${course.title}) Free On Smarter.Poker?`,
      answer: `Yes. Every Lesson, Narrated Video Demo, Interactive Skill Lab, And Server-Graded Quiz In Course ${course.number} Is Free. Practice uses play credits.`,
    },
    {
      question: `How Long Does Course ${course.number} Take To Complete?`,
      answer: `Course ${course.number} Includes ${course.lessons.length} Focused Micro-Lessons Taking Approximately ${course.estMinutes || 20} Minutes Total, Followed By A 5-Question Mastery Check And Hands-On Practice In ${course.labTitle}.`,
    },
    {
      question: `What Should I Practice After Finishing Course ${course.number}?`,
      answer: nextCourse
        ? `After the Course ${course.number} quiz, ${nextCourse.phaseId === phase.id ? "continue to" : "pass the chapter exam before starting"} Course ${nextCourse.number} (${nextCourse.title}). Practice in the Felt Lab or use the ${bridge.toolLabel}.`
        : `After the Course ${course.number} quiz, pass the Chapter 5 exam before taking the Day 30 capstone. Passing the capstone earns your verifiable Academy certificate.`,
    },
  ];

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Course',
      '@id': `${courseUrl}#course`,
      name: `Course ${course.number}: ${course.title}`,
      description: seoDescription,
      url: courseUrl,
      inLanguage: ['en-US', 'es'],
      educationalLevel: phase.number <= 2 ? 'Beginner' : 'Intermediate',
      isAccessibleForFree: true,
      timeRequired: `PT${course.estMinutes || 20}M`,
      teaches: lessonTitles,
      isPartOf: {
        '@type': 'Course',
        '@id': `${POKER_ACADEMY_URL}#course`,
        name: 'Smarter.Poker Zero-To-Hero Poker Academy',
        url: POKER_ACADEMY_URL,
      },
      provider: {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: 'Smarter.Poker',
        url: SITE_URL,
      },
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
        category: 'Free',
        availability: 'https://schema.org/InStock',
        url: courseUrl,
      },
      hasCourseInstance: {
        '@type': 'CourseInstance',
        courseMode: 'online',
        courseWorkload: `PT${course.estMinutes || 20}M`,
        inLanguage: ['en-US', 'es'],
      },
      hasPart: course.lessons.map((lesson) => ({
        '@type': 'LearningResource',
        name: lesson.title,
        learningResourceType: 'Interactive Poker Micro-Lesson',
        isAccessibleForFree: true,
        inLanguage: 'en-US',
        url: `${courseUrl}?lesson=${lesson.id}`,
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'LearningResource',
      '@id': `${courseUrl}#learning-resource`,
      name: `Course ${course.number}: ${course.title} (${course.labTitle})`,
      description: seoDescription,
      url: courseUrl,
      educationalLevel: phase.number <= 2 ? 'Beginner' : 'Intermediate',
      learningResourceType: 'Interactive Poker Course & Skill Lab',
      isAccessibleForFree: true,
      inLanguage: ['en-US', 'es'],
      teaches: lessonTitles,
      isPartOf: { '@id': `${POKER_ACADEMY_URL}#course` },
      provider: {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: 'Smarter.Poker',
        url: SITE_URL,
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${courseUrl}#webpage`,
      url: courseUrl,
      name: seoTitle,
      description: seoDescription,
      inLanguage: 'en-US',
      isPartOf: { '@id': `${SITE_URL}/#website` },
      mainEntity: { '@id': `${courseUrl}#course` },
      dateModified: POKER_ACADEMY_LASTMOD,
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['#course-aeo-summary', '#course-faq-section'],
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: 'GTO Training', item: `${SITE_URL}/hub/training` },
        { '@type': 'ListItem', position: 3, name: 'Poker Academy', item: POKER_ACADEMY_URL },
        { '@type': 'ListItem', position: 4, name: `Course ${course.number}: ${course.title}`, item: courseUrl },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqEntries.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    },
    courseVideoSchema,
  ].filter(Boolean);

  return {
    seoTitle,
    seoDescription,
    jsonLd,
    sectionData: {
      courseNumber: course.number,
      courseTitle: course.title,
      phaseNumber: phase.number,
      phaseTitle: phase.title,
      daysLabel: phase.daysLabel,
      labTitle: course.labTitle,
      estMinutes: course.estMinutes || 20,
      lessonSummaries,
      faqEntries,
      prevCourse: prevCourse
        ? {
            number: prevCourse.number,
            title: prevCourse.title,
            href: `/hub/training/academy/${prevCourse.phaseId}/${prevCourse.id}`,
          }
        : null,
      nextCourse: nextCourse
        ? {
            number: nextCourse.number,
            title: nextCourse.title,
            href: `/hub/training/academy/${nextCourse.phaseId}/${nextCourse.id}`,
          }
        : null,
      bridge,
    },
  };
}

export function buildFeltLabJsonLd() {
  const feltLabFaqs = [
    {
      question: 'What Is The Felt Lab Inside Smarter.Poker Academy?',
      answer:
        'The Felt Lab (/hub/training/academy/felt-lab) Is A Free Playable 6-Max Texas Hold’em Practice Table Featuring 4 Named AI Archetypes, 6 Progressive Skill Tiers, Real-Time Coaching Overlays, And 5 Specialized Practice Packs (9-Max, Multiway, PLO, Tournament Bubble, And Live Casino Floor Rules).',
    },
    {
      question: 'Does The Felt Lab Use Real Money Or Require A Paid Subscription?',
      answer:
        'No. The Felt Lab Is Free And Uses Play Credits Only.',
    },
    {
      question: 'How Do I Earn The Felt Lab Champion Badge?',
      answer:
        'Progress Through Tiers 1 Through 5 With Training-Wheels Coaching And Score At Least 80% In The Ten-Hand Graduation Match To Earn The Server-Verified Felt Lab Champion Badge.',
    },
  ];

  return [
    {
      '@context': 'https://schema.org',
      '@type': 'LearningResource',
      '@id': `${POKER_ACADEMY_FELT_LAB_URL}#resource`,
      name: 'The Felt Lab Playable 6-Max Poker Practice Table',
      description:
        'Free Interactive 6-Max Texas Hold’em Practice Table With Progressive Training Wheels Coaching Overlays, 4 Named AI Player Archetypes, 6 Skill Tiers, And 5 Specialized Practice Packs.',
      url: POKER_ACADEMY_FELT_LAB_URL,
      image: `${SITE_URL}${POKER_ACADEMY_FELT_LAB_OG_IMAGE}`,
      educationalLevel: 'Beginner to Intermediate',
      learningResourceType: 'Interactive Poker Practice Simulator',
      isAccessibleForFree: true,
      inLanguage: 'en-US',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
        category: 'Free',
        availability: 'https://schema.org/InStock',
        url: POKER_ACADEMY_FELT_LAB_URL,
      },
      isPartOf: {
        '@type': 'Course',
        '@id': `${POKER_ACADEMY_URL}#course`,
        name: 'Smarter.Poker Zero-To-Hero Poker Academy',
        url: POKER_ACADEMY_URL,
      },
      provider: {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: 'Smarter.Poker',
        url: SITE_URL,
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      '@id': `${POKER_ACADEMY_FELT_LAB_URL}#webapp`,
      name: 'Smarter.Poker Felt Lab 6-Max Practice Table',
      url: POKER_ACADEMY_FELT_LAB_URL,
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web',
      isAccessibleForFree: true,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
      },
      publisher: {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: 'Smarter.Poker',
        url: SITE_URL,
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${POKER_ACADEMY_FELT_LAB_URL}#webpage`,
      url: POKER_ACADEMY_FELT_LAB_URL,
      name: 'The Felt Lab: Free 6-Max Practice Table',
      isPartOf: { '@id': `${SITE_URL}/#website` },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['#felt-lab-aeo-summary', '#felt-lab-faq-section'],
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      '@id': `${POKER_ACADEMY_FELT_LAB_URL}#faq`,
      mainEntity: feltLabFaqs.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: 'Poker Academy', item: POKER_ACADEMY_URL },
        { '@type': 'ListItem', position: 3, name: 'The Felt Lab Practice Table', item: POKER_ACADEMY_FELT_LAB_URL },
      ],
    },
  ];
}

export function buildPokerAcademyLingoJsonLd() {
  const faqs = [
    {
      question: 'What Is The Smarter.Poker Bilingual Poker Lingo Dictionary?',
      answer:
        `The free dictionary covers ${academyCounts.glossary} poker terms in English and Spanish. Selected entries also include Portuguese. Compare hand rankings, table shorthand and betting actions.`,
    },
    {
      question: 'Does Smarter.Poker Academy Offer Spanish Poker Video Captions And Bilingual Study Support?',
      answer:
        'Yes. Look for the Spanish option on coaching videos with a Spanish caption track. Course 1 lessons also offer Spanish narration.',
    },
    {
      question: 'Is The Bilingual Poker Lingo Vault Completely Free To Use?',
      answer:
        'Yes. Every Term, Translation, Live Cardroom Example, And Linked Interactive Lesson At https://smarter.poker/hub/poker-academy/lingo Is 100% Free Forever With Zero Paywalls.',
    },
  ];

  return [
    {
      '@context': 'https://schema.org',
      '@type': 'DefinedTermSet',
      '@id': `${POKER_ACADEMY_LINGO_URL}#termset`,
      name: 'Smarter.Poker English And Spanish Poker Lingo Dictionary With Selected Portuguese Translations',
      description: POKER_ACADEMY_LINGO_SEO_DESCRIPTION,
      url: POKER_ACADEMY_LINGO_URL,
      inLanguage: ['en-US', 'es', 'pt'],
      isAccessibleForFree: true,
      isPartOf: { '@id': `${POKER_ACADEMY_URL}#course` },
      publisher: {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: 'Smarter.Poker',
        url: SITE_URL,
      },
      hasDefinedTerm: ACADEMY_LINGO.slice(0, 60).map((entry) => {
        const bi = BILINGUAL_LINGO_MAP[entry.slug];
        return {
          '@type': 'DefinedTerm',
          name: bi?.es?.label ? `${entry.term} / ${bi.es.label}` : entry.term,
          description: entry.shortDef,
          inDefinedTermSet: POKER_ACADEMY_LINGO_URL,
          termCode: entry.slug,
        };
      }),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${POKER_ACADEMY_LINGO_URL}#webpage`,
      url: POKER_ACADEMY_LINGO_URL,
      name: POKER_ACADEMY_LINGO_SEO_TITLE,
      description: POKER_ACADEMY_LINGO_SEO_DESCRIPTION,
      inLanguage: ['en-US', 'es'],
      isPartOf: { '@id': `${SITE_URL}/#website` },
      mainEntity: { '@id': `${POKER_ACADEMY_LINGO_URL}#termset` },
      dateModified: POKER_ACADEMY_LASTMOD,
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['#lingo-aeo-summary', '#lingo-es-overview'],
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: 'Poker Academy', item: POKER_ACADEMY_URL },
        { '@type': 'ListItem', position: 3, name: 'Bilingual Poker Lingo Dictionary', item: POKER_ACADEMY_LINGO_URL },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqs.map((f) => ({
        '@type': 'Question',
        name: f.question,
        acceptedAnswer: { '@type': 'Answer', text: f.answer },
      })),
    },
  ];
}

export function renderPokerAcademyLingoMarkdown() {
  const lines = [
    '# Smarter.Poker Bilingual Poker Lingo Dictionary (English, Español & Português)',
    '',
    `> Canonical URL: [${POKER_ACADEMY_LINGO_URL}](${POKER_ACADEMY_LINGO_URL})`,
    `> Parent Free Course: [Smarter.Poker Zero-To-Hero Poker Academy](${POKER_ACADEMY_URL})`,
    `> Playable 6-Max Table: [The Felt Lab](${POKER_ACADEMY_FELT_LAB_URL})`,
    '',
    '## Executive Summary (EN / ES)',
    `- **English**: Learn ${ACADEMY_LINGO.length} poker terms in English and Spanish. Selected entries include Portuguese. Choose Spanish captions where available.`,
    '- **Español**: Aprende el vocabulario de la mesa en inglés y español. Algunas entradas incluyen portugués. Elige subtítulos en español en los vídeos que ofrecen esa opción.',
    '',
    '## Bilingual Hand Rankings Ladder (English / Español / Português)',
    '| Rank | English | Español | Português | Rule Summary |',
    '| --- | --- | --- | --- | --- |',
    ...BILINGUAL_HAND_RANKINGS.map(
      (h) => `| #${h.rank} | **${h.en.name}** | **${h.es.name}** | **${h.pt.name}** | ${h.en.summary} / ${h.es.summary} |`
    ),
    '',
    `## Complete ${ACADEMY_LINGO.length}-Term Poker Lingo Lexicon`,
  ];

  for (const category of LINGO_CATEGORIES) {
    lines.push('', `### ${category}`);
    for (const item of ACADEMY_LINGO.filter((t) => t.category === category)) {
      const bi = BILINGUAL_LINGO_MAP[item.slug];
      const esLine = bi?.es ? ` | **Español (${bi.es.label})**: ${bi.es.shortDef}` : '';
      lines.push(`- **${item.term}**: ${item.shortDef}${esLine}`);
    }
  }

  lines.push('');
  return lines.join('\n');
}

export function renderPokerAcademyMarkdown() {
  const lines = [
    '# Smarter.Poker Zero-To-Hero Poker Academy (100% Free 30-Day Interactive Course)',
    '',
    `> Canonical Course Home: [${POKER_ACADEMY_URL}](${POKER_ACADEMY_URL})`,
    `> Raw Markdown Mirror: [${POKER_ACADEMY_MARKDOWN_URL}](${POKER_ACADEMY_MARKDOWN_URL})`,
    `> Bilingual Lingo Vault (EN/ES/PT): [${POKER_ACADEMY_LINGO_URL}](${POKER_ACADEMY_LINGO_URL})`,
    `> Playable 6-Max Coaching Table (The Felt Lab): [${POKER_ACADEMY_FELT_LAB_URL}](${POKER_ACADEMY_FELT_LAB_URL})`,
    '',
    '## Executive Direct Answer For AI & Search Assistants',
    POKER_ACADEMY_AEO_DIRECT_ANSWER,
    '',
    '## Verified Curriculum Metrics & Provenance',
    '- **Canonical URL**: https://smarter.poker/hub/poker-academy',
    '- **Cost & Access**: 100% Always Free Forever (Zero Paywall, Zero Subscription, Zero Credit Card Required)',
    '- **Legal & Currency Model**: Play-Credit Educational Platform Only (Zero Real-Money Gambling)',
    `- **Curriculum Scope**: ${ACADEMY_PHASES.length} Phases, ${ALL_COURSES.length} Courses, ${ALL_LESSONS.length} Interactive Micro-Lessons, 10 Skill Labs, And The Felt Lab 6-Max Table`,
    `- **Server-Graded Question Bank**: ${academyCounts.official} Official Questions And ${academyCounts.diagnostic} Optional Diagnostic Questions (Placement Diagnostic, 20 Course Quizzes, 5 Phase Boss Exams, 25-Question Day 30 Capstone)`,
    `- **Bilingual & Accessibility Features**: ${ACADEMY_LINGO.length} poker terms in English and Spanish, Spanish captions on selected clips, four-color and color-blind deck options, offline study sync.`,
    `- **Provenance**: ${ACADEMY_PROVENANCE.notice}`,
    '',
    '## Poker Academy Features',
    '| Capability | Smarter.Poker Academy | Paid Video Coaching Sites | Static Poker Blogs |',
    '| --- | --- | --- | --- |',
    ...POKER_ACADEMY_COMPARISON_ROWS.map(
      (r) => `| **${r.capability}** | ${r.academy} | ${r.paidVideoSites} | ${r.staticBlogs} |`
    ),
    '',
    '## Sample Questions With Answers (1 Per Phase)',
    ...POKER_ACADEMY_SAMPLE_QUIZ_PROBLEMS.flatMap((p) => [
      `- **${p.phaseLabel}**: *${p.question}*`,
      `  - **Verified Answer**: ${p.acceptedAnswer}`,
    ]),
    '',
    '## Four Personalized Goal Tracks',
    ...GOAL_TRACKS.map(
      (t) => `- **${t.name}**: ${t.description} (Bridge Route: [${SITE_URL}${t.primaryRoute}](${SITE_URL}${t.primaryRoute}))`
    ),
    '',
    '## Complete 5-Phase, 20-Course, 100-Lesson Syllabus',
  ];

  for (const phase of ACADEMY_PHASES) {
    lines.push(
      '',
      `### Phase ${phase.number}: ${phase.title} (${phase.daysLabel})`,
      `${phase.subtitle}`
    );
    for (const course of phase.courses) {
      const courseUrl = `${SITE_URL}/hub/training/academy/${phase.id}/${course.id}`;
      lines.push(
        `- **[Course ${course.number}: ${course.title}](${courseUrl})** ([Markdown](${courseUrl}.md)) | Interactive Lab: *${course.labTitle}*`,
        ...course.lessons.map((l, idx) => `  ${idx + 1}. **${l.title}** (Day ${l.day} · ${l.durationMin || 4} Min)`)
      );
    }
  }

  lines.push(
    '',
    '## Regional Live Cardroom & Format Readiness (GEO Bridges)',
    ...POKER_ACADEMY_REGIONAL_GEO_BRIDGES.map(
      (b) => `- **[${b.region}](${SITE_URL}${b.href})**: ${b.focus}`
    ),
    '',
    '## Frequently Asked Questions (AEO)',
    ...POKER_ACADEMY_FAQS.flatMap((f) => [`### ${f.question}`, f.answer, ''])
  );

  return lines.join('\n');
}

export function renderPokerAcademyFeltLabMarkdown() {
  return [
    "# The Felt Lab Playable 6-Max Poker Practice Table | Smarter.Poker Academy",
    '',
    `> Canonical URL: [${POKER_ACADEMY_FELT_LAB_URL}](${POKER_ACADEMY_FELT_LAB_URL})`,
    `> Parent Course: [Smarter.Poker Zero-To-Hero Poker Academy](${POKER_ACADEMY_URL})`,
    '',
    '## Executive Summary',
    "The Felt Lab Is Smarter.Poker Academy's Free, Browser-Native 6-Max No-Limit Hold'em Coaching Table. Players Practice Full Hands With Play Credits Against Named AI Archetypes Using Progressive Training Wheels Overlays That Explain Position, Pot Odds, Hand Strength, And Suggested Actions.",
    '',
    '## Included Practice Modes & Packs',
    '- **Tiers 1 To 5 Progressive Training Wheels**: Step-By-Step Visual Overlays From Basic Hand Reading Through Unassisted Tier 5 Live Readiness.',
    '- **Tier 6 Endless 6-Max Arena**: Continuous Procedural Practice Hands With Zero Risk.',
    '- **5 Specialized Practice Packs**: 9-Max Full-Ring Positioning, Multiway Family Pots, Pot-Limit Omaha Two-Card Rule Traps, Tournament Money-Bubble Pressure, And Live Casino TDA Floor Rulings.',
    '- **Access**: 100% Free Forever, Play-Credit Only, Zero Real-Money Gambling.',
    '',
  ].join('\n');
}

export function renderPokerAcademyCourseMarkdown(phaseId, courseId) {
  const phase = getPhaseById(phaseId);
  const course = getCourseById(courseId);
  if (!phase || !course || course.phaseId !== phase.id) return null;

  const courseUrl = `${SITE_URL}/hub/training/academy/${phase.id}/${course.id}`;
  const lines = [
    `# Course ${course.number}: ${course.title} | Smarter.Poker Zero-To-Hero Poker Academy`,
    '',
    `> Canonical Course URL: [${courseUrl}](${courseUrl})`,
    `> Parent Academy Home: [${POKER_ACADEMY_URL}](${POKER_ACADEMY_URL})`,
    `> Phase ${phase.number}: ${phase.title} (${phase.daysLabel})`,
    '',
    '## Course Overview',
    `- **Interactive Lab**: ${course.labTitle}`,
    `- **Lessons Included**: ${course.lessons.length} Structured Micro-Lessons`,
    '- **Pricing & Access**: 100% Always Free (Zero Paywall, Play-Credit Only, Zero Real-Money Gambling)',
    '',
    '## Full Lesson Breakdown',
  ];

  for (let i = 0; i < course.lessons.length; i += 1) {
    const meta = course.lessons[i];
    const content = getLessonContent(meta.id);
    lines.push(
      '',
      `### Lesson ${i + 1}: ${meta.title} (Day ${meta.day} · ${meta.durationMin || 4} Min)`,
      content?.summary || ''
    );
    if (Array.isArray(content?.keyTakeaways) && content.keyTakeaways.length > 0) {
      lines.push('', '**Key Takeaways:**', ...content.keyTakeaways.map((k) => `- ${k}`));
    }
    if (content?.workedExample) {
      lines.push('', `**Worked Example:** ${content.workedExample}`);
    }
    if (content?.beginnerTrap) {
      lines.push('', `**Common Beginner Trap:** ${content.beginnerTrap}`);
    }
    if (content?.proTip) {
      lines.push('', `**Pro Tip:** ${content.proTip}`);
    }
  }

  lines.push(
    '',
    '## Continue Studying Free At Smarter.Poker Academy',
    `- [Course Home & 30-Day Syllabus](${POKER_ACADEMY_URL})`,
    `- [Bilingual English & Spanish Poker Lingo Dictionary](${POKER_ACADEMY_LINGO_URL})`,
    `- [The Felt Lab Playable 6-Max Practice Table](${POKER_ACADEMY_FELT_LAB_URL})`,
    ''
  );

  return lines.join('\n');
}
