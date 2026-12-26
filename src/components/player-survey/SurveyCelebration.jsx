import { useEffect, useRef, useState } from 'react';
import { synthAudio } from '../../lib/SynthAudioEngine';
import game from '../trivia/TriviaResultSummaryCard.module.css';
import styles from './SurveyCelebration.module.css';

function duration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return 'Unavailable';
  const minutes = Math.floor(seconds / 60);
  return [minutes >= 60 && Math.floor(minutes / 60) + ' hr', minutes > 0 && (minutes % 60) + ' min', (seconds % 60) + ' sec']
    .filter(Boolean).join(' ');
}

// Both endpoints are viewport coordinates. Keep the animation in the dialog's
// top layer so even the last frame is visible over the actual header wallet.
function flyToWallet(origin, trail) {
  const wallet = document.querySelector('.approved-global-header .sp-header-icon--wallet');
  if (!wallet?.animate) return;
  const source = origin.getBoundingClientRect();
  const target = wallet.getBoundingClientRect();
  if (!source.width || !target.width) return;
  const x = source.left + source.width / 2;
  const y = source.top + source.height / 2;
  const endX = target.left + target.width / 2;
  const endY = target.top + target.height / 2;
  const place = (left, top) => `translate(${left}px,${top}px) translate(-50%,-50%)`;
  const flights = Array.from(trail.children, (piece, i) => {
    const arc = (i % 2 ? -1 : 1) * (18 + i * 7);
    return piece.animate([
      { transform: place(x, y) + ' scale(.55)', opacity: 0 },
      { transform: place(x + arc, y - 32) + ' scale(1.1)', opacity: 1, offset: .23 },
      { transform: place(endX, endY) + ' scale(.35)', opacity: 1 },
    ], { duration: 840, delay: 420 + i * 70, easing: 'ease-in-out' });
  });
  const glow = wallet.animate([
    { filter: 'none' },
    { filter: 'brightness(1.8) drop-shadow(0 0 9px #86daff)' },
    { filter: 'none' },
  ], { duration: 620, delay: 1130 });
  return () => [...flights, glow].forEach(animation => animation.cancel());
}

