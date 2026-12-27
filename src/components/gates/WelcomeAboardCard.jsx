import { FIRST_STOPS, WELCOME_ABOARD_COPY } from '../../lib/firstStops.mjs';
import { isDecemberSignup } from '../../lib/decemberSignupChips.mjs';
import PlainStopsCard from './PlainStopsCard';
import { useCardArtMissing, useCardDialog } from './useCardArt';
import styles from './FirstStopCards.module.css';

/*
 * WELCOME ABOARD - the first card a new player with no referral code is shown,
 * after the opening and the tutorial (Dan, 2026-12-25). 1:1 with the owner's
 * artwork: the art is the face, and each control is a real button laid over
 * its drawn counterpart, so nothing is redrawn and nothing drifts.
 *
 * Presentation only. pages/hub/welcome.js owns where every button goes.
 */
export const WELCOME_ABOARD_ART = '/images/onboarding/welcome-aboard-v2.webp';

// Percent of the 9:16 stage: left, top, width, height.
const ZONES = Object.freeze({
    close: [85.5, 2.6, 10.5, 5.8],
    claim: [21.8, 41.1, 56.6, 5.5],
    'kings-club': [21, 61.5, 58, 8],
    training: [20, 70.6, 60, 7.8],
    'poker-near-me': [19.3, 79, 61.4, 8.9],
    skip: [32, 91.8, 36, 3.8],
});
const box = ([left, top, width, height]) => ({ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` });

export default function WelcomeAboardCard({ onClaim, onStop, onSkip, onClose, busy = false, signedUpAt = null }) {
    const words = WELCOME_ABOARD_COPY;
    const plain = useCardArtMissing(WELCOME_ABOARD_ART);
    useCardDialog(busy ? null : onClose);
    // A December 23 to 31 signup also earns 25 chips with the same phone step.
    const claimNote = isDecemberSignup(signedUpAt) ? words.claimNoteDecember : words.claimNote;
    if (plain) {
        return (
            <PlainStopsCard testId="welcome-aboard-card" title={words.title} subtitle={words.subtitle} stopsTitle={words.stopsTitle}
                claim={{ label: words.claim, note: claimNote, onClick: onClaim }} skip={words.skip} close={words.close}
                onStop={onStop} onSkip={onSkip} onClose={onClose} busy={busy} />
        );
    }
    return (
        <main className={styles.page} data-testid="welcome-aboard-card">
            <div className={styles.backdrop} style={{ backgroundImage: `url(${WELCOME_ABOARD_ART})` }} aria-hidden="true" />
            <div className={`${styles.stage} ${styles.stageSoft}`} role="dialog" tabIndex={-1} data-first-stop-card="" aria-modal="true" aria-labelledby="welcome-aboard-title">
                <img className={styles.art} src={WELCOME_ABOARD_ART} alt="" draggable={false} />
                <h1 id="welcome-aboard-title" className={styles.srOnly}>{words.title}. {words.subtitle}</h1>
                <div className={styles.aura} style={{ left: '34%', top: '26.5%', width: '32%', height: '11%' }} aria-hidden="true" />
                <div className={styles.rim} style={{ left: '18.5%', top: '32.5%', width: '63%', height: '18.5%' }} aria-hidden="true" />
                <button type="button" className={`${styles.hot} ${styles.round}`} style={box(ZONES.close)} onClick={onClose} disabled={busy} data-welcome="close">{words.close}</button>
                <h2 className={styles.srOnly}>{words.bonusTitle}</h2>
                <button type="button" className={`${styles.hot} ${styles.gold} ${styles.shimmer}`} style={box(ZONES.claim)} onClick={onClaim} disabled={busy} data-welcome="claim">{words.claim}</button>
                <p className={styles.claimNote}>{claimNote}</p>
                <h2 className={styles.srOnly}>{words.stopsTitle}</h2>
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
