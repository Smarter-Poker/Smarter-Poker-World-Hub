import { useMemo, useState } from 'react';
import { placementGames, pokerDNA } from '../../../lib/training/skillReview.mjs';
import styles from './TrainingSkillReview.module.css';

function reasonFor(row) {
  if (!row) return 'Choose a starting drill. Your first score guides the next one.';
  const { recall, review, focus, correct, total } = row;
  if (row.reason === 'repeat') {
    const count = recall.repeatedMisses;
    return count === 1 ? 'You missed the same question twice in a row.'
      : `You missed the same ${count} questions twice in a row.`;
  }
  if (row.reason === 'recall') {
    return `You missed ${recall.lost} of ${recall.retested} questions you got right at least a day earlier.`;
  }
  if (row.reason === 'due') {
    return `Last score was ${review.correct}/${review.total}, ${review.days} ${review.days === 1 ? 'day' : 'days'} ago. Try it again from memory.`;
  }
  if (focus) return `${focus.name} · ${focus.total - focus.correct} missed out of ${focus.total}.`;
  if (correct < total) return `${total - correct} missed out of ${total}. Explain your choice before answering.`;
  return `All ${total} correct. Try another round without hints.`;
}

function Scores({ label, rows }) {
  if (!rows?.length) return null;
  return (
    <ul className={styles.skills} aria-label={label}>
      {rows.map(({ name, correct, total }) => (
        <li key={name}>
          <span>{name}</span>
          <span>{correct}/{total}</span>
          <progress aria-label={name} value={correct} max={total} />
        </li>
      ))}
    </ul>
  );
}

export default function TrainingSkillReview({ sessions, onLearn, onPlay }) {
  const { reviews, suggested, domains } = useMemo(() => pokerDNA(sessions), [sessions]);
  const [selection, setSelection] = useState(null);
  const placement = Array.isArray(sessions) && sessions.length === 0;
  const choices = placement ? placementGames.map(game => ({ game })) : reviews;
  const current = choices.find(row => row.game.id === selection) || suggested || choices[0];
  if (!current) return null;

  const { game, correct, total, breakdown, recall, review } = current;
  const repeated = breakdown?.repeated;
  const title = game.exerciseTitle || game.name;
  const wait = review && review.interval - review.days;
  return (
    <section className={styles.panel} aria-label="Jarvis Coaching" data-training-skill-review={game.id}>
      <h2>{placement ? 'Jarvis · Find Your Starting Point' : 'Jarvis · Next Drill'}</h2>
      {choices.length === 1 ? <strong>{title}</strong> : (
        <select aria-label={placement ? 'Choose Your First Drill' : 'Choose A Game To Review'}
          value={game.id} onChange={event => setSelection(event.target.value)}>
          {choices.map(row => <option key={row.game.id} value={row.game.id}>
            {row.game.exerciseTitle || row.game.name}{placement ? '' : ` · ${row.correct}/${row.total}`}
          </option>)}
        </select>
      )}
      <div aria-live="polite" aria-atomic="true">
        <p>{reasonFor(placement ? null : current)}</p>
        <p className={styles.tip}>{current.tip || game.focus}</p>
      </div>
      <button className="sd-button sd-primary" type="button"
        onClick={() => onPlay(game, { questionsCount: 10 })}>Practice 10</button>
      <details key={game.id}>
        <summary>{placement ? 'How It Works' : 'My Poker DNA'}</summary>
        {placement ? <p>Each Round Has 10 Questions. Your Scores Help Jarvis Suggest A Game To Practice Next.</p> : (
          <>
            <p>Correct Answers By Subject Across Up To 10 Recent Sessions.</p>
            <Scores label="Correct Answers By Subject" rows={domains} />
            <p><strong>{title} · {correct}/{total} Correct</strong>
              {breakdown && <> · {breakdown.distinct} Distinct {breakdown.distinct === 1 ? 'question' : 'questions'}</>}
            </p>
            <Scores label="Correct Answers By Skill" rows={breakdown?.skills} />
            {repeated && <p>Same Questions · First {repeated.first}/{repeated.total} Correct · Latest {repeated.latest}/{repeated.total} Correct</p>}
            {recall?.corrected > 0 && <p>You Got {recall.corrected} Previously Missed {recall.corrected === 1 ? 'question' : 'questions'} Right On The Next Try.</p>}
            {recall?.retested > 0 && <p>Still Correct After At Least A Day · {recall.retained}/{recall.retested}</p>}
            {review && <p>{wait > 0 ? `Suggested review in ${wait} ${wait === 1 ? 'day' : 'days'}.` : 'Suggested review today.'}</p>}
          </>
        )}
        <button className="sd-button" type="button" onClick={() => onLearn(game)}>See Example</button>
      </details>
    </section>
  );
}
