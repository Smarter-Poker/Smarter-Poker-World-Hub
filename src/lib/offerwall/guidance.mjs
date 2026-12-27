/**
 * What a task takes, said before a player opens it.
 *
 * Pure functions over what the partner wrote and what the ledger recorded.
 * Nothing here guesses: when the facts are missing the answer is null, an empty
 * list, or the more careful of two classes.
 */

import { plainPartnerText } from './ratings.mjs';

export const EFFORTS = Object.freeze(['easy', 'medium', 'long']);
export const EFFORT_LABELS = Object.freeze({ easy: 'Easy', medium: 'Medium', long: 'Long Haul' });

/**
 * Thresholds, set on the live catalog of December 25, 2026 (438 offers).
 * Partners pay by how much work they ask for, so the reward is the one fact
 * present on every row; steps and minutes are stated on 16 and 1 of them.
 */
export const EASY_MAX_DIAMONDS = 400;
export const LONG_MIN_DIAMONDS = 3000;
export const EASY_MAX_MINUTES = 15;
export const LONG_MIN_MINUTES = 60;
export const LONG_MIN_STEPS = 7;
export const LONG_MIN_LEVEL = 30;
export const LONG_MIN_DAYS = 7;

export const WARNING_NEW_USERS = 'New Users Only';
export const WARNING_DEPOSIT = 'Deposit Needed';
export const WARNING_CARD = 'Card Needed';
export const WARNING_SUBSCRIPTION = 'Subscription Needed';
export const WARNING_TRADING = 'Trading Or Investing';

const EASY_CATEGORIES = new Set(['app-installs', 'signups', 'surveys', 'videos', 'quizzes', 'other']);

function isOwnSurvey(offer) {
  const provider = String(offer?.provider || '').trim().toLowerCase();
  return provider === 'smarterpoker' || provider === 'smarter'
    || (offer?.featured === true && String(offer?.category || '') === 'surveys');
}

