import { ReportedSpotPreview } from './AcademySpotReport';
import Link from 'next/link';
import { BookOpen, Club, Gamepad2, Map } from 'lucide-react';
import styles from './AcademyCourse.module.css';

const destinations = [
  { id: 'lessons', href: '/hub/poker-academy', label: 'Course Home', icon: BookOpen },
  { id: 'practice', href: '/hub/training/academy/felt-lab', label: 'Practice Table', icon: Club },
  { id: 'games', href: '/hub/training', label: 'Training Games', icon: Gamepad2 },
  { id: 'roadmaps', href: '/learn/roadmaps', label: 'Roadmaps', icon: Map },
];

export default function AcademyCourseNav({ current, compact = false }) {
  // Once a learner opens a course, keep the lesson screen focused on the
  // ordered course path. Cross-product shortcuts belong on the Academy home.
  if (current === 'course') return <ReportedSpotPreview />;

  if (compact) {
    const primaryDestination = current === 'lessons' ? null : destinations[0];
    const moreDestinations = destinations.filter(({ id }) =>
      id !== primaryDestination?.id && id !== current
    );
    return (
      <>
        <ReportedSpotPreview />
        <nav className={`${styles.nav} ${styles.navCompact}`} aria-label="Poker Academy">
          {primaryDestination && (
            <Link href={primaryDestination.href} prefetch={false} className="sd-button">
              <primaryDestination.icon size={18} aria-hidden="true" />
              <span>{primaryDestination.label}</span>
            </Link>
          )}
          <details className={`${styles.moreNav} ${primaryDestination ? styles.moreNavAfterHome : ''}`}>
            <summary>More Academy</summary>
            <div className={styles.moreDestinations}>
              {moreDestinations.map(({ id, href, label, icon: Icon }) => (
                <Link key={id} href={href} prefetch={false} className="sd-button"
                  aria-current={current === id ? 'page' : undefined}>
                  <Icon size={18} aria-hidden="true" />{label}
                </Link>
              ))}
            </div>
          </details>
        </nav>
      </>
    );
  }

  return (
    <><ReportedSpotPreview /><nav className={styles.nav} aria-label="Poker Academy">
      {destinations.map(({ id, href, label, icon: Icon }) => (
        <Link key={id} href={href} prefetch={false} className="sd-button"
          aria-current={current === id ? 'page' : undefined}>
          <Icon size={18} aria-hidden="true" />{label}
        </Link>
      ))}
    </nav></>
  );
}
