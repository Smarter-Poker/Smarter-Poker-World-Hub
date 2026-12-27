// LAW: every teaching page of the Poker Academy reader carries a working
// interactive activity, in Course 1, Course 2 and the Spanish edition of
// Course 1 (teachingPageActivities.mjs, AcademyPageActivity.jsx). A page uses
// its hand-authored activity (src/content/academy/activities) when one
// exists and a generated one otherwise; the generator checks below run on the
// generated activity of every page so it stays a sound fallback.
//
// Proves, for every teaching page in both courses and both languages:
//   - an activity exists, its answer is one of its options, and option ids,
//     labels, prompt and explanation are present and distinct;
//   - Spanish pages get Spanish text with the same kind, option ids, option
//     order, answer, numbers and card codes as the English page;
//   - the poker math is right, recomputed here independently of the builder;
//   - figure and recall answers really come from the page they are asked on;
//   - every card an activity draws is in its chapter's offline download set;
//   - the component checks answers, explains them, resets, and is accessible.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSON_CONTENT } from '../src/content/academy/course2/course2Lessons.mjs';
import { buildLessonReaderPages, figureRepeatsACard } from '../src/components/training/academy/lessonReaderPages.mjs';
import { createSpanishLoader, lessonForCourseLang } from '../src/content/academy/es/loadSpanish.mjs';
import * as activities from '../src/components/training/academy/teachingPageActivities.mjs';
import { cardAccessibleName, cardImageLabel } from '../src/components/training/academy/cardAccessibleName.mjs';
import { evaluateBestHand, evaluateFiveCards, normalizeCardCode, resolveShowdown } from '../src/lib/academy/showdownEvaluator.js';
import { chapterCardAssets } from '../src/lib/academy/offlineReaderPack.mjs';
import { resolveArenaCardUrl } from '../src/lib/clubArenaCardUrl.js';

const { activityAnswerIds, activityCardCodes, activityCopy, alterableFigures, authoredTeachingActivity, buildTeachingActivity,
  isActivitySolution, lessonTeachingActivities } = activities;
const ROOT = process.cwd();
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const A = 'src/components/training/academy/';

const COURSE1 = Object.values(ALL_LESSON_CONTENT);
const COURSE2 = Object.values(COURSE2_LESSON_CONTENT);

const KINDS = new Set(['card-suit', 'tap-card', 'suit-count', 'hand-notation', 'best-hand', 'best-hand-omaha', 'showdown',
  'chip-total', 'math-result', 'math-parts', 'button-seat', 'acts-last', 'situation', 'figure', 'recall',
  'choice', 'multi', 'order', 'truefalse', 'scenario']);

async function spanishCourse1() {
  const loader = createSpanishLoader();
  const byTopic = {};
  for (const phase of [1, 2, 3, 4, 5]) Object.assign(byTopic, await loader.lessonsForPhase('phase-' + phase));
  return COURSE1.map((lesson) => lessonForCourseLang(lesson, 'es', byTopic));
}

// `authored: false` gives the generated fallback for every page.
function catalog(lessons, lang, options = {}) {
  return lessons.map((lesson) => {
    const pages = buildLessonReaderPages(lesson);
    return { lesson, pages, activities: lessonTeachingActivities(pages, lesson.id, lang, options) };
  });
}
const GENERATED = { authored: false };

const pageTexts = (page) => [page.copy, ...(page.blocks || []).map((block) => block.text)].filter((text) => typeof text === 'string' && text.trim());
const code = (raw) => normalizeCardCode(raw);
const unique = (list) => [...new Set(list.map(code))];
const RANKS = '23456789TJQKA';

let SPANISH;
let SPANISH_GENERATED;
let SPANISH_LESSONS;
const spanishLessons = async () => (SPANISH_LESSONS ||= await spanishCourse1());
const spanish = async () => (SPANISH ||= catalog(await spanishLessons(), 'es'));
const spanishGenerated = async () => (SPANISH_GENERATED ||= catalog(await spanishLessons(), 'es', GENERATED));

function assertValidActivity(activity, where, lang) {
  assert.ok(activity, `${where}: no activity`);
  assert.ok(KINDS.has(activity.kind), `${where}: unknown kind ${activity.kind}`);
  assert.equal(activity.lang, lang, where);
  assert.ok(activity.prompt.trim().length > 5, `${where}: prompt`);
  assert.ok(activity.explanation.trim().length > 5, `${where}: explanation`);
  assert.ok(activity.options.length >= 2, `${where}: needs at least two options`);
  const ids = activity.options.map((option) => option.id);
  assert.equal(new Set(ids).size, ids.length, `${where}: option ids repeat`);
  const labels = activity.options.map((option) => option.label.trim());
  assert.ok(labels.every(Boolean), `${where}: blank option`);
  assert.equal(new Set(labels).size, labels.length, `${where}: two options read the same: ${labels.join(' | ')}`);
  const answers = activityAnswerIds(activity);
  assert.ok(answers.length >= 1 && answers.every((id) => ids.includes(id)), `${where}: answer ${answers} is not an option`);
  if (activity.kind === 'multi') {
    assert.ok(answers.length >= 2 && answers.length < ids.length, `${where}: multi needs 2+ right and 1+ wrong`);
  } else if (activity.kind === 'order') {
    assert.deepEqual([...answers].sort(), [...ids].sort(), `${where}: order covers every option`);
    assert.notDeepEqual(ids, answers, `${where}: an order task never starts solved`);
  } else {
    assert.ok(activities.isActivityAnswer(activity, activity.answerId));
    assert.ok(ids.filter((id) => id !== activity.answerId).every((id) => !activities.isActivityAnswer(activity, id)));
  }
  assert.ok(isActivitySolution(activity, answers), `${where}: the answer solves the activity`);
  assert.doesNotMatch(activity.prompt + activity.explanation + labels.join(' '), /\u2014/, `${where}: no em dashes in activity text`);
}

test('every teaching page in Course 1 and Course 2 has a valid activity (1,117 pages)', () => {
  let course1 = 0;
  let course2 = 0;
  for (const [lessons, count] of [[COURSE1, (n) => { course1 += n; }], [COURSE2, (n) => { course2 += n; }]]) {
    for (const { lesson, pages, activities: list } of catalog(lessons, 'en')) {
      assert.equal(list.length, pages.length);
      let teaching = 0;
      pages.forEach((page, index) => {
        const where = `${lesson.id} page ${index + 1}`;
        if (page.kind !== 'teaching') {
          assert.equal(list[index], null, `${where}: question pages keep their own graded question`);
          return;
        }
        teaching++;
        assertValidActivity(list[index], where, 'en');
        assert.equal(list[index].id, `${lesson.id}:page-${index + 1}`);
      });
      count(teaching);
    }
  }
  // Pinned with the reader's own page count (academy-reader-coverage.test.mjs).
  assert.equal(course1, 940);
  assert.equal(course2, 177);
  assert.equal(course1 + course2, 1117);
});

