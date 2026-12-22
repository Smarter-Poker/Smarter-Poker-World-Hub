import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAuthUser } from '../authUtils';
import { getVerifiedCheckoutAuthorization } from './checkoutAuthorization';
import { parseVipIntroCatalogOffer, parseVipIntroOfferStatus, vipIntroPromptCopy, vipIntroPromptState } from './vipIntroPrompt.mjs';
import { parsePhoneWelcomeOffer } from './phoneWelcomeOfferTerms.mjs';
import { parseVipMenuOffer } from './vipMenuOffer.mjs';
import { listenBroadcast } from '../broadcastSync';

/* Several prompts on one page ask the same question. They share one request
   per account for a short time; an explicit refresh() always asks again. */
const SHARED_TTL_MS = 60000;
const shared = new Map();

const NO_PHONE_OFFER = parsePhoneWelcomeOffer(false, null);

async function readIntroOffer(accountId) {
  try {
    const authorization = await getVerifiedCheckoutAuthorization(accountId);
    if (!authorization) return { eligible: null, reason: null, bankrollChallenge: null, phoneOffer: NO_PHONE_OFFER, menuOffer: null, checkoutOpensAt: null };
    const response = await fetch('/api/store/vip-membership-status', {
      headers: { Authorization: `Bearer ${authorization.accessToken}` },
      cache: 'no-store',
    });
    const body = await response.json().catch(() => null);
    const opensAt = body?.introOffer?.checkoutOpensAt;
    return {
      ...parseVipIntroOfferStatus(response.ok, body),
      phoneOffer: parsePhoneWelcomeOffer(response.ok, body),
      menuOffer: parseVipMenuOffer(response.ok, body),
      // A running non-Card VIP term: Card checkout opens when it ends.
      checkoutOpensAt:
        response.ok && typeof opensAt === 'string' && Number.isFinite(Date.parse(opensAt)) ? opensAt : null,
    };
  } catch (_) {
    return { eligible: null, reason: null, bankrollChallenge: null, phoneOffer: NO_PHONE_OFFER, menuOffer: null, checkoutOpensAt: null };
  }
}

function sharedIntroOffer(accountId, force) {
  const cached = shared.get(accountId);
  if (!force && cached && Date.now() - cached.at < SHARED_TTL_MS) return cached.promise;
  const entry = { at: Date.now(), promise: null };
  entry.promise = readIntroOffer(accountId).then((result) => {
    // An unknown answer is never remembered: the next prompt asks again.
    if ((result.eligible === null || !result.menuOffer) && shared.get(accountId) === entry) shared.delete(accountId);
    return result;
  });
  shared.set(accountId, entry);
  return entry.promise;
}

/* The public catalog says whether the offer is on at all (the off switch).
   One read per page load is shared by every prompt; an unknown answer is not
   remembered, so the next prompt asks again. */
let publicOfferRead = null;
function readPublicIntroOffer() {
  if (publicOfferRead) return publicOfferRead;
  const read = fetch('/api/club-arena/store-catalog', { headers: { Accept: 'application/json' }, cache: 'no-store' })
    .then(async (response) => parseVipIntroCatalogOffer(response.ok, await response.json().catch(() => null)))
    .catch(() => null)
    .then((on) => {
      if (on === null && publicOfferRead === read) publicOfferRead = null;
      return on;
    });
  publicOfferRead = read;
  return read;
}

/** Whether the public catalog publishes the $1 offer: true, false, or null (unknown). */
export function usePublicVipIntroOffer(enabled = true) {
  const [on, setOn] = useState(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    readPublicIntroOffer().then((value) => { if (live) setOn(value); });
    return () => { live = false; };
  }, [enabled]);
  return on;
}

/**
 * Whether the $1 first VIP month applies to the signed-in account.
 *
 *   eligible === true   the server said this account has never subscribed
 *   eligible === false  the server said it has; show and charge the regular price
 *   eligible === null   not known yet, or it could not be read
 *
 * `display` is what a price label should use: a signed-out visitor is shown
 * the offer (it is the price a new member pays), a signed-in member is shown
 * it only once the server has confirmed it. Checkout decides again on the
 * server and refuses when its answer differs, so this is never the authority.
 *
 * `reason` is the server's optional explanation for an ineligible account
 * (for example 'verify_contact'); null when the route does not send one.
 * `enabled: false` asks nothing, for a prompt that is not on screen.
 */
