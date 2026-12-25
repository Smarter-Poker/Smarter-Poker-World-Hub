/**
 * useVIPGate — Feature-Level VIP Gating Hook
 * ═══════════════════════════════════════════════════════════════════════════
 * Returns access status for a specific feature based on the VIP feature matrix.
 * 
 * The answer comes from the server (GET /api/gates/feature-access) through
 * useServerFeatureAccess. Nothing saved on the device can produce `allowed`.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useCallback } from 'react';
import { VIP_FEATURE_MATRIX } from '../config/vip-feature-matrix';
import useServerFeatureAccess, { GATE_STATUS } from './useServerFeatureAccess';

/**
 * The pass that opens a feature, where it is not the feature's own name. The
 * Bankroll tools are sold as Bankroll Manager Pro, and the routes behind them ask
 * for that key: asking for 'bankroll_manager' refused a player who had paid.
 */
const PASS_KEY = Object.freeze({ 'bankroll-manager': 'bankroll_pro' });

/**
 * @param {string} featureKey - Key from VIP_FEATURE_MATRIX (e.g., 'gto-training', 'bankroll-manager')
 * @returns {{ 
 *   allowed: boolean, 
 *   gateType: string, 
 *   isVip: boolean, 
 *   hasDayPass: boolean,
 *   loading: boolean,
 *   featureConfig: object|null,
 *   showUpgradeModal: function,
 *   upgradePopup: object|null, props for FeatureGatePopup while it should be open
 * }}
 */
export default function useVIPGate(featureKey) {
    const [upgradeModalVisible, setUpgradeModalVisible] = useState(false);

    const featureConfig = VIP_FEATURE_MATRIX[featureKey] || null;
    const gateType = featureConfig?.gate || 'FREE';
    const isFree = gateType === 'FREE';

    // THE SERVER DECIDES (2026-12-22). This hook used to take `isVip` from
    // useVIP (seeded from localStorage while auth settled, and from a cached
    // proof when the VIP request failed) and treated a failed pass read as
    // "no access", which showed a paying member the upgrade screen. Both
    // answers now come from one server call; see useServerFeatureAccess.
    const dayPassKey = PASS_KEY[featureKey] || String(featureKey || '').replace(/-/g, '_');
    const access = useServerFeatureAccess(dayPassKey, { enabled: !isFree });

    const isVip = !isFree && access.isVip === true;
    // The server grants on a pass for this feature or on the All-Access pass,
    // which opens every Hub feature, including one that sells no pass of its own.
    const hasDayPass = !isFree && !isVip && access.isTrial !== true && access.status === GATE_STATUS.GRANTED;
    // The free first week opens every VIP feature, whether or not a pass is sold for it.
    const isTrial = !isFree && access.isTrial === true && access.status === GATE_STATUS.GRANTED;
    const allowed = isFree || isVip || isTrial || hasDayPass;

    // `unknown` (the server did not answer) is reported as still loading: the
    // hook keeps asking by itself, and a screen that waits on `loading` never
    // shows an upgrade prompt to somebody the server has not refused.
    const unverified = !isFree && access.status === GATE_STATUS.UNKNOWN;
    const loading = !isFree && (access.status === GATE_STATUS.LOADING || unverified);

    const { status, recheck, userId, diamonds, passes } = access;
    const showUpgradeModal = useCallback(() => {
        if (isFree) return;
        // The upgrade prompt opens only on the server's "no".
        if (status === GATE_STATUS.DENIED) {
            setUpgradeModalVisible(true);
            return;
        }
        if (status === GATE_STATUS.GRANTED) return;
        recheck().then((next) => {
            if (next.status === GATE_STATUS.DENIED) setUpgradeModalVisible(true);
        });
    }, [isFree, status, recheck]);

    const hideUpgradeModal = useCallback(() => {
        setUpgradeModalVisible(false);
    }, []);

    // A purchase is a reason to ask the server again, not an answer.
    const onAccessGranted = useCallback(() => {
        setUpgradeModalVisible(false);
        recheck();
    }, [recheck]);

    return {
        allowed,
        gateType,
        isVip,
        hasDayPass,
        isTrial,
        trialEndsAt: isTrial ? access.trialEndsAt || null : null,
        loading,
        unverified,
        retry: recheck,
        featureConfig,
        showUpgradeModal,
        upgradePopup: upgradeModalVisible && !allowed
            ? { userId, featureKey: dayPassKey, diamonds, passes, onClose: hideUpgradeModal, onAccessGranted }
            : null,
    };
}
