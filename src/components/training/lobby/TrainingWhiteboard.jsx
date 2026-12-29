import React, { useState } from 'react';
import {
  calculateWhiteboard, changeWhiteboard, whiteboardControls, whiteboardExample, whiteboardTopicLabels,
} from '../../../lib/training/trainingWhiteboard.mjs';
import styles from './TrainingWhiteboard.module.css';

function sliderValue(name, value, es, pt) {
  if (name === 'equity') return value + '%';
  if (pt && name === 'outs') return value + (value === 1 ? ' carta favorável' : ' cartas favoráveis');
  if (!es && !pt) return value + (name === 'outs' ? ' Outs' : ' Chips');
  if (name === 'outs') return value + (value === 1 ? ' carta favorable' : ' cartas favorables');
  return value + (value === 1 ? ' ficha' : ' fichas');
}

function Whiteboard({ gameId, lang }) {
  const es = lang === 'es';
  const pt = lang === 'pt';
  const [state, setState] = useState(() => whiteboardExample(gameId));
  const result = calculateWhiteboard(state, lang);
  const change = (name, value) => setState(previous => changeWhiteboard(previous, name, value));

  return (
    <details lang={pt ? 'pt' : es ? 'es' : 'en'} className={styles.board}>
      <summary>{pt ? 'E se…?' : es ? '¿Qué pasa si…?' : 'What If?'}</summary>
      <div className={styles.study}>
        <select aria-label={pt ? 'Escolha um cálculo' : es ? 'Elige un cálculo' : 'Practice Calculation'} value={state.topic}
          onChange={event => change('topic', event.target.value)}>
          {Object.entries(whiteboardTopicLabels(lang)).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
        {whiteboardControls(state, lang).map(([name, label, min, max]) => (
          <label key={name}>
            <span>{label}</span>
            <strong aria-hidden="true">{state[name]}{name === 'equity' ? '%' : ''}</strong>
            <input type="range" min={min} max={max} step={1} value={state[name]}
              aria-valuetext={sliderValue(name, state[name], es, pt)}
              onChange={event => change(name, event.target.valueAsNumber)} />
          </label>
        ))}
        {result && (
          <div className={styles.result}>
            <div role="status" aria-atomic="true">
              {result.label} <strong>{result.result}</strong>
            </div>
            <div className={styles.bar} aria-hidden="true">
              <span style={{ flex: result.parts[0] }} /><span style={{ flex: result.parts[1] }} />
            </div>
            <div>{result.formula}</div>
            <p>{result.note}</p>
          </div>
        )}
      </div>
    </details>
  );
}

// A different lesson always starts with its own example.
export default function TrainingWhiteboard({ gameId, lang = 'en' }) {
  return <Whiteboard key={gameId} gameId={gameId} lang={lang} />;
}
