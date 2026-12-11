/**
 * LAW: every Poker Academy video matches the page it appears on.
 *
 * The Academy is for brand-new players. A video that teaches a different idea
 * from the page around it, sits on the wrong page, or is announced by a page
 * that has no video, loses exactly the learner the course is written for.
 * The audit behind this law is .agent/audits/2026-12-10-academy-video-page-audit.md.
 *
 * Every place the Academy shows a video, and what this file pins about it:
 *
 *   1. Worked-example clips (src/content/academy/lessonVideos.json), in each
 *      Course 1 lesson's "Worked Example & Video" disclosure: the clip exists,
 *      each lesson it names exists and has a worked example, no lesson has two
 *      clips, and the clip's narration says the idea its lesson teaches
 *      (LESSON_CONCEPTS: one phrase per lesson, found in BOTH the lesson text
 *      and the clip transcript). AWAITING_RERENDER lists the lessons whose clip
 *      does not yet say it; it must equal the real gaps, so it cannot go stale.
 *   2. Narrated card clips (public/academy/foundations) on Course 1 reader
 *      pages: each lands on exactly one page and names what that page teaches.
 *   3. Course 2 demonstrations (course2Demos.mjs) on Course 2 reader pages:
 *      each opens on the first page of its section, one per lesson, and says
 *      the idea of its lesson.
 *   4. Phase kickoff videos on the Academy home and course pages: both pages
 *      use the same map, and each video is that phase's kickoff with its days.
 *   5. Lab demo videos above each interactive lab (LabDispatcher.jsx): each
 *      lab plays the clip that shows what the lab practises.
 *   6. No orphan media files, and no page that tells the learner to watch a
 *      video it does not have.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { LESSON_SLOTS, topicForLessonId } from '../src/content/academy/lessonRegistry.mjs';
import { withClipLessonIds } from '../src/content/academy/lessonVideoLessons.mjs';
import { ACADEMY_PHASES } from '../src/content/academy/curriculum.js';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';
import { COURSE2_DEMOS, course2DemoFiles } from '../src/content/academy/course2/course2Demos.mjs';
import { COURSE2_LESSON_CONTENT } from '../src/content/academy/course2/course2Lessons.mjs';
import { COURSE2_DEMO_SCRIPTS } from '../scripts/academy-video/course2DemoScripts.mjs';
import { clipHasSpanishCaptions } from '../src/content/academy/englishOnlyClips.mjs';

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const lessonClips = withClipLessonIds(JSON.parse(read('src/content/academy/lessonVideos.json')));
const bonusClips = JSON.parse(read('src/content/academy/academyBonusVideos.json'));
const allClipSlugs = new Set([...lessonClips, ...bonusClips].map((clip) => clip.slug));

const lessonText = (lesson) => [
  lesson.headline, lesson.summary, lesson.workedExample,
  ...(lesson.sections || []).flatMap((s) => [s.heading, ...(s.paragraphs || []), ...(s.bullets || [])]),
].filter(Boolean).join(' ').toLowerCase();
const vttText = (rel) => read(rel).split('\n')
  .filter((line) => line && !/-->|^WEBVTT|^\d+$/.test(line)).join(' ').toLowerCase();

// One phrase per Course 1 lesson topic: the idea the lesson teaches, worded so
// it is found in the lesson text AND in its worked-example clip's narration.
const LESSON_CONCEPTS = Object.freeze({
  'meet-the-cards': /suit/,
  'how-a-hand-is-won': /showdown|fold/,
  'find-button-and-blinds': /small blind/,
  'follow-the-deal': /\bflop\b/,
  'the-five-actions': /\bcheck/,
  'spot-a-pair': /two pair/,
  'stronger-hands': /flush/,
  'best-five-cards': /play the board|best five/,
  'break-a-tie': /split|next card|odd chip/,
  'where-an-ace-fits': /wrap/,
  'count-your-chips': /printed value|colou?rs? differ/,
  'read-a-stack': /twenty/,
  'size-a-legal-raise': /minimum|re-raise/,
  'what-all-in-means': /side pot/,
  'choose-a-game-format': /cash game/,
  'find-your-seat': /cutoff/,
  'whose-turn-is-it': /acts? first/,
  'why-acting-last-helps': /\blast\b/,
  'play-from-the-button': /\blast\b/,
  'hands-by-position': /\bfive\b/,
  'read-a-hand-name': /suited/,
  'name-the-first-bets': /\blimp/,
  'name-bets-after-the-flop': /continuation bet/,
  'describe-the-board': /rainbow/,
  'table-talk': /\bmuck/,
  'call-with-one-chip': /oversized chip/,
  'bet-in-one-motion': /one motion/,
  'say-what-you-mean': /raise to/,
  'protect-your-cards': /on the felt|on top/,
  'show-for-the-pot': /face up/,
  'let-each-player-decide': /folded/,
  'move-chips-clearly': /in front of you/,
  'ask-for-a-ruling': /\bfloor\b/,
  'keep-the-game-moving': /\baction\b/,
  'take-your-seat-online': /online|time bank|turn indicator/,
  'before-your-first-visit': /buy-in/,
  'join-a-live-table': /wait for the big blind/,
  'stack-and-count-chips': /denomination/,
  'optional-rules': /straddle/,
  'rehearse-first-session': /buy-in|photo id|big blind/,
  'read-a-starting-hand-chart': /diagonal/,
  'compare-starting-hands': /straights? and flushes|suited/,
  'connected-cards': /connect/,
  'second-best-pair': /dominat/,
  'fold-and-wait': /better spot/,
  'be-first-to-raise': /\blimp/,
  'open-early-position': /under the gun/,
  'open-middle-position': /\bbehind\b/,
  'open-late-position': /\bbutton\b/,
  'opening-size': /limper/,
  'face-an-opening-raise': /stronger hand|respect/,
  'understand-a-re-raise': /three-bet/,
  'defend-the-big-blind': /posted/,
  'raise-after-raise-and-call': /squeeze/,
  'think-before-calling': /(?:three|3)-bet or fold/,
  'count-helpful-cards': /\bouts\b/,
  'estimate-a-draw': /percent/,
  'price-of-a-call': /\bprice\b/,
  'beyond-one-result': /long[ -](?:term|run)/,
  'stacks-and-the-pot': /stack-to-pot/,
  'what-the-flop-gave-you': /bucket/,
  'read-the-flop': /\bdry\b/,
  'paired-and-single-suit-boards': /paired|monotone|three (?:shared )?cards of one suit|three clubs/,
  'strongest-possible-hand': /raiser/,
  'groups-of-hands': /narrow/,
  'bet-with-a-purpose': /(?:worse|weaker) hand.{0,25}call/,
  'small-flop-bet': /\bsmall\b/,
  'larger-bet': /\bwet\b/,
  'check-behind': /\bcheck/,
  'several-opponents': /bluff/,
  'bet-again': /\brange\b/,
  'build-a-pot': /worse|weaker/,
  'small-river-value-bet': /\briver\b/,
  'medium-hand-control': /\bcheck/,
  'big-raise-reconsider': /\bfold/,
  'read-the-turn-card': /turn card|fourth (?:shared )?card/,
  'bluff-with-a-draw': /heart/,
  'bluff-candidate': /bluff candidate/,
  'who-to-bluff': /calling station|will not fold/,
  'decide-on-the-river': /\briver\b/,
  'playing-patterns': /how many hands/,
  'frequent-callers': /calling station|value bet/,
  'selective-opponents': /\bnit\b|believe their raises/,
  'frequent-raisers': /maniac|let them bet/,
  'comfortable-table': /\bleft\b/,
  'cash-games-and-tournaments': /big blinds/,
  'tournament-stack': /big blinds/,
  'short-stack': /all-in/,
  'money-bubble': /bubble/,
  'final-table': /final table/,
  'play-budget': /afford to lose/,
  'ups-and-downs': /\baces\b/,
  'review-the-decision': /decision/,
  'know-when-to-pause': /sit out/,
  'prepare-and-reflect': /one (?:skill|goal|focus)|warm-up/,
  'hand-checklist': /checklist|new card/,
  'record-a-hand': /every bet|in order/,
  'five-common-decisions': /dry flop|flush draw/,
  'five-new-situations': /calling station|bubble/,
  'first-real-session': /stop-loss|stop time|budget/,
});

// Lessons whose shared clip does not yet say the lesson's idea. The recorded
// narration is the caption text, so a gap cannot be fixed by editing words:
// the clip has to be re-made. The four gaps of the 2026-12-10 audit (2.3.5,
// 4.1.3, 4.4.1 and 5.3.5) were closed by the clips re-made from
// scripts/academy-video/course1ClipScripts.mjs, so none is pending. The test
// checks this list against the real gaps, so it cannot go stale.
const AWAITING_RERENDER = Object.freeze({});

test('every worked-example clip exists and plays only in real lessons, one clip per lesson', () => {
  const owner = new Map();
  for (const clip of lessonClips) {
    assert.ok(clip.title && clip.title.trim(), `${clip.slug} has a title`);
    assert.ok(clip.lessons.length > 0, `${clip.slug} plays in at least one lesson`);
    // A clip re-made after its Spanish track was recorded carries English captions only (englishOnlyClips.mjs).
    const exts = clipHasSpanishCaptions(clip.slug) ? ['mp4', 'webp', 'vtt', 'es.vtt'] : ['mp4', 'webp', 'vtt'];
    for (const ext of exts) {
      assert.ok(existsSync(join(ROOT, 'public/academy/clips', `${clip.slug}.${ext}`)), `${clip.slug}.${ext} exists`);
    }
    if (!clipHasSpanishCaptions(clip.slug)) {
      assert.ok(!existsSync(join(ROOT, 'public/academy/clips', `${clip.slug}.es.vtt`)), `${clip.slug} serves no out-of-date Spanish track`);
    }
    for (const id of clip.lessons) {
      assert.ok(!owner.has(id), `${id} shows both ${owner.get(id)} and ${clip.slug}`);
      owner.set(id, clip.slug);
      const lesson = ALL_LESSON_CONTENT[id];
      assert.ok(lesson?.workedExample, `${id} exists and has the worked example the clip sits under`);
    }
  }
  assert.deepEqual([...owner.keys()].sort(), LESSON_SLOTS.map((slot) => slot.id).sort(), 'every Course 1 lesson has its clip');
});

test('each lesson\'s clip says the idea that lesson teaches', () => {
  const topics = LESSON_SLOTS.map((slot) => slot.topic);
  assert.deepEqual(Object.keys(LESSON_CONCEPTS).sort(), [...topics].sort(), 'one concept per lesson topic');
  const gaps = {};
  for (const clip of lessonClips) {
    const words = clip.transcript.join(' ').toLowerCase();
    for (const id of clip.lessons) {
      const topic = topicForLessonId(id);
      const concept = LESSON_CONCEPTS[topic];
      assert.match(lessonText(ALL_LESSON_CONTENT[id]), concept, `${id} (${topic}) teaches ${concept}`);
      if (!concept.test(words)) gaps[topic] = clip.slug;
    }
  }
  assert.deepEqual(gaps, { ...AWAITING_RERENDER },
    'AWAITING_RERENDER must list exactly the lessons whose clip does not say their idea');
});

test('the clips fixed by the 2026-12-10 audit stay on the lessons they teach', () => {
  const lessonsOf = (slug) => lessonClips.find((clip) => clip.slug === slug).lessons.map(topicForLessonId);
  // Each lesson's own idea, not a neighbour's.
  assert.ok(lessonsOf('value-betting-pot-control-and-raises').includes('bet-with-a-purpose'));
  assert.ok(lessonsOf('continuation-betting-and-multiway').includes('bet-again'));
  assert.deepEqual(lessonsOf('first-real-session'), ['first-real-session']);
  assert.deepEqual(lessonsOf('meet-the-cards'), ['meet-the-cards']);
});

// The narrated card clips name what their page teaches.
const FOUNDATION_CONCEPTS = Object.freeze({
  'read-card': /queen of spades/,
  ranks: /\brank/,
  suits: /\bsuit/,
  deal: /\bflop\b/,
  'best-five': /five-card/,
  pair: /\bpair\b/,
  'high-card': /ace-\s?high/,
  'two-pair': /\bpair\b/,
  'three-kind': /\bset\b/,
  straight: /\bstraight\b/,
  flush: /\bflush\b/,
  'full-house': /full house/,
  quads: /\bquads\b/,
  'straight-flush': /straight flush/,
});

test('every narrated card clip opens on exactly one Course 1 page and names what that page teaches', () => {
  const placed = new Map();
  for (const [id, lesson] of Object.entries(ALL_LESSON_CONTENT)) {
    const authored = (lesson.sections || []).reduce((n, s) => n + (s.clips || []).length, 0);
    let found = 0;
    for (const page of buildLessonReaderPages(lesson)) {
      if (!page.videoId) continue;
      assert.ok(!placed.has(page.videoId), `${page.videoId} opens on two pages`);
      placed.set(page.videoId, id);
      found += 1;
      const pageWords = [page.title, page.copy, ...(page.blocks || []).map((b) => b.text),
        ...(page.examples || []).flatMap((e) => [e.label, e.note])].filter(Boolean).join(' ').toLowerCase();
      const concept = FOUNDATION_CONCEPTS[page.videoId];
      assert.ok(concept, `${page.videoId} has a concept`);
      assert.match(pageWords, concept, `the page under ${page.videoId} teaches it`);
      assert.match(vttText(`public/academy/foundations/${page.videoId}.vtt`), concept, `${page.videoId} captions name it`);
      assert.ok(existsSync(join(ROOT, 'public/academy/foundations', `${page.videoId}.mp4`)), `${page.videoId}.mp4 exists`);
    }
    if (authored) assert.ok(found >= authored, `${id}: every authored section clip lands on a page`);
  }
  const files = readdirSync(join(ROOT, 'public/academy/foundations')).filter((f) => f.endsWith('.mp4')).map((f) => f.slice(0, -4));
  assert.deepEqual([...placed.keys()].sort(), files.sort(), 'no card clip is left off every page');
  assert.deepEqual(Object.keys(FOUNDATION_CONCEPTS).sort(), files.sort());
});

// The idea each Course 2 demonstration shows, found in its lesson and its captions.
const COURSE2_CONCEPTS = Object.freeze({
  'c2-bankroll-buy-ins': /buy-ins/,
  'c2-shot-budget': /\bshot\b/,
  'c2-win-rate-range': /per 100/,
  'c2-rake-per-100': /per 100 hands/,
  'c2-seat-selection': /\bseat\b/,
  'c2-narrow-range': /\bcombos\b/,
  'c2-blockers': /\bblock/,
  'c2-betting-patterns': /\btiming\b/,
  'c2-stat-sample-size': /\bvpip\b/,
  'c2-isolate-recreational': /isolate/,
  'c2-tournament-stages': /big blinds/,
  'c2-icm-who-covers': /covers/,
  'c2-satellite-bounty': /\bbount/,
  'c2-plo-starting-hands': /\bnuts\b/,
  'c2-pot-sized-raise': /\bwrap\b/,
  'c2-tilt-reset-plan': /\btilt\b/,
  'c2-session-plan': /\bsleep\b/,
  'c2-weekly-study': /one focus/,
  'c2-hand-review-routine': /\breview/,
  'c2-process-goals': /process goal/,
});

test('each Course 2 demonstration opens on the first page of its section and shows its lesson\'s idea', () => {
  const lessons = new Set();
  for (const demo of COURSE2_DEMOS) {
    assert.ok(!lessons.has(demo.lessonId), `${demo.lessonId} has one demonstration`);
    lessons.add(demo.lessonId);
    const lesson = COURSE2_LESSON_CONTENT[demo.lessonId];
    assert.ok(lesson, `${demo.lessonId} exists`);
    assert.ok(lesson.sections[demo.section], `${demo.slug} section ${demo.section} exists`);
    const pages = buildLessonReaderPages(lesson);
    const hits = pages.filter((page) => page.video?.id === `course2:${demo.slug}`);
    assert.equal(hits.length, 1, `${demo.slug} opens on exactly one page`);
    const first = pages.find((page) => page.kind === 'teaching' && page.section === demo.section);
    assert.equal(hits[0], first, `${demo.slug} opens on the first page of section ${demo.section}`);
    const words = COURSE2_DEMO_SCRIPTS[demo.slug].map((frame) => `${frame.heading} ${frame.cue.en}`).join(' ').toLowerCase();
    const concept = COURSE2_CONCEPTS[demo.slug];
    assert.ok(concept, `${demo.slug} has a concept`);
    assert.match(lessonText(lesson), concept, `${demo.lessonId} teaches ${concept}`);
    assert.match(words, concept, `${demo.slug} shows ${concept}`);
    assert.match(`${demo.title.en} ${words}`.toLowerCase(), concept);
    for (const file of Object.values(course2DemoFiles(demo.slug)).flatMap((v) => (typeof v === 'string' ? [v] : Object.values(v)))) {
      assert.ok(existsSync(join(ROOT, 'public', file.split('?')[0])), `${file} exists`);
    }
  }
  assert.equal(lessons.size, Object.keys(COURSE2_LESSON_CONTENT).length, 'every Course 2 lesson has its demonstration');
  const served = new Set(readdirSync(join(ROOT, 'public/academy/course2')).map((f) => f.split('.')[0]));
  assert.deepEqual([...served].sort(), COURSE2_DEMOS.map((d) => d.slug).sort(), 'no orphan Course 2 media');
});

function objectLiteral(source, name) {
  const match = source.match(new RegExp(`const ${name} = (?:Object\\.freeze\\()?\\{([\\s\\S]*?)\\}\\)?;`));
  assert.ok(match, `${name} is declared`);
  return Object.fromEntries([...match[1].matchAll(/['"]?([\w-]+)['"]?\s*:\s*'([^']+)'/g)].map((m) => [m[1], m[2]]));
}

test('both Academy pages play the same phase kickoff, and each kickoff is that phase\'s video', () => {
  const home = objectLiteral(read('pages/hub/training/academy/index.js'), 'PHASE_KICKOFF_VIDEO_SLUGS');
  const course = objectLiteral(read('pages/hub/training/academy/[phaseId]/[courseId].js'), 'PHASE_KICKOFF_VIDEO_SLUGS');
  assert.deepEqual(home, course);
  assert.deepEqual(Object.keys(home).map(Number), ACADEMY_PHASES.map((phase) => phase.number));
  for (const phase of ACADEMY_PHASES) {
    const clip = bonusClips.find((c) => c.slug === home[phase.number]);
    assert.ok(clip, `phase ${phase.number} kickoff ${home[phase.number]} exists`);
    assert.match(clip.title, new RegExp(`^Phase ${phase.number} Kickoff:`));
    const [first, last] = phase.dayRange;
    assert.match(clip.subtitle, new RegExp(`Phase ${phase.number} · Days ${first} To ${last}$`), `${clip.slug} days match the phase`);
  }
});

// Each lab plays the clip that shows what the lab practises.
const EXPECTED_LAB_DEMOS = Object.freeze({
  'felt-lab': 'lab-demo-felt-lab-training-wheels',
  'showdown-judge': 'lab-demo-showdown-judge-speed-arena',
  'chip-stack-speed': 'lab-demo-chip-stack-five-second-count',
  'table-flow': 'deal-to-pot',
  'position-radar': 'lab-demo-position-radar-drill',
  'lingo-decoder': 'lab-demo-lingo-decoder-challenge',
  'floor-ruling': 'lab-demo-floor-director-ruling-quiz',
  'hand-matrix': 'lab-demo-hand-matrix-snap-drill',
  'pot-odds-outs': 'lab-demo-pot-odds-rule-of-4-and-2',
  'board-texture': 'flop-textures-and-range-advantage',
  'plo-variant-trap': 'omaha-two-cards',
  'villain-story': 'semi-bluffs-blockers-and-river-reads',
});

test('each interactive lab plays the video of what it practises', () => {
  const source = read('src/components/training/academy/labs/LabDispatcher.jsx');
  const demos = objectLiteral(source, 'LAB_DEMO_VIDEO_SLUGS');
  const labs = Object.keys(objectLiteral(source.replace(/dynamicLab\(\(\) => import\('\.\/(\w+)'\)\)/g, "'$1'"), 'LAB_COMPONENTS'));
  assert.deepEqual(demos, { ...EXPECTED_LAB_DEMOS });
  for (const [lab, slug] of Object.entries(demos)) {
    assert.ok(labs.includes(lab), `${lab} is a lab`);
    assert.ok(allClipSlugs.has(slug), `${slug} is a published clip`);
  }
  // The table-flow lab walks one hand from the blinds to the pot in Course 1.1.
  const tableFlowCourse = ACADEMY_PHASES.flatMap((p) => p.courses).find((c) => c.labId === 'table-flow');
  assert.equal(tableFlowCourse.id, 'course-1-1');
  const dealToPot = lessonClips.find((c) => c.slug === 'deal-to-pot');
  assert.ok(dealToPot.lessons.every((id) => id.startsWith('lesson-1-1-')), 'deal-to-pot teaches Course 1.1');
  // The six-max orbit clip is about opening ranges by seat; no lab plays it.
  assert.ok(!Object.values(demos).includes('lab-demo-six-max-orbit-simulator'));
  assert.doesNotMatch(source, /Watch Club Arena Demo/, 'the button names what it plays');
});

test('every published clip file belongs to a listed video, and the library lists every video', () => {
  const served = new Set(readdirSync(join(ROOT, 'public/academy/clips')).map((f) => f.split('.')[0]));
  assert.deepEqual([...served].sort(), [...allClipSlugs].sort(), 'no orphan or missing clip files');
  const library = read('src/components/training/academy/AcademyVideoLibrarySection.jsx');
  assert.match(library, /videos: \[\.\.\.bonusVideos, \.\.\.lessonVideos\]/, 'the library shows every clip');
});

test('no page tells the learner to watch a video it does not have', () => {
  const ASKS = /\b(?:watch|play|see) (?:the|this) (?:video|clip|demo(?:nstration)?)\b|\b(?:in|from) the (?:video|clip)\b|\b(?:video|clip) (?:above|below)\b/i;
  const withClip = new Set(lessonClips.flatMap((clip) => clip.lessons));
  const lessons = [...Object.values(ALL_LESSON_CONTENT), ...Object.values(COURSE2_LESSON_CONTENT)];
  for (const lesson of lessons) {
    for (const page of buildLessonReaderPages(lesson)) {
      const words = [page.title, page.copy, ...(page.blocks || []).map((b) => b.text)].join(' ');
      if (!ASKS.test(words)) continue;
      assert.ok(page.video || page.videoId || withClip.has(lesson.id), `${lesson.id} "${page.title}" asks for a video it does not have`);
    }
  }
});