test('every Spanish teaching page has a Spanish activity with the same ids, order, answer, numbers and cards (940 pages)', async () => {
  const english = catalog(COURSE1, 'en');
  const es = await spanish();
  let teaching = 0;
  let translated = 0;
  es.forEach(({ lesson, pages, activities: list }, lessonIndex) => {
    const en = english[lessonIndex];
    assert.equal(lesson.id, en.lesson.id);
    assert.equal(lesson.lang, 'es', `${lesson.id} has a Spanish overlay`);
    assert.equal(pages.length, en.pages.length, lesson.id);
    pages.forEach((page, index) => {
      if (page.kind !== 'teaching') return;
      teaching++;
      const where = `${lesson.id} page ${index + 1} (es)`;
      const a = en.activities[index];
      const b = list[index];
      assertValidActivity(b, where, 'es');
      assert.equal(b.id, a.id, where);
      assert.equal(b.kind, a.kind, where);
      assert.equal(b.answerId, a.answerId, where);
      assert.deepEqual(activityAnswerIds(b), activityAnswerIds(a), where);
      assert.equal(Boolean(b.authored), Boolean(a.authored), `${where}: authored in one language only`);
      assert.deepEqual(b.options.map((option) => option.id), a.options.map((option) => option.id), where);
      assert.deepEqual(b.options.map((option) => option.card || null), a.options.map((option) => option.card || null), where);
      assert.deepEqual(b.options.map((option) => option.cards || null), a.options.map((option) => option.cards || null), where);
      assert.deepEqual(b.cards, a.cards, where);
      const spot = (x) => x.scenario && { ...x.scenario, position: null, note: null };
      assert.deepEqual(spot(b) ?? null, spot(a) ?? null, `${where}: scenario cards and numbers differ from English`);
      assert.deepEqual(b.math ?? null, a.math ?? null, `${where}: numbers differ from English`);
      assert.equal(b.prompt === a.prompt, false, `${where}: prompt is not Spanish`);
      if (b.options.some((option, i) => option.label !== a.options[i].label)) translated++;
    });
  });
  assert.equal(teaching, 940);
  // Seat codes, notation, street names (flop, turn, river) and plain numbers
  // read the same in both languages; every other option list is translated.
  // Authored activities use more number and street answers than the generated
  // ones did, so fewer option lists carry translatable words.
  assert.ok(translated >= 760, `only ${translated} Spanish option lists differ from English`);
  const es0 = activityCopy('es');
  assert.equal(es0.title, 'Actividad Rápida');
  assert.equal(es0.reset, 'Reiniciar');
  assert.equal(activityCopy('en').title, 'Quick Activity');
});

function omahaBest(hole, board) {
  let best = null;
  for (let a = 0; a < hole.length; a++) for (let b = a + 1; b < hole.length; b++) {
    for (let c = 0; c < board.length; c++) for (let d = c + 1; d < board.length; d++) for (let e = d + 1; e < board.length; e++) {
      const result = evaluateFiveCards([hole[a], hole[b], board[c], board[d], board[e]]);
      if (!best || result.score > best.score) best = result;
    }
  }
  return best;
}

function verifyMath(activity, page, pages, pageIndex, where) {
  const cards = Array.isArray(page.cards) ? { board: page.cards } : page.cards || {};
  const hero = unique(cards.hero || []);
  const board = unique(cards.board || []);
  const villain = unique(cards.villain || []);
  const answer = activity.options.find((option) => option.id === activity.answerId);
  switch (activity.kind) {
    case 'card-suit': {
      const [only] = activity.cards;
      assert.equal(activity.answerId, only[1], where);
      break;
    }
    case 'tap-card': {
      const shown = unique([...(page.examples || []).flatMap((example) => example.cards), ...hero, ...board, ...villain]);
      assert.deepEqual(activity.options.map((option) => option.card).sort(), [...shown].sort(), `${where}: the options are the cards on the page`);
      assert.ok(activity.prompt.includes(cardAccessibleName(activity.answerId, undefined, activity.lang)), `${where}: the prompt names the answer card`);
      break;
    }
    case 'suit-count':
      assert.equal(Number(activity.answerId), new Set(activity.cards.map((c) => c[1])).size, where);
      break;
    case 'hand-notation': {
      const [x, y] = activity.cards;
      const expected = x[0] === y[0] ? 'pair' : x[1] === y[1] ? 'suited' : 'offsuit';
      assert.equal(activity.answerId, expected, where);
      const [high, low] = [x, y].sort((p, q) => RANKS.indexOf(q[0]) - RANKS.indexOf(p[0]));
      const written = expected === 'pair' ? high[0] + low[0] : high[0] + low[0] + (expected === 'suited' ? 's' : 'o');
      assert.equal(answer.label, written, where);
      break;
    }
    case 'best-hand': {
      const result = evaluateBestHand([...hero, ...board]);
      assert.equal(activity.answerId, 'category-' + result.category, where);
      assert.ok(hero.length === 2 || hero.length === 0, where);
      break;
    }
    case 'best-hand-omaha': {
      assert.equal(hero.length, 4, where);
      const result = omahaBest(hero, board);
      assert.equal(activity.answerId, 'category-' + result.category, where);
      break;
    }
    case 'showdown': {
      const result = resolveShowdown(hero, villain, board);
      assert.equal(activity.answerId, { A: 'hero', B: 'villain', split: 'split' }[result.winner], where);
      break;
    }
    case 'chip-total': {
      const total = page.chips.reduce((sum, chip) => sum + (chip.count ?? 1) * chip.denomination, 0);
      assert.equal(Number(answer.label.replace(/,/g, '')), total, where);
      for (const option of activity.options) {
        if (option.id !== 'total') assert.notEqual(Number(option.label.replace(/,/g, '')), total, where);
      }
      break;
    }
    case 'math-result':
    case 'math-parts':
      assert.equal(answer.label, page.mathBox.result, `${where}: the answer is the authored result`);
      for (const option of activity.options) if (option.id !== activity.answerId) assert.notEqual(option.label, page.mathBox.result, where);
      break;
    case 'button-seat':
      assert.equal(activity.answerId, 'BTN', where);
      break;
    case 'acts-last': {
      const order = ['SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO', 'BTN'];
      const ids = activity.options.map((option) => option.id);
      assert.equal(activity.answerId, ids.reduce((last, seat) => order.indexOf(seat) > order.indexOf(last) ? seat : last), where);
      break;
    }
    case 'situation': {
      const pair = page.situation[Number(activity.answerId.split('-')[1])];
      assert.equal(answer.label, pair[1], where);
      assert.ok(activity.prompt.includes(pair[0]), where);
      break;
    }
    case 'figure': {
      const text = pageTexts(page).join(' ');
      assert.ok(text.includes(answer.label), `${where}: the answer is the page's own sentence`);
      for (const option of activity.options) {
        if (option.id !== 'page') assert.ok(!text.includes(option.label), `${where}: an altered figure must not be on the page`);
      }
      const [authored, ...changed] = activity.math.values;
      assert.ok(changed.every((value) => value !== authored && value > 0), where);
      assert.ok(alterableFigures(answer.label).some((figure) => figure.value === authored), where);
      break;
    }
    case 'recall': {
      const own = pageTexts(page).join(' ');
      assert.ok(own.includes(answer.label), `${where}: the answer comes from this page`);
      for (const option of activity.options) {
        if (option.id === activity.answerId) continue;
        const source = pages[Number(option.id.split('-')[1]) - 1];
        assert.ok(source && source !== page && pageTexts(source).join(' ').includes(option.label), `${where}: a distractor comes from another page`);
        assert.ok(!own.includes(option.label), `${where}: a distractor also appears on this page`);
      }
      break;
    }
    default:
      assert.fail(`${where}: unverified kind ${activity.kind}`);
  }
}

