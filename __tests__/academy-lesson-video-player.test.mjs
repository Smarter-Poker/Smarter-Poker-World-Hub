/**
 * POKER ACADEMY LESSON VIDEO PLAYER, COURSE 2 DEMONSTRATIONS AND OFFLINE VIDEO
 * ===========================================================================
 * Contracts for lane B of the Poker Academy finish:
 *   1. URL safeguards: only same-origin Academy media folders or the
 *      configured Academy clips CDN can load.
 *   2. Captions follow the course language, and a caption retry reloads the
 *      track for that language.
 *   3. Muted autoplay never starts over narration; a blocked play is shown.
 *   4. The media coordinator keeps narration and video from overlapping and
 *      points the Media Session at whichever medium is playing.
 *   5. The twenty Course 2 demonstrations: every mapped file exists, both
 *      caption languages and the transcript agree, the figures match the
 *      lessons, and each MP4 is a faststart H.264 file that decodes.
 *   6. Offline chapters list every lesson video, poster, caption and
 *      transcript, and the worker answers byte ranges from the saved files.
 * ===========================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import {
  ACADEMY_MEDIA_PREFIXES,
  autoplayDecision,
  captionLanguageFor,
  captionRetryTrack,
  clampPlaybackRate,
  foundationClipMedia,
  mediaTitle,
  parseVtt,
  playRejection,
  playerCopy,
  safeAcademyMediaUrl,
  sanitizeLessonMedia,
  selectCaptionTrack,
  transcriptFromCues,
  transcriptFromJson,
} from '../src/lib/academy/lessonVideoPlayer.mjs';
import { createMediaCoordinator, pickMediaSessionOwner } from '../src/lib/academy/academyMediaCoordinator.mjs';
import { COURSE2_DEMOS, course2DemoFiles, course2DemoForLesson, course2DemoMedia } from '../src/content/academy/course2/course2Demos.mjs';
import { COURSE2_DEMO_REVISIONS } from '../src/content/academy/course2/course2DemoRevisions.mjs';
import { COURSE2_LESSONS } from '../src/content/academy/course2/course2Curriculum.mjs';
import { COURSE2_LESSON_CONTENT } from '../src/content/academy/course2/course2Lessons.mjs';
import { course2ReaderPages } from '../src/lib/academy/course2.server.mjs';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';
import { COURSE2_DEMO_NARRATION, COURSE2_DEMO_SCRIPTS } from '../scripts/academy-video/course2DemoScripts.mjs';
import { NARRATION_OFFSET, buildDemoTimeline, demoVtt } from '../scripts/academy-video/course2DemoTimeline.mjs';
import { lessonMediaEntries, lessonMediaFiles, mediaTypeFor } from '../src/lib/academy/lessonMediaManifest.mjs';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { downloadReaderPack } from '../src/lib/academy/offlineReaderPack.mjs';
import { clipHasSpanishCaptions, foundationHasSpanishCaptions } from '../src/content/academy/englishOnlyClips.mjs';
import { academyReaderOfflineFallback } from '../src/lib/academy/offlineWorker.js';

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const diskPath = (url) => join(ROOT, 'public', url.split('?')[0]);
const FFMPEG = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'].find((path) => existsSync(path));

function mockGlobal(t, key, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  t.after(() => { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; });
}

// ─── 1. URL safeguards ────────────────────────────────────────────────────

test('only same-origin Academy media folders or the configured clips CDN can load', () => {
  const options = { origin: 'https://smarter.poker', cdnBase: 'https://cdn.example.com/academy/clips' };
  assert.deepEqual(ACADEMY_MEDIA_PREFIXES, ['/academy/openers/', '/academy/foundations/', '/academy/clips/', '/academy/course2/']);
  for (const ok of [
    '/academy/foundations/deal.mp4',
    '/academy/clips/best-five.mp4?v=20261209',
    '/academy/clips/best-five.es.vtt?v=20261209',
    '/academy/course2/c2-blockers.webp',
    '/academy/course2/c2-blockers.transcript.json',
  ]) assert.equal(safeAcademyMediaUrl(ok, options), ok, ok);
  assert.equal(safeAcademyMediaUrl('https://smarter.poker/academy/clips/deal-to-pot.mp4', options),
    'https://smarter.poker/academy/clips/deal-to-pot.mp4');
  assert.equal(safeAcademyMediaUrl('https://cdn.example.com/academy/clips/deal-to-pot.mp4', options),
    'https://cdn.example.com/academy/clips/deal-to-pot.mp4');
  for (const bad of [
    'javascript:alert(1)', 'data:video/mp4;base64,AAAA', 'blob:https://smarter.poker/x',
    '//evil.example/academy/clips/a.mp4', 'https://evil.example/academy/clips/a.mp4',
    'http://cdn.example.com/academy/clips/a.mp4', 'https://cdn.example.com/other/a.mp4',
    'https://user:pw@smarter.poker/academy/clips/a.mp4', 'http://smarter.poker/academy/clips/a.mp4',
    '/academy/clips/../../api/secret.json', '/academy/clips/%2e%2e/x.mp4', '/academy/clips\\a.mp4',
    '/academy/clips/a.mp4#t=1', '/academy/clips/a.mp4?redirect=x', '/academy/clips/a.html',
    '/images/academy/a.webp', '/api/training/academy/progress', '', null, 42,
  ]) assert.equal(safeAcademyMediaUrl(bad, options), null, String(bad));
  // Without a configured CDN, no other origin is approved.
  assert.equal(safeAcademyMediaUrl('https://cdn.example.com/academy/clips/a.mp4', { cdnBase: '' }), null);
});

test('a descriptor with an unapproved video is dropped and unapproved side files are removed', () => {
  assert.equal(sanitizeLessonMedia({ src: 'https://evil.example/v.mp4' }), null);
  const clean = sanitizeLessonMedia({
    id: 'x', src: '/academy/course2/c2-blockers.mp4', poster: 'https://evil.example/p.webp',
    captions: { en: '/academy/course2/c2-blockers.vtt', es: 'javascript:alert(1)' },
    transcriptUrl: '/academy/course2/c2-blockers.transcript.json',
  }, { cdnBase: '' });
  assert.equal(clean.src, '/academy/course2/c2-blockers.mp4');
  assert.equal(clean.poster, undefined);
  assert.deepEqual(clean.captions, { en: '/academy/course2/c2-blockers.vtt' });
  assert.equal(clean.transcriptUrl, '/academy/course2/c2-blockers.transcript.json');
});

// ─── 2. Captions follow the course language ───────────────────────────────

test('captions follow the course language and a caption retry reloads that language', () => {
  const media = course2DemoMedia(COURSE2_DEMOS[0]);
  assert.equal(captionLanguageFor('es'), 'es');
  assert.equal(captionLanguageFor('es-US'), 'es');
  assert.equal(captionLanguageFor('en'), 'en');
  assert.equal(captionLanguageFor(undefined), 'en');
  assert.deepEqual(selectCaptionTrack(media, 'es'),
    { lang: 'es', src: media.captions.es, srcLang: 'es', label: 'Español' });
  assert.deepEqual(selectCaptionTrack(media, 'en'),
    { lang: 'en', src: media.captions.en, srcLang: 'en', label: 'English' });
  // Only one language authored: offer it rather than nothing.
  assert.equal(selectCaptionTrack({ captions: { en: '/academy/foundations/deal.vtt' } }, 'es').lang, 'en');
  assert.equal(selectCaptionTrack({ captions: {} }, 'es'), null);
  const first = captionRetryTrack(media, 'es', 0);
  const retry = captionRetryTrack(media, 'es', 1);
  assert.equal(retry.src, media.captions.es, 'the retry loads the Spanish file the course uses');
  assert.notEqual(first.key, retry.key, 'a retry remounts the track');
  assert.equal(captionRetryTrack(media, 'en', 1).src, media.captions.en);
  assert.equal(mediaTitle(media, 'es'), COURSE2_DEMOS[0].title.es);
  assert.equal(mediaTitle(media, 'en'), COURSE2_DEMOS[0].title.en);
  assert.equal(playerCopy('es').play, 'Reproducir');
  assert.equal(playerCopy('en').captionsOff, 'Captions Off');
});

test('player copy is Title Case in both languages and carries no em dash', () => {
  for (const lang of ['en', 'es']) {
    for (const [key, value] of Object.entries(playerCopy(lang))) {
      if (typeof value !== 'string') continue;
      assert.doesNotMatch(value, /—/, `${lang}.${key}`);
      assert.match(value, /^[A-ZÁÉÍÓÚÑ¿¡]/, `${lang}.${key}`);
    }
  }
});

// ─── 3. Autoplay ──────────────────────────────────────────────────────────

test('the video starts muted by itself only when nothing is narrating', () => {
  assert.deepEqual(autoplayDecision({}), { autoplay: true, muted: true, reason: 'muted-autoplay' });
  assert.equal(autoplayDecision({ narrationActive: true }).reason, 'narration',
    'a slow video that becomes ready after narration began waits for the learner');
  assert.equal(autoplayDecision({ alreadyStarted: true }).autoplay, false);
  assert.equal(autoplayDecision({ reducedMotion: true }).autoplay, false);
  assert.equal(autoplayDecision({ hidden: true }).autoplay, false);
  assert.equal(autoplayDecision({ enabled: false }).autoplay, false);
  assert.equal(playRejection({ name: 'NotAllowedError' }), 'blocked');
  assert.equal(playRejection({ name: 'AbortError' }), 'interrupted');
  assert.equal(playRejection(new Error('decode')), 'failed');
  assert.equal(clampPlaybackRate('1.5'), 1.5);
  assert.equal(clampPlaybackRate(9), 1);
});

test('transcripts come from the transcript file or, failing that, the caption cues', () => {
  const vtt = 'WEBVTT\n\n1\n00:00:00.100 --> 00:00:03.900\nIn Texas Holdem you receive two private\n\n2\n00:00:04.000 --> 00:00:05.000\n<i>cards.</i>\n\n3\n00:00:05.100 --> 00:00:06.000 align:start\nKeep them.\n';
  const cues = parseVtt(vtt);
  assert.deepEqual(cues.map((cue) => cue.text), ['In Texas Holdem you receive two private', 'cards.', 'Keep them.']);
  assert.equal(cues[2].start, 5.1);
  assert.deepEqual(transcriptFromCues(cues), ['In Texas Holdem you receive two private cards.', 'Keep them.']);
  assert.deepEqual(parseVtt('not a caption file'), []);
  assert.deepEqual(transcriptFromJson({ es: ['Hola.'] }, 'es'), ['Hola.']);
  assert.equal(transcriptFromJson({ es: ['', 'x'] }, 'es'), null);
  assert.equal(transcriptFromJson(null, 'en'), null);
});

// ─── 4. Media coordinator ─────────────────────────────────────────────────

function fakeBrowser() {
  const listeners = new Map();
  const handlers = {};
  const win = {
    speechSynthesis: { speaking: false },
    MediaMetadata: class { constructor(init) { Object.assign(this, init); } },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    addEventListener: (type, fn) => listeners.set(type, [...(listeners.get(type) || []), fn]),
    dispatchEvent: (event) => { for (const fn of listeners.get(event.type) || []) fn(event); return true; },
  };
  const nav = { mediaSession: { metadata: null, playbackState: 'none', setActionHandler: (action, fn) => { handlers[action] = fn; } } };
  return { win, nav, handlers };
}

test('narration and video never play over each other, and a muted video interrupts nothing', () => {
  const { win, nav } = fakeBrowser();
  const coordinator = createMediaCoordinator({ win, nav });
  const log = [];
  coordinator.register('narration', { kind: 'narration', silence: () => log.push('narration stopped') });
  coordinator.register('course2:c2-blockers', { kind: 'video', silence: () => log.push('video paused') });

  // Muted autoplay beside silence: nothing is stopped.
  coordinator.setPlaying('course2:c2-blockers', true, { audible: false });
  assert.deepEqual(log, []);
  // Narration starts: the video is paused.
  coordinator.setPlaying('narration', true);
  assert.deepEqual(log, ['video paused']);
  assert.equal(coordinator.narrationActive(), true);
  // The learner plays the video with sound: narration stops.
  coordinator.setPlaying('course2:c2-blockers', true, { audible: true });
  assert.deepEqual(log, ['video paused', 'narration stopped']);
  assert.equal(coordinator.narrationActive(), false);
  // Unmuting a playing video also claims the audio.
  coordinator.setPlaying('narration', true);
  coordinator.setPlaying('course2:c2-blockers', true, { audible: false });
  coordinator.becameAudible('course2:c2-blockers');
  assert.equal(log.at(-1), 'narration stopped');
});

test('an older Academy player announcing playback silences the coordinated media, but narration is not stopped by its own announcement', () => {
  const { win, nav } = fakeBrowser();
  const coordinator = createMediaCoordinator({ win, nav });
  const log = [];
  coordinator.register('narration', { kind: 'narration', silence: () => log.push('narration') });
  coordinator.register('clip:best-five', { kind: 'video', silence: () => log.push('video') });
  win.dispatchEvent(new win.CustomEvent('sp-academy-media-play', { detail: { source: 'tts' } }));
  assert.deepEqual(log, ['video']);
  win.dispatchEvent(new win.CustomEvent('sp-academy-media-play', { detail: { source: 'video', slug: 'phase-1-intro' } }));
  assert.deepEqual(log, ['video', 'narration', 'video']);
  // The coordinator's own announcements are not treated as foreign.
  log.length = 0;
  coordinator.setPlaying('clip:best-five', true);
  assert.deepEqual(log, ['narration']);
});

test('the Media Session controls whichever medium is actually playing, then the one used last', () => {
  assert.equal(pickMediaSessionOwner([]), null);
  assert.equal(pickMediaSessionOwner([{ id: 'narration', kind: 'narration' }]), 'narration');
  assert.equal(pickMediaSessionOwner([{ id: 'narration', kind: 'narration' }, { id: 'v', kind: 'video', playing: true, startedAt: 1 }]), 'v');
  assert.equal(pickMediaSessionOwner([{ id: 'narration', kind: 'narration', playing: true }, { id: 'v', kind: 'video', playing: true }]), 'narration');
  assert.equal(pickMediaSessionOwner([{ id: 'a', kind: 'video', playing: true, startedAt: 1 }, { id: 'b', kind: 'video', playing: true, startedAt: 2 }]), 'b');
  assert.equal(pickMediaSessionOwner([{ id: 'narration', kind: 'narration' }, { id: 'v', kind: 'video' }], 'v'), 'v');

  const { win, nav, handlers } = fakeBrowser();
  const coordinator = createMediaCoordinator({ win, nav });
  const calls = [];
  coordinator.register('narration', { kind: 'narration', metadata: { title: 'Lesson' },
    handlers: { play: () => calls.push('speak'), pause: () => calls.push('hush') } });
  const unregister = coordinator.register('course2:c2-blockers', { kind: 'video', metadata: { title: 'Blockers' },
    handlers: { play: () => calls.push('video play'), pause: () => calls.push('video pause') } });
  assert.equal(nav.mediaSession.metadata.title, 'Lesson');
  coordinator.setPlaying('course2:c2-blockers', true, { audible: false });
  assert.equal(nav.mediaSession.metadata.title, 'Blockers');
  assert.equal(nav.mediaSession.playbackState, 'playing');
  handlers.pause();
  assert.deepEqual(calls, ['video pause']);
  coordinator.setPlaying('course2:c2-blockers', false);
  assert.equal(nav.mediaSession.playbackState, 'paused');
  handlers.play();
  assert.deepEqual(calls, ['video pause', 'video play'], 'the paused video used last keeps the controls');
  coordinator.setPlaying('narration', true);
  assert.equal(nav.mediaSession.metadata.title, 'Lesson');
  handlers.pause();
  assert.equal(calls.at(-1), 'hush');
  unregister();
  assert.equal(coordinator.snapshot().sources.length, 1);
  assert.equal(handlers.nexttrack, null, 'actions without a handler are cleared');
});

test('the player and reader honour the lane contracts in source', () => {
  const player = read('src/components/training/academy/AcademyLessonVideoPlayer.jsx');
  assert.match(player, /sanitizeLessonMedia\(/, 'every URL passes the safeguard');
  assert.match(player, /narrationActive: coordinator\?\.narrationActive\(\)/);
  assert.match(player, /video\.muted = true;\s*video\.play\(\)/, 'autoplay starts muted');
  assert.match(player, /setNote\('blocked'\)/, 'a blocked autoplay is explained');
  assert.match(player, /'pagehide'/);
  assert.match(player, /visibilitychange/);
  assert.match(player, /removeAttribute\('src'\)/, 'unmounting releases the media');
  assert.match(player, /setCaptionAttempt\(\(n\) => n \+ 1\)/);
  assert.match(player, /setVideoAttempt\(\(n\) => n \+ 1\)/);
  assert.match(player, /defaultPlaybackRate/);
  assert.match(player, /aria-pressed=\{captionsOn\}/);
  const retiredProvider = new RegExp(['se', 'ntry'].join(''), 'i');
  assert.doesNotMatch(player, retiredProvider);
  const canvas = read('src/components/training/academy/LessonCanvas.jsx');
  assert.match(canvas, /e\?\.target\?\.tagName === 'VIDEO' && !e\.target\.muted/, 'only an audible video stops narration');
  assert.match(canvas, /academyMediaCoordinator\(\)\.setPlaying\('narration', speaking\)/);
  assert.match(canvas, /<ReaderVideo key=\{page\.id \|\| pageNumber\}/, 'a page turn unmounts the player');
  const css = read('src/components/training/academy/AcademyLessonVideoPlayer.module.css');
  assert.doesNotMatch(css, /#(?:ffd700|fbbf24|f59e0b|eab308|facc15|a855f7|8b5cf6|ec4899|f472b6|d946ef)\b/i);
  for (const match of css.matchAll(/border-radius:\s*(\d+)px/g)) assert.ok(Number(match[1]) <= 8, match[0]);
});

// ─── 5. Course 2 demonstrations ───────────────────────────────────────────

const COURSE2_DIR = join(ROOT, 'public/academy/course2');

function lessonText(lesson) {
  const parts = [lesson.headline, lesson.summary, lesson.workedExample];
  for (const section of lesson.sections) {
    parts.push(section.heading, ...(section.paragraphs || []), ...(section.bullets || []));
    if (section.mathBox) parts.push(...Object.values(section.mathBox).filter((v) => typeof v === 'string'));
  }
  return parts.filter(Boolean).join(' ');
}

test('twenty demonstrations, one for each Course 2 lesson, each opening on its section in the reader', () => {
  assert.equal(COURSE2_DEMOS.length, 20);
  assert.deepEqual(COURSE2_DEMOS.map((demo) => demo.lessonId).sort(), COURSE2_LESSONS.map((lesson) => lesson.id).sort());
  assert.equal(new Set(COURSE2_DEMOS.map((demo) => demo.slug)).size, 20);
  for (const demo of COURSE2_DEMOS) {
    assert.match(demo.slug, /^c2-[a-z0-9-]+$/);
    assert.equal(course2DemoForLesson(demo.lessonId), demo);
    const lesson = COURSE2_LESSON_CONTENT[demo.lessonId];
    assert.ok(lesson.sections[demo.section], `${demo.slug} section exists`);
    const pages = buildLessonReaderPages(lesson);
    const withVideo = pages.filter((page) => page.video);
    assert.equal(withVideo.length, 1, demo.slug);
    assert.equal(withVideo[0].title, lesson.sections[demo.section].heading, `${demo.slug} opens on its section`);
    assert.equal(withVideo[0].video.src, `/academy/course2/${demo.slug}.mp4?v=${COURSE2_DEMO_REVISIONS[demo.slug]}`);
    assert.ok(withVideo[0].kind === 'teaching' && !withVideo[0].question, 'never on a question page');
    // The server checkpoint counts the same pages the reader shows.
    assert.equal(course2ReaderPages(demo.lessonId).length, pages.length);
  }
  assert.equal(course2DemoForLesson('lesson-1-1-1'), null);
  assert.ok(Object.values(ALL_LESSON_CONTENT).every((lesson) => buildLessonReaderPages(lesson).every((page) => !page.video)),
    'Course 1 pages carry no Course 2 demonstrations');
});

test('every mapped demonstration file exists with English and Spanish captions and a matching transcript', () => {
  const onDisk = readdirSync(COURSE2_DIR).sort();
  const expected = COURSE2_DEMOS.flatMap((demo) => ['.es.vtt', '.mp4', '.transcript.json', '.vtt', '.webp'].map((ext) => demo.slug + ext)).sort();
  assert.deepEqual(onDisk, expected, 'no missing and no orphan files');
  for (const demo of COURSE2_DEMOS) {
    const files = course2DemoFiles(demo.slug);
    const script = COURSE2_DEMO_SCRIPTS[demo.slug];
    assert.ok(script?.length >= 3, `${demo.slug} has a script`);
    const timeline = buildDemoTimeline(script);
    assert.equal(timeline.seconds, demo.seconds, `${demo.slug} length`);
    const en = readFileSync(diskPath(files.captions.en), 'utf8');
    const es = readFileSync(diskPath(files.captions.es), 'utf8');
    assert.equal(en, demoVtt(timeline, 'en'), `${demo.slug} English captions are the script`);
    assert.equal(es, demoVtt(timeline, 'es'), `${demo.slug} Spanish captions are the script`);
    const enCues = parseVtt(en);
    const esCues = parseVtt(es);
    assert.equal(enCues.length, script.length);
    assert.deepEqual(enCues.map(({ start, end }) => [start, end]), esCues.map(({ start, end }) => [start, end]), `${demo.slug} cue times match`);
    assert.ok(enCues.every((cue, i) => cue.start < cue.end && (!i || enCues[i - 1].end <= cue.start) && cue.end <= demo.seconds));
    const transcript = JSON.parse(readFileSync(diskPath(files.transcript), 'utf8'));
    assert.equal(transcript.slug, demo.slug);
    assert.equal(transcript.lessonId, demo.lessonId);
    assert.deepEqual(transcript.en, enCues.map((cue) => cue.text));
    assert.deepEqual(transcript.es, esCues.map((cue) => cue.text));
    for (const line of [...transcript.en, ...transcript.es]) {
      assert.doesNotMatch(line, /—|\$/, `${demo.slug}: ${line}`);
    }
    const esText = transcript.es.join(' ');
    assert.equal((esText.match(/¿/g) || []).length, (esText.match(/\?/g) || []).length, demo.slug);
    assert.notDeepEqual(transcript.es, transcript.en, `${demo.slug} is translated`);
  }
});

test('every figure in a demonstration comes from its lesson', () => {
  for (const demo of COURSE2_DEMOS) {
    const text = lessonText(COURSE2_LESSON_CONTENT[demo.lessonId]).replace(/−/g, '-');
    const frames = COURSE2_DEMO_SCRIPTS[demo.slug];
    const shown = frames.flatMap((frame) => [frame.cue.en, frame.heading, ...frame.visuals.flatMap((visual) => [
      ...(visual.items || []).flatMap((item) => typeof item === 'string' ? [item] : [item.label, item.value, item.display]),
      ...(visual.lines || []),
    ])]).filter((value) => typeof value === 'string');
    for (const value of shown) {
      for (const number of value.match(/\d[\d,]*(?:\.\d+)?/g) || []) {
        const plain = number.replace(/,/g, '');
        assert.ok(text.includes(number) || text.includes(plain) || (plain.length === 4 && text.includes(Number(plain).toLocaleString('en-US'))),
          `${demo.slug}: "${number}" in "${value}" is not in the lesson`);
      }
    }
  }
});

function mp4Atoms(buffer) {
  const atoms = [];
  for (let offset = 0; offset + 8 <= buffer.length;) {
    const size = buffer.readUInt32BE(offset);
    atoms.push(buffer.toString('latin1', offset + 4, offset + 8));
    if (size < 8) break;
    offset += size;
  }
  return atoms;
}

test('each demonstration is a small faststart H.264 MP4 with an AAC narration track and a WebP poster', () => {
  for (const demo of COURSE2_DEMOS) {
    const files = course2DemoFiles(demo.slug);
    const mp4 = readFileSync(diskPath(files.video));
    const atoms = mp4Atoms(mp4);
    assert.equal(atoms[0], 'ftyp', demo.slug);
    assert.ok(atoms.indexOf('moov') > -1 && atoms.indexOf('moov') < atoms.indexOf('mdat'), `${demo.slug} is faststart`);
    assert.ok(mp4.includes(Buffer.from('avc1')), `${demo.slug} is H.264`);
    assert.ok(mp4.includes(Buffer.from('mp4a')), `${demo.slug} carries its AAC narration`);
    assert.ok(statSync(diskPath(files.video)).size < 400_000, `${demo.slug} stays small`);
    const poster = readFileSync(diskPath(files.poster));
    assert.equal(poster.toString('latin1', 0, 4), 'RIFF');
    assert.equal(poster.toString('latin1', 8, 12), 'WEBP');
  }
});

test('every demonstration is narrated: the Kokoro recording speaks each English cue inside its caption window', () => {
  assert.match(COURSE2_DEMO_NARRATION.model, /^hexgrad\/Kokoro-82M@[0-9a-f]{40}$/, 'the model revision is pinned');
  assert.equal(COURSE2_DEMO_NARRATION.voice, 'af_heart');
  assert.deepEqual(Object.keys(COURSE2_DEMO_NARRATION.cues).sort(), COURSE2_DEMOS.map((demo) => demo.slug).sort());
  for (const demo of COURSE2_DEMOS) {
    const script = COURSE2_DEMO_SCRIPTS[demo.slug];
    const spoken = COURSE2_DEMO_NARRATION.cues[demo.slug];
    assert.equal(spoken.length, script.length, `${demo.slug}: one recording per cue`);
    const { cues } = buildDemoTimeline(script);
    let at = 0;
    script.forEach((frame, i) => {
      const start = at + NARRATION_OFFSET;
      assert.ok(spoken[i] > 0.5, `${demo.slug} cue ${i + 1} has speech`);
      // A suit symbol is read aloud as words the caption does not show.
      assert.doesNotMatch(frame.cue.en, /[♠♥♦♣]/, `${demo.slug} cue ${i + 1} reads aloud as written`);
      assert.ok(cues[i].start <= start && start + spoken[i] <= cues[i].end, `${demo.slug} cue ${i + 1} speech sits inside its caption`);
      at += frame.dur;
    });
    // The transcript is the captions, and the captions are what the narration speaks.
    const transcript = JSON.parse(readFileSync(diskPath(course2DemoFiles(demo.slug).transcript), 'utf8'));
    assert.deepEqual(transcript.en, script.map((frame) => frame.cue.en), `${demo.slug} transcript is the narration`);
  }
  assert.equal(course2DemoMedia(COURSE2_DEMOS[0]).silent, undefined, 'a narrated demonstration offers the sound control');
});

test('each demonstration has exactly one audio stream that covers its last cue', { skip: !FFMPEG && 'ffmpeg is not installed' }, () => {
  for (const demo of COURSE2_DEMOS) {
    const path = diskPath(course2DemoFiles(demo.slug).video);
    const info = spawnSync(FFMPEG, ['-hide_banner', '-i', path], { encoding: 'utf8' }).stderr;
    assert.equal((info.match(/Stream #\S+.*: Audio: aac/g) || []).length, 1, `${demo.slug} has one AAC audio stream`);
    assert.equal((info.match(/Stream #\S+.*: Audio:/g) || []).length, 1, `${demo.slug} has no other audio stream`);
    // Decode the audio alone and measure how long it runs.
    const decoded = spawnSync(FFMPEG, ['-hide_banner', '-i', path, '-map', '0:a:0', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
    const times = [...decoded.matchAll(/time=(\d+):(\d+):([\d.]+)/g)];
    const last = times[times.length - 1];
    const seconds = Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
    const cues = parseVtt(readFileSync(diskPath(course2DemoFiles(demo.slug).captions.en), 'utf8'));
    assert.ok(seconds >= cues[cues.length - 1].end, `${demo.slug} audio runs ${seconds}s, past its last cue`);
  }
});

test('each demonstration decodes completely', { skip: !FFMPEG && 'ffmpeg is not installed' }, () => {
  for (const demo of COURSE2_DEMOS) {
    const result = spawnSync(FFMPEG, ['-v', 'error', '-i', diskPath(course2DemoFiles(demo.slug).video), '-f', 'null', '-'], { encoding: 'utf8' });
    assert.equal(result.status, 0, demo.slug);
    assert.equal(result.stderr.trim(), '', `${demo.slug}: ${result.stderr}`);
  }
});

test('demonstration frames use only approved text colours', () => {
  const renderer = read('scripts/academy-video/renderCourse2Demos.mjs');
  const scripts = read('scripts/academy-video/course2DemoScripts.mjs');
  assert.doesNotMatch(renderer + scripts, /#(?:ffd700|fbbf24|f59e0b|eab308|facc15|fde047|d97706|a855f7|9333ea|8b5cf6|7c3aed|c084fc|ec4899|f472b6|db2777|e879f9|d946ef|ff00ff)\b/i);
  const tones = new Set([...scripts.matchAll(/tone: '([a-z]+)'/g)].map((m) => m[1]));
  for (const tone of tones) assert.ok(['white', 'silver', 'cyan', 'ice', 'red', 'slate'].includes(tone), tone);
});

// ─── 6. Offline ───────────────────────────────────────────────────────────

const phaseLessons = (n) => Object.fromEntries(Object.entries(ALL_LESSON_CONTENT).filter(([id]) => id.startsWith(`lesson-${n}-`)));

test('a chapter download lists every lesson video, poster, caption and transcript, and each file exists', () => {
  for (const phase of [1, 2, 3, 4, 5]) {
    const lessons = phaseLessons(phase);
    const files = lessonMediaFiles(lessons);
    const entries = lessonMediaEntries(lessons);
    assert.ok(entries.length > 0, `phase ${phase} has lesson media`);
    for (const entry of entries) {
      for (const file of entry.files) assert.ok(files.includes(file), `phase ${phase}: ${file}`);
      assert.ok(entry.files.some((file) => /\.mp4(?:\?|$)/.test(file)), entry.id);
      assert.ok(entry.files.some((file) => /\.vtt(?:\?|$)/.test(file) && !/\.es\.vtt/.test(file)), `${entry.id} English captions`);
      // Clips re-made English-only (englishOnlyClips.mjs) list no Spanish track; every other clip does.
      const [kind, name] = entry.id.split(':');
      const spanish = kind === 'foundation' ? foundationHasSpanishCaptions(name) : kind === 'clip' ? clipHasSpanishCaptions(name) : true;
      assert.equal(entry.files.some((file) => /\.es\.vtt(?:\?|$)/.test(file)), spanish, `${entry.id} Spanish captions`);
      if (entry.kind === 'lesson-clip') assert.ok(entry.files.some((file) => /\.webp(?:\?|$)/.test(file)), `${entry.id} poster`);
    }
    for (const file of files) {
      assert.ok(file.startsWith('/academy/'), file);
      assert.ok(existsSync(diskPath(file)), `${file} exists`);
    }
  }
  // Phase 1 saves all fourteen narrated card clips with its pages.
  const phase1 = lessonMediaFiles(phaseLessons(1));
  assert.equal(phase1.filter((file) => file.startsWith('/academy/foundations/') && /\.mp4(?:\?|$)/.test(file)).length, 14);
  // Course 2 lessons carry their demonstration with poster and transcript.
  const unitA = Object.fromEntries(Object.entries(COURSE2_LESSON_CONTENT).filter(([id]) => id.startsWith('lesson-c2-a-')));
  const c2 = lessonMediaFiles(unitA).filter((file) => file.startsWith('/academy/course2/'));
  assert.equal(c2.length, 25);
  assert.ok(c2.every((file) => existsSync(diskPath(file))));
  assert.match(String(mediaTypeFor('/academy/clips/a.mp4?v=1')), /video/);
  assert.match(String(mediaTypeFor('/academy/clips/a.es.vtt')), /text\\\/vtt/);
  assert.match(String(mediaTypeFor('/academy/course2/a.transcript.json')), /json/);
});

function memoryCache() {
  const store = new Map();
  const key = (request) => {
    const url = new URL(typeof request === 'string' ? request : request.url, 'https://example.test');
    return url.pathname + url.search;
  };
  return {
    store,
    match: async (request) => store.get(key(request))?.clone(),
    put: async (request, response) => { store.set(key(request), response.clone()); },
    keys: async () => [...store.keys()].map((path) => new Request('https://example.test' + path)),
  };
}

test('a saved chapter receipt includes its lesson media, fetched with the right type', async (t) => {
  const build = 'fixture';
  const phase = 'phase-1';
  const lessons = phaseLessons(1);
  const cache = memoryCache();
  mockGlobal(t, 'navigator', { serviceWorker: {
    ready: Promise.resolve({ active: { postMessage: (_, ports) => ports[0].postMessage({ version: 2 }) } }),
  } });
  mockGlobal(t, 'location', new URL('https://example.test/hub/training/academy'));
  mockGlobal(t, 'window', { __NEXT_DATA__: { buildId: build } });
  mockGlobal(t, 'caches', { open: async () => cache, has: async () => true });
  mockGlobal(t, 'DOMParser', class {
    parseFromString(html) {
      const json = /<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s.exec(html)?.[1];
      return { getElementById: () => (json ? { textContent: json } : null), querySelectorAll: () => [] };
    }
  });
  const fetched = [];
  mockGlobal(t, 'fetch', async (url) => {
    fetched.push(url);
    const types = [[/academy-reader-manifest\.json$/, 'application/json'], [/\.mp4(\?|$)/, 'video/mp4'], [/\.vtt(\?|$)/, 'text/vtt'],
      [/\.json(\?|$)/, 'application/json'], [/\.(png|webp)(\?|$)/, 'image/webp'], [/\.js$/, 'text/javascript']];
    if (url.endsWith('academy-reader-manifest.json')) return Response.json({ buildId: build, assets: ['/_next/static/app.js', '/_next/static/menu.js'], headerSettings: ['/_next/static/menu.js'] });
    // The chapter's page voice manifest (academy-lesson-voice.test.mjs covers its files).
    if (url === '/academy/voice/phase-1.json') return Response.json({ group: 'phase-1', base: 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/academy-voice', lessons: {} });
    if (/^\/hub\/(?:poker-academy|training\/)/.test(url)) {
      const courseId = url.split('/').at(-1);
      const pageProps = /^course-/.test(courseId)
        ? { initialCourseId: courseId, ssrLessons: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, {}])) } : {};
      const data = JSON.stringify({ buildId: build, props: { pageProps } });
      return new Response(`<html><script id="__NEXT_DATA__" type="application/json">${data}</script></html>`, { headers: { 'content-type': 'text/html' } });
    }
    const type = types.find(([pattern]) => pattern.test(url))?.[1] || 'application/octet-stream';
    return new Response(new Uint8Array([1, 2, 3, 4]), { headers: { 'content-type': type } });
  });
  const receipt = await downloadReaderPack(phase, lessons);
  const media = lessonMediaFiles(lessons);
  assert.deepEqual(receipt.mediaFiles.filter((file) => !file.startsWith('/academy/activities/')), media);
  for (const file of media) {
    assert.ok(receipt.files.includes(file), `${file} is in the receipt`);
    assert.ok(cache.store.has(file), `${file} is saved`);
    assert.ok(fetched.includes(file), `${file} was fetched`);
  }
});

test('a media file with the wrong type cannot be saved into a chapter', async (t) => {
  const lessons = phaseLessons(1);
  mockGlobal(t, 'navigator', { serviceWorker: {
    ready: Promise.resolve({ active: { postMessage: (_, ports) => ports[0].postMessage({ version: 2 }) } }),
  } });
  mockGlobal(t, 'location', new URL('https://example.test/hub/training/academy'));
  mockGlobal(t, 'window', { __NEXT_DATA__: { buildId: 'fixture' } });
  const cache = memoryCache();
  mockGlobal(t, 'caches', { open: async () => cache });
  mockGlobal(t, 'DOMParser', class {
    parseFromString(html) {
      const json = /<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s.exec(html)?.[1];
      return { getElementById: () => ({ textContent: json }), querySelectorAll: () => [] };
    }
  });
  mockGlobal(t, 'fetch', async (url) => {
    if (url.endsWith('academy-reader-manifest.json')) return Response.json({ buildId: 'fixture', assets: ['/_next/static/app.js', '/_next/static/menu.js'], headerSettings: ['/_next/static/menu.js'] });
    if (/^\/hub\/(?:poker-academy|training\/)/.test(url)) {
      const courseId = url.split('/').at(-1);
      const pageProps = /^course-/.test(courseId)
        ? { initialCourseId: courseId, ssrLessons: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, {}])) } : {};
      return new Response(`<script id="__NEXT_DATA__">${JSON.stringify({ buildId: 'fixture', props: { pageProps } })}</script>`, { headers: { 'content-type': 'text/html' } });
    }
    // A login page answered for a video must not be stored as the video.
    if (url.includes('/academy/')) return new Response('<html>Sign in</html>', { headers: { 'content-type': 'text/html' } });
    return new Response(new Uint8Array([1]), { headers: { 'content-type': url.endsWith('.js') ? 'text/javascript' : 'image/png' } });
  });
  await assert.rejects(downloadReaderPack('phase-1', lessons), /Could Not Save \/academy\//);
});

function workerCaches(t, { videos = new Map(), packs = {} } = {}) {
  const open = async (name) => {
    const store = name === 'sp-academy-videos-v1' ? videos : packs[name] || new Map();
    return { match: async (key) => store.get(new URL(key, 'https://example.test').pathname + new URL(key, 'https://example.test').search)?.clone() };
  };
  mockGlobal(t, 'caches', { open, keys: async () => ['sp-academy-videos-v1', ...Object.keys(packs)] });
  mockGlobal(t, 'self', { location: new URL('https://example.test') });
}

const BYTES = new Uint8Array(Array.from({ length: 100 }, (_, i) => i));
const videoResponse = () => new Response(new Blob([BYTES], { type: 'video/mp4' }), { headers: { 'content-type': 'video/mp4' } });
const ask = (path, range) => academyReaderOfflineFallback({ request: new Request('https://example.test' + path, range ? { headers: { Range: range } } : {}) });

test('the worker answers byte ranges for a cached lesson video so seeking works offline', async (t) => {
  const path = '/academy/course2/c2-blockers.mp4';
  const ready = new Map([['/__academy_offline_ready__', Response.json({ savedAt: 1 })], [path, videoResponse()]]);
  workerCaches(t, { packs: { 'sp-academy-reader-v2:phase-1:fixture': ready } });

  const full = await ask(path);
  assert.equal(full.status, 200);
  assert.equal((await full.arrayBuffer()).byteLength, 100);

  const first = await ask(path, 'bytes=0-9');
  assert.equal(first.status, 206);
  assert.equal(first.headers.get('Content-Range'), 'bytes 0-9/100');
  assert.equal(first.headers.get('Content-Length'), '10');
  assert.equal(first.headers.get('Accept-Ranges'), 'bytes');
  assert.equal(first.headers.get('Content-Type'), 'video/mp4');
  assert.deepEqual([...new Uint8Array(await first.arrayBuffer())], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

  const middle = await ask(path, 'bytes=50-');
  assert.equal(middle.headers.get('Content-Range'), 'bytes 50-99/100');
  assert.equal(new Uint8Array(await middle.arrayBuffer())[0], 50);

  const suffix = await ask(path, 'bytes=-5');
  assert.equal(suffix.headers.get('Content-Range'), 'bytes 95-99/100');

  const clamped = await ask(path, 'bytes=90-500');
  assert.equal(clamped.headers.get('Content-Range'), 'bytes 90-99/100');

  const outside = await ask(path, 'bytes=200-300');
  assert.equal(outside.status, 416);
  assert.equal(outside.headers.get('Content-Range'), 'bytes */100');
  assert.equal(await ask(path, 'bytes=a-b'), undefined);
  assert.equal(await ask(path, 'items=0-1'), undefined);
});

