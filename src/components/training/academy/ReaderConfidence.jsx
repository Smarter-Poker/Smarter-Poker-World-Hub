import React, { useEffect, useRef, useState } from 'react';
import { confidenceKey, dueAt, readRecall, recallPlan, recordRecall } from '../../../lib/academy/readerConfidence.mjs';
import styles from './ReaderConfidence.module.css';

const feedback = {
  sure: {
    en: ['Check Your Assumption Against The Explanation. Which Detail Changes Your Answer?', 'Explain Your Reasoning Before Moving On.'],
    es: ['Compara Tu Idea Con La Explicación. ¿Qué Detalle Cambia Tu Respuesta?', 'Explica Tu Razonamiento Antes De Seguir.'],
  },
  unsure: {
    en: ['Read The Explanation, Then Try Again In Your Own Words.', 'You Got It. Which Clue Helped You Decide?'],
    es: ['Lee La Explicación E Inténtalo De Nuevo Con Tus Propias Palabras.', 'Acertaste. ¿Qué Pista Te Ayudó A Decidir?'],
  },
};

// Remount on account, lesson or question change. This only observes the
// learner's first rated choice and never controls grading or navigation.
export default function ReaderConfidence({ owner, topic, kind, page, lang, correct }) {
  const key = confidenceKey(owner);
  const [rating, setRating] = useState('');
  const [rows, setRows] = useState([]);
  const [attempt, setAttempt] = useState(null);
  const recorded = useRef(false);
  const es = lang === 'es';
  useEffect(() => {
    function refresh() { setRows(readRecall(key)); }
    refresh();
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [key]);
  useEffect(() => {
    if (!rating || correct === null || recorded.current) return;
    recorded.current = true;
    const row = recordRecall(key, { topic, kind, page, rating, right: correct }, Date.now());
    setAttempt({ right: correct, row });
    if (row) setRows(readRecall(key));
  }, [correct, rating, key, topic, kind, page]);

  const plan = recallPlan(rows, Date.now(), lang);
  const date = attempt?.row && new Date(dueAt(attempt.row));
  if (correct !== null && !attempt && !plan.due) return null;
  return (
    <div className={styles.panel} data-reader-confidence="">
      {correct === null && <label>
        {es ? 'Confianza (Opcional)' : 'Confidence (Optional)'}
        <select value={rating} onChange={e => setRating(e.target.value)}>
          <option value="">{es ? 'Sin Calificar' : 'Skip Rating'}</option>
          <option value="unsure">{es ? 'Tengo Dudas' : 'Unsure'}</option>
          <option value="sure">{es ? 'Tengo Confianza' : 'Confident'}</option>
        </select>
      </label>}
      {attempt && <div role="status" aria-live="polite">
        {correct === attempt.right && feedback[rating][es ? 'es' : 'en'][Number(correct)]}
        {date && <span>{es ? 'Próximo Repaso En Este Dispositivo' : 'Next Review On This Device'} · <time dateTime={date.toISOString()}>
          {date.toLocaleString(es ? 'es' : 'en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
        </time></span>}
      </div>}
      {plan.sure > 0 && <span>{es ? 'Aciertos Con Confianza En Este Dispositivo' : 'Confident Answers Correct On This Device'} · {plan.right}/{plan.sure}</span>}
      {plan.due > 0 && <a href={plan.target}>{es ? 'Repasar Ahora' : 'Review Now'} · {plan.lesson} ({plan.due})</a>}
    </div>
  );
}
