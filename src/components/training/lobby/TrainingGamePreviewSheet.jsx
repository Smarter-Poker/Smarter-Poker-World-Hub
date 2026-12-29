import { isFixedFlopGame } from '../../../lib/training/pioV31GameIds.mjs';
import { canStartTrainingGame } from '../../../lib/training/trainingLobbyFilter.mjs';
import { useEffect, useState } from 'react';
import { X, Play, Star, Layers } from 'lucide-react';
import TrainingGameArt from '../TrainingGameArt';
import { VARIANT_METADATA, SUPPORTED_VARIANTS } from '../../../lib/training/trainingPresets.mjs';
import TrainingLobbyDialog from './TrainingLobbyDialog';
import styles from './TrainingLobby.module.css';

const STREET_OPTIONS = [
  { id: '', label: 'Full Hand' },
  { id: 'preflop', label: 'Preflop' },
  { id: 'flop', label: 'Flop' },
  { id: 'turn', label: 'Turn' },
  { id: 'river', label: 'River' },
];

export default function TrainingGamePreviewSheet({
  item,
  isFavorite,
  onClose,
  onLaunch,
  onLearn,
  onToggleFavorite,
  favoritesUnavailable,
  defaultVariant,
}) {
  const [variant, setVariant] = useState('nlh');
  const [targetStreet, setTargetStreet] = useState('');
  const game = item?.game || null;
  const meta = item?.meta || null;
  const available = canStartTrainingGame(game);
  const supportsVariants = available && !game?.isCatalogExercise && meta?.category !== 'PSYCHOLOGY' && !['adv-002', 'adv-006', 'adv-013'].includes(game?.id) && !isFixedFlopGame(game?.id);

  useEffect(() => {
    if (!item) return;
    setVariant(defaultVariant && defaultVariant !== 'ALL' && SUPPORTED_VARIANTS.includes(defaultVariant)
      ? defaultVariant : (item.meta?.preset?.variant || 'nlh'));
    setTargetStreet('');
  }, [item, defaultVariant]);

  const handleStart = () => {
    if (!available) return;
    const variantMeta = VARIANT_METADATA[variant] || VARIANT_METADATA.nlh;
    const overrides = {
      variant,
      bettingStructure: variantMeta.defaultStructure,
      ...(targetStreet ? { targetStreet } : {}),
    };
    onClose();
    onLaunch(game, supportsVariants ? overrides : {});
  };

  return (
    <TrainingLobbyDialog open={Boolean(game)} onClose={onClose} labelledBy="training-preview-title" data-training-preview-sheet="true">
      {game && meta && (
        <>
          <header className={styles.dialogHeader}>
            <div>
              <span className={styles.previewCategory}>{meta.categoryLabel} · {meta.plaqueLabel}</span>
              <h2 id="training-preview-title">{game.name}</h2>
            </div>
            <button type="button" className={`${styles.chromeButton} ${styles.iconButton}`} aria-label="Close Preview" onClick={onClose}><X size={21} aria-hidden="true" /></button>
          </header>
          <div className={styles.dialogBody}>
            <button
              type="button"
              className={styles.previewArtButton}
              onClick={handleStart}
              disabled={!available}
              aria-label={available ? `Play ${game.name}` : `${game.name} Under Review`}
              data-preview-art-launch={game.id}
            >
              <TrainingGameArt gameId={game.id} loading="eager" sizes="(max-width: 600px) calc(100vw - 48px), 620px" className={styles.previewArt} />
            </button>
            <div className={styles.previewMeta}>
              {meta.stackBb != null && <span><Layers size={16} aria-hidden="true" /> {meta.stackBb} BB</span>}
              <span>Level {meta.difficulty}/5</span>
              <span>{Math.round(Number(item.progress) || 0)}% Complete</span>
            </div>
            {available && onLearn && <button type="button" className={styles.chromeButton} aria-haspopup="dialog"
              data-learn-game={game.id} onClick={() => onLearn(game)}>Try A Lesson</button>}
            <p className={styles.previewFocus}>{game.exerciseTitle && <strong>{game.exerciseTitle}. </strong>}{game.focus}</p>
            {!available && <p className={styles.previewSummary}>Questions Under Review. You Can Save This Game To Favorites.</p>}
            {available && game.id === 'adv-002' && <p className={styles.previewSummary}>Compare Two Holdings On The Same Flop. Choose Which Checks Back More Often, Or Identify A Tie. Review Both PioSOLVER Frequencies After Each Answer.</p>}
            {available && game.id === 'adv-006' && <p className={styles.previewSummary}>Calculate Break-Even Equity Or The Value Of Calling A River Bet. Each Question Gives The Pot Before The Bet And Assumes No Rake.</p>}
            {available && game.id === 'adv-013' && <p className={styles.previewSummary}>Remove The Visible Cards, Then Count Each Possible Two-Card Holding Once. Review The Breakdown By Hand Class After Each Answer.</p>}
            {available && isFixedFlopGame(game.id) && <p className={styles.previewSummary}>Six-Handed Hold’em, No Rake. The Solver Uses Specified Preflop Ranges. Choose Any Action Played At Least 5% Of The Time. EV Loss Is Shown Separately.</p>}
            {available && meta.category !== 'PSYCHOLOGY' && !game.isCatalogExercise && !isFixedFlopGame(game.id) && !['adv-002', 'adv-006', 'adv-013'].includes(game.id) && meta.preset?.summary && <p className={styles.previewSummary}>{meta.preset.summary}</p>}
            {supportsVariants && (
              <>
                <fieldset className={styles.filterGroup}>
                  <legend className={styles.filterLabel}>Poker Variant</legend>
                  <div className={styles.filterOptions}>
                    {SUPPORTED_VARIANTS.map((value) => <button key={value} type="button" className={styles.chromeButton} aria-pressed={variant === value} onClick={() => setVariant(value)}>{VARIANT_METADATA[value].shortLabel}</button>)}
                  </div>
                </fieldset>
                <fieldset className={styles.filterGroup}>
                  <legend className={styles.filterLabel}>Street Focus</legend>
                  <div className={styles.filterOptions}>
                    {STREET_OPTIONS.map((option) => <button key={option.id || 'full'} type="button" className={styles.chromeButton} aria-pressed={targetStreet === option.id} onClick={() => setTargetStreet(option.id)}>{option.label}</button>)}
                  </div>
                </fieldset>
              </>
            )}
          </div>
          <footer className={styles.dialogFooter}>
            <button type="button" className={styles.chromeButton} aria-pressed={Boolean(isFavorite)} disabled={favoritesUnavailable} onClick={() => onToggleFavorite(game.id)}><Star size={19} aria-hidden="true" fill={isFavorite ? 'currentColor' : 'none'} /> {isFavorite ? 'Favorited' : 'Favorite'}</button>
            {available && <button type="button" className={`${styles.chromeButton} ${styles.primaryButton}`} onClick={handleStart}><Play size={21} aria-hidden="true" /> Play Drill</button>}
          </footer>
        </>
      )}
    </TrainingLobbyDialog>
  );
}
