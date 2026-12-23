/**
 * useVIP — Centralized VIP Status Hook
 * ═══════════════════════════════════════════════════════════════════════
 * Single source of truth for VIP status across the entire app.
 * Returns AvatarContext.isVip, the server's answer, unchanged.
 *
 * EVERY component that needs VIP status MUST use this hook instead of:
 *   - DiamondEngine.isVIP()
 *   - Direct profiles.is_vip queries
 *   - getAuthUser().user_metadata.is_vip
 *
 * The underlying truth chain:
 *   AvatarContext → /api/vip/check-status (service role key) → profiles.is_vip
 * ═══════════════════════════════════════════════════════════════════════
 */

import { useAvatar } from '../contexts/AvatarContext';

/**
 * @returns {{ isVip: boolean, vipHint: boolean, user: object|null, userId: string|null, initializing: boolean, vipResolved: boolean }}
 */
export default function useVIP() {
  const { user, isVip: contextIsVip, vipResolved, vipHint, initializing } = useAvatar();

  // ═══════════════════════════════════════════════════════════════════
  // isVip IS THE SERVER'S ANSWER AND NOTHING ELSE (2026-12-22).
  //
  // This hook used to return isVip = true while auth was settling whenever
  // localStorage['sp-vip-status'] === 'true' ("optimistic cache"). Any caller
  // that read isVip without first waiting on `initializing` was unlocked by a
  // value typed into devtools. The reason for the seed, not flashing a paywall
  // at a real VIP, is met by `initializing` below, which stays true until the
  // server has answered.
  //
  // `vipHint` is what the device remembers. Use it to DRAW (a badge, a menu
  // row) a moment early. Never use it to open a feature or skip a charge.
  // Pinned by __tests__/no-gate-grants-from-the-device.law.test.mjs.
  // ═══════════════════════════════════════════════════════════════════
  const isVip = contextIsVip === true;

  // ═══════════════════════════════════════════════════════════════════
  // BUGFIX (2026-08-12): a signed-in user whose VIP answer has not landed
  // yet is UNKNOWN, not not-VIP.
  //
  // AvatarContext keeps two separate flags on purpose. `initializing` means
  // auth has settled; `vipResolved` means /api/vip/check-status has answered.
  // Its own comment is explicit: consumers that must not paywall a real VIP
  // should wait on vipResolved, because "an unresolved VIP state means
  // unknown, not no". isVip is hard-coded false until that answer lands (it
  // must not be seeded from the devtools-writable localStorage cache).
  //
  // This hook never exposed vipResolved, so the two consumers that gate on
  // readiness -- StrategyTrivia and useVIPGate -- could only wait on
  // `initializing`, which goes false ~1s early. Measured on production
  // against a VIP account, the trivia start button was enabled at t=1054ms
  // while isVip was still false and only flipped true at t=2060ms. Clicking
  // inside that window took StrategyTrivia's `if (!isVip && entryCost > 0)`
  // branch and charged a paying member 10 diamonds -- four such game_cost
  // rows are in diamond_transactions -- while the Diamond Cost modal
  // promises VIP members unlimited free games.
  //
  // Folding the unknown state into the initializing flag we report fixes
  // every current consumer without touching a single call site. Both are VIP
  // gates, where "unknown" must behave as "keep waiting", never as "charge
  // them". isVip itself is the server's answer only (see above).
  // ═══════════════════════════════════════════════════════════════════
  const vipUnknown = Boolean(user?.id) && vipResolved === false;
  const effectiveInitializing = initializing || vipUnknown;

  return {
    isVip,
    // Display only. See above.
    vipHint: vipHint === true,
    user,
    userId: user?.id || null,
    initializing: effectiveInitializing,
    // Exposed so callers can distinguish "auth still settling" from
    // "auth done, VIP answer still in flight" when they need to.
    vipResolved,
  };
}
