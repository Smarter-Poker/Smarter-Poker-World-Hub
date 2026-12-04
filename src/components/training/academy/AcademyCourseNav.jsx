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

export default function AcademyCourseNav({ current }) {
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
