import { useState } from 'react';
import Link from 'next/link';
import { Check, Diamond, Share2 } from 'lucide-react';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';
import styles from './SignupWelcome.module.css';

export default function SignupWelcome({ playerNumber, alias, city, state, onContinue, onVerifyPhone }) {
    const [shareStatus, setShareStatus] = useState('');

    async function handleInviteFriend() {
        const origin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://smarter.poker';
        const inviteUrl = playerNumber
            ? `${origin}/auth/signup?ref=${encodeURIComponent(String(playerNumber))}`
            : `${origin}/auth/signup`;
        const shareData = {
            title: 'Join Me On Smarter.Poker',
            text: `${alias ? `${alias} Invited` : 'Join'} You To Play Poker On Smarter.Poker - Free Account + 500 Welcome Diamonds.`,
            url: inviteUrl,
        };
        try {
            if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                await navigator.share(shareData);
                trackSeoFunnelEvent('seo_member_referral_link_copied', { surface: 'signup_welcome', method: 'native_share' });
                setShareStatus('Invite Shared!');
                return;
            }
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(inviteUrl);
                trackSeoFunnelEvent('seo_member_referral_link_copied', { surface: 'signup_welcome', method: 'clipboard' });
                setShareStatus('Invite Link Copied!');
            }
        } catch {
            /* user cancelled native share sheet */
        }
    }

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
            <button
                type="button"
                className="bridge-link bridge-lobby-link"
                data-testid="signup-welcome-invite-friend"
                onClick={handleInviteFriend}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
                <Share2 size={15} aria-hidden="true" /> {shareStatus || 'Invite A Friend To Play'}
            </button>
            <Link href="/hub/poker-academy" className="bridge-link bridge-lobby-link" style={{ textAlign: 'center', display: 'block' }}>
                New To Poker? Start The Free 100-Lesson Poker Academy &amp; 6-Max Felt Lab
            </Link>
        </div>
    );
}
