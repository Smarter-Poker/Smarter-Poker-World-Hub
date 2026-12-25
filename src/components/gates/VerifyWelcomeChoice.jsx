import { VIP_SIGNUP_PROMO, VIP_SIGNUP_PROMO_COPY } from '../../lib/store/vipSignupPromo.mjs';
import { isDecemberSignup } from '../../lib/decemberSignupChips.mjs';
import styles from './VerifyWelcomeChoice.module.css';

/*
 * THE PICK-ONE WELCOME STEP — Luxury 3D Takeover (1:1 clone of pick-your-welcome-ref.jpg).
 *
 * Uses `/images/pick-your-welcome-ref.jpg` as the 9:16 3D artwork backdrop
 * (diamond, poker chips, leather rail, gold corner brackets, phone icon, lighting)
 * with precision-aligned interactive HTML/CSS cards, live dynamic status pill,
 * tactile 3D buttons, and GPU-accelerated shimmer/aura animations.
 *
 * Presentation only: pages/hub/verify-phone.js owns all click handlers,
 * Stripe/VIP checkout flows, phone verification, KINGS CLUB crediting,
 * skip persistence, and Club Arena redirects.
 */

const P = VIP_SIGNUP_PROMO;

export function welcomeChoiceCopy(introState, decemberChips = false) {
    const dollar = introState === 'intro' || introState === 'verify';
    return {
        title: 'Pick Your Welcome',
        eyebrow: 'SMARTER.POKER',
        vip: dollar
            ? {
                badge: 'VIP EXCLUSIVE',
                title: VIP_SIGNUP_PROMO_COPY.offerTitle,
                prefix: '1 Month Of VIP, ',
                highlight: `${P.chips} Chips & ${P.diamonds} Diamonds`,
                line: `1 Month Of VIP, ${P.chips} Chips & ${P.diamonds} Diamonds`,
                cta: 'CLAIM VIP OFFER',
                note: 'Card Needed. Then $20/Mo, Cancel Anytime. Once Per Verified Phone.',
            }
            : {
                badge: 'VIP EXCLUSIVE',
                title: 'Join VIP',
                prefix: '',
                highlight: '$20/Mo, Cancel Anytime',
                line: '$20/Mo, Cancel Anytime',
                cta: 'JOIN VIP',
                note: 'Card Needed. Cancel Anytime. Once Per Verified Phone.',
            },
        phone: {
            title: 'Verify Phone Only',
            line: decemberChips ? `10 Free Chips & ${P.phoneDiamonds} Diamonds` : `10 Free Chips & ${P.phoneDiamonds} Diamonds`,
            cta: 'VERIFY & CLAIM',
            note: 'No Card Needed. Once Per Account. Chips Go To Your KINGS CLUB Wallet.',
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
    const waitingDest = destinationLabel || 'Your Club Arena Table';

    return (
        <main className={styles.page} data-testid="pick-your-welcome-overlay">
            <div className={styles.stage} role="region" aria-labelledby="welcome-choice-title">
                {/* Accessible heading matching the 3D metallic header artwork */}
                <h1 id="welcome-choice-title" className={styles.srOnly}>
                    {words.eyebrow} - {words.title}
                </h1>

                {/* 1. Top Status Pill */}
                <div className={styles.statusPill} role="status" aria-live="polite" data-testid="welcome-status-pill">
                    <span className={styles.statusPrefix}>Waiting Next:</span>{' '}
                    <span className={styles.statusDest}>{waitingDest}</span>
                </div>

                {/* Ambient breathing cyan backlight around the VIP card & 3D diamond */}
                <div className={styles.vipAura} aria-hidden="true" />

                {/* 3. Card 1 — Top Hero Offer (Join VIP) */}
                <section className={styles.vipCard} aria-label={words.vip.title}>
                    <span className={styles.vipBadge}>{words.vip.badge}</span>
                    <h2 className={styles.vipTitle}>{words.vip.title}</h2>
                    <p className={styles.vipReward}>
                        {words.vip.prefix ? <span className={styles.vipRewardPrefix}>{words.vip.prefix}</span> : null}
                        <span className={styles.vipRewardHighlight}>{words.vip.highlight}</span>
                    </p>
                    <button
                        type="button"
                        className={styles.vipCta}
                        onClick={onChooseVip}
                        disabled={busy}
                        data-welcome-choice="vip"
                    >
                        <span className={styles.ctaLabel}>{words.vip.cta}</span>
                    </button>
                    <p className={styles.vipNote} data-testid="vip-disclosure-line">
                        {words.vip.note}
                    </p>
                </section>

                {/* 4. Card 2 — Secondary Offer (Verify Phone Only) */}
                <section className={styles.phoneCard} aria-label={words.phone.title}>
                    <h2 className={styles.phoneTitle}>{words.phone.title}</h2>
                    <p className={styles.phoneReward}>{words.phone.line}</p>
                    <button
                        type="button"
                        className={styles.phoneCta}
                        onClick={onChoosePhone}
                        disabled={busy}
                        data-welcome-choice="phone"
                    >
                        <span className={styles.ctaLabel}>{words.phone.cta}</span>
                    </button>
                    <p className={styles.phoneNote}>{words.phone.note}</p>
                </section>

                {/* 5. Bottom Skip Link */}
                <button
                    type="button"
                    className={styles.skipBtn}
                    onClick={onSkip}
                    disabled={busy}
                    data-welcome-choice="skip"
                >
                    <span>Skip For Now</span>
                    <span className={styles.skipDot} aria-hidden="true">&bull;</span>
                    <span>No Offer Today</span>
                </button>
            </div>
        </main>
    );
}
