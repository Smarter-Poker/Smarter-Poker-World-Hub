/**
 * What a member whose VIP charge failed is told, on every surface: the VIP
 * page, Manage, Settings and the one notification. VIP access that came from
 * the card is off until the charge clears (owner ruling, 2026-12-17), so every
 * one of them says exactly that and none says that a new card alone restores it.
 */
export const VIP_PAYMENT_FAILED_COPY = Object.freeze({
  title: 'Your VIP Payment Did Not Go Through',
  accessOff: 'VIP Access From Your Card Is Off Until The Charge Clears.',
  kept: 'Everything You Bought Or Earned Is Still Yours.',
  cta: 'Update Card',
});
