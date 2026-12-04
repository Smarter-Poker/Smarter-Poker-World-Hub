import { useCallback, useEffect, useState } from 'react';
import { getAccessToken, getAuthUser } from '../../lib/authUtils';
import { useToastStore } from '../../stores/toastStore';
import { inviteCodeForUser, shareUrlFor, REFERRAL_BONUS_CHIPS, REFERRER_DAILY_CAP } from '../../lib/growth/arenaReferral.mjs';

function localCard(userId) {
    const code = inviteCodeForUser(userId);
    if (!code) return null;
    return {
        code,
        shareUrl: shareUrlFor(code, typeof window !== 'undefined' ? window.location.origin : 'https://smarter.poker'),
        successfulInvites: 0,
        pendingInvites: 0,
        bonusChips: REFERRAL_BONUS_CHIPS,
        dailyCap: REFERRER_DAILY_CAP,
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
                        dailyCap: Number(data.dailyCap) || REFERRER_DAILY_CAP,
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
        <section
            data-invite-friends-card="true"
            aria-labelledby="invite-friends-title"
            style={{
                background: '#07111c',
                border: '1px solid rgba(134, 218, 255, 0.45)',
                borderRadius: 16,
                padding: 20,
                color: 'var(--sd-white-ink, #f4f8ff)',
                maxWidth: 520,
            }}
        >
            <h2 id="invite-friends-title" style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 800 }}>
                Invite Friends
            </h2>
            <p style={{ margin: '0 0 16px', color: 'var(--sd-silver, #bdd0e2)', fontSize: 14, lineHeight: 1.5 }}>
                Share Your Link. When A Friend Joins And Plays Their First Hand, You Each Receive {REFERRAL_BONUS_CHIPS.toLocaleString('en-US')} Play Chips.
                Up To {REFERRER_DAILY_CAP} Rewarded Invites Per Day.
            </p>
            {loading ? (
                <p style={{ margin: 0, color: 'var(--sd-silver-dim, #9fbacc)' }}>Loading Your Invite Link</p>
            ) : !signedIn ? (
                <a href="/auth/login?next=%2Fhub%2Fpoker-arena" style={{ color: 'var(--sd-ice, #86daff)', fontWeight: 700 }}>
                    Sign In To Get Your Invite Link
                </a>
            ) : (
                <>
                    <div style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 12,
                        alignItems: 'center',
                        marginBottom: 16,
                    }}
                    >
                        <code style={{
                            flex: '1 1 180px',
                            background: 'rgba(134, 218, 255, 0.08)',
                            borderRadius: 10,
                            padding: '12px 14px',
                            color: 'var(--sd-ice-strong, #74dfff)',
                            fontSize: 16,
                            wordBreak: 'break-all',
                        }}
                        >
                            {card?.shareUrl}
                        </code>
                        <button
                            type="button"
                            onClick={copyLink}
                            style={{
                                minHeight: 44,
                                minWidth: 44,
                                padding: '10px 16px',
                                borderRadius: 10,
                                border: '1px solid var(--sd-ice, #86daff)',
                                background: copied ? 'rgba(77, 198, 96, 0.18)' : 'transparent',
                                color: 'var(--sd-white-ink, #f4f8ff)',
                                fontWeight: 700,
                                cursor: 'pointer',
                            }}
                        >
                            {copied ? 'Copied' : 'Copy Invite Link'}
                        </button>
                    </div>
                    <div style={{ display: 'flex', gap: 16 }}>
                        <div>
                            <div style={{ fontSize: 28, fontWeight: 800 }} data-successful-invites="true">
                                {card?.successfulInvites || 0}
                            </div>
                            <div style={{ color: 'var(--sd-silver-dim, #9fbacc)', fontSize: 13 }}>Successful Invites</div>
                        </div>
                        <div>
                            <div style={{ fontSize: 28, fontWeight: 800 }}>{card?.pendingInvites || 0}</div>
                            <div style={{ color: 'var(--sd-silver-dim, #9fbacc)', fontSize: 13 }}>Waiting For A First Hand</div>
                        </div>
                    </div>
                </>
            )}
        </section>
    );
}
