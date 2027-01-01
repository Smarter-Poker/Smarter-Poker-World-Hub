import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { VipClubClaim } from '../vip/VipClubClaim';

import styles from './CheckoutStatusPanel.module.css';
import { marketplaceCopy } from '../../lib/store/marketplaceCopy';
import { checkoutReceiptHref } from '../../lib/store/checkoutReconciliation';
import { formatUsdCents } from '../../lib/store/formatStoreMoney.mjs';

import { CUSTOM_AVATAR_CREATION_OPEN } from '../../content/product/passes.mjs';
import { VIP_SIGNUP_PROMO_COPY } from '../../lib/store/vipSignupPromo.mjs';

// The creator opens over the receipt, never on another page, and it asks the
// server for access itself. A shopper who never opens it never downloads it.
const AvatarCreator = dynamic(() => import('../avatars/AvatarSelectorModal'), { ssr: false });

/** A receipt the server verified for this shopper's own VIP, delivered now. */
export function offersVipAvatar(state, open = CUSTOM_AVATAR_CREATION_OPEN) {
  if (!open) return false;
  const receipt = state?.receipt;
  if (receipt?.orderSource !== 'vip') return false; // Monthly and Lifetime.
  return receipt.vipSignup ? !!receipt.vipSignup.vipThrough : state.status === 'complete';
}

const COPY = {
  refunded: {
    eyebrow: 'VIP Signup Canceled',
    title: '$1 Refunded',
    body: VIP_SIGNUP_PROMO_COPY.reusedRefund,
    mark: 'Refunded',
  },
  verifying: {
    eyebrow: 'Transaction Seal',
    title: 'Verifying Your Purchase',
    body: 'Your Payment Return Is Secure. We Are Confirming The Session Before Showing A Receipt.',
    mark: 'Checking',
  },
  pending: {
    eyebrow: 'Payment Received',
    title: 'Fulfillment Is Processing',
    body: 'Stripe Confirmed The Checkout. Your Balance, Membership, Or Order Will Update As Soon As The Signed Webhook Finishes.',
    mark: 'Processing',
  },
  complete: {
    eyebrow: 'Verified Transaction',
    title: 'Purchase Complete',
    body: 'The Payment And Store Record Match. Your Purchase Is Now Recorded On Your Smarter.Poker Account.',
    mark: 'Verified',
  },
  review: {
    eyebrow: 'Item Action Required',
    title: 'Card Payment Complete, Item Pending',
    body: 'Your Card Payment And Diamond Funding Are Recorded, But The Item Was Not Purchased. Review The Updated Wallet And Current Item Price Before Finishing With Diamonds. Do Not Pay By Card Again.',
    mark: 'Review',
  },
  canceled: {
    eyebrow: 'Checkout Closed',
    title: 'You Left Checkout',
    body: 'No Charge Was Made Unless Shown In Your Order History. If Your Bank Declined The Card Check, You Can Try Again Anytime With Apple Pay, Google Pay, Cash App Pay, Or Another Card.',
    mark: 'Closed',
  },
  failed: {
    eyebrow: 'Verification Required',
    title: 'We Could Not Verify This Return',
    body: 'No Purchase Is Being Claimed From The URL Alone. Refresh Your Wallet Or Order History, Or Contact Support If Stripe Shows A Charge.',
    mark: 'Attention',
  },
};

const vipDate = value => new Date(value).toLocaleDateString('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago',
});
const vipHelp = {
  none: 'Your VIP Month, 500 Diamonds And 25 Chips Are Confirmed.',
  verify: 'We Are Checking Your Benefits. Please Do Not Pay Again.',
  phone: 'Verify Your Phone To Receive Your Chips. No Further Payment Is Needed.',
  club: 'Finish Joining Your Invited Club. If You Already Requested Access, Wait For Club Approval Or Contact Support.',
  support: 'We Could Not Confirm All Benefits. Contact Support With Your Reference. Please Do Not Pay Again.',
};

