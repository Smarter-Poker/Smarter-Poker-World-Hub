import Link from 'next/link';
import { Check, Diamond } from 'lucide-react';
import styles from './SignupWelcome.module.css';

export default function SignupWelcome({ playerNumber, alias, city, state, onContinue, onVerifyPhone }) {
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
                <div><strong>Verify Your Phone For A Free VIP Month</strong><p>Verify Your Phone Number To Get 1 Month Of VIP Free. No Card Needed.</p></div>
            </div>
            <button type="button" className="bridge-primary" onClick={onVerifyPhone}>Verify Phone And Claim Your Free VIP Month</button>
            <button type="button" className="bridge-link bridge-lobby-link" onClick={onContinue}>Skip For Now And Enter The Club Lobby</button>
            <Link href="/hub/poker-academy" className="bridge-link bridge-lobby-link" style={{ textAlign: 'center', display: 'block' }}>
                New To Poker? Start The Free 100-Lesson Poker Academy &amp; 6-Max Felt Lab
            </Link>
        </div>
    );
}
