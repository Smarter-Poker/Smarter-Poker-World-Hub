import styles from './TrainingFinder.module.css';

const destinations = [
  ['home', 'Home'], ['games', 'All Games'], ['tools', 'Tools'],
  ['plan', 'Study Plan'], ['progress', 'Progress'],
];

export default function TrainingFinderNav({ tab, onTab }) {
  return (
    <nav className={styles.menu} aria-label="Training Games Menu">
      {destinations.map(([id, label]) => (
        <a
          key={id}
          href={id === 'home' ? '/hub/training' : `/hub/training?tab=${id}`}
          aria-current={tab === id ? 'page' : undefined}
          onClick={(event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
            event.preventDefault();
            onTab(id);
          }}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}
