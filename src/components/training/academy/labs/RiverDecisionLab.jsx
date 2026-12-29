import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import SandboxPokerTable from '../../../sandbox/SandboxPokerTable';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
import { useAcademyPrefs, resolveAcademyDeckStyle } from '../../../../lib/academy/academyPrefs';
import { ALL_COMBOS, BETTING_ROUNDS, makeRiverRound, gradeRiverRead, RIVER_BETS, RIVER_POT, RIVER_SPOTS, riverAnalysis, riverTable } from './riverDecision.mjs';
import styles from './RiverDecisionLab.module.css';

const SUITS = { c: '♣', s: '♠', h: '♥', d: '♦' };
const card = code => code[0].replace('T', '10') + SUITS[code[1]];
const hand = cards => cards.map(card).join(' ');
const pct = share => Number((100 * share).toFixed(2)) + '%';
const amount = value => (value > 0 ? '+' : '') + Number(value.toFixed(2));
const result = { A: 'You Win', B: 'You Lose', split: 'Split Pot' };
const story = [
  'Blinds Are 2 And 4. Three Players Fold. You Raise To 10 On The Button. The Small Blind Folds And The Big Blind Calls. The Pot Includes The Small Blind’s 2.',
  'The Big Blind Checks. You Bet 11 Into 22. The Big Blind Calls.',
  'The Big Blind Checks Again. You Bet 22 Into 44. The Big Blind Calls.',
];

