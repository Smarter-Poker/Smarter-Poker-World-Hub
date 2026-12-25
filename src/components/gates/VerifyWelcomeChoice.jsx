import { VipMasthead } from '../vip/VipKit';
import { VIP_SIGNUP_PROMO, VIP_SIGNUP_PROMO_COPY } from '../../lib/store/vipSignupPromo.mjs';
import { isDecemberSignup } from '../../lib/decemberSignupChips.mjs';
import styles from './VerifyWelcomeChoice.module.css';

/*
 * THE PICK-ONE WELCOME STEP (Dan, 2026-12-14).
 *
 *   "make sure you can skip the billing set up in the verify your phone number
 *    set up. it should be a pick one option. Sign up for vip for one dollar and
 *    get 25 chips 500 diamonds and 1 month vip, or just verify your phone only,
 *    don't sign up and just get one month vip, or skip all together."
 *
 * Three whole-card choices on #SmarterDesign (crown at the top, one-line
 * title, chrome rims, cobalt for the paid offer, Title Case live lettering).
 * Presentation only: the page decides what each choice does, and the server
 * decides again what is paid (verify-otp pays the 500 phone Diamonds and no
 * VIP since Dan's 2026-12-17 ruling; the Stripe webhook pays the $1 signup's
 * own 500 Diamonds and 25 chips).
 *
 * `introState` is the account's monthly price answer from vipIntroPrompt.mjs:
 * 'intro' or 'verify' show the $1 offer; 'regular' (not eligible, or not
 * known yet) shows the regular price and promises no Diamonds or chips.
 *
 * `decemberChips` (an account made Dec 23 to 31, 2026): verifying the phone alone
 * also pays 25 free chips, and the $1 signup pays another 25 (Dan, 2026-12-23).
 * Until 2026-12-24 this screen told those players the phone pays "No VIP Or
 * Chips", so a new player who read it had no reason to verify and got nothing.
 */

const P = VIP_SIGNUP_PROMO;

export function welcomeChoiceCopy(introState, decemberChips = false) {
    const dollar = introState === 'intro' || introState === 'verify';
    return {
        title: 'Pick Your Welcome',
        lead: 'Choose One Way To Start.',
        vip: dollar
            ? {
                title: VIP_SIGNUP_PROMO_COPY.offerTitle,
                line: `1 Month Of VIP, ${P.diamonds} Diamonds And ${decemberChips ? 'Another ' : ''}${P.chips} Chips`,
                note: `Card Needed. Then $20/Month, Cancel Anytime. Available Once Per Account With A Verified Phone.`,
            }
            : {
                title: 'Join VIP',
                line: '$20/Month, Cancel Anytime',
                note: `The $1 First Month With ${P.diamonds} Diamonds And ${P.chips} Chips Is Available Once Per Account For First-Time VIP Card Subscribers.`,
            },
        phone: {
            title: 'Verify Phone Only',
            line: decemberChips ? `${P.chips} Free Chips And ${P.phoneDiamonds} Diamonds` : `${P.phoneDiamonds} Free Diamonds`,
            note: decemberChips
                ? 'No Card Needed. Once Per Account. Your Chips Go To Your KINGS CLUB Wallet.'
                : 'No Card Needed. Once Per Account. No VIP Or Chips.',
        },
        skip: {
            title: 'Skip For Now',
            line: 'No Offer Today',
            note: 'You Can Come Back From The Hub Menu.',
        },
    };
}

function Choice({ kind, words, onPick, disabled, primary = false }) {
    return (
        <button
            type="button"
            className={`${styles.choice} ${primary ? styles.primary : ''}`}
            onClick={onPick}
            disabled={disabled}
            data-welcome-choice={kind}
        >
            <span className={styles.choiceTitle}>{words.title}</span>
            <span className={styles.choiceLine}>{words.line}</span>
            <span className={styles.choiceNote}>{words.note}</span>
        </button>
    );
}

export default function VerifyWelcomeChoice({ introState = 'regular', onChooseVip, onChoosePhone, onSkip, busy = false, signedUpAt = null }) {
    const words = welcomeChoiceCopy(introState, isDecemberSignup(signedUpAt));
    return (
        <main className={styles.page}>
            <div className={styles.stack}>
                <VipMasthead title={words.title} titleId="welcome-choice-title" />
                <section className={styles.panel} aria-labelledby="welcome-choice-title">
                    <p className={styles.lead}>{words.lead}</p>
                    <div className={styles.choices}>
                        <Choice kind="vip" words={words.vip} onPick={onChooseVip} disabled={busy} primary />
                        <Choice kind="phone" words={words.phone} onPick={onChoosePhone} disabled={busy} />
                        <Choice kind="skip" words={words.skip} onPick={onSkip} disabled={busy} />
                    </div>
                </section>
            </div>
        </main>
    );
}
