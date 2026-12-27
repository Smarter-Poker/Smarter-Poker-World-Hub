/**
 * Micro Tasks fraud policy.
 *
 * Payment rules stay untouched: $1 publisher revenue is 100 Diamonds, a single
 * reward of 5,000 Diamonds or more still uses the existing 7-day hold, and
 * screen-out consolation stays capped at 500 a day. This file only decides
 * whether a start may open and whether a verified partner credit is paid now
 * or held for an owner review.
 *
 * Mobile carrier addresses are never treated as VPN, proxy or datacenter.
 * A shared carrier IP alone never blocks a player.
 */

export const FRAUD_ACTION = Object.freeze({
  MICRO_TASK: 'micro_task_fraud',
});

export const STARTS_PER_HOUR_BLOCK = 30;
export const CREDITS_PER_DAY_HOLD = 25;
export const DEVICE_ACCOUNTS_HOLD = 2;
export const DEVICE_ACCOUNTS_BLOCK = 3;
export const LINKED_ACCOUNTS_HOLD = 2;
export const FRAUD_HOLD_RELEASE_DAYS = 7;

export const PLAYER_BLOCK_MESSAGE = 'This Task Cannot Be Started From This Device Or Network. If You Think This Is A Mistake, Contact Support.';
export const PLAYER_HOLD_MESSAGE = 'This Reward Is Held For Review. Diamonds Are Paid After The Review, Or Returned If The Partner Takes The Payment Back.';

const EMULATOR_UA = /(sdk_gphone|emulator|generic_x86|goldfish|ranchu|vbox|virtualbox|genymotion|bluestacks|nox|andyroid|tencent_game|headlesschrome|phantomjs|selenium|puppeteer|playwright|webdriver)/i;
const AUTOMATION_UA = /\b(curl|wget|python-requests|scrapy|httpclient|go-http-client|libwww|phantom|headless)\b/i;
const MOBILE_CARRIER = /\b(verizon|t-mobile|tmobile|at&t|att mobility|sprint|cricket|metro pcs|metropcs|us cellular|uscellular|boost mobile|visible|mint mobile|google fi|xfinity mobile|spectrum mobile|vodafone|orange|telefonica|o2|ee limited|three|telstra|rogers|bell mobility|telus|claro|movistar|airtel|jio|softbank|kddi|docomo|china mobile|china unicom)\b/i;
const HOSTING_OR_VPN = /\b(vpn|proxy|tor exit|datacenter|data center|hosting|digitalocean|linode|akamai|cloudflare|amazon|aws|google cloud|gcp|microsoft azure|ovh|hetzner|contabo|vultr|choopa|m247|leaseweb|colocrossing|psychz|quadranet|datacamp|cdn77|packethub|tzulo)\b/i;

