// Validator for the hand-authored Poker Academy page activities
// (src/content/academy/activities/authored-*.mjs, contract in index.mjs).
// Returns a list of human-readable problems; an empty list means valid.
// Used by scripts/academy-validate-activities.mjs and the law tests.

import { normalizeCardCode } from '../../../lib/academy/showdownEvaluator.js';
import { buildLessonReaderPages } from '../../../components/training/academy/lessonReaderPages.mjs';
import { AUTHORED_ACTIVITY_TYPES, authoredGroupFor, lessonIdForAuthoredKey } from './index.mjs';

const EM_DASH = /\u2014/;
const SINGLE = new Set(['choice', 'truefalse', 'scenario']);
const SCENARIO_KEYS = new Set(['position', 'heroCards', 'board', 'villainCards', 'pot', 'toCall', 'stack', 'note']);
const SCENARIO_CARD_KEYS = ['heroCards', 'board', 'villainCards'];
const SCENARIO_NUMBER_KEYS = ['pot', 'toCall', 'stack'];
const LETTERS = 'abcdef';

const isText = value => typeof value === 'string' && value.trim().length > 0;

function strings(activity) {
  const out = [activity.prompt, activity.explain];
  for (const option of activity.options || []) out.push(option?.label);
  for (const text of Object.values(activity.wrong || {})) out.push(text);
  if (activity.scenario) out.push(activity.scenario.position, activity.scenario.note);
  return out.filter(value => typeof value === 'string');
}

function checkCards(codes, where, problems) {
  if (codes === undefined) return [];
  if (!Array.isArray(codes)) {
    problems.push(`${where} must be an array of card codes`);
    return [];
  }
  const out = [];
  for (const code of codes) {
    const normal = typeof code === 'string' ? normalizeCardCode(code) : null;
    if (!normal || normal !== code) problems.push(`${where}: invalid card code ${JSON.stringify(code)} (use rank 23456789TJQKA + suit shdc, e.g. 'As', 'Td')`);
    else out.push(normal);
  }
  return out;
}

