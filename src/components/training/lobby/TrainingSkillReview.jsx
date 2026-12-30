import { lazy, Suspense, useMemo, useState } from 'react';
import { useAcademyPrefs, resolveCourseLang } from '../../../lib/academy/academyPrefs';
import { placementGames, pokerDNA, skillLabel, skillId } from '../../../lib/training/skillReview.mjs';
import { trainingPortugueseTitle } from '../../../lib/training/trainingPortugueseTitles.mjs';
import styles from './TrainingSkillReview.module.css';

const CoachCheck = lazy(() => import('./TrainingCoachCheck'));
const SkillHistory = lazy(() => import('./TrainingSkillHistory'));

function reasonFor(row, es, pt) {
  if (pt) {
    if (!row) return 'Escolha um exercício. O resultado orienta a próxima prática.';
    const { recall, review, focus, correct, total } = row;
    if (row.reason === 'repeat') return 'Você errou a mesma pergunta duas vezes seguidas.';
    if (row.reason === 'recall') return 'Erros em perguntas que você já acertou · ' + recall.lost + '/' + recall.retested;
    if (row.reason === 'due') return 'Último resultado · ' + review.correct + '/' + review.total + '. Tente de memória.';
    if (focus) return skillLabel(focus.name, false, true) + ' · Acertos ' + focus.correct + '/' + focus.total;
    return correct < total ? 'Acertos · ' + correct + '/' + total : 'Acertou todas. Tente sem dicas.';
  }
  if (es) {
    if (!row) return 'Elige un ejercicio. Tu resultado orientará la próxima práctica.';
    const { recall, review, focus, correct, total } = row;
    if (row.reason === 'repeat') return 'Fallaste la misma pregunta dos veces seguidas.';
    if (row.reason === 'recall') return 'Fallos en preguntas que antes acertaste · ' + recall.lost + '/' + recall.retested;
    if (row.reason === 'due') return 'Último resultado · ' + review.correct + '/' + review.total + '. Inténtalo de memoria.';
    if (focus) return skillLabel(focus.name, true) + ' · Aciertos ' + focus.correct + '/' + focus.total;
    return correct < total ? 'Aciertos · ' + correct + '/' + total : 'Todas correctas. Inténtalo sin pistas.';
  }
  if (!row) return 'Choose a starting drill. Your first score guides the next one.';
  const { recall, review, focus, correct, total } = row;
  if (row.reason === 'repeat') {
    const count = recall.repeatedMisses;
    return count === 1 ? 'You missed the same question twice in a row.'
      : `You missed the same ${count} questions twice in a row.`;
  }
  if (row.reason === 'recall') {
    return `You missed ${recall.lost} of ${recall.retested} questions you got right at least a day earlier.`;
  }
  if (row.reason === 'due') {
    return `Last score was ${review.correct}/${review.total}, ${review.days} ${review.days === 1 ? 'day' : 'days'} ago. Try it again from memory.`;
  }
  if (focus) return `${focus.name} · ${focus.total - focus.correct} missed out of ${focus.total}.`;
  if (correct < total) return `${total - correct} missed out of ${total}. Explain your choice before answering.`;
  return `All ${total} correct. Try another round without hints.`;
}

function Scores({ label, rows, es, pt }) {
  if (!rows?.length) return null;
  return (
    <ul className={styles.skills} aria-label={label}>
      {rows.map(({ name, correct, total }) => (
        <li key={name}>
          <span>{skillLabel(name, es, pt)}</span>
          <span>{correct}/{total}</span>
          <progress aria-label={skillLabel(name, es, pt)} value={correct} max={total} />
        </li>
      ))}
    </ul>
  );
}

