/**
 * Show a player only the Micro Tasks they can finish in their country and on
 * their device. Provider geo and device lists are the facts. A guess is never
 * a reason to show a partner offer in app-store-safe mode.
 *
 * Website:
 *   A stated country or device list that does not include this player hides
 *   the offer. An unstated list stays visible. An unknown player country or
 *   device hides offers whose matching list is stated.
 *
 * App-store-safe mode:
 *   Unknown player country or device hides every partner offer. A partner
 *   offer whose geo or devices the partner did not state stays hidden, except
 *   a survey, which runs in the browser once country and device are known.
 *   First-party tasks stay.
 */

import { offerOpenIn } from './feedIntelligence.mjs';
import { deviceMatchOf } from './guidance.mjs';
import { allowedInStoreSafeMode } from './nativeAppMode.mjs';

const FIRST_PARTY = new Set(['smarter', 'smarterpoker']);
const KNOWN_DEVICES = new Set(['ios', 'android', 'desktop']);

function headerText(value) {
  if (Array.isArray(value)) return String(value[0] || '').trim();
  return String(value || '').trim();
}

function countryCode(raw) {
  const code = String(raw || '').trim().toUpperCase();
  if (code === 'UK') return 'GB';
  return /^[A-Z]{2}$/.test(code) ? code : '';
}

/** ISO country from the edge headers. Empty when the edge did not say. */
export function playerCountryFromRequest(req) {
  const headers = req?.headers || {};
  return countryCode(headerText(headers['x-vercel-ip-country']))
    || countryCode(headerText(headers['cf-ipcountry']));
}

/**
 * ios, android, desktop, or empty. User-Agent wins. The Player Survey phone
 * answer is used only when the User-Agent names no device.
 */
export function playerDeviceFromRequest(req, surveyRow = null) {
  const ua = String(req?.headers?.['user-agent'] || '').toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (/windows|macintosh|x11|linux/.test(ua) && !/android/.test(ua)) return 'desktop';
  const phoneOs = String(surveyRow?.phone_os || surveyRow?.answers?.phone_os || '').toLowerCase();
  if (phoneOs.includes('ios') || phoneOs.includes('iphone') || phoneOs.includes('ipad')) return 'ios';
  if (phoneOs.includes('android')) return 'android';
  return '';
}

function providerOf(offer) {
  return String(offer?.provider || '').trim().toLowerCase();
}

function isFirstParty(offer) {
  return FIRST_PARTY.has(providerOf(offer));
}

function isSurvey(offer) {
  const category = String(offer?.category || '').trim().toLowerCase();
  return category === 'surveys' || category === 'survey';
}

function statedGeo(offer) {
  return Array.isArray(offer?.geo) && offer.geo.some((code) => String(code || '').trim());
}

function statedDevices(offer) {
  return Array.isArray(offer?.devices) && offer.devices.some((device) => String(device || '').trim());
}

export const CLOSED_HERE = Object.freeze({
  ok: false,
  code: 'not_in_your_country',
  error: 'This Task Is Not Open In Your Country. Please Pick Another One.',
});

export const WRONG_DEVICE = Object.freeze({
  ok: false,
  code: 'not_on_your_device',
  error: 'This Task Does Not Run On This Device. Please Pick Another One.',
});

export const TARGETING_UNKNOWN = Object.freeze({
  ok: false,
  code: 'targeting_unknown',
  error: 'This Task Stays Hidden Until Your Country And Device Are Known.',
});

/**
 * Why this offer is closed for this player, or null when it may be shown.
 * First-party tasks are never closed by targeting.
 */
export function targetingRefusal(offer, { country = '', device = '', storeSafe = false } = {}) {
  if (!offer || typeof offer !== 'object') return TARGETING_UNKNOWN;
  if (isFirstParty(offer)) return null;
  if (storeSafe && !allowedInStoreSafeMode(offer)) {
    return { ok: false, code: 'store_safe_blocked', error: 'This Task Is Not Available In The App. Surveys And Smarter.Poker Tasks Stay Open.' };
  }

  const knownCountry = Boolean(countryCode(country));
  const knownDevice = KNOWN_DEVICES.has(String(device || '').trim().toLowerCase());

  if (storeSafe && (!knownCountry || !knownDevice)) return TARGETING_UNKNOWN;

  if (statedGeo(offer)) {
    if (!knownCountry) return storeSafe ? TARGETING_UNKNOWN : CLOSED_HERE;
    if (!offerOpenIn(offer, countryCode(country))) return CLOSED_HERE;
  } else if (storeSafe && !isSurvey(offer)) {
    return TARGETING_UNKNOWN;
  }

  if (statedDevices(offer)) {
    if (!knownDevice) return storeSafe ? TARGETING_UNKNOWN : WRONG_DEVICE;
    if (!deviceMatchOf(offer, device)) return WRONG_DEVICE;
  } else if (storeSafe && !isSurvey(offer)) {
    return TARGETING_UNKNOWN;
  }

  return null;
}

export function offerReachableForPlayer(offer, context = {}) {
  return targetingRefusal(offer, context) === null;
}

export function filterOffersForPlayer(offers, context = {}) {
  return (Array.isArray(offers) ? offers : []).filter((offer) => offerReachableForPlayer(offer, context));
}
