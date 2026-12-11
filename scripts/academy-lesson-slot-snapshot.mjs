#!/usr/bin/env node
/**
 * Poker Academy lesson slot snapshot.
 *
 * Computes, for every lesson slot id, what the learner gets there: curriculum
 * title and placement, lesson headline and quick check, practice example,
 * beginner practice sequence, practice tools and first-table link on the
 * lesson page, video clips, felt spot, opening illustration, graded questions
 * that review the lesson, mastery lab links, first-table step and foundation
 * drills.
 *
 * It reads a source tree through its public modules and works on both key
 * schemes: the tree before lessonRegistry.mjs (everything keyed by slot id)
 * and the tree after it (everything keyed by topic and resolved through the
 * registry). __tests__/fixtures/academy-lesson-slot-snapshot.json was written
 * by running this against the pre-registry `integ` tree, and
 * __tests__/academy-lesson-registry.law.test.mjs asserts the current tree
 * reproduces it exactly.
 *
 *   node scripts/academy-lesson-slot-snapshot.mjs --root <tree> [--write <file>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from '@babel/parser';

const SLOT_ID = /^lesson-[1-5]-[1-4]-[1-5]$/;

function literal(node) {
  switch (node.type) {
    case 'StringLiteral':
    case 'NumericLiteral':
    case 'BooleanLiteral':
      return node.value;
    case 'ArrayExpression':
      return node.elements.map(literal);
    case 'ObjectExpression':
      return Object.fromEntries(node.properties.map((p) => [p.key.name ?? p.key.value, literal(p.value)]));
    case 'CallExpression':
      return literal(node.arguments[0]);
    default:
      throw new Error(`expected literal practice data, found ${node.type}`);
  }
}

function practiceTable(source) {
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] });
  const decl = ast.program.body
    .filter((n) => n.type === 'VariableDeclaration')
    .flatMap((n) => n.declarations)
    .find((d) => d.id.name === 'PRACTICE');
  return literal(decl.init);
}

// Every conditional block under "Practice Tools" in LessonReaderTools.jsx (split out of LessonCanvas.jsx), as
// [condition source, what it renders].
function canvasConditions(source) {
  // The summaries read their words from es/readerUi.mjs since the Spanish
  // course; older trees wrote them inline. Either marker opens the region.
  const marker = (...options) => options.map((text) => source.indexOf(text)).find((index) => index >= 0) ?? -1;
  const start = marker('<summary>Practice Tools</summary>', '<summary>{ui.practiceTools}</summary>');
  // The tools disclosure ends where the notes disclosure begins.
  const reviewNotes = ['Review Tips & My Notes', 'ui.reviewTipsNotes'].map((text) => source.indexOf(text, start)).filter((index) => index >= 0);
  const end = reviewNotes.length ? Math.min(...reviewNotes) : -1;
  const region = source.slice(start, end);
  const found = [];
  const re = /\{([^{}]*?(?:\blessonId\b|\bpracticeTools\b|\blessonHas|\bfirstTable)[^{}]*?)\s(&&|\?)\s*\(?\s*</g;
  for (let match; (match = re.exec(region));) {
    const after = region.slice(match.index + match[0].length - 1, match.index + match[0].length + 400);
    const name = /label="([^"]+)"/.exec(after.split('\n').slice(0, 3).join('\n'))?.[1]
      || /^<(\w+)/.exec(after)?.[1]
      || 'unknown';
    const drill = /query: \{ drill: ([^,]+), lesson/.exec(after)?.[1] || null;
    const link = /<Link[^>]*href="([^"]+)"/.exec(after.split('\n').slice(0, 2).join('\n'))?.[1] || null;
    const head = after.split('\n').slice(0, 3).join('\n');
    const tag = /felt-lab'/.test(head) ? (/drill:/.test(head) ? 'First Table Felt Lab Link' : 'Felt Spot Felt Lab Link')
      : link ? `Link ${link}` : name;
    found.push({ condition: match[1], name: tag, drill });
  }
  return found;
}

function evaluate(expression, scope) {
  // eslint-disable-next-line no-new-func
  return new Function(...Object.keys(scope), `return (${expression});`)(...Object.values(scope));
}

export async function computeLessonSlotSnapshot(root) {
  const load = (rel) => import(pathToFileURL(path.join(root, rel)).href);
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const has = (rel) => fs.existsSync(path.join(root, rel));

  const registry = has('src/content/academy/lessonRegistry.mjs') ? await load('src/content/academy/lessonRegistry.mjs') : null;
  const slotFor = (key) => (SLOT_ID.test(key) ? key : registry?.lessonIdForTopic(key) ?? `unknown:${key}`);

  const { ALL_LESSONS } = await load('src/content/academy/curriculum.js');
  const { getLessonContent } = await load('src/content/academy/lessonsIndex.js');
  const { ALL_ACADEMY_QUESTIONS } = await load('src/content/academy/questionBank.server.js');
  const { buildLessonReaderPages } = await load('src/components/training/academy/lessonReaderPages.mjs');
  const { resolveLessonFeltSpot } = await load('src/components/training/academy/labs/feltLabPracticePacks.js');
  const { lessonHasFeltSpot } = await load('src/components/training/academy/labs/feltLabSpotLessons.js');
  const { lessonHasBeginnerPractice } = await load('src/components/training/academy/beginnerPracticeLessons.mjs');
  const { FIRST_TABLE_SKILLS, firstTableLessonHref } = await load('src/lib/academy/firstTablePath.mjs');
  const { FOUNDATION_DRILLS } = await load('src/lib/academy/foundationPractice.mjs');
  const tools = has('src/components/training/academy/lessonPracticeTools.mjs')
    ? await load('src/components/training/academy/lessonPracticeTools.mjs')
    : null;

  const practice = Object.fromEntries(
    Object.entries(practiceTable(read('src/components/training/academy/AcademyBeginnerPractice.jsx')))
      .map(([key, value]) => [slotFor(key), value])
  );
  const clips = JSON.parse(read('src/content/academy/lessonVideos.json'));
  const clipSlotIds = (clip) => (clip.lessons || clip.topics || []).map(slotFor);
  const conditions = canvasConditions(read('src/components/training/academy/LessonReaderTools.jsx'));

  // Lab -> review lesson, read from the source of masteryIntelligence.js.
  const mastery = read('src/lib/academy/masteryIntelligence.js');
  const labLinks = [...mastery.matchAll(/^ {2}'([a-z-]+)': \{[\s\S]*?lesson(?:Id|Topic): '([a-z0-9-]+)',/gm)]
    .map(([, lab, key]) => [lab, slotFor(key)]);

  const snapshot = {};
  for (const meta of ALL_LESSONS) {
    const id = meta.id;
    const content = getLessonContent(id) || {};
    const firstPage = buildLessonReaderPages(content)[0] || {};
    // `section` is the page's position in the lesson, not part of its illustration.
    const { title: _title, copy: _copy, section: _section, ...illustration } = firstPage;
    const spot = resolveLessonFeltSpot(id);
    const scope = {
      lessonId: id,
      firstTableAction: true,
      practiceTools: tools ? tools.practiceToolsForLesson(id) : new Set(),
      firstTableDrill: tools ? tools.firstTableDrillForLesson(id) : null,
      lessonHasFeltSpot,
      lessonHasBeginnerPractice,
    };
    const shown = conditions.filter((c) => evaluate(c.condition, scope));
    snapshot[id] = {
      title: meta.title,
      courseId: meta.courseId,
      day: meta.day,
      previewFree: meta.previewFree === true,
      searchTerms: meta.searchTerms,
      headline: content.headline ?? null,
      quickCheckPrompt: content.quickCheck?.prompt ?? null,
      practiceExamplePrompt: content.transferExample?.prompt ?? null,
      practiceSequence: lessonHasBeginnerPractice(id) && practice[id]
        ? { title: practice[id].title, rounds: practice[id].rounds.length }
        : null,
      lessonPageTools: shown.map((c) => c.name).filter((name) => name !== 'AcademyBeginnerPractice' && name !== 'Beginner Practice'),
      firstTableDrill: shown.filter((c) => c.drill).map((c) => evaluate(c.drill, scope))[0] ?? null,
      videos: clips.filter((clip) => clipSlotIds(clip).includes(id)).map((clip) => clip.slug),
      feltSpot: lessonHasFeltSpot(id) && spot ? { packId: spot.packId, handId: spot.handId, note: spot.note } : null,
      openingIllustration: JSON.parse(JSON.stringify(illustration)),
      reviewedQuestionIds: ALL_ACADEMY_QUESTIONS.filter((q) => q.reviewLessonId === id).map((q) => q.id),
      masteryLabs: labLinks.filter(([, lessonId]) => lessonId === id).map(([lab]) => lab),
      firstTableSkill: FIRST_TABLE_SKILLS.filter((skill) => skill.id === id)
        .map((skill) => ({ label: skill.label, href: firstTableLessonHref(id) }))[0] ?? null,
      foundationDrills: Object.keys(FOUNDATION_DRILLS).filter((key) => FOUNDATION_DRILLS[key].lesson === id),
    };
  }
  return snapshot;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = (name) => {
    const index = process.argv.indexOf(name);
    return index > 0 ? process.argv[index + 1] : null;
  };
  const root = path.resolve(arg('--root') || process.cwd());
  const snapshot = await computeLessonSlotSnapshot(root);
  const text = JSON.stringify(snapshot, null, 2) + '\n';
  const out = arg('--write');
  if (out) fs.writeFileSync(out, text);
  else process.stdout.write(text);
}
