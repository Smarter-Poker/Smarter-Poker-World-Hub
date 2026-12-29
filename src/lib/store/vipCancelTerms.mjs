/**
 * WHAT CANCELLING VIP DOES, IN PLAIN WORDS.
 *
 * Pure. The cancel screen prints exactly this: when it takes effect, what the
 * member keeps, what stops. No offer, no plea and no wording about loss: a
 * subscription that is hard to cancel is a legal risk, so nothing here may
 * argue with the choice (__tests__/cancelling-vip-is-two-taps.law.test.mjs).
 * An amount or date the server did not send is left out, never guessed.
 */
import { VIP_SIGNUP_PROMO } from './vipSignupPromo.mjs';

export const VIP_CANCEL_REASONS = Object.freeze([
  ['unspecified', 'Prefer Not To Say'],
  ['too_expensive', 'Price'],
  ['not_using', 'Not Using It Enough'],
  ['missing_features', 'Missing Features'],
  ['found_alternative', 'Found Something Else'],
  ['technical_issues', 'Technical Issues'],
  ['other', 'Other'],
]);

/** "January 11, 2027" in Central time, or null. */
export function vipBillingDate(value) {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(at)
    ? new Date(at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' })
    : null;
}

/** "$20" or "$19.99" from whole cents, or null. */
export function vipCents(cents) {
  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  return `$${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2)}`;
}

/** True while the $1 month is the only charge this card subscription has had. */
export function vipFirstRenewalAhead(membership) {
  const events = membership?.history?.events;
  if (!membership?.history?.originalSignup || membership.history.partial || !Array.isArray(events)) return false;
  return membership.history.billing?.switchLocked === true && !events.some((row) => row.kind === 'Renewal');
}

export function vipCancelTerms(membership) {
  const chargeDate = vipBillingDate(membership.currentPeriodEnd);
  const accessDate = vipBillingDate(membership.expiresAt || membership.currentPeriodEnd);
  const every = membership.tier === 'yearly' ? 'Yearly' : 'Monthly';
  const amount = vipCents(membership.history?.billing?.nextAmountCents);
  const failed = Boolean(membership.renewalFailed || membership.paymentDue || membership.billingPending);
  const rewards = `${VIP_SIGNUP_PROMO.renewalChips} Promo Chips And ${VIP_SIGNUP_PROMO.renewalDiamonds} Diamonds With Each ${every} Charge`;
  const posted = 'Diamonds And Promo Chips Already Added To Your Account';

  if (failed) {
    return {
      lead: `Your Card Subscription Ends${chargeDate ? ` On ${chargeDate}` : ' At The End Of This Billing Period'} And Will Not Renew.`,
      keepTitle: 'What You Keep',
      keep: [
        ...(membership.isVip && accessDate ? [`VIP Access You Already Have, Until ${accessDate}`] : []),
        posted,
      ],
      stopTitle: 'What Stops',
      stop: ['All Future Renewals', rewards],
      note: 'An Invoice That Is Already Open May Still Be Charged.',
    };
  }
  // The $1 was a charge too, so "first" is only said of a named amount.
  const which = amount && vipFirstRenewalAhead(membership) ? 'First' : 'Next';
  return {
    lead: `VIP Stays On${accessDate ? ` Until ${accessDate}` : ' Until The End Of The Period You Paid For'}. Your Card Will Not Be Charged Again.`,
    keepTitle: accessDate ? `What You Keep Until ${accessDate}` : 'What You Keep Until Then',
    keep: ['Every VIP Feature And Allowance', `${posted}, Which Stay After That Date Too`],
    stopTitle: 'What Stops',
    stop: [
      `Your ${which} ${amount ? `${amount} ` : ''}Charge${chargeDate ? ` On ${chargeDate}` : ''}, And Every Charge After It`,
      rewards,
      `VIP Features And Allowances${accessDate ? ` After ${accessDate}` : ' After That'}`,
    ],
    note: null,
  };
}

// One receipt for the Command Center and the member's notification inbox.
export function vipCancellationReceipt(membership) {
  if (membership?.cancelAtPeriodEnd !== true) return null;
  const end = vipBillingDate(membership.expiresAt) || vipBillingDate(membership.currentPeriodEnd);
  const outstanding = membership.paymentDue || membership.billingPending || membership.renewalFailed;
  const access = membership.isVip
    ? ' Your VIP Privileges Continue Until ' + (end || 'The End Of Your Paid Period') + '.'
    : '';
  return {
    title: 'VIP Cancellation Confirmed',
    message: 'Automatic Renewal Is Off. You Will Not Be Charged For Another Renewal.' + access +
      (outstanding ? ' An Invoice That Is Already Open May Still Be Charged.' : ''),
  };
}
