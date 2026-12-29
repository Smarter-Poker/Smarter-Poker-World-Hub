import React, { useEffect, useMemo, useRef, useState } from 'react';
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

function WhatIf({ hand, es, onRestart, onUndo }) {
  const [stack, setStack] = useState(String(hand.stack));
  const [opponent, setOpponent] = useState(String(hand.opponentStack));
  const [seat, setSeat] = useState(hand.seat);
  const [variant, setVariant] = useState(hand.variant);
  const valid = [stack, opponent].every(value => /^\d+$/.test(value) && +value >= 4 && +value <= 1000);
  const details = useRef(null);
  function restart() {
    if (!valid) return;
    details.current.open = false;
    onRestart({ stack: Number(stack), opponentStack: Number(opponent), seat, variant });
  }
  return (
    <details ref={details}>
      <summary>{es ? 'Cambiar la mano' : 'What If I Change Seats or Stacks?'}</summary>
      <div className={styles.setup}>
        <label>{es ? 'Tu posición' : 'Your Seat'}
          <select value={seat} onChange={event => setSeat(event.target.value)}>
            <option value="button">{es ? 'Botón' : 'Button'}</option>
            <option value="bb">{es ? 'Ciega grande' : 'Big Blind'}</option>
          </select>
        </label>
        <label>{es ? 'Modalidad' : 'Game'}
          <select value={variant} onChange={event => setVariant(event.target.value)}>
            <option value="holdem">Hold’em</option>
            <option value="plo">PLO</option>
            <option value="plo5">PLO5</option>
          </select>
        </label>
        <label>{es ? 'Tus fichas' : 'Your Chips'}
          <input type="text" inputMode="numeric" value={stack} onChange={event => setStack(event.target.value)} />
        </label>
        <label>{es ? 'Fichas del rival' : 'Opponent Chips'}
          <input type="text" inputMode="numeric" value={opponent} onChange={event => setOpponent(event.target.value)} />
        </label>
      </div>
      <p role="status">{valid
        ? (es ? 'Riesgo máximo por jugador: ' : 'Most Each Player Can Risk: ') + Math.min(+stack, +opponent)
        : (es ? 'Usa de 4 a 1000 fichas enteras por jugador.' : 'Enter 4 to 1000 whole chips per player.')}</p>
      <div className={styles.actions}>
        {hand.history.length > 0 && (
          <button type="button" className={lobby.chromeButton} onClick={() => {
            details.current.open = false;
            onUndo();
          }}>{es ? 'Deshacer jugada' : 'Undo Last Move'}</button>
        )}
        <button type="button" className={lobby.chromeButton + ' ' + lobby.primaryButton} disabled={!valid} onClick={restart}>
          {es ? 'Repetir reparto' : 'Replay Same Deal'}
        </button>
      </div>
    </details>
  );
}

function Table({ gameId, lang }) {
  const es = lang === 'es';
  const [round, setRound] = useState({ number: 0, moves: [] });
  const { number, moves, setup } = round;
  const hand = practiceTable(gameId, number, moves, lang, setup);
  const theme = useMemo(() => getClubArenaTheme(hand.plo ? 'PLO' : 'NLH'), [hand.plo]);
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
  const bb = hand.seat === 'bb';
  const dealer = (
    <span role="img" aria-label={es ? 'Botón' : 'Dealer'} className={styles.dealer}
      style={{ background: theme.dealerButton.bg, color: theme.dealerButton.color }}>D</span>
  );
  const message = outcome ? resultNames[outcome][es ? 1 : 0] + ' (' + (change > 0 ? '+' : '') + change + ')'
    : bb && !previous ? (es ? 'Ciegas 1 / 2. El botón sube a 4.' : 'Blinds 1 / 2. The button raises to 4.')
    : bb ? (es ? 'Hablas primero.' : 'You act first.')
    : !previous ? (es ? 'Ciegas 1 / 2. Hablas primero.' : 'Blinds 1 / 2. You act first.')
    : price ? (es ? 'El rival apuesta ' : 'Opponent bets ') + price + '.'
    : es ? 'El rival pasa.' : 'Opponent checks.';
  function play(id) {
    // Only accept this decision once, even if its event is queued twice.
    setRound(current => current === round ? { ...round, moves: [...moves, id] } : current);
  }

  return (
    <div className={styles.table}>
      <div ref={panel} className={styles.play}>
        <div className={styles.header}>
          <span>{hand.variant === 'plo5' ? 'PLO5' : hand.plo ? 'PLO' : 'Hold’em'} · {number + 1}</span>
          <span>{es ? 'Simulación sin puntos' : 'Ungraded Simulation'}</span>
        </div>
        <div className={styles.room} style={{ background: theme.backgroundLayers, backgroundSize: 'cover' }}>
          <div className={styles.felt} style={{ background: theme.feltLayers }}>
            <div className={styles.seat}>
              <strong>{bb && dealer}{es ? 'Rival' : 'Opponent'} · {hand.opponentLeft}</strong>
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
                {!bb && dealer}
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
            <button className={lobby.chromeButton} type="button" onClick={() => setRound({ ...round, moves: [] })}>
              {es ? 'Repetir' : 'Replay'}
            </button>
            <button className={lobby.chromeButton + ' ' + lobby.primaryButton} type="button"
              onClick={() => setRound({ ...round, number: number + 1, moves: [] })}>
              {es ? 'Nueva mano' : 'New Hand'}
            </button>
          </>}
        </div>
      </div>
      <WhatIf key={[number, hand.seat, hand.variant, hand.stack, hand.opponentStack].join('-')}
        hand={hand} es={es} onRestart={settings => setRound({ number, moves: [], setup: settings })}
        onUndo={() => setRound({ ...round, moves: moves.slice(0, -1) })} />
      {!outcome && <SpotCheck es={es} key={[number, moves.length, hand.seat, hand.variant, hand.stack, hand.opponentStack].join('-')} item={practiceQuestion(hand, number, lang)} />}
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
