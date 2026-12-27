import { useEffect, useRef, useState } from 'react';
import { synthAudio } from '../../lib/SynthAudioEngine';
import { ArrowRight, Check, Clock3, ListChecks } from 'lucide-react';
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
  // A fan of eight gems leads the amount into the wallet. Sample a quadratic
  // path so the trail curves smoothly, even on narrow phones.
  const flights = Array.from(trail.children, (piece, index) => {
    const amount = index === 0;
    const spread = Math.min(x, 148);
    const arc = amount ? 0 : (index % 2 ? -1 : 1) * spread * (.47 + index * .09);
    const frames = Array.from({ length: 31 }, (_, step) => {
      const t = step / 30;
      const left = x + (endX - x) * t * t + 2 * arc * t * (1 - t);
      const top = y + (endY - y) * t;
      const scale = .55 + .65 * Math.sin(Math.PI * t) - .22 * t;
      const tilt = amount ? 0 : 24 * Math.sin(2 * Math.PI * t) * Math.sign(arc);
      return { transform: place(left, top) + ' scale(' + scale + ') rotate(' + tilt + 'deg)',
        opacity: Math.min(1, t * 8, (1 - t) * 18) };
    });
    return piece.animate(frames, {
      duration: 1350, delay: amount ? 2200 : 900 + index * 135, easing: 'cubic-bezier(.19,.56,.66,1)',
    });
  });
  const glow = wallet.animate([
    { filter: 'none' },
    { filter: 'brightness(1.9) drop-shadow(0 0 10px #86daff)', offset: .23 },
    { filter: 'brightness(1.25) drop-shadow(0 0 5px #45adff)', offset: .5 },
    { filter: 'brightness(2) drop-shadow(0 0 14px #86daff)', offset: .78 },
    { filter: 'none' },
  ], { duration: 1750, delay: 2140 });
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
        const sparks = { particleCount: 52, spread: 62, startVelocity: 30, scalar: .79,
          colors: ['#86daff', '#45adff', '#f4f7fb', '#abd1ea'], disableForReducedMotion: true };
        return Promise.all([burst({ ...sparks, angle: 66, origin: { x: .04, y: .53 } }),
          burst({ ...sparks, angle: 114, origin: { x: .96, y: .53 } })]);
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
        <section className={styles.card}>
          <div className={styles.scene} aria-hidden="true">
            <img src="/images/micro-tasks/diamond-tiered-podium.webp" fetchPriority="high" alt="" />
            <i /><i /><i />
          </div>
          <div className={styles.body}>
            <h2 className={styles.title} id="survey-title">Survey Complete!</h2>
            <strong ref={origin} className={styles.amount}>+{amount}</strong>
            <div className={styles.unit}>Diamonds</div>
            <div className={styles.paid}><Check size={17} strokeWidth={3} aria-hidden="true" /> Wallet Credited</div>
            <div className={styles.stats}>
              <span><ListChecks size={19} aria-hidden="true" />{questionCount ? questionCount + ' Questions' : 'Quality Check Passed'}</span>
              <span><Clock3 size={17} aria-hidden="true" />{time}</span>
            </div>
            <button className="sd-button sd-primary" type="button" onClick={dismiss}>
              Continue <ArrowRight size={19} aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
      <canvas ref={confetti} className={styles.confetti} aria-hidden="true" />
      <div ref={trail} data-survey-flight="" aria-hidden="true" className={styles.trail}>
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
      <section className={styles.receipt}>
        <h1 ref={heading} tabIndex={-1}>Survey Complete</h1>
        <p>{label ? `${label} Diamonds` : 'Reward'} {fresh ? 'Credited' : 'Previously Credited'}</p>
        <span>Time Taken {time}</span>
      </section>
      {fresh && !dismissed && (
        <RewardDialog amount={label} time={time} questionCount={questionCount}
          soundEnabled={soundEnabled} onDismiss={() => setDismissed(true)} />
      )}
    </>
  );
}
