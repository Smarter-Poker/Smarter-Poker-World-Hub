/**
 * PUBLIC LESSON PAGES: page models for /hub/poker-academy/lessons/<topic>.
 * ===========================================================================
 * Builds, on the server, everything one public Course 1 lesson page renders:
 * the lesson text exactly as the reader teaches it (summary, sections, worked
 * example, takeaways, myth, practice question), the search title and
 * description from lessonSeo.mjs, structured data (LearningResource inside
 * the Course, FAQPage, BreadcrumbList) and the previous/next links.
 *
 * Only plain JSON leaves this file, so a page can hand the model to
 * getStaticProps. Server-only: it loads the Phase 1 lesson volume.
 * ===========================================================================
 */

import { ALL_COURSES, getPhaseById } from '../../content/academy/curriculum.js';
import { lessonIdForTopic, lessonSlotForId } from '../../content/academy/lessonRegistry.mjs';
import { loadPhaseLessons } from '../../content/academy/phases/loadPhaseLessons.js';
import {
  LESSON_SEO,
  PUBLIC_LESSONS_PATH,
  PUBLIC_LESSON_TOPICS,
  isPublicLessonTopic,
  publicLessonPath,
} from '../../content/academy/lessonSeo.mjs';
import { deriveSeoQuickCheckFromLesson } from '../academy/seoQuickCheck.mjs';

export const SITE_URL = 'https://smarter.poker';
export const PUBLIC_LESSONS_URL = `${SITE_URL}${PUBLIC_LESSONS_PATH}`;
export const PUBLIC_LESSONS_LASTMOD = '2026-12-11';

export const PUBLIC_LESSONS_INDEX_SEO = Object.freeze({
  title: 'How To Play Poker: 20 Free Beginner Lessons',
  description: 'Learn how to play poker from zero: card ranks, Texas Hold’em rules, hand rankings, chips, raises, all-ins and positions in 20 short free lessons with practice questions.',
});

