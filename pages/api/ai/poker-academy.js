import { academyCounts } from '../../../src/content/academy/publicCounts.mjs';
/**
 * /api/ai/poker-academy
 * ============================================================================
 * Public, Zero-Auth, Edge-Cached AI Agent & MCP Tool Endpoint for the
 * Smarter.Poker Zero-To-Hero Poker Academy.
 *
 * Enables ChatGPT Actions, Claude MCP Clients, Gemini, Perplexity, and
 * autonomous research agents to:
 *   1. Recommend specific free courses by skill level, goal track, or keyword
 *   2. Look up any of the 143 Poker Lingo terms across English, Spanish & Portuguese
 *   3. Retrieve sample server-graded Practice Problems & canonical deep links
 * ============================================================================
 */

import { ACADEMY_PHASES, ALL_COURSES, GOAL_TRACKS } from '../../../src/content/academy/curriculum.js';
import {
  LESSON_SEO,
  PUBLIC_LESSONS_PATH,
  PUBLIC_LESSON_TOPICS,
  publicLessonPath,
} from '../../../src/content/academy/lessonSeo.mjs';
import { ACADEMY_LINGO } from '../../../src/content/academy/lingo.js';
import { BILINGUAL_HAND_RANKINGS, BILINGUAL_LINGO_MAP } from '../../../src/content/academy/lingoBilingual.js';
import {
  POKER_ACADEMY_AEO_DIRECT_ANSWER,
  POKER_ACADEMY_FELT_LAB_URL,
  POKER_ACADEMY_LINGO_URL,
  POKER_ACADEMY_MARKDOWN_URL,
  POKER_ACADEMY_SAMPLE_QUIZ_PROBLEMS,
  POKER_ACADEMY_URL,
  SITE_URL,
  buildAcademyCourseSeoTitle,
  buildPokerAcademyCourseSeoBundle,
} from '../../../src/lib/seo/pokerAcademySeo.mjs';