test('the generated poker math, figures and recall answers are right on every page in both languages', async () => {
  const kinds = {};
  for (const { lesson, pages, activities: list } of [...catalog(COURSE1, 'en', GENERATED), ...catalog(COURSE2, 'en', GENERATED), ...await spanishGenerated()]) {
    pages.forEach((page, index) => {
      const activity = list[index];
      if (!activity) return;
      kinds[activity.kind] = (kinds[activity.kind] || 0) + 1;
      verifyMath(activity, page, pages, index, `${lesson.id} page ${index + 1} (${activity.lang})`);
    });
  }
  // Every page type in the course is covered by a data-driven activity.
  for (const kind of ['tap-card', 'suit-count', 'hand-notation', 'best-hand', 'best-hand-omaha', 'showdown', 'chip-total',
    'math-result', 'acts-last', 'situation', 'figure', 'recall']) {
    assert.ok(kinds[kind] > 0, `no ${kind} activity`);
  }
  // Content pages with a figure are asked about it; recall is the remainder.
  assert.ok(kinds.figure > 400 && kinds.recall < kinds.figure * 3, JSON.stringify(kinds));
});

test('activities never ask what has not been taught yet', () => {
  for (const { lesson, activities: list } of [...catalog(COURSE1, 'en'), ...catalog(COURSE1, 'en', GENERATED)]) {
    const [, phase, course] = lesson.id.match(/^lesson-(\d)-(\d)-\d$/).map(Number);
    for (const activity of list.filter(Boolean)) {
      if (activity.kind.startsWith('best-hand')) assert.ok(phase > 1 || course >= 2, `${activity.id}: hand rankings come in Course 1.2`);
      if (activity.kind === 'hand-notation') assert.ok(phase >= 2, `${activity.id}: notation comes in Lesson 2.1.1`);
    }
  }
});

test('the answer is not always in the same place and the order is stable', () => {
  const positions = [0, 0, 0, 0];
  for (const { lesson, pages, activities: list } of catalog([...COURSE1, ...COURSE2], 'en')) {
    list.forEach((activity, index) => {
      if (!activity) return;
      assert.deepEqual(buildTeachingActivity(pages, index, { lessonId: lesson.id, lang: 'en' }), activity, 'deterministic');
    });
  }
  for (const { lesson, pages, activities: list } of catalog([...COURSE1, ...COURSE2], 'en', GENERATED)) {
    list.forEach((activity, index) => {
      if (!activity) return;
      const again = buildTeachingActivity(pages, index, { lessonId: lesson.id, lang: 'en', authored: false });
      assert.deepEqual(again, activity, 'deterministic');
      const at = activity.options.findIndex((option) => option.id === activity.answerId);
      positions[Math.min(at, 3)]++;
    });
  }
  const total = positions.reduce((a, b) => a + b, 0);
  // No position holds the answer on more than 40% of pages, and each of the
  // first three holds it on at least 12%.
  assert.ok(positions.every((n) => n < total * 0.4) && positions.slice(0, 3).every((n) => n > total * 0.12), positions.join(','));
});

test('the figure rules leave labels, names and notation alone', () => {
  const values = (text) => alterableFigures(text).map((figure) => figure.value);
  assert.deepEqual(values('Course 2.1 and Lesson 3 cover a 1/2 game with 13x13 cells.'), []);
  assert.deepEqual(values('A 3-bet, 6-max, 15-to-1, 5-high and A-2-3-4-5 are names.'), []);
  assert.deepEqual(values('Hands like K5s, 86s, A8o and 33+ are notation; T♠ and 9♥ are cards.'), []);
  assert.deepEqual(values('Tier 5 and Nivel 3 are labels; in 2026 nothing changed.'), []);
  assert.deepEqual(values('Call 2.5 to win 6.5: you need 38.5%, about 1,326 combos, against a top-15% range.'), [2.5, 6.5, 38.5, 1326, 15]);
  assert.deepEqual(activities.alteredFigures({ value: 38.5, text: '38.5' }).map((f) => f.text), ['77.0', '19.3', '115.5']);
  assert.deepEqual(activities.alteredFigures({ value: 1326, text: '1,326' }).map((f) => f.text), ['2,652', '663', '3,978']);
  assert.deepEqual(activities.alteredFigures({ value: 2, text: '2' }).map((f) => f.text), ['4', '3', '6']);
  assert.deepEqual(activities.alteredFigures({ value: 1, text: '1' }).map((f) => f.text), ['2', '3', '4']);
});

test('the offline chapter pack holds every card face an activity draws, in both languages', async () => {
  const es = await spanish();
  let cards = 0;
  for (const phase of [1, 2, 3, 4, 5]) {
    const lessons = Object.fromEntries(COURSE1.filter((lesson) => lesson.id.startsWith(`lesson-${phase}-`)).map((lesson) => [lesson.id, lesson]));
    assert.equal(Object.keys(lessons).length, 20);
    const assets = new Set(chapterCardAssets(lessons));
    const esLessons = [...es, ...await spanishGenerated()].filter(({ lesson }) => lesson.id.startsWith(`lesson-${phase}-`));
    for (const { pages, activities: list } of [...catalog(Object.values(lessons), 'en'), ...catalog(Object.values(lessons), 'en', GENERATED), ...esLessons]) {
      void pages;
      for (const activity of list) {
        for (const card of activityCardCodes(activity)) {
          cards++;
          const suit = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }[card[1]];
          const rank = card[0] === 'T' ? '10' : card[0].toLowerCase();
          for (const deck of ['4color', '2color']) {
            const url = resolveArenaCardUrl(suit, rank, deck);
            assert.ok(assets.has(url), `${activity.id}: ${url} is missing from the phase ${phase} offline pack`);
          }
          assert.ok(fs.existsSync(path.join(ROOT, 'public', resolveArenaCardUrl(suit, rank, '2color'))), `${card}: 2-color art exists`);
        }
      }
    }
  }
  assert.ok(cards > 100, `activities draw ${cards} cards`);
  assert.match(read('src/lib/academy/offlineReaderPack.mjs'), /lessonActivityCardCodes\(pages, lesson\.id\)/);
  // Authored option cards and scenario tables count as drawn cards.
  const spot = authoredTeachingActivity({ type: 'scenario', prompt: 'p', scenario: { heroCards: ['As', 'Kd'], board: ['2c', '7h', 'Ts'], villainCards: ['Qs', 'Qh'] },
    options: [{ id: 'a', label: 'x', cards: ['3d'] }, { id: 'b', label: 'y' }], answer: 'a', explain: 'e' }, { id: 'x:page-1', lang: 'en' });
  assert.deepEqual([...activityCardCodes(spot)].sort(), ['2c', '3d', '7h', 'As', 'Kd', 'Qh', 'Qs', 'Ts']);
});

