import { savedLanguage } from '../../../lib/training/lessonLanguage.mjs';
import dynamic from 'next/dynamic';
import TrainingLobbyDialog from './TrainingLobbyDialog';
import styles from './TrainingLobby.module.css';

function LessonLoading({ error, retry }) {
  const lang = savedLanguage() || 'en';
  const pt = lang === 'pt';
  const es = lang === 'es';
  const title = error
    ? (pt ? 'Aula indisponível' : es ? 'Lección no disponible' : 'Lesson Unavailable')
    : (pt ? 'Carregando aula…' : es ? 'Cargando lección…' : 'Loading Lesson');
  return (
    <div lang={lang} className={styles.dialogBody}>
      <h2 id="training-lesson-title" role="status">{title}</h2>
      {error && <button type="button" className={styles.chromeButton} onClick={retry}>
        {pt ? 'Tentar de novo' : es ? 'Reintentar' : 'Retry'}
      </button>}
      <button type="button" className={styles.chromeButton} onClick={event => event.currentTarget.closest('dialog')?.close()}>
        {pt ? 'Fechar' : es ? 'Cerrar' : 'Close'}
      </button>
    </div>
  );
}

const TrainingLesson = dynamic(() => import('./TrainingLesson'), {
  ssr: false,
  loading: LessonLoading,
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
