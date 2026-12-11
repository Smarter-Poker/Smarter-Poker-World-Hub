/**
 * SPANISH POKER ACADEMY: string overlay
 * ===========================================================================
 * Pure functions. Each takes an English object (a lesson, a graded question,
 * a practice sequence) and its Spanish entry from the es/*.es.mjs files, and
 * returns a copy with every translatable string replaced.
 *
 * Rules every function here keeps:
 *   - The English object is the structure. Keys, array lengths, order,
 *     numbers, booleans, card codes, ids, hrefs, seats and answer keys come
 *     from English and are never read from the Spanish entry.
 *   - A Spanish string replaces an English string only when it is a
 *     non-blank string. Anything missing falls back to English for that one
 *     string, so a learner never sees a blank.
 *   - The input objects are never mutated.
 * ===========================================================================
 */

// Keys whose string values are data, not prose. Never translated.
const DATA_KEYS = new Set([
  'id', 'lingoSlugs', 'href', 'videoId', 'seats', 'active', 'hero', 'board',
  'villain', 'heroCards', 'villainCards', 'highlight', 'heroPosition',
  'correctOptionId', 'versionId', 'category', 'conceptTag', 'reviewTopic',
  'reviewLessonId', 'type', 'lang',
]);

export const COURSE_LANGS = Object.freeze(['en', 'es']);