function RiverSpot({ spot, deal, onScore, onNext, score }) {
  const [wins,setWins] = useState('');
  const [ties,setTies] = useState('');
  const theme = useClubArenaTableTheme('NLH');
  const [prefs] = useAcademyPrefs();
  const [river, setRiver] = useState(deal?.river || spot.rivers[0]);
  const [bet, setBet] = useState(deal?.bet || 44);
  const [selected, setSelected] = useState(deal?.selected || ALL_COMBOS);
  const [round, setRound] = useState(3);
  const [choice, setChoice] = useState(null);
  const [clock, setClock] = useState(null);
  const [sampleIndex, setSampleIndex] = useState(null);
  const analysis = riverAnalysis(spot, river, bet, selected);
  const { cases, board, share, afterCall, callEV, breakEven } = analysis;
  const sample = cases.find(c => c.index === sampleIndex);
  const table = riverTable(spot, board, bet, round, choice, sample);
  const live = round === 3 && !choice;
  const incomplete = deal && (wins === '' || ties === '' || Number(wins)+Number(ties)>selected.length);

  useEffect(() => {
    if (!clock) return undefined;
    const timeout = window.setTimeout(() => setClock(clock - 1), 1000);
    return () => window.clearTimeout(timeout);
  }, [clock]);

  function rewind(index = 3) {
    setRound(index);
    setClock(null);
    setChoice(null);
  }

  function toggleCombo(index) {
    const ids = selected.includes(index) ? selected.filter(id => id !== index) : [...selected, index];
    if (!ids.length) return;
    setSelected(ids);
    setSampleIndex(null);
    rewind();
  }

  function decide(action) {
    // Keep the same hidden cards for a replay. Resample only for a new range
    // or a deliberate redraw. A fold never exposes the opponent's cards.
    if (sampleIndex === null) setSampleIndex(selected[Math.floor(Math.random() * selected.length)]);
    if (deal && !score) onScore(gradeRiverRead(deal,action,{wins:Number(wins),ties:Number(ties)}));
    setChoice(action);
    setClock(null);
  }

  return (
    <div className={styles.layout}>
      <div className={styles.felt}>
        <SandboxPokerTable readOnly simpleMode largeTeachingCards variant="nlh" stakesDisplay="chips"
          tableSkinId={theme?.tableId} roomBgId={theme?.backgroundId} cardBackId={theme?.cardsId}
          dealerButtonId={theme?.buttonId} deckStyle={resolveAcademyDeckStyle(prefs)}
          heroPosition="BTN" dealerPosition="BTN" {...table} />
      </div>
      <div className={styles.controls}>
        <div aria-live="polite" aria-atomic="true" className={styles.story}>
          <h2>{choice ? 'Decision Review' : round === 3 ? 'Call Or Fold?' : BETTING_ROUNDS[round]}</h2>
          {round < 3 ? <p>{story[round]}</p> : choice ? <>
            <p>{choice === 'call' ? <>You Called {bet}. The Big Blind Showed {hand(sample.cards)}. {result[sample.winner]}.</> :
              <>You Folded. The Big Blind Wins The Pot. Their Cards Stay Hidden.</>}</p>
            {choice === 'call' && <>
              <p>Your Best Five · {sample.playerA.categoryName} · {hand(sample.playerA.bestFive)}</p>
              <p>Their Best Five · {sample.playerB.categoryName} · {hand(sample.playerB.bestFive)}</p>
            </>}
            <p className={styles.accent}>{callEV === 0 ? 'Both Choices Break Even.' :
              (choice === 'call') === (callEV > 0) ? 'You Chose The Higher Expected Value.' :
                callEV > 0 ? 'Calling Earns More On Average.' : 'Folding Saves Chips On Average.'}</p>
            <p>{spot.cue}</p>
          </> : <p>The Big Blind Goes All In For {bet} Into {RIVER_POT}. The Pot Now Holds {RIVER_POT + bet}. Which Hands Do You Beat?</p>}
        </div>
        {deal && live && !score && <fieldset>
          <legend>Read The Range Before You Decide</legend>
          <p>Count Results From Your Seat Against These Equally Likely Hands.</p>
          <p>{selected.map(i=>hand(spot.hands[i])).join(' · ')}</p>
          {[[wins,setWins,'Hands You Beat'],[ties,setTies,'Hands You Tie']].map(([value,change,label])=>
            <label key={label}>{label}
              <select value={value} onChange={e=>change(e.target.value)}>
                <option value="">Choose</option>
                {Array.from({length:selected.length+1},(_,i)=><option key={i} value={i}>{i}</option>)}
              </select>
            </label>)}
          {Number(wins)+Number(ties)>selected.length && <p role="alert">Count Each Hand Only Once.</p>}
        </fieldset>}
        {live && <>
          <div className={styles.row}>
            <button type="button" className="sd-button" disabled={Boolean(incomplete)} onClick={() => decide('fold')}>Fold</button>
            <button type="button" className="sd-button sd-primary" disabled={Boolean(incomplete)} onClick={() => decide('call')}>Call {bet}</button>
          </div>
          <button type="button" className="sd-button" onClick={() => setClock(clock ? null : 20)}>
            {clock ? <>Stop Clock · {clock}s</> : clock === 0 ? 'Time Is Up · Try 20s Again' : 'Start Optional 20s Clock'}
          </button>
        </>}
        {deal && score && <>
          <div className={styles.math} data-range-grade="">
            <strong>{score.counted ? 'Correct Range Count' : 'Check Your Range Count'}</strong>
            <p>Wins · {score.wins} / {selected.length} · Ties · {score.ties} / {selected.length}</p>
            <p>First Choice · {score.decision === 'call' ? 'Call' : 'Fold'} · {score.correct ? 'Best Or Tied' : 'Lower Expected Value'}</p>
            <button type="button" className="sd-button sd-primary" onClick={onNext}>Continue Challenge</button>
          </div>
        </>}
        {choice && <>
          <div className={styles.row}>
            <button type="button" className="sd-button sd-primary" onClick={() => rewind()}>Replay Decision</button>
            <button type="button" className="sd-button" onClick={() => { setSampleIndex(null); rewind(); }}>Resample Hand</button>
          </div>
          <div className={styles.math} data-river-review="">
            <strong>Expected Value In Practice Chips</strong>
            <p>Fold 0 · Call {amount(callEV)}</p>
            <p>You Need {bet} ÷ {afterCall} = {pct(breakEven)} Equity To Break Even. Your Share Against The Selected Range Is {pct(share)}, Counting Half Of Each Split Pot.</p>
            <p>Call Value Is Your Share Of {afterCall} Minus The {bet} You Pay To Call. Earlier Bets Are Already In The Pot. One Showdown Cannot Tell You How Good Your Decision Was.</p>
          </div>
        </>}
        <nav aria-label="Replay By Street" className={styles.row}>
          {BETTING_ROUNDS.map((label, i) => <button key={label} type="button" aria-pressed={round === i}
            className="sd-button" onClick={() => rewind(i)}>{label}</button>)}
        </nav>
        <p>Six Seats · Blinds 2/4 · No Rake · Practice Only</p>
        {!deal && <>
        <fieldset>
          <legend>Change The River</legend>
          <div className={styles.row}>
            {spot.rivers.map(code => <button type="button" key={code} className="sd-button" aria-pressed={river === code}
              onClick={() => { setRiver(code); rewind(); }}>{card(code)}</button>)}
          </div>
        </fieldset>
        <fieldset>
          <legend>Change The All-In Amount</legend>
          <div className={styles.row}>
            {RIVER_BETS.map(size => <button key={size} type="button" className="sd-button" aria-pressed={bet === size}
              onClick={() => { setBet(size); rewind(); }}>{size}</button>)}
          </div>
          <p>Both Active Players Started With {43 + bet} Chips. Changing The Bet Changes Both Starting Stacks.</p>
        </fieldset>
        </>}
        {deal && choice && <ul>{cases.map(combo => <li key={combo.index}>{hand(combo.cards)} · {result[combo.winner]}</li>)}</ul>}
        {!deal && <fieldset>
          <legend>Big Blind’s Betting Range</legend>
          <p>Each Selected Hand Is Equally Likely After This Bet. This Is A Practice Assumption. Select At Least One Hand.</p>
          {choice && <p>Each Label Shows The Showdown Result If You Called Against That Exact Hand.</p>}
          <div className={styles.range}>
            {spot.hands.map((cards, index) => {
              const active = selected.includes(index);
              const combo = cases.find(c => c.index === index);
              return <button type="button" key={index} className="sd-button" aria-pressed={active}
                disabled={active && selected.length === 1} onClick={() => toggleCombo(index)}>
                <span>{hand(cards)}</span>
                {choice && active && <span>{result[combo.winner]}</span>}
              </button>;
            })}
          </div>
          <button type="button" className="sd-button" onClick={() => { setSelected(ALL_COMBOS); setSampleIndex(null); rewind(); }}>Restore Full Range</button>
        </fieldset>}
      </div>
    </div>
  );
}