export default function TrainingSkillReview({ sessions, onLearn, onPlay, lang }) {
  const [prefs] = useAcademyPrefs();
  const pt = lang === 'pt' || (!lang && prefs?.courseLang === 'pt');
  const es = !pt && resolveCourseLang(lang, prefs) === 'es';
  const language = pt ? 'pt' : es ? 'es' : 'en';
  const [open, setOpen] = useState(false);
  const { reviews, suggested, domains } = useMemo(() => pokerDNA(sessions), [sessions]);
  const [selection, setSelection] = useState(null);
  const placement = Array.isArray(sessions) && sessions.length === 0;
  const choices = placement ? placementGames.map(game => ({ game })) : reviews;
  const current = choices.find(row => row.game.id === selection) || suggested || choices[0];
  if (!current) return null;

  const { game, correct, total, breakdown, recall, review } = current;
  const repeated = breakdown?.repeated;
  const displayTitle = item => (pt && trainingPortugueseTitle(item.id)) || item.exerciseTitle || item.name;
  const title = displayTitle(game);
  const wait = review && review.interval - review.days;
  return (
    <section className={styles.panel} lang={language} aria-label={pt ? 'Guia do Jarvis' : es ? 'Guía de Jarvis' : 'Jarvis Coaching'} data-training-skill-review={game.id}>
      <h2>{pt ? placement ? 'Jarvis · Por onde começar' : 'Jarvis · Próximo exercício' : es ? placement ? 'Jarvis · Por dónde empezar' : 'Jarvis · Próximo ejercicio' : placement ? 'Jarvis · Find Your Starting Point' : 'Jarvis · Next Drill'}</h2>
      {choices.length === 1 ? <strong>{title}</strong> : (
        <select aria-label={pt ? 'Escolher exercício' : es ? 'Elegir ejercicio' : placement ? 'Choose Your First Drill' : 'Choose A Game To Review'}
          value={game.id} onChange={event => setSelection(event.target.value)}>
          {choices.map(row => <option key={row.game.id} value={row.game.id}>
            {displayTitle(row.game)}{placement ? '' : ` · ${row.correct}/${row.total}`}
          </option>)}
        </select>
      )}
      <div aria-live="polite" aria-atomic="true">
        <p>{reasonFor(placement ? null : current, es, pt)}</p>
        <p className={styles.tip}>{pt ? 'Explique a decisão antes de responder.' : es ? 'Explica tu decisión antes de responder.' : current.tip || game.focus}</p>
      </div>
      <button className="sd-button sd-primary" type="button"
        onClick={() => onPlay(game, { questionsCount: 10 })}>{pt ? 'Praticar 10' : es ? 'Practicar 10' : 'Practice 10'}</button>
      <details onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>{pt ? placement ? 'Como funciona' : 'Meu perfil de pôquer' : es ? placement ? 'Cómo funciona' : 'Mi perfil de póker' : placement ? 'How It Works' : 'My Poker DNA'}</summary>
        {open && <Suspense fallback={<p role="status">{pt ? 'Carregando…' : es ? 'Cargando…' : 'Loading…'}</p>}>
          <CoachCheck key={game.id + language} gameId={game.id} lang={language} skill={skillId(current.focus?.name)} />
        </Suspense>}
        {placement ? <p>{pt ? 'Cada rodada tem 10 perguntas. Jarvis usa os resultados para sugerir o próximo exercício.' : es ? 'Cada ronda tiene 10 preguntas. Jarvis usará tus resultados para sugerirte otro ejercicio.' :
          'Each round has 10 questions. Your scores help Jarvis suggest a game to practice next.'}</p> : (
          <>
            {open && <Suspense fallback={<p role="status">{pt ? 'Carregando…' : es ? 'Cargando…' : 'Loading…'}</p>}>
              <SkillHistory key={game.id} game={game} es={es} pt={pt} focus={current.focus?.name} />
            </Suspense>}
            <p>{pt ? 'Acertos por assunto em até 10 sessões recentes.' : es ? 'Aciertos por tema en hasta 10 sesiones recientes.' : 'Correct answers by subject across up to 10 recent sessions.'}</p>
            <Scores label={pt ? 'Acertos por assunto' : es ? 'Aciertos por tema' : 'Correct Answers By Subject'} rows={domains} es={es} pt={pt} />
            <p><strong>{title} · {correct}/{total} {pt ? 'acertos' : es ? 'aciertos' : 'Correct'}</strong>
              {breakdown && <> · {breakdown.distinct} {pt ? 'perguntas diferentes' : es ? 'preguntas distintas' : breakdown.distinct === 1 ? 'distinct question' : 'distinct questions'}</>}
            </p>
            <Scores label={pt ? 'Acertos por habilidade' : es ? 'Aciertos por habilidad' : 'Correct Answers By Skill'} rows={breakdown?.skills} es={es} pt={pt} />
            {repeated && <p>{pt ? 'Mesmas perguntas · Primeira tentativa' : es ? 'Mismas preguntas · Primer intento' : 'Same questions · First'} {repeated.first}/{repeated.total} · {pt ? 'Última' : es ? 'Último' : 'Latest'} {repeated.latest}/{repeated.total}</p>}
            {recall?.corrected > 0 && <p>{pt ? 'Erros corrigidos na próxima tentativa' : es ? 'Fallos corregidos en el siguiente intento' : 'Mistakes corrected on the next try'} · {recall.corrected}</p>}
            {recall?.retested > 0 && <p>{pt ? 'Acertos mantidos após um dia ou mais' : es ? 'Aciertos mantenidos tras un día o más' : 'Still correct after at least a day'} · {recall.retained}/{recall.retested}</p>}
            {review && <p>{pt ? wait > 0 ? 'Dias até a revisão · ' + wait : 'Revise hoje.' : es ? wait > 0 ? 'Repaso en días · ' + wait : 'Repasa hoy.'
              : wait > 0 ? `Suggested review in ${wait} ${wait === 1 ? 'day' : 'days'}.` : 'Suggested review today.'}</p>}
          </>
        )}
        <button className="sd-button" type="button" onClick={() => onLearn(game)}>{pt ? 'Ver exemplo' : es ? 'Ver ejemplo' : 'See Example'}</button>
      </details>
    </section>
  );
}