test('the reader renders the activity on teaching pages and the component is accessible', () => {
  const canvas = read(A + 'LessonCanvas.jsx');
  // The activity code loads after the page (first-load JS budget): the
  // component, the generator and the activity index come in one deferred
  // load, never as static imports of the reader.
  assert.doesNotMatch(canvas, /^import [^\n]*(?:AcademyPageActivity|teachingPageActivities|authoredActivityCards)[^\n]*$/m,
    'the reader does not statically import the activity code');
  const load = canvas.slice(canvas.indexOf('function loadActivityRuntime()'), canvas.indexOf('function useActivityRuntime()'));
  for (const file of ["'./AcademyPageActivity'", "'./teachingPageActivities.mjs'", "'../../../content/academy/activities/authoredActivityCards.mjs'"]) {
    assert.ok(load.includes('import(' + file + ')'), 'deferred load of ' + file);
  }
  assert.match(load, /activityRuntimeLoading = null;\s*throw error;/, 'a failed load can be tried again');
  const hook = canvas.slice(canvas.indexOf('function useActivityRuntime()'), canvas.indexOf('let glossaryHighlighter'));
  assert.match(hook, /tries < ACTIVITY_LOAD_TRIES\) timer = setTimeout\(attempt/, 'retries a failed load');
  assert.match(hook, /window\.addEventListener\('online', again\)/, 'and tries again when the connection returns');
  // It still works offline once a chapter is saved: the offline manifest
  // lists every chunk an Academy file loads this way, and the reader is one.
  const Manifest = require(path.join(ROOT, 'src/lib/build/academyReaderManifest.js'));
  for (const issuer of ['/repo/' + A + 'LessonCanvas.jsx', 'C:\\repo\\src\\components\\training\\academy\\LessonCanvas.jsx']) {
    assert.equal(Manifest.isAcademyOrigin({ module: { resource: issuer } }), true, issuer);
  }
  assert.match(read('src/lib/build/academyReaderManifest.js'), /for \(const group of compilation\.chunkGroups\)[\s\S]{0,400}for \(const chunk of group\.chunks\) add\(chunk\.files/);
  // Until the activity is ready the teaching page keeps room for it, hidden
  // from screen readers, and the text-fit measurement leaves that room out.
  assert.match(canvas, /page\.kind === 'teaching' && activityPending && !pageActivities\[pageNumber - 1\] &&\s*<div className=\{reader\.activityHold\} data-activity-hold="" aria-hidden="true" \/>/);
  assert.match(canvas, /const activityPending = !activityToolsFailed && \(!activityTools \|\| !authoredReady\);/);
  assert.match(read(A + 'LessonReader.module.css'), /\.activityHold \{[^}]*min-height: 24rem/);
  assert.match(read(A + 'useReaderTextFit.js'), /filter\(child => !child\.hasAttribute\('data-activity-hold'\)\)/);
  // The lesson's activity file is asked for at once, by the group the lesson id names.
  assert.match(canvas, /activityTools \? activityTools\.AUTHORED_ACTIVITY_INDEX\[authoredKey\]\?\.group : authoredGroupForLesson\(lesson\?\.id\)/);
  assert.match(canvas, /lessonTeachingActivities\(pages, lesson\?\.id, lesson\?\.lang === 'es' \? 'es' : 'en', \{ entries: authoredEntries \}\)/);
  assert.match(canvas, /page\.kind === 'teaching' && pageActivities\[pageNumber - 1\] &&\s*<AcademyPageActivity key=\{pageActivities\[pageNumber - 1\]\.id\}/);

  const view = read(A + 'AcademyPageActivity.jsx');
  assert.match(view, /role="group" aria-labelledby=\{promptId\}/);
  assert.match(view, /type="button"[^>]*data-option-id=\{option\.id\}[\s\S]{0,80}aria-pressed=\{selected\}/);
  assert.match(view, /role="status" aria-live="polite"/);
  assert.match(view, /cardAccessibleName\(option\.card, undefined, activity\.lang\)/, 'card options are named in words');
  assert.match(view, /aria-label=\{copy\.resetLabel\}/);
  assert.doesNotMatch(view, /\u2014/);

  const css = read(A + 'AcademyActivities.module.css');
  assert.match(css, /\.activityOption \{[^}]*min-height: 44px/);
  assert.match(css, /\.activityReset \{[^}]*min-height: 44px/);
  assert.match(css, /\.activityOption:focus-visible, \.activityReset:focus-visible, \.activityCheck:focus-visible \{ outline: 3px solid/);
  assert.match(css, /\.activityCheck \{[^}]*min-height: 44px/);
  assert.match(css, /\.scenarioFigures \{ display: flex; flex-wrap: wrap/, 'the scenario figures wrap on a 375px phone');
  assert.match(view, /aria-pressed=\{selected\}/);
  assert.match(view, /data-activity-action="check"/);
  assert.match(view, /data-activity-action="try-again"/);
  assert.match(view, /data-activity-action="undo"/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.pageActivity \*/);
  assert.match(css, /\.activityCards, \.activityCardOptions \{ display: flex; flex-wrap: wrap/, 'cards wrap on a 375px phone');
  assert.match(css, /\.activityOptionText \{[^}]*overflow-wrap: anywhere/);
  // The reader makes each card wrapper a size container, which shrinks to
  // nothing without a width of its own. Activity cards set one, with more
  // specificity than the reader's rule, so they never show as a dot.
  const reader = read(A + 'LessonReader.module.css');
  if (/\[role="img"\]\[data-suit\] \{[^}]*container-type: inline-size/.test(reader)) {
    assert.match(css, /\.pageActivity :is\(\.activityCards, \.activityCardRow\) \[role="img"\]\[data-suit\] \{[^}]*width: clamp\(/,
      'shown and scenario cards carry their own width inside the reader');
    assert.match(css, /\.pageActivity :is\(\.activityCardFace, \.activityOption \.activityCardRow\) \[role="img"\]\[data-suit\] \{[^}]*width: clamp\(/,
      'tap-a-card options carry their own width inside the reader');
  }
  assert.doesNotMatch(css, /minmax\(\d{3}px,/);
  assert.doesNotMatch(css, /#(?:ffd700|fbbf24|f59e0b|eab308|facc15|a855f7|8b5cf6|7c3aed|c084fc|ec4899|f472b6|db2777|d946ef|ff00ff)\b/i);
});

const textOf = (node) => typeof node === 'string' ? node : (node.children || []).map(textOf).join('');

function loadActivityComponent() {
  const absPath = path.join(ROOT, A + 'AcademyPageActivity.jsx');
  const { outputText } = ts.transpileModule(read(A + 'AcademyPageActivity.jsx'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: absPath,
  });
  const React = require('react');
  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (specifier.endsWith('.module.css')) return new Proxy({}, { get: (_t, key) => String(key) });
    if (specifier === './AcademyLessonCard') {
      // Named exactly as AcademyLessonCard.jsx names a card (cardImageLabel).
      return { __esModule: true, default: ({ rank, suit, lang, highlighted, context }) => React.createElement('span', { role: 'img', 'aria-label': cardImageLabel(rank, suit, { lang, highlighted, context }) }) };
    }
    if (specifier.includes('cardAccessibleName.mjs')) return { cardAccessibleName };
    if (specifier.includes('teachingPageActivities.mjs')) return activities;
    return require(specifier);
  };
  new vm.Script(`(function(exports, require, module) {\n${outputText}\n})`, { filename: absPath })
    .runInThisContext()(mod.exports, localRequire, mod);
  return mod.exports.default;
}

test('the activity checks an answer at once, explains it, allows a retry and resets', async () => {
  const React = require('react');
  const TestRenderer = require('react-test-renderer');
  const { act } = TestRenderer;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const Activity = loadActivityComponent();
  const lesson = ALL_LESSON_CONTENT['lesson-1-1-2'];
  const es = (await spanish()).find(({ lesson: l }) => l.id === 'lesson-1-1-2');
  for (const [pages, lang] of [[buildLessonReaderPages(lesson), 'en'], [es.pages, 'es']]) {
    const copy = activityCopy(lang);
    const tap = lessonTeachingActivities(pages, lesson.id, lang).find((activity) => activity?.kind === 'tap-card');
    assert.ok(tap, 'lesson 1.1.2 has a tap-the-card activity');
    let root;
    await act(async () => { root = TestRenderer.create(React.createElement(Activity, { activity: tap })); });
    const buttons = () => root.root.findAll((node) => node.type === 'button' && node.props['data-option-id']);
    const reset = () => root.root.find((node) => node.type === 'button' && node.props['aria-label'] === copy.resetLabel);
    const status = () => root.root.findAll((node) => node.props.role === 'status');
    assert.equal(buttons().length, tap.options.length);
    assert.equal(status().length, 0);
    assert.equal(reset().props.disabled, true);
    for (const button of buttons()) assert.match(button.props['aria-label'], lang === 'es' ? / de (picas|corazones|diamantes|tréboles)/ : / of (spades|hearts|diamonds|clubs)/);

    const wrong = buttons().find((button) => button.props['data-option-id'] !== tap.answerId);
    await act(async () => { wrong.props.onClick(); });
    assert.equal(wrong.props['aria-pressed'], true);
    assert.equal(buttons().find((b) => b.props['data-option-id'] === wrong.props['data-option-id']).props['data-outcome'], 'retry');
    const retryText = textOf(status()[0]);
    assert.ok(retryText.includes(copy.retryLead.trim()) && retryText.includes(tap.explanation), 'wrong answers are explained');

    const right = buttons().find((button) => button.props['data-option-id'] === tap.answerId);
    await act(async () => { right.props.onClick(); });
    assert.equal(buttons().find((b) => b.props['data-option-id'] === tap.answerId).props['data-outcome'], 'correct');
    assert.match(buttons().find((b) => b.props['data-option-id'] === tap.answerId).props['aria-label'], new RegExp(', ' + copy.correct + '$'));
    assert.ok(textOf(status()[0]).includes(copy.correctLead.trim()));

    await act(async () => { reset().props.onClick(); });
    assert.equal(status().length, 0);
    assert.ok(buttons().every((button) => button.props['aria-pressed'] === false && button.props['data-outcome'] === undefined));
    assert.equal(reset().props.disabled, true);

    const section = root.root.find((node) => node.type === 'section');
    assert.equal(section.props.lang, lang);
    assert.equal(section.props['data-academy-activity'], 'tap-card');
    await act(async () => { root.unmount(); });
  }

  // A text activity renders its labels as text in the option buttons.
  const pages = buildLessonReaderPages(ALL_LESSON_CONTENT['lesson-3-4-3']);
  const figure = lessonTeachingActivities(pages, 'lesson-3-4-3', 'en', { authored: false }).find((activity) => activity?.kind === 'figure');
  let root;
  await act(async () => { root = TestRenderer.create(React.createElement(Activity, { activity: figure })); });
  const labels = root.root.findAll((node) => node.type === 'button' && node.props['data-option-id'])
    .map((button) => textOf(button));
  assert.deepEqual(labels, figure.options.map((option) => option.label));
  await act(async () => { root.unmount(); });
});

// Authored activity fixtures, in both languages, with identical ids, order,
// answers, cards and numbers (the contract in src/content/academy/activities).
const AUTHORED_FIXTURES = {
  multi: {
    en: { type: 'multi', prompt: 'Which of these hands are pocket pairs?', options: [{ id: 'a', label: 'Two Aces' }, { id: 'b', label: 'Ace King' },
      { id: 'c', label: 'Two Sevens' }, { id: 'd', label: 'Queen Jack' }], answer: ['a', 'c'], explain: 'A pocket pair is two cards of the same rank.',
    wrong: { b: 'Ace King is two different ranks.' } },
    es: { type: 'multi', prompt: '¿Cuáles de estas manos son pares en mano?', options: [{ id: 'a', label: 'Dos Ases' }, { id: 'b', label: 'As Rey' },
      { id: 'c', label: 'Dos Sietes' }, { id: 'd', label: 'Reina Jota' }], answer: ['a', 'c'], explain: 'Un par en mano son dos cartas del mismo valor.',
    wrong: { b: 'As Rey son dos valores distintos.' } },
  },
  order: {
    en: { type: 'order', prompt: 'Put the betting rounds in order.', options: [{ id: 'a', label: 'Preflop' }, { id: 'b', label: 'Flop' },
      { id: 'c', label: 'Turn' }, { id: 'd', label: 'River' }], answer: ['a', 'b', 'c', 'd'], explain: 'Preflop, then flop, turn and river.' },
    es: { type: 'order', prompt: 'Ordena las rondas de apuestas.', options: [{ id: 'a', label: 'Preflop' }, { id: 'b', label: 'Flop' },
      { id: 'c', label: 'Turn' }, { id: 'd', label: 'River' }], answer: ['a', 'b', 'c', 'd'], explain: 'Preflop, luego flop, turn y river.' },
  },
  scenario: {
    en: { type: 'scenario', prompt: 'You are on the button. What is your play?', scenario: { position: 'BTN', heroCards: ['As', 'Ks'], board: ['Qs', '7s', '2d'],
      pot: 12, toCall: 4, stack: 96, note: 'One opponent bets.' }, options: [{ id: 'a', label: 'Fold' }, { id: 'b', label: 'Call' }, { id: 'c', label: 'Raise' }],
    answer: 'c', explain: 'Two overcards and the nut flush draw are strong enough to raise.', wrong: { a: 'Folding gives up a very strong draw.' } },
    es: { type: 'scenario', prompt: 'Estás en el botón. ¿Cuál es tu jugada?', scenario: { position: 'BTN', heroCards: ['As', 'Ks'], board: ['Qs', '7s', '2d'],
      pot: 12, toCall: 4, stack: 96, note: 'Un rival apuesta.' }, options: [{ id: 'a', label: 'Retirarte' }, { id: 'b', label: 'Igualar' }, { id: 'c', label: 'Subir' }],
    answer: 'c', explain: 'Dos sobrecartas y el proyecto de color máximo son suficientes para subir.', wrong: { a: 'Retirarte abandona un proyecto muy fuerte.' } },
  },
  truefalse: {
    en: { type: 'truefalse', prompt: 'A flush beats a straight.', options: [{ id: 't', label: 'True' }, { id: 'f', label: 'False' }], answer: 't',
      explain: 'A flush ranks above a straight.' },
    es: { type: 'truefalse', prompt: 'Un color le gana a una escalera.', options: [{ id: 't', label: 'Verdadero' }, { id: 'f', label: 'Falso' }], answer: 't',
      explain: 'El color está por encima de la escalera.' },
  },
};

async function renderActivity(React, TestRenderer, Activity, activity, props = {}) {
  let root;
  await TestRenderer.act(async () => { root = TestRenderer.create(React.createElement(Activity, { activity, ...props })); });
  const options = () => root.root.findAll((node) => node.type === 'button' && node.props['data-option-id']);
  const option = (id) => options().find((button) => button.props['data-option-id'] === id);
  const action = (name) => root.root.findAll((node) => node.type === 'button' && node.props['data-activity-action'] === name)[0];
  const status = () => root.root.findAll((node) => node.props.role === 'status');
  const click = async (button) => { await TestRenderer.act(async () => { button.props.onClick(); }); };
  return { root, options, option, action, status, click };
}

test('authored multi, order, scenario and true or false activities work in English and Spanish', async () => {
  const React = require('react');
  const TestRenderer = require('react-test-renderer');
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const Activity = loadActivityComponent();
  for (const lang of ['en', 'es']) {
    const copy = activityCopy(lang);
    const build = (type) => authoredTeachingActivity(AUTHORED_FIXTURES[type][lang], { id: `lesson-1-1-1:page-${type}`, lang });
    const results = [];
    const onResult = (id, correct) => results.push([id, correct]);

    // multi: toggle, check, targeted feedback, try again, solve.
    const multi = build('multi');
    assertValidActivity(multi, 'multi ' + lang, lang);
    let ui = await renderActivity(React, TestRenderer, Activity, multi, { onResult, score: { right: 1, tried: 2, streak: 0 } });
    const scoreLine = ui.root.root.find((node) => node.props['data-activity-score'] === 'true');
    assert.equal(textOfRoot(scoreLine), copy.streak(1, 2, 0), 'the lesson score line shows');
    assert.equal(ui.action('check').props.disabled, true, 'nothing selected yet');
    await ui.click(ui.option('a'));
    await ui.click(ui.option('b'));
    assert.equal(ui.option('a').props['aria-pressed'], true);
    await ui.click(ui.option('b'));
    assert.equal(ui.option('b').props['aria-pressed'], false, 'tapping again unselects');
    await ui.click(ui.option('b'));
    await ui.click(ui.action('check'));
    assert.equal(ui.option('a').props['data-outcome'], 'correct');
    assert.equal(ui.option('b').props['data-outcome'], 'retry');
    assert.equal(ui.option('c').props['data-outcome'], 'missed');
    let said = textOfRoot(ui.status()[0]);
    assert.ok(said.includes(AUTHORED_FIXTURES.multi[lang].wrong.b) && said.includes(multi.explanation) && said.includes(copy.multiMissed));
    assert.deepEqual(results.at(-1), [multi.id, false]);
    await ui.click(ui.action('try-again'));
    assert.equal(ui.status().length, 0);
    for (const id of ['c', 'a']) await ui.click(ui.option(id));
    await ui.click(ui.action('check'));
    assert.ok(textOfRoot(ui.status()[0]).includes(copy.correctLead.trim()));
    assert.equal(ui.action('try-again'), undefined);
    assert.equal(results.length, 1, 'only the first answer counts toward the score');
    await TestRenderer.act(async () => { ui.root.unmount(); });

    // order: place, undo, check, correct order shown, retry and solve.
    const order = build('order');
    assertValidActivity(order, 'order ' + lang, lang);
    ui = await renderActivity(React, TestRenderer, Activity, order, { onResult });
    const shown = ui.options().map((b) => b.props['data-option-id']);
    assert.notDeepEqual(shown, ['a', 'b', 'c', 'd'], 'never starts solved');
    for (const id of ['b', 'a']) await ui.click(ui.option(id));
    assert.equal(ui.option('b').props.disabled, true, 'a placed option is used');
    await ui.click(ui.action('undo'));
    assert.equal(ui.option('a').props['aria-pressed'], false);
    for (const id of ['a', 'c', 'd']) await ui.click(ui.option(id));
    assert.equal(ui.action('check').props.disabled, false, 'every option placed');
    await ui.click(ui.action('check'));
    said = textOfRoot(ui.status()[0]);
    assert.ok(said.includes(copy.correctOrder) && said.includes(order.explanation));
    const correctList = ui.root.root.find((node) => node.props['data-activity-order'] === 'correct');
    assert.deepEqual(correctList.findAll((node) => node.type === 'li').map(textOfRoot), AUTHORED_FIXTURES.order[lang].options.map((o) => o.label));
    await ui.click(ui.action('try-again'));
    for (const id of ['a', 'b', 'c', 'd']) await ui.click(ui.option(id));
    await ui.click(ui.action('check'));
    assert.ok(textOfRoot(ui.status()[0]).includes(copy.correctLead.trim()));
    await TestRenderer.act(async () => { ui.root.unmount(); });

    // scenario: the table panel draws the spot, then a single decision.
    const spot = build('scenario');
    assertValidActivity(spot, 'scenario ' + lang, lang);
    ui = await renderActivity(React, TestRenderer, Activity, spot, { onResult });
    const panel = ui.root.root.find((node) => node.props['data-activity-scenario'] === 'true');
    const panelText = textOfRoot(panel);
    for (const word of [copy.scenario.position, copy.scenario.pot, copy.scenario.toCall, copy.scenario.stack, copy.scenario.hero, copy.scenario.board, 'BTN', '12', '96']) {
      assert.ok(panelText.includes(word), `${lang} scenario shows ${word}`);
    }
    const cardNames = panel.findAll((node) => node.props.role === 'img').map((node) => node.props['aria-label']);
    assert.equal(cardNames.length, 5, 'two hole cards and three board cards');
    // Each card says where it sits: the hand in the learner's hand, the rest on the board.
    assert.ok(cardNames.includes(cardAccessibleName('As', undefined, lang) + ', ' + activities.activityCardContext(copy, 'hero')), cardNames.join(' | '));
    assert.equal(cardNames.filter((name) => name.endsWith(', ' + activities.activityCardContext(copy, 'board'))).length, 3);
    assert.equal(new Set(cardNames).size, 5, 'five different names');
    await ui.click(ui.option('a'));
    said = textOfRoot(ui.status()[0]);
    assert.ok(said.includes(AUTHORED_FIXTURES.scenario[lang].wrong.a) && said.includes(spot.explanation), 'targeted wrong feedback');
    assert.equal(ui.option('a').props['data-outcome'], 'retry');
    await ui.click(ui.action('try-again'));
    await ui.click(ui.option('c'));
    assert.equal(ui.option('c').props['data-outcome'], 'correct');
    await ui.click(ui.root.root.find((node) => node.type === 'button' && node.props['aria-label'] === copy.resetLabel));
    assert.ok(ui.options().every((b) => b.props['aria-pressed'] === false));
    await TestRenderer.act(async () => { ui.root.unmount(); });

    // true or false: True first, checked at once.
    const tf = build('truefalse');
    assertValidActivity(tf, 'truefalse ' + lang, lang);
    assert.deepEqual(tf.options.map((o) => o.id), ['t', 'f']);
    ui = await renderActivity(React, TestRenderer, Activity, tf, { onResult });
    await ui.click(ui.option('t'));
    assert.equal(ui.option('t').props['data-outcome'], 'correct');
    const section = ui.root.root.find((node) => node.type === 'section');
    assert.equal(section.props.lang, lang);
    assert.equal(section.props['data-academy-activity'], 'truefalse');
    assert.equal(section.props['data-activity-authored'], 'true');
    await TestRenderer.act(async () => { ui.root.unmount(); });

    assert.deepEqual(results.map(([id]) => id), [multi.id, order.id, spot.id, tf.id]);
    assert.deepEqual(results.map(([, ok]) => ok), [false, false, false, true]);
  }
  // Spanish fixtures mirror English exactly.
  for (const type of Object.keys(AUTHORED_FIXTURES)) {
    const en = authoredTeachingActivity(AUTHORED_FIXTURES[type].en, { id: 'x:page-1', lang: 'en' });
    const es = authoredTeachingActivity(AUTHORED_FIXTURES[type].es, { id: 'x:page-1', lang: 'es' });
    assert.deepEqual(es.options.map((o) => o.id), en.options.map((o) => o.id), type);
    assert.deepEqual(activityAnswerIds(es), activityAnswerIds(en), type);
  }
});

function textOfRoot(node) {
  if (typeof node === 'string') return node;
  if (!node) return '';
  return (node.children || []).map(textOfRoot).join('');
}

// ─────────────────────────────── no card name is said twice on a page

// The names of the card pictures a teaching figure draws, as
// ReaderIllustration (LessonCanvas.jsx) names them.
function figureCardNames(page, lang = 'en') {
  const say = (card, options) => {
    const code = String(card).replace(/^10/, 'T');
    return cardImageLabel(code[0], code[1], { lang, ...options });
  };
  const first = page.examples?.[0];
  if (first?.annotations) return [say(first.cards[0])];
  if (page.examples) {
    const sayGroup = figureRepeatsACard(page.examples);
    return page.examples.flatMap((example) => example.cards.map((card, index) => say(card, {
      highlighted: Boolean(example.highlight?.includes(index)), context: sayGroup ? example.label : '',
    })));
  }
  if (page.cards) {
    const groups = Array.isArray(page.cards) ? [page.cards] : [page.cards.hero, page.cards.board, page.cards.villain];
    return groups.flatMap((group) => (group || []).map((card) => say(card)));
  }
  return [];
}

// Every card picture a screen reader meets in a rendered tree: role="img"
// with a name, outside anything hidden from it.
function spokenCardNames(node, names = []) {
  if (!node || typeof node === 'string') return names;
  if (Array.isArray(node)) { node.forEach((child) => spokenCardNames(child, names)); return names; }
  if (node.props?.['aria-hidden'] === 'true' || node.props?.['aria-hidden'] === true) return names;
  if (node.props?.role === 'img' && node.props['aria-label']) names.push(node.props['aria-label']);
  (node.children || []).forEach((child) => spokenCardNames(child, names));
  return names;
}

const drawsCards = (activity) => Boolean(activity) && (activity.cards?.length > 0 || activity.options.some((option) => option.cards?.length)
  || ['heroCards', 'board', 'villainCards'].some((key) => activity.scenario?.[key]?.length));

test('no card name is said twice on an English teaching page: the figure and the activity say where each card sits', async () => {
  const React = require('react');
  const TestRenderer = require('react-test-renderer');
  const { act } = TestRenderer;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const Activity = loadActivityComponent();
  const named = {};
  let pagesChecked = 0;
  let activitiesRendered = 0;
  // The authored activities exactly as the reader gets them: one lesson's
  // entries from its group's public file. Then the generated fallback.
  const { authoredGroupForLesson, authoredKeyFor } = await import('../src/content/academy/activities/authoredKey.mjs');
  const files = {};
  const entriesFor = (lessonId) => {
    const group = authoredGroupForLesson(lessonId);
    files[group] ||= JSON.parse(read('public/academy/activities/' + group + '.json')).lessons;
    return files[group][authoredKeyFor(lessonId)] || null;
  };
  let authoredSeen = 0;
  for (const options of [{}, GENERATED]) {
    for (const lesson of [...COURSE1, ...COURSE2]) {
      const pages = buildLessonReaderPages(lesson);
      const list = lessonTeachingActivities(pages, lesson.id, 'en', options === GENERATED ? GENERATED : { entries: entriesFor(lesson.id) });
      authoredSeen += list.filter((activity) => activity?.authored).length;
      for (const [index, page] of pages.entries()) {
        if (page.kind !== 'teaching') continue;
        const names = figureCardNames(page);
        if (drawsCards(list[index])) {
          let root;
          await act(async () => { root = TestRenderer.create(React.createElement(Activity, { activity: list[index] })); });
          spokenCardNames(root.toJSON(), names);
          await act(async () => { root.unmount(); });
          activitiesRendered += 1;
        }
        pagesChecked += 1;
        const twice = names.filter((name, at) => names.indexOf(name) !== at);
        assert.deepEqual(twice, [], `${lesson.id} page ${index + 1}${options === GENERATED ? ' (generated activity)' : ''} says a card name twice`);
        if (options !== GENERATED) named[lesson.id + ':' + (index + 1)] = names;
      }
    }
  }
  assert.ok(pagesChecked >= 2200, 'teaching pages checked: ' + pagesChecked);
  assert.ok(authoredSeen >= 1000, 'authored activities checked: ' + authoredSeen);
  assert.ok(activitiesRendered >= 100, 'activities with cards rendered: ' + activitiesRendered);

  // The deal page draws the flop again under the turn and the river: each
  // card is named with its group. A figure that shows every card once keeps
  // the plain names.
  const deal = named['lesson-1-1-1:4'];
  assert.ok(deal.includes('ace of hearts, highlighted, The flop reveals three shared cards'), deal.join(' | '));
  assert.ok(deal.includes('ace of hearts, The turn adds one shared card'), deal.join(' | '));
  assert.equal(named['lesson-1-1-1:3'].filter((name) => /^queen of \w+$/.test(name)).length, 4, 'the suits figure keeps its plain names');
  // Two answers that show the same card (queen of clubs) name it by answer;
  // the table says the board in plain words.
  const flush = named['lesson-4-4-1:1'];
  assert.equal(flush.filter((name) => name.startsWith('queen of clubs, Answer ')).length, 2, flush.join(' | '));
  assert.ok(flush.includes('ace of clubs, The Board'), flush.join(' | '));

  const canvas = read(A + 'LessonCanvas.jsx');
  assert.match(canvas, /const sayGroup = figureRepeatsACard\(page\.examples\);/);
  assert.match(canvas, /context=\{sayGroup \? example\.label : undefined\} \/>/);
  assert.match(canvas, /<AcademyLessonCard rank=\{normalized\[0\]\} suit=\{normalized\[1\]\} \{\.\.\.deckPrefs\} context=\{context\}/);

  // Where a card sits, in words that read as a sentence after the card's name.
  const en = activityCopy('en');
  assert.equal(activities.activityCardContext(en, 'hero'), 'Your Hand');
  assert.equal(activities.activityCardContext(en, 'board'), 'The Board');
  assert.equal(activities.activityCardContext(en, 'villain'), "Your Opponent's Hand");
  assert.equal(activities.activityCardContext(en, 'answer', 2), 'Answer 2');
  assert.equal(activities.activityCardContext(en, 'shown'), 'Quick Activity');
  // Spanish keeps the wording it had (no Spanish copy was added here).
  const es = activityCopy('es');
  assert.equal(activities.activityCardContext(es, 'hero'), es.scenario.hero);
  assert.equal(activities.activityCardContext(es, 'answer', 2), es.title);
});

test('a saved chapter carries the lesson page\'s deferred activity and glossary chunks (real webpack build of the manifest plugin)', async (t) => {
  // The page activities and the glossary highlighter load after the lesson
  // page. A chunk missing from the offline chapter manifest would break
  // offline study silently, so this compiles the reader's own deferred
  // imports (read from LessonCanvas.jsx, so the test follows the source) with
  // the real manifest plugin and checks every one of their chunks is listed.
  const Manifest = require(path.join(ROOT, 'src/lib/build/academyReaderManifest.js'));
  const { webpack: wp } = require('next/dist/compiled/webpack/webpack.js');
  const canvas = read(A + 'LessonCanvas.jsx');
  const deferred = ["'./AcademyPageActivity'", "'./teachingPageActivities.mjs'",
    "'../../../content/academy/activities/authoredActivityCards.mjs'", "'./InlineLingoHighlighter'"];
  for (const request of deferred) assert.ok(canvas.includes('import(' + request + ')'), 'LessonCanvas defers ' + request);
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'academy-lesson-deferred-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const academy = 'src/components/training/academy/';
  const targets = {
    [academy + 'AcademyPageActivity.jsx']: 'MARK_ACTIVITY_VIEW',
    [academy + 'teachingPageActivities.mjs']: 'MARK_ACTIVITY_GENERATOR',
    'src/content/academy/activities/authoredActivityCards.mjs': 'MARK_ACTIVITY_INDEX',
    [academy + 'InlineLingoHighlighter.jsx']: 'MARK_GLOSSARY',
  };
  const files = {
    'src/app.js': "import('./components/ui/UniversalHeader.js').then(m => m.default());",
    'src/components/ui/UniversalHeader.js': "export default function Header() { return [import('./ApprovedHeaderSurface'), import('./HamburgerMenu')]; }",
    'src/components/ui/ApprovedHeaderSurface.jsx': 'export default 1;',
    'src/components/ui/HamburgerMenu.jsx': "export default () => import('../training/academy/AcademyHeaderSettings');",
    [academy + 'AcademyHeaderSettings.jsx']: "export default () => 'settings';",
    'pages/index.js': 'export default 2;',
    'pages/lesson.js': "import Canvas from '../src/components/training/academy/LessonCanvas.jsx'; Canvas();",
    [academy + 'LessonCanvas.jsx']: 'export default () => [' + deferred.map(r => 'import(' + r + ')').join(', ') + '];',
    // A deferred import made outside the Academy is not part of a saved chapter.
    'src/components/other/Elsewhere.js': "export default () => import('./NotAcademy');",
    'src/components/other/NotAcademy.js': "export default 'MARK_NOT_ACADEMY';",
    'pages/other.js': "import e from '../src/components/other/Elsewhere.js'; e();",
  };
  for (const [file, mark] of Object.entries(targets)) files[file] = "export default '" + mark + "'; export const lessonTeachingActivities = 1, AUTHORED_ACTIVITY_INDEX = {};";
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
  const stats = await new Promise((resolve, reject) => wp({
    mode: 'production', context: dir, devtool: false, optimization: { minimize: false },
    resolve: { extensions: ['.js', '.jsx', '.mjs'] },
    entry: {
      'pages/_app': './src/app.js', 'pages/hub/training/academy': './pages/index.js',
      'pages/hub/training/academy/[phaseId]/[courseId]': './pages/lesson.js',
      [Manifest.COURSE2_UNIT_ENTRY]: './pages/index.js', 'pages/other': './pages/other.js',
    },
    output: { path: path.join(dir, 'out'), filename: 'static/chunks/[name].js', chunkFilename: 'static/chunks/[id].js' },
    plugins: [new Manifest('fixture')],
  }).run((error, result) => (error ? reject(error) : resolve(result))));
  assert.equal(stats.hasErrors(), false, stats.toString());
  const listed = JSON.parse(fs.readFileSync(path.join(dir, 'out/static/fixture/academy-reader-manifest.json'), 'utf8'));
  const chunkDir = path.join(dir, 'out/static/chunks');
  const chunkWith = (mark) => fs.readdirSync(chunkDir).filter(f => f.endsWith('.js') && !f.includes('/'))
    .filter(f => fs.statSync(path.join(chunkDir, f)).isFile() && fs.readFileSync(path.join(chunkDir, f), 'utf8').includes(mark));
  for (const [file, mark] of Object.entries(targets)) {
    const chunks = chunkWith(mark);
    assert.equal(chunks.length, 1, file + ' is built into its own deferred chunk');
    assert.ok(listed.assets.includes('/_next/static/chunks/' + chunks[0]), file + ' is in the saved chapter');
  }
  const outside = chunkWith('MARK_NOT_ACADEMY');
  assert.equal(outside.length, 1);
  assert.equal(listed.assets.includes('/_next/static/chunks/' + outside[0]), false, 'a non-Academy deferred chunk is not listed');
});

test('around a stack size is a quantity while round and ronda identify labels',()=>{
  assert.deepEqual(alterableFigures('At around 11 big blinds').map(f=>f.value),[11]);
  assert.deepEqual(alterableFigures('Round 11 and ronda 11'),[]);
});
