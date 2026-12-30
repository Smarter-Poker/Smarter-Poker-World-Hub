// Reconcile billing presentation without ever granting access from Stripe.
// The profile remains the authority for playing and redeeming benefits.
export function withVerifiedBilling(membership) {
  const live = membership.history?.billing;
  if (!live || (!membership.recurring && !membership.paymentDue && !membership.billingPending)) return membership;
  const ending = Boolean(live.cancelAtPeriodEnd || live.cancelAt);
  const cancelLocked = Number(membership.cancelLockDaysRemaining || 0) > 0;
  if (!['active', 'trialing'].includes(live.status)) {
    const failed = ['past_due', 'unpaid'].includes(live.status);
    const pending = ['paused', 'incomplete'].includes(live.status);
    const outstanding = failed || pending;
    return {
      ...membership, recurring: false, canSwitch: false, canResume: false,
      canCancel: outstanding && !ending && !cancelLocked, cancelAtPeriodEnd: outstanding && ending,
      partial: Boolean(membership.partial || !outstanding), paymentDue: failed, billingPending: pending,
      currentPeriodEnd: outstanding ? live.cancelAt || live.periodEnd : null,
    };
  }
  if (!membership.recurring) {
    // A live payment may have recovered before its access webhook arrives.
    return { ...membership, currentPeriodEnd: live.cancelAt || live.periodEnd,
      canCancel: !ending && !cancelLocked, cancelAtPeriodEnd: ending, canSwitch: false, canResume: false };
  }
  return {
    ...membership, tier: live.tier, currentPeriodEnd: live.cancelAt || live.periodEnd,
    cancelAtPeriodEnd: ending, canCancel: !ending && !cancelLocked,
    canSwitch: !ending && !live.switchLocked, canResume: live.cancelAtPeriodEnd,
  };
}

const stamp = date => new Date(date).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const hour = 3600000;

export function vipDeadline(membership, now = Date.now()) {
  if (membership.paymentDue || membership.billingPending || membership.renewalFailed) return null;
  const ending = !membership.recurring || membership.cancelAtPeriodEnd;
  if (membership.source === 'lifetime' || (!membership.isVip && !membership.recurring)) return null;
  const when = Date.parse(membership.recurring ? membership.currentPeriodEnd : membership.expiresAt);
  if (!Number.isFinite(when) || when <= now) return null;
  const ms = when - now;
  const days = Math.floor(ms / (24 * hour));
  const hours = Math.floor(ms / hour) % 24;
  const parts = [];
  if (days) parts.push(days + (days === 1 ? ' Day' : ' Days'));
  if (hours) parts.push(hours + (hours === 1 ? ' Hour' : ' Hours'));
  return {
    when,
    label: !ending ? 'Renewal' : membership.recurring ? 'Card Term Ends' : 'Access Ends',
    remaining: parts.join(' ') || 'Less Than An Hour',
    amount: !ending ? membership.history?.billing?.nextAmountCents : null,
  };
}

// A static calendar file, only on request. No account, receipt or charge
// details and no subscription to an external reminder service.
export function vipReminder(membership, now = Date.now()) {
  const event = vipDeadline(membership, now);
  if (!event) return null;
  const lead = event.when - now > 48 * hour ? '-P2D' : event.when - now > hour ? '-PT1H' : null;
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Smarter.Poker//VIP//EN', 'BEGIN:VEVENT',
    'UID:vip-' + event.when + '@smarter.poker', 'DTSTAMP:' + stamp(now), 'DTSTART:' + stamp(event.when),
    'SUMMARY:Smarter.Poker VIP ' + event.label, 'URL:https://smarter.poker/hub/vip-membership/manage',
    ...(lead ? ['BEGIN:VALARM', 'TRIGGER:' + lead, 'ACTION:DISPLAY', 'DESCRIPTION:Review Smarter.Poker VIP', 'END:VALARM'] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

// Deliberately excludes signed links, club names, payment details and IDs.
export function vipHistoryCsv(history) {
  const rows = [['Source', 'Date UTC', 'Event', 'Paid USD', 'Due USD', 'Chips Recorded', 'Diamonds Recorded']];
  const amount = cents => Number.isSafeInteger(cents) && cents >= 0 ? (cents / 100).toFixed(2) : '';
  const count = value => Number.isSafeInteger(value) && value > 0 ? value : '';
  const label = text => typeof text === 'string' && /^[A-Za-z ]+$/.test(text) ? text : 'Unknown';
  for (const item of history?.billing?.invoices || []) {
    if (!Number.isFinite(Date.parse(item.date))) continue;
    rows.push(['Invoice', new Date(item.date).toISOString(), label(item.status),
      item.status === 'Open' ? '' : amount(item.cents), item.status === 'Open' ? amount(item.cents) : '', '', '']);
  }
  for (const item of history?.events || []) {
    if (!Number.isFinite(Date.parse(item.at))) continue;
    rows.push(['Membership', new Date(item.at).toISOString(), label(item.kind), '', '',
      count(item.chips), count(item.diamonds)]);
  }
  return rows.length > 1 ? rows.map(row => row.join(',')).join('\r\n') + '\r\n' : null;
}
