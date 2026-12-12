/**
 * Fair-Play Integrity Anomaly Scoring Model for Trivia Ops Watchdog & Admin.
 *
 * Prioritizes suspicious sessions and accounts BEFORE 8 PM Nightly or 1v1 PvP
 * payout settlement using deterministic, auditable thresholds:
 *   - Sub-600ms median solve speed with >=90% accuracy on multi-line GTO spots
 *   - Elevated tab-blur / clipboard-paste signals during competitive modes
 *   - Multi-account velocity / repeated integrity flags across sessions
 */

export const INTEGRITY_ANOMALY_THRESHOLDS = Object.freeze({
    impossibleMedianMs: 600,
    suspiciousMedianMs: 1100,
    highAccuracyPct: 90,
    minQuestionsForSpeedFlag: 5,
    highBlurPasteCount: 3,
    highVelocitySessionCount: 4,
});

const PAID_MODES = new Set(['nightly', 'tournament', 'tournaments', 'pvp', 'pvp_1v1', 'survival', 'endless', 'arcade']);

/**
 * Score a single session row for fair-play anomaly risk.
 * Compatible with both `trivia_integrity_review_queue_v1` RPC columns
 * (`accuracy_pct`, `avg_answer_ms`, `min_answer_ms`, `fast_correct_count`,
 * `copy_attempt_count`, `paste_attempt_count`, `tab_blur_count`) and generic
 * telemetry fixtures.
 */
export function scoreSessionIntegrityAnomaly(session) {
    if (!session || typeof session !== 'object') {
        return { riskScore: 0, tier: 'clear', reasons: [] };
    }
    const reasons = [];
    let riskScore = 0;

    const mode = String(session.mode || '').trim().toLowerCase();
    const isPaid = PAID_MODES.has(mode);
    const totalQuestions = Math.max(0, Number(session.total_questions ?? session.totalQuestions ?? 0) || 0);
    const correctCount = Math.max(0, Number(session.correct_count ?? session.correctCount ?? 0) || 0);
    const rawAccuracyPct = Number(session.accuracy_pct ?? session.accuracyPct ?? NaN);
    const accuracyPct = Number.isFinite(rawAccuracyPct)
        ? Math.max(0, Math.min(100, rawAccuracyPct))
        : (totalQuestions > 0 ? (correctCount / totalQuestions) * 100 : 0);
    const medianMs = Number(
        session.median_response_ms
        ?? session.medianResponseMs
        ?? session.avg_response_ms
        ?? session.avg_answer_ms
        ?? session.avgAnswerMs
        ?? NaN,
    );
    const minAnswerMs = Number(session.min_answer_ms ?? session.minAnswerMs ?? NaN);
    const fastCorrectCount = Math.max(0, Number(session.fast_correct_count ?? session.fastCorrectCount ?? 0) || 0);
    const blurCount = Math.max(0, Number(session.blur_count ?? session.tab_blur_count ?? 0) || 0);
    const explicitPaste = Number(session.paste_count ?? session.copy_paste_count ?? NaN);
    const rpcCopyPaste = (Number(session.paste_attempt_count ?? 0) || 0) + (Number(session.copy_attempt_count ?? 0) || 0);
    const pasteCount = Math.max(0, Number.isFinite(explicitPaste) ? explicitPaste : rpcCopyPaste);
    const rawRisk = Math.max(0, Number(session.risk_score ?? session.riskScore ?? 0) || 0);
    const hasEnoughSample = totalQuestions >= INTEGRITY_ANOMALY_THRESHOLDS.minQuestionsForSpeedFlag
        || (totalQuestions === 0 && (Number.isFinite(rawAccuracyPct) || fastCorrectCount >= 3));

    if (
        Number.isFinite(medianMs)
        && medianMs > 0
        && hasEnoughSample
        && accuracyPct >= INTEGRITY_ANOMALY_THRESHOLDS.highAccuracyPct
    ) {
        if (medianMs < INTEGRITY_ANOMALY_THRESHOLDS.impossibleMedianMs) {
            riskScore += 55;
            reasons.push(`Sub-${INTEGRITY_ANOMALY_THRESHOLDS.impossibleMedianMs}ms Median (${Math.round(medianMs)}ms) At ${Math.round(accuracyPct)}% Accuracy`);
        } else if (medianMs < INTEGRITY_ANOMALY_THRESHOLDS.suspiciousMedianMs) {
            riskScore += 25;
            reasons.push(`Rapid Median Solve (${Math.round(medianMs)}ms) At ${Math.round(accuracyPct)}% Accuracy`);
        }
    } else if (
        fastCorrectCount >= 3
        && Number.isFinite(minAnswerMs)
        && minAnswerMs > 0
        && minAnswerMs < INTEGRITY_ANOMALY_THRESHOLDS.impossibleMedianMs
    ) {
        riskScore += 45;
        reasons.push(`${fastCorrectCount} Ultra-Fast Correct Answers (Min ${Math.round(minAnswerMs)}ms)`);
    }

    if (pasteCount > 0) {
        riskScore += isPaid ? 35 : 20;
        reasons.push(`Clipboard Signal (${pasteCount}) In ${mode || 'session'}`);
    }

    if (blurCount >= INTEGRITY_ANOMALY_THRESHOLDS.highBlurPasteCount) {
        riskScore += isPaid ? 30 : 15;
        reasons.push(`Repeated Tab Blur (${blurCount}) During Active Play`);
    }

    if (rawRisk >= 70) {
        riskScore = Math.max(riskScore, Math.min(100, Math.round(rawRisk)));
        if (reasons.length === 0) reasons.push(`Server Integrity Risk Score ${Math.round(rawRisk)}`);
    } else if (rawRisk >= 40) {
        riskScore += 20;
        if (reasons.length === 0) reasons.push(`Elevated Integrity Risk Score ${Math.round(rawRisk)}`);
    }

    if (isPaid && riskScore > 0) {
        riskScore = Math.min(100, riskScore + 10);
    }

    const tier = riskScore >= 75 ? 'critical' : riskScore >= 45 ? 'high' : riskScore >= 20 ? 'watch' : 'clear';
    return {
        sessionId: session.session_id || session.sessionId || session.id || null,
        userId: session.user_id || session.userId || null,
        mode: mode || 'unknown',
        riskScore: Math.min(100, riskScore),
        tier,
        reasons,
    };
}

