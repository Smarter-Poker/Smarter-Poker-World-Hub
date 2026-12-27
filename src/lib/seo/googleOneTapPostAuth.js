/**
 * Lazy post-auth parity handler for Google One Tap sign-ins.
 * Loaded dynamically ONLY after a user taps Google One Tap so initial page
 * bundles (including /hub/training mobile budget) pay zero extra bytes.
 */
import { reportSignInDevice } from '../security/reportSignInDevice';
import { isFreshSignup, reportSignupConversion } from '../meta/completeRegistration';
import { PENDING_PROMO_KEY, PENDING_REFERRAL_KEY, redeemPendingSignupCodes } from '../pendingSignupCodes.mjs';
import { isInvitedDestination, newPlayerFirstScreen, playerHasReferral } from '../firstStops.mjs';
import {
  readPendingInvite,
  claimInvite,
  clearPendingInvite,
  safeClubArenaPath,
} from '../clubInvite';

export async function runGoogleOneTapPostAuth({
  user,
  accessToken,
  authMethod = 'google_one_tap',
  returnPath,
  ensureSucceeded,
  needsPhoneVerify,
  dismissedPhone,
  buildRedirectUrl,
  buildNextPath,
}) {
  if (!user || !accessToken) {
    return { targetUrl: null, needsPhoneVerify };
  }

  try {
    if (typeof reportSignInDevice === 'function') {
      reportSignInDevice(accessToken);
    }
  } catch (_) {
    /* non-blocking */
  }

  let isFresh = false;
  try {
    isFresh = typeof isFreshSignup === 'function' ? Boolean(isFreshSignup(user)) : false;
    if (isFresh && typeof reportSignupConversion === 'function') {
      reportSignupConversion({
        userId: user.id,
        email: user.email,
        authMethod,
        accessToken,
      }).catch(() => null);
    }
  } catch (_) {
    /* non-blocking */
  }

  const effectiveNeedsPhone = needsPhoneVerify || (!ensureSucceeded && isFresh && !dismissedPhone);

  // Read before the codes are redeemed, which removes them.
  let carriedCode = false;
  try {
    carriedCode = Boolean(window.localStorage.getItem(PENDING_REFERRAL_KEY) || window.localStorage.getItem(PENDING_PROMO_KEY));
  } catch (_) {
    /* storage refused */
  }

  let inviteJoinPath = null;
  let bound = null;
  try {
    // A friend, player or crew link is bound in a cookie only the server can read.
    // This door looked for club links alone, so those players lost their referrer.
    if (isFresh && typeof fetch === 'function') {
      bound = await fetch('/api/profile/signup-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ action: 'referral', accountId: user.id }),
      }).then((r) => (r.ok ? r.json() : null)).then((body) => body?.referral?.code || null).catch(() => null);
    }
    const pendingInvite = typeof readPendingInvite === 'function' ? readPendingInvite() : null;
    const pendingInviteCode = bound || pendingInvite?.code || null;

    const redeemPromise = typeof redeemPendingSignupCodes === 'function'
      ? redeemPendingSignupCodes({
          accessToken,
          userId: user.id,
          skipReferral: Boolean(isFresh && pendingInviteCode),
        }).catch(() => null)
      : Promise.resolve(null);

    if (isFresh && pendingInviteCode && typeof fetch === 'function') {
      const nextAfterStep2 = effectiveNeedsPhone
        ? buildRedirectUrl(returnPath)
        : buildNextPath(returnPath);
      try {
        await fetch('/api/profile/signup-details', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            action: 'begin',
            accountId: user.id,
            next: nextAfterStep2,
            referralExpected: pendingInviteCode,
          }),
        });
      } catch (_) {
        /* Step 2 retries begin idempotently */
      }
      await redeemPromise;
      const step2Params = new URLSearchParams({
        profile: 'social',
        next: nextAfterStep2,
        signup_referral: pendingInviteCode,
      });
      return {
        targetUrl: `/auth/signup?${step2Params.toString()}`,
        needsPhoneVerify: effectiveNeedsPhone,
      };
    }

    if (pendingInvite && typeof claimInvite === 'function') {
      const claimed = await claimInvite(accessToken, pendingInvite).catch(() => null);
      if (claimed?.success) {
        if (typeof safeClubArenaPath === 'function') {
          inviteJoinPath = safeClubArenaPath(claimed.join_path);
        }
        if (typeof clearPendingInvite === 'function') {
          clearPendingInvite();
        }
      }
    }
    await redeemPromise;
  } catch (_) {
    /* non-blocking */
  }

  const resolvedReturn = inviteJoinPath || returnPath;
  // A new player with no referral sees the tutorial and the welcome cards first
  // (Dan, 2026-12-25), then returns to the page they signed in from.
  const welcomeFirst = isFresh
    ? newPlayerFirstScreen({
        referral: carriedCode || isInvitedDestination(inviteJoinPath) || playerHasReferral({
          signals: [user.app_metadata?.signup_referral?.code],
          metadata: user.user_metadata,
        }),
        destination: buildNextPath(resolvedReturn),
      })
    : null;
  if (welcomeFirst) return { targetUrl: welcomeFirst, needsPhoneVerify: effectiveNeedsPhone };
  return {
    targetUrl: effectiveNeedsPhone
      ? buildRedirectUrl(resolvedReturn)
      : buildNextPath(resolvedReturn),
    needsPhoneVerify: effectiveNeedsPhone,
  };
}
