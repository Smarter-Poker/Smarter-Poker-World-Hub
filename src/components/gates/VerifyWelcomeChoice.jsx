import { VIP_SIGNUP_PROMO, VIP_SIGNUP_PROMO_COPY } from '../../lib/store/vipSignupPromo.mjs';
import { DECEMBER_SIGNUP_CHIPS, isDecemberSignup } from '../../lib/decemberSignupChips.mjs';
import styles from './VerifyWelcomeChoice.module.css';

// Keep the approved masthead. Offer terms and actions are live so the
// rewards can change with this account's signup date and paid eligibility.
const P = VIP_SIGNUP_PROMO;
const DEFAULT_DEST = 'Your Club Arena Table';

export function welcomeChoiceCopy(introState, decemberChips = false) {
    const dollar = introState === 'intro' || introState === 'verify';
    return {
        title: 'Pick Your Welcome',
        eyebrow: 'SMARTER.POKER',
        vip: dollar
            ? {
                badge: 'VIP EXCLUSIVE',
                title: VIP_SIGNUP_PROMO_COPY.offerTitle,
                line: `1 Month Of VIP, ${P.chips} Chips & ${P.diamonds} Diamonds`,
                cta: 'CLAIM VIP OFFER',
                note: 'Card Needed. Then $20/Mo, Cancel Anytime After The First 10 Days Of Activation. Once Per Account.',
            }
            : {
                badge: 'VIP EXCLUSIVE',
                title: 'Join VIP',
                line: '$20/Mo, Cancel Anytime After The First 10 Days Of Activation',
                cta: 'JOIN VIP',
                note: 'Card Needed. Cancel Anytime After The First 10 Days Of Activation. Once Per Account.',
            },
        phone: {
            title: 'Verify Phone Only',
            // What the phone pays THIS player. The art printed "10 Free Chips",
            // which is what the INVITER earns (Club Arena, midway_referral_pay).
            line: decemberChips ? `${DECEMBER_SIGNUP_CHIPS} Free Chips & ${P.phoneDiamonds} Diamonds` : `${P.phoneDiamonds} Free Diamonds`,
            cta: 'VERIFY & CLAIM',
            note: `No Card Needed. Once Per Account.${decemberChips ? ' Chips Go To KINGS CLUB Wallet.' : ''}`,
        },
        skip: {
            title: 'Skip For Now',
            line: 'No Offer Today',
            label: 'Skip For Now \u2022 No Offer Today',
        },
    };
}

export default function VerifyWelcomeChoice({
    introState = 'intro',
    onChooseVip,
    onChoosePhone,
    onChooseBoth,
    onSkip,
    busy = false,
    signedUpAt = null,
    destinationLabel = null,
}) {
    const chips = isDecemberSignup(signedUpAt);
    const words = welcomeChoiceCopy(introState, chips);
    const waitingDest = destinationLabel || DEFAULT_DEST;
    const hasCustomDest = waitingDest !== DEFAULT_DEST;
    const both = onChooseBoth && chips && (introState === 'intro' || introState === 'verify');

    return (
        <main className={styles.page} data-testid="pick-your-welcome-overlay">
            <div className={styles.stage} role="region" aria-labelledby="welcome-choice-title">
                <header className={styles.masthead}>
                    <h1 id="welcome-choice-title" className={styles.srOnly}>
                        {words.eyebrow} - {words.title}
                    </h1>
                    <div role="status" aria-live="polite" data-testid="welcome-status-pill"
                        className={hasCustomDest ? styles.statusPillOverride : styles.srOnly}>
                        Waiting Next: {waitingDest}
                    </div>
                </header>
                <div className={styles.cards}>
                    <button type="button" className={styles.card} onClick={onChooseVip} disabled={busy} data-welcome-choice="vip">
                        <span className={styles.art} aria-hidden="true" />
                        <strong>{words.vip.title}</strong>
                        <span className={styles.reward}>{words.vip.line}</span>
                        <p>{words.vip.note}</p>
                        <span className={styles.action}>{words.vip.cta}</span>
                    </button>
                    <button type="button" className={styles.card} onClick={onChoosePhone} disabled={busy} data-welcome-choice="phone">
                        <span className={styles.art} aria-hidden="true" />
                        <strong>{words.phone.title}</strong>
                        <span className={styles.reward} data-phone-reward="">{words.phone.line}</span>
                        <p>{words.phone.note}</p>
                        <span className={styles.action}>{words.phone.cta}</span>
                    </button>
                    {both && (
                        <button type="button" className={styles.card} onClick={onChooseBoth} disabled={busy} data-welcome-choice="both">
                            <span className={styles.art} aria-hidden="true" />
                            <strong>Both</strong>
                            <span className={styles.reward}>{P.chips + DECEMBER_SIGNUP_CHIPS} Promo Chips &amp; {(P.diamonds + P.phoneDiamonds).toLocaleString('en-US')} Diamonds</span>
                            <p>Verify Your Phone + Join VIP For $1. Then $20/Month. Cancel Anytime After The First 10 Days Of Activation.</p>
                            <span className={styles.action}>Claim Both</span>
                        </button>
                    )}
                </div>
                <button type="button" className={styles.skipZone} onClick={onSkip} disabled={busy} data-welcome-choice="skip">
                    {words.skip.label}
                </button>
            </div>
        </main>
    );
}
