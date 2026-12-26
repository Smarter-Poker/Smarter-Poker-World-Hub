import { VIP_SIGNUP_PROMO, VIP_SIGNUP_PROMO_COPY } from '../../lib/store/vipSignupPromo.mjs';
import { DECEMBER_SIGNUP_CHIPS, isDecemberSignup } from '../../lib/decemberSignupChips.mjs';
import styles from './VerifyWelcomeChoice.module.css';

/*
 * THE PICK-ONE WELCOME STEP - True 1:1 Clone of the approved artwork.
 *
 * Keeps the artwork's typography, colors, 3D diamond, poker chips, gold corner
 * brackets, glass cards, buttons, and bottom skip pill untouched, except the
 * phone card's reward line and its note, which are live text (see below).
 *
 * Precision-aligned transparent interactive buttons + exact perspective-clipped
 * GPU-accelerated shimmer (`shimmerSweep`) and ambient cyan glow (`auraPulse`)
 * sit directly over the artwork. Dynamic destination pills override only when
 * `destinationLabel` differs from the default "Your Club Arena Table".
 */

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
                note: 'Card Needed. Then $20/Mo, Cancel Anytime. Once Per Verified Phone.',
            }
            : {
                badge: 'VIP EXCLUSIVE',
                title: 'Join VIP',
                line: '$20/Mo, Cancel Anytime',
                cta: 'JOIN VIP',
                note: 'Card Needed. Cancel Anytime. Once Per Verified Phone.',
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
    onSkip,
    busy = false,
    signedUpAt = null,
    destinationLabel = null,
}) {
    const words = welcomeChoiceCopy(introState, isDecemberSignup(signedUpAt));
    const waitingDest = destinationLabel || DEFAULT_DEST;
    const hasCustomDest = Boolean(destinationLabel && destinationLabel !== DEFAULT_DEST);

    return (
        <main className={styles.page} data-testid="pick-your-welcome-overlay">
            <div className={styles.stage} role="region" aria-labelledby="welcome-choice-title">
                <h1 id="welcome-choice-title" className={styles.srOnly}>
                    {words.eyebrow} - {words.title}
                </h1>

                {/* 1. Top Status Pill - untouched 1:1 artwork by default, dynamic override when custom destination */}
                {hasCustomDest ? (
                    <div className={styles.statusPillOverride} role="status" aria-live="polite" data-testid="welcome-status-pill">
                        <span className={styles.statusPrefix}>Waiting Next:</span>{' '}
                        <span className={styles.statusDest}>{waitingDest}</span>
                    </div>
                ) : (
                    <div className={styles.srOnly} role="status" aria-live="polite" data-testid="welcome-status-pill">
                        Waiting Next: {waitingDest}
                    </div>
                )}

                {/* Live ambient breathing cyan backlight around the 3D diamond & VIP frame */}
                <div className={styles.vipAura} aria-hidden="true" />

                {/* 2. Card 1 - Perspective-clipped VIP Hero Card (clickable + live diagonal shimmer) */}
                <button
                    type="button"
                    className={styles.vipCardZone}
                    onClick={onChooseVip}
                    disabled={busy}
                    data-welcome-choice="vip"
                    aria-label={`${words.vip.title} - ${words.vip.line} - ${words.vip.cta}`}
                >
                    <span className={styles.srOnly}>
                        {words.vip.badge} {words.vip.title} {words.vip.line} {words.vip.cta} {words.vip.note}
                    </span>
                </button>

                {/* Dedicated precision shimmer & hover rim directly over CLAIM VIP OFFER button */}
                <div className={styles.vipCtaShimmer} aria-hidden="true" />

                {/* 3. Card 2 - Perspective-clipped Verify Phone Only Card (clickable + live button shimmer) */}
                <button
                    type="button"
                    className={styles.phoneCardZone}
                    onClick={onChoosePhone}
                    disabled={busy}
                    data-welcome-choice="phone"
                    aria-label={`${words.phone.title} - ${words.phone.line} - ${words.phone.cta}`}
                >
                    <span className={styles.srOnly}>
                        {words.phone.title} {words.phone.line} {words.phone.cta} {words.phone.note}
                    </span>
                </button>

                {/* The two money lines are live text, never art: what is paid changes, a picture does not. */}
                <p className={styles.phoneLine} aria-hidden="true" data-phone-reward="">{words.phone.line}</p>
                <p className={styles.phoneNote} aria-hidden="true">{words.phone.note}</p>

                {/* Dedicated precision shimmer directly over VERIFY & CLAIM button */}
                <div className={styles.phoneCtaShimmer} aria-hidden="true" />

                {/* 4. Bottom Skip Pill - 1:1 over Skip For Now • No Offer Today */}
                <button
                    type="button"
                    className={styles.skipZone}
                    onClick={onSkip}
                    disabled={busy}
                    data-welcome-choice="skip"
                    aria-label={words.skip.label}
                >
                    <span className={styles.srOnly}>{words.skip.label}</span>
                </button>
            </div>
        </main>
    );
}
