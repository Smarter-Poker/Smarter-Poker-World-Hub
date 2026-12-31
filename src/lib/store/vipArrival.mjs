import { safeHubReturnPath } from './phoneWelcomeOfferTerms.mjs';

// The checkout verifier supplies these values only after matching both ledger
// postings, the paid invoice, the current account and the active membership.
export function arrivalSession(state, account) {
  const receipt = state?.receipt;
  const vip = receipt?.vipSignup;
  if (
    !account ||
    state?.status !== 'complete' ||
    receipt?.accountId !== account ||
    !receipt.sessionId ||
    receipt.sessionId !== state.sessionId ||
    vip?.action !== 'none' ||
    !vip.vipThrough ||
    vip.chips !== 25 ||
    vip.diamonds !== 500
  )
    return null;
  return receipt.sessionId;
}

export function vipLanding(source, account) {
  const owned = Boolean(account && source?.account === account);
  const tour = owned && source.welcome === true;
  const path = owned && !tour && safeHubReturnPath(source.path);
  const blocked =
    path &&
    /^\/hub\/(vip-membership|diamond-store|welcome|verify-phone|login|signup)(?:[/?#]|$)/.test(
      new URL(path, 'https://same.origin.invalid').pathname
    );
  return { destination: path && !blocked ? path : '/hub', tour };
}

export function firstVipSession(user, account) {
  if (!account || account !== user?.id) return false;
  const login = Date.parse(user.last_sign_in_at);
  const created = Date.parse(user.created_at);
  const confirmed = Date.parse(user.email_confirmed_at);
  // A first sign-in from the email confirmation can follow signup much later.
  return Math.abs(login - created) <= 60000 ||
    (confirmed > created && Math.abs(login - confirmed) <= 1000);
}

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
 * Where a member who opened an address that sells a plan goes instead, or null.
 * Every "Get VIP" link ends at a plan page or at `?plan=`, so the page itself
 * decides and no link has to. A gift page sells to members, and a receipt is
 * never left.
 */
export function memberSignupDestination({ status, product, query, receipt }) {
  if (receipt || one(query?.session_id) || !hasVipMembershipToManage(status)) return null;
  return (product ? product.gift !== true : PLANS.has(one(query?.plan))) ? VIP_MEMBER_HOME : null;
}
