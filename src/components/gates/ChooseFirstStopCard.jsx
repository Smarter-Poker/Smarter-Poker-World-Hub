import { FIRST_STOPS, FIRST_STOP_COPY } from '../../lib/firstStops.mjs';
import PlainStopsCard from './PlainStopsCard';
import { useCardArtMissing, useCardDialog } from './useCardArt';
import styles from './FirstStopCards.module.css';

/*
 * CHOOSE YOUR FIRST STOP - the second card, shown after Claim 500 Free Diamonds
 * has been verified or skipped (Dan, 2026-12-25). 1:1 with the owner's artwork,
 * which floats over a dimmed page. Presentation only.
 */
export const FIRST_STOP_ART = '/images/onboarding/choose-first-stop.webp';

const ZONES = Object.freeze({
    close: [83.6, 17, 12.6, 7.1],
    'kings-club': [14, 32, 72, 14.2],
    training: [14, 48.4, 72, 13.3],
    'poker-near-me': [14, 63.7, 72, 12.8],
    skip: [32, 91.2, 36, 3.6],
});
const box = ([left, top, width, height]) => ({ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` });

export default function ChooseFirstStopCard({ onStop, onSkip, onClose, busy = false, backdropArt = null }) {
    const words = FIRST_STOP_COPY;
    const plain = useCardArtMissing(FIRST_STOP_ART);
    useCardDialog(busy ? null : onClose);
    if (plain) {
        return <PlainStopsCard testId="choose-first-stop-card" title={words.title} skip={words.skip} close={words.close} onStop={onStop} onSkip={onSkip} onClose={onClose} busy={busy} />;
    }
    return (
        <main className={styles.page} data-testid="choose-first-stop-card">
            {backdropArt ? <div className={styles.backdrop} style={{ backgroundImage: `url(${backdropArt})` }} aria-hidden="true" /> : null}
            <div className={styles.dim} aria-hidden="true" />
            <div className={styles.stage} role="dialog" tabIndex={-1} data-first-stop-card="" aria-modal="true" aria-labelledby="first-stop-title">
                <div className={styles.rim} style={{ left: '9.5%', top: '19.5%', width: '81%', height: '60.5%', borderRadius: '6% / 4%' }} aria-hidden="true" />
                <img className={styles.art} src={FIRST_STOP_ART} alt="" draggable={false} />
                <h1 id="first-stop-title" className={styles.srOnly}>{words.title}</h1>
                <button type="button" className={`${styles.hot} ${styles.round}`} style={box(ZONES.close)} onClick={onClose} disabled={busy} data-welcome="close">{words.close}</button>
                {FIRST_STOPS.map((stop) => (
                    <button key={stop.id} type="button" className={styles.hot} style={box(ZONES[stop.id])} onClick={() => onStop?.(stop)} disabled={busy} data-welcome={stop.id}>
                        {stop.title}. {stop.line}
                    </button>
                ))}
                <button type="button" className={styles.hot} style={box(ZONES.skip)} onClick={onSkip} disabled={busy} data-welcome="skip">{words.skip}</button>
            </div>
        </main>
    );
}