test('the worker serves media from the phase video cache or a completed chapter only', async (t) => {
  const clip = '/academy/clips/best-five.mp4?v=20261209';
  const caption = '/academy/foundations/deal.es.vtt';
  const unfinished = new Map([['/academy/course2/c2-blockers.mp4', videoResponse()]]);
  workerCaches(t, {
    videos: new Map([[clip, videoResponse()]]),
    packs: {
      'sp-academy-reader-v2:phase-2:fixture': unfinished,
      'sp-academy-reader-v2:phase-1:fixture': new Map([['/__academy_offline_ready__', Response.json({ savedAt: 1 })],
        [caption, new Response('WEBVTT\n', { headers: { 'content-type': 'text/vtt' } })]]),
    },
  });
  assert.equal((await ask(clip, 'bytes=0-1')).status, 206);
  assert.equal(await (await ask(caption)).text(), 'WEBVTT\n');
  assert.equal(await ask('/academy/course2/c2-blockers.mp4'), undefined, 'an unfinished save serves nothing');
  assert.equal(await ask('/academy/clips/best-five.mp4'), undefined, 'a different revision is not served');
  assert.equal(await ask('/academy/other/x.mp4'), undefined);
  assert.equal(await academyReaderOfflineFallback({ request: new Request('https://other.test' + clip) }), undefined);
});

test('the root worker routes every Academy media folder to the offline fallback', () => {
  const config = read('next.config.js');
  assert.match(config, /sameOrigin && \/\^\\\/academy\\\/\(\?:clips\|foundations\|course2\|activities\)\\\/\/\.test\(url\.pathname\)/);
  // Every card clip is requested under its render's cache revision (clipRevisions.mjs).
  assert.match(foundationClipMedia('deal', 'Deal').src, /^\/academy\/foundations\/deal\.mp4\?v=[0-9a-f]+$/);
  assert.equal(foundationClipMedia('../x'), null);
});
