/**
 * Poker Academy clip glossary audit.
 *
 * A narrated clip plays inside a lesson, so it must not say a poker word the
 * learner has not been taught by that lesson. This module applies the same
 * glossary matcher as __tests__/academy-lessons-teach-before-they-use.law.test.mjs
 * (ACADEMY_LINGO terms with any "(...)" part removed, aliases, capital
 * abbreviations matched case-sensitively, word-bounded) to every clip
 * transcript and compares it with what the course has taught by the clip's
 * first mapped lesson.
 *
 * "Taught by lesson L" means exactly what the lesson law means: the term's
 * slug is in the lingoSlugs of L or an earlier lesson, or the prose of L or an
 * earlier lesson defines it. A clip that defines a term in its own narration
 * ("Calling The Blind Is A Limp") counts as teaching it for that clip.
 *
 * Two clip sources are lesson-mapped:
 *   - src/content/academy/lessonVideos.json: each clip lists the topics of its
 *     lessons (lessonRegistry.mjs) and plays in their worked examples; the
 *     topics resolve to slot ids through lessonVideoLessons.mjs, so a
 *     reordered lesson keeps its clip.
 *   - public/academy/foundations/*.vtt: the card clips wired into lesson pages
 *     by a section's clips[] (and lesson 1's reader pages); their words are the
 *     English captions.
 *
 * CLI: node scripts/academy-video/clipGlossary.mjs  prints every violation.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { ALL_LESSONS } from '../../src/content/academy/curriculum.js';
import { getLessonContent, ALL_LESSON_CONTENT } from '../../src/content/academy/lessonsIndex.js';
import { ACADEMY_LINGO } from '../../src/content/academy/lingo.js';
import { buildLessonReaderPages } from '../../src/components/training/academy/lessonReaderPages.mjs';
import { withClipLessonIds } from '../../src/content/academy/lessonVideoLessons.mjs';

const ROOT = new URL('../../', import.meta.url);

// Same exceptions as the lesson law: ordinary English, not the poker word.
const EVERYDAY_ENGLISH = Object.freeze([
  /\b(?:your|my|their|his|her|whose) turn\b/gi,
  /\brock, paper, scissors\b/gi,
]);

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildPhrases() {
  const phrases = [];
  const seen = new Set();
  const add = (phrase, item, caseSensitive) => {
    const clean = String(phrase || '').trim();
    if (!clean) return;
    const key = `${caseSensitive ? 'cs' : 'ci'}:${caseSensitive ? clean : clean.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    phrases.push({ phrase: clean, slug: item.slug, caseSensitive });
  };
  const isAbbrev = (s) => /^[A-Z0-9-]{2,}$/.test(s) && /[A-Z]/.test(s);
  for (const item of ACADEMY_LINGO) {
    if (!item?.term || !item?.slug) continue;
    const base = item.term.replace(/\s*\([^)]*\)/g, '').trim();
    const candidates = base.includes('/') || base.includes('&') ? [] : [base];
    for (const m of item.term.matchAll(/\(([^)]*)\)/g)) {
      for (const part of m[1].split('/').map((p) => p.trim())) {
        if (isAbbrev(part)) candidates.push(part);
      }
    }
    for (const part of base.split('/').map((p) => p.trim())) {
      if (isAbbrev(part)) candidates.push(part);
    }
    for (const raw of [...candidates, ...(item.aliases || [])]) {
      const clean = raw.trim();
      if (isAbbrev(clean) && clean.length < 4) add(clean, item, true);
      else if (clean.length >= 4 || /^[a-z]+$/i.test(clean)) add(clean, item, false);
    }
  }
  return phrases.map((p) => ({
    ...p,
    regex: new RegExp(`(?<![A-Za-z0-9-])${escapeRegex(p.phrase)}(?![A-Za-z0-9-])`, p.caseSensitive ? 'g' : 'gi'),
  }));
}

export const PHRASES = buildPhrases();

const Q = '["“”’\')]?';
export function definitionRegexes(p) {
  const t = escapeRegex(p.phrase);
  const flags = p.caseSensitive ? '' : 'i';
  const b = (s) => `(?<![A-Za-z0-9-])${s}(?![A-Za-z0-9-])`;
  return [
    new RegExp(`${b(t)}${Q}\\s*(?:means|meaning|refers to|stands for|is short for)\\b`, flags),
    new RegExp(`${b(t)}${Q}\\s*:`, flags),
    new RegExp(`${b(t)}s?${Q}\\s+(?:is|are)\\s+(?:a|an|the|any|when|what|how|one|two|your|every|each|just)\\b`, flags),
    new RegExp(`${b(t)}${Q},\\s*(?:which|meaning)\\b`, flags),
    new RegExp(`${b(t)}${Q}\\s*\\((?![so]\\))`, flags),
    new RegExp(`\\(\\s*(?:the\\s+|a\\s+|an\\s+)?["“]?${t}["”]?\\s*\\)`, flags),
    new RegExp(`\\b(?:called|known as|named|nicknamed|written)\\s+(?:a\\s+|an\\s+|the\\s+)?["“]?${b(t)}`, flags),
  ];
}

function blankEveryday(text) {
  let out = text;
  for (const re of EVERYDAY_ENGLISH) out = out.replace(re, (m) => ' '.repeat(m.length));
  return out;
}

function proseOf(content) {
  const out = [];
  const push = (v) => { if (typeof v === 'string' && v.trim()) out.push(blankEveryday(v)); };
  push(content.summary);
  push(content.workedExample);
  for (const s of content.sections || []) {
    (s.paragraphs || []).forEach(push);
    (s.bullets || []).forEach(push);
  }
  (content.keyTakeaways || []).forEach(push);
  if (content.mythBuster) { push(content.mythBuster.myth); push(content.mythBuster.truth); }
  push(content.beginnerTrap);
  push(content.proTip);
  if (content.quickCheck) {
    push(content.quickCheck.prompt);
    (content.quickCheck.options || []).forEach(push);
    push(content.quickCheck.feedback);
  }
  return out;
}

export const LESSON_ORDER = ALL_LESSONS.map((m) => m.id);

/** lessonId -> Set of glossary slugs taught by the end of that lesson. */
export function taughtThroughEachLesson() {
  const taught = new Set();
  const byLesson = new Map();
  for (const id of LESSON_ORDER) {
    const content = getLessonContent(id);
    for (const s of content?.lingoSlugs || []) taught.add(s);
    for (const text of proseOf(content || {})) {
      for (const p of PHRASES) {
        if (definitionRegexes(p).some((re) => re.test(text))) taught.add(p.slug);
      }
    }
    byLesson.set(id, new Set(taught));
  }
  return byLesson;
}

