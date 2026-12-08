/**
 * LAW: a Poker Academy clip never says a poker word its lesson has not taught.
 *
 * A narrated clip plays inside a lesson. If it says "kicker" or "all-in" in a
 * lesson that comes before the course teaches those words, a beginner is lost
 * exactly as if the lesson prose had said them. This applies the glossary
 * matcher of academy-lessons-teach-before-they-use.law.test.mjs (shared in
 * scripts/academy-video/clipGlossary.mjs) to every lesson-mapped clip: the 26
 * worked-example clips in lessonVideos.json and the narrated card clips in
 * public/academy/foundations. A term counts as taught when the course has
 * taught it by the clip's FIRST mapped lesson, or when the clip's own
 * narration defines it ("A Round Disc Called The Dealer Button").
 *
 * AWAITING_RESHOOT lists the clips whose recorded narration still breaks the
 * rule. Captions must equal the audio, so they cannot be corrected by editing
 * text: each needs a re-shoot, scripted in scripts/academy-video/reshootScripts.json
 * and explained in docs/academy-video-alignment-2026-12-09.md. Every entry must
 * still be a real violation, so the list cannot go stale: when a clip is
 * re-rendered, its entry here and its script must both go.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PHRASES,
  LESSON_ORDER,
  clipGlossaryViolations,
  lessonMappedClips,
  publishedLessonClips,
  reshootScripts,
  taughtThroughEachLesson,
  termsIn,
} from '../scripts/academy-video/clipGlossary.mjs';
import { lessonIdForTopic } from '../src/content/academy/lessonRegistry.mjs';

// Lessons are named by topic, so these assertions follow a lesson if it is reordered.
const slot = (topic) => {
  const id = lessonIdForTopic(topic);
  assert.ok(id, `${topic} is a registry topic`);
  return id;
};
// Both files name lessons by topic; these carry the resolved slot ids as `lessons`.
const lessonVideos = publishedLessonClips();
const reshoots = reshootScripts();

// clip slug -> glossary slugs its recorded narration uses before they are taught.
// Each one has a re-shoot script; remove the entry when the clip is re-rendered.
const AWAITING_RESHOOT = Object.freeze({
  // Plays in lesson 1.1.2; button and blinds are taught in 1.1.3, kickers in 1.2.1.
  'deal-to-pot': ['big-blind', 'blinds', 'dealer-button', 'kicker', 'small-blind'],
  // "Counterfeited" pocket fives: no lesson teaches counterfeiting.
  'best-five': ['counterfeited'],
  // Plays in lesson 1.3.1; all-in is taught in 1.3.3.
  'chips-and-side-pots': ['all-in'],
  // Plays in lesson 1.1.1; showdown is taught in 1.1.2.
  'hand-rankings-ladder': ['showdown'],
  // Plays in lesson 3.1.1; outs are taught in 3.1.3.
  'starting-hand-chart-and-dominance': ['outs'],
  // "Spotting counterfeited boards": no lesson teaches counterfeiting.
  'ten-graduation-spot-rehearsals': ['counterfeited'],
});

const sortByCourse = (ids) => [...ids].sort((a, b) => LESSON_ORDER.indexOf(a) - LESSON_ORDER.indexOf(b));

test('the clip matcher is the lesson law matcher', () => {
  const phrases = new Set(PHRASES.map((p) => p.phrase));
  for (const word of ['SPR', 'ICM', 'UTG', 'Cutoff', 'Pot Odds', 'C-Bet', 'Equity', 'Kicker', 'All-In']) {
    assert.ok(phrases.has(word), `${word} is checked`);
  }
  const co = PHRASES.find((p) => p.phrase === 'CO');
  co.regex.lastIndex = 0;
  assert.equal(co.regex.test('a co-worker'), false, 'abbreviations stay case-sensitive');
  // A clip that defines a term in its own narration teaches it.
  assert.ok(termsIn('A Round Disc Called The Dealer Button Marks The Deal.').defined.has('dealer-button'));
  assert.ok(!termsIn('You Sit On The Dealer Button.').defined.has('dealer-button'));
});

test('every narrated lesson clip is found and attached to a lesson, so none is skipped', () => {
  const clips = lessonMappedClips();
  assert.equal(clips.filter((c) => c.source === 'lessonVideos').length, lessonVideos.length);
  assert.equal(clips.filter((c) => c.source === 'foundations').length, 14);
  for (const clip of clips) assert.ok(clip.lessons.length > 0, `${clip.slug} plays in a lesson`);
});

test('lesson-mapped clip violations are exactly the clips awaiting a re-shoot, and each is still real', () => {
  const actual = {};
  for (const [slug, list] of Object.entries(clipGlossaryViolations())) actual[slug] = list.map((v) => v.slug).sort();
  const expected = {};
  for (const [slug, list] of Object.entries(AWAITING_RESHOOT)) expected[slug] = [...list].sort();
  assert.deepEqual(actual, expected,
    'A clip must not use a glossary term before its first lesson teaches it. Never add an entry to hide a new violation: remap the clip or re-shoot it. Remove an entry once the clip is re-rendered.');
});

test('every clip awaiting a re-shoot has a re-shoot script', () => {
  const scripted = new Set(reshoots.filter((r) => r.status === 'reshoot').map((r) => r.slug));
  for (const slug of Object.keys(AWAITING_RESHOOT)) assert.ok(scripted.has(slug), `${slug} has a re-shoot script`);
});

test('every re-shoot script is ready to record: taught words, caption-sized lines, under 60 seconds', () => {
  const taught = taughtThroughEachLesson();
  const current = new Map(lessonVideos.map((c) => [c.slug, c]));
  const slugs = new Set();
  for (const r of reshoots) {
    assert.ok(!slugs.has(r.slug), `${r.slug} is scripted once`);
    slugs.add(r.slug);
    assert.ok(['reshoot', 'new'].includes(r.status), `${r.slug} status`);
    assert.ok(r.reason && r.reason.length > 40, `${r.slug} says why`);
    assert.ok(r.title && r.lessons.length > 0, `${r.slug} has a title and lessons`);
    if (r.status === 'reshoot') {
      assert.ok(current.has(r.slug), `${r.slug} is a published clip`);
      assert.notDeepEqual(r.transcript, current.get(r.slug).transcript,
        `${r.slug} is already re-rendered: delete its script and its AWAITING_RESHOOT entry`);
    } else {
      assert.ok(!current.has(r.slug), `${r.slug} is already published: delete its script`);
    }
    const known = taught.get(sortByCourse(r.lessons)[0]);
    const { used, defined } = termsIn(r.transcript.join(' '));
    const early = [...used].filter(([slug]) => !known.has(slug) && !defined.has(slug)).map(([, phrase]) => phrase);
    assert.deepEqual(early, [], `${r.slug} script uses a term before its lesson teaches it`);
    let words = 0;
    for (const line of r.transcript) {
      assert.ok(line.length <= 88, `${r.slug} line fits one two-line caption cue: ${line}`);
      assert.doesNotMatch(line, /[–—]/, `${r.slug} has no en or em dash`);
      for (const word of line.split(/[\s-]+/).filter(Boolean)) {
        const first = word.replace(/^[^A-Za-z0-9]+/, '').charAt(0);
        assert.doesNotMatch(first, /[a-z]/, `${r.slug} captions capitalize every word: ${word}`);
      }
      words += line.split(/\s+/).filter(Boolean).length;
    }
    // Narration pace of the published clips is about 2.6 words a second.
    assert.equal(r.estimatedSeconds, Math.round(0.5 + words / 2.6), `${r.slug} estimate matches its word count`);
    assert.ok(r.estimatedSeconds <= 60, `${r.slug} stays within 60 seconds`);
  }
});

test('after the production pass every lesson has exactly one worked-example clip, and 5-4-5 has its own', () => {
  const mapping = new Map(lessonVideos.map((c) => [c.slug, c.lessons]));
  for (const r of reshoots) mapping.set(r.slug, r.lessons);
  const seen = new Map();
  for (const [slug, lessons] of mapping) {
    for (const id of lessons) {
      assert.ok(!seen.has(id), `${id} is mapped to both ${seen.get(id)} and ${slug}`);
      seen.set(id, slug);
    }
  }
  assert.deepEqual([...seen.keys()].sort(), [...LESSON_ORDER].sort(), 'all 100 lessons covered');
  const graduation = seen.get(slot('first-real-session'));
  assert.deepEqual(mapping.get(graduation), [slot('first-real-session')], 'the graduation lesson has a clip of its own');
  assert.notEqual(seen.get(slot('meet-the-cards')), 'hand-rankings-ladder', 'lesson 1 leaves the hand ladder to course 1.2');
});

test('clips are attached to the lessons their narration teaches (2026-12-09 remap)', () => {
  const bySlug = new Map(lessonVideos.map((c) => [c.slug, c.lessons]));
  // Deck, suits and cash versus tournament: lesson 1.3.5, not stack reading.
  assert.deepEqual(bySlug.get('poker-formats-and-goals'), [slot('choose-a-game-format')]);
  // Chip values and columns are what lesson 1.3.2 (read a stack) teaches.
  assert.ok(bySlug.get('chips-and-side-pots').includes(slot('read-a-stack')));
  // Lesson 3.1.5 is a preflop fold; the chart clip ends on folding weak aces early,
  // the draw clip is a turn decision priced with outs.
  assert.ok(bySlug.get('starting-hand-chart-and-dominance').includes(slot('fold-and-wait')));
  assert.ok(!bySlug.get('price-a-draw').includes(slot('fold-and-wait')));
});
