/**
 * Launch and start share one gate: store-safe mode, country and device
 * targeting, then Diamonds terms. Query parameters cannot open a blocked offer.
 */
import { allowedInStoreSafeMode, isNativeAppRequest, STORE_SAFE_BLOCKED } from './nativeAppMode.mjs';
import { isFirstPartyOffer, loadEarnConsent, TERMS_REQUIRED } from './earnConsent.mjs';
import { rawOfferId } from './listedTerms.mjs';
import {
  playerCountryFromRequest,
  playerDeviceFromRequest,
  targetingRefusal,
} from './playerTargeting.mjs';
import { PARTNER_KILLED, loadPartnerKillState, partnerIsKilled } from './partnerKillSwitch.mjs';

export async function readOfferForGate(supabase, provider, offerId) {
  const id = `${String(provider || '').trim()}:${rawOfferId(provider, offerId)}`;
  if (!supabase || !provider || !offerId) return { id, provider, category: '', geo: [], devices: [] };
  try {
    const { data } = await supabase
      .from('micro_task_offers')
      .select('id, provider, category, geo, devices')
      .eq('id', id)
      .maybeSingle();
    return data || { id, provider, category: '', geo: [], devices: [] };
  } catch {
    return { id, provider, category: '', geo: [], devices: [] };
  }
}

export async function refuseOfferLaunch(supabase, req, { userId, provider, offerId }) {
  const offer = await readOfferForGate(supabase, provider, offerId);
  const killState = await loadPartnerKillState(supabase);
  if (partnerIsKilled(provider, killState)) return { status: 403, body: PARTNER_KILLED };
  const storeSafe = isNativeAppRequest(req);
  const gated = { ...offer, provider: offer.provider || provider };
  if (storeSafe && !allowedInStoreSafeMode(gated)) {
    // A live survey partner offer may not be in the shared catalog. Surveys stay.
    const surveyProvider = ['cpx', 'bitlabs', 'rapidoreach', 'primesurveys'].includes(String(provider || '').toLowerCase());
    if (!surveyProvider) return { status: 403, body: STORE_SAFE_BLOCKED };
  }
  const refusal = targetingRefusal(gated, {
    country: playerCountryFromRequest(req),
    device: playerDeviceFromRequest(req),
    storeSafe,
  });
  if (refusal) return { status: 403, body: refusal };
  if (!isFirstPartyOffer(provider)) {
    const consent = await loadEarnConsent(supabase, userId);
    if (consent.diamondsTermsAccepted !== true) return { status: 403, body: TERMS_REQUIRED };
  }
  return null;
}