/** Glossary slugs a text uses, and the slugs it defines itself. */
export function termsIn(text) {
  const clean = blankEveryday(text);
  const used = new Map();
  const defined = new Set();
  for (const p of PHRASES) {
    p.regex.lastIndex = 0;
    if (p.regex.test(clean) && !used.has(p.slug)) used.set(p.slug, p.phrase);
    if (definitionRegexes(p).some((re) => re.test(clean))) defined.add(p.slug);
  }
  return { used, defined };
}

function readJson(rel) {
  return JSON.parse(readFileSync(new URL(rel, ROOT), 'utf8'));
}

/** lessonVideos.json with each clip's topics resolved to `lessons` slot ids. */
export function publishedLessonClips() {
  return withClipLessonIds(readJson('src/content/academy/lessonVideos.json'));
}

/** reshootScripts.json with each script's topics resolved to `lessons` slot ids. */
export function reshootScripts() {
  return withClipLessonIds(readJson('scripts/academy-video/reshootScripts.json'));
}

function vttWords(rel) {
  const text = readFileSync(new URL(rel, ROOT), 'utf8');
  return text.trim().split(/\r?\n\s*\r?\n/).slice(1)
    .map((block) => block.split(/\r?\n/).slice(1).join(' ').trim()).join(' ');
}

/** Every lesson-mapped clip: { source, slug, lessons (curriculum order), text }. */
export function lessonMappedClips() {
  const clips = [];
  for (const clip of publishedLessonClips()) {
    clips.push({ source: 'lessonVideos', slug: clip.slug, lessons: sortLessons(clip.lessons), text: clip.transcript.join(' ') });
  }
  const foundationLessons = new Map();
  for (const id of LESSON_ORDER) {
    const content = ALL_LESSON_CONTENT[id];
    if (!content) continue;
    const ids = new Set();
    for (const page of buildLessonReaderPages(content)) if (page.videoId) ids.add(page.videoId);
    for (const s of content.sections || []) for (const c of s.clips || []) if (c.videoId) ids.add(c.videoId);
    for (const v of ids) {
      if (!foundationLessons.has(v)) foundationLessons.set(v, []);
      foundationLessons.get(v).push(id);
    }
  }
  const dir = new URL('public/academy/foundations/', ROOT);
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.vtt') && !n.endsWith('.es.vtt')).sort()) {
    const slug = name.slice(0, -4);
    clips.push({
      source: 'foundations',
      slug: `foundations/${slug}`,
      lessons: sortLessons(foundationLessons.get(slug) || []),
      text: vttWords(`public/academy/foundations/${name}`),
    });
  }
  return clips;
}

function sortLessons(ids) {
  return [...ids].sort((a, b) => LESSON_ORDER.indexOf(a) - LESSON_ORDER.indexOf(b));
}

/**
 * slug -> [{ slug: glossarySlug, phrase }] for every term a clip says that the
 * course has not taught by the clip's FIRST mapped lesson (the earliest place a
 * learner can press play) and that the clip does not define itself.
 */
export function clipGlossaryViolations() {
  const taught = taughtThroughEachLesson();
  const out = {};
  for (const clip of lessonMappedClips()) {
    if (!clip.lessons.length) continue;
    const known = taught.get(clip.lessons[0]) || new Set();
    const { used, defined } = termsIn(clip.text);
    const missing = [];
    for (const [slug, phrase] of used) {
      if (known.has(slug) || defined.has(slug)) continue;
      missing.push({ slug, phrase });
    }
    if (missing.length) out[clip.slug] = missing.sort((a, b) => a.slug.localeCompare(b.slug));
  }
  return out;
}

/** Where the course first teaches a glossary slug (lesson id), or null. */
export function firstTaughtLesson(slug) {
  const taught = taughtThroughEachLesson();
  for (const id of LESSON_ORDER) if (taught.get(id).has(slug)) return id;
  return null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const taught = taughtThroughEachLesson();
  const first = (slug) => LESSON_ORDER.find((id) => taught.get(id).has(slug)) || 'never';
  const violations = clipGlossaryViolations();
  const clips = new Map(lessonMappedClips().map((c) => [c.slug, c]));
  let n = 0;
  for (const [slug, list] of Object.entries(violations)) {
    n += list.length;
    const clip = clips.get(slug);
    console.log(`${slug} (first lesson ${clip.lessons[0]}): ${list.map((v) => `${v.slug} "${v.phrase}" taught ${first(v.slug)}`).join('; ')}`);
  }
  console.log(`TOTAL ${n} terms in ${Object.keys(violations).length} clips`);
}
