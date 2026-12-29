import { lobbyLabel, lobbyName, canStartTrainingGame } from '../../../lib/training/trainingLobbyFilter.mjs';
import Link from 'next/link';
import { ChevronDown, Grid2X2, List, Timer, History, Wand2 } from 'lucide-react';
import styles from './TrainingLobby.module.css';

const SORT_OPTIONS = [
  { key: 'recommended', dir: 'asc', label: 'Recommended' },
  { key: 'difficulty', dir: 'asc', label: 'Easiest First' },
  { key: 'difficulty', dir: 'desc', label: 'Hardest First' },
  { key: 'progress', dir: 'desc', label: 'Most Progress' },
  { key: 'progress', dir: 'asc', label: 'Least Progress' },
  { key: 'stack', dir: 'asc', label: 'Shortest Stack' },
  { key: 'stack', dir: 'desc', label: 'Deepest Stack' },
  { key: 'name', dir: 'asc', label: 'Name (A-Z)' },
  { key: 'name', dir: 'desc', label: 'Name (Z-A)' },
];

export default function TrainingSortBar({
  pt,
  filters,
  onSortChange,
  filteredCount,
  totalCount,
  viewMode = 'grid',
  onViewModeChange,
  fiveMinuteLeakFix,
  onPlayGame,
  onOpenGameWizard,
}) {
  const count = filteredCount ?? (filters.favoritesOnly ? null : totalCount);
  const warmupGame = canStartTrainingGame(fiveMinuteLeakFix?.game) ? fiveMinuteLeakFix.game : null;
  const detected = fiveMinuteLeakFix?.basis === 'recent-score';

  return (
    <div className={styles.resultTools}>
      <div className={styles.sortBar}>
        <span className={styles.resultCount} role="status" aria-live="polite">
          {pt ? (count == null ? 'Favoritos' : `${count} ${count === 1 ? 'jogo' : 'jogos'}`) : count == null ? 'Favorites' : `${count} ${count === 1 ? 'Game' : 'Games'}`}
        </span>
        <label className={styles.sortSelect}>
          <span className={styles.srOnly}>{pt ? 'Ordenar jogos' : 'Sort Training Games'}</span>
          <select
            value={`${filters.sortKey}:${filters.sortDir}`}
            onChange={(event) => {
              const [key, direction] = event.target.value.split(':');
              onSortChange(key, direction);
            }}
          >
            {SORT_OPTIONS.map((option) => <option key={`${option.key}:${option.dir}`} value={`${option.key}:${option.dir}`}>{pt ? lobbyLabel(option.label) : option.label}</option>)}
          </select>
          <ChevronDown size={20} aria-hidden="true" />
        </label>
        {onOpenGameWizard && <button
          type="button"
          className={`${styles.chromeButton} ${styles.primaryButton} ${styles.gameWizardButton}`}
          data-training-game-wizard-trigger="true"
          onClick={() => onOpenGameWizard?.()}
        >
          <Wand2 size={18} aria-hidden="true" /><span>{pt ? 'Escolha guiada' : 'Game Wizard'}</span>
        </button>}
        <div className={styles.viewSwitch} role="group" aria-label={pt ? 'Visualização' : 'Game Layout'}>
          <button type="button" className={`${styles.chromeButton} ${styles.iconButton}`} aria-label={pt ? 'Grade' : 'Grid View'} aria-pressed={viewMode === 'grid'} data-training-view="grid" onClick={() => onViewModeChange?.('grid')}><Grid2X2 size={22} aria-hidden="true" /></button>
          <button type="button" className={`${styles.chromeButton} ${styles.iconButton}`} aria-label={pt ? 'Lista' : 'List View'} aria-pressed={viewMode === 'list'} data-training-view="list" onClick={() => onViewModeChange?.('list')}><List size={24} aria-hidden="true" /></button>
        </div>
      </div>
      <div className={styles.utilityRow}>
        <button
          type="button"
          className={styles.chromeButton}
          disabled={!warmupGame || !onPlayGame}
          data-training-warmup="true"
          data-top-detected-leak-cta={detected ? 'true' : undefined}
          data-leak-basis={fiveMinuteLeakFix?.basis}
          title={pt ? lobbyName(warmupGame) : fiveMinuteLeakFix?.title}
          onClick={() => warmupGame && onPlayGame?.(warmupGame, fiveMinuteLeakFix?.overrides)}
        >
          <Timer size={23} aria-hidden="true" /><span>{pt ? (!warmupGame ? 'Em revisão' : detected ? 'Revisão de 10 questões' : 'Aquecimento de 10 questões') : !warmupGame ? 'Under Review' : detected ? '10-Question Review' : '10-Question Warmup'}</span>
        </button>
        <Link href="/hub/session-history" className={styles.chromeButton}><History size={24} aria-hidden="true" /><span>{pt ? 'Histórico' : 'History'}</span></Link>
      </div>
    </div>
  );
}
