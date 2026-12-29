import { useMemo, useState } from 'react';
import { skillReview } from '../../../lib/training/skillReview.mjs';
import styles from './TrainingSkillReview.module.css';

export default function TrainingSkillReview({ sessions, onLearn, onPlay }) {
  const games = useMemo(() => skillReview(sessions), [sessions]);
  const [selection, setSelection] = useState(null);
  const current = games.find(row => row.game.id === selection) || games[0];
  if (!current) return null;

  const { game, correct, total, breakdown } = current;
  const repeated = breakdown?.repeated;
  return (
    <section className={`sd-panel ${styles.panel}`} aria-label="Recent Practice" data-training-skill-review={game.id}>
      <h2>Recent Practice</h2>
      <p>Up To 10 Recent Sessions · Lowest Score First</p>
      {games.length === 1 ? <strong>{game.exerciseTitle || game.name}</strong> : (
        <select aria-label="Choose A Game To Review" value={game.id} onChange={event => setSelection(event.target.value)}>
          {games.map(row => <option key={row.game.id} value={row.game.id}>
            {row.game.exerciseTitle || row.game.name} · {row.correct}/{row.total}
          </option>)}
        </select>
      )}
      <div aria-live="polite" aria-atomic="true">
        <p><strong>{correct} Of {total} Correct</strong>
          {breakdown && <> · {breakdown.distinct} Distinct {breakdown.distinct === 1 ? 'Question' : 'Questions'}</>}
        </p>
        {breakdown?.skills.length > 0 && (
          <ul className={styles.skills} aria-label="Correct Answers By Skill">
            {breakdown.skills.map(skill => (
              <li key={skill.name}>
                <span>{skill.name}</span>
                <span>{skill.correct}/{skill.total}</span>
                <progress aria-label={skill.name} value={skill.correct} max={skill.total} />
              </li>
            ))}
          </ul>
        )}
        {repeated && <p>Repeated Questions · First {repeated.first}/{repeated.total} Correct · Latest {repeated.latest}/{repeated.total} Correct</p>}
      </div>
      <div className={styles.actions}>
        <button className="sd-button" type="button" onClick={() => onLearn(game)}>See Example</button>
        <button className="sd-button sd-primary" type="button" onClick={() => onPlay(game, { questionsCount: 10 })}>Practice 10</button>
      </div>
    </section>
  );
}