const PROVIDER = Object.freeze({ '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: 'Smarter.Poker', url: SITE_URL });

function cardList(cards) {
  if (!cards) return null;
  if (Array.isArray(cards)) return { rows: [{ label: '', cards: cards.filter((c) => typeof c === 'string') }] };
  const rows = [];
  if (Array.isArray(cards.hero)) rows.push({ label: 'Your Cards', cards: cards.hero });
  if (Array.isArray(cards.board)) rows.push({ label: 'Board', cards: cards.board });
  if (Array.isArray(cards.villain)) rows.push({ label: 'Opponent', cards: cards.villain });
  return rows.length ? { rows, caption: typeof cards.caption === 'string' ? cards.caption : '' } : null;
}

function plainSection(section) {
  return {
    heading: String(section.heading || ''),
    paragraphs: (section.paragraphs || []).filter((p) => typeof p === 'string'),
    bullets: (section.bullets || []).filter((b) => typeof b === 'string'),
    cards: cardList(section.cards),
    seats: section.tableHighlight
      ? { order: section.tableHighlight.seats || [], active: section.tableHighlight.active || [], note: section.tableHighlight.note || '' }
      : null,
    chips: Array.isArray(section.chips)
      ? section.chips.map((c) => ({ label: String(c.label || c.denomination), count: Number(c.count) || 0, value: Number(c.denomination) || 0 }))
      : null,
  };
}

function interactiveHref(slot) {
  return `/hub/training/academy/${slot.phaseId}/${slot.courseId}?lesson=${slot.id}`;
}

function summaryOf(topic) {
  const slot = lessonSlotForId(lessonIdForTopic(topic));
  const course = ALL_COURSES.find((c) => c.id === slot.courseId);
  const meta = course?.lessons?.find((l) => l.id === slot.id);
  return {
    topic,
    path: publicLessonPath(topic),
    title: meta?.title || LESSON_SEO[topic].title,
    seoTitle: LESSON_SEO[topic].title,
    question: LESSON_SEO[topic].question,
    courseNumber: course?.number || '',
    courseTitle: course?.title || '',
    lessonNumber: slot.orderInCourse,
  };
}

/** The 20 public lessons grouped by course, for the index page and link blocks. */
export function publicLessonDirectory() {
  const groups = [];
  for (const topic of PUBLIC_LESSON_TOPICS) {
    const entry = summaryOf(topic);
    let group = groups.find((g) => g.courseNumber === entry.courseNumber);
    if (!group) {
      group = { courseNumber: entry.courseNumber, courseTitle: entry.courseTitle, lessons: [] };
      groups.push(group);
    }
    group.lessons.push(entry);
  }
  return groups;
}

export function buildPublicLessonsIndexJsonLd() {
  const lessons = PUBLIC_LESSON_TOPICS.map(summaryOf);
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Course',
      '@id': `${PUBLIC_LESSONS_URL}#course`,
      name: 'How To Play Poker: Free Beginner Course',
      description: PUBLIC_LESSONS_INDEX_SEO.description,
      url: PUBLIC_LESSONS_URL,
      inLanguage: 'en-US',
      educationalLevel: 'Beginner',
      isAccessibleForFree: true,
      provider: PROVIDER,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', category: 'Free', availability: 'https://schema.org/InStock' },
      hasCourseInstance: { '@type': 'CourseInstance', courseMode: 'online', courseWorkload: 'PT2H' },
      hasPart: lessons.map((l) => ({
        '@type': 'LearningResource',
        name: l.title,
        url: `${SITE_URL}${l.path}`,
        learningResourceType: 'Lesson',
        isAccessibleForFree: true,
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: 'Poker Academy', item: `${SITE_URL}/hub/poker-academy` },
        { '@type': 'ListItem', position: 3, name: 'Free Beginner Lessons', item: PUBLIC_LESSONS_URL },
      ],
    },
  ];
}

/**
 * Loads one public quick check for a public SEO lesson topic using ONLY public
 * Course 1 lesson content. Server-side only (used by getStaticProps/tests).
 */
export async function getSeoQuickCheckForTopic(topic, { lessonsById = null } = {}) {
  const safeTopic = typeof topic === 'string' ? topic.trim() : '';
  if (!isPublicLessonTopic(safeTopic)) return null;
  const slotId = lessonIdForTopic(safeTopic);
  const slot = lessonSlotForId(slotId);
  if (!slot) return null;
  let lesson = lessonsById ? (lessonsById[slotId] || lessonsById[safeTopic]) : null;
  if (!lesson) {
    const lessons = await loadPhaseLessons(slot.phaseId);
    lesson = lessons?.[slotId] || null;
  }
  if (!lesson) return null;
  const direct = deriveSeoQuickCheckFromLesson(lesson, { topic: safeTopic });
  if (direct) return direct;
  const authoredMod = await import('../../content/academy/activities/authored-phase-1.mjs');
  const authoredMap = authoredMod?.AUTHORED_ACTIVITIES || authoredMod?.default || {};
  const authored = authoredMap?.[safeTopic] || authoredMap?.[slotId] || null;
  return deriveSeoQuickCheckFromLesson(lesson, { topic: safeTopic, authoredActivities: authored });
}

/** Everything one public lesson page renders, or null for a topic without a public page. */
export async function buildPublicLessonPage(topic) {
  if (!isPublicLessonTopic(topic)) return null;
  const slotId = lessonIdForTopic(topic);
  const slot = lessonSlotForId(slotId);
  const lessons = await loadPhaseLessons(slot.phaseId);
  const lesson = lessons[slotId];
  if (!lesson) return null;
  const seo = LESSON_SEO[topic];
  const phase = getPhaseById(slot.phaseId);
  const course = ALL_COURSES.find((c) => c.id === slot.courseId);
  const meta = course?.lessons?.find((l) => l.id === slotId);
  const url = `${SITE_URL}${publicLessonPath(topic)}`;
  const index = PUBLIC_LESSON_TOPICS.indexOf(topic);
  const prev = index > 0 ? summaryOf(PUBLIC_LESSON_TOPICS[index - 1]) : null;
  const next = index < PUBLIC_LESSON_TOPICS.length - 1 ? summaryOf(PUBLIC_LESSON_TOPICS[index + 1]) : null;
  const title = meta?.title || lesson.headline;
  const quick = deriveSeoQuickCheckFromLesson(lesson, { topic });

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'LearningResource',
      '@id': `${url}#lesson`,
      name: title,
      headline: seo.title,
      description: seo.description,
      url,
      inLanguage: 'en-US',
      educationalLevel: 'Beginner',
      learningResourceType: 'Lesson',
      isAccessibleForFree: true,
      timeRequired: `PT${lesson.durationMin || 5}M`,
      teaches: (lesson.keyTakeaways || []).map(String),
      dateModified: PUBLIC_LESSONS_LASTMOD,
      provider: PROVIDER,
      isPartOf: {
        '@type': 'Course',
        '@id': `${PUBLIC_LESSONS_URL}#course`,
        name: 'How To Play Poker: Free Beginner Course',
        url: PUBLIC_LESSONS_URL,
        provider: PROVIDER,
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: seo.faqs.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: 'Poker Academy', item: `${SITE_URL}/hub/poker-academy` },
        { '@type': 'ListItem', position: 3, name: 'Free Beginner Lessons', item: PUBLIC_LESSONS_URL },
        { '@type': 'ListItem', position: 4, name: title, item: url },
      ],
    },
  ];

  return {
    topic,
    url,
    path: publicLessonPath(topic),
    seoTitle: seo.title,
    seoDescription: seo.description,
    question: seo.question,
    faqs: seo.faqs.map((f) => ({ q: f.q, a: f.a })),
    title,
    phaseTitle: phase?.title || '',
    courseNumber: course?.number || '',
    courseTitle: course?.title || '',
    lessonNumber: slot.orderInCourse,
    courseHref: `/hub/training/academy/${slot.phaseId}/${slot.courseId}`,
    interactiveHref: interactiveHref(slot),
    minutes: Number(lesson.durationMin) || 5,
    summary: String(lesson.summary || ''),
    workedExample: String(lesson.workedExample || ''),
    sections: (lesson.sections || []).map(plainSection),
    keyTakeaways: (lesson.keyTakeaways || []).map(String),
    myth: lesson.mythBuster ? { myth: String(lesson.mythBuster.myth), truth: String(lesson.mythBuster.truth) } : null,
    beginnerTrap: lesson.beginnerTrap ? String(lesson.beginnerTrap) : '',
    proTip: lesson.proTip ? String(lesson.proTip) : '',
    quickCheck: quick,
    prev,
    next,
    jsonLd,
  };
}
