import React from 'react';
import styles from './LessonReader.module.css';

// This is navigation, never an advancement. Only the reader's confirmed
// frontier permits a jump. Practice answers and checks stay on their pages.
export default function LessonTrail({ pages, pageNumber, frontier, sending, onJump, lang }) {
  const es = lang === 'es';
  const name = (step) => step.kind === 'check' ? (es ? 'Comprobación' : 'Quick Check')
    : step.kind === 'practice' ? (es ? 'Práctica' : 'Practice')
    : step.topicHeading || step.title;
  return <details className={styles.trail}>
    <summary>{es ? 'Mapa De La Lección' : 'Lesson Map'}</summary>
    <ol>
      {pages.map((step, index) => {
        const number = index + 1;
        const current = number === pageNumber;
        const locked = number > frontier;
        return <li key={number}>
          <button type="button" data-training-raw-control="true"
            aria-current={current ? 'step' : undefined} disabled={locked || current || sending}
            onClick={() => { if (number <= frontier && !sending) onJump(number); }}>
            <span>{number}</span>
            <strong>{name(step)}</strong>
            {current ? <small>{es ? 'Aquí' : 'Here'}</small> : locked && number === pageNumber + 1 ?
              <small>{es ? 'Sigue' : 'Next Up'}</small> : null}
          </button>
        </li>;
      })}
    </ol>
  </details>;
}
