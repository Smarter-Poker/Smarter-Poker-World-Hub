#!/usr/bin/env node
// Writes the Poker Academy voice manifests, public/academy/voice/<group>.json
// for phase-1 .. phase-5 and course-2, from the spoken text of every reader
// page (src/lib/academy/narrationScript.mjs). Each manifest maps
// lessons[authoredKey][pageIndex] to the content hash of the English and
// Spanish recordings; Course 2 has no Spanish edition, so it lists en only.
// The audio itself is rendered and uploaded by .github/workflows/academy-voice.yml.
//
//   node scripts/academy-voice/exportNarrationManifest.mjs           write
//   node scripts/academy-voice/exportNarrationManifest.mjs --check   exit 1 if out of date
//   node scripts/academy-voice/exportNarrationManifest.mjs --jobs FILE
//        also write every recording as JSON lines { hash, lang, text, words }
//
// It also writes phrases.json: the glossary terms, the First Night dealer
// callouts and the Play Within Your Limits pages, so those buttons play the same recorded voice (narrationScript.mjs
// PHRASE_KINDS).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_LESSON_CONTENT } from '../../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSON_CONTENT } from '../../src/content/academy/course2/course2Lessons.mjs';
import { buildLessonReaderPages } from '../../src/components/training/academy/lessonReaderPages.mjs';
import { createSpanishLoader, lessonForCourseLang } from '../../src/content/academy/es/loadSpanish.mjs';
import {
  NARRATION_BASE, NARRATION_GROUPS, PHRASE_GROUP, narrationGroupFor, narrationHash, narrationKeyForPage, narrationTextForPage,
  phraseKey, speakable,
} from '../../src/lib/academy/narrationScript.mjs';
import { ACADEMY_LINGO } from '../../src/content/academy/lingo.js';
import { BILINGUAL_LINGO_MAP } from '../../src/content/academy/lingoBilingual.js';
import { DEALER_SHOT_CLOCK_CALLOUTS } from '../../src/content/academy/dealerCallouts.mjs';
import { PLAY_LIMITS_PAGES, playLimitsPageNarration } from '../../src/content/academy/playWithinLimits.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const VOICE_MANIFEST_DIR = path.join(ROOT, 'public/academy/voice');
export const DEFAULT_TIMINGS_FILE = path.join(ROOT, 'scripts/academy-voice/voiceTimings.json');
// measureLiveVoiceTimings owns the English index. Keep exact Spanish render
// timings independent so a new English measurement cannot erase them.
export const SPANISH_TIMINGS_FILE = path.join(ROOT, 'scripts/academy-voice/voiceTimings.es.json');

async function spanishCourse1(course1) {
  const loader = createSpanishLoader();
  const byTopic = {};
  for (const phase of [1, 2, 3, 4, 5]) Object.assign(byTopic, await loader.lessonsForPhase('phase-' + phase));
  return new Map(course1.map((lesson) => [lesson.id, lessonForCourseLang(lesson, 'es', byTopic)]));
}

/**
 * Every recording the reader can ask for: one entry per lesson page and
 * language, with its manifest position, spoken text and hash.
 */
export async function buildNarrationCatalog() {
  const course1 = Object.values(ALL_LESSON_CONTENT);
  const course2 = Object.values(COURSE2_LESSON_CONTENT);
  const spanish = await spanishCourse1(course1);
  const entries = [];
  const add = (lesson, lang) => {
    buildLessonReaderPages(lesson).forEach((page, pageIndex) => {
      const { key } = narrationKeyForPage(lesson.id, pageIndex);
      const text = narrationTextForPage(page, { lang });
      if (!key || !text) throw new Error(`No narration for ${lesson.id} page ${pageIndex} (${lang})`);
      entries.push({ group: narrationGroupFor(lesson.id), lessonId: lesson.id, key, pageIndex, lang, text, hash: narrationHash(text, lang) });
    });
  };
  for (const lesson of course1) {
    add(lesson, 'en');
    add(spanish.get(lesson.id), 'es');
  }
  for (const lesson of course2) add(lesson, 'en');
  return entries;
}

/**
 * The short recordings outside the reader pages: every glossary term with its
 * definition, the term alone, its Spanish name, and every dealer callout.
 */
