import dynamic from 'next/dynamic';
import BankrollHelp from '../../bankroll/BankrollHelp';
import { SD_HEADER_HELP_ICON } from '../../smarterdesign/headerHelp';
import { optimizedSrcSet } from '../../../lib/images/optimizedSrcSet.mjs';
import AcademyCourseNav from './AcademyCourseNav';
import styles from './AcademyShellHeader.module.css';

const ReportedSpotPreview = dynamic(
  () => import('./AcademySpotReport').then((m) => m.ReportedSpotPreview),
  { ssr: false }
);

const scene = '/images/academy/graduate-poker-room.webp';
const courseCounts = { chapters: 5, courses: 20, lessons: 100 };

export default function AcademyShellHeader({
  activeTab = 'home',
  onTabChange,
  counts = courseCounts,
  pageTitle,
  titleId,
  interior = false,
  helpContent,
  onHelp,
  helpLabel,
  helpControls,
}) {
  const Heading = pageTitle || interior ? 'p' : 'h1';
  return (
    <>
      <header className={`sd-masthead ${styles.banner}`} data-header-art="training-study-plan">
        <img className={styles.scene} src={scene} srcSet={optimizedSrcSet(scene)}
          sizes="(max-width: 768px) 100vw, 620px"
          width="1440" height="480" alt="Poker Academy" fetchpriority="high" decoding="async" />
        <div className={styles.copy}>
          <img className={styles.seal} src="/images/smarterdesign/headers/training-study-plan-seal.webp"
            width="64" height="64" alt="Academy Seal" />
          <Heading className={styles.brand}>Poker Academy</Heading>
          <p className={styles.counts}>
            <span>{counts.chapters} Chapters · {counts.courses} Courses</span>{' '}
            <span className={styles.lessonCount}>{counts.lessons} Lessons</span>
          </p>
        </div>
        {onHelp ? (
          <button type="button" className="sd-header-help" data-focus-custom=""
            aria-label={helpLabel} aria-controls={helpControls} onClick={onHelp}>
            <img src={SD_HEADER_HELP_ICON} width="36" height="37" alt="Help" />
          </button>
        ) : (
          <BankrollHelp title={pageTitle || 'Poker Academy'} section="poker-academy">
            {helpContent || <p>Open A Chapter To Choose A Lesson, Or Use The Academy Menu For Videos, Practice And Study Tools.</p>}
          </BankrollHelp>
        )}
      </header>
      <AcademyCourseNav activeTab={activeTab} onTabChange={onTabChange} />
      <ReportedSpotPreview />
      {pageTitle && <h1 id={titleId} className={styles.contextTitle}>{pageTitle}</h1>}
    </>
  );
}
