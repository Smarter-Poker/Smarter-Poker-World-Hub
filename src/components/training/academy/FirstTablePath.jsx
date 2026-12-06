import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { FIRST_TABLE_SKILLS, firstTableFreePlayHref, firstTableLessonHref, firstTableProgress } from '../../../lib/academy/firstTablePath.mjs';
import styles from './AcademyCourse.module.css';

export default function FirstTablePath({ confirmedLessons, signedIn }) {
  const { saved, next, finished } = firstTableProgress(confirmedLessons || []);
  const [open, setOpen] = useState(false);
  const sectionRef = useRef(null);

  useEffect(() => {
    function checkAndOpen(explicitTarget = '') {
      const hashTarget = typeof window !== 'undefined' ? window.location.hash.slice(1) : '';
      const target = explicitTarget || hashTarget;
      if (target === 'first-table') {
        setOpen(true);
        requestAnimationFrame(() => {
          sectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
        });
      }
    }
    function handleHash() {
      checkAndOpen('');
    }
    function handleCustom(event) {
      if (event?.detail === 'first-table') {
        checkAndOpen('first-table');
      }
    }
    checkAndOpen('');
    window.addEventListener('hashchange', handleHash);
    window.addEventListener('sp-academy-open-anchor', handleCustom);
    return () => {
      window.removeEventListener('hashchange', handleHash);
      window.removeEventListener('sp-academy-open-anchor', handleCustom);
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      id="first-table"
      className={`sd-panel ${styles.firstTable}`}
      aria-label="Five Skills For Your First Table"
      style={{ scrollMarginTop: 80 }}
    >
      <details
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
          Explore The Optional Five-Skill Path
        </summary>
        <div className={styles.firstTableDetails}>
          <h2 id="first-table-heading">Five Skills For Your First Table</h2>
          <p data-preserve-case="true">{finished
            ? 'You completed all five lessons. Try a hand in free play, or revisit a skill below.'
            : 'Follow one hand from the button to showdown. Each short lesson ends with a question you can try again.'}</p>
          <ol>
            {FIRST_TABLE_SKILLS.map((skill, i) => {
              const done = saved.includes(skill);
              return <li key={skill.id}>
                <Link href={firstTableLessonHref(skill.id)} style={{ minHeight: 44 }}>
                  <span>{done ? <Check aria-label="Completed" size={17} /> : i + 1}</span>
                  {skill.label}
                </Link>
              </li>;
            })}
          </ol>
          <div className={styles.toolRow}>
            <Link className="sd-button sd-primary" style={{ minHeight: 44 }} href={next ? firstTableLessonHref(next.id) : firstTableFreePlayHref()}>
              {finished ? 'Play A Free Practice Hand' : saved.length ? 'Continue The Five Skills' : 'Start The Five Skills'} <ArrowRight aria-hidden="true" size={16} />
            </Link>
            {!finished && <Link className="sd-button" style={{ minHeight: 44 }} href={firstTableFreePlayHref(next?.id)}>Try Free Play</Link>}
          </div>
          <small>{Array.isArray(confirmedLessons) ? `${saved.length} Of 5 Lessons Saved` : signedIn ? 'Connect To See Your Saved Lessons.' : 'Sign In Free To Save These Lessons. Free Play Is Open To Everyone.'}</small>
        </div>
      </details>
    </section>
  );
}