function usable(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Walks the English value and swaps in Spanish strings found at the same
 * path. `key` is the property name the value sits under (for data keys).
 */
export function overlayStrings(en, es, key = '') {
  if (DATA_KEYS.has(key)) return en;
  if (typeof en === 'string') return usable(es) ? es : en;
  if (Array.isArray(en)) {
    // `cards` arrays hold card codes or {rank, suit} objects: data.
    if (key === 'cards') return en;
    const list = Array.isArray(es) ? es : [];
    return en.map((item, index) => overlayStrings(item, list[index], ''));
  }
  if (isPlainObject(en)) {
    const source = isPlainObject(es) ? es : {};
    const out = {};
    for (const [childKey, value] of Object.entries(en)) {
      out[childKey] = overlayStrings(value, source[childKey], childKey);
    }
    return out;
  }
  return en;
}

// A narrated clip opens on the page whose authored block starts with
// `clip.at` (lessonReaderPages.mjs). Text changes with the language, so the
// clip is re-anchored to the Spanish block in the same position.
function reanchorClips(enSection, localizedSection) {
  if (!Array.isArray(enSection?.clips) || !enSection.clips.length) return localizedSection;
  const enBlocks = [...(enSection.paragraphs || []), ...(enSection.bullets || [])];
  const localBlocks = [...(localizedSection.paragraphs || []), ...(localizedSection.bullets || [])];
  const clips = enSection.clips.map((clip) => {
    const index = enBlocks.findIndex((text) => typeof text === 'string' && text.startsWith(clip.at));
    if (index < 0 || localBlocks[index] === enBlocks[index]) return { ...clip };
    return { ...clip, at: localBlocks[index] };
  });
  return { ...localizedSection, clips };
}

/**
 * A lesson in Spanish. `options.reader` carries the Spanish reader extras for
 * the topic (opening-page captions and situations, the card foundations), and
 * `options.readerLayout` the English page layout so the Spanish reader has the
 * same pages, in the same order, as the server's English reader authority.
 */
export function overlayLesson(enLesson, esEntry, options = {}) {
  if (!isPlainObject(enLesson)) return enLesson;
  if (!isPlainObject(esEntry) && !options.reader) return enLesson;
  const localized = overlayStrings(enLesson, isPlainObject(esEntry) ? esEntry : {});
  if (Array.isArray(enLesson.sections)) {
    localized.sections = localized.sections.map((section, index) => reanchorClips(enLesson.sections[index], section));
  }
  localized.lang = 'es';
  if (isPlainObject(options.reader)) localized.reader = options.reader;
  if (Array.isArray(options.readerLayout)) localized.readerLayout = options.readerLayout;
  return localized;
}

function optionLabel(esEntry, optionId) {
  const options = esEntry?.options;
  if (isPlainObject(options)) return options[optionId];
  return undefined;
}

/**
 * A question already sanitized for the learner (no answer key, no caption,
 * no explanation): only prompt and option labels change. Nothing is added,
 * so this can never leak more than the English sanitized question.
 */
export function localizeSanitizedQuestion(sanitized, esEntry) {
  if (!isPlainObject(sanitized) || !isPlainObject(esEntry)) return sanitized;
  return {
    ...sanitized,
    prompt: usable(esEntry.prompt) ? esEntry.prompt : sanitized.prompt,
    options: Array.isArray(sanitized.options)
      ? sanitized.options.map((option) => {
        const label = optionLabel(esEntry, option.id);
        return { ...option, label: usable(label) ? label : option.label };
      })
      : sanitized.options,
  };
}

/** One graded result (returned after grading) in Spanish. */
export function localizeGradedResult(result, esEntry) {
  if (!isPlainObject(result) || !isPlainObject(esEntry)) return result;
  const out = {
    ...result,
    prompt: usable(esEntry.prompt) ? esEntry.prompt : result.prompt,
    explanation: typeof result.explanation === 'string' && usable(esEntry.explanation)
      ? esEntry.explanation : result.explanation,
  };
  if (Array.isArray(result.options)) {
    out.options = result.options.map((option) => {
      const label = optionLabel(esEntry, option.id);
      return { ...option, label: usable(label) ? label : option.label };
    });
  }
  if (isPlainObject(result.visual) && typeof result.visual.caption === 'string') {
    out.visual = { ...result.visual, caption: usable(esEntry.caption) ? esEntry.caption : result.visual.caption };
  }
  return out;
}

/** A beginner practice sequence ({ title, rounds }) in Spanish. */
export function overlayPractice(enSequence, esSequence) {
  if (!isPlainObject(enSequence) || !isPlainObject(esSequence)) return enSequence;
  return overlayStrings(enSequence, esSequence);
}

export function normalizeCourseLang(value) {
  const lang = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return COURSE_LANGS.includes(lang) ? lang : null;
}

/** Sanitized questions for the learner in a course language. */
export function localizeSanitizedQuestions(questions, lang, spanishById) {
  if (lang !== 'es' || !isPlainObject(spanishById) || !Array.isArray(questions)) return questions;
  return questions.map((question) => localizeSanitizedQuestion(question, spanishById[question?.id]));
}

/**
 * A graded payload ({ results, ... }) in a course language. Only the copy
 * returned to the learner changes; the stored attempt keeps the English text.
 */
export function localizeGradedPayload(graded, lang, spanishById) {
  if (lang !== 'es' || !isPlainObject(spanishById) || !isPlainObject(graded) || !Array.isArray(graded.results)) return graded;
  return { ...graded, results: graded.results.map((result) => localizeGradedResult(result, spanishById[result?.questionId])) };
}

/**
 * Swaps the text of questions already on screen for the text of the same
 * questions fetched in another language, matched by question id and version,
 * and options by option id. Order, ids and everything else stay as they are,
 * so a language switch never moves an answer or loses a selection.
 */
export function relabelQuestions(current, fetched) {
  if (!Array.isArray(current) || !Array.isArray(fetched)) return current;
  const byId = new Map(fetched.filter(isPlainObject).map((question) => [question.id, question]));
  return current.map((question) => {
    const next = byId.get(question?.id);
    if (!next || next.versionId !== question.versionId) return question;
    const labels = new Map((next.options || []).map((option) => [option.id, option.label]));
    return {
      ...question,
      prompt: usable(next.prompt) ? next.prompt : question.prompt,
      options: (question.options || []).map((option) => (
        usable(labels.get(option.id)) ? { ...option, label: labels.get(option.id) } : option
      )),
    };
  });
}
