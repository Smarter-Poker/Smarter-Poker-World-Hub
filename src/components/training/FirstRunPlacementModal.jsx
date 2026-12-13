import TrainingLobbyDialog from './lobby/TrainingLobbyDialog';
import styles from './lobby/TrainingLobby.module.css';
import { canStartTrainingGame } from '../../lib/training/trainingLobbyFilter.mjs';

export default function FirstRunPlacementModal({ isOpen, choices, onClose, onLaunch }) {
  return (
    <TrainingLobbyDialog open={isOpen} onClose={onClose} labelledBy="study-game-title" data-first-run-placement="true">
      <header className={styles.dialogHeader}>
        <h2 id="study-game-title">Choose A Drill</h2>
        <button type="button" className="sd-button" onClick={onClose}>Close</button>
      </header>
      <div className={styles.dialogBody}>
        <div style={{ display: 'grid', gap: 10 }}>
          {choices.filter(({ game }) => canStartTrainingGame(game)).map(({ game }) => (
            <button type="button" key={game.id} data-study-game={game.id}
              style={{ background: '#102b40', border: '1px solid #718f9f', borderRadius: 12,
                color: '#f3f7fc', cursor: 'pointer', textAlign: 'left', padding: 14 }}
              onClick={() => onLaunch(game)}>
              <strong style={{ display: 'block', fontSize: 16 }}>{game.name}</strong>
              <span style={{ display: 'block', marginTop: 5, color: '#bfdef5' }}>{game.focus}</span>
            </button>
          ))}
        </div>
      </div>
    </TrainingLobbyDialog>
  );
}