export function hashSignal(value, secret = '') {
  const text = String(value || '').trim();
  if (!text) return '';
  // Callers that persist a hash pass an HMAC from fraudSignals. This helper is
  // the policy's own stable digest for tests and for values already hashed.
  if (/^[a-f0-9]{64}$/.test(text)) return text;
  let hash = 2166136261;
  const input = `${secret}|${text}`;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function classifyUserAgent(userAgent, extra = {}) {
  const ua = String(userAgent || '');
  const reasons = [];
  if (extra.webdriver === true || extra.webdriver === 'true') reasons.push('automation_webdriver');
  if (EMULATOR_UA.test(ua)) reasons.push('emulator_or_automation');
  else if (AUTOMATION_UA.test(ua)) reasons.push('automation_client');
  return reasons;
}

export function isMobileCarrierReputation(reputation) {
  if (!reputation || typeof reputation !== 'object') return false;
  if (reputation.mobile === true) return true;
  const text = `${reputation.isp || ''} ${reputation.org || ''} ${reputation.as || ''}`;
  return MOBILE_CARRIER.test(text);
}

export function classifyIpReputation(reputation) {
  if (!reputation || typeof reputation !== 'object') {
    return { risk: 'unknown', reasons: ['ip_reputation_unavailable'], mobile: false };
  }
  const mobile = isMobileCarrierReputation(reputation);
  if (mobile) {
    return { risk: 'mobile', reasons: [], mobile: true };
  }
  const reasons = [];
  if (reputation.proxy === true) reasons.push('proxy_or_vpn');
  if (reputation.hosting === true) reasons.push('datacenter_ip');
  const text = `${reputation.isp || ''} ${reputation.org || ''} ${reputation.as || ''}`;
  if (!reasons.length && HOSTING_OR_VPN.test(text) && reputation.mobile !== true) {
    reasons.push(reputation.proxy ? 'proxy_or_vpn' : 'datacenter_ip');
  }
  return {
    risk: reasons.length ? 'high' : 'residential',
    reasons,
    mobile: false,
  };
}

/**
 * @returns {{ action: 'allow'|'block_start'|'hold_credit', reasons: string[], holdCredit: boolean }}
 */
export function decideMicroTaskFraud({
  stage = 'start',
  userAgent = '',
  clientSignals = {},
  ipReputation = null,
  deviceAccountCount = 0,
  linkedAccountCount = 0,
  startsLastHour = 0,
  creditsLastDay = 0,
  partnerFraudFlags = [],
  priorDecision = null,
} = {}) {
  const reasons = [];
  reasons.push(...classifyUserAgent(userAgent, clientSignals));

  const ip = classifyIpReputation(ipReputation);
  reasons.push(...ip.reasons);

  const devices = Math.max(0, Number(deviceAccountCount) || 0);
  if (devices >= DEVICE_ACCOUNTS_BLOCK) reasons.push('device_shared_by_many_accounts');
  else if (devices >= DEVICE_ACCOUNTS_HOLD) reasons.push('device_shared_by_two_accounts');

  const linked = Math.max(0, Number(linkedAccountCount) || 0);
  if (linked >= LINKED_ACCOUNTS_HOLD) reasons.push('linked_payment_or_phone_identity');

  if ((Number(startsLastHour) || 0) >= STARTS_PER_HOUR_BLOCK) reasons.push('start_velocity');
  if ((Number(creditsLastDay) || 0) >= CREDITS_PER_DAY_HOLD) reasons.push('credit_velocity');

  const flags = Array.isArray(partnerFraudFlags) ? partnerFraudFlags.filter(Boolean) : [];
  if (flags.length) reasons.push('partner_fraud_flag');

  if (priorDecision && ['block_start', 'hold_credit'].includes(priorDecision.action)) {
    reasons.push(`prior_${priorDecision.action}`);
  }

  const unique = [...new Set(reasons)];
  const blockReasons = unique.filter((reason) => [
    'automation_webdriver',
    'emulator_or_automation',
    'automation_client',
    'proxy_or_vpn',
    'datacenter_ip',
    'device_shared_by_many_accounts',
    'start_velocity',
  ].includes(reason));

  const holdReasons = unique.filter((reason) => [
    'device_shared_by_two_accounts',
    'linked_payment_or_phone_identity',
    'credit_velocity',
    'partner_fraud_flag',
    'prior_block_start',
    'prior_hold_credit',
  ].includes(reason));

  if (stage !== 'credit' && blockReasons.length) {
    return { action: 'block_start', reasons: unique, holdCredit: true };
  }
  if (blockReasons.length || holdReasons.length) {
    return { action: 'hold_credit', reasons: unique, holdCredit: true };
  }
  return { action: 'allow', reasons: unique.filter((reason) => reason === 'ip_reputation_unavailable'), holdCredit: false };
}

export function fraudHoldReleaseAt(now = Date.now()) {
  return new Date(now + FRAUD_HOLD_RELEASE_DAYS * 86_400_000).toISOString();
}
