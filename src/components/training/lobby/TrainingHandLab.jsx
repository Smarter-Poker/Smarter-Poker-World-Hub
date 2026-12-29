import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getClubArenaTheme } from '../../../lib/clubArenaTheme';
import { labText, practiceTable, practiceQuestion } from '../../../lib/training/trainingHandLab.mjs';
import { QuestionCards } from '../games/QuestionCardText';
import lobby from './TrainingLobby.module.css';
import styles from './TrainingHandLab.module.css';

const resultNames = {
  win: ['You Win', 'Ganaste', 'Você ganhou'], tie: ['Split Pot', 'Bote dividido', 'Pote dividido'],
  loss: ['Opponent Wins', 'Gana el rival', 'O adversário ganhou'],
  rivalFold: ['Opponent Folded', 'El rival se retiró', 'O adversário desistiu'],
  fold: ['You Folded', 'Te retiraste', 'Você desistiu'],
};

// Preserve the shared Arena images, with localized accessible names for
// the entire group when the English image descriptions would be misleading.
function LabCards({ cards, lang }) {
  if (lang !== 'es' && lang !== 'pt') return <QuestionCards cards={cards} />;
  const pt = lang === 'pt';
  const ranks = pt ? { A: 'ás', K: 'rei', Q: 'dama', J: 'valete', T: '10' }
    : { A: 'as', K: 'rey', Q: 'reina', J: 'jota', T: '10' };
  const suits = pt ? { s: 'espadas', d: 'ouros', c: 'paus', h: 'copas' }
    : { s: 'picas', d: 'diamantes', c: 'tréboles', h: 'corazones' };
  const label = cards.map(([rank, suit]) => (ranks[rank] || rank) + ' de ' + suits[suit]).join(', ');
  return <span role="img" aria-label={label}><QuestionCards cards={cards} /></span>;
}

function SpotCheck({ item, t }) {
  const [pick, setPick] = useState(null);
  return (
    <details>
      <summary>{t('Check the Math', 'Practicar el cálculo', 'Conferir o cálculo')}</summary>
      <p>{item.question}</p>
      <div className={styles.actions}>
        {item.choices.map(value => (
          <button key={value} type="button" className={lobby.chromeButton}
            aria-pressed={pick === value} onClick={() => setPick(value)}>{value}</button>
        ))}
      </div>
      <div role="status">
        {pick && ((pick === item.answer ? t('Correct. ', 'Correcto. ', 'Correto. ') : t('Calculation: ', 'Cálculo: ', 'Cálculo: ')) + item.why)}
      </div>
    </details>
  );
}

function WhatIf({ hand, t, onRestart, onUndo }) {
  const [stack, setStack] = useState(String(hand.stack));
  const [opponent, setOpponent] = useState(String(hand.opponentStack));
  const [multi, setMulti] = useState(hand.players === 3);
  const [third, setThird] = useState(String(hand.thirdStack ?? 5));
  const [seat, setSeat] = useState(hand.seat);
  const [variant, setVariant] = useState(hand.game);
  const sizes = multi ? [stack, opponent, third] : [stack, opponent];
  const valid = sizes.every(value => /^\d+$/.test(value) && +value >= 4 && +value <= 1000);
  const details = useRef(null);
  function restart() {
    if (!valid) return;
    details.current.open = false;
    onRestart({ stack: Number(stack), opponentStack: Number(opponent), seat, variant,
      players: multi ? 3 : 2, thirdStack: multi ? Number(third) : undefined });
  }
  return (
    <details ref={details}>
      <summary>{t('What If I Change Seats or Stacks?', 'Cambiar la mano', 'Mudar posição ou fichas')}</summary>
      <div className={styles.setup}>
        <label>{t('Your Seat', 'Tu posición', 'Sua posição')}
          <select value={seat} onChange={event => setSeat(event.target.value)}>
            <option value="button">{t('Button', 'Botón', 'Botão')}</option>
            <option value="bb">{t('Big Blind', 'Ciega grande', 'Big blind')}</option>
          </select>
        </label>
        <label>{t('Game', 'Modalidad', 'Modalidade')}
          <select value={variant} onChange={event => setVariant(event.target.value)}>
            <option value="holdem">Hold’em</option>
            <option value="plo">PLO</option>
            <option value="plo5">PLO5</option>
            <option value="mixed">{t('Mixed', 'Mixto', 'Misto')}</option>
          </select>
        </label>
        <label>{t('Your Chips', 'Tus fichas', 'Suas fichas')}
          <input type="text" inputMode="numeric" value={stack} onChange={event => setStack(event.target.value)} />
        </label>
        <label>{multi ? t('Chips A', 'Fichas A', 'Fichas A') : t('Opponent Chips', 'Fichas del rival', 'Fichas do rival')}
          <input type="text" inputMode="numeric" value={opponent} onChange={event => setOpponent(event.target.value)} />
        </label>
        <label className={styles.toggle}>
          <input type="checkbox" checked={multi} onChange={event => setMulti(event.target.checked)} />
          {t('Three Players', 'Tres jugadores', 'Três jogadores')}
        </label>
        {multi && <label>{t('Chips B', 'Fichas B', 'Fichas B')}
          <input type="text" inputMode="numeric" value={third} onChange={event => setThird(event.target.value)} />
        </label>}
      </div>
      {variant === 'mixed' && <p>{t('Rotation', 'Rotación', 'Rotação')} · Hold’em → PLO → PLO5</p>}
      <p role="status">{valid
        ? (multi ? t('Your Maximum Risk', 'Tu riesgo máximo', 'Seu risco máximo') : t('Most Each Player Can Risk', 'Riesgo máximo por jugador', 'Risco máximo por jogador'))
          + ' · ' + Math.min(+stack, Math.max(+opponent, multi ? +third : 0))
        : t('Enter 4 to 1000 whole chips per player.', 'Usa de 4 a 1000 fichas enteras por jugador.', 'Use de 4 a 1000 fichas inteiras por jogador.')}</p>
      <div className={styles.actions}>
        {hand.history.length > 0 && (
          <button type="button" className={lobby.chromeButton} onClick={() => {
            details.current.open = false;
            onUndo();
          }}>{t('Undo Last Move', 'Deshacer jugada', 'Desfazer jogada')}</button>
        )}
        <button type="button" className={lobby.chromeButton + ' ' + lobby.primaryButton} disabled={!valid} onClick={restart}>
          {t('Replay Same Deal', 'Repetir reparto', 'Repetir distribuição')}
        </button>
      </div>
    </details>
  );
}

