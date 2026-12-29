import React, { useEffect, useRef, useState } from 'react';
import { getClubArenaTheme } from '../../../lib/clubArenaTheme';
import { practiceTable, practiceQuestion } from '../../../lib/training/trainingHandLab.mjs';
import { QuestionCards } from '../games/QuestionCardText';
import lobby from './TrainingLobby.module.css';
import styles from './TrainingHandLab.module.css';

const resultNames = {
  win: ['You Win', 'Ganaste'], tie: ['Split Pot', 'Bote dividido'], loss: ['Opponent Wins', 'Gana el rival'],
  rivalFold: ['Opponent Folded', 'El rival se retiró'], fold: ['You Folded', 'Te retiraste'],
};

function SpotCheck({ item, es }) {
  const [pick, setPick] = useState(null);
  return (
    <details>
      <summary>{es ? 'Practicar el cálculo' : 'Check the Math'}</summary>
      <p>{item.question}</p>
      <div className={styles.actions}>
        {item.choices.map(value => (
          <button key={value} type="button" className={lobby.chromeButton}
            aria-pressed={pick === value} onClick={() => setPick(value)}>{value}</button>
        ))}
      </div>
      <div role="status">
        {pick && ((pick === item.answer ? (es ? 'Correcto. ' : 'Correct. ') : (es ? 'Cálculo: ' : 'Calculation: ')) + item.why)}
      </div>
    </details>
  );
}

function Table({ gameId, lang }) {
  const es = lang === 'es';
  const [round, setRound] = useState({ number: 0, moves: [] });
  const { number, moves } = round;
  const hand = practiceTable(gameId, number, moves, lang);
  const [theme] = useState(() => getClubArenaTheme(hand.plo ? 'PLO' : 'NLH'));
  const status = useRef(null);
  const panel = useRef(null);
  const first = useRef(true);
  useEffect(() => {
    if (!first.current) status.current?.focus({ preventScroll: true });
    first.current = false;
    panel.current?.scrollIntoView?.({ block: 'nearest' });
  }, [round]);
  const { price, outcome, history, hero, rival, made, other, change } = hand;
  const previous = history[history.length - 1];
  const message = outcome ? resultNames[outcome][es ? 1 : 0] + ' (' + (change > 0 ? '+' : '') + change + ')'
    : !previous ? (es ? 'Ciegas 1 / 2. Hablas primero.' : 'Blinds 1 / 2. You act first.')
    : price ? (es ? 'El rival apuesta ' : 'Opponent bets ') + price + '.'
    : es ? 'El rival pasa.' : 'Opponent checks.';
  function play(id) {
    // Only accept this decision once, even if its event is queued twice.
    setRound(current => current === round ? { number, moves: [...moves, id] } : current);
  }

  return (
    <div className={styles.table}>
      <div ref={panel} className={styles.play}>
        <div className={styles.header}>
          <span>{hand.plo ? 'PLO' : 'Hold’em'} · {number + 1}</span>
          <span>{es ? 'Simulación sin puntos' : 'Ungraded Simulation'}</span>
        </div>
        <div className={styles.room} style={{ background: theme.backgroundLayers, backgroundSize: 'cover' }}>
          <div className={styles.felt} style={{ background: theme.feltLayers }}>
            <div className={styles.seat}>
              <strong>{es ? 'Rival' : 'Opponent'} · {hand.opponentLeft}</strong>
              {rival ? <QuestionCards cards={rival} /> : (
                <span className={styles.backs} aria-hidden="true">
                  {hero.map(card => <img key={card} src={theme.cardBackUrl} alt="" width="30" height="42" />)}
                </span>
              )}
            </div>
            <div className={styles.board}>
              <strong>{hand.street}{!outcome && (' · ' + (es ? 'Bote ' : 'Pot ') + hand.pot)}</strong>
              {hand.board.length ? <QuestionCards cards={hand.board} /> : (
                <div className={styles.slots} aria-hidden="true"><i /><i /><i /><i /><i /></div>
              )}
            </div>
            <div className={styles.seat}>
              <strong>
                <span role="img" aria-label={es ? 'Botón' : 'Dealer'} className={styles.dealer}
                  style={{ background: theme.dealerButton.bg, color: theme.dealerButton.color }}>D</span>
                {es ? 'Tú' : 'You'} · {hand.left}
              </strong>
              <QuestionCards cards={hero} />
            </div>
          </div>
        </div>
        <div tabIndex={-1} ref={status} className={styles.status} role="status" aria-atomic="true">
          <strong>{message}</strong>
          {made && <span>{made.name}{other && ' / ' + other.name}</span>}
          {previous && <p>{previous.feedback}</p>}
          {!previous && hand.plo && <p>{es ? 'Usa dos cartas propias y tres comunes.' : 'Use two hole cards and three board cards.'}</p>}
          {!previous && gameId.startsWith('psy-') && <p>{es ? 'Respira y explica tu decisión antes de actuar.' : 'Pause and explain your choice before acting.'}</p>}
        </div>
        <div className={styles.actions}>
          {hand.choices.map(choice => (
            <button type="button" key={choice.id} className={lobby.chromeButton} onClick={() => play(choice.id)}>
              {choice.label}
            </button>
          ))}
          {outcome && <>
            <button className={lobby.chromeButton} type="button" onClick={() => setRound({ number, moves: [] })}>
              {es ? 'Repetir' : 'Replay'}
            </button>
            <button className={lobby.chromeButton + ' ' + lobby.primaryButton} type="button"
              onClick={() => setRound({ number: number + 1, moves: [] })}>
              {es ? 'Nueva mano' : 'New Hand'}
            </button>
          </>}
        </div>
      </div>
      {!outcome && <SpotCheck es={es} key={moves.length} item={practiceQuestion(hand, number, lang)} />}
      {outcome && (
        <details>
          <summary>{es ? 'Revisar la mano' : 'Review Hand'}</summary>
          {other && [made, other].map((result, index) => (
            <div key={index} className={styles.best}>
              <span>{index ? (es ? 'Rival' : 'Opponent') : (es ? 'Tú' : 'You')} · {result.name}</span>
              <QuestionCards cards={result.five} />
            </div>
          ))}
          {history.map(step => (
            <p key={step.street}><strong>{step.street} · {step.label}</strong> {step.feedback}</p>
          ))}
          <p>{es ? 'El rival sigue un guion. El resultado no evalúa tu estrategia.' : 'Your opponent follows a script. The result does not grade your strategy.'}</p>
        </details>
      )}
    </div>
  );
}

export default function TrainingHandLab({ gameId, lang = 'en' }) {
  const [started, setStarted] = useState(false);
  if (!gameId) return null;
  return (
    <details lang={lang} className={styles.lab} onToggle={event => { if (event.currentTarget.open) setStarted(true); }}>
      <summary>{lang === 'es' ? 'Jugar una mano de práctica' : 'Play a Practice Hand'}</summary>
      {started && <Table key={gameId} gameId={gameId} lang={lang} />}
    </details>
  );
}
