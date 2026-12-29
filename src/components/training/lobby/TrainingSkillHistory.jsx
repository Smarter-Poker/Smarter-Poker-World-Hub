import { useEffect, useRef, useState } from 'react';
import { lessonHrefForTopic } from '../../../content/academy/lessonRegistry.mjs';
import { authedFetch } from '../../../lib/authUtils';
import { skillLabel, skillTrends } from '../../../lib/training/skillReview.mjs';
import { skillReplay } from '../../../lib/training/skillReplay.mjs';
import { reviewedHandPresentation } from '../../../lib/training/reviewedHandPresentation.mjs';
import styles from './TrainingSkillReview.module.css';

function foundation(game, focus) {
  if (game.category === 'PSYCHOLOGY') return ['know-when-to-pause', 'When to pause', 'Cuándo parar'];
  if (/Call|Pot Odds|Defense/.test(focus)) return ['price-of-a-call', 'Call price', 'Precio de igualar'];
  if (/Stack/.test(focus)) return ['stacks-and-the-pot', 'Stacks and pot', 'Fichas y bote'];
  if (/Outs|Combinations/.test(focus)) return ['count-helpful-cards', 'Count outs', 'Contar cartas favorables'];
  if (['MTT', 'SPINS'].includes(game.category)) return ['tournament-stack', 'Tournament stacks', 'Fichas en torneos'];
  return ['bet-with-a-purpose', 'Why bet?', '¿Por qué apostar?'];
}

