import { useEffect, useRef } from 'react';
import { Check, Gem, Unlock } from 'lucide-react';
import styles from './CapHitPopup.module.css';

// Diamond counts read like every other store number: 1,000, not 1000.
function formatCount(value) {
  const n = Number(value);
  return (Number.isFinite(n) ? n : 0).toLocaleString('en-US');
}

export default function CapHitPopup({ open, onClose, data }) {
  const closeButtonRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || !data) return undefined;
    const previouslyFocused = document.activeElement;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    closeButtonRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function' && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [open, data]);

  if (!open || !data) return null;

  const sent = data.amount_sent_24h;
  const cap = data.amount_cap_24h;
  const showMeter = typeof sent === 'number' && typeof cap === 'number';
  const meterMax = showMeter ? Math.max(1, cap) : 1;
  const meterNow = showMeter ? Math.max(0, Math.min(sent, Math.max(0, cap))) : 0;
  const usedPercent = showMeter ? (cap > 0 ? Math.min(100, (sent / cap) * 100) : 100) : 0;

  return (
    <div className={styles.backdrop} onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="cap-hit-popup-title">
      <div className={styles.panel} onClick={(e) => e.stopPropagation()}>
        <h2 id="cap-hit-popup-title" className={styles.title}>{data.title}</h2>
        <p className={styles.message}>{data.popup_message}</p>
        <p className={styles.explanation}>{data.popup_explanation}</p>
        {data.next_send_message && (
          <p className={styles.note}>
            <Check size={15} className={styles.noteIcon} aria-hidden="true" /> {data.next_send_message}
          </p>
        )}
        {data.limits_lift_message && (
          <p className={styles.note}>
            <Unlock size={15} className={styles.noteIcon} aria-hidden="true" /> {data.limits_lift_message}
          </p>
        )}
        {showMeter && (
          <div className={styles.meter}>
            <div className={styles.meterLabel}>
              {formatCount(sent)} / {formatCount(cap)} <Gem size={13} aria-hidden="true" /> Used Today
            </div>
            <div
              className={styles.meterWell}
              role="meter"
              aria-label="Diamonds Sent Today"
              aria-valuemin={0}
              aria-valuemax={meterMax}
              aria-valuenow={meterNow}
            >
              <span className={styles.meterFill} style={{ width: `${usedPercent}%` }} />
            </div>
          </div>
        )}
        <button ref={closeButtonRef} type="button" onClick={onClose} className={styles.button} data-focus-custom="">
          Got It
        </button>
      </div>
    </div>
  );
}