/**
 * Score a full integrity queue into prioritized operator review tiers.
 */
export function scoreIntegrityAnomalies({ flaggedSessions = [], userAggregates = [] } = {}) {
    const scoredSessions = (Array.isArray(flaggedSessions) ? flaggedSessions : [])
        .map(scoreSessionIntegrityAnomaly)
        .filter((s) => s.tier !== 'clear')
        .sort((a, b) => b.riskScore - a.riskScore);

    const velocityUsers = (Array.isArray(userAggregates) ? userAggregates : [])
        .filter((u) => {
            const count = Number(u?.flagged_sessions ?? u?.flaggedSessions ?? u?.signal_count ?? 0) || 0;
            return count >= INTEGRITY_ANOMALY_THRESHOLDS.highVelocitySessionCount;
        })
        .map((u) => ({
            userId: u.user_id || u.userId || null,
            flaggedSessions: Number(u?.flagged_sessions ?? u?.flaggedSessions ?? u?.signal_count ?? 0) || 0,
            maxRiskScore: Number(u?.max_risk_score ?? u?.maxRiskScore ?? 0) || 0,
        }));

    return {
        criticalCount: scoredSessions.filter((s) => s.tier === 'critical').length,
        highCount: scoredSessions.filter((s) => s.tier === 'high').length,
        watchCount: scoredSessions.filter((s) => s.tier === 'watch').length,
        velocityAlertCount: velocityUsers.length,
        topSessions: scoredSessions.slice(0, 20),
        velocityUsers: velocityUsers.slice(0, 10),
    };
}

export default scoreIntegrityAnomalies;
