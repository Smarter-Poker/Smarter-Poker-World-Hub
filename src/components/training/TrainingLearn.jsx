import { useEffect, useState } from 'react';
import { handleSearchInputEscape } from '../../lib/searchInputHardening.mjs';
import { clearShelf, readShelf } from '../../lib/training/lessonShelf.mjs';
import { canStartTrainingGame } from '../../lib/training/trainingLobbyFilter.mjs';
import styles from './TrainingFinder.module.css';

export default function TrainingLearn({ games, first, onLearn, active }) {
  const [filter, setFilter] = useState('');
  const [shelf, setShelf] = useState({ saved: {} });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (active) return;
    const update = () => setShelf(readShelf());
    update();
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, [active]);
  const available = games.filter(canStartTrainingGame);
  const last = available.find(game => game.id === shelf.last);
  const start = last || first || available[0];
  const saved = available.filter(game => Object.hasOwn(shelf.saved, game.id));
  const matches = available.filter(game => [game.name, game.exerciseTitle, game.category]
    .join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  const row = game => <button type="button" key={game.id} onClick={() => onLearn(game)}>
    {game.exerciseTitle || game.name}
  </button>;
  return (
    <section className={styles.study} aria-label="Practice Lessons">
      {start && !filter && <button type="button" className={styles.browse} onClick={() => onLearn(start)}>
        {last ? 'Continue' : 'Start'} · {start.exerciseTitle || start.name}
      </button>}
      {!filter && saved.length > 0 && <details>
        <summary>Saved On This Device ({saved.length})</summary>
        {saved.map(row)}
        <a href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(shelf))}
          download="training-bookmarks.json">Export Bookmarks</a>
        <details><summary>Clear Bookmarks</summary>
          <button type="button" onClick={() => {
            const ok = clearShelf();
            setFailed(!ok);
            if (ok) setShelf(readShelf());
          }}>Remove All From This Device</button>
          {failed && <p role="alert">Unable To Clear Bookmarks</p>}
        </details>
      </details>}
      <input type="search" placeholder="Find A Lesson" aria-label="Find A Lesson"
        autoComplete="off" spellCheck={false}
        onKeyDown={event => handleSearchInputEscape(event, filter, () => setFilter(''))}
        value={filter} onChange={event => setFilter(event.target.value)} />
      {filter ? (matches.length ? matches.map(row) : <p role="status">No Matching Lessons</p>) :
        [['CASH','Cash Games'], ['MTT','Tournaments'], ['SPINS','Spins & SNGs'], ['PSYCHOLOGY','Mental Game'], ['ADVANCED','Poker Strategy']].map(([id,label]) =>
          <details key={id}><summary>{label}</summary>{available.filter(game => game.category === id).map(row)}</details>)}
      <a href="/hub/training?tab=plan">Study Plan</a>
      <a href="/hub/training?tab=tools">Training Tools</a>
      <a href="/hub/poker-academy">Poker Academy</a>
    </section>
  );
}
