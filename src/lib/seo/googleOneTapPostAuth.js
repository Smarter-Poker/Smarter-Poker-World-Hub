/**
 * Lazy post-auth parity handler for Google One Tap sign-ins.
 * Loaded dynamically ONLY after a user taps Google One Tap so initial page
 * bundles (including /hub/training mobile budget) pay zero extra bytes.
 */
import { reportSignInDevice } from '../security/reportSignInDevice';
import { isFreshSignup, reportSignupConversion } from '../meta/completeRegistration';
import { redeemPendingSignupCodes } from '../pendingSignupCodes.mjs';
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

  let inviteJoinPath = null;
  try {
    const pendingInvite = typeof readPendingInvite === 'function' ? readPendingInvite() : null;
    const pendingInviteCode = pendingInvite?.code || null;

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
  return {
    targetUrl: effectiveNeedsPhone
      ? buildRedirectUrl(resolvedReturn)
      : buildNextPath(resolvedReturn),
    needsPhoneVerify: effectiveNeedsPhone,
  };
}