function RewardDialog({ amount, time, questionCount, soundEnabled, onDismiss }) {
  const dialog = useRef(null);
  const confetti = useRef(null);
  const origin = useRef(null);
  const trail = useRef(null);
  const announced = useRef(false);
  useEffect(() => {
    const modal = dialog.current;
    if (!modal.open) modal.showModal();
    modal.querySelector('button').focus({ preventScroll: true });
    modal.firstElementChild.scrollTop = 0;
    if (!announced.current) {
      announced.current = true;
      // The balance hook reads the authoritative wallet. Never add to it locally.
      window.dispatchEvent(new Event('diamond-balance-refresh'));
      if (soundEnabled) synthAudio.play('win');
    }
    let burst;
    let stop;
    let cancelled = false;
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      stop = flyToWallet(origin.current, trail.current);
      // Use the same confetti as TriviaResult on the modal's own canvas.
      import('canvas-confetti').then(({ default: confettiEngine }) => {
        if (cancelled) return;
        burst = confettiEngine.create(confetti.current, { resize: true });
        return burst({ particleCount: 100, spread: 100, origin: { y: 0.55 },
          colors: ['#86daff', '#45adff', '#f4f7fb'], disableForReducedMotion: true });
      }).catch(error => console.warn('[player-survey] Confetti unavailable', error.message));
    }
    return () => {
      cancelled = true;
      burst?.reset();
      stop?.();
    };
  }, [soundEnabled]);

  function dismiss() {
    dialog.current.close();
    onDismiss();
  }

  return (
    <dialog ref={dialog} className={`smarterdesign ${styles.dialog}`} aria-labelledby="survey-title"
      onCancel={event => { event.preventDefault(); dismiss(); }}>
      <div className={styles.scroller}>
        <section className={`${game.card} ${game.cardTone_platinum} ${styles.card}`}>
          <div className={game.metallicSheen} aria-hidden="true" />
          <div className={game.lightSweep} aria-hidden="true" />
          <div className={game.chromeTopRail} aria-hidden="true" />
          <div className={game.header}>
            <div className={`${game.emblemPlate} ${game.emblemPlate_platinum}`}>
              <img src="/images/diamond.webp" width="48" height="48" alt="" />
            </div>
            <div className={game.headerText}>
              <span className={game.modeTag}>Smarter.Poker</span>
              <h2 className={game.headline} id="survey-title">Survey Complete!</h2>
            </div>
          </div>
          <div className={`${game.gaugeRow} ${styles.gauge}`}>
            <div className={`${game.ringWrap} ${game.ringWrap_platinum}`}>
              <svg viewBox="0 0 112 112" className={game.ringSvg} aria-hidden="true">
                <circle className={`${game.ringProgress} ${game.ringTone_platinum}`}
                  cx="56" cy="56" r="46" stroke="var(--sd-ice)" />
              </svg>
              <div className={game.ringCenter}>
                <span className={game.scoreBig}>100%</span>
                <span className={game.scoreDenom}>Complete</span>
              </div>
            </div>
            <div className={`${game.statGrid} ${styles.stats}`}>
              <div className={game.statPlate}>
                <span className={game.statLabel}>Time Taken</span>
                <strong className={game.statValue}>{time}</strong>
              </div>
              <div className={game.statPlate}>
                <span className={game.statLabel}>Diamonds</span>
                <strong ref={origin} className={`${game.statValue} ${game.statTone_green} ${styles.amount}`}>+{amount}</strong>
              </div>
              <div className={game.statPlate}>
                <span className={game.statLabel}>{questionCount ? 'Questions' : 'Quality Check'}</span>
                <strong className={game.statValue}>{questionCount || 'Passed'}</strong>
              </div>
              <div className={game.statPlate}>
                <span className={game.statLabel}>Wallet</span>
                <strong className={game.statValue}>Credited</strong>
              </div>
            </div>
          </div>
          <p className={`${game.subtitleNote} ${styles.thanks}`}>Thanks For Helping Us Improve Smarter.Poker!</p>
          <div className={game.actions}>
            <button className="sd-button sd-primary" type="button" onClick={dismiss}>Continue</button>
          </div>
          <div className={game.chromeBottomRail} aria-hidden="true" />
        </section>
      </div>
      <canvas ref={confetti} className={styles.confetti} aria-hidden="true" />
      <div ref={trail} aria-hidden="true" className={styles.trail}>
        <strong>+{amount}</strong>
        {Array.from({ length: 8 }, (_, i) => <img key={i} src="/images/diamond.webp" alt="" />)}
      </div>
      <div className={styles.toast} role="status">{amount} Diamonds Added To Your Wallet</div>
    </dialog>
  );
}

export default function SurveyCelebration({ result, soundEnabled, questionCount }) {
  const [dismissed, setDismissed] = useState(false);
  const heading = useRef(null);
  const fresh = result?.paid === true && result.passed === true && !result.rewardPending &&
    !result.alreadyPaid && Number.isSafeInteger(result.diamondsAwarded) && result.diamondsAwarded > 0;
  const amount = fresh ? result.diamondsAwarded : result?.creditedDiamonds;
  const label = Number.isSafeInteger(amount) && amount > 0 ? amount.toLocaleString('en-US') : null;
  const time = duration(result?.totalSeconds);
  useEffect(() => {
    if (dismissed) heading.current?.focus();
  }, [dismissed]);
  if (!result?.paid || !result.passed || result.rewardPending) return null;
  return (
    <>
      <h1 ref={heading} tabIndex={-1} className={game.headline}>Survey Complete</h1>
      <p className={styles.receipt}>
        {label ? `${label} Diamonds` : 'Reward'} {fresh ? 'Credited' : 'Previously Credited'} · Time Taken {time}
      </p>
      {fresh && !dismissed && (
        <RewardDialog amount={label} time={time} questionCount={questionCount}
          soundEnabled={soundEnabled} onDismiss={() => setDismissed(true)} />
      )}
    </>
  );
}
