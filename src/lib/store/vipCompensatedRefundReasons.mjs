// The reasons the Stripe webhook stamps on a refund (metadata.smarter_poker_reason)
// when it refuses a VIP payment and gives the whole amount back: the member
// already held VIP, or the discounted first month was not theirs to take.
//
// Such a payment is never a sale. The webhook (pages/api/store/webhooks/stripe.js),
// the receipt check (vipPromoAwards.mjs) and the morning summary's Stripe check
// (dailyDigest/delivery.mjs) read this one list, so a new refusal reason cannot be
// refunded by one and counted as missing revenue by another.
import { VIP_DISCOUNTED_ADMISSION_DENIALS } from './vipDiscountedAdmission.mjs';

export const VIP_COMPENSATED_REFUND_REASONS = Object.freeze([
  'vip_acquisition_overlap',
  'vip_reactivation_overlap',
  ...Object.values(VIP_DISCOUNTED_ADMISSION_DENIALS),
]);

export function isVipCompensatedRefundReason(reason) {
  return typeof reason === 'string' && VIP_COMPENSATED_REFUND_REASONS.includes(reason);
}
