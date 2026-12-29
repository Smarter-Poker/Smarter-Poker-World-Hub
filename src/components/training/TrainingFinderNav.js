import styles from './TrainingFinder.module.css';

const destinations = [
  ['home', 'Train'], ['learn', 'Learn'], ['progress', 'Progress'],
];

export default function TrainingFinderNav({ tab, onTab, pt }) {
  const section = tab === 'games' ? 'home' : ['plan', 'tools'].includes(tab) ? 'learn' : tab;
  return (
    <nav className={styles.menu} aria-label={pt ? 'Menu de treino' : 'Training Games Menu'}>
      {destinations.map(([id, label]) => (
        <a
          key={id}
          href={id === 'home' ? '/hub/training' : `/hub/training?tab=${id}`}
          aria-current={section === id ? (tab === id ? 'page' : 'location') : undefined}
          onClick={(event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
            event.preventDefault();
            onTab(id);
          }}
        >
          {pt ? { home: 'Treinar', learn: 'Aprender', progress: 'Progresso' }[id] : label}
        </a>
      ))}
    </nav>
  );
}
