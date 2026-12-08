import Link from 'next/link';
import styles from './AcademyShellHeader.module.css';

const destinations = [
  { id: 'home', label: 'Home' },
  { id: 'chapters', label: 'Chapters' },
  { id: 'videos', label: 'Videos' },
  { id: 'practice', label: 'Practice' },
  { id: 'study', label: 'My Study' },
];

export default function AcademyCourseNav({ activeTab = 'home', onTabChange }) {
  return (
    <nav className={styles.menu} aria-label="Poker Academy">
      {destinations.map(({ id, label }) => (
        <Link key={id} data-training-raw-control="true"
          href={id === 'home' ? '/hub/poker-academy' : `/hub/poker-academy?tab=${id}`}
          prefetch={false} aria-current={id === activeTab ? 'page' : undefined}
          onClick={event => {
            if (!onTabChange || event.defaultPrevented || event.button !== 0 ||
                event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onTabChange(id);
          }}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
