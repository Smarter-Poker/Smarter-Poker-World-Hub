/**
 * Survey screen-out rules for Earn Diamonds and the unified feed.
 * Diamonds are play money with no cash value.
 *
 * House consolation is 50% of the Diamonds the offer listed, floored.
 * If the listed payout is missing, consolation is 0. A provider screen-out
 * payout is credited only when the provider actually paid. Out-of-pocket
 * ($0-revenue) consolation respects its own daily ceiling (500/day default),
 * while partner-paid screen-out awards are uncapped unless an explicit
 * overall dailyCap is configured. Idempotent per provider transaction id.
 */

import { DEFAULT_SCREENOUT_CONSOLATION_CAP, DEFAULT_USER_SHARE, diamondsFromUsd } from './money.mjs';

export const SCREENOUT_CONSOLATION_SHARE = 0.5;
// Only what fn_offerwall_settle does: it hears of a screen-out from the partner's
// postback, and house credits stop at the daily limit.
export const SCREENOUT_DISCLOSURE = `You may not qualify. When the partner reports a screen-out, you get 50% of the listed Diamonds, up to ${DEFAULT_SCREENOUT_CONSOLATION_CAP} a day.`;
export const SCREENOUT_ACTIVITY_EVENT = 'screened_out';

const SCREENOUT_TOKENS = new Set([
  'screenout',
  'screen_out',
  'screened_out',
  'screen-out',
  'disqualified',
  'disqualification',
  'survey_disqualified',
  'terminate',
  'terminated',
  'termination',
]);

export function isScreenoutSignal(value) {
  const token = String(value || '').trim().toLowerCase().replace(/\s+/g, '_');
  return SCREENOUT_TOKENS.has(token);
}

function firstField(fields, keys) {
  for (const key of keys) {
    const value = fields?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return Array.isArray(value) ? String(value[0]) : String(value);
    }
  }
  return '';
}

/**
 * Listed Diamonds come only from a promised or listed amount. A screen-out
 * payout field is not treated as the listed reward.
 */
export function readListedDiamonds(fields, share = DEFAULT_USER_SHARE) {
  const listedCurrency = firstField(fields, [
    'listedDiamonds', 'listed_diamonds', 'promised_currency', 'promisedCurrency',
    'promised', 'promisedDiamonds', 'promised_diamonds',
  ]);
  if (listedCurrency !== '') {
    const amount = Number(listedCurrency);
    if (Number.isFinite(amount) && amount > 0) return Math.floor(amount);
  }
  const listedUsd = firstField(fields, [
    'promised_usd', 'promisedUsd', 'listed_usd', 'listedUsd', 'promisedUsdAmount',
  ]);
  if (listedUsd !== '') return Math.max(0, diamondsFromUsd(listedUsd, share));
  return 0;
}

export function consolationFromListed(listedDiamonds) {
  const listed = Math.floor(Number(listedDiamonds) || 0);
  if (listed <= 0) return 0;
  return Math.floor(listed * SCREENOUT_CONSOLATION_SHARE);
}

export function offerIdFromPostback(provider, query, body) {
  const fields = { ...(query || {}), ...(body && typeof body === 'object' ? body : {}) };
  const keys = [
    'offerId', 'offer_id', 'offerid', 'of_id', 'OfferId', 'survey_id', 'surveyId',
    'lt_campaign_id', 'campaign_id', 'oid', 'v2sid',
  ];
  for (const key of keys) {
    const value = fields[key];
    if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
  }
  if (provider === 'rewardtym' && fields.lt_campaign_id) return String(fields.lt_campaign_id);
  return '';
}

export function screenoutCredit({
  listedDiamonds,
  providerDiamonds,
  providerPaid,
  dailyRoom,
  consolationRoom,
}) {
  const rawConsolation = consolationFromListed(listedDiamonds);
  const consolation = consolationRoom === undefined || consolationRoom === null
    ? rawConsolation
    : Math.min(rawConsolation, Math.max(0, Math.floor(Number(consolationRoom) || 0)));
  const paid = providerPaid ? Math.max(0, Math.floor(Number(providerDiamonds) || 0)) : 0;
  const want = consolation + paid;
  const room = dailyRoom === undefined || dailyRoom === null
    ? want
    : Math.max(0, Math.floor(Number(dailyRoom) || 0));
  const diamonds = Math.min(want, room);
  return { consolation, providerDiamonds: paid, diamonds, want };
}