/** Problems with one authored activity (schema, ids, answer, cards, text). */
export function validateAuthoredActivity(activity) {
  const problems = [];
  if (!activity || typeof activity !== 'object') return ['activity is missing or not an object'];
  const { type } = activity;
  if (!AUTHORED_ACTIVITY_TYPES.includes(type)) problems.push(`type ${JSON.stringify(type)} is not one of ${AUTHORED_ACTIVITY_TYPES.join(', ')}`);
  if (!isText(activity.prompt)) problems.push('prompt is empty');
  if (!isText(activity.explain)) problems.push('explain is empty');
  for (const key of Object.keys(activity)) {
    if (!['type', 'prompt', 'scenario', 'options', 'answer', 'explain', 'wrong'].includes(key)) problems.push(`unknown field ${key}`);
  }

  const options = Array.isArray(activity.options) ? activity.options : null;
  if (!options) {
    problems.push('options must be an array');
    return problems;
  }
  if (options.length < 2 || options.length > 6) problems.push(`needs 2 to 6 options, has ${options.length}`);
  const ids = options.map(option => option?.id);
  if (type === 'truefalse') {
    if (ids.length !== 2 || !ids.includes('t') || !ids.includes('f')) problems.push(`truefalse options must be exactly ids 't' and 'f', got ${ids.join(',')}`);
  } else {
    ids.forEach((id, index) => {
      if (id !== LETTERS[index]) problems.push(`option ${index + 1} id must be '${LETTERS[index]}', got ${JSON.stringify(id)}`);
    });
  }
  if (new Set(ids).size !== ids.length) problems.push('option ids repeat');
  const labels = options.map(option => (typeof option?.label === 'string' ? option.label.trim() : ''));
  labels.forEach((label, index) => { if (!label) problems.push(`option ${ids[index]} has an empty label`); });
  if (new Set(labels.map(label => label.toLowerCase())).size !== labels.length) problems.push('two options have the same label');
  options.forEach(option => {
    for (const key of Object.keys(option || {})) if (!['id', 'label', 'cards'].includes(key)) problems.push(`option ${option.id}: unknown field ${key}`);
    const cards = checkCards(option?.cards, `option ${option?.id} cards`, problems);
    if (new Set(cards).size !== cards.length) problems.push(`option ${option?.id}: a card repeats`);
  });

  const { answer } = activity;
  if (SINGLE.has(type)) {
    if (typeof answer !== 'string' || !ids.includes(answer)) problems.push(`answer ${JSON.stringify(answer)} must be one option id`);
  } else if (type === 'multi') {
    if (!Array.isArray(answer)) problems.push('multi answer must be an array of option ids');
    else {
      if (answer.some(id => !ids.includes(id))) problems.push(`multi answer ${JSON.stringify(answer)} names an id that is not an option`);
      if (new Set(answer).size !== answer.length) problems.push('multi answer repeats an id');
      if (new Set(answer).size < 2) problems.push('multi needs at least 2 correct options');
      if (ids.filter(id => !answer.includes(id)).length < 1) problems.push('multi needs at least 1 wrong option');
    }
  } else if (type === 'order') {
    if (!Array.isArray(answer)) problems.push('order answer must be an array of every option id');
    else if (answer.length !== ids.length || new Set(answer).size !== answer.length || answer.some(id => !ids.includes(id))) {
      problems.push(`order answer ${JSON.stringify(answer)} must list every option id exactly once`);
    }
  }

  if (activity.wrong !== undefined) {
    if (!activity.wrong || typeof activity.wrong !== 'object' || Array.isArray(activity.wrong)) problems.push('wrong must be an object of option id to feedback');
    else {
      for (const [id, text] of Object.entries(activity.wrong)) {
        if (!ids.includes(id)) problems.push(`wrong feedback for ${id}, which is not an option`);
        if (!isText(text)) problems.push(`wrong feedback for ${id} is empty`);
        if (SINGLE.has(type) && id === answer) problems.push(`wrong feedback given for the right answer ${id}`);
        if (type === 'multi' && Array.isArray(answer) && answer.includes(id)) problems.push(`wrong feedback given for right answer ${id}`);
      }
    }
  }

  const { scenario } = activity;
  if (type === 'scenario' && (!scenario || typeof scenario !== 'object')) problems.push('scenario type needs a scenario object');
  if (scenario !== undefined && scenario !== null) {
    if (typeof scenario !== 'object' || Array.isArray(scenario)) problems.push('scenario must be an object');
    else {
      for (const key of Object.keys(scenario)) if (!SCENARIO_KEYS.has(key)) problems.push(`scenario: unknown field ${key}`);
      const all = [];
      for (const key of SCENARIO_CARD_KEYS) all.push(...checkCards(scenario[key], `scenario ${key}`, problems));
      if (new Set(all).size !== all.length) problems.push('scenario: a card appears twice');
      if (Array.isArray(scenario.board) && ![0, 3, 4, 5].includes(scenario.board.length)) problems.push(`scenario board has ${scenario.board.length} cards (0, 3, 4 or 5)`);
      for (const key of ['heroCards', 'villainCards']) {
        if (Array.isArray(scenario[key]) && scenario[key].length > 6) problems.push(`scenario ${key} has more than 6 cards`);
      }
      for (const key of SCENARIO_NUMBER_KEYS) {
        if (scenario[key] !== undefined && !(typeof scenario[key] === 'number' && Number.isFinite(scenario[key]) && scenario[key] >= 0)) {
          problems.push(`scenario ${key} must be a non-negative number`);
        }
      }
      for (const key of ['position', 'note']) if (scenario[key] !== undefined && typeof scenario[key] !== 'string') problems.push(`scenario ${key} must be text`);
      if (type === 'scenario' && !all.length && !isText(scenario.position) && !isText(scenario.note) && !SCENARIO_NUMBER_KEYS.some(key => typeof scenario[key] === 'number')) {
        problems.push('scenario shows nothing: give cards, a position, the numbers or a situation note');
      }
    }
  }

  for (const text of strings(activity)) if (EM_DASH.test(text)) problems.push(`em dash in ${JSON.stringify(text.slice(0, 60))}`);
  return problems;
}

