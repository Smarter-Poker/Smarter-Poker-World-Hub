import Link from 'next/link';
import styles from './VerificationConsole.module.css';

/** The owner's artwork is the complete surface. Transparent semantic controls
 * occupy its measured input, plate, close and link faces at the native ratio. */
export default function VerificationConsole({ checking, alreadyVerified, stage, busy, error,
    phone, digits, code, codeRef, cooldown, formatPhone, onPhoneChange, onCodeChange,
    sendCode, verifyCode, skip, goHub, changePhone, doneLead, vipDays, welcomeDiamonds,
    bonusDiamonds, promoChips = 0, packageStatus, continueLabel }) {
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
            <span className={styles.confirmationDestination}>{continueLabel ? 'Opening Your Club...' : 'Opening The Hub...'}</span>
        </section>
    </main>;

    // A player who arrived on a club invite continues to that club, not the Hub.
    const doneLabel = continueLabel || 'Enter The Hub';
    const doneShort = continueLabel || 'Go To The Hub';
    const complete = alreadyVerified || stage === 'done';
    const isCode = stage === 'code' && !complete;
    const action = complete ? goHub : isCode ? verifyCode : sendCode;
    const actionLabel = checking ? 'Loading Your Account...' : complete ? doneLabel
        : busy ? (isCode ? 'Verifying...' : 'Sending...') : isCode ? 'Verify And Claim' : cooldown > 0 ? `Send In ${cooldown}s` : 'Send Verification Code';
    return <main className={styles.page}>
        <section className={styles.console} aria-labelledby="verification-title" aria-busy={busy || checking}>
            <img className={styles.art} src="/images/verification/phone-welcome-v2.webp" alt="" aria-hidden="true" draggable={false} />
            <h1 id="verification-title" className={styles.srOnly}>{complete ? 'Phone Verified' : 'Welcome To Smarter.Poker'}</h1>
            <p className={styles.srOnly}>Verify Your Phone Number To Unlock Your Welcome Package: 1 Month Free VIP And 500 Diamonds.</p>
            {isCode && <p className={styles.codeHeadline}><strong>Enter The Code To Claim 1 Month Free VIP And 500 Diamonds</strong></p>}
            <button type="button" className={`${styles.hitbox} ${styles.close}`} onClick={complete ? goHub : skip}
                disabled={busy || checking} aria-label="Close Verification" />
            {complete && !alreadyVerified && <div className={styles.rewardStatus} role="status">
                {packageStatus === 'withheld_disposable' ? 'Welcome Package Not Eligible' : <>
                    <span>{vipDays > 0 ? `${vipDays}-Day VIP Activated` : 'VIP Already On Your Account'}</span>
                    <span>{welcomeDiamonds > 0 ? `+${welcomeDiamonds} Diamonds Added` : packageStatus === 'mint_refused' ? 'Diamonds Pending' : 'Welcome Diamonds Already Claimed'}</span>
                    {promoChips > 0 && <span>+{promoChips} Free Chips In Kings Club</span>}
                </>}
            </div>}
            <form onSubmit={(event) => { event.preventDefault(); if (!checking && !busy && (complete || (isCode ? code.length === 4 : digits.length === 10 && cooldown === 0))) action(); }}>
                <label className={isCode || complete || checking ? styles.liveLabel : styles.srOnly} htmlFor={isCode ? 'vp-code' : 'vp-phone'}>
                    {checking ? 'Loading Your Account...' : complete ? 'Your Phone Is Verified' : isCode ? '4-Digit Verification Code' : 'US Mobile Number'}
                </label>
                {isCode && <span className={styles.codePrefix}>Code</span>}
                {!complete && !checking && <input id={isCode ? 'vp-code' : 'vp-phone'} ref={isCode ? codeRef : undefined}
                    className={`${styles.input} ${isCode ? styles.codeInput : ''}`} type={isCode ? 'text' : 'tel'} inputMode={isCode ? 'numeric' : 'tel'}
                    autoComplete={isCode ? 'one-time-code' : 'tel-national'} maxLength={isCode ? 4 : 14}
                    placeholder={isCode ? '4-Digit Code' : ''} value={isCode ? code : formatPhone(phone)}
                    aria-describedby={error ? 'verification-error' : undefined} disabled={busy} onChange={isCode ? onCodeChange : onPhoneChange} />}
                {complete && <p className={styles.completion}>{alreadyVerified ? 'Already Verified On This Account.' : doneLead}</p>}
                <button type="submit" className={`${styles.hitbox} ${styles.send}`} aria-label={actionLabel}
                    disabled={checking || busy || (!complete && (isCode ? code.length !== 4 : digits.length !== 10 || cooldown > 0))}>
                    <span className={isCode || complete || checking || busy || cooldown > 0 ? styles.liveAction : styles.srOnly}>{actionLabel}</span>
                </button>
            </form>
            {/* Everything below the submit plate lives in ONE panel laid out as fixed rows sized
                to the artwork, so nothing can spill up over the submit or onto another control. */}
            {isCode && <div className={styles.stateFooter}>
                <span className={styles.footerNote}>Code Sent To +1 {formatPhone(phone)}</span>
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
        {error && <p id="verification-error" role="alert" className={styles.error}>{error}</p>}
    </main>;
}
