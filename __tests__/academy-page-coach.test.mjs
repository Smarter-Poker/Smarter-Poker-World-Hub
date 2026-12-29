import assert from 'node:assert/strict';
import test from 'node:test';
import { ALL_LESSONS } from '../src/content/academy/curriculum.js';
import { COURSE2_LESSONS } from '../src/content/academy/course2/course2Curriculum.mjs';
import { getCourse2LessonContent } from '../src/content/academy/course2/course2Lessons.mjs';
import { getLessonContent } from '../src/content/academy/lessonsIndex.js';
import { lessonForCourseLang, loadSpanishLessonsForPhase } from '../src/content/academy/es/loadSpanish.mjs';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';
import { answerTutorQuestion } from '../src/lib/academy/pageCoach.server.mjs';

test('Jarvis rehearses the exact authored practice in both reader languages without sending an answer key', async () => {
  for (const { id } of [...ALL_LESSONS, ...COURSE2_LESSONS]) {
    const lesson = getLessonContent(id) || getCourse2LessonContent(id);
    for (const lang of lesson.phaseNumber <= 5 ? ['en', 'es'] : ['en']) {
      const es = lang === 'es';
      const context = { lessonId: id, lang, pageIndex: 0 };
      const material = es ? lessonForCourseLang(lesson, lang, await loadSpanishLessonsForPhase('phase-' + lesson.phaseNumber)) : lesson;
      const practice = material.transferExample;
      const result = await answerTutorQuestion({ ...context, question: es ? 'Ponme a prueba' : 'Quiz me' });
      assert.ok(result.reply.includes(practice.prompt), id);
      assert.deepEqual(result.practiceOptions, practice.options);
      assert.deepEqual(Object.keys(result).sort(), ['domain', 'page', 'phaseGuard', 'practiceOptions', 'reply']);
      for (const [practiceChoice, question] of practice.options.entries()) {
        const answer = await answerTutorQuestion({ ...context, practiceChoice, question });
        assert.equal(answer.practiceCorrect, practiceChoice === practice.answerIndex);
        assert.ok(answer.reply.includes(practice.explanation), id);
        if (!answer.practiceCorrect) assert.ok(answer.reply.includes(practice.retryExample), id);
      }
      const another = await answerTutorQuestion({ ...context, question: es ? 'Otro ejemplo' : 'Another example' });
      assert.ok(another.reply.includes(practice.retryExample), id);
      const why = await answerTutorQuestion({ ...context, question: es ? 'Explica el razonamiento' : 'Explain the reasoning' });
      assert.ok(why.reply.includes(material.beginnerTrap) && why.reply.includes(material.proTip), id);
      assert.doesNotMatch(why.reply, /undefined|NaN|\[object Object\]/);
    }
  }
});

test('practice feedback only accepts a valid numeric choice on a teaching page', async () => {
  const lessonId = 'lesson-1-1-1';
  const input = { lessonId, question: 'My answer', pageIndex: 0 };
  for (const practiceChoice of ['0', -1, 0.5, 1000, null]) {
    assert.equal((await answerTutorQuestion({ ...input, practiceChoice })).practiceCorrect, undefined);
  }
  for (const [pageIndex, page] of buildLessonReaderPages(getLessonContent(lessonId)).entries()) {
    if (page.kind === 'teaching') continue;
    const answer = await answerTutorQuestion({ ...input, pageIndex, practiceChoice: 0 });
    assert.equal(answer.practiceCorrect, undefined);
    assert.equal(answer.practiceOptions, undefined);
    assert.equal(answer.page, undefined);
  }
});

test('a Spanish page, action prompt or math follow-up stays in context', async () => {
  const ask = (question, lang = 'es') => answerTutorQuestion({ question, lang, lessonId: 'lesson-1-1-1', pageIndex: 0 });
  assert.match((await ask('Explica esta página desde cero')).reply, /52 cartas/);
  assert.match((await ask('¿Cuántas cartas hay en el flop?')).reply, /tres cartas comunitarias/);
  assert.match((await ask('¿Por qué no puedo pasar?')).reply, /debes 6/);
  assert.match((await ask('¿Qué pasa si subo?')).reply, /10 más/);
  assert.match((await ask('Why can’t I check?', 'en')).reply, /owe nothing/);
  assert.match((await ask('What if I raise?', 'en')).reply, /10 more/);
  assert.equal((await ask('Ver las cuentas')).calculator, 'price');
  assert.equal((await ask('Show me the math for outs', 'en')).calculator, 'outs');
  assert.equal((await ask('Show me the math for SPR', 'en')).calculator, 'spr');
  assert.match((await ask('What is a kicker?', 'en')).reply, /^\*\*Kicker\*\*/);
});