export function buildPhraseCatalog() {
  const entries = [];
  const add = (kind, id, raw, lang) => {
    const key = phraseKey(kind, id);
    const text = speakable(raw, lang);
    if (!key || !text) throw new Error(`No phrase for ${kind} ${id} (${lang})`);
    entries.push({ group: PHRASE_GROUP, key, lang, text, hash: narrationHash(text, lang) });
  };
  for (const item of ACADEMY_LINGO) {
    add('lingo', item.slug, item.term + '. ' + item.shortDef, 'en');
    add('lingo-term', item.slug, item.term, 'en');
    const es = BILINGUAL_LINGO_MAP[item.slug]?.es?.label;
    if (es) add('lingo-es', item.slug, es, 'es');
  }
  for (const callout of DEALER_SHOT_CLOCK_CALLOUTS) add('dealer', callout.id, callout.callout, 'en');
  for (const page of PLAY_LIMITS_PAGES) add('limits', page.id, playLimitsPageNarration(page), 'en');
  return entries;
}

/** phrases.json, keyed by file name, as its exact bytes. */
export function phraseManifestFile(entries) {
  const phrases = {};
  for (const entry of entries) (phrases[entry.key] ||= {})[entry.lang] = entry.hash;
  const sorted = {};
  for (const key of Object.keys(phrases).sort()) sorted[key] = phrases[key];
  return { [PHRASE_GROUP + '.json']: JSON.stringify({ group: PHRASE_GROUP, base: NARRATION_BASE, phrases: sorted }) + '\n' };
}

/**
 * Validate a sentence timings array: non-empty list of monotonic integer
 * millisecond [startMs, endMs] spans with 0 <= startMs < endMs.
 */
export function normalizeSentenceTimings(spans) {
  if (!Array.isArray(spans) || !spans.length) return null;
  const normalized = [];
  let prevEnd = 0;
  for (let i = 0; i < spans.length; i++) {
    const pair = spans[i];
    if (!Array.isArray(pair) || pair.length !== 2) return null;
    const startMs = Math.round(Number(pair[0]));
    const endMs = Math.round(Number(pair[1]));
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
    if (startMs < 0 || endMs <= startMs) return null;
    if (i > 0 && startMs < prevEnd) return null;
    normalized.push([startMs, endMs]);
    prevEnd = endMs;
  }
  return normalized;
}

const TIMING_HASH = /^[0-9a-f]{8,128}$/;

/**
 * Load sentence timing metadata from either a combined JSON file
 * ({ "<hash>": [[startMs, endMs], ...] } or renderNarration --stats JSON)
 * or an output directory containing timings.json and/or <lang>/<hash>.timings.json.
 */
export function loadTimingsMetadata(timingsPath) {
  if (!timingsPath || !fs.existsSync(timingsPath)) return {};
  const map = {};
  const record = (hash, spans) => {
    if (typeof hash !== 'string' || !TIMING_HASH.test(hash)) return;
    const clean = normalizeSentenceTimings(spans);
    if (clean) map[hash] = clean;
  };
  const readJsonFile = (filePath) => {
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    if (typeof parsed.hash === 'string' && Array.isArray(parsed.sentences)) {
      record(parsed.hash, parsed.sentences);
      return;
    }
    if (Array.isArray(parsed.files)) {
      for (const item of parsed.files) {
        if (item && typeof item.hash === 'string' && Array.isArray(item.timings)) {
          record(item.hash, item.timings);
        }
      }
      return;
    }
    for (const [hash, spans] of Object.entries(parsed)) record(hash, spans);
  };
  const stat = fs.statSync(timingsPath);
  if (stat.isFile()) {
    readJsonFile(timingsPath);
    return map;
  }
  if (stat.isDirectory()) {
    const combined = path.join(timingsPath, 'timings.json');
    if (fs.existsSync(combined) && fs.statSync(combined).isFile()) readJsonFile(combined);
    for (const lang of ['en', 'es']) {
      const langDir = path.join(timingsPath, lang);
      if (!fs.existsSync(langDir) || !fs.statSync(langDir).isDirectory()) continue;
      for (const name of fs.readdirSync(langDir).sort()) {
        if (name.endsWith('.timings.json')) readJsonFile(path.join(langDir, name));
      }
    }
  }
  return map;
}

function resolveTimingsOption(timings) {
  if (timings !== undefined) return timings;
  if (!fs.existsSync(DEFAULT_TIMINGS_FILE) && !fs.existsSync(SPANISH_TIMINGS_FILE)) return null;
  return { ...loadTimingsMetadata(DEFAULT_TIMINGS_FILE), ...loadTimingsMetadata(SPANISH_TIMINGS_FILE) };
}

