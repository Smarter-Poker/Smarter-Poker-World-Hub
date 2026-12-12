import Link from 'next/link';
import { STUDY_GROUP_PAGE } from '../../../lib/academy/studyGroups.mjs';
import desk from './AcademyCourseDesk.module.css';
import styles from './AcademyStudyGroup.module.css';

/**
 * The Academy home's way into study groups. It only links to the study group
 * page: it reads nothing and asks the server nothing, so the home stays light
 * and a guest sees the same card (the page asks them to sign in).
 */
export default function AcademyStudyGroupCard() {
  return (
    <section className={`sd-panel ${desk.practice} ${styles.homeCard}`} aria-labelledby="academy-study-group-card" data-academy-study-group-card="">
      <div>
        <h2 id="academy-study-group-card">Study With Friends</h2>
        <p>Start A Private Study Group, Share Its Code, And Watch Your Lessons Add Up Toward One Goal Together.</p>
      </div>
      <Link href={STUDY_GROUP_PAGE} className="sd-button" style={{ minHeight: 48, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
        Open Study Groups
      </Link>
    </section>
  );
}
