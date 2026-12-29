import { lobbyName, lobbyLabel, lobbyFocus, canStartTrainingGame } from '../../../lib/training/trainingLobbyFilter.mjs';
import { memo } from 'react';
import { Play, Star, SlidersHorizontal, Lock, Check, Sparkles, Target, CircleDashed } from 'lucide-react';
import TrainingGameArt from '../TrainingGameArt';
import { ANSWER_SOURCE_LABELS } from '../../../lib/training/gameAnswerSource.mjs';
import styles from './TrainingLobby.module.css';

/** Artwork-first presentation of the existing catalog and launch/favorite actions. */
const TrainingGameCard = memo(function TrainingGameCard({
  pt,
  item,
  index = 0,
  onStart,
  onLearn,
  onToggleFavorite,
  favoritesUnavailable,
  onOpenPreview,
  selectedVariant,
  viewMode = 'grid',
}) {
  const { game, meta, isFavorite, isRecommended, isLeakTarget } = item;
  const title = pt ? lobbyName(game) : game.name;
  const available = canStartTrainingGame(game);
  const progress = Math.max(0, Math.min(100, Number(item.progress) || 0));
  const status = !available && !progress ? 'Not Started' : isLeakTarget ? 'Leak Fix'
    : progress >= 100 ? 'Mastered'
      : progress > 0 ? `${Math.round(progress)}% Complete`
        : isRecommended ? 'For You' : 'Not Started';
  const statusLabel = pt ? (progress > 0 && progress < 100 && !isLeakTarget ? `${Math.round(progress)}% concluído` : lobbyLabel(status)) : status;
  const StatusIcon = isLeakTarget ? Target : progress >= 100 ? Check
    : isRecommended ? Sparkles : CircleDashed;
  const variant = !game.isCatalogExercise && !['adv-002', 'adv-006', 'adv-013'].includes(game.id) && selectedVariant && selectedVariant !== 'ALL'
    ? selectedVariant.toUpperCase() : meta.variantShort;
  // Set by the lobby filter from the page's answer-source resolver.
  const source = game.isCatalogExercise ? 'Poker Math' : game.id === 'adv-002' ? 'Suit Comparison' : game.id === 'adv-006' ? 'Pot Math' : game.id === 'adv-013' ? 'Card Removal' : ANSWER_SOURCE_LABELS[item.answerSource] || null;
  const answerSourceLabel = pt ? lobbyLabel(source) : source;
  const titleId = `training-card-title-${game.id}`;
  const handleCardClick = (event) => {
    if (!available || event.target?.closest?.('button, a, input, select, textarea, [role="button"]')) return;
    onStart(game);
  };

  return (
    <article
      className={`${styles.gameCard}${viewMode === 'list' ? ` ${styles.gameCardList}` : ''}`}
      data-game-id={game.id}
      data-training-game-card={game.id}
      data-category={meta.category.toLowerCase()}
      data-training-play-game={available ? game.id : undefined}
      data-training-availability={available ? 'reviewed' : 'under-review'}
      aria-labelledby={titleId}
      onClick={handleCardClick}
    >
      <button
        type="button"
        className={styles.cardArtButton}
        disabled={!available}
        onClick={(event) => {
          event.stopPropagation();
          if (!available) return;
          onStart(game);
        }}
        aria-label={pt ? (available ? `Jogar ${title}` : `${title} em revisão`) : available ? `Play ${game.name}` : `${game.name} Under Review`}
        tabIndex={-1}
      >
        <TrainingGameArt
          gameId={game.id}
          loading={index < 3 ? 'eager' : 'lazy'}
          sizes="(max-width: 600px) 88vw, (max-width: 1000px) 46vw, 400px"
          className={styles.cardArt}
        />
        {meta.vipOnly && <span className={styles.vipBadge}><Lock size={13} aria-hidden="true" /> VIP</span>}
      </button>

      <div className={styles.cardBody}>
        <div className={styles.cardIdentity}>
          <div className={styles.cardCopy}>
            <h3 id={titleId} className={`${styles.cardTitle} sp-arena-row__title`}>{title}</h3>
            <p className={styles.cardFocus} data-game-preset-summary="true">{pt ? lobbyFocus(game) : game.focus}</p>
          </div>
          <button
            type="button"
            className={`${styles.chromeButton} ${styles.favoriteButton}`}
            aria-pressed={Boolean(isFavorite)}
            aria-label={pt ? (isFavorite ? `Remover ${title} dos favoritos` : `Adicionar ${title} aos favoritos`) : isFavorite ? `Remove ${game.name} From Favorites` : `Add ${game.name} To Favorites`}
            data-favorite-game={game.id}
            disabled={favoritesUnavailable}
            onClick={() => onToggleFavorite(game.id)}
          >
            <Star size={22} aria-hidden="true" fill={isFavorite ? 'currentColor' : 'none'} />
          </button>
        </div>

        <div className={styles.cardMeta}>
          <p className={styles.cardDetails}>
            <span>{pt ? lobbyLabel(meta.styleLabel) : meta.styleLabel}</span><span aria-hidden="true">·</span>
            <span>{pt ? 'Nível' : 'Level'} {meta.difficulty}</span>
            {answerSourceLabel && (
              <><span aria-hidden="true">·</span><span data-training-answer-source={item.answerSource}>{answerSourceLabel}</span></>
            )}
            {meta.stackBb != null && <><span aria-hidden="true">·</span><span>{meta.stackBb} BB</span></>}
            {selectedVariant && selectedVariant !== 'ALL' && meta.category !== 'PSYCHOLOGY' && !game.isCatalogExercise && !['adv-002', 'adv-006', 'adv-013'].includes(game.id)
              && <><span aria-hidden="true">·</span><span>{variant}</span></>}
          </p>
          <span className={styles.cardStatus}>
            <StatusIcon size={16} aria-hidden="true" /><span>{statusLabel}</span>
          </span>
        </div>
        {progress > 0 && (
          <div className={styles.progressTrack} role="progressbar" aria-label={pt ? `Progresso de ${title}` : `${game.name} Progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
            <span style={{ width: `${progress}%` }} />
          </div>
        )}
        <div className={styles.cardActions}>
          {available ? (
            <button
              type="button"
              className={`${styles.chromeButton} ${styles.primaryButton}`}
              onClick={() => onStart(game)}
              aria-label={pt ? `Jogar ${title}, ${variant}, ${lobbyLabel(meta.plaqueLabel)}, nível ${meta.difficulty}` : `Play ${game.name}, ${variant}, ${meta.plaqueLabel}, Level ${meta.difficulty}`}
              data-play-game={game.id}
            >
              <Play size={21} aria-hidden="true" /><span>{pt ? 'Jogar' : 'Play'}</span>
            </button>
          ) : (
            <span className={styles.reviewStatus}>{pt ? 'Em revisão' : 'Under Review'}</span>
          )}
          {available && onLearn && (
            <button type="button" className={styles.chromeButton} aria-haspopup="dialog"
              aria-label={pt ? `Aprender ${title}` : `Learn ${game.name}`} data-learn-game={game.id} onClick={() => onLearn(game)}>
              {pt ? 'Aprender' : 'Learn'}
            </button>
          )}
          {onOpenPreview && (
            <button
              type="button"
              className={styles.chromeButton}
              aria-label={pt ? `Configurar ${title}` : `Customize And Preview ${game.name}`}
              data-preview-game={game.id}
              onClick={() => onOpenPreview(item)}
            >
              <SlidersHorizontal size={20} aria-hidden="true" /><span>{pt ? 'Configurar' : 'Configure'}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
});

export default TrainingGameCard;
