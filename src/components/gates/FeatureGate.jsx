/**
 * FEATURE GATE COMPONENT — REDESIGNED: Transparent Wrapper
 * ═══════════════════════════════════════════════════════════════════════
 * 
 * CRITICAL CHANGE (March 6, 2026):
 *   OLD BEHAVIOR: Blocked entire page content behind a paywall.
 *   NEW BEHAVIOR: ALWAYS renders children. Pages are visible and
 *   explorable by all users. Gating is now handled at the ACTION level
 *   via the useFeatureGate hook in FeatureGatePopup.jsx.
 * 
 * This component is now a transparent passthrough wrapper. It exists
 * solely for backward compatibility so existing <FeatureGate> tags
 * don't break. The actual gating logic has moved to useFeatureGate().
 * 
 * WHO DECIDES (2026-12-22): the server. useFeatureGate asks
 * GET /api/gates/feature-access and opens only on its "granted". The
 * "triple-fallback VIP check" this header used to describe (AvatarContext,
 * then a value in localStorage, then auth user metadata) is gone: the last
 * two can be written by the person using the browser. A slow or failed
 * answer is a Try Again state, never a paywall and never a pass.
 * ═══════════════════════════════════════════════════════════════════════
 */

export default function FeatureGate({ children }) {
    // Always render children — gating is now action-level, not page-level
    return <>{children}</>;
}
