import { ReportedSpotPreview } from './AcademySpotReport';
import Link from 'next/link';
import { BookOpen, Club, FileText, Gamepad2, Map } from 'lucide-react';
import styles from './AcademyCourse.module.css';

const destinations = [
  { id: 'lessons', href: '/hub/poker-academy', label: 'Course Home', icon: BookOpen },
  { id: 'practice', href: '/hub/training/academy/felt-lab', label: 'Practice Table', icon: Club },
  { id: 'games', href: '/hub/training', label: 'Training Games', icon: Gamepad2 },
  { id: 'roadmaps', href: '/learn/roadmaps', label: 'Roadmaps', icon: Map },
];

const coursePlayerDestinations = [
  { id: 'academy-home', href: '/hub/training/academy', label: 'Academy Home', icon: BookOpen },
  { id: 'felt-lab', href: '/hub/training/academy/felt-lab', label: 'Felt Lab', icon: Club },
  { id: 'cheat-sheet', href: '/hub/training/academy?tool=cheat-sheet', label: 'Cheat Sheet', icon: FileText },
];

export default function AcademyCourseNav({
  current,
  compact = false,
  showCourseBreadcrumb = false,
  phaseLabel = '',
}) {
  if (current === 'course' || showCourseBreadcrumb) {
    return (
      <>
        <ReportedSpotPreview />
        <nav
          className={`${styles.nav} ${styles.navCompact}`}
          aria-label="Poker Academy Course Navigation"
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}
        >
          {coursePlayerDestinations.map(({ id, href, label, icon: Icon }) => (
            <Link
              key={id}
              href={href}
              prefetch={false}
              className="sd-button"
              style={{
                minHeight: 44,
                padding: '0 12px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                textDecoration: 'none',
              }}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}
          {phaseLabel && (
            <Link
              href="/hub/training/academy?section=roadmap"
              prefetch={false}
              className="sd-button"
              style={{
                minHeight: 44,
                padding: '0 12px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                textDecoration: 'none',
                color: '#BAE6FD',
              }}
            >
              <span>{phaseLabel}</span>
            </Link>
          )}
        </nav>
      </>
    );
  }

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
