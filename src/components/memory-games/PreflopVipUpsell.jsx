/**
 * PREFLOP VIP UPSELL (2026-11-28)
 *
 * The "Go VIP" panel on the Preflop Charts menu and the Stripe checkout it
 * starts. Only a signed-in player the header stats confirmed is NOT VIP ever
 * sees it, so pages/hub/memory-games.js loads this module on demand
 * (next/dynamic) instead of shipping the checkout stack (checkout
 * authorization, durable request ids, verified checkout URLs, the VIP kit
 * and the store catalog, ~24 KB gzip) to every visitor's first load.
 *
 * The markup, copy, request and error handling moved here unchanged from
 * memory-games.js. The page still owns the shared notice state, so starting
 * checkout clears a menu notice exactly as before and a checkout notice
 * still renders only inside this panel.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  boundedCommerceFetch,
  COMMERCE_REQUEST_TIMEOUT_MS,
} from '../../lib/store/boundedCommerceFetch';
import {
  getOrCreateCommerceRequestId,
  replaceCommerceRequestId,
} from '../../lib/store/checkoutIntentStore';
import {
  checkoutRequestReplacementRequired,
  normalizeVerifiedCheckoutSession,
  subscriptionCheckoutOfferConfirmation,
} from '../../lib/store/verifiedCheckoutUrl.mjs';
import { getVerifiedCheckoutAuthorization } from '../../lib/store/checkoutAuthorization';
import { VIP_MONTHLY_VERSION } from '../../lib/store/vipSignupPromo.mjs';
import {
  VIP_CHECKOUT_AUTO_RETRY_DELAY_MS,
  shouldAutoRetryVipCheckout,
  waitForCheckoutRetry,
} from '../../lib/store/vipCheckoutRetry.mjs';
import { useVipIntroOffer } from '../../lib/store/useVipIntroOffer';
import { VIP_INTRO_VERIFY_REASON } from '../../lib/store/vipIntroPrompt.mjs';
import {
  VipCta,
  VipPricePlate,
  VipSeal,
  vipIntroPlateProps,
  vipKitStyles as vipKit,
  VipPhoneOfferGate,
} from '../vip/VipKit';
import { VIP_INTRO_OFFER } from '../../lib/store/vipIntroOffer.mjs';
import { leaveForCheckout } from '../../lib/store/leaveForCheckout.mjs';
import { VIP_MEMBERSHIP } from '../../data/diamondStoreData';

export default function PreflopVipUpsell({
  userId,
  router,
  requireOnline,
  haptic,
  gameNotice,
  setGameNotice,
}) {
  const vipIntro = useVipIntroOffer(userId || null);
  const [vipCheckoutPending, setVipCheckoutPending] = useState(false);
  const vipCheckoutRef = useRef(false);
  const vipCheckoutAbortRef = useRef(null);

  useEffect(
    () => () => {
      const activeRequest = vipCheckoutAbortRef.current;
      vipCheckoutAbortRef.current = null;
      activeRequest?.abort();
    },
    []
  );

  // Handle VIP upgrade - initiate Stripe checkout for VIP subscription
  const requiresBankrollChallengeConfirm =
    vipIntro.eligible === true &&
    vipIntro.bankrollChallenge?.requiresTargetIncreaseConfirmation === true;
  const handleVipUpgrade = useCallback(async () => {
    if (!userId) {
      router.push('/auth/login?redirect=/hub/preflop-charts');
      return;
    }
    if (!requireOnline()) return;
    if (requiresBankrollChallengeConfirm) {
      router.push('/hub/vip-membership/monthly');
      return;
    }

    if (vipCheckoutRef.current) return;
    vipCheckoutRef.current = true;
    setVipCheckoutPending(true);
    setGameNotice(null);
    const requestController = new AbortController();
    vipCheckoutAbortRef.current = requestController;
    let commerceIntent = null;
    let checkoutRequestId = null;
    try {
      const expectedAccountId = userId;
      // $1 first month: reviewed terms carry it only when the server already
      // confirmed this account is eligible; the API re-decides and refuses a
      // checkout whose amount due today differs.
      const offerConfirmation = subscriptionCheckoutOfferConfirmation(
        expectedAccountId,
        vipIntro.eligible === true
          ? { ...VIP_MEMBERSHIP.monthly, introCents: VIP_INTRO_OFFER.firstPeriodCents }
          : VIP_MEMBERSHIP.monthly
      );
      if (!offerConfirmation) {
        throw new Error('The Current VIP Offer Could Not Be Verified. Review It And Try Again.');
      }
      const authorization = await getVerifiedCheckoutAuthorization(expectedAccountId, {
        signal: requestController.signal,
      });
      if (!authorization) {
        throw new Error('Your Signed-In Account Changed. Review This Purchase Again.');
      }

      commerceIntent = {
        scope: 'preflop-vip-monthly',
        userId: expectedAccountId,
        paymentMethod: 'card',
        intent: { plan: 'monthly' },
      };
      checkoutRequestId = getOrCreateCommerceRequestId(commerceIntent);
      const requestCheckout = () =>
        boundedCommerceFetch(
          '/api/store/create-checkout-session',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Checkout-Request-ID': checkoutRequestId,
              'X-VIP-Terms': VIP_MONTHLY_VERSION,
              Authorization: `Bearer ${authorization.accessToken}`,
            },
            signal: requestController.signal,
            body: JSON.stringify({
              type: 'subscription',
              // The server owns price resolution; the browser sends only
              // the plan key accepted by create-checkout-session.
              items: [{ plan: 'monthly' }],
              offerConfirmation,
              cancelUrl: `${window.location.origin}/hub/preflop-charts?vip_canceled=true`,
            }),
          },
          COMMERCE_REQUEST_TIMEOUT_MS
        );

      let response = await requestCheckout();
      let result = await response.json().catch(() => null);
      if ((!response.ok || !result?.success) && shouldAutoRetryVipCheckout(response.status, result)) {
        await waitForCheckoutRetry(VIP_CHECKOUT_AUTO_RETRY_DELAY_MS, requestController.signal);
        response = await requestCheckout();
        result = await response.json().catch(() => null);
      }
      if (
        (!response.ok || !result?.success) &&
        response.status === 409 &&
        result?.error?.code === 'CHECKOUT_EXPIRED' &&
        checkoutRequestId
      ) {
        checkoutRequestId = replaceCommerceRequestId({
          ...commerceIntent,
          expectedRequestId: checkoutRequestId,
        });
        response = await requestCheckout();
        result = await response.json().catch(() => null);
      }
      if (!response.ok || !result?.success) {
        const checkoutError = new Error(
          result?.error?.message || `Request Failed (${response.status})`
        );
        checkoutError.code = result?.error?.code || null;
        throw checkoutError;
      }

      const checkoutSession = normalizeVerifiedCheckoutSession(
        result,
        checkoutRequestId,
        offerConfirmation
      );
      if (!checkoutSession) {
        throw new Error('Checkout Session Could Not Be Bound To This Purchase Request.');
      }
      const confirmedAuthorization = await getVerifiedCheckoutAuthorization(expectedAccountId, {
        signal: requestController.signal,
      });
      if (!confirmedAuthorization) {
        throw new Error('Your Signed-In Account Changed. The Checkout Link Was Not Opened.');
      }
      // Retain the durable identity through navigation. If the browser
      // loses Stripe's return, the same intent can recover this session.
      // A refusal returns null and navigates nothing. Swallowed, the shopper saw
      // a redirect toast, a re-enabled button and no redirect, with the durable
      // request still claimed. It is an error, so it takes the error path.
      if (!leaveForCheckout(checkoutSession.url)) {
        throw new Error('The Checkout Page Could Not Be Opened. Please Try Again.');
      }
    } catch (error) {
      if (error?.name === 'AbortError') return;
      if (checkoutRequestReplacementRequired(error) && commerceIntent && checkoutRequestId) {
        try {
          replaceCommerceRequestId({
            ...commerceIntent,
            expectedRequestId: checkoutRequestId,
          });
        } catch (replacementError) {
          error = replacementError;
        }
      }
      // The VIP page owns the explicit change-card confirmation and the
      // latest server-priced offer. Never silently opt into another charge.
      if (!requestController.signal.aborted && error?.code === 'BANKROLL_CHALLENGE_VIP_CONFIRMATION_REQUIRED') {
        router.push('/hub/vip-membership/monthly');
        return;
      }
      if (!requestController.signal.aborted && [
        'SUBSCRIPTION_CHECKOUT_EXISTS',
        'VIP_INTRO_CHANGE_PAYMENT',
        'VIP_INTRO_OFFER_USED', 'VIP_INTRO_OFFER_AVAILABLE',
      ].includes(error?.code)) {
        router.push('/hub/vip-membership');
        return;
      }
      console.warn('[MemoryGames] VIP upgrade error:', error);
      setGameNotice({
        type: 'warning',
        context: 'checkout',
        message: error?.message || 'VIP checkout could not start. Please try again.',
      });
    } finally {
      if (vipCheckoutAbortRef.current === requestController) {
        vipCheckoutAbortRef.current = null;
        vipCheckoutRef.current = false;
        setVipCheckoutPending(false);
      }
    }
  }, [router, userId, requireOnline, setGameNotice, vipIntro.eligible, requiresBankrollChallengeConfirm]);

  return (
    <VipPhoneOfferGate accountId={userId || null} className="preflop-vip-upgrade">
      <section
        className={`${vipKit.kit} ${vipKit.frame} ${vipKit.prompt} preflop-vip-upgrade`}
        aria-labelledby="preflop-vip-title"
        data-vip-upgrade-prompt=""
      >
        <div className={vipKit.promptHead}>
          <VipSeal />
          <div>
            <h3 id="preflop-vip-title" className={vipKit.promptTitle}>
              Go VIP
            </h3>
            <p className={vipKit.promptCopy}>
              Unlock Verified AI Scenario Generation And Other VIP Features.
            </p>
          </div>
        </div>
        {/* The price this account pays: $1 First Month only when the
            server confirmed it (vipIntro.display); checkout decides again. */}
        <VipPricePlate
          compact
          {...vipIntroPlateProps(
            vipIntro.display
              ? 'intro'
              : vipIntro.reason === VIP_INTRO_VERIFY_REASON
                ? 'verify'
                : 'regular'
          )}
        />
        <VipCta
          onClick={() => {
            haptic('light');
            handleVipUpgrade();
          }}
          disabled={vipCheckoutPending}
          sub={vipIntro.display ? 'Includes 500 Diamonds + 25 Chips. Then $20/Month, Cancel Anytime After The First 10 Days Of Activation.' : 'Cancel Anytime After The First 10 Days Of Activation.'}
        >
          {vipCheckoutPending
            ? 'Opening Checkout...'
            : vipIntro.display
              ? 'Go VIP - $1 First Month'
              : 'Go VIP - $20/Month'}
        </VipCta>
        {gameNotice?.context === 'checkout' && (
          <div className="preflop-vip-notice" role="status">
            <span>{gameNotice.message}</span>
            <button
              type="button"
              onClick={() => setGameNotice(null)}
              aria-label="Dismiss Checkout Message"
            >
              Dismiss
            </button>
          </div>
        )}
      </section>
    </VipPhoneOfferGate>
  );
}
