/**
 * ═══════════════════════════════════════════════════════════════════════════
 * FEATURE GATE POPUP — Action-Interceptor Upgrade Modal
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Shows a premium metallic popup when non-VIP users attempt to USE
 * gated functionality (search, interact, etc). Users can explore pages
 * freely but this pops up on action attempts.
 * 
 * Design: Metallic card with two clickable panels:
 *   1. Gold: All-Access Pass (all features, 24hrs)
 *   2. Blue: Single Feature Access (24hrs)
 *   Both prices come from the server with the gate's answer (`passes`).
 *   Bottom: "Want unlimited? GET VIP →" redirects to VIP membership
 * 
 * Both panels are fully clickable cards (no hover effects).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/router';
import useVIP from '../../hooks/useVIP';
import useServerFeatureAccess, { GATE_STATUS } from '../../hooks/useServerFeatureAccess';
import toast from '../../stores/toastStore';
import { eventBus, EventType } from '../../engine/EventBus';
import {
    checkFeatureAccess,
    purchaseFeatureAccess,
    purchaseDailyUnlockAll,
    FEATURE_CONFIG
} from '../../lib/gates/premiumFeatureGate';

// ═══════════════════════════════════════════════════════════════════════════
// ACTIVE PASS COUNTDOWN COMPONENT
// ═══════════════════════════════════════════════════════════════════════════
export function ActivePassCountdown({ expiresAt, label = "Pass" }) {
    const [timeLeft, setTimeLeft] = useState('');

    useEffect(() => {
        if (!expiresAt) return;
        const target = new Date(expiresAt).getTime();
        const update = () => {
            const now = Date.now();
            const diff = target - now;
            if (diff <= 0) {
                setTimeLeft('Expired');
                return;
            }
            const h = Math.floor(diff / (1000 * 60 * 60));
            const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60)).toString().padStart(2, '0');
            const s = Math.floor((diff % (1000 * 60)) / 1000).toString().padStart(2, '0');
            setTimeLeft(`${h}h ${m}m ${s}s`);
        };
        update();
        const int = setInterval(update, 1000);
        return () => clearInterval(int);
    }, [expiresAt]);

    if (!expiresAt || timeLeft === 'Expired') return null;

    return (
        <div style={{
            display: 'inline-flex', padding: '4px 8px',
            background: 'rgba(35, 116, 225, 0.1)', border: '1px solid rgba(35, 116, 225, 0.3)',
            borderRadius: 6, color: '#2374e1', fontSize: 11, fontWeight: 700,
            alignItems: 'center', gap: 6, letterSpacing: '0.05em'
        }}>
            <span style={{ fontSize: 13 }}>⏳</span>{label} ACTIVE: {timeLeft}
        </div>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// useFeatureGate HOOK — The action-interceptor pattern
// Pages call guardAction() before performing gated operations.
// If user has access, the action runs. Otherwise, the popup shows.
// ═══════════════════════════════════════════════════════════════════════════
export function useFeatureGate(featureKey, { enabled = true } = {}) {
    // THE SERVER DECIDES (2026-12-22). This hook used to unlock from
    // AvatarContext.isVip (which fell back to a value in localStorage when its
    // request failed), from a `feature-access-changed` or `vip-status-changed`
    // window event anybody can dispatch, and it let every action through while
    // it was still loading. All three opened the gate with no server answer.
    // `access.status` is now the only input: granted, denied, loading, unknown.
    // enabled:false asks nothing (a closed dialog, a guest joining somebody
    // else's stream). The gate then stays shut until it is enabled.
    const access = useServerFeatureAccess(featureKey, { enabled });
    const userId = access.userId;
    const { status, recheck } = access;

    const [showPopup, setShowPopup] = useState(false);

    const hasAccess = status === GATE_STATUS.GRANTED;
    const loading = status === GATE_STATUS.LOADING;
    const unverified = status === GATE_STATUS.UNKNOWN;

    // guardAction: run the action only on the server's yes.
    //   granted            run it
    //   denied             show the upgrade popup
    //   loading / unknown  ask the server (again), then do one of the above.
    //                      If it still cannot answer, the popup opens in its
    //                      Try Again state: never a paywall, never a pass.
    const guardAction = useCallback((actionFn) => {
        if (hasAccess) {
            if (actionFn) actionFn();
            return true;
        }
        if (status === GATE_STATUS.DENIED) {
            setShowPopup(true);
            return false;
        }
        // Show "Checking Your Access" at once so the tap is acknowledged.
        setShowPopup(true);
        recheck().then((next) => {
            if (next.status === GATE_STATUS.GRANTED) {
                setShowPopup(false);
                if (actionFn) actionFn();
            } else if (next.status === GATE_STATUS.LOADING) {
                setShowPopup(false); // the gate is switched off (enabled:false)
            }
        });
        return false;
    }, [hasAccess, status, recheck]);

    const closePopup = useCallback(() => setShowPopup(false), []);

    // The popup reports a purchase. That is a reason to ask the server again,
    // not an answer: the gate opens when the server confirms the pass.
    const onAccessGranted = useCallback(() => {
        setShowPopup(false);
        recheck();
    }, [recheck]);

    const onRetry = useCallback(() => {
        recheck().then((next) => {
            if (next.status === GATE_STATUS.GRANTED) setShowPopup(false);
        });
    }, [recheck]);

    // The popup component, ready to render
    const UpgradePopup = showPopup && !hasAccess ? (
        <FeatureGatePopup
            userId={userId}
            featureKey={featureKey}
            diamonds={access.diamonds}
            passes={access.passes}
            onClose={closePopup}
            onAccessGranted={onAccessGranted}
            unverified={unverified || loading}
            checking={loading}
            onRetry={onRetry}
        />
    ) : null;

    return {
        hasAccess,
        isVip: access.isVip,
        // The free first week: the features, without the membership.
        isTrial: access.isTrial,
        trialEndsAt: access.trialEndsAt || null,
        expiresAt: access.expiresAt || null,
        loading,
        // True when the server could not answer. Offer Try Again (`retry`).
        unverified,
        retry: recheck,
        guardAction,
        showUpgradePopup: () => setShowPopup(true),
        closePopup,
        UpgradePopup,
        ActivePassCountdown: (!access.isVip && access.expiresAt) ? (
            <ActivePassCountdown expiresAt={access.expiresAt} label={access.isTrial ? 'Free Week' : FEATURE_CONFIG[featureKey]?.label || 'Feature'} />
        ) : null,
    };
}

const PRICE_UNAVAILABLE = 'Passes Are Not Available Right Now. Please Try Again.';

// ═══════════════════════════════════════════════════════════════════════════
// FEATURE GATE POPUP COMPONENT — Metallic card design
// ═══════════════════════════════════════════════════════════════════════════
export default function FeatureGatePopup({ userId, featureKey, diamonds: initialDiamonds, passes: initialPasses = null, onClose, onAccessGranted, unverified = false, checking = false, onRetry }) {
    const router = useRouter();
    const config = FEATURE_CONFIG[featureKey] || { label: featureKey, durationHours: 24 };

    const { isVip } = useVIP();

    const [diamonds, setDiamonds] = useState(initialDiamonds || 0);
    // What the server charges. Until it says, no price is shown and nothing is sold.
    const [fetchedPasses, setPasses] = useState(null);
    const passes = fetchedPasses || initialPasses;
    const cost = passes?.feature?.cost ?? null;
    const allAccessCost = passes?.allAccess?.cost ?? null;
    const [isUnlocking, setIsUnlocking] = useState(false);
    const [isUnlockingAll, setIsUnlockingAll] = useState(false);
    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(false);
    const closeButtonRef = useRef(null);
    const dialogRef = useRef(null);

    useEffect(() => {
        const previouslyFocused = document.activeElement;
        closeButtonRef.current?.focus();
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                onClose?.();
                return;
            }
            if (event.key !== 'Tab') return;
            const focusable = [...(dialogRef.current?.querySelectorAll(
                'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            ) || [])].filter((element) => element.getAttribute('aria-disabled') !== 'true');
            if (!focusable.length) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            previouslyFocused?.focus?.();
        };
    }, [onClose]);

    // Re-fetch balance on mount to be current (with 1 retry for resilience)
    useEffect(() => {
        if (!userId) return;
        const fetchAccess = async (retries = 1) => {
            try {
                const result = await checkFeatureAccess(userId, featureKey);
                if (result.unknown) return; // no answer is not a zero balance
                setDiamonds(result.diamonds || 0);
                if (result.passes) setPasses(result.passes);
                if (result.hasAccess) {
                    // They already have access now (maybe purchased elsewhere)
                    onAccessGranted?.();
                }
            } catch (err) {
                if (retries > 0) {
                    setTimeout(() => fetchAccess(retries - 1), 1000); // Wait 1s and retry
                }
            }
        };
        fetchAccess();
    }, [userId, featureKey]);

    // 🚌 BUS LISTENER: Keep diamond balance live in the popup
    // If diamonds change on another page/component, this updates immediately
    useEffect(() => {
        if (typeof window === 'undefined' || !userId) return;
        const refreshBalance = (event) => {
            // Try to extract newBalance from EventBus payload
            const newBal = event?.payload?.newBalance;
            if (newBal !== undefined) {
                setDiamonds(newBal);
            } else {
                checkFeatureAccess(userId, featureKey).then(result => {
                    if (!result.unknown) setDiamonds(result.diamonds || 0);
                }).catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
            }
        };
        const unsubEarned = eventBus.on(EventType.DIAMONDS_EARNED, refreshBalance);
        const unsubSpent = eventBus.on(EventType.DIAMONDS_SPENT, refreshBalance);
        return () => {
            unsubEarned();
            unsubSpent();
        };
    }, [userId, featureKey]);

    // Purchase single feature access
    const handleUnlockSingle = async () => {
        if (!userId) { setError('Please log in first'); return; }
        if (cost === null) { setError(PRICE_UNAVAILABLE); return; }
        setIsUnlocking(true);
        setError(null);

        try {
            const result = await purchaseFeatureAccess(userId, featureKey);

            if (result.success) {
                setSuccess(true);
                if (result.newBalance !== undefined) setDiamonds(result.newBalance);
                // 🚌 BUS: Notify other components of balance change + access grant
                if (typeof window !== 'undefined') {
                    // diamond-balance-refresh is dispatched by purchaseFeatureAccess
                    window.dispatchEvent(new CustomEvent('feature-access-changed', {
                        detail: { featureKey, hasAccess: true, newBalance: result.newBalance }
                    }));
                }
                setTimeout(() => {
                    onAccessGranted?.();
                    if (toast?.success) toast.success(`🎉 ${config.label} unlocked for ${config.durationHours} hours!`);
                }, 1200);
            } else {
                setError(result.error);
                if (result.alreadyHasAccess) onAccessGranted?.();
            }
        } catch (err) {
            console.warn('[FeatureGatePopup] Purchase single failed:', err);
            setError('Something went wrong. Please try again.');
        }
        setIsUnlocking(false);
    };

    // Purchase daily all-access pass
    const handleUnlockAll = async () => {
        if (!userId) { setError('Please log in first'); return; }
        if (allAccessCost === null) { setError(PRICE_UNAVAILABLE); return; }
        setIsUnlockingAll(true);
        setError(null);

        try {
            const result = await purchaseDailyUnlockAll(userId);

            if (result.success) {
                setSuccess(true);
                if (result.newBalance !== undefined) setDiamonds(result.newBalance);
                // 🚌 BUS: Notify other components of balance change + access grant
                if (typeof window !== 'undefined') {
                    // diamond-balance-refresh is dispatched by purchaseDailyUnlockAll
                    window.dispatchEvent(new CustomEvent('feature-access-changed', {
                        detail: { featureKey: 'daily_unlock_all', hasAccess: true, newBalance: result.newBalance }
                    }));
                }
                setTimeout(() => {
                    onAccessGranted?.();
                    if (toast?.success) toast.success(`🎉 All Premium Features unlocked for 24 hours!`);
                }, 1200);
            } else {
                setError(result.error);
                if (result.alreadyHasAccess) onAccessGranted?.();
            }
        } catch (err) {
            console.warn('[FeatureGatePopup] Purchase all-access failed:', err);
            setError('Something went wrong. Please try again.');
        }
        setIsUnlockingAll(false);
    };

    // Navigate to VIP membership page
    const handleGetVip = () => {
        onClose?.();
        router.push('/hub/diamond-store');
    };

    if (isVip) return null;

    return (
        <>
            <style>{`
                @keyframes fgpFadeIn { from { opacity:0; transform:scale(0.92); } to { opacity:1; transform:scale(1); } }
                @keyframes fgpSpin   { from { transform:rotate(0deg); } to { transform:rotate(360deg); } }
                @keyframes fgpPulse  { 0%,100% { transform:scale(1); } 50% { transform:scale(1.03); } }
                @keyframes fgpCheckmark { 0% { transform:scale(0) rotate(-45deg); opacity:0; } 100% { transform:scale(1) rotate(0deg); opacity:1; } }
            `}</style>

            {/* Backdrop */}
            <div
                onClick={onClose}
                style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'rgba(0,0,0,0.88)',
                    backdropFilter: 'blur(8px)',
                    WebkitBackdropFilter: 'blur(8px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 99999,
                    padding: 16,
                }}
            >
                {/* Card */}
                <div
                    ref={dialogRef}
                    onClick={e => e.stopPropagation()}
                    role="dialog"
                    aria-modal="true"
                    aria-label={`${config.label} access options`}
                    style={{
                        width: '100%',
                        maxWidth: 380,
                        background: 'linear-gradient(160deg, #3a3d42 0%, #2a2d32 12%, #1a1d22 50%, #2a2d32 88%, #3a3d42 100%)',
                        borderRadius: 18,
                        border: '3px solid #5a5e65',
                        boxShadow: '0 0 40px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.08), inset 0 -1px 0 rgba(0,0,0,0.4)',
                        overflow: 'hidden',
                        animation: 'fgpFadeIn 0.25s ease-out',
                        position: 'relative',
                    }}
                >
                    {/* Close button */}
                    <button
                        ref={closeButtonRef}
                        type="button"
                        aria-label="Close access options"
                        onClick={onClose}
                        style={{
                            position: 'absolute', top: 10, right: 10, zIndex: 10,
                            width: 44, height: 44, borderRadius: '50%',
                            background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.15)',
                            color: 'rgba(255,255,255,0.5)', fontSize: 16,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            cursor: 'pointer', lineHeight: 1,
                        }}
                    >✕</button>

                    {/* Success overlay */}
                    {success && (
                        <div style={{
                            position: 'absolute', inset: 0, zIndex: 20,
                            background: 'rgba(10,15,20,0.95)',
                            display: 'flex', flexDirection: 'column',
                            alignItems: 'center', justifyContent: 'center', gap: 12,
                        }}>
                            <div style={{
                                width: 64, height: 64, borderRadius: '50%',
                                background: 'linear-gradient(135deg, #22c55e, #16a34a)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                animation: 'fgpCheckmark 0.5s ease-out',
                                boxShadow: '0 0 30px rgba(34,197,94,0.4)',
                            }}>
                                <span style={{ fontSize: 32, color: '#fff' }}>✓</span>
                            </div>
                            <span style={{
                                fontFamily: "'Rajdhani', sans-serif", fontSize: 16,
                                fontWeight: 700, letterSpacing: '0.12em', color: '#22c55e',
                            }}>ACCESS GRANTED</span>
                        </div>
                    )}

                    {/* Try Again: the server could not confirm access. This is
                        neither a paywall nor a pass, so nothing is sold here. */}
                    {unverified && !success && (
                        <div data-gate-state="unverified" style={{
                            position: 'absolute', inset: 0, zIndex: 9,
                            background: 'rgba(10,15,20,0.97)',
                            display: 'flex', flexDirection: 'column',
                            alignItems: 'center', justifyContent: 'center', gap: 14,
                            padding: 24, textAlign: 'center',
                        }}>
                            <span style={{
                                fontFamily: "'Rajdhani', sans-serif", fontSize: 18,
                                fontWeight: 700, letterSpacing: '0.08em', color: '#e8eaed',
                            }}>{checking ? 'Checking Your Access' : 'We Could Not Confirm Your Access'}</span>
                            <span style={{ fontSize: 13, lineHeight: 1.5, color: 'rgba(255,255,255,0.65)' }}>
                                {checking
                                    ? 'One Moment.'
                                    : 'Your Membership And Passes Are Safe. Nothing Was Charged. Please Try Again.'}
                            </span>
                            <button
                                type="button"
                                onClick={() => onRetry?.()}
                                disabled={checking}
                                style={{
                                    minHeight: 44, padding: '0 28px', borderRadius: 22,
                                    background: 'linear-gradient(180deg, #3b8bf0 0%, #2374e1 100%)',
                                    border: '1px solid rgba(255,255,255,0.25)',
                                    color: '#fff', fontFamily: "'Rajdhani', sans-serif",
                                    fontSize: 15, fontWeight: 700, letterSpacing: '0.1em',
                                    cursor: checking ? 'default' : 'pointer', opacity: checking ? 0.6 : 1,
                                }}
                            >Try Again</button>
                        </div>
                    )}

                    <div style={{ padding: '20px 16px 16px' }}>
                        {/* ═══ GOLD BOX: ALL-ACCESS PASS ═══ */}
                        <div
                            onClick={!isUnlockingAll && !isUnlocking && !success ? handleUnlockAll : undefined}
                            role="button"
                            tabIndex={isUnlockingAll || isUnlocking || success ? -1 : 0}
                            aria-disabled={isUnlockingAll || isUnlocking || success}
                            aria-label={`Unlock all premium features for ${allAccessCost ?? '--'} diamonds`}
                            onKeyDown={(event) => {
                                if ((event.key === 'Enter' || event.key === ' ') && !isUnlockingAll && !isUnlocking && !success) {
                                    event.preventDefault();
                                    handleUnlockAll();
                                }
                            }}
                            style={{
                                background: 'linear-gradient(180deg, #2a2520 0%, #1a1815 100%)',
                                border: '2px solid #c9a227',
                                borderRadius: 12,
                                padding: '18px 16px',
                                marginBottom: 12,
                                cursor: isUnlockingAll || success ? 'default' : 'pointer',
                                opacity: isUnlockingAll ? 0.7 : 1,
                                position: 'relative',
                                overflow: 'hidden',
                                WebkitTapHighlightColor: 'transparent',
                            }}
                        >
                            {/* Gold LED strip */}
                            <div style={{
                                position: 'absolute', top: 0, left: '10%', right: '10%',
                                height: 2, background: '#c9a227',
                                borderRadius: '0 0 2px 2px',
                                boxShadow: '0 0 8px rgba(201,162,39,0.5)',
                            }} />

                            {/* Header */}
                            <div style={{
                                display: 'flex', alignItems: 'center', gap: 8,
                                marginBottom: 10,
                            }}>
                                <span style={{ fontSize: 18 }}>⚡</span>
                                <span style={{
                                    fontFamily: "'Rajdhani', sans-serif",
                                    fontSize: 14, fontWeight: 700, letterSpacing: '0.1em',
                                    background: 'linear-gradient(135deg, #ffd700, #c9a227)',
                                    WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
                                }}>UNLOCK ALL FEATURES</span>
                            </div>

                            {/* Price */}
                            <div style={{
                                display: 'flex', alignItems: 'center', gap: 8,
                                marginBottom: 6,
                            }}>
                                <span style={{ fontSize: 20 }}>💎</span>
                                <span style={{
                                    fontFamily: "'Rajdhani', sans-serif",
                                    fontSize: 32, fontWeight: 900,
                                    background: 'linear-gradient(180deg, #ffffff 0%, #ffd700 100%)',
                                    WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
                                }}>{allAccessCost ?? '--'}</span>
                                <span style={{
                                    fontSize: 12, fontWeight: 600,
                                    color: 'rgba(255,255,255,0.5)', letterSpacing: '0.08em',
                                }}>DIAMONDS / 24 HRS</span>
                            </div>

                            {/* Subtitle */}
                            <p style={{
                                fontSize: 11, color: 'rgba(255,255,255,0.45)',
                                margin: '0 0 12px', letterSpacing: '0.03em',
                            }}>One Pass. Every Premium Feature. All Day.</p>

                            {/* Button */}
                            <div style={{
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                gap: 8, padding: '12px 0',
                                background: 'linear-gradient(135deg, #c9a227 0%, #a8861a 100%)',
                                borderRadius: 8, border: 'none',
                                color: '#000', fontSize: 13, fontWeight: 700,
                                letterSpacing: '0.08em',
                            }}>
                                {isUnlockingAll ? (
                                    <div style={{
                                        width: 16, height: 16, border: '2px solid #000',
                                        borderTopColor: 'transparent', borderRadius: '50%',
                                        animation: 'fgpSpin 0.8s linear infinite',
                                    }} />
                                ) : <span>⚡</span>}
                                {isUnlockingAll ? 'UNLOCKING...' : 'GET ALL-ACCESS PASS'}
                            </div>
                        </div>

                        {/* ═══ BLUE BOX: SINGLE FEATURE ACCESS ═══ */}
                        <div
                            onClick={!isUnlocking && !isUnlockingAll && !success ? handleUnlockSingle : undefined}
                            role="button"
                            tabIndex={isUnlocking || isUnlockingAll || success ? -1 : 0}
                            aria-disabled={isUnlocking || isUnlockingAll || success}
                            aria-label={`Unlock ${config.label} for ${cost ?? '--'} diamonds`}
                            onKeyDown={(event) => {
                                if ((event.key === 'Enter' || event.key === ' ') && !isUnlocking && !isUnlockingAll && !success) {
                                    event.preventDefault();
                                    handleUnlockSingle();
                                }
                            }}
                            style={{
                                background: 'linear-gradient(180deg, #141a25 0%, #0d1118 100%)',
                                border: '2px solid #2374e1',
                                borderRadius: 12,
                                padding: '18px 16px',
                                marginBottom: 12,
                                cursor: isUnlocking || success ? 'default' : 'pointer',
                                opacity: isUnlocking ? 0.7 : 1,
                                position: 'relative',
                                overflow: 'hidden',
                                WebkitTapHighlightColor: 'transparent',
                            }}
                        >
                            {/* Blue LED strip */}
                            <div style={{
                                position: 'absolute', top: 0, left: '10%', right: '10%',
                                height: 2, background: '#2374e1',
                                borderRadius: '0 0 2px 2px',
                                boxShadow: '0 0 8px rgba(35,116,225,0.5)',
                            }} />

                            {/* Price */}
                            <div style={{
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                gap: 8, marginBottom: 12,
                            }}>
                                <span style={{ fontSize: 20 }}>💎</span>
                                <span style={{
                                    fontFamily: "'Rajdhani', sans-serif",
                                    fontSize: 32, fontWeight: 900,
                                    background: 'linear-gradient(180deg, #ffffff 0%, #2374e1 100%)',
                                    WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
                                }}>{cost ?? '--'}</span>
                                <span style={{
                                    fontSize: 12, fontWeight: 600,
                                    color: 'rgba(255,255,255,0.5)', letterSpacing: '0.08em',
                                }}>DIAMONDS</span>
                            </div>

                            {/* Button */}
                            <div style={{
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                gap: 8, padding: '12px 0',
                                background: 'linear-gradient(135deg, #2374e1 0%, #1a5bb8 100%)',
                                borderRadius: 8,
                                color: '#fff', fontSize: 13, fontWeight: 700,
                                letterSpacing: '0.08em',
                            }}>
                                {isUnlocking ? (
                                    <div style={{
                                        width: 16, height: 16, border: '2px solid #fff',
                                        borderTopColor: 'transparent', borderRadius: '50%',
                                        animation: 'fgpSpin 0.8s linear infinite',
                                    }} />
                                ) : <span>🔒</span>}
                                {isUnlocking ? 'UNLOCKING...' : `UNLOCK ${config.durationHours}H ACCESS`}
                            </div>

                            {/* Balance */}
                            <p style={{
                                textAlign: 'center', marginTop: 10, marginBottom: 0,
                                fontSize: 11, color: 'rgba(255,255,255,0.4)',
                                letterSpacing: '0.1em',
                            }}>YOUR BALANCE: {diamonds} 💎</p>
                        </div>

                        {/* Error message */}
                        {error && (
                            <div role="alert" style={{
                                padding: '10px 14px', marginBottom: 12,
                                background: 'rgba(239,68,68,0.1)',
                                border: '1px solid rgba(239,68,68,0.4)',
                                borderRadius: 8, textAlign: 'center',
                                fontSize: 12, color: '#ef4444', letterSpacing: '0.05em',
                            }}>{error}</div>
                        )}

                        {/* ═══ VIP LINK ═══ */}
                        <div
                            onClick={handleGetVip}
                            role="link"
                            tabIndex={0}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    handleGetVip();
                                }
                            }}
                            style={{
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                gap: 8, padding: '12px 0',
                                cursor: 'pointer',
                                WebkitTapHighlightColor: 'transparent',
                            }}
                        >
                            <span style={{ fontSize: 14 }}>👑</span>
                            <span style={{
                                fontSize: 12, color: 'rgba(255,255,255,0.55)',
                                letterSpacing: '0.05em',
                            }}>Want Unlimited?</span>
                            <span style={{
                                fontSize: 12, fontWeight: 700,
                                color: '#ffd700', letterSpacing: '0.08em',
                            }}>GET VIP →</span>
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
}