export default function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  }

  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400');

  const mode = String(req.query?.mode || 'overview').trim().toLowerCase();
  const q = String(req.query?.q || req.query?.query || '').trim().toLowerCase();
  const lang = String(req.query?.lang || 'en').trim().toLowerCase();
  const level = String(req.query?.level || '').trim().toLowerCase();

  const courses = ALL_COURSES.map((course) => {
    const phase = ACADEMY_PHASES.find((p) => p.id === course.phaseId);
    const url = `${SITE_URL}/hub/training/academy/${course.phaseId}/${course.id}`;
    const seoBundle = phase ? buildPokerAcademyCourseSeoBundle(phase, course, {}) : null;
    return {
      courseId: course.id,
      courseNumber: course.number,
      phaseId: course.phaseId,
      phaseNumber: phase?.number || 1,
      phaseTitle: phase?.title || '',
      title: course.title,
      seoTitle: buildAcademyCourseSeoTitle(course),
      faqCount: seoBundle?.sectionData?.faqEntries?.length || 4,
      labTitle: course.labTitle,
      lessonsCount: course.lessons.length,
      lessons: course.lessons.map((l) => l.title),
      isFreeForever: true,
      url,
      markdownUrl: `${url}.md`,
    };
  });

  if (mode === 'lingo') {
    const matches = ACADEMY_LINGO.filter((entry) => {
      if (!q) return true;
      const bi = BILINGUAL_LINGO_MAP[entry.slug];
      return (
        entry.slug.includes(q) ||
        entry.term.toLowerCase().includes(q) ||
        entry.shortDef.toLowerCase().includes(q) ||
        (bi?.es?.label && bi.es.label.toLowerCase().includes(q)) ||
        (bi?.es?.shortDef && bi.es.shortDef.toLowerCase().includes(q))
      );
    })
      .slice(0, 50)
      .map((entry) => {
        const bi = BILINGUAL_LINGO_MAP[entry.slug];
        return {
          slug: entry.slug,
          term: entry.term,
          category: entry.category,
          shortDefEn: entry.shortDef,
          es: bi?.es || null,
          pt: bi?.pt || null,
          url: `${POKER_ACADEMY_LINGO_URL}#term-${entry.slug}`,
        };
      });

    return res.status(200).json({
      ok: true,
      success: true,
      mode: 'lingo',
      canonicalUrl: POKER_ACADEMY_LINGO_URL,
      totalTermsInVault: ACADEMY_LINGO.length,
      requestedLanguage: lang,
      handRankings: BILINGUAL_HAND_RANKINGS,
      results: matches,
    });
  }

  const publicLessonPages = PUBLIC_LESSON_TOPICS.map((topic) => {
    const meta = LESSON_SEO[topic] || {};
    return {
      topic,
      title: meta.title || topic,
      description: meta.description || '',
      question: meta.question || '',
      faqs: Array.isArray(meta.faqs) ? meta.faqs : [],
      url: `${SITE_URL}${publicLessonPath(topic)}`,
    };
  });

  if (mode === 'lessons') {
    const matchedLessons = publicLessonPages.filter((lesson) => {
      if (!q) return true;
      return (
        lesson.topic.includes(q) ||
        lesson.title.toLowerCase().includes(q) ||
        lesson.description.toLowerCase().includes(q) ||
        lesson.question.toLowerCase().includes(q) ||
        lesson.faqs.some(
          (f) => String(f.q || '').toLowerCase().includes(q) || String(f.a || '').toLowerCase().includes(q),
        )
      );
    });
    return res.status(200).json({
      ok: true,
      success: true,
      mode: 'lessons',
      canonicalUrl: `${SITE_URL}${PUBLIC_LESSONS_PATH}`,
      totalPublicLessons: publicLessonPages.length,
      isAccessibleForFree: true,
      results: matchedLessons,
    });
  }

  if (mode === 'quiz') {
    return res.status(200).json({
      ok: true,
      success: true,
      mode: 'quiz',
      canonicalUrl: POKER_ACADEMY_URL,
      practiceProblems: POKER_ACADEMY_SAMPLE_QUIZ_PROBLEMS,
    });
  }

  const filteredCourses = courses.filter((c) => {
    if (level === 'beginner' && c.phaseNumber > 2) return false;
    if (level === 'intermediate' && c.phaseNumber < 3) return false;
    if (!q) return true;
    return (
      c.title.toLowerCase().includes(q) ||
      c.phaseTitle.toLowerCase().includes(q) ||
      c.labTitle.toLowerCase().includes(q) ||
      c.lessons.some((l) => l.toLowerCase().includes(q))
    );
  });

  return res.status(200).json({
    ok: true,
    success: true,
    mode,
    name: 'Smarter.Poker Zero-To-Hero Poker Academy',
    canonicalUrl: POKER_ACADEMY_URL,
    publicLessonsUrl: `${SITE_URL}${PUBLIC_LESSONS_PATH}`,
    markdownUrl: POKER_ACADEMY_MARKDOWN_URL,
    feltLabUrl: POKER_ACADEMY_FELT_LAB_URL,
    bilingualLingoUrl: POKER_ACADEMY_LINGO_URL,
    isAccessibleForFree: true,
    price: 0,
    priceCurrency: 'USD',
    playCreditEducationalOnly: true,
    directAnswer: POKER_ACADEMY_AEO_DIRECT_ANSWER,
    counts: {
      phases: ACADEMY_PHASES.length,
      courses: ALL_COURSES.length,
      microLessons: 100,
      publicBeginnerLessonPages: publicLessonPages.length,
      skillLabs: 10,
      coachingVideos: 52,
      spanishCaptionTracks: 52,
      bilingualLingoTerms: ACADEMY_LINGO.length,
      serverGradedQuestions: academyCounts.official + academyCounts.diagnostic,
      officialQuestions: academyCounts.official,
      optionalDiagnosticQuestions: academyCounts.diagnostic,
    },
    goalTracks: GOAL_TRACKS.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      bridgeUrl: `${SITE_URL}${t.primaryRoute}`,
    })),
    matchedCourses: filteredCourses,
    courses: filteredCourses,
    publicLessonPages: publicLessonPages.map(({ topic, title, description, question, url }) => ({
      topic,
      title,
      description,
      question,
      url,
    })),
  });
}
