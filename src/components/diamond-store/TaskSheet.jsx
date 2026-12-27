import { useEffect, useRef, useState } from 'react';
import {
  SURVEY_DISCLOSURE,
  isFeaturedPlayerSurvey,
  isSurveyOffer,
  needsPhone,
  phoneLine,
  playerStarsOf,
  ratingCountLabel,
} from '../../lib/offerwall/unifiedEarnFeed.mjs';
import { microTaskArtSrc } from '../../lib/offerwall/microTaskArt.mjs';
import { TaskFacts, TaskReward, TaskSteps } from './TournamentStyleOfferCard';
import styles from './UnifiedEarnFeed.module.css';

export function ThumbKeys({ label, value = '', busy, onThumb }) {
  return (
    <div className={styles.stars} role="group" aria-label={label}>
      <button
        type="button"
        disabled={busy}
        aria-pressed={value === 'up'}
        aria-label="Thumbs Up"
        className={value === 'up' ? `${styles.star} ${styles.starOn}` : styles.star}
        onClick={() => onThumb('up')}
      >
        Thumbs Up
      </button>
      <button
        type="button"
        disabled={busy}
        aria-pressed={value === 'down'}
        aria-label="Thumbs Down"
        className={value === 'down' ? `${styles.star} ${styles.starOn}` : styles.star}
        onClick={() => onThumb('down')}
      >
        Thumbs Down
      </button>
    </div>
  );
}

export function StarKeys({ label, value = 0, busy, onRate }) {
  return (
    <div className={styles.stars} role="group" aria-label={label}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          disabled={busy}
          aria-label={`Rate ${star} ${star === 1 ? 'Star' : 'Stars'}`}
          className={value >= star ? `${styles.star} ${styles.starOn}` : styles.star}
          onClick={() => onRate(star)}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path fill="currentColor" d="M12 3.4 14.7 9l6.1.6-4.6 4.1 1.4 6-5.6-3.2-5.6 3.2 1.4-6L3.2 9.6 9.3 9 12 3.4Z" />
          </svg>
        </button>
      ))}
    </div>
  );
}

/** Every goal of a task, what it pays, and which ones have paid. */
export function TaskGoals({ milestones }) {
  if (!(milestones || []).length) return null;
  return (
    <ol className={styles.steps} role="list" aria-label="Goals That Pay">
      {milestones.map((goal, index) => (
        <li key={goal.id || index}>
          {goal.title}
          {goal.payoutDiamonds > 0 ? ` (+${goal.payoutDiamonds.toLocaleString()} Diamonds)` : ''}
          {goal.paid ? <span className={styles.milestonePaidBadge}>Paid</span> : null}
        </li>
      ))}
    </ol>
  );
}

/** The key that opens the task, and what came of pressing it. */
function StartKeys({ offer, started, launch }) {
  const { launching, notice, phone, start, sendToPhone } = launch;
  const [showCode, setShowCode] = useState(false);
  const primary = `${styles.button} ${styles.buttonPrimary}`;
  if (phone) {
    return (
      <div className={styles.phone} role="status">
        <p className={styles.notice}>{phone.words}</p>
        {phone.sent && !showCode ? (
          <button type="button" className={primary} onClick={() => setShowCode(true)}>No Notification? Show A Code To Scan</button>
        ) : <PhoneCode link={phone.link} />}
      </div>
    );
  }
  if (needsPhone(offer)) {
    return (
      <>
        <p className={styles.notice}>{phoneLine(offer)}</p>
        <button type="button" className={primary} disabled={launching} onClick={() => sendToPhone(offer)}>
          {launching ? 'Sending To Your Phone...' : 'Send To My Phone'}
        </button>
      </>
    );
  }
  return (
    <>
      {notice ? <p className={styles.notice} role={notice.mode === 'refused' ? 'alert' : 'status'}>{notice.words}</p> : null}
      {notice?.mode === 'tab' ? (
        <a className={primary} href={notice.url} target="_blank" rel="noopener noreferrer">Open Task</a>
      ) : null}
      {!notice || notice.retry ? (
        <button type="button" className={primary} disabled={launching} onClick={() => start(offer)}>
          {launching ? 'Opening Your Task...' : notice ? 'Try Again' : started ? 'Continue Task' : 'Start Task'}
        </button>
      ) : null}
    </>
  );
}

