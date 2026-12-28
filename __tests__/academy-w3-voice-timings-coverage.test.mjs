/**
 * POKER ACADEMY WAVE 3 (LANE W3-B): REAL ACOUSTIC EXACT VOICE TIMINGS COVERAGE
 * ===========================================================================
 * Proves:
 *   1. All six lesson voice manifests (phase-1..phase-5, course-2) embed real
 *      acoustic [startMs, endMs] sentence timings covering 100% of all 1,357
 *      English reader pages across Course 1 and Course 2.
 *   2. For every single English page across all six manifests,
 *      pageVoiceTimings(manifest, lessonId, pageIndex, 'en') returns non-null
 *      monotonic finite non-negative integer [startMs, endMs] spans whose
 *      length equals renderedSentences(narrationTextForPage(page, { lang: 'en' })).length.
 *   3. For every single English page, sentenceTimeline(sentences, lastEndMs / 1000 + 0.25, VOICE.pauses, spans)
 *      returns exact spans verbatim (start === spans[i][0] / 1000 and
 *      end === spans[i][1] / 1000) with zero character-count fallback.
 *   4. DEFAULT_TIMINGS_FILE (scripts/academy-voice/voiceTimings.json) is
 *      committed, deterministic (sorted keys), auto-loaded by
 *      exportNarrationManifest.mjs --check, while explicit { timings: null }
 *      still omits timings cleanly and academy-voice-live.mjs accepts every
 *      updated manifest.
 * ===========================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSON_CONTENT } from '../src/content/academy/course2/course2Lessons.mjs';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';
import { VOICE, narrationHash, narrationTextForPage } from '../src/lib/academy/narrationScript.mjs';
import {
  VOICE_GROUPS,
  pageVoiceTimings,
  validVoiceManifest,
  voiceGroupForLesson,
} from '../src/lib/academy/lessonVoice.mjs';
import { renderedSentences, sentenceTimeline } from '../src/lib/academy/readAlong.mjs';
import {
  DEFAULT_TIMINGS_FILE,
  SPANISH_TIMINGS_FILE,
  buildAllNarration,
  buildNarrationCatalog,
  manifestFiles,
} from '../scripts/academy-voice/exportNarrationManifest.mjs';
import { voiceRequestsFromManifest } from '../scripts/ci/academy-voice-live.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

test('all six lesson manifests embed exact monotonic acoustic timings for 100% of all 1,357 English pages', () => {
  const manifests = Object.fromEntries(
    VOICE_GROUPS.map((group) => [group, readJson(`public/academy/voice/${group}.json`)]),
  );

  for (const [group, manifest] of Object.entries(manifests)) {
    assert.ok(validVoiceManifest(manifest, group), `${group}.json passes validVoiceManifest`);
    assert.ok(manifest.timings && typeof manifest.timings === 'object' && !Array.isArray(manifest.timings),
      `${group}.json embeds top-level timings map`);
    const timingKeys = Object.keys(manifest.timings);
    assert.ok(timingKeys.length > 0, `${group}.json has non-empty timings`);
    assert.deepEqual([...timingKeys].sort(), timingKeys, `${group}.json timings keys are sorted`);
    const requests = voiceRequestsFromManifest(group, manifest);
    assert.ok(Array.isArray(requests) && requests.length > 0, `${group}.json passes voiceRequestsFromManifest`);
  }

  const allLessons = [
    ...Object.values(ALL_LESSON_CONTENT),
    ...Object.values(COURSE2_LESSON_CONTENT),
  ];

  let totalEnglishPages = 0;
  let totalTeachingPages = 0;
  let totalSentencesVerified = 0;
  const seenHashes = new Set();

  for (const lesson of allLessons) {
    const group = voiceGroupForLesson(lesson.id);
    assert.ok(group && manifests[group], `${lesson.id} resolves to a valid voice group`);
    const manifest = manifests[group];
    const pages = buildLessonReaderPages(lesson);

    pages.forEach((page, pageIndex) => {
      totalEnglishPages += 1;
      if (page?.kind === 'teaching') totalTeachingPages += 1;

      const spoken = narrationTextForPage(page, { lang: 'en' });
      const hash = narrationHash(spoken, 'en');
      seenHashes.add(hash);

      const sentences = renderedSentences(spoken);
      assert.ok(sentences.length > 0, `${lesson.id} page ${pageIndex} has spoken sentences`);

      const spans = pageVoiceTimings(manifest, lesson.id, pageIndex, 'en');
      assert.ok(Array.isArray(spans), `${lesson.id} page ${pageIndex} (${group}) has non-null pageVoiceTimings`);
      assert.equal(spans.length, sentences.length,
        `${lesson.id} page ${pageIndex}: timing span count (${spans.length}) must match renderedSentences (${sentences.length})`);

      let prevEnd = 0;
      for (let i = 0; i < spans.length; i++) {
        const pair = spans[i];
        assert.ok(Array.isArray(pair) && pair.length === 2, `${lesson.id} page ${pageIndex} span ${i} is a pair`);
        const [startMs, endMs] = pair;
        assert.ok(Number.isInteger(startMs) && Number.isInteger(endMs),
          `${lesson.id} page ${pageIndex} span ${i} uses integer ms: ${JSON.stringify(pair)}`);
        assert.ok(Number.isFinite(startMs) && Number.isFinite(endMs),
          `${lesson.id} page ${pageIndex} span ${i} is finite`);
        assert.ok(startMs >= 0 && endMs > startMs,
          `${lesson.id} page ${pageIndex} span ${i} satisfies 0 <= startMs < endMs: ${JSON.stringify(pair)}`);
        if (i > 0) {
          assert.ok(startMs >= prevEnd,
            `${lesson.id} page ${pageIndex} span ${i} is monotonic (${startMs} >= ${prevEnd})`);
        }
        prevEnd = endMs;
      }

      const lastEndMs = spans[spans.length - 1][1];
      const timeline = sentenceTimeline(sentences, lastEndMs / 1000 + 0.25, VOICE.pauses, spans);
      assert.ok(Array.isArray(timeline) && timeline.length === sentences.length,
        `${lesson.id} page ${pageIndex}: sentenceTimeline accepts exact spans`);
      for (let i = 0; i < spans.length; i++) {
        assert.equal(timeline[i].start, spans[i][0] / 1000,
          `${lesson.id} page ${pageIndex} sentence ${i} start matches exact span verbatim`);
        assert.equal(timeline[i].end, spans[i][1] / 1000,
          `${lesson.id} page ${pageIndex} sentence ${i} end matches exact span verbatim`);
      }

      totalSentencesVerified += sentences.length;
    });
  }

  assert.equal(totalEnglishPages, 1357, 'covers all 1,357 English pages across phase-1..5 and course-2');
  assert.equal(seenHashes.size, 1357, 'all 1,357 English pages have unique content hashes');
  assert.ok(totalTeachingPages > 900, `covers every English teaching page (${totalTeachingPages})`);
  assert.ok(totalSentencesVerified > 5000, `verified exact spans across all sentences (${totalSentencesVerified})`);
});

test('DEFAULT_TIMINGS_FILE is canonical, auto-loaded by exportNarrationManifest --check, and honors explicit timings: null', async () => {
  assert.ok(fs.existsSync(DEFAULT_TIMINGS_FILE), 'scripts/academy-voice/voiceTimings.json exists');
  const raw = fs.readFileSync(DEFAULT_TIMINGS_FILE, 'utf8');
  const parsed = JSON.parse(raw);
  const keys = Object.keys(parsed);
  assert.equal(keys.length, 1357, 'voiceTimings.json holds all 1,357 English page hashes');
  assert.deepEqual([...keys].sort(), keys, 'voiceTimings.json keys are deterministically sorted');
  assert.equal(raw, JSON.stringify(parsed) + '\n', 'voiceTimings.json is compact canonical JSON');

  // exportNarrationManifest.mjs --check auto-loads DEFAULT_TIMINGS_FILE without --timings
  execFileSync(process.execPath, ['scripts/academy-voice/exportNarrationManifest.mjs', '--check'], {
    cwd: ROOT,
    stdio: 'pipe',
  });

  // Explicit { timings: null } still omits timings cleanly while default auto-loads them
  const catalog = await buildNarrationCatalog();
  const withoutExplicit = JSON.parse(manifestFiles(catalog, { timings: null })['phase-1.json']);
  assert.equal(Object.hasOwn(withoutExplicit, 'timings'), false, 'explicit timings: null omits timings');

  const { files: defaultBuilt } = await buildAllNarration();
  const phase1Default = JSON.parse(defaultBuilt['phase-1.json']);
  assert.ok(phase1Default.timings && Object.keys(phase1Default.timings).length > 0,
    'buildAllNarration() auto-loads DEFAULT_TIMINGS_FILE');

  const { files: nullBuilt } = await buildAllNarration({ timings: null });
  const phase1Null = JSON.parse(nullBuilt['phase-1.json']);
  assert.equal(Object.hasOwn(phase1Null, 'timings'), false,
    'buildAllNarration({ timings: null }) explicitly omits timings');
});

test('Spanish render timings stay attached to their exact page and survive the default export', async () => {
  const raw = fs.readFileSync(SPANISH_TIMINGS_FILE, 'utf8');
  const spanish = JSON.parse(raw);
  const keys = Object.keys(spanish);
  assert.deepEqual(keys, [...keys].sort());
  assert.equal(raw, JSON.stringify(spanish) + '\n');
  assert.ok(keys.length >= 28, 'all corrected Spanish recordings retain their sentence timings');
  const { pages, files } = await buildAllNarration();
  const manifests = Object.fromEntries(VOICE_GROUPS.map(group => [group, JSON.parse(files[group + '.json'])]));
  const verified = new Set();
  for (const { lang, hash, group, lessonId, pageIndex, text } of pages) {
    if (lang !== 'es' || !Object.hasOwn(spanish, hash)) continue;
    const spans = pageVoiceTimings(manifests[group], lessonId, pageIndex, lang);
    assert.deepEqual(spans, spanish[hash]);
    const sentences = renderedSentences(text);
    assert.equal(sentences.length, spans.length);
    const timeline = sentenceTimeline(sentences, spans.at(-1)[1] / 1000 + 0.25, VOICE.pauses, spans);
    assert.deepEqual(timeline.map(({ start, end }) => [start, end]), spans.map(([a, b]) => [a / 1000, b / 1000]));
    verified.add(hash);
  }
  assert.deepEqual(verified, new Set(keys), 'no stale or orphaned Spanish timings');
});