function Replay({ miss, es }) {
  const op = useRef(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  async function run(choice) {
    if (lock.current || result) return;
    lock.current = true;
    setBusy(true);
    try {
      op.current ??= skillReplay(miss, authedFetch, 'review-' + globalThis.crypto.randomUUID());
      if (choice) setResult(await op.current.answer(choice));
      else setQuestion(await op.current.start());
      setError(null);
    } catch {
      setError({ choice });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const hand = question && reviewedHandPresentation(question);
  const context = question?.scenario?.description || question?.scenario?.context;
  return (
    <div>
      {question && <>
        {hand.playable && <p>{hand.heroPosition} · {hand.hero.join(' ')} · {hand.heroRemaining} BB
          <br />{hand.villainPosition} · {hand.villainRemaining} BB
          <br />{hand.board.join(' ')} · {es ? 'Bote' : 'Pot'} {hand.livePot} BB
          {hand.toCall != null && <> · {es ? 'Igualar' : 'Call'} {hand.toCall} BB</>}</p>}
        {typeof context === 'string' && context !== question.question && <p lang="en">{context}</p>}
        <p lang="en"><strong>{question.question}</strong></p>
      </>}
      {busy && <p role="status">{es ? 'Verificando…' : 'Verifying…'}</p>}
      {result ? <div role="status">
        <strong>{result.correct ? es ? 'Correcto' : 'Correct' : es ? 'Incorrecto' : 'Incorrect'}</strong>
        {typeof result.explanation === 'string' && <p lang="en">{result.explanation}</p>}
      </div> : error ? <>
        <p role="alert">{es ? 'No se pudo verificar la práctica.' : 'Practice could not be verified.'}</p>
        <button type="button" className="sd-button" disabled={busy} onClick={() => run(error.choice)}>{es ? 'Reintentar' : 'Retry'}</button>
      </> : question ? question.options.map(o => (
        <button key={o.id} type="button" lang="en" className="sd-button" disabled={busy} onClick={() => run(o.id)}>{o.text}</button>
      )) : <button className="sd-button" type="button" disabled={busy} onClick={() => run()}>
        {es ? 'Repetir sin premios' : 'Replay without rewards'}
      </button>}
    </div>
  );
}

function score(value) {
  if (!value) return '…';
  if (!value.total) return '·';
  return <>{value.correct}/{value.total}<br />{Math.round(100 * value.correct / value.total)}%</>;
}

export default function TrainingSkillHistory({ game, es, focus }) {
  const [data, setData] = useState(null);
  const [retry, setRetry] = useState(0);
  const [skill, setSkill] = useState('');
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const res = await authedFetch('/api/training/get-sessions?scope=skill-trends&gameId=' + encodeURIComponent(game.id), {
          cache: 'no-store', signal,
        });
        const history = res.ok && skillTrends(await res.json(), game.id);
        if (!signal.aborted) setData(history || false);
      } catch {
        if (!signal.aborted) setData(false);
      }
    }
    load();
    return () => controller.abort();
  }, [game.id, retry]);

  if (data === null) return <p role="status">{es ? 'Cargando…' : 'Loading…'}</p>;
  if (!data) return <>
    <p role="alert">{es ? 'Historial no disponible.' : 'History unavailable.'}</p>
    <button type="button" className="sd-button" onClick={() => { setData(null); setRetry(n => n + 1); }}>
      {es ? 'Reintentar' : 'Retry'}
    </button>
  </>;
  const [topic, enTitle, esTitle] = foundation(game, skill || focus);
  const skills = [...new Set(data.periods.flatMap(p => p.skills.map(s => s.name)))];
  const misses = data.misses.filter(miss => !skill || miss.name === skill);
  const selected = misses[index];
  const label = miss => [
    new Date(miss.at).toLocaleDateString(es ? 'es' : 'en'), '#' + miss.number, skillLabel(miss.name, es),
  ].filter(Boolean).join(' · ');
  return (
    <div className={styles.history}>
      {skills.length > 0 && <select aria-label={es ? 'Habilidad' : 'Skill'} value={skill}
        onChange={event => { setSkill(event.target.value); setIndex(0); }}>
        <option value="">{es ? 'Todo el juego' : 'Whole game'}</option>
        {skills.map(name => <option value={name} key={name}>{skillLabel(name, es)}</option>)}
      </select>}
      {skills.length === 0 && !data.limited && !data.periods[2].recent?.total && !data.periods[2].prior?.total
        ? <p>{es ? 'Sin decisiones en 180 días.' : 'No decisions in 180 days.'}</p> :
        <table>
          <caption>{es ? 'Aciertos en la primera decisión · Último período frente al anterior' : 'First decisions correct · Latest vs previous period'}</caption>
          <thead><tr><th>{es ? 'Días' : 'Days'}</th><th>{es ? 'Último' : 'Latest'}</th><th>{es ? 'Anterior' : 'Previous'}</th></tr></thead>
          <tbody>{data.periods.map(period => {
            const row = skill ? period.skills.find(s => s.name === skill) : period;
            return <tr key={period.days}><th scope="row">{period.days}</th>
              <td>{score(row?.recent ?? (period.recent && { total: 0 }))}</td>
              <td>{score(row?.prior ?? (period.prior && { total: 0 }))}</td>
            </tr>;
          })}</tbody>
        </table>}
      {data.limited && <p>{es ? '… Período incompleto. Últimas 4000 decisiones.' : '… Incomplete period. Latest 4,000 decisions.'}</p>}
      <a href={lessonHrefForTopic(topic) + (es ? '&lang=es' : '&lang=en')}>
        {es ? 'Repasa primero · ' + esTitle : 'Review first · ' + enTitle}
      </a>
      {selected && <>
        <strong>{es ? 'Fallos recientes · 90 días' : 'Recent misses · 90 days'}</strong>
        {misses.length > 1 ? <select aria-label={es ? 'Elegir fallo' : 'Choose a miss'} value={index}
          onChange={event => setIndex(Number(event.target.value))}>
          {misses.map((miss, i) => <option key={miss.id} value={i}>{i + 1}. {label(miss)}</option>)}
        </select> : <p>{label(selected)}</p>}
        <Replay key={selected.id} miss={selected} es={es} />
      </>}
    </div>
  );
}