function situation(hand, t) {
  const { outcome, change, seat, history, players, price } = hand;
  if (outcome) {
    const title = players === 3 && outcome !== 'fold'
      ? t('Net Chips', 'Fichas netas', 'Saldo em fichas') : t(...resultNames[outcome]);
    return title + ' (' + (change > 0 ? '+' : '') + change + ')';
  }
  if (players === 3) {
    if (!history.length) return seat === 'bb'
      ? t('A raises to 4. B calls.', 'A sube a 4. B paga.', 'A aumenta para 4. B paga.')
      : t('B posts 1. A posts 2. You act first.', 'B pone 1. A pone 2. Hablas primero.', 'B coloca 1. A coloca 2. Você começa.');
    return t('Your turn. Opponents check or call.', 'Tu turno. Los rivales pasan o pagan.', 'Sua vez. Os rivais passam ou pagam.');
  }
  if (seat === 'bb') return history.length ? t('You act first.', 'Hablas primero.', 'Você começa.')
    : t('Blinds 1 / 2. The button raises to 4.', 'Ciegas 1 / 2. El botón sube a 4.', 'Blinds 1 / 2. O botão aumenta para 4.');
  if (!history.length) return t('Blinds 1 / 2. You act first.', 'Ciegas 1 / 2. Hablas primero.', 'Blinds 1 / 2. Você começa.');
  return price ? t('Opponent bets ', 'El rival apuesta ', 'O rival aposta ') + price + '.'
    : t('Opponent checks.', 'El rival pasa.', 'O rival passa.');
}

