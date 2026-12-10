// Every piece of text the Academy reader narrates, in English and Spanish,
// as the reader speaks it (speakableNarration of readerSpeechSegments). The
// narration recorder records these, and __tests__/academy-reader-narration.test.mjs
// checks that every recording listed in public/academy/narration/manifest.json
// is still one of them.

import { ALL_LESSON_CONTENT } from '../../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSON_CONTENT } from '../../src/content/academy/course2/course2Lessons.mjs';
import { loadSpanishLessonsForPhase, lessonForCourseLang } from '../../src/content/academy/es/loadSpanish.mjs';
import { topicForLessonId } from '../../src/content/academy/lessonRegistry.mjs';
import { buildLessonReaderPages, readerSpeechSegments } from '../../src/components/training/academy/lessonReaderPages.mjs';
import { narrationHash, speakableNarration } from '../../src/lib/academy/readerNarrationSpeech.mjs';

function lessonSegments(lesson, lang) {
  const pages = buildLessonReaderPages(lesson);
  const raw = [
    ...pages.flatMap(page => readerSpeechSegments(lesson, pages, { page, lang })),
    ...readerSpeechSegments(lesson, pages, { completed: true, lang }),
  ];
  return raw.map(text => speakableNarration(text, lang)).filter(Boolean);
}

/** [{ lang, hash, text, lessonId }], one entry per distinct text and language. */
export async function readerNarrationSegments() {
  const seen = new Map();
  const add = (lang, lessonId, text) => {
    const hash = narrationHash(text);
    const key = lang + ':' + hash;
    if (!seen.has(key)) seen.set(key, { lang, hash, text, lessonId });
  };
  const english = [
    ...Object.entries(ALL_LESSON_CONTENT).map(([id, lesson]) => ({ ...lesson, id })),
    ...Object.entries(COURSE2_LESSON_CONTENT).map(([id, lesson]) => ({ ...lesson, id })),
  ];
  for (const lesson of english) for (const text of lessonSegments(lesson, 'en')) add('en', lesson.id, text);
  for (const phase of [1, 2, 3, 4, 5]) {
    const spanish = await loadSpanishLessonsForPhase('phase-' + phase);
    for (const lesson of english.filter(item => item.id.startsWith(`lesson-${phase}-`))) {
      const translated = lessonForCourseLang(lesson, 'es', spanish);
      if (translated === lesson || translated?.lang !== 'es' || !topicForLessonId(lesson.id)) continue;
      for (const text of lessonSegments(translated, 'es')) add('es', lesson.id, text);
    }
  }
  return [...seen.values()];
}
