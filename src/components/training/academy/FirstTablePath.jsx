import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { FIRST_TABLE_SKILLS, firstTableFreePlayHref, firstTableLessonHref, firstTableProgress } from '../../../lib/academy/firstTablePath.mjs';
import styles from './AcademyCourse.module.css';

export default function FirstTablePath({ confirmedLessons, signedIn }) {
  const { saved, next, finished } = firstTableProgress(confirmedLessons || []);
  return (
    <section id="first-table" className={`sd-panel ${styles.firstTable}`} aria-label="Five Skills For Your First Table">
      <details>
        <summary>Explore the optional five-skill path</summary>
        <div className={styles.firstTableDetails}>
          <h2 id="first-table-heading">Five Skills For Your First Table</h2>
          <p data-preserve-case="true">{finished
            ? 'You completed all five lessons. Try a hand in free play, or revisit a skill below.'
            : 'Follow one hand from the button to showdown. Each short lesson ends with a question you can try again.'}</p>
          <ol>
            {FIRST_TABLE_SKILLS.map((skill, i) => {
              const done = saved.includes(skill);
              return <li key={skill.id}>
                <Link href={firstTableLessonHref(skill.id)}>
                  <span>{done ? <Check aria-label="Completed" size={17} /> : i + 1}</span>
                  {skill.label}
                </Link>
              </li>;
            })}
          </ol>
          <div className={styles.toolRow}>
            <Link className="sd-button sd-primary" href={next ? firstTableLessonHref(next.id) : firstTableFreePlayHref()}>
              {finished ? 'Play a free practice hand' : saved.length ? 'Continue the five skills' : 'Start the five skills'} <ArrowRight aria-hidden="true" size={16} />
            </Link>
            {!finished && <Link className="sd-button" href={firstTableFreePlayHref(next?.id)}>Try Free Play</Link>}
          </div>
          <small>{Array.isArray(confirmedLessons) ? `${saved.length} of 5 lessons saved` : signedIn ? 'Connect to see your saved lessons.' : 'Sign in free to save these lessons. Free play is open to everyone.'}</small>
        </div>
      </details>
    </section>
  );
}
