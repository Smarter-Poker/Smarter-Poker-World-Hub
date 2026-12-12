/**
 * POKER ACADEMY LESSON VOICE: the recorded voice-over of every reader page.
 * ===========================================================================
 * Each lesson group (phase-1 .. phase-5, course-2) has a small same-origin
 * manifest, public/academy/voice/<group>.json:
 *
 *   { "group": "phase-1",
 *     "base": "https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/academy-voice",
 *     "lessons": { "<authored key>": { "<page index>": { "en": "<hash>", "es": "<hash>" } } } }
 *
 * The key is authoredKeyFor(lessonId) (Course 1 topic, Course 2 lesson id);
 * the page index is the index into buildLessonReaderPages(lesson), counting
 * every page kind. A page's audio is base + '/' + lang + '/' + hash + '.m4a',
 * an immutable AAC file on the public Supabase CDN.
 *
 * Every URL this module returns passes safeVoiceUrl: the exact contract
 * origin and folder, a language of en or es, and a hexadecimal hash. A
 * manifest that names anything else yields no URL, and the reader falls back
 * to the browser's speech synthesis.
 * ===========================================================================
 */

import { authoredKeyFor } from '../../content/academy/activities/authoredKey.mjs';
import { AUTHORED_ACTIVITY_INDEX } from '../../content/academy/activities/authoredActivityCards.mjs';

export const VOICE_BASE = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/academy-voice';
export const VOICE_ORIGIN = 'https://kuklfnapbkmacvwxktbh.supabase.co';
export const VOICE_PATH = '/storage/v1/object/public/academy-voice/';
export const VOICE_MANIFEST_PATH = '/academy/voice/';
export const VOICE_GROUPS = Object.freeze(['phase-1', 'phase-2', 'phase-3', 'phase-4', 'phase-5', 'course-2']);
export const VOICE_LANGS = Object.freeze(['en', 'es']);
export const VOICE_RATES = Object.freeze([0.75, 1, 1.25, 1.5]);
export const VOICE_PREFS_KEY = 'sp_academy_voice_v1';

const HASH = /^[0-9a-f]{8,128}$/;
const FILE = /^\/storage\/v1\/object\/public\/academy-voice\/(en|es)\/([0-9a-f]{8,128})\.m4a$/;

/** The voice group of a lesson: the activity index entry, else the lesson id's own phase or Course 2. */
export function voiceGroupForLesson(lessonId, index = AUTHORED_ACTIVITY_INDEX) {
  const id = String(lessonId || '');
  const key = authoredKeyFor(id);
  const listed = key && index ? index[key]?.group : null;
  if (listed && VOICE_GROUPS.includes(listed)) return listed;
  if (id.startsWith('lesson-c2-')) return 'course-2';
  const phase = /^lesson-([1-5])-/.exec(id);
  return phase ? 'phase-' + phase[1] : null;
}

/** The same-origin manifest file for a lesson's group, or null. */
export function voiceManifestUrl(lessonId) {
  const group = voiceGroupForLesson(lessonId);
  return group ? VOICE_MANIFEST_PATH + group + '.json' : null;
}

/** Course 1 is voiced in the lesson's language; Course 2 is English only. */
export function voiceLangFor(lessonId, lessonLang) {
  if (String(lessonId || '').startsWith('lesson-c2-')) return 'en';
  return lessonLang === 'es' ? 'es' : 'en';
}

/** The URL when it is exactly a contract voice file, otherwise null. */
export function safeVoiceUrl(value) {
  if (typeof value !== 'string' || !value.startsWith(VOICE_ORIGIN + VOICE_PATH)) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.origin !== VOICE_ORIGIN || url.username || url.password || url.search || url.hash) return null;
  if (url.href !== value || !FILE.test(url.pathname)) return null;
  return url.href;
}

/** A parsed manifest when it has the contract shape for its group, otherwise null. */
export function validVoiceManifest(data, group) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (group && data.group !== group) return null;
  if (data.base !== VOICE_BASE) return null;
  if (!data.lessons || typeof data.lessons !== 'object' || Array.isArray(data.lessons)) return null;
  if (data.timings !== undefined && (!data.timings || typeof data.timings !== 'object' || Array.isArray(data.timings))) return null;
  return data;
}

function validTimingSpans(raw) {
  if (!Array.isArray(raw) || !raw.length) return null;
  const spans = [];
  let prevEnd = 0;
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!Array.isArray(item) || item.length !== 2) return null;
    const startMs = item[0];
    const endMs = item[1];
    if (typeof startMs !== 'number' || typeof endMs !== 'number') return null;
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
    if (startMs < 0 || endMs <= startMs) return null;
    if (i > 0 && startMs < prevEnd) return null;
    spans.push([startMs, endMs]);
    prevEnd = endMs;
  }
  return spans;
}

