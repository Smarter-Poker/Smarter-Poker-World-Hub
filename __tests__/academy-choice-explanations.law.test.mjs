/**
 * LAW: every answer choice of every Poker Academy reader question explains
 * itself (owner request, 2026-12-11).
 *
 * The reader asks two questions in every lesson: the lesson check
 * (`quickCheck`) and the practice example (`transferExample`). After a learner
 * picks a choice, the reader shows why THAT choice is right or wrong. The
 * correct choice keeps the lesson's own feedback; every other choice carries
 * its own explanation in src/content/academy/choiceWhy/*.mjs (one entry per
 * option, `null` exactly at the answer, so a list written in the wrong order
 * fails), which the reader loads after the page paints (loadChoiceWhy.mjs).
 * The notes stay out of the lesson content: the Spanish mirror and reader
 * structure laws compare that content string for string.
 *
 * This walks all 100 Course 1 lessons and all 20 Course 2 lessons and fails
 * when a question has no `optionWhy`, the list does not match the options, a
 * wrong choice has no explanation, an explanation is copied from the right
 * answer's feedback, or a choiceWhy file names a topic no lesson teaches.
 * Spanish lessons keep their single feedback (no new Spanish copy for now),
 * and the reader never shows an English note inside a Spanish lesson.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ALL_LESSONS } from '../src/content/academy/curriculum.js';
import { getLessonContent } from '../src/content/academy/lessonsIndex.js';
import { topicForLessonId } from '../src/content/academy/lessonRegistry.mjs';
import { COURSE2_LESSON_CONTENT } from '../src/content/academy/course2/course2Lessons.mjs';
import { COURSE2_LESSONS } from '../src/content/academy/course2/course2Curriculum.mjs';
import { PHASE_1_CHOICE_WHY } from '../src/content/academy/choiceWhy/phase1.mjs';
import { PHASE_2_CHOICE_WHY } from '../src/content/academy/choiceWhy/phase2.mjs';
import { PHASE_3_CHOICE_WHY } from '../src/content/academy/choiceWhy/phase3.mjs';
import { PHASE_4_CHOICE_WHY } from '../src/content/academy/choiceWhy/phase4.mjs';
import { PHASE_5_CHOICE_WHY } from '../src/content/academy/choiceWhy/phase5.mjs';
import { COURSE_2_CHOICE_WHY } from '../src/content/academy/choiceWhy/course2.mjs';
import { choiceNote, loadChoiceWhy } from '../src/content/academy/choiceWhy/loadChoiceWhy.mjs';

const READER_LESSONS = await Promise.all([
  ...ALL_LESSONS.map((meta) => ({ id: meta.id, content: getLessonContent(meta.id) })),
  ...Object.entries(COURSE2_LESSON_CONTENT).map(([id, content]) => ({ id, content })),
].map(async (lesson) => ({ ...lesson, notes: await loadChoiceWhy(lesson.id) })));

function questionsOf({ id, content, notes }) {
  return [['check', content?.quickCheck], ['practice', content?.transferExample]]
    .map(([kind, question]) => ({ where: `${id} ${kind}`, kind, question, why: notes?.[kind] }));
}

test('the reader has 120 lessons, each with a lesson check and a practice example', () => {
  assert.equal(READER_LESSONS.length, 120);
  for (const lesson of READER_LESSONS) {
    for (const { where, question } of questionsOf(lesson)) {
      assert.ok(question && Array.isArray(question.options) && question.options.length >= 2, `${where} has a question`);
      assert.ok(Number.isInteger(question.answerIndex) && question.options[question.answerIndex], `${where} has an answer`);
    }
  }
});

test('every choice of every reader question says why it is right or wrong', () => {
  const gaps = [];
  for (const lesson of READER_LESSONS) {
    for (const { where, question, why } of questionsOf(lesson)) {
      if (!Array.isArray(why) || why.length !== question.options.length) {
        gaps.push(`${where}: choiceWhy must have one entry per option (${question.options.length})`);
        continue;
      }
      const rightWhy = question.feedback || question.explanation;
      if (typeof rightWhy !== 'string' || rightWhy.trim().length < 10) gaps.push(`${where}: the right answer has no feedback`);
      why.forEach((text, index) => {
        if (index === question.answerIndex) {
          // null marks the answer, so a list shifted by one option fails here.
          if (text !== null) gaps.push(`${where}[${index}]: the answer's entry must be null (it keeps the lesson feedback)`);
          return;
        }
        if (typeof text !== 'string' || text.trim().length < 20) {
          gaps.push(`${where}[${index}] "${question.options[index]}": no explanation of why it is wrong`);
          return;
        }
        if (!/[.!?]$/.test(text.trim())) gaps.push(`${where}[${index}]: explanation must be a full sentence`);
        if (text.trim() === String(rightWhy).trim()) gaps.push(`${where}[${index}]: explanation copies the right answer's feedback`);
        if (/—/.test(text)) gaps.push(`${where}[${index}]: no em dashes`);
      });
    }
  }
  assert.deepEqual(gaps, []);
});

test('every choiceWhy entry belongs to a lesson that exists, with the same number of options', () => {
  const sources = {
    phase: { ...PHASE_1_CHOICE_WHY, ...PHASE_2_CHOICE_WHY, ...PHASE_3_CHOICE_WHY, ...PHASE_4_CHOICE_WHY, ...PHASE_5_CHOICE_WHY },
    course2: COURSE_2_CHOICE_WHY,
  };
  const phaseTopics = new Set(ALL_LESSONS.map((meta) => topicForLessonId(meta.id)));
  const course2Topics = new Set(COURSE2_LESSONS.map((meta) => meta.topic));
  for (const topic of Object.keys(sources.phase)) assert.ok(phaseTopics.has(topic), `choiceWhy names unknown topic ${topic}`);
  for (const topic of Object.keys(sources.course2)) assert.ok(course2Topics.has(topic), `choiceWhy names unknown Course 2 topic ${topic}`);
  assert.equal(Object.keys(sources.phase).length, 100);
  assert.equal(Object.keys(sources.course2).length, 20);
});

test('the reader picks the note for the chosen wrong answer and keeps feedback otherwise', async () => {
  const notes = await loadChoiceWhy(ALL_LESSONS[0].id);
  const check = getLessonContent(ALL_LESSONS[0].id).quickCheck;
  const wrong = check.answerIndex === 0 ? 1 : 0;
  assert.equal(choiceNote(notes, 'check', check, wrong), notes.check[wrong]);
  assert.equal(choiceNote(notes, 'check', check, check.answerIndex), null);
  assert.equal(choiceNote(notes, 'check', check, null), null);
  assert.equal(choiceNote(null, 'check', check, wrong), null);
  assert.equal(choiceNote(notes, 'check', { ...check, options: ['a'] }, wrong), null, 'a list that no longer matches is not shown');
  assert.equal(await loadChoiceWhy('not-a-lesson'), null);
  const c2 = Object.keys(COURSE2_LESSON_CONTENT)[0];
  assert.ok((await loadChoiceWhy(c2))?.check, 'Course 2 notes load by lesson id');
});

test('the lesson content itself is untouched (the Spanish mirror compares it string for string)', () => {
  for (const lesson of READER_LESSONS) {
    for (const { where, question } of questionsOf(lesson)) assert.equal(question.optionWhy, undefined, where);
  }
});

test('the reader loads the notes after paint, shows the picked choice\u2019s note, and only in English lessons', () => {
  const canvas = fs.readFileSync(new URL('../src/components/training/academy/LessonCanvas.jsx', import.meta.url), 'utf8');
  assert.match(canvas, /const englishLessonId = lesson\?\.lang === 'es' \? null : lesson\?\.id;/);
  assert.match(canvas, /loadChoiceWhy\(englishLessonId\)/);
  assert.match(canvas, /choiceNote\(choiceNotes\.notes, page\.kind, page\.question, choice\)/);
  assert.match(canvas, /renderText\(choiceFeedback, 'feedback'\)/);
  const loader = fs.readFileSync(new URL('../src/content/academy/choiceWhy/loadChoiceWhy.mjs', import.meta.url), 'utf8');
  assert.match(loader, /await import\('\.\/phase1\.mjs'\)/, 'each volume is its own deferred chunk');
});

test('feedback distinguishes the number of cards dealt from their identities and suits', () => {
  const deal = PHASE_3_CHOICE_WHY['open-early-position'].check[0];
  assert.match(deal, /each player receives two private cards/i);
  assert.doesNotMatch(deal, /same two cards/i);
  const pair = PHASE_4_CHOICE_WHY['paired-and-single-suit-boards'].check[1];
  assert.match(pair, /same rank in different suits/i);
  assert.match(pair, /at most four clubs/i);
  assert.doesNotMatch(pair, /both cards are clubs/i);
  assert.doesNotMatch(PHASE_2_CHOICE_WHY['call-with-one-chip'].check[0], /a raise must be announced/i);
});
