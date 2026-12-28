/**
 * /hub/invite - the player's personal invite link, who has joined from it and
 * what it has paid. Every figure is the server's (/api/social/referral).
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import { getAccessToken, useRequireAuth } from '../../src/lib/authUtils';
import { REFERRAL } from '../../src/config/diamondRewards';

const SHARE_TITLE = 'Join Me On Smarter.Poker';
const SHARE_TEXT = 'Join Me On Smarter.Poker. Verify Your Phone For 500 Free Diamonds.';

export default function HubInvitePage() {
    const { user, checking } = useRequireAuth('/hub/invite');
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');

    const load = useCallback(async () => {
        setError('');
        try {
            const res = await fetch('/api/social/referral', { headers: { Authorization: `Bearer ${getAccessToken()}` } });
            const body = await res.json();
            if (!res.ok || !body.shareUrl) throw new Error(body.error || 'no link');
            setData(body);
        } catch {
            setError('Your Invite Link Could Not Be Loaded.');
        }
    }, []);

    useEffect(() => {
        if (user?.id) load();
    }, [user?.id, load]);

    const shareUrl = data?.shareUrl || '';
    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(shareUrl);
            setNotice('Invite Link Copied.');
        } catch {
            setNotice('Your Browser Would Not Copy It. Press And Hold The Link Above To Copy.');
        }
    };
    const share = async () => {
        if (typeof navigator.share !== 'function') { await copyLink(); return; }
        try {
            await navigator.share({ title: SHARE_TITLE, text: SHARE_TEXT, url: shareUrl });
        } catch (err) {
            if (err?.name !== 'AbortError') await copyLink();
        }
    };
    const message = encodeURIComponent(`${SHARE_TEXT} ${shareUrl}`);

    return (
        <div style={{ minHeight: '100vh', background: '#07111c', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
            <SEOHead title="Invite Friends | Smarter.Poker" description="Your Personal Smarter.Poker Invite Link." canonical="/hub/invite" noindex />
            <UniversalHeader pageDepth={1} />
            <main style={{ maxWidth: 720, margin: '0 auto', padding: '24px 16px 120px' }}>
                <h1 style={{ fontSize: 28, margin: '0 0 8px' }}>Invite Friends</h1>
                <p style={{ color: '#cbd5e1', lineHeight: 1.5 }}>
                    Share Your Personal Link. You Receive {REFERRAL.referrer} Diamonds And Your Friend Receives {REFERRAL.referee} Diamonds Once They Verify Phone And Email And Join The KINGS CLUB.
                </p>
                {error ? (
                    <div role="alert" style={{ color: '#fca5a5' }}>
                        <p>{error}</p>
                        <button type="button" onClick={load} style={btn}>Try Again</button>
                    </div>
                ) : null}
                {!data && !error ? <p role="status">{checking ? 'Checking Your Session' : 'Loading Your Invite Link'}</p> : null}
                {data ? (
                    <>
                        <label htmlFor="invite-link" style={{ display: 'block', marginTop: 18, fontWeight: 700 }}>Your Invite Link</label>
                        <input
                            id="invite-link"
                            readOnly
                            value={shareUrl}
                            onFocus={(e) => e.target.select()}
                            style={{ boxSizing: 'border-box', width: '100%', marginTop: 8, padding: 12, fontSize: 16, borderRadius: 8, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc' }}
                        />
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
                            <button type="button" onClick={copyLink} style={btn}>Copy Invite Link</button>
                            <button type="button" onClick={share} style={btn}>Share Invite Link</button>
                            <a style={btn} href={`https://wa.me/?text=${message}`} target="_blank" rel="noopener noreferrer">Share On WhatsApp</a>
                            <a style={btn} href={`sms:?&body=${message}`}>Share By Text</a>
                            <a style={btn} href={`mailto:?subject=${encodeURIComponent(SHARE_TITLE)}&body=${message}`}>Share By Email</a>
                        </div>
                        <p role="status" style={{ minHeight: 24, color: '#7dd3fc' }}>{notice}</p>
                        <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, marginTop: 12 }}>
                            <div style={stat}><dt>Paid Referrals</dt><dd style={figure}>{Number(data.totalReferrals || 0).toLocaleString()}</dd></div>
                            <div style={stat}><dt>Diamonds Earned</dt><dd style={figure}>{Number(data.totalDiamondsEarned || 0).toLocaleString()}</dd></div>
                        </dl>
                        {data.recentReferrals?.length > 0 ? (
                            <section style={{ marginTop: 28 }}>
                                <h2 style={{ fontSize: 20 }}>Recent Referrals</h2>
                                <ul style={{ paddingLeft: 18, lineHeight: 1.7, overflowWrap: 'anywhere' }}>
                                    {data.recentReferrals.map((row) => (
                                        <li key={row.id}>{row.referredUser?.username || 'New Player'}: {row.status === 'completed' ? 'Paid' : 'Waiting For Phone, Email Or Club'}</li>
                                    ))}
                                </ul>
                            </section>
                        ) : null}
                    </>
                ) : null}
                <p style={{ marginTop: 28 }}><Link href="/hub" style={{ color: '#7dd3fc' }}>Back To The Hub</Link></p>
            </main>
        </div>
    );
}

const btn = {
    minHeight: 44, padding: '10px 14px', borderRadius: 8, border: '1px solid #38bdf8', background: '#0c4a6e', color: '#f8fafc',
    font: '700 15px Inter, system-ui, sans-serif', cursor: 'pointer', textDecoration: 'none', display: 'inline-flex', alignItems: 'center',
};
const stat = { background: '#0f172a', border: '1px solid #334155', borderRadius: 8, padding: 12 };
const figure = { margin: '6px 0 0', fontSize: 22, fontWeight: 700 };
