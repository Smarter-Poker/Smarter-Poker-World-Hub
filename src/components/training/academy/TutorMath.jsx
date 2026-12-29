import { useState } from 'react';
import { hitByRiver, hitOnRiver, pct, requiredEquity, stackToPot, num } from '../../../lib/learn/pokerMath.js';
import styles from './AskAboutThisPage.module.css';

export default function TutorMath({ initialMode, es }) {
  const [mode, setMode] = useState(initialMode);
  const [pot, setPot] = useState(100);
  const [bet, setBet] = useState(50);
  const [stack, setStack] = useState(300);
  const [outs, setOuts] = useState(9);
  const say = (en, translated) => es ? translated : en;
  const slider = (label, value, setValue, maximum, step = 1) => (
    <label>
      <span>{label} <strong>{value}</strong></span>
      <input type="range" value={value} min={step} max={maximum} step={step} aria-label={label}
        onChange={e => setValue(Number(e.target.value))} />
    </label>
  );
  return (
    <div className={styles.calculator}>
      <label>
        {say('Calculation', 'Cálculo')}
        <select value={mode} onChange={e => setMode(e.target.value)}>
          <option value="price">{say('Break-Even Equity', 'Equidad Necesaria')}</option>
          <option value="spr">{say('Stack-To-Pot Ratio', 'Relación Entre Stack Y Bote')}</option>
          <option value="outs">{say('Chance Of Hitting', 'Probabilidad De Mejorar')}</option>
        </select>
      </label>
      {mode !== 'outs' && slider(say('Pot Before Betting', 'Bote Antes De Apostar'), pot, setPot, 500, 5)}
      {mode === 'price' && <>
        {slider(say('Opponent’s Bet', 'Apuesta Del Rival'), bet, setBet, 500, 5)}
        <output>{bet} ÷ ({pot} + {bet} + {bet}) ≈ {pct(requiredEquity(bet, pot))}</output>
        <span>{say('Divide your call by the final pot. Assumes no rake, no further betting and a full call.', 'Divide lo que pagas entre el bote final. Se supone que igualas toda la apuesta, sin comisión ni apuestas posteriores.')}</span>
      </>}
      {mode === 'spr' && <>
        {slider(say('Smaller Stack Behind', 'Menor Stack Restante'), stack, setStack, 1500, 5)}
        <output>SPR ≈ {stack} ÷ {pot} ≈ {num(stackToPot(stack, pot), 2)}</output>
        <span>{say('Compare the smaller remaining stack with the pot at the start of the flop.', 'Compara el stack restante más pequeño con el bote al inicio del flop.')}</span>
      </>}
      {mode === 'outs' && <>
        {slider(say('Outs', 'Cartas Favorables'), outs, setOuts, 20)}
        <output>{say('Flop To River', 'Del Flop Al River')} ≈ {pct(hitByRiver(outs))}<br />
          {say('Turn To River', 'Del Turn Al River')} ≈ {pct(hitOnRiver(outs))}</output>
        <span>{say('Hold’em with a fixed set of outs. With two cards to come, subtract the chance of missing twice from 100%. With one card to come, divide by 46. Improving may still leave you behind.', 'Hold’em con las mismas cartas favorables. Si faltan dos cartas, resta de 100% la probabilidad de fallar dos veces. Si falta una, divide entre 46. Mejorar no garantiza ganar.')}</span>
      </>}
    </div>
  );
}
