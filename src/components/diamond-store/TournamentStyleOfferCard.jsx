import {
  SURVEY_DISCLOSURE,
  categoryLabel,
  isFeaturedPlayerSurvey,
  isSurveyOffer,
  minutesOf,
  offerStatus,
  providerVia,
} from '../../lib/offerwall/unifiedEarnFeed.mjs';
import { microTaskArtSrc, microTaskArtSrcSet } from '../../lib/offerwall/microTaskArt.mjs';
import styles from './TournamentStyleOfferCard.module.css';

function subtitleFor(offer) {
  const minutes = minutesOf(offer);
  const bits = [];
  if (offer?.recommended) bits.push('Matched');
  if (Array.isArray(offer?.milestones) && offer.milestones.length >= 2) {
    bits.push(`${offer.milestones.length} Milestones`);
  }
  if (offer?.repeatable) bits.push('Repeatable');
  if (minutes > 0 && minutes < 5) bits.push('Quick Task');
  const devices = Array.isArray(offer?.devices) ? offer.devices : [];
  if (devices.length === 1) bits.push(String(devices[0]).toUpperCase());
  return bits.join(' · ');
}

function secondStat(offer) {
  if (Array.isArray(offer?.milestones) && offer.milestones.length >= 2) {
    return { label: 'Milestones', value: `${offer.milestones.length} Steps` };
  }
  const rate = Number(offer?.successRate);
  if (Number.isFinite(rate) && rate > 0) {
    return { label: 'Likelihood', value: `${Math.round(rate)}%` };
  }
  if (offer?.repeatable) return { label: 'Type', value: 'Repeatable' };
  return { label: 'Status', value: offer?.completed ? 'Done' : 'Open' };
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
  const via = providerVia(offer);
  const status = offerStatus(offer, { startedIds, completedIds });
  const stat = secondStat(offer);
  const subtitle = subtitleFor(offer);
  const timeValue = `${Math.max(1, Math.round(minutes))} Min`;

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
          <span className={styles.heroCopy}>
            <strong className={styles.heroTitle}>{offer.title}</strong>
            {subtitle ? <span className={styles.heroSub}>{subtitle}</span> : null}
          </span>
        </span>
        <span className={styles.strip}>
          <span className={styles.badge} aria-hidden="true">
            {(categoryLabel(offer.category) || 'Task').slice(0, 1)}
          </span>
          <span className={styles.copy}>
            <span className={styles.caption}>
              {categoryLabel(offer.category)}
              {offer.recommended ? ' · Matched For You' : ''}
            </span>
            <span className={styles.diamonds}>{offer.payoutDiamonds.toLocaleString()} Diamonds</span>
            <span className={styles.meta}>
              {categoryLabel(offer.category)}
              {via ? ` · ${via}` : ''}
            </span>
            {isSurveyOffer(offer) && !isFeaturedPlayerSurvey(offer) ? (
              <span className={styles.disclosure}>{SURVEY_DISCLOSURE}</span>
            ) : null}
            <span className={styles.stats}>
              <span>
                <small>Time Needed</small>
                <b>{timeValue}</b>
              </span>
              <span>
                <small>{stat.label}</small>
                <b>{stat.value}</b>
              </span>
            </span>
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
