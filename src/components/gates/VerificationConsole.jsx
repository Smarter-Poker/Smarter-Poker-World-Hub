import Link from 'next/link';
import styles from './VerificationConsole.module.css';

const DEFAULT_COUNTRY_CODES = [
    { code: '+1', label: 'US / Canada (+1)', short: '+1' },
    { code: '+44', label: 'United Kingdom (+44)', short: '+44' },
    { code: '+61', label: 'Australia (+61)', short: '+61' },
    { code: '+49', label: 'Germany (+49)', short: '+49' },
    { code: '+33', label: 'France (+33)', short: '+33' },
    { code: '+55', label: 'Brazil (+55)', short: '+55' },
    { code: '+52', label: 'Mexico (+52)', short: '+52' },
    { code: '+91', label: 'India (+91)', short: '+91' },
    { code: '+63', label: 'Philippines (+63)', short: '+63' },
    { code: 'other', label: 'Other (+)', short: 'Other' },
];

const CHANNEL_LABELS = {
    sms: 'SMS Text',
    call: 'Phone Call',
    whatsapp: 'WhatsApp',
};

/** The owner's artwork is the complete surface. Transparent semantic controls
 * occupy its measured input, plate, close and link faces at the native ratio. */
export default function VerificationConsole({ checking, alreadyVerified, stage, busy, error,
    phone, digits, code, codeRef, cooldown, formatPhone, onPhoneChange, onCodeChange,
    sendCode, sendViaChannel, verifyCode, skip, goHub, changePhone, doneLead, vipDays, welcomeDiamonds,
    bonusDiamonds, promoChips = 0, packageStatus, continueLabel,
    countryCode = '+1', countryCodes = DEFAULT_COUNTRY_CODES, onCountryCodeChange,
    channel = 'sms', onChannelChange, whatsappEnabled = false, phoneValid, normalizedPhone,
    choice = 'phone', onChangeChoice, checkoutHref, showVipUpgradeNudge = false }) {
    if (checking) return <main className={styles.confirmationPage}>
        <section className={styles.confirmationToast} role="status" aria-live="polite" aria-busy="true">
            <h1>Loading Your Account...</h1>
            <p>Checking Your Verification Status.</p>
            <form onSubmit={(event) => { event.preventDefault(); }}>
                <button type="submit" disabled style={{ display: 'none' }} aria-label="Loading Your Account...">Loading Your Account...</button>
            </form>
        </section>
    </main>;

    if (stage === 'done' && !alreadyVerified) return <main className={styles.confirmationPage}>
        <section className={styles.confirmationToast} role="status" aria-live="polite" aria-atomic="true">
            <span className={styles.confirmationMark} aria-hidden="true" />
            <h1>Phone Verified</h1>
            <p>{doneLead}</p>
            {(vipDays > 0 || welcomeDiamonds > 0 || bonusDiamonds > 0 || promoChips > 0) && <p className={styles.confirmationRewards}>
                {vipDays > 0 && <span>{vipDays}-Day VIP Activated</span>}
                {welcomeDiamonds > 0 && <span>{welcomeDiamonds} Welcome Diamonds Added</span>}
                {bonusDiamonds > 0 && <span>{bonusDiamonds} Verification Diamonds Added</span>}
                {promoChips > 0 && <span>{promoChips} Free Chips Added In Kings Club</span>}
            </p>}
            {showVipUpgradeNudge && checkoutHref && (
                <p className={styles.confirmationRewards}>
                    <a href={checkoutHref} data-phone-only-vip-nudge="">Want 500 Diamonds + 25 Chips? Join VIP For $1 Anytime</a>
                </p>
            )}
            <span className={styles.confirmationDestination}>{choice === 'vip' ? 'Opening VIP Checkout...' : continueLabel ? 'Opening Your Club...' : 'Opening The Hub...'}</span>
        </section>
    </main>;

    // A player who arrived on a club invite continues to that club, not the Hub.
    const doneLabel = continueLabel || 'Enter The Hub';
    const doneShort = continueLabel || 'Go To The Hub';
    const complete = alreadyVerified || stage === 'done';
    const isCode = stage === 'code' && !complete;
    const isPhoneReady = typeof phoneValid === 'boolean' ? phoneValid : digits.length === 10;
    const isCodeReady = /^\d{4,6}$/.test(code);
    const action = complete ? goHub : isCode ? verifyCode : sendCode;
    const sendIdleLabel =
        channel === 'call'
            ? 'Call Me With Code'
            : channel === 'whatsapp'
                ? 'Send WhatsApp Code'
                : 'Send Verification Code';
    const actionLabel = checking ? 'Loading Your Account...' : complete ? doneLabel
        : busy ? (isCode ? 'Verifying...' : channel === 'call' ? 'Calling...' : 'Sending...')
        : isCode ? 'Verify And Claim'
        : cooldown > 0 ? `Send In ${cooldown}s`
        : sendIdleLabel;
    const destinationDisplay = normalizedPhone || `+1 ${formatPhone(phone)}`;
    const activeChannelLabel = CHANNEL_LABELS[channel] || 'SMS Text';
    const isInternational = countryCode !== '+1';
    // VIP SIGNUP PROMO (Dan, 2026-12-14): phone verification pays the VIP month
    // only. The 500 Diamonds and 25 chips come with the paid $1 VIP signup, so the
    // artwork's subtitle and its diamond plate are reprinted with live words.
    const isVipPick = choice === 'vip';
    const headline = isCode
        ? (isVipPick ? 'Enter The Code, Then Join VIP For $1' : 'Enter The Code To Claim 1 Month Free VIP')
        : (isVipPick ? 'Verify Your Phone, Then Join VIP For $1' : 'Verify Your Phone Number To Get 1 Month Of VIP Free');
    return <main className={styles.page}>
        <section className={styles.console} aria-labelledby="verification-title" aria-busy={busy || checking}>
            <img className={styles.art} src="/images/verification/phone-welcome-v2.webp" alt="" aria-hidden="true" draggable={false} />
            <h1 id="verification-title" className={styles.srOnly}>{complete ? 'Phone Verified' : 'Welcome To Smarter.Poker'}</h1>
            <p className={styles.srOnly}>Verify Your Phone Number To Get 1 Month Of VIP Free. The $1 VIP Signup Also Includes 500 Diamonds And 25 Chips.</p>
            {!complete && !checking && <p className={styles.codeHeadline}><strong>{headline}</strong></p>}
            {!complete && !checking && <p className={styles.diamondPlate} data-diamond-plate="">
                <strong>500 Diamonds + 25 Chips</strong>
                <span>{isVipPick ? 'With Your $1 VIP Signup' : 'With $1 VIP Signup Only'}</span>
            </p>}
            <button type="button" className={`${styles.hitbox} ${styles.close}`} onClick={complete ? goHub : skip}
                disabled={busy || checking} aria-label="Close Verification" />
            {complete && !alreadyVerified && <div className={styles.rewardStatus} role="status">
                {packageStatus === 'withheld_disposable' ? 'Welcome Package Not Eligible' : <>
                    <span>{vipDays > 0 ? `${vipDays}-Day VIP Activated` : 'VIP Already On Your Account'}</span>
                    {welcomeDiamonds > 0 && <span>+{welcomeDiamonds} Diamonds Added</span>}
                    {promoChips > 0 && <span>+{promoChips} Free Chips In Kings Club</span>}
                </>}
            </div>}
            <form onSubmit={(event) => { event.preventDefault(); if (!checking && !busy && (complete || (isCode ? isCodeReady : isPhoneReady && cooldown === 0))) action(); }}>
                <label className={isCode || complete || checking ? styles.liveLabel : styles.srOnly} htmlFor={isCode ? 'vp-code' : 'vp-phone'}>
                    {checking ? 'Loading Your Account...' : complete ? 'Your Phone Is Verified' : isCode ? 'Verification Code' : 'Mobile Phone Number'}
                </label>
                {isCode && <span className={styles.codePrefix}>Code</span>}
                {!isCode && !complete && !checking && (
                    <select
                        aria-label="Country Code"
                        className={styles.countrySelect}
                        value={countryCode}
                        disabled={busy}
                        onChange={onCountryCodeChange || (() => {})}
                    >
                        {countryCodes.map((entry) => (
                            <option key={entry.code} value={entry.code}>
                                {entry.code === countryCode ? entry.short : entry.label}
                            </option>
                        ))}
                    </select>
                )}
                {!complete && !checking && <input id={isCode ? 'vp-code' : 'vp-phone'} ref={isCode ? codeRef : undefined}
                    className={`${styles.input} ${isCode ? styles.codeInput : ''}`} type={isCode ? 'text' : 'tel'} inputMode={isCode ? 'numeric' : 'tel'}
                    autoComplete={isCode ? 'one-time-code' : (isInternational ? 'tel' : 'tel-national')}
                    maxLength={isCode ? 6 : (isInternational ? 20 : 16)}
                    placeholder={isCode ? 'Verification Code' : (countryCode === 'other' ? '+Country & Number' : isInternational ? 'Mobile Number' : '')}
                    value={isCode ? code : formatPhone(phone)}
                    aria-describedby={error ? 'verification-error' : undefined} disabled={busy} onChange={isCode ? onCodeChange : onPhoneChange} />}
                {complete && <p className={styles.completion}>{alreadyVerified ? 'Already Verified On This Account.' : doneLead}</p>}
                <button type="submit" className={`${styles.hitbox} ${styles.send}`} aria-label={actionLabel}
                    disabled={checking || busy || (!complete && (isCode ? !isCodeReady : !isPhoneReady || cooldown > 0))}>
                    <span className={isCode || complete || checking || busy || cooldown > 0 || channel !== 'sms' ? styles.liveAction : styles.srOnly}>{actionLabel}</span>
                </button>
            </form>
            {/* Everything below the submit plate lives in ONE panel laid out as fixed rows sized
                to the artwork, so nothing can spill up over the submit or onto another control. */}
            {isCode && <div className={styles.stateFooter}>
                <span className={styles.footerNote}>{activeChannelLabel} Sent To {destinationDisplay}</span>
                <div className={styles.footerActions}>
                    <button type="button" onClick={changePhone} disabled={busy}>Change Number</button>
                    <button type="button" onClick={sendCode} disabled={busy || cooldown > 0}>{cooldown > 0 ? `Resend In ${cooldown}s` : 'Resend Code'}</button>
                </div>
                <button type="button" className={styles.footerSkip} onClick={skip} disabled={busy}>Skip For Now</button>
            </div>}
            {complete && <div className={styles.stateFooter}>
                <span className={styles.footerNote}>{bonusDiamonds > 0 ? `Plus ${bonusDiamonds} Bonus Diamonds For Verifying Your Phone.` : 'Your Account Status Is Up To Date.'}</span>
                <button type="button" className={styles.footerSkip} onClick={goHub} disabled={busy || checking}>{doneShort}</button>
            </div>}
            {!isCode && !complete && <button type="button" className={`${styles.hitbox} ${styles.skip}`} disabled={busy || checking} onClick={skip} aria-label="Skip For Now" />}
            <Link href="/hub" className={`${styles.hitbox} ${styles.hub}`} onClick={(event) => { event.preventDefault(); if (!busy && !checking) (complete ? goHub : skip)(); }} aria-label="Hub" />
            <Link href="/hub/help" className={`${styles.hitbox} ${styles.help}`} aria-label="Help" />
        </section>
        {!complete && !checking && typeof onChangeChoice === 'function' && (
            <section className={styles.choiceBar} aria-label="Your Welcome Pick" data-welcome-pick={choice}>
                <p className={styles.choiceBarLine}>
                    {isVipPick
                        ? 'Your Pick: Join VIP For $1. Verify Your Phone, Then Pay $1 At Checkout.'
                        : 'Your Pick: Verify Phone Only. 1 Month Of VIP Free, No Card Needed.'}
                </p>
                <div className={styles.choiceBarActions}>
                    {isVipPick && checkoutHref && (
                        <a className={styles.choiceBarBtn} href={checkoutHref} data-welcome-pick-checkout="">Go Straight To Checkout</a>
                    )}
                    <button type="button" className={styles.choiceBarBtn} onClick={onChangeChoice} disabled={busy}>Change Pick</button>
                </div>
                {isVipPick && <p className={styles.choiceBarNote}>Your 25 Chips Arrive Once Your Phone Is Verified.</p>}
            </section>
        )}
        {!complete && !checking && (
            <section className={styles.channelPanel} aria-label="International And Verification Method">
                <p className={styles.channelTitle}>
                    {isCode
                        ? 'Did Not Receive The Code? Try Another Delivery Method:'
                        : 'Outside The US? Pick Your Country Code Above And Delivery Method:'}
                </p>
                <div className={styles.channelGrid} role="group" aria-label="Verification Delivery Method">
                    {['sms', 'call', 'whatsapp'].map((ch) => {
                        const active = channel === ch;
                        const label = CHANNEL_LABELS[ch];
                        return (
                            <button
                                key={ch}
                                type="button"
                                className={`${styles.channelBtn} ${active ? styles.channelBtnActive : ''}`}
                                aria-pressed={active}
                                disabled={busy}
                                onClick={() => {
                                    if (isCode && typeof sendViaChannel === 'function') {
                                        sendViaChannel(ch);
                                    } else if (typeof onChannelChange === 'function') {
                                        onChannelChange(ch);
                                    }
                                }}
                            >
                                <span>{label}</span>
                                {ch === 'call' && <small>Worldwide Voice</small>}
                                {ch === 'sms' && <small>Text Message</small>}
                                {ch === 'whatsapp' && (
                                    <small>{whatsappEnabled ? 'Instant App' : 'Requires Setup'}</small>
                                )}
                            </button>
                        );
                    })}
                </div>
            </section>
        )}
        {error && <p id="verification-error" role="alert" className={styles.error}>{error}</p>}
    </main>;
}
