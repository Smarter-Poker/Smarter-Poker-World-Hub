// The hand-authored Poker Academy page activities
// (src/content/academy/activities): every authored file passes the
// validator, the validator catches each contract breach, and the reader uses
// an authored activity before the generated one (Course 1 Spanish uses only
// Spanish; Course 2 falls back to English).

import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSON_CONTENT } from '../src/content/academy/course2/course2Lessons.mjs';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';
import { AUTHORED_ACTIVITY_GROUPS, authoredActivityFor, authoredGroupFor, authoredKeyFor } from '../src/content/academy/activities/index.mjs';
import { validateAuthoredActivity, validateAuthoredFile, validateSpanishParity } from '../src/content/academy/activities/validateAuthored.mjs';
import { buildTeachingActivity, activityCardCodes, lessonActivityCardCodes, lessonTeachingActivities } from '../src/components/training/academy/teachingPageActivities.mjs';

const LESSONS = { ...ALL_LESSON_CONTENT, ...COURSE2_LESSON_CONTENT };

const choice = (overrides = {}) => ({
  type: 'choice', prompt: 'You hold two aces. What do you have?',
  options: [{ id: 'a', label: 'A pocket pair' }, { id: 'b', label: 'A flush' }, { id: 'c', label: 'A straight' }],
  answer: 'a', explain: 'Two cards of the same rank are a pocket pair.', ...overrides,
});
const choiceEs = (overrides = {}) => choice({
  prompt: 'Tienes dos ases. ¿Qué tienes?',
  options: [{ id: 'a', label: 'Un par en mano' }, { id: 'b', label: 'Un color' }, { id: 'c', label: 'Una escalera' }],
  explain: 'Dos cartas del mismo valor son un par en mano.', ...overrides,
});
const firstTeaching = (lessonId) => buildLessonReaderPages(LESSONS[lessonId]).findIndex((page) => page.kind === 'teaching');
const firstQuestion = (lessonId) => buildLessonReaderPages(LESSONS[lessonId]).findIndex((page) => page.kind !== 'teaching');

test('every authored activity file passes the validator', () => {
  for (const [group, map] of Object.entries(AUTHORED_ACTIVITY_GROUPS)) {
    assert.deepEqual(validateAuthoredFile(map, LESSONS, { group }), [], `authored-${group}.mjs`);
  }
});

test('the validator accepts every valid type', () => {
  assert.deepEqual(validateAuthoredActivity(choice()), []);
  assert.deepEqual(validateAuthoredActivity({ type: 'truefalse', prompt: 'A flush beats a straight.', options: [{ id: 't', label: 'True' }, { id: 'f', label: 'False' }], answer: 't', explain: 'It does.' }), []);
  assert.deepEqual(validateAuthoredActivity(choice({ type: 'multi', answer: ['a', 'b'] })), []);
  assert.deepEqual(validateAuthoredActivity(choice({ type: 'order', answer: ['c', 'a', 'b'] })), []);
  assert.deepEqual(validateAuthoredActivity(choice({ type: 'scenario', scenario: { position: 'BTN', heroCards: ['As', 'Ad'], board: ['Kc', '7h', '2s'], pot: 10, toCall: 2, stack: 100 } })), []);
});

