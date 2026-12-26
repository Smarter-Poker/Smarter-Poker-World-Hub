import { FIRST_STOPS } from '../../lib/firstStops.mjs';
import styles from './FirstStopCards.module.css';

/** Either welcome card without its artwork: the same words, buttons and order. */
export default function PlainStopsCard({ testId, title, subtitle = null, claim = null, stopsTitle = null, skip, close, onStop, onSkip, onClose, busy = false }) {
    return (
        <main className={`${styles.page} ${styles.plainPage}`} data-testid={testId} data-plain="">
            <section className={styles.plain} role="dialog" tabIndex={-1} data-first-stop-card="" aria-modal="true" aria-labelledby="plain-card-title">
                <button type="button" className={styles.plainClose} onClick={onClose} disabled={busy} data-welcome="close">{close}</button>
                <h1 id="plain-card-title">{title}</h1>
                {subtitle && <p>{subtitle}</p>}
                {claim && (
                    <>
                        <button type="button" className={styles.plainClaim} onClick={claim.onClick} disabled={busy} data-welcome="claim">{claim.label}</button>
                        <p>{claim.note}</p>
                    </>
                )}
                {stopsTitle && <h2>{stopsTitle}</h2>}
                {FIRST_STOPS.map((stop) => (
                    <button key={stop.id} type="button" className={styles.plainStop} onClick={() => onStop?.(stop)} disabled={busy} data-welcome={stop.id}>
                        <strong>{stop.title}</strong>
                        <span>{stop.line}</span>
                    </button>
                ))}
                <button type="button" className={styles.plainSkip} onClick={onSkip} disabled={busy} data-welcome="skip">{skip}</button>
            </section>
        </main>
    );
}
