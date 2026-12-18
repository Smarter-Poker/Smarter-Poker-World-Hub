/**
 * POKER ACADEMY LESSON REGISTRY LAW (2026-12-09)
 *
 * Lesson ids are positional slots ('lesson-P-C-N'). Reordering lessons used to
 * mean rewriting a dozen lesson-keyed files plus a database remap. Now
 * src/content/academy/lessonRegistry.mjs is the one ordered list of slots, each
 * carrying a permanent topic key, and every per-lesson artifact is keyed by
 * topic and resolved through it.
 *
 * 1. Identity: the tree reproduces, slot for slot, what the pre-registry
 *    `integ` tree served (fixtures/academy-lesson-slot-snapshot.json, written
 *    by scripts/academy-lesson-slot-snapshot.mjs against that tree). If you
 *    intentionally change a pinned field (a title, headline, quick check,
 *    practice title, clip, spot, illustration or question link), regenerate
 *    the fixture with that script and say so in the commit.
 * 2. Every lesson-keyed table names only registry topics, and every topic
 *    appears exactly once in the registry.
 * 3. No literal slot id carries lesson identity outside the registry.
 * 4. A simulated reorder (two topics swapped in a copy of the registry)
 *    moves every keyed artifact with its topic and leaves every other slot
 *    untouched, and the remap generator emits the matching SQL.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from '@babel/parser';
import {
  LESSON_SLOTS,
  TOPIC_CONTENT_VOLUMES,
  LESSON_TOPIC_PATTERN,
  buildLessonSlots,
  buildLessonSlotRemap,
  lessonSlotRemapSql,
  lessonIdForTopic,
  topicForLessonId,
} from '../src/content/academy/lessonRegistry.mjs';
import { computeLessonSlotSnapshot } from '../scripts/academy-lesson-slot-snapshot.mjs';
import { ALL_LESSONS, LESSON_TOPIC_META } from '../src/content/academy/curriculum.js';
import { ALL_ACADEMY_QUESTIONS } from '../src/content/academy/questionBank.server.js';
import { BEGINNER_PRACTICE_TOPICS } from '../src/components/training/academy/beginnerPracticeLessons.mjs';
import { FELT_LAB_SPOT_TOPICS } from '../src/components/training/academy/labs/feltLabSpotLessons.js';
import { LESSON_SPOT_MAP } from '../src/components/training/academy/labs/feltLabPracticePacks.js';
import {
  LESSON_PRACTICE_TOOL_NAMES,
  PRACTICE_TOOLS_BY_TOPIC,
  FIRST_TABLE_DRILL_BY_TOPIC,
} from '../src/components/training/academy/lessonPracticeTools.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const FIXTURE = JSON.parse(read('__tests__/fixtures/academy-lesson-slot-snapshot.json'));
const TOPICS = new Set(LESSON_SLOTS.map((slot) => slot.topic));
const SLOT_LITERAL = /lesson-[1-5]-[1-4]-[1-5](?![0-9])/;

// Keys of a top-level object literal in a source file, by the "  'key': " lines
// at the given indent inside the named declaration.
function objectKeys(source, declaration, indent = '  ') {
  const start = source.indexOf(declaration);
  assert.ok(start >= 0, `missing ${declaration}`);
  const end = source.indexOf('\n}', start);
  return [...source.slice(start, end).matchAll(new RegExp(`^${indent}'([^']+)':`, 'gm'))].map((m) => m[1]);
}

// ─── 1. Identity ────────────────────────────────────────────────────────────

test('every slot serves exactly what the pre-registry tree served', async () => {
  const now = await computeLessonSlotSnapshot(ROOT);
  assert.deepEqual(Object.keys(now), Object.keys(FIXTURE), 'same slot ids in the same order');
  for (const id of Object.keys(FIXTURE)) assert.deepEqual(now[id], FIXTURE[id], id);
  // The fixture is not trivially empty: it pins the artifacts that moved to topic keys.
  const values = Object.values(FIXTURE);
  assert.equal(values.flatMap((v) => v.reviewedQuestionIds).length, ALL_ACADEMY_QUESTIONS.length);
  assert.equal(values.filter((v) => v.practiceSequence).length, BEGINNER_PRACTICE_TOPICS.length);
  assert.equal(values.filter((v) => v.feltSpot).length, FELT_LAB_SPOT_TOPICS.length);
  assert.equal(values.flatMap((v) => v.videos).length, 100);
  assert.equal(values.flatMap((v) => v.masteryLabs).length, 12);
  assert.equal(values.filter((v) => v.firstTableSkill).length, 5);
  assert.equal(values.filter((v) => v.firstTableDrill).length, 2);
  assert.ok(values.every((v) => v.headline && v.quickCheckPrompt && v.practiceExamplePrompt));
});

// ─── 2. Registry and topic-keyed tables ─────────────────────────────────────

test('the registry is the 100 positional slots in order, each with one unique topic', () => {
  const expected = [];
  for (let p = 1; p <= 5; p += 1) for (let c = 1; c <= 4; c += 1) for (let n = 1; n <= 5; n += 1) expected.push(`lesson-${p}-${c}-${n}`);
  assert.deepEqual(LESSON_SLOTS.map((slot) => slot.id), expected);
  assert.deepEqual(ALL_LESSONS.map((lesson) => lesson.id), expected, 'curriculum order comes from the registry');
  assert.equal(TOPICS.size, 100, 'every topic appears exactly once');
  for (const slot of LESSON_SLOTS) {
    assert.match(slot.topic, LESSON_TOPIC_PATTERN);
    assert.equal(lessonIdForTopic(slot.topic), slot.id);
    assert.equal(topicForLessonId(slot.id), slot.topic);
  }
  assert.equal(lessonIdForTopic('no-such-topic'), null);
  assert.throws(() => buildLessonSlots([{ id: 'lesson-1-1-1', day: 1, topic: 'a' }, { id: 'lesson-1-1-2', day: 1, topic: 'a' }]), /appears twice/);
  assert.throws(() => buildLessonSlots([{ id: 'lesson-1-1-1', day: 1, topic: 'a' }, { id: 'lesson-1-1-1', day: 1, topic: 'b' }]), /appears twice/);
});

test('each content volume holds exactly the topics the registry says it does', () => {
  const listed = Object.values(TOPIC_CONTENT_VOLUMES).flat();
  assert.equal(listed.length, 100);
  assert.deepEqual(new Set(listed), TOPICS);
  for (const [volume, topics] of Object.entries(TOPIC_CONTENT_VOLUMES)) {
    const source = read(`src/content/academy/phases/phase${volume}.js`);
    const keys = [...source.matchAll(/^ {2}'([a-z0-9-]+)': \{$/gm)].map((m) => m[1]);
    assert.deepEqual([...keys].sort(), [...topics].sort(), `phase${volume}.js keys`);
    assert.doesNotMatch(source, /^ {4}id: /m, `phase${volume}.js lessons take their id from the registry`);
  }
});

test('every lesson-keyed table names only registry topics', () => {
  const known = (keys, where) => {
    for (const key of keys) assert.ok(TOPICS.has(key), `${where}: unknown topic ${key}`);
    assert.equal(new Set(keys).size, keys.length, `${where}: duplicate topic`);
  };
  const all = (keys, where) => { known(keys, where); assert.equal(keys.length, 100, `${where} covers every lesson`); };

  all(Object.keys(LESSON_TOPIC_META), 'curriculum LESSON_TOPIC_META');
  all(objectKeys(read('src/content/academy/transferExamples.js'), 'const examples = {'), 'transferExamples.js');
  all(Object.keys(PRACTICE_TOOLS_BY_TOPIC), 'lessonPracticeTools.mjs');
  known(Object.keys(FIRST_TABLE_DRILL_BY_TOPIC), 'FIRST_TABLE_DRILL_BY_TOPIC');

  const illustrations = read('src/content/academy/readerIntroIllustrations.mjs');
  known([...objectKeys(illustrations, 'const cardExamples = {'), ...objectKeys(illustrations, 'const situations = {')], 'readerIntroIllustrations.mjs');
  known(objectKeys(read('src/components/training/academy/lessonReaderPages.mjs'), 'const tableSituations = {'), 'lessonReaderPages.mjs');

  const practiceAst = parse(read('src/components/training/academy/AcademyBeginnerPractice.jsx'), { sourceType: 'module', plugins: ['jsx'] });
  const practiceDecl = practiceAst.program.body.filter((n) => n.type === 'VariableDeclaration').flatMap((n) => n.declarations).find((d) => d.id.name === 'PRACTICE');
  const practiceKeys = practiceDecl.init.arguments[0].properties.map((p) => p.key.value);
  known(practiceKeys, 'AcademyBeginnerPractice.jsx');
  assert.deepEqual([...BEGINNER_PRACTICE_TOPICS].sort(), [...practiceKeys].sort(), 'beginnerPracticeLessons.mjs lists exactly the sequences that exist');

  known(FELT_LAB_SPOT_TOPICS, 'feltLabSpotLessons.js');
  const spotTopics = objectKeys(read('src/components/training/academy/labs/feltLabPracticePacks.js'), 'const LESSON_SPOT_BY_TOPIC = Object.freeze({');
  assert.deepEqual([...spotTopics].sort(), [...FELT_LAB_SPOT_TOPICS].sort());
  assert.deepEqual(Object.keys(LESSON_SPOT_MAP).sort(), FELT_LAB_SPOT_TOPICS.map(lessonIdForTopic).sort());

  const clips = JSON.parse(read('src/content/academy/lessonVideos.json'));
  known(clips.flatMap((clip) => clip.topics), 'lessonVideos.json');
  assert.ok(clips.every((clip) => !('lessons' in clip)), 'clips name lessons by topic only');

  const mastery = read('src/lib/academy/masteryIntelligence.js');
  known([...mastery.matchAll(/lessonTopic: '([a-z0-9-]+)'/g)].map((m) => m[1]), 'masteryIntelligence.js');
  assert.doesNotMatch(mastery, /lessonId: 'lesson-/);

  for (const q of ALL_ACADEMY_QUESTIONS) {
    assert.ok(TOPICS.has(q.reviewTopic), `${q.id} reviewTopic ${q.reviewTopic}`);
    assert.equal(q.reviewLessonId, lessonIdForTopic(q.reviewTopic), q.id);
  }
  assert.doesNotMatch(read('src/content/academy/questionBank.server.js'), SLOT_LITERAL);

  const canvas = read('src/components/training/academy/LessonCanvas.jsx');
  const used = new Set([...canvas.matchAll(/practiceTools\.has\('([a-z-]+)'\)/g)].map((m) => m[1]));
  assert.deepEqual([...used].sort(), [...LESSON_PRACTICE_TOOL_NAMES].sort(), 'every tool name renders and every rendered tool is named');
  for (const tools of Object.values(PRACTICE_TOOLS_BY_TOPIC)) for (const tool of tools) assert.ok(LESSON_PRACTICE_TOOL_NAMES.includes(tool), tool);
});

// ─── 3. No literal slot identity outside the registry ───────────────────────

// Justified exceptions. Each one is a position, not a lesson's identity.
const SLOT_LITERAL_EXCEPTIONS = new Map([
  // The default for a course page it cannot parse: the first slot of course
  // 1.1, the same positional rule ('lesson-P-C-1') it applies to every other
  // course. Not routed through the registry because a fortress test runs this
  // component in a CommonJS VM that cannot load the registry module.
  ['src/components/seo/AcademyContextualBridge.jsx', 1],
]);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      walk(rel, out);
    } else if (/\.(m?js|jsx|ts|tsx|json)$/.test(entry.name)) {
      out.push(rel);
    }
  }
  return out;
}

test('no source file names a lesson by its slot id except the registry', () => {
  // Tests, e2e specs, migrations, docs and generated audits are fixtures or history.
  const offenders = [];
  for (const rel of ['src', 'pages', 'scripts', 'lib'].filter((d) => fs.existsSync(path.join(ROOT, d))).flatMap((d) => walk(d))) {
    if (rel === path.join('src', 'content', 'academy', 'lessonRegistry.mjs')) continue;
    const count = (read(rel).match(new RegExp(SLOT_LITERAL.source, 'g')) || []).length;
    if (!count) continue;
    if (SLOT_LITERAL_EXCEPTIONS.get(rel) === count) continue;
    offenders.push(`${rel} (${count})`);
  }
  assert.deepEqual(offenders, []);
});

// ─── 4. A simulated reorder moves everything with its topic ─────────────────

const SLOT_FIELDS = ['courseId', 'day', 'previewFree'];
const topicView = (entry, newId) => {
  const view = { ...entry };
  for (const field of SLOT_FIELDS) delete view[field];
  if (view.firstTableSkill) {
    assert.match(view.firstTableSkill.href, new RegExp(`lesson=${newId}&`));
    view.firstTableSkill = { label: view.firstTableSkill.label };
  }
  return view;
};

test('swapping two topics in a copy of the registry moves every artifact with its topic', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'academy-reorder-'));
  try {
    for (const dir of ['src/content', 'src/lib/academy', 'src/lib/learn', 'src/components/training/academy']) {
      fs.cpSync(path.join(ROOT, dir), path.join(tmp, dir), { recursive: true });
    }
    // Satellite seat figures in Course 2 and /learn come from the Satellite
    // Calculator's own module, which lives outside the copied folders.
    for (const file of ['src/lib/poker/satelliteIcm.mjs', 'src/lib/research/satelliteFacts.mjs']) {
      fs.mkdirSync(path.dirname(path.join(tmp, file)), { recursive: true });
      fs.copyFileSync(path.join(ROOT, file), path.join(tmp, file));
    }
    fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(tmp, 'package.json'));
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'dir');

    // Cross-phase, cross-course, cross-day swaps covering practice sequences,
    // first-table drills, foundation drills, felt spots, videos, mastery
    // links, illustrations, tools and many graded-question review links.
    const swaps = [['the-five-actions', 'price-of-a-call'], ['before-your-first-visit', 'tournament-stack']];
    const registryFile = path.join(tmp, 'src/content/academy/lessonRegistry.mjs');
    let source = fs.readFileSync(registryFile, 'utf8');
    for (const [a, b] of swaps) {
      assert.equal(source.split(`topic: '${a}'`).length, 2);
      source = source.replace(`topic: '${a}'`, 'topic: \'__swap__\'').replace(`topic: '${b}'`, `topic: '${a}'`).replace('topic: \'__swap__\'', `topic: '${b}'`);
    }
    fs.writeFileSync(registryFile, source);

    const moved = await import(pathToFileURL(registryFile).href);
    const moves = new Map();
    for (const [a, b] of swaps) {
      moves.set(lessonIdForTopic(a), moved.lessonIdForTopic(a));
      moves.set(lessonIdForTopic(b), moved.lessonIdForTopic(b));
    }
    assert.equal(moves.size, 4);
    for (const [from, to] of moves) assert.notEqual(from, to);

    const after = await computeLessonSlotSnapshot(tmp);
    for (const id of Object.keys(FIXTURE)) {
      if (![...moves.values()].includes(id)) {
        assert.deepEqual(after[id], FIXTURE[id], `${id} did not move and must not change`);
      }
    }
    for (const [from, to] of moves) {
      assert.deepEqual(topicView(after[to], to), topicView(FIXTURE[from], from), `${from} -> ${to} carries its topic`);
      for (const field of SLOT_FIELDS) assert.deepEqual(after[to][field], FIXTURE[to][field], `${to}.${field} stays with the slot`);
    }

    // The per-phase loader finds a topic's text in its own volume after a cross-phase move.
    const { loadPhaseLessons } = await import(pathToFileURL(path.join(tmp, 'src/content/academy/phases/loadPhaseLessons.js')).href);
    const target = moved.lessonIdForTopic('price-of-a-call');
    const phase = await loadPhaseLessons(moved.lessonSlotForId(target).phaseId);
    assert.equal(phase[target].headline, FIXTURE[lessonIdForTopic('price-of-a-call')].headline);
    assert.equal(phase[target].id, target);
    assert.equal(phase[target].phaseNumber, moved.lessonSlotForId(target).phaseNumber);
    assert.equal(Object.keys(phase).length, 20);

    // The remap generator emits exactly these moves, in the two-step pattern.
    const remap = buildLessonSlotRemap(LESSON_SLOTS, moved.LESSON_SLOTS);
    assert.deepEqual(new Map(remap.map((r) => [r.oldId, r.newId])), moves);
    const sql = lessonSlotRemapSql(remap);
    for (const [from, to] of moves) assert.ok(sql.includes(`('${from}', '${to}')`), `${from} -> ${to}`);
    assert.match(sql, /SET lesson_id = 'moving:' \|\| m\.new_id/);
    assert.match(sql, /lesson_id = substr\(lesson_id, 8\),\n\s+course_id = 'course-' \|\| substr\(lesson_id, 15, 3\)/);
    assert.match(sql, /UPDATE public\.academy_review_queue q SET review_lesson_id = m\.new_id/);
    assert.match(sql, /RAISE EXCEPTION 'post-apply failed/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('the remap generator reports no move for an unchanged registry and refuses a changed topic set', () => {
  assert.deepEqual(buildLessonSlotRemap(LESSON_SLOTS, LESSON_SLOTS), []);
  assert.match(lessonSlotRemapSql([]), /No lesson changed slot/);
  const renamed = LESSON_SLOTS.map((slot, i) => (i === 0 ? { ...slot, topic: 'renamed-topic' } : slot));
  assert.throws(() => buildLessonSlotRemap(LESSON_SLOTS, renamed), /same topics/);
});
