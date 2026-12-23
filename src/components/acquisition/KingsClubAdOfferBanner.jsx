/**
 * Persistent In-App Kings Club Ad-Offer Unlock Banner.
 *
 * Renders ONLY for signed-in players who have a pending Kings Club ad offer
 * (`chips25` | `ticket35`) waiting on phone or email verification. Lets mobile
 * users enter their 6-digit email code, resend, or fix an email typo right in
 * place without leaving the Hub.
 *
 * Security & performance invariants:
 *   - Reads local auth token first; logged-out visitors trigger ZERO API calls.
 *   - Hidden on /auth/*, /hub/verify-phone, and /admin/*.
 *   - Uses electric cyan (#38bdf8) / emerald (#10b981) palette (zero gold hexes).
 */
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { authedFetch } from '../../lib/authUtils';

const DISMISS_SESSION_KEY = 'sp_kc_offer_banner_dismissed';
const DENIAL_DISMISS_STORAGE_PREFIX = 'sp_kc_dup_denied_dismissed_v1';
const DUPLICATE_DENIAL_REASONS = new Set(['duplicate_device', 'duplicate_identity']);

function denialDismissStorageKey(userId) {
    return userId ? `${DENIAL_DISMISS_STORAGE_PREFIX}:${userId}` : DENIAL_DISMISS_STORAGE_PREFIX;
}

function isDuplicateDenialOffer(offer) {
    if (!offer || typeof offer !== 'object') return false;
    const st = String(offer.status || '').toLowerCase();
    const reason = String(offer.holdReason || offer.reason || '').toLowerCase();
    return st === 'declined' && DUPLICATE_DENIAL_REASONS.has(reason);
}

function isIssuedAdOffer(adOffer) {
    if (!adOffer || typeof adOffer !== 'object') return false;
    const st = String(adOffer.status || '').toLowerCase();
    return adOffer.success === true && (st === 'auto_issued' || st === 'already_issued');
}

function hasStoredAuthToken() {
    if (typeof window === 'undefined') return false;
    try {
        const raw = localStorage.getItem('smarter-poker-auth');
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        return Boolean(parsed?.access_token);
    } catch {
        return false;
    }
}

