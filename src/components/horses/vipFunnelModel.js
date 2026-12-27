/**
 * The VIP funnel's words and arithmetic, with no React in it.
 *
 * Two rules live here and are tested here:
 *   - null is "Not Measured Yet" and 0 is "0". Nothing converts one to the other.
 *   - a percentage is CUT, never rounded: 4.96 percent prints 4.9%, so the page
 *     cannot say the 5 percent target was met when it was not.
 */
export const NOT_MEASURED = 'Not Measured Yet';
export const TIME_ZONE = 'America/Chicago';

export const isMeasured = (value) => typeof value === 'number' && Number.isFinite(value);

export function countText(value) {
  return isMeasured(value) ? value.toLocaleString('en-US') : NOT_MEASURED;
}

/** Percent cut to one decimal in whole numbers, so no float can round it up. */
export function percentText(part, whole) {
  if (!isMeasured(part) || !isMeasured(whole) || whole <= 0) return null;
  const tenths = Math.floor((part * 1000) / whole);
  return `${Math.floor(tenths / 10)}.${tenths % 10}%`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-12-21' -> 'Dec 21 To Dec 27, 2026'. A calendar date, so no time zone moves it. */
export function weekText(week) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(week || '');
  if (!match) return 'No Seat Yet';
  const start = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  const end = new Date(start.getTime() + 6 * 86400000);
  const day = (date) => `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
  return `${day(start)} To ${day(end)}, ${end.getUTCFullYear()}`;
}

export function chicagoText(iso, withTime = false) {
  const date = new Date(iso || NaN);
  if (Number.isNaN(date.getTime())) return null;
  const text = date.toLocaleString('en-US', {
    timeZone: TIME_ZONE, month: 'short', day: 'numeric', year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
  return withTime ? `${text} Central` : text;
}

/** The reasons the cancel form offers (pages/api/store/cancel-vip.js), in words. */
export const CANCEL_REASONS = Object.freeze({
  not_using: 'Not Using It',
  too_expensive: 'Too Expensive',
  found_alternative: 'Found An Alternative',
  missing_features: 'Missing Features',
  technical_issues: 'Technical Issues',
  other: 'Another Reason',
  unspecified: 'No Reason Given',
});

export function cancelReasonRows(reasons) {
  return Object.entries(CANCEL_REASONS)
    .map(([key, label]) => ({ key, label, count: Number(reasons?.[key]) || 0 }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count);
}

export const STAGES = Object.freeze([
  { key: 'trial_started', label: 'Free Weeks Started', short: 'Free Week' },
  { key: 'used_feature', label: 'Used A Gated Feature', short: 'Used Feature' },
  { key: 'saw_offer', label: 'Saw The $1 Offer', short: 'Saw $1 Offer' },
  { key: 'paid_intro', label: 'Paid $1', short: 'Paid $1' },
  { key: 'renewed', label: 'Renewed At $20', short: 'Renewed $20' },
]);
export const EXITS = Object.freeze([
  { key: 'renewal_failed', label: 'Failed To Renew', short: 'Failed Renewal' },
  { key: 'cancelled', label: 'Cancelled', short: 'Cancelled' },
]);
export const CHECKOUTS = Object.freeze([
  { key: 'opened', label: 'Opened' },
  { key: 'completed', label: 'Completed' },
  { key: 'abandoned', label: 'Abandoned' },
  { key: 'declined', label: 'Declined' },
  { key: 'our_error', label: 'Our Error' },
  { key: 'unrecorded', label: 'No Reason Recorded' },
  { key: 'still_open', label: 'Still Open' },
]);

/** The line under each stage: why it is not measured, or what it is a share of. */
export function stageNote(key, report) {
  const total = report?.total || {};
  const context = report?.context || {};
  if (key === 'trial_started') {
    return isMeasured(total.trial_started) ? 'One Per Person, Seven Days' : 'The Free Week Has Not Opened';
  }
  if (key === 'used_feature') {
    if (isMeasured(total.used_feature)) {
      const share = percentText(total.used_feature, total.trial_started);
      return share ? `${share} Of Free Weeks` : 'During The Free Week';
    }
    return context.used_feature_any_vip > 0
      ? `${countText(context.used_feature_any_vip)} People Have Used One On A Paid Or Earlier Membership`
      : 'Counted During The Free Week';
  }
  if (key === 'saw_offer') {
    const since = chicagoText(context.offer_measured_since);
    return since ? `Recorded Since ${since}` : 'No View Has Been Recorded Yet';
  }
  if (key === 'paid_intro') {
    return context.paid_intro_reversed > 0
      ? `${countText(context.paid_intro_reversed)} More Were Refunded Or Disputed`
      : 'None Refunded Or Disputed';
  }
  if (key === 'renewed') {
    if (isMeasured(total.renewed)) return `Of ${countText(total.renewal_due)} Due So Far`;
    const due = chicagoText(context.first_renewal_due_at);
    return due ? `First One Is Due ${due}` : 'No $1 Month Has Started';
  }
  if (key === 'renewal_failed') {
    return isMeasured(total.renewal_failed) ? `Of ${countText(total.renewal_due)} Due So Far` : 'No Renewal Is Due Yet';
  }
  return '';
}

/** The free week's own test: 5 percent of finished weeks pay $1 within 30 days. */
export function targetView(report) {
  const target = report?.target || {};
  const goal = Number(target.percent) || 5;
  const days = Number(target.days) || 30;
  const judged = Number(target.judged) || 0;
  const paid = Number(target.paid) || 0;
  const finished = Number(target.finished) || 0;
  if (judged === 0) {
    return {
      measured: false, goal, days, value: NOT_MEASURED, met: null, fill: 0,
      note: finished > 0
        ? `${countText(finished)} Free Weeks Have Finished. None Has Had Its Full ${days} Days Yet.`
        : 'No Free Week Has Finished Yet.',
    };
  }
  return {
    measured: true, goal, days,
    value: percentText(paid, judged),
    met: paid * 100 >= goal * judged,
    // The gauge runs from 0 to twice the goal, so the goal sits at its middle.
    fill: Math.min(100, ((paid * 100) / judged / (goal * 2)) * 100),
    note: `${countText(paid)} Of ${countText(judged)} People Whose Free Week Ended At Least ${days} Days Ago`,
  };
}