test('the validator names each contract breach', () => {
  const has = (activity, pattern) => assert.ok(validateAuthoredActivity(activity).some((p) => pattern.test(p)), `${pattern}: ${validateAuthoredActivity(activity).join('; ')}`);
  has(choice({ type: 'poll' }), /type "poll"/);
  has(choice({ prompt: ' ' }), /prompt is empty/);
  has(choice({ answer: 'z' }), /answer "z" must be one option id/);
  has(choice({ options: [{ id: 'a', label: 'One' }] }), /2 to 6 options/);
  has(choice({ options: [{ id: 'a', label: 'One' }, { id: 'c', label: 'Two' }] }), /option 2 id must be 'b'/);
  has(choice({ options: [{ id: 'a', label: 'Same' }, { id: 'b', label: 'same' }] }), /same label/);
  has({ ...choice({ type: 'truefalse' }) }, /truefalse options must be exactly ids 't' and 'f'/);
  has(choice({ type: 'multi', answer: ['a'] }), /at least 2 correct/);
  has(choice({ type: 'multi', answer: ['a', 'b', 'c'] }), /at least 1 wrong/);
  has(choice({ type: 'order', answer: ['a', 'b'] }), /every option id exactly once/);
  has(choice({ type: 'scenario' }), /scenario type needs a scenario/);
  has(choice({ type: 'scenario', scenario: { heroCards: ['As', '1x'] } }), /invalid card code "1x"/);
  has(choice({ type: 'scenario', scenario: { heroCards: ['As', 'Kd'], board: ['As', '7h', '2c'] } }), /a card appears twice/);
  has(choice({ type: 'scenario', scenario: { heroCards: ['As', 'Kd'], board: ['7h', '2c'] } }), /board has 2 cards/);
  has(choice({ type: 'scenario', scenario: { pot: -1, position: 'BB' } }), /pot must be a non-negative number/);
  has(choice({ options: [{ id: 'a', label: 'Ace', cards: ['As', 'As'] }, { id: 'b', label: 'King' }] }), /a card repeats/);
  has(choice({ explain: 'Pairs \u2014 like aces \u2014 are strong.' }), /em dash/);
  has(choice({ wrong: { a: 'No.' } }), /wrong feedback given for the right answer a/);
  has(choice({ wrong: { z: 'No.' } }), /not an option/);
  has(choice({ hint: 'x' }), /unknown field hint/);
});

test('the validator checks Spanish parity and page placement', () => {
  assert.deepEqual(validateSpanishParity(choice(), choiceEs()), []);
  assert.ok(validateSpanishParity(choice(), choiceEs({ answer: 'b' })).some((p) => /es answer differs/.test(p)));
  assert.ok(validateSpanishParity(choice(), choiceEs({ type: 'multi' })).some((p) => /es type/.test(p)));
  assert.ok(validateSpanishParity(choice(), choice()).some((p) => /not translated/.test(p)));
  const spot = { position: 'BTN', heroCards: ['As', 'Kd'], pot: 10 };
  assert.ok(validateSpanishParity(choice({ type: 'scenario', scenario: spot }), choiceEs({ type: 'scenario', scenario: { ...spot, pot: 12 } }))
    .some((p) => /scenario pot differs/.test(p)));
  assert.ok(validateSpanishParity(choice(), choiceEs({ options: [{ id: 'a', label: 'x' }, { id: 'c', label: 'y' }, { id: 'b', label: 'z' }] }))
    .some((p) => /option ids or order/.test(p)));

  const c1 = 'lesson-1-1-1';
  const c2 = 'lesson-c2-a-1';
  const teaching = firstTeaching(c1);
  assert.deepEqual(validateAuthoredFile({ [authoredKeyFor(c1)]: { [teaching]: { en: choice(), es: choiceEs() } } }, LESSONS, { group: 'phase-1' }), []);
  const problems = (map, group) => validateAuthoredFile(map, LESSONS, { group }).join('; ');
  assert.match(problems({ [authoredKeyFor(c1)]: { [teaching]: { en: choice() } } }, 'phase-1'), /missing es/);
  assert.match(problems({ [authoredKeyFor(c1)]: { [firstQuestion(c1)]: { en: choice(), es: choiceEs() } } }, 'phase-1'), /not a teaching page/);
  assert.match(problems({ [authoredKeyFor(c1)]: { 999: { en: choice(), es: choiceEs() } } }, 'phase-1'), /no such reader page/);
  assert.match(problems({ 'lesson-9-9-9': {} }, 'phase-1'), /no such lesson/);
  assert.match(problems({ [c1]: {} }, 'phase-1'), /keyed by topic/);
  assert.match(problems({ [authoredKeyFor(c1)]: { [teaching]: { en: choice(), es: choiceEs() } } }, 'phase-2'), /belongs in authored-phase-1\.mjs/);
  assert.deepEqual(validateAuthoredFile({ [c2]: { [firstTeaching(c2)]: { en: choice() } } }, LESSONS, { group: 'course-2' }), []);
  assert.match(problems({ [c2]: { [firstTeaching(c2)]: { en: choice(), es: choiceEs() } } }, 'course-2'), /no Spanish edition/);
});