export function useVipIntroOffer(accountId, { enabled = true, sync = false } = {}) {
  const [state, setState] = useState({ accountId: null, eligible: null, reason: null, bankrollChallenge: null, phoneOffer: NO_PHONE_OFFER, menuOffer: null, checkoutOpensAt: null });
  const requestRef = useRef(0);
  // A visitor (no account) is shown the offer only while the catalog has it on.
  const publicOffer = usePublicVipIntroOffer(enabled && !accountId);

  const load = useCallback(async (force) => {
    const requestId = ++requestRef.current;
    if (!accountId || !enabled) {
      setState({ accountId: null, eligible: null, reason: null, bankrollChallenge: null, phoneOffer: NO_PHONE_OFFER, menuOffer: null, checkoutOpensAt: null });
      return null;
    }
    const { eligible, reason, bankrollChallenge, phoneOffer, menuOffer, checkoutOpensAt } = await sharedIntroOffer(accountId, force);
    if (requestRef.current === requestId) {
      setState({ accountId, eligible, reason, bankrollChallenge: bankrollChallenge || null, phoneOffer: phoneOffer || NO_PHONE_OFFER, menuOffer: menuOffer || null, checkoutOpensAt: checkoutOpensAt || null });
    }
    return eligible;
  }, [accountId, enabled]);

  const refresh = useCallback(() => load(true), [load]);

  useEffect(() => {
    load(false);
  }, [load]);

  /* A free-month member who pays the $1 was VIP before and after, so the
     live flag does not move. The verified payment announces itself instead
     (vip-status-changed in this tab, smarter_poker_vip_sync in every tab). */
  useEffect(() => {
    if (!accountId || !enabled || !sync || typeof window === 'undefined') return undefined;
    const reread = () => refresh();
    const onReturn = () => {
      if (document.visibilityState === 'visible' && getAuthUser()?.id === accountId) reread();
    };
    window.addEventListener('online', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('vip-status-changed', reread);
    const stopListening = listenBroadcast('smarter_poker_vip_sync', reread);
    return () => {
      window.removeEventListener('vip-status-changed', reread);
      window.removeEventListener('online', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
      stopListening?.();
    };
  }, [accountId, enabled, sync, refresh]);

  const current = state.accountId === accountId;
  const eligible = current ? state.eligible : null;
  const reason = current && eligible === false ? state.reason : null;
  /* The phone verification offer for this account (500 Diamonds, never VIP,
     since 2026-12-17). Only an explicit server `eligible: true` counts. */
  const phoneOffer = current ? state.phoneOffer : NO_PHONE_OFFER;
  const menuOffer = current ? state.menuOffer : null;
  const checkoutOpensAt = current ? state.checkoutOpensAt : null;
  const bankrollChallenge = current ? state.bankrollChallenge : null;
  const display = accountId ? eligible === true : publicOffer === true;
  return useMemo(
    () => ({
      eligible,
      reason,
      bankrollChallenge,
      phoneOffer,
      menuOffer,
      checkoutOpensAt,
      loaded: current,
      publicOffer,
      display,
      refresh,
    }),
    [
      eligible,
      reason,
      bankrollChallenge,
      phoneOffer,
      menuOffer,
      checkoutOpensAt,
      current,
      publicOffer,
      display,
      refresh,
    ]
  );
}

/**
 * The price wording an upgrade prompt shows. Pass the page's signed-in user
 * id when it has one; otherwise the stored session is read after mount, so the
 * server render and the first client render agree. Until that read, the
 * regular price is shown: the offer is never flashed at a signed-in member.
 */
export function useVipIntroPrompt(accountId, { enabled = true } = {}) {
  // undefined = the stored session has not been read yet; null = signed out.
  const [storedId, setStoredId] = useState(undefined);
  useEffect(() => {
    if (accountId || !enabled) return;
    let id = null;
    try { id = getAuthUser()?.id || null; } catch (_) { id = null; }
    setStoredId(id);
  }, [accountId, enabled]);

  const resolvedId = accountId || storedId || null;
  const offer = useVipIntroOffer(resolvedId, { enabled });
  const input = {
    accountId: resolvedId,
    eligible: offer.eligible,
    reason: offer.reason,
    sessionKnown: Boolean(accountId) || storedId !== undefined,
    publicOffer: offer.publicOffer,
  };
  return { state: vipIntroPromptState(input), copy: vipIntroPromptCopy(input), accountId: resolvedId, phoneOffer: offer.phoneOffer };
}

/**
 * The Sign Up For VIP row's answer for the signed-in account (contract
 * /home/claude/wt/CONTRACT.md section 2, written down in vipMenuOffer.mjs).
 * Re-read when the drawer opens (the shared cache keeps an answer 60 seconds)
 * and at once when the app's live VIP flag changes, so a payment that just
 * went through, or a renewal that just failed, is never answered from before.
 */
export function useVipMenuOffer(accountId, { open = true, liveVip = null } = {}) {
  const offer = useVipIntroOffer(accountId, { enabled: Boolean(accountId) && open, sync: true });
  const lastVip = useRef(liveVip);
  const { refresh } = offer;
  useEffect(() => {
    if (lastVip.current === liveVip) return;
    lastVip.current = liveVip;
    if (accountId) refresh();
  }, [accountId, liveVip, refresh]);
  return offer;
}
