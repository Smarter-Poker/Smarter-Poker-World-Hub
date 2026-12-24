/**
 * WHICH OF ITS STATES THE VIP WALL SHOWS, AND THE FIGURES ON IT.
 *
 * Pure. Every input is a server answer: `status` is the body of
 * /api/store/vip-membership-status and `wall` the body of /api/store/vip-wall.
 * Nothing here invents a figure: a number that was not sent is null and the
 * page leaves its line out (or says it could not be read), never prints zero.
 *
 *   visitor         signed out
 *   loading         signed in, the status has not answered
 *   unknown         the status could not be read
 *   non_member      no VIP; the offer for this account
 *   trial           a free first week is running            (needs wall.trial)
 *   trial_expired   it ended in the last 14 days, no VIP   (needs wall.trial)
 *   member          VIP is on (card, Lifetime, or a running term)
 *   payment_failed  a renewal failed and VIP is off until it is paid
 *   settling        a card payment is still settling
 *
 * The free first week comes from the server's entitlement answer in the shape
 * parseVipTrial reads. While its switch is off the route sends null, and neither
 * trial state can appear.
 */
import { VIP_MONTHLY_ALLOWANCES } from '../../data/vipMonthlyAllowances.js';
import { FREE_THROWS_WITHOUT_VIP, VIP_WALL_PRICES } from '../../data/vipWall.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** After this the expired screen stops and the ordinary offer returns. */
export const TRIAL_RECAP_DAYS = 14;

const whole = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);
const time = (value) => {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? at : null;
};

/** This month's use of each metered perk. A figure that was not sent is null; null when none was. */
export function parseVipUsage(usage) {
  const rabbitHunts = whole(usage?.rabbitHunts);
  const timeBanks = whole(usage?.timeBanks);
  const throwables = whole(usage?.throwables);
  if (rabbitHunts === null && timeBanks === null && throwables === null) return null;
  return { rabbitHunts, timeBanks, throwables, resetsAt: time(usage.resetsAt) ? usage.resetsAt : null };
}

/**
 * What the metered perks used this month would have cost without VIP, at the
 * prices the server charges. The free throws everyone gets are not a saving.
 * Null unless every use and every price was read: part of a total is not a total,
 * and the printed fallback prices are not what the server said.
 */
export function vipSavings(usage, serverPrices) {
  const used = parseVipUsage(usage);
  const prices = serverPrices || {};
  if (!used || METERS.some(({ id }) => used[id] === null)
    || Object.keys(VIP_WALL_PRICES).some((key) => whole(prices[key]) === null)) return null;
  return (
    used.rabbitHunts * prices.rabbit_hunt +
    used.timeBanks * prices.time_bank_seconds +
    Math.max(0, used.throwables - FREE_THROWS_WITHOUT_VIP) * prices.throwable
  );
}

const METERS = [
  { id: 'rabbitHunts', label: 'Rabbit Hunts' },
  { id: 'timeBanks', label: 'Time Banks' },
  { id: 'throwables', label: 'Throwables' },
];

/** One meter for each allowance: used, limit (null is unlimited), left, share. */
export function vipUsageMeters(usage, { lifetime = false } = {}) {
  const used = parseVipUsage(usage);
  if (!used) return null;
  return METERS.filter(({ id }) => used[id] !== null).map(({ id, label }) => {
    const limit = lifetime ? null : VIP_MONTHLY_ALLOWANCES[id];
    const value = limit === null ? used[id] : Math.min(used[id], limit);
    return {
      id,
      label,
      used: value,
      limit,
      left: limit === null ? null : limit - value,
      share: limit === null ? null : value / limit,
    };
  });
}

/** The nudge is for the end of the month and for an allowance hardly touched. */
export const NUDGE_LAST_DAYS = 10;
export const NUDGE_USED_SHARE = 0.1;

/**
 * The allowance a member has barely used, in the last ten days before it
 * resets: { label, left, until }, or null. Only one, the least used. `until` is
 * the reset, or the end of their access when that comes first.
 */
export function vipUsageNudge(usage, { lifetime = false, now = Date.now(), accessEnds = null } = {}) {
  const resets = time(usage?.resetsAt);
  if (lifetime || resets === null || now >= resets || resets - now > NUDGE_LAST_DAYS * DAY_MS) return null;
  const [least] = (vipUsageMeters(usage) || [])
    .filter((meter) => meter.share < NUDGE_USED_SHARE)
    .sort((a, b) => a.share - b.share);
  if (!least) return null;
  const ends = time(accessEnds);
  return { label: least.label, left: least.left, until: ends !== null && ends < resets ? accessEnds : usage.resetsAt };
}

/** { startedAt, endsAt, recap } from the server, or null. */
export function parseVipTrial(trial) {
  const start = time(trial?.startedAt);
  const end = time(trial?.endsAt);
  if (start === null || end === null || end <= start) return null;
  const recap = {
    rabbitHunts: whole(trial.recap?.rabbitHunts),
    timeBanks: whole(trial.recap?.timeBanks),
    throwables: whole(trial.recap?.throwables),
    handsWithHud: whole(trial.recap?.handsWithHud),
    diamondCost: whole(trial.recap?.diamondCost),
  };
  return {
    startedAt: trial.startedAt,
    endsAt: trial.endsAt,
    totalDays: Math.round((end - start) / DAY_MS),
    recap: Object.values(recap).some((value) => value !== null) ? recap : null,
  };
}

/** Days left, counting the running day; the last day reads as 1. */
export function trialDaysLeft(trial, now = Date.now()) {
  return Math.max(0, Math.ceil((Date.parse(trial.endsAt) - now) / DAY_MS));
}

export function resolveVipWallState({ signedIn, statusLoaded, status, wall, now = Date.now() }) {
  if (!signedIn) return { state: 'visitor' };
  if (!statusLoaded) return { state: 'loading' };
  const membership = status?.success === true ? status.membership : null;
  if (!membership) return { state: 'unknown' };

  // A failed charge outranks everything: it is the one state that must be fixed.
  if (membership.renewalFailed === true || membership.paymentDue === true) {
    return { state: 'payment_failed' };
  }

  const trial = parseVipTrial(wall?.trial);
  const end = trial ? Date.parse(trial.endsAt) : null;
  const paid = membership.recurring === true || membership.tier === 'lifetime';
  if (trial && !paid && now < end) return { state: 'trial', trial };

  if (membership.isVip === true) {
    const lifetime = membership.tier === 'lifetime';
    return {
      state: 'member',
      lifetime,
      recurring: membership.recurring === true,
      ending: membership.cancelAtPeriodEnd === true,
      tier: membership.tier || null,
      until: lifetime ? null : membership.currentPeriodEnd || membership.expiresAt || null,
    };
  }
  if (membership.billingPending === true) return { state: 'settling' };
  if (trial && now >= end && now - end < TRIAL_RECAP_DAYS * DAY_MS) return { state: 'trial_expired', trial };
  return { state: 'non_member' };
}