/** The exact sentence [startMs, endMs] timestamps for one reader page in one language, or null. */
export function pageVoiceTimings(manifest, lessonId, pageIndex, lang) {
  if (!validVoiceManifest(manifest) || !VOICE_LANGS.includes(lang)) return null;
  if (lang !== voiceLangFor(lessonId, lang)) return null;
  const key = authoredKeyFor(lessonId);
  const index = Number(pageIndex);
  if (!key || !Number.isInteger(index) || index < 0) return null;
  const entry = manifest.lessons[key]?.[String(index)];
  const hash = entry && typeof entry === 'object' ? entry[lang] : null;
  if (typeof hash !== 'string' || !HASH.test(hash)) return null;
  const timingsMap = manifest.timings;
  if (!timingsMap || typeof timingsMap !== 'object' || Array.isArray(timingsMap)) return null;
  return validTimingSpans(timingsMap[hash]);
}

/** The voice file URL for one reader page in one language, or null. */
export function pageVoiceUrl(manifest, lessonId, pageIndex, lang) {
  if (!validVoiceManifest(manifest) || !VOICE_LANGS.includes(lang)) return null;
  if (lang !== voiceLangFor(lessonId, lang)) return null;
  const key = authoredKeyFor(lessonId);
  const index = Number(pageIndex);
  if (!key || !Number.isInteger(index) || index < 0) return null;
  const entry = manifest.lessons[key]?.[String(index)];
  const hash = entry && typeof entry === 'object' ? entry[lang] : null;
  if (typeof hash !== 'string' || !HASH.test(hash)) return null;
  return safeVoiceUrl(manifest.base + '/' + lang + '/' + hash + '.m4a');
}

/** Every voice file of the given lesson keys, in the given languages, sorted. */
export function voiceFilesFromManifest(manifest, keys, langs = VOICE_LANGS) {
  if (!validVoiceManifest(manifest)) return [];
  const files = new Set();
  for (const key of keys) {
    const pages = manifest.lessons[key];
    if (!pages || typeof pages !== 'object') continue;
    for (const entry of Object.values(pages)) {
      for (const lang of langs) {
        if (!VOICE_LANGS.includes(lang)) continue;
        if (String(key).startsWith('lesson-c2-') && lang !== 'en') continue;
        const hash = entry?.[lang];
        const url = typeof hash === 'string' && HASH.test(hash) ? safeVoiceUrl(manifest.base + '/' + lang + '/' + hash + '.m4a') : null;
        if (url) files.add(url);
      }
    }
  }
  return [...files].sort();
}

/**
 * The whole lesson read aloud, page by page: the recorded file of every
 * teaching page in reading order, with the page text for the speech fallback
 * when a page has no recording. `pages` is buildLessonReaderPages(lesson), so
 * each index is the manifest's page index.
 */
export function lessonVoiceQueue(manifest, lessonId, lessonLang, pages, textFor) {
  const lang = voiceLangFor(lessonId, lessonLang);
  const queue = [];
  (Array.isArray(pages) ? pages : []).forEach((page, index) => {
    if (page?.kind !== 'teaching') return;
    const url = manifest ? pageVoiceUrl(manifest, lessonId, index, lang) : null;
    const text = typeof textFor === 'function' ? String(textFor(page) || '') : '';
    if (url || text) queue.push({ pageIndex: index, url, text });
  });
  return queue;
}

export function clampVoiceRate(value) {
  const rate = Number(value);
  return VOICE_RATES.includes(rate) ? rate : 1;
}

/** The next speed in the cycle 0.75x, 1x, 1.25x, 1.5x. */
export function nextVoiceRate(value) {
  const index = VOICE_RATES.indexOf(clampVoiceRate(value));
  return VOICE_RATES[(index + 1) % VOICE_RATES.length];
}

function browserStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Saved voice preferences. Auto-read is on unless the learner turned it off. */
export function readVoicePrefs(storage = browserStorage()) {
  try {
    const saved = JSON.parse(storage?.getItem(VOICE_PREFS_KEY) || 'null');
    return { autoRead: saved?.autoRead !== false, rate: clampVoiceRate(saved?.rate ?? 1) };
  } catch {
    return { autoRead: true, rate: 1 };
  }
}

export function writeVoicePrefs(changes, storage = browserStorage()) {
  const next = { ...readVoicePrefs(storage), ...changes };
  next.rate = clampVoiceRate(next.rate);
  next.autoRead = next.autoRead !== false;
  try {
    storage?.setItem(VOICE_PREFS_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

const manifests = new Map();

/** The manifest already loaded for this URL (so a tap can start audio without waiting), or undefined. */
export function cachedVoiceManifest(url) {
  return manifests.get(url)?.value;
}

/** Load a group manifest once per page view. A failed load resolves null and is tried again next time. */
export function loadVoiceManifest(url, fetchFn = typeof fetch === 'function' ? fetch : null) {
  if (!url || !fetchFn) return Promise.resolve(null);
  const existing = manifests.get(url);
  if (existing) return existing.promise;
  const group = /\/academy\/voice\/((?:phase-[1-5]|course-2))\.json$/.exec(url)?.[1] || null;
  const record = { value: undefined, promise: null };
  record.promise = Promise.resolve()
    .then(() => fetchFn(url, { credentials: 'same-origin' }))
    .then((response) => (response && response.ok ? response.json() : null))
    .catch(() => null)
    .then((data) => {
      const manifest = group ? validVoiceManifest(data, group) : null;
      if (manifest) record.value = manifest;
      else manifests.delete(url);
      return manifest;
    });
  manifests.set(url, record);
  return record.promise;
}

export function resetVoiceManifestCache() {
  manifests.clear();
}
