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

// An abandoned checkout must not carry an earlier login's destination into a new one.
export function vipPriorKey(user) {
  return user?.id && user.last_sign_in_at ? 'vip-prior:' + user.id + ':' + user.last_sign_in_at : null;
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