/** Every manifest file (the six lesson groups and phrases.json) and every recording behind them. */
export async function buildAllNarration({ timings } = {}) {
  const pages = await buildNarrationCatalog();
  const phrases = buildPhraseCatalog();
  const resolvedTimings = resolveTimingsOption(timings);
  return { pages, phrases, files: { ...manifestFiles(pages, { timings: resolvedTimings }), ...phraseManifestFile(phrases) }, recordings: uniqueRecordings([...pages, ...phrases]) };
}

/** The six manifest files, keyed by file name, as their exact bytes. */
export function manifestFiles(entries, { timings } = {}) {
  const resolvedTimings = resolveTimingsOption(timings);
  const groups = Object.fromEntries(NARRATION_GROUPS.map((group) => [group, {}]));
  const groupHashes = Object.fromEntries(NARRATION_GROUPS.map((group) => [group, new Set()]));
  for (const entry of entries) {
    const lessons = groups[entry.group];
    if (!lessons) throw new Error('Unknown narration group for ' + entry.lessonId);
    const pages = (lessons[entry.key] ||= {});
    (pages[String(entry.pageIndex)] ||= {})[entry.lang] = entry.hash;
    groupHashes[entry.group].add(entry.hash);
  }
  const hasTimingsMap = resolvedTimings && typeof resolvedTimings === 'object' && !Array.isArray(resolvedTimings);
  const files = {};
  for (const group of NARRATION_GROUPS) {
    const lessons = {};
    for (const key of Object.keys(groups[group]).sort()) {
      const pages = groups[group][key];
      lessons[key] = {};
      for (const index of Object.keys(pages).sort((a, b) => Number(a) - Number(b))) {
        const langs = pages[index];
        lessons[key][index] = Object.fromEntries(['en', 'es'].filter((lang) => langs[lang]).map((lang) => [lang, langs[lang]]));
      }
    }
    const payload = { group, base: NARRATION_BASE, lessons };
    if (hasTimingsMap) {
      const groupTimings = {};
      for (const hash of [...groupHashes[group]].sort()) {
        const clean = normalizeSentenceTimings(resolvedTimings[hash]);
        if (clean) groupTimings[hash] = clean;
      }
      if (Object.keys(groupTimings).length > 0) payload.timings = groupTimings;
    }
    files[group + '.json'] = JSON.stringify(payload) + '\n';
  }
  return files;
}

/** Unique recordings ({ hash, lang, text, words }), in a stable order. */
export function uniqueRecordings(entries) {
  const seen = new Map();
  for (const { hash, lang, text } of entries) if (!seen.has(hash)) seen.set(hash, { hash, lang, text, words: text.split(/\s+/).length });
  return [...seen.values()].sort((a, b) => (a.lang + a.hash).localeCompare(b.lang + b.hash));
}

export function staleManifests(files, dir = VOICE_MANIFEST_DIR) {
  const stale = [];
  const existing = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  for (const name of existing) if (!files[name]) stale.push('extra ' + name);
  for (const [name, body] of Object.entries(files)) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== body) stale.push(name);
  }
  return stale;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const timingsAt = args.indexOf('--timings');
  let timings;
  if (timingsAt !== -1) {
    const timingsPath = args[timingsAt + 1];
    if (!timingsPath) { console.error('--timings needs a file or directory path'); process.exit(2); }
    timings = loadTimingsMetadata(timingsPath);
  }
  const { pages: entries, phrases, files, recordings } = await buildAllNarration({ timings });
  const jobsAt = args.indexOf('--jobs');
  if (jobsAt !== -1) {
    const out = args[jobsAt + 1];
    if (!out) { console.error('--jobs needs a file path'); process.exit(2); }
    fs.writeFileSync(out, recordings.map((recording) => JSON.stringify(recording)).join('\n') + '\n');
    console.log(`Wrote ${recordings.length} recordings to ${out}.`);
  }
  if (args.includes('--check')) {
    const stale = staleManifests(files);
    if (stale.length) {
      console.error('Academy voice manifests are out of date: ' + stale.join(', ') + '. Run node scripts/academy-voice/exportNarrationManifest.mjs');
      process.exit(1);
    }
    console.log(`Academy voice manifests are current (${entries.length} page recordings and ${phrases.length} phrases in ${Object.keys(files).length} files).`);
  } else if (jobsAt === -1) {
    fs.mkdirSync(VOICE_MANIFEST_DIR, { recursive: true });
    for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(VOICE_MANIFEST_DIR, name), body);
    console.log(`Wrote ${Object.keys(files).length} voice manifests (${entries.length} page recordings and ${phrases.length} phrases).`);
  }
}