test('the reader uses the authored activity first: Course 1 Spanish uses Spanish, Course 2 falls back to English', () => {
  assert.equal(authoredGroupFor('lesson-3-2-4'), 'phase-3');
  assert.equal(authoredGroupFor('lesson-c2-b-2'), 'course-2');
  assert.equal(authoredGroupFor('nope'), null);

  const c1 = 'lesson-1-1-1';
  const c2 = 'lesson-c2-a-1';
  const pages1 = buildLessonReaderPages(LESSONS[c1]);
  const pages2 = buildLessonReaderPages(LESSONS[c2]);
  const t1 = firstTeaching(c1);
  const t1b = pages1.findIndex((page, index) => index > t1 && page.kind === 'teaching');
  const t2 = firstTeaching(c2);
  const phase1 = AUTHORED_ACTIVITY_GROUPS['phase-1'];
  const course2 = AUTHORED_ACTIVITY_GROUPS['course-2'];
  const k1 = authoredKeyFor(c1);
  const saved1 = phase1[k1];
  const saved2 = course2[c2];
  try {
    phase1[k1] = {
      [t1]: { en: choice({ type: 'scenario', scenario: { heroCards: ['9c', '9d'], board: ['Jh', '4s', '4d'] } }), es: choiceEs({ type: 'scenario', scenario: { heroCards: ['9c', '9d'], board: ['Jh', '4s', '4d'] } }) },
      [t1b]: { en: choice() },
    };
    course2[c2] = { [t2]: { en: choice({ type: 'multi', answer: ['a', 'c'] }) } };

    const en = buildTeachingActivity(pages1, t1, { lessonId: c1, lang: 'en' });
    assert.equal(en.authored, true);
    assert.equal(en.kind, 'scenario');
    assert.equal(en.answerId, 'a');
    assert.equal(en.explanation, choice().explain);
    assert.deepEqual(en.scenario.heroCards, ['9c', '9d']);
    const es = buildTeachingActivity(pages1, t1, { lessonId: c1, lang: 'es' });
    assert.equal(es.authored, true);
    assert.equal(es.prompt, choiceEs().prompt);
    assert.deepEqual(es.options.map((o) => o.id), en.options.map((o) => o.id), 'same shuffled order in both languages');

    // English authored, Spanish missing: Spanish keeps its generated activity.
    assert.equal(buildTeachingActivity(pages1, t1b, { lessonId: c1, lang: 'en' }).authored, true);
    assert.equal(buildTeachingActivity(pages1, t1b, { lessonId: c1, lang: 'es' }).authored, undefined);
    assert.equal(authoredActivityFor(c1, t1b, 'es'), null);

    // Course 2 has no Spanish edition, so any language falls back to English.
    assert.equal(buildTeachingActivity(pages2, t2, { lessonId: c2, lang: 'es' }).kind, 'multi');
    assert.equal(authoredActivityFor(c2, t2, 'es'), course2[c2][t2].en);

    // authored: false always gives the generated fallback.
    const generated = buildTeachingActivity(pages1, t1, { lessonId: c1, lang: 'en', authored: false });
    assert.notEqual(generated.authored, true);
    assert.equal(lessonTeachingActivities(pages1, c1, 'en', { authored: false })[t1].kind, generated.kind);

    // The offline pack collects the authored scenario cards: the exported card
    // list (scripts/academy-export-activities.mjs) carries what the activity draws.
    const drawn = activityCardCodes(en);
    for (const code of ['9c', '9d', 'Jh', '4s', '4d']) assert.ok(drawn.includes(code), code);
    const codes = lessonActivityCardCodes(pages1, c1);
    assert.ok(Array.isArray(codes));
  } finally {
    if (saved1 === undefined) delete phase1[k1]; else phase1[k1] = saved1;
    if (saved2 === undefined) delete course2[c2]; else course2[c2] = saved2;
  }
});

