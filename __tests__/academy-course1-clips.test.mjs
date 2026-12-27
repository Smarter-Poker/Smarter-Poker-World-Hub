/**
 * LAW: every Course 1 clip is made in this repository, teaches what its page
 * teaches, and its transcript, captions and stated length are its real ones.
 *
 * Since 2026-12-11 every clip the Academy shows in Course 1 has a script
 * (.agent/audits/2026-12-11-academy-clip-pipeline-inventory.md): the fourteen
 * audit re-makes below and the fifty-four clips moved in-house from the
 * Remotion recordings. No clip is left that a lesson edit cannot update.
 *
 * .agent/audits/2026-12-10-academy-video-page-audit.md found fourteen clips
 * (R1 to R14, fifteen lesson pairings) whose narration, captions or burned-in
 * header did not match their page. They are re-made from
 * scripts/academy-video/course1ClipScripts.mjs: narrated with Kokoro-82M on a
 * GitHub runner and rendered by .github/workflows/academy-course1-clips.yml,
 * which commits the finished files to the pull request.
 *
 * This file pins:
 *   1. every script is ready to record: caption-sized cues, Title Case (the
 *      card clips too, since 2026-12-11), no dashes, at most 60 seconds, only
 *      words its first lesson has taught, and a header naming its lessons;
 *   2. the re-made clips are English-only: no Spanish track or transcript is
 *      served for them, and each has a new cache revision;
 *   3. for EVERY published clip the transcript equals the captions and the
 *      stated seconds equal the MP4's own length;
 *   4. every re-made clip is the narrated render of its current script.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { COURSE1_CLIP_SCRIPTS, clipCues, clipFile } from '../scripts/academy-video/course1ClipScripts.mjs';
import {
  buildClipTimeline, clipVtt, mp4Duration, retimeVtt, scriptHash, statedSeconds, vttCueTexts, wrapCaption,
} from '../scripts/academy-video/course1ClipTimeline.mjs';
import { clipHeader } from '../scripts/academy-video/renderCourse1Clips.mjs';
import { LESSON_ORDER, taughtThroughEachLesson, termsIn } from '../scripts/academy-video/clipGlossary.mjs';
import { lessonIdForTopic } from '../src/content/academy/lessonRegistry.mjs';
import {
  ENGLISH_ONLY_CLIP_SLUGS, ENGLISH_ONLY_FOUNDATION_CLIPS, clipHasSpanishCaptions, foundationHasSpanishCaptions,
} from '../src/content/academy/englishOnlyClips.mjs';
import { academyMediaFilename, foundationMediaFilename } from '../src/content/academy/videoEdition.mjs';
import { CLIP_REVISIONS } from '../src/content/academy/clipRevisions.mjs';
import { foundationClipMedia } from '../src/lib/academy/lessonVideoPlayer.mjs';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const lessonVideos = JSON.parse(read('src/content/academy/lessonVideos.json'));
const bonusVideos = JSON.parse(read('src/content/academy/academyBonusVideos.json'));
const scripts = Object.entries(COURSE1_CLIP_SCRIPTS);
const dirOf = (script) => (script.kind === 'foundation' ? 'public/academy/foundations' : 'public/academy/clips');
const numberOf = (id) => id.replace(/^lesson-/, '').replace(/-/g, '.');

// The lesson each narrated card clip opens on, read from the reader pages themselves.
const foundationLessons = new Map();
for (const [id, lesson] of Object.entries(ALL_LESSON_CONTENT)) {
  for (const page of buildLessonReaderPages(lesson)) if (page.videoId) foundationLessons.set(page.videoId, id);
}

test('the audit\'s fourteen re-render items each have exactly one script', () => {
  const audits = scripts.filter(([, s]) => s.audit).map(([, s]) => s.audit).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  assert.deepEqual(audits, Array.from({ length: 14 }, (_, i) => `R${i + 1}`));
  const kinds = Object.fromEntries(['lesson', 'bonus', 'foundation'].map((k) => [k, scripts.filter(([, s]) => s.audit && s.kind === k).length]));
  assert.deepEqual(kinds, { lesson: 9, bonus: 3, foundation: 2 });
});

test('every Course 1 clip the Academy shows is scripted here: none is left on the old recordings', () => {
  for (const [slug, script] of scripts) assert.ok(script.audit || script.migrated, `${slug} says when it was made in-house`);
  assert.equal(scripts.filter(([, s]) => s.migrated).length, 54, 'fifty-four clips moved in-house on 2026-12-11');
  const filesOf = (kinds) => scripts.filter(([, s]) => kinds.includes(s.kind)).map(([slug]) => clipFile(slug)).sort();
  // Every worked-example clip, every library clip and every narrated card clip, with no file left over.
  assert.deepEqual(filesOf(['lesson']), lessonVideos.map((c) => c.slug).sort());
  assert.deepEqual(filesOf(['bonus']), bonusVideos.map((c) => c.slug).sort());
  assert.deepEqual(filesOf(['foundation']), [...foundationLessons.keys()].sort());
  const onDisk = (dir) => readdirSync(join(ROOT, dir)).filter((f) => f.endsWith('.mp4')).map((f) => f.slice(0, -4)).sort();
  assert.deepEqual(onDisk('public/academy/clips'), filesOf(['lesson', 'bonus']), 'no clip file without a script');
  assert.deepEqual(onDisk('public/academy/foundations'), filesOf(['foundation']), 'no card clip file without a script');
  assert.equal(scripts.length, 68);
  // Two folders share one file name; the worked-example clip is scripted under its own key.
  assert.equal(clipFile('best-five-lesson'), 'best-five');
  assert.equal(COURSE1_CLIP_SCRIPTS['best-five-lesson'].kind, 'lesson');
  assert.equal(COURSE1_CLIP_SCRIPTS['best-five'].kind, 'foundation');
  const files = scripts.map(([slug, s]) => `${dirOf(s)}/${clipFile(slug)}`);
  assert.equal(new Set(files).size, files.length, 'no two scripts write the same file');
  // A card clip names the lesson whose page it opens on.
  for (const [slug, script] of scripts) {
    if (script.kind === 'foundation') assert.equal(script.lesson || 'lesson-1-1-1', foundationLessons.get(slug), `${slug} is scripted for the lesson it plays on`);
  }
});

test('every script is ready to record: caption-sized cues, house casing, no dashes, at most 60 seconds', () => {
  for (const [slug, script] of scripts) {
    assert.ok(script.title && script.frames.length > 0, `${slug} has a title and frames`);
    const cues = clipCues(script);
    for (const cue of cues) {
      assert.ok(cue.length <= 92, `${slug}: cue fits one two-line caption: ${cue}`);
      const lines = wrapCaption(cue);
      assert.ok(lines.length <= 2 && lines.every((line) => line.length <= 48), `${slug}: two caption lines at most: ${cue}`);
      assert.doesNotMatch(cue, /[–—]/, `${slug} has no en or em dash`);
      assert.doesNotMatch(cue, /\p{Extended_Pictographic}/u, `${slug} has no emoji`);
      // Every clip, the card clips included, capitalizes every word (owner, 2026-12-11).
      for (const word of cue.split(/[\s-]+/).filter(Boolean)) {
        // A hand's suffix is the one lowercase word: AKs is suited, AKo is offsuit (academy-hand-accuracy.test.mjs).
        if (/^“[so]”[.,]?$/.test(word)) continue;
        const first = word.replace(/^[^A-Za-z0-9]+/, '').charAt(0);
        assert.doesNotMatch(first, /[a-z]/, `${slug} captions capitalize every word: ${word}`);
      }
    }
    for (const frame of script.frames) {
      assert.ok(frame.step && frame.cues.length > 0 && frame.visuals.length > 0, `${slug} frame ${frame.step}`);
    }
    // Estimated at the published pace of 2.6 words a second; the recorded clip is checked again below.
    assert.ok(buildClipTimeline(script).seconds <= 60, `${slug} stays within 60 seconds`);
  }
});

test('each script says only words its first lesson has taught (the clip glossary law)', () => {
  const taught = taughtThroughEachLesson();
  for (const [slug, script] of scripts) {
    if (script.kind === 'bonus') continue;
    const lessons = script.kind === 'foundation' ? [script.lesson || 'lesson-1-1-1'] : script.topics.map(lessonIdForTopic);
    const first = [...lessons].sort((a, b) => LESSON_ORDER.indexOf(a) - LESSON_ORDER.indexOf(b))[0];
    const { used, defined } = termsIn(clipCues(script).join(' '));
    const early = [...used].filter(([g]) => !taught.get(first).has(g) && !defined.has(g)).map(([, phrase]) => phrase);
    assert.deepEqual(early, [], `${slug} uses a term before lesson ${first} teaches it`);
  }
});

test('each lesson clip names exactly its lessons in its header, and keeps its published lessons', () => {
  const expected = {
    'your-turn': 'Phase 1 & 3 · Lessons 1.1.5, 1.3.3 & 3.3.3',
    'poker-formats-and-goals': 'Phase 1 · Lesson 1.3.5',
    'six-max-positions': 'Phase 1 · Lessons 1.4.1 To 1.4.5',
    'etiquette-and-floor-safety': 'Phase 2 · Lessons 2.3.1, 2.3.3 To 2.3.5, 2.4.3 & 2.4.4',
    'flop-textures-and-range-advantage': 'Phase 4 · Lessons 4.1.1 To 4.1.5',
    'value-betting-pot-control-and-raises': 'Phase 4 · Lessons 4.2.1 & 4.3.2 To 4.3.5',
    'continuation-betting-and-multiway': 'Phase 4 · Lessons 4.2.2 To 4.2.5 & 4.3.1',
    'semi-bluffs-blockers-and-river-reads': 'Phase 4 · Lessons 4.4.1 To 4.4.5',
    'tilt-reset-and-session-ritual': 'Phase 5 · Lessons 5.3.4 & 5.3.5',
    'lab-demo-floor-director-ruling-quiz': 'Interactive Mini-Lab · Live Casino Rulings',
    'omaha-two-cards': 'Graduate Bonus · PLO Trap Lab',
    'academy-welcome-zero-to-hero': 'Smarter.Poker Academy · Official Overview',
  };
  for (const [slug, script] of scripts) {
    if (script.kind === 'foundation') continue;
    if (script.audit) assert.equal(clipHeader(slug, script), expected[slug], `${slug} header`);
    // A library clip keeps the line it is published under; the render writes it back as the subtitle.
    if (script.kind === 'bonus') assert.equal(clipHeader(slug, script), bonusVideos.find((c) => c.slug === clipFile(slug)).subtitle, `${slug} header`);
    assert.ok(clipHeader(slug, script).length <= 62, `${slug} header fits its one line`);
    if (script.kind === 'lesson') {
      const header = clipHeader(slug, script);
      for (const id of script.topics.map(lessonIdForTopic)) {
        const n = numberOf(id);
        const inRange = [...header.matchAll(/(\d\.\d\.\d) To (\d\.\d\.\d)/g)].some(([, a, b]) => a.slice(0, 3) === n.slice(0, 3) && a <= n && n <= b);
        assert.ok(header.includes(n) || inRange, `${slug} header names lesson ${n}`);
      }
      const published = lessonVideos.find((c) => c.slug === clipFile(slug));
      assert.deepEqual(published.topics, script.topics, `${slug} plays in the lessons it was scripted for`);
    }
  }
  // The audit's specific fixes.
  assert.equal(COURSE1_CLIP_SCRIPTS['continuation-betting-and-multiway'].title, 'Continuation Betting: Small Bets, Big Bets And Several Opponents');
  assert.doesNotMatch(clipCues(COURSE1_CLIP_SCRIPTS['academy-welcome-zero-to-hero']).join(' '), /winning players|eight interactive/i);
  assert.doesNotMatch(bonusVideos.find((c) => c.slug === 'academy-welcome-zero-to-hero').title, /winning/i);
  assert.match(clipCues(COURSE1_CLIP_SCRIPTS['lab-demo-floor-director-ruling-quiz']).join(' '), /In Most Rooms/);
  assert.doesNotMatch(clipCues(COURSE1_CLIP_SCRIPTS['lab-demo-floor-director-ruling-quiz']).join(' '), /Always A Call/i);
  assert.doesNotMatch(clipCues(COURSE1_CLIP_SCRIPTS.pair).join(' '), /kicker/i, 'lesson 1.1.1 leaves kickers to 1.2.1');
  assert.doesNotMatch(clipCues(COURSE1_CLIP_SCRIPTS['best-five']).join(' '), /full house|straight/i, 'lesson 1.1.1 leaves the hand ladder to course 1.2');
  assert.doesNotMatch(clipCues(COURSE1_CLIP_SCRIPTS['poker-formats-and-goals']).join(' '), /any time|fifty-two/i);
  assert.match(clipCues(COURSE1_CLIP_SCRIPTS['poker-formats-and-goals']).join(' '), /Between Hands/);
  assert.match(clipCues(COURSE1_CLIP_SCRIPTS['tilt-reset-and-session-ritual']).join(' '), /Stop-Loss And A Time Limit/);
});

test('a clip whose words changed is English-only; a clip that kept its words keeps its Spanish track; each has its render\'s cache revision', () => {
  const filesOf = (kind, spanish) => scripts.filter(([, s]) => s.kind === kind && Boolean(s.spanish) === spanish).map(([slug]) => clipFile(slug)).sort();
  assert.deepEqual([...ENGLISH_ONLY_CLIP_SLUGS].sort(), [...filesOf('lesson', false), ...filesOf('bonus', false)].sort());
  assert.deepEqual([...ENGLISH_ONLY_FOUNDATION_CLIPS].sort(), filesOf('foundation', false));
  const es = JSON.parse(read('src/content/academy/videoCaptionsEs.json'));
  const revisionKey = Object.fromEntries(scripts.map(([slug, s]) => [`${s.kind === 'foundation' ? 'f' : 'c'}:${clipFile(slug)}`, slug]));
  for (const slug of ENGLISH_ONLY_CLIP_SLUGS) {
    assert.equal(clipHasSpanishCaptions(slug), false);
    assert.ok(!existsSync(join(ROOT, 'public/academy/clips', `${slug}.es.vtt`)), `${slug}.es.vtt is gone`);
    assert.equal(es[slug], undefined, `${slug} has no Spanish transcript`);
  }
  for (const id of ENGLISH_ONLY_FOUNDATION_CLIPS) {
    assert.equal(foundationHasSpanishCaptions(id), false);
    assert.ok(!existsSync(join(ROOT, 'public/academy/foundations', `${id}.es.vtt`)), `${id}.es.vtt is gone`);
    const media = foundationClipMedia(id, 'x');
    assert.deepEqual(Object.keys(media.captions), ['en'], `${id} offers English captions only`);
  }
  // Every clip, in both folders, is requested under the revision of its own render.
  for (const [slug, script] of scripts) {
    const file = clipFile(slug);
    assert.match(String(CLIP_REVISIONS[slug]), /^[0-9a-f]{10}$/, `${slug} has a render revision`);
    if (script.kind === 'foundation') {
      assert.equal(foundationMediaFilename(file, 'mp4'), `${file}.mp4?v=${CLIP_REVISIONS[slug]}`);
    } else {
      assert.equal(revisionKey[`c:${file}`], slug);
      assert.equal(academyMediaFilename(file, 'mp4'), `${file}.mp4?v=${CLIP_REVISIONS[slug]}`, `${slug} is requested under its render's revision`);
    }
  }
  assert.notEqual(academyMediaFilename('best-five', 'mp4'), foundationMediaFilename('best-five', 'mp4'), 'the two best-five clips have their own revisions');
  // A clip that kept its published English words keeps its Spanish captions.
  const spanish = scripts.filter(([, s]) => s.spanish);
  // 25 kept their words on 2026-12-11; meet-the-cards, suits and flush were then re-worded for the four-colour deck.
  assert.equal(spanish.length, 22);
  assert.ok(spanish.every(([, s]) => s.migrated), 'only clips moved in-house word for word keep a Spanish track');
  for (const [slug, script] of spanish) {
    const file = clipFile(slug);
    const track = read(`${dirOf(script)}/${file}.es.vtt`);
    assert.equal(vttCueTexts(track).length, clipCues(script).length, `${slug}: one Spanish cue per English cue`);
    assert.notDeepEqual(vttCueTexts(track), clipCues(script), `${slug}: the Spanish track is not a copy of the English one`);
    if (script.kind === 'foundation') {
      assert.ok(foundationHasSpanishCaptions(file));
      assert.deepEqual(Object.keys(foundationClipMedia(file, 'x').captions), ['en', 'es']);
    } else {
      assert.ok(clipHasSpanishCaptions(file));
      assert.equal(es[file].transcriptEs.length, clipCues(script).length, `${slug} keeps its Spanish transcript`);
    }
  }
  assert.deepEqual(Object.keys(es).sort(), spanish.filter(([, s]) => s.kind !== 'foundation').map(([slug]) => clipFile(slug)).sort(), 'no Spanish transcript without its track');
  // Moving a track onto a new recording changes its timing and nothing else.
  const sample = 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.000\nHola,\nmesa.\n\n2\n00:00:03.000 --> 00:00:04.000\nAdiós.\n';
  const moved = retimeVtt(sample, { cues: [{ start: 0.45, end: 1.5 }, { start: 2, end: 3.25 }] });
  assert.equal(moved, 'WEBVTT\n\n00:00:00.450 --> 00:00:01.500\nHola,\nmesa.\n\n00:00:02.000 --> 00:00:03.250\nAdiós.\n');
  assert.throws(() => retimeVtt(sample, { cues: [{ start: 0, end: 1 }] }), /2 cues but the recording has 1/);
  // The players hide the Spanish toggle and never request a Spanish file for an English-only clip.
  for (const rel of ['AcademyVideoLibrarySection.jsx', 'AcademyInlineVideoButton.jsx', 'AcademyWorkedExample.jsx']) {
    assert.match(read(`src/components/training/academy/${rel}`), /clipHasSpanishCaptions\(clip\.slug\)/, rel);
  }
});

test('every published clip\'s transcript is its captions and its stated seconds are its MP4 length', () => {
  for (const clip of [...lessonVideos, ...bonusVideos]) {
    const captions = vttCueTexts(read(`public/academy/clips/${clip.slug}.vtt`));
    assert.equal(captions.join(' '), clip.transcript.join(' '), `${clip.slug} transcript equals its captions`);
    const duration = mp4Duration(readFileSync(join(ROOT, 'public/academy/clips', `${clip.slug}.mp4`)));
    assert.equal(clip.seconds, statedSeconds(duration), `${clip.slug} states ${clip.seconds}s for a ${duration.toFixed(2)}s MP4`);
    assert.ok(duration <= 60.05, `${clip.slug} is at most 60 seconds`);
  }
});

test('every re-made clip is the narrated render of its current script', () => {
  const narration = JSON.parse(read('scripts/academy-video/course1ClipNarration.json'));
  assert.equal(narration.voice, 'af_heart');
  assert.match(narration.model, /^hexgrad\/Kokoro-82M@[0-9a-f]{40}$/);
  for (const [slug, script] of scripts) {
    const entry = narration.clips?.[slug];
    assert.ok(entry, `${slug} has a recording`);
    assert.equal(entry.hash, scriptHash(script), `${slug} was recorded from its current script`);
    assert.equal(entry.cues.length, clipCues(script).length);
    const timeline = buildClipTimeline(script, entry.cues);
    assert.ok(timeline.seconds <= 60, `${slug} recorded length ${timeline.seconds}s`);
    const dir = dirOf(script);
    const file = clipFile(slug);
    assert.equal(read(`${dir}/${file}.vtt`), clipVtt(timeline), `${slug} captions are timed to its recording`);
    if (script.spanish) {
      const track = read(`${dir}/${file}.es.vtt`);
      assert.equal(track, retimeVtt(track, timeline), `${slug} Spanish captions are timed to its recording`);
    }
    const movie = readFileSync(join(ROOT, dir, `${file}.mp4`));
    assert.ok(movie.indexOf('moov') > 0 && movie.indexOf('moov') < movie.indexOf('mdat'), `${slug} is faststart`);
    assert.ok(movie.includes('soun') && movie.includes('mp4a'), `${slug} has its narration track`);
    assert.equal(statedSeconds(mp4Duration(movie)), timeline.seconds, `${slug} MP4 length`);
    if (script.kind !== 'foundation') {
      assert.equal(readFileSync(join(ROOT, dir, `${file}.webp`)).toString('ascii', 8, 12), 'WEBP', `${slug} poster`);
      const list = script.kind === 'lesson' ? lessonVideos : bonusVideos;
      const published = list.find((c) => c.slug === file);
      assert.equal(published.title, script.title);
      assert.deepEqual(published.transcript, clipCues(script));
      assert.equal(published.seconds, timeline.seconds);
    }
  }
});

test('the re-shoot workflow narrates and renders on GitHub, commits only to a same-repository pull request, and never deploys', () => {
  const wf = read('.github/workflows/academy-course1-clips.yml');
  assert.doesNotMatch(wf, /^\s*schedule:/m, 'no scheduled trigger');
  assert.match(wf, /^\s*workflow_dispatch:/m);
  assert.match(wf, /^\s*pull_request:/m);
  assert.match(wf, /scripts\/academy-video\/course1ClipScripts\.mjs/, 'runs when a script changes');
  for (const part of ['course1ClipScriptsLessons', 'course1ClipScriptsLibrary', 'course1ClipChecks']) {
    assert.match(wf, new RegExp(`- 'scripts/academy-video/${part}\\.mjs'`), `runs when ${part}.mjs changes`);
  }
  assert.match(wf, /pip install -r scripts\/academy-voice\/requirements\.txt --extra-index-url https:\/\/download\.pytorch\.org\/whl\/cpu/, 'Kokoro installed as academy-voice.yml does');
  assert.match(wf, /librsvg2-bin/);
  assert.match(wf, /fonts-inter/);
  assert.match(wf, /renderCourse1Clips\.mjs --verify/, 'full decode check before committing');
  assert.match(wf, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/, 'never commits for a fork');
  assert.match(wf, /refs\/heads\/main/, 'never commits on main');
  assert.match(wf, /github-actions\[bot\]/);
  assert.doesNotMatch(wf, /vercel|deploy|supabase/i, 'renders and commits only; deploys nothing');
  const gate = read('.github/workflows/academy-regression-gate.yml');
  assert.match(gate, /__tests__\/academy-course1-clips\.test\.mjs/, 'this law runs in the Academy gate');
});

test('every published Course 1 clip was rendered from its whole current script, pictures included', async () => {
  const { COURSE1_CLIP_SCRIPTS } = await import('../scripts/academy-video/course1ClipScripts.mjs');
  const { pictureHash, readRenders } = await import('../scripts/academy-video/renderCourse1Clips.mjs');
  const renders = readRenders().clips || {};
  for (const [slug, script] of Object.entries(COURSE1_CLIP_SCRIPTS)) {
    assert.equal(renders[slug], pictureHash(script), `${slug}: re-render it (academy-course1-clips.yml)`);
  }
  // Players request each re-made clip under its render's revision, so a re-render is never served from an old cache.
  const { clipRevisionsSource } = await import('../scripts/academy-video/renderCourse1Clips.mjs');
  assert.equal(read('src/content/academy/clipRevisions.mjs'), clipRevisionsSource(), 'clipRevisions.mjs is generated from course1ClipRenders.json');
  assert.match(read('.github/workflows/academy-course1-clips.yml'), /src\/content\/academy\/clipRevisions\.mjs/, 'the re-shoot commits the new revisions');
  // A change to a picture alone changes the hash, so the plan re-renders the clip.
  const [slug, script] = Object.entries(COURSE1_CLIP_SCRIPTS)[0];
  const changed = JSON.parse(JSON.stringify(script));
  changed.title = script.title + ' ';
  assert.notEqual(pictureHash(changed), pictureHash(script), slug);
});

test('checking the big blind after two limps preserves the option to raise', () => {
  const script = COURSE1_CLIP_SCRIPTS['your-turn'];
  const buttons = script.frames[0].visuals.find(v => v.type === 'buttons').items;
  assert.deepEqual(buttons.map(v => v.label), ['Fold', 'Check', 'Raise']);
  assert.match(buttons[2].sub, /4 Total/);
  assert.match(clipCues(script).join(' '), /Check For Free Or Raise To At Least Four/);
});

test('the turn example separates the shortcut from twelve outs among 46 unseen cards', () => {
  const script = COURSE1_CLIP_SCRIPTS['price-a-draw'];
  const total = (100 * 12 / 46).toFixed(1) + '%';
  const visuals = JSON.stringify(script.frames.map(f => f.visuals));
  assert.ok(visuals.includes('12 / 46 ≈ ' + total));
  assert.ok(visuals.includes(total + ' Is Below 33.3%'));
  assert.match(clipCues(script).join(' '), /Rough Estimate Of Twenty-Four Percent/);
  assert.match(clipCues(script).join(' '), /No Further Betting/);
});
