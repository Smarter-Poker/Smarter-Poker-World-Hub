// Only the authored, ungraded reader material is used here. Practice has no
// path to the assessment bank, grade endpoint or learner progress.
import { getLessonContent } from '../../content/academy/lessonsIndex.js';
import { getCourse2LessonContent } from '../../content/academy/course2/course2Lessons.mjs';
import { loadSpanishLessonsForPhase, lessonForCourseLang } from '../../content/academy/es/loadSpanish.mjs';
import { buildLessonReaderPages, readerPageNarration } from '../../components/training/academy/lessonReaderPages.mjs';
import { buildBeginnerAnswer } from './academyEngine.server.js';

function firstSentence(text) {
  return text.trim().split(/(?<=[.!?])\s+/)[0];
}

export async function answerTutorQuestion(input) {
  const { question, lessonId, pageIndex, practiceChoice } = input;
  if (typeof lessonId !== 'string' || !Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex > 200) {
    return buildBeginnerAnswer(input);
  }
  const original = getLessonContent(lessonId) || getCourse2LessonContent(lessonId);
  if (!original?.id) return buildBeginnerAnswer(input);
  const spanish = input.lang === 'es' && original.phaseNumber <= 5;
  const lesson = spanish ? lessonForCourseLang(original, 'es', await loadSpanishLessonsForPhase('phase-' + original.phaseNumber)) : original;
  const page = buildLessonReaderPages(lesson)[pageIndex];
  if (page?.kind !== 'teaching') return buildBeginnerAnswer(input);
  const es = lesson.lang === 'es';
  const title = page.topicHeading || page.title;
  const say = (en, translated) => es ? translated : en;
  const reply = (label, body, extra) => ({
    reply: '**' + label + '**\n' + body,
    domain: lesson.headline,
    page: { index: pageIndex, title },
    phaseGuard: say('Page ', 'Página ') + (pageIndex + 1) + ' · ' + title,
    ...extra,
  });
  const q = question.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’]/g, "'").trim();
  const practice = lesson.transferExample;
  if (practice && Number.isInteger(practiceChoice) && practiceChoice >= 0 && practiceChoice < practice.options.length) {
    const correct = practiceChoice === practice.answerIndex;
    return reply(correct ? say('Correct', 'Correcto') : say('Try This Approach', 'Prueba Este Enfoque'),
      practice.explanation + (correct ? '' : '\n\n' + practice.retryExample), { practiceCorrect: correct });
  }
  if (practice && /\b(quiz me|test me|practice question|ponme a prueba|hazme una pregunta|preguntame|practicar)\b/.test(q)) {
    return reply(say('Practice Without A Score', 'Práctica Sin Puntuación'), practice.prompt, {
      practiceOptions: practice.options,
    });
  }
  if (/\b(why (?:can't|cant|can i not) i check|por que no puedo (?:pasar|hacer check))\b/.test(q)) {
    return reply(say('When You Can Check', 'Cuándo Puedes Pasar'), say(
      'You can check on your turn if you owe nothing. If someone bets 6 chips on the flop and you have put in zero this round, you face 6. You can fold, call or raise if permitted. If you posted the big blind and everyone else just called or folded, you can check when action reaches you.',
      'Puedes pasar en tu turno si no debes fichas. Si alguien apuesta 6 fichas en el flop y aún no pusiste nada en esa ronda, debes 6 para igualar. Puedes retirarte, igualar o subir si se permite. Si pusiste la ciega grande y los demás solo igualaron o se retiraron, puedes pasar cuando te toque actuar.'));
  }
  if (/\b(what (?:happens )?if i raise|si subo|si resubo)\b/.test(q)) {
    return reply(say('A Raise Changes The Price', 'Una Subida Cambia El Precio'), say(
      'Heads-up in no-limit Hold’em, your opponent bets 6 chips on the flop. With enough chips, a full raise must reach at least 12. If you raise to 16, your opponent needs 10 more to call and may also fold or raise again. Compare the worse hands that might call with the better hands that might fold.',
      'En un duelo de Hold’em sin límite, tu rival apuesta 6 fichas en el flop. Con fichas suficientes, una subida completa debe llegar como mínimo a 12. Si subes a 16, tu rival necesita 10 más para igualar y también puede retirarse o volver a subir. Compara las manos peores que podrían igualar con las mejores que podrían retirarse.'));
  }
  if (/\b(show (?:me )?the math(?:ematics)?|do the math|pot odds calculator|calcular|calculos|matematicas|haz las cuentas|ver las cuentas)\b/.test(q)) {
    const context = ((page.copy || '') + ' ' + title + ' ' + (page.blocks || []).map(b => b.text).join(' ')).toLowerCase();
    const choose = text => /\bspr\b|stack.to.pot/.test(text) ? 'spr' : /\bouts?\b|flush draw|proyecto de color/.test(text) ? 'outs' : null;
    return reply(say('Try The Numbers', 'Prueba Con Los Números'), say(
      'Change the values in this separate heads-up example to see how the calculation works.',
      'Cambia los valores de este ejemplo aparte, con dos jugadores, para ver cómo se hace el cálculo.'), { calculator: choose(q) || choose(context) || 'price' });
  }
  if (/\b(another example|different example|one more example|otro ejemplo|otra mano)\b/.test(q) && practice?.retryExample) {
    return reply(say('Another Example', 'Otro Ejemplo'), practice.retryExample);
  }
  if (/\b(example hand for this page|give me an example|show me an example|dame un ejemplo|muestrame un ejemplo)\b/.test(q)) {
    return reply(say('Worked Example', 'Ejemplo Resuelto'), lesson.workedExample);
  }
  if (/\b(explain (?:that |this |it )?(?:more )?simply|simpler|without (?:poker )?jargon|one sentence|1 sentence|mas sencillo|mas facil|sin tecnicismos|una frase)\b/.test(q)) {
    const body = page.copy || page.blocks?.find(b => b.text)?.text || lesson.summary;
    const takeaway = firstSentence(body);
    return reply(say('One Thing To Remember', 'Una Idea Para Recordar'), takeaway);
  }
  if (/^(?:why\??|why is that\??|walk me through (?:it|the reasoning)|explain the reasoning|how should i think about this|¿?por que\??|explica el razonamiento|explicame el razonamiento|paso a paso)$/.test(q)) {
    return reply(say('Think It Through', 'Piensa Paso A Paso'), [
      lesson.summary,
      '**' + say('Watch For This', 'Presta Atención A Esto') + '**\n' + lesson.beginnerTrap,
      '**' + say('Your Next Step', 'Tu Siguiente Paso') + '**\n' + lesson.proTip,
    ].join('\n\n'));
  }
  if (es) {
    if (/\b(error|trampa|errores|evitar)\b/.test(q)) return reply('Error Frecuente', lesson.beginnerTrap + '\n\n' + lesson.proTip);
    if (/\b(kicker|desempate)\b/.test(q)) return reply('Carta De Desempate', 'Si dos jugadores tienen el mismo par, compara las otras tres cartas de sus mejores cinco, de mayor a menor. La primera diferencia decide quién gana. Si las cinco cartas tienen los mismos valores, se reparte el bote.');
    if (/\b(flop|turn|river|comunitarias)\b/.test(q) && /\b(cuantas|cuantos)\b/.test(q)) return reply('Las Cartas Comunitarias', 'En Hold’em se reparten tres cartas comunitarias en el flop. El turn añade una cuarta y el river añade la quinta.');
    return reply('Esta Página En Palabras Sencillas', readerPageNarration(page, 'es'));
  }
  return buildBeginnerAnswer(input);
}
