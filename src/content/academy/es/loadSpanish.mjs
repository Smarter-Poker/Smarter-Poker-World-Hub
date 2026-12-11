/**
 * Lazy loaders for the Spanish Poker Academy content.
 * ===========================================================================
 * Spanish text is never part of the English bundles: each file is fetched by
 * dynamic import only when a learner reads in Spanish, one volume at a time,
 * the same way phases/loadPhaseLessons.js loads the English volumes.
 *
 * File contract (see the translators' brief):
 *   lessons.phaseN.es.mjs   export LESSONS_ES_PHASE_N   { [topic]: lesson strings }
 *   questions.phaseN.es.mjs export QUESTIONS_ES_PHASE_N { [question id]: { prompt, options, explanation, caption } }
 *   practice.phaseN.es.mjs  export PRACTICE_ES_PHASE_N  { [topic]: { title, rounds } } (phases 1 and 3)
 * N is the content volume (lessonRegistry.mjs TOPIC_CONTENT_VOLUMES), which
 * is the phase each topic is written in. A file that is absent, or fails to
 * load, reads as empty: every string then falls back to English.
 * ===========================================================================
 */

import { contentVolumeForTopic, lessonSlotsForPhase, topicForLessonId } from '../lessonRegistry.mjs';
import { lessonReaderLayout } from '../../../components/training/academy/lessonReaderPages.mjs';
import { overlayLesson } from './overlay.mjs';

const VOLUMES = [1, 2, 3, 4, 5];

// Template-literal imports: the bundler includes whichever matching files
// exist, each as its own chunk, and a missing one rejects at run time instead
// of failing the build.
function defaultImporter(kind, volume) {
  if (kind === 'lessons') return import(`./lessons.phase${volume}.es.mjs`);
  if (kind === 'questions') return import(`./questions.phase${volume}.es.mjs`);
  if (kind === 'practice') return import(`./practice.phase${volume}.es.mjs`);
  if (kind === 'reader') return import('./readerExtras.es.mjs');
  return Promise.resolve({});
}

const EXPORT_NAMES = {
  lessons: (n) => `LESSONS_ES_PHASE_${n}`,
  questions: (n) => `QUESTIONS_ES_PHASE_${n}`,
  practice: (n) => `PRACTICE_ES_PHASE_${n}`,
  reader: () => 'READER_EXTRAS_ES',
};

function pickExport(module, kind, volume) {
  if (!module || typeof module !== 'object') return {};
  const named = module[EXPORT_NAMES[kind](volume)];
  const candidate = named || module.default ||
    Object.values(module).find((value) => value && typeof value === 'object' && !Array.isArray(value));
  return candidate && typeof candidate === 'object' && !Array.isArray(candidate) ? candidate : {};
}

export function createSpanishLoader(importer = defaultImporter) {
  const cache = new Map();
  function load(kind, volume = 0) {
    const key = kind + ':' + volume;
    if (!cache.has(key)) {
      cache.set(key, Promise.resolve()
        .then(() => importer(kind, volume))
        .then((module) => pickExport(module, kind, volume))
        .catch(() => ({})));
    }
    return cache.get(key);
  }

  /** Spanish lesson entries for the topics taught in a phase, keyed by topic. */
  async function lessonsForPhase(phaseId) {
    const slots = lessonSlotsForPhase(String(phaseId || '').toLowerCase());
    const volumes = [...new Set(slots.map((slot) => contentVolumeForTopic(slot.topic)).filter(Boolean))];
    const [loaded, reader] = await Promise.all([Promise.all(volumes.map((v) => load('lessons', v))), load('reader')]);
    const merged = Object.assign({}, ...loaded);
    const out = {};
    for (const slot of slots) {
      const lesson = merged[slot.topic];
      const extras = reader[slot.topic];
      if (lesson || extras) out[slot.topic] = { ...(lesson ? { lesson } : {}), ...(extras ? { reader: extras } : {}) };
    }
    return out;
  }

  /** Every Spanish graded question entry, keyed by question id. */
  async function allQuestions() {
    const loaded = await Promise.all(VOLUMES.map((v) => load('questions', v)));
    return Object.assign({}, ...loaded);
  }

  /** The Spanish practice sequence for one topic, or null. */
  async function practiceForTopic(topic) {
    const volume = contentVolumeForTopic(topic);
    if (!volume) return null;
    const sequences = await load('practice', volume);
    return sequences[topic] || null;
  }

  return { load, lessonsForPhase, allQuestions, practiceForTopic };
}

const sharedLoader = createSpanishLoader();
export const loadSpanishLessonsForPhase = (phaseId) => sharedLoader.lessonsForPhase(phaseId);
export const loadSpanishQuestions = () => sharedLoader.allQuestions();
export const loadSpanishPractice = (topic) => sharedLoader.practiceForTopic(topic);

/**
 * The lesson a reader shows for a course language. `spanishByTopic` is the
 * map lessonsForPhase returns. English is returned unchanged for 'en', and
 * for a lesson with no Spanish entry at all.
 */
// Same inputs, same object: a reader re-rendering does not rebuild its pages.
const localizedCache = new WeakMap();

export function lessonForCourseLang(enLesson, lang, spanishByTopic) {
  if (lang !== 'es' || !enLesson?.id) return enLesson;
  const entry = spanishByTopic?.[topicForLessonId(enLesson.id)];
  if (!entry || typeof entry !== 'object') return enLesson;
  let byEntry = localizedCache.get(enLesson);
  if (!byEntry) localizedCache.set(enLesson, byEntry = new WeakMap());
  if (!byEntry.has(entry)) {
    byEntry.set(entry, overlayLesson(enLesson, entry.lesson || {}, {
      reader: entry.reader,
      readerLayout: lessonReaderLayout(enLesson),
    }));
  }
  return byEntry.get(entry);
}
