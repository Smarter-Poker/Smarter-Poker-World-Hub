/** The one place a paying member's VIP links end. */
export const VIP_MEMBER_HOME = '/hub/vip-membership/manage';

const PLANS = new Set(['vip-monthly', 'vip-yearly', 'vip-lifetime']);
const one = (value) => (Array.isArray(value) ? value[0] : value);

/**
 * A Card or Lifetime member has nothing to buy: checkout refuses both, and a
 * failed renewal is fixed on Manage. Read from /api/store/vip-membership-status
 * and nothing else; no answer is not a member. A free or prepaid term is not
 * one either: that player may still take the $1 first month (CLAUDE.md 10.46).
 */
export function hasVipMembershipToManage(status) {
  const m = status?.membership;
  return Boolean(m && (m.recurring === true || m.renewalFailed === true || m.paymentDue === true || m.tier === 'lifetime'));
}

/**
 * True when an address that sells a plan was opened by a member. Every "Get VIP"
 * link ends at a plan page or at `?plan=`, so the page itself decides and no
 * link has to. A gift page sells to members, and a receipt is never left.
 */
export function memberOpenedSignup({ status, product, query, receipt }) {
  if (receipt || one(query?.session_id) || !hasVipMembershipToManage(status)) return false;
  return product ? product.gift !== true : PLANS.has(one(query?.plan));
}
