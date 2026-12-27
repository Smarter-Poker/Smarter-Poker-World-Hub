import { useState } from 'react';
import {
  EFFORT_LABELS,
  categoryLabel,
  holdLine,
  minutesLabel,
  needsPhone,
  payLine,
  phoneLine,
  playerStarsOf,
  ratingCountLabel,
} from '../../lib/offerwall/unifiedEarnFeed.mjs';
import { microTaskArtSrc, microTaskArtSrcSet } from '../../lib/offerwall/microTaskArt.mjs';
import styles from './TournamentStyleOfferCard.module.css';

/** What it pays, what that buys, and how much work it is. */
export function TaskReward({ offer }) {
  const time = minutesLabel(offer);
  return (
    <>
      <p className={styles.diamonds}>{offer.payoutDiamonds.toLocaleString()} Diamonds</p>
      {offer.buys ? <p className={styles.buys}>{offer.buys}</p> : null}
      <p className={styles.metaRow}>
        {EFFORT_LABELS[offer.effort] ? (
          <span className={styles.effort} data-effort={offer.effort}>{EFFORT_LABELS[offer.effort]}</span>
        ) : null}
        <span>{categoryLabel(offer.category)}{time ? ` · ${time}` : ''}</span>
        {offer.successLabel ? <span className={styles.tag}>{offer.successLabel}</span> : null}
        {offer.payoutBoosted ? <span className={styles.tag}>Payout Boosted</span> : null}
        {offer.endingSoon ? <span className={styles.tag}>Ending Soon</span> : null}
        {offer.previouslyInstalled ? <span className={styles.tag}>Previously Installed</span> : null}
      </p>
    </>
  );
}

/** Every step, in full. A task the feed sent no steps for says the partner's description. */
export function TaskSteps({ offer }) {
  if (!(offer.toDo || []).length) return <p className={styles.words}>{offer.details || offer.description}</p>;
  return (
    <div className={styles.toDoBox}>
      <b>What You Do</b>
      <ol className={styles.toDo} role="list">
        {offer.toDo.map((step) => <li key={step}>{step}</li>)}
      </ol>
    </div>
  );
}

/** When the Diamonds come, and what to know before pressing Start. */
export function TaskFacts({ offer }) {
  const hold = holdLine(offer);
  return (
    <div className={styles.facts}>
      <p className={styles.pay}>{payLine(offer)}</p>
      {hold ? <p>{hold}</p> : null}
      {offer.paidBefore ? <p>Players Have Been Paid For This</p> : null}
      {(offer.warnings || []).length > 0 ? (
        <ul className={styles.warnings} role="list" aria-label="Before You Start">
          {offer.warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>
      ) : null}
    </div>
  );
}

/** One task. The card says the whole job, so nobody has to open it to find out. */
export default function TournamentStyleOfferCard({ offer, favorite = false, started = false, onOpen, onToggleFavorite, onProblem }) {
  const [noAppImage, setNoAppImage] = useState(false);
  if (!offer) return null;
  const stars = playerStarsOf(offer);
  const toPhone = needsPhone(offer);
  const act = toPhone ? 'Send To My Phone' : started ? 'Continue' : 'Start';

  return (
    <article className={styles.card} data-offer-id={offer.id}>
      <div className={styles.hero}>
        <img
          className={styles.heroImage}
          src={microTaskArtSrc(offer)}
          srcSet={microTaskArtSrcSet(offer)}
          sizes="(max-width: 640px) 100vw, 380px"
          alt=""
          width={1200}
          height={600}
          loading="lazy"
          decoding="async"
        />
        {onToggleFavorite ? (
          <button
            type="button"
            className={favorite ? `${styles.save} ${styles.saveOn}` : styles.save}
            aria-pressed={favorite}
            aria-label={`Save ${offer.title}`}
            onClick={() => onToggleFavorite(offer.id)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>
          </button>
        ) : null}
        {stars !== null ? (
          <span
            className={styles.ratingBadge}
            role="img"
            aria-label={`Rated ${stars.toFixed(1)} Out Of 5 From ${ratingCountLabel(offer)}`}
          >
            <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
              <path fill="currentColor" d="M12 3.4 14.7 9l6.1.6-4.6 4.1 1.4 6-5.6-3.2-5.6 3.2 1.4-6L3.2 9.6 9.3 9 12 3.4Z" />
            </svg>
            <b>{stars.toFixed(1)}</b>
            <small>({offer.ratingCount})</small>
          </span>
        ) : null}
      </div>
      <div className={styles.body}>
        <div className={styles.titleRow}>
          {offer.appImage && !noAppImage ? (
            <img
              className={styles.appImage}
              src={offer.appImage}
              alt=""
              width={52}
              height={52}
              loading="lazy"
              onError={() => setNoAppImage(true)}
            />
          ) : null}
          <h3 className={styles.title}>{offer.title}</h3>
        </div>
        <TaskReward offer={offer} />
        <TaskSteps offer={offer} />
        <TaskFacts offer={offer} />
        {toPhone ? <p className={styles.buys}>{phoneLine(offer)}</p> : null}
        <button
          type="button"
          className={styles.start}
          aria-label={`${act}: ${offer.title}`}
          onClick={() => onOpen?.(offer)}
        >
          {act}
        </button>
        {onProblem ? (
          <button
            type="button"
            className={styles.problem}
            onClick={() => onProblem(offer)}
          >
            Problem With This Offer?
          </button>
        ) : null}
      </div>
    </article>
  );
}
