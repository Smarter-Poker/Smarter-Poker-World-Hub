import { lazy, Suspense, useMemo, useState } from 'react';
import { useAcademyPrefs, resolveCourseLang } from '../../../lib/academy/academyPrefs';
import { placementGames, pokerDNA, skillLabel } from '../../../lib/training/skillReview.mjs';
import styles from './TrainingSkillReview.module.css';

const SkillHistory = lazy(() => import('./TrainingSkillHistory'));

function reasonFor(row, es) {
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

function Scores({ label, rows, es }) {
  if (!rows?.length) return null;
  return (
    <ul className={styles.skills} aria-label={label}>
      {rows.map(({ name, correct, total }) => (
        <li key={name}>
          <span>{skillLabel(name, es)}</span>
          <span>{correct}/{total}</span>
          <progress aria-label={skillLabel(name, es)} value={correct} max={total} />
        </li>
      ))}
    </ul>
  );
}

export default function TrainingSkillReview({ sessions, onLearn, onPlay, lang }) {
  const [prefs] = useAcademyPrefs();
  const es = resolveCourseLang(lang, prefs) === 'es';
  const [open, setOpen] = useState(false);
  const { reviews, suggested, domains } = useMemo(() => pokerDNA(sessions), [sessions]);
  const [selection, setSelection] = useState(null);
  const placement = Array.isArray(sessions) && sessions.length === 0;
  const choices = placement ? placementGames.map(game => ({ game })) : reviews;
  const current = choices.find(row => row.game.id === selection) || suggested || choices[0];
  if (!current) return null;

  const { game, correct, total, breakdown, recall, review } = current;
  const repeated = breakdown?.repeated;
  const title = game.exerciseTitle || game.name;
  const wait = review && review.interval - review.days;
  return (
    <section className={styles.panel} lang={es ? 'es' : 'en'} aria-label={es ? 'Guía de Jarvis' : 'Jarvis Coaching'} data-training-skill-review={game.id}>
      <h2>{es ? placement ? 'Jarvis · Por dónde empezar' : 'Jarvis · Próximo ejercicio' : placement ? 'Jarvis · Find Your Starting Point' : 'Jarvis · Next Drill'}</h2>
      {choices.length === 1 ? <strong>{title}</strong> : (
        <select aria-label={es ? 'Elegir ejercicio' : placement ? 'Choose Your First Drill' : 'Choose A Game To Review'}
          value={game.id} onChange={event => setSelection(event.target.value)}>
          {choices.map(row => <option key={row.game.id} value={row.game.id}>
            {row.game.exerciseTitle || row.game.name}{placement ? '' : ` · ${row.correct}/${row.total}`}
          </option>)}
        </select>
      )}
      <div aria-live="polite" aria-atomic="true">
        <p>{reasonFor(placement ? null : current, es)}</p>
        <p className={styles.tip}>{es ? 'Explica tu decisión antes de responder.' : current.tip || game.focus}</p>
      </div>
      <button className="sd-button sd-primary" type="button"
        onClick={() => onPlay(game, { questionsCount: 10 })}>{es ? 'Practicar 10' : 'Practice 10'}</button>
      <details onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>{es ? placement ? 'Cómo funciona' : 'Mi perfil de póker' : placement ? 'How It Works' : 'My Poker DNA'}</summary>
        {placement ? <p>{es ? 'Cada ronda tiene 10 preguntas. Jarvis usará tus resultados para sugerirte otro ejercicio.' :
          'Each round has 10 questions. Your scores help Jarvis suggest a game to practice next.'}</p> : (
          <>
            {open && <Suspense fallback={<p role="status">{es ? 'Cargando…' : 'Loading…'}</p>}>
              <SkillHistory key={game.id} game={game} es={es} focus={current.focus?.name} />
            </Suspense>}
            <p>{es ? 'Aciertos por tema en hasta 10 sesiones recientes.' : 'Correct answers by subject across up to 10 recent sessions.'}</p>
            <Scores label={es ? 'Aciertos por tema' : 'Correct Answers By Subject'} rows={domains} es={es} />
            <p><strong>{title} · {correct}/{total} {es ? 'aciertos' : 'Correct'}</strong>
              {breakdown && <> · {breakdown.distinct} {es ? 'preguntas distintas' : breakdown.distinct === 1 ? 'distinct question' : 'distinct questions'}</>}
            </p>
            <Scores label={es ? 'Aciertos por habilidad' : 'Correct Answers By Skill'} rows={breakdown?.skills} es={es} />
            {repeated && <p>{es ? 'Mismas preguntas · Primer intento' : 'Same questions · First'} {repeated.first}/{repeated.total} · {es ? 'Último' : 'Latest'} {repeated.latest}/{repeated.total}</p>}
            {recall?.corrected > 0 && <p>{es ? 'Fallos corregidos en el siguiente intento' : 'Mistakes corrected on the next try'} · {recall.corrected}</p>}
            {recall?.retested > 0 && <p>{es ? 'Aciertos mantenidos tras un día o más' : 'Still correct after at least a day'} · {recall.retained}/{recall.retested}</p>}
            {review && <p>{es ? wait > 0 ? 'Repaso en días · ' + wait : 'Repasa hoy.'
              : wait > 0 ? `Suggested review in ${wait} ${wait === 1 ? 'day' : 'days'}.` : 'Suggested review today.'}</p>}
          </>
        )}
        <button className="sd-button" type="button" onClick={() => onLearn(game)}>{es ? 'Ver ejemplo' : 'See Example'}</button>
      </details>
    </section>
  );
}
