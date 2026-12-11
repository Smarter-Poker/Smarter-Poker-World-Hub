import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { FIRST_TABLE_SKILLS, firstTableFreePlayHref, firstTableLessonHref, firstTableProgress } from '../../../lib/academy/firstTablePath.mjs';
import styles from './AcademyCourse.module.css';
import { academyScrollBehavior } from './reducedMotion.mjs';

export default function FirstTablePath({ confirmedLessons, signedIn, courseOrder }) {
  const { saved, finished } = firstTableProgress(confirmedLessons || []);
  const [open, setOpen] = useState(false);
  const sectionRef = useRef(null);

  useEffect(() => {
    function handleCustom(event) {
      if (event?.detail === 'first-table') {
        setOpen(true);
        requestAnimationFrame(() => {
          sectionRef.current?.scrollIntoView?.({ behavior: academyScrollBehavior(), block: 'start' });
        });
      }
    }
    window.addEventListener('sp-academy-open-anchor', handleCustom);
    return () => {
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
          Review First Table Skills
        </summary>
        <div className={styles.firstTableDetails}>
          <h2 id="first-table-heading">Five Skills For Your First Table</h2>
          <p>{finished
            ? 'You completed all five lessons. Try a hand in free play, or revisit a skill below.'
            : 'Each skill opens for review when you complete its lesson in the course.'}</p>
          <ol>
            {FIRST_TABLE_SKILLS.map((skill, i) => {
              const done = saved.includes(skill);
              const Entry = done ? Link : 'span';
              return <li key={skill.id}>
                <Entry {...(done ? { href: firstTableLessonHref(skill.id) } : { 'aria-disabled': true })} style={{ minHeight: 44 }}>
                  <span>{done ? <Check aria-label="Completed" size={17} /> : i + 1}</span>
                  {skill.label}
                </Entry>
              </li>;
            })}
          </ol>
          <div className={styles.toolRow}>
            <Link className="sd-button sd-primary" style={{ minHeight: 44 }} href={finished ? firstTableFreePlayHref() : courseOrder.next.href}>
              {finished ? 'Play A Free Practice Hand' : 'Continue Course'} <ArrowRight aria-hidden="true" size={16} />
            </Link>
          </div>
          <small>{Array.isArray(confirmedLessons) ? `${saved.length} Of 5 Lessons Saved` : signedIn ? 'Connect To See Your Saved Lessons.' : 'Sign In Free To Save These Lessons. Free Play Is Open To Everyone.'}</small>
        </div>
      </details>
    </section>
  );
}