function Table({ gameId, lang }) {
  const t = labText(lang);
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
  const { outcome, history, hero, rival, made, other } = hand;
  const previous = history[history.length - 1];
  const bb = hand.seat === 'bb';
  const multi = hand.players === 3;
  const names = [t('You', 'Tú', 'Você'), multi ? 'A' : t('Opponent', 'Rival', 'Rival'), 'B'];
  const key = [number, hand.seat, hand.game, hand.stack, hand.opponentStack, hand.thirdStack].join('-');
  const dealer = (
    <span role="img" aria-label={t('Dealer', 'Botón', 'Botão')} className={styles.dealer}
      style={{ background: theme.dealerButton.bg, color: theme.dealerButton.color }}>D</span>
  );
  function play(id) {
    // Only accept this decision once, even if its event is queued twice.
    setRound(current => current === round ? { ...round, moves: [...moves, id] } : current);
  }

  return (
    <div className={styles.table}>
      <div ref={panel} className={styles.play}>
        <div className={styles.header}>
          <span>{hand.game === 'mixed' && t('Mixed · ', 'Mixto · ', 'Misto · ')}
            {hand.variant === 'plo5' ? 'PLO5' : hand.plo ? 'PLO' : 'Hold’em'} · {number + 1}</span>
          <span>{t('Ungraded Simulation', 'Simulación sin puntos', 'Simulação sem pontos')}</span>
        </div>
        <div className={styles.room} style={{ background: theme.backgroundLayers, backgroundSize: 'cover' }}>
          <div className={styles.felt} style={{ background: theme.feltLayers }}>
            {(multi ? [rival, hand.third] : [rival]).map((pocket, i) => (
              <div className={styles.seat} key={names[i + 1]}>
                <strong>{bb && i === 0 && dealer}{names[i + 1]} · {i ? hand.thirdLeft : hand.opponentLeft}</strong>
                {pocket ? <LabCards lang={lang} cards={pocket} /> : (
                  <span className={styles.backs} aria-hidden="true">
                    {hero.map(card => <img key={card} src={theme.cardBackUrl} alt="" width="30" height="42" />)}
                  </span>
                )}
              </div>
            ))}
            <div className={styles.board}>
              <strong>{hand.street}{!outcome && (' · ' + t('Pot ', 'Bote ', 'Pote ') + hand.pot)}</strong>
              {hand.board.length ? <LabCards lang={lang} cards={hand.board} /> : (
                <div className={styles.slots} aria-hidden="true"><i /><i /><i /><i /><i /></div>
              )}
            </div>
            <div className={styles.seat}>
              <strong>{!bb && dealer}{names[0]} · {hand.left}</strong>
              <LabCards lang={lang} cards={hero} />
            </div>
          </div>
        </div>
        <div tabIndex={-1} ref={status} className={styles.status} role="status" aria-atomic="true">
          <strong>{situation(hand, t)}</strong>
          {made && <span>{made.name}{other && !multi && ' / ' + other.name}</span>}
          {previous && <p>{previous.feedback}</p>}
          {hand.pots?.map(({ amount, winners }, index) => (
            <p key={index}>
              {index ? t('Side Pot', 'Bote secundario', 'Pote lateral') : t('Main Pot', 'Bote principal', 'Pote principal')}
              {' '}{amount} → {winners.map(i => names[i]).join(' / ')}
            </p>
          ))}
          {!previous && hand.plo && <p>{t('Use two hole cards and three board cards.', 'Usa dos cartas propias y tres comunes.', 'Use duas cartas próprias e três da mesa.')}</p>}
          {!previous && gameId.startsWith('psy-') && <p>{t('Pause and explain your choice before acting.', 'Respira y explica tu decisión antes de actuar.', 'Respire e explique sua decisão antes de agir.')}</p>}
        </div>
        <div className={styles.actions}>
          {hand.choices.map(choice => (
            <button type="button" key={choice.id} className={lobby.chromeButton} onClick={() => play(choice.id)}>
              {choice.label}
            </button>
          ))}
          {outcome && <>
            <button className={lobby.chromeButton} type="button" onClick={() => setRound({ ...round, moves: [] })}>
              {t('Replay', 'Repetir', 'Repetir')}
            </button>
            <button className={lobby.chromeButton + ' ' + lobby.primaryButton} type="button"
              onClick={() => setRound({ ...round, number: number + 1, moves: [] })}>
              {t('New Hand', 'Nueva mano', 'Nova mão')}
            </button>
          </>}
        </div>
      </div>
      <WhatIf key={key} hand={hand} t={t} onRestart={settings => setRound({ number, moves: [], setup: settings })}
        onUndo={() => setRound({ ...round, moves: moves.slice(0, -1) })} />
      {!outcome && <SpotCheck t={t} key={key + '-' + moves.length} item={practiceQuestion(hand, number, lang)} />}
      {outcome && (
        <details>
          <summary>{t('Review Hand', 'Revisar la mano', 'Revisar mão')}</summary>
          {multi && (
            <p>{t('Contributions', 'Aportes', 'Contribuições')} · {hand.invested.map((amount, i) => names[i] + ' ' + amount).join(' / ')}</p>
          )}
          {multi && hand.pots.length > 1 && <p>
            {t('Only matching players can win the side pot.', 'Solo quienes igualaron el importe extra pueden ganar el bote secundario.', 'Só quem cobriu o valor extra pode ganhar o pote lateral.')}
          </p>}
          {hand.pots?.some(pot => pot.amount % pot.winners.length) && <p>
            {t('Odd chip to the first winner left of the button.', 'La ficha sobrante va al primer ganador a la izquierda del botón.', 'A ficha extra vai para o primeiro vencedor à esquerda do botão.')}
          </p>}
          {other && [made, other, hand.last].map((result, index) => result && (
            <div key={index} className={styles.best}>
              <span>{names[index]} · {result.name}</span>
              <LabCards lang={lang} cards={result.five} />
            </div>
          ))}
          {history.map(step => (
            <p key={step.street}><strong>{step.street} · {step.label}</strong> {step.feedback}</p>
          ))}
          <p>{t('Opponents follow a script. The result does not grade your strategy.', 'Los rivales siguen un guion. El resultado no evalúa tu estrategia.', 'Os rivais seguem um roteiro. O resultado não avalia sua estratégia.')}</p>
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
      <summary>{labText(lang)('Play a Practice Hand', 'Jugar una mano de práctica', 'Jogar uma mão de treino')}</summary>
      {started && <Table key={gameId} gameId={gameId} lang={lang} />}
    </details>
  );
}
