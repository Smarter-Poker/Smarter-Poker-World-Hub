/**
 * /hub/invite — personal referral page.
 * Link, share buttons, referral count and diamond rewards from /api/social/referral.
 */
import { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import { getAccessToken, useRequireAuth } from '../../src/lib/authUtils';
import { playerInviteUrl } from '../../src/lib/growth/playerInviteLink.mjs';
import { REFERRAL } from '../../src/config/diamondRewards';

const SHARE_TEXT = 'Join Me On Smarter.Poker. Every Player Gets 500+ Free Diamonds When They Sign Up.';

export default function HubInvitePage() {
    const { user, checking } = useRequireAuth('/hub/invite');
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [copied, setCopied] = useState(false);

    const load = useCallback(async () => {
        const token = getAccessToken();
        if (!token) return;
        const res = await fetch('/api/social/referral', { headers: { Authorization: `Bearer ${token}` } });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
            setError(body.error || 'Your Invite Link Could Not Be Loaded.');
            return;
        }
        setData(body);
        setError('');
    }, []);

    useEffect(() => {
        if (user?.id) load();
    }, [user?.id, load]);

    const shareUrl = data?.shareUrl || (data?.playerNumber ? playerInviteUrl(data.playerNumber) : '');

    const copyLink = async () => {
        if (!shareUrl) return;
        try {
            await navigator.clipboard.writeText(shareUrl);
        } catch {
            const area = document.createElement('textarea');
            area.value = shareUrl;
            document.body.appendChild(area);
            area.select();
            document.execCommand('copy');
            document.body.removeChild(area);
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const nativeShare = async () => {
        if (!shareUrl || typeof navigator.share !== 'function') {
            await copyLink();
            return;
        }
        try {
            await navigator.share({ title: 'Join Smarter.Poker', text: SHARE_TEXT, url: shareUrl });
        } catch (err) {
            if (err?.name !== 'AbortError') await copyLink();
        }
    };

    if (checking) {
        return <div style={{ minHeight: '100vh', background: '#07111c', color: '#e2e8f0', padding: 24 }}>Loading Your Invite Page</div>;
    }

    return (
        <div style={{ minHeight: '100vh', background: '#07111c', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
            <Head>
                <title>Invite Friends | Smarter.Poker</title>
            </Head>
            <UniversalHeader pageDepth={1} />
            <main style={{ maxWidth: 720, margin: '0 auto', padding: '24px 16px 96px' }}>
                <h1 style={{ fontSize: 28, margin: '0 0 8px' }}>Invite Friends</h1>
                <p style={{ color: '#cbd5e1', lineHeight: 1.5 }}>
                    Share Your Personal Link. When A Friend Signs Up And Completes Phone And Email Verification And Joins The KINGS CLUB, You Receive {REFERRAL.referrer} Diamonds And They Receive {REFERRAL.referee} Diamonds.
                </p>
                <p style={{ color: '#94a3b8' }}>Every Player Gets 500+ Free Diamonds When They Sign Up.</p>
                {error ? <p role="alert" style={{ color: '#fca5a5' }}>{error}</p> : null}
                <label htmlFor="invite-link" style={{ display: 'block', marginTop: 18, fontWeight: 700 }}>Your Invite Link</label>
                <input
                    id="invite-link"
                    readOnly
                    value={shareUrl}
                    onFocus={(e) => e.target.select()}
                    style={{ width: '100%', marginTop: 8, padding: 12, borderRadius: 8, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc' }}
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
                    <button type="button" onClick={copyLink} style={btn}>{copied ? 'Copied' : 'Copy Invite Link'}</button>
                    <button type="button" onClick={nativeShare} style={btn}>Share Invite Link</button>
                    {shareUrl ? (
                        <>
                            <a style={btnLink} href={`https://wa.me/?text=${encodeURIComponent(`${SHARE_TEXT} ${shareUrl}`)}`} target="_blank" rel="noopener noreferrer">Share On WhatsApp</a>
                            <a style={btnLink} href={`sms:?&body=${encodeURIComponent(`${SHARE_TEXT} ${shareUrl}`)}`}>Share By Text</a>
                            <a style={btnLink} href={`mailto:?subject=${encodeURIComponent('Join Me On Smarter.Poker')}&body=${encodeURIComponent(`${SHARE_TEXT}\n\n${shareUrl}`)}`}>Share By Email</a>
                        </>
                    ) : null}
                </div>
                <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, marginTop: 24 }}>
                    <div style={stat}><dt>Paid Referrals</dt><dd>{data?.totalReferrals ?? 0}</dd></div>
                    <div style={stat}><dt>Diamonds Earned</dt><dd>{data?.totalDiamondsEarned ?? 0}</dd></div>
                    <div style={stat}><dt>Reward Per Friend</dt><dd>{REFERRAL.referrer}</dd></div>
                </dl>
                {Array.isArray(data?.recentReferrals) && data.recentReferrals.length > 0 ? (
                    <section style={{ marginTop: 28 }}>
                        <h2 style={{ fontSize: 20 }}>Recent Referrals</h2>
                        <ul style={{ paddingLeft: 18 }}>
                            {data.recentReferrals.map((row) => (
                                <li key={row.id}>{row.status === 'completed' ? 'Paid' : 'Waiting'} · {row.created_at ? new Date(row.created_at).toLocaleDateString('en-US') : ''}</li>
                            ))}
                        </ul>
                    </section>
                ) : null}
                <p style={{ marginTop: 28 }}>
                    <Link href="/hub" style={{ color: '#7dd3fc' }}>Back To The Hub</Link>
                </p>
            </main>
        </div>
    );
}

const btn = {
    minHeight: 44,
    padding: '10px 14px',
    borderRadius: 8,
    border: '1px solid #38bdf8',
    background: '#0c4a6e',
    color: '#f8fafc',
    fontWeight: 700,
    cursor: 'pointer',
};
const btnLink = { ...btn, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' };
const stat = { background: '#0f172a', border: '1px solid #334155', borderRadius: 8, padding: 12 };
