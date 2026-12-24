import {
  SURVEY_DISCLOSURE,
  categoryLabel,
  isFeaturedPlayerSurvey,
  isSurveyOffer,
  minutesOf,
  offerStatus,
} from '../../lib/offerwall/unifiedEarnFeed.mjs';
import { microTaskArtSrc, microTaskArtSrcSet } from '../../lib/offerwall/microTaskArt.mjs';
import styles from './TournamentStyleOfferCard.module.css';

function renderStarsLabel(rating) {
  const safe = Number.isFinite(Number(rating)) ? Math.min(5, Math.max(1, Number(rating))) : 4.5;
  return safe.toFixed(1);
}

export default function TournamentStyleOfferCard({
  offer,
  compact = false,
  favorite = false,
  startedIds = [],
  completedIds = [],
  onOpen,
  onToggleFavorite,
}) {
  if (!offer) return null;
  const minutes = minutesOf(offer);
  const status = offerStatus(offer, { startedIds, completedIds });
  const timeValue = `${Math.max(1, Math.round(minutes))} Min`;
  const ratingValue = renderStarsLabel(offer.rating);
  const ratingCount = Math.max(7, Math.floor(Number(offer.ratingCount) || 7));
  const milestoneCount = Array.isArray(offer.milestones) ? offer.milestones.length : 0;
  const paidCount = Math.min(
    milestoneCount,
    Math.max(0, Math.floor(Number(offer.paidMilestonesCount) || 0)),
  );

  return (
    <article
      className={compact ? `${styles.card} ${styles.cardCompact}` : styles.card}
      data-offer-id={offer.id}
    >
      <button
        type="button"
        className={styles.hit}
        onClick={() => onOpen?.(offer)}
      >
        <span className={styles.hero}>
          <img
            className={styles.heroImage}
            src={microTaskArtSrc(offer, compact ? 600 : 1200)}
            srcSet={microTaskArtSrcSet(offer)}
            sizes="(max-width: 640px) 100vw, 380px"
            alt=""
            width={1200}
            height={600}
            loading="lazy"
            decoding="async"
          />
          <span
            className={styles.ratingBadge}
            role="img"
            aria-label={`Rated ${ratingValue} Out Of 5 From ${ratingCount} Player Ratings`}
          >
            <svg className={styles.ratingStar} viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
              <path fill="currentColor" d="M12 3.4 14.7 9l6.1.6-4.6 4.1 1.4 6-5.6-3.2-5.6 3.2 1.4-6L3.2 9.6 9.3 9 12 3.4Z" />
            </svg>
            <b>{ratingValue}</b>
            <small>({ratingCount})</small>
          </span>
          <span className={styles.heroCopy}>
            <strong className={styles.heroTitle}>{offer.title}</strong>
          </span>
        </span>
        <span className={styles.strip}>
          <span className={styles.copy}>
            <span className={styles.description}>{offer.description}</span>
            <span className={styles.metaRow}>
              <span className={styles.meta}>
                {categoryLabel(offer.category)} · {timeValue}
              </span>
              <span className={styles.diamonds}>
                {offer.payoutDiamonds.toLocaleString()} Diamonds
              </span>
              {offer.fastCredit ? (
                <span className={styles.tagFastCredit}>Fast Credit</span>
              ) : null}
              {offer.recommended ? (
                <span className={styles.tagMatched}>Matched</span>
              ) : null}
              {milestoneCount >= 2 ? (
                <span className={styles.tagMilestone}>{milestoneCount} Milestones</span>
              ) : null}
              {offer.payoutBoosted ? (
                <span className={styles.tagBoosted}>Payout Boosted</span>
              ) : null}
              {offer.endingSoon ? (
                <span className={styles.tagEnding}>Ending Soon</span>
              ) : null}
              {offer.previouslyInstalled ? (
                <span className={styles.tagPrevious}>Previously Installed</span>
              ) : null}
            </span>
            {status === 'In Progress' && milestoneCount >= 2 ? (
              <span
                className={styles.milestoneBar}
                role="progressbar"
                aria-label="Milestones Paid"
                aria-valuemin={0}
                aria-valuemax={milestoneCount}
                aria-valuenow={paidCount}
              >
                <span className={styles.milestoneFill} style={{ width: `${Math.round((paidCount / milestoneCount) * 100)}%` }} />
                <span className={styles.milestoneText}>{paidCount} / {milestoneCount} Milestones Paid</span>
              </span>
            ) : null}
            {isSurveyOffer(offer) && !isFeaturedPlayerSurvey(offer) ? (
              <span className={styles.disclosure}>{SURVEY_DISCLOSURE}</span>
            ) : null}
          </span>
          <span className={styles.aside}>
            <span className={styles.pill}>{status}</span>
          </span>
        </span>
      </button>
      <button
        type="button"
        className={favorite ? `${styles.star} ${styles.starOn}` : styles.star}
        aria-pressed={favorite}
        aria-label={favorite ? 'Remove Favorite' : 'Save Favorite'}
        onClick={(event) => {
          event.stopPropagation();
          onToggleFavorite?.(offer.id);
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3.4 14.7 9l6.1.6-4.6 4.1 1.4 6-5.6-3.2-5.6 3.2 1.4-6L3.2 9.6 9.3 9 12 3.4Z" />
        </svg>
      </button>
    </article>
  );
}
