/** Optional, owner-only read for Manage. Access and checkout eligibility always
 * come from the normal status response, never from an old award or usage row. */
import { VIP_SIGNUP_PROMO } from './vipSignupPromo.mjs';

const usageLabels = new Map([
  ['rabbit_hunt', 'Rabbit Hunts'],
  ['player_hud', 'Player HUD Uses'],
  ['time_bank_seconds', 'Time Bank Seconds'],
]);
const orderId = (value) =>
  typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
    ? value : null;
const timestamp = (value) =>
  typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;

function anniversary(start, now) {
  // Recognize the date of the recorded signup. A gap in membership must
  // never be displayed as consecutive paid time or imply a new reward.
  // Billing dates are displayed in Central time, even on a traveling phone.
  const billingDay = instant => {
    const [month, day, year] = instant.toLocaleDateString('en-US', { timeZone: 'America/Chicago' }).split('/').map(Number);
    return new Date(Date.UTC(year, month - 1, day));
  };
  const date = billingDay(new Date(start));
  now = billingDay(now);
  const years = now.getUTCFullYear() - date.getUTCFullYear();
  if (years < 1) return 0;
  const month = date.getUTCMonth();
  const lastDay = new Date(Date.UTC(now.getUTCFullYear(), month + 1, 0)).getUTCDate();
  return now.getUTCMonth() === month && now.getUTCDate() === Math.min(date.getUTCDate(), lastDay)
    ? years : 0;
}

export async function readVipMemberHistory(db, userId, now = new Date()) {
  if (!userId) throw new Error('Missing Membership Owner');
  const signal = AbortSignal.timeout(3000);
  const month = now.toISOString().slice(0, 7);
  let partial = false;
  async function read(table, columns, date, limit) {
    try {
      const owned = db.from(table).select(columns).eq('user_id', userId);
      const query = date ? owned.order(date, { ascending: false }) : owned.eq('month', month);
      const { data, error } = await query.limit(limit).abortSignal(signal);
      if (!error && Array.isArray(data)) return data;
    } catch { /* Optional history cannot prevent cancellation or card recovery. */ }
    partial = true;
    return null;
  }
  const [signups, renewals, subscriptions, switches, usage] = await Promise.all([
    read('vip_signup_promo_awards',
      'paid_at, amount_paid_cents, chips_status, chips_detail, diamonds_status, diamonds, reversed_at', 'paid_at', 1),
    read('vip_renewal_promo_awards', 'paid_at, amount_paid_cents, status, chips, diamonds, reversed_at', 'paid_at', 12),
    read('vip_subscriptions', 'id, created_at, canceled_at, status', 'created_at', 5),
    read('vip_plan_switches', 'to_tier, created_at', 'created_at', 5),
    read('vip_feature_usage_monthly', 'feature, usage_count', null, 32),
  ]);
  const events = [];
  function add(kind, value, detail = {}) {
    const at = timestamp(value);
    if (!at) { partial = true; return; }
    events.push({ kind, at, ...detail });
  }
  const signup = signups?.[0];
  const paidAt = timestamp(signup?.paid_at);
  if (signup?.reversed_at) {
    add('Signup Payment Reversed', signup.reversed_at);
  } else if (signup && signup.reversed_at === null && signup.amount_paid_cents === VIP_SIGNUP_PROMO.priceUsd * 100) {
    const granted = signup.chips_status === 'granted' && signup.chips_detail?.success === true;
    add('Signup', paidAt, {
      cents: signup.amount_paid_cents,
      chips: granted && signup.chips_detail.amount === VIP_SIGNUP_PROMO.chips
        ? VIP_SIGNUP_PROMO.chips : 0,
      diamonds: signup.diamonds_status === 'granted' && signup.diamonds === VIP_SIGNUP_PROMO.diamonds
        ? VIP_SIGNUP_PROMO.diamonds : 0,
      club: granted && signup.chips_detail.amount === VIP_SIGNUP_PROMO.chips && typeof signup.chips_detail.club === 'string'
        ? signup.chips_detail.club.trim().slice(0, 80) : null,
      followUp: signup.chips_status === 'phone_not_verified' ? 'phone'
        : signup.chips_status === 'waiting_for_club_join' ? 'club' : null,
    });
  } else if (signup) {
    partial = true;
  }
  for (const row of renewals || []) {
    if (row.reversed_at) {
      add('Renewal Payment Reversed', row.reversed_at);
      continue;
    }
    if (row.reversed_at !== null || !Number.isSafeInteger(row.amount_paid_cents) || row.amount_paid_cents <= 0) {
      partial = true;
      continue;
    }
    add('Renewal', row.paid_at, {
      cents: row.amount_paid_cents,
      chips: ['awarded', 'already_awarded'].includes(row.status) &&
        Number(row.chips) === VIP_SIGNUP_PROMO.renewalChips ? VIP_SIGNUP_PROMO.renewalChips : 0,
      diamonds: row.diamonds === VIP_SIGNUP_PROMO.renewalDiamonds ? row.diamonds : 0,
    });
  }
  for (const row of subscriptions || []) {
    add('Membership Record Created', row.created_at);
    if (row.status === 'canceled' && row.canceled_at) add('Cancellation Recorded', row.canceled_at);
  }
  for (const row of switches || []) {
    if (['monthly', 'yearly'].includes(row.to_tier)) {
      add(row.to_tier === 'monthly' ? 'Switched To Monthly' : 'Switched To Yearly', row.created_at);
    }
  }
  events.sort((a, b) => b.at.localeCompare(a.at) || a.kind.localeCompare(b.kind));
  // A pending signup still needs a visible action after many renewals.
  const recent = events.slice(0, 12);
  const pending = events.find(row => row.kind === 'Signup' && (!row.chips || !row.diamonds));
  if (pending && !recent.includes(pending)) recent.push(pending);
  return {
    partial,
    reference: orderId(subscriptions?.[0]?.id),
    originalSignup: paidAt && events.some(row => row.kind === 'Signup') ? paidAt : null,
    signupAnniversary: paidAt && events.some(row => row.kind === 'Signup') ? anniversary(paidAt, now) : 0,
    usage: usage && usage
      .filter(row => usageLabels.has(row.feature) && Number.isSafeInteger(row.usage_count) && row.usage_count > 0)
      .map(row => ({ label: usageLabels.get(row.feature), count: row.usage_count })),
    events: recent,
  };
}
