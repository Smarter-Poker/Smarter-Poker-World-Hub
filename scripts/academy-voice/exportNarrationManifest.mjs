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
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_LESSON_CONTENT } from '../../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSON_CONTENT } from '../../src/content/academy/course2/course2Lessons.mjs';
import { buildLessonReaderPages } from '../../src/components/training/academy/lessonReaderPages.mjs';
import { createSpanishLoader, lessonForCourseLang } from '../../src/content/academy/es/loadSpanish.mjs';
import {
  NARRATION_BASE, NARRATION_GROUPS, narrationGroupFor, narrationHash, narrationKeyForPage, narrationTextForPage,
} from '../../src/lib/academy/narrationScript.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const VOICE_MANIFEST_DIR = path.join(ROOT, 'public/academy/voice');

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

/** The six manifest files, keyed by file name, as their exact bytes. */
export function manifestFiles(entries) {
  const groups = Object.fromEntries(NARRATION_GROUPS.map((group) => [group, {}]));
  for (const entry of entries) {
    const lessons = groups[entry.group];
    if (!lessons) throw new Error('Unknown narration group for ' + entry.lessonId);
    const pages = (lessons[entry.key] ||= {});
    (pages[String(entry.pageIndex)] ||= {})[entry.lang] = entry.hash;
  }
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
    files[group + '.json'] = JSON.stringify({ group, base: NARRATION_BASE, lessons }) + '\n';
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
  const entries = await buildNarrationCatalog();
  const files = manifestFiles(entries);
  const args = process.argv.slice(2);
  const jobsAt = args.indexOf('--jobs');
  if (jobsAt !== -1) {
    const out = args[jobsAt + 1];
    if (!out) { console.error('--jobs needs a file path'); process.exit(2); }
    const recordings = uniqueRecordings(entries);
    fs.writeFileSync(out, recordings.map((recording) => JSON.stringify(recording)).join('\n') + '\n');
    console.log(`Wrote ${recordings.length} recordings to ${out}.`);
  }
  if (args.includes('--check')) {
    const stale = staleManifests(files);
    if (stale.length) {
      console.error('Academy voice manifests are out of date: ' + stale.join(', ') + '. Run node scripts/academy-voice/exportNarrationManifest.mjs');
      process.exit(1);
    }
    console.log(`Academy voice manifests are current (${entries.length} page recordings in ${Object.keys(files).length} groups).`);
  } else if (jobsAt === -1) {
    fs.mkdirSync(VOICE_MANIFEST_DIR, { recursive: true });
    for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(VOICE_MANIFEST_DIR, name), body);
    console.log(`Wrote ${Object.keys(files).length} voice manifests (${entries.length} page recordings).`);
  }
}
