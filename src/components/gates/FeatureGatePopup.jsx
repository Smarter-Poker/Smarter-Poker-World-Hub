/**
 * ═══════════════════════════════════════════════════════════════════════════
 * FEATURE GATE POPUP — Action-Interceptor Upgrade Modal
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Shows a premium metallic popup when non-VIP users attempt to USE
 * gated functionality (search, interact, etc). Users can explore pages
 * freely but this pops up on action attempts.
 * 
 * Built from the VIP offer kit (#SMARTERDESIGN): the price for this account,
 * the wall's own rows for this feature, then the Diamond passes at the prices and
 * lengths the server sends with the gate's answer (`passes`). The 7-day pass is
 * offered only when the server's catalog has it.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useEffect, useCallback } from 'react';
import useVIP from '../../hooks/useVIP';
import useServerFeatureAccess, { GATE_STATUS } from '../../hooks/useServerFeatureAccess';
import toast from '../../stores/toastStore';
import { VipCta, VipDialog, VipGhost, VipIntroPrice, VipMonthlyCta, VipWallRows, vipKitStyles as kit } from '../vip/VipKit';
import { vipWallGateRowIds } from '../../data/vipWall';
import { PASSES_NOT_SOLD, PASS_HOURS, passLength, passLengthName } from '../../content/product/passes.mjs';
import { eventBus, EventType } from '../../engine/EventBus';
import {
    checkFeatureAccess,
    purchaseFeatureAccess,
    purchaseDailyUnlockAll,
    purchaseWeeklyUnlockAll,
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
            const hours = Math.floor(diff / (1000 * 60 * 60));
            const d = Math.floor(hours / 24);
            const h = hours % 24;
            const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60)).toString().padStart(2, '0');
            const s = Math.floor((diff % (1000 * 60)) / 1000).toString().padStart(2, '0');
            // A week pass counts in days; the last 24 hours count to the second.
            setTimeLeft(d > 0 ? `${d}d ${h}h ${m}m` : `${h}h ${m}m ${s}s`);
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
// FEATURE GATE POPUP COMPONENT
// ═══════════════════════════════════════════════════════════════════════════
export default function FeatureGatePopup({ userId, featureKey, featureName, diamonds: initialDiamonds, passes: initialPasses = null, onClose, onAccessGranted, unverified = false, checking = false, onRetry }) {
    // The key still opens VIP card backs; the pass it was named after is not sold.
    const notSold = PASSES_NOT_SOLD.includes(featureKey);
    const config = (!notSold && FEATURE_CONFIG[featureKey]) || { label: featureName || 'Premium Feature' };

    const { isVip } = useVIP();

    const [diamonds, setDiamonds] = useState(initialDiamonds || 0);
    // What the server charges. Until it says, no price is shown and nothing is sold.
    const [fetchedPasses, setPasses] = useState(null);
    const passes = fetchedPasses || initialPasses;
    const cost = passes?.feature?.cost ?? null;
    const allAccessCost = passes?.allAccess?.cost ?? null;
    const weekPass = passes?.allAccessWeek ?? null;
    const featureHours = passes?.feature?.durationHours ?? PASS_HOURS;
    const allAccessHours = passes?.allAccess?.durationHours ?? PASS_HOURS;
    const [isUnlocking, setIsUnlocking] = useState(false);
    const [unlockingAll, setUnlockingAll] = useState(null); // 'day' | 'week' | null
    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(null); // the length bought: "24-Hour", "7-Day"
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
        if (!userId) { setError('Please Sign In First'); return; }
        if (cost === null) { setError(PRICE_UNAVAILABLE); return; }
        setIsUnlocking(true);
        setError(null);

        try {
            const result = await purchaseFeatureAccess(userId, featureKey);

            if (result.success) {
                const hours = result.durationHours ?? featureHours;
                setSuccess(passLengthName(hours));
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
                    if (toast?.success) toast.success(`🎉 ${config.label} Unlocked For ${passLength(hours)}!`);
                }, 1200);
            } else {
                setError(result.error);
                if (result.alreadyHasAccess) onAccessGranted?.();
            }
        } catch (err) {
            console.warn('[FeatureGatePopup] Purchase single failed:', err);
            setError('Something Went Wrong. Please Try Again.');
        }
        setIsUnlocking(false);
    };

    // Purchase an All-Access pass. The server writes both lengths under
    // 'daily_unlock_all', so that is the key announced for either.
    const buyAllAccess = async (which, pass, purchase) => {
        setUnlockingAll(which);
        setError(null);

        try {
            const result = await purchase(userId);

            if (result.success) {
                const length = passLength(result.durationHours ?? pass.durationHours);
                setSuccess(passLengthName(result.durationHours ?? pass.durationHours));
                if (result.newBalance !== undefined) setDiamonds(result.newBalance);
                // 🚌 BUS: Notify other components of balance change + access grant
                if (typeof window !== 'undefined') {
                    // diamond-balance-refresh is dispatched by purchaseFeatureAccess
                    window.dispatchEvent(new CustomEvent('feature-access-changed', {
                        detail: { featureKey: 'daily_unlock_all', hasAccess: true, newBalance: result.newBalance }
                    }));
                }
                setTimeout(() => {
                    onAccessGranted?.();
                    if (toast?.success) toast.success(`🎉 All Premium Features Unlocked For ${length}!`);
                }, 1200);
            } else {
                setError(result.error);
                if (result.alreadyHasAccess) onAccessGranted?.();
            }
        } catch (err) {
            console.warn('[FeatureGatePopup] Purchase all-access failed:', err);
            setError('Something Went Wrong. Please Try Again.');
        }
        setUnlockingAll(null);
    };

    const handleUnlockAll = () => {
        if (!userId) { setError('Please Sign In First'); return; }
        if (allAccessCost === null) { setError(PRICE_UNAVAILABLE); return; }
        return buyAllAccess('day', passes.allAccess, purchaseDailyUnlockAll);
    };

    // Only reachable from a button the server's own catalog row put there.
    const handleUnlockWeek = () => {
        if (!userId) { setError('Please Sign In First'); return; }
        return buyAllAccess('week', weekPass, purchaseWeeklyUnlockAll);
    };

    if (isVip) return null;

    // Some features open with VIP or the All-Access pass and have no pass of their own.
    const noOwnPass = notSold || (passes ? passes.feature === null : !FEATURE_CONFIG[featureKey]);
    const busy = isUnlocking || Boolean(unlockingAll) || Boolean(success);

    /* The server could not confirm access. This is neither a paywall nor a
       pass, so nothing is sold here. */
    if (unverified && !success) {
        return (
            <VipDialog open onClose={onClose} parent="Premium Access" title={config.label} closeLabel="Close Access Options">
                <div data-gate-state="unverified">
                    <p className={kit.dialogLead}>
                        <strong>{checking ? 'Checking Your Access' : 'We Could Not Confirm Your Access'}</strong>
                        <br />
                        {checking ? 'One Moment.' : 'Your Membership And Passes Are Safe. Nothing Was Charged. Please Try Again.'}
                    </p>
                </div>
                <VipCta onClick={() => onRetry?.()} disabled={checking}>Try Again</VipCta>
            </VipDialog>
        );
    }

    if (success) {
        return (
            <VipDialog open onClose={onClose} parent="Premium Access" title="Access Granted" closeLabel="Close Access Options">
                <p className={kit.dialogLead} role="status">Your {success} Pass Is Active.</p>
            </VipDialog>
        );
    }

    return (
        <VipDialog open onClose={onClose} parent="Premium Access" title={config.label} closeLabel="Close Access Options">
            <VipIntroPrice accountId={userId} compact />
            {/* What VIP gives is read from the one list, src/data/vipWall.js. */}
            <VipWallRows ids={vipWallGateRowIds(featureKey)} onNavigate={onClose} />
            <div className={kit.dialogActions}>
                <VipMonthlyCta accountId={userId} onNavigate={onClose} />
                <div className={noOwnPass && !weekPass ? undefined : kit.dialogPair}>
                    {!noOwnPass && <VipGhost onClick={handleUnlockSingle} disabled={busy} sub={`This Feature, ${passLength(featureHours)}`}>
                        {isUnlocking ? 'Unlocking...' : <><span>{cost ?? '--'}</span> Diamonds</>}
                    </VipGhost>}
                    <VipGhost onClick={handleUnlockAll} disabled={busy} sub={`Every Hub Feature, ${passLength(allAccessHours)}`}>
                        {unlockingAll === 'day' ? 'Unlocking...' : <><span>{allAccessCost ?? '--'}</span> Diamonds</>}
                    </VipGhost>
                    {weekPass && <VipGhost onClick={handleUnlockWeek} disabled={busy} sub={`All Access, ${passLength(weekPass.durationHours)}`}>
                        {unlockingAll === 'week' ? 'Unlocking...' : <><span>{weekPass.cost}</span> Diamonds</>}
                    </VipGhost>}
                </div>
            </div>
            <p className={kit.promptCopy} style={{ textAlign: 'center' }}>Your Balance: {Number(diamonds).toLocaleString()} Diamonds</p>
            {error && <p role="alert" style={{ margin: 0, color: '#ff8a93', textAlign: 'center', fontSize: 14 }}>{error}</p>}
        </VipDialog>
    );
}
