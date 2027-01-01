import { safeHubReturnPath } from './phoneWelcomeOfferTerms.mjs';
import { readVipSignupEntry } from './vipMenuOffer.mjs';

const VIP_PLAN_IDS = new Set(['vip-monthly', 'vip-yearly', 'vip-lifetime']);
const VIP_NUDGE_ENTRIES = new Set([
  'vip_nudge_message',
  'vip_nudge_email',
  'vip_nudge_push',
  'vip_nudge_48h_message',
  'vip_nudge_48h_push',
  'vip_nudge_48h_email',
  'vip_checkout_recovery',
]);
export const VIP_NAVIGATION_ENTRIES = Object.freeze([
  'wh_menu',
  'ca_menu',
  'wh_home',
  'ca_lobby',
  ...VIP_NUDGE_ENTRIES,
]);

export function readVipNavigationEntry(value) {
  const standard = readVipSignupEntry(value);
  if (standard) return standard;
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' && VIP_NUDGE_ENTRIES.has(raw) ? raw : null;
}

/** Keep the reviewed plan (and optional validated entry/next context) through sign-in without accepting an arbitrary redirect. */
export function vipSignInHref(planId, productPath = null, options = {}) {
  const plan = VIP_PLAN_IDS.has(planId) ? planId : 'vip-monthly';
  const detail = `/hub/vip-membership/${plan.replace('vip-', '')}`;
  const isDetail = productPath === detail;
  const basePath = isDetail ? detail : '/hub/vip-membership';

  const entry = options && typeof options === 'object' ? readVipNavigationEntry(options.entry) : null;
  const rawNext = Array.isArray(options?.next) ? options.next[0] : options?.next;
  const next = typeof rawNext === 'string' ? safeHubReturnPath(rawNext) : null;

  const params = new URLSearchParams();
  if (!isDetail) params.set('plan', plan);
  if (entry) params.set('entry', entry);
  if (next) params.set('next', next);

  const query = params.toString();
  const target = query ? `${basePath}?${query}` : basePath;
  return `/auth/login?redirect=${encodeURIComponent(target)}`;
}