export default function RiverDecisionLab() {
  const [index, setIndex] = useState(0);
  const [deals,setDeals] = useState([]);
  const [step,setStep] = useState(0);
  const [scores,setScores] = useState([]);
  const deal = deals[step];
  function start() {
    setDeals(makeRiverRound());
    setStep(0);
    setScores([]);
  }
  return <section className={styles.lab} aria-label="River Decision Lab">
    <div className={styles.row}>
      <Link className="sd-button" href="/hub/training/academy/felt-lab">Back To Practice</Link>
      {deals.length ? <button type="button" className="sd-button" onClick={()=>setDeals([])}>Return To Free Practice</button>
        : <button type="button" className="sd-button" onClick={start}>Nine-Hand Challenge</button>}
      {!deals.length && <label>River Decision Lab
        <select value={index} onChange={event => setIndex(Number(event.target.value))}>
          {RIVER_SPOTS.map((spot, i) => <option value={i} key={spot.title}>{spot.title}</option>)}
        </select>
      </label>}
    </div>
    {!deals.length ? <RiverSpot key={index} spot={RIVER_SPOTS[index]} /> : deal ? <>
      <p role="status">Hand {step+1} Of {deals.length} · Only Your First Decision Counts.</p>
      <RiverSpot key={'challenge-'+step} spot={RIVER_SPOTS[deal.index]} deal={deal} score={scores[step]}
        onScore={result=>setScores(prev=>prev.length===step ? [...prev,result] : prev)} onNext={()=>setStep(step+1)} />
    </> : <section data-challenge-results="" className={styles.math}>
      <h2>Your Nine-Hand Review</h2>
      <p>Best Decisions · {scores.filter(s=>s.correct).length} / {deals.length}</p>
      <p>Correct Range Counts · {scores.filter(s=>s.counted).length} / {deals.length}</p>
      <p>Expected Value Missed · {Number(scores.reduce((sum,s)=>sum+s.missedEV,0).toFixed(2))} Practice Chips</p>
      <p>This Compares Your First Choices With The Higher Expected Value In Each Model. Showdown Luck Does Not Affect Your Score.</p>
      <p>{scores.some(s=>!s.counted) ? 'Recount The Hands You Beat And Tie Before Comparing Your Share To The Price.' :
        scores.some(s=>!s.correct) ? 'Divide The Call By The Final Pot After Calling. Compare That Price With Your Share.' :
        'Try New Ranges And Prices In Free Practice.'}</p>
      <button type="button" className="sd-button" onClick={start}>New Challenge</button>
    </section>}
  </section>;
}