function positive(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function diamondsOf(offer) {
  return Math.floor(positive(offer?.payoutDiamonds ?? offer?.payout_diamonds) || 0);
}

function stepsOf(offer) {
  return (Array.isArray(offer?.milestones) ? offer.milestones : []).filter(Boolean);
}

function isPayingStep(step) {
  return Number(step?.payoutDiamonds) > 0 && step.optional !== true;
}

/** The partner's instructions: what to do, never the advert in the title. */
function instructionsOf(offer) {
  return [offer?.description, offer?.requirements, ...stepsOf(offer).filter((step) => step.optional !== true).map((step) => step.title)]
    .map(plainPartnerText).filter(Boolean).join(' . ');
}

const NEW_USERS_RE = /\bnew\s+(?:users?|customers?|members?|players?|accounts?|subscribers?|installs?)\s+only\b|\b(?:only\s+(?:for|open\s+to)|must\s+be\s+an?|for)\s+new\s+(?:users?|customers?|members?|players?)\b|\bnew\s+(?:users?|customers?|members?|players?)\s*:|\bfirst[\s-]time\s+(?:users?|customers?|members?|players?|depositors?)\b|\bexisting\s+users?\b[^.]{0,40}\b(?:not|ineligible|excluded)\b/i;
const NOT_NEEDED_RE = /\b(?:no|without(?:\s+an?y?)?|zero)\s+(?:(?:minimum|payments?|credit|debit|bank)\s+(?:or\s+)?)*(?:deposits?|purchases?|cards?|subscriptions?)(?:\s+(?:or|and)\s+(?:deposits?|purchases?|cards?|subscriptions?))*(?:\s+(?:is|are))?(?:\s+(?:needed|required|necessary))?/gi;
const DEPOSIT_RE = /\bdeposit(?:s|ing)?\b|\bfund\s+(?:your|the|an?)\s+(?:\w+\s+)?(?:account|wallet)\b|\badd\s+(?:cash|money|funds)\s+to\b|\bkeep\s+your\s+funds\s+in\b|\btop[\s-]?up\s+(?:your|the|at\s+least)\b/i;
const CARD_RE = /\b(?:credit|debit|payment|bank)\s+card\b(?!\s+(?:debt|score|offers?|comparison))|\b(?:valid|link\s+(?:a|your)|add\s+(?:a|your))\s+card\b|\b(?:make|complete|place)\s+(?:an?|your|any)\s+(?:first\s+|qualifying\s+)?(?:purchase|order)\b|\bpurchase\s+(?:required|necessary)\b|\(min\.?\s*\$\s*\d+(?:\.\d+)?\)/i;
const SUBSCRIPTION_RE = /\b(?:start|begin|activate|purchase|buy|get|choose|pay\s+for)\s+(?:an?|your|any|the)\s+(?:[\w-]+\s+){0,3}(?:subscription|membership|trial)\b|\bsubscription\s+(?:required|needed)\b|\b(?:paid|free)\s+trial\b|\bsubscribe\s+to\s+(?:an?|any)\s+(?:paid\s+)?plan\b/i;
const TRADING_RE = /\b(?:first|one|a|any)\s+trades?\b|\bcontinue\s+trading\b|\bstart\s+trading\b|\binvest\s+(?:at\s+least\s+)?\$\s*\d|\b(?:make|complete)\s+(?:an?|your)\s+(?:first\s+)?investment\b|\b(?:buy|purchase|sell)\s+(?:any\s+)?(?:crypto|bitcoin|stocks?|shares)\b/i;
// "Redeem a reward (Min. $5)" is money the player gets, not money they pay.
const PAYS_THE_PLAYER_RE = /\b(?:redeem|cash\s*out|withdraw|earn|receive|reach)\b[^.()]{0,60}\(min\.?\s*\$\s*\d+(?:\.\d+)?\)/gi;

/** What a player must know first, read from the partner's own words. */
export function warningsOf(offer) {
  if (!offer || isOwnSurvey(offer)) return [];
  const words = instructionsOf(offer);
  const asked = words.replace(NOT_NEEDED_RE, ' ').replace(PAYS_THE_PLAYER_RE, ' ');
  const warnings = [];
  if (NEW_USERS_RE.test(words)) warnings.push(WARNING_NEW_USERS);
  if (DEPOSIT_RE.test(asked)) warnings.push(WARNING_DEPOSIT);
  if (/\b(?:qualifying deal|deal completion|complete (?:a |one |any )?deal)\b/i.test(asked)) warnings.push('Deals May Require A Purchase');
  if (/\b(?:make|complete|place) (?:a |an |your |any )?(?:first |qualifying )?(?:purchase|order)\b|\bin[- ]app purchases?\b|\bpurchase required\b|\b(?:spend|pay) \$|\b(?:buy now|order now)\b/i.test(asked)) warnings.push('Purchase Needed');
  else if (/\d+%\s*off\b/i.test(asked)) warnings.push('Purchase May Be Required');
  else if (CARD_RE.test(asked.replace(/\bdeposit\s+\(min\.?\s*\$\s*\d+(?:\.\d+)?\)/gi,' '))) warnings.push(WARNING_CARD);
  if (SUBSCRIPTION_RE.test(asked)) warnings.push(WARNING_SUBSCRIPTION);
  if (TRADING_RE.test(asked)) warnings.push(WARNING_TRADING);
  return warnings;
}

/** A task that asks the player to spend, deposit, subscribe or trade. */
export function isMoneyTask(warnings) {
  return (Array.isArray(warnings) ? warnings : []).some((item) => item !== WARNING_NEW_USERS);
}

function largest(words, re) {
  let most = 0;
  for (const match of words.matchAll(re)) {
    const amount = Number(String(match[1] || match[2] || '').replace(/,/g, ''));
    if (Number.isFinite(amount)) most = Math.max(most, amount);
  }
  return most;
}

const LEVEL_RE = /\b(?:levels?|stage|wave)\s+(\d[\d,]*)\b|\b(\d[\d,]*)(?:st|nd|rd|th)?\s+(?:\w+\s+)?levels?\b/gi;
// "Within 15 days" is a deadline, not days of play, so it is not counted.
const KEEP_DAYS_RE = /(?:\b(?:for|on|any|active|after)\s+|\()(\d+)\s+(?:\w+\s+)?days\b/gi;
// More than one thing to do, or something that takes real play.
const WORK_RE = /\b(?:all|the)\s+(?:the\s+)?(?:listed\s+)?(?:steps|tasks)\b|\bwin\s+\d|\bearn\s+(?:\$|\d)|\b(?:cash|cashed|withdraw|withdrawal|redeem)\b|\breach\b|\bcollect\s+\d|\b(?:missions?|goals|deals?|challenges?|stories)\b|\b(?:complete|start|play|download|install|get(?:\s+at\s+least)?)\s+(?:at\s+least\s+)?(?:[2-9]|\d{2,})\b|\badditional\s+apps\b|\bregistration\s+path\b|\bcomplete\s+(?:a|\d+)\s+tasks?\b|\bkyc\b|\bidentity\s+verification\b|\bssn\b|\bcredit\s+score\b|\bget\s+(?:your\s+application\s+)?approved\b|\bnext\s+day\b|\bfollowing\s+day\b|\b(?:\d+\s+days|24h)\b|\bdelivery\b|\bbank\s+account\b|\brequest\s+a\s+ride\b|\bactive\s+user\b/i;
const ONE_STEP_GAME_RE = /\b(?:install\s+(?:and|&)\s+open|open\s+(?:it\s+)?once|run\s+it\s+for\s+\d+\s+seconds|play\s+(?:your\s+first|one)\s+(?:game|round))\b/i;

/**
 * 'easy': one short thing to do. 'long': many steps, a high level, days of play
 * or a very large reward. Everything between, and everything the partner does
 * not spell out, is 'medium'.
 */
export function effortOf(offer, warnings = warningsOf(offer)) {
  if (isOwnSurvey(offer)) return 'easy';
  const words = instructionsOf(offer);
  const diamonds = diamondsOf(offer);
  const steps = stepsOf(offer).filter((step) => step.optional !== true).length;
  const minutes = positive(offer?.estimatedMinutes ?? offer?.estimated_minutes ?? offer?.claimed_minutes);
  const level = largest(words, LEVEL_RE);
  if (diamonds >= LONG_MIN_DIAMONDS
    || steps >= LONG_MIN_STEPS
    || (minutes !== null && minutes > LONG_MIN_MINUTES)
    || level >= LONG_MIN_LEVEL
    || largest(words, KEEP_DAYS_RE) >= LONG_MIN_DAYS) return 'long';
  if (isMoneyTask(warnings) || diamonds > EASY_MAX_DIAMONDS || steps > 1 || level > 0 || WORK_RE.test(words)) return 'medium';
  if (minutes !== null) return minutes <= EASY_MAX_MINUTES ? 'easy' : 'medium';
  if (!words) return 'medium';
  return EASY_CATEGORIES.has(String(offer?.category || '')) || ONE_STEP_GAME_RE.test(words) ? 'easy' : 'medium';
}

function normalDevice(raw) {
  const device = String(raw || '').trim().toLowerCase();
  if (device === 'iphone' || device === 'ipad') return 'ios';
  return device === 'web' ? 'desktop' : device;
}

/** True when the task works on this device, or when either side is unknown. */
export function deviceMatchOf(offer, device) {
  const mine = normalDevice(device);
  const listed = (Array.isArray(offer?.devices) ? offer.devices : []).map(normalDevice).filter(Boolean);
  return !mine || mine === 'unknown' || listed.length === 0 || listed.includes(mine);
}

/** Step words for a player: plain text, no "to earn rewards" tail, no long dash. */
function stepTitle(step) {
  return plainPartnerText(step?.title)
    .replace(/\s*[\u2013\u2014]\s*/g, ' - ')
    .replace(/\s+to\s+earn\s+(?:your\s+)?rewards?\.?$/i, '')
    .slice(0, 160)
    .trim();
}

function familyOf(step) {
  const title = String(step?.title || '').toLowerCase();
  const first = /\d[\d,]*/.exec(title);
  return {
    words: title.replace(/\d[\d,]*/g, '#').replace(/s\b/g, '').replace(/[^a-z#]+/g, ' ').trim(),
    amount: first ? Number(first[0].replace(/,/g, '')) : null,
  };
}

/** A list that asks for 10 missions before 1 mission is not in the order it is done. */
function isOutOfOrder(steps) {
  const most = new Map();
  for (const step of steps) {
    const { words, amount } = familyOf(step);
    if (amount === null) continue;
    if (most.has(words) && amount < most.get(words)) return true;
    most.set(words, amount);
  }
  return false;
}

/**
 * The first reward a player can reach: the first unpaid paying step, or the
 * smallest one when the partner's list is not in order. Null with no steps.
 */
export function firstPayoutOf(offer) {
  const paying = stepsOf(offer).filter(isPayingStep);
  const open = paying.filter((step) => step.paid !== true && stepTitle(step));
  if (open.length === 0) return null;
  const step = isOutOfOrder(paying)
    ? open.reduce((least, item) => (Number(item.payoutDiamonds) < Number(least.payoutDiamonds) ? item : least))
    : open[0];
  return { title: stepTitle(step), diamonds: Math.floor(Number(step.payoutDiamonds)) };
}

export function effortRank(offer) {
  const at = EFFORTS.indexOf(offer?.effort);
  return at < 0 ? 1 : at;
}

/** Easy first, then tasks real players were paid for, then the larger reward. */
export function compareByEffort(left, right) {
  return effortRank(left) - effortRank(right)
    || Number(Boolean(right?.paidBefore)) - Number(Boolean(left?.paidBefore))
    || diamondsOf(right) - diamondsOf(left)
    || String(left?.id || '').localeCompare(String(right?.id || ''));
}

/** A task this player can open now, on this device, without spending or waiting. */
function isOpenToPlayer(offer) {
  return Boolean(offer) && offer.kind !== 'wall' && !isOwnSurvey(offer)
    && offer.moneyTask !== true && offer.deviceMatch !== false && !offer.holdDays
    && !offer.inProgress && !offer.completed && !offer.previouslyInstalled;
}

export const MAX_STARTERS = 3;

// A first task never asks for credit, banking, insurance or identity papers. Such
// a task stays on the list; it is simply not the one a new player is pointed to.
const PERSONAL_FINANCE_RE = /\b(?:credit|banks?|banking|loans?|lend(?:er|ing)|debts?|mortgages?|insurance|insured|quotes?|ssn|social\s+security|identity|kyc|tax(?:es)?|crypto|bitcoin|coinbase|broker(?:age)?|invest(?:ing|ment)?|financ(?:e|es|ial|ing)|settlements?|unclaimed)\b/i;

export function asksForPersonalFinance(offer) {
  return /financ/i.test(String(offer?.category || '')) || PERSONAL_FINANCE_RE.test(`${offer?.title || ''} . ${instructionsOf(offer)}`);
}

/** Up to three offers for a first win. `startedIds` are already open for this player. */
export function pickStarters(offers, { startedIds = [] } = {}) {
  const started = new Set(startedIds);
  return (Array.isArray(offers) ? offers : [])
    .filter((offer) => isOpenToPlayer(offer) && offer.effort === 'easy'
      && !asksForPersonalFinance(offer) && !started.has(offer.id))
    .sort(compareByEffort)
    .slice(0, MAX_STARTERS)
    .map((offer) => offer.id);
}

/**
 * Up to three offers that cover `need`: each one alone when a task of that size
 * is there, otherwise the largest easy ones together. [] when three do not.
 */
export function offersCovering(offers, need, { startedIds = [] } = {}) {
  const started = new Set(startedIds);
  const open = (Array.isArray(offers) ? offers : [])
    .filter((offer) => isOpenToPlayer(offer) && !asksForPersonalFinance(offer) && !started.has(offer.id))
    .sort(compareByEffort);
  const alone = (effort) => open.filter((offer) => offer.effort === effort && diamondsOf(offer) >= need);
  const easyAlone = alone('easy');
  if (easyAlone.length) return easyAlone.slice(0, 3).map((offer) => offer.id);
  const together = [];
  let sum = 0;
  for (const offer of open.filter((item) => item.effort === 'easy').sort((a, b) => diamondsOf(b) - diamondsOf(a)).slice(0, 3)) {
    together.push(offer.id);
    sum += diamondsOf(offer);
    if (sum >= need) return together;
  }
  return alone('medium').slice(0, 3).map((offer) => offer.id);
}

/** Club Arena tells players "Entries Start At 25 Diamonds" (MIN_DIAMOND_SPIN). */
export const DIAMOND_SPINS_ENTRY = Object.freeze({ label: 'A Diamond Spins Entry', diamonds: 25 });

/**
 * The next Diamond price this player cannot pay yet, and tasks that cover it.
 * `prices` are { label, diamonds } rows read from the database that charges them.
 */
export function goalFor({ balance, offers = [], prices = [], startedIds = [] } = {}) {
  if (balance === null || balance === undefined || balance === '') return null;
  const have = Math.floor(Number(balance));
  if (!Number.isFinite(have) || have < 0) return null;
  const next = [DIAMOND_SPINS_ENTRY, ...(Array.isArray(prices) ? prices : [])]
    .filter((price) => price?.label && Number.isSafeInteger(price.diamonds) && price.diamonds > have)
    .sort((a, b) => a.diamonds - b.diamonds)[0];
  if (!next) return null;
  const need = next.diamonds - have;
  return { label: next.label, target: next.diamonds, have, need, offerIds: offersCovering(offers, need, { startedIds }) };
}

/** What a task's reward buys, by the same prices as the goal. Null when it buys nothing yet. */
export function buysFor(offer, prices = []) {
  const reward = diamondsOf(offer);
  const best = (Array.isArray(prices) ? prices : [])
    .filter((price) => price?.label && Number.isSafeInteger(price.diamonds) && price.diamonds > 0 && price.diamonds <= reward)
    .sort((a, b) => b.diamonds - a.diamonds)[0];
  if (best) return `Enough For ${best.label}`;
  const spins = Math.floor(reward / DIAMOND_SPINS_ENTRY.diamonds);
  return spins > 0 ? `Enough For ${spins.toLocaleString('en-US')} Diamond Spin${spins === 1 ? '' : 's'}` : null;
}

export const MAX_SIMILAR = 3;

/**
 * Tasks like the one that paid this player last. `completed` is the player's own
 * history, newest first. Null until a partner task has paid, or when nothing
 * like it is open.
 */
export function becauseOf({ completed = [], offers = [], startedIds = [] } = {}) {
  const paid = completed.find((item) => item?.stage === 'paid' && !isOwnSurvey(item));
  if (!paid?.title || !paid.category || paid.category === 'other') return null;
  const started = new Set(startedIds);
  const offerIds = offers
    .filter((offer) => isOpenToPlayer(offer) && offer.category === paid.category && offer.id !== paid.id
      && (offer.effort === 'easy' || offer.effort === 'medium') && !started.has(offer.id) && !asksForPersonalFinance(offer))
    .sort(compareByEffort)
    .slice(0, MAX_SIMILAR)
    .map((offer) => offer.id);
  return offerIds.length ? { title: `Because You Finished ${paid.title}`, offerIds } : null;
}

// ---------------------------------------------------------------------------
// Where a started task stands
// ---------------------------------------------------------------------------

export const WAITING_AFTER_HOURS = 24;

const chicagoDate = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'long', day: 'numeric' });

function dateWords(raw) {
  const at = Date.parse(raw || '');
  return Number.isFinite(at) ? chicagoDate.format(new Date(at)) : '';
}

function diamondWords(amount) {
  const whole = Math.max(0, Math.floor(Number(amount) || 0));
  return `${whole.toLocaleString('en-US')} Diamond${whole === 1 ? '' : 's'}`;
}

/**
 * One stage and one sentence for a task the player started.
 * `status` is the ledger status, or '' when the partner has reported nothing.
 */
export function stageOf({
  status = '', diamonds = 0, ageHours = 0, at = '', releaseAt = null, claimSubmitted = false, ownSurvey = false, surveyFailed = false, fraudHold = false,
} = {}) {
  const amount = Math.max(0, Math.floor(Number(diamonds) || 0));
  const say = (stage, stageNote, release = null) => ({ stage, stageNote, releaseAt: release });
  if (status === 'held') {
    if (fraudHold) {
      return say('held', `Your ${diamondWords(amount)} ${amount === 1 ? 'Is' : 'Are'} Held For Review`, null);
    }
    const day = dateWords(releaseAt);
    return say('held', day
      ? `Your ${diamondWords(amount)} Arrive${amount === 1 ? 's' : ''} ${day}`
      : `Your ${diamondWords(amount)} ${amount === 1 ? 'Is' : 'Are'} On The Way`, releaseAt || null);
  }
  if (status === 'reversed' || status === 'already_reversed') return say('reversed', 'The Partner Took This Payment Back');
  if (status === 'screened_out') {
    return say('screened_out', amount > 0
      ? `You Did Not Qualify, So You Got ${diamondWords(amount)}`
      : 'You Did Not Qualify For This Task');
  }
  if (status === 'below_one_diamond') return say('not_paid', 'The Partner Paid Less Than One Diamond For This Task');
  if (status === 'daily_cap') return say('not_paid', 'You Had Reached The Daily Diamond Limit When This Task Finished');
  if (status === 'credited') {
    if (amount < 1) return say('not_paid', 'This Task Finished Without Paying A Diamond');
    const day = dateWords(at);
    return say('paid', `You Were Paid ${diamondWords(amount)}${day ? ` On ${day}` : ''}`);
  }
  if (ownSurvey) {
    return surveyFailed
      ? say('not_paid', 'Some Answers Did Not Pass Our Check. You Can Retake It After 24 Hours')
      : say('started', `Finish Every Question To Collect ${diamondWords(amount || 1000)}`);
  }
  if (claimSubmitted) return say('waiting', 'We Have Your Missing Diamonds Report');
  if (status === 'pending') return say('waiting', 'The Partner Is Checking This Task Before It Pays');
  if (Number(ageHours) >= WAITING_AFTER_HOURS) return say('waiting', 'The Partner Has Not Reported This Task Yet');
  return say('started', 'Finish The Steps And The Partner Will Report It To Us');
}