const sameList = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Problems where a Spanish activity is not the English activity translated. */
export function validateSpanishParity(en, es) {
  const problems = [];
  if (!en || !es) return problems;
  if (en.type !== es.type) problems.push(`es type ${es.type} differs from en ${en.type}`);
  if (!sameList((en.options || []).map(o => o?.id), (es.options || []).map(o => o?.id))) problems.push('es option ids or order differ from en');
  if (!sameList((en.options || []).map(o => o?.cards || null), (es.options || []).map(o => o?.cards || null))) problems.push('es option cards differ from en');
  if (!sameList(en.answer, es.answer)) problems.push('es answer differs from en');
  if (!sameList(Object.keys(en.wrong || {}).sort(), Object.keys(es.wrong || {}).sort())) problems.push('es wrong feedback covers different options than en');
  const a = en.scenario || {};
  const b = es.scenario || {};
  if (Boolean(en.scenario) !== Boolean(es.scenario)) problems.push('es scenario presence differs from en');
  for (const key of [...SCENARIO_CARD_KEYS, ...SCENARIO_NUMBER_KEYS]) if (!sameList(a[key], b[key])) problems.push(`es scenario ${key} differs from en`);
  if (isText(en.prompt) && en.prompt === es.prompt) problems.push('es prompt is not translated');
  if (isText(en.explain) && en.explain === es.explain) problems.push('es explain is not translated');
  return problems;
}

/**
 * Problems in one authored file. `lessonsById` maps lesson id to the English
 * lesson content (Course 1 and Course 2), used to check that every pageIndex
 * points to a teaching page. `group` (optional) checks lessons belong to it.
 */
export function validateAuthoredFile(map, lessonsById = {}, { group } = {}) {
  const problems = [];
  if (!map || typeof map !== 'object' || Array.isArray(map)) return ['AUTHORED_ACTIVITIES must be an object keyed by lesson id'];
  for (const [key, pagesMap] of Object.entries(map)) {
    const lessonId = lessonIdForAuthoredKey(key);
    const lesson = lessonId ? lessonsById[lessonId] : null;
    const lessonGroup = authoredGroupFor(lessonId);
    if (!lesson) {
      problems.push(`${key}: no such lesson (Course 1 is keyed by topic, Course 2 by lesson id)`);
      continue;
    }
    if (group && lessonGroup !== group) problems.push(`${lessonId}: belongs in authored-${lessonGroup}.mjs, not authored-${group}.mjs`);
    const course2 = lessonGroup === 'course-2';
    const pages = buildLessonReaderPages(lesson);
    if (!pagesMap || typeof pagesMap !== 'object') {
      problems.push(`${lessonId}: must map page indexes to { en, es }`);
      continue;
    }
    for (const [pageKey, entry] of Object.entries(pagesMap)) {
      const where = `${lessonId} page ${pageKey}`;
      const index = Number(pageKey);
      if (!/^\d+$/.test(pageKey) || !pages[index]) {
        problems.push(`${where}: no such reader page (lesson has ${pages.length} pages, 0-based)`);
        continue;
      }
      if (pages[index].kind !== 'teaching') problems.push(`${where}: page is a ${pages[index].kind} page, not a teaching page`);
      if (!entry || typeof entry !== 'object') {
        problems.push(`${where}: must be { en, es }`);
        continue;
      }
      for (const key of Object.keys(entry)) if (key !== 'en' && key !== 'es') problems.push(`${where}: unknown language ${key}`);
      if (!entry.en) problems.push(`${where}: missing en`);
      if (course2 && entry.es) problems.push(`${where}: Course 2 has no Spanish edition, give en only`);
      if (!course2 && !entry.es) problems.push(`${where}: missing es`);
      for (const lang of ['en', 'es']) {
        if (!entry[lang]) continue;
        for (const problem of validateAuthoredActivity(entry[lang])) problems.push(`${where} (${lang}): ${problem}`);
      }
      if (entry.en && entry.es) for (const problem of validateSpanishParity(entry.en, entry.es)) problems.push(`${where}: ${problem}`);
    }
  }
  return problems;
}
