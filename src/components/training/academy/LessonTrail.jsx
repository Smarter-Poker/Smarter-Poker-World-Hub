import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import LessonOpener from './LessonOpener';
import styles from './LessonReader.module.css';

const PageFilm = dynamic(() => import('./PageFilm'), { ssr:false });

// The learner can rewind a real example without changing the graded page.
function BoardReplay({ board, deckPrefs, spanish, ReaderCards }) {
  const [count, setCount] = useState(3);
  const names = ['Flop', 'Turn', 'River'];
  return <details className={styles.replay}>
    <summary>{spanish ? 'Repetir El Reparto' : 'Replay The Deal'}</summary>
    <div className={styles.streets}>
      {names.map((name, i) => i + 3 <= board.length &&
        <button type="button" data-training-raw-control="true" key={name} aria-pressed={count === i + 3}
          onClick={() => setCount(i + 3)}>{name}</button>)}
    </div>
    <div aria-live="polite" aria-atomic="true">
      <p>{names[count - 3]} · {count} {spanish ? 'cartas comunitarias' : 'board cards'}</p>
      <ReaderCards codes={board.slice(0, count)} deckPrefs={deckPrefs}
        context={spanish ? 'Repetición' : 'Deal replay'} highlight={count === 3 ? [] : [count - 1]} />
    </div>
  </details>;
}

// This is navigation, never an advancement. Only the reader's confirmed
// frontier permits a jump. Practice answers and checks stay on their pages.
export default function LessonTrail({ pages, pageNumber, frontier, sending, onJump, lang, topic, title, deckPrefs, ReaderCards }) {
  const [watching, setWatching] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const page = pages[pageNumber - 1];
  const board = page.id === 'deal' ? page.examples?.at(-1)?.cards : page.cards?.board;
  const es = lang === 'es';
  const name = (step) => step.kind === 'check' ? (es ? 'Comprobación' : 'Quick Check')
    : step.kind === 'practice' ? (es ? 'Práctica' : 'Practice')
    : step.topicHeading || step.title;
  return <>
    {topic && <details className={styles.film} onToggle={event => setWatching(event.currentTarget.open)}>
      <summary>{es ? 'Ver Esta Página En 3D' : 'Watch This Page in 3D'}</summary>
      {watching && <PageFilm page={page} topic={topic} lang={lang} index={pageNumber-1} />}
    </details>}
    {topic && pageNumber === 1 && !es && <LessonOpener topic={topic} title={title} />}
    {page.kind === 'teaching' && board?.length >= 4 &&
      <BoardReplay board={board} deckPrefs={deckPrefs} spanish={es} ReaderCards={ReaderCards} />}
    <details className={styles.trail} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>{es ? 'Mapa De La Lección' : 'Lesson Map'}</summary>
    {expanded && <ol>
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
    </ol>}
    </details>
  </>;
}
