import { useCallback, useEffect, useState } from 'react';
import styles from './InviteFriendsCard.module.css';
import { getAccessToken, getAuthUser } from '../../lib/authUtils';
import { useToastStore } from '../../stores/toastStore';
import { inviteCodeForUser, shareUrlFor, REFERRAL_BONUS_CHIPS } from '../../lib/growth/arenaReferral.mjs';

function localCard(userId) {
    const code = inviteCodeForUser(userId);
    if (!code) return null;
    return {
        code,
        shareUrl: shareUrlFor(code, typeof window !== 'undefined' ? window.location.origin : 'https://smarter.poker'),
        successfulInvites: 0,
        pendingInvites: 0,
        bonusChips: REFERRAL_BONUS_CHIPS,
    };
}

export default function InviteFriendsCard() {
    const addToast = useToastStore((state) => state.addToast);
    const [card, setCard] = useState(null);
    const [loading, setLoading] = useState(true);
    const [signedIn, setSignedIn] = useState(false);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        const user = getAuthUser();
        if (!user?.id) {
            setSignedIn(false);
            setLoading(false);
            return undefined;
        }
        setSignedIn(true);
        let cancelled = false;
        const token = getAccessToken();
        const headers = token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };

        const load = async () => {
            try {
                if (token) {
                    await fetch('/api/growth/arena-referral', {
                        method: 'POST',
                        headers,
                        body: JSON.stringify({ action: 'qualify' }),
                    });
                }
                const res = await fetch('/api/growth/arena-referral', { headers });
                if (!res.ok) throw new Error('card');
                const data = await res.json();
                if (!cancelled && data?.code && data?.shareUrl) {
                    setCard({
                        code: data.code,
                        shareUrl: data.shareUrl,
                        successfulInvites: Number(data.successfulInvites) || 0,
                        pendingInvites: Number(data.pendingInvites) || 0,
                        bonusChips: Number(data.bonusChips) || REFERRAL_BONUS_CHIPS,
                    });
                    return;
                }
            } catch (_err) {
                /* The local code matches the server code, so the link still copies. */
            }
            if (!cancelled) setCard(localCard(user.id));
        };
        load().finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, []);

    const copyLink = useCallback(async () => {
        if (!card?.shareUrl) return;
        try {
            await navigator.clipboard.writeText(card.shareUrl);
        } catch (_err) {
            const area = document.createElement('textarea');
            area.value = card.shareUrl;
            document.body.appendChild(area);
            area.select();
            document.execCommand('copy');
            document.body.removeChild(area);
        }
        setCopied(true);
        addToast({ type: 'success', message: 'Invite Link Copied' });
        setTimeout(() => setCopied(false), 2000);
    }, [addToast, card?.shareUrl]);

    return (
        <section className={styles.card} data-invite-friends-card="true" aria-labelledby="invite-friends-title">
            <div className={styles.portal} aria-hidden="true" />
            <div className={styles.content}>
                <h2 id="invite-friends-title" className="bridge-metal">Invite Friends</h2>
                <p className={styles.description}>
                    Invite As Many Friends As You Like. When A Friend Joins And Plays Their First Hand, You Each Receive {REFERRAL_BONUS_CHIPS.toLocaleString('en-US')} Chips. No Buy-In Necessary.
                </p>
                {loading ? (
                    <p role="status">Loading Your Invite Link</p>
                ) : !signedIn ? (
                    <a className={styles.signIn} href="/auth/login?next=%2Fhub%2Fpoker-arena">Sign In To Get Your Invite Link</a>
                ) : (
                    <>
                        <label className={styles.label} htmlFor="arena-invite-link">Your Invite Link</label>
                        <input id="arena-invite-link" className={styles.link} value={card?.shareUrl || ''} readOnly onFocus={event => event.target.select()} />
                        <button type="button" className={styles.copy} onClick={copyLink} disabled={!card?.shareUrl}>
                            {copied ? 'Copied' : 'Copy Invite Link'}
                        </button>
                        <dl className={styles.counts}>
                            <div><dt>Successful Invites</dt><dd data-successful-invites="true">{card?.successfulInvites || 0}</dd></div>
                            <div><dt>Waiting For A First Hand</dt><dd>{card?.pendingInvites || 0}</dd></div>
                        </dl>
                    </>
                )}
            </div>
        </section>
    );
}