test('the reader loads one lesson file of authored activities and never bundles the library', async () => {
  const fs = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  execFileSync(process.execPath, ['scripts/academy-export-activities.mjs', '--check'], { stdio: 'pipe' });
  const canvas = fs.readFileSync('src/components/training/academy/LessonCanvas.jsx', 'utf8');
  const engine = fs.readFileSync('src/components/training/academy/teachingPageActivities.mjs', 'utf8');
  const pack = fs.readFileSync('src/lib/academy/offlineReaderPack.mjs', 'utf8');
  for (const [name, source] of [['LessonCanvas', canvas], ['teachingPageActivities', engine], ['offlineReaderPack', pack]]) {
    assert.doesNotMatch(source, /activities\/index\.mjs|authored-(?:phase-\d|course-2)\.mjs/, `${name} must not import the authored library`);
  }
  assert.match(canvas, /fetch\(authoredUrl/);
  assert.match(canvas, /data\.lessons\[authoredKey\]/);
  const { chapterActivityFiles } = await import('../src/lib/academy/offlineReaderPack.mjs');
  const { ALL_LESSON_CONTENT } = await import('../src/content/academy/lessonsIndex.js');
  const phase3 = Object.fromEntries(Object.entries(ALL_LESSON_CONTENT).filter(([id]) => id.startsWith('lesson-3-')));
  const files = chapterActivityFiles(phase3);
  assert.deepEqual(files, ['/academy/activities/phase-3.json']);
  for (const file of files) assert.ok(fs.existsSync('public' + file), file);
  const { academyReaderOfflineFallback } = await import('../src/lib/academy/offlineWorker.js');
  assert.match(String(academyReaderOfflineFallback), /course2\|activities/);
});

test('the lesson id names the same activity group as the activity index, for every lesson', async () => {
  // The reader asks for a lesson's activity file by the group its id names
  // (authoredGroupForLesson) while the activity index loads with the activity
  // code. If the two disagreed the reader would fetch one file, then the
  // other. Moving a lesson to another phase means moving its authored
  // activities to that phase's file (and re-running the export).
  const { authoredGroupForLesson, lessonIdForAuthoredKey, authoredActivityUrl } = await import('../src/content/academy/activities/authoredKey.mjs');
  const { AUTHORED_ACTIVITY_INDEX } = await import('../src/content/academy/activities/authoredActivityCards.mjs');
  const entries = Object.entries(AUTHORED_ACTIVITY_INDEX);
  assert.equal(entries.length, Object.keys(LESSONS).length, 'every lesson is in the activity index');
  for (const [key, entry] of entries) {
    const lessonId = lessonIdForAuthoredKey(key);
    assert.ok(LESSONS[lessonId], key);
    assert.equal(authoredGroupForLesson(lessonId), entry.group, key);
    assert.ok(authoredActivityUrl(authoredGroupForLesson(lessonId)), key);
  }
  for (const bad of [null, '', 'lesson-6-1-1', 'lesson-1-1', 'intro', 'lesson-1-1-1x']) assert.equal(authoredGroupForLesson(bad), null, String(bad));
  assert.equal(authoredGroupForLesson('lesson-c2-anything'), 'course-2');
});

test('in a full six-handed deal the small blind also receives the first card', () => {
  const page = AUTHORED_ACTIVITY_GROUPS['phase-1']['find-button-and-blinds'][0];
  for (const [activity, rule] of [
    [page.en, /posts the small blind and receives the first card/i],
    [page.es, /pone la ciega pequeña y recibe la primera carta/i],
  ]) {
    assert.deepEqual(activity.answer, ['b', 'c', 'a']);
    assert.match(activity.explain, rule);
  }
});