function PhoneCode({ link }) {
  const [picture, setPicture] = useState('');
  useEffect(() => {
    let gone = false;
    import('qrcode')
      .then((mod) => (mod.default || mod).toDataURL(link, { width: 176, margin: 3, errorCorrectionLevel: 'M' }))
      .then((url) => { if (!gone) setPicture(url); })
      .catch(() => {}); // The address under it opens the task too.
    return () => { gone = true; };
  }, [link]);
  return (
    <>
      {picture ? <img src={picture} width={176} height={176} alt="Code That Opens This Task On Your Phone" /> : null}
      <p className={styles.muted}>{link.replace(/^https?:\/\//, '').split('?')[0]}</p>
    </>
  );
}

const FOCUSABLE = 'button:not([disabled]), a[href]';

/** One open task. Start stays on screen however long the partner's words are. */
export default function TaskSheet({
  offer, launch, inProgress, started, canRate, claimMessage, claiming, ratingBusy, ratingNotice, onClaim, onRate, onProblem, onClose,
}) {
  const sheetRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Remember what opened it, keep Tab inside, close on Escape, and go back on close.
  useEffect(() => {
    const trigger = document.activeElement;
    const sheet = sheetRef.current;
    sheet?.focus();
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !sheet) return;
      const nodes = sheet.querySelectorAll(FOCUSABLE);
      const edge = event.shiftKey ? nodes[0] : nodes[nodes.length - 1];
      const outside = !sheet.contains(document.activeElement);
      if (outside || document.activeElement === edge || (event.shiftKey && document.activeElement === sheet)) {
        event.preventDefault();
        (event.shiftKey ? nodes[nodes.length - 1] : nodes[0])?.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (trigger && document.contains(trigger)) trigger.focus?.();
    };
  }, []);

  const stars = playerStarsOf(offer);
  const words = offer.details || offer.description;
  return (
    <>
      <div className={styles.sheetScrim} aria-hidden="true" onClick={onClose} />
      <div ref={sheetRef} tabIndex={-1} className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby="task-sheet-title">
        <div className={styles.sheetScroll}>
          <img className={styles.sheetArt} src={microTaskArtSrc(offer, 1200)} alt="" width={1200} height={600} />
          <h3 id="task-sheet-title" className={styles.sheetTitle}>{offer.title}</h3>
          <TaskReward offer={offer} />
          <TaskSteps offer={offer} />
          <TaskFacts offer={offer} />
          {isSurveyOffer(offer) && !isFeaturedPlayerSurvey(offer) ? (
            <p className={styles.notice}><strong>If You Are Screened Out:</strong> {SURVEY_DISCLOSURE}</p>
          ) : null}
          {isFeaturedPlayerSurvey(offer) ? null : (
            <p className={styles.muted}>Turn Off Any VPN Or Ad-Blocker First, Or The Partner Cannot See That You Finished.</p>
          )}
          {inProgress ? (
            <p className={styles.notice}>
              {inProgress.stageNote || 'Waiting For The Partner To Confirm'}
              {inProgress.claimSubmitted
                ? `. Ticket ${inProgress.ticket || 'Recorded'}${inProgress.ticketStatusWords ? ` · ${inProgress.ticketStatusWords}` : ''}`
                : ''}
              {inProgress.creditedDiamonds > 0 ? ` Credited ${inProgress.creditedDiamonds.toLocaleString()} Diamonds.` : ''}
              {inProgress.timeLeftWords ? ` ${inProgress.timeLeftWords}.` : ''}
            </p>
          ) : null}
          <TaskGoals milestones={offer.milestones} />
          {(offer.toDo || []).length > 0 && words ? <p className={styles.muted}>{words}</p> : null}
          <div className={styles.ratingRow}>
            <span>
              {stars === null ? 'No Player Ratings Yet' : `Rated ${stars.toFixed(1)} / 5 (${ratingCountLabel(offer)})`}
            </span>
            {canRate ? <StarKeys label="Rate This Task" value={Number(offer.userRating || 0)} busy={ratingBusy} onRate={onRate} /> : null}
            {ratingNotice ? <span role="status">{ratingNotice}</span> : null}
          </div>
        </div>
        <div className={styles.sheetActions}>
          <StartKeys offer={offer} started={started} launch={launch} />
          {claimMessage ? <p className={styles.notice} role="status">{claimMessage}</p> : null}
          {inProgress?.canClaimMissing && !inProgress.claimSubmitted ? (
            <button type="button" className={styles.button} disabled={claiming} onClick={() => onClaim(inProgress)}>
              {claiming ? 'Sending...' : "I Finished It But Didn't Get Paid"}
            </button>
          ) : null}
          {onProblem ? (
            <button type="button" className={styles.button} onClick={() => onProblem(offer)}>
              Problem With This Offer?
            </button>
          ) : null}
          <button type="button" className={styles.button} onClick={onClose}>Close</button>
        </div>
      </div>
    </>
  );
}