function amountLabel(receipt) {
  if (!receipt) return null;
  if (receipt.amountTotal != null) {
    return formatUsdCents(receipt.amountTotal);
  }
  return null;
}
export default function CheckoutStatusPanel({ state, onDismiss, onRetry }) {
  const panelRef = useRef(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!state?.status) return undefined;
    const frame = requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: false }));
    return () => cancelAnimationFrame(frame);
  }, [state?.status]);

  if (!state?.status) return null;

  const receipt = state.receipt || null;
  const vip = receipt?.vipSignup;
  const config = receipt?.refundReason === 'overlap' ? {
    ...COPY.refunded,
    body: 'This Signup Conflicted With Another Membership Or Checkout. We Refunded Your $1. Check Your Membership Or Contact Support Before Paying Again.',
  } : vip ? {
    eyebrow: '$1 VIP Signup',
    title: vip.action === 'none' ? 'VIP Benefits Delivered' :
      vip.action === 'verify' && !state.needsHelp ? 'Checking VIP Benefits' : 'Review VIP Benefits',
    body: state.needsHelp ? vipHelp.support : vipHelp[vip.action],
    mark: vip.action === 'none' ? 'Verified' : 'Review',
  } : state.status === 'pending' && receipt?.paymentStatus !== 'paid' ? {
    eyebrow: 'Payment Unconfirmed', title: 'Check Payment Status',
    body: 'We Have Not Confirmed This Payment. Check Again Before Paying.', mark: 'Review',
  } : COPY[state.status] || COPY.failed;
  const reference = receipt?.sessionId ? receipt.sessionId.slice(-12) : null;
  const amount = amountLabel(receipt);
  const receiptHref = checkoutReceiptHref(receipt);

  return (
    <section
      ref={panelRef}
      className={`${styles.panel} ${styles[state.status] || styles.failed}`}
      role={['failed', 'review'].includes(state.status) ? 'alert' : 'status'}
      aria-live={['failed', 'review'].includes(state.status) ? 'assertive' : 'polite'}
      aria-atomic="true"
      data-checkout-status={state.status}
      tabIndex={-1}
    >
      <div className={styles.seal} aria-hidden="true">
        {config.mark}
      </div>
      <div className={styles.copy}>
        <span>{config.eyebrow}</span>
        <h2>{config.title}</h2>
        <p>{marketplaceCopy(state.message || config.body)}</p>
        {(reference || amount || receipt?.type) && (
          <dl className={styles.receipt}>
            {vip && <>
              <div><dt>VIP Access</dt><dd>{vip.vipThrough ? 'Through ' + vipDate(vip.vipThrough) : 'Unconfirmed'}</dd></div>
              <div><dt>Diamonds</dt><dd>{vip.diamonds ? '+' + vip.diamonds : 'Unconfirmed'}</dd></div>
              <div><dt>Promo Chips</dt><dd>{vip.chips ? '+' + vip.chips : vip.action === 'phone' ? 'Waiting On Phone Verification (+25 Ready)' : vip.action === 'club' ? 'Waiting On Club Join (+25 Ready)' : 'Unconfirmed'}</dd></div>
              {vip.club && <div><dt>Club</dt><dd data-user-content="true">{vip.club}</dd></div>}
              {vip.renewsAt && <div><dt>Next Charge</dt><dd>$20 On {vipDate(vip.renewsAt)}</dd></div>}
            </>}
            {!vip && receipt?.type && (
              <div>
                <dt>Purchase</dt>
                <dd>{marketplaceCopy(String(receipt.type).replace(/-/g, ' '))}</dd>
              </div>
            )}
            {!vip && receipt?.label && (
              <div>
                <dt>{receipt.purchaseKind === 'club_shop' ? 'Item' : 'Package'}</dt>
                <dd>{marketplaceCopy(receipt.label)}</dd>
              </div>
            )}
            {amount && (
              <div>
                <dt>Total</dt>
                <dd>{amount}</dd>
              </div>
            )}
            {reference && (
              <div>
                <dt>Reference</dt>
                <dd data-preserve-case="true" data-user-content="true">
                  {reference}
                </dd>
              </div>
            )}
          </dl>
        )}
        {state.status !== 'verifying' && (
          <div className={styles.actions}>
            {vip?.action === 'phone' && <Link href="/hub/verify-phone?choice=phone" className={styles.primaryAction}>Verify Phone To Claim 25 Chips</Link>}
            {vip?.action === 'club' && <VipClubClaim accountId={receipt.accountId} className={styles.primaryAction} />}
            {offersVipAvatar(state) && (
              <button type="button" className={styles.primaryAction} onClick={() => setCreating(true)}>
                Create Your VIP Avatar
              </button>
            )}
            {vip?.vipThrough && <Link href="/hub/vip-membership/manage" className={styles.secondaryAction}>Manage VIP</Link>}
            {['complete', 'review'].includes(state.status) && receiptHref && (
              <Link href={receiptHref} className={styles.primaryAction}>
                View Verified Receipt
              </Link>
            )}
            {['failed', 'pending'].includes(state.status) && typeof onRetry === 'function' && (
              <button type="button" className={styles.primaryAction} onClick={onRetry}>
                Verify Again
              </button>
            )}
            {receipt?.type === 'subscription' && reference && (
              <a className={styles.secondaryAction}
                 href={'mailto:support@smarter.poker?subject=VIP%20Membership%20Help%20' + encodeURIComponent(reference)}>
                Contact Support
              </a>
            )}
            <Link href="/hub/diamond-store/orders" className={styles.secondaryAction}>
              View Order History
            </Link>
          </div>
        )}
      </div>
      {creating && <AvatarCreator isOpen startCreating onClose={() => setCreating(false)} />}
      {state.status !== 'verifying' && (
        <button
          type="button"
          className={styles.dismiss}
          onClick={onDismiss}
          aria-label="Dismiss Checkout Status"
        >
          Dismiss
        </button>
      )}
    </section>
  );
}
