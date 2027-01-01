import { REPORT_TOPICS } from './trustMessages.mjs';
// Advance payment safety (2026-12-30). A deposit "to hold your seat" is the usual
// way a fake listing takes money. Players see one warning wherever they can join,
// message the host or ask for a seat; hosts are warned before they publish wording
// that asks for it. The host warning never blocks a save: the database owns what a
// listing may not say (listingText.mjs).
export const PAYMENT_SAFETY = Object.freeze({
  title: 'Never Send Money Before You Arrive',
  body: 'Pay Only In Person At The Game. Do Not Send A Deposit Or Prepayment By Venmo, Zelle, Cash App Or Crypto To Hold A Seat.',
  report: `If A Host Asks You To, Report The Listing And Choose "${REPORT_TOPICS.find((topic) => topic.value === 'misleading').label}".`,
});

const METHODS = String.raw`venmo|zelle|cash\s?app|paypal|apple\s?pay|google\s?pay|crypto(?:currency)?|bitcoin|btc|usdt|usdc|ethereum|gift\s?cards?|wire\s+transfers?`;
const ADVANCE = String.raw`deposits?|pre-?\s?pay(?:s|ing|ment|ments)?|pre-?\s?paid|(?:pay|payment|paid|send\s+money)\s+(?:in\s+advance|up\s?front|ahead\s+of\s+time|before\s+(?:you\s+)?arriv(?:e|al|ing))|advance\s+payments?|pay\s+to\s+(?:hold|reserve|secure)`;
const wording = new RegExp(String.raw`(?:^|[^a-z0-9])(${ADVANCE}|${METHODS})(?=$|[^a-z0-9])`, 'i');
const cashtag = /(?:^|\s)\$[a-z][a-z0-9_]{2,}/i;
// "No Deposit", "We Never Take Venmo Or Zelle" say the opposite.
const refusal = new RegExp(String.raw`\b(?:no|never|not|without|zero|don'?t|do\s+not)\s+(?:(?:ask|asks|take|takes|accept|accepts|require|requires|need|collect|want|send|use|for|an?|any|your)\s+){0,4}(?:${ADVANCE}|${METHODS})(?:\s*(?:,|or|and|\/)\s*(?:or\s+|and\s+)?(?:${ADVANCE}|${METHODS}))*`, 'gi');

/** Any payment app, deposit or prepayment wording at all, even to refuse it. */
export const mentionsPayment = (text) => wording.test(text) || cashtag.test(text);

/** Null, or the sentence a host sees before publishing text that asks for money ahead of the game. */
export function paymentWordingWarning(...texts) {
  for (const value of texts) {
    if (typeof value !== 'string' || !value.trim()) continue;
    const body = value.normalize('NFKC').replace(/[\u2018\u2019]/g, "'").replace(refusal, ' ');
    const found = body.match(wording)?.[1] || body.match(cashtag)?.[0];
    if (found) return `"${found.trim()}" Looks Like A Request For Money Before The Game. Players Are Told Never To Pay Before They Arrive. Remove It Or Say Payment Is In Person.`;
  }
  return null;
}
