import dynamic from 'next/dynamic';
import TrainingLobbyDialog from './TrainingLobbyDialog';
import styles from './TrainingLobby.module.css';

const TrainingLesson = dynamic(() => import('./TrainingLesson'), {
  ssr: false,
  loading: ({ error, retry }) => <div className={styles.dialogBody}>
    <h2 id="training-lesson-title" role="status">{error ? 'Lesson Unavailable' : 'Loading Lesson'}</h2>
    {error && <button type="button" className={styles.chromeButton} onClick={retry}>Retry</button>}
    <button type="button" className={styles.chromeButton} onClick={event => event.currentTarget.closest('dialog')?.close()}>Close</button>
  </div>,
});

export default function TrainingLessonDialog({ game, onClose, onPlay, ownerId, shelfMounted }) {
  if (!game) return null;
  return (
    <TrainingLobbyDialog open onClose={onClose} labelledBy="training-lesson-title" data-guided-lesson={game.id}>
      <TrainingLesson ownerId={ownerId} shelfMounted={shelfMounted} key={game.id} game={game} onClose={onClose} onPlay={() => {
        onClose();
        onPlay(game, { questionsCount: 10 });
      }} />
    </TrainingLobbyDialog>
  );
}
