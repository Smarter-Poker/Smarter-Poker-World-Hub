import { useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Diamond, MessageSquare } from 'lucide-react';
import styles from './SignupWelcome.module.css';

function formatClubTitle(rawName) {
    const raw = typeof rawName === 'string' ? rawName.replace(/\s+/g, ' ').trim() : '';
    if (!raw) return 'Kings Club';
    if (raw === raw.toUpperCase()) {
        return raw.toLowerCase().replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
    }
    return raw.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

function formatHostLabel(clubInvite) {
    if (!clubInvite || typeof clubInvite !== 'object') return 'Your Host';
    const first = typeof clubInvite.inviterFirstName === 'string' ? clubInvite.inviterFirstName.trim() : '';
    const full = typeof clubInvite.inviterName === 'string' ? clubInvite.inviterName.trim() : '';
    const alias = typeof clubInvite.alias === 'string' ? clubInvite.alias.trim() : '';
    const primary = first || (full ? full.split(/\s+/)[0] : '');
    if (primary && alias && primary.toLowerCase() !== alias.toLowerCase()) {
        return `${primary} (${alias})`;
    }
    return full || alias || 'Your Host';
}

export default function SignupWelcome({
    playerNumber,
    alias,
    city,
    state,
    clubInvite = null,
    notice = '',
    onContinue,
    onVerifyPhone,
}) {
    const [copied, setCopied] = useState(false);
    const [clubLogoFailed, setClubLogoFailed] = useState(false);
    const [hostAvatarFailed, setHostAvatarFailed] = useState(false);
    const isClubInvite = Boolean(clubInvite && clubInvite.kind === 'club');
    const clubTitle = isClubInvite ? formatClubTitle(clubInvite.clubName) : '';
    const hostLabel = isClubInvite ? formatHostLabel(clubInvite) : '';
    const hostFirstName = isClubInvite
        ? (String(clubInvite.inviterFirstName || '').trim()
            || String(clubInvite.inviterName || '').trim().split(/\s+/)[0]
            || String(clubInvite.alias || '').trim()
            || 'Host')
        : 'Host';
    const displayUsername = String(alias || '').trim();
    const smsHref = displayUsername
        ? `sms:?&body=${encodeURIComponent(`Hey ${hostFirstName}, my Smarter.Poker username is ${displayUsername} - ready for my ${clubTitle} tournament ticket!`)}`
        : '';

    const handleCopyUsername = async () => {
        if (!displayUsername || typeof navigator === 'undefined') return;
        try {
            await navigator.clipboard?.writeText(displayUsername);
            setCopied(true);
            setTimeout(() => setCopied(false), 3000);
        } catch {
            /* clipboard unavailable in restricted browser */
        }
    };

    if (!isClubInvite) {
        return (
            <div className={styles.welcome}>
                <div className={styles.verified}><Check size={17} aria-hidden="true" /> Email Verified</div>
                <div className={styles.credential}>
                    <div className={styles.edge} aria-hidden="true" />
                    <div className={styles.cardTop}><span>Player Access</span><span className={styles.status}><i /> Active</span></div>
                    <span className={styles.numberLabel}>Your Player Number</span>
                    <strong className={styles.number}>{playerNumber ? `#${playerNumber}` : 'Account Ready'}</strong>
                    <div className={styles.identity}><strong>{alias}</strong><span>{[city, state].filter(Boolean).join(', ')}</span></div>
                </div>
                <div className={styles.reward}>
                    <Diamond size={25} aria-hidden="true" />
                    <div><strong>Verify Your Phone For 500 Free Diamonds</strong><p>Verify Your Phone Number To Get 500 Free Diamonds. No Card Needed.</p></div>
                </div>
                <button type="button" className="bridge-primary" onClick={onVerifyPhone}>Verify Phone And Claim Your 500 Free Diamonds</button>
                <button type="button" className="bridge-link bridge-lobby-link" onClick={onContinue}>Skip For Now And Enter The Club Lobby</button>
                <Link href="/hub/poker-academy" className="bridge-link bridge-lobby-link" style={{ textAlign: 'center', display: 'block' }}>
                    New To Poker? Start The Free 100-Lesson Poker Academy &amp; 6-Max Felt Lab
                </Link>
            </div>
        );
    }

    return (
        <div className={styles.welcome} data-testid="club-invite-final-screen">
            <div className={styles.verified}>
                <Check size={17} aria-hidden="true" /> Account Ready For {clubTitle}
            </div>
            {notice && <p className="bridge-feedback" role="status">{notice}</p>}
            <div className={`${styles.credential} ${styles.clubCredential}`}>
                <div className={styles.edge} aria-hidden="true" />
                <div className={styles.cardTop}>
                    <span className={styles.clubBrandRow}>
                        {clubInvite.clubLogoUrl && !clubLogoFailed && (
                            <img
                                src={clubInvite.clubLogoUrl}
                                alt={`${clubTitle} Logo`}
                                className={styles.clubLogoSmall}
                                onError={() => setClubLogoFailed(true)}
                            />
                        )}
                        <span>Smarter.Poker × {clubTitle}</span>
                    </span>
                    <span className={styles.status}><i /> Active</span>
                </div>
                <span className={styles.numberLabel}>Your Smarter.Poker Username</span>
                <strong className={styles.bigUsername} data-testid="signup-final-username">
                    {displayUsername || (playerNumber ? `#${playerNumber}` : 'Account Ready')}
                </strong>
                {displayUsername && (
                    <div className={styles.actionRow}>
                        <button
                            type="button"
                            className={styles.copyBtn}
                            data-testid="signup-copy-username-btn"
                            onClick={handleCopyUsername}
                        >
                            {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                            {copied ? 'Username Copied' : 'Copy Username'}
                        </button>
                        <a
                            href={smsHref}
                            className={styles.smsBtn}
                            data-testid="signup-sms-username-btn"
                        >
                            <MessageSquare size={15} aria-hidden="true" />
                            Text Username To {hostFirstName}
                        </a>
                    </div>
                )}
                <p className={styles.ticketInstruction} data-testid="signup-host-ticket-instruction">
                    Send This Username To Your Host ({hostLabel}) For Your Tournament Ticket.
                </p>
                <div className={styles.hostFooter}>
                    {clubInvite.inviterAvatarUrl && !hostAvatarFailed && (
                        <img
                            src={clubInvite.inviterAvatarUrl}
                            alt={hostLabel}
                            className={styles.hostAvatarSmall}
                            onError={() => setHostAvatarFailed(true)}
                        />
                    )}
                    <div className={styles.identityCompact}>
                        <strong>Host: {hostLabel}</strong>
                        <span>
                            {clubTitle}
                            {clubInvite.clubNumber ? ` · Club ID #${clubInvite.clubNumber}` : ''}
                            {playerNumber ? ` · Player #${playerNumber}` : ''}
                        </span>
                    </div>
                </div>
            </div>
            <button
                type="button"
                className="bridge-primary"
                data-testid="signup-continue-to-club-btn"
                onClick={onContinue}
            >
                Continue To Join {clubTitle}
            </button>
            {onVerifyPhone && (
                <button
                    type="button"
                    className="bridge-link bridge-lobby-link"
                    onClick={onVerifyPhone}
                >
                    Verify Phone For 500 Free Diamonds First
                </button>
            )}
            <Link href="/hub/poker-academy" className="bridge-link bridge-lobby-link" style={{ textAlign: 'center', display: 'block' }}>
                New To Poker? Start The Free 100-Lesson Poker Academy &amp; 6-Max Felt Lab
            </Link>
        </div>
    );
}