export default function KingsClubAdOfferBanner() {
    const router = useRouter();
    const pathname = router?.pathname || '';
    const isHiddenRoute =
        pathname.startsWith('/auth')
        || pathname === '/hub/verify-phone'
        || pathname.startsWith('/admin');

    const [dismissed, setDismissed] = useState(false);
    const [statusData, setStatusData] = useState(null);
    const [emailCode, setEmailCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState('');
    const [errMsg, setErrMsg] = useState('');
    const [cooldown, setCooldown] = useState(0);
    const [editingEmail, setEditingEmail] = useState(false);
    const [newEmail, setNewEmail] = useState('');
    const [unlocked, setUnlocked] = useState(null);
    const [deniedModal, setDeniedModal] = useState(null);
    const [shareLabel, setShareLabel] = useState('');

    useEffect(() => {
        try {
            if (sessionStorage.getItem(DISMISS_SESSION_KEY) === '1') {
                setDismissed(true);
            }
        } catch { /* storage unavailable */ }
    }, []);

    useEffect(() => {
        if (cooldown <= 0) return undefined;
        const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
        return () => clearTimeout(t);
    }, [cooldown]);

    useEffect(() => {
        if (isHiddenRoute || typeof fetch !== 'function') return undefined;
        if (!hasStoredAuthToken()) return undefined;
        let cancelled = false;
        authedFetch('/api/email/verify-code', { method: 'GET', cache: 'no-store' })
            .then((r) => (r && r.ok ? r.json() : null))
            .then((data) => {
                if (cancelled || !data?.ok || !data?.offer) return;
                if (data.deniedDuplicateAccount || isDuplicateDenialOffer(data.offer)) {
                    const storageKey = denialDismissStorageKey(data.userId || null);
                    let alreadyDismissed = false;
                    try {
                        alreadyDismissed = localStorage.getItem(storageKey) === '1';
                    } catch { /* storage unavailable */ }
                    if (!alreadyDismissed) {
                        setStatusData(data);
                        setDeniedModal({
                            userId: data.userId || null,
                            offerType: data.offer.offerType || 'chips25',
                            reason: data.offer.holdReason || 'duplicate_device',
                        });
                    }
                    return;
                }
                if (dismissed) return;
                if (data.autoUnlocked && data.adOffer?.status === 'auto_issued') {
                    setStatusData(data);
                    setUnlocked({
                        ok: true,
                        adOffer: data.adOffer,
                        playUrl: data.playUrl,
                        nextTournament35: data.nextTournament35 || null,
                    });
                    setMsg(
                        data.adOffer.offerType === 'ticket35'
                            ? 'Unlocked! Your 35 Free Tournament Ticket Is In Your KINGS CLUB Cashier.'
                            : 'Unlocked! Your 25 Free Chips Are In Your KINGS CLUB Wallet.',
                    );
                    return;
                }
                if (
                    data.offer.status === 'pending'
                    && (!data.phoneVerified || !data.emailVerified || data.needsAlias || data.needsClubJoin)
                ) {
                    setStatusData(data);
                    if (data.offer.cooldownRemainingSec > 0) {
                        setCooldown(data.offer.cooldownRemainingSec);
                    }
                }
            })
            .catch(() => { /* best-effort background check */ });
        return () => { cancelled = true; };
    }, [isHiddenRoute, dismissed, pathname]);

    const handleDismiss = useCallback(() => {
        setDismissed(true);
        try { sessionStorage.setItem(DISMISS_SESSION_KEY, '1'); } catch { /* ignore */ }
    }, []);

    const handleDismissDenial = useCallback(() => {
        const storageKey = denialDismissStorageKey(deniedModal?.userId || statusData?.userId || null);
        setDeniedModal(null);
        setDismissed(true);
        try { localStorage.setItem(storageKey, '1'); } catch { /* ignore */ }
    }, [deniedModal, statusData]);

    const handleVerifyCode = useCallback(async (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (busy) return;
        const digits = emailCode.replace(/\D/g, '');
        if (digits.length !== 6) {
            setErrMsg('Enter The 6-Digit Code From Your Email.');
            return;
        }
        setBusy(true);
        setErrMsg('');
        setMsg('');
        try {
            const res = await authedFetch('/api/email/verify-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'verify_code', code: digits }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.ok) {
                throw new Error(data.error || 'Could Not Verify Code');
            }
            if (isDuplicateDenialOffer(data.adOffer)) {
                setDeniedModal({
                    userId: statusData?.userId || null,
                    offerType: data.adOffer?.offerType || statusData?.offer?.offerType || 'chips25',
                    reason: data.adOffer?.reason || 'duplicate_device',
                });
                return;
            }
            if (isIssuedAdOffer(data.adOffer)) {
                setUnlocked(data);
                setMsg(
                    data.adOffer?.offerType === 'ticket35'
                        ? 'Unlocked! Your 35 Free Tournament Ticket Is In Your KINGS CLUB Cashier.'
                        : 'Unlocked! Your 25 Free Chips Are In Your KINGS CLUB Wallet.',
                );
            } else {
                setStatusData((prev) => (prev ? { ...prev, emailVerified: true } : prev));
                setMsg('Email Verified! Finish Any Remaining Step Above To Release Your Reward.');
            }
        } catch (err) {
            setErrMsg(err.message || 'Could Not Verify Code');
        } finally {
            setBusy(false);
        }
    }, [busy, emailCode, statusData]);

    const handleResend = useCallback(async (withNewEmail = false) => {
        if (busy || (cooldown > 0 && !withNewEmail)) return;
        setBusy(true);
        setErrMsg('');
        setMsg('');
        try {
            const payload = { action: 'resend' };
            if (withNewEmail && newEmail.trim()) {
                payload.newEmail = newEmail.trim();
            }
            const res = await authedFetch('/api/email/verify-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.ok) {
                if (data.retryAfter) setCooldown(Number(data.retryAfter));
                throw new Error(data.error || 'Could Not Send Code');
            }
            setStatusData((prev) => (prev ? {
                ...prev,
                emailMasked: data.emailMasked || prev.emailMasked,
                offer: prev.offer ? { ...prev.offer, emailBounceReason: null } : prev.offer,
            } : prev));
            setCooldown(Number(data.cooldownSec || 60));
            setEditingEmail(false);
            setNewEmail('');
            setMsg(`Fresh 6-Digit Code Sent To ${data.emailMasked || 'Your Email'}.`);
        } catch (err) {
            setErrMsg(err.message || 'Could Not Send Code');
        } finally {
            setBusy(false);
        }
    }, [busy, cooldown, newEmail]);

    const handleShareFriend = useCallback(async () => {
        const shareUrl = 'https://smarter.poker/i/ZG9YGMZ';
        try {
            if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                await navigator.share({
                    title: 'Join KINGS CLUB On Smarter.Poker',
                    text: 'Play nightly poker tournaments in KINGS CLUB on Smarter.Poker!',
                    url: shareUrl,
                });
                setShareLabel('Shared!');
                return;
            }
            if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(shareUrl);
                setShareLabel('Link Copied!');
            }
        } catch { /* ignore cancelled share */ }
    }, []);

    if (deniedModal) {
        return (
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="kc-dup-denied-title"
                data-testid="kc-ad-offer-denied-popup"
                style={{
                    position: 'fixed',
                    inset: 0,
                    zIndex: 9999,
                    background: 'rgba(2, 6, 23, 0.78)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 16,
                    boxSizing: 'border-box',
                }}
            >
                <div
                    style={{
                        width: 'min(440px, 100%)',
                        background: '#0f172a',
                        border: '1px solid #f43f5e',
                        borderRadius: 12,
                        padding: 24,
                        color: '#f8fafc',
                        boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
                        textAlign: 'center',
                    }}
                >
                    <h2 id="kc-dup-denied-title" style={{ margin: '0 0 10px', fontSize: 19, fontWeight: 800, color: '#fda4af' }}>
                        Not Eligible For Free Chips
                    </h2>
                    <p style={{ margin: '0 0 12px', fontSize: 14, lineHeight: 1.55, color: '#e2e8f0' }}>
                        You Already Have Another Account On This Device And Are Not Eligible For Free Chips.
                    </p>
                    <p style={{ margin: '0 0 20px', fontSize: 12, lineHeight: 1.5, color: '#94a3b8' }}>
                        A Copy Of This Notice Has Also Been Sent To Your Club Messenger Thread With Dan (KingFish).
                    </p>
                    <button
                        type="button"
                        onClick={handleDismissDenial}
                        style={{
                            width: '100%',
                            padding: '11px 16px',
                            borderRadius: 8,
                            border: 0,
                            background: '#38bdf8',
                            color: '#06121f',
                            fontWeight: 800,
                            fontSize: 14,
                            cursor: 'pointer',
                        }}
                    >
                        OK, Got It
                    </button>
                </div>
            </div>
        );
    }

    if (isHiddenRoute || dismissed || !statusData?.offer) return null;

    const isTicket = statusData.offer.offerType === 'ticket35';
    const rewardTitle = isTicket ? '35 Free Tournament Ticket' : '25 Free Bankroll Builder Chips';
    const accent = isTicket ? '#38bdf8' : '#10b981';

    if (unlocked) {
        const playHref = unlocked.playUrl || (isTicket ? '/hub/club-arena/' : '/hub/club-arena/?welcome=chips');
        return (
            <div
                role="status"
                aria-live="polite"
                data-testid="kc-ad-offer-unlocked-banner"
                style={{
                    width: '100%',
                    background: 'linear-gradient(90deg, #064e3b 0%, #0b1322 100%)',
                    borderBottom: '1px solid #10b981',
                    padding: '10px 14px',
                    color: '#ecfdf5',
                    fontSize: 13,
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 10,
                    boxSizing: 'border-box',
                }}
            >
                <span style={{ fontWeight: 700 }}>{msg}</span>
                <a
                    href={playHref}
                    style={{
                        background: '#10b981',
                        color: '#052e16',
                        fontWeight: 800,
                        padding: '6px 12px',
                        borderRadius: 6,
                        textDecoration: 'none',
                        fontSize: 12,
                    }}
                >
                    {unlocked.nextTournament35?.name ? 'Redeem & Open Next 35 Tournament' : (isTicket ? 'Redeem In Cashier Tickets' : 'Open KINGS CLUB')}
                </a>
                <button
                    type="button"
                    onClick={handleShareFriend}
                    style={{
                        background: 'transparent',
                        border: '1px solid #38bdf8',
                        color: '#7dd3fc',
                        fontWeight: 700,
                        padding: '5px 10px',
                        borderRadius: 6,
                        fontSize: 12,
                        cursor: 'pointer',
                    }}
                >
                    {shareLabel || 'Share KINGS CLUB'}
                </button>
                <button
                    type="button"
                    onClick={handleDismiss}
                    aria-label="Close Banner"
                    style={{ background: 'transparent', border: 0, color: '#a7f3d0', cursor: 'pointer', fontSize: 14, fontWeight: 700 }}
                >
                    ×
                </button>
            </div>
        );
    }

    return (
        <div
            role="region"
            aria-label="Unlock KINGS CLUB Offer"
            data-testid="kc-ad-offer-pending-banner"
            style={{
                width: '100%',
                background: 'linear-gradient(180deg, #0c192c 0%, #09111f 100%)',
                borderBottom: `1px solid ${accent}`,
                padding: '10px 14px',
                color: '#eef6ff',
                fontSize: 13,
                boxSizing: 'border-box',
            }}
        >
            <div style={{ maxWidth: 920, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                        <span style={{ color: isTicket ? '#7dd3fc' : '#6ee7b7', fontWeight: 800 }}>
                            {`Reserved In KINGS CLUB: ${rewardTitle}`}
                        </span>
                        <span style={{ color: '#cbd5e1', marginLeft: 8 }}>
                            {!statusData.phoneVerified
                                ? 'Verify Your Phone & Email To Auto-Drop Your Reward.'
                                : !statusData.emailVerified
                                    ? `Enter The 6-Digit Code Sent To ${statusData.emailMasked || 'Your Email'} To Auto-Drop It Now.`
                                    : statusData.needsAlias
                                        ? 'Choose Your Poker Alias To Finish Unlocking Your KINGS CLUB Reward.'
                                        : 'Tap Join KINGS CLUB To Release Your Verified Reward Immediately.'}
                        </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {!statusData.phoneVerified && (
                            <a
                                href="/hub/verify-phone"
                                style={{
                                    background: accent,
                                    color: '#06121f',
                                    fontWeight: 800,
                                    padding: '6px 12px',
                                    borderRadius: 6,
                                    textDecoration: 'none',
                                    fontSize: 12,
                                }}
                            >
                                Verify Phone Now
                            </a>
                        )}
                        {statusData.phoneVerified && statusData.emailVerified && statusData.needsAlias && (
                            <a
                                href="/hub/profile-edit"
                                style={{
                                    background: accent,
                                    color: '#06121f',
                                    fontWeight: 800,
                                    padding: '6px 12px',
                                    borderRadius: 6,
                                    textDecoration: 'none',
                                    fontSize: 12,
                                }}
                            >
                                Pick Poker Alias
                            </a>
                        )}
                        {statusData.phoneVerified && statusData.emailVerified && !statusData.needsAlias && statusData.needsClubJoin && (
                            <a
                                href="/hub/club-arena/invite/a41434bb-8d0c-400a-8f0d-e8b3d65afed4?i=ZG9YGMZ"
                                style={{
                                    background: accent,
                                    color: '#06121f',
                                    fontWeight: 800,
                                    padding: '6px 12px',
                                    borderRadius: 6,
                                    textDecoration: 'none',
                                    fontSize: 12,
                                }}
                            >
                                Join KINGS CLUB
                            </a>
                        )}
                        <button
                            type="button"
                            onClick={handleDismiss}
                            aria-label="Dismiss Offer Banner"
                            style={{ background: 'transparent', border: 0, color: '#94a3b8', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}
                        >
                            ×
                        </button>
                    </div>
                </div>

                {statusData.phoneVerified && !statusData.emailVerified && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                        <form onSubmit={handleVerifyCode} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <input
                                type="text"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                maxLength={6}
                                value={emailCode}
                                onChange={(e) => { setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setErrMsg(''); }}
                                placeholder="6-Digit Code"
                                aria-label="6-Digit Email Code"
                                style={{
                                    width: 118,
                                    padding: '6px 10px',
                                    borderRadius: 6,
                                    border: `1px solid ${accent}`,
                                    background: '#050b14',
                                    color: '#ffffff',
                                    fontWeight: 700,
                                    letterSpacing: '0.14em',
                                    fontSize: 14,
                                }}
                            />
                            <button
                                type="submit"
                                disabled={busy || emailCode.length !== 6}
                                style={{
                                    background: accent,
                                    color: '#06121f',
                                    border: 0,
                                    borderRadius: 6,
                                    padding: '7px 12px',
                                    fontWeight: 800,
                                    fontSize: 12,
                                    cursor: busy || emailCode.length !== 6 ? 'not-allowed' : 'pointer',
                                    opacity: busy || emailCode.length !== 6 ? 0.6 : 1,
                                }}
                            >
                                {busy ? 'Checking...' : 'Unlock Now'}
                            </button>
                        </form>
                        <button
                            type="button"
                            disabled={busy || cooldown > 0}
                            onClick={() => handleResend(false)}
                            style={{
                                background: 'transparent',
                                border: '1px solid #334155',
                                color: '#cbd5e1',
                                borderRadius: 6,
                                padding: '6px 10px',
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: busy || cooldown > 0 ? 'not-allowed' : 'pointer',
                            }}
                        >
                            {cooldown > 0 ? `Resend In ${cooldown}s` : 'Send New Code'}
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => { setEditingEmail((v) => !v); setErrMsg(''); }}
                            style={{
                                background: 'transparent',
                                border: 0,
                                color: '#7dd3fc',
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: 'pointer',
                                textDecoration: 'underline',
                            }}
                        >
                            {editingEmail ? 'Cancel' : 'Fix Email Typo'}
                        </button>
                    </div>
                )}

                {editingEmail && statusData.phoneVerified && !statusData.emailVerified && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                        <input
                            type="email"
                            value={newEmail}
                            onChange={(e) => setNewEmail(e.target.value)}
                            placeholder="Enter Correct Email Address"
                            aria-label="Corrected Email Address"
                            style={{
                                minWidth: 220,
                                padding: '6px 10px',
                                borderRadius: 6,
                                border: '1px solid #475569',
                                background: '#050b14',
                                color: '#ffffff',
                                fontSize: 13,
                            }}
                        />
                        <button
                            type="button"
                            disabled={busy || !newEmail.trim()}
                            onClick={() => handleResend(true)}
                            style={{
                                background: '#2563eb',
                                color: '#ffffff',
                                border: 0,
                                borderRadius: 6,
                                padding: '7px 12px',
                                fontWeight: 700,
                                fontSize: 12,
                                cursor: busy ? 'not-allowed' : 'pointer',
                            }}
                        >
                            Update Email & Send Code
                        </button>
                    </div>
                )}

                {statusData.offer.emailBounceReason && (
                    <div style={{ color: '#fda4af', fontSize: 12, fontWeight: 600 }}>
                        We Could Not Deliver To Your Current Email Address. Tap Fix Email Typo Above To Update It And Unlock Your Reward.
                    </div>
                )}
                {errMsg && <div style={{ color: '#fda4af', fontSize: 12, fontWeight: 600 }}>{errMsg}</div>}
                {msg && <div style={{ color: '#6ee7b7', fontSize: 12, fontWeight: 600 }}>{msg}</div>}
            </div>
        </div>
    );
}
