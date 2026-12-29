import { useRef, useState } from 'react';
import { authedFetch } from '../../../lib/authUtils';
import styles from './TrainingSkillReview.module.css';

// Only the question, ticket and latest verified solution live here. Leaving
// this panel discards the practice round and never touches scored attempts.
export default function TrainingCoachCheck({ gameId, skill, lang }) {
  const t = (en, es, pt) => lang === 'es' ? es : lang === 'pt' ? pt : en;
  const [question, setQuestion] = useState(null);
  const [value, setValue] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(null);
  const lock = useRef(false);
  const valid = /^\d{1,5}$/.test(value);

  async function send(event) {
    event.preventDefault();
    if (lock.current || (question && !valid)) return;
    lock.current = true;
    setBusy(true);
    const body = pending.current ?? (question
      ? { gameId, lang, action: 'grade', ticket: question.ticket, answer: Number(value) }
      : { gameId, lang, action: 'start', skill });
    pending.current = body;
    try {
      const response = await authedFetch('/api/training/diagnostic', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body), cache: 'no-store',
      });
      if (!response.ok) {
        if ([400, 401, 409].includes(response.status)) {
          pending.current = null;
          setQuestion(null);
          setValue('');
          setFeedback(null);
          setError('restart');
          return;
        }
        throw new Error('Unavailable');
      }
      const data = await response.json();
      const next = data?.question;
      const step = (question?.step || 0) + 1;
      if (data?.success !== true || data.practiceOnly !== true ||
        (question && (typeof data.correct !== 'boolean' || typeof data.explanation !== 'string' || !data.explanation)) ||
        (step === 4 ? next !== null : next?.step !== step || !next.ticket || !next.prompt || !next.unit ||
          ![next.ticket, next.prompt, next.unit].every(field => typeof field === 'string'))) throw new Error('Unverified check');
      pending.current = null;
      setQuestion(next);
      setFeedback(question ? { correct: data.correct, explanation: data.explanation } : null);
      setValue('');
      setError(null);
    } catch {
      setError('retry');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} className={styles.check} data-training-coach-check={gameId}>
      <div role="status" aria-atomic="true">
        {feedback && <>
          <strong>{feedback.correct ? t('Correct', 'Correcto', 'Correto') : t('Review the calculation', 'Repasa el cálculo', 'Revise o cálculo')}</strong>
          <p>{feedback.explanation}</p>
        </>}
        {question && <>
          <p>{question.step}/3 · {feedback && !feedback.correct
            ? t('Try a simpler step', 'Prueba un paso más sencillo', 'Tente uma etapa mais simples')
            : t('Practice only', 'Solo práctica', 'Apenas prática')}</p>
          <p>{question.prompt}</p>
        </>}
        {error && <p>{error === 'retry'
          ? t('Could not verify. Retry the same answer.', 'No se pudo verificar. Reintenta.', 'Não foi possível verificar. Tente novamente.')
          : t('Start a new check.', 'Empieza otra prueba.', 'Inicie outro teste.')}</p>}
      </div>
      {question && <label>{t('Answer', 'Respuesta', 'Resposta')} · {question.unit}
        <input inputMode="numeric" type="text" autoComplete="off" maxLength={5} readOnly={busy || error === 'retry'}
          value={value} onChange={event => setValue(event.target.value)} />
      </label>}
      {value && !valid && <span role="alert">{t('Enter a whole number.', 'Escribe un entero.', 'Digite um número inteiro.')}</span>}
      <button type="submit" className="sd-button" disabled={busy || Boolean(question && !valid)}>
        {busy ? t('Checking…', 'Verificando…', 'Verificando…') : error === 'retry' ? t('Retry', 'Reintentar', 'Tentar novamente') :
          question ? t('Check answer', 'Comprobar', 'Conferir') : t('Try 3 new calculations', 'Probar 3 cálculos nuevos', 'Tentar 3 novos cálculos')}
      </button>
    </form>
  );
}
